// 목록 판 견주기(나가는 데이터 03, 요청 #4954). 약속·새 목록 올리는 법: docs/design/list-sync.md. 서버 짝: supabase/migrations/20261224200000_list_marks.sql.
// 같은 목록은 앱에 한 벌만 둔다. 처음에는 전부 받고, 그다음부터는 서버에 '판'(줄 수 + 줄 지문 합)만 물어 같으면 가진 것을, 다르면 달라진 줄만 받아 쓴다.
// 읽을 때마다 묻는다(시간으로 믿는 것은 방금 물은 2초뿐이고, 그 사이 이 탭이 무엇이든 저장했으면 그것도 안 믿는다). 탭 메모리만 쓰고 기기에 남기지 않는다.
// 서버가 지문·판을 모르면(적용 전·되돌린 뒤·시험용 가짜 서버) readList가 null을 주고, 부른 읽기 함수가 예전처럼 통째로 읽는다.
import {readPages, listOf} from './page-reads.mjs';
import {noteFoldersPath, NOTE_FOLDERS_PAGE, noteListPath, NOTE_LIST_PAGE, NOTE_LIST_LANES} from './view-first-reads.mjs';

const enc = encodeURIComponent;
// 지문은 짧은 이름(m)으로 받는다: 긴 칸 이름이 줄마다 되풀이되지 않게(자료 2,300줄이면 첫 읽기에서 약 40KB).
export const MARK = 'm';
export const markField = table => `${MARK}:${table}_mark`;
// 목록 정의. 이름은 서버 app_list_stamp의 이름과 같다. first(작업공간, offset) = 처음 전부 읽는 주소(예전 읽기 주소 + 지문 칸), page = 이어 읽을 쪽 크기(없으면 한 번), lanes = 처음부터 함께 물을 쪽 수.
// where = 표에서 이 목록만 가르는 조건. writes = 표를 바로 고치는 것 말고도 이 목록을 고친 것으로 볼 저장 주소(그 뒤 첫 읽기는 앞 목록을 먼저 보이지 않고 기다린다).
// order = 그 주소의 order와 같은 순서 [칸, 종류, 방향(없으면 asc, 'desc' = 빈 값 앞, 'desc.nullslast' = 빈 값 뒤)]. 달라진 줄을 끼운 뒤 앱에서 이 순서로 맞춘다.
// 자료·사업 보고·사업 나무는 칸 묶음을 가진 report-list-read.js가 addLists로 올린다.
const LIBRARY_FOLDER_FIELDS = 'id,project_id,parent_id,name,sort_order,created_at,color,item_sort';
export const LISTS = {
  note_folders: {table: 'app_note_folders', key: 'id', page: NOTE_FOLDERS_PAGE, first: (ws, offset) => noteFoldersPath(enc(ws), offset), order: [['sort_order', 'number'], ['created_at', 'time'], ['id', 'text']]},
  // 노트: 서버 함수(rpc)·첨부 함수가 노트를 만들고 고치는 길이 많아, 그 뒤에도 기다린다(방금 만든 노트가 안 보이는 때가 없게).
  notes: {table: 'app_notes', key: 'id', where: '&kind=eq.note', page: NOTE_LIST_PAGE, lanes: NOTE_LIST_LANES, writes: /\/rpc\/|\/functions\/v1\/(basket-files|document-actions|note-import)/,
    first: (ws, offset) => noteListPath(enc(ws), offset), order: [['updated_at', 'time', 'desc'], ['id', 'text', 'desc']]},
  library_folders: {table: 'app_library_folders', key: 'id', order: [['sort_order', 'number'], ['created_at', 'time']],
    first: ws => `/rest/v1/app_library_folders?workspace_id=eq.${enc(ws)}&select=${LIBRARY_FOLDER_FIELDS},${markField('app_library_folders')}&order=sort_order.asc,created_at.asc`},
  library_items: {table: 'app_library_folder_items', key: 'document_id', page: 1000, lanes: 5, order: [['document_id', 'text']],
    first: (ws, offset) => `/rest/v1/app_library_folder_items?workspace_id=eq.${enc(ws)}&select=document_id,folder_id,sort_order,${markField('app_library_folder_items')}&order=document_id.asc&limit=1000&offset=${offset}`},
};
export const addLists = defs => Object.assign(LISTS, defs);
export const FRESH_MS = 2000;
const PAGE = 1000, IDS = 100, TURNS = 2, HEX = '0123456789abcdef';

