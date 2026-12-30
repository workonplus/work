import {APP_NAME} from './brand/brand.mjs';
import {waitHtml, waitInlineHtml, emptyHtml, failHtml} from './wait-state.js';
import {FOLDER_ROW_LABEL} from './folder-row-menu.mjs'; // V91-MU1 ③ 폴더 줄 ⋯ 한 표
import {createMemoSlots, memoSlotHtml} from './memo-thread.js'; // S69-95: 소식 원문 아래 메모 칸
// TG-방날짜묶기 4-가 (docs/design/tg-room-day-group.md 2절, 시안 mockups/tg-room-day-group.html): 텔레그램 소식 화면(?view=telegram, 사이드바 맨 아래).
// 이 모듈이 #telegramView의 유일한 renderer다. 머리줄 '텔레그램 소식' + "오늘 n개 중 중요한 m개 · 방 k곳" + 방 거르기, 고정 띠, 작은 가운데 날짜,
// 그 아래 "방 한 줄"(방 머리글자·방 이름·그날 내용 한 줄·소식 n·원문 n). 줄을 누르면 방 상세가 열린다(PC 오른쪽 2/3, 폰 router layer 한 칸):
// ← 방 이름 [텔레그램에서 열기], ‹ 날짜 ›(그 방의 앞뒤 날), 맨 위 요약 3~4줄(AI가 쓴 하루 요약, 없는 날은 소식 제목 모음), 그날 소식(시각·원문 n·⋯).
// 소식 줄은 눌러 원문을 펼치고 ⋯ 메뉴(고정·요약 복사·조직 연결·삭제)만 있다. 삭제는 휴지통(hidden_at, 자동으로 비우지 않음)이고 머리줄 ⋯ → 휴지통에서 되살린다.
// 읽기: DB 함수 app_feed_room_day_lines(14일씩) + 소유자 읽기 표(feed-data.js), 규칙은 tg-day-model.mjs. 소식 삭제·되살리기는 DB 함수 app_feed_set_state.
// 요청 5420(2026-12-29, docs/design/tg-ai-off.md): AI 정리는 더 만들지 않는다. 이미 만든 요약·소식이 있는 날은 전처럼 보이고, 없는 날(줄의 arch)은 수집함에서
//   방 줄에 그날 메시지 수·마지막 글 한 줄을, 연 방·날에 원문을 시간 차례로 보인다(tg-archive-store.js 읽기, tg-archive-model.mjs 규칙). AI 정리가 있는 날도 [대화 전체]로 원문을 이어 볼 수 있다.
// TG-발언자이름: 원문에 이름을 입히고([이름 붙이기]) 머리줄 ⋯ → '보낸 사람 이름'에서 관리한다(tg-sender-model.mjs, tg-sender-data.js). 방 색은 저장하지 않는다(feed-model.mjs roomTone).
import './enter-save.js';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {iconSvg} from './tree-icons.js';
import {createFeedHold} from './feed-hold.js';
import {mountSplitResize} from './split-resize.js';
import {followPane} from './follow-pane.js';
import {fitChipRows} from './chip-rows.js';
import {hhmm, dayLabel, telegramLines, telegramToday, telegramHeadText, roomTone, roomInitial, pinnedOf, missingTable, kstDay} from './feed-model.mjs';
import {readDays, readRaw, readOrganizations, setPinned, setFeedState, scopeOf, readRoomDayLines, readRoomDay, readRoomDays, readTitleRows, readPinnedItems, readTrashedItems,
  readFeedFolders, readFeedRooms, readTrashedDays, setRoom, setRoomDay, createFolder, renameFolder, deleteFolder, readSummaryEdits, editSummary, readLineMarks, readSeenDays, markRoomDaySeen, setRoomPin, setRoomNews, tgdg, readRoomLatestLine, readRoomFind} from './feed-data.js';
import {summaryCopyText} from './summary-copy-model.mjs';
import {copyButtonHtml, copySummary} from './summary-copy.js';
import {copyText} from './copy-text.js';
import {esc, newLinkBox, linkBoxHtml, openOrgPicker, saveLinkBox, orgName} from './feed-link.js';
import {askConfirm, notify} from './small-notice.js';
import {quickAct, freshRead} from './quick-act.js';
import {bindSelectZone} from './text-select-bar.js';
import {bindRowSwipe, EDIT, DELETE} from './row-swipe.js';
import {paintMarks, bindMarks, sourceMarks, markActions, loadHighlights, onHighlights, noteFromSelection, revealMark} from './text-highlights.js';
import {rawRows, cleanName, linkKey, dayShort, NAME_ERROR_TEXT, SENDER_FAIL_TEXT, MERGE_NOTE, MERGE_BOTH_KEYED} from './tg-sender-model.mjs';
import {createSenderStore} from './tg-sender-store.js';
import {setSenderName, mergeSenders, forgetSender, setSenderSelf} from './tg-sender-data.js';
import {lineOf, rdKey, splitRdKey, liveLines, groupLines, neighborDays, daysNeedingTitles, titleIndex, lineText, daySummary, openTarget, COPY_NOTE,
  firstWindow, olderWindow, reachedEnd, chunksOf, cleanFolderName, FOLDER_ERROR_TEXT, archivedRooms, withRoomState, pinnedRooms, withoutPinned, pinsWithoutLine,
  SWIPE_ACTIONS, ACTION_LABEL, LOAD_PLAN, SUMEDIT, SUMEDIT_TEXT, editMap, itemTarget, dayTarget, itemSummary, isItemEdited, applyLineEdit, dayEdit, cleanSummaryInput, cleanDayInput, dayPatch, sumEditErrorText, linesToText, rawFoldable, rawMoreKey} from './tg-day-model.mjs';
// TG-요청강조: 나한테 온 요청(챙길 것 후보의 ask_me 결과 재사용) 노란 띠·꼬리표와 [나한테 온 요청 n] 칸, 담당조직·일정 회색 꼬리표(tg-mark-model.mjs).
// TG-방고정(시안 A): 방 줄 메뉴 맨 위 [고정]/[고정 풀기]. 고정한 방은 날짜 줄 위 맨 위 칸에 📌와 함께 그 방의 가장 최근 날 한 줄로 늘 보이고 아래 날짜 묶음에는 다시 나오지 않는다.
//   고정·순서는 서버(app_feed_rooms.pinned_at, DB 함수 app_feed_room_pin)에만 둔다. 보관한 방은 고정에서 빠진다. 칸이 아직 없으면 [고정]을 감춘다.
// TG-안본것: 안 연 방·날은 이름 옆 작은 점, 연 것은 흐림, [안 본 것 n] 칸. '봤음'은 서버(app_feed_room_days.seen_at, DB 함수 app_feed_room_day_seen)에만 둔다.
import {askIndex, askTagText, markIndex, markTagText, askCount, filterLines, ASK_TAG, seenIndex, withSeen, mergeSeen, isUnseen, unseenCount} from './tg-mark-model.mjs';
import {readTelegramAsks} from './todo-radar-data.js';
// TG-방별보기(요청함 10/30 11:28): 위쪽 [날짜별 | 방별]. 방별은 방마다 한 줄(방 이름·마지막 날짜·소식 있는 날 수·최근 한 줄)이고, 누르면 오른쪽 칸(폰은 다음 화면)에
//   그 방의 날짜를 최근부터 이어서(날짜 머리·그날 요약·소식 줄, 원문은 접어 둠) 보인다. 아래로 내리면 옛 날짜를 이어 불러온다(날짜별과 같은 읽기 길).
//   고른 보기는 서버 화면 기억(view_prefs.tg_view)뿐이고, 새로고침 제자리는 주소(?by=room&room=…)로 한다. 기기 저장 없음.
import {viewPrefs} from './view-prefs.js';
import {tgViewOf, roomGroups, roomDays, roomPage, roomDayText, ROOM_DAY_PAGE, roomFindNeedle, roomFindFilter, roomFindSnippet, ROOM_FIND_LIMIT, ARCH_FIND_COLS} from './tg-room-view-model.mjs';
// S67-45 TG-방상세요약먼저: 방 상세(방별)는 날마다 날짜 머리 + 그날 요약 상자만 이어서 보이고, 그날 소식 줄은 상자의 작은 [소식 n](state.rexp, 메모리만),
//   원문은 [원문 n](그날 소식 원문 모두) 또는 소식 줄 누르기(state.open)로 펼친다. 위쪽 작은 찾기는 그 방 소식의 원문·요약·제목을 서버(소유자 읽기 표)에서 찾고,
//   찾은 줄을 누르면 그날까지 불러와 펼치고 그 소식 원문으로 옮긴다(불러올 수 있는 120일 안).
import {LIST_MAX_DAYS} from './tg-day-model.mjs';
import {addDays} from './feed-model.mjs';
// FEED-최신화즉시수집(S52-46): 머리 줄 작은 [최신화] — 누르면 서버가 수집기를 한 번 깨우고, 이 화면의 load()로 1~3분 새 줄을 다시 읽는다(feed-pull.js).
import {createFeedPull} from './feed-pull.js';
import {laterRuntime, openingAhead} from './read-turns.mjs';
import {createTgArchive} from './tg-archive-store.js';
import {archRows, archToday, withoutFeedDays, mergeFound, AHEAD_DAYS} from './tg-archive-model.mjs';
import {fitAll} from './auto-grow.js'; // UI-줄입력늘어나기
import {registerScreenFind, refreshScreenFind, finderOf} from './screen-find.js';

const rt = window.KPTURuntime;
const $ = sel => document.querySelector(sel);
const pc = window.matchMedia('(min-width:761px)');
const MORE = '<span class="more-dots" aria-hidden="true">⋯</span>';
const UNDO_MS = 8000;

// state.mode: live (방·날 목록) | archive (보관함) | trash (휴지통) | senders (보낸 사람 이름). state.folder: 칸 줄에서 고른 폴더('' = 전체). state.sel: 열린 방 상세 {room, day}. state.open: 원문을 펼친 소식 ID.
let state = fresh(), run = 0, layer = null, shelfLayer = null, editLayer = null, undo = null, undoTimer = 0, followed = null;
function fresh() { return {owner:'', loaded:false, missing:false, error:'', lines:[], from:'', end:false, titles:new Map(), pins:[], trashed:[], trashedDays:[], folders:[], rooms:new Map(), folder:'', fedit:null, mode:'live', days:[], orgs:[], mine:new Set(), sel:null, open:new Set(), more:new Set(), dcache:new Map(), raw:new Map(), link:null, sedit:null, sman:null, edits:null, se:null, note:'', status:'', busy:false, asks:null, markRows:[], marks:new Map(), filter:'', seen:null, pinReady:false, pinLines:[], by:'', rsel:'', rshown:ROOM_DAY_PAGE, rbusy:false, rstop:false, placed:false, rexp:new Set(), find:freshFind(), found:'', archFrom:'', archOpen:new Set()}; }
function freshFind() { return {q:'', needle:'', busy:false, rows:null, error:''}; }

function install() {
  if ($('#telegramView')) return;
  $('#appView')?.insertAdjacentHTML('beforeend', `<section id="telegramView" class="view-panel feed-view hidden" aria-labelledby="tgTitle"><h2 id="tgTitle" class="a11y-only">텔레그램 소식</h2><div class="feed-split" id="tgSplit"><div class="feed-list" id="tgList"></div><section class="feed-pane" id="tgDetail" aria-label="텔레그램 방 상세"></section></div></section>`);
}
install();
// S53-5 NEWS-밑줄모으기: 소식 원문([data-tg-raw])에서 글을 고르면(끌기·⋯ [원문 모두 선택]) 하단바 위 공용 줄 [형광펜 여덟 색][메모][⋯](text-select-bar.js).
// 출처 = 방 이름·시각. 저장한 밑줄은 원문을 그린 뒤 노란 바탕(text-highlights.js paintMarks), 누르면 메모·노트로·복사·지우기. 모아보기는 News [밑줄] 탭.
const tgSource = el => { const r = itemOf(el.closest('[data-tg-di]')?.dataset.tgDi || ''); return r ? {type:'telegram', id:r.id, title:oneLineOf(r.room_label) || '텔레그램', media:'텔레그램', date:r.occurred_at || null, url:''} : null; };
bindSelectZone($('#telegramView'), {zone:'[data-tg-raw]', source:tgSource, onNote:noteFromSelection, marks:markActions}); // S70-80: 형광펜 켬, V89-HL2: [밑줄 저장] 없앰·[메모]
bindMarks($('#telegramView'));
// 원문 칸마다 그 소식의 밑줄을 칠한다(칸은 paintDetail·paintRoomDetail이 그린 그대로, 글자 마디만 감쌈).
function paintTgMarks(box) { for (const el of box?.querySelectorAll('[data-tg-di] [data-tg-raw]') || []) paintMarks(el, sourceMarks('telegram', el.closest('[data-tg-di]').dataset.tgDi)); }
onHighlights(() => { const box = $('#tgDetail'); if (box && !box.hidden) { paintTgMarks(box); revealTg(box); } });
// S61-51a NEWS-밑줄모으기: News [밑줄] 탭에서 연 텔레그램 밑줄(reveal = 밑줄 id). 원문이 그려지고 밑줄이 칠해지면 그 자리로 한 번 옮기고 잠깐 밝힌다
// (뉴스·사회운동 원문과 같은 revealMark). 그 밑줄이 6줄 접힘 안이면 그 줄을 펼친 뒤 옮긴다. 다른 방·날을 열면 잊는다.
let reveal = '';
function revealTg(box) {
  if (!reveal || !box) return;
  const m = box.querySelector(`[data-tg-raw] mark.hl-mark[data-hl-id="${CSS.escape(reveal)}"]`), t = m?.closest('.feed-rt');
  if (!m) return;
  const more = t?.classList.contains('is-fold') && !t.classList.contains('is-more') ? t.nextElementSibling?.dataset?.tgRtMore : '';
  if (more) { state.more.add(more); paintDetail(); return; } // 다시 그리면 이 함수가 다시 불린다
  if (revealMark(m.closest('[data-tg-raw]'), reveal)) reveal = '';
}
const view = () => $('#telegramView');
const pull = createFeedPull({source:'telegram', rt, scope:() => scopeOf(rt), reload:() => load(), paint:() => paintList(), attr:'data-tg-pull'});
const itemOf = id => { for (const d of state.dcache.values()) { const r = d.items?.find(x => x.id === id); if (r) return r; } return state.pins.find(r => r.id === id) || state.trashed.find(r => r.id === id) || null; };
const lineAt = (room, day) => state.lines.find(l => l.room_key === room && l.day === day) || state.pinLines.find(l => l.room_key === room && l.day === day) || null;
const selKey = () => (state.sel ? rdKey(state.sel.room, state.sel.day) : '');
// 방·날 하나의 자료: 읽은 소식·요약, 아직이면 목록 줄이 새 날(AI 정리 없음)이라고 말할 때만 ARCH_DAY. 이것은 '어떤 날인가'일 뿐이고, 원문을 읽었는지는 arch.state 한 곳이 안다.
const ARCH_DAY = Object.freeze({items:Object.freeze([]), parts:Object.freeze([]), arch:true});
const dayOf = (room, day) => state.dcache.get(rdKey(room, day)) || (lineAt(room, day)?.arch ? ARCH_DAY : null);
const detailOf = () => (state.sel ? dayOf(state.sel.room, state.sel.day) : null);
// TG-요약고치기: edits = 고친 요약(Map) 또는 null(표를 읽지 못함: 고치기 입구를 보이지 않는다). se = 열려 있는 고치기 상자 {kind:'item'|'day', ...}.
const editsOn = () => state.edits instanceof Map;
const sumOf = r => itemSummary(r, state.edits);
const lineView = l => applyLineEdit(l, state.edits);
const labelOfRoom = key => state.rooms.get(key)?.room_label || state.lines.find(l => l.room_key === key)?.room_label || key;


