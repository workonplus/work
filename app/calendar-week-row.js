import {seoulDateKey,seoulParts,addSeoulDays,seoulClock} from './meeting-time.js';
import {clipWeek} from './calendar-layout-model.mjs';
import {addTip} from './calendar-tip.js';
// CALBLK ③(요청 4349, docs/design/note-calendar-block.md 3절 1-1): 월 보기 달력의 한 주(한 줄)를 그리는 한 곳.
// 일정 화면 월 보기(calendar-month-view.js)는 주마다, 노트 달력 블록의 한 달·한 주(달력 한 줄)도 이 함수를 부른다 — 칸·막대를 따로 만들지 않는다.
// 모양은 calendar-ui.css(.cmv-*·.cal-*). 자료·저장·누름 동작은 부르는 쪽이 맡는다(여기서는 표시 속성 data-google-event만 단다).
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const WEEK_NAMES=['일','월','화','수','목','금','토'];

// 요일 머리 줄. each(칸, 요일 번호, 이름): 부르는 쪽이 누름 표시를 더한다.
export function weekHead(each=null){
  const heads=document.createElement('div');heads.className='cmv-head-row';
  WEEK_NAMES.forEach((name,i)=>{const h=document.createElement('div');h.className='cal-head'+(i===0?' sunday':i===6?' saturday':'');h.textContent=name;each?.(h,i,name);heads.appendChild(h)});
  return heads;
}
// 일정 막대 하나. showTime: 제목 앞에 시각. suffix: 읽기 이름 끝에 붙일 말(보고 표시 등).
export function eventBar(seg,{showTime=false,suffix=''}={}){
  const ev=seg.ev,b=document.createElement('button');
  b.type='button';
  b.className='cal-event cmv-event google cp-event'+(seg.continuesLeft?' cmv-continues-left':'')+(seg.continuesRight?' cmv-continues-right':'');
  b.dataset.cmvEvent=ev.key;
  b.dataset.googleEvent=ev.id;b.dataset.googleCalendar=ev.calendarId;
  b.style.gridColumn=`${seg.startCol+1} / span ${seg.span}`;
  b.style.gridRow=String(seg.lane+1);
  b.style.background=ev.color;b.style.color=ev.text;
  if(ev.source==='google'){b.style.setProperty('--cmv-google-source',ev.color);b.style.setProperty('--cmv-google-ink',ev.text)}
  const tm=ev.allDay?'':seoulClock(ev.start);
  b.innerHTML=(showTime&&tm?`<span class="cmv-event-time">${esc(tm)}</span>`:'')+`<span class="cmv-event-title">${esc(ev.title)}</span>`;
  b.setAttribute('aria-label',(tm?tm+' ':'')+ev.title+suffix);addTip(b,(tm?tm+' ':'')+ev.title);
  return b;
}
// 한 주: 날짜 칸 7개 + 막대 줄 + '+n'. week = segmentWeeks의 한 주.
// month: 흐리게 할 기준 달(0~11), null이면 흐리게 하지 않는다(주 보기). caps: 날마다 보일 줄 수 7개.
// cell(칸, {date, key, day}): 날짜 숫자(day)를 칸에 넣는 일. 없으면 숫자만 넣는다. bar(조각): 막대 요소(null이면 그리지 않음).
// more(날짜, 개수): '+n'을 눌렀을 때.
export function weekRow(week,{month=null,today=seoulDateKey(new Date()),caps=Array(7).fill(Infinity),cell=null,bar=eventBar,more=()=>{}}={}){
  const wrap=document.createElement('div');wrap.className='cmv-week';wrap.dataset.weekStart=seoulDateKey(week.start);wrap.dataset.laneCount=String(week.laneCount);
  const dayGrid=document.createElement('div');dayGrid.className='cmv-week-days';
  for(let i=0;i<7;i++){
    const date=addSeoulDays(week.start,i),key=seoulDateKey(date),parts=seoulParts(date),box=document.createElement('div');
    box.className='cal-cell'+(month===null||parts.month===month?'':' other')+(key===today?' today ds-today':'');
    box.dataset.date=key;
    const day=document.createElement('span');day.className='cal-day'+(key===today?' ds-today-num':'');day.textContent=String(parts.day);
    if(cell)cell(box,{date,key,day});else box.append(day);
    dayGrid.appendChild(box);
  }
  const layer=document.createElement('div');layer.className='cmv-week-events';
  const {runs,hidden}=clipWeek(week,caps);
  if(bar)runs.forEach(run=>{const node=bar(run);if(node)layer.appendChild(node)});
  hidden.forEach((count,col)=>{
    if(!count)return;
    const date=addSeoulDays(week.start,col),parts=seoulParts(date),b=document.createElement('button');
    b.type='button';b.className='kptu-day-more';b.dataset.date=seoulDateKey(date);b.textContent=`+${count}`;b.style.gridColumn=String(col+1);b.style.gridRow=String(caps[col]+1);
    b.setAttribute('aria-label',`${parts.month+1}월 ${parts.day}일 일정 ${count}개 더 보기`);
    b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();more(date,count)});
    layer.appendChild(b);
  });
  wrap.append(dayGrid,layer);
  return {wrap,dayGrid,layer,hidden};
}
