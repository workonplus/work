// 홈 '오늘 한 일' [사진] = 그날 일기에 사진 넣기(DAY-합치기 ④). journal.js에서 떼어 낸 덩어리 — 사진을 고른 뒤에만 받는다. 화면은 그리지 않는다.
// 일기 화면과 같은 길(diary-data.js createDiary·uploadDiaryPhotos — basket-files 한 장씩, 주인만)을 그대로 쓴다. 일기가 없는 날은
// 사진 자리 글(' ')로 만들고, 사진이 하나도 못 올라가면 그 빈 행을 다시 지운다.
//   day = 고른 때의 날(올리는 사이 날이 바뀌어도 그 날), mine() = 아직 같은 사람인가. 돌려줌: {stale} | {row, text}
import * as diary from './diary-data.js';

export async function addDayPhotos({day, files, rt, mine}) {
  let row = await diary.readDiaryDay(day, rt), created = false;
  if (!row) {
    try { row = await diary.createDiary({day}, rt); created = true; }
    catch (error) { if (error?.code !== 'diary_exists') throw error; row = await diary.readDiaryDay(day, rt); }
  }
  if (!mine()) return {stale:true};
  const result = await diary.uploadDiaryPhotos(row, files, {rt, isCurrent:mine});
  let fresh = await diary.readDiaryDay(day, rt);
  if (fresh && created && !fresh.attachments?.length) { await diary.dropEmptyDiary(fresh, rt).catch(() => {}); fresh = null; }
  else if (fresh && fresh.raw_text === diary.HOLD_TEXT && fresh.attachments?.length && !fresh.doc) fresh = await diary.saveDiaryText(fresh, '', rt, {strict:true}).catch(() => fresh);
  if (!mine()) return {stale:true};
  return {row:fresh, text:result.failed ? `${result.done ? `사진 ${result.done}장 넣었어요 · ` : ''}${result.message}` : `일기에 사진 ${result.done}장 넣었어요.`};
}