// ---------- data
// 방·날 줄 = AI 정리가 있는 날(소식) + 없는 날(수집함). 수집함 쪽은 못 읽어도 던지지 않는다(tg-archive-store.js).
const arch = createTgArchive({rt, named:(room, day) => names.ensureDay(room, day)});
// 수집함 줄을 읽지 못한 날이 있으면 목록·방 상세 위에 공용 실패 줄과 [다시](load). 못 읽은 것을 '없음'으로 말하지 않는다(재발 방지 점검 RC5-09·10).
const lostHtml = () => (arch.failed() ? failHtml({retry:'data-tg-retry', text:'일부 날의 대화를 불러오지 못했어요'}) : '');
const noneHtml = () => (arch.failed() ? '' : emptyHtml('받은 소식이 없어요', {attrs:'data-tg-empty="none"'}));
async function readLines(from, to, archFrom = from) {
  const [feed, raw] = await Promise.all([readRoomDayLines(chunksOf(from, to), rt), arch.lines(archFrom, to)]), rows = feed.map(lineOf).filter(Boolean);
  return [...rows, ...withoutFeedDays(raw, rows)];
}
// 쉬는 틈에 미리 연 화면은 수집함 줄을 최근 며칠만 읽어 둔다. 화면에 들어오면 첫 창의 나머지 날을 아래에 이어 붙인다.
const unseenAhead = () => openingAhead() === 'telegram' && window.KPTURouter?.current !== 'telegram';
let archFill = null;
function fillArch() {
  if (!state.loaded || !state.archFrom || state.archFrom <= state.from || unseenAhead()) return Promise.resolve();
  return archFill ||= (async () => {
    const me = run, from = state.from, was = state.archFrom, got = await arch.lines(from, addDays(was, -1));
    if (me !== run || state.archFrom !== was) return;
    state.archFrom = from; state.lines = [...state.lines, ...withRoomState(withoutFeedDays(got, state.lines), state.rooms)];
    hold.afterHold(() => { if (me === run) { paint(); if (state.rsel) void ensureRoomDays(); } });
  })().finally(() => { archFill = null; });
}
// TG-불러오기속도(S70-31): 읽기는 모두 처음에 함께 부르고, 첫 목록은 LOAD_PLAN.first(방·날 줄·방 상태·폴더·고친 요약·고정한 소식 띠)만 기다려 그린다.
// 나머지(LOAD_PLAN.later)는 다 오면 한 번 더 그린다(fillLater). 요청·꼬리표·안 본 것·제목·고정 방 줄은 그때 채워진다(실패해도 목록은 그대로).
// 다시 그릴 때 꾹 누르는 중이면 손을 뗀 뒤 그린다(STAB-텔레그램방고정시험: 누르던 줄이 바뀌어 메뉴가 열리지 않던 문제).
let laterWait = null;
function startReads(from, today, archFrom) {
  const linesP = readLines(from, today, archFrom), roomsP = readFeedRooms(rt).catch(() => ({rooms:new Map(), pinReady:false}));
  // SPEED(12/28): 늦게 와도 되는 재료(LOAD_PLAN.later)는 읽기 차례표의 뒷줄로 보낸다 — 첫 목록의 읽기(뒤따르는 읽기 포함)가 그 뒤에 서지 않게.
  const lt = laterRuntime(rt);
  const reads = {
    lines:() => linesP, rooms:() => roomsP, folders:() => readFeedFolders(rt).catch(() => []), edits:() => readSummaryEdits(rt).then(editMap).catch(() => null),
    days:() => readDays('telegram', lt).catch(() => []), orgs:() => readOrganizations(lt).catch(() => ({orgs:[], mine:new Set()})),
    pins:() => readPinnedItems(rt).catch(() => []), trashed:() => readTrashedItems(lt).catch(() => []), trashedDays:() => readTrashedDays(lt).catch(() => []),
    asks:() => readTelegramAsks(lt).catch(() => null), marks:() => readLineMarks(from, today, lt).catch(() => []), seen:() => readSeenDays(from, today, lt).catch(() => null),
    titles:() => linesP.then(readTitlesOf).catch(() => null), pinLines:() => Promise.all([linesP, roomsP]).then(([ls, rs]) => readPinLines(rs.rooms, ls)).catch(() => []),
    senders:() => names.refresh(lt, {all:state.mode === 'senders'}),
  };
  const got = {};
  for (const name of [...LOAD_PLAN.first, ...LOAD_PLAN.later]) got[name] = reads[name]();
  const pick = names => Promise.all(names.map(n => got[n])).then(vals => Object.fromEntries(names.map((n, i) => [n, vals[i]])));
  return {first:pick(LOAD_PLAN.first), later:pick(LOAD_PLAN.later.filter(n => n !== 'senders')), senders:got.senders};
}
// DEBT-RENDER ①: 읽는 중인 읽기는 다시 보내지 않는다(inFlight). 첫 읽기는 모듈을 불러올 때 시작하고 그 약속이 첫 그림 약속이다(맨 아래).
let inFlight = null;
function load() { const p = loadNow(); inFlight = p; p.finally(() => { if (inFlight === p) inFlight = null; }); return p; }
// 목록 모양을 바꾸는 쓰기('봤음' 표시는 아님): 읽는 사이 이것이 끝났으면 load가 다시 읽는다.
const LIST_WRITES = /\/app_feed_(items|set_state|folder_\w+|room_(set|pin|news|ai|day_set)|summary_edit)$/;
async function loadNow() {
  const owner = scopeOf(rt), me = ++run; if (!state.loaded) paint();
  const today = kstDay(), first = firstWindow(today), from = state.from && state.from < first.from ? state.from : first.from;
  const few = addDays(today, 1 - AHEAD_DAYS), archFrom = !unseenAhead() ? from : state.archFrom && state.archFrom < few ? state.archFrom : few;
  let reads; const pinsWas = state.pins, firstRead = freshRead(() => (reads = startReads(from, today, archFrom)).first, {on:LIST_WRITES}); // 읽는 사이 화면에서 바꾼 고정은 덮지 않는다(같은 목록일 때만 바꿈)
  laterWait = firstRead.then(() => fillLater(reads, me, owner)).catch(() => {});
  try {
    const {lines, rooms:roomState, folders, edits, pins} = await firstRead;
    if (me !== run || owner !== scopeOf(rt)) return;
    const {rooms, pinReady, newsReady = false, aiReady = false} = roomState;
    Object.assign(state, {owner, loaded:true, missing:false, error:'', pinReady, newsReady, aiReady, pinLines:withRoomState(state.pinLines, rooms), lines:withRoomState(lines, rooms), from, archFrom, end:reachedEnd(from, today), folders, rooms, edits, pins:state.pins === pinsWas ? pins : state.pins, se:null, dcache:new Map(), swipe:null});
    if (state.folder && !folders.some(f => f.id === state.folder)) state.folder = '';
    if (state.mode === 'archive' && !archivedRooms(rooms, state.lines).length) leaveShelf();
  } catch (error) {
    if (me !== run || owner !== scopeOf(rt)) return;
    Object.assign(state, {owner, loaded:true, lines:[], pins:[], trashed:[], missing:missingTable(error), error:missingTable(error) ? '' : '텔레그램 소식을 불러오지 못했어요.'});
  }
  if (!state.placed && state.loaded && !state.error && !state.missing) {
    state.placed = true; const at = window.KPTURouter?.place?.('telegram') || {};
    if (at.by === 'room' && at.room && !state.sel && !state.rsel) { openRoom(at.room); return; }
    const rd = splitPickDay(at.rday);
    if (rd && byNow() !== 'room' && !state.sel && !state.rsel && lineAt(rd.room, rd.day)) { select(rd.room, rd.day); return; }
  }
  paint();
  if (state.sel) void ensureDetail(); else if (state.rsel) void ensureRoomDays();
  if (window.KPTURouter?.current === 'telegram') void fillArch();
}
// 늦게 오는 재료를 채우고 한 번 더 그린다. 그 사이 화면에서 바꾼 고정·휴지통은 덮지 않고(같은 목록일 때만 바꿈), '봤음'은 늦은 쪽을 남긴다.
async function fillLater(reads, me, owner) {
  void reads.senders.then(() => {
    if (me !== run || owner !== scopeOf(rt)) return;
    hold.afterHold(() => { if (me !== run) return; if (state.mode === 'senders') paintList(); if (state.sel || state.rsel) paintDetail(); });
  });
  const was = {trashed:state.trashed, trashedDays:state.trashedDays};
  let got; try { got = await reads.later; } catch { return; }
  if (me !== run || owner !== scopeOf(rt) || state.error || state.missing) return;
  const {days, orgs, trashed, trashedDays, asks, marks, seen, titles, pinLines} = got;
  if (titles) state.titles = titles;
  if (state.trashed === was.trashed) state.trashed = trashed;
  if (state.trashedDays === was.trashedDays) state.trashedDays = trashedDays;
  const firstSeen = !state.seen;
  Object.assign(state, {days, orgs:orgs.orgs, mine:orgs.mine, pinLines:withRoomState(pinLines, state.rooms), asks:asks?.ok ? askIndex(asks.rows) : null,
    markRows:marks, marks:markIndex(marks, orgs.mine), seen:seen ? mergeSeen(seenIndex(seen), state.seen) : null});
  if (state.mode === 'trash' && !trashCount()) leaveShelf();
  // 첫 읽기에서 '봤음'이 오기 전에 연 방·날은 지금 봤음으로 남긴다.
  if (firstSeen && state.seen) { if (state.sel) markSeen(state.sel.room, state.sel.day); else if (state.rsel) void ensureRoomDays(); }
  hold.afterHold(() => { if (me === run) paint(); });
}
// 보기(날짜별·방별): 이번 접속에서 고른 것 > 주소(새로고침 제자리) > 서버 화면 기억 > 날짜별.
function byNow() {
  if (!state.by) { const at = window.KPTURouter?.place?.('telegram') || {}; state.by = tgViewOf(at.by || viewPrefs.get('tg_view')); }
  return state.by;
}
const roomMode = () => state.mode === 'live' && byNow() === 'room';
// TG-방고정: 불러온 기간에 줄이 없는 고정 방은 그 방의 가장 최근 날 한 줄을 따로 읽어 맨 위 칸에 채운다(읽지 못하면 방 이름만).
// 첫 읽기는 load()가 목록과 함께 읽고(readPinLines), 그 뒤 방을 새로 고정하거나 꺼낼 때만 이것이 채우고 다시 그린다.
async function readPinLines(rooms, lines) {
  const keys = pinsWithoutLine(rooms, lines); if (!keys.length) return [];
  return (await Promise.all(keys.map(k => readRoomLatestLine(k, rt).catch(() => null)))).map(lineOf).filter(Boolean);
}
async function fillPinLines(me = run) {
  const got = (await readPinLines(state.rooms, [...state.lines, ...state.pinLines])).filter(l => !state.pinLines.some(p => p.room_key === l.room_key));
  if (me !== run || !got.length) return;
  state.pinLines = [...state.pinLines, ...withRoomState(got, state.rooms)]; paintList();
}
// 요약 한 줄이 없는 날의 소식 제목을 따로 읽어 목록 줄에 채운다(읽지 못하면 null: 줄 글이 빈 채로 둔다).
// 첫 읽기는 load()가 목록과 함께 읽고, [이전 날 더 보기]로 늘린 날만 fillTitles가 채우고 다시 그린다.
async function readTitlesOf(lines) {
  const days = daysNeedingTitles(lines); if (!days.length) return null;
  try { return titleIndex(await readTitleRows(days, rt)); } catch { return null; }
}
async function fillTitles(me) {
  const titles = await readTitlesOf(state.lines); if (me !== run || !titles) return;
  state.titles = titles; paintList();
}
async function extend() {
  await fillArch(); await laterWait; // 늦게 오는 재료(꼬리표·봤음)가 먼저 채워진 뒤 이전 날을 더한다(서로 덮지 않게)
  const today = kstDay(), win = olderWindow(state.from, today), me = run, owner = scopeOf(rt);
  if (!win) { state.end = true; return false; }
  const [lines, marks, seenRows] = await Promise.all([readLines(win.from, win.to), readLineMarks(win.from, win.to, rt).catch(() => []), state.seen ? readSeenDays(win.from, win.to, rt).catch(() => []) : null]); if (me !== run || owner !== scopeOf(rt)) return false;
  if (state.seen && seenRows) state.seen = new Map([...state.seen, ...seenIndex(seenRows)]);
  state.lines = [...state.lines, ...withRoomState(lines, state.rooms)]; state.pinLines = state.pinLines.filter(p => !lines.some(l => l.room_key === p.room_key && l.day === p.day)); state.from = state.archFrom = win.from; state.end = reachedEnd(win.from, today);
  state.markRows = [...state.markRows, ...marks]; state.marks = markIndex(state.markRows, state.mine);
  void fillTitles(me); return true;
}
// 다른 화면(챙길 것)에서 요청을 처리했거나 다른 기기에서 방을 열었을 수 있으므로, 이미 읽은 목록을 다시 열 때 요청과 '봤음'만 다시 읽는다.
async function refreshAsks() {
  const me = run, owner = scopeOf(rt), from = state.from || kstDay();
  const [asks, seenRows] = await Promise.all([readTelegramAsks(rt).catch(() => null), state.seen ? readSeenDays(from, kstDay(), rt).catch(() => null) : null]);
  if (me !== run || owner !== scopeOf(rt)) return;
  if (asks?.ok) state.asks = askIndex(asks.rows);
  if (state.seen && seenRows) state.seen = seenIndex(seenRows);
  if (state.filter === 'ask' && !askCount(liveLines(state.lines), state.asks?.byLine)) state.filter = '';
  paintList(); if (state.sel) paintDetail();
}
// 방·날을 열면 그 자리에서 '봤음'으로 바꾸고 서버에 남긴다. 저장하지 못하면 되돌린다(칸이 아직 없으면 안 본 것 표시를 끈다).
function markSeen(room, day) {
  const l = lineAt(room, day); if (!state.seen || !l || !isUnseen(l, state.seen)) return;
  const prev = state.seen, me = run;
  // 화면 시계보다 늦게 찍힌 소식이 있어도 지금 보이는 것까지는 본 것으로(서버는 저장 시각을 쓴다).
  state.seen = withSeen(prev, room, day, Math.max(Date.now(), Date.parse(l.last_at) || 0));
  void markRoomDaySeen(room, day, rt).then(r => {
    if (me !== run || r.ok) return;
    if (r.error === 'UNAVAILABLE') state.seen = null;
    else if (state.seen) { const cur = new Map(state.seen), key = rdKey(room, day); if (prev.has(key)) cur.set(key, prev.get(key)); else cur.delete(key); state.seen = cur; }
    paintList();
  });
}
// 보낸 사람 이름표(tg-sender-store.js): 사람 줄은 목록과 함께, 방·날 줄은 펼친 원문의 날만, 전부는 [보낸 사람 이름] 관리 화면에서만 읽는다.
const names = createSenderStore({rt});
const reloadSenders = async () => { const ok = await names.refresh(rt, {all:state.mode === 'senders', keep:true}); await arch.renew(); return ok; };
async function ensureDetail() { const sel = state.sel; if (sel) await loadDay(sel.room, sel.day); }
// 방·날 하나의 소식·요약을 읽어 둔다(날짜별 상세와 방별 상세가 같이 쓴다). 다 읽으면 그 날이 아직 보이는 동안만 다시 그린다.
// 읽는 중인 날은 같은 읽기(약속)를 돌려준다 — 기다려야 하는 곳(줄 밀기 [수정] → 요약 수정 칸)이 같은 읽기를 한 번만 기다린다.
async function loadDay(room, day) {
  const key = rdKey(room, day), was = dayOf(room, day);
  if (was?.arch) { if (retryMsgs(room, day)) paintDetail(); return; } // 새 날: 읽을 소식·요약이 없다. 원문은 그린 자리에서 읽는다(readNeeded)
  if (was?.items) return; if (was?.loading) return was.wait;
  const me = run, box = {loading:true}; state.dcache.set(key, box); box.wait = loadDayNow(room, day, key, me); return box.wait;
}
async function loadDayNow(room, day, key, me) {
  try {
    const d = await readRoomDay(room, day, rt); if (me !== run) return;
    // 불러온 기간 밖이라 줄이 없는 날에 소식도 요약도 없으면 새 날과 같이 원문을 보인다('없음'은 원문을 읽은 뒤에만).
    state.dcache.set(key, !lineAt(room, day) && !d.items.length && !d.parts?.length ? {...ARCH_DAY} : d);
  }
  catch { if (me !== run) return; state.dcache.set(key, {error:true}); }
  if (selKey() === key || state.rsel === room) paintDetail();
}
// 방별 상세: 지금 그릴 날들을 읽고 '봤음'으로 남긴다.
async function ensureRoomDays() {
  const room = state.rsel; if (!room) return;
  const page = roomPage(roomDays(allLines(), room), state.rshown, {end:state.end});
  const was = state.seen; for (const day of page.days) markSeen(room, day);
  if (state.seen !== was) paintList();
  await loadDays(room, page.days);
}
// 아직 안 읽은 날들을 한꺼번에 읽고 한 번만 그린다(날마다 따로 읽고 그리지 않는다). 읽는 중인 날은 같은 약속을 함께 기다린다.
async function loadDays(room, days) {
  const me = run, need = days.filter(day => { const was = dayOf(room, day); return !was?.items && !was?.loading; });
  const waits = days.map(day => state.dcache.get(rdKey(room, day))?.wait).filter(Boolean);
  if (need.length) {
    const job = (async () => {
      let got = null; try { got = await readRoomDays(room, need, rt); } catch { /* 아래에서 날마다 못 읽음으로 */ }
      if (me !== run) return;
      for (const day of need) state.dcache.set(rdKey(room, day), got?.get(day) || {error:true});
      if (state.rsel === room || need.some(day => selKey() === rdKey(room, day))) paintDetail();
    })();
    for (const day of need) state.dcache.set(rdKey(room, day), {loading:true, wait:job});
    waits.push(job);
  }
  await Promise.all(waits);
}
const allLines = () => [...state.lines, ...state.pinLines.filter(p => !state.lines.some(l => l.room_key === p.room_key && l.day === p.day))];
// 아래로 내리면(또는 [이전 날 더 보기]) 그 방의 옛 날을 이어 그린다. 불러온 기간에 더 없으면 이전 기간을 읽어 가며 찾는다(한계 120일).
async function moreRoomDays() {
  const room = state.rsel; if (!room || state.rbusy || state.busy) return;
  let days = roomDays(allLines(), room); const shown = Math.min(state.rshown, days.length);
  if (shown >= days.length && state.end) return;
  state.rbusy = true; state.rstop = false; state.status = ''; paintDetail();
  // 읽지 못하면 저절로 다시 부르지 않는다(끝의 [이전 날 더 보기]를 눌러 다시 시도).
  try { while (shown >= days.length && !state.end && await extend()) days = roomDays(allLines(), room); }
  catch { state.status = '이전 날을 불러오지 못했어요.'; state.rstop = true; }
  state.rbusy = false; if (state.rsel !== room) { foundWait = ''; return; }
  if (shown < days.length) state.rshown = shown + ROOM_DAY_PAGE;
  paintList(); paintDetail(); void ensureRoomDays(); goFoundWaiting();
}
// 읽는 중인 원문은 같은 약속을 돌려준다(⋯ [원문 복사]·[원문 모두 선택]이 다 읽기를 기다림, S52-39). 이 탭 메모리만.
const rawWait = new Map();
// 이름 없는 사람이 있는 원문이면 [이름 붙이기] 상자의 칩 재료를 미리 읽어 둔다(누르면 바로, 칩까지 한 번에 열리게).
function warmChips(at, text) { if (at && text && names.canName(at.room_key, at.day) && rawRows(telegramLines(text), names.index(), at.room_key, at.day, {canName:true}).some(l => l.tag)) void names.ensureRecent(); }
function loadRaw(id) {
  if (state.raw.has(id) && !state.raw.get(id).error) return rawWait.get(id) || Promise.resolve(); // 못 읽은 것은 읽은 것이 아니다 — 다시 펴면 다시 읽는다
  const raws = state.raw;
  raws.set(id, {loading:true});
  const p = (async () => {
    // 그 방·그 날의 이름표를 함께 기다려 한 번에 그린다(A로 보였다가 이름으로 바뀌지 않게).
    const at = itemOf(id), named = names.ensureDay(at?.room_key, at?.day);
    try { const r = await readRaw(id, rt); await named; raws.set(id, {raw_text:r?.raw_text || null}); warmChips(at, r?.raw_text); }
    catch { raws.set(id, {error:true}); }
    rawWait.delete(id);
    if (state.raw === raws && state.open.has(id)) paintDetail();
  })();
  rawWait.set(id, p);
  return p;
}

