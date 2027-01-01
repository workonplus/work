// 이슈 5549번: 노트 [공유…] → 보내기 HTML·PDF 파일이 노트 읽기와 같은 모양인지 — 실제로 만든 파일을 열어 잰다.
// - 표(줄이 많은 표·줄 높이를 정한 표·칸 안 댓글·폭을 넘는 표)가 마지막 줄·칸까지, 목록 모양(글머리표 넷·번호 다섯·자동·할 일 네모)이 그대로.
// - 줄글 노트의 맨 아래 댓글에는 고른 글이 짧게 붙고, 나가는 글에 없는 고른 글은 붙지 않는다.
// - 음영 칸 13가지 × 형광펜 8색 위의 글자와 그 칸의 댓글이 밝은·어두운 화면에서 4.5:1 이상(앱 노트·받은 화면·파일이 같은 ed-doc.css 규칙).
// - 본문 속 하위 노트 줄과 넣은 기록(세 모양·겹친 것·지워진 것)이 읽기 화면에 보이는 만큼 나온다.
// 값은 모두 합성.
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { openNoteRowMenu } from './helpers/note-row-menu.mjs';
import { CELL_SHADES } from '../../app/ed-schema.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N1 = '71000000-0000-4000-8000-000000000001', at = '2026-10-05T01:00:00Z';
const para = (text, style) => ({ type: 'paragraph', ...(style ? { attrs: { style } } : {}), content: [{ type: 'text', text }] });
const table = (name, rows, { cols = 3, height, shade = () => null, width } = {}) => ({ type: 'table', content: Array.from({ length: rows }, (_, r) => ({ type: 'table_row', ...(height ? { attrs: { height } } : {}),
  content: Array.from({ length: cols }, (_, c) => ({ type: r ? 'table_cell' : 'table_header', attrs: { ...(shade(r) ? { shade: shade(r) } : {}), ...(width ? { colwidth: [width] } : {}) }, content: [para(`${name} ${r}줄 ${c}칸`)] })) })) });
const item = (text, attrs, ...more) => ({ type: 'list_item', ...(attrs ? { attrs } : {}), content: [para(text), ...more] });
const list = (type, marker, ...items) => ({ type, ...(marker ? { attrs: { marker } } : {}), content: items });
const BULLETS = ['disc', 'dash', 'circle', 'square'], ORDERS = ['decimal', 'paren', 'parens', 'circled', 'hangul'];
const docOf = (...content) => ({ v: 'ed1', doc: { type: 'doc', content } });

async function start(page, { doc = null, text = '', memos = [], notes = [], embeds = null, own = {} }) {
  await page.setViewportSize({ width: 1280, height: 900 });
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const note = { id: N1, workspace_id: 'w', kind: 'note', title: '가상 노트', raw_text: text || '가상 글', ...(doc ? { doc } : {}), occurred_at: at, created_at: at, updated_at: at, archived_at: null, deleted_at: null, ai_export_allowed: true, attachments: [], metadata: {}, parent_note_id: null, ...own };
  const others = notes.map(n => ({ ...note, title: '', raw_text: '가상 글', doc: null, ...n }));
  if (embeds) await page.route(SB + '/rest/v1/rpc/app_embed_read', r => embeds(r, r.request().postDataJSON().p_refs));
  const get = (path, rows) => page.route(u => u.origin === SB && u.pathname === '/rest/v1/' + path, r => r.request().method() === 'GET' ? r.fulfill({ json: rows }) : r.fulfill({ status: 500, json: {} }));
  await get('app_notes', [note, ...others]); await get('app_note_folders', []); await get('app_news_highlights', []);
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({ json: [] }) : r.fallback());
  await routeMemos(page, { memos: memos.map(([body, quote], i) => ({ id: `73000000-0000-4000-8000-00000000000${i}`, workspace_id: 'w', target_type: 'note', target_id: N1, target_title: '가상 노트', body, quote, kind: null, created_at: `2026-10-2${i}T01:00:00Z`, updated_at: at })) });
  await page.evaluate(() => window.KPTUViewLoader.load('basket')); // 화면 묶음을 받는 시간이 아래 '보임' 기다림에 섞이지 않게(record-links-fixture.mjs openNotes와 같음)
  await page.evaluate(() => window.KPTURouter.go('basket', { source: 'delegated' }));
  await chooseBasketKind(page, 'note');
  await page.locator('[data-note-view="list"]').click();
  await expect(page.locator(`#noteRows [data-note-row="${N1}"]`)).toHaveCount(1);
  return errors;
}
async function send(page, kind, comments = false) {
  await openNoteRowMenu(page, N1, { root: '#noteRows' });
  await page.locator('#noteDocMenu [data-note-share]').click();
  const box = page.locator('#noteShareSheet [data-ns-sec="send"]');
  if (comments) { await box.locator('[data-ns-pick="comments"]').click(); await expect(box.locator('[data-ns-pick="comments"]')).toBeChecked(); }
  const [dl] = await Promise.all([page.waitForEvent('download'), box.locator(`[data-ns-send="${kind}"]`).click()]);
  return readFileSync(await dl.path());
}
async function openFile(page, html) { const v = await page.context().newPage(); await v.setContent(String(html)); return v; }

