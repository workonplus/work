// FAMILY-기억알림(요청함 11/12 10:40, 시안 docs/design/mockups/family-note-remind.html ①②③, 사용자 10:47 "나"): '잊지 말기' 화면 맨 위
// '가족 · 기억할 것 n/전체' 칸. 가족 '잊지 말기' 노트(가장 최근에 고친 것 하나)의 줄 3줄을 날마다 바꿔 보인다(오래 못 본 줄 먼저).
// - [↻ 다른 줄]: 다음 3줄. [노트 열기 ›]: 그 노트. 줄 ⋯: [노트에서 보기] [과거 기록으로] — 노트 화면(가족 노트)의 [줄 정리]와 같은 메뉴(family-remind-menu.js).
// - [과거 기록으로]: 그 줄을 같은 폴더 '과거 기록' 노트로 옮긴다(family-note-send.js moveToPast, 지우지 않음) → '과거 기록으로 옮겼어요 · 되돌리기'.
// - 본 기록은 서버(노트 metadata.remind, basket-data.js setNoteRemind). 기기 저장 없음. 가족 노트가 없거나 비면 칸을 그리지 않는다.
// - AI를 쓰지 않고, 이 칸의 글은 어디에도 넘기지 않는다(보이기만). 이 파일이 이 칸의 유일한 renderer다.
// - FORGET-업무노트(2026-11-28 사용자 결정): 같은 부품을 kind 'work'로 한 번 더 붙이면 '업무 · 기억할 것'(업무 노트, family-note-send.mjs LISTS.work).
//   규칙·본 기록·[↻ 다른 줄]·줄 ⋯ [과거 기록으로]가 모두 같고, 칸 이름과 읽는 노트만 다르다.
// - FORGET-업무메모입력(2026-12-12 사용자 결정 "잊지말기 창에 업무 기록으로 수기로 입력해서 보낼 입력창 하나 … 랜덤으로 3개씩 보여주는 건 유지"):
//   업무 칸에만 한 줄 입력칸. Enter = 업무 노트 맨 위 '☐ 메모' 한 줄(family-note-send.js addLineHere — [업무 노트에]와 같은 길, 서버 저장,
//   업무 노트가 아직 없으면 처음 한 번 폴더를 골라 만든다). 빈 글은 막고, 더한 뒤 입력칸을 비우고 초점은 그대로, 실패하면 글을 남기고 상태 줄에 알린다.
//   업무 칸은 처음부터 늘 머리 줄 + 입력칸을 그리고(열 때 최종 모양, basket.js가 정적으로 붙임), 줄은 읽은 뒤 칸 안에 채운다.
//   노트를 못 읽은 채로는 쓰지 않는다(있는 업무 노트를 모른 채 새로 만들지 않게).
// - FORGET-가족메모입력(2026-12-13 사용자 결정 "가족에도 위에처럼 입력창 하나 추가"): 가족 칸에도 같은 한 줄 입력칸.
//   Enter = 가족 '잊지 말기' 노트 맨 위 '☐ 메모' 한 줄([가족 노트에]와 같은 길). 가족 칸은 가족 노트가 있을 때만 그리므로(없으면 칸 없음) 입력칸도 그때만 보인다.
//   입력칸은 처음 한 번 만들고 다시 그리기(paintNow)는 그 위 칸만 바꾼다(입력 글·초점·폰 자판을 빼앗지 않음).
import {esc} from './notice-box.mjs';
import {seoulDateKey} from './meeting-time.js';
import {readRemind, remindLines, pickToday, pickOther} from './family-remind-model.mjs';
import {keepMenus} from './anchored-menu.js';
import {listSpec, listLine, listDocOf, REMIND_CHANGED} from './family-note-send.mjs';
import {notify} from './small-notice.js';

