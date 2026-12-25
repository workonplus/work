import {HOUR} from './calendar-week-timeline.js';
import {canDrag,moveTimed,resizeTimed,moveBand,resizeBand,moveDays,dayDiff,original,same,label} from './calendar-drag-model.js';
import {setWeekDrag} from './calendar-week-view.js';
import {offerUndoNotice} from './basket-record-delete.js';
import {createEdgeScroll} from './drag-edge-scroll.js';
// CAL-끌어옮기기(PC, 마우스): 주간 시간 일정(위아래 = 시간, 옆 = 날짜, 아래 끝 = 끝 시간), 주간 종일·여러 날 띠(옆 = 날짜, 오른쪽 끝 =
// 기간), 월간 일정(다른 날로)을 끌어 옮긴다. 이 모듈은 끌기 입력과 상태(메모리)만 갖고, 미리보기는 주간·월간 renderer가 그리며
// (setWeekDrag·KPTUCalendarMonthView.setDrag), 저장은 일정 수정 창과 같은 update-event 경로(KPTUCalendarEvents.saveMove)다.
// 짧게 누르기는 지금처럼 일정 열기(클릭)이고, 4px 넘게 움직여야 끌기가 된다. 끌기 뒤에 따라오는 클릭 한 번은 막는다.
// 시간 일정 ↔ 종일 줄 사이로 끌면 막는다(놓으면 원래 자리). 키보드는 그대로 Enter·Space로 수정 창을 연다.
// S51-16 CAL-할일끌기: 월간 칸 안 할 일 줄([data-drag="task"])도 같은 방식으로 다른 날짜 칸에 끌어 놓으면 기한(날짜만)이 바뀐다. 저장은 달력 할 일
// 목록 주인(calendar-tasks.js moveDue = 수정 창과 같은 google-tasks update). 체크 네모를 누른 것은 끌기로 잡지 않는다. 주간은 할 일이 줄이 아니라
// 개수 표시라 끌 것이 없다.
// V91-CD1 복사: 일정(시간·종일·여러 날 띠, 월·주)을 Ctrl(맥은 ⌥)을 누른 채 놓으면 옮기지 않고 놓은 자리에 같은 내용의 새 일정을 만든다(탐색기와 같은 방식 —
// 누른 상태는 끄는 도중 눌렀다 떼도 바로 따라가고(키 이벤트·움직임 모두), 놓는 순간의 상태가 정한다). 복사 중에는 조각에 + 표시, 커서 copy, 원래 일정은 흐려지지 않는다.
// 저장은 일정 만들기 경로(KPTUCalendarEvents.saveCopy = create-event)다. 끝 늘이기·할 일은 복사하지 않는다. 시작 자리와 같은 곳에 놓으면 복사하지 않는다.
// 끌기 손맛: 끌기가 시작되면 끄는 줄의 반투명 복제 조각 하나를 body 아래 고정 위치로 만들어(pointer-events:none) 커서를 따라가게 한다
// (pointermove마다 위치만 적어 두고 requestAnimationFrame 한 번에 transform만 바꿈). 놓기·Esc·창 밖으로 나가기에서 지운다. 렌더러 영역은 건드리지 않는다.
const PC=matchMedia('(min-width:761px)'),SLOP=4;
let g=null,swallowClick=false,swallowUp=false;
// 복사 키: 윈도우·리눅스 = Ctrl(탐색기), 맥 = ⌥ Option(파인더 — 맥에서 Ctrl+누르기는 우클릭이라 쓸 수 없다).
const MAC=/Mac|iPhone|iPad/i.test(navigator.platform||navigator.userAgent||'');
const copyKey=MAC?'Alt':'Control',copyHeld=e=>MAC?!!e.altKey:!!e.ctrlKey;
const canCopy=x=>!!x&&x.mode==='move'&&x.kind!=='task';
// Esc·창 밖으로 취소한 뒤 손을 뗄 때 따라오는 클릭(일정·할 일 열기)도 막는다.
const swallowNext=()=>{swallowClick=true;setTimeout(()=>{swallowClick=false},0)};
const findRaw=(id,calendarId)=>(window.__KPTU_GOOGLE_EVENTS__||[]).find(e=>e.id===id&&(e.calendarId||'primary')===calendarId);
const show=(state,view=g?.view)=>{if(view==='month')window.KPTUCalendarMonthView?.setDrag?.(state);else setWeekDrag(state)};
const toast=text=>window.KPTUCalendarEvents?.toast?.(text);
function columnAt(box,x){
  const days=[...box.querySelectorAll('.cwv-day[data-date]')];if(!days.length)return null;
  let best=days[0];for(const d of days){const r=d.getBoundingClientRect();if(x>=r.left)best=d}
  return best.dataset.date;
}
function cellAt(grid,x,y){
  for(const c of grid.querySelectorAll('.cal-cell[data-date]')){const r=c.getBoundingClientRect();if(x>=r.left&&x<r.right&&y>=r.top&&y<r.bottom)return c.dataset.date}
  return null;
}
// 주간 상자에서 시간표가 보이기 시작하는 높이(고정된 날짜 줄 + 종일 띠 아래).
function timelineTop(box){const band=box.querySelector('.cwv-bands:not([hidden])'),head=box.querySelector('.cwv-header');return (band||head)?.getBoundingClientRect().bottom??box.getBoundingClientRect().top}
function compute(e){
  const {raw,kind,mode}=g;
  if(g.view==='month'){const at=cellAt(g.box,e.clientX,e.clientY)||g.lastCell;g.lastCell=at;return {next:moveDays(raw,dayDiff(g.fromCell,at)),blocked:false}}
  const col=columnAt(g.box,e.clientX),dayDelta=dayDiff(g.fromCol,col);
  if(kind==='timed'){
    const blocked=e.clientY<timelineTop(g.box);
    const minuteDelta=((e.clientY+g.box.scrollTop)-g.y0)/HOUR*60;
    return {next:mode==='resize'?resizeTimed(raw,{minuteDelta}):moveTimed(raw,{dayDelta,minuteDelta}),blocked};
  }
  const band=g.box.querySelector('.cwv-bands');const blocked=!!band&&e.clientY>band.getBoundingClientRect().bottom+4;
  return {next:mode==='resize'?resizeBand(raw,{dayDelta}):moveBand(raw,{dayDelta}),blocked};
}
function setCopy(on){
  if(!g||g.saving)return;on=on&&canCopy(g);if(g.copy===on)return;g.copy=on;
  document.documentElement.classList.toggle('cal-drag-copy',on);g.ghost?.el.classList.toggle('cal-drag-ghost-copy',on);
  if(g.started&&g.next)paint();
}
function paint(){if(!g?.next)return show(null);show({key:g.key,kind:g.kind,next:g.next,blocked:g.blocked,saving:g.saving,label:g.blocked?(g.copy?'여기로는 복사할 수 없음':'여기로는 옮길 수 없음'):(g.copy?'복사 · ':'')+label(g.next),copy:g.copy})}
// 끄는 줄의 반투명 복제 조각. 달력 밖(body)에 두면 달력 CSS가 닿지 않으므로 만들 때 한 번 계산된 모양을 그대로 옮겨 적는다.
const GHOST_SKIP=/^(position|left|top|right|bottom|inset|margin|transform|translate|rotate|scale|opacity|transition|animation|z-index|pointer-events|grid|will-change|width|height|cursor)/;
function copyLook(from,to,root){
  const cs=getComputedStyle(from);
  for(let i=0;i<cs.length;i++){const p=cs[i];if(root&&GHOST_SKIP.test(p))continue;to.style.setProperty(p,cs.getPropertyValue(p))}
  [...from.children].forEach((c,i)=>{if(to.children[i])copyLook(c,to.children[i],false)});
}
function ghostStart(e){
  // 누르는 동안의 눌림 움직임(UI-누름움직임: 가운데 기준 .94배)이 걸린 채 재면 조각이 작고 안쪽으로 밀린다 → 원래 크기·자리로 되돌려 잰다.
  const b=g.el.getBoundingClientRect(),w=g.el.offsetWidth||b.width,h=g.el.offsetHeight||b.height,r={left:b.left+(b.width-w)/2,top:b.top+(b.height-h)/2,width:w,height:h},c=g.el.cloneNode(true);
  copyLook(g.el,c,true);
  [c,...c.querySelectorAll('*')].forEach(n=>{for(const a of [...n.attributes])if(a.name==='id'||a.name==='tabindex'||a.name==='title'||a.name.startsWith('data-')||a.name.startsWith('aria-'))n.removeAttribute(a.name)});
  c.className='cal-drag-ghost'+(g.copy?' cal-drag-ghost-copy':'');c.setAttribute('aria-hidden','true');c.setAttribute('inert','');
  Object.assign(c.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0',zIndex:'10000',opacity:'.7',pointerEvents:'none',transition:'none',willChange:'transform',transform:`translate3d(${e.clientX-g.x0}px,${e.clientY-g.y1}px,0)`});
  const plus=document.createElement('span');plus.className='cal-drag-plus';plus.textContent='+';c.append(plus);
  document.body.append(c);
  document.documentElement.classList.add('cal-drag-on');document.documentElement.classList.toggle('cal-drag-copy',!!g.copy);
  g.ghost={el:c,ox:g.x0,oy:g.y1,x:e.clientX,y:e.clientY,frame:0};
}
function ghostMove(e){
  const h=g?.ghost;if(!h)return;h.x=e.clientX;h.y=e.clientY;if(h.frame)return;
  h.frame=requestAnimationFrame(()=>{h.frame=0;h.el.style.transform=`translate3d(${h.x-h.ox}px,${h.y-h.oy}px,0)`});
}
function ghostEnd(was){
  edgeScroll.stop();
  const h=was?.ghost;if(!h)return;if(h.frame)cancelAnimationFrame(h.frame);h.el.remove();was.ghost=null;
  document.documentElement.classList.remove('cal-drag-on','cal-drag-copy');
}
// S70-75 STD-끌기자동스크롤: 끄는 동안 칸 끝에 가면 저절로 굴린다 — 모든 끌기와 같은 공용 부품(drag-edge-scroll.js). 전에는 이 파일만의 계산으로
// 주간 시간 일정만, 움직일 때만 12px씩 굴렀다(월간·넓힌 달력·종일 띠는 굴리지 않음). 주간 시간표는 고정된 날짜 줄 아래부터가 칸이다(timelineTop).
// 굴린 뒤에는 같은 포인터 자리로 놓을 곳을 다시 계산한다(손을 멈춰도).
const timeline=box=>({getBoundingClientRect:()=>{const r=box.getBoundingClientRect();return {top:timelineTop(box),bottom:r.bottom,left:r.left,right:r.right}},scrollBy:(x,y)=>box.scrollBy(x,y)});
const edgeScroll=createEdgeScroll({prefer:()=>!g?null:g.view==='week'&&g.kind==='timed'?timeline(g.box):g.box,onScroll:(x,y)=>{if(!g?.started||g.saving)return;const r=compute({clientX:x,clientY:y});g.next=r.next;g.blocked=r.blocked||!r.next;paint()}});
function downTask(e,el){
  const month=el.closest('#calendarGrid');if(!month||e.target.closest('.cmv-cell-task-box,.cmv-task-mark'))return;
  const id=el.dataset.calendarTask,from=cellAt(month,e.clientX,e.clientY);if(!id||!from)return;
  g={el,box:month,view:'month',kind:'task',mode:'move',key:{id},raw:{allDay:true,start:from},pointer:e.pointerId,x0:e.clientX,y1:e.clientY,y0:e.clientY,started:false,next:null,blocked:false,saving:false,fromCell:from,lastCell:from};
}
function down(e){
  swallowUp=false;
  // 손 뗌(pointerup)을 못 받고 남은 끌기 준비(창 밖에서 손을 뗀 경우 등)는 새로 누를 때 버린다. 저장 중인 끌기는 그대로 둔다.
  if(g&&!g.saving&&!g.started)g=null;
  // Ctrl(맥은 ⌥)을 누른 채 잡는 것은 복사 끌기다. 맥의 Ctrl+누르기(우클릭)·⌘·Shift는 지금처럼 끌기로 잡지 않는다.
  if(g||e.button!==0||e.pointerType!=='mouse'||!PC.matches||e.metaKey||e.shiftKey||(MAC&&e.ctrlKey))return;
  const task=e.target.closest?.('[data-drag="task"][data-calendar-task]');if(task){if(e.ctrlKey)return;return downTask(e,task)}
  const el=e.target.closest?.('[data-drag][data-google-event]');if(!el)return;
  const week=el.closest('#calendarWeek'),month=el.closest('#calendarGrid');const box=week||month;if(!box)return;
  const id=el.dataset.googleEvent,calendarId=el.dataset.googleCalendar||'primary',raw=findRaw(id,calendarId);
  if(!raw||!canDrag(calendarId,window.__KPTU_GOOGLE_STATE__))return;
  g={el,box,view:week?'week':'month',kind:el.dataset.drag,mode:e.target.closest('[data-drag-resize]')?'resize':'move',key:{id,calendarId},raw,pointer:e.pointerId,x0:e.clientX,y1:e.clientY,y0:e.clientY+box.scrollTop,started:false,next:null,blocked:false,saving:false,copy:false};
  g.copy=copyHeld(e)&&canCopy(g);
  if(week)g.fromCol=columnAt(box,e.clientX);else g.fromCell=g.lastCell=cellAt(box,e.clientX,e.clientY);
  if(g.view==='month'&&!g.fromCell){g=null;return}
}
function move(e){
  if(!g||g.saving||e.pointerId!==g.pointer)return;
  // 명진 11/24 "일정에 마우스를 올려두면 배경이 생김": 손 뗌을 못 받은 채 남은 끌기가 버튼을 누르지 않은 마우스 움직임(그냥 올려 두기)에
  // 놓을 칸 표시·끄는 조각을 그렸다. 끌기는 왼쪽 버튼을 누르고 있는 동안만 — 버튼이 떨어져 있으면 그 끌기를 취소한다.
  if(!(e.buttons&1)){cancel();return}
  if(!g.started){if(Math.hypot(e.clientX-g.x0,e.clientY-g.y1)<SLOP)return;g.started=true;try{g.el.setPointerCapture(e.pointerId)}catch{};getSelection?.()?.removeAllRanges?.();ghostStart(e)}
  e.preventDefault();setCopy(copyHeld(e));ghostMove(e);edgeScroll.update(e.clientX,e.clientY);
  const r=compute(e);g.next=r.next;g.blocked=r.blocked||!r.next;paint();
}
function cancel(){if(!g)return;const was=g;g=null;ghostEnd(was);if(was.started)show(null,was.view)}
async function up(e){
  if(!g&&swallowUp){swallowUp=false;swallowNext();return}
  if(!g||g.saving||e.pointerId!==g.pointer)return;
  if(!g.started){g=null;return}
  swallowClick=true;setTimeout(()=>{swallowClick=false},0);
  ghostEnd(g);
  const r=compute(e);g.next=r.next;g.blocked=r.blocked||!r.next;
  if(g.kind==='task')return dropTask();
  g.copy=canCopy(g)&&copyHeld(e);
  if(g.blocked||same(g.raw,g.next)){if(g.blocked)toast(g.copy?(g.kind==='timed'&&g.view==='week'?'시간 일정은 종일 줄로 복사할 수 없어요.':g.kind==='band'?'종일 일정은 시간표로 복사할 수 없어요.':'여기로는 복사할 수 없어요.'):g.kind==='timed'&&g.view==='week'?'시간 일정은 종일 줄로 옮길 수 없어요.':g.kind==='band'?'종일 일정은 시간표로 옮길 수 없어요.':'여기로는 옮길 수 없어요.');cancel();return}
  if(g.copy)return dropCopy();
  const drop=g;drop.saving=true;paint();
  const before=original(drop.raw),result=await window.KPTUCalendarEvents?.saveMove?.(drop.key.id,drop.key.calendarId,before,drop.next,{anchor:drop.el})||{status:'unknown',text:'저장 경로를 불러오지 못했어요.'};
  if(g===drop){g=null;show(null,drop.view)}
  if(result.status==='stale'||result.status==='cancelled')return;
  if(result.status!=='saved'){if(result.text)toast(result.text);if(['changed','unknown'].includes(result.status))window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});return}
  const after=original(result.event);
  // CAL-반복일정수정: 이후 모두·전체로 옮긴 것은 서버가 준 되돌리기 표로 되돌린다(회차 id가 바뀌어 시간만 되돌릴 수 없다). 표가 없으면 [되돌리기]를 보이지 않는다.
  if(result.scope&&result.scope!=='this'){
    const text=result.scope==='following'?'옮김 · 이후 모두':'옮김 · 전체';
    if(!result.undo){toast(text);return}
    offerUndoNotice({text,onUndo:()=>window.KPTUCalendarEvents.undoSeries(drop.key.calendarId,result.undo,result.epoch)});return;
  }
  offerUndoNotice({text:result.recurring?'옮김 · 반복 일정 중 이 일정만':'옮김',onUndo:async()=>{
    const back=await window.KPTUCalendarEvents.saveMove(drop.key.id,drop.key.calendarId,after,before,{scope:'this'});
    if(back.status==='stale')return {status:'stale'};
    if(back.status==='saved')return {status:'restored',message:'원래 시간으로 되돌렸어요.'};
    if(['changed','unknown'].includes(back.status))window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});
    return {status:'failed',message:back.text||'되돌리지 못했어요.'};
  }});
}
// 복사: 놓은 자리에 새 일정을 만든다. 저장하는 동안 놓은 자리에 점선 미리보기가 남고(원래 일정은 그대로), 실패하면 미리보기를 지우고 한 줄 알린다.
// 성공하면 '일정을 복사했어요' + [되돌리기](방금 만든 복사본만 지움).
async function dropCopy(){
  const drop=g;drop.saving=true;paint();
  const result=await window.KPTUCalendarEvents?.saveCopy?.(drop.key.id,drop.key.calendarId,original(drop.raw),drop.next)||{status:'unknown',text:'저장 경로를 불러오지 못했어요.'};
  if(g===drop){g=null;show(null,drop.view);document.documentElement.classList.remove('cal-drag-copy')}
  if(result.status==='stale')return;
  if(result.status!=='saved'){if(result.text)toast(result.text);if(['changed','unknown','gone'].includes(result.status))window.__KPTU_RELOAD_GOOGLE_EVENTS__?.()?.catch?.(()=>{});return}
  const copy=result.event;
  offerUndoNotice({text:result.recurring?'일정을 복사했어요 · 반복 없이 이 일정만':'일정을 복사했어요',onUndo:async()=>{
    const back=await window.KPTUCalendarEvents.removeCopy(copy.id,copy.calendarId,result.epoch);
    if(back.status==='saved')return {status:'restored',message:'복사한 일정을 삭제했어요.'};
    return {status:'failed',message:back.text||'되돌리지 못했어요.'};
  }});
}
// 할 일: 놓은 칸의 날짜로 기한만 바꾼다. 같은 칸이면 아무것도 하지 않는다. 실패하면 원래 자리 + 알림, 성공하면 [되돌리기].
async function dropTask(){
  const drop=g,day=drop.next?.start;
  if(drop.blocked||!day||day===drop.fromCell){cancel();return}
  // 요청 3885: 놓자마자 달력의 할 일이 새 날짜로 바뀐다(moveDue가 곧바로 그리고 저장은 뒤에서). 끌기 표시는 저장을 기다리지 않고 끝낸다.
  const api=window.KPTUCalendarTasks,pending=api?.moveDue?.(drop.key.id,day);
  if(g===drop){g=null;show(null,drop.view)}
  const result=await pending||{status:'failed',text:'기한을 바꾸지 못했어요. 잠시 뒤 다시 해 주세요.'};
  if(result.status==='stale'||result.status==='same')return;
  if(result.status!=='saved'){if(result.text)toast(result.text);return}
  const before=result.before;
  offerUndoNotice({text:`할 일 옮김 · ${label(moveDays({allDay:true,start:day},0))}`,onUndo:async()=>{
    const back=await window.KPTUCalendarTasks?.moveDue?.(drop.key.id,before);
    if(!back||back.status==='stale')return {status:'stale'};
    if(back.status==='saved'||back.status==='same')return {status:'restored',message:'원래 날짜로 되돌렸어요.'};
    return {status:'failed',message:back.text||'되돌리지 못했어요.'};
  }});
}
document.addEventListener('pointerdown',down,true);
document.addEventListener('pointermove',move,{capture:true,passive:false});
document.addEventListener('pointerup',up,true);
document.addEventListener('pointercancel',e=>{swallowUp=false;if(g&&!g.saving&&e.pointerId===g.pointer)cancel()},true);
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&g&&!g.saving&&g.started){e.preventDefault();e.stopPropagation();swallowUp=true;swallowNext();cancel();return}
  if(e.key===copyKey&&g?.started)setCopy(true);
},true);
// 끄는 도중 복사 키를 떼면 바로 옮기기 모양으로 돌아간다(누른 채 가만히 있어도).
document.addEventListener('keyup',e=>{if(e.key===copyKey&&g?.started)setCopy(false)},true);
// 끌기 뒤 클릭은 일정 열기·새 일정 만들기보다 먼저(window capture) 막는다.
window.addEventListener('click',e=>{if(swallowClick){swallowClick=false;e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('dragstart',e=>{if(e.target?.closest?.('[data-drag]'))e.preventDefault()},true);
window.addEventListener('kptu:session-changed',cancel);
// 끄는 동안 글자 선택을 막고, 창 밖으로 나가거나 창이 포커스를 잃으면 끌기를 취소한다(조각도 지움).
document.addEventListener('selectstart',e=>{if(g?.started)e.preventDefault()},true);
document.documentElement.addEventListener('mouseleave',e=>{if(g?.started&&!g.saving&&!e.relatedTarget){swallowUp=true;swallowNext();cancel()}});
window.addEventListener('blur',()=>{if(g?.started&&!g.saving)cancel()});
window.__KPTU_CALENDAR_DRAG_READY__=Promise.resolve(true);
