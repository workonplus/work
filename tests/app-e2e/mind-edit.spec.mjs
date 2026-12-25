import { test, expect } from '@playwright/test';
import { openMind, pause, U, ago } from './helpers/mind-server.mjs';

// MIND-고치기(이슈 #5215, 2026-12-25 사용자 결정): 마음챙김의 모든 기록은 추가·수정·삭제할 수 있다. 앱이 넣어 둔 예시(오늘 마음·말해보기 문장)도 같다.
// 지운 예시는 다시 열어도(다른 기기) 되살아나지 않고, 지우면 [되돌리기]. 모두 한 장 안 그 자리에서(MIND-한장). 가짜 서버·가짜 글만. 시계 2026-10-06(화) 10:00 KST.
test.use({ hasTouch: true });
const home = page => page.locator('#mindView .mind-page');
const act = (page, name, v) => home(page).locator(`[data-mind="${name}"]${v == null ? '' : `[data-v="${v}"]`}`);
const body = (page, k) => home(page).locator(`[data-mind-sec="${k}"] .mind-body`);
// 묶음을 펼친다(이미 펼쳐 있으면 그대로 — PC의 읽는 말).
const open = async (page, k) => { if (!await body(page, k).count()) await act(page, 'sec', k).click(); await expect(body(page, k)).toBeVisible(); };
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const words = page => act(page, 'mood-w').allTextContents();
const undo = page => page.getByRole('button', { name: '되돌리기' });
const save = page => act(page, 'save');
const sizes = [[412, 860], [360, 800], [344, 800], [880, 900], [1280, 860]];
const SEED = () => ({
  pauses: [pause(1), pause(2, { outcome: 'keep', helped: ['time'], created_at: ago(60 * 26), review_at: ago(60 * 25) })],
  controls: [{ id: U(31), day: '2026-10-05', what: '가짜 일', did: ['한 것 하나'], next: '', outside: '밖의 것', created_at: ago(900) }],
  moods: [{ day: '2026-10-06', words: ['calm'], line: '오늘 줄' }, { day: '2026-10-04', words: ['tired', 'proud'], line: '가짜 한 줄' }],
  texts: [{ id: U(41), kind: 'own', body: '가짜 구절', source: '가짜 책', created_at: ago(100) }],
});

