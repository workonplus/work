// S68-09 READ-읽을거리함: 읽을 거리 서버 읽기·쓰기 한 곳(화면 reading.js·폰 공유 받기 basket-share.js가 함께 쓴다). DOM 없음.
// - 표 public.app_reading_items(DB 20261122100000): 작업공간 주인만(RLS). 넣기는 주소·제목·사이트·사업영역, 고치기는 제목·사이트·읽음·사업영역·원문 사본.
// - 원문 받아 오기(News에서 온 줄은 News 쪽 본문이 있으면 그것 먼저 — S68-32): 기존 Edge note-import(노트 '주소로 가져오기'와 같은 입구, 읽기 전용·로그인 owner만·내부 주소 차단·크기/시간/리다이렉트/robots 검사)에
//   주소 하나만 보낸다. 답의 글자 블록을 글자로만 원문 사본 칸에 넣는다(HTML 없음). AI·발송·공유로 잇지 않는다.
// - 한 번에 하나씩 차례로 받는다(같은 줄은 한 번). 바뀌면 'kptu:reading-changed'. 기기에 아무것도 저장하지 않는다(메모리뿐).
import {LIST_COLS, NOTE_COLS, NOTE_FULL_COLS, LIST_LIMIT, newRow, bodyPatch, keepOwn, isId, linkOf, copyPatch, titleFixes, ownTitle, seenRow, needsRefetch, betterBody} from './reading-model.mjs';
import {requestFailReason} from './note-import-model.mjs';
import {openOnScreen} from './source-open.js';
import {eachLane, listOf} from './page-reads.mjs';

export const CHANGED = 'kptu:reading-changed';
const FN = '/functions/v1/note-import';
const REQUEST_TIMEOUT_MS = 40000;
const T = '/rest/v1/app_reading_items';
const rt = () => window.KPTURuntime;
const ws = () => rt()?.context?.read?.()?.workspace?.id || '';
const me = () => rt()?.session?.read?.()?.user?.id || '';
const enc = encodeURIComponent;
const api = (path, opts = {}) => rt().api(path, {refreshSession: false, singleFlight: false, ...opts});
const first = v => (Array.isArray(v) ? v[0] : v) || null;
const emit = detail => { try { window.dispatchEvent(new CustomEvent(CHANGED, {detail})); } catch { /* 듣는 화면이 일을 막지 않는다 */ } };