// ---------- paint (the only renderer of #telegramView)
// 꾹 누르는 중이면 다시 그리기를 손 뗀 뒤로 미룬다(feed-hold.js afterHold) — 고정·읽기의 서버 답이 누르는 사이에 와도 누르던 줄이 바뀌지 않게.
// 그리기 한 곳(paint·paintList)에서 미루므로 부르는 곳마다 따로 살피지 않는다.
function paint() { hold.afterHold(paintNow); }
function paintNow() {
  const root = view(); if (!root) return;
  const wide = pc.matches, open = !!(state.sel || state.rsel);
  paintList(); paintDetail();
  $('#tgList').hidden = !wide && open; $('#tgDetail').hidden = !open;
  const l = state.sel && lineAt(state.sel.room, state.sel.day), name = state.rsel ? labelOfRoom(state.rsel) : l?.room_label || '';
  window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'telegram', name:wide && open ? name || null : null}}));
  mountSplitResize({container:$('#tgSplit'), name:'telegram', inherit:'tasks', label:'텔레그램 소식과 방 상세 칸 폭 조절', list:() => $('#tgList'), pane:() => $('#tgDetail'), active:() => pc.matches && !!(state.sel || state.rsel) && !view()?.classList.contains('hidden')});
  // UI-칸안스크롤하나로: PC는 화면 스크롤 하나. 방 상세 칸은 화면에 붙어 따라오고, 다른 방·날을 고르면 머리부터 보인다.
  if (wide && open) { const key = state.rsel ? 'room:' + state.rsel : rdKey(state.sel.room, state.sel.day); followPane($('#tgDetail'), {reset: followed !== key, under: () => $('#tgList > .feed-head')}); followed = key; }
  if (open) jumpTo($('#tgDetail'));
  refreshScreenFind();
}
const TG_WAIT = '\u0000wait'; // UI-기다림표시통일 2차: 이전 날을 찾는 동안은 글자 없는 회색 칸
const statusHtml = () => state.status === TG_WAIT ? waitInlineHtml() : esc(state.status);
const undoHtml = () => (undo ? `<div class="feed-undo" role="status" data-tg-undobar><span>${esc(undo.text)}</span><span aria-hidden="true">·</span><button type="button" class="feed-undo-btn" data-tg-undo>되돌리기</button></div>` : '');
function chipsHtml() {
  const archived = archivedRooms(state.rooms, state.lines).length;
  const chip = (attr, on, text, cls = '') => `<button type="button" class="ds-chip feed-chip${cls}" ${attr} aria-pressed="${on}">${esc(text)}</button>`;
  const folders = state.folders.map(f => chip(`data-tg-folder="${esc(f.id)}"`, !state.filter && state.folder === f.id, f.name)).join('');
  const asks = state.asks ? askCount(liveLines(state.lines), state.asks.byLine) : 0;
  const ask = asks || state.filter === 'ask' ? chip('data-tg-filter="ask"', state.filter === 'ask', `나한테 온 요청 ${asks}`, ' is-ask') : '';
  const unseen = state.seen ? unseenCount(liveLines(state.lines), state.seen) : 0;
  const news = state.seen && (unseen || state.filter === 'unseen') ? chip('data-tg-filter="unseen"', state.filter === 'unseen', `안 본 것 ${unseen}`) : '';
  // BIZ-버튼줄정리 4번(위쪽 줄 ⋯는 줄 오른쪽 끝): 고른 폴더의 ⋯는 [보관함] 뒤 맨 끝.
  const fm = state.folder ? `<button type="button" class="feed-more feed-folder-more" data-ctx="off" data-tg-folder-more aria-haspopup="true" aria-expanded="false" aria-label="폴더 메뉴">${MORE}</button>` : '';
  const by = byNow(), sw = `<span class="feed-vsw ds-seg" role="group" aria-label="보기" data-tg-bysw><button type="button" class="ds-seg-btn" data-tg-by="day" aria-pressed="${by === 'day'}">날짜별</button><button type="button" class="ds-seg-btn" data-tg-by="room" aria-pressed="${by === 'room'}">방별</button></span>`;
  return `<div class="feed-chiprow" role="group" aria-label="폴더">${sw}${chip('data-tg-folder=""', !state.folder && !state.filter, '전체')}${ask}${news}${folders}<button type="button" class="ds-chip feed-chip is-add" data-tg-folder-add>+ 폴더</button><button type="button" class="ds-chip feed-chip is-box" data-tg-shelf="archive">보관함 ${archived}</button>${fm}</div>`;
}
// 폴더 만들기·이름 바꾸기·지우기 상자(칸 줄 바로 아래). create 때 room이 있으면 만든 폴더에 그 방을 넣는다.
function feditHtml() {
  const e = state.fedit; if (!e) return '';
  if (e.kind === 'delete') {
    const f = state.folders.find(x => x.id === e.id);
    return `<div class="feed-sbox" data-tg-fedit data-enter-save="[data-tg-fedit-save]"><p class="feed-sbox-title">'${esc(f?.name || '')}' 폴더를 삭제할까요?</p><p class="feed-sbox-note">폴더만 삭제돼요. 안에 있던 방과 소식은 그대로 전체에 남아요.</p>
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(e.status)}</span><button type="button" class="feed-small" data-tg-fedit-cancel${e.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-fedit-save${e.busy ? ' disabled' : ''}>삭제</button></div></div>`;
  }
  return `<div class="feed-sbox" data-tg-fedit data-enter-save="[data-tg-fedit-save]"><p class="feed-sbox-title">${e.kind === 'rename' ? '폴더 이름 바꾸기' : e.room ? `'${esc(labelOfRoom(e.room))}' 방을 넣을 새 폴더` : '새 폴더'}</p>
<input type="text" class="feed-edit-input" data-tg-fedit-input value="${esc(e.value)}" placeholder="폴더 이름 (20자까지)" aria-label="폴더 이름" autocomplete="off"${e.busy ? ' disabled' : ''}>
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(e.status)}</span><button type="button" class="feed-small" data-tg-fedit-cancel${e.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-fedit-save${e.busy ? ' disabled' : ''}>저장</button></div></div>`;
}
const trashCount = () => state.trashed.length + state.trashedDays.length;
function headHtml() {
  if (state.mode === 'senders') {
    const n = names.people()?.length || 0;
    return `<div class="feed-head"><button type="button" class="back-text" data-tg-shelf-back>‹ 소식</button><span class="feed-head-title">보낸 사람 이름${names.people() ? ` · ${n}명` : ''}</span></div>`;
  }
  if (state.mode === 'archive') {
    return `<div class="feed-head"><button type="button" class="back-text" data-tg-shelf-back>‹ 소식</button><span class="feed-head-title">보관함 ${archivedRooms(state.rooms, state.lines).length}</span></div>`;
  }
  if (state.mode === 'trash') {
    return `<div class="feed-head"><button type="button" class="back-text" data-tg-shelf-back>‹ 소식</button><span class="feed-head-title">휴지통 ${trashCount()}</span></div><p class="feed-note" data-tg-trash-note>${APP_NAME} 목록에서만 뺀 것이에요. 원문은 Drive에 그대로 있어요. 직접 비우기 전까지 남아요.</p>`;
  }
  const today = telegramToday(state.days, kstDay());
  const failed = today?.failed ? ` · 판정 실패 ${today.failed}` : '';
  const ready = state.loaded && !state.missing && !state.error;
  const more = ready ? `<button type="button" class="feed-more" data-tg-head-more data-ctx="screen" aria-haspopup="true" aria-expanded="false" aria-label="소식 메뉴">${MORE}</button>` : '';
  return `<div class="feed-head"><span class="feed-head-title screen-title" aria-hidden="true">텔레그램 소식</span><span class="feed-head-sub" data-tg-today>${ready && (today || state.lines.length) ? esc((!today?.total && archToday(liveLines(state.lines), kstDay()) || telegramHeadText(today)) + failed) : ''}</span>${ready ? pull.button() : ''}${more}</div>${ready ? pull.line() + chipsHtml() + feditHtml() : ''}`;
}
// 줄 밀기(S70-65 UI-밀기메뉴통일, 사용자 11/26 08:16 가안): 칸은 공용 줄 밀기(row-swipe.js)가 그린다. 여기는 줄 틀(방·날·보는 자리)만.
function swipeRow(key, mode, room, day, inner) {
  return `<div class="feed-swipe" data-tg-swipe="${esc(key)}" data-mode="${mode}" data-room="${esc(room)}" data-day="${esc(day)}">${inner}</div>`;
}
// pin: 맨 위 '고정한 방' 칸의 줄(이름 앞 📌, 이름 뒤 그 줄의 날짜).
function rowHtml(l, {pin = false} = {}) {
  const key = rdKey(l.room_key, l.day), on = key === selKey(), text = lineText(lineView(l), state.titles);
  const ask = askTagText(state.asks?.byLine.get(key)), mark = markTagText(state.marks.get(key));
  const tags = `${ask ? `<span class="feed-ask" data-tg-ask>${esc(ask)}</span>` : ''}`;
  const fresh = state.seen && !l.arch ? isUnseen(l, state.seen) : null, dot = fresh ? '<span class="feed-unseen" data-tg-unseen aria-hidden="true"></span><span class="a11y-only">안 본 것</span>' : '';
  return swipeRow(key, 'live', l.room_key, l.day, `<div class="feed-rd feed-r${roomTone(l.room_key)}${on ? ' is-selected' : ''}${ask ? ' is-ask' : ''}${fresh === false ? ' is-seen' : ''}" data-tg-rd="${esc(key)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(l.room_label))}</span><button type="button" class="feed-rdb" data-tg-rdopen="${esc(key)}"${on ? ' aria-current="true"' : ''}><span class="feed-rn">${pin ? PIN_MARK : ''}${esc(l.room_label)}${pin ? `<span class="feed-pday" data-tg-pinday>${esc(dayShort(l.day))}</span>` : ''}${dot}</span><span class="feed-rl">${esc(text)}</span>${tags}<span class="feed-ft">${l.arch ? `<span data-tg-msgcount>메시지 ${l.msg_count}</span>` : `<span>소식 ${l.item_count}</span><span>원문 ${l.raw_count}</span>`}${mark ? `<span class="feed-mark" data-tg-mark>${esc(mark)}</span>` : ''}</span></button><button type="button" class="feed-hov" data-tg-rdmore="${esc(key)}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(l.room_label)} 메뉴">${MORE}</button></div>`);
}
const PIN_MARK = `<span class="feed-pinmark" data-tg-pinned aria-hidden="true">${iconSvg('pin', {size: 12})}</span><span class="a11y-only">고정됨: </span>`;
// 고정한 방 한 줄: 그 방의 가장 최근 날 줄. 줄을 찾지 못하면 방 이름과 작은 [고정 풀기]만.
function pinRowHtml(p) {
  if (p.last) return rowHtml(p.last, {pin:true});
  return `<div class="feed-rd feed-r${roomTone(p.room_key)}" data-tg-prow="${esc(p.room_key)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(p.room_label))}</span><div class="feed-rdb"><span class="feed-rn">${PIN_MARK}${esc(p.room_label)}</span><span class="feed-rl">최근 소식을 불러오지 못했어요</span></div><button type="button" class="feed-small" data-tg-unpin="${esc(p.room_key)}">고정 풀기</button></div>`;
}
// TG-방별보기: 방별 목록의 방 한 줄. 방 이름 · 마지막 날짜 · 소식 있는 날 수 / 최근 한 줄. 줄 열쇠는 그 방의 가장 최근 날 줄(방 메뉴·꾹 누르기·밀기가 같이 쓴다).
function roomRowHtml(g, {pin = false} = {}) {
  const l = g.last, key = rdKey(l.room_key, l.day), on = state.rsel === g.room_key, text = lineText(lineView(l), state.titles);
  const ask = g.lines.map(x => askTagText(state.asks?.byLine.get(rdKey(x.room_key, x.day)))).find(Boolean) || '';
  const fresh = state.seen && g.lines.some(x => !x.arch) ? g.lines.some(x => isUnseen(x, state.seen)) : null, dot = fresh ? '<span class="feed-unseen" data-tg-unseen aria-hidden="true"></span><span class="a11y-only">안 본 것</span>' : '';
  return swipeRow(key, 'room', l.room_key, l.day, `<div class="feed-rd feed-r${roomTone(l.room_key)}${on ? ' is-selected' : ''}${ask ? ' is-ask' : ''}${fresh === false ? ' is-seen' : ''}" data-tg-rd="${esc(key)}" data-tg-roomrow="${esc(g.room_key)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(g.room_label))}</span><button type="button" class="feed-rdb" data-tg-roomopen="${esc(g.room_key)}"${on ? ' aria-current="true"' : ''}><span class="feed-rn">${pin ? PIN_MARK : ''}${esc(g.room_label)}${dot}</span><span class="feed-rl">${esc(text)}</span>${ask ? `<span class="feed-ask" data-tg-ask>${esc(ask)}</span>` : ''}<span class="feed-ft"><span data-tg-roomday>${esc(roomDayText(l.day))} · ${g.days}일</span></span></button><button type="button" class="feed-hov" data-tg-rdmore="${esc(key)}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(g.room_label)} 메뉴">${MORE}</button></div>`);
}
// S70-57 UI-검색창하나로: 맨 위 칸 '텔레그램 소식에서 찾기'. 방·날 목록에서는 보이는 줄을 방 이름·줄 글로 거른다(메모리만, 서버 검색 없음).
// 방 상세 안에서는 같은 칸이 그 방 찾기(서버 읽기 runFind, Enter 때)를 맡는다 — 옛 방 안 '이 방에서 찾기' 칸은 뺐다.
let listText = '', listQ = '';
// S70-67 SEARCH-비슷한것찾기: 목록 거르기는 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말). 방 안 서버 찾기는 그대로.
const tgFinder = finderOf('telegram', () => listText);
const hitText = (...parts) => !listQ || !!tgFinder().hit(...parts.filter(v => typeof v === 'string'));
const lineHit = l => hitText(l.room_label, lineText(lineView(l), state.titles));
const groupHit = g => !listQ || hitText(g.room_label) || g.lines.some(lineHit);
const pinHit = p => (p.last ? lineHit(p.last) : hitText(p.room_label));
registerScreenFind('telegram', {
  label: '텔레그램 소식에서 찾기',
  // 목록(날짜별·방별)이 보일 때와 방 상세. 보관함·휴지통·보낸 사람 이름 칸, 폰의 날 상세(목록이 가려짐)는 아님.
  active: () => window.KPTURouter?.current === 'telegram' && state.mode === 'live' && state.loaded && !state.missing && !state.error && (pc.matches || !state.sel),
  value: () => (state.rsel ? state.find.q : listQ ? listText : ''),
  apply: (raw, {submit = false, again = false} = {}) => {
    const v = String(raw ?? '');
    if (state.rsel) {
      if (again) return; // 방 안은 서버 찾기(Enter) — 비슷한 말 다시 거르기는 목록 몫
      state.find.q = v;
      if (!v.trim()) { if ((state.find.rows || state.find.error) && !state.find.busy) { state.find = freshFind(); state.found = ''; paintDetail(); } return; }
      if (submit) void runFind();
      return;
    }
    listText = v; const q = v.trim().toLowerCase(); if (q === listQ && !again) return; listQ = q; paintList();
  },
});
function roomListHtml() {
  const folder = state.filter ? '' : state.folder, all = liveLines(allLines(), {folder});
  const pinned = state.filter ? [] : pinnedRooms(state.rooms, allLines(), {folder:state.folder});
  const kept = new Set(filterLines(all, state.filter, {byLine:state.asks?.byLine, seen:state.seen}).map(l => l.room_key)); if (state.rsel) kept.add(state.rsel);
  const pinKeys = new Set(pinned.map(p => p.room_key)), groups = roomGroups(all.filter(l => kept.has(l.room_key) && !pinKeys.has(l.room_key))).filter(groupHit);
  const pinGroup = p => roomGroups(all.filter(l => l.room_key === p.room_key))[0];
  const pinShown = pinned.map(p => ({p, g:pinGroup(p)})).filter(({p, g}) => (g ? groupHit(g) : pinHit(p)));
  const top = pinShown.length ? `<div class="feed-pinrooms" data-tg-pinrooms role="group" aria-label="고정한 방">${pinShown.map(({p, g}) => (g ? roomRowHtml(g, {pin:true}) : pinRowHtml(p))).join('')}</div>` : '';
  // TG-보기바꿈높이같게: 날짜별의 날짜 머리 줄과 같은 자리·높이의 빈 머리 줄(글자 없음). [날짜별]↔[방별]을 바꿔도 첫 방 줄이 같은 높이에서 시작한다.
  const head = '<div class="feed-day feed-day-center" data-tg-roomhead aria-hidden="true">&nbsp;</div>';
  return top + (groups.length ? `${head}<div class="feed-rooms" data-tg-rooms>${groups.map(g => roomRowHtml(g)).join('')}</div>` : pinShown.length ? '' : listQ ? emptyHtml('맞는 소식 없음') : pinned.length ? '' : noneHtml());
}
// 보관함의 방 한 줄: 방 이름 · 최근 날 · 한 줄 · [꺼내기]. 줄을 누르면 가장 최근 날의 방 상세가 열린다.
function archiveRowHtml(r) {
  const l = r.last, key = l ? rdKey(l.room_key, l.day) : '', text = l ? lineText(lineView(l), state.titles) : '', on = !!key && key === selKey();
  const body = `<span class="feed-rn">${esc(r.room_label)}</span><span class="feed-rl">${l ? `최근 ${esc(dayLabel(l.day))}${text ? ' · ' + esc(text) : ''}` : arch.failed() ? '최근 소식을 불러오지 못했어요' : '불러온 기간에 소식이 없어요'}</span>`;
  return swipeRow('room:' + r.room_key, 'archive', r.room_key, l?.day || '', `<div class="feed-rd feed-r${roomTone(r.room_key)}${on ? ' is-selected' : ''}" data-tg-arow="${esc(r.room_key)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(r.room_label))}</span>${key ? `<button type="button" class="feed-rdb" data-tg-rdopen="${esc(key)}"${on ? ' aria-current="true"' : ''}>${body}</button>` : `<div class="feed-rdb">${body}</div>`}<button type="button" class="feed-small" data-tg-unarchive="${esc(r.room_key)}">꺼내기</button></div>`);
}
function trashRowHtml(r) {
  return `<div class="feed-rd feed-r${roomTone(r.room_key)}" data-tg-trow="${esc(r.id)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(r.room_label))}</span><div class="feed-rdb"><span class="feed-rn">${esc(r.room_label)} · ${esc(dayLabel(r.day))} ${esc(hhmm(r.occurred_at))}</span><span class="feed-rl">${esc(sumOf(r) || r.title || '')}</span></div><button type="button" class="feed-small" data-tg-restore="${esc(r.id)}">되살리기</button></div>`;
}
function trashDayRowHtml(d) {
  const key = rdKey(d.room_key, d.day);
  return `<div class="feed-rd feed-r${roomTone(d.room_key)}" data-tg-tdrow="${esc(key)}"><span class="feed-dot" aria-hidden="true">${esc(roomInitial(labelOfRoom(d.room_key)))}</span><div class="feed-rdb"><span class="feed-rn">${esc(labelOfRoom(d.room_key))}</span><span class="feed-rl">${esc(dayLabel(d.day))} 하루 전체</span></div><button type="button" class="feed-small" data-tg-restore-day="${esc(key)}">되살리기</button></div>`;
}
// FILES-다시그리기메뉴자리: 20초 재조회 등으로 목록·상세를 다시 그려도 열린 ⋯ 메뉴는 같은 줄의 새 칸에 붙는다(공용 keepMenus).
let tgMenus = []; const TG_SPOT = {attrs:['data-tg-rdmore', 'data-tg-more', 'data-tg-head-more', 'data-tg-person-more', 'data-tg-folder-more'], zones:['#tgList', '#tgDetail', '[data-tg-swipe]']};
const paintListKept = () => keepMenus(tgMenus, TG_SPOT, paintListNow);
function paintList() { hold.afterHold(paintListKept); }
function paintListNow() {
  const box = $('#tgList');
  if (!state.loaded) { box.innerHTML = headHtml() + waitHtml({rows:6, h:34}); return; }
  if (state.missing) { box.innerHTML = headHtml() + '<p class="feed-empty" data-tg-empty="ready">준비 중이에요. 텔레그램 수집이 연결되면 여기에 보여요.</p>'; return; }
  if (state.error) { box.innerHTML = headHtml() + `<p class="feed-empty" role="status">${esc(state.error)} <button type="button" class="feed-text-btn" data-tg-retry>다시 시도</button></p>`; return; }
  const tail = `<p class="feed-status" data-tg-status role="status">${statusHtml()}</p>` + (state.sel ? '' : undoHtml());
  if (state.mode === 'senders') { box.innerHTML = headHtml() + sendersBodyHtml() + `<p class="feed-status" data-tg-status role="status">${statusHtml()}</p>`; return; }
  if (state.mode === 'archive') { box.innerHTML = headHtml() + lostHtml() + `<div class="feed-feed" data-tg-archive>${archivedRooms(state.rooms, state.lines).map(archiveRowHtml).join('')}</div>` + tail; return; }
  if (state.mode === 'trash') {
    const days = state.trashedDays.length ? `<div class="feed-grp">삭제한 날 ${state.trashedDays.length}</div>${state.trashedDays.map(trashDayRowHtml).join('')}` : '', items = state.trashed.length ? `<div class="feed-grp">삭제한 소식 ${state.trashed.length}</div>${state.trashed.map(trashRowHtml).join('')}` : '';
    box.innerHTML = headHtml() + `<div class="feed-feed">${days}${items}</div>` + tail; return;
  }
  const older = state.end ? '' : '<div class="feed-older"><button type="button" class="feed-text-btn" data-tg-older>이전 날 더 보기</button></div>';
  // 고정한 소식 띠는 두 보기 모두 같은 자리(목록 시작 높이를 맞춘다). 방별에서 누르면 그 방이 열린다.
  const pins = pinnedOf(state.pins);
  const pinbar = pins.length ? `<button type="button" class="feed-pinbar" data-tg-pin-open="${esc(pins[0].id)}" data-tg-pinbar><span class="feed-pt">${esc(pins[0].room_label)} · ${esc(sumOf(pins[0]) || pins[0].title || '')}</span><span class="feed-cnt">고정 ${pins.length}</span></button>` : '';
  if (byNow() === 'room') { box.innerHTML = headHtml() + lostHtml() + pinbar + `<div class="feed-feed">${roomListHtml()}</div>${older}` + tail; fitFolderChips(box); return; }
  // TG-방고정: 거르기 칸(요청·안 본 것)을 고른 동안은 고정 칸 없이 거른 줄만 보인다.
  const pinned = state.filter ? [] : pinnedRooms(state.rooms, [...state.lines, ...state.pinLines], {folder:state.folder});
  const lines = withoutPinned(filterLines(liveLines(state.lines, {folder:state.filter ? '' : state.folder}), state.filter, {byLine:state.asks?.byLine, seen:state.seen, keep:selKey()}), pinned).filter(lineHit);
  const groups = groupLines(lines), pinShown = pinned.filter(pinHit);
  const top = pinShown.length ? `<div class="feed-pinrooms" data-tg-pinrooms role="group" aria-label="고정한 방">${pinShown.map(pinRowHtml).join('')}</div>` : '';
  const feed = top + (groups.length ? groups.map(g => `<div class="feed-day feed-day-center" data-tg-day="${esc(g.day)}">${esc(dayLabel(g.day))}</div>${g.rows.map(l => rowHtml(l)).join('')}`).join('') : pinShown.length ? '' : listQ ? emptyHtml('맞는 소식 없음') : pinned.length ? '' : noneHtml());
  box.innerHTML = headHtml() + lostHtml() + pinbar + `<div class="feed-feed">${feed}</div>${older}` + tail;
  fitFolderChips(box);
}
// UI-칩줄두줄: 칸 줄(전체·요청·안 본 것·폴더…·+ 폴더·보관함·⋯)은 두 줄 + [더보기 ▾](공용 chip-rows.js). 접히는 것은 고르지 않은 폴더 칩뿐이고,
// 보기 전환·[전체]·거르기 칩·[+ 폴더]·[보관함]·⋯는 늘 보인다. 줄을 다시 그려도 펼침은 이 화면을 보는 동안 이어진다(저장 안 함).
const fitFolderChips = box => fitChipRows(box.querySelector('.feed-chiprow'), {key:'telegram', keep:el => !el.matches('[data-tg-folder]:not([data-tg-folder=""])') || el.getAttribute('aria-pressed') === 'true'});
function openLinkHtml(line, summary, room = state.sel?.room) {
  const t = openTarget({room_key:room, chat_username:line?.chat_username, open_ref:summary?.openRef});
  if (t.kind === 'link') return `<a class="feed-open" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" data-tg-openlink>텔레그램에서 열기</a>`;
  return '<button type="button" class="feed-open" data-tg-opencopy>텔레그램에서 열기</button>';
}
// 고치기 상자(그 자리에서 입력으로 바뀜): 아래 오른쪽 [취소][저장 Ctrl+↵], 아래 왼쪽 작은 [AI 원래 요약으로](고친 값이 있을 때만).
function sumeditHtml(se) {
  const dis = se.busy ? ' disabled' : '';
  const head = se.kind === 'day' ? `<textarea rows="1" class="feed-edit-input" data-tg-se-head data-autogrow data-enter-field="single" autocomplete="off" aria-label="목록에 보이는 한 줄" placeholder="목록에 보이는 한 줄 (${SUMEDIT.HEADLINE_MAX}자까지)"${dis}>${esc(se.headline)}</textarea>` : '';
  const rows = se.kind === 'day' ? Math.min(10, Math.max(4, se.value.split('\n').length + 1)) : 3;
  const area = `<textarea data-autogrow class="feed-edit-input feed-se-area" data-tg-se-text rows="${rows}" aria-label="${se.kind === 'day' ? '그날 요약 (한 줄에 요약 한 줄)' : '요약'}" autocomplete="off"${dis}>${esc(se.value)}</textarea>`;
  const orig = se.edited ? `<button type="button" class="feed-text-btn feed-se-orig" data-tg-se-orig${dis}>초안으로 되돌리기</button>` : '';
  return `<div class="feed-se" data-tg-se data-enter-save="[data-tg-se-save]">${head}${area}<div class="feed-se-actions">${orig}<span class="feed-status" role="status">${esc(se.status)}</span><button type="button" class="feed-small" data-tg-se-cancel${dis}>취소</button><button type="button" class="feed-small primary" data-tg-se-save${dis}>저장</button></div></div>`;
}
// S69-95 NOTE-메모넓히기: 펼친 소식 한 건의 원문 아래 메모 칸(노트·저장한 글과 같은 부품, memo-thread.js createMemoSlots — 다시 그려도 같은 칸).
// 원문 제목 사본은 방 이름 · 소식 한 줄. 이 화면은 운영자 기능(서버 허용 표)일 때만 열리고, 메모 표도 넣을 때 같은 검사를 한다(DB 20261125060000).
const tgMemos = createMemoSlots({cls:'tg-memos'});
function mountTgMemos(box) {
  tgMemos.mount(box, key => {
    const id = key.startsWith('telegram:') ? key.slice(9) : '', r = id ? itemOf(id) : null;
    return r ? {type:'telegram', id:r.id, title:[oneLineOf(r.room_label) || '텔레그램', sumOf(r) || r.title || ''].filter(Boolean).join(' · ')} : null;
  });
}
function itemHtml(r) {
  if (state.se?.kind === 'item' && state.se.id === r.id) return `<div class="feed-di is-open" data-tg-di="${esc(r.id)}"><div class="feed-di-row"><span class="feed-at">${esc(hhmm(r.occurred_at))}</span><div class="feed-se-wrap">${sumeditHtml(state.se)}</div></div></div>`;
  const on = state.open.has(r.id);
  const body = on ? `${state.link?.rowId === r.id ? linkBoxHtml(state.link, state.orgs, 'tg') : ''}${rawHtml(r)}${memoSlotHtml('telegram', r.id, 'tg-memo-slot')}` : '';
  const ask = state.asks?.byItem.get(String(r.id).toLowerCase()) || '';
  return `<div class="feed-di${on ? ' is-open' : ''}${ask ? ' is-ask' : ''}${state.rsel && state.found === r.id ? ' is-found' : ''}" data-tg-di="${esc(r.id)}"><div class="feed-di-row"><span class="feed-at">${esc(hhmm(r.occurred_at))}</span><button type="button" class="feed-dib" data-tg-open="${esc(r.id)}" aria-expanded="${on}"><span class="feed-tx">${esc(sumOf(r) || r.title || '')}</span>${ask ? `<span class="feed-ask" data-tg-ask>${esc(`${ASK_TAG} · ${ask}`)}</span>` : ''}<span class="feed-ft"><span>원문 ${Number(r.raw_count) || 0}</span>${isItemEdited(r, state.edits) ? '<span class="feed-edited">수정됨</span>' : ''}${r.pinned_at ? '<span class="feed-pin">고정</span>' : ''}${r.organization_id ? `<span>${esc(orgName(state.orgs, r.organization_id) || '')}</span>` : ''}</span></button><button type="button" class="feed-more" data-tg-more="${esc(r.id)}" aria-haspopup="true" aria-expanded="false" aria-label="소식 메뉴">${MORE}</button></div>${body}</div>`;
}
function rawHtml(r) {
  const raw = state.raw.get(r.id);
  if (!raw || raw.loading) return waitHtml({rows:3});
  if (raw.error) return failHtml({retry:'data-tg-raw-retry', text:'원문을 불러오지 못했어요'});
  if (!raw.raw_text) return emptyHtml('원문 없음 · 원본은 Drive');
  const canName = names.canName(r.room_key, r.day), rows = rawRows(telegramLines(raw.raw_text), names.index(), r.room_key, r.day, {canName});
  const editing = state.sedit?.kind === 'raw' && state.sedit.rowId === r.id ? state.sedit.label : '';
  return `<div class="feed-raw${canName ? ' feed-raw-wide' : ''}" data-tg-raw>${rows.map((l, i) => rawLineHtml(l, editing, rawMoreKey(r.id, i))).join('')}</div>`;
}
function paintDetail() {
  const box = $('#tgDetail'), sel = state.sel;
  if (state.rsel) { paintRoomDetail(box); return; }
  // UI-전수디자인점검 F23: 고른 방이 없으면 오른쪽 칸을 그리지 않는다(paint()가 칸을 숨겨 목록이 넓어짐). 방을 저절로 고르지는 않는다(고르면 '봤음'이 서버에 남음).
  if (!sel) { roomSeen?.disconnect(); box.replaceChildren(); return; }
  const d = detailOf(), line = lineAt(sel.room, sel.day), items = d?.items || [];
  const label = line?.room_label || items[0]?.room_label || state.rooms.get(sel.room)?.room_label || '텔레그램 방', nb = neighborDays(state.lines, sel.room, sel.day);
  const back = pc.matches ? '' : '<button type="button" class="back-text" data-tg-back>‹ 소식</button>';
  const dedit = dayEdit(state.edits, sel.room, sel.day), sum = d?.items ? daySummary(d.parts, items, {partsKnown:d.parts !== null, edit:dedit}) : null;
  const head = `<div class="feed-detail-head">${back}<span class="feed-detail-name feed-r${roomTone(sel.room)}"><span class="feed-rn">${esc(label)}</span></span>${openLinkHtml(line, line?.arch ? {openRef:line.first_id} : sum)}</div>`;
  const nav = `<div class="feed-daynav"><button type="button" class="feed-nav" data-tg-nav="prev" aria-label="이전 날"${nb.prev || !state.end ? '' : ' disabled'}>‹</button><span class="feed-navday" data-tg-navday>${esc(dayLabel(sel.day))}</span><button type="button" class="feed-nav" data-tg-nav="next" aria-label="다음 날"${nb.next ? '' : ' disabled'}>›</button></div>`;
  const note = state.note ? `<p class="feed-notice" role="status" data-tg-note>${esc(state.note)}</p>` : '';
  roomSeen?.disconnect();
  box.innerHTML = `${head}${nav}${note}<div class="feed-detail" data-tg-detail="${esc(selKey())}">${dayBodyHtml(sel.room, sel.day, d, sum, dedit)}<p class="feed-status" data-tg-detail-status role="status">${statusHtml()}</p></div>${undoHtml()}`;
  mountTgMemos(box); paintTgMarks(box); fitRawFolds(box); revealTg(box); jumpTo(box); readNeeded(); fitAll(box); // UI-줄입력늘어나기: 목록 한 줄 고치기 칸은 글 전체가 보이게
}
// 방·날 하나의 몸통: 요약 상자(고치기·복사) + 그날 소식 줄. 날짜별 상세와 방별 상세가 같이 쓴다. 단추의 값은 그 방·날 열쇠.
function dayBodyHtml(room, day, d, sum, dedit, {fold = false} = {}) {
  if (!d || d.loading) return waitHtml({rows:4});
  if (d.error) return failHtml({retry:'data-tg-retry', text:'이 방의 소식을 불러오지 못했어요'});
  const items = d.items || [], key = rdKey(room, day);
  if (d.arch) return archDayHtml(room, day, key, fold);
  const title = fold && sum.kind === 'titles' ? '요약 없음' : day === kstDay() ? '오늘 요약' : '그날 요약';
  const editing = state.se?.kind === 'day' && state.se.room === room && state.se.day === day;
  const lines = editing ? sumeditHtml(state.se) : sum.lines.length ? `${sum.shown.map(t => `<p class="feed-dl">${esc(t)}</p>`).join('')}${sum.rest.length ? `<details class="feed-sumrest"><summary>더 보기</summary>${sum.rest.map(t => `<p class="feed-dl">${esc(t)}</p>`).join('')}</details>` : ''}` : emptyHtml('요약 없음');
  const kind = sum.kind === 'titles' && !fold ? `${sum.old ? ' <span class="feed-badge" data-tg-old>AI 요약 이전 날</span>' : ''}` : '';
  const mark = dedit ? ' <span class="feed-edited">수정됨</span>' : '';
  const pen = editsOn() && !editing && sum.kind !== 'none' ? `<button type="button" class="copy-mini" data-tg-sumedit-day="${esc(key)}" data-ctx-read-item="수정" data-ctx-read-icon="edit" aria-label="요약 수정" title="요약 수정"><span aria-hidden="true">✎</span></button>` : '';
  // 방 상세(fold): 그날 소식 줄·원문은 접어 두고 상자 오른쪽 위 작은 [소식 n]·[원문 n]으로 펼친다.
  const on = fold && state.rexp.has(key), rawOn = on && items.length > 0 && items.every(r => state.open.has(r.id)), l = fold ? lineAt(room, day) : null;
  const nItems = l?.item_count ?? items.length, nRaw = l?.raw_count ?? items.reduce((n, r) => n + (Number(r.raw_count) || 0), 0);
  const tg = fold && items.length ? `<button type="button" class="row-act feed-rexp" data-tg-rexp="${esc(key)}" aria-expanded="${on}">소식 ${nItems}</button><button type="button" class="row-act feed-rexp" data-tg-rraw="${esc(key)}" aria-expanded="${rawOn}">원문 ${nRaw}</button>` : '';
  const sumBox = `<div class="feed-daybox" data-tg-daybox data-ctx-read data-kind="${sum.kind}"><div class="feed-k-row"><p class="feed-k">${title}${kind}${mark}</p><span class="feed-k-btns">${tg}${pen}${sum.lines.length && !editing ? copyButtonHtml(`data-tg-daycopy="${esc(key)}" data-ctx-read-item="복사" data-ctx-read-icon="copy"`) : ''}</span></div>${lines}</div>`;
  if (fold && !on) return sumBox + (items.length ? '' : emptyHtml('소식 없음'));
  // AI 정리가 있는 날도 그날 대화를 수집함에서 이어 볼 수 있다(누를 때만 읽는다).
  const all = state.archOpen.has(key), whole = arch.off() ? '' : `<div class="feed-older"><button type="button" class="row-act feed-rexp" data-tg-whole="${esc(key)}" aria-expanded="${all}">${all ? '대화 접기' : '대화 전체'}</button></div>${all ? msgsHtml(room, day, key) : ''}`;
  return sumBox + (items.length ? `<div class="feed-ditems"${fold ? ` data-tg-ritems="${esc(key)}"` : ''}>${items.map(itemHtml).join('')}</div>` : emptyHtml('소식 없음')) + whole;
}
// ---------- 수집함 원문(요청 5420): AI 정리가 없는 날. 날짜별 상세는 바로 원문, 방별은 마지막 글 한 줄 + [대화 n]을 누르면 원문.
function archDayHtml(room, day, key, fold) {
  if (!fold) return msgsHtml(room, day, key);
  const l = lineAt(room, day), on = state.rexp.has(key);
  return `<div class="feed-daybox" data-tg-daybox data-kind="messages"><div class="feed-k-row"><p class="feed-k">그날 대화</p><span class="feed-k-btns"><button type="button" class="row-act feed-rexp" data-tg-rexp="${esc(key)}" aria-expanded="${on}">대화 ${l?.msg_count || ''}</button></span></div>${on ? '' : `<p class="feed-dl">${esc(l?.headline || '')}</p>`}</div>${on ? msgsHtml(room, day, key) : ''}`;
}
const ARCH = 'arch:'; // 원문 줄의 [이름 붙이기]가 쓰는 자리 이름(소식 ID 자리)
// 원문 칸. 무엇을 그릴지는 arch.state가 정한다: 안 읽음·읽는 중 = 기다림, 못 읽음 = 실패 줄 [다시], 다 읽었는데 비었을 때만 '원문 없음'.
// 안 읽은 채 그린 칸은 needMsgs에 적어 두고, 그린 뒤 readNeeded가 읽는다 — 어느 길로 열었든 보이는 원문은 읽힌다.
let needMsgs = new Map();
function msgsHtml(room, day, key) {
  const s = arch.state(room, day), b = arch.box(room, day), rows = b?.rows || [], busy = s === 'unread' || s === 'reading';
  if (s === 'unread') needMsgs.set(key, {room, day});
  const fail = `<div data-tg-msgs-fail="${esc(key)}">${failHtml({retry:'data-tg-msgs-retry', text:rows.length ? '이어지는 대화를 불러오지 못했어요' : '대화를 불러오지 못했어요'})}</div>`;
  if (!rows.length) return busy ? waitHtml({rows:4}) : s === 'failed' ? fail : emptyHtml('원문 없음 · 원본은 Drive');
  const canName = names.canName(room, day), editing = state.sedit?.kind === 'raw' && state.sedit.rowId === ARCH + key ? state.sedit.label : '';
  const list = archRows(rows, {ids:arch.ids(), labels:names.labels(room, day), index:names.index(), canName});
  const wait = `<div class="feed-older">${waitInlineHtml()}</div>`, act = (attr, text) => `<div class="feed-older"><button type="button" class="row-act feed-rexp" ${attr}="${esc(key)}">${text}</button></div>`;
  const at = side => (b.at !== side ? '' : busy ? wait : s === 'failed' ? fail : '');
  const top = at('head') || (b.start ? '' : act('data-tg-msgs-before', '앞 대화 더 보기')), tail = at('tail') || (b.end || busy ? '' : act('data-tg-msgs-more', '이어서 더 보기'));
  return `${top}<div class="feed-raw${canName ? ' feed-raw-wide' : ''}" data-tg-msgs="${esc(key)}">${list.map(l => rawLineHtml(l, editing, rawMoreKey(ARCH + key, l.id))).join('')}</div>${tail}`;
}
// 읽기(약속)가 끝나면 그 방·날이 아직 보이는 동안만 다시 그린다. 그사이 목록을 새로 읽었어도(run) 그린다 — 로그인이 바뀐 때만 버린다.
async function follow(room, day, wait) {
  const st = state; await wait;
  if (st === state && (state.rsel === room || state.sel?.room === room && state.sel.day === day)) paintDetail();
}
function showMsgs(room, day, wait) { paintDetail(); return follow(room, day, wait); }
function readNeeded() { const list = needMsgs; needMsgs = new Map(); for (const {room, day} of list.values()) if (arch.state(room, day) === 'unread') void follow(room, day, arch.open(room, day)); }
// 못 읽은 원문을 다시 열었으면 다시 읽는다. 읽기 시작했으면 true.
function retryMsgs(room, day) { if (arch.state(room, day) !== 'failed') return false; void follow(room, day, arch.open(room, day)); return true; }
function toggleWhole(key) {
  const k = splitRdKey(key); if (!k) return;
  if (state.archOpen.has(key)) { state.archOpen.delete(key); if (state.sedit?.rowId === ARCH + key) endEdit(); paintDetail(); } else { state.archOpen.add(key); retryMsgs(k.room, k.day); paintDetail(); }
  $(`#tgDetail [data-tg-whole="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
}
function moreMsgs(key) { const k = splitRdKey(key); if (k) void showMsgs(k.room, k.day, arch.more(k.room, k.day)); }
function againMsgs(key) { const k = splitRdKey(key); if (k && retryMsgs(k.room, k.day)) paintDetail(); }
// 앞 대화를 위에 붙여도 보던 글은 제자리: 맨 앞 글의 자리를 재어 두고 그린 뒤 그만큼 굴린다.
async function beforeMsgs(key) {
  const k = splitRdKey(key), id = k && arch.box(k.room, k.day)?.rows[0]?.message_id; if (!id) return;
  const at = () => $(`#tgDetail [data-tg-msgs="${CSS.escape(key)}"] [data-tg-msg="${CSS.escape(String(id))}"]`), wait = arch.before(k.room, k.day);
  paintDetail(); await wait; const top = at()?.getBoundingClientRect().top; if (top === undefined) return;
  paintDetail(); const el = at(); if (el) scrollBox(el).scrollBy({top:el.getBoundingClientRect().top - top, behavior:'instant'});
}
function scrollBox(el) { for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return n; return document.scrollingElement; }
const daySum = (room, day, d) => { const dedit = dayEdit(state.edits, room, day); return {dedit, sum:d?.items ? daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:dedit}) : null}; };
// TG-방별보기: 방 상세 — 머리(방 이름 · 텔레그램에서 열기) 아래 그 방의 날을 최근부터 이어서. 끝의 [이전 날 더 보기]가 화면에 보이면 저절로 이어 불러온다.
let roomSeen = null;
function paintRoomDetail(box) {
  const room = state.rsel, days = roomDays(allLines(), room), page = roomPage(days, state.rshown, {end:state.end});
  const latest = days[0] ? lineAt(room, days[0]) : null, label = labelOfRoom(room);
  const first = days[0] ? daySum(room, days[0], dayOf(room, days[0])).sum : null;
  // 방 상세의 '‹ 소식'은 data-tg-roomback도 단다: 폰에서도 맨 위 머리 줄(화면 찾기 칸)을 감추지 않는다(feed.css).
  const back = pc.matches ? '' : '<button type="button" class="back-text" data-tg-back data-tg-roomback>‹ 소식</button>';
  const head = `<div class="feed-detail-head">${back}<span class="feed-detail-name feed-r${roomTone(room)}"><span class="feed-rn">${esc(label)}</span></span>${openLinkHtml(latest, latest?.arch ? {openRef:latest.first_id} : first, room)}</div>`;
  const note = state.note ? `<p class="feed-notice" role="status" data-tg-note>${esc(state.note)}</p>` : '';
  const dayHtml = day => { const d = dayOf(room, day), {sum, dedit} = daySum(room, day, d); return `<section class="feed-rday" data-tg-rday="${esc(rdKey(room, day))}" aria-label="${esc(dayLabel(day))}"><h3 class="feed-day feed-rday-head">${esc(dayLabel(day))}</h3>${dayBodyHtml(room, day, d, sum, dedit, {fold:true})}</section>`; };
  const more = state.rbusy ? `<div class="feed-older">${waitInlineHtml()}</div>` : page.more ? '<div class="feed-older"><button type="button" class="feed-text-btn" data-tg-rolder>이전 날 더 보기</button></div>' : '';
  const body = page.days.length ? page.days.map(dayHtml).join('') : arch.failed() ? '' : emptyHtml('불러온 기간에 소식이 없어요');
  // 다시 그려도(소식·원문이 늦게 와도) 초점은 같은 단추·찾기 칸(글자·커서 그대로)에 남는다.
  const fo = keptFocus(box);
  box.innerHTML = `${head}${findHtml()}${note}<div class="feed-detail feed-rdays" data-tg-roomdetail="${esc(room)}">${lostHtml()}${body}${more}<p class="feed-status" data-tg-detail-status role="status">${statusHtml()}</p></div>${undoHtml()}`;
  mountTgMemos(box); // 다시 그린 자리에 같은 메모 칸을 먼저 끼운다(재기 전에 — 높이가 잠깐 줄어 스크롤이 밀리지 않게)
  fo?.();
  paintTgMarks(box); fitRawFolds(box); revealTg(box); jumpTo(box); readNeeded();
  roomSeen?.disconnect(); roomSeen = null;
  const tail = box.querySelector('[data-tg-rolder]');
  if (tail && !state.rstop && 'IntersectionObserver' in window) { roomSeen = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { roomSeen?.disconnect(); roomSeen = null; void moreRoomDays(); } }, {rootMargin:'0px 0px 200px 0px'}); roomSeen.observe(tail); }
}

