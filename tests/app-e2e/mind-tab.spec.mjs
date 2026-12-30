import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openMind, pause, U, ago, FULL } from './helpers/mind-server.mjs';
import { OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';

// MIND-한장(결정 docs/design/approved/mind-onepage.md): 생활 › 휴식 칸 한 장. 묶음 다섯이 한 줄씩, 누른 줄만 그 자리에서 펼친다.
// 가짜 서버·가짜 글만. 시계 2026-10-06(화) 10:00 KST. 전체 기능 작업공간(생활 + full_app)에서만 칸이 있다.
test.use({ hasTouch: true });
const WIDTHS = [[1280, 860], [880, 900], [412, 860], [360, 800], [344, 800]];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const home = page => page.locator('#mindView .mind-page');
const act = (page, name, v) => home(page).locator(`[data-mind="${name}"]${v == null ? '' : `[data-v="${v}"]`}`);
const sec = (page, k) => home(page).locator(`[data-mind-sec="${k}"]`);
const body = (page, k) => sec(page, k).locator('.mind-body');
const over = page => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// 아직 담지 않은 글감 하나를 담는다. 보이는 글감은 무작위라, 이미 담은 것이 나왔을 때 [담기]를 누르면 거꾸로 빠진다 — 그때는 다음 글로 넘긴다.
const keepNew = async page => {
  const keep = act(page, 'ln-keep');
  await expect(keep).toBeVisible();
  while (await keep.getAttribute('aria-pressed') === 'true') { const say = home(page).locator('.mind-say'), was = await say.textContent(); await act(page, 'ln-next').click(); await expect(say).not.toHaveText(was); }
  await keep.click(); await expect(keep).toHaveAttribute('aria-pressed', 'true');
};
const NAMES = ['잠깐 멈춤', '통제할 수 있는 것과 그렇지 않은 것', '오늘 마음', '이렇게 말해보기', '곁에 둘 말'];
const SEED = () => ({
  pauses: [pause(1), pause(2, { outcome: 'edit', final: '가짜 고친 답', helped: ['time'], created_at: ago(60 * 26), review_at: ago(60 * 25) })],
  controls: [{ id: U(31), day: '2026-10-05', what: '가짜 일', did: ['한 것 하나'], next: '', outside: '밖의 것', created_at: ago(900) }],
  moods: [{ day: '2026-10-04', words: ['tired', 'proud'], line: '가짜 한 줄' }],
  texts: [{ id: U(41), kind: 'line', line_id: 1, created_at: ago(100) }],
});

for (const [width, height] of WIDTHS) test(`한 장 ${width}: 묶음 다섯이 이름 · 요약 · 펼침 표시로, 누른 줄만 그 자리에서 펼치고 뒤로가기로 접는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, ...SEED() });
  const wide = width >= 1100;
  await expect.poll(() => view(page)).toBe('mind');
  if (width === 412) await expect(page.locator('#mindView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '준비', '공부']);
  expect((await home(page).locator('.mind-t').allTextContents()).map(t => t.replace(/\s+/g, ' '))).toEqual(NAMES);
  await expect(home(page).locator('.mind-head .kptu-chev')).toHaveCount(5);
  await expect(sec(page, 'pause').locator('.mind-s')).toHaveText('다시 볼 글 1개 · 10분 뒤');
  await expect(sec(page, 'done').locator('.mind-s')).toHaveText('적은 일 1개');
  await expect(sec(page, 'mood').locator('.mind-s').first()).toHaveText('아직 안 적음');
  await expect(sec(page, 'practice').locator('.mind-s')).toHaveText('문장 80개');
  await expect(sec(page, 'lines').locator('.mind-s')).toHaveText('글감 196개 · 담은 말 1개');
  // 오늘 마음은 늘 열려 있다. PC는 읽는 말 둘도 처음부터 펼침.
  const opened = () => home(page).locator('[data-mind-sec]:has(.mind-body)').evaluateAll(l => l.map(e => e.dataset.mindSec));
  expect(await opened()).toEqual(wide ? ['mood', 'practice', 'lines'] : ['mood']);
  await expect(act(page, 'mood-w', 'calm')).toBeVisible();
  // 줄에는 받은 말·답 글이 없고, 채운 단추는 [멈춤] 하나. 없앤 것: 휴식 돌아보기·횟수
  await expect(home(page)).not.toContainText(/가짜 받은 말|가짜 답|돌아보기|이번 달|점수|연속|목표|보내기|모두 삭제/);
  await expect(home(page).locator('button.primary')).toHaveText(['멈춤']);
  // 이름은 잘리지 않는다
  for (const t of await home(page).locator('.mind-t').all()) expect(await t.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  // 펼치기: 폰은 한 번에 하나, 누른 제목 줄은 제자리
  await act(page, 'sec', 'pause').click();
  await expect(body(page, 'pause')).toBeVisible();
  const before = await sec(page, 'done').evaluate(el => el.getBoundingClientRect().top);
  await act(page, 'sec', 'done').click();
  await expect(body(page, 'done')).toBeVisible();
  expect(await opened()).toEqual(wide ? ['pause', 'done', 'mood', 'practice', 'lines'] : ['done', 'mood']);
  if (wide) expect(Math.abs(await sec(page, 'done').evaluate(el => el.getBoundingClientRect().top) - before)).toBeLessThanOrEqual(1);
  expect(await over(page)).toBeLessThanOrEqual(0);
  await page.goBack();
  await expect(body(page, 'done')).toHaveCount(0);
  expect(await view(page)).toBe('mind');
  if (wide) { await page.keyboard.press('Escape'); await expect(body(page, 'pause')).toHaveCount(0); }
  // PC는 왼쪽 적는 것 · 오른쪽 읽는 말
  const x = await home(page).locator('[data-mind-sec]').evaluateAll(l => l.map(e => Math.round(e.getBoundingClientRect().left)));
  if (wide) { expect(new Set(x.slice(0, 3)).size).toBe(1); expect(new Set(x.slice(3)).size).toBe(1); expect(x[3]).toBeGreaterThan(x[0] + 300); } else expect(new Set(x).size).toBe(1);
  expect(srv.writes()).toEqual([]); expect(errors).toEqual([]);
});

for (const scheme of ['light', 'dark']) test(`구분감 ${scheme}: 묶음마다 얇은 테두리 한 덩어리, 바탕보다 진한(어두운 테마는 밝은) 제목 띠, 밝은 속, 간격 10, 그림자·묶음별 색 없음`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await openMind(page, SEED());
  await act(page, 'sec', 'pause').click(); await expect(body(page, 'pause')).toBeVisible();
  const m = await home(page).evaluate(root => {
    const px = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const lum = c => { px.clearRect(0, 0, 1, 1); px.fillStyle = c; px.fillRect(0, 0, 1, 1); const [r, g, b] = [...px.getImageData(0, 0, 1, 1).data].map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
    const cs = el => getComputedStyle(el), secs = [...root.querySelectorAll('[data-mind-sec]')], ratio = (a, b) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
    return secs.map((s, i) => { const band = s.querySelector('.mind-band'), r = s.getBoundingClientRect(), bg = lum(cs(band).backgroundColor);
      return { line: parseFloat(cs(s).borderTopWidth), side: parseFloat(cs(s).borderLeftWidth), shadow: cs(s).boxShadow, band: cs(band).backgroundColor, bandL: bg, inL: lum(cs(s).backgroundColor), pageL: lum(getComputedStyle(document.body).backgroundColor), weight: +cs(s.querySelector('.mind-t')).fontWeight,
        name: ratio(lum(cs(s.querySelector('.mind-t')).color), bg), sum: ratio(lum(cs(s.querySelector('.mind-s')).color), bg), h: band.getBoundingClientRect().height, gap: i ? r.top - secs[i - 1].getBoundingClientRect().bottom : null }; });
  });
  expect(new Set(m.map(x => x.band)).size).toBe(1);
  for (const x of m) {
    expect(x.line).toBeGreaterThan(0); expect(x.line).toBeLessThanOrEqual(1); expect(x.side).toBeGreaterThan(0); expect(x.shadow).toBe('none');
    if (scheme === 'light') { expect(x.bandL).toBeLessThan(x.pageL - .05); expect(x.inL).toBeGreaterThan(x.pageL); } else { expect(x.bandL).toBeGreaterThan(x.pageL + .01); expect(x.bandL).toBeGreaterThan(x.inL + .005); }
    expect(x.weight).toBeGreaterThanOrEqual(600); expect(x.name).toBeGreaterThanOrEqual(7); expect(x.sum).toBeGreaterThanOrEqual(4.5);
    expect(x.h).toBeLessThanOrEqual(44); if (x.gap != null) expect(Math.abs(x.gap - 10)).toBeLessThanOrEqual(1);
  }
  // 속 줄 사이는 가는 선
  expect(await body(page, 'pause').locator('.mind-row').nth(1).evaluate(el => parseFloat(getComputedStyle(el).borderTopWidth))).toBeGreaterThan(0);
});

test('폰 412: 잠깐 멈춤 — 적는 동안 초점 유지, [넣어 두기] → 서버 저장, 적다 접어도 글이 남고 뒤로가기는 한 겹', async ({ page }) => {
  const { srv, errors } = await openMind(page, {});
  await act(page, 'open-pause').click();
  const f = body(page, 'pause'), save = act(page, 'save'), said = page.locator('#mindSaid');
  await expect(said).toBeFocused(); await expect(save).toBeDisabled();
  await said.pressSequentially('가짜 말 한 줄');
  await expect(said).toBeFocused(); await expect(save).toBeEnabled();
  await act(page, 'p-place', 'meeting').click(); await act(page, 'p-first', 'breath').click();
  await expect(page.locator('#mindFact')).toBeHidden(); // 나눠 보기는 접혀 있다
  await f.locator('summary').click();
  await act(page, 'p-other', '급해서 짧게 말했을 수도').click();
  await expect(page.locator('#mindOther')).toHaveValue('급해서 짧게 말했을 수도');
  await expect(said).toHaveValue('가짜 말 한 줄');
  // 정말 부당한 말일 수도 → 선 긋기 문장이 나오고 누르면 답 칸에
  await act(page, 'p-unfair').click(); await act(page, 'p-line', '0').click();
  await expect(page.locator('#mindReply')).toHaveValue('저를 생각해서 하는 말인 건 알아요. 근데 그 말은 저한테 좀 아파요.');
  await act(page, 'p-when', '1h').click(); await save.click();
  await expect(f.locator('.mind-form')).toHaveCount(0);
  await expect.poll(() => srv.writes().length).toBe(1);
  const sent = srv.writes()[0].body;
  expect(srv.writes()[0]).toMatchObject({ method: 'POST', name: 'pauses' });
  expect(sent).toMatchObject({ said: '가짜 말 한 줄', place: 'meeting', first: ['breath'], other: '급해서 짧게 말했을 수도', unfair: true, workspace_id: 'w', outcome: null });
  expect(Date.parse(sent.review_at) - Date.parse(sent.created_at)).toBe(3600000);
  await expect(act(page, 'review')).toHaveText(/회의1시간 뒤$/);
  await expect(home(page)).not.toContainText('가짜 말 한 줄');
  // 다시 열면 빈 칸, 적다가 닫은 글은 다시 열면 그대로. 뒤로가기는 칸 → 묶음 차례로 하나씩.
  await act(page, 'open-pause').click(); await expect(said).toHaveValue('');
  await page.locator('#mindReply').fill('가짜 쓰던 답');
  await page.goBack(); await expect(f.locator('.mind-form')).toHaveCount(0); await expect(f).toBeVisible();
  await page.goBack(); await expect(f).toHaveCount(0); expect(await view(page)).toBe('mind');
  await act(page, 'open-pause').click(); await expect(page.locator('#mindReply')).toHaveValue('가짜 쓰던 답');
  // [취소]는 쓰던 글을 버린다
  await act(page, 'cancel').click(); await act(page, 'open-pause').click(); await expect(page.locator('#mindReply')).toHaveValue('');
  expect(srv.writes().length).toBe(1); expect(errors).toEqual([]);
});

test('폰 412: 다시 보기 — [고쳐 씀] 저장, 알림은 고른 말 그대로, 도움이 된 것, 삭제 + [되돌리기]', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await act(page, 'sec', 'pause').click(); await act(page, 'review', U(1)).click();
  const box = body(page, 'pause').locator('.mind-form');
  await expect(box).toContainText('가짜 받은 말 1'); await expect(act(page, 'review', U(1))).toHaveAttribute('aria-expanded', 'true');
  await expect(act(page, 'r-out')).toHaveText(['그대로 둠', '고쳐 씀', '안 보냄']);
  await act(page, 'r-out', 'edit').click();
  await expect(page.locator('#mindEdit')).toBeFocused();
  await page.locator('#mindEdit').fill('가짜 새 답'); await act(page, 'save').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0]).toMatchObject({ method: 'PATCH', name: 'pauses', body: { outcome: 'edit', final: '가짜 새 답', helped: ['breath'] } });
  await expect(page.locator('.kptu-notice, [data-small-notice], .small-notice').first()).toContainText('고쳐 씀');
  await expect(act(page, 'copy')).toBeVisible();
  await act(page, 'r-help', 'time').click();
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes()[1].body).toEqual({ helped: ['breath', 'time'] });
  await expect(sec(page, 'pause').locator('.mind-s')).toHaveText('적은 것 2개');
  await act(page, 'p-del').click();
  await expect(box).toHaveCount(0);
  await expect.poll(() => srv.state.pauses.length).toBe(1);
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => srv.state.pauses.length).toBe(2);
  expect(srv.writes().at(-1)).toMatchObject({ method: 'POST', name: 'pauses', body: { id: U(1), final: '가짜 새 답' } });
});

test('폰 412: 오늘 마음 저장(하루 한 줄) · 오늘 것 삭제 · 저장 실패면 되돌리고 알림', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  const line = page.locator('#mindMood'), save = act(page, 'mood-save');
  await expect(save).toBeDisabled();
  await line.pressSequentially('가짜 오늘');
  await expect(line).toBeFocused(); await expect(save).toBeEnabled();
  // SAVE1: 되돌리면 꺼지고, 다시 쓰면 켜진다
  await line.fill(''); await expect(save).toHaveAttribute('data-save-state', 'off'); await line.fill('가짜 오늘'); await expect(save).toHaveAttribute('data-save-state', 'on');
  await act(page, 'mood-w', 'calm').click();
  await expect(act(page, 'mood-w', 'calm')).toHaveAttribute('aria-pressed', 'true');
  await expect(line).toHaveValue('가짜 오늘');
  const colors = await home(page).locator('[data-mind="mood-w"][aria-pressed="false"]').evaluateAll(list => [...new Set(list.map(b => getComputedStyle(b).color))]);
  expect(colors).toHaveLength(1);
  await save.click();
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes().map(c => c.method)).toEqual(['PATCH', 'POST']);
  expect(srv.writes()[1].body).toMatchObject({ words: ['calm'], line: '가짜 오늘' });
  await expect(save).toHaveAttribute('data-save-state', 'saved'); await line.fill('가짜 오늘 더'); await expect(save).toBeEnabled(); await line.fill('가짜 오늘'); await expect(save).toBeDisabled();
  await expect(sec(page, 'mood').locator('.mind-s').first()).toHaveText('차분함');
  // 지난 날: 적은 날만(오늘은 위 칸)
  await act(page, 'past').click();
  await expect(act(page, 'md-open')).toHaveCount(1); await expect(act(page, 'md-open')).toContainText('피곤함 · 뿌듯함');
  // 오늘 것 삭제 → 되돌리기
  await act(page, 'mood-del').click();
  await expect.poll(() => srv.state.moods.length).toBe(1); await expect(line).toHaveValue('');
  await page.getByRole('button', { name: '되돌리기' }).click();
  await expect.poll(() => srv.state.moods.length).toBe(2); await expect(line).toHaveValue('가짜 오늘');
  // 실패: 두 칸 저장이 실패하면 목록에서 빠지고 알림, 쓴 글은 칸에 그대로 → 다시 저장하면 들어간다
  await act(page, 'sec', 'done').click(); await act(page, 'c-new').click();
  await page.locator('#mindWhat').fill('가짜 실패 일'); await page.locator('#mindNext').fill('가짜 다음 일');
  srv.state.fail.add('POST controls');
  await act(page, 'save').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(act(page, 'c-edit')).toHaveCount(1);
  await expect(page.locator('#mindWhat')).toHaveValue('가짜 실패 일'); await expect(page.locator('#mindNext')).toHaveValue('가짜 다음 일');
  await act(page, 'save').click();
  await expect(act(page, 'c-edit')).toHaveCount(2);
  expect(srv.state.controls[0]).toMatchObject({ what: '가짜 실패 일', next: '가짜 다음 일' });
});

test('폰 412: 저장이 실패해도 쓴 글을 잃지 않는다 — 쓰던 칸이 그대로 다시 열린다(잠깐 멈춤·고쳐 씀·내 말·내 구절)', async ({ page }) => {
  const { srv, errors } = await openMind(page, SEED());
  await act(page, 'open-pause').click();
  await page.locator('#mindSaid').fill('가짜 잃으면 안 되는 말'); await page.locator('#mindReply').fill('가짜 잃으면 안 되는 답');
  srv.state.fail.add('POST pauses'); await act(page, 'save').click();
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(page.locator('#mindSaid')).toHaveValue('가짜 잃으면 안 되는 말'); await expect(page.locator('#mindReply')).toHaveValue('가짜 잃으면 안 되는 답');
  expect(srv.state.pauses).toHaveLength(2);
  await act(page, 'save').click(); await expect.poll(() => srv.state.pauses.length).toBe(3);
  await act(page, 'open-pause').click(); await expect(page.locator('#mindSaid')).toHaveValue(''); await page.goBack();
  // 고쳐 씀
  await act(page, 'review', U(1)).click(); await act(page, 'r-out', 'edit').click(); await page.locator('#mindEdit').fill('가짜 고치던 답');
  srv.state.fail.add('PATCH pauses'); await act(page, 'save').click();
  await expect(page.locator('#mindEdit')).toHaveValue('가짜 고치던 답');
  await act(page, 'save').click(); await expect.poll(() => srv.state.pauses.some(p => p.final === '가짜 고치던 답')).toBe(true);
  await expect(page.locator('#mindEdit')).toHaveCount(0);
  // 이렇게 말해보기 · 곁에 둘 말
  await act(page, 'sec', 'practice').click(); await act(page, 'pr-edit', 'ask/10').click(); await page.locator('#mindPhrase').fill('가짜 쓰던 내 말');
  srv.state.fail.add('POST texts'); await act(page, 'save').click();
  await expect(page.locator('#mindPhrase')).toHaveValue('가짜 쓰던 내 말');
  await act(page, 'save').click(); await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 쓰던 내 말')).toBe(true);
  await act(page, 'sec', 'lines').click(); await act(page, 'ln-own').click(); await page.locator('#mindOwnText').fill('가짜 구절'); await page.locator('#mindOwnSrc').fill('가짜 수첩');
  srv.state.fail.add('POST texts'); await act(page, 'save').click();
  await expect(page.locator('#mindOwnText')).toHaveValue('가짜 구절'); await expect(page.locator('#mindOwnSrc')).toHaveValue('가짜 수첩');
  await act(page, 'save').click(); await expect.poll(() => srv.state.texts.some(t => t.body === '가짜 구절' && t.source === '가짜 수첩')).toBe(true);
  expect(errors).toEqual([]);
});

test('폰 412: 두 칸 적기 — 추가를 누르지 않은 글도 함께 저장, 저장하면 목록에', async ({ page }) => {
  const { srv } = await openMind(page, {});
  await act(page, 'sec', 'done').click(); await act(page, 'c-new').click();
  await page.locator('#mindWhat').fill('가짜 제안서');
  await page.locator('#mindDid').fill('자료를 고쳤다'); await page.locator('#mindDid').press('Enter');
  await expect(body(page, 'done').locator('.mind-did')).toHaveCount(1); await expect(page.locator('#mindDid')).toBeFocused();
  await expect(page.locator('#mindWhat')).toHaveValue('가짜 제안서');
  await page.locator('#mindDid').fill('먼저 물었다'); await page.locator('#mindOut').fill('심사 기준');
  await act(page, 'save').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0].body).toMatchObject({ what: '가짜 제안서', did: ['자료를 고쳤다', '먼저 물었다'], outside: '심사 기준', next: '' });
  await expect(act(page, 'c-edit')).toHaveCount(1); await expect(page.locator('#mindWhat')).toHaveCount(0);
});

test('폰 412: 이렇게 말해보기(내 말로 고쳐 저장) · 곁에 둘 말(종류 줄·담기·다른 말·영화·드라마는 장면)', async ({ page }) => {
  const { srv } = await openMind(page, SEED());
  await act(page, 'sec', 'practice').click(); await act(page, 'pr-cat', 'refuse').click(); await act(page, 'pr-edit', 'refuse/10').click();
  await expect(page.locator('#mindPhrase')).toHaveValue('말해줘서 고마워요. 근데 오늘은 제가 좀 지쳐서, 다음에 같이 해요.');
  await page.locator('#mindPhrase').fill('가짜 내 말'); await act(page, 'save').click();
  await expect.poll(() => srv.writes().length).toBe(1);
  expect(srv.writes()[0].body).toMatchObject({ kind: 'phrase', tag: 'refuse', slot: 10, body: '가짜 내 말' });
  await expect(act(page, 'pr-edit', 'refuse/10')).toHaveText('가짜 내 말 내 말');
  await expect(body(page, 'practice').locator('.mind-sub')).toHaveText(['가까운 사람', '동료', '어른']);
  await expect(sec(page, 'practice').locator('.mind-s')).toHaveText('문장 80개 · 내 말 1개');
  // 곁에 둘 말
  await act(page, 'sec', 'lines').click();
  const b = body(page, 'lines'), say = b.locator('.mind-say'), kind = b.locator('.mind-kind');
  await expect(body(page, 'practice')).toHaveCount(0); await expect(say).not.toBeEmpty();
  await expect(kind).toHaveText(/옮긴 말|우리 옛글|풀어 쓴 글|앱에서 쓴 글|영화·드라마 장면/);
  await act(page, 'ln-cat', '영화·드라마').click();
  await expect(kind).toHaveText('영화·드라마 장면'); await expect(b.locator('.mind-src')).toHaveText(/ · /);
  const first = await say.textContent();
  await act(page, 'ln-next').click(); await expect(say).not.toHaveText(first); await expect(kind).toHaveText('영화·드라마 장면');
  await act(page, 'ln-keep').click(); await expect(act(page, 'ln-keep')).toHaveText('담음 ✓');
  await expect.poll(() => srv.writes().length).toBe(2);
  expect(srv.writes()[1].body.kind).toBe('line'); expect(srv.writes()[1].body.line_id).toBeGreaterThanOrEqual(25); expect(srv.writes()[1].body.body).toBeUndefined();
  await act(page, 'ln-view', 'kept').click(); await expect(b.locator('.mind-row')).toHaveCount(2);
  expect(await over(page)).toBeLessThanOrEqual(0); // 갈래 줄은 줄 안에서만 밀린다
});

test('전체 기능 키가 없는 작업공간: [휴식] 줄이 없고 주소로 들어와도 홈, 표를 부르지 않는다', async ({ page }) => {
  asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
  const { srv, errors } = await openMind(page, { features: OPERATOR_MENU_FEATURES.filter(f => f !== 'calls'), ...SEED() });
  await expect.poll(() => view(page)).toBe('home');
  expect(srv.state.calls).toEqual([]);
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  await expect(page.locator('#habitsView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '일기']);
  await expect(page.locator('#mindView .mind-page')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('DB가 아직 없거나 서버가 거절: 칸에 아무것도 그리지 않고 홈으로, 앱은 그대로 돈다', async ({ page }) => {
  const { srv, errors } = await openMind(page, { noTable: true });
  await expect.poll(() => view(page)).toBe('home');
  await expect(page.locator('#mindView .mind-page')).toHaveCount(0);
  expect(srv.writes()).toEqual([]);
  await page.locator('#appView .mobile-tabs button[data-menu-id="life"]').click();
  await expect.poll(() => view(page)).toBe('habits');
  expect(errors).toEqual([]);
});

test('PC 1280: 왼쪽 메뉴 [생활] 아래 [휴식], 폰은 하단바 위 탭 줄', async ({ page }) => {
  await openMind(page, { width: 1280, height: 860, ...SEED() });
  await expect(page.locator('#appNav [data-nav-sub="life"] .nav-sub-btn')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '준비', '공부']);
  await page.setViewportSize({ width: 412, height: 860 });
  await expect(page.locator('#mindView > [data-menu-sub-tabs] button')).toHaveText(['습관', '옷장', '식물', '일기', '휴식', '경조사', '준비', '공부']);
});

for (const [width, height] of [WIDTHS[0], WIDTHS[2]]) test(`열 때 한 번에 최종 모양 ${width}: 서버가 늦어도 묶음·요약·높이가 바뀌며 그려지지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width, height, query: '?view=habits', ...SEED() });
  let go; srv.state.hold = new Promise(r => { go = r; });
  const seen = page.evaluate(() => new Promise(done => { const out = new Set(); let n = 0; const tick = () => { const p = document.querySelector('#mindView:not([hidden]) .mind-page'); if (p?.getClientRects().length) { out.add(JSON.stringify([...p.querySelectorAll('[data-mind-sec]')].map(s => [s.querySelector('.mind-head').textContent, Math.round(s.getBoundingClientRect().height)]))); n++; } if (n > 25) done([...out]); else requestAnimationFrame(tick); }; tick(); }));
  void page.evaluate(() => { window.KPTURouter.go('mind'); });
  await page.waitForTimeout(400); go();
  expect(await seen).toHaveLength(1); expect(errors).toEqual([]);
});