// ── 판 계산: 서버와 같은 셈(지문 16자 = 64비트, XOR, 부호 있는 수의 글자) ──
const signed = value => BigInt.asIntN(64, value).toString();
export function stampOf(rows, key) {
  let x = 0n; const cells = {};
  for (const row of rows) { const v = BigInt('0x' + row[MARK]), c = String(row[key])[0]; x ^= v; cells[c] = (cells[c] ?? 0n) ^ v; }
  return {n: rows.length, x: signed(x), b: Object.fromEntries(Object.entries(cells).map(([c, v]) => [c, signed(v)]))};
}
const hold = (rows, def) => ({rows, ...stampOf(rows, def.key)});
const same = (held, stamp) => held.n === stamp.n && held.x === stamp.x;

// ── 순서: PostgREST와 같게 빈 값은 asc면 뒤, desc면 앞(nullslast면 뒤). 시각은 소수 자리 수가 줄마다 달라 글자가 아니라 수(백만분의 1초)로 견준다 ──
function micros(value) {
  const m = /^(.+?\d\d:\d\d:\d\d)(?:\.(\d+))?(.*)$/.exec(String(value));
  return m ? Date.parse(m[1] + (m[3] || 'Z')) * 1000 + Number((m[2] || '').padEnd(6, '0').slice(0, 6)) : Date.parse(value) * 1000;
}
const asKey = {number: Number, time: micros, text: String};
export function sortRows(rows, order) {
  const keyed = rows.map(row => ({row, keys: order.map(([col, kind]) => (row[col] == null ? null : asKey[kind](row[col])))}));
  // 값이 모두 같은 줄은 앞서 있던 차례를 지킨다(정렬이 안정적).
  keyed.sort((a, b) => { for (let i = 0; i < order.length; i++) { const x = a.keys[i], y = b.keys[i]; if (x === y) continue; const way = order[i][2] || 'asc', back = way !== 'asc'; if (x === null || y === null) return (x === null) === (way === 'desc') ? -1 : 1; return (x < y) === back ? 1 : -1; } return 0; });
  return keyed.map(k => k.row);
}
// 돌려주는 줄은 늘 새 사본이다(안의 JSON까지). 받은 화면이 고쳐도 가진 한 벌은 그대로다.
const copyOf = rows => rows.map(row => {
  const out = {...row}; delete out[MARK];
  for (const k of Object.keys(out)) if (out[k] && typeof out[k] === 'object') out[k] = structuredClone(out[k]);
  return out;
});
// 돌려준 줄 묶음 → 그 줄을 만든 한 벌(listInfo). 화면이 묶음을 고치거나 새로 만들면 모르는 묶음이 된다.
const given = new WeakMap();
const give = (list, held) => { const rows = copyOf(held.rows); given.set(rows, {list, held}); return rows; };
/** 돌려준 줄 묶음의 판·줄별 지문·이 목록에 딸린 메모(주인이 바뀌면 함께 버려진다). 한 벌에서 온 묶음이 아니면 null. */
export function listInfo(rows) {
  const got = rows && given.get(rows);
  return got ? {stamp: `${got.held.n}:${got.held.x}`, marks: () => new Map(got.held.rows.map(row => [row.id, row[MARK]])), notes: got.list.notes} : null;
}

