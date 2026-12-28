// TGSEND2 PR4(요청 #4636, 설계 docs/design/tg-send-2.md 2.5절·재발 방지 점검 PR4): 텔레그램 '보낼 글 확인' 칸.
// - 휴대폰 알림 주소(?view=profile&pane=tgsend)로 열면 맨 위에 받는 사람·글·첨부가 한 번에, [안 보냄]·[보내기]는 하단바 위.
// - 앱이 열려 있으면 다시 보일 때 맨 위 알림 줄 → [보기] → 칸, 뒤로가기는 직전 화면.
// - 두 번 눌러도 한 번만, 만료·이미 보냄·바뀜·답 못 받음은 서버 기록대로. 허용 없는 사람은 요청도 줄도 장도 없음.
// 네트워크 없음(지어낸 서버·지어낸 이름).
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co/**';
const user = {id: 'tgc-user', email: 'tgc@example.org'}, workspace = {id: 'tgc-workspace', name: 'QA', slug: 'qa'};
const ID = '70000000-0000-4000-8000-0000000000d1', HASH = 'ab'.repeat(32);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const PDF = {src: 'drive', id: 'synthetic-pdf-0001', name: '가상 회의자료.pdf', size: 1468006, mime: 'application/pdf', as: 'file'};
const JPG = {src: 'drive', id: 'synthetic-jpg-0001', name: '가상 사진.jpg', size: 204800, mime: 'image/jpeg', as: 'photo'};
const LONG = Array.from({length: 12}, (_, i) => `가상 안내 ${i + 1}번째 줄입니다.`).join('\n');
const FRESH = '주소록에 넣고 24시간이 지난 사람은';

async function boot(page, {allowed = true, text = '내일 모임은 3시입니다.', files = [], open = true, job = {}, confirm = null, expiresIn = 600000, always = false, room = null} = {}) {
  const state = {calls: [], rpc: [], errors: [], open, always, job: {id: ID, status: 'draft', recipient_count: 1, text, files, confirmed_at: null, drafted_at: new Date().toISOString(), draft_expires_at: new Date(Date.now() + expiresIn).toISOString(), ...job},
    items: [{job_id: ID, position: 1, name: room ? '가상지부 간부방' : '가상 사람', status: 'draft', reason: null, reason_detail: null, peer_kind: room ? 'channel' : 'user'}], hash: HASH, confirm, hold: null};
  page.on('pageerror', e => state.errors.push(e.message));
  state.sent = () => { state.open = false; state.job = {...state.job, status: 'done', confirmed_at: new Date().toISOString()}; state.items = [{...state.items[0], status: 'sent'}]; };
  await page.route(SB, async route => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname, method = req.method();
    let data = [], code = 200;
    if (path === '/auth/v1/token') data = {access_token: 'qa', refresh_token: 'qa-refresh', expires_in: 86400, expires_at: Math.floor(Date.now() / 1000) + 86400, user};
    else if (path === '/auth/v1/user') data = user;
    else if (path === '/rest/v1/rpc/app_my_features') data = allowed ? ['tg_send'] : [];
    else if (path === '/rest/v1/rpc/app_tg_send_login_check') data = {allowed};
    else if (path === '/rest/v1/rpc/app_tg_send_drafts_open') {
      state.rpc.push('drafts_open');
      if (allowed && room && state.open) data = {allowed: true, always_app: state.always, drafts: [{draft_id: ID, content_hash: state.hash, confirm_level: 'strict', drafted_at: state.job.drafted_at, expires_at: state.job.draft_expires_at, text: state.job.text,
        preview: {recipients: [{item_id: 'room-item', tg_name: '가상지부 간부방', ...(room.members === null ? {} : {member_count: room.members}), is_admin: false, slow_mode: false}]},
        preview_text: ['텔레그램에서는 이렇게 보입니다', '받는 곳(1):', `- [단체방] 가상지부 간부방${room.members === null ? '' : ` · ${room.members}명`} (텔레그램: 가상지부 간부방 · …0880)`, '────────', state.job.text].join('\n'),
        recipients: [{item_id: 'room-item', peer_kind: 'channel', name: '가상지부 간부방', contact_id: '90000000-0000-4000-8000-000000000004', id_tail: '0880', status: 'draft', reason: null}]}]};
      else data = !allowed ? {allowed: false} : {allowed: true, always_app: state.always, drafts: state.open ? [{draft_id: ID, content_hash: state.hash, confirm_level: 'strict', drafted_at: state.job.drafted_at, expires_at: state.job.draft_expires_at, text: state.job.text,
        preview_text: ['텔레그램에서는 이렇게 보입니다', '받는 곳(1):', '- 가상 사람 (텔레그램: 가상이름 · …0101) — 주소록에 없음', '────────', state.job.text].join('\n'),
        recipients: [{name: '가상 사람', contact_id: null, id_tail: '0101', status: 'draft', reason: null}]}] : []};
    }
    else if (path === '/rest/v1/rpc/app_tg_send_app_cancel') { state.rpc.push('cancel'); state.open = false; state.job = {...state.job, status: 'cancelled'}; data = {ok: true}; }
    else if (path === '/rest/v1/rpc/app_tg_send_always_set') { state.rpc.push(['always', JSON.parse(req.postData()).p_on]); state.always = JSON.parse(req.postData()).p_on; data = {ok: true, always_app: state.always}; }
    else if (path === '/functions/v1/tg-send' && method === 'POST') {
      const action = url.searchParams.get('action'), body = JSON.parse(req.postData() || '{}');
      state.calls.push({action, body});
      if (action === 'status') data = {ok: true, status: 'connected', display_name: '가상 계정', connected_at: '2026-12-15T03:00:00Z', ready: true};
      else if (action === 'app-file') return route.fulfill({status: 200, contentType: 'image/png', body: PNG});
      else if (action === 'app-confirm') {
        if (state.hold) await state.hold;
        const no = state.confirm?.(state);
        if (no === 'abort') return route.abort();
        if (no) { code = 409; data = {ok: false, code: no, error: no}; }
        else { state.sent(); data = {ok: true, job_id: ID, done: true, recipients: []}; }
      }
    }
    else if (path === '/rest/v1/app_tg_sends') {
      const q = url.searchParams;
      if (q.get('select') === 'id,content_hash,files') data = [{id: ID, content_hash: state.hash, files: state.job.files}];
      else if (q.get('or')) data = state.job.confirmed_at ? [{...state.job, created_at: state.job.confirmed_at}] : [];
      else data = state.job.status === 'none' ? [] : [state.job];
    }
    else if (path === '/rest/v1/app_tg_send_items') data = state.items;
    else if (path === '/rest/v1/app_workspace_members') data = [{workspace_id: workspace.id, user_id: user.id, role: 'owner'}];
    else if (path === '/rest/v1/app_workspaces') data = [workspace];
    else if (path === '/rest/v1/app_profiles') data = [{user_id: user.id, display_name: 'QA'}];
    else if (path.startsWith('/functions/')) data = {connected: false, enabled: false, tasks: [], events: [], calendars: [], ok: false};
    return route.fulfill({status: code, contentType: 'application/json', body: JSON.stringify(data)});
  });
  return state;
}
const fromPush = page => openSignedIn(page, appOrigin + '/app/?view=profile&pane=tgsend', user.email);
const box = page => page.locator('#psTgSendPanel [data-tgc]');
const result = page => page.locator('#psTgSendPanel [data-tgc-outcome]');
const line = page => page.locator('#noticeBar [data-notice="tg-confirm"]');
const confirms = state => state.calls.filter(c => c.action === 'app-confirm');

for (const width of [412, 1280]) test(`알림으로 열기: 사진과 글이 맨 위에 한 번에, 단추는 하단바 위, 보내면 한 줄로 (${width}px)`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  const state = await boot(page, {text: LONG, files: [JPG, PDF]});
  await fromPush(page);
  const b = box(page);
  await expect(b).toBeVisible({timeout: 15000});
  await expect(b.locator('.sl-label').first()).toHaveText('가상 사람');
  await expect(b.locator('.sl-desc').first()).toContainText('…0101');
  await expect(b.locator('.sl-desc').first()).toContainText('주소록에 없음');
  await expect(b).toContainText('가상 회의자료.pdf · 1.4 MB');
  await expect(b).toContainText('가상 사진.jpg · 200 KB');
  await expect(b).toContainText(FRESH);
  await expect(b.locator('.tgc-photo img')).toHaveAttribute('alt', '가상 사진.jpg');
  expect(state.calls.find(c => c.action === 'app-file').body).toEqual({draft_id: ID, index: 0});
  // 긴 글은 첫 세 줄 + [전체]
  const text = b.locator('[data-tgc-text]'), more = b.locator('[data-tgc-more]');
  await expect(more).toHaveText('전체');
  const short = (await text.boundingBox()).height;
  await more.click();
  await expect(more).toHaveText('접기');
  expect((await text.boundingBox()).height).toBeGreaterThan(short * 2);
  // 펼쳐도 단추 줄은 화면 안, 폰은 하단바 위
  const send = b.locator('[data-tgc-send]');
  const bar = page.locator('#appView > .mobile-tabs'), at = await send.boundingBox();
  const floor = width < 761 ? (await bar.boundingBox()).y : 900;
  expect(at.y + at.height).toBeLessThanOrEqual(floor + 0.5);
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  // 칸은 장 맨 위, 같은 안내를 알림 줄로 또 보이지 않음
  expect((await b.boundingBox()).y).toBeLessThan((await page.locator('#psTgSendPanel [data-tgs-state]').boundingBox()).y);
  await expect(line(page)).toHaveCount(0);
  await send.click();
  await expect(result(page)).toContainText('보냈어요 · 가상 사람');
  await expect(b).toHaveCount(0);
  expect(confirms(state).map(c => c.body)).toEqual([{draft_id: ID, content_hash: HASH}]);
  await expect(page.locator('[data-tgs-sends] summary .sl-sum')).toHaveText('1건');
  expect(state.errors).toEqual([]);
});

test('글만: 첨부 줄도 [전체]도 없음, 두 번 눌러도 한 번만 감', async ({page}) => {
  const state = await boot(page);
  let go; state.hold = new Promise(r => { go = r; });
  await fromPush(page);
  await expect(box(page)).toBeVisible({timeout: 15000});
  await expect(box(page).locator('.tgc-file,.tgc-photos')).toHaveCount(0);
  await expect(box(page).locator('[data-tgc-more]')).toBeHidden();
  await box(page).locator('[data-tgc-send]').evaluate(el => { el.click(); el.click(); });
  await expect(box(page).locator('[data-tgc-send]')).toHaveText('보내는 중…');
  await expect(box(page).locator('[data-tgc-send]')).toBeDisabled();
  await expect(box(page).locator('[data-tgc-cancel]')).toBeDisabled();
  go();
  await expect(result(page)).toContainText('보냈어요');
  expect(confirms(state)).toHaveLength(1);
  expect(state.errors).toEqual([]);
});

test('파일만: 글 없이 파일 이름·크기, [안 보냄]은 바로 반응하고 보내지 않음', async ({page}) => {
  const state = await boot(page, {text: '', files: [PDF]});
  await fromPush(page);
  await expect(box(page)).toContainText('가상 회의자료.pdf · 1.4 MB', {timeout: 15000});
  await expect(box(page).locator('[data-tgc-text]')).toHaveCount(0);
  await box(page).locator('[data-tgc-cancel]').click();
  await expect(result(page)).toHaveText('보내지 않았어요.');
  await expect.poll(() => state.rpc.filter(x => x === 'cancel').length).toBe(1);
  expect(confirms(state)).toEqual([]);
});

test('만료: 늦게 누른 알림도, 누르는 사이 지난 것도 10분이 지났다고 사실대로', async ({page}) => {
  const state = await boot(page, {open: false, expiresIn: -1000});
  await fromPush(page);
  await expect(result(page)).toContainText('10분이 지나 보내지 않았어요', {timeout: 15000});
  await expect(box(page)).toHaveCount(0);
  // 새 초안이 오면 다시 열리고, 누르는 사이 지나면 만료
  state.open = true; state.job = {...state.job, draft_expires_at: new Date(Date.now() + 600000).toISOString()};
  state.confirm = s => { s.open = false; s.job = {...s.job, status: 'expired'}; return 'DRAFT_EXPIRED'; };
  await page.evaluate(() => window.KPTURouter.go('home'));
  await page.evaluate(() => window.KPTURouter.go('profile', {sub: 'tgsend'}));
  await box(page).locator('[data-tgc-send]').click({timeout: 15000});
  await expect(result(page)).toContainText('10분이 지나 보내지 않았어요');
});

test('이미 보냄·바뀜·답 못 받음: 서버 기록대로 말하고, 안 갔으면 칸을 그대로 둠', async ({page}) => {
  const state = await boot(page, {confirm: s => { s.hash = 'cd'.repeat(32); s.job = {...s.job, text: '바뀐 글입니다.'}; return 'CHANGED'; }});
  await fromPush(page);
  const send = box(page).locator('[data-tgc-send]'), error = box(page).locator('[data-tgc-error]');
  await send.click({timeout: 15000});
  await expect(error).toContainText('그사이 바뀌었어요');
  await expect(box(page)).toContainText('바뀐 글입니다.');
  state.confirm = () => 'abort';
  await send.click();
  await expect(error).toContainText('보내지 못했어요. 다시 눌러 주세요.');
  await expect(send).toHaveText('보내기');
  await expect(send).toBeEnabled();
  // 다른 기기에서 이미 보낸 글
  state.confirm = s => { s.sent(); return 'DRAFT_USED'; };
  await send.click();
  await expect(result(page)).toContainText('보냈어요 · 가상 사람');
  expect(confirms(state).at(-1).body.content_hash).toBe('cd'.repeat(32));
});

test('앱이 열려 있으면 다시 보일 때 맨 위 줄로 저절로, [보기] → 칸, 뒤로가기는 직전 화면 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page, {open: false, job: {status: 'none'}});
  await openSignedIn(page, appOrigin + '/app/?view=home', user.email);
  await expect.poll(() => state.rpc.length, {timeout: 15000}).toBeGreaterThan(0);
  await expect(line(page)).toHaveCount(0);
  state.open = true; state.job = {...state.job, status: 'draft'};
  await expect.poll(async () => { await page.evaluate(() => window.dispatchEvent(new Event('focus'))); return line(page).count(); }, {timeout: 15000}).toBe(1);
  await expect(line(page)).toContainText('텔레그램 보낼 글 확인 · 가상 사람');
  await line(page).locator('[data-notice-act]').click();
  await expect(box(page)).toBeVisible({timeout: 15000});
  await expect(line(page)).toHaveCount(0);
  await page.goBack();
  await expect(page.locator('#profileView')).toBeHidden();
  await expect(line(page)).toBeVisible();
  await line(page).locator('[data-notice-close]').click();
  await expect(line(page)).toHaveCount(0);
  expect(state.errors).toEqual([]);
});

test('늘 WORK ON+에서 확인: 서버 설정에 저장, 기다리는 글이 없으면 칸 없음', async ({page}) => {
  const state = await boot(page, {open: false, job: {status: 'none'}});
  await fromPush(page);
  const always = page.locator('#psTgSendPanel [data-tgs-always]');
  await expect(always).not.toBeChecked({timeout: 15000});
  await expect(page.locator('#psTgSendPanel .tgc')).toHaveCount(0);
  await always.check();
  await expect.poll(() => state.rpc.find(Array.isArray)).toEqual(['always', true]);
  await expect(always).toBeChecked();
});

test('허용 없는 사람: 알림 주소로 와도 칸·장·줄이 없고 초안을 묻지도 않음', async ({page}) => {
  const state = await boot(page, {allowed: false});
  await fromPush(page);
  await expect(page.locator('#psRoot [data-ps-open="backup"]')).toBeVisible({timeout: 15000});
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(page.locator('#psRoot [data-ps-open="tgsend"]:not([disabled])')).toHaveCount(0);
  await expect(box(page)).toHaveCount(0);
  await expect(line(page)).toHaveCount(0);
  expect(state.rpc).toEqual([]);
  expect(state.calls).toEqual([]);
});

// TGSEND2 PR5(요청 #4636, 설계 4절): 단체방 초안은 확인 칸에 단체방임·방 이름·지금 인원수가 분명히 보이고, 사람이 [단체방에 보내기]를 눌러야만 나간다.
for (const [width, height] of [[412, 900], [1280, 900]]) test(`${width}: 단체방 초안 — 제목·받는 곳 줄·단추에 단체방임과 인원수, 눌러야만 보냄(한 번)`, async ({page}) => {
  await page.setViewportSize({width, height});
  const state = await boot(page, {room: {members: 12}});
  await fromPush(page);
  const b = box(page), send = b.locator('[data-tgc-send]');
  await expect(b).toBeVisible({timeout: 15000});
  await expect(b).toHaveAttribute('data-tgc-group', ''); await expect(b.locator('.tgc-title')).toContainText('보낼 글 확인 · 단체방');
  await expect(b.locator('[data-tgc-room] .sl-label')).toHaveText('[단체방] 가상지부 간부방'); await expect(b.locator('[data-tgc-room] .sl-desc')).toContainText('12명');
  await expect(send).toHaveText('단체방에 보내기 · 12명'); await expect(send).toBeEnabled();
  await expect(b).not.toContainText(FRESH); // 단체방은 대화의 "예"로 보내는 길이 없다
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false);
  if (process.env.SHOT) await page.screenshot({path: `${process.env.SHOT}-tgc-room-${width}.png`});
  expect(confirms(state)).toEqual([]); // 열기만으로는 아무것도 보내지 않음
  await send.dblclick();
  await expect(result(page)).toContainText('보냈어요 · [단체방] 가상지부 간부방');
  expect(confirms(state)).toEqual([{action: 'app-confirm', body: {draft_id: ID, content_hash: HASH}}]);
  expect(state.errors).toEqual([]);
});
test('단체방 초안: 서버가 방 인원수를 확인하지 못한 초안은 [보내기]가 열리지 않는다 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page, {room: {members: null}});
  await fromPush(page);
  const b = box(page);
  await expect(b).toBeVisible({timeout: 15000});
  await expect(b.locator('[data-tgc-send]')).toBeDisabled(); await expect(b.locator('[data-tgc-send]')).toHaveText('단체방에 보내기');
  await expect(b.locator('.tgc-body')).toContainText('방 인원수를 확인하지 못했어요');
  expect(confirms(state)).toEqual([]); expect(state.errors).toEqual([]);
});
test('단체방 보내기: 방 인원이 그사이 많이 늘어 서버가 멈춘 일은 그 까닭을 말한다 (412px)', async ({page}) => {
  await page.setViewportSize({width: 412, height: 900});
  const state = await boot(page, {room: {members: 12}, confirm: s => { s.open = false; s.job = {...s.job, status: 'done', confirmed_at: new Date().toISOString()}; s.items = [{...s.items[0], status: 'failed', reason: 'CHANGED', reason_detail: 'CHANGED_GROUP'}]; return 'TG_ERROR'; }});
  await fromPush(page);
  await expect(box(page)).toBeVisible({timeout: 15000});
  await box(page).locator('[data-tgc-send]').click();
  await expect(result(page)).toContainText('보내지 못했어요'); await expect(result(page)).toContainText('방 인원이 그사이 많이 늘어 보내지 않음');
  expect(state.errors).toEqual([]);
});