// S70-83 READ-저장한글폴더: 목록은 폴더 칸(folder_id, DB 20261126123000)까지 읽는다. 그 칸이 아직 없는 서버(DB 적용 전)면 칸 이름 때문에
// 거절(400/42703)되므로 칸 없이 다시 읽고 folderColumn()이 false — 화면은 모든 글을 '폴더 없음'으로 보이고 폴더 만들기·옮기기를 두지 않는다.
let folderCol = null;
export const folderColumn = () => folderCol;
// SAVEDWRITE ①: 직접 쓴 글 칸(note_id + 노트 끼워 읽기, DB 20261217193000)도 같은 방식 — 칸이 없는 서버면 그 칸만 빼고 다시 읽고 noteColumn()이 false
// (화면은 [＋]를 지금처럼 주소 칸으로 열고 [직접 쓰기]를 두지 않는다). 더 새 칸(노트)부터 빼 본다.
let noteCol = null;
export const noteColumn = () => noteCol;
const colMissing = (e, col) => new RegExp(`(^|\\D)400(\\D|$)|42703|PGRST204|PGRST200|${col}`).test(`${e?.status || ''} ${e?.code || ''} ${e?.message || ''}`);
const listCols = () => LIST_COLS + (folderCol !== false ? ',folder_id' : '') + (noteCol !== false ? ',' + NOTE_COLS : '');
const itemCols = (note = NOTE_COLS) => LIST_COLS + (noteCol === true ? ',' + note : '');
// 예전에 확인 안내 쪽(사람인지 확인 중 등)을 원문으로 저장한 줄: 본문까지 읽어야 알 수 있으므로 글을 열 때 알아보고(reading-model seenRow),
// 그 줄이 그대로인 동안(body_at 같음) 목록·읽음 저장의 답에서도 같은 상태로 보인다. 메모리뿐 — 서버 줄은 고치거나 지우지 않는다.
const walls = new Map(); // id → {at: body_at, state, text: 저장된 글자}
/** 가려진 줄에 저장된 글자([저장된 글 보기]). 가려진 줄이 아니면 ''. */
export const hiddenBody = id => walls.get(id)?.text || '';
function seen(row) {
  if (!row?.id) return row;
  if ('body' in row) {
    const now = seenRow(row);
    if (now === row) walls.delete(row.id); else walls.set(row.id, {at: row.body_at, state: now.body_state, text: row.body});
    return now;
  }
  const w = walls.get(row.id);
  return w && w.at === row.body_at ? {...row, body_state: w.state} : row;
}
export async function listItems() {
  const w = ws();
  if (!w) return [];
  const url = cols => `${T}?workspace_id=eq.${enc(w)}&select=${cols}&order=saved_at.desc&limit=${LIST_LIMIT}`;
  for (;;) {
    try {
      const rows = await api(url(listCols()));
      if (folderCol === null) folderCol = true;
      if (noteCol === null) noteCol = true;
      // 직접 쓴 글인데 그 노트가 휴지통에 있으면(끼워 읽은 노트가 null) 목록에 두지 않는다 — 전에는 열리지 않는 '제목 없음' 줄로 남았다. 노트를 되살리면 다시 보인다.
      return (Array.isArray(rows) ? rows : []).filter(r => !(r?.origin === 'note' && r.note === null)).map(seen);
    } catch (e) {
      if (noteCol === null && colMissing(e, 'note')) { noteCol = false; continue; }
      if (folderCol === null && colMissing(e, 'folder_id')) { folderCol = false; continue; }
      throw e;
    }
  }
}
// whole: 글을 여는 때 — 직접 쓴 글이면 노트의 서식 본문·첨부까지 같은 요청 한 번으로(요청 5504번).
export const getItem = async (id, opts) => seen(await rawItem(id, opts));
async function rawItem(id, {whole = false} = {}) {
  if (!isId(id) || !ws()) return null;
  return first(await api(`${T}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}&select=${itemCols(whole ? NOTE_FULL_COLS : NOTE_COLS)},body&limit=1`));
}
async function byUrl(url) {
  return first(await api(`${T}?workspace_id=eq.${enc(ws())}&url=eq.${enc(url)}&select=${LIST_COLS}&limit=1`));
}
// 넣기. 같은 주소가 이미 있으면 그 줄을 돌려준다({row, dup:true}).
export async function addItem(url, title = '') {
  const w = ws();
  if (!w) throw Object.assign(new Error('login'), {code: 'session_required'});
  try {
    const row = first(await api(T, {method: 'POST', prefer: 'return=representation', body: {workspace_id: w, ...newRow(url, title)}}));
    if (!row?.id) throw new Error('shape');
    emit({id: row.id, kind: 'add'});
    return {row, dup: false};
  } catch (e) {
    if (Number(e?.status) === 409 || /23505|duplicate/i.test(`${e?.code || ''} ${e?.message || ''}`)) {
      const row = await byUrl(url);
      if (row) return {row, dup: true};
    }
    throw e;
  }
}
// SAVEDWRITE ①: 내 노트 한 장을 저장한 글 줄로(서버 함수 app_reading_add_note — 내 작업공간의 살아 있는 노트만 받는다, 같은 노트는 같은 줄).
// → {row, created}. 줄은 노트 글자까지 다시 읽어 돌려준다(목록 첫 줄을 한 번에 그리게).
export async function addNoteItem(noteId) {
  if (!isId(noteId) || !ws()) throw Object.assign(new Error('login'), {code: 'session_required'});
  const got = await api('/rest/v1/rpc/app_reading_add_note', {method: 'POST', body: {p_note_id: noteId}});
  const out = Array.isArray(got) ? got[0] : got;
  if (!isId(out?.id)) throw new Error('shape');
  const row = await getItem(out.id);
  if (!row?.id) throw Object.assign(new Error('gone'), {code: 'gone'});
  emit({id: row.id, kind: 'add'});
  return {row, created: out.created === true};
}
// 저장한 글 줄이 있는 노트 번호만(가벼운 읽기 — 노트 [폴더] 나무를 그리기 전, note-written-place.js). 못 읽으면 throw.
export async function readNoteItemIds() {
  if (!ws() || noteCol === false) return [];
  const rows = await api(`${T}?workspace_id=eq.${enc(ws())}&note_id=not.is.null&select=note_id&order=saved_at.desc&limit=${LIST_LIMIT}`);
  if (!Array.isArray(rows)) throw new Error('shape');
  return rows.map(r => r?.note_id).filter(isId);
}
// 노트 화면에서 저장한 글로 옮기기: 줄만 넣고(같은 노트는 같은 줄) 바뀜을 알린다. → {id, created}
export async function putNoteItem(noteId, {keepalive = false} = {}) {
  if (!isId(noteId) || !ws()) throw Object.assign(new Error('login'), {code: 'session_required'});
  const got = await api('/rest/v1/rpc/app_reading_add_note', {method: 'POST', body: {p_note_id: noteId}, keepalive}), out = Array.isArray(got) ? got[0] : got;
  if (!isId(out?.id)) throw new Error('shape');
  emit({id: out.id, kind: 'add'});
  return {id: out.id, created: out.created === true};
}
// 그 되돌리기: 그 노트의 줄을 뺀다(노트는 그대로). 줄이 이미 없으면 아무 일도 없다.
export async function dropNoteItem(noteId) {
  if (!isId(noteId) || !ws()) return;
  await api(`${T}?note_id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws())}`, {method: 'DELETE'});
  emit({id: noteId, kind: 'delete'});
}
// 되돌리기·함께 지우기: 노트를 휴지통으로(노트 화면 [삭제]와 같은 owner RLS DELETE — 서버 가로채기가 휴지통 표시로 바꾼다).
export async function trashNote(noteId) {
  if (!isId(noteId) || !ws()) return;
  await api(`/rest/v1/app_notes?id=eq.${enc(noteId)}&workspace_id=eq.${enc(ws())}`, {method: 'DELETE', prefer: 'return=minimal'});
}
// opts.keepalive: 화면을 바로 바꾸고 뒤에서 보내는 쪽(quick-act.js)이 넘긴다 — 화면을 닫아도 끝까지 보낸다.
export async function patchItem(id, body, {keepalive = false} = {}) {
  const row = first(await api(`${T}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}&select=${LIST_COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {...body, updated_at: new Date().toISOString()}, keepalive}));
  if (!row?.id) throw Object.assign(new Error('gone'), {code: 'gone'});
  emit({id, kind: 'patch'});
  return seen(row);
}
// 받아 온 원문 저장 한 곳(원문 다시 가져오기·자동 다시 읽기·News 본문 복사가 모두 이 길). 저장된 것보다 나을 때만 바꾼다(reading-model betterBody).
// - 전문(ok)이 아니면 지금 저장된 줄을 한 번 읽어 견주고, 그 줄이 그대로일 때만(body_at·body_state가 읽은 값과 같음) 쓴다. 본문이 바뀌면 body_at이 늘 함께 바뀌므로
//   그사이 다른 기기에서 붙여 넣은 본문을 덮지 않는다(그때는 다시 읽어 견준다). 조건은 돌려받는 칸으로만 건다 — 서버(PostgREST) 판에 따라
//   or 조건의 칸이 select에 없는 수정 요청을 400으로 거절한다.
// → {row, kept}. kept: 저장된 본문을 그대로 두었음.
async function saveFetched(row, patch) {
  if (patch.body_state === 'ok') return {row: await patchItem(row.id, patch), kept: false};
  const at = `${T}?id=eq.${enc(row.id)}&workspace_id=eq.${enc(ws())}`, same = (k, v) => `&${k}=${v == null ? 'is.null' : 'eq.' + enc(v)}`;
  for (let i = 0; i < 3; i++) {
    const was = await rawItem(row.id);
    if (!was?.id) throw Object.assign(new Error('gone'), {code: 'gone'});
    if (!betterBody(was, patch)) {
      // 저절로 다시 읽는 줄(제목이 사이트 이름뿐)은 해 본 시각만 적는다 — 열 때마다 되풀이하지 않게.
      const now = seen(was);
      return {row: needsRefetch(now) ? await patchItem(row.id, {body_at: patch.body_at}) : now, kept: true};
    }
    const got = first(await api(`${at}${same('body_at', was.body_at)}${same('body_state', was.body_state)}&select=${LIST_COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {...patch, updated_at: new Date().toISOString()}}));
    if (got?.id) { emit({id: row.id, kind: 'patch'}); return {row: seen(got), kept: false}; }
  }
  throw new Error('busy'); // 그사이 계속 바뀌면 아무것도 쓰지 않고 '다시'로
}
export async function removeItem(id) {
  await api(`${T}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}`, {method: 'DELETE'});
  emit({id, kind: 'delete'});
}
export const setRead = (id, read, opts) => patchItem(id, {read_at: read ? new Date().toISOString() : null}, opts);
export const setArea = (id, areaId) => patchItem(id, {business_area_id: areaId || null});

