import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';

// STUDY-TAB 노트 폴더로 읽는 과목(설계 docs/design/study-tab.md 2-5절). 과목·폴더·노트 이름과 글은 모두 지어낸 것.
// - 과목에 노트 폴더를 한 번 이으면(공용 폴더 선택 창, 서버 저장 — 과목 폴더가 모여 있으면 저절로) 그 폴더의 노트가 권·과 숫자 차례로 접히는 목록에 나온다. 목록은 제목만 받는다.
// - 과를 누르면 공부 칸 안에서 노트 읽기 부품으로 열린다: 노트에 있던 형광펜·댓글이 그대로 보이고 여기서 남긴 것도 노트의 것이다(종류 note).
// - 이전 과·다음 과, 뒤로가기 = 목록의 보던 자리, [이어서 읽기], 폴드 펼침·PC는 왼쪽 목록·오른쪽 글, '공부에서 찾기'가 노트 제목과 글을 찾는다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co', SHOTS = process.env.STUDY_SHOTS || '';
const SIZES = [['폰 344', 344, 860], ['폰 412', 412, 915], ['폴드 690', 690, 860], ['PC 1280', 1280, 900]];
const HOME = 'f5740000-0000-4000-8000-000000000009', ROOT = 'f5740000-0000-4000-8000-000000000001', SUB = 'f5740000-0000-4000-8000-000000000002', OTHER = 'f5740000-0000-4000-8000-000000000003';
const N = n => `e5740000-0000-4000-8000-${String(n).padStart(12, '0')}`, H = n => `e5741000-0000-4000-8000-${String(n).padStart(12, '0')}`, M = n => `e5742000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const st = page => page.locator('#studyView .st'), at = (page, name) => st(page).locator(`[data-st-${name}]`), rowOf = (page, id) => st(page).locator(`[data-st-note-row="${id}"]`);
const over = page => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png` }); };
const today = Math.round(Date.UTC(2027, 0, 4) / 864e5);
// 가상 과목: 0권 2과 · 1권 목차와 12과 · 2권 3과 + 번호 없는 노트 둘. 만든 차례는 일부러 뒤섞는다(차례는 제목의 숫자로 잡는다).
function fakeNotes() {
  const out = []; let n = 0;
  const add = (title, text, folder = SUB) => out.push({ id: N(++n), workspace_id: 'w', kind: 'note', title, raw_text: text, doc: null, occurred_at: STUDY_NOW, created_at: `2026-12-${String(28 - (n % 20)).padStart(2, '0')}T00:00:00Z`, updated_at: '2026-12-30T00:00:00Z', archived_at: null, ai_export_allowed: true, attachments: [], metadata: { folder_id: folder }, tags: [], props: {} });
  for (const ch of [10, 2, 11, 1, 12, 3, 9, 4, 8, 5, 7, 6]) add(`가상과목 1권 ${ch}과 · 가상 ${ch}번째 이야기`, `1권 ${ch}과의 첫 문단이다. 나무좀은 줄기에 구멍을 낸다.\n\n둘째 문단에는 ${ch === 3 ? '깍지벌레 방제 시기' : '다른 이야기'}가 나온다.`);
  add('가상과목 1권 목차 · 나무를 해치는 벌레', '1과부터 12과까지의 차례다.');
  add('가상과목 0권 2과 · 공부하는 법', '0권 2과 글이다.'); add('가상과목 0권 1과 · 처음 읽는 글', '0권 1과 글이다.');
  for (const ch of [3, 1, 2]) add(`가상과목 2권 ${ch}과 · 가상 병 ${ch}`, `2권 ${ch}과 글이다.`, ROOT);
  add('가상 용어 모음', '용어를 모은 글이다.', ROOT); add('외우기 어려웠던 것', '헷갈린 것을 모은 글이다.', ROOT);
  add('다른 폴더의 노트', '이 노트는 보이면 안 된다.', OTHER);
  return out;
}
const TITLE = (notes, t) => notes.find(x => x.title.includes(t));
async function open(page, [width, height], { topic = 'plant', linked = true, hl = [], memos = [], rows = [], names = ['가상과목', '가상과목 1권', '다른 과목'], extra = [] } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const notes = fakeNotes(), reads = { lists: [], bodies: [] };
  const state = linked ? [{ topic, item: 'state', body: { lib: { folder: ROOT } } }] : [];
  const srv = studyServer(page, { rows: [...state, ...rows] }); await fakeMic(page); let marks;
  const folders = [[ROOT, names[0], extra.length ? HOME : null], [SUB, names[1], ROOT], [OTHER, names[2], extra.length ? HOME : null], ...extra].map(([id, name, parent_id], i) => ({ id, workspace_id: 'w', name, parent_id, sort_order: i, color: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' }));
  await openHome(page, { menuLayout: null, query: `?view=study&st=${topic}`, now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => {
    await srv.install();
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: folders }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const q = new URL(r.request().url()).searchParams, sel = q.get('select') || '', id = (q.get('id') || '').replace(/^eq\./, ''), inFolders = (q.get('metadata->>folder_id') || '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean);
      if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
      if (inFolders.length) { // 목록: 제목만
        reads.lists.push(sel); const word = /ilike\.\*(.*?)\*/.exec(q.get('or') || '')?.[1] || '';
        return r.fulfill({ json: notes.filter(x => inFolders.includes(x.metadata.folder_id) && (!word || x.title.includes(word) || x.raw_text.includes(word))).slice(Number(q.get('offset') || 0)).map(({ id, title, updated_at }) => ({ id, title, updated_at })) });
      }
      if (id) { if (/raw_text/.test(sel)) reads.bodies.push(id); return r.fulfill({ json: notes.filter(x => x.id === id) }); }
      return r.fulfill({ json: Number(q.get('offset') || 0) ? [] : structuredClone(notes) }); // 노트 화면의 목록
    });
    const s = { hl: structuredClone(hl), posts: [] }; let n = 50; marks = s;
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => {
      const m = r.request().method(), body = r.request().postDataJSON?.() ?? null;
      if (m === 'POST') { const row = { mark_kind: null, mark_color: null, mark_style: null, source_part: null, ...body, id: H(++n), created_at: STUDY_NOW, updated_at: STUDY_NOW }; s.posts.push(body); s.hl.unshift(row); return r.fulfill({ status: 201, json: [row] }); }
      return r.fulfill({ json: structuredClone(s.hl) });
    });
    srv.memos = await routeMemos(page, { memos });
  } });
  return { ...srv, notes, reads, marks: () => marks, errors };
}
const memo = (n, note, body, quote = null) => ({ id: M(n), workspace_id: 'w', target_type: 'note', target_id: note.id, target_title: note.title, body, quote, kind: null, created_at: '2027-01-02T01:00:00Z', updated_at: '2027-01-02T01:00:00Z' });

