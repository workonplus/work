// HAB-홈(요청 4184, 설계 docs/design/repeat-tracks.md 5-3·6절 가안, 시안 docs/design/mockups/repeat-tracks.html ①②④):
// 홈 [하루] 맨 위 '습관' 한 줄 + 시트(폰·폴드 = 아래 판 bottom-sheet.js, PC = [›] 옆 떠 있는 창). 이 파일이 둘의 하나뿐인 renderer다.
// - 줄: `습관 [✓물 마시기] [책 읽기] ›`. 저절로 들어오는 걷기·달리기는 칩이 없다(onHomeLine, 2026-12-28 사용자 결정). 칩 한 번 = 그날 했음/풀기(서버 저장, 화면 먼저 바꾸고 실패하면 되돌리고 알림).
//   적을 칸이 있는 체크(숫자·시간·메모, 요청 4707·4732)는 '했음' 단추를 거치지 않는다: 칩·달력 날짜 = 입력 칸 열기(식사 칸과 같은 규칙), 저장하면 그날 기록됨,
//   칸을 모두 비워 저장하면 기록이 풀린다(알림 [되돌리기]). 시간·메모만 있는 체크는 기록 없는 날 빈 채 [저장] = 했음만 남김(그때만 [했음 풀기]가 보임).
//   칸은 그 날짜의 값만 보인다(빈 날은 빈칸 — WALKSAVE 요청 4506). 칸을 떠나면 저장 + [저장] 단추. 홈 줄·시트 날짜 칸이 같은 길(saveField).
//   근력 칩 = 그날 내용 칸(글 + 운동 넣기 + [했음]·[저장], habit-day-box.js·habit-note.js, 2026-12-28 사용자 결정). 누르기만으로는 했음이 되지 않는다.
//   한 줄짜리 칸(체크)은 누른 칩 바로 아래에 열린다(placeField, 요청 4732). 식사처럼 여러 줄인 칸은 전체 폭.
//   칸 닫기 ✕ 없음 — 칸은 그 칩을 다시 눌러 닫는다. 음주 칩도 같다(▾ 단추 없음): 누르면 종류·단위 칸, 칸 안 종류 칩 = 1잔 더하기.
//   칩 꾹 누르기(폰)·우클릭(PC)·[›] = 시트. 하나도 없으면 `습관 [+ 습관]` 한 줄(만드는 단추 하나만, 안내문 없음).
// - 자리: 칸 끄기(view_prefs.home_off 'repeat')가 아니면 [하루]를 그릴 때부터 한 줄 높이를 잡고, 서버 목록을 받은 뒤 칩을 채운다(줄 높이 그대로 — 깜박임 없음).
//   표가 아직 없는 서버(DB 적용 전)면 칸째 없다.
// - 시트(요청 4314 HABITCARD → HABITAPPLY 확정 시안 docs/design/approved/habit-view.html, 12/15): 글은 habit-view.mjs 한 곳.
//   첫 화면 = 습관 카드 목록(가 다 펼침: 모양별 그림 — 식사 오늘 4칸·7일 표, 음주·근력 5주 달력(칸 = 단계·칠하기), 달리기 이번 주·8주 막대, 걸음 7일·5주 막대, 체크 4주 칸).
//   카드 제목 줄을 누르면 '세부'(뒤로가기 한 겹, sheet.detail): 머리 [‹ 습관]·이름·[수정] + 판단 줄 + 그림 + 이번 달 달력. [수정] = 습관별 설정 화면(이름·주 n회·자주·하루 목표·[휴지통으로]).
//   날짜 누르기(요청 4310): 식사·거리·숫자/시간/메모 칸 습관은 '그 날짜 고르기' — 달력 아래에 그 날짜의 기록 칸(홈 칸과 같은 공용 칸 부품)이 열려
//   보기·더하기·고치기·지우기. 같은 날짜를 다시 누르면 닫힘, [오늘로]. 미래 날짜는 누르는 칸이 아님. 음주 = 조금 → 적당히 → 많이 → 안 마심(했음 줄 num), 근력·단순 체크 = 칠하기 ↔ 지우기.
//   만들기(요청 4312) = 이름 · 본보기 6가지(고르면 기록 방식·자주가 채워지고 한 줄 설명만, '직접 만들기'만 기록 방식 고르기) · 자주 · 기록 칸(지금 그대로).
//   [휴지통으로](요청 4285)는 서버 함수 하나(trashTrack): 그 항목과 딸린 '했음'·기록 줄이 함께 앱 휴지통으로(30일 뒤 저절로 영구 삭제), 알림 [되돌리기].
//   시트 맨 아래 접힌 '휴지통 N'은 공용 휴지통 부품(trash-box.js, 종류 'repeat_track')이 그린다 — 되살리기·영구 삭제·[휴지통 비우기]·고르기·밀기.
//   모양 바꾸기(요청 4270)는 서버 함수 하나(reshapeTrack): 다른 모양 기록 줄이 있으면 확인 한 번 → 그 줄은 휴지통 + 알림 [되돌리기].
//   음주는 주기 '기록만' 고정 — 주기 고르기 줄 대신 글자만, 목표·연속 숫자 없음(repeat-model isLog).
//   걷기(steps, 요청 4321번): 칸·안내 한 줄·폰에서 가져오기는 repeat-steps.js. '했음' = 하루 목표를 넘긴 날(doneSet), 칩·날짜 = 걸음 수 칸 열기.
// 기기 저장 없음(모든 값·지난번 값은 서버 기록에서). 숫자는 repeat-model.mjs가 계산한다.
import {SHAPES, CADENCES, WEEKDAY_NAMES, VIEW_ISO_ORDER, FIELD_KEYS, FIELD_NAMES, NAME_MAX, MEMO_MAX, STAT_DAYS, addDays, chipValue,
  monthOf, shiftMonth, monthLabel, trackDraft, checkValues, shapeOf, isDay, isLogOnlyShape, PRESETS, presetOf, CHECK_GOAL_MAX,
  MEAL_GOAL_KEYS, MEAL_GOAL_NAMES, MEAL_GOAL_MAX, isNumberCheck, isEntryCheck, CHECK_NUM_MAX, checkGoalOf} from './repeat-model.mjs';
import {patchHtml} from './dom-patch.mjs';
import {readRepeat, readEntries, createTrack, updateTrack, trashTrack, REPEAT_TRASH_KIND, addCheck, removeCheck, recordCheck} from './repeat-data.js';
import {createExercise, EXERCISE_SHAPES} from './repeat-exercise.js'; // HAB-운동: 세트·거리 빠른 입력 칸과 시트 추이
import {createMealDrink, MD_SHAPES} from './repeat-meal.js'; // HAB-식사음주: 식사(사진 AI·음식 찾기)·음주(+1) 칸과 시트 주간 합
import {createRuns} from './repeat-runs.js'; // HLTH-달리기(요청 4321번): 폰이 읽은 달리기를 거리 습관에
import {createSteps} from './repeat-steps.js'; // HLTH-걷기(요청 4321번): 폰 걸음 가져오기·고치기
import {isWalk, onHomeLine, stepsValue, dayText} from './repeat-steps-model.mjs';
import {habitIconKey, habitIconSvg} from './habit-icons.mjs'; // HABITCHIP A안: 칩 앞 아이콘
import {openBottomSheet, sheetWide} from './bottom-sheet.js';
import {placeAnchored, clearAnchored} from './anchored-popup.js';
import {bindLineHold} from './event-open.js';
import {notify} from './small-notice.js';
import {saveLook, saveAttrs, paintSave} from './save-guard.mjs';
import {emptyHtml, failHtml, waitHtml, waitInlineHtml} from './wait-state.js';
import {createAnchoredMenu} from './anchored-menu.js';
import {featuresNow, myFeaturesOrNull} from './my-features.js'; // 요청 4890번·4883번 PR: 습관(생활)은 운영자 기능 'life'가 있는 작업공간만
import {habitData, cardHtml, cardsHtml, listHeadHtml, detailHtml, drinkLevelOf, nextDrinkLevel, DRINK_LEVELS} from './habit-view.mjs'; // HABITAPPLY: 확정 시안 그대로의 카드·세부 글
import {registerScreenFind, refreshScreenFind, finderOf} from './screen-find.js';

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const SAVE_FAIL = '저장하지 못했어요.';
const seoulHour = () => new Date(Date.now() + 9 * 3600e3).getUTCHours(); // 식사 끼니 미리 고르기(서울 시각)
// 시트는 #appView 안에 둔다 — 앱 공용 날짜 표시(.ds-today·.ds-today-num, ui-standard.css #appView 규칙)를 그대로 받게.
const sheetHost = () => document.querySelector('#appView') || document.body;
// 휴지통 칸(공용 trash-box.js)은 시트를 열 때만 불러온다 — 홈 첫 그리기에 공용 휴지통 부품·스타일을 붙이지 않게.
const loadTrashBox = () => import('./trash-box.js');
const loadTrashRpc = () => import('./trash-rpc.js');
// 설정([수정]) 화면 글도 세부를 열 때 미리 받아 [수정]에서 쓴다.
const loadEdit = () => import('./habit-edit.mjs');
export const REPEAT_TRASH = 'repeat-trash'; // C15 우클릭 [휴지통 비우기] 이름(data-ctx-trash)
const TRASH_MISSING = 'missing'; // project-trash-model TRASH_STATE.MISSING과 같은 값(서버에 아직 이 종류가 없음 — DB 적용 전)

