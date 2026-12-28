import {emptyHtml, waitInlineHtml} from './wait-state.js';
// Shared native selection sheet, originally the home quick-input sheet (PR 428).
import {WIDE_QUERY,placeAnchored,bottomInset,clearAnchored,followAnchor,dragByTitle} from './anchored-popup.js';
import {word} from './brand/brand.mjs';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('choice-sheet');
// UI-고르기창개선 B: one project per line. A child is indented by its depth (no "↳"); on a PC list (anchored) it is also lighter and
// every row has a small check box, green when chosen. Phones keep the plain rows. extra: more attributes for the button.
// PRJ-3단: a third-level row given x.path (its parents, "1단 › 2단") shows that path in small gray text only while the search box
// filters the list, when the indentation no longer tells where it sits (the text is added while searching and removed after, so the
// row's text stays its name otherwise). The search still matches the name only.
export function projectRow(x,selected,esc,{value=x.project.id,extra=''}={}){
  const name=x.project.name||word('이름 없는 사업영역'),path=x.depth>=2&&x.path?` data-sheet-path="${esc(x.path)}"`:'';
  return `<button type="button" class="home-choice-row home-choice-pick" style="--home-choice-depth:${x.depth}" data-depth="${x.depth}" data-sheet-value="${esc(value)}"${path} aria-pressed="${value===selected}" title="${esc(name)}" ${extra}><span class="home-choice-check" aria-hidden="true"></span><span class="home-choice-name">${esc(name)}</span></button>`;
}
export function projectRows(rows,selected,esc){
  return [{project:{id:'',name:word('사업영역 없음')},depth:0},...rows].map(x=>projectRow(x,selected,esc)).join('');
}
// UI-고르기창개선 A → UPD-여러곳고르기 ①: organizations by group (organization-order.js), the same look as the project list: the
// group name is a small heading and its organizations follow one per line (a row with a check box, drawn by row(o)). When no
// organization falls in a named group (only the "그 외" tail), the rows are one plain group with no heading.
export function orgRow(o,pressed,esc,{extra='',lead=''}={}){
  const name=o.name||word('이름 없는 조직');
  return `<button type="button" class="home-choice-row home-choice-pick" style="--home-choice-depth:0" data-depth="0" data-sheet-value="${esc(o.id)}" aria-pressed="${!!pressed}" title="${esc(name)}" ${extra}><span class="home-choice-check" aria-hidden="true"></span>${lead}<span class="home-choice-name">${esc(name)}</span></button>`;
}
export function orgGroupRows(groups,row){
  const order=window.KPTUOrganizationOrder,list=(groups||[]).filter(g=>g.length);
  const tail=order?.GROUP_NAMES?.at(-1),named=!!order&&!(list.length===1&&order.groupName(list[0][0])===tail);
  return list.map(g=>{
    const name=named?order.groupName(g[0]):'';
    return `<div class="home-choice-org-group${name?'':' home-choice-group-plain'}" data-sheet-section${name?` data-sheet-group="${name}"`:''}>${name?`<p class="home-choice-group-name">${name}</p>`:''}<div class="home-choice-org-items">${g.map(row).join('')}</div></div>`;
  }).join('');
}
const SPLIT_QUERY='(min-width:761px)';
const searchText=value=>String(value||'').toLowerCase().replace(/\s+/g,'');
// UI-PC팝업위치: on a wide screen (761px~, anchored-popup.js) every choice sheet opens as a small list right below the button that
// was pressed (above or beside it when there is no room), with no dimming; phones keep the bottom sheet. anchored(kind) is
// optional: return false to keep a bottom sheet on a wide screen too. open(kind, trigger, anchor) takes the box to open by when
// it is not the trigger (the trigger is where focus goes back); without a box that can be measured the sheet stays a bottom sheet.
// UPD-여러곳고르기 ②③: multi(kind) may return {pressed(value), label} for a sheet where many choices are kept: a press only
// toggles (onSelect, then the marks and the count are synced in place), the sheet stays open, and the footer shows the count
// (label) left and [취소] [저장] right. Only [저장] (onCommit) keeps the choice; [취소], ×, Esc, Back or a press outside drop it
// (the caller starts its pending choice again on the next open).
// UI-창잘림·끌어옮기기: width (px) is the PC list's width for a sheet that needs more room than the usual 360px (its CSS never
// widens it on its own, or the box would be drawn wider than placed and cut at the window's edge). On a wide screen the sheet
// can be dragged by its title row (anchored-popup.js dragByTitle); the spot is forgotten when it closes.
// S52-01 UI-사업영역조직고르기창: saveLabel names the multi footer's keep button (default 저장, e.g. 넣기). A render() view with
// searchAlways keeps the search box on a phone (bottom sheet) too and filters there. While the box holds text the sheet carries
// .home-choice-searching, so a list that folds its rows (area-org-picker.js) can show every match.
// more(kind, 찾는 글): 목록이 앞부분만 담았을 때 찾는 글을 서버에서 이어 찾는 창(link-line.js)이 준다. 더 찾을 것이 없으면 null, 있으면 render()가 볼 목록에 찾은 줄을 더하는
// 함수. 글을 멈춘 뒤 한 번 부르고, 그동안에는 '맞는 항목 없음' 대신 기다림을, 실패하면 그 사실을 한 줄로 보인다. 다시 그려도 치던 칸과 굴린 자리는 그대로다.
const MORE_WAIT_MS=300;
export function createChoiceSheet({id,titleId,historyKey,canOpen,choices,render,onSelect,onError,anchored,multi=()=>null,onCommit=()=>{},width=0,saveLabel='저장',more=null}){
  const sheet=document.createElement('dialog');sheet.className='home-choice-sheet';sheet.id=id;sheet.setAttribute('aria-labelledby',titleId);
  // render() may return search (the box's label): the box sits above the list, outside its scroll, and filters the choices by name
  // (PC list only; phones keep the sheet as it was).
  sheet.innerHTML=`<header class="anchored-drag-title"><h2 id="${titleId}"></h2><button type="button" class="icon-btn" data-sheet-close aria-label="선택판 닫기">×</button></header><div class="home-choice-search-box" data-sheet-search-box hidden><input type="search" class="home-choice-search" data-sheet-search autocomplete="off" spellcheck="false">${emptyHtml('맞는 항목 없음', {attrs: 'data-sheet-empty hidden'})}${more ? '<div data-sheet-more role="status" hidden></div>' : ''}</div><div data-sheet-content></div><footer class="home-choice-foot" data-sheet-foot hidden><span class="home-choice-count" data-sheet-count role="status"></span><button type="button" class="secondary home-choice-cancel" data-sheet-cancel>취소</button><button type="button" class="primary home-choice-save" data-sheet-save>${saveLabel}</button></footer>`;
  document.body.append(sheet);dragByTitle(sheet,'header');
  let active=null,closing=null,epoch=0,unfollow=null,moreState='',moreRun=0,moreTimer=0;
  const search=sheet.querySelector('[data-sheet-search]'),searchBox=sheet.querySelector('[data-sheet-search-box]'),empty=sheet.querySelector('[data-sheet-empty]');
  // Hides the choices whose name does not hold the typed text, then any group or section left without a choice. The box is shown
  // only on the PC list; on a phone (bottom sheet) nothing is filtered.
  function filter(){
    const content=sheet.querySelector('[data-sheet-content]'),q=searchBox.hidden||!(sheet.classList.contains('home-choice-anchored')||sheet.classList.contains('home-choice-search-all'))?'':searchText(search.value);let shown=0;sheet.classList.toggle('home-choice-searching',!!q);
    const visible=root=>!!root?.querySelector('[data-sheet-value]:not([hidden]),[data-sheet-item]:not([hidden])');
    content.querySelectorAll('[data-sheet-value],[data-sheet-item]').forEach(el=>{const hit=!q||searchText((el.querySelector('.home-choice-name')||el).textContent).includes(q);el.hidden=!hit;if(hit)shown++;});
    content.querySelectorAll('[data-sheet-path]').forEach(el=>{let tag=el.querySelector('.home-choice-path');if(!q){tag?.remove();return}if(!tag){tag=document.createElement('span');tag.className='home-choice-path';tag.textContent=el.dataset.sheetPath;el.append(tag)}});
    content.querySelectorAll('[data-sheet-hide-on-search]').forEach(el=>{el.hidden=!!q;});
    content.querySelectorAll('[data-sheet-section]').forEach(el=>{el.hidden=!!q&&!visible(el);});
    content.querySelectorAll('[data-sheet-label-of]').forEach(el=>{el.hidden=!!q&&!visible(content.querySelector(`[data-sheet-part="${el.dataset.sheetLabelOf}"]`));});
    empty.hidden=!q||shown>0||!!moreState;
    const note=sheet.querySelector('[data-sheet-more]');if(note){note.hidden=!q||!(moreState==='fail'||(moreState==='wait'&&!shown));if(note.dataset.state!==moreState){note.dataset.state=moreState;if(moreState==='fail')note.textContent='더 찾지 못했어요. 잠시 뒤 다시 찾아 주세요.';else note.innerHTML=moreState==='wait'?waitInlineHtml():''}}
  }
  // S61-8 UI-고르기창넣기안보임: 찾기로 줄이 늘고 줄면 자리·높이를 다시 맞춘다(place가 filter도 부른다). 아래 끝([넣기]·[취소] 줄)은 늘 화면 안.
  search.addEventListener('input',()=>{askMore();if(active)place();else filter();});
  function askMore(){
    clearTimeout(moreTimer);const run=++moreRun,q=search.value.trim(),start=more&&active&&!searchBox.hidden&&q?more(active.kind,q):null;moreState=start?'wait':'';if(!start)return;
    moreTimer=setTimeout(async()=>{let ok=true;try{await start();}catch{ok=false;}if(run!==moreRun||!active)return;moreState=ok?'':'fail';
      const content=sheet.querySelector('[data-sheet-content]'),top=content.scrollTop;content.innerHTML=render(active.kind).html;sync();place();content.scrollTop=top;},MORE_WAIT_MS);
  }
  // ↓ from the box goes to the first choice still shown.
  search.addEventListener('keydown',e=>{if(e.key!=='ArrowDown')return;const first=sheet.querySelector('[data-sheet-content] button[data-sheet-value]:not([hidden])');if(first){e.preventDefault();first.focus();}});
  // S54-05 UI-고르기창버튼아래 ②(11/08 사용자 결정): 버튼으로 연 고르기 창은 폰·폴드·PC 모두 누른 버튼 바로 아래 작은 창(아래 자리가 모자라면 위)이다.
  // 자리는 공용 placeAnchored·followAnchor가 정하고(library-move-picker.js와 같은 방식), 아래 바·자판 높이(bottomInset) 위에서 끝난다.
  // anchored(kind)가 false를 돌려주는 창(버튼 기준이 아닌 확인 창)과, 잴 수 있는 버튼이 없는 창만 아래 시트로 남는다.
  const wantAnchor=kind=>anchored?!!anchored(kind):true;
  function place(){
    if(!active)return;
    const anchor=active.anchor||active.trigger;
    // Chip lists (organizations, many per line) get a wider list than one-per-line rows so fewer lines need scrolling.
    const chips=!!sheet.querySelector('[data-sheet-content] .home-choice-chip');
    // UI-기록할곳창PC: a sheet whose render() asks for split, on a wide PC (761px~), is one wide list with its columns
    // (data-sheet-col) side by side, as tall as the window allows below the button; each column scrolls on its own.
    const split=!!active.split&&window.matchMedia(SPLIT_QUERY).matches;
    // UI-창잘림·끌어옮기기: the PC look (no rise animation, its padding, the split columns) is put on before placing, so the box
    // placeAnchored measures to keep the sheet inside the window is the one that stays on screen.
    if(!wantAnchor(active.kind)){unplace();filter();return;}
    sheet.classList.add('home-choice-anchored');sheet.classList.toggle('home-choice-split',split);moveSearch(split);filter();
    if(!placeAnchored(sheet,anchor,split?{maxWidth:880,maxHeight:760,minHeight:320}:{maxWidth:width||(chips?480:360),maxHeight:chips?560:480,bottomInset:bottomInset()})){unplace();filter();return;}
    unfollow||=followAnchor(sheet,anchor,{place,lost:()=>{if(active)void close();}});
  }
  // In a split sheet the search box sits in the header, right of the title (before ×, so Tab order follows what is seen).
  function moveSearch(split){const head=sheet.querySelector('header'),home=split?head:searchBox;if(search.parentElement===home)return;if(split)head.insertBefore(search,sheet.querySelector('[data-sheet-close]'));else searchBox.prepend(search);}
  function unplace(){unfollow?.();unfollow=null;sheet.classList.remove('home-choice-split');moveSearch(false);if(!sheet.classList.contains('home-choice-anchored'))return;sheet.classList.remove('home-choice-anchored');clearAnchored(sheet);}
  function paint(){
    if(!active)return;const view=render(active.kind);active.split=!!view.split;sheet.querySelector('h2').textContent=view.title;sheet.dataset.kind=active.kind;
    searchBox.hidden=!view.search;sheet.classList.toggle('home-choice-search-all',!!(view.search&&view.searchAlways));if(view.search){search.placeholder=view.search;search.setAttribute('aria-label',view.search);}else search.value='';
    const content=sheet.querySelector('[data-sheet-content]');content.innerHTML=view.html;sync();askMore();place();
    const focus=content.querySelector('[aria-pressed="true"]:not([hidden])')||content.querySelector('button:not([hidden])')||sheet.querySelector('[data-sheet-close]');focus.focus({preventScroll:true});focus.scrollIntoView({block:'nearest'});
  }
  // Marks every choice of a multi sheet (the 최근 chip and the list row of one place share its value) and its count.
  function sync(){
    const state=active&&multi(active.kind),foot=sheet.querySelector('[data-sheet-foot]');sheet.classList.toggle('home-choice-multi',!!state);foot.hidden=!state;if(!state)return;
    sheet.querySelectorAll('[data-sheet-content] button[data-sheet-value]').forEach(b=>b.setAttribute('aria-pressed',String(!!state.pressed(b.dataset.sheetValue))));
    sheet.querySelector('[data-sheet-count]').textContent=state.label;
  }
  function close(fromBack=false){
    epoch++;const previous=active;if(!previous)return closing||Promise.resolve();active=null;sheet.close();unplace();previous.trigger.setAttribute('aria-expanded','false');
    let release;const pending=new Promise(resolve=>release=resolve);closing=pending;
    const finish=()=>queueMicrotask(()=>{if(closing===pending)closing=null;if(canOpen()&&previous.trigger.isConnected&&!previous.trigger.hidden)previous.trigger.focus({preventScroll:true});release();});
    if(!fromBack&&history.state?.[historyKey]===previous.id){window.addEventListener('popstate',finish,{once:true});history.back();}else finish();return pending;
  }
  async function open(kind,trigger,anchor=null){
    if(!canOpen())return;if(active||closing)await close();const run=++epoch,owner=window.KPTURuntime.context.read()?.user?.id;
    document.activeElement?.blur();
    try{await choices();}catch(e){onError?.(e);return;}
    if(run!==epoch||owner!==window.KPTURuntime.context.read()?.user?.id||!canOpen())return;
    active={kind,trigger,anchor,id:kind+'-'+run};search.value='';history.pushState({...history.state,[historyKey]:active.id},'',location.href);trigger.setAttribute('aria-expanded','true');sheet.showModal();paint();
  }
  function dismiss(){if(active&&history.state?.[historyKey]===active.id){const state={...history.state};delete state[historyKey];history.replaceState(state,'',location.href);}void close(true);}
  sheet.querySelector('[data-sheet-close]').onclick=()=>void close();sheet.addEventListener('cancel',e=>{e.preventDefault();void close();});
  sheet.querySelector('[data-sheet-cancel]').onclick=()=>void close();
  sheet.querySelector('[data-sheet-save]').onclick=()=>{if(!active)return;onCommit(active.kind);void close();};
  // S52-01 UI-사업영역조직고르기창: a folding list (area-org-picker.js areaListHtml·orgListHtml) opens or closes a block by its chevron
  // (or a group's name) in any choice sheet; while searching every match shows (.home-choice-searching, area-org-picker.css).
  // S61-8: 묶음을 펼치거나 접어 목록이 길어지고 짧아지면 같은 공용 자리 맞춤(place)을 다시 부른다(창마다 따로 고치지 않음).
  sheet.addEventListener('click',e=>{const t=e.target.closest('[data-aop-toggle]');if(!t||!sheet.contains(t))return;e.stopPropagation();const node=t.closest('.aop-node'),open=!node.classList.contains('is-open');node.classList.toggle('is-open',open);t.setAttribute('aria-expanded',String(open));const lbl=t.getAttribute('aria-label');if(lbl)t.setAttribute('aria-label',lbl.replace(/(접기|펼치기)$/,open?'접기':'펼치기'));place();});
  sheet.addEventListener('click',e=>{const b=e.target.closest('[data-sheet-value]');if(b&&active){const kind=active.kind,many=!!multi(kind);onSelect(kind,b.dataset.sheetValue);if(many){if(active)sync();return;}void close();return;}if(e.target===sheet){const r=sheet.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)void close();}});
  sheet.addEventListener('keydown',e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();void close();return;}if(e.key!=='Tab')return;e.stopPropagation();const buttons=[...sheet.querySelectorAll('button,input')].filter(el=>el.getClientRects().length),i=buttons.indexOf(document.activeElement);if(e.shiftKey&&i===0){e.preventDefault();buttons.at(-1).focus();}else if(!e.shiftKey&&i===buttons.length-1){e.preventDefault();buttons[0].focus();}});
  // A wide↔phone switch while open moves the sheet between the two forms.
  window.matchMedia(WIDE_QUERY).addEventListener?.('change',place);window.matchMedia(SPLIT_QUERY).addEventListener?.('change',place);
  // 뒤로가기로 이 창의 기록 칸을 떠났을 때만 닫는다. 앞 겹(줄 메뉴 등)이 닫히며 부른 뒤로가기의 알림이 이 창을 연 뒤에 늦게 도착하면
  // 지금 기록 칸은 이 창의 칸이므로 닫지 않는다(공용 줄 메뉴 anchored-menu.js와 같은 규칙, STAB-흔들림 3654 — MU2-2 [보낼 곳…]에서 드러남).
  window.addEventListener('popstate',e=>{if(active&&e.state?.[historyKey]!==active.id&&history.state?.[historyKey]!==active.id)void close(true);});
  // closed(): settles once a close under way has given focus back (at once when none is).
  return {open,close,dismiss,render:paint,sync,closed:()=>closing||Promise.resolve()};
}
