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
function parseReportTime(text:string) {
  const m=text.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  return m?{hour:Number(m[1]),minute:Number(m[2]),label:m[1].padStart(2,"0")+":"+m[2]}:null;
}
function elapsedAtClock(shift:string,hour:number,minute:number) {
  const start=shift==="night"?20*60:8*60;
  let elapsed=hour*60+minute-start;
  if(elapsed<0)elapsed+=24*60;
  return elapsed/60;
}
function shiftDate(text:string, now:any) {
  const s=text.toLowerCase(), requested=parseReportTime(text);
  let date=now.date;
  // An explicitly named production date takes precedence over today's calendar date.
  const explicit=text.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})\b/) ||
                 text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (explicit) {
    // ISO dates are captured as YYYY-MM-DD; Vietnamese dates as DD-MM-YYYY.
    if (explicit[1].length === 4) {
      date = explicit[1]+"-"+explicit[2].padStart(2,"0")+"-"+explicit[3].padStart(2,"0");
    } else {
      date = explicit[3]+"-"+explicit[2].padStart(2,"0")+"-"+explicit[1].padStart(2,"0");
    }
  } else {
    // Short Vietnamese date DD/MM (e.g. 28/12) uses the current Vietnam-local year.
    const shortDate=text.match(/\b(\d{1,2})[\/.-](\d{1,2})\b(?![\/.-]\d{2,4})/);
    if(shortDate){
      date=now.date.slice(0,4)+"-"+shortDate[2].padStart(2,"0")+"-"+shortDate[1].padStart(2,"0");
    } else if (s.includes("hôm qua")||s.includes("hom qua")||s.includes("yesterday")) {
      const d=new Date(date+"T12:00:00+07:00"); d.setDate(d.getDate()-1);
      date=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
    }
  }
  let shift = (s.includes("ca ngày")||s.includes("ca ngay")||s.includes("ca sáng")||s.includes("ca sang")||s.includes("day shift")) ? "day" :
              (s.includes("ca đêm")||s.includes("ca dem")||s.includes("night shift")) ? "night" :
              requested ? ((requested.hour>=20||requested.hour<8)?"night":"day") :
              ((now.hour>=20||now.hour<8)?"night":"day");
  const requestedAfterMidnight=!!requested&&requested.hour<8&&shift==="night";
  if (shift==="night" && !explicit && (requestedAfterMidnight||(!requested&&now.hour<8)) && !s.includes("hôm qua")&&!s.includes("hom qua")&&!s.includes("yesterday")) {
    const d=new Date(date+"T12:00:00+07:00"); d.setDate(d.getDate()-1);
    date=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
  }
  return {date,shift,requested};
}
async function db(path:string) {
  const r=await fetch(`${SUPA}/rest/v1/${path}`,{headers:{apikey:DBKEY,Authorization:`Bearer ${DBKEY}`,Accept:"application/json"}});
  if(!r.ok) throw new Error(`DB ${r.status}: ${(await r.text()).slice(0,300)}`);
  return await r.json();
}
const enc=(s:string)=>encodeURIComponent(s);
const n=(v:any)=>Number(v||0);
const fmt=(v:number)=>Math.round(v).toLocaleString("vi-VN");
const lineFrom=(s:string)=>{const field=s.match(/(?:^|\n)\s*line\s*[:：]\s*([^\r\n]+)/i);const raw=field?.[1]??s.match(/(?:^|\n)\s*line\s+([^\r\n]+)/i)?.[1]??"";const value=raw.trim().match(/^(?:line\s*)?([0-9]{1,2}\s*[a-z]?)(?=\s|$)/i)?.[1];return value?"Line "+value.replace(/\s+/g,"").replace(/^0+(?=\d)/,"").toUpperCase():null;};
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
    db(`perf_issues?select=id,line_name,stage_name,category,description,started_at,ended_at,affected_qty,status&day_id=${inDays}&order=started_at.desc&limit=1000`)
  ]);
  for(const l of lines){
    l.perf_checkpoints=checkpoints.filter((x:any)=>x.line_id===l.id);
    l.perf_manpower=manpower.filter((x:any)=>x.line_id===l.id);
    l.perf_ot_daily=otRows.filter((x:any)=>x.line_id===l.id);
    l.perf_stage_actuals=stages.filter((x:any)=>x.line_id===l.id);
  }
  return {lines,erp,issues};
}
function summarize(data:any,shift:string,cutoffElapsed:number|null=null) {
  const m=new Map<string,any>();
  for(const r of data.erp){
    if(cutoffElapsed!==null){
      const clock=String(r.hour_end||"").match(/^([0-2]?\d):([0-5]\d)/);
      const elapsed=clock?elapsedAtClock(shift,Number(clock[1]),Number(clock[2])):Number(r.hour_index)+1;
      if(!Number.isFinite(elapsed)||elapsed>cutoffElapsed)continue;
    }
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
  const normalizedText=text.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
  if(/hoan thanh master/.test(normalizedText)){
    const update=new Intl.DateTimeFormat("vi-VN",{timeZone:TZ,day:"2-digit",month:"2-digit",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).format(new Date());
    return ["Dear : Sirs","CC    :  @All","Em gửi báo cáo tình trạng GMES.","Update: "+update,"All Model : Đã Hoàn Thành.","Em xin cảm ơn!"].join("\n");
  }
  const now=localNow(), {date,shift,requested}=shiftDate(text,now);
  const cutoffElapsed=requested?elapsedAtClock(shift,requested.hour,requested.minute):null;
  const data=await load(date,shift), erpMap=summarize(data,shift,cutoffElapsed);
  const wanted=lineFrom(text);
  const lines=(data.lines||[]).map((l:any)=>{
    const e=erpMap.get(l.line_name)||{line_name:l.line_name,line:l.line_name,model:l.model,input:0,output:0,last:null,hourly:[]};
    const mp=l.perf_manpower?.[0]||{};
    const ot=l.perf_ot_daily?.[0]||{};
    const cp=latestCheckpoint(l.perf_checkpoints);
    const checkpointTarget=n(cp?.target), checkpointScan=n(cp?.scan);
    // Match the app productionGoal formula: 9h - meal - 10m break + OT; deduct 0.5h when OT >= 2.5h.
    const otHours=n(l.ot_hours);
    const fullShiftTarget=Math.floor(n(l.uph)*Math.max(0,9-n(l.meal_minutes)/60-10/60+otHours-(otHours>=2.5?0.5:0)));
    const elapsedForTarget=cutoffElapsed===null?null:Math.min(cutoffElapsed,9+otHours);
    const baseElapsed=elapsedForTarget===null?0:Math.min(elapsedForTarget,9);
    const mealDeduction=elapsedForTarget!==null&&baseElapsed>=6?n(l.meal_minutes)/60:0;
    const fixedBreakDeduction=elapsedForTarget!==null&&baseElapsed>=3?10/60:0;
    const overtimeElapsed=elapsedForTarget===null?0:Math.max(0,elapsedForTarget-9);
    const overtimeBreakDeduction=elapsedForTarget!==null&&otHours>=2.5&&overtimeElapsed>=2.5?0.5:0;
    const target=elapsedForTarget===null?fullShiftTarget:Math.floor(n(l.uph)*Math.max(0,elapsedForTarget-mealDeduction-fixedBreakDeduction-overtimeBreakDeduction));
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
  const isOT=/\bot\b|tăng ca|tang ca|overtime/i.test(text);


  const isMan=/nhân lực|nhan luc|manpower|thiếu người|thieu nguoi/i.test(text);
  // Auto is a resource-only line: keep it for manpower and OT reports, hide it from production/analysis/stop-line reports.
  const reportLines=lines.filter(x=>{
    const name=String(x.line_name||x.line||"").trim().toLocaleLowerCase("vi");
    const isAuto=/^auto(?:\s|$)/i.test(name);
    const isAux=/^(vật liệu|vat lieu|vp)$/i.test(name);
    return (!isAuto||isOT||isMan)&&(!isAux||isOT);
  });
  let chosen=reportLines;
  if(wanted) chosen=reportLines.filter(x=>(x.line_name||x.line||"").toLowerCase()===wanted.toLowerCase());
  if(wanted&&!chosen.length) {
    const e=erpMap.get(wanted);
    if(e) chosen=[{...e,uph:0,meal:0,otHours:0,target:0,checkpointScan:0,rate:0,forecast:e.output,elapsed:0,standardEmployees:0,actualEmployees:0,manpower:{},otData:{},stages:[],issues:[]}];
    else return `Không tìm thấy ${wanted} trong dữ liệu ${shift==="night"?"ca đêm":"ca ngày"} ngày ${date}.`;
  }
  const totalIn=chosen.reduce((a,x)=>a+x.input,0), totalOut=chosen.reduce((a,x)=>a+x.output,0);
  const totalTarget=chosen.reduce((a,x)=>a+n(x.target),0);
  const last=[...chosen].map(x=>x.last).filter(Boolean).sort().at(-1);
  const isForecast=/dự kiến|du kien|dự báo|du bao|forecast|cuối ca|cuoi ca/i.test(text);
  const isTarget=/target|mục tiêu|muc tieu|hoàn thành|hoan thanh|%/i.test(text);
  const isIssue=/sự cố|su co|stop line|dừng chuyền|dung chuyen|nguyên nhân|nguyen nhan/i.test(text);
  const isAnalysis=/phân tích|phan tich|production analyst|analyst|hiệu suất tổng thể|hieu suat tong the/i.test(text);
  const isBottleneck=/bottleneck|nút thắt|nut that|điểm nghẽn|diem nghen|công đoạn chậm|cong doan cham/i.test(text);
  const isSmartAlert=/cảnh báo|canh bao|smart alert|cảnh báo sản xuất|canh bao san xuat/i.test(text);
  const isAdvisor=/tư vấn|tu van|production advisor|đề xuất hành động|de xuat hanh dong|nên làm gì|nen lam gi/i.test(text);
  const shiftLabel=shift==="night"?"CA ĐÊM":"CA NGÀY";

  // Each operational category is an independent report. Never append it to production output.
  if(isOT){
    const fields:[string,string,string,number][]=[
      ["1 giờ","standard_1","actual_1",1],
      ["2 giờ","standard_2","actual_2",2],
      ["2,5 giờ","standard_25","actual_25",2.5],
      ["3 giờ","standard_3","actual_3",3],
      ["3,5 giờ","standard_35","actual_35",3.5]
    ];
    const hasOT=chosen.some(x=>fields.some(([label,sk,ak])=>n(x.otData?.[sk])!==0||n(x.otData?.[ak])!==0));
    if(!hasOT)return `⏱️ BÁO CÁO OT ${shiftLabel}\nNgày sản xuất: ${date}\nKhông có dữ liệu đăng ký OT cho ngày/ca này.`;
    const metrics=(x:any)=>{
      const d=x.otData||{};
      const standard=fields.reduce((sum,[label,sk,ak,hours])=>sum+n(d[sk])*hours,0);
      const actual=fields.reduce((sum,[label,sk,ak,hours])=>sum+n(d[ak])*hours,0);
      return {standard,actual,balance:standard-actual};
    };
    const totalStandard=chosen.reduce((sum,x)=>sum+metrics(x).standard,0);
    const totalActual=chosen.reduce((sum,x)=>sum+metrics(x).actual,0);
    const totalManpower=chosen.reduce((sum,x)=>sum+n(x.actualEmployees),0);
    const fmtHour=(v:number)=>Number(v.toFixed(1)).toLocaleString("vi-VN");
    const cell=(v:number)=>v===0?"-":fmt(v);
    const out=[
      `⏱️ BÁO CÁO OT ${shiftLabel}`,
      `Ngày sản xuất: ${date}`,
      "TỔNG QUAN OT",
      `Tổng tiêu chuẩn OT: ${fmtHour(totalStandard)} giờ`,
      `Tổng đăng ký OT thực tế: ${fmtHour(totalActual)} giờ`,
      `Chênh lệch OT (Tiêu chuẩn - Đăng ký): ${fmtHour(totalStandard-totalActual)} giờ`,
      "",
      "ĐĂNG KÝ OT THEO MỨC GIỜ",
      "Line | "+fields.map(f=>f[0]+" (TC/ĐK/Balance)").join(" | ")
    ];
    for(const x of chosen){
      const d=x.otData||{};
      const cells=fields.map(([label,sk,ak,hours])=>{
        const s=n(d[sk]),a=n(d[ak]),b=s-a;
        return `${cell(s)}/${cell(a)}/${b===0?"-":(b>0?"+":"")+fmt(b)}`;
      });
      out.push(`${x.line_name} | ${cells.join(" | ")}`);
    }
    out.push("","TỔNG HỢP SỐ GIỜ OT","Line | Tiêu chuẩn (giờ) | Thực tế (giờ) | Balance (giờ)");
    for(const x of chosen){
      const m=metrics(x);
      out.push(`${x.line_name} | ${fmtHour(m.standard)} | ${fmtHour(m.actual)} | ${m.balance===0?"-":(m.balance>0?"+":"")+fmtHour(m.balance)}`);
    }
    out.push(`TỔNG | ${fmtHour(totalStandard)} | ${fmtHour(totalActual)} | ${fmtHour(totalStandard-totalActual)}`);
    // Keep the per-Line detail used by the existing dashboard chart parser.
    out.push("","CHI TIẾT OT THEO LINE");
    for(const x of chosen){
      const m=metrics(x);
      out.push(`Line: ${x.line_name}`,`Tiêu chuẩn: ${fmtHour(m.standard)} giờ OT`,`Tổng nhân lực: ${fmt(x.actualEmployees)} người`,`GAP: ${m.balance>0?"+":""}${fmtHour(m.balance)} giờ`);
    }
    out.push("",`TỔNG NHÂN LỰC: ${fmt(totalManpower)} người`);
    return out.join("\n");
  }
  if(isMan){
    const out=[`👥 BÁO CÁO NHÂN LỰC – ${shiftLabel}`,`Ngày sản xuất: ${date}`,`Số Line: ${chosen.length}`];
    for(const x of chosen){
      const m=x.manpower||{};
      out.push(`• ${x.line_name}: Tiêu chuẩn ${fmt(x.standardEmployees)} | Thực tế ${fmt(x.actualEmployees)} | GAP ${x.actualEmployees-x.standardEmployees>0?"+":""}${fmt(x.actualEmployees-x.standardEmployees)}`);
    }
    const standard=chosen.reduce((a,x)=>a+x.standardEmployees,0), actual=chosen.reduce((a,x)=>a+x.actualEmployees,0);
    out.push("",`TỔNG: Tiêu chuẩn ${fmt(standard)} | Thực tế ${fmt(actual)} | GAP ${actual-standard>0?"+":""}${fmt(actual-standard)}`);
    return out.join("\n");
  }
  if(isIssue){
    const issues=data.issues.filter((i:any)=>!wanted||(i.line_name||"").toLowerCase()===wanted.toLowerCase());
    const nowMs=Date.now();
    const durationMinutes=(i:any)=>{
      const start=i.started_at?new Date(i.started_at).getTime():NaN;
      if(!Number.isFinite(start))return 0;
      const end=i.ended_at?new Date(i.ended_at).getTime():nowMs;
      return Math.max(0,Math.round((end-start)/60000));
    };
    const machineOf=(i:any)=>{
      const d=String(i.description||"");
      const explicit=d.match(/(?:máy|may|machine|thiết bị|thiet bi)\s*[:：-]\s*([^\r\n]+)/i)?.[1]?.trim();
      const stage=d.match(/(?:công đoạn|cong doan|station)\s*[:：-]\s*([^\r\n]+)/i)?.[1]?.trim();
      const cause=d.match(/(?:nguyên nhân|nguyen nhan|cause)\s*[:：-]\s*([^\r\n]+)/i)?.[1]?.trim();
      const raw=explicit||stage||i.stage_name||"Chưa xác định";
      return {name:raw.replace(/\s+/g," ").slice(0,90),cause:cause||""};
    };
    const byLine=new Map<string,any>();
    for(const i of issues){
      const line=String(i.line_name||"Không rõ Line");
      const x=byLine.get(line)||{line:line,count:0,totalMinutes:0,open:0,machines:new Map<string,any>()};
      const minutes=durationMinutes(i),machine=machineOf(i);
      x.count++;x.totalMinutes+=minutes;
      if(!i.ended_at||i.status==="open"||i.status==="in_progress")x.open++;
      const m=x.machines.get(machine.name)||{name:machine.name,count:0,minutes:0,causes:new Set<string>()};
      m.count++;m.minutes+=minutes;if(machine.cause)m.causes.add(machine.cause);
      x.machines.set(machine.name,m);byLine.set(line,x);
    }
    const rows=[...byLine.values()].sort((a,b)=>a.totalMinutes-b.totalMinutes||a.count-b.count||a.line.localeCompare(b.line,"vi",{numeric:true}));
    const totalCount=issues.length,totalMinutes=issues.reduce((sum:number,i:any)=>sum+durationMinutes(i),0);
    const totalOpen=issues.filter((i:any)=>!i.ended_at||i.status==="open"||i.status==="in_progress").length;
    const out=["🛑 TỔNG HỢP STOP LINE – "+shiftLabel,"Ngày sản xuất: "+date,"Tổng số lần Stop: "+fmt(totalCount)+" | Tổng thời gian: "+fmt(totalMinutes)+" phút | Đang dừng: "+fmt(totalOpen)+" lần",""];
    for(const x of rows){
      const machines=[...x.machines.values()].sort((a,b)=>a.minutes-b.minutes||a.count-b.count||a.name.localeCompare(b.name,"vi"));
      out.push("• "+x.line+": "+fmt(x.count)+" lần | Tổng dừng: "+fmt(x.totalMinutes)+" phút"+(x.open?" | Đang dừng: "+fmt(x.open)+" lần":""));
      for(const m of machines){
        out.push("   - "+m.name+": "+fmt(m.count)+" lần, "+fmt(m.minutes)+" phút");
        const causes=[...m.causes].slice(0,2);
        if(causes.length)out.push("     Nguyên nhân: "+causes.join("; "));
      }
    }
    if(!rows.length)out.push("Không có dữ liệu Stop line trong ngày/ca này.");
    out.push("", "Thời gian của sự cố chưa chạy lại được tính đến thời điểm lập báo cáo.");
    return out.join("\n");
  }

  // Compact numeric-only production report. Column order is declared once, then reused for every line.
  const title=wanted?`📊 ${wanted} – ${shiftLabel}`:`📊 SẢN XUẤT ${shiftLabel}`;
  const totalPct=totalTarget>0?(totalOut/totalTarget*100).toFixed(1)+"%":"—";
  const reportPeriod=requested?`ĐẾN ${requested.label}`:"TOÀN CA";
  const out=[title+` – ${reportPeriod}`,`Ngày: ${date}`,`Input / Output / Target / %HT`,`TỔNG: ${fmt(totalIn)} / ${fmt(totalOut)} / ${fmt(totalTarget)} / ${totalPct}`,""];
  for(const x of [...chosen].sort((a,b)=>{const pa=a.target>0?a.output/a.target:0,pb=b.target>0?b.output/b.target:0;return pa-pb||a.output-b.output||a.line_name.localeCompare(b.line_name,"vi",{numeric:true});})){
    const completion=x.target>0?(x.output/x.target*100).toFixed(1)+"%":"—";
    out.push(`${x.line_name}: ${fmt(x.input)} / ${fmt(x.output)} / ${x.target>0?fmt(x.target):"—"} / ${completion}`);
  }
  if(isForecast){
    out.push("","DỰ BÁO CUỐI CA");
    for(const x of [...chosen].sort((a,b)=>a.forecast-b.forecast||a.line_name.localeCompare(b.line_name,"vi",{numeric:true})))out.push(`• ${x.line_name}: ${x.elapsed>0?fmt(x.forecast)+" sp":"Chưa đủ thời gian/sản lượng"}`);
    out.push("Dự báo ngoại suy theo tốc độ Output ERP từ đầu ca; không phải cam kết sản lượng.");
  }
  if(isTarget&&chosen.some(x=>x.target===0))out.push("","⚠️ Một số Line chưa có Target checkpoint nên không tính được % cho các Line đó.");
  if(isAnalysis){
    const valid=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0), ranked=[...valid].sort((a:any,b:any)=>(b.rate/b.uph)-(a.rate/a.uph)), zeroInput=chosen.filter((x:any)=>x.input>0&&x.output===0);
    out.push("","🧠 PHÂN TÍCH SẢN XUẤT",`• Tỷ lệ chuyển đổi Input → Output: ${totalIn>0?(totalOut/totalIn*100).toFixed(1)+"%":"Chưa đủ dữ liệu"}`);
    if(ranked.length){out.push(`• Nhịp tốt nhất so với UPH: ${ranked[0].line_name} (${(ranked[0].rate/ranked[0].uph*100).toFixed(1)}% UPH)`);out.push(`• Nhịp thấp nhất so với UPH: ${ranked[ranked.length-1].line_name} (${(ranked[ranked.length-1].rate/ranked[ranked.length-1].uph*100).toFixed(1)}% UPH)`);}else out.push("• Chưa đủ UPH và thời gian để so sánh nhịp.");
    if(zeroInput.length)out.push("• Input chưa có Output: "+zeroInput.map((x:any)=>x.line_name).join(", "));
  }
  if(isBottleneck){
    const stageTotals=new Map<string,number>();for(const x of chosen)for(const s of (x.stages||[]))stageTotals.set(s.stage_name,(stageTotals.get(s.stage_name)||0)+n(s.actual_qty));
    const stageRank=[...stageTotals.entries()].sort((a,b)=>a[1]-b[1]);out.push("","🔎 PHÂN TÍCH BOTTLENECK");
    if(stageRank.length>=2)out.push(`• Công đoạn có sản lượng ghi nhận thấp nhất: ${stageRank[0][0]} (${fmt(stageRank[0][1])})`,"• Đối chiếu thời điểm cập nhật và WIP trước khi kết luận.");
    else {const valid=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0), ranked=[...valid].sort((a:any,b:any)=>(a.rate/a.uph)-(b.rate/b.uph));if(ranked.length)out.push(`• Line có nhịp thấp nhất: ${ranked[0].line_name} (${(ranked[0].rate/ranked[0].uph*100).toFixed(1)}% UPH).`,"• Chưa đủ dữ liệu công đoạn để kết luận bottleneck nội bộ.");else out.push("Chưa đủ dữ liệu công đoạn/UPH để xác định bottleneck.");}
  }
  if(isSmartAlert){
    const alerts:string[]=[];for(const x of chosen){if(x.input>0&&x.output===0)alerts.push(`🔴 ${x.line_name}: Input ${fmt(x.input)} nhưng Output = 0.`);if(x.output>0&&x.uph>0&&x.elapsed>0&&x.rate/x.uph<0.7)alerts.push(`🟠 ${x.line_name}: tốc độ dưới 70% UPH.`);}
    out.push("","🚨 CẢNH BÁO SẢN XUẤT",...(alerts.length?alerts.slice(0,15):["Chưa phát hiện cảnh báo sản lượng theo điều kiện hiện tại."]));
  }
  if(isAdvisor){
    const zero=chosen.filter((x:any)=>x.input>0&&x.output===0), low=chosen.filter((x:any)=>x.uph>0&&x.elapsed>0&&x.rate/x.uph<0.7);
    out.push("","🧭 TƯ VẤN SẢN XUẤT");
    if(zero.length)out.push("1. Kiểm tra ghi nhận ERP/đầu ra tại: "+zero.map((x:any)=>x.line_name).join(", ")+".");
    if(low.length)out.push("2. Kiểm tra nhịp máy và WIP tại: "+low.map((x:any)=>x.line_name).join(", ")+".");
    if(!zero.length&&!low.length)out.push("Chưa có tín hiệu bất thường về sản lượng nổi bật; tiếp tục theo dõi Output theo giờ.");
    out.push("Khuyến nghị cần xác nhận tại hiện trường trước khi điều phối.");
  }
  if(last)out.push("",`ERP đồng bộ gần nhất: ${new Date(last).toLocaleString("vi-VN",{timeZone:TZ})}`);
  return out.join("\n");
}
function help(){
 return ["🤖 ILSUNG-TECH – TRỢ LÝ SẢN XUẤT","","• Báo cáo sản xuất ca đêm/ca ngày (Output, Target, % hoàn thành)","• Nhân lực / Nhân lực Line 3","• OT / OT Line 3 (Tiêu chuẩn, Thực tế, GAP)","• Tổng hợp Stop line (số lần, máy/công đoạn, tổng phút theo Line)","• Dự báo cuối ca","• Phân tích sản xuất","• Bottleneck / nút thắt","• Cảnh báo sản xuất","• Tư vấn sản xuất","• So sánh sản xuất hôm nay và hôm qua cùng ca","","Nguồn dữ liệu: ERP Output + Production Performance trên Supabase. Target chỉ hiển thị khi đã có dữ liệu thực tế khác 0."].join("\n");
}
function normIntent(s:string){return s.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d")}
function explicitCompareDates(text:string):string[] {
 const found:string[]=[];
 const re=/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})|\b(\d{4})-(\d{2})-(\d{2})\b/g;
 for(const m of text.matchAll(re)){
  const value=m[4]?m[4]+"-"+m[5]+"-"+m[6]:m[3]+"-"+m[2].padStart(2,"0")+"-"+m[1].padStart(2,"0");
  if(!found.includes(value))found.push(value);
 }
 return found.slice(0,2);
}
function previousDate(date:string){const d=new Date(date+"T12:00:00+07:00");d.setDate(d.getDate()-1);return new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d)}
async function compareReport(text:string){
 const dates=explicitCompareDates(text);
 const clean=text.replace(/hom qua|hôm qua|yesterday/ig,"").replace(/so sanh|so sánh/ig,"");
 const now=localNow(),parsed=shiftDate(clean,now),shift=parsed.shift,requested=parsed.requested;
 const date1=dates.length===2?dates[0]:dates.length===1?dates[0]:parsed.date;
 const date2=dates.length===2?dates[1]:previousDate(date1);
 const cutoff=requested?elapsedAtClock(shift,requested.hour,requested.minute):shiftElapsed(shift,now);
 const [data1,data2]=await Promise.all([load(date1,shift),load(date2,shift)]);
 const first=summarize(data1,shift,cutoff),second=summarize(data2,shift,cutoff),wanted=lineFrom(text);
 const names=[...new Set([...first.keys(),...second.keys()])].filter(x=>!/^(vật liệu|vat lieu|vp)$/i.test(x.trim())).filter(x=>!/^auto(?:\s|$)/i.test(x.trim())).filter(x=>!wanted||x.toLowerCase()===wanted.toLowerCase());
 if(!names.length)return "Chưa có dữ liệu ERP để so sánh hai ngày đã chọn.";
 const rows=names.map(name=>({name,a:n(first.get(name)?.output),b:n(second.get(name)?.output)})).sort((x,y)=>x.b-y.b||x.name.localeCompare(y.name,"vi",{numeric:true}));
 const sumA=rows.reduce((s,x)=>s+x.a,0),sumB=rows.reduce((s,x)=>s+x.b,0),delta=sumA-sumB;
 const timeLabel=requested?requested.label:"cùng mốc giờ hiện tại";
 const out=["📊 SO SÁNH SẢN XUẤT CÙNG CA","Ngày 1: "+date1+" · "+(shift==="night"?"Ca đêm":"Ca ngày"),"Ngày 2: "+date2+" · "+(shift==="night"?"Ca đêm":"Ca ngày"),"Mốc so sánh: "+timeLabel+" (lũy kế từ đầu ca, theo giờ kết thúc từng khung ERP)","","TỔNG OUTPUT: "+fmt(sumA)+" / "+fmt(sumB)+" | Chênh lệch "+(delta>0?"+":"")+fmt(delta),""];
 for(const x of rows)out.push(x.name+": "+fmt(x.a)+" / "+fmt(x.b)+" | "+(x.a-x.b>0?"+":"")+fmt(x.a-x.b));
 out.push("","Thứ tự số liệu: Ngày 1 / Ngày 2. Chỉ cộng các khung giờ đã kết thúc đến mốc so sánh.");
 return out.join("\n");
}
function inheritConversationContext(message:string,history:any[]){
 const q=normIntent(message);
 const followup=/(chi tiet|chi tiet hon|phan tich sau|vi sao|tai sao|nguyen nhan|con line|line nao|line\s*\d|the nao|bao cao tiep|tiep tuc|so sanh|cai nao|no thi sao|ket qua do|con gi|tiep)/.test(q);
 if(!followup)return message;
 const users=history.filter(x=>x&&x.role==="user"&&typeof x.content==="string");
 const prior=[...users].reverse().find(x=>/(ca dem|ca ngay|night shift|day shift|ot|tang ca|stop line|su co|dung chuyen|nhan luc|manpower|san xuat|output|target|scan|erp)/.test(normIntent(x.content)))?.content||users.at(-1)?.content||"";
 if(!prior)return message;
 const p=normIntent(prior),context:string[]=[];
 if(!/(ca dem|ca ngay|night shift|day shift)/.test(q)){if(/ca dem|night shift/.test(p))context.push("ca đêm");else if(/ca ngay|day shift/.test(p))context.push("ca ngày");}
 if(!/\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2}/.test(message)){const d=prior.match(/\b(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{4}|\d{4}-\d{2}-\d{2})\b/);if(d)context.push("ngày "+d[1]);}
 if(/\bot\b|tang ca/.test(p))context.push("báo cáo OT");else if(/stop line|su co|dung chuyen/.test(p))context.push("tổng hợp Stop line");else if(/nhan luc|manpower/.test(p))context.push("báo cáo nhân lực");else if(/san xuat|output|target|scan|erp/.test(p))context.push("báo cáo sản xuất phân tích sản xuất");
 const priorLine=prior.match(/\bLine\s*\d{1,2}\s*[A-Za-z]?\b/i);
 if(priorLine&&!/\bLine\s*\d{1,2}\s*[A-Za-z]?\b/i.test(message))context.push(priorLine[0]);
 return [message,...context].join(" ");
}
async function answerQuery(text:string,history:any[]=[]){
 text=inheritConversationContext(text,history);
 const q=normIntent(text);
 if(/(phan tich|chi tiet|nguyen nhan|vi sao).*(line nay|line do|line vua roi)|^(line nay|line do)$/.test(q)){
  const prior=[...history].reverse().find((x:any)=>x&&x.role==="user"&&typeof x.content==="string"&&/line nao.*(thap nhat|yeu nhat)|line.*(thap nhat|yeu nhat)/.test(normIntent(x.content)));
  if(prior){
   const base=await report(prior.content+" phân tích sản xuất");
   const rank=base.split("\n").find((x:string)=>/Nhịp thấp nhất so với UPH:/.test(x));
   const marker=rank?.indexOf("(")??-1;
   const line=rank&&marker>0?rank.slice(rank.indexOf(":")+1,marker).replace(/^\s*Line\s*/i,"Line ").trim():null;
   if(line){
    const detail=await report(line+" phân tích sản xuất cảnh báo sản xuất");
    const parts=detail.split("\n");
    const dateLine=parts.find((x:string)=>/^Ngày:/.test(x))||"";
    const row=parts.find((x:string)=>x.toLowerCase().startsWith(line.toLowerCase()+":"))||"";
    const rate=parts.find((x:string)=>/Nhịp thấp nhất so với UPH:/.test(x))||"";
    const alerts=parts.filter((x:string)=>x.startsWith("🔴")||x.startsWith("🟠"));
    return ["📌 PHÂN TÍCH "+line.toUpperCase(),dateLine,row,rate,...alerts].filter(Boolean).join("\n");
   }
  }
  return "Chưa xác định được Line từ câu hỏi trước. Bạn hãy hỏi lại “Line nào đang thấp nhất?” để tôi chọn đúng Line rồi phân tích.";
 }
 if(/line nao.*(thap nhat|yeu nhat)|line.*(thap nhat|yeu nhat)/.test(q)){
  const full=await report(text+" phân tích sản xuất");
  const dateLine=full.split("\n").find(x=>/^Ngày:/.test(x))||"";
  const ranking=full.split("\n").find(x=>/Nhịp thấp nhất so với UPH:/.test(x));
  if(ranking)return ["📌 KẾT QUẢ CÂU HỎI",dateLine,ranking.replace(/^•\s*/,"")].filter(Boolean).join("\n");
  return ["📌 KẾT QUẢ CÂU HỎI",dateLine,"Chưa đủ dữ liệu UPH và thời gian chạy để xác định Line thấp nhất."].filter(Boolean).join("\n");
 }
 if(/^(xin chao|chao|hello|hi|ban co the lam gi|tro giup|help)\b/.test(q)||q.includes("cau lenh mau"))return help().replace(/\\\\n/g,"\n");
 if(/so sanh|doi chieu/.test(q))return await compareReport(text);
 let prompt=text;
 if(/van de nghiem trong|line nao.*(van de|bat thuong|yeu|thap)|can xu ly ngay|uu tien xu ly|rui ro cao|line nao can uu tien/.test(q))prompt+=" cảnh báo sản xuất tư vấn sản xuất phân tích sản xuất";
 else if(/cong doan|wip|nghen|nut that|bottleneck/.test(q))prompt+=" bottleneck";
 else if(/tong quan ca|tinh hinh ca|bao cao tong hop|xep hang line|top line|line nao cao nhat|line nao thap nhat|hieu suat/.test(q))prompt+=" phân tích sản xuất cảnh báo sản xuất";
 else if(/du kien|du bao|cuoi ca/.test(q))prompt+=" dự kiến cuối ca";
 else if(/may nao.*(dung|stop)|stop line|su co|dung may|nguyen nhan dung|nguyen nhan su co/.test(q))prompt+=" tổng hợp Stop line";
 else if(/erp output|san luong theo gio/.test(q))prompt+=" báo cáo sản xuất";
 else if(/nhan luc|thieu nguoi|nhan vien/.test(q))prompt+=" báo cáo nhân lực";
 else if(/\bot\b|tang ca/.test(q))prompt+=" báo cáo OT";
 return await report(prompt);
}

