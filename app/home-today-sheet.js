// HOME-오늘한장 TODAY-1(요청 4215, 설계 docs/design/today-sheet.md B안, 사용자 결정 2026-12-12 20:54):
// 홈 [하루] 맨 위 '그날 일정' 칸을 '오늘 한 장'으로 넓힌다. 일정 목록은 펼친 채 맨 위(journal.js renderSchedule), 그 아래 이 부품이 만드는 줄들:
//   ① (요청 4890번, 2026-12-21 사용자 결정: 습관 한 줄은 이 칸을 나와 홈 맨 위 독립 한 줄 — journal.js [data-journal-repeat]. 이 칸에는 없다)
//   ② 기억할 것 n · 첫 줄 ›  — 펼치면 업무·가족 기억할 것(잊지 말기 화면과 같은 family-remind.js 부품, 사용자 결정 3 '가족도 펼쳐 둠')
//   ③ 못 한 것 n · 가장 오래된 것 ›  — 기한 지난 할 일 전부(사용자 결정 4), 펼치면 할 일 줄 부품 그대로(체크·⋯)
//      TODAY-2(사용자 결정 5 '행사 전부'): 어제 열린 사업 보고 가운데 결과를 안 쓴 것을 할 일 아래 한 줄씩 더한다(숫자·첫 줄은 합친 값).
//      읽기·규칙은 journal-data.js unwrittenReportsOn, 운영자 작업공간(full_app)에서만 journal.js가 넘긴다 — 넘기지 않으면 지금 그대로.
//   ④ 요일 줄(일·월 '지난주 돌아보기' — journal.js renderReviewLine이 그리는 한 줄, 자리만 여기)
//   ⑤ 잊지 말기 n ›  — 늘 있는 입구(옛 홈 맨 끝 입구를 이 칸 끝으로, 폰 하단바 위 띠는 없앰 — 사용자 결정 7)
// 규칙:
// - 접힌 줄(②③④)은 오늘을 볼 때만. 다른 날은 ①·⑤만.
// - 줄 누르기·Enter·Space = 그 자리 펼침/접힘(<details>). 한 번에 하나만 펼침. 열 때는 늘 모두 접힘(reset — 펼침 상태는 저장하지 않는다, 사용자 결정 6).
// - 줄 수는 처음 그릴 때 정해지고 늦게 온 값은 그 줄의 값만 채운다(줄 수·자리 그대로). 값을 모르는 채로 그린 줄은 '…', 받은 값이 0이면
//   그 접속 동안 흐린 '없음'으로 남는다. 다음 열기(reset)부터는 처음부터 없음.
// - 줄마다 끄기: 줄 우클릭·Shift+F10·손가락 꾹 누르기 = [이 줄 끄기](홈 칸 끄기 home_off — 'today_remind'·'today_missed', 공용 줄 메뉴).
// 이 파일은 줄 틀만 만든다. 언제 그릴지(재료가 다 온 뒤 한 번)는 칸 주인 journal.js가 정하고, 이 부품의 paint를 부르는 곳도 journal.js 하나다.
// 기기 저장 없음. AI 없음. 기억할 것 글은 화면에 보이기만 하고 어디에도 넘기지 않는다(가족 기록이 AI 재료·공유로 새지 않는 서버 경계는 그대로).
import {mountFamilyRemind} from './family-remind.js';
import {openRowMenu, bindRowMenuInput} from './row-menu.js';
import {waitInlineHtml, failHtml} from './wait-state.js';

export const SHEET_ROWS = Object.freeze({remind: 'today_remind', missed: 'today_missed'});
const NAMES = Object.freeze({remind: '기억할 것', missed: '못 한 것'});

