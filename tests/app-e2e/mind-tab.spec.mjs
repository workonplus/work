import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openMind, pause, U, ago, FULL } from './helpers/mind-server.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// MIND-TAB(설계 docs/design/mind-tab.md, 결정 docs/design/approved/mind-tab.md): 생활 › 마음챙김 칸.
// 가짜 서버·가짜 글만. 시계 2026-10-06(화) 10:00 KST. 전체 기능 작업공간(생활 + full_app)에서만 칸이 있다.
test.use({ hasTouch: true });
const view = page => page.evaluate(() => window.KPTURouter?.current);
const home = page => page.locator('#mindView .mind-home');
const layer = page => page.locator('#mindLayer');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const SEED = () => ({
  pauses: [pause(1), pause(2, { outcome: 'edit', final: '가짜 고친 답', helped: ['time'], created_at: ago(60 * 26), review_at: ago(60 * 25) })],
  controls: [{ id: U(31), day: '2026-10-05', what: '가짜 일', did: ['한 것 하나'], next: '', outside: '밖의 것', created_at: ago(900) }],
  moods: [{ day: '2026-10-04', words: ['tired', 'proud'], line: '가짜 한 줄' }],
  texts: [{ id: U(41), kind: 'line', line_id: 1, created_at: ago(100) }],
});

