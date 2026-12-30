import {waitInlineHtml as ciWaitHtml} from './wait-state.js'; // UI-기다림표시통일 2차: 창 상태 줄의 기다림은 글자 없는 회색 칸
import {holdToast as kptuHoldToast,askConfirm as ciAskConfirm} from './small-notice.js'; // UI-작은알림자리: #toast도 위쪽·2초·올려 두면 멈춤(시계 하나)
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {seoulInputValue,seoulDateKey,seoulClock,seoulDayStart,addSeoulDays,toSeoulISO} from './meeting-time.js';
import {linkEventEnd,normalizeTime,paintTimeHint,shiftedEnd} from './time-input.js';
import {googleSaveFailure,unknownRetryText,addressConfirmedText,calendarName,logSaveDetail} from './calendar-save-notice.js';
import {updateBody,createBody,same as ciSameTimes} from './calendar-drag-model.js';
import {clickSlot,allDaySlot,dateSlot,minuteAtY} from './calendar-create-slot.js';
import {word} from './brand/brand.mjs';
import {goneEventError as ciGoneError,goneEvent,seriesReady,seriesWhole as ciWhole} from './calendar-gone.mjs'; // 지워진 일정 판정 한 곳
import {eventAreaRows,syncEventAreas} from './quick-save.js'; // CAL-일정사업영역: 일정의 사업영역 = 사업영역 주요 일정 행
import {loadReportPlans,eventPlan,eventPlanById,setEventPlan,syncEventCopy,dropEventPlan} from './report-plan-data.js'; // BIZ-보고할일정: '보고할 일정' 표시(서버 저장)
import {mountEventFiles,sendEventFilesBehind} from './event-files.js'; // CAL-일정첨부: [메모] 아래 [사진·파일] 칸(원본 Drive + Google 캘린더 첨부)
// 요청 5206번: 반복 칸·범위 묻기·되돌리기(calendar-repeat.js)는 창을 열 때 받는다.
let ciRepeatMod=null,ciRepeatNow=null;const ciRepeatLoad=()=>ciRepeatMod||=import('./calendar-repeat.js').then(mod=>ciRepeatNow=mod).catch(e=>{ciRepeatMod=null;throw e});
const ciMoveIds=new Map();let ciRepeat=null,ciScoped=null,ciFiles=null,ciGoogleAreaRows=null,ciEndLink=null,ciGoogleCurrent=null,ciGoogleSavePending=false,ciGoogleOpenSeq=0,ciGoogleReadySeq=0,ciGoogleOwner=null,ciSaveRequest=null;const ciUncertain=new Map(),ciPendingWrites=new Map();
function ciRuntime(){const rt=window.KPTURuntime;if(!rt?.session||!rt?.api)throw new Error('앱 런타임을 불러오지 못했어요.');return rt}
async function ciGoogleCall(action,{method='GET',body=null,params=null,expectedSessionEpoch=null}={}){const rt=ciRuntime();if(!(await rt.session.ensure()))throw new Error('로그인이 필요합니다.');const u=new URL(rt.config.url+'/functions/v1/google-calendar');if(action)u.searchParams.set('action',action);if(params)Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,String(v)));const d=await rt.api(u.toString(),{method,body,expectedSessionEpoch});if(d?.error)throw new Error(d.error||'Google Calendar 요청 실패');
  // 'cancelled'로 답한 일정도 404·410과 같은 '삭제된 항목' 길(서버 거절과 같은 꼴의 오류로).
  if(action==='event'&&goneEvent(d?.event))throw Object.assign(new Error('Google Calendar 요청 실패 (410)'),{status:400});return d}
