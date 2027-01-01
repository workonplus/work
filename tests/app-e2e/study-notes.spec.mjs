import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { studyServer, fakeMic, STUDY_NOW, STUDY_FEATURES } from './helpers/study-server.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { laidOutBox } from './helpers/laid-out.mjs';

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
async function open(page, [width, height], { topic = 'plant', linked = true, hl = [], memos = [], rows = [], locked = null, lockFail = false, edit = n => n, names = ['가상과목', '가상과목 1권', '다른 과목'], extra = [] } = {}) {
  await page.setViewportSize({ width, height }); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const notes = edit(fakeNotes()), reads = { lists: [], bodies: [] };
  const state = linked ? [{ topic, item: 'state', body: { lib: { folder: ROOT } } }] : [];
  const srv = studyServer(page, { rows: [...state, ...rows] }); await fakeMic(page); let marks;
  const folders = [[ROOT, names[0], extra.length ? HOME : null], [SUB, names[1], ROOT], [OTHER, names[2], extra.length ? HOME : null], ...extra].map(([id, name, parent_id], i) => ({ id, workspace_id: 'w', name, parent_id, sort_order: i, color: null, created_at: '2026-10-01T00:00:00Z', updated_at: '2026-10-01T00:00:00Z' }));
  await openHome(page, { menuLayout: null, query: `?view=study&st=${topic}`, now: STUDY_NOW, features: STUDY_FEATURES, beforeLoad: async () => {
    await srv.install();
    // 잠금 설정(PIN 있음, 다시 잠그기 '바로')과 잠근 노트 폴더. locked가 없으면 잠금 없음.
    if (locked) {
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_lock_read', r => r.fulfill({ json: { has_pin: true, features: [], relock: 'now', left: 5, blocked_until: null } }));
      await page.route(u => u.origin === SB && u.pathname === '/rest/v1/rpc/app_lock_note_folders', r => (lockFail ? r.fulfill({ status: 500, json: { message: 'fake failure' } }) : r.fulfill({ json: locked })));
    }
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: folders }));
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
      const q = new URL(r.request().url()).searchParams, sel = q.get('select') || '', id = (q.get('id') || '').replace(/^eq\./, ''), inFolders = (q.get('metadata->>folder_id') || '').replace(/^in\.\(|\)$/g, '').split(',').filter(Boolean);
      if (r.request().method() !== 'GET') return r.fulfill({ status: 500, json: {} });
      if (inFolders.length) { // 목록: 제목만
        reads.lists.push(sel); const word = /ilike\.\*(.*?)\*/.exec(q.get('or') || '')?.[1] || '';
        return r.fulfill({ json: notes.filter(x => inFolders.includes(x.metadata.folder_id) && (!word || x.title.includes(word) || x.raw_text.includes(word))).slice(Number(q.get('offset') || 0)).map(({ id, title, updated_at, metadata, parent_note_id = null }) => ({ id, title, updated_at, parent_note_id, folder_id: metadata.folder_id })) });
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
  expect(reads.lists.length).toBeGreaterThan(0); for (const sel of reads.lists) expect(sel).toBe('id,title,updated_at,parent_note_id,folder_id:metadata->>folder_id'); // 글·서식은 받지 않는다 expect(reads.bodies).toEqual([]);
  // 권 묶음: 0권 · 1권 · 2권 · 그 밖. 1권은 목차 → 1과 … 12과(10과가 2과 앞에 오지 않는다).
  await expect(st(page).locator('details[data-st-vol] > summary')).toHaveText([/^0권 0\/2$/, /^1권 0\/13$/, /^2권 0\/3$/, /^그 밖 0\/2$/]);
  await st(page).locator('details[data-st-vol="1"] > summary').click();
  await expect(st(page).locator('details[data-st-vol="1"] .st-note-row .st-num')).toHaveText(['목차', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12']);
  await expect(st(page)).not.toContainText('다른 폴더의 노트'); await expect(rowOf(page, c3.id)).toContainText('댓글 2'); await expect(at(page, 'lib-resume')).toHaveText('이어서 읽기 · 0권 1과'); await expect(st(page).locator('.st-lib-head [data-st-lib-resume]')).toHaveCount(1); // 묶음 제목 줄 오른쪽
  expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `notes-list-${width}`);
  // 3과를 연다: 공부 칸 안에서, 노트의 형광펜·본문 속 댓글·글 아래 댓글이 그대로.
  await rowOf(page, c3.id).click(); const text = st(page).locator(`[data-st-note="${c3.id}"]`);
  await expect(text).toContainText('1권 3과의 첫 문단이다'); await expect(st(page).locator('.st-lib-note .st-title')).toHaveText('가상 3번째 이야기'); // 큰 제목에 '과목 N권 M과 ·'를 되풀이하지 않는다 await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 3과 · 6/20');
  await expect(text.locator('mark.hl-pen')).toHaveText(quote); await expect(text.locator('.hl-memo-line')).toHaveCount(1); await expect(st(page).locator('.st-note-memos')).toContainText('AI 연결의 가상 답글');
  expect(reads.bodies).toEqual([c3.id]); await expect(st(page).locator('[data-st-tab]').first()).toBeHidden();
  // 두 칸(폴드 펼침·PC): 왼쪽 목록에 지금 과, 오른쪽 글.
  if (wide) expect(await st(page).locator(`.st-lib-side [data-st-note-row="${c3.id}"] .st-grow`).evaluate(e => [getComputedStyle(e).webkitLineClamp, e.textContent, e.title])).toEqual(['2', '가상 3번째 이야기', '가상 3번째 이야기']); // 긴 제목은 두 줄까지, 이름은 전체
  if (wide) { const side = st(page).locator('.st-lib-side'), a = await side.boundingBox(), b = await st(page).locator('.st-lib-note').boundingBox(); expect(a.x + a.width).toBeLessThanOrEqual(b.x + 1); await expect(side.locator(`[data-st-note-row="${c3.id}"]`)).toHaveAttribute('aria-current', 'true'); }
  else await expect(st(page).locator('.st-lib-side')).toHaveCount(0);
  // 여기서 칠하면 노트의 형광펜이다(종류 note).
  await text.evaluate(z => { const w = document.createTreeWalker(z, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { const i = n.data.indexOf('나무좀'); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 3); getSelection().removeAllRanges(); getSelection().addRange(r); break; } } });
  await expect(page.locator('div[data-hl-bar]')).toBeVisible(); await page.locator('div[data-hl-bar]').getByRole('button', { name: '형광펜 노랑', exact: true }).click();
  await expect.poll(() => marks().posts.length).toBe(1); expect(marks().posts[0]).toMatchObject({ source_type: 'note', source_id: c3.id, quote: '나무좀' });
  // 글 아래 댓글 칸에 남기면 노트의 댓글이다.
  await st(page).locator('.st-note-memos [data-cm-text]').fill('가상 댓글: 공부하다 남김'); await st(page).locator('.st-note-memos [data-cm-save]').click();
  await expect.poll(() => memoSrv.posts.length).toBe(1); expect(memoSrv.posts[0]).toMatchObject({ target_type: 'note', target_id: c3.id });
  if (wide) await expect(st(page).locator(`.st-lib-side [data-st-note-row="${c3.id}"]`)).toContainText('댓글 3'); // 왼쪽 목록의 댓글 수가 바로 바뀐다
  expect(await over(page)).toBeLessThanOrEqual(1); await shot(page, `notes-read-${width}`);
  // 다음 과 → 이전 과. 읽은 과는 서버에 남는다.
  await at(page, 'next').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toContainText('1권 4과의 첫 문단'); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 4과 · 7/20');
  if (wide) await expect(st(page).locator(`.st-lib-side [data-st-note-row="${c4.id}"]`)).toHaveAttribute('aria-current', 'true');
  await at(page, 'prev').click(); await expect(text).toContainText('1권 3과의 첫 문단'); await at(page, 'next').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toBeVisible();
  await expect.poll(() => row('plant', 'state')?.body.lib).toEqual({ folder: ROOT, last: c4.id, read: { [c3.id]: today, [c4.id]: today }, split: 0 });
  // 뒤로가기 한 번 = 목록의 보던 자리(4과 줄이 보이고 1권이 펼쳐져 있다), [이어서 읽기]는 4과.
  await page.goBack(); await expect(at(page, 'go')).toBeVisible(); await expect(rowOf(page, c4.id)).toBeInViewport(); await expect(rowOf(page, c4.id).locator('.st-num')).toHaveClass(/is-done/);
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 2/20'); await expect(at(page, 'lib-resume')).toHaveText('이어서 읽기 · 1권 4과');
  await at(page, 'lib-resume').click(); await expect(st(page).locator(`[data-st-note="${c4.id}"]`)).toBeVisible(); await at(page, 'quit').click(); await expect(at(page, 'go')).toBeVisible();
  expect(errors).toEqual([]);
});

