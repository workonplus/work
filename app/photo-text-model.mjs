// PHOTO-더하기 ⑤ 사진 속 글자 꺼내기(요청 4180번 ①-5, 설계 docs/design/photo-more-features.md 5절): 화면 글자와 앱 다리 답 읽기(순수, DOM 없음).
export const TEXT_WORD = Object.freeze({
  title: '사진 속 글자', wait: '글자 읽는 중…', none: '읽을 글자가 없어요', fail: '글자를 읽지 못했어요', retry: '다시',
  copy: '복사', copied: '복사했어요', copyFail: '복사하지 못했어요', note: '노트로',
  saving: '노트에 넣는 중…', saved: '노트에 넣었어요', open: '열기', saveFail: '노트에 넣지 못했어요', noPhoto: '사진은 넣지 못했어요',
});
const WHY = Object.freeze({none: '이 폰에서 사진을 찾지 못했어요.', big: '사진이 너무 커요.'});
/** 못 읽은 까닭 한 줄(모르면 빈 글). */
export const textWhy = error => WHY[error] || '';
/** 앱의 답 'photos:textdone:' 뒤 글 → {n, ok, text, error}. 모양이 다르면 null. 글은 어디에도 남기지 않고 돌려주기만 한다. */
export function textDone(raw) {
  let v = null; try { v = JSON.parse(raw); } catch { return null; }
  if (!Number.isInteger(v?.n)) return null;
  const ok = v.ok === true && typeof v.text === 'string';
  return {n: v.n, ok, text: ok ? v.text : '', error: ok ? '' : /^[a-z]{1,20}$/.test(v.error || '') ? v.error : 'failed'};
}
