// [파일 › 드라이브] 폴더 목록을 보이는 만큼 이어 받기(서버 함수 app_cloud_list_page, DB 20261223200000). DOM 없음, call(본문) → 답 하나만 밖에서 받는다.
// 한 벌(view) = {sort, desc, stamp: 폴더 판, n: 전체 개수 {folders, files, images, locked}, total, rows: 앞에서부터 받은 줄(서버 차례), paged: 한 번이라도 다 못 받은 폴더}.
//   서버 차례 = 폴더 → 그 밖의 파일 → 사진 → 잠긴 줄, 그 안에서 고른 정렬. 첫 답부터 전체 개수가 온다(받은 줄 수로 세지 않는다).
// 쪽 규칙: 다음 쪽은 '몇 번째부터 + 내가 아는 판'으로 묻는다. 판이 같으면 그 뒤 줄을, 다르면 서버가 줄 없이 changed만 답한다 →
//   받은 데까지를 줄 지문으로 견주어(바뀐 줄·없어진 줄만 옴) 지금과 똑같이 맞춘 뒤 이어 받는다. 그래서 읽는 사이 줄이 생기거나 없어져도 빠짐·겹침이 없다.
// 다시 열기: 가진 판이 그대로면 서버가 same 한 줄로 답한다(줄 없음). 다르면 위와 같은 견주기 한 번.
// 이 파일은 '받은 줄이 전부인가'를 짐작하지 않는다 — complete(view)는 서버가 준 전체 개수와 받은 줄 수가 같을 때만 참이다.
export const PAGE = 200, PAGE_MAX = 5000;
const bad = why => Object.assign(new Error('list_pages_invalid'), {code: 'list_pages_invalid', why});
const count = v => Number.isInteger(v) && v >= 0;
const EMPTY = {parent_id: null, is_folder: false, mime: null, size_bytes: null, modified_at: null, hash: null, starred: false, library_doc_id: null};
export const complete = v => !!v && v.rows.length === v.total;
export const viewRest = v => (v ? Math.max(0, v.total - v.rows.length) : 0);
// 화면이 부르는 줄(잠긴 줄까지 — 거르기는 화면 isLockedItem 한 곳).
export const viewRows = v => v?.rows || [];
function checked(r) {
  const n = r?.n;
  if (!r || typeof r !== 'object' || typeof r.stamp !== 'string' || !n || ![n.folders, n.files, n.images, n.locked].every(count)) throw bad('shape');
  if (!r.same && !r.changed && (!Array.isArray(r.rows) || !count(r.size) || r.rows.some(x => typeof x?.item_id !== 'string' || typeof x.h !== 'string'))) throw bad('rows');
  return r;
}
const totalOf = n => n.folders + n.files + n.locked;
// 견준 답을 입힌다: 남은 줄은 가진 차례 그대로, 새 줄은 서버가 준 자리(at)에. 숫자가 하나라도 안 맞으면 null(처음부터 다시 받는다).
export function mergeWindow(rows, r, line) {
  const gone = new Set(r.gone || []), out = new Array(r.size), fresh = new Set();
  for (const x of r.rows) { if (!count(x.at) || x.at >= r.size || out[x.at]) return null; out[x.at] = line(x); fresh.add(x.item_id); }
  const keep = rows.filter(x => !gone.has(x.h) && !fresh.has(x.item_id));
  if (keep.length + fresh.size !== r.size) return null;
  for (let i = 0, k = 0; i < r.size; i++) if (!out[i]) out[i] = keep[k++];
  return out;
}
// 폴더 한 벌을 읽는다. view 없음 = 처음, view 있음 = 바뀐 것만 맞추고 want줄까지 늘린다(want = Infinity면 끝까지). 실패하면 그대로 던진다(받다 만 것을 돌려주지 않는다).
export async function readView(call, where, {view = null, want = 0, sort = 'name', desc = false, page = PAGE_MAX, stop = null} = {}) {
  if (view) ({sort, desc} = view);
  const base = {p_source: where.source, p_parent_id: where.parent ?? null, p_sort: sort, p_desc: desc === true};
  const ask = async o => checked(await call({...base, p_offset: 0, p_limit: PAGE, p_stamp: null, p_known: null, ...o}));
  const line = ({at, ...x}) => ({...EMPTY, source: where.source, ...x, parent_id: where.parent ?? null});
  const make = (r, rows, paged) => { const total = totalOf(r.n); return {sort, desc: desc === true, stamp: r.stamp, n: r.n, total, rows, paged: paged || rows.length < total}; };
  const first = async size => { const r = await ask({p_limit: Math.min(page, Math.max(1, size))}); if (r.same || r.changed || r.rows.length !== r.size) throw bad('first'); return make(r, r.rows.map(line), view?.paged === true); };
  const level = async (v, size) => {
    const r = await ask({p_limit: Math.max(PAGE, size, v.rows.length), p_stamp: v.stamp, p_known: v.rows.map(x => x.h).join(',')});
    if (r.same) return v;
    const rows = mergeWindow(v.rows, r, line);
    return rows ? make(r, rows, v.paged) : first(Math.max(PAGE, v.rows.length));
  };
  // 이어 받으려고 부른 것이면(want가 가진 줄보다 큼) 견주기는 서버가 '바뀌었다'고 할 때만 한다 — 바뀐 게 없으면 요청 한 번.
  let v = !view ? await first(want || PAGE) : want > view.rows.length && !complete(view) ? view : await level(view, 0);
  for (let changes = 0; v.rows.length < Math.min(want, v.total);) {
    if (stop?.()) return null;
    const got = v.rows.length, r = await ask({p_offset: got, p_limit: Math.min(page, want - got), p_stamp: v.stamp});
    if (r.changed) {
      if (++changes > 30) throw Object.assign(new Error('list_pages_busy'), {code: 'list_pages_busy'});
      v = await level(v, 0);
      continue;
    }
    if (r.same || !r.rows.length || r.rows.length !== r.size || r.stamp !== v.stamp) throw bad('next');
    v = make(r, [...v.rows, ...r.rows.map(line)], true);
  }
  return v;
}
// 폴더 전부(폴더째 보내기·받기·옮기기, 모두 선택). 서버가 준 전체 개수와 받은 줄(서로 다른 id)이 똑같지 않으면 던진다 — 일부를 전부로 돌려주는 길이 없다.
export async function readAll(call, where, {view = null, sort = 'name', desc = false, page = 2000, stop = null} = {}) {
  const v = await readView(call, where, {view, want: Infinity, sort, desc, page, stop});
  if (!v) return null;
  if (!complete(v) || new Set(v.rows.map(r => r.item_id)).size !== v.total) throw bad('all');
  return v;
}
