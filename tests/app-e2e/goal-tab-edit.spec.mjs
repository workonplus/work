import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { farSession } from './helpers/habit-view-fixture.mjs';
import { goalServer, GOAL_NOW, GOAL_FEATURES, U } from './helpers/goal-server.mjs';
import { segFill } from './helpers/seg-fill.mjs';

// 이슈 #5215(2026-12-25 사용자 지적): 생활 › 준비 — ① 점검 [안 함|하는 중|됨] 칸 채움·높이 ② 추가한 것은 모두 수정·삭제·되돌리기가 된다.
// 저장은 서버(가짜), 가짜 이름만. 오늘 = 2026-12-24(목) 10:00 KST.
const SIZES = [['폰 344', 344, 800], ['폰 412', 412, 915], ['PC 1280', 1280, 900]];
const one = page => page.locator('#goalsView [data-lw-detail]'), sec = (page, name) => one(page).locator(`[data-gl-sec="${name}"]`);
const ask = (page, name) => page.locator('.kptu-ask-pick:visible').filter({ hasText: name });
const undo = page => page.locator('.kptu-notice:visible').last().getByRole('button', { name: '되돌리기' });
async function typed(page, value) { const f = page.locator('#kptuAskField:visible'); await f.fill(value); await f.press('Enter'); }
async function open(page, width, height, n) {
  await page.setViewportSize({ width, height });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = goalServer(page);
  await openHome(page, { menuLayout: null, query: `?view=goals&goal=${U(n)}`, now: GOAL_NOW, features: GOAL_FEATURES, beforeLoad: async () => { await srv.install(); await farSession(page); } });
  await expect(one(page).locator('.gl-name')).toBeVisible();
  return { srv, errors, body: () => srv.row(n).body };
}

