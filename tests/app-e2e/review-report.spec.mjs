// 돌아보기 보고서 월간 화면(요청 #4182, 확정 시안 docs/design/approved/review-report.html). 폰 412·폴드 800·PC 1280.
// 글·사진 고치기, 물음에 답 쓰기, 주의 짧은 모양. 처음 만들기 → 열기 → 날짜 누르기 → 다시 만들기 → 새로고침 → 뒤로가기, 자료 적은 달·사진 없는 달·AI 실패, 가로 넘침·하단바 가림·열 때 자리 튐·어두운 화면.
// 자료는 실제 길이(기록 400줄 안팎)의 가짜 한 달이고, 서버 답은 진짜 서버 규칙에 가짜 AI 답을 넣어 만든다(helpers/review-report-server.mjs).
import {test, expect} from '@playwright/test';
import {openReviewHome, oldMonthNote, oldReportNote, MEMO, N_OLD, SB} from './helpers/review-report-server.mjs';

const view = page => page.locator('#reviewView');
const current = page => page.evaluate(() => window.KPTURouter.current);
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
const sections = page => view(page).locator('.rr-body > *').evaluateAll(els => els.map(e => ['themes', 'lanes', 'calendar', 'days', 'quotes', 'foods', 'games', 'asks', 'mine'].find(k => e.hasAttribute(`data-rr-${k}`)) || (e.classList.contains('rr-foot') ? 'foot' : '?')));
// AI 요청은 재료(일정·사진 살펴보기)를 다 읽은 뒤에 나간다: 기계가 바쁘면 기본 5초를 넘는다(ready와 같은 상한).
const MADE = {timeout:20000};
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});

// 별표 서버(app_diary_stars): 읽기·넣기·지우기를 기억한다. fail이면 저장만 거절.
async function starServer(page) {
  const state = {rows:[], reads:0, fail:false};
  await page.route(`${SB}/rest/v1/app_diary_stars**`, r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'GET') { state.reads++; return r.fulfill({json:state.rows}); }
    if (state.fail) return r.fulfill({status:500, json:{message:'x'}});
    if (req.method() === 'POST') { state.rows.push(req.postDataJSON()); return r.fulfill({json:[req.postDataJSON()]}); }
    state.rows = state.rows.filter(x => `eq.${x.item_key}` !== q.get('item_key') || `eq.${x.source}` !== q.get('source'));
    return r.fulfill({json:[]});
  });
  return state;
}

