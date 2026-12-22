// PHOTO-목록사진복사: 목록·상세·시트 안의 작은 사진도 크게 보기와 같은 공용 사진 메뉴([사진 복사][공유][다운로드])를 꾹 누르기(PC는 우클릭)로 연다.
// 새 메뉴를 만들지 않는다 — 꾹 누르기 부품(photo-longpress.js)과 공유 메뉴(share-menu.js)를 그대로 쓴다.
// - 대상: root 안의 사진 칸(.diary-photo). 크게 보기 창(.basket-photo-view)·사진 보기 띠 안의 사진은 그쪽이 이미 붙어 있어 건너뛴다.
// - 사진이 안 떴거나(링크·빠짐 표시) 동영상이면 메뉴를 열지 않는다. 바이트는 이 화면 메모리에만 둔다(photo-share.js).
// - removeOf(사진 칸)이 함수를 주면 메뉴 맨 아래 [삭제]가 생긴다(식물 기록 사진, 요청 4942번). 그때는 사진이 안 떴어도 메뉴가 열린다(깨진 사진도 지울 수 있게).
// - 줄 ⋯ 메뉴의 [사진 복사]는 copyShownPhoto: 그 줄 안에서 지금 보이는 첫 사진 한 장을 복사한다.
import {attachPhotoLongPress, pointAnchor} from './photo-longpress.js';
import {shareFrom, copyImage, SHARE_NOTE} from './share-menu.js';
import {photoFilesFor, sharePhotoElement, preparePhotoBlob} from './photo-share.js';
import {notify} from './small-notice.js';

const SKIP = '.basket-photo-view,.diary-viewer,[data-press-anchor]';
const nameOf = blob => `사진.${/png/.test(blob.type) ? 'png' : /webp/.test(blob.type) ? 'webp' : /gif/.test(blob.type) ? 'gif' : 'jpg'}`;

// 이 칸 안에서 복사할 수 있는 사진 칸(없으면 null).
export function copyablePhoto(scope) {
  for (const el of scope?.querySelectorAll?.('.diary-photo') || []) {
    if (!el.closest(SKIP) && el.dataset.state === 'shown' && el.querySelector('img,canvas')) return el;
  }
  return null;
}

// 누른 자리가 복사할 수 있는 사진이면 그 사진 칸.
function photoAtTarget(root, target, removeOf) {
  const el = target?.closest?.('.diary-photo');
  if (!el || !root.contains(el) || el.closest(SKIP) || target.closest('a,video')) return null;
  return removeOf?.(el) ? el : copyablePhoto({querySelectorAll: () => [el]});
}

export function attachThumbPhotoMenu(root, {removeOf = null} = {}) {
  if (!root) return () => {};
  let last = null; // 꾹 누르기 부품은 누른 자리를 photoAt에서만 묻고 open에는 좌표만 넘긴다 — 방금 물은 사진 칸을 붙들어 둔다
  return attachPhotoLongPress(root, {
    photoAt: target => { last = photoAtTarget(root, target, removeOf); return !!last; },
    open: (x, y) => {
      const el = last; if (!el?.isConnected) return;
      const live = () => root.isConnected && el.isConnected, note = (text, ms = 0) => { if (text) notify(text, {ms}); };
      preparePhotoBlob(el);
      shareFrom(pointAnchor(root, x, y), {count: 1, note, getFiles: () => photoFilesFor(el, nameOf, {alive: live, note}), native: () => sharePhotoElement(el, nameOf, {alive: live, note}), remove: removeOf?.(el)}, {wide: true});
    }});
}

// 줄 ⋯ 메뉴의 [사진 복사]: scope(그 줄) 안 첫 사진 한 장.
export async function copyShownPhoto(scope) {
  const el = copyablePhoto(scope), live = () => !!el?.isConnected;
  const note = (text, ms = 0) => { if (text) notify(text, {ms}); };
  const result = await copyImage(async () => (await photoFilesFor(el, nameOf, {alive: live, note}))[0] || null);
  notify(result === 'copied' ? SHARE_NOTE.copied : result === 'none' ? SHARE_NOTE.none : result === 'unsupported' ? SHARE_NOTE.copyUnsupported : SHARE_NOTE.copyFail, {ms: 4000});
  return result;
}
