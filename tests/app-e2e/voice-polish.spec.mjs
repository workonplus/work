import {test, expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
// REC-말로남기기 [다듬기](요청 5457, 설계 docs/design/voice-day-record.md 12절): [＋말] 옆 단추 하나 → 서버 AI(가짜) 한 번 → 같은 칸의 글이 바뀌고 [되돌리기].
// 늦은 답 버리기 · 실패 때 글 그대로 · 듣는 중 누르기 · 일기에 문단 그대로. 받아쓰기·AI·서버는 모두 가짜다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PC = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const RAW = '어 그 오늘은 오늘은 가상지부에 갔다 음 저녁은 뭐지 국수';
const NICE = '오늘은 가상지부에 갔다.\n\n저녁은 국수.';
const FULL = [...OPERATOR_MENU_FEATURES, 'family', 'full_app', 'ai_no_cap'];

async function boot(page, {features = FULL, prefs = null} = {}) {
  // status·body: 다음 답. hold를 걸면 그 약속이 끝날 때까지 답하지 않는다.
  const ai = {calls: [], status: 200, body: {ok: true, kind: 'voice_polish', text: NICE}, hold: null}, rows = [];
  await page.addInitScript(() => {
    window.__say = [];
    class FakeRec {
      start() { window.__rec = this; this.list = []; const t = window.__say.shift(); if (t) setTimeout(() => this.say(t), 30); }
      say(text, isFinal = true) { if (this.list.length && !this.list.at(-1).isFinal) this.list.pop(); this.list.push(Object.assign([{transcript: text}], {isFinal})); this.onresult?.({resultIndex: this.list.length - 1, results: this.list}); }
      end(error) { if (this.ended) return; this.ended = true; if (error) this.onerror?.({error}); this.onend?.(); }
      stop() { window.__stops = (window.__stops || 0) + 1; if (!window.__slowStop) setTimeout(() => this.end(), 10); }
      abort() { setTimeout(() => this.end('aborted'), 10); }
    }
    delete window.SpeechRecognition; window.webkitSpeechRecognition = FakeRec;
  });
  await openHome(page, {features, beforeLoad: async () => {
    if (prefs) await installViewPrefsServer(page, prefs);
    await page.route(u => u.pathname.endsWith('/functions/v1/ai-assist'), async r => {
      let b = null; try { b = r.request().postDataJSON(); } catch { b = null; }
      if (b?.kind !== 'voice_polish') return r.fallback();
      ai.calls.push(b);
      const {status, body, hold} = ai;
      if (hold) await hold;
      return r.fulfill({status, json: body}).catch(() => {});
    });
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
      const req = r.request(), q = new URL(req.url()).searchParams;
      if (req.method() === 'POST') { const row = {id: 'n' + rows.length, attachments: [], metadata: {}, doc: null, updated_at: '2026-10-06T01:00:00Z', ...req.postDataJSON()}; rows.push(row); return r.fulfill({status: 201, json: [row]}); }
      if (q.get('kind') !== 'eq.diary') return r.fallback();
      if (req.method() === 'GET') return r.fulfill({json: rows.filter(n => n.kind === 'diary')});
      const at = rows.findIndex(n => n.kind === 'diary');
      if (req.method() === 'DELETE') return r.fulfill({json: rows.splice(at, 1)});
      Object.assign(rows[at], req.postDataJSON(), {updated_at: '2026-10-06T01:00:0' + (rows.edits = (rows.edits || 0) + 1) + 'Z'});
      return r.fulfill({json: [rows[at]]});
    });
  }});
  return {ai, rows};
}
const sheet = page => page.locator('dialog#voiceSheet');
const area = page => sheet(page).locator('[data-vw-text]');
const status = page => sheet(page).locator('[data-vw-status]');
const polish = page => sheet(page).locator('[data-vw-polish]');
const put = page => sheet(page).locator('[data-vw-put]');
const later = () => { let go; const wait = new Promise(done => { go = done; }); return {wait, go}; };
/** 홈 [말] → 가짜로 말하고(say) → [그만]. */
async function speak(page, say = RAW, {stop = true} = {}) {
  await page.evaluate(t => { window.__say.push(t); }, say);
  await page.locator('#journalRoot .journal-head [data-journal-voice]').click();
  await expect(area(page)).toHaveValue(say);
  if (stop) { await status(page).getByRole('button', {name: '그만'}).click(); await expect(status(page)).toBeHidden(); }
}
/** 답이 화면까지 간 뒤를 본다: 응답을 받고 그 뒤 그리기 두 번. */
const settle = page => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0)))));

