// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md — A① 홈 맨 위 한 줄에서 펼침, B① 한 장에 모두, C① 정한 시각에 줄 끝 글자만 바뀜):
// 시작 전 준비의 상태·저장·그릴 조각. 계산은 day-plan-model.mjs 한 곳, 그리는 주인은 홈(journal.js renderUrgent) 하나다 — 이 파일은 조각(DOM)만 만들어 준다.
// - 읽기: 홈이 이미 받은 하루 카드(dayCard) 한 벌만 받는다. 여기서 Google·서버 자료를 따로 읽지 않는다(허용 물음 한 번 빼고).
// - 저장: 서버 화면 기억 view_prefs.day_plan(공용 저장 길 view-prefs.js, 기기 저장 없음). 회의 [준비됨]은 있던 칸 upcoming_done 그대로.
// - 운영자 작업공간 전용(이슈 5071번): 입구를 그릴지는 서버 답 둘이 모두 참일 때만 — 기능 목록(app_my_features)의 full_app + public.app_day_plan_on().
//   답을 모르거나(읽기 실패·DB 적용 전 404) 거짓이면 입구·주소·단추를 만들지 않고 홈이 지금 그대로다. 쓰기는 서버 트리거가 다시 막는다(화면 숨김은 보안이 아님).
import {viewPrefs} from './view-prefs.js';
import {myFeaturesOrNull} from './my-features.js';
import {seoulDateKey} from './meeting-time.js';
import {reportCalendarName} from './report-calendar.mjs';
import {prepEvents, upcomingLine, doneKey, readMarks, addMark} from './forget-upcoming-model.mjs';
import {notify} from './small-notice.js';
import {readPlan, entryFor, picksPart, picksToday, openSheet, togglePick, withStart, taskKey, PICKS_MAX} from './day-plan-model.mjs';

export const DAY_PLAN_FEATURE = 'full_app';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const seoulHour = now => Number(new Intl.DateTimeFormat('en-GB', {timeZone: 'Asia/Seoul', hour: '2-digit', hourCycle: 'h23'}).format(now));

// 허용 물음: 사람·작업공간마다 한 번(이 접속 동안). 값: undefined = 아직 모름, true/false = 서버 답.
const gates = new Map();
const scopeOf = rt => { const c = rt?.context?.read?.() || {}; return `${c.user?.id || ''}:${c.workspace?.id || ''}`; };
async function askGate(rt) {
  const list = await myFeaturesOrNull(rt);
  if (!Array.isArray(list) || !list.includes(DAY_PLAN_FEATURE)) return false; // 줄인 작업공간·못 읽음 → 닫힘(서버에 더 묻지 않는다)
  try { return (await rt.api('/rest/v1/rpc/app_day_plan_on', {singleFlight: false})) === true; } catch { return false; } // 함수 없음(적용 전)·거절 → 닫힘
}
if (typeof window !== 'undefined') window.addEventListener?.('kptu:session-changed', () => gates.clear());