// 제목 고치기(S69 [수정] 창 — 직접 넣은 줄·News 기능 키가 없을 때). 사이트 칸은 비우면 주소의 사이트 이름으로.
export const setTitle = (id, title, site) => patchItem(id, {title: ownTitle(title), ...(site === undefined ? {} : {site: ownTitle(site)})});

// ---- 제목 주인 하나(S69 READ-제목하나) ----
// News에서 온 줄 중 손으로 넣은 기사(manual_at)의 제목이 사본과 다르면 사본을 그 제목으로(reading-model titleFixes). 내 로그인으로 읽고(공용 기사 읽기 권한 그대로),
// 내 줄만 고친다(owner RLS).
// V91-TT1: 외국어 기사(뉴스·사회운동)에 한국어 제목이 생겼고 사본이 원래 외국어 제목 그대로면 한국어 제목으로(같은 titleFixes).
const linkedIds = (rows, col) => [...new Set((Array.isArray(rows) ? rows : []).map(r => r?.[col]).filter(isId).map(v => v.toLowerCase()))];
async function readLinked(table, ids, filter, cols) {
  // 목록은 이 답을 기다렸다가 그린다(제목이 나중에 바뀌지 않게) — 80개씩 나눈 묶음을 하나씩 이어 묻지 않고 함께 묻는다(500줄이면 앞뒤로 7번 → 1번).
  const parts = [];
  for (let i = 0; i < ids.length; i += 80) parts.push(ids.slice(i, i + 80));
  return (await eachLane(parts, part => api(`/rest/v1/${table}?id=in.(${part.join(',')})&${filter}&select=${cols}`))).flatMap(listOf);
}
// V91-TT2(저장한 글 첫 열기 깜박임): 맞춤 값은 목록을 그리기 *전에* 받는다 — 읽기(linkedTitleFixes)와 서버 저장(saveLinkedTitles)을 나눠,
// 화면은 읽은 값을 메모리 줄에 먼저 적용한 뒤 한 번에 그리고, 저장은 그리기와 무관하게 뒤에서 한다(저장이 실패해도 다음에 열 때 같은 맞춤이 그리기 전에 다시 적용된다).
// linkedTitleFixes: 못 읽으면 throw(화면이 원래 제목 그대로 그리고 다음에 열 때 다시). 고칠 줄 [{id,title}].
export async function linkedTitleFixes(rows) {
  const ids = linkedIds(rows, 'news_article_id'), outIds = linkedIds(rows, 'outside_article_id');
  if ((!ids.length && !outIds.length) || !ws()) return [];
  const [arts, outs] = await Promise.all([
    ids.length ? readLinked('app_news_articles', ids, 'or=(manual_at.not.is.null,title_ko.not.is.null)', 'id,title,title_ko,lang,manual_at') : [],
    outIds.length ? readLinked('app_outside_articles', outIds, 'title_ko=not.is.null', 'id,title,title_ko,lang') : [],
  ]);
  return titleFixes(rows, arts, outs);
}
// 내 줄만 고친다(owner RLS). 못 고친 줄은 다음에 열 때 다시. 고친 줄 수를 돌려준다.
export async function saveLinkedTitles(fixes) {
  let n = 0;
  for (const f of Array.isArray(fixes) ? fixes : []) {
    try { await patchItem(f.id, {title: f.title}); n += 1; } catch { /* 다음에 열 때 다시 */ }
  }
  return n;
}
// 글 보기 [직접 넣기]·⋯ [수정]으로 기사 제목을 저장한 직후(now-detail.js): 그 기사에 이어진 내 줄의 제목 사본을 같은 제목으로. 줄이 없으면 아무것도 안 함.
export async function syncNewsTitle(articleId, title) {
  const t = ownTitle(title);
  if (!isId(articleId) || !t || !ws()) return 0;
  const rows = await api(`${T}?workspace_id=eq.${enc(ws())}&news_article_id=eq.${enc(articleId.toLowerCase())}&select=${LIST_COLS}&limit=5`);
  let n = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (r?.title === t) continue;
    try { await patchItem(r.id, {title: t}); n += 1; } catch { /* 목록을 열 때 linkedTitleFixes가 다시 맞춘다 */ }
  }
  return n;
}