const KEEP_FOCUS = ['data-tg-open', 'data-tg-rexp', 'data-tg-rraw', 'data-tg-found-go'];
function keptFocus(box) {
  const el = document.activeElement; if (!el || !box.contains(el)) return null;
  const attr = KEEP_FOCUS.find(a => el.hasAttribute(a)); if (!attr) return null;
  const sel = `[${attr}${el.getAttribute(attr) ? `="${CSS.escape(el.getAttribute(attr))}"` : ''}]`;
  return () => box.querySelector(sel)?.focus({preventScroll:true});
}
// S67-45 방 상세 찾은 소식 줄(머리 바로 아래). 찾을 글자는 맨 위 칸(S70-57 화면 찾기, Enter = runFind, 비우면 닫힘). 찾은 줄을 누르면 goFound.
function findHtml() {
  const f = state.find, rows = f.rows;
  if (f.busy) return `<div class="feed-found">${waitInlineHtml()}</div>`;
  if (f.error) return `<p class="feed-status" role="status" data-tg-find-status>${esc(f.error)}</p>`;
  if (!rows) return '';
  if (!rows.length) return emptyHtml('찾은 소식 없음', {attrs:'data-tg-find-status'});
  const list = rows.map(r => `<button type="button" class="row-act feed-found-row${state.found === r.id ? ' is-found' : ''}" data-tg-found-go="${esc(r.id)}"><span class="feed-at">${esc(roomDayText(r.day))} ${esc(hhmm(r.occurred_at))}</span><span class="feed-tx">${esc(roomFindSnippet(r, f.needle))}</span></button>`).join('');
  const more = rows.length >= ROOM_FIND_LIMIT ? ` · 최근 ${ROOM_FIND_LIMIT}개만` : '';
  return `<div class="feed-found" data-tg-found role="group" aria-label="찾은 소식"><p class="feed-found-n" role="status" data-tg-find-status>찾은 소식 ${rows.length}${more}</p>${list}</div>`;
}
const findFloor = () => addDays(kstDay(), -(LIST_MAX_DAYS - 1));
async function runFind() {
  const f = state.find, room = state.rsel; if (!room || f.busy) return;
  const needle = roomFindNeedle(f.q);
  if (!needle) { state.find = {...freshFind(), q:f.q}; paintDetail(); return; }
  const me = run; f.busy = true; f.error = ''; f.needle = needle; paintDetail();
  try { const [feed, raw] = await Promise.all([readRoomFind(room, roomFindFilter(needle), findFloor(), ROOM_FIND_LIMIT, rt), roomDays(allLines(), room).length ? arch.find(room, roomFindFilter(needle, ARCH_FIND_COLS), findFloor(), ROOM_FIND_LIMIT) : []]), rows = mergeFound(feed, raw, ROOM_FIND_LIMIT); if (me !== run || state.find !== f) return; f.rows = rows; }
  catch { if (me !== run || state.find !== f) return; f.rows = null; f.error = '찾지 못했어요. 다시 시도해 주세요.'; }
  f.busy = false; paintDetail();
}
// 찾은 소식으로: 그날이 아직 안 읽혔으면 이전 기간을 읽어 가며(120일 안) 찾고, 그날까지 그려 소식 줄을 펼친 뒤 그 원문을 펼쳐 그 자리로 옮긴다.
let jump = '';
// STAB-main간헐 1129: 방의 옛 날을 이어 읽는 중(rbusy)·다른 일 중(busy)에 찾은 줄을 누르면 그 누름이 말없이 버려졌다(눌러도 아무 일 없음).
// 누른 줄 하나를 기억해 두고, 하던 읽기가 끝나면 그 줄로 간다(메모리만, 방을 떠나면 지움).
let foundWait = '';
function goFoundWaiting() { const id = foundWait; foundWait = ''; if (id && !state.rbusy && !state.busy) void goFound(id); }
async function goFound(id) {
  const room = state.rsel, row = state.find.rows?.find(r => r.id === id); if (!room || !row) return;
  if (state.rbusy || state.busy) { foundWait = id; return; }
  foundWait = '';
  const me = run;
  if (!roomDays(allLines(), room).includes(row.day) && !state.end) {
    state.rbusy = true; state.status = ''; paintDetail();
    try { while (state.from > row.day && !state.end && await extend()); } catch { state.status = '이전 날을 불러오지 못했어요.'; }
    state.rbusy = false; if (me !== run || state.rsel !== room) return; paintList();
  }
  const at = roomDays(allLines(), room).indexOf(row.day);
  if (at < 0) { if (!state.status) state.status = '이 소식이 든 날은 목록에서 삭제했어요. 휴지통에서 되살리면 보여요.'; paintDetail(); return; }
  if (at + 1 > state.rshown) state.rshown = at + 1;
  const key = rdKey(room, row.day); state.rexp.add(key); state.found = id; jump = id; state.status = '';
  if (row.arch) { if (!lineAt(room, row.day)?.arch) state.archOpen.add(key); void ensureRoomDays(); void showMsgs(room, row.day, arch.around(room, row.day, row.message_id)); goFoundWaiting(); return; }
  state.open.add(id); paintDetail(); void ensureRoomDays(); void loadRaw(id); goFoundWaiting();
}
// 찾은 소식 줄이 그려지면 한 번만 그 자리로 옮기고 그 줄 단추에 초점(소식이 아직 안 읽혔으면 다음 그리기에서).
function jumpTo(box) {
  if (!jump) return;
  const msg = jump.startsWith('m:'), el = box.querySelector(msg ? `[data-tg-msg="${CSS.escape(jump.slice(2))}"]` : `[data-tg-di="${CSS.escape(jump)}"]`); if (!el?.getClientRects().length) return; // 칸이 아직 숨어 있으면 보인 뒤에(paintNow 끝)
  jump = ''; el.scrollIntoView({block:'center'}); el.querySelector('[data-tg-open]')?.focus({preventScroll:true});
}
// 그날 소식 줄 펼치기·접기. 접으면 그날 펼친 원문도 접는다(쓰던 조직 연결 요약이 있으면 먼저 묻는다).
function dayItemIds(key) { return state.dcache.get(key)?.items?.map(r => r.id) || []; }
function foldDay(key, again) {
  const ids = dayItemIds(key);
  if (state.link && ids.includes(state.link.rowId) && !dropLink(again)) return false;
  for (const id of ids) state.open.delete(id);
  if (state.sedit?.kind === 'raw' && (ids.includes(state.sedit.rowId) || state.sedit.rowId === ARCH + key)) endEdit();
  return true;
}
function toggleDayItems(key) {
  const at = splitRdKey(key);
  if (at && !state.rexp.has(key) && dayOf(at.room, at.day)?.arch) retryMsgs(at.room, at.day);
  if (state.rexp.has(key)) { if (!foldDay(key, () => toggleDayItems(key))) return; state.rexp.delete(key); }
  else state.rexp.add(key);
  paintDetail(); $(`#tgDetail [data-tg-rexp="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
}
function toggleDayRaws(key) {
  const ids = dayItemIds(key); if (!ids.length) return;
  if (state.rexp.has(key) && ids.every(id => state.open.has(id))) { if (!foldDay(key, () => toggleDayRaws(key))) return; }
  else { state.rexp.add(key); for (const id of ids) { state.open.add(id); void loadRaw(id); } }
  paintDetail(); $(`#tgDetail [data-tg-rraw="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
}

// 한 줄: 시간 · 말한 사람(이름 > 나 > 수집기 이름 > A) · 글. 이름 없는 라벨의 그 날 첫 줄에만 [이름 붙이기]. 편집 중이면 그 줄 바로 아래에 이름 상자.
// 접기 후보 중 실제로 6줄 안에 다 들어간 글(폴드 펼침 폭, PC 세 칸)은 [더보기]를 감춘다. 그린 직후 같은 그리기 안에서 한 번 잰다.
function fitRawFolds(box) {
  for (const b of box.querySelectorAll('[data-tg-rt-more][aria-expanded="false"]')) {
    const t = b.previousElementSibling;
    if (t && t.scrollHeight <= t.clientHeight + 1) { b.hidden = true; t.classList.remove('is-fold'); }
  }
}
// TG-원문폰배치: 폰(760px 이하)에서는 '시각 · 이름' 작은 한 줄 아래 글이 화면 폭 전체. 긴 글은 6줄로 접고 [더보기](펼친 상태는 state.more, 메모리만). PC는 세 칸 그대로.
function rawLineHtml(l, editing, moreKey) {
  const k = l.shown.kind, cls = `feed-who${k === 'label' ? '' : ' is-named'}${k === 'self' ? ' is-self' : ''}${l.same ? ' is-same' : ''}`;
  const fold = rawFoldable(l.text), more = fold && state.more.has(moreKey);
  const tag = l.tag ? `<button type="button" class="feed-whotag" data-tg-name-open="${esc(l.who)}" aria-label="${esc(l.who)} 이름 붙이기">이름 붙이기</button>` : '';
  const file = l.file ? `${l.text ? '<br>' : ''}${l.file.url ? `<a class="feed-open" href="${esc(l.file.url)}" target="_blank" rel="noopener noreferrer">${esc(l.file.text)}</a>` : esc(l.file.text)}` : '';
  const row = `<div class="feed-rm${l.id && state.found === `m:${l.id}` ? ' is-found' : ''}"${l.id ? ` data-tg-msg="${esc(l.id)}"` : ''}><span class="feed-at">${esc(l.at)}</span><span class="${cls}" title="${esc(l.shown.text)}">${esc(l.shown.text)}${tag}</span><span class="feed-rt${fold ? ` is-fold${more ? ' is-more' : ''}` : ''}">${l.forwarded ? '<span class="feed-faint">(전달)</span> ' : ''}${esc(l.text)}${file}</span>${fold ? `<button type="button" class="feed-rt-more" data-tg-rt-more="${esc(moreKey)}" aria-expanded="${more}">${more ? '접기' : '펼치기'}</button>` : ''}</div>`;
  return l.tag && editing === l.who ? row + sboxHtml() : row;
}

// ---------- 보낸 사람 이름 (TG-발언자이름)
const roomLabelOf = key => state.lines.find(l => l.room_key === key)?.room_label || '다른 방';
const peopleList = () => names.rows(roomLabelOf);
const personOf = id => peopleList().find(p => p.id === id) || null;
const paintEdit = () => { if (state.sedit?.kind === 'person') paintList(); else paintDetail(); };
function sboxHtml() {
  const e = state.sedit; if (!e) return '';
  const chips = names.chips(e.excludeId);
  const chipHtml = chips.length ? `<div class="feed-chips" role="group" aria-label="이미 있는 사람">${chips.map(c => `<button type="button" class="ds-chip feed-chip" data-tg-sbox-chip="${esc(c.id)}" aria-pressed="${c.id === e.chipId}"${e.busy ? ' disabled' : ''}>${esc(c.text)}</button>`).join('')}</div>` : '';
  const scope = e.keyed ? '<span class="feed-scope">같은 사람의 다른 소식에도 보입니다</span>' : '<span class="feed-scope is-one">이 방 이 날 소식에만 적용돼요</span>';
  return `<div class="feed-sbox" data-tg-sbox data-enter-save="[data-tg-sbox-save]"><p class="feed-sbox-title">${esc(e.title)}</p>${scope}
<input type="text" class="feed-edit-input" data-tg-sbox-input value="${esc(e.value)}" placeholder="${e.allowEmpty ? '비우면 직접 붙인 이름을 삭제해요' : '이름 (40자까지)'}" aria-label="이름" autocomplete="off"${e.busy ? ' disabled' : ''}>${chipHtml}
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(e.status)}</span><button type="button" class="feed-small" data-tg-sbox-cancel${e.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-sbox-save${e.busy ? ' disabled' : ''}>저장</button></div></div>`;
}
function manHtml(p, people) {
  const m = state.sman; if (!m) return '';
  if (m.kind === 'forget') {
    return `<div class="feed-sbox" data-tg-sman><p class="feed-sbox-title">'${esc(p.unnamed ? '이름 없음' : p.shown.text)}' 이름표를 삭제할까요?</p><p class="feed-sbox-note">소식 글은 그대로예요. 이 사람이 나온 ${p.rooms ? '곳은' : '자리는'} 다시 A·B로 보여요.</p>
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(m.status)}</span><button type="button" class="feed-small" data-tg-sman-cancel${m.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-sman-save${m.busy ? ' disabled' : ''}>삭제</button></div></div>`;
  }
  const others = people.filter(x => x.id !== p.id), to = others.find(x => x.id === m.to);
  const opts = others.map(x => `<option value="${esc(x.id)}"${x.id === m.to ? ' selected' : ''}>${esc(x.unnamed ? `이름 없음 · ${x.roomLabel} ${dayShort(x.last?.day)}` : x.shown.text)}</option>`).join('');
  return `<div class="feed-sbox" data-tg-sman data-enter-save="[data-tg-sman-save]"><p class="feed-sbox-title">다른 사람과 합치기</p>
<label class="feed-link-label" for="tgMergeTo">이 사람을 어느 사람 쪽으로 합칠까요</label>
<select id="tgMergeTo" class="feed-select" data-tg-sman-to${m.busy ? ' disabled' : ''}><option value="">선택하세요</option>${opts}</select>
<p class="feed-sbox-note">${esc(MERGE_NOTE)}${p.keyed && to?.keyed ? ` <strong>${esc(MERGE_BOTH_KEYED)}</strong>` : ''}</p>
<div class="feed-link-actions"><span class="feed-status" role="status">${esc(m.status)}</span><button type="button" class="feed-small" data-tg-sman-cancel${m.busy ? ' disabled' : ''}>취소</button><button type="button" class="feed-small primary" data-tg-sman-save${m.busy || !to ? ' disabled' : ''}>합치기</button></div></div>`;
}
function personHtml(p, people) {
  const panel = state.sedit?.kind === 'person' && state.sedit.personId === p.id ? sboxHtml() : state.sman?.id === p.id ? manHtml(p, people) : '';
  const day = dayShort(p.last?.day);
  const nm = p.unnamed ? `이름 없음 · ${esc(p.roomLabel || '연결된 소식 없음')}` : esc(p.shown.text);
  const src = p.source ? `<span class="feed-psrc${p.source === '직접' ? ' is-hand' : ''}">${p.source}</span>` : '';
  const mt = p.unnamed ? day : [p.rooms ? `방 ${p.rooms}` : '', day].filter(Boolean).join(' · ');
  const tag = p.unnamed ? `<button type="button" class="feed-whotag" data-tg-person-name="${esc(p.id)}">이름 붙이기</button>` : '';
  const name = p.unnamed ? '이름 없음' : p.shown.text;
  return `<div class="feed-person${p.unnamed ? ' is-un' : ''}" data-tg-person="${esc(p.id)}"><span class="feed-pnm">${nm}</span>${src}<span class="feed-pmt">${esc(mt)}</span>${tag}<button type="button" class="feed-more" data-tg-person-more="${esc(p.id)}" aria-haspopup="true" aria-expanded="false" aria-label="${esc(name)} 메뉴">${MORE}</button></div>${panel}`;
}
function sendersBodyHtml() {
  if (!names.whole() && !names.wholeFailed()) return waitHtml({rows:6});
  if (!names.whole()) return '<p class="feed-empty" data-tg-empty="senders" role="status">이름표를 아직 불러오지 못했어요. 소식은 A·B로 보여요. <button type="button" class="feed-text-btn" data-tg-retry>다시 시도</button></p>';
  const people = peopleList();
  if (!people.length) return emptyHtml('없음', {attrs: 'data-tg-empty="senders"'});
  const un = people.filter(p => p.unnamed), named = people.filter(p => !p.unnamed);
  const group = (title, list) => (list.length ? `<div class="feed-grp">${title}</div>${list.map(p => personHtml(p, people)).join('')}` : '');
  return `<div class="feed-people" data-tg-people>${group(`이름 없음 ${un.length}명 <span class="feed-faint">(A·B로 보임)</span>`, un)}${group(`이름 있음 ${named.length}명`, named)}</div>`;
}
async function startRawEdit(label, id) {
  const at = id.startsWith(ARCH) ? splitRdKey(id.slice(ARCH.length)) : null, r = at ? {id, room_key:at.room, day:at.day} : itemOf(id); if (!r || !names.canName(r.room_key, r.day) || state.busy) return;
  const me = run, sel = state.sel, rsel = state.rsel; await names.ensureRecent(); // 칩까지 한 번에(원문을 펼칠 때 미리 읽어 거의 늘 바로)
  if (me !== run || state.busy || state.sel !== sel || state.rsel !== rsel || !at && !state.open.has(id)) return;
  const sender = names.index()?.byLink.get(linkKey(r.room_key, r.day, label)) || null;
  state.sman = null;
  state.sedit = {kind:'raw', rowId:r.id, room_key:r.room_key, day:r.day, label, title:`${label}에 이름 붙이기`, value:'', chipId:'', keyed:!!sender?.keyed, excludeId:sender?.id || '', allowEmpty:false, status:'', busy:false};
  editLayer ||= window.KPTURouter?.layer?.open('telegram-sender-edit', {close:() => { editLayer = null; if (state.sedit?.kind === 'raw') { state.sedit = null; paintDetail(); } return true; }}) || null;
  paintDetail(); $('#tgDetail [data-tg-sbox-input]')?.focus({preventScroll:false});
}
function startPersonEdit(id) {
  const p = personOf(id); if (!p || state.busy) return;
  if (!p.last) { state.status = '이 사람이 나온 소식이 없어서 이름을 붙일 수 없어요.'; paintList(); return; }
  endEdit(); state.sman = null;
  state.sedit = {kind:'person', personId:id, room_key:p.last.room_key, day:p.last.day, label:p.last.label, title:p.unnamed ? '이름 붙이기' : '이름 바꾸기', value:p.hasName ? p.shown.text : '', chipId:'', keyed:p.keyed, excludeId:id, allowEmpty:p.hasName, status:'', busy:false};
  state.status = ''; paintList(); $('#tgList [data-tg-sbox-input]')?.focus({preventScroll:false});
}
function startMan(id, kind) {
  if (!personOf(id) || state.busy) return;
  endEdit(); state.sman = {id, kind, to:'', status:'', busy:false}; state.status = ''; paintList();
  $(`#tgList [data-tg-sman] ${kind === 'merge' ? '[data-tg-sman-to]' : '[data-tg-sman-save]'}`)?.focus({preventScroll:false});
}
// 이름 상자·합치기·지우기 창을 닫는다(저장하지 않음). 폰의 뒤로가기도 같은 길로 닫힌다.
function endEdit() { state.sedit = null; const l = editLayer; editLayer = null; l?.close(); }
function cancelPanel() {
  const kind = state.sedit?.kind, person = state.sedit?.personId || state.sman?.id; state.sman = null; endEdit();
  if (kind === 'raw') { paintDetail(); $('#tgDetail [data-tg-name-open]')?.focus({preventScroll:true}); }
  else { paintList(); $(`#tgList [data-tg-person="${CSS.escape(person || '')}"] button`)?.focus({preventScroll:true}); }
}
function saveName() {
  const e = state.sedit; if (!e || e.busy || state.busy) return;
  const c = cleanName(e.value), clear = e.allowEmpty && !String(e.value).trim();
  if (!c.ok && !clear) { e.status = NAME_ERROR_TEXT[c.error]; paintEdit(); return; }
  e.busy = true; e.status = ''; paintEdit();
  return guarded(async current => {
    const res = await setSenderName(e.room_key, e.day, e.label, clear ? '' : c.name, rt); if (!current()) return;
    if (!res.ok) { e.busy = false; e.status = SENDER_FAIL_TEXT[res.error] || SENDER_FAIL_TEXT.REFUSED; if (res.error === 'GONE' || res.error === 'UNKNOWN') await reloadSenders(); return; }
    // 이미 있는 사람을 칩으로 골랐고 이번에 새로 생긴 열쇠 없는 사람이면 그 사람에게 합친다(열쇠가 사라질 일이 없는 경우만).
    let note = '';
    if (!clear && e.chipId && res.keyed === false && res.id && res.id !== e.chipId) { const m = await mergeSenders(res.id, e.chipId, rt); if (!current()) return; if (!m.ok) note = ' 같은 사람으로 묶지는 못했어요.'; }
    const ok = await reloadSenders(); if (!current()) return;
    state.sedit = null; const l = editLayer; editLayer = null; l?.close();
    state.status = (clear ? '직접 붙인 이름을 삭제했어요.' : '이름을 붙였어요.') + note + (ok ? '' : ' 목록은 다시 불러오지 못했어요.');
  }).then(() => { if (!state.sedit) (state.mode === 'senders' ? $('#tgList [data-tg-shelf-back]') : $('#tgDetail [data-tg-more]'))?.focus({preventScroll:true}); });
}
function saveMan() {
  const m = state.sman; if (!m || m.busy || state.busy) return; const p = personOf(m.id); if (!p) return;
  if (m.kind === 'merge' && !m.to) return;
  m.busy = true; m.status = ''; paintList();
  return guarded(async current => {
    const res = m.kind === 'merge' ? await mergeSenders(m.id, m.to, rt) : await forgetSender(m.id, rt); if (!current()) return;
    if (!res.ok) { m.busy = false; m.status = SENDER_FAIL_TEXT[res.error] || SENDER_FAIL_TEXT.REFUSED; if (res.error === 'GONE' || res.error === 'UNKNOWN') await reloadSenders(); return; }
    const ok = await reloadSenders(); if (!current()) return;
    state.sman = null; state.status = (m.kind === 'merge' ? '합쳤어요.' : '이름표를 삭제했어요.') + (ok ? '' : ' 목록은 다시 불러오지 못했어요.');
  }).then(() => { if (!state.sman) $('#tgList [data-tg-shelf-back]')?.focus({preventScroll:true}); });
}

// 나로 표시·빼기(TODO-내일만 3). 저장은 서버(app_tg_sender_set_self)뿐이고, 끝나면 이름표를 다시 읽는다.
const personSelf = id => names.people()?.find(s => s.id === id)?.is_self === true;
function saveSelf(id, self) {
  const p = personOf(id); if (!p || state.busy) return;
  endEdit(); state.sman = null; state.status = ''; paintList();
  return guarded(async current => {
    const res = await setSenderSelf(id, self, rt); if (!current()) return;
    if (!res.ok) { state.status = SENDER_FAIL_TEXT[res.error] || SENDER_FAIL_TEXT.REFUSED; if (res.error === 'GONE' || res.error === 'UNKNOWN') await reloadSenders(); return; }
    const ok = await reloadSenders(); if (!current()) return;
    state.status = (self ? `나로 표시했어요. ${res.keyed ? '다음 소식부터 내가 한 부탁은 잊지 말기에 오르지 않아요.' : '이 방 이 날 소식에만 적용돼요.'}` : '나 표시를 뺐어요.') + (ok ? '' : ' 목록은 다시 불러오지 못했어요.');
  }).then(() => $(`#tgList [data-tg-person="${CSS.escape(id)}"] button`)?.focus({preventScroll:true}));
}

// ---------- actions
// NAV-PC뒤로직전2: 날짜별 상세의 주소 키 rday = '방:날짜'(라우터 PLACE_VALUE 모양). 새로고침·‹ ›가 같은 날을 다시 연다.
const pickDay = (room, day) => { const v = `${room}:${day}`; return /^[A-Za-z0-9_.:-]{1,80}$/.test(v) ? v : ''; };
const splitPickDay = v => { const s = String(v || ''), at = s.lastIndexOf(':'); return at > 0 && at < s.length - 1 ? {room:s.slice(0, at), day:s.slice(at + 1)} : null; };
// 방 상세 열기. item: 열자마자 원문을 펼칠 소식. 폰은 router layer 한 칸(뒤로가기 = 목록).
// NAV-PC뒤로직전2: picked = 사람이 PC 목록에서 고른 날 → 뒤로 한 칸(router pick). 앞뒤 날(navDay)·새로고침으로 연 날은 자리만 적는다.
// message: 그 메시지가 바로 보이게 연다(요약이 있는 날은 [대화 전체]를 편 채). 그날 그런 메시지가 없으면 그날 처음.
function select(room, day, item = '', {picked = false, message = ''} = {}) {
  if (state.link && !dropLink(() => select(room, day, item, {picked, message}))) return;
  if (state.sedit?.kind === 'raw') endEdit();
  const shown = !!state.rsel || !!state.sel;
  reveal = '';
  state.rsel = ''; state.sel = {room, day}; state.status = ''; state.note = ''; state.open = new Set(item ? [item] : []); state.archOpen = new Set(); state.more = new Set(); state.found = jump = ''; undo = null; markSeen(room, day);
  if (message) { state.archOpen.add(rdKey(room, day)); state.found = jump = `m:${message}`; void follow(room, day, arch.around(room, day, message).then(() => { if (jump === `m:${message}` && arch.state(room, day) !== 'failed' && !arch.has(room, day, message)) jump = ''; })); }
  if (!pc.matches) layer ||= window.KPTURouter?.layer?.open('telegram-day', {reopen:() => select(room, day), close:() => { layer = null; closeDetail({fromBack:true}); return true; }}) || null;
  const rday = pickDay(room, day);
  window.KPTURouter?.setPlace?.('telegram', {room:null, rday:rday || null});
  if (picked && pc.matches && rday) window.KPTURouter?.pick?.record?.('telegram', {rday}, {fromNone:!shown});
  paint(); void ensureDetail().then(() => { if (item) void loadRaw(item); });
  (pc.matches ? $(`#tgList [data-tg-rdopen="${CSS.escape(rdKey(room, day))}"]`) : $('#tgDetail [data-tg-back]'))?.focus({preventScroll:true});
}
function closeDetail({fromBack = false, quiet = false} = {}) {
  const key = selKey(), room = state.rsel; state.sel = null; state.rsel = ''; state.rbusy = false; foundWait = ''; state.link = null; if (room || key) window.KPTURouter?.setPlace?.('telegram', {room:null, rday:null}); state.note = ''; state.open = new Set(); state.more = new Set(); if (state.sedit?.kind === 'raw') endEdit();
  const l = layer; layer = null; if (!fromBack) l?.close();
  if (quiet) return;
  paint(); $(room ? `#tgList [data-tg-roomopen="${CSS.escape(room)}"]` : `#tgList [data-tg-rdopen="${CSS.escape(key)}"]`)?.focus({preventScroll:true});
}
// TG-방별보기: 방 상세(방별) 열기. 폰은 router layer 한 칸(뒤로가기 = 방 목록). 주소에 방을 남겨 새로고침해도 그 방이 열린다.
function openRoom(room, {picked = false} = {}) {
  if (!room) return;
  if (state.link && !dropLink(() => openRoom(room, {picked}))) return;
  if (state.sedit?.kind === 'raw') endEdit();
  const shown = !!state.rsel || !!state.sel;
  reveal = '';
  state.sel = null; state.rsel = room; state.rshown = ROOM_DAY_PAGE; state.rstop = false; state.rexp = new Set(); state.archOpen = new Set(); state.find = freshFind(); state.found = ''; jump = ''; state.status = ''; state.note = ''; state.open = new Set(); state.more = new Set(); undo = null;
  if (!pc.matches) layer ||= window.KPTURouter?.layer?.open('telegram-room', {reopen:() => openRoom(room), close:() => { layer = null; closeDetail({fromBack:true}); return true; }}) || null;
  window.KPTURouter?.setPlace?.('telegram', {by:'room', room, rday:null});
  // NAV-PC뒤로직전: on PC a room the person picked is a back step of its own (router pick); the phone keeps its layer above.
  if (picked && pc.matches) window.KPTURouter?.pick?.record?.('telegram', {by:'room', room}, {fromNone:!shown});
  paint(); void ensureRoomDays();
  (pc.matches ? $(`#tgList [data-tg-roomopen="${CSS.escape(room)}"]`) : $('#tgDetail [data-tg-back]'))?.focus({preventScroll:true});
}
// ‹ › over a picked room (방별) or day (날짜별) opens it again; one no longer there, or the "no item" step, leaves the list only.
// A link box with input kept → false: the router returns to the entry left (nothing lost).
window.KPTURouter?.pick?.on?.('telegram', ({room = null, rday = null} = {}) => {
  if (!pc.matches) return true;
  if (state.link && !dropLink(() => paintDetail())) return false;
  if (roomMode()) {
    if (room && room === state.rsel) return true;
    if (room && (state.rooms.has(room) || state.lines.some(l => l.room_key === room))) openRoom(room);
    else if (state.rsel || state.sel) { closeDetail({quiet:true}); paint(); }
    return true;
  }
  const at = splitPickDay(rday), rd = state.mode === 'archive' && !roomRow(at?.room).archived_at ? null : at; // 보관함에 들어오기 전에 고른 방은 보관함 칸의 것이 아니다
  if (rd && state.sel?.room === rd.room && state.sel?.day === rd.day) return true;
  if (rd && lineAt(rd.room, rd.day)) select(rd.room, rd.day);
  else if (state.rsel || state.sel) { closeDetail({quiet:true}); paint(); }
  return true;
});
// [날짜별 | 방별] 바꾸기: 열린 상세는 닫고, 고른 보기는 서버 화면 기억에 남긴다(DB 적용 전에는 거절되어 이번 접속만 기억).
function setBy(by) {
  if (byNow() === by || state.busy) return;
  if (state.link && !dropLink(() => setBy(by))) return;
  if (state.sel || state.rsel) closeDetail({quiet:true});
  state.by = by; closeSwipe(); state.fedit = null; state.status = '';
  viewPrefs.set('tg_view', by, {rejectable:true}); void viewPrefs.flush?.();
  window.KPTURouter?.setPlace?.('telegram', {by, room:null, rday:null});
  paint(); $(`#tgList [data-tg-by="${by}"]`)?.focus({preventScroll:true});
}
// ‹ ›: 그 방의 앞뒤 날. 더 오래된 날이 아직 안 읽혔으면 이전 창을 읽어 가며 찾는다(한계 120일).
async function navDay(dir) {
  const sel = state.sel; if (!sel || state.busy) return;
  if (state.link && !dropLink(() => void navDay(dir))) return;
  let nb = neighborDays(state.lines, sel.room, sel.day);
  if (dir === 'prev' && !nb.prev) {
    state.busy = true; state.status = TG_WAIT; paintDetail();
    try { while (!nb.prev && !state.end && await extend()) nb = neighborDays(state.lines, sel.room, sel.day); }
    catch { state.status = '이전 날을 불러오지 못했어요.'; }
    state.busy = false; if (state.sel !== sel) return;
    if (!nb.prev) { if (state.status === TG_WAIT) state.status = '더 이전 소식이 없어요.'; paint(); return; }
    state.status = '';
  }
  const day = dir === 'prev' ? nb.prev : nb.next; if (!day) return;
  if (state.sedit?.kind === 'raw') endEdit();
  state.sel = {room:sel.room, day}; state.open = new Set(); state.more = new Set(); state.link = null; state.note = ''; state.status = ''; markSeen(sel.room, day);
  paint(); void ensureDetail();
}
// 쓰던 요약이 있으면 작은 확인창으로 묻는다. 화면을 멈추지 않으므로 일단 false(닫지 않음)를 돌려주고, [버리기]면 버린 뒤 again()으로 같은 동작을 다시 한다.
function dropLink(again) { const link = state.link, r = itemOf(link?.rowId), changed = link && r && link.summary.trim() !== newLinkBox(r).summary.trim(); if (changed) { void askConfirm(document.activeElement, {text:'쓰던 요약을 저장하지 않을까요?', ok:'저장 안 함', danger:true}).then(ok => { if (!ok || state.link !== link) return; state.link = null; if (again) again(); else paintDetail(); }); return false; } state.link = null; return true; }
const replaceRow = saved => {
  for (const d of state.dcache.values()) if (d.items) d.items = d.items.map(r => r.id === saved.id ? {...r, ...saved} : r);
  state.pins = state.pins.map(r => r.id === saved.id ? {...r, ...saved} : r);
};
async function guarded(fn) {
  if (state.busy) return; const owner = scopeOf(rt); state.busy = true;
  try { await fn(() => owner === scopeOf(rt)); } finally { state.busy = false; if (owner === scopeOf(rt)) { paint(); goFoundWaiting(); } else foundWait = ''; }
}
const gone = () => { state.status = '이 소식이 그사이 사라졌어요. 목록을 다시 불러왔어요.'; return load(); };
function pin(r) {
  return guarded(async current => {
    try {
      const saved = await setPinned(r.id, !r.pinned_at, rt); if (!current()) return; if (!saved) return void await gone();
      replaceRow(saved); state.pins = saved.pinned_at ? [...state.pins.filter(x => x.id !== saved.id), saved] : state.pins.filter(x => x.id !== saved.id);
      state.status = saved.pinned_at ? '고정했어요.' : '고정을 풀었어요.';
    } catch { if (current()) state.status = '저장하지 못했어요. 다시 시도해 주세요.'; }
  });
}
const MOVE_FAIL = {
  UNAVAILABLE:'이 기능이 아직 준비되지 않았어요. 아무것도 바뀌지 않았어요.',
  REFUSED:'저장하지 못했어요. 아무것도 바뀌지 않았어요.',
  UNKNOWN:'저장했는지 확인하지 못했어요. 목록을 다시 불러왔어요.',
};
function armUndo() {
  clearTimeout(undoTimer);
  undoTimer = setTimeout(() => { undo = null; view()?.querySelector('[data-tg-undobar]')?.remove(); }, UNDO_MS);
}
const setUndo = (text, fn) => { undo = {text, fn}; armUndo(); };
// 소식 한 줄 삭제(휴지통). 목록·상세에서 바로 빠지고 '삭제했어요 · 되돌리기' 한 줄이 하단바 위에 뜬다.
function trashItem(r) {
  return guarded(async current => {
    const saved = await setFeedState(r.id, 'trashed', rt); if (!current()) return;
    if (!saved.ok) { if (saved.error === 'GONE') return void await gone(); state.status = MOVE_FAIL[saved.error] || MOVE_FAIL.REFUSED; if (saved.error === 'UNKNOWN') void load(); return; }
    state.status = ''; const key = rdKey(r.room_key, r.day), d = state.dcache.get(key);
    if (d?.items) d.items = d.items.filter(x => x.id !== r.id);
    state.pins = state.pins.filter(x => x.id !== r.id); state.open.delete(r.id); if (state.link?.rowId === r.id) state.link = null;
    state.trashed = [{...r, hidden_at:saved.hidden_at || new Date().toISOString()}, ...state.trashed];
    const line = lineAt(r.room_key, r.day);
    if (line) { line.item_count = Math.max(0, line.item_count - 1); line.raw_count = Math.max(0, line.raw_count - (Number(r.raw_count) || 0)); if (!line.item_count) state.lines = state.lines.filter(x => x !== line); }
    if (selKey() === key && !(d?.items?.length)) closeDetail({quiet:true});
    setUndo('삭제했어요', () => restoreItem(r.id, true));
  });
}
function restoreItem(id, fromUndo = false) {
  return guarded(async current => {
    const saved = await setFeedState(id, 'active', rt); if (!current()) return;
    if (!saved.ok) { state.status = saved.error === 'GONE' ? '이 소식이 그사이 사라졌어요.' : fromUndo ? '되돌리지 못했어요. 다시 시도해 주세요.' : (MOVE_FAIL[saved.error] || MOVE_FAIL.REFUSED); return; }
    state.status = fromUndo ? '되돌렸어요.' : '되살렸어요.'; await load();
  });
}
function restore() {
  const u = undo; if (!u) return; undo = null; clearTimeout(undoTimer);
  return u.fn();
}
// ---------- 방 폴더·보관, 날 줄 삭제 (DB 함수로만 저장, 화면은 저장이 끝난 뒤에 바꾼다)
const roomRow = room => state.rooms.get(room) || {room_label:labelOfRoom(room), folder_id:null, archived_at:null, pinned_at:null};
const isPinned = room => { const r = roomRow(room); return !!r.pinned_at && !r.archived_at; };
const folderName = id => state.folders.find(f => f.id === id)?.name || '';
const ROOM_FAIL = {...MOVE_FAIL, GONE:'이 방을 찾지 못했어요. 목록을 다시 불러왔어요.'};
const PIN_FAIL = {...ROOM_FAIL, ARCHIVED:'보관한 방은 고정할 수 없어요.', PIN_LIMIT:'방은 20곳까지 고정할 수 있어요.', UNAVAILABLE:'방 고정은 아직 준비 중이에요.'};
function applyRooms(rooms) { state.rooms = rooms; state.lines = withRoomState(state.lines, rooms); closeSwipe(); }
// 방의 폴더·보관을 정하고 되돌리기 줄을 건다(guarded 안에서 부른다). 성공하면 true.
// TG-방고정: 고정한 방을 보관하면 고정도 푼다(보관한 방은 고정에서 빠짐). 그 보관을 되돌리면(repin) 다시 고정한다(맨 끝 순서).
async function roomCore(room, folder, archived, text, current, isUndo = false, repin = false) {
  const prev = roomRow(room), saved = await setRoom(room, folder, archived, rt); if (!current()) return false;
  if (!saved.ok) { state.status = ROOM_FAIL[saved.error] || ROOM_FAIL.REFUSED; if (saved.error === 'UNKNOWN' || saved.error === 'GONE') void load(); return false; }
  let pinned = prev.pinned_at || null;
  if (archived && pinned && state.pinReady) { const off = await setRoomPin(room, false, rt); if (!current()) return false; if (off.ok) pinned = null; }
  else if (repin && !archived && state.pinReady) { const on = await setRoomPin(room, true, rt); if (!current()) return false; if (on.ok) pinned = on.pinned_at || new Date().toISOString(); }
  const rooms = new Map(state.rooms); rooms.set(room, {...prev, folder_id:folder || null, archived_at:archived ? (prev.archived_at || new Date().toISOString()) : null, pinned_at:pinned});
  applyRooms(rooms);
  if (state.mode === 'archive' && !archivedRooms(rooms, state.lines).length) leaveShelf();
  if (isUndo) { state.status = '되돌렸어요.'; undo = null; }
  else { state.status = ''; setUndo(text, () => guarded(c => roomCore(room, prev.folder_id, !!prev.archived_at, '', c, true, archived && !!prev.pinned_at && !prev.archived_at))); }
  if (repin && pinned) void fillPinLines();
  return true;
}
// 요청 3885번(바로 반영): [고정]·[고정 풀기]는 누르면 화면부터 바꾸고 서버 저장은 뒤에서 한다(공용 quick-act). 거절·실패하면 원래 모양으로 되돌리고 '저장하지 못했어요 [다시 시도]'.
function pinRoom(room, on, isUndo = false) {
  const owner = scopeOf(rt), prev = roomRow(room), was = prev.pinned_at || null, at = on ? (was || new Date().toISOString()) : null;
  if (on === !!was) return Promise.resolve(false);
  const put = value => { if (owner !== scopeOf(rt)) return; const rooms = new Map(state.rooms); rooms.set(room, {...roomRow(room), pinned_at:value}); applyRooms(rooms); paint(); };
  let code = '';
  if (isUndo) { state.status = '되돌렸어요.'; undo = null; } else { state.status = ''; setUndo(on ? '고정했어요' : '고정을 풀었어요', () => pinRoom(room, !on, true)); }
  const job = quickAct({key:`tg:pin:${room}`, apply:() => { put(at); if (on) void fillPinLines(); }, revert:() => put(was),
    send:async () => { const saved = await setRoomPin(room, on, rt); if (!saved.ok) { code = saved.error || ''; throw new Error(code || 'REFUSED'); } if (saved.pinned_at && owner === scopeOf(rt) && isPinned(room) && on) put(saved.pinned_at); }});
  return job.then(r => {
    if (!r.ok && owner === scopeOf(rt)) {
      undo = null; state.status = code && code !== 'REFUSED' ? PIN_FAIL[code] || '' : '';
      if (code === 'UNAVAILABLE') state.pinReady = false;
      if (['UNKNOWN', 'GONE', 'ARCHIVED'].includes(code)) void load(); else paint();
    }
    return r.ok;
  });
}
// NEWS-모두에게열기: [뉴스방으로]·[뉴스방에서 빼기], 채널은 [글까지 모으기]·[기사 링크만 모으기](이슈 5430). 판정·거절은 서버(app_feed_room_news_set — 텔레그램 허용 작업공간 주인, 그룹·채널만, 가족 방 거절).
// 화면은 서버가 받아 준 뒤에만 표시를 바꾼다. 1:1 방에는 단추를 두지 않는다(서버도 거절).
const NEWS_FAIL = {...ROOM_FAIL, NEWS_KIND:'1:1 대화방은 뉴스방으로 정할 수 없어요.', NEWS_FAMILY:'가족 방은 뉴스방으로 정할 수 없어요.', NEWS_POSTS:'올린 글까지 모으는 것은 채널에서만 할 수 있어요.', UNAVAILABLE:'뉴스방은 아직 준비 중이에요.'};
const isNewsRoom = room => !!roomRow(room).news_at;
const newsRoomOk = room => state.newsReady && ['group', 'channel'].includes(roomRow(room).chat_kind);
// mode: 'links' 기사 링크만 · 'posts' 올린 글까지 · 'off' 빼기. 결과는 [AI 방으로]처럼 공용 작은 알림으로 말한다(목록 맨 아래 상태 줄은 긴 목록에서 화면 밖).
const NEWS_DONE = {links:'뉴스방으로 정했어요 · 기사 링크가 읽을 거리에 들어가요', posts:'이제 올린 글까지 읽을 거리에 들어가요', off:'뉴스방에서 뺐어요 · 이미 들어간 것은 남아요'};
const newsRoom = (room, mode) => guarded(async current => {
  const prev = roomRow(room), saved = await setRoomNews(room, mode, rt); if (!current()) return;
  state.status = '';
  if (!saved.ok) { notify(NEWS_FAIL[saved.error] || NEWS_FAIL.REFUSED, {error:true}); if (saved.error === 'UNAVAILABLE') state.newsReady = false; if (['UNKNOWN', 'GONE'].includes(saved.error)) void load(); return; }
  const rooms = new Map(state.rooms); rooms.set(room, {...prev, news_at:mode === 'off' ? null : (saved.news_at || prev.news_at || new Date().toISOString()), news_mode:mode === 'off' ? null : mode});
  applyRooms(rooms);
  notify(prev.news_at && mode === 'links' ? '이제 기사 링크만 읽을 거리에 들어가요' : NEWS_DONE[mode]);
});
// 요청 5420(2026-12-30 사용자 결정): [AI 방으로]·[AI 방에서 빼기]. 정한 방에서는 서버가 약속을 찾지 않고(AI에 보내지 않음) 잊지 말기 '기다리는 것'에서도 그 방 줄이 빠진다. 원문은 이 화면에 그대로 보인다.
// DB 함수 app_feed_room_ai(주인·텔레그램 기능만): {ok, ai_at, moved(빠지거나 돌아온 줄 수)} 또는 {ok:false, error}.
const isAiRoom = room => !!roomRow(room).ai_at;
const aiRoom = (room, on) => guarded(async current => {
  const prev = roomRow(room), saved = await tgdg('app_feed_room_ai', {p_room_key:room, p_on:on}, rt); if (!current()) return;
  if (!saved.ok) { notify(saved.error === 'UNAVAILABLE' ? 'AI 방은 아직 준비 중이에요.' : ROOM_FAIL[saved.error] || ROOM_FAIL.REFUSED, {error:true}); if (saved.error === 'UNAVAILABLE') state.aiReady = false; if (['UNKNOWN', 'GONE'].includes(saved.error)) void load(); return; }
  const rooms = new Map(state.rooms); rooms.set(room, {...prev, ai_at:on ? (saved.ai_at || new Date().toISOString()) : null});
  applyRooms(rooms);
  const n = Number(saved.moved) || 0;
  state.status = ''; // 목록 맨 아래 상태 줄은 긴 목록에서 화면 밖이라 공용 작은 알림으로 말한다
  notify(on ? `AI 방으로 정했어요 · ${n ? `기다리는 것 ${n}줄도 뺐어요` : '약속을 찾지 않아요'}` : `AI 방에서 뺐어요 · ${n ? `기다리는 것 ${n}줄이 돌아왔어요` : '다음 대화부터 약속을 찾아요'}`);
});
const moveRoom = (room, folder, archived, text) => guarded(current => roomCore(room, folder, archived, text, current));
function trashDay(room, day) {
  return guarded(async current => {
    const saved = await setRoomDay(room, day, 'trashed', rt); if (!current()) return;
    if (!saved.ok) { state.status = ROOM_FAIL[saved.error] || ROOM_FAIL.REFUSED; if (saved.error === 'UNKNOWN' || saved.error === 'GONE') void load(); return; }
    const at = new Date().toISOString();
    state.lines = state.lines.map(l => (l.room_key === room && l.day === day ? {...l, day_hidden_at:at} : l));
    state.trashedDays = [{room_key:room, day, hidden_at:at}, ...state.trashedDays.filter(d => !(d.room_key === room && d.day === day))];
    closeSwipe(); state.status = '';
    if (state.sel?.room === room && state.sel.day === day) closeDetail({quiet:true});
    setUndo('삭제했어요', () => restoreDay(room, day, true));
  });
}
function restoreDay(room, day, fromUndo = false) {
  return guarded(async current => {
    const saved = await setRoomDay(room, day, 'active', rt); if (!current()) return;
    if (!saved.ok) { state.status = saved.error === 'GONE' ? '이 날 줄이 그사이 사라졌어요.' : fromUndo ? '되돌리지 못했어요. 다시 시도해 주세요.' : (ROOM_FAIL[saved.error] || ROOM_FAIL.REFUSED); return; }
    state.status = fromUndo ? '되돌렸어요.' : '되살렸어요.'; undo = null; await load();
  });
}
// ---------- 폴더 만들기·이름 바꾸기·지우기
function startFolderEdit(kind, extra = {}) {
  closeSwipe(); if (state.mode !== 'live') return;
  state.fedit = {kind, value:kind === 'rename' ? folderName(state.folder) : '', id:state.folder, room:'', status:'', busy:false, ...extra};
  paintList(); const box = $('#tgList [data-tg-fedit]'); box?.scrollIntoView?.({block:'nearest'}); ($('#tgList [data-tg-fedit-input]') || $('#tgList [data-tg-fedit-save]'))?.focus({preventScroll:true});
}
function cancelFolderEdit() { state.fedit = null; paintList(); }
function saveFolder() {
  const e = state.fedit; if (!e || e.busy || state.busy) return;
  const fail = res => { if (res.error === 'GONE' || res.error === 'UNKNOWN') { state.fedit = null; state.status = FOLDER_ERROR_TEXT[res.error]; void load(); } else { e.busy = false; e.status = FOLDER_ERROR_TEXT[res.error] || FOLDER_ERROR_TEXT.REFUSED; } };
  if (e.kind === 'delete') {
    e.busy = true; paintList();
    return guarded(async current => {
      const res = await deleteFolder(e.id, rt); if (!current()) return; if (!res.ok) return void fail(res);
      state.folders = state.folders.filter(f => f.id !== e.id); const rooms = new Map(state.rooms);
      for (const [k, r] of rooms) if (r.folder_id === e.id) rooms.set(k, {...r, folder_id:null});
      applyRooms(rooms); if (state.folder === e.id) state.folder = ''; state.fedit = null; state.status = '폴더를 삭제했어요. 방은 그대로 전체에 있어요.';
    }).then(() => $('#tgList [data-tg-folder=""]')?.focus({preventScroll:true}));
  }
  const c = cleanFolderName(e.value);
  if (!c.ok) { e.status = FOLDER_ERROR_TEXT[c.error]; paintList(); $('#tgList [data-tg-fedit-input]')?.focus({preventScroll:true}); return; }
  e.busy = true; e.status = ''; paintList();
  return guarded(async current => {
    const res = e.kind === 'rename' ? await renameFolder(e.id, c.name, rt) : await createFolder(c.name, rt); if (!current()) return; if (!res.ok) return void fail(res);
    const id = res.id || e.id, name = res.name || c.name;
    state.folders = e.kind === 'rename' ? state.folders.map(f => (f.id === id ? {...f, name} : f)) : [...state.folders, {id, name, sort_order:Number.MAX_SAFE_INTEGER}];
    state.fedit = null; state.status = e.kind === 'rename' ? '이름을 바꿨어요.' : '폴더를 만들었어요.';
    if (e.kind === 'create') { if (e.room) await roomCore(e.room, id, !!roomRow(e.room).archived_at, `'${name}'에 넣었어요`, current); else state.folder = id; }
  }).then(() => $('#tgList [data-tg-folder-add]')?.focus({preventScroll:true}));
}
// 보관함·휴지통·보낸 사람 이름 보기 (뒤로가기는 소식 목록으로: router layer 한 칸). picks: PC 보관함에서 고른 방은 그 위 한 칸이라 뒤로 = 보관함.
function enterShelf(mode) {
  if (state.link && !dropLink(() => enterShelf(mode))) return;
  if (state.sel) closeDetail({quiet:true});
  state.mode = mode; state.status = ''; state.sedit = null; state.sman = null;
  shelfLayer ||= window.KPTURouter?.layer?.open('telegram-shelf', {picks:true, reopen:() => enterShelf(mode), close:() => { shelfLayer = null; state.mode = 'live'; state.sedit = null; state.sman = null; paint(); return true; }}) || null;
  paint(); $('#tgList [data-tg-shelf-back]')?.focus({preventScroll:true});
  if (mode === 'senders') void names.ensureWhole().then(() => { if (state.mode === 'senders') paintList(); });
}
function leaveShelf() { const l = shelfLayer; shelfLayer = null; state.mode = 'live'; state.sedit = null; state.sman = null; l?.close(); }
const tgText = r => summaryCopyText({title:r.room_label, meta:[dayLabel(r.day), hhmm(r.occurred_at)].filter(Boolean).join(' '), body:[sumOf(r)]});
const dayText = (key = '') => {
  const k = splitRdKey(key), sel = k ? {room:k.room, day:k.day} : state.sel, d = sel ? dayOf(sel.room, sel.day) : null; if (!d?.items || !sel) return '';
  return summaryCopyText({title:lineAt(sel.room, sel.day)?.room_label || d.items[0]?.room_label || '', meta:dayLabel(sel.day), body:daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:dayEdit(state.edits, sel.room, sel.day)}).lines});
};
const say = text => { state.status = text; for (const el of view()?.querySelectorAll('[data-tg-status],[data-tg-detail-status]') || []) el.innerHTML = statusHtml(); };
const copyTg = (text, button = null) => copySummary(text, {say, current:() => state.status, button});
// S52-39 NEWS-원문복사선택(텔레그램 원문): 소식 ⋯ [원문 복사] = 방 이름 / 날짜·시각 / 원문 글 그대로. [원문 모두 선택] = 그 소식 원문을 펼쳐 전체를 선택된 상태로
// (폰은 그 위에 기본 메뉴 복사·공유·검색). 화면 안에서만(서버 저장·전송 없음).
const rawCopyText = (r, raw) => [[oneLineOf(r.room_label), [dayLabel(r.day), hhmm(r.occurred_at)].filter(Boolean).join(' ')].filter(Boolean).join('\n'), String(raw || '').trim()].filter(Boolean).join('\n\n');
async function copyRaw(r) {
  await loadRaw(r.id);
  const raw = state.raw.get(r.id)?.raw_text;
  void copyTg(raw ? rawCopyText(r, raw) : '');
}
async function selectRaw(r) {
  if (!state.open.has(r.id)) { state.open.add(r.id); paintDetail(); }
  await loadRaw(r.id);
  paintDetail();
  const el = $(`#tgDetail [data-tg-di="${CSS.escape(r.id)}"] [data-tg-raw]`), sel = window.getSelection?.();
  if (!el || !sel) return;
  sel.removeAllRanges();
  const range = document.createRange();
  range.selectNodeContents(el);
  sel.addRange(range);
}
function startLink(r) { if (!state.open.has(r.id)) { state.open.add(r.id); void loadRaw(r.id); } state.link = newLinkBox(r); paintDetail(); $('#tgDetail [data-tg-link-pick]')?.focus({preventScroll:true}); }
function saveLink() {
  const r = itemOf(state.link?.rowId), box = state.link; if (!r || !box) return;
  box.busy = true; paintDetail();
  return guarded(async current => {
    try { const res = await saveLinkBox(r, box, rt); if (!current()) return; if (!res.saved) return void await gone(); replaceRow(res.saved); state.link = null; state.status = res.text; window.dispatchEvent(new Event('kptu:basket-links-changed')); }
    catch { if (current()) { box.busy = false; box.status = '연결하지 못했어요. 다시 시도해 주세요.'; } }
  }).then(() => $('#tgDetail [data-tg-more]')?.focus({preventScroll:true}));
}
// [텔레그램에서 열기]가 방 주소로 열 수 없을 때: 방 이름을 복사하고 앱 첫 화면을 열고 안내 한 줄(설계 6.3절).
async function openByCopy() {
  const sel = state.sel; if (!sel && !state.rsel) return;
  const label = state.rsel ? labelOfRoom(state.rsel) : lineAt(sel.room, sel.day)?.room_label || detailOf()?.items?.[0]?.room_label || '';
  const ok = label ? await copyText(label) : false;
  state.note = ok ? COPY_NOTE : '방 이름을 복사하지 못했어요. 텔레그램 첫 화면에서 방 이름을 직접 검색해 주세요.';
  window.open('tg://', '_blank', 'noopener');
  paintDetail();
}

