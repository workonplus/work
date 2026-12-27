import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, note, U, P, DEF } from './helpers/wardrobe-server.mjs';

// 옷장 관리법(요청 #4185, 설계 docs/design/wardrobe-care.md, 확정 docs/design/approved/wardrobe-care.md): 한 줄 글 칸 그대로, 채우는 길은 Claude 대화.
// ① 긴 관리법(200자)이 폰 412·360·344와 PC 1280에서 잘리지 않고 다 보인다. ② Claude가 채운 값이 옷을 열 때·앱으로 돌아올 때·다시 열 때 보이고, 앱이 옛 값으로 덮지 않는다. 가짜 서버·가짜 옷만.
const SIZES = [['폰 412', 412, 860, true], ['폰 360', 360, 780, true], ['폰 344', 344, 882, true], ['PC 1280', 1280, 900, false]];
const CARE = 'p_care0001', MADE = 'p_made0001';
const LONG = ('30도 이하 중성세제로 뒤집어 세탁, 표백 금지, 건조기 금지, 그늘에 뉘어 말림, 낮은 온도로 천을 덮고 다림질, 드라이클리닝 가능. ').repeat(4).slice(0, 199) + '끝';
const FOLDERS = () => closet().map(f => f.props_def ? { ...f, props_def: [...DEF, { id: MADE, name: '재질', type: 'text' }, { id: CARE, name: '관리법', type: 'text' }] } : f);
const NOTES = props => [note(U(101), '가상 회색 니트', U(2), { raw_text: '메모 그대로', props: { [P.brand.id]: '가상상표', ...props } }), note(U(102), '가상 면바지', U(3))];
const view = page => page.locator('#wardrobeView'), detail = page => view(page).locator('[data-lw-detail]');
const field = (page, id) => detail(page).locator(`[data-lw-prop="${id}"]`), care = page => field(page, CARE);
async function open(page, width, height, props = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = wardrobeServer(page, { folders: FOLDERS(), notes: NOTES(props) });
  await openHome(page, { menuLayout: null, query: '?view=wardrobe&cloth=all', beforeLoad: srv.install });
  await expect(view(page).locator(`[data-lw-open="${U(101)}"]`)).toBeVisible(); return { ...srv, errors };
}
const openCloth = async (page, n = 101) => { await view(page).locator(`[data-lw-open="${U(n)}"]`).click(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); };
const unfold = async page => { await detail(page).locator('.lw-more-box:not([data-lw-orig]) > summary').click(); await expect(care(page)).toBeVisible(); };
// Claude 대화가 옷 한 벌의 칸을 채움(서버 줄만 바뀐다: 칸 값과 판).
let turn = 0;
const claude = (s, props, n = 101) => { const row = s.notes.find(x => x.id === U(n)); row.props = { ...(row.props || {}), ...props }; row.updated_at = `2026-10-06T02:00:${String(++turn % 60).padStart(2, '0')}.000Z`; return row; };
const back = page => page.evaluate(() => window.dispatchEvent(new Event('focus')));

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use({ hasTouch: touch });

  test('긴 관리법이 잘리지 않고 다 보임: 칸이 글만큼 늘고 가로 넘침·칸 안 스크롤 없음, 짧거나 비면 다른 칸과 같은 한 줄', async ({ page }, info) => {
    const { s, errors } = await open(page, width, height, { [CARE]: LONG });
    await openCloth(page); await unfold(page); await expect(care(page)).toHaveValue(LONG);
    const fit = () => care(page).evaluate(el => ({ high: el.scrollHeight - el.clientHeight, wide: el.scrollWidth - el.clientWidth, tall: el.clientHeight, over: document.documentElement.scrollWidth - innerWidth, y: getComputedStyle(el).overflowY }));
    await expect.poll(async () => (await fit()).high).toBeLessThanOrEqual(0);
    const long = await fit(); expect(long.wide).toBeLessThanOrEqual(0); expect(long.over).toBeLessThanOrEqual(0); expect(long.y).toBe('hidden'); expect(long.tall).toBeGreaterThan(60);
    await care(page).scrollIntoViewIfNeeded(); await info.attach(`care-long-${width}`, { body: await page.screenshot(), contentType: 'image/png' });
    // 지우면 한 줄로 돌아온다: 옆 칸(재질)의 줄과 같은 높이.
    await care(page).fill('손세탁'); await care(page).blur();
    const line = id => field(page, id).evaluate(el => Math.round(el.closest('.lw-field').getBoundingClientRect().height));
    await expect.poll(async () => (await line(CARE)) - (await line(MADE))).toBe(0);
    await expect.poll(() => s.notes.find(n => n.id === U(101)).props[CARE]).toBe('손세탁');
    expect(errors).toEqual([]);
  });

  test('Claude가 채운 값: 켜 둔 앱에서 옷을 열면 보이고, 다른 칸을 고쳐도 옛 값으로 덮지 않음', async ({ page }) => {
    const { s, errors } = await open(page, width, height);
    claude(s, { [CARE]: LONG, [MADE]: '면 100%' });
    await openCloth(page); await unfold(page);
    await expect(care(page)).toHaveValue(LONG); await expect(field(page, MADE)).toHaveValue('면 100%'); await expect.poll(() => care(page).evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    expect(s.writes).toEqual([]); // 보기만으로는 쓰지 않는다
    await field(page, P.size.id).fill('L'); await field(page, P.size.id).blur();
    await expect.poll(() => s.notes.find(n => n.id === U(101)).props[P.size.id]).toBe('L');
    expect(s.notes.find(n => n.id === U(101)).props).toEqual({ [P.brand.id]: '가상상표', [CARE]: LONG, [MADE]: '면 100%', [P.size.id]: 'L' });
    expect(s.notes.find(n => n.id === U(101)).raw_text).toBe('메모 그대로'); expect(errors).toEqual([]);
  });

  test('옷을 연 채 Claude 대화에 다녀옴: 돌아오면 보이고, 쓰는 중인 칸은 그대로, 그사이 고친 칸만 얹음', async ({ page }) => {
    const { s, errors } = await open(page, width, height);
    await openCloth(page); await unfold(page); await expect(care(page)).toHaveValue('');
    await field(page, MADE).fill('쓰는 중'); claude(s, { [CARE]: '손세탁', [MADE]: '모 80%' }); await back(page);
    await expect(care(page)).toHaveValue('손세탁'); await expect(field(page, MADE)).toHaveValue('쓰는 중');
    await field(page, MADE).blur(); await expect.poll(() => s.notes.find(n => n.id === U(101)).props[MADE]).toBe('쓰는 중');
    expect(s.notes.find(n => n.id === U(101)).props[CARE]).toBe('손세탁');
    // 앱을 다시 열어도 같은 값.
    await page.reload(); await expect(detail(page).locator('[data-lw-title]')).toBeVisible(); await unfold(page); await expect(care(page)).toHaveValue('손세탁'); expect(errors).toEqual([]);
  });

  test('저장 중인 칸은 서버의 다른 값이 와도 내가 고른 값, 못 읽으면 보던 값 그대로', async ({ page }) => {
    const { s, errors } = await open(page, width, height, { [CARE]: '물세탁' });
    await openCloth(page); await unfold(page);
    let free; s.hold = new Promise(ok => { free = ok; });
    await care(page).fill('드라이클리닝'); await care(page).press('Enter'); await expect.poll(() => s.writes.length).toBeGreaterThan(0); // Enter = 저장, 줄바꿈 없음
    claude(s, { [CARE]: '손세탁', [MADE]: '모' }); await back(page); await expect(field(page, MADE)).toHaveValue('모'); await expect(care(page)).toHaveValue('드라이클리닝');
    s.hold = null; free(); await expect.poll(() => s.notes.find(n => n.id === U(101)).props[CARE]).toBe('드라이클리닝'); expect(s.notes.find(n => n.id === U(101)).props[MADE]).toBe('모');
    await expect(care(page)).toHaveValue('드라이클리닝');
    await page.route(u => u.pathname === '/rest/v1/app_notes' && u.searchParams.get('id') === `eq.${U(101)}`, r => r.abort()); await back(page); await expect(care(page)).toHaveValue('드라이클리닝'); expect(errors).toEqual([]);
  });
});
