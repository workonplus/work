import { test, expect } from '@playwright/test';
import { openMind, pause, U, ago } from './helpers/mind-server.mjs';

// MIND-고치기(이슈 #5215, 2026-12-25 사용자 결정): 마음챙김의 모든 기록은 더하고 고치고 지울 수 있다. 앱이 넣어 둔 예시(오늘 마음 낱말·말해보기 문장)도 같다.
// 지운 예시는 다시 열어도(다른 기기) 되살아나지 않고, 지우면 [되돌리기]. 가짜 서버·가짜 글만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const home = page => page.locator('#mindView .mind-home');
const layer = page => page.locator('#mindLayer');
const act = (host, name, v) => host.locator(`[data-mind="${name}"]${v == null ? '' : `[data-v="${v}"]`}`);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const words = page => act(home(page), 'mood-w').allTextContents();
const undo = page => page.getByRole('button', { name: '되돌리기' });
const back = async page => { await layer(page).locator('[data-mind="back"]:visible').first().click(); await expect(layer(page)).toBeHidden(); };
const sizes = [[412, 860], [360, 800], [344, 800], [1280, 860]];
const SEED = () => ({
  pauses: [pause(1), pause(2, { outcome: 'keep', helped: ['time'], created_at: ago(60 * 26), review_at: ago(60 * 25) })],
  controls: [{ id: U(31), day: '2026-10-05', what: '가짜 일', did: ['한 것 하나'], next: '', outside: '밖의 것', created_at: ago(900) }],
  moods: [{ day: '2026-10-06', words: ['calm'], line: '오늘 줄' }, { day: '2026-10-04', words: ['tired', 'proud'], line: '가짜 한 줄' }],
  texts: [{ id: U(41), kind: 'own', body: '가짜 구절', source: '가짜 책', created_at: ago(100) }],
});

