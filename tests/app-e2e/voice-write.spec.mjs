import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
// REC-말로남기기(요청 4213, 설계 docs/design/voice-day-record.md, 시안 ②-A): 홈 머리 줄 [말] → '말로 남기기' 아래 판(받아 쓴 글 + 넣을 곳 칩 셋 + [넣기]).
// 받아쓰기는 가짜만 쓴다: 브라우저는 가짜 webkitSpeechRecognition, 폰 앱은 가짜 다리(KPTUAppShell 'voice:listen' → 'voice:text:<JSON>').
// 마이크를 쥐는 길(getUserMedia)은 한 번도 불리지 않아야 한다(2026-12-09 '녹음은 앱 밖에서만').
// 시계: 2026-10-06 10:00 KST(home-entry.mjs 기본) → 일기 줄은 '· 10:00 …'.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const PC = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
const APP = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 KPTUAndroid/0.5.51 KPTUVoice/1';
const OLD_APP = 'Mozilla/5.0 (Linux; Android 14; SM-F956N; wv) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36 KPTUAndroid/0.5.47';

// 브라우저 받아쓰기 흉내: start() 뒤 window.__say에 넣은 말을 결과로 돌려준다(없으면 못 알아들음). speech=false면 받아쓰기 없는 브라우저.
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
        window.__recStarts++;
        const text = window.__say.shift();
        setTimeout(() => {
          if (text) {
            const alt = {transcript: text};
            const result = Object.assign([alt], {isFinal: true});
            this.onresult?.({resultIndex: 0, results: [result]});
          } else this.onerror?.({error: 'no-speech'});
          this.onend?.();
        }, 30);
      }
      stop() {}
      abort() {}
    }
    window.webkitSpeechRecognition = FakeRec;
  }, speech);
}
// 폰 앱 다리 흉내: voice:listen이 오면 window.__appSay의 다음 글을 voice:text로 돌려준다. 보낸 글은 window.__sent.
async function fakeApp(page) {
  await page.addInitScript(() => {
    window.__micAsked = 0;
    const listeners = [], sent = []; window.__sent = sent; window.__appSay = [];
    const say = data => setTimeout(() => listeners.forEach(fn => fn({data})), 0);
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
    return r.fallback();
  });
}
async function boot(page, {prefs = null} = {}) {
  const state = {posts: [], patches: [], rows: [], fail: false};
  const home = await openHome(page, {beforeLoad: async () => {
    if (prefs) await installViewPrefsServer(page, prefs);
    await notesServer(page, state);
  }});
  return {state, prefs: home.prefs};
}
const voiceBtn = page => page.locator('#journalRoot .journal-head [data-journal-voice]');
const sheet = page => page.locator('dialog#voiceSheet');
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
    await expect(sheet(page).locator('[data-vw-dest]')).toHaveText(['일기', '노트', '업무 · 기억할 것']);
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

  test('첫머리 "기억" → 처음부터 [업무 · 기억할 것]이 골라지고 낱말은 빠짐', async ({page}) => {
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
    await sheet(page).locator('[data-vw-put]').click();
    const status = sheet(page).locator('[data-vw-status]');
    await expect(status).toContainText('저장하지 못했어요');
    await expect(status.getByRole('button', {name: '다시 시도'})).toBeVisible();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('실패해도 남는 글');
    await expect(sheet(page).locator('[data-vw-put]')).toBeEnabled();
    state.fail = false;
    await status.getByRole('button', {name: '다시 시도'}).click();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('못 알아들음 → 한 줄 + [다시 말하기], 뒤로가기 = 창 닫기, 넣지 않은 글은 알림 [다시 열기]로 되찾음', async ({page}) => {
    await fakeSpeech(page);
    await boot(page);
    await voiceBtn(page).click();
    const status = sheet(page).locator('[data-vw-status]');
    await expect(status).toContainText('못 알아들었어요');
    await page.evaluate(() => { window.__say.push('다시 한 말'); });
    await status.getByRole('button', {name: '다시 말하기'}).click();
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
    await sheet(page).locator('[data-vw-more]').click();
    await expect(sheet(page).locator('[data-vw-text]')).toHaveValue('앞 말 뒷말');
  });

  test('말하고 바로 넣기(켬): 받은 글을 3초 뒤 저절로 넣고, 창을 누르면 멈춤', async ({page}) => {
    await fakeSpeech(page);
    const {state} = await boot(page, {prefs: {voice_auto: true}});
    await page.evaluate(() => { window.__say.push('운전 중 한 말'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-status]')).toContainText('초 뒤 일기에 넣어요');
    await page.clock.runFor(3500);
    await expect(sheet(page)).toHaveCount(0);
    expect(state.posts.at(-1)).toMatchObject({kind: 'diary', raw_text: '· 10:00 운전 중 한 말'});

    await page.evaluate(() => { window.__say.push('멈출 말'); });
    await voiceBtn(page).click();
    await expect(sheet(page).locator('[data-vw-status]')).toContainText('초 뒤');
    await sheet(page).locator('[data-vw-text]').click();
    await expect(sheet(page).locator('[data-vw-status]')).toBeHidden();
    await page.clock.runFor(4000);
    await expect(sheet(page)).toBeVisible();
    expect(state.posts).toHaveLength(1);
  });
});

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
