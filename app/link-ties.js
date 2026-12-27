// LINK-서로연결(요청 4325): app_record_ties를 읽고 옮기는 낮은 부품과 '연결이 바뀜' 알림 하나. 다른 부품을 부르지 않는다(메모·밑줄 저장소가 순환 없이 쓰게).
const rpc = (name, body) => window.KPTURuntime.api(`/rest/v1/rpc/${name}`, {method: 'POST', body, singleFlight: false});

// 서버는 한 번에 끝점 200개까지 묻고 1,000줄까지 답한다. 넘치면(more) 끝점을 반으로 나눠 다시 묻는다.
const ASK = 200;
export async function readTieRows(refs) {
  if (refs.length > ASK) return [...await readTieRows(refs.slice(0, ASK)), ...await readTieRows(refs.slice(ASK))];
  if (!refs.length) return [];
  const got = await rpc('app_ties_read', {p_refs: refs});
  if (got?.more && refs.length > 1) { const half = refs.length >> 1; return [...await readTieRows(refs.slice(0, half)), ...await readTieRows(refs.slice(half))]; }
  return Array.isArray(got?.rows) ? got.rows : [];
}
// 연결이 바뀐 것을 알리는 한 곳: 떠 있는 연결 줄·밑줄 ↔N·메모 '연결 N'이 다시 읽는다. from = 이미 스스로 다시 읽은 연결 줄.
export const tiesChanged = (from = null) => window.dispatchEvent(new CustomEvent('kptu:ties-changed', {detail: {from}}));
// 밑줄·메모를 [되돌리기]해 새 id가 되면 연결을 옮긴다(설계 4-4). 옮길 것이 없으면 서버가 0.
export async function moveTies(type, from, to) {
  if (!from || !to || from === to) return 0;
  const got = await rpc('app_tie_move', {p_type: type, p_from: from, p_to: to});
  if (got?.moved || got?.merged) tiesChanged();
  return got?.moved || 0;
}
