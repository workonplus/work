import {seoulParts,seoulDate,addSeoulDays} from './meeting-time.js';
import {paintFreshness} from './data-freshness.js';
import {dayKey,ranges} from './home-read-model.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {swatchHtml,swatchColor} from './color-swatch.mjs';
import {DEFAULT_GOOGLE} from './event-color.mjs';
import {COPY_NAME,readCalendarCopy} from './calendar-copy.mjs';
import {syncEventMilestones} from './event-milestone-sync.js';
import {tellCalendarLink} from './home-first-reads.mjs';
let cpState=null,cpEvents=[],cpSavePromise=null,cpSaveQueued=false,cpOwner=null;
// 메모리 캐시: status는 연결 상태일 때만 5분, 범위별 events는 5분 동안 먼저 보여주고 항상 뒤에서 다시 읽는다.
// CAL-저장본먼저(2026-10-22 사용자 결정): 이 기기에도 마지막 연결 상태와 범위별 일정을 남겨, 다음에 열 때 바로 보여 주고 곧바로 다시 읽는다.
// Google이 원본이다. 새로 읽은 범위는 저장본을 통째로 바꾸고(다른 곳에서 지운 일정은 화면·저장본에서 사라짐), 기간 제한은 없다.
// 저장 위치는 KPTURuntime.ownerCache(로그아웃·계정 변경 때 runtime이 지움)이고 크기는 범위 수·바이트로 묶는다. 일정 설명은 남기지 않는다.
const CP_STATUS_TTL=5*60*1000,CP_EVENTS_TTL=5*60*1000,CP_FOCUS_MIN=30*1000,cpRangeCache=new Map();
let cpStatusAt=0,cpEventSeq=0,cpCacheGen=0,cpShownKey='',cpShownAt=0;
// What the screen shows: the time span its events cover, whether they came from this device's copy, when they were last confirmed,
// and the freshness line state (data-freshness.js). cpAnswered: the status read answered at least once for this owner.
let cpCover=null,cpFromCopy=false,cpCheckedAt=0,cpFresh='',cpAnswered=false;
const CP_COPY_RANGES=8,CP_COPY_MAX=1500000;
const cpCacheKey=owner=>{const p=window.KPTURuntime?.ownerCache?.prefix;return p&&owner?`${p}${COPY_NAME}:${owner}`:''};
function cpCopyRead(owner){return readCalendarCopy(owner)}
function cpCopyStore(owner,v){const keys=Object.keys(v.ranges).sort((a,b)=>v.ranges[b].at-v.ranges[a].at);for(const k of keys.slice(CP_COPY_RANGES))delete v.ranges[k];let raw=JSON.stringify(v);for(const k of keys.slice(0,CP_COPY_RANGES).reverse()){if(raw.length<=CP_COPY_MAX||Object.keys(v.ranges).length<=1)break;delete v.ranges[k];raw=JSON.stringify(v)}if(raw.length>CP_COPY_MAX)return cpCopyDrop(owner);try{localStorage.setItem(cpCacheKey(owner),raw)}catch{cpCopyDrop(owner)}}
function cpCopyDrop(owner){const k=cpCacheKey(owner);if(!k)return;try{localStorage.removeItem(k)}catch{}}
const cpCopyStatus=()=>{const {email,warning,...rest}=cpState||{};return rest};
const cpCopyEvents=list=>(list||[]).map(({description,...ev})=>ev);
// A fresh range replaces its saved copy wholesale. Other saved ranges lose the events of the same calendars in the same span that the fresh
// read no longer has, so an event deleted elsewhere does not come back from an overlapping range.
function cpCopySave(owner,key,s,e,d){
  if(!owner||cpSessionOwner()!==owner||!cpState?.connected)return;
  const v=cpCopyRead(owner)||{version:1,owner,status:{},ranges:{}},now=Date.now(),ids=new Set((d.events||[]).map(ev=>ev.calendarId+':'+ev.id)),cals=new Set(cpState.selected||[]);
  for(const r of Object.values(v.ranges))r.events=r.events.filter(ev=>ids.has(ev.calendarId+':'+ev.id)||!cals.has(ev.calendarId)||!(cpTime(ev.start)<+e&&cpTime(ev.end)>+s));
  v.status=cpCopyStatus();v.ranges[key]={at:now,s:+s,e:+e,events:cpCopyEvents(d.events),eventColors:d.eventColors||{}};
  cpCopyStore(owner,v);
}
const cpTime=v=>/^\d{4}-\d{2}-\d{2}$/.test(String(v||''))?Date.parse(v+'T00:00:00+09:00'):Date.parse(v);
function cpFreshness(state){
  // Only the day placeholder (불러오는 중… / 불러오지 못함) depends on this state; other changes are painted by their own events.
  if(cpFresh!==state){const repaint=(cpFresh==='failed')!==(state==='failed');cpFresh=state;if(repaint)cpPaint();cpTell()}
  paintFreshness(document.querySelector('#calendarFreshness'),{state,checkedAt:cpCheckedAt,onRetry:()=>cpStatusAt&&cpState?.connected?cpLoadEvents({force:true}):cpStatus({force:true})});
}
// The list asks this before writing "일정 없음" for a day: only a confirmed answer (fresh or saved) for that span may say so.
function cpKnows(s,e){if(!cpState)return false;if(!cpState.connected)return cpAnswered;return !!cpCover&&+s>=cpCover.s&&+e<=cpCover.e}
// Show this device's copy of a range when nothing newer is shown for it.
function cpShowCopy(owner,key,s,e,append){
  const saved=cpCopyRead(owner)?.ranges?.[key]||cpPartCopy(owner,s,e,append);if(!saved)return false;
  cpApplyEvents({events:saved.events,eventColors:saved.eventColors},append,saved.from??s,saved.to??e,{at:saved.at,copy:true});cpShownKey=key;cpShownAt=0;return true;
}
// 이 기간 그대로의 저장본이 없을 때(목록 보기는 날마다 첫날이 바뀌고, 주·달을 옮긴 때도 있다): 같은 캘린더로 읽은 다른 기간과 홈이 막 읽은 그 주 가운데
// 이 기간과 가장 많이 겹치는 것 하나에서 겹치는 날만 먼저 보인다. 덮은 날(cpCover) 밖은 전처럼 '불러오는 중'이고, 구글 답이 오면 통째로 바뀐다.
function cpPartCopy(owner,s,e,append){
  if(append||!cpState?.connected)return null;
  const mine=`${owner}|${(cpState.selected||[]).join(',')}|`,list=[],home=window.KPTUCalendarWeek?.arrived(window.KPTURuntime);
  for(const [k,r] of Object.entries(cpCopyRead(owner)?.ranges||{}))if(k.startsWith(mine)&&Array.isArray(r?.events))list.push(r);
  if(home?.events&&String(home.status.selected||[])===String(cpState.selected||[]))list.push({at:home.at,s:home.from,e:home.to,events:home.events});
  let best=null;
  for(const r of list){const from=Math.max(+s,r.s),to=Math.min(+e,r.e),size=to-from;if(size>0&&(!best||size>best.size||size===best.size&&r.at>best.at))best={...r,from,to,size}}
  return best&&{...best,events:best.events.filter(ev=>cpTime(ev.start)<best.to&&cpTime(ev.end)>best.from)};
}
function cpAuthError(e){const status=Number(e?.status||0),m=String(e?.message||e||'');return status===401||/로그인|재인증|연결되지 않|토큰 갱신|권한이 필요|invalid_grant|invalid.?credentials|unauthori[sz]ed/i.test(m)}
function cpInvalidate(){cpStatusAt=0;cpShownAt=0;cpCacheGen++;cpRangeCache.clear()}
const CP_LINK_READS=new Set(['status','events']); // 답을 연결 상태(맨 위 알림 줄)에 알리는 읽기
async function cpCall(action,{method='GET',body=null,params=null,fresh=false}={}){try{const rt=window.KPTURuntime;if(!rt?.session||!(await rt.session.ensure()))throw new Error('로그인이 필요합니다.');const u=new URL(rt.config.url+'/functions/v1/google-calendar');if(action)u.searchParams.set('action',action);if(params)Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,String(v)));const d=await rt.api(u.toString(),fresh?{method,body,singleFlight:false}:{method,body});if(d?.error)throw new Error(d.error||'Google Calendar 요청 실패');if(CP_LINK_READS.has(action))tellCalendarLink(action,d);return d}catch(e){if(CP_LINK_READS.has(action))tellCalendarLink(action,null,e);if(cpAuthError(e))cpInvalidate();throw e}}
function cpSessionOwner(){return window.KPTURuntime?.session?.read?.()?.user?.id||window.__KPTU_BOOT_CONTEXT__?.user?.id||''}
function cpRange(appendPage=false){const explicit=window.KPTUCalendarView?.range(appendPage);if(explicit)return explicit;const m=((document.querySelector('#monthTitle .calendar-title-full')||document.querySelector('#monthTitle'))?.textContent||'').match(/(\d{4})년\s*(\d{1,2})월/),n=new Date(),y=m?+m[1]:seoulParts(n).year,mo=m?+m[2]-1:seoulParts(n).month;if(window.KPTUCalendarMonthView?.visibleRange){const r=window.KPTUCalendarMonthView.visibleRange(y,mo);return{s:r.start,e:r.end}}const f=seoulDate(y,mo),weekday=seoulParts(f).weekday,s=addSeoulDays(f,-weekday),days=seoulParts(seoulDate(y,mo+1,0)).day;const weeks=Math.max(5,Math.min(6,Math.ceil((weekday+days)/7))),e=addSeoulDays(s,weeks*7);return{s,e}}
function cpColor(id){return cpState?.colors?.[id]||cpState?.calendars?.find(x=>x.id===id)?.backgroundColor||'#4285f4'}
function cpMessage(text,error=false){let e=document.querySelector('#cpCalMsg');if(!e){e=document.createElement('div');e.id='cpCalMsg';e.className='cp-cal-msg hidden';document.querySelector('#googleCalendarControls')?.insertAdjacentElement('afterend',e)}if(!e)return;e.textContent=text||'';e.className='cp-cal-msg'+(error?' error':'')+(text?'':' hidden')}
function cpSyncState(){window.__KPTU_GOOGLE_STATE__={...(window.__KPTU_GOOGLE_STATE__||{}),...(cpState||{})};window.__KPTU_SYNC_GOOGLE_STATE__?.(cpState||{})}
function cpPaint(){window.__KPTU_RENDER_CALENDAR__?.()}
function cpStatusFresh(){return !!cpState?.connected&&!!cpStatusAt&&cpOwner===cpSessionOwner()&&Date.now()-cpStatusAt<CP_STATUS_TTL}
function cpEventsKey(owner,s,e){return [owner,(cpState?.selected||[]).join(','),s.toISOString(),e.toISOString()].join('|')}
function cpCalendarVisible(){const v=document.querySelector('#calendarView');return !v||!v.classList.contains('hidden')}
function cpSyncEvents(){window.__KPTU_GOOGLE_EVENTS__=cpEvents;window.__KPTU_SYNC_GOOGLE_EVENTS__?.(cpEvents);cpPaint();cpTell()}
// 일정 목록이 왔거나 읽는 상태가 바뀌었다(듣는 곳: calendar-plus.js 새 일정 창의 [파일 붙이기]).
function cpTell(){window.dispatchEvent(new CustomEvent('kptu:google-events'))}
// CAL-캘린더색칩(S52-18): 표시할 캘린더 칩(team.js calendarChipHtml)의 누름·색 점·저장을 여기 한 곳이 맡는다.
// 칩 = 보이기/숨기기(aria-pressed), 색 점(또는 길게 누르기·우클릭·Shift+F10) = 작은 색 고르기 상자(공용 작은 메뉴 + 공용 색 칸).
// 색 목록은 일정 색과 같은 목록(KPTUCalendarColors.palette, 없으면 Google 일정 색) 앞에 그 캘린더의 Google 기본 색. 저장 길(preferences)은 그대로.
const CP_DOT_HIT=6;
const cpDot=id=>[...document.querySelectorAll('#googleCalendarList [data-cp-dot]')].find(d=>d.dataset.cpDot===id)||null;
function cpPalette(id){
  const own=swatchColor(cpState?.calendars?.find(x=>x.id===id)?.backgroundColor||''),list=[];
  const shared=window.KPTUCalendarColors?.palette?.(cpState)||Object.values(cpState?.eventColors||{}).map(v=>({hex:v?.background}));
  if(own)list.push({hex:own.toLowerCase(),label:'Google 기본 색'});
  shared.forEach((row,i)=>{const hex=swatchColor(row?.hex||'').toLowerCase();if(hex&&!list.some(x=>x.hex===hex))list.push({hex,label:'색 '+(i+1)})});
  return list;
}
function cpPaintDot(dot,hex){dot.dataset.cpColor=hex;dot.style.setProperty('--ui-dot',swatchColor(hex)||'transparent')}
const cpColorMenu=createAnchoredMenu({id:'cpColorMenu',className:'od-link-menu cp-color-menu',label:'캘린더 색',historyKey:'kptuCalColorMenu',boxWidth:216,actDetached:true,
  key:t=>t.dataset.googleCal||'',
  render:id=>{const now=String(cpDot(id)?.dataset.cpColor||cpColor(id)).toLowerCase();return `<div class="ui-swatches" role="radiogroup" aria-label="캘린더 색">${cpPalette(id).map(c=>swatchHtml({color:c.hex,label:c.label,role:'radio',on:c.hex===now,attrs:{'data-cp-pick':c.hex,title:c.label}})).join('')}</div>`},
  onAction:(button,{id})=>{const hex=swatchColor(button.dataset.cpPick||''),dot=cpDot(id);if(!hex||!dot||dot.dataset.cpColor===hex)return;cpPaintDot(dot,hex);cpSave()}});
