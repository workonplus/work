// 일기 쓰기 창의 사진 단추가 여는 사진 고르기 창(공용 photo-pick.js)과 일기 사진 줄(diary.js pending) 사이 잇기.
// 고른 사진은 일기에 사본으로 들어간다: 칸에는 고른 사진의 작은 그림이 바로 보이고, 큰 그림 받기 → 1280 줄이기 → 올리기는 그 줄의 차례에 뒤에서 한다.
// 못 받은 장은 일기의 [다시 올리기]가 다시 받는다. 원본 식별값(photo_origins)은 저장할 때 함께 적어 다음에 '넣음'으로 보인다.
import {openPhotoPick} from './photo-pick.js';
import {photoPicture} from './photo-cells.js';
import {photoItemFile} from './photo-files.js';
import {originKey, photoOrigins} from './diary-list-model.mjs';
import {DIARY_MAX_PHOTOS, ownerScope} from './diary-data.js';

// 고른 칸 하나 → 일기 사진 줄의 한 장. file은 아직 받지 않은 사진의 이름표(올리기 표시의 열쇠)이고 진짜 바이트는 take()가 받는다.
export function diaryEntry(item, rt) {
  const name = item.name || '사진';
  return {file: new File([], name, {type: 'image/jpeg'}), size: item.size_bytes || 0, url: '', comment: '', up: null, failed: '', photo: null,
    origin: originKey(item.source, item.key), taken: item.approx === true ? null : item.taken_at || null,
    view: photoPicture(item, 'small', {rt, owner: ownerScope(rt), label: name}),
    take: async () => {
      let file = null; try { file = await photoItemFile(rt, item); } catch { /* 아래 한 줄로 알린다 */ }
      if (!file) throw new Error('사진을 받지 못했어요. 연결을 확인해 주세요.');
      return file;
    }};
}
// session: 일기 쓰기 창의 상태, room: 더 넣을 수 있는 장수. → {entries, files} | null
export async function pickForDiary({session, day, room, trigger, rt}) {
  const gone = new Set(session.dropped);
  const inRow = new Set(Object.entries(photoOrigins(session.row)).filter(([id]) => !gone.has(id)).map(([, value]) => value));
  for (const entry of session.pending) if (entry.origin) inRow.add(entry.origin);
  const got = await openPhotoPick({trigger, day, max: room, maxText: `일기 사진은 ${DIARY_MAX_PHOTOS}장까지예요`, rt, have: item => inRow.has(originKey(item.source, item.key))});
  return got && {entries: got.items.map(item => diaryEntry(item, rt)), files: got.files};
}