for (const [label, width, height] of SIZES) test(`${label}: 권·과 차례 목록 → 과 읽기(노트의 형광펜·댓글 그대로) → 다음 과 → 뒤로가기는 보던 자리`, async ({ page }) => {
  const all = fakeNotes(), c3 = TITLE(all, '1권 3과'), c4 = TITLE(all, '1권 4과'), quote = '깍지벌레 방제 시기';
  const hl = [{ id: H(1), workspace_id: 'w', source_type: 'note', source_id: c3.id, source_part: null, quote, quote_prefix: '', quote_suffix: '', memo: null, source_title: c3.title, source_media: '노트', source_date: null, source_url: null, mark_kind: 'highlight', mark_color: 'green', mark_style: null, created_at: '2027-01-02T00:00:00Z', updated_at: '2027-01-02T00:00:00Z' }];
  const memos = [memo(1, c3, '가상 댓글: 시기를 외우기 어려웠다', quote), memo(2, c3, 'AI 연결의 가상 답글: 알이 깨는 때를 떠올리면 쉽다'), memo(3, c4, '가상 댓글 하나')];
  const { reads, row, marks, memos: memoSrv, errors } = await open(page, [width, height], { hl, memos }), wide = width >= 600;
  // 퀴즈·카드는 그대로 위에, 그 아래 노트 묶음. 목록은 제목만 받았다.
  await expect(at(page, 'go')).toBeVisible(); await expect(at(page, 'cards')).toBeVisible(); await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20');
  expect(reads.lists.length).toBeGreaterThan(0); for (const sel of reads.lists) expect(sel).toBe('id,title,updated_at'); expect(reads.bodies).toEqual([]);
  // 권 묶음: 0권 · 1권 · 2권 · 그 밖. 1권은 목차 → 1과 … 12과(10과가 2과 앞에 오지 않는다).
  await expect(st(page).locator('details[data-st-vol] > summary')).toHaveText([/^0권 0\/2$/, /^1권 0\/13$/, /^2권 0\/3$/, /^그 밖 0\/2$/]);
  await st(page).locator('details[data-st-vol="1"] > summary').click();
  await expect(st(page).locator('details[data-st-vol="1"] .st-note-row .st-num')).toHaveText(['목차', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  await expect(st(page)).not.toContainText('다른 폴더의 노트'); await expect(rowOf(page, c3.id)).toContainText('댓글 2'); await expect(at(page, 'lib-resume')).toHaveText('이어서 읽기 · 0권 1과');
  expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `notes-list-${width}`);
  // 3과를 연다: 공부 칸 안에서, 노트의 형광펜·본문 속 댓글·글 아래 댓글이 그대로.
  await rowOf(page, c3.id).click(); const text = st(page).locator(`[data-st-note="${c3.id}"]`);
  await expect(text).toContainText('1권 3과의 첫 문단이다'); await expect(st(page).locator('.st-lib-note .st-title')).toHaveText(c3.title); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 3과 · 6/20');
  await expect(text.locator('mark.hl-pen')).toHaveText(quote); await expect(text.locator('.hl-memo-line')).toHaveCount(1); await expect(st(page).locator('.st-note-memos')).toContainText('AI 연결의 가상 답글');
  expect(reads.bodies).toEqual([c3.id]); await expect(st(page).locator('[data-st-tab]').first()).toBeHidden();
  // 두 칸(폴드 펼침·PC): 왼쪽 목록에 지금 과, 오른쪽 글.
  if (wide) { const side = st(page).locator('.st-lib-side'), a = await side.boundingBox(), b = await st(page).locator('.st-lib-note').boundingBox(); expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1); await expect(side.locator(`[data-st-note-row="${c3.id}"]`)).toHaveAttribute('aria-current', 'true'); }
  else await expect(st(page).locator('.st-lib-side')).toHaveCount(0);
  // 여기서 칠하면 노트의 형광펜이다(종류 note).
  await text.evaluate(z => { const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.data.indexOf('나무좀'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 3); getSelection().removeAllRanges(); getSelection().addRange(r); break; } } });
  await expect(page.locator('div[data-hl-bar]')).toBeVisible(); await page.locator('div[data-hl-bar]').getByRole('button', { name: '형광펜 노랑', exact: true }).click();
  await expect.poll(() => marks().posts.length).toBe(1); expect(marks().posts[0]).toMatchObject({ source_type: 'note', source_id: c3.id, quote: '나무좀' });
  // 글 아래 댓글 칸에 남기면 노트의 댓글이다.
  await st(page).locator('.st-note-memos [data-cm-text]').fill('가상 댓글: 공부하다 남김'); await st(page).locator('.st-note-memos [data-cm-save]').click();
  await expect.poll(() => memoSrv.posts.length).toBe(1); expect(memoSrv.posts[0]).toMatchObject({ target_type: 'note', target_id: c3.id });
  expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `notes-read-${width}`);
  // 다음 과 → 이전 과. 읽은 과는 서버에 남는다.
  await at(page, 'next').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toContainText('1권 4과의 첫 문단'); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 4과 · 7/20');
  if (wide) await expect(st(page).locator(`.st-lib-side [data-st-note-row="${c4.id}"]`)).toHaveAttribute('aria-current', 'true');
  await at(page, 'prev').click(); await expect(text).toContainText('1권 3과의 첫 문단'); await at(page, 'next').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toBeVisible();
  await expect.poll(() => row('plant', 'state')?.body.lib).toEqual({ folder: ROOT, last: c4.id, read: { [c3.id]: today, [c4.id]: today } });
  // 뒤로가기 한 번 = 목록의 보던 자리(4과 줄이 보이고 1권이 펼쳐져 있다), [이어서 읽기]는 4과.
  await page.goBack(); await expect(at(page, 'go')).toBeVisible(); await expect(rowOf(page, c4.id)).toBeInViewport(); await expect(rowOf(page, c4.id).locator('.st-num')).toHaveClass(/is-done/);
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 2/20'); await expect(at(page, 'lib-resume')).toHaveText('이어서 읽기 · 1권 4과');
  await at(page, 'lib-resume').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toBeVisible(); await at(page, 'quit').click(); await expect(at(page, 'go')).toBeVisible();
  expect(errors).toEqual([]);
});

