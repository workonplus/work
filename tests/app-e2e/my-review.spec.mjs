// MY-주간월간정리 1단계(요청 #4182, 설계 docs/design/my-week-month.md, 시안 docs/design/mockups/my-week-month.html):
// ① 돌아보기 노트를 열면 본문 위 '‹ 10월 1주 · 9/27–10/3 ›'·숫자·많이 나온 것·날마다 사진, 본문 아래 '더 쓸 거리 n'·'만듦'·[다시 만들기] — 노트 표시에서 바로(한 번에) 그린다.
// ② 제안 × = 이번 주 그만 보기(노트 표시에만 더함, 본문·판 그대로) ③ ‹ = 지난주 노트를 만들어(사람 글 자리 포함) 연다 — 보낸 노트는 돌아보기 표시·폴더·일요일 시작 주.
// ④ 홈 [하루] '지난주 돌아보기' 한 줄은 일·월요일만, 누르면 그 노트, × = 칸 끄기. 보통 노트에는 칸이 없다. 가짜 서버·가짜 자료만. 폰 412·PC 1280.
// 2단계: [달] = 보고서 화면(review-report.spec.mjs)·'지금까지'(안 끝난 주)·끝난 뒤 처음 열면 굳힘·하루 기록 화면 [돌아보기]·줄기(흐름) 줄. 사람이 쓴 글은 다시 만들어도 그대로.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind, openForget} from './helpers/basket-kind.mjs';
import {pickBasketView} from './helpers/forget-view.mjs';
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N_REV = 'c3000000-0000-4000-8000-000000000031', N_PLAIN = 'c3000000-0000-4000-8000-000000000032', N_NEW = 'c3000000-0000-4000-8000-000000000033';
const N_MONTH = 'c3000000-0000-4000-8000-000000000034', N_OLD = 'c3000000-0000-4000-8000-000000000035';

// 돌아보기 노트 가짜 자료는 앱의 모델로 만든다. 모델은 앱 .js 파일(meeting-time.js)을 부르므로 시험 쪽 Node 대신 앱 화면 안에서 불러 만든다.
const reviewNote = (page, id = N_REV, from = '2026-09-27') => page.evaluate(async ({id, from}) => {
  const M = await import(new URL('my-review-model.mjs', location.href).href), {toPlain} = await import(new URL('ed-text.mjs', location.href).href);
  const week = M.reviewWeek(from);
  const built = M.rebuildWeek({week, today:'2026-10-05', now:new Date('2026-10-04T00:12:00Z'), materials:{
    events:[{id:'e1', calendarId:'c1', title:'A사업 협의', start:'2026-09-29T05:00:00Z', end:'2026-09-29T06:00:00Z', location:'본사 회의실'},
      {id:'e2', calendarId:'c1', title:'A사업 현장 방문', start:'2026-10-02T02:00:00Z', end:'2026-10-02T03:00:00Z', location:'본사 회의실'}],
    meetings:[{id:'m1', name:'A사업 현장 방문', at:'2026-10-02T02:00:00Z'}],
    diary:[{day:'2026-09-27', text:'산책하고 장 봄'}], photos:{'2026-09-27':23, '2026-09-29':6}, forget:2}});
  return {id, kind:'note', title:week.title, raw_text:toPlain(built.doc), doc:built.doc, occurred_at:`${week.to}T03:00:00Z`, created_at:'2026-10-04T00:12:00Z', updated_at:'2026-10-04T00:12:00Z',
    ai_export_allowed:true, attachments:[], metadata:{review:built.meta}};
}, {id, from});
// 달·안 끝난 주 가짜 노트: today = 만든 날(그날 기준 final), memo = 사람이 쓴 글을 '내가 덧붙인 것' 칸에 넣음.
const periodNote = (page, {id, kind, day, today, memo = ''}) => page.evaluate(async ({id, kind, day, today, memo}) => {
  const M = await import(new URL('my-review-model.mjs', location.href).href), {toPlain} = await import(new URL('ed-text.mjs', location.href).href);
  const period = M.reviewPeriod(kind, day);
  const built = M.rebuildReview({period, today, now:new Date(`${today}T00:12:00Z`), materials:{
    events:[{id:'e1', calendarId:'c1', title:'A사업 협의', start:'2026-09-29T05:00:00Z', end:'2026-09-29T06:00:00Z', location:'본사 회의실'}],
    projects:[{id:'p1', project:'A사업', day:'2026-09-29', text:'착수'}, {id:'p2', project:'A사업', day:'2026-10-02', text:'중간 점검'}, {id:'p3', project:'A사업', day:'2026-10-05', text:'마무리'}],
    diary:[{day:'2026-09-27', text:'산책하고 장 봄'}], photos:{'2026-09-27':23}, forget:1}});
  const doc = structuredClone(built.doc);
  if (memo) doc.doc.content.splice(doc.doc.content.length - 1, 1, {type:'paragraph', attrs:{style:'body2'}, content:[{type:'text', text:memo}]});
  return {id, kind:'note', title:period.title, raw_text:toPlain(doc), doc, occurred_at:`${period.to}T03:00:00Z`, created_at:`${today}T00:12:00Z`, updated_at:`${today}T00:12:00Z`,
    ai_export_allowed:true, attachments:[], metadata:{review:built.meta}};
}, {id, kind, day, today, memo});
const plainNote = {id:N_PLAIN, kind:'note', title:'그냥 노트', raw_text:'그냥 노트 본문', occurred_at:'2026-10-03T01:00:00Z', updated_at:'2026-10-03T01:00:00Z', ai_export_allowed:true, attachments:[], metadata:{}};

