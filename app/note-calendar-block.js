// CALBLK ③ 노트 달력 블록 화면(요청 4349, 설계 docs/design/note-calendar-block.md 3~7절, 고른 모양 docs/design/approved/note-calendar-block.md).
// 읽기 화면(note-body.js)과 편집기(ed-editor.js calendarView)가 같은 이 부품을 쓴다. 일정은 화면에 보일 때 구글에서 읽고(note-calendar-data.mjs, 5분 안의 답은 다시 묻지 않음) 저장하지 않는다.
// - 한 달·한 주(달력 한 줄)는 일정 화면 월 보기와 같은 그리기(calendar-week-row.js)·같은 모양(calendar-ui.css .cmv-*).
// - ‹ ›·날짜 선택는 잠깐 옮겨 보기만. 저장은 save(바뀐 칸)를 준 곳(편집기)에서 [월|주|일]·기준·캘린더·주 모양·펼치기를 누를 때만.
// - 높이는 보기·접힘에 맞춰 미리 잡고, 일정을 받은 뒤 한 번에 그린다.
import {normalizeGoogle} from './calendar-layout-model.mjs';
import {weekHead, weekRow, eventBar, WEEK_NAMES} from './calendar-week-row.js';
import {VIEW_WORDS, FOLD_LINES, todayKey, anchorDay, rangeOf, titleOf, moveDay, shiftDay, samePlace, pinOf, pickCalendars, weeksOf, eventsOn, clockOn, bodyHeight, calendarRoom} from './note-calendar-model.mjs';
import {readCalendar, keptCalendar, dropCalendarReads, dropCalendarEvents} from './note-calendar-data.mjs';
import {holdMenu} from './menu-dismiss.js';
import {placeMenuBox, visibleRoom} from './anchored-popup.js';

const make = (tag, className = '', text = null) => { const n = document.createElement(tag); if (className) n.className = className; if (text !== null) n.textContent = text; return n; };
const button = (className, text, label = '') => { const b = make('button', className, text); b.type = 'button'; if (label) b.setAttribute('aria-label', label); return b; };
const SHORT = {month: '월', week: '주', day: '일'};
const WIDE_PX = 600, NARROW_PX = 320; // 블록 폭: 넓으면 막대에 시각까지, 좁으면(폴드 바깥) 연도 두 자리

// 달력 모양(일정 화면과 같은 파일)과 이 블록의 모양. 화면 공용 모양(ui-standard.css)보다 앞에 둔다.
let styles = null;
function stylesReady() {
  return styles ||= Promise.all(['./calendar-ui.css', './note-calendar-block.css'].map(path => new Promise(done => {
    const name = path.split('?')[0].slice(2), old = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => (l.getAttribute('href') || '').split('?')[0].endsWith('/' + name) || (l.getAttribute('href') || '').split('?')[0] === name);
    if (old) { if (old.sheet) done(); else { old.addEventListener('load', done, {once: true}); old.addEventListener('error', done, {once: true}); } return; }
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = new URL(path, import.meta.url).href; link.dataset.kptuViewStyle = '1';
    link.addEventListener('load', done, {once: true}); link.addEventListener('error', done, {once: true});
    const last = [...document.querySelectorAll('link[rel="stylesheet"]')].find(l => /(^|\/)ui-standard\.css/.test(l.getAttribute('href') || ''));
    if (last) last.before(link); else document.head.append(link);
  })));
}

// 화면에 있는 블록들: 일정이 바뀌면(일정 창에서 고침·지움) 한 번에 다시 읽는다. 떼어진 것은 그때 치운다.
const live = new Set();
globalThis.window?.addEventListener?.('kptu:calendar-changed', () => {
  dropCalendarEvents();
  for (const it of [...live]) { if (it.host.isConnected) it.reload(); else if (it.wasShown()) live.delete(it); }
});

