import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { marksTab, MARKS_BOX, MEMOS_BOX } from './helpers/note-view.mjs';
import { studyId } from '../../app/study-model.mjs';
import { LESSONS, QUESTIONS } from '../../app/study/history-items.mjs';
import { STORIES } from '../../app/study/history-stories.mjs';
import { TIPS } from '../../app/study/plant-items.mjs';

// STUDY-TAB 공부 글의 형광펜·밑줄·댓글(설계 docs/design/study-tab.md 2-4절):
// - 공부에서 읽는 글(이야기·해설·외울 문장)을 고르면 노트와 같은 고르기 줄이 뜨고, 칠한 것·댓글이 다시 불러와도 남는다(서버 저장).
// - 풀기 전의 문제에는 전에 칠한 자리·댓글이 보이지 않고 고르기 줄도 뜨지 않는다. 답을 고르면 보인다. 보기 누르기는 그대로다.
// - 노트의 밑줄·댓글 모아 보기에 '공부' 줄로 나오고, 누르면 공부의 그 글 그 자리로 간다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', SHOTS = process.env.STUDY_SHOTS || '';
const SIZES = [['폰 344', 344, 860, true], ['폰 412', 412, 915, true], ['폴드 690', 690, 860, true], ['PC 1280', 1280, 900, false]];
const st = page => page.locator('#studyView .st'), at = (page, name) => st(page).locator(`[data-st-${name}]`);
const bar = page => page.locator('div[data-hl-bar]'), color = (page, name) => bar(page).getByRole('button', { name, exact: true });
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5);
const LESSON = studyId('history', 'lesson-1'), Q1 = studyId('history', 'q1'), WHY1 = studyId('history', 'q1.why'), TIP = studyId('plant', 'tips');
const STORY = STORIES[0][0][1][0], PICK = STORY.slice(8, 30).trim(), PICK2 = STORIES[0][1][1][0].slice(4, 24).trim();
const q1 = QUESTIONS.find(q => q[0] === 1), STEM = q1[2].slice(0, 12).trim(), WHY = q1[5].slice(0, 14).trim();
const H = n => `e5730000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`, M = n => `e5731000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const hlRow = (n, id, quote, title, extra = {}) => ({ id: H(n), workspace_id: 'w', source_type: 'study', source_id: id, source_part: null, quote, quote_prefix: '', quote_suffix: '', memo: null, source_title: title, source_media: '공부', source_date: null, source_url: null, mark_kind: 'highlight', mark_color: 'yellow', mark_style: null, created_at: '2027-01-02T00:00:00Z', updated_at: '2027-01-02T00:00:00Z', ...extra });
const memoRow = (n, id, quote, body, title) => ({ id: M(n), workspace_id: 'w', target_type: 'study', target_id: id, target_title: title, body, quote, kind: null, created_at: '2027-01-02T01:00:00Z', updated_at: '2027-01-02T01:00:00Z' });

/** 밑줄 표 흉내(메모리). 다시 불러와도 남는다(서버 저장). */
async function routeMarks(page, hl = [], failReads = 0) {
  const s = { hl: structuredClone(hl), posts: [], patches: [], deletes: [], failReads }; let n = 50;
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => {
    const req = r.request(), m = req.method(), id = (new URL(req.url()).searchParams.get('id') || '').replace(/^eq\./, ''), body = req.postDataJSON?.() ?? null;
    if (m === 'POST') { const row = { mark_kind: null, mark_color: null, mark_style: null, source_part: null, ...body, id: H(++n), created_at: '2027-01-04T01:00:00Z', updated_at: '2027-01-04T01:00:00Z' }; s.posts.push(body); s.hl.unshift(row); return r.fulfill({ status: 201, json: [row] }); }
    if (m === 'PATCH') { s.patches.push({ id, ...body }); s.hl = s.hl.map(h => (h.id === id ? { ...h, ...body } : h)); return r.fulfill({ json: s.hl.filter(h => h.id === id) }); }
    if (m === 'DELETE') { s.deletes.push(id); s.hl = s.hl.filter(h => h.id !== id); return r.fulfill({ status: 204, body: '' }); }
    if (s.failReads > 0) { s.failReads--; return r.fulfill({ status: 500, json: { message: 'fake failure' } }); }
    return r.fulfill({ json: structuredClone(s.hl) });
  });
  return s;
}
async function open(page, [width, height], { query = '?view=study', rows = [], hl = [], memos = [], menu = { menuLayout: null }, failReads = 0 } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const srv = studyServer(page, { rows }); await fakeMic(page); let marks, notes;
  await openHome(page, { ...menu, query, now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => { await srv.install(); marks = await routeMarks(page, hl, failReads); notes = await routeMemos(page, { memos }); } });
  return { ...srv, marks, notes, errors };
}
/** 글 칸 안의 글을 고른다(글자 자리로). */
async function pick(page, zone, text) {
  await zone.evaluate((z, text) => {
    const at = z.textContent.indexOf(text), w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT), r = document.createRange(); let pos = 0, from = false;
    if (at < 0) throw new Error('글을 찾지 못함');
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const end = pos + n.data.length;
      if (!from && at < end) { r.setStart(n, at - pos); from = true; n.parentElement.scrollIntoView({ block: 'center' }); }
      if (at + text.length <= end) { r.setEnd(n, at + text.length - pos); break; }
      pos = end;
    }
    const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r);
  }, text);
}
const unpick = page => page.evaluate(() => getSelection().removeAllRanges());
const lessonZone = page => st(page).locator('[data-st-read="history/lesson-1"]');

for (const [label, width, height, touch] of SIZES) test.describe(label, () => {
  test.use(touch ? { hasTouch: true } : {});
  const press = async loc => { await expect(loc).toBeVisible(); if (touch) await loc.tap(); else await loc.click(); };

  test('이야기 글을 골라 형광펜·밑줄·댓글을 남기고, 다시 불러와도 그대로다', async ({ page }) => {
    const { marks, notes, errors } = await open(page, [width, height]);
    await press(at(page, 'go')); await expect(st(page).locator('.st-run-head')).toContainText('1일차 · 이야기');
    const zone = lessonZone(page); await expect(zone).toContainText(STORY.slice(0, 20));
    // 형광펜: 고르면 노트와 같은 줄(여덟 색·모양 바꾸기·댓글)이 뜬다.
    await pick(page, zone, PICK); await expect(bar(page)).toBeVisible(); await expect(bar(page).locator('[data-hl-bar="memo"]')).toBeVisible();
    await shot(page, `story-bar-${width}`); const box = await bar(page).boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
    await press(color(page, '형광펜 노랑')); await expect(zone.locator('mark.hl-pen')).toHaveText(PICK);
    expect(marks.posts[0]).toMatchObject({ source_type: 'study', source_id: LESSON, quote: PICK, mark_kind: 'highlight', mark_color: 'yellow' }); expect(marks.posts[0].source_title).toContain('한국사 · 1일차');
    // 밑줄: 모양을 바꿔 다른 글에 긋는다.
    await unpick(page); await pick(page, zone, PICK2); await press(bar(page).locator('[data-hl-bar="style"]')); await press(color(page, '밑줄 초록'));
    await expect(zone.locator('mark.hl-ul')).toHaveText(PICK2); expect(marks.posts[1]).toMatchObject({ source_id: LESSON, mark_style: 'underline', mark_color: 'green' });
    // 댓글: 칠한 글에 남기면 그 문단 아래 한 줄.
    await unpick(page); await pick(page, zone, PICK); await press(bar(page).locator('[data-hl-bar="memo"]'));
    await page.locator('.kptu-ask-field').fill('가상 댓글: 여기가 헷갈렸다'); await page.locator('.kptu-ask-actions').getByRole('button', { name: '저장' }).click();
    await expect(zone.locator('.hl-memo-line')).toHaveCount(1); expect(notes.posts[0]).toMatchObject({ target_type: 'study', target_id: LESSON, quote: PICK, body: '가상 댓글: 여기가 헷갈렸다' });
    expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `story-marked-${width}`);
    // 다시 불러오면: 멈춘 자리(이야기)에서 이어 하고, 칠한 것·밑줄·댓글이 처음 그릴 때부터 있다.
    await page.reload(); await press(at(page, 'go')); await expect(lessonZone(page).locator('mark.hl-pen')).toHaveText(PICK); await expect(lessonZone(page).locator('mark.hl-ul')).toHaveText(PICK2); await expect(lessonZone(page).locator('.hl-memo-line')).toHaveCount(1);
    // 칠한 곳을 누르면 노트와 같은 작은 메뉴(색 바꾸기·삭제).
    await press(lessonZone(page).locator('mark.hl-pen').first()); await expect(page.locator('#hlMarkMenu')).toBeVisible(); await shot(page, `story-menu-${width}`);
    expect(errors).toEqual([]);
  });

  test('풀기 전의 문제에는 칠한 자리·댓글이 보이지 않고, 답을 고르면 보인다', async ({ page }) => {
    const hl = [hlRow(1, Q1, STEM, '한국사 · 가상'), hlRow(2, WHY1, WHY, '한국사 · 가상', { mark_color: 'green' })], memos = [memoRow(1, Q1, STEM, '가상 댓글: 답은 이것', '한국사 · 가상')];
    const { marks, errors } = await open(page, [width, height], { hl, memos, rows: [{ topic: 'history', item: 'state', body: { box: { q1: { b: 0, d: today, w: 1 } } } }] });
    await press(at(page, 'go')); await expect(st(page).locator('.st-run-head')).toContainText('복습 1/1'); await expect(st(page).locator('.st-q')).toContainText(STEM);
    // 풀기 전: 표시·댓글 없음, 글을 골라도 줄이 뜨지 않는다.
    await expect(st(page).locator('mark.hl-mark')).toHaveCount(0); await expect(st(page).locator('.hl-memo-line')).toHaveCount(0); await expect(st(page).locator('[data-st-read]')).toHaveCount(0);
    await pick(page, st(page).locator('[data-st-read-off="history/q1"]'), STEM); await page.waitForFunction(() => !getSelection().isCollapsed); await expect(bar(page)).toBeHidden(); await unpick(page);
    await shot(page, `quiz-before-${width}`);
    // 보기 누르기는 그대로: 답을 고르면 문제·해설의 표시와 댓글이 나온다.
    await press(st(page).locator('.st-opt').nth(q1[4] - 1)); await expect(st(page).locator('.st-why b')).toHaveText('맞았어요');
    await expect(st(page).locator('[data-st-read="history/q1"] mark.hl-pen')).toHaveText(STEM); await expect(st(page).locator('[data-st-read="history/q1"] .hl-memo-line')).toHaveCount(1);
    await expect(st(page).locator('[data-st-read="history/q1.why"] mark.hl-pen')).toHaveText(WHY);
    // 해설에 새로 칠한다.
    const why = st(page).locator('[data-st-read="history/q1.why"]'), more = q1[5].slice(16, 30).trim(); await pick(page, why, more); await expect(bar(page)).toBeVisible(); await press(color(page, '형광펜 노랑'));
    await expect.poll(() => marks.posts.length).toBe(1); expect(marks.posts[0]).toMatchObject({ source_type: 'study', source_id: WHY1, quote: more });
    expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `quiz-after-${width}`); expect(errors).toEqual([]);
  });
});

test('식물보호 외울 문장에도 칠하고, 카드 앞면에서는 답이 드러나지 않는다 (412)', async ({ page }) => {
  const tip = TIPS[0][1].slice(0, 6), { marks, errors } = await open(page, [412, 915], { query: '?view=study&st=plant' });
  const zone = st(page).locator('[data-st-read="plant/tips"]'); await expect(zone).toContainText(tip);
  await pick(page, zone, tip); await expect(bar(page)).toBeVisible(); await color(page, '형광펜 노랑').click(); await expect(zone.locator('mark.hl-pen')).toHaveText(tip);
  expect(marks.posts[0]).toMatchObject({ source_type: 'study', source_id: TIP }); expect(marks.posts[0].source_title).toBe('식물보호 · 외울 문장');
  await at(page, 'cards').click(); await expect(st(page).locator('[data-st-read]')).toHaveCount(0); await at(page, 'flip').click(); await expect(st(page).locator('[data-st-read^="plant/q"]')).toHaveCount(1);
  expect(await over(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
});

for (const [label, width, height] of [SIZES[1], SIZES[3]]) test(`${label}: 노트의 밑줄·댓글 모아 보기에 '공부' 줄로 나오고, 누르면 공부의 그 글 그 자리로 간다`, async ({ page }) => {
  const title = `한국사 · 1일차 · ${LESSONS[0].t}`, hl = [hlRow(1, LESSON, PICK, title), hlRow(2, WHY1, WHY, '한국사 · 가상 문제'), hlRow(3, studyId('history', 'lesson-999'), '없어진 글', '한국사 · 없어진 글')];
  const memos = [memoRow(1, LESSON, PICK, '가상 댓글: 다시 볼 곳', title)];
  const { errors } = await open(page, [width, height], { query: '', hl, memos, menu: {} });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note');
  // 밑줄 보기: 출처 꼬리표 '공부', 칩 '공부'.
  await (await marksTab(page, 'highlight')).click(); const rows = page.locator(`${MARKS_BOX} .nh-row`); await expect(rows).toHaveCount(3);
  await expect(page.locator(`${MARKS_BOX} [data-nh-row="${H(1)}"] .nh-src`)).toHaveText('공부'); await expect(page.locator('#basketView').getByRole('button', { name: /^공부/ })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/collect-marks-${width}.png` });
  await page.locator(`${MARKS_BOX} [data-nh-row="${H(1)}"] [data-nh-open]`).click();
  await expect(lessonZone(page).locator(`mark.hl-pen[data-hl-id="${H(1)}"]`)).toBeInViewport(); await expect(st(page).locator('[data-st-tab="history"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(lessonZone(page).locator('.hl-memo-line')).toHaveCount(1); await expect(at(page, 'go')).toHaveCount(0); // 하루치를 시작한 것이 아니다(진도 그대로)
  await page.goBack(); await expect(page.locator(`${MARKS_BOX} [data-nh-row="${H(1)}"]`)).toBeVisible(); // 뒤로가기 한 번 = 보던 목록
  // 해설 밑줄: 그 문제를 답·해설과 함께 다시 본다.
  await page.locator(`${MARKS_BOX} [data-nh-row="${H(2)}"] [data-nh-open]`).click(); await expect(st(page).locator(`[data-st-read="history/q1.why"] mark[data-hl-id="${H(2)}"]`)).toBeVisible(); await expect(st(page).locator('.st-opt')).toHaveCount(0);
  await page.goBack(); await expect(page.locator(`${MARKS_BOX} [data-nh-row="${H(3)}"]`)).toBeVisible();
  // 없어진 글: 깨지지 않고 한 줄 알림, 공부 처음 화면.
  await page.locator(`${MARKS_BOX} [data-nh-row="${H(3)}"] [data-nh-open]`).click(); await expect(page.locator('#kptuNotice').filter({ hasText: '원래 기록이 없어요' })).toBeVisible(); await expect(at(page, 'go')).toBeVisible();
  await page.goBack();
  // 댓글 보기: '공부' 줄, 누르면 그 글의 그 댓글.
  await (await marksTab(page, 'comment')).click(); const line = page.locator(`${MEMOS_BOX} [data-memo-line="${M(1)}"]`); await expect(line).toContainText('가상 댓글: 다시 볼 곳'); await expect(line).toContainText('공부');
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/collect-memos-${width}.png` });
  await line.locator('[data-memo-open]').click(); await expect(lessonZone(page).locator('.hl-memo-line')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('밑줄을 처음에 못 읽으면 한 줄로 알리고, 과목을 다시 열면 다시 읽어 칠한 것이 돌아온다 (412)', async ({ page }) => {
  const tip = TIPS[0][1].slice(0, 6), hl = [hlRow(1, TIP, tip, '식물보호 · 외울 문장')];
  const { marks, errors } = await open(page, [412, 915], { query: '?view=study&st=plant', hl, failReads: 99 }); // 다시 해 보는 것까지 모두 실패
  const zone = st(page).locator('[data-st-read="plant/tips"]'); await expect(zone).toContainText(tip); await expect(zone.locator('mark.hl-mark')).toHaveCount(0);
  await expect(page.locator('#kptuNotice')).toContainText('형광펜·밑줄·댓글을 불러오지 못했어요'); // 지워진 것이 아니라 못 읽은 것
  await st(page).locator('[data-st-tab="history"]').click(); await expect(at(page, 'go')).toContainText('오늘 공부 시작');
  marks.failReads = 0; // 서버가 돌아왔다
  await st(page).locator('[data-st-tab="plant"]').click(); await expect(zone.locator('mark.hl-pen')).toHaveText(tip); // 다시 읽었다
  expect(errors).toEqual([]);
});