async function fixture(page, {now = '2026-10-06T01:00:00Z'} = {}) { // 기본: 화요일 10:00(한국) — 9/27 주가 끝난 뒤
  const errors = [], seen = {patches:[], posts:[], folderPosts:[]};
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, {now});
  let notes = [await reviewNote(page), plainNote,
    await periodNote(page, {id:N_MONTH, kind:'month', day:'2026-10-06', today:'2026-10-06', memo:'이번 달에 내가 쓴 메모'}),
    await periodNote(page, {id:N_OLD, kind:'week', day:'2026-09-06', today:'2026-09-10'})];
  await page.route(SB + '/rest/v1/app_note_folders**', r => {
    if (r.request().method() === 'GET') return r.fulfill({json:[]});
    const b = r.request().postDataJSON(); seen.folderPosts.push(b);
    return r.fulfill({json:[{id:`f000000${seen.folderPosts.length}-0000-4000-8000-000000000000`, parent_id:b.parent_id, name:b.name, sort_order:b.sort_order, created_at:'2026-10-06T00:00:00Z'}]});
  });
  await page.route(SB + '/rest/v1/app_notes**', r => {
    const req = r.request(), u = new URL(req.url()), p = u.searchParams;
    if (req.method() === 'GET') {
      if (p.get('kind') !== 'eq.note') return r.fulfill({json:[]});
      const froms = p.getAll('metadata->review->>from'), eqFrom = froms.find(f => f.startsWith('eq.')), kind = (p.get('metadata->review->>kind') || '').replace('eq.', '');
      if (froms.length) return r.fulfill({json:eqFrom ? notes.filter(n => n.metadata?.review?.from === eqFrom.slice(3) && (!kind || n.metadata.review.kind === kind)) : []}); // 범위 읽기(굳힌 주 사진 수)는 없음 → 날마다 읽기
      const id = p.get('id');
      if (id) return r.fulfill({json:notes.filter(n => n.id === id.replace('eq.', ''))});
      return r.fulfill({json:notes});
    }
    if (req.method() === 'PATCH') {
      const id = (p.get('id') || '').replace('eq.', ''), body = req.postDataJSON(); seen.patches.push({id, body, guard:p.get('updated_at')});
      notes = notes.map(n => n.id === id ? {...n, ...body} : n);
      return r.fulfill({json:notes.filter(n => n.id === id)});
    }
    if (req.method() === 'POST') {
      const body = req.postDataJSON(); seen.posts.push(body);
      const row = {id:N_NEW, created_at:'2026-10-06T00:00:00Z', updated_at:'2026-10-06T00:00:00Z', ai_export_allowed:true, attachments:[], ...body};
      notes = [...notes, row];
      return r.fulfill({json:[row]});
    }
    return r.fulfill({status:403, json:{}});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json:[]}) : r.fallback());
  await page.route(SB + '/rest/v1/app_todo_candidates?**', r => r.fulfill({json:[]}));
  seen.reads = [];
  await page.route(SB + '/rest/v1/app_project_progress_updates?**', r => { seen.reads.push(r.request().url()); return r.fulfill({json:[{id:'pu1', project_id:'sp1', summary:'착수', effective_on:'2026-10-02', created_at:'2026-10-02T01:00:00Z'}, {id:'pu2', project_id:'sp1', summary:'중간 점검', effective_on:'2026-10-05', created_at:'2026-10-05T01:00:00Z'}]}); });
  await page.route(SB + '/rest/v1/app_spaces?**', r => r.fulfill({json:[{id:'sp1', name:'A사업'}]}));
  return {errors, seen};
}
async function openNote(page, id) {
  await openForget(page);
  await pickBasketView(page, 'unclassified');
  await chooseBasketKind(page, 'note');
  await page.locator(`[data-note-row="${id}"]`).first().click();
  return page.locator('[data-note-detail]');
}
const box = async loc => { const b = await loc.boundingBox(); expect(b).not.toBeNull(); return b; };

