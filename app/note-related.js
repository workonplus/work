// S69-98 NOTE-에버노트 ⑦ 관련 노트(사용자 11/25 "좋아 모두 다 넣어!"): 노트 읽기 화면 아래 한 칸 — 비슷한 노트(이미 읽은 노트 목록에서, 기기 밖으로
// 나가지 않음)와 자료(기존 전체 검색 RPC app_search_records, owner RLS, 대표 낱말 하나로 한 번 — 같은 노트는 이 로그인 동안 다시 묻지 않음).
// AI를 부르지 않는다. 접을 수 있는 <details>(기본 펼침 — 사진만 있는 노트는 기본 접힘, 펼침 여부는 종류마다 이 화면 메모리에만). 줄을 누르면 그 노트·자료를 연다.
// 이 칸의 그리기 주인은 이 모듈 하나(paintRelated)다. 계산은 note-related-model.mjs.
// NOTE-관련숨기기(요청 3639번 ③ 가안, 사용자 결정 2026-12-11, 시안 docs/design/approved/note-related-dismiss.html): 줄마다 ✕ — 누르면 이 노트의 관련 칸에서만
// 그 줄을 뺀다(노트·자료 자체는 그대로, 다른 노트 추천도 그대로). 뺀 기록은 서버 표(note-related-hidden-data.js), 알림 '추천에서 뺐어요 [되돌리기]'(공용 small-notice).
// 뺀 기록을 받은 뒤에 한 번 그린다(뺀 줄이 잠깐 보였다 사라지지 않게). 표가 없는 서버(적용 전)는 ✕ 없이 지금처럼 그린다.
import {relatedNotes, docQuery, docRows, hideKey, hiddenSet, docAsk} from './note-related-model.mjs';
import {readRelatedHidden, addRelatedHidden, removeRelatedHidden} from './note-related-hidden-data.js';
import {notify} from './small-notice.js';
import {backlinks} from './note-link-model.mjs'; // S69-98 ⑧ '이 노트를 가리키는 노트' 한 줄도 이 칸이 그린다
import {searchRecords} from './global-search-data.js';
import {iconNode} from './tree-icons.js';
import {chevHtml} from './fold-chevron.mjs'; // 사이트 공용 접기 꺾쇠(열린 details면 저절로 뒤집힘)

const docCache = new Map(); // `${scope}|${noteId}|${word}|${per}` → Promise<검색 답 groups>
// 뺀 줄 기록: 로그인(scope)마다 한 번 읽어 이 화면 메모리에 둔다. {ready, set}. 받은 값은 done에 바로 꺼낼 수 있게 둔다(두 번째 노트부터는 바로 그림).
const hiddenAsk = new Map(), hiddenDone = new Map();
function hiddenFor(scope) {
  if (!hiddenAsk.has(scope)) hiddenAsk.set(scope, readRelatedHidden().then(r => { const v = {ready: r.ready, set: hiddenSet(r.rows)}; hiddenDone.set(scope, v); return v; }));
  return hiddenAsk.get(scope);
}
// 접힘 기억(이 화면 메모리만): 종류마다 하나. 'note' = 보통 노트(처음 펼침), 'photo' = 사진만 있는 노트(NOTE-사진만보기 ④, 처음 접힘).
const FOLD_START = {note: false, photo: true};
let folded = {...FOLD_START};
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
function docsFor(note, scope, set) {
  const word = docQuery(note);
  if (!word) return Promise.resolve([]);
  const per = docAsk(note.id, set), key = `${scope}|${note.id}|${word}|${per}`;
  if (!docCache.has(key)) docCache.set(key, searchRecords(word, {kind: 'document', per}).then(r => r.groups).catch(() => { docCache.delete(key); return null; }));
  return docCache.get(key).then(groups => (groups ? docRows(groups, word, undefined, id => set.has(hideKey(note.id, 'document', id))) : []));
}
export function resetRelated() { docCache.clear(); hiddenAsk.clear(); hiddenDone.clear(); folded = {...FOLD_START}; }
globalThis.window?.addEventListener?.('kptu:session-changed', resetRelated);

/**
 * host: 노트 읽기 화면의 [data-note-related] 칸. note: 열린 노트. notes: 노트 목록(이미 읽은 것).
 * opts: {tagsOf, folderOf, hidden(note)=잠긴 노트, titleOf, scope, isCurrent(), openNote(id), openDocument(id), fold('note'|'photo' — 접힘 기억 종류)}
 */
