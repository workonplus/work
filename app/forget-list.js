// S52-20 HOME-잊지말기한목록(요청함 11/07 14:37, 시안 docs/design/mockups/forget-one-list.html, 사용자 14:44 '좋은데'): 정리함 화면 안의 한 목록.
// 텔레그램 요청·챙길 것·가족(잊지 말기 제안)·업데이트는 들어오는 곳만 다를 뿐 같은 결정이라, 칸을 나누지 않고 같은 줄·같은 버튼으로 한 목록(새 것이 위)에 둔다.
// - 줄 = 공용 부품 notice-box.mjs rowHtml 하나(새 모양 없음). 다른 점은 아래 작은 줄 맨 앞 흐린 출처 꼬리표뿐.
// - 출처와 상관없이 모든 줄이 같은 버튼. FORGET-줄단추정리(2026-11-29 사용자 결정 20:27, 모든 폭 같은 규칙 — 옛 UI-잊지말기줄단추의 폭별 접기를 대체):
//   줄에 늘 [이미 함][참고함][무시] ⋯(메뉴 항목이 하나뿐인 가족 줄은 ⋯ 대신 [보낼 곳] 단추, 2026-12-18 사용자 결정). MU2-2 FORGET-보낼곳(2026-12-08 사용자 결정): ⋯ = [보낼 곳…] …,
//   [보낼 곳…] 하위 창(공용 고르기 창) = [가족 노트에][업무 노트에][일정으로][할 일로][다른 노트에](notice-box.mjs NB_ROW_ACTS·forgetMenu 한 표).
//   줄 버튼·메뉴 항목·하위 창 항목은 같은 길 rowAct 하나.
// - FORGET-참고함(2026-11-29 사용자 결정 "참고함은 무시와 구분하기 위한 개념. 도움은 됐다는 소리. 무시는 도움도 안 됐다는 소리. 조직 사업 삭제 잘 안 씀"):
//   [참고함] = 옮기진 않지만 알려 준 게 도움이 됨. 줄이 빠지고 '참고했어요' + [되돌리기]. 저장은 출처마다 [무시]와 다른 값(후보: 결과 기록 noted,
//   소식: 상태 noted, 가족: 상태 noted, 업데이트: [이미 함]과 같은 보류). AI 찾기(서버)는 결과 기록 noted를 '이런 건 알려 주면 도움' 예시로 읽는다(가족 줄은 그 기록을 남기지 않음).
//   옛 [조직][사업](고르기 창 → 담당조직·사업 기록)은 잊지 말기 줄에서 없앴다(기록 길 자체는 다른 화면이 그대로 쓴다).
// - FORGET-처리전만(S71-58, 사용자 결정 2026-11-26 "들어온 걸 쳐내는 게 중요하지 기록 관리는 별로 안 중요함"): 보기·출처 거르기([처리 전 ▾])는 없다.
//   목록은 늘 처리 전 줄만(출처 구분 없이 한 목록, 새 것이 위). 처리하면 그 줄은 바로 빠지고, 아래 공용 되돌리기 알림 하나(offerUndoNotice)로만 되돌린다.
//   처리한 줄을 다시 모아 보는 화면·메뉴는 두지 않는다(처리 상태 값·출처 데이터는 서버에 그대로).
// - 서버·원본·버튼 동작은 그대로다. 챙길 것·텔레그램 줄은 기존 후보 길(todo-radar-data.js, 소유자 RLS 표), 가족 줄은 기존 잊지 말기 길
//   (family-notes-data.js, 서버 운영자 기능 family + 소유자 RLS — 화면 숨김은 보안이 아니다), 업데이트 줄은 정리함(basket.js)의 기존 길에 맡긴다
//   (basket.js가 줄 재료를 set으로 넘기고, 업데이트 줄의 버튼은 onUpdateAct로 돌려준다).
// - FORGET-소식합치기(11/08): 업무일지 '기억할 통화·텔레그램' 줄도 출처 '소식'(꼬리표 '소식 · 텔레그램'/'소식 · 통화')으로 이 목록에 둔다.
//   읽기·쓰기는 forget-news-data.js(서버 표 app_journal_memorable 그대로). 버튼은 다른 줄과 같다(×가 무시).
//   운영자 기능(통화·텔레그램)은 서버 판정 그대로다.
// - 가족 줄은 이 화면에 보이기만 한다. 업데이트·원장·주간보고·업무일지·AI 길에는 넘기지 않는다(docs/design/tg-personal.md 7절).
// - FORGET-업무노트(2026-11-28 사용자 결정 "아예 업무 노트로·가정 노트로 나눠 달라"): 줄의 [노트로] 자리는 [업무 노트에]·[가족 노트에](NB_NOTE_ACTS).
//   고르기 창 없이 그 노트(family-note-send.js addLineHere — 업무 노트, 가족 '잊지 말기' 노트) 맨 위에 '☐ 내용 (출처 날짜)' 한 줄을 더하고 그 줄을 처리한 것으로 뺀다.
//   되돌리기는 노트의 그 줄까지 뺀다. 가족 줄은 [가족 노트에]만(가족 줄은 업무 노트로 보내지 않음), [가족 노트에]는 가족 기능(서버 family)이 있을 때만.
//   노트를 골라 넣는 옛 길(노트 창)은 줄 ⋯ [보낼 곳…] → [다른 노트에]로 남는다.
// - FORGETWORK(2026-12-14 사용자 결정, 요청 4411 "보통 나는 업무를 요청받은 즉시 거의 해 … 이 기능 자체를 내가 쓸 일이 거의 없더라"):
//   업무 쪽 잊지 말기 제안(챙길 것·텔레그램 요청 후보 app_todo_candidates, 통화·텔레그램 소식 app_journal_memorable, 상대 약속 소식)은
//   이 목록에서 읽지도 그리지도 않는다. 새로 만드는 곳도 막았다(서버 collector-feed는 텔레그램 요청을 후보로 넣지 않고, 화면은 서버 소식 고르기
//   journal_memorable을 부르지 않음). 이미 쌓인 줄은 서버 표에 그대로 둔다(지우지 않음). 위 옛 출처 설명은 당시 기록이다.
//   남는 줄 = 처리 전 업데이트(내가 쓴 미분류 업데이트 — 제안이 아님) + 가족 제안(가족 기능). 가족 기능이 있으면 묶음은 줄이 있는 것만 그린다
//   (업무 묶음은 처리 전 업데이트가 있을 때만). '업무 · 기억할 것'·'가족 · 기억할 것' 칸(family-remind.js)은 그대로다.
// - FW111-4a FORGETWORK ④-a(요청 4411, 사용자 결정 2026-12-14, 설계 docs/design/forget-work-repurpose.md 4절): 목록 맨 위 '다가오는 것 n' 묶음 —
//   업무 달력의 내일 일정(하루 전 아침부터 '준비할 것') + 기한이 내일인 할 일('곧 기한'), 시각 순. 반복 회의·하루 종일 일정은 뺀다. AI 호출 없음.
//   줄 = 같은 공용 부품 rowHtml(acts로 버튼만 [준비됨][알림 끄기] / [했음][기한 바꾸기]). 읽기·상태는 forget-upcoming.js, 표시 상태는 서버 화면 기억 view_prefs.upcoming_done(FW112, 서버가 받지 않으면 상태 줄로 알림 — FGUPC).
//   재료(일정·할 일)를 다 읽은 뒤 한 번에 그린다(묶음이 늦게 끼어드는 깜박임 없음). 숫자는 홈 숫자와 같은 함수(inbox-count.js forgetOpenCount) 한 곳.
// - FORGETPROMISE(요청 4890번, 사용자 결정 2026-12-21 "약속 지남 저거 너무 부담스러워 / 잊지 말기 안으로"): 홈 맨 위 급한 것 줄의 '약속 지남 n'을 이 목록 안 한 묶음 '지난 약속 n'으로 옮겼다
//   (원장 기한 지난 약속, 한 줄씩 확인일·제목·상대, 5줄까지 + '그 밖 n건' — 빨간 강조 없이 다른 묶음과 같은 톤). 읽기·줄 계산은 forget-promise-model.mjs 한 곳.
//   요청 4905번(2026-12-21 사용자 결정): 줄마다 [지킴][됐어] — 서버 함수로 '옛 약속 대체됨 + 상태만 바꾼 새 약속'(설계 A3.1), 줄은 바로 빠지며 [되돌리기](promiseAct).
//   요청 4696번(2026-12-25 사용자 결정): 줄을 누르면 약속 이력 한 장(promise-history.js, 눌렀을 때 받음), 줄 메뉴 [열기][2주 뒤에 다시]. 운영자 작업공간(full_app)만 — 막는 것은 서버다.
//   잊지 말기 숫자(forgetOpenCount)에는 세지 않는다(요청 4905번 [지킴]·[됐어]가 생겼어도 그대로 — 세면 홈 숫자가 부담으로 되돌아온다).
//   읽기가 끝나기 전에는 목록을 그리지 않는다(묶음이 끼어드는 깜박임 방지), 못 읽으면 그 묶음만 빠진다.
// 이 파일이 이 목록 자리의 유일한 renderer다. 기기 저장 없음.
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {bindRowMenuInput, openRowMenu, rowMenuFollower} from './row-menu.js';
import {rowDotsShown} from './input-kind.mjs'; // PCM2: 넓은 화면이면 줄 ⋯ 없이 줄 우클릭·꾹 누르기
import {setHomeAsks} from './home-asks.js';
import {forgetOpenCount} from './inbox-count.js';
import {seenValue, markForgetSeen} from './forget-seen.js'; // 잊지 말기 숫자 '새 것만': 본 기록(서버 화면 기억)
import {esc, rowHtml, groupHtml, forgetMenu, soloItem, menuHtml, sendHtml, openFromMeta, NB_NOTE_ACTS, NB_SEND_ACT} from './notice-box.mjs';
import {createChoiceSheet} from './choice-sheet.js';
import {waitHtml, emptyHtml, failHtml} from './wait-state.js';
import {viewPrefs, FORGET_GROUPS} from './view-prefs.js';
import {offerUndoNotice} from './basket-record-delete.js';
import {askConfirm} from './small-notice.js';
import {compileFind} from './find-match-model.mjs'; // S70-67 SEARCH-비슷한것찾기: 공용 판정(화면에서는 screen-find.js findFor, 순수 시험에서는 같은 규칙 그대로)
import {radarScope} from './todo-radar-data.js';
import {FIRM_LABEL, draftOf, metaLine, noteLine} from './family-notes-model.mjs';
import {decide as decideFamily, decideMany, hasFamily, readNotes} from './family-notes-data.js';
import {createUpcoming} from './forget-upcoming.js';
import {upcomingLine} from './forget-upcoming-model.mjs';
import {readWaiting, readWaitingRooms, setWaiting} from './forget-waiting.js';
import {waitingGroups, waitingLine, waitingSource, isLate} from './forget-waiting-model.mjs';
import {hasFeature, fullApp} from './my-features.js';
import {readPromises, promiseGroup, seoulDay, PROMISE_ACTS, promiseCloseTo, closePromise, undoClosePromise, withoutPromise, withPromise, PROMISE_DONE_TEXT, PROMISE_FAIL_TEXT, PROMISE_MENU, PROMISES_CHANGED} from './forget-promise-model.mjs';