// ---------- TG-요약고치기: 열기 · 저장 · AI 원래 요약으로. 저장은 서버(app_feed_summary_edit)뿐이고 이 기기에만 남기는 저장은 없다.
function startSumEdit(kind, target) {
  if (!editsOn() || state.busy || state.se?.busy) return;
  if (state.link && !dropLink(() => startSumEdit(kind, target))) return;
  if (kind === 'item') {
    const r = target; if (!r?.id) return;
    state.se = {kind, id:r.id, value:sumOf(r), edited:isItemEdited(r, state.edits), status:''};
  } else {
    const k = splitRdKey(target), sel = k ? {room:k.room, day:k.day} : state.sel, d = sel ? dayOf(sel.room, sel.day) : null; if (!sel || !d?.items) return;
    const e = dayEdit(state.edits, sel.room, sel.day), sum = daySummary(d.parts, d.items, {partsKnown:d.parts !== null, edit:e}), line = lineAt(sel.room, sel.day);
    state.se = {kind, room:sel.room, day:sel.day, value:linesToText(sum.lines), headline:lineView(line || {})?.headline || '', edited:!!e, status:''};
  }
  state.open.delete(state.se.id); paintDetail(); ($('#tgDetail [data-tg-se-text]'))?.focus({preventScroll:true});
}
function cancelSumEdit() { if (!state.se || state.se.busy) return; const was = state.se; state.se = null; paintDetail(); focusAfterSumEdit(was); }
function focusAfterSumEdit(was) { (was.kind === 'day' ? ($(`#tgDetail [data-tg-sumedit-day="${CSS.escape(rdKey(was.room, was.day))}"]`) || $('#tgDetail [data-tg-sumedit-day]')) : $('#tgDetail [data-tg-more]'))?.focus({preventScroll:true}); }
const seArgs = se => (se.kind === 'item' ? {item:se.id} : {room:se.room, day:se.day});
// 서버가 돌려준 그 target의 고친 값 전부로 Map을 바꾸고 다시 그린다(빈 값이면 AI 값으로 돌아간 것).
function applySavedEdit(res) {
  const next = new Map(state.edits), vals = editMap([{target:res.target, vals:res.vals}]).get(res.target);
  if (vals) next.set(res.target, vals); else next.delete(res.target);
  state.edits = next; state.se = null;
}
function saveSumEdit() {
  const se = state.se; if (!se || se.busy || state.busy) return;
  let patch;
  if (se.kind === 'item') {
    const c = cleanSummaryInput(se.value);
    if (!c.ok) { se.status = sumEditErrorText(c.error); paintDetail(); $('#tgDetail [data-tg-se-text]')?.focus({preventScroll:true}); return; }
    const r = itemOf(se.id); patch = c.value === oneLineOf(sumOf(r)) ? {} : {summary:c.value};
  } else {
    const c = cleanDayInput({headline:se.headline, text:se.value});
    if (!c.ok) { se.status = sumEditErrorText(c.error); paintDetail(); (c.error === 'LONG_HEADLINE' ? $('#tgDetail [data-tg-se-head]') : $('#tgDetail [data-tg-se-text]'))?.focus({preventScroll:true}); return; }
    const d = state.dcache.get(rdKey(se.room, se.day)), e = dayEdit(state.edits, se.room, se.day), cur = daySummary(d?.parts, d?.items || [], {partsKnown:d?.parts !== null, edit:e});
    patch = dayPatch({headline:lineView(lineAt(se.room, se.day) || {})?.headline || '', lines:cur.lines}, c);
  }
  if (!Object.keys(patch).length) { const was = se; state.se = null; state.status = SUMEDIT_TEXT.noop; paintDetail(); focusAfterSumEdit(was); return; }
  return runSumEdit(se, patch, SUMEDIT_TEXT.done);
}
function resetSumEdit() {
  const se = state.se; if (!se || se.busy || state.busy) return;
  const e = se.kind === 'item' ? state.edits.get(itemTarget(se.id)) : dayEdit(state.edits, se.room, se.day);
  const keys = Object.keys(e || {}); if (!keys.length) { cancelSumEdit(); return; }
  return runSumEdit(se, {reset:keys}, SUMEDIT_TEXT.reset);
}
function runSumEdit(se, patch, doneText) {
  se.busy = true; se.status = ''; paintDetail();
  return guarded(async current => {
    const res = await editSummary({...seArgs(se), patch}, rt); if (!current()) return;
    if (!res.ok) {
      if (res.error === 'GONE' || res.error === 'UNKNOWN') { state.se = null; state.status = SUMEDIT_TEXT[res.error]; void load(); return; }
      se.busy = false; se.status = sumEditErrorText(res.error); return;
    }
    applySavedEdit(res); state.status = doneText;
  }).then(() => { paint(); (state.se ? $('#tgDetail [data-tg-se-text]') : (se.kind === 'day' ? $('#tgDetail [data-tg-sumedit-day]') : $('#tgDetail [data-tg-more]')))?.focus({preventScroll:true}); });
}
const oneLineOf = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();

