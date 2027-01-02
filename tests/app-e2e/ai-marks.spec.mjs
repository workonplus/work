// AI 연결로 칠한 형광펜과 단 댓글(요청 5575번, 설계 docs/design/mcp-claude-write.md 21절)이 노트 화면에서 그 자리에, 쓴 이가 가려져 보이는지.
// 입구(mcp-read)를 가짜 서버에 이어 진짜로 자리를 셈한 결과를 화면에 준다: 같은 글이 여럿인 노트에서 정한 번째에만 칠해져야 한다. 글은 모두 지어낸 것.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { noteViewOpen } from './helpers/note-view.mjs';
import { studyServer, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { studyId } from '../../app/study-model.mjs';
import { STORIES } from '../../app/study/history-stories.mjs';
import { createHandler } from '../../supabase/functions/mcp-read/core.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', NOTE = 'd5750000-0000-4000-8000-000000000001', SHOTS = process.env.SHOT_DIR || '', V = 'ab'.repeat(16);
const U = n => `e5750000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) }), p = (...content) => ({ type: 'paragraph', content });
const cell = text => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1 }, content: [p(t(text))] });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [
  p(t('첫 줄에 물을 준다.')),
  { type: 'bullet_list', content: [{ type: 'list_item', content: [p(t('둘째 줄에 물을 준다.'))] }] },
  { type: 'table', content: [{ type: 'table_row', content: [cell('표에서도 '), cell('물을 준다')] }] },
  p(t('끝줄에 '), t('물을', { type: 'strong' }), t(' 준다. 잎은 아침에 본다.')),
] } };
const at = s => `2027-01-01T01:00:${s}Z`;
const memo = (n, body, x = {}) => ({ id: U(n), workspace_id: 'w', target_type: 'note', target_id: NOTE, target_title: '가상 공부', body, quote: null, kind: null, created_at: at(n), updated_at: at(n), ...x });

// AI가 시킨 일을 입구에 넣고, DB로 가는 일 목록을 화면이 읽을 줄로 옮긴다.
async function throughConnection(actions) {
  const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` }, b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  let sent = null;
  const handle = createHandler({ env, fetchImpl: async (url, init = {}) => {
    const json = v => new Response(JSON.stringify(v));
    if (url.endsWith('/oauth/userinfo')) return json({ sub: 'u1' });
    const { p_tool, p_args } = JSON.parse(init.body);
    if (p_tool === 'web2_marks_get') return json({ records: [{ type: 'marks', version: V, source: { doc: DOC, raw_text: '', markdown: false, marks: [] } }] });
    sent = p_args.actions; return json({ result: { ok: true } });
  } });
  const res = await (await handle(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'ai' })}.signature-part-xx` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'marks_edit', arguments: { kind: 'note', id: NOTE, base_version: V, actions } } }) }))).json();
  expect(res.result?.isError, JSON.stringify(res)).toBeFalsy();
  return sent.map((a, i) => ({ id: U(50 + i), workspace_id: 'w', source_type: 'note', source_id: NOTE, source_part: null, quote: a.quote, quote_prefix: a.prefix, quote_suffix: a.suffix, memo: null, mark_kind: 'highlight', mark_color: a.color, mark_style: a.style === 'underline' ? 'underline' : null, created_at: at(40 + i), updated_at: at(40 + i) }));
}

for (const width of [412, 1280]) test(`AI가 칠한 자리와 AI 댓글 표시 ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const hl = await throughConnection([{ do: 'highlight', quote: '물을 준다', nth: 4, color: 'green' }, { do: 'highlight', quote: '물을 준다', nth: 2, color: 'blue', style: 'underline' }, { do: 'highlight', quote: '물을 준다', nth: 3, color: 'pink' }]);
  const memos = [memo(10, '왜 아침인가요?', { quote: '물을 준다' }), memo(11, '흙이 마르기 전이라서예요.\n둘째 줄 설명', { quote: '물을 준다', kind: 'ai' }), memo(12, '선생님: 예전에 단 답'), memo(13, '내가 쓴 전체 댓글'), memo(14, '전체에 단 설명', { kind: 'ai' })];
  await openHome(page);
  const day = '2026-12-30T00:00:00Z', note = { id: NOTE, workspace_id: 'w', kind: 'note', title: '가상 공부', raw_text: '물을 준다', doc: DOC, occurred_at: day, created_at: day, updated_at: day, archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: {} };
  await page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/'), r => {
    const table = new URL(r.request().url()).pathname.slice('/rest/v1/'.length);
    if (r.request().method() !== 'GET') return r.fallback();
    if (table === 'app_notes') return r.fulfill({ json: [structuredClone(note)] });
    if (table === 'app_news_highlights') return r.fulfill({ json: structuredClone(hl) });
    if (['app_note_folders', 'app_note_comments', 'app_record_links'].includes(table)) return r.fulfill({ json: [] });
    return r.fallback();
  });
  await routeMemos(page, { memos });
  await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note');
  await page.locator(`#basketView [data-note-row="${NOTE}"]`).first().click();
  const zone = page.locator('#basketView [data-basket-read-text]');
  await expect(zone.locator('mark.hl-mark').first()).toBeVisible();
  // ① 정한 번째에만: 첫 줄은 그대로, 목록은 밑줄, 표는 분홍, 끝줄(굵은 글이 끼어도)은 초록.
  const painted = sel => zone.locator(sel).evaluateAll(list => list.map(el => [...el.querySelectorAll('mark.hl-mark')].map(m => m.textContent).join('')));
  await expect(zone.locator('p').first().locator('mark')).toHaveCount(0);
  expect(await painted('li')).toEqual(['물을 준다']); await expect(zone.locator('li mark.hl-ul.hl-c-blue')).toHaveCount(1);
  expect((await painted('table'))[0]).toBe('물을 준다'); await expect(zone.locator('table mark.hl-pen.hl-c-pink')).toHaveCount(1);
  expect((await painted('p')).at(-1)).toBe('물을 준다'); await expect(zone.locator('p').last().locator('mark.hl-pen.hl-c-green').first()).toBeVisible();
  // ② 글 속 댓글 줄: AI 것만 앞에 'AI'. 펼치면 전체 글.
  const lines = zone.locator('.hl-memo-line');
  await expect(lines).toHaveCount(2); await expect(lines.nth(0)).toHaveAttribute('data-memo-head', '왜 아침인가요?'); await expect(lines.nth(1)).toHaveAttribute('data-memo-head', 'AI · 흙이 마르기 전이라서예요. …');
  await lines.nth(1).click(); await expect(lines.nth(1).locator('b.ai')).toHaveText('AI'); await expect(lines.nth(1).locator('.b')).toContainText('둘째 줄 설명');
  // ③ 글 아래 댓글 칸: AI 둘에만 작은 글자. 예전에 '선생님'을 붙여 단 답은 그 글 그대로.
  const row = n => page.locator(`#basketView .memo-th-row[data-cm-row="${U(n)}"]`);
  await expect(page.locator('#basketView .memo-th .memo-ai')).toHaveText(['AI', 'AI']);
  for (const [n, count] of [[10, 0], [11, 1], [12, 0], [13, 0], [14, 1]]) await expect(row(n).locator('.memo-ai')).toHaveCount(count);
  await expect(row(12)).toContainText('선생님: 예전에 단 답');
  await row(14).scrollIntoViewIfNeeded();
  const box = await row(14).locator('.memo-ai').boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-marks-${width}.png`, fullPage: true });
  // ④ 모아 보기 줄도 같다.
  await noteViewOpen(page, 'comment');
  await expect(page.locator(`#basketView [data-memo-line="${U(14)}"] .memo-ai`)).toHaveText('AI'); await expect(page.locator(`#basketView [data-memo-line="${U(13)}"] .memo-ai`)).toHaveCount(0);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-marks-list-${width}.png` });
  expect(errors).toEqual([]);
});