// page: 생활 › 습관 화면(life.js)이 쓰는 것 — 근력 운동 내용도 첫 그림 앞에서 함께 읽는다(홈 줄은 시트를 열 때 읽는다).
export function mountHomeRepeat({host, rt, today, scope, isOff, onHide, page = false}) {
  const S = {key: '', status: 'idle', tracks: [], checks: new Map(), entries: [], from: '', linesFrom: '', to: '', day: '', field: '', at: null, seq: 0};
  const ENTRY_DAYS = 84; // 운동 추이·최근 종목은 최근 12주 기록 줄에서(설계 3절)
  let sheet = null; // {panel, close, month, form:{mode,id}|null, detail:track id|null(세부 화면), pick, trash...}
  // 빠른 입력 칸(줄 아래 한 줄)도 뒤로가기의 한 겹이다(설계 15-1, P2·B1): 열면 같은 주소로 기록 한 칸을 쌓고, 뒤로가기 = 칸만 닫힘(값은 이미 저장).
  // 사람이 닫으면(✕·칩) 그 칸을 history.back()으로 걷고, 날을 바꿔 저절로 닫힐 때는 주소를 움직이지 않도록 칸 표시만 지운다(replaceState).
  const BACK_KEY = 'kptuRepeatField';
  let backTok = '', backSeq = 0;
  const armBack = () => { if (backTok) return; backTok = `rf-${++backSeq}`; try { history.pushState({...history.state, [BACK_KEY]: backTok}, '', location.href); } catch { backTok = ''; } };
  function dropBack({user = false} = {}) {
    if (!backTok) return;
    const t = backTok; backTok = '';
    if (history.state?.[BACK_KEY] !== t) return;
    if (user) { history.back(); return; }
    const st = {...history.state}; delete st[BACK_KEY];
    try { history.replaceState(st, '', location.href); } catch { /* 기록 칸 표시만 */ }
  }
  window.addEventListener('popstate', event => { if (backTok && event.state?.[BACK_KEY] !== backTok) { backTok = ''; if (S.field) { void ex.flushAll(); S.field = ''; draw(); } } });
  // 근력 칸 안에 펼친 것([운동 넣기] 폼)의 뒤로가기가 아직 오는 중이면 그 뒤에 칸의 것을 걷는다.
  function closeField() {
    S.field = ''; leaveDay();
    const wait = window.KPTURouter?.layer?.settling?.(); if (!wait) { dropBack({user: true}); return; }
    const t = backTok; backTok = ''; // 곧이어 그리는 draw가 이 칸을 먼저 치우지 않게 넘겨받는다
    void wait.then(() => { if (t && history.state?.[BACK_KEY] === t) history.back(); });
  }
  // HABITCARD(요청 4314): 카드 → 세부 화면도 뒤로가기의 한 겹이다(표준 P2). 열면 같은 주소로 기록 한 칸을 쌓고, 뒤로가기 = 세부만 닫고 카드 목록으로.
  // 판 자신의 뒤로가기 칸(bottom-sheet.js)은 그대로 아래에 남는다. 판을 세부에서 닫으면 판이 자기 칸만 걷고 이 칸이 남으므로, 닫힌 뒤 한 칸 더 걷는다(sheetOrphan).
  const DETAIL_KEY = 'kptuRepeatDetail', SHEET_KEY = 'kptuBottomSheet';
  let detailTok = '', detailSeq = 0;
  // take: 다른 화면의 줄에서 온 첫 상세는 화면이 옮겨 온 그 칸을 쓴다(뒤로가기 한 번 = 누른 자리).
  const armDetail = (take = false) => { if (detailTok) return; detailTok = `rd-${++detailSeq}`; try { history[take ? 'replaceState' : 'pushState']({...history.state, [DETAIL_KEY]: detailTok}, '', location.href); } catch { detailTok = ''; } };
  function dropDetail({user = false} = {}) {
    if (!detailTok) return;
    const t = detailTok; detailTok = '';
    if (history.state?.[DETAIL_KEY] !== t) return;
    if (user) { goneBack(); return; }
    const st = {...history.state}; delete st[DETAIL_KEY];
    try { history.replaceState(st, '', location.href); } catch { /* 칸 표시만 */ }
  }
  window.addEventListener('popstate', event => {
    if (!detailTok || event.state?.[DETAIL_KEY] === detailTok) return;
    detailTok = '';
    if (sheet?.detail) { sheet.detail = null; sheet.pick = null; paintSheet(); }
  });
  function openDetail(id, take = false) {
    if (!sheet) return;
    void ex.flushAll(); void md.flushAll();
    sheet.detail = id; sheet.hadDetail = true; sheet.pick = null; sheet.form = null; armDetail(take); paintSheet(); void loadEdit().catch(() => {});
    sheet.panel.querySelector('[data-repeat-detail-back]')?.focus({preventScroll: true});
  }
  function closeDetail({focusCard = true} = {}) {
    if (!sheet?.detail) return;
    const id = sheet.detail;
    void ex.flushAll(); void md.flushAll();
    sheet.detail = null; sheet.pick = null; sheet.form = null;
    dropDetail({user: true}); paintSheet();
    if (focusCard) sheet.panel.querySelector(`[data-repeat-card="${CSS.escape(id)}"]`)?.focus({preventScroll: true});
  }
  // 판(폰·폴드)을 닫은 뒤에도 판 칸이 남아 있으면(세부에서 닫은 경우만) 한 칸 걷는다.
  let orphanBack = Promise.resolve(); // 그 뒤로가기가 올 때까지(leaveSheet가 기다린다)
  const goneBack = () => { orphanBack = new Promise(done => { window.addEventListener('popstate', () => setTimeout(done, 0), {once: true}); setTimeout(done, 1000); }); history.back(); };
  const sheetOrphan = () => { if (history.state && Object.hasOwn(history.state, SHEET_KEY) && !document.querySelector('dialog.bottom-sheet[open]')) goneBack(); };
  const ex = createExercise({rt, entries: () => S.entries, setEntries: fn => { S.entries = fn(S.entries); },
    markDone: (id, day) => { if (!checkOf(id, day)) putCheck({track_id: id, day, num: null, minutes: null, memo: null}); },
    redraw: () => { draw(); paintSheet(); }, changed: id => { redrawChip(id); paintSheet({keepPick: true}); }, focus,
    saveFail: (what, retry) => notify(`${what} ${SAVE_FAIL}`, {error: true, actions: [{label: '다시 시도', run: ({close}) => { close(); retry(); }}]})});
  const saveFail = (what, retry) => notify(`${what} ${SAVE_FAIL}`, {error: true, actions: [{label: '다시 시도', run: ({close}) => { close(); retry(); }}]});
  const md = createMealDrink({rt, entries: () => S.entries, setEntries: fn => { S.entries = fn(S.entries); },
    markDone: (id, day) => { if (!checkOf(id, day)) putCheck({track_id: id, day, num: null, minutes: null, memo: null}); },
    redraw: () => { draw(); paintSheet(); }, chip: id => { redrawChip(id); paintSheet({keepPick: true}); }, focus,
    saveFail, hour: () => seoulHour(), today});
  const steps = createSteps({rt, today, scope, ready: () => S.status === 'ok' && S.key === scope(), loading: () => S.status === 'loading', visible: () => !!(sheet?.page ? sheet.panel : host).offsetParent,
    tracks: () => S.tracks, entries: () => S.entries, setEntries: fn => { S.entries = fn(S.entries); }, checkOf: (id, day) => checkOf(id, day), putCheck: c => putCheck(c), dropCheck: (id, day) => dropCheck(id, day),
    hasHand: id => [...(S.checks.get(id)?.values() || [])].some(c => c.num != null), setTrack: row => { S.tracks = S.tracks.map(x => (x.id === row.id ? row : x)); },
    roots: () => [host, sheet?.panel].filter(Boolean), dayOf: el => dayOf(el), linesRead: day => S.linesFrom <= day, changed: id => { redrawChip(id); paintSheet({keepPick: true}); steps.refresh(id); },
    redraw: () => { draw(); paintSheet(); }, reload: () => { S.status = 'idle'; render(S.day); }, showSaved: (id, day) => showSaved(id, day), paintSaves: () => paintSaves(), saveFail,
    flush: () => { flushInputs(host); flushInputs(sheet?.panel); return Promise.all(inflight.values()); }});
  const runs = createRuns({rt, today, scope, ready: () => S.status === 'ok' && S.key === scope(), visible: () => !!(sheet?.page ? sheet.panel : host).offsetParent,
    tracks: () => S.tracks, entries: () => S.entries, setEntries: fn => { S.entries = fn(S.entries); }, setTrack: row => { S.tracks = S.tracks.map(x => (x.id === row.id ? row : x)); },
    markDone: (id, day) => { if (!checkOf(id, day)) putCheck({track_id: id, day, num: null, minutes: null, memo: null}); },
    roots: () => [host, sheet?.panel].filter(Boolean), changed: id => { redrawChip(id); paintSheet({keepPick: true}); }, saveFail});
  globalThis.addEventListener?.('pagehide', () => { void ex.flushAll(); void md.flushAll(); });
  // 근력 운동 그날 내용(habit-note.js): 읽기·쓰는 창·휴지통·메뉴 글은 그 파일, 줄·점 그리기는 habit-view.mjs. 습관 화면(시트·생활 › 습관)을 열 때 불러온다.
  let notes = null, notesRun = null, notesFail = false, askedNote = '';
  const noteDays = new Map(); // 습관 → 카드 아래 줄이 보이는 날(마지막에 누른 날, 없으면 오늘)
  const notesOf = () => import('./habit-note.js').then(m => notes ||= m.createHabitNotes({rt, scope, S, today, days: noteDays, checkOf, saveFail, changed: () => paintSheet({inPlace: true}), leave: leaveSheet,
      paint: (id, day, on) => { if (on) putCheck(blankCheck(id, day)); else dropCheck(id, day); draw(); paintSheet({inPlace: true}); }, send: (id, day) => sendField(pendKey(id, day), {}, () => addCheck(id, day, {}, rt))}));
  const loadNotes = () => notesRun ||= notesOf().then(n => n.load()).catch(() => { notesFail = true; paintSheet({inPlace: true}); }).finally(() => { notesRun = null; });
  const withNotes = async run => { if (!notes) await loadNotes(); if (notes) return run(notes); notify('내용을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); };
  // 홈 근력 칸(habit-day-box.js): 칩을 누르면 틀을 바로 그리고, 편집기와 그날 내용은 처음 누를 때 불러와 심는다. 칸이 열린 동안 draw는 이 칸을 갈아 끼우지 않는다(쓰는 중인 글·자판).
  let dayBox = null, dayRun = Promise.resolve(); // {el, handle}
  function mountDay(el, id, day) {
    const at = dayBox = {el, handle: null}, alive = () => dayBox === at, leave = () => { if (alive()) { closeField(); draw(); } };
    dayRun = dayRun.then(async () => {
      if (!alive()) return;
      try {
        const [m, n] = await Promise.all([import('./habit-day-box.js'), notesOf()]);
        if (alive() && !await n.open(id, day, '', null, {alive, open: opts => (at.handle = m.openDayBox(el, leave, opts))})) leave();
      } catch { if (alive()) { notify('내용을 열지 못했어요. 다시 눌러 주세요.', {error: true, record: false}); leave(); } }
    });
  }
  // 칸을 치운다: 적던 글과 하던 저장은 뒤에서 끝난다(habit-note.js closed).
  function leaveDay() { const at = dayBox; if (!at) return; dayBox = null; at.handle?.close(); at.el.remove(); }
  // 창·시트는 칸을 치운 뒤에 연다(같은 날 내용이 두 곳에 열리지 않게, 늦은 뒤로가기가 새 창을 닫지 않게).
  function afterDay(open) { if (!dayBox) { open(); return; } S.field = ''; draw(); const wait = window.KPTURouter?.layer?.settling?.(); if (wait) void wait.then(open); else open(); }
  window.addEventListener('kptu:view-changed', () => { if (dayBox && window.KPTURouter?.current !== 'home') { S.field = ''; draw(); } });
  const openDayNote = cell => void withNotes(n => n.openCell(cell));
  // 그날 기록의 습관 줄: 그 습관을 그 달로 열고 그날을 고른다. 아직 읽는 중이면 다 읽은 뒤에.
  let askedDay = null;
  function openDay(id, day) {
    if (S.status !== 'ok') { askedDay = {id, day}; return; }
    askedDay = null; const t = S.tracks.find(x => x.id === id); if (!t || !sheet) return;
    sheet.month = monthOf(day); openDetail(id, true); if (hasPanel(t)) sheet.pick = {id, day}; paintSheet();
  }
  function openText(id) { if (S.status === 'ok') { askedNote = ''; void withNotes(n => n.openId(id)); } else askedNote = id; } // 전체 찾기에서 온 한 장: 습관을 다 읽은 뒤에
  // 쓰는 창은 화면 전체를 쓰므로 습관 시트(폰 판은 맨 위 겹이다)를 먼저 닫고, 창이 닫히면 보던 자리 그대로 다시 연다. 생활 › 습관 화면은 그대로 둔다.
  async function leaveSheet() {
    if (!sheet || sheet.page) return () => paintSheet({inPlace: true});
    const {detail, month, noteMore} = sheet, top = sheet.panel.scrollTop;
    await sheet.close(); await orphanBack;
    return () => {
      if (sheet || !host.isConnected) return;
      openSheet({trigger: host.querySelector('[data-repeat-open]'), month});
      if (detail && S.tracks.some(t => t.id === detail && !t.archived_at)) { openDetail(detail); sheet.noteMore = noteMore; paintSheet(); }
      sheet.panel.scrollTop = top;
    };
  }

  // 칸 안 초점 옮기기: 시트가 열려 있으면 시트 칸 먼저(어두운 바탕 뒤 홈 칸이 아니라).
  function focus(sel) { (sheet?.panel.querySelector(sel) || host.querySelector(sel))?.focus({preventScroll: true}); }
  const active = () => S.tracks.filter(t => !t.archived_at);
  const homeList = () => active().filter(onHomeLine);
  // 생활 › 습관의 맨 위 찾기 칸('습관에서'): 습관 이름으로 카드 목록(그만 챙긴 것 포함)을 거른다. 홈의 습관 창은 그대로. 공용 판정(screen-find.js)·서버 검색 없음.
  let findText = '';
  const find = finderOf('habits', () => findText);
  const finding = () => !!sheet?.page && !!findText.trim();
  const narrow = rows => { if (!finding()) return rows; const f = find(); return f.empty ? rows : f.rank(rows, t => [t.name]); };
  const doneSet = id => {
    const m = S.checks.get(id), t = S.tracks.find(x => x.id === id);
    if (!isWalk(t)) return new Set(m ? m.keys() : []);
    const goal = checkGoalOf(t), mine = new Map(S.entries.filter(e => e.track_id === id && e.kind === 'steps').map(e => [e.day, e])); // 걷기: 목표를 넘긴 날
    return new Set([...new Set([...mine.keys(), ...(m ? m.keys() : [])])].filter(d => stepsValue(mine.get(d), m?.get(d))?.steps >= goal));
  };
  const doneMap = () => new Map(S.tracks.map(t => [t.id, doneSet(t.id)]));
  const checkOf = (id, day) => S.checks.get(id)?.get(day) || null;
  const putCheck = c => { if (!S.checks.has(c.track_id)) S.checks.set(c.track_id, new Map()); S.checks.get(c.track_id).set(c.day, {...c}); };
  const blankCheck = (id, day) => ({track_id: id, day, num: null, minutes: null, memo: null});
  const dropCheck = (id, day) => { S.checks.get(id)?.delete(day); };
  // WALKSAVE: 보내는 중인 칸 값(열쇠 = 'id|날짜'). 그사이 끝난 읽기(load)가 옛 서버 값으로 화면을 덮지 않게 받은 뒤 다시 얹는다.
  let cleared = ''; // 방금 비워서 푼 칸의 열쇠(다음 누름까지만)
  const pending = new Map(), inflight = new Map(); // inflight: 같은 열쇠 → 보내는 중 Promise(끝나면 true/false)
  const landed = new Set(); // 읽기(load)가 도는 사이 저장이 끝난 열쇠
  const pendKey = (id, day) => `${id}|${day}`;

  const settle = () => { for (const k of landed) if (!inflight.has(k)) pending.delete(k); landed.clear(); };
  const LINE_KINDS = [...EXERCISE_SHAPES, ...MD_SHAPES, 'steps'];
  // 세부 달력의 옛 달(요청 5175): 처음 읽기는 기록 줄을 12주까지만 받는다. 그보다 앞 달로 넘기면 아직 안 읽은 날만 더 읽어 얹고(여러 번 눌러도 읽기는 한 번에 하나),
  // 읽기 전·못 읽은 달은 '기록 없음'이라 하지 않으며 날짜를 누르지 못하게 둔다(모르는 채 그날 값을 덮지 않게).
  let older = null; // {busy} 아직 답을 기다림 · {fail} 못 읽음
  const monthRead = (t, month) => { const first = `${month}-01`; return S.key === scope() && first >= S.from && (first >= S.linesFrom || (t.shape === 'check' && !isWalk(t))); };
  // 홈에서 12주보다 옛 날을 볼 때도 그 달부터만 더 읽는다(식사는 기록 줄에서 나와, 읽기 전에는 안 한 날로 그리지 않는다).
  const dayUnread = () => S.status === 'ok' && S.key === scope() && !!S.day && S.linesFrom <= S.to && S.day < S.linesFrom && homeList().some(t => LINE_KINDS.includes(t.shape));
  async function loadOlder() {
    const t = sheet?.detail && S.tracks.find(x => x.id === sheet.detail);
    if (older || S.status === 'loading' || S.key !== scope()) return;
    const month = t && !monthRead(t, sheet.month) ? sheet.month : dayUnread() ? monthOf(S.day) : '';
    if (!month) return;
    const mine = older = {busy: true}, seq = S.seq, key = S.key, {from, linesFrom} = S;
    const first = [`${month}-01`, ...(linesFrom > today() ? [addDays(today(), -ENTRY_DAYS)] : [])].sort()[0]; // 처음 읽기에서 기록 줄을 못 받았으면 12주치부터
    const [got, entries] = await Promise.all([first < from ? readRepeat({from: first, to: addDays(from, -1)}, rt) : {ok: true, checks: []},
      first < linesFrom ? readEntries({from: first, to: addDays(linesFrom, -1), kinds: LINE_KINDS}, rt).catch(() => null) : []]);
    if (older !== mine) return;
    older = null;
    if (seq !== S.seq || key !== scope()) return; // 그사이 통째로 다시 읽었다(그 읽기가 끝나며 다시 본다)
    if (!got.ok || !entries) older = {fail: true};
    else {
      for (const c of got.checks) if (!checkOf(c.track_id, c.day)) putCheck(c);
      const have = new Set(S.entries.map(e => e.id));
      S.entries = [...entries.filter(e => !have.has(e.id)), ...S.entries];
      if (first < S.from) S.from = first;
      if (first < S.linesFrom) S.linesFrom = first;
    }
    if (dayUnread() || S.day < linesFrom) draw();
    paintSheet({inPlace: true}); // 잇달아 누르는 중에 ‹ › 를 새 단추로 갈아 끼우면 그 누름이 사라진다
  }
  // 생활 › 습관에 다시 들어옴·날이 바뀜: 보던 카드를 둔 채(again) 뒤에서 다시 읽는다.
  let again = false;
  function refresh(day) {
    if (S.status !== 'ok' || S.key !== scope() || gate() === false) { render(day); return; }
    if (sheet && !sheet.pick && day !== S.day && sheet.month === monthOf(S.day)) sheet.month = monthOf(day);
    again = true; S.day = day; void load(day);
  }
  async function load(day) {
    const t = today(), key = scope(), seq = ++S.seq;
    const back = [day < t ? day : t, ...(sheet?.detail ? [`${sheet.month}-01`] : [])].sort()[0]; // 옛 달을 보던 중 다시 읽으면 그 달까지
    const from = addDays(back, -STAT_DAYS), linesFrom = addDays(back, -ENTRY_DAYS), to = day > t ? day : t;
    S.status = 'loading';
    steps.wake(); runs.wake();
    const mark = order?.mark();
    const [got, entries] = await Promise.all([readRepeat({from, to}, rt), readEntries({from: linesFrom, to, kinds: LINE_KINDS}, rt).catch(() => null), page || sheet ? loadNotes() : null]);
    if (seq !== S.seq || key !== scope()) return;
    const kept = again; again = false;
    if (!got.ok) {
      settle(); steps.settle();
      if (kept && !got.missing) { S.status = 'ok'; notify('습관을 다시 읽지 못했어요', {error: true, record: false}); } else S.status = got.missing ? 'missing' : 'error';
      draw(); if (page) paintSheet(); return;
    }
    S.key = key; S.from = from; S.linesFrom = entries ? linesFrom : addDays(to, 1); S.to = to; S.status = 'ok'; older = entries ? null : {fail: true};
    if (S.day && (S.day < from || S.day > to)) { void load(S.day); return; } // 받는 사이 날을 바꿨으면 그 날로 다시
    S.tracks = order ? order.keep(got.tracks, mark) : got.tracks; S.checks = new Map();
    for (const c of got.checks) putCheck(c);
    for (const [k, v] of pending) {
      const [id, day] = k.split('|'), c = checkOf(id, day);
      if (v.gone) dropCheck(id, day); else if (c || S.tracks.some(t => t.id === id)) putCheck({...(c || blankCheck(id, day)), ...v});
    }
    settle();
    S.entries = steps.overlay(entries || []);
    draw(); paintSheet({keepPick: !!document.activeElement?.closest?.('[data-repeat-pick-panel]')});
    if (askedNote) openText(askedNote);
    if (askedDay) openDay(askedDay.id, askedDay.day);
    if (entries) { steps.kick(); runs.kick(); } // 다 그린 뒤 한가할 때만(기록 줄을 못 읽었으면 비교할 값이 없어 가져오지 않는다)
  }

  // 요청 4890번(2026-12-21 사용자 결정 "생활 메뉴는 운영자 전용", 습관은 생활의 일부, 4883번 PR 뒤로 줄 세우기): 홈 습관 줄도 운영자 기능 'life'가 있어야 그린다(서버 허용 표, 화면은 줄을 그릴지만 정함).
  // 기능 목록 답을 받기 전에는 줄도 읽기도 없고(자리도 안 만듦 — 줄이 생겼다 사라지는 깜박임 없음), 받은 뒤 한 번에 정한다. 목록을 못 읽었으면 빼지 않는다(메뉴와 같은 규칙).
  let gateFailed = false, lastOpts = {};
  function gate() {
    const got = featuresNow(rt);
    if (Array.isArray(got)) return got.includes('life');
    if (gateFailed) return true;
    void myFeaturesOrNull(rt).then(list => { if (!Array.isArray(list)) gateFailed = true; render(S.day, lastOpts); });
    return null;
  }
  function render(day, {hidden = false} = {}) {
    if (day !== S.day && older?.fail && S.linesFrom <= S.to) older = null;
    if (dayBox && day > today()) S.field = ''; // 근력 칸: 날을 옮기면 적던 것은 그날에 저장하고 새 날의 칸으로 바뀐다(다른 칸과 같음). 앞날은 적지 않는다
    S.day = day; lastOpts = {hidden};
    const clear = () => { S.field = ''; dropBack(); leaveDay(); host.hidden = true; host.replaceChildren(); };
    if (!hidden && !isOff()) {
      const allowed = gate();
      if (allowed !== true) { clear(); return; }
    }
    if (hidden || isOff()) { clear(); return; }
    const fresh = S.status === 'ok' && S.key === scope() && day >= S.from && day <= S.to;
    if (!fresh && S.status !== 'loading') void load(day); // 받는 동안에는 줄 자리만 — 받으면 load가 그린다
    draw();
    if (fresh) { steps.kick(); runs.kick(); }
  }

  // ---- 줄 ----
  // HABITCHIP: 음주·근력 칩은 시트 달력 칸과 같은 말·같은 단계(data-lv → 시트와 같은 색). 근력 칩 한 번 = 그날 내용 칸(2026-12-28 사용자 결정, dayBoxHtml), 음주 칩 한 번 = 음주 달력 열기(요청 4848번).
  function chipHtml(t, day) {
    const c = checkOf(t.id, day), done = isWalk(t) ? doneSet(t.id).has(day) : !!c, drink = t.shape === 'drink', paint = t.shape === 'sets';
    const lv = !done ? 0 : drink ? drinkLevelOf(c) : paint ? 3 : 0;
    // HABITCHIPB: '지금 열림'(아래 기록 칸이 이 칩 것)은 '오늘 했음'(data-rec)과 따로 보인다. 칸이 있는 종류는 모두 aria-expanded + data-open(칩 그리는 곳 한 곳).
    const open = S.field === t.id && homePanel(t) && (opensFirst(t) || done);
    const press = drink ? ' aria-haspopup="dialog"' : ` aria-pressed="${done}"`, exp = homePanel(t) ? ` aria-expanded="${open}"${open ? ' data-open="true"' : ''}` : '';
    const label = drink ? `${t.name} ${lv ? DRINK_LEVELS[lv] : '안 마심'}` : `${t.name}${done ? ' 했음' : ''}`;
    const ik = habitIconKey(t);
    return `<button type="button" class="ds-chip hrp-chip" data-repeat-chip="${esc(t.id)}" data-shape="${esc(t.shape)}" data-ic="${ik}" data-rec="${done}"${lv ? ` data-lv="${lv}"` : ''}${press}${exp} aria-label="${esc(label)}">${habitIconSvg(ik)}<span class="hrp-name">${esc(t.name)}</span></button>`;
  }
  const homePanel = t => t.shape === 'sets' || hasPanel(t); // 홈 줄 아래에 칸이 열리는 종류(근력 칸은 홈에만 있다 — 습관 화면은 달력 아래 줄·큰 창)
  const hasPanel = t => isWalk(t) || EXERCISE_SHAPES.has(t.shape) || MD_SHAPES.has(t.shape) || Object.keys(t.fields || {}).length > 0;
  // '했음' 없이도 칸이 먼저 열리는 종류: 식사·음주(기록 줄이 했음을 만듦)·근력(그날 내용)과 적을 칸이 있는 체크(요청 4707·4732).
  const opensFirst = t => isWalk(t) || t.shape === 'sets' || MD_SHAPES.has(t.shape) || isEntryCheck(t);
  // 기록 칸 글(홈 줄 아래 칸·시트의 날짜 고르기 칸 같은 부품. 거리·걸음 칸은 날짜 고르기에서만 열린다). pickDay가 있으면 시트 칸 — 누름·입력은 그 날짜로 간다.
  // 값은 그 날짜의 기록에서만(다른 날 값을 미리 채우지 않음 — WALKSAVE). 끝에 [저장] + '저장됨' 자리(글자 폭을 미리 잡아 둠 — 나타나도 줄이 움직이지 않게).
  function checkFieldHtml(t, day) {
    const f = t.fields || {}, c = checkOf(t.id, day) || {};
    const val = k => c[k] ?? '';
    const cells = [];
    if ('number_unit' in f) cells.push(`<label class="hrp-f"><input type="number" inputmode="decimal" min="0" step="any" data-repeat-input="num" value="${esc(val('num'))}" aria-label="${esc(t.name)} ${esc(f.number_unit || '숫자')}"><span>${esc(f.number_unit || '')}</span></label>`);
    if ('minutes' in f) cells.push(`<label class="hrp-f"><input type="number" inputmode="numeric" min="0" max="1440" step="1" data-repeat-input="minutes" value="${esc(val('minutes'))}" aria-label="${esc(t.name)} 분"><span>분</span></label>`);
    if ('memo' in f) cells.push(`<input type="text" class="hrp-memo" maxlength="${MEMO_MAX}" data-repeat-input="memo" value="${esc(c.memo ?? '')}" placeholder="메모" aria-label="${esc(t.name)} 메모">`);
    const saved = '<span class="hrp-saved" data-repeat-saved role="status" aria-live="polite"></span>';
    if (cells.length) cells.push(`<button type="button" class="row-act" data-repeat-save${saveAttrs(checkLook(t, day))}>저장</button>${isNumberCheck(t) ? saved
      : `<span class="hrp-tail" data-repeat-tail${onlyDone(t, day) ? ' data-blank' : ''}>${saved}<button type="button" class="row-act" data-repeat-undo>했음 풀기</button></span>`}`);
    return cells.join('');
  }
  // 적은 값 없이 했음만 있는 날(시간·메모만 있는 체크) — '저장됨' 자리에 [했음 풀기]를 보인다(자리는 처음부터 잡혀 있음).
  // SAVE1: [저장] 상태. inputs = 지금 화면 칸(없으면 저장된 값 그대로 그릴 때). 기록이 없는 날 빈 칸은 시간·메모만 있는 체크면 켜짐(누르면 '했음'만 남김), 숫자 체크면 꺼짐. 숫자 없이 했음만 남은 옛 날의 빈 숫자 칸도 켜짐(누르면 풀림).
  function checkLook(t, day, inputs = []) {
    const c = checkOf(t.id, day), raw = {num: c?.num, minutes: c?.minutes, memo: c?.memo}, busy = inflight.has(pendKey(t.id, day));
    for (const i of inputs) raw[i.dataset.repeatInput] = i.value;
    const next = checkValues(t, raw), keys = Object.keys(next), empty = keys.every(k => next[k] == null);
    const bad = inputs.some(i => i.type === 'number' && (i.validity?.badInput || (i.value !== '' && next[i.dataset.repeatInput] == null)));
    const changed = bad || (!!c && empty && isNumberCheck(t)) || (!c && empty ? !busy && !isNumberCheck(t) : !c || keys.some(k => next[k] !== (c[k] ?? null)));
    return saveLook({changed, busy, saved: !!c});
  }
  function paintSaves() {
    for (const root of [host, sheet?.panel]) for (const b of root?.querySelectorAll('[data-repeat-save],[data-walk-save]') || []) {
      const box = b.closest('[data-repeat-field]'), t = trackOf(b); if (!t) continue;
      paintSave(b, b.matches('[data-walk-save]') ? steps.look(t, dayOf(b), box.querySelector('[data-walk-in]')) : checkLook(t, dayOf(b), [...box.querySelectorAll('[data-repeat-input]')]));
    }
  }
  const hasValue = c => ['num', 'minutes', 'memo'].some(k => c[k] != null && c[k] !== '');
  const onlyDone = (t, day) => { const c = checkOf(t.id, day); return !!c && !isNumberCheck(t) && !hasValue(c); };
  function fieldHtml(t, day, pickDay = '') {
    // 칸마다 그 칸의 날짜(data-field-day): 입력·저장은 이 날짜로 간다(그리는 사이 홈 날짜가 바뀌어도 섞이지 않게).
    const at = `${pickDay ? ` data-pick-day="${esc(pickDay)}"` : ''} data-field-day="${esc(day)}"`;
    const under = pickDay ? '' : ' data-under'; // 홈의 한 줄 칸 = 누른 칩 바로 아래(placeField)
    // 칸은 칩 이름을 다시 쓰지 않는다(중복 제목 없음). 닫기 ✕ 없음 — 칩을 다시 누르면 닫힌다.
    if (t.shape === 'sets' && !pickDay) return dayBoxHtml(t, day);
    if (MD_SHAPES.has(t.shape)) return `<div class="hrp-field hrp-field-ex" data-repeat-field="${esc(t.id)}"${at}>${md.panelHtml(t, day)}</div>`;
    if (EXERCISE_SHAPES.has(t.shape)) return `<div class="hrp-field hrp-field-ex" data-repeat-field="${esc(t.id)}"${at}>${ex.panelHtml(t, day)}</div>`;
    if (isWalk(t)) return `<div class="hrp-field hrp-field-ex" data-repeat-field="${esc(t.id)}"${at}>${steps.panelHtml(t, day)}</div>`;
    // 홈 칸이 오늘이 아닌 날이면 맨 앞에 그 날짜(어느 날에 넣는지 늘 보이게).
    const past = pickDay || day === today() ? '' : dayLabel(day);
    return `<div class="hrp-field" data-repeat-field="${esc(t.id)}"${under}${at} role="group" aria-label="${esc(t.name)}${past ? ` ${esc(past)}` : ''}">${past ? `<span class="hrp-field-day">${esc(past)}</span>` : ''}${checkFieldHtml(t, day)}</div>`;
  }
  // 근력 칸의 틀: 글 자리 높이까지 처음부터 잡아 둔다(편집기가 와도 아래 줄이 움직이지 않게). [했음] = 내용 없이 했음만 켜고 끈다(paintDay).
  function dayBoxHtml(t, day) {
    return `<div class="hrp-field hrp-field-ex hrp-day" data-repeat-field="${esc(t.id)}" data-field-day="${esc(day)}" data-day-box data-enter-save role="group" aria-label="${esc(`${t.name} ${dayLabel(day)} 내용`)}" aria-busy="true"><div class="hrp-day-head">${day === today() ? '' : `<span class="hrp-field-day">${esc(dayLabel(day))}</span>`}<div data-day-head></div></div><div class="hrp-day-text" data-day-text></div>`
      + `<div class="hrp-day-foot"><button type="button" class="ds-chip" data-day-done aria-pressed="${!!checkOf(t.id, day)}">했음</button><span class="hrp-day-status" data-day-status role="status"></span><button type="button" class="row-act" data-edw-save data-enter-save-submit="nohint"${saveAttrs('off')}>저장</button></div></div>`;
  }
  const paintDone = () => { const b = dayBox?.el.querySelector('[data-day-done]'); if (b) b.setAttribute('aria-pressed', String(!!checkOf(dayBox.el.dataset.repeatField, dayBox.el.dataset.fieldDay))); };
  function draw() {
    if (isOff()) return;
    flushInputs(host); // 다시 그리기 전에 칸에 들어 있는(아직 안 보낸) 값을 그 칸의 날짜로 저장 — 다시 그리기가 친 값을 지우지 않게

    if (S.status === 'missing') { leaveDay(); host.hidden = true; host.replaceChildren(); return; }
    host.hidden = false;
    const day = S.day, list = homeList(), unread = dayUnread(), waiting = S.status === 'loading' || (unread && !older?.fail);
    let body;
    if (S.status === 'error' || (unread && older?.fail)) body = failHtml({retry: 'data-repeat-retry', text: '습관을 불러오지 못했어요.'});
    else if (S.status !== 'ok' || unread) body = '';
    else if (!active().length) body = `<button type="button" class="row-act hrp-add" data-repeat-new>+ 습관</button>`;
    else {
      body = `<div class="hrp-chips" data-repeat-chips>${list.map(t => chipHtml(t, day)).join('')}</div><button type="button" class="icon-btn hrp-more" data-repeat-open aria-label="습관 모두 보기" aria-haspopup="dialog">›</button>`;
    }
    const ft = !unread && S.field && list.find(t => t.id === S.field && (opensFirst(t) || checkOf(t.id, day)) && homePanel(t));
    if (!ft) S.field = '';
    if (ft) armBack(); else { dropBack(); S.at = null; }
    const keep = host.querySelector('[data-repeat-chips]')?.scrollLeft || 0;
    const focusChip = document.activeElement?.closest?.('[data-repeat-chip]')?.dataset.repeatChip;
    const line = `<div class="hrp-line" data-repeat-line role="group" aria-label="습관" aria-busy="${waiting}"><span class="hrp-head">습관</span>${body}</div>`;
    const held = ft && dayBox?.el.parentNode === host && dayBox.el.dataset.repeatField === ft.id && dayBox.el.dataset.fieldDay === day ? dayBox.el : null;
    if (held) { for (const el of [...host.children]) if (el !== held) el.remove(); held.insertAdjacentHTML('beforebegin', line); paintDone(); }
    else {
      leaveDay();
      host.innerHTML = line + (ft ? fieldHtml(ft, day) + steps.noteHtml(ft) : '');
      const box = host.querySelector('[data-day-box]'); if (box) mountDay(box, ft.id, day);
    }
    const chips = host.querySelector('[data-repeat-chips]'); if (chips) chips.scrollLeft = keep;
    fitChips();
    placeField();
    md.mount(host); // MEALPHOTO: 식사 기록 줄 사진 칸에 그림 붙이기
    if (focusChip) host.querySelector(`[data-repeat-chip="${CSS.escape(focusChip)}"]`)?.focus({preventScroll: true});
    if (unread) void loadOlder();
  }

  // 한 줄 칸의 자리(요청 4732): 첫 입력 칸의 가운데를 누른 칩의 가운데에 맞추고, 화면 밖으로 나가면 안쪽으로 민다. 그린 그 순간 한 번 정한다 —
  // 같은 칸을 다시 그려도(저장·줄 더하기) 처음 자리를 쓰고, 폭이 바뀔 때(폴드 펼침·창 크기)만 다시 잰다.
  function placeField() {
    const box = host.querySelector('[data-repeat-field][data-under]'), chip = box && host.querySelector(`[data-repeat-chip="${CSS.escape(box.dataset.repeatField)}"]`);
    if (!chip) return;
    // 폭은 내림한다: 반 폭 칸은 소수 폭(494.8)이라 반올림 값(495)으로 자리를 정하면 1px이 모자라 [저장]이 다음 줄로 떨어진다.
    const wide = Math.floor(box.getBoundingClientRect().width), key = `${box.dataset.repeatField}|${box.dataset.fieldDay}|${wide}`;
    box.style.removeProperty('--hrp-at'); box.style.width = 'max-content';
    if (S.at?.key !== key) box.removeAttribute('data-tail-first');
    const at = box.getBoundingClientRect(), w = Math.ceil(at.width);
    if (S.at?.key !== key) {
      const c = chip.getBoundingClientRect(), line = chip.parentElement.getBoundingClientRect(), inp = box.querySelector('input').getBoundingClientRect();
      const mid = (Math.max(c.left, line.left) + Math.min(c.right, line.right)) / 2 - at.left, want = Math.max(0, mid - (inp.left + inp.width / 2 - at.left));
      // '저장됨' 빈자리가 칸을 왼쪽으로 밀어내지 않게, 오른쪽이 모자라면 그 자리를 칸 앞에 둔다.
      const tail = box.querySelector('.hrp-tail,.hrp-saved'), gap = tail ? w - (tail.previousElementSibling.getBoundingClientRect().right - at.left) : 0;
      const flip = !!tail && w <= wide && want + w > wide && want >= gap;
      S.at = {key, flip, left: Math.floor(flip ? Math.min(want, wide - w + gap) - gap : want)};
    }
    box.style.width = '';
    box.toggleAttribute('data-tail-first', S.at.flip);
    box.style.setProperty('--hrp-at', `${Math.max(0, Math.min(S.at.left, wide - w))}px`);
  }
  // 요청 4890번(홈 맨 위 독립 한 줄): 칩이 한 줄에 다 안 들어가면 가로로 밀게 두지 않고 이름을 감추고 그림만 남긴다(이름은 읽어 주는 이름·시트에 그대로). 그림만으로도 안 들어가면 이름을 되돌리고 좌우 밀기.
  // 그린 같은 차례 안에서 재서 정하므로 이름이 보였다 사라지는 깜박임이 없고, 폭이 바뀔 때(폴드 펼침·창 크기)만 다시 잰다.
  function fitChips() {
    const chips = host.querySelector('[data-repeat-chips]'), keep = chips ? chips.scrollLeft : 0; // 재는 동안 폭이 바뀌어도 옆으로 밀린 자리는 그대로
    host.removeAttribute('data-icons');
    if (!chips || chips.scrollWidth <= chips.clientWidth + 1) { if (chips) chips.scrollLeft = keep; return; }
    host.setAttribute('data-icons', '');
    // 그림만으로도 안 들어갈 만큼 습관이 아주 많으면 이름을 되돌리고 마지막 수단으로 좌우 밀기를 남긴다(그림만 남겨도 못 고치는 줄에서 이름까지 잃지 않게).
    if (chips.scrollWidth > chips.clientWidth + 1) host.removeAttribute('data-icons');
    chips.scrollLeft = keep;
  }
  // 창 크기뿐 아니라 이 칸의 폭만 바뀌어도(폴드 펼침·창 크기) 다시 잰다.
  let seenW = -1;
  new ResizeObserver(() => { const w = Math.round(host.getBoundingClientRect().width); if (w !== seenW) { seenW = w; fitChips(); } if (S.field) placeField(); }).observe(host);

  async function toggle(id, day, {from = 'line'} = {}) {
    const t = S.tracks.find(x => x.id === id); if (!t) return;
    if (from === 'line') flushInputs(host); // 칸에 친 값이 칩 누름보다 늦게 저장되지 않게(아래 '값이 있나' 판단 전에)
    const was = checkOf(id, day);
    if (from === 'line' && t.shape === 'sets' && day > today()) return; // 앞날은 적지 않는다(달력 칸과 같음)
    // 식사·음주·근력·적을 칸이 있는 체크: 칩 한 번 = 기록 칸 열기·닫기(식사·음주 했음은 기록 줄이 생길 때 서버가, 체크는 칸을 저장할 때). 음주 1잔 더하기는 열린 칸 안 종류 칩.
    if (from === 'line' && opensFirst(t)) { if (S.field === id) { void md.flushAll(); closeField(); } else S.field = id; draw(); return; }
    if (was) { dropCheck(id, day); if (S.field === id) closeField(); }
    else { putCheck({track_id: id, day, num: null, minutes: null, memo: null}); if (from === 'line' && hasPanel(t)) S.field = id; }
    draw(); paintSheet();
    try {
      if (was) await removeCheck(id, day, rt);
      else {
        const saved = await addCheck(id, day, {}, rt);
        // 늦게 온 '했음' 응답(빈 값)이 그사이 칸에 넣은 값(saveField)을 덮지 않게 — 화면의 값이 이긴다(main 시험 깨짐 이슈 4337: 덮인 빈 값 때문에 칩 다시 누름이 '풀기'로 가 기록을 지웠다).
        const cur = checkOf(id, day);
        if (cur) putCheck({...saved, ...cur, track_id: id, day});
      }
    } catch {
      if (was) putCheck(was); else dropCheck(id, day);
      if (S.field === id && !was) S.field = '';
      draw(); paintSheet();
      notify(`'${t.name}' ${SAVE_FAIL}`, {error: true, actions: [{label: '다시 시도', run: ({close}) => { close(); void toggle(id, day, {from}); }}]});
    }
  }
  // 칸 저장(홈 칸·시트 날짜 칸 같은 길). 칸의 입력을 모두 읽어 그 칸의 날짜로 보낸다. button = [저장] 단추(바뀐 게 없어도 '저장됨'·알림).
  // 아직 기록이 없는 날에도 저장하고(그날 기록됨), 적어 둔 값을 모두 비우면 기록을 푼다(요청 4707·4732).
  // 기록이 없는 날 빈 채 [저장]: 시간·메모만 있는 체크 = 했음만 남김, 숫자 칸 체크 = 숫자가 곧 기록이라 알림만.
  async function saveField(el, {button = false} = {}) {
    const box = el.closest('[data-repeat-field]'), id = box?.dataset.repeatField, day = dayOf(el);
    const t = S.tracks.find(x => x.id === id), c = t && checkOf(id, day), byNumber = isNumberCheck(t); if (!isEntryCheck(t)) return false;
    const inputs = [...box.querySelectorAll('[data-repeat-input]')], raw = {num: c?.num, minutes: c?.minutes, memo: c?.memo};
    for (const inp of inputs) raw[inp.dataset.repeatInput] = inp.value;
    box.removeAttribute('data-dirty');
    const next = checkValues(t, raw), key = pendKey(id, day);
    // 숫자가 아니거나 범위 밖이면 '비움'으로 읽어 기록을 지우지 않는다.
    const bad = inputs.find(i => i.type === 'number' && (i.validity?.badInput || (i.value !== '' && next[i.dataset.repeatInput] == null)));
    if (bad) { notify(`0~${Number(bad.max || CHECK_NUM_MAX).toLocaleString('ko-KR')} 사이 숫자로 넣어 주세요.`, {error: true}); return false; }
    if (Object.values(next).every(v => v == null)) {
      if (c && (byNumber || hasValue(c))) { if (!button) cleared = key; return clearRecord(t, day); }
      if (!c) {
        // 칸을 비우고 곧바로 [저장]을 누른 것이면 칸을 떠나며 이미 풀렸다(cleared) — 그 누름이 했음을 다시 넣지 않게.
        const again = cleared === key || inflight.has(key); cleared = '';
        if (!button || again) return true;
        if (byNumber) { notify('숫자를 넣어 주세요.'); return true; }
      }
    }
    if (c && Object.keys(next).every(k => next[k] === (c[k] ?? null))) {
      // 바뀐 게 없음: 보내는 중이면(칸을 떠나며 막 보낸 값) 그 끝을 기다려 알린다.
      if (button) { const wait = inflight.get(key); if (wait) { if (await wait) notify('저장했어요.'); } else { showSaved(id, day); notify('저장했어요.'); } }
      return true;
    }
    return commitValues(t, day, next, {button});
  }
  // 같은 습관·같은 날짜의 보내기는 한 줄로(앞 것이 끝난 뒤 다음 것) — 넣기·수정·삭제가 서버에서 순서가 바뀌지 않게.
  async function sendField(key, value, work) {
    const prev = inflight.get(key), run = (prev ? prev.then(work) : work()).then(() => true, () => false);
    pending.set(key, value); inflight.set(key, run); paintSaves();
    const ok = await run, last = inflight.get(key) === run;
    if (last) { inflight.delete(key); paintSaves(); }
    if (pending.get(key) === value) { if (ok && S.status === 'loading') landed.add(key); else pending.delete(key); } // load가 도는 사이면 그 답은 저장 전 값일 수 있어 load가 얹은 뒤 치운다
    return {ok, last, clean: prev ? await prev : true}; // clean: 바로 앞 것도 저장됐는가(되돌릴 값이 서버 값인가)
  }
  const repaintField = id => { redrawChip(id); paintTail(id); if (sheet?.pick) paintSheet({keepPick: true}); paintSaves(); };
  async function commitValues(t, day, next, {button = false} = {}) {
    const id = t.id, c = checkOf(id, day), before = c && {...c};
    putCheck({...(c || blankCheck(id, day)), ...next});
    const sent = sendField(pendKey(id, day), next, () => recordCheck(id, day, next, {had: !!c}, rt));
    repaintField(id);
    if ((await sent).ok) { showSaved(id, day); if (button) notify('저장했어요.'); return true; }
    // 되돌리기는 이 저장이 바꾼 칸만, 그사이 다른 값으로 바뀌지 않았을 때만(늦은 실패가 새 값을 옛 값으로 덮지 않게).
    const now = checkOf(id, day);
    if (now && before) putCheck({...now, ...Object.fromEntries(Object.keys(next).filter(k => now[k] === next[k]).map(k => [k, before[k] ?? null]))});
    else if (now && Object.keys(next).every(k => now[k] === next[k])) dropCheck(id, day);
    repaintField(id);
    saveFail(`'${t.name}' 기록을`, () => void commitValues(t, day, next, {button}));
    return false;
  }
  const boxesOf = (id, day) => [host, sheet?.panel].filter(Boolean).flatMap(r => [...r.querySelectorAll(`[data-repeat-field="${CSS.escape(id)}"]`)]).filter(b => !day || dayOf(b) === day);
  function paintTail(id) {
    const t = S.tracks.find(x => x.id === id); if (!t) return;
    for (const b of boxesOf(id)) b.querySelector('[data-repeat-tail]')?.toggleAttribute('data-blank', onlyDone(t, dayOf(b)));
  }
  // 칸을 비워 저장·[했음 풀기] = 그날 기록 풀기. 알림 [되돌리기]로 그 값 그대로 되살린다.
  async function clearRecord(t, day) {
    const id = t.id, was = checkOf(id, day); if (!was) return true;
    dropCheck(id, day);
    const sent = sendField(pendKey(id, day), {gone: true}, () => removeCheck(id, day, rt));
    repaintField(id);
    const {ok, last} = await sent;
    if (!ok) {
      if (!checkOf(id, day)) putCheck(was);
      draw(); paintSheet();
      saveFail(`'${t.name}' 기록을`, () => void clearRecord(t, day));
      return false;
    }
    if (last) notify(`${+day.slice(5, 7)}/${+day.slice(8)} '${t.name}' 기록을 삭제했어요.`, {deleted: true, label: `'${t.name}' 기록 삭제`, undo: async () => {
      const row = await recordCheck(id, day, {num: was.num ?? null, minutes: was.minutes ?? null, memo: was.memo ?? null}, {}, rt);
      putCheck({...was, ...row, track_id: id, day}); draw(); paintSheet();
      return {silent: true};
    }});
    return true;
  }
  // 칸에 친 뒤 아직 보내지 않은 값(입력 중 다시 그리기·칩 누름)을 저장한다. 친 칸(data-dirty)만, 칸마다 한 번(saveField가 그 칸 입력을 모두 읽는다).
  function flushInputs(root) {
    for (const box of root?.querySelectorAll?.('[data-repeat-field][data-dirty]') || []) {
      const inp = box.querySelector('[data-repeat-input]'), w = box.querySelector('[data-walk-in]');
      if (inp) void saveField(inp); else if (w) void steps.saveBox(w, trackOf(w));
    }
  }
  // '저장됨' 표시: 그 습관·그 날짜 칸(홈·시트 어디든 지금 보이는 칸)에 잠깐(2초) — 자리는 칸을 그릴 때 이미 잡혀 있다.
  const savedTimers = new Map();
  function showSaved(id, day) {
    for (const b of boxesOf(id, day)) { const s = b.querySelector('[data-repeat-saved]'); if (s) s.textContent = '저장됨'; }
    const key = pendKey(id, day);
    clearTimeout(savedTimers.get(key));
    savedTimers.set(key, setTimeout(() => {
      savedTimers.delete(key);
      for (const r of [host, sheet?.panel]) for (const b of r?.querySelectorAll?.(`[data-repeat-field="${CSS.escape(id)}"] [data-repeat-saved]`) || []) if (dayOf(b) === day) b.textContent = '';
    }, 2000));
  }
  // 칸 입력 중에는 줄 전체를 다시 그리지 않는다(초점·자판 지킴, RC5-02) — 그 칩 글자와 머리 숫자만.
  function redrawChip(id) {
    const t = S.tracks.find(x => x.id === id), chip = host.querySelector(`[data-repeat-chip="${CSS.escape(id)}"]`);
    if (!t || !chip) return;
    // 칩 단추는 그 자리에 두고 속성·글자만 맞춘다(WALKSAVE): 칸을 떠나며 저장할 때 칩을 갈아 끼우면, 그 칩을 누르던 손가락의 누름이 사라졌다
    // (칸에 값을 치고 바로 칩을 누르면 첫 누름이 먹지 않음).
    const tpl = document.createElement('template'); tpl.innerHTML = chipHtml(t, S.day);
    const next = tpl.content.firstElementChild; if (!next) return;
    for (const a of [...chip.attributes]) if (!next.hasAttribute(a.name)) chip.removeAttribute(a.name);
    for (const a of [...next.attributes]) if (chip.getAttribute(a.name) !== a.value) chip.setAttribute(a.name, a.value);
    if (chip.innerHTML !== next.innerHTML) chip.innerHTML = next.innerHTML;
  }

  // 홈 줄 아래 칸(host)과 시트의 날짜 고르기 칸(sheet.panel)이 같은 처리기를 쓴다. 날짜는 칸의 data-pick-day(시트) 또는 홈의 날(S.day).
  const dayOf = el => el.closest?.('[data-field-day]')?.dataset.fieldDay || el.closest?.('[data-pick-day]')?.dataset.pickDay || S.day;
  const trackOf = el => S.tracks.find(x => x.id === el.closest?.('[data-repeat-field]')?.dataset.repeatField);
  // 칸 안 단추(식사·음주·운동 부품). 처리했으면 true.
  function fieldClick(b) {
    const t = trackOf(b); if (!t) return false;
    const day = dayOf(b);
    if (b.matches('[data-repeat-save]')) { void saveField(b, {button: true}); return true; }
    if (b.matches('[data-day-done]')) { void paintDay(t.id, day); return true; }
    if (b.matches('[data-repeat-undo]')) { void clearRecord(t, day); return true; }
    if (isWalk(t) && steps.onClick(b, t, day)) return true;
    if (b.closest('.hrp-md') && md.onClick(b, t, day)) return true;
    if (b.closest('.hrp-ex') && ex.onClick(b, t, day)) return true;
    return false;
  }
  function fieldChange(event) {
    if (event.target.matches?.('[data-walk-in]')) return true; // 걸음 수는 칸 묶음을 떠날 때 한 번에(fieldOut)
    const mdEl = event.target.closest?.('.hrp-md input,.hrp-md select');
    if (mdEl) { const t = trackOf(mdEl); if (t && md.onChange(mdEl, t, dayOf(mdEl))) return true; }
    const exEl = event.target.closest?.('.hrp-ex [data-ex-new],.hrp-ex [data-ex-kg],.hrp-ex [data-ex-reps],.hrp-ex [data-ex-dist],.hrp-ex [data-ex-mountain],.hrp-ex [data-ex-time]');
    if (exEl) { const t = trackOf(exEl); if (t) ex.onChange(exEl, t, dayOf(exEl)); return true; }
    const el = event.target.closest?.('[data-repeat-input]'); if (el) { void saveField(el); return true; }
    return false;
  }
  const fieldDown = () => { cleared = ''; }; // 새로 누르기 시작하면 앞서 비운 것과는 다른 누름이다(saveField)
  // 걸음 수: 칸 묶음([저장] 포함)을 떠날 때 한 번만 저장한다([저장]은 그 단추가 저장).
  function fieldOut(event) {
    const el = event.target.closest?.('[data-walk-in]'), box = el?.closest('[data-repeat-field]'); if (!box?.hasAttribute('data-dirty') || box.contains(event.relatedTarget)) return;
    const t = trackOf(el); if (t) void steps.saveBox(el, t);
  }
  function fieldInput(event) {
    const rin = event.target.closest?.('[data-repeat-input],[data-walk-in]'); if (rin) { rin.closest('[data-repeat-field]')?.setAttribute('data-dirty', ''); paintSaves(); return; } // 아직 안 보낸 값 표시(flushInputs)
    const el = event.target.closest?.('.hrp-md :is([data-meal-q],[data-meal-k])'); if (!el) return;
    const t = trackOf(el); if (t) md.onInput(el, t, dayOf(el), !!event.isComposing); // MEALPASTE3: 글은 그대로 두고 찾기만(읽기는 [입력])
  }
  // MEALPASTE2: 찾기 칸(여러 줄을 받는 칸)에서 폰 키보드의 줄바꿈 키 = Enter(keydown Enter가 없는 키보드 대비). 줄바꿈은 넣지 않는다.
  function fieldBeforeInput(event) {
    if (event.inputType !== 'insertLineBreak' && event.inputType !== 'insertParagraph') return;
    const q = event.target.closest?.('.hrp-md [data-meal-q]'); if (!q) return;
    event.preventDefault(); const t = trackOf(q); if (t) md.onEnter(q, t, dayOf(q));
  }
  function fieldKey(event) {
    if (event.key !== 'Enter' || event.isComposing) return;
    const q = event.target.closest?.('.hrp-md [data-meal-q]');
    if (q) { event.preventDefault(); const t = trackOf(q); if (t) md.onEnter(q, t, dayOf(q)); return; }
    if (event.target.matches?.('[data-repeat-input],[data-walk-in],.hrp-ex input,.hrp-md input:not([type="file"])')) { event.preventDefault(); event.target.blur(); }
  }
  const chipNow = id => host.querySelector(`[data-repeat-chip="${CSS.escape(id)}"]`), moreNow = () => host.querySelector('[data-repeat-open]'); // 칸을 치우며 줄을 다시 그린 뒤의 단추
  host.addEventListener('click', event => {
    const b = event.target.closest?.('button'); if (!b || !host.contains(b)) return;
    if (steps.onAct(b) || runs.onAct(b)) return;
    if (b.closest('[data-repeat-field]') && fieldClick(b)) return;
    if (b.matches('[data-repeat-chip]')) {
      const id = b.dataset.repeatChip, shape = S.tracks.find(x => x.id === id)?.shape;
      if (shape === 'drink') { if (sheet?.detail === id) sheet.close(); else afterDay(() => openSheet({trigger: chipNow(id), detail: id})); } // 음주 칩 = 음주 달력(요청 4848번). 적는 것은 달력 칸에서
      else void toggle(id, S.day);
      return;
    }
    if (b.matches('[data-repeat-open]')) { afterDay(() => openSheet({trigger: moreNow()})); return; }
    if (b.matches('[data-repeat-new]')) { openSheet({trigger: b, form: {mode: 'new'}}); return; }
    if (b.matches('[data-repeat-retry]')) { S.status = 'idle'; render(S.day); }
  });
  host.addEventListener('pointerdown', fieldDown);
  host.addEventListener('change', fieldChange);
  host.addEventListener('focusout', fieldOut);
  host.addEventListener('input', fieldInput);
  host.addEventListener('compositionend', fieldInput); // 조합이 끝나면 찾기 글 다듬기(onInput)
  host.addEventListener('beforeinput', fieldBeforeInput);
  host.addEventListener('keydown', fieldKey);
  bindLineHold(host, {selector: '[data-repeat-chip]', onHold: chip => afterDay(() => openSheet({trigger: moreNow() || chip, ...(chip.dataset.shape === 'drink' ? {detail: chip.dataset.repeatChip} : {focus: chip.dataset.repeatChip})}))});

  // ---- HAB-보기 C① [노트로](요청 4184, 고른 안 docs/design/approved/repeat-carry.md): 그날 기록 하나 → 새 노트 한 장 ----
  // 글은 repeat-day-model.mjs noteDraft 한 곳(제목 '걷기 12.12', 노트 날짜 = 그날, 연결 없음). 습관 기록 원본은 그대로 둔다.
  // 길: 날짜 고르기 칸 머리 [노트로] + 시트 달력 날짜 칸 꾹 누르기·우클릭·Shift+F10 = 같은 메뉴 [노트로](RC1-01).
  const dayEntriesOf = (id, day) => S.entries.filter(e => e && !e.deleted_at && e.track_id === id && e.day === day);
  // [노트로]를 보일지: 그날 기록이 있나(걷기는 보일 숫자가 있을 때 — noteDraft가 글을 만드는 날과 같다). 글은 누를 때 만든다.
  const hasDraft = (t, day) => { const c = checkOf(t.id, day), list = dayEntriesOf(t.id, day); return isWalk(t) ? !!dayText(stepsValue(list[0], c)) : !!c || list.length > 0; };
  let noting = false, cellMenu = null;
  async function toNote(id, day) {
    const t = S.tracks.find(x => x.id === id);
    if (!t || !hasDraft(t, day) || noting) return;
    noting = true;
    try {
      const {noteDraft} = await import('./repeat-day-model.mjs'), draft = noteDraft(t, day, checkOf(id, day), dayEntriesOf(id, day)); if (!draft) return;
      const {createNoteDoc} = await import('./basket-data.js');
      const row = await createNoteDoc({title: draft.title, raw_text: draft.text, day}, rt);
      notify(`노트 '${draft.title}'를 만들었어요.`, {actions: row?.id ? [{label: '열기', run: ({close}) => { close(); void openNote(row.id); }}] : []});
    } catch {
      notify('노트를 만들지 못했어요.', {error: true});
    } finally { noting = false; }
  }
  async function openNote(id) {
    const open = await import('./source-open.js');
    sheet?.close?.();
    await open.openNote(id, {rt});
  }
  const CELL_SEL = '[data-repeat-track][data-repeat-day],[data-repeat-track][data-hv-paint],[data-repeat-track][data-hv-drink],[data-repeat-track][data-hv-note]';
  const cellDay = cell => cell.dataset.repeatDay || cell.dataset.hvPaint || cell.dataset.hvDrink || cell.dataset.hvNote || '';
  let menuCell = null;
  const cellMenuHtml = () => { const t = S.tracks.find(v => v.id === menuCell.dataset.repeatTrack), note = hasDraft(t, cellDay(menuCell)) ? '<button type="button" class="row-act" data-repeat-menu-note>노트로</button>' : '';
    return t.shape === 'sets' && notes ? notes.menuHtml(menuCell, note) : note; };
  function openCellMenu(cell, x, y) {
    const t = S.tracks.find(v => v.id === cell.dataset.repeatTrack), day = cellDay(cell);
    if (!t || (!(t.shape === 'sets' && notes) && !hasDraft(t, day))) return;
    menuCell = cell;
    cellMenu ||= createAnchoredMenu({id: 'hrpCellMenu', className: 'basket-link-menu hrp-cell-menu', label: '그날 기록', historyKey: 'kptuRepeatCellMenu',
      parent: trigger => trigger?.closest?.('#repeatPanel,.hrp-bsheet') || document.body,
      key: trigger => `${trigger.dataset.repeatTrack}|${cellDay(trigger)}|${trigger.dataset.hvNoteId || ''}`,
      render: () => cellMenuHtml(),
      onAction: (button, active) => { const el = active.trigger;
        if (button.matches('[data-repeat-menu-note]')) void toNote(el.dataset.repeatTrack, cellDay(el));
        else if (button.matches('[data-repeat-menu-text]')) openDayNote(el);
        else if (button.matches('[data-repeat-menu-paint]')) void paintDay(el.dataset.repeatTrack, cellDay(el));
        else if (button.matches('[data-repeat-menu-drop]')) void notes?.removeCell(el); }});
    cellMenu.open(cell, Number.isFinite(x) ? {at: {x, y}} : {});
  }

  // ---- 시트 ----
  const dayLabel = d => `${+d.slice(5, 7)}월 ${+d.slice(8)}일`;
  // 날짜 고르기 칸: 고른 날짜 + [오늘로] + 그 날짜의 기록 칸(홈 칸과 같은 부품). 칸이 없는 단순 체크는 여기 오지 않는다(날짜 = 했음 토글).
  function pickHtml(t) {
    const p = sheet?.pick; if (!p || p.id !== t.id) return '';
    const isToday = p.day === today();
    const note = hasDraft(t, p.day) ? '<button type="button" class="row-act" data-repeat-pick-note>노트로</button>' : ''; // HAB-보기 C①: 그날 기록이 있을 때만
    const head = `<div class="hrp-pick-head"><b class="hrp-pick-day" data-repeat-pick-day>${esc(dayLabel(p.day))}${isToday ? ' (오늘)' : ''}</b>${isToday ? '' : '<button type="button" class="row-act" data-repeat-pick-today>오늘로</button>'}${note}</div>`;
    return `<div class="hrp-pick" data-repeat-pick-panel="${esc(t.id)}">${head}${fieldHtml(t, p.day, p.day)}</div>`;
  }
  // HABITAPPLY: 세부 = 확정 시안의 세부 화면(habit-view.mjs detailHtml) + 달력 아래 그날 기록 칸(pickHtml, 지금 동작 그대로).
  const dataOf = t => habitData(t, {done: doneSet(t.id), checks: S.checks.get(t.id) || new Map(), entries: S.entries, notes: notes?.of(t.id) || null, notesFail: notesFail || !!notes?.failed(), noteDay: noteDays.get(t.id) || ''});
  function itemHtml(t, month) {
    const picked = sheet?.pick?.id === t.id ? sheet.pick.day : '';
    return detailHtml(t, dataOf(t), {month, today: today(), monthLabel: monthLabel(month), canNext: month < monthOf(today()), monthRead: monthRead(t, month), monthNote: monthRead(t, month) ? '' : older?.fail ? failHtml({retry: 'data-repeat-month-retry', text: '불러오지 못했어요.'}) : waitInlineHtml(), picked, pickHtml: pickHtml(t), noteList: notes && t.shape === 'sets' ? notes.listHtml(dataOf(t), month, today(), t.id, sheet?.noteMore || 0) : '', note: steps.noteHtml(t) + runs.noteHtml(t)});
  }
  function formHtml(form) {
    const t = form.mode === 'edit' ? S.tracks.find(x => x.id === form.id) : null;
    const d = form.draft ||= t ? {name: t.name, shape: t.shape, cadence: t.cadence, perWeek: t.per_week || 3, weekdays: t.weekdays || [], fields: {...(t.fields || {})}}
      : {name: '', preset: '', shape: 'check', cadence: 'daily', perWeek: 3, weekdays: [], fields: {}};
    const pressed = on => `aria-pressed="${!!on}"`;
    const preset = form.mode === 'new' ? presetOf(d.preset) : null, showShape = form.mode === 'edit' || preset?.custom, cur = shapeOf(d.shape);
    const presetRow = form.mode === 'new' ? `<div class="hrp-form-row" role="group" aria-label="습관 종류"><span class="hrp-form-k">본보기</span><span class="hrp-form-chips">${PRESETS.map(p => `<button type="button" class="ds-chip" data-repeat-preset="${p.id}" ${pressed(d.preset === p.id)}>${esc(p.name)}</button>`).join('')}</span></div>` : '';
    const descRow = preset && !preset.custom ? `<p class="hrp-form-row hrp-form-desc" data-repeat-desc>${esc(preset.desc || cur.desc)}</p>` : '';
    const shapeRow = !showShape ? '' : `<div class="hrp-form-row" role="group" aria-label="기록 방식"><span class="hrp-form-k">기록 방식</span><span class="hrp-form-chips">${SHAPES.filter(s => !s.presetOnly).map(s => `<button type="button" class="ds-chip" data-repeat-shape="${s.id}" ${pressed(d.shape === s.id)}>${esc(s.name)}</button>`).join('')}</span></div><p class="hrp-form-row hrp-form-desc" data-repeat-desc>${esc(cur.desc)}</p>`;
    const cad = isLogOnlyShape(d.shape) ? `<p class="hrp-form-row" data-repeat-cadence-fixed><span class="hrp-form-k">자주</span><span>${esc(CADENCES.find(c => c.id === 'log').name)}</span></p>`
      : `<div class="hrp-form-row" role="group" aria-label="자주"><span class="hrp-form-k">자주</span><span class="ds-seg ds-seg-sm">${CADENCES.map(c => `<button type="button" class="ds-seg-btn" data-repeat-cadence="${c.id}" ${pressed(d.cadence === c.id)}>${esc(c.name)}</button>`).join('')}</span></div>`;
    const per = d.cadence === 'weekly_n' && !isLogOnlyShape(d.shape) ? `<div class="hrp-form-row" role="group" aria-label="주 몇 번"><span class="hrp-form-k">주</span><span class="hrp-form-chips">${[1, 2, 3, 4, 5, 6, 7].map(n => `<button type="button" class="ds-chip" data-repeat-per="${n}" ${pressed(+d.perWeek === n)}>${n}회</button>`).join('')}</span></div>` : '';
    const wd = d.cadence === 'weekdays' && !isLogOnlyShape(d.shape) ? `<div class="hrp-form-row" role="group" aria-label="요일"><span class="hrp-form-k">요일</span><span class="hrp-form-chips">${VIEW_ISO_ORDER.map(n => `<button type="button" class="ds-chip" data-repeat-wd="${n}" ${pressed(d.weekdays.includes(n))}>${WEEKDAY_NAMES[n - 1]}</button>`).join('')}</span></div>` : '';
    const fields = d.shape === 'check' && showShape ? `<div class="hrp-form-row" role="group" aria-label="기록 칸(2개까지)"><span class="hrp-form-k">기록 칸</span><span class="hrp-form-chips">${FIELD_KEYS.map(k => `<button type="button" class="ds-chip" data-repeat-fieldkey="${k}" ${pressed(k in d.fields)}>${FIELD_NAMES[k]}</button>`).join('')}${'number_unit' in d.fields ? `<input type="text" class="hrp-unit" maxlength="6" data-repeat-unit value="${esc(d.fields.number_unit === true ? '' : d.fields.number_unit || '')}" placeholder="단위" aria-label="숫자 단위">` : ''}</span></div>` : '';
    // MEALPHOTO(요청 4344): 식사 모양만 '하루 목표' 줄(kcal·탄·단·지, 비우면 그 목표 없음). 저장은 이 창의 [저장]/[만들기](서버 fields.goal).
    const goalIn = k => `<input type="number" inputmode="decimal" min="1" max="${MEAL_GOAL_MAX[k]}" step="any" class="hrp-goal-in" data-repeat-goal="${k}" value="${esc(d.fields.goal?.[k] ?? '')}" placeholder="없음" aria-label="하루 목표 ${MEAL_GOAL_NAMES[k]}${k === 'kcal' ? '' : '(g)'}">`;
    const goalRow = d.shape === 'meal' ? `<div class="hrp-form-row" role="group" aria-label="하루 목표"><span class="hrp-form-k">하루 목표</span><span class="hrp-form-chips">${MEAL_GOAL_KEYS.map(k => `<label class="hrp-f">${k === 'kcal' ? `${goalIn(k)}<span>kcal</span>` : `<span>${MEAL_GOAL_NAMES[k]}</span>${goalIn(k)}<span>g</span>`}</label>`).join('')}</span></div>` : '';
    // 요청 4424: 숫자 칸이 있는 했다·안 했다 습관(걸음 수 등)도 '하루 목표' 한 칸(비우면 목표 없음). 저장 자리 = fields.goal.num.
    const unit = d.shape === 'steps' ? '걸음' : d.fields.number_unit === true ? '' : d.fields.number_unit || '';
    const checkGoalRow = d.shape === 'steps' || (d.shape === 'check' && 'number_unit' in d.fields) ? `<div class="hrp-form-row" role="group" aria-label="하루 목표"><span class="hrp-form-k">하루 목표</span><span class="hrp-form-chips"><label class="hrp-f"><input type="number" inputmode="decimal" min="1" max="${CHECK_GOAL_MAX}" step="any" class="hrp-goal-in" data-repeat-goal="num" value="${esc(d.fields.goal?.num ?? '')}" placeholder="없음" aria-label="하루 목표 ${esc(unit || '숫자')}"><span>${esc(unit)}</span></label></span></div>` : '';
    const canTrash = t && sheet?.trash?.state() !== TRASH_MISSING;
    const acts = `<div class="hrp-form-acts">${t ? `<button type="button" class="row-act" data-repeat-archive="${esc(t.id)}">그만 챙기기</button>` : ''}${canTrash ? `<button type="button" class="row-act" data-repeat-trash-track="${esc(t.id)}">삭제</button>` : ''}<span class="hrp-form-gap"></span><button type="button" class="row-act" data-repeat-form-cancel>취소</button><button type="button" class="primary" data-repeat-form-save>${t ? '저장' : '만들기'}</button></div>`;
    return `<form class="hrp-form" data-repeat-form novalidate><label class="hrp-form-row"><span class="hrp-form-k">이름</span><input type="text" data-repeat-name maxlength="${NAME_MAX}" value="${esc(d.name)}" placeholder="예: 걷기" required></label>${presetRow}${descRow}${shapeRow}${cad}${per}${wd}${fields}${goalRow}${checkGoalRow}<p class="hrp-form-err" data-repeat-form-err role="alert"></p>${acts}</form>`;
  }
  // 카드 목록의 한 장(확정 시안 '가 다 펼침'): 글은 habit-view.mjs 한 곳.
  const cardOf = t => cardHtml(t, dataOf(t), today(), steps.noteHtml(t) + runs.noteHtml(t));
  function sheetHtml() {
    if (!sheet) return '';
    const month = sheet.month, list = active(), old = S.tracks.filter(t => t.archived_at);
    const detail = sheet.detail ? list.find(t => t.id === sheet.detail) : null;
    if (sheet.detail && !detail) { sheet.detail = null; dropDetail({user: true}); } // 그만 챙기기·삭제로 사라진 습관의 세부는 카드 목록으로
    // 카드 목록 = 머리('습관' + [+ 습관]) + 카드들 / 세부 = 시안 세부 화면(머리 ‹ 습관 · 이름 · [수정], 달 넘기기는 달력 위).
    // 설정([수정]) = 확정 시안 설정 화면(세부 자리를 바꿔 그림, [취소]·‹ = 세부로). [+ 습관] 만들기 칸은 지금 그대로 카드 목록 위.
    const shown = narrow(list), gone = narrow(old);
    const edit = detail && sheet.form?.mode === 'edit' && sheet.form.id === detail.id ? sheet.form : null;
    const form = sheet.form?.mode === 'new' ? `<div class="hv-pad">${formHtml(sheet.form)}</div>` : '';
    const body = sheet.page && !sheet.detail && !(again && S.key === scope()) && (S.status === 'idle' || S.status === 'loading') ? waitHtml({rows: 3}) // 생활 › 습관: 읽는 동안은 자리만(빈 목록을 먼저 그렸다 바꾸지 않게)
      : S.status === 'error' ? `<div class="hv-pad">${failHtml({text: '습관을 불러오지 못했어요.'})}</div>`
      : edit ? edit.view.editHtml(detail, edit.draft, {canTrash: sheet?.trash?.state() !== TRASH_MISSING, error: edit.error || ''})
      : detail ? itemHtml(detail, month)
      : `${listHeadHtml(sheet.page)}${form}${shown.length ? cardsHtml(shown.map(cardOf)) : finding() && !gone.length ? emptyHtml('찾는 습관이 없어요') : ''}`;
    const arch = !detail && gone.length ? `<details class="hrp-old hv-pad"${finding() ? ' open' : ''}><summary>그만 챙긴 것 ${gone.length}</summary><ul class="hrp-old-list">${gone.map(t => `<li><span>${esc(t.name)}</span><button type="button" class="row-act" data-repeat-unarchive="${esc(t.id)}">다시 챙기기</button></li>`).join('')}</ul></details>` : '';
    return `<div class="hrp-sheet hv" data-repeat-sheet${detail ? ' data-repeat-detail' : ''}>${body}${arch}${detail ? '' : trashHtml()}</div>`;
  }
  // 시트 맨 아래 접힌 '휴지통 N'(그만 챙긴 것 아래). 서버에 휴지통 종류가 아직 없으면(DB 적용 전) 줄도 없다. 0개면 글자만 흐리게(숨기지 않음 — trash-standard 3-1).
  // 펼치면 공용 휴지통 부품의 머리 단추([휴지통 비우기])와 줄(되살리기·영구 삭제). 우클릭(C15)은 줄 어디서나 [휴지통 비우기].
  function trashHtml() {
    const tb = sheet?.trash;
    if (!tb || sheet.detail || tb.state() === TRASH_MISSING) return ''; // 세부 화면에는 휴지통 줄이 없다(카드 목록 맨 아래에만)
    const n = tb.count(), ctx = `data-ctx-trash="${REPEAT_TRASH}"${n === null ? '' : ` data-ctx-trash-n="${n}"`}`;
    const inside = sheet.trashOpen ? `<div class="hrp-trash-act">${tb.headActHtml()}</div>${tb.listHtml()}` : '';
    return `<details class="hrp-trash hv-pad${n === 0 ? ' is-empty' : ''}" data-repeat-trash${sheet.trashOpen ? ' open' : ''}><summary ${ctx}>휴지통${n === null ? '' : ` <span class="hrp-trash-n">${n}</span>`}</summary><div class="hrp-trash-box" ${ctx}>${inside}</div></details>`;
  }
  // 휴지통 칸만 다시 그린다(목록이 늦게 오거나 되살리기·영구 삭제 뒤) — 시트의 다른 자리(고치기 칸·초점·스크롤)는 그대로 둔다.
  // 초점이 휴지통 칸 안 단추였으면 같은 단추(같은 data- 표시)로 돌려놓는다.
  function paintTrash() {
    const root = sheet?.panel.querySelector('[data-repeat-sheet]'); if (!root) return;
    sheet.trash?.prunePick();
    const old = root.querySelector('[data-repeat-trash]'), active = document.activeElement;
    const key = old && active && old.contains(active) ? focusKey(active) : '';
    const tmp = document.createElement('div'); tmp.innerHTML = trashHtml();
    const next = tmp.firstElementChild;
    if (old && next) old.replaceWith(next); else if (old) old.remove(); else if (next) root.append(next);
    if (key) (root.querySelector(`[data-repeat-trash] ${key}`) || root.querySelector('[data-repeat-trash] summary'))?.focus({preventScroll: true});
  }
  const focusKey = el => { for (const a of el.attributes || []) if (a.name.startsWith('data-') && a.value) return `[${a.name}="${CSS.escape(a.value)}"]`; return el.tagName === 'SUMMARY' ? 'summary' : ''; };
  // keepPick: 날짜 고르기 칸 안에서 값만 고친 뒤 — 그 칸(입력 중인 초점)은 그대로 두고 달력·머리 숫자·주간 글만 바꾼다.
  function paintSheet({keepPick = false, inPlace = false} = {}) {
    if (!sheet) return;
    if (sheet.page) refreshScreenFind(); // 세부를 열고 닫으면 맨 위 찾기 칸도 맞춘다
    void loadOlder(); // 보는 달을 아직 안 읽었으면(읽었거나 답을 기다리면 아무것도 안 함)
    const box = sheet.panel.querySelector('[data-repeat-sheet-body]'); if (!box) return;
    const stays = (keepPick && sheet.pick && box.querySelector('[data-repeat-pick-panel]')) || (inPlace && sheet.detail && !sheet.form && box.querySelector('[data-repeat-item]'));
    if (!stays) flushInputs(box); // 날짜 칸에 친 값이 다시 그리기로 사라지지 않게(그 칸의 날짜로 저장). 칸을 그대로 두는 길에서는 치는 중인 값을 먼저 보내지 않는다(다른 기기 값을 덮던 것)
    if (stays) {
      const tmp = document.createElement('div'); tmp.innerHTML = sheetHtml();
      // 세부의 판단 줄·그림·달력만 바꾼다(그날 기록 칸 = 입력 중인 초점은 그대로).
      for (const li of box.querySelectorAll('[data-repeat-item]')) {
        const nx = tmp.querySelector(`[data-repeat-item="${CSS.escape(li.dataset.repeatItem)}"]`); if (!nx) continue;
        const lb = li.querySelector('.hv-detail-body'), nb = nx.querySelector('.hv-detail-body'); if (!lb || !nb) continue;
        // 머리 [노트로]는 기록이 있을 때만 — 이 칸에서 첫 숫자를 넣거나 지우면 그 단추만 더하고 뺀다.
        const head = lb.querySelector('.hrp-pick-head'), had = head?.querySelector('[data-repeat-pick-note]'), want = nb.querySelector('[data-repeat-pick-note]');
        if (head && !!had !== !!want) { if (had) had.remove(); else head.append(want.cloneNode(true)); }
        // 공용 dom-patch로 그 자리에서 고친다: 숫자를 치고 바로 다른 날짜를 누르면, 칸을 떠나며 달력을 갈아 끼워 그 누름이 사라졌다(요청 4707).
        const pick = lb.querySelector('.hrp-pick'); if (pick) nb.querySelector('.hrp-pick')?.replaceWith(pick.cloneNode(true));
        patchHtml(lb, nb.innerHTML);
      }
      return;
    }
    // 카드 목록에서 내용 줄·점만 바뀐 때: 그 카드들만 그 자리에서 고친다(누르던 칸을 갈아 끼우지 않게).
    if (inPlace && !sheet.detail && !sheet.form && box.querySelector('[data-repeat-card-item]')) {
      const tmp = document.createElement('div'); tmp.innerHTML = sheetHtml();
      for (const li of box.querySelectorAll('[data-repeat-card-item]')) { const nx = tmp.querySelector(`[data-repeat-card-item="${CSS.escape(li.dataset.repeatCardItem)}"]`); if (nx) patchHtml(li, nx.innerHTML); }
      return;
    }
    const scroller = sheet.panel.querySelector('.bottom-sheet-body') || sheet.panel, top = scroller.scrollTop;
    const outer = sheet.panel.scrollTop;
    const active = document.activeElement;
    const keepName = active?.matches?.('[data-repeat-name]') ? '[data-repeat-name]' : active?.matches?.('[data-repeat-unit]') ? '[data-repeat-unit]'
      : active?.matches?.('[data-repeat-goal]') ? `[data-repeat-goal="${active.dataset.repeatGoal}"]` : active?.matches?.('[data-hv-f]') ? `[data-hv-f="${active.dataset.hvF}"]` : '';
    let caret = 0; try { caret = keepName ? active.selectionStart : 0; } catch { caret = 0; }
    sheet.trash?.prunePick();
    box.innerHTML = sheetHtml();
    md.mount(box);
    scroller.scrollTop = top; sheet.panel.scrollTop = outer;
    if (keepName) { const el = box.querySelector(keepName); if (el) { el.focus({preventScroll: true}); try { el.setSelectionRange(caret, caret); } catch { /* number 칸 */ } } }
  }
  // detail = 카드 목록을 거치지 않고 그 습관의 달력부터 연다(뒤로가기 한 번 = 닫기, ‹ 습관 = 카드 목록).
  function openSheet({trigger = null, form = null, focus = '', detail = null, month = monthOf(isDay(S.day) ? S.day : today())} = {}) {
    if (sheet) { sheet.form = form; if (detail) { sheet.detail = detail; sheet.pick = null; } paintSheet(); return; }
    const html = '<div data-repeat-sheet-body></div>', label = '습관';
    if (!sheetWide()) {
      const s = openBottomSheet({id: 'repeatSheet', className: 'hrp-bsheet', label, html, trigger, host: sheetHost(), onClick: b => onSheetClick(b), onClose: () => { if (sheet) flushInputs(sheet.panel); const had = sheet?.hadDetail; sheet = null; draw(); if (had) sheetOrphan(); }});
      sheet = {panel: s.panel, close: () => s.close(), month, form, detail};
    } else {
      const panel = document.createElement('dialog');
      panel.id = 'repeatPanel'; panel.className = 'hrp-panel'; panel.setAttribute('aria-label', label); panel.setAttribute('role', 'dialog'); panel.innerHTML = html; // role: 창 안에서 여는 공용 줄 메뉴(휴지통 우클릭 C15)가 이 창 안에 붙게(row-menu.js)
      sheetHost().append(panel); panel.show();
      const outside = e => { if (!panel.contains(e.target) && !e.target.closest?.('#kptuNotice,.kptu-notice,[data-repeat-open]') && !(sheet?.detail && e.target.closest?.('[data-repeat-chip]')?.dataset.repeatChip === sheet.detail)) close(); };
      const close = () => { flushInputs(panel); document.removeEventListener('pointerdown', outside, true); clearAnchored(panel); panel.remove(); sheet = null; dropDetail({user: true}); if (trigger?.isConnected) trigger.focus({preventScroll: true}); };
      panel.addEventListener('keydown', e => { if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); e.stopPropagation(); close(); } });
      panel.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && panel.contains(b)) onSheetClick(b); });
      document.addEventListener('pointerdown', outside, true);
      sheet = {panel, close, month, form, detail};
      if (trigger) placeAnchored(panel, trigger, {maxWidth: 720, maxHeight: window.innerHeight}); // 확정 시안 PC 창 폭(카드 두 줄)
    }
    wireSheet(focus);
  }
  // LIFE-L1: 시트(openSheet)와 생활 › 습관 화면(openPage)이 같은 본문 renderer(sheetHtml·paintSheet·onSheetClick)를 쓰도록, 그리는 곳(panel)에 거는 일을 한 곳으로 모았다.
  function wireSheet(focus = '') {
    const box = sheet.panel.querySelector('[data-repeat-sheet-body]');
    sheet.panel.addEventListener('input', e => { onSheetInput(e); fieldInput(e); });
    sheet.panel.addEventListener('change', e => { if (fieldChange(e)) draw(); });
    sheet.panel.addEventListener('pointerdown', fieldDown);
    sheet.panel.addEventListener('focusout', fieldOut);
    sheet.panel.addEventListener('keydown', fieldKey);
    sheet.panel.addEventListener('compositionend', fieldInput);
    sheet.panel.addEventListener('beforeinput', fieldBeforeInput);
    sheet.panel.addEventListener('submit', e => { e.preventDefault(); void saveForm(); });
    bindLineHold(sheet.panel, {selector: CELL_SEL, onHold: (cell, x, y) => openCellMenu(cell, x, y)}); // HAB-보기 C①: 날짜 칸 꾹 누르기·우클릭·Shift+F10
    // 휴지통 접힘 상태는 화면 메모리만(기기 저장 없음). 펼칠 때 목록을 다시 읽는다.
    sheet.panel.addEventListener('toggle', e => { if (!sheet || !e.target.matches?.('[data-repeat-trash]')) return; if (sheet.trashOpen === e.target.open) return; sheet.trashOpen = e.target.open; paintTrash(); if (sheet.trashOpen) void reloadTrash(); }, true);
    void withOrder().then(o => o.mount(box)).catch(() => {});
    void attachTrash(sheet);
    if (!notes?.ready() && active().some(t => t.shape === 'sets')) void loadNotes();
    paintSheet();
    const target = !focus ? null : sheet.panel.querySelector(`[data-repeat-card-item="${CSS.escape(focus)}"]`);
    if (target) target.scrollIntoView({block: 'nearest'});
    (sheet.panel.querySelector('[data-repeat-name]') || (sheet.detail && sheet.panel.querySelector(`[data-hv-drink="${today()}"]`)) || target?.querySelector('button'))?.focus({preventScroll: true});
  }
  // 생활 › 습관: 시트 껍데기(바닥 판·PC 창·바깥 누르기·Esc) 없이 화면 안 자리(el)에 같은 본문을 그린다. 한 번만 부른다(자리가 다시 만들어지면 다시).
  function openPage(el, {focus = ''} = {}) {
    if (sheet?.panel === el) { paintSheet(); return; }
    if (sheet && sheet.page) sheet = null;
    el.innerHTML = '<div data-repeat-sheet-body></div>';
    sheet = {panel: el, close: () => {}, month: monthOf(isDay(S.day) ? S.day : today()), form: null, page: true};
    el.addEventListener('click', e => { const b = e.target.closest?.('button'); if (b && el.contains(b)) onSheetClick(b); }); // PC 창과 같은 누르기 처리(시트 껍데기 없는 자리)
    wireSheet(focus);
    registerScreenFind('habits', {label: '습관에서 찾기', active: () => window.KPTURouter?.current === 'habits' && !!sheet?.page && !sheet.detail, value: () => findText,
      marks: '#habitsView .hv-c-name, #habitsView .hrp-old-list span',
      apply: (raw, {again} = {}) => { const next = String(raw ?? ''); if (next === findText && !again) return; findText = next; paintSheet(); }});
  }
  function onSheetInput(e) {
    const d = sheet?.form?.draft; if (!d) return;
    if (e.target.matches('[data-hv-f]')) { d[e.target.dataset.hvF] = e.target.value; return; }
    if (e.target.matches('[data-repeat-name]')) d.name = e.target.value;
    if (e.target.matches('[data-repeat-unit]')) d.fields.number_unit = e.target.value;
    if (e.target.matches('[data-repeat-goal]')) d.fields.goal = {...(d.fields.goal || {}), [e.target.dataset.repeatGoal]: e.target.value};
  }
  function pickClick(b) {
    const p = sheet?.pick, t = p && S.tracks.find(x => x.id === p.id); if (!t) return false;
    if (b.matches('[data-repeat-pick-today]')) { void ex.flushAll(); void md.flushAll(); sheet.pick = {id: t.id, day: today()}; paintSheet(); return true; }
    if (b.matches('[data-repeat-pick-note]')) { void toNote(t.id, p.day); return true; }
    if (b.closest('[data-repeat-field]') && fieldClick(b)) return true;
    return false;
  }
  function onSheetClick(b) {
    if (!sheet) return;
    if (steps.onAct(b) || runs.onAct(b)) return;
    const d = sheet.form?.draft;
    if (b.closest('[data-repeat-pick-panel]')) { if (pickClick(b)) return; }
    if (b.matches('[data-repeat-day]')) {
      const t = S.tracks.find(x => x.id === b.dataset.repeatTrack); if (!t) return;
      if (!hasPanel(t)) { void toggle(t.id, b.dataset.repeatDay, {from: 'sheet'}); return; }
      // 기록 칸이 있는 것: 날짜 고르기. 같은 날짜를 다시 누르면 닫는다.
      void ex.flushAll(); void md.flushAll();
      const same = sheet.pick?.id === t.id && sheet.pick.day === b.dataset.repeatDay;
      sheet.pick = same ? null : {id: t.id, day: b.dataset.repeatDay};
      paintSheet(); return;
    }
    if (b.matches('[data-repeat-card]')) { openDetail(b.dataset.repeatCard); return; }
    if (b.matches('[data-repeat-detail-back]')) { closeDetail(); return; }
    if (b.matches('[data-hv-drink]')) { void cycleDrink(b.dataset.repeatTrack, b.dataset.hvDrink); return; }
    if (b.matches('[data-noted]')) { openDayNote(b); return; } // 내용이 있는 날 = 내용 열기(HV8)
    if (b.matches('[data-hv-paint]')) { void paintDay(b.dataset.repeatTrack, b.dataset.hvPaint); return; }
    if (b.matches('[data-hv-note]')) { openDayNote(b); return; }
    if (b.matches('[data-hv-notes-more]')) { sheet.noteMore = (sheet.noteMore || 0) + 1; paintSheet({inPlace: true}); return; }
    if (b.matches('[data-repeat-month]')) { sheet.month = shiftMonth(sheet.month, +b.dataset.repeatMonth); if (older?.fail) older = null; paintSheet(); return; }
    if (b.matches('[data-repeat-month-retry]')) { older = null; paintSheet(); return; }
    if (b.matches('[data-repeat-edit]')) { void openEdit(b.dataset.repeatEdit); return; }
    if (b.matches('[data-hv-ed-cancel]')) { const id = sheet.form?.id; sheet.form = null; paintSheet(); sheet.panel.querySelector(`[data-repeat-edit="${CSS.escape(id || '')}"]`)?.focus({preventScroll: true}); return; }
    if (b.matches('[data-hv-ed-save]')) { void saveEdit(); return; }
    if (b.matches('[data-hv-step]') && sheet.form?.draft) { const e = sheet.form.draft; e.per = Math.min(7, Math.max(1, (+e.per || 1) + +b.dataset.hvStep)); paintSheet(); sheet.panel.querySelector(`[data-hv-step="${b.dataset.hvStep}"]`)?.focus({preventScroll: true}); return; }
    if (b.matches('[data-hv-cad]') && sheet.form?.draft) { sheet.form.draft.cad = b.dataset.hvCad; paintSheet(); sheet.panel.querySelector(`[data-hv-cad="${b.dataset.hvCad}"]`)?.focus({preventScroll: true}); return; }
    if (b.matches('[data-repeat-page-new]')) { if (sheet.form?.mode !== 'new') { sheet.form = {mode: 'new'}; paintSheet(); } sheet.panel.querySelector('[data-repeat-name]')?.focus({preventScroll: true}); return; }
    if (b.matches('[data-repeat-form-cancel]')) { sheet.form = null; paintSheet(); if (sheet.page) sheet.panel.querySelector('[data-repeat-page-new]')?.focus({preventScroll: true}); return; }
    if (b.matches('[data-repeat-form-save]')) { void saveForm(); return; }
    if (b.matches('[data-repeat-archive]')) { void setArchived(b.dataset.repeatArchive, true); return; }
    if (b.matches('[data-repeat-trash-track]')) { void trashOne(b.dataset.repeatTrashTrack); return; }
    if (b.matches('[data-repeat-unarchive]')) { void setArchived(b.dataset.repeatUnarchive, false); return; }
    if (!d) return;
    if (b.matches('[data-repeat-preset]')) {
      const p = presetOf(b.dataset.repeatPreset); if (!p) return;
      const s = shapeOf(p.shape);
      if (!p.custom && (!d.name.trim() || d.name === d.autoName)) { d.name = p.title; d.autoName = p.title; } // 본보기가 채운 이름만 다음 본보기가 바꾼다(직접 쓴 이름은 그대로)
      d.preset = p.id; d.shape = s.id; d.cadence = s.cadence; d.perWeek = s.perWeek || 3; d.weekdays = []; d.fields = p.fields ? JSON.parse(JSON.stringify(p.fields)) : {};
    }
    else if (b.matches('[data-repeat-shape]')) { const s = shapeOf(b.dataset.repeatShape); d.shape = s.id; d.cadence = s.cadence; if (s.perWeek) d.perWeek = s.perWeek; if (s.id !== 'check') d.fields = {}; }
    else if (b.matches('[data-repeat-cadence]')) { if (!isLogOnlyShape(d.shape)) d.cadence = b.dataset.repeatCadence; }
    else if (b.matches('[data-repeat-per]')) d.perWeek = +b.dataset.repeatPer;
    else if (b.matches('[data-repeat-wd]')) { const n = +b.dataset.repeatWd; d.weekdays = d.weekdays.includes(n) ? d.weekdays.filter(x => x !== n) : [...d.weekdays, n]; }
    else if (b.matches('[data-repeat-fieldkey]')) { const k = b.dataset.repeatFieldkey; if (k in d.fields) { delete d.fields[k]; if (k === 'number_unit') delete d.fields.goal; } else d.fields[k] = k === 'number_unit' ? '' : true; }
    else return;
    paintSheet();
  }
  async function openEdit(id) {
    const at = sheet; let view; try { view = await loadEdit(); } catch { notify('설정을 열지 못했어요. 다시 눌러 주세요.', {error: true}); return; }
    const t = S.tracks.find(x => x.id === id); if (!t || !at || sheet !== at || sheet.detail !== id) return; // 기다리는 사이 닫거나 옮겼다
    sheet.form = {mode: 'edit', id, view, draft: view.editDraft(t)}; sheet.pick = null; paintSheet(); sheet.panel.querySelector('[data-hv-ed-cancel]')?.focus({preventScroll: true});
  }
  // 설정 화면 [저장]: 이름·주 n회·자주·하루 목표만 바꾼다(모양은 그대로, 표 고치기 한 번). 검사는 repeat-model trackDraft(서버 검사와 같은 범위).
  async function saveEdit() {
    const form = sheet?.form; if (form?.mode !== 'edit') return;
    const t = S.tracks.find(x => x.id === form.id); if (!t) return;
    const got = trackDraft(form.view.editValue(t, form.draft));
    if (got.error) { form.error = got.error; paintSheet(); return; }
    const save = sheet.panel.querySelector('[data-hv-ed-save]'); if (save) save.disabled = true;
    try {
      const row = await updateTrack(t.id, got.value, rt);
      S.tracks = S.tracks.map(x => (x.id === row.id ? row : x));
      if (sheet?.form === form) sheet.form = null;
      draw(); paintSheet();
      sheet?.panel.querySelector(`[data-repeat-edit="${CSS.escape(t.id)}"]`)?.focus({preventScroll: true});
    } catch {
      if (sheet?.form === form) { form.error = SAVE_FAIL + ' 다시 눌러 주세요.'; paintSheet(); }
    }
  }
  async function saveForm() {
    const form = sheet?.form; if (!form) return;
    const d = form.draft, err = sheet.panel.querySelector('[data-repeat-form-err]');
    const fields = Object.fromEntries(Object.entries(d.fields).map(([k, v]) => [k, k === 'number_unit' ? (v || true) : v]));
    const got = trackDraft({...d, fields});
    if (got.error) { if (err) err.textContent = got.error; return; }
    if (d.shape === 'steps' && active().some(isWalk)) { if (err) err.textContent = '걸음 수 습관은 하나만 만들 수 있어요.'; return; }
    const save = sheet.panel.querySelector('[data-repeat-form-save]'); if (save) save.disabled = true;
    let made = false;
    try {
      const was = form.mode === 'edit' ? S.tracks.find(t => t.id === form.id) : null;
      if (was && was.shape !== d.shape) {
        const done = await saveShape(was, d.shape, got.value, save);
        if (!done) { if (save?.isConnected) save.disabled = false; return; }
      } else if (was) {
        const row = await updateTrack(form.id, got.value, rt);
        S.tracks = S.tracks.map(t => (t.id === row.id ? row : t));
      } else {
        const sort = S.tracks.reduce((m, t) => Math.max(m, t.sort || 0), 0) + 1;
        const row = await createTrack({...got.value, shape: d.shape, sort}, rt);
        S.tracks = [...S.tracks, row];
        made = isWalk(row);
      }
      if (sheet) sheet.form = null;
      draw(); paintSheet();
      if (made) steps.created();
      if (sheet?.page && form.mode === 'new') [...sheet.panel.querySelectorAll('[data-repeat-card-item]')].at(-1)?.scrollIntoView({block: 'nearest'});
    } catch {
      if (save?.isConnected) save.disabled = false;
      if (err?.isConnected) err.textContent = SAVE_FAIL + ' 다시 눌러 주세요.';
    }
  }
  // 기록 방식 바꾸기의 저장·확인·되돌리기는 쓸 때 불러온다(repeat-shape-save.js).
  const saveShape = async (...args) => (await import('./repeat-shape-save.js')).saveShape({S, rt, sheet: () => sheet, render, draw, paintSheet, closeField}, ...args);
  // HABITAPPLY 음주: 달력 칸 한 번 = 조금 → 적당히 → 많이 → 안 마심. 단계는 그날 '했음' 줄의 num(1~3)에 둔다(새 서버 칸 없음).
  // 옛 잔·병·캔 기록 줄은 지우거나 바꾸지 않는다. 안 마심(했음 줄 지움)은 알림 [되돌리기]로 그 단계 그대로 되살린다. 화면 먼저 바꾸고 실패하면 되돌린다.
  async function cycleDrink(id, day) {
    const t = S.tracks.find(x => x.id === id); if (!t || day > today()) return;
    const was = checkOf(id, day), cur = was ? drinkLevelOf(was) : 0, next = nextDrinkLevel(cur);
    if (next) putCheck({track_id: id, day, num: next, minutes: was?.minutes ?? null, memo: was?.memo ?? null}); else dropCheck(id, day);
    const sent = sendField(pendKey(id, day), next ? {num: next} : {gone: true}, () => (next ? recordCheck(id, day, {num: next}, {had: !!was}, rt) : removeCheck(id, day, rt)));
    repaintFocus(`[data-hv-drink="${day}"][data-repeat-track="${CSS.escape(id)}"]`);
    const {ok, last, clean} = await sent;
    if (!last) return; // 이어 누른 것이 있으면 되돌리기·알림은 마지막 것이 맡는다
    if (!ok) {
      if (!clean) { S.status = 'idle'; render(S.day); } else if (was) putCheck(was); else dropCheck(id, day);
      repaintFocus(`[data-hv-drink="${day}"][data-repeat-track="${CSS.escape(id)}"]`);
      saveFail(`'${t.name}'`, () => void cycleDrink(id, day));
      return;
    }
    if (!next) notify(`${+day.slice(5, 7)}/${+day.slice(8)} '${t.name}'을(를) 안 마심으로 바꿨어요.`, {label: `'${t.name}' 안 마심`, undo: async () => {
      const row = await addCheck(id, day, {num: cur}, rt);
      putCheck({...was, ...row, track_id: id, day, num: cur}); draw(); paintSheet();
      return {silent: true};
    }});
  }
  // 달력 칸 한 번 = 칠하기 ↔ 지우기(했음 줄). 그날 기록 줄·내용이 있으면 그대로 두고 알림 [되돌리기].
  async function paintDay(id, day) {
    const t = S.tracks.find(x => x.id === id); if (!t || day > today()) return;
    noteDays.set(id, day);
    const was = checkOf(id, day), kept = !!was && (S.entries.some(e => e.track_id === id && e.day === day) || !!notes?.of(id)?.some(n => n.day === day)); // 내용(노트)도 그대로 남는다
    if (was) dropCheck(id, day); else putCheck({track_id: id, day, num: null, minutes: null, memo: null});
    const sent = sendField(pendKey(id, day), was ? {gone: true} : {}, () => (was ? removeCheck(id, day, rt) : addCheck(id, day, {}, rt)));
    repaintFocus(`[data-hv-paint="${day}"][data-repeat-track="${CSS.escape(id)}"]`);
    const {ok, last, clean} = await sent;
    if (!last) return;
    if (!ok) {
      if (!clean) { S.status = 'idle'; render(S.day); } else if (was) putCheck(was); else dropCheck(id, day);
      repaintFocus(`[data-hv-paint="${day}"][data-repeat-track="${CSS.escape(id)}"]`);
      saveFail(`'${t.name}'`, () => void paintDay(id, day));
      return;
    }
    if (kept) notify(`${+day.slice(5, 7)}/${+day.slice(8)} '${t.name}' 칠한 날을 뺐어요. 적어 둔 내용은 그대로예요.`, {deleted: true, label: `'${t.name}' 칠한 날 빼기`, undo: async () => {
      const row = await addCheck(id, day, {}, rt); putCheck({...was, ...row, track_id: id, day}); draw(); paintSheet();
      return {silent: true};
    }});
  }
  function repaintFocus(sel) { draw(); paintSheet(); sheet?.panel.querySelector(sel)?.focus({preventScroll: true}); }
  // 카드 순서 바꾸기(D6)·그만 챙기기·다시 챙기기 = repeat-order-drag.js. 시트를 열 때 불러온다.
  let order = null;
  const withOrder = () => import('./repeat-order-drag.js').then(m => (order ||= m.createOrder({S, rt, scope, active, finding, panel: () => sheet?.panel, redraw: () => { draw(); paintSheet(); }, closeForm: () => { if (sheet) sheet.form = null; }})));
  const setArchived = (id, on) => withOrder().then(o => o.setArchived(id, on)).catch(() => notify(SAVE_FAIL, {error: true}));
  // 시트 하나에 휴지통 칸 하나(상자 = 시트 몸통 — 다시 그려도 그대로라 공용 부품의 누르기·밀기·고르기가 붙어 있다).
  async function attachTrash(owner) {
    let mod;
    try { mod = await loadTrashBox(); } catch { return; }
    if (sheet !== owner) return;
    const box = owner.panel.querySelector('[data-repeat-sheet-body]'); if (!box) return;
    owner.trash = mod.createTrashBox({box, kind: REPEAT_TRASH_KIND, unit: '습관', listLabel: '휴지통에 있는 습관', restoredMsg: '습관을 되살렸어요.',
      emptyKey: REPEAT_TRASH, layer: 'repeat-trash-pick', rt, scope, onChange: () => { if (sheet === owner) paintTrash(); },
      onRestored: () => { S.status = 'idle'; render(S.day); }});
    await reloadTrash(owner);
  }
  async function reloadTrash(owner = sheet) {
    if (!owner?.trash) return;
    await owner.trash.load();
    if (sheet === owner) paintTrash();
  }
  // [삭제]: 묻지 않고 휴지통으로(되살릴 수 있으므로 — trash-standard 3-4), 알림 [되돌리기] = 공용 되살리기 길(app_trash_restore 'repeat_track').
  // 화면에서 먼저 빼고 서버는 뒤에서(RC7-01) — 실패하면 그 항목·했음·기록 줄을 제자리로 되돌리고 알린다.
  async function trashOne(id) {
    const t = S.tracks.find(x => x.id === id); if (!t) return;
    const was = {tracks: S.tracks, checks: S.checks.get(id), entries: S.entries};
    S.tracks = S.tracks.filter(x => x.id !== id);
    S.checks.delete(id);
    S.entries = S.entries.filter(e => e.track_id !== id);
    if (S.field === id) closeField();
    if (sheet) sheet.form = null;
    draw(); paintSheet();
    try {
      await trashTrack(id, rt);
    } catch {
      if (!S.tracks.some(x => x.id === id)) { S.tracks = was.tracks; if (was.checks) S.checks.set(id, was.checks); S.entries = was.entries; draw(); paintSheet(); }
      notify('습관을 삭제하지 못했어요.', {error: true});
      return;
    }
    void reloadTrash();
    notify(`'${t.name}'과(와) 기록을 휴지통으로 옮겼어요.`, {deleted: true, label: `'${t.name}' 삭제`, undo: async () => {
      const {restoreFromTrashKind} = await loadTrashRpc();
      const r = await restoreFromTrashKind(REPEAT_TRASH_KIND, id, rt);
      if (!r.ok) throw new Error(r.message);
      S.status = 'idle'; render(S.day);
      void reloadTrash();
      return {silent: true};
    }});
  }

  // 다른 화면(생활 › 습관)이 값을 고친 뒤 홈 줄이 옛 값을 그리지 않게: 그 화면이 떠날 때 이 알림을 보낸다.
  window.addEventListener('kptu:repeat-stale', () => { if (!sheet?.page) S.status = 'idle'; });
  return {render, refresh, day: () => S.day, reload: () => { S.status = 'idle'; render(S.day); }, closeSheet: () => sheet?.close(), openPage, openText, openDay, closePage: () => { if (sheet?.page) sheet = null; }};
}
