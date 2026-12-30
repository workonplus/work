// REC-말로남기기(요청 4213): '말로 남기기' 창의 [넣기] — 넣을 곳 넷에 글을 넣고, 되돌리기 함수를 돌려준다. 새 저장 길·새 표 없음.
// - 일기: 오늘(서울) 일기 끝에 '· 14:20 글' 한 줄. 문단을 나눈 글이면 문단마다 한 줄(첫 줄에만 시각), 한 번에 저장한다(요청 5457). DAY-합치기(DAYFIX3): 홈 '오늘 한 일' 줄 더하기와 같은 한 길
//   (journal-data.js changeWorkDay → day-lines-model.mjs applyDayLines — 다른 줄·빈 줄·편집기 문단은 그대로, 판 비교 저장, 새 일기는
//   다른 기록처럼 AI 재료). 넣은 뒤 kptu:day-lines-changed로 홈 '오늘 한 일' 목록을 맞춘다.
//   되돌리기: 그 줄들만 뺀다(같은 길 removeLines — 글이 다 비고 사진도 없으면 그날 일기 행이 지워진다). 그사이 한 줄이라도 바뀌었거나 없어졌으면 덮어쓰지 않음.
// - 노트: 새 노트 한 장(basket-data.js createNoteDoc, 제목 = 첫 줄). 되돌리기는 그 노트를 휴지통으로(30일 안 되살리기, basket-record-delete.js).
// - 업무노트: 기존 '기억할 것으로 보내기'와 같은 길(family-note-send.js addLine kind 'work', '☐ 글' 한 줄). 업무 노트가 아직 없으면
//   폴더를 묻지 않고 폴더 밖에 만든다(창 위에 또 창을 띄우지 않음). 되돌리기는 그 줄 하나만 뺀다(undoDone).
// - 가족노트(요청 5457): 같은 길(addLine kind 'family') — 가족 노트 맨 위 '☐ 글' 한 줄. 노트가 아직 없으면 '가족' 폴더에 저절로 만든다(창을 띄우지 않음).
//   가족 노트에만 쓰는 확인은 그 길(note-append.js familyOnly)이 그대로 한다. 긴 말(300자 넘음)도 자르지 않고 한 줄로 넣는다(listNoteLine).
// 실패하면 던진다(부른 창은 닫히지 않고 글을 그대로 둔다). 기기에 아무것도 저장하지 않는다.
import {plainToDocKeep} from './ed-markdown.mjs';
import {seoulClock, seoulDateKey} from './meeting-time.js';
import {diaryLines, cleanVoice, destOf, DEST_LABEL} from './voice-model.mjs';

const conflict = {status: 'conflict'};
// 이어진 줄 여러 개(말로 남기기의 문단 나눈 글)를 통째로 뺀다. 더한 자리에 그대로 없으면 같은 줄들이 이어진 곳을 찾고, 하나라도 바뀌었거나 사이에 줄이 끼었으면 아무것도 빼지 않는다.
const removeLines = (index, before) => lines => {
  const same = at => before.every((line, i) => lines[at + i] === line);
  const at = same(index) ? index : lines.findIndex((_, i) => same(i));
  if (at < 0) throw Object.assign(new Error('이 줄이 그사이 바뀌거나 삭제됐어요.'), {code:'line_missing'});
  return [...lines.slice(0, at), ...lines.slice(at + before.length)];
};

async function putDiary(text, rt, now) {
  const day = seoulDateKey(now), added = diaryLines(text, seoulClock(now));
  if (!added.length) throw new Error('넣을 글이 없어요.');
  const {readWorkDay, changeWorkDay} = await import('./journal-data.js');
  const told = row => { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:day-lines-changed', {detail: {day, row}})); };
  let at = -1;
  const {row} = await changeWorkDay({day, row: await readWorkDay(day, rt), change: lines => { at = lines.length; return [...lines, ...added]; }}, rt);
  told(row);
  return async () => {
    try {
      const back = await changeWorkDay({day, row: await readWorkDay(day, rt), change: removeLines(at, added)}, rt);
      told(back.row);
      return {status: 'ok'};
    } catch (error) {
      if (error?.code === 'line_missing' || error?.code === 'line_formatted') return conflict;
      throw error;
    }
  };
}

async function putNote(text, rt) {
  const [{createNoteDoc, noteTitleFromText}, {deleteNoteOriginal}] = await Promise.all([import('./basket-data.js'), import('./basket-record-delete.js')]);
  const doc = plainToDocKeep(text);
  const saved = await createNoteDoc({title: [...noteTitleFromText(text)].slice(0, 40).join('') || '새 노트', raw_text: text, doc}, rt);
  const id = saved?.id;
  if (!id) throw new Error('노트를 만들지 못했어요.');
  return async () => {
    const r = await deleteNoteOriginal(id, {rt, trash: true, confirmed: true});
    return r?.status === 'deleted' ? {status: 'ok'} : r;
  };
}

/** 줄 모으는 노트 한 줄: 기존 줄과 같은 모양 '☐ 글'(줄바꿈은 빈칸). listLine은 300자에서 자르므로, 넘는 긴 말은 자르지 않은 같은 모양으로 만든다. */
export function listNoteLine(text, listLine) {
  const one = cleanVoice(text).replace(/\s+/g, ' ').trim();
  return [...one].length > 298 ? `☐ ${one}` : listLine(one);
}
async function putList(kind, text, rt) {
  const {addLine, undoDone, listLine} = await import('./family-note-send.js');
  const line = listNoteLine(text, listLine);
  const sent = await addLine(rt, {kind, line, body: text, pick: async () => null});
  if (!sent?.noteId) throw new Error(`${DEST_LABEL[kind]}에 넣지 못했어요.`);
  return async () => { await undoDone(rt, {noteId: sent.noteId, line: sent.line}); return {status: 'ok'}; };
}

/** 글을 넣을 곳에 넣는다. 반환: 되돌리기 함수(small-notice.js notify의 undo 모양). */
export async function putVoice(dest, text, {rt = window.KPTURuntime, now = new Date()} = {}) {
  const clean = cleanVoice(text);
  if (!clean) throw new Error('넣을 글이 없어요.');
  switch (destOf(dest)) {
    case 'note': return putNote(clean, rt);
    case 'family': case 'work': return putList(dest, clean, rt);
    default: return putDiary(clean, rt, now);
  }
}
