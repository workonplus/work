// 사진 격자의 칸 한 벌(사진 화면 photos.js에서 떼어 냄, 이슈 5644번). 사진 화면과 사진 고르기 창(photo-pick.js)이 같은 칸·날짜 머리를 쓴다.
// 그리기만 한다: 별표·출처 표시·고른 상태·누르기는 부르는 화면이 정한다. 모양은 화면마다 photos.css·photo-pick.css.
import {dayHead, durationLabel} from './photos-model.mjs';
import {phonePhotos} from './phone-photos.js';
import {odPhotoElement} from './diary-onedrive.js';
import {gdPhotoElement} from './gdrive-photos.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// 출처에 맞는 사진 그림(span.diary-photo). opts: {rt, owner, label, …각 출처 그림 부품의 것}
export const photoPicture = (item, size, {owner = '', ...opts} = {}) => (item.kind === 'phone' ? phonePhotos().element(item, size, opts)
  : item.kind === 'gdrive' ? gdPhotoElement(item, size, {...opts, owner}) : odPhotoElement(item, size, opts));

// 칸 하나: 그림 + 별표 + 고르기 동그라미 + 동영상 길이.
export function photoCell(item, {label = '', picture, starred = false} = {}) {
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'diary-grid-item'; b.dataset.photosId = item.id;
  b.setAttribute('aria-label', label);
  const mark = document.createElement('span'); mark.className = 'diary-star-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = '★'; mark.hidden = !starred;
  const pick = document.createElement('span'); pick.className = 'photos-pick photo-pick-mark'; pick.setAttribute('aria-hidden', 'true');
  b.append(picture, mark, pick);
  if (item.video) b.append(Object.assign(document.createElement('span'), {className: 'photos-dur', textContent: `▶${durationLabel(item.duration_ms) ? ' ' + durationLabel(item.duration_ms) : ''}`}));
  return b;
}

// 날짜 머리줄: 날짜 · n장 + 그날 모두 선택 동그라미(처음에는 숨김).
export function photoDayHead(day, n) {
  const head = document.createElement('div');
  head.className = 'photos-day'; head.dataset.photosDay = day;
  head.innerHTML = `<b>${esc(dayHead(day) || '날짜 없음')}</b><span data-photos-day-n>· ${n}장</span><button type="button" class="photos-day-pick" data-photos-day-pick="${esc(day)}" aria-label="${esc(dayHead(day))} 모두 선택" hidden></button>`;
  return head;
}
