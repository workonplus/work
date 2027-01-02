import { test, expect } from '@playwright/test';
import { FOLD, openFold } from './helpers/fold-rich.mjs';
import { fingerScroll } from './helpers/finger-scroll.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';
// 이슈 5553(사용자 12/31): 실제 펼친 폴드 폭(690px, 폰 틀·하단바·손가락)에서 일정·조직·사업 두 칸 화면.
// 884·1280 시험만으로는 놓치던 것: 칸 자리 튐, 접었다 펴기에 쓰던 글이 사라짐, 헛 뒤로가기, [+]에 가린 단추.
test.use(FOLD);
const size = (page, width, height = 770) => page.setViewportSize({ width, height });
const go = async (page, view) => { await page.evaluate(v => window.KPTURouter.go(v), view); };
const top = loc => loc.evaluate(el => Math.round(el.getBoundingClientRect().top));
const settle = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
const current = page => page.evaluate(() => window.KPTURouter.current);
async function tasks(page) {
  const f = await openFold(page); await go(page, 'tasks');
  await expect(page.locator('#gtTaskBody [data-gt-edit]').first()).toBeVisible();
  await expect(page.locator('#tasksView .home-quick [data-quick-input]')).toBeVisible();
  return f;
}
const openTask = async (page, row) => { await row.locator('[data-gt-edit]').tap(); await expect(page.locator('#gtDetailPane #gtTaskModal')).toBeVisible(); await expect(page.locator('#gtSaveBtn')).toBeEnabled(); };

test('690 할 일: 고르기 전에도 목록 칸만 따로 구르고, 누른 줄은 그 자리에 남는다(저장해 다시 그려도)', async ({ page }) => {
  const { errors, updated, reads } = await tasks(page);
  const list = page.locator('#gtTaskBody .gt-cols');
  await expect(list).toHaveClass(/kptu-follow-pane/);
  for (let i = 0; i < 2; i++) await fingerScroll(page, { x: 130, y: 500, dy: 350 });
  await expect.poll(() => list.evaluate(el => el.scrollTop)).toBeGreaterThan(300);
  expect(await page.evaluate(() => scrollY), '문서는 움직이지 않음').toBe(0);
  // 화면 가운데쯤 보이는 줄을 누른다.
  const id = await page.locator('#gtTaskBody .gt-row').evaluateAll(rows => rows.find(r => r.getBoundingClientRect().top > 250)?.dataset.googleTask);
  const row = page.locator(`#gtTaskBody [data-google-task="${id}"]`), was = await top(row);
  await openTask(page, row);
  expect(Math.abs(await top(row) - was), '누른 줄이 그 자리').toBeLessThanOrEqual(2);
  const before = reads.length;
  await page.locator('#gtEditNotes').fill('가상 메모');
  await expect.poll(() => updated.length).toBe(1);
  await expect(page.locator('#gtEditStatus')).toHaveText('저장했어요.');
  await expect.poll(() => reads.length, { message: '저장 뒤 목록을 새로 읽는다' }).toBeGreaterThan(before); await settle(page);
  expect(Math.abs(await top(row) - was), '저장 뒤에도 그 자리').toBeLessThanOrEqual(2);
  // 오른쪽 칸을 밀어도 왼쪽 목록은 그대로.
  await fingerScroll(page, { x: 500, y: 500, dy: 300 });
  expect(Math.abs(await top(row) - was)).toBeLessThanOrEqual(2);
  expect(errors).toEqual([]);
});

test('884 할 일: 내려 둔 목록에서 누른 줄이 맨 위로 튀지 않는다', async ({ page }) => {
  await size(page, 884); await tasks(page);
  await page.evaluate(() => scrollTo(0, 400));
  const id = await page.locator('#gtTaskBody .gt-row').evaluateAll(rows => rows.find(r => r.getBoundingClientRect().top > 250)?.dataset.googleTask);
  const row = page.locator(`#gtTaskBody [data-google-task="${id}"]`), was = await top(row);
  expect(was).toBeLessThan(500);
  await openTask(page, row);
  expect(Math.abs(await top(row) - was)).toBeLessThanOrEqual(2);
});

