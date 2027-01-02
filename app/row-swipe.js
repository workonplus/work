// UI-목록밀기(2026-10-30 사용자 요청): 폰(≤760px) 목록 줄을 손가락으로 밀어 처리하는 공용 부품. 텔레그램 소식 줄 밀기와 같은 손동작
// (셈은 row-swipe-model.mjs, 텔레그램도 같은 기준을 쓴다).
// UI-줄밀기 Raindrop식(S68-26, 사용자 11/22 21:31): 왼쪽으로 밀면 오른쪽 끝에 단추 여러 칸(최대 3, 왼쪽부터 덜 위험한 것 → 맨 오른쪽 삭제),
// 오른쪽으로 밀면 [선택] 칸이 열리고, 그 칸을 눌러야 '여러 개 고르기'가 시작된다(READ-밀기선택분리 2026-12-05 — 아래 '여러 개 고르기' 설명 — 막대 [전체 선택][삭제], ✕·개수 글자 없음, S70-64b).
// 왼쪽으로 밀면 칸만 보이고 멈춘다. 끝까지 밀어도 바로 실행하지 않는다 — 일은 펼쳐진 칸을 누를 때만(S70-60 UI-스와이프메뉴만, 사용자 11/26).
// - 손가락(터치)만, 폰 폭만. PC·중간 폭은 지금처럼 ⋯·우클릭·마우스 올림 단추다. 세로 스크롤과 헷갈리지 않게 가로로 충분히 민 뒤에만 시작한다.
// - 목록 줄 위에서는 줄 밀기가 먼저다: 다른 좌우 밀기(탭 넘김·노트 보기 전환 등)는 claimedSince()로 이 손동작을 건너뛴다.
// - 데이터는 이 부품이 지우지 않는다. run(key, row)·select.run(key, ids)은 그 목록의 기존 길(휴지통 삭제 + '지웠어요 [되돌리기]', 보류, 무시 …)을 부른다.
// - 상태는 화면 메모리에만(열린 줄 하나, 고른 줄 묶음). 기기에 저장하지 않는다.
// 쓰는 법: bindRowSwipe(목록을 담은 고정 칸, {row:'줄 선택자', enabled:()=>bool,
//   actions:row=>({start:PICK|{key,label,tone,icon}|null, end:[{key,label,tone,icon}, …]|{…}|null}), run:(key,row)=>void,
//   select:{attr:'줄 id 속성', acts:()=>[{key,label,danger}], run:(key,ids)=>Promise, open?:row=>void(그 목록에 이미 있는 고르기를 여는 길)},
//     pc?:true(요청 4386 C, 표준 S2·S3 — 고르기 전에도 Ctrl(⌘)+누름 = 그 줄 고르기, Shift+누름 = 마지막으로 고른 줄부터 거기까지),
//     shown?:줄=>지금 보이는 줄인가(접힌 묶음 안 줄을 [전체 선택]·Shift 범위에서 뺀다),
//     hold?:true(표준 P4 — 손가락으로 움직이지 않고 꾹 누르면 고르기 + 그 줄, 고르기 중이면 더 고르기. 메뉴는 뜨지 않는다)},
//   key?:row=>'줄 열쇠'(없으면 select.attr, 그것도 없으면 줄 선택자에 적힌 data-* 값 — 그 값이 줄마다 다르지 않은 목록만 준다)})
// 돌려주는 것: {close, picking, stopPicking, pickRow, picked, setPicked, pickAll}. 목록을 통째로 다시 그리는 주인은 아무것도 하지 않아도 된다(아래 '열린 칸 지키기').
import {swipeIntent, swipeEdge, rowOffset, rowSettle, openOffset, cellWidth, endCells, isPair, sides, pickedLabel, SWIPE_BTN} from './row-swipe-model.mjs';
import {claimGesture, claimedSince, claimCount} from './gesture-claim.js';
import {partStyles} from './part-styles.js';
import {iconSvg} from './tree-icons.js';
import {createSelectMode} from './select-mode.js';
import {sbActHtml, sbAllHtml} from './select-bar-model.mjs';
import {fitSelectBar, bindSelectBarMenu} from './select-bar.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('row-swipe');

const PHONE = '(max-width:760px)';
const SKIP = 'input,textarea,select,[contenteditable],[data-row-swipe-act]';
const HOLD_MS = 500, HOLD_MOVE = 10; // select.hold: 다른 화면 꾹 누르기와 같은 값(feed-hold.js)
// 오른쪽 밀기 한 칸: 여러 개 고르기(노랑 톤, 체크 칸 그림). 화면 글자는 용어 기준표(docs/design/ui-words.md: 고르기 → 선택)를 따른다.
export const PICK = Object.freeze({key:'select', label:'선택', tone:'pick', icon:'pick'});
// 이름이 같은 일은 같은 그림(그 목록이 icon을 주지 않았을 때).
const ICON = {select:'pick', delete:'trash', move:'move', share:'share', hide:'hide', save:'archive', release:'undo', unstar:'undo', toggle:'done', done:'done',
  hold:'archive', unhold:'undo', pin:'pin', dismiss:'hide', edit:'edit', rename:'rename', 'to-task':'task', more:'more', star:'star', restore:'undo', purge:'trash', unhide:'show'};