// ---- 원문 받아 오기(차례로 하나씩) ----
// S68-32: News에서 온 줄(원래 글 연결 칸)은 먼저 News 쪽 본문(공용 본문 표 — News 화면과 같은 읽기 길 feed-shared.js readBody·readSentences)을 본다.
// 전문이 채워져 있으면 그 본문을 사본으로 넣고 끝(note-import 하루 횟수를 쓰지 않음). 없거나 못 읽거나 앞부분뿐이면 원래 글 주소로 note-import(기존 길).
async function newsCopy(row, link = linkOf(row)) {
  if (!link) return null;
  try {
    const {readBody, readSentences} = await import('./feed-shared.js');
    const got = await readBody(link).catch(() => null);
    let patch = copyPatch(got, null);
    if (!patch && link.type === 'outside') patch = copyPatch(null, await readSentences(link.id).catch(() => null));
    return patch;
  } catch { return null; }
}
// SHARE-저장하나: 직접 넣은 줄의 원문을 전문으로 못 받았을 때(유료·막힘) 같은 주소의 읽을 거리 기사가 이미 있으면 그 본문을 쓴다(옛 '저장' 칸이 하던 일 —
// 수집해 둔 본문이나 사람이 [직접 넣기]로 채운 본문). 내 로그인으로 읽을 수 있는 기사만(기사 표 RLS 그대로). 없거나 못 읽으면 null.
async function sameNewsCopy(row) {
  if (linkOf(row)) return null;
  try {
    const got = await api(`/rest/v1/app_news_articles?url=eq.${enc(row.url)}&select=id&limit=1`), id = Array.isArray(got) ? got[0]?.id : null;
    return isId(id) ? await newsCopy(row, {type: 'news', id}) : null;
  } catch { return null; }
}
const running = new Map(); // id → promise
let chain = Promise.resolve();
export const fetching = id => running.has(id);
// row: {id, url, title, site}. 끝나면 {state:'ok'|'failed', row} 또는 요청 실패 {state:'request', reason}.
export function fetchBody(row) {
  if (!isId(row?.id) || !row?.url) return Promise.resolve({state: 'skipped'});
  if (running.has(row.id)) return running.get(row.id);
  const owner = me();
  const job = chain.then(async () => {
    if (me() !== owner) return {state: 'skipped'};
    emit({id: row.id, kind: 'fetching'});
    const copy = await newsCopy(row);
    if (me() !== owner) return {state: 'skipped'};
    const saveCopy = async () => {
      try { const saved = await saveFetched(row, copy); return {state: 'ok', row: saved.row}; }
      catch (e) { return {state: 'request', reason: e?.code === 'gone' ? 'gone' : requestFailReason(e)}; }
    };
    // S68-52: News 쪽 본문이 전문이면 그것으로 끝. 앞부분(리드)뿐이면 원래 주소로 한 번 더 읽어 보고, 전문을 못 받으면 그 앞부분을 넣는다
    // (조선일보처럼 News 수집 때 본문을 못 뽑아 리드만 남은 글 — 예전에는 다시 눌러도 늘 같은 리드만 다시 넣었다).
    if (copy && copy.body_state === 'ok') return saveCopy();
    let result;
    try { result = await rt().api(FN, {method: 'POST', body: {url: row.url}, singleFlight: false, timeoutMs: REQUEST_TIMEOUT_MS}); }
    catch (e) { return copy ? saveCopy() : {state: 'request', reason: requestFailReason(e)}; }
    if (me() !== owner) return {state: 'skipped'};
    const patch = keepOwn(row, bodyPatch(result));
    if (copy && patch.body_state !== 'ok') return saveCopy();
    if (patch.body_state !== 'ok') {
      const same = await sameNewsCopy(row);
      if (me() !== owner) return {state: 'skipped'};
      if (same && (same.body_state === 'ok' || !patch.body)) Object.assign(patch, same);
    }
    try {
      const {row: saved, kept} = await saveFetched(row, patch);
      if (kept) return {state: 'kept', row: saved, tried: patch.body_state};
      return {state: saved.body_state === 'ok' || saved.body_state === 'paywall' || saved.body_state === 'lead' ? 'ok' : 'failed', row: saved};
    } catch (e) { return {state: 'request', reason: e?.code === 'gone' ? 'gone' : requestFailReason(e)}; }
  }).finally(() => { running.delete(row.id); emit({id: row.id, kind: 'fetched'}); });
  chain = job.catch(() => {});
  running.set(row.id, job);
  return job;
}
// SHARE-기사로잇기(요청 4992): 폰 공유로 넣은 줄을 읽을 거리의 같은 기사에 잇는다 — 옛 '저장' 칸처럼 요약·시사점·번역을 쓰게.
// 서버 news-feed ?action=save_url(하루 30번, 옛 칸과 같은 한도)에 그 줄 id를 함께 보내면 서버가 원문을 한 번 읽어 기사로 두고 그 줄에 잇는다. AI는 부르지 않는다
// (요약·시사점·번역은 지금처럼 글에서 누를 때만). 읽을 거리를 쓰는 사람(서버 기능 목록 'outside')만. 못 이으면(한도·거절·실패) null — 저장한 줄과 원문 받기는 그대로 간다.
const SHARE_LINK_MS = 60000;
async function linkShared(row, title) {
  if (linkOf(row)) return linkOf(row).id;
  const {myFeaturesOrNull} = await import('./my-features.js');
  const features = await myFeaturesOrNull().catch(() => null);
  if (!Array.isArray(features) || !features.includes('outside')) return null;
  try {
    const out = await rt().api('/functions/v1/news-feed?action=save_url', {method: 'POST', body: {url: row.url, reading: row.id, ...(title ? {title} : {})}, singleFlight: false, timeoutMs: SHARE_LINK_MS});
    if (!out?.ok || !isId(out.id)) return null;
    linkedTo.set(row.id, out.id);
    return out.id;
  } catch { return null; }
}
/** 공유로 넣은 줄: 먼저 잇고(원문도 서버가 그때 읽음) 그 본문을 사본으로. 못 이으면 지금처럼 note-import. fetching(id)는 이 동안 내내 true라 화면이 따로 받지 않는다. */
function fetchShared(row, title) {
  if (running.has(row.id)) return running.get(row.id);
  const owner = me(), link = linkShared(row, title);
  const job = link.then(async id => {
    if (me() !== owner) return {state: 'skipped'};
    const now = id ? await getItem(row.id).catch(() => null) : null;
    running.delete(row.id);
    return fetchBody(now?.id ? {...row, ...now} : row);
  }).finally(() => { if (running.get(row.id) === job) running.delete(row.id); });
  running.set(row.id, job);
  return job;
}
window.addEventListener('kptu:session-changed', () => { running.clear(); linkedTo.clear(); walls.clear(); chain = Promise.resolve(); });

