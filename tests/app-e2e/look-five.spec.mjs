// LOOK-다섯가지(2026-12-28 사용자 결정, docs/design/approved/look-five.md): 같은 것은 모든 화면에서 같은 모양 — 화면 표로 잰다.
// ① 할 일 한 줄 ② 기간 적는 법 ③ PC 만드는 단추 ④ 폰 떠 있는 [+] ⑤ 펼친 폴드 왼쪽 묶음 메뉴. 새 화면이 같은 것을 그리면 아래 표에 더한다.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {finger} from './helpers/finger.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';

const SIZES = [[1280, 800], [880, 900], [412, 915], [344, 900]];
const LONG = '교섭 요구안 초안 다시 읽고 고칠 곳 표시해서 보내기 그리고 자료 정리까지 한 번에 끝내기 위해 아주 길게 적은 할 일';
async function start(page, [width, height]) {
  await page.setViewportSize({width, height}); if (width < 1000) await finger(page);
  await openHome(page);
}
const go = view => async page => { await page.evaluate(v => window.KPTURouter.go(v, {source: 'delegated'}), view); await expect(page.locator(`#${view}View`)).toBeVisible(); };

const narrow = page => page.viewportSize().width < 600; // 폰: 목록에서 한 건을 눌러 연다(폴드·PC는 첫 건이 옆 칸에 열려 있다)
// ① 할 일이 줄로 나오는 화면: 이름, 여는 법, 그 줄들.
const TASKS = [
  ['홈', async () => {}, '#homeView [data-journal-group="todo"] .journal-task-item'],
  ['할 일', page => clickView(page, 'tasks'), '#gtTaskBody .gt-row'],
  ['조직', async page => { await clickView(page, 'team'); if (narrow(page)) await page.locator('#soOrganizationList .kptu-list-name').first().click(); }, '#wdModal .gt-linked .gt-row'],
  ['사업영역', page => clickView(page, 'projects').then(() => page.locator('#projectGrid [data-ps3-project]').first().click()), '#ps3DetailModal .gt-linked .gt-row'],
  ['사업 보고', async page => { await clickView(page, 'meetings'); if (narrow(page)) await page.locator('#meetingList').getByText('테스트 회의').first().click(); }, '#mrdTasks .gt-row'],
  ['달력 그날 창', async page => { await clickView(page, 'calendar'); await expect.poll(() => page.evaluate(() => typeof window.KPTUCalendarDayOverflow?.open)).toBe('function'); await page.locator('#calendarView :is(.clv-tasks,button.cmv-task-count):visible').first().click(); }, '#calendarDayTasks .gt-day-row'],
];
const rowLook = rows => rows.evaluateAll(els => els.filter(el => el.checkVisibility()).map(el => {
  const q = s => el.querySelector(s), title = q('.ds-task-title'), due = q('.ds-task-due'), more = q('.ds-task-more'), dot = getComputedStyle(q('.ds-task-check'), '::before'), t = getComputedStyle(title);
  const box = e => e.getBoundingClientRect(), mid = e => box(e).top + box(e).height / 2, d = due && getComputedStyle(due);
  return {look: [dot.width, dot.borderTopWidth, dot.borderTopColor, t.fontSize, t.fontWeight, t.whiteSpace, t.textOverflow, Math.round(box(title).left - box(q('.ds-task-check')).left)].join('|'),
    more: more ? [box(more).width, getComputedStyle(more).borderTopWidth, getComputedStyle(more.querySelector('.more-dots')).transform].join('|') : '', high: Math.round(box(el).height),
    due: due ? {look: [d.fontSize, d.fontWeight, d.color, due.classList.contains('is-late')].join('|'), text: due.textContent.trim(), sameLine: Math.abs(mid(due) - mid(title)) < 1.5, after: box(due).left - box(title).right, gap: more ? Math.round(box(more).left - box(due).right) : 0} : null};
}));
for (const size of SIZES) test(`① 할 일 한 줄은 모든 화면에서 같은 모양, 기한은 제목 옆 (${size[0]})`, async ({page}) => {
  await start(page, size);
  const seen = [];
  for (const [name, open, sel] of TASKS) {
    await test.step(name, async () => {
      await open(page);
      const rows = page.locator(sel); await expect(rows.first()).toBeVisible();
      await expect.poll(async () => (await rowLook(rows)).some(r => r.due), {message: `${name}: 기한이 있는 줄`}).toBe(true);
      const got = await rowLook(rows);
      for (const r of got) { expect(r.high, `${name}: 줄 높이`).toBeLessThanOrEqual(size[0] <= 760 ? 41 : 37); if (r.due) { expect(r.due.sameLine, `${name}: 기한은 같은 줄`).toBe(true); expect(r.due.after, `${name}: 제목 오른쪽`).toBeGreaterThanOrEqual(0); expect(r.due.text).toMatch(/^(오늘|지남 \d+\.\d+|\d+\.\d+( \(.\))?)$/); } }
      seen.push(...got.map(r => ({name, ...r})));
      await page.keyboard.press('Escape'); await page.evaluate(() => document.querySelector('#calendarDayModal:not(.hidden) [data-close="calendarDayModal"]')?.click());
    });
  }
  const one = key => [...new Set(seen.map(key).filter(Boolean))];
  expect(one(r => r.look), '동그라미·제목').toHaveLength(1);
  expect(one(r => r.more), '⋮').toHaveLength(1);
  expect(one(r => r.due && !r.due.look.endsWith('true') && r.due.look), '기한 글자').toHaveLength(1);
  expect(one(r => r.due && r.due.look.endsWith('true') && r.due.look), '지난 기한 글자').toHaveLength(1);
  expect([...new Set(seen.filter(r => r.due && r.more).map(r => r.due.gap))], '기한과 ⋮ 사이').toHaveLength(1);
});
test('① 긴 제목은 한 줄에서 …로 잘리고 기한·⋮는 그대로 보인다 (344)', async ({page}) => {
  await start(page, [344, 900]); await clickView(page, 'tasks');
  const row = page.locator('#gtTaskBody .gt-row').first(); await expect(row).toBeVisible();
  await row.locator('.ds-task-title').evaluate((el, long) => { el.textContent = long; }, LONG); // 가짜 할 일의 이름만 길게
  const got = await row.evaluate(el => { const t = el.querySelector('.ds-task-title'), d = el.querySelector('.ds-task-due').getBoundingClientRect(), m = el.querySelector('.ds-task-more').getBoundingClientRect(); return {cut: t.scrollWidth > t.clientWidth, high: el.getBoundingClientRect().height, due: d.width, right: innerWidth - m.right}; });
  expect(got.cut).toBe(true); expect(got.high).toBeLessThanOrEqual(41); expect(got.due).toBeGreaterThan(0); expect(got.right).toBeGreaterThanOrEqual(0);
});