export function createTodaySheet({rt = window.KPTURuntime, isOff = () => false, onHide = () => {}, reviewSlot = null, forgetSlot = null, onRemind = () => {}} = {}) {
  const el = document.createElement('div');
  el.className = 'journal-sheet'; el.dataset.todaySheet = '';
  el.setAttribute('role', 'group'); el.setAttribute('aria-label', '오늘 한 장');
  let open = '';
  // 이번 접속에서 한 번이라도 그린 줄(값을 모르는 채로 그린 줄 포함) — 그 접속 동안은 값이 0이 돼도 자리를 지킨다('없음').
  // 할 일을 끝내 못 한 것이 0이 돼도 줄이 사라지지 않아 [되돌리기] 뒤 같은 자리에 다시 보인다. reset(다음 열기) 때 비운다.
  const kept = new Set();
  let shownIds = [];
  // 줄 두 개(②③)는 한 번만 만들고 다시 그릴 때 값만 바꾼다 — 펼친 줄·초점이 다시 그리기(할 일 체크 등)에도 그대로.
  const rows = {};
  for (const id of ['remind', 'missed']) {
    const d = document.createElement('details');
    d.className = 'journal-sheet-row'; d.dataset.sheetRow = id; d.name = 'today-sheet';
    d.innerHTML = `<summary class="journal-sheet-sum" data-sheet-menu="${id}"><span class="journal-sheet-name">${NAMES[id]}</span><span class="journal-sheet-count" data-sheet-count></span><span class="journal-sheet-first" data-sheet-first></span><span class="journal-sheet-go" aria-hidden="true">›</span></summary><div class="journal-sheet-body" data-sheet-body></div>`;
    rows[id] = d;
  }
  // ② 기억할 것 몸통: 업무 → 가족(같은 부품, 잊지 말기 화면과 같은 모양). 부품이 값(줄 수·첫 줄)을 알려 주면 머리 줄 값만 채운다.
  const remind = {work: null, family: null, state: {work: null, family: null}};
  const remindBody = rows.remind.querySelector('[data-sheet-body]');
  for (const kind of ['work', 'family']) {
    const host = document.createElement('section');
    host.className = 'nbx fam-remind'; host.dataset.nbxTone = 'forget'; host.hidden = true;
    host.dataset[kind === 'work' ? 'workRemind' : 'famRemind'] = '';
    host.setAttribute('aria-label', kind === 'work' ? '업무 기억할 것' : '가족 기억할 것');
    remindBody.append(host);
    remind[kind] = mountFamilyRemind(host, {rt, kind, onState: s => { remind.state[kind] = s; fillRemind(); onRemind(); }});
  }
  const remindKnown = () => !!(remind.state.work?.known && remind.state.family?.known);
  const remindValue = () => {
    if (!remindKnown()) return null;
    const w = remind.state.work, f = remind.state.family;
    return {count: w.count + f.count, first: w.first || f.first || '', failed: !!(w.failed || f.failed) && !(w.count + f.count)};
  };

  const remindShown = v => (!v ? null : v.failed ? 'failed' : v.count);
  function setRow(id, value, {first = ''} = {}) {
    const d = rows[id], count = d.querySelector('[data-sheet-count]'), firstEl = d.querySelector('[data-sheet-first]');
    const pending = value === null, none = value === 0, failed = value === 'failed';
    d.toggleAttribute('data-sheet-pending', pending); d.toggleAttribute('data-sheet-none', none);
    // 값을 모르는 동안은 공용 기다림 표시(wait-state.js '…', 폭은 CSS가 미리 잡음) — 값이 오면 그 칸 글자만 바뀐다.
    // 못 읽은 줄은 '없음'이 아니라 공용 실패 줄(요청 4823). 기억할 것은 여기서 [다시], 못 한 것은 옆 할 일 칸의 [다시]가 함께 채운다.
    if (pending) count.innerHTML = waitInlineHtml(); else if (failed) count.innerHTML = failHtml({retry: id === 'remind' ? 'data-sheet-retry' : ''}); else count.textContent = none ? '없음' : String(value);
    firstEl.textContent = pending || none || failed ? '' : first;
    const sum = d.querySelector('summary');
    if (pending || failed) sum.removeAttribute('aria-label'); // 이름 + 공용 기다림 표시의 읽기 이름
    else sum.setAttribute('aria-label', none ? `${NAMES[id]} 없음` : `${NAMES[id]} ${value} — ${first}`);
    // 없음·불러오는 중인 줄은 새로 펼치지 않는다(누르면 아무 일 없음). 이미 펼친 줄은 그대로(끝낸 할 일을 되돌리면 같은 자리에 다시 보임).
    d.toggleAttribute('data-sheet-empty', pending || none || failed);
  }
  function fillRemind() {
    if (!shownIds.includes('remind')) return;
    const v = remindValue();
    setRow('remind', remindShown(v), {first: v?.first || ''});
  }
  // 한 번에 하나만 펼침(details name을 모르는 브라우저도 같게). 펼침은 이 접속 동안 메모리에만.
  for (const [id, d] of Object.entries(rows)) {
    d.addEventListener('toggle', () => {
      if (d.open) {
        if (d.hasAttribute('data-sheet-empty') && open !== id) { d.open = false; return; }
        open = id;
        for (const [other, o] of Object.entries(rows)) if (other !== id && o.open) o.open = false;
      } else if (open === id) open = '';
    });
  }
  // 줄 메뉴: [이 줄 끄기] 하나(공용 줄 메뉴 — 우클릭·Shift+F10·꾹 누르기).
  const openMenu = (summary, at) => {
    const id = summary.dataset.sheetMenu, offId = SHEET_ROWS[id];
    if (!offId) return;
    openRowMenu(summary, {key: `sheet:${id}`, label: NAMES[id], at, row: summary.closest('details'),
      items: [{id: 'off', label: '이 줄 끄기', icon: 'hide'}], run: () => onHide(offId)});
  };
  el.addEventListener('click', event => {
    if (!event.target.closest?.('[data-sheet-retry]')) return;
    event.preventDefault(); // 줄을 펼치지 않는다
    rows.remind.querySelector('[data-sheet-count]').innerHTML = waitInlineHtml();
    refreshRemind();
  });
  bindRowMenuInput(el, {item: '[data-sheet-menu]', open: openMenu});

  // 그리기: journal.js가 재료를 다 받은 뒤(또는 늦는 값의 기다림이 끝난 뒤) 부른다.
  // today: 오늘을 보는가. missed: 기한 지난 할 일 줄 목록(null = 아직 모름, 'failed' = 못 읽음, false = 구글 연결 전이라 줄 없음). taskRow: 할 일 줄 부품(journal.js).
  // unwritten: 어제 결과를 안 쓴 사업 보고 줄 목록(TODAY-2, 없으면 빈 목록), reportRow: 그 줄 부품(journal.js itemRow — 누르면 그 사업 보고).
  function paint({today = false, missed = null, taskRow = null, unwritten = [], reportRow = null} = {}) {
    const want = [];
    const decide = (id, value) => {
      if (!today || isOff(SHEET_ROWS[id])) return;
      if (value === null || value > 0 || (value === 'failed' && id === 'remind') || kept.has(id)) { kept.add(id); want.push(id); }
    };
    const rv = remindValue();
    const extra = reportRow && Array.isArray(unwritten) ? unwritten : [];
    const lost = missed === 'failed', missedCount = lost ? 'failed' : missed ? missed.length + extra.length : null;
    if (lost) missed = null;
    decide('remind', remindShown(rv));
    if (missed === false) kept.delete('missed'); else decide('missed', missedCount);
    if (want.includes('remind')) setRow('remind', remindShown(rv), {first: rv?.first || ''});
    if (want.includes('missed')) {
      setRow('missed', missedCount, {first: missed?.[0]?.text || (missed ? extra[0]?.text : '') || ''});
      const body = rows.missed.querySelector('[data-sheet-body]');
      const lists = [];
      if (missed?.length && taskRow) {
        const ul = document.createElement('ul'); ul.className = 'journal-items';
        ul.dataset.journalGroup = 'missed';
        ul.append(...missed.map(item => taskRow(item, {pending: true})));
        lists.push(ul);
      }
      // TODAY-2: 결과를 안 쓴 어제 사업 보고(할 일이 아니라 체크·⋯ 없음 — 줄을 누르면 그 사업 보고가 열린다). 할 일 묶음과 다른 묶음 이름.
      if (missed && extra.length) {
        const ul = document.createElement('ul'); ul.className = 'journal-items';
        ul.dataset.journalGroup = 'unwritten'; ul.setAttribute('aria-label', '어제 결과를 안 쓴 것');
        ul.append(...extra.map(item => reportRow(item)));
        lists.push(ul);
      }
      body.replaceChildren(...lists);
    }
    for (const id of Object.keys(rows)) if (!want.includes(id) && rows[id].open) { rows[id].open = false; if (open === id) open = ''; }
    // 줄 차례: 기억할 것 → 못 한 것 → 요일 줄 → 잊지 말기. 같은 줄 묶음이면 DOM을 옮기지 않는다(초점·펼침 그대로).
    const kids = [...want.map(id => rows[id]), today ? reviewSlot : null, forgetSlot].filter(Boolean);
    shownIds = want;
    const same = kids.length === el.children.length && kids.every((k, i) => el.children[i] === k);
    if (!same) el.replaceChildren(...kids);
    el.toggleAttribute('data-sheet-today', !!today);
    return el;
  }
  // 열 때(홈에 들어올 때)마다: 모두 접고, '그 접속 동안' 자리를 비운다. 기억할 것은 서버에서 다시 읽는다.
  function reset() {
    open = '';
    for (const d of Object.values(rows)) d.open = false;
    kept.clear();
  }
  // 홈에 들어올 때 한 번 읽는다. 앱 시작 때처럼 들어오기가 겹쳐 불려도 읽는 중이면 그 읽기 하나로 끝낸다(같은 읽기 두 번 없음).
  let remindReading = null;
  function refreshRemind() {
    if (isOff(SHEET_ROWS.remind) || remindReading) return;
    remindReading = Promise.allSettled([remind.work?.refresh(), remind.family?.refresh()]).finally(() => { remindReading = null; });
  }
    // 기억할 것 값을 받았는가(줄을 끈 사람은 기다릴 것이 없다).
  const remindReady = () => isOff(SHEET_ROWS.remind) || remindKnown();
  return {el, paint, reset, refreshRemind, remindReady, openRow: () => open};
}
