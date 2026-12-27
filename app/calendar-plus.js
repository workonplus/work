import {createSwatch as cmCreateSwatch,setSwatchOn as cmSetSwatchOn} from './color-swatch.mjs';
import {holdToast as kptuHoldToast,notify as cmNotify} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import {toSeoulISO} from './meeting-time.js';
import {waitInlineHtml as cmWaitHtml} from './wait-state.js'; // UI-기다림표시통일 2차: 창 상태 줄의 기다림은 글자 없는 회색 칸
import {linkEventEnd,normalizeTime,paintTimeHint} from './time-input.js';
import {googleSaveFailure,unknownRetryText,addressConfirmedText,calendarName,logSaveDetail} from './calendar-save-notice.js';
import { createGoogleTask, syncEventAreas } from './quick-save.js';
import { openAreaOrgPicker, dismissAreaOrgPicker, usedKeysNow, catalogAreas, areaTree, areaChipText } from './area-org-picker.js';
import { taskFilesAvailable, taskFilesKnown, mountNewTaskFilePick, sendTaskFilesBehind } from './task-files.js';
import {word} from './brand/brand.mjs';
import { eventFilesReady, sendEventFilesBehind } from './event-files.js'; // CAL-일정첨부: 새 일정도 같은 고르기 칸, 저장 뒤 뒤에서 올리기
const CM_GOOGLE_DEFAULT='#4285f4';
const CM_FALLBACK_EVENT_COLORS=['#a4bdfc','#7ae7bf','#dbadff','#ff887c','#fbd75b','#ffb878','#46d6db','#e1e1e1','#5484ed','#51b749','#dc2127'];
// 요청 5206번: 새 일정의 '반복' 칸(calendar-repeat.js, 늦게 받음).
let cmRepeat=null;const cmRepeatReady=import('./calendar-repeat.js').then(mod=>{const host=document.querySelector('#eventRepeat');if(host)cmRepeat=mod.mountRepeat(host,{startDate:()=>document.querySelector('#eventStartDate')?.value||''})}).catch(()=>{});
let cmEndLink=null,cmGoogle=null,cmSavePending=false,cmMode='event',cmProject='',cmProjectRows=[],cmFormEpoch=0,cmRequest=null,cmSaved=null;const cmAttempts=new Map();
function cmHexRgb(hex){const h=String(hex||'').replace('#','');if(!/^[0-9a-f]{6}$/i.test(h))return null;return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]}
function cmColorDistance(a,b){const x=cmHexRgb(a),y=cmHexRgb(b);return x&&y?(x[0]-y[0])**2+(x[1]-y[1])**2+(x[2]-y[2])**2:Number.POSITIVE_INFINITY}
function cmColorPalette(state=window.__KPTU_GOOGLE_STATE__||cmGoogle){
  const rows=Object.entries(state?.eventColors||{}).filter(([,v])=>/^#[0-9a-f]{6}$/i.test(String(v?.background||''))).sort(([a],[b])=>(Number(a)||0)-(Number(b)||0)).map(([id,v])=>({id:String(id),hex:String(v.background).toLowerCase(),foreground:v.foreground||'#fff'}));
  return rows.length?rows:CM_FALLBACK_EVENT_COLORS.map(hex=>({id:null,hex,foreground:'#fff'}))
}
function cmNearestColor(value,presets=cmColorPalette()){return presets.reduce((best,row)=>!best||cmColorDistance(value,row.hex)<cmColorDistance(value,best.hex)?row:best,null)}
function cmRenderColorPresets(target,{value=CM_GOOGLE_DEFAULT,colorId=null,touched=false,label='일정 색상'}={}){
  const box=typeof target==='string'?document.querySelector(target):target;if(!box)return null;
  const presets=cmColorPalette(),exact=colorId?presets.find(row=>row.id===String(colorId)):null,selected=exact||cmNearestColor(value,presets)||presets[0];
  box.classList.add('calendar-color-presets');box.setAttribute('role','radiogroup');box.setAttribute('aria-label',label);box.dataset.colorTouched=touched?'1':'0';box.dataset.originalColor=value||'';box.dataset.originalColorId=colorId||'';
  // UI-색고르기통일: 색 칸은 공용 부품(color-swatch.mjs). 고르면 ✓와 얇은 테두리만 더하고 색은 그대로.
  const buttons=presets.map((row,index)=>{const label=row.id?'Google Calendar 색상 '+row.id:'일정 색상 '+(index+1);return cmCreateSwatch({color:row.hex,ink:row.foreground,label,role:'radio',attrs:{'data-color-hex':row.hex,'data-color-id':row.id||null,title:label}})});
  const choose=(button,emit)=>{buttons.forEach(b=>{const on=b===button;cmSetSwatchOn(b,on);b.tabIndex=on?0:-1});box.dataset.selectedColor=button?.dataset.colorHex||selected?.hex||CM_GOOGLE_DEFAULT;box.dataset.selectedColorId=button?.dataset.colorId||'';if(emit)box.dataset.colorTouched='1'};
  buttons.forEach((b,index)=>{b.addEventListener('click',()=>choose(b,true));b.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const delta=['ArrowRight','ArrowDown'].includes(e.key)?1:-1,next=buttons[(index+delta+buttons.length)%buttons.length];next.focus();choose(next,true)})});
  box.replaceChildren(...buttons);choose(buttons.find(b=>selected?.id&&b.dataset.colorId===selected.id)||buttons.find(b=>b.dataset.colorHex===selected?.hex)||buttons[0],false);return selected
}
function cmColorValue(target){const box=typeof target==='string'?document.querySelector(target):target;return box?{hex:box.dataset.selectedColor||CM_GOOGLE_DEFAULT,id:box.dataset.selectedColorId||null,touched:box.dataset.colorTouched==='1'}:{hex:CM_GOOGLE_DEFAULT,id:null,touched:false}}
window.KPTUCalendarColors={palette:cmColorPalette,nearest:cmNearestColor,render:cmRenderColorPresets,value:cmColorValue};
function cmRuntime(){const rt=window.KPTURuntime;if(!rt?.session||!rt?.api)throw new Error('앱 런타임을 불러오지 못했어요.');return rt}
async function cmGoogleCall(action,{method='GET',body=null,params=null,expectedSessionEpoch=null}={}){const rt=cmRuntime();if(!(await rt.session.ensure()))throw new Error('로그인이 필요합니다.');const u=new URL(rt.config.url+'/functions/v1/google-calendar');if(action)u.searchParams.set('action',action);if(params)Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,String(v)));const d=await rt.api(u.toString(),{method,body,expectedSessionEpoch});if(d?.error)throw new Error(d.error||'Google Calendar 요청 실패');return d}
function cmToast(msg){const t=document.querySelector('#toast');if(!t)return;t.textContent=msg;kptuHoldToast(t)}
function cmCloseModal(){cmFormEpoch++;cmRequest=null;cmSavePending=false;const m=document.querySelector('#eventModal');if(m){m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate(m,{restoreFocus:true,fallbackFocus:'#calendarView h2'})}}
function cmWait(){const e=document.querySelector('#eventStatus');if(e){e.innerHTML=cmWaitHtml();e.className='status';e.setAttribute('role','status');e.setAttribute('aria-live','polite')}}
function cmStatus(msg,err=false){const e=document.querySelector('#eventStatus');if(e){e.textContent=msg||'';e.className='status'+(err?' error':'');if(err){e.setAttribute('role','alert');e.removeAttribute('aria-live')}else{e.setAttribute('role','status');e.setAttribute('aria-live','polite')}}}
function cmSetBusy(value){document.querySelectorAll('[data-event-mode],#eventTaskProject').forEach(b=>b.disabled=!!value);const b=document.querySelector('#saveEventBtn');if(!b)return;b.disabled=!!value;if(value)b.setAttribute('aria-busy','true');else b.removeAttribute('aria-busy')}
function cmInjectControls(){const bar=document.querySelector('#googleCalendarControls');if(bar)bar.querySelectorAll('#showTeamCalendar,#showGoogleCalendar,#showPersonalCalendar').forEach(x=>x.closest('label')?.remove())}
async function cmGoogleState(){if(window.__KPTU_GOOGLE_STATE__?.connected){cmGoogle=window.__KPTU_GOOGLE_STATE__;return cmGoogle}try{cmGoogle=await cmGoogleCall('status');window.__KPTU_GOOGLE_STATE__=cmGoogle;return cmGoogle}catch{return null}}
async function cmPopulateGoogleCalendars(){const seq=cmFormEpoch,owner=cmRuntime().session.read()?.user?.id,epoch=cmRuntime().session.epoch();const sel=document.querySelector('#eventGoogleCalendar');if(!sel)return;sel.innerHTML='<option value=""></option>';sel.setAttribute('aria-busy','true');const s=await cmGoogleState();sel.removeAttribute('aria-busy');if(seq!==cmFormEpoch||owner!==cmRuntime().session.read()?.user?.id||epoch!==cmRuntime().session.epoch())return;if(!s?.connected){sel.innerHTML='<option value="">Google Calendar 연결 필요</option>';if(cmMode==='event')cmStatus('Google Calendar에 저장하려면 먼저 연결해 주세요.',true);return}const cals=s.calendars||[];sel.innerHTML=cals.map(c=>{const writable=['owner','writer'].includes(c.accessRole||'owner');return `<option value="${String(c.id).replace(/"/g,'&quot;')}" ${writable?'':'disabled'}>${String(c.summary||c.id).replace(/[&<>]/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;'}[x]))}${c.primary?' (기본)':''}${writable?'':' · 읽기 전용'}</option>`}).join('')||'<option value="">사용 가능한 캘린더 없음</option>';const reportName=String(window.KPTUViewPrefs?.get?.('report_calendar')||''),named=reportName?cals.filter(c=>c.summary===reportName&&['owner','writer'].includes(c.accessRole||'owner')):[];const preferred=(named.length===1?[...sel.options].find(o=>o.value===named[0].id&&!o.disabled):null)||[...sel.options].find(o=>!o.disabled&&s.selected?.includes(o.value))||[...sel.options].find(o=>!o.disabled&&o.value);if(preferred)sel.value=preferred.value;cmGoogleCalendarChanged();cmApplyWanted()}
function cmGoogleCalendarChanged(){const id=document.querySelector('#eventGoogleCalendar')?.value,s=cmGoogle||window.__KPTU_GOOGLE_STATE__,c=s?.calendars?.find(x=>x.id===id),custom=s?.colors?.[id];cmRenderColorPresets('#eventGoogleColor',{value:custom||c?.backgroundColor||CM_GOOGLE_DEFAULT,label:'Google 일정 색상'})}
function cmToggleAllDay(){const allDay=!!document.querySelector('#eventAllDay')?.checked;document.querySelectorAll('.event-time-row').forEach(x=>x.classList.toggle('hidden',allDay))}
function cmPaintMode(){
  const task=cmMode==='task',modal=document.querySelector('#eventModal');modal.dataset.mode=cmMode;
  document.querySelector('#eventModalTitle').textContent=task?'할 일 등록':'일정 등록';document.querySelector('#eventDateLabel').textContent=task?'날짜':'시작 날짜';
  modal.querySelectorAll('[data-event-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.eventMode===cmMode));b.disabled=cmSavePending;});
  modal.querySelectorAll('[data-event-only]').forEach(el=>el.hidden=task);document.querySelector('#eventGoogleOptions').hidden=task;
  // CAL-일정사업영역: [일정]은 사업영역을 '사업영역 / 관련 담당조직' 두 줄(suborganizations.js, 여러 개)로 고르고, 한 개 고르기 칸은 [할 일]만 쓴다.
  const org=document.querySelector('#soEventOrganizations');if(org)org.hidden=task;const one=document.querySelector('#eventProjectField');if(one)one.hidden=!task;
  cmPaintFiles();
}
// TASK-추가창파일: [파일 붙이기] in the 할 일 등록 window (also opened by the quick inputs' [+]), once the task-file table answers.
// The files go up after Google made the task (cmSaveTask), through the same path as the task list's ⋯ → 파일 붙이기.
let cmFiles=null,cmFilesOn=false,cmFilesOwner='',cmEventFilesOn=false;
function cmEnsureFiles(){if(cmFiles)return cmFiles;const memo=document.querySelector('#eventDescription')?.closest('label');if(!memo)return null;const host=document.createElement('div');host.id='eventTaskFiles';memo.after(host);cmFiles=mountNewTaskFilePick(host,{isBusy:()=>cmSavePending,onError:text=>cmStatus(text,!!text)});return cmFiles}
// The answer is asked for when the calendar loads and when the window opens, so the row is laid out before [할 일] is pressed:
// on a phone this window sits on the bottom edge and a row that came in late would push the fields above it upward.
function cmAskFiles(){const owner=cmOwner();if(owner)void taskFilesAvailable().then(yes=>{if(yes&&owner===cmOwner()&&!cmFilesOn)cmPaintFiles()})}
function cmPaintFiles(){const f=cmEnsureFiles();if(!f)return;const owner=cmOwner();if(cmFilesOwner!==owner){cmFilesOwner=owner;cmFilesOn=cmEventFilesOn=false}if(eventFilesReady())cmEventFilesOn=true;if(!cmFilesOn&&owner&&taskFilesKnown())cmFilesOn=true;const on=(cmMode==='task'?cmFilesOn:cmEventFilesOn)&&!cmSaved;
  // TEST-홈빠른입력안정화: until this load's answer, [할 일] keeps the row's place (unseen); a no frees it.
  const host=document.querySelector('#eventTaskFiles'),place=(show,wait)=>{host.hidden=!show&&!wait;host.toggleAttribute('data-gt-pick-wait',!show&&wait);f.render()};
  // [일정]은 달력 목록의 답으로 안다(cmEventFilesOn, 한 번 알면 그대로): 목록을 읽는 중이면 자리만 두고, 오면(kptu:google-events) 다시 정한다.
  place(on,!on&&!cmSaved&&!!owner&&(cmMode==='task'||window.KPTUCalendarPersistence?.state?.()==='loading'));
  if(cmMode==='task'&&!cmFilesOn&&owner)void taskFilesAvailable().then(yes=>{if(owner!==cmOwner())return;if(yes)cmFilesOn=true;if(cmMode==='task'&&!cmSaved)place(yes,false)})}
window.addEventListener('kptu:google-events',()=>{const modal=document.querySelector('#eventModal');if(cmMode==='event'&&modal&&!modal.classList.contains('hidden'))cmPaintFiles()});
let cmFormOwner=window.KPTURuntime.context.read()?.user?.id;
const cmProjectButton=()=>document.querySelector('#eventTaskProject');
function cmPaintProject(){const b=cmProjectButton();if(!b)return;const name=cmProjectRows.find(x=>x.project.id===cmProject)?.project.name||'',label=document.createElement('span'),arrow=document.createElement('span');label.className='event-project-name';label.textContent=cmProject&&name?(areaChipText(areaTree(catalogAreas(cmProjectRows)),'p:'+cmProject)||name):'선택 안 함';label.dataset.empty=String(!(cmProject&&name));arrow.className='event-project-arrow';arrow.setAttribute('aria-hidden','true');arrow.textContent='▾';b.replaceChildren(label,arrow);b.setAttribute('aria-label',cmProject&&name?word('사업영역: ')+label.textContent:word('사업영역'))}
async function cmLoadProjects(){const ctx=window.KPTURuntime.context.read(),snap=await window.KPTUProjectCatalog.load({workspaceId:ctx.workspaceId,userId:ctx.user.id});cmProjectRows=snap.tree.filter(x=>x.project.status==='active');if(!cmProjectRows.some(x=>x.project.id===cmProject))cmProject='';cmPaintProject();}
// UI-홈빠른입력상세: 홈 빠른 입력 [+]가 고른 프로젝트를 새 [할 일 등록] 창의 프로젝트 칸에 채운다(창에서 다시 고르면 그 값). 이름은 같은 목록에서 찾는다.
function cmSetTaskProject(id){if(cmSavePending||cmSaved)return;cmProject=typeof id==='string'?id:'';cmPaintProject();if(cmProject&&!cmProjectRows.some(x=>x.project.id===cmProject)){const seq=cmFormEpoch;cmLoadProjects().catch(()=>{if(seq===cmFormEpoch){cmProject='';cmPaintProject();}});}}
// S52-01 ② UI-사업영역조직고르기창: [할 일]·[일정]의 사업영역은 모든 화면과 같은 고르기 창(area-org-picker.js) 하나로, 하나만 고른다
// (줄을 누르면 고르고 닫힘, 맨 위 '사업영역 없음'). 큰 묶음만 보이고 꺾쇠로 하위를 펼친다. 저장 값(cmProject)·연결 경로는 그대로다.
const cmCanPick=()=>!cmSavePending&&!cmSaved?.linked&&!document.querySelector('#eventModal')?.classList.contains('hidden');
async function cmOpenProject(){
  const b=cmProjectButton();if(!b||!cmCanPick())return;const seq=cmFormEpoch;
  try{await cmLoadProjects()}catch(e){cmStatus(e.message||word('사업영역 목록을 불러오지 못했어요.'),true);return}
  const used=await usedKeysNow().catch(()=>[]);if(seq!==cmFormEpoch||!cmCanPick())return;
  await openAreaOrgPicker({kind:'area',trigger:b,areas:catalogAreas(cmProjectRows),selected:cmProject?['p:'+cmProject]:[],used,multi:false,none:true,
    onCommit:keys=>{if(seq!==cmFormEpoch||!cmCanPick())return;const k=[...keys][0]||'';cmProject=k.startsWith('p:')?k.slice(2):'';cmPaintProject();}});
}
const cmProjectPicker={dismiss:()=>dismissAreaOrgPicker(cmProjectButton())};
window.addEventListener('kptu:session-changed',()=>{const nextOwner=window.KPTURuntime.context.read()?.user?.id;if(nextOwner===cmFormOwner)return;cmFormOwner=nextOwner;cmProjectPicker.dismiss();cmProject='';cmProjectRows=[];cmFormEpoch++;cmRequest=null;cmSaved=null;cmAttempts.clear();cmSavePending=false;cmSetBusy(false);cmPaintProject();});
window.addEventListener('kptu:view-changed',()=>cmProjectPicker.dismiss());
const cmOwner=()=>cmRuntime().session.read()?.user?.id||'';
const cmSession=()=>cmRuntime().session.epoch();
const cmCall=(r,path,options={})=>cmRuntime().api(path,{...options,expectedSessionEpoch:r.epoch});
const cmSameSession=r=>r.owner===cmOwner()&&r.epoch===cmSession();
const cmActive=r=>cmSameSession(r)&&cmRequest===r&&r.seq===cmFormEpoch&&!document.querySelector('#eventModal').classList.contains('hidden');
// 저장을 보낸 뒤 더 고쳤는지 견주는 값. [할 일]은 할 일로 보내는 칸만 본다: 숨은 일정 칸(캘린더·색)은 목록이 늦게 오면 저절로 채워져, 다 저장하고도 창이 안 닫혔다.
function cmSnapshot(){if(cmMode==='task')return JSON.stringify([cmMode,cmProject,...['eventTitle','eventStartDate','eventDescription'].map(id=>document.getElementById(id)?.value||'')]);return JSON.stringify([cmMode,cmProject,...['eventTitle','eventStartDate','eventStartTime','eventEndDate','eventEndTime','eventDescription','eventLocation','eventGoogleCalendar'].map(id=>document.getElementById(id)?.value||''),document.getElementById('eventAllDay')?.checked,cmColorValue('#eventGoogleColor'),window.__KPTU_SELECTED_EVENT_ORGS__?.()||[],cmEventAreas(),cmRepeat?.draft()||''])}
const cmEventAreas=()=>[...(window.__KPTU_SELECTED_EVENT_AREAS__?.()||[])];
function cmTaskLinks(d){if(!Array.isArray(d?.links)||(d.meeting_links!=null&&!Array.isArray(d.meeting_links)))throw new Error('연결 저장 결과를 확인하지 못했어요.');return [...d.links,...(d.meeting_links||[])].filter(l=>!l.status||l.status==='confirmed')}
function cmUnknownNotice(kind,message){
  cmStatus(message,true);const b=document.createElement('button');b.type='button';b.className='mini';b.textContent='목록에서 저장 결과 확인';b.onclick=()=>cmRecover(kind);document.querySelector('#eventStatus').append(document.createTextNode(' '),b);
}
async function cmRecover(kind){
  const attempt=cmAttempts.get(kind),seq=cmFormEpoch,owner=cmOwner(),epoch=cmSession();
  const active=()=>seq===cmFormEpoch&&owner===cmOwner()&&epoch===cmSession()&&!document.querySelector('#eventModal').classList.contains('hidden');
  if(!attempt||attempt.pending||attempt.owner!==owner||attempt.epoch!==epoch)return;
  cmWait();
  try{
    let rows=[];
    if(kind==='task'){
      const d=await cmRuntime().api('/functions/v1/google-tasks?action=overview&pending_scope=all',{singleFlight:false,expectedSessionEpoch:epoch});if(!active())return;
      if(!Array.isArray(d?.tasks)||d.authorized===false||d.connected===false)throw new Error('할 일 목록을 확인하지 못했어요.');rows=d.tasks;
    }else{
      const body=attempt.body,start=Date.parse(body.start_iso||body.start_date),end=Date.parse(body.end_iso||body.end_date);
      const d=await cmGoogleCall('events',{expectedSessionEpoch:epoch,params:{timeMin:new Date(start-86400000).toISOString(),timeMax:new Date(end+2*86400000).toISOString()}});if(!active())return;
      if(!Array.isArray(d?.events))throw new Error('일정 목록을 확인하지 못했어요.');rows=d.events.filter(e=>e.calendarId===body.calendar_id);
    }
    if(attempt.record)rows=rows.filter(x=>x.id===attempt.record.id);
    cmStatus('저장된 항목을 직접 선택해 주세요. 같은 제목만으로 저장됐다고 판단하지 않습니다.');
    if(!rows.length)return cmUnknownNotice(kind,'목록에서 결과를 찾지 못했어요. Google에서 먼저 확인해 주세요. 새로 만들지 않았어요.');
    for(const row of rows.filter(x=>typeof x.id==='string'&&x.id)){
      const button=document.createElement('button');button.type='button';button.className='mini';button.textContent=(row.title||'제목 없음')+' · 이 항목에 이어서 저장';
      button.onclick=async()=>{button.disabled=true;try{
        const result=kind==='task'?await cmRuntime().api('/functions/v1/google-tasks?action=links&task_id='+encodeURIComponent(row.id),{singleFlight:false,expectedSessionEpoch:epoch}):await cmGoogleCall('event',{expectedSessionEpoch:epoch,params:{eventId:row.id,calendarId:row.calendarId}});if(!active())return;
        if(kind==='event'&&result?.event?.id!==row.id)throw new Error('일정 결과를 확인하지 못했어요.');
        cmSaved={kind,record:kind==='task'?row:result.event,body:null,links:kind==='task'?cmTaskLinks(result):[],managedProject:attempt.body.links?.[0]?.project_id||'',unknown:false};cmAttempts.delete(kind);cmStatus('선택한 항목에 이어서 저장합니다. 입력을 확인한 뒤 저장해 주세요.');
      }catch(e){if(active())cmUnknownNotice(kind,e.message||String(e))}};
      document.querySelector('#eventStatus').append(document.createTextNode(' '),button);
    }
  }catch(e){if(active())cmUnknownNotice(kind,e.message||String(e))}
}
// INPUT-쓰던글임시저장(요청 5020번): 지금 이 창에서 누른 [저장] 하나(r). 기록이 만들어졌으면 written, 서버가 받지 않은 것이 분명하면 refused.
// 저장이 도는 중에 창이 닫히면 input-draft.js가 cmSaving()으로 이 저장의 끝을 넘겨받는다. 새로 연 창(cmPrepareNewEvent)은 앞 창의 저장을 이어받지 않는다.
let cmRun=null;
function cmRunStart(r){r.written=!!cmSaved;r.done=new Promise(end=>{r.end=()=>{if(cmRun===r)cmRun=null;end(r.written?'saved':r.refused?'refused':'unknown')}});cmRun=r}
const cmSaving=()=>cmRun&&!cmRun.written?cmRun.done:null;
// 저장이 도는 중에 창이 닫혀도 나머지 일(첨부·사업영역·보낸 줄 빼기·목록·알림)은 [저장]을 누른 순간 r에 잡아 둔 값으로 끝까지 한다(요청 5020번 뒤 PR).
// 그 사이 새로 연 창의 칸·고른 파일·cmSaved는 읽지도 바꾸지도 않고, 로그인이 바뀌었으면 아무것도 하지 않는다. finished = 끝맺음을 이미 했다(두 번 하지 않게).
const cmClosed=r=>!r.finished&&!cmActive(r)&&cmSameSession(r);
function cmCreated(r,id){const f=r.onCreated;r.onCreated=null;if(!f)return;if(cmOnCreated===f)cmOnCreated=null;try{f(id)}catch{}}
// 앞 창의 저장이 도는 동안 이 창에 적힌 '저장 중입니다'·'먼저 확인해 주세요'는 그 저장이 끝나면 지운다(그 글이 아직 적혀 있을 때만).
// 됐는지 모르는 채 끝났으면 [목록에서 저장 결과 확인]이 있는 줄로 바꾼다.
const CM_BUSY={task:'앞선 할 일을 저장 중입니다. 결과를 기다려 주세요.',event:'앞선 일정을 저장 중입니다. 결과를 기다려 주세요.'},CM_CHECK='현재 항목의 저장 결과를 먼저 확인해 주세요. 입력은 유지했습니다.';
const CM_ASK={task:'앞선 할 일의 저장 결과를 확인해 주세요. 새로 만들지 않았어요.',event:'앞선 일정의 저장 결과를 확인해 주세요. 새로 만들지 않았어요.'};
function cmPriorEnded(kind){
  const text=document.querySelector('#eventStatus')?.textContent;if(cmSaved||cmSavePending||(text!==CM_BUSY[kind]&&!(text===CM_CHECK&&cmMode===kind)))return;
  const prior=cmAttempts.get(kind);if(prior?.pending)return;
  if(prior)cmUnknownNotice(kind,CM_ASK[kind]);else cmStatus('');
}
const cmEditLost=name=>cmNotify(name+' — 수정한 내용이 저장됐는지 확인하지 못했어요. 목록을 먼저 봐 주세요.',{error:true});
function cmTaskClosed(r,attempt,body,attachFiles){
  if(!cmClosed(r))return;r.finished=true;
  const next=body.links[0]?.project_id||'';
  if(!r.made){if(r.saved){if(r.updated&&next===r.saved.managedProject)cmToast('할 일을 저장했습니다.');else cmEditLost('할 일');if(r.updated){window.KPTUGoogleTasks?.invalidateAfterCreate();window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'))}}return}
  if(cmAttempts.get('task')===attempt)cmAttempts.delete('task'); // 만들어진 것이 분명하다: 다음 새 할 일을 막지 않는다
  cmCreated(r,r.made.id);attachFiles(r.made);window.KPTUGoogleTasks?.invalidateAfterCreate();window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
  if(next&&!r.linked)cmNotify(word('할 일은 추가했어요. 사업영역 연결은 확인하지 못했어요. 할 일을 열어 확인해 주세요.'),{error:true});else if(!r.handed)cmToast('할 일을 추가했습니다.');
}
// STAB-갈래4흔들림: 고른 파일의 같은 파일 찾기가 끝난 뒤에 파일을 읽는다(빠진 채 저장되지 않게). 할 일·일정 같은 길. 기다리는 사이 창이 닫혔거나 새로 열렸으면 false(저장하지 않는다).
const CM_SAVING={task:'할 일 저장 중…',event:'Google Calendar에 저장 중…'};
async function cmFilesSettled(){
  const w=cmFiles?.settled?.();if(!w)return true;
  const seq=cmFormEpoch,mode=cmMode;cmStatus(CM_SAVING[mode]);await w; // 기다리는 동안에도 저장 중임을 보인다
  if(mode!==cmMode){if(document.querySelector('#eventStatus')?.textContent===CM_SAVING[mode])cmStatus('');return false} // 기다리는 사이 [일정]·[할 일]을 바꿨으면 앞 칸 것으로 만들지 않는다
  return seq===cmFormEpoch&&!document.querySelector('#eventModal').classList.contains('hidden');
}
async function cmSaveTask(){
  if(!await cmFilesSettled())return false;
  if(cmSavePending)return false;
  const title=document.querySelector('#eventTitle').value.trim();if(!title){cmStatus('제목을 입력해 주세요.',true);cmFocusTitle();return false}
  const owner=cmOwner(),epoch=cmSession();if(!owner){cmStatus('로그인이 필요합니다.',true);return false}
  const prior=cmAttempts.get('task');if(!cmSaved&&prior?.owner===owner&&prior.epoch===epoch){if(prior.pending)cmStatus(CM_BUSY.task);else cmUnknownNotice('task',CM_ASK.task);return false}
  const body={title,due:document.querySelector('#eventStartDate').value||null,links:cmProject?[{project_id:cmProject}]:[],notes:document.querySelector('#eventDescription').value};
  const r={owner,epoch,seq:cmFormEpoch,snapshot:cmSnapshot(),files:!cmSaved&&cmFilesOn?cmFiles?.files()||[]:[],onCreated:cmOnCreated,saved:cmSaved},rt=cmRuntime();cmRequest=r;cmRunStart(r);cmSavePending=true;cmSetBusy(true);cmPaintMode();cmStatus(CM_SAVING.task);let attempt=null,stage='body';
  // BIZ-저장먼저닫기 3차(S59-18): 할 일이 생기면 고른 파일은 그 할 일의 뒤 줄로 넘기고(task-files.js sendTaskFilesBehind) 창은 기다리지 않는다 —
  // 진행·끝·못 올림·[다시 올리기]는 하단바 위 한 줄 하나(그래서 파일이 있으면 위쪽 '할 일을 추가했습니다' 알림은 띄우지 않는다).
  const attachFiles=task=>{const files=r.files;r.files=[];if(!files.length)return;if(cmActive(r))cmFiles?.clear();r.handed=true;sendTaskFilesBehind({task,files,count:0,rt})};
  try{
    if(cmSaved?.kind==='task'&&cmSaved.unknown){
      if(cmSaved.unknown==='body'){const d=await cmCall(r,'/functions/v1/google-tasks?action=overview&pending_scope=all',{singleFlight:false});if(!cmActive(r))return false;const t=d?.tasks?.find(t=>t.id===cmSaved.record.id);if(!t)throw new Error('앞선 할 일 저장을 확인하지 못했어요.');cmSaved.body={title:t.title||'',notes:t.notes||'',due:t.due?String(t.due).slice(0,10):null,links:cmSaved.body?.links||[]}}
      const d=await cmCall(r,'/functions/v1/google-tasks?action=links&task_id='+encodeURIComponent(cmSaved.record.id),{singleFlight:false});if(!cmActive(r))return false;cmSaved.links=cmTaskLinks(d);cmSaved.unknown=false;
    }
    const fields=x=>JSON.stringify([x?.title,x?.due||null,x?.notes||'']);
    if(!cmSaved||fields(body)!==fields(cmSaved.body)){
      if(!cmActive(r))return false;
      if(!cmSaved){attempt={owner,epoch,body,pending:true};cmAttempts.set('task',attempt)}
      const d=cmSaved?await cmCall(r,'/functions/v1/google-tasks?action=update',{method:'POST',body:{action:'update',task_id:cmSaved.record.id,task_list_id:cmSaved.record.taskListId||'@default',...body}}):await createGoogleTask(body,{api:(path,options)=>cmCall(r,path,options)});
      if(d?.ok===true&&d.task?.id){r.written=true;if(r.saved)r.updated=true;/* 그 사이 새 창이 열려 cmSaved가 비었어도 이미 만든 것을 고친 저장이다 */else{r.made=d.task;r.linked=!d.link_error&&!!d.links?.some?.(l=>l.project_id===body.links[0]?.project_id&&(!l.status||l.status==='confirmed'))}}if(attempt){attempt.pending=false;if(d?.ok===true&&d.task?.id)attempt.record=d.task}
      if(!cmActive(r))return false; // 창이 먼저 닫힘: 끝맺음은 finally의 cmTaskClosed
      if(d?.ok!==true||typeof d.task?.id!=='string'||!d.task.id||(cmSaved&&d.task.id!==cmSaved.record.id))throw new Error('할 일 저장 결과를 확인하지 못했어요.');
      if(!cmSaved){cmSaved={kind:'task',record:d.task,body,links:cmTaskLinks(d),managedProject:body.links[0]?.project_id||'',unknown:false};/* 잊지 말기에서 보낸 창: 일정 창에서 [할 일]로 바꿔 만들어도 새 할 일이 처음 만들어지면 한 번 알린다(일정 만들기와 같은 onCreated, 요청: 보낸 줄이 안 빠짐) */cmCreated(r,d.task.id)}else{cmSaved.record=d.task;cmSaved.body=body}
      attachFiles(cmSaved.record);if(!cmActive(r))return false;
      if(d.link_error){stage='links';const links=await cmCall(r,'/functions/v1/google-tasks?action=links&task_id='+encodeURIComponent(cmSaved.record.id),{singleFlight:false});if(!cmActive(r))return false;cmSaved.links=cmTaskLinks(links);cmStatus(word('할 일은 저장했습니다. 사업영역 연결을 확인한 뒤 저장해 주세요.'),true);return false}
    }
    if(!cmActive(r))return false;
    stage='links';const next=body.links[0]?.project_id||'',previous=cmSaved.managedProject;
    if(next&&!cmSaved.links.some(l=>l.project_id===next)){const d=await cmCall(r,'/functions/v1/google-tasks?action=link',{method:'POST',body:{action:'link',task_id:cmSaved.record.id,links:[{project_id:next}]}});if(d?.ok===true)r.linked=true;if(!cmActive(r))return false;if(d?.ok!==true)throw new Error('연결 결과를 확인하지 못했어요.');cmSaved.links=cmTaskLinks(d)}
    if(previous&&previous!==next&&cmSaved.links.some(l=>l.project_id===previous)){const d=await cmCall(r,'/functions/v1/google-tasks?action=unlink',{method:'POST',body:{action:'unlink',task_id:cmSaved.record.id,links:[{project_id:previous}]}});if(!cmActive(r))return false;if(d?.ok!==true)throw new Error('연결 결과를 확인하지 못했어요.');cmSaved.links=cmTaskLinks(d)}
    if(next&&!cmSaved.links.some(l=>l.project_id===next)||previous&&previous!==next&&cmSaved.links.some(l=>l.project_id===previous))throw new Error('연결 결과가 선택과 다릅니다.');
    cmSaved.managedProject=next;cmAttempts.delete('task');window.KPTUGoogleTasks?.invalidateAfterCreate();window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed'));
    if(!cmActive(r))return false;
    if(r.snapshot===cmSnapshot()){r.finished=true;cmCloseModal();if(!r.handed)cmToast('할 일을 추가했습니다.')}else cmStatus('보낸 내용은 저장했어요. 이후 수정한 내용은 아직 저장하지 않았어요.');return true;
  }catch(e){
    const scope=/TASKS_SCOPE_REQUIRED|권한/.test(String(e.message||''));r.refused=scope;
    if(attempt)attempt.pending=false;if(!cmActive(r)){if(scope&&cmAttempts.get('task')===attempt)cmAttempts.delete('task');return false} // 닫힌 뒤 거절됨: 만들어진 것이 없으니 이어 쓴 창이 바로 저장할 수 있게
    if(cmSaved){cmSaved.unknown=stage; if(stage==='links'){try{const d=await cmCall(r,'/functions/v1/google-tasks?action=links&task_id='+encodeURIComponent(cmSaved.record.id),{singleFlight:false});if(!cmActive(r))return false;cmSaved.links=cmTaskLinks(d);cmSaved.unknown=false}catch{}}if(!cmActive(r))return false;cmStatus((stage==='links'?'할 일은 저장했습니다. 연결 결과를 확인해 주세요. ':'저장 결과를 확인하지 못했어요. ')+(e.message||String(e)),true)}
    else if(scope){if(cmAttempts.get('task')===attempt)cmAttempts.delete('task');cmStatus('Google 할 일 권한을 다시 연결해 주세요. 입력은 유지했습니다.',true)}
    else cmUnknownNotice('task','저장 결과를 확인하지 못했어요. 입력은 유지했어요. '+(e.message||String(e)));return false;
  }finally{r.end();cmTaskClosed(r,attempt,body,attachFiles);cmPriorEnded('task');if(cmRequest===r){cmRequest=null;cmSavePending=false;if(cmSameSession(r)&&r.seq===cmFormEpoch){cmSetBusy(false);cmPaintMode()}}}
}
// 주간 점검 12/13 11번(요청 4386 E): 제목 없이 저장하면 안내와 함께 커서를 제목 칸으로(전에는 저장 단추에 남아 바로 쓸 수 없었다).
function cmFocusTitle(){const t=document.querySelector('#eventTitle');if(t&&!t.disabled&&t.getClientRects().length)t.focus({preventScroll:false})}
function cmForm(){const title=document.querySelector('#eventTitle')?.value.trim(),allDay=!!document.querySelector('#eventAllDay')?.checked,startDate=document.querySelector('#eventStartDate')?.value,endDate=document.querySelector('#eventEndDate')?.value||startDate;if(!title){cmFocusTitle();throw new Error('제목을 입력해 주세요.')}if(!startDate||!endDate)throw new Error('시작·종료 날짜를 입력해 주세요.');const f={title,allDay,startDate,endDate,memo:document.querySelector('#eventDescription')?.value||'',location:document.querySelector('#eventLocation')?.value||'',color_hex:cmColorValue('#eventGoogleColor').hex};if(!allDay){const st=document.querySelector('#eventStartTime')?.value,et=document.querySelector('#eventEndTime')?.value;if(!st||!et)throw new Error('시작·종료 시간을 입력해 주세요.');const sn=normalizeTime(st),en=normalizeTime(et);if(!sn||!en)throw new Error('시작·종료 시간을 확인해 주세요. 예: 0930 → 09:30');const start=new Date(toSeoulISO(startDate+'T'+sn)),end=new Date(toSeoulISO(endDate+'T'+en));if(end<=start)throw new Error('종료시간은 시작시간보다 뒤여야 합니다.');f.start_iso=start.toISOString();f.end_iso=end.toISOString()}return f}
function cmLinkFields(b=cmSaved.body){const f=b?{title:b.title,allDay:b.all_day,startDate:b.start_date,start_iso:b.start_iso,memo:b.memo||''}:cmForm();return {title:f.title,start_at:f.allDay?toSeoulISO(f.startDate+'T00:00'):f.start_iso,notes:f.memo.trim()||null}}
function cmLinkFailed(message){
  cmStatus(message,true);const b=document.createElement('button');b.type='button';b.className='mini';b.textContent='다시 시도';b.onclick=()=>void cmRetryLink();document.querySelector('#eventStatus').append(document.createTextNode(' '),b);
}
// CAL-일정사업영역: 고른 사업영역마다 '사업영역 주요 일정' 한 행(quick-save.js syncEventAreas → saveProjectMilestone: 같은 일정은 한 사업영역에 한 번).
// 등록한 행(cmSaved.areaRows)은 이 창이 기억해 다시 시도·이어서 저장할 때 남은 것만 한다(저장 뒤 뺀 사업영역은 그 행만 지운다).
// 고를 사업영역은 [저장]을 누른 순간의 것(r.areas). 이미 이은 행은 다시 하지 않는다.
async function cmSyncAreas(r,saved,body){
  const rows=saved.areaRows||=[],want=r.areas;
  if(want.length===rows.length&&want.every(id=>rows.some(x=>x.project_id===id)))return;
  await syncEventAreas({had:rows,next:want,...(r.fields||=cmLinkFields(body)),google_calendar_id:saved.record.calendarId,google_event_id:cmWholeId(saved.record),created_by:r.owner,expectedSessionEpoch:r.epoch},cmRuntime());
}
// 새 일정이 만들어졌다: 고른 파일은 뒤에서 그 일정에 올리고(event-files.js, 파일은 탭 메모리만), 잊지 말기에서 보낸 창이면 한 번 알린다.
// 새 반복 일정에 고른 파일·사업영역은 첫 회차가 아니라 묶음 전체에 건다(묶음 id = recurringEventId).
const cmWholeId=event=>event.recurring&&event.recurringEventId||event.id;
function cmEventMade(r,event){
  const files=r.files;r.files=[];if(files.length){if(cmActive(r))cmFiles?.clear();void sendEventFilesBehind({calendarId:event.calendarId,eventId:cmWholeId(event),files})}
  cmCreated(r,event.id);
}
// 저장은 됐고 창은 먼저 닫혔다: 남은 사업영역 연결 → 목록 → 알림 한 번. tried = 연결이 방금 실패해 [다시 시도]만 보인다.
async function cmFinishClosed(r,saved,body,{tried=false}={}){
  if(!cmSameSession(r))return;r.finished=true;
  let failed=tried,stale=false;
  if(!failed)try{await cmSyncAreas(r,saved,body)}catch{failed=true}
  if(!cmSameSession(r))return;
  try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{stale=true}
  if(!cmSameSession(r))return;
  if(failed)cmNotify(word('일정은 저장했어요. 사업영역 연결은 하지 못했어요.'),{error:true,actions:[{label:'다시 시도',run:({close})=>{close();void cmFinishClosed(r,saved,body)}}]});
  else if(body&&saved.record.location!==body.location)cmNotify('일정은 저장했어요. 장소 저장은 확인하지 못했어요. 일정을 열어 확인해 주세요.',{error:true});
  else cmToast(stale?'일정은 저장했습니다. 목록을 최신화해 주세요.':saved.areaRows?.length?word('저장하고 사업영역 주요 일정에 등록했습니다.'):'Google Calendar에 저장했습니다.');
}
async function cmLinkProject(r){
  if(!cmSaved||cmSaved.kind!=='event')return true;
  const saved=cmSaved;
  try{await cmSyncAreas(r,saved,saved.body);return cmActive(r)}
  catch(e){r.linkFailed=true;if(!cmActive(r))return false;cmLinkFailed(word('일정은 저장했습니다. 사업영역 연결 실패, 다시 시도해 주세요. ')+(e.message||''));return false}
}
async function cmRetryLink(){
  if(cmSavePending||!cmSaved||cmSaved.kind!=='event')return;
  const r={owner:cmOwner(),epoch:cmSession(),seq:cmFormEpoch,snapshot:cmSnapshot(),areas:cmEventAreas()},saved=cmSaved;if(!r.owner)return;
  cmRequest=r;cmSavePending=true;cmSetBusy(true);cmStatus(word('사업영역에 연결 중…'));
  try{const ok=await cmLinkProject(r);if(!ok&&cmClosed(r))await cmFinishClosed(r,saved,saved.body,{tried:r.linkFailed});if(ok&&cmActive(r)){r.finished=true;cmSetBusy(false);cmCloseModal();cmToast(word('사업영역 주요 일정에 등록했습니다.'))}}
  finally{if(cmRequest===r){cmRequest=null;cmSavePending=false;if(cmSameSession(r)&&r.seq===cmFormEpoch)cmSetBusy(false)}}
}
async function cmSaveGoogle(){
  if(cmMode==='task')return cmSaveTask();if(cmSavePending||!await cmFilesSettled()||cmSavePending)return false;
  let body;
  try{const f=cmForm(),calendar=document.querySelector('#eventGoogleCalendar').value;if(!calendar)throw new Error('Google 세부 캘린더를 선택해 주세요.');body={action:cmSaved?.kind==='event'?'update-event':'create-event',calendar_id:cmSaved?.kind==='event'?cmSaved.record.calendarId:calendar,...(cmSaved?.kind==='event'?{event_id:cmSaved.record.id,...(cmSaved.record.recurring&&Object.prototype.hasOwnProperty.call(cmSaved.record,'etag')?{scope:'all'}:{})}:{}),title:f.title,memo:f.memo,location:f.location,color_hex:f.color_hex,all_day:f.allDay,organization_ids:[...(window.__KPTU_SELECTED_EVENT_ORGS__?.()||[])]};if(cmSaved?.kind==='event'&&calendar!==cmSaved.record.calendarId)body.target_calendar_id=calendar;if(f.allDay){body.start_date=f.startDate;body.end_date=f.endDate}else{body.start_iso=f.start_iso;body.end_iso=f.end_iso}if(body.action==='create-event'&&cmRepeat){const problem=cmRepeat.problem();if(problem)throw new Error(problem);const rule=cmRepeat.value();if(rule){body.recurrence=rule;body.start_date=f.startDate;body.end_date=f.endDate}}}catch(e){cmStatus(e.message||String(e),true);return false}
  const r={owner:cmOwner(),epoch:cmSession(),seq:cmFormEpoch,snapshot:cmSnapshot(),selected:document.querySelector('#eventGoogleCalendar').value,files:!cmSaved&&cmEventFilesOn?cmFiles?.files()||[]:[],areas:cmEventAreas(),onCreated:cmOnCreated,saved:cmSaved};if(!r.owner){cmStatus('로그인이 필요합니다.',true);return false}
  const prior=cmAttempts.get('event');if(!cmSaved&&prior?.owner===r.owner&&prior.epoch===r.epoch){if(prior.pending)cmStatus(CM_BUSY.event);else cmUnknownNotice('event',CM_ASK.event);return false}
  const button=document.querySelector('#saveEventBtn'),label=button.textContent;cmRequest=r;cmRunStart(r);cmSavePending=true;cmSetBusy(true);button.textContent='저장 중…';cmStatus(CM_SAVING.event);let attempt=null;
  try{
    if(cmSaved?.unknown){
      const address=cmSaved.pendingAddress||{source:cmSaved.record.calendarId,target:null};let d;
      if(address.target){try{d=await cmGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:cmSaved.record.id,calendarId:address.target}})}catch(e){if(!cmActive(r))return false;if(e?.status!==400&&e?.status!==404)throw e}}
      if(!cmActive(r))return false;
      if(!d)d=await cmGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:cmSaved.record.id,calendarId:address.source}});
      if(!cmActive(r))return false;
      if(d?.event?.id!==cmSaved.record.id||![address.source,address.target].filter(Boolean).includes(d.event.calendarId))throw new Error('앞선 일정 저장을 확인하지 못했어요.');
      cmSaved.record=d.event;cmSaved.unknown=false;delete cmSaved.pendingAddress;
      cmStatus(addressConfirmedText(calendarName(d.event.calendarId),label),true);return false;
    }
    if(!cmSaved){attempt={owner:r.owner,epoch:r.epoch,body,pending:true};cmAttempts.set('event',attempt)}
    const d=await cmGoogleCall('',{method:'POST',body,expectedSessionEpoch:r.epoch});if(d?.ok===true&&d.event?.id)r.written=true;if(attempt){attempt.pending=false;if(d?.ok===true&&d.event?.id)attempt.record=d.event}
    if(!cmActive(r)){
      if(!cmClosed(r)||d?.ok!==true||!d.event?.id||d.partial_failure)return false;
      if(attempt){if(cmAttempts.get('event')===attempt)cmAttempts.delete('event');cmEventMade(r,d.event)}
      r.end();cmPriorEnded('event');await cmFinishClosed(r,{record:d.event,areaRows:r.saved?.areaRows},body);return false; // 만들어졌으니 쓰던 글은 연결을 기다리지 않고 바로 지운다
    }
    const destination=body.target_calendar_id||body.calendar_id;
    if(d?.partial_failure&&!d.moved)throw new Error(d.message||'일정 저장 결과를 확인하지 못했어요.');
    if(typeof d.event?.id!=='string'||!d.event.id||(body.event_id&&!body.scope&&d.event.id!==body.event_id)||d.event.calendarId!==destination)throw new Error('일정 저장 결과를 확인하지 못했어요.');
    if(d.partial_failure&&d.moved){
      cmSaved={kind:'event',record:d.event,body:null,unknown:false};let readFailed=false;
      try{const fresh=await cmGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:d.event.id,calendarId:destination}});if(!cmActive(r))return false;if(fresh?.event?.id!==d.event.id||fresh.event.calendarId!==destination)throw new Error('이동한 일정 조회 결과를 확인하지 못했어요.');cmSaved.record=fresh.event}catch{if(!cmActive(r))return false;readFailed=true}
      if(!cmActive(r))return false;
      cmStatus((d.message||'일정은 옮겨졌지만 일부 저장을 확인하지 못했어요.')+(readFailed?' 최신 내용도 불러오지 못했어요. 확인된 이동 위치와 수정 입력은 유지했어요.':' 수정 입력은 유지했습니다. 확인한 뒤 저장해 주세요.'),true);
      try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return false;
    }
    if(d.ok!==true)throw new Error(d.message||'일정 저장 결과를 확인하지 못했어요.');
    const saved=cmSaved={kind:'event',record:d.event,body,unknown:false};cmAttempts.delete('event');
    // CAL-일정첨부: 새 일정이 만들어졌으니 고른 파일은 창을 닫은 뒤 뒤에서 그 일정에 올린다(일정 창과 같은 줄). 파일은 탭 메모리만.
    if(body.action==='create-event')cmEventMade(r,d.event);
    if(!await cmLinkProject(r)){if(cmClosed(r)){r.end();await cmFinishClosed(r,saved,body,{tried:r.linkFailed});return false}try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return false}
    if(body.recurrence&&d.event.recurring!==true){cmStatus('일정은 저장했어요. 반복은 저장하지 못했어요.',true);try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return false}
    if(d.event.location!==body.location){cmStatus('일정은 저장했어요. 장소 저장은 확인하지 못했어요. 장소와 수정 입력은 유지했어요. 확인한 뒤 다시 저장해 주세요.',true);try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return false}
    const linked=!!cmSaved.areaRows?.length,unchanged=r.snapshot===cmSnapshot();if(unchanged){r.finished=true;cmSetBusy(false);button.textContent=label;cmCloseModal()}else cmStatus('보낸 내용은 저장했어요. 이후 수정한 내용은 아직 저장하지 않았어요.');
    try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{if(cmSameSession(r)&&unchanged&&r.seq+1===cmFormEpoch)cmToast('일정은 저장했습니다. 목록을 최신화해 주세요.');return true}
    if(cmSameSession(r)&&unchanged&&r.seq+1===cmFormEpoch)cmToast(linked?word('저장하고 사업영역 주요 일정에 등록했습니다.'):'Google Calendar에 저장했습니다.');return true;
  }catch(e){
    if(attempt)attempt.pending=false;
    const denied=f=>f.kind==='rejected'||/권한|연결되지|재인증/.test(String(e?.message||''));
    if(!cmActive(r)){r.refused=denied(googleSaveFailure(e,{create:!!attempt}));if(r.refused&&attempt&&cmAttempts.get('event')===attempt)cmAttempts.delete('event');return false} // 닫힌 뒤 거절됨(할 일과 같음)
    const checking=!!cmSaved?.unknown,f=checking?{kind:'unknown',detail:String(e?.message||e),text:'앞선 저장 결과를 아직 확인하지 못했어요. 입력은 유지했어요.'}:googleSaveFailure(e,{create:!cmSaved});logSaveDetail(f.detail);
    // A rejected request (login, server check, Google refusal) wrote nothing: the next click saves directly.
    if(cmSaved){if(f.kind==='rejected'&&!checking){cmSaved.unknown=false;delete cmSaved.pendingAddress}else{cmSaved.unknown=true;if(!checking)cmSaved.pendingAddress={source:body.calendar_id,target:body.target_calendar_id||null}}cmStatus(f.text+(cmSaved.unknown?unknownRetryText(label):''),true)}
    else if(denied(f)){if(cmAttempts.get('event')===attempt)cmAttempts.delete('event');cmStatus(f.text,true)}
    else cmUnknownNotice('event',f.text);return false}
  finally{r.end();if(r.saved&&cmClosed(r)){r.finished=true;cmEditLost('일정')}cmPriorEnded('event');if(cmRequest===r){cmRequest=null;cmSavePending=false;if(cmSameSession(r)&&r.seq===cmFormEpoch){cmSetBusy(false);button.textContent=label}}}
}
// FAMILY-잊지말기: 이 창에서 새 일정이 처음 만들어지면 한 번 부를 것(openEventModal preset.onCreated). 다른 창을 열면 지운다.
let cmOnCreated=null;
async function cmPrepareNewEvent(opts={}){cmOnCreated=typeof opts?.onCreated==='function'?opts.onCreated:null;cmAskFiles();cmFormEpoch++;cmRequest=null;cmRun=null;cmSaved=null;cmWanted=null;cmFiles?.clear();cmSavePending=false;cmSetBusy(false);document.querySelector('#saveEventBtn').textContent='저장';cmMode='event';cmProject='';cmRepeat?.set({});window.__KPTU_RESET_EVENT_PICKS__?.();cmPaintMode();cmPaintProject();cmStatus('');cmToggleAllDay();['#eventStartTime','#eventEndTime'].forEach(id=>{const el=document.querySelector(id);if(el)paintTimeHint(el,false)});cmEndLink?.reset({touched:!!opts?.keepSpan}); /* 글 속 시각으로 채운 길이는 시작을 고쳐도 지킨다 */await cmPopulateGoogleCalendars()}
function cmBindCreate(){const modal=document.querySelector('#eventModal');window.addEventListener('kptu:dialog-closed',e=>{if(e.detail?.modal===modal)cmOnCreated=null;if(e.detail?.modal===modal&&cmRequest){cmFormEpoch++;cmRequest=null;cmSavePending=false}});const allDay=document.querySelector('#eventAllDay'),calendar=document.querySelector('#eventGoogleCalendar'),btn=document.querySelector('#saveEventBtn');if(!allDay||!btn)return false;document.querySelectorAll('[data-event-mode]').forEach(b=>b.onclick=()=>{if(cmSavePending)return;if(cmSaved||cmAttempts.has(cmMode==='task'?'task':'event')){cmStatus(CM_CHECK,true);return}cmMode=b.dataset.eventMode;cmPaintMode();cmStatus('');});cmProjectButton().onclick=()=>void cmOpenProject();allDay.addEventListener('change',cmToggleAllDay);const q=id=>document.querySelector('#event'+id);cmEndLink=linkEventEnd({startDate:q('StartDate'),startTime:q('StartTime'),endDate:q('EndDate'),endTime:q('EndTime'),allDay});calendar?.addEventListener('change',cmGoogleCalendarChanged);btn.onclick=e=>{e?.preventDefault?.();return cmSaveGoogle()};return true}
async function cmInit(){if(!document.querySelector('#calendarView'))return false;cmInjectControls();cmBindCreate();cmAskFiles();return true}
// INPUT-쓰던글임시저장(요청 5020번, input-draft.js): 이 창에 쓰던 글을 맡길 모양으로 내주고(draft), 맡겨 둔 것을 다시 채운다(fillDraft).
// 쓴 글(제목·장소·메모)이 없으면 맡기지 않는다(닫기 전 묻기와 같은 기준 KPTUEventCreate.typed). 이미 Google에 저장된 항목(cmSaved)은 맡기지 않는다(이어 쓰면 둘이 된다).
// 캘린더·색은 목록을 받은 뒤 고른다(cmWanted). 사업영역·담당조직 고르기(일정)는 id로 다시 채운다.
const CM_DRAFT_FIELDS={title:'eventTitle',location:'eventLocation',memo:'eventDescription',startDate:'eventStartDate',startTime:'eventStartTime',endDate:'eventEndDate',endTime:'eventEndTime'};
let cmWanted=null;
function cmApplyWanted(){const want=cmWanted;cmWanted=null;if(!want)return;const sel=document.querySelector('#eventGoogleCalendar');if(want.calendar&&[...sel.options].some(o=>o.value===want.calendar&&!o.disabled)){sel.value=want.calendar;cmGoogleCalendarChanged()}if(want.color){cmRenderColorPresets('#eventGoogleColor',{value:want.color.hex,colorId:want.color.id,touched:true,label:'Google 일정 색상'})}}
function cmDraft(){
  if(cmSaved||!window.KPTUEventCreate?.typed?.())return null;
  const body={};for(const [key,id] of Object.entries(CM_DRAFT_FIELDS))body[key]=document.getElementById(id)?.value||'';
  body.label=(body.title||body.memo||body.location).replace(/\s+/g,' ').trim().slice(0,80);body.files=cmFiles?.files?.().length||0;
  if(cmMode==='task')return {kind:'task',body:{...body,project:cmProject}};
  const color=cmColorValue('#eventGoogleColor');
  return {kind:'event',body:{...body,allDay:!!document.querySelector('#eventAllDay')?.checked,calendar:document.querySelector('#eventGoogleCalendar')?.value||cmWanted?.calendar||'',color:color.touched?{hex:color.hex,id:color.id}:null,orgs:[...(window.__KPTU_SELECTED_EVENT_ORGS__?.()||[])],areas:cmEventAreas()}};
}
function cmFillDraft(kind,body){
  for(const [key,id] of Object.entries(CM_DRAFT_FIELDS)){const el=document.getElementById(id);if(el&&typeof body?.[key]==='string')el.value=body[key]}
  if(kind==='task'){cmMode='task';cmPaintMode();cmSetTaskProject(body.project||'')}
  else{
    const all=document.querySelector('#eventAllDay');if(all)all.checked=!!body.allDay;cmToggleAllDay();cmEndLink?.reset({touched:true});
    window.__KPTU_RESET_EVENT_PICKS__?.(Array.isArray(body.orgs)?body.orgs:[],Array.isArray(body.areas)?body.areas:[]);
    cmWanted={calendar:body.calendar||'',color:body.color||null};
    if(!document.querySelector('#eventGoogleCalendar')?.hasAttribute('aria-busy'))cmApplyWanted();
  }
  document.querySelector('#eventDescription')?.dispatchEvent(new Event('input',{bubbles:true})); // 메모 칸 높이 맞춤(auto-grow)
}
window.KPTUCalendarPlus={draft:cmDraft,saving:cmSaving,fillDraft:cmFillDraft,paint:()=>{},refresh:async()=>true,prepareNewEvent:cmPrepareNewEvent,setTaskProject:cmSetTaskProject,saveGoogle:cmSaveGoogle,savePrefs:()=>{}};
window.__KPTU_CALENDAR_PLUS_READY__=cmInit().catch(e=>{console.warn('calendar plus init',e);return false});