// ── 서버가 지문·판을 모를 때 ──
class NotSupported extends Error { constructor(rows = null) { super('목록 판을 쓰지 않는 서버'); this.rows = rows; } }
const refused = error => [400, 403, 404].includes(Number(error?.status)) || /\b(42703|42501|42883|PGRST20\d)\b/.test(`${error?.code || ''} ${error?.message || ''}`);
const asked = async promise => { try { return await promise; } catch (error) { throw refused(error) ? new NotSupported() : error; } };
const hasMark = row => /^[0-9a-f]{16}$/.test(typeof row?.[MARK] === 'string' ? row[MARK] : '');

// ── 저장소: 런타임마다 하나, 주인(사람:작업공간)이 바뀌면 새로 ──
const states = new WeakMap();
// direct: 그 표를 바로 고친 마지막 저장 번호(무엇을 고쳤는지 모르는 알림은 directAll = 모든 목록). 화면을 기다리게 할지만 정하고, 다시 묻는지는 모든 저장이 정한다.
const direct = new Map(); let directAll = 0;
let saves = 0; // 이 탭의 저장 번호. 읽기는 자기가 시작할 때의 번호를 기억해, 그 뒤 저장이 있었으면 앞 답을 믿지 않는다.
/** 이 탭이 목록을 바꿨을 수 있다(저장 함수가 끝나면 — 실패했어도 — 부른다). 다음 읽기는 반드시 서버에 다시 묻는다. */
export const listsChanged = event => {
  saves++;
  const path = event?.detail?.path;
  if (!path) directAll = saves; else for (const {table, writes} of Object.values(LISTS)) if (new RegExp(`/${table}(\\?|$)`).test(path) || writes?.test(path)) direct.set(table, saves);
};
/** 저장 요청 하나: 성공·실패와 상관없이 끝나면 알린다(응답만 잃은 저장, 다른 기기가 먼저 고쳐 거절된 저장 뒤에도 새로 묻게). */
export async function writeThenAsk(api, path, options) { try { return await api(path, options); } finally { listsChanged(); } }
function ownerOf(rt) {
  const context = rt?.context?.read?.(), ws = context?.workspace?.id;
  return ws ? {ws: String(ws), key: `${context.user?.id || ''}:${ws}`} : null;
}
function stateOf(rt) {
  const owner = ownerOf(rt);
  if (!owner || typeof rt.api !== 'function') return null;
  let state = states.get(rt);
  if (state?.key !== owner.key) { const epoch = rt.session?.epoch?.(); states.set(rt, state = {...owner, rt, lists: new Map(), asks: {}, now: epoch == null ? {} : {expectedSessionEpoch: epoch}}); }
  return state;
}
const win = globalThis.window;
// 자료·보고가 바뀌었다는 앱 안 알림도 저장으로 본다: 서버 함수가 따로 고친 뒤 알리기만 하는 길이 있다. 이 파일이 먼저 듣고, 알림을 들은 화면의 읽기는 그 뒤라 새로 묻는다.
for (const name of ['kptu:api-saved', 'kptu:documents-changed', 'kptu:meetings-changed']) win?.addEventListener?.(name, listsChanged);
// 로그인 이어 가기(같은 사람)에도 오는 신호라, 주인이 정말 바뀌었을 때만 바로 비운다(읽을 때도 주인을 다시 본다).
win?.addEventListener?.('kptu:session-changed', () => { const rt = win.KPTURuntime, state = rt && states.get(rt); if (state && ownerOf(rt)?.key !== state.key) states.delete(rt); });

