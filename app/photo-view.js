// FILE-누르면동작: 사진 크게 보기의 유일한 구현(바구니 업데이트에서 옮겨 옴). 바구니·노트가 함께 쓴다.
// 화면 위를 덮는 전체 화면 보기에 ×, Esc, 폰 뒤로 가기(라우터 층 하나)가 있다. 사진은 basket-files photo(노트 번호 + 파일 번호)로 읽는다.
// PHOTO-크게보기밀기(S57-2): 손가락 하나로 좌우로 밀면 앞뒤 사진(넘길 사진이 있을 때), 아래로 밀면 닫기 — [사진] 메뉴(photo-strip.js)와 같은 판정(photo-viewer-model.mjs).
// 위로 밀기(별표)는 별표가 없는 화면이라 없다. 두 손가락·확대 중에는 넘기지 않는다. ‹ ›·←→ 키·폰 뒤로 가기는 그대로.
// ORG-빠진일2차 5번(S59-3): 맨 끝·맨 처음 사진에서 방금 누른 ›·‹가 잠기면 그 단추가 쥔 키보드 초점이 사라져(Chromium은 잠긴 단추의 초점을 body로 옮긴다) ←→·Esc가 보기 창에 닿지 않았다.
// 보기 창 자신이 초점을 받을 수 있게(tabindex -1) 하고, 그림을 다시 그릴 때 초점이 창 밖·잠긴 단추·사라진 ⋯ 메뉴에 가 있으면 보기 창으로 옮긴다. 사진·잊지 말기·사업 보고 사진 줄이 모두 이 껍데기 하나를 쓴다.
import {photoElement} from './diary-data.js';
import {attachmentName} from './attachment-name.mjs';
import {holdPhotoMaker, forgetPhotoBlob, imageElementBlob, preparePhotoBlob, sharePhotoElement, photoFilesFor, paintPhotoNote, quietNote, PHOTO_WAIT} from './photo-share.js';
import {shareFrom} from './share-menu.js';
import {attachPhotoLongPress, pointAnchor} from './photo-longpress.js';
import {notify} from './small-notice.js';
import {MENU_WORDS} from './menu-words.mjs';
import {slotBox, slotLoading, slotShown, slotFailed, slotPreview} from './img-slot.js';
import {attachStageSwipe} from './photo-view-swipe.js';
import {attachPhotoZoom} from './photo-zoom-gesture.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let current = null;
const PHOTO_WAIT_MARK = PHOTO_WAIT; // 기다림 표시는 공용 부품 몫이라 작은 알림으로 따로 띄우지 않는다