// S70-65 UI-밀기메뉴통일(2026-11-26 08:16 사용자 가안): 왼쪽 밀기 칸은 [주 동작][수정][숨기기·삭제] 세 칸. 같은 일은 같은 이름·그림 —
// 목록은 아래 칸을 그대로 쓰고 주 동작만 제 것으로 준다. 수정 칸 이름은 용어 기준표(docs/design/ui-words.md)의 '수정', 파일은 '이름 바꾸기'.
export const EDIT = Object.freeze({key:'edit', label:'수정', tone:'info', icon:'edit'});
export const RENAME = Object.freeze({key:'rename', label:'이름 바꾸기', tone:'info', icon:'rename'});
export const DELETE = Object.freeze({key:'delete', label:'삭제', tone:'danger', icon:'trash'});
export const MORE = Object.freeze({key:'more', label:'⋯', aria:'메뉴', tone:'muted', icon:'more'});
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
let roots = 0;
// 마지막 줄 밀기가 시작된 때는 공용 gesture-claim.js 한 곳에 적는다(칸 폭 경계·손잡이도 같은 곳). 다른 좌우 밀기는 자기 손동작 시작 뒤에
// 누가 손짓을 가졌으면 아무것도 하지 않는다. claimedSince는 지금까지처럼 여기서도 부를 수 있다.
export {claimedSince};

