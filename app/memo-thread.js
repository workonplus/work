// S69-94 NOTE-메모통일: 원문 기록 아래 메모 칸(노트·읽을 거리 글·저장한 글이 같은 부품 하나) + 모아 보기 줄 그리기.
// 메모 칸(createMemoThread): 이 칸의 유일한 renderer. 머리 '메모 n' · 시간순 줄(글 · 끝에 작은 꼬리 '날짜 ⋯') · 한 줄 쓰기 칸 + 옆 작은 [남기기](이름 '메모 남기기', S70-06).
//  - MTL1(요청 3959, 시안 docs/design/mockups/memo-row-full-width.html C): 메모 글이 칸 폭을 다 쓴다. 날짜(폰은 + ⋯)는 글 마지막 줄 오른쪽 끝 꼬리.
//    줄 메뉴 [메모 수정]·[복사]·[메모 삭제] = ⋯(좁은 터치 화면만, input-kind.mjs rowDotsShown) · 우클릭·Shift+F10 · 손가락 꾹 누르기(C6, row-menu.js bindRowMenuInput).
//    옛 오른쪽 세로 칸 [수정]·✕는 없앰. 줄 누르기에는 아무 동작도 붙이지 않는다.
//  - 자료는 memo-store.js 목록 하나(서버 표 app_memos). 남기기·고치기·지우기 뒤 그 목록이 바뀌면 이 칸과 모아 보기가 함께 다시 그려진다.
//  - 생각·질문·인용 같은 종류는 없다(옛 댓글의 종류 값은 표에 그대로 두고 화면에서 쓰지 않음). 옛 인용 글이 있는 메모는 그 글을 작게 위에 보인다.
//  - [메모 수정]은 그 줄이 쓰기 칸이 되고 [취소][저장]. [메모 삭제]는 바로 지우고 알림 '메모를 삭제했어요 · [되돌리기]'(같은 글로 다시 남김).
//  - 쓰다 만 글(새 댓글·고치던 댓글)은 이 화면 메모리에만 둔다(원문마다, 기기 저장 없음). 글이 닫혀도(잠김 포함) 같은 원문을 다시 열면 돌아온다. Ctrl+Enter(PC) 저장은 공용 규칙(enter-save.js, 가장 가까운 칸).
//  - 모아 보기에서 이 원문을 열었으면(memo-open.js) 붙을 때 그 메모 줄로 내려가 잠깐 칠한다(reveal). 글 일부에 단 메모(quote)는 본문 속 그 자리가 먼저다
//    (HLJ1, text-highlights.js) — 이 칸은 글 전체 메모와 본문에서 못 찾은 메모만 받는다(memo-reveal.js 두 갈래).
// 모아 보기 줄(memoRowHtml)은 memo-lines.js(MML1 — 밑줄 목록 줄과 같은 공용 줄 부품·⋯ 메뉴). 여기는 칩 줄(memoChipsHtml)만.
import {partStyles} from './part-styles.js';
import {MEMO_LIMITS, memoDraft, memosOf, isAiMemo, AI_MEMO} from './memo-model.mjs';
import {saveAsking, lostText} from './save-guard.mjs';
import {memosNow, memoState, loadMemos, onMemos, leaveMemo, editMemo} from './memo-store.js';
import {takeMemoReveal, onMemoReveal} from './memo-reveal.js';
import {noteLineDate} from './note-tree.mjs';
import {notify} from './small-notice.js';
import {waitInlineHtml} from './wait-state.js';
import {fitAll} from './auto-grow.js';
import {memoBodyHtml, memoPreview} from './memo-body.mjs'; // 요청 4324: 줄바꿈·목록·굵게 그대로 + READ-메모링크(http·https 주소만 링크, 나머지는 글자 그대로)
import {openRowMenu, bindRowMenuInput} from './row-menu.js'; // MTL1: 메모 줄 메뉴(⋯·우클릭·꾹 누르기 같은 메뉴)
import {rowDotsShown} from './input-kind.mjs'; // MTL1: 줄 ⋯는 좁은 터치 화면만(C11 판정 한 곳)
import {copyText} from './copy-text.js';
import {memoTies, withMemoTies, runMemoTies, dropMemo} from './memo-ties.js'; // LINK(요청 4325): 메모의 연결
import {onCounts} from './link-counts.js';

