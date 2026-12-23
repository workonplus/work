// 돌아보기 보고서 월간 화면(요청 #4182, 확정 시안 docs/design/approved/review-report.html). 폰 412·폴드 800·PC 1280.
// 글·사진 고치기, 물음에 답 쓰기, 주의 짧은 모양. 처음 만들기 → 열기 → 날짜 누르기 → 다시 만들기 → 새로고침 → 뒤로가기, 자료 적은 달·사진 없는 달·AI 실패, 가로 넘침·하단바 가림·열 때 자리 튐·어두운 화면.
// 자료는 실제 길이(기록 400줄 안팎)의 가짜 한 달이고, 서버 답은 진짜 서버 규칙에 가짜 AI 답을 넣어 만든다(helpers/review-report-server.mjs).
import {test, expect} from '@playwright/test';
import {openReviewHome, oldMonthNote, MEMO, N_OLD} from './helpers/review-report-server.mjs';

const view = page => page.locator('#reviewView');
const current = page => page.evaluate(() => window.KPTURouter.current);
const noOverflow = async page => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
const sections = page => view(page).locator('.rr-body > *').evaluateAll(els => els.map(e => ['lead', 'why', 'lanes', 'calendar', 'weeks', 'quotes', 'foods', 'games', 'asks', 'mine'].find(k => e.hasAttribute(`data-rr-${k}`)) || (e.classList.contains('rr-foot') ? 'foot' : '?')));
const ready = page => expect(view(page).locator('[data-rr-made]')).toBeVisible({timeout:20000});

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
      await expect.poll(() => seen.ai.length).toBe(1);
      expect(seen.ai[0]).toMatchObject({unit:'month', from:'2026-12-01', diary:true});
      expect(seen.ai[0].events.map(e => e.title)).not.toContain('매주 도는 회의'); // 반복·남의 구독 일정은 보내지 않는다
      expect(seen.ai[0].events.map(e => e.title)).not.toContain('남의 구독 일정');
      expect(JSON.stringify(seen.ai[0])).not.toContain('겨우 일어났다'); // 하루 기록 글은 서버가 읽는다
      release(); state.hold = null;
      await ready(page);
      const hero = await view(page).locator('.rr-hero').boundingBox();
      expect(Math.abs(hero.height - heroWait.height)).toBeLessThanOrEqual(1);
      await expect(view(page).locator('[data-rr-title]')).toHaveText('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      await expect(view(page).locator('[data-rr-when]')).toHaveText('2026년 12월 · 19일까지');
      expect(await sections(page)).toEqual(['lead', 'lanes', 'calendar', 'weeks', 'quotes', 'foods', 'games', 'asks', 'foot']);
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
      await expect(view(page).locator('.rr-quotes li')).toHaveCount(6);
      await expect(view(page)).not.toContainText('누르면'); // 사용법 안내 글을 두지 않는다
      await expect(view(page).locator('[data-rr-quotes]')).not.toContainText('행복'); // 원문에 없는 인용은 서버가 버린다
      await expect(view(page).locator('[data-rr-lead]')).not.toContainText('마쳤습니다'); // 앞날을 일어난 일로 쓴 문장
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
      const caps = await view(page).locator('.rr-week figcaption').allTextContents();
      expect(caps.join()).toMatch(/꽃집 앞|정상에서/); expect(caps.join()).not.toMatch(/산행|고향으로|꽃집(?! 앞)/); // 설명은 그 사진의 말, 그날의 짧은 말이 아니다
      // 앞날 칸: 내 일정, 여러 날은 첫날 이름·나머지 이어짐, 몸 주기 일정은 없다
      const cell = d => view(page).locator(`[data-rr-day="2026-12-${d}"]`);
      await expect(cell('25')).toContainText('겨울 여행'); await expect(cell('27')).toHaveClass(/is-cont/); await expect(cell('27').locator('.rr-word')).toHaveText(''); await expect(cell('30')).toContainText('종무식'); await expect(cell('25')).not.toHaveClass(/is-cont/);
      await expect(view(page)).not.toContainText('가임');
      await expect(view(page).locator('[data-rr-week]')).toHaveCount(3); // 다가오는 일만 있는 주는 이야기 칸이 없다
      // 저장은 서버 노트 한 행: 자리 노트 → 보고서
      expect(seen.posts).toHaveLength(1);
      expect(seen.posts[0].metadata.review).toMatchObject({kind:'month', from:'2026-12-01', runs:{day:'2026-12-19', n:1}});
      expect(seen.patches.at(-1).metadata.review.report.title).toBe('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      expect(seen.patches.at(-1).raw_text).toContain('11일 하루에 세 거래처가 합의했습니다');
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('날짜 누르기 → 새로고침(저장된 것을 바로, AI 없음) → 다시 만들기 → 뒤로가기 한 번 = 홈', async ({page}) => {
      const {seen} = await openReviewHome(page);
      await page.evaluate(async () => { const {openReview} = await import(new URL('review-open.js', location.href).href); await openReview('month', '2026-12-01'); });
      await ready(page);
      const say = view(page).locator('[data-rr-say]');
      await expect(say).toContainText('11일 금'); // 처음 고른 날 = 여러 곳이 함께 합의한 날
      const gap = async () => (await view(page).locator('[data-rr-weeks]').boundingBox()).y - (await view(page).locator('[data-rr-calendar]').boundingBox()).y, before = await gap();
      await view(page).locator('[data-rr-day="2026-12-13"]').click();
      await expect(say).toContainText('13일 일'); await expect(say).toContainText('산에 올라 정상에서 귤을 먹었습니다');
      await expect(view(page).locator('[data-rr-day][aria-pressed="true"]')).toHaveCount(1);
      expect(await gap()).toBe(before); // 세 줄 자리를 미리 잡아 아래가 움직이지 않는다
      await view(page).locator('[data-rr-day="2026-12-22"]').click();
      await expect(say).toContainText('예정');
      await page.reload();
      await ready(page);
      await expect(view(page).locator('[data-rr-name]')).toHaveText('2026년 12월');
      expect(seen.ai).toHaveLength(1);
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-status]')).toHaveText('다시 쓰는 중이에요');
      await expect.poll(() => seen.ai.length).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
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
      const shape = () => view(page).locator('.rr-body > *, .rr-hero, .rr-week').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top + scrollY), Math.round(r.height)]; }));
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
      expect(await sections(page)).toEqual(['why', 'lanes', 'calendar', 'weeks', 'foods', 'games', 'asks', 'foot']);
      await expect(view(page).locator('.rr-day.has-ph')).not.toHaveCount(0);
      await expect(view(page).locator('[data-rr-day="2026-12-30"]')).toContainText('종무식'); // 규칙으로 채운 앞날 칸은 AI 없이도 있다
      state.ai = 'ok';
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-lead]')).toContainText('세 거래처가 합의했습니다', {timeout:15000});
      state.ai = 'down';
      await view(page).locator('[data-rr-again]').click();
      await expect(view(page).locator('[data-rr-status]')).toContainText('자료를 읽지 못했어요', {timeout:15000});
      await expect(view(page).locator('[data-rr-lead]')).toContainText('세 거래처가 합의했습니다');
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

    test('사진 누르기 → [크게 보기], 닫으면 그 자리. 어두운 화면에서도 글자가 읽힌다', async ({page}) => {
      await page.emulateMedia({colorScheme:'dark'});
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const ratio = await view(page).evaluate(root => {
        const lum = c => { const v = c.match(/[\d.]+/g).slice(0, 3).map(x => x / 255).map(x => (x <= .03928 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; };
        const bg = e => { for (let n = e; n; n = n.parentElement) { const c = getComputedStyle(n).backgroundColor; if (!/rgba\(.*, 0\)|transparent/.test(c)) return c; } return 'rgb(255,255,255)'; };
        return [...root.querySelectorAll('.rr-lead,.rr-why,h2,.rr-lane-head b,.rr-lane-head > span,.rr-d,.rr-day:not(.has-ph) .rr-word,.rr-say,.rr-week p,.rr-week small,.rr-quotes b,.rr-quotes span,.rr-games b,.rr-games div,.rr-asks span')].filter(e => e.textContent.trim())
          .map(e => { const a = lum(getComputedStyle(e).color), b = lum(bg(e)); return [(Math.max(a, b) + .05) / (Math.min(a, b) + .05), e.className || e.tagName, e.textContent.slice(0, 12)]; }).filter(x => x[0] < 4.5);
      });
      expect(ratio).toEqual([]);
      const week = view(page).locator('[data-rr-week] button[data-rr-photo]').first();
      await week.scrollIntoViewIfNeeded(); const y = await page.evaluate(() => scrollY);
      await week.click();
      await page.locator('#rowMenu [data-row-item="view"]').click();
      await expect(page.locator('.basket-photo-stage')).toBeVisible();
      await page.goBack();
      await expect(page.locator('.basket-photo-stage')).toHaveCount(0);
      expect(await current(page)).toBe('review');
      expect(Math.abs(await page.evaluate(() => scrollY) - y)).toBeLessThanOrEqual(2);
      expect(seen.errors).toEqual([]);
    });

    test('글 누르기 = 그 자리에서 수정: 바깥을 누르면 저장, Esc = 취소, 고친 글은 다시 만들어도 새로고침해도 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const title = view(page).locator('[data-rr-title]'), para = view(page).locator('[data-rr-edit="w:2026-12-06:1"]');
      await title.click(); await title.locator('textarea').fill('취소할 글'); await title.locator('textarea').press('Escape');
      await expect(title).toHaveText('합의가 한꺼번에 왔고, 고향에서 쉬었다');
      const patches = seen.patches.length;
      await title.click(); await title.locator('textarea').fill('내가 고친 제목'); await title.locator('textarea').press('Control+Enter');
      await expect(title).toHaveText('내가 고친 제목');
      await para.click(); await para.locator('textarea').fill('9일 산책길이 참 좋았다.');
      await view(page).locator('[data-rr-day="2026-12-09"]').click(); // 바깥의 다른 단추를 바로 눌러도 저장되고 그 누름도 먹는다
      await expect(para).toHaveText('9일 산책길이 참 좋았다.');
      await expect(view(page).locator('[data-rr-say]')).toContainText('9일 수');
      await expect.poll(() => seen.patches.length).toBe(patches + 2);
      expect(seen.patches.at(-1).metadata.review.report).toMatchObject({title:'합의가 한꺼번에 왔고, 고향에서 쉬었다', edits:{title:'내가 고친 제목', 'w:2026-12-06:1':'9일 산책길이 참 좋았다.'}});
      expect(seen.patches.at(-1).raw_text).toContain('내가 고친 제목');
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await expect(title).toHaveText('내가 고친 제목');
      await page.reload(); await ready(page);
      await expect(title).toHaveText('내가 고친 제목'); await expect(para).toHaveText('9일 산책길이 참 좋았다.');
      expect(await view(page).locator('[data-rr-mine]').count()).toBe(0); // 고친 글이 '내가 덧붙인 것'으로 두 번 나오지 않는다
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('고치는 칸에서 Enter = 줄바꿈(요청 4844번): 제목·이야기 제목·여는 글·이야기·하루 글에 줄이 남고 아래가 움직이지 않는다, 새로고침·다시 만들기에도 그대로', async ({page}) => {
      if (size.width === 800) await page.setViewportSize({width:884, height:900});
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const at = key => view(page).locator(`[data-rr-edit="${key}"]`);
      const below = () => view(page).locator('.rr-foot').evaluate(e => e.getBoundingClientRect().top + scrollY);
      const edits = () => seen.patches.at(-1).metadata.review.report.edits;
      const type = async (key, lines) => { // 앞 줄들을 넣고, 사람이 치듯 Enter로 줄을 바꿔 마지막 줄을 잇는다
        await at(key).click(); const box = at(key).locator('textarea'); await box.fill(lines.slice(0, -1).join('\n')); await box.press('Enter'); await box.pressSequentially(lines.at(-1));
        await expect(box).toHaveValue(lines.join('\n')); return box;
      };
      const start = await below();
      await at('title').click(); expect(Math.abs(await below() - start)).toBeLessThanOrEqual(1); // 칸이 열려도 아래는 제자리
      await at('title').locator('textarea').press('Escape'); expect(await below()).toBe(start);
      const saved = {title:['합의한 달', '고향에서 쉬었다'], 'w:2026-12-06:title':['합의한 주', '산책한 주'], lead:['첫 문단이다.', '', '둘째 문단이다.'], 'w:2026-12-06:0':['이야기 한 줄', '이야기 두 줄'], 'd:2026-12-11:t':['하루 한 줄', '하루 두 줄']};
      for (const [key, lines] of Object.entries(saved)) {
        const box = await type(key, lines), open = await below(), n = seen.patches.length;
        if (key === 'title') await box.press('Control+Enter'); else await box.evaluate(e => e.blur());
        await expect(at(key).locator('textarea')).toHaveCount(0);
        expect(await at(key).evaluate(e => e.innerText)).toBe(lines.join('\n')); // 화면에도 줄이 나뉜다
        expect(Math.abs(await below() - open), key).toBeLessThanOrEqual(1);
        await expect.poll(() => seen.patches.length).toBe(n + 1);
        expect(edits()[key]).toBe(lines.join('\n'));
      }
      // 다시 열면 줄이 그대로, 아무것도 안 고치고 나가면 저장하지 않는다
      const n = seen.patches.length;
      await at('title').click(); await expect(at('title').locator('textarea')).toHaveValue(saved.title.join('\n')); await at('title').locator('textarea').evaluate(e => e.blur());
      await expect(at('title')).toHaveText(saved.title.join('\n'), {useInnerText:true}); expect(seen.patches.length).toBe(n);
      // 노트 본문: 편집기 줄바꿈 마디로, 찾기 글에도 줄로
      expect(seen.patches.at(-1).raw_text).toContain(saved.title.join('\n'));
      expect(seen.patches.at(-1).doc.doc.content[0].content.map(x => x.type)).toEqual(['text', 'hard_break', 'text']);
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length).toBe(2);
      await expect(view(page).locator('[data-rr-again]')).toBeEnabled({timeout:15000});
      await page.reload(); await ready(page);
      for (const [key, lines] of Object.entries(saved)) expect(await at(key).evaluate(e => e.innerText), key).toBe(lines.join('\n'));
      expect(await view(page).locator('[data-rr-mine]').count()).toBe(0);
      await noOverflow(page);
      expect(seen.errors).toEqual([]);
    });

    test('달력 화면을 잘라 넣은 사진(이름·글자로 모름)은 맨 위·주별·달력 칸에 쓰지 않고 고르는 목록에서 뒤로(요청 4844번)', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01', calendar:true});
      await ready(page);
      expect(seen.photos.some(x => x.startsWith('cal_1'))).toBe(true); // 그림을 보고 가렸다
      const used = await view(page).locator('[data-rr-photo]').evaluateAll(els => els.map(e => e.dataset.rrPhoto.split(':').at(-1)));
      expect(used).not.toContain('cal_1'); expect(used[0]).toMatch(/green|hill/);
      expect(seen.patches.at(-1).metadata.review.report.low.some(x => x.endsWith(':cal_1'))).toBe(true);
      expect(seen.errors).toEqual([]);
    });

    test('사진 누르기 → [다른 사진]·[빼기]·되돌리기, 고른 사진은 다시 만들어도 그대로', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=month.2026-12-01'});
      await ready(page);
      const menu = id => page.locator(`#rowMenu [data-row-item="${id}"]`);
      const hero = view(page).locator('.rr-hero [data-rr-photo]');
      await hero.click({position:{x:60, y:60}}); await menu('other').click();
      const modal = page.locator('#reviewPhotoModal');
      await expect(modal.locator('[data-rrp-ref]')).not.toHaveCount(0);
      const order = await modal.locator('[data-rrp-ref]').evaluateAll(els => els.map(e => /receipt|shot|words|poster/.test(e.dataset.rrpRef)));
      expect(order.slice(order.indexOf(true)).every(Boolean)).toBe(true); expect(order[0]).toBe(false); // 영수증·갈무리는 뒤로
      const thumb = await modal.locator('.rrp-pic').first().boundingBox(); expect(thumb.width).toBeGreaterThan(70); expect(Math.abs(thumb.width - thumb.height)).toBeLessThanOrEqual(1);
      const box = await modal.locator('.modal-card').boundingBox(); expect(box.x).toBeGreaterThanOrEqual(0); expect(box.x + box.width).toBeLessThanOrEqual(size.width);
      await modal.locator('[data-rrp-ref$="red_1"]').click();
      await expect(modal).toBeHidden();
      await expect(hero).toHaveAttribute('data-rr-photo', /red_1$/);
      const pics = view(page).locator('[data-rr-week="2026-12-06"] [data-rr-photo]'), n = await pics.count();
      await pics.first().click(); await menu('drop').click();
      await expect(pics).toHaveCount(n - 1);
      await expect(view(page).locator('[data-rr-put="p:w:2026-12-06:0"]')).toBeVisible();
      await page.getByRole('button', {name:'되돌리기'}).click();
      await expect(pics).toHaveCount(n);
      await expect.poll(() => Object.keys(seen.patches.at(-1).metadata.review.report.edits)).toEqual(['p:hero']);
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length).toBe(2);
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
      await lanes.first().locator('.rr-lane-menu').click(); await menu('lane').click();
      await expect(lanes).toHaveCount(n - 1); await expect(view(page).locator('.rr-lane-head b', {hasText:name})).toHaveCount(0);
      await page.getByRole('button', {name:'되돌리기'}).click();
      await expect(lanes).toHaveCount(n);
      await lanes.first().locator('.rr-lane-menu').click(); await menu('lane').click();
      await expect(lanes).toHaveCount(n - 1); // 서버 값만 보면 첫 번째 빼기 때 값으로 지나가, 아직 안 빠진 줄을 세게 된다
      await expect.poll(() => Object.keys(seen.patches.at(-1)?.metadata.review.report.edits || {})).toEqual([`x:${name}`]);
      // 표시 하나만 빼기: 그 줄의 표시가 하나 준다
      const second = lanes.first(), marks = await second.locator('.rr-track .rr-m').count();
      if (marks > 1) {
        await second.locator('.rr-lane-menu').click(); await menu('m0').click();
        await expect(second.locator('.rr-track .rr-m')).toHaveCount(marks - 1);
        // 표시는 바로 빠지고 알림은 저장된 뒤에 뜬다. 그 전에는 앞 알림('… 줄을 뺐어요')의 [되돌리기]가 남아 있어 줄이 되살아난다 — 이 표시의 알림을 보고 누른다.
        await expect(page.getByText(/표시를 뺐어요\.?$/).last()).toBeVisible();
        await page.getByRole('button', {name:'되돌리기'}).click();
        await expect(second.locator('.rr-track .rr-m')).toHaveCount(marks);
        await expect.poll(() => Object.keys(seen.patches.at(-1)?.metadata.review.report.edits || {})).toEqual([`x:${name}`]); // 되돌린 것이 저장된 뒤 새로 고친다
      }
      await page.reload(); await ready(page);
      await expect(lanes).toHaveCount(n - 1); await expect(view(page).locator('.rr-lane-head b', {hasText:name})).toHaveCount(0);
      await view(page).locator('[data-rr-again]').click();
      await expect.poll(() => seen.ai.length).toBe(2); expect(seen.ai.at(-1).hide).toEqual([name]);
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

    test('주: 짧은 모양(이레 사진 줄 → 움직인 줄 → 이야기 → 마디 셋까지 → 빠진 것 둘까지), [주|월]로 오간다', async ({page}) => {
      const {seen} = await openReviewHome(page, {query:'?view=review&rp=week.2026-12-13'});
      await ready(page);
      await expect(view(page).locator('[data-rr-unit]')).toHaveText(['주', '월']); // 단위 고르기는 주|월(요청 4878 사용자 결정)
      await expect(view(page).locator('[data-rr-name]')).toHaveText('12월 3주');
      await expect(view(page).locator('[data-rr-day]')).toHaveCount(7);
      expect(await sections(page)).toEqual(['lead', 'calendar', 'lanes', 'weeks', 'quotes', 'foot']);
      expect(await view(page).locator('.rr-quotes li').count()).toBeLessThanOrEqual(3);
      await expect(view(page).locator('[data-rr-week]')).toHaveCount(1);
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
      await expect.poll(() => seen.ai.at(-1)?.from).toBe('2026-11-01');
      await expect(page).toHaveURL(/rp=month\.2026-11-01/);
      expect(seen.errors).toEqual([]);
    });
  });
}
