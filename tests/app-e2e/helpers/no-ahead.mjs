// 미리 열기(app/open-ahead.mjs)를 끈다 — '데이터 아끼기' 설정을 켠 기기처럼(그 설정이면 앱이 미리 열지도, 화면 프로그램을 미리 받지도 않는다).
// 화면 하나의 첫 열기 요청 수·차례를 세는 시험, 요청을 붙들어 두는 시험이 쉬는 틈에 다른 화면을 미리 여는 읽기와 섞이지 않게 한다.
// 미리 열기 자체는 speed-switch.spec.mjs가 지킨다.
export const noAhead = page => page.addInitScript(() => Object.defineProperty(navigator, 'connection', {configurable: true, get: () => ({saveData: true})}));