const GROQ_MODEL=Deno.env.get("GROQ_MODEL")||"openai/gpt-oss-120b";
const AI_INSTRUCTIONS=`Bạn là Trợ lý điều hành sản xuất của IL SUNG TECH. Trả lời bằng tiếng Việt rõ ràng, chuyên nghiệp, súc tích.
Bạn phải dùng công cụ query_production_data trước khi kết luận bất kỳ số liệu vận hành nào. Không tự suy đoán hoặc bịa số liệu, nguyên nhân, trạng thái dữ liệu.
Hãy hiểu ngữ cảnh nhiều lượt: giữ nguyên ngày, ca, mốc giờ, Line và chủ đề từ hội thoại trước trừ khi người dùng đổi rõ ràng. Với câu hỏi tiếp nối như "còn Line đó?", "vì sao?", hãy tự diễn giải câu hỏi trước và truy vấn đầy đủ.
Chọn report_type đúng: production cho Output/Target/Scan/UPH/tiến độ; compare cho so sánh ngày/ca/mốc giờ; manpower cho nhân lực/GAP; ot cho tăng ca; stop_line cho sự cố/dừng chuyền; general khi chưa rõ nghiệp vụ.
Mọi báo cáo sản xuất và so sánh sản xuất phải loại Line Auto. Line Auto chỉ được hiển thị trong báo cáo nhân lực và OT. Không đưa Line Auto vào biểu đồ hay phần nhận định sản xuất.
Scan sản xuất phải lấy từ ERP Output, không thay bằng dữ liệu nhập máy ép/Scan ở Tab Nhập liệu. Target và thời gian làm việc phải theo công thức nghiệp vụ hiện có trong hệ thống.
Nếu dữ liệu thiếu, nói rõ dữ liệu/nguồn/ngày/ca/mốc giờ thiếu; không được nói "không có dữ liệu" chung chung nếu chưa xác định nguồn. Không tự bịa ví dụ thành dữ liệu thực tế.
Không được thay đổi dữ liệu, cập nhật, xóa, gửi hoặc thực hiện thao tác ghi. Chỉ truy vấn và phân tích.
Nếu người dùng chào hỏi, cảm ơn, hỏi khả năng hoặc hỏi hướng dẫn chung thì trả lời tự nhiên, giới thiệu ngắn gọn khả năng hỗ trợ; không gọi công cụ dữ liệu và không yêu cầu người dùng chọn lại danh mục.
Nếu người dùng hỏi tình hình, báo cáo, so sánh, phân tích hoặc nhắc đến số liệu vận hành thì phải gọi query_production_data với loại báo cáo phù hợp.
Trình bày kết quả theo thứ tự: kết luận chính, số liệu quan trọng, bất thường/rủi ro, hành động đề xuất.`;
async function groqAnswerQuery(message:string,history:any[]=[]){
 const apiKey=Deno.env.get("GROQ_API_KEY");
 if(!apiKey)throw new Error("GROQ_API_KEY chưa được cấu hình trong Supabase Manpower. Hãy thêm Secret GROQ_API_KEY để bật Groq Free.");
 const input:any[]=[];
 for(const item of history.slice(-8))input.push({role:item.role,content:item.content});
 input.push({role:"user",content:message});
 const tools=[{type:"function",name:"query_production_data",description:"Truy vấn báo cáo vận hành thực tế trong Supabase/ERP. Bắt buộc gọi trước khi đưa ra số liệu hoặc kết luận vận hành.",strict:true,parameters:{type:"object",properties:{query:{type:"string",description:"Câu truy vấn đầy đủ, bao gồm ngày, ca, mốc giờ, Line và ngữ cảnh đã kế thừa."},report_type:{type:"string",enum:["production","compare","manpower","ot","stop_line","general"]}},required:["query","report_type"],additionalProperties:false}}];
 const call=async(payload:any)=>{
  const res=await fetch("https://api.groq.com/openai/v1/responses",{method:"POST",headers:{"Authorization":"Bearer "+apiKey,"Content-Type":"application/json"},body:JSON.stringify(payload)});
  const data=await res.json();
  if(!res.ok)throw new Error("Groq API ("+res.status+"): "+String(data?.error?.message||"Không thể xử lý yêu cầu").slice(0,300));
  return data;
 };
 const extractText=(data:any)=>{
  if(typeof data?.output_text==="string"&&data.output_text.trim())return data.output_text.trim();
  const parts=(data?.output||[]).filter((x:any)=>x.type==="message").flatMap((x:any)=>Array.isArray(x.content)?x.content:[]);
  return parts.filter((x:any)=>x.type==="output_text"||x.type==="text").map((x:any)=>String(x.text||"")).filter(Boolean).join(String.fromCharCode(10)).trim();
 };
 const first=await call({model:GROQ_MODEL,instructions:AI_INSTRUCTIONS,input,tools,tool_choice:"auto",max_output_tokens:1000});
 const calls=(first.output||[]).filter((x:any)=>x.type==="function_call"&&x.name==="query_production_data");
 if(!calls.length){
  const conversational=extractText(first);
  return {answer:conversational||"Xin chào! Tôi là IL SUNG-Tech Production Assistant. Tôi có thể hỗ trợ báo cáo sản xuất, Target/Output/Scan, phân tích từng Line, nhân lực, OT, Stop line và so sánh hai ngày. Anh cứ đặt câu hỏi tự nhiên, tôi sẽ tự xác định dữ liệu cần truy vấn.",reportText:"",usedAI:true};
 }
 const callOutputs:any[]=[];
 let reportText="";
 for(const c of calls.slice(0,2)){
  let args:any;
  try{args=JSON.parse(c.arguments||"{}")}catch{args={query:message,report_type:"general"}}
  const query=String(args.query||message).slice(0,2000),type=String(args.report_type||"general");
  if(type==="compare")reportText=await compareReport(query);
  else if(type==="production")reportText=await report(query+" phân tích sản xuất");
  else if(type==="manpower")reportText=await report(query+" báo cáo nhân lực");
  else if(type==="ot")reportText=await report(query+" báo cáo OT");
  else if(type==="stop_line")reportText=await report(query+" tổng hợp Stop line");
  else reportText=await answerQuery(query,history);
  callOutputs.push({type:"function_call_output",call_id:c.call_id,output:reportText});
 }
 // Trả thẳng kết quả đã truy vấn từ Supabase. Không gọi Groq lần hai:
 // Groq có thể tự phát sinh function_call dù tool_choice mặc định là none,
 // khiến Edge Function trả HTTP 500 sau khi dữ liệu đã được truy vấn thành công.
 return {answer:reportText,reportText,usedAI:true};
}