// ② 기간이 보이는 화면: 이름, 여는 법, 글자 자리, 보일 글자(가짜 시계 2026-10-06).
const SPANS = [
  ['달력 주', page => clickView(page, 'calendar'), '#monthTitle .calendar-title-full', '10.4~10.10', 1023],
  ['사업 관리 주간 상자', page => clickView(page, 'meetings'), '#meetingsView .report-week-label', '10.5~10.11', 0],
  ['주간 보고', page => clickView(page, 'weekly'), '[data-journal-title]', '10.5~10.11', 0],
];
for (const size of SIZES) test(`② 기간은 어디서나 '10.5~10.11' (${size[0]})`, async ({page}) => {
  await start(page, size);
  for (const [name, open, sel, text, min] of SPANS) {
    if (size[0] < min) continue; // 폰·폴드 달력은 달 이름만 보인다
    await open(page); await expect(page.locator(sel).first(), name).toHaveText(text);
  }
});

// ③④ 화면의 만드는 단추: 이름, 여는 법, 단추, PC에 보일 글자.
const NEWS = [
  ['달력', page => clickView(page, 'calendar'), '#newEventBtn', '+ 일정 등록'],
  ['일기', page => clickView(page, 'diary'), '#newDiaryBtn', '+ 일기'],
  ['노트', page => chooseBasketKind(page, 'note'), '#basketView [data-note-new]', '+ 새 노트'],
  ['저장한 글', page => clickView(page, 'reading'), '[data-rd-add]', '+ 글 추가'],
  ['업무 자료', page => clickView(page, 'library'), '#newDocumentBtn', '+ 자료 등록'],
  ['사업 관리', page => clickView(page, 'meetings'), '#newMeetingBtn', '+ 사업 보고'],
  ['사업영역 관리', page => clickView(page, 'projects'), '#newProjectBtn', '+ 사업영역'],
  ['옷장', go('wardrobe'), '#wardrobeView [data-lw-new]', '+ 새 옷'],
  ['식물', go('plants'), '#plantsView [data-lw-new]', '+ 새 식물'],
  ['경조사', go('occasions'), '#occasionsView [data-occ="add"]', '+ 새 경조사'],
  ['준비', go('goals'), '#goalsView [data-gl-new]', '+ 새 목표'],
];
for (const size of SIZES) test(`③④ 만드는 단추는 모든 화면에서 같은 모양·자리 (${size[0]})`, async ({page}) => {
  await start(page, size);
  const phone = size[0] <= 760, looks = [];
  for (const [name, open, sel, text] of NEWS) await test.step(name, async () => {
    await open(page);
    const button = page.locator(sel).first(); await expect(button).toBeVisible(); await expect(button).toHaveText(text);
    if (phone) await expect.poll(() => button.evaluate(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }), {message: `${name}: 다른 것에 덮이지 않는다`}).toBe(true);
    let got;
    await expect.poll(async () => { got = await button.evaluate((el, phone) => {
      if (!el.isConnected) return null; // 목록이 막 다시 그려진 순간이면 새 단추로 다시 잰다
      const c = getComputedStyle(el), r = el.getBoundingClientRect();
      const head = document.querySelector('#appView > .mobile-shell-header'), dock = [...document.querySelectorAll('#appView :is(.orgbiz-tabs,.rd-bar,.menu-sub-tabs-dock)')].find(e => e.checkVisibility()), tabs = document.querySelector('.mobile-tabs');
      const pad = el.closest('.view-panel') || document.querySelector('#appView > .view-panel:not(.hidden)'), after = parseFloat(getComputedStyle(pad, '::after').height) || 0;
      return {look: [c.height, c.position, c.backgroundColor, c.color, c.borderTopWidth, c.borderTopColor, c.borderTopLeftRadius, c.fontSize, c.fontWeight, c.boxShadow, ...(phone ? [r.right, r.bottom, r.width].map(Math.round) : [])].join('|'), fill: c.backgroundColor === c.color,
        off: phone ? 0 : Math.max(0, ...[...el.parentElement.children].filter(e => e !== el && e.checkVisibility() && e.offsetHeight).map(e => { const b = e.getBoundingClientRect(); return Math.abs(b.top + b.height / 2 - r.top - r.height / 2); })),
        above: phone ? Math.round((dock || tabs).getBoundingClientRect().top - r.bottom) : 0, room: phone ? Math.max(parseFloat(getComputedStyle(el.closest('#areaWindow')?.querySelector('.area-window-body') || pad).paddingBottom), after) : 0,
        heads: phone ? [...head.querySelectorAll('button')].filter(b => b.checkVisibility() && getComputedStyle(b).position !== 'fixed' && /^\s*[+＋]/.test(b.textContent)).length : 0};
    }, phone); return !!got; }).toBe(true);
    looks.push(got.look); expect(got.off, `${name}: 같은 줄 가운데`).toBeLessThanOrEqual(2);
    if (phone) { expect(got.above, `${name}: 하단바·전환 줄 위`).toBeGreaterThan(0); expect(got.heads, `${name}: 머리 줄 +`).toBe(0); expect(got.room, `${name}: 끝까지 내리면 마지막 줄이 [+] 위에 오게 비운 몫`).toBeGreaterThanOrEqual(64); }
  });
  expect([...new Set(looks)]).toHaveLength(1);
});
test('④ 폰: 끝까지 내리면 마지막 줄이 [+] 위에 있다 (412)', async ({page}) => {
  await start(page, [412, 915]); await clickView(page, 'calendar');
  await expect(page.locator('#calendarList .clv-more')).toBeVisible();
  // 끝에 닿으면 다음 14일이 저절로 붙으므로 잴 때마다 다시 끝까지 내린다.
  await expect.poll(() => page.evaluate(() => { document.scrollingElement.scrollTo(0, 1e6); return document.querySelector('#newEventBtn').getBoundingClientRect().top - document.querySelector('#calendarList .clv-more').getBoundingClientRect().bottom; })).toBeGreaterThanOrEqual(0);
});