// ---- 폰 공유 창 '저장한 글'(basket-share.js가 부름) ----
// 주소 하나를 저장한 글에 넣고(같은 주소면 그 줄), 원문은 뒤에서 받는다. 창 없이 위쪽 작은 알림: '저장한 글에 넣었어요 [열기]'.
// 원문을 끝내 못 받으면 같은 자리 알림에 한 줄을 더한다(옛 '저장' 칸이 하던 말). saved(id): 줄이 생긴 뒤(이미 있던 줄도) 한 번.
// 발송·공유·삭제로 이어지는 흐름은 없다. 기기 저장 없음.
export const SHARE_NOTE = Object.freeze({busy: '저장한 글에 넣는 중…', done: '저장한 글에 넣었어요', dup: '이미 저장한 글에 있어요', open: '열기',
  noUrl: '읽을 글 주소가 없어요', toNote: '노트로 넣기', fail: '저장한 글에 넣지 못했어요', retry: '다시', noBody: '본문을 못 가져왔어요(원문 링크로 보기)'});
// 알림 [열기]: 기사에 이은 줄은 목록에서 누를 때와 같은 읽을 거리 글 보기(요약·시사점·번역)로, 아직이거나 못 이었으면 저장한 글의 그 글.
const linkedTo = new Map(); // 줄 id → 기사 id(이 탭에서 이은 것, 메모리뿐)
async function openShared(id) {
  const link = linkedTo.get(id);
  if (link) {
    const {requestNewsOpen} = await import('./news-request.mjs');
    if (requestNewsOpen({type: 'news', id: link})) { void openOnScreen('outside'); return; }
  }
  if (window.KPTUReading?.open) window.KPTUReading.open(id); else { window.KPTUReadingOpen = {id}; void openOnScreen('reading'); }
}
export async function saveSharedReading(url, {title = '', isCurrent = () => true, notify, saved = null} = {}) {
  const working = notify(SHARE_NOTE.busy, {ms: 60000, record: false});
  let out = null;
  try { out = await addItem(url, title); }
  catch { out = null; }
  working.close();
  if (!isCurrent()) return null;
  if (!out?.row?.id) {
    // 글을 잃지 않게: 알림은 오래 두고, [다시]를 누르거나 인터넷이 돌아오면 같은 글을 한 번 더 넣는다(같은 주소라 두 줄이 되지 않음).
    let used = false, shown = null;
    const again = () => { if (used) return; used = true; window.removeEventListener('online', again); shown?.close?.(); if (isCurrent()) void saveSharedReading(url, {title, isCurrent, notify, saved}); };
    window.addEventListener('online', again);
    shown = notify(SHARE_NOTE.fail, {error: true, ms: 600000, actions: [{label: SHARE_NOTE.retry, run: again}]});
    return null;
  }
  const id = out.row.id;
  const actions = [{label: SHARE_NOTE.open, run: ({close}) => { close(); void openShared(id); }}];
  notify(out.dup ? SHARE_NOTE.dup : SHARE_NOTE.done, {ms: 6000, actions});
  if (saved) void saved(id); else window.KPTUReading?.refresh?.();
  // 전부터 있던 줄은 이미 받은 원문을 다시 받지 않는다. 다만 아직 기사에 잇지 않은 것이면 옛 '저장'처럼 잇는다.
  if (!out.dup && out.row.body_state === 'pending') void fetchShared(out.row, title).then(got => {
    window.KPTUReading?.refresh?.();
    if (isCurrent() && (got?.state === 'failed' || got?.state === 'request')) notify(SHARE_NOTE.done, {ms: 6000, note: SHARE_NOTE.noBody, actions});
  });
  else if (!linkOf(out.row)) void linkShared(out.row, title).then(link => { if (link) window.KPTUReading?.refresh?.(); });
  return id;
}