for (const [width, height] of sizes) test(`폭 ${width}: 오늘 마음 낱말 더하기·고치기·지우기·되돌리기, 다시 열어도 지운 낱말이 되살아나지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height });
  expect(await words(page)).toHaveLength(12);
  await act(home(page), 'open', 'words').click();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('오늘 마음 낱말');
  const sheet = page.locator('#mindWordSheet');
  // 더하기(Enter로 저장)
  await act(layer(page), 'w-edit', '').click();
  await sheet.locator('#mindWord').fill('든든함'); await sheet.locator('#mindWord').press('Enter');
  await expect(sheet).toHaveCount(0);
  await expect(act(layer(page), 'w-edit', '든든함')).toBeVisible();
  // 기본 낱말 고치기
  await act(layer(page), 'w-edit', 'calm').click();
  await expect(sheet.locator('#mindWord')).toHaveValue('차분함');
  await sheet.locator('#mindWord').fill('편안함'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect(act(layer(page), 'w-edit', '편안함')).toBeVisible(); await expect(act(layer(page), 'w-edit', 'calm')).toHaveCount(0);
  // 기본 낱말 지우기 → 되돌리기 → 다시 지우기
  await act(layer(page), 'w-del', 'proud').click();
  await expect(act(layer(page), 'w-edit', 'proud')).toHaveCount(0);
  await undo(page).click();
  await expect(act(layer(page), 'w-edit', 'proud')).toBeVisible();
  await act(layer(page), 'w-del', 'proud').click();
  await expect(act(layer(page), 'w-edit', 'proud')).toHaveCount(0);
  // 고친 기본 낱말 지우기 → 원래 낱말로 되살아나지 않는다
  await act(layer(page), 'w-del', '편안함').click();
  await expect(act(layer(page), 'w-edit', '편안함')).toHaveCount(0); await expect(act(layer(page), 'w-edit', 'calm')).toHaveCount(0);
  await expect.poll(() => srv.state.texts.filter(t => t.kind === 'word').map(t => [t.slot, t.body]).sort()).toEqual([[0, null], [1, null], [null, '든든함']].sort());
  expect(await over(page)).toBeLessThanOrEqual(0);
  await back(page);
  const want = ['고마움', '설렘', '그저 그럼', '피곤함', '답답함', '서운함', '불안함', '화남', '가라앉음', '외로움', '든든함'];
  expect(await words(page)).toEqual(want);
  // 내 낱말로 저장
  await act(home(page), 'mood-w', '든든함').click(); await act(home(page), 'mood-save').click();
  await expect.poll(() => srv.state.moods[0]?.words).toEqual(['든든함']);
  // 다른 기기에서 여는 것과 같게: 서버 줄만으로 새로 연다
  const again = await openMind(page, { width, height, texts: srv.state.texts, moods: srv.state.moods });
  expect(await words(page)).toEqual(want);
  await expect(act(home(page), 'mood-w', '든든함')).toHaveAttribute('aria-pressed', 'true');
  expect([...errors, ...again.errors]).toEqual([]);
});

test('낱말: 이미 있는 낱말은 두 번 들어가지 않고, 저장이 실패하면 쓰던 글이 남고, 고르던 낱말을 지워도 고른 것은 보인다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(home(page), 'mood-w', 'tired').click();
  await act(home(page), 'open', 'words').click();
  const sheet = page.locator('#mindWordSheet');
  await act(layer(page), 'w-edit', '').click(); await sheet.locator('#mindWord').fill('피곤함'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect(sheet).toHaveCount(0); expect(srv.writes()).toEqual([]);
  srv.state.fail.add('POST texts');
  await act(layer(page), 'w-edit', '').click(); await sheet.locator('#mindWord').fill('후련함'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(sheet.locator('#mindWord')).toHaveValue('후련함');
  await sheet.locator('[data-mind-sheet="save"]').click();
  await expect(act(layer(page), 'w-edit', '후련함')).toBeVisible();
  await act(layer(page), 'w-del', 'tired').click();
  await expect.poll(() => srv.state.texts.length).toBe(2);
  await back(page);
  await expect(act(home(page), 'mood-w', 'tired')).toHaveAttribute('aria-pressed', 'true');
  await act(home(page), 'mood-w', 'tired').click();
  await expect(act(home(page), 'mood-w', 'tired')).toHaveCount(0);
});

for (const [width, height] of sizes) test(`폭 ${width}: 이렇게 말해보기 — 예시·내 문장 더하기·고치기·지우기, 지운 예시는 되살아나지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height });
  await expect(act(home(page), 'open', 'practice').locator('.mind-b')).toHaveText('문장 80개');
  await act(home(page), 'open', 'practice').click();
  const rows = act(layer(page), 'pr-copy'), sheet = page.locator('#mindPhraseSheet');
  await expect(layer(page).locator('.mind-h')).toHaveText(['가까운 사람', '동료', '어른']);
  const n = await rows.count(); expect(n).toBe(14);
  const text = '오늘 좀 지쳐 보여요. 무슨 일 있었어요?';
  await layer(page).getByText(text).click();
  await sheet.locator('[data-mind-sheet="del"]').click();
  await expect(layer(page).getByText(text)).toHaveCount(0);
  await undo(page).click(); await expect(layer(page).getByText(text)).toBeVisible();
  await expect.poll(() => srv.state.texts.length).toBe(0);
  await layer(page).getByText(text).click(); await sheet.locator('[data-mind-sheet="del"]').click();
  await expect(rows).toHaveCount(n - 1);
  // 예시를 고친 뒤 지우면 그 자리가 사라진다(예시로 돌아가지 않음), 되돌리면 고친 글로
  await act(layer(page), 'pr-edit', '0').click(); await sheet.locator('#mindPhrase').fill('가짜 고친 예시'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 고친 예시')).toBe(true);
  await layer(page).getByText('가짜 고친 예시').click(); await sheet.locator('[data-mind-sheet="del"]').click();
  await expect(rows).toHaveCount(n - 2);
  await undo(page).click(); await expect(layer(page).getByText('가짜 고친 예시')).toBeVisible();
  // 내 문장 더하기 → 고치기 → 지우기
  await act(layer(page), 'pr-edit', '-1').click(); await sheet.locator('#mindPhrase').fill('가짜 내 문장'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 내 문장')).toBe(true);
  await layer(page).getByText('가짜 내 문장').click(); await sheet.locator('#mindPhrase').fill('가짜 새 문장'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 새 문장' && t.slot === null)).toBe(true);
  await layer(page).getByText('가짜 새 문장').click(); await sheet.locator('[data-mind-sheet="del"]').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 새 문장')).toBe(false);
  expect(await over(page)).toBeLessThanOrEqual(0);
  const again = await openMind(page, { width, height, texts: srv.state.texts });
  await act(home(page), 'open', 'practice').click();
  await expect(layer(page).getByText('가짜 고친 예시')).toBeVisible(); await expect(layer(page).getByText(text)).toHaveCount(0);
  expect([...errors, ...again.errors]).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 잠깐 멈춤 글 수정·다시 고르기·삭제(다시 보기 전에도)·되돌리기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await act(home(page), 'review').click();
  await act(layer(page), 'p-edit').click();
  await expect(layer(page).locator('#mindSaid')).toHaveValue('가짜 받은 말 1');
  await expect(act(layer(page), 'p-when').and(page.locator('[aria-pressed="true"]'))).toHaveCount(0);
  const due = srv.state.pauses[0].review_at;
  await layer(page).locator('#mindSaid').fill('가짜 고친 받은 말');
  srv.state.fail.add('PATCH pauses');
  await act(layer(page), 'p-save').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(layer(page).locator('#mindSaid')).toHaveValue('가짜 고친 받은 말');
  await act(layer(page), 'p-save').click();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('다시 보기');
  await expect(layer(page)).toContainText('가짜 고친 받은 말');
  await expect.poll(() => srv.state.pauses[0].said).toBe('가짜 고친 받은 말');
  expect(srv.state.pauses[0].review_at).toBe(due); expect(srv.state.pauses[0].outcome).toBeNull();
  // 고른 뒤에도 다시 고를 수 있다
  await act(layer(page), 'r-out', 'drop').click();
  await expect.poll(() => srv.state.pauses[0].outcome).toBe('drop');
  await act(layer(page), 'r-out', 'keep').click();
  await expect.poll(() => srv.state.pauses[0].outcome).toBe('keep');
  await expect(act(layer(page), 'r-out', 'keep')).toHaveAttribute('aria-pressed', 'true');
  await back(page);
  // 다시 보기 전 글도 지울 수 있다
  const two = await openMind(page, { width, height, ...SEED() });
  await act(home(page), 'review').click(); await act(layer(page), 'p-del').click();
  await expect.poll(() => two.srv.state.pauses.length).toBe(1);
  await undo(page).click(); await expect.poll(() => two.srv.state.pauses.length).toBe(2);
  expect([...errors, ...two.errors]).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 두 칸 적은 것 수정·삭제·되돌리기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await act(home(page), 'open', 'done').click();
  await layer(page).locator('.mind-two').click();
  await expect(layer(page).locator('#mindWhat')).toHaveValue('가짜 일');
  await expect(layer(page).locator('.mind-ctrl')).toHaveCount(0);
  await layer(page).locator('#mindWhat').fill('가짜 고친 일');
  await layer(page).locator('#mindDid').fill('한 것 둘'); await act(layer(page), 'c-save').click();
  await expect(layer(page).locator('.mind-ctrl')).toContainText('가짜 고친 일');
  await expect.poll(() => srv.state.controls[0]).toMatchObject({ what: '가짜 고친 일', did: ['한 것 하나', '한 것 둘'], day: '2026-10-05', outside: '밖의 것' });
  await expect(layer(page).locator('#mindWhat')).toHaveValue(''); // 새로 적는 칸은 그대로 빈 칸
  await act(layer(page), 'c-del').click();
  await expect.poll(() => srv.state.controls.length).toBe(0);
  await undo(page).click(); await expect.poll(() => srv.state.controls.length).toBe(1);
  expect(errors).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 지난 날 오늘 마음 수정·삭제·되돌리기(오늘 것을 지우면 첫 화면도 빈 칸)`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await expect(home(page).locator('[data-mind-saved]')).toHaveText('적어 둠');
  await act(home(page), 'open', 'moods').click();
  await act(layer(page), 'md-open', '2026-10-04').click();
  await act(layer(page), 'md-w', 'proud').click(); await layer(page).locator('[data-mind-bind="line"]').fill('가짜 고친 줄'); await act(layer(page), 'md-save').click();
  await expect(layer(page)).toContainText('가짜 고친 줄');
  await expect.poll(() => srv.state.moods.find(m => m.day === '2026-10-04')).toMatchObject({ words: ['tired'], line: '가짜 고친 줄' });
  await act(layer(page), 'md-open', '2026-10-06').click(); await act(layer(page), 'md-del').click();
  await expect(act(layer(page), 'md-open')).toHaveCount(1);
  await expect(home(page).locator('[data-mind-saved]')).toHaveText('');
  await undo(page).click();
  await expect(act(layer(page), 'md-open')).toHaveCount(2);
  await expect(home(page).locator('[data-mind-saved]')).toHaveText('적어 둠');
  expect(srv.state.moods).toHaveLength(2); expect(errors).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 내 구절 더하기·수정·삭제·되돌리기, 담은 말 빼기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await act(home(page), 'open', 'lines').click(); await act(layer(page), 'ln-view', 'kept').click();
  const sheet = page.locator('#mindOwnSheet');
  await layer(page).getByText('가짜 구절').click();
  await expect(sheet.locator('#mindOwnSrc')).toHaveValue('가짜 책');
  await sheet.locator('#mindOwnText').fill('가짜 고친 구절'); await sheet.locator('#mindOwnSrc').fill(''); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts[0]).toMatchObject({ body: '가짜 고친 구절', source: null });
  await act(layer(page), 'ln-own').click(); await sheet.locator('#mindOwnText').fill('가짜 새 구절'); await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts.length).toBe(2);
  await act(layer(page), 'ln-own-del').first().click(); await expect.poll(() => srv.state.texts.length).toBe(1);
  await undo(page).click(); await expect.poll(() => srv.state.texts.length).toBe(2);
  await act(layer(page), 'ln-view', 'one').click(); await act(layer(page), 'ln-keep').click(); await act(layer(page), 'ln-view', 'kept').click();
  await act(layer(page), 'ln-unkeep').click(); await expect.poll(() => srv.state.texts.some(t => t.kind === 'line')).toBe(false);
  expect(errors).toEqual([]);
});

// ── 되돌리기는 그사이 바뀐 줄을 덮지도 지우지도 않는다(PR #5234 검토에서 찾은 것). ──
const ctrlZ = page => page.evaluate(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true })); });
const TODAY = '2026-10-06', kindOf = (srv, kind) => srv.state.texts.filter(t => t.kind === kind);
const addWord = async (page, text) => { const sheet = page.locator('#mindWordSheet'); await act(layer(page), 'w-edit', '').click(); await sheet.locator('#mindWord').fill(text); await sheet.locator('[data-mind-sheet="save"]').click(); await expect(sheet).toHaveCount(0); };
const dropToday = async page => { await act(home(page), 'open', 'moods').click(); await act(layer(page), 'md-open', TODAY).click(); await act(layer(page), 'md-del').click(); await expect(act(layer(page), 'md-open', TODAY)).toHaveCount(0); await expect(undo(page)).toBeVisible(); };

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 오늘 마음 삭제 → 새로 저장 → Ctrl+Z 여도 새 글이 그대로 남는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await dropToday(page); await back(page);
  await act(home(page), 'mood-w', 'proud').click(); await home(page).locator('[data-mind-bind="mood"]').fill('가짜 새 줄'); await act(home(page), 'mood-save').click();
  await expect(page.getByText('적어 뒀어요')).toBeVisible();
  await ctrlZ(page);
  await expect(page.getByText('그날 새로 적은 것이 있어 되돌리지 않았어요')).toBeVisible();
  expect(srv.state.moods.filter(m => m.day === TODAY)).toMatchObject([{ words: ['proud'], line: '가짜 새 줄' }]);
  await expect(home(page).locator('[data-mind-bind="mood"]')).toHaveValue('가짜 새 줄');
  expect(errors).toEqual([]);
});

test('오늘 마음: 지운 뒤 다른 기기에서 그날을 적었으면 되돌리기가 덮지 않고 그 글을 보인다', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await dropToday(page);
  srv.state.moods = [{ day: TODAY, words: ['low'], line: '가짜 다른 기기 줄' }, ...srv.state.moods];
  await undo(page).click();
  await expect(page.getByText('다른 곳에서 바뀌어 되돌리지 않았어요')).toBeVisible();
  expect(srv.state.moods.filter(m => m.day === TODAY)).toMatchObject([{ words: ['low'], line: '가짜 다른 기기 줄' }]);
  await expect(act(layer(page), 'md-open', TODAY)).toContainText('가짜 다른 기기 줄');
});

test('오늘 마음: 지우기가 서버에 늦게 닿는 동안 새로 저장해도 새 글이 지워지지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  let go; const held = new Promise(done => { go = done; });
  await page.route(/app_mind_moods/, async r => { if (r.request().method() === 'DELETE') await held; await r.fallback(); });
  await act(home(page), 'open', 'moods').click(); await act(layer(page), 'md-open', TODAY).click(); await act(layer(page), 'md-del').click();
  await expect(act(layer(page), 'md-open', TODAY)).toHaveCount(0);
  await back(page);
  await act(home(page), 'mood-w', 'proud').click(); await act(home(page), 'mood-save').click();
  await expect(home(page).locator('[data-mind-saved]')).toHaveText('적어 둠');
  go();
  await expect(page.getByText('적어 뒀어요')).toBeVisible();
  expect(srv.state.moods.filter(m => m.day === TODAY)).toMatchObject([{ words: ['proud'] }]);
});

test('낱말: 기본 낱말·내 낱말을 지우고 같은 낱말을 새로 더한 뒤 되돌려도 둘이 되지 않고, 이미 있는 낱말은 안내한다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(home(page), 'open', 'words').click();
  await act(layer(page), 'w-del', 'calm').click(); await expect(undo(page)).toBeVisible();
  await addWord(page, '차분함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await ctrlZ(page);
  await expect(page.getByText('이미 있는 낱말이에요')).toBeVisible();
  expect(kindOf(srv, 'word').map(t => [t.slot, t.body]).sort()).toEqual([[0, null], [null, '차분함']].sort());
  await expect(act(layer(page), 'w-edit', 'calm')).toHaveCount(1);
  // 새로 더한 것을 지우면 정말 사라진다(뒤에 숨은 같은 낱말이 없음)
  await act(layer(page), 'w-del', 'calm').click(); await expect(act(layer(page), 'w-edit', 'calm')).toHaveCount(0);
  // 내 낱말
  await addWord(page, '든든함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await act(layer(page), 'w-del', '든든함').click(); await expect.poll(() => kindOf(srv, 'word').length).toBe(1); await expect(undo(page)).toBeVisible();
  await addWord(page, '든든함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await ctrlZ(page);
  await expect(page.getByText('이미 있는 낱말이에요')).toBeVisible();
  expect(kindOf(srv, 'word').filter(t => t.body === '든든함')).toHaveLength(1);
});

test('낱말: 이미 있는 낱말을 저장하면 짧게 알리고 아무것도 넣지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(home(page), 'open', 'words').click(); await addWord(page, '피곤함');
  await expect(page.getByText('이미 있는 낱말이에요')).toBeVisible();
  expect(srv.writes()).toEqual([]);
});

test('말해보기: 지운 예시 자리가 다른 기기에서 바뀌었으면 되돌리기가 그 글을 덮거나 지우지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(home(page), 'open', 'practice').click();
  const sheet = page.locator('#mindPhraseSheet'), first = act(layer(page), 'pr-edit', '0');
  const hide = async () => { await first.click(); await sheet.locator('[data-mind-sheet="del"]').click(); await expect(undo(page)).toBeVisible(); };
  const other = async body => { kindOf(srv, 'phrase').find(t => t.body == null).body = body; await undo(page).click(); await expect(page.getByText('다른 곳에서 바뀌어 되돌리지 않았어요')).toBeVisible(); await expect(layer(page).getByText(body)).toBeVisible(); };
  // 고치지 않은 예시(되돌리기 = 숨긴 줄 빼기)
  await hide(); await other('가짜 다른 기기 문장');
  expect(kindOf(srv, 'phrase').map(t => t.body)).toEqual(['가짜 다른 기기 문장']);
  // 고친 예시(되돌리기 = 전 글로)
  await layer(page).getByText('가짜 다른 기기 문장').click(); await sheet.locator('[data-mind-sheet="del"]').click(); await expect(undo(page)).toBeVisible();
  await other('가짜 또 바뀐 문장');
  expect(kindOf(srv, 'phrase').map(t => t.body)).toEqual(['가짜 또 바뀐 문장']);
});

test('곁에 둘 말: 뺀 말을 다시 담은 뒤 되돌려도 하나만 남는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(home(page), 'open', 'lines').click();
  const keep = act(layer(page), 'ln-keep');
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(1);
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(0); await expect(undo(page)).toBeVisible();
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(1);
  await ctrlZ(page);
  await expect(page.getByText('이미 담은 말이에요')).toBeVisible();
  expect(kindOf(srv, 'line')).toHaveLength(1); await expect(keep).toHaveAttribute('aria-pressed', 'true');
});