// 소식 줄 ⋯ 메뉴(상세 안, 밀기 없음) · 머리줄 ⋯ 메뉴.
const menu = createAnchoredMenu({id:'tgMenu', className:'feed-menu', label:'소식 메뉴', historyKey:'kptuTelegramMenu',
  key:t => (t.hasAttribute('data-tg-head-more') ? 'head:' : 'item:' + t.dataset.tgMore),
  render:id => {
    if (id === 'head:') return `<button type="button" data-tg-act="senders">보낸 사람 이름</button>${trashCount() ? `<button type="button" data-tg-act="trash-view">휴지통 ${trashCount()}</button>` : ''}`;
    const r = itemOf(id.slice(id.indexOf(':') + 1)); if (!r) return '';
    const copy = `${tgText(r) ? '<button type="button" data-tg-act="copy">요약 복사</button>' : ''}${state.raw.get(r.id)?.error || (state.raw.has(r.id) && !state.raw.get(r.id).loading && !state.raw.get(r.id).raw_text) ? '' : '<button type="button" class="row-act" data-tg-act="rawcopy">원문 복사</button><button type="button" class="row-act" data-tg-act="rawselect">원문 모두 선택</button>'}`;
    const fix = editsOn() && r.id ? '<button type="button" data-tg-act="sumedit">요약 수정</button>' : '';
    return `<button type="button" data-tg-act="pin">${r.pinned_at ? '고정 풀기' : '고정'}</button>${copy}${fix}<button type="button" data-tg-act="link">조직 연결</button><button type="button" class="feed-menu-danger" data-tg-act="trash">삭제</button>`;
  },
  onAction:(button, active) => {
    const act = button.dataset.tgAct;
    if (active.id === 'head:') { if (act === 'senders') enterShelf('senders'); else if (act === 'trash-view') enterShelf('trash'); return; }
    const r = itemOf(active.id.slice(active.id.indexOf(':') + 1)); if (!r) return;
    if (act === 'pin') void pin(r); else if (act === 'trash') void trashItem(r); else if (act === 'copy') void copyTg(tgText(r)); else if (act === 'rawcopy') void copyRaw(r); else if (act === 'rawselect') void selectRaw(r); else if (act === 'link') startLink(r); else if (act === 'sumedit') startSumEdit('item', r);
  }});
