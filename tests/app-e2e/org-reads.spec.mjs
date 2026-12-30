import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { REAL_DELAYS } from './helpers/speed-real-data.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, openScreen } from './helpers/speed-measure.mjs';
import { noAhead } from './helpers/no-ahead.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { restRows } from './helpers/rest-table.mjs';
import { orgReadTables } from './helpers/org-reads-data.mjs';
import { collectRecords } from '../../app/org-key-people-model.mjs';
import { addDays, telegramLines, applyCallEdit } from '../../app/feed-model.mjs';
import { senderShown } from '../../app/tg-sender-model.mjs';

// CC151-B(2026-12-29 운영에서 잰 값: 조직 첫 열기 요청 102번): 이름표 6,480줄·소식 4,320줄·통화 900건이 있는 사람이 조직 화면을 열 때
// ① 요청 수가 한도를 넘지 않고 ② 맨 아래 [주요 인물]은 가까이 갔을 때만 읽고 ③ 보이는 줄은 전부 받아 거르던 때와 같다.
// 서버 흉내는 주소의 조건을 그대로 지키고 한 번에 1000줄까지만 준다(helpers/rest-table.mjs). 다른 화면 미리 열기는 끈다 — 이 화면의 읽기만 센다.
test.beforeEach(({page}) => noAhead(page));
const TOP = 36; // 첫 열기(목록 + 오른쪽 상세 또는 폰 상세 창)의 모든 서버 요청
async function start(page, width, {fail = null} = {}) {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), tables = orgReadTables({ws: 'speed-ws', user: 'speed-user', today}), asks = [];
  const server = await installSpeedServer(page, {real: true, delays: {...REAL_DELAYS, rest: 60, photoLibrary: 200, photoMonths: 200, photoUrls: 200, tasks: 200, edge: 60}, features: ['outside', 'files', 'life', 'calls', 'telegram', 'full_app'],
    answer: async (url, body, method) => {
      asks.push(method + ' ' + decodeURIComponent(url.pathname + url.search));
      if (url.pathname.endsWith('/onedrive-photos')) return {configured: true, connected: false}; // 사진 미리 받기가 요청 수에 섞이지 않게
      if (url.pathname.endsWith('/rpc/app_feed_room_day_lines')) return []; // 그날 방 줄(이름·주소)은 없어도 소식의 방 이름으로 열린다
      if (method !== 'GET') return undefined;
      const rows = restRows(tables, url.href); if (rows === undefined) return undefined;
      await new Promise(done => setTimeout(done, 60));
      return fail?.(url) ? {message: '합성 실패'} : rows; // 목록이 아닌 답 = 읽기 실패
    }});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page); await calm({server});
  return {server, errors, asks, tables, today, of: re => asks.filter(a => re.test(a))};
}
// 요청이 더 나가지 않을 때까지: 답을 기다리는 요청이 없고 마지막 답 뒤로 CALM_MS 동안 새 요청이 없다.
const CALM_MS = 1200;
const calm = s => expect.poll(() => s.server.pending === 0 && Date.now() - s.server.last > CALM_MS, {timeout: 10000}).toBe(true);
const firstOrg = page => page.locator('#soOrganizationList [data-so-org]').first();
async function openTeam(page, s, width) {
  s.asks.length = 0;
  await openScreen(page, 'team'); await expect(firstOrg(page)).toBeVisible();
  if (width < 761) await firstOrg(page).click();
  await expect(page.locator('#wdUpdates')).toContainText('가상 기록 0');
  await calm(s);
}
const withEdits = (rows, edits) => rows.map(r => edits.has(r.id) ? applyCallEdit(r, edits.get(r.id)) : r);
const nowPeople = (s, org) => s.tables.app_org_key_people.filter(p => p.organization_id === org);
// 전부 받아 거르던 때의 [주요 인물] 지난 기록.
function wantRecords(s, org) {
  const t = s.tables, since = addDays(s.today, -120), live = r => r.day >= since && !r.hidden_at, edits = new Map(t.app_call_edits.map(e => [e.call_id, e.vals]));
  return collectRecords({people: nowPeople(s, org), calls: withEdits(t.app_feed_items.filter(r => r.source === 'call' && live(r)), edits), personal: withEdits(t.app_call_personal.filter(live), edits), telegram: t.app_feed_items.filter(r => r.source === 'telegram' && live(r)),
    senders: {senders: t.app_tg_senders, links: t.app_tg_day_senders}, meetings: t.app_meetings, rooms: new Map(t.app_feed_rooms.map(r => [r.room_key, r])), since}).map(r => r.text);
}

for (const width of [1280, 412]) {
  test(`조직 첫 열기: 요청 ${TOP}번 안, 이름표 전체·소식 전체를 읽지 않고, 맨 아래 칸은 가까이 갔을 때 읽는다 ${width}`, async ({page}) => {
    const s = await start(page, width);
    await openTeam(page, s, width);
    expect(s.asks.length, s.asks.join('\n')).toBeLessThanOrEqual(TOP);
    expect(s.asks.filter((a, i) => /^GET \/rest/.test(a) && s.asks.indexOf(a) !== i), '똑같은 읽기').toEqual([]);
    expect(s.of(/app_tg_day_senders\?/).filter(a => !/sender_id=in\./.test(a)), '이름표를 사람 고르지 않고 읽음').toEqual([]);
    expect(s.of(/app_tg_day_senders\?/).length).toBeLessThanOrEqual(3);
    expect(s.of(/app_org_key_people_briefs.*detail|app_call_personal|app_meetings\?.*notes|weekly_reports/), '아직 보이지 않는 칸').toEqual([]);
    await expect(page.locator('kptu-wait, .top-wait'), '안 읽은 아래쪽 칸 때문에 기다림 표시가 남음').toHaveCount(0);
    // 아래로 내려가면 [주요 인물]이 채워지고, 줄은 전부 받아 거르던 때와 같다.
    const before = s.asks.length;
    await page.locator('#wdMore').scrollIntoViewIfNeeded();
    const rows = page.locator('#wdPeople .okp-h:has-text("지난 기록") + .okp-list .okp-text'), want = wantRecords(s, s.tables.app_suborganizations[0].id);
    expect(want.length).toBeGreaterThan(20);
    await expect(rows).toHaveText(want.map(t => t.replace(/\s+/g, ' ')));
    await expect(page.locator('#wdPeople')).not.toContainText('불러오지 못했어요');
    await expect(page.locator('[data-wd-tab-count]')).toHaveText('2');
    await calm(s);
    expect(s.asks.length - before, s.asks.slice(before).join('\n')).toBeLessThanOrEqual(14);
    expect(s.errors).toEqual([]);
  });
}

