// 요청 5504번: 저장한 글에서 연 직접 쓴 글(origin 'note')은 노트 읽기와 같은 부품으로 그린다 — 사진·제목·굵게·표·목록·링크·첨부가 그대로 보이고
// 사진 자리에 '[사진]' 글자가 나오지 않는다. 글자로만 그리던 때 그은 밑줄·댓글도 같은 글에 남는다. 폰 412·PC 1280. 글·사진·서버는 모두 가상.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const ROW = 'a7900000-0000-4000-8000-000000000001', NOTE = 'c7900000-0000-4000-8000-000000000001';
const H = n => `b7900000-0000-4000-8000-${String(n).padStart(12, '0')}`, MEMO = 'd7900000-0000-4000-8000-000000000001';
const PHOTO = 'photoAAAA0001', PHOTO2 = 'photoAAAA0002', FILE = 'fileAAAA0001';
const at = '2026-12-30T01:00:00Z';
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', content });
const li = text => ({ type: 'list_item', content: [p(t(text))] });
const cell = (type, text) => ({ type, content: [p(t(text))] });
const photo = id => ({ type: 'image', attrs: { src: 'drive:' + id } });
const DOC = { v: 'ed1', doc: { type: 'doc', content: [
  { type: 'heading', attrs: { level: 1 }, content: [t('가상 큰 제목')] },
  p(t('사진 앞 문단이에요. '), t('굵은 글', { type: 'strong' }), t(' 그리고 '), t('가상 링크', { type: 'link', attrs: { href: 'https://example.com/x' } })),
  photo(PHOTO),
  p(t('사진 뒤 문단이에요.')),
  { type: 'bullet_list', content: [li('같은 말'), li('둘째 항목'), li('셋째 항목'), li('같은 말')] },
  { type: 'table', content: [{ type: 'table_row', content: [cell('table_header', '이름'), cell('table_header', '수')] }, { type: 'table_row', content: [cell('table_cell', '가상'), cell('table_cell', '3')] }] },
  photo(PHOTO2),
  p(t('마지막 문단이에요.')),
] } };
const RAW = '가상 큰 제목\n\n사진 앞 문단이에요. 굵은 글 그리고 가상 링크\n\n[사진]\n\n사진 뒤 문단이에요.\n\n- 같은 말\n- 둘째 항목\n- 셋째 항목\n- 같은 말\n\n이름 | 수\n가상 | 3\n\n[사진]\n\n마지막 문단이에요.';
// 글자로만 그리던 칸(문단을 이은 글자)에서 그은 밑줄: 목록 기호를 문 것, 사진 글자를 건너 문 것, 같은 말 가운데 뒤엣것.
const mark = (n, quote, prefix, suffix) => ({ id: H(n), source_type: 'reading', source_id: ROW, quote, quote_prefix: prefix, quote_suffix: suffix, memo: null, source_title: '가상 글', source_media: '직접 씀', source_date: at, source_url: null, created_at: `2026-12-30T02:0${n}:00Z`, mark_kind: 'highlight', mark_color: 'yellow' });
const MARKS = [
  mark(1, '둘째 항목\n- 셋째 항목', '사진 뒤 문단이에요.- 같은 말\n- ', '\n- 같은 말이름 | 수\n가상 | 3'),
  mark(2, '가상 링크\n\n[사진]\n\n사진 뒤', '앞 문단이에요. 굵은 글 그리고 ', ' 문단이에요.- 같은 말\n- 둘째'),
  mark(3, '같은 말', '- 둘째 항목\n- 셋째 항목\n- ', '이름 | 수\n가상 | 3[사진]마지막'),
];
// 넣은 기록: 글 사이와 접기 안. 옛 글자 칸에는 '[넣은 기록]' 글자가 있었다.
const embed = n => ({ type: 'record_embed', attrs: { kind: 'org_record', id: `e7900000-0000-4000-8000-00000000000${n}` } });
const EMBED_NOTE = { attachments: [], raw_text: '기록 앞 문단이에요.\n\n[넣은 기록]\n\n기록 뒤 문단이에요.\n\n[넣은 기록]\n\n마지막 문단이에요.',
  doc: { v: 'ed1', doc: { type: 'doc', content: [p(t('기록 앞 문단이에요.')), embed(1), p(t('기록 뒤 문단이에요.')), embed(2), p(t('마지막 문단이에요.'))] } } };
const EMBED_MARKS = [
  mark(1, '앞 문단이에요.\n\n[넣은 기록]\n\n기록 뒤', '기록 ', ' 문단이에요.[넣은 기록]마지막 문단이에요.'),
  mark(2, '마지막 문단', '[넣은 기록]기록 뒤 문단이에요.[넣은 기록]', '이에요.'),
];