test('폴더를 잇지 않은 과목은 [노트 폴더 선택] 한 줄: 정하면 서버에 폴더 번호가 남고 목록이 나온다 (텔레마케팅, 412)', async ({ page }) => {
  const { row, s, errors } = await open(page, [412, 915], { topic: 'tele', linked: false });
  await expect(st(page).locator('[data-st-tab="tele"]')).toHaveAttribute('aria-pressed', 'true'); await expect(st(page).locator('[data-st-tab]')).toHaveText(['한국사', 'NCS', '식물', '텔레마케팅', '영어 말하기', '오답']);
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

// ---------- 잠근 노트 폴더(노트 화면과 같은 공용 잠금 판정) ----------
const LOCK_SUB = { folders: [SUB], covered: [SUB], top_names: [] }, LOCK_ALL = { folders: [ROOT], covered: [ROOT, SUB], top_names: [] };
// PIN이 맞았을 때 공용 PIN 창이 부르는 것(feature-lock.js openHere)와, 다른 앱에 갔다 온 것(다시 잠그기 '바로').
const unlock = page => page.evaluate(() => window.KPTUFeatureLock.openHere());
const away = page => page.evaluate(() => { for (const v of ['hidden', 'visible']) { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => v }); Object.defineProperty(document, 'hidden', { configurable: true, get: () => v === 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); } });

for (const [label, width, height] of [SIZES[1], SIZES[2]]) test(`${label}: 잠근 폴더의 노트는 제목·댓글 수·찾기·읽기 어디에도 나오지 않고, 다시 잠기면 열린 글이 바로 가려진다`, async ({ page }) => {
  const all = fakeNotes(), c3 = TITLE(all, '1권 3과'), v2 = TITLE(all, '2권 1과');
  const { reads, errors } = await open(page, [width, height], { locked: LOCK_SUB, memos: [memo(1, c3, '잠긴 노트의 가상 댓글')] });
  // 잠근 하위 폴더의 노트 15개(0권 2 · 1권 13)는 통째로 없다: 제목·댓글 수·개수 어디에도. 공용 '잠김' 한 줄만.
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/5'); await expect(st(page).locator('details[data-st-vol] > summary')).toHaveText([/^2권 0\/3$/, /^그 밖 0\/2$/]);
  await expect(st(page)).not.toContainText('이야기'); await expect(st(page)).not.toContainText('댓글 1'); await expect(rowOf(page, c3.id)).toHaveCount(0);
  await expect(at(page, 'lib-locked')).toContainText('노트 15줄 · 잠김'); await expect(at(page, 'lib-locked').getByRole('button', { name: '풀기' })).toBeVisible(); if (SHOTS) await page.screenshot({ path: `${SHOTS}/notes-locked-${width}.png` });
  // 찾기: 잠긴 노트의 글에만 있는 말은 찾지 못한다(서버가 찾아 줘도 화면이 내지 않는다).
  const find = await screenFind(page); await find.fill('깍지벌레'); await expect(at(page, 'lib-found')).toHaveText('찾은 노트가 없어요'); await expect(st(page)).not.toContainText('3번째');
  await find.fill(''); await expect(at(page, 'go')).toBeVisible(); expect(reads.bodies).toEqual([]);
  // [풀기] = 그 자리 PIN 창(공용). PIN이 맞으면 목록이 다시 그려져 1권이 보인다.
  await at(page, 'lib-locked').getByRole('button', { name: '풀기' }).click(); await expect(page.getByText('노트 잠김').first()).toBeVisible(); await page.keyboard.press('Escape');
  await unlock(page); await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20'); await expect(at(page, 'lib-locked')).toHaveCount(0);
  await st(page).locator('details[data-st-vol="1"] > summary').click(); await expect(rowOf(page, c3.id)).toContainText('댓글 1'); await rowOf(page, c3.id).click();
  const text = st(page).locator(`[data-st-note="${c3.id}"]`); await expect(text).toContainText('1권 3과의 첫 문단'); await expect(st(page).locator('.st-note-memos')).toContainText('잠긴 노트의 가상 댓글');
  // 다른 앱에 갔다 온다(다시 잠그기 '바로'): 열려 있던 글·댓글이 바로 사라지고 목록에도 없다.
  await away(page); await expect(text).toHaveCount(0); await expect(st(page)).not.toContainText('1권 3과의 첫 문단'); await expect(st(page)).not.toContainText('잠긴 노트의 가상 댓글');
  await expect(at(page, 'lib-locked')).toContainText('노트 15줄 · 잠김'); await expect(rowOf(page, c3.id)).toHaveCount(0);
  // 잠기지 않은 노트는 그대로 읽는다. 읽는 중에 잠겨도 이 글은 남는다.
  await unlock(page); await st(page).locator('details[data-st-vol="2"] > summary').click(); await rowOf(page, v2.id).click(); await expect(st(page).locator(`[data-st-note="${v2.id}"]`)).toContainText('2권 1과 글이다'); await away(page);
  await expect(st(page).locator(`[data-st-note="${v2.id}"]`)).toContainText('2권 1과 글이다'); if (width >= 600) await expect(st(page).locator('.st-lib-side')).not.toContainText('이야기');
  expect(errors).toEqual([]);
});

test('과목 폴더를 통째로 잠갔으면 노트가 하나도 보이지 않고 잠김 한 줄만 · 잠금 설정을 못 읽어도 가린다 (412)', async ({ page }) => {
  const { errors } = await open(page, [412, 915], { locked: LOCK_ALL });
  await expect(at(page, 'lib-locked')).toContainText('노트 20줄 · 잠김'); await expect(st(page).locator('[data-st-note-row]')).toHaveCount(0); await expect(at(page, 'lib-resume')).toHaveCount(0); await expect(st(page)).not.toContainText('가상 용어 모음');
  await expect(at(page, 'go')).toBeVisible(); // 퀴즈·카드는 그대로
  await unlock(page); await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/20'); expect(errors).toEqual([]);
});
test('잠근 폴더 목록을 못 읽었으면(서버 오류, PIN 있음) 모르는 채 열지 않는다: 노트는 모두 가려진다 (412)', async ({ page }) => {
  await open(page, [412, 915], { locked: LOCK_SUB, lockFail: true });
  await expect(at(page, 'lib-locked')).toContainText('노트 20줄 · 잠김'); await expect(st(page).locator('[data-st-note-row]')).toHaveCount(0);
});

test('하위 노트는 상위 노트의 글 속 줄로 보이고, 누르면 공부 안에서 열린다 · 첨부 줄은 접는 표시 하나 (690)', async ({ page }) => {
  const KID = N(90), KID2 = N(91);
  const edit = notes => { const parent = TITLE(notes, '가상 용어 모음'), c1 = TITLE(notes, '1권 1과');
    const kid = (id, title, text, up) => ({ ...structuredClone(parent), id, title, raw_text: text, parent_note_id: up.id, metadata: { folder_id: up.metadata.folder_id } });
    c1.attachments = [{ drive_file_id: 'fake-file-1', name: '가상 자료.pdf', mime_type: 'application/pdf', size_bytes: 2048 }, { drive_file_id: 'fake-file-2', name: '가상 표.xlsx', mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', size_bytes: 4096 }];
    return [...notes, kid(KID, '헷갈리는 용어 풀이', '하위 노트의 글이다.', parent), kid(KID2, '가상과목 1권 13과 · 번호가 있는 하위 노트', '번호 있는 하위 노트 글.', c1)]; };
  const { notes, errors } = await open(page, [690, 860], { edit }), parent = TITLE(notes, '가상 용어 모음'), c1 = TITLE(notes, '1권 1과');
  // 번호 없는 하위 노트는 '그 밖'에 따로 없다(상위 노트가 이 과목 안에 있다). 번호가 있는 하위 노트는 제 권에 있다.
  await expect(st(page).locator('.st-lib-head')).toContainText('노트 0/21'); await expect(st(page).locator('details[data-st-vol="etc"] > summary')).toHaveText(/^그 밖 0\/2$/); await expect(rowOf(page, KID)).toHaveCount(0);
  await st(page).locator('details[data-st-vol="etc"] > summary').click(); await rowOf(page, parent.id).click();
  const line = st(page).locator(`.st-lib-note a.ed-subnote[data-subnote="${KID}"]`); await expect(line).toContainText('헷갈리는 용어 풀이'); if (SHOTS) await page.screenshot({ path: `${SHOTS}/notes-subnote-690.png` });
  await line.click(); await expect(st(page).locator(`[data-st-note="${KID}"]`)).toContainText('하위 노트의 글이다'); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('하위 노트'); await expect(page).toHaveURL(/view=study/);
  await at(page, 'prev').click(); await expect(st(page).locator(`[data-st-note="${parent.id}"]`)).toBeVisible(); // 이전 = 상위 노트
  // 첨부: '첨부 2개' 한 줄, 접는 표시는 공용 꺾쇠 하나(브라우저 기본 세모 없음), 펼치면 노트 화면과 같은 줄.
  await st(page).locator('.st-lib-side details[data-st-vol="1"] > summary').click(); await st(page).locator(`.st-lib-side [data-st-note-row="${c1.id}"]`).click(); const files = st(page).locator('.st-lib-note .note-files'); await expect(files.locator('summary')).toContainText('첨부 2개');
  expect(await files.locator('summary').evaluate(x => [getComputedStyle(x).listStyleType, x.querySelectorAll('.kptu-chev').length])).toEqual(['none', 1]);
  await files.locator('summary').click(); const link = files.locator('a.file-line-link').first(); await expect(link).toBeVisible();
  expect(await link.evaluate(a => getComputedStyle(a).textDecorationLine)).toBe('none'); if (SHOTS) await page.screenshot({ path: `${SHOTS}/notes-files-690.png` });
  expect(await over(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
});

test('두 칸의 목록 칸은 좁고(글 칸이 넓다) 경계를 끌어 폭을 바꾸면 서버에 남는다 (690)', async ({ page }) => {
  const { notes, row, errors } = await open(page, [690, 860]), c3 = TITLE(notes, '1권 3과');
  await st(page).locator('details[data-st-vol="1"] > summary').click(); await rowOf(page, c3.id).click(); await expect(st(page).locator(`[data-st-note="${c3.id}"]`)).toBeVisible();
  const side = st(page).locator('.st-lib-side'), pane = st(page).locator('.st-lib-note'), a = await laidOutBox(side), b = await laidOutBox(pane);
  expect(a.width).toBeLessThan(190); expect(b.width).toBeGreaterThan(450); // 690에서 글 칸이 화면의 3분의 2를 넘는다
  const handle = st(page).locator('.st-lib > .split-resize-handle'); await expect(handle).toHaveAttribute('role', 'separator'); const h = await laidOutBox(handle), x = h.x + h.width / 2, y = h.y + 40;
  await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 30, y, { steps: 4 }); await page.mouse.move(x + 70, y, { steps: 4 }); await page.mouse.up();
  await expect.poll(async () => (await laidOutBox(side)).width).toBeGreaterThan(a.width); await expect.poll(() => row('plant', 'state')?.body.lib.split).toBeGreaterThan(0);
  // 목록 칸 접기(공용 부품의 단추): 글 칸이 화면 폭을 다 쓴다(표 공부). 다시 누르면 두 칸.
  const fold = st(page).locator('.st-lib-note .st-lib-acts button[aria-expanded]'); await expect(fold).toHaveAttribute('aria-expanded', 'true'); const w = (await laidOutBox(pane)).width;
  await fold.click(); await expect(fold).toHaveAttribute('aria-expanded', 'false'); await expect.poll(async () => (await laidOutBox(pane)).width).toBeGreaterThan(w + 100);
  expect(parseFloat(await st(page).locator('.st-lib > .st-set-q').evaluate(e => getComputedStyle(e).paddingLeft))).toBeGreaterThanOrEqual(8); // 남는 막대가 글에 붙지 않는다 if (SHOTS) await page.screenshot({ path: `${SHOTS}/notes-wide-690.png` });
  await fold.click(); await expect(fold).toHaveAttribute('aria-expanded', 'true'); await expect(side).toBeVisible();
  await at(page, 'next').click(); await expect(st(page).locator('.st-lib-note .st-run-head')).toContainText('1권 4과'); await expect(fold).toHaveCount(1); await expect(fold).toBeVisible(); // 과를 넘겨도 단추는 하나
  expect(await over(page)).toBeLessThanOrEqual(1); expect(errors).toEqual([]);
});

test('잠긴 노트를 풀어 읽다 다른 화면에 갔다 오면: 떠날 때 글 칸이 걷히고, 돌아와도 새 목록이 오기 전에 글·댓글이 보이지 않는다 (690)', async ({ page }) => {
  const all = fakeNotes(), c3 = TITLE(all, '1권 3과');
  const { errors } = await open(page, [690, 860], { locked: LOCK_SUB, memos: [memo(1, c3, '잠긴 노트의 가상 댓글')] });
  await unlock(page); await st(page).locator('details[data-st-vol="1"] > summary').click(); await rowOf(page, c3.id).click();
  await expect(st(page).locator(`[data-st-note="${c3.id}"]`)).toContainText('1권 3과의 첫 문단'); await expect(st(page).locator('.st-note-memos')).toContainText('잠긴 노트의 가상 댓글');
  // 홈으로 간다: 숨은 공부 화면에 그 글·제목·댓글이 남지 않는다. 그사이 다시 잠긴다.
  await page.evaluate(() => window.KPTURouter.go('home')); await expect(page.locator('#studyView')).toBeHidden();
  const leak = () => page.evaluate(() => /1권 3과의 첫 문단|잠긴 노트의 가상 댓글|3번째 이야기/.test(document.querySelector('#studyView').textContent));
  expect(await leak()).toBe(false); await away(page);
  // 돌아온다(목록은 늦게 온다): 돌아오는 내내 한 번도 보이지 않는다.
  await page.evaluate(() => { window.__leaked = false; const v = document.querySelector('#studyView'), look = () => { if (/1권 3과의 첫 문단|잠긴 노트의 가상 댓글|3번째 이야기/.test(v.textContent)) window.__leaked = true; }; new MutationObserver(look).observe(v, { childList: true, subtree: true, characterData: true }); look(); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes' && !!u.searchParams.get('metadata->>folder_id'), async r => { await new Promise(done => setTimeout(done, 1200)); await r.fallback(); });
  await page.goBack(); await expect(at(page, 'lib-locked')).toContainText('노트 15줄 · 잠김'); await expect(rowOf(page, c3.id)).toHaveCount(0);
  expect(await page.evaluate(() => window.__leaked)).toBe(false); expect(await leak()).toBe(false); expect(errors).toEqual([]);
});

for (const [label, width, height] of [SIZES[1], SIZES[2]]) test(`${label}: 사진만 있는 노트의 사진은 글 칸 폭에 맞고 단추 테두리가 없다(노트 화면과 같은 규칙)`, async ({ page }) => {
  const edit = notes => { const x = TITLE(notes, '2권 1과'); x.raw_text = ''; x.attachments = [{ drive_file_id: 'fake-photo-1', file_name: '가상 사진.png', mime_type: 'image/png', size_bytes: 100 }]; return notes; };
  await page.route(u => u.origin === SB && u.pathname === '/functions/v1/basket-files', r => (new URL(r.request().url()).searchParams.get('action') === 'photo' ? r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="#9fb8a8"/></svg>' }) : r.fallback()));
  const { notes, errors } = await open(page, [width, height], { edit }), x = TITLE(notes, '2권 1과');
  await st(page).locator('details[data-st-vol="2"] > summary').click(); await rowOf(page, x.id).click(); const photo = st(page).locator('.st-lib-note .note-photo-open'); await expect(photo).toBeVisible();
  const pane = await laidOutBox(st(page).locator('.st-lib-note')), box = await laidOutBox(photo);
  expect(box.width).toBeLessThanOrEqual(pane.width + 1); expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(await photo.evaluate(e => [getComputedStyle(e).borderTopWidth, getComputedStyle(e).paddingLeft])).toEqual(['0px', '0px']);
  expect(await over(page)).toBeLessThanOrEqual(1); if (SHOTS) await page.screenshot({ path: `${SHOTS}/notes-photo-${width}.png` }); expect(errors).toEqual([]);
});