for (const first of [false, true]) test(`적는 중인 칸은 다른 묶음 저장이 끝나도 갈리지 않는다(같은 입력칸·같은 글)${first ? ' · 이미 담은 글감이 먼저 나올 때' : ''}`, async ({ page }) => {
  if (first) await page.addInitScript(() => { Math.random = () => 0; }); // 첫 글감 = SEED가 담아 둔 1번
  const { srv, errors } = await openMind(page, { width: 1280, height: 860, ...SEED() });
  await keepNew(page);
  let go; srv.state.hold = new Promise(r => { go = r; });
  await act(page, 'ln-next').click(); await keepNew(page);
  await act(page, 'c-new').or(act(page, 'sec', 'done')).first().click(); await act(page, 'c-new').click();
  await page.locator('#mindWhat').pressSequentially('가짜 쓰는 중');
  await page.locator('#mindWhat').evaluate(el => { window.__same = el; });
  go(); await expect.poll(() => srv.writes().length).toBe(2);
  await expect(sec(page, 'lines').locator('.mind-s')).toContainText('담은 말 3개');
  expect(await page.evaluate(() => window.__same === document.getElementById('mindWhat') && window.__same === document.activeElement)).toBe(true);
  await expect(page.locator('#mindWhat')).toHaveValue('가짜 쓰는 중'); expect(errors).toEqual([]);
});