for (const [name, width, height] of [['폰', 344, 760], ['폰', 412, 900], ['폴드', 690, 830], ['PC', 1280, 860]]) {
  test.describe(`${name} ${width}`, () => {
    test.use({userAgent: PC, viewport: {width, height}});

    test('자리는 처음부터 · 누르면 기다림 → 같은 칸의 글이 바뀜 → [되돌리기]는 원래 글 그대로, 저장은 하지 않음', async ({page}) => {
      await page.emulateMedia({reducedMotion: 'reduce'});
      const {ai, rows} = await boot(page), hold = later();
      ai.hold = hold.wait;
      await page.locator('#journalRoot .journal-head [data-journal-voice]').click();
      await expect(polish(page)).toHaveText('다듬기');
      await expect(polish(page)).toBeDisabled(); // 글이 없다
      const spot = () => sheet(page).evaluate(el => { const a = el.querySelector('[data-vw-more]').getBoundingClientRect(), b = el.querySelector('[data-vw-polish]').getBoundingClientRect(); return {gap: Math.round(b.left - a.right), left: Math.round(b.left), width: Math.round(b.width), line: Math.abs(a.top - b.top) < 1}; });
      const first = await spot();
      expect(first.line).toBe(true); expect(first.gap).toBeGreaterThan(0); expect(first.gap).toBeLessThan(20);
      await page.evaluate(t => { window.__rec.say(t); }, RAW);
      await expect(area(page)).toHaveValue(RAW);
      await expect(polish(page)).toBeEnabled();
      await status(page).getByRole('button', {name: '그만'}).click();
      await expect(status(page)).toBeHidden();
      await polish(page).click();
      await expect(status(page)).toHaveText('다듬는 중…');
      await expect(polish(page)).toBeDisabled(); await expect(polish(page)).toHaveAttribute('aria-busy', 'true');
      await expect(area(page)).toHaveValue(RAW);
      expect(await spot()).toEqual(first);
      hold.go();
      await expect(area(page)).toHaveValue(NICE);
      await expect(status(page)).toContainText('다듬었어요');
      expect(await spot()).toEqual(first);
      const bad = await sheet(page).evaluate(el => [...el.querySelectorAll('.vw-row button, .vw-status button')].filter(b => { const r = b.getBoundingClientRect(), o = el.getBoundingClientRect(); return r.width && (r.left < o.left || r.right > o.right + .5 || r.bottom > o.bottom + .5 || b.scrollWidth > b.clientWidth + 1); }).map(b => b.textContent));
      expect(bad).toEqual([]);
      await status(page).getByRole('button', {name: '되돌리기'}).click();
      await expect(area(page)).toHaveValue(RAW);
      await expect(status(page)).toBeHidden();
      await expect(polish(page)).toBeEnabled();
      expect(ai.calls).toEqual([{kind: 'voice_polish', text: RAW}]);
      expect(rows).toEqual([]);
    });
  });
}