for (const [label, width, height] of SIZES) test.describe(label, () => {
  for (const scheme of ['light', 'dark']) test(`점검 칸: 고른 바탕이 칸을 꽉 채우고 줄 안에 들며 글자가 읽힌다 (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    const { errors } = await open(page, width, height, 1);
    const small = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--ds-compact-height-sm')));
    const got = await segFill(sec(page, 'check').locator('.ds-seg'));
    expect(got).toHaveLength(10); expect(new Set(got.map(x => x.on))).toEqual(new Set(['안 함', '하는 중', '됨']));
    for (const x of got) {
      expect(x.fill, x.on).toBe(1); expect(x.gap, `${x.on} 바탕과 테두리 사이 빈틈`).toBeLessThanOrEqual(0.5);
      expect(x.height, '작은 단추 높이 기준값').toBe(small); expect(x.heights).toEqual([small]);
      expect(x.out, '줄 밖으로 나가지 않음').toBeLessThanOrEqual(0); expect(x.rowH).toBeLessThanOrEqual(42);
      expect(x.cut).toBe(false); expect(x.over).toBeLessThanOrEqual(1); expect(x.right).toBeLessThanOrEqual(width); expect(x.contrast).toBeGreaterThanOrEqual(4.5);
    }
    expect(errors).toEqual([]);
  });

  test('점검: 글 수정·묶음 바꾸기·삭제·되돌리기, 새 줄은 제 묶음 아래', async ({ page }) => {
    const { errors, body } = await open(page, width, height, 1), box = sec(page, 'check');
    await box.locator('[data-gl-check-edit="1"]').click(); await ask(page, '수정').click(); await typed(page, '증명사진 두 장');
    await expect(box.locator('[data-gl-check-edit="1"]')).toHaveText('증명사진 두 장'); await expect.poll(() => body().check[1].t).toBe('증명사진 두 장');
    await box.locator('[data-gl-check-edit="1"]').click(); await ask(page, '묶음 바꾸기').click(); await ask(page, '신청').click();
    await expect.poll(() => body().check[1].g).toBe('신청');
    await box.locator('[data-gl-check-add]').click(); await typed(page, '신분증 사본'); await ask(page, '서류').click();
    await expect.poll(() => body().check.length).toBe(11);
    await expect(box.locator('.gl-grp')).toHaveText(['서류', '돈', '신청']); // 같은 묶음 이름이 두 번 나오지 않는다
    expect(await box.locator('.gl-box > *').evaluateAll(els => els.slice(0, 4).map(e => e.querySelector('.gl-tx')?.textContent || e.textContent))).toEqual(['서류', '응시자격 증빙 서류', '교육 이수 확인', '신분증 사본']);
    await box.locator('[data-gl-check-edit="10"]').click(); await ask(page, '삭제').click();
    await expect(box.locator('.gl-h')).toHaveText('점검 2/10'); await expect.poll(() => body().check.length).toBe(10);
    await undo(page).click(); await expect.poll(() => body().check.length).toBe(11); expect(body().check[10]).toEqual({ g: '서류', t: '신분증 사본', s: 0 });
    expect(errors).toEqual([]);
  });

  test('진도 줄·끝 날·모의고사 점수·기한: 수정·삭제·되돌리기', async ({ page }) => {
    const { errors, body } = await open(page, width, height, 1), box = sec(page, 'prog');
    await box.locator('[data-gl-prog-edit="1"]').click();
    await page.locator('#goalProgSheet [data-gl-extra]').click();
    await expect.poll(() => body().prog.length).toBe(5); expect(body().prog[1].n).toBe('수목해충학');
    await undo(page).click(); await expect.poll(() => body().prog.length).toBe(6);
    await box.locator('[data-gl-plan-to]').click(); await ask(page, '끝 날 삭제').click();
    await expect(box.locator('[data-gl-plan-to]')).toHaveText('끝 날 정하기'); await expect.poll(() => body().plan.to).toBe('');
    await undo(page).click(); await expect.poll(() => body().plan.to).toBe('2027-02-20');
    const mock = page.locator('#goalMockSheet');
    await box.locator('[data-gl-mock-edit="1"]').click();
    await expect(mock.locator('input[name="d"]')).toHaveValue('2026-12-05'); await expect(mock.locator('input[name="s0"]')).toHaveValue('56');
    await mock.locator('input[name="s0"]').fill('70'); await mock.locator('[data-gl-save]').click();
    await expect.poll(() => body().mocks.map(m => m.s[0])).toEqual([64, 70]);
    await box.locator('[data-gl-mock-edit="0"]').click(); await mock.locator('[data-gl-extra]').click();
    await expect.poll(() => body().mocks.length).toBe(1); await undo(page).click(); await expect.poll(() => body().mocks.length).toBe(2);
    await sec(page, 'now').locator('[data-gl-now-edit="1"]').click(); await ask(page, '기한 삭제').click();
    await expect.poll(() => 'due' in body().now[1]).toBe(false); await undo(page).click(); await expect.poll(() => body().now[1].due).toBe('2027-01-04');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
  });

  test('서류 판: 추가·수정·삭제·되돌리기, 모두 지워도 [＋ 추가]가 남는다 · 틀 단계는 지금 단계를 앞뒤로 옮긴다', async ({ page }) => {
    const { errors, body } = await open(page, width, height, 2), box = sec(page, 'docs'), sheet = page.locator('#goalDocSheet');
    await box.locator('[data-gl-doc-add]').click(); await sheet.locator('input[name="n"]').fill('가상 추천서'); await sheet.locator('[data-gl-save]').click();
    await expect.poll(() => body().docs.at(-1)).toEqual({ n: '가상 추천서', v: 1, d: '2026-12-24', used: 0 });
    await box.locator('[data-gl-doc-edit="0"]').click(); await expect(sheet.locator('input[name="v"]')).toHaveValue('3');
    await sheet.locator('input[name="used"]').fill('2'); await sheet.locator('[data-gl-save]').click();
    await expect(box.locator('[data-gl-doc-edit="0"]')).toContainText('낸 곳 2'); await expect.poll(() => body().docs[0].used).toBe(2);
    for (let i = 4; i >= 0; i--) { await box.locator('[data-gl-doc-edit="0"]').click(); await sheet.locator('[data-gl-extra]').click(); await expect.poll(() => body().docs.length).toBe(i); }
    await expect(box.locator('[data-gl-doc-add]')).toBeVisible();
    await undo(page).click(); await expect.poll(() => body().docs.length).toBe(1);
    const steps = sec(page, 'steps');
    await steps.locator('[data-gl-step-name="0"]').click(); await expect(page.locator('.kptu-ask-pick:visible')).toHaveText(['지금 단계로']); await ask(page, '지금 단계로').click();
    await expect(steps.locator('.gl-st.is-now .gl-sn')).toHaveText('방향 정하기'); await expect.poll(() => body().at).toBe(0);
    await undo(page).click(); await expect.poll(() => body().at).toBe(1); expect(errors).toEqual([]);
  });

  test('빈 틀 단계: 추가·이름 바꾸기·지금 단계로·삭제·되돌리기, 모두 지워도 다시 더할 수 있다', async ({ page }) => {
    const { errors, body } = await open(page, width, height, 4), steps = sec(page, 'steps');
    await steps.locator('[data-gl-step-add]').click(); await typed(page, '둘째 단계'); await expect.poll(() => body().steps.length).toBe(2);
    await steps.locator('[data-gl-step-name="1"]').click(); await ask(page, '이름 바꾸기').click(); await typed(page, '둘째 고침'); await expect.poll(() => body().steps[1].n).toBe('둘째 고침');
    await steps.locator('[data-gl-step-name="0"]').click(); await ask(page, '삭제').click(); await expect.poll(() => body().steps.map(s => s.n)).toEqual(['둘째 고침']);
    await undo(page).click(); await expect.poll(() => body().steps.length).toBe(2);
    for (const left of [1, 0]) { await steps.locator('[data-gl-step-name="0"]').click(); await ask(page, '삭제').click(); await expect.poll(() => body().steps.length).toBe(left); }
    await steps.locator('[data-gl-step-add]').click(); await typed(page, '새 첫 단계'); await expect(steps.locator('.gl-st')).toHaveCount(1); expect(errors).toEqual([]);
  });
});
