// UI-업로드말(S70-41, 2026-11-25 사용자 "올리기는 업로드로 그리고 … 클립 그거 붙어있어야함"): 파일을 올리는 단추 글자는 '업로드',
// 앞에 클립 아이콘(노트·업데이트 [첨부] 단추와 같은 그림, 이모지 글자 아님). 기준표 docs/design/ui-words.md.
// 단추마다 그림을 따로 쓰지 않고 이 한 곳에서 꺼내 쓴다.
export const UPLOAD_WORD = '업로드';
export const CLIP_SVG = '<svg class="up-clip" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false"><path d="M13.2 7.6 8.1 12.7a3.3 3.3 0 0 1-4.7-4.7l5.4-5.4a2.2 2.2 0 0 1 3.1 3.1L6.6 11a1.1 1.1 0 0 1-1.6-1.6l4.8-4.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
// 단추 안 HTML: 클립 + 글자. text는 고정 글자('업로드'·'파일 업로드' 등)만 넘긴다.
export const uploadLabelHtml = (text = UPLOAD_WORD) => `${CLIP_SVG}<span class="up-clip-t">${esc(text)}</span>`;
// 이미 만든 단추에 클립 + 글자를 넣는다(DOM으로 만드는 화면용).
export function putUploadLabel(button, text = UPLOAD_WORD) {
  if (!button) return button;
  button.innerHTML = uploadLabelHtml(text);
  button.classList.add('up-clip-btn');
  return button;
}
// PHOTO-실패단추(2026-12-09 16:21 사용자 결정, 요청 #3668): 올리지 못한 자리·줄의 단추는 [다시 올리기]·[지우기].
// 위 '업로드'(파일 고르기·올리기 단추)와 기준표의 '지우기 → 삭제'에서 이 두 단추만 예외다(docs/design/ui-words.md 'PHOTO-실패단추' 줄).
export const RETRY_UPLOAD_WORD = '다시 올리기';
export const DROP_FAILED_WORD = '지우기'; // ui-words-ok — 실패 자리 단추 이름(사용자 결정)