export function paintRelated(host, note, notes, {tagsOf, folderOf, hidden = () => false, titleOf, scope = '', isCurrent = () => true, openNote, openDocument, fold = 'note', tied = new Set()} = {}) {
  const kind = Object.hasOwn(FOLD_START, fold) ? fold : 'note';
  if (!host) return;
  const locked = hidden(note);
  // LINK-서로연결(요청 4325): 사람이 이은 것('연결' 줄)은 '가리키는 노트'·'관련'에 다시 보이지 않는다(같은 짝은 한 번).
  const linked = (k, id) => tied.has(`${k}:${String(id).toLowerCase()}`);
  const back = locked ? [] : backlinks(note.id, notes, {hidden, titleOf}).filter(b => !linked('note', b.id));
  let state = {ready: false, set: new Set()}, docs = [];
  const skipped = (k, id) => linked(k, id) || state.set.has(hideKey(note.id, k, id));
  // focusAt: ✕로 뺀 뒤 키보드 초점을 둘 줄 차례(그 자리의 다음 줄 ✕, 없으면 '관련' 머리).
  // 다 그린 뒤 알린다: 연결 줄의 [비슷한 것 찾기](link-similar.js)가 여기 보이는 기록을 자기 칸에서 뺀다.
  const draw = (focusAt = -1) => { paintNow(focusAt); if (isCurrent()) window.dispatchEvent(new CustomEvent('kptu:note-related-drawn')); };
  const paintNow = (focusAt = -1) => {
    if (!isCurrent()) return;
    const rows = locked ? [] : relatedNotes(note, notes, {tagsOf, folderOf, hidden, titleOf, skip: id => skipped('note', id)});
    const all = [...rows.map(r => ({...r, kind: 'note'})), ...docs.filter(d => !skipped('document', d.id)).map(d => ({...d, kind: 'document'}))];
    if (!all.length && !back.length) { host.hidden = true; host.replaceChildren(); return; }
    // ⑧ 이 노트를 가리키는 노트: 한 줄(제목 단추들), 접지 않는다.
    const parts = [];
    if (back.length) {
      const line = el('p', 'note-linkedby'); line.dataset.noteLinkedby = '';
      line.append(el('span', 'note-linkedby-label', '가리키는 노트'));
      for (const b of back) {
        const btn = el('button', 'note-linkedby-link', b.title); btn.type = 'button'; btn.dataset.noteLinkedbyId = b.id;
        btn.addEventListener('click', () => openNote?.(b.id));
        line.append(btn);
      }
      parts.push(line);
    }
    if (!all.length) { host.replaceChildren(...parts); host.hidden = false; return; }
    const box = el('details', 'note-rel'); box.open = !folded[kind];
    box.addEventListener('toggle', () => { folded[kind] = !box.open; window.dispatchEvent(new CustomEvent('kptu:note-related-drawn')); });
    const sum = el('summary', 'note-rel-sum'); sum.append(el('span', 'note-rel-title', '관련'), el('span', 'note-rel-count', String(all.length))); sum.insertAdjacentHTML('beforeend', chevHtml(false));
    const list = el('ul', 'note-rel-list');
    for (const r of all) {
      const li = el('li', 'note-rel-item'), b = el('button', 'note-rel-row'); b.type = 'button';
      b.dataset.noteRel = r.kind; b.dataset.noteRelId = r.id;
      b.append(iconNode(r.kind === 'note' ? 'doc' : 'clip', {className: 'note-rel-ico'}), el('span', 'note-rel-name', r.title));
      if (r.why) b.append(el('small', 'note-rel-why', r.why));
      b.addEventListener('click', () => (r.kind === 'note' ? openNote : openDocument)?.(r.id));
      li.append(b);
      if (state.ready) {
        const x = el('button', 'note-rel-x'); x.type = 'button'; x.dataset.noteRelHide = r.kind; x.dataset.noteRelHideId = r.id;
        x.setAttribute('aria-label', `추천에서 빼기: ${r.title}`); x.title = '이 노트의 추천에서 빼기';
        x.textContent = '✕';
        x.addEventListener('click', event => { event.stopPropagation(); void dismiss(r, all.indexOf(r)); });
        li.append(x);
      }
      list.append(li);
    }
    box.append(sum, list);
    host.replaceChildren(...parts, box); host.hidden = false;
    if (focusAt >= 0) (list.querySelectorAll('[data-note-rel-hide]')[focusAt] || sum).focus({preventScroll: true});
  };
  const fetchDocs = () => docsFor(note, scope, state.set).then(got => { docs = got; if (isCurrent()) draw(); });
  // ✕: 화면에서 바로 빼고(다음 후보가 올라옴) 서버에 한 줄 넣는다. 실패하면 되돌려 그리고 알린다. [되돌리기]·Ctrl+Z = 서버 줄 지우고 다시 그림.
  async function dismiss(r, at) {
    const key = hideKey(note.id, r.kind, r.id);
    if (state.set.has(key)) return;
    state.set.add(key); draw(at);
    if (r.kind === 'document') void fetchDocs();
    const restore = () => { state.set.delete(key); if (isCurrent()) { draw(); if (r.kind === 'document') void fetchDocs(); } };
    try { await addRelatedHidden(note.id, r.kind, r.id); }
    catch { restore(); notify('추천에서 빼지 못했어요. 잠시 뒤 다시 해 주세요.', {error: true}); return; }
    notify('추천에서 뺐어요', {label: '추천 빼기', undo: async () => {
      await removeRelatedHidden(note.id, r.kind, r.id);
      restore(); return true;
    }, redo: async () => {
      await addRelatedHidden(note.id, r.kind, r.id);
      state.set.add(key); if (isCurrent()) { draw(); if (r.kind === 'document') void fetchDocs(); } return true;
    }});
  }
  const start = got => {
    state = got;
    draw();
    if (!locked) void fetchDocs();
  };
  // 뺀 기록을 이미 받았으면 바로 그리고, 처음이면 받은 뒤에 한 번 그린다(그동안 앞 노트의 칸은 비워 둔다).
  const done = hiddenDone.get(scope);
  if (done) return start(done);
  host.hidden = true; host.replaceChildren();
  void hiddenFor(scope).then(got => { if (isCurrent()) start(got); });
}