for (const [name, size] of [['폰 412', {width:412, height:900}], ['폴드 800', {width:800, height:900}], ['PC 1280', {width:1280, height:900}]]) {
  test.describe(name, () => {
    test.use({viewport:size, hasTouch:size.width < 1000});

    test('처음 만들기: 만드는 동안 최종 모양의 자리, 다 되면 시안 차례대로 한 번에', async ({page}) => {
      let release; const hold = new Promise(r => { release = r; });
      const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', hold});
      const wait = view(page).locator('[data-rr-wait]');
      await expect(wait).toBeVisible({timeout:20000});
      await expect(wait.locator('.rr-day')).toHaveCount(31);
      const heroWait = await wait.locator('.rr-hero').boundingBox();
      await expect.poll(() => seen.ai.length, MADE).toBe(1);
      expect(seen.ai[0]).toMatchObject({unit:'month', from:'2026-12-01', diary:true});
      expect(seen.ai[0].events.map(e => e.title)).not.toContain('매주 도는 회의'); // 반복·남의 구독 일정은 보내지 않는다
      expect(seen.ai[0].events.map(e => e.title)).not.toContain('남의 구독 일정');
      expect(JSON.stringify(seen.ai[0])).not.toContain('겨우 일어났다'); // 하루 기록 글은 서버가 읽는다
      release(); state.hold = null;
      await ready(page);
      const hero = await view(page).locator('.rr-hero').boundingBox();
      expect(seen.ai[0]).toMatchObject({v:2});
      expect(seen.ai[0].photos.length).toBeGreaterThan(5);
      expect(seen.ai[0].photos.every(p => /^(att|od):/.test(p.ref) && p.about.length <= 80)).toBe(true);
      // 표지 제목은 사람이 짓는다: AI 제목은 후보 칩
      await expect(view(page).locator('[data-rr-title]')).toHaveText('제목 짓기');
      await expect(view(page).locator('[data-rr-sub]')).toHaveText('부제 쓰기');
      await expect(view(page).locator('[data-rr-pick]').first()).toContainText('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      await expect(view(page).locator('[data-rr-when]')).toHaveText('2026년 12월 · 19일까지');
      expect(await sections(page)).toEqual(['calendar', 'days', 'themes', 'lanes', 'foods', 'games', 'asks', 'foot']);
      await expect(view(page).locator('[data-rr-theme] h2')).toHaveText(['앓고 일어난 초순', '한꺼번에 온 합의', '고향에서 쉬고']);
      await expect(view(page).locator('[data-rr-theme] .rr-tag')).toHaveText(['초안', '초안', '초안']);
      await expect(view(page).locator('[data-rr-theme] figure [data-rr-photo]')).not.toHaveCount(0);
      await expect(view(page).locator('[data-rr-lanes] h2')).toHaveText('일곱 곳 중 세 곳은 마무리, 네 곳은 투표를 앞두고 있다');
      await expect(view(page).locator('.rr-lane')).toHaveCount(7);
      // 같은 날 합의와 체결은 둘 다 보인다(서로 덮지 않음), 날짜 글자는 한 번
      const both = view(page).locator('.rr-lane').filter({hasText:'라 거래처'}), [a, b] = await Promise.all(['.rr-ok', '.rr-done'].map(x => both.locator(x).boundingBox()));
      expect(b.x + b.width / 2 - (a.x + a.width / 2)).toBeGreaterThanOrEqual(15); await expect(both.locator('.rr-d')).toHaveText(['14']);
      await expect(view(page).locator('.rr-lane-head > span').filter({hasText:'마무리'})).toHaveCount(3); await expect(view(page).locator('.rr-lane-head > span').filter({hasText:'투표'})).toHaveCount(4); // 제목의 숫자와 같다
      // 찬성률은 그 줄 오른쪽 글자에, 같은 조직을 아래에 한 번 더 쓰지 않는다(요청 4878)
      await expect(view(page).locator('.rr-lane-head > span').filter({hasText:/찬성 \d/})).toHaveText([/찬성 89\.6%$/, /찬성 72\.8%$/]); await expect(view(page).locator('.rr-votes')).toHaveCount(0);
      // 함께 합의한 날 띠는 그날 합의 표시가 있는 줄에만, 오늘 점선은 그림에 하나(요청 4878)
      for (const lane of await view(page).locator('.rr-lane').all()) if (await lane.locator('.rr-hi').count()) await expect(lane.locator('.rr-ok')).not.toHaveCount(0);
      await expect(view(page).locator('[data-rr-lanes] .rr-now')).toHaveCount(1); await expect(view(page).locator('.rr-track .rr-now')).toHaveCount(0);
      await expect(view(page)).not.toContainText('누르면'); // 사용법 안내 글을 두지 않는다
      await expect(view(page).locator('[data-rr-games] h2')).toHaveText('아스날 2승 1무 1패');
      await expect(view(page).locator('.rr-foods figcaption')).toHaveText(['1일, 국수', '4일, 죽', '10일, 김밥', '16일, 역 우동']);
      await expect(view(page).locator('.rr-games > div').first()).toContainText('3일'); await expect(view(page).locator('.rr-games > div').nth(1)).toContainText('7일'); // 새벽 경기는 한국 날짜로
      // 영수증·글자 사진·화면 갈무리는 어느 칸에도 없다
      const used = await view(page).locator('[data-rr-photo]').evaluateAll(els => els.map(e => e.dataset.rrPhoto.split(':').at(-1)));
      expect(used.length).toBeGreaterThan(10);
      expect(used.filter(x => /receipt|words|shot|poster/.test(x))).toEqual([]);
      // 글 안에 넣은 사진도 첨부와 똑같이 쓴다. 맨 위는 풍경, 맥주잔은 달력 칸에도 다른 사진이 있으면 쓰지 않는다
      for (const name of ['gray_1', 'flower_1', 'hill_1', 'red_1', 'pasta_1']) expect(used, name).toContain(name);
      expect(used[0]).toMatch(/green|hill/); expect(used.filter(x => /beer/.test(x))).toEqual([]);
      // 앞날 칸: 내 일정, 여러 날은 첫날 이름·나머지 이어짐, 몸 주기 일정은 없다
      const cell = d => view(page).locator(`[data-rr-next="2026-12-${d}"]`);
      await expect(cell('25')).toContainText('겨울 여행'); await expect(cell('27')).toHaveClass(/is-cont/); await expect(cell('27').locator('.rr-word')).toHaveText(''); await expect(cell('30')).toContainText('종무식'); await expect(cell('25')).not.toHaveClass(/is-cont/);
      await expect(view(page)).not.toContainText('가임');
      await expect(view(page).locator('[data-rr-day]')).toHaveCount(19); // 오늘까지만 누를 수 있다
      await expect(view(page).locator('[data-rr-next]')).toHaveCount(12);
      // 저장은 서버 노트 한 행: 자리 노트 → 보고서
      expect(seen.posts).toHaveLength(1);
      expect(seen.posts[0].metadata.review).toMatchObject({kind:'month', from:'2026-12-01', runs:{day:'2026-12-19', n:1}});
      expect(seen.patches.at(-1).metadata.review.report.themes).toHaveLength(3);
      expect(seen.patches.at(-1).raw_text).toContain('11일 오후에는 세 곳의 합의 소식이 이어졌다.');
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('날짜 누르기: 누른 날짜 줄이 화면에서 제자리(2px 안), 자리를 먼저 잡고 내용은 한 번에. 다른 날·같은 날·접기·문서 끝에서도', async ({page}) => {
      let free; const gate = new Promise(r => { free = r; });
      const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const cell = d => view(page).locator(`[data-rr-day="2026-12-${d}"]`), panel = view(page).locator('[data-rr-day-panel]');
      const top = d => cell(d).evaluate(e => e.getBoundingClientRect().top);
      const press = async (d, by = () => cell(d).click()) => {
        const y = await top(d), at = await page.evaluate(() => scrollY);
        await by();
        await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0);
        await page.waitForTimeout(250);
        expect(Math.abs(await top(d) - y), `${d}일 줄`).toBeLessThanOrEqual(2);
        return {at, after:await page.evaluate(() => scrollY)};
      };
      await cell('13').evaluate(e => e.scrollIntoView({block:'center'}));
      const first = await press('13');
      expect(Math.abs(first.after - first.at)).toBeLessThanOrEqual(2); // 펼친 곳으로 스크롤하지 않는다
      await expect(panel).toHaveCount(1); await expect(cell('13')).toHaveAttribute('aria-expanded', 'true');
      await expect(panel).toContainText('13일 일'); await expect(panel).toContainText('산에 올랐다');
      await expect(panel.locator('.rr-strip [data-rr-photo]')).not.toHaveCount(0);
      // 펼침 칸은 누른 날짜 줄 바로 아래
      const [c, p] = await Promise.all([cell('19').boundingBox(), panel.boundingBox()]); // 13일 줄 끝 = 19일
      expect(p.y).toBeGreaterThanOrEqual(c.y + c.height - 1);
      // 위 줄이 펼쳐진 채 아래 날을 누르면 위 칸이 닫혀도 누른 날은 제자리
      await cell('18').evaluate(e => e.scrollIntoView({block:'center'}));
      await press('18'); await expect(panel).toHaveCount(1); await expect(panel).toContainText('18일 금');
      await press('02');
      await cell('19').evaluate(e => e.scrollIntoView({block:'start'}));
      await press('19'); await press('19'); await expect(panel).toHaveCount(0);
      // 문서 맨 아래까지 내려가서 닫아도 튀지 않는다
      await press('16');
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await cell('16').evaluate(e => e.scrollIntoView({block:'center'}));
      await press('16'); await expect(panel).toHaveCount(0);
      // [접기]: 눌린 날짜가 제자리
      await press('09');
      await press('09', () => panel.locator('[data-rr-day-close]').click());
      await expect(cell('09')).toBeFocused();
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('날짜 누르기 → 새로고침(저장된 것을 바로, AI 없음) → 다시 만들기 → 뒤로가기 한 번 = 홈', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.evaluate(async () => { const {openReview} = await import(new URL('review-open.js', location.href).href); await openReview('month', '2026-12-01'); });
      await ready(page);
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(view(page).locator('[data-rr-day-panel]')).toContainText('산에 올랐다');
      await page.reload();
      await ready(page);
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월');
      await expect(view(page).locator('[data-rr-day-panel]')).toHaveCount(0);
      expect(seen.ai).toHaveLength(1);
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(view(page).locator('[data-rr-day-panel]')).toContainText('산에 올랐다');
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-status]')).toHaveText('다시 쓰는 중이에요');
      await expect.poll(() => seen.ai.length, MADE).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await expect(view(page).locator('[data-rr-day-panel]')).toContainText('산에 올랐다'); // 펼친 날은 다시 써도 그대로
      expect(seen.patches.at(-1).metadata.review.runs).toEqual({day:'2026-12-19', n:2});
      expect(seen.posts).toHaveLength(1);
      await page.goBack();
      await expect.poll(() => current(page)).toBe('home');
      expect(seen.errors).toEqual([]);
    });

    test('저장된 보고서 열기: 처음 그린 모양 그대로(자리 튐·나중 덮어쓰기 없음), 마지막 줄이 하단바에 가리지 않음', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      await page.reload();
      await ready(page);
      const shape = () => view(page).locator('.rr-body > *, .rr-hero, .rr-art').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; }));
      const first = await shape();
      await page.waitForTimeout(700);
      expect(await shape()).toEqual(first);
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const tabs = page.locator('.mobile-tabs');
      if (await tabs.isVisible()) { const t = await tabs.boundingBox(), f = await view(page).locator('.rr-foot').boundingBox(); expect(f.y + f.height).toBeLessThanOrEqual(t.y + 1); }
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('AI를 못 쓰면 글 자리에 까닭 한 줄, 진행 그림·사진 달력은 그대로. 다시 만들다 실패하면 전에 쓴 글을 지킨다', async ({page}) => {
      const {seen, state} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', ai:'limit'});
      await ready(page);
      await expect(view(page).locator('[data-rr-why]')).toHaveText(/AI/);
      expect(await sections(page)).toEqual(['calendar', 'days', 'themes', 'lanes', 'foods', 'games', 'asks', 'foot']);
      await expect(view(page).locator('[data-rr-theme]')).toHaveCount(0);
      await expect(view(page).locator('.rr-day.has-ph')).not.toHaveCount(0);
      await expect(view(page).locator('[data-rr-next="2026-12-30"]')).toContainText('종무식'); // 규칙으로 채운 앞날 칸은 AI 없이도 있다
      state.ai = 'ok';
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-theme]')).toHaveCount(3, {timeout:15000});
      state.ai = 'down';
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-status]')).toContainText('자료를 읽지 못했어요', {timeout:15000});
      await expect(view(page).locator('[data-rr-theme]')).toHaveCount(3);
      expect(seen.errors).toEqual([]);
    });

    test('자료 적은 달·사진 없는 달: 재료가 없는 칸은 그리지 않는다(빈 칸·0·없음 글자 없음)', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', photos:false, rich:false, features:[]});
      await ready(page);
      const shown = await sections(page);
      for (const k of ['lanes', 'foods', 'games']) expect(shown).not.toContain(k);
      expect(shown).toContain('calendar');
      await expect(view(page).locator('[data-rr-photo]')).toHaveCount(0);
      await expect(view(page).locator('.rr-hero')).toHaveClass(/is-plain/);
      expect(await view(page).innerText()).not.toMatch(/없음|undefined|null|NaN|\b0(장|건|개)/);
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('노트 돌아보기 폴더의 달 노트 → 보고서, 옛 노트에 덧붙인 글은 아래에 그대로, [노트로 보기]는 노트', async ({page}) => {
      const {seen, state} = await openReviewHome(page);
      state.notes.push(await oldMonthNote(page));
      await page.evaluate(() => window.KPTURouter.go('basket', {sub:'note'}));
      await page.locator(`[data-note-row="${N_OLD}"]`).first().click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('review');
      await ready(page);
      await expect(view(page).locator('[data-rr-mine]')).toContainText(MEMO);
      await expect(view(page).locator('[data-rr-mine]')).not.toContainText('가상 업무 약속'); // 옛 나열 줄은 옮기지 않는다
      expect(seen.posts).toHaveLength(0);
      expect(seen.patches.at(-1).raw_text).toContain(MEMO);
      await view(page).locator('[data-rr-note]').click();
      await expect.poll(() => current(page), {timeout:20000}).toBe('basket');
      await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText(MEMO);
      await page.locator('[data-note-detail] [data-mr-report]').click(); // 노트 화면에서 다시 보고서로
      await expect.poll(() => current(page), {timeout:20000}).toBe('review');
      expect(seen.errors).toEqual([]);
    });

    test('사진 누르기 = 크게 보기, 닫으면 그 자리. 어두운 화면에서도 글자가 읽힌다', async ({page}) => {
      await page.emulateMedia({colorScheme:'dark'});
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(view(page).locator('[data-rr-day-panel]')).toContainText('산에 올랐다');
      const ratio = await view(page).evaluate(root => {
        const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
        const bg = e => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
        return [...root.querySelectorAll('.rr-art h2 , .rr-art p, .rr-tag, .rr-dayp p, .rr-dayp h3, .rr-work li, .rr-chip, h2,.rr-lane-head b,.rr-lane-head > span,.rr-d,.rr-day:not(.has-ph) .rr-word,.rr-quotes b,.rr-quotes span,.rr-games b,.rr-games div,.rr-asks span')].filter(e => e.textContent.trim() && !e.closest('.rr-hero:not(.is-plain)'))
          .map(e => { const a = lum(getComputedStyle(e).color), b = lum(bg(e)); return [(Math.max(a, b) + .05) / (Math.min(a, b) + .05), e.className || e.tagName, e.textContent.slice(0, 12)]; }).filter(x => x[0] < 4.5);
      });
      expect(ratio).toEqual([]);
      const pic = view(page).locator('[data-rr-theme] figure [data-rr-photo]').first();
      await pic.scrollIntoViewIfNeeded(); const y = await page.evaluate(() => scrollY);
      await pic.click();
      await expect(page.locator('.diary-viewer')).toBeVisible();
      await page.goBack();
      await expect(page.locator('.diary-viewer')).toHaveCount(0);
      expect(await current(page)).toBe('review');
      expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
      expect(seen.errors).toEqual([]);
    });

    test('크게 보기 별표: 위로 밀기·[별표]가 사진 화면과 같은 자리(source·key·day)에 저장, 실패하면 되돌림, 지우기 없음, 뒤로가기 제자리', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      const stars = await starServer(page);
      await ready(page);
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(view(page).locator('[data-rr-day-panel]')).toContainText('산에 올랐다');
      await expect(view(page).locator('[data-rr-day-panel] [aria-busy]')).toHaveCount(0);
      const pic = view(page).locator('.rr-strip button[data-rr-photo]').first(), ref = await pic.getAttribute('data-rr-photo');
      const key = ref.startsWith('att:') ? ref.split(':')[2] : ref.slice(3), source = ref.startsWith('att:') ? 'upload' : 'onedrive';
      await pic.scrollIntoViewIfNeeded(); const y = await page.evaluate(() => scrollY);
      await pic.click();
      const viewer = page.locator('.diary-viewer'), star = viewer.locator('[data-diary-star]');
      await expect(viewer).toBeVisible();
      await expect(viewer.locator('[data-od-delete]')).toBeHidden();
      await expect(viewer.locator('[data-diary-viewer-caption]')).not.toBeEmpty();
      await expect.poll(() => stars.reads).toBeGreaterThan(0);
      // 별표: 폰은 위로 밀기, PC는 단추
      const toggle = async () => {
        if (size.width >= 1000) return star.click();
        const box = await viewer.locator('[data-diary-viewer-strip]').boundingBox(), cdp = await page.context().newCDPSession(page), x = box.x + box.width / 2, from = box.y + box.height * .7;
        await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x, y:from}]});
        for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x, y:from - i * 30}]});
        await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      };
      await toggle();
      await expect(star).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => stars.rows.find(r => r.item_key === key)).toMatchObject({source, item_key:key, taken_day:'2026-12-13'});
      // 저장 실패: 되돌리고 안내
      stars.fail = true;
      await toggle();
      await expect(viewer.locator('[data-diary-viewer-note]')).toContainText('별표를 저장하지 못했어요');
      await expect(star).toHaveAttribute('aria-pressed', 'true');
      stars.fail = false;
      // 뒤로가기 한 번 = 크게 보기만 닫힘, 펼친 날·스크롤·초점 제자리
      await page.goBack();
      await expect(viewer).toHaveCount(0);
      expect(await current(page)).toBe('review');
      await expect(view(page).locator('[data-rr-day-panel="2026-12-13"]')).toBeVisible();
      await expect(pic).toBeFocused();
      expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
      // 다시 열면 켜져 있고, 끄면 지워진다
      await pic.click();
      await expect(star).toHaveAttribute('aria-pressed', 'true');
      await toggle();
      await expect(star).toHaveAttribute('aria-pressed', 'false');
      await expect.poll(() => stars.rows.some(r => r.item_key === key)).toBe(false);
      await page.keyboard.press('Escape');
      await expect(viewer).toHaveCount(0);
      expect(seen.errors.filter(e => !/500/.test(String(e)))).toEqual([]);
    });

    test('표지 제목 고르기·짓기, 부제·문단·테마 제목·달력 짧은 글 고치기: 새로고침·다시 만들기에도 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const title = view(page).locator('[data-rr-title]'), sub = view(page).locator('[data-rr-sub]'), arts = view(page).locator('[data-rr-theme]');
      await view(page).locator('[data-rr-pick="0"]').click();
      await expect(title).toHaveText('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      await expect(view(page).locator('[data-rr-pick]')).toHaveCount(0);
      await title.click(); await title.locator('textarea').fill('취소할 글'); await title.locator('textarea').press('Escape');
      await expect(title).toHaveText('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      await title.click(); await title.locator('textarea').fill('내가 지은 제목'); await title.locator('textarea').press('Control+Enter');
      await expect(title).toHaveText('내가 지은 제목');
      await sub.click(); await sub.locator('textarea').fill('추운 달이었다'); await sub.locator('textarea').evaluate(e => e.blur());
      await expect(sub).toHaveText('추운 달이었다');
      const h = arts.nth(0).locator('h2');
      await h.click(); await h.locator('textarea').fill('앓고 일어난 날들'); await h.locator('textarea').evaluate(e => e.blur());
      await expect(arts.nth(0).locator('.rr-tag')).toHaveText('마무리');
      const para = arts.nth(1).locator('p[data-rr-edit]').first();
      await para.click(); await para.locator('textarea').fill('11일에 소식이 몰렸다.');
      await view(page).locator('[data-rr-day="2026-12-09"]').click(); // 바깥의 다른 단추를 바로 눌러도 저장되고 그 누름도 먹는다
      await expect(para).toHaveText('11일에 소식이 몰렸다.');
      const word = view(page).locator('[data-rr-day-panel] [data-rr-edit="d:2026-12-09:w"]');
      await word.click(); await word.locator('textarea').fill('긴 산책'); await word.locator('textarea').evaluate(e => e.blur());
      await expect(view(page).locator('[data-rr-day="2026-12-09"] .rr-word')).toHaveText('긴 산책');
      await arts.nth(2).locator('[data-rr-add-text]').click();
      await arts.nth(2).locator('textarea').fill('내년에도 이랬으면.'); await arts.nth(2).locator('textarea').evaluate(e => e.blur());
      await expect(arts.nth(2)).toContainText('내년에도 이랬으면.');
      await expect.poll(() => Object.keys(seen.patches.at(-1).metadata.review.report.edits).filter(k => k.startsWith('t:')).length).toBe(3);
      expect(seen.patches.at(-1).metadata.review.report.edits).toMatchObject({title:'내가 지은 제목', sub:'추운 달이었다', 'd:2026-12-09:w':'긴 산책'});
      expect(seen.patches.at(-1).raw_text).toContain('내가 지은 제목');
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length, MADE).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      expect(seen.ai[1].keep).toHaveLength(3); // 마무리한 덩어리는 지켜 달라고 보낸다
      for (const check of [false, true]) {
        if (check) { await page.reload(); await ready(page); }
        await expect(title).toHaveText('내가 지은 제목'); await expect(sub).toHaveText('추운 달이었다');
        await expect(view(page)).toContainText('앓고 일어난 날들'); await expect(view(page)).toContainText('11일에 소식이 몰렸다.'); await expect(view(page)).toContainText('내년에도 이랬으면.');
        await expect(view(page).locator('[data-rr-day="2026-12-09"] .rr-word')).toHaveText('긴 산책');
      }
      expect(await view(page).locator('[data-rr-mine]').count()).toBe(0); // 고친 글이 '내가 덧붙인 것'으로 두 번 나오지 않는다
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('테마 ⋯: 차례 바꾸기·빼기(되돌리기)·다시 쓰기, 테마 추가. 새로고침 뒤 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const arts = view(page).locator('[data-rr-theme]'), heads = arts.locator('h2'), menu = id => page.locator(`#rowMenu [data-row-item="${id}"]`);
      const open = async i => { await arts.nth(i).locator('.rr-art-head [data-rr-menu]').click(); };
      await open(0);
      await expect(page.locator('#rowMenu [data-row-item="drop"]')).toBeVisible();
      await expect(page.locator('#rowMenu [data-row-item="up"], #rowMenu [data-row-item="down"]')).toHaveCount(0); // 차례는 끌기·Alt+↑↓만(D6)
      await page.keyboard.press('Escape');
      await heads.nth(0).focus(); await page.keyboard.press('Alt+ArrowDown');
      await expect(heads).toHaveText(['한꺼번에 온 합의', '앓고 일어난 초순', '고향에서 쉬고']);
      await open(2); await menu('drop').click();
      await expect(arts).toHaveCount(2);
      await page.getByRole('button', {name:'되돌리기'}).click();
      await expect(arts).toHaveCount(3);
      await open(2); await menu('drop').click();
      await expect(arts).toHaveCount(2);
      // 덩어리 다시 쓰기: 한 줄 요청 → 그 덩어리만 바뀐다
      await open(0); await menu('ai').click();
      await page.locator('#kptuAskField').fill('더 짧게'); await page.locator('#kptuAskField').press('Enter');
      await expect(heads.first()).toHaveText('산에 오른 날', {timeout:20000});
      await expect(arts.first()).toContainText('산에 올랐다.');
      await expect(arts.first().locator('.rr-tag')).toHaveText('마무리');
      expect(seen.ai.at(-1)).toMatchObject({v:2, rewrite:{ask:'더 짧게'}});
      // 문단 ⋯ → 빼기
      const paras = arts.nth(1).locator('p[data-rr-edit]'), n = await paras.count();
      await arts.nth(1).locator('.rr-block [data-rr-menu]').first().click(); await menu('drop').click();
      await expect(paras).toHaveCount(n - 1);
      await view(page).locator('[data-rr-add-theme]').click();
      const h = arts.last().locator('h2 textarea'); await h.fill('새 테마'); await h.evaluate(e => e.blur());
      await arts.last().locator('[data-rr-add-text]').click();
      await arts.last().locator('textarea').fill('따로 적은 일.'); await arts.last().locator('textarea').evaluate(e => e.blur());
      await expect.poll(() => seen.patches.at(-1).raw_text.includes('따로 적은 일.')).toBe(true);
      await page.reload(); await ready(page);
      await expect(heads).toHaveText(['산에 오른 날', '앓고 일어난 초순', '새 테마']);
      await expect(arts.last()).toContainText('따로 적은 일.');
      expect(seen.errors).toEqual([]);
    });

    test('차례 끌기: 테마 머리 줄·문단 덩어리(PC 마우스, 폰·폴드 꾹 눌러). 새로고침 뒤 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const arts = view(page).locator('[data-rr-theme]'), heads = arts.locator('h2');
      const drag = async (from, to, up = false) => {
        if (!up) await from.evaluate(e => e.scrollIntoView({block:'center'}));
        const a = await from.boundingBox(), b = await to.boundingBox(), x = a.x + 20, y = a.y + a.height / 2, end = up ? b.y + 2 : b.y + b.height - 2;
        if (size.width >= 1000) { await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x, end, {steps:12}); await page.mouse.up(); return; }
        const cdp = await page.context().newCDPSession(page), touch = (type, ty) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints:ty === undefined ? [] : [{x, y:ty}]});
        await touch('touchStart', y); await page.waitForTimeout(650);
        for (let i = 1; i <= 12; i++) await touch('touchMove', y + (end - y) * i / 12);
        await touch('touchEnd'); await cdp.detach();
      };
      if (size.width >= 1000) await page.setViewportSize({width:size.width, height:1800}); // 마우스로 끄는 두 머리 줄이 한 화면에
      const base = seen.patches.length, saved = k => expect.poll(() => seen.patches.length).toBe(base + k);
      const paras = arts.nth(1).locator('p[data-rr-edit]'), before = await paras.allTextContents();
      await drag(arts.nth(1).locator('div.rr-block').nth(0), arts.nth(1).locator('div.rr-block').nth(1));
      await expect(paras).toHaveText([before[1], before[0], ...before.slice(2)]);
      await expect(view(page).locator('textarea')).toHaveCount(0); // 끌고 놓은 누름은 수정으로 열지 않는다
      await saved(1);
      await drag(arts.nth(0).locator('.rr-art-head'), arts.nth(0).locator('.rr-block').first()); // 다음 머리 줄을 넘지 않는 만큼
      await expect(heads).toHaveText(['앓고 일어난 초순', '한꺼번에 온 합의', '고향에서 쉬고']); // 다음 머리 줄을 넘지 않으면 그대로
      // 테마 머리 줄을 위 테마 머리 줄 위로 끌면 차례가 바뀐다
      await arts.nth(0).locator('.rr-art-head').evaluate(e => scrollBy(0, e.getBoundingClientRect().top - 120));
      await drag(arts.nth(1).locator('.rr-art-head'), arts.nth(0).locator('.rr-art-head'), true);
      await expect(heads).toHaveText(['한꺼번에 온 합의', '앓고 일어난 초순', '고향에서 쉬고']);
      await saved(2);
      await heads.nth(0).focus(); await page.keyboard.press('Alt+ArrowDown');
      await expect(heads).toHaveText(['앓고 일어난 초순', '한꺼번에 온 합의', '고향에서 쉬고']);
      await heads.nth(1).focus(); await page.keyboard.press('Alt+ArrowUp');
      await expect(heads).toHaveText(['한꺼번에 온 합의', '앓고 일어난 초순', '고향에서 쉬고']);
      await saved(4);
      await page.reload(); await ready(page);
      await expect(heads).toHaveText(['한꺼번에 온 합의', '앓고 일어난 초순', '고향에서 쉬고']);
      await expect(arts.nth(0).locator('p[data-rr-edit]')).toHaveText([before[1], before[0], ...before.slice(2)]);
      expect(seen.errors).toEqual([]);
    });

    test('옛 보고서(여는 글·주별 이야기)는 덩어리 하나씩으로 보인다. 고친 글도 그대로', async ({page}) => {
      const {seen, state} = await openReviewHome(page);
      state.notes.push(await oldReportNote(page));
      await page.evaluate(async () => { const {openReview} = await import(new URL('review-open.js', location.href).href); await openReview('month', '2026-12-01'); });
      await ready(page);
      expect(seen.ai).toHaveLength(0);
      const arts = view(page).locator('[data-rr-theme]');
      await expect(arts).toHaveCount(2);
      await expect(arts.nth(0)).toContainText('옛 여는 글이다.');
      await expect(arts.nth(1).locator('h2')).toHaveText('내가 고친 옛 제목');
      await expect(arts.nth(1)).toContainText('옛 첫 문단이다.'); await expect(arts.nth(1)).toContainText('옛 둘째 문단이다.');
      await expect(arts.nth(1).locator('.rr-tag')).toHaveText('마무리');
      await expect(view(page).locator('[data-rr-pick]')).toContainText('옛 AI 제목');
      await page.reload(); await ready(page);
      await expect(arts).toHaveCount(2);
      expect(seen.errors).toEqual([]);
    });

    test('고치는 칸에서 Enter = 줄바꿈(요청 4844번): 제목·부제·테마 제목·문단에 줄이 남는다, 새로고침에도 그대로', async ({page}) => {
      if (size.width === 800) await page.setViewportSize({width:884, height:900});
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const arts = view(page).locator('[data-rr-theme]');
      const places = [view(page).locator('[data-rr-title]'), view(page).locator('[data-rr-sub]'), arts.nth(0).locator('h2'), arts.nth(1).locator('p[data-rr-edit]').first()];
      const lines = [['합의한 달', '고향에서 쉬었다'], ['첫 줄', '둘째 줄'], ['앓은 주', '일어난 주'], ['이야기 한 줄', '이야기 두 줄']];
      for (const [i, el] of places.entries()) {
        await el.click(); const box = el.locator('textarea'); await box.fill(lines[i][0]); await box.press('Enter'); await box.pressSequentially(lines[i][1]);
        const n = seen.patches.length;
        await box.evaluate(e => e.blur());
        await expect(el.locator('textarea')).toHaveCount(0);
        expect(await el.evaluate(e => e.innerText)).toBe(lines[i].join('\n'));
        await expect.poll(() => seen.patches.length).toBe(n + 1);
      }
      await page.reload(); await ready(page);
      for (const [i, el] of places.entries()) expect(await el.evaluate(e => e.innerText)).toBe(lines[i].join('\n'));
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('달력 화면을 잘라 넣은 사진(이름·글자로 모름)은 표지·달력 칸에 쓰지 않고 고르는 목록에서 뒤로(요청 4844번)', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', calendar:true});
      await ready(page);
      expect(seen.photos.some(x => x.startsWith('cal_1'))).toBe(true); // 그림을 보고 가렸다
      const used = await view(page).locator('[data-rr-photo]').evaluateAll(els => els.map(e => e.dataset.rrPhoto.split(':').at(-1)));
      expect(used.filter(x => x === 'cal_1')).toEqual([]); expect(used[0]).toMatch(/green|hill/);
      expect(seen.patches.at(-1).metadata.review.report.low.some(x => x.endsWith(':cal_1'))).toBe(true);
      expect(seen.errors).toEqual([]);
    });

    test('표지 사진 ⋯ → 다른 사진·빼기·되돌리기, 대표 사진 바꾸기, 테마에 사진 넣기. 다시 만들어도 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const menu = id => page.locator(`#rowMenu [data-row-item="${id}"]`), modal = page.locator('#reviewPhotoModal');
      const hero = view(page).locator('.rr-hero [data-rr-photo]');
      await view(page).locator('[data-rr-menu="p:hero"]').click(); await menu('other').click();
      await expect(modal.locator('[data-rrp-ref]')).not.toHaveCount(0);
      const order = await modal.locator('[data-rrp-ref]').evaluateAll(els => els.map(e => /receipt|shot|words|poster/.test(e.dataset.rrpRef)));
      expect(order.slice(order.indexOf(true)).every(Boolean)).toBe(true); expect(order[0]).toBe(false); // 영수증·갈무리는 뒤로
      const thumb = await modal.locator('.rrp-pic').first().boundingBox(); expect(thumb.width).toBeGreaterThan(70); expect(Math.abs(thumb.width - thumb.height)).toBeLessThanOrEqual(1);
      const box = await modal.locator('.modal-card').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      await modal.locator('[data-rrp-ref$="red_1"]').click();
      await expect(modal).toBeHidden();
      await expect(hero).toHaveAttribute('data-rr-photo', /red_1$/);
      await view(page).locator('[data-rr-menu="p:hero"]').click(); await menu('drop').click();
      await expect(hero).toHaveCount(0);
      await page.getByRole('button', {name:'되돌리기'}).click();
      await expect(hero).toHaveCount(1);
      // 그날 대표 사진 바꾸기
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await view(page).locator('[data-rr-rep="2026-12-13"]').click();
      await modal.locator('[data-rrp-ref$="green_2"]').click();
      await expect(view(page).locator('[data-rr-day="2026-12-13"] [data-rr-photo]')).toHaveAttribute('data-rr-photo', /green_2$/);
      await expect(view(page).locator('[data-rr-day-panel] figure', {has:page.locator('.rr-star')}).locator('[data-rr-photo]')).toHaveAttribute('data-rr-photo', /green_2$/);
      // 테마에 사진 넣기
      const art = view(page).locator('[data-rr-theme]').first(), pics = art.locator('figure'), n = await pics.count();
      await art.locator('[data-rr-add-photo]').click(); await modal.locator('[data-rrp-ref$="red_1"]').click();
      await expect(pics).toHaveCount(n + 1);
      await expect.poll(() => Object.keys(seen.patches.at(-1).metadata.review.report.edits).length).toBeGreaterThanOrEqual(3);
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length, MADE).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await expect(hero).toHaveAttribute('data-rr-photo', /red_1$/);
      expect(seen.errors).toEqual([]);
    });

    test('진행 그림 ⋯ → 줄·표시 빼기(요청 4878), 되돌리기, 새로고침·다시 만들기에도 빠진 채로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const menu = id => page.locator(`#rowMenu [data-row-item="${id}"]`), lanes = view(page).locator('.rr-lane'), n = await lanes.count();
      const name = (await lanes.first().locator('.rr-lane-head b').textContent()).trim();
      if (size.width >= 761) { await lanes.first().click({button:'right'}); await expect(menu('lane')).toBeVisible(); await page.keyboard.press('Escape'); await expect(menu('lane')).toBeHidden(); } // PC 우클릭 = 같은 메뉴
      const base = seen.patches.length, saved = k => expect.poll(() => seen.patches.length).toBe(base + k); // 저장이 끝나야 알림이 뜬다: 다음 누름 전에 기다린다(늦게 뜬 알림이 누름을 가로채지 않게)
      await lanes.first().locator('.rr-lane-menu').click(); await menu('lane').click(); await saved(1);
      await expect(lanes).toHaveCount(n - 1); await expect(view(page).locator('.rr-lane-head b', {hasText:name})).toHaveCount(0);
      await page.getByRole('button', {name:'되돌리기'}).click();
      await expect(lanes).toHaveCount(n); await saved(2);
      await lanes.first().locator('.rr-lane-menu').click(); await menu('lane').click(); await saved(3);
      await expect.poll(() => Object.keys(seen.patches.at(-1)?.metadata.review.report.edits || {})).toEqual([`x:${name}`]);
      // 표시 하나만 빼기: 그 줄의 표시가 하나 준다
      const second = lanes.first(), marks = await second.locator('.rr-track .rr-m').count();
      if (marks > 1) { await second.locator('.rr-lane-menu').click(); await menu('m0').click(); await expect(second.locator('.rr-track .rr-m')).toHaveCount(marks - 1); await saved(4); await page.getByRole('button', {name:'되돌리기'}).click(); await expect(second.locator('.rr-track .rr-m')).toHaveCount(marks); await saved(5); }
      await page.reload(); await ready(page);
      await expect(lanes).toHaveCount(n - 1); await expect(view(page).locator('.rr-lane-head b', {hasText:name})).toHaveCount(0);
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length, MADE).toBe(2); expect(seen.ai.at(-1).hide).toEqual([name]);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await expect(view(page).locator('.rr-lane-head b', {hasText:name})).toHaveCount(0);
      expect(seen.errors).toEqual([]);
    });

    test('빠진 것 물음에 답 쓰기 → 그날 하루 기록 끝에 한 줄, 보고서에는 답한 것으로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const li = view(page).locator('[data-rr-asks] li').filter({hasText:'병원에는 다시 갔나요?'});
      if (size.width < 1000) expect((await li.locator('[data-rr-answer]').boundingBox()).height).toBeGreaterThanOrEqual(44); // 누르는 자리
      await li.locator('[data-rr-answer]').click();
      await expect(li).toContainText('12/4 금 하루 기록에 더해져요');
      await li.locator('textarea').fill('아직. 새해에 시작하기로 했다.');
      await li.getByRole('button', {name:'저장'}).click();
      await expect(li.locator('.rr-answer')).toHaveText('아직. 새해에 시작하기로 했다.');
      expect(seen.diary).toHaveLength(1);
      expect(seen.diary[0].day).toBe('2026-12-04');
      expect(seen.diary[0].text).toMatch(/^여전히 몸이 무겁다[\s\S]*\n병원에는 다시 갔나요\? 아직\. 새해에 시작하기로 했다\.$/); // 원래 글은 그대로, 끝에 한 줄
      await page.reload(); await ready(page);
      await expect(li.locator('.rr-answer')).toHaveText('아직. 새해에 시작하기로 했다.');
      expect(seen.errors).toEqual([]);
    });

    test('빠진 것 물음의 답은 그날 기록에 글 안 사진이 있어도 끝에 더해지고, 있던 블록은 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', formatted:['2026-12-04']});
      await ready(page);
      const li = view(page).locator('[data-rr-asks] li').filter({hasText:'병원에는 다시 갔나요?'});
      await li.locator('[data-rr-answer]').click();
      await li.locator('textarea').fill('아직.');
      await li.getByRole('button', {name:'저장'}).click();
      await expect(li.locator('.rr-answer')).toHaveText('아직.');
      expect(seen.diary).toHaveLength(1);
      expect(seen.diary[0].text).toMatch(/\n\n병원에는 다시 갔나요\? 아직\.$/);
      const blocks = seen.diary[0].doc.doc.content;
      expect(blocks.filter(b => b.type === 'image')).toEqual([{type:'image', attrs:{src:'drive:fake_inline'}}]);
      expect(blocks.at(-1).content[0].text).toBe('병원에는 다시 갔나요? 아직.');
      expect(seen.errors).toEqual([]);
    });

    test('주: 짧은 모양(이레 사진 달력 → 하루하루 → 테마 → 움직인 줄 → 마디 셋까지 → 빠진 것 둘까지), [주|월]로 오간다', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13'});
      await ready(page);
      await expect(view(page).locator('[data-rr-unit]')).toHaveText(['주', '월']); // 단위 고르기는 주|월(요청 4878 사용자 결정)
      await expect(view(page).locator('[data-rr-name]')).toHaveText('12월 3주');
      await expect(view(page).locator('[data-rr-day]')).toHaveCount(7);
      expect(await sections(page)).toEqual(['calendar', 'days', 'themes', 'lanes', 'foot']);
      const tops = await view(page).locator('[data-rr-day]').evaluateAll(els => [...new Set(els.map(e => Math.round(e.getBoundingClientRect().top)))]);
      expect(tops).toHaveLength(1); // 이레가 한 줄
      await noOverflow(page);
      await view(page).locator('[data-rr-unit="month"]').click();
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월');
      await ready(page);
      await view(page).locator('[data-rr-unit="week"]').click();
      await expect(view(page).locator('[data-rr-name]')).toHaveText('12월 3주');
      await ready(page);
      expect(seen.ai.map(b => `${b.unit}.${b.from}`)).toEqual(['week.2026-12-13', 'month.2026-12-01']); // 주는 저장된 것을 다시 연다
      expect(seen.errors).toEqual([]);
    });

    test('주: 다음 주에 잡힌 투표까지 그림이 늘어나고, 날짜 글자가 잘리거나 겹치지 않는다', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13', now:'2026-12-20T03:00:00Z', soon:true});
      await ready(page);
      const box = view(page).locator('[data-rr-lanes]');
      await expect(box.locator('h2')).toHaveText('세 곳 모두 투표를 앞두고 있다');
      await expect(box.locator('.rr-lane-head > span')).toHaveText(['21일 투표', '21~22일 투표', '21~23일 투표']);
      await expect(box.locator('.rr-d')).toHaveText(['21', '21–22', '21–23']);
      await expect(box.locator('.rr-track .rr-m.rr-plan')).toHaveCount(3); await expect(box.locator('.rr-track .rr-m:not(.rr-plan)')).toHaveCount(0);
      await expect(box.locator('.rr-why')).toHaveText('12월 13일부터 12월 19일까지(그림은 12월 13일~12월 23일) · 세로 점선이 오늘');
      await expect(box).not.toContainText('마무리');
      // 글자는 그림 칸 안에, 오늘 점선(그림에 하나)은 표시보다 왼쪽(20일)에
      await expect(box.locator('.rr-now')).toHaveCount(1); await expect(box.locator('.rr-now b')).toHaveText('오늘');
      const now = await box.locator('.rr-now').boundingBox(), list = await box.locator('.rr-lane-box ul').boundingBox();
      expect(now.y).toBeLessThan(list.y); expect(now.y + now.height).toBeGreaterThanOrEqual(list.y + list.height - 1); // 그림 위에서 아래까지 한 줄
      for (const row of await box.locator('.rr-track').all()) {
        const [track, day, mark] = await Promise.all([row, row.locator('.rr-d'), row.locator('.rr-m')].map(x => x.boundingBox()));
        expect(day.x).toBeGreaterThanOrEqual(track.x - 1); expect(day.x + day.width).toBeLessThanOrEqual(track.x + track.width + 1);
        expect(mark.x + mark.width).toBeLessThanOrEqual(track.x + track.width + 1); expect(now.x).toBeLessThan(Math.min(mark.x, day.x));
      }
      await noOverflow(page);
      await page.reload(); await ready(page);
      await expect(box.locator('.rr-why')).toHaveText('12월 13일부터 12월 19일까지(그림은 12월 13일~12월 23일) · 세로 점선이 오늘'); // 저장된 것도 같은 모양
      expect(seen.ai).toHaveLength(1);
      expect(seen.errors).toEqual([]);
    });

    test('‹ 지난달 · 다음 달은 이번 달까지', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      await expect(view(page).locator('[data-rr-go="1"]')).toBeDisabled();
      await view(page).locator('[data-rr-go="-1"]').click();
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 11월');
      await expect.poll(() => seen.ai.at(-1)?.from, MADE).toBe('2026-11-01');
      await expect(page).toHaveURL(/rp=month\.2026-11-01/);
      expect(seen.errors).toEqual([]);
    });

    test('확정 시안: [다시 만들기]는 테마 기사 아래, 사진 설명은 작은 회색, 초안 표시는 마무리·바탕과 다른 색', async ({page}) => {
      await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      await expect(view(page).locator('.rr-themes [data-rr-again]')).toHaveCount(1);
      await expect(view(page).locator('.rr-themes [data-rr-status]')).toHaveCount(1);
      await expect(view(page).locator('.rr-foot [data-rr-again]')).toHaveCount(0);
      const look = loc => loc.first().evaluate(e => { const s = getComputedStyle(e); return {size:s.fontSize, color:s.color, back:s.backgroundColor}; });
      const why = await look(view(page).locator('.rr-why'));
      for (const caption of ['.rr-art figcaption', '.rr-foods figcaption']) expect(await look(view(page).locator(caption))).toMatchObject({size:'13px', color:why.color});
      const tag = await look(view(page).locator('.rr-tag:not(.is-done)'));
      expect(tag.color).not.toBe(why.color);
      const [r, g, b] = tag.color.match(/\d+/g).map(Number); expect(r).toBeGreaterThan(g); expect(g).toBeGreaterThan(b); // 주황 계열
    });

    test('사진 고르기 창을 연 채 뒤로가기: 창만 닫히고 돌아보기에 남는다', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:''});
      await page.evaluate(async () => { const {openReview} = await import(new URL('review-open.js', location.href).href); await openReview('month', '2026-12-01'); });
      await ready(page);
      const modal = page.locator('#reviewPhotoModal'), day = view(page).locator('[data-rr-day="2026-12-13"]');
      await day.click();
      const rep = view(page).locator('[data-rr-rep="2026-12-13"]');
      await rep.click();
      await expect(modal.locator('[data-rrp-ref]')).not.toHaveCount(0);
      await page.goBack();
      await expect(modal).toBeHidden();
      expect(await current(page)).toBe('review');
      await expect(view(page).locator('[data-rr-day-panel="2026-12-13"]')).toBeVisible();
      // 닫기·고르기로 닫은 뒤의 뒤로가기 한 번은 들어온 자리(홈)
      await rep.click(); await modal.locator('[data-rrp-close]').click(); await expect(modal).toBeHidden();
      await rep.click(); await modal.locator('[data-rrp-ref]').first().click(); await expect(modal).toBeHidden();
      await expect.poll(() => page.evaluate(() => history.state?.kptuOverlay || '')).toBe('');
      await page.goBack();
      await expect.poll(() => current(page)).toBe('home');
      expect(seen.errors).toEqual([]);
    });
  });
}

