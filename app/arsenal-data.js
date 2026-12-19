// 아스날 경기 자료(app/arsenal/matches.js, 고전 스크립트 window.ARSENAL_MATCHES)를 쓸 때 한 번만 불러온다.
// 쓰는 곳: 아스날 화면(arsenal.js), 돌아보기 보고서의 경기 칸(review-report-data.js). 실패하면 다음에 다시 부를 수 있다.
const DATA_SRC = './arsenal/matches.js';
let flight = null;
export function loadArsenalMatches() {
  if (Array.isArray(window.ARSENAL_MATCHES)) return Promise.resolve(window.ARSENAL_MATCHES);
  return flight ||= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = DATA_SRC; script.async = true; script.dataset.arsenalData = '';
    script.onload = () => Array.isArray(window.ARSENAL_MATCHES) ? resolve(window.ARSENAL_MATCHES) : reject(new Error('arsenal data'));
    script.onerror = () => { script.remove(); reject(new Error('arsenal data')); };
    document.head.append(script);
  }).finally(() => { flight = null; });
}
