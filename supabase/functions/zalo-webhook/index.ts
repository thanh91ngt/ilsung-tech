import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ZALO_API = "https://bot-api.zaloplatforms.com";
const TZ = "Asia/Ho_Chi_Minh";
const SUPA = Deno.env.get("SUPABASE_URL")!;
const DBKEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

function localNow() {
  const p = new Intl.DateTimeFormat("en-CA", {timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date());
  const g=(k:string)=>p.find(x=>x.type===k)?.value||"";
  return {date:`${g("year")}-${g("month")}-${g("day")}`,hour:Number(g("hour")),minute:Number(g("minute"))};
}
function shiftDate(text:string, now:any) {
  const s=text.toLowerCase();
  let date=now.date;
  if (s.includes("hôm qua")||s.includes("hom qua")||s.includes("yesterday")) {
    const d=new Date(date+"T12:00:00+07:00"); d.setDate(d.getDate()-1);
    date=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  }
  let shift = (s.includes("ca ngày")||s.includes("ca ngay")||s.includes("day shift")) ? "day" :
              (s.includes("ca đêm")||s.includes("ca dem")||s.includes("night shift")) ? "night" :
              ((now.hour>=20||now.hour<8)?"night":"day");
  // After midnight, the night shift belongs to the previous production date.
  if (shift==="night" && now.hour<8 && !s.includes("hôm qua")&&!s.includes("hom qua")&&!s.includes("yesterday")) {
    const d=new Date(date+"T12:00:00+07:00"); d.setDate(d.getDate()-1);
    date=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  }
  return {date,shift};
}
async function db(path:string) {
  const r=await fetch(`${SUPA}/rest/v1/${path}`,{headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,Accept:"application/json"}});
  if(!r.ok) throw new Error(`DB ${r.status}: ${(await r.text()).slice(0,300)}`);
  return await r.json();
}
const enc=(s:string)=>encodeURIComponent(s);
const n=(v:any)=>Number(v||0);
const fmt=(v:number)=>Math.round(v).toLocaleString("vi-VN");
const lineFrom=(s:string)=>{const m=s.match(/line\s*([0-9]{1,2}\s*[a-z]?)/i);return m?"Line "+m[1].replace(/\s+/g,"").toUpperCase():null;};
function shiftElapsed(shift:string,now:any) {
  const cur=now.hour+now.minute/60;
  let elapsed=shift==="night"?(cur>=20?cur-20:cur+4):(cur>=8?cur-8:cur+16);
  return Math.max(0,Math.min(9,elapsed));
}
async function load(date:string,shift:string) {
  const days=await db(`perf_days?select=id,production_date,shift&production_date=eq.${date}&shift=eq.${shift}&limit=5`);
  const ids=days.map((x:any)=>x.id);
  const erp=await db(`perf_erp_hourly_output?select=line_name,model,hour_index,hour_start,hour_end,input_qty,output_qty,synced_at&production_date=eq.${date}&shift=eq.${shift}&order=line_name.asc,hour_index.asc&limit=3000`);
  if(!ids.length) return {lines:[],erp,issues:[]};
  const inDays=`in.(${ids.join(",")})`;
  const lines=await db(`perf_lines?select=id,day_id,line_name,model,uph,meal_minutes,ot_hours,sort_order&day_id=${inDays}&order=sort_order.asc&limit=1000`);
  if(!lines.length) return {lines,erp,issues:[]};
  const lineIds=`in.(${lines.map((x:any)=>x.id).join(",")})`;
  const [checkpoints,manpower,otRows,stages,issues]=await Promise.all([
    db(`perf_checkpoints?select=line_id,checkpoint,target,scan,updated_at&line_id=${lineIds}&limit=2000`),
    db(`perf_manpower?select=line_id,standard_employee,standard_leader,standard_support,actual_employee,actual_leader,actual_support,updated_at&line_id=${lineIds}&limit=1000`),
    db(`perf_ot_daily?select=line_id,standard_1,actual_1,standard_2,actual_2,standard_25,actual_25,standard_3,actual_3,standard_35,actual_35,standard_hours,actual_hours,updated_at&line_id=${lineIds}&limit=1000`),
    db(`perf_stage_actuals?select=line_id,stage_name,actual_qty,updated_at&line_id=${lineIds}&limit=2000`),
    db(`perf_issues?select=line_name,stage_name,category,description,started_at,ended_at,affected_qty,status&day_id=${inDays}&status=neq.resolved&order=started_at.desc&limit=100`)
  ]);
  for(const l of lines){
    l.perf_checkpoints=checkpoints.filter((x:any)=>x.line_id===l.id);
    l.perf_manpower=manpower.filter((x:any)=>x.line_id===l.id);
    l.perf_ot_daily=otRows.filter((x:any)=>x.line_id===l.id);
    l.perf_stage_actuals=stages.filter((x:any)=>x.line_id===l.id);
  }
  return {lines,erp,issues};
}
function summarize(data:any) {
  const m=new Map<string,any>();
  for(const r of data.erp){
    const k=r.line_name||"Không phân loại";
    const x=m.get(k)||{line_name:k,line:k,model:r.model||"",input:0,output:0,last:null,hourly:[]};
    x.input+=n(r.input_qty);x.output+=n(r.output_qty);
    if(r.synced_at&&(!x.last||r.synced_at>x.last))x.last=r.synced_at;
    x.hourly.push({hour:r.hour_index,output:n(r.output_qty),input:n(r.input_qty),end:r.hour_end});
    m.set(k,x);
  }
  return m;
}
function latestCheckpoint(list:any[]) {
  const order=["11h_23h","14h_2h","16h_4h","19h_7h"];
  return [...(list||[])].sort((a,b)=>order.indexOf(a.checkpoint)-order.indexOf(b.checkpoint)).at(-1)||null;
}
async function report(text:string) {
  const now=localNow(), {date,shift}=shiftDate(text,now), data=await load(date,shift), erpMap=summarize(data);
  const wanted=lineFrom(text);
  const lines=(data.lines||[]).map((l:any)=>{
    const e=erpMap.get(l.line_name)||{line_name:l.line_name,line:l.line_name,model:l.model,input:0,output:0,last:null,hourly:[]};
    const mp=l.perf_manpower?.[0]||{};
    const ot=l.perf_ot_daily?.[0]||{};
    const cp=latestCheckpoint(l.perf_checkpoints);
    const target=n(cp?.target), checkpointScan=n(cp?.scan);
    const elapsed=shiftElapsed(shift,now);
    const rate=elapsed>0?e.output/elapsed:0;
    const plannedHours=9+n(l.ot_hours);
    const forecast=elapsed>0?rate*plannedHours:e.output;
    const stages=l.perf_stage_actuals||[];
    const activeIssues=data.issues.filter((i:any)=>(i.line_name||"").toLowerCase()===(l.line_name||"").toLowerCase());
    return {...e,line_name:l.line_name||e.line_name||e.line,model:l.model||e.model,uph:n(l.uph),meal:n(l.meal_minutes),otHours:n(l.ot_hours),
      target,checkpointScan,checkpoint:cp?.checkpoint||null,rate,forecast,elapsed,
      standardEmployees:n(mp.standard_employee)+n(mp.standard_leader)+n(mp.standard_support),
      actualEmployees:n(mp.actual_employee)+n(mp.actual_leader)+n(mp.actual_support),
      manpower:mp,otData:ot,stages,issues:activeIssues};
  });
  let chosen=lines;
  if(wanted) chosen=lines.filter(x=>(x.line_name||x.line||"").toLowerCase()===wanted.toLowerCase());
  if(wanted&&!chosen.length) {
    const e=erpMap.get(wanted);
    if(e) chosen=[{...e,uph:0,meal:0,otHours:0,target:0,checkpointScan:0,rate:0,forecast:e.output,elapsed:0,standardEmployees:0,actualEmployees:0,manpower:{},otData:{},stages:[],issues:[]}];
    else return `Không tìm thấy ${wanted} trong dữ liệu ${shift==="night"?"ca đêm":"ca ngày"} ngày ${date}.`;
  }
  const totalIn=chosen.reduce((a,x)=>a+x.input,0), totalOut=chosen.reduce((a,x)=>a+x.output,0);
  const last=[...chosen].map(x=>x.last).filter(Boolean).sort().at(-1);
  const isMan=/nhân lực|nhan luc|manpower|thiếu người|thieu nguoi/i.test(text);
  const isOT=/\bot\b|tăng ca|tang ca/i.test(text);
  const isForecast=/dự kiến|du kien|dự báo|du bao|forecast|cuối ca|cuoi ca/i.test(text);
  const isTarget=/target|mục tiêu|muc tieu|hoàn thành|hoan thanh|%/i.test(text);
  const isIssue=/sự cố|su co|stop line|dừng chuyền|dung chuyen|nguyên nhân|nguyen nhan/i.test(text);
  const isAnalysis=/phân tích|phan tich|production analyst|analyst|hiệu suất tổng thể|hieu suat tong the/i.test(text);
  const isBottleneck=/bottleneck|nút thắt|nut that|điểm nghẽn|diem nghen|công đoạn chậm|cong doan cham/i.test(text);
  const isSmartAlert=/cảnh báo|canh bao|smart alert|cảnh báo sản xuất|canh bao san xuat/i.test(text);
  const isAdvisor=/tư vấn|tu van|production advisor|đề xuất hành động|de xuat hanh dong|nên làm gì|nen lam gi/i.test(text);
  const title=wanted?`📊 ${wanted} – ${shift==="night"?"CA ĐÊM":"CA NGÀY"}`:`📊 BÁO CÁO ${shift==="night"?"CA ĐÊM":"CA NGÀY"}`;
  const out=[title,`Ngày sản xuất: ${date}`,`Số Line: ${chosen.length}`,`Tổng Input ERP: ${fmt(totalIn)}`,`Tổng Output ERP / Scan: ${fmt(totalOut)}`];
  if(wanted){
    const x=chosen[0];
    out.push(`Model: ${x.model||"—"}`,`UPH: ${fmt(x.uph)}`,`Output ERP: ${fmt(x.output)}`,`Input ERP: ${fmt(x.input)}`);
    out.push(`Target checkpoint: ${x.target>0?fmt(x.target):"Chưa có dữ liệu (đang lưu 0)"}`);
    if(x.target>0)out.push(`Checkpoint Scan: ${fmt(x.checkpointScan)} | Hoàn thành: ${(x.checkpointScan/x.target*100).toFixed(1)}%`);
    out.push(`Nhân lực: ${fmt(x.actualEmployees)} / ${fmt(x.standardEmployees)} (thực tế / tiêu chuẩn)`);
    out.push(`OT đăng ký: 1h ${fmt(n(x.otData.actual_1))}; 2h ${fmt(n(x.otData.actual_2))}; 2.5h ${fmt(n(x.otData.actual_25))}; 3h ${fmt(n(x.otData.actual_3))}; 3.5h ${fmt(n(x.otData.actual_35))}`);
    if(isForecast){
      if(x.elapsed>0)out.push(`Tốc độ từ đầu ca: ${x.rate.toFixed(1)} sp/giờ`,`Dự báo cuối ca (9h + ${x.otHours}h OT, ngoại suy tuyến tính): ${fmt(x.forecast)} sp`);
      else out.push("Chưa đủ thời gian/sản lượng để tính dự báo.");
    }
    if(x.output===0&&x.input>0)out.push("⚠️ Có Input nhưng ERP chưa ghi nhận Output.");
    if(x.actualEmployees<x.standardEmployees)out.push(`⚠️ Thiếu ${fmt(x.standardEmployees-x.actualEmployees)} nhân lực so với tiêu chuẩn.`);
    if(x.issues.length)for(const i of x.issues.slice(0,4))out.push(`⚠️ ${i.category}: ${i.description||i.stage_name} (${i.status})`);
    if(x.stages.length)out.push("Công đoạn: "+x.stages.map((s:any)=>`${s.stage_name} ${fmt(n(s.actual_qty))}`).join(" | "));
  } else {
    const ranked=[...chosen].sort((a,b)=>a.output-b.output);
    out.push("", "Sản lượng theo Line:");
    for(const x of [...chosen].sort((a,b)=>b.output-a.output).slice(0,20)){
      out.push(`• ${x.line_name}: Output ${fmt(x.output)} / Input ${fmt(x.input)} | Nhân lực ${fmt(x.actualEmployees)}/${fmt(x.standardEmployees)}${x.output===0&&x.input>0?" ⚠️":""}`);
    }
    if(isMan)out.push("",`Tổng nhân lực thực tế/tiêu chuẩn: ${fmt(chosen.reduce((a,x)=>a+x.actualEmployees,0))}/${fmt(chosen.reduce((a,x)=>a+x.standardEmployees,0))}`);
    if(isOT)out.push("",`Tổng OT đăng ký 2.5h: ${fmt(chosen.reduce((a,x)=>a+n(x.otData.actual_25),0))} người (các mức OT khác xem chi tiết từng Line).`);
    if(isForecast)out.push("", "Dự báo từng Line dùng tốc độ Output ERP tích lũy từ đầu ca, ngoại suy tới thời gian kế hoạch 9 giờ + OT khai báo. Đây là ước tính tuyến tính, không phải cam kết sản lượng.");
    if(isTarget&&chosen.some(x=>x.target===0))out.push("", "⚠️ Một số checkpoint Target đang bằng 0 trong dữ liệu Production Performance; Bot không tự suy diễn % hoàn thành.");
    const zero=chosen.filter(x=>x.input>0&&x.output===0);
    if(zero.length)out.push("",`⚠️ Có Input nhưng chưa có Output: ${zero.map(x=>x.line_name||x.line||"Không rõ Line").join(", ")}`);
    const shortage=chosen.filter(x=>x.standardEmployees>x.actualEmployees);
    if(shortage.length)out.push(`⚠️ Thiếu nhân lực: ${shortage.map(x=>`${x.line_name||x.line||"Không rõ Line"} (-${x.standardEmployees-x.actualEmployees})`).join(", ")}`);
  }
  if(isAnalysis){
    const valid=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0), ranked=[...valid].sort((a:any,b:any)=>(b.rate/b.uph)-(a.rate/a.uph)), zeroInput=chosen.filter((x:any)=>x.input>0&&x.output===0);
    out.push("","🧠 PHÂN TÍCH SẢN XUẤT",`• Tỷ lệ chuyển đổi Input → Output: ${totalIn>0?(totalOut/totalIn*100).toFixed(1)+"%":"Chưa đủ dữ liệu"}`);
    if(ranked.length){out.push(`• Nhịp tốt nhất so với UPH: ${ranked[0].line_name} (${(ranked[0].rate/ranked[0].uph*100).toFixed(1)}% UPH)`);out.push(`• Nhịp thấp nhất so với UPH: ${ranked[ranked.length-1].line_name} (${(ranked[ranked.length-1].rate/ranked[ranked.length-1].uph*100).toFixed(1)}% UPH)`);}else out.push("• Chưa đủ UPH và thời gian để so sánh nhịp.");
    if(zeroInput.length)out.push("• Input chưa có Output: "+zeroInput.map((x:any)=>x.line_name).join(", "));
    out.push("Phân tích chỉ dựa trên ERP Output/UPH; không tự tạo Target hoặc Scan.");
  }
  if(isBottleneck){
    const stageTotals=new Map<string,number>();for(const x of chosen)for(const s of (x.stages||[]))stageTotals.set(s.stage_name,(stageTotals.get(s.stage_name)||0)+n(s.actual_qty));
    const stageRank=[...stageTotals.entries()].sort((a,b)=>a[1]-b[1]);out.push("","🔎 PHÂN TÍCH BOTTLENECK");
    if(stageRank.length>=2)out.push(`• Công đoạn có sản lượng ghi nhận thấp nhất: ${stageRank[0][0]} (${fmt(stageRank[0][1])})`,"• Đối chiếu thời điểm cập nhật và WIP trước khi kết luận.");
    else {const valid=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0), ranked=[...valid].sort((a:any,b:any)=>(a.rate/a.uph)-(b.rate/b.uph));if(ranked.length)out.push(`• Line có nhịp thấp nhất: ${ranked[0].line_name} (${(ranked[0].rate/ranked[0].uph*100).toFixed(1)}% UPH).`,"• Chưa đủ dữ liệu công đoạn để kết luận bottleneck nội bộ.");else out.push("Chưa đủ dữ liệu công đoạn/UPH để xác định bottleneck.");}
  }
  if(isSmartAlert){
    const alerts:string[]=[];for(const x of chosen){if(x.input>0&&x.output===0)alerts.push(`🔴 ${x.line_name}: Input ${fmt(x.input)} nhưng Output = 0.`);if(x.standardEmployees>x.actualEmployees)alerts.push(`🟠 ${x.line_name}: thiếu ${fmt(x.standardEmployees-x.actualEmployees)} nhân lực.`);if(x.output>0&&x.uph>0&&x.elapsed>0&&x.rate/x.uph<0.7)alerts.push(`🟠 ${x.line_name}: tốc độ dưới 70% UPH.`);if(x.issues?.length)alerts.push(`🔴 ${x.line_name}: còn ${x.issues.length} sự cố chưa đóng.`);}
    out.push("","🚨 SMART ALERT",...(alerts.length?alerts.slice(0,15):["Chưa phát hiện cảnh báo theo điều kiện hiện tại."]),"Ngưỡng 70% UPH là cảnh báo sớm, không phải Target.");
  }
  if(isAdvisor){
    const zero=chosen.filter((x:any)=>x.input>0&&x.output===0), shortage=chosen.filter((x:any)=>x.standardEmployees>x.actualEmployees), low=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0&&x.rate/x.uph<0.7), issues=chosen.flatMap((x:any)=>x.issues||[]);
    out.push("","🧭 PRODUCTION ADVISOR");
    if(zero.length)out.push("1. Kiểm tra ghi nhận ERP/đầu ra tại: "+zero.map((x:any)=>x.line_name).join(", ")+".");
    if(shortage.length)out.push("2. Ưu tiên cân đối nhân lực: "+shortage.map((x:any)=>`${x.line_name} thiếu ${x.standardEmployees-x.actualEmployees}`).join("; ")+".");
    if(low.length)out.push("3. Kiểm tra dừng chuyền, chu kỳ máy và WIP tại: "+low.map((x:any)=>x.line_name).join(", ")+".");
    if(issues.length)out.push("4. Giao người phụ trách/thời hạn và cập nhật trạng thái sự cố.");
    if(!zero.length&&!shortage.length&&!low.length&&!issues.length)out.push("Chưa có tín hiệu bất thường nổi bật; tiếp tục theo dõi Output theo giờ.");
    out.push("Khuyến nghị cần xác nhận tại hiện trường trước khi điều phối.");
  }
  if(isIssue){
    const issues=data.issues.filter((i:any)=>!wanted||(i.line_name||"").toLowerCase()===wanted.toLowerCase());
    out.push("",`Sự cố đang mở: ${issues.length}`);
    for(const i of issues.slice(0,8))out.push(`• ${i.line_name} – ${i.category}: ${i.description||i.stage_name} | ảnh hưởng ${fmt(n(i.affected_qty))} | ${i.status}`);
    if(!issues.length)out.push("Chưa có sự cố đang mở được ghi nhận trong bảng perf_issues.");
  }
  if(last)out.push("",`ERP đồng bộ gần nhất: ${new Date(last).toLocaleString("vi-VN",{timeZone:TZ})}`);
  return out.join("\n");
}
function help(){
 return "🤖 ILSUNG-TECH – TRỢ LÝ SẢN XUẤT\\n\\n• Báo cáo sản xuất ca đêm/ca ngày\\n• Sản lượng Line 3\\n• Target Line 3\\n• Dự báo cuối ca Line 3\\n• Nhân lực Line 3\\n• OT Line 3\\n• Phân tích sản xuất\\n• Bottleneck / nút thắt\\n• Cảnh báo sản xuất\\n• Tư vấn hành động\\n• Sự cố sản xuất\\n\\nNguồn dữ liệu: ERP Output + Production Performance trên Supabase. Target chỉ hiển thị khi đã có dữ liệu thực tế khác 0.";
}
Deno.serve(async(req:Request)=>{
 if(req.method==="GET")return Response.json({ok:true,service:"zalo-webhook",status:"ready",assistant:"production-v2"});
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 let body:any;try{body=await req.json()}catch{return Response.json({ok:false,error:"Invalid JSON"},{status:400})}
 const secret=Deno.env.get("ZALO_WEBHOOK_SECRET");
 const webhookAuthorized=!!secret&&req.headers.get("X-Bot-Api-Secret-Token")===secret;
 let cronAuthorized=false;
 if(body?.scheduled_report===true){
   try{
     const check=await fetch(`${SUPA}/rest/v1/rpc/get_zalo_report_cron_secret`,{method:"POST",headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,"Content-Type":"application/json"},body:"{}"});
     const stored=check.ok?await check.json():null;
     cronAuthorized=!!stored&&req.headers.get("X-Zalo-Report-Secret")===stored;
   }catch(e){console.error("Cron auth check failed",e)}
 }
 if(!webhookAuthorized&&!cronAuthorized)return Response.json({ok:false,error:"Unauthorized"},{status:403});
 const u=body?.result?.event_name?body.result:body,m=u?.message;
 // Save inbound Bot events actually delivered by Zalo. Group Bot API events
 // are limited to messages that mention the Bot or reply to it.
 if(body?.scheduled_report!==true && m?.chat?.id){
  try{
   const chatIdForCapture=String(m.chat.id);
   const chatType=String(m.chat.chat_type||"").toUpperCase();
   const isGroup=chatType==="GROUP"||chatIdForCapture.startsWith("zgr-");
   const sourceType=isGroup?"bot_group":"bot_private";
   const groupName=String(m.chat.title||m.chat.name||"").slice(0,160)||null;
   const messageText=String(m.text||m.caption||"").trim().slice(0,12000);
   const lower=messageText.toLocaleLowerCase("vi");
   const category=/stop.?line|sự cố|su co|dừng chuyền|dung chuyen|hỏng máy|hong may|lỗi máy|loi may/.test(lower)?"incident":
    /nhân lực|nhan luc|thiếu người|thieu nguoi|đủ người|du nguoi|manpower|đi làm|di lam|vắng|vang/.test(lower)?"manpower":
    /\bot\b|tăng ca|tang ca|overtime|2\.5h|3\.5h/.test(lower)?"ot":
    /sản lượng|san luong|output|input|uph|target|model|scan|sản xuất|san xuat/.test(lower)?"production":"other";
   const lineMatch=messageText.match(/line\s*([0-9]{1,2}\s*[a-z]?)/i);
   const qtyMatch=messageText.match(/(?:output|input|sản lượng|san luong|số lượng|so luong|qty)\s*[:=]?\s*([0-9][0-9.,]*)/i);
   const msgId=String(m.message_id||m.msg_id||m.message?.message_id||(String(u?.event_name||"event")+":"+String(m.date||u?.timestamp||Date.now())+":"+chatIdForCapture+":"+messageText.slice(0,80)));
   const ts=Number(m.date||u?.timestamp||0);
   const messageAt=ts>0?new Date(ts<100000000000?ts*1000:ts).toISOString():new Date().toISOString();
   const extracted={line:lineMatch?("Line "+lineMatch[1].replace(/\s+/g,"").toUpperCase()):null,quantity:qtyMatch?Number(qtyMatch[1].replace(/\./g,"").replace(",",".")):null,has_text:!!messageText,has_attachments:Array.isArray(m.attachments)&&m.attachments.length>0};
   const sourcePayload={source_type:sourceType,external_chat_id:chatIdForCapture,group_name:groupName,last_message_at:messageAt,updated_at:new Date().toISOString()};
   await fetch(SUPA+"/rest/v1/zalo_data_sources?on_conflict=source_type,external_chat_id",{method:"POST",headers:{apikey:DBKEY,Authorization:"Bearer "+DBKEY,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify(sourcePayload)});
   const saved=await fetch(SUPA+"/rest/v1/zalo_inbound_messages?on_conflict=source_type,external_message_id",{method:"POST",headers:{apikey:DBKEY,Authorization:"Bearer "+DBKEY,"Content-Type":"application/json",Prefer:"resolution=ignore-duplicates,return=minimal"},body:JSON.stringify({source_type:sourceType,external_chat_id:chatIdForCapture,group_name:groupName,external_message_id:msgId,sender_id:String(m.from?.id||m.sender?.id||""),event_name:String(u?.event_name||""),message_text:messageText,category,extracted_data:extracted,raw_payload:body,message_at:messageAt,parse_status:messageText?"auto_saved":"unsupported"})});
   if(!saved.ok)console.error("Zalo inbound persistence failed",saved.status,(await saved.text()).slice(0,300));
  }catch(captureError){console.error("Zalo inbound capture error",captureError)}
 }
 if(body?.scheduled_report!==true&&(u?.event_name!=="message.text.received"||!m?.chat?.id||typeof m.text!=="string"))return Response.json({ok:true,ignored:true,captured:!!m?.chat?.id});
 const token=Deno.env.get("ZALO_BOT_TOKEN");if(!token)return Response.json({ok:false,error:"Missing bot token"},{status:500});
 const chatId=String(m?.chat?.id||"");
 const t=String(m?.text||"").trim();
 const normalized=t.toLocaleLowerCase("vi");
 const activate=normalized.includes("kích hoạt gửi báo cáo vào nhóm")||normalized.includes("kich hoat gui bao cao vao nhom");
 async function sendTo(chat_id:string,text:string){
   const r=await fetch(`${ZALO_API}/bot${token}/sendMessage`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({chat_id,text})});
   const j=await r.json();if(!r.ok||j?.ok!==true)throw new Error(`Zalo send failed ${r.status}: ${JSON.stringify(j).slice(0,250)}`);
   return j;
 }
 if(body?.scheduled_report===true){
   const now=localNow();
   const localTime=`${String(now.hour).padStart(2,"0")}:${String(now.minute).padStart(2,"0")}`;
   try{
     const scheduleRes=await fetch(`${SUPA}/rest/v1/zalo_report_schedules?select=id,report_name,shift,send_time,last_sent_on&enabled=eq.true`,{headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,Accept:"application/json"}});
     if(!scheduleRes.ok)throw new Error("Cannot read Zalo report schedules");
     const schedules=await scheduleRes.json();
     const due=schedules.filter((s:any)=>String(s.send_time||"").slice(0,5)===localTime&&s.last_sent_on!==now.date&&(!body.shift||s.shift===body.shift));
     if(!due.length)return Response.json({ok:true,scheduled_report:true,due:0,sent:0,local_time:localTime});
     const groupRes=await fetch(`${SUPA}/rest/v1/zalo_bot_settings?select=setting_value&setting_key=eq.report_group_chat_id&limit=1`,{headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,Accept:"application/json"}});
     if(!groupRes.ok)throw new Error("Cannot read report group");
     const groupRows=await groupRes.json();const groupId=groupRows?.[0]?.setting_value;
     if(!groupId)throw new Error("Report group has not been registered");
     const results=[];
     for(const schedule of due){
       try{
         const shiftLabel=schedule.shift==="night"?"ca đêm":"ca ngày";
         const answer=await report(`Báo cáo sản xuất ${shiftLabel}`);
         await sendTo(String(groupId),answer);
         const patch=await fetch(`${SUPA}/rest/v1/zalo_report_schedules?id=eq.${enc(schedule.id)}`,{method:"PATCH",headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({last_sent_on:now.date,last_sent_at:new Date().toISOString(),last_status:"success",last_error:null,updated_at:new Date().toISOString()})});
         if(!patch.ok)throw new Error("Report sent but schedule status update failed");
         results.push({id:schedule.id,status:"success"});
       }catch(e){
         console.error("Scheduled report item failed",schedule.id,e);
         await fetch(`${SUPA}/rest/v1/zalo_report_schedules?id=eq.${enc(schedule.id)}`,{method:"PATCH",headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({last_status:"failed",last_error:String(e).slice(0,500),updated_at:new Date().toISOString()})});
         results.push({id:schedule.id,status:"failed"});
       }
     }
     return Response.json({ok:true,scheduled_report:true,local_time:localTime,due:due.length,sent:results.filter(x=>x.status==="success").length,results});
   }catch(e){console.error("Scheduled report dispatcher failed",e);return Response.json({ok:false,error:"Scheduled report dispatcher failed"},{status:500})}
 }
 if(activate){
   const chatType=String(m?.chat?.chat_type||"PRIVATE").toUpperCase();
   if(chatType!=="GROUP"){
     await sendTo(chatId,"⚠️ Lệnh này cần được gửi TRONG NHÓM, không gửi ở tin nhắn riêng. Hãy quay lại nhóm SLD SX Ca C, gõ @ và chọn Bot ILSUNG-TECH, sau đó gửi: KÍCH HOẠT GỬI BÁO CÁO VÀO NHÓM.");
     return Response.json({ok:true,group_registration_requires_group:true});
   }
   try{
     const saved=await fetch(`${SUPA}/rest/v1/zalo_bot_settings`,{method:"POST",headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,"Content-Type":"application/json",Prefer:"resolution=merge-duplicates,return=minimal"},body:JSON.stringify({setting_key:"report_group_chat_id",setting_value:chatId,updated_at:new Date().toISOString()})});
     if(!saved.ok)throw new Error(`Save group ID failed: ${saved.status} ${(await saved.text()).slice(0,200)}`);
     await sendTo(chatId,"✅ Đã nhận đúng ID NHÓM SLD SX Ca C. Từ bây giờ, mọi câu trả lời khi bạn nhắn riêng cho Bot sẽ được gửi thêm vào nhóm này.");
     return Response.json({ok:true,group_registered:true,chat_type:"GROUP"});
   }catch(e){console.error("Group registration error",e);return Response.json({ok:false,error:"Could not register group"},{status:500})}
 }
 let answer:string;
 const helpCommand=["start","/start","help","/help","trợ giúp","tro giup","hướng dẫn","huong dan"].includes(normalized);
 try{answer=helpCommand?help():await report(t)}
 catch(e){console.error("assistant error",e);answer="Bot gặp lỗi khi đọc dữ liệu sản xuất. Vui lòng thử lại sau ít phút."}
 try{
   await sendTo(chatId,answer);
   let forwarded=false;
   const groupRes=await fetch(`${SUPA}/rest/v1/zalo_bot_settings?select=setting_value&setting_key=eq.report_group_chat_id&limit=1`,{headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,Accept:"application/json"}});
   if(groupRes.ok){
     const rows=await groupRes.json();const groupId=rows?.[0]?.setting_value;
     if(groupId&&String(groupId)!==chatId){
       try{await sendTo(String(groupId),answer);forwarded=true}
       catch(e){console.error("Group forwarding failed",e)}
     }
   }else console.error("Could not read group setting",groupRes.status);
   return Response.json({ok:true,replied:true,forwarded,assistant:"production-v2"});
 }catch(e){console.error("Zalo network error",e);return Response.json({ok:false,error:"Zalo API unavailable"},{status:502})}
});