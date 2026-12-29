// DAY-열고닫기(고른 안 docs/design/approved/day-open-close.md — A① 홈 맨 위 한 줄에서 펼침, B① 한 장에 모두, C① 정한 시각에 줄 끝 글자만 바뀜):
// 시작 전 준비·퇴근 전 정리의 상태·저장·그릴 조각. 계산은 day-plan-model.mjs 한 곳, 그리는 주인은 홈(journal.js renderUrgent) 하나다 — 이 파일은 조각(DOM)만 만들어 준다.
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
import {readPlan, entryFor, picksPart, picksToday, openSheet, togglePick, withStart, taskKey, PICKS_MAX,
  closeSheet, shutToday, shutText, withMoved, withoutMoved, withFirst, withShut, withReopen, noteLine, isNoteLine} from './day-plan-model.mjs';
import {dueDay, tomorrowKey, shortDay} from './task-due.mjs';
import {openTaskDue, shortName} from './task-inline.js';
import {WORK_LINE_MAX} from './journal-data.js';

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
// 며칠 지났는지는 홈 '급한 것'과 같이 기한 글자 뒤에 붙인다('지남 10.3 · 3일' — 한 줄, 같은 말 두 번 없음).
const lateDays = (li, item) => { if (item.late && item.dayText) li.querySelector('[data-journal-task-due]')?.insertAdjacentHTML('beforeend', `<span class="journal-urgent-late" data-journal-urgent-late> · ${esc(item.dayText.replace(' 지남', ''))}</span>`); };
if (typeof window !== 'undefined') window.addEventListener?.('kptu:session-changed', () => { // 같은 사람의 로그인 이어 가기에는 받은 답을 그대로 쓴다(칸이 다시 기다리지 않게)
  const now = scopeOf(window.KPTURuntime); for (const key of [...gates.keys()]) if (key !== now) gates.delete(key);
});

