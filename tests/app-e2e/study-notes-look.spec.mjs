import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';

// STUDY-TAB 노트 폴더로 읽는 과목(설계 2-5절): 공부 칸에서 읽는 노트의 글 모양이 노트 읽기 화면과 같다.
// 표·굵은 글씨·제목·목록·인용·접기가 든 같은 노트를 두 화면에서 열어, 글 칸과 그 안 요소마다 셈한 모양(글자 크기·굵기·줄 간격·색·여백·테두리·줄바꿈)을 견준다.
// 글은 모두 지어낸 것.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', SHOTS = process.env.STUDY_SHOTS || '';
const ROOT = 'f5750000-0000-4000-8000-000000000001', NOTE = 'e5750000-0000-4000-8000-000000000001';
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks: marks.map(type => ({ type })) } : {}) });
const p = (...content) => ({ type: 'paragraph', content }), h = (level, text) => ({ type: 'heading', attrs: { level }, content: [t(text)] });
const li = (...content) => ({ type: 'list_item', content: [p(...content)] }), cell = (type, text) => ({ type, content: [p(t(text))] });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [
  h(1, '가상 1과 큰 제목'), p(t('첫 문단이다. '), t('굵은 글씨', 'strong'), t('와 보통 글씨가 섞여 있다.')),
  h(2, '가운데 제목'), { type: 'bullet_list', content: [li(t('점 목록 첫 줄')), li(t('점 목록 둘째 줄 '), t('굵게', 'strong'))] },
  { type: 'ordered_list', content: [li(t('번호 목록 첫 줄')), li(t('번호 목록 둘째 줄'))] },
  h(3, '작은 제목'), { type: 'blockquote', content: [p(t('인용한 글 한 줄이다.'))] },
  { type: 'table', content: [
    { type: 'table_row', content: [cell('table_header', '병 이름'), cell('table_header', '병원체'), cell('table_header', '외우는 말')] },
    { type: 'table_row', content: [cell('table_cell', '가상 잎마름병'), cell('table_cell', '곰팡이'), cell('table_cell', '길게 이어지는 설명을 적어 칸이 좁을 때 줄이 어떻게 바뀌는지 본다')] },
    { type: 'table_row', content: [cell('table_cell', '가상 무름병'), cell('table_cell', '세균'), cell('table_cell', '짧은 말')] }] },
  { type: 'toggle', attrs: { open: true }, content: [p(t('접어 둔 풀이 제목')), p(t('접힌 칸 안의 글이다.')), { type: 'bullet_list', content: [li(t('접힌 칸 안의 목록'))] }] },
  { type: 'horizontal_rule' }, p(t('마지막 문단이다.')),
] } };
const PROPS = ['fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'color', 'backgroundColor', 'marginTop', 'marginBottom', 'marginLeft', 'paddingTop', 'paddingBottom', 'paddingLeft', 'paddingRight',
  'borderTopWidth', 'borderBottomWidth', 'borderLeftWidth', 'borderTopColor', 'borderLeftColor', 'whiteSpace', 'wordBreak', 'overflowWrap', 'textAlign', 'listStyleType', 'display', 'verticalAlign', 'alignItems', 'alignContent', 'gap', 'position', 'minHeight', 'float', 'cursor'];
const PARTS = ['.ed-doc', 'h2', 'h3', 'h4', 'p', 'strong', 'ul', 'ul > li', 'ol', 'ol > li', 'blockquote', 'blockquote p', '.ed-table-wrap', 'table', 'th', 'td', 'th p', 'td p', 'details', 'summary', 'summary > .kptu-chev', '.ed-toggle-body', '.ed-toggle-body p', 'hr'];
// 글 칸 자체는 화면마다 자리(여백·폭)가 다르다. 글 모양만 견준다.
const ZONE = ['fontSize', 'fontWeight', 'lineHeight', 'color', 'whiteSpace', 'wordBreak', 'overflowWrap', 'textAlign', 'zoom'];
const look = zone => zone.evaluate((z, { PROPS, PARTS, ZONE }) => {
  const pick = (el, props) => { const cs = getComputedStyle(el); return Object.fromEntries(props.map(k => [k, cs[k]])); }, out = { zone: pick(z, ZONE) };
  for (const sel of PARTS) { const el = z.querySelector(sel); out[sel] = el ? pick(el, PROPS) : null; }
  return out;
}, { PROPS, PARTS, ZONE });

async function start(page, width) {
  await page.setViewportSize({ width, height: 900 }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const note = { id: NOTE, workspace_id: 'w', kind: 'note', title: '가상과목 1권 1과 · 서식이 많은 글', raw_text: '가상 1과 큰 제목\n첫 문단이다.', doc: DOC, occurred_at: STUDY_NOW, created_at: '2026-12-30T00:00:00Z', updated_at: '2026-12-30T00:00:00Z', archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: ROOT }, tags: [], props: {} };
  const srv = studyServer(page, { rows: [{ topic: 'tele', item: 'state', body: { lib: { folder: ROOT } } }] }); await fakeMic(page);
  await openHome(page, { query: '?view=study&st=tele', now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => {
    await srv.install();
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [{ id: ROOT, workspace_id: 'w', name: '가상과목', parent_id: null, sort_order: 0, color: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' }] }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const q = new URL(r.request().url()).searchParams; if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
      if (q.get('metadata->>folder_id')) return r.fulfill({ json: [{ id: note.id, title: note.title, updated_at: note.updated_at, parent_note_id: null, folder_id: ROOT }] });
      return r.fulfill({ json: Number(q.get('offset') || 0) ? [] : [structuredClone(note)] });
    });
    await page.route(u => u.origin === SB && ['/rest/v1/app_news_highlights', '/rest/v1/app_note_comments', '/rest/v1/app_record_links'].includes(u.pathname), r => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
    await routeMemos(page, {});
  } });
  return { errors };
}

for (const width of [412, 690, 1280]) test(`공부 칸의 노트 글 모양이 노트 읽기 화면과 같다: 제목·굵게·목록·인용·표·접기 (${width})`, async ({ page }) => {
  const { errors } = await start(page, width);
  // ① 공부 칸에서 연다.
  await page.locator(`#studyView [data-st-note-row="${NOTE}"]`).click(); const mine = page.locator(`#studyView [data-st-note="${NOTE}"]`);
  await expect(mine.locator('table')).toBeVisible(); await expect(mine.locator('details')).toBeVisible();
  const got = await look(mine); if (SHOTS) await page.screenshot({ path: `${SHOTS}/look-study-${width}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
  // ② 같은 노트를 노트 읽기 화면에서 연다.
  await page.evaluate(() => window.KPTURouter.go('basket')); await chooseBasketKind(page, 'note');
  await page.locator(`#basketView [data-note-row="${NOTE}"]`).first().click(); const theirs = page.locator('#basketView [data-basket-read-text]');
  await expect(theirs.locator('table')).toBeVisible(); const want = await look(theirs); if (SHOTS) await page.screenshot({ path: `${SHOTS}/look-note-${width}.png`, fullPage: true });
  const diff = []; for (const key of Object.keys(want)) { expect(want[key], `노트 화면에 ${key}가 있다`).not.toBeNull(); for (const k of Object.keys(want[key])) if (got[key]?.[k] !== want[key][k]) diff.push(`${key} ${k}: 공부 ${got[key]?.[k]} ≠ 노트 ${want[key][k]}`); }
  expect(diff).toEqual([]);
  expect(errors).toEqual([]);
});
