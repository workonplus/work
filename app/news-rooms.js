// 뉴스방 글(이슈 5430, 설계 docs/design/news-rooms.md): 글까지 모으던 텔레그램 단체 방의 글 한 편 = 사회운동 글 표의 'tg-<방 번호>' 줄(주인만 읽음 — 서버 정책).
// 본문은 앱에 없고 제목·날짜·텔레그램 주소만 있다. 첫 화면 사슬에 들지 않게 따로 둔 파일이다. 기기 저장 없음.
const q = v => encodeURIComponent(v);
const rt = () => window.KPTURuntime;
const workspaceOf = () => rt()?.context?.read?.()?.workspace?.id || '';
const first = r => (Array.isArray(r) ? r[0] || null : null);
export const isRoomKey = key => typeof key === 'string' && key.startsWith('tg-');

// ---- 서버 읽기 ----
// 이 글의 본문은 앱에 없다(2026-12-31 사용자 결정: 대화 사본을 앱에 두지 않음). 뉴스방 글이면 '본문 없음' 답을 돌려줘 화면이 원문 주소를 보이게 한다. 다른 글이면 null.
export async function readRoomBody(id) {
  const art = first(await rt().api(`/rest/v1/app_outside_articles?id=eq.${q(id)}&source_key=like.tg-*&select=id&limit=1`, {singleFlight: false}));
  return art ? {blocks: [], state: 'failed', reason: 'no_body', rule: null} : null;
}
// 글까지 모으는(모았던) 방의 이름·같은 단체 카탈로그 키. 못 읽으면 빈 목록(글은 방 열쇠로 보임).
export const readNewsRooms = () => rt().api(`/rest/v1/app_feed_rooms?workspace_id=eq.${q(workspaceOf())}&or=(news_mode.eq.posts,news_day.not.is.null)&select=room_key,room_label,news_source&order=room_key.asc&limit=200`, {singleFlight: false}).catch(() => []);

// ---- 단체 카탈로그에 방을 얹는 계산 ----
const KEY = /^[a-z0-9][a-z0-9-]{1,39}$/;
// rows(app_feed_rooms) → [{key 'tg-<방 번호>', name, source(같은 단체 카탈로그 키 | '')}]. 같은 단체가 카탈로그에 있으면 그 이름·색으로 보인다.
export function roomSources(rows, catalog = []) {
  return (Array.isArray(rows) ? rows : []).filter(r => typeof r?.room_key === 'string' && KEY.test('tg-' + r.room_key)).map(r => {
    const org = (catalog || []).find(s => s?.key === r.news_source);
    return {key: 'tg-' + r.room_key, name: org?.name || String(r.room_label || '').trim().slice(0, 40) || '텔레그램', source: org ? org.key : ''};
  });
}
// [매체 ▾] 창·이름 찾기에 쓸 단체 표: 카탈로그 + 카탈로그에 없는 단체의 방.
export const withRooms = (catalog, rooms) => [...(catalog || []), ...(rooms || []).filter(r => !r.source).map(r => ({key: r.key, name: r.name, group: 'movement', lang: 'ko'}))];
// 고른 단체 키 → 그 단체 방 글까지(null = 거르지 않음 그대로).
export const keysWithRooms = (keys, rooms) => (keys ? [...keys, ...(rooms || []).filter(r => r.source && keys.includes(r.source)).map(r => r.key)] : keys);