for (const [width, height] of sizes) test(`폭 ${width}: 오늘 마음 예시 추가·수정·삭제·되돌리기, 다시 열어도 지운 예시가 되살아나지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height }), field = page.locator('#mindWord');
  expect(await words(page)).toHaveLength(12);
  await act(page, 'words').click();
  // 추가(Enter로 저장)
  await field.fill('든든함'); await field.press('Enter');
  await expect(act(page, 'w-edit', '든든함')).toBeVisible(); await expect(field).toHaveValue('');
  // 넣어 둔 예시 수정
  await act(page, 'w-edit', 'calm').click(); await expect(field).toHaveValue('차분함'); await expect(field).toBeFocused();
  await field.fill('편안함'); await act(page, 'w-save').click();
  await expect(act(page, 'w-edit', '편안함')).toBeVisible(); await expect(act(page, 'w-edit', 'calm')).toHaveCount(0);
  // 넣어 둔 예시 삭제 → 되돌리기 → 다시 삭제
  await act(page, 'w-del', 'proud').click(); await expect(act(page, 'w-edit', 'proud')).toHaveCount(0);
  await undo(page).click(); await expect(act(page, 'w-edit', 'proud')).toBeVisible();
  await act(page, 'w-del', 'proud').click(); await expect(act(page, 'w-edit', 'proud')).toHaveCount(0);
  // 고친 예시를 지우면 원래 예시로 되살아나지 않는다
  await act(page, 'w-del', '편안함').click();
  await expect(act(page, 'w-edit', '편안함')).toHaveCount(0); await expect(act(page, 'w-edit', 'calm')).toHaveCount(0);
  await expect.poll(() => srv.state.texts.filter(t => t.kind === 'word').map(t => [t.slot, t.body]).sort()).toEqual([[0, null], [1, null], [null, '든든함']].sort());
  expect(await over(page)).toBeLessThanOrEqual(0);
  await page.goBack(); // 예시 수정 한 겹
  const want = ['고마움', '설렘', '그저 그럼', '피곤함', '답답함', '서운함', '불안함', '화남', '가라앉음', '외로움', '든든함'];
  await expect(act(page, 'mood-w')).toHaveText(want);
  await act(page, 'mood-w', '든든함').click(); await act(page, 'mood-save').click();
  await expect.poll(() => srv.state.moods[0]?.words).toEqual(['든든함']);
  // 다른 기기에서 여는 것과 같게: 서버 줄만으로 새로 연다
  const again = await openMind(page, { width, height, texts: srv.state.texts, moods: srv.state.moods });
  expect(await words(page)).toEqual(want);
  await expect(act(page, 'mood-w', '든든함')).toHaveAttribute('aria-pressed', 'true');
  expect([...errors, ...again.errors]).toEqual([]);
});

test('예시: 이미 있는 예시는 두 번 들어가지 않고, 저장이 실패하면 쓰던 글이 남고, 고르던 예시를 지워도 고른 것은 보인다', async ({ page }) => {
  const { srv } = await openMind(page, {}), field = page.locator('#mindWord');
  await act(page, 'mood-w', 'tired').click(); await act(page, 'words').click();
  await field.fill('피곤함'); await act(page, 'w-save').click();
  await expect(page.getByText('이미 있는 예시예요')).toBeVisible(); expect(srv.writes()).toEqual([]);
  srv.state.fail.add('POST texts');
  await field.fill('후련함'); await act(page, 'w-save').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible(); await expect(field).toHaveValue('후련함');
  await act(page, 'w-save').click(); await expect(act(page, 'w-edit', '후련함')).toBeVisible();
  await act(page, 'w-del', 'tired').click(); await expect.poll(() => srv.state.texts.length).toBe(2);
  await home(page).getByRole('button', { name: '완료' }).click();
  await expect(act(page, 'mood-w', 'tired')).toHaveAttribute('aria-pressed', 'true');
  await act(page, 'mood-w', 'tired').click(); await expect(act(page, 'mood-w', 'tired')).toHaveCount(0);
});

for (const [width, height] of sizes) test(`폭 ${width}: 이렇게 말해보기 — 예시·내 문장 추가·수정·삭제, 지운 예시는 되살아나지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height });
  await open(page, 'practice');
  const b = body(page, 'practice'), rows = act(page, 'pr-copy'), field = page.locator('#mindPhrase');
  await expect(b.locator('.mind-sub')).toHaveText(['가까운 사람', '동료', '어른']);
  const n = await rows.count(); expect(n).toBe(14);
  const text = '오늘 좀 지쳐 보여요. 무슨 일 있었어요?';
  await b.getByText(text).click(); await act(page, 'pr-del').click(); await expect(b.getByText(text)).toHaveCount(0);
  await undo(page).click(); await expect(b.getByText(text)).toBeVisible(); await expect.poll(() => srv.state.texts.length).toBe(0);
  await b.getByText(text).click(); await act(page, 'pr-del').click(); await expect(rows).toHaveCount(n - 1);
  // 예시를 고친 뒤 지우면 그 자리가 사라진다(예시로 돌아가지 않음), 되돌리면 고친 글로
  await act(page, 'pr-edit', 'ask/10').click(); await field.fill('가짜 고친 예시'); await save(page).click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 고친 예시')).toBe(true);
  await b.getByText('가짜 고친 예시').click(); await act(page, 'pr-del').click(); await expect(rows).toHaveCount(n - 2);
  await undo(page).click(); await expect(b.getByText('가짜 고친 예시')).toBeVisible();
  // 내 문장 추가 → 수정 → 삭제
  await act(page, 'pr-edit', 'ask/new').click(); await expect(field).toBeFocused(); await field.fill('가짜 내 문장'); await save(page).click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 내 문장')).toBe(true);
  await b.getByText('가짜 내 문장').click(); await field.fill('가짜 새 문장'); await save(page).click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 새 문장' && t.slot === null)).toBe(true);
  await b.getByText('가짜 새 문장').click(); await act(page, 'pr-del').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 새 문장')).toBe(false);
  expect(await over(page)).toBeLessThanOrEqual(0);
  const again = await openMind(page, { width, height, texts: srv.state.texts }); await open(page, 'practice');
  await expect(b.getByText('가짜 고친 예시')).toBeVisible(); await expect(b.getByText(text)).toHaveCount(0);
  expect([...errors, ...again.errors]).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[4]]) test(`폭 ${width}: 잠깐 멈춤 글 수정·다시 고르기·삭제(다시 보기 전에도)·되돌리기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() }), said = page.locator('#mindSaid'), box = body(page, 'pause').locator('.mind-form');
  await open(page, 'pause'); await act(page, 'review', U(1)).click(); await act(page, 'p-edit').click();
  await expect(said).toHaveValue('가짜 받은 말 1');
  await expect(home(page).locator('[data-mind="p-when"][aria-pressed="true"]')).toHaveCount(0);
  const due = srv.state.pauses[0].review_at;
  await said.fill('가짜 고친 받은 말');
  srv.state.fail.add('PATCH pauses'); await save(page).click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible(); await expect(said).toHaveValue('가짜 고친 받은 말');
  await save(page).click();
  await expect(said).toHaveCount(0); await expect(box).toContainText('가짜 고친 받은 말'); // 저장하면 펼친 기록으로 돌아온다
  await expect.poll(() => srv.state.pauses[0].said).toBe('가짜 고친 받은 말');
  expect(srv.state.pauses[0].review_at).toBe(due); expect(srv.state.pauses[0].outcome).toBeNull();
  // 고른 뒤에도 다시 고를 수 있다
  await act(page, 'r-out', 'drop').click(); await expect.poll(() => srv.state.pauses[0].outcome).toBe('drop');
  await act(page, 'r-out', 'keep').click(); await expect.poll(() => srv.state.pauses[0].outcome).toBe('keep');
  await expect(act(page, 'r-out', 'keep')).toHaveAttribute('aria-pressed', 'true');
  // 다시 보기 전 글도 지울 수 있다
  const two = await openMind(page, { width, height, ...SEED() });
  await open(page, 'pause'); await act(page, 'review', U(1)).click(); await act(page, 'p-del').click();
  await expect.poll(() => two.srv.state.pauses.length).toBe(1);
  await undo(page).click(); await expect.poll(() => two.srv.state.pauses.length).toBe(2);
  expect([...errors, ...two.errors]).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[4]]) test(`폭 ${width}: 두 칸 적은 것 수정·삭제·되돌리기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await open(page, 'done'); await act(page, 'c-edit', U(31)).click();
  await expect(page.locator('#mindWhat')).toHaveValue('가짜 일'); await expect(act(page, 'c-edit')).toHaveCount(0);
  await page.locator('#mindWhat').fill('가짜 고친 일'); await page.locator('#mindDid').fill('한 것 둘'); await save(page).click();
  await expect(act(page, 'c-edit', U(31))).toContainText('가짜 고친 일');
  await expect.poll(() => srv.state.controls[0]).toMatchObject({ what: '가짜 고친 일', did: ['한 것 하나', '한 것 둘'], day: '2026-10-05', outside: '밖의 것' });
  await act(page, 'c-edit', U(31)).click(); await act(page, 'c-del').click();
  await expect.poll(() => srv.state.controls.length).toBe(0);
  await undo(page).click(); await expect.poll(() => srv.state.controls.length).toBe(1);
  expect(errors).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[4]]) test(`폭 ${width}: 지난 날 마음 수정·삭제·되돌리기, 오늘 것은 위 칸에서`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await act(page, 'past').click(); await expect(act(page, 'md-open')).toHaveCount(1);
  await act(page, 'md-open', '2026-10-04').click();
  await act(page, 'md-w', 'proud').click(); await page.locator('#mindLine').fill('가짜 고친 줄'); await save(page).click();
  await expect(act(page, 'md-open', '2026-10-04')).toContainText('가짜 고친 줄');
  await expect.poll(() => srv.state.moods.find(m => m.day === '2026-10-04')).toMatchObject({ words: ['tired'], line: '가짜 고친 줄' });
  await act(page, 'md-open', '2026-10-04').click(); await act(page, 'md-del').click();
  await expect.poll(() => srv.state.moods.length).toBe(1); await expect(body(page, 'mood')).toContainText('지난 날 없음');
  await undo(page).click(); await expect(act(page, 'md-open')).toHaveCount(1);
  await page.locator('#mindMood').fill('가짜 고친 오늘'); await act(page, 'mood-save').click();
  await expect.poll(() => srv.state.moods.find(m => m.day === '2026-10-06')?.line).toBe('가짜 고친 오늘');
  expect(srv.state.moods).toHaveLength(2); expect(errors).toEqual([]);
});