for (const width of [412, 1280]) test(`공부 글에 AI가 이어 단 댓글도 앞에 AI ${width}`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const id = studyId('history', 'lesson-1'), quote = STORIES[0][0][1][0].slice(8, 30).trim(), x = { target_type: 'study', target_id: id, target_title: '한국사 · 가상', quote };
  const memos = [memo(10, '왜 그런가요?', x), memo(11, '이어서 단 설명\n둘째 줄', { ...x, kind: 'ai' })], srv = studyServer(page, {});
  const pen = { id: U(50), workspace_id: 'w', source_type: 'study', source_id: id, source_part: null, quote, quote_prefix: '', quote_suffix: '', memo: null, mark_kind: 'highlight', mark_color: 'green', mark_style: null, created_at: at(40), updated_at: at(40) };
  await openHome(page, { menuLayout: null, query: '?view=study', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => {
    await srv.install(); await routeMemos(page, { memos });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => r.fulfill({ json: [pen] }));
  } });
  await page.locator('#studyView .st [data-st-go]').click();
  const zone = page.locator('#studyView [data-st-read="history/lesson-1"]'), lines = zone.locator('.hl-memo-line');
  await expect(zone.locator('mark.hl-pen.hl-c-green')).toHaveText(quote);
  await expect(lines).toHaveCount(2); await expect(lines.nth(0)).toHaveAttribute('data-memo-head', '왜 그런가요?'); await expect(lines.nth(1)).toHaveAttribute('data-memo-head', 'AI · 이어서 단 설명 …');
  await lines.nth(1).click(); await expect(lines.nth(1).locator('b.ai')).toHaveText('AI');
  const box = await lines.nth(1).boundingBox(); expect(box.x + box.width).toBeLessThanOrEqual(width);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/ai-study-${width}.png` });
  expect(errors).toEqual([]);
});