// [다시 알림] 고르기 창(ask-pick.js)은 첫 화면에 쓰지 않아 기다리는 줄이 보일 때 미리 받아 둔다(누르면 바로 뜸). 누를 때는 미리 받기가 실패한 것이어도 한 번 새로 받아 본다.
let askPickMod = null;
const loadAskPick = () => askPickMod ||= import('./ask-pick.js').catch(error => { askPickMod = null; throw error; });

const HINT_PART_WAIT_MS = 10000;
export const UPC_REFUSED = '표시를 저장하지 못했어요. 다시 열면 이 줄이 또 보여요';
// 줄 앞 흐린 출처 꼬리표(거르기가 아니라 어디서 왔는지 보이기만). FORGETWORK: 업무 제안 출처(텔레그램·소식·AI 제안·상대 약속)는 목록에 없다.
export const SOURCE_TAG = Object.freeze({family: '가족', update: ''});

// FORGET-업무노트: 줄의 노트 갈래 버튼(row 종류 첫 글자 u·f, familyOn = 가족 기능). 가족 줄은 가족 노트만.
export const noteActsFor = (kind, familyOn) => kind === 'f' ? [NB_NOTE_ACTS.family] : familyOn ? [NB_NOTE_ACTS.family, NB_NOTE_ACTS.work] : [NB_NOTE_ACTS.work];
// 여러 출처의 줄을 새 것이 위로 하나로(같은 때는 들어온 순서 그대로).
export const newestFirst = items => items.map((x, i) => [x, i]).sort((a, b) => String(b[0].at || '').localeCompare(String(a[0].at || '')) || a[1] - b[1]).map(([x]) => x);

// MU2-2 FORGET-보낼곳: 잊지 말기 줄 ⋯ [보낼 곳…] 하위 창 하나 — 처리 전 줄(이 파일)과 업데이트 줄(basket.js 줄 메뉴)이 같이 쓴다.
// 창은 공용 고르기 창(choice-sheet.js: 폰은 누른 ⋯ 아래 작은 창·자리가 없으면 아래에서 올라오는 판, PC는 ⋯ 옆 작은 창, Esc·뒤로가기·바깥 누름으로 닫힘) 그대로.
// send: forgetMenu().send, hint: AI가 고른 동작(창 안에서도 굵게), onPick(act)는 창이 닫힌 뒤(뒤로가기 기록 정리·초점 복귀 뒤) 불린다 — 줄 메뉴 항목과 같은 길.
let sendSheet = null, sendNow = null;
export function openForgetSend(trigger, {send = [], hint = '', onPick = () => {}} = {}) {
  sendSheet ||= createChoiceSheet({id: 'forgetSendSheet', titleId: 'forgetSendSheetTitle', historyKey: 'kptuForgetSend', canOpen: () => !!sendNow, choices: async () => {},
    render: () => ({title: '보낼 곳', html: sendHtml(sendNow?.send || [], sendNow?.hint || '')}),
    onSelect: (kind, act) => { const pick = sendNow?.onPick; if ((sendNow?.send || []).some(it => it.act === act)) queueMicrotask(() => sendSheet.close().then(() => pick?.(act))); }});
  sendNow = {send, hint, onPick};
  return sendSheet.open('send', trigger);
}