function ciPad(n){return String(n).padStart(2,'0')}
function ciLocal(v){return seoulInputValue(v)}
function ciParts(v){return {date:seoulDateKey(v),time:seoulClock(v)}}
function ciMinusDay(v){return seoulDateKey(addSeoulDays(seoulDayStart(v),-1))}
function ciStatus(id,msg,err=false){const e=document.querySelector(id);if(e){e.textContent=msg||'';e.className='status'+(err?' error':'')}}
function ciWait(id){const e=document.querySelector(id);if(e){e.innerHTML=ciWaitHtml();e.className='status'}}
function ciToast(msg){const t=document.querySelector('#toast');if(!t)return;t.textContent=msg;kptuHoldToast(t)}
// UI-Esc로창닫기: the schedule window joins the shared window rule (accessibility-dialog.js): Esc = its ✕ (the same close,
// nothing extra), a small ⋯ menu open inside it closes first (ciMenuDismiss below), Korean input in progress keeps it open.
function ciOpen(id){const m=document.querySelector(id);if(m){const was=m.classList.contains('hidden');m.classList.remove('hidden');m.setAttribute('aria-hidden','false');if(was)window.KPTUA11y?.dialog.activate?.(m,{trigger:document.activeElement,initialFocus:'#ciGoogleClose',onRequestClose:()=>m.querySelector('#ciGoogleClose')?.click()})}}
function ciClose(id){if(id==='#ciGoogleModal'){ciGoogleOpenSeq++;ciSaveRequest=null;ciGoogleSavePending=false;ciFiles?.clear()}const m=document.querySelector(id);if(m?.kptuStep&&!m.classList.contains('hidden')){m.kptuStep();return}/* 앞 일정 위에 담은 것이면 닫기 = 그 일정으로(link-open.js) */if(m){const was=!m.classList.contains('hidden');m.classList.add('hidden');m.setAttribute('aria-hidden','true');if(was)window.KPTUA11y?.dialog.deactivate?.(m)}}
function ciCloseDay(openNext){
  const m=document.querySelector('#calendarDayModal');
  if(!m||m.classList.contains('hidden'))return openNext();
  if(window.KPTUMobileModalHistory)return window.KPTUMobileModalHistory.closeThen(m,openNext);
  m.classList.add('hidden');m.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate?.(m,{restoreFocus:false});openNext();
}
function ciInject(){if(document.querySelector('#ciGoogleModal'))return;document.body.insertAdjacentHTML('beforeend',`<div id="ciGoogleModal" class="modal hidden" data-enter-save aria-hidden="true"><div class="modal-card small-card ci-card"><div class="modal-head"><div><h2 id="ciGoogleHero">일정 수정</h2></div><span class="ci-head-ends"><button id="ciGoogleClose" class="icon-btn" type="button" aria-label="닫기">×</button></span></div><label>캘린더<select id="ciGoogleCalendar" aria-label="캘린더"></select></label><div id="ciGoogleCalendarHint" class="muted"></div><label>제목<input id="ciGoogleTitle" type="text"></label><label class="ci-all"><input id="ciGoogleAllDay" type="checkbox"> 종일</label><div class="ci-date-grid"><label>시작 날짜<input id="ciGoogleStartDate" type="date"></label><label class="ci-gtime">시작 시간<input id="ciGoogleStartTime" type="text" inputmode="numeric" autocomplete="off" placeholder="시간" maxlength="5" data-time-input aria-label="시작 시간"></label><label>종료 날짜<input id="ciGoogleEndDate" type="date"></label><label class="ci-gtime">종료 시간<input id="ciGoogleEndTime" type="text" inputmode="numeric" autocomplete="off" placeholder="시간" maxlength="5" data-time-input aria-label="종료 시간"></label></div><div id="ciGoogleRepeat" class="cal-repeat"><label class="cal-repeat-line">반복<select class="cal-repeat-freq" aria-label="반복" disabled></select></label></div><label>장소<input id="ciGoogleLocation" type="text"></label><div class="calendar-color-field"><span class="calendar-color-label">색상</span><div id="ciGoogleColor" class="calendar-color-presets" aria-label="Google 일정 색상"></div></div><label>내용<textarea data-autogrow id="ciGoogleMemo" rows="5"></textarea></label><div id="ciGoogleFiles"></div><label id="ciGooglePlanRow" class="ci-all ci-plan hidden"><input id="ciGooglePlan" type="checkbox" disabled> 보고할 일정</label><section id="ciGoogleLinks" aria-label="연결" hidden></section><div class="modal-action-footer"><div id="ciGoogleStatus" class="status"></div><div class="ci-actions save-row"><button id="ciGoogleDelete" class="ghost ci-delete" type="button">삭제</button><button id="ciGoogleReport" class="ghost ci-report" type="button">결과 남기기</button><button id="ciGoogleSave" data-enter-save-submit class="primary" type="button">변경사항 저장</button></div></div></div></div>`);document.querySelector('#ciGoogleClose').onclick=()=>void ciAskClose();ciGuardBack();const linkModal=document.querySelector('#ciGoogleModal');linkModal.kptuUnsaved=ciUnsaved;const dropWhenShut=()=>{if(linkModal.classList.contains('hidden'))ciDropLinks()};window.addEventListener('kptu:dialog-closed',e=>{if(e.detail?.modal===linkModal)dropWhenShut()});window.addEventListener('popstate',dropWhenShut);/* 뒤로가기는 mobile-modal-history.js가 먼저 숨긴다 */document.querySelector('#ciGoogleSave').onclick=ciSaveGoogle;document.querySelector('#ciGoogleDelete').onclick=()=>ciDeleteGoogle();document.querySelector('#ciGoogleReport').onclick=ciLeaveReport;document.querySelector('#ciGooglePlan').onchange=ciTogglePlan;document.querySelector('#ciGoogleAllDay').onchange=ciToggleGoogleTime;document.querySelector('#ciGoogleTitle').addEventListener('input',()=>document.querySelector('#ciGoogleHero').textContent=document.querySelector('#ciGoogleTitle').value.trim()||'일정 수정');ciFiles=mountEventFiles(document.querySelector('#ciGoogleFiles'),{isBusy:()=>ciGoogleSavePending,onError:t=>ciStatus('#ciGoogleStatus',t,!!t),onChange:files=>{if(ciGoogleCurrent)ciGoogleCurrent.files=files}});const q=id=>document.querySelector('#ciGoogle'+id);ciEndLink=linkEventEnd({startDate:q('StartDate'),startTime:q('StartTime'),endDate:q('EndDate'),endTime:q('EndTime'),allDay:q('AllDay')})}
function ciToggleGoogleTime(){const on=document.querySelector('#ciGoogleAllDay').checked;document.querySelectorAll('.ci-gtime').forEach(x=>x.classList.toggle('hidden',on))}
function ciGoogleDisplayColor(e){const state=window.__KPTU_GOOGLE_STATE__||{},cal=state.calendars?.find(x=>x.id===e?.calendarId);return e?.color||state.colors?.[e?.calendarId]||cal?.backgroundColor||'#4285f4'}
// 요청 3791 MU2-7(사용자 확정 12/08, 메뉴 규칙 MN3 '항목 1개짜리 ⋯ 없음'): 옛 머리줄 ⋯ [일정 삭제] 하나짜리 메뉴를 없애고 창 아래 줄 왼쪽 끝 [삭제](.ci-delete, UI-창아래버튼통일 자리)로.
function ciPopulateGoogleCalendars(event){
  const sel=document.querySelector('#ciGoogleCalendar'),state=window.__KPTU_GOOGLE_STATE__||{};
  const rows=(state.calendars||[]).filter(c=>['owner','writer'].includes(c.accessRole)).map(c=>({...c,choiceId:event.calendarId==='primary'&&c.primary?'primary':c.id}));
  sel.replaceChildren(...rows.map(c=>new Option((c.summary||c.id)+(c.primary?' (기본)':''),c.choiceId)));
  if(!rows.some(c=>c.choiceId===event.calendarId)){
    const current=state.calendars?.find(c=>c.id===event.calendarId),option=new Option(current?.summary||'현재 캘린더',event.calendarId);
    option.disabled=true;sel.prepend(option);
  }
  sel.value=event.calendarId;sel.disabled=(!!event.recurring&&!ciWhole(event))||!rows.length;
  // UI-전수디자인점검 F18: 캘린더 목록을 아직 못 받았으면(빈 목록) '쓰기 가능한 캘린더가 없습니다'를 띄우지 않는다. 목록을 받았는데 쓸 수 있는 것이 없을 때만.
  document.querySelector('#ciGoogleCalendarHint').textContent=event.recurring&&!ciWhole(event)?'반복 일정은 Google 캘린더에서 옮겨 주세요':!rows.length&&(state.calendars||[]).length?'쓰기 가능한 캘린더가 없어요.':'';
}
let ciGoogleGoneSeq=-1;
// 저장된 일정이 있어야 되는 아래 줄 버튼([삭제]·[결과 남기기])의 잠금은 여기 한 곳. 읽는 동안·저장 중에는 [변경사항 저장]과 같이 잠가,
// 누른 것이 말없이 버려지지 않게 한다(눌리는 모양인데 아무 일도 안 하는 버튼을 두지 않는다).
function ciLockEventActions(off){for(const id of ['#ciGoogleDelete','#ciGoogleReport'])document.querySelector(id).disabled=off}
function ciGoneEvent(eventId,calendarId){ciGoogleGoneSeq=ciGoogleOpenSeq;ciStatus('#ciGoogleStatus','삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.',true);document.querySelector('#ciGoogleSave').disabled=true;ciLockEventActions(true);window.KPTUCalendarPersistence?.forget?.(eventId,calendarId)}
// 일정 창의 칸 채우기는 여기 한 곳. 창을 열 때 한 번(달력이 이미 아는 일정이면 그 값, 모르면 빈칸 — 앞 일정의 값을 남기지 않는다), 자세한 값을 읽어 온 뒤 한 번.
// ciFilled = 창이 채워 둔 값. 지금 값이 이것과 다른 칸은 읽는 사이 사용자가 만진 칸이라 읽어 온 값으로 덮지 않고, 읽어 온 값은 '바뀌지 않음'의 기준으로만 남긴다
// (그래야 저장·'저장하지 않고 닫을까요' 물음이 그 수정을 안다).
let ciFilled=null;
const CI_DRAFT_IDS=['ciGoogleCalendar','ciGoogleTitle','ciGoogleMemo','ciGoogleLocation','ciGoogleStartDate','ciGoogleStartTime','ciGoogleEndDate','ciGoogleEndTime'];
function ciValuesOf(e){
  const text=v=>String(v||'').replace(/\r\n?/g,'\n'),line=v=>text(v).replace(/\n/g,''),s=e&&!e.allDay?ciParts(e.start):{date:e?.start||'',time:''},en=e&&!e.allDay?ciParts(e.end):{date:e?ciMinusDay(e.end):'',time:''}; // 칸이 실제로 갖는 글 모양(한 줄 칸은 줄바꿈 없음)으로
  return {ciGoogleTitle:line(e?.title),ciGoogleMemo:text(e?.description),ciGoogleLocation:line(e?.location),ciGoogleAllDay:!!e?.allDay,ciGoogleStartDate:s.date,ciGoogleStartTime:s.time,ciGoogleEndDate:en.date,ciGoogleEndTime:en.time};
}
function ciFill(e,{opening=false}={}){
  const el=id=>document.getElementById(id),next=ciValuesOf(e),was=opening?null:ciFilled,at=id=>id==='ciGoogleAllDay'?'checked':'value',kept=[];
  for(const [id,value] of Object.entries(next)){const box=el(id),key=at(id);if(was&&box[key]!==was[id]){kept.push(id);continue}if(box[key]!==value)box[key]=value;if(key==='value'&&id.endsWith('Time'))paintTimeHint(box,false)}
  // 때를 모르는 채 연 창에서 시작만 고쳤으면 끝은 읽어 온 일정의 길이대로 따라간다(직접 정한 끝은 그대로).
  if(was&&!was.ciGoogleStartDate&&!next.ciGoogleAllDay&&!ciEndLink.touched()&&kept.some(id=>id.startsWith('ciGoogleStart'))){
    const time=normalizeTime(el('ciGoogleStartTime').value);
    if(time&&el('ciGoogleStartDate').value){const end=shiftedEnd(el('ciGoogleStartDate').value,time,Date.parse(e.end)-Date.parse(e.start));el('ciGoogleEndDate').value=end.date;el('ciGoogleEndTime').value=end.time}
  }
  ciEndLink.reset({touched:!!e});ciToggleGoogleTime();
  document.querySelector('#ciGoogleHero').textContent=e?.title||'일정 수정';
  const colors=window.KPTUCalendarColors,picked=was&&colors?.value?.('#ciGoogleColor')?.touched;
  if(!picked)colors?.render?.('#ciGoogleColor',{value:ciGoogleDisplayColor(e),colorId:e?.colorId||null,touched:false,label:'Google 일정 색상'});
  ciFilled={...next,color:picked?was.color:colors?.value?.('#ciGoogleColor')};
}
// 담당조직·사업영역 줄도 같다: 열 때는 달력이 아는 담당조직(사업영역은 읽은 뒤에 고를 수 있다), 읽은 뒤에는 그사이 고른 담당조직을 지킨다.
function ciFillPicks(orgs,areas,{opening=false}={}){
  const key=ids=>JSON.stringify([...new Set(ids||[])].sort()),now=window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__?.(),mine=!opening&&ciPicksFilled()&&now&&key(now)!==key(window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__);
  window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__=[...orgs];window.__KPTU_GOOGLE_EDIT_AREAS_PENDING__=areas;
  window.__KPTU_EDIT_GOOGLE_ORGS__?.(mine?now:orgs,{areas});
}
async function ciOpenGoogle(eventId,calendarId,{fresh=false,fallback=null}={}){
  const seq=++ciGoogleOpenSeq,owner=window.KPTURuntime?.session?.read?.()?.user?.id,epoch=ciRuntime().session.epoch();ciSaveRequest=null;ciGoogleSavePending=false;const pending=ciPendingWrites.get(ciUncertainKey(eventId,calendarId));
  ciGoogleOwner=owner;
  const active=()=>seq===ciGoogleOpenSeq&&epoch===ciRuntime().session.epoch()&&owner===window.KPTURuntime?.session?.read?.()?.user?.id&&!document.querySelector('#ciGoogleModal').classList.contains('hidden');
  ciInject();ciGoogleCurrent=null;ciLoadedDraft=null;ciGoogleAreaRows=null;ciPaintPlan(null);ciFiles?.hide();const repeatHost=document.querySelector('#ciGoogleRepeat'),listed=ciFindEvent(eventId,calendarId),known=listed||fallback,repeatHold=()=>{const h=ciRepeatNow?.seriesHold(eventId,listed,window.__KPTU_GOOGLE_EVENTS__);ciRepeat?.wait(h);repeatHost.toggleAttribute('data-hold',h?h.hold:!!listed?.recurring)},repeatReady=ciRepeatLoad().then(mod=>{if(ciRepeat)return;ciRepeat=mod.mountRepeat(repeatHost,{startDate:()=>document.querySelector('#ciGoogleStartDate').value});repeatHold()}).catch(()=>{});ciFill(known,{opening:true});ciFillPicks(known?.organizationIds||[],null,{opening:true});repeatHold();ciOpen('#ciGoogleModal');void ciShowLinks(eventId,calendarId,active);ciWait('#ciGoogleStatus');
  const save=document.querySelector('#ciGoogleSave');save.disabled=true;save.textContent='변경사항 저장';save.removeAttribute('aria-busy');ciLockEventActions(true);document.querySelector('#ciGoogleCalendar').disabled=true;
  try{
    ciRuntime();if(!owner)throw new Error('로그인이 필요합니다.');
    const cached=(window.__KPTU_GOOGLE_EVENTS__||[]).find(e=>e.id===eventId&&(!calendarId||e.calendarId===calendarId));
    let d,readFailed=false;
    // CAL-저장본먼저: an event shown from this device's saved copy is read again before editing.
    const latest=!window.KPTUCalendarPersistence?.fromCopy?.();
    // Google may still answer a read by ID for an event deleted elsewhere, so the shown range is read again as well: gone there = deleted.
    // Saving waits for that answer.
    const confirmed=latest?null:(window.KPTUCalendarPersistence?.confirm?.(eventId,calendarId)||Promise.resolve('unknown')).catch(()=>'unknown');
    try{d=!fresh&&latest&&cached&&typeof cached.recurring==='boolean'&&!(cached.recurring&&seriesReady(cached))?{event:cached}:await ciGoogleCall('event',{expectedSessionEpoch:epoch,params:{eventId,calendarId}})}catch(e){if(ciGoneError(e)){if(active()){ciGoneEvent(eventId,calendarId)}return}if(!fallback)throw e;d={event:fallback};readFailed=true}
    if(!active())return;
    if(d.eventColors)window.__KPTU_GOOGLE_STATE__={...(window.__KPTU_GOOGLE_STATE__||{}),eventColors:d.eventColors};
    ciGoogleCurrent=d.event;const e=ciGoogleCurrent;
    if(!e?.id)throw new Error('Google 일정을 확인하지 못했어요.');
    // BIZ-보고할일정: 이 일정의 '보고할 일정' 칸. 읽어 둔 값이 있으면 바로, 없으면 읽은 뒤에 보인다(서버에 표가 없으면 숨긴 채). Google에서 읽은 일정이면 줄의 제목·날짜 사본도 맞춘다.
    ciFiles?.show(e); // CAL-일정첨부: 이 일정의 첨부(서버가 files 칸을 답할 때만 칸이 보인다)
    ciPaintPlan(e);void loadReportPlans().then(()=>{if(!active()||ciGoogleCurrent!==e)return;ciPaintPlan(e);if(!readFailed)void syncEventCopy(e).catch(()=>{})}).catch(()=>{});
    ciPopulateGoogleCalendars(e);
    ciFill(e);ciFilled.ciGoogleCalendar=document.querySelector('#ciGoogleCalendar').value;
    // 반복 칸(묶음째 수정할 수 없으면 보이기만). 아직 받는 중이면 아래에서 — 제목·시간 칸은 기다리지 않고 바로 채워 그사이 고친 글을 덮지 않는다.
    const repeatShown=!!ciRepeat,showRepeat=()=>{ciRepeat?.show(e,seriesReady(e)&&(!e.recurring||ciWhole(e)));ciFilled.repeat=ciRepeat?.draft()};if(repeatShown)showRepeat();
    // CAL-일정사업영역: 이 일정에 걸린 사업영역(주요 일정 행)을 읽는다. 읽지 못하면(null) 사업영역 줄만 누를 수 없고 저장은 사업영역을 건드리지 않는다.
    ciGoogleAreaRows=null;const areaRead=eventAreaRows(e.id,ciRuntime(),{expectedSessionEpoch:epoch,seriesId:e.recurringEventId}).catch(()=>null);
    if(window.__KPTU_SUBORGANIZATIONS_READY__)await window.__KPTU_SUBORGANIZATIONS_READY__;
    const areaRows=await areaRead;await repeatReady;
    if(!active())return;
    if(!repeatShown)showRepeat();
    ciGoogleAreaRows=areaRows;const areaIds=areaRows?[...new Set(areaRows.map(x=>x.project_id))]:null;
    ciFillPicks(e.organizationIds||[],areaIds);if(pending){ciWait('#ciGoogleStatus');await pending.done;if(!active())return;}if(confirmed){ciWait('#ciGoogleStatus');const r=await confirmed;if(!active())return;if(r==='gone'){ciGoneEvent(eventId,calendarId);return}}if(ciGoogleGoneSeq===seq)return {seq,readFailed};ciGoogleReadySeq=seq;ciStatus('#ciGoogleStatus','');document.querySelector('#ciGoogleSave').disabled=ciGoogleSavePending;ciLockEventActions(ciGoogleSavePending);
    if(ciLinkMe?.ref===e.id&&e.calendarId)ciLinkMe.calendar=e.calendarId;
    ciFilled.color??=window.KPTUCalendarColors?.value?.('#ciGoogleColor'); // 색 칸 모듈이 늦게 왔으면 지금 값이 기준
    ciLoadedDraft=ciDraft(false,ciFilled); // LINK: 읽어 온 값(채운 값)이 '바뀌지 않음'의 기준 — 읽는 사이 고친 것도 바뀐 것이다
    return {seq,readFailed};
  }catch(e){if(active())ciStatus('#ciGoogleStatus',e.message||String(e),true)}
}
// LINK(요청 4325): 일정 창의 '연결' 줄(공용 link-line.js). 일정 칸들과 따로 저장되고, 못 받아도 일정 수정은 그대로.
// 창이 뜨는 그때 자리를 잡고(style.css #ciGoogleLinks), 창이 어떤 길로 닫히든(뒤로·×·저장·삭제) 한 곳에서 뗀다.
let ciLinkLine=null,ciLinkMe=null,ciLoadedDraft=null;
function ciDropLinks(){const host=document.querySelector('#ciGoogleLinks');ciLoadedDraft=null;if(!host)return;if(ciLinkLine)ciLinkLine.detachLinkLine(host);host.hidden=true}
async function ciShowLinks(eventId,calendarId,active){
  const m=document.querySelector('#ciGoogleModal'),host=m.querySelector('#ciGoogleLinks'),me=ciLinkMe={type:'event',ref:eventId,calendar:calendarId||'primary'};
  m.kptuReopen=()=>window.KPTUCalendarEvents.open(me.ref,me.calendar,{history:true}); // 연결로 다른 화면에 갔다 돌아올 때(link-open.js)
  host.hidden=false;
  try{
    ciLinkLine||=await import('./link-line.js');
    if(active())ciLinkLine.mountLinkLine(host,{me,title:document.querySelector('#ciGoogleTitle').value,from:{kind:'event',back:m.kptuReopen}});
  }catch{if(active())host.hidden=true}
}
// 기능 점검 12/28: 메모·제목·때를 고친 채 ✕·Esc·뒤로가기 = 묻지 않고 버려졌다 → 공용 물음(mobile-modal-history.js guard) 하나로. 고친 것이 없으면 묻지 않는다.
function ciChanged(){return !!ciGoogleCurrent&&!ciGoogleSavePending&&ciLoadedDraft!==null&&(ciDraft(false)!==ciLoadedDraft||ciPicksChanged(ciGoogleCurrent))}
function ciShut(){ciGoogleOpenSeq++;ciGoogleCurrent=null;ciClose('#ciGoogleModal')}
let ciCloseGuard=null;
function ciGuardBack(){const m=document.querySelector('#ciGoogleModal'),make=window.KPTUMobileModalHistory?.guard;if(m&&make)ciCloseGuard||=make(m,{dirty:ciChanged,close:ciShut,ask:()=>ciAskConfirm(m.querySelector('#ciGoogleClose'),{text:'쓰던 내용을 저장하지 않고 닫을까요?',ok:'닫기',cancel:'계속 쓰기',danger:true})})}
function ciAskClose(){ciGuardBack();return ciCloseGuard?ciCloseGuard():ciShut()}
// 저장하지 않은 수정이 있나(link-open.js가 이 창을 닫거나 다른 일정으로 바꾸기 전에 묻는다). 있으면 이 창 안에도 적는다.
function ciUnsaved(){
  if(!ciGoogleCurrent||ciLoadedDraft===null||(ciDraft(false)===ciLoadedDraft&&!ciPicksChanged(ciGoogleCurrent)))return false;
  ciStatus('#ciGoogleStatus','수정한 내용을 먼저 저장해 주세요.',true);return true;
}
function ciDraft(picks=true,base=null){
  const now=base||{...Object.fromEntries(CI_DRAFT_IDS.map(id=>[id,document.getElementById(id).value])),ciGoogleAllDay:document.getElementById('ciGoogleAllDay').checked,color:window.KPTUCalendarColors?.value?.('#ciGoogleColor'),repeat:ciRepeat?.draft()};
  return JSON.stringify([...CI_DRAFT_IDS,'ciGoogleAllDay','color','repeat'].map(k=>now[k]).concat(picks?[ciPicks()]:[]));
}
// 이 일정의 담당조직·사업영역. 고르는 칸(suborganizations.js)은 창보다 늦게 올 수 있다: 이 일정으로 채우기 전에는 읽어 온 값이 곧 고른 값이다
// (늦게 채워진 것을 '저장 누른 뒤 고친 것'으로 보거나, 비어 있거나 앞 일정 것인 칸을 저장하지 않게 — 이슈 5490번).
const ciPicksFilled=()=>window.__KPTU_GOOGLE_EDIT_ORGS_FILLED__===window.__KPTU_GOOGLE_EDIT_ORGS_PENDING__;
const ciPickedOrgs=e=>(ciPicksFilled()&&window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__?.())||e?.organizationIds||[];
function ciPicks(){
  const sorted=ids=>[...new Set(ids)].sort(),areas=ciPicksFilled()&&window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__?window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__():ciGoogleAreaRows?.map(x=>x.project_id);
  return [sorted(ciPickedOrgs(ciGoogleCurrent)),areas?sorted(areas):null];
}
// 조직·사업영역 고르기는 창보다 늦게 채워질 수 있어, 이 일정으로 채운 뒤에만(…FILLED__, suborganizations.js) 읽어 온 값과 견준다. 모두 해제한 것도 바뀐 것이다.
function ciPicksChanged(e){
  if(!ciPicksFilled())return false;
  const same=(now,was)=>!Array.isArray(now)||JSON.stringify([...new Set(now)].sort())===JSON.stringify([...new Set(was)].sort());
  return !same(window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__?.(),e.organizationIds||[])||!same(window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__?.(),(ciGoogleAreaRows||[]).map(x=>x.project_id));
}
const ciSameSession=r=>r.owner===ciRuntime().session.read()?.user?.id&&r.epoch===ciRuntime().session.epoch();
const ciSaveActive=r=>ciSaveRequest===r&&ciSameSession(r)&&r.seq===ciGoogleOpenSeq&&ciGoogleCurrent===r.current&&!document.querySelector('#ciGoogleModal').classList.contains('hidden');
const ciUncertainKey=(id,calendar)=>JSON.stringify([ciRuntime().session.epoch(),ciRuntime().session.read()?.user?.id,id,calendar]);
function ciAcceptAddress(r,event,{preserveSelection=false}={}){
  const selected=document.querySelector('#ciGoogleCalendar').value;
  ciGoogleCurrent=r.current={...r.current,...event};ciPopulateGoogleCalendars(ciGoogleCurrent);
  // The verified address is the baseline; a new selection made during the request is still a draft.
  if((preserveSelection||selected!==r.selected)&&[...document.querySelector('#ciGoogleCalendar').options].some(o=>o.value===selected&&!o.disabled))document.querySelector('#ciGoogleCalendar').value=selected;
}
async function ciSaveGoogle(){
  if(!ciGoogleCurrent||ciGoogleSavePending||ciGoogleReadySeq!==ciGoogleOpenSeq)return;
  const current=ciGoogleCurrent,areaRows=ciGoogleAreaRows,areas=areaRows&&ciPicksFilled()?window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__?.()??null:null,r={current,seq:ciGoogleOpenSeq,owner:ciRuntime().session.read()?.user?.id,epoch:ciRuntime().session.epoch(),draft:ciDraft(),selected:document.querySelector('#ciGoogleCalendar').value};
  const title=document.querySelector('#ciGoogleTitle').value.trim(),allDay=document.querySelector('#ciGoogleAllDay').checked,startDate=document.querySelector('#ciGoogleStartDate').value,endDate=document.querySelector('#ciGoogleEndDate').value;
  if(!title){document.querySelector('#ciGoogleTitle')?.focus();return ciStatus('#ciGoogleStatus','제목을 입력해 주세요.',true)} // 요청 4386 E(11번과 같은 종류): 커서를 제목 칸으로
  if(!startDate||!endDate)return ciStatus('#ciGoogleStatus','시작 날짜와 종료 날짜를 입력해 주세요.',true);
  const body={action:'update-event',calendar_id:current.calendarId,event_id:current.id,title,memo:document.querySelector('#ciGoogleMemo').value,location:document.querySelector('#ciGoogleLocation').value,all_day:allDay,start_date:startDate,end_date:endDate},color=window.KPTUCalendarColors?.value?.('#ciGoogleColor');
  if(!current.recurring&&r.selected&&r.selected!==current.calendarId)body.target_calendar_id=r.selected;
  if(color?.touched)body.color_hex=color.hex;
  if(!allDay){const st=document.querySelector('#ciGoogleStartTime').value,et=document.querySelector('#ciGoogleEndTime').value;if(!st||!et)return ciStatus('#ciGoogleStatus','시작 시간과 종료 시간을 입력해 주세요.',true);const sn=normalizeTime(st),en=normalizeTime(et);if(!sn||!en)return ciStatus('#ciGoogleStatus','시작·종료 시간을 확인해 주세요. 예: 0930 → 09:30',true);const s=new Date(toSeoulISO(startDate+'T'+sn)),e=new Date(toSeoulISO(endDate+'T'+en));if(e<=s)return ciStatus('#ciGoogleStatus','종료 시각은 시작 시각보다 뒤여야 합니다.',true);body.start_iso=s.toISOString();body.end_iso=e.toISOString()}
  body.organization_ids=[...ciPickedOrgs(current)];
  // 반복 일정은 저장 때 한 번 범위를 묻는다(취소 = 보내지 않음).
  const repeatProblem=ciRepeat?.problem();if(repeatProblem)return ciStatus('#ciGoogleStatus',repeatProblem,true);
  const rule=ciRepeat?.value();let scoped=false;
  if(ciWhole(current)||(!current.recurring&&rule)){
    const plan=await (await ciRepeatLoad()).scopeForSave({current,rule,selected:r.selected,body,anchor:document.querySelector('#ciGoogleSave'),whole:ciWhole(current)});
    if(!plan||ciGoogleCurrent!==current||ciGoogleSavePending||r.seq!==ciGoogleOpenSeq)return;
    if(plan.error)return ciStatus('#ciGoogleStatus',plan.error,true);
    scoped=true;
  }
  // 같은 내용을 다시 보내면 같은 요청 번호로(서버가 한 번만 적용).
  if(scoped){const sent=JSON.stringify([current.id,body]);if(ciScoped?.sent!==sent)ciScoped={sent,id:crypto.randomUUID()};body.request_id=ciScoped.id}
  const b=document.querySelector('#ciGoogleSave'),label=b.textContent,key=ciUncertainKey(current.id,current.calendarId);r.done=new Promise(resolve=>{r.finish=resolve});ciPendingWrites.set(key,r);ciSaveRequest=r;ciGoogleSavePending=true;b.disabled=true;b.textContent='저장 중…';b.setAttribute('aria-busy','true');ciLockEventActions(true);ciStatus('#ciGoogleStatus','Google Calendar에 저장 중…');
  let dispatched=false,verified=false,checking=false;
  try{
    const uncertain=ciUncertain.get(key);
    if(uncertain){checking=true;
      // A lost move response may already have changed the address. Check the destination first.
      let d;
      if(uncertain.target){try{d=await ciGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:current.id,calendarId:uncertain.target}})}catch(e){if(!ciSaveActive(r))return;if(e?.status!==400&&e?.status!==404)throw e}}
      if(!ciSaveActive(r))return;
      if(!d)d=await ciGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:current.id,calendarId:uncertain.source}});
      if(!ciSaveActive(r))return;
      if(d?.event?.id!==current.id||![uncertain.source,uncertain.target].filter(Boolean).includes(d.event.calendarId))throw new Error('앞선 저장 결과를 확인하지 못했어요.');
      ciAcceptAddress(r,d.event,{preserveSelection:true});ciUncertain.delete(key);
      body.calendar_id=d.event.calendarId;
      if(body.target_calendar_id===body.calendar_id)delete body.target_calendar_id;
      // Only the address is confirmed here; nothing was written. The next click sends the draft once.
      ciStatus('#ciGoogleStatus',addressConfirmedText(calendarName(d.event.calendarId),label),true);return;
    }
    if(!ciSaveActive(r))return;
    dispatched=true;if(!scoped)ciUncertain.set(key,{source:body.calendar_id,target:body.target_calendar_id||null});const result=await ciGoogleCall('',{method:'POST',body,expectedSessionEpoch:r.epoch});
    if(!ciSaveActive(r))return;
    if(scoped){verified=await ciScopedSaved(r,result,{body,areas,areaRows,title,allDay,startDate});return}
    const destination=body.target_calendar_id||body.calendar_id;
    if(typeof result?.event?.id!=='string'||result.event.id!==current.id||result.event.calendarId!==destination)throw new Error('일정 저장 결과를 확인하지 못했어요.');
    if(result.partial_failure&&result.moved){
      verified=true;ciUncertain.delete(key);ciAcceptAddress(r,result.event);let readFailed=false;
      try{
        const fresh=await ciGoogleCall('event',{expectedSessionEpoch:r.epoch,params:{eventId:result.event.id,calendarId:result.event.calendarId}});if(!ciSaveActive(r))return;
        if(fresh?.event?.id!==current.id||fresh.event.calendarId!==destination)throw new Error('이동한 일정 조회 결과를 확인하지 못했어요.');
        ciAcceptAddress(r,fresh.event);
      }catch{if(!ciSaveActive(r))return;readFailed=true}
      if(!ciSaveActive(r))return;
      ciStatus('#ciGoogleStatus',(result.message||'일정은 옮겨졌지만 일부 저장을 확인하지 못했어요.')+(readFailed?' 최신 내용도 불러오지 못했어요. 확인된 이동 위치와 수정 입력은 유지했어요.':' 수정 입력은 유지했습니다. 확인한 뒤 저장해 주세요.'),true);
      try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return;
    }
    if(result.ok!==true)throw new Error(result.message||'일정 저장 결과를 확인하지 못했어요.');
    verified=true;ciUncertain.delete(key);const unchanged=r.draft===ciDraft();ciAcceptAddress(r,result.event);window.KPTUCalendarPersistence?.put?.(result.event,current.calendarId);void syncEventCopy(result.event).catch(()=>{});
    // normEvent always returns location; a different value means the server did not store the new place.
    if(typeof result.event.location==='string'&&result.event.location!==body.location){ciStatus('#ciGoogleStatus','일정은 저장했어요. 장소 저장은 확인하지 못했어요. 장소와 수정 입력은 유지했어요. 확인한 뒤 다시 저장해 주세요.',true);try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return}
    // CAL-일정사업영역: 고른 사업영역과 주요 일정 행을 맞춘다(새로 고른 곳은 행 추가, 뺀 곳은 그 행만 삭제). 실패하면 창을 열어 둔 채 다시 저장하게 한다.
    if(areas&&areaRows){try{await syncEventAreas({had:areaRows,next:areas,title,start_at:allDay?toSeoulISO(startDate+'T00:00'):body.start_iso,notes:body.memo.trim()||null,google_calendar_id:result.event.calendarId,google_event_id:current.id,created_by:r.owner,expectedSessionEpoch:r.epoch},ciRuntime())}catch(e){if(!ciSaveActive(r))return;ciStatus('#ciGoogleStatus',word('일정은 저장했어요. 사업영역 연결을 저장하지 못했어요. 다시 저장해 주세요. ')+(e?.message||''),true);try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{}return}if(!ciSaveActive(r))return}
    // CAL-일정첨부: 일정이 저장됐으니 고른 파일은 창을 닫은 뒤 뒤에서 올린다(UX-먼저묻고뒤에처리). 파일은 탭 메모리만.
    {const w=ciFiles?.settled?.();if(w)await w} // STAB-갈래4흔들림: 고른 파일의 같은 파일 찾기가 끝난 뒤에 읽는다
    const picked=ciFiles?.chosen()||[];if(picked.length){ciFiles.clear();void sendEventFilesBehind({calendarId:result.event.calendarId,eventId:current.id,files:picked})}
    let closedSeq=null;if(unchanged){b.disabled=false;b.textContent=label;b.removeAttribute('aria-busy');ciLockEventActions(false);ciClose('#ciGoogleModal');ciGoogleCurrent=null;closedSeq=ciGoogleOpenSeq}else ciStatus('#ciGoogleStatus','보낸 내용은 저장했어요. 이후 수정한 내용은 아직 저장하지 않았어요.');
    try{await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()}catch{if(ciSameSession(r)&&closedSeq===ciGoogleOpenSeq)ciToast('일정은 저장했습니다. 목록을 최신화해 주세요.');return}
    if(ciSameSession(r)&&closedSeq===ciGoogleOpenSeq)ciToast('Google 일정을 수정했습니다.');
  }catch(e){
    if(!ciSaveActive(r))return;
    const f=checking?{kind:'unknown',detail:String(e?.message||e),text:'앞선 저장 결과를 아직 확인하지 못했어요. 입력은 유지했어요.'}:googleSaveFailure(e);logSaveDetail(f.detail);
    // A rejected write changed nothing, so the next click saves directly instead of re-checking the address.
    if(dispatched&&!verified&&!scoped){if(f.kind==='rejected')ciUncertain.delete(key);else ciUncertain.set(key,{source:body.calendar_id,target:body.target_calendar_id||null})}
    ciStatus('#ciGoogleStatus',f.text+(f.kind==='unknown'?unknownRetryText(label):''),true)
  }
  finally{if(ciPendingWrites.get(key)===r)ciPendingWrites.delete(key);r.finish();if(ciSaveRequest===r){ciSaveRequest=null;ciGoogleSavePending=false;if(ciSameSession(r)&&r.seq===ciGoogleOpenSeq){const ready=!!ciGoogleCurrent&&ciGoogleReadySeq===ciGoogleOpenSeq;b.disabled=!ready;b.textContent=label;b.removeAttribute('aria-busy');ciLockEventActions(!ready)}}}
}
async function ciScopedSaved(r,result,x){
  return (await ciRepeatLoad()).finishScoped({...x,r,result,runtime:ciRuntime(),status:t=>ciStatus('#ciGoogleStatus',t,true),active:()=>ciSaveActive(r),same:()=>ciSameSession(r),close:()=>{ciScoped=null;ciClose('#ciGoogleModal');ciGoogleCurrent=null},files:ciFiles,done:ciDone});
}
async function ciDone(text,calendarId,undo,epoch,{deleted=false}={}){
  if(!undo)return ciToast(text);
  try{(await ciRepeatLoad()).doneNotice({call:ciGoogleCall,toast:ciToast,text,calendarId,undo,epoch,deleted})}catch{ciToast(text)}
}
async function ciUndoSeries(calendarId,undo,epoch=null){try{return await (await ciRepeatLoad()).undoSeries(ciGoogleCall,calendarId,undo,epoch)}catch{return {status:'failed',message:'되돌리지 못했어요.'}}}
const ciAskRemove=(e,anchor)=>ciRepeatLoad().then(m=>m.askRemove(e,anchor)).catch(()=>{ciToast('불러오지 못했어요');return null});
// MTG-사업보고 7단계: 일정 창 [결과 남기기] → 칸 고르기 → 일정 제목·시작·장소가 채워진 사업 보고 입력 창. 같은 날·같은 이름이 이미 있으면 먼저 묻는다(team.js KPTUReportEntry).
// BIZ-보고할일정: 어느 일정에서 왔는지(event)를 같이 넘겨, 저장할 때 보고 줄에 일정 id가 이어져 남는다(team.js saveMeeting).
async function ciLeaveReport(){
  const e=ciGoogleCurrent;if(!e?.id||ciGoogleSavePending||document.querySelector('#ciGoogleSave')?.disabled)return;
  const when=e.allDay?{date:String(e.start).slice(0,10)}:(()=>{const p=ciParts(e.start);return {at:`${p.date}T${p.time}`}})();
  const trigger=document.querySelector('#ciGoogleReport');
  try{
    await window.KPTUViewLoader?.prepare?.('meetings');
    if(!window.KPTUReportEntry)throw new Error('missing');
    ciGoogleOpenSeq++;ciGoogleCurrent=null;ciClose('#ciGoogleModal');
    await window.KPTUReportEntry.open({name:e.title||'',...when,location:e.location||'',trigger:document.activeElement===trigger?document.body:document.activeElement,dedupe:true,event:{id:e.id,calendarId:e.calendarId||'primary'}});
  }catch(err){console.error('calendar report',err);ciStatus('#ciGoogleStatus',word('사업 보고 입력 창을 열지 못했어요. 다시 시도해 주세요.'),true)}
}
// BIZ-보고할일정 PR A(설계 docs/design/biz-report-plan-link.md 4-2·4-3): 일정 창 '보고할 일정' 칸과 달력 메뉴 [보고할 일정]이 쓰는 길.
// 누르면 바로 서버에 저장한다([변경사항 저장]과 따로 — Google 일정은 건드리지 않는다). 끔은 그 일정 하나만 끄고, 같은 이름의 다른 일정은 기억을 따른다.
// 서버에 표가 없거나 아직 못 읽었으면 칸·메뉴 항목을 두지 않는다(지금 그대로).
const CI_PLAN_FAIL='보고할 일정 표시를 저장하지 못했어요. 다시 눌러 주세요.';
function ciPaintPlan(e){const row=document.querySelector('#ciGooglePlanRow'),box=document.querySelector('#ciGooglePlan');if(!row||!box)return;const plan=e?eventPlan(e):null;row.classList.toggle('hidden',!plan);box.disabled=!plan;box.checked=!!plan?.on}
async function ciTogglePlan(){
  const box=document.querySelector('#ciGooglePlan'),status=document.querySelector('#ciGoogleStatus'),e=ciGoogleCurrent,seq=ciGoogleOpenSeq;if(!box||!e?.id)return;
  const on=box.checked;box.disabled=true;
  try{await setEventPlan(e,on);if(seq===ciGoogleOpenSeq&&status?.textContent===CI_PLAN_FAIL)ciStatus('#ciGoogleStatus','')}
  catch(err){console.warn('report plan save failed',err?.message||err);if(seq===ciGoogleOpenSeq)ciStatus('#ciGoogleStatus',CI_PLAN_FAIL,true)}
  finally{if(ciGoogleCurrent?.id===e.id)ciPaintPlan(ciGoogleCurrent)}
}
// 달력이 읽어 둔 일정에서 찾는다(캘린더를 'primary'와 실제 주소 두 이름으로 부를 수 있어, 못 찾으면 일정 id만으로 한 번 더).
function ciFindEvent(eventId,calendarId){const list=window.__KPTU_GOOGLE_EVENTS__||[];return list.find(e=>e.id===eventId&&(!calendarId||(e.calendarId||'primary')===calendarId))||list.find(e=>e.id===eventId)||null}
// 메뉴가 열릴 때: {on} | null(항목 없음). 아직 못 읽었으면 다음에 열 때를 위해 읽어 둔다.
function ciPlanOf(eventId,calendarId){const id=String(eventId||''),e=ciFindEvent(id,calendarId),plan=e?eventPlan(e):eventPlanById(id);if(!plan)void loadReportPlans().catch(()=>{});return plan}
async function ciSetPlan(eventId,calendarId,on){
  const id=String(eventId||'');if(!id)return false;
  try{
    let e=ciFindEvent(id,calendarId);
    if(!e)e=(await ciGoogleCall('event',{params:{eventId:id,calendarId:calendarId||'primary'}}))?.event;
    if(e?.id!==id)throw new Error('Google 일정을 확인하지 못했어요.');
    const saved=await setEventPlan(e,!!on);ciToast(saved.on?'보고할 일정으로 표시했어요.':'보고할 일정 표시를 껐어요.');
    if(ciGoogleCurrent?.id===id)ciPaintPlan(ciGoogleCurrent);
    return true;
  }catch(err){console.warn('report plan save failed',err?.message||err);ciToast('보고할 일정 표시를 저장하지 못했어요.');return false}
}
function ciRemoved(d){if(d?.ok===false){window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});throw new Error(d.message||'삭제 결과를 확인하지 못했어요.')}}
async function ciDeleteGoogle(){if(!ciGoogleCurrent)return;const e=ciGoogleCurrent,extra=await ciAskRemove(e,document.activeElement);if(!extra||ciGoogleCurrent!==e)return false;const calendarId=e.calendarId||'primary',epoch=ciRuntime().session.epoch();ciLockEventActions(true);ciStatus('#ciGoogleStatus','삭제 중…');try{const d=await ciGoogleCall('',{method:'POST',body:{action:'delete-event',calendar_id:calendarId,event_id:e.id,...extra}});ciRemoved(d);window.KPTUCalendarPersistence?.forget?.(e.id,calendarId);void dropEventPlan(e.id).catch(()=>{});ciClose('#ciGoogleModal');ciGoogleCurrent=null;await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.();ciDone('Google 일정을 삭제했습니다.',calendarId,d?.undo,epoch,{deleted:true})}catch(e){ciStatus('#ciGoogleStatus',e.message||String(e),true)}finally{if(ciGoogleCurrent&&ciGoogleReadySeq===ciGoogleOpenSeq)ciLockEventActions(false)}}
// CAL-빈칸시간채우기: 일정 만들기 창을 열고 누른 자리의 날짜·시간만 채운다(창 모양은 그대로). slot = calendar-create-slot.js 값.
function ciCreateSlot(slot){const btn=document.querySelector('#newEventBtn');if(!btn||!slot)return;btn.click();const q=id=>document.querySelector('#event'+id),allDay=q('AllDay');if(allDay){allDay.checked=slot.kind==='allday';allDay.dispatchEvent(new Event('change',{bubbles:true}))}
  if(q('StartDate'))q('StartDate').value=slot.startDate;
  if(slot.kind==='time'){if(q('StartTime'))q('StartTime').value=slot.startTime;if(q('EndTime'))q('EndTime').value=slot.endTime}
  if(q('EndDate'))q('EndDate').value=slot.endDate;
  // 끝 값을 직접 정한 것으로 알려, 시작 시간을 고쳐도 고른 길이를 지킨다(time-input.js linkEventEnd).
  if(slot.kind==='time'){for(const id of ['EndDate','EndTime'])q(id)?.dispatchEvent(new Event('input',{bubbles:true}))}
  queueMicrotask(()=>document.querySelector('#eventTitle')?.focus())}
