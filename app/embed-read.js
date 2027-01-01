// 기록 넣기 06(요청 요청 4980, docs/design/note-record-embed.md 3·6절): 넣은 기록을 읽는 한 곳.
//  - 노트는 화면이 가진 글(요청 없음), 그 밖은 rpc/app_embed_read 한 번(50개씩, 전체 글은 3개씩). 권한은 서버(부른 사람의 RLS)가 정한다.
//  - 받은 것은 이 화면 메모리에만 60초 둔다(기기에 저장하지 않는다). 원본에 다녀오면 forgetEmbed로 그 칸만 버린다.
//  - 잠긴 노트는 묻지 않는다. 서버 답의 폴더 칸으로 잠금을 다시 판정해 잠겼으면 받은 글을 버린다(embed-model.mjs guardRow).
//  - 사업 보고·조직 기록은 그 거울 노트가 잠근 폴더에 있으면 같은 글이므로 똑같이 버린다(아래 hideMirrors, 판정은 mirror-lock.js). 칸을 그리는 모든 화면·보내기 파일이 readEmbeds를 지난다.
import {embedKey, embedPlan, embedsOf, localRow, guardRow, askChunks, photoHome} from './embed-model.mjs';
import {featuresNow, myFeaturesOrNull} from './my-features.js';
import {askMirrors, mirrorHidden, mirrorKnown, notesHiddenNow, MIRRORED} from './mirror-lock.js';

// 새 기능은 운영자만(요청 요청 5071): 서버 허용 표의 full_app 키가 있는 작업공간에서만 칸을 그리고 넣는 입구를 낸다. 아직 모르면 그리지 않는다.
// 화면 숨김은 보안이 아니다 — 서버 함수(app_embed_read·app_embed_pick)가 같은 키로 거절한다(DB 20261227041000).
export const EMBED_FEATURE = 'full_app';
export const embedOn = (rt = window.KPTURuntime) => { const got = featuresNow(rt); return Array.isArray(got) && got.includes(EMBED_FEATURE); };

// 노트를 읽기만 하는 화면(업무 자료의 노트 읽기·기록 창·연결 칸의 원문)이 embed-view.js fillEmbeds에 줄 것. 넣은 기록이 없거나 이 작업공간에 없는 기능이면 null(노트 화면과 같은 판정).
// from: [원본 열기]를 누른 자리(link-open.js openLinkTarget의 from). 없으면 칸을 보이기만 한다.
export async function readerEmbeds(note, {from = null, rt = window.KPTURuntime} = {}) {
  if (!embedsOf(note?.doc).length) return null;
  if (!Array.isArray(featuresNow(rt))) await myFeaturesOrNull(rt);
  if (!embedOn(rt)) return null;
  return {selfId: () => note.id || '', hidden: n => !!window.KPTUFeatureLock?.noteHidden?.(n),
    ...(from ? {open: (kind, id, trigger) => void window.KPTULinkOpen({type: kind, ref: id}, {...from, trigger})} : {})};
}

export const KEEP_MS = 60000;
const rtOf = () => window.KPTURuntime;
const scope = rt => { const now = rt?.context?.read?.(); return `${now?.user?.id || ''}|${now?.workspace?.id || ''}`; };
const kept = new Map(); // scope|종류.id|f·h → {at, row}
let picks = new Map(); // 고르기 목록(07): scope|종류|찾는 말 → {at, rows}
// 받아 둔 답의 자리: 전체 글(f) · 앞 몇 줄(h) · 앞 글 없이 제목만(t — 넣은 글 안의 칸)이 서로 섞이지 않게 따로 둔다.
const mode = p => p?.full ? 'f' : p?.head === false ? 't' : 'h';
const slot = (rt, kind, id, how) => `${scope(rt)}|${embedKey(kind, id)}|${how}`;
// 받아 둔 제목(종류.id → 제목): 복사·한글 내보내기가 이름으로 쓴다(새로 묻지 않는다). 그리는 부품(embed-view.js)이 채운다.
const titles = new Map();
export const rememberTitle = (kind, id, title) => { if (title) titles.set(embedKey(kind, id), String(title)); };
export const embedTitle = ({kind, id} = {}) => titles.get(embedKey(kind, id)) || '';
export function clearEmbeds() { kept.clear(); picks.clear(); titles.clear(); }
if (typeof window !== 'undefined') for (const type of ['kptu:session-changed', 'kptu:feature-lock-changed']) window.addEventListener(type, clearEmbeds);
export function forgetEmbed(kind, id, rt = rtOf()) { for (const how of ['f', 'h', 't']) kept.delete(slot(rt, kind, id, how)); }

const rpc = (rt, name, body) => rt.api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});

// 서버 답에는 첨부가 없다: 전체 글에 사진이 있으면 담긴 노트의 첨부 칸만 같은 owner RLS로 읽어 줄에 붙인다(받아 둔 답에도 남는다). 못 읽으면 글은 그대로, 사진은 빈 자리.
async function addPhotos(rt, out) {
  const ws = rt?.context?.read?.()?.workspace?.id, homes = [];
  for (const [key, row] of out) { const at = key.indexOf('.'), home = photoHome(key.slice(0, at), key.slice(at + 1), row); if (home) homes.push({...home, row}); }
  if (!ws) return;
  await Promise.all(['id', 'record_ref'].map(async by => {
    const mine = homes.filter(h => h.by === by); if (!mine.length) return;
    try {
      const rows = await rt.api(`/rest/v1/app_notes?workspace_id=eq.${encodeURIComponent(ws)}&kind=eq.note${by === 'record_ref' ? '&record_kind=eq.report' : ''}&${by}=in.(${[...new Set(mine.map(h => h.id))].map(encodeURIComponent).join(',')})&select=id,attachments${by === 'record_ref' ? ',record_ref' : ''}`, {singleFlight: false});
      for (const h of mine) { const note = (rows || []).find(n => n[by] === h.id); if (note) h.row.photos = {id: note.id, attachments: note.attachments || []}; }
    } catch { /* 사진만 빈 자리 */ }
  }));
}

