import {test, expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
// REC-말로남기기(요청 4213, 설계 docs/design/voice-day-record.md, 시안 ②-A): 홈 머리 줄 [말] → '말로 남기기' 아래 판(받아 쓴 글 + 넣을 곳 칩 + [넣기]).
// 요청 5457: 넣을 곳 일기 · 노트 · 가족노트(가족 기능 있는 계정만) · 업무노트, 사용자가 [그만]할 때까지 이어 듣기(브라우저·폰 앱 2판 KPTUVoice/2).
// 받아쓰기는 가짜만 쓴다: 브라우저는 가짜 webkitSpeechRecognition, 폰 앱은 가짜 다리(KPTUAppShell 'voice:listen' → 'voice:text:<JSON>').
// 마이크를 쥐는 길(getUserMedia)은 한 번도 불리지 않아야 한다(2026-12-09 '녹음은 앱 밖에서만').
// 시계: 2026-10-06 10:00 KST(home-entry.mjs 기본) → 일기 줄은 '· 10:00 …'.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PC = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const APP = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 KPTUAndroid/0.5.51 KPTUVoice/1';
const APP2 = APP.replace('KPTUAndroid/0.5.51 KPTUVoice/1', 'KPTUAndroid/0.5.73 KPTUVoice/2');
const OLD_APP = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 KPTUAndroid/0.5.47';

// 브라우저 받아쓰기 흉내: start() 뒤 window.__say에 넣은 말을 확정 결과로 돌려주고 계속 듣는다. 끝은 [그만](stop)이나 시험(__rec.end(오류))이 낸다.
// window.__rec = 지금 받아쓰기(say(글, 확정?)·end(오류?)), __recStarts = 시작한 수. speech=false면 받아쓰기 없는 브라우저.
async function fakeSpeech(page, {speech = true} = {}) {
  await page.addInitScript(speech => {
    window.__micAsked = 0;
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) md.getUserMedia = async () => { window.__micAsked++; throw new Error('no mic in test'); };
    delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
    if (!speech) { try { Object.defineProperty(window, 'webkitSpeechRecognition', {value: undefined, configurable: true}); } catch {} return; }
    window.__say = [];
    window.__recStarts = 0;
    class FakeRec {
      start() {
        window.__recStarts++; window.__rec = this; this.list = [];
        const text = window.__say.shift();
        if (text) setTimeout(() => this.say(text), 30);
      }
      say(text, isFinal = true) {
        if (this.list.length && !this.list.at(-1).isFinal) this.list.pop();
        this.list.push(Object.assign([{transcript: text}], {isFinal}));
        this.onresult?.({resultIndex: this.list.length - 1, results: this.list});
      }
      end(error) { if (this.ended) return; this.ended = true; if (error) this.onerror?.({error}); this.onend?.(); }
      stop() { setTimeout(() => this.end(), 10); }
      abort() { setTimeout(() => this.end('aborted'), 10); }
    }
    window.webkitSpeechRecognition = FakeRec;
  }, speech);
}
// 폰 앱 다리 흉내: voice:listen이 오면 window.__appSay의 다음 글을 voice:text로 돌려준다. 보낸 글은 window.__sent.
async function fakeApp(page) {
  await page.addInitScript(() => {
    window.__micAsked = 0;
    const listeners = [], sent = []; window.__sent = sent; window.__appSay = [];
    // 진짜 다리처럼 보낸 차례 그대로 온다. setTimeout(0)으로 보내면 가짜 시계(page.clock, Playwright 1.55)가 잇달아 건 둘의 차례를 가끔 뒤집는다(재 보니 1,600번에 30번).
    const say = data => queueMicrotask(() => listeners.forEach(fn => fn({data})));
    window.__appPush = data => say(data);
    window.KPTUAppShell = {
      postMessage(m) { m = String(m); sent.push(m); if (m === 'voice:listen') { const t = window.__appSay.shift(); say(t == null ? 'voice:miss' : 'voice:text:' + JSON.stringify(t)); } },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    };
  });
}
// 노트·일기 서버 흉내(소유자 표 app_notes만). fail: 넣기 실패(500).
function notesServer(page, state) {
  return page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const req = r.request(), q = new URL(req.url()).searchParams;
    if (req.method() === 'POST') {
      const b = req.postDataJSON();
      state.posts.push(b);
      if (state.fail) return r.fulfill({status: 500, json: {message: 'fail'}});
      const saved = {id: b.kind + '-' + state.posts.length, title: b.title || null, archived_at: null, attachments: [], metadata: b.metadata || {}, created_at: '2026-10-06T01:00:00Z', updated_at: '2026-10-06T01:00:00Z', doc: null, ...b};
      state.rows.push(saved);
      return r.fulfill({status: 201, json: [saved]});
    }
    if (req.method() === 'GET' && q.get('kind') === 'eq.diary') {
      const day = (q.get('journal_day') || '').replace(/^eq\./, '');
      return r.fulfill({json: state.rows.filter(n => n.kind === 'diary' && (!day || n.journal_day === day))});
    }
    if (req.method() === 'DELETE' && q.get('kind') === 'eq.diary') {
      const id = (q.get('id') || '').replace(/^eq\./, ''), at = state.rows.findIndex(n => n.kind === 'diary' && n.id === id);
      state.deletes = (state.deletes || 0) + 1;
      return r.fulfill({json: at < 0 ? [] : state.rows.splice(at, 1)});
    }
    if (req.method() === 'PATCH' && q.get('kind') === 'eq.diary') {
      const b = req.postDataJSON(); state.patches.push(b);
      const row = state.rows.find(n => n.kind === 'diary'); Object.assign(row, b, {updated_at: '2026-10-06T01:00:05Z'});
      return r.fulfill({json: [row]});
    }
    // 줄 모으는 노트(가족·업무): 읽기·고치기. 다른 노트 읽기는 원래 가짜 서버로.
    const key = ['family_list', 'work_list'].find(k => q.get(`metadata->>${k}`) === 'eq.true'), id = (q.get('id') || '').replace(/^eq\./, '');
    if (req.method() === 'GET' && key) return r.fulfill({json: state.rows.filter(n => n.kind === 'note' && n.metadata?.[key] === true)});
    const own = id && state.rows.find(n => n.kind === 'note' && n.id === id);
    if (own && req.method() === 'GET') return r.fulfill({json: [own]});
    if (own && req.method() === 'PATCH') { Object.assign(own, req.postDataJSON(), {updated_at: '2026-10-06T01:00:09Z'}); return r.fulfill({json: [own]}); }
    return r.fallback();
  });
}
async function boot(page, {prefs = null, prefsOptions, family = false} = {}) {
  const state = {posts: [], patches: [], rows: [], folders: [], fail: false};
  const home = await openHome(page, {...(family ? {features: [...OPERATOR_MENU_FEATURES, 'family']} : {}), beforeLoad: async () => {
    if (prefs || prefsOptions) await installViewPrefsServer(page, prefs, prefsOptions);
    await notesServer(page, state);
    // 노트 폴더 표: 가족 노트가 아직 없으면 '가족' 폴더를 만든다(있는 길 그대로).
    await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => {
      if (r.request().method() !== 'POST') return r.fulfill({json: state.folders});
      const b = r.request().postDataJSON(), row = {id: 'folder-' + (state.folders.length + 1), parent_id: null, sort_order: 0, ...(Array.isArray(b) ? b[0] : b)};
      state.folders.push(row);
      return r.fulfill({status: 201, json: [row]});
    });
  }});
  return {state, prefs: home.prefs};
}
const voiceBtn = page => page.locator('#journalRoot .journal-head [data-journal-voice]');
const sheet = page => page.locator('dialog#voiceSheet');
const area = page => sheet(page).locator('[data-vw-text]');
const status = page => sheet(page).locator('[data-vw-status]');
const stop = page => status(page).getByRole('button', {name: '그만'}).click();
const chip = (page, d) => sheet(page).locator(`[data-vw-dest="${d}"]`);