// 정리가 쓰는 홈의 기존 길(journal.js가 넘겨준다 — 여기서 새로 만들지 않는다):
//   moveDue(id, day)  홈 할 일 줄 [내일로]·[기한 바꾸기]와 같은 함수(task-inline.js moveDue — 줄이 먼저 바뀌고, 서버가 거절하면 그 줄만 돌아오며 알린다). '' = 기한 없음
//   taskOf(id)        홈이 들고 있는 그 할 일(옮긴 뒤 기한 확인) · allTasks() 홈이 받은 할 일 전체(넘긴 일·첫 일 이름)
//   dayLines()        오늘 일기 줄 · changeLines(fn) 오늘 일기 줄 바꾸기(홈 '오늘 한 일'과 같은 저장 길 changeWorkDay, 판 비교) → {ok}
export function createDayPlan({rt = window.KPTURuntime, win = window, now = () => new Date(), today = () => seoulDateKey(now()), redraw = () => {}, taskRow, openKey,
  moveDue = async () => {}, taskOf = () => null, allTasks = () => [], dayLines = () => [], changeLines = async () => ({ok: false})} = {}) {
  // sheet = 지금 펼친 한 장('' | 'open'). picks = 펼친 동안 고르는 중인 값(null = 저장 값·첫 일에서 정함). order = 펼친 동안의 줄 차례(고를 때마다 줄이 튀지 않게).
  let sheet = '', picks = null, order = null, fullNote = false, refused = false;
  // 정리: draft = 쓰는 중인 한 줄(null = 오늘 이미 남긴 글에서 시작), closing = [하루 닫기] 저장 중, noteError = 한 줄을 저장하지 못한 까닭.
  let draft = null, draftDay = '', closing = false, noteError = '';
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
    // 닫은 뒤(E 조용히): 숫자 칸 대신 '오늘은 닫았어요 · 내일 첫 일 ○○' + [다시 열기]. 그날 자정까지(다음 날은 닫은 날이 달라 평소대로).
    if (entry?.key === 'reopen') return {ready: true, entry, part: null, sheet: '', shut: shutText({plan: plan(), today: today(), all: allTasks()})};
    return {ready: true, entry, part: picksPart({plan: plan(), tasks: card.tasks, today: today()}), sheet};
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
  // 오늘 하루를 닫았나(허용일 때만). 닫은 동안 홈은 업무 숫자(급한 것 칸·할 일 칸·못 한 것·잊지 말기 숫자)를 그리지 않는다.
  const quiet = () => !!allowed() && shutToday(plan(), today());
  // 허용 답을 아직 못 받았나. 받기 전에는 홈이 할 일 칸을 기다림 모양으로 둔다(답이 온 뒤 줄 차례가 바뀌지 않게 — 한 번에 그리기).
  const pending = () => allowed() === undefined;
  const isPicked = id => !!(allowed() && picksToday(plan(), today())?.includes(taskKey(id)));

  // 줄 끝 입구 단추. 누르면 그 자리에서 펼치고 접는다(창·알림 없음).
  function entryButton(entry) {
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'journal-day-plan-entry'; button.dataset.dayPlanEntry = entry.key;
    if (entry.key === 'reopen') { button.innerHTML = `<span>${esc(entry.label)}</span>`; return button; } // [다시 열기]는 펼침이 아니라 바로 하는 단추
    button.setAttribute('aria-expanded', sheet === entry.key ? 'true' : 'false'); button.setAttribute('aria-controls', 'journalDayPlanSheet');
    button.innerHTML = `<span>${esc(entry.label)}</span><span class="journal-day-plan-go" aria-hidden="true">›</span>`;
    return button;
  }

  const upcomingMarks = () => readMarks(viewPrefs.get('upcoming_done'), today());
  // 준비 한 장. card = 홈 하루 카드, events = 홈이 그 주에 받은 일정 원본(회의 준비 줄 계산), lastLines = 어제 일기 줄.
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
        lateDays(li, item);
        if (item.moved) li.querySelector('.journal-item-body')?.insertAdjacentHTML('beforeend', '<small class="journal-day-plan-tag" data-day-plan-moved>어제 넘김</small>');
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

  // 정리 한 장: 왼쪽 = 오늘 끝낸 것(있는 사실만) · 내일의 나에게 한 줄, 오른쪽 = 남은 할 일(줄마다 [내일로]·[기한 바꾸기]·[안 하기]) · 넘긴 일([첫 일] 하나) · [하루 닫기].
  function closePanel(card, {reports = []} = {}) {
    const s = closeSheet({tasks: card.tasks, plan: plan(), today: today(), lines: dayLines(), reports, all: allTasks()});
    const box = document.createElement('section');
    box.id = 'journalDayPlanSheet'; box.className = 'journal-day-plan'; box.dataset.dayPlanSheet = 'close'; box.setAttribute('aria-label', '퇴근 전 정리');
    if (!s.ready) return box;
    const left = document.createElement('div'); left.className = 'journal-day-plan-col'; left.dataset.dayPlanCol = 'day';
    if (s.done.length) {
      const sec = document.createElement('div'); sec.className = 'journal-day-plan-part'; sec.dataset.dayPlanPart = 'done';
      sec.innerHTML = `<h4 class="journal-heading">오늘 끝낸 것</h4><ul class="journal-items">${s.done.map(d => `<li class="journal-item" data-day-plan-done="${d.kind}"><div class="journal-item-body"><span class="journal-item-open">${esc(d.text)}</span></div></li>`).join('')}</ul>`;
      left.append(sec);
    }
    const noteBox = document.createElement('div'); noteBox.className = 'journal-day-plan-part'; noteBox.dataset.dayPlanPart = 'note';
    const value = draft ?? s.note, max = WORK_LINE_MAX - [...noteLine('')].length;
    noteBox.innerHTML = `<h4 class="journal-heading"><label for="journalDayPlanNote">내일의 나에게</label></h4><textarea id="journalDayPlanNote" class="journal-day-plan-input" rows="2" maxlength="${max}" data-day-plan-note-input data-autogrow aria-describedby="journalDayPlanNoteStatus">${esc(value)}</textarea><small id="journalDayPlanNoteStatus" class="journal-day-plan-full${noteError ? ' is-error' : ''}" data-day-plan-note-status role="status" aria-live="polite">${esc(noteError)}</small>`;
    left.append(noteBox);

    const right = document.createElement('div'); right.className = 'journal-day-plan-col'; right.dataset.dayPlanCol = 'tasks';
    const head = document.createElement('div'); head.className = 'journal-schedule-head';
    head.innerHTML = `<span class="journal-head-name"><h4 class="journal-heading">남은 할 일</h4><small class="journal-head-count" data-day-plan-left-count>${card.tasks.failed && !s.left.length ? '' : s.left.length}</small></span>`;
    right.append(head);
    if (card.tasks.failed && !s.left.length) right.insertAdjacentHTML('beforeend', '<p class="journal-muted" data-day-plan-failed>할 일을 불러오지 못했어요.</p>');
    else if (s.left.length) {
      const ul = document.createElement('ul'); ul.className = 'journal-items';
      for (const item of s.left) {
        const li = taskRow({id: item.id, text: item.text, task: item.task, open: item.open}, {pending: true});
        li.classList.add('journal-day-plan-row', 'journal-day-plan-left'); li.dataset.dayPlanTask = item.key;
        lateDays(li, item);
        const acts = document.createElement('span'); acts.className = 'journal-day-plan-acts';
        const name = esc(item.text), id = esc(item.id);
        acts.innerHTML = `<button type="button" class="ds-chip journal-day-plan-act" data-day-plan-move="tomorrow" data-task="${id}" aria-label="${name} 내일로">내일로</button><button type="button" class="ds-chip journal-day-plan-act" data-day-plan-move="pick" data-task="${id}" aria-label="${name} 기한 바꾸기">기한 바꾸기</button><button type="button" class="ds-chip journal-day-plan-act" data-day-plan-move="none" data-task="${id}" aria-label="${name} 안 하기">안 하기</button>`;
        li.insertBefore(acts, li.querySelector('.task-inline-more'));
        ul.append(li);
      }
      right.append(ul);
    }
    if (s.moved.length) {
      const sec = document.createElement('div'); sec.className = 'journal-day-plan-part'; sec.dataset.dayPlanPart = 'moved';
      sec.innerHTML = `<h4 class="journal-heading">넘긴 일</h4><ul class="journal-items">${s.moved.map(m => {
        const on = s.first === m.key;
        return `<li class="journal-item journal-day-plan-row" data-day-plan-moved-row="${esc(m.key)}"><div class="journal-item-body"><span class="journal-item-open">${esc(m.text)}</span></div><button type="button" class="ds-chip journal-day-plan-act" data-day-plan-first="${esc(m.key)}" aria-pressed="${on ? 'true' : 'false'}" aria-label="${esc(m.text)} 내일 첫 일">첫 일</button></li>`;
      }).join('')}</ul>`;
      right.append(sec);
    }
    const foot = document.createElement('div'); foot.className = 'journal-day-plan-foot';
    foot.innerHTML = `<small class="journal-day-plan-full" data-day-plan-first-text>${s.firstText ? `내일 첫 일 · ${esc(s.firstText)}` : ''}</small><button type="button" class="primary journal-day-plan-start" data-day-plan-shut${closing ? ' disabled aria-busy="true"' : ''}>하루 닫기</button>`;
    right.append(foot);
    box.append(left, right);
    return box;
  }

  // 할 일 하나의 기한을 옮긴다(홈의 기존 함수). 줄이 먼저 바뀌고, 서버가 거절하면 그 줄만 돌아오며 그 함수가 알린다 — 다른 줄·다른 동작은 그대로 이어 간다.
  // 옮겨졌으면 '넘긴 일' 표시를 적고(안 하기는 적지 않음) [되돌리기]를 건다. 되돌리기 = 원래 기한으로 같은 함수 + 표시 빼기.
  async function move(id, day) {
    const task = taskOf(id); if (!task) return;
    const from = dueDay(task), key = taskKey(id), name = shortName(task.title), day0 = today();
    await moveDue(id, day);
    const after = taskOf(id);
    if (!after || dueDay(after) !== day) return; // 실패: 그 줄만 돌아왔고 알림은 이미 떴다
    if (day) void save(withMoved(plan(), day0, key));
    redraw();
    const text = !day ? `'${name}' 기한을 뺐어요.` : day === tomorrowKey(day0) ? `'${name}' 기한을 내일로 옮겼어요.` : `'${name}' 기한을 ${shortDay(day)}로 바꿨어요.`;
    notify(text, {label: !day ? '안 하기' : '기한 옮기기', undo: async () => {
      await moveDue(id, from);
      if (dueDay(taskOf(id)) !== from) throw new Error('기한을 되돌리지 못했어요.');
      if (day) void save(withoutMoved(plan(), day0, key));
      redraw();
    }});
  }
  async function shut() {
    if (closing) return;
    const text = String(draft ?? '').replace(/\s+/g, ' ').trim(), day0 = today();
    closing = true; noteError = ''; redraw();
    try {
      // 한 줄은 오늘 일기의 '내일의 나에게: …' 줄(F). 쓰지 않았으면(draft null) 그대로 두고, 고쳤으면 그 줄을 바꾸거나(빈 글이면 지우고) 끝에 더한다.
      if (draft !== null) {
        const out = await changeLines(lines => {
          const at = lines.findLastIndex(isNoteLine), next = [...lines];
          if (at >= 0) { if (text) next[at] = noteLine(text); else next.splice(at, 1); } else if (text) next.push(noteLine(text));
          return next;
        });
        if (!out?.ok) { noteError = out?.message || '한 줄을 저장하지 못했어요. 다시 눌러 주세요.'; return; }
      }
      const before = plan();
      void save(withShut(before, day0, now().getTime()));
      fold();
      notify('오늘은 닫았어요.', {label: '하루 닫기', undo: async () => { void save(withReopen(plan(), day0)); redraw(); }});
    } finally { closing = false; redraw(); }
  }

  // keep: 접기만 할 때(입구 다시 누르기·Esc)는 쓰던 한 줄을 남겨, 그날 안에 다시 펼치면 이어 쓴다.
  function fold({keep = false} = {}) { sheet = ''; picks = null; order = null; fullNote = false; if (!keep || draftDay !== today()) draft = null; noteError = ''; }
  // 홈의 누름 처리(journal.js)가 넘겨준다. 처리했으면 true.
  function onClick(button) {
    if (button.matches('[data-day-plan-entry="reopen"]')) { void save(withReopen(plan(), today())); redraw(); win.document.querySelector('[data-day-plan-entry]')?.focus?.({preventScroll: true}); return true; }
    if (button.matches('[data-day-plan-move]')) {
      const id = button.dataset.task, kind = button.dataset.dayPlanMove, task = taskOf(id);
      if (!task) return true;
      if (kind === 'tomorrow') void move(id, tomorrowKey(today()));
      else if (kind === 'none') void move(id, '');
      else openTaskDue(button, {name: shortName(task.title), value: dueDay(task), onPick: day => void move(id, day)}); // 홈 할 일 줄 [기한 바꾸기]와 같은 날짜 창
      return true;
    }
    if (button.matches('[data-day-plan-first]')) {
      const key = button.dataset.dayPlanFirst;
      void save(withFirst(plan(), today(), key)); redraw();
      win.document.querySelector(`[data-day-plan-first="${CSS.escape(key)}"]`)?.focus?.({preventScroll: true});
      return true;
    }
    if (button.matches('[data-day-plan-shut]')) { void shut(); return true; }
    if (button.matches('[data-day-plan-entry]')) {
      const key = button.dataset.dayPlanEntry;
      if (sheet === key) fold({keep: true}); else { fold({keep: true}); sheet = key; }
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
    const key = sheet; fold({keep: true}); redraw();
    win.document.querySelector(`[data-day-plan-entry="${key}"]`)?.focus?.({preventScroll: true});
    return true;
  }
  // 한 줄 칸에 쓰는 글(다시 그려도 남게 들고 있는다). 쓰는 동안에는 다시 그리지 않는다(자판·커서를 건드리지 않음).
  const onInput = el => { if (el.matches?.('[data-day-plan-note-input]')) { draft = el.value; draftDay = today(); return true; } return false; };
  return {line, openPanel, closePanel, entryButton, onClick, onInput, onEscape, pickedFirst, isPicked, lastDay, quiet, pending, reset: () => { fold(); refused = false; },
    // 펼친 정리에 쓰던 한 줄이 있거나 닫는 중(자정을 넘겨도 그날 정리로 끝내게 journal.js가 날을 붙들어 둔다).
    get writing() { return closing || (!!sheet && !!String(draft ?? '').trim()); }, fold: () => fold(),
    get sheet() { return sheet; }};
}
