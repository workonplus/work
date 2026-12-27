// HOME-업무일지홈(2026-10-30 사용자 시안 v2 확정): 메뉴 '홈' 표시(하단바 '홈' 점·PC 메뉴 '홈' 옆 숫자)의 숫자 세기.
// - HOME-점잊지말기만(2026-11-29 사용자 결정 "이제 잊지 말기 밖에 없어"): 숫자 = 지금 '잊지 말기' 목록의 처리 전 줄 수.
//   셈은 목록(forget-list.js openCount)과 같은 공용 함수 하나(inbox-count.js forgetOpenCount)가 한다 — 이 파일은 재료만 읽어 넘긴다.
//   옛 기준(업데이트 미분류 수·챙길 것 후보 수를 따로 세어 더하던 forgetCount)은 지웠다.
// - QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰'): 홈 아래 고정 막대와 [잊지 말기 n] 칩은 지웠다 — 이 파일은 화면에 아무것도 그리지 않는다.
// - RADAR-AI없앰(2026-12-12 사용자 결정): 그날 처음 홈을 열 때 서버에 한 번 하던 잊지 말기 찾기(ai-assist todo_radar)는 없앴다 — 홈은 AI를 부르지 않는다.
// - FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 쪽 잊지 말기 제안(챙길 것 후보·통화·텔레그램 소식)은 세지 않고, 소식 고르기(ai-assist journal_memorable)도
//   부르지 않는다 — 홈은 AI를 부르지 않는다. 셈 재료 = 미분류 업데이트 + 가족 제안.
// - 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 숫자는 처리 전 줄 가운데 잊지 말기 목록에서 아직 안 본 줄만 센다(본 기록 forget-seen.js).
// 기기 저장 없음. 가족 줄은 세기만 한다(내용을 이 화면에 그리지 않음).
import {readForgetCount, readInboxParts} from './inbox-count.js';
import {setHomeAsks} from './home-asks.js';
import {hasFamily, readNotes} from './family-notes-data.js';
import {newerSeen} from './forget-seen-model.mjs';
import {readUpcomingItems} from './forget-upcoming.js';
import {readWaitingLate} from './forget-waiting.js'; // FORGETWORK ①-c: 기다리는 것(지난 것만)
import {readSeenFresh, seenValue} from './forget-seen.js'; // 잊지 말기 숫자 '새 것만': 본 기록(서버 화면 기억)

