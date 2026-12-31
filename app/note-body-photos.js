// 노트 본문 사진 채우기(note-body.js에서 뗀 한 덩어리): 그려 둔 사진 자리(data-ed-drive)에 이 노트 첨부의 사진을 넣고, 누르면 크게 보기로 연다.
// 노트 본문(note-body.js)과 넣은 기록 칸(embed-view.js)이 함께 부른다. 이 파일은 둘이나 편집기를 되부르지 않는다(되부르면 고리가 된다).
import {diaryPhotoUrl} from './diary-data.js';
import {attachmentName} from './attachment-name.mjs';
import {slotLoading, slotImg, slotFailed} from './img-slot.js';
import {rememberPhoto, photoRoom} from './ed-photo-room.js';
import {openPhotoView, photoViewZoom} from './photo-view.js';
import {pinchOpens} from './photo-viewer-model.mjs';

// A shown photo that opens large when pressed: a button for touch, mouse and keyboard (Enter·Space), named for screen readers.
// PHOTO-글속사진확대(S73-13): 두 손가락을 사진 위에 대고 벌려도 크게 보기가 열리고, 손을 떼지 않은 채 그 손가락으로 이어 확대된다
// (열린 크게 보기의 공용 확대 손동작이 비율을 이어받음 — photo-view.js photoViewZoom). 한 손가락은 글 스크롤 그대로(막지 않음).
function zoomable(place, open, name) {
  if (place.dataset.edZoom) return;
  place.dataset.edZoom = '1'; place.tabIndex = 0; place.setAttribute('role', 'button'); place.setAttribute('aria-label', `${name} 크게 보기`);
  place.addEventListener('click', e => { e.preventDefault(); open(); });
  place.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  let d0 = 0, from = 0, live = null;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  place.addEventListener('touchstart', e => { if (e.touches.length === 2) { d0 = dist(e.touches); live = null; } else if (!live) d0 = 0; }, {passive: true});
  place.addEventListener('touchmove', e => {
    if (e.touches.length !== 2 || !d0) return;
    if (e.cancelable) e.preventDefault(); // 사진 위 두 손가락은 화면 확대가 아니라 이 사진 크게 보기
    const d = dist(e.touches);
    if (live) { live.follow(d / from); return; }
    if (!pinchOpens(d0, d) || !open()) return;
    from = d; live = photoViewZoom();
  }, {passive: false});
  const end = e => { if (e.touches.length >= 2) return; live?.release(); live = null; d0 = 0; };
  place.addEventListener('touchend', end, {passive: true}); place.addEventListener('touchcancel', end, {passive: true});
}
// The note's photos: drive:<id> of a file in this note's attachments, shown through the owner-only photo view.
export const fileOf = (note, id) => (note?.attachments || []).find(f => f?.drive_file_id === id) || null;
// 표시는 공용 img-slot.js(PHOTO-못받은사진): 받는 동안 글자 없는 연한 회색 칸, 못 받으면 작은 ↻(누르면 그 사진만 다시).
// PHOTO-크게보기넘기기(S71-72): 본문에 놓인 사진(이 노트 첨부의 그림)을 본문 순서대로, 같은 사진은 한 번 — 크게 보기에서 서로 넘긴다.
function bodyPhotos(box, note) {
  const seen = new Set(), out = [];
  for (const place of box.querySelectorAll('[data-ed-drive]')) {
    const file = fileOf(note, place.dataset.edDrive);
    if (file && /^image\//.test(file.mime_type || '') && !seen.has(file.drive_file_id)) { seen.add(file.drive_file_id); out.push(file); }
  }
  return out;
}
// 글 읽기 화면(노트·잊지 말기·일기)의 본문 사진은 모두 여기서 공용 크게 보기(photo-view.js — 확대·넘기기·뒤로가기 닫기)로 연다.
// 같은 본문 사진끼리 넘긴다(bodyPhotos). 크게 보기는 본문과 같은 큰 판(1600px)을 쓴다(이미 받아 둔 것이라 바로 뜬다).
const openBody = (box, note, file, place, rt) => openPhotoView({row: note, file, files: bodyPhotos(box, note), trigger: place, rt});
// room: 처음 보는 사진도 흔한 크기로 자리를 먼저 잡는다(ed-photo-room.js guess). zoom: false = 보이기만(편집기 안에 넣은 기록 — 누르기는 편집기의 것).
export function fillPhotos(box, note, {rt = window.KPTURuntime, room: guess = false, zoom = true} = {}) {
  for (const place of box.querySelectorAll('[data-ed-drive]')) {
    const file = fileOf(note, place.dataset.edDrive);
    if (!file || !/^image\//.test(file.mime_type || '')) continue;
    const src = 'drive:' + file.drive_file_id;
    const fail = () => { place.querySelector('.ed-photo-room')?.remove(); place.classList.add('is-place'); slotFailed(place, load, 'photo'); };
    const load = () => {
      place.querySelector('.ed-photo-mark')?.remove();
      // --ed-ar: 본문에 저장된 사진 가로÷세로('전체 보이기'로 둔 사진만 있다).
      const room = photoRoom(src, {guess, ratio: Number(place.style.getPropertyValue('--ed-ar'))}); if (room) { place.prepend(room); place.classList.remove('is-place'); }
      slotLoading(place);
      diaryPhotoUrl(note.id, file.drive_file_id, 'large', {rt}).then(url => {
        if (!place.isConnected) return;
        const img = document.createElement('img');
        img.className = 'ed-photo-img'; img.alt = place.dataset.alt || attachmentName(file, '사진'); img.decoding = 'async';
        slotImg(place, img, url, {
          retry: () => { img.remove(); load(); },
          onFailed: () => { place.querySelector('.ed-photo-room')?.remove(); place.classList.add('is-place'); },
          onShown: () => {
            rememberPhoto(src, img);
            place.classList.remove('is-place'); place.removeAttribute('role'); place.removeAttribute('aria-label');
            const cap = place.querySelector(':scope > .ed-photo-cap'); place.replaceChildren(img); if (cap) place.append(cap);
            if (zoom) zoomable(place, () => openBody(box, note, file, place, rt), attachmentName(file, '사진'));
          },
        });
      }, () => { if (place.isConnected) fail(); });
    };
    load();
  }
}
