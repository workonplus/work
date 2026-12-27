// [달력] 그날 목록 맨 위의 하루 기록 미리보기 한 줄(누르면 그날 하루 기록). 달력 그날 창을 열 때만 받는다.
import {diaryCover, diaryPhotos, diaryText, photoElement, readDiaryDay} from './diary-data.js';

export async function diaryDayPreview(day, {rt = window.KPTURuntime} = {}) {
  const row = await readDiaryDay(day, rt);
  if (!row) return null;
  const photos = diaryPhotos(row), text = diaryText(row), cover = diaryCover(row);
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'diary-day-preview'; button.dataset.diaryPreview = day;
  button.setAttribute('aria-label', `이 날 하루 기록 보기${photos.length ? `, 사진 ${photos.length}장` : ''}`);
  if (cover) button.append(photoElement(row, cover.file, 'small', {label:'하루 기록 첫 사진', rt, link:false, retry:false}));
  const body = document.createElement('span'); body.className = 'diary-day-preview-text';
  const title = document.createElement('b'); title.textContent = '하루 기록';
  const line = document.createElement('span'); line.textContent = text ? [...text.replace(/\s+/g, ' ').trim()].slice(0, 60).join('') : `사진 ${photos.length}장`;
  body.append(title, line); button.append(body);
  return button;
}
