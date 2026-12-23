import {seoulDateKey,seoulParts,seoulDate,addSeoulDays,seoulClock,formatSeoulTime} from './meeting-time.js';
import {canDrag,dayDiff as dragDayDiff} from './calendar-drag-model.js';
// CALBLK ①(요청 4349): 날짜 셈·일정 값 고르기·막대 자리 계산은 DOM 없는 한 곳(노트 달력 블록과 함께 쓴다).
import {dateOnly,dayStart,googleColor,normalizeGoogle,eventSort,segmentWeeks} from './calendar-layout-model.mjs';
import {pinchZoom,releaseZoom,focalScroll,ZOOM_BACK_MS} from './calendar-pinch-model.mjs';
// BIZ-보고할일정 PR B: 일정 막대 앞 ✓(보고 씀)·□(보고할 일정) 표시 부품.
import {planMarkOf,planMarkEl,planMarkSuffix} from './report-plan-mark.js';
import {keepMenus} from './anchored-menu.js';
// CAL-말풍선통일(S69-21): 일정 막대·할 일 줄의 마우스 올림 말풍선은 주 보기와 같은 공용 부품(잘린 제목만, 떠서 칸을 밀지 않음).
import {addTip} from './calendar-tip.js';
(()=>{
  if(window.KPTUCalendarMonthView)return;
  const mq760=window.matchMedia('(max-width:760px)');
  const mqPc=window.matchMedia('(min-width:761px)');
  // Up to 12px per axis is still a tap; a larger move suppresses the release click.
  const tapSlop=()=>12;
  let last=null,touchStart=null,suppressUntil=0,resizeFrame=0;
  // 누름 막기 시간은 흐르는 시계(performance.now)로 잰다 — 기기 시각이 바뀌어도(또는 멈춰도) 막기가 남지 않게.
  const clickClock=()=>globalThis.performance?.now?.()??Date.now();
  let layoutSize={width:document.documentElement.clientWidth,height:document.documentElement.clientHeight};
  // Google tasks by due date (CAL-할일). calendar-tasks.js owns this list and hands it over with setTasks().
  // tasksSig starts as the signature of the empty list, so the first fetch that finds no tasks does not redraw the grid a second time (S54-11).
  let tasks=[],tasksSig='[]',manyLists=false;
  // CAL-끌어옮기기(PC 월간): 끄는 동안 옮겨 갈 날짜 칸 표시도 이 renderer가 그린다. 상태는 calendar-drag.js가 setDrag로 넘긴다(메모리만).
  let drag=null;
  // S46-23: 폰 월 보기의 펼침 상태(메모리만). monthKey가 바뀌면(달 바꾸기) 한 화면 크기로 돌아간다.
  let expanded=false,expandable=false,monthKey='',animateFrom=null;
  // S52-11 CAL-폰달력핀치: 폰 월 보기 두 손가락 칸 키우기. zoom = 칸 배율(1~2.5, calendar-pinch-model.mjs), zoomMode = 커진 모양으로 그리는 중
  // (손짓 중 배율이 1까지 내려와도 손을 뗄 때까지는 커진 모양). 메모리만 — 달 바꾸기·화면 떠나기·폰 폭이 아니게 되면 처음 크기.
  let zoom=1,zoomMode=false,pinch=null,zoomBack=0;

  const pad=n=>String(n).padStart(2,'0');
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const key=seoulDateKey;
  function visibleRange(year,month){
    const first=seoulDate(year,month),weekday=seoulParts(first).weekday,start=addSeoulDays(first,-weekday),days=seoulParts(seoulDate(year,month+1,0)).day;
    const weeks=Math.max(5,Math.min(6,Math.ceil((weekday+days)/7)));
    const end=addSeoulDays(start,weeks*7);
    return {start,end,weeks,days:weeks*7};
  }
  function cssPx(el,name,fallback){
    const value=parseFloat(getComputedStyle(el).getPropertyValue(name));
    return Number.isFinite(value)?value:fallback;
  }
  // S46-23 폰 월 보기: 처음엔 '한 화면' 크기(위 줄·하단바·[+] 자리를 뺀 남은 높이를 주 수로 나눔), 일정이 칸을 넘치는 달은
  // 달력을 위아래로 밀면 칸이 커져 모두 보이는 '펼친' 크기. 크기는 메모리에만 두고(기기 저장 없음) 열 때·달 바꿀 때 늘 한 화면으로 시작한다.
  function phoneLayout(grid,weeks,head){
    const header=cssPx(grid,'--cmv-date-header-height',20),step=cssPx(grid,'--cmv-lane-step',14),moreHeight=cssPx(grid,'--cmv-more-height',16);
    // 아주 낮은 화면에서도 일정 3줄 + '+n'은 남긴다(그보다 낮으면 그때만 화면 스크롤). 보통 폰 높이에서는 한 화면에 다 들어간다.
    const minWeek=Math.ceil(header+3*step+moreHeight+2);
    grid.style.setProperty('--cmv-content-week-height',minWeek+'px');
    const headHeight=head?.getBoundingClientRect().height||cssPx(grid,'--cmv-head-height',23);
    const style=getComputedStyle(grid);
    const border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
    const minGrid=Math.ceil(headHeight+minWeek*weeks+border);
    const view=grid.closest('#calendarView');
    let height=minGrid;
    if(!view||!view.classList.contains('hidden')){
      const viewportHeight=document.documentElement.clientHeight||window.innerHeight||0;
      const gridBox=grid.getBoundingClientRect();
      // 달력 아래에 오는 것(카드 아래 여백, 하단바·전환 줄·[+] 자리인 화면 끝 여백 ::after, 화면 칸 아래 여백)만 더한다.
      // 화면 칸 아래끝 − 달력 아래끝으로 재면, 처음 그릴 때(달력이 아직 비어 있음) 화면 칸 최소 높이만큼 부풀어 틀린다.
      const px=(el,prop,pseudo)=>el?(parseFloat(getComputedStyle(el,pseudo)[prop])||0):0;
      const card=grid.closest('.calendar-card');
      const tail=px(grid,'marginBottom')+(card&&card!==view?px(card,'paddingBottom')+px(card,'borderBottomWidth'):0)+px(view,'paddingBottom')+px(view,'height','::after');
      const available=Math.floor(viewportHeight-(gridBox.top+window.scrollY)-tail);
      height=Math.max(minGrid,available);
    }
    const rowHeight=Math.max(minWeek,(height-headHeight-border)/weeks);
    const slots=Math.max(1,Math.floor((rowHeight-header-2-Math.max(0,moreHeight-step))/step));
    if(expanded&&!zoomMode)grid.style.removeProperty('--cmv-grid-height');else grid.style.setProperty('--cmv-grid-height',height+'px');
    grid.dataset.cmvViewportHeight=String(height);
    grid.dataset.cmvLaneSlots=String(slots);
    return {height,rowHeight,slots,dateHeaderHeight:header,laneStep:step};
  }
  function viewportLayout(grid,weeks,head,maxLanes){
    if(mq760.matches)return phoneLayout(grid,weeks,head);
    const header=cssPx(grid,'--cmv-date-header-height',44),step=cssPx(grid,'--cmv-lane-step',14);
    const required=mqPc.matches?0:header+Math.min(1,maxLanes)*step+(maxLanes>1?44:0)+2;
    grid.style.setProperty('--cmv-content-week-height',required+'px');
    const headHeight=cssPx(grid,'--cmv-head-height',23),minWeek=Math.max(required,cssPx(grid,'--cmv-min-week-height',58));
    const dateHeaderHeight=cssPx(grid,'--cmv-date-header-height',23),laneStep=cssPx(grid,'--cmv-lane-step',14);
    const style=getComputedStyle(grid);
    const border=(parseFloat(style.borderTopWidth)||0)+(parseFloat(style.borderBottomWidth)||0);
    const minGrid=Math.ceil(headHeight+minWeek*weeks+border);
    const view=grid.closest('#calendarView');
    let height=minGrid;
    if(!view||!view.classList.contains('hidden')){
      // Pinch zoom changes the visual viewport, not the layout space available to the grid.
      const viewportHeight=document.documentElement.clientHeight||window.innerHeight||window.visualViewport?.height||0;
      const safeBottom=view?(parseFloat(getComputedStyle(view).paddingBottom)||0):0;
      // Page scrolling must not create extra slots when tasks or events trigger a rerender.
      const gridTop=grid.getBoundingClientRect().top;
      const available=Math.floor(viewportHeight-gridTop-safeBottom);
      height=Math.max(minGrid,available);
      height=Math.min(height,Math.max(minGrid,Math.floor(viewportHeight*.82)));
    }
    grid.style.setProperty('--cmv-grid-height',height+'px');
    grid.dataset.cmvViewportHeight=String(height);
    const actualHead=head?.getBoundingClientRect().height||headHeight;
    const rowHeight=Math.max(minWeek,(grid.clientHeight-actualHead)/weeks);
    const slots=Math.max(1,Math.floor((rowHeight-dateHeaderHeight-2)/laneStep));
    grid.dataset.cmvLaneSlots=String(slots);
    return {height,rowHeight,slots,dateHeaderHeight,laneStep};
  }
  function laneCap(laneCount,layout){
    if(mq760.matches)return laneCount>layout.slots?layout.slots-1:layout.slots;
    return laneCount>layout.slots?Math.max(1,Math.floor((layout.rowHeight-layout.dateHeaderHeight-44-2)/layout.laneStep)):layout.slots;
  }
  // t.date is the date part of the Google due value (YYYY-MM-DD), used as it is, so no time zone can move it to another day.
  function normalizeTask(t){
    const start=dateOnly(t.date);
    return {key:'task:'+t.id,id:t.id,source:'task',title:t.title||'(제목 없음)',list:t.list||'',start,end:new Date(start),allDay:true,done:!!t.done,overdue:!!t.overdue};
  }
  function taskLabel(ev){
    return '할 일: '+ev.title+(ev.done?', 완료':ev.overdue?', 기한 지남':'');
  }
  // 말풍선 글: 잘린 제목 전체 + 목록 이름(할 일 목록이 둘 이상일 때만). 날짜는 칸·창 머리에 이미 보이므로 넣지 않는다. 띄우는 규칙은 calendar-tip.js.
  const taskTip=ev=>ev.title+(manyLists&&ev.list?' · '+ev.list:'');
  // A task is drawn as an outlined chip with a completion circle, unlike the filled event bars; a completed one is struck and faded.
  function taskButton(ev,className){
    const b=document.createElement('button');
    b.type='button';
    b.className='cal-event cmv-task '+className+(ev.done?' cmv-task-done':ev.overdue?' cmv-task-overdue':'');
    b.dataset.calendarTask=ev.id;
    b.innerHTML=`<span class="cmv-task-mark" aria-hidden="true">${ev.done?'✓':''}</span><span class="cmv-event-title">${esc(ev.title)}</span>`;
    b.setAttribute('aria-label',taskLabel(ev));addTip(b,taskTip(ev));
    return b;
  }
  // S48-6c 폰 월 보기(2026-11-02 명진 결정): 기한이 그날인 할 일도 칸 안에 제목 줄로. 일정 막대와 구별되게 바탕색 없이 글자만,
  // 앞에 작은 체크 네모. 완료한 할 일은 칸에 넣지 않는다(그날 목록에는 그대로). 누르면 calendar-tasks.js가 할 일 상세 창을 연다.
  function cellTaskButton(seg){
    const ev=seg.ev,b=document.createElement('button');
    b.type='button';
    b.className='cmv-cell-task'+(ev.overdue?' cmv-cell-task-overdue':'');
    b.dataset.calendarTask=ev.id;
    b.style.gridColumn=`${seg.startCol+1} / span 1`;
    b.style.gridRow=String(seg.lane+1);
    b.innerHTML=`<span class="cmv-cell-task-box" aria-hidden="true"></span><span class="cmv-event-title">${esc(ev.title)}</span>`;
    b.setAttribute('aria-label',taskLabel(ev));addTip(b,taskTip(ev));
    // S51-16 CAL-할일끌기: PC 마우스로 다른 날짜 칸에 끌어 놓으면 기한이 바뀐다(끌기·저장은 calendar-drag.js). 완료한 할 일은 끌지 않는다.
    if(mqPc.matches&&!ev.done)b.dataset.drag='task';
    return b;
  }
  // 할 일은 하루짜리라 그 날짜 칸의 일정 줄 아래에 차례로 붙인다(같은 칸에서 일정 먼저, 할 일 다음). 줄 수(laneCount)에 더해져
  // 칸에 안 들어가는 만큼은 일정과 함께 '+n'으로 합쳐지고, 밀어서 펼치면 할 일 제목도 다 보인다.
  function addCellTasks(week,pendingByDate){
    const byCol=Array.from({length:7},(_,col)=>pendingByDate.get(key(addSeoulDays(week.start,col)))||[]);
    byCol.forEach((list,col)=>{
      if(!list.length)return;
      let lane=Math.max(0,...week.segments.filter(seg=>seg.startCol<=col&&seg.endCol>=col).map(seg=>seg.lane+1));
      [...list].sort((a,b)=>(b.overdue?1:0)-(a.overdue?1:0)||String(a.title).localeCompare(String(b.title),'ko')).forEach(t=>{
        week.segments.push({ev:normalizeTask(t),startCol:col,endCol:col,span:1,continuesLeft:false,continuesRight:false,lane:lane++});
      });
      week.laneCount=Math.max(week.laneCount,lane);
    });
  }
  // S52-19 CAL-확대높이따로(명진 11/07): 두 손가락으로 키운 동안은 제목이 줄을 바꿔 높이가 저마다 다르다. 한 주 가로 줄(lane)을 7일이
  // 같이 쓰면 그 줄에서 가장 긴 제목 높이로 같은 줄 일정이 다 늘어나므로, 여러 날에 걸친 띠(span>1)만 위쪽 가로 줄로 잇고
  // 하루짜리 일정·할 일은 날마다 따로 쌓는다(자기 글 길이만큼). 처음 크기·PC는 줄 높이가 고정이라 기존 가로 줄 그대로.
  function zoomStacks(week){
    const bands=[],lanes=[],stacks=Array.from({length:7},()=>[]);
    week.segments.forEach(seg=>{
      if(seg.span<=1){stacks[seg.startCol].push(seg);return}
      let lane=0;
      for(;lane<lanes.length;lane++)if(lanes[lane].every(x=>seg.endCol<x.startCol||seg.startCol>x.endCol))break;
      (lanes[lane]||(lanes[lane]=[])).push(seg);
      bands.push({...seg,lane});
    });
    // 하루짜리는 그 날 띠 아래부터: 그 날에 걸친 띠의 마지막 줄 다음 칸에서 시작해 맨 아래 줄(늘어나는 줄)까지 걸친다.
    const top=Array.from({length:7},(_,col)=>Math.max(0,...bands.filter(b=>b.startCol<=col&&b.endCol>=col).map(b=>b.lane+1)));
    return {bands,bandLanes:lanes.length,stacks,top};
  }
  function appendZoomStacks(week,layer){
    const z=zoomStacks(week);
    layer.style.setProperty('--cmv-band-lanes',String(z.bandLanes));
    z.bands.forEach(seg=>layer.appendChild(eventButton(seg)));
    z.stacks.forEach((list,col)=>{
      if(!list.length)return;
      const stack=document.createElement('div');stack.className='cmv-day-stack';stack.dataset.date=key(addSeoulDays(week.start,col));
      stack.style.gridColumn=String(col+1);stack.style.gridRow=`${z.top[col]+1} / ${z.bandLanes+2}`;
      list.forEach(seg=>{const b=seg.ev.source==='task'?cellTaskButton(seg):eventButton(seg,{zoomed:true});b.style.removeProperty('grid-column');b.style.removeProperty('grid-row');stack.appendChild(b)});
      layer.appendChild(stack);
    });
  }
  function timeLabel(ev){
    if(ev.allDay)return '';
    return seoulClock(ev.start);
  }
  function eventButton(seg,{zoomed=false}={}){
    const ev=seg.ev;
    const b=document.createElement('button');
    b.type='button';
    b.className='cal-event cmv-event '+'google cp-event'+(seg.continuesLeft?' cmv-continues-left':'')+(seg.continuesRight?' cmv-continues-right':'');
    b.dataset.cmvEvent=ev.key;
    b.dataset.googleEvent=ev.id;b.dataset.googleCalendar=ev.calendarId;
    b.style.gridColumn=`${seg.startCol+1} / span ${seg.span}`;
    b.style.gridRow=String(seg.lane+1);
    b.style.background=ev.color;b.style.color=ev.text;
    if(ev.source==='google'){b.style.setProperty('--cmv-google-source',ev.color);b.style.setProperty('--cmv-google-ink',ev.text)}
    // BIZ-보고할일정 PR B: 보고할 일정이면 막대 맨 앞에 ✓·□(report-plan-mark.js). 읽어 둔 값이 없으면 표시 없이 지금 그대로.
    const plan=ev.source==='google'?planMarkOf(ev.raw):null;
    const tm=timeLabel(ev),label=(tm?tm+' ':'')+ev.title+planMarkSuffix(plan);
    // S52-11 CAL-제목먼저(명진 11/07): 폰 월 보기 칸 안 줄은 제목만 — 시각은 읽기 이름(aria-label·title)과 그날 목록·일정 창에 남는다.
    // PC·펼친 폴드(761px 이상)는 칸이 넓어 시각 + 제목 그대로.
    // S52-40 CAL-확대시각(명진 11/07·11/08): 폰에서 두 손가락으로 키운 동안 날마다 쌓는 하루짜리 일정(appendZoomStacks → zoomed)은
    // 제목 앞에 작은 시각. 띠·종일·할 일은 시각 없음. 오므리면 render가 다시 그려 제목만.
    const showTime=tm&&(!mq760.matches||(zoomed&&zoomMode&&seg.span<=1));
    b.innerHTML=(showTime?`<span class="cmv-event-time">${esc(tm)}</span>`:'')+`<span class="cmv-event-title">${esc(ev.title)}</span>`;
    if(plan)b.prepend(planMarkEl(plan));
    b.setAttribute('aria-label',label);addTip(b,(tm?tm+' ':'')+ev.title);
    return b;
  }
  function dayEvents(events,date){
    const s=dayStart(date),e=new Date(addSeoulDays(s,1).getTime()-1);
    return events.filter(ev=>ev.start<=e&&ev.end>=s).sort(eventSort);
  }
  function allEvents(options){
    return [
      ...(options.googleEvents||[]).map(ev=>normalizeGoogle(ev,options.googleState||{})),
      ...(options.taskFind?tasks.filter(options.taskFind):tasks).map(normalizeTask) // S70-57 맨 위 칸 '일정에서 찾기'(calendar-view.js)
    ].filter(ev=>Number.isFinite(ev.start.getTime())&&Number.isFinite(ev.end.getTime()));
  }
  // MENU-자리나머지: 칸 안 할 일 줄을 우클릭해 연 할 일 메뉴(calendar-tasks.js)는 달력을 다시 그린 뒤 같은 할 일의 새 줄에 붙고, 없어지면 닫힌다(공용 keepMenus).
  // again = 이 파일 안에서 지난번 값(last)으로 다시 그리기(창 크기·달력 위 줄 높이·할 일 도착·펼치기·확대). last의 구글 일정은 지난번 그린 때의 것이라
  // 그 사이 새 일정이 왔으면 옛 값이다. 그래서 그날 창 다시 채우기(refresh)는 자료 주인(team.js renderCalendar)이 새 값으로 부른 그리기에서만 한다(이슈 4197).
  function render(options,again=false){const m=window.KPTUCalendarTasks?.menuFollower;return keepMenus(m?[m]:[],{attrs:['data-calendar-task-menu','data-calendar-task'],zones:['#calendarGrid, #calendarDayList']},()=>renderNow(options,again))}
  const redraw=()=>render(last,true);
  function renderNow(options,again=false){
    last=options;
    const grid=document.querySelector('#calendarGrid');if(!grid||(window.KPTUCalendarView&&window.KPTUCalendarView.current()!=='month'))return false;
    bindTouchGuard();
    layoutSize={width:document.documentElement.clientWidth,height:document.documentElement.clientHeight};
    const year=Number(options.year),month=Number(options.month),range=visibleRange(year,month);
    const phone=mq760.matches;
    if(monthKey!==year+'-'+month||!phone){expanded=false;monthKey=year+'-'+month;resetZoom()}
    const events=allEvents(options);
    const weeks=segmentWeeks(events.filter(ev=>ev.source!=='task'),range);
    const pendingByDate=new Map();
    (options.taskFind?tasks.filter(options.taskFind):tasks).forEach(t=>{if(t.done||t.date<key(range.start)||t.date>=key(range.end))return;const group=pendingByDate.get(t.date)||[];group.push(t);pendingByDate.set(t.date,group)});
    // 할 일은 폰·PC·폴드 모두 같은 부품(cellTaskButton)으로 칸 안 제목 줄로(S48-6c 폰, S49-6 CAL-PC할일보이기 PC). 날짜 옆 ✓n 표시는 없앴다.
    weeks.forEach(week=>addCellTasks(week,pendingByDate));

    const keepScroll=zoomMode?{left:grid.scrollLeft,top:grid.scrollTop}:null;
    grid.replaceChildren();
    grid.dataset.monthView='1';
    paintZoom(grid);
    grid.style.setProperty('--cmv-week-count',String(range.weeks));

    const heads=document.createElement('div');heads.className='cmv-head-row';
    ['일','월','화','수','목','금','토'].forEach((name,i)=>{const h=document.createElement('div');h.className='cal-head'+(i===0?' sunday':i===6?' saturday':'');h.textContent=name;
      // S49-6 CAL-날칸누르기: 요일 줄을 눌러도 이번 주(오늘이 든 주) 그 요일의 날 창이 열린다(명진 답 전 기본).
      h.dataset.weekday=String(i);h.setAttribute('role','button');h.tabIndex=0;h.setAttribute('aria-label',`이번 주 ${name}요일 보기`);
      heads.appendChild(h)});
    grid.appendChild(heads);
    const layout=viewportLayout(grid,range.weeks,heads,Math.max(...weeks.map(w=>w.laneCount)));

    const weeksBox=document.createElement('div');weeksBox.className='cmv-weeks';
    let anyHidden=false;
    weeks.forEach(week=>{
      const showAll=phone&&(expanded||zoomMode);
      const lanes=mqPc.matches||showAll?week.laneCount:laneCap(week.laneCount,layout);
      const wrap=document.createElement('div');wrap.className='cmv-week';wrap.dataset.weekStart=key(week.start);wrap.dataset.laneCap=String(lanes);wrap.dataset.laneCount=String(week.laneCount);
      const dayGrid=document.createElement('div');dayGrid.className='cmv-week-days';
      for(let i=0;i<7;i++){
        const date=addSeoulDays(week.start,i);
        const dkey=key(date),pending=pendingByDate.get(dkey)||[],cell=document.createElement('div');
        cell.className='cal-cell'+(seoulParts(date).month===month?'':' other')+(dkey===key(new Date())?' today ds-today':'');
        cell.dataset.date=dkey;
        const day=document.createElement('span');day.className='cal-day'+(cell.classList.contains('ds-today')?' ds-today-num':'');day.textContent=String(seoulParts(date).day);
        // S49-6 CAL-날칸누르기: 폰·PC 모두 칸을 둘로 나눈다. 위쪽(날짜 숫자·맨 위 여백·일정/할 일 줄 사이 빈 곳, --cmv-used 줄까지)은 그 날 창 열기,
        // 그 아래 빈 곳은 일정 추가. 일정·할 일 줄을 누르면 그 줄(줄이 먼저 받는다).
        const create=document.createElement('button');create.type='button';create.className='cmv-date-create';create.setAttribute('aria-label',formatSeoulTime(date,{month:'long',day:'numeric',weekday:'long'})+' 일정 추가');
        const list=document.createElement('button');list.type='button';list.className='cmv-date-list';list.dataset.date=dkey;
        list.setAttribute('aria-label',`${seoulParts(date).month+1}월 ${seoulParts(date).day}일 목록 보기`+(pending.length?`, 할 일 ${pending.length}개`+(pending.some(t=>t.overdue)?', 기한 지남 포함':''):''));
        list.appendChild(day);
        list.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.KPTUCalendarDayOverflow?.open?.(date,dayEvents(events,date))});
        // 일정·할 일 줄 사이 빈 곳도 같은 길(보조 칸: 화면 읽기·Tab에서는 빼고, 날짜 숫자 버튼이 대표).
        const fill=document.createElement('button');fill.type='button';fill.className='cmv-date-fill';fill.tabIndex=-1;fill.setAttribute('aria-hidden','true');
        fill.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.KPTUCalendarDayOverflow?.open?.(date,dayEvents(events,date))});
        // S51-27 UI-PC우클릭 ③: PC에서 칸에 마우스를 올리면 칸 오른쪽 위 작은 [+](일정으로 꽉 찬 날도). 누르면 빈 곳 누름과 같은 일정 등록 창
        // (calendar-interactions-v2.js 칸 누름 길). 키보드·화면 읽기는 위 .cmv-date-create 단추가 대표라 여기서는 뺀다.
        const plus=document.createElement('button');plus.type='button';plus.className='cmv-date-plus';plus.tabIndex=-1;plus.setAttribute('aria-hidden','true');plus.title='이날 일정 등록';plus.textContent='+';
        cell.append(create,fill,list,plus);
        dayGrid.appendChild(cell);
      }
      const layer=document.createElement('div');layer.className='cmv-week-events';
      const hidden=Array(7).fill(0);
      const dayCaps=showAll?Array(7).fill(Infinity):mq760.matches?Array.from({length:7},(_,col)=>laneCap(Math.max(0,...week.segments.filter(seg=>seg.startCol<=col&&seg.endCol>=col).map(seg=>seg.lane+1)),layout)):Array(7).fill(lanes);
      week.segments.forEach(seg=>{
        if(!mq760.matches){
          if(seg.lane<lanes){const button=seg.ev.source==='task'?cellTaskButton(seg):eventButton(seg);if(seg.ev.source!=='task'&&mqPc.matches&&canDrag(seg.ev.calendarId,options.googleState))button.dataset.drag='day';layer.appendChild(button)}
          else for(let col=seg.startCol;col<=seg.endCol;col++)hidden[col]++;
          return;
        }
        if(zoomMode)return;
        // Keep weekly lanes; only clip pieces hidden by this date's unchanged slot limit.
        let run=null;
        const appendRun=()=>{if(run)layer.appendChild(run.ev.source==='task'?cellTaskButton(run):eventButton(run));run=null};
        for(let col=seg.startCol;col<=seg.endCol;col++){
          if(seg.lane>=dayCaps[col]){appendRun();hidden[col]++;continue}
          if(run){run.endCol=col;run.span++}
          else run={...seg,startCol:col,endCol:col,span:1,continuesLeft:seg.continuesLeft||col>seg.startCol};
          run.continuesRight=seg.continuesRight||col<seg.endCol;
        }
        appendRun();
      });
      if(phone&&zoomMode)appendZoomStacks(week,layer);
      // 칸 위쪽 '그 날 창 열기' 범위: 그 날짜에 보이는 줄 수(+n 줄 포함)까지.
      for(let col=0;col<7;col++){
        const cap=mq760.matches?dayCaps[col]:lanes;
        let used=0;
        week.segments.forEach(seg=>{if(seg.startCol<=col&&seg.endCol>=col&&seg.lane<cap)used=Math.max(used,seg.lane+1)});
        if(hidden[col])used=cap+1;
        dayGrid.children[col]?.style.setProperty('--cmv-used',String(used));
      }
      if(phone){
        // 한 화면: 주마다 같은 높이. 펼침: 그 주의 일정 줄이 모두 들어가는 높이(한 화면 높이보다 작아지지 않음).
        const full=layout.dateHeaderHeight+week.laneCount*layout.laneStep+4;
        // 두 손가락으로 키운 동안(zoomMode)은 한 화면 주 높이가 바탕이고, CSS가 배율(--cmv-zoom)만큼 키운다(제목이 줄을 바꾸면 그만큼 더).
        wrap.style.setProperty('--cmv-week-h',(expanded&&!zoomMode?Math.max(layout.rowHeight,full):layout.rowHeight)+'px');
      }
      hidden.forEach((count,col)=>{
        if(!count)return;
        anyHidden=true;
        const date=addSeoulDays(week.start,col);
        const more=document.createElement('button');more.type='button';more.className='kptu-day-more';more.dataset.date=key(date);more.textContent=`+${count}`;more.style.gridColumn=String(col+1);more.style.gridRow=String(dayCaps[col]+1);more.setAttribute('aria-label',`${seoulParts(date).month+1}월 ${seoulParts(date).day}일 일정 ${count}개 더 보기`);
        more.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();window.KPTUCalendarDayOverflow?.open?.(date,dayEvents(events,date))});
        layer.appendChild(more);
      });
      wrap.append(dayGrid,layer);weeksBox.appendChild(wrap);
    });
    grid.appendChild(weeksBox);
    if(keepScroll){grid.scrollLeft=keepScroll.left;grid.scrollTop=keepScroll.top}
    if(phone){
      // 펼칠 일정이 없는 달(+n 없음)은 펼치기 없이 그대로.
      expandable=expanded||anyHidden;
      if(!expandable)expanded=false;
    }else expandable=false;
    paintExpand(grid);
    watchTop(grid);
    if(phone&&animateFrom)playExpand(weeksBox,animateFrom);
    animateFrom=null;
    paintDrag(grid);
    window.__KPTU_MONTH_VIEW_RANGE__={start:new Date(range.start),end:new Date(range.end),weeks:range.weeks,days:range.days};
    // STAB-main간헐: 일정이 오기 전에 연 그날 창은 이 그리기의 같은 줄로 다시 채운다(calendar-day-overflow.js refresh).
    // 이슈 4197: 지난 값으로 다시 그린 때(again)는 하지 않는다 — 옛 값(일정 0개)으로 '일정 없음'을 확정해 새 일정이 와도 비어 있었다.
    if(!again)window.KPTUCalendarDayOverflow?.refresh?.(date=>dayEvents(events,date));
    return true;
  }
  // S46-23 펼침 표시: 펼칠 수 있거나 펼친 동안은 이 달력 위 손가락이 펼치기·접기 몫이므로 폰 앱 당겨서 새로고침(phone-pull-refresh.js
  // [data-no-pull])과 브라우저 당겨서 새로고침(html.cmv-no-overscroll)을 달력 위에서만 끈다. 달력 밖(위 줄)에서는 그대로 당겨서 새로고침.
  function paintExpand(grid){
    const on=mq760.matches&&(expandable||zoomMode);
    grid.classList.toggle('cmv-expanded',mq760.matches&&expanded);
    grid.dataset.cmvExpandable=on?'1':'0';
    grid.dataset.cmvExpanded=mq760.matches&&expanded?'1':'0';
    if(on)grid.setAttribute('data-no-pull','');else grid.removeAttribute('data-no-pull');
    document.documentElement.classList.toggle('cmv-no-overscroll',on);
    watchHidden(grid);
  }
  const reduceMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  // 뛰어가지 않게: 다시 그린 주 줄을 이전 높이에서 새 높이로 옮긴다(CSS transition, calendar-ui.css).
  function playExpand(weeksBox,from){
    const rows=[...weeksBox.querySelectorAll(':scope > .cmv-week')];
    if(reduceMotion()||rows.length!==from.length)return;
    const target=rows.map(r=>r.style.getPropertyValue('--cmv-week-h'));
    rows.forEach((r,i)=>{r.classList.add('cmv-week-moving');r.style.setProperty('--cmv-week-h',from[i]+'px')});
    void weeksBox.offsetHeight;
    requestAnimationFrame(()=>{
      rows.forEach((r,i)=>r.style.setProperty('--cmv-week-h',target[i]));
      setTimeout(()=>rows.forEach(r=>r.classList.remove('cmv-week-moving')),260);
    });
  }
  function setExpanded(next){
    next=!!next;
    if(!mq760.matches||next===expanded||(next&&!expandable)||!last)return false;
    const grid=document.querySelector('#calendarGrid');
    animateFrom=grid?[...grid.querySelectorAll('.cmv-weeks > .cmv-week')].map(r=>r.getBoundingClientRect().height):null;
    expanded=next;
    if(!next&&window.scrollY>0)window.scrollTo(0,0);
    redraw();
    return true;
  }
  // 달력 화면을 떠나면(칸이 사라짐) 펼침을 잊는다. 다음에 열 때는 한 화면 크기.
  let hideWatch=null;
  function watchHidden(grid){
    if(hideWatch||typeof IntersectionObserver!=='function')return;
    hideWatch=new IntersectionObserver(entries=>{
      for(const entry of entries){
        if(entry.boundingClientRect.width>0||entry.boundingClientRect.height>0)continue;
        expanded=false;expandable=false;resetZoom();grid.classList.remove('cmv-zoomed');grid.style.removeProperty('--cmv-zoom');
        document.documentElement.classList.remove('cmv-no-overscroll');
        grid.removeAttribute('data-no-pull');grid.classList.remove('cmv-expanded');
      }
    });
    hideWatch.observe(grid);
  }
  // S48-6 안정화: 달력 높이는 그릴 때 잰 달력 윗끝(gridTop)으로 정한다. 그 뒤 달력 위 칸(새로 고친 시각 줄 #calendarFreshness,
  // 구글 캘린더 접는 칸, 제목 줄)의 높이가 바뀌면 달력이 밀려 한 화면을 넘거나 모자랐다(창 크기는 그대로라 resize가 오지 않음).
  // 카드 안 달력 위 칸들의 크기를 지켜보다가 달력 윗끝이 실제로 움직였을 때만 다시 그린다(같은 자리면 그리지 않아 되풀이 없음).
  let topWatch=null,lastTop=null;
  const gridTop=grid=>grid.getBoundingClientRect().top+window.scrollY;
  function watchTop(grid){
    lastTop=gridTop(grid);
    const card=grid.closest('.calendar-card');
    if(!card||typeof ResizeObserver!=='function')return;
    if(!topWatch)topWatch=new ResizeObserver(()=>{
      const g=document.querySelector('#calendarGrid');
      if(!last||!g||g.dataset.monthView!=='1'||document.querySelector('#calendarView')?.classList.contains('hidden'))return;
      if(window.KPTUCalendarView&&window.KPTUCalendarView.current()!=='month')return;
      if(lastTop!==null&&Math.abs(gridTop(g)-lastTop)<1)return;
      forceRerender();
    });
    for(const el of card.children)if(el!==grid)topWatch.observe(el);
  }
  function paintDrag(grid){
    grid.querySelectorAll('.cmv-drop').forEach(el=>el.classList.remove('cmv-drop','cmv-drop-blocked'));
    grid.querySelectorAll('.cmv-drop-label').forEach(el=>el.remove());
    grid.querySelectorAll('.cmv-drag-source').forEach(el=>el.classList.remove('cmv-drag-source'));
    grid.classList.toggle('cmv-dragging',!!drag);
    if(!drag)return;
    if(drag.kind==='task')grid.querySelectorAll('[data-calendar-task]').forEach(el=>{if(el.dataset.calendarTask===drag.key.id)el.classList.add('cmv-drag-source')});
    else if(!drag.copy)grid.querySelectorAll('[data-google-event]').forEach(el=>{if(el.dataset.googleEvent===drag.key.id&&el.dataset.googleCalendar===drag.key.calendarId)el.classList.add('cmv-drag-source')});
    const first=key(drag.next.start),last=key(drag.next.allDay?addSeoulDays(drag.next.end,-1):new Date(Math.max(dateOnly(drag.next.start).getTime(),Date.parse(drag.next.end)-1)));
    const cells=[...grid.querySelectorAll('.cal-cell[data-date]')].filter(c=>dragDayDiff(first,c.dataset.date)>=0&&dragDayDiff(c.dataset.date,last)>=0);
    cells.forEach(c=>c.classList.add('cmv-drop',...(drag.blocked?['cmv-drop-blocked']:[])));
    if(cells[0]){const tag=document.createElement('span');tag.className='cmv-drop-label';tag.setAttribute('aria-hidden','true');tag.textContent=drag.label||'';cells[0].append(tag)}
  }
  function setDrag(next){drag=next;const grid=document.querySelector('#calendarGrid');if(grid)paintDrag(grid)}
  // S46-23 손가락 규칙(폰 월 보기, 달력 위에서만): 세로로 뚜렷이 민 손가락 하나(가로 밀기는 건드리지 않음)가 한 번만 바꾼다.
  // 한 화면 + 펼칠 일정 있음 → 위아래 어느 쪽으로 밀어도 펼침. 펼침 + 화면 맨 위에서 시작해 아래로 끌기 → 한 화면으로 돌아감.
  // 펼친 뒤 위로 밀기는 보통 화면 스크롤이다.
  const EXPAND_PX=28;
  function expandGesture(dx,dy){
    if(!touchStart||touchStart.done||!mq760.matches||!expandable||zoomMode)return;
    if(Math.abs(dy)<EXPAND_PX||Math.abs(dy)<Math.abs(dx)*1.5)return;
    if(!expanded){touchStart.done=true;touchStart.pending=true;return}
    if(dy>0&&touchStart.top&&window.scrollY<=0){touchStart.done=true;touchStart.pending=false}
  }
  // Only guard the release click here (no tab-swipe exists any more),
  // including events and overflow, without consuming touch events or restricting browser pan.
  function bindTouchGuard(){
    const grid=document.querySelector('#calendarGrid');if(!grid||grid.dataset.cmvTouchGuard==='1')return;
    grid.dataset.cmvTouchGuard='1';
    grid.addEventListener('touchstart',e=>{
      if(e.touches?.length===2)startPinch(grid,e.touches);
      else if(e.touches?.length>2)stopPinch();
      if(e.touches?.length!==1){touchStart=null;return}
      const t=e.touches[0];touchStart={x:t.clientX,y:t.clientY,moved:false,top:window.scrollY<=0,done:false};
    },{passive:true});
    grid.addEventListener('touchmove',e=>{
      if(e.touches?.length!==1){touchStart=null;return}
      if(!touchStart)return;
      const t=e.touches[0];
      const slop=tapSlop();
      if(Math.abs(t.clientX-touchStart.x)>slop||Math.abs(t.clientY-touchStart.y)>slop)touchStart.moved=true;
      expandGesture(t.clientX-touchStart.x,t.clientY-touchStart.y);
    },{passive:true});
    // 손가락을 뗀 다음 그린다(밀던 중 화면이 뛰지 않고, 뗀 뒤의 누름은 위 규칙대로 막힌 다음).
    const applyGesture=()=>{const next=touchStart?.pending;if(typeof next==='boolean')requestAnimationFrame(()=>setExpanded(next))};
    grid.addEventListener('touchend',applyGesture,{passive:true});
    grid.addEventListener('touchcancel',applyGesture,{passive:true});
    grid.addEventListener('touchend',e=>{
      if(e.touches?.length){touchStart=null;return}
      if(!touchStart||!e.changedTouches?.length)return;
      const t=e.changedTouches[0],dx=t.clientX-touchStart.x,dy=t.clientY-touchStart.y;
      const slop=tapSlop();
      if(touchStart.moved||Math.abs(dx)>slop||Math.abs(dy)>slop)suppressUntil=clickClock()+350;
      touchStart=null;
    },{passive:true});
    grid.addEventListener('touchcancel',()=>{
      if(touchStart?.moved)suppressUntil=clickClock()+350;
      touchStart=null;
    },{passive:true});
  }
  // ── S52-11 두 손가락 칸 키우기(폰 월 보기만) ──
  const touchGap=t=>Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY);
  function focalOf(grid,t){
    const r=grid.getBoundingClientRect();
    return {x:(t[0].clientX+t[1].clientX)/2-r.left-grid.clientLeft,y:(t[0].clientY+t[1].clientY)/2-r.top-grid.clientTop};
  }
  function resetZoom(){cancelAnimationFrame(zoomBack);zoomBack=0;zoom=1;zoomMode=false;stopPinch()}
  // 배율은 CSS 변수 하나(--cmv-zoom)와 표시 하나(cmv-zoomed)로만 칸에 준다. 다시 그리지 않고 칸·글자 크기가 따라온다.
  function paintZoom(grid){
    const on=mq760.matches&&zoomMode;
    grid.classList.toggle('cmv-zoomed',on);
    if(on)grid.style.setProperty('--cmv-zoom',String(Math.round(zoom*1000)/1000));else grid.style.removeProperty('--cmv-zoom');
    grid.dataset.cmvZoom=on?String(Math.round(zoom*100)/100):'1';
  }
  function setZoom(grid,next,focal){
    const before={w:grid.scrollWidth,h:grid.scrollHeight,l:grid.scrollLeft,t:grid.scrollTop};
    zoom=next;
    // 처음 커질 때 한 번만 다시 그린다(칸에 다 들어가지 않던 줄·'+n'까지 모두 그린 커진 모양). 그 뒤는 배율만 바꾼다.
    if(!zoomMode){zoomMode=true;redraw()}else paintZoom(grid);
    if(!focal)return;
    grid.scrollLeft=focalScroll(before.l,focal.x,before.w,grid.scrollWidth,grid.clientWidth);
    grid.scrollTop=focalScroll(before.t,focal.y,before.h,grid.scrollHeight,grid.clientHeight);
  }
  // 두 손가락: 달력 칸 위에서는 화면 확대 대신 칸 크기(CSS touch-action:pan-x pan-y와 함께). 한 손가락 밀기는 막지 않는다.
  // 손짓 듣기는 손가락이 닿은 요소 자신에 붙인다: 처음 커질 때 달력을 한 번 다시 그리면 그 요소가 달력에서 빠지는데,
  // 터치는 끝까지 처음 닿은 요소로 오므로(문서로 올라오지 않음) 달력에 붙여 두면 손짓이 끊긴다. 손을 떼면 떼어 낸다.
  function startPinch(grid,t){
    stopPinch();
    if(!mq760.matches||!last||grid.dataset.monthView!=='1')return;
    cancelAnimationFrame(zoomBack);zoomBack=0;
    const d=touchGap(t);
    if(!(d>0))return;
    const move=e=>{
      if(!pinch||e.touches?.length!==2)return;
      if(e.cancelable)e.preventDefault();
      movePinch(grid,e.touches);
    };
    const end=e=>{if(pinch&&(e.touches?.length||0)<2)finishPinch(grid)};
    const targets=[...new Set([...t].map(x=>x.target).filter(x=>x?.addEventListener))];
    targets.forEach(el=>{el.addEventListener('touchmove',move,{passive:false});el.addEventListener('touchend',end,{passive:true});el.addEventListener('touchcancel',end,{passive:true})});
    pinch={gap:d,start:zoom,moved:false,off:()=>targets.forEach(el=>{el.removeEventListener('touchmove',move);el.removeEventListener('touchend',end);el.removeEventListener('touchcancel',end)})};
  }
  function stopPinch(){const p=pinch;pinch=null;p?.off?.();return p}
  function movePinch(grid,t){
    const next=pinchZoom(pinch.start,pinch.gap,touchGap(t));
    if(next===null)return;
    pinch.moved=true;
    if(next===zoom&&zoomMode)return;
    if(!zoomMode&&next<=1)return;
    setZoom(grid,next,focalOf(grid,t));
  }
  function finishPinch(grid){
    const p=stopPinch();
    if(!p)return;
    // 손을 뗄 때 오는 누르기는 칸 누르기(새 일정)가 아니다.
    suppressUntil=clickClock()+400;
    if(!zoomMode)return;
    const target=releaseZoom(p.start,zoom);
    if(target>1){zoom=target;paintZoom(grid);return}
    zoomOut(grid);
  }
  // 처음 한 화면 크기로 0.2초에 줄인 뒤 보통 모양으로 다시 그린다(움직임 줄이기 설정이면 바로).
  function zoomOut(grid){
    const done=()=>{zoomBack=0;zoom=1;zoomMode=false;grid.scrollLeft=0;grid.scrollTop=0;if(last)redraw()};
    const from=zoom;
    if(reduceMotion()||from<=1){done();return}
    const t0=performance.now();
    const step=now=>{
      const k=Math.min(1,(now-t0)/ZOOM_BACK_MS),ease=1-(1-k)*(1-k);
      zoom=from+(1-from)*ease;paintZoom(grid);
      if(k<1)zoomBack=requestAnimationFrame(step);else done();
    };
    zoomBack=requestAnimationFrame(step);
  }
  // Compatibility with team.js: month navigation is disabled; buttons own month changes.
  function setNavigate(){bindTouchGuard()}
  function suppressClick(){return clickClock()<suppressUntil}
  // S49-6 요일 줄([일]~[토])을 누르면 이번 주(오늘이 든 주) 그 요일의 날 창. 키보드는 Enter·Space.
  function openWeekdayDay(h){
    const i=Number(h.dataset.weekday);if(!Number.isInteger(i)||!last)return;
    const date=addSeoulDays(dayStart(new Date()),i-seoulParts(new Date()).weekday);
    window.KPTUCalendarDayOverflow?.open?.(date,dayEvents(allEvents(last),date));
  }
  document.addEventListener('click',e=>{const h=e.target.closest?.('#calendarGrid .cmv-head-row .cal-head[data-weekday]');if(!h||suppressClick())return;e.preventDefault();openWeekdayDay(h)});
  document.addEventListener('keydown',e=>{if(e.key!=='Enter'&&e.key!==' ')return;const h=e.target.closest?.('#calendarGrid .cmv-head-row .cal-head[data-weekday]');if(!h)return;e.preventDefault();openWeekdayDay(h)});
  document.addEventListener('click',e=>{if(suppressClick()&&e.target.closest?.('#calendarGrid')){e.preventDefault();e.stopImmediatePropagation()}},true);
  const rerender=()=>{if(last)redraw();bindTouchGuard()};
  // Unchanged tasks (e.g. a fresh copy equal to this device's copy) do not redraw. While the calendar is hidden the list is only
  // kept; team.js redraws the calendar when it is shown again.
  function setTasks(list){
    const next=(Array.isArray(list)?list:[]).filter(t=>t&&t.id&&/^\d{4}-\d{2}-\d{2}$/.test(String(t.date||'')));
    const sig=JSON.stringify(next.map(t=>[t.id,t.title||'',t.list||'',t.date,!!t.done,!!t.overdue]));
    if(sig===tasksSig)return false;
    tasks=next;tasksSig=sig;manyLists=new Set(next.map(t=>t.list||'')).size>1;
    if(last&&!document.querySelector('#calendarView')?.classList.contains('hidden'))redraw();
    return true;
  }
  const scheduleRerender=()=>{
    if(!last||document.querySelector('#calendarView')?.classList.contains('hidden'))return;
    const next={width:document.documentElement.clientWidth,height:document.documentElement.clientHeight};
    if(next.width===layoutSize.width&&next.height===layoutSize.height)return;
    layoutSize=next;
    cancelAnimationFrame(resizeFrame);
    resizeFrame=requestAnimationFrame(rerender);
  };
  window.addEventListener('resize',scheduleRerender,{passive:true});
  const forceRerender=()=>{if(last&&!document.querySelector('#calendarView')?.classList.contains('hidden')){cancelAnimationFrame(resizeFrame);resizeFrame=requestAnimationFrame(rerender)}};
  if(mq760.addEventListener)mq760.addEventListener('change',forceRerender);else mq760.addListener?.(forceRerender);
  document.addEventListener('kptu:google-panel-toggle',forceRerender); // CAL-머리한줄: 구글 캘린더 칸 열고 닫기(calendar-google-panel.js)

  window.KPTUCalendarMonthView={render,googleColor,normalizeGoogle,segmentWeeks,eventButton,visibleRange,setNavigate,suppressClick,setTasks,taskButton,dayEvents:date=>last?dayEvents(allEvents(last),date):[],setDrag,setExpanded,isExpanded:()=>expanded,zoom:()=>zoomMode?zoom:1};
  if(window.__KPTU_CALENDAR_MOVE_MONTH__)setNavigate(window.__KPTU_CALENDAR_MOVE_MONTH__);
  window.__KPTU_CALENDAR_MONTH_VIEW_READY__=Promise.resolve(true);
})();
