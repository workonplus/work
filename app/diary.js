import {createSeen} from './seen-cache.mjs';
import {cameraButtonHtml} from './input-line.mjs'; // CAMPOS: 일기 쓰기 위 사진 단추도 공용 카메라 아이콘 단추
import {fullApp} from './my-features.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {waitInlineHtml, emptyHtml} from './wait-state.js';
// JOURNAL-일기 1차: the [일기] side of the schedule tab (?view=diary). This module is the only renderer of #diaryRoot:
// month photo calendar → the chosen day below it (photos large, swipe sideways, and the text) → write/edit panel.
// Rows, photos and photo views go through diary-data.js (owner RLS + basket-files); deleting uses the basket's
// note-delete path (attachments to the Drive trash). Back closes the top open thing first (router layers).
import './enter-save.js'; // UI-엔터저장: shared Enter-to-save rule for the data-enter-save roots below
import {seoulParts, seoulDate, addSeoulDays, seoulDateKey, formatSeoulTime} from './meeting-time.js';
import {readDiaryMonth, readDiaryDay, readDiaryById, returnDiaryDay, createDiary, saveDiaryText, removeDiaryPhoto, removeDiaryPhotos, moveDiaryDay, pruneDiaryPhotos, dropEmptyDiary, uploadDiaryPhoto, shrinkPhoto, diaryUploadText, photoElement,
  diaryPhotos, diaryCover, diaryText, takeRequestedDay, takeRequestedWrite, todayKey, ownerScope, validateDiaryText, DIARY_MAX_PHOTOS, DIARY_COMMENT_MAX,
  photoComments, cleanComments, saveDiaryComments, saveDiaryOrigins, diaryPhotoUrl, bodyPhotoIds, HOLD_TEXT} from './diary-data.js';
import {SIZE_BUTTONS, WIDE_QUERY, currentCols, isWide, paintGrid, paintButtons, changeCols, attachPinch} from './photo-grid-size.js';
import {putBack, stripFailText} from './photo-viewer-model.mjs';
import {pairUp, twinCopies, localFirst} from './photo-sources-model.mjs';
import {splitPictures} from './picture-file.mjs';
// UI-올리기진행표시: 고른 사진 칸 위 막대 + %, 위쪽 합계 줄, 실패 [다시](공용 부품 하나).
import {mountUploadRows, paintUploadOverlay, watchUploads, setUploadRetry, trackUpload, uploadJobs, announceDock} from './upload-progress.js';
// OD-크게보기: 크게 보기는 공용 부품(사진 메뉴와 같은 것).
import {openPhotoStrip, closePhotoStrip, photoStripOpen, photoStripNote, photoStripRefresh} from './photo-strip.js';
import {deleteNoteOriginal, offerUndoNotice} from './basket-record-delete.js';
import {notify as notifySmall, askConfirm} from './small-notice.js';
import {odStatusCached, odTakeWarmMonth, odDelete, odPhotos, odPhotoElement, coverElement, odPrefetchMonth, clearOdPhotoCache, forgetOdPhoto, odKeepReconcile, odStartPrefetch, odStopPrefetch, odKeepCount, odKeepClear, odKeepForOwner,
  odErrorText, odMediaUrl, odSync, odSyncDelay, odFolderTree, readStars, saveStars, moveUploadStars, starKey, dayItems, takenLabel, takeOdReturn} from './diary-onedrive.js';
// ED③ 일기: the day's text is the new editor (ed-editor.js) inside this panel; the read view draws its saved form (ed-render). The photos,
// their comments, the calendar and the swipe stay as they were. Letters (raw_text) are still saved with it for every other reader.
import {renderDoc} from './ed-render.mjs';
import {autoLink} from './video-embed.mjs';
import {createWaitLine} from './note-wait-photos.js';
import {fillWaitPhotos} from './ed-wait-model.mjs';
import {toPlain} from './ed-text.mjs';
import {mountLineWidth} from './line-width.js';
import {diaryHasDoc, diaryStartDoc, joinDiaryDocs, diaryDocToStore, diaryDocError, docPhotoIds} from './diary-doc.mjs';
import {fillPhotos} from './note-body-photos.js';
import {plainToDocKeep} from './ed-markdown.mjs';
// JOURNAL-일기목록: [달력 / 목록] 바꾸기. 목록 칸은 diary-list.js가 그리고, 고른 보기는 서버(view_prefs.diary_view)에 기억한다(기기 저장 없음).
import {createDiaryList} from './diary-list.js';
import {inDiaryPhoto} from './diary-list-model.mjs';
import {viewPrefs} from './view-prefs.js';
import {iconHtml} from './tree-icons.js';
import {picksInApp} from './photo-pick-open.js'; // 사진 단추: 앱 안 사진 고르기 창(photo-pick.js)을 열지 기본 창을 열지
import {photoContextLine} from './diary-context-model.mjs';
// OD-연결아이콘: 원드라이브 연결 표시는 [오늘] 오른쪽 아이콘 하나 + 드롭다운(공용 부품, 사진 메뉴도 같은 부품).
import {odLinkButtonHtml, paintOdLink, createOdLinkMenu} from './od-link.js';
import {createOdSettings} from './od-settings.js';
// S46-20 사진 정리 ⑥(사용자 11/01 01:04): 그날 폰 사진도 같은 격자에 '보여 주기만'(앱 다리로 폰 안에서만 읽음, 서버 저장 없음).
import {phonePhotos} from './phone-photos.js';
import {readDeviceSources} from './photo-sources-device.js';
import {phoneHideList} from './phone-folders-sync.js';
import {dayEndMs, phoneDayItems} from './time-photos-model.mjs';
import {phoneLocationParts} from './photo-location-model.mjs';
// S70-57 UI-검색창하나로(사용자 11/26 "메뉴별 검색창은 그 메뉴에서 찾기로 통일 / 검색창은 하나로만"): 목록 보기의 찾기는 맨 위 칸 '일기에서 찾기'.
import {registerScreenFind, refreshScreenFind} from './screen-find.js';
import {watchDraft} from './input-draft.js'; // INPUT-쓰던글임시저장(요청 5020번)
import {textMark, oneLine} from './input-draft-model.mjs';
// DAY-타임라인(요청 4520번): 그날 상세의 [글｜그날 줄] 탭 중 '그날 줄' 칸(diary-day-lines.js — 읽기·그리기·원래 화면 열기).
import {createDayLines} from './diary-day-lines.js';
import {createDiaryCover} from './diary-cover.js'; // DIARY-대표사진: 그날 사진 꾹 누르기 → 이 날 대표 사진으로
import {createDiaryTags} from './diary-tags.js'; // 해시태그(규칙 diary-tags.mjs)
import {featuresNow, myFeaturesOrNull} from './my-features.js';
import {onNewDay} from './new-day.js';