// 보낸 사람 이름 목록의 줄마다 ⋯: 이름 고치기 · 나로 표시(빼기) · 다른 사람과 합치기 · 지우기.
const pmenu = createAnchoredMenu({id:'tgPersonMenu', className:'feed-menu', label:'보낸 사람 메뉴', historyKey:'kptuTelegramPersonMenu',
  key:t => 'person:' + t.dataset.tgPersonMore,
  render:id => {
    const p = personOf(id.slice(id.indexOf(':') + 1)); if (!p) return '';
    const self = personSelf(p.id) ? '<button type="button" data-tg-pact="unself">나 표시 빼기</button>' : '<button type="button" data-tg-pact="self">나로 표시 <span class="feed-faint">내가 한 부탁은 잊지 말기에서 빠짐</span></button>';
    return `<button type="button" data-tg-pact="rename">${p.unnamed ? '이름 붙이기' : '이름 바꾸기'}</button>${self}${peopleList().length > 1 ? '<button type="button" data-tg-pact="merge">다른 사람과 합치기</button>' : ''}<button type="button" class="feed-menu-danger" data-tg-pact="forget">삭제 <span class="feed-faint">소식 글은 그대로</span></button>`;
  },
  onAction:(button, active) => {
    const id = active.id.slice(active.id.indexOf(':') + 1), act = button.dataset.tgPact;
    if (act === 'rename') startPersonEdit(id); else if (act === 'self' || act === 'unself') void saveSelf(id, act === 'self'); else if (act === 'merge') startMan(id, 'merge'); else if (act === 'forget') startMan(id, 'forget');
  }});