// 떠 있는 작은 칸(날짜 선택·캘린더 선택) 하나. 바깥 누름·Esc·뒤로가기로 닫힌다(menu-dismiss.js).
let closePop = null;
function openPop(trigger, className, label, fill) {
  closePop?.();
  const box = make('div', 'ed-cal-pop ' + className), home = trigger.closest('dialog') || document.body;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', label); home.append(box);
  const top = typeof box.showPopover === 'function';
  if (top) { box.setAttribute('popover', 'manual'); box.showPopover(); }
  let release = null;
  const close = (reason = '') => {
    if (!box.isConnected) return;
    box.remove(); closePop = null; trigger.setAttribute('aria-expanded', 'false'); release?.();
    if (reason === 'esc' || reason === 'done') trigger.focus({preventScroll: true});
  };
  const place = () => {
    const room = visibleRoom(8), rect = trigger.getBoundingClientRect(), vw = document.documentElement.clientWidth;
    box.style.left = '0px';
    placeMenuBox(box, rect, {margin: room.top, ceiling: room.top, floor: room.bottom, gap: 4});
    box.style.left = `${Math.max(8, Math.min(rect.left, vw - 8 - box.getBoundingClientRect().width))}px`;
  };
  closePop = close; trigger.setAttribute('aria-expanded', 'true');
  fill(box, close, place); place();
  release = holdMenu(box, {close, keep: t => trigger.contains(t), back: 'note-calendar-pop'});
  (box.querySelector('[data-focus]') || box.querySelector('button,input'))?.focus({preventScroll: true});
}