test('폴더를 잇지 않은 과목은 [노트 폴더 선택] 한 줄: 정하면 서버에 폴더 번호가 남고 목록이 나온다 (텔레마케팅, 412)', async ({ page }) => {
  const { row, s, errors } = await open(page, [412, 915], { topic: 'tele', linked: false });
  await expect(st(page).locator('[data-st-tab="tele"]')).toHaveAttribute('aria-pressed', 'true'); await expect(st(page).locator('[data-st-tab]')).toHaveText(['한국사', 'NCS', '식물보호', '텔레마케팅', '영어 말하기']);
  await expect(at(page, 'lib-pick')).toHaveText('노트 폴더 선택'); await expect(st(page).locator('[data-st-note-row]')).toHaveCount(0); expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, 'notes-unlinked-412');
  await at(page, 'lib-pick').click(); const sheet = page.locator('[data-folder-sheet], .folder-sheet, #folderDestSheet').first(); await expect(page.getByText('텔레마케팅 노트 폴더')).toBeVisible(); await shot(page, 'notes-pick-412');
  await page.getByRole('button', { name: /가상과목$/ }).first().click(); await page.getByRole('button', { name: '이 폴더로 정하기' }).click();
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20'); await expect.poll(() => row('tele', 'state')?.body.lib.folder).toBe(ROOT); void sheet;
  for (const w of s.writes) expect(JSON.stringify(w.body)).not.toContain('가상과목'); // 폴더 이름·노트 글은 진도 줄에 두지 않는다
  await expect(at(page, 'lib-pick')).toHaveText('폴더 바꾸기'); await shot(page, 'notes-tele-412'); expect(errors).toEqual([]);
});