test('HTML: 표가 마지막 줄·칸까지 나오고(30줄·줄 높이·칸 안 댓글·넓은 표), 글꼴이 커져도 잘리지 않는다', async ({ page }) => {
  const doc = docOf(para('앞 문단'), table('짧은', 4, { shade: r => (r === 3 ? 'gray5' : null) }), table('긴', 30), table('높은', 3, { height: 80 }), table('넓은', 2, { cols: 8, width: 160 }), para('끝 문단'));
  const errors = await start(page, { doc, memos: [['칸 안 가상 댓글\n둘째 줄', '긴 29줄 1칸']] });
  const v = await openFile(page, await send(page, 'html', true));
  const cut = () => v.evaluate(() => [...document.querySelectorAll('[data-nb-export] tr:last-child, [data-nb-export] td:last-child, [data-nb-export] .sm-memo')].filter(row => {
    const r = row.getBoundingClientRect();
    for (let n = row.parentElement; n; n = n.parentElement) { if (getComputedStyle(n).overflowY === 'visible') continue; const b = n.getBoundingClientRect(); if (n !== document.body && n !== document.documentElement && (r.bottom > b.top + n.clientHeight + 1 || r.right > b.left + n.clientWidth + 1)) return true; }
    return false;
  }).map(row => row.textContent));
  expect(await cut()).toEqual([]);
  const rowHeights = await v.locator('table').nth(2).locator('tr').evaluateAll(rows => rows.map(r => Math.round(r.getBoundingClientRect().height)));
  for (const h of rowHeights) expect(Math.abs(h - 80), `정한 줄 높이 ${h}`).toBeLessThanOrEqual(1);
  await expect(v.locator('table').nth(1).locator('tr').last().locator('.sm-memo')).toHaveText('칸 안 가상 댓글\n둘째 줄', { useInnerText: true });
  // 다른 글꼴·큰 글자로 여는 기기: 줄이 늘어도 아래 줄이 잘리거나 다음 글과 겹치지 않는다.
  await v.addStyleTag({ content: '[data-nb-export] p{font-size:22px!important;line-height:2!important}' });
  expect(await cut()).toEqual([]);
  expect(await v.evaluate(() => { const t = [...document.querySelectorAll('table')], p = [...document.querySelectorAll('p')].find(e => e.textContent === '끝 문단'); return p.getBoundingClientRect().top >= t.at(-1).getBoundingClientRect().bottom; })).toBe(true);
  expect(errors).toEqual([]);
});

test('PDF: 표의 마지막 줄이 그림에 온전히 들어간다', async ({ page }) => {
  const errors = await start(page, { doc: docOf(table('긴', 30, { shade: r => (r === 29 ? 'gray5' : null) })) });
  const pdf = (await send(page, 'pdf')).toString('latin1');
  const head = /\/Width (\d+) \/Height (\d+)[^>]*\/Length (\d+) >>\nstream\n/.exec(pdf), from = head.index + head[0].length;
  const jpeg = Buffer.from(pdf.slice(from, from + Number(head[3])), 'latin1').toString('base64');
  // 마지막 줄만 가장 진한 회색: 첫 칸 왼쪽 여백 자리를 세로로 훑어 그 색이 이어진 높이를 잰다(종이 760px 기준).
  const band = await page.evaluate(async src => {
    const img = new Image(); img.src = 'data:image/jpeg;base64,' + src; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const k = img.width / 760, d = x.getImageData(Math.round(42 * k), 0, 1, img.height).data; let n = 0;
    for (let i = 0; i < d.length; i += 4) if (Math.abs(d[i] - 0x58) < 14 && Math.abs(d[i + 1] - 0x58) < 14 && Math.abs(d[i + 2] - 0x53) < 14) n++;
    return n / k;
  }, jpeg);
  expect(band, '마지막 줄 높이(px)').toBeGreaterThan(34);
  expect(errors).toEqual([]);
});