// 줄 ⋯ 메뉴는 누를 때 받는다(첫 화면 무게). 받기 전에는 열린 메뉴도 없다.
let menu = null;
const remindMenuFollower = {get active() { return menu?.remindMenuFollower.active || null; }, follow: find => menu?.remindMenuFollower.follow(find)};
async function openRemindMenu(trigger, c) {
  try { menu ||= await import('./family-remind-menu.js'); } catch { notify('메뉴를 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); return; }
  if (trigger.isConnected) menu.openRemindMenu(trigger, c);
}

// 기준 노트: 가장 최근에 고친 '잊지 말기' 노트 하나(홈 [노트 열기 ›]·openListNote와 같은 노트, kind 'work'면 업무 노트). 줄과 본 기록(metadata.remind)을 함께 읽는다.
// STAB113c: 칸을 그리는 이 부품이 직접 읽는다 — 예전에는 family-note-send.js(노트 폴더·나무 등 사슬)를 import()한 뒤 읽어, 그 사슬을 받는 동안
// 칸이 비어 있다가 목록이 그려진 뒤에 줄이 채워져 목록이 밀렸다. 더하기·옮기기(쓰기)는 그대로 family-note-send.js.
export async function readRemindNote(rt, kind = 'family') {
  const ws = rt.context?.read?.()?.workspace?.id || '';
  if (!ws) return null;
  const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.note&metadata->>${listSpec(kind).listKey}=eq.true&select=id,title,doc,raw_text,updated_at,ai_export_allowed,metadata&order=updated_at.desc&limit=1`, {singleFlight: false});
  return Array.isArray(rows) && rows[0]?.id ? rows[0] : null;
}

export function mountFamilyRemind(host, {rt = window.KPTURuntime, win = window, kind = 'family', onState = null, onRead = null} = {}) {
  if (!host) return null;
  const spec = listSpec(kind), head = esc(spec.head), work = spec.kind === 'work';
  // known: 서버에서 한 번 읽어 본 뒤(없음·실패 포함) 참. onState(HOME-오늘한장 홈 '기억할 것' 줄)는 그릴 때마다 {known, count, first}를 받는다.
  // failed(요청 4823): 물어봤지만 못 읽음 — '없음'과 구분한다.
  // find: 찾는 중의 판정(잊지 말기 '…에서 찾기', setFind). 그동안은 날마다 고른 3줄 대신 그 노트에서 맞는 줄을 모두 보이고, 맞는 줄이 없으면 칸째 없다.
  let find = null, found = [];
  const rows = () => (find ? found : picks);
  let note = null, picks = [], total = 0, run = 0, status = '', loaded = false, adding = false, known = false;
  const ws = () => rt.context?.read?.()?.workspace?.id || '';
  // 다시 그리는 칸(main)과 처음 한 번만 만드는 입력 줄(업무 칸만).
  const doc = host.ownerDocument;
  const main = doc.createElement('div');
  main.className = 'fam-remind-main';
  host.replaceChildren(main);
  let input = null;
  {
    const form = doc.createElement('form');
    form.className = 'fam-remind-add';
    form.dataset.famAdd = '';
    form.noValidate = true;
    input = doc.createElement('input');
    Object.assign(input, {type: 'text', className: 'fam-remind-input', placeholder: '메모 한 줄 쓰고 Enter', autocomplete: 'off', enterKeyHint: 'send'});
    input.setAttribute('aria-label', `${work ? '업무' : '가족'} 메모 더하기`);
    input.dataset.famInput = '';
    form.append(input);
    form.addEventListener('submit', event => { event.preventDefault(); void add(); });
    host.append(form);
  }

  // MENU-자리나머지: 줄 ⋯ 메뉴를 연 채 다시 그려도(다시 읽기·다른 화면 알림) 열린 메뉴는 같은 줄의 새 ⋯에 붙고, 그 줄이 없어지면 닫힌다(공용 keepMenus).
  function paint() { return keepMenus([remindMenuFollower], {attrs: ['data-fam-more'], root: host}, paintNow); }
  // 잠금 대상 아님(사용자 12/3 15:55): 이 카드는 노트 폴더·통화·텔레그램 잠금과 상관없이 늘 줄을 그린다(화면 가림이지 보안 경계가 아님). 노트 화면에서 그 노트를 열 때의 잠금은 그대로.
  function paintNow() {
    onState?.({known, failed: known && !loaded && !!ws(), count: note ? picks.length : 0, first: note ? (picks[0]?.text || '') : ''});
    const shown = rows(), lines = !!note && shown.length > 0;
    if (find && !lines) { host.hidden = true; main.innerHTML = ''; return; }
    // 업무 칸은 처음부터 늘 머리 줄 + 입력칸(열 때 최종 모양 — 노트를 읽은 뒤 칸이 새로 끼어들어 아래 목록·열린 메뉴를 밀지 않게).
    // 줄은 읽은 뒤에 칸 안에 채운다. 가족 칸은 가족 노트가 있을 때만(줄이 없어도 노트가 있으면 머리 줄 + 입력칸).
    if (!note && !work) { host.hidden = true; main.innerHTML = ''; return; }
    host.hidden = false;
    // 공용 상자(notice-box: .nbx 머리 줄·줄·⋯·상태 줄) 그대로. 이 칸 CSS는 자리만 정한다(basket.css).
    const other = !find && total > picks.length ? '<button type="button" class="row-act" data-fam-other>↻ 다른 줄</button>' : '';
    const open = note?.id ? '<button type="button" class="row-act" data-fam-open>노트 열기 ›</button>' : '';
    main.innerHTML = `<div class="nbx-head"><span class="nbx-title">${head}</span>${shown.length ? `<span class="nbx-faint">${shown.length}/${total}</span>` : ''}<span class="nbx-acts">${other}${open}</span></div>`
      + (lines ? `<ul class="nbx-list">${shown.map(p => `<li class="nbx-item" data-fam-line="${esc(p.key)}"><p class="nbx-body fam-remind-text">${esc(p.text)}</p><button type="button" class="icon-btn nbx-more" data-fam-more="${esc(p.key)}" aria-label="${esc(`메뉴: ${p.text}`)}" aria-haspopup="true" aria-expanded="false"><span class="more-dots" aria-hidden="true">⋯</span></button></li>`).join('')}</ul>` : '')
      + `<p class="nbx-status" role="status" aria-live="polite" data-fam-status>${esc(status)}</p>`;
  }
  async function save(next) {
    if (!next || !note) return;
    try {
      const {setNoteRemind} = await import('./basket-data.js');
      const saved = await setNoteRemind(note, next, rt);
      if (saved?.metadata && note?.id === saved.id) note = {...note, metadata: saved.metadata, updated_at: saved.updated_at || note.updated_at};
    } catch { /* 본 기록을 못 남기면 다음에 다시 고른다(화면은 그대로) */ }
  }
  async function refresh() {
    const mine = ++run, owner = ws();
    if (!owner) { note = null; picks = []; loaded = false; known = true; paint(); return; }
    let row = null, ok = true;
    try { row = await readRemindNote(rt, spec.kind); } catch { row = null; ok = false; }
    if (mine !== run || owner !== ws()) return;
    // 다시 읽기를 못 했으면 이미 읽은 노트를 그대로 둔다(입력칸이 사라지거나 줄이 지워지지 않게).
    if (!ok && loaded) return;
    note = row; loaded = ok; known = true;
    const got = compute();
    paint(); onRead?.();
    if (got.next) await save({...got.next});
  }
  const look = () => { found = find && note ? remindLines(listDocOf(note)).filter(l => find.hit(l.text)) : []; };
  // 판정을 받아 다시 그리고 맞은 줄 수를 돌려준다. null = 찾기 끝(원래 3줄 그대로).
  function setFind(next) {
    if (!next && !find) return 0;
    find = next || null; look(); paint();
    return found.length;
  }
  function compute() {
    const got = pickToday(note ? remindLines(listDocOf(note)) : [], readRemind(note?.metadata), seoulDateKey());
    picks = got.picks; total = got.total; look();
    return got;
  }
  async function other() {
    if (!note) return;
    const got = pickOther(remindLines(listDocOf(note)), readRemind(note.metadata), seoulDateKey());
    picks = got.picks; total = got.total; status = ''; paint();
    await save(got.next);
  }
  // FORGET-업무메모입력: 입력칸의 글을 업무 노트 맨 위 한 줄로. 같은 글을 두 번 보내지 않게 보내는 동안은 다시 받지 않는다.
  async function add() {
    if (!input || adding) return;
    const text = input.value.trim();
    if (!text) { input.value = ''; input.focus(); return; }
    adding = true; input.setAttribute('aria-busy', 'true');
    let sent = null, failed = false;
    // 업무 노트를 아직 못 읽었으면 먼저 읽는다(있는 업무 노트를 모른 채 새로 만들지 않게). 그래도 못 읽으면 쓰지 않고 알린다.
    if (!loaded) await refresh();
    if (!loaded) failed = true;
    else try { const {addLineHere} = await import('./family-note-send.js'); sent = await addLineHere(rt, {kind: spec.kind, line: listLine(text), anchor: input}); }
    catch { failed = true; }
    adding = false; input.removeAttribute('aria-busy');
    if (failed) { status = `${work ? '업무' : '가족'} 노트에 넣지 못했어요. 다시 해 주세요.`; paint(); }
    else if (sent) {
      if (input.value.trim() === text) input.value = '';
      if (status) { status = ''; paint(); }
    }
    if (input.isConnected) input.focus({preventScroll: true});
  }
  async function openNote() {
    if (!note?.id) return;
    const id = note.id, {openNote: openIt} = await import('./source-open.js');
    await openIt(id, {rt});
  }
  host.addEventListener('click', event => {
    const b = event.target.closest?.('button');
    if (!b || !host.contains(b) || b.disabled) return;
    if (b.dataset.famOther !== undefined) { void other(); return; }
    if (b.dataset.famOpen !== undefined) { void openNote(); return; }
    const key = b.dataset.famMore;
    const line = key && rows().find(p => p.key === key);
    if (line) void openRemindMenu(b, {rt, noteId: note.id, text: line.text, kind: spec.kind, row: b.closest('li'),
      onOpen: () => void openNote(),
      onMoved: () => { status = ''; },
      onUndone: () => { status = ''; },
      onFail: message => { status = message; paint(); }});
  });
  win.addEventListener('kptu:session-changed', () => { run++; note = null; picks = []; found = []; total = 0; status = ''; loaded = false; known = false; if (input) input.value = ''; paint(); });
  // 노트 화면에서 줄을 옮기거나 노트를 고치면 다시 읽는다(family-remind-menu.js가 보냄).
  win.addEventListener(REMIND_CHANGED, () => { if (host.isConnected) void refresh(); });
  paint();
  return {refresh, setFind};
}
