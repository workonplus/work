import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { repeatServer, repeatTrack as T, REPEAT_TODAY } from './helpers/repeat-server.mjs';
// HABITCHIP A안(요청 #4484, 사용자 결정 '시안 A가 좋은데'): 홈 습관 줄 모든 칩 앞에 테두리 없는 작은 아이콘, 기록한 칩은 아이콘 색만 진하게(✓·밑줄 없음).
// 누르면 지금처럼 그 습관 입력창, 좌우 밀기 유지, 열 때 칩 줄 모양이 바뀌지 않음(한 번에 최종 모양). 가짜 서버·가짜 이름만.
const line = page => page.locator('#journalRoot [data-journal-repeat]');
const chip = (page, name) => line(page).locator('[data-repeat-chip]', { hasText: name });
const FIVE = [
  T('r', '달리기', { cadence: 'weekly_n', per_week: 3 }), // 손으로 켜는 달리기(거리 습관은 홈 줄에 없다, HV10)
  T('s', '근력 운동', { shape: 'sets', cadence: 'weekly_n', per_week: 3, sort: 1 }),
  T('d', '음주', { shape: 'drink', cadence: 'log', sort: 2 }),
  T('m', '식사', { shape: 'meal', cadence: 'log', sort: 3 }),
  T('w', '걷기', { shape: 'check', cadence: 'daily', sort: 4, fields: { number_unit: '보' } }),
];

async function boot(page, width, height, opts = {}) {
  await page.setViewportSize({ width, height });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const srv = repeatServer(page, { tracks: FIVE, ...opts });
  const home = await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(page.locator('#journalRoot [data-journal-date]')).toHaveCount(7);
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(5);
  return { ...srv, home, errors };
}