(() => {
if (window.KPTUDiary) return;
const root = document.querySelector('#diaryRoot');
if (!root) return;
const rt = window.KPTURuntime;
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const longDay = day => formatSeoulTime(day, {month:'long', day:'numeric', weekday:'long'});
const shortDay = day => formatSeoulTime(day, {month:'long', day:'numeric'});

root.innerHTML = `<div class="diary-head"><div class="diary-source diary-views ds-seg" role="group" aria-label="일기 보기"><button type="button" class="ds-seg-btn" data-diary-view="calendar" aria-pressed="true">달력</button><button type="button" class="ds-seg-btn" data-diary-view="list" aria-pressed="false">목록</button></div><div class="diary-month-od"><div class="diary-month"><button type="button" class="mini" data-diary-prev aria-label="이전 달">‹</button><b data-diary-title aria-live="polite"></b><button type="button" class="mini" data-diary-next aria-label="다음 달">›</button><button type="button" class="mini" data-diary-today>오늘</button></div>${odLinkButtonHtml()}</div><div class="diary-lv-tools" data-diary-lv-tools hidden><div class="diary-source ds-seg" role="group" aria-label="일기 선택"><button type="button" class="ds-seg-btn" data-diary-lv-filter="all" aria-pressed="true">전체</button><button type="button" class="ds-seg-btn" data-diary-lv-filter="star" aria-pressed="false" aria-label="별표한 일기만">★</button></div></div><button type="button" id="newDiaryBtn" class="secondary ds-new" data-diary-new data-ctx-screen-item="일기 쓰기" aria-label="일기 쓰기">+ 일기</button></div>
<div class="diary-tag-bar" data-diary-tag-bar hidden></div><p class="diary-status" data-diary-status role="status"></p><button type="button" class="secondary" data-diary-retry hidden>다시 시도</button>
<section class="diary-od" data-diary-od hidden aria-label="원드라이브 사진"></section><div class="diary-cal" data-diary-cal><div class="diary-week-head" aria-hidden="true">${['일','월','화','수','목','금','토'].map((d, i) => `<span${i === 0 ? ' class="sunday"' : i === 6 ? ' class="saturday"' : ''}>${d}</span>`).join('')}</div><div class="diary-days" data-diary-days></div></div>
<section class="diary-list" data-diary-list hidden aria-label="이 달 일기 목록"></section>
<section class="diary-all" data-diary-all hidden aria-label="일기 목록"></section>
<section class="diary-detail" data-diary-detail hidden aria-labelledby="diaryDetailTitle"></section>
<section class="diary-editor" data-diary-editor data-enter-save hidden aria-labelledby="diaryEditorTitle"></section>`;
const $ = selector => root.querySelector(selector);
const cal = $('[data-diary-cal]'), days = $('[data-diary-days]'), detail = $('[data-diary-detail]'), list = $('[data-diary-list]'), editor = $('[data-diary-editor]'), status = $('[data-diary-status]');

let cursor = seoulParts(new Date()), rows = new Map(), loadedMonth = '', epoch = 0, owner = ownerScope(rt);
let selected = null, source = 'all', dayLayer = null, layerDay = null, headMenuDay = null; // headMenuDay: 열린 그날 ⋯ 메뉴의 날(keepHeadMenu)
// JOURNAL-일기원드라이브 2단계: 연결 상태·이 달의 원드라이브 사진·이 달의 별표. 모두 메모리에만 둔다(저장은 서버).
const OD_NONE = {configured:false, connected:false, folder:null, canDelete:false};
let od = {...OD_NONE}, odStatusFlight = null, odMonth = null, odRead = false, odMessage = '';
// 원드라이브 설정 창: 사진 메뉴와 같은 공용 부품(od-settings.js, 사용자 결정 4). 연결 상태·안내 한 줄·다시 읽기는 일기 것을 쓴다.
const odSettings = createOdSettings({rt, layerName:'diary-od', hint:'하위 폴더도 함께 읽어요.',
  od:() => od, refresh:force => ensureOdStatus(force), paint:() => renderOdPanel(), message:text => { odMessage = text; }, fault:() => { odFault = true; },
  reload:() => loadMonth({force:true}), reset:({disconnected}) => { stopOdSync(); odSyncState.done = false; if (disconnected) odFault = false; }});
// 설정 창(위 폴더 아래 스위치 목록)과 사진 목록 받기. 모두 메모리에만 둔다(진행 상태는 서버 색인에 있다).

// OD-연결아이콘: odFault = 이번 접속에서 원드라이브 요청이 실패함(아이콘 빨간 점). odShowChosen = 이번 접속에서 고른 '일기에서 사진 보이기'
// (서버 view_prefs.diary_onedrive가 먼저 기억, DB 적용 전에는 서버가 거절(400)해 이번 접속 동안만 메모리로 유지). 기본은 보이기.
let odFault = false, odShowChosen = null;
const odShowOn = () => odShowChosen ?? (viewPrefs.get('diary_onedrive') !== false);
const odShown = () => (odShowOn() ? odMonth : null);
const odSyncState = {run:0, active:false, count:null, more:false, done:false, timer:0, wake:null};
let starSet = new Set(), starsState = 'loading', shown = [];
const starBusy = new Set();
const isStarred = item => starSet.has(starKey(item.source, item.key));
let edit = null, editLayer = null;
const monthKey = () => `${cursor.year}-${cursor.month}`;
// 날짜 글자가 아닌 값(모양이 틀린 행)은 어느 달에도 맞지 않게 한다(목록·달력이 오류로 멈추지 않게).
const monthOf = day => { const [y, m] = String(day ?? '').split('-').map(Number); return `${y}-${m - 1}`; };
// HAB-보기 A①(요청 4184, 고른 안 docs/design/approved/repeat-carry.md): 고른 날의 글 위에 그날 습관 한 줄('습관 · 걷기 3,200보 · 약 ✕').
// 읽어서 그리기만 한다(일기 글에 쓰지 않음 — 원본은 습관 기록 하나). 습관은 운영자 기능 'life'가 있는 작업공간만이라 그때만 읽는다.
// 달을 읽을 때 그 달 습관 기록도 함께 읽어 두고(화면 메모리), 날짜를 누르면 글과 함께 한 번에 그린다. 보일 것이 없으면 줄도 자리도 없다.
// 습관 답이 아직이면 사진 칸 아래(줄·글·단추)를 잠깐 비워 두었다가 함께 보인다(글이 먼저 보였다가 줄에 밀려 내려가지 않게). HABIT_WAIT_MS를 넘기면 줄 없이 글을 보이고, 뒤늦은 답은 다음에 그릴 때 쓴다.
const HABIT_WAIT_MS = 4000;
let habitMonth = {key:'', data:null, wait:false};
function loadHabits() {
  const key = `${owner}|${monthKey()}`, had = habitMonth.key === key ? habitMonth.data : null, read = habitMonth = {key, data:had, wait:!had};
  const from = seoulDateKey(seoulDate(cursor.year, cursor.month)), to = seoulDateKey(seoulDate(cursor.year, cursor.month + 1, 0));
  const got = Promise.all([import('./my-features.js'), import('./repeat-data.js'), import('./repeat-day-model.mjs')]).then(async ([f, d, m]) => {
    if (!(await f.hasFeature(rt, 'life'))) return;
    const [rep, entries] = await Promise.all([d.readRepeat({from, to}, rt), d.readEntries({from, to, kinds:['sets', 'distance', 'meal', 'drink', 'steps'], look:true}, rt)]);
    if (rep.ok) read.data = {m, tracks: rep.tracks, checks: rep.checks, entries};
  }).catch(() => {}); // 못 읽으면 줄 없이 둔다(일기는 그대로)
  void Promise.race([got, new Promise(done => setTimeout(done, HABIT_WAIT_MS))]).then(() => {
    if (habitMonth !== read) return;
    read.wait = false;
    if (!selected || monthOf(selected) !== monthKey()) return;
    const slot = detail.querySelector('[data-diary-habit]');
    if (slot) { const text = habitLine(selected); if (slot.textContent !== text) slot.textContent = text; slot.hidden = !text; }
    for (const el of detail.querySelectorAll('[data-diary-habit-wait]')) { el.hidden = false; el.removeAttribute('data-diary-habit-wait'); }
  });
}
const habitWaiting = day => habitMonth.wait && habitMonth.key === `${owner}|${monthOf(day)}`;
function habitLine(day) {
  const h = habitMonth.data;
  if (!h || habitMonth.key !== `${owner}|${monthOf(day)}`) return '';
  return h.m.steadyLine(h.m.steadyItems(h.tracks, h.checks, h.entries, day, todayKey()));
}
// MIND-한장(docs/design/approved/mind-onepage.md): 그날 적은 마음을 글 아래에 짧은 줄로 보인다('이날 마음'). 원본은 휴식 하나 — 그날 것만 읽어 그리고 일기 글에는 쓰지 않는다.
// 전체 기능 작업공간([그날 줄] 탭과 같은 조건)에서만 읽는 모듈(mind-day.js)을 받는다. 적은 것이 없으면 제목도 자리도 없다. 잠금 판정은 mind-day.js.
// 아직 받지 못한 날은 아래 단추 줄을 잠깐 비워 두었다가 함께 보인다(단추가 밀려 내려가지 않게). MIND_WAIT_MS를 넘기면 줄 없이 보이고, 뒤늦은 답은 다음에 그릴 때 쓴다.
const MIND_WAIT_MS = 4000;
let mindDay = null, mindTurn = 0, mindShown = []; // 읽는 모듈(처음 쓸 때 받음), 지금 보이는 줄
const mindMod = () => import('./mind-day.js').then(m => (mindDay = m));
const mindSlotHtml = () => (linesAllowed() ? '<div class="diary-mind" data-diary-mind></div>' : '');
function drawMind(slot, lines) {
  const html = !lines.length ? '' : `<h4 class="diary-mind-head">이날 마음</h4><ul class="diary-mind-list drl-list">${lines.map((l, i) => { const body = `${l.at ? formatSeoulTime(l.at, {hour:'2-digit', minute:'2-digit', hourCycle:'h23'}) + ' · ' : ''}${l.title}`; return `<li><button type="button" class="row-act ddl-line diary-mind-line" data-diary-mind-open="${i}" aria-label="${esc(`${l.label} ${body}`)} 열기"><span class="drl-kind ddl-kind">${esc(l.label)}</span><span class="drl-text ddl-title">${esc(body)}</span></button></li>`; }).join('')}</ul>`;
  mindShown = lines;
  if (slot.innerHTML !== html) slot.innerHTML = html;
}
function paintMind(slot, day) {
  if (!slot) return;
  const held = mindDay?.heldLines(day, rt) ?? null, here = () => slot.isConnected && selected === day;
  if (held) drawMind(slot, held); else slot.setAttribute('data-diary-mind-wait', '');
  const late = held ? 0 : setTimeout(() => slot.removeAttribute('data-diary-mind-wait'), MIND_WAIT_MS), turn = ++mindTurn;
  void mindMod().then(m => m.readLines(day, rt)).then(got => got.lines, () => []).then(lines => {
    clearTimeout(late);
    if (turn !== mindTurn || !here() || (!held && !slot.hasAttribute('data-diary-mind-wait'))) return;
    drawMind(slot, lines); slot.removeAttribute('data-diary-mind-wait');
  });
}
// 휴식에서 저장하고 바로 돌아오면 저장 답이 늦게 온다: 받아 둔 옛 줄을 이미 그렸으니, 저장이 끝났다는 알림에 보이는 날만 다시 읽어 맞춘다(그린 줄은 그대로 두고 바뀐 것만).
window.addEventListener('kptu:mind-rows', () => {
  const slot = detail.querySelector('[data-diary-mind]'), day = selected;
  if (!slot || !detail.getClientRects().length) return; // 다른 화면에 있으면 돌아올 때 새로 읽는다
  const turn = ++mindTurn;
  void mindMod().then(m => m.readLines(day, rt)).then(got => { if (turn !== mindTurn || got.failed || !slot.isConnected || selected !== day) return; drawMind(slot, got.lines); slot.removeAttribute('data-diary-mind-wait'); }, () => {});
  dayLines.refreshMind();
});
// 잠기면 그려 둔 줄을 걷는다(풀고 돌아오면 그날 상세를 다시 그리며 읽는다).
window.addEventListener('kptu:feature-lock-changed', () => { if (!mindDay?.mindShut()) return; const slot = detail.querySelector('[data-diary-mind]'); if (slot) drawMind(slot, []); dayLines.shutMind(); });
const habitSlotHtml = day => { const text = habitLine(day); return `<p class="diary-habit" data-diary-habit${text ? '' : ' hidden'}>${esc(text)}</p>`; };
const current = run => run === epoch && owner === ownerScope(rt);
// JOURNAL-일기목록: 지금 보기('calendar' | 'list'). 이번 접속에서 고른 값(chosenView)이 먼저, 없으면 서버 기억, 없으면 달력.
// DB 적용 전에는 서버가 diary_view를 거절(400)해 기억만 건너뛰고, 이번 접속 동안은 고른 보기를 메모리로 유지한다.
let chosenView = null, lastListDay = null, listDirty = false;
const savedView = () => { const v = viewPrefs.get('diary_view'); return v === 'list' ? 'list' : 'calendar'; };
const viewMode = () => chosenView || savedView();
const allHost = $('[data-diary-all]');
const listView = createDiaryList({host:allHost, rt, odReady:() => ensureOdStatus().then(() => !!(od.connected && od.folder && odShowOn())),
  onOpen:day => openFromList(day), onRetryTag:() => { void tags.refresh(); },
  onMarked:saved => { const row = rows.get(saved.journal_day); if (row && row.id === saved.id) rows.set(saved.journal_day, {...row, metadata:saved.metadata, updated_at:saved.updated_at}); }});
// 맨 위 칸 = 목록 보기의 일기 글 찾기(diary-list.js setQuery → buildDiaryList query, 옛 [data-diary-lv-q] 칸과 같은 걸러 내기).
// 일기 화면이면 달력 보기에서도 쓰인다(S70-57 '모든 메뉴에 찾기 하나'): 달력에서 치면 이번 접속만 [목록] 보기로 바꿔 결과를 보인다
// (서버 보기 기억은 바꾸지 않음). 그날 창·쓰는 중에는 목록이 없어 쓰이지 않는다. 찾기 글자는 메모리만.
registerScreenFind('diary', {label:'일기에서 찾기',
  active:() => window.KPTURouter?.current === 'diary' && !selected && !edit,
  value:() => tags.text,
  marks:'#diaryRoot [data-diary-lv-body] .diary-lv-row',
  apply:(raw, {again} = {}) => { tags.find(raw, {again}); if (tags.text.trim() && viewMode() !== 'list') { chosenView = 'list'; renderList(); } }});

// DAY-합치기(요청 4273): '오늘 한 일'의 원본이 일기 자체가 되어, 달력·목록·그날 창에 따로 붙이던 '오늘 한 일' 읽기 칸은 없앴다.
// 해시태그(2026-12-25 사용자 결정): 글에 쓴 '#낱말'이 태그다. 찾기 글자·거르기·뒤로가기 겹의 주인은 diary-tags.js, 규칙은 diary-tags.mjs. 새 기능이라 운영자 작업공간만(linesAllowed).
const tags = createDiaryTags({rt, root, list:listView, allowed:() => linesAllowed(), fail:text => notifySmall(text, {error:true}),
  day:() => (edit ? null : selected), paint:() => renderMonth(), closeDay:opt => closeDetail(opt), place:() => writePlace(),
  hold:() => { const held = {day:selected, dayLayer, layerDay, cursor, lastListDay}; dayLayer = null; return held; },
  back:held => { const moved = monthOf(held.day) !== monthKey(); ({dayLayer, layerDay, cursor, lastListDay} = held); selected = held.day; return moved; },
  open:(day, moved) => { selectDay(day, {scroll:'keep'}); return moved ? loadMonth() : null; }});
const markDirty = () => { listDirty = true; tags.stale(); };
// 모아 보는 태그가 든 날인가(거르지 않으면 모든 날). 읽어 둔 달에 기록이 없는 날은 막 지운 날이다.
const tagHas = day => !tags.on?.days || (tags.on.days.has(day) && !(loadedMonth === monthOf(day) && !rows.get(day)));

let monthSign = '';
function renderMonth() {
  $('[data-diary-title]').textContent = `${cursor.year}년 ${cursor.month + 1}월`;
  const first = seoulDate(cursor.year, cursor.month), lead = seoulParts(first).weekday;
  const total = seoulParts(seoulDate(cursor.year, cursor.month + 1, 0)).day, today = todayKey();
  const info = [];
  for (let n = 1; n <= total; n++) {
    const day = seoulDateKey(addSeoulDays(first, n - 1)), on = tagHas(day), row = on ? rows.get(day) : null, photos = diaryPhotos(row), odDay = odShown()?.days[day] || [], cover = on ? diaryCover(dayCover.withPick(day, row), odDay, {wait:!odRead && odShowOn()}) : null;
    info.push({n, day, on:!!tags.on?.days && on, row, photos, text: !!diaryText(row), od: on ? odDay.length : 0, cover, photo: cover?.key || ''});
  }
  // 달력은 일기·원드라이브·'오늘 한 일'이 따로따로 도착할 때마다 다시 그리라는 부름을 받는다. 그릴 내용이 지금 칸과 같으면 칸을 갈지 않는다 —
  // 누르려던 칸·그 칸의 사진이 같은 모양 새 칸으로 바뀌어 떨어져 나가지 않게(S51-19). 고른 날 표시는 selectDay·closeDetail이 칸에서 바로 맞춘다.
  const sign = JSON.stringify([lead, today, selected, tags.on?.days ? tags.on.key : '', info.map(i => [i.day, i.on, !!i.row, i.photo, i.photos.length, i.text, i.od])]);
  if (sign !== monthSign || days.childElementCount !== lead + total) {
    monthSign = sign;
    // 칸을 다시 만들 때도 칸의 사진은 같은 일기·같은 파일이면 앞서 만든 사진 칸을 옮겨 쓴다 — 새 사진 칸을 만들면 떨어져 나간 옛 칸도
    // 계속 사진을 읽고 다시 읽어 요청이 늘어난다.
    const shownPhotos = new Map([...days.querySelectorAll('.diary-cell > .diary-photo[data-diary-cell-photo]')].map(el => [el.dataset.diaryCellPhoto, el]));
    const cells = [];
    for (let i = 0; i < lead; i++) cells.push(Object.assign(document.createElement('span'), {className:'diary-cell diary-blank'}));
    for (const {n, day, on, photos, text, od, cover, photo} of info) {
      const cell = document.createElement('button');
      cell.type = 'button'; cell.className = 'diary-cell'; cell.dataset.diaryDay = day;
      if (day === today) { cell.setAttribute('aria-current', 'date'); cell.classList.add('ds-today'); }
      cell.setAttribute('aria-pressed', String(selected === day)); cell.classList.toggle('ds-day-sel', selected === day);
      cell.setAttribute('aria-label', `${shortDay(day)}${photos.length ? `, 사진 ${photos.length}장` : text ? ', 글' : ''}${od ? `, 원드라이브 사진 ${od}장` : ''}${on ? `, ${tags.on.label}` : ''}`);
      if (tags.on?.days) cell.classList.add(on ? 'is-tag' : 'is-off');
      if (photo) {
        cell.classList.add('has-photo');
        let box = shownPhotos.get(photo);
        if (box) shownPhotos.delete(photo);
        else { box = coverElement(cover, day); box.dataset.diaryCellPhoto = photo; }
        cell.append(box);
      }
      const num = document.createElement('span'); num.className = day === today ? 'diary-num ds-day-num ds-today-num' : 'diary-num ds-day-num'; num.textContent = String(n); cell.append(num);
      if (!photo && text) { const dot = document.createElement('span'); dot.className = 'diary-dot'; dot.dataset.diaryDot = ''; cell.append(dot); }
      if (od) { const dot = document.createElement('span'); dot.className = 'diary-dot diary-dot-od'; dot.dataset.diaryOdDot = ''; cell.append(dot); }
      cells.push(cell);
    }
    days.replaceChildren(...cells);
  }
  renderList();
}
// Month list under the calendar: date + first line, newest first. A chosen day replaces it (the detail takes the same spot).
function firstLine(row) {
  const line = diaryText(row).split('\n').map(part => part.trim()).find(Boolean);
  if (line) return line;
  const n = diaryPhotos(row).length; return n ? `사진 ${n}장` : '';
}
// 보기에 따라 보이는 칸을 맞춘다(달력: 달 이동·달력·이 달 목록 / 목록: 전체 목록). 날짜를 열었거나 쓰는 중이면 목록 칸은 숨는다.
function applyView() {
  const listMode = viewMode() === 'list';
  root.querySelectorAll('[data-diary-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.diaryView === viewMode())));
  $('.diary-month').hidden = listMode;
  $('[data-diary-lv-tools]').hidden = !listMode;
  root.querySelectorAll('[data-diary-lv-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.diaryLvFilter === listView.filter)));
  if (!edit) cal.hidden = listMode;
  const showAll = listMode && !selected && !edit;
  if (showAll && allHost.hidden) { listView.show(); if (listDirty) { listDirty = false; listView.reload(); } if (lastListDay) { const day = lastListDay; lastListDay = null; requestAnimationFrame(() => listView.focusDay(day)); } }
  else if (!showAll && !allHost.hidden) listView.hide();
  // 목록 보기의 상태 줄은 목록 칸이 맡는다(달력의 '이 달에는 일기가 없어요'를 보이지 않게).
  if (!edit) status.hidden = (listMode && !selected) || (!!tags.on && loadedMonth === monthKey());
  tags.bar(!!edit, !selected && !edit);
  refreshScreenFind();
  return listMode;
}
function setView(next) {
  if (next !== 'list' && next !== 'calendar') return;
  chosenView = next;
  viewPrefs.set('diary_view', next, {rejectable:true});
  if (selected) closeDetail(); else renderList();
}
// 목록의 줄 → 그날 일기(그 달을 읽고 연다). 뒤로가기·×는 목록으로 돌아온다(router layer 'diary-day').
function openFromList(day) {
  if (edit) return;
  const [y, m] = day.split('-').map(Number);
  lastListDay = day;
  if (y !== cursor.year || m - 1 !== cursor.month) cursor = {year:y, month:m - 1};
  loadMonth().then(() => { if (!edit && viewMode() === 'list' && monthKey() === monthOf(day)) selectDay(day, {focus:true}); });
}
function renderList() {
  const listMode = applyView();
  const days = [...rows.keys()].filter(day => monthOf(day) === monthKey() && rows.get(day) && tagHas(day)).sort().reverse(), none = !!tags.on?.days && !days.length && loadedMonth === monthKey();
  list.hidden = listMode || !!selected || !!edit || !(days.length || none);
  if (none) { list.innerHTML = emptyHtml(`이 달에는 ${tags.on.label} 없음`); return; }
  list.replaceChildren(...days.map(day => {
    const row = rows.get(day), item = document.createElement('button');
    item.type = 'button'; item.className = 'diary-list-item'; item.dataset.diaryListDay = day;
    const date = document.createElement('b'), line = document.createElement('span');
    date.textContent = shortDay(day); line.textContent = firstLine(row);
    item.append(date, line); return item;
  }));
}
// quiet = 연 화면 유지(PERF-첫로딩, first-load.md 12절): 다 그린 같은 달로 돌아오면 보던 달력·열린 날을 그대로 두고,
// 뒤에서 이 달 일기를 다시 읽어 바뀐 것이 있을 때만 다시 그린다(기다림 표시 없음). 탭 메모리뿐.
// CC149: 이번에 본 달은 이 탭 메모리에 두었다가(12달까지) ‹ ›로 돌아오면 바로 그리고, 뒤에서 다시 읽어 바뀐 것만 고친다. 무엇이든 저장되면 버린다(옛 내용이 되살아나지 않게).
const seenMonths = createSeen({max:12, rt:() => rt});
function keepMonth() {
  if (loadedMonth === monthKey() && !edit && !pendingDelete) seenMonths.keep(monthKey(), {owner, rows, odMonth, odRead, starSet, starsState});
}
async function loadMonth({force = false, quiet = false, seen = false} = {}) {
  loadHabits();
  if (!force && loadedMonth === monthKey()) { renderMonth(); if (quiet) void refreshMonth(); return; }
  const run = ++epoch, key = monthKey(), was = seen ? seenMonths.get(key) : null;
  if (was && was.owner === owner) {
    ({rows, odMonth, odRead, starSet, starsState} = was); loadedMonth = key; $('[data-diary-retry]').hidden = true;
    status.textContent = rows.size ? '' : '이 달에는 아직 일기가 없어요. [+]로 사진이나 글을 남겨 보세요.';
    renderMonth(); loadOd(run, key); void refreshMonth(); return;
  }
  status.innerHTML = waitInlineHtml(); $('[data-diary-retry]').hidden = true;
  rows = new Map(); odMonth = null; odRead = false; starSet = new Set(); starsState = 'loading'; renderMonth();
  loadOd(run, key, force);
  try {
    const list = await readDiaryMonth(cursor.year, cursor.month, rt);
    if (!current(run)) return;
    rows = new Map((Array.isArray(list) ? list : []).map(row => [row.journal_day, row])); loadedMonth = key;
    status.textContent = rows.size ? '' : '이 달에는 일기가 없어요';
    renderMonth();
    if (selected && monthOf(selected) === key) renderDetail();
  } catch {
    if (!current(run)) return;
    status.textContent = '일기를 불러오지 못했어요. 다시 시도해 주세요.'; $('[data-diary-retry]').hidden = false;
  }
}
let refreshSeq = 0;
const rowsSign = list => JSON.stringify([...list].map(row => [row.journal_day, row.id, row.updated_at, row.metadata?.cover_photo]).sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
async function refreshMonth() {
  const run = epoch, key = monthKey(), mine = ++refreshSeq;
  // 쓰는 중·지우기 알림이 떠 있는 동안은 다시 읽지 않는다(고치던 글·되돌릴 날을 덮지 않게).
  const busy = () => edit || pendingDelete;
  if (busy()) return;
  let list;
  try { list = await readDiaryMonth(cursor.year, cursor.month, rt); } catch { return; } // 못 읽으면 보던 화면 그대로
  if (mine !== refreshSeq || !current(run) || key !== monthKey() || loadedMonth !== key || busy()) return;
  const next = Array.isArray(list) ? list : [];
  if (rowsSign(next) === rowsSign([...rows.values()])) return;
  rows = new Map(next.map(row => [row.journal_day, row])); markDirty();
  status.textContent = rows.size ? '' : '이 달에는 일기가 없어요';
  renderMonth();
  if (selected && monthOf(selected) === key) renderDetail();
}
function moveMonth(step) {
  const next = new Date(Date.UTC(cursor.year, cursor.month + step, 1));
  keepMonth(); cursor = {year:next.getUTCFullYear(), month:next.getUTCMonth()};
  closeDetail(); writePlace(); loadMonth({seen:true});
}

// NAV-새로고침제자리: the day open (?day=YYYY-MM-DD), or the month shown when it is not this month (?day=YYYY-MM), is written to the
// address (no history entry of its own; the open day keeps its layer entry), so a reload opens the same place.
function writePlace() {
  const t = seoulParts(new Date()), month = `${cursor.year}-${String(cursor.month + 1).padStart(2, '0')}`;
  window.KPTURouter?.setPlace?.('diary', {day:selected || (t.year === cursor.year && t.month === cursor.month ? null : month)});
}
// UI-PC손맛묶음(S56-52, 요청함 11/10 "우클릭: 일기 날짜 칸"): PC 달력 날짜 칸 우클릭 = 그날을 고르고(왼쪽 누름과 같은 selectDay) 그날 상세 ⋯ 메뉴를
// 누른 자리에 연다(상세 우클릭과 같은 메뉴·같은 공용 열기, context-menu.js openAt). 글·사진 없는 날은 그날 상세([일기 쓰기])만 연다. 브라우저 메뉴는 폰 폭·터치·Shift 등 공용 규칙 그대로.
days.addEventListener('contextmenu', e => {
  const cell = e.target instanceof Element ? e.target.closest('[data-diary-day]') : null;
  if (!cell || e.defaultPrevented || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.pointerType === 'touch' || !window.matchMedia('(min-width:761px)').matches) return;
  if (!window.KPTUContextMenu?.openAt) return;
  // STAB111: 그날 상세를 화면 안으로 들이는 스크롤은 메뉴를 열기 전에 끝낸다. 부드러운 스크롤이 메뉴를 연 뒤까지 이어지면
  // 공용 지킴이(menu-dismiss.js '바깥 스크롤 = 닫기', 여는 때 0.3초 유예)가 방금 연 메뉴를 닫았다(바쁜 기기에서 스크롤이 길어질 때).
  // 그래서 여기서는 애니메이션 없이 바로 스크롤하고, 그 스크롤 알림이 지나간 다음 프레임(스크롤 알림은 같은 프레임의
  // requestAnimationFrame보다 먼저 온다)에 메뉴를 연다 — 시간 유예에 기대지 않는다.
  if (selected !== cell.dataset.diaryDay) selectDay(cell.dataset.diaryDay, {scroll:'instant'});
  const more = detail.querySelector('[data-diary-head-more]');
  e.preventDefault();
  // 글·사진이 없는 날은 상세에 ⋯가 없다(상세의 [일기 쓰기] 단추 하나) — 그날을 연 것으로 끝(브라우저 메뉴는 띄우지 않음).
  if (!more || !more.getClientRects().length) return;
  const r = cell.getBoundingClientRect(), x = e.clientX || Math.round(r.left + r.width / 2), y = e.clientY || Math.round(r.bottom);
  const day = selected;
  requestAnimationFrame(() => { if (selected === day && more.isConnected) window.KPTUContextMenu.openAt(more, x, y); });
});
// scroll: 'smooth'(기본, 누른 날 상세가 부드럽게 들어옴) | 'instant'(바로 이어 메뉴를 여는 길 — 지금 바로 스크롤을 끝낸다) | 'keep'(그날 줄에서 전날·다음 날 — 보던 자리 그대로).
function selectDay(day, {focus = false, scroll = 'smooth'} = {}) {
  selected = day; source = 'all'; refreshScreenFind(); // 그날 창 = 목록 없음 → 맨 위 찾기 칸 꺼짐
  days.querySelectorAll('[data-diary-day]').forEach(cell => { const on = cell.dataset.diaryDay === day; cell.setAttribute('aria-pressed', String(on)); cell.classList.toggle('ds-day-sel', on); });
  renderDetail();
  // NAV-PC앞뒤통일: › (or the browser's forward) over the day's entry opens the same day again (reopen).
  if (!dayLayer) { layerDay = day; dayLayer = window.KPTURouter?.layer?.open(tags.framed ? 'diary-tag-day' : 'diary-day', {close:() => { closeDetail({fromBack:true}); return true; }, reopen:() => selectDay(layerDay)}) || null; }
  writePlace();
  if (scroll === 'instant') detail.scrollIntoView({block:'nearest', behavior:'instant'});
  requestAnimationFrame(() => { if (scroll === 'smooth') detail.scrollIntoView({block:'nearest', behavior:'smooth'}); if (focus) (detail.querySelector('h3') || detail.querySelector('[data-diary-detail-close]'))?.focus(); });
}
// BUG-오늘버튼: [오늘] goes to this month (when needed) and chooses today, opening its detail like a tap on the day.
// Today already chosen stays as it is. Another month first loads this month, then chooses today if still here.
function goToday() {
  const t = seoulParts(new Date()), day = todayKey();
  if (t.year === cursor.year && t.month === cursor.month) { if (selected !== day) selectDay(day); return; }
  cursor = {year:t.year, month:t.month}; closeDetail(); writePlace();
  loadMonth().then(() => { if (!edit && !selected && loadedMonth === monthKey() && monthKey() === monthOf(day)) selectDay(day); });
}
// UI-상단줄제목: the open day goes to the PC top line's place (kptu:where-item, topbar-actions.js); null drops it.
const sendWhere = name => window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'diary', name}}));
// UI-중복제목삭제: with the PC top line (761px~) the open day is already named there, so the day panel's head has no title line of its own
// there (the element is not made; the panel is named by aria-label instead). Below that width the head keeps its title, as before.
const toplineWide = window.matchMedia?.('(min-width:761px)');
function syncDetailTitle() {
  const head = selected && detail.querySelector('.diary-panel-head'); if (!head) return;
  let title = head.querySelector('#diaryDetailTitle');
  if (toplineWide?.matches) { title?.remove(); detail.removeAttribute('aria-labelledby'); detail.setAttribute('aria-label', longDay(selected)); return; }
  if (!title) { title = document.createElement('h3'); title.id = 'diaryDetailTitle'; title.tabIndex = -1; head.prepend(title); }
  detail.removeAttribute('aria-label'); detail.setAttribute('aria-labelledby', 'diaryDetailTitle');
  title.textContent = longDay(selected);
}
toplineWide?.addEventListener?.('change', syncDetailTitle);
function closeDetail({fromBack = false} = {}) {
  closeViewer({fromBack, restore:false});
  selected = null; sendWhere(null); detail.hidden = true; detail.replaceChildren();
  days.querySelectorAll('[aria-pressed="true"]').forEach(cell => { cell.setAttribute('aria-pressed', 'false'); cell.classList.remove('ds-day-sel'); });
  if (!fromBack) writePlace();
  const opened = dayLayer; dayLayer = null; if (!fromBack) opened?.close();
  renderList();
}
function renderDetail() {
  if (!selected) return;
  sendWhere(longDay(selected));
  const row = rows.get(selected), text = diaryText(row), hasPhotos = dayItems(selected, row, odShown()).length + phoneShown(selected).length > 0;
  const keep = keepHeadMenu(!!(row || hasPhotos)); detail.hidden = false; list.hidden = true; if (!allHost.hidden) listView.hide(); // keep: 열린 그날 ⋯ 메뉴는 다시 그려도 그대로
  const allowed = linesAllowed(), lines = allowed && dayTab === 'lines';
  if (!allowed) askLinesAllowed();
  const tabs = !allowed ? '' : `<div class="diary-source diary-day-tabs ds-seg" role="group" aria-label="그날 보기"><button type="button" class="ds-seg-btn" data-diary-tab="text" aria-pressed="${!lines}">글</button><button type="button" class="ds-seg-btn" data-diary-tab="lines" aria-pressed="${lines}">이 날 기록</button></div>`;
  detail.innerHTML = `<div class="diary-panel-head"><span class="diary-head-ends">${row || hasPhotos ? detailMenuHtml() : ''}<button type="button" class="icon-btn" data-diary-detail-close aria-label="날짜 닫기">×</button></span></div>${tabs}${lines ? '<div class="diary-lines-slot" data-diary-lines-slot></div>' : row || hasPhotos ? `<div class="diary-photo-bar"><div class="diary-source ds-seg" role="group" aria-label="사진 보기"><button type="button" class="ds-seg-btn" data-diary-source="all" aria-pressed="${source === 'all'}">전체</button><button type="button" class="ds-seg-btn" data-diary-source="star" aria-pressed="${source === 'star'}">별표</button></div>${SIZE_BUTTONS}</div><div data-diary-photos></div>${hasPhotos ? '<div class="diary-ctx-slot" data-diary-context-slot></div>' : ''}` : ''}${habitSlotHtml(selected)}${row ? `${text ? `<div class="diary-text${diaryHasDoc(row) ? ' is-doc' : ''}" data-diary-text-view>${diaryHasDoc(row) ? '' : esc(text)}</div>` : ''}${mindSlotHtml()}<div class="diary-actions"><button type="button" class="secondary" data-diary-edit>수정</button><button type="button" class="secondary diary-danger" data-diary-delete>일기 삭제</button></div>` : loadedMonth === monthOf(selected) ? emptyHtml('일기 없음') + mindSlotHtml() : ''}`; // 그 달을 아직 못 받았으면 '없음'이라 하지 않는다(받으면 loadMonth가 다시 그림)
  if (habitWaiting(selected)) for (let el = detail.querySelector('[data-diary-habit]')?.nextElementSibling; el; el = el.nextElementSibling) { el.hidden = true; el.setAttribute('data-diary-habit-wait', ''); }
  keep.put();
  syncDetailTitle();
  fillDetailMenu(row, hasPhotos);
  keep.refocus();
  // 그날 줄 탭: 사진·글 대신 그날 줄 칸 하나(읽기는 그 칸이 한다). 폰 사진·맥락 읽기는 [글] 탭에서만.
  if (lines) { diaryGrip?.destroy(); diaryGrip = null; fitGrid = null; dayLines.mount(detail.querySelector('[data-diary-lines-slot]'), selected, rowSign(row)); return; }
  const view = detail.querySelector('[data-diary-text-view]');
  // S67-20 본문 사진: 글 안 사진은 노트와 같은 길(fillPhotos — 그 일기 첨부의 본인 전용 사진 보기)로 글 안에만 그린다.
  if (view && diaryHasDoc(row)) { view.replaceChildren(renderDoc(row.doc, null, {videos: true})); fillPhotos(view, row, {rt}); paintDiaryWaits(); }
  else autoLink(view); // 요청 4944: 글자만 있는 일기도 주소는 눌러 연다
  if (view) tags.mark(view);
  // NOTE-글폭(S61-21): 일기 읽기 글 줄도 노트와 같은 기본 폭(한 줄 약 40자)·같은 손잡이·같은 서버 값.
  diaryGrip?.destroy(); diaryGrip = view ? mountLineWidth({host:view, target:view}) : null;
  paintMind(detail.querySelector('[data-diary-mind]'), selected);
  renderPhotos();
  if (hasPhotos) paintContext(detail.querySelector('[data-diary-context-slot]'), selected);
  void loadPhoneDay(selected);
}
// JOURNAL-일기원드라이브 10.6 '그날 맥락'(2026-11-10 사용자 결정): 사진 있는 날에만 사진 격자 아래 접힌 한 줄(일정·회의만, diary-context.js).
// 업무일지와 같은 읽기를 그날 처음 열 때 한 번(주 단위 기억), 다시 그릴 때는 읽은 것을 쓴다(메모리에만). 펼침 상태도 이 접속 동안만 기억한다.
// 크게 보기 캡션은 찍은 시각과 일정·회의 시간을 맞춘 한 줄(photoContextLine). 맥락은 보여 주기만 하고 일기 글에 쓰지 않는다.
let dayContext = {key:'', p:null, entries:[]}, contextOpen = '';
let diaryGrip = null; // NOTE-글폭: 일기 읽기 글 줄 손잡이(renderDetail)
// DAY-타임라인(요청 4520번, 고른 안 A①): 그날 상세의 [글｜그날 줄] 탭. 고른 탭은 이 접속 동안 기억한다(다른 화면에 다녀와도 그대로).
// '그날 줄' 칸은 한 요소(dayLines.host)를 옮겨 붙인다 — 달·사진이 늦게 와 상세를 다시 그려도 줄은 다시 그리지 않는다.
let dayTab = 'text';
// 운영자 작업공간 전용(이슈 5071번, docs/design/slim-users.md): 서버 기능 답(app_my_features)에 'full_app'이 있을 때만 탭을 만든다.
// 답이 없거나 아직 모르면 만들지 않는다(가리기가 아니라 탭·읽기 자체가 없다 — 그날 줄 읽기 함수도 부르지 않는다).
const linesAllowed = () => { const got = featuresNow(rt); return Array.isArray(got) && got.includes('full_app'); };
const askLinesAllowed = () => { const mine = owner; void myFeaturesOrNull(rt).then(() => { if (mine === owner && selected && !edit && linesAllowed() && !detail.querySelector('[data-diary-tab]')) renderDetail(); }); };
const dayLines = createDayLines({rt, owner:() => owner, today:() => todayKey(), showText:() => setDayTab('text'), moveDay:step => moveDay(step), note:text => diaryStatus(text),
  mind:day => mindMod().then(m => m.readLines(day, rt)).catch(() => ({lines:[], failed:true})), mindHeld:day => mindDay?.heldLines(day, rt) ?? null, openMind:(kind, ref) => mindDay.openMindRecord(kind, ref)});
function setDayTab(tab) {
  if (dayTab === tab || !selected || (tab === 'lines' && !linesAllowed())) return;
  dayTab = tab; renderDetail();
  detail.querySelector(`[data-diary-tab="${tab}"]`)?.focus({preventScroll:true});
}
// 전날·다음 날(그날 줄 칸의 ‹ ›·좌우 밀기·← →). 달이 바뀌면 그 달을 읽는다(그날 상세는 닫지 않는다). 오늘 뒤로는 가지 않는다.
function moveDay(step) {
  if (!selected || edit) return;
  const day = seoulDateKey(addSeoulDays(selected, step));
  if (day > todayKey()) return;
  showOtherDay(day);
}
// 그날 상세를 연 채 다른 날로 바꾼다.
function showOtherDay(day) {
  const [y, m] = day.split('-').map(Number);
  const cross = y !== cursor.year || m - 1 !== cursor.month;
  if (cross) cursor = {year:y, month:m - 1};
  selectDay(day, {scroll:'keep'});
  if (cross) void loadMonth();
}
const rowSign = row => (row ? `${row.id}|${row.updated_at}` : '');
function paintContext(slot, day) {
  if (!slot || !day) return;
  const key = `${owner}|${day}`;
  if (dayContext.key !== key || !dayContext.p) dayContext = {key, entries:[], p:import('./diary-context.js').then(m => m.readDayContext(day, rt).then(ctx => ({m, ctx})))};
  const read = dayContext, p = read.p;
  p.then(({m, ctx}) => {
    if (dayContext !== read) return;
    read.entries = ctx.entries;
    photoStripRefresh();
    if (!slot.isConnected) return;
    const box = m.contextSection(ctx.entries);
    if (box) {
      box.open = contextOpen === key;
      box.addEventListener('toggle', () => { contextOpen = box.open ? key : (contextOpen === key ? '' : contextOpen); });
      box.addEventListener('click', event => {
        const line = event.target.closest('[data-diary-context-open]'), entry = line && read.entries[Number(line.dataset.diaryContextOpen)];
        if (!entry) return;
        m.openContextEntry(entry).catch(() => diaryStatus('그 화면을 열지 못했어요. 다시 시도해 주세요.'));
      });
    }
    slot.replaceChildren(...(box ? [box] : []));
  }).catch(() => { if (dayContext === read) dayContext = {key:'', p:null, entries:[]}; });
}
// 달력에서 일정이 바뀌면(kptu:calendar-changed) 열린 날의 맥락을 다시 읽는다(diary-context.js forgetEvents로 주 단위 일정 기억을 비운다).
window.addEventListener('kptu:calendar-changed', () => {
  if (!dayContext.p) { import('./diary-context.js').then(m => { m.forgetEvents(); dayLines.forget(); }).catch(() => {}); return; }
  dayContext = {key:'', p:null, entries:[]};
  import('./diary-context.js').then(m => {
    m.forgetEvents(); dayLines.forget();
    const slot = selected && detail.querySelector('[data-diary-context-slot]');
    if (slot) paintContext(slot, selected);
  }).catch(() => {});
});
const contextLine = item => (selected && item?.day === selected && dayContext.key === `${owner}|${selected}` ? photoContextLine(item, dayContext.entries) : '');
// ☆를 아직 쓸 수 없을 때의 안내. 원드라이브 준비 전에는 예전 안내 그대로.
// UI-기다림표시통일 2차: 별표를 읽는 동안은 글자 대신 회색 칸(starNoteHtml).
const starNote = () => !od.configured ? '원드라이브 연결 뒤 쓸 수 있어요' : starsState === 'loading' ? '' : '별표를 지금은 쓸 수 없어요';
const starNoteHtml = () => od.configured && starsState === 'loading' ? waitInlineHtml() : esc(starNote());
const itemElement = (item, size, opts) => item.kind === 'od' ? odPhotoElement(item, size, opts) : item.kind === 'phone' ? phone.element(item, size, opts) : photoElement(item.row, item.file, size, opts);
// S46-20 사진 정리 ⑥: 그날 폰 사진(폰 앱에서만, 사진 메뉴 출처 '폰 사진'이 켜졌을 때). 그날 끝 시각부터 거꾸로 한 쪽만 읽어 그날 것만 남긴다.
// 끈 폰 폴더는 빼고, 원드라이브에 같은 사진이 있으면 원드라이브 것만 보인다. 목록·그림은 이 화면 메모리에만 있다.
const phone = phonePhotos();
let phoneDay = {day:'', items:[], state:'idle'};
const phoneOnHere = () => phone.usable && readDeviceSources().phone;
async function loadPhoneDay(day) {
  if (phoneDay.day === day && phoneDay.state !== 'idle') return;
  if (!phoneOnHere()) { phoneDay = {day, items:[], state:'off'}; return; }
  phoneDay = {day, items:[], state:'loading'};
  try {
    const s = await phone.hello();
    if (phoneDay.day !== day) return;
    if (s.access === 'none' || !s.key) { phoneDay = {day, items:[], state:'off'}; return; }
    const page = await phone.page({sort:'taken_desc', filter:'all', before:dayEndMs(day), limit:200, hide:await phoneHideList(phone)});
    if (phoneDay.day !== day) return;
    phoneDay = {day, items:page.items.filter(it => it.day === day), state:'ready'};
  } catch { if (phoneDay.day === day) phoneDay = {day, items:[], state:'failed'}; return; }
  if (selected === day && !photoStripOpen() && !edit && phoneDay.items.length) renderDetail();
}
const phoneShown = day => (phoneDay.day === day && phoneDay.state === 'ready' ? phoneDayItems(phoneDay.items, day, odShown()?.days?.[day] || []) : []);
// 요청 4246(사용자 결정 "로컬 사진 영상은 무조건 로컬 우선"): 그날 원드라이브 사진 중 폰에도 있는 것 → 크게 보기 그림·확대 원본은 폰 것부터.
// 짝 맺기·차례는 사진 화면과 같은 한 곳(photo-sources-model pairUp·twinCopies·localFirst). 보이는 칸(별표·지우기 대상)은 원드라이브 칸 그대로.
// 이 화면 원드라이브 칸에는 video 칸이 없어(달 목록은 사진만) 짝 맺기 때만 사진(false)으로 맞춘다.
let dayCopies = new Map();
const copiesFor = (day, list) => (phoneDay.day === day && phoneDay.state === 'ready' ? twinCopies(pairUp(phoneDay.items.filter(it => it.day === day), list.filter(it => it.kind === 'od').map(it => ({...it, video:!!it.video})))) : new Map());
const viewSrc = item => localFirst(item, dayCopies, {phone:!!phone.state?.()?.key})[0];
// The day's photos: the ones uploaded here, then the OneDrive ones of the day, as one small square grid. [별표] keeps the starred ones.
// 일기 사진 그물: 처음 두 줄, [더 보기]로 두 줄씩, 늘린 뒤 [접기]로 처음 두 줄. 펼친 줄 수는 이번 접속 동안 메모리에만(날마다 접힘이 기본, 기기 저장 없음).
const DAY_ROWS = 2, MORE_ROWS = 2;
const moreRows = new Map();
let fitGrid = null;
function renderPhotos() {
  fitGrid = null;
  const host = detail.querySelector('[data-diary-photos]');
  if (!host || !selected) return;
  const row = rows.get(selected), all = dayItems(selected, row, odShown()).concat(phoneShown(selected));
  dayCopies = copiesFor(selected, all);
  if (source === 'star') {
    if (starsState !== 'ready') { shown = []; host.innerHTML = `<p class="diary-muted diary-star-note" data-diary-star-note>${starNoteHtml()}</p>`; return; }
    shown = all.filter(isStarred);
    if (!shown.length) {
      host.innerHTML = emptyHtml('별표 사진 없음', {attrs: 'data-diary-star-note'}).replace('</p>', `${od.configured && !od.connected ? ' <button type="button" class="secondary" data-od-connect>원드라이브 연결</button>' : ''}</p>`);
      return;
    }
  } else {
    shown = all;
    if (!shown.length) { host.innerHTML = emptyHtml('사진 없음'); return; }
  }
  // Small square grid (OD-사진크기: 한 줄 칸 수는 [－][＋]·두 손가락으로 고르고 서버에 기억, 기본 폰 4·넓은 화면 6); a photo opens full screen.
  const grid = document.createElement('div');
  grid.className = 'diary-grid'; grid.dataset.diaryGrid = '';
  paintGrid(grid); attachPinch(grid, sizeChanged);
  grid.setAttribute('role', 'group'); grid.setAttribute('aria-label', `사진 ${shown.length}장`);
  const cells = new Map(); // 한 번 만든 칸은 줄 수·칸 수가 바뀌어도 그대로 다시 쓴다(받은 그림 유지)
  const cellOf = i => {
    if (cells.has(i)) return cells.get(i);
    const item = shown[i], button = document.createElement('button');
    button.type = 'button'; button.className = 'diary-grid-item'; button.dataset.diaryOpen = String(i);
    const inDiary = inDiaryPhoto(item, row);
    button.setAttribute('aria-label', `사진 ${i + 1} 크게 보기${inDiary ? ', 일기에 넣은 사진' : ''}${isStarred(item) ? ', 별표' : ''}`);
    button.append(itemElement(item, 'small', {label:'', link:false}));
    if (inDiary) { const inMark = document.createElement('span'); inMark.className = 'diary-in-mark'; inMark.setAttribute('aria-hidden', 'true'); inMark.textContent = '일기'; button.append(inMark); }
    const mark = document.createElement('span');
    mark.className = 'diary-star-mark'; mark.setAttribute('aria-hidden', 'true'); mark.textContent = '★'; mark.hidden = !isStarred(item);
    button.append(mark); cells.set(i, button); return button;
  };
  const moreKey = `${selected}|${source}`;
  // 처음엔 두 줄만. 두 줄째 마지막 칸이 [더 보기 +남은 장 수]. 누르면 두 줄씩 늘고, 다 보이면 버튼이 없어진다.
  const fit = () => {
    if (!grid.isConnected && grid.dataset.fitted) return;
    grid.dataset.fitted = '1';
    const cap = (DAY_ROWS + (moreRows.get(moreKey) || 0)) * currentCols(isWide()), list = [];
    if (shown.length <= cap) { for (let i = 0; i < shown.length; i++) list.push(cellOf(i)); }
    else {
      for (let i = 0; i < cap - 1; i++) list.push(cellOf(i));
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'diary-grid-more'; more.dataset.diaryMore = '';
      more.setAttribute('aria-label', `사진 ${shown.length - (cap - 1)}장 더 보기`);
      more.innerHTML = `<span>더 보기</span><b>+${shown.length - (cap - 1)}</b>`;
      list.push(more);
    }
    // 눌러서 늘린 뒤에는 맨 끝에 [접기] 한 줄: 누르면 처음 두 줄로 돌아온다.
    if (moreRows.get(moreKey)) {
      const less = document.createElement('button');
      less.type = 'button'; less.className = 'diary-grid-less'; less.dataset.diaryLess = '';
      less.setAttribute('aria-label', '사진 접기'); less.textContent = '접기';
      list.push(less);
    }
    grid.replaceChildren(...list);
    if (grid.isConnected) paintStarMarks(); // 접혀 있던 칸에 별표가 바뀌었을 수 있다
  };
  fit(); fitGrid = fit;
  host.replaceChildren(grid);
  paintButtons(detail);
  // One short line per uploaded photo that has a comment (the full-screen view shows it under the photo too).
  const comments = photoComments(row), commented = shown.map((item, i) => ({i, text:item.kind === 'upload' ? comments[item.file.drive_file_id] : ''})).filter(item => item.text);
  if (commented.length) {
    const list = document.createElement('ul');
    list.className = 'diary-captions'; list.dataset.diaryCaptions = '';
    for (const {i, text} of commented) {
      const item = document.createElement('li'), label = document.createElement('b');
      label.textContent = `사진 ${i + 1}`; item.append(label, ' ', text); list.append(item);
    }
    host.append(list);
  }
}
// DIARY-대표사진: 저장 답을 받아 둔 행에 합친다. 기록이 새로 생기거나 없어졌으면 그날 상세(수정·삭제 단추)도 맞춘다.
const dayCover = createDiaryCover({rt, owner:() => owner, row:day => rows.get(day), day:() => (edit ? null : selected), item:button => shown[Number(button.dataset.diaryOpen)], paint:() => renderMonth(),
  saved:(day, row) => {
    const had = rows.has(day);
    if (loadedMonth === monthOf(day) && loadedMonth === monthKey()) { if (row) rows.set(day, row); else rows.delete(day); }
    markDirty(); renderMonth();
    if (had !== !!row && selected === day && !edit && !photoStripOpen()) renderDetail();
  }});
dayCover.bind(detail);
// 칸 수가 바뀌면 격자의 CSS 변수만 바꾼다(다시 그리지 않아 받은 그림·스크롤이 그대로).
function sizeChanged() { paintGrid(detail.querySelector('[data-diary-grid]')); paintButtons(detail); fitGrid?.(); }
// 폴드를 펼치거나 접으면(넓은 화면 ↔ 좁은 화면) CSS가 칸 수를 바꾸고, [－][＋]의 끝 단계 표시만 다시 맞춘다.
globalThis.matchMedia?.(WIDE_QUERY)?.addEventListener?.('change', () => { paintButtons(detail); fitGrid?.(); });
// A star changed: the marks on the grid and the full-screen view follow without rebuilding the grid (focus stays).
function paintStars() { paintStarMarks(); photoStripRefresh(); }
function paintStarMarks() {
  detail.querySelectorAll('[data-diary-open]').forEach(button => {
    const i = Number(button.dataset.diaryOpen), item = shown[i];
    if (!item) return;
    const on = isStarred(item);
    const mark = button.querySelector('.diary-star-mark'); if (mark) mark.hidden = !on;
    button.setAttribute('aria-label', `사진 ${i + 1} 크게 보기${inDiaryPhoto(item, rows.get(selected)) ? ', 일기에 넣은 사진' : ''}${on ? ', 별표' : ''}`);
  });
}
// ☆ saves at once (the server table is the only copy). A failed save puts the star back the way it was.
async function toggleStar(item) {
  if (!item) return;
  if (starsState !== 'ready') { viewerNote(starNote()); return; }
  const k = starKey(item.source, item.key);
  if (starBusy.has(k)) return;
  const scope = owner;
  starBusy.add(k);
  const saved = await saveStars({set:starSet, targets:[item], on:!starSet.has(k), rt, paint:paintStars});
  starBusy.delete(k);
  if (scope === owner) viewerNote(saved ? '' : '별표를 저장하지 못했어요. 다시 눌러 주세요.');
}
// 다른 화면(돌아보기)에서 바꾼 별표를 이미 읽어 둔 이 달 별표에도 맞춘다.
window.addEventListener('kptu:stars-changed', event => {
  const {targets, on, set} = event.detail;
  if (set === starSet) return;
  for (const t of targets) if (on) starSet.add(starKey(t.source, t.key)); else starSet.delete(starKey(t.source, t.key));
  paintStars();
});
const viewerNote = text => photoStripNote(text);

// Full-screen photo view (OD-크게보기 2026-10-28): 공용 부품 photo-strip.js(사진 메뉴와 같은 것). 이 화면은 목록·별표·지우기 상태만 넘긴다.
// 🗑(원드라이브 사진만)은 묻지 않고 목록에서 바로 빼고 '휴지통으로 옮겼어요 · 되돌리기'를 몇 초 보여 준 뒤 원드라이브 휴지통으로 보낸다.
const diaryStatus = text => { const el = root.querySelector('[data-diary-status]'); if (el) el.textContent = text; };
// 이 달 목록에서 그 사진을 빼고 원래 자리를 기억한다.
function takeFromMonth(item) {
  const list = odMonth?.days?.[item.day] || [], index = list.findIndex(p => p.id === item.id);
  if (index < 0) return null;
  const photo = list[index];
  odMonth.days[item.day] = list.filter(p => p.id !== item.id);
  if (!odMonth.days[item.day].length) delete odMonth.days[item.day];
  return {photo, index, day:item.day, month:odMonth, scope:owner};
}
function putBackMonth(p) {
  if (!p || odMonth !== p.month || owner !== p.scope) return false;
  odMonth.days[p.day] = putBack(odMonth.days[p.day], p.photo, p.index);
  return true;
}
// Drive 원본 내려받기 주소(file-actions.js driveDownloadUrl과 같은 모양). Drive 로그인이 필요한 주소라 그대로 링크로 둔다.
const originalHref = id => (typeof id === 'string' && /^[A-Za-z0-9_-]{1,255}$/.test(id) ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}` : '');
const whenText = item => `${shortDay(item.day)}${takenLabel(item) ? ' ' + takenLabel(item) : ''}`;
function openViewer(index) {
  openPhotoStrip({host:root, list:() => shown, index, title:`${shortDay(selected)} 사진`,
    element:(item, size, opts) => itemElement(viewSrc(item), size, opts), label:(item, i) => `${shortDay(selected)} 사진 ${i + 1}`, when:whenText,
    caption:item => [item.kind === 'upload' ? (photoComments(item.row)[item.file.drive_file_id] || '') : '', contextLine(item)].filter(Boolean).join(' · '),
    info:item => [['찍은 때', whenText(item)], ['파일', item.kind === 'upload' ? (item.file?.file_name || '') : item.name], ['출처', item.kind === 'od' ? '원드라이브' : item.kind === 'phone' ? '폰' : '직접 올린 사진']],
    // [원본 내려받기]: 직접 올린 사진은 Drive 원본(Drive 로그인 필요). 원드라이브 사진은 원본을 넘기는 서버 동작이 아직 없어 원드라이브 앱에서 받는다.
    // PHOTO-정보위치: '위치' 줄 규칙은 사진 화면과 같은 한 곳(photo-location-model). 폰 사진은 폰 폴더 길(relative_path).
    // 원드라이브 사진은 이 화면 달 목록 답에 폴더 id가 없어 줄을 그리지 않는다(사진 화면은 그린다). 직접 올린 사진도 줄 없음.
    location:item => { const parts = item.kind === 'phone' ? phoneLocationParts(item.folder) : []; return parts.length ? {parts} : null; },
    original:item => { const href = item.kind === 'upload' ? originalHref(item.file?.drive_file_id) : ''; return href ? {href} : {text:item.kind === 'phone' ? '폰 갤러리에 있어요' : '원드라이브 앱에서 받아 주세요'}; },
    // PHOTO-전체화면확대: 원드라이브 사진은 확대할 때 원본 해상도(받기 주소, 메모리에만). 직접 올린 사진은 큰 그림 그대로 확대.
    hires:shown => { const item = viewSrc(shown); return item.kind === 'od' && !item.video ? odMediaUrl(rt, item.id, 'download').then(r => r.url) : item.kind === 'phone' && !item.video ? Promise.resolve(phone.mediaUrl(item) || null) : null; },
    isStarred, toggleStar,
    // 이용자 기능 줄이기(이슈 5071): 줄인 계정에서 그날 사진은 보기만 — 지우기 단추를 그리지 않는다.
    deletable:item => !fullApp(rt) ? {ok:false, none:true, title:''} : ({ok:item.kind === 'od' && od.canDelete, title:item.kind === 'od' ? (od.canDelete ? '원드라이브 휴지통으로' : '삭제하려면 원드라이브를 다시 연결해 주세요') : item.kind === 'phone' ? '폰 사진은 사진 메뉴에서 삭제해요' : '직접 올린 사진은 일기 [수정]에서 빼요'}),
    take:item => { const t = takeFromMonth(item); if (t) { renderMonth(); renderPhotos(); } return t; },
    restore:p => { if (putBackMonth(p)) { renderMonth(); if (selected === p.day && !edit) renderPhotos(); } },
    commit:async (p, {keepalive}) => {
      try { await odDelete(rt, p.photo.id, {keepalive}); forgetOdPhoto(p.photo.id); }
      catch (error) { if (error?.message === 'onedrive_item_missing') { forgetOdPhoto(p.photo.id); return; } throw error; }
    },
    // 요청 4246: 실패 글 머리는 동작별(stripFailText 한 곳). 이 화면 크게 보기의 실패는 지우기뿐이지만 같은 규칙을 따른다.
    errorText:(error, act = 'delete') => stripFailText(act, odErrorText(error)), onError:diaryStatus,
    // [별표] list: photos un-starred in the full-screen view leave the list now.
    onClose:({starChanged, restore}) => { if (starChanged && source === 'star' && selected && restore) renderPhotos(); }});
}
const closeViewer = opts => closePhotoStrip(opts);
const odPanel = $('[data-diary-od]');
function ensureOdStatus(force = false) {
  if (force) odStatusFlight = null;
  // OD-미리받기: 앱을 켤 때 받아 둔 연결 상태가 있으면 그것을 쓴다(force면 서버에 다시 묻는다).
  odStatusFlight ||= odStatusCached(rt, {force}).then(next => { od = next; }, () => { od = {...OD_NONE, failed:true}; });
  return odStatusFlight;
}
async function loadOd(run, key, force = false) {
  const [year, month] = [cursor.year, cursor.month];
  await ensureOdStatus();
  if (!current(run)) return;
  const wantPhotos = od.connected && od.folder;
  // OD-미리받기: 처음 여는 달이 앱을 켤 때 받아 둔 이번 달이면 그 목록을 쓴다(다시 읽기는 늘 서버).
  const monthFlight = !wantPhotos ? Promise.resolve(null) : (!force && odTakeWarmMonth(rt, year, month)) || odPhotos(rt, year, month);
  const [photos, stars] = await Promise.allSettled([monthFlight, readStars(year, month, rt)]);
  if (!current(run) || key !== monthKey()) return;
  odMonth = photos.status === 'fulfilled' ? photos.value : null; odRead = true;
  starsState = stars.status === 'fulfilled' ? 'ready' : 'failed';
  starSet = new Set(stars.status === 'fulfilled' ? stars.value.map(r => starKey(r.source, r.item_key)) : []);
  if (photos.status === 'rejected') { odMessage = odErrorText(photos.reason); odFault = true; } else if (wantPhotos) odFault = false;
  // A bad row from the notes read must not turn this background step into an unhandled error (loadMonth reports that read itself).
  try {
    renderOdPanel(); renderMonth();
    if (selected && monthOf(selected) === key && !photoStripOpen() && !edit) renderDetail();
    // 이 달 날마다 앞 몇 장의 썸네일 주소를 가장 낮은 순서로 미리 받아 둔다(날짜를 누르면 바로 뜨게).
    if (odMonth) odPrefetchMonth(odMonth, {rt});
  } catch { /* shown by loadMonth's own status line */ }
  // OD-폰보관: 이 달 보관분을 최신 목록에 맞추고, 이번 달부터 거꾸로 작은 그림 미리 받기(이미 돌고 있으면 그대로).
  if (odMonth) {
    odKeepReconcile(year, month, odMonth, {rt});
    const today = todayKey(), ty = Number(today.slice(0, 4)), tm = Number(today.slice(5, 7)) - 1;
    odStartPrefetch(ty, tm, ty === year && tm === month ? odMonth : null, {rt});
  }
  if (wantPhotos && current(run)) startOdSync();
}
function renderOdPanel() {
  paintOdLink(odLinkBtn, od, odFault);
  const keepScroll = odPanel.querySelector('.diary-od-tree')?.scrollTop || 0;
  const syncing = od.connected && od.folder && odSyncState.active && odSyncState.more ? `<p class="diary-od-sync" role="status" data-od-sync aria-label="사진 목록 받기">${waitInlineHtml()}${odSyncState.count === null ? '' : ` ${odSyncState.count}장`}</p>` : '';
  const truncated = od.connected && od.folder && odMonth?.truncated && odShowOn() ? '<p class="diary-od-sync">이 달 사진은 일부만 읽었어요.</p>' : '';
  const modal = odSettings.html();
  // 연결 표시는 아이콘이 맡고, 이 칸은 받는 중·안내·설정 창이 있을 때만 보인다(일기 쓰기 중에는 숨김).
  odPanel.hidden = !od.configured || !!edit || !(modal || syncing || truncated || odMessage);
  if (!od.configured) { odPanel.replaceChildren(); return; }
  odPanel.innerHTML = `${syncing}${truncated}${modal}<p class="diary-od-note" role="status">${modal ? '' : esc(odMessage)}</p>`;
  odPanel.querySelectorAll('button').forEach(b => { b.disabled = odSettings.busy; });
  if (modal && keepScroll) { const ul = odPanel.querySelector('.diary-od-tree'); if (ul) ul.scrollTop = keepScroll; }
  if (modal) { const note = odPanel.querySelector('[data-od-modal-note]'); if (note) note.textContent = odMessage; }
}
const odLinkBtn = $('[data-od-link]');
const odLinkMenu = createOdLinkMenu({id:'diaryOdMenu', historyKey:'kptuDiaryOdMenu', label:'원드라이브',
  model:() => ({od, fault:odFault, message:odFault ? odMessage : '', show:odShowOn()}), onAction:odLinkAct});
function odLinkAct(act) {
  if (act === 'connect' || act === 'reconnect') return odSettings.connect();
  if (act === 'folder') return odSettings.run(odSettings.startBrowse);
  if (act === 'subfolders') return odSettings.open ? undefined : odSettings.run(odSettings.openTree);
  if (act === 'show') return setOdShow(!odShowOn());
  if (act === 'disconnect') return odSettings.disconnect();
  if (act === 'retry') return ensureOdStatus(true).then(() => loadMonth({force:true}));
}
// 일기에서 원드라이브 사진 보이기: 끄면 달력 점·그날 사진에서 원드라이브 사진만 빠진다(직접 올린 사진은 늘 보임). 서버에 기억한다.
function setOdShow(on) {
  odShowChosen = on;
  viewPrefs.set('diary_onedrive', on, {rejectable:true});
  renderOdPanel(); renderMonth();
  if (selected && !photoStripOpen() && !edit) renderDetail();
  // 목록 보기는 달마다 원드라이브 목록을 기억하므로 비우고 다시 그린다.
  listView.reset(); markDirty();
  if (!allHost.hidden) { listView.hide(); applyView(); }
}
// 사진 목록 받기: 서버가 more:false라고 할 때까지 반복. 429면 retry_after초, 409면 5초 뒤. 화면을 떠나면 멈춘다.
function stopOdSync() {
  odSyncState.run++; odSyncState.active = false; odSyncState.count = null; clearTimeout(odSyncState.timer); odSyncState.wake?.(); odSyncState.wake = null;
}
const odSleep = ms => new Promise(resolve => { odSyncState.wake = resolve; odSyncState.timer = setTimeout(resolve, ms); });
async function startOdSync() {
  if (!od.connected || !od.folder || odSyncState.active || odSyncState.done) return;
  const my = ++odSyncState.run;
  odSyncState.active = true; odSyncState.count = null; odSyncState.more = false;
  let saw = false;
  try {
    for (;;) {
      let step;
      try { step = await odSync(rt); } catch (error) {
        if (odSyncState.run !== my) return;
        const wait = odSyncDelay(error);
        if (wait === null) { odMessage = odErrorText(error); odFault = true; break; }
        saw = true; odSyncState.more = true; renderOdPanel(); await odSleep(wait);
        if (odSyncState.run !== my) return;
        continue;
      }
      if (odSyncState.run !== my) return;
      // SPEEDNAV: '받는 중' 줄은 받을 것이 실제로 남았을 때만(바뀐 것 없는 보통 확인은 말없이 — 이미 그린 목록 위에 기다림을 다시 띄우지 않는다).
      if (step.more || step.indexing) { saw = true; odSyncState.more = true; }
      if (step.more) try { const tree = await odFolderTree(rt); if (odSyncState.run === my) odSyncState.count = tree.top.total; } catch { /* 장수는 없어도 된다 */ }
      if (odSyncState.run !== my) return;
      renderOdPanel();
      if (!step.more) { odSyncState.done = true; break; }
    }
  } finally {
    if (odSyncState.run === my) { odSyncState.active = false; odSyncState.count = null; renderOdPanel(); }
  }
  if (odSyncState.run === my && saw && odSyncState.done) loadMonth({force:true});
}
// Write / edit panel. One diary per day: a day that already has one always opens it to edit.
const commentsChanged = () => { const now = cleanLive(), was = edit.startComments; const keys = new Set([...Object.keys(now), ...Object.keys(was)]); return [...keys].some(key => (now[key] || '') !== (was[key] || '')); };
// The typed comments of the photos already on the day, trimmed to one line; an over-long one is cut by cleanComments' error.
const cleanLive = () => { const out = {}; for (const [id, text] of Object.entries(edit.comments)) { const line = String(text ?? '').replace(/\s+/g, ' ').trim(); if (line) out[id] = line; } return out; };
// The text changed since the editor opened (or since the last save). Opening an old diary writes nothing: it is converted in memory.
const textChanged = () => !!edit?.field && JSON.stringify(edit.field.getValue()) !== edit.baseJson;
const dirty = () => !!edit && (edit.pending.length > 0 || edit.dropped.length > 0 || !!edit.toDay || textChanged() || commentsChanged());
const EDITOR_LOADING = '\u0000wait'; // UI-기다림표시통일 2차: 편집기를 받는 동안 상태 줄은 글자 없는 회색 칸
// line·onSaved: HOME-하루채우기 ③ [일기 쓰기] — 제안 한 줄을 글 칸에 채워(있던 일기면 그 아래 줄로) 연다. 저장하면 onSaved를 한 번 부른다.
// resume: INPUT-쓰던글임시저장 — 맡겨 둔 쓰던 글을 이어 쓴다(input-draft.js).
async function openEditor(day, {line = '', onSaved = null, resume = null} = {}) {
  if (edit) return;
  // 요청 3665 ②: 저장 뒤 글 안 사진을 뒤에서 올리는 일기는 다 올라가 자리를 채운 뒤에 고친다(노트와 같음 — 채우는 저장과 고친 글이 겹치지 않게).
  const known = rows.get(day);
  if (known && diaryWait.going(known.id)) { notifySmall('사진을 올리는 중이에요. 다 올라간 뒤에 수정할 수 있어요.'); return; }
  let row = rows.get(day) || null;
  if (!row && loadedMonth !== monthOf(day)) {
    try { row = await readDiaryDay(day, rt); } catch { row = null; }
  }
  edit = {day, row, toDay:null, freeDay:null, movedFrom:null, adopted:false, pending:[], dropped:[], inlined:new Set(), createdHere:false, pump:null, current:null, waiting:false, discarded:false, keepUploads:false, owner:ownerScope(rt), busy:false, comments:photoComments(row), startComments:photoComments(row),
    host:document.createElement('div'), field:null, baseJson:'', startDoc:diaryStartDoc(row), baseRaw:row ? row.raw_text : null, baseDoc:row ? row.doc ?? null : null, hadRow:!!row};
  edit.host.className = 'diary-doc-host'; edit.host.dataset.diaryText = '';
  refreshScreenFind(); // 쓰는 중 = 목록 없음 → 맨 위 찾기 칸 꺼짐
  // 채운 줄은 '바뀐 글'로 센다(처음 글 = 원래 일기, 채운 줄은 편집기가 뜬 뒤 넣음 — 그대로 [저장]만 눌러도 저장된다).
  if (String(line).trim()) edit.pendingMerge = joinDiaryDocs(edit.startDoc, plainToDocKeep(String(line).trim()));
  edit.onSaved = typeof onSaved === 'function' ? onSaved : null;
  edit.resume = resume;
  edit.keep = keepDraft(edit);
  cal.hidden = true; detail.hidden = true; list.hidden = true; $('[data-diary-new]').hidden = true; $('.diary-head').hidden = true; status.hidden = true;
  if (!allHost.hidden) listView.hide();
  renderEditor(EDITOR_LOADING); renderOdPanel();
  editLayer ||= window.KPTURouter?.layer?.open('diary-edit', {close:({ask} = {}) => closeEditor({fromBack:true, ask})}) || null;
  requestAnimationFrame(() => editor.querySelector('h3')?.focus());
  edit.mounting = mountField(edit);
}
// A small box of the editor (글자색, 표 칸 메뉴, ⌄) takes the phone's back button first, like the big window.
let boxLayer = null;
// 편집기 작은 상자(넣기 목록 등)의 뒤로가기 겹. 닫으면 그 history.back()이 올 때까지의 약속을 돌려준다(boxClosing).
let boxClosing = null;
function closeBoxLayer() {
  if (!boxLayer) return boxClosing;
  const layer = boxLayer; boxLayer = null;
  const done = Promise.resolve(layer.close()).catch(() => {}).then(() => { if (boxClosing === done) boxClosing = null; });
  return boxClosing = done;
}
function onBox(open) {
  if (open) boxLayer ||= window.KPTURouter?.layer?.open('diary-edit-box', {close:() => { boxLayer = null; edit?.field?.closeBoxes(); return true; }}) || null;
  else closeBoxLayer();
}
async function mountField(session) {
  try {
    const {createDocEditor} = await import('./ed-editor.js');
    if (edit !== session) return;
    const used = session.startDoc;
    // S67-20(요청함 11/20 07:58): 글 칸에도 노트와 같은 [넣기 ▾] › [사진]. 붙여 넣거나 끌어 놓은 사진도 이제 글 안 사진이 된다(S52-21 ④의
    // '그날 사진으로 보내기'를 바꿈 — 그날 사진은 위 [사진 n/20]으로). 글 안 사진은 그날 일기에 올린 사본이라 폰·원드라이브 원본을 지워도 남는다.
    // 요청 3665: 노트와 같은 편집 도구 — 블록 손잡이·블록 메뉴(사진 끌어 붙이기·줄 바꾸기·정렬·크기·따로 놓기·대표 모양, PC 사진 우클릭 메뉴)와
    // 사진 [자르기](잘린 사진은 이 일기에 새로 올린 사본, 노트와 같은 note-image-crop.js). 블록 켜기·끄기는 노트와 같은 내 기본값(서버 view_prefs.note_blocks) 하나다.
    const field = await createDocEditor({host:session.host, value:used, label:'일기 글', placeholder:'오늘 있었던 일을 적어 보세요(사진만 남겨도 돼요)', shortcuts:true, lineWidth:true, onBox, typed:tags.typing(),
      blocks:{on:viewPrefs.get('note_blocks') === true, onToggle:on => viewPrefs.set('note_blocks', on, {rejectable:true})},
      photos:{...bodyPhotos(session), crop:true, existing:() => (edit === session ? topPhotoIds().map(id => ({src:'drive:' + id})) : []), choose:(list, at) => choosePhoto(at)}});
    if (edit !== session) { field.destroy(); return; }
    if (session.startDoc !== used) field.setValue(session.startDoc);
    session.field = field; session.baseJson = JSON.stringify(field.getValue());
    if (session.pendingMerge) { field.setValue(session.pendingMerge); session.pendingMerge = null; }
    const told = resumeDraft(session);
    // Clear only our own loading line: a notice shown meanwhile (e.g. the 20-photo limit) stays.
    if (!session.busy && editor.querySelector('[data-diary-editor-status]')?.dataset.diaryEditorWait === '1') setEditorStatus('');
    if (told) setEditorStatus(told);
  } catch { if (edit === session) setEditorStatus('수정 화면을 불러오지 못했어요. 닫고 다시 열어 주세요.'); }
}
// ── INPUT-쓰던글임시저장(요청 5020번, 설계 docs/design/input-resume.md 3절): 쓰던 일기를 서버에 맡긴다(input-draft.js) ──
// 그날 기록이 이미 있으면 '고치던 기록'(target = 그 기록 id, base = 고치기 시작할 때 글의 지문). 이 창에서 사진을 붙들려고 만든 빈 기록(createdHere)은
// 새 글로 본다. 지문은 글(raw_text·doc)만 본다 — 사진이 뒤에서 올라가며 판만 옮겨진 것은 '글이 바뀜'이 아니다([저장]의 기준과 같음).
const draftBase = session => !session.row || session.createdHere ? {target:null, base:null} : {target:session.row.id, base:textMark(session.baseRaw ?? '', session.baseDoc ?? null)};
function draftOf(session) {
  if (edit !== session || !session.field || session.resume || session.busy) return undefined; // 이어 쓸 글을 아직 넣지 못했으면 모르는 것이다
  const text = textChanged(), notes = commentsChanged();
  if (!text && !notes && !session.toDay) return null; // 사진만 고른 창: 사진은 고르자마자 그날 기록에 올라간다
  const doc = session.field.getValue(), letters = session.field.getText();
  if (!letters.trim() && !session.hadRow && !notes) return null;
  return {kind:'diary', ...draftBase(session), body:{label:oneLine(`${shortDay(session.toDay || session.day)} ${letters}`), day:session.day, to:session.toDay, doc:text ? doc : null, comments:notes ? cleanLive() : null,
    files:session.pending.filter(entry => !entry.up).length + (session.field.pendingCount?.() || 0)}};
}
// 맡겨 둔 글을 이 창에 넣는다. 고치기 시작한 글이 지금 글과 다르면 덮지 않고 지금 글 아래에 붙이고 알린다. 돌려주는 값: 알릴 글('' = 없음).
function fillDraft(session, body, same) {
  if (body?.comments) { session.comments = {...session.comments, ...Object.fromEntries(Object.entries(body.comments).filter(([id]) => keptPhotos(session).some(file => file.drive_file_id === id)))}; renderEditor(); }
  if (body?.to) void pickDay(body.to);
  if (!body?.doc) return '';
  const now = session.field.getValue(), empty = !session.field.getText().trim();
  session.field.setValue(same || empty ? body.doc : joinDiaryDocs(now, body.doc));
  return same || empty ? '' : '그사이 이 일기의 글이 바뀌어 덮지 않았어요. 쓰던 글은 아래에 붙였으니 확인하고 저장해 주세요.';
}
// 편집기가 실린 뒤 이어 쓸 글을 넣는다. 편집기를 못 받으면 여기에 오지 않으므로 창을 닫아도 맡긴 글은 그대로다.
function resumeDraft(session) {
  const {resume} = session;
  if (!resume) return '';
  const now = draftBase(session), told = fillDraft(session, resume.body, (resume.target ?? null) === now.target && (resume.base ?? null) === now.base);
  session.resume = null; session.keep.shown();
  return told;
}
function keepDraft(session) {
  return watchDraft({el:editor, resume:session.resume, look:() => draftOf(session), fill:body => {
    if (edit !== session || !session.field) return;
    // 다른 창에서 쓰던 글을 이 창으로: 여기서 이미 쓴 글이 있으면 지우지 않고 아래에 붙인다.
    const typed = textChanged() ? session.field.getValue() : null;
    if (body.to) void pickDay(body.to);
    if (body.doc) session.field.setValue(typed ? joinDiaryDocs(body.doc, typed) : body.doc);
    setEditorStatus(typed ? '맡겨 둔 글 아래에 지금 쓰던 글을 붙였어요. 확인하고 저장해 주세요.' : '');
  }});
}
function dropField() {
  closeBoxLayer();
  try { edit?.field?.destroy(); } catch { /* the editor is gone with the panel */ }
}
// 위 줄 사진을 누르면 작은 메뉴 [본문에 넣기](시안 A). 올리는 중인 사진은 올라간 뒤에만 켜진다.
// 단추 상태의 주인은 이 함수 하나: 처음 그릴 때(renderEditor)도, 올리기가 끝났을 때(paintPendingUploads)도 같은 길로 칠한다.
function paintInlineButton(button, id) {
  if (!button) return;
  button.dataset.diaryThumbMenu = id;
  if (id) { button.removeAttribute('aria-disabled'); button.tabIndex = 0; } else { button.setAttribute('aria-disabled', 'true'); button.tabIndex = -1; }
}
function inlineButton(id, label) {
  // 버튼 모양 선언을 늘리지 않으려고 칸(role=button)으로 둔다. 누르기·Enter·Space는 아래 root 처리기가 받는다.
  const button = document.createElement('span'); button.className = 'diary-thumb-open'; button.setAttribute('role', 'button');
  button.setAttribute('aria-haspopup', 'true'); button.setAttribute('aria-expanded', 'false'); button.setAttribute('aria-label', `${label} 메뉴`);
  paintInlineButton(button, id);
  return button;
}
function renderEditor(message = '') {
  // S52-21: a diary made here only to hold the photos sent right away still reads as a new one (title, no ⋯, date can change).
  const {day} = edit, row = edit.createdHere ? null : edit.row, photos = keptPhotos(), count = photos.length + edit.pending.filter(entry => !entry.body).length, full = usedSlots(edit) >= DIARY_MAX_PHOTOS;
  editor.hidden = false;
  // UI-버튼통일(2026-10-28 19:16 시안 승인): 위 줄 제목 · [⋯](일기 지우기) · ✕(테두리 없음). 날짜는 달력이 열리는 공용 칸 하나(이름표 없음, app/date-field.js)이고
  // 그 옆에 작은 [📷 사진 0/20]. 글 칸도 이름표 없이 편집기만. 아래 줄은 오른쪽에 [취소](작은 버튼)·[저장](진한 버튼 하나).
  editor.innerHTML = `<div class="diary-panel-head"><h3 id="diaryEditorTitle" tabindex="-1">${row ? '일기 수정' : '일기 쓰기'}</h3><span class="diary-head-ends"><button type="button" class="icon-btn" data-diary-editor-close aria-label="일기 창 닫기">×</button></span></div>
<div class="diary-edit-top"><input type="date" data-diary-date value="${esc(edit.toDay || day)}" min="2000-01-01" max="2100-12-31" aria-label="일기 날짜"${dateLocked() ? ' disabled' : ''}><input id="diaryPhotoInput" class="a11y-only" type="file" accept="image/*" multiple tabindex="-1" aria-hidden="true" data-diary-input>${cameraButtonHtml({attrs: `data-diary-pick aria-controls="diaryPhotoInput"${full ? ' disabled' : ''}`, label: `사진 선택, ${count}장 / 최대 ${DIARY_MAX_PHOTOS}장`, extra: `<span class="ds-cam-count" data-diary-count>${count}/${DIARY_MAX_PHOTOS}</span>`})}</div>
<div class="diary-thumbs" data-diary-thumbs></div>
<div data-diary-uploads hidden></div>
<div class="diary-doc"><div data-diary-doc-slot></div></div>
<p class="diary-editor-status" data-diary-editor-status role="status" aria-live="polite"></p>
<div class="diary-actions save-row save-row-sticky">${row ? '<button type="button" class="danger" data-diary-delete>삭제</button>' : ''}<button type="button" class="secondary" data-diary-editor-close>취소</button><button type="button" class="primary" data-diary-save data-enter-save-submit>저장</button></div>`;
  editor.querySelector('[data-diary-doc-slot]').replaceWith(edit.host);
  const thumbs = editor.querySelector('[data-diary-thumbs]');
  // Each photo has a one-line optional comment under it (max 200 chars), typed text kept in edit state across redraws.
  const commentInput = (value, label, attribute, key) => {
    const input = document.createElement('input');
    input.type = 'text'; input.className = 'diary-comment'; input.maxLength = DIARY_COMMENT_MAX; input.value = value || '';
    input.placeholder = '코멘트(선택)'; input.setAttribute('aria-label', `${label} 코멘트`); input.setAttribute(attribute, key);
    return input;
  };
  photos.forEach((file, i) => {
    const cell = document.createElement('div'); cell.className = 'diary-thumb-cell';
    const item = document.createElement('div'); item.className = 'diary-thumb'; item.dataset.diaryThumb = file.drive_file_id;
    item.append(photoElement(edit.row, file, 'small', {label:`사진 ${i + 1}`}), inlineButton(file.drive_file_id, `사진 ${i + 1}`));
    const out = document.createElement('button'); out.type = 'button'; out.className = 'icon-btn'; out.dataset.diaryRemove = file.drive_file_id;
    out.setAttribute('aria-label', `사진 ${i + 1} 빼기`); out.textContent = '×'; item.append(out);
    cell.append(item, commentInput(edit.comments[file.drive_file_id], `사진 ${i + 1}`, 'data-diary-comment', file.drive_file_id)); thumbs.append(cell);
  });
  edit.pending.forEach((entry, i) => {
    if (entry.body) return; // S67-20: 글 안 사진은 글 칸 위 올리는 줄(편집기)에만 보인다
    const cell = document.createElement('div'); cell.className = 'diary-thumb-cell';
    const item = document.createElement('div'); item.className = 'diary-thumb' + (entry.up ? '' : ' pending'); item.dataset.diaryPending = String(i);
    let img = entry.view; if (!img) { img = document.createElement('img'); img.alt = entry.file.name; img.src = entry.url; } item.append(img, inlineButton(entry.up?.drive_file_id || '', entry.file.name));
    const out = document.createElement('button'); out.type = 'button'; out.className = 'icon-btn'; out.dataset.diaryUnpick = String(i);
    out.setAttribute('aria-label', `${entry.file.name} 선택 취소`); out.textContent = '×'; item.append(out);
    cell.append(item, commentInput(entry.comment, entry.file.name, 'data-diary-pending-comment', String(i))); thumbs.append(cell);
  });
  thumbs.hidden = !count;
  uploadRows?.destroy();
  uploadRows = mountUploadRows(editor.querySelector('[data-diary-uploads]'), {compact:true, has:job => !!edit?.pending.some(entry => !entry.body && entry.file === job.file)});
  paintPendingUploads();
  setEditorStatus(message);
  editor.querySelectorAll('button,input,textarea').forEach(control => { if (edit.busy && !control.matches('[data-diary-editor-close]') && !edit.host.contains(control)) control.disabled = true; });
  edit.host.toggleAttribute('inert', !!edit.busy);
}
// ── 사진을 본문에 넣기(요청함 12/05 "일기에 추가한 사진 본문에 삽입 가능하게", 시안 A+C) ──
// 새 저장 구조 없음: 편집기가 그 자리에 drive:<id> 사진을 넣으면 위 줄은 저절로 빠지고([저장] 때 metadata.body_photos), 사진 칸 합계(usedSlots)는 그대로다.
// 본문에서 지운 사진은 지금처럼 [저장] 때 일기에서도 빠진다. 코멘트는 본문 사진에 붙지 않아 넣을 때 한 줄로 알린다.
function topPhotoIds() { return [...keptPhotos().map(file => file.drive_file_id), ...edit.pending.filter(entry => entry.up && !entry.body).map(entry => entry.up.drive_file_id)]; }
function inlinePhoto(id) {
  const session = edit;
  if (!session?.field || session.busy || !id || !topPhotoIds().includes(id)) return false;
  const entry = session.pending.find(item => item.up?.drive_file_id === id && !item.body);
  const comment = String((entry ? entry.comment : session.comments[id]) ?? '').trim();
  if (entry) { entry.body = true; entry.comment = ''; } else { session.inlined.add(id); delete session.comments[id]; }
  session.field.insertPhoto({src:'drive:' + id});
  renderEditor(comment ? '코멘트는 본문 사진에 붙지 않아요. 사진 아래 글로 옮겨 적어 주세요.' : '');
  return true;
}
let inlineMenu = null, chooseDone = null;
function inlineMenuOf() {
  return inlineMenu ||= createAnchoredMenu({id:'diaryPhotoInlineMenu', className:'diary-lv-menu diary-inline-menu', label:'사진 메뉴', historyKey:'kptuDiaryInlineMenu',
    key:trigger => trigger.dataset.diaryThumbMenu || 'choose', canOpen:() => !!edit && !edit.busy,
    // 사진 아래 코멘트 칸까지가 한 줄: 상자는 사진·코멘트 칸 아래(모자라면 위)에 떠서 그 칸을 가리지 않는다. 편집기 [넣기] 쪽(trigger가 도구줄)은 줄 없음.
    row:trigger => trigger.closest('.diary-thumb-cell')?.querySelector('.diary-comment'),
    render: id => id === 'choose' ? chooseHtml() : '<button type="button" class="row-act" data-diary-inline-do>본문에 넣기</button>',
    onAction: (button, active) => {
      if (button.matches('[data-diary-inline-do]')) { inlinePhoto(active.id); return; }
      // 시안 C: '새 사진 업로드'는 편집기의 파일 고르기로, 위에 올린 사진은 시안 A와 같은 한 길(inlinePhoto)로 — 위 줄에서 빠지고 장부에 남는다.
      const done = chooseDone, id = button.dataset.diaryChoose; chooseDone = null;
      if (id && id !== 'new') inlinePhoto(id);
      done?.(id === 'new' ? 'new' : null);
    },
    onClose: () => { const done = chooseDone; chooseDone = null; done?.(null); }});
}
function chooseHtml() {
  const shots = new Map([...editor.querySelectorAll('.diary-thumb')].map(item => [item.dataset.diaryThumb || edit.pending[Number(item.dataset.diaryPending)]?.up?.drive_file_id, item.querySelector('img')?.src || '']));
  const ids = topPhotoIds();
  return `<button type="button" class="row-act" data-diary-choose="new">새 사진 업로드</button><p class="diary-inline-hint">위에 올린 사진에서 선택</p><div class="diary-inline-grid">${ids.map((id, i) => `<button type="button" class="icon-btn diary-inline-cell" data-diary-choose="${esc(id)}" aria-label="사진 ${i + 1} 본문에 넣기">${shots.get(id) ? `<img alt="" src="${esc(shots.get(id))}">` : `<span>${i + 1}</span>`}</button>`).join('')}</div>`;
}
// 편집기 [넣기 ▸ 사진](시안 C): 위에 올린 사진이 있으면 '새 사진 업로드' 또는 그 사진 고르기, 없으면 바로 새 사진 고르기.
// 폰은 [사진]이 [넣기] 목록 안에 있어 누르면 목록 겹이 닫힌다 — 그 뒤로가기가 새 메뉴의 기록 칸을 지우지 않게 닫힘이 끝난 뒤에 연다.
async function choosePhoto(at) {
  if (!edit || edit.busy || !topPhotoIds().length || !at?.isConnected) return 'new';
  chooseDone?.(null);
  const session = edit;
  await closeBoxLayer();
  if (edit !== session || session.busy || !at.isConnected) return null;
  return new Promise(resolve => { chooseDone = resolve; inlineMenuOf().open(at); });
}
const setEditorStatus = message => { const line = editor.querySelector('[data-diary-editor-status]'); if (!line) return; if (message === EDITOR_LOADING) line.innerHTML = waitInlineHtml(); else line.textContent = message; line.dataset.diaryEditorWait = message === EDITOR_LOADING ? '1' : ''; };
// 고른 사진 칸마다 그 사진의 올리기 막대 + %(보내는 동안만).
let uploadRows = null;
function paintPendingUploads() {
  if (!edit || editor.hidden) return;
  // 올라간 사진은 점선(올리기 전 표시)이 빠진다. 날짜는 올리는 동안 잠근다.
  editor.querySelectorAll('[data-diary-pending]').forEach(tile => { const entry = edit.pending[Number(tile.dataset.diaryPending)]; if (!entry) return; tile.classList.toggle('pending', !entry.up); paintUploadOverlay(tile, entry.file); paintInlineButton(tile.querySelector('[data-diary-thumb-menu]'), entry.up?.drive_file_id || ''); });
  const date = editor.querySelector('[data-diary-date]'); if (date) date.disabled = dateLocked();
}
watchUploads(paintPendingUploads);
function releasePending() { edit?.pending.forEach(entry => URL.revokeObjectURL(entry.url)); }
// ── DIARY-사진바로올리기(S52-21, 요청함 11/07 16:16) ──
// 고른 사진은 고르자마자 올린다. [저장]은 글·코멘트만 쓰고, 아직 올리는 중이면 '사진 1/2 올리는 중 64%'로 무엇을 기다리는지 보인다.
// 보내기는 한 장씩: basket-files는 한 노트의 첨부를 읽은 그대로일 때만 저장하므로(비교 후 저장) 같은 일기에 둘을 동시에 보내면 늦은 쪽이
// 다 보낸 뒤 거절된다. 대신 다음 사진(2장까지)은 앞 사진을 보내는 동안 미리 줄여 둬 차례가 오면 바로 보낸다.
// 고른 사진 칸 entry = {file, url, comment, up:올라간 첨부|null, failed:'실패 이유'|'' , photo:줄이는 중(promise)|null}.
// 새 일기는 첫 사진을 올릴 때 그 날 일기를 먼저 만든다(createdHere — 글 없이 사진만 붙든 상태, 날짜는 아직 바꿀 수 있음).
// 저장하지 않고 닫으면(취소·✕·뒤로가기) 이 창에서 올린 사진을 일기에서 다시 빼고 Drive 원본은 휴지통으로 보낸다(pruneDiaryPhotos).
// 이 창에서 만든 일기면 일기째 지운다(기존 삭제 길 note-delete — 사진은 Drive 휴지통). 다 보낸 뒤 마무리 중인 사진은 서버가 이미
// 받았을 수 있어 끝까지 기다린 뒤 뺀다. 창(탭)을 닫아 버리면 이미 올라간 사진은 그 날 일기에 남는다(떠도는 파일은 없음).
const UPLOAD_AHEAD = 2;
// 이 창에서 올린 사진(아직 고른 칸에 있음)·뺀 사진의 Drive 파일 ID. 위의 '있던 사진' 칸에는 그리지 않는다.
const sessionIds = session => new Set([...session.pending.filter(entry => entry.up).map(entry => entry.up.drive_file_id), ...session.dropped]);
const keptPhotos = (session = edit) => { const mine = sessionIds(session); return diaryPhotos(session.row).filter(file => !mine.has(file.drive_file_id) && !session.inlined?.has(file.drive_file_id)); };
// 서버는 한 일기에 첨부 20개까지 받는다(그날 사진 + 글 안 사진). 이 창에서 뺀 것은 빼고, 아직 올라가지 않은 것은 더해 센다.
const usedSlots = (session = edit) => (session.row?.attachments || []).filter(file => !session.dropped.includes(file.drive_file_id)).length + session.pending.filter(entry => !entry.up).length;
// ── S67-20 본문 사진(요청함 11/20 07:58) ──
// 글 칸 [넣기] › [사진]·붙여넣기·끌어 놓기 = 노트 본문 사진과 같은 길(ed-editor photos {add, url, max}, 그 일기의 basket-files 올리기, drive:<id>).
// 저장 구조는 새로 만들지 않는다: 그날 사진과 같은 줄(pumpUploads — 한 장씩, 새 일기면 첫 사진 차례에 일기를 만듦, 답을 못 받으면 다시 읽어 맞춤)에
// body 표시를 단 칸으로 선다. 올라가면 편집기가 그 자리에 drive:<id> 사진을 넣고, [저장]이 글과 함께 metadata.body_photos를 쓴다(diary-data.js).
// 저장하지 않고 닫으면 그날 사진처럼 다시 뺀다(Drive 휴지통). 글에서 지운 글 안 사진은 [저장] 때 일기에서도 뺀다.
// 사진 보기는 그 일기 첨부의 본인 전용 사진 보기(basket-files?action=photo — 서버가 일기 주인·첨부 목록을 확인)뿐이다.
function bodyPhotos(session) {
  return {
    max: DIARY_MAX_PHOTOS,
    note: ' [저장]을 눌러야 일기에 남아요.',
    // 요청 3665 ②: 노트와 같은 넣기(PHOTO-넣기빠르게) — 고르는 즉시 기기 안 사본이 그 자리에 보이고 뒤에서 올라가 drive:<id>로 바뀐다(줄이기는 이 창의 사진 줄이 한다).
    instant: true,
    add(file) {
      if (edit !== session || session.busy) return Promise.reject(new Error('일기를 저장하는 중이라 사진을 넣지 못했어요.'));
      if (usedSlots(session) >= DIARY_MAX_PHOTOS) return Promise.reject(new Error(`일기 사진은 글 안 사진까지 ${DIARY_MAX_PHOTOS}장까지예요.`));
      // 다시 그리지 않는다(글 칸이 잠깐 빠지면 쓰던 자리를 잃는다). 위 [사진 n/20]은 다음에 그릴 때 맞춰진다.
      return queueBody(session, file);
    },
    // 요청 3665 ②: 저장할 때 아직 올라가던 글 안 사진 자리(image.wait)를 편집기가 어떻게 보일지 — 뒤 줄(diaryWait)이 아는 상태.
    waiting: token => diaryWait.state(token),
    dropWait: token => diaryWait.forget(token),
    nameOf: src => (session.row?.attachments || []).find(f => 'drive:' + f.drive_file_id === src)?.file_name || '',
    async url(src) {
      const id = String(src || '').startsWith('drive:') ? String(src).slice(6) : '';
      const row = session.row;
      if (!id || !row?.id || !(row.attachments || []).some(file => file.drive_file_id === id)) return null;
      try { return await diaryPhotoUrl(row.id, id, 'large', {rt}); } catch { return null; }
    },
  };
}
// 글 안 사진 한 장을 이 창의 사진 줄(한 장씩)에 세운다. behind = [저장] 뒤 뒤 줄(diaryWait)이 넘겨 받은 사진(창이 닫힌 뒤에도 같은 줄로 간다).
function queueBody(session, file, {behind = false} = {}) {
  return new Promise((resolve, reject) => {
    session.pending.push({file, url:'', comment:'', up:null, failed:'', photo:null, body:true, handed:behind, resolve, reject});
    pumpUploads(session);
  });
}
// 글 안 사진 칸 하나를 끝낸다(편집기가 기다리는 약속). 못 올렸으면 그 칸은 고른 칸에서 빠진다(다시 올리기는 편집기의 아래 한 줄).
function settleBody(session, entry, error) {
  if (!entry.body) return;
  if (error) { const at = session.pending.indexOf(entry); if (at >= 0) session.pending.splice(at, 1); entry.reject?.(error); }
  else entry.resolve?.({src:'drive:' + entry.up.drive_file_id});
  entry.resolve = entry.reject = null;
}
// adopted: 새로 쓰다가 그 날에 이미 있는 기록을 이어 연 창 — 새 글의 날짜를 고르던 칸이 있던 기록을 옮기지 않게 잠근다.
const dateLocked = () => !!edit && (edit.busy || !!edit.pump || edit.adopted);
// ── BIZ-저장먼저닫기 3차(S59-18, 요청함 'BIZ-저장먼저닫기' 할 일 4): [저장] 뒤 남은 사진은 창을 닫은 뒤 그 일기로 뒤에서 ──
// 줄은 새로 만들지 않는다: 이 창의 사진 줄(pumpUploads·runUploads — 한 장씩, 다음 사진 미리 줄이기)을 창이 닫힌 뒤에도 그대로 돌린다(session.behind).
// 화면을 옮겨도 끝까지 가고, 멈추는 것은 계정이 바뀔 때뿐(그때는 알리지도 않는다). 사진은 탭 메모리에만 있다. 차례를 기다리는 사진도 처음부터
// '대기' 표시로 만들어(같은 묶음) 하단바 위 한 줄이 '사진 n장 올리는 중 n%'로 끝까지 한 방향으로 간다. 끝은 그 한 줄 하나(announceDock):
// '일기에 사진 2장 올렸어요', 못 올렸으면 '일기에 사진 1장 못 올렸어요' + 까닭 + [다시 올리기](못 올린 것만, 누를 때까지 남음).
// 올라간 사진의 코멘트는 다 올린 뒤 한 번 쓴다(코멘트는 올라간 사진의 Drive ID에 붙으므로). 저장하지 않고 닫은 창과 달리 올린 사진을 다시 빼지 않는다.
const behindSessions = new Set();
// UPD2: 열려 있는 쓰기 칸의 쓰던 글·고른 사진(dirty)과 저장 중(busy)도 새로 읽기 전에 막는다(저절로 바꾸기·[최신화] 같은 길). 편집기가 창 밖 화면이라 공용 추적에 안 잡힌다.
window.addEventListener('kptu:before-reload', event => { if (event?.detail && ([...behindSessions].some(session => session.pump) || (!!edit && (edit.busy || dirty())))) event.detail.otherDraft = true; });
function sendBehind(session, list) {
  session.behind = true; behindSessions.add(session);
  session.note?.close(); session.note = null; session.failNote?.close(); session.failNote = null;
  const group = {sent:0};
  for (const entry of list) {
    entry.failed = ''; entry.behind = true;
    if (entry === session.current) continue; // 요청 3665 ②: [저장]이 기다리지 않은, 지금 가는 한 장은 이미 막대가 있다
    for (const job of uploadJobs()) if (job.file === entry.file && job.phase === 'failed') job.cancel();
    entry.job = trackUpload({file:entry.file, name:entry.file.name, size:entry.size || entry.file.size, waiting:true, group});
  }
  session.hold = false;
  pumpUploads(session);
}
async function finishBehind(session) {
  if (session.owner !== ownerScope(rt)) { behindSessions.delete(session); return; }
  const done = session.pending.filter(entry => entry.behind && entry.up), left = session.pending.filter(entry => entry.behind && !entry.up);
  let extra = '';
  // 올라간 사진의 코멘트: 그 날 일기를 다시 읽어 그 사진 것만 더한다(다른 코멘트는 그대로).
  const comments = {};
  for (const entry of done) { const line = String(entry.comment ?? '').replace(/\s+/g, ' ').trim(); if (line) comments[entry.up.drive_file_id] = line; }
  try {
    let fresh = null;
    // 읽은 그대로일 때만 쓴다(뒤에서 글 안 사진 자리를 채우는 저장과 겹치면 다시 읽어 한 번 더 — metadata를 낡은 것으로 덮지 않게).
    for (let turn = 0; done.length; turn++) {
      fresh = await readDiaryById(session.row.id, rt);
      try {
        if (fresh && Object.keys(comments).length) fresh = await saveDiaryComments(fresh, {...photoComments(fresh), ...comments}, rt, {strict:true});
        if (fresh) fresh = await saveDiaryOrigins(fresh, originsOf(done), rt);
        // 요청 3665 ②: 사진만 남긴 새 일기를 첫 사진이 붙기 전에 저장했으면 자리 지킴 글(공백 하나)이 남아 있다 — 사진이 붙었으니 지운다.
        if (fresh && fresh.raw_text === HOLD_TEXT && fresh.attachments?.length && !fresh.doc) fresh = await saveDiaryText(fresh, '', rt, {strict:true});
        break;
      }
      catch (error) { if (error?.code !== 'note_changed' || turn >= 2) throw error; }
    }
    if (session.owner !== ownerScope(rt)) { behindSessions.delete(session); return; }
    if (fresh) { session.day = fresh.journal_day; rows.set(fresh.journal_day, fresh); markDirty(); if (!edit) { renderMonth(); if (selected === fresh.journal_day) renderDetail(); } }
  } catch { extra = Object.keys(comments).length ? '사진 코멘트는 저장하지 못했어요. 일기를 열어 다시 적어 주세요.' : ''; }
  for (const entry of done) { entry.behind = false; URL.revokeObjectURL(entry.url); }
  session.pending = session.pending.filter(entry => !done.includes(entry));
  const head = `${shortDay(session.day)} 일기에 `;
  if (left.length) {
    const retry = () => { if (session.owner !== ownerScope(rt) || session.pump) return; session.note?.close(); session.note = null; sendBehind(session, session.pending.filter(entry => entry.behind && !entry.up)); };
    for (const entry of left) setUploadRetry(entry.file, retry);
    session.note = announceDock({text:`${head}사진 ${left.length}장 못 올렸어요`, note:[done.length ? `사진 ${done.length}장 올렸어요` : '', left[0].failed, extra].filter(Boolean).join(' · '), error:true, ms:0, files:[...left, ...done].map(entry => entry.file),
      actions:[{label:'다시 올리기', aria:'못 올린 사진 다시 올리기', run:retry}], onClose:why => { if (why === 'closed' && !session.pump) behindSessions.delete(session); }});
    return;
  }
  behindSessions.delete(session);
  const files = done.map(entry => entry.file);
  if (done.length) session.note = announceDock(extra ? {text:`${head}사진 ${done.length}장 올렸어요`, note:extra, error:true, ms:0, files} : {text:`${head}사진 ${done.length}장 올렸어요`, files});
}
function pumpUploads(session = edit) {
  if (!session || session.discarded || session.pump) return session?.pump || null;
  session.pump = (async () => {
    try { await runUploads(session); } catch { /* 한 장의 실패는 그 칸에 남고, 다른 일은 막지 않는다 */ }
    session.pump = null;
    if (session.discarded) await discardUploads(session);
    else if (session.behind && !session.hold) await finishBehind(session);
    else if (edit === session) paintPendingUploads();
  })();
  return session.pump;
}
async function runUploads(session) {
  const alive = () => !session.discarded && session.owner === ownerScope(rt);
  while (alive()) {
    // [저장]이 글을 쓰는 동안은 다음 사진을 보내지 않는다(같은 일기에 두 쓰기가 겹치면 서버가 늦은 쪽을 거절한다). 글이 저장되면 save()가 다시 돌린다.
    if (session.hold) return;
    const queue = session.pending.filter(entry => !entry.up && !entry.failed), entry = queue[0];
    if (!entry) return;
    // 다음 사진은 미리 줄여 둔다(줄이는 동안 실패는 그 사진 차례에 알린다).
    for (const next of queue.slice(0, UPLOAD_AHEAD)) if (!next.photo) { next.photo = next.take ? next.take().then(shrinkPhoto) : shrinkPhoto(next.file); next.photo.catch(() => {}); }
    if (!session.row && !await makeRow(session)) return;
    if (session.hold) return;
    if (!alive() || !session.pending.includes(entry)) continue;
    session.current = entry;
    // 차례가 오면 바로 막대를 보인다(줄이기가 남아 있어도 0%부터). 창을 닫은 뒤 뒤에서 올리는 사진은 미리 만든 '대기' 표시를 쓴다(묶음 %가 끝까지 한 방향).
    const job = entry.job || trackUpload({file:entry.file, name:entry.file.name, size:entry.size || entry.file.size});
    entry.job = null; job.start?.();
    if (edit === session) paintPendingUploads();
    try {
      const sent = await uploadDiaryPhoto(session.row, entry.photo, {rt, isCurrent:alive, source:entry.file, job, taken:entry.take ? entry.taken : undefined});
      session.row = {...session.row, attachments:sent.attachments};
      if (!sent.added) throw Object.assign(new Error(), {code:'note_save_result_unknown'});
      entry.up = sent.added;
      settleBody(session, entry);
    } catch (error) {
      if (error?.code === 'upload_cancelled') { if (entry.body) { settleBody(session, entry, error); continue; } dropEntry(session, entry); continue; }
      if (job.phase === 'sending') job.fail(diaryUploadText(error));
      // 다 보낸 뒤 답을 못 받음: 일기를 다시 읽어 새로 붙은 사진이 하나면 그것이 이 사진이다(한 장씩 보내므로).
      if (error?.code === 'note_save_result_unknown' && alive() && await recoverUpload(session, entry)) { job.cancel(); settleBody(session, entry); continue; }
      if (entry.body) { settleBody(session, entry, Object.assign(new Error(diaryUploadText(error)), {code:error?.code || ''})); continue; }
      entry.failed = diaryUploadText(error);
      setUploadRetry(entry.file, () => { if (edit !== session || !session.pending.includes(entry)) return; entry.failed = ''; pumpUploads(session); });
      if (edit === session && !session.busy && !session.behind) tellFailed(session);
    } finally {
      entry.photo = null;
      if (session.current === entry) session.current = null;
      if (edit === session) paintPendingUploads();
    }
  }
}
// UX-알림하나로(S59-21): 창이 열린 채 못 올린 사진도 실패·[다시 올리기]는 아래 한 줄 하나(창 상태 줄에 같은 말을 쓰지 않고, files로 맡겨
// 사진 칸 위 '실패'·올리는 줄의 '실패 [다시]'도 그리지 않는다). 못 올린 사진이 바뀌면(더 못 올림·뺌·다시 올림) 한 줄을 새로 쓴다.
function tellFailed(session) {
  session.failNote?.close(); session.failNote = null;
  const bad = session.pending.filter(entry => entry.failed && !entry.up);
  if (!bad.length || edit !== session || session.behind) return;
  const retry = () => { if (edit !== session || session.behind) return; for (const entry of bad) entry.failed = ''; pumpUploads(session); };
  session.failNote = announceDock({text:`사진 ${bad.length}장 못 올렸어요`, note:bad[0].failed, error:true, ms:0, files:bad.map(entry => entry.file),
    actions:[{label:'다시 올리기', aria:'못 올린 사진 다시 올리기', run:retry}]});
}
async function recoverUpload(session, entry) {
  try {
    const fresh = await readDiaryById(session.row.id, rt);
    const known = new Set((session.row?.attachments || []).map(file => file.drive_file_id));
    const added = (fresh?.attachments || []).filter(file => !known.has(file.drive_file_id));
    if (!fresh || added.length !== 1) return false;
    session.row = {...session.row, attachments:fresh.attachments}; entry.up = added[0];
    return true;
  } catch { return false; }
}
// 새 일기: 첫 사진 차례에 그 날 일기를 만든다. 그 사이 다른 곳에서 그 날 일기가 생겼으면 그 일기를 열어 거기에 올린다.
async function makeRow(session) {
  try {
    const row = await createDiary({day:session.day}, rt);
    if (session.discarded || session.row) { session.row ||= row; session.createdHere = true; return !session.discarded; }
    session.row = row; session.createdHere = true;
    return true;
  } catch (error) {
    if (error?.code === 'diary_exists') {
      const existing = await readDiaryDay(session.day, rt).catch(() => null);
      if (existing && edit === session && !session.discarded) { adoptExisting(existing, error.message); return true; }
    }
    const message = diaryUploadText(error);
    for (const entry of session.pending.filter(item => item.body && !item.up)) settleBody(session, entry, new Error(`사진을 넣을 일기를 만들지 못했어요. ${message}`));
    for (const entry of session.pending) if (!entry.up) entry.failed ||= message;
    for (const entry of session.pending) setUploadRetry(entry.file, () => {});
    if (edit === session && !session.busy) setEditorStatus(`사진을 올릴 일기를 만들지 못했어요. ${message} [저장]을 누르면 다시 올려요.`);
    return false;
  }
}
// ✕(보내는 중 취소)·칸의 [선택 취소]: 그 사진을 고른 칸에서 뺀다. 이미 올라간 사진이면 [저장] 때 일기에서도 뺀다.
function dropEntry(session, entry) {
  const at = session.pending.indexOf(entry);
  if (at < 0) return;
  session.pending.splice(at, 1); URL.revokeObjectURL(entry.url);
  if (entry.up) session.dropped.push(entry.up.drive_file_id);
  for (const job of uploadJobs()) if (job.file === entry.file && (job.phase === 'sending' || job.phase === 'failed')) job.cancel();
  if (entry.failed && session.failNote) tellFailed(session); // 못 올린 사진을 뺐으면 아래 한 줄도 남은 것만
  if (edit === session && !editor.hidden) renderEditor(session.busy ? '저장하는 중…' : '');
}
// 저장하지 않고 닫은 창: 보내는 중인 사진은 멈추고(다 보낸 뒤 마무리 중인 것은 끝까지 기다림), 끝나면 올린 사진을 일기에서 뺀다.
function discardSession(session) {
  session.discarded = true; session.failNote?.close(); session.failNote = null;
  // 편집기는 이미 닫혔다: 기다리던 글 안 사진은 넣지 않고 끝낸다(알리지 않음).
  // 지금 보내는 중인 사진(session.current)은 고른 칸에 남긴다: 다 보낸 뒤 마무리 중이면 서버가 받아 일기에 붙으므로, 끝난 뒤 discardUploads가
  // 그 Drive ID로 다시 뺀다(칸에서 먼저 빼면 붙은 사진이 일기에 남았다 — CIFIX, diary-body-photo '저장하지 않고 닫으면' 시험).
  for (const entry of session.pending.filter(item => item.body && !item.up)) {
    const gone = Object.assign(new Error(''), {code:'session_changed'});
    if (entry === session.current) { entry.reject?.(gone); entry.resolve = entry.reject = null; } else settleBody(session, entry, gone);
  }
  for (const job of uploadJobs()) if (session.pending.some(entry => entry.file === job.file) && (job.phase === 'sending' || job.phase === 'failed')) job.cancel();
  if (!session.pump) void discardUploads(session);
}
async function discardUploads(session) {
  if (session.keepUploads || session.owner !== ownerScope(rt)) return;
  const ids = [...sessionIds(session)];
  if (!session.createdHere && !ids.length) return;
  try {
    if (session.createdHere) {
      // 이 창에서 사진을 붙들려고 만든 일기(글은 아직 저장 전): 일기째 지운다(사진은 Drive 휴지통, 기존 note-delete 길).
      const result = await deleteNoteOriginal(session.row.id, {rt, confirmed:true});
      if (!['deleted', 'missing'].includes(result?.status)) throw new Error('delete');
      if (rows.get(session.day)?.id === session.row.id) { rows.delete(session.day); markDirty(); renderMonth(); }
      return;
    }
    const fresh = await readDiaryById(session.row.id, rt);
    const there = ids.filter(id => (fresh?.attachments || []).some(file => file.drive_file_id === id));
    if (!fresh || !there.length) return;
    const row = await removeDiaryPhotos(fresh, there, rt);
    if (session.owner !== ownerScope(rt)) return;
    rows.set(row.journal_day, row); markDirty(); renderMonth();
    void pruneDiaryPhotos(there, {rt});
  } catch {
    if (session.owner === ownerScope(rt)) notifySmall(`${shortDay(session.day)} 일기에 올리던 사진을 다시 빼지 못했어요. 일기를 열어 확인해 주세요.`, {error:true});
  }
}
// 뒤로가기(fromBack)는 라우터가 준 ask로 묻는다(UI-알림창정리 S61-31: 공용 작은 확인창, [닫기]면 다시 뒤로). [닫기] 버튼은 askCloseEditor가 묻는다.
const CLOSE_TEXT = '쓰던 일기를 저장하지 않고 닫을까요?';
function closeEditor({fromBack = false, force = false, ask = null} = {}) {
  if (!edit) return true;
  if (edit.busy) return false;
  if (!force && dirty() && !ask?.(CLOSE_TEXT)) return false;
  const session = edit;
  void session.keep?.end(); // 저장했거나 닫았다: 맡긴 글을 지운다
  releasePending(); dropField(); edit = null; if (!session.behind) discardSession(session); editor.hidden = true; editor.replaceChildren(); markDirty();
  cal.hidden = false; renderList(); renderOdPanel(); $('[data-diary-new]').hidden = false; $('.diary-head').hidden = false; status.hidden = false;
  const opened = editLayer; editLayer = null; if (!fromBack) opened?.close();
  if (selected) renderDetail();
  return true;
}
async function askCloseEditor(anchor) {
  if (!edit || edit.busy) return;
  const open = edit;
  if (dirty() && !await askConfirm(anchor, {text:CLOSE_TEXT, ok:'닫기', danger:true})) return;
  // 묻는 동안 저장이 시작됐거나 다른 일기로 바뀌었으면 닫지 않는다.
  if (edit !== open || edit.busy) return;
  closeEditor({force:true});
}
// 고른 사진의 원본 식별값 {올라간 파일 id: 'phone:…'}. 일기에 적어 두면 사진 고르기 창이 '넣음'으로 보인다.
const originsOf = list => Object.fromEntries(list.filter(entry => entry.up && entry.origin).map(entry => [entry.up.drive_file_id, entry.origin]));
// 사진 단추: 앱 안 사진 고르기 창(photo-pick.js, 그날 사진부터)을 연다. 사진 화면이 없는 계정·가져올 곳이 없을 때는 전처럼 기본 창.
async function choosePhotos(button) {
  if (!picksInApp(rt, {drive:odRead && !od.failed ? !!(od.connected && od.folder) : null})) { editor.querySelector('[data-diary-input]')?.click(); return; }
  const session = edit;
  let got;
  try { got = await import('./diary-photo-pick.js').then(m => m.pickForDiary({session, day:session.toDay || session.day, room:DIARY_MAX_PHOTOS - usedSlots(session), trigger:button, rt})); }
  catch { if (edit === session) setEditorStatus('사진 선택 창을 열지 못했어요. 다시 눌러 주세요.'); return; }
  if (!got || edit !== session || session.busy) return;
  session.pending.push(...got.entries.slice(0, Math.max(0, DIARY_MAX_PHOTOS - usedSlots(session))));
  if (got.files.length) return pick(got.files);
  renderEditor(); pumpUploads(session);
}
async function pick(files) {
  const open = edit;
  // UPLOAD-올리기안됨: a photo from the phone app can come with an empty type; splitPictures also looks at the name and first bytes.
  const {pictures:images} = await splitPictures(files);
  if (!edit || edit !== open) return;
  const room = Math.max(0, DIARY_MAX_PHOTOS - usedSlots(edit));
  const skipped = files.length - images.length;
  const taken = images.slice(0, room);
  edit.pending.push(...taken.map(file => ({file, url:URL.createObjectURL(file), comment:'', up:null, failed:'', photo:null})));
  const notes = [];
  if (images.length > room) notes.push(`일기 사진은 ${DIARY_MAX_PHOTOS}장까지예요. ${images.length - room}장은 넣지 않았어요.`);
  if (skipped) notes.push(`사진이 아닌 파일 ${skipped}개는 넣지 않았어요.`);
  renderEditor(notes.join(' '));
  // S52-21: 고르자마자 올린다.
  if (taken.length) pumpUploads(edit);
}
async function changeDay(day) {
  if (edit?.createdHere && day) return moveMadeDay(day);
  if (edit?.row && !edit.createdHere) return pickDay(day);
  if (!edit || edit.row || !day) return;
  edit.day = day;
  let existing = rows.get(day) || null;
  if (!existing) { try { existing = await readDiaryDay(day, rt); } catch { existing = null; } }
  if (!edit || edit.day !== day) return;
  if (existing) adoptExisting(existing, '이 날 일기가 이미 있어 수정으로 열었어요.');
}
// ── DIARY-날짜바꾸기(요청 5190): 저장한 일기의 날짜 ──
// [수정] 창에서 고른 날짜(edit.toDay)는 [저장]할 때 글과 함께 한 번에 쓴다. [취소]·닫기면 아무것도 바뀌지 않는다. 기록은 같은 행이라 글 모양·사진·코멘트·
// 📌·★·이어진 기록이 따라가고, 습관 줄·그날 줄은 날짜에 속한 것이라 남는다. 그 날에 이미 있으면 덮지도 합치지도 않고 알린 뒤 고르기 전 날짜로 되돌린다
// (사진을 다른 기록으로 옮기는 서버 길과 일기 휴지통이 없다). 다른 기기에서 먼저 생긴 것은 서버의 하루 한 건 열쇠가 막는다.
const DAY_TAKEN = '그 날은 이미 일기가 있어요.';
const showDate = value => { const input = editor.querySelector('[data-diary-date]'); if (input && input.value !== value) input.value = value; };
// 그 날에 다른 일기가 있는가. 삭제 알림이 떠 있는 기록은 없는 것으로 본다. 못 읽으면 없음으로 두고 [저장] 때 서버가 가른다.
async function dayHasOther(id, day) {
  let there; try { there = await readDiaryDay(day, rt); } catch { there = null; }
  return !!there && there.id !== id && there.id !== pendingDelete?.row.id;
}
async function pickDay(day) {
  const session = edit;
  if (!session?.row || session.createdHere) return; // 이어 쓸 글에 날짜가 있어도 그 기록이 없어졌으면(새 글 창) 옮길 것이 없다
  if (!day) return showDate(session.toDay || session.day);
  session.toDay = day === session.day ? null : day; showDate(day); session.keep?.touch();
  if (!session.toDay) { session.freeDay = null; return; }
  const taken = await dayHasOther(session.row.id, day);
  if (edit !== session || session.busy || session.toDay !== day) return;
  if (!taken) { session.freeDay = day; return; }
  session.toDay = session.freeDay; showDate(session.toDay || session.day); session.keep?.touch();
  notifySmall(DAY_TAKEN);
}
// 날짜가 바뀐 기록을 이미 읽어 둔 곳에 맞춘다: 이 화면의 달·목록·앞으로 가기, 다른 화면(홈 '오늘 한 일'·'오늘 사진', 돌아보기 펼친 날).
function movedRow(row, from) {
  const to = row.journal_day;
  if (rows.get(from)?.id === row.id) rows.delete(from);
  if (monthOf(to) === loadedMonth) rows.set(to, row);
  if (layerDay === from) layerDay = to;
  if (lastListDay === from) lastListDay = to;
  listView.moveRow(row); markDirty();
  for (const [day, now] of [[from, null], [to, row]]) window.dispatchEvent(new CustomEvent('kptu:day-lines-changed', {detail:{day, row:now, moved:true}}));
}
// 다른 달로 옮기면 올린 사진의 별표 날짜도(같은 달이면 읽는 자리가 같다).
async function movedStars(row, from) {
  if (monthOf(from) === monthOf(row.journal_day)) return;
  if (!await moveUploadStars((row.attachments || []).map(file => file.drive_file_id), row.journal_day, rt)) notifySmall('사진 별표를 모두 옮기지 못했어요. 사진을 열어 별표를 확인해 주세요.', {error:true});
}
async function showDay(day) {
  if (monthOf(day) !== monthKey()) { const [y, m] = day.split('-').map(Number); cursor = {year:y, month:m - 1}; loadedMonth = ''; await loadMonth(); } else renderMonth();
  selectDay(day);
}
function tellMoved(id, from, to) {
  const scope = owner;
  notifySmall(`일기를 ${shortDay(to)}로 옮겼어요.`, {undo:async () => {
    if (scope !== ownerScope(rt)) return {silent:true};
    if (edit) return {status:'failed', message:'일기를 쓰는 중이라 되돌리지 않았어요. 창을 닫고 날짜를 다시 바꿔 주세요.'};
    let row;
    try { row = await returnDiaryDay(id, {from, to}, rt); }
    catch (error) { return {status:'failed', message:error?.code === 'diary_exists' ? `${shortDay(from)}에 일기가 생겨 되돌리지 않았어요.` : ''}; }
    if (!row) return {status:'conflict'};
    if (scope !== ownerScope(rt)) return {silent:true};
    movedRow(row, to); await movedStars(row, to);
    if (edit || scope !== ownerScope(rt)) return true;
    if (selected === to && window.KPTURouter?.current === 'diary') await showDay(from); else renderMonth();
    return true;
  }});
}
// S52-21: 이 창에서 사진을 붙들려고 만든 일기는 고른 날짜를 따라간다(그 날 일기가 이미 있으면 바꾸지 않음).
async function moveMadeDay(day) {
  const session = edit, input = editor.querySelector('[data-diary-date]');
  if (day === session.day) return;
  const back = message => { if (edit !== session) return; if (input) input.value = session.day; setEditorStatus(message); };
  if (session.pump || session.busy) return back('사진을 다 올린 뒤 날짜를 바꿔 주세요.');
  try {
    const fresh = await readDiaryById(session.row.id, rt);
    if (!fresh) throw new Error('일기를 다시 불러오지 못했어요. 닫고 다시 열어 주세요.');
    const moved = await moveDiaryDay(fresh, day, rt);
    if (edit !== session) return;
    session.row = moved; session.day = moved.journal_day; session.keep?.touch();
    setEditorStatus('');
  } catch (error) { back(error?.message && !error.status ? error.message : '날짜를 바꾸지 못했어요. 다시 시도해 주세요.'); }
}
// A typed text is kept: appended below the day's saved text.
function adoptExisting(row, message) {
  const typedValue = edit.field?.getValue() || null, typedText = (edit.field?.getText() || '').trim();
  const saved = diaryStartDoc(row), savedText = diaryText(row).trim();
  edit.row = row; edit.day = row.journal_day; edit.adopted = true; edit.startDoc = saved; edit.comments = photoComments(row); edit.startComments = photoComments(row);
  edit.baseRaw = row.raw_text; edit.baseDoc = row.doc ?? null; edit.hadRow = true;
  rows.set(row.journal_day, row);
  renderEditor(message);
  const merged = typedText && typedText !== savedText ? joinDiaryDocs(saved, typedValue) : null;
  if (edit.field) {
    edit.field.setValue(saved); edit.baseJson = JSON.stringify(edit.field.getValue());
    if (merged) edit.field.setValue(merged);
  } else if (merged) edit.pendingMerge = merged;
}
async function save() {
  if (!edit || edit.busy) return;
  // [저장] pressed while the editor is still loading waits for it (a text field that is not there yet can not be saved from).
  if (!edit.field) { const session = edit; await session.mounting; if (edit !== session || !edit.field) return edit && setEditorStatus('수정 화면을 불러오지 못했어요. 닫고 다시 열어 주세요.'); }
  const text = edit.field.getText(), going = edit.field.pendingCount?.() || 0;
  try { validateDiaryText(text); const bad = diaryDocError(diaryDocToStore(edit.field.getValue(), text)); if (bad) throw new Error(bad); cleanComments(edit.comments, keptPhotos()); edit.pending.forEach(entry => cleanComments({x:entry.comment}, [{drive_file_id:'x'}])); } catch (error) { return setEditorStatus(error.message); }
  if (!text.trim() && !edit.pending.length && !keptPhotos().length && !edit.inlined.size && !going) return setEditorStatus('사진이나 글을 넣어 주세요.');
  const session = edit, run = owner, mine = () => run === ownerScope(rt) && edit === session;
  session.busy = true;
  // 요청 3665 ②(노트와 같은 길 S87-05): 아직 올라가는 글 안 사진은 기다리지 않는다 — 그 자리를 '올리는 중' 사진 자리(image.wait)로 글과 함께 저장하고,
  // 창을 닫은 뒤 뒤 줄(diaryWait)이 같은 일기로 올려 자리를 채운다. 아직 시작 안 한 사진은 편집기가 더 보내지 않는다(holdBack).
  const handOff = going > 0;
  let handed = [];
  try {
    // BIZ-저장먼저닫기 3차(S59-18) + 요청 3665 ②: 사진은 고를 때 이미 올라가고 있다. [저장]은 사진을 기다리지 않는다 — 다음 사진은 멈추고(hold),
    // 지금 보내는 한 장도 기다리지 않고 글·코멘트를 저장한다(그 한 장의 서버 저장과 겹쳐 일기 판이 옮겨지면 글이 그대로인 것을 확인하고 다시 저장).
    // 저장되면 창을 닫고 남은 사진(못 올린 것은 한 번 더)은 그 일기로 뒤에서 이어 올린다(sendBehind). 글 저장이 실패하면 창은 그대로이고 사진은 창에서 이어 올린다.
    session.hold = true;
    if (handOff) session.field.holdBack();
    const value = session.field.getValue(handOff ? {waiting:true} : undefined), changed = textChanged() || handOff;
    if (handOff) handed = session.field.takePending();
    const handedFiles = new Set(handed.map(item => item.file));
    renderEditor('저장하는 중…');
    // 첫 사진 차례에 그 날 일기를 만드는 중이면 그것만 기다린다(같은 날 일기를 둘 만들지 않게). 사진을 보내는 중이면 기다리지 않는다.
    if (session.pump && !session.row) { await session.pump; if (!mine()) return; }
    let day = session.day, created = session.createdHere;
    if (!session.row) {
      try { session.row = await createDiary({day, text, doc:value}, rt); created = true; }
      catch (error) {
        if (error?.code !== 'diary_exists') throw error;
        const existing = await readDiaryDay(day, rt);
        session.busy = false; session.hold = false; if (handOff) session.field?.releaseHold?.();
        if (existing && mine()) { adoptExisting(existing, error.message); pumpUploads(session); return; }
        throw error;
      }
    }
    let fresh = null, textDone = false;
    const savedUp = new Set();
    for (let turn = 0; ; turn++) {
      try {
        // DIARY-날짜바꾸기: 번호로 읽는다 — 다른 기기에서 날짜를 바꿨으면 그 날짜의 그 기록에 저장한다(옛 날짜에 되살리지 않음).
        fresh = session.row ? await readDiaryById(session.row.id, rt) : null;
        if (!mine()) return;
        if (!fresh && session.row && !created) throw new Error('이 일기는 다른 곳에서 삭제됐어요. 쓴 글을 복사해 두고 닫아 주세요.');
        if (fresh && fresh.journal_day !== day && fresh.journal_day !== session.toDay) { if (rows.get(day)?.id === fresh.id) rows.delete(day); day = session.day = fresh.journal_day; }
        const to = fresh && session.toDay && session.toDay !== fresh.journal_day ? session.toDay : '';
        if (to) {
          if (pendingDelete?.row.journal_day === to) await commitDiaryDelete(pendingDelete); // 방금 삭제한 날로 옮긴다: 미뤄 둔 삭제를 먼저 끝낸다
          if (await dayHasOther(fresh.id, to)) throw Object.assign(new Error(DAY_TAKEN), {code:'diary_exists'});
          if (!mine()) return;
        }
        // 올렸다가 ✕로 뺀 사진은 이제 일기에서도 뺀다(Drive 원본은 휴지통으로).
        // S67-20: 글에서 지운 글 안 사진(이 창에서 넣은 것, 전에 저장된 것)도 같이 뺀다 — 그날 사진으로 남지 않게.
        // 요청 3665 ②: 넘겨 받은 사진(저장하는 사이 올라갔어도 글에는 '올리는 중' 자리)은 빼지 않는다 — 뒤 줄이 그 자리를 채운다.
        const inText = docPhotoIds(value);
        const bodyGone = [...new Set([...session.pending.filter(entry => entry.body && entry.up && !handedFiles.has(entry.file)).map(entry => entry.up.drive_file_id), ...(fresh ? bodyPhotoIds(fresh) : []), ...session.inlined])].filter(id => !inText.has(id));
        session.dropped = [...new Set([...session.dropped, ...bodyGone])];
        const out = session.dropped.filter(id => (fresh?.attachments || []).some(file => file.drive_file_id === id));
        if (fresh && out.length) {
          const left = (fresh.attachments || []).filter(file => !out.includes(file.drive_file_id));
          if (!left.length && !text.trim() && created && !handed.length) { await deleteNoteOriginal(fresh.id, {rt, confirmed:true}); fresh = null; session.row = null; }
          else fresh = await removeDiaryPhotos(fresh, out, rt);
          void pruneDiaryPhotos(out, {rt});
        }
        session.dropped = []; session.inlined = new Set();
        if (!mine()) return;
        // 이 창에서 고친 코멘트만 바꾼다(그사이 다른 기기에서 쓴 코멘트는 그대로).
        const live = cleanLive(), comments = fresh ? photoComments(fresh) : {};
        for (const key of new Set([...Object.keys(live), ...Object.keys(session.startComments)])) if ((live[key] || '') !== (session.startComments[key] || '')) { if (live[key]) comments[key] = live[key]; else delete comments[key]; }
        savedUp.clear();
        for (const entry of session.pending) { if (!entry.up || entry.body) continue; savedUp.add(entry); const line = String(entry.comment ?? '').replace(/\s+/g, ' ').trim(); if (line) comments[entry.up.drive_file_id] = line; }
        const desired = text.trim() ? text : '';
        if (fresh && created && !fresh.attachments?.length && !desired && !session.pending.some(entry => !entry.up) && !handed.length) {
          // Nothing could be attached to a photo-only day: remove the empty row again (사진이 아직 뒤에서 올라갈 차례면 그 일기에 붙이므로 남긴다).
          await dropEmptyDiary(fresh, rt).catch(() => {});
          fresh = null; session.row = null;
        } else if (!textDone && fresh && (created ? fresh.raw_text !== desired || handOff : changed) && (desired || fresh.attachments?.length)) {
          // A diary that was there when the editor opened is written only while its text is still what the editor opened: a diary changed on
          // another device is refused, nothing is overwritten (the phone shows the newer one after closing).
          if (!created && session.hadRow && (fresh.raw_text !== session.baseRaw || JSON.stringify(fresh.doc ?? null) !== JSON.stringify(session.baseDoc ?? null))) {
            rows.set(fresh.journal_day, fresh);
            throw Object.assign(new Error('일기 글이 그사이 다른 곳에서 바뀌었어요. 쓴 글을 복사해 두고, 닫았다가 다시 열어 확인해 주세요.'), {code:'note_changed', other:true});
          }
          fresh = await saveDiaryText(fresh, text, rt, {doc:value, strict:true, day:to || undefined});
          textDone = true; session.baseRaw = fresh.raw_text; session.baseDoc = fresh.doc ?? null;
        }
        if (to && fresh && fresh.journal_day !== to) fresh = await moveDiaryDay(fresh, to, rt);
        if (fresh && fresh.journal_day !== day) { session.movedFrom ||= day; movedRow(fresh, day); day = session.day = fresh.journal_day; session.toDay = session.freeDay = null; }
        if (fresh) fresh = await saveDiaryComments(fresh, comments, rt, {strict:true});
        if (fresh) fresh = await saveDiaryOrigins(fresh, originsOf([...savedUp]), rt);
        break;
      } catch (error) {
        // 요청 3665 ②: 글은 그대로인데 판만 옮겨졌으면(기다리지 않은 사진이 그사이 저장됨) 다시 읽어 저장한다(최대 3번). 다른 곳에서 글이 바뀐 것은 멈춘다.
        if (error?.code !== 'note_changed' || error.other || turn >= 2 || !mine()) throw error;
      }
    }
    if (!mine()) return;
    const from = session.movedFrom !== day && fresh ? session.movedFrom : null;
    if (from) { await movedStars(fresh, from); if (!mine()) return; if (selected) selected = day; }
    // 올라간 사진은 이제 일기의 사진이다(창을 닫아도 빼지 않음). 못 올린 사진만 고른 칸에 남는다.
    // 저장하는 사이 올라간 사진(코멘트를 아직 못 씀)은 뒤 줄에 남겨 코멘트를 쓴다(finishBehind).
    const late = session.pending.filter(entry => entry.up && !entry.body && !savedUp.has(entry));
    session.pending = session.pending.filter(entry => { if (!entry.up || late.includes(entry)) return true; URL.revokeObjectURL(entry.url); return false; });
    for (const entry of late) entry.behind = true;
    session.createdHere = false;
    if (fresh) { rows.set(day, fresh); session.row = fresh; session.baseRaw = fresh.raw_text; session.baseDoc = fresh.doc ?? null; session.hadRow = true; session.baseJson = JSON.stringify(value); session.comments = photoComments(fresh); session.startComments = photoComments(fresh); } else rows.delete(day);
    session.busy = false;
    if (session.onSaved && text.trim()) { const done = session.onSaved; session.onSaved = null; try { done(); } catch { /* 제안 지우기는 다음에 */ } }
    // 아직 올라가지 않은 사진(못 올린 것·지금 가는 한 장 포함)은 창을 닫은 뒤 그 일기로 뒤에서 이어 올린다. 글 안 사진은 뒤 줄(diaryWait)이 맡는다.
    const left = session.pending.filter(entry => !entry.up && !entry.body);
    if (left.length || late.length || handed.length) sendBehind(session, left); else session.hold = false;
    if (handed.length && session.row) { waitSessions.set(session.row.id, session); void diaryWait.add(session.row.id, handed); }
    closeEditor({force:true});
    await showDay(day);
    if (from) tellMoved(fresh.id, from, day);
    status.textContent = handed.length ? `일기를 저장했어요. 글 안 사진 ${handed.length}장은 뒤에서 올려요.` : '일기를 저장했어요.';
  } catch (error) {
    session.hold = false;
    if (edit !== session) return;
    session.busy = false;
    if (handOff) session.field?.releaseHold?.();
    pumpUploads(session);
    if (error?.code === 'diary_exists' && session.toDay) { session.toDay = session.freeDay = null; session.keep?.touch(); renderEditor(); notifySmall(DAY_TAKEN); return; }
    renderEditor(error?.status === 401 ? '로그인이 필요해요. 다시 로그인한 뒤 저장해 주세요.' : error?.message && !error.status ? error.message : '일기를 저장하지 못했어요. 다시 시도해 주세요.');
  }
}
// ── 요청 3665 ②: [저장] 뒤 글 안 사진의 뒤 줄 — 노트와 같은 공용 줄(note-wait-photos.js createWaitLine) ──
// 올림은 그 창의 사진 줄(queueBody — 한 장씩, 다른 사진과 같은 줄)로 가고, 다 올라가면 일기 글의 '올리는 중' 자리를 한 번에 채운다(읽은 판 그대로일 때만, 겹치면 다시 읽어).
// 메모리뿐(기기 저장 없음): 새로 고침하면 끊기고 자리는 '올리지 못한 사진'으로 남아 수정에서 [다시 올리기]·[지우기]로 정리한다.
const waitSessions = new Map(); // 일기 id → 그 글을 저장한 창(그 창의 사진 줄로 올린다)
async function fillDiaryWait(id, done) {
  const session = waitSessions.get(id);
  if (!session) return;
  for (let turn = 0; turn < 4; turn++) {
    const row = await readDiaryById(id, rt);
    if (!row || !row.doc) return;
    const out = fillWaitPhotos(row.doc, done);
    if (!out.changed) return;
    // 글자 사본(raw_text)도 채운 글에서 다시 만든다 — [저장] 때는 '올리는 중' 자리라 '[사진]' 표시가 없었다(노트 fillWaitInNote와 같음).
    // 표시를 더해 글자 수 한도를 넘으면 사본은 그대로 두고 사진만 채운다(사진을 잃지 않게).
    let text = toPlain(out.value);
    try { validateDiaryText(text); } catch { text = row.raw_text; }
    try {
      const saved = await saveDiaryText(row, text, rt, {doc:out.value, strict:true});
      if (session.owner !== ownerScope(rt)) return;
      rows.set(saved.journal_day, saved); markDirty();
      if (!edit) { renderMonth(); if (selected === saved.journal_day) renderDetail(); }
      return;
    } catch (error) { if (error?.code !== 'note_changed' || turn === 3) throw error; }
  }
}
const diaryWait = createWaitLine({
  upload:id => file => {
    const session = waitSessions.get(id);
    if (!session || session.owner !== ownerScope(rt)) return Promise.reject(Object.assign(new Error('계정이 바뀌어 사진을 올리지 못했어요.'), {code:'session_changed'}));
    return queueBody(session, file, {behind:true});
  },
  fill:fillDiaryWait, scope:() => ownerScope(rt)});
// 읽기 화면의 사진 자리 글자: 올리는 중이면 '올리는 중', 아니면(못 올렸거나 새로 고침으로 끊김) '올리지 못한 사진'(노트 paintWaits와 같은 말).
function paintDiaryWaits() {
  if (edit) return;
  for (const place of detail.querySelectorAll('[data-diary-text-view] [data-ed-wait]')) { const mark = place.querySelector('.ed-photo-mark'); if (mark) mark.textContent = diaryWait.state(place.dataset.edWait) === 'going' ? '사진 올리는 중…' : '올리지 못한 사진'; }
}
diaryWait.subscribe(paintDiaryWaits);
window.addEventListener('kptu:before-reload', event => { if (event?.detail && diaryWait.any()) event.detail.otherDraft = true; });
const pruneNote = pruned => !pruned ? '사진을 뺐어요. Drive 원본은 나중에 정리해요.'
  : pruned.trashed ? '사진을 뺐어요. Drive 원본은 휴지통으로 보냈어요.'
  : pruned.kept ? '사진을 뺐어요. 다른 기록이 같은 파일을 쓰고 있어 Drive 원본은 남겨요.' : '사진을 뺐어요. Drive 원본은 나중에 정리해요.';
async function removePhoto(fileId, anchor) {
  if (!edit?.row || edit.busy) return;
  const open = edit, day = edit.row;
  if (!await askConfirm(anchor, {text:'이 사진을 일기에서 뺄까요?', note:'Drive 원본은 휴지통으로 보내요(30일 안에 복구 가능).', ok:'빼기', danger:true})) return;
  if (edit !== open || edit.row !== day || edit.busy) return;
  edit.busy = true; renderEditor('사진을 빼는 중…');
  let row;
  try {
    // S52-21: 고른 사진을 올리는 중이면 다 올린 뒤 뺀다(같은 일기에 두 쓰기가 겹치지 않게). 올린 뒤라 일기를 다시 읽어 쓴다.
    while (open.pump) await open.pump;
    if (edit !== open) return;
    const fresh = open.pending.some(entry => entry.up) || open.dropped.length ? await readDiaryById(open.row.id, rt) : open.row;
    if (edit !== open) return;
    if (!fresh) throw new Error('일기를 다시 불러오지 못했어요. 닫고 다시 열어 주세요.');
    row = await removeDiaryPhoto(fresh, fileId, rt);
  } catch (error) {
    edit.busy = false; return renderEditor(error?.message && !error.status ? error.message : '사진을 빼지 못했어요. 다시 시도해 주세요.');
  }
  if (edit !== open) return;
  if (!open.createdHere) rows.set(row.journal_day, row);
  edit.row = row;
  delete edit.comments[fileId]; delete edit.startComments[fileId];
  renderMonth();
  // The photo is out of the day for good now; its Drive original goes to the Drive trash (best effort, never throws).
  const pruned = await pruneDiaryPhotos([fileId], {rt});
  if (!edit) return;
  edit.busy = false; renderEditor(pruneNote(pruned));
}
// UI-버튼통일 ①(2026-10-28 19:16, 08:28 지우기 방식과 같게): [일기 지우기](쓰기 창 ⋯ 안·날짜 칸)는 묻지 않고 바로 화면에서 빼고
// 위쪽 작은 알림 '일기를 지웠어요 · [되돌리기]'(공용 offerUndoNotice, PC Ctrl+Z 포함)를 띄운다. 일기는 하루 1행이라 서버 휴지통 대상이 아니므로
// 실제 지우기(note-delete — 사진은 Drive 휴지통)는 알림이 닫힐 때(삭제 알림 5초, 올려 두면 멈춤·다른 알림이 뜨면 바로) 보낸다. [되돌리기]면 아무것도 보내지 않는다.
// 알림이 떠 있는 동안 페이지를 닫으면 보내지 못해 일기는 남는다(잃는 쪽이 아니라 남는 쪽). 서버가 실패하면 그 날을 되살리고 알린다.
let pendingDelete = null;
const DIARY_DELETED = '일기를 삭제했어요.';
function restoreDiaryRow(row) {
  if (!rows.has(row.journal_day)) rows.set(row.journal_day, row);
  markDirty(); renderMonth();
}
async function commitDiaryDelete(job) {
  if (job.done || job.undone) return;
  // 로그인이 바뀌었으면 보내지 않는다(일기는 남음).
  if (job.owner !== ownerScope(rt)) { job.undone = true; clearInterval(job.watch); window.removeEventListener('pagehide', job.leave); if (pendingDelete === job) pendingDelete = null; return; }
  job.done = true; clearInterval(job.watch); window.removeEventListener('pagehide', job.leave);
  if (pendingDelete === job) pendingDelete = null;
  const result = await deleteNoteOriginal(job.row.id, {rt, confirmed:true});
  tags.stale();
  if (job.owner !== ownerScope(rt) || ['deleted', 'missing', 'stale'].includes(result.status)) return;
  restoreDiaryRow(job.row);
  notifySmall(`${shortDay(job.row.journal_day)} 일기를 삭제하지 못해 되살렸어요. ${String(result.message || '').replace(/업데이트/g, '일기')}`.trim(), {error:true});
}
// [⋯] 작은 목록: 쓰기 창 머리줄 안에 붙어 열린다. 바깥을 누르거나 Esc면 닫힌다.
// S47-18: 열려 있을 때 뒤로가기 = 메뉴만 닫기(공용 작은 메뉴 겹 KPTUMenuLayer, details-menu-back.js). 쓰기 창은 그대로.
// UI-우클릭빈곳전수 ①: 일기 상세 전체의 ⋯(data-ctx="area") — PC 우클릭은 공용 context-menu.js가 이 메뉴를 커서 자리에 연다.
// 항목은 아래 단추와 같은 일([수정]·[그날 사진 크게 보기]·[일기 삭제]); 아래 [수정][일기 삭제] 단추는 그대로 둔다.
function detailMenuHtml() {
  return `<span class="diary-head-menu-wrap"><button type="button" class="icon-btn diary-head-more" data-diary-head-more data-ctx="area" aria-haspopup="true" aria-expanded="false" aria-controls="diaryDetailMenu" aria-label="이 날 일기 메뉴"><span class="more-dots" aria-hidden="true">⋯</span></button><span id="diaryDetailMenu" class="diary-lv-menu diary-head-menu" role="group" aria-label="이 날 일기 메뉴" data-diary-head-menu hidden></span></span>`;
}
// STAB-메뉴닫힘(흔들림 묶음 B, 이슈 4866): 그날 ⋯ 메뉴가 열린 채 늦게 온 자료(별표·원드라이브 사진·다시 읽은 달)로 renderDetail이 다시 그리면
// 머리줄이 새로 그려져 열린 메뉴가 사라졌다(우클릭으로 연 메뉴가 보인 뒤 없어짐). 같은 날을 다시 그리는 동안은 ⋯와 메뉴 칸(같은 노드 —
// 누른 자리 고정·바깥 닫기 지킴이 등록 그대로)을 새 머리줄로 옮기고, 항목만 지금 자료로 맞춘다(fillDetailMenu). 다른 날이거나 ⋯가 없어지면 닫는다.
// 다시 그리기 전에 부르고, 돌려준 put()은 새 머리줄을 그린 뒤, refocus()는 항목을 맞춘 뒤 부른다.
function keepHeadMenu(hasMore) {
  const open = detail.querySelector('[data-diary-head-menu]:not([hidden])');
  const wrap = open && hasMore && headMenuDay === selected ? open.parentElement : null;
  const focus = wrap?.contains(document.activeElement) ? document.activeElement : null;
  if (open && !wrap) toggleEditorMenu(open.previousElementSibling, false);
  return {
    put() { if (wrap) detail.querySelector('.diary-head-menu-wrap')?.replaceWith(wrap); },
    refocus() { if (focus) (focus.isConnected ? focus : wrap.querySelector('[data-diary-head-menu] button'))?.focus({preventScroll:true}); },
  };
}
// 메뉴 항목은 버튼 6가지 모양이 아니라 작은 메뉴(diary-lv-menu) 줄 모양이라 이름표 없이 만든다(쓰기 창 머리줄 메뉴와 같은 모양).
// 열린 메뉴를 다시 그릴 때(renderDetail이 옮겨 둔 메뉴) 항목이 같으면 그대로 둔다(누르는 중인 단추·초점이 바뀌지 않게).
function fillDetailMenu(row, hasPhotos) {
  const menu = detail.querySelector('[data-diary-head-menu]'); if (!menu) return;
  const item = (label, mark, danger = false) => { const b = document.createElement('button'); b.type = 'button'; b.setAttribute(mark, ''); if (danger) b.className = 'diary-menu-danger'; b.textContent = label; return b; };
  const items = [item(row ? '수정' : '일기 쓰기', 'data-diary-menu-edit'), ...(hasPhotos ? [item('그날 사진 크게 보기', 'data-diary-view-photos')] : []), ...(row ? [item('일기 삭제', 'data-diary-menu-delete', true)] : [])];
  const now = [...menu.children];
  if (now.length === items.length && now.every((b, i) => b.outerHTML === items[i].outerHTML)) return;
  menu.replaceChildren(...items);
}
const HEAD_MENU = '[data-diary-head-menu]'; // 요청 3791 MU2-7: 쓰기 창 머리 ⋯(하나짜리 [일기 삭제])는 없앴다 — 창 아래 줄 [삭제]
function toggleEditorMenu(button, open = !button.nextElementSibling || button.nextElementSibling.hidden) {
  const menu = button.nextElementSibling;
  if (!menu?.matches?.(HEAD_MENU)) return;
  menu.hidden = !open; button.setAttribute('aria-expanded', String(open));
  headMenuDay = open ? selected : null;
  if (open) { menu.querySelector('button')?.focus({preventScroll:true}); window.KPTUMenuLayer?.opened(menu, () => toggleEditorMenu(button, false)); }
  else window.KPTUMenuLayer?.closed(menu);
}
const openHeadMenu = () => detail?.querySelector?.('[data-diary-head-menu]:not([hidden])');
document.addEventListener('click', event => {
  const open = openHeadMenu();
  if (open && !open.parentElement.contains(event.target)) toggleEditorMenu(open.previousElementSibling, false);
}, true);
document.addEventListener('keydown', event => {
  const open = openHeadMenu();
  if (open && event.key === 'Escape') { event.preventDefault(); toggleEditorMenu(open.previousElementSibling, false); open.previousElementSibling?.focus({preventScroll:true}); }
});
async function removeDiary(row) {
  if (!row || edit?.busy) return;
  if (pendingDelete) await commitDiaryDelete(pendingDelete);
  const day = row.journal_day;
  rows.delete(day); listView.dropDay(day); listDirty = true;
  // S52-21: 이 창에서 올린 사진은 일기와 함께 지운다(따로 빼는 쓰기가 지우기와 겹치지 않게). [되돌리기]면 일기에 남는다.
  if (edit) { edit.keepUploads = true; closeEditor({force:true}); }
  closeDetail(); renderMonth();
  const job = {row, owner:ownerScope(rt), done:false, undone:false};
  pendingDelete = job;
  const box = offerUndoNotice({deleted:true, text:`${shortDay(day)} ${DIARY_DELETED}`, onUndo:async () => {
    if (job.done) return {status:'failed', message:'이미 삭제돼 되돌리지 못했어요.'};
    job.undone = true; clearInterval(job.watch); window.removeEventListener('pagehide', job.leave);
    if (pendingDelete === job) pendingDelete = null;
    if (job.owner !== ownerScope(rt)) return {status:'stale'};
    restoreDiaryRow(row);
    return {status:'restored', message:'일기를 되돌렸어요.'};
  }});
  if (!box) return commitDiaryDelete(job);
  job.leave = () => { void commitDiaryDelete(job); };
  window.addEventListener('pagehide', job.leave);
  job.watch = setInterval(() => { if (!box.isConnected) void commitDiaryDelete(job); }, 250);
}

root.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || !root.contains(button) || button.disabled) return;
  // 머리줄 ⋯ 메뉴의 항목을 고르면 메뉴부터 닫고 그 일을 한다.
  const headMenu = button.closest(HEAD_MENU); if (headMenu && !headMenu.hidden) toggleEditorMenu(headMenu.previousElementSibling, false);
  if (button.matches('[data-diary-tag-off]')) return tags.close();
  if (button.matches('[data-diary-view-photos]')) { if (shown.length) openViewer(0); return; }
  if (button.matches('[data-diary-menu-edit]')) return openEditor(selected);
  if (button.matches('[data-diary-menu-delete]')) return removeDiary(rows.get(selected));
  if (button.matches('[data-diary-day]')) return selected === button.dataset.diaryDay ? closeDetail() : selectDay(button.dataset.diaryDay);
  if (button.matches('[data-diary-list-day]')) return selectDay(button.dataset.diaryListDay, {focus:true});
  if (button.matches('[data-diary-view]')) return setView(button.dataset.diaryView);
  if (button.matches('[data-diary-lv-filter]')) { listView.setFilter(button.dataset.diaryLvFilter); return applyView(); }
  if (button.matches('[data-diary-prev]')) return moveMonth(-1);
  if (button.matches('[data-diary-next]')) return moveMonth(1);
  if (button.matches('[data-diary-today]')) return goToday();
  if (button.matches('[data-diary-retry]')) return loadMonth({force:true});
  // UI-일기손질 ③: the shared [+] writes the chosen day (edits it when it has one), or today when no day is chosen.
  if (button.matches('[data-diary-new]')) return openEditor(selected || todayKey());
  if (button.matches('[data-diary-detail-close]')) return closeDetail();
  if (button.matches('[data-diary-mind-open]')) { const line = mindShown[Number(button.dataset.diaryMindOpen)]; if (line) mindDay.openMindRecord(line.kind, line.ref).then(ok => { if (ok === false) diaryStatus('그 화면을 열지 못했어요. 다시 시도해 주세요.'); }).catch(() => diaryStatus('그 화면을 열지 못했어요. 다시 시도해 주세요.')); return; }
  if (button.matches('[data-diary-tab]')) return setDayTab(button.dataset.diaryTab === 'lines' ? 'lines' : 'text');
  if (button.matches('[data-diary-source]')) { source = button.dataset.diarySource; return renderDetail(); }
  if (button.matches('[data-photo-size]')) { if (changeCols(Number(button.dataset.photoSize))) sizeChanged(); return; }
  if (button.matches('[data-diary-more]')) { const key = `${selected}|${source}`; moreRows.set(key, (moreRows.get(key) || 0) + MORE_ROWS); fitGrid?.(); return; }
  if (button.matches('[data-diary-less]')) { moreRows.delete(`${selected}|${source}`); fitGrid?.(); return; }
  if (button.matches('[data-diary-open]')) return openViewer(Number(button.dataset.diaryOpen));
  if (button.matches('[data-od-link]')) return odLinkMenu.open(button);
  if (odSettings.click(button, odPanel)) return;
  if (button.matches('[data-diary-edit]')) return openEditor(selected);
  if (button.matches('[data-diary-head-more]')) return toggleEditorMenu(button);
  if (button.matches('[data-diary-delete]')) return removeDiary(edit ? edit.row : rows.get(selected));
  if (button.matches('[data-diary-editor-close]')) return askCloseEditor(button);
  if (button.matches('[data-diary-pick]')) return choosePhotos(button);
  if (button.matches('[data-diary-unpick]')) { const entry = edit.pending[Number(button.dataset.diaryUnpick)]; if (entry && !edit.busy) dropEntry(edit, entry); return; }
  if (button.matches('[data-diary-remove]')) return removePhoto(button.dataset.diaryRemove, button);
  if (button.matches('[data-diary-save]')) return save();
});
const openThumbMenu = target => { if (!edit || target.getAttribute('aria-disabled') === 'true') return; inlineMenuOf().open(target); };
root.addEventListener('click', event => { const target = event.target.closest?.('[data-diary-thumb-menu]'); if (target && edit && !event.target.closest('button')) openThumbMenu(target); });
root.addEventListener('keydown', event => { const target = event.target.closest?.('[data-diary-thumb-menu]'); if (target && event.target === target && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openThumbMenu(target); } });
root.addEventListener('input', event => {
  if (!edit) return;
  if (event.target.matches('[data-diary-comment]')) edit.comments[event.target.dataset.diaryComment] = event.target.value;
  else if (event.target.matches('[data-diary-pending-comment]')) { const entry = edit.pending[Number(event.target.dataset.diaryPendingComment)]; if (entry) entry.comment = event.target.value; }
});
root.addEventListener('change', event => {
  if (event.target.matches('[data-diary-input]')) { const files = [...event.target.files || []]; event.target.value = ''; if (files.length && edit) void pick(files); }
  if (event.target.matches('[data-diary-date]')) changeDay(event.target.value);
});

window.addEventListener('kptu:before-view-change', event => {
  if (window.KPTURouter?.current !== 'diary' || event.detail?.view === 'diary' || !edit) return;
  // S67-23: 다시 잠겨 잠금 화면이 이 화면을 가릴 때(hold)는 쓰던 글·고른 사진을 버리지도 묻지도 않는다 — PIN을 풀면 그대로 돌아온다.
  if (event.detail?.hold) return;
  // UI-알림창정리(S61-31): 라우터의 공용 작은 확인창으로 묻는다(event.detail.ask — [나가기]면 같은 이동을 다시 하고 그때 true).
  if (edit.busy) { event.preventDefault(); return; }
  if (dirty() && !event.detail.ask('쓰던 일기를 저장하지 않고 나갈까요?')) return;
  closeEditor({force:true, fromBack:true});
});
window.addEventListener('kptu:view-changed', event => {
  if (event.detail?.view === 'diary') return;
  // 잠금 화면 뒤로 숨는 동안 글 칸의 작은 상자(글자색·표 칸 메뉴)는 닫는다(화면 밖에 떠 있지 않게). 고치던 일기는 그대로 둔다.
  if (edit) { boxLayer = null; try { edit.field?.closeBoxes(); } catch { /* 편집기가 아직 없음 */ } }
  // The router forgets the left view's layers; drop ours with them.
  closeViewer({fromBack:true, restore:false});
  stopOdSync(); odSettings.drop(); renderOdPanel();
  dayLayer = null; editLayer = null;
  if (selected) closeDetail({fromBack:true});
  tags.leave();
  // 다른 화면에서 일기가 바뀌었을 수 있으니 목록은 다음에 돌아올 때 다시 읽는다.
  listView.hide(); markDirty();
});
window.addEventListener('kptu:session-changed', () => {
  if (owner === ownerScope(rt)) return;
  owner = ownerScope(rt); epoch++;
  odStopPrefetch(); odKeepForOwner(rt);
  closeViewer({fromBack:true, restore:false});
  stopOdSync(); odSyncState.done = false; od = {...OD_NONE}; odStatusFlight = null; odMonth = null; odRead = false; dayCover.reset(); odSettings.setOpen(false); odSettings.drop(); odMessage = ''; odFault = false; odShowChosen = null; starSet = new Set(); starsState = 'loading'; clearOdPhotoCache(); renderOdPanel();
  if (edit) { edit.keep?.stop(); releasePending(); dropField(); edit = null; editor.hidden = true; editor.replaceChildren(); cal.hidden = false; $('.diary-head').hidden = false; $('[data-diary-new]').hidden = false; status.hidden = false; }
  dayLines.reset(); dayTab = 'text'; tags.reset();
  editLayer = null; dayLayer = null; selected = null; sendWhere(null); detail.hidden = true; rows = new Map(); loadedMonth = ''; seenMonths.clear(); chosenView = null; lastListDay = null; listView.hide(); listView.reset(); renderMonth();
});
function enter() {
  // S67-23: 잠금을 풀고 돌아왔다 — 붙들어 둔 수정 창을 그대로 보인다(뒤로가기가 다시 이 창을 닫게 겹만 새로 연다).
  if (edit) {
    editLayer ||= window.KPTURouter?.layer?.open('diary-edit', {close:({ask} = {}) => closeEditor({fromBack:true, ask})}) || null;
    return;
  }
  const back = takeOdReturn();
  if (back) ensureOdStatus().then(() => odSettings.finishReturn(back));
  const placed = window.KPTURouter?.place?.('diary')?.day || '';
  const day = takeRequestedDay(rt) || (/^\d{4}-\d{2}-\d{2}$/.test(placed) ? placed : null);
  if (!day && /^\d{4}-\d{2}$/.test(placed)) {
    const [y, m] = placed.split('-').map(Number);
    if (m >= 1 && m <= 12 && (y !== cursor.year || m - 1 !== cursor.month)) { cursor = {year:y, month:m - 1}; closeDetail(); writePlace(); }
  }
  if (day) {
    const write = takeRequestedWrite(day, rt);
    const [y, m] = day.split('-').map(Number);
    if (y !== cursor.year || m - 1 !== cursor.month) { cursor = {year:y, month:m - 1}; closeDetail(); }
    // 그날 줄에서 다른 화면에 다녀왔으면 그 줄 자리로 간다(그 칸이 맞춘다) — 상세 머리로 끌어올리지 않는다.
    loadMonth().then(() => { selectDay(day, dayLines.returning(day) ? {scroll:'keep'} : {focus:true}); if (write) void openEditor(day, {line:write.line, onSaved:write.onSaved, resume:write.resume || null}); });
    return;
  }
  writePlace(); loadMonth({quiet:true});
}
window.KPTURouter?.on?.('diary', enter);
// 화면을 연 채 자정을 넘겼을 때(공용 onNewDay, new-day.js): '오늘'(그날 상세)·'이번 달'(달력)을 보던 화면만 새 오늘·새 달로 옮긴다. 고른 다른 날·다른 달·태그로 모아 보던 날은 그대로.
// 쓰는 중이면 글도 날짜도 그대로다 — 저장은 쓰던 날로 가고, 끝난 뒤에도 방금 쓴 그날을 보인다(달력의 오늘 표시만 맞춘다). 크게 보기·삭제 되돌리기 중이면 끝난 뒤에 옮긴다.
let wroteOn = '';
onNewDay((today, was) => {
  if (edit) { if (edit.day === was) wroteOn = was; return false; }
  if (photoStripOpen() || pendingDelete || detail.contains(document.activeElement?.closest?.('input,textarea') || null)) return false;
  const stay = wroteOn === was; wroteOn = '';
  const [y, m] = today.split('-').map(Number), here = window.KPTURouter?.current === 'diary', atMonth = monthKey() === monthOf(was) && monthOf(today) !== monthOf(was);
  if (here && selected === was && !stay && !tags.on?.days) { showOtherDay(today); return true; }
  if (!selected && atMonth && !stay) { keepMonth(); cursor = {year:y, month:m - 1}; if (here) { writePlace(); void loadMonth({seen:true}); } return true; }
  if (here) { renderMonth(); if (selected && dayTab === 'lines') renderDetail(); writePlace(); } // '그날 줄'의 [다음 날 ›]은 오늘까지만 눌린다
  return true;
});
window.KPTUDiary = {refresh:() => loadMonth({force:true}), enter, editing:() => !!edit};
if (window.KPTURouter?.current === 'diary') enter();
})();