for (const [name, size] of [['PC 1280', {width:1280, height:800}], ['폰 412', {width:412, height:800}], ['폴드 800', {width:800, height:900}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:size.width < 761});

    test('돌아보기 노트: 본문 위 주 이름·숫자·많이 나온 것·사진, 아래 더 쓸 거리·만듦·다시 만들기 — 처음부터 한 번에', async ({page}) => {
      const {errors} = await fixture(page);
      const detail = await openNote(page, N_REV);
      const top = detail.locator('[data-note-review]'), end = detail.locator('[data-note-review-end]');
      await expect(top).toBeVisible();
      await expect(top.locator('[data-mr-name]')).toHaveText('10월 1주 · 9/27–10/3');
      await expect(top.locator('[data-mr-sum]')).toHaveText('일정 2 · 기록 1 · 하루 기록 1일 · 사진 29');
      await expect(top.locator('[data-mr-top]')).toHaveText(['본사 회의실2']);
      await expect(top.locator('[data-mr-photo-day]')).toHaveText(['9/27 일 23', '9/29 화 6']);
      await expect(top.locator('[data-mr-go="1"]')).toBeEnabled(); // 이번 주(10/4~)까지 갈 수 있음
      await expect(end.locator('[data-mr-suggest-count]')).toHaveText('5');
      await expect(end.locator('[data-mr-suggest] .mr-sg-text').first()).toHaveText('9/29 화 A사업 협의 — 결과를 남길까요?');
      await expect(end.locator('[data-mr-made]')).toHaveText('10/4 일 09:12 만듦');
      await expect(end.locator('[data-mr-again]')).toBeVisible();
      // 자리: 위 칸 → 본문 → 아래 칸
      const read = detail.locator('[data-basket-read-text]');
      await expect(read).toContainText('9/29 화');
      await expect(read).toContainText('내가 덧붙인 것');
      const [a, b, c] = [await box(top), await box(read), await box(end)];
      expect(a.y + a.height).toBeLessThanOrEqual(b.y + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(c.y + 1);
      // 콤팩트: 위 칸은 한 화면의 일부만(카드처럼 크지 않게) · 가로로 넘치지 않음
      expect(a.height).toBeLessThan(160);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      // 처음 그린 모양이 그대로(나중에 덮어쓰지 않음)
      const first = await top.innerHTML();
      await page.waitForTimeout(400);
      expect(await top.innerHTML()).toBe(first);
      expect(errors).toEqual([]);
    });

    test('보통 노트에는 돌아보기 칸이 없다', async ({page}) => {
      const {errors} = await fixture(page);
      const detail = await openNote(page, N_PLAIN);
      await expect(detail.locator('[data-basket-read-text]')).toContainText('그냥 노트 본문');
      await expect(detail.locator('[data-note-review]')).toBeHidden();
      await expect(detail.locator('[data-note-review-end]')).toBeHidden();
      expect(errors).toEqual([]);
    });

    test('제안 × = 이번 주 그만 보기: 노트 표시에만 더하고 본문·판은 그대로, 줄이 사라진다', async ({page}) => {
      const {errors, seen} = await fixture(page);
      const detail = await openNote(page, N_REV), end = detail.locator('[data-note-review-end]');
      const first = end.locator('[data-mr-suggest]').first();
      const key = await first.getAttribute('data-mr-suggest');
      await first.locator('[data-mr-x]').click();
      await expect(end.locator(`[data-mr-suggest="${key}"]`)).toHaveCount(0);
      await expect(end.locator('[data-mr-suggest-count]')).toHaveText('4');
      const p = seen.patches.at(-1);
      expect(p.id).toBe(N_REV);
      expect(p.guard).toBe('eq.2026-10-04T00:12:00Z');
      expect(Object.keys(p.body)).toEqual(['metadata']);
      expect(p.body.metadata.review.dismissed).toEqual([key]);
      expect(errors).toEqual([]);
    });

    test('[쓰기]: 빈 날 제안은 그날 하루 기록 쓰기로 간다, 사진 날 칩은 [사진] 그날로', async ({page}) => {
      const {errors} = await fixture(page);
      const detail = await openNote(page, N_REV);
      await detail.locator('[data-mr-photo-day="2026-09-27"]').click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('photos');
      const again = await openNote(page, N_REV);
      await again.locator('[data-mr-suggest="em:2026-09-28"] [data-mr-act]').click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('diary');
      expect(errors).toEqual([]);
    });

    test('‹ 지난주: 그 주 노트가 없으면 만든다(일요일 시작·돌아보기 폴더·사람이 쓸 자리) 그리고 연다', async ({page}) => {
      const {errors, seen} = await fixture(page);
      const detail = await openNote(page, N_REV);
      await detail.locator('[data-note-review] [data-mr-go="-1"]').click();
      await expect.poll(() => seen.posts.length, {timeout:20000}).toBe(1);
      const post = seen.posts[0];
      expect(post.kind).toBe('note');
      expect(post.title).toBe('9월 4주 (9/20–9/26)');
      expect(post.metadata.review).toMatchObject({kind:'week', from:'2026-09-20', to:'2026-09-26', final:true});
      expect(post.metadata.folder).toBe('9월');
      expect(seen.folderPosts.map(f => f.name)).toEqual(['돌아보기', '2026년', '9월']);
      expect(post.doc.doc.content.at(-2).content[0].text).toBe('내가 덧붙인 것');
      expect(JSON.stringify(post)).not.toMatch(/통화|텔레그램/);
      await expect(detail.locator('[data-note-review] [data-mr-name]')).toHaveText('9월 4주 · 9/20–9/26', {timeout:15000});
      expect(errors).toEqual([]);
    });

    test('홈 [하루] 지난주 돌아보기 한 줄: 월요일엔 있고, 누르면 그 노트, ×는 칸 끄기', async ({page}) => {
      const {errors} = await fixture(page, {now:'2026-10-05T01:00:00Z'}); // 월요일 10:00(한국)
      const line = page.locator('#homeView [data-home-review]');
      await expect(line).toBeVisible();
      await expect(line).toContainText('지난주 돌아보기');
      await expect(line).toContainText('10월 1주');
      // 가는 한 줄, 잊지 말기 입구 바로 위(카드 맨 아래), 가로로 넘치지 않음
      const lb = await box(line), fb = await box(page.locator('#homeView [data-home-forget-end]'));
      expect(lb.height).toBeLessThan(60);
      expect(lb.y + lb.height).toBeLessThanOrEqual(fb.y + 1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await line.locator('[data-home-review-open]').click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('basket');
      await expect(page.locator('[data-note-detail] [data-note-review] [data-mr-name]')).toHaveText('10월 1주 · 9/27–10/3');
      // 뒤로가기 = 이전 화면(홈)
      await page.goBack();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
      expect(errors).toEqual([]);
    });

    test('홈 한 줄 ×: 칸 끄기(서버 화면 기억) → 줄이 사라진다', async ({page}) => {
      await fixture(page, {now:'2026-10-04T01:00:00Z'}); // 일요일
      const line = page.locator('#homeView [data-home-review]');
      await expect(line).toBeVisible();
      await line.locator('[data-home-off-hide="review"]').click();
      await expect(line).toHaveCount(0);
    });

    // ---------------------------------------------------------------------------------------------- 2단계
    test('[달]: 그 주가 든 달의 보고서 화면이 열리고(노트를 새로 만들지 않음), 뒤로가기 한 번 = 보던 노트 화면', async ({page}) => {
      const {errors, seen} = await fixture(page);
      const detail = await openNote(page, N_REV);
      await detail.locator('[data-note-review] [data-mr-unit="month"]').click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current), {timeout:20000}).toBe('review');
      await expect(page.locator('#reviewView [data-rr-name]')).toHaveText('2026년 10월');
      expect(seen.posts.length).toBe(0); // 이미 있는 달 노트를 쓴다
      await page.goBack();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('basket');
      expect(errors).toEqual([]);
    });

    test('끝난 뒤 처음 여는 노트는 한 번 다시 만들어 굳힌다(사람이 쓴 글은 그대로) — 또 열어도 다시 만들지 않는다', async ({page}) => {
      const {errors, seen} = await fixture(page);
      const detail = await openNote(page, N_OLD);
      await expect.poll(() => seen.patches.filter(p => p.id === N_OLD).length, {timeout:20000}).toBe(1);
      expect(seen.patches.find(p => p.id === N_OLD).body.metadata.review.final).toBe(true);
      await expect(detail.locator('[data-note-review] [data-mr-live]')).toHaveCount(0);
      await page.waitForTimeout(600);
      expect(seen.patches.filter(p => p.id === N_OLD).length).toBe(1);
      expect(errors).toEqual([]);
    });

    test('하루 기록 화면 [돌아보기]: 아무 날이나 눌러 두면 그 날이 든 주 노트가 지금까지로 열리고, 뒤로가기 한 번 = 하루 기록', async ({page}) => {
      const {errors, seen} = await fixture(page);
      await page.evaluate(() => window.KPTURouter.go('diary'));
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('diary');
      await page.locator('[data-diary-day="2026-10-06"]').click();
      const go = page.locator('[data-diary-review]');
      await expect(go).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await go.click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current), {timeout:20000}).toBe('basket');
      await expect(page.locator('[data-note-detail] [data-mr-name]')).toHaveText('10월 2주 · 10/4–10/10');
      await expect(page.locator('[data-note-detail] [data-mr-live]')).toBeVisible();
      expect(seen.posts.at(-1).metadata.review).toMatchObject({kind:'week', from:'2026-10-04', final:false});
      await page.goBack();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('diary');
      expect(errors).toEqual([]);
    });

    test('홈 한 줄: 달 첫 사흘엔 지난달 한 줄(주 한 줄과 따로), 4일엔 없다', async ({page}) => {
      const {errors} = await fixture(page, {now:'2026-10-02T01:00:00Z'}); // 금요일 10/2 — 달 첫 사흘, 일·월 아님
      const line = page.locator('#homeView [data-home-review-kind="month"]');
      await expect(line).toBeVisible();
      await expect(line).toContainText('지난달 돌아보기');
      await expect(line).toContainText('9월 한 달');
      await expect(page.locator('#homeView [data-home-review]')).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
      await line.locator('[data-home-review-open]').click();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current), {timeout:20000}).toBe('review');
      await expect(page.locator('#reviewView [data-rr-name]')).toHaveText('2026년 9월', {timeout:15000});
      await page.goBack();
      await expect.poll(() => page.evaluate(() => window.KPTURouter.current)).toBe('home');
      expect(errors).toEqual([]);
    });

    test('홈 한 줄은 화요일엔 없다', async ({page}) => {
      await fixture(page); // 화요일
      await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
      await expect(page.locator('#homeView [data-home-review]')).toHaveCount(0);
    });
  });
}