for (const [width, height] of [[412, 915], [1280, 900]]) {
  test(`${width}: 칩마다 아이콘 있음, 기록 있음/없음은 아이콘 색으로 구분(✓·밑줄·굵은 글자 없음)`, async ({ page }) => {
    const f = await boot(page, width, height, { checks: [{ track_id: 'r', day: REPEAT_TODAY }] });
    for (const name of ['달리기', '근력 운동', '음주', '식사', '걷기']) {
      await expect(chip(page, name).locator('svg.hrp-ic'), `${name} 아이콘`).toHaveCount(1);
      await expect(chip(page, name)).toHaveText(name); // ✓ 없음
    }
    const look = name => chip(page, name).evaluate(el => ({
      ic: getComputedStyle(el.querySelector('svg.hrp-ic')).color, w: getComputedStyle(el).fontWeight,
      mark: getComputedStyle(el, '::before').content, bg: getComputedStyle(el).backgroundColor, bd: getComputedStyle(el).borderTopWidth,
    }));
    const on = await look('달리기'), off = await look('걷기');
    expect(on.ic, '기록 있음/없음 아이콘 색이 다름').not.toBe(off.ic);
    expect(on.w).toBe(off.w);
    expect(['none', 'normal']).toContain(on.mark); // 밑줄 없음
    expect(on.bg).toBe('rgba(0, 0, 0, 0)');
    expect(on.bd).toBe('0px');
    await expect(chip(page, '달리기')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, '걷기')).toHaveAttribute('aria-pressed', 'false');
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 칩을 누르면 그 습관 입력창이 열린다(식사 = 기록 칸), 한 줄·잘림 없음`, async ({ page }) => {
    const f = await boot(page, width, height);
    await chip(page, '식사').click();
    await expect(page.locator('.hrp-md, .hrp-field').first()).toBeVisible();
    const m = await page.evaluate(() => {
      const chips = [...document.querySelectorAll('[data-repeat-chip]')];
      return { ys: new Set(chips.map(c => Math.round(c.getBoundingClientRect().top))).size, hs: [...new Set(chips.map(c => Math.round(c.getBoundingClientRect().height)))] };
    });
    expect(m.ys, '한 줄').toBe(1);
    expect(m.hs.length, '칩 높이 같음').toBe(1);
    expect(f.errors).toEqual([]);
  });

  test(`${width}: 열 때 칩 줄 모양이 한 번에 최종 모양 — 처음 그린 뒤 칩 수·자리·아이콘이 바뀌지 않음`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    const srv = repeatServer(page, { tracks: FIVE });
    await openHome(page, { repeatLine: true, beforeLoad: srv.install });
    const snap = () => page.evaluate(() => [...document.querySelectorAll('[data-repeat-chip]')].map(c => { const r = c.getBoundingClientRect(); return [c.dataset.repeatChip, c.querySelectorAll('svg.hrp-ic').length, Math.round(r.left), Math.round(r.width), Math.round(r.height)].join(':'); }));
    await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(5);
    const first = await snap();
    await page.waitForTimeout(1200);
    expect(await snap(), '처음 그린 모양 그대로').toEqual(first);
    expect(first.every(x => x.split(':')[1] === '1'), '처음부터 아이콘 있음').toBe(true);
  });
}

// HABITCHIPC(사용자 결정 '칩은 크고 아침·점심·저녁은 작게, 넘치면 가로로 밀어 본다'): 칩 13px라 폰 412에서 5개가 다 안 들어올 수 있다 —
// 한 줄·높이·글자 같음은 그대로 지키고, 넘치면 줄이 옆으로 밀리고 마지막 칩이 일부 보여 밀 수 있음을 알린다(옛 '5개 모두 줄 안'은 이 결정으로 바뀜).
test('412: 칩 5개는 한 줄(높이·글자 유지), 줄 안에 다 안 들어오면 옆으로 밀리고 마지막 칩이 일부 보인다', async ({ page }) => {
  const f = await boot(page, 412, 915);
  const m = await page.evaluate(() => {
    const box = document.querySelector('[data-repeat-chips]'), br = box.getBoundingClientRect();
    const cs = [...box.querySelectorAll('[data-repeat-chip]')].map(c => { const r = c.getBoundingClientRect(); return { left: r.left, right: r.right, top: Math.round(r.top), h: r.height, fs: getComputedStyle(c).fontSize }; });
    return { boxRight: br.right, boxW: br.width, scroll: box.scrollWidth, client: box.clientWidth, ox: getComputedStyle(box).overflowX, cs };
  });
  console.info('HABITCHIPC 412 칩 줄 폭', m.boxW, '내용', m.scroll, '맨 끝 오른쪽', m.cs[4].right, '줄 오른쪽', m.boxRight);
  expect(m.cs.length).toBe(5);
  expect(new Set(m.cs.map(c => c.top)).size, '한 줄').toBe(1);
  expect(m.ox).toBe('auto');
  if (m.scroll > m.client) expect(m.cs[4].left, '넘쳐도 마지막 칩이 일부는 보여 밀 수 있음을 알림').toBeLessThan(m.boxRight - 1);
  expect(m.cs.every(c => c.h >= 26), '터치 영역(칩 높이) 유지').toBe(true);
  expect(new Set(m.cs.map(c => c.fs)).size).toBe(1);
  expect(f.errors).toEqual([]);
});

// 요청 4890번(2026-12-21 사용자 결정 "습관은 오히려 맨위 한줄로 독립", '넘치면 가로 스크롤 아니라 줄임표나 아이콘만'): 폰 320처럼 좁아 칩 5개가 다 안 들어가면
// 가로로 밀지 않고 이름을 감추고 그림만 보인다(읽어 주는 이름은 그대로). 칩이 아주 많아 그림만으로도 안 들어갈 때만 이름을 되돌리고 마지막 수단으로 옛 좌우 밀기가 남는다.
test('320: 칩 5개가 다 안 들어가면 밀지 않고 그림만(이름은 읽어 주는 이름에 그대로) — 넘침 0', async ({ page }) => {
  const f = await boot(page, 320, 700);
  const m = await page.evaluate(() => { const b = document.querySelector('[data-repeat-chips]'), h = document.querySelector('[data-journal-repeat]'); return { icons: h.hasAttribute('data-icons'), over: b.scrollWidth - b.clientWidth, names: [...b.children].map(c => c.getAttribute('aria-label')), nameBoxes: [...b.querySelectorAll('.hrp-name')].map(n => { const r = n.getBoundingClientRect(); return r.width <= 1 && r.height <= 1; }) }; });
  expect(m.icons).toBe(true);
  expect(m.over, '가로로 밀 일이 없다').toBeLessThanOrEqual(0);
  expect(m.names).toEqual(['달리기', '근력 운동', '음주 안 마심', '식사', '걷기']);
  expect(m.nameBoxes.every(Boolean), '이름 글자는 눈에 안 보인다').toBe(true);
  expect(f.errors).toEqual([]);
});
test('320: 칩이 아주 많아 그림만으로도 안 들어가면 이름을 되돌리고 마지막 수단으로 좌우 밀기가 남는다', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const many = Array.from({ length: 12 }, (_, i) => T(`x${i}`, `가상 습관 ${i}`, { sort: i }));
  const srv = repeatServer(page, { tracks: many });
  await openHome(page, { repeatLine: true, beforeLoad: srv.install });
  await expect(line(page).locator('[data-repeat-chip]')).toHaveCount(12);
  const m = await page.evaluate(() => { const b = document.querySelector('[data-repeat-chips]'); return { ox: getComputedStyle(b).overflowX, scroll: b.scrollWidth > b.clientWidth, icons: document.querySelector('[data-journal-repeat]').hasAttribute('data-icons') }; });
  expect(m.icons, '그림만으로도 못 고치면 이름은 그대로').toBe(false);
  expect(m.ox).toBe('auto');
  expect(m.scroll).toBe(true);
  await page.evaluate(() => { document.querySelector('[data-repeat-chips]').scrollLeft = 80; });
  expect(await page.evaluate(() => document.querySelector('[data-repeat-chips]').scrollLeft)).toBeGreaterThan(0);
});