test('할 일을 고치다 접었다 펴도(690→412→690) 같은 할 일·쓰던 글이 남고, 펴면 저장되며, 뒤로 한 번이면 닫힌다', async ({ page }) => {
  const { errors, updated } = await tasks(page);
  await openTask(page, page.locator('#gtTaskBody [data-google-task="t2"]'));
  await page.locator('#gtEditTitle').fill('쓰던 가상 제목');
  await size(page, 412, 850);
  const modal = page.locator('#gtTaskModal');
  await expect(modal).toBeVisible(); await expect(modal).toHaveAttribute('role', 'dialog');
  await expect(page.locator('#gtEditTitle')).toHaveValue('쓰던 가상 제목');
  await expect(page.locator('#gtSaveBtn')).toBeVisible();
  await size(page, 690);
  await expect(page.locator('#gtDetailPane #gtTaskModal')).toBeVisible(); await expect(modal).toHaveAttribute('role', 'region');
  await expect(page.locator('#gtEditTitle')).toHaveValue('쓰던 가상 제목');
  await expect.poll(() => updated.at(-1)?.title).toBe('쓰던 가상 제목');
  await expect(page.locator('#gtTaskBody [data-google-task="t2"]')).toHaveClass(/is-selected/);
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBeNull();
  await page.goBack();
  await expect(modal).toBeHidden(); expect(await current(page)).toBe('tasks');
  expect(errors).toEqual([]);
});

test('접은 채 할 일 창에서 뒤로 = 쓰던 글이 있으면 묻고, 없으면 창만 닫힌다', async ({ page }) => {
  await tasks(page);
  await openTask(page, page.locator('#gtTaskBody [data-google-task="t2"]'));
  await size(page, 412, 850);
  await expect(page.locator('#gtTaskModal')).toHaveAttribute('role', 'dialog');
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBe('gtTaskModal');
  await page.goBack();
  await expect(page.locator('#gtTaskModal')).toBeHidden(); expect(await current(page)).toBe('tasks');
  await size(page, 690); await openTask(page, page.locator('#gtTaskBody [data-google-task="t2"]'));
  await size(page, 412, 850);
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBe('gtTaskModal');
  await page.locator('#gtEditTitle').fill('쓰던 가상 제목');
  await page.goBack();
  await expect(page.getByText('쓰던 내용을 저장하지 않고 닫을까요?')).toBeVisible();
  await expect(page.locator('#gtEditTitle')).toHaveValue('쓰던 가상 제목');
});

async function team(page) {
  const f = await openFold(page); await go(page, 'team');
  await expect(page.locator('#wdDetailPane #wdModal #wdUpdates')).toContainText('가상 기록 0');
  return f;
}
test('조직 관리: 접었다 펴면(690→412→690) 헛 뒤로가기가 남지 않는다 — 뒤로 한 번이면 앞 화면', async ({ page }) => {
  const { errors } = await team(page);
  await page.locator('#wdInboxText').fill('쓰던 가상 기록');
  await size(page, 412, 850);
  await expect(page.locator('#wdModal')).toHaveAttribute('role', 'dialog');
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBe('wdModal');
  await size(page, 690);
  await expect(page.locator('#wdDetailPane #wdModal')).toBeVisible();
  await expect(page.locator('#wdInboxText')).toHaveValue('쓰던 가상 기록');
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBeNull();
  await page.locator('#wdInboxText').fill('');
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('조직 상세 위에 창을 띄운 채 접으면 그 창이 그대로 위에 있고, 뒤로는 위 창부터 하나씩 닫힌다', async ({ page }) => {
  await team(page);
  // 위 창은 공용 .modal 모양만 있으면 된다(교섭 건 창과 같은 길) — 시험만 쓰는 빈 창을 띄운다.
  await page.evaluate(() => { const m = document.createElement('div'); m.className = 'modal hidden'; m.id = 'fakeOver'; m.innerHTML = '<div class="modal-card small-card">가상 위 창</div>'; document.body.append(m); });
  await settle(page);
  await page.evaluate(() => document.getElementById('fakeOver').classList.remove('hidden'));
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBe('fakeOver');
  await size(page, 412, 850);
  await expect(page.locator('#wdModal')).toHaveAttribute('role', 'dialog');
  const front = () => page.evaluate(() => document.elementFromPoint(206, 800)?.closest('.modal')?.id ?? null);
  await expect.poll(front).toBe('fakeOver');
  await page.goBack();
  await expect(page.locator('#fakeOver')).toBeHidden(); await expect(page.locator('#wdModal')).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null)).toBe('wdModal');
  await page.goBack();
  await expect(page.locator('#wdModal')).toBeHidden(); expect(await current(page)).toBe('team');
});