test("'공부에서 찾기'가 지금 과목 노트의 제목과 글을 찾는다 (한국사, 412)", async ({ page }) => {
  const { notes, errors } = await open(page, [412, 915], { topic: 'history' });
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20');
  const find = await screenFind(page); await expect(find).toHaveAttribute('placeholder', '공부에서 찾기');
  await find.fill('깍지벌레'); // 글에만 있는 말: 서버가 찾아 제목만 돌려준다
  await expect(at(page, 'lib-found')).toHaveText('찾은 노트 1'); await expect(rowOf(page, TITLE(notes, '1권 3과').id)).toContainText('1권 3과'); await expect(at(page, 'go')).toHaveCount(0);
  await find.fill('가상 병'); await expect(at(page, 'lib-found')).toHaveText('찾은 노트 3'); await shot(page, 'notes-find-412');
  await find.fill(''); await expect(at(page, 'go')).toBeVisible(); await expect(st(page).locator('details[data-st-vol]')).toHaveCount(4); expect(errors).toEqual([]);
});

test('과목 폴더가 한곳에 모여 있으면 고르지 않아도 저절로 잇는다: 과목 이름으로 시작하는 폴더가 하나뿐일 때만 (텔레마케팅, 412)', async ({ page }) => {
  // 가상 공부 폴더 아래 과목 폴더 셋. 텔레마케팅으로 시작하는 폴더는 하나다.
  const { row, errors } = await open(page, [412, 915], { topic: 'tele', linked: false, names: ['텔레마케팅 가상 노트', '1권', '한국사 가상 노트'], extra: [[HOME, '가상 공부', null], ['f5740000-0000-4000-8000-000000000004', '식물보호 가상 노트', HOME]] });
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20'); await expect(at(page, 'lib-pick')).toHaveText('폴더 바꾸기'); await expect.poll(() => row('tele', 'state')?.body.lib.folder).toBe(ROOT);
  expect(errors).toEqual([]);
});

test('[수정]은 노트 화면의 그 노트로 가고, 돌아오면 읽던 과가 다시 열린다 · 폴드를 접어도 읽던 글이 그대로다 (690)', async ({ page }) => {
  const { notes, reads, errors } = await open(page, [690, 860]), c3 = TITLE(notes, '1권 3과');
  await page.route(u => u.origin === SB && ['/rest/v1/app_note_comments', '/rest/v1/app_record_links'].includes(u.pathname), r => (r.request().method() === 'GET' ? r.fulfill({ json: [] }) : r.fallback()));
  await st(page).locator('details[data-st-vol="1"] > summary').click(); await rowOf(page, c3.id).click(); const text = st(page).locator(`[data-st-note="${c3.id}"]`); await expect(text).toContainText('1권 3과의 첫 문단');
  // 폴드를 접는다(두 칸 → 한 칸) → 편다: 같은 글 칸이 옮겨질 뿐 다시 받지 않는다.
  await page.setViewportSize({ width: 412, height: 860 }); await expect(st(page).locator('.st-lib-side')).toHaveCount(0); await expect(text).toContainText('1권 3과의 첫 문단');
  await page.setViewportSize({ width: 690, height: 860 }); await expect(st(page).locator('.st-lib-side')).toBeVisible(); await expect(text).toContainText('1권 3과의 첫 문단'); expect(reads.bodies).toEqual([c3.id]);
  // 수정: 노트 화면에서 그 노트가 열린다.
  await at(page, 'note-edit').click(); await expect(page.locator('#basketView [data-basket-read-text]')).toContainText('1권 3과의 첫 문단');
  // 돌아오면 읽던 과(새로 받은 글).
  await page.goBack(); await expect(text).toContainText('1권 3과의 첫 문단'); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 3과 · 6/20'); await expect.poll(() => reads.bodies.filter(x => x === c3.id).length).toBeGreaterThan(1); await expect(text).toContainText('1권 3과의 첫 문단'); await expect(st(page).locator('[data-st-tab]').first()).toBeHidden();
  await at(page, 'quit').click(); await expect(at(page, 'go')).toBeVisible(); expect(errors).toEqual([]);
});