test('HTML: 글머리표 넷·번호 다섯·자동 모양·할 일 네모가 노트 읽기와 같다', async ({ page }) => {
  const doc = docOf(...BULLETS.map(m => list('bullet_list', m, item('글머리 ' + m))), ...ORDERS.map(m => list('ordered_list', m, item('번호 ' + m), item('둘째'))),
    list('bullet_list', null, item('자동 하나', null, list('bullet_list', null, item('자동 둘')))), list('bullet_list', 'check', item('끝낸 일', { checked: true }), item('남은 일', { checked: false })));
  const errors = await start(page, { doc });
  const v = await openFile(page, await send(page, 'html'));
  // 파일 안에서 쓰는 이름마다 규칙이 있고, 그 규칙이 앱의 규칙과 같다.
  const read = p => p.evaluate(() => { const out = {}; const go = l => { for (const r of l) { if (r instanceof CSSCounterStyleRule) out[r.name] = r.cssText; else if (r.cssRules) go(r.cssRules); } }; for (const s of document.styleSheets) { try { go(s.cssRules); } catch { /* 다른 곳의 파일 */ } } return out; });
  const types = await v.locator('ul:not(.ed-ul-check),ol').evaluateAll(els => els.map(e => getComputedStyle(e).listStyleType));
  expect(types).toEqual([...BULLETS.map(m => 'ed-b-' + m), ...ORDERS.map(m => 'ed-o-' + m), 'ed-b-disc', 'ed-b-circle']);
  const mine = await read(v), app = await read(page);
  for (const t of types) { expect(mine[t], t).toBeTruthy(); expect(mine[t]).toBe(app[t]); }
  const checks = v.locator('ul.ed-ul-check > li');
  expect(await checks.allTextContents()).toEqual(['☑끝낸 일', '☐남은 일']);
  expect(await checks.evaluateAll(els => els.map(li => { const [m, p] = [...li.children].map(e => e.getBoundingClientRect()); return m.width > 0 && m.right <= p.left + 1 && Math.abs(m.top - p.top) < 4; }))).toEqual([true, true]);
  expect(errors).toEqual([]);
});

test('줄글 노트 HTML: 맨 아래 댓글에 고른 글이 짧게 붙고, 글에 없는 고른 글은 붙지 않는다', async ({ page }) => {
  const long = '가상 셋째 줄은 고른 글이 아주 길 때 한 줄로 짧게 줄어드는지 보려고 일부러 길게 이어서 적은 합성 글이고 끝까지는 보이지 않아야 한다';
  const errors = await start(page, { text: `가상 첫째 줄\n가상 둘째 줄 글\n${long}`, memos: [['둘째 줄 댓글', '둘째 줄'], ['긴 글 댓글', long], ['지운 글 댓글', '지금은 없는 비밀 글'], ['전체 댓글', null]] });
  const html = String(await send(page, 'html', true)), v = await openFile(page, html);
  const rows = await v.locator('.sm-rest .sm-memo').evaluateAll(els => els.map(e => [e.querySelector('.sm-quote')?.textContent ?? '', e.lastChild.textContent]));
  expect(rows.map(r => r[1])).toEqual(['둘째 줄 댓글', '긴 글 댓글', '지운 글 댓글', '전체 댓글']);
  expect(rows[0][0]).toBe('“둘째 줄”');
  expect(rows[1][0]).toMatch(/^“가상 셋째 줄은 .*…”$/); expect([...rows[1][0]].length).toBeLessThanOrEqual(63);
  expect([rows[2][0], rows[3][0]]).toEqual(['', '']);
  expect(html).not.toContain('비밀 글');
  expect(errors).toEqual([]);
});

