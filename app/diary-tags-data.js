// 하루 기록 해시태그 읽기(migration 20261229140000, 운영자 작업공간만 — 서버가 거절). 글을 통째로 받지 않는다. 홈·노트가 함께 싣는 diary-data.js와 따로 둔다(첫 화면 무게).
const call = async (rt, name, body) => {
  const id = rt.context.read()?.workspace?.id;
  if (!id) throw new Error('업무 공간을 확인할 수 없어요.');
  return rt.api('/rest/v1/rpc/' + name, {method: 'POST', body: {p_workspace_id: id, ...body}, singleFlight: false});
};
// [[날짜, '#'이 든 낱말들]] — 새 날 먼저.
export const readDiaryTagWords = rt => call(rt, 'app_diary_tag_words', {});
// 고른 날들의 목록 줄: raw_text 칸에는 글 앞 두 줄만 온다.
export async function readDiaryShortRows(days, rt) {
  const rows = days.length ? await call(rt, 'app_diary_short_rows', {p_days: days}) : [];
  return Array.isArray(rows) ? rows : [];
}
