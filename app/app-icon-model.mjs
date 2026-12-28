// BRAND-복둥닷컴 ②(2026-12-29 사용자 결정): 고를 수 있는 앱 아이콘 — 강아지 그림 일곱(00~06)과 바탕색. 화면·서버 호출 없음(tests/app-icon-model.test.mjs).
// 저장 모양은 서버 화면 기억 view_prefs.app_icon = {face:'00'~'06', bg:'own'|'ink'|…}(DB 검사 20270109000000_profile_view_prefs_app_icon·view-prefs.js와 같은 값).
// 고르지 않은 사람·기본값(그림 00 + 먹색)은 칸을 두지 않는다. 그림 02는 크림 바탕이 그려져 있어 바탕색이 없다 — 고른 bg는 지우지 않고 두어 다른 그림으로 돌아오면 이어진다.
// 작은 그림(…-128.png)은 scripts/app-icon/build-app-icons.py가 얼굴 자리·크기까지 맞춰 만든다. 그래서 여기서는 그대로 꽉 채워 그린다.
export const APP_FACES = Object.freeze([
  Object.freeze({id: '00', name: '강아지 1', own: '#6d8d66', src: './icons/faces/00-128.png'}),
  Object.freeze({id: '01', name: '강아지 2', own: '#1e3b2a', src: './icons/faces/01-128.png'}),
  Object.freeze({id: '02', name: '강아지 3', own: '#fef2e0', src: './icons/faces/02-128.png', fixed: true}),
  Object.freeze({id: '03', name: '강아지 4', own: '#101d37', src: './icons/faces/03-128.png'}),
  Object.freeze({id: '04', name: '강아지 5', own: '#4f6f96', src: './icons/faces/04-128.png'}),
  Object.freeze({id: '05', name: '강아지 6', own: '#2a2b31', src: './icons/faces/05-128.png'}),
  Object.freeze({id: '06', name: '강아지 7', own: '#af5f50', src: './icons/faces/06-128.png'}),
]);
export const APP_BGS = Object.freeze([
  Object.freeze({id: 'own', name: '그림 색'}), // 그림마다 정해 둔 색(위 own)
  Object.freeze({id: 'ink', name: '먹색', hex: '#2b2f36'}),
  Object.freeze({id: 'green', name: '초록', hex: '#6d8d66'}),
  Object.freeze({id: 'khaki', name: '카키', hex: '#5e6240'}),
  Object.freeze({id: 'ochre', name: '황토', hex: '#a07c45'}),
  Object.freeze({id: 'chestnut', name: '밤색', hex: '#5b4030'}),
]);
export const DEFAULT_ICON = Object.freeze({face: '00', bg: 'ink'});
const faceById = id => APP_FACES.find(f => f.id === id);
const bgById = id => APP_BGS.find(b => b.id === id);
/** 저장값·고른 값 → 늘 온전한 {face, bg}. 모르는 값은 기본. */
export function iconOf(value) {
  const face = faceById(value?.face), bg = bgById(value?.bg);
  return face && bg ? {face: face.id, bg: bg.id} : {...DEFAULT_ICON};
}
export const sameIcon = (a, b) => a.face === b.face && a.bg === b.bg;
export const isDefaultIcon = icon => sameIcon(iconOf(icon), DEFAULT_ICON);
/** 서버에 보낼 값. 기본이면 null(칸을 지움). */
export const storedIcon = icon => (isDefaultIcon(icon) ? null : iconOf(icon));
export const faceOfIcon = icon => faceById(iconOf(icon).face);
/** 그림 02는 크림 바탕 하나뿐이라 바탕색을 고를 수 없다. */
export const bgLocked = icon => faceOfIcon(icon).fixed === true;
/** 이 그림에 그 바탕을 깔면 무슨 색인가. */
export const colorOf = (faceId, bgId) => { const face = faceById(faceId); return face.fixed ? face.own : bgById(bgId)?.hex || face.own; };
/** 설정 줄 오른쪽 요약: '강아지 1 · 먹색', 그림 02는 '강아지 3'. */
export const iconText = value => { const icon = iconOf(value), face = faceById(icon.face); return face.fixed ? face.name : `${face.name} · ${bgById(icon.bg).name}`; };

// 폰 앱 다리 글(기존 다리와 같은 '이름:일:{…}' 모양). 받는 쪽은 폰 앱(android-app).
//   화면 → 앱 'app-icon:state'(할 수 있나?) · 앱 → 화면 'app-icon:state:…'(할 수 있음. 'app-icon:state:none'은 못 함, 옛 앱은 답이 없음)
//   화면 → 앱 'app-icon:set:{"face":"04","bg":"own"}'
export const PHONE_ICON_ASK = 'app-icon:state';
export const phoneCanIcon = data => typeof data === 'string' && data.startsWith('app-icon:state:') && data !== 'app-icon:state:none';
export const phoneIconMessage = value => { const icon = iconOf(value); return 'app-icon:set:' + JSON.stringify({face: icon.face, bg: bgLocked(icon) ? 'own' : icon.bg}); };
