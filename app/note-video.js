// 노트에 붙은 영상(요청 4187, 식물 기록의 영상 조각): 올리기 전 첫 장면·길이 읽기, 첫 장면 칸, 누르면 그 자리에서 재생.
// 원본은 Drive에만 둔다(올리기 = 노트 첨부와 같은 basket-files 길, 한도 100MB). 첫 장면은 basket-files photo(Drive가 만든 썸네일), 재생은 basket-files media(주인·그 노트 첨부만).
// 받은 원본은 이번 접속 메모리에만, 최근 KEEP개. 기기 저장 없음.
import {diaryPhotoUrl, ownerScope} from './diary-data.js';
import {whenNear} from './photo-queue.mjs';
import {driveFileUrl} from './basket-upload.js';
import {slotBox, slotShown} from './img-slot.js';
import {waitInlineHtml} from './wait-state.js';
import {durationLabel} from './photos-model.mjs';
import {playInto} from './video-play.js';

export const VIDEO_MAX_BYTES = 100 * 1024 * 1024, VIDEO_TOO_BIG = '영상은 100MB까지 올릴 수 있어요.';
const KEEP = 2, LOOK_MS = 8000, MEDIA_MS = 300000, EDGE = 960;
export const isVideoFile = f => !!f && /^video\//i.test(f.type || '');

const looks = new Map(); // 파일 id → 방금 올린 영상의 첫 장면 주소(Drive 썸네일이 생기기 전까지 이번 접속에서 쓴다)
const kept = new Map();  // '노트:파일' → 받은 원본 주소 약속
let scope = '';
const clear = () => { for (const url of looks.values()) URL.revokeObjectURL(url); looks.clear(); for (const flight of kept.values()) flight.then(url => URL.revokeObjectURL(url), () => {}); kept.clear(); };
const sameOwner = rt => { const now = ownerScope(rt); if (now !== scope) { clear(); scope = now; } };

// 고른 파일 → {ms, poster(주소) | null}. 이 기기가 못 여는 영상이면 ms 0·poster null(올리기는 그대로 된다).
export function videoLook(file) {
  return new Promise(done => {
    const v = document.createElement('video'), url = URL.createObjectURL(file); let ms = 0, over = false;
    const end = poster => { if (over) return; over = true; clearTimeout(timer); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); done({ms, poster}); };
    const timer = setTimeout(() => end(null), LOOK_MS);
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.addEventListener('loadedmetadata', () => { if (Number.isFinite(v.duration)) ms = Math.round(v.duration * 1000); });
    v.addEventListener('error', () => end(null));
    v.addEventListener('loadeddata', () => {
      try {
        const scale = Math.min(1, EDGE / Math.max(v.videoWidth, v.videoHeight, 1)), c = document.createElement('canvas');
        c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale); if (!c.width || !c.height) { end(null); return; }
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
        c.toBlob(blob => end(blob ? URL.createObjectURL(blob) : null), 'image/jpeg', 0.8);
      } catch { end(null); }
    });
    v.src = url;
  });
}
export function keepLook(fileId, poster, rt = window.KPTURuntime) { sameOwner(rt); if (poster) { if (looks.has(fileId)) URL.revokeObjectURL(looks.get(fileId)); looks.set(fileId, poster); } }
const posterUrl = (note, fileId, size, rt) => { sameOwner(rt); return looks.has(fileId) ? Promise.resolve(looks.get(fileId)) : diaryPhotoUrl(note.id, fileId, size, {rt}); };

