import {waitHtml, emptyHtml} from './wait-state.js';
import {seoulDateKey,seoulClock,formatSeoulTime} from './meeting-time.js';
import {planMarkOf,planMarkEl,planMarkSuffix} from './report-plan-mark.js';
(()=>{
  if(window.__KPTU_CALENDAR_DAY_OVERFLOW__)return;
  window.__KPTU_CALENDAR_DAY_OVERFLOW__=true;
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');

  function ensureModal(){
    if(document.querySelector('#calendarDayModal'))return;
    document.body.insertAdjacentHTML('beforeend','<div id="calendarDayModal" class="modal hidden" aria-hidden="true" role="dialog" aria-modal="true" aria-labelledby="calendarDayTitle"><div class="modal-card small-card kptu-day-card"><div class="modal-head"><div><h2 id="calendarDayTitle">일정</h2></div><button class="icon-btn" data-close="calendarDayModal" type="button" aria-label="닫기">×</button></div><div id="calendarDayList" class="kptu-day-list"></div></div></div>');
  }
  const taskDate=ev=>ev.date||(ev.start?seoulDateKey(ev.start):'');
  function eventRow(ev){
    // Google tasks (CAL-할일) keep the month view's task chip; calendar-tasks.js opens the task editor for them.
    // LOOK-다섯가지 ①: 다른 화면의 할 일과 같은 한 줄 부품(ds-task-*, 모양은 ui-standard.css .ds-task). 지난 기한은 기한 글자('지남 10.3')가 말한다.
    if(ev.source==='task'){const t=window.KPTUCalendarMonthView?.taskButton?.(ev,'cmv-day-event');if(t){const main=document.createElement('span'),title=t.querySelector('.cmv-event-title');main.className='gt-day-main ds-task-main';title.classList.add('ds-task-title');main.append(title);t.classList.add('ds-task-press');t.querySelector('.cmv-task-mark').classList.add('ds-task-check');main.insertAdjacentHTML('beforeend',window.KPTUGoogleTasks?.taskMeta?.({due:taskDate(ev),status:ev.done?'completed':''})||'');t.append(main);return t}}
    const b=document.createElement('button');b.type='button';b.className='cal-event cmv-day-event '+(ev.source==='google'?'google cp-event':'cm-app');
    if(ev.source==='google'){b.dataset.googleEvent=ev.id;b.dataset.googleCalendar=ev.calendarId||'primary'}else b.dataset.appEvent=ev.id;
    b.style.background=ev.color||'#7656a8';b.style.color=ev.text||'#fff';
    if(ev.source==='google'){b.style.setProperty('--cmv-google-source',ev.color);b.style.setProperty('--cmv-google-ink',ev.text)}
    const time=ev.allDay?'종일':seoulClock(ev.start);
    b.innerHTML=`<span class="cmv-day-time">${esc(time)}</span><span class="cmv-day-title">${esc(ev.title)}</span>`;
    const plan=ev.source==='google'?planMarkOf(ev.raw||ev):null;if(plan)b.querySelector('.cmv-day-title').prepend(planMarkEl(plan));
    b.setAttribute('aria-label',time+' '+ev.title+planMarkSuffix(plan));return b;
  }
  // UI-할일조작통일 → TASK-바로처리통일: each task row sits beside a ⋯ button, the shared task line's menu (task-inline.js, opened by
  // calendar-tasks.js). On a PC it shows on the hovered / focused row only (ui-standard.css [data-task-inline-row]).
  function taskLine(ev,row){
    const wrap=document.createElement('div');wrap.className='gt-day-row ds-task';wrap.dataset.calendarTaskLine=ev.id;wrap.dataset.taskInlineRow='';
    const menu=document.createElement('button');menu.type='button';menu.className='gt-day-menu task-inline-more ds-task-more';menu.dataset.calendarTaskMenu=ev.id;
    menu.innerHTML='<span class="more-dots" aria-hidden="true">⋯</span>';menu.setAttribute('aria-label',(ev.title||'제목 없음')+' 메뉴');menu.setAttribute('aria-haspopup','true');menu.setAttribute('aria-expanded','false');menu.setAttribute('aria-controls','calendarTaskMenu');
    wrap.append(row,menu);return wrap;
  }
  let openSeq=0;
  // BIZ-달력그날창: 이 그날 창(머리 제목·✕·줄 자리, 바깥 누르기·✕·Esc로 닫고 닫으면 연 곳으로 초점)을 사업 보고 달력의 '+n'도 쓴다.
  // 여닫기(reveal)만 공용으로 빼고, open()은 지금처럼 일정 달력의 내용(일정·할 일·일기·오늘 한 일)을 채운다 — 일정 달력 쪽 동작은 그대로다.
  // show({title,note,fill(list),anchor,trigger,initialFocus,kind}) = 다른 화면이 같은 창에 자기 줄을 넣어 여는 길.
  // anchor(요소 또는 요소를 돌려주는 함수)를 주면 PC 폭에서 창을 그 요소 자리에 작게 띄우고 뒤 화면을 어둡게 가리지 않는다(.kptu-day-at, 모양은
  // 부르는 화면의 CSS). 화면 밖으로 나가지 않게 자리를 당기고, 창 크기가 바뀌면 다시 맞춘다. anchor가 없으면 가운데 창(일정 달력은 늘 이쪽).
  const wide=window.matchMedia('(min-width:761px)');
  let anchorOf=null;
  function place(){
    const modal=document.querySelector('#calendarDayModal'),card=modal?.querySelector('.kptu-day-card');if(!card)return;
    const el=wide.matches?(typeof anchorOf==='function'?anchorOf():anchorOf):null,at=!!el?.isConnected;
    modal.classList.toggle('kptu-day-at',at);
    if(!at){card.style.removeProperty('left');card.style.removeProperty('top');return}
    const r=el.getBoundingClientRect(),gap=8;
    card.style.left=Math.round(Math.max(gap,Math.min(r.left,window.innerWidth-card.offsetWidth-gap)))+'px';
    card.style.top=Math.round(Math.max(gap,Math.min(r.top,window.innerHeight-card.offsetHeight-gap)))+'px';
  }
  window.addEventListener('resize',()=>{if(anchorOf&&!document.querySelector('#calendarDayModal')?.classList.contains('hidden'))place()});
  function reveal({anchor=null,trigger=document.activeElement,initialFocus='#calendarDayList .cal-event',kind=''}={}){
    const modal=document.querySelector('#calendarDayModal');
    anchorOf=anchor;if(kind)modal.dataset.dayKind=kind;else delete modal.dataset.dayKind;
    modal.classList.remove('hidden');modal.setAttribute('aria-hidden','false');place();
    window.KPTUA11y?.dialog.activate?.(modal,{trigger,initialFocus,onRequestClose:()=>modal.querySelector('[data-close="calendarDayModal"]')?.click()}); // UI-Esc로창닫기: Esc = ✕ (닫기·포커스 되돌리기 같은 길)
  }
  function show({title='',note='',fill,...where}={}){
    ++openSeq; // 앞서 연 일정 달력 그날 창의 늦은 채우기(일기·오늘 한 일)가 이 줄들에 끼어들지 않게 한다.
    ensureModal();
    const list=document.querySelector('#calendarDayList'),head=document.querySelector('#calendarDayTitle');
    head.textContent=title;
    if(note){const small=document.createElement('small');small.className='kptu-day-note';small.textContent=note;head.append(' ',small)}
    list.replaceChildren();fill?.(list);
    reveal(where);
  }
  function open(date,events=[]){
    const seq=++openSeq,owner=window.KPTURuntime?.session?.read?.()?.user?.id;
    ensureModal();
    const list=document.querySelector('#calendarDayList'),title=document.querySelector('#calendarDayTitle');
    title.textContent=formatSeoulTime(date,{month:'long',day:'numeric',weekday:'long'});
    list.replaceChildren();
    // STAB136: 받은 줄(events)은 누른 화면이 지난번에 그린 값이다. 새 자료를 받고 다시 그리기를 기다리는 중이면(다음 프레임) 그 줄은 옛 값일 수 있어
    // '안다'로 확정하지 않고 대답 전에 연 창처럼 둔다 — 곧 오는 그 그리기가 한 번 다시 채운다(refresh). 전에는 0줄을 '일정 없음'으로 확정해 비어 있었다.
    const known=knownDay(date)&&!window.__KPTU_RENDER_CALENDAR__?.pending?.();
    list.append(...dayRows(events,known));
    // STAB-main간헐: 구글 일정이 그날을 아직 대답하지 않았을 때 연 창은 자료가 온 뒤 첫 그리기에서 한 번 다시 채운다(refresh).
    // 대답을 받은 뒤 연 창은 지금처럼 그대로 둔다(창 안 할 일 완료·되돌리기·고치기는 calendar-tasks.js가 줄을 직접 고친다).
    waiting=known?null:{seq,date,owner};current={seq,date,owner};
    // JOURNAL-일기: that day's diary first photo, small, on top of the list (opens [일기] on that day).
    // SEC-기능PIN잠금 ②: 일기를 잠갔고 아직 안 풀었으면(잠금 설정을 모르면 그것도) 그날 사진을 읽지도 그리지도 않는다.
    const diaryLock=window.KPTUFeatureLock;
    if(!diaryLock||diaryLock.settings()&&!diaryLock.hides('diary'))Promise.all([import('./diary-day-preview.js'),window.KPTUViewLoader?.prepare?.('diary')]).then(([diary])=>diary.diaryDayPreview(seoulDateKey(date))).then(preview=>{
      if(!preview||seq!==openSeq||owner!==window.KPTURuntime?.session?.read?.()?.user?.id)return;
      const section=document.createElement('section');section.id='calendarDayDiary';section.append(preview);list.prepend(section);
    }).catch(()=>{});
    // DAY-합치기(요청 4273): 그날 '오늘 한 일'은 위 일기 미리보기 글 그대로다(따로 읽어 붙이던 칸은 없앴다).
    reveal();
  }
  function apply(){return true}
  // 그날 일정을 구글이 대답했는지(CAL-저장본먼저: 기기 저장본도 대답으로 친다). 모르면 대답 전으로 본다.
  function knownDay(date){
    const s=new Date(seoulDateKey(date)+'T00:00:00+09:00');
    return window.KPTUCalendarPersistence?.knows?.(s,new Date(s.getTime()+86400000))??false;
  }
  // 일정·할 일 줄(또는 '일정 없음'·불러오는 중 한 줄). 다시 채울 때 이 줄들만 바꾸도록 표시(data-day-items)를 단다.
  function dayRows(events,known){
    const out=[],schedules=events.filter(e=>e.source!=='task'),tasks=events.filter(e=>e.source==='task');
    if(schedules.length){const section=document.createElement('section');section.id='calendarDayEvents';schedules.forEach(e=>section.append(eventRow(e)));out.push(section)}
    if(tasks.length){const section=document.createElement('section');section.id='calendarDayTasks';const heading=document.createElement('h3');heading.textContent='할 일';section.append(heading);tasks.forEach(e=>section.append(taskLine(e,eventRow(e))));out.push(section)}
    if(!events.length){const box=document.createElement('template');box.innerHTML=known?emptyHtml('일정 없음'):waitHtml({rows:2});out.push(...box.content.children)}
    out.forEach(node=>{node.dataset.dayItems=''});
    return out;
  }
  // 달력이 다시 그릴 때마다 부른다(itemsFor(date) = 그 화면이 그날 창에 넘기는 줄). 대답 전에 연 창만, 그날을 알게 된 첫 번에 한 번 다시 채운다.
  // 일기·오늘 한 일 줄(늦게 붙는 칸)은 그대로 두고 그 사이 자리에 넣는다. 초점이 바뀐 줄 안에 있었으면 새 첫 줄로 옮긴다.
  function refresh(itemsFor){
    const marked=stale;stale=null;
    if(marked&&stillOpen(marked))refill(marked,itemsFor,knownDay(marked.date));
    const at=waiting;
    if(!at||!stillOpen(at)){waiting=null;return false}
    if(!knownDay(at.date))return false;
    waiting=null;
    refill(at,itemsFor,true);
    return true;
  }
  // 지금 열린 일정 달력 그날 창(show()로 연 다른 화면 창이 아님)이 같은 사람의 그 창인지.
  function stillOpen(at){
    const modal=document.querySelector('#calendarDayModal');
    return !!modal&&at.seq===openSeq&&!modal.classList.contains('hidden')&&at.owner===window.KPTURuntime?.session?.read?.()?.user?.id;
  }
  // 일정·할 일 줄만 새 줄로 바꾼다(일기 미리보기 칸은 그대로). 초점이 바뀐 줄 안에 있었으면 새 첫 줄로 옮긴다.
  function refill(at,itemsFor,known){
    const list=document.querySelector('#calendarDayList');if(!list)return;
    const old=[...list.querySelectorAll(':scope > [data-day-items]')],hadFocus=old.some(n=>n.contains(document.activeElement));
    const rows=dayRows(itemsFor(at.date)||[],known);
    old.forEach(n=>n.remove());
    list.append(...rows);
    if(hadFocus)list.querySelector('.cal-event, button')?.focus({preventScroll:true});
  }
  // FIXB(VF121e): 열린 그날 창 안에서 일정을 바꾼 쪽(메뉴 [삭제] 등)이 바뀐 값을 달력 자료에 넣은 직후 부른다 — 다음 달력 그리기(refresh)가
  // 그 그리기의 그날 줄로 창 목록을 한 번 다시 채운다. 그날 창 줄을 그리는 곳은 여기 하나(dayRows)이고, 줄 내용은 늘 달력 그리기가 넘긴 값이다.
  function renew(){
    if(!current||!stillOpen(current))return false;
    stale=current;return true;
  }
  let waiting=null,current=null,stale=null;

  ensureModal();
  window.KPTUCalendarDayOverflow={apply,open,refresh,renew};
  window.KPTUCalendarDayOverflow.show=show; // BIZ-달력그날창: 다른 화면(사업 보고 달력 '+n')이 같은 창을 여는 길. 일정 달력이 쓰는 {apply,open}은 그대로다.
  document.addEventListener('click',event=>{
    const preview=event.target.closest?.('#calendarDayList [data-diary-preview]');
    if(preview){
      const modal=document.querySelector('#calendarDayModal'),day=preview.dataset.diaryPreview;
      import('./source-open.js').then(source=>{
        const show=()=>source.openDiaryDay(day);
        if(window.KPTUMobileModalHistory)window.KPTUMobileModalHistory.closeThen(modal,show);
        else{modal?.classList.add('hidden');modal?.setAttribute('aria-hidden','true');window.KPTUA11y?.dialog.deactivate?.(modal,{restoreFocus:false});show()}
      }).catch(()=>{});
      return;
    }
    if(!event.target.closest?.('#calendarDayList .cal-event'))return;
    // The task handler closes this list and waits for its history traversal before opening the editor.
    if(event.target.closest('[data-calendar-task]'))return;
    const modal=document.querySelector('#calendarDayModal');modal?.classList.add('hidden');modal?.setAttribute('aria-hidden','true');
  });
  window.__KPTU_CALENDAR_DAY_OVERFLOW_READY__=Promise.resolve(true);
})();