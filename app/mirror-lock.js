// 거울 노트 잠금(feature-lock.js 노트 폴더 잠금의 한 갈래): 사업 보고·조직 기록은 서버가 노트로도 비춰 둔다(거울 노트 — app_notes.record_kind·record_ref).
// 그 거울 노트가 지금 가려진 폴더에 있으면, 같은 글을 보고·기록 이름으로 보여 주는 자리(넣은 기록·연결 줄·고르기 목록)도 가려야 한다. 그 판정은 이 파일 한 곳이다.
//  - meeting = 그 보고의 노트(report), org_record·record_link(조직에 연결한 잊지 말기 글) = 그 조직의 노트(org).
//  - share_page(공유 페이지 — 제목이 게시한 노트의 사본)·reading(저장한 글의 '직접 쓴 글') = 그 줄이 가리키는 노트(note_id). 노트 없는 줄은 잠글 것이 없다.
//  - 잠근 폴더가 하나도 없으면 아무것도 묻지 않는다. 있으면 폴더 두 칸만 읽는다(글은 받지 않음). 아직 모르거나 못 읽었으면 가린다.
//  - 화면 가림이다(보안 경계는 서버 RLS). 메모리에만 둔다.
const lock = () => globalThis.window?.KPTUFeatureLock;
const OWNED = {org_record: 'app_suborganization_updates', record_link: 'app_record_links'}; // 기록 → 조직을 적어 둔 표
const NOTED = {share_page: ['app_note_share_pages', 'page_id'], reading: ['app_reading_items', 'id']}; // 줄 → 노트를 적어 둔 표와 줄 번호 칸
export const MIRRORED = Object.freeze(['meeting', ...Object.keys(OWNED), ...Object.keys(NOTED)]);
const FOLDER = 'folder_id:metadata->folder_id,folder:metadata->folder';
const known = new Map(); // 종류:id → 거울 노트({metadata}) | null(거울 없음)
const placeOf = n => ({metadata: {folder_id: n.folder_id ?? null, folder: n.folder ?? null}});
const keyOf = (kind, id) => `${kind}:${String(id || '').toLowerCase()}`;
// 화면이 물은 적 있는 기록(최근 것만). 잠근 폴더가 없을 때는 읽지 않고 두었다가, 잠금이 걸리면 그때 한 번에 읽고 알린다(잠그지 않은 기록까지 가려진 채로 남지 않게).
const asked = new Map(), ASKED_MAX = 500;
export const MIRROR_EVENT = 'kptu:mirror-lock-known';
if (typeof window !== 'undefined') {
  window.addEventListener('kptu:session-changed', () => { known.clear(); asked.clear(); });
  window.addEventListener('kptu:feature-lock-changed', () => {
    const miss = locking() ? [...asked.values()].filter(r => !mirrorKnown(r.type, r.ref)) : [];
    if (miss.length) void askMirrors(miss).then(() => window.dispatchEvent(new Event(MIRROR_EVENT)));
  });
}

const locking = () => { const l = lock(); if (!l?.notesHidden) return false; const folders = l.noteFolderLocks?.(); return folders ? folders.length > 0 : l.settings?.()?.has_pin !== false; };
export const notesHiddenNow = () => !!lock()?.notesHidden?.();

// refs: [{type, ref}] (거울이 없는 종류는 지나친다). 읽었으면 true. 못 읽은 것은 '모름'으로 남아 가려진다.
export async function askMirrors(refs, rt = window.KPTURuntime) {
  const ids = kind => [...new Set((refs || []).filter(r => r?.type === kind && r.ref).map(r => String(r.ref).toLowerCase()))];
  const want = MIRRORED.map(kind => [kind, ids(kind)]).filter(([, list]) => list.length);
  if (!want.length) return true;
  for (const [kind, all] of want) for (const id of all) { asked.delete(keyOf(kind, id)); asked.set(keyOf(kind, id), {type: kind, ref: id}); }
  while (asked.size > ASKED_MAX) asked.delete(asked.keys().next().value);
  const l = lock();
  if (l && !l.settings?.() && !l.readFailed?.()) await l.ready?.(); // 잠금 설정을 아직 모르면 안 뒤에 판정한다
  if (!locking()) return true;
  const ws = encodeURIComponent(rt?.context?.read?.()?.workspace?.id || '');
  const list = async path => { const rows = await rt.api(path, {singleFlight: false}); if (!Array.isArray(rows)) throw new Error('unexpected'); return rows; };
  const part = async (all, read) => { const out = []; for (let i = 0; i < all.length; i += 100) out.push(...await read(all.slice(i, i + 100).map(encodeURIComponent).join(','))); return out; };
  const mirrors = async (kind, all) => new Map((await part([...new Set(all)], some => list(`/rest/v1/app_notes?workspace_id=eq.${ws}&kind=eq.note&record_kind=eq.${kind}&record_ref=in.(${some})&select=record_ref,${FOLDER}`)))
    .map(n => [String(n.record_ref).toLowerCase(), placeOf(n)]));
  const pointed = async (kind, all) => {
    const [table, col] = NOTED[kind], rows = await part(all, some => list(`/rest/v1/${table}?workspace_id=eq.${ws}&${col}=in.(${some})&select=ref:${col},note_id`));
    const ids = [...new Set(rows.map(r => r.note_id).filter(Boolean))];
    const notes = new Map((ids.length ? await part(ids, some => list(`/rest/v1/app_notes?workspace_id=eq.${ws}&kind=eq.note&id=in.(${some})&select=id,${FOLDER}`)) : []).map(n => [n.id, placeOf(n)]));
    if (kind === 'share_page') for (const id of all) known.set(keyOf(kind, id), null); // 게시한 노트가 없는 페이지는 이 표에 줄이 없다
    for (const r of rows) { const key = keyOf(kind, r.ref); if (!r.note_id) known.set(key, null); else if (notes.has(r.note_id)) known.set(key, notes.get(r.note_id)); else known.delete(key); } // 휴지통에 간 노트는 모름
  };
  try {
    await Promise.all(want.map(async ([kind, all]) => {
      for (const id of all) known.delete(keyOf(kind, id)); // 폴더를 옮겼을 수 있다: 옛 답을 믿지 않는다
      if (kind === 'meeting') { const notes = await mirrors('report', all); for (const id of all) known.set(keyOf(kind, id), notes.get(id) || null); return; }
      if (NOTED[kind]) { await pointed(kind, all); return; }
      const rows = await part(all, some => list(`/rest/v1/${OWNED[kind]}?id=in.(${some})&select=id,organization_id`));
      const orgs = rows.map(r => r.organization_id).filter(Boolean).map(v => String(v).toLowerCase()), notes = orgs.length ? await mirrors('org', orgs) : new Map();
      for (const r of rows) known.set(keyOf(kind, r.id), notes.get(String(r.organization_id || '').toLowerCase()) || null); // 답에 없는 기록(휴지통 등)은 모름으로 남는다
    }));
    return true;
  } catch { return false; }
}
export const mirrorKnown = (kind, id) => known.has(keyOf(kind, id));
// 지금 가려야 하나. 잠금을 풀었거나 잠근 폴더가 없으면 아니다.
export function mirrorHidden(kind, id, hidden = note => !!lock()?.noteHidden?.(note)) {
  if (!MIRRORED.includes(kind) || !notesHiddenNow()) return false;
  if (!mirrorKnown(kind, id)) return true;
  const note = known.get(keyOf(kind, id));
  return !!note && hidden(note);
}
