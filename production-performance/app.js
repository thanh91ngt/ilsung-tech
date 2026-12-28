window.__ILSUNG_BUILD_ID='20261228-checkpoint-target-plus5-v1';

// Zalo Bot scheduled report administration (Admin-only; RLS enforced by public.is_admin()).

async function loadZaloInbox(){
 const status=$('zaloInboxStatus'),body=$('zaloInboxRows'),sources=$('zaloSourceRows');
 if(!isAdminUser){if(status)status.textContent='Chỉ Admin được xem và duyệt dữ liệu thu thập.';return}
 if(status)status.textContent='Đang tải dữ liệu từ Supabase...';
 try{
  const [{data:rows,error},{data:src,error:srcError}]=await Promise.all([
   sb.from('zalo_inbound_messages').select('id,source_type,external_chat_id,group_name,sender_id,event_name,message_text,category,extracted_data,message_at,received_at,parse_status,review_status,confidence,requires_review,applied_table,applied_record_id,processing_error').order('received_at',{ascending:false}).limit(100),
   sb.from('zalo_data_sources').select('source_type,external_chat_id,group_name,enabled,last_message_at').order('last_message_at',{ascending:false}).limit(100)
  ]);
  if(error)throw error;if(srcError)throw srcError;
  if(sources)sources.innerHTML=(src||[]).length?src.map(x=>'<tr><td>'+esc(x.group_name||x.external_chat_id)+'</td><td>'+esc(x.source_type==='bot_group'?'Nhóm có Bot':x.source_type==='bot_forwarded'?'Chuyển tiếp từ nhóm không Bot':x.source_type==='oa_group'?'Nhóm OA':'Chat riêng')+'</td><td>'+(x.enabled?'Đang nhận':'Đã tắt')+'</td><td>'+(x.last_message_at?new Date(x.last_message_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'—')+'</td></tr>').join(''):'<tr><td colspan="4" class="muted">Chưa nhận được tin nhắn nào từ Zalo.</td></tr>';
  if(body)body.innerHTML=(rows||[]).length?rows.map(x=>{
   const cats={production:'Sản xuất',manpower:'Nhân lực',ot:'OT',incident:'Sự cố',other:'Khác'};
   const cat=x.category||'other',source=x.source_type==='bot_group'?'Nhóm có Bot':x.source_type==='bot_forwarded'?'Chuyển tiếp':x.source_type==='oa_group'?'Nhóm OA':'Chat riêng';
   const extracted=x.extracted_data||{},line=extracted.line||'—',qty=extracted.quantity??'—';
   const review=x.review_status||'pending',reviewLabel=review==='approved'?'Đã duyệt':review==='rejected'?'Loại bỏ':'Chờ duyệt';
   const options=Object.entries(cats).map(([k,v])=>'<option value="'+k+'" '+(k===cat?'selected':'')+'>'+v+'</option>').join('');
   return '<tr><td>'+new Date(x.message_at||x.received_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'})+'</td><td>'+esc(source)+'<br><small>'+esc(x.group_name||x.external_chat_id)+'</small></td><td><select data-zalo-category="'+x.id+'" aria-label="Phân loại">'+options+'</select></td><td><input data-zalo-line="'+x.id+'" value="'+esc(line==='—'?'':line)+'" placeholder="Line 3" style="width:90px" '+(x.applied_record_id?'disabled':'')+'></td><td><input data-zalo-qty="'+x.id+'" type="number" min="0" step="1" value="'+(qty==='—'?'':esc(String(qty)))+'" placeholder="SL" style="width:76px" '+(x.applied_record_id?'disabled':'')+'></td><td style="white-space:normal;min-width:260px">'+esc(x.message_text||'[Tin nhắn đính kèm / không có văn bản]')+'</td><td>'+esc(x.parse_status)+(x.confidence?' · '+Math.round(Number(x.confidence)*100)+'%':'')+(x.processing_error?'<br><small>'+esc(x.processing_error)+'</small>':'')+'</td><td>'+reviewLabel+(x.applied_table?'<br><small>Đã nhập: '+esc(x.applied_table)+'</small>':'')+'</td><td>'+(x.applied_record_id?'<span class="positive">Đã nhập</span>':x.review_status==='rejected'?'<span class="muted">Đã loại</span>':'<button class="secondary" data-zalo-process="'+x.id+'">Lưu chỉnh sửa & nhập</button> <button class="danger" data-zalo-review="'+x.id+'" data-review="rejected">Loại</button>')+'</td></tr>';
  }).join(''):'<tr><td colspan="9" class="muted">Chưa có tin nhắn được lưu.</td></tr>';
  body?.querySelectorAll('[data-zalo-process]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;const row=b.closest('tr'),id=b.dataset.zaloProcess,category=row?.querySelector('[data-zalo-category]')?.value||'other',line=row?.querySelector('[data-zalo-line]')?.value.trim()||'',qtyText=row?.querySelector('[data-zalo-qty]')?.value,quantity=qtyText===''?null:Number(qtyText);if(!line){if(status)status.textContent='Vui lòng nhập hoặc xác nhận Line trước khi nhập.';b.disabled=false;return}if(qtyText!==''&&(!Number.isFinite(quantity)||quantity<0)){if(status)status.textContent='Số lượng không hợp lệ.';b.disabled=false;return}
   try{const {data,error}=await sb.functions.invoke('zalo-data-processor',{body:{message_id:id,category,line,quantity,force:true}});if(error){let detail='';try{detail=await error.context?.clone?.().text?.()||''}catch{}throw new Error((detail||error.message||'Lỗi gọi Edge Function').slice(0,700))}if(!data?.ok)throw new Error(data?.error||'Không thể nhập dữ liệu');if(status)status.textContent=data.status==='auto_applied'?'Đã nhập tự động vào '+data.table:'Chưa nhập được: '+(data.error||data.status);await loadZaloInbox()}
   catch(e){if(status)status.textContent='Không thể duyệt và nhập: '+e.message;b.disabled=false}
  });
  body?.querySelectorAll('[data-zalo-review]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;const id=b.dataset.zaloReview;
   try{const {error}=await sb.from('zalo_inbound_messages').update({review_status:'rejected',reviewed_at:new Date().toISOString(),reviewed_by:currentAuthUserId}).eq('id',id);if(error)throw error;await loadZaloInbox()}
   catch(e){if(status)status.textContent='Không thể loại dữ liệu: '+e.message;b.disabled=false}
  });
  if(status)status.textContent='Đã tải '+(rows||[]).length+' tin nhắn và '+(src||[]).length+' nguồn. Admin có thể chỉnh phân loại, duyệt hoặc loại dữ liệu.';
 }catch(e){if(status)status.textContent='Không tải được dữ liệu Zalo: '+e.message}
}
async function loadZaloSchedules(){
 const body=$('zaloScheduleRows'),status=$('zaloScheduleStatus');
 if(!isAdminUser){if(body)body.innerHTML='<tr><td colspan="6">Chỉ Admin được quản lý lịch gửi.</td></tr>';return}
 if(body)body.innerHTML='<tr><td colspan="6" class="muted">Đang tải lịch gửi...</td></tr>';
 try{
  const {data,error}=await sb.from('zalo_report_schedules').select('id,report_name,shift,send_time,enabled,last_sent_at,last_status,last_error').order('send_time',{ascending:true});
  if(error)throw error;
  const rows=data||[];
  if(body)body.innerHTML=rows.length?rows.map(x=>{
   const time=String(x.send_time||'').slice(0,5),shift=x.shift==='night'?'Ca đêm':'Ca ngày';
   const last=x.last_sent_at?new Date(x.last_sent_at).toLocaleString('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}):'Chưa gửi';
   const state=x.enabled?'<span class="positive">Đang bật</span>':'<span class="muted">Đã tắt</span>';
   const result=x.last_status==='success'?'<span class="positive">Thành công</span>':x.last_status==='failed'?'<span class="negative" title="'+esc(x.last_error||'')+'">Lỗi gửi</span>':'<span class="muted">Chưa chạy</span>';
   return '<tr><td>'+esc(x.report_name)+'</td><td>'+shift+'</td><td><b>'+time+'</b></td><td>'+state+' · '+result+'</td><td>'+last+'</td><td><button class="secondary" data-zalo-toggle="'+x.id+'" data-enabled="'+(!x.enabled)+'">'+(x.enabled?'Tắt':'Bật')+'</button> <button class="danger" data-zalo-delete="'+x.id+'">Xóa</button></td></tr>';
  }).join(''):'<tr><td colspan="6" class="muted">Chưa có lịch gửi. Hãy thêm lịch ở phía trên.</td></tr>';
  if(status)status.textContent='Đã tải '+rows.length+' lịch. Múi giờ: Việt Nam (UTC+7).';
  body?.querySelectorAll('[data-zalo-toggle]').forEach(b=>b.onclick=async()=>{
   b.disabled=true;try{const {error}=await sb.from('zalo_report_schedules').update({enabled:b.dataset.enabled==='true',updated_at:new Date().toISOString()}).eq('id',b.dataset.zaloToggle);if(error)throw error;await loadZaloSchedules()}catch(e){if(status)status.textContent='Không cập nhật được lịch: '+e.message;b.disabled=false}
  });
  body?.querySelectorAll('[data-zalo-delete]').forEach(b=>b.onclick=async()=>{
   if(!confirm('Xóa lịch gửi báo cáo này?'))return;b.disabled=true;
   try{const {error}=await sb.from('zalo_report_schedules').delete().eq('id',b.dataset.zaloDelete);if(error)throw error;await loadZaloSchedules()}catch(e){if(status)status.textContent='Không xóa được lịch: '+e.message;b.disabled=false}
  });
 }catch(e){if(body)body.innerHTML='<tr><td colspan="6" class="negative">Lỗi tải lịch gửi.</td></tr>';if(status)status.textContent='Lỗi: '+e.message}
}
async function saveZaloSchedule(){
 const status=$('zaloScheduleStatus'),name=$('zaloReportName').value.trim()||'Báo cáo sản xuất',shift=$('zaloReportShift').value,time=$('zaloReportTime').value;
 if(!isAdminUser){if(status)status.textContent='Chỉ Admin được tạo lịch.';return}
 if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)){if(status)status.textContent='Vui lòng chọn giờ gửi hợp lệ.';return}
 const btn=$('zaloScheduleSave');btn.disabled=true;
 try{
  const {error}=await sb.from('zalo_report_schedules').insert({report_name:name,shift,send_time:time+':00',enabled:true,created_by:currentAuthUserId});
  if(error)throw error;
  if(status)status.textContent='Đã lưu lịch gửi '+time+' · '+(shift==='night'?'Ca đêm':'Ca ngày')+'.';
  await loadZaloSchedules();
 }catch(e){if(status)status.textContent='Không lưu được lịch: '+e.message}
 finally{btn.disabled=false}
}