async function server(page, { badPhoto = false, note = {}, marks = MARKS, hold = null, noteScreen = false } = {}) {
  const s = { opens: [], lists: [], photos: [], photoOk: !badPhoto, hold, embedReads: 0,
    note: { id: NOTE, title: '가상 사진 글', raw_text: RAW, doc: DOC, metadata: {}, updated_at: at, attachments: [
      { drive_file_id: PHOTO, file_name: 'a.png', mime_type: 'image/png', size_bytes: 100 }, { drive_file_id: PHOTO2, file_name: 'b.png', mime_type: 'image/png', size_bytes: 100 },
      { drive_file_id: FILE, file_name: '가상 자료.pdf', mime_type: 'application/pdf', size_bytes: 2048 }], ...note } };
  const pic = Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 1200; c.height = 900; const x = c.getContext('2d'); x.fillStyle = '#9fb8a8'; x.fillRect(0, 0, 1200, 900); return c.toDataURL('image/png').split(',')[1]; }), 'base64');
  const row = { id: ROW, url: null, title: null, site: null, saved_at: at, read_at: null, body_state: 'pending', body_at: null, business_area_id: null, updated_at: at, origin: 'note', note_id: NOTE, folder_id: null, news_article_id: null, outside_article_id: null };
  await page.route(SB + '/**', async route => {
    const req = route.request(), u = new URL(req.url()), method = req.method(), sel = u.searchParams.get('select') || '';
    const ok = data => route.fulfill({ contentType: 'application/json', body: JSON.stringify(data) });
    if (u.pathname === '/functions/v1/basket-files' && u.searchParams.get('action') === 'photo') {
      s.photos.push(u.searchParams.get('file_id'));
      if (s.hold) await s.hold;
      return s.photoOk ? route.fulfill({ contentType: 'image/png', body: pic }) : route.fulfill({ status: 500, json: {} });
    }
    const table = u.pathname.startsWith('/rest/v1/') ? u.pathname.slice(9) : '';
    if (table === 'app_reading_items') {
      if (method === 'PATCH') { Object.assign(row, req.postDataJSON()); return ok([row]); }
      if (method !== 'GET') return route.fulfill({ status: 204 });
      const cols = sel.match(/app_notes\(([^)]*)\)/)?.[1].split(',') || [];
      (u.searchParams.get('id') ? s.opens : s.lists).push(sel);
      return ok([{ ...row, note: Object.fromEntries(cols.map(c => [c, s.note[c]])), ...(/\bbody\b/.test(sel.replace(/\([^)]*\)/, '')) ? { body: null } : {}) }]);
    }
    if (table === 'rpc/app_embed_read') { s.embedReads++; return ok({ rows: [] }); }
    if (noteScreen && table === 'app_notes' && method === 'GET') return ok([{ kind: 'note', created_at: at, occurred_at: at, ...s.note }]);
    if (table === 'app_news_highlights') return ok(marks);
    if (table === 'app_memos' && method === 'GET') return ok([{ id: MEMO, target_type: 'reading', target_id: ROW, quote: '- 둘째 항목', body: '가상 댓글', created_at: at, updated_at: at }]);
    return route.fallback();
  });
  return s;
}
const prose = page => page.locator('#readingView [data-rd-prose]');
const painted = (page, n) => page.evaluate(id => [...document.querySelectorAll(`#readingView mark.hl-mark[data-hl-id="${id}"]`)].map(m => m.textContent).join('|'), H(n));
async function open(page, width, opts) {
  await page.setViewportSize({ width, height: 900 });
  await openHome(page);
  const s = await server(page, opts);
  await page.evaluate(() => window.KPTURouter.go('reading'));
  if (width < 600) await page.locator(`#readingView [data-rd-open="${ROW}"]`).click();
  if (opts?.ready !== null) await expect(prose(page)).toContainText('마지막 문단이에요.');
  return s;
}