function cpOnChip(e){
  const chip=e.currentTarget,dot=chip.querySelector('[data-cp-dot]');
  // 손가락·마우스로 색 점(둘레 6px) 위를 누르면 색 상자, 그 밖(이름)이나 키보드 Enter·Space는 보이기/숨기기.
  if(dot&&e.detail>0){const r=dot.getBoundingClientRect();if(e.clientX<=r.right+CP_DOT_HIT&&e.clientX>=r.left-CP_DOT_HIT*2){cpColorMenu.open(chip);return}}
  chip.setAttribute('aria-pressed',chip.getAttribute('aria-pressed')==='true'?'false':'true');cpSave();
}
function cpOnChipMenu(e){e.preventDefault();cpColorMenu.open(e.currentTarget)}
// 저장 중(cpSavePromise)에는 누른 칩·고른 색을 서버 값으로 되돌리지 않는다(다음 저장이 화면 값을 읽음).
// UI-색범례(요청 4514): 달력 일정 색의 뜻 — 기본 색 + 지금 보이는 구글 캘린더마다 색·이름. 글자는 [색 뜻 ›] 한 줄 안(접힘)이라 나중에 채워져도 자리를 밀지 않는다.
function cpDecorate(){if(!cpState?.connected)return;const box=document.querySelector('#googleCalendarList');if(!box)return;const selected=new Set(cpState.selected||[]);box.querySelectorAll('[data-google-cal]').forEach(chip=>{const id=chip.dataset.googleCal;const busy=!!cpSavePromise&&!!chip.dataset.cpBound;if(!busy)chip.setAttribute('aria-pressed',selected.has(id)?'true':'false');if(!chip.dataset.cpBound){chip.dataset.cpBound='1';chip.setAttribute('aria-haspopup','true');chip.addEventListener('click',cpOnChip);chip.addEventListener('contextmenu',cpOnChipMenu)}const dot=chip.querySelector('[data-cp-dot]');if(dot&&!(busy&&dot.dataset.cpColor))cpPaintDot(dot,cpColor(id))});cpPaintSaved()}
function cpPreferenceSnapshot(){const ids=[...document.querySelectorAll('#googleCalendarList [data-google-cal][aria-pressed="true"]')].map(x=>x.dataset.googleCal),colors={...(cpState?.colors||{})};document.querySelectorAll('#googleCalendarList [data-cp-dot]').forEach(x=>{if(x.dataset.cpColor)colors[x.dataset.cpDot]=x.dataset.cpColor});return{ids,colors,enabled:true}}
// '자동 저장'은 버튼이 아니라 저장된 뒤 잠깐 '저장됨' 글자만(2초).
// 칩 줄이 다시 그려져도 2초 안이면 cpDecorate가 다시 쓴다.
let cpSavedTimer=0,cpSavedUntil=0;
function cpPaintSaved(){const e=document.querySelector('#cpSaved');if(e)e.textContent=Date.now()<cpSavedUntil?'저장됨':''}
function cpSaved(){cpSavedUntil=Date.now()+2000;cpPaintSaved();clearTimeout(cpSavedTimer);cpSavedTimer=setTimeout(cpPaintSaved,2050)}
function cpSave(){if(!cpState)return Promise.resolve(false);cpSaveQueued=true;if(cpSavePromise)return cpSavePromise;const owner=cpSessionOwner();cpSavePromise=(async()=>{let last=null;try{while(cpSaveQueued){cpSaveQueued=false;last=cpPreferenceSnapshot();await cpCall('',{method:'POST',body:{action:'preferences',calendar_ids:last.ids,calendar_colors:last.colors,enabled:last.enabled}});if(!owner||cpSessionOwner()!==owner)return false;cpState.selected=last.ids;cpState.colors=last.colors;cpState.enabled=last.enabled}cpSyncState();cpSaved();await cpLoadEvents({force:true});return true}catch(e){if(!owner||cpSessionOwner()!==owner)return false;cpMessage(e.message,true);return false}finally{cpSavePromise=null;if(cpSaveQueued)cpSave()}})();return cpSavePromise}
function cpApplyEvents(d,append=false,s=null,e=null,{at=Date.now(),copy=false}={}){if(s&&e)cpCover=append&&cpCover?{s:Math.min(cpCover.s,+s),e:Math.max(cpCover.e,+e)}:{s:+s,e:+e};cpFromCopy=append?cpFromCopy||copy:copy;cpCheckedAt=append&&cpCheckedAt?Math.min(cpCheckedAt,at):at;cpEvents=append?[...new Map([...cpEvents,...(d.events||[])].map(ev=>[ev.calendarId+':'+ev.id,ev])).values()]:d.events||[];cpState.eventColors=d.eventColors||cpState?.eventColors||{};cpSyncState();cpSyncEvents()}
function cpEventsMessage(d){cpMessage(d.warning?'Google 일정 읽기 오류: '+d.warning:(cpEvents.length?`Google 일정 ${cpEvents.length}건 표시 중`:'이 기간에 선택한 Google 일정이 없어요.'),!!d.warning)}
async function cpReadEvents(s,e,force){
  // Refresh the whole shown list in bounded windows. The existing Edge caps each request.
  if(window.KPTUCalendarView?.current()!=='list')return cpCall('events',{params:{timeMin:s.toISOString(),timeMax:e.toISOString()},fresh:force});
  const result={events:[],eventColors:{}};const warnings=[];
  for(let cursor=new Date(s);cursor<e;){
    const end=new Date(cursor);end.setTime(end.getTime()+14*86400000);if(end>e)end.setTime(e.getTime());
    const page=await cpCall('events',{params:{timeMin:cursor.toISOString(),timeMax:end.toISOString()},fresh:force});
    result.events.push(...(page.events||[]));if(page.eventColors)Object.assign(result.eventColors,page.eventColors);if(page.warning)warnings.push(page.warning);
    cursor=end;
  }
  result.events=[...new Map(result.events.map(ev=>[ev.calendarId+':'+ev.id,ev])).values()];if(warnings.length)result.warning=warnings.join(' · ');return result;
}
// The read under way (cpConfirm waits for it before judging an event opened from this device's copy).
let cpLoading=null;
function cpLoadEvents(options){const p=cpLoadEventsNow(options);cpLoading=p;p.finally(()=>{if(cpLoading===p)cpLoading=null}).catch(()=>{});return p}
async function cpLoadEventsNow({force=false,appendPage=false}={}){
  const viewRevision=window.KPTUCalendarView?.begin();
  if(!cpState?.connected){cpEvents=[];cpShownKey='';cpCover=null;cpFromCopy=false;cpFreshness(cpState?'':'loading');cpSyncEvents();window.KPTUCalendarView?.finish(viewRevision,true);return true}
  const owner=cpSessionOwner(),{s,e,append=false}=cpRange(appendPage),key=cpEventsKey(owner,s,e),seq=++cpEventSeq;
  if(force){cpCacheGen++;cpRangeCache.clear()}
  else{const hit=cpRangeCache.get(key);if(hit&&Date.now()-hit.at<CP_EVENTS_TTL&&cpShownKey!==key){cpApplyEvents(hit.d,append,s,e,{at:hit.at});cpEventsMessage(hit.d);cpShownKey=key;cpShownAt=0}else if(cpShownKey!==key)cpShowCopy(owner,key,s,e,append)}
  cpFreshness(cpKnows(s,e)?'refresh':'loading');
  const gen=cpCacheGen;
  try{
    const d=await cpReadEvents(s,e,force);if(!owner||cpSessionOwner()!==owner)return;
    if(d.warning){cpRangeCache.delete(key);if(cpAuthError(d.warning))cpInvalidate()}else if(gen===cpCacheGen){const now=Date.now();for(const [k,v] of cpRangeCache)if(now-v.at>=CP_EVENTS_TTL)cpRangeCache.delete(k);cpRangeCache.set(key,{d,at:now})}
    if(seq!==cpEventSeq)return;
    // A read with a warning is partial: keep what is shown (saved or earlier) and say it is not the latest.
    if(d.warning&&cpKnows(s,e)){cpEventsMessage(d);cpFreshness('stale');window.KPTUCalendarView?.finish(viewRevision,false);return false}
    cpApplyEvents(d,append,s,e);cpShownKey=key;cpShownAt=d.warning?0:Date.now();if(!d.warning)cpCopySave(owner,key,s,e,d);cpEventsMessage(d);cpFreshness(d.warning?'stale':'');window.KPTUCalendarView?.finish(viewRevision,!d.warning);return !d.warning
  }catch(err){if(!owner||cpSessionOwner()!==owner)return;cpRangeCache.delete(key);if(seq!==cpEventSeq)return;cpMessage(err.message,true);cpFreshness(cpKnows(s,e)?'stale':'failed');window.KPTUCalendarView?.finish(viewRevision,false);return false}
}
async function cpStatus({force=false}={}){const owner=cpSessionOwner();if(!force&&cpStatusFresh()){await cpLoadEvents();return true}const known=!!cpState?.connected&&cpOwner===owner,before=String(cpState?.selected||[]),early=known?cpLoadEvents():null;try{const next=await cpCall('status',{fresh:force});if(!owner||cpSessionOwner()!==owner)return false;cpOwner=owner;cpState=next;cpAnswered=true;cpStatusAt=next?.connected&&!next.warning?Date.now():0;if(next?.warning&&cpAuthError(next.warning))cpRangeCache.clear();cpSyncState();if(!cpState?.connected){cpInvalidate();cpCopyDrop(owner);cpEvents=[];cpShownKey='';cpCover=null;cpFromCopy=false;cpEventSeq++;window.KPTUCalendarView?.cancel();cpFreshness('');cpSyncEvents();return false}cpState.enabled=true;window.__KPTU_RENDER_GOOGLE_CONTROLS__?.();cpDecorate();await (early&&String(cpState.selected||[])===before?early:cpLoadEvents());return true}catch(e){if(!owner||cpSessionOwner()!==owner)return false;cpMessage(e.message,true);const {s,e:end}=cpRange();if(!(cpShownAt&&cpShownKey===cpEventsKey(owner,s,end)))cpFreshness(cpKnows(s,end)?'stale':'failed');return false}}
function cpOnFocus(){if(!cpCalendarVisible())return;if(!cpStatusFresh())return cpStatus();const {s,e}=cpRange();if(cpShownKey===cpEventsKey(cpSessionOwner(),s,e)&&cpShownAt&&Date.now()-cpShownAt<CP_FOCUS_MIN)return;return cpLoadEvents()}
function cpDisconnected(){cpInvalidate();cpCopyDrop(cpSessionOwner());cpCover=null;cpFromCopy=false;cpAnswered=true;cpFreshness('');cpState={connected:false,enabled:false,selected:[],calendars:[],colors:{},eventColors:{},email:null};cpEvents=[];cpShownKey='';cpEventSeq++;window.KPTUCalendarView?.cancel();cpSyncState();cpSyncEvents()}
async function cpSetEnabled(){if(!cpState)return;cpState.enabled=true;const ok=await cpSave();if(!ok)throw new Error('Google Calendar 설정을 저장하지 못했어요.')}
// This device's copy first: the last status and the shown range's events, while status and events are read again at once.
function cpRestore(){const owner=cpSessionOwner(),copy=cpCopyRead(owner);if(!copy||cpState?.connected)return false;cpOwner=owner;cpState={...copy.status,connected:true};cpSyncState();const {s,e}=cpRange();if(!cpShowCopy(owner,cpEventsKey(owner,s,e),s,e,false))cpPaint();return true}
// An event that the latest read no longer has (deleted here or elsewhere): out of the screen, the saved ranges and the home copy.
function cpForget(id,calendarId){
  if(!id)return;const same=ev=>ev.id===id&&(!calendarId||ev.calendarId===calendarId),owner=cpSessionOwner();
  if(cpEvents.some(same)){cpEvents=cpEvents.filter(ev=>!same(ev));cpSyncEvents()}
  for(const hit of cpRangeCache.values())if(hit.d?.events)hit.d={...hit.d,events:hit.d.events.filter(ev=>!same(ev))};
  const v=cpCopyRead(owner);if(v){for(const r of Object.values(v.ranges))r.events=r.events.filter(ev=>!same(ev));cpCopyStore(owner,v)}
  cpChanged(id);
}
// HOME-줄누르기: 다른 화면(홈) 위에서 연 수정 창으로 고치거나 지운 일정을 그 화면이 다시 읽게 알린다(지연 덮어쓰기 없음).
function cpChanged(id){try{window.dispatchEvent(new CustomEvent('kptu:calendar-changed',{detail:{source:'event',id}}))}catch{}}
// An event saved in Web2: the screen, the saved ranges and the home copy show the saved version at once (the reload that follows
// replaces them wholesale). prevCalendarId: the calendar it was in before a move.
function cpPut(ev,prevCalendarId){
  if(!ev?.id)return;const owner=cpSessionOwner(),from=prevCalendarId||ev.calendarId,old=x=>x.id===ev.id&&x.calendarId===from;
  const swap=list=>list.some(old)?list.map(x=>old(x)?{...x,...ev}:x):list;
  if(cpEvents.some(old)){cpEvents=swap(cpEvents);cpSyncEvents()}
  for(const hit of cpRangeCache.values())if(hit.d?.events)hit.d={...hit.d,events:swap(hit.d.events)};
  const v=cpCopyRead(owner);if(v){for(const r of Object.values(v.ranges))r.events=cpCopyEvents(swap(r.events));cpCopyStore(owner,v)}
  // CAL-일정사본맞추기(S86-06): 이 일정에 이어진 사업영역 주요 일정 행(사본)의 제목·시작도 같이 고친 뒤, 홈·사업영역이 다시 읽게 알린다.
  void syncEventMilestones(ev).catch(()=>{}).finally(()=>cpChanged(ev.id));
}
// An event opened from this device's copy: wait for the read under way (or read again when the last one failed) and answer
// 'present', 'gone' (the latest read no longer has it) or 'unknown' (Google did not answer; the copy is still shown).
async function cpConfirm(id,calendarId){
  const owner=cpSessionOwner(),same=ev=>ev.id===id&&(!calendarId||ev.calendarId===calendarId);
  for(let i=0;i<3&&cpFromCopy&&cpLoading;i++)await cpLoading.catch(()=>{});
  if(cpFromCopy&&!cpLoading&&cpState?.connected)await cpLoadEvents().catch(()=>{});
  if(!owner||owner!==cpSessionOwner()||cpFromCopy)return 'unknown';
  return cpEvents.some(same)?'present':'gone';
}
// 이 기기 저장본이 없으면 홈이 이미 받은 캘린더 목록 답으로 시작한다: 상태 답을 기다리지 않고 일정을 함께 묻고(직렬 한 단 줄임), 홈이 읽은 날은 바로 보인다.
function cpFromHome(){const owner=cpSessionOwner(),home=window.KPTUCalendarWeek?.arrived(window.KPTURuntime);if(!owner||!home||cpState?.connected)return false;cpOwner=owner;cpState={...home.status};cpSyncState();return true}
async function cpInit(){cpMessage('');if(!cpRestore())cpFromHome();await cpStatus();return true}
window.KPTUCalendarPersistence={paint:cpPaint,knows:cpKnows,state:()=>cpFresh,fromCopy:()=>cpFromCopy,forget:cpForget,put:cpPut,confirm:cpConfirm,decorate:cpDecorate,refresh:options=>cpLoadEvents(options),status:()=>cpStatus({force:true}),setEnabled:cpSetEnabled,disconnected:cpDisconnected,peek:()=>cpOwner===cpSessionOwner()?{owner:cpOwner,status:cpState}:null};
// 일정 생성·수정·삭제 직후 호출된다: 캐시와 진행 중 요청을 무시하고 새로 읽는다.
window.__KPTU_RELOAD_GOOGLE_EVENTS__=()=>cpLoadEvents({force:true});
window.__KPTU_CALENDAR_PERSISTENCE_READY__=cpInit().catch(e=>{console.warn('calendar persistence init',e);return false});
window.addEventListener('kptu:session-changed',e=>{const next=e.detail?.session?.user?.id||'';if(cpOwner&&next===cpOwner)return;cpOwner=next||null;cpInvalidate();cpShownKey='';cpCover=null;cpFromCopy=false;cpAnswered=false;cpCheckedAt=0;cpEventSeq++;cpFreshness('');cpState={connected:false,enabled:false,selected:[],calendars:[],colors:{},eventColors:{},email:null};cpEvents=[];window.KPTUCalendarView?.cancel();cpSyncState();cpSyncEvents()});
window.addEventListener('focus',()=>{cpOnFocus()});