// ⑤ 펼친 폴드 왼쪽 메뉴
test('⑤ 펼친 폴드 880: 묶음만 보이고 누르면 그 아래가 펼쳐진다 — 화면은 그대로, 지금 묶음은 늘 펼침', async ({page}) => {
  await start(page, [880, 900]);
  const nav = page.locator('#appView > .app-nav'), head = id => nav.locator(`.nav-btn[data-menu-id="${id}"]`), box = id => nav.locator(`[data-nav-sub="${id}"]`), now = () => page.evaluate(() => window.KPTURouter.current);
  const groups = ['note', 'calendar', 'team', 'files', 'life'];
  for (const id of groups) { await expect(head(id)).toBeVisible(); await expect(box(id)).toBeHidden(); await expect(head(id)).toHaveAttribute('aria-expanded', 'false'); }
  await head('files').click(); await expect(box('files')).toBeVisible(); await expect(head('files')).toHaveAttribute('aria-expanded', 'true'); expect(await now()).toBe('home');
  await head('life').click(); await expect(box('life')).toBeVisible(); await expect(box('files')).toBeHidden(); expect(await now()).toBe('home');
  await head('life').click(); await expect(box('life')).toBeHidden();
  await head('calendar').click(); await box('calendar').getByText('할 일').click(); await expect.poll(now).toBe('tasks');
  await expect(box('calendar')).toBeVisible(); await expect(box('calendar').locator('[aria-current]')).toHaveText('할 일');
  await head('team').click(); await expect(box('team')).toBeVisible(); await expect(box('calendar')).toBeVisible(); expect(await now()).toBe('tasks');
  await head('calendar').click(); await expect(box('calendar')).toBeVisible(); expect(await now()).toBe('tasks');
  await box('team').locator('.nav-sub-btn').first().click(); await expect.poll(now).toBe('team'); await expect(box('calendar')).toBeHidden(); await expect(box('team')).toBeVisible();
  const sizes = await nav.locator('.nav-label').evaluateAll(els => [...new Set(els.filter(e => e.checkVisibility()).map(e => getComputedStyle(e).fontSize))]); expect(sizes).toEqual(['11px']);
});
test('⑤ 열 때 한 번에 최종 모양: 할 일 주소로 열면 처음 보이는 순간부터 [일정]만 펼쳐져 있다', async ({page}) => {
  await page.setViewportSize({width: 880, height: 900}); await finger(page);
  await page.addInitScript(() => { window.__nav = new Set(); const look = () => { const app = document.querySelector('#appView.kptu-ui-ready:not(.hidden)'); if (app) window.__nav.add([...app.querySelectorAll('.app-nav > .nav-sub')].filter(e => e.checkVisibility()).map(e => e.dataset.navSub).join()); requestAnimationFrame(look); }; requestAnimationFrame(look); });
  await openHome(page, {query: '?view=tasks'}); await expect(page.locator('#tasksView')).toBeVisible();
  await expect(page.locator('#gtTaskBody .gt-row').first()).toBeVisible();
  // 모양은 그림 한 장마다 적힌다: 첫 장이 적힌 뒤에 본다. 적힌 것은 지워지지 않으니 잘못된 첫 모양이 있었으면 그대로 떨어진다.
  await page.waitForFunction(() => window.__nav.size > 0);
  expect(await page.evaluate(() => [...window.__nav])).toEqual(['calendar']);
});