// 요청 4878 검증 지적: 기다리는 동안(AI 다시 쓰기·저장) 사람이 고친 글이 옛 값으로 덮이지 않는다. 다시 쓰는 덩어리만 잠긴다.
test.describe('기다리는 동안 고친 글', () => {
  test.use({viewport:{width:1280, height:900}});
  const gate = () => { let open; const wait = new Promise(r => { open = r; }); return {wait, open}; };
  const setup = async page => {
    const got = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const arts = view(page).locator('[data-rr-theme]'), menu = id => page.locator(`#rowMenu [data-row-item="${id}"]`);
    const paras = i => arts.nth(i).locator('p[data-rr-edit]');
    const askRewrite = async (opener) => { await opener.click(); await menu('ai').click(); await page.locator('#kptuAskField').fill('더 짧게'); await page.locator('#kptuAskField').press('Enter'); };
    const paraMenu = i => arts.nth(i).locator('div.rr-block [data-rr-menu]').first();
    const write = async (where, text) => { await where.click(); const box = where.locator('textarea'); await box.fill(text); await box.evaluate(e => e.blur()); };
    const saved = text => expect.poll(() => got.seen.patches.at(-1).raw_text.includes(text)).toBe(true);
    return {...got, arts, menu, paras, askRewrite, paraMenu, write, saved};
  };

  test('문단 다시 쓰기 중: 그 덩어리만 잠기고, 다른 덩어리에 쓰던 칸·제목은 그대로, 그 문단만 바뀐다', async ({page}) => {
    const {seen, state, arts, paras, askRewrite, paraMenu, write, saved} = await setup(page);
    const before = await paras(0).allTextContents(), titles = await arts.locator('h2').allTextContents(), g = gate();
    state.hold = g.wait;
    await askRewrite(paraMenu(0));
    await expect.poll(() => seen.ai.length, MADE).toBe(2);
    const art = arts.first();
    await expect(art).toHaveClass(/is-writing/); await expect(art.locator('.rr-writing')).toHaveText('다시 쓰는 중이에요');
    for (const b of await art.locator('[data-rr-menu], [data-rr-add-text], [data-rr-add-photo]').all()) await expect(b).toBeDisabled();
    await expect(view(page).locator('[data-rr-again]')).toBeDisabled();
    await paras(0).first().click(); await art.locator('h2').click();
    await expect(art.locator('textarea')).toHaveCount(0);
    await art.locator('h2').focus(); await page.keyboard.press('Alt+ArrowDown');
    await expect(arts.locator('h2')).toHaveText(titles);
    // 다른 곳은 고칠 수 있다. 다시 그려도(다른 덩어리의 문단 빼기) 잠금 표시는 남는다
    await write(view(page).locator('[data-rr-sub]'), '기다리며 쓴 부제'); await saved('기다리며 쓴 부제');
    await write(paras(1).first(), '기다리며 고친 문단.'); await saved('기다리며 고친 문단.');
    await view(page).locator('[data-rr-add-theme]').click();
    await arts.last().locator('h2 textarea').fill('새 테마'); await arts.last().locator('h2 textarea').evaluate(e => e.blur()); await saved('새 테마');
    await expect(art).toHaveClass(/is-writing/); await expect(art.locator('.rr-writing')).toHaveText('다시 쓰는 중이에요');
    // 결과가 올 때 열어 둔 수정 칸은 그대로
    await paras(2).first().click(); const box = paras(2).first().locator('textarea'); await box.fill('아직 쓰는 중인 글');
    g.open(); state.hold = null;
    await expect(art).not.toHaveClass(/is-writing/);
    await expect(paras(0).first()).not.toHaveText(before[0]);
    expect(await paras(0).allTextContents()).toEqual([expect.any(String), ...before.slice(1)]);
    await expect(box).toBeFocused(); await expect(box).toHaveValue('아직 쓰는 중인 글');
    await box.evaluate(e => e.blur()); await saved('아직 쓰는 중인 글');
    await expect(view(page).locator('[data-rr-again]')).toBeEnabled();
    await page.reload(); await ready(page);
    await expect(view(page).locator('[data-rr-sub]')).toHaveText('기다리며 쓴 부제');
    await expect(paras(1).first()).toHaveText('기다리며 고친 문단.');
    await expect(paras(2).first()).toHaveText('아직 쓰는 중인 글');
    expect(seen.errors).toEqual([]);
  });

  test('수정 칸을 열어 둔 채 다시 쓰기: 쓰던 글을 먼저 저장하고 남긴다. 실패하면 잠금이 풀린다', async ({page}) => {
    const {seen, state, arts, paras, askRewrite, paraMenu, saved} = await setup(page);
    await arts.first().locator('[data-rr-add-text]').click(); // 새 문단을 쓰던 칸을 열어 둔 채
    await arts.first().locator('textarea').fill('열어 둔 채 쓴 글.');
    await askRewrite(paraMenu(0));
    await expect(arts.first()).not.toHaveClass(/is-writing/);
    await expect.poll(() => seen.ai.length, MADE).toBe(2);
    expect(seen.ai.at(-1).rewrite.text).toContain('열어 둔 채 쓴 글.');
    await expect(paras(0).last()).toHaveText('열어 둔 채 쓴 글.'); await saved('열어 둔 채 쓴 글.');
    const kept = await paras(0).allTextContents(), g = gate();
    state.hold = g.wait; state.ai = 'down';
    await askRewrite(paraMenu(0));
    await expect(arts.first()).toHaveClass(/is-writing/);
    g.open(); state.hold = null;
    await expect(arts.first()).not.toHaveClass(/is-writing/);
    await expect(paraMenu(0)).toBeEnabled(); await expect(view(page).locator('[data-rr-again]')).toBeEnabled();
    expect(await paras(0).allTextContents()).toEqual(kept);
    expect(seen.errors).toEqual([]);
  });

  for (const back of [true, false]) test(`다시 쓰는 중 다른 기간으로: ${back ? '돌아와도 잠겨 있고 결과가 들어온다' : '떠나 있는 동안 끝나도 그 달에 저장된다'}`, async ({page}) => {
    const {seen, state, arts, askRewrite} = await setup(page);
    const head = arts.first().locator('h2'), g = gate();
    state.hold = g.wait;
    await askRewrite(arts.first().locator('.rr-art-head [data-rr-menu]'));
    await expect.poll(() => seen.ai.length, MADE).toBe(2);
    state.hold = null;
    await view(page).locator('[data-rr-go="-1"]').click();
    await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 11월'); await ready(page);
    if (back) {
      await view(page).locator('[data-rr-go="1"]').click();
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월'); await ready(page);
      await expect(arts.first()).toHaveClass(/is-writing/);
      await expect(view(page).locator('[data-rr-again]')).toBeDisabled();
      g.open();
      await expect(head).toHaveText('산에 오른 날');
    } else {
      g.open();
      await expect.poll(() => seen.patches.some(p => p.metadata.review.from === '2026-12-01' && p.raw_text?.includes('산에 오른 날'))).toBe(true);
      await view(page).locator('[data-rr-go="1"]').click();
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월'); await ready(page);
      await expect(head).toHaveText('산에 오른 날');
    }
    await expect(arts.first()).not.toHaveClass(/is-writing/);
    expect(seen.errors).toEqual([]);
  });

  test('답 저장이 가는 동안 고친 문단은 답이 돌아와도 남는다', async ({page}) => {
    const {seen, paras, write, saved} = await setup(page);
    const g = gate(); let held = 0;
    await page.route(`${SB}/rest/v1/app_notes**`, async r => {
      const body = r.request().method() === 'PATCH' ? r.request().postDataJSON() : null;
      if (!held && Object.keys(body?.metadata?.review?.report?.edits || {}).some(k => k.startsWith('a:'))) { held = 1; await g.wait; }
      return r.fallback();
    });
    const li = view(page).locator('[data-rr-asks] li').filter({hasText:'병원에는 다시 갔나요?'});
    await li.locator('[data-rr-answer]').click();
    await li.locator('textarea').fill('좋았다');
    await li.getByRole('button', {name:'저장'}).click();
    await expect.poll(() => held).toBe(1);
    await write(paras(1).first(), '답을 보내며 고친 문단.');
    g.open();
    await expect(view(page).locator('.rr-answer')).toHaveText('좋았다');
    await expect(paras(1).first()).toHaveText('답을 보내며 고친 문단.');
    await saved('답을 보내며 고친 문단.');
    expect(seen.errors).toEqual([]);
  });

  test('다른 기간으로 옮긴 뒤 누른 [되돌리기]는 고쳤던 그 달을 되돌린다', async ({page}) => {
    const {seen, write, saved} = await setup(page);
    await write(view(page).locator('[data-rr-title]'), '되돌릴 제목'); await saved('되돌릴 제목');
    await view(page).locator('[data-rr-go="-1"]').click();
    await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 11월'); await ready(page);
    const n = seen.patches.length;
    await page.keyboard.press('Control+z'); // 알림은 그사이 사라질 수 있다
    await expect.poll(() => seen.patches.length).toBeGreaterThan(n);
    expect(seen.patches.at(-1).metadata.review.from).toBe('2026-12-01');
    expect(seen.patches.at(-1).metadata.review.report.edits.title).toBeUndefined();
    expect(seen.errors).toEqual([]);
  });

  test('다시 쓰는 중에 거절된 [되돌리기]는 기록이 남아, 끝난 뒤 다시 되돌릴 수 있다', async ({page}) => {
    const {seen, state, arts, paras, askRewrite, paraMenu, write, saved} = await setup(page);
    const before = await paras(0).first().textContent(), g = gate();
    await write(paras(0).first(), '되돌릴 문단.'); await saved('되돌릴 문단.');
    state.hold = g.wait; state.ai = 'down';
    await askRewrite(arts.first().locator('.rr-art-head [data-rr-menu]'));
    await expect(arts.first()).toHaveClass(/is-writing/);
    await page.keyboard.press('Control+z');
    // 알림은 2초면 사라진다: 글과 [되돌리기]를 한 번에 본다
    await expect(page.locator('.kptu-notice').filter({hasText:'다시 쓰는 중이라 되돌리지 않았어요.'}).locator('.kptu-notice-undo')).toHaveCount(1);
    await expect(paras(0).first()).toHaveText('되돌릴 문단.');
    g.open(); state.hold = null;
    await expect(arts.first()).not.toHaveClass(/is-writing/);
    await page.keyboard.press('Control+z');
    await expect(paras(0).first()).toHaveText(before);
    await expect.poll(() => seen.patches.at(-1).metadata.review.report.edits).toEqual({});
    expect(seen.errors).toEqual([]);
  });

  // 새 알림은 저장이 끝나야 뜬다: 그사이 앞 일의 [되돌리기]가 남아 있으면 방금 한 것까지 옛 값으로 덮인다(반복 시험에서 고친 곳이 하나 모자랐던 까닭).
  test('저장이 가는 동안에는 앞 알림의 [되돌리기]를 누를 수 없고, 새 [되돌리기]는 방금 한 일만 되돌린다', async ({page}) => {
    const {seen, menu} = await setup(page);
    const g = gate(), hero = view(page).locator('.rr-hero [data-rr-photo]'), dots = view(page).locator('[data-rr-menu="p:hero"]'), undo = page.locator('.kptu-notice-undo');
    await dots.click(); await menu('other').click(); await page.locator('#reviewPhotoModal [data-rrp-ref$="red_1"]').click();
    await expect(undo).toBeVisible();
    await page.route(`${SB}/rest/v1/app_notes**`, async r => {
      if (r.request().method() === 'PATCH' && r.request().postDataJSON().metadata?.review?.report?.edits?.['p:hero'] === '') await g.wait;
      return r.fallback();
    });
    await undo.hover(); // 앞 알림의 2초를 다시 재게 해 두고 누른다
    await dots.click(); await menu('drop').click();
    await expect(hero).toHaveCount(0);
    expect(await undo.count()).toBe(0); // 기다리면 2초 뒤 저절로 사라지므로 지금 바로 센다
    g.open();
    await undo.click();
    await expect(hero).toHaveAttribute('data-rr-photo', /red_1$/);
    await expect.poll(() => seen.patches.at(-1).metadata.review.report.edits['p:hero']?.ref).toMatch(/red_1$/);
    expect(seen.errors).toEqual([]);
  });

  test('아주 어두운 사진 위에서도 ⋯ 초점 테두리가 보인다', async ({page}) => {
    await setup(page);
    const ink = await page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'var(--ds-photo-ink)'; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
    const hero = view(page).locator('.rr-hero .rr-on-photo');
    await hero.focus(); await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
    await expect(hero).toBeFocused();
    await expect(hero).toHaveCSS('outline-style', 'solid'); await expect(hero).toHaveCSS('outline-color', ink);
  });

  test('사진 위 ⋯ 점은 사진 위 글자색(마우스를 올려도)', async ({page}) => {
    await setup(page);
    const ink = await page.evaluate(() => { const i = document.createElement('i'); i.style.color = 'var(--ds-photo-ink)'; document.body.append(i); const c = getComputedStyle(i).color; i.remove(); return c; });
    for (const dot of await view(page).locator('.rr-on-photo > .more-dots').all()) await expect(dot).toHaveCSS('color', ink);
    const hero = view(page).locator('.rr-hero .rr-on-photo'), rest = await hero.evaluate(e => getComputedStyle(e).backgroundColor);
    await hero.hover();
    await expect(hero.locator('.more-dots')).toHaveCSS('color', ink);
    await expect(hero).toHaveCSS('background-color', rest);
  });
});