// 요청 #5420(2026-12-29 사용자 결정): '○주째 연락 없음' 줄과 [설정…]의 기준 칸은 없다. 통화·텔레그램이 켜져 있고 오래 연락이 없던 조직이 여럿이어도,
// 목록 맨 아래까지 내려가 기다려도 나오지 않고 그 셈을 위한 읽기(모든 조직의 주요 인물 · '나'의 이름표 · 원문)도 없다.
for (const width of [1280, 412]) test(`'연락 없음' 줄과 기준 칸이 없고 그 읽기도 없다 ${width}`, async ({page}) => {
  const s = await start(page, width);
  s.tables.app_feed_items = s.tables.app_feed_items.filter(r => r.source !== 'call' || r.day < addDays(s.today, -50));
  s.tables.app_tg_day_senders = s.tables.app_tg_day_senders.filter(l => l.label === 'A' || l.day < addDays(s.today, -30)); // 요즘 한 달은 내가 말한 날이 없다
  s.asks.length = 0;
  await openScreen(page, 'team'); await expect(firstOrg(page)).toBeVisible(); await calm(s);
  await page.locator('#soOrganizationList > :last-child').evaluate(el => el.scrollIntoView({block: 'center'}));
  await calm(s);
  await expect(page.locator('#teamView')).not.toContainText('연락 없');
  await expect(page.locator('[data-team-quiet], .so-quiet, .oq-line')).toHaveCount(0);
  expect(s.of(/app_org_key_people\?/).filter(a => !/organization_id=eq\./.test(a)), '모든 조직의 주요 인물').toEqual([]);
  const self = s.tables.app_tg_senders.filter(p => p.is_self).map(p => p.id); expect(self.length).toBeGreaterThan(0);
  expect(s.of(/app_tg_day_senders\?/).filter(a => self.some(id => a.includes(id))), "'나'의 이름표").toEqual([]);
  expect(s.of(/app_feed_items\?.*select=[^&]*raw_text/), '원문').toEqual([]);
  await page.locator('#soTeamMore').click(); await page.locator('#soTeamMenu').getByRole('button', {name: '설정…'}).click();
  const sheet = page.locator('#soSetSheet'); await expect(sheet).toBeVisible();
  await expect(sheet.locator('[data-sheet-value]')).toHaveText(['쟁의 단계 관리', '첨부 파일 저장 폴더…']);
  await expect(sheet).not.toContainText('연락 없');
  expect(s.errors).toEqual([]);
});

test('이름표 읽기가 실패하면 [주요 인물]은 없는 척하지 않고 알린다', async ({page}) => {
  const s = await start(page, 1280, {fail: url => /app_tg_day_senders$/.test(url.pathname)});
  await openTeam(page, s, 1280);
  await page.locator('#wdMore').scrollIntoViewIfNeeded();
  await expect(page.locator('#wdPeople')).toContainText('일부 기록을 불러오지 못했어요.');
});

for (const width of [1280, 412]) test(`텔레그램 소식: 원문을 펼친 날의 이름표만 읽고, 이름은 처음부터 그 이름으로 보인다 ${width}`, async ({page}) => {
  const s = await start(page, width), t = s.tables;
  const day = addDays(s.today, -1), item = t.app_feed_items.find(r => r.source === 'telegram' && r.day === day && !r.hidden_at), links = t.app_tg_day_senders.filter(l => l.day === day && l.room_key === item.room_key);
  await page.evaluate(() => window.KPTUViewLoader.load('telegram'));
  await calm(s); s.asks.length = 0;
  await page.evaluate(async r => { window.KPTURouter.go('telegram'); await window.KPTUTelegramFeed.show(r.room_key, r.day); }, item);
  const box = page.locator(`#tgDetail [data-tg-di="${item.id}"]`); await expect(box).toBeVisible();
  await calm(s);
  expect(s.of(/app_tg_day_senders\?/)).toEqual([]);
  await box.locator('[data-tg-open]').first().click();
  const raw = box.locator('[data-tg-raw]'); await expect(raw).toBeVisible();
  const nameOf = l => senderShown(t.app_tg_senders.find(x => x.id === links.find(k => k.label === l.who)?.sender_id), l.who).text;
  const first = await raw.innerText(); // 그려진 첫 모양에 이미 이름이 있다
  for (const l of telegramLines(item.raw_text)) expect(first).toContain(nameOf(l));
  await calm(s);
  const asked = s.of(/app_tg_day_senders\?/); expect(asked[0]).toContain(`day.in.(${day})`);
  expect(asked.length, '그날 것 + 이름 없는 사람이 있을 때 칩 재료 한 쪽').toBeLessThanOrEqual(2);
  expect(s.errors).toEqual([]);
});
