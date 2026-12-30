// 업무 자료 첫 열기를 1초 안에(요청 5422). 자료 목록은 수천 줄(여러 쪽·몇 MB)이라 다 받은 뒤에야 첫 그림을 그렸다. 메뉴를 눌러 처음 열 때(폴더 묶기의 맨 위)만,
// 그 화면에 실제로 보이는 것 — 폴더 줄·폴더 밖 자료·최근 올린 파일 — 을 먼저 물어 그리고, 전체 목록은 그 뒤에 이어 받아 한 번 더 그린다.
// - 덜 온 것을 전부로 보이지 않는다: 폴더 옆 개수는 비워 두고, 펼친 폴더 안은 '불러오는 중' 줄이다. 찾기·거르기는 다 올 때까지 기다림을 보인다.
//   고르기·끌기·이름 바꾸기·메뉴는 다 온 뒤에 된다(holdPresses — 그 사이 누른 것은 버리지 않고 다 오면 그 자리에 다시 누른다).
// - 줄 자리는 다 온 뒤와 같다: 폴더 목록은 처음부터 전부이고, 폴더 밖 줄이 있는지·최근 줄이 무엇인지 확실할 때만 먼저 그린다. 확실하지 않으면(null) 전처럼 다 받은 뒤 한 번에 그린다.
// - 미리 열기(open-ahead.mjs)도 이 몫만 받아 숨은 칸에 그려 둔다(요청 4954): 처음 누르면 그 그림이 바로 보이고, 전체 목록은 그때부터 받는다(waitForNeed) — 업무 자료를 열지 않은 켜기는 전체를 받지 않는다.
//   다른 화면이 업무 자료의 기능만 쓰려고 부를 때는 이 읽기를 보내지 않는다(전처럼 전체).
// DOM은 holdPresses만 쓴다(나머지는 node --test로 시험).
import {DOCUMENT_LIST_FIELDS, DOCUMENT_ORDER} from './report-list-read.js';
import {groupReportPhotos} from './report-photos-model.mjs';

export const LOOSE_MAX = 200, RECENT_MAX = 80;
const LINK = 'app_library_folder_items';
// 폴더 연결(표 app_library_folder_items, 자료마다 많아야 하나)을 함께 받는다. 폴더 밖 = 연결이 없는 자료. 둘 다 지금 표의 주인 전용 규칙(RLS) 그대로 읽는다.
export const firstPath = (ws, kind) => `/rest/v1/app_documents?workspace_id=eq.${encodeURIComponent(ws)}&select=${DOCUMENT_LIST_FIELDS},${LINK}(folder_id)`
  + (kind === 'loose' ? `&${LINK}=is.null&${DOCUMENT_ORDER},id.asc&limit=${LOOSE_MAX}` : `&order=created_at.desc,id.asc&limit=${RECENT_MAX}`);
const linkOf = row => { const v = Array.isArray(row[LINK]) ? row[LINK][0] : row[LINK]; return v?.folder_id || null; };
const plain = row => { const out = {...row}; delete out[LINK]; return out; };
/** 두 답 → {loose, recent, items, recentAll} 또는 null(이 서버가 조건을 모르거나, 폴더 밖이 한 쪽을 넘거나, 자료가 없음). */
export function firstDocs(loose, recent) {
  const known = rows => Array.isArray(rows) && rows.every(row => row && Object.hasOwn(row, LINK));
  if (!known(loose) || !known(recent) || !recent.length || loose.length >= LOOSE_MAX || loose.some(linkOf)) return null;
  const items = recent.filter(linkOf).map(row => ({document_id: row.id, folder_id: linkOf(row)}));
  // 두 물음 사이에 옮겨진 자료(한쪽은 폴더 밖, 한쪽은 폴더 안)가 있으면 먼저 그리지 않는다.
  const out = new Set(loose.map(row => row.id));
  if (recent.some(row => !!linkOf(row) === out.has(row.id))) return null;
  return {loose: loose.map(plain), recent: recent.map(plain), items, recentAll: recent.length < RECENT_MAX};
}
export const readFirstDocs = (api, ws) => Promise.all(['loose', 'recent'].map(kind => api(firstPath(ws, kind)))).then(got => firstDocs(...got), () => null);
// 사업 보고에 붙은 사진은 보고마다 한 묶음으로 접힌다. 보고 제목은 아직 모르지만 접힌 줄은 [사진 n] 안에만 있어 보이지 않는다 — 접기만 같게 한다.
export const stubMeetings = docs => new Map([...groupReportPhotos((docs || []).filter(d => d?.meeting_id && d.file_id)).keys()].map(id => [id, {id}]));
/** 나무의 폴더·'폴더 밖' 마디에 '안을 아직 다 모름'을 적는다(개수 빈칸·펼치면 기다림 줄, 못 받았으면('failed') 실패 줄 — library-tree.js·library-two-pane.js가 읽는다). */
export function markPart(tree, failed = false) { for (const n of tree) { n.part = failed ? 'failed' : true; markPart(n.children, failed); } return tree; }