// host: 줄을 그릴 <ul>(바깥 칸은 notice-box 'list' 톤). statusEl: 목록 아래 상태 줄.
// updates(): {loading, items:[{id, at, body, meta, below, tail, attrs, open}]} — basket.js가 처리 전(미분류) 업데이트 줄 재료를 준다.
// onUpdateAct(id, act, button): 업데이트 줄 버튼(task·event·note·note-work·note-family·done·noted·dismissed).
// cards(find): 위쪽 '기억할 것' 칸들도 같은 판정으로 거르게 하고 맞은 줄 수를 돌려받는다(find = null이면 거르기 끝). 그 줄이 있으면 목록이 비어도 '없음'이라 하지 않는다.
// updateStamps(): 처리 전 업데이트 줄의 만든 때 목록(읽는 중이면 null). shown(): 이 목록이 지금 화면에 보이는가(잊지 말기 화면이 열려 있음).
export function mountForgetList(host, {rt = window.KPTURuntime, win = window, statusEl = null, updates = () => ({loading: false, items: []}), onUpdateAct = () => {}, updateStamps = () => null, shown = () => false, cards = () => 0} = {}) {
  if (!host) return null;
  let notes = [], fOn = false, fWs = '', status = '', scope = radarScope(rt);
  let cardHits = 0;
  let query = ''; // S70-57 UI-메뉴별검색: '잊지 말기에서 찾기' 글자(맨 위 칸, basket.js가 setQuery로 넘김). 메모리만, 거르기는 아래 items() 한 곳.
  const busy = new Set();
  // FGUPC: [준비됨]·[알림 끄기] 표시를 서버가 받지 않으면 상태 줄로 알린다(이 기기·이번 접속에서만 빠져 있고, 새로 고치면 다시 보인다).
  const upcoming = createUpcoming({rt, win, onChange: () => paint(), onRefused: () => say(UPC_REFUSED)});
  // FORGETWORK ①-c(요청 4411): '기다리는 것' — 상대가 나에게 한 약속(app_waiting_items). 읽기가 끝나기 전에는 목록을 그리지 않는다(묶음이 끼어드는 깜박임 방지).
  let waiting = [], wLoaded = false, wWs = '', wFailed = false, fFailed = false;
  // FORGETWORK ③-b(요청 4411): '교섭 건에 넣을까요?' — 수집한 대화에서 찾은 교섭 날짜 후보(app_bargaining_hints). 읽기가 끝나기 전에는 목록을 그리지 않는다.
  // 교섭 쪽 파일(forget-bargain.js와 그 속)은 기능 bargaining을 켠 작업공간에서만 불러온다 — 잊지 말기 첫 사슬에 넣지 않는다(tests/basket-first-load.test.mjs).
  let hints = [], hLoaded = false, hWs = '', hTurn = 0, hintPart = null, hintLoading = null;
  // FORGETPROMISE(요청 4890번): 원장 기한 지난 약속(줄 버튼 [지킴]·[됐어], 요청 4905번). 읽기가 끝나기 전에는 목록을 그리지 않는다.
  let promises = {status: 'failed'}, pLoaded = false, pWs = '';
  let fKnown = false; // 가족 기능 판정이 끝났나 — 끝나기 전에는 목록을 그리지 않는다(한 목록이었다가 두 묶음으로 바뀌는 깜박임 방지)
  const shutMem = new Map(); // 묶음 접힘: 서버 view_prefs.forget_shut이 기준, 서버가 거절하면 이번 접속만 이 메모리(기기 저장 없음)
  // 폰 알림으로 열었을 때 보일 묶음 하나(reveal). 목록이 다 읽혀 최종 모양이 된 뒤 한 번만 옮기고, 그 전에 사용자가 화면을 만지면 그만둔다.
  let revealing = null;
  const stopReveal = () => { revealing = null; for (const type of ['pointerdown', 'wheel', 'keydown']) win.removeEventListener(type, stopReveal, true); };
  function settleReveal() {
    if (!revealing || !shown()) return;
    const {kind, done} = revealing, group = host.querySelector(`[data-nbx-kind="${kind}"]`);
    stopReveal();
    group?.scrollIntoView({block: 'start'});
    done(!!group);
  }
  const groupShut = name => shutMem.has(name) ? shutMem.get(name) : !!viewPrefs.getForgetShut?.(name);
  const ws = () => rt.context?.read?.()?.workspace?.id || '';
  const say = text => { status = text; paint(); };

  // 줄 ⋯(가족 줄마다 하나 — 우클릭·꾹 누르기도 같은 메뉴). MU2-2 FORGET-보낼곳: [보낼 곳…](notice-box.mjs forgetMenu 한 표, [할 일로]는 창 안).
  // 줄 버튼 [이미 함][참고함][무시]는 메뉴에 두지 않는다. [보낼 곳…] = 하위 창(openForgetSend) — 그 줄의 노트 갈래(noteActsFor, 가족 노트 먼저)·[일정으로]·[할 일로]·[다른 노트에].
  // 업데이트 줄의 ⋯는 basket.js의 업데이트 메뉴다.
  const rowKind = key => String(key || '').slice(0, 1);
  const rowMenu = key => forgetMenu({notes: noteActsFor(rowKind(key), fOn)});
  const rowHint = key => { const k = CSS.escape(key); return host.querySelector(`[data-nbx-row="${k}"][data-nbx-menu-hint],[data-nbx-row="${k}"] [data-nbx-menu-hint]`)?.dataset.nbxMenuHint || ''; };
  const more = createAnchoredMenu({id: 'forgetRowMenu', className: 'radar-row-menu', label: '잊지 말기 줄 메뉴', historyKey: 'kptuForgetRowMenu',
    key: trigger => trigger.dataset.forgetMore, canOpen: trigger => !trigger.disabled, row: trigger => trigger.closest('[data-nbx-row]'),
    render: key => menuHtml(rowMenu(key), {hint: rowHint(key)}),
    onAction: (button, active) => {
      const key = active.trigger.dataset.forgetMore, act = button.dataset.nbxMenuAct;
      if (act === NB_SEND_ACT) { openSend(key, active.trigger); return; }
      rowAct(key, act, active.trigger);
    }});
  const openSend = (key, trigger) => void openForgetSend(trigger, {send: rowMenu(key).send, hint: rowHint(key), onPick: a => rowAct(key, a, trigger.isConnected ? trigger : host.querySelector(`button[data-forget-more="${CSS.escape(key)}"]`) || trigger)});
  // FORGET-보낼곳바깥단추(2026-12-18 사용자 결정): 항목이 [보낼 곳…] 하나뿐인 줄은 ⋯ 없이 [보낼 곳] 단추를 줄에 바로 둔다(rowHtml solo). 단추·우클릭·꾹 누르기 모두 보낼 곳 창을 연다.
  // 항목이 둘 이상인 줄은 ⋯ 메뉴 그대로(업데이트 줄 ⋯는 basket.js).
  const openRow = (trigger, at) => { const key = trigger.dataset.forgetMore; if (soloItem(rowMenu(key))) { if (!trigger.disabled) openSend(key, trigger); } else more.open(trigger, {at}); };

  function items() {
    const out = [];
    // PCM2: 넓은 화면이면 줄 ⋯ 없음(그 줄 우클릭·꾹 누르기 = 같은 메뉴, 아래 bindRowMenuInput). 그릴 때 한 번 묻는다(공용 판정 한 곳).
    const dots = rowDotsShown({touchPath: true}); // PCM4: 꾹 누르기 = 메뉴(bindRowMenuInput)
    // 찾기: 줄 글(아래 작은 줄 포함)이 맞는 줄만 — 공용 판정(띄어쓰기 무시·오타·초성·앞부분, 비슷한 말, S70-67).
    const q = query.trim().toLowerCase(), find = q ? (win.KPTUScreenFind?.findFor?.('forget', query) || compileFind(query)) : null, hit = (...parts) => !find || !!(find.hit || find.best)(...parts.filter(Boolean));
    cardHits = cards(find && {hit}) || 0;
    const famOut = [];
    if (fOn) {
      for (const n of notes) { if (hit(n.body, metaLine(n))) famOut.push({at: n.at || n.day, html: rowHtml({id: `f:${n.id}`, body: n.body, meta: metaLine(n), src: SOURCE_TAG.family, busy: busy.has(`f:${n.id}`), notes: noteActsFor('f', fOn),
        prefix: FIRM_LABEL[n.firmness] ? `<span class="nbx-tag">${esc(FIRM_LABEL[n.firmness])}</span> ` : '', more: `data-forget-more="f:${esc(n.id)}"`, dots, solo: soloItem(rowMenu(`f:${n.id}`)), attrs: 'data-forget-src="family"'})}); }
    }
    for (const u of updates().items || []) if (hit(u.text ?? u.body, u.meta)) out.push({at: u.at, html: rowHtml({id: `u:${u.id}`, body: u.body, meta: u.meta, src: SOURCE_TAG.update, busy: !!u.busy,
      notes: noteActsFor('u', fOn), open: u.open, tail: u.tail || '', below: u.below || '', attrs: `data-forget-src="update" ${u.attrs || ''}`})});
    const sorted = newestFirst(out);
    // V89-HM2 FORGET-두묶음(2026-12-08 사용자 결정 시안 C, docs/design/approved/home-forget-two-groups.html): 가족 기능이 켜진 작업공간(서버 판정 hasFamily)에서만
    // 목록을 업무·가족 묶음(접는 머리 줄)으로 가른다. 묶음 안은 새 것이 위. 가족 기능이 없으면 머리 줄 없이 한 목록. 홈 입구 줄은 합계만(home-asks.js, 그대로).
    const upc = upcoming.items().filter(it => hit(it.title)).map(it => rowHtml({id: `p:${it.kind[0]}:${it.id}`, ...upcomingLine(it), busy: upcoming.isBusy(it), dots: false, src: '',
      acts: it.kind === 'task' ? [['upc-task-done', '했음'], ['upc-task-due', '기한 바꾸기']] : [['upc-ready', '준비됨'], ['upc-off', '알림 끄기']], attrs: `data-forget-src="upcoming" data-upc-day="${esc(it.day)}"`}));
    const upcGroup = upc.length ? {html: groupHtml({key: 'upcoming', kind: 'upcoming', label: '다가오는 것', count: upc.length, rows: upc, open: !shutMem.get('upcoming')})} : null;
    // FORGETWORK ①-c: 기다리는 것 — 지난 것은 [받음][됐어][다시 알림], 아직인 것은 흐리게(버튼 [받음][됐어]만). 머리 숫자 = 지난 것만(홈과 같은 셈).
    const wg = waitingGroups(waiting.filter(w => hit(w.who, w.what)));
    // 누르면: 새 텔레그램 줄 = 텔레그램의 그 메시지(그런 주소가 없는 방이면 누르지 않는 줄), 옛 줄 = 지난 요약의 그 소식.
    const waitOpen = w => { const at = waitingSource(w.ref); return at?.url ? {href: at.url, attrs: 'data-wait-link title="텔레그램에서 열기"'} : at?.feedRef ? {attrs: `data-wait-open="${esc(w.id)}"`} : null; };
    const wRow = (w, late) => rowHtml({id: `w:${w.id}`, ...waitingLine(w), busy: busy.has(`w:${w.id}`), dots: false, src: '', open: waitOpen(w),
      acts: late ? [['wait-received', '받음'], ['wait-dropped', '됐어'], ['wait-remind', '다시 알림']] : [['wait-received', '받음'], ['wait-dropped', '됐어']],
      attrs: `data-forget-src="waiting"${late ? '' : ' data-wait-pending'}`});
    const wRows = [...wg.late.map(w => wRow(w, true)), ...wg.wait.map(w => wRow(w, false))];
    const waitGroup = wRows.length ? {html: groupHtml({key: 'waiting', kind: 'waiting', label: '기다리는 것', count: wg.late.length, rows: wRows, open: !shutMem.get('waiting')})} : null;
    // FORGETPROMISE: 지난 약속 — 기다리는 것 바로 아래. 5줄까지 + '그 밖 n건'.
    // 요청 4905번: 줄마다 [지킴][됐어](같은 목록 '기다리는 것'·'다가오는 것' 묶음처럼 줄 버튼, ⋯·메뉴 없음). '그 밖 n건' 줄은 버튼 없음.
    const today = seoulDay(), pg = promiseGroup(promises, today), hist = fullApp(rt);
    const pRows = pg ? [...pg.rows.filter(r => hit(r.title, r.meta)).map(r => rowHtml({id: `g:${r.id}`, body: r.title, meta: r.meta, src: '', dots: false, acts: PROMISE_ACTS.map(a => [...a]), open: hist ? {attrs: 'data-forget-promise aria-haspopup="dialog"', mark: false} : null, attrs: `data-forget-src="past"${hist ? ' data-promise-row' : ''}`})),
      ...(pg.more && !q ? [rowHtml({id: 'g:more', body: pg.more, src: '', dots: false, acts: [], attrs: 'data-forget-src="past" data-promise-more'})] : [])] : [];
    const promGroup = pRows.length ? {html: groupHtml({key: 'promise', kind: 'promise', label: '지난 약속', count: pg.countText, rows: pRows, open: !shutMem.get('promise')})} : null;
    // FORGETWORK ③-b: 교섭 건에 넣을까요? — 지난 약속 아래. 줄마다 [넣기][아님](⋯ 없음). 넣기는 서버가 그 교섭 건의 빈 칸에만 한다.
    const hRows = hintPart ? hints.filter(h => hit(h.org, h.title, h.basis)).map(h => rowHtml({id: `b:${h.id}`, ...hintPart.hintLine(h), busy: busy.has(`b:${h.id}`), src: '', dots: false, acts: hintPart.HINT_ACTS.map(a => [...a]), attrs: 'data-forget-src="bargain"'})) : [];
    const hintGroup = hRows.length ? {html: groupHtml({key: 'bargain', kind: 'bargain', label: hintPart.HINT_TEXT.group, count: hRows.length, rows: hRows, open: !shutMem.get('bargain')})} : null;
    if (!fOn && !upcGroup && !waitGroup && !promGroup && !hintGroup) return sorted;
    if (!fOn) return [upcGroup, waitGroup, promGroup, hintGroup, sorted.length && {html: groupHtml({key: 'work', kind: 'work', label: '업무 · 잊지 말기 제안', count: sorted.length, rows: sorted.map(x => x.html), open: !groupShut('work')})}].filter(Boolean);
    // V90-HM5 FORGET-색으로묶기(2026-12-08 사용자 결정 이슈 3776, 시안 docs/design/approved/home-forget-color-groups.html): 머리 줄 글자는 기억할 것 상자 머리와 같은 꼴
    // '업무 · 잊지 말기 제안 n'·'가족 · 잊지 말기 제안 n'(앞 표시 ■·● 없음). 업무·가족은 바탕색으로 가른다. 위·아래 기억할 것 상자와의 순서·색은 CSS 한 곳(ui-standard.css)이 정한다.
    // FORGETWORK: 업무 제안이 없어져 묶음은 줄이 있는 것만 그린다(업무 묶음 = 처리 전 업데이트가 있을 때만).
    const fam = newestFirst(famOut), shown = (kind, label, rowsIn, tool = '') => ({html: groupHtml({tool, key: kind, kind, label: `${label} · 잊지 말기 제안`, count: rowsIn.length, rows: rowsIn.map(x => x.html), open: !groupShut(kind)})});
    return [upcGroup, waitGroup, promGroup, hintGroup, sorted.length && shown('work', '업무', sorted), fam.length && shown('family', '가족', fam, q ? '' : `<button type="button" class="row-act forget-clear" data-forget-clear${clearing ? ' disabled' : ''}>모두 삭제</button>`)].filter(Boolean);
  }
  // FILES-다시그리기메뉴자리: 메뉴가 열린 채 다시 그려도(재조회·다른 화면 알림) 열린 ⋯ 메뉴는 같은 줄의 새 칸에 붙는다(공용 keepMenus).
  function paint() { return keepMenus([more, rowMenuFollower], {attrs:['data-forget-more', 'data-nbx-row']}, paintNow); }
  function paintNow() {
    const list = items(), u = updates();
    const focus = host.contains(document.activeElement) ? {row: document.activeElement.closest('[data-nbx-row]')?.dataset.nbxRow, act: document.activeElement.dataset.nbxAct || ''} : null;
    // 화면을 열 때 한 번에 최종 모양: 업데이트 줄 읽기가 끝나기 전에는 묶음을 그리지 않는다(가족 묶음만 먼저 그렸다가 업무 묶음이 끼어드는 깜박임 방지).
    const lost = failLine();
    if (list.length && fKnown && upcoming.loaded && wLoaded && pLoaded && hLoaded && !u.loading) host.innerHTML = lost + list.map(x => x.html).join('');
    // 업데이트를 읽는 동안의 기다림은 정리함의 상태 줄(basket.js)이 보인다. 여기서는 가족 기능 판정만 기다릴 때 그린다(기다림 표시 하나).
    else if (u.loading && fKnown && upcoming.loaded && wLoaded && pLoaded && hLoaded) host.innerHTML = '';
    else if (!fKnown || !upcoming.loaded || !wLoaded || !pLoaded || !hLoaded) host.innerHTML = `<li>${waitHtml({rows: 2})}</li>`;
    else if (cardHits) host.innerHTML = lost;
    else host.innerHTML = lost || `<li>${emptyHtml('없음', {attrs: 'data-forget-empty'})}</li>`; // 못 읽은 것이 있으면 '없음'이라고 하지 않는다
    if (statusEl) statusEl.textContent = status;
    if (focus?.row) host.querySelector(`[data-nbx-row="${CSS.escape(focus.row)}"] ${focus.act ? `[data-nbx-act="${CSS.escape(focus.act)}"]` : 'button'}`)?.focus({preventScroll: true});
    // UI-앱안알림 3단계(A4) → S52-20: 메뉴 '홈' 표시는 홈 '잊지 말기' 한 줄과 같은 숫자(새 읽기 없음).
    // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 숫자는 안 본 줄만. 목록이 다 그려진 채 화면에 보이면(찾기로 거르지 않은 때) 지금 줄을 모두 본 것으로
    //   서버 화면 기억에 남기고(forget-seen.js, 안 본 줄이 있을 때만 씀) 숫자는 0이 된다. 줄은 목록에 그대로 남는다.
    let n = api.openCount();
    if (n > 0 && !u.loading && fKnown && upcoming.loaded && wLoaded && pLoaded && hLoaded && !query.trim() && shown()) { markForgetSeen(rt, countRows()); n = api.openCount(); }
    if (n !== null) setHomeAsks(n);
    if (settled()) settleReveal();
  }

  async function loadFamily() {
    const workspace = ws();
    if (!workspace) { fOn = false; notes = []; fKnown = true; paint(); return; }
    if (fWs !== workspace) { fWs = workspace; fKnown = false; fOn = await hasFamily(rt).catch(() => false); }
    if (!fOn) { notes = []; fKnown = true; paint(); return; }
    try { const got = await readNotes(rt, workspace); if (workspace === ws()) { notes = got; fFailed = false; fKnown = true; paint(); } }
    catch { notes = []; fFailed = true; fKnown = true; paint(); } // 못 읽으면 가족 줄은 빠지고 맨 위 한 줄로 알린다(failLine)
  }
  async function loadWaiting() {
    const workspace = ws();
    if (wWs !== workspace) { wWs = workspace; wLoaded = false; }
    const state = {failed: false}, rows = workspace ? await readWaiting(rt, state) : [], rooms = await readWaitingRooms(rows, rt);
    const got = rows.map(w => ({...w, room: rooms.get(waitingSource(w.ref)?.room) || ''}));
    if (workspace !== ws()) return;
    waiting = got; wFailed = state.failed; wLoaded = true; paint();
    if (got.length) void loadAskPick().catch(() => {}); // 못 받았으면 누를 때 다시 받는다
  }
  async function loadHints() {
    const workspace = ws();
    if (hWs !== workspace) { hWs = workspace; hLoaded = false; }
    const turn = ++hTurn;
    let got = [];
    // 기능이 없으면 파일도 받지 않고 읽지도 않는다(화면 숨김은 보안이 아님 — 서버가 어차피 막음). 파일을 못 받아도 목록은 그린다(이 묶음만 빠짐).
    try {
      if (workspace && await hasFeature(rt, 'bargaining')) {
        // 파일 받기가 끝나지 않으면 10초 뒤 이 묶음 없이 그린다(잊지 말기 전체가 기다림에 묶이지 않게). 늦게 오면 다음 읽기 때 붙는다.
        hintPart ||= await Promise.race([hintLoading ||= import('./forget-bargain.js'), new Promise((_, no) => win.setTimeout(() => no(new Error('slow')), HINT_PART_WAIT_MS))]);
        got = await hintPart.readHints(rt);
      }
    } catch (e) { if (e?.message !== 'slow') hintLoading = null; got = []; }
    // 겹친 읽기는 마지막 것만 쓴다(늦게 온 옛 답이 방금 처리한 줄을 되살리지 않게).
    if (workspace !== ws() || turn !== hTurn) return;
    hints = got; hLoaded = true; paint();
  }
  async function loadPromises() {
    const workspace = ws(), day = seoulDay();
    if (pWs !== workspace) { pWs = workspace; pLoaded = false; promises = {status: 'failed'}; }
    const got = workspace ? await readPromises({rt, workspaceId: workspace, today: day}) : {status: 'failed'};
    if (workspace !== ws()) return;
    promises = got; pLoaded = true; paint();
  }
  // 숫자 재료: 이 목록이 그리는 처리 전 줄(지난 약속은 세지 않음). 모르는 것은 null.
  const countRows = () => ({family: fOn ? notes : null, updates: updateStamps(), upcoming: upcoming.loaded ? upcoming.items() : null, waiting: wLoaded ? waiting.filter(w => isLate(w)) : null});
  let refreshing = Promise.resolve();
  const refresh = ({fresh = false} = {}) => refreshing = Promise.all([loadFamily(), upcoming.refresh({fresh}), loadWaiting(), loadPromises(), loadHints()]);
  // 기능 점검 12/28: 읽기에 실패한 것을 '없음'으로 말하지 않는다 — 맨 위 한 줄 '불러오지 못했습니다 · 약속, 일정 [다시]'. 읽은 묶음은 그대로 그린다.
  const lostNames = () => [promises?.lost && '약속', upcoming.failed.events && '일정', upcoming.failed.tasks && '할 일', wFailed && '기다리는 것', fFailed && '가족 줄'].filter(Boolean);
  const failLine = () => { const names = lostNames(); return names.length ? `<li data-forget-fail>${failHtml({retry: 'data-forget-retry', reason: names.join(', ')})}</li>` : ''; };

  // ── FORGET-업무노트 [가족 노트에]: 고르기 창 없이 그 노트 맨 위 한 줄 → 그 줄을 처리한 것으로(되돌리기는 노트의 그 줄까지 뺀다) ──
  // 넣은 줄은 {kind: 'line', noteId, line}. (업데이트 줄의 [업무 노트에]·[가족 노트에]는 basket.js updateAct가 한다.)
  const lineDone = kind => `${kind === 'work' ? '업무' : '가족'} 노트에 넣었어요`;
  async function lineKeep(key, kind, line, anchor, finish) {
    if (busy.has(key) || !line) return;
    busy.add(key); // 폴더 고르기 창이 누른 버튼 옆에 뜨도록 다시 그리지 않는다(두 번 누름만 막음)
    let sent = null;
    try { const {addLineHere} = await import('./family-note-send.js'); sent = await addLineHere(rt, {kind, line, anchor}); }
    catch { busy.delete(key); say('노트에 넣지 못했어요. 다시 눌러 주세요'); return; }
    busy.delete(key);
    if (!sent) { paint(); return; }
    await finish({kind: 'line', noteId: sent.noteId, line: sent.line}, lineDone(kind));
  }
  // FORGET-참고함: 모든 출처가 같은 알림 글.
  const NOTED_DONE = '참고했어요.';
  const KEPT = Object.freeze({task: '만든 할 일은 그대로예요.', event: '만든 일정은 그대로예요.', note: '저장한 노트는 그대로예요.'});

  // 묶음 접힘(V89-HM2): 업무·가족 묶음의 접힘은 서버(view_prefs.forget_shut)에 기억한다. 그릴 때 생기는 toggle은 값이 같아 저장하지 않는다.
  host.addEventListener('toggle', e => {
    const b = e.target?.closest?.('[data-nbx-group]'), kind = b?.dataset.nbxKind;
    if (kind === 'upcoming' || kind === 'waiting' || kind === 'promise' || kind === 'bargain') { shutMem.set(kind, !e.target.open); return; } // 다가오는 것·기다리는 것·지난 약속: 이번 접속만 접힘(서버 접힘 칸은 업무·가족 둘뿐)
    if (kind && FORGET_GROUPS.includes(kind) && groupShut(kind) === !!e.target.open) { shutMem.set(kind, !e.target.open); void viewPrefs.setForgetShut?.(kind, !e.target.open); }
  }, true);

  // ── 가족 줄(기존 잊지 말기 길 그대로: 상태 new → kept·tasked·scheduled·dismissed·noted) ──
  async function familyChange(n, next, text) {
    const key = `f:${n.id}`;
    busy.add(key); status = ''; paint();
    try { await decideFamily(rt, ws(), n.id, next); }
    catch { busy.delete(key); say('저장하지 못했어요. 다시 눌러 주세요'); return false; }
    busy.delete(key); notes = notes.filter(x => x.id !== n.id); say(text);
    return true;
  }
  function familyUndo(n, text, done = null, kept = '', deleted = false) {
    offerUndoNotice({deleted, text, onUndo: async () => {
      try { await decideFamily(rt, ws(), n.id, 'new'); } catch { return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'}; }
      notes = [{...n, status: 'new'}, ...notes.filter(x => x.id !== n.id)]; status = ''; paint();
      // [이미 함]이면 노트에 더한 그 줄도 뺀다(못 빼면 제안만 돌아오고 알린다).
      if (done) {
        try { const {undoDone} = await import('./family-note-send.js'); await undoDone(rt, done); }
        catch { return {status: 'done', message: '제안은 돌렸지만 노트의 줄은 남았어요'}; }
      }
      return {status: 'done', message: kept ? `되돌렸어요. ${kept}` : '되돌렸어요.'};
    }});
  }
  // 가족 묶음 머리 [모두 삭제](요청 5555번): 남은 줄을 처리하지 않고 목록에서 한꺼번에 지운다(줄마다 [무시]와 같은 값). 한 번 묻고, 지운 뒤 [되돌리기]. 찾는 중에는 단추가 없다(안 보이는 줄까지 지우지 않게).
  let clearing = false;
  async function clearFamily(anchor) {
    const workspaceId = ws(), last = notes.map(n => n.at).sort().pop() || '';
    if (clearing || !workspaceId || !notes.length) return;
    if (!(await askConfirm(anchor, {text: '가족 제안을 모두 삭제할까요?', note: '할 일·일정·노트로 옮기지 않고 목록에서 없어져요', ok: '모두 삭제', danger: true}))) return;
    if (clearing || workspaceId !== ws()) return;
    clearing = true; status = ''; paint();
    const gone = [], ids = new Set(); let left = notes.slice(), ok = true;
    // 읽기는 한 번에 100줄까지라, 물었을 때 이미 있던 줄이 더 나오면 이어서 지운다(그 뒤에 새로 온 줄은 남긴다).
    while (left.length && ok) {
      const out = await decideMany(rt, workspaceId, left.map(n => n.id), 'dismissed', 'new');
      ok = out.ok; for (const id of out.done) ids.add(id); gone.push(...left.filter(n => ids.has(n.id)));
      if (!ok || left.length < 100 || !out.done.length) break;
      left = (await readNotes(rt, workspaceId).catch(() => [])).filter(n => n.at <= last && !ids.has(n.id));
    }
    clearing = false;
    if (workspaceId !== ws()) return;
    notes = notes.filter(n => !ids.has(n.id));
    status = ok ? '' : '일부를 삭제하지 못했어요. 다시 눌러 주세요';
    paint(); void loadFamily();
    if (!gone.length) return;
    offerUndoNotice({deleted: true, text: `${gone.length}개를 삭제했어요`, onUndo: async () => {
      const back = await decideMany(rt, workspaceId, gone.map(n => n.id), 'new', 'dismissed');
      if (workspaceId === ws()) await loadFamily();
      return back.ok ? {status: 'done', message: '되돌렸어요.'} : {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'};
    }});
  }
  async function familyAct(n, kind, trigger) {
    if (busy.has(`f:${n.id}`)) return;
    const draft = draftOf(n, {kind: kind === 'task' ? 'task' : 'event'});
    if (kind === 'dismissed') { if (await familyChange(n, 'dismissed', '삭제했어요')) familyUndo(n, '삭제했어요', null, '', true); return; }
    if (kind === 'noted') { if (await familyChange(n, 'noted', NOTED_DONE)) familyUndo(n, NOTED_DONE); return; }
    // [가족 노트에]: 가족 '잊지 말기' 노트 맨 위 한 줄(가족 줄은 업무 노트로 보내지 않는다). 되돌리기는 제안과 노트의 그 줄을 함께.
    if (kind === 'note-family') return lineKeep(`f:${n.id}`, 'family', noteLine(n), trigger, async (saved, done) => { if (await familyChange(n, 'kept', done)) familyUndo(n, done, {noteId: saved.noteId, line: saved.line}); });
    if (kind === 'done') {
      const line = noteLine(n, true);
      busy.add(`f:${n.id}`); paint();
      let sent;
      try { const {markDone: keepDone} = await import('./family-note-send.js'); sent = await keepDone(rt, {line, body: n.body}); }
      catch { busy.delete(`f:${n.id}`); say('노트에 남기지 못했어요. 다시 눌러 주세요'); return; }
      busy.delete(`f:${n.id}`);
      if (await familyChange(n, 'kept', '이미 한 일로 표시함')) familyUndo(n, '이미 한 일로 표시함', {noteId: sent?.noteId || '', line});
      return;
    }
    if (kind === 'note') {
      try {
        const {openFamilyNoteWindow} = await import('./family-note-send.js');
        await openFamilyNoteWindow({rt, line: noteLine(n), body: n.body, anchor: trigger,
          onSent: ({folderName}) => { const text = folderName ? `'${folderName}' 폴더 노트에 넣었어요` : '노트에 넣었어요'; void familyChange(n, 'kept', text).then(ok => ok && familyUndo(n, text, null, KEPT.note)); }});
      } catch { say('노트로 보내는 창을 열지 못했어요'); }
      return;
    }
    if (kind === 'task') {
      try {
        await Promise.all([import('./organization-order.js'), import('./google-tasks.js')]);
        win.KPTUGoogleTasks.openEditor(null, {title: draft.title, memo: draft.memo, due: draft.when?.startDate || '', onCreated: () => void familyChange(n, 'tasked', '할 일로 만들었어요').then(ok => ok && familyUndo(n, '할 일로 만들었어요', null, KEPT.task))});
      } catch { say('할 일 창을 열지 못했어요'); }
      return;
    }
    if (kind === 'event') {
      if (!win.KPTUEventCreate?.open) { say('일정 창을 열지 못했어요'); return; }
      win.KPTUEventCreate.open({title: draft.title, memo: draft.memo, when: draft.when, onCreated: () => void familyChange(n, 'scheduled', '일정으로 만들었어요').then(ok => ok && familyUndo(n, '일정으로 만들었어요', null, KEPT.event))});
    }
  }

  // FW111-4a 다가오는 것 줄 버튼(id = 'e:일정id' | 't:할일id'): [준비됨]·[알림 끄기] = 표시 상태(서버 view_prefs), [했음] = 할 일 끝냄(Google), [기한 바꾸기] = 할 일 편집 창.
  function upcomingAct(id, act) {
    const item = upcoming.items().find(it => `${it.kind[0]}:${it.id}` === id);
    if (!item) return;
    if (act === 'upc-ready') upcoming.mark('d', item);
    else if (act === 'upc-off') upcoming.mark('o', item);
    else if (act === 'upc-task-due') void upcoming.editTask(item).then(ok => { if (!ok) say('할 일 창을 열지 못했어요'); });
    else if (act === 'upc-task-done') void upcoming.taskDone(item).then(ok => { if (!ok) say('할 일을 끝내지 못했어요. 다시 눌러 주세요'); });
  }
  // FORGETWORK ①-c 기다리는 것 줄 버튼(id = 줄 id): [받음] = 상대가 해 줌, [됐어] = 더 기다리지 않음 → 줄이 빠지고 '…[되돌리기]'.
  // [다시 알림] = 내일 · 3일 뒤 · 다음 주 월요일 중 고르면 그때까지 흐린 쪽(숫자에 안 셈). 남에게 보내는 동작은 없다(외부 행동 자동 연결 금지).
  async function waitingAct(id, act, anchor) {
    const w = waiting.find(x => x.id === id), key = `w:${id}`;
    if (!w || busy.has(key)) return;
    let remindAt = null;
    if (act === 'wait-remind') {
      let ask, choices; try { ask = await loadAskPick().catch(loadAskPick); choices = (await import('./forget-waiting-open.js')).remindChoices(); } catch { say('창을 열지 못했어요. 다시 눌러 주세요'); return; }
      status = '';
      const pick = await ask.askChoice(anchor, {text: '언제 다시 알릴까요?', choices: choices.map(([value, label]) => ({value, label}))}).catch(() => null);
      remindAt = choices.find(([value]) => value === pick)?.[2] || null;
      if (!remindAt) return;
    }
    const to = act === 'wait-received' ? 'received' : act === 'wait-dropped' ? 'dropped' : 'remind';
    busy.add(key); paint();
    try {
      await setWaiting(rt, id, to, remindAt);
      if (to === 'remind') w.remindAt = remindAt; else waiting = waiting.filter(x => x.id !== id);
      busy.delete(key); paint();
      // 가족 줄과 같은 공용 되돌리기 알림 하나(offerUndoNotice).
      if (to !== 'remind') offerUndoNotice({text: to === 'received' ? '받음으로 옮겼어요.' : '기다리지 않기로 했어요.', onUndo: async () => {
        try { await setWaiting(rt, id, 'waiting'); } catch { return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'}; }
        waiting = [...waiting.filter(x => x.id !== id), {...w, remindAt: null}]; paint();
        return {status: 'done', message: '되돌렸어요.'};
      }});
    } catch { busy.delete(key); say('바꾸지 못했어요. 다시 눌러 주세요'); }
  }
  // 옛 줄 누르기 = 약속이 나온 지난 요약의 소식(요청 5420). 새 줄은 텔레그램 링크라 여기 오지 않는다.
  async function openWait(id) {
    const w = waiting.find(x => x.id === id);
    let ok = false; try { ok = !!w && await (await import('./forget-waiting-open.js')).openWaitingSource(rt, w); } catch { /* 아래 한 줄로 알린다 */ }
    if (!ok) say('원래 대화를 열지 못했어요');
  }
  // FORGETWORK ③-b 교섭 건에 넣을까요? 줄 버튼(id = 후보 id): [넣기] = 서버 함수가 그 교섭 건의 빈 날짜 칸에 넣음(찬 칸은 덮지 않고 까닭을 알림), [아님] = 넣지 않음(같은 후보를 다시 묻지 않음).
  // 둘 다 줄이 빠지고 공용 되돌리기 알림. 저절로 넣는 길은 없다 — 사람이 눌러야만 교섭 건이 바뀐다.
  async function hintAct(id, act) {
    const h = hints.find(x => x.id === id), key = `b:${id}`, workspaceId = ws();
    if (!h || !hintPart || busy.has(key) || (act !== 'hint-apply' && act !== 'hint-reject')) return;
    const {applyHint, undoHint, setHint, hintRefusal, HINT_TEXT} = hintPart;
    const apply = act === 'hint-apply';
    busy.add(key); status = ''; paint();
    try {
      if (apply) { const out = await applyHint(rt, id); if (out?.ok !== true) { busy.delete(key); say(hintRefusal(out?.reason)); return; } }
      else await setHint(rt, id, 'rejected');
    } catch { busy.delete(key); say(apply ? hintRefusal('') : '바꾸지 못했어요. 다시 눌러 주세요'); return; }
    busy.delete(key);
    if (workspaceId === ws()) { hints = hints.filter(x => x.id !== id); paint(); }
    offerUndoNotice({text: apply ? HINT_TEXT.applied : HINT_TEXT.rejected, onUndo: async () => {
      try { if (apply) { const out = await undoHint(rt, id); if (out?.ok !== true) return {status: 'failed', message: HINT_TEXT.undoChanged}; } else await setHint(rt, id, 'open'); }
      catch { return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'}; }
      if (workspaceId === ws()) { hints = [h, ...hints.filter(x => x.id !== id)].sort((a, b) => String(b.created).localeCompare(String(a.created))); paint(); }
      return {status: 'done', message: '되돌렸어요.'};
    }});
  }
  // 요청 4905번 지난 약속 줄 [지킴]·[됐어]: 줄이 바로 빠지고(기다리지 않음) 서버 함수 한 번(옛 약속 대체됨 + 상태만 바꾼 새 약속). 실패하면 제자리 + 상태 줄 한 줄.
  // 성공하면 공용 되돌리기 알림(offerUndoNotice) — 되돌리기는 서버 함수가 새 약속을 폐기하고 옛 약속을 기다림으로 돌리며, 줄을 제자리에 넣는다.
  async function promiseAct(id, act) {
    const to = promiseCloseTo(act), workspaceId = ws(), key = `g:${id}`;
    if (!to || !workspaceId || busy.has(key)) return;
    const cut = withoutPromise(promises, id);
    if (!cut.item) return;
    busy.add(key); status = ''; promises = cut.promises; paint();
    let newId = '';
    try { newId = await closePromise({rt, id, to}); }
    catch { busy.delete(key); if (workspaceId === ws()) { promises = withPromise(promises, cut.item, cut.index); say(PROMISE_FAIL_TEXT); } return; }
    busy.delete(key);
    offerUndoNotice({text: PROMISE_DONE_TEXT[to], onUndo: async () => {
      try { await undoClosePromise({rt, newId}); } catch { return {status: 'failed', message: '되돌리지 못했어요. 다시 시도해 주세요.'}; }
      if (workspaceId === ws()) { promises = withPromise(promises, cut.item, cut.index); status = ''; paint(); }
      return {status: 'done', message: '되돌렸어요.'};
    }});
  }
  // 약속 이력 한 장: 줄을 누르면(글·아래 작은 줄·빈 곳, 키보드는 글 단추). 닫히면 다시 그려졌더라도 같은 줄로.
  const promiseBtn = key => host.querySelector(`[data-nbx-row="${CSS.escape(key)}"] [data-forget-promise]`);
  async function openPromise(key) {
    const btn = promiseBtn(key);
    if (!btn) return;
    try { (await import('./promise-history.js')).openPromiseHistory({id: key.slice(2), title: btn.textContent, trigger: btn, rt, refocus: () => promiseBtn(key)}); }
    catch { say('약속 이력을 열지 못했어요. 다시 눌러 주세요'); }
  }
  bindRowMenuInput(host, {item: '[data-promise-row]', open: (row, at) => {
    const key = row.dataset.nbxRow;
    if (!busy.has(key)) openRowMenu(row, {key, at, label: promiseBtn(key)?.textContent || '', items: PROMISE_MENU.map(it => ({...it})), run: act => { if (act === 'open') void openPromise(key); else rowAct(key, 'promise-later'); }});
  }});
  win.addEventListener(PROMISES_CHANGED, () => void loadPromises());
  // 줄 버튼과 ⋯ 메뉴 항목이 함께 쓰는 한 길(UI-잊지말기줄단추). anchor = 누른 줄 버튼 또는 그 줄의 ⋯(작은 창·고르기 창이 그 옆에 뜬다).
  function rowAct(row, act, anchor) {
    const [kind, id] = [row.slice(0, 1), row.slice(2)];
    if (kind === 'p') { upcomingAct(id, act); return; }
    if (kind === 'w') { void waitingAct(id, act, anchor); return; }
    if (kind === 'g') { void promiseAct(id, act); return; }
    if (kind === 'b') { void hintAct(id, act); return; }
    if (kind === 'u') { onUpdateAct(id, act, anchor); return; }
    if (kind === 'f') { const n = notes.find(x => x.id === id); if (n) void familyAct(n, act, anchor); }
  }
  // PCM2(사용자 결정 2026-12-09 "꾹누르면 우클릭으로 작동"): ⋯를 그리지 않은 줄(줄 자체에 data-forget-more)은 우클릭·Shift+F10·손가락 꾹 누르기로
  // ⋯와 같은 메뉴를 누른 자리에. 잊지 말기 줄은 꾹 누르기가 다른 일(고르기·끌기)에 쓰이지 않는다(PR 겹침 표).
  bindRowMenuInput(host, {item: 'li[data-nbx-row][data-forget-more]', open: (row, at) => openRow(row, at)});
  host.addEventListener('click', event => {
    const again = event.target.closest?.('[data-forget-retry]');
    if (again) { again.disabled = true; void refresh({fresh: true}); return; }
    const b = event.target.closest?.('button'), past = event.target.closest?.('[data-promise-row]');
    if (past && (!b || b.matches('[data-forget-promise],[data-nbx-open]'))) { void openPromise(past.dataset.nbxRow); return; }
    if (!b || !host.contains(b) || b.disabled) return;
    if (openFromMeta(b)) return;
    if (b.hasAttribute('data-forget-clear')) { void clearFamily(b); return; }
    if (b.dataset.waitOpen) { void openWait(b.dataset.waitOpen); return; }
    if (b.dataset.forgetMore) { openRow(b); return; }
    const act = b.dataset.nbxAct, row = b.closest('[data-nbx-row]')?.dataset.nbxRow || '';
    if (!act || !row) return;
    rowAct(row, act, b);
  });
  win.addEventListener('kptu:session-changed', () => {
    if (scope === radarScope(rt)) return;
    notes = []; fOn = false; fWs = ''; fKnown = false; status = ''; busy.clear(); scope = radarScope(rt);
    paint();
  });
  const settled = () => !updates().loading && fKnown && upcoming.loaded && wLoaded && pLoaded && hLoaded;
  const api = {refresh, paint,
    // 묶음 하나가 보이게(접혀 있으면 이번 접속만 편다 — 서버 접힘 기억은 그대로). done(있었는지)은 옮긴 뒤 한 번.
    reveal: (kind, done = () => {}) => {
      stopReveal(); revealing = {kind, done};
      for (const type of ['pointerdown', 'wheel', 'keydown']) win.addEventListener(type, stopReveal, true);
      if (groupShut(kind)) shutMem.set(kind, false);
      void refreshing.then(() => { if (revealing?.kind === kind) paint(); });
    },
    // 업데이트 줄 ⋯(basket.js 메뉴)의 [보낼 곳…] 하위 창 노트 갈래 — 이 목록 줄과 같은 판정(noteActsFor, 가족 기능 있을 때만 [가족 노트에]).
    noteActs: kind => noteActsFor(kind, fOn),
    // S70-57: 맨 위 칸 '잊지 말기에서 찾기'(basket.js registerScreenFind)가 부른다. 같은 글자면 다시 그리지 않는다.
    query: () => query, setQuery: (raw, {again} = {}) => { const next = String(raw ?? ''); if (next === query && !again) return; query = next; paint(); },
    // 잊지 말기 숫자(HOME-점잊지말기만): 홈 점·PC 숫자와 같은 공용 forgetOpenCount(inbox-count.js) — 이 목록이 그리는 처리 전 줄 가운데 안 본 줄만(본 기록 forget-seen.js). 모르면 null.
    openCount: () => forgetOpenCount({...countRows(), seen: seenValue(rt)})};
  paint();
  return api;
}