export function createDayPlan({rt = window.KPTURuntime, win = window, now = () => new Date(), today = () => seoulDateKey(now()), redraw = () => {}, taskRow, openKey} = {}) {
  // sheet = 지금 펼친 한 장('' | 'open'). picks = 펼친 동안 고르는 중인 값(null = 저장 값·첫 일에서 정함). order = 펼친 동안의 줄 차례(고를 때마다 줄이 튀지 않게).
  let sheet = '', picks = null, order = null, fullNote = false, refused = false;
  const scope = () => scopeOf(rt);
  function allowed() {
    const key = scope();
    if (!gates.has(key)) {
      const entry = {value: undefined};
      gates.set(key, entry);
      void askGate(rt).then(v => { entry.value = v; }, () => { entry.value = false; }).then(() => { if (gates.get(scope()) === entry) redraw(); });
    }
    return refused ? false : gates.get(key).value;
  }
  const plan = () => readPlan(viewPrefs.get('day_plan'));
  // 서버가 칸을 거절하면(허용이 빠졌거나 DB가 아직 없음) 이번 접속은 입구를 거둔다 — 조용히 넘기지 않고 한 줄 알린다.
  win.addEventListener?.('kptu:view-prefs-rejected', e => {
    if (!(e.detail?.paths || []).includes('day_plan')) return;
    refused = true; sheet = ''; picks = null; order = null;
    notify('저장하지 못했어요. 이 계정에서는 쓸 수 없는 기능이에요.', {error: true});
    redraw();
  });
  async function save(next) {
    if (!viewPrefs.set('day_plan', next, {rejectable: true})) return false;
    await viewPrefs.flush?.();
    return !refused;
  }

  // 홈 맨 위 줄이 그릴 것: ready(허용 답을 받았나) · entry(줄 끝 입구) · part(꼭 할 것 n/m 칸) · sheet(펼친 한 장 이름).
  function line(card) {
    const ok = allowed();
    if (ok === undefined) return {ready: false};
    if (!ok) return {ready: true, entry: null, part: null, sheet: ''};
    const entry = entryFor({allowed: true, hour: seoulHour(now()), plan: plan(), today: today()});
    if (sheet && entry?.key !== sheet) { sheet = ''; picks = null; order = null; } // 시각이 지나 입구가 바뀌면 펼친 한 장도 접는다
    return {ready: true, entry: entry?.key === 'open' ? entry : null, part: picksPart({plan: plan(), tasks: card.tasks, today: today()}), sheet};
  }
  // 할 일 칸·펼친 급한 것 목록: 오늘 고른 것이 맨 위(고른 차례), 나머지는 원래 차례.
  function pickedFirst(items) {
    const chosen = allowed() ? picksToday(plan(), today()) : null;
    if (!chosen?.length) return items;
    const rank = item => { const i = chosen.indexOf(taskKey(item.id)); return i < 0 ? chosen.length : i; };
    return [...items].map((item, i) => ({item, i})).sort((a, b) => rank(a.item) - rank(b.item) || a.i - b.i).map(x => x.item);
  }
  // 어제 남긴 한 줄을 찾을 날(어제 닫았을 때만 그 날짜, 아니면 '').
  const lastDay = () => { const d = plan()?.close?.day, t = today(); return allowed() && d && d === new Date(Date.parse(`${t}T00:00:00Z`) - 86400000).toISOString().slice(0, 10) ? d : ''; };
  // 허용 답을 아직 못 받았나. 받기 전에는 홈이 할 일 칸을 기다림 모양으로 둔다(답이 온 뒤 줄 차례가 바뀌지 않게 — 한 번에 그리기).
  const pending = () => allowed() === undefined;
  const isPicked = id => !!(allowed() && picksToday(plan(), today())?.includes(taskKey(id)));

  // 줄 끝 입구 단추. 누르면 그 자리에서 펼치고 접는다(창·알림 없음).
  function entryButton(entry) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'journal-day-plan-entry'; button.dataset.dayPlanEntry = entry.key;
    button.setAttribute('aria-expanded', sheet === entry.key ? 'true' : 'false'); button.setAttribute('aria-controls', 'journalDayPlanSheet');
    button.innerHTML = `<span>${esc(entry.label)}</span><span class="journal-day-plan-go" aria-hidden="true">›</span>`;
    return button;
  }

  const upcomingMarks = () => readMarks(viewPrefs.get('upcoming_done'), today());
  // 준비 한 장. card = 홈 하루 카드, events = 홈이 그 주에 받은 일정 원본(회의 준비 줄 계산), lastLines = 어제 하루 기록 줄.
  function openPanel(card, {events = [], lastLines = []} = {}) {
    const s = openSheet({tasks: card.tasks, plan: plan(), today: today(), lastLines, picks});
    const box = document.createElement('section');
    box.id = 'journalDayPlanSheet'; box.className = 'journal-day-plan'; box.dataset.dayPlanSheet = 'open'; box.setAttribute('aria-label', '시작 전 준비');
    if (!s.ready) return box;
    picks = s.picks;
    // 줄 차례는 펼칠 때 한 번 정한다: 미리 고른 것(첫 일) → 지남 → 오늘 마감. 그 뒤 [꼭]을 눌러도 줄이 움직이지 않는다.
    if (!order) order = [...s.items.filter(i => i.picked), ...s.items.filter(i => !i.picked)].map(i => i.key);
    const rows = [...s.items].sort((a, b) => (order.indexOf(a.key) + 1 || 999) - (order.indexOf(b.key) + 1 || 999));

    const left = document.createElement('div'); left.className = 'journal-day-plan-col'; left.dataset.dayPlanCol = 'day';
    // 오늘 일정(있는 것만 — 빈 안내문 없음)
    const eventItems = card.events?.loading ? [] : card.events?.items || [];
    if (eventItems.length) {
      const sec = document.createElement('div'); sec.className = 'journal-day-plan-part'; sec.dataset.dayPlanPart = 'events';
      sec.innerHTML = `<h4 class="journal-heading">오늘 일정</h4><ul class="journal-events">${eventItems.map(item => {
        const key = openKey?.(item.open);
        return `<li class="journal-event"><${key ? `button type="button" data-journal-open="${esc(key)}"` : 'span'} class="journal-item-open journal-event-open"><span class="journal-event-time">${esc(item.time)}</span> <span class="journal-event-title">${esc(item.title)}</span></${key ? 'button' : 'span'}></li>`;
      }).join('')}</ul>`;
      left.append(sec);
    }
    // 회의 준비(다가오는 것과 같은 계산·같은 표시 저장): 오늘 남은 업무 달력 회의. [준비됨] = 줄 빠짐 + [되돌리기].
    const preps = prepEvents(events, {now: now(), calName: reportCalendarName(), marks: upcomingMarks()}).filter(item => item.day === today());
    if (preps.length) {
      const sec = document.createElement('div'); sec.className = 'journal-day-plan-part'; sec.dataset.dayPlanPart = 'prep';
      sec.innerHTML = `<h4 class="journal-heading">회의 준비</h4><ul class="journal-items">${preps.map(item => {
        const text = upcomingLine(item, now()).body, key = openKey?.({type: 'event', id: item.id, calendarId: item.event?.calendarId || 'primary'});
        return `<li class="journal-item journal-day-plan-row"><div class="journal-item-body"><${key ? `button type="button" data-journal-open="${esc(key)}"` : 'span'} class="journal-item-open">${esc(text)}</${key ? 'button' : 'span'}></div><button type="button" class="ds-chip journal-day-plan-act" data-day-plan-prep="${esc(item.id)}" data-day="${esc(item.day)}" aria-label="${esc(item.title)} 준비됨">준비됨</button></li>`;
      }).join('')}</ul>`;
      left.append(sec);
    }
    if (s.note) {
      const sec = document.createElement('div'); sec.className = 'journal-day-plan-part'; sec.dataset.dayPlanPart = 'note';
      sec.innerHTML = `<h4 class="journal-heading">어제 남긴 한 줄</h4><p class="journal-day-plan-note" data-day-plan-note>${esc(s.note)}</p>`;
      left.append(sec);
    }

    const right = document.createElement('div'); right.className = 'journal-day-plan-col'; right.dataset.dayPlanCol = 'tasks';
    const head = document.createElement('div'); head.className = 'journal-schedule-head';
    head.innerHTML = `<span class="journal-head-name"><h4 class="journal-heading">할 일</h4><small class="journal-head-count" data-day-plan-count>꼭 ${s.picks.length}/${PICKS_MAX}</small></span>`;
    right.append(head);
    if (card.tasks.failed && !rows.length) right.insertAdjacentHTML('beforeend', '<p class="journal-muted" data-day-plan-failed>할 일을 불러오지 못했어요.</p>');
    else if (rows.length) {
      const ul = document.createElement('ul'); ul.className = 'journal-items';
      for (const item of rows) {
        const li = taskRow({id: item.id, text: item.text, task: item.task, open: item.open}, {pending: true});
        li.classList.add('journal-day-plan-row'); li.dataset.dayPlanTask = item.key;
        const body = li.querySelector('.journal-item-body');
        if (item.late && item.dayText) body?.insertAdjacentHTML('beforeend', `<small class="journal-urgent-late" data-journal-urgent-late>${esc(item.dayText)}</small>`);
        if (item.moved) body?.insertAdjacentHTML('beforeend', '<small class="journal-day-plan-tag" data-day-plan-moved>어제 넘김</small>');
        const on = s.picks.includes(item.key);
        const pick = document.createElement('button');
        pick.type = 'button'; pick.className = 'ds-chip journal-day-plan-act journal-day-plan-pick'; pick.dataset.dayPlanPick = item.key;
        pick.setAttribute('aria-pressed', on ? 'true' : 'false'); pick.setAttribute('aria-label', `${item.text} 꼭 할 것`); pick.textContent = '꼭';
        li.insertBefore(pick, li.querySelector('.task-inline-more'));
        ul.append(li);
      }
      right.append(ul);
    }
    const foot = document.createElement('div'); foot.className = 'journal-day-plan-foot';
    // 넷째를 누른 뒤에만 한 줄(자리 높이는 늘 잡혀 있어 줄이 튀지 않는다).
    foot.innerHTML = `<small class="journal-day-plan-full" data-day-plan-full role="status" aria-live="polite">${fullNote ? '셋까지 선택할 수 있어요' : ''}</small><button type="button" class="primary journal-day-plan-start" data-day-plan-start>시작</button>`;
    right.append(foot);
    if (left.childElementCount) box.append(left); else box.dataset.dayPlanOne = '';
    box.append(right);
    return box;
  }

  function fold() { sheet = ''; picks = null; order = null; fullNote = false; }
  // 홈의 누름 처리(journal.js)가 넘겨준다. 처리했으면 true.
  function onClick(button) {
    if (button.matches('[data-day-plan-entry]')) {
      const key = button.dataset.dayPlanEntry;
      if (sheet === key) fold(); else { fold(); sheet = key; }
      redraw();
      // 다시 그린 뒤에도 같은 입구에 초점(자판으로 펼치고 접기)
      win.document.querySelector(`[data-day-plan-entry="${key}"]`)?.focus?.({preventScroll: true});
      return true;
    }
    if (button.matches('[data-day-plan-pick]')) {
      const key = button.dataset.dayPlanPick, r = togglePick(picks || [], key);
      picks = r.picks; fullNote = r.full;
      redraw();
      win.document.querySelector(`[data-day-plan-pick="${CSS.escape(key)}"]`)?.focus?.({preventScroll: true});
      return true;
    }
    if (button.matches('[data-day-plan-start]')) {
      const before = plan(), next = withStart(before, today(), picks || []);
      fold();
      void save(next); // 화면 기억 값이 먼저 바뀌고(바로 반영) 서버 저장은 뒤에서 한다. 서버가 거절하면 위 거절 알림이 입구를 거둔다.
      redraw();
      return true;
    }
    if (button.matches('[data-day-plan-prep]')) {
      const before = viewPrefs.get('upcoming_done') ?? null;
      const next = addMark(before, doneKey('d', button.dataset.dayPlanPrep, button.dataset.day), today());
      viewPrefs.set('upcoming_done', next, {rejectable: true});
      redraw();
      notify('준비됨으로 표시했어요.', {label: '회의 준비됨', undo: async () => { viewPrefs.set('upcoming_done', before, {rejectable: true}); redraw(); }});
      return true;
    }
    return false;
  }
  // Esc = 펼친 한 장 접기(입구로 초점).
  function onEscape() {
    if (!sheet) return false;
    const key = sheet; fold(); redraw();
    win.document.querySelector(`[data-day-plan-entry="${key}"]`)?.focus?.({preventScroll: true});
    return true;
  }
  return {line, openPanel, entryButton, onClick, onEscape, pickedFirst, isPicked, lastDay, pending, reset: () => { fold(); refused = false; },
    get sheet() { return sheet; }};
}