/** 전체 목록을 필요할 때까지 미루는 문. wait() = now()가 불릴 때 풀리는 약속. 미루는 중이 아니면 now()는 아무것도 하지 않는다. */
export function waitForNeed() {
  let go = null;
  return {wait: () => new Promise(done => { go = done; }), now: () => { const run = go; go = null; run?.(); }};
}

// ---- 다 올 때까지 누름 맡아 두기 ----
const AREA = '#libraryView,#libraryGroupBy,#libraryCategoryPick';
// 바로 되는 것: 폴더 펼치기·접기(안은 기다림 줄)·칸 정렬 고르기, 그리고 다른 화면으로 가기(폰은 [업무 자료|드라이브|사진] 줄이 이 화면 안에 있다).
const NOW = '[data-menu-sub-tabs] *,[data-view],[data-goto],[data-lu-nav],[data-lu-nav-tog],[data-lu-node]>summary,[data-lu-pane-sort]';
const NEVER = '[data-lu-nav-more],[data-lu-node-menu]';
const ATTRS = ['data-lu-menu', 'data-lu-node-menu', 'data-lu-nav-more', 'data-lu-recent', 'data-lu-recent-open', 'data-lu-photos', 'data-lu-document', 'data-lu-note', 'data-lu-more', 'data-lu-nav', 'data-lu-recent-more', 'data-lu-recent-fold', 'data-lu-recent-photos', 'data-lu-trash', 'data-lu-pane-up', 'data-lu-pane-go', 'data-lu-head-menu'];
const KEYS = new Set(['Enter', ' ', 'F2', 'F5', 'F6', 'Delete', 'Backspace', 'ContextMenu']);
const locate = el => {
  for (const name of ATTRS) {
    const at = el.closest(`[${name}]`); if (!at) continue;
    const pane = at.closest('[data-lu-pane-i]'), scope = pane ? `[data-lu-pane-i="${pane.dataset.luPaneI}"] ` : at.closest('#libraryFolderNav') ? '#libraryFolderNav ' : '';
    return `${scope}[${name}="${CSS.escape(at.getAttribute(name))}"]`;
  }
  return '';
};
/** 붙들기를 시작한다. 돌려준 함수 = 다 왔을 때(true면 맡아 둔 마지막 누름을 다시 누름, false면 버림). */
export function holdPresses({win = window, here = () => true} = {}) {
  const doc = win.document; let last = null;
  const inArea = t => t instanceof win.Element && here() && t.closest(AREA);
  const stop = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const free = t => !!t.closest(NOW) && !t.closest(NEVER);
  const keep = (e, type) => { const el = e.target; last = {type, el, find: locate(el), x: e.clientX, y: e.clientY}; stop(e); };
  const on = {
    click: e => { if (inArea(e.target) && !free(e.target)) keep(e, 'click'); },
    contextmenu: e => { if (inArea(e.target)) keep(e, 'contextmenu'); },
    dragstart: e => { if (inArea(e.target)) stop(e); },
    // 꾹 누르기 고르기·사각형 고르기·밀기·끌기는 모두 눌린 때부터 센다 — 시작을 막으면 시작되지 않는다(누름 click은 그대로 온다).
    pointerdown: e => { if (inArea(e.target)) e.stopImmediatePropagation(); },
    touchstart: e => { if (inArea(e.target)) e.stopImmediatePropagation(); },
    mousedown: e => { if (inArea(e.target) && e.target.closest('select') && !free(e.target)) stop(e); else if (inArea(e.target)) e.stopImmediatePropagation(); },
    keydown: e => {
      const t = e.target;
      if (!here() || !(t === doc.body || inArea(t)) || doc.querySelector('.modal:not(.hidden),dialog[open]')) return;
      const all = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a';
      if (!all && (!KEYS.has(e.key) || e.ctrlKey || e.metaKey || e.altKey)) return;
      if ((e.key === 'Enter' || e.key === ' ') && (t === doc.body || free(t))) return;
      if (e.key === 'Enter' || e.key === ' ') { keep(e, 'click'); return; }
      stop(e);
    },
  };
  for (const [type, fn] of Object.entries(on)) win.addEventListener(type, fn, {capture: true, passive: false});
  return (replay = true) => {
    for (const [type, fn] of Object.entries(on)) win.removeEventListener(type, fn, {capture: true});
    const got = last; last = null;
    if (!replay || !got || !here()) return;
    const el = got.el.isConnected ? got.el : got.find ? doc.querySelector(`#libraryView ${got.find}`) : null;
    if (!el) return;
    if (got.type === 'click') { if (el.matches('select')) { el.focus(); return; } el.click(); return; }
    el.dispatchEvent(new win.MouseEvent('contextmenu', {bubbles: true, cancelable: true, clientX: got.x, clientY: got.y, button: 2, view: win}));
  };
}