// 눌린 칸 → 채울 값. 주간: 맨 위 날짜·종일 줄 = 그날 종일, 시간표 = 누른 15분 칸. 월간: 그 날짜(시간은 예전과 같은 9~10시). 키보드(Enter·Space)로 누르면 높이가 없어 예전처럼 9시.
function ciSlotFor(cell,e){const date=cell.dataset.date,week=cell.classList.contains('cwv-day');if(!week)return dateSlot(date);
  if(e.target.closest?.('.cwv-header, .cwv-cap'))return allDaySlot(date);
  const line=cell.querySelector('.cwv-timeline');if(!line||e.detail===0||!line.clientHeight)return dateSlot(date);
  return clickSlot(date,minuteAtY(e.clientY,line.getBoundingClientRect().top+line.clientTop,line.clientHeight/24))}

ciInject();
let ciSessionEpoch=ciRuntime().session.epoch();window.addEventListener('kptu:session-changed',()=>{if(ciSessionEpoch===ciRuntime().session.epoch())return;ciSessionEpoch=ciRuntime().session.epoch();ciUncertain.clear();ciPendingWrites.clear();ciMoveIds.clear();ciClose('#ciGoogleModal');ciGoogleCurrent=null});
document.addEventListener('click',e=>{const g=e.target.closest?.('.cp-event[data-google-event]');if(g){e.preventDefault();e.stopImmediatePropagation();ciCloseDay(()=>ciOpenGoogle(g.dataset.googleEvent,g.dataset.googleCalendar));return}const cell=e.target.closest?.('#calendarGrid .cal-cell, #calendarWeek .cwv-day');if(!cell||window.KPTUCalendarMonthView?.suppressClick?.()||e.target.closest?.('.cal-event,.kptu-day-more,.cmv-date-list,.cmv-task-count,a,input,select,textarea'))return;if(!/^\d{4}-\d{2}-\d{2}$/.test(String(cell.dataset.date||'')))return;e.preventDefault();e.stopPropagation();ciCreateSlot(ciSlotFor(cell,e))},true);
// CAL-끌어옮기기: 달력에서 끌어 놓은 시간·날짜를 수정 창 [변경사항 저장]과 같은 Edge google-calendar update-event로 저장한다.
// Google에서 일정을 먼저 다시 읽어 제목·메모·장소·담당조직은 그대로 보내고(시간만 바뀜), 읽은 시간이 끌기 전 시간(expected)과
// 다르면(다른 곳에서 바뀜) 쓰지 않는다. 수정 창과 같은 진행 중 저장·결과 모름 표시(ciPendingWrites·ciUncertain)를 함께 써서,
// 끌기 저장 중에 수정 창을 열면 그 결과를 기다리고, 결과를 모르는 저장 뒤에는 수정 창이 Google 상태를 먼저 확인한다.
// 반복 일정은 놓은 뒤 한 번 범위를 묻는다(anchor 옆, 취소 = 옮기지 않음). scope를 받으면 묻지 않는다.
// 결과: {status:'saved',event,recurring,scope,undo} | 'cancelled' | 'gone' | 'changed' | 'busy' | 'rejected' | 'unknown' | 'stale', text = 화면 안내.
async function ciSaveMoved(eventId,calendarId,expected,next,{anchor=null,scope=null}={}){
  const rt=ciRuntime(),owner=rt.session.read()?.user?.id,epoch=rt.session.epoch(),key=ciUncertainKey(eventId,calendarId);
  const alive=()=>owner===ciRuntime().session.read()?.user?.id&&epoch===ciRuntime().session.epoch();
  if(!owner)return {status:'rejected',text:'로그인이 풀려 옮기지 않았어요.'};
  if(ciPendingWrites.has(key))return {status:'busy',text:'이 일정의 앞선 저장이 끝난 뒤 다시 옮겨 주세요.'};
  // 결과를 모르는 앞선 저장: 캘린더 이동이 섞였으면 수정 창의 위치 확인에 맡기고, 시간만이면 아래에서 Google을 먼저 읽어 끌기 전 시간과 비교한다.
  if(ciUncertain.get(key)?.target)return {status:'busy',text:'앞선 저장 결과를 확인하지 못한 일정이라 옮기지 않았어요. 일정을 열어 확인해 주세요.'};
  const r={};r.done=new Promise(resolve=>{r.finish=resolve});ciPendingWrites.set(key,r);
  let dispatched=false,moveKey='';
  try{
    if(window.KPTUCalendarPersistence?.fromCopy?.()){const seen=await window.KPTUCalendarPersistence.confirm(eventId,calendarId).catch(()=>'unknown');if(!alive())return {status:'stale'};if(seen==='gone')return {status:'gone',text:'삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.'}}
    let fresh;
    try{fresh=(await ciGoogleCall('event',{expectedSessionEpoch:epoch,params:{eventId,calendarId}}))?.event}catch(e){if(!alive())return {status:'stale'};if(ciGoneError(e)){window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);return {status:'gone',text:'삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.'}}throw e}
    if(!alive())return {status:'stale'};
    if(fresh?.id!==eventId)throw new Error('Google 일정을 확인하지 못했어요.');
    if(!ciSameTimes(fresh,expected))return {status:'changed',text:'다른 곳에서 시간이 바뀐 일정이라 옮기지 않았어요. 최신 시간으로 다시 불러옵니다.'};
    const body=updateBody({...fresh,calendarId},next);
    if(ciWhole(fresh)){
      if(!scope){scope=await (await ciRepeatLoad()).askScope(anchor?.isConnected?anchor:document.activeElement,{});if(!alive())return {status:'stale'};if(!scope)return {status:'cancelled'}}
      moveKey=(await ciRepeatLoad()).scopeForMove({fresh,next,scope,body,ids:ciMoveIds});
    }else scope=null;
    const whole=!!scope&&scope!=='this';
    dispatched=true;if(!whole)ciUncertain.set(key,{source:calendarId,target:null});
    const result=await ciGoogleCall('',{method:'POST',body,expectedSessionEpoch:epoch});
    if(!alive())return {status:'stale'};
    if(result?.partial_failure){window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});return {status:'rejected',text:result.message||'옮기지 못했어요.'}}
    if(result?.ok!==true||typeof result.event?.id!=='string'||(!whole&&result.event.id!==eventId)||result.event.calendarId!==calendarId)throw new Error('일정 저장 결과를 확인하지 못했어요.');
    ciUncertain.delete(key);if(result.event.id===eventId)window.KPTUCalendarPersistence?.put?.(result.event,calendarId);else window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);void syncEventCopy(result.event).catch(()=>{});
    window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});
    if(moveKey)ciMoveIds.delete(moveKey);
    return {status:'saved',event:result.event,recurring:!!fresh.recurring,scope,undo:result.undo||null,epoch};
  }catch(e){
    if(!alive())return {status:'stale'};
    const f=googleSaveFailure(e);logSaveDetail(f.detail);
    if(dispatched&&f.kind==='rejected'){ciUncertain.delete(key);if(moveKey)ciMoveIds.delete(moveKey)}
    return f.kind==='rejected'?{status:'rejected',text:/바뀐 일정|옮길 수 없어요|수정할 수|선택해 주세요/.test(f.detail)?f.detail:'옮기지 못했어요. 일정은 그대로입니다.'}:{status:'unknown',text:'저장 결과를 확인하지 못했어요. 달력을 다시 불러와 실제 시간을 보여 드립니다.'};
  }finally{if(ciPendingWrites.get(key)===r)ciPendingWrites.delete(key);r.finish()}
}
// V91-CD1 Ctrl+끌기 = 복사: 놓은 자리에 같은 내용의 새 일정을 일정 만들기(create-event)로 만든다. 원래 일정은 쓰지 않는다(잠금·결과 모름 표시도 원래 일정 것은 건드리지 않음).
// 같은 캘린더에 만든다(끌 수 있는 = 쓸 수 있는 캘린더만 여기까지 온다). 최신 내용은 Google에서 방금 읽고, 끌기 전과 시간이 다르면 쓰지 않는다. 반복 일정은 그 한 회차만 규칙 없이.
// 결과: {status:'saved',event,recurring,epoch} | 'gone' | 'changed' | 'rejected' | 'unknown' | 'stale', text = 화면 안내.
async function ciSaveCopy(eventId,calendarId,expected,next){
  const rt=ciRuntime(),owner=rt.session.read()?.user?.id,epoch=rt.session.epoch();
  const alive=()=>owner===ciRuntime().session.read()?.user?.id&&epoch===ciRuntime().session.epoch();
  if(!owner)return {status:'rejected',text:'로그인이 풀려 복사하지 않았어요.'};
  try{
    let fresh;
    try{fresh=(await ciGoogleCall('event',{expectedSessionEpoch:epoch,params:{eventId,calendarId}}))?.event}catch(e){if(!alive())return {status:'stale'};if(ciGoneError(e)){window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);return {status:'gone',text:'삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.'}}throw e}
    if(!alive())return {status:'stale'};
    if(fresh?.id!==eventId)throw new Error('Google 일정을 확인하지 못했어요.');
    if(!ciSameTimes(fresh,expected))return {status:'changed',text:'다른 곳에서 시간이 바뀐 일정이라 복사하지 않았어요. 최신 시간으로 다시 불러옵니다.'};
    const result=await ciGoogleCall('',{method:'POST',body:createBody({...fresh,calendarId},next),expectedSessionEpoch:epoch});
    if(!alive())return {status:'stale'};
    if(result?.ok!==true||typeof result.event?.id!=='string'||!result.event.id||result.event.calendarId!==calendarId)throw new Error('일정 복사 결과를 확인하지 못했어요.');
    window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});
    return {status:'saved',event:result.event,recurring:!!fresh.recurring,epoch};
  }catch(e){
    if(!alive())return {status:'stale'};
    const f=googleSaveFailure(e,{create:true});logSaveDetail(f.detail);
    return f.kind==='rejected'?{status:'rejected',text:'복사하지 못했어요. 원래 일정은 그대로입니다.'}:{status:'unknown',text:'복사 결과를 확인하지 못했어요. 달력을 다시 불러와 실제 일정을 보여 드립니다.'};
  }
}
// 복사 [되돌리기]: 방금 만든 복사본만 지운다(원래 일정은 건드리지 않음). 이미 지워졌으면 지운 것으로 본다.
async function ciRemoveCopy(eventId,calendarId,epoch=null){
  const reload=()=>window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});
  try{await ciGoogleCall('',{method:'POST',body:{action:'delete-event',calendar_id:calendarId,event_id:eventId},...(epoch==null?{}:{expectedSessionEpoch:epoch})})}
  catch(e){if(!ciGoneError(e)){reload();return {status:'failed',text:'복사본을 삭제하지 못했어요. 달력에서 직접 삭제해 주세요.'}}}
  window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);reload();return {status:'saved'};
}
// SEARCH-전체검색: a Google event found by search opens in the same edit window as a click on it in the calendar.
// UI-우클릭전수: the calendar's right-click menu (calendar-context-menu.js) runs the edit window's own buttons: the window opens the way a click
// opens it, and once it is ready the same function behind [담당조직] / [결과 남기기] runs. [삭제] asks beside the event without the window (ciDeleteAt).
function ciFocusOrgs(){const box=document.querySelector('#soGoogleEditOrganizations');if(!box)return;box.scrollIntoView?.({block:'nearest'});(box.querySelector('input:not(:disabled)')||box.querySelector('button:not(:disabled)'))?.focus?.({preventScroll:true})}
// 주간 점검 12/13 4번(요청 4386 D): 메뉴 [삭제]·목록 밀기 [삭제]는 수정 창을 열지 않고, 누른 일정 자리 옆에서 한 번 묻고 지운다(창 안 [삭제]와 같은 서버 길·같은 뒤처리).
// anchor = 메뉴를 연 일정(막대·줄). 그날 창 안 줄이면 그날 창은 그대로 두고 그 자리에서 묻는다.
const ciDeleteAt=(eventId,calendarId,anchor)=>ciRepeatLoad().then(m=>m.removeAt({eventId,calendarId,anchor,call:ciGoogleCall,toast:ciToast,epoch:()=>ciRuntime().session.epoch(),opened:()=>ciGoogleOpenSeq,find:()=>ciGoogleCurrent?.id===eventId?ciGoogleCurrent:ciFindEvent(eventId,calendarId),check:ciRemoved,dropPlan:dropEventPlan,shut:()=>{if(ciGoogleCurrent?.id===eventId){ciGoogleOpenSeq++;ciGoogleCurrent=null;ciClose('#ciGoogleModal')}},done:ciDone})).catch(()=>{ciToast('불러오지 못했어요');return false});
async function ciActOn(eventId,calendarId,what,{anchor=null}={}){
  if(!eventId)return;
  if(what==='delete')return ciDeleteAt(String(eventId),calendarId||'primary',anchor);
  await new Promise(resolve=>ciCloseDay(resolve));
  const ready=await ciOpenGoogle(String(eventId),calendarId||'primary');
  if(what==='edit'||!ready||ciGoogleReadySeq!==ready.seq)return;
  if(what==='orgs')ciFocusOrgs();
  else if(what==='report')await ciLeaveReport();
}
// history: 연결 줄에서 연 창은 PC에서도 뒤로 한 번 = 닫기(LINK, 요청 4325). 달력에서 여는 창은 지금처럼.
window.KPTUCalendarEvents={open:(eventId,calendarId,{history=false}={})=>{if(eventId)ciCloseDay(()=>{ciInject();const m=document.querySelector('#ciGoogleModal');if(history)m.dataset.kptuHistoryAll='1';else if(!m.kptuStep)delete m.dataset.kptuHistoryAll;ciOpenGoogle(String(eventId),calendarId||'primary')})},act:ciActOn,saveMove:ciSaveMoved,undoSeries:ciUndoSeries,saveCopy:ciSaveCopy,removeCopy:ciRemoveCopy,toast:ciToast,createSlot:ciCreateSlot,slotFor:ciSlotFor,planOf:ciPlanOf,setPlan:ciSetPlan};
// BIZ-보고할일정: 메뉴가 누른 자리에서 바로 열리도록 '보고할 일정' 줄을 미리 읽어 둔다(표가 없는 서버면 없음으로 끝난다).
void loadReportPlans().catch(()=>{});
window.__KPTU_CALENDAR_INTERACTIONS_READY__=Promise.resolve(true);
