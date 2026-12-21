import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const SUPA=Deno.env.get("SUPABASE_URL")!;
const KEY=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const TZ="Asia/Ho_Chi_Minh";
const headers={apikey:KEY,Authorization:"Bearer "+KEY,"Content-Type":"application/json"};
const norm=(s:string)=>s.toLocaleLowerCase("vi").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/đ/g,"d");
async function req(path:string,method="GET",body?:any,prefer?:string){
 const r=await fetch(SUPA+"/rest/v1/"+path,{method,headers:{...headers,Accept:"application/json",...(prefer?{Prefer:prefer}:{})},...(body?{body:JSON.stringify(body)}:{})});
 const t=await r.text(); if(!r.ok)throw new Error("DB "+r.status+": "+t.slice(0,400)); return t?JSON.parse(t):null;
}
function parse(msg:any){
 const text=String(msg.message_text||"").trim(), s=norm(text), lineM=text.match(/line\s*([0-9]{1,2}\s*[a-z]?)/i);
 const line=lineM?"Line "+lineM[1].replace(/\s+/g,"").replace(/^0+(?=\d)/,"").toUpperCase():null;
 const modelM=text.match(/(?:model|ma hang|mã hàng)\s*[:：]?\s*([^\r\n]+)/i);
 const model=modelM?modelM[1].trim().replace(/[;,]+$/,"").slice(0,40):null;
 const num=(re:RegExp)=>{const m=text.match(re);return m?Number(m[1].replace(/\./g,"").replace(",",".")):null};
 const qty=num(/(?:thuc te|hien tai|co|tong|so luong|san luong|output|input|qty|pcs|sp|cai|san pham)\s*[:=]?\s*([0-9][0-9.,]*)/i) ?? num(/(?:laser|dmc|wlt|vswr|vision|input)\s*[:= -]*([0-9][0-9.,]*)/i);
 const startM=text.match(/(?:thoi gian\\s*)?bat dau dung\\s*[:：]?\\s*(\\d{1,2})(?::|h)(\\d{2})/i)
   || text.match(/(?:start(?:ed)?(?: at)?|dung luc)\\s*[:：]?\\s*(\\d{1,2})(?::|h)(\\d{2})/i);
 const endM=text.match(/(?:thoi gian\\s*)?chay lai\\s*[:：]?\\s*(\\d{1,2})(?::|h)(\\d{2})/i)
   || text.match(/(?:thoi gian\\s*)?(?:ket thuc|end(?: at)?)\\s*[:：]?\\s*(\\d{1,2})(?::|h)(\\d{2})/i);
 const startClock=startM?{hour:Number(startM[1]),minute:Number(startM[2])}:null;
 const endClock=endM?{hour:Number(endM[1]),minute:Number(endM[2])}:null;
 const incident=/stop.?line|su co|dung chuyen|hong may|loi may|may loi|machine down/.test(s);
 const manpower=/nhan luc|nhan vien|cong nhan|di lam|thieu nguoi|manpower/.test(s);
 const ot=/\bot\b|tang ca|overtime/.test(s);
 const production=/san luong|output|input|scan|uph|model|test dmc|test wlt|test vswr|test vision|laser|ass y|metalsheet/.test(s);
 let category=incident?"incident":manpower?"manpower":ot?"ot":production?"production":"other";
 const count=num(/([0-9][0-9.,]*)\s*(?:nguoi|nhan vien|cong nhan)/i) ?? qty;
 const hourM=text.match(/(1|2|2\.5|2,5|3|3\.5|3,5)\s*(?:h|gio)/i);
 const hour=hourM?Number(hourM[1].replace(",",".")):null;
 const stage=/laser/i.test(s)?"Laser Welding":/dmc/i.test(s)?"Test DMC":/wlt/i.test(s)?"Test WLT":/vswr/i.test(s)?"Test VSWR":/vision/i.test(s)?"Test Vision":/metalsheet/i.test(s)?"Attach Metalsheet":/press v3|dau chuyen|cuoi chuyen/i.test(s)?"Assy Press V3 (Đầu chuyền)":/input/i.test(s)?"Input":null;
 return {text,s,line,model,category,count,hour,stage,qty,incident,startClock,endClock};
}
async function dayFor(at:string){
 const p=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",hourCycle:"h23"}).formatToParts(new Date(at));
 const get=(k:string)=>p.find(x=>x.type===k)?.value||"";
 let date=get("year")+"-"+get("month")+"-"+get("day"),hour=Number(get("hour")),shift=(hour>=8&&hour<20)?"day":"night";
 if(shift==="night"&&hour<8){const d=new Date(date+"T12:00:00+07:00");d.setDate(d.getDate()-1);date=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d)}
 return {date,shift,hour};
}
function clockDate(date:string,clock:{hour:number;minute:number},nextDay=false){
 const d=new Date(date+"T12:00:00+07:00");
 if(nextDay)d.setDate(d.getDate()+1);
 const day=new Intl.DateTimeFormat("en-CA",{timeZone:TZ,year:"numeric",month:"2-digit",day:"2-digit"}).format(d);
 return new Date(day+"T"+String(clock.hour).padStart(2,"0")+":"+String(clock.minute).padStart(2,"0")+":00+07:00");
}
async function isAdmin(req0:Request){
 const auth=req0.headers.get("Authorization")||"";
 if(auth==="Bearer "+KEY)return true;
 const r=await fetch(SUPA+"/auth/v1/user",{headers:{apikey:KEY,Authorization:auth}});
 if(!r.ok)return false;const u=await r.json();
 const p=await req("profiles?select=role,approved&id=eq."+encodeURIComponent(u.id)+"&limit=1");
 return p?.[0]?.approved===true&&p?.[0]?.role==="admin";
}
async function processMessage(id:string,force:boolean,categoryOverride?:string,lineOverride?:string,quantityOverride?:number|null){
 const rows=await req("zalo_inbound_messages?select=*&id=eq."+encodeURIComponent(id)+"&limit=1");
 const m=rows?.[0];if(!m)throw new Error("Tin nhắn không tồn tại");
 if(m.applied_table&&m.applied_record_id)return {status:"already_applied",table:m.applied_table,id:m.applied_record_id};
 const p=parse(m);if(["production","manpower","ot","incident","other"].includes(String(categoryOverride||"")))p.category=categoryOverride;if(lineOverride)p.line=lineOverride;if(quantityOverride!==undefined&&quantityOverride!==null){p.qty=quantityOverride;p.count=quantityOverride;} if(p.category==="incident")p.incident=true; const at=m.message_at||m.received_at,{date,shift}=await dayFor(at);
 const needs=(reason:string,confidence=0.4)=>req("zalo_inbound_messages?id=eq."+encodeURIComponent(id),"PATCH",{category:p.category,extracted_data:{...(m.extracted_data||{}),line:p.line,model:p.model,quantity:p.qty??p.count,stage:p.stage,ot_hours:p.hour,production_date:date,shift},confidence,requires_review:true,review_status:"pending",parse_status:"review_required",processing_error:reason});
 if(!p.line)return await needs("Không xác định được Line trong tin nhắn.");
 const days=await req("perf_days?select=id,production_date,shift,created_by&production_date=eq."+date+"&shift=eq."+shift+"&limit=1");
 if(!days?.length)return await needs("Chưa có ngày/ca tương ứng trong Production Performance.");
 const day=days[0],lines=await req("perf_lines?select=id,line_name,model&day_id=eq."+day.id+"&line_name=eq."+encodeURIComponent(p.line)+"&limit=2");
 if(lines.length!==1)return await needs("Line trong tin nhắn không khớp duy nhất với Line đang sản xuất ở đúng ngày/ca theo thời điểm gửi.");
 const line=lines[0];
 // A message is auto-confirmed only when its Line belongs to the exact
 // production date/shift derived from the Zalo message timestamp.
 // If a Model is supplied, it must also agree with the configured active Line.
 if(p.model){
   const compact=(v:string)=>norm(v).replace(/[^a-z0-9]/g,"");
   const messageModel=compact(p.model),configuredModel=compact(String(line.model||""));
   if(messageModel&&configuredModel&&!messageModel.includes(configuredModel)&&!configuredModel.includes(messageModel)){
     return await needs("Model trong tin nhắn ("+p.model+") không khớp Model đang cấu hình cho "+line.line_name+" ("+String(line.model||"chưa cấu hình")+"). Cần xác nhận.",0.55);
   }
 }
 if(p.category==="incident"&&p.incident){
   if(!day.created_by)return await needs("Ngày sản xuất chưa có người tạo để ghi nhận nhật ký Stop line.",0.65);
   let start=new Date(at);
   if(p.startClock){
     const startNextDay=shift==="night"&&p.startClock.hour<8;
     start=clockDate(date,p.startClock,startNextDay);
   }
   let end:Date|null=null;
   if(p.endClock){
     const startMinutes=p.startClock?p.startClock.hour*60+p.startClock.minute:null;
     const endMinutes=p.endClock.hour*60+p.endClock.minute;
     const endNextDay=(shift==="night"&&p.endClock.hour<8)
       || (startMinutes!==null&&endMinutes<=startMinutes);
     end=clockDate(date,p.endClock,endNextDay);
   }
   const cat=/nhan luc|thieu nguoi/.test(p.s)?"Thiếu nhân lực":/vat lieu|nguyen lieu/.test(p.s)?"Thiếu nguyên liệu":/chat luong|quality/.test(p.s)?"Chất lượng":/thao tac/.test(p.s)?"Thao tác":/may|laser|press|machine/.test(p.s)?"Máy móc":"Khác";
   const stage=p.stage||(/laser/.test(p.s)?"Laser Welding":/press/.test(p.s)?"Assy Press V3 (Đầu chuyền)":"Khác");
   const created=await req("perf_issues?select=id","POST",{day_id:day.id,line_name:line.line_name,stage_name:stage,category:cat,description:p.text,started_at:start.toISOString(),ended_at:end?end.toISOString():null,affected_qty:0,status:end?"resolved":"open",created_by:day.created_by||undefined},"return=representation");
   const rid=created?.[0]?.id;if(!rid)throw new Error("Không tạo được Stop line");
   await req("zalo_inbound_messages?id=eq."+encodeURIComponent(id),"PATCH",{category:"incident",confidence:0.97,requires_review:false,review_status:"approved",parse_status:"auto_applied",applied_table:"perf_issues",applied_record_id:rid,processing_error:null});
   return {status:"auto_applied",table:"perf_issues",id:rid};
 }
 if(p.category==="manpower"){
   if(p.count===null||/thieu/.test(p.s)||!/(?:thuc te|hien tai)\s*[:=]?\s*[0-9]+|co\s+[0-9]+\s*(?:nguoi|nhan vien|cong nhan)|[0-9]+\s*(?:nguoi|nhan vien|cong nhan)\s*(?:thuc te|di lam)/.test(p.s))return await needs("Thiếu số người thực tế rõ ràng; không tự suy diễn số người thiếu thành số người hiện có.",0.55);
   const rows=await req("perf_manpower?select=id&line_id=eq."+line.id+"&limit=1");
   const patch={actual_employee:p.count,updated_at:new Date().toISOString()};
   let saved;if(rows.length)saved=await req("perf_manpower?id=eq."+rows[0].id,"PATCH",patch,"return=representation");else saved=await req("perf_manpower","POST",{line_id:line.id,...patch},"return=representation");
   const rid=saved?.[0]?.id;if(!rid)throw new Error("Không ghi được nhân lực");
   await req("zalo_inbound_messages?id=eq."+encodeURIComponent(id),"PATCH",{category:"manpower",confidence:0.94,requires_review:false,review_status:"approved",parse_status:"auto_applied",applied_table:"perf_manpower",applied_record_id:rid,processing_error:null});
   return {status:"auto_applied",table:"perf_manpower",id:rid};
 }
 if(p.category==="ot"){
   if(p.count===null||p.hour===null)return await needs("Cần có cả số người OT và số giờ OT (1h, 2h, 2.5h, 3h hoặc 3.5h).",0.5);
   const key=String(p.hour).replace(".","")+"";
   const col=({"1":"actual_1","2":"actual_2","2.5":"actual_25","3":"actual_3","3.5":"actual_35"} as Record<string,string>)[String(p.hour)];
   if(!col)return await needs("Mức giờ OT không thuộc các mức cấu hình.",0.5);
   const rows=await req("perf_ot_daily?select=id&line_id=eq."+line.id+"&limit=1");
   const patch:any={[col]:p.count,manual_registration:true,updated_at:new Date().toISOString()};
   let saved;if(rows.length)saved=await req("perf_ot_daily?id=eq."+rows[0].id,"PATCH",patch,"return=representation");else saved=await req("perf_ot_daily","POST",{line_id:line.id,...patch},"return=representation");
   const rid=saved?.[0]?.id;if(!rid)throw new Error("Không ghi được OT");
   await req("zalo_inbound_messages?id=eq."+encodeURIComponent(id),"PATCH",{category:"ot",confidence:0.94,requires_review:false,review_status:"approved",parse_status:"auto_applied",applied_table:"perf_ot_daily",applied_record_id:rid,processing_error:null});
   return {status:"auto_applied",table:"perf_ot_daily",id:rid};
 }
 if(p.category==="production"){
   if(!p.stage||p.qty===null)return await needs("Thiếu tên công đoạn hoặc số lượng rõ ràng. ERP Output không được phép ghi đè từ Zalo.",0.5);
   const rows=await req("perf_stage_actuals?select=id,actual_qty&line_id=eq."+line.id+"&stage_name=eq."+encodeURIComponent(p.stage)+"&limit=1");
   let saved;if(rows.length)saved=await req("perf_stage_actuals?id=eq."+rows[0].id,"PATCH",{actual_qty:p.qty,updated_at:new Date().toISOString()},"return=representation");else saved=await req("perf_stage_actuals","POST",{line_id:line.id,stage_name:p.stage,actual_qty:p.qty},"return=representation");
   const rid=saved?.[0]?.id;if(!rid)throw new Error("Không ghi được sản lượng công đoạn");
   await req("zalo_inbound_messages?id=eq."+encodeURIComponent(id),"PATCH",{category:"production",confidence:0.92,requires_review:false,review_status:"approved",parse_status:"auto_applied",applied_table:"perf_stage_actuals",applied_record_id:rid,processing_error:null});
   return {status:"auto_applied",table:"perf_stage_actuals",id:rid};
 }
 return await needs("Nội dung chưa đủ điều kiện tự nhập; cần Admin phân loại và xác nhận.",0.25);
}
Deno.serve(async(req0:Request)=>{
 if(req0.method==="OPTIONS")return new Response("ok",{headers:{"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"}});
 if(req0.method!=="POST")return Response.json({error:"Method not allowed"},{status:405});
 try{
  const body=await req0.json(),id=String(body.message_id||"");
  if(!id)return Response.json({error:"message_id required"},{status:400});
  const internal=req0.headers.get("Authorization")==="Bearer "+KEY;
  if(!internal&&!await isAdmin(req0))return Response.json({error:"Admin only"},{status:403});
  const result=await processMessage(id,!!body.force,body.category,typeof body.line==="string"?body.line.trim():undefined,body.quantity===null?null:typeof body.quantity==="number"?body.quantity:undefined);
  return Response.json({ok:true,...result},{headers:{"Access-Control-Allow-Origin":"*"}});
 }catch(e){return Response.json({ok:false,error:String(e)},{status:500,headers:{"Access-Control-Allow-Origin":"*"}})}
});
