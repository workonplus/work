import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { createHandler } from '../../supabase/functions/mcp-read/core.mjs';
// AI-노트서식(설계 docs/design/mcp-claude-write.md 20절): AI 연결로 표 있는 노트의 숫자 하나를 고친 뒤 저장된 문서를 노트 읽기 화면이 표·굵게로 그리는지.
// 입구(mcp-read)를 가짜 서버에 이어 진짜로 읽고 고친 결과를 화면에 준다. 모두 가짜 자료(네트워크 없음).
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', SHOTS = process.env.NOTE_AI_SHOTS || '';
const T = (text, ...marks) => (marks.length ? { type: 'text', text, marks } : { type: 'text', text });
const P = (...content) => ({ type: 'paragraph', attrs: { style: 'body2' }, content });
const cell = (type, ...content) => ({ type, attrs: { colspan: 1, rowspan: 1 }, content: [P(...content)] });
const DOC = { v: 'ed1', g: 2, doc: { type: 'doc', content: [
  { type: 'heading', attrs: { level: 2 }, content: [T('가상 예산표')] }, P(T('합계(원)', { type: 'strong' }), T('은 아래 표와 같다. 셈은 2*3*4')),
  { type: 'table', content: [
    { type: 'table_row', content: [cell('table_header', T('항목')), cell('table_header', T('금액')), cell('table_header', T('메모'))] },
    { type: 'table_row', content: [cell('table_cell', T('인쇄', { type: 'strong' })), cell('table_cell', T('12,000', { type: 'color', attrs: { color: 'red' } })), cell('table_cell', T('가상 인쇄소'))] },
    { type: 'table_row', content: [cell('table_cell', T('운송')), cell('table_cell', T('3,000')), cell('table_cell', T('두 번'))] }] },
  P(T('끝 줄', { type: 'highlight', attrs: { color: 'yellow' } }))] } };
const NEW = '**새 표**\n\n| 이름 | 수 |\n|---|--:|\n| **가** | 1 |\n| 나 | 2 |\n\n- [x] 끝난 일';

// 가짜 DB 한 곳: 입구의 쓰기 RPC가 읽고 고치는 행을 그대로 화면의 app_notes로 준다.
async function throughConnection() {
  const at = '2026-12-30T01:00:00Z', base = { workspace_id: 'w', kind: 'note', occurred_at: at, created_at: at, archived_at: null, ai_export_allowed: true, attachments: [], tags: [] };
  const rows = [{ ...base, id: 'n-ai', title: '합성 예산 노트', raw_text: '옛 글자', doc: DOC, metadata: { markdown: false }, updated_at: at }];
  const env = { supabaseUrl: SB, anonKey: 'public-anon', resourceUrl: `${SB}/functions/v1/mcp-read` };
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url'), token = `${b64({ alg: 'none' })}.${b64({ sub: 'u1', client_id: 'ai' })}.signature-part-xx`;
  const handle = createHandler({ env, fetchImpl: async (url, init = {}) => {
    const json = v => new Response(JSON.stringify(v));
    if (url.endsWith('/oauth/userinfo')) return json({ sub: 'u1' });
    const { p_tool, p_args: a } = JSON.parse(init.body), row = rows[0];
    if (p_tool === 'web2_record_get') return json({ records: [{ type: 'note', id: row.id, version: row.updated_at, body: { text: row.raw_text }, source: { doc: row.doc, raw_text: row.raw_text, markdown: false } }] });
    if (p_tool === 'web2_note_edit') Object.assign(row, { raw_text: a.body, doc: a.doc ?? null, updated_at: '2026-12-30T02:00:00Z' });
    else rows.push({ ...base, id: 'n-new', title: a.title, raw_text: a.body, doc: a.doc ?? null, metadata: { markdown: true }, updated_at: '2026-12-30T03:00:00Z' });
    return json({ result: { ok: true, kind: 'note', id: 'x', version: 'v', action: 'edit' } });
  } });
  const call = async (name, args) => (await (await handle(new Request(env.resourceUrl, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) }))).json()).result;
  const id = '70000000-0000-4000-8000-000000000001', got = (await call('record_get', { kind: 'note', id })).structuredContent.records[0];
  const done = await call('note_edit', { note_id: id, base_version: got.version, body: got.body.text.replace('12,000', '13,500') });
  expect(done.isError, done.content[0].text).toBeFalsy();
  expect((await call('note_create', { title: '합성 새 노트', body: NEW })).isError).toBeFalsy();
  return rows;
}

for (const width of [412, 1280]) {
  test(`AI 연결로 고친 노트와 새 노트가 읽기 화면에서 표·굵게로 보인다 ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const rows = await throughConnection(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openHome(page);
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const q = new URL(r.request().url()).searchParams;
      if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
      if (q.get('metadata')) return r.fulfill({ json: [] });
      return r.fulfill({ json: rows.filter(x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'))).slice(Number(q.get('offset') || 0)) });
    });
    await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
    await page.evaluate(() => window.KPTURouter.go('basket'));
    await chooseBasketKind(page, 'note');
    for (const [title, id, check] of [
      ['합성 예산 노트', 'edit', async body => {
        await expect(body.locator('table tr')).toHaveCount(3);
        await expect(body.locator('table tr').nth(1).locator('td')).toHaveText(['인쇄', '13,500', '가상 인쇄소']);
        await expect(body.locator('strong')).toHaveText(['합계(원)', '인쇄']);
        await expect(body).toContainText('2*3*4');
      }],
      ['합성 새 노트', 'new', async body => {
        await expect(body.locator('table tr')).toHaveCount(3);
        await expect(body.locator('strong')).toHaveText(['새 표', '가']);
        await expect(body).toContainText('끝난 일');
      }]]) {
      if (id === 'new') { await page.evaluate(() => window.KPTURouter.go('home')); await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note'); }
      await page.locator('[data-note-host] [data-note-row]').filter({ hasText: title }).click();
      const body = page.locator('[data-note-detail] [data-basket-read-text]');
      await check(body);
      await expect(body).not.toContainText('**'); await expect(body).not.toContainText('|');
      const box = await body.locator('table').boundingBox();
      expect(box.x + box.width).toBeLessThanOrEqual(width + 1);
      if (SHOTS) { mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/note-ai-${id}-${width}.png` }); }
    }
    expect(errors).toEqual([]);
  });
}