test('조직 관리 [전체 표]: 목록을 다시 그리거나 접었다 펴도 조직 창이 저절로 뜨지 않는다', async ({ page }) => {
  await team(page);
  await page.getByText('전체 표', { exact: true }).first().tap();
  await expect(page.locator('#soOverview')).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:suborganizations-rendered')));
  await expect(page.locator('#wdModal')).toBeHidden();
  await size(page, 412, 850); await settle(page);
  await expect(page.locator('#wdModal')).toBeHidden();
  await size(page, 690); await settle(page);
  await expect(page.locator('#wdModal')).toBeHidden(); await expect(page.locator('#soOverview')).toBeVisible();
  // 표에서 사람이 누른 조직은 전처럼 열리고, 목록으로 돌아가면 상세가 칸에 있다.
  await page.getByText('목록', { exact: true }).first().tap();
  await page.locator('#soOrganizationList [data-so-org="o0"]').tap();
  await expect(page.locator('#wdDetailPane #wdModal')).toBeVisible();
});

test('690 사업 관리: 결과 칸 맨 아래 댓글 [남기기]가 떠 있는 [+]에 가리지 않는다', async ({ page }) => {
  const { errors } = await openFold(page); await go(page, 'meetings');
  const pane = page.locator('#meetingList .mcol-result'), send = pane.getByRole('button', { name: '남기기' }).last();
  await expect(pane.locator('#meetingRoundDetailModal')).toContainText('가상 결과 0'); await expect(send).toBeAttached();
  // 칸이 화면 아래(전환 줄 바로 위)까지 찬 자리에서 칸만 끝까지 내린다.
  const plus = page.locator('#meetingsView button.ds-new:visible, #appView button.ds-new:visible').first();
  await expect(plus).toBeVisible();
  await expect.poll(async () => {
    await pane.evaluate(el => scrollBy(0, el.getBoundingClientRect().top - 200)); await settle(page); await pane.evaluate(el => { el.scrollTop = el.scrollHeight; });
    const [s, p] = [await send.boundingBox(), await plus.boundingBox()];
    return Math.round(p.y - (s.y + s.height));
  }, { message: '[+] 윗선이 단추 아래에 있다' }).toBeGreaterThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('690 두 칸 경계: 손가락으로 끈 뒤 파란 초점 줄이 남지 않고, 자판으로 옮길 때는 보인다', async ({ page }) => {
  await team(page);
  const handle = page.locator('#soTeamSection>.split-resize-handle'), list = page.locator('#soOrganizationList');
  const b = await laidOutBox(handle), was = (await laidOutBox(list)).width;
  await fingerScroll(page, { x: b.x + b.width / 2, y: 330, dy: 0, dx: -60, steps: 8 });
  expect((await laidOutBox(list)).width).toBeGreaterThan(was + 30);
  const width = () => handle.evaluate(el => getComputedStyle(el, '::before').width);
  await expect.poll(width).toBe('2px');
  await page.keyboard.press('ArrowLeft');
  await expect.poll(width).toBe('3px');
});

// 요청 5553번: 사업 관리에서 누른 보고는 접으면 창으로 이어지고, 펴면 다시 칸에 앉는다(조직 상세와 같은 길).
const report = page => page.locator('#meetingRoundDetailModal');
const overlay = page => expect.poll(() => page.evaluate(() => history.state?.kptuOverlay ?? null));
async function reports(page, pick = '') {
  const f = await openFold(page); await go(page, 'meetings');
  await expect(page.locator('#mcolResult #meetingRoundDetailModal')).toContainText('가상 결과 0');
  if (pick) { await page.locator(`#meetingList [data-meeting-round="${pick}"]`).tap(); await docked(page, pick); }
  return f;
}
const docked = async (page, id) => { await expect(page.locator('#mcolResult #meetingRoundDetailModal')).toBeVisible(); await expect(report(page)).toHaveAttribute('data-meeting-id', id); await expect(report(page)).toHaveAttribute('role', 'region'); await overlay(page).toBeNull(); };
const windowed = async (page, id) => { await expect(report(page)).toBeVisible(); await expect(report(page)).toHaveAttribute('role', 'dialog'); await expect(report(page)).toHaveAttribute('data-meeting-id', id); await overlay(page).toBe('meetingRoundDetailModal'); };

test('사업 관리: 누른 보고는 접으면(412) 창으로, 펴면(690) 칸으로 이어지고 헛 뒤로가기가 없다', async ({ page }) => {
  const { errors } = await reports(page, 'm3');
  await size(page, 412, 850); await windowed(page, 'm3');
  await expect(page.locator('#mrdResult')).toContainText('가상 결과 3');
  await size(page, 690); await docked(page, 'm3');
  await expect(page.locator('#meetingList [data-meeting-round="m3"]')).toHaveAttribute('aria-current', 'true');
  await size(page, 412, 850); await windowed(page, 'm3');
  await size(page, 690); await docked(page, 'm3');
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('사업 관리: 접은 창에서 뒤로 = 창만 닫히고 목록, 다시 접었다 펴도 닫은 창이 뜨지 않으며, 뒤로 한 번이면 앞 화면', async ({ page }) => {
  await reports(page, 'm3');
  await size(page, 412, 850); await windowed(page, 'm3');
  await page.goBack();
  await expect(report(page)).toBeHidden(); expect(await current(page)).toBe('meetings');
  await size(page, 690); await docked(page, 'm3'); // 펴면 고른 보고는 칸에 그대로
  await size(page, 412, 850); await expect(page.locator('#meetingList [data-mrd-meeting="m3"]')).toBeVisible(); await settle(page);
  await expect(report(page)).toBeHidden(); await overlay(page).toBeNull();
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
});

test('사업 관리: 저절로 열린 첫 보고는 접으면 목록만, 접은 채 창으로 연 보고는 펴면 그 보고가 칸에', async ({ page }) => {
  await reports(page);
  await size(page, 412, 850);
  const row = page.locator('#meetingList [data-mrd-meeting="m5"]');
  await expect(row).toBeVisible(); await settle(page);
  await expect(report(page)).toBeHidden(); await overlay(page).toBeNull();
  await row.tap(); await windowed(page, 'm5');
  await size(page, 690); await docked(page, 'm5');
  await expect(page.locator('#mrdResult')).toContainText('가상 결과 5');
});

test('사업 관리: 보고를 고치다 접었다 펴도 쓰던 글이 남고, 접은 창의 뒤로가기는 버리지 않고 먼저 묻는다', async ({ page }) => {
  const { errors } = await reports(page);
  await page.locator('#mrdMore').tap();
  await page.getByText('수정', { exact: true }).locator('visible=true').first().tap();
  const place = page.locator('#mrdEditShortName');
  await expect(page.locator('#mrdEditor')).toBeVisible();
  await place.fill('가상 줄임');
  await size(page, 412, 850); await windowed(page, 'm0');
  await expect(page.locator('#mrdEditor')).toBeVisible(); await expect(place).toHaveValue('가상 줄임');
  await page.goBack();
  await expect(page.locator('#mrdLeave')).toBeVisible(); await windowed(page, 'm0'); await expect(place).toHaveValue('가상 줄임');
  await size(page, 690); await docked(page, 'm0');
  await expect(page.locator('#mrdEditor')).toBeVisible(); await expect(place).toHaveValue('가상 줄임');
  expect(errors).toEqual([]);
});

test('조직 상세: 쟁의 단계 이름이 어느 폭에서도 잘리지 않는다(412·600·690·884·1280)', async ({ page }) => {
  await team(page);
  const select = page.locator('#wdModal .wd-stage .wd-stage-select').first();
  for (const width of [690, 600, 884, 1280]) {
    await size(page, width, 800); await expect(select).toBeVisible(); await settle(page);
    // 가장 긴 이름이 칸 안(양옆 여백·화살표 자리를 뺀 폭)에 들어간다.
    const room = await select.evaluate(s => { const c = getComputedStyle(s), pen = document.createElement('canvas').getContext('2d'); pen.font = c.font; return s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - Math.max(...[...s.options].map(o => pen.measureText(o.text).width)); });
    expect(room, `${width} 남는 폭`).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), `${width} 옆으로 넘치지 않음`).toBeLessThanOrEqual(0);
  }
  await size(page, 690); await settle(page); await size(page, 412, 850); await expect(page.locator('#wdModal')).toHaveAttribute('role', 'dialog');
  expect(await select.evaluate(s => { const pen = document.createElement('canvas').getContext('2d'), c = getComputedStyle(s); pen.font = c.font; return s.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight) - Math.max(...[...s.options].map(o => pen.measureText(o.text).width)); }), '412 남는 폭').toBeGreaterThanOrEqual(0);
});

test('사업 관리: 접은 창에서 고치기를 시작한 뒤 펴도 쓰던 글이 칸에 남고 헛 뒤로가기가 없다', async ({ page }) => {
  const { errors } = await reports(page, 'm3');
  await size(page, 412, 850); await windowed(page, 'm3');
  await page.locator('#mrdMore').tap();
  await page.getByText('수정', { exact: true }).locator('visible=true').first().tap();
  await page.locator('#mrdEditShortName').fill('가상 줄임');
  await size(page, 690); await docked(page, 'm3');
  await expect(page.locator('#mrdEditor')).toBeVisible(); await expect(page.locator('#mrdEditShortName')).toHaveValue('가상 줄임');
  await expect(page.locator('#mrdLeave')).toBeHidden();
  await page.locator('#mrdCancelEdit').tap(); await expect(page.locator('#mrdEditor')).toBeHidden();
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('사업 관리: 보고 여럿을 누르고 접으면 뒤로 = 창만, 한 번 더 = 앞 화면(헛 뒤로가기 없음), 창 머리에 차수가 있다', async ({ page }) => {
  const { errors } = await reports(page, 'm3');
  for (const id of ['m2', 'm4']) { await page.locator(`#meetingList [data-meeting-round="${id}"]`).tap(); await docked(page, id); }
  await expect(page.locator('#mrdMeta')).not.toContainText('차');
  await size(page, 412, 850); await windowed(page, 'm4');
  await expect(page.locator('#mrdMeta')).toContainText('36차');
  await page.goBack();
  await expect(report(page)).toBeHidden(); await settle(page); expect(await current(page)).toBe('meetings');
  // 접은 채 다른 줄을 창으로 열었다 닫아도 창만 닫힌다.
  await page.locator('#meetingList [data-mrd-meeting="m5"]').tap(); await windowed(page, 'm5');
  await page.goBack();
  await expect(report(page)).toBeHidden(); await settle(page); expect(await current(page)).toBe('meetings');
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('사업 관리: 펼친 채로는 뒤로 = 앞에 누른 보고 그대로, 펴면 창 머리의 차수가 빠진다', async ({ page }) => {
  await reports(page, 'm3');
  await page.locator('#meetingList [data-meeting-round="m2"]').tap(); await docked(page, 'm2');
  await size(page, 412, 850); await windowed(page, 'm2'); await expect(page.locator('#mrdMeta')).toContainText('38차');
  await size(page, 690); await docked(page, 'm2'); await expect(page.locator('#mrdMeta')).not.toContainText('차');
  await page.goBack(); await docked(page, 'm3');
  await page.goBack(); await expect.poll(() => current(page)).toBe('home');
});

test('조직 관리: 조직 여럿을 누르고 접으면 뒤로 = 창만, 한 번 더 = 앞 화면(헛 뒤로가기 없음)', async ({ page }) => {
  await team(page);
  const rows = page.locator('#soOrganizationList [data-so-org]'), modal = page.locator('#wdModal');
  for (const n of [1, 2, 0]) { const row = rows.nth(n); await row.tap(); await expect(row).toHaveAttribute('aria-current', 'true'); }
  await size(page, 412, 850); await expect(modal).toHaveAttribute('role', 'dialog'); await overlay(page).toBe('wdModal');
  await page.goBack();
  await expect(modal).toBeHidden(); await settle(page); expect(await current(page)).toBe('team');
  await page.goBack();
  await expect.poll(() => current(page)).toBe('home');
});