test('폰 412: [생활] 하위 탭에 [마음챙김], 첫 화면 차례, 다시 볼 글 줄에 받은 말이 없음, 넘침 없음', async ({ page }) => {
  const { errors } = await openMind(page, SEED());
  await expect.poll(() => view(page)).toBe('mind');
  await expect(page.locator('#mindView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '하루 기록', '돌아보기', '마음챙김', '경조사', '준비']);
  await expect(home(page).locator('.mind-box')).toHaveCount(6);
  const heads = await home(page).locator('.mind-box').evaluateAll(list => list.map(b => (b.querySelector('.mind-h') || b.querySelector('.mind-a')).textContent.replace(/\s+/g, ' ').trim()));
  expect(heads).toEqual(['잠깐 멈춤', '통제할 수 있는 것과 그렇지 않은 것', '오늘 마음', '이렇게 말해보기', '곁에 둘 말', '마음챙김 돌아보기']);
  const row = home(page).locator('[data-mind="review"]');
  await expect(row).toHaveCount(1);
  await expect(row.locator('.mind-a')).toHaveText('다시 볼 글');
  await expect(row.locator('.mind-b')).toHaveText(/에 넣음 · 10분 뒤$/);
  await expect(home(page)).not.toContainText('가짜 받은 말'); await expect(home(page)).not.toContainText('가짜 답');
  // 진한 주 단추는 화면에 하나, 보내기·점수·연속 날짜 글자가 없다
  await expect(home(page).locator('button.primary')).toHaveCount(1);
  await expect(home(page)).not.toContainText(/보내기|점수|연속|목표|하는 편|것 같아요/);
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

for (const width of [344, 412]) test(`폭 ${width}: 긴 칸 이름이 잘리지 않고 두 줄로 꺾인다`, async ({ page }) => {
  await openMind(page, { width, ...SEED() });
  const a = home(page).locator('[data-mind="open"][data-v="done"] .mind-a');
  await expect(a).toBeVisible();
  const m = await a.evaluate(el => ({ clip: el.scrollWidth - el.clientWidth, text: el.textContent.replace(/\s+/g, ' ').trim(), h: el.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(m.clip).toBeLessThanOrEqual(0); expect(m.text).toBe('통제할 수 있는 것과 그렇지 않은 것');
  expect(m.h).toBeGreaterThanOrEqual(m.line - 1);
  expect(await over(page)).toBeLessThanOrEqual(0);
  await home(page).locator('[data-mind="open"][data-v="done"]').click();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText(/통제할 수 있는 것과\s+그렇지 않은 것/);
  expect(await layer(page).locator('.mind-layer-title').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  expect(await over(page)).toBeLessThanOrEqual(0);
});

test('폰 412: 잠깐 멈춤 — 적는 동안 초점 유지, [넣어 두기] → 서버 저장, 하단바는 남고 뒤로가기는 한 겹', async ({ page }) => {
  const { srv, errors } = await openMind(page, {});
  await home(page).locator('[data-mind="open-pause"]').click();
  await expect(layer(page)).toBeVisible();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('잠깐 멈춤');
  const save = layer(page).locator('[data-mind="p-save"]');
  await expect(save).toBeDisabled();
  const said = layer(page).locator('#mindSaid');
  await said.pressSequentially('가짜 말 한 줄');
  await expect(said).toBeFocused(); await expect(said).toHaveValue('가짜 말 한 줄');
  await expect(save).toBeEnabled();
  // 겹은 하단바 위에서 끝나고 하단바는 남는다
  const geo = await page.evaluate(() => { const l = document.getElementById('mindLayer').getBoundingClientRect(), b = document.querySelector('#appView .mobile-tabs').getBoundingClientRect(); return { gap: b.top - l.bottom, top: l.top, w: l.width - innerWidth }; });
  expect(geo.gap).toBeGreaterThanOrEqual(-1); expect(geo.top).toBe(0); expect(geo.w).toBe(0);
  await layer(page).locator('[data-mind="p-place"][data-v="meeting"]').click();
  await layer(page).locator('[data-mind="p-first"][data-v="breath"]').click();
  await layer(page).locator('[data-mind="p-other"]').first().click();
  await expect(layer(page).locator('#mindOther')).toHaveValue('급해서 짧게 말했을 수도');
  await expect(said).toHaveValue('가짜 말 한 줄');
  // 정말 부당한 말일 수도 → 선 긋기 문장이 나오고 누르면 답 칸에
  await layer(page).locator('[data-mind="p-unfair"]').click();
  await layer(page).locator('[data-mind="p-line"]').first().click();
  await expect(layer(page).locator('#mindReply')).toHaveValue('그 표현은 받아들이기 어려워요. 내용만 말해 주세요.');
  await layer(page).locator('[data-mind="p-when"][data-v="1h"]').click();
  await layer(page).locator('[data-mind="p-save"]').click();
  await expect(layer(page)).toBeHidden();
  await expect.poll(() => srv.writes().length).toBe(1);
  const body = srv.writes()[0].body;
  expect(srv.writes()[0]).toMatchObject({ method: 'POST', name: 'pauses' });
  expect(body).toMatchObject({ said: '가짜 말 한 줄', place: 'meeting', first: ['breath'], other: '급해서 짧게 말했을 수도', unfair: true, workspace_id: 'w', outcome: null });
  expect(Date.parse(body.review_at) - Date.parse(body.created_at)).toBe(3600000);
  await expect(home(page).locator('[data-mind="review"] .mind-b')).toHaveText(/1시간 뒤$/);
  await expect(home(page)).not.toContainText('가짜 말 한 줄');
  // 뒤로가기는 겹 하나만 닫는다(화면은 그대로 마음챙김). 넣어 둔 뒤 다시 열면 빈 칸, 적다가 닫은 글은 다시 열면 그대로(말없이 버리지 않음).
  await home(page).locator('[data-mind="open-pause"]').click();
  await expect(layer(page)).toBeVisible();
  await expect(layer(page).locator('#mindSaid')).toHaveValue('');
  await layer(page).locator('#mindReply').fill('가짜 쓰던 답');
  await page.goBack();
  await expect(layer(page)).toBeHidden();
  expect(await view(page)).toBe('mind');
  await home(page).locator('[data-mind="open-pause"]').click();
  await expect(layer(page).locator('#mindReply')).toHaveValue('가짜 쓰던 답');
  expect(srv.writes().length).toBe(1);
  expect(errors).toEqual([]);
});

test('폰 412: 다시 보기 — [고쳐 씀] 저장, 알림은 고른 말 그대로, 도움이 된 것, 삭제 + [되돌리기]', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await home(page).locator('[data-mind="review"]').click();
  await expect(layer(page)).toContainText('가짜 받은 말 1');
  await expect(layer(page).locator('[data-mind="r-out"]')).toHaveText(['그대로 둠', '안 보냄']);
  await layer(page).locator('[data-mind="r-edit"]').click();
  await layer(page).locator('#mindEdit').fill('가짜 새 답');
  await layer(page).locator('[data-mind="r-edit-save"]').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0]).toMatchObject({ method: 'PATCH', name: 'pauses', body: { outcome: 'edit', final: '가짜 새 답', helped: ['breath'] } });
  await expect(page.locator('.kptu-notice, [data-small-notice], .small-notice').first()).toContainText('고쳐 씀');
  await expect(layer(page).locator('[data-mind="copy"]')).toBeVisible();
  await layer(page).locator('[data-mind="r-help"][data-v="time"]').click();
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes()[1].body).toEqual({ helped: ['breath', 'time'] });
  await expect(home(page).locator('[data-mind="review"]')).toHaveCount(0);
  await layer(page).locator('[data-mind="p-del"]').click();
  await expect(layer(page)).toBeHidden();
  await expect.poll(() => srv.state.pauses.length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => srv.state.pauses.length).toBe(2);
  expect(srv.writes().at(-1)).toMatchObject({ method: 'POST', name: 'pauses', body: { id: U(1), final: '가짜 새 답' } });
});

test('폰 412: 오늘 마음 저장(하루 한 줄) · 저장 실패면 되돌리고 알림', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  const line = home(page).locator('[data-mind-bind="mood"]'), save = home(page).locator('[data-mind="mood-save"]');
  await expect(save).toBeDisabled();
  await line.pressSequentially('가짜 오늘');
  await expect(line).toBeFocused(); await expect(save).toBeEnabled();
  await home(page).locator('[data-mind="mood-w"][data-v="calm"]').click();
  await expect(home(page).locator('[data-mind="mood-w"][data-v="calm"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(home(page).locator('[data-mind-bind="mood"]')).toHaveValue('가짜 오늘');
  // 낱말은 모두 같은 색(고르지 않은 것끼리)
  const colors = await home(page).locator('[data-mind="mood-w"][aria-pressed="false"]').evaluateAll(list => [...new Set(list.map(b => getComputedStyle(b).color))]);
  expect(colors).toHaveLength(1);
  await home(page).locator('[data-mind="mood-save"]').click();
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes().map(c => c.method)).toEqual(['PATCH', 'POST']);
  expect(srv.writes()[1].body).toMatchObject({ words: ['calm'], line: '가짜 오늘' });
  await expect(home(page).locator('[data-mind-saved]')).toHaveText('적어 둠');
  // 지난 날: 적은 날만(빈 날 칸·달력 없음)
  await home(page).locator('[data-mind="open"][data-v="moods"]').click();
  await expect(layer(page).locator('.mind-row')).toHaveCount(2);
  await expect(layer(page).locator('.mind-row').nth(1)).toContainText('피곤함 · 뿌듯함');
  await layer(page).locator('[data-mind="back"]').first().click();
  // 실패: 두 칸 저장이 실패하면 목록에서 빠지고 알림, 쓴 글은 칸에 그대로 → 다시 저장하면 들어간다
  await home(page).locator('[data-mind="open"][data-v="done"]').click();
  await layer(page).locator('#mindWhat').fill('가짜 실패 일');
  await layer(page).locator('#mindNext').fill('가짜 다음 일');
  srv.state.fail.add('POST controls');
  await layer(page).locator('[data-mind="c-save"]').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(layer(page).locator('.mind-ctrl')).toHaveCount(1);
  await expect(layer(page).locator('#mindWhat')).toHaveValue('가짜 실패 일');
  await expect(layer(page).locator('#mindNext')).toHaveValue('가짜 다음 일');
  await layer(page).locator('[data-mind="c-save"]').click();
  await expect(layer(page).locator('.mind-ctrl')).toHaveCount(2);
  await expect(layer(page).locator('#mindWhat')).toHaveValue('');
  expect(srv.state.controls[0]).toMatchObject({ what: '가짜 실패 일', next: '가짜 다음 일' });
});

test('폰 412: 저장이 실패해도 쓴 글을 잃지 않는다 — 잠깐 멈춤은 쓰던 겹이 다시 열리고, 고쳐 쓰기·내 말은 쓰던 칸이 다시 열린다', async ({ page }) => {
  const { srv, errors } = await openMind(page, SEED());
  // 잠깐 멈춤 [넣어 두기] 실패 → 같은 글로 겹이 다시 열림 → 다시 누르면 저장
  await home(page).locator('[data-mind="open-pause"]').click();
  await layer(page).locator('#mindSaid').fill('가짜 잃으면 안 되는 말');
  await layer(page).locator('#mindReply').fill('가짜 잃으면 안 되는 답');
  srv.state.fail.add('POST pauses');
  await layer(page).locator('[data-mind="p-save"]').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('잠깐 멈춤');
  await expect(layer(page).locator('#mindSaid')).toHaveValue('가짜 잃으면 안 되는 말');
  await expect(layer(page).locator('#mindReply')).toHaveValue('가짜 잃으면 안 되는 답');
  expect(srv.state.pauses).toHaveLength(2);
  await layer(page).locator('[data-mind="p-save"]').click();
  await expect.poll(() => srv.state.pauses.length).toBe(3);
  expect(srv.state.pauses[0]).toMatchObject({ said: '가짜 잃으면 안 되는 말', reply: '가짜 잃으면 안 되는 답' });
  await expect(layer(page)).toBeHidden();
  // 저장된 뒤 새로 열면 빈 칸(초안이 남지 않음)
  await home(page).locator('[data-mind="open-pause"]').click();
  await expect(layer(page).locator('#mindSaid')).toHaveValue('');
  await page.goBack();
  await expect(layer(page)).toBeHidden();
  // 다시 보기 [고쳐 씀] 저장 실패 → 고치던 글 그대로 고치는 칸
  await home(page).locator('[data-mind="review"]').first().click();
  await layer(page).locator('[data-mind="r-edit"]').click();
  await layer(page).locator('#mindEdit').fill('가짜 고치던 답');
  srv.state.fail.add('PATCH pauses');
  await layer(page).locator('[data-mind="r-edit-save"]').click();
  await expect(layer(page).locator('#mindEdit')).toHaveValue('가짜 고치던 답');
  await layer(page).locator('[data-mind="r-edit-save"]').click();
  await expect.poll(() => srv.state.pauses.some(p => p.final === '가짜 고치던 답')).toBe(true);
  await expect(layer(page).locator('#mindEdit')).toHaveCount(0);
  await page.goBack();
  await expect(layer(page)).toBeHidden();
  // 이렇게 말해보기 [저장] 실패 → 쓰던 글로 아래 창이 다시 열림
  await home(page).locator('[data-mind="open"][data-v="practice"]').click();
  await layer(page).locator('[data-mind="pr-cat"][data-v="refuse"]').click();
  await layer(page).locator('[data-mind="pr-edit"][data-v="0"]').click();
  const sheet = page.locator('#mindPhraseSheet');
  await sheet.locator('#mindPhrase').fill('가짜 쓰던 내 말');
  srv.state.fail.add('POST texts');
  await sheet.locator('[data-mind-sheet="save"]').click();
  await expect(sheet.locator('#mindPhrase')).toHaveValue('가짜 쓰던 내 말');
  await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 쓰던 내 말')).toBe(true);
  await expect(sheet).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('폰 412: 두 칸 적기 — 그렇지 않은 것에는 할 일로 바꾸는 단추가 없고, 저장하면 목록에', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await home(page).locator('[data-mind="open"][data-v="done"]').click();
  await layer(page).locator('#mindWhat').fill('가짜 제안서');
  await layer(page).locator('#mindDid').fill('자료를 고쳤다');
  await layer(page).locator('#mindDid').press('Enter');
  await expect(layer(page).locator('.mind-did')).toHaveCount(1);
  await expect(layer(page).locator('#mindWhat')).toHaveValue('가짜 제안서');
  await layer(page).locator('#mindOut').fill('심사 기준');
  await expect(layer(page).locator('.mind-sunk button')).toHaveText(['저장']);
  await expect(layer(page)).not.toContainText('오늘 기록에서');
  await layer(page).locator('[data-mind="c-save"]').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0].body).toMatchObject({ what: '가짜 제안서', did: ['자료를 고쳤다'], outside: '심사 기준', next: '' });
  await expect(layer(page).locator('.mind-ctrl')).toHaveCount(1);
  await expect(layer(page).locator('#mindWhat')).toHaveValue('');
});

test('폰 412: 이렇게 말해보기(내 말로 고쳐 저장) · 곁에 둘 말(종류 줄·담기·다른 말·영화·드라마는 장면)', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await home(page).locator('[data-mind="open"][data-v="practice"]').click();
  await layer(page).locator('[data-mind="pr-cat"][data-v="refuse"]').click();
  await layer(page).locator('[data-mind="pr-edit"][data-v="0"]').click();
  const sheet = page.locator('#mindPhraseSheet');
  await expect(sheet.locator('#mindPhrase')).toHaveValue('이번엔 어렵겠어요. 다음 주라면 할 수 있어요.');
  await sheet.locator('#mindPhrase').fill('가짜 내 말');
  await sheet.locator('[data-mind-sheet="save"]').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0].body).toMatchObject({ kind: 'phrase', tag: 'refuse', slot: 0, body: '가짜 내 말' });
  await expect(layer(page).locator('.mind-row').first()).toContainText('가짜 내 말'); await expect(layer(page).locator('.mind-row').first()).toContainText('내 말');
  await layer(page).locator('[data-mind="back"]').first().click();
  await expect(home(page).locator('[data-mind="open"][data-v="practice"] .mind-b')).toHaveText('내 말 1개');
  // 곁에 둘 말
  await home(page).locator('[data-mind="open"][data-v="lines"]').click();
  await expect(layer(page).locator('.mind-say')).not.toBeEmpty();
  await expect(layer(page).locator('.mind-kind')).toHaveText(/옮긴 말|풀어 쓴 글|영화·드라마 장면/);
  await expect(layer(page).locator('.mind-src')).toHaveText(/ · /);
  await layer(page).locator('[data-mind="ln-cat"][data-v="영화·드라마"]').click();
  await expect(layer(page).locator('.mind-kind')).toHaveText('영화·드라마 장면');
  const first = await layer(page).locator('.mind-say').textContent();
  await layer(page).locator('[data-mind="ln-next"]').click();
  await expect(layer(page).locator('.mind-say')).not.toHaveText(first);
  await expect(layer(page).locator('.mind-kind')).toHaveText('영화·드라마 장면');
  await layer(page).locator('[data-mind="ln-keep"]').click();
  await expect(layer(page).locator('[data-mind="ln-keep"]')).toHaveText('담음 ✓');
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes()[1].body.kind).toBe('line'); expect(srv.writes()[1].body.line_id).toBeGreaterThanOrEqual(25); expect(srv.writes()[1].body.body).toBeUndefined();
  await layer(page).locator('[data-mind="ln-view"][data-v="kept"]').click();
  await expect(layer(page).locator('.mind-row')).toHaveCount(2);
  // 갈래 줄은 줄 안에서만 밀린다(화면 넘침 없음)
  expect(await over(page)).toBeLessThanOrEqual(0);
});

