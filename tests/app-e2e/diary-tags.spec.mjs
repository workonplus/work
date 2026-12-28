import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs';
import { openHome, OPERATOR_MENU_FEATURES } from './helpers/home-entry.mjs';
import { openDayView, navClick } from './helpers/shell-navigation.mjs';
import { fingerIfPhone } from './helpers/finger.mjs';
// 일기 해시태그(2026-12-25 사용자 결정, app/diary-tags.mjs·diary-tags.js·ed-tag-suggest.js). 지어낸 서버·가짜 낱말만 쓴다.
// 서버 흉내는 migration 20261229140000과 같은 답을 준다: 태그 낱말은 '#'이 든 낱말만, 목록 줄은 글 앞 두 줄만. 시계는 2026-10-06 10:00 KST.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const at = '2026-10-05T01:00:00Z';
const T = (text, marks) => ({ type: 'text', text, ...(marks ? { marks: marks.map(type => ({ type })) } : {}) });
const P = (...content) => ({ type: 'paragraph', content });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [P(T('굵은 '), T('#별', ['strong']), T('빛 산책')), P(T('색 #fff 번호 #1 주소 https://example.com/a#top 끝 #달빛'))] } };
const row = (id, day, text, o = {}) => ({ id, workspace_id: 'w', kind: 'diary', title: null, journal_day: day, raw_text: text, doc: null, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, ...o });
const rowsNow = () => [
  row('d5', '2026-10-05', '가상 아침 #별빛 걷기\n둘째 줄\n셋째 줄 비밀글'),
  row('d4', '2026-10-04', '굵은 #별빛 산책\n색 #fff 번호 #1 주소 https://example.com/a#top 끝 #달빛', { doc: DOC }),
  row('d3', '2026-10-03', '태그 없는 날'),
  row('d2', '2026-10-02', '# 제목 표시만 #별빛길'),
  row('s9', '2026-09-20', '지난달 가상 글\n#별빛 #구름'),
];
const words = rows => rows.map(r => [r.journal_day, [...new Set(r.raw_text.split(/\s+/).filter(w => /#[^\s#]/.test(w)))]]).filter(r => r[1].length).sort((a, b) => b[0].localeCompare(a[0]));
const head = text => text.split('\n').map(l => l.trim()).filter(Boolean).slice(0, 2).map(l => l.slice(0, 120)).join('\n');

async function fixture(page, { width = 1280, rows = rowsNow(), full = true } = {}) {
  const f = { rows, errors: [], tagReads: 0, shortReads: [], fullLists: 0, writes: [], failWords: false, holdWords: null };
  page.on('pageerror', e => f.errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) f.errors.push(m.text()); });
  await page.setViewportSize({ width, height: 900 });
  await fingerIfPhone(page, width);
  if (!full) asUser(page);
  await openHome(page, { features: full ? [...OPERATOR_MENU_FEATURES, 'full_app'] : OPERATOR_MENU_FEATURES });
  const match = (r, q) => [...q.entries()].every(([k, v]) => {
    if (['select', 'order', 'limit', 'offset'].includes(k) || k.startsWith('metadata')) return true;
    const [op, ...rest] = v.split('.'), val = rest.join('.'), cell = String(k === 'attachments' ? JSON.stringify(r.attachments) : r[k]);
    return op === 'eq' ? cell === val : op === 'gte' ? cell >= val : op === 'lte' ? cell <= val : true;
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams, method = req.method(), hit = f.rows.filter(x => match(x, q));
    if (method === 'GET') {
      if (q.get('kind') === 'eq.diary' && q.get('select')?.includes('raw_text') && !q.get('journal_day') && !q.get('id')) f.fullLists++;
      return r.fulfill({ json: hit.sort((a, b) => b.journal_day.localeCompare(a.journal_day)) });
    }
    const body = req.postDataJSON?.(); f.writes.push({ method, body });
    if (method === 'PATCH') { hit.forEach(x => Object.assign(x, body)); return r.fulfill({ json: hit }); }
    if (method === 'POST') { const made = row('new' + f.writes.length, null, '', body); f.rows.push(made); return r.fulfill({ status: 201, json: [made] }); }
    if (method === 'DELETE') { f.rows = f.rows.filter(x => !hit.includes(x)); return r.fulfill({ json: hit.map(x => ({ id: x.id })) }); }
    return r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_diary_stars', r => r.fulfill({ json: [] }));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_diary_tag_words', async r => {
    f.tagReads++;
    if (f.holdWords) await f.holdWords;
    return f.failWords ? r.fulfill({ status: 500, json: { message: 'x' } }) : r.fulfill({ json: words(f.rows) });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_diary_short_rows', r => {
    const { p_days: days } = r.request().postDataJSON(); f.shortReads.push(days);
    return r.fulfill({ json: f.rows.filter(x => days.includes(x.journal_day)).sort((a, b) => b.journal_day.localeCompare(a.journal_day)).map(x => ({ id: x.id, journal_day: x.journal_day, raw_text: head(x.raw_text), attachments: x.attachments, metadata: {}, updated_at: x.updated_at })) });
  });
  return f;
}
async function openDiary(page, width) {
  if (width <= 760) await openDayView(page); else await navClick(page.locator('.app-nav [data-view="diary"]'));
  await expect(page.locator('#diaryRoot [data-diary-title]')).toHaveText('2026년 10월');
  await expect(cell(page, '2026-10-05').locator('[data-diary-dot]')).toHaveCount(1);
}
const root = page => page.locator('#diaryRoot'), cell = (page, day) => root(page).locator(`[data-diary-day="${day}"]`);
const detail = page => root(page).locator('[data-diary-detail]'), tag = (page, name) => detail(page).locator(`[data-diary-tag="${name}"]`);
const bar = page => root(page).locator('[data-diary-tag-off]'), monthDays = page => root(page).locator('[data-diary-list-day]').evaluateAll(els => els.map(e => e.dataset.diaryListDay));
const listDays = page => root(page).locator('[data-diary-lv-open]').evaluateAll(els => els.map(e => e.dataset.diaryLvOpen));
const tagged = page => root(page).locator('.diary-cell.is-tag').evaluateAll(els => els.map(e => e.dataset.diaryDay));
const dots = page => root(page).locator('.diary-cell:has([data-diary-dot])').evaluateAll(els => els.map(e => e.dataset.diaryDay));
const fits = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const find = async (page, width, text) => {
  if (width <= 760 && !(await page.locator('#gsScreenInput').isVisible())) await page.locator('.mobile-shell-header .sf-open').click();
  await page.locator(width > 760 ? '#gsTopInput' : '#gsScreenInput').fill(text);
};

for (const width of [1280, 412, 360, 344]) {
  test(`태그: 옛 글의 #낱말을 누르면 달력·목록 둘 다 그 날만, 뒤로가기·✕·다시 누르기로 푼다 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    await cell(page, '2026-10-05').click();
    await expect(tag(page, '별빛')).toHaveText('#별빛');
    await expect(detail(page).locator('[data-diary-text-view]')).toHaveText('가상 아침 #별빛 걷기\n둘째 줄\n셋째 줄 비밀글', { useInnerText: true });
    await tag(page, '별빛').click();
    // 달력: 그 태그가 든 날만 점·바탕. 아래 목록도 이 달의 그 글만. '#별빛길'은 다른 태그다.
    await expect(bar(page)).toHaveText('#별빛 3 ✕');
    await expect(detail(page)).toBeHidden();
    expect((await tagged(page)).sort()).toEqual(['2026-10-04', '2026-10-05']);
    expect((await dots(page)).sort()).toEqual(['2026-10-04', '2026-10-05']);
    expect(await monthDays(page)).toEqual(['2026-10-05', '2026-10-04']);
    await expect(cell(page, '2026-10-05')).toHaveAttribute('aria-label', /, #별빛$/);
    expect(await fits(page)).toBe(true);
    // 목록: 지난달까지 그 글만, 달은 모두 펼침. 글을 통째로 받지 않는다.
    await root(page).locator('[data-diary-view="list"]').click();
    await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-09-20']);
    await expect(root(page).locator('[data-diary-lv-open="2026-09-20"] .diary-lv-line')).toHaveText('#별빛 #구름');
    expect(f.fullLists).toBe(0);
    expect(f.shortReads.at(-1).sort()).toEqual(['2026-09-20', '2026-10-04', '2026-10-05']);
    expect(await fits(page)).toBe(true);
    // 거른 목록에서 다른 날을 열고 뒤로 = 거른 목록 그대로, 한 번 더 뒤로 = 누르기 전 그날.
    await root(page).locator('[data-diary-lv-open="2026-09-20"]').click();
    await expect(tag(page, '별빛')).toHaveAttribute('aria-pressed', 'true');
    await expect(tag(page, '구름')).toHaveAttribute('aria-pressed', 'false');
    await page.goBack();
    await expect(detail(page)).toBeHidden();
    await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-09-20']);
    await page.goBack();
    await expect(tag(page, '별빛')).toHaveAttribute('aria-pressed', 'false');
    await expect(detail(page).locator('[data-diary-text-view]')).toContainText('가상 아침');
    await expect(bar(page)).toHaveCount(0);
    await expect(root(page).locator('[data-diary-title]')).toHaveText('2026년 10월');
    // 다시 눌러 거르고 ✕ = 누르기 전 그날. 뒤로가기 한 번이면 그날도 닫힌다(겹이 남지 않음).
    await tag(page, '별빛').click();
    await expect(bar(page)).toBeVisible();
    await bar(page).click();
    await expect(detail(page).locator('[data-diary-text-view]')).toContainText('가상 아침');
    await expect(bar(page)).toHaveCount(0);
    // 거른 채 연 다른 날에서 같은 태그를 다시 눌러도 풀린다.
    await tag(page, '별빛').click();
    await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-09-20']);
    await root(page).locator('[data-diary-lv-open="2026-10-04"]').click();
    await expect(tag(page, '달빛')).toBeVisible();
    await tag(page, '별빛').first().click();
    await expect(detail(page).locator('[data-diary-text-view]')).toContainText('가상 아침');
    await expect(bar(page)).toHaveCount(0);
    await page.goBack();
    await expect(detail(page)).toBeHidden();
    await expect(page.locator('#diaryView')).toBeVisible();
    await expect(cell(page, '2026-10-03')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });

  test(`태그: 찾기 칸의 '#낱말'도 같은 결과, 다른 말과 함께·지우기 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    await find(page, width, '#별빛');
    await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-09-20']);
    await expect(bar(page)).toHaveText('#별빛 3 ✕');
    expect(f.fullLists).toBe(0);
    await root(page).locator('[data-diary-view="calendar"]').click();
    expect((await tagged(page)).sort()).toEqual(['2026-10-04', '2026-10-05']);
    await expect(cell(page, '2026-10-03')).toHaveClass(/is-off/);
    await find(page, width, '#별빛 산책');
    await expect.poll(() => listDays(page)).toEqual(['2026-10-04']);
    await find(page, width, '#별');
    await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-10-02', '2026-09-20']);
    await find(page, width, '#없는낱말');
    await expect(root(page).locator('[data-diary-lv-empty]')).toHaveText('맞는 일기 없음');
    await bar(page).click();
    await expect(page.locator(width > 760 ? '#gsTopInput' : '#gsScreenInput')).toHaveValue('');
    await expect(bar(page)).toHaveCount(0);
    await expect(root(page).locator('[data-diary-lv-open="2026-10-03"]')).toHaveCount(1);
    expect(f.errors).toEqual([]);
  });

  test(`태그 제안: '#'을 치면 전에 쓴 태그, 누르면 채움, 그냥 쓰면 그대로, 한글 조합이 안 끊김 ${width}`, async ({ page }) => {
    const f = await fixture(page, { width });
    await openDiary(page, width);
    await root(page).locator('[data-diary-new]').click();
    const field = root(page).locator('[data-diary-text] .ProseMirror'), pop = root(page).locator('.ed-tagsug'), opts = pop.locator('[data-ed-tag]');
    await field.click();
    await page.keyboard.type('오늘 #');
    await expect(opts).toHaveText(['#별빛', '#구름', '#달빛', '#별빛길']);
    await expect(opts.locator('.is-active')).toHaveCount(0);
    const box = await pop.boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width);
    // 한글 조합 중: 치는 글자가 끊기지 않고 목록만 좁혀진다.
    const cdp = await page.context().newCDPSession(page);
    for (const text of ['ㄷ', '다', '달']) await cdp.send('Input.imeSetComposition', { text, selectionStart: 1, selectionEnd: 1 });
    await expect(opts).toHaveText(['#달빛']);
    await expect(field).toHaveText('오늘 #달');
    await opts.click();
    await expect.poll(async () => (await field.textContent()).replace(/ /g, ' ')).toBe('오늘 #달빛 ');
    await expect(pop).toBeHidden();
    await expect(field).toBeFocused();
    // 고르지 않은 Enter는 줄바꿈(새 태그 그대로), 화살표로 고른 Enter는 채움, Esc는 목록만 닫음.
    await page.keyboard.type('#별');
    await expect(opts).toHaveText(['#별빛', '#별빛길']);
    await page.keyboard.press('Enter');
    await expect(pop).toBeHidden();
    await page.keyboard.type('#별'); await expect(pop).toBeVisible();
    await page.keyboard.press('ArrowDown'); await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter');
    await page.keyboard.type('#구'); await expect(pop).toBeVisible();
    await page.keyboard.press('Escape'); await expect(pop).toBeHidden();
    await expect(root(page).locator('[data-diary-editor]')).toBeVisible();
    await page.keyboard.type(' 끝 # 제목 https://example.com/#'); await expect(pop).toBeHidden();
    await root(page).locator('[data-diary-save]').click();
    await expect.poll(() => f.writes.length).toBeGreaterThan(0);
    expect(f.writes[0].body.raw_text.replace(/ /g, ' ')).toBe('오늘 #달빛 #별\n\n#별빛길 #구 끝 # 제목 https://example.com/#');
    expect(f.errors).toEqual([]);
  });
}

test('태그 아님: 색 값·번호·주소 속 #은 그냥 글자, 서식으로 나뉜 태그는 하나', async ({ page }) => {
  const f = await fixture(page);
  await openDiary(page, 1280);
  await cell(page, '2026-10-04').click();
  const got = detail(page).locator('[data-diary-tag]');
  await expect(got).toHaveText(['#별', '빛', '#달빛']);
  await expect(detail(page).locator('[data-diary-tag][tabindex="0"]')).toHaveCount(2);
  await expect(detail(page).locator('a')).toHaveAttribute('href', 'https://example.com/a#top');
  // 키보드로도 눌린다.
  await tag(page, '달빛').focus(); await page.keyboard.press('Enter');
  await expect(bar(page)).toHaveText('#달빛 1 ✕');
  expect(await monthDays(page)).toEqual(['2026-10-04']);
  await page.locator('#diaryRoot [data-diary-prev]').click();
  await expect(root(page).locator('[data-diary-list]')).toHaveText('이 달에는 #달빛 없음');
  await page.goBack();
  await expect(root(page).locator('[data-diary-title]')).toHaveText('2026년 10월');
  await expect(tag(page, '달빛')).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('태그 바뀜: 글을 고치면 거른 목록도 바뀌고, 지운 일기는 빠진다', async ({ page }) => {
  const f = await fixture(page);
  await openDiary(page, 1280);
  await cell(page, '2026-10-03').click();
  await detail(page).locator('[data-diary-edit]').click();
  const field = root(page).locator('[data-diary-text] .ProseMirror');
  await field.click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' #구름');
  await root(page).locator('[data-diary-save]').click();
  await tag(page, '구름').click();
  await expect(bar(page)).toHaveText('#구름 2 ✕');
  await expect.poll(() => monthDays(page)).toEqual(['2026-10-03']);
  // 거른 채로 연 날의 글에서 태그를 빼면, 돌아왔을 때 그 날이 빠진다.
  await cell(page, '2026-10-03').click();
  await detail(page).locator('[data-diary-edit]').click();
  await field.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('태그를 뺀 글');
  await root(page).locator('[data-diary-save]').click();
  await expect(detail(page).locator('[data-diary-text-view]')).toHaveText('태그를 뺀 글');
  await detail(page).locator('[data-diary-detail-close]').click();
  await expect(bar(page)).toHaveText('#구름 1 ✕');
  await expect.poll(() => tagged(page)).toEqual([]);
  await bar(page).click();
  await cell(page, '2026-10-05').click();
  await tag(page, '별빛').click();
  await cell(page, '2026-10-04').click();
  await detail(page).locator('[data-diary-delete]').click();
  await expect.poll(() => tagged(page)).toEqual(['2026-10-05']);
  await expect.poll(() => monthDays(page)).toEqual(['2026-10-05']);
  expect(f.errors).toEqual([]);
});

test('태그 못 읽음: 한 줄로 알리고 보던 날 그대로, 다시 누르면 된다', async ({ page }) => {
  const f = await fixture(page);
  f.failWords = true;
  await openDiary(page, 1280);
  await cell(page, '2026-10-05').click();
  await tag(page, '별빛').click();
  await expect(page.getByText('태그를 불러오지 못했어요. 다시 눌러 주세요.')).toBeVisible();
  await expect(detail(page)).toBeVisible();
  f.failWords = false;
  await tag(page, '별빛').click();
  await expect(bar(page)).toHaveText('#별빛 3 ✕');
  expect(f.errors).toEqual([]);
});

test('태그 못 읽음(찾기 칸): 목록 자리에 실패 한 줄과 [다시], 누르면 그 글만', async ({ page }) => {
  const f = await fixture(page);
  f.failWords = true;
  await openDiary(page, 1280);
  await find(page, 1280, '#별빛');
  const retry = root(page).locator('[data-diary-lv-retry]');
  await expect(retry).toBeVisible();
  const reads = f.tagReads; await page.waitForTimeout(300); expect(f.tagReads, '저절로 되풀이해 부르지 않는다').toBe(reads);
  f.failWords = false;
  await retry.click();
  await expect.poll(() => listDays(page)).toEqual(['2026-10-05', '2026-10-04', '2026-09-20']);
  expect(f.fullLists).toBe(0);
  expect(f.errors).toEqual([]);
});

test('태그: 다른 화면에 다녀오면 눌러 연 거르기는 풀려 있고, 뒤로가기가 한 번도 헛돌지 않는다', async ({ page }) => {
  const f = await fixture(page);
  await openDiary(page, 1280);
  await cell(page, '2026-10-05').click();
  await tag(page, '별빛').click();
  await expect(bar(page)).toBeVisible();
  await navClick(page.locator('.app-nav [data-view="wardrobe"]'));
  await expect(page.locator('#diaryView')).toBeHidden();
  await navClick(page.locator('.app-nav [data-view="diary"]'));
  await expect(cell(page, '2026-10-03').locator('[data-diary-dot]')).toHaveCount(1);
  await expect(bar(page)).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('#diaryView')).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('태그: 전체 기능 키(full_app)가 없는 작업공간은 글자 그대로고 태그 읽기를 부르지 않는다', async ({ page }) => {
  const f = await fixture(page, { width: 412, full: false });
  await openDiary(page, 412);
  await cell(page, '2026-10-05').click();
  await expect(detail(page).locator('[data-diary-text-view]')).toContainText('#별빛 걷기');
  await expect(detail(page).locator('[data-diary-tag]')).toHaveCount(0);
  await detail(page).locator('[data-diary-edit]').click();
  await root(page).locator('[data-diary-text] .ProseMirror').click(); await page.keyboard.press('Control+End'); await page.keyboard.type(' #');
  await expect(root(page).locator('.ed-tagsug')).toHaveCount(0);
  expect(f.tagReads).toBe(0); expect(f.shortReads).toEqual([]);
  expect(f.errors).toEqual([]);
});
