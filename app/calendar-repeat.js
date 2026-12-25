// CAL-반복일정수정(요청 5206번): 일정 창의 '반복' 칸과 반복 일정 범위 묻기. 일정 수정 창(calendar-interactions-v2.js)과
// 일정 등록 창(calendar-plus.js)이 같은 부품을 쓴다. 규칙 계산·Google 쓰기는 서버(google-calendar series.ts)가 한다.
// - 칸은 한 줄(반복 [안 함 ▾])이고, 반복을 고르면 그 아래 두 줄(간격 · 요일 / 끝)이 펼쳐진다.
// - 앱이 그대로 나타낼 수 없는 규칙은 서버가 준 글 그대로 한 항목으로 보이고(고르면 규칙을 건드리지 않음), 다른 것을 고르면 바꾼다.
// - 값: undefined = 그대로 · null = 반복 안 함 · {freq, interval, days, until, count} = 고른 규칙.
import {askConfirm} from './small-notice.js';
import {askChoice} from './ask-pick.js';
import {offerUndoNotice} from './basket-record-delete.js'; // 공용 [되돌리기] 알림(달력 끌기와 같은 것)
import {goneEventError,seriesReady,seriesWhole} from './calendar-gone.mjs';
export {seriesReady};
import {syncEventAreas} from './quick-save.js';
import {syncEventCopy} from './report-plan-data.js';
import {sendEventFilesBehind} from './event-files.js';
import {toSeoulISO} from './meeting-time.js';
import {word} from './brand/brand.mjs';
const DAYS=['일','월','화','수','목','금','토'],UNIT={daily:'일마다',weekly:'주마다',monthly:'개월마다',yearly:'년마다'};
const FREQS=[['none','반복 안 함'],['daily','매일'],['weekly','매주'],['monthly','매월'],['yearly','매년']];
const DATE=/^\d{4}-\d{2}-\d{2}$/;
const dow=key=>DATE.test(String(key||''))?new Date(key+'T00:00:00Z').getUTCDay():null;
// 견줄 수 있는 한 가지 꼴. 매주인데 요일을 따로 고르지 않았으면 시작일의 요일이다.
export function normalRule(rule,startDate){
  if(!rule)return null;
  const days=rule.freq==='weekly'?[...new Set(rule.days?.length?rule.days:[dow(startDate)??0])].sort((a,b)=>a-b):[];
  return {freq:rule.freq,interval:Number(rule.interval)||1,days,until:rule.until||null,count:rule.until?null:Number(rule.count)||null};
}
export const sameRule=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// 범위 묻기에 보일 줄: 규칙을 바꾸면 한 회차만 바꿀 수 없고, 캘린더를 옮기면 전체만 된다.
// wholeOnly = 연 일정이 어느 날의 회차가 아니라 묶음 자체(본 일정 id로 열림)라 전체만 된다.
// oneOnly = 묶음을 고칠 수 없는 일정(초대받음·본 일정을 못 읽음)이라 이 일정만 된다(서버가 거절할 범위는 보이지 않는다).
export function scopeChoices({ruleChanged=false,calendarChanged=false,wholeOnly=false,oneOnly=false}={}){
  return [['this','이 일정만'],['following','이후 모두'],['all','전체']].filter(([v])=>oneOnly?v==='this':calendarChanged||wholeOnly?v==='all':!(ruleChanged&&v==='this')).map(([value,label])=>({value,label}));
}
// 저장·삭제·끌어 옮기기에서 한 번 묻는다. 고른 값('this'·'following'·'all') 또는 null(취소).
export function askScope(anchor,{remove=false,ruleChanged=false,calendarChanged=false,wholeOnly=false,oneOnly=false,doc=globalThis.document}={}){
  return askChoice(anchor,{text:remove?'반복 일정 삭제':'반복 일정 수정',choices:scopeChoices({ruleChanged,calendarChanged,wholeOnly,oneOnly}).map(c=>({...c,danger:remove})),cancel:'취소',doc});
}
// 일정을 지우기 전에 한 번 묻는다(반복 일정이면 범위, 아니면·옛 서버면 확인만). 반환: 요청에 더할 칸 또는 null(취소).
export async function askRemove(e,anchor){
  if(!e?.recurring||!seriesReady(e))return (await askConfirm(anchor,{text:'이 Google 일정을 삭제할까요?',ok:'삭제',danger:true}))?{}:null;
  const scope=await askScope(anchor,{remove:true,wholeOnly:!!e.series?.master,oneOnly:!seriesWhole(e)});
  return scope?{scope,...(e.series?.etag?{series_etag:e.series.etag}:{})}:null;
}
// 창 밖에서 바로 지우기(달력 메뉴·목록 밀기 [삭제]). 창의 것(서버 부르기·지금 연 일정·알림)은 일정 창(calendar-interactions-v2.js)이 넘긴다. 반환: 지웠나.
// 달력 목록에는 묶음 정보가 없다: 반복 일정(또는 목록에 없는 일정)은 묻기 전에 읽어, 되는 범위만 보이고 읽은 판(series_etag)을 같이 보낸다.
let removeTurn=0;
export async function removeAt({eventId,calendarId,anchor,call,toast,epoch,opened,find,check,dropPlan,shut,done}){
  const started=epoch(),turn=++removeTurn,seq=opened(),view=window.KPTURouter?.current;
  // 읽는 사이 다른 것을 지우거나 창을 열거나 화면을 옮겼으면 뒤늦게 묻지 않는다.
  const still=()=>turn===removeTurn&&seq===opened()&&started===epoch()&&view===window.KPTURouter?.current;
  let e=find();
  if(!e||(e.recurring&&seriesReady(e)&&!e.series)){
    try{e=(await call('event',{expectedSessionEpoch:started,params:{eventId,calendarId}}))?.event;if(e?.id!==eventId)throw new Error('Google 일정을 확인하지 못했어요.')}
    catch(err){
      if(!still())return false;
      if(goneEventError(err)){window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);toast('삭제된 항목입니다. 다른 곳에서 삭제돼 목록에서 뺐습니다.')}else toast(err?.message||String(err));
      return false;
    }
    if(!still())return false;
  }
  const extra=await askRemove(e,anchor?.isConnected&&anchor.getClientRects().length?anchor:document.activeElement);
  if(!extra||started!==epoch())return false;
  try{
    const d=await call('',{method:'POST',body:{action:'delete-event',calendar_id:calendarId,event_id:eventId,...extra}});
    check(d);
    window.KPTUCalendarDayOverflow?.renew?.();window.KPTUCalendarPersistence?.forget?.(eventId,calendarId);void dropPlan(eventId).catch(()=>{});
    shut();
    await window.__KPTU_RELOAD_GOOGLE_EVENTS__?.();done('Google 일정을 삭제했습니다.',calendarId,d?.undo,started,{deleted:true});return true;
  }catch(err){toast(err?.message||String(err));return false}
}
// [되돌리기]: 서버가 준 되돌리기 표를 그대로 돌려보낸다. call = 일정 창의 서버 부르기(calendar-interactions-v2.js).
export async function undoSeries(call,calendarId,undo,epoch=null){
  const reload=()=>window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});
  try{
    const d=await call('',{method:'POST',body:{action:'undo-series',calendar_id:calendarId,undo},...(epoch==null?{}:{expectedSessionEpoch:epoch})});
    window.KPTUCalendarDayOverflow?.renew?.();reload();
    return d?.ok===true?{status:'restored',message:d.message||'반복 일정을 되돌렸어요.'}:{status:'failed',message:d?.message||'되돌리지 못했어요.'};
  }catch(e){reload();const raw=String(e?.message||'');return {status:'failed',message:/[가-힣]/.test(raw)&&e?.status===400?raw:'되돌리지 못했어요.'}}
}
// 끝난 일 알림: 되돌리기 표가 있으면 공용 [되돌리기]와 함께, 없으면 글만(toast).
export function doneNotice({call,toast,text,calendarId,undo,epoch,deleted=false}){
  if(!undo)return toast(text);
  offerUndoNotice({text,deleted,onUndo:()=>undoSeries(call,calendarId,undo,epoch)});
}
// 범위를 정해 보낸 저장의 답에서 사실대로 알릴 것(없으면 빈 목록).
export function savedNotes(result){
  const notes=[];
  if(result?.message)notes.push(result.message);
  if(result?.exceptions_lost)notes.push(`따로 수정한 회차 ${result.exceptions_lost}개는 옮기지 못했어요.`);
  if(result?.cleanup_failed)notes.push('옛 회차 일부가 남아 두 벌로 보일 수 있어요.');
  if(result?.conference_lost)notes.push('화상 회의 링크는 옮기지 못했어요.');
  if(result?.links_failed?.length)notes.push('이 일정에 이어 둔 기록 일부는 옮기지 못했어요.');
  return notes;
}
// 범위를 정해 보낸 저장의 뒤처리. 회차 id가 바뀔 수 있어(이후 모두·시각을 옮긴 전체) 창은 닫고 달력을 다시 읽는다.
// 서버가 되돌리기 표를 주면 공용 [되돌리기]를 붙이고, 주지 않으면(캘린더를 옮긴 전체 등) 붙이지 않는다. 반환: 저장이 확인됐나.
// 창의 것(상태 줄·닫기·파일 칸·알림)은 일정 창(calendar-interactions-v2.js)이 넘긴다.
export async function finishScoped({r,result,body,areas,areaRows,title,allDay,startDate,runtime,status,active,same,close,files,done}){
  const reload=()=>window.__KPTU_RELOAD_GOOGLE_EVENTS__?.();
  if(result?.partial_failure){status(result.message||'저장을 끝내지 못했어요. 다시 저장해 주세요.');reload()?.catch?.(()=>{});return false}
  if(result?.ok!==true||typeof result.event?.id!=='string'||!result.event.id)throw new Error('일정 저장 결과를 확인하지 못했어요.');
  const old=r.current,event=result.event,store=window.KPTUCalendarPersistence;keepSeriesShape(old,null);
  if(event.id!==old.id||event.calendarId!==old.calendarId)store?.forget?.(old.id,old.calendarId);else store?.put?.(event,old.calendarId);
  void syncEventCopy(event).catch(()=>{});
  const notes=savedNotes(result);
  if(areas&&areaRows){
    // 이후 모두·전체로 저장한 사업영역은 묶음 전체에 건다(묶음 id). 이후 모두는 새 묶음이라 고른 사업영역을 모두 새로 건다(앞 묶음 것은 그대로).
    const whole=body.scope!=='this'&&!!event.recurringEventId,fresh=whole&&event.recurringEventId!==old.recurringEventId;
    try{await syncEventAreas({had:fresh?[]:areaRows,next:areas,title,start_at:allDay?toSeoulISO(startDate+'T00:00'):body.start_iso,notes:body.memo.trim()||null,google_calendar_id:event.calendarId,google_event_id:whole?event.recurringEventId:event.id,created_by:r.owner,expectedSessionEpoch:r.epoch},runtime)}
    catch{notes.push(word('사업영역 연결은 저장하지 못했어요.'))}
    if(!active())return true;
  }
  {const w=files?.settled?.();if(w)await w}
  const picked=files?.chosen()||[];if(picked.length){files.clear();void sendEventFilesBehind({calendarId:event.calendarId,eventId:event.id,files:picked})}
  close();
  try{await reload()}catch{notes.push('목록을 최신화해 주세요.')}
  if(same())done(['Google 일정을 수정했습니다.',...notes].join(' '),event.calendarId,result.undo,r.epoch);
  return true;
}
// 수정 창 저장: 반복 일정이면 한 번 범위를 묻고 요청에 범위·규칙·읽은 판을 더한다. 반복이 아닌 일정에 반복을 넣는 저장도 여기서 채운다.
// 반환: null(취소) | {error} | {} — 요청 번호는 창이 붙인다.
export async function scopeForSave({current,rule,selected,body,anchor,whole}){
  if(!whole){
    if(body.target_calendar_id)return {error:'캘린더 옮기기와 반복 넣기는 따로 저장해 주세요.'};
    Object.assign(body,{scope:'this',recurrence:rule},current.etag?{etag:current.etag}:{});
    return {};
  }
  const calendarChanged=!!selected&&selected!==current.calendarId;
  const scope=await askScope(anchor,{ruleChanged:rule!==undefined,calendarChanged,wholeOnly:!!current.series.master});
  if(!scope)return null;
  Object.assign(body,{scope},rule!==undefined?{recurrence:rule}:{},calendarChanged?{target_calendar_id:selected}:{},current.etag?{etag:current.etag}:{},current.series.etag?{series_etag:current.series.etag}:{});
  return {};
}
// 끌어 옮기기: 요청에 범위·읽은 판·요청 번호를 더한다. 같은 옮기기를 다시 하면(답을 못 받았거나 중간에 멈춘 뒤) 같은 요청 번호라 서버가 이어서 마무리한다.
// ids = 창이 쥔 '옮기기 → 요청 번호' 표. 반환: 그 표의 열쇠.
export function scopeForMove({fresh,next,scope,body,ids}){
  const key=JSON.stringify([fresh.id,fresh.calendarId,next,scope]);
  if(!ids.has(key))ids.set(key,crypto.randomUUID());
  Object.assign(body,{scope,request_id:ids.get(key)},fresh.etag?{etag:fresh.etag}:{},fresh.series.etag?{series_etag:fresh.series.etag}:{});
  return key;
}
// 일정 창을 여는 순간 '반복' 칸에 펼쳐질 줄의 자리를 잡아 둘지: 달력이 이미 아는 것만으로 정한다.
// 반환 {none: 반복이 아닌 것을 이미 앎, hold: 자리를 잡음}. 한 번 본 묶음은 펼칠 줄이 있었는지(flat)를 이 화면 메모리에 기억한다(기기 저장 없음).
const flat = new Set(), shapeKey = ev => ev.recurringEventId || String(ev.id).replace(/_\d{8}(?:T\d{6}Z)?$/, '');
export function keepSeriesShape(ev, isFlat) { if (isFlat) flat.add(shapeKey(ev)); else flat.delete(shapeKey(ev)); }
export function seriesHold(id, listed, events = []) {
  if (listed && !listed.recurring) return {none: true, hold: false};
  const repeats = listed ? seriesReady(listed) : /_\d{8}(?:T\d{6}Z)?$/.test(id) || events.some(e => e.recurringEventId === id);
  return {none: false, hold: repeats && !flat.has(shapeKey(listed || {id}))};
}
let seq=0;
export function mountRepeat(host,{startDate=()=>'',onChange=()=>{}}={}){
  const id='calRepeat'+(++seq),doc=host.ownerDocument;
  host.classList.add('cal-repeat');
  host.innerHTML=`<label class="cal-repeat-line" for="${id}">반복<select id="${id}" class="cal-repeat-freq"></select></label><div class="cal-repeat-more" hidden><div class="cal-repeat-row"><label class="cal-repeat-every"><input class="cal-repeat-interval" type="number" inputmode="numeric" min="1" max="99" aria-label="간격"><span class="cal-repeat-unit"></span></label><div class="cal-repeat-days" role="group" aria-label="요일">${DAYS.map((d,i)=>`<button type="button" class="ds-chip" data-day="${i}" aria-pressed="false">${d}</button>`).join('')}</div></div><div class="cal-repeat-row"><label class="cal-repeat-end">끝<select class="cal-repeat-endkind" aria-label="끝"><option value="never">계속</option><option value="until">날짜</option><option value="count">횟수</option></select></label><span class="cal-repeat-day" hidden><input class="cal-repeat-until" type="date" aria-label="끝나는 날"></span><label class="cal-repeat-count" hidden><input type="number" inputmode="numeric" min="1" max="730" aria-label="횟수">회</label></div></div>`;
  const q=sel=>host.querySelector(sel),freq=q('.cal-repeat-freq'),more=q('.cal-repeat-more'),interval=q('.cal-repeat-interval'),unit=q('.cal-repeat-unit'),daysBox=q('.cal-repeat-days'),endKind=q('.cal-repeat-endkind'),until=q('.cal-repeat-until'),untilRow=q('.cal-repeat-day'),countRow=q('.cal-repeat-count'),count=countRow.querySelector('input');
  let initial=null,keepText='',daysTouched=false,locked=true;
  const pressed=()=>[...daysBox.querySelectorAll('[aria-pressed="true"]')].map(b=>Number(b.dataset.day));
  const setDays=list=>daysBox.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(list.includes(Number(b.dataset.day)))));
  function options(){
    freq.replaceChildren(...(keepText?[new Option(keepText,'keep')]:[]),...FREQS.map(([v,t])=>new Option(t,v)));
  }
  function paint(){
    const f=freq.value,open=!locked&&f!=='none'&&f!=='keep'&&!!UNIT[f];
    more.hidden=!open;
    if(!open)return;
    unit.textContent=UNIT[f];daysBox.hidden=f!=='weekly';
    if(f==='weekly'&&!daysTouched&&!pressed().length)setDays([dow(startDate())??0]);
    untilRow.hidden=endKind.value!=='until';countRow.hidden=endKind.value!=='count';
  }
  function fill(rule){
    daysTouched=!!rule?.days?.length;
    freq.value=rule?rule.freq:keepText?'keep':'none';interval.value=String(rule?.interval||1);setDays(rule?.days||[]);
    endKind.value=rule?.until?'until':rule?.count?'count':'never';until.value=rule?.until||'';count.value=rule?.count?String(rule.count):'';
    paint();
  }
  // 지금 칸의 규칙(없으면 null, 원래 규칙 그대로 두기면 undefined).
  function current(){
    const f=freq.value;
    if(f==='keep')return undefined;
    if(f==='none')return null;
    const rule={freq:f,interval:Math.min(99,Math.max(1,Math.round(Number(interval.value)||1)))};
    if(f==='weekly'&&(daysTouched||pressed().length>1))rule.days=pressed();
    if(endKind.value==='until'&&until.value)rule.until=until.value;
    if(endKind.value==='count'&&count.value)rule.count=Math.round(Number(count.value));
    return rule;
  }
  function value(){
    if(locked)return undefined;
    const now=current();
    if(now===undefined)return undefined;
    if(sameRule(normalRule(now,startDate()),normalRule(initial,startDate()))&&!keepText)return undefined;
    return now;
  }
  // 저장 전 검사: 고칠 곳이 있으면 한 줄 글, 없으면 ''.
  function problem(){
    const now=value();
    if(!now)return '';
    if(now.freq==='weekly'&&now.days&&!now.days.length)return '반복할 요일을 선택해 주세요.';
    if(endKind.value==='until'&&(!DATE.test(until.value)||(DATE.test(startDate())&&until.value<startDate())))return '반복이 끝나는 날을 확인해 주세요.';
    if(endKind.value==='count'&&!(Number(count.value)>=1&&Number(count.value)<=730))return '반복 횟수를 확인해 주세요.';
    return '';
  }
  const changed=()=>{paint();onChange()};
  freq.addEventListener('change',()=>{host.removeAttribute('data-hold');if(freq.value==='weekly'&&!pressed().length){daysTouched=false}changed()});
  for(const el of [interval,endKind,until,count])el.addEventListener('input',changed);
  endKind.addEventListener('change',changed);
  daysBox.addEventListener('click',e=>{const b=e.target.closest('button[data-day]');if(!b||locked)return;daysTouched=true;b.setAttribute('aria-pressed',String(b.getAttribute('aria-pressed')!=='true'));changed()});
  options();fill(null);
  return {
    // 일정을 읽는 동안: 고르지 못하고, 아직 모르는 값은 빈칸으로 둔다(none = 달력이 이미 아는 '반복 안 함').
    // 펼쳐질 두 줄의 자리(data-hold)는 창이 잡아 두고(seriesHold), 읽은 뒤 펼친 줄이 그 자리에 그대로 들어온다.
    wait({none=false}={}){locked=true;keepText='';initial=null;options();fill(null);if(!none)freq.replaceChildren(new Option('',''));freq.disabled=true},
    // rule = 지금 규칙(없으면 null) · text = 앱이 나타낼 수 없는 규칙의 글 · off = 고칠 수 없음(옛 서버·초대받은 일정)
    set({rule=null,text='',off=false}={}){initial=rule?{...rule}:null;keepText=!rule&&text?String(text):'';locked=!!off;options();fill(initial);freq.disabled=!!off;if(!more.hidden)host.removeAttribute('data-hold')},
    value,problem,draft:()=>JSON.stringify([freq.value,interval.value,pressed(),endKind.value,until.value,count.value]),
    refresh:paint,
    // 연 일정으로 칸을 채운다. on = 규칙을 바꿀 수 있나(아니면 보이기만: 옛 서버·초대받은 일정·본 일정을 못 읽음).
    show(e,on){const sr=e.series;/* 펼칠 줄이 없는 일정(나타낼 수 없는 규칙·초대받음)은 잡아 둔 자리를 이번에는 그대로 두고(아래가 밀리지 않게), 다음부터는 잡지 않는다 */this.set(on?{rule:sr?.rule||null,text:sr?.complex?sr.text:''}:{text:e.recurring?(sr?.text||'반복 일정'):'',off:true});if(e.recurring)keepSeriesShape(e,more.hidden)},
  };
}
