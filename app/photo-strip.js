// OD-크게보기 공용 부품(PHOTO-사진메뉴 1차, 2026-10-28): 원드라이브 사진 크게 보기 하나. 일기(diary.js)와 사진 메뉴(photos.js)가 함께 쓴다.
// 일기에 있던 크게 보기를 그대로 옮겨 왔다(모양·손동작·버튼줄 같음). 상태(목록·별표·지우기)는 부르는 화면이 갖고, 여기는 그리기와 손동작만 한다.
// 위 줄 [✕] '6 / 256' … 찍은 날짜·시각, 아래 버튼줄 [☆ 별표] [⇪ 공유] [지우기] [ⓘ 정보](사용자 결정 2026-10-28 07:45, 지우기는 선 아이콘·공용 .kptu-actbar S48-54).
// 손동작: 좌우 넘기기 = 앞뒤 사진, 위로 밀기 = 별표 토글, 아래로 밀기 = 닫기(× 버튼·뒤로가기도 닫기, router layer). S 키 = 별표.
// PHOTO-스와이프안내(2026-10-30 사용자 결정 "스와이프 모션 좋아"): 세로로 밀면 사진이 손가락을 따라 움직이고, 위로 정해진 거리(STAR_DIST)를 넘기면
// 가운데 별이 차오른다. 덜 밀고 놓으면 제자리(별표 안 됨). 별표 순간 큰 노란 별이 '톡' 커졌다가 아래 [별표] 버튼으로 들어가고(폰은 짧은 진동),
// 풀기는 빈 별이 흐려지며 사라진다. 아래로 밀어 닫기도 사진이 따라 내려가다 닫힌다. prefers-reduced-motion이면 움직임 없이 버튼 별만 바뀐다.
// 처음 HINT_TIMES번(기본 3번) 열 때 손가락 동그라미가 아래에서 위로 두 번 올라가는 시늉 + 사진 아래 작은 회색 한 줄. 본 횟수는 서버(view_prefs.photo_hint).
// PHOTO-전체화면확대(요청함 10/31): 두 손가락 벌리기·오므리기, 두 번 톡(다시 두 번 톡 = 원래 크기), PC는 휠·더블클릭으로 사진 안을 확대·축소한다.
// 확대 중에는 한 손가락(마우스 끌기)으로 사진 안을 움직이고 좌우 넘기기·세로 밀기는 쉰다. 다른 장으로 넘기면 원래 크기. 처음 확대할 때 부르는 화면이 준
// hires(item)로 원본 해상도를 받아 같은 칸 위에 겹쳐 띄운다(썸네일을 키우지 않음, 못 받으면 큰 그림 그대로). 배율은 메모리에만 둔다.
// [ⓘ 정보] 맨 아래 '불러오기 1.4초 (주소 0.5 · 사진 0.9)'(PHOTO-크게보기빨리): 그 칸이 메모리에 잰 시간(img-slot.js slotTiming), 기록·전송 없음.
// 🗑(원드라이브 사진만)은 묻지 않고 목록에서 바로 빼고 '휴지통으로 옮겼어요 · 되돌리기'를 몇 초 보여 준다. 그 시간이 지나거나 닫거나 화면을 떠나면
// 원드라이브 휴지통으로 보낸다(영구 삭제 아님). 되돌리기는 보내기 전이라 같은 자리로 그대로 돌아온다. 기기 저장 없음.
import {swipeKind, shareFileName, UNDO_MS, dragAxis, dragEnd, dragOffset, starFill, hintDue, hintNext, hintSeen, HINT_TEXT, loadTimeText,
  isGifPhoto, slideAt, stripOrder, stripPrio as stripPrioOf, STRIP_NEAR, STRIP_IDLE, stripFailText} from './photo-viewer-model.mjs';
import {slotTimingOf} from './img-slot.js';
import {attachPhotoZoom} from './photo-zoom-gesture.js';
import {viewPrefs} from './view-prefs.js';
import {preparePhotoBlob, sharePhotoElement, photoFilesFor, paintPhotoNote, quietNote, PHOTO_WAIT} from './photo-share.js';
import {attachPhotoLongPress, pointAnchor, LONG_PRESS_MS, LONG_PRESS_MOVE} from './photo-longpress.js';
import {notify} from './small-notice.js';
import {shareFrom} from './share-menu.js';
import {ACT_ICON} from './action-bar.mjs'; // UI-고르기줄(S48-54): 아래 줄 공용 부품
import {PHOTO_ACT_TEXT, PHOTO_MENUS, PHOTO_BAR_MENUS} from './photo-menu-items.mjs';
import {openBarMenu} from './photo-bar-menu.js'; // PHOTO-아래줄정돈(S49-34): [편집 ▾]·[더보기] 글자 메뉴
import {photoActButtons} from './photo-act-bar.mjs'; // PHOTO-크게보기메뉴통일(S49-23): 아래 버튼줄 그리기는 고르기 줄과 같은 코드 하나
import {playGot, playInto} from './video-play.js'; // 칸 안 재생·다음 원본·실패 판단(노트 영상과 같은 부품)
import {partStyles} from './part-styles.js';
import {locationText, LOCATION_SEP} from './photo-location-model.mjs';
import {chipsOf, splitWords, planAdd, planRemove, planRestore, planEdit, chipName, suggestWords, suggestName} from './photo-words-model.mjs'; // S73-140: 정보 칸 '찾는 말' 칩 순서·숨김 규칙은 정보 수정 창과 같은 한 곳
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('photo-strip');

let viewer = null, pending = null;

// 기다리던 지우기를 지금 보낸다. 실패하면 부르는 쪽이 사진을 제자리로 되돌리고(restore) 알린다.
async function commitPending({keepalive = false} = {}) {
  const p = pending; if (!p) return;
  pending = null; clearTimeout(p.timer);
  // STAB122: 지운 크게 보기를 닫은 뒤(닫으면 지금 보냄) 실패가 늦게 오면 그 사이 다른 사진으로 연 크게 보기가 있을 수 있다.
  // 그 화면은 지운 사진으로 건너뛰지 않고 보던 사진에 머문 채 목록만 새로 읽고, 실패 알림은 사진 화면 알림으로 낸다
  // (전에는 새 크게 보기가 되돌아온 사진으로 건너뛰어, 다음 [삭제]가 다른 사진을 지웠다).
  const same = () => !!viewer && viewer.box === p.box;
  if (same()) viewer.undoShown(false);
  try { await p.commit(p.token, {keepalive}); }
  catch (error) {
    p.restore(p.token);
    const text = p.errorText(error, 'delete');
    if (same()) { viewer.reload(p.id); viewer.note(text); }
    else { viewer?.reloadKeep(); p.onError?.(text); }
  }
}
function undoPending() {
  const p = pending; if (!p) return;
  pending = null; clearTimeout(p.timer);
  p.restore(p.token);
  viewer?.reload(p.id);
  viewer?.undoShown(false); viewer?.note('되돌렸어요.');
}
if (typeof document !== 'undefined') {
  window.addEventListener('pagehide', () => { if (pending) commitPending({keepalive:true}); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) commitPending({keepalive:true}); });
}

const zoomed = () => (globalThis.visualViewport?.scale || 1) > 1.05;
const still = () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
const buzz = () => { try { globalThis.navigator?.vibrate?.(12); } catch { /* 진동 없는 기기 */ } };
import {NEAR_WORD, nearText, nearStep, nearSame, nearSwipe} from './photo-near-model.mjs';
export const photoStripOpen = () => !!viewer;
export const photoStripNote = text => viewer?.note(text);
export const photoStripRefresh = () => viewer?.refresh();
export const photoStripReload = id => viewer?.reload(id);
export const photoStripDrop = id => viewer?.dropById(id);
export const photoStripPaintBar = () => viewer?.paintBar();
export const photoStripItem = () => viewer?.current?.() || null;
export const photoStripCommit = () => commitPending();
// S73-140: 찾는 말이 바뀌었을 때(정보 수정 창) 크게 보기 정보 칸의 '찾는 말' 줄을 새로 읽어 다시 그린다.
export const photoStripWordsChanged = () => viewer?.wordsChanged?.();
// PLANTPICK: 정보 칸 '식물' 줄이 바뀌었을 때(사진을 식물에 넣기·되돌리기) 열린 정보 칸만 다시 그린다.
export const photoStripPlantsChanged = () => viewer?.plantsChanged?.();
// 정보 칸 '찍은 곳' 줄이 바뀌었거나 늦게 왔다: 그 칸만 다시 그린다.
export const photoStripSpotChanged = () => viewer?.plantsChanged?.();