// 크게 보기 껍데기 하나(노트 사진·자료실 사진 공용). content는 .basket-photo-stage 안에 들어갈 요소.
function showPhotoBox(shown, content, trigger) {
  if (current) return false;
  const box = document.createElement('div');
  box.className = 'basket-photo-view'; box.dataset.basketPhotoView = '';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true');
  box.setAttribute('aria-label', shown);
  box.tabIndex = -1; // 창 자신이 초점을 받을 곳(Tab 순서에는 없음): 단추가 잠기거나 사진을 눌러도 ←→·Esc가 이 창에 닿는다
  box.innerHTML = `<div class="basket-photo-bar"><span class="basket-photo-name">${esc(shown)}</span><button type="button" class="basket-photo-close" data-basket-photo-close aria-label="크게 보기 닫기">×</button></div><div class="basket-photo-stage"></div>`;
  box.querySelector('.basket-photo-stage').append(content);
  box.addEventListener('click', e => { if (e.target.closest('[data-basket-photo-close]') || e.target === box.querySelector('.basket-photo-stage')) closePhotoView(); });
  box.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePhotoView(); } });
  // 아래 판(<dialog>)이 열려 있으면 그 안에 넣고 맨 위 겹(popover)으로 올린다: 판 밖은 브라우저가 막아 두어 body에 넣으면 판 뒤에 깔리고 눌리지 않는다.
  const sheet = [...document.querySelectorAll('dialog:modal')].at(-1) || null;
  (sheet || document.body).append(box);
  if (sheet) {
    box.popover = 'manual'; box.showPopover();
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'touchstart', 'touchmove', 'touchend']) box.addEventListener(type, e => e.stopPropagation(), {passive: true}); // 사진을 미는 손짓에 아래 판이 딸려 움직이지 않게
  }
  // PHOTO-삼성공유(S49-18): 크게 보기 그림이 뜨면 그 바이트를 미리 받아 둔다(이 화면 메모리만) — [공유]를 누르자마자 기다림 없이 넘기려고.
  const stage = box.querySelector('.basket-photo-stage');
  const prepare = () => { const el = stage.querySelector('.diary-photo'); if (el) preparePhotoBlob(el); };
  stage.addEventListener('load', () => setTimeout(prepare, 0), true);
  prepare();
  // PHOTO-꾹누르기메뉴(S49-18): 사진을 꾹 누르면(PC는 우클릭) Web2 작은 메뉴 하나(strip과 같은 부품).
  attachPhotoLongPress(box, {
    photoAt:target => !!target?.closest?.('.basket-photo-stage .diary-photo') && !target.closest('button,a'),
    open:(x, y) => {
      const el = stage.querySelector('.diary-photo'), name = String(box.querySelector('.basket-photo-name')?.textContent || '');
      if (!el || current?.box !== box) return;
      const nameOf = blob => (/\.(jpe?g|png|gif|webp)$/i.test(name) ? name : `사진.${/png/.test(blob.type) ? 'png' : /webp/.test(blob.type) ? 'webp' : /gif/.test(blob.type) ? 'gif' : 'jpg'}`);
      const alive = () => current?.box === box && stage.querySelector('.diary-photo') === el;
      const note = (text, ms = 0) => { if (text && text !== PHOTO_WAIT_MARK) notify(text, {ms}); };
      shareFrom(pointAnchor(box, x, y), {count:1, note, getFiles:() => photoFilesFor(el, nameOf, {alive, note}), native:() => sharePhotoElement(el, nameOf, {alive, note})}, {wide:true});
    }});
  // PHOTO-크게보기밀기(S57-2): 앞뒤 사진이 없으면(노트 사진 한 장) 가로로 밀어도 제자리, 아래로 밀면 닫기. 앞뒤 사진은 openDocumentPhotoView가 hooks를 채운다.
  // PHOTO-글속사진확대(S73-13): 사진 안 확대·축소는 [사진] 메뉴 크게 보기와 같은 공용 손동작(photo-zoom-gesture.js) — 두 손가락·두 번 톡·휠·더블클릭·확대 중 끌기.
  // 확대 중에는 밀기(넘기기·닫기)가 쉰다(hooks.zoomed). 그림이 늦게 뜨면 확대 범위를 다시 맞춘다.
  const zoom = attachPhotoZoom(stage, {photo: () => stage.querySelector('.diary-photo'), can: () => !!stage.querySelector('.diary-photo img[src]'),
    onZoom: on => { if (on) box.dataset.photoZoom = ''; else delete box.dataset.photoZoom; }});
  stage.addEventListener('load', () => { if (zoom.zoomed()) zoom.reclamp(); }, true);
  const hooks = {at: () => 0, count: () => 1, goTo: () => false, zoomed: () => zoom.zoomed()};
  const offSwipe = attachStageSwipe(stage, hooks, {closeNow: () => { if (current?.box === box) closePhotoView(); }});
  current = {box, trigger, hooks, zoom, offSwipe, layer: window.KPTURouter?.layer?.open('basket-photo', {close: () => { closePhotoView({fromBack: true}); return true; }}) || null};
  box.querySelector('[data-basket-photo-close]').focus();
  return true;
}