for (const [width, height] of [sizes[0], sizes[4]]) test(`폭 ${width}: 내 구절 추가·수정·삭제·되돌리기, 담은 말 빼기`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() }), text = page.locator('#mindOwnText'), src = page.locator('#mindOwnSrc');
  await open(page, 'lines'); await act(page, 'ln-view', 'kept').click();
  await act(page, 'ln-own-edit', U(41)).click(); await expect(src).toHaveValue('가짜 책');
  await text.fill('가짜 고친 구절'); await src.fill(''); await save(page).click();
  await expect.poll(() => srv.state.texts[0]).toMatchObject({ body: '가짜 고친 구절', source: null });
  await act(page, 'ln-own').click(); await text.fill('가짜 새 구절'); await save(page).click();
  await expect.poll(() => srv.state.texts.length).toBe(2);
  await act(page, 'ln-own-edit').first().click(); await act(page, 'ln-own-del').click(); await expect.poll(() => srv.state.texts.length).toBe(1);
  await undo(page).click(); await expect.poll(() => srv.state.texts.length).toBe(2);
  await act(page, 'ln-view', 'one').click(); await act(page, 'ln-keep').click(); await expect(act(page, 'ln-keep')).toHaveText('담음 ✓'); await act(page, 'ln-view', 'kept').click();
  await act(page, 'ln-unkeep').click(); await expect.poll(() => srv.state.texts.some(t => t.kind === 'line')).toBe(false);
  expect(errors).toEqual([]);
});

