import { test, expect } from '@playwright/test';
import { start, openFiles, treeGo, enterRow, DIRECT_HOST } from './helpers/files-server.mjs';
// 요청 #4954: 원드라이브 원본 바이트는 서버 함수(Edge)를 거치지 않는다 — 서버는 짧게 사는 주소만, 화면이 원드라이브에서 바로 받는다.
// 못 받으면 화면에 알리고, 서버를 거치는 옛 길(media)로 돌아가지 않는다. 구글 드라이브는 그런 주소가 없어 지금 길 그대로.
// 서버·파일 이름은 모두 가짜(files-server.mjs).
const edgeCalls = (server, action) => server.calls.filter(c => c.what === 'edge' && c.action === action);
const root = page => page.locator('#filesRoot');
const row = (page, key) => root(page).locator(`[data-fx-row="${key}"]`);
const prev = page => root(page).locator('[data-fx-prev]');
const FAIL = '원드라이브에서 바로 받지 못했어요. 잠시 뒤 다시 해 주세요';
const edgeOriginals = server => edgeCalls(server, 'media').filter(c => c.body.source === 'od');

async function begin(page, setup = () => {}) {
  const { errors, server } = await start(page, 1440);
  server.items.push({ ...server.items.find(i => i.item_id === 'OD!11'), item_id: 'OD!40', name: '가짜 영상.mp4', mime: 'video/mp4', size_bytes: 150 * 1024 * 1024 });
  setup(server);
  await openFiles(page, 1440);
  await treeGo(page, 'od');
  await enterRow(page, row(page, 'od:OD!1'));
  await expect(row(page, 'od:OD!11')).toBeVisible();
  return { errors, server };
}
async function menuPick(page, key, name) {
  await row(page, key).click({ button: 'right' });
  await page.locator('#rowMenu').getByRole('button', { name, exact: true }).click();
}

test('PC 1440: 원드라이브 미리보기(PDF·글·동영상)·내려받기는 원드라이브에서 바로 — Edge로 원본 0번, 로그인 정보·주소가 새지 않음', async ({ page }) => {
  test.setTimeout(90000);
  // 서버 함수가 화면에 돌려준 바이트를 센다(작은 그림 제외, JSON이 아닌 답).
  const heavy = [];
  page.on('response', async res => {
    if (!res.url().includes('/functions/v1/')) return;
    const action = res.request().postDataJSON?.()?.action;
    if (action !== 'thumb' && !/json/.test(res.headers()['content-type'] || '')) heavy.push(action);
  });
  const { errors, server } = await begin(page);
  await row(page, 'od:OD!11').click();
  await expect(prev(page).locator('canvas.fx-page')).toHaveCount(1, { timeout: 20000 });
  await row(page, 'od:OD!13').click();
  await expect(prev(page).locator('.fx-pv-text')).toHaveText('가짜 메모 첫 줄\n둘째 줄');
  await row(page, 'od:OD!40').click();
  await expect(prev(page).locator('video[data-fx-media]')).toHaveAttribute('src', /^blob:/);
  const dl = page.waitForEvent('download');
  await menuPick(page, 'od:OD!11', '내려받기');
  expect((await dl).url()).toMatch(/^blob:/);

  expect(server.direct.map(d => d.id)).toEqual(['OD!11', 'OD!13', 'OD!40', 'OD!11']);
  expect(edgeOriginals(server)).toEqual([]);
  expect(heavy).toEqual([]);
  // 원드라이브로 가는 요청에 로그인 정보·앱 주소가 실리지 않는다(사전 확인 OPTIONS도 없음).
  for (const d of server.direct) expect(d).toMatchObject({ method: 'GET', auth: '', apikey: '', referer: '' });
  // 주소가 주소창·브라우저 저장소·화면 글자·다른 서버 요청에 남지 않는다.
  const left = await page.evaluate(async () => {
    const out = [location.href, JSON.stringify({ ...localStorage }), JSON.stringify({ ...sessionStorage }), document.documentElement.outerHTML, JSON.stringify(history.state)];
    for (const name of await caches.keys()) for (const r of await (await caches.open(name)).keys()) out.push(r.url);
    return out.join('\n');
  });
  expect(left).not.toContain('tempauth');
  expect(left).not.toContain(new URL(DIRECT_HOST).host);
  expect(JSON.stringify(server.calls)).not.toContain('tempauth');
  expect(errors).toEqual([]);
});

test('PC 1440: 구글 드라이브는 지금 길 그대로(서버 media)', async ({ page }) => {
  const { server } = await begin(page);
  await treeGo(page, 'gd');
  await enterRow(page, row(page, 'gd:gdFolder1'));
  await row(page, 'gd:gdDoc1').click();
  await expect(prev(page).locator('canvas.fx-page')).toHaveCount(1, { timeout: 20000 });
  expect(edgeCalls(server, 'media').map(c => c.body.source)).toEqual(['gd']);
  expect(edgeCalls(server, 'media-url')).toEqual([]);
});

for (const [why, directFail] of [['막힘·끊김', 'abort'], ['주소 기한 지남', 'expired']]) {
  test(`PC 1440: 직접 받기 실패(${why})는 화면에 알리고 서버 길로 돌아가지 않는다`, async ({ page }) => {
    const { server } = await begin(page, s => { s.directFail = directFail; });
    await row(page, 'od:OD!11').click();
    await expect(prev(page)).toContainText(FAIL);
    await menuPick(page, 'od:OD!13', '내려받기');
    await expect(root(page).locator('[data-fx-note]')).toHaveText(FAIL);
    expect(edgeOriginals(server)).toEqual([]);
    // 다시 되면 같은 줄이 그대로 열린다(새 주소를 다시 받음).
    server.directFail = '';
    await row(page, 'od:OD!13').click();
    await expect(prev(page).locator('.fx-pv-text')).toHaveText('가짜 메모 첫 줄\n둘째 줄');
  });
}