// row: 사진이 붙은 노트(id 필요), file: 그 노트의 첨부 한 개.
// PHOTO-크게보기넘기기(S71-72): files(선택) = 같은 노트·같은 기록 줄에 붙은 사진 목록(누른 사진 포함, 보이는 순서). 두 장 이상이면
// 사업 보고 사진 줄과 같은 넘기기(밀기·‹ ›·←→·'1/2')를 openDocumentPhotoView의 nav 그대로 쓴다 — 넘기기 구현은 이 파일에 하나.
// actions(선택) = (첨부 한 개) → openDocumentPhotoView의 ⋯ 메뉴 항목. 주면 크게 보기에 ⋯가 생긴다(식물 기록 사진 [삭제]).
export function openPhotoView({row, file, files = null, trigger = null, rt = window.KPTURuntime, actions = null}) {
  if (!row?.id || !file || current) return false;
  const list = Array.isArray(files) ? files.filter(f => f?.drive_file_id) : [];
  const at = list.findIndex(f => f.drive_file_id === file.drive_file_id);
  if (list.length > 1 && at >= 0) {
    const more = actions && {actions: item => actions(item.source)}; // ⋯ 메뉴(부르는 쪽이 줄 때)는 첫 장과 함께 넘긴다
    const itemOf = i => { const f = list[i], shown = attachmentName(f, '사진'); return {...more, file: {name: shown}, source: f, make: () => ({shown, box: photoElement(row, f, 'large', {label: shown, rt})})}; };
    return openDocumentPhotoView({...itemOf(at), trigger, nav: {count: list.length, index: at, item: itemOf}});
  }
  const shown = attachmentName(file, '사진');
  if (actions) return openDocumentPhotoView({file: {name: shown}, make: () => ({shown, box: photoElement(row, file, 'large', {label: shown, rt})}), trigger, actions: () => actions(file)});
  return showPhotoBox(shown, photoElement(row, file, 'large', {label: shown, rt}), trigger);
}

// 자료실 자료 사진(노트가 없는 자료). getUrl()은 크게 보기 그림 주소를 준다.
// 그릴 수 없으면 Drive에서 열기 링크로 바꾼다(photoElement와 같은 대체).
// driveHref는 그릴 수 없을 때 보여 줄 Drive 보기 주소(file-actions.js가 계산해 넘긴다: 두 파일이 서로 부르지 않게).
// preview()(선택, PHOTO-크게보기빨리): 이미 받아 둔 작은 그림 주소(없으면 빈 값). 큰 그림을 받는 동안 먼저 띄운다.
function documentPhotoBox({file, getUrl, driveHref = '', preview = null}) {
  const shown = attachmentName({file_name: file.name}, '사진');
  const box = document.createElement('span');
  box.className = 'diary-photo'; box.dataset.state = 'loading'; slotBox(box);
  const img = document.createElement('img');
  img.alt = shown; img.decoding = 'async'; box.append(img);
  let a = null;
  // 못 받음: 공용 img-slot.js의 작은 ↻(누르면 다시) + Drive 보기 주소가 있으면 'Drive에서 열기'(photoElement와 같은 대체).
  const fallback = why => {
    img.onload = img.onerror = null; img.removeAttribute('src'); box.dataset.state = 'link';
    slotFailed(box, load, why);
    if (!driveHref || a) return;
    a = document.createElement('a');
    a.href = driveHref; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.className = 'diary-photo-link';
    a.textContent = 'Drive에서 열기'; a.setAttribute('aria-label', `${shown} Drive에서 열기`);
    box.append(a);
  };
  function load() {
    a?.remove(); a = null; box.dataset.state = 'loading'; slotLoading(box);
    // OD-공유고침: 뜬 그림(이 화면이 받은 blob: 주소)을 [공유]가 그대로 넘길 수 있게 칸에 걸어 둔다(photo-share.js).
    img.onload = () => { img.onload = img.onerror = null; holdPhotoMaker(box, () => imageElementBlob(img)); box.dataset.state = 'shown'; slotShown(box); };
    img.onerror = () => { forgetPhotoBlob(box); fallback('img'); };
    Promise.resolve().then(getUrl).then(url => { if (!url) throw new Error('url'); img.src = url; }, () => fallback('url'));
  }
  load();
  if (typeof preview === 'function') Promise.resolve().then(preview).then(src => { if (src) slotPreview(box, src); }, () => {});
  return {shown, box};
}