// 저장에 실패해도 손으로 쓴 글은 사라지지 않는다: 쓴 글이 든 칸이 [저장]·[취소]와 함께 남는다. 다른 곳에서 고친 것은 그대로.
for (const [name, use] of [['PC 1280', {viewport:{width:1280, height:900}}], ['폰 412', {viewport:{width:412, height:900}, hasTouch:true, isMobile:true}]]) test.describe(`저장 실패 · ${name}`, () => {
  test.use(use);
  const setup = async page => {
    const got = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const net = {down:false, failed:0};
    await page.route(`${SB}/rest/v1/app_notes**`, r => (net.down && r.request().method() === 'PATCH' ? (net.failed++, r.fulfill({status:500, json:{message:'x'}})) : r.fallback()));
    const arts = view(page).locator('[data-rr-theme]'), paras = i => arts.nth(i).locator('p[data-rr-edit]');
    const tap = async where => { await (use.hasTouch ? where.tap() : where.click()); };
    const write = async (where, text) => { await tap(where); const box = where.locator('textarea'); await box.fill(text); await box.evaluate(e => e.blur()); };
    const saved = text => expect.poll(() => got.seen.patches.at(-1)?.raw_text.includes(text)).toBe(true);
    const kept = view(page).locator('textarea.is-unsaved'), rows = view(page).locator('.rr-unsaved');
    const values = () => kept.evaluateAll(els => els.map(e => e.value).sort());
    return {...got, net, arts, paras, tap, write, saved, kept, rows, values};
  };

  test('제목·부제·테마 제목·문단·새 문단·짧은 글: 쓴 글이 칸에 남고, [저장]으로 다시 저장된다. 다른 고친 곳은 그대로', async ({page}) => {
    const {seen, net, arts, paras, tap, write, saved, kept, rows, values} = await setup(page);
    await write(paras(1).first(), '먼저 저장된 문단.'); await saved('먼저 저장된 문단.');
    const count = await paras(0).count(), tag = await arts.first().locator('.rr-tag').textContent();
    net.down = true;
    await write(view(page).locator('[data-rr-title]'), '남아야 할 제목');
    await expect(rows).toHaveCount(1); await expect(kept).toHaveValue('남아야 할 제목');
    await expect(page.locator('.kptu-notice')).toContainText(/저장|x/);
    await write(view(page).locator('[data-rr-sub]'), '남아야 할 부제'); await expect(rows).toHaveCount(2);
    await write(arts.first().locator('h2'), '남아야 할 테마 제목'); await expect(rows).toHaveCount(3);
    await write(paras(0).first(), '남아야 할 문단.'); await expect(rows).toHaveCount(4);
    await tap(arts.first().locator('[data-rr-add-text]'));
    const fresh = arts.first().locator('textarea:not(.is-unsaved)'); await fresh.fill('남아야 할 새 문단.'); await fresh.evaluate(e => e.blur()); await expect(rows).toHaveCount(5);
    await tap(view(page).locator('[data-rr-day="2026-12-13"]'));
    await write(view(page).locator('[data-rr-day-panel] [data-rr-edit="d:2026-12-13:w"]'), '남을 말'); await expect(rows).toHaveCount(6);
    const all = ['남아야 할 제목', '남아야 할 부제', '남아야 할 테마 제목', '남아야 할 문단.', '남아야 할 새 문단.', '남을 말'].sort();
    expect(await values()).toEqual(all);
    await expect(arts.first().locator('.rr-tag')).toHaveText(tag);
    await expect(paras(1).first()).toHaveText('먼저 저장된 문단.');
    // 다른 곳을 고쳐 화면이 다시 그려져도 남는다
    net.down = false;
    await tap(view(page).locator('.rr-hero .rr-menu')); await tap(page.locator('#rowMenu [data-row-item="drop"]'));
    await expect(view(page).locator('.rr-hero-ph')).toHaveCount(0);
    await expect(rows).toHaveCount(6); expect(await values()).toEqual(all);
    while (await rows.count()) { const n = await rows.count(); await tap(rows.first().getByRole('button', {name:'저장', exact:true})); await expect(rows).toHaveCount(n - 1); }
    for (const t of all) await expect.poll(() => seen.patches.some(x => x.raw_text?.includes(t) || JSON.stringify(x.metadata.review.report.edits).includes(t))).toBe(true);
    await page.reload(); await ready(page);
    await expect(view(page).locator('[data-rr-title]')).toHaveText('남아야 할 제목');
    await expect(view(page).locator('[data-rr-sub]')).toHaveText('남아야 할 부제');
    await expect(arts.first().locator('h2')).toHaveText('남아야 할 테마 제목');
    await expect(paras(0).first()).toHaveText('남아야 할 문단.');
    await expect(paras(0)).toHaveCount(count + 1); await expect(paras(0).last()).toHaveText('남아야 할 새 문단.');
    await expect(paras(1).first()).toHaveText('먼저 저장된 문단.');
    expect(seen.errors).toEqual([]);
  });

  test('새 테마 제목 저장 실패 → 남고 저장된다. [취소]는 저장돼 있는 글로. 다른 달에 다녀와도 남는다', async ({page}) => {
    const {seen, net, arts, paras, tap, write, saved, kept, rows} = await setup(page);
    const themes = await arts.count(), first = await paras(0).first().textContent();
    net.down = true;
    await tap(view(page).locator('[data-rr-add-theme]'));
    await expect.poll(() => net.failed).toBe(1);
    const box = arts.last().locator('h2 textarea'); await box.fill('남아야 할 새 테마'); await box.evaluate(e => e.blur());
    await expect(kept).toHaveValue('남아야 할 새 테마'); await expect(arts).toHaveCount(themes + 1);
    net.down = false;
    await tap(rows.getByRole('button', {name:'저장', exact:true})); await saved('남아야 할 새 테마'); await expect(rows).toHaveCount(0);
    net.down = true;
    await write(paras(0).first(), '다녀와도 남는 글.'); await expect(rows).toHaveCount(1);
    net.down = false; // 11월 보고서는 저장해야 만들어진다
    await tap(view(page).locator('[data-rr-go="-1"]')); await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 11월'); await ready(page);
    await expect(rows).toHaveCount(0);
    await tap(view(page).locator('[data-rr-go="1"]')); await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월'); await ready(page);
    await expect(kept).toHaveValue('다녀와도 남는 글.');
    await tap(rows.getByRole('button', {name:'취소', exact:true}));
    await expect(rows).toHaveCount(0); await expect(paras(0).first()).toHaveText(first);
    await expect(arts.last().locator('h2')).toHaveText('남아야 할 새 테마');
    expect(seen.errors).toEqual([]);
  });
});