test('폭이 바뀌면(폴드·창): 쓰던 글과 칸이 그대로, 좁아지면 적던 묶음 하나만 펼침', async ({ page }) => {
  const { errors } = await openMind(page, { width: 1280, height: 860, ...SEED() });
  await act(page, 'open-pause').click(); await page.locator('#mindSaid').fill('가짜 쓰던 말');
  await page.setViewportSize({ width: 412, height: 860 });
  await expect(body(page, 'practice')).toHaveCount(0); await expect(page.locator('#mindSaid')).toHaveValue('가짜 쓰던 말');
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(body(page, 'practice')).toBeVisible(); await expect(page.locator('#mindSaid')).toHaveValue('가짜 쓰던 말');
  await page.goBack(); await page.goBack(); await expect(body(page, 'pause')).toHaveCount(0); expect(await view(page)).toBe('mind');
  expect(errors).toEqual([]);
});

test('로그인 이어 가기 알림이 와도 쓰던 글과 펼친 칸이 그대로, 고쳐 쓰던 답은 접었다 열어도 남고, 다른 화면에 다녀와도 쓰던 글이 남는다', async ({ page }) => {
  const { srv, errors } = await openMind(page, SEED());
  const again = () => page.evaluate(() => window.dispatchEvent(new CustomEvent('kptu:session-changed', { detail: { session: window.KPTURuntime.session.read() } })));
  await page.locator('#mindMood').fill('가짜 쓰던 한 줄');
  await act(page, 'open-pause').click(); await page.locator('#mindSaid').fill('가짜 쓰던 말');
  await again();
  await expect(page.locator('#mindSaid')).toHaveValue('가짜 쓰던 말');
  await page.evaluate(() => window.KPTURouter.go('habits')); await expect.poll(() => view(page)).toBe('habits');
  await page.evaluate(() => window.KPTURouter.go('mind')); await expect.poll(() => view(page)).toBe('mind');
  await expect(body(page, 'pause')).toHaveCount(0); await expect(page.locator('#mindMood')).toHaveValue('가짜 쓰던 한 줄');
  await act(page, 'open-pause').click(); await expect(page.locator('#mindSaid')).toHaveValue('가짜 쓰던 말');
  await act(page, 'save').click(); await expect.poll(() => srv.state.pauses.some(p => p.said === '가짜 쓰던 말')).toBe(true);
  await act(page, 'review', U(1)).click(); await act(page, 'r-out', 'edit').click(); await page.locator('#mindEdit').fill('가짜 고치던 답');
  await page.goBack(); await page.goBack(); await expect(body(page, 'pause').locator('.mind-form')).toHaveCount(0);
  await act(page, 'review', U(1)).click(); await act(page, 'r-out', 'edit').click();
  await expect(page.locator('#mindEdit')).toHaveValue('가짜 고치던 답'); expect(errors).toEqual([]);
});