for (const scheme of ['light', 'dark']) test(`음영 13가지 × 형광펜 8색 글자·링크·글자색과 그 칸 댓글이 4.5:1 이상 (${scheme})`, async ({ page }) => {
  await page.emulateMedia({ colorScheme: scheme });
  await start(page, { text: '가상 글' }); // 실제 노트 화면(#basketView의 화면별 글자 규칙까지) 안에서 잰다
  const low = await page.evaluate(async ({ shades }) => {
    const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: '/app/ed-doc.css' });
    await new Promise((ok, no) => { css.onload = ok; css.onerror = no; document.head.append(css); });
    const { MARK_COLORS, markToken } = await import('/app/text-highlights-model.mjs');
    const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const px = c => { g.clearRect(0, 0, 1, 1); g.fillStyle = c; g.fillRect(0, 0, 1, 1); return [...g.getImageData(0, 0, 1, 1).data]; };
    const lum = c => { const [r, gr, b] = px(c).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
    const ratio = e => { let b = e; while (px(getComputedStyle(b).backgroundColor)[3] === 0) b = b.parentElement; const [x, y] = [lum(getComputedStyle(e).color), lum(getComputedStyle(b).backgroundColor)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
    const read = document.createElement('div'); read.className = 'basket-read note-read'; read.innerHTML = '<div class="basket-read-text"><div class="ed-doc"></div></div>';
    document.querySelector('#appView #basketView').append(read); const doc = read.querySelector('.ed-doc');
    const out = []; let n = 0;
    const see = (e, name) => { n++; const r = ratio(e); if (r < 4.5) out.push(`${name} ${r.toFixed(2)}`); };
    for (const s of shades) {
      doc.innerHTML = `<table><tbody><tr><td class="ed-sh ed-sh-${s}"><p class="ed-p ed-body3">글</p></td></tr></tbody></table>`;
      const p = doc.querySelector('p'), add = (cls, tag = 'span', to = p) => { const e = document.createElement(cls === 'ed-link' ? 'a' : tag); if (cls === 'ed-link') e.href = 'https://example.com/'; e.className = cls; e.textContent = '글'; to.append(e); return e; };
      see(p, s + ' 작은 글');
      for (const memo of ['hl-memo-line', 'sm-memo']) see(add(memo), `${s} ${memo}`);
      for (const c of MARK_COLORS) for (const w of ['', 'ed-link', ...['red', 'orange', 'green', 'blue', 'purple', 'gray'].map(x => 'ed-c ed-c-' + x)]) see(add('hl-mark hl-pen hl-c-' + markToken(c), 'mark', add(w)), `${s} ${c} ${w}`);
      // 요청 5559번: 밑줄은 바탕이 없으니 글자는 그 칸 글자색 그대로여야 읽힌다.
      for (const u of ['hl-mark hl-ul', 'hl-mark hl-ul sm-ul']) see(add(u + ' hl-c-yellow', 'mark'), `${s} ${u}`);
      for (const c of MARK_COLORS) { const e = add('hl-mark hl-ul hl-c-' + markToken(c), 'mark'), line = getComputedStyle(e).textDecorationColor, [x, y] = [lum(line), lum(getComputedStyle(e.closest('td')).backgroundColor)].sort((p, q) => q - p), r = (x + 0.05) / (y + 0.05); if (r < 2.5) out.push(`${s} 선 ${c} ${r.toFixed(2)}`); }
    }
    read.remove();
    return { out, n };
  }, { shades: CELL_SHADES });
  expect(low.n).toBe(13 * (3 + 8 * 8 + 2));
  expect(low.out).toEqual([]);
});

const K1 = '71000000-0000-4000-8000-000000000011', K2 = '71000000-0000-4000-8000-000000000012', K3 = '71000000-0000-4000-8000-000000000013';
const M1 = '72000000-0000-4000-8000-000000000001', G1 = '72000000-0000-4000-8000-000000000002', O1 = '72000000-0000-4000-8000-000000000003';
const embed = (kind, id, look) => ({ type: 'record_embed', attrs: { kind, id, ...(look ? { look } : {}) } });
const LONG_HEAD = Array.from({ length: 12 }, (_, i) => `가상 조직 기록 ${i + 1}째 줄`).join('\n');
const answer = { [M1]: { state: 'live', title: '가상 회의', at, rev: at, head: '회의 앞 글', more: false, doc: docOf(para('회의 전체 글'), embed('note', K3, 'full')) }, [O1]: { state: 'live', title: '가상 조직 기록', at, rev: at, head: LONG_HEAD, more: true } };
const embedDoc = () => docOf(para('앞 문단'), { type: 'subnote', attrs: { id: K1 } }, embed('meeting', M1, 'full'), embed('org_record', O1), embed('note', K3, 'line'), embed('reading', G1), para('끝 문단'));
const kids = [{ id: K1, title: '가상 하위 하나', parent_note_id: N1 }, { id: K2, title: '가상 하위 둘', parent_note_id: N1, created_at: '2026-10-06T01:00:00Z' }, { id: K3, title: '가상 다른 노트', raw_text: '다른 노트 속 글' }];

test('HTML·PDF: 하위 노트 줄과 넣은 기록이 읽기 화면에 보이는 만큼 나오고, 누를 단추는 없다', async ({ page }) => {
  const errors = await start(page, { doc: embedDoc(), notes: kids, memos: [['가상 댓글', '앞 문단']],
    embeds: async (r, refs) => { await r.fulfill({ json: { rows: refs.map(x => ({ type: x.type, ref: x.ref, ...(answer[x.ref] || { state: 'gone' }) })) } }); } });
  const v = await openFile(page, await send(page, 'html', true)), file = v.locator('[data-nb-export]');
  await expect(file.locator('.ed-subnote')).toHaveText(['가상 하위 하나', '가상 하위 둘']);
  await expect(file.locator('.ed-doc').first().locator(':scope > .ed-embed')).toHaveCount(4);
  const at4 = n => file.locator('.ed-doc').first().locator(':scope > .ed-embed').nth(n);
  await expect(at4(0)).toContainText('가상 회의'); await expect(at4(0)).toContainText('회의 전체 글');
  await expect(at4(0).locator('.ed-embed')).toContainText('가상 다른 노트'); await expect(at4(0)).not.toContainText('다른 노트 속 글'); // 넣은 글 속 넣은 기록은 한 줄
  await expect(at4(1)).toContainText('가상 조직 기록 1째 줄');
  const head = await at4(1).locator('.ed-embed-headtext').evaluate(el => ({ h: el.clientHeight, all: el.scrollHeight, line: parseFloat(getComputedStyle(el).lineHeight) }));
  expect(Math.round(head.h / head.line), '앞 몇 줄 = 화면처럼 세 줄').toBe(3); expect(head.all).toBeGreaterThan(head.h);
  await expect(at4(2)).toContainText('가상 다른 노트'); await expect(at4(3)).toContainText('지워진');
  await expect(file.locator('.sm-memo')).toHaveText('가상 댓글');
  await expect(file.locator('button')).toHaveCount(0);
  const order = await file.evaluate(el => { const t = el.innerText; return ['앞 문단', '가상 하위 하나', '회의 전체 글', '끝 문단', '가상 하위 둘'].map(x => t.indexOf(x)); });
  expect(order.every((n, i) => n >= 0 && (!i || n > order[i - 1])), order.join()).toBe(true);
  const tall = await file.evaluate(el => el.getBoundingClientRect().height);
  const box = /\/MediaBox \[0 0 [\d.]+ ([\d.]+)\]/.exec((await send(page, 'pdf', true)).toString('latin1'));
  expect(Math.abs(Number(box[1]) / 0.75 - tall), 'PDF도 같은 높이').toBeLessThan(4);
  expect(errors).toEqual([]);
});

test('HTML: 줄글 노트와 빈 노트도 하위 노트 줄이 글 아래에 나온다', async ({ page }) => {
  await start(page, { text: '줄글 첫 줄\n둘째 줄', notes: kids });
  const v = await openFile(page, await send(page, 'html')), file = v.locator('[data-nb-export]');
  await expect(file.locator('.ed-subnote')).toHaveText(['가상 하위 하나', '가상 하위 둘']);
  expect(await file.evaluate(el => el.innerText.indexOf('둘째 줄') < el.innerText.indexOf('가상 하위 하나'))).toBe(true);
});
test('HTML: 글 없이 하위 노트만 있는 노트', async ({ page }) => {
  await start(page, { own: { raw_text: '' }, notes: kids });
  const v = await openFile(page, await send(page, 'html'));
  await expect(v.locator('[data-nb-export] .ed-subnote')).toHaveText(['가상 하위 하나', '가상 하위 둘']);
});

test('넣은 기록을 못 읽으면 파일을 내보내지 않고 실패로 알리며, [다시 시도]로 다 담긴 파일이 나온다', async ({ page }) => {
  let down = true;
  await start(page, { doc: docOf(para('앞 문단'), embed('meeting', M1, 'full')), embeds: (r, refs) => down ? r.fulfill({ status: 500, json: {} }) : r.fulfill({ json: { rows: refs.map(x => ({ type: x.type, ref: x.ref, ...(answer[x.ref] || { state: 'gone' }) })) } }) });
  const files = []; page.on('download', d => files.push(d));
  await openNoteRowMenu(page, N1, { root: '#noteRows' });
  await page.locator('#noteDocMenu [data-note-share]').click();
  await page.locator('#noteShareSheet [data-ns-send="html"]').click();
  await expect(page.locator('#kptuNotice')).toContainText('파일을 만들지 못했어요');
  expect(files).toHaveLength(0);
  down = false;
  const [dl] = await Promise.all([page.waitForEvent('download'), page.locator('#kptuNotice button', { hasText: '다시 시도' }).click()]);
  const v = await openFile(page, readFileSync(await dl.path()));
  await expect(v.locator('[data-nb-export]')).toContainText('회의 전체 글');
});