// 요청 4878 검증 지적: 고침 하나가 어느 노트의 것이고 가는 중·됨·안 됨인지를 한 곳(app/review-edits.mjs)이 든다. 쓴 글은 칸을 연 노트에 저장되고, 말없이 사라지거나 다른 자리를 덮지 않는다.
for (const [name, use] of [['PC 1280', {viewport:{width:1280, height:900}}], ['폰 412', {viewport:{width:412, height:900}, hasTouch:true, isMobile:true}]]) test.describe(`쓴 글의 주인 · ${name}`, () => {
  test.use(use);
  const setup = async page => {
    const got = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const net = {down:false, failed:0, gate:null, held:0}; // down = 저장 실패, gate = 저장을 붙듦
    await page.route(`${SB}/rest/v1/app_notes**`, async r => {
      if (r.request().method() !== 'PATCH') return r.fallback();
      const {down, gate} = net; if (gate) { net.held++; await gate; }
      return down ? (net.failed++, r.fulfill({status:500, json:{message:'x'}})) : r.fallback();
    });
    const v = view(page), arts = v.locator('[data-rr-theme]'), title = v.locator('[data-rr-title]'), sub = v.locator('[data-rr-sub]'), paras = i => arts.nth(i).locator('p[data-rr-edit]');
    const tap = where => (use.hasTouch ? where.tap() : where.click());
    const fill = async (where, text) => { await tap(where); await where.locator('textarea').fill(text); };
    const write = async (where, text) => { await fill(where, text); await where.locator('textarea').press('Control+Enter'); };
    const edits = (from = '2026-12-01', kind = 'month') => got.state.notes.find(n => n.metadata?.review?.from === from && n.metadata.review.kind === kind)?.metadata.review.report?.edits;
    const hold = () => { let open; net.held = 0; net.gate = new Promise(r => { open = r; }); return () => { net.gate = null; open(); }; };
    const undo = page.locator('.kptu-notice-undo'), notice = page.locator('.kptu-notice'), rows = v.locator('.rr-unsaved'), kept = v.locator('textarea.is-unsaved');
    const named = text => expect(v.locator('[data-rr-name]')).toHaveText(text);
    const button = (row, text) => row.getByRole('button', {name:text, exact:true});
    const away = async () => { await tap(v.locator('[data-rr-go="-1"]')); await named('2026년 11월'); await ready(page); await tap(v.locator('[data-rr-go="1"]')); await named('2026년 12월'); await ready(page); };
    return {...got, net, v, arts, title, sub, paras, tap, fill, write, edits, hold, undo, notice, rows, kept, named, button, away};
  };

  test('주 보고서에서 쓰는 채로 뒤로가기: 그 주에 저장되고 달 보고서의 제목·문단은 그대로', async ({page}) => {
    const {seen, v, title, paras, tap, fill, write, edits, named} = await setup(page);
    await write(title, '달에 지은 제목'); await expect.poll(() => edits().title).toBe('달에 지은 제목');
    const before = await paras(0).first().textContent();
    const week = async () => { await tap(page.locator('[data-view="review"]:visible').first()); await expect(v.locator('[data-rr-name]')).not.toHaveText('2026년 12월', MADE); await ready(page); };
    await week();
    await fill(title, '주에 쓰던 제목'); await page.goBack(); await named('2026년 12월'); await ready(page);
    await expect(title).toHaveText('달에 지은 제목');
    const from = () => seen.patches.map(p => p.metadata.review).find(r => r.kind === 'week')?.from;
    await expect.poll(() => edits(from(), 'week')?.title).toBe('주에 쓰던 제목');
    await week(); await expect(title).toHaveText('주에 쓰던 제목');
    await fill(paras(0).first(), '주에 쓰던 문단.'); await page.goBack(); await named('2026년 12월'); await ready(page);
    await expect(paras(0).first()).toHaveText(before);
    await expect.poll(() => JSON.stringify(edits(from(), 'week'))).toContain('주에 쓰던 문단.');
    expect(edits()).toEqual({title:'달에 지은 제목'});
    expect(seen.errors).toEqual([]);
  });

  test('저장 안 된 글은 [다시 만들기]로 테마가 없어져도, 날을 접어도 보이고 [저장]·[취소]된다', async ({page}) => {
    const {seen, net, v, arts, paras, tap, write, edits, rows, kept, button, away} = await setup(page);
    net.down = true;
    await write(arts.first().locator('h2'), '못 저장한 테마 제목'); await write(paras(1).first(), '못 저장한 문단.');
    await tap(v.locator('[data-rr-day="2026-12-13"]')); await write(v.locator('[data-rr-day-panel] [data-rr-edit="d:2026-12-13:w"]'), '남은 말'); await expect(rows).toHaveCount(3);
    net.down = false;
    const values = () => kept.evaluateAll(els => els.map(e => e.value).sort()), all = ['남은 말', '못 저장한 문단.', '못 저장한 테마 제목'];
    const ids = await arts.evaluateAll(els => els.map(e => e.dataset.rrTheme)), made = v.locator('[data-rr-status]');
    await tap(v.locator('[data-rr-again]')); await expect(made).toHaveText('다시 쓰는 중이에요');
    await expect.poll(() => arts.evaluateAll(els => els[0]?.dataset.rrTheme), MADE).not.toBe(ids[0]); await expect(made).toHaveText('');
    expect(await values()).toEqual(all);
    await tap(v.locator('[data-rr-day="2026-12-13"]')); // 접으면 달력 아래에
    await expect(v.locator('[data-rr-days] textarea.is-unsaved')).toHaveValue('남은 말'); // 접으면 하루하루의 그날 자리에 expect(await values()).toEqual(all);
    await away(); expect(await values()).toEqual(all);
    await noOverflow(page);
    for (const text of ['못 저장한 테마 제목', '못 저장한 문단.']) {
      const row = arts.filter({has:page.locator('textarea.is-unsaved')}), at = await row.evaluateAll((els, t) => els.findIndex(e => [...e.querySelectorAll('textarea')].some(b => b.value === t)), text);
      await tap(button(row.nth(at).locator('.rr-unsaved'), '저장'));
      await expect.poll(() => JSON.stringify(edits())).toContain(text);
    }
    await expect(rows).toHaveCount(1);
    await tap(button(rows, '취소')); await expect(rows).toHaveCount(0); await expect(v.locator('[data-rr-lost]')).toHaveCount(0);
    await page.reload(); await ready(page);
    await expect(arts.locator('h2', {hasText:'못 저장한 테마 제목'})).toHaveCount(1); await expect(v.locator('p[data-rr-edit]', {hasText:'못 저장한 문단.'})).toHaveCount(1);
    expect(seen.errors).toEqual([]);
  });

  test('저장 못 한 새 테마의 제목: 다른 달에 다녀와도 남고, [저장]하면 테마가 된다', async ({page}) => {
    const {seen, net, v, arts, tap, edits, rows, kept, button, away} = await setup(page);
    const n = await arts.count();
    net.down = true;
    await tap(v.locator('[data-rr-add-theme]')); await expect.poll(() => net.failed).toBe(1);
    await arts.last().locator('h2 textarea').fill('새 테마에 쓴 글'); await arts.last().locator('h2 textarea').press('Control+Enter');
    await expect(rows).toHaveCount(1); net.down = false;
    await away();
    await expect(kept).toHaveValue('새 테마에 쓴 글'); await expect(arts).toHaveCount(n + 1);
    await tap(button(rows, '저장')); await expect(rows).toHaveCount(0);
    await expect.poll(() => Object.values(edits()).map(x => x.title)).toEqual(['새 테마에 쓴 글']);
    await page.reload(); await ready(page); await expect(arts.last().locator('h2')).toHaveText('새 테마에 쓴 글');
    expect(seen.errors).toEqual([]);
  });

  for (const same of [false, true]) test(`저장이 가는 중 Ctrl+Z는 방금 고친 것을 되돌린다: ${same ? '같은 칸' : '다른 칸'}`, async ({page}) => {
    const {seen, net, title, sub, write, edits, hold} = await setup(page);
    await write(title, '먼저 쓴 제목'); await expect.poll(() => edits().title).toBe('먼저 쓴 제목');
    const second = same ? title : sub, open = hold();
    await write(second, '방금 쓴 글'); await expect.poll(() => net.held).toBe(1);
    await page.keyboard.press('Control+z');
    await expect(second).toHaveText(same ? '먼저 쓴 제목' : '부제 쓰기'); // 저장을 기다리지 않는다
    const n = seen.patches.length; open();
    await expect.poll(() => seen.patches.length).toBe(n + 2);
    await expect.poll(() => edits()).toEqual({title:'먼저 쓴 제목'});
    await expect(title).toHaveText('먼저 쓴 제목');
    await page.keyboard.press('Control+z'); await expect.poll(() => edits()).toEqual({}); await expect(title).toHaveText('제목 짓기');
    expect(seen.errors).toEqual([]);
  });

  test('되돌리기 저장이 실패하면 화면은 서버 값 그대로, 그 되돌리기를 다시 할 수 있다', async ({page}) => {
    const {seen, net, title, write, edits, undo, notice} = await setup(page);
    await write(title, '옛 값'); await expect.poll(() => edits().title).toBe('옛 값');
    await write(title, '새 값'); await expect.poll(() => edits().title).toBe('새 값');
    net.down = true; await page.keyboard.press('Control+z');
    await expect(notice.filter({hasText:'되돌리지 못했어요'}).locator('.kptu-notice-undo')).toHaveCount(1);
    await expect(title).toHaveText('새 값'); expect(edits().title).toBe('새 값');
    net.down = false; await undo.click();
    await expect.poll(() => edits().title).toBe('옛 값'); await expect(title).toHaveText('옛 값');
    net.down = true; await page.keyboard.press('Control+z'); await expect(notice.filter({hasText:'되돌리지 못했어요'})).toBeVisible(); await expect(title).toHaveText('옛 값');
    net.down = false; await page.keyboard.press('Control+z'); await expect.poll(() => edits()).toEqual({});
    expect(seen.errors).toEqual([]);
  });

  test('글 칸을 고친 채 앞 알림의 [되돌리기]: 쓴 글은 저장되고 그 앞의 일이 되돌려진다. 같은 글이면 덮지 않고 알린다', async ({page}) => {
    const {seen, title, sub, tap, fill, write, edits, undo, notice} = await setup(page);
    await write(title, '되돌릴 제목'); await expect(undo).toBeVisible();
    await fill(sub, '열린 칸에 쓴 부제'); await tap(undo);
    await expect(title).toHaveText('제목 짓기'); await expect(sub).toHaveText('열린 칸에 쓴 부제');
    await expect.poll(() => edits()).toEqual({sub:'열린 칸에 쓴 부제'});
    await write(title, '하나'); await expect.poll(() => edits().title).toBe('하나'); await expect(undo).toBeVisible();
    await fill(title, '둘'); await tap(undo);
    await expect(notice).toContainText('그 뒤에 또 수정해서 되돌리지 않았어요');
    await expect(title).toHaveText('둘'); await expect.poll(() => edits().title).toBe('둘');
    await page.keyboard.press('Control+z'); await expect.poll(() => edits().title).toBe('하나');
    expect(seen.errors).toEqual([]);
  });

  // 서버는 저장했는데 답도, 바로 뒤의 다시 읽기도 못 받는다.
  const loseReplies = async (page, state) => {
    const net = {lost:0, unread:0};
    await page.route(`${SB}/rest/v1/app_notes**`, async r => {
      const req = r.request();
      if (req.method() === 'GET' && net.unread) { net.unread--; return r.abort('internetdisconnected'); }
      if (req.method() !== 'PATCH' || !net.lost) return r.fallback();
      net.lost--; net.unread = 1;
      const row = state.notes.find(n => `eq.${n.id}` === new URL(req.url()).searchParams.get('id'));
      Object.assign(row, req.postDataJSON(), {updated_at:new Date(Date.parse(row.updated_at) + 1000).toISOString()});
      return r.abort('internetdisconnected');
    });
    return net;
  };
  const texts = async where => (await where.allTextContents());

  for (const fresh of [true, false]) test(`저장됐는데 답을 못 받은 ${fresh ? '새 문단' : '고친 문단'}: 다른 것이 저장되면 '저장 안 됨'이 걷히고, 서버에 한 번만`, async ({page}) => {
    const {state, v, arts, paras, tap, write, edits, rows, kept} = await setup(page);
    const net = await loseReplies(page, state), id = await arts.first().getAttribute('data-rr-theme');
    const server = () => (edits()[`t:${id}`]?.body || []).filter(b => b.t === 'text').map(b => b.text);
    const add = async text => { await tap(arts.first().locator('[data-rr-add-text]')); const box = arts.first().locator('textarea:not(.is-unsaved)'); await box.fill(text); await box.press('Control+Enter'); };
    net.lost = 1;
    if (fresh) await add('답을 잃은 글'); else await write(paras(0).first(), '답을 잃은 글');
    await expect(rows).toHaveCount(1); await expect(kept).toHaveValue('답을 잃은 글');
    await add('다른 새 글');
    await expect.poll(server).toContain('다른 새 글');
    await expect(rows).toHaveCount(0); await expect(v.locator('textarea')).toHaveCount(0);
    const want = server();
    expect(want.filter(t => t === '답을 잃은 글')).toHaveLength(1);
    await expect.poll(() => texts(paras(0))).toEqual(want);
    await page.reload(); await ready(page);
    expect(await texts(paras(0))).toEqual(want);
  });

  test('답을 못 받은 제목: 다른 달에 다녀오면 저장된 것으로 보인다', async ({page}) => {
    const {state, title, write, rows, away} = await setup(page);
    const net = await loseReplies(page, state);
    net.lost = 1; await write(title, '답을 잃은 제목'); await expect(rows).toHaveCount(1);
    await away();
    await expect(rows).toHaveCount(0); await expect(title).toHaveText('답을 잃은 제목');
  });

  test('정말 같은 글을 두 문단에 쓰면 지우지 않는다: 저장 못 한 것은 칸에 남고 [저장]하면 둘 다', async ({page}) => {
    const {net, v, arts, paras, tap, write, edits, rows, kept, button} = await setup(page);
    const id = await arts.first().getAttribute('data-rr-theme');
    const server = () => (edits()?.[`t:${id}`]?.body || []).filter(b => b.text === '같은 글').length;
    const add = async text => { await tap(arts.first().locator('[data-rr-add-text]')); const box = arts.first().locator('textarea:not(.is-unsaved)'); await box.fill(text); await box.press('Control+Enter'); };
    net.down = true; await add('같은 글'); await expect(rows).toHaveCount(1); net.down = false;
    await write(paras(0).first(), '같은 글'); await expect.poll(server).toBe(1);
    await expect(rows).toHaveCount(1); await expect(kept).toHaveValue('같은 글');
    await tap(button(rows, '저장')); await expect.poll(server).toBe(2);
    await expect(rows).toHaveCount(0); await expect(v.locator('p[data-rr-edit]', {hasText:'같은 글'})).toHaveCount(2);
  });

  test('저장 안 된 새 문단 둘 중 뒤의 것부터 [저장]해도 화면과 서버의 차례가 같다', async ({page}) => {
    const {seen, net, v, arts, paras, tap, edits, rows, button} = await setup(page);
    const id = await arts.first().getAttribute('data-rr-theme'), before = await texts(paras(0));
    const server = () => (edits()?.[`t:${id}`]?.body || []).filter(b => b.t === 'text').map(b => b.text);
    const shown = () => arts.first().locator('.rr-art-body > .rr-block > p').evaluateAll(els => els.map(p => p.querySelector('textarea')?.value ?? p.textContent));
    const add = async text => { await tap(arts.first().locator('[data-rr-add-text]')); const box = arts.first().locator('textarea:not(.is-unsaved)'); await box.fill(text); await box.press('Control+Enter'); };
    net.down = true; await add('새 문단 가'); await expect(rows).toHaveCount(1); await add('새 문단 나'); await expect(rows).toHaveCount(2); net.down = false;
    const all = [...before, '새 문단 가', '새 문단 나'];
    expect(await shown()).toEqual(all);
    await tap(button(rows.nth(1), '저장')); await expect.poll(server).toEqual([...before, '새 문단 나']);
    await expect(rows).toHaveCount(1); await expect.poll(shown).toEqual(all);
    await tap(button(rows, '저장')); await expect.poll(server).toEqual(all);
    await expect(rows).toHaveCount(0); await expect.poll(shown).toEqual(all);
    await page.reload(); await ready(page);
    expect(await shown()).toEqual(all);
    expect(seen.errors).toEqual([]);
    await expect(v.locator('textarea')).toHaveCount(0);
  });

  test('앞 달이 뜨기 전에는 [다시 만들기]가 꺼져 있고, 다 뜨면 주소와 화면이 같은 달', async ({page}) => {
    const {seen, v, tap, named, away} = await setup(page);
    await away(); // 11월 보고서를 만들어 둔다
    let release; const hold = new Promise(r => { release = r; });
    await page.route(`${SB}/rest/v1/app_notes**`, async r => { if (r.request().method() === 'GET' && r.request().url().includes('eq.2026-11-01')) await hold; await r.fallback(); });
    const n = seen.ai.length;
    await tap(v.locator('[data-rr-go="-1"]'));
    await expect.poll(() => page.url()).toContain('rp=month.2026-11-01');
    await expect(v.locator('[data-rr-again]')).toBeDisabled();
    await v.locator('[data-rr-again]').click({force:true});
    release();
    await named('2026년 11월'); await ready(page);
    await expect(v.locator('[data-rr-again]')).toBeEnabled();
    expect(seen.ai.length).toBe(n);
    expect(seen.errors).toEqual([]);
  });

  test('꺼진 [저장]·[취소]는 켜진 것과 구별된다(밝은·어두운 화면)', async ({page}) => {
    const {state, net, v, title, tap, write, rows, button} = await setup(page);
    net.down = true; await write(title, '남은 제목'); await write(v.locator('[data-rr-theme] p[data-rr-edit]').first(), '남은 문단'); await expect(rows).toHaveCount(2); net.down = false;
    const look = b => b.evaluate(e => { const s = getComputedStyle(e); return {color:s.color, opacity:Number(s.opacity)}; });
    const para = v.locator('.rr-art .rr-unsaved');
    for (const scheme of ['light', 'dark']) {
      await page.emulateMedia({colorScheme:scheme});
      await page.evaluate(t => { document.documentElement.dataset.theme = t; }, scheme);
      const on = await look(button(para, '저장'));
      let go; state.hold = new Promise(r => { go = r; });
      await tap(v.locator('[data-rr-again]')); await expect(button(para, '저장')).toBeDisabled();
      const off = await look(button(para, '저장'));
      expect(on.opacity).toBe(1); expect(off.opacity).toBeLessThanOrEqual(.5); expect(off.color).not.toBe(on.color);
      go(); state.hold = null; await expect(v.locator('[data-rr-again]')).toBeEnabled(MADE);
    }
  });

  test('글 칸을 연 채 [다시 만들기]: 그 저장이 끝난 뒤 만들고, 쓴 글이 남는다', async ({page}) => {
    const {seen, net, v, title, tap, fill, edits, hold} = await setup(page);
    const open = hold(), n = seen.ai.length;
    await fill(title, '만들기 직전 제목'); await tap(v.locator('[data-rr-again]'));
    await expect(v.locator('[data-rr-status]')).toHaveText('다시 쓰는 중이에요'); await expect.poll(() => net.held).toBe(1);
    open();
    await expect.poll(() => seen.ai.length, MADE).toBe(n + 1);
    await expect(v.locator('[data-rr-status]')).toHaveText('', MADE); await expect(v.locator('[data-rr-again]')).toBeEnabled();
    await expect(title).toHaveText('만들기 직전 제목'); expect(edits().title).toBe('만들기 직전 제목');
    expect(seen.errors).toEqual([]);
  });

  test('다시 만들기·위치 맞추기 중에는 저장 안 된 글의 [저장]·[취소]가 꺼져 보인다', async ({page}) => {
    const {seen, state, net, v, title, tap, write, edits, rows, button} = await setup(page);
    net.down = true; await write(title, '남은 제목'); await expect(rows).toHaveCount(1); net.down = false;
    const both = async on => { for (const t of ['저장', '취소']) await (on ? expect(button(rows, t)).toBeEnabled() : expect(button(rows, t)).toBeDisabled()); };
    await both(true);
    let go; state.hold = new Promise(r => { go = r; });
    await tap(v.locator('[data-rr-again]')); await both(false);
    go(); state.hold = null; await expect(v.locator('[data-rr-again]')).toBeEnabled(MADE); await both(true);
    const adjust = async () => { await tap(v.locator('.rr-hero .rr-menu')); await tap(page.locator('#rowMenu [data-row-item="frame"]')); await expect(v.locator('.rr-adjust')).toBeVisible(); };
    await adjust(); await both(false);
    await v.locator('.rr-adjust [data-a="cancel"]').click(); await both(true);
    await tap(button(rows, '저장')); await expect.poll(() => edits().title).toBe('남은 제목');
    expect(seen.errors).toEqual([]);
  });

  test('위치 맞추기 중 메뉴로 다른 화면에 가면 맞추기 판이 남지 않는다', async ({page}) => {
    const {seen, v, tap} = await setup(page);
    await tap(v.locator('.rr-hero .rr-menu')); await tap(page.locator('#rowMenu [data-row-item="frame"]')); await expect(v.locator('.rr-adjust')).toBeVisible();
    const next = use.hasTouch ? 'calendar' : 'tasks'; await tap(page.locator(`[data-view="${next}"]:visible`).first());
    await expect.poll(() => current(page)).toBe(next); await expect(page.locator('.rr-adjust')).toHaveCount(0); await expect(page.locator('.is-adjusting')).toHaveCount(0);
    await page.goBack(); await expect.poll(() => current(page)).toBe('review'); await ready(page);
    await expect(v.locator('.rr-adjust')).toHaveCount(0);
    expect(seen.errors).toEqual([]);
  });

  test('쓰는 채 다른 화면으로·기간을 빠르게 넘기기·쓰던 답: 쓴 글은 제 노트에 남는다', async ({page}) => {
    const {seen, v, title, sub, tap, fill, edits, named} = await setup(page);
    await fill(title, '넘기며 쓴 제목');
    await v.locator('[data-rr-go="-1"]').evaluate(b => { b.click(); b.click(); }); // 11월을 읽기 전에 또
    await named('2026년 10월'); await ready(page);
    await expect.poll(() => edits().title).toBe('넘기며 쓴 제목'); expect(edits('2026-10-01')).toEqual({}); await expect(title).toHaveText('제목 짓기');
    await tap(v.locator('[data-rr-go="1"]')); await named('2026년 11월'); await ready(page); await expect(title).toHaveText('제목 짓기');
    await tap(v.locator('[data-rr-go="1"]')); await named('2026년 12월'); await ready(page); await expect(title).toHaveText('넘기며 쓴 제목');
    const li = v.locator('[data-rr-asks] li').filter({hasText:'병원에는 다시 갔나요?'});
    await tap(li.locator('[data-rr-answer]')); await li.locator('textarea').fill('쓰던 답');
    await fill(sub, '떠나며 쓴 부제');
    await page.evaluate(() => window.KPTURouter.go('calendar')); await expect.poll(() => edits().sub).toBe('떠나며 쓴 부제');
    await page.goBack(); await expect.poll(() => current(page)).toBe('review'); await ready(page);
    await expect(sub).toHaveText('떠나며 쓴 부제'); await expect(li.locator('textarea')).toHaveValue('쓰던 답');
    await tap(v.locator('.rr-hero .rr-menu')); await tap(page.locator('#rowMenu [data-row-item="drop"]')); await expect(v.locator('.rr-hero-ph')).toHaveCount(0);
    await expect(li.locator('textarea')).toHaveValue('쓰던 답');
    expect(seen.errors).toEqual([]);
  });
});