export function mountHomeSummary({root, rt = window.KPTURuntime}) {
  if (!root) return null;
  let run = 0;
  const scope = () => { const c = rt.context.read(); return `${c?.user?.id || ''}:${c?.workspace?.id || ''}`; };
  // count: 처리 안 한 수(null = 모름 → 표시를 내린다).
  // UI-앱안알림 3단계(A4): 같은 숫자로 메뉴 '홈' 표시와 홈 '잊지 말기 n ›' 한 줄(home-asks.js). 모르면 표시를 내린다.
  const paint = count => setHomeAsks(count);
  // 가족 잊지 말기 제안 줄: 운영자 기능 family(서버 app_my_features)일 때만 읽는다. 없거나 못 읽으면 null(0줄로 셈).
  async function familyRows() {
    const ws = rt.context.read()?.workspace?.id;
    if (!ws || !(await hasFamily(rt).catch(() => false))) return null;
    try { return await readNotes(rt, ws); } catch { return null; }
  }
  // early: 들어올 때 미리 시작한 읽기(PERF-첫로딩 요청 합치기, S48-59). tasks: 바로 앞에서 읽은 할 일 전체(요청 4823 — 같은 목록을 또 읽지 않음).
  async function refresh(early = null) {
    const mine = ++run, owner = scope();
    const parts = early?.parts || readInboxParts(rt); // 가족 줄 읽기와 함께 시작한다(실패는 readForgetCount가 받는다)
    parts.catch(() => {});
    // FW111-4a: 다가오는 것 줄(일정·할 일 읽기는 잊지 말기 묶음과 같은 재료·같은 읽기 한 번, 못 읽으면 빈 목록). 가족 줄 읽기와 함께 시작한다.
    // 잊지 말기 숫자 '새 것만'(사용자 결정 2026-12-21): 본 기록(다른 기기에서 본 것 포함)도 함께 읽고, 셈은 안 본 줄만(inbox-count.js forgetOpenCount 한 곳).
    const upcomingRead = readUpcomingItems(rt, undefined, early?.tasks || null).catch(() => []), waitingRead = readWaitingLate(rt).catch(() => []), seenRead = readSeenFresh(rt).catch(() => null);
    const family = await familyRows();
    const upcoming = await upcomingRead, waiting = await waitingRead, seenThen = await seenRead;
    // 본 기록은 재료를 다 받은 뒤 맨 나중에 본다: 읽는 사이에 잊지 말기 목록을 열어 보면(forget-list.js markForgetSeen) 앞서 읽어 둔 본 기록이
    // 낡아, 늦게 끝난 이 셈이 목록이 내린 숫자를 옛 숫자로 다시 덮었다(이슈 5218번).
    await parts.catch(() => {});
    const seen = newerSeen(seenThen, seenValue(rt));
    const count = await readForgetCount(rt, {parts, family, upcoming, waiting, seen});
    if (mine !== run || owner !== scope()) return;
    // HOME-잊지말기한줄: 셈이 실패해도 '받음(0)'으로 둔다 — 틀린 숫자 대신 줄 없음, 홈 할 일 칸이 숫자를 끝없이 기다리지 않게.
    paint(Number.isInteger(count) ? count : 0);
  }
  // 옛 홈처럼 할 일 모듈을 처음부터 불러 둔다(달력 하루 목록·할 일 화면이 같은 KPTUGoogleTasks를 씀).
  let google = null;
  const loadGoogle = () => (google ||= Promise.all([import('./organization-order.js'), import('./google-tasks.js')]).then(() => window.KPTUGoogleTasks).catch(e => { google = null; throw e; }));
  void loadGoogle().catch(() => {});
  // HOME-잊지말기숫자(S61-44): 'kptu:session-changed'는 로그인한 사람이 바뀔 때만이 아니라 같은 사람의 로그인 이어 가기(토큰 새로 받기, 약 1시간마다·
  // 앱을 다시 열 때)에도 온다(runtime-client.js write). 그때마다 표시를 '모름'으로 내리고 읽던 셈까지 버리면, 홈에 다시 들어올 때까지
  // 표시가 사라진다. 사람·작업공간(scope)이 바뀐 때만 지우고, 같은 사람이면 숫자를 그대로 둔다.
  let shown = scope();
  window.addEventListener('kptu:session-changed', () => { const next = scope(); if (next === shown) return; shown = next; run++; paint(null); });
  // 정리함(잊지 말기) 한 목록에서 처리하면 숫자를 다시 센다(홈이 보이는 동안만 읽음).
  window.addEventListener('kptu:todo-radar-changed', event => { if (event.detail?.reload && window.KPTURouter?.current === 'home') void refresh(); });
  return {
    // 홈에 들어올 때마다: 숫자 다시 읽기.
    // 옛 홈처럼 들어올 때 Google 할 일 목록을 한 번 읽어 공용 사본(달력 하루 목록·정리함 '이미 할 일' 거르기·요약 숫자)이 최신이 되게 한다.
    //   숫자는 그 뒤 한 번 센다. 할 일을 못 읽어도 센다.
    //   PERF-첫로딩 요청 합치기(S48-59): 숫자 재료(정리함) 읽기는 할 일 읽기를 기다리지 않고 바로 시작한다 — 업무일지가 같은 때
    //   정리함을 읽으므로 같은 주소 요청이 한 번만 나간다(runtime single flight). 세기는 전처럼 할 일 읽기 뒤.
    enter() {
      const parts = readInboxParts(rt);
      parts.catch(() => {}); // 실패는 refresh가 받는다(그 전에 끝나도 처리되지 않은 실패로 남지 않게)
      void loadGoogle().then(g => g?.listTasks?.({publish: true})).catch(() => null).then(read => refresh({parts, tasks: read?.status === 'ok' ? read.tasks : null}));
    },
    refresh,
  };
}
