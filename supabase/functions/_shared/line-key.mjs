// Source of truth: app/line-key.mjs.
// Deployment-local copy; the regression compares everything below this banner byte for byte.
// 글자의 짧은 열쇠(해시) 하나. 앱 바탕(화면 설정 검사 → 다가오는 것·하루 계획)이 이 함수만 쓰므로, 노트 문서 규칙(ed-schema.mjs)이 딸려 오지 않게 가벼운 파일로 둔다(첫 화면 무게 문지기).
// family-remind-model.mjs가 같은 이름으로 다시 내보낸다. 서버 쪽 사본: supabase/functions/_shared/line-key.mjs.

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
