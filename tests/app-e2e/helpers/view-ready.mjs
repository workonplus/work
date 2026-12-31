// 화면을 처음 열거나 새로고침한 뒤, 그 화면의 프로그램을 다 받고 첫 그림까지 끝났다는 앱의 신호를 기다린다(view-loader.js isLoaded).
// 느린 첫 열기를 긴 대기 시간으로 기다리지 않기 위한 것 — 이 뒤에 보는 것은 기본 대기로 충분하다.
export const viewReady = (page, view) =>
  page.waitForFunction(v => window.KPTURouter?.current === v && window.KPTUViewLoader?.isLoaded(v), view);