// 사용자 지적(2026-12-22 "주간 돌아보기 날짜 클릭했는데 사진이 안보이네?"): 펼침 칸을 그릴 때 달력 칸·기사에 붙어 있던 그림을 가져가지 않는다.
test.describe('그날을 펼쳐도 다른 칸의 사진은 그대로', () => {
  test.use({viewport:{width:412, height:900}, hasTouch:true});
  for (const [name, query] of [['월', 'month.2026-12-01'], ['주', 'week.2026-12-13']]) test(`${name}: 펼치고 접고 다시 눌러도 달력·표지·기사 사진이 남는다`, async ({page}) => {
    const {seen} = await openReviewHome(page, {query:`?view=review&rp=${query}`});
    await ready(page);
    const panel = view(page).locator('[data-rr-day-panel]');
    const empty = () => view(page).locator('[data-rr-photo]').evaluateAll(els => els.filter(e => !e.querySelector(':scope > .diary-photo')).map(e => `${e.closest('.rr-strip') ? '펼침' : e.closest('.rr-day') ? '달력' : '기사'} ${e.dataset.rrPhoto.split(':').at(-1)}`));
    const all = () => expect.poll(empty).toEqual([]);
    await all();
    const days = await view(page).locator('.rr-day.has-ph').evaluateAll(els => els.map(e => e.dataset.rrDay));
    expect(days.length).toBeGreaterThan(1);
    const press = async day => { await view(page).locator(`[data-rr-day="${day}"]`).click(); await expect(panel.locator('[aria-busy="true"]')).toHaveCount(0); };
    for (const day of [days[0], days[0], days[1], days[0]]) { // 펼침 → 접기 → 다른 날 → 다시
      await press(day);
      if (await panel.count()) await expect(panel.locator('.rr-strip [data-rr-photo] > .diary-photo')).not.toHaveCount(0);
      await all();
    }
    await panel.locator('[data-rr-day-close]').click(); await expect(panel).toHaveCount(0);
    await all();
    expect(seen.errors).toEqual([]);
  });

  test('사진을 못 받으면 칸에 ↻: 큰 사진 칸은 눌러 다시 받고, 달력 칸은 표시만', async ({page}) => {
    let down = true;
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', beforeLoad:async () => {
      await page.route(`${SB}/functions/v1/basket-files?**`, r => (down && new URL(r.request().url()).searchParams.get('action') === 'photo' ? r.fulfill({status:500, json:{error:'x'}}) : r.fallback()));
    }});
    await ready(page);
    const hero = view(page).locator('.rr-hero [data-rr-photo]');
    await expect(hero.locator('[data-img-retry]')).toBeVisible({timeout:20000});
    const cell = view(page).locator('.rr-day.has-ph').first();
    await cell.scrollIntoViewIfNeeded(); // 달력 칸 그림은 가까이 왔을 때 받는다
    await expect(cell.locator('[data-img-retry].is-passive')).toBeVisible();
    down = false;
    await hero.locator('[data-img-retry]').click();
    await expect(hero.locator('[data-img-state="shown"]')).toHaveCount(1);
    await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0); // ↻는 크게 보기를 열지 않는다
    expect(seen.errors).toEqual([]);
  });
});