// 판 묻기: 같은 때 물은 목록들을 한 요청으로 묶는다. 읽기만 하는 함수라 '저장됨'으로 알리지 않는다(readOnly).
// state.now: 이 한 벌을 만든 로그인에 묶어 보낸다 — 도는 중에 사람이 바뀌면 요청이 멈춰 다른 사람 줄이 섞이지 않는다.
// lane: 화면이 기다리는 물음과 뒤에서 맞추는 물음은 따로 묶는다(자료 판은 폴더 판보다 오래 걸려, 묶으면 폴더를 기다리는 화면까지 늦는다).
function askStamp(state, name, lane) {
  if (!state.asks[lane]) {
    const ask = state.asks[lane] = {names: new Set()};
    ask.answer = new Promise(done => setTimeout(done, 0)).then(() => {
      state.asks[lane] = null;
      return asked(state.rt.api('/rest/v1/rpc/app_list_stamp', {method: 'POST', body: {p_lists: [...ask.names]}, readOnly: true, singleFlight: false, ...state.now}));
    });
  }
  state.asks[lane].names.add(name);
  return state.asks[lane].answer.then(answer => {
    const got = answer?.[name];
    if (!got || !Number.isInteger(got.n) || typeof got.x !== 'string' || !got.b || typeof got.b !== 'object') throw new NotSupported();
    return got;
  });
}
async function readAll(state, def, name) {
  const {rt, ws} = state;
  const rows = await asked(def.page ? readPages(async offset => listOf(await rt.api(def.first(ws, offset))), {size: def.page, key: 'list:' + name, lanes: def.lanes}) : rt.api(def.first(ws, 0)));
  if (!Array.isArray(rows) || rows.some(row => !hasMark(row))) throw new NotSupported({rows}); // 지문을 모르는 서버: 받은 답은 그대로 쓰고 다음부터 예전 길
  return hold(rows, def);
}
// 달라진 줄만 받아 새 한 벌을 만든다. 견줄 수 없거나 통째로 받는 편이 나으면 null.
async function patch(state, def, held, stamp) {
  const {rt, ws} = state, {key} = def;
  const cells = [...new Set([...Object.keys(held.b), ...Object.keys(stamp.b)])].filter(c => held.b[c] !== stamp.b[c]);
  if (!cells.length || cells.some(c => c.length !== 1 || !HEX.includes(c))) return null; // 합은 다른데 다른 칸이 없음(상쇄) 등
  const base = `/rest/v1/${def.table}?workspace_id=eq.${enc(ws)}${def.where || ''}`, wide = cells.length > HEX.length / 2, edge = c => `${c}0000000-0000-0000-0000-000000000000`;
  const range = c => `&${key}=gte.${edge(c)}` + (c === 'f' ? '' : `&${key}=lt.${edge(HEX[HEX.indexOf(c) + 1])}`);
  const seen = (await Promise.all((wide ? [''] : cells.map(range)).map(part => asked(readPages(async offset => listOf(await rt.api(`${base}${part}&select=${key},${markField(def.table)}&order=${key}.asc&limit=${PAGE}&offset=${offset}`, state.now)), {size: PAGE}))))).flat();
  if (seen.some(row => !hasMark(row))) throw new NotSupported();
  const now = new Map(seen.map(row => [row[key], row[MARK]])), had = new Map(held.rows.map(row => [row[key], row]));
  const want = [...now].filter(([id, m]) => had.get(id)?.[MARK] !== m).map(([id]) => id);
  if (want.length > IDS && want.length > stamp.n / 2) return null;
  const chunks = []; for (let i = 0; i < want.length; i += IDS) chunks.push(want.slice(i, i + IDS));
  const select = new URLSearchParams(def.first(ws, 0).split('?')[1]).get('select');
  const got = (await Promise.all(chunks.map(ids => asked(rt.api(`${base}&${key}=in.(${ids.map(enc).join(',')})&select=${select}`, state.now))))).flatMap(listOf);
  if (got.some(row => !hasMark(row))) throw new NotSupported();
  const fresh = new Map(got.map(row => [row[key], row])), wanted = new Set(want), inside = id => wide || cells.includes(String(id)[0]);
  const rows = [];
  for (const [id, row] of had) { if (inside(id) && !now.has(id)) continue; if (!wanted.has(id)) rows.push(row); else if (fresh.has(id)) rows.push(fresh.get(id)); }
  for (const id of want) if (!had.has(id) && fresh.has(id)) rows.push(fresh.get(id));
  return hold(sortRows(rows, def.order), def);
}
// 처음 읽기 앞: 이 브라우저의 다른 앱 탭이 같은 목록을 들고 있으면 그 줄로 시작한다(tab-share.mjs, 요청 4954). 옛것일 수 있어 refresh가 늘 판을 묻고 바뀐 줄을 받는다.
// 주소(고르는 칸·조건)까지 같은 목록만 받는다 — 판이 다른 앱 탭의 줄은 쓰지 않는다.
const tabs = () => win?.BroadcastChannel ? import('./tab-share.mjs').then(m => m.tabShare(win)).catch(() => null) : null;
const tabLink = tabs();
void tabLink?.then(link => link?.serve('list', ({name, path}) => {
  const rt = win.KPTURuntime, state = rt && states.get(rt), rows = state && ownerOf(rt)?.key === state.key ? state.lists.get(name)?.held?.rows : null;
  return rows && LISTS[name]?.first(state.ws, 0) === path ? rows : null;
}));
async function fromTab(state, def, name) {
  const rows = state.rt === win.KPTURuntime ? await (await tabLink)?.ask('list', {name, path: def.first(state.ws, 0)}) : null;
  return Array.isArray(rows) && rows.length && rows.every(hasMark) && ownerOf(state.rt)?.key === state.key ? hold(rows, def) : null;
}
async function refresh(state, def, name, held, lane) {
  if (!held && tabLink) held = await fromTab(state, def, name);
  for (let turn = 0; held && turn < TURNS; turn++) {
    const stamp = await askStamp(state, name, lane);
    if (same(held, stamp)) return held;
    held = await patch(state, def, held, stamp);
    if (held && same(held, stamp)) return held; // 다르면 견주는 사이 또 바뀐 것 — 한 번 더
  }
  return readAll(state, def, name);
}
// 서버와 맞추기 한 번(도는 것이 있고 그 뒤 저장이 없었으면 그것에 붙는다). 답: 한 벌, 또는 예전 길이면 {plain: 이미 받은 줄 | null}.
function sync(state, list, def, name, lane = 'front') {
  if (list.run?.saves === saves) return list.run.done;
  const run = {saves, at: Date.now()};
  list.run = run; list.reads++;
  return run.done = refresh(state, def, name, list.held, lane).then(held => {
    // 저장 뒤 새로 시작한 읽기가 있으면 이 답은 부른 쪽에만 주고 한 벌은 건드리지 않는다. 빈 목록은 지문을 아는 서버인지 알 수 없어 들고 있지 않는다(다음에도 전부 읽기 = 빈 답 하나).
    if (list.run === run) Object.assign(list, {held: held.n ? held : null, at: run.at, saves: run.saves, run: null});
    return held;
  }, error => {
    if (list.run === run) list.run = null;
    if (!(error instanceof NotSupported)) throw error;
    Object.assign(list, {old: true, held: null});
    return {plain: error.rows ? error.rows.rows : null};
  });
}
/**
 * 목록 한 벌을 서버와 맞춰 새 사본으로 돌려준다. null = 이 서버는 판을 모름 → 부른 쪽이 예전처럼 통째로 읽는다(이번 접속 동안).
 * 네트워크·로그인 실패는 그대로 던진다(가진 옛 목록을 새것처럼 주지 않는다).
 * onFresh를 주면 기다리지 않는 읽기: 가진 것이 있고 그 뒤 이 탭이 그 표를 바로 고친 저장이 없으면 그것을 바로 주고, 뒤에서 맞춰 달라졌을 때만 onFresh(새 줄)를 한 번 부른다.
 * 그 표를 고쳤으면 onFresh가 있어도 기다린다(방금 고친 것이 옛 모양으로 보이지 않게). 뒤에서 맞추기가 실패하면 부르지 않고, 다음 읽기가 다시 묻는다.
 */
