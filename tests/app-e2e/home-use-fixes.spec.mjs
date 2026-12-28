import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// 주간 사용 점검(2026-12-27, 홈) #1·#2·#3·#4·#5·#11. 가짜 서버·가짜 자료(home-entry.mjs)만 쓴다.
const SIZES = [[1280, 800], [412, 915]];
const root = '#journalRoot';
const taskLine = page => page.locator(`${root} [data-journal-tasks] [data-journal-task="today"] .journal-item-open`);
const eventLine = page => page.locator(`${root} [data-journal-schedule] .journal-event-open`, { hasText: '오전 일정' });
const view = page => page.evaluate(() => window.KPTURouter.current);
const quiet = async page => { await expect(page.locator(`${root}[data-journal-refreshing]`)).toHaveCount(0); await expect(page.locator(`${root} [data-journal-day] [data-wait]`)).toHaveCount(0); };
async function open(page, [width, height], opt) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const home = await openHome(page, opt);
  await expect(taskLine(page)).toBeVisible(); await expect(eventLine(page)).toBeVisible(); await quiet(page);
  return { errors, home };
}
// 화면이 줄을 새로 그렸는지 알아보게 지금 줄에 표시를 남긴다.
const mark = line => line.evaluate(el => { el.dataset.oldLine = '1'; });

for (const size of SIZES) {
  const w = size[0];
  test(`${w}: 홈 할 일 누르기 = 홈 위에 창만, Esc·×·뒤로가기로 닫으면 홈 그대로·초점은 그 줄`, async ({ page }) => {
    const { errors } = await open(page, size);
    const modal = page.locator('#gtTaskModal');
    for (const how of ['esc', 'x', 'back']) {
      await taskLine(page).click();
      await expect(modal).toBeVisible(); await expect(page.locator('#gtEditTitle')).toHaveValue('오늘 항목');
      expect(await view(page)).toBe('home'); await expect(page.locator('#homeView')).toBeVisible();
      expect(new URL(page.url()).search).not.toMatch(/view=tasks|task=/);
      if (how === 'esc') await page.keyboard.press('Escape'); else if (how === 'x') await modal.locator('[data-gt-close]').click(); else await page.goBack();
      await expect(modal).toBeHidden();
      await expect(taskLine(page), how).toBeFocused();
      expect(await view(page)).toBe('home');
    }
    expect(errors).toEqual([]);
  });

  test(`${w}: 할 일 창에서 고쳐 줄이 다시 그려져도 초점은 같은 할 일 줄`, async ({ page }) => {
    await open(page, size);
    await taskLine(page).click(); await expect(page.locator('#gtTaskModal')).toBeVisible();
    await mark(taskLine(page));
    await page.keyboard.press('Escape'); await expect(page.locator('#gtTaskModal')).toBeHidden(); await expect(taskLine(page)).toBeFocused();
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed')));
    await expect(page.locator(`${root} [data-old-line]`)).toHaveCount(0);
    await expect(taskLine(page)).toBeFocused();
    // 사람이 초점을 옮긴 뒤에는 다시 그려도 끌고 오지 않는다.
    await page.locator('#journalLineInput').focus();
    await mark(taskLine(page));
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:google-tasks-changed')));
    await expect(page.locator(`${root} [data-old-line]`)).toHaveCount(0);
    await expect(page.locator('#journalLineInput')).toBeFocused();
  });

  test(`${w}: 홈 일정 창을 Esc·×로 닫으면 줄을 새로 그려도 초점이 같은 일정 줄`, async ({ page }) => {
    await open(page, size);
    for (const how of ['esc', 'x']) {
      await mark(eventLine(page));
      await eventLine(page).click();
      await expect(page.locator('#ciGoogleModal')).toBeVisible();
      if (how === 'esc') await page.keyboard.press('Escape'); else await page.locator('#ciGoogleClose').click();
      await expect(page.locator('#ciGoogleModal')).toBeHidden();
      await expect(page.locator(`${root} [data-old-line]`)).toHaveCount(0); await quiet(page);
      await expect(eventLine(page), how).toBeFocused();
      expect(await view(page)).toBe('home');
    }
  });

  test(`${w}: 입력칸 이름은 오늘이면 '오늘 한 줄', 다른 날이면 '그날 한 줄'`, async ({ page }) => {
    await open(page, size);
    const input = page.locator('#journalLineInput');
    await expect(input).toHaveAccessibleName('오늘 한 줄');
    await page.locator(`${root} [data-journal-days] button`).filter({ hasText: '8' }).first().click();
    await expect(input).toHaveAccessibleName('그날 한 줄');
    await page.locator(`${root} [data-journal-today]`).click();
    await expect(input).toHaveAccessibleName('오늘 한 줄');
  });

  test(`${w}: 끝냄 알림은 날짜 줄을 가리지 않는다`, async ({ page }) => {
    await open(page, size);
    await page.locator(`${root} [data-journal-tasks] [data-journal-task="today"] .journal-check`).click();
    const notice = page.locator('.kptu-undo-notice:visible, .kptu-notice:visible').first();
    await expect(notice).toContainText('끝냈어요');
    const n = await notice.boundingBox(), days = await page.locator(`${root} .journal-week-nav`).boundingBox();
    expect(n.y).toBeGreaterThanOrEqual(days.y + days.height);
    expect(n.y + n.height).toBeLessThanOrEqual(size[1] / 2);
  });

  test(`${w}: 할 일을 끝내고 되돌려도 AI 고르기는 방문에 한 번(재료가 바뀌어도 다시 묻지 않음)`, async ({ page }) => {
    const asks = [];
    page.on('request', r => { if (r.url().includes('/functions/v1/ai-assist') && r.postDataJSON()?.kind === 'home_day_picks') asks.push(r.postDataJSON()); });
    await open(page, size);
    await expect.poll(() => asks.length, { timeout: 10000 }).toBe(1); // 홈에 2초 머문 뒤 저절로 — 할 일을 건드리지 않아도 나간다
    await page.locator(`${root} [data-journal-tasks] [data-journal-task="today"] .journal-check`).click();
    await expect(page.locator(`${root} [data-journal-done-tasks] [data-journal-task="today"]`)).toBeVisible();
    await page.getByRole('button', { name: '되돌리기' }).click();
    await expect(taskLine(page)).toBeVisible();
    // 머무는 2초는 방문에 한 번뿐이라, 다시 묻는다면 다시 그린 바로 뒤에 나간다.
    await quiet(page); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
    expect(asks.length).toBe(1);
  });
}