// ── 다시 읽기와 저장의 겹침 ── 들어올 때 다시 읽은 답(저장 앞의 줄들)이 늦게 와도, 그사이 더하거나 고치거나 지운 것이 화면에서 바뀌지 않는다.
const reads = srv => srv.state.calls.filter(c => c.method === 'GET' && c.name === 'texts').length;
// 떠 있는 읽기가 모두 답을 받고 화면이 그린 뒤까지.
const settled = async (page, srv) => { await expect.poll(() => srv.state.reading).toBe(0); await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))); };
// 다른 화면에 다녀와 다시 읽기가 떠 있는 채로 만든다. 돌려준 함수를 부르면 옛 줄로 된 답이 온다.
async function lateRead(page, srv) {
  let go; srv.state.late = new Promise(r => { go = r; });
  const was = reads(srv);
  await page.evaluate(() => window.KPTURouter.go('habits')); await expect.poll(() => view(page)).toBe('habits');
  await page.evaluate(() => window.KPTURouter.go('mind')); await expect.poll(() => view(page)).toBe('mind');
  await expect.poll(() => reads(srv)).toBe(was + 1);
  return async () => { srv.state.late = null; go(); await expect.poll(() => reads(srv)).toBe(was + 2); await settled(page, srv); };
}
const undoBtn = page => page.getByRole('button', { name: '되돌리기' });
const RACES = {
  '더하기': { run: async (page, srv) => { await keepNew(page); await expect.poll(() => srv.state.texts.length).toBe(2); }, seen: page => expect(sec(page, 'lines').locator('.mind-s')).toContainText('담은 말 2개') },
  '고치기': { run: async (page, srv) => { await act(page, 'sec', 'done').click(); await act(page, 'c-edit', U(31)).click(); await page.locator('#mindWhat').fill('가짜 바꾼 일'); await act(page, 'save').click(); await expect.poll(() => srv.state.controls[0].what).toBe('가짜 바꾼 일'); }, seen: page => expect(act(page, 'c-edit', U(31))).toContainText('가짜 바꾼 일') },
  '지우기': { run: async (page, srv) => { await act(page, 'sec', 'done').click(); await act(page, 'c-edit', U(31)).click(); await act(page, 'c-del', U(31)).click(); await expect.poll(() => srv.state.controls.length).toBe(0); }, seen: page => expect(sec(page, 'done').locator('.mind-s')).toHaveText('아직 없음') },
  '오늘 마음': { run: async (page, srv) => { await act(page, 'mood-w', 'calm').click(); await act(page, 'mood-save').click(); await expect.poll(() => srv.state.moods.length).toBe(2); }, seen: async page => { await expect(sec(page, 'mood').locator('.mind-s').first()).not.toHaveText('아직 안 적음'); await expect(act(page, 'mood-w', 'calm')).toHaveAttribute('aria-pressed', 'true'); } },
  '예시 지우기': { run: async (page, srv) => { await act(page, 'words').click(); await act(page, 'w-del', 'proud').click(); await expect.poll(() => srv.state.texts.length).toBe(2); }, seen: page => expect(act(page, 'mood-w', 'proud')).toHaveCount(0) },
  '알림 켜기': { run: async (page, srv) => { await act(page, 'sec', 'pause').click(); await act(page, 'remind').click(); await expect.poll(() => srv.state.prefs.length).toBe(1); }, seen: page => expect(act(page, 'remind')).toHaveText('다시 볼 때 알림 끄기') },
  '줄 되돌리기': { before: async (page, srv) => { await act(page, 'sec', 'done').click(); await act(page, 'c-edit', U(31)).click(); await act(page, 'c-del', U(31)).click(); await expect.poll(() => srv.state.controls.length).toBe(0); }, run: async (page, srv) => { await undoBtn(page).click(); await expect.poll(() => srv.state.controls.length).toBe(1); }, seen: page => expect(sec(page, 'done').locator('.mind-s')).toHaveText('적은 일 1개') },
  '마음 되돌리기': { before: async (page, srv) => { await act(page, 'mood-w', 'calm').click(); await act(page, 'mood-save').click(); await expect(page.getByText('적어 뒀어요')).toBeVisible(); await act(page, 'mood-del').click(); await expect.poll(() => srv.state.moods.length).toBe(1); }, run: async (page, srv) => { await undoBtn(page).last().click(); await expect.poll(() => srv.state.moods.length).toBe(2); }, seen: page => expect(act(page, 'mood-w', 'calm')).toHaveAttribute('aria-pressed', 'true') },
  '예시 되돌리기': { before: async (page, srv) => { await act(page, 'pr-cat', 'ask').click(); await act(page, 'pr-edit', 'ask/10').click(); await act(page, 'pr-del', 'ask/10').click(); await expect.poll(() => srv.state.texts.length).toBe(2); }, run: async (page, srv) => { await undoBtn(page).click(); await expect.poll(() => srv.state.texts.length).toBe(1); }, seen: page => expect(act(page, 'pr-edit', 'ask/10')).toHaveCount(1) },
};
for (const [name, race] of Object.entries(RACES)) test(`다시 읽는 사이 ${name}: 늦게 온 옛 답이 화면을 되돌리지 않는다`, async ({ page }) => {
  const { srv, errors } = await openMind(page, { width: 1280, height: 860, ...SEED() });
  await settled(page, srv);
  await race.before?.(page, srv);
  const answer = await lateRead(page, srv);
  await race.run(page, srv); await race.seen(page);
  await answer();
  await race.seen(page); expect(errors).toEqual([]);
});