export async function readList(name, {rt = globalThis.window?.KPTURuntime, onFresh = null} = {}) {
  const def = LISTS[name], state = def && stateOf(rt);
  if (!state) return null;
  let list = state.lists.get(name);
  if (!list) state.lists.set(name, list = {old: false, held: null, at: 0, saves: -1, run: null, reads: 0, notes: new Map()});
  if (list.old) return null;
  const had = list.saves >= Math.max(directAll, direct.get(def.table) || 0) ? list.held : null;
  if (had && list.saves === saves && list.run?.saves !== saves && Date.now() - list.at < FRESH_MS) return give(list, had);
  if (had && onFresh) {
    void (async () => {
      // 뒤에서 맞추는 사이 이 탭이 저장했으면 그 답은 저장 전 것일 수 있다 — 다시 맞춘 것만 준다.
      let held; do held = await sync(state, list, def, name, 'back'); while (!list.old && list.saves !== saves && states.get(rt) === state);
      if (held !== had && !list.old && states.get(rt) === state && ownerOf(rt)?.key === state.key) onFresh(give(list, held));
    })().catch(error => console.warn('list refresh failed', name, error?.name || 'Error'));
    return give(list, had);
  }
  const held = await sync(state, list, def, name);
  return Object.hasOwn(held, 'plain') ? held.plain && copyOf(held.plain) : give(list, held);
}
/**
 * 여러 목록의 판만 묻는다(줄은 받지 않는다). 이름은 서버 app_list_stamp의 이름이면 된다(한 벌로 들지 않는 note_links·suborgs도). 답: {이름: '줄 수:지문 합'}, 판을 모르는 서버면 null.
 * 같은 때 시작한 readList의 판 물음과 한 요청으로 묶인다. 방금(2초 안) 물었고 그 뒤 이 탭의 저장이 없었던 판만 다시 묻지 않는다.
 * 다른 목록에 딸려 읽는 것(업데이트의 연결 줄처럼 이름이 여러 표에서 오는 읽기)을 다시 읽을지 정할 때 쓴다.
 */
