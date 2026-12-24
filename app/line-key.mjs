// 앱 점검 06(이슈 4488번): 글자의 짧은 열쇠(순수 함수). family-remind-model.mjs에서 옮겼다 —
// 앱 바탕(view-prefs.js → forget-seen-model → forget-upcoming-model)이 이 함수 하나 때문에 편집기 글 모양 묶음(ed-schema.mjs 등)을 받지 않게.
// 줄 글자의 짧은 열쇠(같은 글이면 같은 열쇠 — 줄 순서가 바뀌어도 본 기록이 따라간다). 글 내용은 저장하지 않는다.
export function lineKey(text) {
  let h1 = 0x811c9dc5, h2 = 5381;
  const s = String(text || '');
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = (Math.imul(h2, 33) + c) >>> 0;
  }
  return (h1.toString(36) + h2.toString(36)).slice(0, 13);
}