// 원본 주소(blob:). <video>는 로그인 머리를 못 보내므로 통째로 받아 메모리 주소로 튼다(사진 화면의 구글 드라이브 영상과 같은 방식).
function noteVideoUrl(noteId, fileId, rt, fetcher = globalThis.fetch) {
  sameOwner(rt);
  const key = `${noteId}:${fileId}`, had = kept.get(key); if (had) { kept.delete(key); kept.set(key, had); return had; }
  const flight = (async () => {
    if (!(await rt.session.ensure())) throw new Error('session');
    const token = rt.session.read()?.access_token; if (!token) throw new Error('session');
    const r = await fetcher(`${rt.config.url}/functions/v1/basket-files?${new URLSearchParams({action: 'media', note_id: noteId, file_id: fileId})}`, {cache: 'no-store', headers: {apikey: rt.config.key, Authorization: 'Bearer ' + token}, signal: AbortSignal.timeout(MEDIA_MS)});
    if (!r.ok || !/^video\//.test(r.headers.get('content-type') || '')) throw new Error('media');
    return URL.createObjectURL(await r.blob());
  })();
  kept.set(key, flight); flight.catch(() => { if (kept.get(key) === flight) kept.delete(key); });
  while (kept.size > KEEP) { const [old, gone] = kept.entries().next().value; kept.delete(old); gone.then(url => { if (!document.querySelector(`video[src="${url}"]`)) URL.revokeObjectURL(url); }, () => {}); }
  return flight;
}
// 첫 장면 그림만(쓰는 판의 작은 칸). 받는 중은 공용 회색 칸(img-slot.js). Drive가 첫 장면을 아직 못 만들었으면 어두운 바탕만 보인다(↻는 그리지 않음 — 다음에 열 때 다시 묻는다).
export function videoPicture(note, fileId, {size = 'small', rt = window.KPTURuntime} = {}) {
  const box = document.createElement('span'), img = document.createElement('img'); box.className = 'nv-pic'; img.alt = ''; img.draggable = false; img.hidden = true; box.append(img); slotBox(box);
  img.onload = () => { img.hidden = false; slotShown(box); };
  whenNear(box, () => posterUrl(note, fileId, size, rt).then(url => { img.src = url; }, () => slotShown(box)));
  return box;
}
export const videoTime = ms => durationLabel(ms);
// 기록 목록의 영상 칸: 첫 장면 + 가운데 ▶ + 길이. 누르면 원본을 받아 그 자리에서 재생하고, 못 틀면 까닭과 'Drive에서 열기'를 보인다.
export function videoElement(note, file, {ms = 0, rt = window.KPTURuntime} = {}) {
  const box = document.createElement('span'); box.className = 'nv'; box.dataset.noteVideo = file.drive_file_id;
  const time = videoTime(ms), say = document.createElement('span'); say.className = 'nv-say'; say.setAttribute('role', 'status');
  const play = document.createElement('button'); play.type = 'button'; play.className = 'nv-play'; play.setAttribute('aria-label', `영상 재생${time ? ` ${time}` : ''}`);
  play.innerHTML = '<span class="nv-mark" aria-hidden="true"></span>' + (time ? `<span class="nv-time" aria-hidden="true">${time}</span>` : '');
  const fail = text => {
    play.hidden = false; delete box.dataset.state; say.replaceChildren(text);
    const href = driveFileUrl(file.drive_file_id); if (!href) return;
    const a = document.createElement('a'); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = 'Drive에서 열기'; say.append(' ', a);
  };
  play.addEventListener('click', async () => {
    if (box.dataset.state) return;
    box.dataset.state = 'wait'; say.innerHTML = waitInlineHtml();
    let url; try { url = await noteVideoUrl(note.id, file.drive_file_id, rt); } catch { if (box.isConnected) fail('영상을 받지 못했어요.'); return; }
    if (!box.isConnected) return;
    const v = playInto(box, {url, next: null}, {className: 'nv-video', poster: box.querySelector('.nv-pic img:not([hidden])')?.src || '', alive: () => box.isConnected, onFail: fail, onStart: () => { play.hidden = true; say.textContent = ''; box.dataset.state = 'play'; }});
    v.setAttribute('aria-label', file.file_name || '영상'); v.focus({preventScroll: true});
  });
  box.append(videoPicture(note, file.drive_file_id, {size: 'large', rt}), play, say);
  return box;
}