// 요청 4878 사용자 결정(2026-12-22 "그날 찍은 사진이 모두 나오게"): 펼침 칸 = 하루 기록 사진 + 원드라이브 그날 사진 전부 + 폰 앱은 폰 사진첩.
test.describe('그날 찍은 사진 모두', () => {
  test.use({viewport:{width:412, height:900}, hasTouch:true});
  const shot = (id, day, clock, name = `${id}.jpg`) => ({id, name, taken_at:`${day}T${clock}:00+09:00`, approx:false});
  const D13 = '2026-12-13';
  const DAYS = {[D13]:[shot('LATE', D13, '20:00'), shot('CAP', D13, '06:00', 'Screenshot_1.png'), shot('EARLY', D13, '07:00'), shot('COPY', D13, '09:00')], '2026-12-16':[shot('OTHER', '2026-12-16', '10:00')], '2026-11-30':[shot('NOV', '2026-11-30', '10:00')]};
  const refs = page => view(page).locator('.rr-strip [data-rr-photo]').evaluateAll(els => els.map(e => e.dataset.rrPhoto.split(':').at(-1)));
  const panelOf = page => view(page).locator('[data-rr-day-panel]');
  const cell = (page, day) => view(page).locator(`[data-rr-day="${day}"]`);
  const open = async (page, opts = {}, query = 'month.2026-12-01') => {
    const got = await openReviewHome(page, {query:`?view=review&rp=${query}`, od:{days:DAYS}, origins:{green_1:'onedrive:COPY'}, ...opts});
    await ready(page);
    return got;
  };
  // 달 목록 요청 수. 다른 달은 앱의 미리 받기(od-warm)가 뒤에서 따로 묻는다.
  const asked = (seen, month = '2026-12') => seen.od.filter(a => a === `photos:${month}`).length;

  test('별표 안 한 원드라이브 사진까지, 넣은 원본은 한 번, 캡처 맨 뒤. 같은 달 다른 날은 목록을 다시 받지 않는다', async ({page}) => {
    const {seen} = await open(page);
    await cell(page, D13).click();
    await expect.poll(() => refs(page)).toEqual(['green_2', 'green_1', 'EARLY', 'LATE', 'CAP']); // 글 속 사진 → 첨부 → 찍은 시각 → 캡처
    await expect(panelOf(page).locator('h3').first()).toHaveText('사진 5장');
    await expect(panelOf(page).locator('.rr-strip figure')).toHaveCount(5);
    await expect(panelOf(page).locator('.rr-strip [data-rr-photo] > .diary-photo')).toHaveCount(5);
    const before = asked(seen);
    await cell(page, '2026-12-16').click();
    await expect.poll(() => refs(page)).toEqual(['train_1', 'OTHER']); // 별표 먼저
    expect(asked(seen)).toBe(before);
    expect(seen.errors).toEqual([]);
  });

  test('늦게 오는 원드라이브: 하루 기록 사진이 먼저, 붙을 때 누른 날짜는 제자리(2px)', async ({page}) => {
    let open_; const hold = new Promise(r => { open_ = r; });
    const {seen} = await open(page, {od:{days:DAYS, hold}});
    await cell(page, D13).evaluate(e => e.scrollIntoView({block:'center'}));
    await cell(page, D13).click();
    await expect.poll(() => refs(page)).toEqual(['green_2', 'green_1']);
    await expect(panelOf(page).locator('.rr-strip[aria-busy="true"]')).toHaveCount(1);
    await expect(panelOf(page).locator('[data-rr-rep]')).toBeDisabled();
    await page.waitForTimeout(300);
    const top = () => cell(page, D13).evaluate(e => e.getBoundingClientRect().top), y = await top();
    open_();
    await expect.poll(() => refs(page)).toHaveLength(5);
    await expect(panelOf(page).locator('[aria-busy="true"]')).toHaveCount(0);
    expect(Math.abs(await top() - y)).toBeLessThanOrEqual(2);
    expect(seen.errors).toEqual([]);
  });

  test('원드라이브 사진을 대표로: 고르는 목록에 있고 새로고침 뒤에도 남는다', async ({page}) => {
    const {seen} = await open(page);
    await cell(page, D13).click();
    await expect.poll(() => refs(page)).toHaveLength(5);
    await view(page).locator(`[data-rr-rep="${D13}"]`).click();
    await page.locator('#reviewPhotoModal [data-rrp-ref="od:EARLY"]').click();
    await expect(cell(page, D13).locator('[data-rr-photo]')).toHaveAttribute('data-rr-photo', 'od:EARLY');
    await expect.poll(() => seen.patches.at(-1)?.metadata.review.report.edits[`p:d:${D13}`]?.ref).toBe('od:EARLY');
    await page.reload(); await ready(page);
    await expect(cell(page, D13).locator('[data-rr-photo]')).toHaveAttribute('data-rr-photo', 'od:EARLY');
    expect(seen.errors).toEqual([]);
  });

  test('지난달 날짜(주 보기)도 그날 원드라이브 사진이 나온다', async ({page}) => {
    const {seen} = await open(page, {}, 'week.2026-11-29');
    await cell(page, '2026-11-30').click();
    await expect.poll(() => refs(page)).toEqual(['NOV']);
    expect(asked(seen, '2026-11')).toBeGreaterThan(0);
    expect(seen.errors).toEqual([]);
  });

  test('원드라이브를 못 읽으면 한 줄만, 나머지는 보이고 [다시]로 받는다. 연결이 없어도 한 줄', async ({page}) => {
    const {seen, state} = await open(page, {od:{days:DAYS, fail:true}});
    await cell(page, D13).click();
    await expect(panelOf(page)).toContainText('원드라이브를 불러오지 못했어요');
    await expect(panelOf(page)).toContainText('산에 올랐다');
    expect(await refs(page)).toEqual(['green_2', 'green_1']);
    state.od.fail = false;
    await panelOf(page).locator('[data-rr-day-retry]').click();
    await expect.poll(() => refs(page)).toHaveLength(5);
    await expect(panelOf(page)).not.toContainText('불러오지 못했어요');
    state.od.connected = false;
    await page.reload(); await ready(page);
    await cell(page, D13).click();
    await expect(panelOf(page)).toContainText('원드라이브가 연결돼 있지 않아요');
    await expect(panelOf(page)).toContainText('산에 올랐다');
    expect(seen.errors).toEqual([]);
  });

  for (const app of [true, false]) test(app ? '폰 앱: 폰 사진첩의 그날 사진도 나오고 대표로는 고를 수 없다' : '브라우저: 폰 사진은 읽지 않는다', async ({browser}) => {
    const context = await browser.newContext({viewport:{width:412, height:900}, hasTouch:true, serviceWorkers:'block', ...(app ? {userAgent:'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.4.1'} : {})});
    const page = await context.newPage(), reads = [];
    await page.addInitScript(() => {
      const listeners = [], key = 'PhoneKeyForTest_0123456789';
      window.KPTUAppShell = {postMessage(m) { if (m === 'photos:hello') setTimeout(() => listeners.forEach(fn => fn({data:`photos:state:{"access":"full","key":"${key}","trash":true}`})), 0); }, addEventListener(type, fn) { if (type === 'message') listeners.push(fn); }};
    });
    const {seen} = await open(page, {beforeLoad:async () => {
      await page.route('**/__phone/**', r => {
        const path = new URL(r.request().url()).pathname; reads.push(path);
        if (path.endsWith('/page')) return r.fulfill({json:{items:[{id:'7', name:'IMG_7.jpg', day:D13, taken_at:`${D13}T12:00:00+09:00`, kind:'photo', size_bytes:7, width:10, height:10}], next:null, total:1}});
        return r.fulfill({contentType:'image/svg+xml', body:'<svg xmlns="http://www.w3.org/2000/svg" width="8" height="8"/>'});
      });
    }});
    await cell(page, D13).click();
    await expect.poll(() => refs(page)).toEqual(app ? ['green_2', 'green_1', 'EARLY', '7', 'LATE', 'CAP'] : ['green_2', 'green_1', 'EARLY', 'LATE', 'CAP']);
    await view(page).locator(`[data-rr-rep="${D13}"]`).click();
    await expect(page.locator('#reviewPhotoModal [data-rrp-ref="od:EARLY"]')).toHaveCount(1);
    await expect(page.locator('#reviewPhotoModal [data-rrp-ref^="ph:"]')).toHaveCount(0);
    if (!app) expect(reads).toEqual([]);
    expect(seen.errors).toEqual([]);
    await context.close();
  });
});

// 사용자 지적 2026-12-22(PC 주간 화면): 섬네일은 달력 하루 칸보다 작게, 사진 밑에 본문 문장을 되풀이하지 않는다.
for (const [w, size] of [[1280, 96], [800, 76], [412, 84]]) test(`${w}: 그날 사진은 주·월 같은 작은 정사각, ${w < 640 ? '옆으로 밀기' : '두 줄까지 보이고 더 보기'}`, async ({page}) => {
  await page.setViewportSize({width:w, height:900});
  const day = '2026-12-13', many = {[day]:Array.from({length:30}, (_, i) => ({id:`P${i}`, name:`P${i}.jpg`, taken_at:`${day}T10:${String(i).padStart(2, '0')}:00+09:00`}))};
  const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', od:{days:many}});
  const panel = view(page).locator('[data-rr-day-panel]'), figures = panel.locator('.rr-strip > figure:visible');
  for (const unit of ['month.2026-12-01', 'week.2026-12-13']) {
    if (unit.startsWith('week')) await openReviewHome(page, {query:`?view=review&rp=${unit}`, od:{days:many}});
    await ready(page);
    const cell = view(page).locator(`[data-rr-day="${day}"]`);
    await cell.click();
    await expect(panel.locator('h3').first()).toHaveText('사진 32장');
    const box = await figures.first().locator('[data-rr-photo]').boundingBox();
    expect(Math.round(box.width)).toBe(size); expect(Math.round(box.height)).toBe(size);
    if (w >= 640) expect(box.width).toBeLessThan((await cell.boundingBox()).width);
    await expect(panel.locator('figcaption')).toHaveCount(0);
    const strip = await panel.locator('.rr-strip').evaluate(e => ({scroll:e.scrollWidth - e.clientWidth, rows:new Set([...e.children].filter(f => !f.hidden).map(f => f.offsetTop)).size}));
    if (w < 640) { expect(strip.scroll).toBeGreaterThan(0); expect(strip.rows).toBe(1); await expect(figures).toHaveCount(32); await expect(panel.locator('[data-rr-more]')).toBeHidden(); }
    else {
      expect(strip.scroll).toBeLessThanOrEqual(0); expect(strip.rows).toBe(2);
      const shown = await figures.count();
      await expect(panel.locator('[data-rr-more]')).toHaveText(`${32 - shown}장 더 보기`);
      await panel.locator('[data-rr-more]').scrollIntoViewIfNeeded(); // 누르려고 굴러가는 것은 재지 않는다
      const top = () => cell.evaluate(e => e.getBoundingClientRect().top), y = await top();
      await panel.locator('[data-rr-more]').click();
      await expect(figures).toHaveCount(32);
      await expect(panel.locator('[data-rr-more]')).toBeHidden();
      expect(Math.abs(await top() - y)).toBeLessThanOrEqual(2);
    }
  }
  expect(seen.errors).toEqual([]);
});