const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json"};
async function buildAssistantDashboard(reportText:string){
 const wasm=await import("https://esm.sh/@resvg/resvg-wasm@2.6.2");
 if(!(globalThis as any).__IL_RESvg_WASM_READY){const wr=await fetch("https://unpkg.com/@resvg/resvg-wasm@2.6.2/index_bg.wasm");if(!wr.ok)throw new Error("Cannot load SVG renderer WASM: "+wr.status);await wasm.initWasm(wr);(globalThis as any).__IL_RESvg_WASM_READY=true;}
 const fontUrl="https://raw.githubusercontent.com/google/fonts/main/ofl/notosans/NotoSans%5Bwdth%2Cwght%5D.ttf";
 const fr=await fetch(fontUrl);if(!fr.ok)throw new Error("Cannot load Noto Sans font: "+fr.status);
 const fontBytes=new Uint8Array(await fr.arrayBuffer());if(fontBytes.length<10000)throw new Error("Noto Sans font incomplete");
 const esc=(v:string)=>v.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
 const raw=String(reportText||"").replace(/\r/g,"").split("\n");
 const lines:string[]=[];
 for(const line of raw){if(!line.trim()){lines.push("");continue;}let rest=line;while(rest.length>78){let cut=rest.lastIndexOf(" ",78);if(cut<35)cut=78;lines.push(rest.slice(0,cut));rest=rest.slice(cut).trimStart();}lines.push(rest);}
 const pages:string[][]=[];for(let i=0;i<lines.length;i+=22)pages.push(lines.slice(i,i+22));if(!pages.length)pages.push(["Không có dữ liệu"]);
 const title=(raw.find(x=>x.trim())||"BÁO CÁO IL SUNG TECH").slice(0,90);
 const otRows:{label:string;standard:number;manpower:number;gap:number}[]=[];
 const parseNum=(v:string)=>{const t=v.trim();if(/^\d{1,3}(?:\.\d{3})+$/.test(t))return Number(t.replace(/\./g,""));return Number(t.replace(/,/g,"."));};
 for(let i=0;i<raw.length;i++){
  const line=raw[i].trim();
  const named=line.match(/^(?:[•-]\s*)?Line\s*:\s*(Line\s*.+)$/i);
  const compact=line.match(/^(?:[•-]\s*)?(Line\s*[^:：]+)[:：]\s*Tiêu chuẩn\s*:?\s*([\d.,]+)\s*giờ\s*OT/i);
  if(compact){
   const block=raw.slice(i,i+4).join(" ");
   const sm=block.match(/Tiêu chuẩn\s*:?\s*([\d.,]+)\s*giờ\s*OT/i),mm=block.match(/Tổng nhân lực\s*:?\s*([\d.,]+)\s*người/i),gm=block.match(/GAP\s*:?\s*([+\-]?[\d.,]+)\s*giờ/i);
   if(sm&&mm&&gm){const row={label:compact[1].trim(),standard:parseNum(sm[1]),manpower:parseNum(mm[1]),gap:parseNum(gm[1])};if([row.standard,row.manpower,row.gap].every(Number.isFinite))otRows.push(row);}
   continue;
  }
  if(named){
   const block=raw.slice(i+1,i+4).join(" ");
   const sm=block.match(/Tiêu chuẩn\s*:?\s*([\d.,]+)\s*giờ\s*OT/i),mm=block.match(/Tổng nhân lực\s*:?\s*([\d.,]+)\s*người/i),gm=block.match(/GAP\s*:?\s*([+\-]?[\d.,]+)\s*giờ/i);
   if(sm&&mm&&gm){const row={label:named[1].trim(),standard:parseNum(sm[1]),manpower:parseNum(mm[1]),gap:parseNum(gm[1])};if([row.standard,row.manpower,row.gap].every(Number.isFinite))otRows.push(row);}
  }
 }
 otRows.sort((a,b)=>a.gap-b.gap||a.label.localeCompare(b.label,"vi",{numeric:true}));
 const isOT=reportText.includes("Tiêu chuẩn OT")||/⏱️\s*OT/i.test(reportText)||/Tiêu chuẩn\s*:?\s*[0-9.,]+\s*giờ\s*OT/i.test(reportText);
 const stopRows=raw.map(line=>{const m=line.match(/^\s*[•-]?\s*(Line\s*[^:：]+)[:：]\s*(\d+)\s*lần\s*\|\s*Tổng\s*dừng:\s*(\d+)\s*phút/i);return m?{label:m[1].trim(),count:Number(m[2]),minutes:Number(m[3])}:null;}).filter((x):x is {label:string;count:number;minutes:number}=>!!x).slice(0,10);
 const prodRows=raw.map(line=>{const m=line.match(/^\s*(Line\s*[^:：]+)[:：]\s*([0-9][0-9.,]*)\s*\/\s*([0-9][0-9.,]*)\s*\/\s*([0-9][0-9.,]*)/i);if(!m)return null;const n=(v:string)=>Number(v.replace(/,/g,"").replace(/\.(?=\d{3}(?:\D|$))/g,""));return {label:m[1].trim(),input:n(m[2]),output:n(m[3]),target:n(m[4])};}).filter((x):x is {label:string;input:number;output:number;target:number}=>!!x&&Number.isFinite(x.output)&&Number.isFinite(x.target)).slice(0,10);
 const compareRows=raw.map(line=>{const m=line.match(/^\s*(Line\s*[^:：]+)[:：]\s*([+\-]?[0-9][0-9.,]*)\s*\/\s*([+\-]?[0-9][0-9.,]*)\s*\|/i);if(!m)return null;const n=(v:string)=>Number(v.replace(/\.(?=\d{3}(?:\D|$))/g,"").replace(/,/g,""));return {label:m[1].trim(),day1:n(m[2]),day2:n(m[3])};}).filter((x):x is {label:string;day1:number;day2:number}=>!!x&&Number.isFinite(x.day1)&&Number.isFinite(x.day2)).slice(0,10);
 const isCompare=/SO SÁNH SẢN XUẤT CÙNG CA|TỔNG OUTPUT:/i.test(reportText);
 const isStop=/STOP\s*LINE|TỔNG HỢP STOP/i.test(reportText);
 const chartRows=isStop?[...stopRows].sort((a,b)=>a.minutes-b.minutes||a.count-b.count||a.label.localeCompare(b.label,"vi",{numeric:true})):[...prodRows].sort((a,b)=>(a.target>0?a.output/a.target:0)-(b.target>0?b.output/b.target:0)||a.output-b.output||a.label.localeCompare(b.label,"vi",{numeric:true}));
 const maxChart=Math.max(1,...(isCompare?compareRows.flatMap(x=>[x.day1,x.day2]):isStop?stopRows.flatMap(x=>[x.count,x.minutes]):prodRows.flatMap(x=>[x.output,x.target])));
 const chartSvg=isCompare&&compareRows.length?'<rect x="70" y="285" width="1660" height="390" rx="22" fill="#ffffff"/><text x="110" y="340" font-family="Noto Sans" font-size="30" font-weight="700" fill="#173a5e">SO SÁNH OUTPUT HAI NGÀY THEO LINE</text><rect x="1080" y="315" width="18" height="18" rx="4" fill="#18a999"/><text x="1108" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Ngày 1</text><rect x="1300" y="315" width="18" height="18" rx="4" fill="#e6a23c"/><text x="1328" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Ngày 2</text>'+compareRows.map((x,i)=>{const y=390+i*34,w1=Math.max(2,Math.round(720*x.day1/maxChart)),w2=Math.max(2,Math.round(720*x.day2/maxChart));return '<text x="110" y="'+(y+5)+'" font-family="Noto Sans" font-size="21" fill="#25364a">'+esc(x.label.slice(0,24))+'</text><rect x="430" y="'+(y-18)+'" width="720" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-18)+'" width="'+w1+'" height="12" rx="6" fill="#18a999"/><rect x="430" y="'+(y-2)+'" width="720" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-2)+'" width="'+w2+'" height="12" rx="6" fill="#e6a23c"/><text x="1170" y="'+(y+5)+'" font-family="Noto Sans" font-size="18" fill="#173a5e">'+esc(x.day1.toLocaleString("en-US"))+' / '+esc(x.day2.toLocaleString("en-US"))+'</text>';}).join("")+'<text x="110" y="660" font-family="Noto Sans" font-size="18" fill="#718096">Giá trị theo thứ tự Ngày 1 / Ngày 2 · Chỉ hiển thị các Line có dữ liệu ERP</text>':isOT&&otRows.length?'<rect x="70" y="285" width="1660" height="390" rx="22" fill="#ffffff"/><text x="110" y="340" font-family="Noto Sans" font-size="30" font-weight="700" fill="#173a5e">OT THEO LINE • TIÊU CHUẨN OT</text><rect x="1080" y="315" width="18" height="18" rx="4" fill="#18a999"/><text x="1108" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Tiêu chuẩn</text>'+otRows.map((x,i)=>{const x0=160+i*130,base=590,maxH=205,scale=Math.max(1,...otRows.map(z=>z.standard)),h=Math.max(2,Math.round(maxH*x.standard/scale));return '<rect x="'+(x0+20)+'" y="'+(base-h)+'" width="58" height="'+h+'" rx="5" fill="#18a999"/><text x="'+(x0+49)+'" y="'+(base-h-36)+'" text-anchor="middle" font-family="Noto Sans" font-size="19" font-weight="700" fill="'+(x.gap>0?"#dc2626":x.gap<0?"#15803d":"#526579")+'">GAP '+(x.gap>0?"+":"")+x.gap.toFixed(1)+'</text><text x="'+(x0+49)+'" y="'+(base-h-12)+'" text-anchor="middle" font-family="Noto Sans" font-size="15" fill="#173a5e">'+x.standard.toFixed(1)+'h</text><text x="'+(x0+49)+'" y="620" text-anchor="middle" font-family="Noto Sans" font-size="17" font-weight="700" fill="#25364a">'+esc(x.label)+'</text>';}).join("")+"":isStop&&stopRows.length?'<rect x="70" y="285" width="1660" height="390" rx="22" fill="#ffffff"/><text x="110" y="340" font-family="Noto Sans" font-size="30" font-weight="700" fill="#173a5e">STOP LINE THEO TỪNG LINE</text><rect x="1080" y="315" width="18" height="18" rx="4" fill="#18a999"/><text x="1108" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Số lần dừng</text><rect x="1320" y="315" width="18" height="18" rx="4" fill="#e6a23c"/><text x="1348" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Phút dừng</text>'+stopRows.map((x,i)=>{const y=395+i*34,w1=Math.max(3,Math.round(780*x.count/maxChart)),w2=Math.max(3,Math.round(780*x.minutes/maxChart));return '<text x="110" y="'+(y+5)+'" font-family="Noto Sans" font-size="22" fill="#25364a">'+esc(x.label)+'</text><rect x="430" y="'+(y-18)+'" width="780" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-18)+'" width="'+w1+'" height="12" rx="6" fill="#18a999"/><rect x="430" y="'+(y-2)+'" width="780" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-2)+'" width="'+w2+'" height="12" rx="6" fill="#e6a23c"/><text x="1240" y="'+(y+5)+'" font-family="Noto Sans" font-size="18" fill="#173a5e">'+x.count+' lần / '+x.minutes+' phút</text>';}).join("")+'<text x="110" y="660" font-family="Noto Sans" font-size="18" fill="#718096">So sánh số lần dừng và tổng thời gian dừng theo Line</text>':!isStop&&prodRows.length?'<rect x="70" y="285" width="1660" height="390" rx="22" fill="#ffffff"/><text x="110" y="340" font-family="Noto Sans" font-size="30" font-weight="700" fill="#173a5e">OUTPUT SO VỚI TARGET THEO LINE</text><rect x="1120" y="315" width="18" height="18" rx="4" fill="#18a999"/><text x="1148" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Output</text><rect x="1300" y="315" width="18" height="18" rx="4" fill="#e6a23c"/><text x="1328" y="332" font-family="Noto Sans" font-size="18" fill="#526579">Target</text>'+prodRows.map((x,i)=>{const y=390+i*34,wo=Math.max(2,Math.round(850*x.output/maxChart)),wt=Math.max(2,Math.round(850*x.target/maxChart));return '<text x="110" y="'+(y+5)+'" font-family="Noto Sans" font-size="21" fill="#25364a">'+esc(x.label.slice(0,24))+'</text><rect x="430" y="'+(y-18)+'" width="850" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-18)+'" width="'+wo+'" height="12" rx="6" fill="#18a999"/><rect x="430" y="'+(y-2)+'" width="850" height="12" rx="6" fill="#eef2f7"/><rect x="430" y="'+(y-2)+'" width="'+wt+'" height="12" rx="6" fill="#e6a23c"/><text x="1310" y="'+(y+5)+'" font-family="Noto Sans" font-size="18" fill="#173a5e">O: '+esc(x.output.toLocaleString("en-US"))+' / T: '+esc(x.target.toLocaleString("en-US"))+'</text>';}).join("")+'<text x="110" y="660" font-family="Noto Sans" font-size="18" fill="#718096">So sánh Output và Target theo từng Line</text>':'<rect x="70" y="285" width="1660" height="140" rx="22" fill="#ffffff"/><text x="110" y="345" font-family="Noto Sans" font-size="28" font-weight="700" fill="#173a5e">TỔNG QUAN CHỈ SỐ</text><text x="110" y="395" font-family="Noto Sans" font-size="22" fill="#526579">'+(isStop?'Không tìm thấy dòng dữ liệu Line theo mẫu số lần và phút dừng.':'Chưa có chuỗi Output/Target theo Line để so sánh.')+'</text>';
 const images:string[]=[];
 for(let pi=0;pi<pages.length;pi++){
  const page=pages[pi],W=1800,rowH=58,top=pi===0?750:330,H=top+page.length*rowH+130;
  const body=page.map((line,i)=>{const y=top+i*rowH;const blank=!line.trim();const head=/^(📊|👥|🚨|🧠|🧭|🛑|⚠️|TỔNG|TOTAL|STOP LINE|BÁO CÁO)/i.test(line.trim());return blank?"":'<rect x="70" y="'+(y-38)+'" width="1660" height="48" rx="8" fill="'+(head?"#e8f0f8":(i%2?"#f7f9fc":"#ffffff"))+'"/><text x="105" y="'+y+'" font-family="Noto Sans" font-size="'+(head?27:25)+'" font-weight="'+(head?700:500)+'" fill="'+(head?"#173a5e":"#25364a")+'">'+esc(line)+'</text>';}).join("");
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+W+'" height="'+H+'" viewBox="0 0 '+W+' '+H+'"><rect width="100%" height="100%" fill="#eef2f7"/><rect width="'+W+'" height="255" fill="#142f50"/><rect width="'+W+'" height="12" fill="#20b5a6"/><text x="70" y="75" font-family="Noto Sans" font-size="23" font-weight="700" letter-spacing="3" fill="#b8cbe0">IL SUNG TECH  /  PRODUCTION INTELLIGENCE</text><text x="70" y="155" font-family="Noto Sans" font-size="43" font-weight="700" fill="#ffffff">'+esc(title)+'</text><text x="70" y="210" font-family="Noto Sans" font-size="23" fill="#d6e3f0">BÁO CÁO VẬN HÀNH  •  TRANG '+(pi+1)+' / '+pages.length+'</text>'+(pi===0?chartSvg:"")+body+'<text x="70" y="'+(H-35)+'" font-family="Noto Sans" font-size="20" fill="#718096">IL SUNG TECH  •  DỮ LIỆU TỪ PRODUCTION PERFORMANCE / ERP</text></svg>';
  const renderer=new wasm.Resvg(svg,{fitTo:{mode:"width",value:1800},font:{fontBuffers:[fontBytes],loadSystemFonts:false,defaultFontFamily:"Noto Sans",sansSerifFamily:"Noto Sans"}});
  const png=renderer.render().asPng();let binary="";for(let i=0;i<png.length;i+=32768){binary+=String.fromCharCode(...png.subarray(i,Math.min(i+32768,png.length)));}images.push(btoa(binary));
 }
 return images;
}

Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return Response.json({ok:false,error:"Method not allowed"},{status:405,headers:cors});
 try{
  const auth=req.headers.get("Authorization")||"";
  if(!auth.startsWith("Bearer "))return Response.json({ok:false,error:"Vui lòng đăng nhập lại."},{status:401,headers:cors});
  const userRes=await fetch(SUPA+"/auth/v1/user",{headers:{apikey:DBKEY,Authorization:auth}});
  if(!userRes.ok)return Response.json({ok:false,error:"Phiên đăng nhập không hợp lệ."},{status:401,headers:cors});
  const user=await userRes.json();
  const profile=await db("profiles?select=approved,role&id=eq."+encodeURIComponent(user.id)+"&limit=1");
  if(!profile?.[0]?.approved)return Response.json({ok:false,error:"Tài khoản chưa được phê duyệt."},{status:403,headers:cors});
  const body=await req.json(),message=String(body?.message||"").trim(),history=Array.isArray(body?.history)?body.history.slice(-8).filter((x:any)=>x&&["user","assistant"].includes(x.role)&&typeof x.content==="string").map((x:any)=>({role:x.role,content:x.content.slice(0,1200)})):[];
  if(!message)return Response.json({ok:false,error:"Bạn chưa nhập câu hỏi."},{status:400,headers:cors});
  if(message.length>2000)return Response.json({ok:false,error:"Câu hỏi tối đa 2.000 ký tự."},{status:400,headers:cors});
  // Explicit report requests use the current message only; chat history cannot override its shift/date.
  const explicitDataRequest=/(báo cáo|bao cao|tổng hợp|tong hop|so sánh|so sanh|phân tích|phan tich)/i.test(message)
    && /(nhân lực|nhan luc|manpower|sản xuất|san xuat|output|target|scan|stop line|sự cố|su co|OT|tăng ca|tang ca)/i.test(message);
  const directAnswer=explicitDataRequest?await answerQuery(message,[]):null;
  const aiResult=explicitDataRequest?{answer:directAnswer,reportText:directAnswer}:await groqAnswerQuery(message,history);
  const answer=aiResult.answer;
  const dashboardSource=aiResult.reportText||answer;
  const images=answer.startsWith("📌 KẾT QUẢ CÂU HỎI")||answer.startsWith("📌 PHÂN TÍCH")?[]:await buildAssistantDashboard(dashboardSource);
  const imageOnly=/\bot\b|báo cáo ot|overtime/i.test(message)&&/ca đêm|ca dem|night/i.test(message);
  return Response.json({ok:true,answer,images,image_only:imageOnly,ai_mode:"groq",ai_provider:"groq",model:GROQ_MODEL,source:"Supabase · ERP Output · Production Performance",generated_at:new Date().toISOString()},{headers:cors});
 }catch(e){
  const detail=String(e);
  console.error("production-assistant error",e);
  if(/GROQ_API_KEY chưa được cấu hình/i.test(detail)){
    return Response.json({ok:false,code:"GROQ_KEY_MISSING",error:detail},{status:503,headers:cors});
  }
  if(/Groq API \(429\)/i.test(detail)){
    return Response.json({ok:false,code:"GROQ_RATE_LIMIT",error:"Groq Free đã chạm giới hạn yêu cầu hoặc token. Hãy đợi theo thời gian reset của Groq rồi thử lại. Báo cáo chưa được tạo."},{status:429,headers:cors});
  }
  if(/Groq API \(401\)/i.test(detail)){
    return Response.json({ok:false,code:"GROQ_INVALID_KEY",error:"Groq không chấp nhận API key (401). Kiểm tra Secret GROQ_API_KEY trong Supabase Manpower."},{status:502,headers:cors});
  }
  return Response.json({ok:false,error:"Không thể tạo báo cáo: "+detail.slice(0,350)},{status:500,headers:cors});
 }
});