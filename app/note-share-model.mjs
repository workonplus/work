// S71-69 SHARE-글공유 ②(사용자 결정 2026-11-26 "노트는 본문을 공유 / 노트가 텍스트만 있지 않은 경우 html 또는 pdf 또는 링크로 공유 묻기"):
// 노트 보내기 계산 한 곳(화면 없음, 시험 가능): 보낼 글·파일 이름·알림 글. 화면 쪽은 note-share.js·basket-notes.js.
// V91-NM1 ②: 글만 있는 노트를 바로 보내던 판정과 고르기 칸은 [공유…] 창 하나(note-share-panel-model.mjs)로 바뀌어 지웠다 — 창의 보내기 칸 [글만][PDF][HTML].
import {cleanDoc} from './ed-schema.mjs';
import {toPlain} from './ed-text.mjs';
import {exportFileName} from './note-board-export-model.mjs';

export const NOTE_SHARE_NOTE = Object.freeze({copied: '복사했어요', copyFail: '복사하지 못했어요. 다시 눌러 주세요.', noText: '보낼 글이 없어요', making: '파일을 만드는 중이에요…', saved: '파일을 다운로드했어요', again: '공유 창이 막혔어요. [보내기]를 한 번 더 눌러 주세요.', failed: '파일을 만들지 못했어요. 다시 눌러 주세요.', linkFail: '링크를 만들지 못했어요. 다시 시도해 주세요.'});

const hasDocValue = note => !!cleanDoc(note?.doc);
// 보낼 글: 제목 + 빈 줄 + 본문(서식 없는 글). 둘 다 비면 null.
export function noteShareText(note) {
  const title = String(note?.title || '').replace(/\s+/g, ' ').trim();
  const body = (hasDocValue(note) ? toPlain(note.doc) : String(note?.raw_text || '').replace(/\r\n?/g, '\n')).trim();
  if (!title && !body) return null;
  return {title, body, text: title && body ? `${title}\n\n${body}` : title || body};
}
// 내려받을·보낼 파일 이름: '노트 제목 2026-11-27.pdf' — 보드 내보내기와 같은 규칙(note-board-export-model.mjs exportFileName).
export const noteFileName = (title, ext, at) => exportFileName(String(title || '').trim() || '노트', ext, at);
