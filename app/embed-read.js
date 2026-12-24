// 기록 넣기 06(요청 요청 4980, docs/design/note-record-embed.md 3·6절): 넣은 기록을 읽는 한 곳.
//  - 노트는 화면이 가진 글(요청 없음), 그 밖은 rpc/app_embed_read 한 번(50개씩, 전체 글은 3개씩). 권한은 서버(부른 사람의 RLS)가 정한다.
//  - 받은 것은 이 화면 메모리에만 60초 둔다(기기에 저장하지 않는다). 원본에 다녀오면 forgetEmbed로 그 칸만 버린다.
//  - 잠긴 노트는 묻지 않는다. 서버 답의 폴더 칸으로 잠금을 다시 판정해 잠겼으면 받은 글을 버린다(embed-model.mjs guardRow).
import {embedKey, embedPlan, localRow, guardRow, askChunks} from './embed-model.mjs';
import {featuresNow} from './my-features.js';

// 새 기능은 운영자만(요청 요청 5071): 서버 허용 표의 full_app 키가 있는 작업공간에서만 칸을 그리고 넣는 입구를 낸다. 아직 모르면 그리지 않는다.
// 화면 숨김은 보안이 아니다 — 서버 함수(app_embed_read·app_embed_pick)가 같은 키로 거절한다(DB 20261227041000).
export const EMBED_FEATURE = 'full_app';
export const embedOn = (rt = window.KPTURuntime) => { const got = featuresNow(rt); return Array.isArray(got) && got.includes(EMBED_FEATURE); };

export const KEEP_MS = 60000;
const rtOf = () => window.KPTURuntime;
const scope = rt => { const now = rt?.context?.read?.(); return `${now?.user?.id || ''}|${now?.workspace?.id || ''}`; };
const kept = new Map(); // scope|종류.id|f·h → {at, row}
let picks = new Map(); // 고르기 목록(07): scope|종류|찾는 말 → {at, rows}
const slot = (rt, kind, id, full) => `${scope(rt)}|${embedKey(kind, id)}|${full ? 'f' : 'h'}`;
// 받아 둔 제목(종류.id → 제목): 복사·한글 내보내기가 이름으로 쓴다(새로 묻지 않는다). 그리는 부품(embed-view.js)이 채운다.
const titles = new Map();
export const rememberTitle = (kind, id, title) => { if (title) titles.set(embedKey(kind, id), String(title)); };
export const embedTitle = ({kind, id} = {}) => titles.get(embedKey(kind, id)) || '';
export function clearEmbeds() { kept.clear(); picks.clear(); titles.clear(); }
if (typeof window !== 'undefined') for (const type of ['kptu:session-changed', 'kptu:feature-lock-changed']) window.addEventListener(type, clearEmbeds);
export function forgetEmbed(kind, id, rt = rtOf()) { for (const full of [false, true]) kept.delete(slot(rt, kind, id, full)); }

const rpc = (rt, name, body) => rt.api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});

// refs: [{kind, id, full?, head?}] → Map(종류.id → 줄). 줄 state: live·trash·gone·lock·self·unknown·fail.
// ctx: {selfId, notes, hidden(note), hasBody(note), titleOf(note)}. 서버에 물은 것 가운데 실패한 묶음은 state 'fail'(다른 칸은 그대로).
export async function readEmbeds(refs, {selfId = '', notes = null, hidden = () => false, hasBody, titleOf, rt = rtOf(), now = Date.now} = {}) {
  const out = new Map(), ask = [];
  for (const p of embedPlan(refs, {selfId, notes, hidden, ...(hasBody ? {hasBody} : {})})) {
    const key = embedKey(p.kind, p.id);
    if (out.has(key) && !p.full) continue;
    if (p.from === 'self' || p.from === 'lock' || p.from === 'unknown') { out.set(key, {state: p.from}); continue; }
    if (p.from === 'local') { out.set(key, localRow(p.note, {full: !!p.full, titleOf})); continue; }
    const had = kept.get(slot(rt, p.kind, p.id, !!p.full));
    if (had && now() - had.at < KEEP_MS) { out.set(key, guardRow(had.row, hidden)); continue; }
    if (!ask.some(a => a.kind === p.kind && a.id === p.id && !!a.full === !!p.full)) ask.push(p);
  }
  await Promise.all(askChunks(ask).map(async chunk => {
    try {
      const got = await rpc(rt, 'app_embed_read', {p_refs: chunk.map(p => ({type: p.kind, ref: p.id, ...(p.full ? {full: true} : {}), ...(p.head === false ? {head: false} : {})}))});
      const rows = Array.isArray(got?.rows) ? got.rows : null;
      if (!rows || rows.length !== chunk.length) throw new Error('unexpected');
      chunk.forEach((p, i) => {
        const row = rows[i] && typeof rows[i] === 'object' ? rows[i] : {state: 'gone'};
        kept.set(slot(rt, p.kind, p.id, !!p.full), {at: now(), row});
        out.set(embedKey(p.kind, p.id), guardRow(row, hidden));
      });
    } catch { for (const p of chunk) out.set(embedKey(p.kind, p.id), {state: 'fail'}); }
  }));
  return out;
}

// 07 고르기 목록: 조직 기록·사업 보고·저장한 글(글 없음, 종류마다 최근 20개). 같은 물음은 60초 안에 다시 묻지 않는다.
// 직접 쓴 글 줄이 잠근 폴더의 노트를 가리키면 뺀다(노트 목록과 같은 판정).
export async function pickRecords(q = '', kind = '', {hidden = () => false, rt = rtOf(), now = Date.now} = {}) {
  const key = `${scope(rt)}|${kind}|${String(q).replace(/\s+/g, '').toLowerCase()}`, had = picks.get(key);
  let rows = had && now() - had.at < KEEP_MS ? had.rows : null;
  if (!rows) {
    const got = await rpc(rt, 'app_embed_pick', {p_q: String(q).slice(0, 60), p_kind: kind});
    if (!Array.isArray(got?.rows)) throw new Error('unexpected');
    rows = got.rows; picks.set(key, {at: now(), rows});
    if (picks.size > 40) picks = new Map([...picks].slice(-20));
  }
  return rows.filter(r => !(r.note_id && hidden({metadata: {folder_id: r.folder_id ?? null, folder: r.folder ?? null}})));
}
