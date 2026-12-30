import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { farSession } from './helpers/habit-view-fixture.mjs';
import { goalFixture, goalServer, GOAL_NOW, GOAL_FEATURES, U } from './helpers/goal-server.mjs';
import { mindServer } from './helpers/mind-server.mjs';
import { occasionServer } from './helpers/occasion-server.mjs';
import { repeatServer } from './helpers/repeat-server.mjs';

// GOALS-TAB(확정 docs/design/approved/goals-tab.md): 생활 › 준비 — 목록 → 한 장(지금 할 것 먼저, 단계는 세로 줄), 저장은 서버, 삭제는 휴지통,
// 판 번호로 덮어쓰기 막기, 전체 기능 작업공간 전용(없으면 메뉴·경로 없음). 가짜 서버·가짜 이름만. 오늘 = 2026-12-24(목) 10:00 KST.
const SIZES = [['폰 412', 412, 915], ['PC 1280', 1280, 900]];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const list = page => page.locator('#goalsView [data-lw-list]'), one = page => page.locator('#goalsView [data-lw-detail]');
const row = (page, n) => list(page).locator(`[data-gl-row="${U(n)}"]`);
const notice = page => page.locator('.kptu-notice:visible').last();
const sec = (page, name) => one(page).locator(`[data-gl-sec="${name}"]`);
const overflow = page => page.evaluate(() => Math.max(document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('#goalsView .gl-box, #goalsView .gl-list')].map(e => e.scrollWidth - e.clientWidth)));
async function open(page, width, height, opts = {}, query = '?view=goals') {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = goalServer(page, opts);
  await openHome(page, { menuLayout: null, query, now: GOAL_NOW, features: opts.features || GOAL_FEATURES, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  return { srv, errors };
}
const settle = async (page, srv, n) => expect.poll(() => srv.bodies().length).toBeGreaterThanOrEqual(n);

for (const [label, width, height] of SIZES) test.describe(label, () => {
  const phone = width < 761;
  test('열기: 생활 하위 줄에 [준비], 목록은 하는 중 둘 + 접힌 묶음, 다음 날짜는 공식 자료에서, 가로 넘침 없음', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await expect.poll(() => view(page)).toBe('goals');
    await expect(list(page).locator('.gl-list').first().locator('[data-gl-row]')).toHaveCount(2);
    await expect(row(page, 1).locator('.gl-nm')).toHaveText('가상 자격시험');
    await expect(row(page, 1).locator('.gl-mt')).toHaveText('단계 3/6 양성기관 교육 · 이번 주 교육 8시간 듣기');
    await expect(row(page, 1).locator('.gl-dd')).toHaveText('D-111/4(월)'); // D-11 + 1/4(월): 1차 접수 시작(공식 자료 파일)
    await expect(row(page, 2).locator('.gl-dd')).toContainText('D-4'); // 지금 단계(이력서·경력 정리) 끝 12/28
    await expect(list(page).locator('[data-gl-fold="paused"] summary')).toHaveText('쉬는 목표 1');
    await expect(list(page).locator('[data-gl-fold="done"] summary')).toHaveText('끝낸 목표 1');
    await expect(list(page).locator('[data-gl-fold="trash"]')).toHaveCount(0);
    const tab = phone ? page.locator('.menu-sub-tabs, [data-menu-sub-tabs]').locator('text=준비').first() : page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn', { hasText: '준비' });
    await expect(tab).toBeVisible();
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    // 빨강·경고·연속·밀림 글자가 없다.
    await expect(list(page)).not.toContainText(/밀림|연속|늦었/);
    expect(srv.bodies()).toEqual([]); expect(errors).toEqual([]);
  });

  test('한 장: 다음 날짜 → 지금 할 것 → 단계(세로 줄) 순서, 확인 못 한 날짜는 공고 확인, 점검·진도는 서버에 저장되고 새로 고침 뒤에도 그대로', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await row(page, 1).locator('[data-gl-open]').click();
    await expect(one(page).locator('.gl-hero')).toHaveText('D-111차 원서·시험 접수 시작 · 1/4(월)');
    expect(await one(page).locator('[data-gl-sec]').evaluateAll(els => els.map(e => e.dataset.glSec))).toEqual(['now', 'steps', 'check', 'prog', 'links']);
    await expect(sec(page, 'now').locator('.gl-ln')).toHaveCount(3);
    await expect(sec(page, 'now').locator('[data-gl-now-add]')).toHaveCount(0); // 셋이 차면 [＋ 추가] 없음
    const steps = sec(page, 'steps').locator('.gl-st');
    await expect(steps).toHaveCount(6);
    expect(await steps.evaluateAll(els => els.map(e => e.className.replace('gl-st is-', '')))).toEqual(['done', 'done', 'now', 'next', 'next', 'next']);
    await expect(steps.nth(3)).toContainText('접수1.4~1.8'); await expect(steps.nth(3)).toContainText('시험2/27(토)');
    await expect(steps.nth(2).locator('.gl-dt')).toHaveText('교육 기간공고 확인'); await expect(steps.nth(5).locator('.gl-dt')).toHaveText('신청공고 확인');
    await expect(steps.nth(1).locator('.gl-dt').nth(1)).toHaveText('결과공고 확인');
    // 세로 줄: 단계가 위에서 아래로 한 줄씩.
    const tops = await steps.evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().top)));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops); expect(new Set(tops).size).toBe(6);
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 2/10');
    await sec(page, 'check').locator('[data-gl-check="1.2"]').click();
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 3/10');
    await expect(sec(page, 'prog').locator('[data-gl-pace]')).toContainText('한 주');
    await sec(page, 'prog').locator('[data-gl-prog="1.1"]').click();
    await expect(sec(page, 'prog').locator('.gl-pv').nth(1)).toHaveText('10 / 24단원');
    await expect(sec(page, 'prog').locator('.gl-sc tbody tr')).toHaveCount(2);
    await expect(sec(page, 'links').locator('.gl-ln')).toHaveCount(2); await expect(sec(page, 'links')).toContainText('가상 요점 정리');
    await expect.poll(() => srv.row(1).body.check[1].s).toBe(2); await expect.poll(() => srv.row(1).body.prog[1].done).toBe(10);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    // 서버에 보낸 내용에는 날짜 틀(공식 날짜)·할 일 제목 사본이 없다(틀은 앱 파일, 이은 것은 id만).
    for (const w of srv.bodies()) { expect(JSON.stringify(w.body)).not.toContain('2027-02-27'); expect(w.body.rev).toBeGreaterThan(1); }
    await page.reload();
    await expect(one(page).locator('.gl-name')).toHaveText('가상 자격시험', { timeout: 20000 }); // 주소(?goal=)로 같은 한 장(앱이 다시 뜨는 시간 포함)
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 3/10'); await expect(sec(page, 'prog').locator('.gl-pv').nth(1)).toHaveText('10 / 24단원');
    expect(errors).toEqual([]);
  });

  test('계획보다 늦어도 한 줄 글자뿐: [남은 날에 다시 나누기] → 뒤 글자가 없어지고 되돌리기', async ({ page }) => {
    const { srv } = await open(page, width, height);
    await row(page, 2).locator('[data-gl-open]').click();
    expect(await one(page).locator('[data-gl-sec]').evaluateAll(els => els.map(e => e.dataset.glSec))).toEqual(['now', 'steps', 'apps', 'docs', 'check', 'prog', 'links']);
    const pace = sec(page, 'prog').locator('[data-gl-pace]');
    await expect(pace).toContainText('계획보다'); await expect(pace).toContainText('뒤');
    expect(await sec(page, 'prog').locator('.gl-late').evaluate(el => getComputedStyle(el).color)).toBe(await sec(page, 'prog').locator('.gl-pv').first().evaluate(el => getComputedStyle(el).color)); // 보통 회색 글자
    await sec(page, 'prog').locator('[data-gl-replan]').click();
    await expect(pace).not.toContainText('뒤'); await expect(sec(page, 'prog').locator('[data-gl-replan]')).toHaveCount(0);
    await expect(notice(page)).toContainText('다시 나눴어요');
    await expect.poll(() => srv.row(2).body.plan.from).toBe('2026-12-24');
    await notice(page).getByRole('button', { name: '되돌리기' }).click();
    await expect(pace).toContainText('뒤'); await expect.poll(() => srv.row(2).body.plan.from).toBe('2026-12-01');
    // 지원한 곳: 줄 셋, 마감 남은 줄에만 D-며칠.
    await expect(sec(page, 'apps').locator('[data-gl-app]')).toHaveCount(3);
    await sec(page, 'docs').locator('[data-gl-doc="0"]').click(); await expect(sec(page, 'docs').locator('.gl-ln').first()).toContainText('4판');
  });

  test('새 목표: 이름이 비면 [저장]이 흐리고, 저장하면 서버에 만들어져 한 장이 열린다(틀 날짜는 서버로 가지 않음)', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await list(page).locator('[data-gl-new]').click();
    const sheet = page.locator('#goalNewSheet');
    await expect(sheet.locator('[data-gl-save]')).toBeDisabled();
    await expect(sheet.locator('[data-gl-if="tree"]')).toBeVisible();
    await sheet.locator('[data-gl-chips="start"] [data-gl-chip="exam"]').click();
    await sheet.locator('input[name="name"]').fill('가상 새 시험');
    await expect(sheet.locator('[data-gl-save]')).toBeEnabled();
    const box = await sheet.locator('[data-gl-save]').boundingBox(); expect(box.y + box.height).toBeLessThanOrEqual(height); // [저장]이 하단바에 가리지 않고 화면 안
    await sheet.locator('[data-gl-save]').click();
    await expect(one(page).locator('.gl-name')).toHaveText('가상 새 시험');
    const post = srv.bodies().find(w => w.method === 'POST').body;
    expect(post).toMatchObject({ name: '가상 새 시험', template: 'exam', preset: 'tree_doctor', status: 'active' }); expect(post.body.start).toBe('exam');
    expect(JSON.stringify(post)).not.toMatch(/2027-0[1-9]/); // 공식 날짜를 복사해 보내지 않는다
    expect(Object.keys(post).sort()).toEqual(['body', 'name', 'preset', 'status', 'template', 'workspace_id']);
    await expect(sec(page, 'steps').locator('.gl-st.is-now .gl-sn')).toHaveText('1차 원서·시험'); // 시험만 남음 = 4단계가 지금
    await expect(sec(page, 'prog').locator('.gl-pv').first()).toHaveText('150 / 150시간');
    // 빈 틀도 만든다.
    if (phone) await one(page).locator('[data-gl-back]').click();
    await list(page).locator('[data-gl-new]').click();
    await page.locator('#goalNewSheet [data-gl-chips="tpl"] [data-gl-chip="blank"]').click();
    await expect(page.locator('#goalNewSheet [data-gl-if="exam"]')).toBeHidden();
    await page.locator('#goalNewSheet input[name="name"]').fill('가상 빈 목표'); await page.locator('#goalNewSheet input[name="name"]').press('Enter');
    await expect(one(page).locator('.gl-name')).toHaveText('가상 빈 목표');
    await expect(sec(page, 'steps').locator('.gl-dt')).toHaveText('날짜 없음');
    expect(srv.s.rows).toHaveLength(6); expect(errors).toEqual([]);
  });

  test('삭제는 휴지통: 알림 [되돌리기]로 돌아오고, 영구 삭제는 휴지통에서만', async ({ page }) => {
    const { srv } = await open(page, width, height);
    await row(page, 2).locator('[data-gl-open]').click();
    await one(page).locator('[data-gl-more]').click();
    await page.locator('#rowMenu [data-row-item="trash"]').click();
    await expect(notice(page)).toContainText('휴지통으로 옮겼어요');
    await expect(list(page).locator('[data-gl-fold="trash"] summary')).toHaveText('휴지통 1');
    await expect.poll(() => !!srv.row(2).deleted_at).toBe(true);
    expect(srv.bodies().filter(w => w.method === 'DELETE')).toEqual([]); // 지우기 요청은 가지 않는다
    await notice(page).getByRole('button', { name: '되돌리기' }).click();
    await expect(list(page).locator('[data-gl-fold="trash"]')).toHaveCount(0); await expect(row(page, 2)).toBeVisible();
    await expect.poll(() => srv.row(2).deleted_at).toBe(null);
    // 다시 휴지통으로 → 휴지통 묶음에서 영구 삭제(확인 뒤).
    await row(page, 2).locator('[data-gl-open]').click(); await one(page).locator('[data-gl-more]').click(); await page.locator('#rowMenu [data-row-item="trash"]').click();
    await expect.poll(() => !!srv.row(2).deleted_at).toBe(true);
    await list(page).locator('[data-gl-fold="trash"] summary').click();
    await list(page).locator(`[data-gl-purge="${U(2)}"]`).click();
    await page.getByRole('alertdialog').getByRole('button', { name: '영구 삭제' }).click(); // 확인 창의 단추(창이 뜬 뒤에 누른다)
    await expect(list(page).locator('[data-gl-fold="trash"]')).toHaveCount(0);
    await expect.poll(() => srv.row(2)).toBeUndefined();
    expect(srv.row(1).name).toBe('가상 자격시험');
  });

  test('쉬기·끝냄·다시 시작과 이름 바꾸기는 ⋯ 메뉴에서, 각각 서버에 저장', async ({ page }) => {
    const { srv } = await open(page, width, height);
    await row(page, 1).locator('[data-gl-open]').click();
    await one(page).locator('[data-gl-more]').click();
    await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['이름 바꾸기', '쉬기', '끝냄', '삭제']);
    await page.locator('#rowMenu [data-row-item="pause"]').click();
    await expect(one(page).locator('.gl-tag')).toHaveText('쉬는 중'); await expect(list(page).locator('[data-gl-fold="paused"] summary')).toHaveText('쉬는 목표 2');
    await expect.poll(() => srv.row(1).status).toBe('paused');
    await notice(page).getByRole('button', { name: '되돌리기' }).click();
    await expect.poll(() => srv.row(1).status).toBe('active'); await expect(one(page).locator('.gl-tag')).toHaveCount(0);
    await one(page).locator('[data-gl-more]').click(); await page.locator('#rowMenu [data-row-item="finish"]').click();
    await expect.poll(() => srv.row(1).status).toBe('done'); expect(srv.row(1).body.doneAt).toBe('2026-12-24');
    await one(page).locator('[data-gl-more]').click();
    await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['이름 바꾸기', '다시 시작', '삭제']);
  });

  test('다른 기기가 먼저 고쳤으면 덮어쓰지 않고 다시 불러온다', async ({ page }) => {
    const { srv } = await open(page, width, height);
    await row(page, 1).locator('[data-gl-open]').click();
    // 다른 기기에서 이름을 바꿈(판 2).
    Object.assign(srv.row(1), { name: '다른 기기에서 바꾼 이름', rev: 2 });
    await sec(page, 'check').locator('[data-gl-check="1.2"]').click();
    await expect(notice(page)).toContainText('다른 기기에서 바뀌어 다시 불러왔어요');
    await expect(one(page).locator('.gl-name')).toHaveText('다른 기기에서 바꾼 이름');
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 2/10'); // 내 고침은 들어가지 않았다
    expect(srv.row(1).body.check[1].s).toBe(0); expect(srv.row(1).rev).toBe(2);
    // 내가 고친 것은 버려지지 않는다: 알림 [내 것으로 저장]을 누르면 그 위에 저장된다(이름은 다른 기기 것 그대로).
    await notice(page).getByRole('button', { name: '내 것으로 저장' }).click();
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 3/10');
    await expect.poll(() => srv.row(1).body.check[1].s).toBe(2);
    expect(srv.row(1).name).toBe('다른 기기에서 바꾼 이름');
  });

  test('저장이 실패하면 고친 것을 그대로 두고 [저장 안 됨] · [다시 저장], 로그인 이어 가기 알림에도 남는다', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await row(page, 1).locator('[data-gl-open]').click();
    srv.s.fail = true;
    await sec(page, 'check').locator('[data-gl-check="1.2"]').click();
    await expect(notice(page)).toContainText('저장하지 못했어요');
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 3/10');
    await expect(one(page).locator('[data-gl-unsent]')).toContainText('저장 안 됨');
    expect(srv.row(1).body.check[1].s).toBe(0);
    const reads = srv.s.reads;
    await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:session-changed', { detail: { session: window.KPTURuntime.session.read() } })));
    await expect(one(page).locator('[data-gl-unsent]')).toBeVisible(); expect(srv.s.reads).toBe(reads);
    expect(await overflow(page)).toBeLessThanOrEqual(1);
    await one(page).locator('[data-gl-resend]').click();
    await expect(one(page).locator('[data-gl-unsent]')).toHaveCount(0);
    await expect.poll(() => srv.row(1).body.check[1].s).toBe(2);
    expect(errors).toEqual([]);
  });

  test('저장하는 동안 다른 화면에 다녀와도 고친 것이 옛 값으로 덮이지 않고, 되돌리기는 그 칸만 되돌린다', async ({ page }) => {
    const { srv, errors } = await open(page, width, height);
    await row(page, 1).locator('[data-gl-open]').click();
    let go; srv.s.hold = new Promise(r => { go = r; });
    await sec(page, 'check').locator('[data-gl-check="1.2"]').click();
    await expect.poll(() => srv.bodies().length).toBe(1);
    const reads = srv.s.reads;
    await page.evaluate(() => window.KPTURouter.go('mind')); await expect.poll(() => view(page)).not.toBe('goals');
    await page.evaluate(() => window.KPTURouter.go('goals')); await expect.poll(() => view(page)).toBe('goals');
    await expect.poll(() => srv.s.reads).toBeGreaterThan(reads); // 저장 전 값을 읽었다
    srv.s.hold = null; go();
    await expect.poll(() => srv.row(1).body.check[1].s).toBe(2);
    if (!await one(page).locator('.gl-name').isVisible()) await row(page, 1).locator('[data-gl-open]').click();
    await expect(sec(page, 'check').locator('.gl-h')).toHaveText('점검 3/10');
    // 했음 표시 → 다른 칸 고침 → 되돌리기: 표시만 풀리고 다른 칸은 남는다.
    await sec(page, 'now').locator('[data-gl-now-done="0"]').click();
    await expect(notice(page)).toContainText('했음으로 표시했어요');
    await sec(page, 'prog').locator('[data-gl-prog="1.1"]').click();
    await notice(page).getByRole('button', { name: '되돌리기' }).click();
    await expect(sec(page, 'now').locator('.gl-ln').first().locator('.gl-ck')).toHaveAttribute('aria-pressed', 'false');
    await expect(sec(page, 'prog').locator('.gl-pv').nth(1)).toHaveText('10 / 24단원');
    await expect.poll(() => [!!srv.row(1).body.now[0].done, srv.row(1).body.prog[1].done, srv.row(1).body.check[1].s]).toEqual([false, 10, 2]);
    expect(errors).toEqual([]);
  });

  test('새 목표를 만들지 못하면 쓰던 이름과 고른 것으로 창이 다시 열린다', async ({ page }) => {
    const { srv } = await open(page, width, height);
    await list(page).locator('[data-gl-new]').click();
    const sheet = page.locator('#goalNewSheet');
    await sheet.locator('[data-gl-chips="tpl"] [data-gl-chip="job"]').click();
    await sheet.locator('input[name="name"]').fill('가상 실패 목표');
    srv.s.fail = true;
    await sheet.locator('[data-gl-save]').click();
    await expect(notice(page)).toContainText('목표를 만들지 못했어요');
    await expect(sheet.locator('input[name="name"]')).toHaveValue('가상 실패 목표');
    await expect(sheet.locator('[data-gl-chips="tpl"] [data-gl-chip="job"]')).toHaveAttribute('aria-pressed', 'true');
    await sheet.locator('[data-gl-save]').click();
    await expect(one(page).locator('.gl-name')).toHaveText('가상 실패 목표');
  });

  test('[할 일로]: 있는 할 일 창을 열고, 저장된 할 일의 번호만 이어 둔다 · 끝냄은 Google 값을 보인다', async ({ page }) => {
    const { srv } = await open(page, width, height, { tasks: [] });
    await page.evaluate(() => { window.__opened = []; window.KPTUGoogleTasks = { ...(window.KPTUGoogleTasks || {}), openEditor: (task, opts) => { window.__opened.push({ title: opts.title, due: opts.due }); opts.onCreated('fake-task-1'); } }; });
    await row(page, 1).locator('[data-gl-open]').click();
    await sec(page, 'now').locator('[data-gl-to-task="1"]').click();
    expect(await page.evaluate(() => window.__opened)).toEqual([{ title: '1차 원서 접수', due: '2027-01-04' }]);
    await expect(sec(page, 'now').locator('.gl-ln').nth(1).locator('[data-gl-task-open]')).toHaveText('할 일에 있음 ↗');
    await expect.poll(() => srv.row(1).body.now[1].task).toEqual({ id: 'fake-task-1' });
    expect(Object.keys(srv.row(1).body.now[1]).sort()).toEqual(['due', 'id', 't', 'task']);
    // Google에서 끝낸 뒤 다시 열면 네모 칸이 찬다(이 칸의 값을 따로 저장하지 않는다).
    srv.s.tasks = [{ id: 'fake-task-1', title: '다른 제목', status: 'completed' }];
    const before = srv.bodies().length;
    await page.reload();
    await expect(sec(page, 'now').locator('.gl-ln').nth(1).locator('.gl-ck')).toHaveAttribute('aria-pressed', 'true', { timeout: 20000 });
    await expect(sec(page, 'now').locator('.gl-ln').nth(1)).toContainText('1차 원서 접수'); await expect(sec(page, 'now')).not.toContainText('다른 제목');
    expect(srv.bodies().length).toBe(before); expect(srv.s.taskReads).toBeGreaterThan(0);
  });

  test('전체 기능 허용이 없는 작업공간: 메뉴에 [준비]가 없고 주소로도 열리지 않으며 서버는 아무것도 주지 않는다', async ({ page }) => {
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    const { srv } = await open(page, width, height, { full: false, features: ['life'] });
    await expect.poll(() => view(page)).toBe('home');
    await expect(page.locator('#goalsView')).toHaveCount(0);
    await expect(page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn', { hasText: '준비' })).toHaveCount(0);
    expect(srv.s.reads).toBe(0); expect(srv.bodies()).toEqual([]);
  });
});