test.describe('PC 브라우저(받아쓰기 있음) 1280', () => {
  test.use({userAgent: PC, viewport: {width: 1280, height: 860}});

  test('홈 [말] → 듣고 받은 글 → 일기에 · 10:00 줄로 넣기 → 창 닫힘·알림·되돌리기, 마이크를 쥐지 않음', async ({page}) => {
    await fakeSpeech(page);
    const {state, prefs} = await boot(page);
    await expect(voiceBtn(page)).toBeVisible();
    await expect(voiceBtn(page)).toHaveAttribute('aria-label', '말로 남기기');
    await page.evaluate(() => { window.__say.push('저녁 운동 30분 걷기 함'); });
    await voiceBtn(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('.vw-title')).toHaveText('말로 남기기');
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('저녁 운동 30분 걷기 함');
    await expect(chip(page, 'diary')).toHaveAttribute('aria-pressed', 'true');
    await expect(sheet(page).locator('[data-vw-dest]')).toHaveText(['일기', '노트', '업무노트']); // 가족 기능이 없는 계정: 가족노트 칩이 없다
    await expect(status(page)).toContainText('듣는 중…');
    await stop(page);
    await expect(status(page)).toBeHidden();
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0]).toMatchObject({kind: 'diary', journal_day: '2026-10-06', raw_text: '· 10:00 저녁 운동 30분 걷기 함', ai_export_allowed: true});
    const notice = page.locator('.kptu-notice-text', {hasText: '일기에 넣었어요'});
    await expect(notice).toBeVisible();
    await expect(page.getByRole('button', {name: '되돌리기'})).toBeVisible();
    // DAYFIX3 + HOMEFOLD2: 일기 줄 = 홈 '오늘 일기 ›' 링크의 줄 수(같은 저장 길, 홈에는 줄 목록이 없다) — 넣자마자 1줄, [되돌리기]는 그 줄만 빼서 빈 날의 행은 지운다.
    const diaryLink = page.locator('#journalRoot [data-journal-diary-open]');
    await expect(diaryLink).toHaveText('오늘 일기 1줄 ›');
    await page.getByRole('button', {name: '되돌리기'}).click();
    await expect.poll(() => state.deletes || 0).toBe(1);
    await expect(diaryLink).toHaveText('오늘 일기 ›');
    // 일기는 기본 곳이라 서버 화면 기억에 남기지 않는다.
    expect(JSON.stringify(prefs.patches)).not.toContain('voice_dest');
    expect(await page.evaluate(() => window.__micAsked)).toBe(0);
  });

  test('있던 일기 끝에 한 줄, [노트] 고르면 새 노트 + 지난번 곳을 서버에 기억 → 다시 열면 처음부터 [노트]', async ({page}) => {
    await fakeSpeech(page);
    const {state, prefs} = await boot(page);
    state.rows.push({id: 'diary-0', kind: 'diary', journal_day: '2026-10-06', raw_text: '아침에 쓴 글', doc: null, attachments: [], metadata: {}, updated_at: '2026-10-06T00:30:00Z'});
    await page.evaluate(() => { window.__say.push('점심 약속 확인'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('점심 약속 확인');
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.patches.at(-1).raw_text).toBe('아침에 쓴 글\n· 10:00 점심 약속 확인');

    await page.evaluate(() => { window.__say.push('새 아이디어 하나'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('새 아이디어 하나');
    await chip(page, 'note').click();
    await expect(chip(page, 'note')).toHaveAttribute('aria-pressed', 'true');
    await expect(chip(page, 'diary')).toHaveAttribute('aria-pressed', 'false');
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'note', title: '새 아이디어 하나', raw_text: '새 아이디어 하나'});
    await expect(page.locator('.kptu-notice-text', {hasText: '노트에 넣었어요'})).toBeVisible();
    await expect.poll(() => prefs.value?.voice_dest).toBe('note');

    // 다시 열면 칩이 처음부터 [노트](나중에 바뀌지 않음).
    await page.evaluate(() => { window.__say.push('두 번째 말'); });
    await voiceBtn(page).click();
    await expect(sheet(page)).toBeVisible();
    const first = await chip(page, 'note').getAttribute('aria-pressed');
    expect(first).toBe('true');
  });

  test('첫머리 "기억" → 처음부터 [업무노트]가 골라지고 낱말은 빠짐', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await page.evaluate(() => { window.__say.push('기억 자료 두 부 더 챙길 것'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('자료 두 부 더 챙길 것');
    await expect(chip(page, 'work')).toHaveAttribute('aria-pressed', 'true');
  });

  test('넣기 실패: 창이 닫히지 않고 글 그대로, 이유 + [다시 시도]', async ({page}) => {
    await fakeSpeech(page);
    const {state} = await boot(page);
    state.fail = true;
    await page.evaluate(() => { window.__say.push('실패해도 남는 글'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('실패해도 남는 글');
    await sheet(page).locator('[data-vw-put]').click();
    await expect(status(page)).toContainText('저장하지 못했어요');
    await expect(status(page).getByRole('button', {name: '다시 시도'})).toBeVisible();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('실패해도 남는 글');
    await expect(sheet(page).locator('[data-vw-put]')).toBeEnabled();
    state.fail = false;
    await status(page).getByRole('button', {name: '다시 시도'}).click();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('못 알아들음 → 한 줄 + [다시 말하기], 뒤로가기 = 창 닫기, 넣지 않은 글은 알림 [다시 열기]로 되찾음', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await voiceBtn(page).click();
    await stop(page);
    await expect(status(page)).toContainText('못 알아들었어요');
    await page.evaluate(() => { window.__say.push('다시 한 말'); });
    await status(page).getByRole('button', {name: '다시 말하기'}).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('다시 한 말');
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('#journalRoot')).toBeVisible();
    await expect(page.locator('.kptu-notice-text', {hasText: '넣지 않은 글을 닫았어요'})).toBeVisible();
    await page.getByRole('button', {name: '다시 열기'}).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('다시 한 말');
  });

  test('[＋말]은 글 끝에 이어 붙인다', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await page.evaluate(() => { window.__say.push('앞 말', '뒷말'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('앞 말');
    await expect(sheet(page).locator('[data-vw-more]')).toBeDisabled();
    await stop(page);
    await sheet(page).locator('[data-vw-more]').click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('앞 말 뒷말');
  });

  test('말하고 바로 넣기(켬): [그만]하면 받은 글을 3초 뒤 저절로 넣고(듣는 동안은 넣지 않음), 창을 누르면 멈춤', async ({page}) => {
    await fakeSpeech(page);
    const {state} = await boot(page, {prefs: {voice_auto: true}});
    await page.evaluate(() => { window.__say.push('운전 중 한 말'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('운전 중 한 말');
    await page.clock.runFor(4000);
    await expect(status(page)).toContainText('듣는 중…');
    await stop(page);
    await expect(sheet(page).locator('[data-vw-status]')).toContainText('초 뒤 일기에 넣어요');
    await page.clock.runFor(3500);
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'diary', raw_text: '· 10:00 운전 중 한 말'});

    await page.evaluate(() => { window.__say.push('멈출 말'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('멈출 말');
    await stop(page);
    await expect(sheet(page).locator('[data-vw-status]')).toContainText('초 뒤');
    await sheet(page).locator('[data-vw-text]').click();
    await expect(sheet(page).locator('[data-vw-status]')).toBeHidden();
    await page.clock.runFor(4000);
    await expect(sheet(page)).toBeVisible();
    expect(state.posts).toHaveLength(1);
  });
});

test.describe('직접 끌 때까지 듣기 · 가족노트 1280', () => {
  test.use({userAgent: PC, viewport: {width: 1280, height: 860}});

  test('말이 끊겨 받아쓰기가 끝나도 이어 듣는다: 앞 글이 남고 같은 말이 두 번 들어가지 않고, [그만]으로만 끝난다', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await page.evaluate(() => { window.__say.push('첫 마디'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('첫 마디');
    await page.evaluate(() => { window.__rec.say('둘째', false); window.__rec.end('no-speech'); });
    await expect(area(page)).toHaveValue('첫 마디 둘째');
    await page.evaluate(() => { window.__rec.end(); }); // 조용해서 또 끝남
    await expect.poll(() => page.evaluate(() => window.__recStarts)).toBe(3);
    await page.evaluate(() => { window.__rec.say('셋째 마디'); });
    await expect(area(page)).toHaveValue('첫 마디 둘째 셋째 마디');
    await expect(status(page)).toContainText('듣는 중…');
    expect(await page.evaluate(() => window.__recStarts)).toBe(3);
    await stop(page);
    await expect(status(page)).toBeHidden();
    expect(await page.evaluate(() => window.__recStarts)).toBe(3);
    expect(await page.evaluate(() => window.__micAsked)).toBe(0);
  });

  test('듣는 동안 고친 글을 덮어쓰지 않고 뒤에 붙인다. 듣는 중 [넣기]는 보이는 글을 넣고 듣기를 끝낸다', async ({page}) => {
    await fakeSpeech(page);
    const {state} = await boot(page);
    await page.evaluate(() => { window.__say.push('저녁 운동'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('저녁 운동');
    await area(page).fill('저녁 산책');
    await page.evaluate(() => { window.__rec.say('삼십 분', false); });
    await expect(area(page)).toHaveValue('저녁 산책 삼십 분');
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'diary', raw_text: '· 10:00 저녁 산책 삼십 분'});
    await page.evaluate(() => { window.__rec.say('늦은 말'); });
    await expect(sheet(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__recStarts)).toBe(1);
  });

  test('권한 거절은 다시 시작하지 않고 알린다. 화면이 가려지면 멈추고 글이 남으며 [이어 말하기]로 잇는다', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await page.evaluate(() => { window.__say.push('가리기 전 말'); });
    await voiceBtn(page).click();
    await expect(area(page)).toHaveValue('가리기 전 말');
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', {value: 'hidden', configurable: true});
      document.dispatchEvent(new Event('visibilitychange'));
      delete document.visibilityState;
    });
    await expect(status(page)).toContainText('화면을 벗어나 듣기를 멈췄어요');
    await expect(area(page)).toHaveValue('가리기 전 말');
    expect(await page.evaluate(() => window.__recStarts)).toBe(1);
    await page.evaluate(() => { window.__say.push('돌아온 말'); });
    await status(page).getByRole('button', {name: '이어 말하기'}).click();
    await expect(area(page)).toHaveValue('가리기 전 말 돌아온 말');
    await page.evaluate(() => { window.__rec.end('not-allowed'); });
    await expect(status(page)).toContainText('받아쓰기를 허용하지 않아');
    await expect(area(page)).toHaveValue('가리기 전 말 돌아온 말');
    expect(await page.evaluate(() => window.__recStarts)).toBe(2);
  });

  test('글 상한 4,000자에 닿으면 멈추고 상태 줄로 알린다', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await page.evaluate(() => { window.__say.push('가나다 '.repeat(999).trim()); });
    await voiceBtn(page).click();
    await expect(status(page)).toContainText('듣는 중…');
    await page.evaluate(() => { window.__rec.say('마지막으로 넘치는 말'); });
    await expect(status(page)).toContainText('4,000자가 되어 듣기를 멈췄어요');
    expect(await area(page).evaluate(el => [...el.value].length)).toBeLessThanOrEqual(4000);
    expect(await page.evaluate(() => window.__recStarts)).toBe(1);
  });

  test('가족 기능이 있는 계정: 칩 넷, 첫머리 "가족"은 듣는 동안 바로 [가족노트], 노트가 없어도 창 없이 넣고 되돌리기, 기억 값이 거절돼도 오류가 보이지 않는다', async ({page}) => {
    await fakeSpeech(page);
    const {state} = await boot(page, {family: true, prefs: {voice_dest: 'work'}, prefsOptions: {denyValues: {voice_dest: ['family']}}});
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-dest]')).toHaveText(['일기', '노트', '가족노트', '업무노트']);
    await expect(chip(page, 'work')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => { window.__rec.say('가족 가상 저녁', false); });
    await expect(chip(page, 'family')).toHaveAttribute('aria-pressed', 'true');
    await expect(area(page)).toHaveValue('가상 저녁');
    await page.evaluate(() => { window.__rec.say('가족 가상 저녁 일곱 시'); });
    await expect(area(page)).toHaveValue('가상 저녁 일곱 시');
    // 직접 바꾸면 그대로 두고, 그 뒤 말도 그 곳에 이어 붙는다.
    await chip(page, 'diary').click();
    await page.evaluate(() => { window.__rec.say('예약함'); });
    await expect(area(page)).toHaveValue('가상 저녁 일곱 시 예약함');
    await expect(chip(page, 'diary')).toHaveAttribute('aria-pressed', 'true');
    await chip(page, 'family').click();
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'note', raw_text: '☐ 가상 저녁 일곱 시 예약함', ai_export_allowed: false, metadata: {family_list: true}});
    expect(state.folders.map(f => f.name)).toEqual(['가족']);
    await expect(page.locator('.kptu-notice-text', {hasText: '가족노트에 넣었어요'})).toBeVisible();
    await page.getByRole('button', {name: '되돌리기'}).click();
    await expect.poll(() => state.rows.find(n => n.metadata?.family_list)?.raw_text).toBe('');
    await expect(page.locator('.kptu-notice-text', {hasText: /못했|오류|실패/})).toHaveCount(0);
  });

  test('업무노트에 넣으면 업무 노트에 한 줄, 다음에 열면 처음부터 [업무노트]', async ({page}) => {
    await fakeSpeech(page);
    const {state, prefs} = await boot(page, {family: true});
    await page.evaluate(() => { window.__say.push('업무노트 가상 자료 두 부'); });
    await voiceBtn(page).click();
    await expect(chip(page, 'work')).toHaveAttribute('aria-pressed', 'true');
    await sheet(page).locator('[data-vw-put]').click();
    await expect(page.locator('.kptu-notice-text', {hasText: '업무노트에 넣었어요'})).toBeVisible();
    expect(state.posts.at(-1)).toMatchObject({kind: 'note', raw_text: '☐ 가상 자료 두 부', metadata: {work_list: true}});
    await expect.poll(() => prefs.value?.voice_dest).toBe('work');
    await voiceBtn(page).click();
    await expect(sheet(page)).toBeVisible();
    expect(await chip(page, 'work').getAttribute('aria-pressed')).toBe('true');
  });
});

for (const [name, width, height] of [['폰', 344, 760], ['폰', 412, 900], ['폰', 414, 896], ['폴드', 690, 830], ['폴드', 880, 760], ['PC', 1280, 860]]) {
  test.describe(`창 자리 ${name} ${width}`, () => {
    test.use({userAgent: PC, viewport: {width, height}});
    test('칩 넷과 [넣기]가 넘치거나 잘리지 않고, 긴 글(약 4,000자)·낮은 화면에서도 보인다', async ({page}) => {
      await page.emulateMedia({reducedMotion: 'reduce'});
      await fakeSpeech(page);
      await boot(page, {family: true});
      const long = '긴 말로 남긴 글 '.repeat(395).trim();
      const fits = async () => {
        const bad = await sheet(page).evaluate(el => {
          const box = el.getBoundingClientRect(), out = [];
          if (el.scrollWidth > el.clientWidth + 1) out.push('가로 넘침');
          for (const b of el.querySelectorAll('[data-vw-dest],[data-vw-put]')) {
            const r = b.getBoundingClientRect(), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            if (r.left < box.left - .5 || r.right > box.right + .5 || r.top < box.top - .5 || r.bottom > box.bottom + .5 || b.scrollWidth > b.clientWidth + 1) out.push(b.textContent + ' 자리');
            if (hit !== b && !b.contains(hit)) out.push(b.textContent + ' 가림');
          }
          return out;
        });
        expect(bad).toEqual([]);
      };
      await voiceBtn(page).click();
      await expect(sheet(page).locator('[data-vw-dest]')).toHaveText(['일기', '노트', '가족노트', '업무노트']);
      await fits();
      await page.evaluate(text => { window.__rec.say(text); }, long);
      await expect(area(page)).toHaveValue(long);
      await expect(status(page)).toContainText('듣는 중…');
      await fits();
      // 듣는 동안 새 말이 있는 끝이 보인다.
      expect(await area(page).evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThanOrEqual(2);
      await page.setViewportSize({width, height: 360}); // 자판이 올라온 것처럼 낮은 화면
      await fits();
    });
  });
}

test.describe('받아쓰기 없는 브라우저 1280', () => {
  test.use({userAgent: PC, viewport: {width: 1280, height: 860}});
  test('홈 머리 줄에 [말] 단추를 그리지 않는다', async ({page}) => {
    await fakeSpeech(page, {speech: false});
    await boot(page);
    await expect(page.locator('#journalRoot .journal-head')).toBeVisible();
    await expect(voiceBtn(page)).toHaveCount(0);
  });
});

test.describe('옛 폰 앱(받아쓰기 다리 없음) 412', () => {
  test.use({userAgent: OLD_APP, viewport: {width: 412, height: 900}});
  test('[말] 단추가 없다', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    await expect(page.locator('#journalRoot .journal-head')).toBeVisible();
    await expect(voiceBtn(page)).toHaveCount(0);
  });
});

test.describe('폰 앱 412', () => {
  test.use({userAgent: APP, viewport: {width: 412, height: 900}});

  test('홈 [말] → 앱 받아쓰기 창(voice:listen) → 받은 글로 판이 열리고, 판은 하단바 위·넣기 줄이 맨 아래, 넣으면 voice:done', async ({page}) => {
    await page.emulateMedia({reducedMotion: 'reduce'}); // 판이 올라오는 움직임 없이 자리를 잰다
    await fakeApp(page);
    const {state} = await boot(page);
    await expect(voiceBtn(page)).toBeVisible();
    // 폰 틀: 찾기 돋보기 바로 앞.
    await expect(page.locator('#journalRoot .journal-head [data-journal-voice] + [data-journal-find]')).toHaveCount(1);
    await page.evaluate(() => { window.__appSay.push('오후 가상지부 방문 때 자료 두 부 더 챙길 것'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('오후 가상지부 방문 때 자료 두 부 더 챙길 것');
    expect(await page.evaluate(() => window.__sent)).toContain('voice:listen');
    const tabs = await page.locator('nav.mobile-tabs').boundingBox();
    const box = await sheet(page).boundingBox();
    const row = await sheet(page).locator('.vw-dests').boundingBox();
    if (tabs) expect(box.y + box.height).toBeLessThanOrEqual(tabs.y + 1);
    expect(row.y + row.height).toBeLessThanOrEqual(box.y + box.height);
    expect(row.y).toBeGreaterThan(box.y + box.height / 2); // 엄지 닿는 아래쪽
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'diary', raw_text: '· 10:00 오후 가상지부 방문 때 자료 두 부 더 챙길 것'});
    await page.clock.runFor(3000);
    await expect.poll(() => page.evaluate(() => window.__sent)).toContain('voice:done');
    expect(await page.evaluate(() => window.__micAsked)).toBe(0);
  });

  test('위젯 [말]: 앱이 먼저 보낸 받은 글(voice:text)로 판이 열린다, voice:none이면 빈 판(자판으로)', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    // 앱은 화면이 다리를 붙였다고 알린 뒤(write:hello)에만 받은 글을 보낸다(MainActivity flushVoice) — 시험도 같은 차례로.
    await expect.poll(() => page.evaluate(() => window.__sent.includes('write:hello'))).toBe(true);
    await page.evaluate(() => window.__appPush('voice:text:' + JSON.stringify('위젯에서 한 말')));
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('위젯에서 한 말');
    await sheet(page).locator('[data-vw-close]').click();
    await expect(sheet(page)).toHaveCount(0);
    await page.getByRole('button', {name: '다시 열기'}).waitFor().catch(() => {});
    await page.evaluate(() => window.__appPush('voice:none'));
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('');
    await expect(sheet(page).locator('[data-vw-text]')).toBeFocused();
  });
});

// 폰 앱 2판(KPTUVoice/2): 앱 안에서 이어 듣기. 다리 모양은 docs/design/voice-day-record.md 11-3절.
test.describe('새 폰 앱(이어 듣기) 412', () => {
  test.use({userAgent: APP2, viewport: {width: 412, height: 900}});
  const push = (page, data) => page.evaluate(d => window.__appPush(d), data);
  const sent = page => page.evaluate(() => window.__sent);
  const listenNo = async page => { await expect.poll(async () => (await sent(page)).filter(m => m.startsWith('voice:listen:2:')).length).toBeGreaterThan(0); return Number((await sent(page)).filter(m => m.startsWith('voice:listen:2:')).at(-1).split(':')[3]); };

  test('홈 [말] → 창이 먼저 열리고 앱이 듣기 시작하면 듣는 중 → 부분·확정 글 → [그만] → 마지막 말까지, 늦은 글은 버림', async ({page}) => {
    await fakeApp(page);
    const {state} = await boot(page, {family: true});
    await expect.poll(async () => (await sent(page)).filter(m => m === 'voice:hello:2' || m === 'write:hello')).toEqual(['voice:hello:2', 'write:hello']);
    await voiceBtn(page).click();
    await expect(sheet(page)).toBeVisible();
    const n = await listenNo(page);
    expect(await sent(page)).not.toContain('voice:listen');
    await expect(status(page)).toContainText('듣기 준비 중…');
    await push(page, `voice:on:${n}`);
    await expect(status(page)).toContainText('듣는 중…');
    await push(page, `voice:part:${n}:"업무 가상"`);
    await expect(area(page)).toHaveValue('가상');
    await expect(chip(page, 'work')).toHaveAttribute('aria-pressed', 'true');
    await push(page, `voice:final:${n}:"업무 가상 자료"`);
    await push(page, `voice:part:${n}:"두"`);
    await expect(area(page)).toHaveValue('가상 자료 두');
    await stop(page);
    expect(await sent(page)).toContain(`voice:stop:${n}`);
    await push(page, `voice:final:${n}:"두 부"`);
    await push(page, `voice:off:${n}:stop`);
    await expect(status(page)).toBeHidden();
    await expect(area(page)).toHaveValue('가상 자료 두 부');
    await push(page, `voice:final:${n}:"늦은 말"`);
    await sheet(page).locator('[data-vw-put]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'note', raw_text: '☐ 가상 자료 두 부', metadata: {work_list: true}});
    await push(page, `voice:part:${n}:"닫힌 뒤 글"`);
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(sheet(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.__micAsked)).toBe(0);
  });

  test('위젯 [말](voice:open) → 창이 열리고 듣기를 부탁, 앱이 뒤로 가면(away) 받은 글이 남음, 닫으면 듣기도 끝', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    await expect.poll(async () => (await sent(page)).includes('write:hello')).toBe(true);
    await push(page, 'voice:open');
    await expect(sheet(page)).toBeVisible();
    const n = await listenNo(page);
    await push(page, `voice:on:${n}`);
    await push(page, `voice:part:${n}:"위젯에서 한 말"`);
    await push(page, `voice:off:${n}:away`);
    await expect(status(page)).toContainText('화면을 벗어나 듣기를 멈췄어요');
    await expect(area(page)).toHaveValue('위젯에서 한 말');
    await status(page).getByRole('button', {name: '이어 말하기'}).click();
    await expect.poll(() => listenNo(page)).toBe(n + 1);
    await push(page, `voice:part:${n}:"지난 듣기 글"`);
    await push(page, `voice:on:${n + 1}`);
    await expect(area(page)).toHaveValue('위젯에서 한 말');
    await sheet(page).locator('[data-vw-close]').click();
    await expect(sheet(page)).toHaveCount(0);
    expect(await sent(page)).toContain(`voice:stop:${n + 1}`);
    await page.clock.runFor(3000);
    await expect.poll(async () => (await sent(page)).includes('voice:done')).toBe(true);
  });

  test('마이크를 거절한 사람: 앱이 시스템 받아쓰기 창으로 받은 글(final+off)도 같은 창에 들어온다, 취소는 줄만 비움', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    await voiceBtn(page).click();
    const n = await listenNo(page);
    await push(page, `voice:final:${n}:"한 번에 받은 글"`);
    await push(page, `voice:off:${n}:stop`);
    await expect(area(page)).toHaveValue('한 번에 받은 글');
    await expect(status(page)).toBeHidden();
    await sheet(page).locator('[data-vw-more]').click();
    await expect.poll(() => listenNo(page)).toBe(n + 1);
    await push(page, `voice:off:${n + 1}:cancel`);
    await expect(status(page)).toBeHidden();
    await expect(area(page)).toHaveValue('한 번에 받은 글');
    await expect(sheet(page).locator('[data-vw-more]')).toBeEnabled();
  });

  test('앱 다리 흉내는 보낸 차례를 지킨다: 시계가 다른 타이머를 처리하는 틈에 보낸 마지막 말을 바로 뒤의 끝이 앞지르지 않는다', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    await voiceBtn(page).click();
    const n = await listenNo(page);
    await page.evaluate(n => new Promise(done => {
      window.__got = [];
      window.KPTUAppShell.addEventListener('message', event => { window.__got.push(event.data.split(':')[1]); if (window.__got.length === 2) done(); });
      const clock = window.__pwClock.controller, first = clock._callFirstTimer;
      let ready = false;
      clock._callFirstTimer = async to => {
        const result = await first.call(clock, to);
        if (ready) { clock._callFirstTimer = first; window.__appPush(`voice:off:${n}:stop`); }
        ready &&= clock._callFirstTimer !== first;
        return result;
      };
      setTimeout(() => { ready = true; window.__appPush(`voice:final:${n}:"한 번에 받은 글"`); }, 0);
    }), n);
    expect(await page.evaluate(() => window.__got)).toEqual(['final', 'off']);
    await expect(area(page)).toHaveValue('한 번에 받은 글');
  });

  // 앱은 늘 마지막 말 → 끝 차례로 보낸다(VoiceFlow.finish). 아래는 앱의 답이 상한(5초)보다 늦었거나 차례가 어긋난 때에도 말이 사라지지 않는지 본다.
  const heard = async (page, options) => {
    await fakeApp(page);
    const {state} = await boot(page, options);
    await voiceBtn(page).click();
    const n = await listenNo(page);
    await push(page, `voice:part:${n}:"업무 가상 자료 두"`);
    await expect(area(page)).toHaveValue('가상 자료 두');
    await stop(page);
    return {n, state};
  };

  test('마지막 말이 끝보다 늦게 와도 잃지 않는다: 보이던 부분 말을 갈아 끼우고 겹치지 않는다', async ({page}) => {
    const {n} = await heard(page);
    await page.clock.runFor(5100); // 앱이 답하지 않아 창이 먼저 듣기를 끝냄
    await expect(status(page)).toBeHidden();
    await expect(area(page)).toHaveValue('가상 자료 두');
    await push(page, `voice:final:${n}:"업무 가상 자료 두 부"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부');
    await expect(chip(page, 'work')).toHaveAttribute('aria-pressed', 'true');
    await push(page, `voice:final:${n}:"더 챙김"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부 더 챙김');
    await push(page, `voice:off:${n}:stop`); // 앱의 끝 뒤에는 더 받지 않는다
    await push(page, `voice:final:${n}:"늦은 말"`);
    await page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    await expect(area(page)).toHaveValue('가상 자료 두 부 더 챙김');
  });

  test('아무 말도 없이 끝난 줄 알았는데 마지막 말이 오면 글이 들어오고 못 알아들음 줄이 사라진다', async ({page}) => {
    await fakeApp(page);
    await boot(page);
    await voiceBtn(page).click();
    const n = await listenNo(page);
    await push(page, `voice:off:${n}:stop`);
    await expect(status(page)).toContainText('못 알아들었어요');
    await push(page, `voice:final:${n}:"한 번에 받은 글"`);
    await expect(area(page)).toHaveValue('한 번에 받은 글');
    await expect(status(page)).toBeHidden();
  });

  test('끝난 뒤 글을 고쳤거나 [＋말]·[넣기]를 눌렀으면 늦은 마지막 말을 버린다. 넣을 곳만 바꿨으면 그 곳을 두고 받는다', async ({page}) => {
    const {n, state} = await heard(page);
    await push(page, `voice:off:${n}:stop`);
    await expect(status(page)).toBeHidden();
    await chip(page, 'note').click();
    await push(page, `voice:final:${n}:"업무 가상 자료 두 부"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부');
    await expect(chip(page, 'note')).toHaveAttribute('aria-pressed', 'true');
    await area(page).fill('고친 글');
    await push(page, `voice:final:${n}:"늦은 말"`);
    await sheet(page).locator('[data-vw-more]').click();
    await expect.poll(() => listenNo(page)).toBe(n + 1);
    await push(page, `voice:final:${n}:"지난 듣기 말"`);
    await push(page, `voice:part:${n + 1}:"새 말"`);
    await expect(area(page)).toHaveValue('고친 글 새 말');
    await push(page, `voice:off:${n + 1}:stop`);
    await expect(status(page)).toBeHidden();
    await sheet(page).locator('[data-vw-put]').click();
    await push(page, `voice:final:${n + 1}:"넣은 뒤 말"`);
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.map(p => p.raw_text)).toEqual(['고친 글 새 말']);
  });

  test("'바로 넣기'를 세는 중에 온 늦은 마지막 말은 3초를 다시 세어 함께 넣고, 사람이 멈춘 뒤면 다시 세지 않는다", async ({page}) => {
    const {n, state} = await heard(page, {prefs: {voice_auto: true}});
    await push(page, `voice:off:${n}:stop`);
    await expect(status(page)).toContainText('초 뒤');
    await chip(page, 'work').click(); // 창 안을 누르면 세기를 멈춤
    await expect(status(page)).toBeHidden();
    await push(page, `voice:final:${n}:"업무 가상 자료 두 부"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부');
    await page.clock.runFor(4000);
    await expect(status(page)).toBeHidden();
    expect(state.posts).toHaveLength(0);
    await sheet(page).locator('[data-vw-more]').click();
    await expect.poll(() => listenNo(page)).toBe(n + 1);
    await push(page, `voice:part:${n + 1}:"더"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부 더');
    await push(page, `voice:off:${n + 1}:stop`);
    await expect(status(page)).toContainText('초 뒤');
    await page.clock.runFor(1500);
    await push(page, `voice:final:${n + 1}:"더 챙김"`);
    await expect(area(page)).toHaveValue('가상 자료 두 부 더 챙김');
    await expect(status(page)).toContainText('3초 뒤');
    await page.clock.runFor(3500);
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.map(p => p.raw_text)).toEqual(['☐ 가상 자료 두 부 더 챙김']);
  });
});
