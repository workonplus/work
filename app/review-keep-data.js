// 돌아보기 모음의 목록 읽기 한 곳(요청 4878). 노트마다 확정 칸(metadata.review_kept)과 기간만 읽는다 — 보고서 글·노트 본문은 받지 않는다.
// 나가는 데이터를 아끼는 약속은 목록 판 견주기(docs/design/list-sync.md)와 같다: 처음 한 번만 다 받고, 그다음부터는 '번호와 고친 때'만 물어 달라진 줄만 받는다.
// 시간으로 믿지 않고 모음을 열 때마다 묻는다. 탭 메모리만 쓰고, 사람·작업공간이 바뀌면 버린다. 이 탭의 저장은 서버가 돌려준 줄로 바로 맞춘다(noteSaved).
// 서버의 목록 판(app_list_stamp)은 노트 전부의 판이라 쓰지 않는다: 아무 노트나 고쳐도 달라지고, 돌아보기만 가르는 이름을 더하려면 DB를 바꿔야 한다.
import {KEPT, keepItems} from './review-keep-model.mjs';

const enc = encodeURIComponent, PAGE = 1000, IDS = 60, TURNS = 3;
const FIELDS = `id,updated_at,kind:metadata->review->>kind,start:metadata->review->>from,folder_id:metadata->folder_id,folder:metadata->folder,kept:metadata->${KEPT}`;
let held = null; // {owner, rows:Map(번호 → 줄), run, saves}
const ownerOf = rt => { const c = rt?.context?.read?.(); return c?.workspace?.id ? `${c.user?.id || ''}:${c.workspace.id}` : ''; };
const mine = rt => (held && held.owner === ownerOf(rt) ? held : null);
const base = rt => `/rest/v1/app_notes?workspace_id=eq.${enc(rt.context.read().workspace.id)}&kind=eq.note&metadata->review->report=not.is.null`;
async function pages(rt, fields) {
  const out = [];
  for (let offset = 0; ; offset += PAGE) {
    const rows = await rt.api(`${base(rt)}&select=${fields}&order=id.asc&limit=${PAGE}&offset=${offset}`, {singleFlight:false});
    if (!Array.isArray(rows)) throw new Error('돌아보기 모음을 불러오지 못했어요.');
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}
async function fresh(rt, rows) {
  if (!rows) return new Map((await pages(rt, FIELDS)).map(r => [r.id, r]));
  const now = await pages(rt, 'id,updated_at'), want = now.filter(r => rows.get(r.id)?.updated_at !== r.updated_at).map(r => r.id), got = [];
  for (let i = 0; i < want.length; i += IDS) got.push(...await rt.api(`${base(rt)}&id=in.(${want.slice(i, i + IDS).map(enc).join(',')})&select=${FIELDS}`, {singleFlight:false}));
  const changed = new Map(got.map(r => [r.id, r]));
  return new Map(now.map(r => [r.id, changed.get(r.id) || rows.get(r.id)]).filter(([, r]) => r)); // 서버에 없는 줄(휴지통)은 빠진다
}
/** 이미 받아 둔 것(없으면 null). 모음은 이것으로 먼저 그리고 readKeeps로 맞춘다. */
export const heldKeeps = (rt = window.KPTURuntime) => { const h = mine(rt); return h?.rows ? keepItems(h.rows.values()) : null; };
/** 서버와 맞춘 목록. 못 읽으면 던진다(가진 것은 그대로 남는다). */
export function readKeeps(rt = window.KPTURuntime) {
  const owner = ownerOf(rt); if (!owner) return Promise.reject(new Error('작업공간을 확인하지 못했어요.'));
  const h = mine(rt) || (held = {owner, rows:null, run:null, saves:0});
  return h.run ||= (async () => {
    for (let turn = 1; ; turn++) { // 읽는 사이 이 탭이 저장했으면 그 답은 저장 전 것일 수 있다: 다시 견준다
      const saves = h.saves, rows = await fresh(rt, h.rows);
      if (held !== h || ownerOf(rt) !== owner) throw new Error('로그인이 바뀌었어요.');
      if (saves === h.saves || turn === TURNS) { if (saves === h.saves) h.rows = rows; return keepItems((h.rows || rows).values()); }
    }
  })().finally(() => { h.run = null; });
}
/** 이 탭이 저장한(또는 방금 읽은) 돌아보기 노트 한 줄을 목록에도 맞춘다. */
export function noteSaved(note, rt = window.KPTURuntime) {
  const h = mine(rt), review = note?.metadata?.review; if (!h || !review?.report) return;
  h.saves++;
  h.rows?.set(note.id, {id:note.id, updated_at:note.updated_at, kind:review.kind, start:review.from, folder_id:note.metadata.folder_id ?? null, folder:note.metadata.folder ?? null, kept:note.metadata[KEPT] ?? null});
}