// 돌려주기 직전의 마지막 잠금 판정(받아 둔 답·막 온 답 모두). 거울 노트를 못 읽어 모르면 'fail'([다시]가 있는 닫힌 모양) — 모르는 채 열지 않는다.
async function hideMirrors(rt, out, hidden) {
  const mine = [...out].map(([key, row]) => { const at = key.indexOf('.'); return {key, row, type: key.slice(0, at), ref: key.slice(at + 1)}; });
  const ok = await askMirrors(mine.filter(m => m.row.state === 'live' || m.row.state === 'trash'), rt);
  for (const {key, row, type, ref} of mine) {
    if (row.state !== 'live' && row.state !== 'trash') continue;
    if (mirrorHidden(type, ref, hidden)) out.set(key, {state: ok || mirrorKnown(type, ref) ? 'lock' : 'fail'});
    else if (row.state === 'trash' && MIRRORED.includes(type) && notesHiddenNow()) out.set(key, {state: 'trash', title: '', ...(row.via ? {via: row.via} : {})}); // 휴지통 기록은 거울 노트도 휴지통이라 폴더를 모른다: 제목은 보이지 않는다
    else out.set(key, guardRow(row, hidden));
  }
}

// refs: [{kind, id, full?, head?}] → Map(종류.id → 줄). 줄 state: live·trash·gone·lock·self·unknown·fail.
// ctx: {selfId, notes, hidden(note), hasBody(note), titleOf(note)}. 서버에 물은 것 가운데 실패한 묶음은 state 'fail'(다른 칸은 그대로).
export async function readEmbeds(refs, {selfId = '', notes = null, hidden = () => false, hasBody, titleOf, rt = rtOf(), now = Date.now} = {}) {
  const out = new Map(), ask = [], rank = new Map(); // rank: 같은 기록을 여러 모양으로 물었으면 글이 가장 많은 답(전체 > 앞 몇 줄 > 제목만)을 남긴다
  const RANK = {f: 3, h: 2, t: 1};
  const put = (p, row) => { const key = embedKey(p.kind, p.id), r = RANK[mode(p)]; if ((rank.get(key) || 0) > r) return; rank.set(key, r); out.set(key, row); };
  for (const p of embedPlan(refs, {selfId, notes, hidden, ...(hasBody ? {hasBody} : {})})) {
    const key = embedKey(p.kind, p.id);
    if ((rank.get(key) || 0) >= RANK[mode(p)] || (out.has(key) && !rank.has(key))) continue;
    if (p.from === 'self' || p.from === 'lock' || p.from === 'unknown') { out.set(key, {state: p.from}); continue; }
    if (p.from === 'local') { out.set(key, localRow(p.note, {full: !!p.full, titleOf})); continue; }
    const had = kept.get(slot(rt, p.kind, p.id, mode(p)));
    if (had && now() - had.at < KEEP_MS) { put(p, guardRow(had.row, hidden)); continue; }
    if (!ask.some(a => a.kind === p.kind && a.id === p.id && mode(a) === mode(p))) ask.push(p);
  }
  await Promise.all(askChunks(ask).map(async chunk => {
    try {
      const got = await rpc(rt, 'app_embed_read', {p_refs: chunk.map(p => ({type: p.kind, ref: p.id, ...(p.full ? {full: true} : {}), ...(p.head === false ? {head: false} : {})}))});
      const rows = Array.isArray(got?.rows) ? got.rows : null;
      if (!rows || rows.length !== chunk.length) throw new Error('unexpected');
      chunk.forEach((p, i) => {
        const row = rows[i] && typeof rows[i] === 'object' ? rows[i] : {state: 'gone'};
        kept.set(slot(rt, p.kind, p.id, mode(p)), {at: now(), row});
        put(p, guardRow(row, hidden));
      });
    } catch { for (const p of chunk) if (!rank.has(embedKey(p.kind, p.id))) out.set(embedKey(p.kind, p.id), {state: 'fail'}); }
  }));
  await addPhotos(rt, out);
  await hideMirrors(rt, out, hidden);
  return out;
}

// 07 고르기 목록: 조직 기록·사업 보고·저장한 글(글 없음, 종류마다 최근 20개). 같은 물음은 60초 안에 다시 묻지 않는다.
// 직접 쓴 글 줄이 잠근 폴더의 노트를 가리키거나, 보고·조직 기록의 거울 노트가 잠근 폴더에 있으면 뺀다(노트 목록과 같은 판정).
export async function pickRecords(q = '', kind = '', {hidden = () => false, rt = rtOf(), now = Date.now} = {}) {
  const key = `${scope(rt)}|${kind}|${String(q).replace(/\s+/g, '').toLowerCase()}`, had = picks.get(key);
  let rows = had && now() - had.at < KEEP_MS ? had.rows : null;
  if (!rows) {
    const got = await rpc(rt, 'app_embed_pick', {p_q: String(q).slice(0, 60), p_kind: kind});
    if (!Array.isArray(got?.rows)) throw new Error('unexpected');
    rows = got.rows; picks.set(key, {at: now(), rows});
    if (picks.size > 40) picks = new Map([...picks].slice(-20));
  }
  await askMirrors(rows, rt);
  return rows.filter(r => !mirrorHidden(r.type, r.ref, hidden) && !(r.note_id && hidden({metadata: {folder_id: r.folder_id ?? null, folder: r.folder ?? null}})));
}