test.describe('다듬기 412', () => {
  test.use({userAgent: PC, viewport: {width: 412, height: 900}});

  test('듣는 중에 누르면 먼저 멈추고 마지막 말까지 받은 글을 다듬는다. 바로 넣기를 켠 사람도 저절로 넣지 않는다', async ({page}) => {
    const {ai, rows} = await boot(page, {prefs: {voice_auto: true}});
    await speak(page, '어 앞 말', {stop: false});
    await page.evaluate(() => { window.__slowStop = true; });
    await polish(page).click();
    await expect(status(page)).toHaveText('듣기를 마치는 중…');
    await expect(polish(page)).toBeDisabled();
    expect(ai.calls).toEqual([]);
    ai.body = {ok: true, kind: 'voice_polish', text: '앞 말 마지막 말.'};
    await page.evaluate(() => { window.__rec.say('마지막 말'); window.__rec.end(); });
    await expect(area(page)).toHaveValue('앞 말 마지막 말.');
    await expect(status(page)).toContainText('다듬었어요');
    expect(ai.calls).toEqual([{kind: 'voice_polish', text: '어 앞 말 마지막 말'}]);
    expect(await page.evaluate(() => window.__stops)).toBe(1);
    await page.clock.runFor(5000);
    await expect(sheet(page)).toBeVisible();
    expect(rows).toEqual([]);
  });

  test('말하고 바로 넣기: [그만] 뒤 저절로 넣을 때 다듬지 않는다', async ({page}) => {
    const {ai, rows} = await boot(page, {prefs: {voice_auto: true}});
    await speak(page, '어 운전 중 말', {stop: false});
    await status(page).getByRole('button', {name: '그만'}).click();
    await expect(status(page)).toContainText('초 뒤 일기에 넣어요');
    await page.clock.runFor(3500);
    await expect(sheet(page)).toHaveCount(0);
    expect(rows[0].raw_text).toBe('· 10:00 어 운전 중 말');
    expect(ai.calls).toEqual([]);
  });

  test('기다리는 동안 글을 고치면 늦은 답을 버린다. [＋말]도 같다', async ({page}) => {
    const {ai} = await boot(page), one = later(), two = later();
    await speak(page);
    ai.hold = one.wait;
    await polish(page).click();
    await expect(status(page)).toHaveText('다듬는 중…');
    await area(page).fill('내가 고친 글');
    await expect(status(page)).toHaveText('글이 바뀌어 다듬기를 멈췄어요');
    await expect(polish(page)).toBeEnabled();
    let came = page.waitForResponse(r => r.url().endsWith('/ai-assist') && r.request().postDataJSON()?.kind === 'voice_polish');
    one.go(); await (await came).finished(); await settle(page);
    await expect(area(page)).toHaveValue('내가 고친 글');
    await expect(status(page)).toHaveText('글이 바뀌어 다듬기를 멈췄어요');

    ai.hold = two.wait;
    await polish(page).click();
    await expect(status(page)).toHaveText('다듬는 중…');
    await sheet(page).locator('[data-vw-more]').click();
    await expect(status(page)).toContainText('듣는 중…');
    came = page.waitForResponse(r => r.url().endsWith('/ai-assist') && r.request().postDataJSON()?.kind === 'voice_polish');
    two.go(); await (await came).finished(); await settle(page);
    await expect(area(page)).toHaveValue('내가 고친 글');
    await expect(status(page)).toContainText('듣는 중…');
  });

  test('기다리는 동안 [넣기]는 보이는 글을 넣고, 창을 닫으면 원래 글이 [다시 열기]로 남는다', async ({page}) => {
    const {ai, rows} = await boot(page), hold = later();
    ai.hold = hold.wait;
    await speak(page, '넣을 글');
    await polish(page).click();
    await expect(status(page)).toHaveText('다듬는 중…');
    await put(page).click();
    await expect(sheet(page)).toHaveCount(0);
    expect(rows[0].raw_text).toBe('· 10:00 넣을 글');
    await speak(page, '닫을 글');
    await polish(page).click();
    await expect(status(page)).toHaveText('다듬는 중…');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    hold.go(); await expect.poll(() => ai.calls.length).toBe(2); await settle(page);
    await page.getByRole('button', {name: '다시 열기'}).click();
    await expect(area(page)).toHaveValue('닫을 글');
    expect(rows).toHaveLength(1);
  });

  test('실패·상한·꺼짐·배포 전: 글 그대로, 쉬운 한 줄, 다시 누를 수 있다. 고칠 것이 없으면 그렇게 알린다', async ({page}) => {
    const {ai} = await boot(page);
    await speak(page);
    for (const [code, error, text] of [[502, 'ai_invalid_response', '다듬지 못했어요 · 글은 그대로예요'], [429, 'daily_limit', '오늘 AI를 쓸 수 있는 횟수를 다 썼어요'],
      [429, 'monthly_limit', '이번 달 AI 한도를 다 써서 다듬을 수 없어요'], [403, 'feature_off', '이 계정에서는 다듬기를 쓸 수 없어요'], [400, 'unsupported_kind', '다듬기가 아직 준비되지 않았어요']]) {
      Object.assign(ai, {status: code, body: {ok: false, error, message: 'x'}});
      await polish(page).click();
      await expect(status(page)).toHaveText(text);
      await expect(area(page)).toHaveValue(RAW);
      await expect(polish(page)).toBeEnabled();
    }
    Object.assign(ai, {status: 200, body: {ok: true, kind: 'voice_polish', text: RAW}});
    await polish(page).click();
    await expect(status(page)).toHaveText('다듬을 곳이 없어요');
    await area(page).fill('');
    await expect(polish(page)).toBeDisabled();
  });

  test('다듬은 글을 일기에 넣으면 문단마다 한 줄, [되돌리기]는 그 줄들만 뺀다', async ({page}) => {
    const {rows} = await boot(page);
    rows.push({id: 'd0', kind: 'diary', journal_day: '2026-10-06', raw_text: '아침에 쓴 글', doc: null, attachments: [], metadata: {}, updated_at: '2026-10-06T00:30:00Z'});
    await speak(page);
    await polish(page).click();
    await expect(area(page)).toHaveValue(NICE);
    await put(page).click();
    await expect(sheet(page)).toHaveCount(0);
    expect(rows[0].raw_text).toBe('아침에 쓴 글\n· 10:00 오늘은 가상지부에 갔다.\n저녁은 국수.');
    await page.getByRole('button', {name: '되돌리기'}).click();
    await expect.poll(() => rows[0].raw_text).toBe('아침에 쓴 글');
  });

  test('운영자 기능이 없는 계정에는 [다듬기]가 처음부터 없다', async ({page}) => {
    asUser(page);
    await boot(page, {features: ['ai_on']});
    await speak(page, '가상 글');
    await expect(sheet(page).locator('[data-vw-more]')).toBeVisible();
    await expect(polish(page)).toHaveCount(0);
  });
});