for (const width of [412, 1280]) {
  test(`저장한 글의 직접 쓴 글 ${width}: 사진·제목·굵게·목록·표·링크·첨부가 노트처럼, 옛 밑줄·댓글은 같은 글에`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const s = await open(page, width), box = prose(page);
    // 사진 두 장이 그 자리에. 글자 '[사진]'은 없다.
    await expect(box.locator('.ed-photo img.ed-photo-img')).toHaveCount(2);
    await expect.poll(() => box.locator('.ed-photo img.ed-photo-img').first().evaluate(i => i.naturalWidth)).toBe(1200);
    await expect(box).not.toContainText('[사진]');
    await expect(box.locator('h2.ed-h1')).toHaveText('가상 큰 제목');
    await expect(box.locator('strong')).toHaveText('굵은 글');
    await expect(box.locator('ul.ed-ul > li')).toHaveCount(4);
    await expect(box.locator('table.ed-table tr')).toHaveCount(2);
    await expect(box.locator('a.ed-link')).toHaveAttribute('href', 'https://example.com/x');
    // 옛 밑줄 셋: 기호·'[사진]'을 뺀 같은 글, 같은 말은 뒤엣것.
    await expect.poll(() => painted(page, 1)).toBe('둘째 항목|셋째 항목');
    expect((await painted(page, 2)).replace(/\|/g, '')).toBe('가상 링크사진 뒤');
    await expect(box.locator('ul.ed-ul > li').nth(3).locator(`mark[data-hl-id="${H(3)}"]`)).toHaveText('같은 말');
    await expect(box.locator('ul.ed-ul > li').nth(0).locator('mark')).toHaveCount(0);
    await expect(box.locator('ul.ed-ul > li').nth(1).locator(`.hl-memo-line[data-memo-id="${MEMO}"]`)).toBeVisible();
    // [+]: 글·제목이 함께 커지고 칸을 넘지 않는다. 그린 사진은 다시 받지 않고, 밑줄도 그대로.
    const h = () => box.locator('.ed-h1').evaluate(n => n.getBoundingClientRect().height), before = await h(), reads = s.photos.length;
    await page.locator('#readingView [data-text-size-ctl] button').last().click();
    await expect.poll(h).toBeGreaterThan(before);
    expect(s.photos.length).toBe(reads);
    expect(await painted(page, 1)).toBe('둘째 항목|셋째 항목');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    // 첨부: 노트처럼 접힌 한 줄, 누르면 파일 줄.
    const files = page.locator('#readingView .rd-note-extras .note-files');
    await files.locator('summary').click();
    await expect(files.locator('.note-file-line')).toHaveCount(3);
    // 목록은 글자만, 서식 본문·첨부는 연 한 번만.
    expect(s.lists.every(x => x.includes('note:app_notes(title,raw_text,folder_id:metadata->folder_id,folder:metadata->folder)'))).toBe(true);
    expect(s.opens.filter(x => x.includes('attachments'))).toHaveLength(1);
    // 사진 누르기 = 크게 보기, 뒤로 = 읽던 그 글.
    await box.locator('.ed-photo[data-ed-zoom]').first().click();
    await expect(page.locator('[data-basket-photo-view]')).toBeVisible();
    await page.goBack();
    await expect(page.locator('[data-basket-photo-view]')).toHaveCount(0);
    await expect(box).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`저장한 글의 직접 쓴 글 ${width}: 사진 자리를 먼저 잡고, 못 받으면 글은 보이고 ↻`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await openHome(page);
    const s = await server(page);
    let release; s.hold = new Promise(r => { release = r; });
    await page.evaluate(() => window.KPTURouter.go('reading'));
    if (width < 600) await page.locator(`#readingView [data-rd-open="${ROW}"]`).click();
    const box = prose(page), last = box.getByText('마지막 문단이에요.');
    await expect(last).toBeVisible();
    await expect.poll(() => s.photos.length).toBe(2);
    const top = () => last.evaluate(n => n.offsetTop), first = await top();
    release(); s.hold = null;
    await expect(box.locator('.ed-photo[data-ed-zoom]')).toHaveCount(2);
    expect(Math.abs(await top() - first)).toBeLessThanOrEqual(2);
  });

  test(`저장한 글의 직접 쓴 글 ${width}: 사진을 못 받아도 글은 보이고, ↻로 다시 받는다`, async ({ page }) => {
    const s = await open(page, width, { badPhoto: true }), box = prose(page);
    await expect(box.locator('[data-img-retry]')).toHaveCount(2);
    await expect(box).toContainText('사진 뒤 문단이에요.');
    s.photoOk = true;
    await box.locator('[data-img-retry]').first().click();
    await expect(box.locator('.ed-photo[data-ed-zoom]')).toHaveCount(1);
  });

  test(`저장한 글의 직접 쓴 글 ${width}: 노트를 고치고 돌아오면 바로 새 글`, async ({ page }) => {
    const s = await open(page, width), box = prose(page);
    await page.evaluate(() => window.KPTURouter.go('calendar'));
    await expect(page.locator('#readingView')).toBeHidden();
    s.note = { ...s.note, raw_text: '고친 첫 줄\n\n[사진]', updated_at: '2026-12-31T01:00:00Z', doc: { v: 'ed1', doc: { type: 'doc', content: [p(t('고친 첫 줄', { type: 'strong' })), photo(PHOTO2)] } } };
    await page.goBack();
    await expect(page.locator('#readingView')).toBeVisible();
    await expect(box.locator('strong')).toHaveText('고친 첫 줄');
    await expect(box.locator('.ed-photo img.ed-photo-img')).toHaveCount(1);
    await expect(box).not.toContainText('마지막 문단이에요.');
  });

  test(`저장한 글의 직접 쓴 글 ${width}: 넣은 기록 자리에 한 줄, 누르면 그 노트 · 뒤로 = 읽던 글, 옛 밑줄은 그대로`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const s = await open(page, width, { note: EMBED_NOTE, marks: EMBED_MARKS, noteScreen: true }), box = prose(page), line = box.getByRole('button', { name: '넣은 기록 · 노트에서 보기' });
    await expect(line).toHaveCount(2);
    await expect(line.first()).toBeVisible();
    // 차례: 앞 문단 → 한 줄 → 뒤 문단. 눈에 보이는 글자가 있고 칸을 넘지 않는다.
    const seen = await box.evaluate(n => { const q = t => [...n.querySelectorAll('p')].find(x => x.textContent.includes(t)).getBoundingClientRect(), b = n.querySelector('.ed-embed button'), r = b.getBoundingClientRect(); return { order: q('기록 앞').bottom <= r.top + 1 && r.bottom <= q('기록 뒤').top + 1, text: getComputedStyle(b, '::before').content, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
    expect(seen.order).toBe(true);
    expect(seen.text).toContain('넣은 기록');
    expect(seen.over).toBeLessThanOrEqual(0);
    // 한 줄은 글 칸 글자에 들지 않는다 → 넣은 기록을 건너 문 옛 밑줄과 그 뒤 밑줄이 같은 글에.
    expect(await box.evaluate(n => n.textContent)).toBe('기록 앞 문단이에요.기록 뒤 문단이에요.마지막 문단이에요.');
    await expect.poll(() => painted(page, 1)).toBe('앞 문단이에요.|기록 뒤');
    expect(await painted(page, 2)).toBe('마지막 문단');
    // 다른 기록의 내용은 묻지 않는다.
    expect(s.embedReads).toBe(0);
    await line.first().click();
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('기록 뒤 문단이에요.');
    await page.goBack();
    await expect(page.locator('#readingView')).toBeVisible();
    await expect(line).toHaveCount(2);
    expect(errors).toEqual([]);
  });

  test(`저장한 글의 직접 쓴 글 ${width}: 기록만 넣은 노트도 비어 보이지 않는다`, async ({ page }) => {
    await open(page, width, { note: { raw_text: '[넣은 기록]', doc: { v: 'ed1', doc: { type: 'doc', content: [embed(1)] } }, attachments: [] }, marks: [], ready: null });
    await expect(prose(page).getByRole('button', { name: '넣은 기록 · 노트에서 보기' })).toBeVisible();
  });
}

for (const width of [690, 1280]) {
  test(`저장한 글의 직접 쓴 글 ${width}: [↔]·[−]가 본문 아래 첨부 칸에도 본문과 같은 폭으로`, async ({ page }) => {
    await open(page, width);
    const extras = page.locator('#readingView .rd-note-extras'), w = l => l.evaluate(n => Math.round(n.getBoundingClientRect().width));
    const same = async () => expect(Math.abs(await w(extras) - await w(prose(page)))).toBeLessThanOrEqual(1);
    const step = page.locator('#readingView [data-read-width-step]');
    const before = await w(extras);
    await same();
    for (const now of ['wide', 'full', 'narrow']) { await step.click(); await expect(step).toHaveAttribute('data-read-width-now', now); await same(); }
    expect(await w(extras)).toBeLessThan(before);
    const narrow = await w(extras);
    await page.locator('#readingView [data-text-size-step="-1"]').click();
    await same();
    if (width === 1280) expect(await w(extras)).toBeLessThan(narrow);
  });
}

test('저장한 글의 직접 쓴 글: 가로÷세로가 저장된 세로 사진은 뜨기 전부터 그 비율로 자리를 잡는다', async ({ page }) => {
  const tall = { type: 'image', attrs: { src: 'drive:' + PHOTO, width: 200, wrap: 'left', whole: 500 } };
  await open(page, 412, { note: { raw_text: '[사진]\n\n마지막 문단이에요.', doc: { v: 'ed1', doc: { type: 'doc', content: [tall, p(t('마지막 문단이에요.'))] } } }, marks: [], hold: new Promise(() => {}) });
  const room = prose(page).locator('.ed-photo-room');
  await expect(room).toHaveCount(1);
  expect(await room.evaluate(n => { const r = n.getBoundingClientRect(); return Math.round(r.width / r.height * 100); })).toBe(50);
});