function updateInputKpis(){
 const rows=lines.map(line=>{
  let cp=2;
  for(let i=2;i>=0;i--){const c=line.checkpoints[i]||{};if(Number(c.scan||0)>0||Number(c.machine_press||0)>0){cp=i;break}}
  const c=line.checkpoints[cp]||{};
  return {goal:productionGoal(line),target:target(cp,line),press:Number(c.machine_press||0),scan:Number(erpScanAtCheckpoint(line,cp)??c.scan??0),forecast:forecast(line)};
 });
 const sum=key=>rows.reduce((v,r)=>v+Number(r[key]||0),0);
 const cards=[['Tổng số Line',fmt(lines.length),'Line trong ngày / ca đang chọn'],['Tổng Mục tiêu sản xuất',fmt(sum('goal')),'Cộng mục tiêu tự động của các Line'],['Tổng Target',fmt(sum('target')),'Theo mốc mới nhất có dữ liệu của từng Line'],['Tổng Máy ép',fmt(sum('press')),'Theo mốc mới nhất có dữ liệu của từng Line'],['Tổng Scan',fmt(sum('scan')),'Theo mốc mới nhất có dữ liệu của từng Line'],['Tổng Dự kiến Scan',fmt(sum('forecast')),'Dự kiến cuối ca của các Line'],['% Dự kiến',sum('goal')>0?fmt(sum('forecast')/sum('goal')*100)+'%':'—','Dự kiến Scan / Mục tiêu sản xuất']];
 const box=$('inputKpis');if(box)box.innerHTML=cards.map(([label,value,note])=>'<div class="kpi"><div class="kpi-label">'+label+'</div><div class="kpi-value">'+value+'</div><div class="kpi-note">'+note+'</div></div>').join('');
}
const SUPABASE_URL='https://otptuwchthyjgvokldbm.supabase.co';
const SUPABASE_ANON_KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im90cHR1d2NodGh5amd2b2tsZGJtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTcwOTA4MzEsImV4cCI6MjExMjY2NjgzMX0.nSXgwory4cmv2vA7oD2nUiU7lFGfu7LG2EuuFy-PlPM';
const sb=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY);let currentDay=null,lines=[],pendingReplaceIds=[],isAdminUser=false,isEditorUser=false,isViewerUser=false,currentAuthUserId=null,excelImportRows=[];let modelManpowerStandards=new Map();const $=id=>document.getElementById(id);const fmt=n=>Number(n||0).toLocaleString('vi-VN',{maximumFractionDigits:1});const checkpoints=['11h_23h','14h_2h','16h_4h','19h_7h'];
let activeModuleGroup='Điều hành';const MODULE_GROUPS={'Trợ lý AI':['assistant'],'Điều hành':['overview','manager','risk'],'Sản xuất':['input','stages','issues'],'Nhân lực':['manpower','otstandard'],'Phân tích & Báo cáo':['history','compare','targetactual','reports'],'ERP':['erpoutput'],'Quản trị':['admin']};const MODULE_LABELS={assistant:'Chat BOT sản xuất',overview:'Tổng quan ca',manager:'Bảng điều hành',stages:'Nhập các công đoạn',risk:'Cảnh báo',input:'Nhập máy ép/Scan',issues:'Stop line',manpower:'Nhân lực',otstandard:'Tiêu chuẩn OT',history:'Lịch sử',compare:'So sánh ngày',targetactual:'Target vs Actual',reports:'Báo cáo',erpoutput:'ERP OUTPUT',admin:'Quản trị'};
function renderModuleSecondary(){const tabs=MODULE_GROUPS[activeModuleGroup]||[];document.querySelectorAll('#moduleSecondary [data-tab-button]').forEach(b=>{const visible=tabs.includes(b.dataset.tabButton);b.style.display=visible?'':'none';b.setAttribute('aria-hidden',String(!visible));});}
function activateTab(name){const panels=[...document.querySelectorAll('#app .tab-panel')],target=panels.find(p=>p.dataset.tab===name);if(!target)return;panels.forEach(p=>{const active=p===target;p.classList.toggle('is-active',active);p.hidden=!active;p.style.setProperty('display',active?'block':'none','important');if(active)p.removeAttribute('aria-hidden');else p.setAttribute('aria-hidden','true')});for(const [g,tabs] of Object.entries(MODULE_GROUPS))if(tabs.includes(name))activeModuleGroup=g;renderModuleSecondary();document.querySelectorAll('#moduleSecondary [data-tab-button]').forEach(b=>{const active=b.dataset.tabButton===name;b.classList.toggle('active',active);b.setAttribute('aria-selected',String(active))});document.querySelectorAll('#modulePrimary [data-module-group]').forEach(b=>b.classList.toggle('active',b.dataset.moduleGroup===activeModuleGroup));try{localStorage.setItem('production-active-tab',name);localStorage.setItem('production-active-group',activeModuleGroup)}catch(e){}}
function initModuleTabs(){const nav=document.getElementById('moduleTabs');if(!nav)return;const old=[...nav.querySelectorAll('[data-tab-button]')],by=new Map(old.map(b=>[b.dataset.tabButton,b])),primary=nav.querySelector('#modulePrimary'),secondary=nav.querySelector('#moduleSecondary');primary.innerHTML='';secondary.innerHTML='';for(const [group,tabs] of Object.entries(MODULE_GROUPS)){if(group==='Quản trị')continue;const g=document.createElement('button');g.type='button';g.dataset.moduleGroup=group;g.textContent=group;primary.appendChild(g);tabs.forEach(tab=>{let b=by.get(tab);if(!b){b=document.createElement('button');b.type='button';b.dataset.tabButton=tab}b.textContent=MODULE_LABELS[tab]||tab;secondary.appendChild(b)})}const admin=document.createElement('button');admin.type='button';admin.id='adminTabButton';admin.dataset.directTab='admin';admin.textContent='Quản trị';admin.classList.add('hidden');primary.appendChild(admin);by.get('recovery')?.remove();nav.addEventListener('click',e=>{const g=e.target.closest('[data-module-group]');if(g&&nav.contains(g)){const group=g.dataset.moduleGroup,first=(MODULE_GROUPS[group]||[]).find(t=>{const b=secondary.querySelector('[data-tab-button="'+t+'"]');return b&&!b.classList.contains('hidden')});if(first)activateTab(first);return}const direct=e.target.closest('[data-direct-tab]');if(direct&&nav.contains(direct)&&!direct.classList.contains('hidden')){e.preventDefault();activateTab(direct.dataset.directTab);return}const b=e.target.closest('[data-tab-button]');if(b&&nav.contains(b)&&!b.classList.contains('hidden')&&b.style.display!=='none'){e.preventDefault();activateTab(b.dataset.tabButton)}});let initial='overview';try{const saved=localStorage.getItem('production-active-tab');if(saved&&saved!=='recovery'&&document.querySelector('#app [data-tab="'+saved+'"]'))initial=saved}catch(e){}activateTab(initial)}
function msg(t){$('dayStatus').textContent=t}
let saveToastTimer=null;function showSaveToast(message='Đã lưu hoàn thành',isError=false){const box=$('saveToast');if(!box)return;$('saveToastText').textContent=message;box.classList.toggle('error',!!isError);box.classList.add('show');clearTimeout(saveToastTimer);saveToastTimer=setTimeout(()=>box.classList.remove('show'),3200)}function today(){return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'})}
function getProductionShiftNow(now=new Date()){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Ho_Chi_Minh',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(now).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
 const hour=Number(p.hour),d=new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day)));
 if(hour>=8&&hour<20)return {date:p.year+'-'+p.month+'-'+p.day,shift:'day'};
 if(hour<8)d.setUTCDate(d.getUTCDate()-1);
 return {date:d.toISOString().slice(0,10),shift:'night'};
}
function applyOperationalShiftDefaults(){const v=getProductionShiftNow();$('prodDate').value=v.date;$('shift').value=v.shift;return v;}
function hoursAt(cp){return cp===0?3:cp===1?6:8}
function productiveHours(cp,line){let h=hoursAt(cp);if(cp>=1)h-=Number(line.meal_minutes||0)/60;if(cp>=1)h-=10/60;return Math.max(0,h)}
function erpElapsedHoursForLine(line){
 const rows=(erpStageSourceRows||[]).filter(r=>normalizeProductionLineMatch(r.line_name)===normalizeProductionLineMatch(line.line_name)&&r.hour_end);
 if(!rows.length)return null;
 const start=currentDay?.shift==='day'?8:20;
 const elapsed=r=>{const m=String(r.hour_end).match(/^([0-9]{1,2}):([0-9]{2})/);if(!m)return -1;let mins=Number(m[1])*60+Number(m[2]);if(mins<start*60)mins+=1440;return Math.max(0,(mins-start*60)/60)};
 return Math.max(...rows.map(elapsed).filter(v=>v>=0));
}
function targetHoursToNow(line,cp){
 // Each checkpoint is calculated only up to its own scheduled cutoff:
 // 11:00/23:00 = 3h, 14:00/02:00 = 6h, 16:00/04:00 = 8h.
 const checkpointElapsed=[3,6,8,9][cp]??0;
 const erpElapsed=erpElapsedHoursForLine(line);
 const elapsed=Math.min(erpElapsed===null?checkpointElapsed:erpElapsed,checkpointElapsed,9+Number(line.ot_hours||0));
 const baseElapsed=Math.min(elapsed,9);
 const mealDeduction=baseElapsed>=6?Number(line.meal_minutes||0)/60:0;
 const fixedBreakDeduction=baseElapsed>=3?10/60:0;
 const overtimeElapsed=Math.max(0,elapsed-9);
 const overtimeBreakDeduction=Number(line.ot_hours||0)>=2.5&&overtimeElapsed>=2.5?0.5:0;
 return Math.max(0,elapsed-mealDeduction-fixedBreakDeduction-overtimeBreakDeduction);
}
function target(cp,line){return Math.ceil(Number(line.uph||0)*targetHoursToNow(line,cp)*1.05)}
function productionGoalHours(line){const ot=Number(line.ot_hours||0);const meal=Number(line.meal_minutes||0)/60;const fixedBreak=10/60;const otDeduction=ot>=2.5?0.5:0;return Math.max(0,9-meal-fixedBreak+ot-otDeduction)}
function productionGoal(line){return Math.floor(Number(line.uph||0)*productionGoalHours(line))}
function pct(a,b){return b>0?(a/b*100):0}
function remainingProductive(cp,line){let remaining=9-hoursAt(cp);if(cp<1)remaining-=line.meal_minutes/60;return Math.max(0,remaining)}
function forecast(line){const cps=line.checkpoints||[];let cp=-1,latestScan=0;for(let i=2;i>=0;i--){const erpValue=erpScanAtCheckpoint(line,i),value=Number(erpValue??cps[i]?.scan??0);if(value>0){cp=i;latestScan=value;break}}if(cp<0)return 0;let elapsed=productiveHours(cp,line);if(cp===2)elapsed=Math.max(0,elapsed-10/60);if(elapsed<=0)return latestScan;const actualRate=latestScan/elapsed;const remainingHours=Math.max(0,productionGoalHours(line)-elapsed);return Math.round(latestScan+actualRate*remainingHours)}
function normalizeExcelHeader(v){return String(v??'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[^a-z0-9]/g,'')}
function parseExcelNumber(v,label,row,required=false){
 if(v===undefined||v===null||String(v).trim()===''){if(required)throw Error('Dòng '+row+': thiếu '+label);return 0}
 const n=Number(String(v).replace(',','.'));
 const allowNegative=['UPH','OT'].includes(String(label).trim().toUpperCase());
 if(!Number.isFinite(n)||(!allowNegative&&n<0))throw Error('Dòng '+row+': '+label+(allowNegative?' phải là số hợp lệ.':' phải là số không âm.'));
 return n;
}
function previewLineExcel(){
 try{
  const file=$('lineExcelFile').files?.[0];if(!file)throw Error('Vui lòng chọn file Excel hoặc CSV.');
  if(typeof XLSX==='undefined')throw Error('Không tải được thư viện đọc Excel. Hãy tải lại trang.');
  const reader=new FileReader();
  reader.onload=()=>{
   try{
    const wb=XLSX.read(reader.result,{type:'array',cellDates:false}),sheet=wb.Sheets[wb.SheetNames[0]];
    const matrix=XLSX.utils.sheet_to_json(sheet,{header:1,defval:'',raw:false});
    if(matrix.length<2)throw Error('File không có dòng dữ liệu.');
    const findCols=row=>{
     const headers=row.map(normalizeExcelHeader);
     const find=(...names)=>headers.findIndex(h=>names.includes(h));
     return {cLine:find('line','linename','tenline','daychuyen','productionline','lineno','lineno'),cModel:find('model','mahang','sanpham','productmodel'),cUph:find('uph','nangsuatgio','targetuph','uphperhour','pcsperhour','sanluonggio'),cMeal:find('an','thoigianan','thoigiananphut','mealminutes','meal','mealtime'),cOt:find('ot','othours','tangca','tangcagio','overtime','overtimehours')};
    };
    let headerIndex=-1,cols=null,bestScore=0;
    for(let ri=0;ri<Math.min(matrix.length,25);ri++){
     const c=findCols(matrix[ri]);const score=(c.cLine>=0?2:0)+(c.cUph>=0?2:0)+(c.cModel>=0?1:0)+(c.cMeal>=0?1:0)+(c.cOt>=0?1:0);
     if(c.cLine>=0&&c.cUph>=0&&score>bestScore){bestScore=score;headerIndex=ri;cols=c}
    }
    if(headerIndex<0)throw Error('Không nhận diện được tiêu đề cột. Cần có cột Line và UPH. Hệ thống đã dò 25 dòng đầu của Sheet đầu tiên.');
    const {cLine,cModel,cUph,cMeal,cOt}=cols;
    const existing=new Set(lines.map(l=>String(l.line_name||'').trim().toLowerCase()));
    const seen=new Set();excelImportRows=[];
    matrix.slice(headerIndex+1).forEach((r,i)=>{
     if(r.every(v=>String(v??'').trim()===''))return;
     const rowNo=headerIndex+i+2,rawName=String(r[cLine]??'').trim();
     if(!rawName)return;
     const name=/^line\s*/i.test(rawName)?rawName.replace(/^line\s*/i,'Line '):'Line '+rawName;
     const key=name.toLowerCase();
     const model=cModel>=0?String(r[cModel]??'').trim():'';
     const uph=parseExcelNumber(r[cUph],'UPH',rowNo,true);
     const meal=cMeal>=0&&String(r[cMeal]).trim()!==''?parseExcelNumber(r[cMeal],'Ăn',rowNo):70;
     const ot=cOt>=0?parseExcelNumber(r[cOt],'OT',rowNo):0;
     if(![30,40,60,70].includes(meal))throw Error('Dòng '+rowNo+': thời gian ăn chỉ nhận 30, 40, 60 hoặc 70 phút.');
     let status='Sẵn sàng nhập';
     if(existing.has(key))status='Đã tồn tại – bỏ qua';
     else if(seen.has(key))status='Trùng trong file – bỏ qua';
     seen.add(key);
     excelImportRows.push({line_name:name,model,uph,meal_minutes:meal,ot_hours:ot,status});
    });
    $('lineExcelRows').innerHTML=excelImportRows.map(x=>'<tr><td>'+esc(x.line_name)+'</td><td>'+esc(x.model)+'</td><td>'+fmt(x.uph)+'</td><td>'+x.meal_minutes+'</td><td>'+fmt(x.ot_hours)+'</td><td>'+esc(x.status)+'</td></tr>').join('')||'<tr><td colspan="6">Không tìm thấy dòng Line có dữ liệu sau hàng tiêu đề.</td></tr>';
    const count=excelImportRows.filter(x=>x.status==='Sẵn sàng nhập').length;
    $('commitLineExcel').disabled=count===0;
    $('lineExcelStatus').textContent='Đã nhận tiêu đề ở dòng '+(headerIndex+1)+'. Đọc '+excelImportRows.length+' dòng; có '+count+' Line mới đủ điều kiện nhập.';
   }catch(e){excelImportRows=[];$('commitLineExcel').disabled=true;$('lineExcelStatus').textContent='Lỗi đọc file: '+e.message}
  };
  reader.onerror=()=>{$('lineExcelStatus').textContent='Không đọc được file.'};
  reader.readAsArrayBuffer(file);
 }catch(e){$('lineExcelStatus').textContent=e.message}
}
async function commitLineExcel(){
 const rows=excelImportRows.filter(x=>x.status==='Sẵn sàng nhập');
 if(!isAdminUser){$('lineExcelStatus').textContent='Chỉ Admin được nhập Line.';return}
 if(!currentDay){$('lineExcelStatus').textContent='Hãy mở ngày/ca trước khi nhập.';return}
 if(!rows.length)return;
 if(!confirm('Xác nhận thêm '+rows.length+' Line mới vào ngày/ca đang mở? Dữ liệu Line đã tồn tại sẽ không bị thay đổi.'))return;
 $('commitLineExcel').disabled=true;
 let added=0,failed=[];
 try{
  for(const x of rows){
   const {data:existing,error:checkError}=await sb.from('perf_lines').select('id').eq('day_id',currentDay.id).ilike('line_name',x.line_name).maybeSingle();
   if(checkError)throw checkError;
   if(existing)continue;
   const {data:line,error}=await sb.from('perf_lines').insert({day_id:currentDay.id,line_name:x.line_name,model:x.model,uph:x.uph,meal_minutes:x.meal_minutes,ot_hours:x.ot_hours,sort_order:lines.length+added}).select().single();
   if(error){failed.push(x.line_name+': '+error.message);continue}
   const {error:cpError}=await sb.from('perf_checkpoints').insert(checkpoints.map(checkpoint=>({line_id:line.id,checkpoint,target:0,machine_press:0,scan:0})));
   if(cpError){failed.push(x.line_name+': tạo mốc dữ liệu lỗi '+cpError.message);continue}
   added++;
  }
  await loadDay();
  $('lineExcelStatus').textContent='Đã thêm '+added+' Line mới.'+(failed.length?' Có lỗi: '+failed.join(' | '):'');
  excelImportRows=excelImportRows.map(x=>({...x,status:x.status==='Sẵn sàng nhập'?'Đã xử lý':x.status}));
  $('commitLineExcel').disabled=true;
 }catch(e){$('lineExcelStatus').textContent='Lỗi nhập dữ liệu: '+e.message;$('commitLineExcel').disabled=false}
}
function makeLine(data={}){return {id:data.id||crypto.randomUUID(),dbid:data.id||null,line_name:data.line_name||`Line ${lines.length+1}`,model:data.model||'',uph:Number(data.uph||0),meal_minutes:Number(data.meal_minutes||70),ot_hours:Number(data.ot_hours||0),checkpoints:data.checkpoints||checkpoints.map(()=>({target:0,machine_press:0,scan:0})),stageActuals:data.stageActuals||{}}}
const productionLineCollator=new Intl.Collator('vi',{numeric:true,sensitivity:'base'});
function productionLineSortKey(value){
 const name=String(value||'').trim();
 const match=name.match(/^line\s*(\d+)\s*([a-z]*)$/i);
 if(match)return {kind:0,number:Number(match[1]),suffix:match[2].toUpperCase(),name};
 const normalized=name.toLocaleLowerCase('vi').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const special=normalized==='vat lieu'?1:normalized==='vp'?2:0;
 return {kind:1,special,name};
}
function compareProductionLines(a,b){
 const x=productionLineSortKey(a?.line_name),y=productionLineSortKey(b?.line_name);
 if(x.kind!==y.kind)return x.kind-y.kind;
 if(x.kind===0){
  if(x.number!==y.number)return x.number-y.number;
  const suffix=productionLineCollator.compare(x.suffix,y.suffix);
  return suffix||productionLineCollator.compare(x.name,y.name);
 }
 if(x.special!==y.special){
  if(x.special===0)return -1;
  if(y.special===0)return 1;
  return x.special-y.special;
 }
 return productionLineCollator.compare(x.name,y.name);
}
function sortProductionLines(){lines.sort(compareProductionLines)}
function normalizeProductionLineKey(value){
 return String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'d').replace(/[\u200B-\u200D\uFEFF]/g,'').trim().toLocaleLowerCase('vi').replace(/\s+/g,' ').replace(/[.:_-]+$/,'');
}
function normalizeProductionLineMatch(value){
 const compact=normalizeProductionLineKey(value).replace(/^line\s*/,'line').replace(/\s+/g,'');
 // Chuẩn hóa các cách ERP ghi "Line 12A 01" và cấu hình ghi "Line 12A1".
 let m=compact.match(/^line0*(\d+)([a-z]+)(\d+)$/i);
 if(m)return 'line'+String(Number(m[1]))+m[2].toLowerCase()+String(Number(m[3]));
 m=compact.match(/^line0*(\d+)([a-z]*)$/i);
 if(m)return 'line'+String(Number(m[1]))+m[2].toLowerCase();
 return compact;
}
function isSupportProductionLineName(value){
 const name=normalizeProductionLineKey(value);
 return name==='vp'||name==='vat lieu';
}
function isAutoResourceLineName(value){return /^auto(?:\s|$)/i.test(normalizeProductionLineKey(value))}
function getResourceProductionLines(){return lines.filter(line=>!isSupportProductionLineName(line.line_name))}
function getDisplayProductionLines(){return getResourceProductionLines().filter(line=>!isAutoResourceLineName(line.line_name))}
function isDisplayProductionLineName(value){return !isSupportProductionLineName(value)}

function render(){sortProductionLines(); $('lineRows').innerHTML=lines.map(l=>`<tr data-id="${l.id}"><td><input class="lineinput" data-f="line_name" value="${esc(l.line_name)}" ${isAdminUser?'':'disabled title="Chỉ Admin được sửa cấu hình Line"'}></td><td><input class="lineinput" data-f="model" value="${esc(l.model)}" ${isAdminUser?'':'disabled'}></td><td><input type="number" step="0.1" data-f="uph" value="${l.uph}" ${isAdminUser?'':'disabled'}></td><td><input type="number" step="0.5" data-f="ot_hours" value="${l.ot_hours}" ${isAdminUser?'':'disabled'}></td><td><input class="production-goal" type="number" value="${productionGoal(l)}" readonly tabindex="-1" aria-label="Mục tiêu sản xuất tự động"></td><td><select data-f="meal_minutes" ${isAdminUser?'':'disabled'}><option value="40" ${l.meal_minutes===40?'selected':''}>40 phút</option><option value="70" ${l.meal_minutes===70?'selected':''}>70 phút</option>${l.meal_minutes===30?'<option value="30" selected>30 phút (dữ liệu cũ)</option>':''}${l.meal_minutes===60?'<option value="60" selected>60 phút (dữ liệu cũ)</option>':''}</select></td>${l.checkpoints.map((c,cp)=>{const cpLocked=isCheckpointLocked(l,cp);if(cp===3)return `<td><input type="number" min="0" data-cp="3" data-f="machine_press" value="${c.machine_press}" ${cpLocked?'disabled title="Mốc 19h/07h đã khóa"':''}></td>`;return `<td>${fmt(target(cp,l))}</td><td><input type="number" min="0" data-cp="${cp}" data-f="machine_press" value="${c.machine_press}" ${cpLocked?'disabled title="Mốc đã qua hoặc đã lưu, không thể sửa"':''}></td><td>${fmt(pct(c.machine_press,target(cp,l)))}%</td><td><input type="number" min="0" data-cp="${cp}" data-f="scan" value="${erpScanAtCheckpoint(l,cp)??c.scan}" ${erpScanAtCheckpoint(l,cp)!==null?'disabled readonly title="Scan tự động lấy lũy kế từ ERP OUTPUT"':cpLocked?'disabled title="Mốc đã qua hoặc đã lưu, không thể sửa"':''}></td><td>${fmt(pct(c.scan,target(cp,l)))}%</td>`}).join('')}<td><b>${fmt(forecast(l))}</b></td><td class="${productionGoal(l)>0&&forecast(l)>=productionGoal(l)?'positive':productionGoal(l)>0&&forecast(l)/productionGoal(l)>=.9?'':'negative'}">${productionGoal(l)>0?fmt(forecast(l)/productionGoal(l)*100)+'%':'—'}</td><td>${isAdminUser?`<button class="danger" data-delete="${l.id}">Xóa</button>`:'<span class="muted">User</span>'}</td></tr>`).join('');$('lineRows').querySelectorAll('input,select').forEach(el=>el.addEventListener('input',e=>{const tr=e.target.closest('tr'),l=lines.find(x=>x.id===tr?.dataset.id),f=e.target.dataset.f,cp=e.target.dataset.cp;if(!l)return;const raw=String(e.target.value??'').trim();if(raw===''||raw==='-')return;const n=Number(raw.replace(',','.'));if(!Number.isFinite(n))return;if(cp!==undefined)l.checkpoints[Number(cp)][f]=n;else if(['uph','meal_minutes','ot_hours'].includes(f))l[f]=n;}));$('lineRows').querySelectorAll('input,select').forEach(el=>el.addEventListener('change',e=>{let tr=e.target.closest('tr'),l=lines.find(x=>x.id===tr.dataset.id),f=e.target.dataset.f,cp=e.target.dataset.cp;if(cp!==undefined)l.checkpoints[Number(cp)][f]=Number(e.target.value||0);else if(['uph','meal_minutes','ot_hours'].includes(f))l[f]=Number(String(e.target.value||0).replace(',','.'));else l[f]=e.target.value;render();if(f==='model'){const mapped=modelManpowerStandards.get(normalizeModelKey(l.model));if(mapped&&l.dbid){const d={...(manpowerData.get(l.dbid)||{}),standard_employee:Number(mapped.standard_employee_mp||0)};manpowerData.set(l.dbid,d);renderResourcePanels();$('manpowerStatus').textContent='Đã tự nhận tiêu chuẩn Nhân viên theo Model. Nhấn Lưu dữ liệu sản xuất hoặc Lưu dữ liệu nhân lực để ghi nhận.'}}if(f==='ot_hours'){renderResourcePanels();$('otStatus').textContent='Đã cập nhật đăng ký OT tạm thời theo số giờ vừa chọn. Nhấn Lưu dữ liệu ở tab Nhập liệu để ghi nhận chính thức.'}}));$('lineRows').querySelectorAll('[data-delete]').forEach(b=>b.onclick=async()=>{const gone=lines.find(l=>l.id===b.dataset.delete);if(!gone)return;if(gone.dbid){const {error}=await sb.from('perf_lines').delete().eq('id',gone.dbid);if(error){msg('Lỗi xóa Line: '+error.message);return}}lines=lines.filter(l=>l.id!==b.dataset.delete);render();msg('Đã xóa Line khỏi ngày đang mở.')});renderStagePanel();renderStageFlow();updateProductionManager();updateRiskPanel();updateProductionRecovery();updateInputKpis();applyAllTabLocks();refreshCheckpointEditability()}


async function openMachinePressReport(){
 if(!currentDay){msg('Chưa chọn ngày/ca để lập báo cáo.');return}
 const reportWindow=window.open('','_blank');if(!reportWindow){msg('Trình duyệt đang chặn cửa sổ báo cáo. Hãy cho phép pop-up cho trang này rồi thử lại.');return}
 const base=new Date(currentDay.production_date+'T12:00:00'),fmtDate=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const dayFrom=new Date(base),dayTo=new Date(base),weekFrom=new Date(base),weekTo=new Date(base),monthFrom=new Date(base.getFullYear(),base.getMonth(),1),monthTo=new Date(base.getFullYear(),base.getMonth()+1,0);
 weekFrom.setDate(base.getDate()-((base.getDay()+6)%7));weekTo.setTime(weekFrom.getTime());weekTo.setDate(weekFrom.getDate()+6);
 const isoJan4=new Date(base.getFullYear(),0,4),isoWeek1=new Date(isoJan4);isoWeek1.setDate(isoJan4.getDate()-((isoJan4.getDay()+6)%7));
 const weekNo=Math.floor((weekFrom-isoWeek1)/604800000)+1,weekLabel='W'+String(weekNo).padStart(2,'0'),monthLabel='M'+String(base.getMonth()+1).padStart(2,'0')+'/'+base.getFullYear();
 const shift=currentDay.shift,shiftName=shift==='day'?'Ca ngày':'Ca đêm',selectedDate=currentDay.production_date;
 msg('Đang tổng hợp báo cáo Máy ép ngày / tuần / tháng...');
 try{
  const {data:days,error:de}=await sb.from('perf_days').select('id,production_date,shift').gte('production_date',fmtDate(monthFrom)).lte('production_date',fmtDate(monthTo)).eq('shift',shift).order('production_date');if(de)throw de;
  const ds=days||[],ids=ds.map(x=>x.id);if(!ids.length){reportWindow.close();msg('Không có dữ liệu ngày/ca trong tháng đang chọn.');return}
  const dayMap=new Map(ds.map(x=>[x.id,x]));let ls=[],issues=[];
  for(let i=0;i<ids.length;i+=100){const {data,error}=await sb.from('perf_lines').select('id,day_id,line_name,model,uph,meal_minutes,perf_checkpoints(checkpoint,machine_press,saved_at)').in('day_id',ids.slice(i,i+100));if(error)throw error;ls=ls.concat(data||[])}
  for(let i=0;i<ids.length;i+=100){const {data,error}=await sb.from('perf_issues').select('day_id,line_name,started_at,ended_at').in('day_id',ids.slice(i,i+100));if(error)throw error;issues=issues.concat(data||[])}
  const records=[],daysWithData=new Set();
  for(const l of ls){const d=dayMap.get(l.day_id),cp=(l.perf_checkpoints||[]).find(x=>x.checkpoint==='19h_7h');if(!d||!cp||cp.machine_press==null||!cp.saved_at)continue;
   const qty=Number(cp.machine_press);if(!Number.isFinite(qty))continue;daysWithData.add(d.id);
   const shiftStart=new Date(d.production_date+'T'+(d.shift==='day'?'08:00:00':'20:00:00')).getTime(),shiftEnd=shiftStart+11*3600000;
   const intervals=issues.filter(x=>x.day_id===d.id&&String(x.line_name||'').trim().toLocaleLowerCase('vi')===String(l.line_name||'').trim().toLocaleLowerCase('vi')&&x.started_at).map(x=>{const a=Math.max(shiftStart,new Date(x.started_at).getTime()),b=Math.min(shiftEnd,x.ended_at?new Date(x.ended_at).getTime():Math.min(Date.now(),shiftEnd));return b>a?[a,b]:null}).filter(Boolean).sort((a,b)=>a[0]-b[0]);
   let stopMs=0,merged=null;for(const it of intervals){if(!merged)merged=it;else if(it[0]<=merged[1])merged[1]=Math.max(merged[1],it[1]);else{stopMs+=merged[1]-merged[0];merged=it}}if(merged)stopMs+=merged[1]-merged[0];
   const working=Math.max(0,11-Number(l.meal_minutes||0)/60-10/60-stopMs/3600000);
   records.push({date:d.production_date,model:l.model||'',line:l.line_name||'',shift:d.shift,working,qty,uph:Number(l.uph||0)});
  }
  const escR=v=>String(v??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'),n=v=>Number(v||0).toLocaleString('vi-VN',{minimumFractionDigits:2,maximumFractionDigits:2});
  const sections=[
   {title:'BÁO CÁO NGÀY',label:'NGÀY '+selectedDate,from:selectedDate,to:selectedDate,period:'NGÀY'},
   {title:'BÁO CÁO TUẦN',label:'TUẦN '+weekLabel+' ('+fmtDate(weekFrom)+' – '+fmtDate(weekTo)+')',from:fmtDate(weekFrom),to:fmtDate(weekTo),period:'TUẦN'},
   {title:'BÁO CÁO THÁNG',label:'THÁNG '+monthLabel,from:fmtDate(monthFrom),to:fmtDate(monthTo),period:'THÁNG'}
  ];
  const renderSection=p=>{
   const data=records.filter(r=>r.date>=p.from&&r.date<=p.to);
   if(!data.length)return '<div class="report-section"><div class="dateband">'+escR(p.label)+' · MÁY ÉP 19H / 07H</div><div class="section"><div class="section-title">'+p.title+'</div><p class="empty">Chưa có checkpoint Máy ép 19h/07h đã lưu trong kỳ này.</p></div></div>';
   const map=new Map();data.forEach(r=>{const k=[r.model,r.line,r.shift].join('|'),g=map.get(k)||{model:r.model,line:r.line,working:0,qty:0,stdWeighted:0,stdHours:0};g.working+=r.working;g.qty+=r.qty;g.stdWeighted+=r.uph*r.working;g.stdHours+=r.working;map.set(k,g)});
   const rows=[...map.values()].sort((a,b)=>String(a.line).localeCompare(String(b.line),'vi',{numeric:true})),total=rows.reduce((a,x)=>({working:a.working+x.working,qty:a.qty+x.qty}),{working:0,qty:0}),totalUph=total.working?total.qty/total.working:0;
   const body=rows.map(x=>{const uph=x.working?x.qty/x.working:0,std=x.stdHours?x.stdWeighted/x.stdHours:0,st=std?uph/std*100:null;return '<tr><td>'+escR(x.model)+'</td><td>'+escR(x.line)+'</td><td>'+n(x.working)+'</td><td>'+n(x.qty)+'</td><td>'+n(uph)+'</td><td class="st">'+(st===null?'—':n(st)+'%')+'</td></tr>'}).join('');
   const daysCount=new Set(data.map(x=>x.date)).size;
   return '<div class="report-section"><div class="dateband">'+escR(p.label)+' · MÁY ÉP 19H / 07H</div><div class="section"><div class="section-title">'+p.title+' · '+daysCount+' NGÀY CÓ DỮ LIỆU</div><table><thead><tr><th style="width:16%">Model</th><th style="width:12%">Line</th><th style="width:17%">Working Time (1)</th><th style="width:17%">Prod. Result (2)</th><th style="width:19%">UPH Avg. (2)/(1)</th><th style="width:19%">ST %</th></tr></thead><tbody><tr class="total"><td colspan="2">TOTAL</td><td>'+n(total.working)+'</td><td>'+n(total.qty)+'</td><td>'+n(totalUph)+'</td><td>—</td></tr>'+body+'</tbody></table></div></div>';
  };
  const report='<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Báo cáo máy ép ngày tuần tháng</title><style>@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{font-family:Arial,sans-serif;color:#172b3a;margin:16px;font-size:11px}.topline{font-size:9px;font-weight:bold;color:#496170;margin-bottom:5px}h1{text-align:center;font-size:19px;letter-spacing:.2px;margin:0 0 10px;color:#163746}.meta{display:flex;justify-content:space-between;font-size:10px;font-weight:bold;margin:0 0 8px}.report-section{margin:0 0 16px;break-inside:avoid}.dateband{display:grid;grid-template-columns:1fr;background:#d8f0dc;border:1px solid #8da99a;text-align:center;font-weight:bold;padding:7px;font-size:12px}.section{border:1px solid #8999a2}.section-title{background:#b9e6bd;color:#1d4a37;font-weight:bold;text-align:center;padding:6px;letter-spacing:.4px}table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10px}th,td{border:1px solid #89949a;padding:6px 5px;text-align:center}thead th{background:#d9edf7;color:#183b4d;font-weight:bold;height:30px}tbody tr:nth-child(even){background:#f3f6f6}tbody td{height:24px}.total td{background:#bce5ed!important;color:#153e50;font-weight:bold}.st{font-weight:bold;color:#a83232}.empty{padding:12px;text-align:center;color:#687985;background:#f3f6f6;margin:0}.note{font-size:9px;color:#526579;margin-top:8px}.no-print{margin-top:12px;padding:8px 16px;background:#174e78;color:#fff;border:0;border-radius:4px;font-weight:bold}@media print{body{margin:0}.no-print{display:none}.report-section{break-inside:avoid}}</style></head><body><div class="topline">DỮ LIỆU CHECKPOINT ĐÃ LƯU · '+daysWithData.size+' NGÀY CÓ DỮ LIỆU TRONG THÁNG</div><h1>BÁO CÁO SẢN LƯỢNG MÁY ÉP (19H / 07H)</h1><div class="meta"><span>ILSUNG-TECH</span><span>'+shiftName+' · Ngày chọn: '+escR(selectedDate)+'</span></div>'+sections.map(renderSection).join('')+'<p class="note">Working Time = 11 giờ/ca − thời gian ăn theo cấu hình − 10 phút nghỉ cố định − Stop line thực tế (không cộng trùng khoảng dừng chồng lấn). UPH Avg. = Tổng Prod. Result / Tổng Working Time. ST % = UPH Avg. / UPH tiêu chuẩn. Chỉ tổng hợp checkpoint 19h/07h đã lưu; tuần và tháng được tính từ tổng Prod. Result và tổng Working Time.</p><button class="no-print" onclick="window.print()">In / Lưu PDF</button></body></html>';
  reportWindow.document.open();reportWindow.document.write(report);reportWindow.document.close();msg('Đã tạo báo cáo Máy ép gồm Ngày, Tuần và Tháng.');
 }catch(e){try{reportWindow.close()}catch(_){}msg('Lỗi báo cáo máy ép: '+e.message)}
}
function applyRankedRowStyle(tbodyId,severities){
 const body=$(tbodyId);if(!body)return;
 [...body.querySelectorAll('tr')].forEach((row,i)=>{
  row.classList.remove('line-warning-red','line-warning-orange','line-warning-yellow');
  const n=severities[i]||0;
  if(n>=3)row.classList.add('line-warning-red');else if(n===2)row.classList.add('line-warning-orange');else if(n===1)row.classList.add('line-warning-yellow');
 });
}
function severityFromPercent(value){return value<80?3:value<90?2:value<100?1:0}
function severityFromPositiveGap(value,high=100){return value>=high*2?3:value>=high?2:value>0?1:0}
function analyzeLineWarnings(){
 const result=new Map();
 const add=(line,severity,reason)=>{
  const key=String(line.line_name||'').trim().toLocaleLowerCase('vi');if(!key)return;
  const item=result.get(key)||{severity:0,reasons:[]};
  item.severity=Math.max(item.severity,severity);item.reasons.push(reason);result.set(key,item);
 };
 getDisplayProductionLines().forEach(line=>{
  const latest=getLatestScan(line);
  if(latest){
   const goal=Number(line.checkpoints[latest.cp]?.target||target(latest.cp,line)||0);
   const rate=goal>0?latest.actual/goal*100:null;
   if(rate!==null&&rate<50)add(line,3,'Hiệu suất Scan rất thấp: '+fmt(rate)+'% Target');
   else if(rate!==null&&rate<70)add(line,2,'Hiệu suất Scan thấp: '+fmt(rate)+'% Target');
   else if(rate!==null&&rate<85)add(line,1,'Hiệu suất Scan cần theo dõi: '+fmt(rate)+'% Target');
  }
  // Không cảnh báo OT chỉ dựa trên số giờ đăng ký; cần có cả tiêu chuẩn và thực tế để so sánh.
  const ot=otData.get(line.dbid)||{};
  const weights={'1':1,'2':2,'25':2.5,'3':3,'35':3.5};
  const actualOT=calculateOTPersonHours(ot,'actual_');
  const standardOT=calculateOTPersonHours(ot,'standard_');
  if(actualOT>0&&standardOT>0){
   const over=actualOT-standardOT,ratio=actualOT/standardOT;
   if(over>=4&&ratio>=1.5)add(line,3,'OT vượt tiêu chuẩn '+fmt(over)+' giờ ('+fmt(ratio*100)+'%)');
   else if(over>=2&&ratio>=1.2)add(line,2,'OT vượt tiêu chuẩn '+fmt(over)+' giờ');
   else if(over>0&&ratio>=1.1)add(line,1,'OT cao hơn tiêu chuẩn '+fmt(over)+' giờ');
  }
  const manpower=manpowerData.get(line.dbid)||{};
  const standard=Number(manpower.standard_employee||0),actual=Number(manpower.actual_employee||0);
  if(standard>0&&actual>0&&actual<standard){
   const shortage=standard-actual,rate=actual/standard*100;
   if(rate<80)add(line,3,'Thiếu nhân lực '+fmt(shortage)+' người ('+fmt(rate)+'% tiêu chuẩn)');
   else if(rate<90)add(line,2,'Thiếu nhân lực '+fmt(shortage)+' người ('+fmt(rate)+'% tiêu chuẩn)');
   else add(line,1,'Thiếu nhân lực '+fmt(shortage)+' người');
  }
  const stages=analyzeStages(line);
  if(stages.maxGap>0&&stages.pairs.length){
   const pair=stages.pairs.find(p=>p.downstream===stages.candidate);
   const ratio=pair&&pair.input>0?pair.gap/pair.input:0;
   if(ratio>=.3)add(line,3,'Chênh lệch công đoạn lớn tại '+stages.candidate+': '+fmt(stages.maxGap));
   else if(ratio>=.2)add(line,2,'Có tích tụ trước '+stages.candidate+': '+fmt(stages.maxGap));
   else if(ratio>=.1)add(line,1,'Chênh lệch công đoạn cần theo dõi: '+fmt(stages.maxGap));
  }
  const issues=(lastIssueRows||[]).filter(x=>x.line_name===line.line_name&&x.status!=='resolved');
  if(issues.length)add(line,issues.some(x=>String(x.severity||'').toLowerCase().match(/high|critical|cao|nghiêm trọng/))?3:2,'Có '+issues.length+' Stop line chưa xử lý');
 });
 return result;
}
function applyLowestLineWarnings(){
 const warnings=analyzeLineWarnings();
 const normalize=value=>String(value||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
 document.querySelectorAll('#lineRows tr').forEach(row=>{
  row.classList.remove('line-warning-red','line-warning-orange','line-warning-yellow');
  row.removeAttribute('title');
  let name=normalize(row.querySelector('input[data-f="line_name"]')?.value);
  if(!name||!warnings.has(name)){
   name='';
   for(const cell of row.querySelectorAll('td')){
    const value=normalize(cell.textContent);
    if(warnings.has(value)){name=value;break;}
   }
  }
  const warning=warnings.get(name);if(!warning)return;
  const cls=warning.severity>=3?'line-warning-red':warning.severity===2?'line-warning-orange':'line-warning-yellow';
  row.classList.add(cls);
  row.title=warning.reasons.join(' • ');
 });
}
function installLowestLineWarnings(){
 if(document.getElementById('lowestLineWarningStyles'))return;
 const style=document.createElement('style');style.id='lowestLineWarningStyles';
 style.textContent='.tab-panel tbody tr.line-warning-red>td{background:rgba(220,38,38,.22)!important}.tab-panel tbody tr.line-warning-orange>td{background:rgba(234,88,12,.19)!important}.tab-panel tbody tr.line-warning-yellow>td{background:rgba(234,179,8,.16)!important}.tab-panel tbody tr.line-warning-red>td:first-child{box-shadow:inset 4px 0 0 #dc2626}.tab-panel tbody tr.line-warning-orange>td:first-child{box-shadow:inset 4px 0 0 #ea580c}.tab-panel tbody tr.line-warning-yellow>td:first-child{box-shadow:inset 4px 0 0 #eab308}';
 document.head.appendChild(style);
 const app=document.getElementById('app');
 if(app&&window.MutationObserver){const observer=new MutationObserver(()=>applyLowestLineWarnings());observer.observe(app,{childList:true,subtree:true});}
 applyLowestLineWarnings();
}

function renderShiftOverview(){const box=$('overviewKpis');if(!box)return;if(!currentDay){$('overviewStatus').textContent='Chưa có ca sản xuất được mở.';return}const shiftName=currentDay.shift==='day'?'Ca ngày':'Ca đêm';$('overviewShiftLabel').textContent=currentDay.production_date+' · '+shiftName+' · Tổng hợp theo dữ liệu đã nhập';const rows=getDisplayProductionLines().map(line=>{let cp=2;for(let i=2;i>=0;i--){const c=line.checkpoints[i]||{};if(Number(c.scan||0)>0||Number(c.machine_press||0)>0){cp=i;break}}const c=line.checkpoints[cp]||{},erpScan=erpOutputForLine(line.line_name);const scan=erpScan===null?0:Number(erpScan);return{line,target:target(cp,line),scan,forecast:forecastFromErp(line,scan)}});const sum=k=>rows.reduce((v,r)=>v+Number(r[k]||0),0),tt=sum('target'),ts=sum('scan'),warnings=analyzeLineWarnings(),open=(lastIssueRows||[]).filter(x=>x.status!=='resolved'),risk=rows.filter(r=>r.forecast<productionGoal(r.line)).length;box.innerHTML=[['Tổng Scan',fmt(ts),'Scan ERP tại mốc cập nhật mới nhất'],['Tổng Target hiện tại',fmt(tt),'Tổng Target theo dữ liệu ERP mới nhất của từng Line'],['% đạt Target',tt?fmt(ts/tt*100)+'%':'—','So sánh Tổng Scan với Tổng Target hiện tại'],['Line sản xuất',fmt(rows.length),'Ngày/ca đang mở'],['Line cần chú ý',fmt(new Set([...open.map(x=>x.line_name),...rows.filter(r=>r.forecast<productionGoal(r.line)).map(r=>r.line.line_name)]).size),'Nguy cơ Target / Stop line']].map(x=>'<div class="kpi"><div class="kpi-label">'+x[0]+'</div><div class="kpi-value">'+x[1]+'</div><div class="kpi-note">'+x[2]+'</div></div>').join('');$('overviewLineCount').textContent=rows.length+' Line';$('overviewLineRows').innerHTML=rows.length?rows.map(r=>{const p=r.target?pct(r.scan,r.target):0,n=warnings.get(String(r.line.line_name||'').trim().toLocaleLowerCase('vi').replace(/\s+/g,' ')),bad=r.forecast<productionGoal(r.line);return '<tr><td><b>'+esc(r.line.line_name)+'</b></td><td>'+fmt(r.target)+'</td><td>'+fmt(r.scan)+'</td><td>'+(r.target?fmt(p)+'%':'—')+'</td><td>'+fmt(r.forecast)+'</td><td class="'+(n&&n.severity>=3?'overview-status-bad':bad?'overview-status-warn':'overview-status-good')+'">'+(n?(n.severity>=3?'Cần xử lý':'Cần theo dõi'):bad?'Có nguy cơ thiếu':'Theo kế hoạch')+'</td></tr>'}).join(''):'<tr><td colspan="6" class="muted">Chưa có Line trong ca này.</td></tr>';const stopRoot=$('overviewStopline'),stopUnresolved=open.length,stopDone=(lastIssueRows||[]).filter(x=>x.status==='resolved').length,stopTotal=(lastIssueRows||[]).length;if(stopRoot){stopRoot.classList.toggle('has-open',stopUnresolved>0);$('overviewStopTotal').textContent=fmt(stopTotal);$('overviewStopDone').textContent=fmt(stopDone);$('overviewStopUnresolved').textContent=fmt(stopUnresolved);stopRoot.querySelector('.overview-stopline-head b').textContent=stopUnresolved?stopUnresolved+' Stop line chưa xử lý xong':'Không có Stop line tồn đọng';$('overviewStopFoot').textContent=stopUnresolved?'Ưu tiên kiểm tra: '+[...new Set(open.slice(0,3).map(x=>x.line_name))].map(esc).join(' · '):'Tình trạng ổn định · Không có Stop line tồn đọng';}const alerts=[];if(open.length)alerts.push('<div class="overview-alert danger">'+open.length+' Stop line chưa được xử lý xong. Xem chi tiết tại tab Stop line.</div>');if(risk)alerts.push('<div class="overview-alert warning">'+risk+' Line có dự kiến cuối ca thấp hơn mục tiêu kế hoạch.</div>');warnings.forEach((w,n)=>{if(alerts.length<7)alerts.push('<div class="overview-alert '+(w.severity>=3?'danger':'warning')+'"><b>'+esc(n)+'</b>: '+esc(w.reasons.join(' · '))+'</div>')});$('overviewAlerts').innerHTML=alerts.join('')||'<div class="overview-alert">Chưa phát hiện cảnh báo nổi bật.</div>';const stages=rows.map(r=>({line:r.line.line_name,a:analyzeStages(r.line),summary:stageAnalysisSummary(r.line)})).filter(x=>x.summary.priority>0).sort((a,b)=>b.summary.priority-a.summary.priority||b.a.maxGap-a.a.maxGap).slice(0,6);$('overviewStages').innerHTML=stages.length?stages.map(x=>'<div class="overview-alert '+(x.summary.priority>=3?'danger':'warning')+'"><b>'+esc(x.line)+'</b> · '+esc(x.summary.text)+'</div>').join(''):'<div class="overview-alert">Chưa phát hiện chênh lệch đáng chú ý hoặc chưa có dữ liệu công đoạn.</div>';$('overviewStatus').textContent='Tổng hợp từ ngày/ca đang mở; dữ liệu cập nhật sau khi tải hoặc lưu.'}
function esc(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
async function ensureDay(){let d=$('prodDate').value,shift=$('shift').value;if(!d)return null;let {data,error}=await sb.from('perf_days').select('*').eq('production_date',d).eq('shift',shift).maybeSingle();if(error)throw error;if(!data){if(isViewerUser)return null;let r=await sb.from('perf_days').insert({production_date:d,shift}).select().single();if(r.error)throw r.error;data=r.data}return data}
async function loadDay(){
 try{
  msg('Đang tải dữ liệu...');
  let day=await ensureDay();if(!day){currentDay=null;lines=[];render();msg('Ngày/ca này chưa có dữ liệu để xem.');return}currentDay=day;
  let {data:ls,error}=await sb.from('perf_lines').select('*, perf_checkpoints(*)').eq('day_id',day.id).order('sort_order');
  if(error)throw error;
  const lineIds=(ls||[]).map(x=>x.id);
  const stageMap=new Map();
  if(lineIds.length){
   const {data:stageData,error:stageError}=await sb.from('perf_stage_actuals').select('line_id,stage_name,actual_qty').in('line_id',lineIds);
   if(stageError)throw stageError;
   (stageData||[]).forEach(x=>{if(!stageMap.has(x.line_id))stageMap.set(x.line_id,{});const key=x.stage_name==='Assy Press V3'?'Assy Press V3 (Cuối chuyền)':x.stage_name;stageMap.get(x.line_id)[key]=x.actual_qty});
  }
  lines=(ls||[]).map(x=>makeLine({
   ...x,
   checkpoints:checkpoints.map(k=>{
    const c=(x.perf_checkpoints||[]).find(z=>z.checkpoint===k);
    return c?{target:c.target,machine_press:c.machine_press,scan:c.scan,saved_at:c.saved_at||((Number(c.machine_press||0)!==0||Number(c.scan||0)!==0)?'legacy-saved':null)}:{target:0,machine_press:0,scan:0,saved_at:null};
   }),
   stageActuals:stageMap.get(x.id)||{}
  }));
  lines.forEach(applyCheckpointStageSources);
  await loadErpStageSources();
  render();
  await loadResourcePanels();
  msg(`Đang xem ${day.production_date} · ${day.shift==='day'?'Ca ngày':'Ca đêm'} · ${lines.length} Line`);
  await loadIssues();renderShiftOverview();applyLowestLineWarnings();bindTabEditButtons();lockLoadedDataTabs();applyAllTabLocks();refreshCheckpointEditability();
 }catch(e){msg('Lỗi tải: '+e.message)}
}
async function saveAll(){try{if(isShiftFinalized())throw Error('Ca đã chốt. Dữ liệu chỉ được xem, không thể cập nhật.');if(isTabLocked('input'))throw Error('Dữ liệu đang khóa. Nhấn Sửa dữ liệu trước khi lưu.');const names=lines.map(l=>String(l.line_name||'').trim().toLowerCase());if(lines.some(l=>!String(l.line_name||'').trim()))throw new Error('Tên Line không được để trống.');if(new Set(names).size!==names.length)throw new Error('Tên Line bị trùng. Vui lòng kiểm tra trước khi lưu.');for(const l of lines){if(!Number.isFinite(Number(l.uph)))throw new Error(l.line_name+': UPH phải là số hợp lệ (cho phép số âm).');if(!Number.isFinite(Number(l.ot_hours)))throw new Error(l.line_name+': OT phải là số hợp lệ.');for(let cp=0;cp<l.checkpoints.length;cp++){const c=l.checkpoints[cp]||{};if(!Number.isFinite(Number(c.machine_press))||Number(c.machine_press)<0)throw new Error(l.line_name+': Máy ép tại mốc '+checkpoints[cp]+' phải là số không âm.');if(!Number.isFinite(Number(c.scan))||Number(c.scan)<0)throw new Error(l.line_name+': Scan tại mốc '+checkpoints[cp]+' phải là số không âm.');}}if(!currentDay)currentDay=await ensureDay();for(let i=0;i<lines.length;i++){let l=lines[i];let row={id:l.dbid};if(isAdminUser){let payload={day_id:currentDay.id,line_name:l.line_name,model:l.model,uph:l.uph,meal_minutes:l.meal_minutes,ot_hours:l.ot_hours,sort_order:i};let query=l.dbid?sb.from('perf_lines').update(payload).eq('id',l.dbid):sb.from('perf_lines').upsert(payload,{onConflict:'day_id,line_name'});let result=await query.select().single();if(result.error)throw result.error;row=result.data;l.dbid=row.id}else if(!l.dbid){throw new Error('User không được tự tạo Line. Vui lòng liên hệ Admin để được cấp Line.');}for(let cp=0;cp<4;cp++){const checkpoint=l.checkpoints[cp]||{};if(isCheckpointLocked(l,cp))continue;if(Number(checkpoint.machine_press||0)===0&&Number(checkpoint.scan||0)===0)continue;const savedAt=new Date().toISOString();let r=await sb.from('perf_checkpoints').upsert({line_id:row.id,checkpoint:checkpoints[cp],target:target(cp,l),machine_press:checkpoint.machine_press,scan:checkpoint.scan,saved_at:savedAt},{onConflict:'line_id,checkpoint'});if(r.error)throw r.error;checkpoint.saved_at=savedAt}for(const stage of productionStages){if(['Input','Scan'].includes(stage))continue;const value=l.stageActuals?.[stage];if(value===null||value===undefined||value===''){const sr=await sb.from('perf_stage_actuals').delete().eq('line_id',row.id).eq('stage_name',stage);if(sr.error)throw sr.error}else{const sr=await sb.from('perf_stage_actuals').upsert({line_id:row.id,stage_name:stage,actual_qty:Math.max(0,Math.floor(Number(value)||0))},{onConflict:'line_id,stage_name'});if(sr.error)throw sr.error}}}if(pendingReplaceIds.length){let keep=new Set(lines.map(l=>l.dbid).filter(Boolean));for(const staleId of pendingReplaceIds){if(!keep.has(staleId)){let {error:deleteError}=await sb.from('perf_lines').delete().eq('id',staleId);if(deleteError)throw deleteError}}pendingReplaceIds=[]}msg('Đã lưu thành công '+lines.length+' Line.');await loadDay();setTabLocked('input',true);showSaveToast('Đã lưu hoàn thành dữ liệu sản xuất.')}catch(e){msg('Lỗi lưu: '+e.message)}}
async function copyPrevious(){try{let d=new Date($('prodDate').value+'T12:00:00');d.setDate(d.getDate()-1);let prev=d.toLocaleDateString('en-CA');let {data:day,error}=await sb.from('perf_days').select('id').eq('production_date',prev).eq('shift',$('shift').value).maybeSingle();if(error)throw error;if(!day){msg('Không tìm thấy dữ liệu ngày '+prev);return}let {data:ls,error:e}=await sb.from('perf_lines').select('*').eq('day_id',day.id).order('sort_order');if(e)throw e;if(!confirm('Lấy ngày cũ sẽ thay thế danh sách Line hiện tại của ngày/ca đang chọn khi bạn nhấn Lưu dữ liệu. Nếu chưa lưu, dữ liệu cũ vẫn được giữ nguyên. Bạn có muốn tiếp tục?'))return;let targetDay=await ensureDay();let {data:existing,error:existingError}=await sb.from('perf_lines').select('id').eq('day_id',targetDay.id);if(existingError)throw existingError;pendingReplaceIds=(existing||[]).map(x=>x.id);currentDay=targetDay;lines=(ls||[]).map(x=>makeLine({line_name:x.line_name,model:x.model,uph:x.uph,meal_minutes:x.meal_minutes,ot_hours:0}));render();msg(`Đã nạp ${lines.length} Line từ ${prev}. Dữ liệu ngày đích chưa bị xóa; nhấn Lưu dữ liệu để thay thế.`)}catch(e){msg('Lỗi lấy ngày cũ: '+e.message)}}
async function loadHistory(){try{const from=$('historyFrom').value,to=$('historyTo').value;if(!from||!to||from>to){$('historyStatus').textContent='Vui lòng chọn khoảng ngày hợp lệ.';return} $('historyStatus').textContent='Đang tải lịch sử...';const {data:days,error}=await sb.from('perf_days').select('id,production_date,shift,created_at,updated_at').gte('production_date',from).lte('production_date',to).order('production_date',{ascending:false}).order('shift');if(error)throw error;const ids=(days||[]).map(d=>d.id);let counts={};if(ids.length){const {data:ls,error:e}=await sb.from('perf_lines').select('day_id,line_name').in('day_id',ids);if(e)throw e;(ls||[]).forEach(l=>{if(isDisplayProductionLineName(l.line_name))counts[l.day_id]=(counts[l.day_id]||0)+1})}$('historyRows').innerHTML=(days||[]).length?(days||[]).map(d=>'<tr><td>'+esc(d.production_date)+'</td><td>'+(d.shift==='day'?'Ca ngày':'Ca đêm')+'</td><td>'+Number(counts[d.id]||0)+'</td><td>'+esc(d.created_at?new Date(d.created_at).toLocaleString('vi-VN'):'—')+'</td><td><button class="secondary" data-open-history="'+esc(d.production_date)+'" data-shift-history="'+d.shift+'">Mở ngày</button></td></tr>').join(''):'<tr><td colspan="5" class="muted">Không có dữ liệu trong khoảng ngày đã chọn.</td></tr>';document.querySelectorAll('[data-open-history]').forEach(b=>b.onclick=async()=>{$('prodDate').value=b.dataset.openHistory;$('shift').value=b.dataset.shiftHistory;await loadDay();window.scrollTo({top:0,behavior:'smooth'})});$('historyStatus').textContent='Đã tìm thấy '+(days||[]).length+' ngày/ca.'}catch(e){$('historyStatus').textContent='Lỗi tải lịch sử: '+e.message}}
function exportCurrentCsv(){if(!lines.length){$('dayStatus').textContent='Không có Line để xuất.';return}const rows=[['Ngày','Ca','Line','Model','UPH','Ăn (phút)','OT (giờ)','Mốc','Target','Máy ép','% Máy ép','Scan','% Scan']];lines.forEach(l=>checkpoints.forEach((k,i)=>{const c=l.checkpoints[i],t=target(i,l);rows.push([$('prodDate').value,$('shift').value,l.line_name,l.model,l.uph,l.meal_minutes,l.ot_hours,k,t,c.machine_press,pct(c.machine_press,t).toFixed(1),c.scan,pct(c.scan,t).toFixed(1)])}));const csv='\uFEFF'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));const a=document.createElement('a');a.href=url;a.download='Production_'+$('prodDate').value+'_'+$('shift').value+'.csv';a.click();URL.revokeObjectURL(url)}
function initCompareTimeOptions(){
 const select=$('compareTime'),shift=$('compareShift');if(!select||!shift)return;
 const hours=shift.value==='night'
  ?['20:00','21:00','22:00','23:00','00:00','01:00','02:00','03:00','04:00','05:00','06:00','07:00','08:00']
  :['08:00','09:00','10:00','11:00','12:00','13:00','14:00','15:00','16:00','17:00','18:00','19:00','20:00'];
 select.innerHTML='<option value="now">Đến hiện tại</option>'+hours.map(t=>'<option value="'+t+'">Đến '+t+'</option>').join('');
 select.value='now';
}
function compareCutoff(shift,selected='now'){
 const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Ho_Chi_Minh',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
 const hour=Number(parts.find(x=>x.type==='hour')?.value||0),minute=Number(parts.find(x=>x.type==='minute')?.value||0);
 const activeShift=(hour>=20||hour<8)?'night':'day';
 const start=shift==='night'?20*60:8*60;
 if(selected==='now'){
  if(activeShift!==shift)return null;
  let elapsed=hour*60+minute-start;if(elapsed<0)elapsed+=24*60;
  return {completedHours:Math.max(0,Math.min(12,Math.floor(elapsed/60))),label:String(hour).padStart(2,'0')+':00',now:String(hour).padStart(2,'0')+':'+String(minute).padStart(2,'0'),manual:false};
 }
 const [h,m]=selected.split(':').map(Number);
 let elapsed=h*60+m-start;if(elapsed<0)elapsed+=24*60;
 return {completedHours:Math.max(0,Math.min(12,Math.floor(elapsed/60))),label:selected,now:null,manual:true};
}
async function getTotals(date,shift,completedHours=null){
 let query=sb.from('perf_erp_hourly_output')
  .select('line_name,team,model,output_qty,input_qty,hour_index,hour_start,hour_end,synced_at')
  .eq('production_date',date).eq('shift',shift);
 if(completedHours!==null)query=query.lt('hour_index',completedHours);
 const {data,error}=await query;if(error)throw error;
 // ERP đôi khi phát sinh nhiều mã Model cùng chứa lại nguyên một chuỗi số liệu
 // tổng của cùng Line/Team. Chỉ khử trùng khi các chuỗi trùng khớp toàn bộ
 // phần giờ giao nhau; không khử các Model có sản lượng thực sự khác nhau.
 const lineGroups=new Map();
 (data||[]).forEach(r=>{
  if(!isDisplayProductionLineName(r.line_name))return;
  const lineKey=normalizeProductionLineMatch(r.line_name),teamKey=normalizeStageMatch(r.team||'');
  if(!lineGroups.has(lineKey))lineGroups.set(lineKey,{line:r.line_name,teams:new Map()});
  const lineGroup=lineGroups.get(lineKey);
  if(!lineGroup.teams.has(teamKey))lineGroup.teams.set(teamKey,new Map());
  const modelKey=String(r.model||'__NO_MODEL__');
  const models=lineGroup.teams.get(teamKey);
  if(!models.has(modelKey))models.set(modelKey,[]);
  models.get(modelKey).push(r);
 });
 const sameHour=(a,b)=>Number(a.input_qty||0)===Number(b.input_qty||0)
  &&Number(a.output_qty||0)===Number(b.output_qty||0)
  &&String(a.hour_start||'')===String(b.hour_start||'')
  &&String(a.hour_end||'')===String(b.hour_end||'');
 const duplicateStream=(a,b)=>{
  const bm=new Map(b.map(r=>[Number(r.hour_index),r]));
  const overlap=a.filter(r=>bm.has(Number(r.hour_index)));
  if(overlap.length<2||overlap.length/Math.min(a.length,b.length)<0.8)return false;
  return overlap.every(r=>sameHour(r,bm.get(Number(r.hour_index))));
 };
 const totals=new Map();
 lineGroups.forEach(group=>{
  let lineTotal=0;
  group.teams.forEach(models=>{
   const clusters=[];
   models.forEach(rows=>{
    rows.sort((a,b)=>Number(a.hour_index)-Number(b.hour_index));
    let cluster=clusters.find(c=>c.members.some(member=>duplicateStream(rows,member)));
    if(!cluster){cluster={members:[],hours:new Map()};clusters.push(cluster)}
    cluster.members.push(rows);
    rows.forEach(r=>{
     const hour=Number(r.hour_index),previous=cluster.hours.get(hour);
     if(!previous||sameHour(r,previous)&&new Date(r.synced_at||0)>new Date(previous.synced_at||0)||!sameHour(r,previous)&&!cluster.members.some(member=>member!==rows&&member.some(x=>Number(x.hour_index)===hour&&sameHour(x,r)))){
      cluster.hours.set(hour,r);
     }
    });
   });
   clusters.forEach(cluster=>cluster.hours.forEach(r=>{lineTotal+=Number(r.output_qty||0)}));
  });
  totals.set(normalizeProductionLineMatch(group.line),{line:group.line,scan:lineTotal});
 });
 return [...totals.values()];
}
async function compare(){try{
 let a=$('compare1').value,b=$('compare2').value,sh=$('compareShift').value;
 const cutoff=compareCutoff(sh,$('compareTime')?.value||'now'),hours=cutoff?cutoff.completedHours:null;
 let [x,y]=await Promise.all([getTotals(a,sh,hours),getTotals(b,sh,hours)]);
 let map=new Map();x.forEach(v=>map.set(v.line,{a:v.scan,b:0}));y.forEach(v=>map.set(v.line,{...(map.get(v.line)||{a:0}),b:v.scan}));
 let rows=[...map.entries()].map(([line,v])=>({line,...v,d:v.b-v.a,p:v.a?((v.b-v.a)/v.a*100):null}));
 let ta=rows.reduce((s,r)=>s+r.a,0),tb=rows.reduce((s,r)=>s+r.b,0);
 const period=cutoff?(cutoff.manual?'Lũy kế đến '+cutoff.label:'Lũy kế đến '+cutoff.label+' (hiện tại '+cutoff.now+')'):'Toàn ca (ca được chọn không trùng ca hiện tại)';
 $('dashboard').innerHTML=`<div class="kpi">Scan ngày 1<b>${fmt(ta)}</b><span class="muted">${a} · ${period}</span></div><div class="kpi">Scan ngày 2<b>${fmt(tb)}</b><span class="muted">${b} · ${period}</span></div><div class="kpi">Chênh lệch<b class="${tb>=ta?'positive':'negative'}">${tb>=ta?'+':''}${fmt(tb-ta)}</b><span class="muted">${ta?fmt((tb-ta)/ta*100)+'%':'—'}</span></div><div class="kpi">Số Line so sánh<b>${rows.length}</b><span class="muted">${period}</span></div>`;
 $('compareRows').innerHTML=rows.map(r=>`<tr><td>${esc(r.line)}</td><td>${fmt(r.a)}</td><td>${fmt(r.b)}</td><td class="compare-delta-value ${r.d>0?'positive':r.d<0?'negative':'neutral'}">${r.d>0?'+':''}${fmt(r.d)}</td><td>${r.p===null?'—':fmt(r.p)+'%'}</td></tr>`).join('');
 let max=Math.max(1,...rows.flatMap(r=>[r.a,r.b]));
 $('compareChart').innerHTML=rows.length?`<div class="chartcontent"><div class="chartlegend"><span><i class="legend-a"></i>${esc(a)}</span><span><i class="legend-b"></i>${esc(b)}</span></div><div class="chartbars">${rows.map(r=>`<div class="barcol"><em>${esc(r.line)}</em><span class="compare-delta-badge ${r.d>0?'positive':r.d<0?'negative':'neutral'}">${r.d>0?'+':''}${fmt(r.d)}</span><div class="barpair"><i class="bar-a" title="${esc(a)}: ${fmt(r.a)}" style="height:${Math.max(2,r.a/max*115)}px"></i><i class="bar-b" title="${esc(b)}: ${fmt(r.b)}" style="height:${Math.max(2,r.b/max*115)}px"></i></div><span>${fmt(r.a)} / ${fmt(r.b)}</span></div>`).join('')}</div></div>`:'<p class="muted">Không có dữ liệu để so sánh trong hai ngày đã chọn.</p>'
 }catch(e){$('dashboard').innerHTML=`<div class="kpi">Lỗi Dashboard: ${esc(e.message)}</div>`}}
async function loadAccessRows(){try{const userId=$('accessUser').value;if(!userId)return;const {data,error}=await sb.from('perf_user_line_access').select('line_name').eq('user_id',userId).order('line_name');if(error)throw error;$('accessRows').innerHTML=(data||[]).length?data.map(x=>'<tr><td>'+esc(x.line_name)+'</td><td><button class="danger" data-revoke-line="'+esc(x.line_name)+'">Gỡ quyền</button></td></tr>').join(''):'<tr><td colspan="2" class="muted">Tài khoản chưa được gán Line riêng.</td></tr>';document.querySelectorAll('[data-revoke-line]').forEach(btn=>btn.onclick=async()=>{const lineName=btn.dataset.revokeLine;const results=await Promise.all([sb.from('perf_user_line_access').delete().eq('user_id',userId).eq('line_name',lineName),sb.from('user_line_access').delete().eq('user_id',userId).eq('line_name',lineName)]);const failed=results.find(x=>x.error);if(failed){$('accessStatus').textContent='Lỗi gỡ quyền: '+failed.error.message;return}await loadAccessRows();$('accessStatus').textContent='Đã gỡ quyền truy cập Line khỏi cả hai nguồn phân quyền.'})}catch(e){$('accessStatus').textContent='Lỗi tải phân quyền: '+e.message}}
async function loadAccessPanel(){try{const {data:users,error}=await sb.from('profiles').select('id,email,username,role,approved').order('username');if(error)throw error;$('accessUser').innerHTML=(users||[]).map(u=>'<option value="'+esc(u.id)+'">'+esc(u.username||u.email||u.id)+' · '+(u.approved?'Đã duyệt':'Chưa duyệt')+' · '+esc(u.role)+'</option>').join('');const {data:allLines,error:e}=await sb.from('perf_lines').select('line_name').order('line_name');if(e)throw e;const names=[...new Set((allLines||[]).map(x=>x.line_name))].sort((x,y)=>x.localeCompare(y,'vi'));$('accessLine').innerHTML=names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');$('newAccountLines').innerHTML=names.map(n=>'<option value="'+esc(n)+'">'+esc(n)+'</option>').join('');await loadAccessRows();await loadAccountAdmin();await loadAuditLogs()}catch(e){$('accessStatus').textContent='Lỗi tải danh sách phân quyền: '+e.message}}
async function changeOwnPassword(){
 try{
  const old=$('oldPassword').value,next=$('newPassword').value,confirmValue=$('confirmPassword').value;
  if(!old||!next)throw Error('Nhập mật khẩu hiện tại và mật khẩu mới.');
  if(next.length<8)throw Error('Mật khẩu mới phải có ít nhất 8 ký tự.');
  if(next!==confirmValue)throw Error('Mật khẩu xác nhận không khớp.');
  const {data:{user}}=await sb.auth.getUser();
  const {error:verifyError}=await sb.auth.signInWithPassword({email:user.email,password:old});
  if(verifyError)throw Error('Mật khẩu hiện tại không đúng.');
  const {error}=await sb.auth.updateUser({password:next});if(error)throw error;
  $('changePasswordStatus').textContent='Đã thay đổi mật khẩu.';
  $('oldPassword').value='';$('newPassword').value='';$('confirmPassword').value='';
 }catch(e){$('changePasswordStatus').textContent='Lỗi: '+e.message}
}
async function createAccountInvite(){
 const status=document.getElementById('createAccountStatus');
 const button=document.getElementById('createAccountInvite');
 const field=id=>{
  const el=document.getElementById(id);
  if(!el)throw new Error('Thiếu trường giao diện: '+id+'. Hãy tải lại trang.');
  return el;
 };
 try{
  if(!isAdminUser)throw Error('Chỉ Admin mới được tạo tài khoản.');
  const username=String(field('newAccountUsername').value||'').trim().toLowerCase();
  const role=String(field('newAccountRole').value||'');
  const password=String(field('newAccountPassword').value||'');
  const lineSelect=field('newAccountLines');
  const lineNames=(role==='viewer'||role==='editor')?[]:Array.from(lineSelect.selectedOptions||[]).map(o=>o.value).filter(Boolean);
  if(!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username))throw Error('Tên đăng nhập gồm 3–32 ký tự: chữ thường, số, dấu chấm, gạch ngang hoặc gạch dưới.');
  if(!['admin','user','viewer','editor'].includes(role))throw Error('Vai trò không hợp lệ.');
  if(password.length<8)throw Error('Mật khẩu phải có ít nhất 8 ký tự.');
  if(!button||!status)throw Error('Thiếu vùng trạng thái hoặc nút tạo tài khoản trên giao diện.');
  button.disabled=true;
  status.textContent='Đang gửi yêu cầu tạo tài khoản...';
  const {data,error}=await sb.functions.invoke('admin-create-user',{body:{username,password,role,line_names:lineNames}});
  if(error){
   let detail=error.message||String(error);
   try{if(error.context&&typeof error.context.json==='function'){const body=await error.context.json();if(body?.error)detail=body.error;}}catch(_){}
   throw Error(detail);
  }
  if(data?.error)throw Error(data.error);
  if(!data?.ok)throw Error('Máy chủ chưa xác nhận tạo tài khoản. Phản hồi: '+JSON.stringify(data||{}));
  status.textContent='Đã tạo tài khoản '+username+' và duyệt ngay. Hãy cung cấp mật khẩu ban đầu cho nhân viên qua kênh riêng.';
  field('newAccountUsername').value='';
  field('newAccountPassword').value='';
  await loadAccountAdmin();
 }catch(e){
  const detail=e?.message||String(e);
  if(status)status.textContent='Không tạo được tài khoản: '+detail;
  console.error('createAccountInvite failed:',e?.stack||e);
 }finally{
  if(button)button.disabled=false;
 }
}
async function loadUsage(){
 try{
  $('usageStatus').textContent='Đang lấy số liệu từ Supabase...';
  const {data,error}=await sb.rpc('get_production_usage');
  if(error)throw error;
  const x=Array.isArray(data)?data[0]:data;
  if(!x)throw Error('Không nhận được dữ liệu Usage.');
  const dbBytes=Number(x.database_bytes||0),storageBytes=Number(x.storage_bytes||0);
  const fmtBytes=n=>n>=1073741824?(n/1073741824).toFixed(2)+' GB':n>=1048576?(n/1048576).toFixed(2)+' MB':n>=1024?(n/1024).toFixed(2)+' KB':n+' B';
  const cards=[['Database',fmtBytes(dbBytes)],['Auth users',fmt(x.auth_users)],['Storage',fmtBytes(storageBytes)],['Storage files',fmt(x.storage_files)],['Public tables',fmt(x.public_tables)]];
  $('usageKpis').innerHTML=cards.map(([k,v])=>'<div class="kpi"><span class="muted">'+esc(k)+'</span><b>'+esc(v)+'</b></div>').join('');
  $('usageRows').innerHTML='<tr><td>Cơ sở dữ liệu PostgreSQL</td><td>'+fmtBytes(dbBytes)+'</td><td>Kích thước database hiện tại</td></tr><tr><td>Tài khoản xác thực</td><td>'+fmt(x.auth_users)+'</td><td>Số người dùng trong Supabase Auth</td></tr><tr><td>Supabase Storage</td><td>'+fmtBytes(storageBytes)+'</td><td>Tổng dung lượng object đang lưu</td></tr><tr><td>File Storage</td><td>'+fmt(x.storage_files)+'</td><td>Số object trong Storage</td></tr><tr><td>Bảng dữ liệu public</td><td>'+fmt(x.public_tables)+'</td><td>Số bảng trong schema public</td></tr>';
  $('usageUpdated').textContent='Cập nhật: '+new Date().toLocaleString('vi-VN');
  $('usageStatus').textContent='Usage lấy trực tiếp từ PostgreSQL và Storage. Băng thông/API requests và hạn mức gói Supabase không được tính trong các số liệu này.';
 }catch(e){$('usageStatus').textContent='Không tải được Usage: '+e.message}
}
function appendModelManpowerStandardRow(row={}){
 const tr=document.createElement('tr');
 const model=String(row.model||''),modelClass=String(row.model_class||'Normal'),productType=String(row.product_type||'');
 const mp=Number(row.standard_employee_mp||0),fourG=Number(row.standard_employee_4g||0),effective=String(row.effective_from||'');
 tr.dataset.original=row.model?JSON.stringify({model,model_class:modelClass,product_type:productType,standard_employee_mp:mp,standard_employee_4g:fourG}):'';
 tr.innerHTML='<td><input type="text" data-ms-field="model" value="'+esc(model)+'" placeholder="Tên Model"></td>'
  +'<td><input type="text" data-ms-field="model_class" value="'+esc(modelClass)+'" placeholder="Normal / Block 3"></td>'
  +'<td><input type="text" data-ms-field="product_type" value="'+esc(productType)+'" placeholder="Smart / Tab..."></td>'
  +'<td><input type="number" min="0" step="1" data-ms-field="standard_employee_mp" value="'+mp+'"></td>'
  +'<td><input type="number" min="0" step="1" data-ms-field="standard_employee_4g" value="'+fourG+'"></td>'
  +'<td class="muted">'+(effective||'Model mới')+'</td>';
 $('modelManpowerStandardRows').appendChild(tr);
}
async function loadModelManpowerStandardAdmin(){
 try{
  if(!isAdminUser)return;
  const effectiveDate=$('modelManpowerStandardDate').value||today();
  const {data,error}=await sb.from('perf_model_manpower_standards').select('model,model_class,product_type,standard_employee_mp,standard_employee_4g,effective_from').lte('effective_from',effectiveDate).order('effective_from',{ascending:false});
  if(error)throw error;
  const latest=new Map();
  (data||[]).forEach(row=>{const key=normalizeModelKey(row.model);if(key&&!latest.has(key))latest.set(key,row)});
  $('modelManpowerStandardRows').innerHTML='';
  [...latest.values()].sort((a,b)=>a.model.localeCompare(b.model,'vi')).forEach(appendModelManpowerStandardRow);
  applyAdminModelStandardLock();
  $('modelManpowerStandardStatus').textContent='Đã tải '+latest.size+' Model theo ngày hiệu lực '+effectiveDate+'. Chỉ các dòng thay đổi mới được lưu thành phiên bản mới.';
 }catch(e){$('modelManpowerStandardStatus').textContent='Lỗi tải tiêu chuẩn Model: '+e.message}
}
function applyAdminModelStandardLock(){const locked=isTabLocked('admin');document.querySelectorAll('#modelManpowerStandardRows input,#modelManpowerStandardRows select').forEach(el=>{if(el.dataset.ppOriginalDisabled===undefined)el.dataset.ppOriginalDisabled=el.disabled?'1':'0';el.disabled=locked||el.dataset.ppOriginalDisabled==='1'});const save=$('modelManpowerStandardSave');if(save)save.disabled=locked||!isAdminUser;const edit=$('editModelStandardData');if(edit){edit.classList.toggle('hidden',!locked);edit.disabled=!isAdminUser}}
async function saveModelManpowerStandards(){
 try{
  if(!isAdminUser)throw Error('Chỉ Admin được cập nhật tiêu chuẩn nhân lực.');
  const effectiveDate=$('modelManpowerStandardDate').value;
  if(!effectiveDate)throw Error('Vui lòng chọn ngày hiệu lực.');
  const rows=[...$('modelManpowerStandardRows').querySelectorAll('tr')],seen=new Set(),changes=[];
  for(const tr of rows){
   const get=k=>tr.querySelector('[data-ms-field="'+k+'"]')?.value??'';
   const model=String(get('model')).trim().replace(/\s+/g,' ');
   if(!model)throw Error('Tên Model không được để trống.');
   const key=normalizeModelKey(model);if(seen.has(key))throw Error('Model bị trùng: '+model);seen.add(key);
   const current={model,model_class:String(get('model_class')).trim()||'Normal',product_type:String(get('product_type')).trim(),standard_employee_mp:Number(get('standard_employee_mp')||0),standard_employee_4g:Number(get('standard_employee_4g')||0)};
   if(!Number.isInteger(current.standard_employee_mp)||current.standard_employee_mp<0||!Number.isInteger(current.standard_employee_4g)||current.standard_employee_4g<0)throw Error('Tiêu chuẩn MP và 4g phải là số nguyên không âm. Model: '+model);
   let original=null;try{original=tr.dataset.original?JSON.parse(tr.dataset.original):null}catch{}
   const normalizedOriginal=original?{model:String(original.model).trim().replace(/\s+/g,' '),model_class:original.model_class||'Normal',product_type:original.product_type||'',standard_employee_mp:Number(original.standard_employee_mp||0),standard_employee_4g:Number(original.standard_employee_4g||0)}:null;
   if(JSON.stringify(current)!==JSON.stringify(normalizedOriginal))changes.push(current);
  }
  if(!changes.length){$('modelManpowerStandardStatus').textContent='Không có thay đổi. Tiêu chuẩn hiện tại được giữ nguyên.';showSaveToast('Không có thay đổi tiêu chuẩn Model.');return}
  for(const row of changes){
   const payload={...row,effective_from:effectiveDate,updated_by:currentAuthUserId,updated_at:new Date().toISOString()};
   const {error}=await sb.from('perf_model_manpower_standards').upsert(payload,{onConflict:'model,effective_from'});
   if(error)throw error;
  }
  await loadModelManpowerStandardAdmin();
  if(currentDay?.production_date===effectiveDate)await loadResourcePanels();
  $('modelManpowerStandardStatus').textContent='Đã lưu '+changes.length+' Model từ ngày '+effectiveDate+'. Model không thay đổi không tạo phiên bản mới.';
  setTabLocked('admin',true);showSaveToast('Đã lưu tiêu chuẩn nhân lực theo Model.');
 }catch(e){$('modelManpowerStandardStatus').textContent='Lỗi lưu tiêu chuẩn Model: '+e.message;showSaveToast('Không thể lưu tiêu chuẩn Model: '+e.message,true)}
}
async function loadAccountAdmin(){
 try{
  const {data:users,error}=await sb.from('profiles').select('id,email,username,role,approved,created_at').order('username');
  if(error)throw error;
  $('accountRows').innerHTML=(users||[]).map(u=>{
   const self=u.id===currentAuthUserId;
   return '<tr data-account-id="'+esc(u.id)+'"><td>'+esc(u.username||'Chưa đặt tên đăng nhập')+(self?' · Bạn':'')+'</td><td><select data-account-role '+(self?'disabled':'')+'><option value="user" '+(u.role==='user'?'selected':'')+'>User</option><option value="viewer" '+(u.role==='viewer'?'selected':'')+'>Viewer</option><option value="editor" '+(u.role==='editor'?'selected':'')+'>Editor</option><option value="admin" '+(u.role==='admin'?'selected':'')+'>Admin</option></select></td><td><select data-account-approved '+(self?'disabled':'')+'><option value="true" '+(u.approved?'selected':'')+'>Đã duyệt</option><option value="false" '+(!u.approved?'selected':'')+'>Tạm khóa / Chưa duyệt</option></select></td><td><button class="secondary" data-account-save '+(self?'disabled title="Không thể tự thay đổi quyền của mình"':'')+'>Lưu</button></td></tr>';
  }).join('')||'<tr><td colspan="4" class="muted">Chưa có tài khoản.</td></tr>';
  $('accountStatus').textContent='Đã tải '+(users||[]).length+' tài khoản.';
  $('accountRows').querySelectorAll('[data-account-save]').forEach(btn=>btn.onclick=()=>saveAccountAdmin(btn.closest('tr')));
 }catch(e){$('accountStatus').textContent='Lỗi tải tài khoản: '+e.message}
}
async function loadAuditLogs(){
 try{
  const from=$('auditFrom').value,to=$('auditTo').value,table=$('auditTable').value;
  let q=sb.from('perf_audit_logs').select('id,table_name,operation,record_id,changed_by,actor_email,old_data,new_data,changed_at').order('changed_at',{ascending:false}).limit(200);
  if(from)q=q.gte('changed_at',from+'T00:00:00');
  if(to)q=q.lt('changed_at',new Date(new Date(to+'T00:00:00').getTime()+86400000).toISOString());
  if(table!=='all')q=q.eq('table_name',table);
  const {data,error}=await q;if(error)throw error;
  const labels={perf_lines:'Cấu hình Line',perf_checkpoints:'Máy ép / Scan',perf_stage_actuals:'Công đoạn',perf_issues:'Sự cố',perf_manpower:'Nhân lực',perf_ot_daily:'Đăng ký OT',perf_model_manpower_standards:'Tiêu chuẩn nhân lực Model'};
  const ops={INSERT:'Thêm mới',UPDATE:'Cập nhật',DELETE:'Xóa'};
  $('auditRows').innerHTML=(data||[]).map(x=>{
   const before=x.old_data?JSON.stringify(x.old_data,null,2):'Không có (bản ghi mới)';
   const after=x.new_data?JSON.stringify(x.new_data,null,2):'Không có (bản ghi đã xóa)';
   const details='<details><summary>Xem trước / sau</summary><div class="muted">Trước</div><pre style="white-space:pre-wrap;max-width:520px;overflow-wrap:anywhere">'+esc(before)+'</pre><div class="muted">Sau</div><pre style="white-space:pre-wrap;max-width:520px;overflow-wrap:anywhere">'+esc(after)+'</pre></details>';
   return '<tr><td>'+new Date(x.changed_at).toLocaleString('vi-VN')+'</td><td>'+esc(x.actor_email||x.changed_by||'Không xác định')+'</td><td>'+esc(labels[x.table_name]||x.table_name)+'</td><td>'+esc(ops[x.operation]||x.operation)+'</td><td>'+esc(x.record_id||'—')+'</td><td>'+details+'</td></tr>';
  }).join('')||'<tr><td colspan="6" class="muted">Không có thay đổi trong khoảng đã chọn.</td></tr>';
  $('auditStatus').textContent='Hiển thị '+(data||[]).length+' bản ghi gần nhất (tối đa 200).';
 }catch(e){$('auditStatus').textContent='Lỗi tải nhật ký: '+e.message}
}
async function saveAccountAdmin(row){
 try{
  const id=row.dataset.accountId,role=row.querySelector('[data-account-role]').value,approved=row.querySelector('[data-account-approved]').value==='true';
  if(!id||id===currentAuthUserId)throw Error('Không thể tự thay đổi quyền tài khoản đang đăng nhập.');
  if(!['admin','user','viewer','editor'].includes(role))throw Error('Vai trò không hợp lệ.');
  const {data:target,error:readError}=await sb.from('profiles').select('id,role,approved').eq('id',id).single();
  if(readError)throw readError;
  if(target.role==='admin'&&target.approved&&(role!=='admin'||!approved)){
   const {count,error}=await sb.from('profiles').select('id',{count:'exact',head:true}).eq('role','admin').eq('approved',true);
   if(error)throw error;
   if((count||0)<=1)throw Error('Không thể hạ quyền hoặc khóa Admin cuối cùng.');
  }
  const {error}=await sb.from('profiles').update({role,approved}).eq('id',id);
  if(error)throw error;
  $('accountStatus').textContent='Đã cập nhật tài khoản.';
  await loadAccountAdmin();
  await loadAccessPanel();
 }catch(e){$('accountStatus').textContent='Không cập nhật được: '+e.message}
}
async function grantLineAccess(){try{const userId=$('accessUser').value,lineName=$('accessLine').value;if(!userId||!lineName)throw new Error('Chọn tài khoản và Line trước khi gán.');const row={user_id:userId,line_name:lineName};const first=await sb.from('perf_user_line_access').upsert(row,{onConflict:'user_id,line_name'});if(first.error)throw first.error;const second=await sb.from('user_line_access').upsert(row,{onConflict:'user_id,line_name'});if(second.error){await sb.from('perf_user_line_access').delete().eq('user_id',userId).eq('line_name',lineName);throw second.error}await loadAccessRows();$('accessStatus').textContent='Đã cấp quyền '+lineName+' và đồng bộ hai nguồn phân quyền.'}catch(e){$('accessStatus').textContent='Lỗi cấp quyền: '+e.message}}
let lastReportRows=[],lastReportMeta=null;
let lastTaRows=[],lastTaMeta=null;
let lastRiskRows=[];
const productionStages=["Input","Attach Metalsheet","Laser Welding","Assy Press V3 (Đầu chuyền)","Assy Press V3 (Cuối chuyền)","Test DMC","Test WLT","Test VSWR","Test Vision","Scan"];
let lastPmRows=[];
let lastRecoveryRows=[];
function latestCheckpointValue(line,field){
 for(let i=checkpoints.length-1;i>=0;i--){
  const cp=line.checkpoints?.[i],value=Number(cp?.[field]||0);
  if(value>0)return value;
 }
 return 0;
}
let erpStageSourceRows=[];
let erpStageSourceStatus='Chưa tải dữ liệu ERP cho ngày/ca hiện tại.';
function normalizeStageMatch(value){
 return normalizeProductionLineMatch(value);
}
async function loadErpStageSources(){
 if(!currentDay){erpStageSourceRows=[];erpStageSourceStatus='Chưa chọn ngày/ca.';return}
 erpStageSourceStatus='Đang tải Input/Output từ ERP...';
 const {data,error}=await sb.from('perf_erp_hourly_output')
  .select('production_date,shift,team,line_name,model,hour_index,hour_start,hour_end,input_qty,output_qty,synced_at')
  .eq('production_date',currentDay.production_date).eq('shift',currentDay.shift);
 if(error){erpStageSourceRows=[];erpStageSourceStatus='Không tải được dữ liệu ERP: '+error.message;return}
 erpStageSourceRows=data||[];
 const latest=erpStageSourceRows.reduce((v,r)=>Math.max(v,r.synced_at?new Date(r.synced_at).getTime():0),0);
 erpStageSourceStatus=erpStageSourceRows.length
  ? 'Nguồn Input/Scan: ERP OUTPUT · '+erpStageSourceRows.length+' bản ghi · đồng bộ '+(latest?new Date(latest).toLocaleString('vi-VN'):'')
  : 'ERP OUTPUT chưa có dữ liệu cho ngày/ca đang mở.';
}
function erpScanAtCheckpoint(line,cp){
 const key=normalizeProductionLineMatch(line?.line_name);
 const matched=(erpStageSourceRows||[]).filter(r=>normalizeProductionLineMatch(r.line_name)===key);
 if(!matched.length)return null;
 const cutoff=hoursAt(cp);
 const shiftStart=currentDay?.shift==='day'?8:20;
 const elapsedHours=r=>{const m=String(r.hour_end||'').match(/^([0-9]{1,2}):([0-9]{2})/);if(!m)return -1;let minutes=Number(m[1])*60+Number(m[2]);if(minutes<shiftStart*60)minutes+=1440;return (minutes-shiftStart*60)/60};
 return matched.filter(r=>elapsedHours(r)>=0&&elapsedHours(r)<=cutoff).reduce((sum,r)=>sum+Number(r.output_qty||0),0);
}
function applyErpStageSources(line){
 if(!line.stageActuals)line.stageActuals={};
 const lineKey=normalizeProductionLineMatch(line.line_name);
 // ERP lưu Model dưới dạng mã nội bộ, còn tab Nhập liệu có thể hiển thị tên Model.
 // Ghép theo Line và cộng tất cả Model/Team/khung giờ để không làm mất dữ liệu.
 const matched=erpStageSourceRows.filter(r=>normalizeProductionLineMatch(r.line_name)===lineKey);
 if(!matched.length){
  line.stageActuals['Input']=null;
  line.stageActuals['Scan']=null;
  return;
 }
 line.stageActuals['Input']=matched.reduce((sum,r)=>sum+Number(r.input_qty||0),0);
 // Scan trong công đoạn lấy từ Output ERP, không còn đọc checkpoint Scan ở tab Nhập liệu.
 line.stageActuals['Scan']=matched.reduce((sum,r)=>sum+Number(r.output_qty||0),0);
}
function applyCheckpointStageSources(line){
 if(!line.stageActuals)line.stageActuals={};
 const press=latestCheckpointValue(line,'machine_press');
 // Chỉ Assy Press V3 (Cuối chuyền) còn lấy từ Máy ép tại tab Nhập liệu.
 line.stageActuals['Assy Press V3 (Cuối chuyền)']=press||null;
}
function renderStagePanel(){
 lines.forEach(line=>{applyCheckpointStageSources(line);applyErpStageSources(line)});
 $('stageRows').innerHTML=lines.map(l=>'<tr><td>'+esc(l.line_name)+'</td>'+productionStages.map(s=>{
  const derived=['Input','Assy Press V3 (Cuối chuyền)','Scan'].includes(s);
  const source=derived?' readonly title="'+(s==='Input'?'Tự lấy Input ERP':s==='Scan'?'Tự lấy Output ERP':'Tự lấy Máy ép tại tab Nhập liệu')+'"':'';
  return '<td><input type="number" min="0" step="1" data-stage="'+esc(s)+'" data-line="'+esc(l.id)+'" value="'+(l.stageActuals[s]??'')+'" placeholder="—"'+source+'></td>';
 }).join('')+'</tr>').join('')||'<tr><td colspan="10">Chưa có Line.</td></tr>';
 $('stageRows').querySelectorAll('[data-stage]:not([readonly])').forEach(el=>el.addEventListener('change',e=>{
  const l=lines.find(x=>x.id===e.target.dataset.line);if(!l)return;
  const v=e.target.value.trim();l.stageActuals[e.target.dataset.stage]=v===''?null:Math.max(0,Math.floor(Number(v)||0));
  renderStageFlow();updateProductionManager();updateProductionRecovery();
 }));
 renderStageFlow();updateProductionManager();updateProductionRecovery();applyAllTabLocks();
}
function analyzeStages(line){
 // Chỉ kết luận tích lũy tại hai công đoạn liền kề có số liệu.
 // Các cặp cách nhau bởi công đoạn chưa nhập chỉ được báo là chênh lệch tổng,
 // tuyệt đối không gán nhầm vị trí nghẽn cho công đoạn phía sau.
 const values=productionStages.map(name=>{
  const raw=line.stageActuals?.[name];
  return raw===null||raw===undefined||raw===''||!Number.isFinite(Number(raw))
   ?null:{name,value:Math.max(0,Number(raw)),index:productionStages.indexOf(name)};
 });
 const known=values.filter(Boolean),pairs=[],aggregatePairs=[];
 for(let i=0;i<productionStages.length-1;i++){
  const upstream=values[i],downstream=values[i+1];
  if(!upstream||!downstream)continue;
  const gap=upstream.value-downstream.value;
  const ratio=upstream.value>0?gap/upstream.value:0;
  const positiveLimit=Math.max(50,upstream.value*.15);
  const negativeLimit=Math.max(50,downstream.value*.15);
  const status=gap>=positiveLimit?'accumulation':gap<=-negativeLimit?'downstream_ahead':'balanced';
  pairs.push({upstream:upstream.name,downstream:downstream.name,input:upstream.value,output:downstream.value,gap,ratio,conversion:upstream.value>0?downstream.value/upstream.value*100:null,status,threshold:gap>=0?positiveLimit:negativeLimit,adjacent:true});
 }
 for(let i=0;i<known.length-1;i++){
  const upstream=known[i],downstream=known[i+1];
  if(downstream.index===upstream.index+1)continue;
  const gap=upstream.value-downstream.value;
  aggregatePairs.push({upstream:upstream.name,downstream:downstream.name,input:upstream.value,output:downstream.value,gap,skippedStages:productionStages.slice(upstream.index+1,downstream.index),adjacent:false,status:'aggregate_only'});
 }
 const buildup=pairs.filter(p=>p.status==='accumulation').sort((a,b)=>b.ratio-a.ratio||b.gap-a.gap);
 const candidate=buildup[0]||null;
 const input=values[0]?.value??null,scan=values[values.length-1]?.value??null;
 return {
  pairs,aggregatePairs,candidate:candidate?.downstream||null,maxGap:candidate?.gap||0,
  candidatePair:candidate,accumulationCount:buildup.length,count:known.length,
  knownStages:known.map(x=>x.name),missingStages:productionStages.filter((name,i)=>!values[i]),
  input,scan,netLineGap:input!==null&&scan!==null?input-scan:null
 };
}
function stageAnalysisSummary(line){
 const a=analyzeStages(line);
 if(a.candidatePair){
  const p=a.candidatePair;
  return {priority:3,text:'Nghi ngờ tích lũy giữa '+p.upstream+' → '+p.downstream+': +'+fmt(p.gap)+' ('+fmt(p.ratio*100)+'%). Cần xác minh WIP và theo dõi lặp lại.'};
 }
 const prePress=a.aggregatePairs.find(p=>p.upstream==='Input'&&p.downstream==='Assy Press V3 (Cuối chuyền)');
 const pressToScan=a.aggregatePairs.find(p=>p.upstream==='Assy Press V3 (Cuối chuyền)'&&p.downstream==='Scan');
 if(prePress){
  const steps=prePress.skippedStages.length;
  let text='Input '+fmt(prePress.input)+' → Assy Press V3 (Cuối chuyền) '+fmt(prePress.output)+': lệch '+(prePress.gap>0?'+':'')+fmt(prePress.gap)+' qua '+steps+' công đoạn trung gian; chưa thể xác định chính xác công đoạn nghẽn.';
  if(pressToScan&&pressToScan.gap<0)text+=' Scan cao hơn máy ép '+fmt(Math.abs(pressToScan.gap))+'; cần kiểm tra WIP đầu kỳ và mốc ghi nhận.';
  return {priority:2,text};
 }
 if(a.pairs.length)return {priority:1,text:'Có dữ liệu '+a.pairs.length+' cặp công đoạn liền kề; chưa có chênh lệch vượt ngưỡng cảnh báo.'};
 if(a.count)return {priority:0,text:'Mới có '+a.count+'/'+productionStages.length+' công đoạn có số liệu; chưa đủ dữ liệu để xác định điểm nghẽn.'};
 return {priority:0,text:'Chưa có dữ liệu công đoạn.'};
}
async function saveStageActuals(){
 const button=$('saveStageActuals'),status=$('stageStatus');
 try{
  if(isTabLocked('stages'))throw Error('Dữ liệu đang khóa. Nhấn Sửa dữ liệu trước khi lưu.');
  if(!currentDay)throw Error('Chưa mở ngày/ca sản xuất.');
  if(isViewerUser)throw Error('Tài khoản Viewer chỉ được xem dữ liệu.');
  if(button)button.disabled=true;
  for(const line of lines){
   if(!line.dbid)throw Error('Line '+line.line_name+' chưa có ID dữ liệu. Hãy lưu cấu hình Line trước.');
   applyCheckpointStageSources(line);applyErpStageSources(line);
   for(const stage of productionStages){
    if(['Input','Scan'].includes(stage))continue; // Input và Scan lấy trực tiếp từ ERP OUTPUT, không lưu thành dữ liệu nhập tay.
    const raw=line.stageActuals?.[stage];
    if(raw===null||raw===undefined||raw===''){
     const {error}=await sb.from('perf_stage_actuals').delete().eq('line_id',line.dbid).eq('stage_name',stage);
     if(error)throw Error(line.line_name+' · '+stage+': '+error.message);
    }else{
     const {error}=await sb.from('perf_stage_actuals').upsert({line_id:line.dbid,stage_name:stage,actual_qty:Math.max(0,Math.floor(Number(raw)||0))},{onConflict:'line_id,stage_name'});
     if(error)throw Error(line.line_name+' · '+stage+': '+error.message);
    }
   }
  }
  if(status)status.textContent='Đã lưu sản lượng công đoạn cho '+lines.length+' Line ('+currentDay.production_date+' · '+(currentDay.shift==='day'?'Ca ngày':'Ca đêm')+'). Ép tự đồng bộ Assy Press V3 (Cuối chuyền); Assy Press V3 (Đầu chuyền) và Test DMC nhập độc lập; Input và Scan lấy trực tiếp từ ERP OUTPUT; không lưu đè bằng dữ liệu Nhập liệu.';
  renderStageFlow();updateProductionManager();updateProductionRecovery();setTabLocked('stages',true);
 }catch(e){if(status)status.textContent='Lỗi lưu công đoạn: '+e.message;msg('Lỗi lưu công đoạn: '+e.message)}
 finally{if(button)button.disabled=isTabLocked('stages')||isViewerUser}
}
function renderStageFlow(){
 const analyses=lines.map(line=>({line:line.line_name,analysis:analyzeStages(line),source:line}));
 const direct=analyses.flatMap(x=>x.analysis.pairs.map(p=>({line:x.line,...p})));
 const aggregate=analyses.flatMap(x=>x.analysis.aggregatePairs.map(p=>({line:x.line,...p})));
 direct.sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap));
 aggregate.sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap));
 const rows=[...direct,...aggregate];
 $('stageFlowRows').innerHTML=rows.length?rows.map(r=>{
  const isAggregate=!r.adjacent;
  let issue;
  if(isAggregate)issue='Chênh lệch tổng qua '+r.skippedStages.length+' công đoạn chưa có số liệu; không dùng để kết luận vị trí nghẽn.';
  else if(r.status==='accumulation')issue='Nghi ngờ tích lũy WIP giữa hai công đoạn liền kề; cần kiểm tra tồn thực tế và xác nhận ở lần cập nhật tiếp theo.';
  else if(r.status==='downstream_ahead')issue='Đầu ra lớn hơn đầu vào; kiểm tra WIP đầu kỳ, hàng chuyển ca hoặc mốc cập nhật không đồng nhất.';
  else issue='Chênh lệch nằm trong ngưỡng theo dõi.';
  return '<tr><td>'+esc(r.line)+'</td><td>'+esc(r.upstream)+(isAggregate?' <small>(tổng tuyến)</small>':'')+'</td><td>'+esc(r.downstream)+'</td><td>'+fmt(r.input)+'</td><td>'+fmt(r.output)+'</td><td class="'+(r.gap>0?'negative':r.gap<0?'positive':'')+'">'+(r.gap>0?'+':'')+fmt(r.gap)+'</td><td>'+issue+'</td></tr>';
 }).join(''):'<tr><td colspan="7" class="muted">Chưa đủ dữ liệu của hai công đoạn liền kề. Hãy nhập sản lượng từng công đoạn để hệ thống xác định đúng vị trí tích lũy.</td></tr>';
 applyRankedRowStyle('stageFlowRows',rows.map(r=>!r.adjacent?0:r.status==='accumulation'?(r.ratio>=.3?3:r.ratio>=.2?2:1):r.status==='downstream_ahead'?1:0));
 const candidateLines=analyses.filter(x=>x.analysis.candidatePair);
 const aggregateLines=analyses.filter(x=>x.analysis.aggregatePairs.length);
 const missingLines=analyses.filter(x=>x.analysis.count<productionStages.length);
 $('stageFlowKpis').innerHTML=
  '<div class="kpi">Cặp liền kề đủ dữ liệu<b>'+direct.length+'</b><span class="muted">Được phép đánh giá tích lũy tại chỗ</span></div>'+
  '<div class="kpi">Line nghi ngờ tích lũy<b class="negative">'+candidateLines.length+'</b><span class="muted">Đã vượt ngưỡng 50 sản phẩm và 15%</span></div>'+
  '<div class="kpi">Line chỉ có chênh lệch tổng<b>'+aggregateLines.length+'</b><span class="muted">Không gán nhầm thành điểm nghẽn</span></div>'+
  '<div class="kpi">Line thiếu dữ liệu công đoạn<b>'+missingLines.length+'</b><span class="muted">Cần cập nhật đủ công đoạn để kết luận</span></div>';
 const cards=analyses.map(x=>{
  const a=x.analysis;
  if(a.candidatePair)return {line:x.line,priority:3,text:'Tích lũy nghi vấn: '+a.candidatePair.upstream+' → '+a.candidatePair.downstream+' · +'+fmt(a.candidatePair.gap)+' ('+fmt(a.candidatePair.ratio*100)+'%)',details:a};
  const summary=stageAnalysisSummary(x.source);
  return summary.priority>0?{line:x.line,priority:summary.priority,text:summary.text,details:a}:null;
 }).filter(Boolean).sort((a,b)=>b.priority-a.priority).slice(0,8);
 const byLine=new Map(cards.map(x=>[x.line,x]));
 $('stageIssueBanner').innerHTML=cards.length
  ?'<div style="font-weight:700;margin:0 0 8px">KẾT QUẢ PHÂN TÍCH · Chỉ kết luận điểm nghi vấn khi đủ dữ liệu liền kề</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px">'+cards.map(x=>'<button type="button" class="secondary stage-issue-card" data-stage-line="'+esc(x.line)+'" style="text-align:left;white-space:normal;border-left:4px solid '+(x.priority>=3?'#e36b5d':x.priority===2?'#d6a84b':'#64748b')+'"><b>'+esc(x.line)+'</b><br><span>'+esc(x.text)+'</span></button>').join('')+'</div>'
  :'<div class="muted">Chưa có chênh lệch đáng chú ý. Cần tiếp tục cập nhật dữ liệu cùng kỳ.</div>';
 $('stageIssueBanner').querySelectorAll('[data-stage-line]').forEach(btn=>btn.addEventListener('click',()=>{
  const x=byLine.get(btn.dataset.stageLine);if(!x)return;
  const detail=$('stageIssueDetail');detail.classList.remove('hidden');
  const directRows=x.details.pairs.map(p=>'<tr><td>'+esc(p.upstream)+'</td><td>'+esc(p.downstream)+'</td><td>'+fmt(p.input)+'</td><td>'+fmt(p.output)+'</td><td class="'+(p.gap>0?'negative':p.gap<0?'positive':'')+'">'+(p.gap>0?'+':'')+fmt(p.gap)+'</td><td>'+(p.status==='accumulation'?'Nghi ngờ tích lũy WIP':p.status==='downstream_ahead'?'Kiểm tra WIP đầu kỳ/mốc giờ':'Trong ngưỡng')+'</td></tr>').join('');
  const aggregateRows=x.details.aggregatePairs.map(p=>'<tr><td>'+esc(p.upstream)+'</td><td>'+esc(p.downstream)+'</td><td>'+fmt(p.input)+'</td><td>'+fmt(p.output)+'</td><td class="'+(p.gap>0?'negative':p.gap<0?'positive':'')+'">'+(p.gap>0?'+':'')+fmt(p.gap)+'</td><td>Chênh lệch tổng qua '+p.skippedStages.length+' công đoạn trung gian; không kết luận điểm nghẽn.</td></tr>').join('');
  detail.innerHTML='<div class="toolbar" style="justify-content:space-between"><h3>Chi tiết phân tích · '+esc(x.line)+'</h3><button type="button" class="secondary" id="closeStageIssueDetail">Đóng</button></div><p class="muted">Chỉ cặp liền kề mới được dùng để đánh giá tích lũy WIP. Chênh lệch qua các công đoạn bị thiếu dữ liệu chỉ là số tổng hợp.</p><div class="tablewrap"><table style="min-width:760px"><thead><tr><th>Công đoạn trước</th><th>Công đoạn sau</th><th>Đầu vào</th><th>Đầu ra</th><th>Chênh lệch</th><th>Đánh giá</th></tr></thead><tbody>'+directRows+aggregateRows+'</tbody></table></div><p class="muted">Công đoạn chưa có dữ liệu: '+esc(x.details.missingStages.join(', ')||'Không có')+'</p>';
  $('closeStageIssueDetail').addEventListener('click',()=>detail.classList.add('hidden'));
  detail.scrollIntoView({behavior:'smooth',block:'nearest'});
 }));
 $('stageStatus').textContent=erpStageSourceStatus+' Quy tắc: chỉ so sánh công đoạn liền kề; ngưỡng nghi ngờ tích lũy là từ 50 sản phẩm và 15% đầu vào. Chênh lệch dương chưa đủ để khẳng định bottleneck nếu chưa xác nhận WIP thực tế và xu hướng qua nhiều lần cập nhật.';
}
function latestEligibleCheckpointIndex(){
 const now=new Date();
 const selectedDate=currentDay?.production_date||$('prodDate')?.value;
 const selectedShift=currentDay?.shift||$('shift')?.value;
 if(!selectedDate)return 2;
 const today=now.getFullYear()+'-'+String(now.getMonth()+1).padStart(2,'0')+'-'+String(now.getDate()).padStart(2,'0');
 // Với ca đã kết thúc: dùng mốc cuối; ca tương lai: chưa có checkpoint hợp lệ.
 if(selectedDate<today)return 2;
 if(selectedDate>today)return -1;
 const isNight=selectedShift==='night';
 const startHour=isNight?20:8;
 const elapsed=((now.getHours()-startHour+24)%24)+now.getMinutes()/60;
 if(isNight&&now.getHours()>=8&&now.getHours()<20)return 2;
 if(!isNight&&now.getHours()<8)return -1;
 const checkpointHours=isNight?[23,2,4]:[11,14,16];
 let eligible=-1;
 checkpointHours.forEach((hour,index)=>{
  const offset=isNight?(hour>=20?hour-20:hour+4):hour-8;
  if(elapsed>=offset)eligible=index;
 });
 return eligible;
}
function updateProductionManager(){
 const rows=getDisplayProductionLines().map(l=>{
  let chosen=null,cp=latestEligibleCheckpointIndex();
  for(let i=cp;i>=0;i--){const c=l.checkpoints[i];if(Number(c?.machine_press||0)>0){chosen=c;cp=i;break;}}
  const scanValue=erpOutputForLine(l.line_name);
  const targetValue=Number(target(2,l)||0),press=chosen?Number(chosen.machine_press||0):0,scan=Number(scanValue||0);
  const attainment=targetValue>0?scan/targetValue*100:0,gap=press-scan;
  const status=scanValue===null?'Chưa có ERP OUTPUT':scan===0?'Chưa có Scan':attainment<90?'Sản lượng thấp':attainment<100?'Cần theo dõi':'Đạt tiến độ';
  const issueList=(lastIssueRows||[]).filter(x=>x.line_name===l.line_name),openIssues=issueList.filter(x=>x.status!=='resolved');
  const issueCategories=new Map();openIssues.forEach(x=>{const k=x.category||'Khác',v=issueCategories.get(k)||{count:0,qty:0};v.count++;v.qty+=Number(x.affected_qty||0);issueCategories.set(k,v)});
  const topIssue=[...issueCategories.entries()].sort((a,b)=>b[1].qty-a[1].qty||b[1].count-a[1].count)[0];
  const issueSummary=topIssue?topIssue[0]+' ('+topIssue[1].count+')':'—';
  const stageInfo=analyzeStages(l),bottleneck=!!stageInfo.candidate;
  return {line:l.line_name,model:l.model,cp,target:targetValue,press,scan,attainment,gap,status,bottleneck,stageCandidate:stageInfo.candidate,stageCount:stageInfo.count,stageGap:stageInfo.maxGap,openIssues:openIssues.length,issueSummary};
 }).sort((a,b)=>a.attainment-b.attainment||b.gap-a.gap);
 lastPmRows=rows;
 const valid=rows.filter(r=>erpOutputForLine(r.line)!==null),sumTarget=valid.reduce((s,r)=>s+r.target,0),sumScan=valid.reduce((s,r)=>s+r.scan,0),sumPress=valid.reduce((s,r)=>s+r.press,0);
 const low=rows.filter(r=>r.status==='Sản lượng thấp').length,bottle=rows.filter(r=>r.bottleneck).length,stageMissing=rows.filter(r=>(r.stageCount||0)<2).length;
 $('pmKpis').innerHTML=`<div class="kpi">Tổng Scan<b>${fmt(sumScan)}</b><span class="muted">Theo mốc Scan mới nhất của từng Line</span></div><div class="kpi">Hoàn thành Target<b>${fmt(sumTarget?sumScan/sumTarget*100:0)}%</b><span class="muted">Target ${fmt(sumTarget)}</span></div><div class="kpi">Line sản lượng thấp<b class="negative">${low}</b><span class="muted">Dưới 90% Target tại mốc hiện tại</span></div><div class="kpi">Nghi ngờ tích lũy WIP<b class="negative">${bottle}</b><span class="muted">(Công đoạn nghi vấn)</span></div><div class="kpi">Tổng Máy ép<b>${fmt(sumPress)}</b><span class="muted">Theo cùng mốc được chọn</span></div><div class="kpi">Thiếu dữ liệu công đoạn<b>${stageMissing}</b><span class="muted">Cần ít nhất 2 công đoạn/Line</span></div>`;
 $('pmRows').innerHTML=rows.length?rows.map((r,i)=>`<tr><td>${i+1}</td><td>${esc(r.line)}</td><td>${esc(r.model||'—')}</td><td>${fmt(r.target)}</td><td>${fmt(r.press)}</td><td>${fmt(r.scan)}</td><td>${fmt(r.attainment)}%</td><td class="${r.gap>0?'negative':'positive'}">${fmt(r.gap)}</td><td class="${r.stageCandidate?'negative':''}">${r.stageCandidate?esc(r.stageCandidate):'Chưa đủ dữ liệu'}</td><td class="${r.openIssues?'negative':''}">${r.openIssues}</td><td>${esc(r.issueSummary)}</td><td class="${r.bottleneck?'negative':r.status==='Đạt tiến độ'?'positive':''}">${r.bottleneck?`Nghi ngờ tích lũy WIP${r.stageCandidate?' – '+esc(r.stageCandidate):''}`:r.status}</td></tr>`).join(''):'<tr><td colspan="12" class="muted">Không có Line được cấp quyền trong ngày/ca này.</td></tr>';
  applyRankedRowStyle('pmRows',rows.map(r=>Math.max(severityFromPercent(r.attainment),severityFromPositiveGap(r.gap,50),r.bottleneck?2:0)));
 $('pmStatus').textContent='Xếp hạng ưu tiên: nghi ngờ tích lũy WIP giữa hai công đoạn liền kề → dưới 90% Target → chưa có Scan → cần theo dõi → đạt tiến độ. Chỉ hiển thị vị trí nghi vấn khi có đủ số liệu liền kề; cần xác nhận WIP thực tế trước khi kết luận bottleneck.';
}

