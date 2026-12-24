// D-3e anchored menu: shared history, focus, outside-press close (menu-dismiss.js) and positioning.
import {placeMenuBox,bottomInset,notePressAnchor} from './anchored-popup.js';
// STD-메뉴바깥닫기(S70-78): 바깥 누름·Esc·스크롤·창 크기·화면 이동·한 번에 하나는 공용 지킴이(menu-dismiss.js)가 맡는다.
// 바깥 누름은 닫기만 한다(전의 '닫고 그 누름을 다시 보내기'는 없앴다 — 바깥 누름이 다른 동작을 일으키지 않게).
import {holdMenu,menusSettling} from './menu-dismiss.js';
// actDetached: 메뉴가 열린 동안 화면이 다시 그려져 누른 칸이 바뀌어도 고른 항목을 실행한다(부르는 쪽이 새 칸을 찾는다).
// open(trigger,{at:{x,y}}): 누른 자리(PC 우클릭·Shift+F10) 바로 옆에 둔다. 이때 trigger(날짜 칸·일정 줄)는 메뉴 주인일 뿐이라 그 안을 다시 눌러도 바깥 누름으로 닫힌다(S51-27).
// S51-31 UI-⋯작은메뉴: 폰·폴드·PC 모두 같은 작은 상자. 화면 아래를 덮는 판(옛 sheet)은 없앴다.
// row(trigger): 그 ⋯가 속한 줄. 주면 상자를 그 줄 바로 아래(모자라면 바로 위)에 두어 줄을 가리지 않는다. boxWidth: 상자 폭(기본 200px).
// 아래쪽 끝은 하단바(--kptu-mobile-tab-height + 시스템 바 자리)·전환 줄(--kptu-switch-dock)·자판 위라 상자가 아래 바에 가리지 않는다(공용 bottomInset, S61-8).
// STAB-갈래4흔들림: 지금 열린 메뉴들(모든 createAnchoredMenu 공통). 화면이 스스로 하는 일(예: PC News 목록이 오면 맨 위 글 열기)이
// 버튼 누르기를 흉내 내면 아래 '바깥 누름' 잡기가 사람이 방금 연 메뉴를 닫으므로, 그런 일은 열린 메뉴가 없을 때까지 미룬다.
const openMenus=new Set(),closings=new Set();let afterClose=[];
export const anyMenuOpen=()=>openMenus.size>0;
// STAB-파일나무메뉴(main 시험 깨짐 이슈 4247): 앞 메뉴 닫기·앞 겹의 늦은 뒤로가기를 기다렸다 여는 동안 그 칸을 그리는 쪽이 목록을 다시 그리면(늦게 온 목록·설정)
// 누른 ⋯가 문서에서 떨어진다. 전에는 그때 아무 말 없이 열지 않아 '눌렀는데 메뉴가 안 뜸'이 되었다. 이제 누른 칸과 같은 표시(data-* 이름=값 모두)의
// 새 칸이 화면에 하나 보이면 그 칸에 연다. 없거나(줄이 사라짐) 둘 이상이면(어느 것인지 모름) 전처럼 열지 않는다.
// STAB-메뉴닫힘(흔들림 묶음 B): 다시 그린 칸이 화면에 있는지. 꾹 누르기(폰)로 연 메뉴의 주인은 줄 안의 숨은 ⋯다 — 폰은 늘 숨고,
// 넓은 화면은 메뉴가 열린 동안만 펼침 표시(aria-expanded="true")로 보인다. 그래서 새로 그린 ⋯(아직 펼침 표시 없음)는 그려지지 않아,
// 늦게 온 자료로 목록을 다시 그리면 '새 칸이 안 보임'으로 보고 방금 연 메뉴를 닫았다(tg-room-pin 흔들림, 고정 답이 늦게 온 다시 그리기).
// ⋯ 자체가 그려지지 않았으면 그 ⋯가 든 줄(부모)이 그려졌는지로 본다. 줄까지 안 보이면(접힌 폴더·걸러진 줄) 전처럼 화면 밖.
export const onScreen=el=>!!el&&(el.getClientRects().length>0||!!el.parentElement?.getClientRects().length);
export function liveTrigger(trigger){
  if(!trigger||trigger.isConnected)return trigger||null;
  const sig=[...trigger.attributes].filter(a=>a.name.startsWith('data-'));
  if(!sig.length)return null;
  const sel=trigger.localName+sig.map(a=>`[${a.name}="${CSS.escape(a.value)}"]`).join('');
  const all=[...document.querySelectorAll(sel)].filter(onScreen);
  return all.length===1?all[0]:null;
}
export function whenMenusClosed(fn){if(!openMenus.size){fn();return}afterClose.push(fn)}
function menusClosed(){if(openMenus.size||!afterClose.length)return;const list=afterClose;afterClose=[];list.forEach(fn=>fn())}
export function createAnchoredMenu({id,className,label,historyKey,parent=document.body,key,render,onAction,onClose=()=>{},onOpen=()=>{},canOpen=()=>true,row=()=>null,boxWidth=200,actDetached=false}){
  let active=null,closing=null,drawn='';
  const panel=document.createElement('div');panel.id=id;panel.className=className;panel.hidden=true;panel.setAttribute('role','group');panel.setAttribute('aria-label',label);
  let popover=typeof panel.showPopover==='function'&&typeof panel.hidePopover==='function'&&'popover' in panel;
  // parent may be a function of the trigger (TASK-바로처리통일: a list inside an open dialog keeps its menu inside that dialog).
  const host=trigger=>typeof parent==='function'?parent(trigger)||document.body:parent;
  if(popover)panel.setAttribute('popover','manual');(typeof parent==='function'?document.body:parent).append(panel);
  // S69-13: 고른 항목이 확인창을 띄우면(예: [삭제]) 메뉴를 연 ⋯ 단추(우클릭이면 누른 점) 옆에 뜨도록 그 자리를 기억한다.
  panel.addEventListener('click',e=>{const button=e.target.closest('button'),previous=active;if(!button||!previous)return;notePressAnchor(previous.trigger,{at:previous.at});close(()=>{if(actDetached||previous.trigger.isConnected)onAction(button,previous)});});
function close(then,fromBack=false){
  const previous=active;if(!previous){if(then){if(closing)closing.then(then);else then()}return closing||Promise.resolve()}
  active=null;openMenus.delete(panel);previous.release?.();if(popover)panel.hidePopover();panel.hidden=true;previous.trigger.setAttribute('aria-expanded','false');
  let release;const pending=new Promise(resolve=>{release=resolve});closing=pending;closings.add(pending);pending.then(()=>closings.delete(pending));
  const finish=()=>queueMicrotask(()=>{if(closing===pending)closing=null;release();if(then)then();else if(previous.trigger.isConnected)previous.trigger.focus({preventScroll:true});onClose();menusClosed()});
  if(!fromBack&&history.state?.[historyKey]===previous.id){window.addEventListener('popstate',finish,{once:true});history.back()}else finish();return pending;
}
const dock=()=>bottomInset();
function position(){
  if(!active)return;
  // UI-창잘림·끌어옮기기: the left edge comes from the width the menu was really drawn at (its CSS may make it wider than boxWidth),
  // so a menu opened from a button at the window's right edge is never cut. Menus have no title row and are not dragged.
  const at=active.at,margin=12,gap=at?2:4,vw=document.documentElement.clientWidth||innerWidth,floor=innerHeight-dock()-8;
  // 폭을 먼저 정한 뒤 칸 자리를 잰다: 우클릭 자리에 붙인 칸(context-menu.js pinAt)은 메뉴의 그려진 폭으로 오른쪽 끝을 정하므로,
  // 폭을 정하기 전에 재면 처음 열 때만 원래 폭으로 재어 어긋났다가 다음 틀에서 제자리로 뛰었다(STAB-흔들림 3654).
  panel.style.width=Math.min(boxWidth,vw-margin*2)+'px';
  const t=at?{top:at.y,bottom:at.y,left:at.x,right:at.x}:active.trigger.getBoundingClientRect();
  let own=!at&&active.row?.isConnected?active.row.getBoundingClientRect():null;if(own&&own.height>160)own=null; // 줄이 아니라 큰 칸이면 ⋯ 자리 그대로
  const rect=own?{top:Math.min(t.top,own.top),bottom:Math.max(t.bottom,own.bottom),left:t.left,right:t.right}:t;
  // STD-C12: 위아래 자리·높이는 공용 placeMenuBox(anchored-popup.js)가 정한다 — 안쪽 스크롤 없이 한 번에 다 보이게.
  const width=panel.getBoundingClientRect().width;
  panel.style.left=Math.max(margin,Math.min(at?rect.left:rect.right-width,vw-width-margin))+'px';
  placeMenuBox(panel,rect,{margin,gap,floor});
}
function open(trigger,{at=null}={}){
  if(trigger.disabled||!canOpen(trigger))return;
  const point=at&&Number.isFinite(at.x)&&Number.isFinite(at.y)?{x:at.x,y:at.y}:null;
  // 기다린 뒤에는 다시 그려졌을 수 있는 칸을 liveTrigger로 다시 찾는다(누른 자리에 연 메뉴는 그 자리가 이미 바뀌었으니 새 칸이면 열지 않는다).
  const later=()=>{const t=liveTrigger(trigger);if(t&&(t===trigger||!point))open(t,{at:point})};
  if(closing){closing.then(later);return}
  // 다른 메뉴가 닫히며 부른 뒤로가기가 아직이면 그 뒤에 연다(새 메뉴 기록 칸이 앞 메뉴의 뒤로가기에 지워지지 않게).
  const settling=menusSettling();if(closings.size||settling){Promise.all([...closings,settling]).then(later);return}
  if(active){close(active.trigger===trigger&&!point?null:()=>open(trigger,{at:point}));return}
  const id=key(trigger),to=host(trigger);if(panel.parentElement!==to)to.append(panel);active={trigger,id,at:point,row:point?null:row(trigger)||null};openMenus.add(panel);
  const mine=active;mine.release=holdMenu(panel,{close:reason=>{if(active!==mine)return;return reason==='esc'?close():close(()=>{})},keep:t=>!mine.at&&!!t&&mine.trigger.contains(t)});
  panel.innerHTML=drawn=render(id);
  panel.hidden=false;if(popover){try{panel.showPopover()}catch{popover=false;panel.removeAttribute('popover')}}
  position();trigger.setAttribute('aria-expanded','true');history.pushState({...history.state,[historyKey]:id},'',location.href);onOpen(trigger,panel);panel.querySelector('button')?.focus({preventScroll:true});
}
  document.addEventListener('keydown',e=>{if(!active)return;if(e.key==='Tab'){const buttons=[...panel.querySelectorAll('button:not(:disabled)')],index=buttons.indexOf(document.activeElement);e.preventDefault();e.stopImmediatePropagation();buttons[(index+(e.shiftKey?-1:1)+buttons.length)%buttons.length]?.focus()}},true);
  // 뒤로가기로 이 메뉴의 기록 칸을 떠났을 때만 닫는다. 같은 뒤로가기 알림을 받는 도중에 막 열린 메뉴(앞 겹의 늦은 뒤로가기를 기다렸다 연 메뉴)는
  // 지금 기록 칸이 제 칸이므로 닫지 않는다(STAB-흔들림 3654).
  window.addEventListener('popstate',e=>{if(active&&e.state?.[historyKey]!==active.id&&history.state?.[historyKey]!==active.id)close(null,true)},true);
  window.addEventListener('resize',position);window.addEventListener('scroll',position,true);new ResizeObserver(position).observe(panel);
  // LIB-다시그리기메뉴닫힘: 메뉴 주인(그 목록을 그리는 쪽)이 목록을 다시 그린 직후 부른다. 누른 칸이 떨어졌으면 find(id,옛 칸)가
  // 돌려준 새 칸으로 메뉴를 그대로 옮겨 붙이고(자리·항목 실행이 새 칸을 따름), 새 칸이 없거나 화면에 안 보이면 닫는다.
  function follow(find){
    if(!active||active.trigger.isConnected)return;
    const next=find(active.id,active.trigger);
    if(!next||!next.isConnected||!onScreen(next)){close();return}
    moveMenuTrigger(active.trigger,next);active.trigger=next;if(!active.at)active.row=row(next)||null;position();
  }
  // 이슈 4795: 메뉴 글이 늦게 오는 값(연결 상태 등)에 달린 화면이 그 값을 받은 뒤 부른다. 열려 있으면 닫지 않고 그 자리에서 새 글로 바꾼다
  // (글이 같으면 손대지 않음 — 누르는 중인 단추가 바뀌지 않게). 초점은 같은 표시(data-*)의 단추로, 없으면 첫 단추로. 바꿨으면 true.
  function refresh(){
    if(!active)return false;const html=render(active.id);if(html===drawn)return false;
    const on=document.activeElement,had=panel.contains(on),key=had?[...on.attributes].find(a=>a.name.startsWith('data-')):null;
    panel.innerHTML=drawn=html;position();
    const same=key?[...panel.querySelectorAll(`button[${key.name}]`)].find(b=>b.getAttribute(key.name)===key.value&&!b.disabled):null;
    if(had||on===active.trigger||on===document.body)(same||panel.querySelector('button:not(:disabled)'))?.focus({preventScroll:true});
    return true;
  }
  // 메뉴를 품은 칸(창)을 주인이 통째로 떼었다 다시 붙였을 때 부른다(사업 보고 상세를 칸에 다시 앉힘): 브라우저가 떼는 순간 접어 둔
  // 메뉴를 같은 단추 옆에 다시 보인다. 단추가 없어졌거나 화면에 안 보이면 닫는다. 열려 있지 않으면 아무 일도 없다.
  function reshow(){
    if(!active)return;
    if(!active.trigger.isConnected||!onScreen(active.trigger)){close();return}
    const to=host(active.trigger);if(panel.parentElement!==to)to.append(panel);
    panel.hidden=false;if(popover){try{if(!panel.matches(':popover-open'))panel.showPopover()}catch{}}
    position();
  }
  // closing: 닫으며 부른 history.back()이 아직 오지 않았으면 그 약속(없으면 null). 메뉴 다음에 뒤로가기 겹을 닫는 쪽이 기다린다.
  return {open,close,follow,refresh,reshow,get active(){return active},get closing(){return closing}};
}
// 열린 메뉴의 주인을 다시 그려진 새 칸으로 옮긴다: 펼침 표시를 옮기고, PC 우클릭으로 연 메뉴(context-menu.js가 누른 자리에 고정)면 새 칸도 같은 자리에 고정한다.
export function moveMenuTrigger(old,next){
  if(Object.prototype.hasOwnProperty.call(old,'getBoundingClientRect')){const r=old.getBoundingClientRect();window.KPTUContextMenu?.pinAt?.(next,r.left,r.top)}
  next.setAttribute('aria-expanded','true');
}
// FILES-다시그리기메뉴자리: 그리기 주인이 열린 메뉴를 새 칸에 붙이는 공용 길(자료실 luRenderLibrary와 같은 순서).
// 그리기 전에 메뉴를 연 칸의 자리(표시 이름=값 + 그 칸이 든 구역)를 적고, 그린 뒤 같은 자리의 새 칸으로 follow 한다.
// menus: follow·active가 있는 메뉴들(createAnchoredMenu 결과, row-menu의 rowMenuFollower). attrs: 칸을 알아보는 표시 이름(앞의 것부터),
// zones: 같은 표시가 여러 구역(두 칸·나무와 목록)에 있을 때 옛 칸과 같은 구역의 것을 먼저 고르는 선택자. 새 칸이 없거나 안 보이면 follow가 닫는다.
const zoneKey=el=>el?[...el.attributes].filter(a=>a.name==='id'||a.name.startsWith('data-')).map(a=>a.name+'='+a.value).join(','):'';
export function menuSpot(trigger,{attrs,zones=[]}){
  if(!trigger?.isConnected)return null;const attr=attrs.find(a=>trigger.hasAttribute(a));if(!attr)return null;
  return {trigger,attr,value:trigger.getAttribute(attr),zones:zones.map(z=>zoneKey(trigger.closest(z)))};
}
export function findSpot(spot,{zones=[],root=document}={}){
  const all=[...root.querySelectorAll(`[${spot.attr}]`)].filter(x=>x.getAttribute(spot.attr)===spot.value&&onScreen(x));
  return all.find(x=>zones.every((z,i)=>zoneKey(x.closest(z))===spot.zones[i]))||all.find(x=>x.getClientRects().length)||all[0]||null;
}
export function keepMenus(menus,opts,paint){
  const spots=menus.map(m=>m?.active?menuSpot(m.active.trigger,opts):null);
  try{return paint()}finally{menus.forEach((m,i)=>{const s=spots[i];if(s&&m.active?.trigger===s.trigger)m.follow(()=>findSpot(s,opts))})}
}