await partStyles('memo-thread');

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
let seq = 0;

// 원문 아래 메모 칸. onChange() = 메모 수가 바뀜(껍데기가 목록 쪽 수만 다시 맞출 때).
export function createMemoThread({onChange = () => {}} = {}) {
  const uid = `memoText${++seq}`;
  let box = null, target = null, busy = false, editing = null, editText = '', editBase = null, reveal = null, flashId = null, flashUntil = 0, waitTimer = 0, waitLeft = 180, wantWrite = false;
  let writeFor = ''; // 지금 쓰기 칸이 어느 원문의 것인가(같은 원문이면 그 요소를 계속 쓴다)
  const drafts = new Map(); // 원문 열쇠 → 쓰던 글(화면 메모리만)
  const edits = new Map(); // 원문 열쇠 → 고치던 댓글 {id, text, base}(칸을 뗄 때 옮겨 두고, 다시 붙으면 꺼낸다 — 바꾼 글자가 있을 때만)
  let backEdit = false; // 꺼내 온 고치기 칸은 스스로 초점을 가져가지 않는다(글을 열 때 폰 자판이 뜨지 않게). 쓰기 시작하면 보통 칸
  const key = () => (target ? `${target.type}:${target.id}` : '');
  const endEdit = () => { editing = null; editText = ''; editBase = null; backEdit = false; };
  const startEdit = m => { editing = m.id; editText = m.body; editBase = m; backEdit = false; };
  function keepEdit() { if (target && editing && editText !== editBase?.body) edits.set(key(), {id: editing, text: editText, base: editBase}); endEdit(); }
  function takeEdit() { const e = edits.get(key()); if (!e) return; edits.delete(key()); editing = e.id; editText = e.text; editBase = e.base; backEdit = true; }
  // [남기기]는 글자가 있을 때만 누를 수 있다(빈 칸·빈칸만이면 흐리게). 저장 중에는 save()가 끈다.
  const canSave = () => { const b = box?.querySelector('[data-cm-save]'), t = box?.querySelector('[data-cm-text]'); if (b && !busy) b.disabled = !(t?.value || '').trim(); };
  const say = text => { const p = box?.querySelector('[data-cm-status]'); if (p) { p.textContent = text; p.hidden = !text; } };
  function rowHtml(m, canEdit) {
    if (editing === m.id) {
      return `<li class="memo-th-row memo-th-editing" data-cm-row="${esc(m.id)}" tabindex="-1"><div class="memo-th-text"><label class="a11y-only" for="${uid}e">댓글 수정</label><textarea id="${uid}e" data-cm-edit-text rows="1" data-autogrow="8" maxlength="${MEMO_LIMITS.body}">${esc(editText)}</textarea><div class="save-row memo-th-actions" data-enter-save="[data-cm-edit-save]"><button type="button" class="secondary" data-cm-edit-cancel>취소</button><button type="button" class="primary" data-cm-edit-save>저장</button></div></div></li>`;
    }
    const edited = m.updated_at && m.created_at && Date.parse(m.updated_at) - Date.parse(m.created_at) > 1000;
    const flash = m.id === flashId && Date.now() < flashUntil ? ' memo-th-flash' : '';
    // MTL1: 꼬리(날짜 · 폰 ⋯)는 글 단락 안 맨 끝 — 오른쪽으로 띄워(memo-thread.css .memo-th-tail) 마지막 줄 끝에 붙고, 자리가 없으면 그 아래 오른쪽.
    const more = dots ? `<button type="button" class="icon-btn memo-th-more" data-cm-more="${esc(m.id)}" aria-label="댓글 메뉴" aria-haspopup="true"><span class="more-dots" aria-hidden="true">⋯</span></button>` : '';
    return `<li class="memo-th-row${flash}" data-cm-row="${esc(m.id)}" tabindex="0"><div class="memo-th-text">${m.quote ? `<q class="memo-th-quote">${esc(m.quote)}</q>` : ''}${memoBodyHtml(m.body, esc, {tail: `<span class="memo-th-tail">${isAiMemo(m) ? `<b class="memo-ai" title="AI가 쓴 댓글">${AI_MEMO}</b>` : ''}<time datetime="${esc(m.created_at || '')}">${esc(noteLineDate(m.created_at))}${edited ? ' · 수정됨' : ''}</time><span class="memo-th-ties" data-cm-ties>${tiesText(m)}</span>${more}</span>`})}</div></li>`;
  }
  const tiesText = m => { const n = memoTies(m); return n ? `연결 ${n}` : ''; };
  // 연결 수는 뒤에 온다: 줄을 다시 그리지 않고 그 글자만(쓰던 글·초점 그대로).
  function paintTies() { for (const el of box?.querySelectorAll('[data-cm-ties]') || []) { const id = el.closest('[data-cm-row]')?.dataset.cmRow, t = tiesText(memosNow().find(m => m.id === id)); if (el.textContent !== t) el.textContent = t; } }
  // 파일 창 머리 아래 '메모 한 줄'(설계 9-2): 그 파일의 최근 메모 첫 줄 + [수정], 없으면 '메모 없음' + [+ 메모]. 누르면 아래 메모 칸에서 쓴다(저장 길은 하나).
  let lineBox = null;
  function paintLine() {
    if (!lineBox || !target) return;
    const st = memoState(), last = st.loaded ? memosOf(memosNow(), target.type, target.id).at(-1) : null, ok = st.loaded && st.ready && !st.legacy;
    lineBox.innerHTML = !st.loaded ? '' : `<span class="memo-th-line-text">${last ? esc(memoPreview(last.body)) : '댓글 없음'}</span>${ok ? `<button type="button" class="row-act" data-cm-line="${last ? esc(last.id) : ''}">${last ? '수정' : '+ 댓글'}</button>` : ''}`;
  }
  function onLine(e) {
    const b = e.target.closest?.('[data-cm-line]'); if (!b || busy) return;
    const m = memosNow().find(x => x.id === b.dataset.cmLine);
    if (m && editing !== m.id) { startEdit(m); paint(); }
    const field = box?.querySelector(m ? '[data-cm-edit-text]' : '[data-cm-text]'); if (!field) return;
    field.focus({preventScroll: true}); field.scrollIntoView({block: 'nearest', behavior: 'instant'});
    if (!m) field.classList.add('memo-th-open');
  }
  let dots = false; // 이번에 그리는 줄에 ⋯를 그리나(paint마다 한 번 묻는다 — 그려진 줄은 그대로, U 화면 한 번에 그리기)
  // MTL1 줄 메뉴: ⋯·우클릭·Shift+F10·꾹 누르기가 모두 이것 하나(같은 항목·같은 순서). 옛 메모(legacy)는 고칠 수 없어 [메모 수정]이 없다.
  function openMemoMenu(row, {at = null, trigger = null} = {}) {
    const id = row?.dataset?.cmRow, m = id && memosNow().find(x => x.id === id);
    if (!m || busy || editing) return false;
    const items = withMemoTies([!memoState().legacy && {id: 'edit', label: '댓글 수정'}, {id: 'copy', label: '복사'}, {id: 'delete', label: '댓글 삭제', last: true}], m);
    return openRowMenu(trigger || row, {key: `memo-th:${id}`, label: '댓글', items, at, row, run: key => {
      if (key === 'edit') { startEdit(m); paint(); }
      else if (key === 'copy') void copyText(m.body || '').then(ok => notify(ok ? '복사했어요' : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false}));
      else if (key === 'delete') void remove(m.id);
      else runMemoTies(key, m, trigger?.isConnected ? trigger : row);
    }});
  }
  let openOff = false; // 남긴 직후 다시 그릴 때 쓰기 칸을 한 줄로(아래 paint·save)
  function paint() {
    if (!box || !target) return;
    paintLine();
    const st = memoState();
    if (!st.loaded) { box.innerHTML = `<p class="memo-th-head">댓글</p>${waitInlineHtml()}`; return; }
    if (!st.ready) { box.innerHTML = `<p class="memo-th-head">댓글</p><p class="memo-th-wait" data-cm-wait>${st.missing ? '댓글은 준비 중이에요.' : '댓글을 읽지 못했어요.'}</p>`; return; }
    const rows = memosOf(memosNow(), target.type, target.id);
    if (backEdit && !rows.some(m => m.id === editing)) endEdit(); // 떠나 있는 동안 지워진 댓글
    const canWrite = !st.legacy || target.type === 'note', canEdit = !st.legacy;
    const keepFocus = writeFor === key() && box.contains(document.activeElement) && document.activeElement.matches?.('[data-cm-text]');
    // 누른 쓰기 칸(.memo-th-open)은 메모 목록이 늦게 와 다시 그려도 큰 채로. 남긴 직후(save가 openOff를 켬)만 한 줄로 돌아간다.
    const keepOpen = !openOff && !!box.querySelector('[data-cm-text].memo-th-open');
    openOff = false;
    dots = rowDotsShown({holdMenu: true});
    const top = `<div class="memo-th-head"><span data-cm-count>댓글 ${rows.length}</span></div>${rows.length ? `<ol class="memo-th-list" data-cm-list>${rows.map(m => rowHtml(m, canEdit)).join('')}</ol>` : ''}`;
    // 같은 원문을 다시 그릴 때 쓰기 칸은 그 요소를 그대로 둔다(머리·메모 줄만 갈아 끼움): 늦게 온 답으로 다시 그려도 초점·커서·한글 조합·누르던 것이 끊기지 않는다.
    const write = canWrite && writeFor === key() ? box.querySelector('[data-cm-write]') : null;
    if (write) {
      while (write.previousSibling) write.previousSibling.remove();
      write.insertAdjacentHTML('beforebegin', top);
    } else box.innerHTML = `${top}${canWrite
      ? `<div class="memo-th-write" data-cm-write data-enter-save="[data-cm-save]"><label class="a11y-only" for="${uid}">댓글 남기기</label><div class="memo-th-line"><textarea id="${uid}" data-cm-text rows="1" data-autogrow="5" maxlength="${MEMO_LIMITS.body}" placeholder="댓글 남기기…"></textarea><button type="button" class="secondary memo-th-save" data-cm-save aria-label="댓글 남기기" disabled>남기기</button></div><p class="memo-th-status" data-cm-status role="status" hidden></p></div>`
      : '<p class="memo-th-wait" data-cm-wait>댓글은 준비 중이에요.</p>'}`;
    writeFor = canWrite ? key() : '';
    const ta = box.querySelector('[data-cm-text]'), text = drafts.get(key()) || '';
    if (ta) { if (ta.value !== text) ta.value = text; ta.classList.toggle('memo-th-open', keepOpen); canSave(); if (keepFocus && document.activeElement !== ta) ta.focus({preventScroll: true}); }
    fitAll(box); // 쓰던 글·고치는 글이 있으면 열자마자 그만큼(없으면 한 줄)
    if (editing && !backEdit) box.querySelector('[data-cm-edit-text]')?.focus({preventScroll: true});
    if (wantWrite) focusWrite();
    showReveal();
  }
  // NMR1: [메모] 아이콘으로 연 칸은 쓰기 칸에 바로 커서. 목록이 아직 안 왔으면 쓰기 칸이 그려질 때 한 번.
  function focusWrite() { const ta = box?.querySelector('[data-cm-text]'); if (ta) { wantWrite = false; ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
  // 모아 보기에서 연 메모: 줄이 그려지고 화면에 보이면 그 줄로 내려가 잠깐 칠한다(한 번). 칸을 다시 그려도 칠한 동안은 그대로(flashUntil).
  // 화면이 아직 숨어 있으면(화면 옮기는 중) 다음 그리기까지 기다린다.
  function showReveal() {
    if (!reveal || !box) return;
    const row = box.querySelector(`[data-cm-row="${CSS.escape(reveal)}"]`);
    if (!row) { if (memoState().loaded && !memosNow().some(m => m.id === reveal)) reveal = null; return; }
    // S69-95: 원문 창이 아직 숨어 있으면(창을 채운 뒤에 띄우는 보고 창·자료 창) 몇 프레임 뒤 다시 본다(약 3초까지).
    if (!row.getClientRects().length) { if (!waitTimer && waitLeft-- > 0) waitTimer = requestAnimationFrame(() => { waitTimer = 0; showReveal(); }); return; }
    waitLeft = 180;
    const id = reveal;
    reveal = null; flashId = id; flashUntil = Date.now() + 2400;
    row.classList.add('memo-th-flash');
    requestAnimationFrame(() => {
      const now = box?.querySelector(`[data-cm-row="${CSS.escape(id)}"]`);
      if (!now) return;
      now.scrollIntoView({block: 'center', behavior: 'instant'});
      now.focus({preventScroll: true});
    });
    setTimeout(() => { if (flashId !== id) return; flashId = null; box?.querySelector(`[data-cm-row="${CSS.escape(id)}"]`)?.classList.remove('memo-th-flash'); }, 2400);
  }
  async function save() {
    if (busy || !target) return;
    let body;
    try { body = memoDraft(drafts.get(key())); } catch (e) { say(e.message); return; }
    const t = target, k = key(); busy = true; say('');
    const button = box?.querySelector('[data-cm-save]'); if (button) button.disabled = true;
    try {
      await leaveMemo(t, body);
      drafts.delete(k);
      openOff = true; onChange(); paint();
      box?.querySelector('[data-cm-text]')?.focus({preventScroll: true});
    } catch { if (key() === k) { say('댓글을 저장하지 못했어요. 다시 눌러 주세요.'); if (button) button.disabled = false; } }
    finally { busy = false; }
  }
  async function saveEdit() {
    if (busy || !editing) return;
    let body;
    try { body = memoDraft(editText); } catch (e) { notify(e.message, {error: true, record: false}); return; }
    const id = editing, k = key(); busy = true;
    // 앱 점검 03: 고치는 사이 다른 곳에서 바뀐 메모면 묻는다. 아니오·실패면 고치던 칸과 글이 그대로 남는다.
    const button = () => box?.querySelector('[data-cm-edit-save]') || null;
    try { await saveAsking(base => editMemo(id, body, base), editBase, button, () => editing === id); if (editing === id) endEdit(); if (edits.get(k)?.id === id) edits.delete(k); paint(); box?.querySelector(`[data-cm-row="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); }
    catch (e) { notify(['note_changed', 'note_missing'].includes(e?.code) ? (editing === id || edits.get(k)?.id === id ? e.message : lostText(e)) : '댓글을 수정하지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); }
    finally { busy = false; }
  }
  async function remove(id) {
    if (busy) return;
    busy = true;
    try {
      if (!await dropMemo(memosNow().find(m => m.id === id), {onRestored: onChange})) return;
      if (editing === id) endEdit();
      onChange(); paint();
    } finally { busy = false; }
  }
  function onClick(e) {
    // READ-메모링크: 메모 글 속 주소는 링크만 열린다(브라우저가 새 탭으로). 위쪽 줄·목록의 누르기 동작으로 번지지 않게 막는다.
    if (e.target.closest?.('a.memo-th-link')) { e.stopPropagation(); return; }
    const b = e.target.closest('button'); if (!b || b.disabled || !box?.contains(b)) return;
    e.stopPropagation();
    if (b.hasAttribute('data-cm-save')) void save();
    else if (b.hasAttribute('data-cm-more')) openMemoMenu(b.closest('[data-cm-row]'), {trigger: b});
    else if (b.hasAttribute('data-cm-edit-cancel')) { const id = editing; endEdit(); paint(); if (id) box?.querySelector(`[data-cm-row="${CSS.escape(id)}"]`)?.focus({preventScroll: true}); }
    else if (b.hasAttribute('data-cm-edit-save')) void saveEdit();
  }
  // S70-40b(reading-screens.md 5절 ④ (가)): 비어 있는 쓰기 칸은 한 줄, 누르면 세 줄 높이로 커진다(memo-thread.css .memo-th-open).
  // 남기면 칸을 새로 그려 다시 한 줄(초점은 그대로). 글이 길면 auto-grow.js가 5줄까지.
  function onPress(e) { if (e.target.matches?.('[data-cm-text]')) e.target.classList.add('memo-th-open'); }
  function onInput(e) {
    if (e.target.matches('[data-cm-text]')) { drafts.set(key(), e.target.value); say(''); canSave(); }
    else if (e.target.matches('[data-cm-edit-text]')) { editText = e.target.value; backEdit = false; }
  }
  const offTies = onCounts(() => { if (box?.isConnected) paintTies(); });
  const off = onMemos(() => { if (box?.isConnected && !busy) paint(); });
  // HLJ1: 글 전체 메모 요청이 뒤에 왔거나(같은 화면 안에서 연 경우) 본문에서 못 찾은 메모가 이 칸으로 넘어왔으면, 붙어 보이는 칸이 그 줄로 내려간다.
  const offReveal = onMemoReveal(() => {
    if (!box?.isConnected || !target || !box.getClientRects().length) return;
    const want = takeMemoReveal(target.type, target.id);
    if (want) { reveal = want; waitLeft = 180; showReveal(); }
  });
  let unbindMenu = () => {};
  function detach() { keepEdit(); box?.removeEventListener('click', onClick); box?.removeEventListener('input', onInput); box?.removeEventListener('pointerdown', onPress); unbindMenu(); unbindMenu = () => {}; lineBox?.removeEventListener('click', onLine); lineBox = null; box = null; target = null; writeFor = ''; }
  return {
    // 원문을 그릴 때마다 칸을 받는다. 같은 원문이면 쓰던 글은 그대로. target = {type, id, title}.
    // line = 그 메모 한 줄을 따로 보일 칸(파일 창).
    attach(nextBox, nextTarget, {line = null} = {}) {
      const same = box === nextBox && target && nextTarget && target.type === nextTarget.type && target.id === nextTarget.id;
      if (!same) detach();
      box = nextBox; target = nextTarget ? {...nextTarget} : null;
      if (!box || !target) return;
      if (!same) takeEdit();
      const want = takeMemoReveal(target.type, target.id);
      if (want) { reveal = want; waitLeft = 180; }
      if (!same) {
        box.addEventListener('click', onClick); box.addEventListener('input', onInput); box.addEventListener('pointerdown', onPress);
        // 줄 우클릭·Shift+F10·꾹 누르기 = 그 메모 줄 메뉴. 글 속 링크·⋯ 위는 받지 않는다(링크는 기기 기본, ⋯는 위 onClick).
        unbindMenu = bindRowMenuInput(box, {item: '.memo-th-row[data-cm-row]:not(.memo-th-editing)', skip: 'a.memo-th-link,[data-cm-more]', open: (row, at) => openMemoMenu(row, {at})});
      }
      if (line && line !== lineBox) { lineBox = line; line.addEventListener('click', onLine); }
      if (!memoState().loaded) void loadMemos();
      paint();
    },
    paint,
    // 모아 보기에서 같은 화면 안 원문을 열 때(이미 붙은 칸): 그 메모로.
    reveal(id) { reveal = id || null; showReveal(); },
    write(on = true) { wantWrite = !!on; if (on) focusWrite(); },
    detach,
    hasDraft: () => !!(box && target && String(drafts.get(key()) || '').trim()),
    reset() { detach(); drafts.clear(); edits.clear(); busy = false; reveal = null; },
    destroy() { this.reset(); off(); offTies(); offReveal(); },
  };
}

// 모아 보기 칩(출처 묶음) 줄. NOTE-밑줄탭: 칩마다 개수(groups[].count — '전체 3'), 노트 [밑줄] 보기도 같은 꼴(attr = 'data-hl-group').
export const memoChipsHtml = (groups, current, {attr = 'data-memo-group'} = {}) => groups.map(g => `<button type="button" class="ds-chip nt-chip" ${attr}="${esc(g.key)}" aria-pressed="${(current || '') === g.key}">${esc(g.label)}${g.count === undefined ? '' : ` <span class="nt-num">${esc(g.count)}</span>`}</button>`).join('');

// S69-95 NOTE-메모넓히기: 다시 그려지는 목록 안 원문마다(텔레그램 소식 줄처럼 펼친 것만) 메모 칸을 끼우는 손잡이. 같은 메모 칸 부품(createMemoThread)을
// 원문마다 하나씩 두고, 칸 요소는 다시 그려도 같은 것을 끼운다(쓰던 글·초점 유지). 목록이 그 자리를 더는 그리지 않으면 그 칸을 버린다.
// 자리: memoSlotHtml(type, id) — 부르는 화면이 원문 아래에 그린다. 끼우기: mount(root, key → {type, id, title}|null).
export const memoSlotHtml = (type, id, cls = '') => `<section class="memo-slot${cls ? ` ${esc(cls)}` : ''}" data-memo-slot="${esc(type)}:${esc(id)}" aria-label="댓글"></section>`;
export function createMemoSlots({cls = ''} = {}) {
  const slots = new Map(); // 'type:id' → {host, thread}
  return {
    mount(root, targetOf) {
      if (!root) return;
      for (const spot of root.querySelectorAll('[data-memo-slot]')) {
        const key = spot.dataset.memoSlot, t = targetOf(key);
        if (!t) { spot.remove(); continue; }
        let s = slots.get(key);
        if (!s) {
          const host = document.createElement('section');
          host.className = `memo-th${cls ? ` ${cls}` : ''}`; host.dataset.memoHost = key; host.setAttribute('aria-label', '댓글');
          s = {host, thread: createMemoThread()}; slots.set(key, s);
        }
        // 칸을 옮기면 브라우저가 초점을 놓는다: 쓰던 칸이면 같은 자리(커서 그대로)로 돌려준다.
        const a = s.host.contains(document.activeElement) ? document.activeElement : null, at = a && 'selectionStart' in a ? [a.selectionStart, a.selectionEnd] : null;
        spot.replaceWith(s.host);
        s.thread.attach(s.host, t);
        if (a?.isConnected && document.activeElement !== a) { a.focus({preventScroll: true}); if (at) try { a.setSelectionRange(...at); } catch { /* 고를 수 없는 칸 */ } }
      }
      for (const [key, s] of slots) if (!s.host.isConnected) { s.thread.destroy(); slots.delete(key); }
    },
    has: key => slots.has(key),
    reset() { for (const s of slots.values()) s.thread.destroy(); slots.clear(); },
  };
}