// host: 빈 요소(.ed-cal). attrs: 블록 설정(ed-schema.mjs calendarOf를 지난 값). save(바뀐 칸): 편집기만 준다. menu(단추): 블록 ⋯ 메뉴(편집기만).
export function mountCalendarBlock(host, attrs, {rt = window.KPTURuntime, save = null, menu = null} = {}) {
  let look = null, day = null, result = null, painted = '', askedKey = '', gone = false, shown = false, seen = typeof IntersectionObserver !== 'function', waiting = false, openLater = attrs.open;
  const view = () => look || attrs.view, base = () => anchorDay(attrs), at = () => day || base(), isOpen = () => (save ? attrs.open : openLater);
  const range = () => rangeOf(view(), at());

  host.classList.add('ed-cal'); host.setAttribute('role', 'group'); host.setAttribute('aria-label', '달력');
  const head = make('div', 'ed-cal-head'), views = make('span', 'ds-seg ds-seg-sm ed-cal-views'), title = button('ds-chip ed-cal-title', ''), back = button('ds-chip ed-cal-back', null, '기준으로'),
    pinned = make('span', 'ed-cal-pinned'), line = make('div', 'ed-cal-line'), body = make('div', 'ed-cal-body'), foot = make('div', 'ed-cal-foot'), fold = button('ds-chip ed-cal-fold', '');
  views.setAttribute('role', 'group'); views.setAttribute('aria-label', '보기');
  const viewButtons = Object.keys(SHORT).map(key => { const b = button('ds-seg-btn', SHORT[key], VIEW_WORDS[key]); b.dataset.calView = key; views.append(b); return b; });
  const prev = button('ds-chip ed-cal-nav', '‹', '이전'), next = button('ds-chip ed-cal-nav', '›', '다음'), more = menu ? button('ds-chip ed-cal-nav ed-cal-more', '⋯', '달력 블록 메뉴') : null;
  title.setAttribute('aria-haspopup', 'dialog'); title.setAttribute('aria-expanded', 'false');
  back.append(make('span', 'ed-cal-backword', '기준으로'), make('span', 'ed-cal-backmark', '↺'));
  head.append(views, prev, title, next, back, make('span', 'ed-cal-gap'), pinned);
  if (more) { more.setAttribute('aria-haspopup', 'menu'); more.setAttribute('aria-expanded', 'false'); head.append(more); }
  foot.append(fold); host.replaceChildren(head, line, body, foot);

  const away = () => (look && look !== attrs.view) || !samePlace(view(), at(), base());
  function paintHead() {
    host.classList.toggle('is-week', view() === 'week');
    for (const b of viewButtons) b.setAttribute('aria-pressed', String(b.dataset.calView === view()));
    const text = titleOf(view(), at()), cut = view() === 'month' ? 2 : 0;
    title.replaceChildren(...(cut ? [make('span', 'ed-cal-century', text.slice(0, cut))] : []), text.slice(cut)); title.setAttribute('aria-label', `${text}, 날짜 선택`);
    back.hidden = !away();
    pinned.hidden = attrs.anchor === 'today'; pinned.textContent = `기준 ${attrs.anchor === 'today' ? '' : `${Number(attrs.anchor.slice(5, 7))}/${Number(attrs.anchor.slice(8))}`}`;
    fold.textContent = isOpen() ? '접기 ⌃' : '펼치기 ⌄'; fold.setAttribute('aria-expanded', String(isOpen()));
  }
  function stateBox(text, label, run) {
    const box = make('div', 'ed-cal-state'), b = button('ds-chip ed-cal-act', label); b.addEventListener('click', run); box.append(make('span', '', text), b); return box;
  }
  function rowButton(ev, onDay) {
    const b = button('ed-cal-row', null), dot = make('i'), time = clockOn(ev, onDay);
    b.dataset.googleEvent = ev.id; b.dataset.googleCalendar = ev.calendarId; dot.style.background = ev.color; dot.setAttribute('aria-hidden', 'true');
    b.append(dot, make('span', 'ed-cal-time', time || '종일'), make('span', 'ed-cal-name', ev.title));
    return b;
  }
  function rows(list, onDay, cap) {
    const show = isOpen() ? list : list.slice(0, cap), out = show.map(ev => rowButton(ev, onDay));
    if (list.length > show.length) { const b = button('ds-chip ed-cal-rest', `+${list.length - show.length}`, `일정 ${list.length - show.length}개 더 보기`); b.addEventListener('click', () => setOpen(true)); out.push(b); }
    return out;
  }
  function grid(events, r) {
    const today = todayKey(), cap = FOLD_LINES[view()], box = make('div', 'ed-cal-grid');
    box.append(weekHead());
    for (const week of weeksOf(events, r)) {
      const {wrap} = weekRow(week, {month: r.month, today, caps: Array(7).fill(isOpen() ? Infinity : cap), more: () => setOpen(true),
        cell: (box, {day}) => { if (box.classList.contains('ds-today')) box.classList.add('ds-today-sm'); box.append(day); },
        bar: seg => { const b = eventBar(seg, {showTime: true}); if (!seg.ev.allDay && seg.span === 1 && !seg.continuesLeft && !seg.continuesRight) b.classList.add('is-timed'); return b; }});
      if (isOpen()) wrap.style.setProperty('--ed-cal-lines', String(Math.max(cap + 1, week.laneCount)));
      box.append(wrap);
    }
    return box;
  }
  function paintBody() {
    const r = range(); body.style.minHeight = bodyHeight(view(), attrs.weekShape, r);
    line.hidden = true; foot.hidden = false;
    if (result?.state === 'off') { foot.hidden = true; body.style.minHeight = ''; body.replaceChildren(stateBox('구글 캘린더를 연결하면 일정이 여기 보여요', '연결', () => { dropCalendarReads(); void import('./google-link.js').then(m => m.connectCalendarFromAway(rt)); })); return; }
    if (result?.state === 'fail') { foot.hidden = true; body.replaceChildren(stateBox('일정을 읽지 못했어요', '다시 읽기', () => reload())); return; }
    const picked = result ? pickCalendars(result.events, attrs.cals, result.keys) : {events: [], missing: false};
    const events = picked.events.map(e => normalizeGoogle(e, result.colors)).filter(e => Number.isFinite(e.start.getTime()) && Number.isFinite(e.end.getTime()));
    const say = picked.missing ? '선택한 캘린더를 찾지 못해 전체를 보여 줘요' : result?.partial ? '일부 일정을 읽지 못했어요' : result && attrs.cals !== 'all' ? `캘린더 ${result.calendars.filter(c => attrs.cals.includes(c.key)).length}개만 보는 중` : '';
    line.textContent = say; line.hidden = !say;
    body.classList.toggle('is-reading', !result);
    if (view() === 'month' || (view() === 'week' && attrs.weekShape === 'row')) { body.replaceChildren(grid(events, r)); return; }
    if (view() === 'day') { const box = make('div', 'ed-cal-day'); box.append(...rows(eventsOn(events, r.first), r.first, FOLD_LINES.day)); body.replaceChildren(box); return; }
    const box = make('div', 'ed-cal-list'), today = todayKey();
    for (let i = 0; i < 7; i++) {
      const key = shiftDay(r.first, i), one = make('div', 'ed-cal-listday'), when = make('span', 'ed-cal-when' + (key === today ? ' is-today' : ''), `${Number(key.slice(5, 7))}/${Number(key.slice(8))} ${WEEK_NAMES[i]}`), list = make('div', 'ed-cal-events');
      list.append(...rows(eventsOn(events, key), key, FOLD_LINES.list)); one.append(when, list); box.append(one);
    }
    body.replaceChildren(box);
  }
  const paint = () => { if (!gone) { paintHead(); paintBody(); } };
  // 지금 기간을 보인다. 5분 안에 읽은 답이 있으면 그것으로 끝이고, 없으면 블록이 화면에 보일 때 묻는다(화면 밖·접힌 자리에서는 기다린다).
  const mark = out => JSON.stringify([out?.state, out?.partial, out?.events, out?.colors, out?.calendars]);
  function load() {
    const r = range(), key = `${r.first}|${r.end}`, cached = keptCalendar(rt, r.first, r.end);
    if (askedKey !== key || cached) { result = cached; painted = mark(cached); }
    askedKey = key; waiting = !cached && !seen; paint();
    if (cached || waiting) return;
    void readCalendar(rt, r.first, r.end).then(out => {
      if (gone || askedKey !== key) return;
      if (out.state === 'stale') { if (host.isConnected) load(); return; }
      // 보이는 일정이 있는데 새로 읽기만 실패하면 보이는 것을 지우지 않고 알린다.
      if (out.state === 'fail' && result?.state === 'ok') { line.textContent = '지금 일정을 다시 읽지 못했어요'; line.hidden = false; return; }
      if (result && mark(out) === painted) return;
      result = out; painted = mark(out); paint();
    });
  }
  function reload() { if (!gone) { if (result?.state === 'fail') { result = null; painted = ''; } load(); } }
  function setOpen(on) { if (save) save({open: on}); else { openLater = on; paint(); } }
  const go = to => { day = samePlace(view(), to, base()) && !look ? null : to; load(); };

  function pickDay() {
    let month = moveDay('month', at(), 0);
    openPop(title, 'is-days', '날짜 선택', (box, close, place) => {
      const draw = focus => {
        const r = rangeOf('month', month), today = todayKey(), now = at(), top = make('div', 'ed-cal-pophead'), a = button('ds-chip ed-cal-nav', '‹', '이전 달'), b = button('ds-chip ed-cal-nav', '›', '다음 달'), days = make('div', 'ed-cal-days');
        const flip = n => () => { month = moveDay('month', month, n); draw(n < 0 ? '이전 달' : '다음 달'); place(); };
        a.addEventListener('click', flip(-1)); b.addEventListener('click', flip(1)); top.append(a, make('b', '', titleOf('month', month)), b);
        for (const name of WEEK_NAMES) days.append(make('span', '', name));
        for (let i = 0; i < r.weeks * 7; i++) {
          const key = shiftDay(r.first, i), d = button('ed-cal-date', String(Number(key.slice(8))), titleOf('day', key));
          if (key.slice(0, 7) !== month.slice(0, 7)) d.classList.add('is-out');
          if (key === today) d.classList.add('is-today');
          if (key === now) { d.classList.add('is-now'); d.setAttribute('aria-current', 'date'); d.dataset.focus = ''; }
          d.addEventListener('click', () => { close('done'); go(key); }); days.append(d);
        }
        const acts = make('div', 'ed-cal-popfoot'), toToday = button('ds-chip', '오늘');
        toToday.addEventListener('click', () => { close('done'); go(todayKey()); }); acts.append(toToday);
        if (save) {
          const pin = button('ds-chip', '이 날로 기준 두기'), follow = button('ds-chip', '오늘 따라가기로 두기');
          pin.addEventListener('click', () => { close('done'); setAnchor(pinOf(view(), at())); }); follow.addEventListener('click', () => { close('done'); setAnchor('today'); });
          acts.append(pin, follow);
        }
        box.replaceChildren(top, days, acts);
        if (focus) box.querySelector(`[aria-label="${focus}"]`)?.focus({preventScroll: true});
      };
      draw('');
    });
  }
  function setAnchor(anchor) { const same = attrs.anchor === anchor; day = null; if (same) load(); else save({anchor}); }
  function pickCalendar() {
    const list = result?.state === 'ok' ? result.calendars : null;
    openPop(more || title, 'is-cals', '캘린더 선택', (box, close) => {
      if (!list?.length) { box.append(make('p', '', '일정을 읽은 뒤에 선택할 수 있어요')); const ok = button('ds-chip ed-cal-act', '닫기'); ok.addEventListener('click', () => close('done')); box.append(ok); return; }
      const all = attrs.cals === 'all' || !list.some(c => attrs.cals.includes(c.key));
      const checks = list.map(c => { const row = make('label'), i = document.createElement('input'); i.type = 'checkbox'; i.checked = all || attrs.cals.includes(c.key); i.value = c.key; row.append(i, make('span', '', c.name)); box.append(row); return i; });
      const done = button('ds-chip ed-cal-act', '다 됨');
      done.addEventListener('click', () => { const on = checks.filter(i => i.checked).map(i => i.value); close('done'); save({cals: !on.length || on.length === list.length ? 'all' : on}); });
      box.append(done);
    });
  }

  // 편집기 글 밖의 누름이다: 단추를 눌러도 글의 커서·자판은 그대로 둔다.
  host.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  views.addEventListener('click', e => { const key = e.target.closest('button')?.dataset.calView; if (!key || key === view()) return; if (save) save({view: key}); else { look = key === attrs.view ? null : key; load(); } });
  prev.addEventListener('click', () => go(moveDay(view(), at(), -1))); next.addEventListener('click', () => go(moveDay(view(), at(), 1)));
  back.addEventListener('click', () => { look = null; day = null; load(); (save ? title : viewButtons[0]).focus({preventScroll: true}); });
  title.addEventListener('click', () => { if (title.getAttribute('aria-expanded') === 'true') closePop?.('done'); else pickDay(); });
  fold.addEventListener('click', () => setOpen(!isOpen()));
  more?.addEventListener('click', () => menu(more));
  body.addEventListener('click', async e => {
    const b = e.target.closest('[data-google-event]'); if (!b) return;
    try { const m = await import('./event-open.js'); await m.openGoogleEvent(b.dataset.googleEvent, b.dataset.googleCalendar); }
    catch { line.textContent = '일정을 열지 못했어요'; line.hidden = false; }
  });
  const sized = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => { const w = entry.contentRect.width; if (!w) return; host.classList.toggle('is-wide', w >= WIDE_PX); host.classList.toggle('is-narrow', w < NARROW_PX); }) : null;
  sized?.observe(host);
  const sight = seen ? null : new IntersectionObserver(list => { seen = list[list.length - 1].isIntersecting; if (seen && waiting) load(); });
  sight?.observe(host);

  const item = {host, reload, wasShown: () => shown};
  for (const it of [...live]) if (it.wasShown() && !it.host.isConnected) live.delete(it); // 떠난 읽기 화면의 블록
  live.add(item);
  head.hidden = foot.hidden = line.hidden = true; host.style.minHeight = keptCalendar(rt, range().first, range().end)?.state === 'off' ? '' : calendarRoom(attrs);
  void stylesReady().then(() => { if (gone) return; head.hidden = false; host.style.minHeight = ''; shown = host.isConnected; load(); });
  return {
    // 저장된 설정이 바뀜(내가 누름·되돌리기). 보기·기준이 바뀌면 그 자리로.
    update(nextAttrs) { const before = attrs; attrs = nextAttrs; if (before.anchor !== attrs.anchor) day = null; if (styles && !head.hidden) load(); },
    // 블록 ⋯ 메뉴에 더하는 항목(ed-block-menu-model.mjs calendar 줄의 이름과 같다).
    menuItems: () => [
      {key: 'cal-today', text: '기준: 오늘 따라가기', on: attrs.anchor === 'today', run: () => setAnchor('today')},
      {key: 'cal-pin', text: '기준: 지금 보는 날로 고정', on: attrs.anchor !== 'today', run: () => setAnchor(pinOf(view(), at()))},
      {key: 'cal-pick', text: '캘린더 선택', run: pickCalendar},
      ...(view() === 'week' ? [{key: 'cal-shape', text: `주 모양: ${attrs.weekShape === 'list' ? '목록' : '달력 한 줄'}`, run: () => save({weekShape: attrs.weekShape === 'list' ? 'row' : 'list'})}] : []),
      {key: 'cal-fold', text: attrs.open ? '접기' : '펼치기', run: () => setOpen(!attrs.open)},
    ],
    destroy() { gone = true; live.delete(item); sized?.disconnect(); sight?.disconnect(); },
  };
}