test('1280: 할 일이 하나뿐인 칸의 빈 곳·제목 우클릭은 그 할 일 메뉴가 아니다, 줄 우클릭은 그대로', async ({ page }) => {
  await open(page, SIZES[0]);
  const row = page.locator(`${root} [data-journal-tasks] li[data-journal-task="today"]`), menu = page.locator('#journalTaskMenu');
  const box = await page.locator(`${root} [data-journal-tasks]`).boundingBox(), r = await row.boundingBox();
  expect(box.y + box.height - (r.y + r.height)).toBeGreaterThan(30); // 줄 아래 빈 자리가 있어야 이 시험이 뜻이 있다
  await page.mouse.click(r.x + 60, r.y + r.height + 20, { button: 'right' });
  await expect(menu).toBeHidden();
  await page.mouse.click(box.x + box.width / 2, box.y + 10, { button: 'right' });
  await expect(menu).toBeHidden();
  await page.mouse.click(r.x + r.width / 2, r.y + r.height / 2, { button: 'right' });
  await expect(menu).toBeVisible(); await expect(menu.getByText('삭제', { exact: true })).toBeVisible();
});

// 공용 규칙(context-menu.js): 줄 모양마다 '줄이 하나뿐인 목록'의 빈 곳은 줄 메뉴가 아니고, 화면 머리 ⋯(screen)가 있으면 그것이 뜬다.
test('1280: 공용 — 줄이 하나뿐인 목록의 빈 곳은 줄 메뉴를 고르지 않고 화면 메뉴로 간다', async ({ page }) => {
  await open(page, SIZES[0]);
  const kinds = ['li', 'article', 'div.gt-row', 'div.wd-row', 'div.wd-doc-row', 'div.wd-stage-hrow', 'div.basket-link-record', 'div.ps3-rec', 'div.ps3-restore-line', 'div.bg-row', 'div.nh-row', 'div.sl-row', 'div.lp-item', 'div.feed-callrow',
    'div.basket-file', 'div.photo-fold-tile', 'div.photos-album', 'div.nnm-sv', 'div[data-fr-row]', 'div[data-ctx-row]', 'div[data-task-inline-row]'];
  const out = await page.evaluate(kinds => kinds.map(kind => {
    const [, tag, cls = '', attr = ''] = kind.match(/^(\w+)(?:\.([\w-]+))?(?:\[([\w-]+)\])?$/);
    document.querySelector('#ctxProbe')?.remove();
    document.body.insertAdjacentHTML('beforeend', `<section id="ctxProbe" class="view-panel" style="display:block;position:fixed;inset:0;z-index:99999;background:#fff">
      <button id="scr" type="button" data-ctx="screen">⋯</button><div><h4 id="head">목록</h4><div id="list" style="padding:0 0 60px"><${tag} ${cls ? `class="${cls}"` : ''} ${attr}><span id="text">줄</span><button id="more" type="button" style="display:inline-block;opacity:1">⋯</button></${tag}></div></div></section>`);
    const hit = []; for (const id of ['scr', 'more']) document.getElementById(id).addEventListener('click', () => hit.push(id));
    for (const id of ['list', 'head', 'text']) document.getElementById(id).dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: 30, clientY: 30 }));
    return `${kind}: ${hit.join(',')}`;
  }), kinds);
  expect(out).toEqual(kinds.map(k => `${k}: scr,scr,more`));
});