test('가는 중인 저장이 있으면 끝난 뒤에 읽고, 읽을 때마다 저장이 겹쳐도 세 번까지만 읽는다', async ({ page }) => {
  const { srv, errors } = await openMind(page, { width: 1280, height: 860, ...SEED() });
  await settled(page, srv);
  let go; srv.state.hold = new Promise(r => { go = r; });
  await keepNew(page); await expect.poll(() => srv.writes().length).toBe(1);
  const was = reads(srv);
  await page.evaluate(() => window.KPTURouter.go('habits')); await expect.poll(() => view(page)).toBe('habits');
  await page.evaluate(() => window.KPTURouter.go('mind')); await expect.poll(() => view(page)).toBe('mind');
  await expect(sec(page, 'lines').locator('.mind-s')).toContainText('담은 말 2개');
  expect(reads(srv)).toBe(was);
  // 읽기마다 답이 오기 전에 말 하나씩 더 담는다
  const gates = []; const gate = () => { srv.state.late = new Promise(r => gates.push(r)); };
  gate(); srv.state.hold = null; go();
  for (let i = 1; i <= 3; i++) {
    await expect.poll(() => reads(srv)).toBe(was + i);
    await act(page, 'ln-next').click(); await keepNew(page);
    await expect.poll(() => srv.state.texts.length).toBe(2 + i);
    const open = gates.at(-1); gate(); open();
  }
  await settled(page, srv);
  expect(reads(srv)).toBe(was + 3);
  await expect(sec(page, 'lines').locator('.mind-s')).toContainText('담은 말 5개'); expect(errors).toEqual([]);
});