// 방 줄 ⋯ 메뉴(PC) · 길게 누르기(폰) · 오른쪽 클릭(PC): 고정 · 폴더로 · 보관 · 삭제(그 날 한 줄만).
const rowKeyOf = t => { const w = t.closest('[data-tg-swipe]'); return w ? w.dataset.room + '|' + w.dataset.day : ''; };
let wantPicker = false;
const rmenu = createAnchoredMenu({id:'tgRowMenu', className:'feed-menu', label:'방 메뉴', historyKey:'kptuTelegramRowMenu',
  key:t => 'row:' + rowKeyOf(t),
  render:id => {
    const k = splitRdKey(id.slice(4)); if (!k || !lineAt(k.room, k.day)) return '';
    // TG-방고정: [고정]/[고정 풀기]는 메뉴 맨 위(칸이 아직 없으면 감춤).
    const pin = state.pinReady ? `<button type="button" data-tg-ract="pin">${isPinned(k.room) ? '고정 풀기' : '고정'}</button>` : '';
    // TG-방별보기: 방별의 방 한 줄은 방 전체라 '이 날 한 줄만 삭제'를 두지 않는다.
    const trash = roomMode() || lineAt(k.room, k.day).arch ? '' : '<button type="button" class="feed-menu-danger" data-tg-ract="trash">삭제 <span class="feed-faint">이 날 한 줄만</span></button>';
    const newsBtn = (mode, label) => `<button type="button" class="row-act" data-tg-ract="news" data-tg-news="${mode}">${label}</button>`, posts = roomRow(k.room).news_mode === 'posts';
    const swap = isNewsRoom(k.room) && roomRow(k.room).chat_kind === 'channel' ? newsBtn(posts ? 'links' : 'posts', posts ? '기사 링크만 모으기' : '글까지 모으기') : '';
    const news = newsRoomOk(k.room) ? swap + (isNewsRoom(k.room) ? newsBtn('off', '뉴스방에서 빼기') : newsBtn('links', '뉴스방으로')) : '';
    const ai = state.aiReady ? `<button type="button" class="row-act" data-tg-ract="ai">${isAiRoom(k.room) ? 'AI 방에서 빼기' : 'AI 방으로 <span class="feed-faint">약속을 찾지 않음</span>'}</button>` : '';
    return `${pin}<button type="button" data-tg-ract="folder">폴더로</button><button type="button" data-tg-ract="archive">보관</button>${news}${ai}${trash}`;
  },
  onAction:(button, active) => {
    const k = splitRdKey(active.id.slice(4)); if (!k) return; const act = button.dataset.tgRact;
    if (act === 'pin') void pinRoom(k.room, !isPinned(k.room));
    else if (act === 'news') void newsRoom(k.room, button.dataset.tgNews);
    else if (act === 'ai') void aiRoom(k.room, !isAiRoom(k.room));
    else if (act === 'folder') { wantPicker = true; fmenu.open(active.trigger); }
    else if (act === 'archive') void moveRoom(k.room, roomRow(k.room).folder_id, true, '보관했어요');
    else if (act === 'trash') void trashDay(k.room, k.day);
  },
  onClose:() => { if (wantPicker) { wantPicker = false; return; } hold.unpin(); }});
// [폴더로]: 작은 폴더 목록 + 폴더에서 빼기 + 새 폴더. 밀기 버튼이나 ⋯를 누른 자리 아래에 뜬다.
const fmenu = createAnchoredMenu({id:'tgFolderPick', className:'feed-menu', label:'폴더 선택', historyKey:'kptuTelegramFolderPick',
  key:t => 'pick:' + (t.closest('[data-tg-swipe]')?.dataset.room || ''),
  render:id => {
    const room = id.slice(5), cur = roomRow(room).folder_id || '';
    const list = state.folders.map(f => `<button type="button" data-tg-fpick="${esc(f.id)}"${f.id === cur ? ' aria-current="true"' : ''}>${f.id === cur ? '✓ ' : ''}${esc(f.name)}</button>`).join('');
    return `${list}${cur ? '<button type="button" data-tg-fpick="">폴더에서 빼기</button>' : ''}<button type="button" data-tg-fpick="+">+ 새 폴더</button>`;
  },
  onAction:(button, active) => {
    const room = active.id.slice(5), pick = button.dataset.tgFpick, archived = !!roomRow(room).archived_at;
    if (pick === '+') startFolderEdit('create', {room});
    else if (pick === '') void moveRoom(room, null, archived, '폴더에서 뺐어요');
    else void moveRoom(room, pick, archived, `'${folderName(pick)}'에 넣었어요`);
  },
  onClose:() => hold.unpin()});
const femenu = createAnchoredMenu({id:'tgFolderMenu', className:'feed-menu', label:'폴더 메뉴', historyKey:'kptuTelegramFolderMenu',
  key:() => 'folder:' + state.folder,
  // V91-MU1 ③ 폴더 줄 ⋯ 한 표(folder-row-menu.mjs): 이름 바꾸기 — 삭제(방은 그대로).
  render:() => `<button type="button" data-tg-fact="rename">${FOLDER_ROW_LABEL.rename}</button><button type="button" class="feed-menu-danger" data-tg-fact="delete">${FOLDER_ROW_LABEL.delete} <span class="feed-faint">방은 그대로</span></button>`,
  onAction:button => { if (state.folder) startFolderEdit(button.dataset.tgFact === 'rename' ? 'rename' : 'delete'); }});
tgMenus = [menu, pmenu, rmenu, fmenu, femenu];
const hold = createFeedHold({menu:rmenu, itemSelector:'[data-tg-rd]', moreSelector:'[data-tg-rdmore]', skipSelector:'[data-row-swipe-act],[data-tg-unarchive],[data-tg-unpin]', busy:() => state.busy, isPhone:() => !pc.matches});

// 줄 밀기(폰, 터치만 — 공용 row-swipe.js, S70-65): 왼쪽으로 밀면 날짜별 줄 [폴더로][수정][삭제](수정 = 그날 요약 수정, 요약을 고칠 수 있을 때만),
// 방별 줄 [폴더로][보관](방 전체라 '이 날 한 줄 삭제'가 없다), 보관함 줄 [꺼내기]. 끝까지 밀어도 칸만 열린다. 빠진 [보관]은 ⋯ [보관].
// 텔레그램 소식에는 여러 개 고르기가 없어 오른쪽 밀기는 없다.
const TG_CELL = Object.freeze({folder:{tone:'move', icon:'move'}, edit:EDIT, archive:{tone:'muted', icon:'archive'}, trash:DELETE, unarchive:{tone:'warning', icon:'undo'}});
let swipe = null;
function swipeActs(el) {
  if (state.busy) return null;
  const mode = el.dataset.mode, day = el.dataset.day; if (!el.dataset.room || !SWIPE_ACTIONS[mode]) return null;
  const own = !!day && !lineAt(el.dataset.room, day)?.arch; // 원문만 있는 날은 고칠 요약도 지울 정리도 없다
  const on = k => (k === 'edit' ? editsOn() && own : k === 'trash' ? own : true);
  return {start:null, end:SWIPE_ACTIONS[mode].filter(on).map(k => ({...TG_CELL[k], key:k === 'trash' ? 'delete' : k, label:ACTION_LABEL[k]}))};
}
function swipeRun(key, el) {
  const room = el.dataset.room, day = el.dataset.day; if (!room || state.busy) return;
  if (key === 'folder') fmenu.open(el.querySelector('.feed-rdb') || el);
  else if (key === 'archive') void moveRoom(room, roomRow(room).folder_id, true, '보관했어요');
  else if (key === 'unarchive') void moveRoom(room, roomRow(room).folder_id, false, '꺼냈어요');
  else if (key === 'delete' && day) void trashDay(room, day);
  else if (key === 'edit' && day) { const k = rdKey(room, day); select(room, day, '', {picked:true}); void loadDay(room, day).then(() => { if (selKey() === k) startSumEdit('day', k); }); }
}
const closeSwipe = () => swipe?.close();
function bindSwipe(root) { swipe = bindRowSwipe(root, {row:'[data-tg-swipe]', enabled:() => !state.busy, actions:swipeActs, run:swipeRun}); }

// [이전 날 더 보기]: 누르거나, 날짜별 목록을 아래 끝까지 내리면(TG-불러오기속도) 이전 14일을 더 읽는다. 처음 그린 채로는 부르지 않고 스크롤할 때만 본다.
let olderBusy = false;
async function loadOlder(b) {
  if (olderBusy) return; olderBusy = true; b.disabled = true;
  try { await extend(); paintList(); if (state.rsel) paintDetail(); }
  catch { state.status = '이전 날을 불러오지 못했어요.'; paintList(); }
  finally { olderBusy = false; }
}
let olderFrame = 0;
document.addEventListener('scroll', () => {
  if (olderFrame) return;
  olderFrame = requestAnimationFrame(() => {
    olderFrame = 0;
    const root = view(); if (!root || root.classList.contains('hidden') || olderBusy || !state.loaded || state.end || state.mode !== 'live' || byNow() === 'room') return;
    const b = $('#tgList [data-tg-older]'), r = b && !b.disabled ? b.getBoundingClientRect() : null;
    if (r && r.height > 0 && r.top < innerHeight + 200) void loadOlder(b);
  });
}, {passive:true, capture:true});
function bind() {
  const root = view(); if (!root || root.dataset.tgBound) return; root.dataset.tgBound = '1';
  hold.bind(root); bindSwipe(root);
  root.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || b.disabled || !root.contains(b)) return;
    const d = b.dataset;
    if (d.tgUnpin) void pinRoom(d.tgUnpin, false);
    else if (d.tgUnarchive) void moveRoom(d.tgUnarchive, roomRow(d.tgUnarchive).folder_id, false, '꺼냈어요');
    else if (d.tgRdmore) rmenu.open(b);
    else if (b.hasAttribute('data-tg-folder-more')) femenu.open(b);
    else if (d.tgFilter) { const on = state.filter !== d.tgFilter; state.filter = on ? d.tgFilter : ''; if (on) state.folder = ''; state.fedit = null; paintList(); $(`#tgList [data-tg-filter="${CSS.escape(d.tgFilter)}"]`)?.focus({preventScroll:true}); }
    else if (d.tgFolder !== undefined) { state.folder = d.tgFolder; state.filter = ''; state.fedit = null; paintList(); $(`#tgList [data-tg-folder="${CSS.escape(d.tgFolder)}"]`)?.focus({preventScroll:true}); }
    else if (b.hasAttribute('data-tg-folder-add')) startFolderEdit('create');
    else if (d.tgShelf) enterShelf(d.tgShelf);
    else if (b.hasAttribute('data-tg-fedit-cancel')) cancelFolderEdit();
    else if (b.hasAttribute('data-tg-fedit-save')) void saveFolder();
    else if (d.tgRestoreDay) { const k = splitRdKey(d.tgRestoreDay); if (k) void restoreDay(k.room, k.day); }
    else if (d.tgRdopen) { const k = splitRdKey(d.tgRdopen); if (k) select(k.room, k.day, '', {picked:true}); }
    else if (d.tgRoomopen) openRoom(d.tgRoomopen, {picked:true});
    else if (d.tgBy) setBy(d.tgBy === 'room' ? 'room' : 'day');
    else if (b.hasAttribute('data-tg-rolder')) void moreRoomDays();
    else if (d.tgRexp) toggleDayItems(d.tgRexp);
    else if (d.tgRraw) toggleDayRaws(d.tgRraw);
    else if (d.tgFoundGo) void goFound(d.tgFoundGo);
    else if (d.tgPinOpen) { const r = itemOf(d.tgPinOpen); if (r) { if (roomMode()) openRoom(r.room_key, {picked:true}); else select(r.room_key, r.day, r.id, {picked:true}); } }
    else if (d.tgNav) void navDay(d.tgNav);
    else if (d.tgRestore) void restoreItem(d.tgRestore);
    else if (b.hasAttribute('data-tg-older')) void loadOlder(b);
    else if (b.hasAttribute('data-tg-shelf-back')) { leaveShelf(); paint(); }
    else if (d.tgRtMore) { const k = d.tgRtMore; if (state.more.has(k)) state.more.delete(k); else state.more.add(k); paintDetail(); $(`#tgDetail [data-tg-rt-more="${CSS.escape(k)}"]`)?.focus({preventScroll:true}); }
    else if (d.tgOpen) { const id = d.tgOpen; if (state.open.has(id)) { state.open.delete(id); if (state.link?.rowId === id && !dropLink(() => { if (!state.open.delete(id)) return; if (state.sedit?.rowId === id) endEdit(); paintDetail(); })) { state.open.add(id); return; } if (state.sedit?.rowId === id) endEdit(); } else { state.open.add(id); void loadRaw(id); } paintDetail(); }
    else if (d.tgMore) menu.open(b);
    else if (b.hasAttribute('data-tg-head-more')) menu.open(b);
    else if (b.hasAttribute('data-tg-pull')) void pull.start();
    else if (d.tgPersonMore) pmenu.open(b);
    else if (d.tgNameOpen) startRawEdit(d.tgNameOpen, b.closest('[data-tg-di]')?.dataset.tgDi || ARCH + (b.closest('[data-tg-msgs]')?.dataset.tgMsgs || ''));
    else if (d.tgWhole) toggleWhole(d.tgWhole);
    else if (d.tgMsgsMore) moreMsgs(d.tgMsgsMore);
    else if (d.tgMsgsBefore) void beforeMsgs(d.tgMsgsBefore);
    else if (b.hasAttribute('data-tg-raw-retry')) { const id = b.closest('[data-tg-di]')?.dataset.tgDi; if (id) { void loadRaw(id); paintDetail(); } }
    else if (b.hasAttribute('data-tg-msgs-retry')) againMsgs(b.closest('[data-tg-msgs-fail]')?.dataset.tgMsgsFail || '');
    else if (d.tgPersonName) startPersonEdit(d.tgPersonName);
    else if (b.hasAttribute('data-tg-sbox-cancel') || b.hasAttribute('data-tg-sman-cancel')) cancelPanel();
    else if (b.hasAttribute('data-tg-sbox-save')) void saveName();
    else if (b.hasAttribute('data-tg-sman-save')) void saveMan();
    else if (d.tgSboxChip) { const e = state.sedit, c = names.chips(e?.excludeId).find(x => x.id === d.tgSboxChip); if (e && c) { e.value = c.text; e.chipId = c.id; e.status = ''; paintEdit(); $(`${e.kind === 'person' ? '#tgList' : '#tgDetail'} [data-tg-sbox-input]`)?.focus({preventScroll:true}); } }
    else if (b.hasAttribute('data-tg-daycopy')) void copyTg(dayText(d.tgDaycopy || ''), b);
    else if (b.hasAttribute('data-tg-sumedit-day')) startSumEdit('day', d.tgSumeditDay || '');
    else if (b.hasAttribute('data-tg-se-cancel')) cancelSumEdit();
    else if (b.hasAttribute('data-tg-se-save')) void saveSumEdit();
    else if (b.hasAttribute('data-tg-se-orig')) void resetSumEdit();
    else if (b.hasAttribute('data-tg-opencopy')) void openByCopy();
    else if (b.hasAttribute('data-tg-back')) { if (!state.link || dropLink(() => closeDetail())) closeDetail(); }
    else if (b.hasAttribute('data-tg-retry')) void load();
    else if (b.hasAttribute('data-tg-undo')) void restore();
    else if (b.hasAttribute('data-tg-link-pick')) { const box = state.link; if (box) void openOrgPicker(b, {orgs:state.orgs, mine:state.mine, selected:box.orgId, onPick:id => { box.orgId = id; paintDetail(); $('#tgDetail [data-tg-link-pick]')?.focus({preventScroll:true}); }}); }
    else if (b.hasAttribute('data-tg-link-cancel')) { state.link = null; paintDetail(); }
    else if (b.hasAttribute('data-tg-link-save')) void saveLink();
  });
  root.addEventListener('keydown', e => { if (e.key === 'Escape' && e.target.closest?.('[data-tg-sbox],[data-tg-sman],[data-tg-fedit],[data-tg-se]') && !e.defaultPrevented) { e.preventDefault(); if (e.target.closest('[data-tg-fedit]')) cancelFolderEdit(); else if (e.target.closest('[data-tg-se]')) cancelSumEdit(); else cancelPanel(); } });
  root.addEventListener('change', e => {
    if (e.target.matches('[data-tg-sman-to]') && state.sman) { state.sman.to = e.target.value; paintList(); $('#tgList [data-tg-sman-to]')?.focus({preventScroll:true}); return; }
  });
  root.addEventListener('input', e => {
    if (e.target.matches('[data-tg-fedit-input]') && state.fedit) state.fedit.value = e.target.value;
    if (e.target.matches('[data-tg-link-text]') && state.link) state.link.summary = e.target.value;
    if (e.target.matches('[data-tg-se-text]') && state.se) state.se.value = e.target.value;
    if (e.target.matches('[data-tg-se-head]') && state.se) state.se.headline = e.target.value;
    if (e.target.matches('[data-tg-sbox-input]') && state.sedit) { const v = e.target.value, chip = state.sedit.chipId && names.chips(state.sedit.excludeId).find(x => x.id === state.sedit.chipId); state.sedit.value = v; if (!chip || chip.text !== v.trim()) state.sedit.chipId = ''; }
  });
}
bind();

window.addEventListener('kptu:view-changed', e => {
  if (e.detail?.view === 'telegram') {
    void loadHighlights().catch(() => {}); // 원문 밑줄(S53-5) — 읽히면 onHighlights가 칠한다
    // 방금 불러오며 읽은 첫 들어오기(KPTUViewLoader.justLoaded)는 요청·봤음을 다시 읽지 않는다 — 같은 읽기로 한 번 더 그리지 않게.
    if (!state.loaded || state.owner !== scopeOf(rt)) { if (!inFlight) void load(); }
    else { paint(); if (!window.KPTUViewLoader?.justLoaded?.('telegram')) void refreshAsks(); }
    void fillArch();
    // 다시 들어오면 주소에 방별·열린 방을 다시 적는다(새로고침 제자리).
    if (state.loaded && byNow() === 'room') window.KPTURouter?.setPlace?.('telegram', {by:'room', room:state.rsel || null});
    return;
  }
  layer = null; shelfLayer = null; editLayer = null; state.link = null; state.sedit = null; state.sman = null; state.fedit = null; state.se = null; closeSwipe(); state.mode = 'live'; menu.close?.(null, true); pmenu.close?.(null, true); rmenu.close?.(null, true); fmenu.close?.(null, true); femenu.close?.(null, true);
  window.dispatchEvent(new CustomEvent('kptu:where-item', {detail:{view:'telegram', name:null}}));
});
// 조직을 새로 만들거나 이름을 바꿨다: 조직 선택과 줄 꼬리표의 재료만 다시 읽는다. 쓰던 칸이 열려 있으면 다시 그리지 않는다(통화와 같음).
window.addEventListener('kptu:suborganization-updated', async () => {
  if (!state.loaded) return;
  const owner = scopeOf(rt), got = await readOrganizations(rt).catch(() => null);
  if (!got || !state.loaded || owner !== scopeOf(rt) || state.owner !== owner) return;
  Object.assign(state, {orgs:got.orgs, mine:got.mine, marks:markIndex(state.markRows, got.mine)});
  if (window.KPTURouter?.current === 'telegram' && ![state.link, state.sedit, state.sman, state.fedit, state.se].some(Boolean)) paint();
});
window.addEventListener('kptu:session-changed', () => { run++; inFlight = null; layer = null; shelfLayer = null; editLayer = null; undo = null; clearTimeout(undoTimer); names.reset(); arch.reset(); state = fresh(); if (view()) paint(); });
pc.addEventListener?.('change', () => { if (view() && !view().classList.contains('hidden')) { if (pc.matches && layer) { const l = layer; layer = null; l.close(); } paint(); } });
paint();
// ORG-주요인물: 담당조직 [주요 인물] 탭의 텔레그램 줄이 부른다. 그 방·날 상세를 열고(item이 있으면 그 소식 원문을 펼침).
// highlight: News [밑줄] 탭에서 연 그 원문의 밑줄 id(S61-51a) — 원문·밑줄이 그려지면 그 자리로(revealTg).
async function showDay(room, day, item = '', {highlight = '', message = ''} = {}) {
  if (!room || !day) return false;
  if (!state.loaded || state.owner !== scopeOf(rt)) await load();
  select(room, day, item, {message});
  if (item && highlight) { reveal = highlight; void loadHighlights().catch(() => {}); revealTg($('#tgDetail')); }
  return true;
}
window.KPTUTelegramFeed = {reload:() => load(), show:showDay};
// RULE-한번에그리기(AGENTS.md 4절, DEBT-RENDER ①): 첫 목록과 늦게 오는 재료(요청·꼬리표·봤음 — fillLater)를 모두 받아 그린 뒤 화면이 보인다.
// view-loader.js screen()이 이 약속을 기다린다(상한 FIRST_PAINT_MS를 넘으면 열고, 그때는 받은 뒤 한 번 더 그린다).
window.__KPTU_TELEGRAM_READY__ = load().then(() => laterWait);