// opts:
//  host: 붙일 곳, list(): 지금 목록(부르는 화면의 배열), index, title(aria 이름), layerName: 라우터 겹 이름
//  element(item, size, {label, eager, prio}): 사진 칸, label(item, i): 그림 이름, when(item): 위 줄 찍은 때, caption(item): 사진 밑 한 줄
//  info(item): [[이름, 값]], original(item): {href} | {text}  — [ⓘ 정보] 판 맨 아래 '원본' 줄(셋 다 없으면 줄을 그리지 않는다, PHOTO-정보위치)
//  (이슈 5619번, 선택) spot(item) → null(줄 없음) | 'wait'(곧 온다 — 오면 photoStripSpotChanged) | dd 요소: '찍은 때' 아래 '찍은 곳' 줄.
//  (PHOTO-정보위치, 선택) location(item) → null(줄 없음) | {parts:[이름…], open?()} | Promise<그것 | null>: '출처' 아래 '위치' 줄.
//   Promise면 줄 자리를 먼저 잡고(빈 칸) 오면 채운다(줄 수가 바뀌지 않게). 한 번 받은 길은 이 크게 보기 메모리에만 둔다.
//  (S73-140 PHOTO-정보찾는말, 선택) words(item) → Promise<[{word, origin}]>: '위치' 아래 '찾는 말' 줄(숨김 아닌 말 칩, 자동 = 점선 + '자동', 직접 = 색).
//   말이 없으면 줄을 그리지 않는다(단 wordsEdit이 있고 words(item)이 null이 아니면 빈 줄 + [+], PHO3). 사진을 보일 때(앞뒤 장까지) 미리 받아 두고, 정보 칸은 받은 뒤 한 번에 그린다(받는 동안 앞 칸 자리를 그대로 두고 안 보이게).
//   findWord(word)가 있으면 칩이 단추 — 누르면 크게 보기를 닫고 그 낱말로 사진 찾기(부르는 화면의 찾기 길).
//  (이슈 5643번, 선택) desc = {row(item) → null(줄 없음) | 'wait' | dd 요소, writing(item)}: 맨 위 '설명' 줄(photos-desc-link.js). 쓰는 중에는 정보 칸을 다시 그리지 않는다.
//  faces(item, 앞뒤 사진들) → 단추들 [](선택, PHOTO-사람 ③-4): 사진 아래쪽 얼굴 줄. 없으면 줄 없음.
//  (PLANTPICK, 선택) plant(item, 단추): [공유] 메뉴 [식물에 넣기]. plants(item) → [{id, name, open}] | Promise: 정보 칸 '식물' 줄(없으면 줄 없음).
//   길이 길면 앞을 '…'로 줄이고 '…'를 누르면 전체, 길을 누르면 open()(그 폴더 열기 — 크게 보기는 닫는다). open이 없으면 글자만.
//  isStarred(item), toggleStar(item): 별표(서버 저장은 부르는 쪽)
//  (선택) ahead:false = 앞뒤 장을 미리 만들지 않고 보는 장만 받는다(돌아보기). deletable을 안 주면 [지우기] 단추가 없다.
//  deletable(item) → {ok, title, remain?}, take(item) → token|null(목록에서 빼고 다시 그림), restore(token), commit(token, {keepalive}) → Promise,
//  errorText(error, act), onError(text): 실패 알림 글. act = 'delete'(지우기) | 'play'(재생) — 글 머리는 동작별(stripFailText, 요청 4246). onClose({starChanged, restore})
//  (PHOTO-사진메뉴 2차, 선택) play(item) → Promise<주소 | {url, next}>: item.video면 칸 위 ▶를 누를 때 받아 <video>로 재생(주소는 메모리에만, 닫으면 버림).
//   next(있으면) = 이 주소를 못 틀 때(오류·첫 장면 안 옴·주소 못 받음) 다음으로 시도할 원본(같은 모양). 요청 4246: 폰 원본 먼저, 못 읽을 때만 클라우드.
//  (PHOTO-전체화면확대, 선택) hires(item) → Promise<주소 | {url, revoke}>: 확대할 때 받을 원본 해상도 그림 주소. revoke:true면 다 쓰고 놓는다(blob:).
//  (PHOTO-갤러리편집, 선택) editable(item) → true면 [✎ 편집]을 보인다(폰 앱만, 부르는 쪽이 정함). edit(item, 단추)는 누를 때.
//  (S48-32, 선택) choose(item, 단추, plain) → true면 부르는 쪽이 지우기를 맡는다(두 갈래 창 등). 두 갈래가 아니면 plain()으로 예전 지우기.
//   original(item)이 {download:true}를 돌려주면 [ⓘ] 판 맨 아래가 [⤓ 원본 다운로드] 단추가 되고 download(item)을 부른다. badge(item): 칸 위 작은 글('▶ 0:42').
// 크게 보기 받는 순서(작을수록 먼저): 보는 장 -2, 바로 앞뒤 -1, 두 장 건너 0. 격자 칸은 보이는 것 0·곧 보일 것 1(od-thumb-loader.js)이라 크게 보기가 앞선다.
// 크게 보기 아래 줄의 기본 목록(부르는 화면이 acts를 안 줄 때: 일기). 속성은 예전 이름 그대로(시험·손동작이 찾는다).
export {PLAY_WAIT_MS, PLAY_FAIL} from './video-play.js';
const STRIP_BASIC_BAR = Object.freeze(['star', 'share', 'edit', 'delete', 'detail']);
const STRIP_ACT_ATTR = Object.freeze({star:'data-diary-star aria-pressed="false"', share:'data-diary-share', edit:'data-strip-edit', delete:'data-od-delete', detail:'data-diary-info'});
// acts를 받은 화면(사진)의 [편집 ▾]·[더보기]는 글자 메뉴를 연다(data-strip-act). [정보]는 '더보기' 안 항목이라 정보 판 단추가 줄에 없다.
const STRIP_MENU_ATTR = Object.freeze({edit:'data-strip-act="edit"', more:'data-strip-act="more"'});
// PHOTO-폰사진선명빨리(S73-139): 순서는 넘기는 방향을 따른다(photo-viewer-model.mjs stripOrder·stripPrio).
export const stripPrio = (d, dir = 1) => stripPrioOf(d, dir);
// PHOTO-더하기 P5 '그 무렵' 줄(요청 4180번 ①-6, 고른 모양 B①): 부르는 화면이 near({rows(item), open(row, item)})를 주면 사진 칸 바로 아래 한 줄.
// 자리(높이)는 열 때부터 늘 잡아 두고 글만 바꾼다(기록이 늦게 와도 사진이 밀리지 않음). 사진 칸 밖 형제라 사진 넘기기·별표·닫기 손동작과 겹치지 않는다.
// 줄 위 좌우 밀기·‹ ›·(줄에 초점이 있을 때) ←/→ = 앞뒤 기록, 누르기·Enter = 그 기록으로(크게 보기는 닫는다). 저절로 돌지 않는다.
const NEAR_HTML = '<div class="diary-viewer-near" data-strip-near><button type="button" class="icon-btn diary-viewer-near-step" data-strip-near-step="-1" aria-label="이전 기록" hidden>‹</button>'
  + '<button type="button" class="row-act diary-viewer-near-row" data-strip-near-open hidden><span class="diary-viewer-near-word"></span><span class="diary-viewer-near-text" data-strip-near-text></span></button>'
  + '<span class="diary-viewer-near-count" data-strip-near-count aria-hidden="true"></span><button type="button" class="icon-btn diary-viewer-near-step" data-strip-near-step="1" aria-label="다음 기록" hidden>›</button></div>';