// ACT-사진 3단계: 사업 보고 사진 줄이 쓰는 같은 크게 보기. nav = {count, index, item(i) → {file, getUrl, driveHref}} 이 있으면 좌우 버튼과 ←/→ 키로 넘기고,
// actions(item) → [{label, href?} | {label, run}] 이 있으면 ⋯ 메뉴(Drive에서 열기·내려받기·지우기)가 생긴다. run()이 true를 주면(지웠다) 크게 보기를 닫는다.
// pick(선택, 사진 고르기 창 photo-pick.js) = {at(항목) → 고른 차례(0 = 안 고름, null = 고를 수 없음), toggle(항목)} 이 있으면 위 줄에 [선택] 단추가 생긴다.
// 항목에 make()가 있으면(노트 첨부 사진 — openPhotoView) 그것이 {shown, box}를 만든다. 없으면 getUrl로 자료 사진 칸을 만든다.
const boxOf = x => (typeof x?.make === 'function' ? x.make() : documentPhotoBox(x));
export function openDocumentPhotoView({file, getUrl, driveHref = '', preview = null, make = null, trigger = null, nav = null, actions = null, pick = null}) {
  if (!file || (typeof getUrl !== 'function' && typeof make !== 'function') || current) return false;
  const first = boxOf({file, getUrl, driveHref, preview, make});
  if (!showPhotoBox(first.shown, first.box, trigger)) return false;
  if (!nav && !actions && !pick) return true;
  const {box} = current, stage = box.querySelector('.basket-photo-stage'), bar = box.querySelector('.basket-photo-bar');
  const nameEl = box.querySelector('.basket-photo-name'), close = box.querySelector('[data-basket-photo-close]');
  let index = nav ? nav.index : 0, item = nav ? nav.item(index) : {file, getUrl, driveHref};
  const pickBtn = document.createElement('button'); pickBtn.type = 'button'; pickBtn.className = 'basket-photo-pick';
  const paintPick = () => { const n = pick.at(item); pickBtn.disabled = n === null; pickBtn.setAttribute('aria-pressed', String(n > 0)); pickBtn.innerHTML = n === null ? '넣음' : `선택 <i>${n || ''}</i>`; };
  if (pick) { pickBtn.addEventListener('click', () => { pick.toggle(item); paintPick(); }); bar.insertBefore(pickBtn, close); }
  const countEl = document.createElement('span'); countEl.className = 'basket-photo-count';
  const more = document.createElement('details'); more.className = 'basket-photo-more';
  const prev = document.createElement('button'), next = document.createElement('button');
  for (const [b, dir, label, text] of [[prev, -1, '이전 사진', '‹'], [next, 1, '다음 사진', '›']]) {
    b.type = 'button'; b.className = 'basket-photo-step'; b.dataset.dir = String(dir); b.setAttribute('aria-label', label); b.textContent = text;
  }
  const noteEl = document.createElement('p'); noteEl.className = 'basket-photo-note'; noteEl.setAttribute('role', 'status');
  quietNote(noteEl); // PHOTO-폰앱공유: 알림 줄을 눌러도 아래 단추(‹ ›)·바탕(닫기)으로 넘어가지 않게
  let noteTimer = null;
  const note = (text, ms = 0) => { clearTimeout(noteTimer); paintPhotoNote(noteEl, text); if (ms) noteTimer = setTimeout(() => { noteEl.textContent = ''; }, ms); };
  // [공유]: 화면에 뜬 그림을 바로 넘긴다(일기 크게 보기와 같은 photo-share.js). 아직 안 떴으면 '사진 받는 중…' 뒤에 넘긴다.
  // PC공유메뉴: 넓은 화면은 ⋯ 자리에 작은 메뉴(share-menu.js), 좁은 화면은 지금처럼 바로 기기 공유 창.
  const shareShown = trigger => {
    const el = stage.querySelector('.diary-photo'), shownItem = item, name = String(item?.file?.name || '');
    const nameOf = blob => (/\.(jpe?g|png|gif|webp)$/i.test(name) ? name : `사진.${/png/.test(blob.type) ? 'png' : /webp/.test(blob.type) ? 'webp' : /gif/.test(blob.type) ? 'gif' : 'jpg'}`);
    const alive = () => current?.box === box && item === shownItem;
    shareFrom(trigger, {count:1, note, getFiles:() => photoFilesFor(el, nameOf, {alive, note}), native:() => sharePhotoElement(el, nameOf, {alive, note})});
  };
  const paintMenu = () => {
    if (!actions) return;
    more.innerHTML = '<summary class="basket-photo-more-btn" data-ctx="off" aria-label="사진 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></summary><div class="basket-photo-more-panel" role="group" aria-label="사진 메뉴"></div>';
    const panel = more.querySelector('.basket-photo-more-panel');
    const share = document.createElement('button'); share.type = 'button'; share.dataset.photoShare = ''; share.textContent = '공유';
    share.addEventListener('click', () => { more.removeAttribute('open'); shareShown(more.querySelector('summary')); });
    panel.append(share);
    (actions(item) || []).forEach((action, i) => {
      let el;
      if (action.href) { el = document.createElement('a'); el.href = action.href; el.target = '_blank'; el.rel = 'noopener noreferrer'; }
      else { el = document.createElement('button'); el.type = 'button'; el.dataset.photoAction = String(i); }
      el.textContent = action.label; panel.append(el);
      if (action.label === MENU_WORDS.delete) el.className = 'is-danger'; // RC1-06: [삭제]는 모든 메뉴에서 경고색·구분선
      if (!action.href) el.addEventListener('click', async () => {
        more.removeAttribute('open');
        const removed = await action.run(item);
        if (removed === true) closePhotoView();
      });
    });
  };
  const paint = (reuse = null) => {
    item = nav ? nav.item(index) : item;
    const made = reuse || boxOf(item);
    current?.zoom?.reset(); // 다른 장으로 넘기면 원래 크기
    stage.querySelectorAll('.diary-photo').forEach(el => el.remove());
    stage.prepend(made.box); nameEl.textContent = made.shown; box.setAttribute('aria-label', made.shown);
    if (nav) { countEl.textContent = `${index + 1}/${nav.count}`; prev.disabled = index <= 0; next.disabled = index >= nav.count - 1; prev.hidden = next.hidden = nav.count <= 1; }
    if (pick) paintPick();
    paintMenu();
    keepFocus();
  };
  // 초점 지키기: 잠긴(또는 숨은) ›·‹나 다시 그려 사라진 ⋯ 메뉴가 초점을 쥐고 있으면 → 보기 창으로. 창 안의 쓸 수 있는 단추에 있으면 그대로 둔다.
  function keepFocus() {
    const a = document.activeElement;
    if (!a || a === document.body || !box.contains(a) || a.disabled || a.closest('[hidden]')) box.focus({preventScroll: true});
  }
  if (nav) { bar.insertBefore(countEl, close); stage.append(prev, next); }
  if (actions) { bar.insertBefore(more, close); stage.append(noteEl); }
  const step = dir => { if (!nav) return; const to = index + dir; if (to < 0 || to >= nav.count) return; index = to; note(''); paint(); };
  // PHOTO-크게보기밀기(S57-2): 손가락 밀기가 ‹ ›와 같은 step으로 넘긴다(앞뒤 사진 목록이 있을 때만).
  if (nav) Object.assign(current.hooks, {at: () => index, count: () => nav.count, goTo: to => { if (to < 0 || to >= nav.count || to === index) return false; step(to - index); return true; }});
  prev.addEventListener('click', () => step(-1)); next.addEventListener('click', () => step(1));
  box.addEventListener('keydown', e => { if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); } else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); } });
  // Delete 키 = ⋯ 메뉴의 deleteKey 항목(있을 때만).
  if (actions) box.addEventListener('keydown', async e => {
    if (e.key !== 'Delete' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const action = (actions(item) || []).find(a => a.deleteKey); if (!action) return;
    e.preventDefault();
    if (await action.run(item) === true && current?.box === box) closePhotoView();
  });
  paint(first);
  return true;
}
// PHOTO-글속사진확대(S73-13): 글 속 사진에서 시작한 두 손가락 벌리기를 열린 크게 보기가 이어받는다(note-body-photos.js). 열려 있지 않으면 null.
export const photoViewZoom = () => current?.zoom || null;
export function closePhotoView({fromBack = false, restore = true} = {}) {
  if (!current) return;
  const {box, trigger, layer, offSwipe} = current;
  current = null; offSwipe?.(); box.remove();
  if (!fromBack) layer?.close();
  if (restore && trigger?.isConnected) trigger.focus();
}