test('폰 412: 마음챙김 돌아보기는 횟수만 · [모두 삭제]는 몇 개인지 보이고 한 번 물은 뒤 통째로 지운다', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await home(page).locator('[data-mind="open"][data-v="look"]').click();
  await expect(layer(page).locator('.mind-layer-title')).toHaveText('마음챙김 돌아보기');
  await expect(layer(page).locator('.mind-kv0')).toContainText('2번');
  await expect(layer(page).locator('.mind-box .mind-h')).toHaveText(['다시 본 뒤', '도움이 됐다고 표시한 것', '어디서', '요일', '때', '적은 것']);
  await expect(layer(page)).not.toContainText(/하는 편|것 같아요|지난달|보다|점/);
  const bars = await layer(page).locator('.mind-bar > i').evaluateAll(list => [...new Set(list.map(i => getComputedStyle(i).backgroundColor))]);
  expect(bars).toHaveLength(1);
  await layer(page).locator('[data-mind="back"]').first().click();
  await home(page).locator('[data-mind="wipe"]').click();
  // 지워질 개수 = 멈춘 글 2 + 두 칸 1 + 오늘 마음 1 + 담은 말 1
  await expect(page.getByText('마음챙김 칸에 적은 것 5개를 모두 삭제해요. 되돌릴 수 없어요.')).toBeVisible();
  await expect(page.locator('.kptu-ask')).toHaveCount(1);
  expect(srv.state.wiped).toBe(0);
  await page.locator('.kptu-ask button', { hasText: '모두 삭제' }).click();
  await expect.poll(() => srv.state.wiped).toBe(1);
  await expect(home(page).locator('[data-mind="review"]')).toHaveCount(0);
  await expect(home(page).locator('[data-mind="open"][data-v="lines"] .mind-b')).toHaveText('아직 담은 말 없음');
});