test('폰 412: 뒤로가기는 한 장 → 목록 → 이전 화면, 판이 먼저 닫힌다', async ({ page }) => {
  const { errors } = await open(page, 412, 915, {}, '?view=habits');
  await page.evaluate(() => window.KPTURouter.go('goals'));
  await expect(row(page, 1)).toBeVisible();
  await row(page, 1).locator('[data-gl-open]').click();
  await expect(one(page)).toBeVisible(); await expect(list(page)).toBeHidden();
  await sec(page, 'prog').locator('[data-gl-mock]').click();
  await expect(page.locator('#goalMockSheet')).toBeVisible();
  await page.goBack(); await expect(page.locator('#goalMockSheet')).toHaveCount(0); await expect(one(page)).toBeVisible();
  await page.goBack(); await expect(one(page)).toBeHidden(); await expect(row(page, 1)).toBeVisible();
  await page.goBack(); await expect.poll(() => view(page)).toBe('habits');
  expect(errors).toEqual([]);
});

test('공식 날짜 자료의 회차가 지나면 틀 날짜는 모두 공고 확인으로 돌아간다(사람이 정한 날짜는 그대로)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  const srv = goalServer(page);
  srv.row(1).body.dates = { 'lic.0': { a: '2027-10-20' } };
  await openHome(page, { menuLayout: null, query: '?view=goals', now: '2027-09-11T01:00:00Z', features: GOAL_FEATURES, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  await row(page, 1).locator('[data-gl-open]').click();
  const steps = sec(page, 'steps').locator('.gl-st');
  await expect(steps.nth(3).locator('.gl-dt')).toHaveText(['접수공고 확인', '시험공고 확인', '발표공고 확인']);
  await expect(steps.nth(5).locator('.gl-dt')).toHaveText('신청10/20(수)');
  await expect(one(page).locator('.gl-hero')).toContainText('자격증 신청');
});

// 생활 하위 줄이 여섯(습관·옷장·식물·휴식·경조사·준비)일 때: 폰 탭 줄은 글자가 잘리거나 겹치지 않고 화면 안에 다 들어오며, 좌우 밀기·뒤로가기가 한 칸씩,
// 폴드·PC 왼쪽 메뉴는 여섯 줄이고 창이 낮아 메뉴가 굴러갈 때도 지금 칸 줄이 보인다(공용 app-router.js 지금 칸 표시). 세 칸의 가짜 서버를 함께 쓴다.
async function openSix(page, width, height, v) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const servers = [repeatServer(page, {}), goalServer(page), mindServer(page), occasionServer(page)];
  await openHome(page, { menuLayout: null, query: `?view=${v}`, now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: async () => { for (const srv of servers) await srv.install(); await farSession(page); } });
  await expect.poll(() => view(page), { timeout: 20000 }).toBe(v);
  return errors;
}
const SIX = ['습관', '옷장', '식물', '일기', '휴식', '경조사', '준비', '공부']; // LIFE-일기(요청 5219번): 일기 포함, 돌아보기는 읽을 거리(P11)
for (const [width, height] of [[344, 800], [412, 915]]) test(`생활 하위 탭 여섯 폰 ${width}: 글자가 잘리거나 겹치지 않고 옆으로 밀리며, 열면 지금 칸이 화면 안에 보이고 눌린 칸`, async ({ page }) => {
  for (const [v, name] of [['habits', '습관'], ['mind', '휴식'], ['goals', '준비']]) {
    const errors = await openSix(page, width, height, v);
    const dock = page.locator('.menu-sub-tabs-dock');
    await expect(dock.locator('button')).toHaveText(SIX);
    const got = await dock.locator('button').evaluateAll(els => els.map(b => { const r = b.getBoundingClientRect(); return { l: r.left, r: r.right, cut: b.scrollWidth > b.clientWidth + 1, lines: Math.round(r.height), on: b.getAttribute('aria-pressed') === 'true', t: b.textContent.trim() }; }));
    for (let i = 0; i < got.length; i++) {
      expect(got[i].cut, got[i].t).toBe(false); if (got[i].on) { expect(got[i].l).toBeGreaterThanOrEqual(0); expect(got[i].r).toBeLessThanOrEqual(width); }
      if (i) expect(got[i].l).toBeGreaterThanOrEqual(got[i - 1].r - 1); // 겹치지 않음
      expect(got[i].lines).toBe(got[0].lines); // 두 줄로 꺾이지 않음
    }
    expect(got.filter(b => b.on).map(b => b.t)).toEqual([name]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    expect(errors).toEqual([]);
  }
});
test.describe('생활 여섯 칸 손가락', () => {
  test.use({ hasTouch: true });
  test('폰 412: 좌우 밀기로 한 칸씩(공부 ↔ 준비 ↔ 경조사 ↔ 휴식 ↔ 일기), 맨 끝에서는 그대로, 뒤로가기는 지나온 칸으로', async ({ page }) => {
    const errors = await openSix(page, 412, 915, 'goals');
    const swipe = async dx => {
      const cdp = await page.context().newCDPSession(page), y = 620, x0 = 206 - dx / 2;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
      for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 6, y }] });
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    };
    for (const [dx, want] of [[140, 'occasions'], [140, 'mind'], [140, 'diary'], [-140, 'mind'], [-140, 'occasions'], [-140, 'goals'], [-140, 'study']]) { await swipe(dx); await expect.poll(() => view(page), { timeout: 20000 }).toBe(want);
      if (want === 'diary') await expect(page.locator('#diaryRoot [data-diary-title]')).toBeVisible({ timeout: 20000 }); // 다 그린 뒤에 민다
    }
    await swipe(-140); await page.waitForTimeout(500); expect(await view(page)).toBe('study'); // 맨 끝(STUDY-TAB)
    await page.goBack(); await expect.poll(() => view(page)).toBe('goals'); await expect(row(page, 1)).toBeVisible();
    await page.goBack(); await expect.poll(() => view(page)).toBe('occasions');
    await page.goBack(); await expect.poll(() => view(page)).toBe('mind');
    expect(errors).toEqual([]);
  });
});
for (const [width, height] of [[884, 700], [1280, 900]]) test(`생활 하위 줄 여섯 왼쪽 메뉴 ${width}×${height}: 여섯 줄이고, 메뉴가 굴러가는 낮은 창에서도 지금 칸 줄이 보인다`, async ({ page }) => {
  const errors = await openSix(page, width, height, 'goals');
  const subs = page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn');
  await expect(subs).toHaveText(SIX);
  const cur = page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn[aria-current]');
  await expect(cur).toHaveText('준비');
  const at = await page.evaluate(() => { const n = document.querySelector('#appNav').getBoundingClientRect(), c = document.querySelector('#appNav [data-nav-sub="life"] .nav-sub-btn[aria-current]').getBoundingClientRect(); return { top: c.top - n.top, bottom: n.bottom - c.bottom, h: c.height }; });
  expect(at.h).toBeGreaterThan(0); expect(at.top).toBeGreaterThanOrEqual(0); expect(at.bottom).toBeGreaterThanOrEqual(0);
  // 다른 칸으로 가도 그 줄이 보인다(위쪽 줄).
  await subs.filter({ hasText: '경조사' }).click(); await expect.poll(() => view(page), { timeout: 20000 }).toBe('occasions');
  const at2 = await page.evaluate(() => { const n = document.querySelector('#appNav').getBoundingClientRect(), c = document.querySelector('#appNav [data-nav-sub="life"] .nav-sub-btn[aria-current]').getBoundingClientRect(); return { top: c.top - n.top, bottom: n.bottom - c.bottom }; });
  expect(at2.top).toBeGreaterThanOrEqual(0); expect(at2.bottom).toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('숫자 칸에 글이 들어 있어도 글자로만 보인다', async ({ page }) => {
  const rows = goalFixture(), odd = '<img src=x data-odd>';
  rows[0].body.mocks[0].s[0] = odd; Object.assign(rows[0].body.prog[0], { done: odd, total: odd });
  Object.assign(rows[1].body.docs[0], { v: odd, used: odd });
  await open(page, 1280, 900, { rows });
  for (const n of [1, 2]) {
    await row(page, n).locator('[data-gl-open]').click();
    await expect(one(page)).toContainText('data-odd');
    await expect(page.locator('#goalsView [data-odd]')).toHaveCount(0);
  }
  await sec(page, 'docs').locator('[data-gl-doc-edit="0"]').click();
  await expect(page.locator('#goalDocSheet')).toBeVisible();
  await expect(page.locator('[data-odd]')).toHaveCount(0);
});