// 홈 첫 누름(journal-open.js를 떼어 낸 뒤): 앱이 보인 뒤 파일을 미리 받아 두고, 줄을 누르는 순간(손을 떼기 전) 실행까지 끝내 둔다.
for (const size of SIZES) test(`${size[0]}: 원본 여는 파일은 누르기 전에 받아 두고, 누르는 순간 준비된다`, async ({ page }) => {
  const asked = []; page.on('request', r => { const m = new URL(r.url()).pathname.match(/\/app\/(journal-open|google-tasks)\.js$/); if (m) asked.push(m[1]); });
  await open(page, size);
  await expect.poll(() => asked.includes('journal-open')).toBe(true);
  const b = await taskLine(page).boundingBox();
  await page.mouse.move(b.x + 20, b.y + b.height / 2); await page.mouse.down();
  await expect.poll(() => asked.includes('google-tasks')).toBe(true);
  await expect(page.locator('#gtTaskModal')).toBeHidden(); // 아직 손을 떼지 않았다
  await page.mouse.up();
  await expect(page.locator('#gtTaskModal')).toBeVisible();
  expect(asked.filter(n => n === 'journal-open')).toHaveLength(1);
});

// 할 일 화면에 들어간 적이 없어도 홈 위 창에서 첨부를 보고 붙일 수 있다(전에는 할 일 화면이 첨부 목록을 읽은 뒤에만 나왔다). 답이 늦게 와도 아래 칸은 밀리지 않는다.
for (const size of SIZES) test(`${size[0]}: 홈에서 연 할 일 창에도 첨부 파일과 [파일 붙이기]가 있고, 늦게 와도 기한 칸이 밀리지 않는다`, async ({ page }) => {
  let send; const wait = new Promise(done => { send = done; }), reads = [];
  const files = [{ google_task_id: 'today', drive_file_id: 'drv1', file_name: '가상 자료.txt', size_bytes: 3 }];
  let rows = [];
  await open(page, size, { beforeLoad: () => page.route(u => u.pathname === '/rest/v1/app_task_attachments', async r => {
    const q = new URL(r.request().url()).searchParams.get('google_task_id') || ''; if (!q) return r.fulfill({ json: [] });
    reads.push(q); await wait; return r.fulfill({ json: q.includes('today') ? rows : [] });
  }) });
  const modal = page.locator('#gtTaskModal'), add = modal.locator('[data-gt-att-add]'), due = modal.locator('#gtEditDue');
  await taskLine(page).click(); await expect(modal).toBeVisible(); await expect.poll(() => reads).toEqual(['in.(today)']);
  await expect(add).toBeHidden(); const top = () => due.evaluate(el => Math.round(el.getBoundingClientRect().top - el.closest('.modal-card').getBoundingClientRect().top)), was = await top();
  send(); await expect(add).toBeVisible(); await expect(add).toBeEnabled(); expect(await top()).toBe(was);
  await page.keyboard.press('Escape'); await expect(modal).toBeHidden();
  rows = files; await taskLine(page).click(); await expect(modal.locator('[data-gt-att-id="drv1"]')).toContainText('가상 자료.txt'); await expect(add).toBeVisible();
});

// 앱을 켜자마자 누름: 할 일 프로그램이 아직 안 왔어도 첫 누름을 버리지 않는다(바로 체크하고, 오면 저장하고 알린다).
for (const size of SIZES) test(`${size[0]}: 할 일 프로그램이 늦게 와도 동그라미 첫 누름 한 번으로 끝난다`, async ({ page }) => {
  let send; const wait = new Promise(done => { send = done; }), toggles = [];
  page.on('request', r => { if (r.url().includes('/functions/v1/google-tasks') && r.postDataJSON()?.action === 'toggle') toggles.push(r.postDataJSON().task_id); });
  await open(page, size, { beforeLoad: () => page.route(u => u.pathname.endsWith('/app/google-tasks.js'), async r => { await wait; return r.fallback(); }) });
  expect(await page.evaluate(() => !!window.KPTUGoogleTasks)).toBe(false);
  await page.locator(`${root} [data-journal-tasks] [data-journal-task="today"] .journal-check`).click();
  await expect(page.locator(`${root} [data-journal-done-tasks] [data-journal-task="today"]`)).toBeVisible(); expect(toggles).toEqual([]);
  send(); await expect(page.locator('.kptu-undo-notice:visible, .kptu-notice:visible').first()).toContainText('끝냈어요');
  expect(toggles).toEqual(['today']);
});