test('폰 412: 적은 것이 많으면 다섯 줄까지 보이고 [n개 더]로 모두 — 줄에서 고른 기록은 늘 보인다', async ({ page }) => {
  const { errors } = await openMind(page, { pauses: Array.from({ length: 12 }, (_, i) => pause(i + 1, { outcome: 'keep', created_at: ago(60 * (i + 1)) })) });
  await open(page, 'pause'); await expect(act(page, 'review')).toHaveCount(5);
  await home(page).getByText('7개 더').click(); await expect(act(page, 'review')).toHaveCount(12);
  expect(errors).toEqual([]);
});

// ── 되돌리기는 그사이 바뀐 줄을 덮지도 지우지도 않는다(PR #5234 검토에서 찾은 것). ──
const ctrlZ = page => page.evaluate(() => { document.activeElement?.blur(); document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', ctrlKey: true, bubbles: true, cancelable: true })); });
const TODAY = '2026-10-06', kindOf = (srv, kind) => srv.state.texts.filter(t => t.kind === kind);
const addWord = async (page, text) => { await page.locator('#mindWord').fill(text); await act(page, 'w-save').click(); };
const dropToday = async page => { await act(page, 'mood-del').click(); await expect(act(page, 'mood-del')).toHaveCount(0); await expect(undo(page)).toBeVisible(); };

for (const [width, height] of [sizes[0], sizes[3]]) test(`폭 ${width}: 오늘 마음 삭제 → 새로 저장 → Ctrl+Z 여도 새 글이 그대로 남는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  await dropToday(page);
  await act(page, 'mood-w', 'proud').click(); await home(page).locator('[data-mind-bind="mood"]').fill('가짜 새 줄'); await act(page, 'mood-save').click();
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
  await expect(page.locator('#mindMood')).toHaveValue('가짜 다른 기기 줄');
});

test('오늘 마음: 지우기가 서버에 늦게 닿는 동안 새로 저장해도 새 글이 지워지지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  let go; const held = new Promise(done => { go = done; });
  await page.route(/app_mind_moods/, async r => { if (r.request().method() === 'DELETE') await held; await r.fallback(); });
  await act(page, 'mood-del').click(); await expect(act(page, 'mood-del')).toHaveCount(0);
  await act(page, 'mood-w', 'proud').click(); await act(page, 'mood-save').click();
  await expect(act(page, 'mood-del')).toBeVisible(); // 화면에는 바로 적힌다
  go();
  await expect(page.getByText('적어 뒀어요')).toBeVisible();
  expect(srv.state.moods.filter(m => m.day === TODAY)).toMatchObject([{ words: ['proud'] }]);
});

test('오늘 마음 예시: 넣어 둔 것·내 것을 지우고 같은 것을 새로 더한 뒤 되돌려도 둘이 되지 않고, 이미 있으면 안내한다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(page, 'words').click();
  await act(page, 'w-del', 'calm').click(); await expect(undo(page)).toBeVisible();
  await addWord(page, '차분함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await expect(page.getByText('저장했어요')).toBeVisible(); // 저장 알림이 뜬 뒤에 되돌린다(늦게 뜬 저장 알림이 안내를 덮지 않게)
  await ctrlZ(page);
  await expect(page.getByText('이미 있는 예시예요')).toBeVisible();
  expect(kindOf(srv, 'word').map(t => [t.slot, t.body]).sort()).toEqual([[0, null], [null, '차분함']].sort());
  await expect(act(page, 'w-edit', 'calm')).toHaveCount(1);
  // 새로 더한 것을 지우면 정말 사라진다(뒤에 숨은 같은 예시가 없음)
  await act(page, 'w-del', 'calm').click(); await expect(act(page, 'w-edit', 'calm')).toHaveCount(0);
  // 내가 더한 것
  await addWord(page, '든든함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await act(page, 'w-del', '든든함').click(); await expect.poll(() => kindOf(srv, 'word').length).toBe(1); await expect(undo(page)).toBeVisible();
  await addWord(page, '든든함'); await expect.poll(() => kindOf(srv, 'word').length).toBe(2);
  await expect(page.getByText('저장했어요')).toBeVisible(); // 저장 알림이 뜬 뒤에 되돌린다(늦게 뜬 저장 알림이 안내를 덮지 않게)
  await ctrlZ(page);
  await expect(page.getByText('이미 있는 예시예요')).toBeVisible();
  expect(kindOf(srv, 'word').filter(t => t.body === '든든함')).toHaveLength(1);
});

test('오늘 마음 예시: 이미 있는 것을 저장하면 짧게 알리고 아무것도 넣지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(page, 'words').click(); await addWord(page, '피곤함');
  await expect(page.getByText('이미 있는 예시예요')).toBeVisible();
  expect(srv.writes()).toEqual([]);
});

test('말해보기: 지운 예시 자리가 다른 기기에서 바뀌었으면 되돌리기가 그 글을 덮거나 지우지 않는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await open(page, 'practice');
  const first = act(page, 'pr-edit', 'ask/10');
  const hide = async () => { await first.click(); await act(page, 'pr-del').click(); await expect(undo(page)).toBeVisible(); };
  const other = async text => { kindOf(srv, 'phrase').find(t => t.body == null).body = text; await undo(page).click(); await expect(page.getByText('다른 곳에서 바뀌어 되돌리지 않았어요')).toBeVisible(); await expect(body(page, 'practice').getByText(text)).toBeVisible(); };
  // 고치지 않은 예시(되돌리기 = 숨긴 줄 빼기)
  await hide(); await other('가짜 다른 기기 문장');
  expect(kindOf(srv, 'phrase').map(t => t.body)).toEqual(['가짜 다른 기기 문장']);
  // 고친 예시(되돌리기 = 전 글로)
  await body(page, 'practice').getByText('가짜 다른 기기 문장').click(); await act(page, 'pr-del').click(); await expect(undo(page)).toBeVisible();
  await other('가짜 또 바뀐 문장');
  expect(kindOf(srv, 'phrase').map(t => t.body)).toEqual(['가짜 또 바뀐 문장']);
});

test('곁에 둘 말: 뺀 말을 다시 담은 뒤 되돌려도 하나만 남는다', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await open(page, 'lines');
  const keep = act(page, 'ln-keep');
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(1);
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(0); await expect(undo(page)).toBeVisible();
  await keep.click(); await expect.poll(() => kindOf(srv, 'line').length).toBe(1);
  await ctrlZ(page);
  await expect(page.getByText('이미 담은 말이에요')).toBeVisible();
  expect(kindOf(srv, 'line')).toHaveLength(1); await expect(keep).toHaveAttribute('aria-pressed', 'true');
});