test('전체 기능 키가 없는 작업공간: [마음챙김] 줄이 없고 주소로 들어와도 홈, 표를 부르지 않는다', async ({ page }) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const { srv, errors } = await openMind(page, { features: OPERATOR_MENU_FEATURES.filter(f => f !== 'calls'), ...SEED() });
  await expect.poll(() => view(page)).toBe('home');
  expect(srv.state.calls).toEqual([]);
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  await expect(page.locator('#habitsView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '하루 기록']);
  await expect(page.locator('#mindLayer')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('DB가 아직 없거나 서버가 거절: 칸에 아무것도 그리지 않고 홈으로, 앱은 그대로 돈다', async ({ page }) => {
  const { srv, errors } = await openMind(page, { noTable: true });
  await expect.poll(() => view(page)).toBe('home');
  await expect(page.locator('#mindView .mind-home')).toHaveCount(0);
  expect(srv.writes()).toEqual([]);
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  expect(errors).toEqual([]);
});

test('PC 1280: 왼쪽 메뉴 [생활] 아래 [마음챙김], 겹은 오른쪽 칸이고 첫 화면은 그대로 보인다', async ({ page }) => {
  const { errors } = await openMind(page, { width: 1280, height: 860, ...SEED() });
  await expect.poll(() => view(page)).toBe('mind');
  await expect(page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn')).toHaveText(['습관', '옷장', '식물', '하루 기록', '돌아보기', '마음챙김', '경조사', '준비']);
  await expect(home(page)).toBeVisible();
  expect(await home(page).evaluate(el => el.getBoundingClientRect().width)).toBeLessThanOrEqual(520);
  await home(page).locator('[data-mind="open-pause"]').click();
  await expect(layer(page)).toBeVisible();
  const g = await page.evaluate(() => { const l = document.getElementById('mindLayer').getBoundingClientRect(); return { w: Math.round(l.width), right: Math.round(innerWidth - l.right), h: Math.round(l.height - innerHeight) }; });
  expect(g).toEqual({ w: 480, right: 0, h: 0 });
  await expect(layer(page).locator('.mind-close')).toBeVisible(); await expect(layer(page).locator('.mind-back')).toBeHidden();
  await expect(home(page).locator('[data-mind="open-pause"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(layer(page)).toBeHidden();
  expect(await over(page)).toBeLessThanOrEqual(0);
  expect(errors).toEqual([]);
});

test('로그인 이어 가기 알림이 와도 쓰던 글과 열린 겹이 그대로, 고쳐 쓰던 답은 겹을 닫았다 열어도 남는다', async ({ page }) => {
  const { srv, errors } = await openMind(page, SEED());
  const again = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:session-changed', { detail: { session: window.KPTURuntime.session.read() } })));
  await home(page).locator('[data-mind-bind="mood"]').fill('가짜 쓰던 한 줄');
  await home(page).locator('[data-mind="open-pause"]').click();
  await layer(page).locator('#mindSaid').fill('가짜 쓰던 말');
  await again();
  await expect(layer(page).locator('#mindSaid')).toHaveValue('가짜 쓰던 말');
  await layer(page).locator('[data-mind="p-save"]').click();
  await expect.poll(() => srv.state.pauses.some(p => p.said === '가짜 쓰던 말')).toBe(true);
  await expect(home(page).locator('[data-mind-bind="mood"]')).toHaveValue('가짜 쓰던 한 줄');
  await home(page).locator('[data-mind="review"]').last().click();
  await layer(page).locator('[data-mind="r-edit"]').click();
  await layer(page).locator('#mindEdit').fill('가짜 고치던 답');
  await page.goBack(); await expect(layer(page)).toBeHidden();
  await home(page).locator('[data-mind="review"]').last().click();
  await layer(page).locator('[data-mind="r-edit"]').click();
  await expect(layer(page).locator('#mindEdit')).toHaveValue('가짜 고치던 답');
  expect(errors).toEqual([]);
});
