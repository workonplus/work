// SHARE-저장하나(요청 4992, 2026-12-23 사용자 결정): 다른 앱에서 공유해 들어오면 앱이 뒤에 켜져 있었어도 늘 넣은 곳의 화면으로 간다
// (저장한 글 = 저장한 글, 노트 = 그 노트가 있는 폴더, 할 일 = 할 일). 넣은 줄은 잠깐 밝힌다(record-flash.js).
// - 예외 하나: 저장하지 않은 글이 있으면 옮기지 않는다. 판정은 저절로 새 판으로 바꾸기와 같은 한 곳(version-notice.js KPTUReloadGuard.clean — 각 화면의 kptu:before-reload).
// - 뒤로 가기: 옮겨 온 그 자리에서 한 번 = 공유하던 앱(native-back-guard.js leaveHere → 앱의 기존 'share:back'). 그 전에 보던 화면은 기록에 그대로 남아
//   나중에 앱을 열어 뒤로 가면 나온다.
// - 옮기는 동안 앞 화면이 보이지 않게 공용 덮개(opening-view.mjs)를 바로 덮는다. 화면이 바뀌면 덮개가 스스로 걷힌다.
import {sharePlace} from './share-start.mjs';
import {flashRecord} from './record-flash.js';

const router = () => window.KPTURouter;
// 큰 쓰기 창(ed-window.js)에 글이 있으면 저장 여부를 따지지 않고 그대로 둔다 — 글을 잃지 않는 것이 먼저다.
const writing = () => [...document.querySelectorAll('#edWindow [contenteditable="true"], #edWindow textarea, #edWindow input[type="text"]')]
  .some(el => el.getClientRects().length && String(el.value ?? el.textContent).trim());
export function canLand() {
  if (writing()) return false;
  const clean = window.KPTUReloadGuard?.clean;
  if (typeof clean === 'function') return clean() === true;
  const detail = {projectDraft: false, otherDraft: false, quiet: true};
  return window.dispatchEvent(new CustomEvent('kptu:before-reload', {cancelable: true, detail})) && !detail.otherDraft;
}
/** 지금 화면을 바로 덮는다(옮길 수 있을 때만). 돌려준 함수 = 옮기지 않게 됐을 때 걷기. */
export const coverNow = () => (canLand() ? window.KPTUOpeningView?.({now: true}) : null) || (() => {});
export const backLeaves = () => window.KPTUNativeBack?.leaveHere?.();
const there = place => router()?.current === place.view && (router()?.sub || null) === place.sub;

// 옮겨 온 뒤 사람이 화면을 건드렸으면, 저장이 늦게 끝나도 그 자리를 빼앗지 않는다.
let touched = false;
for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, () => { touched = true; }, true);

/** 넣을 곳의 화면으로. 옮겼으면(또는 이미 그 화면이면) true, 쓰던 글이 있거나 잠겼으면 false(그대로 둠). */
export async function landOn(target) {
  const place = sharePlace(target), r = router();
  if (!r?.openFrom || !canLand()) return false;
  const menu = window.KPTUMobileMenu;
  if (menu?.isOpen?.()) { await new Promise(done => menu.close(done)); await r.layer?.settling?.(); }
  if (!there(place) && (await r.openFrom(place.view, null, {sub: place.sub, offer: false})) !== true) return false;
  // 앞 화면 위에 떠 있던 창(쓰던 글 없음 — 위에서 확인)은 새 화면을 가리지 않게 그 창의 닫기 길로 닫는다.
  for (const open of document.querySelectorAll('dialog[open]')) {
    if (open.dispatchEvent(new Event('cancel', {cancelable: true})) && open.open) open.close();
  }
  touched = false;
  backLeaves();
  return true;
}
/** 다 넣은 뒤: 그 화면에 아직 있으면 넣은 줄을 보이고 밝힌다. row = {id, folder}. asked: 사람이 창에서 [저장]을 누른 것(그 누름은 '건드림'이 아님). 보이지 않았으면 false. */
export async function landed(target, row, {asked = false} = {}) {
  const place = sharePlace(target);
  if (!row?.id || !there(place) || (touched && !asked) || !canLand()) return false;
  touched = false;
  await router().layer?.settling?.();
  const id = CSS.escape(row.id);
  if (place.view === 'reading') await window.KPTUReading?.landed?.(row.id);
  else if (place.view === 'basket') {
    const detail = {id: row.id, folder: row.folder || null, done: null};
    window.dispatchEvent(new CustomEvent('kptu:note-landed', {detail}));
    await detail.done;
  }
  await router().layer?.settling?.();
  // 그 폴더로 들어가며 기록 칸이 바뀌었을 수 있다: 멈춘 그 자리에서 한 번 뒤로 = 공유하던 앱.
  if (!there(place) || touched) return true;
  backLeaves();
  void flashRecord({reading: `#readingView [data-rd-pick="${id}"]`, basket: `#noteRows [data-nx-note="${id}"]`, tasks: `[data-google-task="${id}"]`}[place.view]);
  return true;
}