// 사진 위치 맞추기(2026-12-22 사용자 요청 "여기 올라가는 사진 위치 조절 및 확대 축소 등"): 표지·기사 사진을 그 자리에서 끌고 벌려 맞춘다.
// 가짜 그림: 얼굴(노란 동그라미)이 위쪽에 있는 세로 사진·가로·정사각. 원본은 그대로, 값(가운데 올 점 + 배율)만 노트의 report.edits에 저장.
const face = (w, h) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="#4f6b4f"/>${Array.from({length:9}, (_, i) => `<rect y="${h / 9 * i}" width="${w}" height="3" fill="#c4ccd0"/>`).join('')}<circle cx="${w / 2}" cy="${h * 0.16}" r="${Math.min(w, h) * 0.13}" fill="#e2b15a"/><circle cx="${w / 2 - Math.min(w, h) * 0.05}" cy="${h * 0.15}" r="${Math.min(w, h) * 0.018}" fill="#222"/><circle cx="${w / 2 + Math.min(w, h) * 0.05}" cy="${h * 0.15}" r="${Math.min(w, h) * 0.018}" fill="#222"/><rect x="${w * 0.3}" y="${h * 0.27}" width="${w * 0.4}" height="${h * 0.73}" rx="40" fill="#a32f2f"/></svg>`;
for (const [name, size, shape] of [['PC 1280 세로 사진', {width:1280, height:900}, [900, 1600]], ['폰 412 세로 사진', {width:412, height:900}, [900, 1600]], ['PC 1280 가로 사진', {width:1280, height:900}, [1600, 900]], ['폰 412 정사각 사진', {width:412, height:900}, [1200, 1200]]]) {
  test.describe(`위치 맞추기 · ${name}`, () => {
    const touch = size.width < 1000, tallShape = shape[1] > shape[0];
    test.use({viewport:size, hasTouch:touch});
    const hero = page => view(page).locator('.rr-hero-ph');
    const layer = page => view(page).locator('.rr-adjust');
    const img = slot => slot.locator('.diary-photo img:not(.img-slot-preview)');
    const rect = slot => img(slot).evaluate(e => { const a = e.getBoundingClientRect(), b = e.closest('.rr-ph').getBoundingClientRect(); return {x:a.x - b.x, y:a.y - b.y, w:a.width, h:a.height, W:b.width, H:b.height}; });
    const covered = async slot => { const r = await rect(slot); expect(r.x).toBeLessThanOrEqual(0.5); expect(r.y).toBeLessThanOrEqual(0.5); expect(r.x + r.w).toBeGreaterThanOrEqual(r.W - 0.5); expect(r.y + r.h).toBeGreaterThanOrEqual(r.H - 0.5); };
    const edits = seen => seen.patches.at(-1)?.metadata.review.report.edits || {};
    const setup = async page => {
      const got = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', beforeLoad:async () => {
        await page.route(`${SB}/functions/v1/basket-files?**`, r => (new URL(r.request().url()).searchParams.get('action') === 'photo' ? r.fulfill({contentType:'image/svg+xml', headers:{'access-control-allow-origin':'*'}, body:face(...shape)}) : r.fallback()));
      }});
      await ready(page);
      await expect(img(hero(page))).toBeVisible();
      const open = async (more = view(page).locator('.rr-hero [data-rr-menu]')) => {
        await more.click();
        await page.locator('#rowMenu [data-row-item="frame"]').click();
        await expect(layer(page)).toBeVisible();
      };
      // 끌기: 마우스는 진짜 끌기, 폰은 CDP 손가락
      const cdp = touch ? await page.context().newCDPSession(page) : null;
      const fingers = async (from, to) => {
        const points = list => list.map((p, id) => ({x:p[0], y:p[1], id}));
        await cdp.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:points(from)});
        for (let i = 1; i <= 8; i++) await cdp.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:points(from.map((p, k) => [p[0] + (to[k][0] - p[0]) * i / 8, p[1] + (to[k][1] - p[1]) * i / 8]))});
        await cdp.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
      };
      const mid = async () => { const b = await layer(page).boundingBox(); return [b.x + b.width / 2, Math.min(b.y + b.height / 2, size.height - 250)]; };
      const drag = async (dx, dy) => {
        const [x, y] = await mid();
        if (touch) return fingers([[x, y]], [[x + dx, y + dy]]);
        await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, {steps:8}); await page.mouse.up();
      };
      const bar = a => layer(page).locator(`[data-a="${a}"]`);
      return {...got, open, drag, fingers, mid, bar};
    };

    test('⋯ [위치 맞추기]: 끌고 확대해 저장 — 늘 꽉 차고, 새로 열어도 그대로, [처음으로]로 되돌린다', async ({page}) => {
      const {seen, open, drag, fingers, mid, bar} = await setup(page);
      const before = await rect(hero(page)), ref = await hero(page).getAttribute('data-rr-photo');
      await view(page).locator('.rr-hero [data-rr-menu]').click();
      await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['크게 보기', '다른 사진', '위치 맞추기', '빼기']);
      await page.keyboard.press('Escape');
      await open();
      const scrolled = await page.evaluate(() => scrollY);
      expect(await rect(hero(page))).toEqual(before); // 열 때 튀지 않는다
      const n = seen.patches.length;
      await drag(0, 2000); // 얼굴 쪽(위)이 보이게 끝까지
      if (tallShape) expect(Math.abs((await rect(hero(page))).y)).toBeLessThan(1); // 가장자리에서 멈춘다
      await covered(hero(page));
      // 확대: 폰은 두 손가락, PC는 휠
      const w0 = (await rect(hero(page))).w, [cx, cy] = await mid();
      if (touch) await fingers([[cx - 40, cy], [cx + 40, cy]], [[cx - 80, cy], [cx + 80, cy]]);
      else { await page.mouse.move(cx, cy); await page.mouse.wheel(0, -300); }
      await expect.poll(async () => (await rect(hero(page))).w / w0).toBeGreaterThan(1.5);
      await covered(hero(page));
      await drag(-60, 30); await covered(hero(page));
      expect(await page.evaluate(() => scrollY)).toBe(scrolled); // 끄는 동안 화면은 굴러가지 않는다
      expect(seen.patches.length).toBe(n); // [저장] 전에는 저장하지 않는다
      const shown = await rect(hero(page));
      await bar('save').click();
      await expect(layer(page)).toHaveCount(0);
      await expect.poll(() => edits(seen)['p:hero']).toBeTruthy();
      const saved = edits(seen)['p:hero'];
      expect(saved.ref).toBe(ref); expect(saved.day).toBeUndefined(); // AI가 고른 표지는 자리만
      expect(saved.pos.s).toBeGreaterThan(1.5); expect(saved.pos.y).toBeGreaterThanOrEqual(0); expect(saved.pos.y).toBeLessThanOrEqual(1);
      expect(await current(page)).toBe('review');
      await page.reload(); await ready(page);
      await expect.poll(async () => (await rect(hero(page))).w).toBeCloseTo(shown.w, 0);
      expect((await rect(hero(page))).y).toBeCloseTo(shown.y, 0);
      // 다른 폭에서도 맞춘 점이 가운데(가장자리에서만 멈춤)
      await page.setViewportSize({width:touch ? 1280 : 412, height:900});
      const at = (center, scaled, box) => Math.min(0, Math.max(box - scaled, box / 2 - center * scaled));
      await expect.poll(async () => { const r = await rect(hero(page)); return Math.abs(r.x - at(saved.pos.x, r.w, r.W)) + Math.abs(r.y - at(saved.pos.y, r.h, r.H)); }).toBeLessThan(1);
      await covered(hero(page));
      await page.setViewportSize(size);
      // 다시 만들어도 같은 사진이면 그대로
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length, MADE).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await expect.poll(async () => (await rect(hero(page))).w).toBeCloseTo(shown.w, 0);
      // [처음으로] → [저장] = 값이 없어지고 처음 모양
      await view(page).locator('.rr-hero').scrollIntoViewIfNeeded(); await page.evaluate(() => scrollTo(0, 0));
      await open(); await bar('reset').click();
      expect(await rect(hero(page))).toEqual(before);
      await bar('save').click();
      await expect.poll(() => 'p:hero' in edits(seen)).toBe(false);
      expect(seen.errors).toEqual([]);
    });

    test('취소 세 가지(단추·Esc·뒤로가기)와 끼어들지 않기, 키보드, 다른 사진은 처음 자리', async ({page}) => {
      const {seen, open, drag, bar} = await setup(page);
      const before = await rect(hero(page)), n = seen.patches.length;
      for (const cancel of [() => bar('cancel').click(), () => page.keyboard.press('Escape'), () => page.goBack()]) {
        await open(); await drag(0, 80); await page.keyboard.press('+');
        expect((await rect(hero(page))).w).toBeGreaterThan(before.w + 1);
        await cancel();
        await expect(layer(page)).toHaveCount(0);
        await expect.poll(() => rect(hero(page))).toEqual(before);
        expect(await current(page)).toBe('review'); // 뒤로가기는 맞추기만 닫는다
      }
      // 맞추는 동안: 제목·달력·달 넘기기·크게 보기가 끼어들지 않는다
      await open();
      await view(page).locator('[data-rr-title]').click({force:true}); // 판 아래 글
      await view(page).locator('[data-rr-go="-1"]').click();
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(view(page).locator('textarea')).toHaveCount(0);
      await expect(view(page).locator('[data-rr-day-panel]')).toHaveCount(0);
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월');
      await expect(page.locator('[role="dialog"]:visible')).toHaveCount(0);
      await expect(layer(page)).toBeVisible();
      expect(seen.patches.length).toBe(n);
      // 키보드: 화살표 이동, +/- 배율, Enter = 저장
      await layer(page).focus();
      for (const key of ['+', '+', 'ArrowDown', 'ArrowDown', 'ArrowRight', '-']) await page.keyboard.press(key);
      await covered(hero(page));
      expect((await rect(hero(page))).w).toBeGreaterThan(before.w + 1);
      await page.keyboard.press('Enter');
      await expect.poll(() => edits(seen)['p:hero']?.pos?.s).toBeCloseTo(1.15, 2);
      // [다른 사진]으로 바꾸면 자리는 처음으로
      await view(page).locator('.rr-hero [data-rr-menu]').click();
      await page.locator('#rowMenu [data-row-item="other"]').click();
      await page.locator('#reviewPhotoModal [data-rrp-ref]').nth(2).click();
      await expect.poll(() => edits(seen)['p:hero']?.day).toBeTruthy();
      expect(edits(seen)['p:hero'].pos).toBeUndefined();
      // 내가 고른 표지의 자리는 그 값에 함께
      await expect(img(hero(page))).toBeVisible();
      await open(); await layer(page).focus(); await page.keyboard.press('+'); await bar('save').click();
      await expect.poll(() => edits(seen)['p:hero']?.pos?.s).toBeCloseTo(1.15, 2);
      expect(edits(seen)['p:hero'].day).toBeTruthy();
      expect(seen.errors).toEqual([]);
    });

    test('테마 기사 사진도 같은 부품: 끌어도 차례가 바뀌지 않고, 그 덩어리에 저장된다', async ({page}) => {
      const {seen, open, drag, bar} = await setup(page);
      const art = view(page).locator('[data-rr-theme]').first(), slot = art.locator('.rr-art-ph').first(), fig = slot.locator('xpath=..');
      await slot.evaluate(e => e.scrollIntoView({block:'center'}));
      await expect(img(slot)).toBeVisible();
      const order = await art.locator('.rr-block').evaluateAll(els => els.map(e => e.tagName));
      await open(fig.locator('[data-rr-menu]'));
      await page.keyboard.press('+'); await page.keyboard.press('+');
      await drag(0, 60);
      await covered(slot);
      const shown = await rect(slot);
      await bar('save').click();
      const themeEdit = () => Object.entries(edits(seen)).find(([k]) => k.startsWith('t:'))?.[1];
      await expect.poll(() => themeEdit()?.body.find(b => b.t === 'photo')?.photo.pos?.s).toBeCloseTo(1.323, 2);
      expect(await art.locator('.rr-block').evaluateAll(els => els.map(e => e.tagName))).toEqual(order);
      await expect(art.locator('.rr-tag')).toHaveText('마무리');
      await page.reload(); await ready(page);
      await slot.evaluate(e => e.scrollIntoView({block:'center'}));
      await expect.poll(async () => (await rect(slot)).w).toBeCloseTo(shown.w, 0);
      expect((await rect(slot)).y).toBeCloseTo(shown.y, 0);
      expect(seen.errors).toEqual([]);
    });
  });
}

// 한눈에 보기(달력)가 맨 위, 그 밑에 하루하루(날짜순 제목·글·사진). PC에서 글은 구역 폭을 다 쓴다.
for (const [name, size] of [['폰 412', {width:412, height:900}], ['PC 1280', {width:1280, height:900}]]) test.describe(`${name} 하루하루`, () => {
  test.use({viewport:size, hasTouch:size.width < 1000});
  test('차례와 이름, 날짜순·빈 날 빠짐, 한쪽 고침이 달력과 같이, 글 폭 = 구역 폭, 넘침 없음', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    await expect(view(page).locator('[data-rr-calendar] h2')).toHaveText('한눈에 보기');
    expect((await sections(page)).slice(0, 3)).toEqual(['calendar', 'days', 'themes']);
    const stories = view(page).locator('[data-rr-story]');
    const days = await stories.evaluateAll(els => els.map(e => e.dataset.rrStory));
    expect(days.length).toBeGreaterThan(5);
    expect(days).toEqual([...days].sort());
    expect(days.every(d => d <= '2026-12-19')).toBe(true);
    expect(await stories.evaluateAll(els => els.every(e => e.querySelector('[data-rr-edit], [data-rr-photo]') && !e.querySelector('[data-wait-empty], .is-empty')))).toBe(true);
    await expect(view(page).locator('[data-rr-story="2026-12-13"] h3')).toContainText('13일 일');
    // 글은 구역 폭을 다 쓴다
    const widths = await view(page).evaluate(root => [...root.querySelectorAll('.rr-story p, .rr-art-body > .rr-block, .rr-why')].map(e => e.parentElement.clientWidth - e.getBoundingClientRect().width));
    expect(widths.length).toBeGreaterThan(3);
    expect(Math.max(...widths)).toBeLessThanOrEqual(1);
    await noOverflow(page);
    // 하루하루에서 고치면 달력 칸·펼침 칸도, 펼침 칸에서 고치면 하루하루도
    const story = view(page).locator('[data-rr-story="2026-12-13"]'), cell = view(page).locator('[data-rr-day="2026-12-13"]'), panel = view(page).locator('[data-rr-day-panel]');
    await cell.click();
    await expect(panel.locator('[aria-busy]')).toHaveCount(0);
    const write = async (target, text) => { await target.click(); await view(page).locator('textarea.rr-input').fill(text); await view(page).locator('textarea.rr-input').press('Control+Enter'); };
    await write(story.locator('[data-rr-edit="d:2026-12-13:w"]'), '뒷산');
    await expect(cell.locator('.rr-word')).toHaveText('뒷산');
    await expect(panel.locator('[data-rr-edit="d:2026-12-13:w"]')).toHaveText('뒷산');
    await write(panel.locator('[data-rr-edit="d:2026-12-13:w"]'), '앞산');
    await expect(story.locator('[data-rr-edit="d:2026-12-13:w"]')).toHaveText('앞산');
    await expect(cell.locator('.rr-word')).toHaveText('앞산');
    await expect.poll(() => seen.patches.at(-1)?.metadata.review.report.edits['d:2026-12-13:w']).toBe('앞산');
    // 사진 빼기 → 달력 칸에서도 빠지고, [사진 넣기]가 남는다
    const ref = await story.locator('[data-rr-photo]').getAttribute('data-rr-photo');
    await expect(cell.locator('.rr-ph')).toHaveAttribute('data-rr-photo', ref);
    await story.locator('[data-rr-menu="p:d:2026-12-13"]').click();
    await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['크게 보기', '다른 사진', '위치 맞추기', '빼기']);
    await page.locator('#rowMenu [data-row-item]').filter({hasText:'빼기'}).click();
    await expect(story.locator('[data-rr-photo]')).toHaveCount(0);
    await expect(cell.locator('.rr-ph')).toHaveCount(0);
    await expect(story.locator('[data-rr-put]')).toHaveText('사진 넣기');
    expect(seen.errors).toEqual([]);
  });

  test('사진은 화면 가까이 온 것만 받고, 자리는 먼저 잡혀 있다', async ({page}) => {
    const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
    await ready(page);
    const pics = view(page).locator('.rr-story-ph');
    expect(await pics.count()).toBeGreaterThan(5);
    const heights = await pics.evaluateAll(els => els.map(e => Math.round(e.getBoundingClientRect().height)));
    expect(Math.min(...heights)).toBeGreaterThan(100);
    expect(Math.max(...heights)).toBeLessThanOrEqual(size.height * .7 + 1);
    await page.waitForTimeout(800);
    const loaded = () => pics.evaluateAll(els => els.map(e => !!e.querySelector('img[src]:not(.img-slot-preview)')));
    expect((await loaded()).at(-1)).toBe(false);
    await pics.last().scrollIntoViewIfNeeded();
    await expect.poll(async () => (await loaded()).at(-1)).toBe(true);
    expect(seen.errors).toEqual([]);
  });
});