export async function readStamps(names, {rt = globalThis.window?.KPTURuntime} = {}) {
  const state = stateOf(rt);
  if (!state) return null;
  const kept = state.stamps ||= new Map(), started = saves, at = Date.now();
  try {
    return Object.fromEntries(await Promise.all(names.map(async name => {
      const had = kept.get(name);
      if (had && had.saves === saves && at - had.at < FRESH_MS) return [name, had.value];
      const got = await askStamp(state, name, 'front'), value = `${got.n}:${got.x}`;
      kept.set(name, {value, saves: started, at});
      return [name, value];
    })));
  } catch (error) { if (error instanceof NotSupported) return null; throw error; }
}
/** 이 탭의 저장 번호: 읽기를 시작한 뒤 달라졌으면 그 답은 저장 전 것일 수 있다. */
export const saveCount = () => saves;
const listOfOwner = (name, rt) => { const state = states.get(rt); return state && ownerOf(rt)?.key === state.key ? state.lists.get(name) : null; };
/** 지금 주인이 이 목록을 한 번이라도 다 읽었고 판을 아는 서버인가(다시 물어도 싼가). 0건이던 목록도 그렇다: 빈 답 하나로 다시 묻는다. */
export const listRead = (name, rt = globalThis.window?.KPTURuntime) => { const list = listOfOwner(name, rt); return !!list && !list.old && list.at > 0; };
/** 가진 한 벌이 있는가(onFresh를 준 읽기가 기다리지 않고 줄 것이 있을 수 있는가). */
export const listHeld = (name, rt = globalThis.window?.KPTURuntime) => !!listOfOwner(name, rt)?.held;
/** 시험용: 목록마다 서버에 맞춘 횟수·예전 길인지·마지막 판. */
export function listSyncState(rt = globalThis.window?.KPTURuntime) {
  const lists = states.get(rt)?.lists || new Map();
  return Object.fromEntries([...lists].map(([name, l]) => [name, {reads: l.reads, old: l.old, stamp: l.held && {n: l.held.n, x: l.held.x}}]));
}
