// 설정 칸을 통째로 다시 그려도 키보드 초점을 같은 줄에 남긴다(재발 방지 점검 RC5-02). 내 프로필 'AI 연결' 장의 두 칸(mcp-read-settings.js·ai-clients-settings.js)이 같이 쓴다.
// 줄은 그 줄의 data-* 속성으로 다시 찾는다(접는 줄의 제목은 그 접는 줄로). 저장하는 동안 잠깐 못 누르는 줄이면 다시 누를 수 있게 그려질 때 돌려준다.
// 사용자가 그 사이 다른 곳으로 초점을 옮겼으면 뺏지 않는다. 기기 저장 없음.
const dataOf = el => [...el.attributes].filter(a => a.name.startsWith('data-')).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
function pathOf(host, el) {
  if (!el || el === host || !host.contains(el)) return '';
  if (el.tagName === 'SUMMARY') { const box = dataOf(el.parentElement); return box && `${box} > summary`; }
  return dataOf(el);
}
/** draw를 감싸 초점을 남기는 함수를 돌려준다: const draw = focusKeeper(host); draw(() => { host.innerHTML = … }) */
export function focusKeeper(host) {
  let want = '';
  return paint => {
    const at = document.activeElement;
    if (at && at !== document.body) want = pathOf(host, at);
    paint();
    if (!want) return;
    const el = host.querySelector(want);
    if (!el) want = '';
    else if (!el.disabled) { want = ''; el.focus({preventScroll: true}); }
  };
}