// 요청 4992: 폰 앱이 뒤에서 넣다 끝내 못 넣은 글들(앱이 지우지 않고 들고 있던 것)을 다시 넣는다. 넣은 것마다 done(key)로 앱에 알려 지운다. 못 넣은 수를 돌려준다.
export async function saveFailedShares(list, {isCurrent = () => true, done}) {
  let left = 0;
  for (const {key, url, title} of list) {
    if (!isCurrent()) return list.length;
    const out = await addItem(url, title).catch(() => null);
    if (!isCurrent()) return list.length;
    if (!out?.row?.id) { left++; continue; }
    done(key);
    if (!out.dup && out.row.body_state === 'pending') void fetchShared(out.row, title).then(() => window.KPTUReading?.refresh?.());
    else if (!linkOf(out.row)) void linkShared(out.row, title);
  }
  window.KPTUReading?.refresh?.();
  return left;
}

// ---------- S70-83 저장한 글 폴더(app_reading_folders, owner RLS REST 길만) ----------
// 표가 아직 없으면(DB 적용 전, 404/PGRST205/42P01) readFolders가 {ready:false} — 화면은 '폴더 없음' 한 줄만 보이고 만들기·옮기기를 두지 않는다.
// 기기 저장 없음. 글이 어느 폴더에 있나는 저장한 글 한 줄의 folder_id(moveItems)가 적는다. 폴더를 지우면 서버가 그 글들의 칸만 비운다.
const FT = '/rest/v1/app_reading_folders';
const F_COLS = 'id,parent_id,name,sort_order,created_at';
const oneRow = rows => { if (!Array.isArray(rows) || rows.length !== 1) throw new Error('폴더를 저장하지 못했어요.'); return rows[0]; };
export async function readFolders() {
  const w = ws();
  if (!w) return {ready: false, folders: []};
  try {
    const rows = await api(`${FT}?workspace_id=eq.${enc(w)}&select=${F_COLS}&order=sort_order.asc,created_at.asc&limit=500`);
    return {ready: true, folders: Array.isArray(rows) ? rows : []};
  } catch (e) {
    const text = `${e?.status || ''} ${e?.code || ''} ${e?.message || ''}`;
    return {ready: false, folders: [], missing: /404|PGRST205|42P01|app_reading_folders/.test(text)};
  }
}
// id(선택): 지운 폴더 되돌리기에서 같은 id로 다시 만든다. parent_id(선택): 폴더 안 폴더(비면 맨 위).
export async function createFolder({id, name, parent_id = null, sort_order = 0}) {
  const body = {workspace_id: ws(), parent_id: parent_id || null, name, sort_order, ...(id ? {id} : {})};
  const row = oneRow(await api(`${FT}?select=${F_COLS}`, {method: 'POST', prefer: 'return=representation', body}));
  emit({id: row.id, kind: 'folder'});
  return row;
}
export async function renameFolder(id, name) {
  const row = oneRow(await api(`${FT}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}&select=${F_COLS}`, {method: 'PATCH', prefer: 'return=representation', body: {name}}));
  emit({id, kind: 'folder'});
  return row;
}
// 폴더 옮기기(parentId null = 맨 위). 자기 자신·자기 아래로는 서버 트리거가 거절한다(23514 READING_FOLDER_CYCLE).
export async function moveFolder(id, parentId, sort_order) {
  const body = {parent_id: parentId || null, ...(Number.isFinite(sort_order) ? {sort_order} : {})};
  const row = oneRow(await api(`${FT}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}&select=${F_COLS}`, {method: 'PATCH', prefer: 'return=representation', body}));
  emit({id, kind: 'folder'});
  return row;
}
// 지우면 DB 트리거가 안의 폴더를 한 단 위로 올린다. 글은 부르는 쪽이 먼저 한 단 위로 옮긴다(남은 글은 서버가 칸만 비움).
export async function deleteFolder(id) {
  const rows = await api(`${FT}?id=eq.${enc(id)}&workspace_id=eq.${enc(ws())}&select=id`, {method: 'DELETE', prefer: 'return=representation'});
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error('폴더를 삭제하지 못했어요.');
  emit({id, kind: 'folder'});
}
// 글 옮기기: folderId null = 폴더 없음. 한 번에 고친다(id in 목록). 돌려준 줄(id·folder_id)로 화면을 맞춘다.
export async function moveItems(ids, folderId) {
  const list = [...new Set(ids)].filter(isId);
  if (!list.length) return [];
  const rows = await api(`${T}?id=in.(${list.map(enc).join(',')})&workspace_id=eq.${enc(ws())}&select=id,folder_id`, {method: 'PATCH', prefer: 'return=representation', body: {folder_id: folderId || null, updated_at: new Date().toISOString()}});
  for (const id of list) emit({id, kind: 'patch'});
  return Array.isArray(rows) ? rows : [];
}