function updateProductionRecovery(){
 const hours=Math.max(0,Number($('recoveryHours')?.value||0));
 const rows=getDisplayProductionLines().map(l=>{
  const targetEnd=target(2,l),vision=l.stageActuals?.['Test Vision'];
  const hasVision=vision!==null&&vision!==undefined&&vision!=='';
  const actual=hasVision?Number(vision):null;
  const shortfall=hasVision?Math.max(0,targetEnd-actual):null;
  const rate=hours>0&&shortfall!==null?shortfall/hours:null;
  const info=analyzeStages(l);
  const action=shortfall===null?'Nhập sản lượng Test Vision':shortfall===0?'Duy trì nhịp sản xuất':info.candidate?'Ưu tiên xử lý '+info.candidate:'Bố trí bù sản lượng và theo dõi Scan';
  const priority=shortfall===null?2:shortfall>0?0:1;
  return {line:l.line_name,targetEnd,actual,shortfall,rate,action,priority};
 }).sort((a,b)=>(b.shortfall??-1)-(a.shortfall??-1)||(b.rate??-1)-(a.rate??-1));
 lastRecoveryRows=rows;
 $('recoveryRows').innerHTML=rows.length?rows.map((r,i)=>'<tr><td>'+(i+1)+'</td><td>'+esc(r.line)+'</td><td>'+fmt(r.targetEnd)+'</td><td>'+(r.actual===null?'—':fmt(r.actual))+'</td><td class="'+(r.shortfall>0?'negative':'positive')+'">'+(r.shortfall===null?'Chưa có dữ liệu':fmt(r.shortfall))+'</td><td>'+(r.rate===null?'Nhập giờ còn lại':fmt(r.rate)+'/giờ')+'</td><td>'+esc(r.action)+'</td></tr>').join(''):'<tr><td colspan="7" class="muted">Chưa có Line.</td></tr>';
  applyRankedRowStyle('recoveryRows',rows.map(r=>r.shortfall===null?0:r.shortfall>=500?3:r.shortfall>0?2:0));
 const known=rows.filter(r=>r.shortfall!==null),total=known.reduce((n,r)=>n+r.shortfall,0);
 $('recoveryKpis').innerHTML='<div class="kpi">Tổng sản lượng cần bù<b>'+fmt(total)+'</b><span class="muted">So với Target cuối ca</span></div><div class="kpi">Line thiếu sản lượng<b class="negative">'+known.filter(r=>r.shortfall>0).length+'</b><span class="muted">Dựa trên Test Vision</span></div><div class="kpi">Line chưa có Vision<b>'+rows.filter(r=>r.actual===null).length+'</b><span class="muted">Chưa thể lập kế hoạch bù</span></div><div class="kpi">Giờ còn lại được khai báo<b>'+fmt(hours)+'</b><span class="muted">Dùng để tính sản lượng cần/giờ</span></div>';
 $('recoveryStatus').textContent=hours>0?'Tốc độ cần đạt = sản lượng còn thiếu / số giờ còn lại do người dùng nhập.':'Nhập số giờ còn lại để tính tốc độ sản lượng cần đạt mỗi giờ. Target dùng công thức UPH × thời gian sản xuất tại checkpoint cuối; không tự giả định thời gian còn lại.';
}
function exportProductionRecovery(){
 if(!lastRecoveryRows.length){$('recoveryStatus').textContent='Chưa có dữ liệu để xuất.';return}
 const rows=[['Ngày','Ca','Giờ còn lại','Ưu tiên','Line','Target cuối ca','Test Vision','Sản lượng cần bù','Sản lượng cần/giờ','Hành động']];
 lastRecoveryRows.forEach((r,i)=>rows.push([currentDay?.production_date||$('prodDate').value,$('shift').value,$('recoveryHours').value,i+1,r.line,r.targetEnd,r.actual??'',r.shortfall??'',r.rate??'',r.action]));
 const csv='\\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='production-recovery-'+(currentDay?.production_date||$('prodDate').value)+'.csv';a.click();URL.revokeObjectURL(url);
}
function erpOutputForLine(lineName, rows=erpStageSourceRows){
 const key=normalizeProductionLineMatch(lineName);
 const matched=(rows||[]).filter(r=>normalizeProductionLineMatch(r.line_name)===key);
 if(!matched.length)return null;
 return matched.reduce((sum,r)=>sum+Number(r.output_qty||0),0);
}
function getLatestScan(line){
 const actual=erpOutputForLine(line.line_name);
 if(actual===null)return null;
 // Phân tích các tab ngoài Nhập liệu luôn dùng Output ERP; target đối chiếu là target cuối ca.
 return {cp:2,actual};
}
function forecastFromErp(line,actual){
 const rows=erpStageSourceRows.filter(r=>normalizeStageMatch(r.line_name)===normalizeProductionLineMatch(line.line_name));
 if(!rows.length)return actual;
 const totalProductive=productionGoalHours(line);
 const mealHours=Number(line.meal_minutes||0)/60;
 const breakHours=10/60;
 // Ưu tiên thời gian thực tế hiện tại nếu ngày/ca đang được xem còn trong ca.
 const now=new Date();
 const date=currentDay?.production_date;
 const startHour=currentDay?.shift==='night'?20:8;
 const start=new Date((date||now.toISOString().slice(0,10))+'T'+String(startHour).padStart(2,'0')+':00:00');
 const end=new Date(start.getTime()+9*60*60*1000);
 let wallElapsed=0;
 if(now>=start&&now<end) wallElapsed=(now-start)/3600000;
 else if(now>=end) wallElapsed=9;
 else {
  // Ca chưa bắt đầu: không giả định sản lượng tương lai.
  return actual;
 }
 // Trừ thời lượng ăn và giải lao khỏi thời gian đã làm; không dùng index của bản ghi cuối
 // vì Bridge có thể chưa gửi slot đang chạy hoặc slot không có sản lượng.
 const elapsed=Math.max(0,Math.min(totalProductive,wallElapsed-mealHours-breakHours));
 if(elapsed<=0)return actual;
 return Math.round(actual/elapsed*totalProductive);
}
function riskRemainingHours(line){
 const ot=Number(line.ot_hours||0);
 // ERP hour_start/hour_end là kiểu TIME, ví dụ "04:00:00", không phải timestamp.
 // Tính bằng phút trong ngày để tránh Date("05:00:00") không hợp lệ.
 const rows=erpStageSourceRows
  .filter(r=>normalizeStageMatch(r.line_name)===normalizeProductionLineMatch(line.line_name))
  .sort((a,b)=>Number(b.hour_index||0)-Number(a.hour_index||0));
 const latestRow=rows[0];
 const timeToMinutes=value=>{
  const m=String(value||'').match(/^([0-9]{1,2}):([0-9]{2})(?::[0-9]{2})?/);
  return m?Number(m[1])*60+Number(m[2]):null;
 };
 const anchor=timeToMinutes(latestRow?.hour_end);
 if(anchor===null)return 0;
 const shiftEnd=(currentDay?.shift==='night'?5*60:17*60)+ot*60;
 let remaining=Math.max(0,(shiftEnd-anchor)/60);
 // OT từ 2,5 giờ trở lên trừ 30 phút nghỉ như mục tiêu sản xuất.
 if(ot>=2.5)remaining=Math.max(0,remaining-0.5);
 return remaining;
}
function updateRiskPanel(){
 const rows=getDisplayProductionLines().map(l=>{
  const latest=getLatestScan(l),planned=productionGoal(l);
  if(!latest)return {line:l.line_name,actual:0,forecast:0,planned,gap:planned,required:null,status:'Chưa nhập Scan',className:'muted'};
  const projected=forecastFromErp(l,latest.actual),gap=planned-projected,attainment=planned>0?projected/planned*100:0;
  const remain=riskRemainingHours(l);
  const required=remain>0?Math.max(0,(planned-latest.actual)/remain):null;
  const status=projected>=planned?'Dự kiến đạt':attainment>=90?'Cần theo dõi':'Nguy cơ không đạt';
  return {line:l.line_name,actual:latest.actual,forecast:projected,planned,gap,required,status,className:status==='Dự kiến đạt'?'positive':status==='Cần theo dõi'?'':'negative'};
 }).sort((a,b)=>b.gap-a.gap||a.forecast-b.forecast);
 lastRiskRows=rows;
 const danger=rows.filter(r=>r.status==='Nguy cơ không đạt').length,watch=rows.filter(r=>r.status==='Cần theo dõi').length,missing=rows.filter(r=>r.status==='Chưa nhập Scan').length;
 $('riskKpis').innerHTML=`<div class="kpi">Line nguy cơ<b class="negative">${danger}</b><span class="muted">Dự báo dưới 90% Target</span></div><div class="kpi">Line cần theo dõi<b>${watch}</b><span class="muted">Dự báo từ 90% đến dưới 100%</span></div><div class="kpi">Chưa nhập Scan<b>${missing}</b><span class="muted">Chưa đủ dữ liệu dự báo</span></div><div class="kpi">Tổng Line<b>${rows.length}</b><span class="muted">${currentDay?esc(currentDay.production_date)+' · '+(currentDay.shift==='day'?'Ca ngày':'Ca đêm'):'Chưa mở ngày'}</span></div>`;
 $('riskRows').innerHTML=rows.length?rows.map(r=>`<tr><td>${esc(r.line)}</td><td>${fmt(r.actual)}</td><td>${fmt(r.forecast)}</td><td>${fmt(r.planned)}</td><td class="${r.gap>0?'negative':'positive'}">${r.gap>0?'-':'+'}${fmt(Math.abs(r.gap))}</td><td>${r.required===null?'—':fmt(r.required)}</td><td class="${r.className}">${r.status}</td></tr>`).join(''):'<tr><td colspan="7" class="muted">Không có Line trong ngày/ca này.</td></tr>';
  applyRankedRowStyle('riskRows',rows.map(r=>r.status==='Chưa nhập Scan'?0:severityFromPositiveGap(r.gap,100)));
 $('riskStatus').textContent='Dự báo là ước tính theo UPH và thời gian còn lại, không thay thế số liệu Scan thực tế.';
}
function exportRiskCsv(){
 if(!lastRiskRows.length){$('riskStatus').textContent='Không có dữ liệu Stop line để xuất.';return}
 const rows=[['Ngày','Ca','Line','Scan mới nhất','Dự báo cuối ca','Target kế hoạch','Thiếu/dư','UPH cần đạt','Trạng thái']];
 lastRiskRows.forEach(r=>rows.push([currentDay?.production_date||'',currentDay?.shift||'',r.line,r.actual,r.forecast,r.planned,r.gap,r.required===null?'':r.required.toFixed(2),r.status]));
 const csv='\\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='production-risk-'+(currentDay?.production_date||'report')+'.csv';a.click();URL.revokeObjectURL(url);
}
async function buildTargetActualReport(){
 try{
  const from=$('taFrom').value,to=$('taTo').value,shift=$('taShift').value;
  if(!from||!to||from>to)throw new Error('Khoảng ngày không hợp lệ.');
  $('taStatus').textContent='Đang đối chiếu Target và Actual...';
  let q=sb.from('perf_days').select('id,production_date,shift').gte('production_date',from).lte('production_date',to).order('production_date');
  if(shift!=='all')q=q.eq('shift',shift);
  const {data:days,error}=await q;if(error)throw error;
  const ids=(days||[]).map(d=>d.id),totals=new Map();let grandTarget=0,grandActual=0,reportedDays=0,noScanDays=0;
  if(ids.length){
   const {data:ls,error:e}=await sb.from('perf_lines').select('day_id,line_name,perf_checkpoints(checkpoint,target,scan)').in('day_id',ids);
   if(e)throw e;
   const dayById=new Map((days||[]).map(d=>[d.id,d]));
   for(const l of (ls||[])){
    if(!isDisplayProductionLineName(l.line_name))continue;
    const cps=l.perf_checkpoints||[];
    const order=['16h_4h','14h_2h','11h_23h'];
    const chosen=order.map(k=>cps.find(c=>c.checkpoint===k)).find(c=>Number(c?.scan||0)>0)||cps.find(c=>c.checkpoint==='16h_4h');
    if(!chosen)continue;
    const target=Number(chosen.target||0),actual=Number(chosen.scan||0),d=dayById.get(l.day_id);
    const row=totals.get(l.line_name)||{line:l.line_name,days:0,target:0,actual:0,noScan:0};
    row.days++;row.target+=target;row.actual+=actual;if(actual===0)row.noScan++;
    totals.set(l.line_name,row);grandTarget+=target;grandActual+=actual;reportedDays++;if(actual===0)noScanDays++;
   }
  }
  lastTaRows=[...totals.values()].map(r=>({...r,variance:r.actual-r.target,attainment:r.target>0?r.actual/r.target*100:0,status:r.actual===0?'Chưa nhập Scan':r.actual>=r.target?'Đạt Target':'Chưa đạt'})).sort((a,b)=>a.attainment-b.attainment);
  lastTaMeta={from,to,shift};
  const attainment=grandTarget?grandActual/grandTarget*100:0,variance=grandActual-grandTarget;
  $('taKpis').innerHTML=`<div class="kpi">Tổng Target<b>${fmt(grandTarget)}</b><span class="muted">Trong kỳ báo cáo</span></div><div class="kpi">Tổng Actual<b>${fmt(grandActual)}</b><span class="muted">Scan được ghi nhận</span></div><div class="kpi">Mức hoàn thành<b>${fmt(attainment)}%</b><span class="muted">${variance>=0?'Vượt ':'Thiếu '}${fmt(Math.abs(variance))} sản phẩm</span></div><div class="kpi">Line chưa nhập Scan<b>${lastTaRows.filter(r=>r.noScan===r.days).length}</b><span class="muted">${noScanDays} lượt Line/ngày chưa có Scan</span></div>`;
  $('taRows').innerHTML=lastTaRows.length?lastTaRows.map(r=>`<tr><td>${esc(r.line)}</td><td>${r.days}</td><td>${fmt(r.target)}</td><td>${fmt(r.actual)}</td><td class="${r.variance>=0?'positive':'negative'}">${r.variance>=0?'+':''}${fmt(r.variance)}</td><td>${fmt(r.attainment)}%</td><td class="${r.status==='Đạt Target'?'positive':r.status==='Chưa đạt'?'negative':'muted'}">${r.status}</td></tr>`).join(''):'<tr><td colspan="7" class="muted">Không có Line có quyền truy cập trong khoảng ngày đã chọn.</td></tr>';
   applyRankedRowStyle('taRows',lastTaRows.map(r=>r.noScan===r.days?0:severityFromPercent(r.attainment)));
  $('taStatus').textContent='Đã đối chiếu '+reportedDays+' lượt Line/ngày trong '+(days||[]).length+' ngày/ca. Kết quả chỉ bao gồm Line tài khoản được phép xem.';
 }catch(e){$('taStatus').textContent='Lỗi đối chiếu: '+e.message}
}
function exportTargetActualCsv(){
 if(!lastTaMeta){$('taStatus').textContent='Hãy chạy đối chiếu trước khi xuất.';return}
 const rows=[['Từ ngày','Đến ngày','Ca','Line','Số ngày','Target','Actual Scan','Chênh lệch','Đạt (%)','Trạng thái']];
 lastTaRows.forEach(r=>rows.push([lastTaMeta.from,lastTaMeta.to,lastTaMeta.shift,r.line,r.days,r.target,r.actual,r.variance,r.attainment.toFixed(1),r.status]));
 const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='target-actual-'+lastTaMeta.from+'-'+lastTaMeta.to+'.csv';a.click();URL.revokeObjectURL(url);
}
async function buildPeriodReport(){
 try{
  const from=$('reportFrom').value,to=$('reportTo').value,shift=$('reportShift').value;
  if(!from||!to||from>to)throw new Error('Khoảng ngày không hợp lệ.');
  $('reportStatus').textContent='Đang tổng hợp dữ liệu...';
  let q=sb.from('perf_days').select('id,production_date,shift').gte('production_date',from).lte('production_date',to).order('production_date');
  if(shift!=='all')q=q.eq('shift',shift);
  const {data:days,error}=await q;if(error)throw error;
  const ids=(days||[]).map(d=>d.id);let lineTotals=new Map(),activeDays=new Set(),grand=0;
  if(ids.length){
   const {data:ls,error:e}=await sb.from('perf_lines').select('day_id,line_name,perf_checkpoints(checkpoint,scan)').in('day_id',ids);
   if(e)throw e;
   const dayMeta=new Map((days||[]).map(d=>[d.id,d]));
   for(const l of (ls||[])){
    if(!isDisplayProductionLineName(l.line_name))continue;
    const order=['16h_4h','14h_2h','11h_23h'];
    const latest=order.map(k=>l.perf_checkpoints?.find(c=>c.checkpoint===k)).find(c=>Number(c?.scan||0)>0);
    const value=Number(latest?.scan||0);if(!value)continue;
    const key=l.line_name;const row=lineTotals.get(key)||{line:key,days:new Set(),scan:0,dayKeys:new Set()};
    const d=dayMeta.get(l.day_id);row.days.add(d.production_date);row.dayKeys.add(d.production_date+'_'+d.shift);row.scan+=value;lineTotals.set(key,row);activeDays.add(d.production_date);grand+=value;
   }
  }
  lastReportRows=[...lineTotals.values()].map(r=>({line:r.line,days:r.days.size,scan:r.scan,avg:r.days.size?r.scan/r.days.size:0,share:grand?r.scan/grand*100:0})).sort((a,b)=>a.share-b.share||a.avg-b.avg);
  lastReportMeta={from,to,shift,days:activeDays.size,total:grand};
  $('reportKpis').innerHTML=`<div class="kpi">Tổng Scan<b>${fmt(grand)}</b><span class="muted">${from} → ${to}</span></div><div class="kpi">Ngày có sản lượng<b>${activeDays.size}</b><span class="muted">Ngày có ít nhất một Line có Scan</span></div><div class="kpi">Số Line<b>${lastReportRows.length}</b><span class="muted">Trong phạm vi được cấp quyền</span></div><div class="kpi">Trung bình/ngày<b>${fmt(activeDays.size?grand/activeDays.size:0)}</b><span class="muted">Tổng Scan / ngày có dữ liệu</span></div>`;
  $('reportRows').innerHTML=lastReportRows.length?lastReportRows.map(r=>`<tr><td>${esc(r.line)}</td><td>${r.days}</td><td>${fmt(r.scan)}</td><td>${fmt(r.avg)}</td><td>${fmt(r.share)}%</td></tr>`).join(''):'<tr><td colspan="5" class="muted">Không có dữ liệu Scan trong khoảng đã chọn.</td></tr>';
  $('reportStatus').textContent='Đã tổng hợp '+(days||[]).length+' ngày/ca; '+lastReportRows.length+' Line có sản lượng.';
 }catch(e){$('reportStatus').textContent='Lỗi báo cáo: '+e.message}
}
function exportPeriodReport(){
 if(!lastReportMeta){$('reportStatus').textContent='Hãy tạo báo cáo trước khi xuất.';return}
 const rows=[['Từ ngày','Đến ngày','Ca','Line','Số ngày có dữ liệu','Tổng Scan','Trung bình/ngày','Tỷ trọng']];
 lastReportRows.forEach(r=>rows.push([lastReportMeta.from,lastReportMeta.to,lastReportMeta.shift,r.line,r.days,r.scan,r.avg.toFixed(2),r.share.toFixed(2)+'%']));
 const csv='\ufeff'+rows.map(row=>row.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
 const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='production-report-'+lastReportMeta.from+'-'+lastReportMeta.to+'.csv';a.click();URL.revokeObjectURL(url);
}

let editingIssueId=null,lastIssueRows=[];
function localDateTimeValue(d=new Date()){const p=n=>String(n).padStart(2,'0');return d.getFullYear()+'-'+p(d.getMonth()+1)+'-'+p(d.getDate())+'T'+p(d.getHours())+':'+p(d.getMinutes())}
function issueDuration(r){return r.started_at&&r.ended_at?Math.max(0,Math.round((new Date(r.ended_at)-new Date(r.started_at))/60000)):null}
function renderIssueLines(){const s=$('issueLine'),old=s.value;s.innerHTML=getDisplayProductionLines().map(l=>'<option value="'+esc(l.line_name)+'">'+esc(l.line_name)+'</option>').join('');if([...s.options].some(o=>o.value===old))s.value=old}
function renderIssueDashboard(){
 const root=$('issueDashboard');if(!root)return;
 if(!document.getElementById('issueDashboardStyles')){
  const style=document.createElement('style');style.id='issueDashboardStyles';
  style.textContent=`.issue-dashboard{margin:14px 0 18px;color:var(--text,#e5edf7)}.issue-dashboard-loading{padding:22px;text-align:center;color:#94a3b8;background:linear-gradient(135deg,#111827,#172033);border:1px solid #334155;border-radius:16px}.issue-dash-hero{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:14px}.issue-dash-card{position:relative;overflow:hidden;padding:16px 18px;border:1px solid rgba(148,163,184,.22);border-radius:15px;background:linear-gradient(145deg,#182334,#101722);box-shadow:0 8px 24px rgba(0,0,0,.18)}.issue-dash-card:after{content:'';position:absolute;width:90px;height:90px;right:-32px;top:-38px;border-radius:50%;background:rgba(96,165,250,.08)}.issue-dash-card small{display:block;color:#9fb0c5;font-size:12px;margin-bottom:8px}.issue-dash-card strong{font-size:27px;line-height:1.15;color:#f8fafc;font-weight:800}.issue-dash-card em{display:block;font-style:normal;font-size:11px;color:#8293a9;margin-top:7px}.issue-dash-card.warn strong{color:#fbbf24}.issue-dash-card.good strong{color:#34d399}.issue-dash-grid{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);gap:14px}.issue-dash-panel{min-width:0;padding:16px 18px;border:1px solid rgba(148,163,184,.2);border-radius:15px;background:linear-gradient(145deg,#171d27,#11151d)}.issue-dash-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px}.issue-dash-heading b{font-size:14px;color:#e6eef9}.issue-dash-heading span{font-size:11px;color:#8fa1b7}.issue-dash-status{display:flex;align-items:center;gap:18px}.issue-dash-donut{width:112px;height:112px;flex:0 0 112px;border-radius:50%;display:grid;place-items:center;position:relative}.issue-dash-donut:before{content:'';position:absolute;inset:13px;border-radius:50%;background:#151b25}.issue-dash-donut div{position:relative;text-align:center}.issue-dash-donut strong{display:block;font-size:23px;color:#f8fafc}.issue-dash-donut small{font-size:10px;color:#94a3b8}.issue-dash-legend{display:grid;gap:9px;flex:1}.issue-dash-legend div{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px;color:#b9c6d6}.issue-dash-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px}.issue-dash-bars{display:grid;gap:12px}.issue-dash-barrow{display:grid;grid-template-columns:minmax(90px,125px) 1fr 54px;align-items:center;gap:9px;font-size:11px}.issue-dash-barlabel{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#c6d2e1}.issue-dash-track{height:9px;background:#263243;border-radius:20px;overflow:hidden}.issue-dash-fill{height:100%;border-radius:20px;background:linear-gradient(90deg,#3b82f6,#22c55e)}.issue-dash-barvalue{text-align:right;color:#dbeafe;font-weight:700;font-variant-numeric:tabular-nums}.issue-dash-empty{padding:18px;text-align:center;color:#7f91a8;font-size:12px;background:rgba(15,23,42,.4);border-radius:10px}.issue-dash-open{margin-top:14px}.issue-dash-openlist{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.issue-dash-openitem{padding:10px 12px;border-radius:10px;background:rgba(30,41,59,.6);border:1px solid rgba(148,163,184,.13);min-width:0}.issue-dash-openitem b{display:block;color:#e2e8f0;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.issue-dash-openitem span{display:block;color:#93a4ba;font-size:10px;margin-top:5px}.issue-dash-pill{display:inline-block;padding:3px 7px;border-radius:20px;font-size:10px;margin-left:5px;background:rgba(245,158,11,.15);color:#fbbf24}@media(max-width:900px){.issue-dash-hero{grid-template-columns:repeat(2,minmax(0,1fr))}.issue-dash-grid{grid-template-columns:1fr}}@media(max-width:520px){.issue-dash-hero{gap:8px}.issue-dash-card{padding:12px}.issue-dash-card strong{font-size:22px}.issue-dash-status{gap:12px}.issue-dash-donut{width:88px;height:88px;flex-basis:88px}.issue-dash-openlist{grid-template-columns:1fr}.issue-dash-barrow{grid-template-columns:85px 1fr 44px}}`;
  document.head.appendChild(style);
 }
 const rows=lastIssueRows||[],open=rows.filter(x=>x.status!=='resolved'),waiting=rows.filter(x=>x.status==='open'),progress=rows.filter(x=>x.status==='in_progress'),done=rows.filter(x=>x.status==='resolved');
 const qty=rows.reduce((v,x)=>v+Number(x.affected_qty||0),0),mins=rows.reduce((v,x)=>v+(issueDuration(x)||0),0);
 const total=rows.length,openPct=total?waiting.length/total*100:0,progressPct=total?progress.length/total*100:0,donePct=total?done.length/total*100:0;
 const group=(key)=>{const m=new Map();rows.forEach(x=>{const name=x[key]||'Khác',v=m.get(name)||{name,count:0,qty:0,minutes:0};v.count++;v.qty+=Number(x.affected_qty||0);v.minutes+=issueDuration(x)||0;m.set(name,v)});return [...m.values()]};
 const cats=group('category').sort((a,b)=>b.qty-a.qty||b.count-a.count).slice(0,5),lines=group('line_name').sort((a,b)=>b.qty-a.qty||b.count-a.count).slice(0,6);
 const bar=(items,field)=>{const max=Math.max(1,...items.map(x=>x[field]));return items.length?'<div class="issue-dash-bars">'+items.map(x=>'<div class="issue-dash-barrow"><span class="issue-dash-barlabel" title="'+esc(x.name)+'">'+esc(x.name)+'</span><div class="issue-dash-track"><div class="issue-dash-fill" style="width:'+Math.max(2,x[field]/max*100)+'%"></div></div><b class="issue-dash-barvalue">'+fmt(x[field])+'</b></div>').join('')+'</div>':'<div class="issue-dash-empty">Chưa có dữ liệu Stop line</div>'};
 const active=open.slice(0,4);
 root.innerHTML='<div class="issue-dash-hero"><div class="issue-dash-card"><small>Tổng Stop line</small><strong>'+total+'</strong><em>'+esc(currentDay?.production_date||'')+' · '+(currentDay?.shift==='day'?'Ca ngày':'Ca đêm')+'</em></div><div class="issue-dash-card warn"><small>Đang cần xử lý</small><strong>'+open.length+'</strong><em>'+progress.length+' đang xử lý · '+(total?fmt(openPct)+'% tổng số':'0%')+'</em></div><div class="issue-dash-card good"><small>Sản lượng ảnh hưởng</small><strong>'+fmt(qty)+'</strong><em>Tổng sản lượng bị ảnh hưởng</em></div><div class="issue-dash-card"><small>Thời gian dừng</small><strong>'+fmt(mins)+' <span style="font-size:14px">phút</span></strong><em>Tổng thời gian ghi nhận</em></div></div><div class="issue-dash-grid"><div class="issue-dash-panel"><div class="issue-dash-heading"><b>Tình trạng xử lý</b><span>'+total+' bản ghi</span></div><div class="issue-dash-status"><div class="issue-dash-donut" style="background:conic-gradient(#f59e0b 0 '+openPct+'%,#3b82f6 '+openPct+'% '+(openPct+progressPct)+'%,#10b981 '+(openPct+progressPct)+'% 100%)"><div><strong>'+total+'</strong><small>Stop line</small></div></div><div class="issue-dash-legend"><div><span><i class="issue-dash-dot" style="background:#f59e0b"></i>Chưa xử lý</span><b>'+open.filter(x=>x.status==='open').length+'</b></div><div><span><i class="issue-dash-dot" style="background:#3b82f6"></i>Đang xử lý</span><b>'+progress.length+'</b></div><div><span><i class="issue-dash-dot" style="background:#10b981"></i>Đã xử lý</span><b>'+done.length+'</b></div></div></div></div><div class="issue-dash-panel"><div class="issue-dash-heading"><b>Nguyên nhân nổi bật</b><span>Top 5 · theo SL ảnh hưởng</span></div>'+bar(cats,'qty')+'</div><div class="issue-dash-panel"><div class="issue-dash-heading"><b>Stop line theo Line</b><span>Top 6 · SL ảnh hưởng</span></div>'+bar(lines,'qty')+'</div><div class="issue-dash-panel"><div class="issue-dash-heading"><b>Stop line cần chú ý</b><span>'+open.length+' chưa hoàn tất</span></div>'+(active.length?'<div class="issue-dash-openlist">'+active.map(x=>'<div class="issue-dash-openitem"><b>'+esc(x.line_name)+' · '+esc(x.stage_name)+' <i class="issue-dash-pill">'+(x.status==='in_progress'?'Đang xử lý':'Chưa xử lý')+'</i></b><span>'+esc(x.category||'Khác')+' · '+fmt(x.affected_qty)+' sản phẩm · '+(issueDuration(x)??'Đang dừng')+' phút</span></div>').join('')+'</div>':'<div class="issue-dash-empty">Không có Stop line đang chờ xử lý. Rất tốt!</div>')+'</div></div>';
}
async function loadIssues(){if(!currentDay)return;try{renderIssueLines();const {data,error}=await sb.from('perf_issues').select('*').eq('day_id',currentDay.id).order('started_at',{ascending:false});if(error)throw error;lastIssueRows=(data||[]).filter(x=>isDisplayProductionLineName(x.line_name));renderIssueDashboard();renderShiftOverview();
  const paretoMap=new Map();lastIssueRows.forEach(x=>{const k=x.category||'Khác',r=paretoMap.get(k)||{category:k,count:0,qty:0,minutes:0};r.count++;r.qty+=Number(x.affected_qty||0);r.minutes+=issueDuration(x)||0;paretoMap.set(k,r)});
  const pareto=[...paretoMap.values()],useQty=pareto.some(x=>x.qty>0);pareto.sort((a,b)=>(useQty?b.qty-a.qty:b.count-a.count)||b.minutes-a.minutes);
  const totalBasis=pareto.reduce((s,x)=>s+(useQty?x.qty:x.count),0);let cumulative=0;
  $('issueParetoRows').innerHTML=pareto.length?pareto.map(x=>{const basis=useQty?x.qty:x.count,share=totalBasis?basis/totalBasis*100:0;cumulative+=share;return '<tr><td>'+esc(x.category)+'</td><td>'+x.count+'</td><td>'+fmt(x.qty)+'</td><td>'+fmt(x.minutes)+'</td><td>'+fmt(share)+'%</td><td>'+fmt(cumulative)+'%</td></tr>'}).join(''):'<tr><td colspan="6" class="muted">Chưa có dữ liệu Stop line để phân tích.</td></tr>';
  $('issueParetoNote').textContent=useQty?'Pareto theo sản lượng ảnh hưởng.':'Chưa có sản lượng ảnh hưởng; Pareto tạm xếp theo số lần xảy ra.';
  const open=lastIssueRows.filter(x=>x.status!=='resolved').length,done=lastIssueRows.length-open,qty=lastIssueRows.reduce((s,x)=>s+Number(x.affected_qty||0),0),mins=lastIssueRows.reduce((s,x)=>s+(issueDuration(x)||0),0);$('issueKpis').innerHTML='<div class="kpi">Tổng Stop line<b>'+lastIssueRows.length+'</b></div><div class="kpi">Chưa xử lý<b>'+open+'</b></div><div class="kpi">Đã xử lý<b>'+done+'</b></div><div class="kpi">Sản lượng ảnh hưởng<b>'+fmt(qty)+'</b></div><div class="kpi">Thời gian dừng<b>'+fmt(mins)+' phút</b></div>';const labels={open:'Chưa xử lý',in_progress:'Đang xử lý',resolved:'Đã xử lý'};$('issueRows').innerHTML=lastIssueRows.length?lastIssueRows.map(x=>'<tr><td>'+esc(x.line_name)+'</td><td>'+esc(x.stage_name)+'</td><td>'+esc(x.category)+'</td><td style="white-space:normal;min-width:180px;text-align:left">'+esc(x.description)+'</td><td>'+new Date(x.started_at).toLocaleString('vi-VN')+'</td><td>'+(x.ended_at?new Date(x.ended_at).toLocaleString('vi-VN'):'—')+'</td><td>'+(issueDuration(x)??'Đang dừng')+'</td><td>'+fmt(x.affected_qty)+'</td><td>'+esc(x.owner||'—')+'</td><td>'+esc(x.due_date||'—')+'</td><td>'+labels[x.status]+'</td><td><button class="secondary" data-issue-edit="'+x.id+'">Sửa</button> '+(isAdminUser?'<button class="danger" data-issue-delete="'+x.id+'">Xóa</button>':'')+'</td></tr>').join(''):'<tr><td colspan="12" class="muted">Chưa có bản ghi Stop line nào trong ngày/ca này.</td></tr>';$('issueRows').querySelectorAll('[data-issue-edit]').forEach(b=>b.onclick=()=>editIssue(b.dataset.issueEdit));$('issueRows').querySelectorAll('[data-issue-delete]').forEach(b=>b.onclick=()=>deleteIssue(b.dataset.issueDelete));$('issueStatusMsg').textContent='Đã tải '+lastIssueRows.length+' Stop line.';
  updateProductionManager();applyLowestLineWarnings();}catch(e){$('issueStatusMsg').textContent='Lỗi tải nhật ký: '+e.message}}
function editIssue(id){const x=lastIssueRows.find(r=>r.id===id);if(!x)return;setTabLocked('issues',false);editingIssueId=id;$('issueLine').value=x.line_name;$('issueStage').value=x.stage_name;$('issueCategory').value=x.category;$('issueDescription').value=x.description;$('issueStart').value=localDateTimeValue(new Date(x.started_at));$('issueEnd').value=x.ended_at?localDateTimeValue(new Date(x.ended_at)):'';$('issueQty').value=x.affected_qty;$('issueOwner').value=x.owner||'';$('issueDue').value=x.due_date||'';$('issueStatus').value=x.status;$('issueSave').textContent='Cập nhật Stop line';$('issueCancel').classList.remove('hidden')}
function resetIssueForm(){editingIssueId=null;$('issueDescription').value='';$('issueStart').value=localDateTimeValue();$('issueEnd').value='';$('issueQty').value='0';$('issueOwner').value='';$('issueDue').value='';$('issueStatus').value='open';$('issueSave').textContent='Ghi nhận Stop line';$('issueCancel').classList.add('hidden')}
function extractAffectedQuantity(description){const text=String(description||'').replace(/,/g,'');const patterns=[/(?:số lượng|so luong|sl ảnh hưởng|sl anh huong|affected qty|quantity|qty)\s*[:：=\-]?\s*(\d+)\s*(?:ea|pcs|pc|sp|sản phẩm|san pham)?/i,/(\d+)\s*(?:ea|pcs|pc)\b/i];for(const re of patterns){const m=text.match(re);if(m){const value=Number(m[1]);if(Number.isSafeInteger(value)&&value>=0)return value}}return null}
async function saveIssue(){try{if(isShiftFinalized())throw Error('Ca đã chốt. Dữ liệu chỉ được xem, không thể cập nhật.');if(isTabLocked('issues'))throw Error('Dữ liệu đang khóa. Nhấn Sửa dữ liệu trước khi lưu.');if(!currentDay)throw Error('Hãy mở ngày/ca trước.');const description=$('issueDescription').value.trim(),start=$('issueStart').value,end=$('issueEnd').value,parsedQty=extractAffectedQuantity(description),qty=parsedQty!==null?parsedQty:Number($('issueQty').value||0);if(parsedQty!==null)$('issueQty').value=String(parsedQty);if(!description)throw Error('Vui lòng nhập mô tả Stop line.');if(!start)throw Error('Vui lòng chọn thời điểm bắt đầu.');if(end&&new Date(end)<new Date(start))throw Error('Thời điểm kết thúc không được trước lúc bắt đầu.');if(!Number.isInteger(qty)||qty<0)throw Error('Sản lượng ảnh hưởng phải là số nguyên không âm.');const payload={day_id:currentDay.id,line_name:$('issueLine').value,stage_name:$('issueStage').value,category:$('issueCategory').value,description,started_at:new Date(start).toISOString(),ended_at:end?new Date(end).toISOString():null,affected_qty:qty,owner:$('issueOwner').value.trim()||null,due_date:$('issueDue').value||null,status:$('issueStatus').value};const result=editingIssueId?await sb.from('perf_issues').update(payload).eq('id',editingIssueId):await sb.from('perf_issues').insert(payload);if(result.error)throw result.error;$('issueStatusMsg').textContent=editingIssueId?'Đã cập nhật Stop line.':'Đã ghi nhận Stop line.';showSaveToast('Đã lưu hoàn thành nhật ký Stop line.');resetIssueForm();await loadIssues();setTabLocked('issues',true)}catch(e){$('issueStatusMsg').textContent='Không lưu được: '+e.message}}
async function deleteIssue(id){if(!confirm('Bạn chắc chắn muốn xóa bản ghi Stop line này?'))return;const {error}=await sb.from('perf_issues').delete().eq('id',id);$('issueStatusMsg').textContent=error?'Lỗi xóa: '+error.message:'Đã xóa Stop line.';if(!error)await loadIssues()}
function exportIssueCsv(){if(!lastIssueRows.length){$('issueStatusMsg').textContent='Không có dữ liệu Stop line để xuất.';return}const rows=[['Ngày','Ca','Line','Công đoạn','Nguyên nhân','Mô tả','Bắt đầu','Kết thúc','Thời gian dừng (phút)','Sản lượng ảnh hưởng','Người phụ trách','Hạn xử lý','Trạng thái']],labels={open:'Chưa xử lý',in_progress:'Đang xử lý',resolved:'Đã xử lý'};lastIssueRows.forEach(x=>rows.push([currentDay.production_date,currentDay.shift,x.line_name,x.stage_name,x.category,x.description,x.started_at,x.ended_at||'',issueDuration(x)??'',x.affected_qty,x.owner||'',x.due_date||'',labels[x.status]]));const csv='\\ufeff'+rows.map(r=>r.map(v=>'"'+String(v??'').replace(/"/g,'""')+'"').join(',')).join('\\r\\n');const blob=new Blob([csv],{type:'text/csv;charset=utf-8;'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='production-issues-'+currentDay.production_date+'-'+currentDay.shift+'.csv';a.click();URL.revokeObjectURL(url)}


let manpowerData=new Map(),otData=new Map();
let otEditMode=false,otSelectedLines=new Set();
const resourceNum=(id,key)=>Number(document.querySelector('[data-resource="'+id+'"][data-key="'+key+'"]')?.value||0);
const tabLockSelectors={
 input:'#lineRows input:not([data-cp]),#lineRows select',
 manpower:'#manpowerRows input,#manpowerRows select',
 otstandard:'#otRows input,#otRows select,#otBulkEditor input,#otBulkEditor select',
 stages:'#stageRows input:not([readonly]),#stageRows select',
 issues:'#issueLine,#issueStage,#issueCategory,#issueStart,#issueEnd,#issueQty,#issueOwner,#issueDue,#issueStatus,#issueDescription', admin:'#modelManpowerStandardRows input,#modelManpowerStandardRows select'
};
const tabSaveButtons={input:'saveAll',manpower:'manpowerSave',otstandard:'otSave',stages:'saveStageActuals',issues:'issueSave',admin:'modelManpowerStandardSave'};
const tabEditButtons={input:'editInputData',manpower:'editManpowerData',otstandard:'editOTData',stages:'editStageData',issues:'editIssueData',admin:'editModelStandardData'};
function tabLockKey(tab){return 'pp-lock:'+String(currentAuthUserId||'guest')+':'+String(currentDay?.id||'no-day')+':'+tab}
function checkpointLockDeadline(cp){
 if(!currentDay?.production_date)return null;
 const [year,month,day]=String(currentDay.production_date).split('-').map(Number);
 if(!year||!month||!day)return null;
 // Lock 1 hour after the checkpoint: day 12:00/15:00/17:00;
 // night 00:00/03:00/05:00 on the following calendar day.
 const hours=currentDay.shift==='day'?[12,15,17,20]:[24,27,29,32];
 const hour=hours[cp];if(hour===undefined)return null;
 return new Date(year,month-1,day,hour,0,0,0);
}
function isCheckpointLocked(line,cp){
 const deadline=checkpointLockDeadline(cp);
 // A prior save does not lock the value; edits remain possible until the deadline.
 return !!deadline&&Date.now()>=deadline.getTime();
}
function refreshCheckpointEditability(){
 const rows=$('lineRows');if(!rows)return;
 rows.querySelectorAll('input[data-cp][data-f="machine_press"],input[data-cp][data-f="scan"]').forEach(el=>{
  const tr=el.closest('tr'),line=lines.find(x=>x.id===tr?.dataset.id),cp=Number(el.dataset.cp);
  if(!line)return;
  const locked=isCheckpointLocked(line,cp);
  el.disabled=locked;
  if(locked)el.title='Mốc đã khóa: sau thời điểm checkpoint 1 giờ';
  else el.removeAttribute('title');
 });
}
if(!window.__ppCheckpointLockTimer){window.__ppCheckpointLockTimer=setInterval(()=>{refreshCheckpointEditability()},30000)}

function shiftFinalizationInfo(date=currentDay?.production_date,shift=currentDay?.shift){
 if(!date||!shift)return {locked:false,deadline:null,label:''};
 const [y,m,d]=String(date).split('-').map(Number);if(!y||!m||!d)return {locked:false,deadline:null,label:''};
 const deadline=shift==='day'?new Date(y,m-1,d,20,40,0,0):new Date(y,m-1,d+1,8,40,0,0);
 const locked=Date.now()>=deadline.getTime();
 return {locked,deadline,label:shift==='day'?'20:40':'08:40 hôm sau'};
}
function isShiftFinalized(){return shiftFinalizationInfo().locked}
function updateShiftFinalizationUI(){
 const info=shiftFinalizationInfo(),bar=$('shiftFinalStatus');if(!bar)return;
 bar.classList.toggle('is-final',info.locked);
 bar.innerHTML=info.locked
 ?'<span class="shift-final-icon">✓</span><div><b>CA ĐÃ CHỐT · CHỈ ĐỌC</b><small>Dữ liệu ERP Input/Output và dữ liệu sản xuất đã khóa từ '+info.label+'. Bạn vẫn có thể xem, tra cứu và xuất báo cáo.</small></div>'
 :'<span class="shift-final-icon">◷</span><div><b>CA ĐANG MỞ · CHỜ CHỐT ERP</b><small>Hệ thống tiếp tục nhận dữ liệu ERP. Tự động khóa lúc '+info.label+' sau 40 phút trễ đồng bộ cuối ca.</small></div>';
 Object.keys(tabLockSelectors).forEach(tab=>setTabLocked(tab,isTabLocked(tab)));
 refreshCheckpointEditability();
}
if(!window.__ppFinalizationTimer){window.__ppFinalizationTimer=setInterval(updateShiftFinalizationUI,15000)}
function isTabLocked(tab){try{return localStorage.getItem(tabLockKey(tab))==='1'}catch{return false}}
const tabLockRegions={input:[],manpower:['manpowerRows'],otstandard:['otRows','otBulkEditor'],stages:['stageRows'],issues:['issueForm'],admin:['modelManpowerStandardRows']};
function setTabLocked(tab,locked){
 locked=!!locked;
 try{if(locked)localStorage.setItem(tabLockKey(tab),'1');else localStorage.removeItem(tabLockKey(tab))}catch{}
 (tabLockRegions[tab]||[]).forEach(id=>{const region=$(id);if(region){if(locked){region.setAttribute('inert','');region.setAttribute('aria-disabled','true');region.dataset.locked='1'}else{region.removeAttribute('inert');region.removeAttribute('aria-disabled');delete region.dataset.locked}}});
 const selector=tabLockSelectors[tab];
 if(selector)document.querySelectorAll(selector).forEach(el=>{
  if(el.dataset.ppOriginalDisabled===undefined)el.dataset.ppOriginalDisabled=el.disabled?'1':'0';
  if(el.dataset.ppOriginalReadOnly===undefined)el.dataset.ppOriginalReadOnly=('readOnly' in el&&el.readOnly)?'1':'0';
  if(locked){
   el.disabled=true;
   if('readOnly' in el)el.readOnly=true;
   el.setAttribute('aria-disabled','true');
   el.setAttribute('tabindex','-1');
  }else{
   el.disabled=el.dataset.ppOriginalDisabled==='1';
   if('readOnly' in el)el.readOnly=el.dataset.ppOriginalReadOnly==='1';
   el.removeAttribute('aria-disabled');
   el.removeAttribute('tabindex');
  }
 });
 const save=$(tabSaveButtons[tab]);if(save){save.disabled=locked||isViewerUser;save.setAttribute('aria-disabled',String(locked||isViewerUser))}
 const edit=$(tabEditButtons[tab]);if(edit){edit.classList.toggle('hidden',!locked);edit.disabled=isViewerUser}
}
function lockLoadedDataTabs(){
 if(lines.some(line=>line.dbid))setTabLocked('input',true);
 if(manpowerData?.size)setTabLocked('manpower',true);
 if(otData?.size)setTabLocked('otstandard',true);
 if(lines.some(line=>Object.values(line.stageActuals||{}).some(value=>value!==null&&value!==undefined&&value!=='')))setTabLocked('stages',true);
 if(lastIssueRows?.length)setTabLocked('issues',true);
}
function applyAllTabLocks(){Object.keys(tabLockSelectors).forEach(tab=>setTabLocked(tab,isTabLocked(tab)));applyAdminModelStandardLock();installTabLockObserver()}
let tabLockObserver=null;function installTabLockObserver(){if(tabLockObserver)return;const root=document.getElementById('app');if(!root)return;tabLockObserver=new MutationObserver(()=>applyAllTabLocks());root.querySelectorAll('.tab-panel').forEach(panel=>tabLockObserver.observe(panel,{childList:true,subtree:true}))}
function bindTabEditButtons(){
 Object.entries(tabEditButtons).forEach(([tab,id])=>{
  const button=$(id);if(!button||button.dataset.bound==='1')return;
  button.dataset.bound='1';
  button.onclick=()=>{if(isShiftFinalized()){updateShiftFinalizationUI();msg('Ca đã chốt, dữ liệu chỉ được xem.');return;}setTabLocked(tab,false);if(tab==='issues')$('issueDescription')?.focus()};
 });
}
function resourceInput(id,key,value,disabled=false,compactOT=false){return '<input type="number" min="0" step="1" '+(compactOT?'class="ot-compact-number" ':'')+'data-resource="'+id+'" data-key="'+key+'" value="'+Number(value||0)+'" '+(disabled?'disabled':'')+'>'}
function resourceBalance(a,b){const v=Number(a||0)-Number(b||0);return '<span class="'+(v<0?'balance-negative':v>0?'balance-positive':'')+'">'+(v<0?'('+fmt(Math.abs(v))+')':v===0?'-':fmt(v))+'</span>'}
function normalizeModelKey(value){return String(value||'').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi-VN')}
async function loadModelManpowerStandards(date){
 const effectiveDate=date||currentDay?.production_date||today();
 const {data,error}=await sb.from('perf_model_manpower_standards').select('model,model_class,product_type,standard_employee_mp,standard_employee_4g,effective_from').lte('effective_from',effectiveDate).order('effective_from',{ascending:false});
 if(error)throw error;
 modelManpowerStandards=new Map();
 (data||[]).forEach(row=>{const key=normalizeModelKey(row.model);if(key&&!modelManpowerStandards.has(key))modelManpowerStandards.set(key,row)});
 return modelManpowerStandards;
}
async function applyModelEmployeeStandards(){
 const writes=[];
 for(const line of lines.filter(x=>x.dbid)){
  const standard=modelManpowerStandards.get(normalizeModelKey(line.model));
  if(!standard)continue;
  const employeeStandard=Math.max(0,Math.floor(Number(standard.standard_employee_mp)||0));
  const existing=manpowerData.get(line.dbid)||{};
  if(Number(existing.standard_employee??0)!==employeeStandard){
   manpowerData.set(line.dbid,{...existing,standard_employee:employeeStandard});
   if(isAdminUser)writes.push({line_id:line.dbid,standard_employee:employeeStandard,updated_at:new Date().toISOString()});
  }
 }
 for(const payload of writes){const {error}=await sb.from('perf_manpower').upsert(payload,{onConflict:'line_id'});if(error)throw error}
}
async function loadResourcePanels(){
 if(!currentDay||!lines.length){$('manpowerRows').innerHTML='<tr><td colspan="12">Chưa có Line.</td></tr>';$('otRows').innerHTML='<tr><td colspan="17">Chưa có Line.</td></tr>';return}
 await loadModelManpowerStandards(currentDay.production_date);
 const ids=lines.filter(l=>l.dbid).map(l=>l.dbid);
 if(!ids.length){renderResourcePanels();return}
 const [m,o]=await Promise.all([sb.from('perf_manpower').select('*').in('line_id',ids),sb.from('perf_ot_daily').select('*').in('line_id',ids)]);
 if(m.error)throw m.error;if(o.error)throw o.error;
 manpowerData=new Map((m.data||[]).map(x=>[x.line_id,x]));otData=new Map((o.data||[]).map(x=>[x.line_id,x]));
 await applyModelEmployeeStandards();
 renderResourcePanels();
}
function otFieldForHours(hours){
 const n=Number(String(hours??0).replace(',','.'));
 const map=[{h:1,k:'1'},{h:2,k:'2'},{h:2.5,k:'25'},{h:3,k:'3'},{h:3.5,k:'35'}];
 return map.find(x=>Math.abs(x.h-n)<0.001)?.k||null;
}
// OT totals are person-hours: headcount at each OT level × that level's duration.
function calculateOTPersonHours(data,prefix){
 const levels=[['1',1],['2',2],['25',2.5],['3',3],['35',3.5]];
 let total=0;
 for(const [level,hours] of levels){
  const raw=data?.[prefix+level];
  const count=Math.max(0,Number(String(raw??0).replace(',','.'))||0);
  total+=count*hours;
 }
 return Math.round((total+Number.EPSILON)*100)/100;
}
function manpowerActualTotal(lineId){
 const d=manpowerData.get(lineId)||{};
 return ['employee','leader','support'].reduce((sum,k)=>sum+Number(d['actual_'+k]||0),0);
}
function deriveOTRegistrations(){
 const fields=['1','2','25','3','35'];
 for(const line of lines.filter(l=>l.dbid)){
  const d={...(otData.get(line.dbid)||{})};
  if(d.manual_registration)continue;
  fields.forEach(k=>d['actual_'+k]=0);
  const key=otFieldForHours(line.ot_hours);
  if(key)d['actual_'+key]=manpowerActualTotal(line.dbid);
  otData.set(line.dbid,d);
 }
}
async function persistDerivedOTRegistrations(){
 if(isViewerUser)return;
 for(const line of lines.filter(l=>l.dbid)){
  const d=otData.get(line.dbid)||{};
  const values={actual_1:Number(d.actual_1||0),actual_2:Number(d.actual_2||0),actual_25:Number(d.actual_25||0),actual_3:Number(d.actual_3||0),actual_35:Number(d.actual_35||0),manual_registration:Boolean(d.manual_registration),updated_at:new Date().toISOString()};
  const {data,error}=await sb.from('perf_ot_daily').update(values).eq('line_id',line.dbid).select('line_id');
  if(error)throw error;
  if(!data?.length){const {error:insertError}=await sb.from('perf_ot_daily').insert({line_id:line.dbid,...values});if(insertError)throw insertError;}
 }
}
function renderOTHoursSummary(){
 const weights={'1':1,'2':2,'25':2.5,'3':3,'35':3.5};
 const totals=new Map(),actualTotals=new Map();
 lines.filter(l=>l.dbid).forEach(l=>{
  const d=otData.get(l.dbid)||{};
  const standard=calculateOTPersonHours(d,'standard_');
  const actual=calculateOTPersonHours(d,'actual_');
  totals.set(l.dbid,standard);actualTotals.set(l.dbid,actual);
 });
 $('otHoursRows').innerHTML=lines.filter(l=>l.dbid).map(l=>{
  const std=totals.get(l.dbid)||0,act=actualTotals.get(l.dbid)||0;
  return '<tr><td><b>'+esc(l.line_name)+'</b></td><td>'+resourceInput(l.dbid,'standard_hours',std,true)+'</td><td>'+resourceInput(l.dbid,'actual_hours',act,true)+'</td><td>'+resourceBalance(std,act)+'</td></tr>';
 }).join('')||'<tr><td colspan="4">Chưa có dữ liệu.</td></tr>';
 const sumStd=[...totals.values()].reduce((a,v)=>a+v,0),sumAct=[...actualTotals.values()].reduce((a,v)=>a+v,0);
 $('otKpis').innerHTML='<div class="kpi"><div class="kpi-label">Tổng tiêu chuẩn OT</div><div class="kpi-value">'+fmt(sumStd)+' <span>giờ</span></div><div class="kpi-note">Tổng định mức OT được thiết lập</div></div><div class="kpi"><div class="kpi-label">Tổng đăng ký OT thực tế</div><div class="kpi-value">'+fmt(sumAct)+' <span>giờ</span></div><div class="kpi-note">Tổng số giờ OT đã đăng ký</div></div><div class="kpi"><div class="kpi-label">Chênh lệch OT</div><div class="kpi-value '+(sumStd-sumAct<0?'negative':'positive')+'">'+(sumStd-sumAct>0?'+':'')+fmt(sumStd-sumAct)+' <span>giờ</span></div><div class="kpi-note">Tiêu chuẩn − Đăng ký thực tế</div></div>';
}
function renderResourcePanels(){
 deriveOTRegistrations();
 const fields=['employee','leader','support'],otFields=['1','2','25','3','35'];
 const manpowerLines=getResourceProductionLines().filter(l=>l.dbid).slice().sort((a,b)=>{
  const score=line=>{const d=manpowerData.get(line.dbid)||{},mapped=modelManpowerStandards.get(normalizeModelKey(line.model)),std={employee:mapped?Number(mapped.standard_employee_mp||0):Number(d.standard_employee||0),leader:Number(d.standard_leader||0),support:Number(d.standard_support||0)};return ['employee','leader','support'].reduce((v,k)=>v+Math.max(0,std[k]-Number(d['actual_'+k]||0)),0)};
  return score(b)-score(a);
 });
 const mRows=manpowerLines.map(l=>{
  const d=manpowerData.get(l.dbid)||{};
  const mapped=modelManpowerStandards.get(normalizeModelKey(l.model));
  const employeeStandard=mapped?Number(mapped.standard_employee_mp||0):Number(d.standard_employee||0);
  return '<tr><td><b>'+esc(l.line_name)+'</b></td><td>'+esc(l.model||'-')+'</td>'
   +'<td>'+resourceInput(l.dbid,'standard_employee',employeeStandard,true)+'</td>'
   +['leader','support'].map(k=>'<td>'+resourceInput(l.dbid,'standard_'+k,d['standard_'+k],!isAdminUser||isViewerUser)+'</td>').join('')
   +fields.map(k=>'<td>'+resourceInput(l.dbid,'actual_'+k,d['actual_'+k],isViewerUser)+'</td>').join('')
   +fields.map(k=>'<td>'+resourceBalance(k==='employee'?employeeStandard:d['standard_'+k],d['actual_'+k])+'</td>').join('')
   +'<td><textarea class="resource-note" rows="3" maxlength="500" data-resource="'+l.dbid+'" data-key="note" '+(isViewerUser?'disabled':'')+'>'+esc(d.note||'')+'</textarea></td></tr>';
 }).join('');
 $('manpowerRows').innerHTML=mRows||'<tr><td colspan="12">Chưa có Line trong ngày/ca này.</td></tr>';
 applyRankedRowStyle('manpowerRows',manpowerLines.map(l=>{const d=manpowerData.get(l.dbid)||{},mapped=modelManpowerStandards.get(normalizeModelKey(l.model)),std={employee:mapped?Number(mapped.standard_employee_mp||0):Number(d.standard_employee||0),leader:Number(d.standard_leader||0),support:Number(d.standard_support||0)},shortage=['employee','leader','support'].reduce((v,k)=>v+Math.max(0,std[k]-Number(d['actual_'+k]||0)),0);return shortage>=3?3:shortage>0?2:0;}));
 const mTotals=fields.map(k=>({s:manpowerLines.reduce((a,l)=>a+Number(manpowerData.get(l.dbid)?.['standard_'+k]||0),0),a:manpowerLines.reduce((a,l)=>a+Number(manpowerData.get(l.dbid)?.['actual_'+k]||0),0)}));
 $('manpowerKpis').innerHTML=mTotals.map((x,i)=>'<div class="kpi"><div class="kpi-label">'+({employee:'Nhân viên',leader:'Leader',support:'Support'}[fields[i]])+'</div><div class="kpi-value">'+fmt(x.a)+' <span>/ '+fmt(x.s)+'</span></div><div class="kpi-note">Thực tế / Tiêu chuẩn</div><div class="kpi-progress"><i style="width:'+(x.s?Math.min(100,x.a/x.s*100):0)+'%"></i></div></div>').join('');
 const otLines=lines.filter(l=>l.dbid).slice().sort((a,b)=>{
  const score=line=>{const d=otData.get(line.dbid)||{},w={'1':1,'2':2,'25':2.5,'3':3,'35':3.5};return Object.entries(w).reduce((v,[k,h])=>v+(Number(d['actual_'+k]||0)-Number(d['standard_'+k]||0))*h,0)};
  return score(b)-score(a);
 });
 const oRows=otLines.map(l=>{const d=otData.get(l.dbid)||{};return '<tr><td data-mobile-role="line">'+(otEditMode?'<input type="checkbox" class="ot-line-select" data-line="'+l.dbid+'" '+(otSelectedLines.has(l.dbid)?'checked':'')+'> ':'')+'<b>'+esc(l.line_name)+'</b></td>'+otFields.map(k=>{const h=({'1':'1 giờ','2':'2 giờ','25':'2.5 giờ','3':'3 giờ','35':'3.5 giờ'})[k];return '<td data-mobile-label="'+h+' · Tiêu chuẩn">'+resourceInput(l.dbid,'standard_'+k,d['standard_'+k],!isAdminUser||isViewerUser,true)+'</td><td data-mobile-label="'+h+' · Đăng ký">'+resourceInput(l.dbid,'actual_'+k,d['actual_'+k],true,true)+'</td><td data-mobile-label="'+h+' · Balance">'+resourceBalance(d['standard_'+k],d['actual_'+k])+'</td>'}).join('')+'<td data-mobile-role="note" data-mobile-label="Ghi chú"><textarea class="resource-note" rows="3" maxlength="500" data-resource="'+l.dbid+'" data-key="note" '+(isViewerUser?'disabled':'')+'>'+esc(d.note||'')+'</textarea></td></tr>'}).join('');
 $('otRows').innerHTML=oRows||'<tr><td colspan="17">Chưa có Line trong ngày/ca này.</td></tr>';
 applyRankedRowStyle('otRows',otLines.map(l=>{const d=otData.get(l.dbid)||{},w={'1':1,'2':2,'25':2.5,'3':3,'35':3.5},g=Object.entries(w).reduce((v,[k,h])=>v+(Number(d['actual_'+k]||0)-Number(d['standard_'+k]||0))*h,0);return g>0?3:0;}));
 $('otRows').querySelectorAll('input[data-resource][data-key^="standard_"]').forEach(el=>el.addEventListener('input',()=>{const d={...(otData.get(el.dataset.resource)||{})};d[el.dataset.key]=Number(el.value||0);otData.set(el.dataset.resource,d);renderOTHoursSummary()}));
 $('otRows').querySelectorAll('.ot-line-select').forEach(el=>el.addEventListener('change',()=>{if(el.checked)otSelectedLines.add(el.dataset.line);else otSelectedLines.delete(el.dataset.line);updateOTBulkEditor()}));
 renderOTHoursSummary();
 applyAllTabLocks();
}
function updateOTBulkEditor(){const n=otSelectedLines.size;$('otBulkSelected').textContent=n+' Line đã chọn';$('otBulkApply').disabled=!n;}
function toggleOTEditMode(){if(isViewerUser)return;otEditMode=!otEditMode;if(otEditMode)setTabLocked('otstandard',false);otSelectedLines.clear();$('otEditToggle').textContent=otEditMode?'Hủy sửa':'Sửa đăng ký';$('otBulkEditor').classList.toggle('hidden',!otEditMode);renderResourcePanels();updateOTBulkEditor();}
function applyOTBulkValue(){const key=$('otBulkHour').value,count=Number($('otBulkCount').value);if(!Number.isInteger(count)||count<0){$('otStatus').textContent='Số lượng phải là số nguyên không âm.';return;}if(!otSelectedLines.size){$('otStatus').textContent='Hãy tích chọn ít nhất một Line.';return;}for(const id of otSelectedLines){const d={...(otData.get(id)||{}),manual_registration:true};['1','2','25','3','35'].forEach(k=>d['actual_'+k]=Number(d['actual_'+k]||0));d['actual_'+key]=count;otData.set(id,d);}renderResourcePanels();$('otStatus').textContent='Đã áp dụng số lượng cho '+otSelectedLines.size+' Line. Nhấn Lưu thay đổi để ghi dữ liệu.';}
async function saveOTBulkChanges(){try{if(isTabLocked('otstandard'))throw Error('Dữ liệu OT đang khóa. Nhấn Sửa dữ liệu trước khi lưu.');if(!otSelectedLines.size)throw Error('Chưa chọn Line cần lưu.');for(const id of otSelectedLines){const d=otData.get(id)||{};const payload={actual_1:Number(d.actual_1||0),actual_2:Number(d.actual_2||0),actual_25:Number(d.actual_25||0),actual_3:Number(d.actual_3||0),actual_35:Number(d.actual_35||0),manual_registration:true,updated_at:new Date().toISOString()};const {error}=await sb.from('perf_ot_daily').upsert({line_id:id,...payload},{onConflict:'line_id'});if(error)throw error;otData.set(id,{...d,...payload});}showSaveToast('Đã lưu hoàn thành số lượng OT đã chỉnh sửa.');$('otStatus').textContent='Đã lưu thay đổi cho '+otSelectedLines.size+' Line.';otEditMode=false;otSelectedLines.clear();$('otBulkEditor').classList.add('hidden');$('otEditToggle').textContent='Sửa đăng ký';renderResourcePanels();setTabLocked('otstandard',true);}catch(e){$('otStatus').textContent='Lỗi lưu OT: '+e.message;showSaveToast('Không thể lưu thay đổi OT: '+e.message,true)}}
async function saveResourceTable(table,store,keys,statusId){
 try{
  const lockTab=statusId==='manpowerStatus'?'manpower':'otstandard';if(isTabLocked(lockTab))throw Error('Dữ liệu đang khóa. Nhấn Sửa dữ liệu trước khi lưu.');
  if(!currentDay)throw Error('Vui lòng mở ngày/ca trước.');
  const grouped=new Map();document.querySelectorAll((statusId==='manpowerStatus'?'[data-tab="manpower"]':'[data-tab="otstandard"]')+' [data-resource][data-key]').forEach(el=>{if(!grouped.has(el.dataset.resource))grouped.set(el.dataset.resource,{});grouped.get(el.dataset.resource)[el.dataset.key]=el.dataset.key==='note'?el.value:Number(el.value||0)});
  for(const [lineId,values] of grouped){if(!isAdminUser)delete values.standard_employee;if(statusId==='otStatus')delete values.standard_hours;const payload={line_id:lineId,...values,updated_at:new Date().toISOString()};const {error}=await sb.from(table).upsert(payload,{onConflict:'line_id'});if(error)throw error;store.set(lineId,{...(store.get(lineId)||{}),...values})}
  if(statusId==='manpowerStatus'){
   deriveOTRegistrations();
   for(const line of lines.filter(l=>l.dbid)){
    const d=otData.get(line.dbid)||{};
    const payload={actual_1:d.actual_1||0,actual_2:d.actual_2||0,actual_25:d.actual_25||0,actual_3:d.actual_3||0,actual_35:d.actual_35||0,updated_at:new Date().toISOString()};
    const {data,error}=await sb.from('perf_ot_daily').update(payload).eq('line_id',line.dbid).select('line_id');
    if(error)throw error;
    if(!data?.length){const {error:insertError}=await sb.from('perf_ot_daily').insert({line_id:line.dbid,...payload});if(insertError)throw insertError;}
   }
   $('manpowerStatus').textContent='Đã lưu nhân lực và tự động cập nhật số đăng ký OT theo giờ OT.';showSaveToast('Đã lưu hoàn thành dữ liệu nhân lực và đăng ký OT.');
  }else {$('otStatus').textContent='Đã lưu dữ liệu tiêu chuẩn OT.';showSaveToast('Đã lưu hoàn thành tiêu chuẩn OT.');}
  renderResourcePanels();setTabLocked(statusId==='manpowerStatus'?'manpower':'otstandard',true);
 }catch(e){$(statusId).textContent='Lỗi lưu: '+e.message}
}

async function clearProductionInputs(){
 try{
  if(!currentDay)throw Error('Vui lòng mở ngày/ca trước khi xóa.');
  if(isViewerUser)throw Error('Tài khoản Viewer không có quyền xóa dữ liệu.');
  const ok=confirm('XÓA DỮ LIỆU MÁY ÉP VÀ SCAN?\\n\\nToàn bộ số Máy ép và Scan của tất cả Line tại ngày/ca đang chọn sẽ được đưa về 0 ở cả 3 mốc thời gian. Target, UPH, Model, OT và lịch sử ngày khác không bị thay đổi. Bạn có chắc chắn?');
  if(!ok)return;
  const ids=lines.filter(l=>l.dbid).map(l=>l.dbid);
  for(const id of ids){
   const {error}=await sb.from('perf_checkpoints').update({machine_press:0,scan:0,updated_at:new Date().toISOString()}).eq('line_id',id);
   if(error)throw error;
  }
  lines.forEach(l=>l.checkpoints.forEach(c=>{c.machine_press=0;c.scan=0}));
  render();
  msg('Đã xóa dữ liệu Máy ép và Scan của ngày/ca đang chọn.');
  showSaveToast('Đã xóa dữ liệu Máy ép và Scan.');
  await loadDay();
 }catch(e){msg('Lỗi xóa dữ liệu: '+e.message);showSaveToast('Không thể xóa: '+e.message,true)}
}
$('otEditToggle').onclick=toggleOTEditMode;$('otBulkApply').onclick=applyOTBulkValue;$('otBulkSave').onclick=saveOTBulkChanges;$('manpowerSave').onclick=()=>saveResourceTable('perf_manpower',manpowerData,[], 'manpowerStatus');$('otSave').onclick=()=>saveResourceTable('perf_ot_daily',otData,[],'otStatus');$('modelManpowerStandardReload').onclick=loadModelManpowerStandardAdmin;$('modelManpowerStandardDate').onchange=loadModelManpowerStandardAdmin;$('modelManpowerStandardAdd').onclick=()=>appendModelManpowerStandardRow();$('modelManpowerStandardSave').onclick=saveModelManpowerStandards;
$('issueSave').onclick=saveIssue;$('issueCancel').onclick=()=>{resetIssueForm();$('issueStatusMsg').textContent='Đã hủy chỉnh sửa.'};$('issueCsv').onclick=exportIssueCsv;$('issueStart').value=localDateTimeValue();
$('recoveryHours').onchange=updateProductionRecovery;$('recoveryCsv').onclick=exportProductionRecovery;$('accessUser').onchange=loadAccessRows;$('grantAccess').onclick=grantLineAccess;$('zaloScheduleSave').onclick=saveZaloSchedule;$('zaloScheduleReload').onclick=loadZaloSchedules;$('zaloInboxReload').onclick=loadZaloInbox;$('reloadAccounts').onclick=loadAccountAdmin;$('usageReload').onclick=loadUsage;$('auditReload').onclick=loadAuditLogs;$('createAccountInvite').onclick=createAccountInvite;$('openExcelImport').onclick=()=>{$('excelImportBox').classList.toggle('hidden')};$('previewLineExcel').onclick=previewLineExcel;$('commitLineExcel').onclick=commitLineExcel;
$('login').onclick=async()=>{try{$('login').disabled=true;$('loginMsg').textContent='Đang đăng nhập...';const {data,error}=await sb.functions.invoke('username-login',{body:{username:$('username').value.trim().toLowerCase(),password:$('password').value}});if(error){let detail='';try{const response=error.context;if(response?.clone){const raw=await response.clone().text();try{const parsed=JSON.parse(raw);detail=parsed.error||parsed.message||raw}catch{detail=raw}}}catch{}throw new Error((detail||error.message||'Không gọi được dịch vụ đăng nhập').slice(0,500))}if(data?.error)throw Error(data.error);if(!data?.session?.access_token||!data?.session?.refresh_token)throw Error('Không nhận được phiên đăng nhập.');const {error:sessionError}=await sb.auth.setSession(data.session);if(sessionError)throw sessionError;try{localStorage.removeItem('production-active-tab');localStorage.removeItem('production-active-group')}catch(e){}activateTab('overview');$('loginMsg').textContent='Đăng nhập thành công';await boot()}catch(e){$('loginMsg').textContent='Đăng nhập thất bại: '+e.message}finally{$('login').disabled=false}};$('logout').onclick=async()=>{try{localStorage.removeItem('production-active-tab');localStorage.removeItem('production-active-group')}catch(e){}await sb.auth.signOut();location.reload()};$('loadDay').onclick=loadDay;$('saveAll').onclick=saveAll;$('saveStageActuals').onclick=saveStageActuals;$('clearProductionData').onclick=clearProductionInputs;$('copyPrev').onclick=copyPrevious;$('addLine').onclick=()=>{lines.push(makeLine());render()};$('compareBtn').onclick=compare;initCompareTimeOptions();$('compareShift').onchange=initCompareTimeOptions;$('riskCsv').onclick=exportRiskCsv;$('taBtn').onclick=buildTargetActualReport;$('taCsv').onclick=exportTargetActualCsv;$('reportBtn').onclick=buildPeriodReport;$('reportCsv').onclick=exportPeriodReport;$('historyLoad').onclick=loadHistory;$('exportCsv').onclick=exportCurrentCsv;$('auditTo').value=today();let auditStart=new Date();auditStart.setDate(auditStart.getDate()-30);$('auditFrom').value=auditStart.toLocaleDateString('en-CA');$('prodDate').value=today();$('historyTo').value=today();$('reportTo').value=today();$('taTo').value=today();let taStart=new Date();taStart.setDate(taStart.getDate()-6);$('taFrom').value=taStart.toLocaleDateString('en-CA');let reportStart=new Date();reportStart.setDate(reportStart.getDate()-6);$('reportFrom').value=reportStart.toLocaleDateString('en-CA');let histStart=new Date();histStart.setDate(histStart.getDate()-30);$('historyFrom').value=histStart.toLocaleDateString('en-CA');$('compare1').value=today();let prev=new Date();prev.setDate(prev.getDate()-1);$('compare2').value=prev.toLocaleDateString('en-CA');$('shift').onchange=loadDay;

/* ERP OUTPUT: read-only view of independently synchronized ERP records */
const ERP_HOURS={
 day:[['08:00','09:00'],['09:00','10:00'],['10:00','11:00'],['11:00','12:00'],['12:00','13:00'],['13:00','14:00'],['14:00','15:00'],['15:00','16:00'],['16:00','17:00'],['17:00','18:00'],['18:00','19:00'],['19:00','20:00']],
 night:[['20:00','21:00'],['21:00','22:00'],['22:00','23:00'],['23:00','00:00'],['00:00','01:00'],['01:00','02:00'],['02:00','03:00'],['03:00','04:00'],['04:00','05:00'],['05:00','06:00'],['06:00','07:00'],['07:00','08:00']]
};
function initErpOutputControls(){
 const defaults=getProductionShiftNow();
 const date=$('erpOutputDate'),shift=$('erpOutputShift');
 if(!date||!shift)return;
 if(!date.value)date.value=defaults.date;
 if(!shift.dataset.bound){
  shift.value=defaults.shift;
  date.dataset.bound='1';shift.dataset.bound='1';
  $('erpOutputLoad').onclick=loadErpOutput;
  date.onchange=()=>{};
  shift.onchange=()=>{};
 }
}
async function loadErpOutput(){
 const date=$('erpOutputDate')?.value,shift=$('erpOutputShift')?.value;
 const status=$('erpOutputStatus');
 if(!date||!['day','night'].includes(shift)){if(status)status.textContent='Chọn ngày sản xuất và ca hợp lệ.';return}
 if(status)status.textContent='Đang tải dữ liệu ERP đã đồng bộ...';
 $('erpOutputKpis').innerHTML='';
 $('erpOutputHourlyRows').innerHTML='<tr><td colspan="6" class="muted">Đang tải...</td></tr>';
 $('erpOutputLineRows').innerHTML='<tr><td colspan="5" class="muted">Đang tải...</td></tr>';
 try{
  const {data,error}=await sb.from('perf_erp_hourly_output')
   .select('production_date,shift,team,line_name,model,hour_index,hour_start,hour_end,input_qty,output_qty,synced_at')
   .eq('production_date',date).eq('shift',shift)
   .order('hour_index',{ascending:true}).order('line_name',{ascending:true});
  if(error)throw error;
  const rows=data||[];
  // Model hiển thị lấy từ tab Nhập liệu (perf_lines) theo đúng ngày/ca,
  // không dùng mã Model nội bộ do ERP trả về.
  window.erpOutputModelByLine={};
  window.erpOutputLineNameByKey={};
  const {data:dayRow,error:dayError}=await sb.from('perf_days')
   .select('id').eq('production_date',date).eq('shift',shift).maybeSingle();
  if(dayError)throw dayError;
  if(dayRow?.id){
   const {data:inputLines,error:lineError}=await sb.from('perf_lines')
    .select('line_name,model').eq('day_id',dayRow.id);
   if(lineError)throw lineError;
   (inputLines||[]).forEach(x=>{
    const key=normalizeProductionLineMatch(x.line_name);
    if(key)window.erpOutputModelByLine[key]=String(x.model||'').trim();
   });
  }
  const teams=[...new Set(rows.map(x=>x.team).filter(Boolean))].sort();
  const teamSelect=$('erpOutputTeam'),selected=teamSelect.value;
  teamSelect.innerHTML='<option value="">Tất cả Team</option>'+teams.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('');
  if(teams.includes(selected))teamSelect.value=selected;
  if(!teamSelect.dataset.bound){teamSelect.dataset.bound='1';teamSelect.onchange=renderErpOutputRows}
  window.erpOutputRows=rows;
  renderErpOutputRows();
  const latest=rows.reduce((v,r)=>Math.max(v,r.synced_at?new Date(r.synced_at).getTime():0),0);
  $('erpOutputSyncAt').textContent=latest?new Date(latest).toLocaleString('vi-VN'):'Chưa có dữ liệu đồng bộ';
  status.textContent=rows.length?'Đã tải '+rows.length+' bản ghi ERP.':'Chưa có dữ liệu ERP được đồng bộ cho ngày/ca này.';
 }catch(e){
  status.textContent='Không tải được dữ liệu ERP: '+(e.message||e);
  $('erpOutputHourlyRows').innerHTML='<tr><td colspan="6" class="muted">Không thể tải dữ liệu.</td></tr>';
  $('erpOutputLineRows').innerHTML='<tr><td colspan="5" class="muted">Không thể tải dữ liệu.</td></tr>';
 }
}
function renderErpOutputRows(){
 const all=window.erpOutputRows||[],team=$('erpOutputTeam')?.value||'';
 const rows=(team?all.filter(x=>x.team===team):all).filter(x=>isDisplayProductionLineName(x.line_name));
 const sum=k=>rows.reduce((s,r)=>s+Number(r[k]||0),0);
 const lineMap=new Map();
 rows.forEach(r=>{
  const key=r.line_name;
  if(!lineMap.has(key)){
   const inputModel=window.erpOutputModelByLine?.[normalizeStageMatch(key)]||'';
   lineMap.set(key,{line:key,model:inputModel,input:0,output:0,hours:Array(12).fill(0)});
  }
  const item=lineMap.get(key);item.input+=Number(r.input_qty||0);item.output+=Number(r.output_qty||0);
  if(Number.isInteger(Number(r.hour_index))&&Number(r.hour_index)>=0&&Number(r.hour_index)<12)item.hours[Number(r.hour_index)]+=Number(r.output_qty||0);
  // Không fallback sang mã Model ERP: chỉ hiển thị Model từ tab Nhập liệu.
 });
 const linesOut=[...lineMap.values()].sort((a,b)=>compareProductionLines({line_name:a.line},{line_name:b.line}));
 const hourTotals=Array(12).fill(0);rows.forEach(r=>{const i=Number(r.hour_index);if(i>=0&&i<12)hourTotals[i]+=Number(r.output_qty||0)});
 let cumulative=0;
 $('erpOutputKpis').innerHTML=[
  ['Tổng Output ERP',fmt(sum('output_qty')),'Theo dữ liệu đã đồng bộ'],
  ['Tổng Input ERP',fmt(sum('input_qty')),'Theo dữ liệu đã đồng bộ'],
  ['Số Line có dữ liệu',fmt(linesOut.length),'Trong phạm vi lọc'],
  ['Số bản ghi',fmt(rows.length),'Line × khung giờ']
 ].map(x=>'<div class="kpi"><div class="kpi-label">'+x[0]+'</div><div class="kpi-value">'+x[1]+'</div><div class="kpi-note">'+x[2]+'</div></div>').join('');
 const hours=ERP_HOURS[$('erpOutputShift').value];
 $('erpOutputHourlyRows').innerHTML=hours.map((slot,i)=>{
  cumulative+=hourTotals[i];
  return '<tr><td>'+slot[0]+'–'+slot[1]+'</td><td>'+fmt(hourTotals[i])+'</td><td>'+fmt(cumulative)+'</td><td>'+fmt(rows.filter(r=>Number(r.hour_index)===i).reduce((s,r)=>s+Number(r.input_qty||0),0))+'</td><td>'+fmt(rows.filter(r=>Number(r.hour_index)===i).length)+'</td><td>'+(rows.some(r=>Number(r.hour_index)===i)?'Có dữ liệu':'—')+'</td></tr>';
 }).join('');
 $('erpOutputLineRows').innerHTML=linesOut.length?linesOut.map(x=>'<tr><td>'+esc(x.line)+'</td><td>'+esc(x.model||'—')+'</td><td>'+fmt(x.input)+'</td><td>'+fmt(x.output)+'</td><td>'+fmt(x.output?x.output/x.hours.filter(v=>v>0).length:0)+'</td></tr>').join(''):'<tr><td colspan="5" class="muted">Chưa có dữ liệu Output theo Line.</td></tr>';
}

async function boot(){let {data:{user}}=await sb.auth.getUser();if(!user)return;currentAuthUserId=user.id;const {data:profile,error}=await sb.from('profiles').select('role,approved,username').eq('id',user.id).maybeSingle();if(error||!profile||!profile.approved){$('loginMsg').textContent='Tài khoản chưa được duyệt hoặc chưa có hồ sơ truy cập. Vui lòng liên hệ Admin.';return}$('loginPanel').classList.add('hidden');$('app').classList.remove('hidden');$('logout').classList.remove('hidden');$('userLabel').textContent=(profile.username||'Đã đăng nhập')+' · '+(profile.role==='admin'?'Admin':profile.role==='editor'?'Editor':profile.role==='viewer'?'Viewer':'User');isAdminUser=profile.role==='admin';isEditorUser=profile.role==='editor';isViewerUser=profile.role==='viewer';$('changePasswordOpen').classList.remove('hidden');$('changePasswordOpen').onclick=()=> $('changePasswordPanel').classList.toggle('hidden');$('changePasswordCancel').onclick=()=> $('changePasswordPanel').classList.add('hidden');$('changePasswordSave').onclick=changeOwnPassword;if(isAdminUser){$('accessPanel').classList.remove('hidden');$('adminTabButton').classList.remove('hidden');$('addLine').classList.remove('hidden');$('openExcelImport').classList.remove('hidden');try{await loadAccessPanel()}catch(e){console.error('Access panel load failed:',e);const accessStatus=$('accessStatus');if(accessStatus)accessStatus.textContent='Không tải được phân quyền: '+(e?.message||e)}try{await loadZaloSchedules();await loadZaloInbox()}catch(e){console.error('Zalo admin init failed:',e);const zs=$('zaloScheduleStatus');if(zs)zs.textContent='Không khởi tạo được lịch gửi: '+(e?.message||e)}$('modelManpowerStandardDate').value=today();try{await loadModelManpowerStandardAdmin()}catch(e){console.error('Model manpower standards load failed:',e)}try{await loadUsage()}catch(e){console.error('Usage load failed:',e)}}else{$('addLine').classList.add('hidden');$('copyPrev').classList.add('hidden');$('openExcelImport').classList.add('hidden')}if(isViewerUser){
 document.body.classList.add('viewer-mode');
 ['manpowerSave','otSave','saveAll','addLine','copyPrev','openExcelImport','accessPanel','adminTabButton'].forEach(id=>$(id)?.classList.add('hidden'));
 document.querySelectorAll('#app input,#app select,#app textarea,#app [contenteditable=true]').forEach(el=>{el.disabled=true;if('readOnly' in el)el.readOnly=true;el.setAttribute('aria-disabled','true')});
 // Viewer may use date/shift filters and report controls, but cannot edit production records.
 const viewerFilters=['prodDate','shift','recoveryHours','historyFrom','historyTo','compare1','compare2','compareShift','taFrom','taTo','taShift','reportFrom','reportTo','reportShift','erpOutputDate','erpOutputShift','erpOutputTeam'];
 viewerFilters.forEach(id=>{const el=$(id);if(el){el.disabled=false;if('readOnly' in el)el.readOnly=false;el.removeAttribute('aria-disabled')}});
 ['issueSave','issueCancel','saveAll','clearProductionData','addLine','copyPrev','openExcelImport','commitLineExcel','deleteDay','deleteLine','saveAccount','createAccountInvite','manpowerSave','otSave','editModelStandardData','modelManpowerStandardSave','modelManpowerStandardAdd','modelManpowerStandardReload','saveStageActuals','editStageData','editIssueData','otEditToggle','otBulkApply','otBulkSave'].forEach(id=>$(id)?.classList.add('hidden'));
 if(!document.getElementById('viewerReadOnlyStyles')){
  const st=document.createElement('style');st.id='viewerReadOnlyStyles';
  st.textContent='body.viewer-mode #app .tab-panel button{display:none!important}body.viewer-mode #app .tab-panel button#historyLoad,body.viewer-mode #app .tab-panel button#compareBtn,body.viewer-mode #app .tab-panel button#riskCsv,body.viewer-mode #app .tab-panel button#recoveryCsv,body.viewer-mode #app .tab-panel button#issueCsv,body.viewer-mode #app .tab-panel button#exportCsv,body.viewer-mode #app .tab-panel button#taBtn,body.viewer-mode #app .tab-panel button#taCsv,body.viewer-mode #app .tab-panel button#reportBtn,body.viewer-mode #app .tab-panel button#reportCsv,body.viewer-mode #app .tab-panel button#erpOutputLoad,body.viewer-mode #app .tab-panel button#machinePressReport,body.viewer-mode #app .tab-panel button#openMachinePressReport,body.viewer-mode #app .tab-panel .tab-export-actions button{display:inline-flex!important}body.viewer-mode #accessPanel,body.viewer-mode #adminTabButton{display:none!important}';
  document.head.appendChild(st);
 }
}applyOperationalShiftDefaults();await loadDay();initErpOutputControls();await loadErpOutput()}
initModuleTabs();bindTabEditButtons();$('editModelStandardData').onclick=()=>{setTabLocked('admin',false);applyAdminModelStandardLock()};installLowestLineWarnings();sb.auth.onAuthStateChange((_e,session)=>{if(session)boot()});boot();

/* Shared Excel export and direct-print tools for every production tab */
(function installTabExportPrint(){
 const tabLabels={
  overview:'Tong quan ca',input:'Nhap lieu',manpower:'Nhan luc',otstandard:'Tieu chuan OT',stages:'Cong doan',
  recovery:'Bu san luong',issues:'Nhat ky su co',history:'Lich su',compare:'So sanh ngay',
  manager:'Dieu hanh',risk:'Canh bao',targetactual:'Target vs Actual',reports:'Bao cao',admin:'Quan tri'
 };
 const style=document.createElement('style');
 style.id='tabExportPrintStyles';
 style.textContent=`
  .tab-export-actions{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;padding:10px 20px;background:#fff;border-bottom:1px solid #edf1f6}
  .tab-export-actions button{display:inline-flex;align-items:center;gap:7px;padding:9px 13px;font-size:12px}
  .tab-export-actions .excel-action{background:#167447}
  .tab-export-actions .print-action{background:#e8f1fb;color:#174b7b}
  .pp-print-value{display:none}
  @media(max-width:650px){.tab-export-actions{padding:10px 12px}.tab-export-actions button{flex:1;justify-content:center}}
  @media print{
   @page{size:A4 landscape;margin:10mm}
   body.pp-printing{background:#fff!important}
   body.pp-printing #app .tab-panel{display:none!important;visibility:hidden!important}
   body.pp-printing #app .tab-panel.is-active{display:block!important;visibility:visible!important;position:static!important;width:100%!important;max-width:none!important;border:0!important;box-shadow:none!important;overflow:visible!important}
   body.pp-printing .top,body.pp-printing #moduleTabs,body.pp-printing .tab-export-actions,
   body.pp-printing button,body.pp-printing input,body.pp-printing select,body.pp-printing textarea,
   body.pp-printing .status,body.pp-printing #saveToast{display:none!important}
   body.pp-printing #app .tab-panel.is-active .tablewrap{overflow:visible!important;margin:8px 0!important;border:0!important}
   body.pp-printing #app .tab-panel.is-active table{width:100%!important;min-width:0!important;font-size:8pt!important;border-collapse:collapse!important}
   body.pp-printing #app .tab-panel.is-active th,body.pp-printing #app .tab-panel.is-active td{white-space:normal!important;padding:4px!important;border:1px solid #cbd5e1!important;color:#111!important}
   body.pp-printing #app .tab-panel.is-active th{position:static!important;background:#eaf0f6!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}
   body.pp-printing #app .tab-panel.is-active .pp-print-value{display:inline!important;white-space:pre-wrap!important;overflow-wrap:anywhere!important;color:#111!important;font:inherit!important}
   body.pp-printing #app .tab-panel.is-active .pp-print-multiline{display:block!important;min-height:1em}
   body.pp-printing #app .tab-panel.is-active .kpis{break-inside:avoid}
   body.pp-printing #app .tab-panel.is-active tr{break-inside:avoid}
  }`;
 document.head.appendChild(style);
 function safeSheetName(name,index){
  return (name+' '+index).slice(0,31).replace(/[\\/?*\\[\\]:]/g,'-');
 }
 function tableForExport(source){
  const clone=source.cloneNode(true);
  clone.querySelectorAll('input,textarea').forEach(el=>{el.replaceWith(document.createTextNode(el.value??''))});
  clone.querySelectorAll('select').forEach(el=>{el.replaceWith(document.createTextNode(el.selectedOptions?.[0]?.textContent||''))});
  clone.querySelectorAll('button').forEach(el=>el.remove());
  clone.querySelectorAll('[contenteditable="true"]').forEach(el=>el.replaceWith(document.createTextNode(el.textContent||'')));
  return clone;
 }
 function exportActiveTab(panel){
  if(typeof XLSX==='undefined'){alert('Không tải được thư viện Excel. Vui lòng tải lại trang và thử lại.');return}
  const tables=[...panel.querySelectorAll('table')].filter(t=>t.querySelector('tr'));
  const wb=XLSX.utils.book_new();
  if(!tables.length){
   const ws=XLSX.utils.aoa_to_sheet([[panel.querySelector('h2')?.innerText||tabLabels[panel.dataset.tab]||'Bao cao'],['Không có bảng dữ liệu tại thời điểm xuất.']]);
   XLSX.utils.book_append_sheet(wb,ws,'Tong hop');
  }else{
   tables.forEach((table,index)=>{
    const clone=tableForExport(table);
    const ws=XLSX.utils.table_to_sheet(clone,{raw:true});
    const range=XLSX.utils.decode_range(ws['!ref']||'A1:A1');
    ws['!cols']=Array.from({length:range.e.c+1},(_,c)=>({wch:Math.min(34,Math.max(12,...Array.from({length:range.e.r+1},(_,r)=>String(ws[XLSX.utils.encode_cell({r,c})]?.v??'').length+2)))}));
    XLSX.utils.book_append_sheet(wb,ws,safeSheetName(tabLabels[panel.dataset.tab]||'Du lieu',index+1));
   });
  }
  const date=new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Ho_Chi_Minh'});
  XLSX.writeFile(wb,'ILSUNG-Tech-'+(tabLabels[panel.dataset.tab]||'Bao-cao')+'-'+date+'.xlsx');
 }
 document.querySelectorAll('#app .tab-panel').forEach(panel=>{
  if(panel.querySelector('.tab-export-actions'))return;
  const actions=document.createElement('div');
  actions.className='tab-export-actions';
  actions.innerHTML='<button type="button" class="excel-action" data-export-tab>⇩ Tải Excel</button><button type="button" class="print-action" data-print-tab>▣ In trực tiếp</button>';
  panel.insertBefore(actions,panel.firstChild);
  actions.querySelector('[data-export-tab]').addEventListener('click',()=>exportActiveTab(panel));
  actions.querySelector('[data-print-tab]').addEventListener('click',()=>{
   const activePanel=panel;
   const replaced=[];
   const controls=[...activePanel.querySelectorAll('input:not([type="hidden"]),textarea,select')];
   controls.forEach(control=>{
    const value=document.createElement('span');
    value.className='pp-print-value';
    if(control instanceof HTMLInputElement && ['checkbox','radio'].includes(control.type)){
     value.textContent=control.checked?'☑':'☐';
    }else if(control instanceof HTMLSelectElement){
     value.textContent=control.selectedOptions?.[0]?.textContent?.trim()||'';
    }else{
     value.textContent=control.value??'';
    }
    if(control instanceof HTMLTextAreaElement)value.classList.add('pp-print-multiline');
    control.replaceWith(value);
    replaced.push({control,value});
   });
   document.body.classList.add('pp-printing');
   let cleaned=false;
   const cleanup=()=>{
    if(cleaned)return;
    cleaned=true;
    replaced.forEach(({control,value})=>{if(value.isConnected)value.replaceWith(control)});
    document.body.classList.remove('pp-printing');
    window.removeEventListener('afterprint',cleanup);
   };
   window.addEventListener('afterprint',cleanup);
   window.print();
  });
 });
})();


function initProductionAssistant(){
 const root=document.querySelector('[data-tab="assistant"]');if(!root||root.dataset.bound==='1')return;root.dataset.bound='1';
 const input=document.getElementById('assistantInput'),send=document.getElementById('assistantSend'),mic=document.getElementById('assistantMic'),messages=document.getElementById('assistantMessages'),status=document.getElementById('assistantStatus');
 let recognition=null,listening=false;const conversation=[];
 const groupHost=document.getElementById('assistantZaloGroups'),managePanel=document.getElementById('assistantZaloManagePanel'),manageToggle=document.getElementById('assistantZaloManageToggle');
 const selectedStorageKey='ilsung-zalo-report-groups-v2';
 let zaloGroups=[],canManageZalo=false,defaultZaloGroup='';
 const readSelected=()=>{try{return JSON.parse(localStorage.getItem(selectedStorageKey)||'[]')}catch{return []}};
 const selectedChatIds=()=>groupHost?[...groupHost.querySelectorAll('input[data-zalo-group]:checked')].map(x=>x.value):[];
 const saveSelected=()=>{try{localStorage.setItem(selectedStorageKey,JSON.stringify(selectedChatIds()))}catch{}};
 const callZaloGroups=async(payload)=>{const {data,error}=await sb.functions.invoke('production-assistant-zalo-groups',{body:payload});if(error)throw new Error(error.message||'Không tải được danh sách nhóm');if(!data?.ok)throw new Error(data?.error||'Không thể xử lý danh sách nhóm');return data};
 const renderGroupPicker=()=>{
  if(!groupHost)return;
  groupHost.replaceChildren();
  const old=readSelected(),valid=old.filter(id=>zaloGroups.some(g=>g.chat_id===id&&g.enabled));
  const chosen=valid.length?valid:zaloGroups.filter(g=>g.is_default&&g.enabled).map(g=>g.chat_id);
  if(!chosen.length&&zaloGroups.some(g=>g.enabled))chosen.push(zaloGroups.find(g=>g.enabled).chat_id);
  zaloGroups.filter(g=>g.enabled).forEach(g=>{
   const label=document.createElement('label');label.className='assistant-zalo-choice';
   const cb=document.createElement('input');cb.type='checkbox';cb.value=g.chat_id;cb.dataset.zaloGroup='1';cb.checked=chosen.includes(g.chat_id);cb.addEventListener('change',saveSelected);
   const name=document.createElement('span');name.className='assistant-zalo-choice-name';name.textContent=g.label+(g.is_default?' · Mặc định':'');
   label.append(cb,name);groupHost.append(label);
  });
  if(!zaloGroups.some(g=>g.enabled)){const empty=document.createElement('span');empty.className='assistant-zalo-empty';empty.textContent='Chưa có nhóm Zalo đang bật. Bot cần được thêm vào nhóm và nhận ít nhất một tin nhắn.';groupHost.append(empty);}
  saveSelected();
 };
 const renderGroupManager=()=>{
  if(!managePanel)return;
  managePanel.replaceChildren();
  if(!canManageZalo)return;
  const heading=document.createElement('b');heading.textContent='Quản lý nhóm đã kết nối';managePanel.append(heading);
  zaloGroups.forEach(g=>{
   const row=document.createElement('div');row.className='assistant-zalo-manage-row';
   const title=document.createElement('div');title.className='assistant-zalo-manage-id';title.textContent=g.chat_id.slice(-8)+(g.is_default?' · Mặc định':'');
   const name=document.createElement('input');name.type='text';name.maxLength=60;name.placeholder='Tên hiển thị nhóm';name.value=g.label;
   const enabledLabel=document.createElement('label');enabledLabel.className='assistant-zalo-enabled';
   const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=g.enabled;enabledLabel.append(enabled,document.createTextNode(' Cho phép gửi'));
   const save=document.createElement('button');save.type='button';save.textContent='Lưu';
   const makeDefault=document.createElement('button');makeDefault.type='button';makeDefault.textContent=g.is_default?'Đang mặc định':'Đặt mặc định';makeDefault.disabled=!g.enabled||g.is_default;
   save.addEventListener('click',async()=>{save.disabled=true;try{await callZaloGroups({action:'update_group',chat_id:g.chat_id,label:name.value,enabled:enabled.checked});await loadZaloGroups();status.textContent='Đã cập nhật nhóm Zalo.'}catch(e){status.textContent=e.message;save.disabled=false}});
   makeDefault.addEventListener('click',async()=>{makeDefault.disabled=true;try{await callZaloGroups({action:'set_default',chat_id:g.chat_id});await loadZaloGroups();status.textContent='Đã đổi nhóm Zalo mặc định.'}catch(e){status.textContent=e.message;makeDefault.disabled=false}});
   row.append(title,name,enabledLabel,save,makeDefault);managePanel.append(row);
  });
  const note=document.createElement('small');note.textContent='Danh sách chỉ gồm nhóm mà Bot đã nhận được sự kiện. Muốn thêm nhóm mới, hãy thêm Bot vào nhóm và @nhắc Bot một lần.';managePanel.append(note);
 };
 let groupRefreshBusy=false,lastGroupRefresh=0;
 const groupActions=manageToggle?.parentElement;
 const refreshGroupsButton=document.createElement('button');
 refreshGroupsButton.type='button';refreshGroupsButton.className='assistant-zalo-manage-toggle';
 refreshGroupsButton.textContent='↻ Làm mới nhóm';refreshGroupsButton.title='Đồng bộ lại danh sách nhóm đã được Bot ghi nhận';
 if(groupActions)groupActions.insertBefore(refreshGroupsButton,manageToggle||null);
 const loadZaloGroups=async({quiet=false}={})=>{
  if(!groupHost||groupRefreshBusy)return;
  groupRefreshBusy=true;
  if(refreshGroupsButton)refreshGroupsButton.disabled=true;
  if(!quiet&&!zaloGroups.length)groupHost.textContent='Đang tải nhóm Zalo...';
  try{
   const data=await callZaloGroups({action:'list'});
   zaloGroups=Array.isArray(data.groups)?data.groups:[];
   canManageZalo=!!data.can_manage;defaultZaloGroup=data.default_chat_id||'';
   if(manageToggle)manageToggle.hidden=!canManageZalo;
   renderGroupPicker();renderGroupManager();
   lastGroupRefresh=Date.now();
   if(!quiet)status.textContent='Đã đồng bộ '+zaloGroups.length+' nhóm Zalo lúc '+new Date(lastGroupRefresh).toLocaleTimeString('vi-VN')+'. Nhóm mới sẽ xuất hiện sau khi Zalo gửi sự kiện/tin nhắn đầu tiên về webhook.';
  }catch(e){
   if(!quiet||!zaloGroups.length)groupHost.textContent='Không tải được nhóm Zalo: '+e.message;
   if(!quiet)status.textContent='Không thể đồng bộ nhóm Zalo: '+e.message;
  }finally{
   groupRefreshBusy=false;
   if(refreshGroupsButton)refreshGroupsButton.disabled=false;
  }
 };
 if(refreshGroupsButton)refreshGroupsButton.addEventListener('click',()=>loadZaloGroups());
 if(manageToggle)manageToggle.addEventListener('click',()=>{if(managePanel)managePanel.hidden=!managePanel.hidden;manageToggle.textContent=managePanel&&!managePanel.hidden?'Đóng quản lý nhóm':'Quản lý nhóm'});
 loadZaloGroups();
 // Keep the picker current while the page is open. Zalo only exposes a group
 // to this app after a webhook event containing that group's chat.id arrives.
 window.setInterval(()=>{if(document.visibilityState==='visible'&&Date.now()-lastGroupRefresh>=20000)loadZaloGroups({quiet:true})},20000);
 document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&Date.now()-lastGroupRefresh>=5000)loadZaloGroups({quiet:true})});
 const addMessage=(role,text)=>{
  const item=document.createElement('div');item.className='assistant-message '+(role==='user'?'assistant-user':'assistant-bot');
  const label=document.createElement('div');label.className='assistant-message-label';label.textContent=role==='user'?'Bạn':'ILSUNG-Tech Assistant';
  const body=document.createElement('div');body.className='assistant-message-body';body.textContent=text;
  item._assistantImages=[];
  const dashboard=document.createElement('div');dashboard.className='assistant-dashboard-pages';item._assistantDashboard=dashboard;
  item.append(label,body,dashboard);
  if(role!=='user'){
   const copy=document.createElement('button');copy.type='button';copy.className='assistant-copy';copy.textContent='Sao chép';
   copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(body.textContent);status.textContent='Đã sao chép báo cáo.'}catch(e){status.textContent='Không thể sao chép trên trình duyệt này.'}});
   const zalo=document.createElement('button');zalo.type='button';zalo.className='assistant-zalo-send';zalo.textContent='↗ Gửi đến nhóm đã chọn';
   zalo.addEventListener('click',async()=>{
    const reportText=body.textContent.trim(),chat_ids=selectedChatIds();if(!reportText||zalo.disabled)return;
    if(!chat_ids.length){status.textContent='Hãy chọn ít nhất một nhóm Zalo trước khi gửi.';return}
    zalo.disabled=true;zalo.textContent='Đang gửi báo cáo...';status.textContent='Đang gửi đến '+chat_ids.length+' nhóm Zalo...';
    try{
     const {data,error}=await sb.functions.invoke('production-assistant-zalo',{body:{text:reportText,images:item._assistantImages||[],chat_ids}});
     if(error){let detail='';try{detail=await error.context?.clone?.text?.()||''}catch{}throw new Error((detail||error.message||'Không gọi được dịch vụ gửi Zalo').slice(0,400))}
     if(!data?.ok){const sent=data?.sent_groups||[],failed=data?.failed_groups||[];if(sent.length){zalo.textContent='✓ Đã gửi một phần';zalo.classList.add('sent');status.textContent='Đã gửi: '+sent.map(x=>x.label).join(', ')+'. Chưa gửi: '+failed.map(x=>x.label).join(', ')+'. Không nhấn gửi lại để tránh trùng tin.';return}throw new Error((data?.error||'Gửi Zalo thất bại.')+' '+failed.map(x=>x.label).join(', '))}
     zalo.textContent='✓ Đã gửi đến '+data.sent_groups.length+' nhóm';zalo.classList.add('sent');
     status.textContent='Đã gửi báo cáo đến: '+data.sent_groups.map(x=>x.label).join(', ');
    }catch(e){zalo.disabled=false;zalo.textContent='↗ Thử gửi lại vào nhóm đã chọn';status.textContent='Gửi Zalo thất bại: '+e.message}
   });
   item.append(copy,zalo);
  }
  messages.append(item);messages.scrollTop=messages.scrollHeight;return item;
 };
 const run=async(prompt)=>{
  const message=String(prompt||'').trim();if(!message)return;
  const history=conversation.slice(-8);conversation.push({role:'user',content:message});
  addMessage('user',message);input.value='';send.disabled=true;status.textContent='Đang đọc dữ liệu ERP và Production Performance...';
  const pending=addMessage('bot','Đang phân tích dữ liệu thực tế, vui lòng chờ...');
  const pendingZalo=pending.querySelector('.assistant-zalo-send');if(pendingZalo)pendingZalo.disabled=true;
  try{
   const {data,error}=await sb.functions.invoke('production-assistant',{body:{message,history}});
   if(error){let detail='';try{const raw=await error.context?.clone?.text?.();if(raw){try{const parsed=JSON.parse(raw);detail=parsed?.error||parsed?.message||raw}catch{detail=raw}}}catch{}throw new Error((detail||error.message||'Không gọi được trợ lý').slice(0,700))}
   if(!data?.ok)throw new Error(data?.error||'Không tạo được báo cáo');
   conversation.push({role:'assistant',content:String(data.answer||'')});
   const answerBody=pending.querySelector('.assistant-message-body');if(data.image_only&&Array.isArray(data.images)&&data.images.length){answerBody.textContent='';answerBody.hidden=true}else{answerBody.hidden=false;answerBody.textContent=data.answer||'Chưa có nội dung trả lời.';}
   pending._assistantImages=Array.isArray(data.images)?data.images:[];
   const dashboard=pending._assistantDashboard;dashboard.replaceChildren();
   pending._assistantImages.forEach((base64,index)=>{const figure=document.createElement('figure');figure.className='assistant-dashboard-page';const image=document.createElement('img');image.src='data:image/png;base64,'+base64;image.alt='Dashboard báo cáo trang '+(index+1);image.loading='lazy';figure.append(image);const caption=document.createElement('figcaption');caption.textContent='Dashboard · Trang '+(index+1)+'/'+pending._assistantImages.length;figure.append(caption);dashboard.append(figure)});
   if(pendingZalo)pendingZalo.disabled=false;
   status.textContent=(data.ai_mode==='groq'?'Groq Free · '+(data.model||'')+' · ':'AI · ')+new Date(data.generated_at||Date.now()).toLocaleTimeString('vi-VN');
  }catch(e){pending.querySelector('.assistant-message-body').textContent='Không thể tạo báo cáo: '+e.message;status.textContent='Có lỗi khi truy vấn dữ liệu.'}
  finally{send.disabled=false;messages.scrollTop=messages.scrollHeight;input.focus()}
 };
 send.addEventListener('click',()=>run(input.value));
 input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();run(input.value)}});
 root.querySelectorAll('[data-assistant-prompt]').forEach(b=>b.addEventListener('click',()=>run(b.dataset.assistantPrompt)));
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech){mic.disabled=true;mic.title='Trình duyệt chưa hỗ trợ nhập giọng nói';mic.textContent='🎙 Không hỗ trợ';status.textContent='Nhập giọng nói cần trình duyệt hỗ trợ Web Speech API (Chrome/Edge).';}
 else{
  recognition=new Speech();recognition.lang='vi-VN';recognition.continuous=false;recognition.interimResults=true;recognition.maxAlternatives=1;
  recognition.onstart=()=>{listening=true;mic.classList.add('recording');mic.textContent='■ Dừng nghe';status.textContent='Đang nghe tiếng Việt...'};
  recognition.onresult=e=>{let finalText='',interim='';for(let i=e.resultIndex;i<e.results.length;i++){const part=e.results[i][0].transcript;if(e.results[i].isFinal)finalText+=part;else interim+=part}if(finalText){input.value=(input.value.trim()?input.value.trim()+' ':'')+finalText;input.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='Đã nhận giọng nói. Bạn có thể chỉnh câu lệnh trước khi gửi.'}else if(interim)status.textContent='Đang nhận dạng: '+interim};
  recognition.onerror=e=>{status.textContent=e.error==='not-allowed'?'Bạn chưa cấp quyền micro cho trang Pages.':e.error==='no-speech'?'Chưa nhận được tiếng nói, hãy thử lại.':'Lỗi nhận dạng giọng nói: '+e.error};
  recognition.onend=()=>{listening=false;mic.classList.remove('recording');mic.textContent='🎙 Nói câu lệnh'};
  mic.addEventListener('click',()=>{if(listening){recognition.stop();return}try{recognition.start()}catch(e){status.textContent='Micro đang khởi động, vui lòng thử lại sau.'}});
 }
}
document.addEventListener('DOMContentLoaded',initProductionAssistant);


const assistantDashboardStyle=document.createElement('style');assistantDashboardStyle.textContent=".assistant-dashboard-pages{display:grid;grid-template-columns:minmax(0,1fr);gap:12px;margin-top:12px;max-width:100%;}.assistant-dashboard-page{margin:0;min-width:0;}.assistant-dashboard-page img{display:block;width:100%;height:auto;border-radius:10px;border:1px solid var(--border-color,#d9e0e8);background:#eef2f7;}.assistant-dashboard-page figcaption{font-size:12px;opacity:.7;margin-top:4px;text-align:right;}";document.head.append(assistantDashboardStyle);

// AI assistant context and status update; keep this file synchronized with the repository root copy.