const FACES_NEAR = 20; // 얼굴 줄을 한 번에 물을 앞뒤 장 수(부르는 쪽이 묶어서 묻는다)
export function openPhotoStrip(opts) {
  const {host, list, index, title, layerName = 'diary-photo', element, label, when, caption = () => '', info, original, isStarred, toggleStar,
    deletable, take, restore, commit, errorText = (error, act = 'delete') => stripFailText(act), onError, onClose, play = null, download = null, badge = () => '', hires = null,
    editable = null, edit = null, choose = null, ahead = true, diary = null, plant = null, plants = null, acts = null, location = null, words = null, findWord = null, wordsEdit = null, suggest = null, near:nearby = null, faces = null, spot = null} = opts;
  const first = list();
  if (!first[index] || viewer) return null;
  let items = first.slice(), at = index, noteTimer = null, dir = 1, near = new Set();
  // PHOTO-크게보기메뉴통일(S49-23): 부르는 화면이 acts({avail, run})를 주면 고르기 아래 줄과 같은 버튼 목록(PHOTO_MENUS.viewBar)을 그리고, 안 주면(일기) 기본 다섯 개.
  const barIds = acts ? PHOTO_MENUS.viewBar : STRIP_BASIC_BAR;
  const barAttr = id => ((acts && STRIP_MENU_ATTR[id]) || STRIP_ACT_ATTR[id] || `data-strip-act="${id}"`);
  const trigger = document.activeElement, box = document.createElement('div');
  box.className = 'diary-viewer'; box.dataset.diaryViewer = '';
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', title);
  box.innerHTML = `<div class="diary-viewer-bar"><button type="button" class="diary-viewer-close" data-diary-viewer-close aria-label="크게 보기 닫기">✕</button><span class="diary-viewer-count" data-diary-viewer-count aria-live="polite"></span><span class="diary-viewer-when" data-diary-viewer-when></span></div><div class="diary-viewer-stage"><div class="diary-viewer-strip" data-diary-viewer-strip tabindex="0"></div><span class="diary-viewer-starfx" data-strip-starfx aria-hidden="true">★</span><span class="diary-viewer-finger" data-strip-finger aria-hidden="true" hidden></span><div class="diary-viewer-faces" data-diary-viewer-faces role="group" aria-label="사진 속 사람" hidden></div></div>${nearby ? NEAR_HTML : ''}<p class="diary-viewer-hint" data-diary-viewer-hint hidden>${HINT_TEXT}</p><p class="diary-viewer-caption" data-diary-viewer-caption></p><dl class="diary-viewer-info" data-diary-viewer-info hidden></dl><p class="diary-viewer-note" data-diary-viewer-note role="status"><span data-diary-viewer-note-text></span><button type="button" class="diary-viewer-undo" data-diary-undo hidden>되돌리기</button></p><div class="diary-viewer-actions kptu-actbar kptu-actbar-icon" role="group" aria-label="사진 동작">${photoActButtons(barIds, barAttr)}</div>`;
  const strip = box.querySelector('[data-diary-viewer-strip]'), count = box.querySelector('[data-diary-viewer-count]'), captionEl = box.querySelector('[data-diary-viewer-caption]');
  const whenEl = box.querySelector('[data-diary-viewer-when]'), infoEl = box.querySelector('[data-diary-viewer-info]'), infoBtn = box.querySelector('[data-diary-info]');
  const starBtn = box.querySelector('[data-diary-star]'), delBtn = box.querySelector('[data-od-delete]'), undoBtn = box.querySelector('[data-diary-undo]');
  const editBtn = box.querySelector('[data-strip-edit]');
  const actBtn = id => box.querySelector(`[${barAttr(id).split(' ')[0]}]`);
  const noteText = text => paintPhotoNote(box.querySelector('[data-diary-viewer-note-text]'), text);
  // PHOTO-폰앱공유(요청함 11/01 21:26): 알림 줄(공유 기다림 회색 칸·안내 글)을 눌러도 아무 일 없게. 줄 안 [되돌리기]만 받는다.
  // 예전에는 줄이 누름을 받지 않아 폰이 바로 아래 [🗑 지우기]로 옮겨 눌렀다(누르는 곳 보정) → '휴지통으로 옮겼어요'.
  quietNote(box.querySelector('[data-diary-viewer-note]'), '[data-diary-undo]');
  const fx = box.querySelector('[data-strip-starfx]'), finger = box.querySelector('[data-strip-finger]'), hintEl = box.querySelector('[data-diary-viewer-hint]');
  const fill = i => {
    const slide = strip.children[i];
    if (!slide || slide.dataset.filled) return;
    // 크게 보기는 화면 관찰 없이 바로 받는다: 보는 장이 먼저, 바로 앞뒤 장, 그다음 두 장 건너(stripPrio). 뒤에 가려진 격자 칸보다 먼저다.
    slide.dataset.filled = '1'; slide.append(element(items[i], 'large', {label:label(items[i], i), eager:true, prio:stripPrio(i - at, dir)}));
    if (items[i].video && play) playBtn(slide, items[i], i);
  };
  // 동영상 재생: 그 장의 썸네일 자리에 기기 기본 재생 막대(소리 켠 채). 다른 장으로 넘기면 멈춘다.
  // 요청 4246: play가 {url, next}를 주면 이 주소를 못 틀 때 next(다음 원본)로 한 번씩 넘어간다(폰 원본 → 클라우드). 다 못 틀면 실패 알림.
  const playBtn = (slide, item, i) => {
    if (slide.querySelector('[data-strip-play]')) return;
    const b = Object.assign(document.createElement('button'), {type:'button', className:'diary-viewer-play', textContent:`▶${badge(item) ? ' ' + badge(item) : ''}`});
    b.dataset.stripPlay = String(i); b.setAttribute('aria-label', '동영상 재생'); slide.append(b);
  };
  async function playAt(i) {
    const item = items[i], slide = strip.children[i];
    if (!item || !slide || slide.querySelector('video')) return;
    note(PHOTO_WAIT);
    let got;
    try { got = playGot(await play(item)); } catch (error) { note(errorText(error, 'play'), 4000); return; }
    if (viewer?.box !== box || items[i] !== item) return;
    startVideo(i, item, slide, got);
  }
  function startVideo(i, item, slide, got) {
    const thumb = slide.querySelector('img');
    playInto(slide, got, {className:'diary-viewer-video', poster:thumb?.currentSrc || thumb?.src || '',
      alive:() => viewer?.box === box, same:() => items[i] === item, errorText:error => errorText(error, 'play'),
      onStart:() => { slide.querySelector('[data-strip-play]')?.remove(); delete slide.dataset.stripPlayFailed; note(''); },
      onWait:() => { if (items[at] === item) note(PHOTO_WAIT); },
      // 다 못 틀면 한 줄로 알리고 ▶를 되돌린다.
      onFail:text => { slide.dataset.stripPlayFailed = '1'; playBtn(slide, item, i); if (items[at] === item) note(text, 8000); }});
  }
  const buildSlides = () => {
    near = new Set();
    strip.replaceChildren(...items.map(() => Object.assign(document.createElement('figure'), {className:'diary-slide'})));
    items.forEach((item, i) => { if (item.kind === 'upload') fill(i); });
  };
  // PHOTO-사람 ③-4: 사진 아래쪽에 얼굴과 이름. faces(item) → 단추들 [] (늦게 오면 부르는 쪽이 photoStripRefresh로 다시 부른다). 사진 위에 얹어 늦게 와도 사진이 움직이지 않는다.
  // 그림 밑 글. 정보 칸에 같은 글의 '설명' 줄이 있으면 겹쳐 보이지 않게 비운다.
  const captionOf = item => (!infoEl.hidden && infoEl.querySelector('[data-strip-desc]') ? '' : caption(item) || '');
  const facesEl = box.querySelector('[data-diary-viewer-faces]');
  const around = () => Array.from({length:FACES_NEAR}, (_, i) => [items[at + i + 1], items[at - i - 1]]).flat().filter(Boolean); // 가까운 장부터 앞뒤 번갈아
  let facesOf = ''; const paintFaces = item => { if (!faces) return; const l = item.video ? [] : faces(item, around()); facesEl.replaceChildren(...l); facesEl.hidden = !l.length; if (facesOf !== item.id) { facesOf = item.id; facesEl.scrollLeft = 0; } }; // 다른 사진이면 첫 얼굴부터
  const refresh = () => {
    const item = items[at]; if (!item) return; paintFaces(item);
    // 캡션이 나중에 읽힌 자료에 기대는 때(일기 '그날 맥락' 시각 맞춤 한 줄)도 다시 그리면 맞춰진다.
    captionEl.textContent = captionOf(item);
    const on = isStarred(item);
    starBtn.firstElementChild.innerHTML = on ? ACT_ICON.starOn : ACT_ICON.star; starBtn.setAttribute('aria-pressed', String(on)); starBtn.setAttribute('aria-label', on ? '별표 풀기' : '별표');
  };
  // PHOTO-정보위치: 사진마다 '위치' 한 번만 묻는다(id → {parts, open} | null | 'wait'). 펼친 긴 길(locFull)도 이 크게 보기 메모리에만.
  const locs = new Map(), locFull = new Set();
  const locOf = item => {
    if (typeof location !== 'function') return null;
    if (locs.has(item.id)) return locs.get(item.id);
    let r = null;
    try { r = location(item); } catch { r = null; }
    if (r && typeof r.then === 'function') {
      locs.set(item.id, 'wait');
      r.then(v => v, () => null).then(v => {
        locs.set(item.id, v && Array.isArray(v.parts) && v.parts.length ? v : {parts:[]});
        if (viewer?.box === box && items[at]?.id === item.id) paintInfo();
      });
      return 'wait';
    }
    const v = r && Array.isArray(r.parts) && r.parts.length ? r : null;
    locs.set(item.id, v);
    return v;
  };
  const locationDd = (item, loc) => {
    const dd = document.createElement('dd'); dd.dataset.stripLocation = '';
    if (loc === 'wait') { dd.dataset.stripLocation = 'wait'; return dd; } // 자리만(글자 없음) — 오면 같은 자리를 채운다
    if (!loc.parts.length) { dd.textContent = '알 수 없어요'; return dd; }
    const t = locationText(loc.parts), full = locFull.has(item.id) || !t.cut;
    if (!full) {
      const more = Object.assign(document.createElement('button'), {type:'button', className:'diary-viewer-loc-more', textContent:'…'});
      more.dataset.stripLocMore = ''; more.setAttribute('aria-label', `전체 위치 보기: ${t.full}`);
      dd.append(more, document.createTextNode(LOCATION_SEP));
    }
    const text = full ? t.full : t.text;
    if (typeof loc.open === 'function') {
      const b = Object.assign(document.createElement('button'), {type:'button', className:'diary-viewer-loc-open', textContent:text});
      b.dataset.stripLocOpen = ''; b.setAttribute('aria-label', `${t.full} 폴더 열기`); dd.append(b);
    } else dd.append(document.createTextNode(text));
    return dd;
  };
  // S73-140 PHOTO-정보찾는말: 사진마다 찾는 말 한 번만 묻는다(id → 칩 줄 [] | 'wait'). 이 크게 보기 메모리에만(원본은 서버 표).
  const wordRows = new Map();
  const WORDS_NONE = 'none'; // 붙일 수 없는 사진(출처 모름 등)
  // PHO3 ③: 사진마다 추천 재료 {near:[가까운 사진의 내 말 줄], skips:[거절한 말]}, 이 크게 보기에서 ✕로 거절한 말(서버 저장 실패해도 여기선 안 보임).
  const sugNear = new Map(), sugOff = new Map();
  const sugOf = (item, rows) => {
    const n = sugNear.get(item?.id);
    if (!n || !canWordEdit(item)) return [];
    return suggestWords(rows, n.near, [...(n.skips || []), ...(sugOff.get(item.id) || [])]);
  };
  const WORDS_WAIT_MS = 4000; // 이보다 늦으면 '없음'으로 보고 칸을 그린다(정보 칸이 오래 비지 않게)
  const wordsOf = item => {
    if (typeof words !== 'function' || !item) return [];
    if (wordRows.has(item.id)) return wordRows.get(item.id);
    let r;
    try { r = words(item); } catch { r = null; }
    // PHO3(요청 4092번 ①): words(item)가 null이면 찾는 말을 붙일 수 없는 사진 — 줄을 그리지 않는다(빈 줄·[+]도 없음).
    if (r === null || r === undefined) { wordRows.set(item.id, WORDS_NONE); return WORDS_NONE; }
    if (typeof r.then !== 'function') { const v = Array.isArray(r) ? r : []; wordRows.set(item.id, v); return v; }
    wordRows.set(item.id, 'wait');
    const done = (v, near = null) => {
      if (wordRows.get(item.id) !== 'wait') return;
      wordRows.set(item.id, Array.isArray(v) ? v : []);
      if (near) sugNear.set(item.id, near);
      if (viewer?.box === box && items[at]?.id === item.id) paintInfo();
    };
    const timer = setTimeout(() => done([]), WORDS_WAIT_MS);
    // PHO3 ③: 가까운 사진 추천 재료도 같이 받는다(정보 칸은 둘 다 온 뒤 한 번에 그림). 추천을 못 받으면 추천만 없이.
    const sug = canWordEdit(item) && typeof suggest?.list === 'function' ? Promise.resolve().then(() => suggest.list(item)).then(v => v, () => null) : Promise.resolve(null);
    Promise.all([r.then(v => v, () => []), sug]).then(([v, near]) => { clearTimeout(timer); done(v, near); });
    return 'wait';
  };
  // PHOTO-찾는말고치기: 정보 칸 칩 그 자리 고치기(결정 docs/design/standard-interactions.md V3).
  // wedit = {id(사진), all(꾹 눌러 흔들리는 상태), input(입력칸이 된 칩 id | 'new' | null), focus}. 이 크게 보기 메모리에만(서버 저장은 wordsEdit.apply).
  let wedit = null, wordChain = Promise.resolve(), holdSwallow = false, holdTimer = 0;
  const canWordEdit = item => !!wordsEdit && !!item && typeof words === 'function';
  const wordsDd = (list, edit, sug = []) => {
    const dd = document.createElement('dd'); dd.dataset.stripWords = '';
    if (edit) dd.dataset.editing = edit.all ? 'all' : 'one';
    const box2 = document.createElement('span'); box2.className = 'pi-chips';
    for (const r of list) {
      const auto = r.origin === 'auto';
      if (edit && edit.input === r.id) {
        const input = Object.assign(document.createElement('input'), {type:'text', className:'pi-chip-input', value:r.word, maxLength:30, autocomplete:'off', enterKeyHint:'done'});
        input.dataset.stripWordInput = r.id; input.setAttribute('aria-label', '찾는 말 수정');
        const chip = document.createElement('span'); chip.className = `pi-chip ${auto ? 'auto' : 'me'}`; chip.dataset.stripWord = r.word; chip.dataset.stripEditing = '';
        chip.append(input, Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-x', textContent:'×'}));
        chip.lastChild.dataset.stripWordX = r.id; chip.lastChild.setAttribute('aria-label', `${chipName(r)}, 삭제`);
        box2.append(chip); continue;
      }
      const w = document.createElement('span'); w.className = 'pi-chip-word';
      if (auto) w.append(Object.assign(document.createElement('em'), {textContent:'자동'}));
      w.append(document.createTextNode(r.word));
      if (edit?.all) {
        const chip = document.createElement('span');
        chip.className = `pi-chip ${auto ? 'auto' : 'me'}`; chip.dataset.stripWord = r.word; chip.dataset.origin = auto ? 'auto' : 'me'; chip.dataset.stripId = r.id;
        const open = Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-open'});
        open.dataset.stripWordOpen = r.id; open.setAttribute('aria-label', `${chipName(r)}, 수정`); open.append(w);
        const x = Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-x', textContent:'×'});
        x.dataset.stripWordX = r.id; x.setAttribute('aria-label', `${chipName(r)}, 삭제`);
        chip.append(open, x); box2.append(chip); continue;
      }
      const chip = document.createElement(findWord || canWordEdit(items[at]) ? 'button' : 'span');
      chip.className = `pi-chip ${auto ? 'auto' : 'me'}`; chip.dataset.stripWord = r.word; chip.dataset.origin = auto ? 'auto' : 'me'; chip.dataset.stripId = r.id;
      if (chip.tagName === 'BUTTON') { chip.type = 'button'; chip.setAttribute('aria-label', `${chipName(r)}, ${canWordEdit(items[at]) ? '메뉴 열기' : '이 말로 사진 찾기'}`); }
      chip.append(w); box2.append(chip);
    }
    // PHO3 ③: 추천 칩(점선·'추천') — 누르면 내 말로 붙음, ×는 이 사진에 다시 추천 안 함. 고치는 중에는 그리지 않는다.
    if (!edit) for (const word of sug) {
      const chip = document.createElement('span'); chip.className = 'pi-chip sug'; chip.dataset.stripSug = word;
      const w = document.createElement('span'); w.className = 'pi-chip-word';
      w.append(Object.assign(document.createElement('em'), {textContent:'추천'}), document.createTextNode(word));
      const open = Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-open'});
      open.dataset.stripSugAdd = word; open.setAttribute('aria-label', `${suggestName(word)}, 붙이기`); open.append(w);
      const x = Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-x', textContent:'×'});
      x.dataset.stripSugX = word; x.setAttribute('aria-label', `${suggestName(word)}, 다시 추천 안 함`);
      chip.append(open, x); box2.append(chip);
    }
    if (edit?.input === 'new') {
      const input = Object.assign(document.createElement('input'), {type:'text', className:'pi-chip-input', maxLength:200, autocomplete:'off', enterKeyHint:'done'});
      input.dataset.stripWordInput = 'new'; input.setAttribute('aria-label', '추가할 찾는 말'); box2.append(input);
    } else if (canWordEdit(items[at])) {
      const add = Object.assign(document.createElement('button'), {type:'button', className:'pi-chip-add', textContent:'+'});
      add.dataset.stripWordAdd = ''; add.setAttribute('aria-label', '찾는 말 추가'); box2.append(add);
    }
    dd.append(box2);
    return dd;
  };
  // PLANTPICK(요청 4187): '식물' 줄 = 이 사진이 든 식물 이름. plants(item) → [{id, name, open}] | Promise(목록을 처음 읽는 동안, 그 뒤는 바로 답함).
  // 정보 칸을 열었을 때만 묻는다(사진을 넘길 때마다 묻지 않음). 없으면 줄이 없고, 늦거나 못 읽으면 이번 크게 보기에서는 줄 없이 그린다.
  let plantsOff = false, plantsWait = null;
  const plantsOf = item => {
    if (typeof plants !== 'function' || plantsOff || item.video) return [];
    let r; try { r = plants(item); } catch { r = []; }
    if (typeof r?.then !== 'function') return Array.isArray(r) ? r : [];
    if (!plantsWait) {
      const late = new Promise((_, no) => setTimeout(no, WORDS_WAIT_MS, new Error('late')));
      plantsWait = Promise.race([r, late]).catch(() => { plantsOff = true; }).then(() => { plantsWait = null; if (viewer?.box === box) repaintKeep(); });
    }
    return 'wait';
  };
  const plantsDd = list => {
    const dd = document.createElement('dd'); dd.dataset.stripPlants = '';
    list.forEach((p, i) => {
      const b = Object.assign(document.createElement('button'), {type:'button', className:'diary-viewer-loc-open', textContent:p.name});
      b.dataset.stripPlant = p.id; b.setAttribute('aria-label', `${p.name} 식물 보기`); b.addEventListener('click', event => { event.stopPropagation(); p.open(); });
      dd.append(...(i ? [document.createTextNode(' · ')] : []), b);
    });
    return dd;
  };
  const paintInfo = () => {
    const item = items[at]; if (!item || infoEl.hidden) return;
    // 설명 줄(desc): 쓰는 중이면 다시 그리지 않고, 곧 오면 찾는 말처럼 기다렸다 한 번에 그린다.
    if (opts.desc?.writing(item)) return;
    const de = opts.desc?.row(item);
    if (de === 'wait') { wordsOf(item); infoEl.dataset.stripWait = ''; infoEl.setAttribute('aria-busy', 'true'); return; }
    // 찾는 말을 받는 중이면 다시 그리지 않고(칸이 두 번 그려져 밀리지 않게) 앞 칸 자리를 그대로 둔 채 안 보이게 — 오면 한 번에 그린다.
    const wl = wordsOf(item);
    const pl = plantsOf(item), sp = spot?.(item) || null;
    if (wl === 'wait' || pl === 'wait' || sp === 'wait') { infoEl.dataset.stripWait = ''; infoEl.setAttribute('aria-busy', 'true'); return; }
    delete infoEl.dataset.stripWait; infoEl.removeAttribute('aria-busy');
    const row = (k, dd) => [Object.assign(document.createElement('dt'), {textContent:k}), dd];
    const rows = info(item).filter(([, v]) => v).flatMap(([k, v]) => row(k, Object.assign(document.createElement('dd'), {textContent:v})));
    if (sp) { const w = rows.findIndex((el, i) => i % 2 === 0 && el.textContent === '찍은 때'); rows.splice(w < 0 ? 0 : w + 2, 0, ...row('찍은 곳', sp)); }
    // '위치'는 '출처' 바로 아래(출처 줄이 없으면 맨 끝).
    const loc = locOf(item);
    if (loc) {
      const at2 = rows.findIndex((el, i) => i % 2 === 0 && el.textContent === '출처');
      rows.splice(at2 >= 0 ? at2 + 2 : rows.length, 0, ...row('위치', locationDd(item, loc)));
    }
    // '찾는 말'은 '위치' 바로 아래(위치가 없으면 출처 아래, 둘 다 없으면 끝).
    // PHO3(요청 4092번 ①, 2026-12-11 사용자 결정 — S73-140 '없으면 줄 없음'을 바꿈): 그 자리에서 고칠 수 있는 사진이면 말이 없어도 줄을 늘 그리고 끝에 [+].
    // 고칠 수 없는 화면(wordsEdit 없음)·붙일 수 없는 사진은 예전처럼 말이 있을 때만.
    if (wedit && wedit.id !== item.id) wedit = null;
    const live = chipsOf(wl);
    if (live.length || (wedit && wedit.id === item.id) || (wl !== WORDS_NONE && canWordEdit(item))) {
      const names = rows.filter((el, i) => i % 2 === 0).map(el => el.textContent);
      const after = names.lastIndexOf('위치') >= 0 ? names.lastIndexOf('위치') : names.lastIndexOf('출처');
      rows.splice(after >= 0 ? after * 2 + 2 : rows.length, 0, ...row('찾는 말', wordsDd(live, wedit, sugOf(item, Array.isArray(wl) ? wl : []))));
    }
    if (pl.length) rows.push(...row('식물', plantsDd(pl)));
    if (de) rows.unshift(...row('설명', de));
    const hadFocus = infoEl.contains(document.activeElement);
    infoEl.replaceChildren(...rows); captionEl.textContent = captionOf(item);
    if (hadFocus && !box.contains(document.activeElement)) { infoEl.tabIndex = -1; infoEl.focus({preventScroll:true}); } // 입력칸이 사라져도 키(Esc·←→)가 크게 보기 안에서 들리게
    const wi = wedit?.focus ? infoEl.querySelector('[data-strip-word-input]') : null;
    if (wi) { wedit.focus = false; wi.focus(); wi.select?.(); }
    const o = original(item) || {}, dd = document.createElement('dd');
    if (o.download && download) {
      const b = Object.assign(document.createElement('button'), {type:'button', className:'diary-viewer-original', textContent:`⤓ ${PHOTO_ACT_TEXT.original}`});
      b.dataset.stripOriginal = ''; dd.append(b);
    } else if (o.href) {
      const a = Object.assign(document.createElement('a'), {href:o.href, target:'_blank', rel:'noopener noreferrer', className:'diary-viewer-original', textContent:PHOTO_ACT_TEXT.original});
      a.dataset.diaryOriginal = ''; dd.append(a);
    } else dd.textContent = o.text || '';
    // PHOTO-정보위치: 받을 길도 글도 없으면(폰 사진 = 폰에 있는 그 파일이 원본) 빈 '원본' 줄을 그리지 않는다.
    if (dd.childNodes.length) infoEl.append(Object.assign(document.createElement('dt'), {textContent:'원본'}), dd);
    const took = loadTimeText(slotTimingOf(slidePhoto(at)));
    if (took) { const t = Object.assign(document.createElement('dd'), {textContent:took}); t.dataset.stripLoadTime = ''; infoEl.append(Object.assign(document.createElement('dt'), {textContent:'불러오기'}), t); }
  };
  const slidePhoto = i => strip.children[i]?.querySelector('.diary-photo') || null;
  const prepareShown = () => { const el = slidePhoto(at); if (el) preparePhotoBlob(el); };
  // 버튼마다 보일지·눌릴지: 별표·공유(안 되는 기기는 누르면 안내)·정보 판은 늘 보이고, 지우기·편집은 이 화면 규칙(deletable·editable), 나머지는 부르는 화면의 고르기 줄과 같은 규칙(acts.avail).
  // [편집 ▾]·[더보기] 안 항목: 표(PHOTO_BAR_MENUS.viewBar)의 순서대로, 지금 쓸 수 있는 것만(보이는 규칙은 부르는 화면의 acts.avail 한 곳, 사진 편집은 이 화면 규칙 editable).
  const menuRows = (menuId, item) => (PHOTO_BAR_MENUS.viewBar[menuId] || []).flatMap(id => {
    if (id === 'detail') return [{id}];
    if (id === 'edit') return editable && edit && editable(item) ? [{id}] : [];
    const a = acts.avail(id, item);
    // S53-12: 권한·판 때문에 못 하는 항목(why)은 흐리게 보이되 누르면 이유 한 줄(photo-bar-menu.js off).
    return a.hidden ? [] : [{id, disabled:!!a.disabled && !a.why, ...(a.why ? {why:a.why} : {})}];
  });
  const toggleInfo = () => { infoEl.hidden = !infoEl.hidden; infoBtn?.setAttribute('aria-expanded', String(!infoEl.hidden)); paintInfo(); if (infoEl.hidden && items[at]) captionEl.textContent = captionOf(items[at]); };
  // 정보 수정 창에서 찾는 말이 바뀌면 지금 사진 것을 버리고 다시 받는다(받는 동안 칸은 그 자리 그대로).
  const plantsChanged = () => { if (items[at]) repaintKeep(); };
  const wordsChanged = () => { const item = items[at]; if (!item) return; wordRows.delete(item.id); sugNear.delete(item.id); wordsOf(item); paintInfo(); };
  // ---- PHOTO-찾는말고치기: 칩 한 번 누르기 = 메뉴, 꾹 누르기 = 흔들리는 고치는 상태, 입력은 즉시 서버 저장 ----
  const WORD_FAIL = '찾는 말을 저장하지 못했어요';
  const repaintKeep = () => {
    const cur = infoEl.querySelector('[data-strip-word-input]');
    const keep = cur && {id:cur.dataset.stripWordInput, v:cur.value, on:document.activeElement === cur};
    paintInfo();
    const now = keep && [...infoEl.querySelectorAll('[data-strip-word-input]')].find(el => el.dataset.stripWordInput === keep.id);
    if (now) { now.value = keep.v; if (keep.on) now.focus(); }
  };
  // 걸음들(photo-words-model.mjs plan*)을 차례로 서버에: 앞 요청이 끝난 뒤 다음(순서 보장). 실패하면 알리고 서버에서 다시 받는다.
  const wordMoved = new Map();
  const runWordOps = (item, ops) => {
    wordChain = wordChain.then(async () => {
      const before = wordRows.get(item.id);
      let rows = Array.isArray(before) ? before.slice() : [];
      try {
        for (const raw of ops) {
          // 앞 요청이 이름을 바꾼 줄이면 바뀐 줄을 가리킨다(줄 id = 출처·사진 열쇠·낱말, photo-words.js).
          const op = wordMoved.has(raw.id) ? {...raw, id:wordMoved.get(raw.id)} : raw;
          const row = await wordsEdit.apply(item, op);
          if (row) wordMoved.delete(row.id);
          if (row && op.op === 'rename' && row.id !== op.id) { for (const [from, to] of wordMoved) if (to === op.id) wordMoved.set(from, row.id); wordMoved.set(op.id, row.id); }
          if (op.op === 'hide') rows = rows.map(r => (r.id === op.id ? {...r, hidden_at:new Date().toISOString()} : r));
          else if (op.op === 'delete') rows = rows.filter(r => r.id !== op.id);
          else if (row) rows = [...rows.filter(r => r.id !== row.id && r.id !== op.id), row];
        }
        wordRows.set(item.id, rows);
        wordsEdit.changed?.();
        if (viewer?.box === box && items[at]?.id === item.id) repaintKeep();
        return true;
      } catch {
        notify(WORD_FAIL, {error:true});
        wordRows.delete(item.id);
        if (viewer?.box === box && items[at]?.id === item.id) { wordsOf(item); repaintKeep(); }
        return false;
      }
    });
    return wordChain;
  };
  const removeWord = (item, row) => {
    const op = planRemove(row);
    void runWordOps(item, [op]).then(ok => {
      if (ok) notify('찾는 말을 삭제했어요', {deleted:true, ms:6000, undo:async () => { await runWordOps(item, [planRestore(row, op)]); }});
    });
  };
  const wordRowsOf = item => (Array.isArray(wordRows.get(item?.id)) ? wordRows.get(item.id) : []);
  // 입력칸 글을 확정(칩 수정·새 말). 한 칩 고치기(메뉴)는 확정하면 끝, 흔들리는 상태는 그대로 남는다.
  const commitWordInput = () => {
    const el = infoEl.querySelector('[data-strip-word-input]'), item = items[at];
    if (!el || !wedit || !item) return;
    const id = el.dataset.stripWordInput, value = el.value, rows = wordRowsOf(item);
    let ops = [];
    if (id === 'new') {
      let cur = rows.slice();
      for (const word of splitWords(value)) {
        const op = planAdd(cur, word);
        if (op.op === 'none') continue;
        ops.push(op);
        cur = op.op === 'revive' ? cur.map(r => (r.id === op.id ? {...r, hidden_at:null, origin:'me'} : r)) : [...cur, {id:`new:${word}`, word, origin:'me'}];
      }
    } else { const row = rows.find(r => r.id === id); ops = row ? planEdit(rows, row, value) : []; }
    wedit.input = null;
    if (!wedit.all) wedit = null;
    paintInfo();
    if (ops.length) void runWordOps(item, ops);
  };
  const endWordEdit = () => { commitWordInput(); if (wedit) { wedit = null; paintInfo(); } };
  const cancelWordEdit = () => {
    if (wedit?.input) { wedit.input = null; if (!wedit.all) wedit = null; } else wedit = null;
    paintInfo();
  };
  const openWordMenu = chip => {
    const item = items[at], row = wordRowsOf(item).find(r => r.id === chip.dataset.stripId);
    if (!row) return;
    openBarMenu(chip, [...(findWord ? [{id:'wordFind'}] : []), {id:'wordEdit'}, {id:'wordDel'}], id => {
      if (id === 'wordFind') { if (findWord) { closePhotoStrip({restore:false}); findWord(row.word); } }
      else if (id === 'wordEdit') { wedit = {id:item.id, all:false, input:row.id, focus:true}; paintInfo(); }
      else removeWord(item, row);
    });
  };
  const wordClick = event => {
    const t = event.target, item = items[at];
    if (!canWordEdit(item)) return false;
    if (holdSwallow && t.closest('[data-strip-word]')) { holdSwallow = false; return true; } // 꾹 누른 손가락을 뗄 때 따라오는 클릭 하나
    if (wedit && !t.closest('.pi-chip,[data-strip-word-add]')) { endWordEdit(); return false; } // 아무 곳 누르면 확정(눌린 것은 그대로 이어서)
    // PHO3 ③: 추천 칩 누르기 = 내 말로 붙이기(서버 저장), × = 이 사진에 다시 추천 안 함(서버 기록, 못 적어도 이 크게 보기에선 숨김).
    const sa = t.closest('[data-strip-sug-add]');
    if (sa) {
      const word = sa.dataset.stripSugAdd, op = planAdd(wordRowsOf(item), word);
      sugOff.set(item.id, [...(sugOff.get(item.id) || []), word]); // 저장을 기다리는 동안 두 번 눌리지 않게 추천에서 바로 뺀다
      if (op.op !== 'none') void runWordOps(item, [op]); else paintInfo();
      return true;
    }
    const sx = t.closest('[data-strip-sug-x]');
    if (sx) {
      const word = sx.dataset.stripSugX;
      sugOff.set(item.id, [...(sugOff.get(item.id) || []), word]);
      paintInfo();
      Promise.resolve().then(() => suggest?.skip?.(item, word)).catch(() => {});
      return true;
    }
    const x = t.closest('[data-strip-word-x]');
    if (x) {
      const row = wordRowsOf(item).find(r => r.id === x.dataset.stripWordX);
      if (wedit?.input === x.dataset.stripWordX) { wedit.input = null; if (!wedit.all) wedit = null; paintInfo(); } else commitWordInput();
      if (row) removeWord(item, row);
      return true;
    }
    if (t.closest('[data-strip-word-add]')) { commitWordInput(); wedit = {id:item.id, all:!!wedit?.all, input:'new', focus:true}; paintInfo(); return true; }
    const open = t.closest('[data-strip-word-open]');
    if (open) { commitWordInput(); wedit = {id:item.id, all:true, input:open.dataset.stripWordOpen, focus:true}; paintInfo(); return true; }
    if (t.closest('[data-strip-word-input]')) return true;
    const chip = t.closest('button[data-strip-word][data-strip-id]');
    if (chip) { openWordMenu(chip); return true; }
    return false;
  };
  // 꾹 누르기(0.5초, 10px 넘게 움직이면 취소) = 칩들이 흔들리는 고치는 상태 + 누른 칩은 바로 입력칸.
  let lp = null;
  const lpClear = () => { if (lp) clearTimeout(lp.timer); lp = null; };
  infoEl.addEventListener('pointerdown', event => {
    lpClear();
    const item = items[at];
    if (!canWordEdit(item) || (event.pointerType === 'mouse' && event.button !== 0)) return;
    const chip = event.target.closest?.('[data-strip-id]');
    if (!chip || event.target.closest('[data-strip-word-x],input')) return;
    const me = {x:event.clientX, y:event.clientY, timer:0};
    me.timer = setTimeout(() => {
      if (lp !== me) return;
      lp = null; holdSwallow = true; clearTimeout(holdTimer); holdTimer = setTimeout(() => { holdSwallow = false; }, 10000);
      if (wedit?.input) commitWordInput();
      wedit = {id:item.id, all:true, input:chip.dataset.stripId, focus:true}; paintInfo();
    }, LONG_PRESS_MS);
    lp = me;
  });
  infoEl.addEventListener('pointermove', event => { if (lp && Math.hypot(event.clientX - lp.x, event.clientY - lp.y) > LONG_PRESS_MOVE) lpClear(); });
  for (const name of ['pointerup', 'pointercancel', 'pointerleave']) infoEl.addEventListener(name, lpClear);
  // 손가락을 뗀 뒤 0.4초 안에 오지 않은 클릭은 따라오는 클릭이 아니다(다음 진짜 누르기를 삼키지 않게).
  for (const name of ['pointerup', 'pointercancel']) infoEl.addEventListener(name, () => { if (holdSwallow) { clearTimeout(holdTimer); holdTimer = setTimeout(() => { holdSwallow = false; }, 400); } });
  infoEl.addEventListener('contextmenu', event => { if (canWordEdit(items[at]) && event.target.closest?.('[data-strip-word]')) event.preventDefault(); });
  infoEl.addEventListener('compositionend', event => {
    const el = event.target.closest?.('[data-strip-word-input]');
    if (el?.dataset.stripWait) { delete el.dataset.stripWait; if (el.isConnected) commitWordInput(); }
  });
  const runMenuItem = (id, btn) => {
    const item = items[at]; if (!item) return;
    if (id === 'detail') { toggleInfo(); return; }
    if (id === 'edit') { if (editable?.(item)) edit?.(item, btn); return; }
    return Promise.resolve(acts.run(id, item, btn)).finally(() => { if (viewer?.box === box) paintBar(); });
  };
  // 버튼마다 보일지·눌릴지: 별표·공유는 늘 보이고, 지우기는 이 화면 규칙(deletable), [편집 ▾]·[더보기]는 안에 쓸 항목이 있을 때만(acts 없는 화면=일기는 예전 다섯 개).
  const paintBar = () => {
    const item = items[at]; if (!item) return;
    for (const id of barIds) {
      const b = actBtn(id); if (!b) continue;
      let a = {hidden:false};
      // S53-7: 못 지우는 사진도 [지우기]를 눌리게 두고(흐리게·aria-disabled) 누르면 이유를 한 줄 보인다 — 폰에서는 title(마우스 올림)이 안 보여 무반응처럼 보였다.
      if (id === 'delete' && !deletable) { b.hidden = true; continue; }
      if (id === 'delete') { const d = deletable(item); b.title = d.title; b.hidden = !!d.none; b.disabled = false; b.setAttribute('aria-disabled', String(!d.ok)); continue; }
      else if (id === 'edit' && !acts) a = {hidden:!(editable && edit && editable(item))};
      else if (acts && (id === 'edit' || id === 'more')) {
        // [편집 ▾]·[더보기]도 안 항목이 모두 못 쓰는 때 무반응 대신 누르면 한 줄(S53-7).
        const rows = menuRows(id, item); b.hidden = !rows.length; b.disabled = false; b.setAttribute('aria-disabled', String(!rows.some(r => !r.disabled))); continue;
      }
      b.hidden = !!a.hidden; b.disabled = !!a.disabled;
    }
  };
  const nearEl = box.querySelector('[data-strip-near]');
  let nearList = [], nearAt = 0, nearDay = null, nearItem = null, nearTouch = null;
  function paintNear() {
    if (!nearEl) return;
    const row = nearList[nearAt] || null, open = nearEl.querySelector('[data-strip-near-open]'), many = nearList.length > 1;
    open.hidden = !row;
    nearEl.querySelector('.diary-viewer-near-word').textContent = row ? `${NEAR_WORD} · ` : '';
    nearEl.querySelector('[data-strip-near-text]').textContent = nearText(row);
    if (row) open.setAttribute('aria-label', `${NEAR_WORD} ${nearText(row)}${many ? ` (${nearAt + 1}/${nearList.length})` : ''} 열기`);
    nearEl.querySelector('[data-strip-near-count]').textContent = many ? `${nearAt + 1}/${nearList.length}` : '';
    for (const b of nearEl.querySelectorAll('[data-strip-near-step]')) { b.hidden = !many; b.disabled = nearStep(nearAt, nearList.length, Number(b.dataset.stripNearStep)) === nearAt; }
  }
  // 사진이 바뀌면 그 사진의 첫 기록으로. 같은 날이면 답이 올 때까지 보이던 글을 두고(깜박임 없음), 다른 날이면 글만 비운다(자리는 그대로).
  function askNear(item) {
    if (!nearEl || !nearby || nearItem === item) return;
    nearItem = item;
    const day = item?.day || null;
    if (day !== nearDay) { nearDay = day; nearList = []; nearAt = 0; paintNear(); }
    Promise.resolve().then(() => nearby.rows(item)).then(list => {
      if (viewer?.box !== box || nearItem !== item) return;
      const next = Array.isArray(list) ? list : [];
      if (nearSame(nearList, next) && nearAt === 0) return;
      nearList = next; nearAt = 0; paintNear();
    }, () => {});
  }
  const stepNear = d => { const next = nearStep(nearAt, nearList.length, d); if (next === nearAt) return; nearAt = next; nearEl.dataset.stripNearDir = d < 0 ? 'back' : 'next'; paintNear(); };
  const openNear = () => { const row = nearList[nearAt], item = nearItem; if (!row || !nearby?.open) return; closePhotoStrip({restore:false}); void Promise.resolve().then(() => nearby.open(row, item)).catch(() => {}); };
  if (nearEl) {
    nearEl.addEventListener('click', event => {
      event.stopPropagation();
      const b = event.target.closest('[data-strip-near-step]');
      if (b) { stepNear(Number(b.dataset.stripNearStep)); return; }
      if (event.target.closest('[data-strip-near-open]')) { if (nearTouch?.moved) { nearTouch = null; return; } openNear(); }
    });
    nearEl.addEventListener('keydown', event => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault(); event.stopPropagation(); stepNear(event.key === 'ArrowRight' ? 1 : -1);
    });
    // 줄 안 손가락은 줄이 처리하고 위로 보내지 않는다(크게 보기 밖 탭 밀기·뒤로 밀기로 새지 않게). 위아래는 아무것도 하지 않는다.
    nearEl.addEventListener('touchstart', event => { event.stopPropagation(); nearTouch = event.touches.length === 1 ? {x:event.touches[0].clientX, y:event.touches[0].clientY, moved:false} : null; }, {passive:true});
    nearEl.addEventListener('touchmove', event => { event.stopPropagation(); }, {passive:true});
    nearEl.addEventListener('touchend', event => {
      event.stopPropagation();
      const t = nearTouch, p = event.changedTouches[0]; if (!t || !p) return;
      const d = nearSwipe(p.clientX - t.x, p.clientY - t.y);
      if (d) { t.moved = true; stepNear(d); setTimeout(() => { if (nearTouch === t) nearTouch = null; }, 400); } else nearTouch = null;
    }, {passive:true});
    nearEl.addEventListener('touchcancel', () => { nearTouch = null; }, {passive:true});
  }
  const show = () => {
    const item = items[at];
    count.textContent = `${at + 1} / ${items.length}`;
    whenEl.textContent = when(item);
    captionEl.textContent = captionOf(item);
    askNear(item);
    paintBar();
    // PHOTO-폰사진선명빨리(S73-139): 넘기는 쪽을 먼저 미리 받는다(stripOrder). 가까운 범위(앞뒤 두 장)를 벗어난 칸에는 STRIP_IDLE을 보내
    // 아직 받는 중이면 취소하게 한다(폰 원본 칸이 듣는다, 원드라이브 대기열은 순서를 당기기만 하므로 그대로).
    const nowNear = new Set();
    for (const step of ahead ? stripOrder(dir) : [0]) {
      const i = at + step;
      if (!strip.children[i]) continue;
      nowNear.add(i);
      // 이미 받기 시작한 장(앞서 앞뒤 장으로 미리 받던 것)은 지금 자리에 맞게 순서만 당긴다(PHOTO-속도). 그림 칸이 'photo-prio'를 듣는다.
      if (strip.children[i].dataset.filled) slidePhoto(i)?.dispatchEvent(new CustomEvent('photo-prio', {detail:stripPrio(step, dir)}));
      fill(i);
    }
    for (const i of near) if (!nowNear.has(i) && Math.abs(i - at) > STRIP_NEAR) slidePhoto(i)?.dispatchEvent(new CustomEvent('photo-prio', {detail:STRIP_IDLE}));
    near = nowNear;
    strip.querySelectorAll('video').forEach(v => { if (v.parentElement !== strip.children[at]) v.pause?.(); });
    // 찾는 말은 보는 장·앞뒤 장을 미리 받아 둔다 — 정보 칸을 열거나 넘길 때 이미 와 있게.
    for (const step of [0, 1, -1]) if (items[at + step]) wordsOf(items[at + step]);
    refresh(); paintInfo(); prepareShown();
    // PHOTO-GIF움직임: GIF는 큰 그림(줄인 정지 그림) 위에 원본을 바로 겹쳐 움직이게 한다(확대할 때 받는 원본 길과 같은 loadHires).
    if (isGifPhoto(item)) loadHires();
  };
  const note = (text, ms = 0) => { clearTimeout(noteTimer); noteText(text); if (ms) noteTimer = setTimeout(() => { if (!pending) noteText(''); }, ms); };
  // 보는 장의 그림이 뜨면(load는 거품이 없어 잡기 단계로 듣는다) 그 그림의 바이트를 미리 준비해 [공유]를 바로 넘긴다.
  strip.addEventListener('load', event => { setTimeout(prepareShown, 0); if (event.target?.closest?.('.diary-slide') === strip.children[at]) paintInfo(); }, true);
  // PHOTO-크게보기정렬(S73-12): 보이는 칸 = at 하나(별표·공유·편집·지우기·확대·큰 판 받기가 모두 at을 쓴다). 칸 자리는 실제 칸 폭(소수)으로 재고 실제 칸 위치로 간다.
  // 예전에는 정수 clientWidth × 번호로 계산해 폭이 소수인 폰(폴드)에서 뒤 칸일수록 보이는 사진과 at이 한두 장 어긋났다.
  const slideW = () => strip.children[0]?.getBoundingClientRect().width || strip.clientWidth || 1;
  const shownAt = () => slideAt(strip.scrollLeft, slideW(), items.length);
  const leftOf = i => { const c = strip.children[i]; return c ? strip.scrollLeft + c.getBoundingClientRect().left - strip.getBoundingClientRect().left : 0; };
  const goTo = (i, behavior = 'instant') => { const left = leftOf(i); if (behavior === 'smooth') strip.scrollTo({left, behavior}); else strip.scrollLeft = left; };
  const sync = () => { const next = shownAt(); if (next !== at && items[next]) { resetZoom(); dir = next > at ? 1 : -1; at = next; show(); } };
  strip.addEventListener('scroll', sync, {passive:true});
  const step = dir => { resetZoom(); stepTo(dir); };
  const stepTo = dir => goTo(Math.max(0, Math.min(items.length - 1, at + dir)), 'smooth');
  // 목록이 바뀐 뒤(지우기·되돌리기) 다시 짠다. id가 주어지면 그 사진으로 간다.
  const reload = (id, keep = null) => {
    if (viewer?.box !== box) return;
    items = list().slice();
    if (!items.length) { closePhotoStrip(); return; }
    const found = keep ? items.findIndex(x => x.kind === keep.kind && x.id === keep.id) : id ? items.findIndex(x => x.kind === 'od' && x.id === id) : -1;
    at = found >= 0 ? found : Math.min(at, items.length - 1);
    resetZoom(); dropHires(); buildSlides(); goTo(at); show();
  };
  // 크게 보기 밖에서 이 사진이 이 목록에서 빠졌다(옮기기·앨범에서 빼기·구글 지우기 뒤): 이 화면의 사본에서만 빼고 다음 사진으로 넘어간다. 마지막 장이면 닫는다.
  const dropById = id => {
    if (viewer?.box !== box) return;
    const k = items.findIndex(x => x.id === id); if (k < 0) return;
    items = items.filter((_, i) => i !== k);
    if (!items.length) { closePhotoStrip(); return; }
    at = Math.min(k < at ? at - 1 : at, items.length - 1);
    resetZoom(); dropHires(); buildSlides(); goTo(at); show();
  };
  function deleteCurrent() {
    const item = items[at];
    const d = item ? deletable(item) : {ok:false, title:''};
    if (d.none) return; // 지우기가 없는 화면(보기만, 이슈 5071)
    if (!d.ok) { note(d.title, 3000); return; }
    if (choose && choose(item, delBtn, () => plainDelete(item))) return;
    plainDelete(item);
  }
  function plainDelete(item) {
    if (viewer?.box !== box || items[at] !== item) return; // 고르는 사이 다른 장으로 넘겼거나 닫았다
    // PHO2: deletable이 remain(같은 사진이 다른 곳에 남는다는 한 줄)을 주면 알림 끝에 붙인다 — 폰은 단추 설명이 안 보인다. 목록에서 빼기 전에 읽는다.
    const remain = deletable(item)?.remain || '';
    if (pending) commitPending(); // 앞서 지운 사진은 지금 보낸다(되돌리기는 마지막 한 장만)
    const token = take(item);
    if (!token) return;
    pending = {token, id:item.id, box, commit, restore, errorText, onError, timer:setTimeout(() => commitPending(), UNDO_MS)};
    reload(null);
    if (viewer) { clearTimeout(noteTimer); noteText(remain ? `휴지통으로 옮겼어요 · ${remain}` : '휴지통으로 옮겼어요'); viewer.undoShown(true); }
  }
  // OD-공유고침: [공유]는 화면에 이미 뜬 그림의 바이트를 바로 넘긴다(photo-share.js). 아직 안 떴을 때만 '사진 받는 중…'을 띄우고 뜨면 넘긴다.
  // 원드라이브 그림 주소는 로그인 없이 열리는 임시 주소라 링크로 넘기지 않는다.
  // PC공유메뉴: 넓은 화면은 누른 자리 작은 메뉴(share-menu.js), 좁은 화면은 지금처럼 바로 기기 공유 창.
  function shareCurrent(trigger, {menu = false} = {}) {
    const item = items[at], el = slidePhoto(at); if (!item || !el) return;
    const nameOf = blob => shareFileName(item, blob.type), alive = () => viewer?.box === box && items[at] === item;
    shareFrom(trigger, {video:!!item.video, count:1, note,
      getFiles:() => photoFilesFor(el, nameOf, {alive, note}),
      native:() => sharePhotoElement(el, nameOf, {alive, note}),
      // PHOTO-아래줄정돈(S49-34): 사진 화면(acts)의 [받기]는 아래 줄이 예전에 부르던 같은 동작(앱 받기·알림 위치)으로.
      download:acts && !item.video ? () => acts.run('down', item, trigger) : item.video && download ? () => download(item) : null,
      // S49-9 PHOTO-메뉴항목통일: 부르는 화면이 diary(item, trigger)를 주면 [일기에 넣기](그 사진 찍은 날 일기)도 보인다.
      diary:diary && !item.video ? () => diary(item, trigger) : undefined, plant:plant && !item.video ? () => plant(item, trigger) : undefined}, menu ? {wide:true} : {});
  }
  const star = item => { if (!item) return; if (viewer) viewer.starChanged = true; return toggleStar(item); };
  // 별 움직임: on = 지금 별표됨. 큰 별이 '톡' 커졌다가 [별표] 버튼 자리로 날아가 작아지며 사라진다 / 풀면 빈 별이 흐려진다.
  let fxTimer = null;
  function starMotion(on) {
    buzz();
    clearTimeout(fxTimer); fx.style.removeProperty('--fill');
    if (still()) { delete fx.dataset.anim; return; }
    fx.textContent = on ? '★' : '☆';
    const b = starBtn.getBoundingClientRect(), f = fx.getBoundingClientRect();
    fx.style.setProperty('--fly-x', `${Math.round(b.left + b.width / 2 - (f.left + f.width / 2))}px`);
    fx.style.setProperty('--fly-y', `${Math.round(b.top + b.height / 2 - (f.top + f.height / 2))}px`);
    fx.dataset.anim = on ? 'pop' : 'fade';
    if (on) fxTimer = setTimeout(() => { fx.dataset.anim = 'fly'; fxTimer = setTimeout(() => { delete fx.dataset.anim; starBtn.dataset.stripPopped = ''; setTimeout(() => delete starBtn.dataset.stripPopped, 260); }, 280); }, 220);
    else fxTimer = setTimeout(() => { delete fx.dataset.anim; }, 320);
  }
  // swipe: 위로 밀기일 때만 '별표했어요' 한 줄(버튼·S 키는 버튼 별이 바뀌는 것으로 충분, 예전 그대로).
  const toggleHere = ({swipe = false} = {}) => {
    const item = items[at]; if (!item) return;
    const was = isStarred(item); star(item);
    const on = isStarred(item);
    if (on !== was) { starMotion(on); if (swipe) note(was ? '별표를 풀었어요' : '별표했어요', 1500); }
  };
  // 한 손가락 세로 밀기(사진 위): 사진이 손가락을 따라 움직인다. 위 = 별표, 아래 = 닫기. 가로 넘기기·확대(두 손가락)는 브라우저가 맡는다.
  let touch = null;
  const slideNow = () => strip.children[at] || null;
  const follow = dy => {
    const s = slideNow();
    if (!still() && s) { s.style.transition = 'none'; s.style.transform = dy ? `translateY(${Math.round(dragOffset(dy))}px)` : ''; }
    const fill = dy < 0 ? starFill(dy) : 0;
    if (!still() && fill > 0) { fx.textContent = isStarred(items[at]) ? '☆' : '★'; fx.dataset.anim = 'drag'; fx.style.setProperty('--fill', fill.toFixed(3)); }
    else if (fx.dataset.anim === 'drag') { delete fx.dataset.anim; fx.style.removeProperty('--fill'); }
    box.dataset.stripDrag = dy < 0 ? (fill >= 1 ? 'star-ready' : 'up') : dy > 0 ? 'down' : '';
  };
  const settle = () => {
    const s = slideNow(); delete box.dataset.stripDrag;
    if (fx.dataset.anim === 'drag') { delete fx.dataset.anim; fx.style.removeProperty('--fill'); }
    if (!s || !s.style.transform) return;
    s.style.transition = 'transform .18s ease-out'; s.style.transform = '';
    setTimeout(() => { s.style.transition = ''; }, 200);
  };
  const closeDown = () => {
    const s = slideNow(); delete box.dataset.stripDrag;
    if (still() || !s) { closePhotoStrip(); return; }
    s.style.transition = 'transform .16s ease-in, opacity .16s ease-in'; s.style.transform = `translateY(${Math.round(strip.clientHeight || 400)}px)`; s.style.opacity = '0';
    setTimeout(() => { if (viewer?.box === box) closePhotoStrip(); }, 160);
  };
  const finish = kind => {
    if (kind === 'close') { closeDown(); return; }
    settle();
    if (kind === 'star') toggleHere({swipe:true});
  };
  strip.addEventListener('touchstart', event => {
    touch = event.touches.length === 1 ? {x:event.touches[0].clientX, y:event.touches[0].clientY, t:Date.now(), fingers:1, axis:null} : null;
    if (!touch) settle();
  }, {passive:true});
  strip.addEventListener('touchmove', event => {
    if (!touch) return;
    if (event.touches.length > 1) { touch.fingers = event.touches.length; touch.axis = 'none'; settle(); return; }
    const p = event.touches[0], dx = p.clientX - touch.x, dy = p.clientY - touch.y;
    if (touch.axis === null) touch.axis = dragAxis({dx, dy, fingers:touch.fingers, zoomed:zoomedNow()});
    if (touch.axis === 'y') follow(dy);
  }, {passive:true});
  strip.addEventListener('touchend', event => {
    const start = touch; touch = null;
    const end = event.changedTouches[0];
    if (!start || !end) { settle(); return; }
    const dx = end.clientX - start.x, dy = end.clientY - start.y;
    if (start.axis === 'y') { finish(dragEnd(dy)); return; }
    // 움직임이 잡히기 전에 끝난 빠른 손짓은 예전 판정(swipeKind)으로 본다.
    if (start.axis === null) {
      const kind = swipeKind({dx, dy, dt:Date.now() - start.t, fingers:start.fingers, zoomed:zoomedNow()});
      if (kind) finish(kind === 'up' ? 'star' : 'close');
    }
  }, {passive:true});
  strip.addEventListener('touchcancel', () => { touch = null; settle(); }, {passive:true});
  // PHOTO-꾹누르기메뉴(S49-18): 사진을 꾹 누르면(PC는 우클릭) 기본 이미지 메뉴 대신 Web2 작은 메뉴 하나([사진 복사][공유][다운로드][일기에 넣기]; SHARE-노트로로 [업데이트로 보내기]는 없앰).
  // 세로 밀기·넘기기·두 손가락 확대는 손가락이 움직이면 꾹 누르기를 취소하므로 겹치지 않는다. 동영상은 메뉴 없음(바이트가 이 화면에 없음).
  attachPhotoLongPress(box, {
    photoAt:target => !!items[at] && !items[at].video && !!target?.closest?.('.diary-slide .diary-photo') && !onControl(target) && !pz.pinching(),
    open:(x, y) => { if (viewer?.box === box && items[at] && !items[at].video) shareCurrent(pointAnchor(box, x, y), {menu:true}); }});
  // ---- PHOTO-전체화면확대: 사진 안 확대·축소 ----
  // 손동작은 공용 photo-zoom-gesture.js(글 읽기 크게 보기와 같은 것). 변형은 보는 장의 .diary-photo(그림 칸)에 건다(세로 밀기는 바깥 .diary-slide라 서로 겹치지 않음).
  const pz = attachPhotoZoom(strip, {photo:() => slidePhoto(at), can:() => !!items[at] && !items[at].video,
    onZoom:on => { if (on) { box.dataset.stripZoom = ''; loadHires(); } else delete box.dataset.stripZoom; }});
  const zoomedNow = () => zoomed() || pz.zoomed();
  const resetZoom = () => pz.reset();
  // 원본 해상도: 확대한 장마다 한 번 받아 칸 위에 겹친다. 메모리를 아끼려고 최근 HIRES_KEEP장만 둔다.
  const HIRES_KEEP = 2, held = [];
  const forget = h => { h.img.remove(); if (h.revoke) URL.revokeObjectURL(h.url); if (h.slide?.isConnected) delete h.slide.dataset.stripHires; };
  function dropHires() { while (held.length) forget(held.shift()); }
  function loadHires() {
    const i = at, item = items[i], slide = strip.children[i];
    if (typeof hires !== 'function' || !item || item.video || !slide || slide.dataset.stripHires) return;
    slide.dataset.stripHires = 'loading';
    Promise.resolve().then(() => hires(item)).then(r => {
      const url = typeof r === 'string' ? r : r?.url, revoke = !!r?.revoke;
      if (!url) throw new Error('hires');
      const img = new Image();
      img.className = 'diary-viewer-hires'; img.alt = ''; img.setAttribute('aria-hidden', 'true'); img.decoding = 'async'; img.referrerPolicy = 'no-referrer'; img.draggable = false;
      const done = ok => {
        img.onload = img.onerror = null;
        const el = slide.querySelector('.diary-photo');
        if (!ok || viewer?.box !== box || !slide.isConnected || !el) { if (revoke) URL.revokeObjectURL(url); if (slide.isConnected) slide.dataset.stripHires = 'failed'; return; }
        el.append(img); slide.dataset.stripHires = 'shown';
        held.push({img, url, revoke, slide});
        while (held.length > HIRES_KEEP) forget(held.shift());
        if (i === at) pz.reclamp();
      };
      img.onload = () => done(true); img.onerror = () => done(false);
      img.src = url;
    }).catch(() => { if (slide.isConnected) slide.dataset.stripHires = 'failed'; });
  }
  const onControl = target => !!target?.closest?.('button,a,video,[data-img-retry]');
  box.addEventListener('keydown', event => {
    const wi = event.target.closest?.('[data-strip-word-input]');
    if (wi || (wedit && event.key === 'Escape')) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); cancelWordEdit(); }
      else if (wi && event.key === 'Enter') {
        event.preventDefault();
        // 한글 자판은 글자를 짓는 중 Enter가 isComposing으로 온다 — 짓기가 끝난 뒤(compositionend) 한 번 처리.
        if (event.isComposing || event.keyCode === 229) wi.dataset.stripWait = '1'; else commitWordInput();
      }
      return;
    }
    if (event.key === 'Escape') { event.preventDefault(); closePhotoStrip(); }
    else if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); step(event.key === 'ArrowRight' ? 1 : -1); }
    else if ((event.key === 's' || event.key === 'S') && !event.target.closest('input,textarea')) { event.preventDefault(); sync(); toggleHere(); }
  });
  box.addEventListener('click', event => {
    sync(); // 넘기는 중 누른 단추도 지금 보이는 사진에 걸리게(at = 화면 사진)
    if (wordClick(event)) return;
    if (event.target.closest('[data-diary-viewer-close]')) closePhotoStrip();
    else if (event.target.closest('[data-diary-star]')) toggleHere();
    else if (event.target.closest('[data-diary-share]')) shareCurrent(event.target.closest('[data-diary-share]'), {menu:!!acts});
    else if (event.target.closest('[data-strip-edit]')) { if (items[at] && editable?.(items[at])) edit?.(items[at], editBtn); }
    else if (event.target.closest('[data-diary-undo]')) undoPending();
    else if (event.target.closest('[data-od-delete]')) deleteCurrent();
    else if (event.target.closest('[data-strip-play]')) playAt(Number(event.target.closest('[data-strip-play]').dataset.stripPlay));
    else if (event.target.closest('[data-strip-original]')) download?.(items[at]);
    else if (event.target.closest('[data-strip-loc-more]')) { const item = items[at]; if (item) { locFull.add(item.id); paintInfo(); infoEl.querySelector('[data-strip-loc-open]')?.focus(); } }
    else if (event.target.closest('[data-strip-word]')) {
      const word = event.target.closest('[data-strip-word]').dataset.stripWord;
      if (findWord && word) { closePhotoStrip({restore:false}); findWord(word); }
    }
    else if (event.target.closest('[data-strip-loc-open]')) {
      const loc = items[at] ? locs.get(items[at].id) : null;
      if (loc && typeof loc.open === 'function') { closePhotoStrip({restore:false}); loc.open(); }
    }
    else if (event.target.closest('[data-strip-act]')) {
      const b = event.target.closest('[data-strip-act]'), item = items[at];
      if (item && b.getAttribute('aria-disabled') === 'true') note('지금 이 사진에는 쓸 수 있는 항목이 없어요', 3000);
      else if (item && !b.disabled) openBarMenu(b, menuRows(b.dataset.stripAct, item), id => runMenuItem(id, b), why => note(why, 3000));
    }
    else if (event.target.closest('[data-diary-info]')) toggleInfo();
  });
  buildSlides(); host.append(box);
  viewer = {box, trigger, refresh, reload, reloadKeep:() => reload(null, items[at] || null), dropById, paintBar, wordsChanged, plantsChanged, current:() => items[at] || null, note, onClose, dispose:() => { resetZoom(); dropHires(); }, starChanged:false, undoShown:on => { undoBtn.hidden = !on; if (!on && !pending) noteText(''); },
    layer:window.KPTURouter?.layer?.open(layerName, {close:() => { closePhotoStrip({fromBack:true}); return true; }}) || null};
  document.documentElement.classList.add('diary-viewer-open');
  goTo(index); show();
  box.querySelector('[data-diary-viewer-close]').focus();
  showHint();
  return viewer;
  // 처음 몇 번만: 손가락 동그라미 시늉 2번(움직임 줄이기면 없음) + 한 줄 안내. 연 횟수를 하나 올려 서버에 둔다(적용 전 DB는 거절 → 이번만 기억 안 됨).
  function showHint() {
    const seen = viewPrefs.get('photo_hint');
    if (!hintDue(seen)) return;
    hintEl.hidden = false;
    if (!still()) { finger.hidden = false; finger.addEventListener('animationend', () => { finger.hidden = true; }, {once:true}); }
    viewPrefs.set('photo_hint', hintNext(seen), {rejectable:true});
    box.dataset.stripHint = String(hintSeen(seen) + 1);
  }
}
export function closePhotoStrip({fromBack = false, restore = true} = {}) {
  if (!viewer) return;
  const {box, trigger, layer, starChanged, onClose, dispose} = viewer; viewer = null;
  dispose?.();
  box.querySelectorAll('video').forEach(v => { v.pause?.(); v.removeAttribute('src'); });
  box.remove(); document.documentElement.classList.remove('diary-viewer-open');
  if (!fromBack) layer?.close();
  // 되돌리기 시간이 남았어도 닫으면 지금 휴지통으로 보낸다(되돌리기 버튼이 사라지므로).
  if (pending) commitPending();
  onClose?.({starChanged, restore});
  if (restore && trigger?.isConnected) trigger.focus();
}