export function bindRowSwipe(root, {row, enabled = () => true, actions, run, select = null, key = null}) {
  const none = {close() {}, picking:() => false, stopPicking() {}, pickRow() {}, picked:() => [], setPicked() {}, pickAll:() => false};
  if (!root || root.dataset.rowSwipe) return none;
  const rootId = String(++roots);
  root.dataset.rowSwipe = rootId;
  if (typeof row === 'string') root.dataset.rowSwipeRow = row; // 이 목록에서 줄을 고르는 말(시험이 읽는다)
  let drag = null, open = null, swallow = false, heldClick = false;
  const phone = () => window.matchMedia(PHONE).matches;
  const pick = select && !select.open ? createSelectMode({layer:'row-swipe-pick', onBack:() => paintPick()}) : null;
  const picking = () => !!pick?.active;
  // S70-64: 오른쪽 밀기에는 고르기 말고 다른 동작을 두지 않는다 — 고르기가 있는 목록은 start = [선택], 없는 목록은 오른쪽 밀기 없음.
  const actsOf = el => { const a = actions(el); return a ? {...a, start:select && a.start ? PICK : null} : a; };

  function layerFor(el, acts) {
    const host = el.parentElement; host.classList.add('row-swipe-host');
    const layer = document.createElement(host.tagName === 'UL' || host.tagName === 'OL' ? 'li' : 'div');
    layer.className = 'row-swipe-acts'; layer.setAttribute('role', 'presentation');
    // 칸 단추는 이 한 벌로만 만든다. ROW-밀기칸작게(2026-11-29 A안): 칸에는 그림만 — 이름은 aria-label·title(글자 칸 없음). half: HOME-읽을거리평가의 포갠 칸 안 단추(위·아래 반씩, 그림만 — 이름은 aria-label, 누른 상태는 aria-pressed).
    const btn = (side, a, half = false) => `<button type="button" class="row-swipe-act row-swipe-${half ? 'half' : side} row-swipe-tone-${esc(a.tone || (half ? 'muted' : side === 'end' ? 'danger' : 'info'))}" data-row-swipe-act="${side}" data-row-swipe-key="${esc(a.key)}" aria-label="${esc(a.aria || a.label)}" title="${esc(a.aria || a.label)}"${half ? ` aria-pressed="${a.pressed ? 'true' : 'false'}"` : ''}><span class="row-swipe-ic" aria-hidden="true">${iconSvg(a.icon || ICON[a.key] || '', {size:18})}</span></button>`;
    const cell = a => (isPair(a) ? `<span class="row-swipe-pair" role="group" aria-label="${esc(a.label || '')}">${a.pair.map(p => btn('end', p, true)).join('')}</span>` : btn('end', a));
    const ends = endCells(acts.end);
    layer.innerHTML = (acts.start ? btn('start', acts.start) : '') + (ends.length ? `<span class="row-swipe-ends">${ends.map(cell).join('')}</span>` : '');
    // ROW-밀기칸작게: 칸 묶음은 줄 바로 뒤에 붙인다 — 줄 앞에 두면 목록의 '줄 + 줄' 구분선 규칙이 밀린 줄에 붙어 줄이 1px 커졌다.
    // 칸 묶음 자체의 바깥·안 여백·테두리는 목록 줄 규칙(예: 목록 li 좌우 여백)이 덮지 못하게 이 부품이 직접 정한다(칸 오른쪽 끝 = 목록 칸 오른쪽 끝).
    Object.assign(layer.style, {top:el.offsetTop + 'px', height:el.offsetHeight + 'px', margin:'0', padding:'0', border:'0', boxSizing:'border-box', minHeight:'0'});
    el.after(layer); el.classList.add('row-swipe-row');
    return layer;
  }
  // ROW-밀기칸작게(2026-11-29 사용자 "밀기 메뉴 A안"): 줄을 옆으로 통째 밀지 않는다(제목이 화면 밖으로 나가 날짜·첨부만 남던 문제).
  // 줄 폭을 민 만큼 줄이고(왼쪽 밀기), 오른쪽 밀기는 같은 만큼 줄이며 왼쪽을 띄운다 — 제목 칸은 남은 폭에서 말줄임, 오른쪽 작은 칸이 먼저 줄어든다.
  // 밀린 동안 줄 높이는 밀기 전 그대로 묶어(state.h) 칸 높이 = 줄 높이. 폭·높이는 이 한 곳에서만 정한다.
  function paint(state, x) {
    state.x = x; const el = state.el;
    if (x) {
      el.classList.add('is-squeezed');
      Object.assign(el.style, {width:Math.max(0, state.w - Math.abs(x)) + 'px', height:state.h + 'px', minHeight:'0px', boxSizing:'border-box', transform:x > 0 ? `translateX(${x}px)` : ''});
    } else {
      el.classList.remove('is-squeezed'); Object.assign(el.style, {width:'', height:'', minHeight:'', boxSizing:'', transform:''});
    }
    for (const b of state.layer.querySelectorAll('[data-row-swipe-act="start"]')) b.style.width = Math.max(SWIPE_BTN, x) + 'px';
    for (const b of state.layer.querySelectorAll('.row-swipe-ends > *')) b.style.width = cellWidth(Math.min(0, x), state.has.end) + 'px';
    state.layer.dataset.side = x > 0 ? 'start' : x < 0 ? 'end' : '';
  }
  // 밀기 전 줄의 보이는 폭·높이(소수점까지). 폭은 칸 묶음(목록 칸 양끝에 붙음) 오른쪽 끝을 넘지 않게 — 줄이 목록 칸보다 넓게 그려진 목록(음수 바깥 여백 등)에서도
  // 줄 오른쪽 끝 = 첫 칸 왼쪽 끝. 칸 묶음 높이도 같은 값(칸 높이 = 줄 높이).
  function squeezeBase(state) {
    const r = state.el.getBoundingClientRect(), host = state.layer.getBoundingClientRect();
    state.w = Math.max(0, Math.min(r.right, host.right) - r.left); state.h = r.height;
    state.layer.style.height = r.height + 'px';
    return state;
  }
  function drop(state) {
    if (!state) return;
    state.el.classList.remove('row-swipe-row', 'is-drag', 'is-squeezed'); Object.assign(state.el.style, {width:'', height:'', minHeight:'', boxSizing:'', transform:''}); state.layer.remove();
  }
  function close() { const was = open; open = null; drop(was); }
  // 펼쳐진 칸 하나를 눌렀을 때만 부른다(밀기만으로는 부르지 않음).
  function fire(state, key) {
    const el = state.el;
    if (open === state) open = null; drop(state);
    if (!key || !el.isConnected) return;
    if (key === PICK.key && select) { startPick(el); return; }
    run(key, el);
  }

  // ---- 여러 개 고르기(오른쪽 밀기) ----
  // UI-오른쪽밀기고르기(S70-64, 2026-11-26 07:44 사용자 "오른쪽으로 밀면 선택이 되는데 이거는 복수선택 용이야 / 선택시 전체선택이랑 삭제 칸이 나와
  //   복수 또는 일괄 삭제 / 전테선택은 누르면 체크표시되고 다시 누르면 전체 선택 해제 / 다 이런식으로 왼쪽에서 오른쪽으로 스와이프 하는 건"):
  // - 줄을 오른쪽으로 반 칸 넘게 밀고 떼면 칸을 열어 두지 않고 그 줄이 골라진 채 고르기 상태가 된다. 고르기 중 줄 누르기 = 고름/풀림.
  // - 위 고르기 막대(공용 .kptu-selbar 모양): [전체 선택](켜면 네모 안 체크 + 화면 목록 전체, 다시 누르면 모두 풀림) · [삭제](맨 끝, 그 목록의
  //   일괄 지우기 — 되돌리기가 있으면 바로, 없으면 확인 한 번은 그 목록 길이 정한다). 읽을 거리만 [저장]이 하나 더(S70-64b).
  //   지우기 길이 없는 목록은 [삭제] 자리에 그 목록의 일괄 동작 하나(무시·보고할 일정·되돌리기)가 온다.
  // - 고른 것이 0개가 되거나 Esc(PC)·뒤로가기(폰, 화면을 떠나지 않음)면 고르기가 끝난다. [✕]·'n개 선택됨' 글자는 없다(S70-64b).
  // 그 목록에 이미 고르기 장치가 있으면(select.open) 그것을 연다. 없으면 이 부품의 공용 고르기: 위쪽 고르기 막대 + 고른 줄 표시.
  // 고른 줄 표시는 줄 id 속성을 가리키는 모양 한 벌(<style>)로 그린다 — 목록이 줄을 다시 그려도 그대로 보이고, 목록 그리기에 끼어들지 않는다.
  let bar = null, look = null, running = false;
  const idOf = el => el?.getAttribute?.(select.attr) || '';
  // select.shown(줄): 접힌 묶음 안처럼 지금 안 보이는 줄을 [전체 선택]·범위에서 뺀다(없으면 목록의 모든 줄).
  const shownIds = () => [...root.querySelectorAll(row)].filter(el => !select.shown || select.shown(el)).map(idOf).filter(Boolean);
  function startPick(el) {
    if (select.open) { select.open(el); return; }
    pick.start([idOf(el)].filter(Boolean)); paintPick();
  }
  function stopPicking() { if (pick?.stop()) paintPick(); }
  // PCM5: 밀기 밖의 고르기 길(넓은 화면 손가락 꾹 누르기 — 목록 주인이 붙임)이 그 줄을 고른다. 고르기 중이면 더 고르기(풀지 않음 — P4 꾹 누르기와 같음).
  function pickRow(el) {
    const id = select ? idOf(el) : '';
    if (!id) return;
    if (select.open || !picking()) { startPick(el); return; }
    if (!pick.has(id)) { pick.toggle([id]); paintPick(); }
  }
  // 요청 4386 C: 목록 주인의 PC 길(Ctrl+A·사각형)이 같은 고르기를 쓴다. 화면에 있는 줄만 고른다, 비면 고르기 끝.
  const picked = () => (picking() ? [...pick.items] : []);
  function setPicked(ids) {
    if (!pick) return;
    const shown = new Set(shownIds()), next = [...new Set(ids || [])].filter(id => shown.has(id));
    if (!next.length) { stopPicking(); return; }
    pick.items = new Set(next); paintPick();
  }
  function pickAll() { const ids = shownIds(); if (!pick || !ids.length) return false; setPicked(ids); return true; }
  function ensureBar() {
    if (bar) return bar;
    bar = document.createElement('div');
    bar.className = 'row-swipe-pickbar kptu-selbar'; bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', select.label || '선택한 줄');
    bar.addEventListener('click', onBar);
    return bar;
  }
  // 막대 자리(요청 5553번): 두 칸 화면에서는 왼쪽 목록 칸 안 맨 위 — 따로 굴러가는 칸(공용 follow-pane)이거나 목록 주인이 select.seat()로 준 칸. 아니면 목록 바로 위.
  // 두 칸 틀(grid)에서 막대를 목록 옆 형제로 넣으면 틀의 한 칸을 차지해 목록·글이 다음 칸으로 밀리거나(저장한 글) 막대가 목록 끝 아래로 갔다(할 일).
  // 고르는 동안 목록 주인이 그 칸을 통째로 다시 그리면 막대도 함께 빠지므로, 아래 follow가 브라우저가 그리기 전에 같은 자리에 다시 앉힌다.
  let inPane = false;
  function seatBar() {
    const b = ensureBar(), pane = select.seat?.() || (root.matches('.kptu-follow-pane') ? root : null);
    if (!pane) { const y = document.scrollingElement.scrollTop; inPane = false; if (!b.isConnected || root.contains(b)) root.before(b); overlay(b, root, null, y); return b; }
    if (pane.firstElementChild === b) { overlay(b, pane, pane, pane.scrollTop); return b; }
    // 내려 둔 목록이면 보던 줄이 그 자리에 있게 막대가 더한 높이만큼 더 내린다(다시 앉히는 때는 스크롤 값에 이미 들어 있다).
    const y = pane.scrollTop, was = pane.scrollHeight, again = inPane;
    pane.prepend(b); inPane = true; overlay(b, pane, pane, y);
    if (y) pane.scrollTop = again ? y : y + pane.scrollHeight - was;
    return b;
  }
  // 막대는 흐름에서 자리를 차지하지 않는다(요청 5553번: 맨 위에서 고르면 줄이 막대만큼 내려갔다): 첫 줄 위의 머리 자리(거르기·묶음 이름)에 겹쳐 서고,
  // 그 자리가 막대보다 낮으면 모자란 만큼만 목록 위로 올라선다. 따로 구르는 칸 안은 위로 나갈 수 없으므로 자리가 모자라면 전처럼 흐름 안에 선다.
  function overlay(b, box, pane, y) { // y = 막대를 앉히기 전의 굴린 자리
    const first = [...root.querySelectorAll(row)].find(el => el.getClientRects().length), high = b.offsetHeight, at = el => el.getBoundingClientRect().top;
    const put = (up, down) => { b.style.setProperty('--row-pick-up', `${up}px`); b.style.setProperty('--row-pick-down', `${down}px`); };
    const room = first ? at(first) - at(box) + (pane ? box.scrollTop : 0) : 0;
    if (!first || (pane && room < high)) { put(0, 0); return; }
    const scroller = pane || document.scrollingElement; scroller.style.overflowAnchor = 'none'; // 재는 사이 브라우저가 굴린 자리를 맞추려 들지 않게
    b.style.position = 'absolute'; const bare = at(first); // 막대가 없을 때의 줄 자리
    b.style.position = 'relative'; // 붙어 있는(sticky) 동안에도 제자리를 잰다
    let up = 0, down = -high; put(up, down);
    // 머리 한 줄(묶음 이름)뿐이거나 그보다 좁으면 첫 줄 바로 위에 맞춘다 — 목록 맨 위에 맞추면 막대 아래로 머리 글자가 조금 비어져 나온다.
    // 이웃 여백과 겹치거나(collapse) 틈(gap)이 있는 칸은 값대로 움직이지 않아 잰 만큼 고친다(보통 한두 번이면 맞는다).
    for (let n = 0; n < 4; n++) {
      const off = at(first) - bare, lift = room < high * 1.5 ? Math.round(bare - high - at(b)) : 0;
      if (Math.abs(off) < .5 && !lift) break;
      up += lift; down -= off + lift; put(up, down);
    }
    const off = at(first) - bare; if (off) put(up, down - off);
    b.style.position = ''; if (scroller.scrollTop !== y) scroller.scrollTop = y;
    scroller.style.overflowAnchor = '';
  }
  function paintPick() {
    const on = picking();
    if (on) root.dataset.rowPicking = ''; else delete root.dataset.rowPicking;
    look ||= document.createElement('style');
    if (!look.isConnected) document.head.append(look);
    const sel = on ? [...pick.items].map(id => `[data-row-swipe="${rootId}"] [${select.attr}="${CSS.escape(id)}"]`).join(',') : '';
    look.textContent = sel ? `${sel}{background:var(--kptu-warning-soft);box-shadow:inset 3px 0 0 var(--kptu-warning)}` : '';
    if (!on) { inPane = false; if (bar) bar.hidden = true; return; }
    ensureBar().hidden = false; const b = seatBar(); guard();
    const acts = (select.acts?.() || []).filter(a => a && a.key);
    const shown = shownIds(), all = shown.length > 0 && shown.every(id => pick.has(id)), off = !pick.size || running;
    // 지우는 칸(danger)은 맨 끝. 그림: 이름이 같은 일은 같은 그림(줄 밀기 칸과 같은 표).
    const ordered = [...acts.filter(a => !a.danger), ...acts.filter(a => a.danger)];
    const act = a => sbActHtml({attrs:`data-row-pick-act="${esc(a.key)}"${off ? ' disabled' : ''}`, icon:a.danger ? 'trash' : '', label:a.label, danger:!!a.danger, rank:a.danger ? 0 : 10});
    // S70-64b(사용자 11/26 07:46): 막대에는 [✕]·'n개 선택됨' 글자를 두지 않는다.
    //   끝내기는 뒤로가기·Esc·[전체 선택] 다시 누르기·마지막 줄 풀기. 고른 개수는 화면 읽기 프로그램에만 알린다(kptu-sb-sr, 눈에는 안 보임).
    b.innerHTML = `<span class="kptu-sb-count kptu-sb-sr row-swipe-pick-count" role="status" aria-live="polite">${esc(pickedLabel(pick.size))}</span>`
      + `<span class="kptu-sb-acts row-swipe-pick-acts">${sbAllHtml({attrs:'data-row-pick-all', on:all, disabled:running || !shown.length})}${ordered.map(act).join('')}</span>`;
    // PCM3: select.menu = 막대 [메뉴](고른 줄 하나면 그 줄의 메뉴, 여러 개면 막대 동작만 — 공용 select-bar.js). 꾹 누르기가 고르기·끌기인 목록(저장한 글)만 켠다.
    if (select.menu) bindSelectBarMenu(b, {count: () => (running ? 0 : pick.size), rows: () => [...root.querySelectorAll(row)].filter(el => pick.has(idOf(el)))});
    fitSelectBar(b);
  }
  async function onBar(e) {
    const b = e.target.closest?.('button'); if (!b || !picking()) return;
    // [전체 선택]: 화면 목록이 모두 골라져 있으면 모두 풀고(0개 → 고르기 끝), 아니면 모두 고른다.
    if (b.hasAttribute('data-row-pick-all')) { pick.toggle(shownIds(), {anchor:false}); if (!pick.size) stopPicking(); else paintPick(); return; }
    const key = b.dataset.rowPickAct; if (!key || running) return;
    const shown = new Set(shownIds()), ids = [...pick.items].filter(id => shown.has(id));
    if (!ids.length) return;
    running = true; paintPick();
    try { await select.run(key, ids); } finally { running = false; stopPicking(); }
  }
  // S70-64b: Esc = 고르기만 끝. 먼저 받아(capture) 그 키를 여기서 멈춘다 — 목록이 창 안에 있어도(보고 상세 '잊지 말기 후보' 등) 창은 닫히지 않는다.
  if (pick) document.addEventListener('keydown', e => { if (e.key === 'Escape' && picking() && root.isConnected) { e.preventDefault(); e.stopImmediatePropagation(); stopPicking(); } }, true);

  // S68-50(사용자 11/23 12:46):
  // - 칸이 열린 채 다른 곳(다른 줄·⋯ 등 목록 안)을 누르면 닫기만 한다 — 그 누름으로 다른 줄이 열리거나 단추가 눌리지 않게(iOS 메일과 같음).
  // - 열린 칸 위에서 시작한 좌우 밀기도 그 줄을 민다(오른쪽으로 밀면 닫힘). 민 뒤 따라오는 click은 삼키므로 칸 단추는 직접 누를 때만 실행된다.
  root.addEventListener('pointerdown', e => {
    // S70-64: 두 번째 손가락이 닿으면(두 손가락 벌리기·오므리기 — 줄 크기 T9) 줄 밀기가 아니다. 밀던 것은 그대로 되돌리고 아무 일도 하지 않는다
    // (오른쪽 밀기가 바로 고르기라, 벌리는 손가락 하나가 오른쪽으로 움직여도 고르기가 켜지지 않게).
    if (drag && e.pointerId !== drag.id) {
      const d = drag; drag = null;
      if (d.on) { d.el.classList.remove('is-drag'); if (open === d.state) paint(d.state, openOffset(open.side, d.has.end)); else drop(d.state); swallow = true; }
      return;
    }
    swallow = false;
    const onCell = !!open && open.el.isConnected && open.layer.contains(e.target);
    if (open && !onCell && !open.el.contains(e.target)) { const shown = open.el.isConnected; close(); swallow = shown; }
    if (e.pointerType !== 'touch' || !phone() || picking() || !enabled()) return;
    const el = onCell ? open.el : e.target.closest?.(row); if (!el || !root.contains(el) || (!onCell && e.target.closest(SKIP))) return;
    if (swipeEdge(e.clientX, innerWidth)) return;
    const acts = actsOf(el), has = sides(acts); if (!has.start && !has.end) return;
    const reuse = open?.el === el ? open : null;
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, el, acts, has, from:reuse ? reuse.x : 0, state:reuse, on:false, claims:claimCount()};
    guard();
  });
  root.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (claimCount() !== drag.claims) { drag = null; return; } // 요청 5553번: 꾹 눌러 집어 든 줄(reorder-drag.js·touch-drag.js)을 끄는 손짓이면 줄 밀기가 아니다
      const intent = swipeIntent(dx, dy); if (intent === 'wait') return;
      if (intent === 'scroll') { drag = null; return; }
      drag.on = true; claimGesture();
      if (open && open !== drag.state) close();
      drag.state = drag.state || squeezeBase({el:drag.el, acts:drag.acts, has:drag.has, layer:layerFor(drag.el, drag.acts), x:0});
      drag.el.classList.add('is-drag'); try { drag.el.setPointerCapture(e.pointerId); } catch { /* 합성 손가락 등: 잡지 못해도 같다. */ }
    }
    e.preventDefault();
    paint(drag.state, rowOffset(dx, drag.from, drag.has, drag.state.w));
  });
  const end = e => {
    if (!drag || e.pointerId !== drag.id) return; const d = drag; drag = null;
    if (!d.on) return;
    swallow = true; d.el.classList.remove('is-drag');
    if (e.type === 'pointercancel') { if (open === d.state) paint(d.state, openOffset(open.side, d.has.end)); else drop(d.state); return; }
    const {side} = rowSettle(d.state.x, d.has, d.state.w, d.from);
    if (!side) { if (open === d.state) open = null; drop(d.state); return; }
    d.state.side = side; open = d.state; paint(d.state, openOffset(side, d.has.end)); guard();
  };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  // S68-50: 줄을 미는 동안의 터치 움직임은 브라우저 몫이 아니다(pointermove의 preventDefault는 터치 스크롤 손동작을 막지 못한다).
  // 막지 않으면 브라우저가 가로 휙 밀기를 '튕기기'로 보고, 바로 다음 누름(열린 칸 [읽음]·닫기 누름)을 튕기기 멈춤으로 삼켜 click이 오지 않았다.
  root.addEventListener('touchmove', e => { if (drag?.on && e.cancelable) e.preventDefault(); }, {passive:false});
  root.addEventListener('click', e => {
    const b = e.target.closest?.('[data-row-swipe-act]');
    if (b && open && open.layer.contains(b)) { e.preventDefault(); e.stopImmediatePropagation(); fire(open, b.dataset.rowSwipeKey); }
  }, true);
  // 밀고 손을 뗄 때 따라오는 click은 삼킨다(줄이 열리지 않게). 열린 줄을 다시 누르면 닫기만 한다.
  // 여러 개 고르기 중에는 줄을 누르면 열지 않고 고르기·풀기만 한다(줄 밖 머리줄·[전체 보기] 같은 단추는 그대로).
  window.addEventListener('click', e => {
    if (!root.contains(e.target)) return;
    if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (heldClick) { heldClick = false; e.preventDefault(); e.stopImmediatePropagation(); return; } // 꾹 눌러 고른 손을 뗄 때 따라온 누름
    if (open && open.el.contains(e.target)) { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
    // PCM3: 고르기 막대 [메뉴]가 누른 줄 ⋯(e.kptuBarMenu, select-bar.js)는 고름/풀림이 아니라 그 줄 메뉴.
    // select.pc(S2·S3): 고르기 전의 Ctrl(⌘)·Shift+누름이 고르기를 켠다(링크는 브라우저 몫 그대로).
    if (pick && select.pc && !picking() && (e.ctrlKey || e.metaKey || e.shiftKey) && !e.target.closest?.('a[href]')) {
      const el = e.target.closest?.(row), id = idOf(el); if (!el || !root.contains(el) || !id) return;
      e.preventDefault(); e.stopImmediatePropagation(); if (open) close(); pick.start([id], id); paintPick(); return;
    }
    if (picking() && !e.kptuBarMenu) {
      const el = e.target.closest?.(row), id = idOf(el); if (!el || !root.contains(el) || !id) return;
      e.preventDefault(); e.stopImmediatePropagation();
      if (select.pc && e.shiftKey) pick.range(shownIds(), id); else pick.toggle([id]);
      if (!pick.size) stopPicking(); else paintPick();
    }
  }, true);
  document.addEventListener('pointerdown', e => { if (open && !root.contains(e.target)) close(); }, true);
  window.addEventListener('scroll', e => { if (open && !drag && e.target instanceof Node && e.target.contains?.(open.el)) close(); }, {capture:true, passive:true});

  // select.hold(P4): 손가락으로 움직이지 않고 꾹 = 고르기 + 그 줄. 밀기·굴리기로 움직이면 그만둔다. 칸이 열려 있으면(닫는 누름) 하지 않는다.
  if (pick && select.hold) {
    let h = null;
    const drop = () => { if (h) { clearTimeout(h.timer); h = null; } };
    root.addEventListener('pointerdown', e => {
      drop(); heldClick = false;
      if (e.pointerType !== 'touch' || e.isPrimary === false || !enabled() || open) return;
      const el = e.target.closest?.(row); if (!el || !root.contains(el) || !idOf(el) || e.target.closest(SKIP)) return;
      h = {x:e.clientX, y:e.clientY, timer:setTimeout(() => {
        h = null; if (drag?.on || open || !el.isConnected) return;
        drag = null; heldClick = true; try { navigator.vibrate?.(10); } catch { /* 진동 없음 */ }
        pickRow(el);
      }, HOLD_MS)};
    });
    window.addEventListener('pointermove', e => { if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > HOLD_MOVE) drop(); }, {passive:true});
    for (const t of ['pointerup', 'pointercancel']) window.addEventListener(t, drop);
    // 꾹 누르면 뜨는 브라우저 메뉴(글자 고르기·링크 메뉴)는 이 줄에서는 띄우지 않는다.
    root.addEventListener('contextmenu', e => { if (heldClick && e.target.closest?.(row)) e.preventDefault(); });
  }

  // ---- 목록을 통째로 다시 그릴 때 열린 칸 지키기 ----
  // V91-ST1: 목록 주인이 늦게 온 자료(예: 일정 목록의 할 일)로 줄을 모두 새로 그리면, 열려 있던 칸(줄 바로 뒤에 붙인 칸 묶음)이 옛 줄과 함께 빠져
  // 사용자가 연 칸이 말없이 사라지고, 칸을 누르던 손가락의 click도 허공에 떨어졌다.
  // 전에는 목록마다 그리기를 hold·restore로 감싸야 했고, 감싼 목록은 세 곳뿐이었다. 지금은 이 부품이 제 칸을 스스로 지킨다: 칸이 열려 있거나 줄을 누르고 있는 동안만
  // 제 목록 안(root)에서 줄이 빠지는지 보고, 빠졌으면 브라우저가 그리기 전에 같은 줄을 새로 그린 줄에서 찾아 잇는다(깜박임·시간 예약 없음).
  // 목록이 그린 것은 고치지 않는다 — 이 부품이 붙인 칸 묶음과 줄 폭만 새 줄에 다시 단다. 열린 칸은 새 줄의 지금 칸 목록으로 같은 쪽에 움직임 없이 다시 열고,
  // 밀던 손가락은 새 줄을 이어 민다. 그 줄이 없어졌거나 보이지 않거나 그쪽 칸이 없어졌으면 닫는다.
  const names = typeof row === 'string' ? [...row.matchAll(/\[(data-[\w-]+)/g)].map(m => m[1]) : [];
  const keyOf = el => (key ? key(el) : select ? idOf(el) : names.map(n => el.getAttribute(n)).find(Boolean)) || '';
  const same = k => [...root.querySelectorAll(row)].filter(r => keyOf(r) === k);
  // 같은 열쇠의 줄이 여럿이면(여러 날 걸친 일정) 몇 번째인지까지. 그 수가 달라졌으면 어느 줄이었는지 알 수 없어 잇지 않는다(다른 줄에 [삭제] 칸이 열리지 않게).
  const mark = el => { const k = keyOf(el), all = k ? same(k) : []; return k ? {k, n:all.indexOf(el), of:all.length} : null; };
  const find = m => { const all = m ? same(m.k) : [], el = all.length === m?.of ? all[m.n] : null; return el?.getClientRects().length ? el : null; };
  // 새 줄에 칸 묶음을 붙이고 x 자리에 바로 그린다(밀리는 움직임 없이 — 밀던 중이면 is-drag를 그대로 둔다).
  function reopen(el, acts, has, x, side, dragging) {
    const state = squeezeBase({el, acts, has, layer:layerFor(el, acts), x:0}); state.side = side;
    el.classList.add('is-drag'); paint(state, x); void el.offsetWidth;
    if (!dragging) el.classList.remove('is-drag');
    return state;
  }
  const watch = new MutationObserver(follow);
  let marks = {open:null, drag:null}; // 줄이 아직 목록에 있을 때 적어 둔 자리
  function remark() { marks = {open:open && mark(open.el), drag:drag && (drag.el === open?.el ? null : mark(drag.el))}; if (drag && !marks.drag) marks.drag = marks.open; }
  function guard() { remark(); watch.observe(root, {childList:true, subtree:true}); }
  function follow() {
    if (picking()) seatBar();
    if (!open && !drag) { if (!picking()) watch.disconnect(); return; }
    const was = open, d = drag, at = marks, x = d?.state?.x || 0, onOpen = !!d && !!was && d.state === was;
    let moved = null; // 옛 열린 칸 → 새 열린 칸
    if (was && !was.el.isConnected) {
      open = null;
      const el = find(at.open), acts = el && actsOf(el), has = acts ? sides(acts) : {}, dragging = onOpen && d.on;
      if (el && has[was.side]) open = moved = reopen(el, acts, has, dragging ? x : openOffset(was.side, has.end), was.side, dragging);
    }
    if (d && !d.el.isConnected) {
      const el = find(at.drag), acts = el && actsOf(el), has = acts ? sides(acts) : {};
      if (!el || (!has.start && !has.end)) drag = null;
      else {
        Object.assign(d, {el, acts, has});
        if (d.on) try { el.setPointerCapture(d.id); } catch { /* 손가락이 이미 떨어졌거나 합성 손가락: 잡지 못해도 목록(root)이 받는다. */ }
        if (onOpen) d.state = moved;
        else if (d.on && d.state) d.state = reopen(el, acts, has, x, d.state.side, true);
        if (d.on && !d.state) d.state = reopen(el, acts, has, x, undefined, true);
      }
    }
    if (open || drag) remark(); else watch.disconnect();
  }
  return {close, picking, stopPicking, pickRow, picked, setPicked, pickAll};
}
