// WP1(기준표 27절): 노트 '저장한 글' 칸의 직접 쓴 글 줄 — 순수 계산(node --test). 업무 자료 첫 화면 사슬에 있는 note-news-marks-model.mjs를 키우지 않게 따로 둔다.
import {isNoteRow} from './reading-model.mjs';

// 직접 쓴 글 줄(노트 한 장을 가리키는 줄)이면 그 노트 번호, 아니면 ''.
export const writtenNoteOf = e => (isNoteRow(e?.row) ? e.row.note_id : '');
// 노트 화면이 이미 아는 노트 글자로 줄을 맞춘다(방금 고친 제목이 바로 보이게). noteOf(id): {title, raw_text?} | undefined(모름). hidden(id): 잠근 폴더에 든 노트 — 제목 대신 '잠김', 찾기에서 뺀다.
export const HIDDEN_TITLE = '잠김';
export function liveSaved(entries, {noteOf = () => undefined, hidden = () => false} = {}) {
  return (entries || []).map(e => {
    const id = writtenNoteOf(e); if (!id) return e;
    if (hidden(id)) return {...e, hidden: true, row: {...e.row, note: {title: HIDDEN_TITLE, raw_text: ''}}};
    const now = noteOf(id); if (!now) return e;
    return {...e, row: {...e.row, note: {title: now.title, raw_text: now.raw_text ?? e.row.note?.raw_text ?? ''}}};
  });
}
