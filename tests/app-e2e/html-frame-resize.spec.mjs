import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 요청 4945번 ①: 폴드를 펼치거나 창 폭이 바뀌면 노트 상세 칸이 다른 자리로 옮겨 붙는다(두 칸 ↔ 한 화면). 옮겨 붙은 iframe은 브라우저가 다시 불러오는데
// 예전에는 그 load를 '문서가 스스로 이동한 것'으로 보고 정상 .html 첨부 미리보기를 닫았다. 부모 화면이 옮긴 것이면 다시 그리고,
// 문서가 스스로 이동한 것이면 폭이 바뀐 뒤에도 그대로 닫는다.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const CLOSED = '다른 주소로 이동하려 해서 닫았어요';
test.use({hasTouch: true});
const CARD = '<!doctype html><html lang="ko"><body><div id="card">가짜 카드</div><button id="leave" onclick="location.href=\'about:blank\'">떠나기</button></body></html>';
// 폭이 바뀐 것을 문서가 알아채면 바깥으로 이동하는 문서.
const LEAVE_ON_RESIZE = '<!doctype html><body><div id="card">가짜 카드</div><script>addEventListener("load",function(){setTimeout(function(){var w=innerWidth;addEventListener("resize",function(){if(innerWidth!==w)location.href="https://elsewhere.example/p"})},100)})</script>';
const at = '2026-10-18T01:00:00Z';

async function openHtmlNote(page, width, html = CARD) {
  const row = {id: 'n-html', workspace_id: 'w', kind: 'note', title: '가짜 노트', raw_text: '', occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, metadata: {},
    attachments: [{drive_file_id: 'note_html', file_name: 'sample.html', mime_type: 'text/html', size_bytes: 300}]};
  const calls = [], errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({width, height: 900});
  await openHome(page);
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    if (q.get('metadata')) return r.fulfill({json: []});
    const hit = (!q.get('kind') || 'eq.' + row.kind === q.get('kind')) && (!q.get('id') || 'eq.' + row.id === q.get('id'));
    return r.fulfill({json: hit && !Number(q.get('offset') || 0) ? [row] : []});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  await page.route(SB + '/functions/v1/document-actions', r => { calls.push(r.request().postDataJSON()); return r.fulfill({json: {ok: true, file_name: 'sample.html', html}}); });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await openKindMenu(page, 'note');
  const press = async locator => { await expect(locator).toBeVisible(); if (width < 761) await locator.tap(); else await locator.click(); };
  await press(basketKindButton(page, 'note'));
  await press(page.locator('[data-note-row="n-html"]'));
  const view = page.locator('[data-basket-html-view="note_html"]');
  await expect(page.frameLocator('[data-basket-html-view="note_html"] iframe').locator('#card')).toBeVisible();
  return {view, calls, errors};
}
// 폭을 바꾼 뒤 'drawn' 여유(1.5초)가 지나도 미리보기가 남아 있고 안쪽 글이 보인다.
async function expectStays(page, f, width) {
  await page.setViewportSize({width, height: 900});
  await page.waitForTimeout(2200);
  await expect(f.view.locator('.html-frame-note')).toHaveText('');
  await expect(f.view.locator('iframe.html-frame-view')).toHaveCount(1);
  await expect(f.view.locator('iframe.html-frame-view')).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(page.frameLocator('[data-basket-html-view="note_html"] iframe').locator('#card')).toBeVisible();
}

for (const [name, widths] of [
  ['폴드 접힘 344 → 펼침 690', [344, 690]],
  ['폴드 펼침 690 → 접힘 344', [690, 344]],
  ['PC 창 1280 → 1000 → 700 → 500', [1280, 1000, 700, 500]],
  ['PC 창 500 → 1280', [500, 1280]],
  ['여러 번 접고 펴기', [344, 884, 344, 690, 1280, 412]],
]) test(`정상 문서는 남는다: ${name}`, async ({page}) => {
  test.setTimeout(90000);
  const f = await openHtmlNote(page, widths[0]);
  for (const width of widths.slice(1)) await expectStays(page, f, width);
  expect(f.calls).toHaveLength(1); // 내용은 다시 받지 않는다
  expect(f.errors).toEqual([]);
});

test('폭이 바뀐 뒤에도 스스로 이동하면 닫힌다(누름 이동)', async ({page}) => {
  const f = await openHtmlNote(page, 344);
  await expectStays(page, f, 690);
  await expectStays(page, f, 344);
  await page.frameLocator('[data-basket-html-view="note_html"] iframe').locator('#leave').click();
  await expect(f.view.locator('iframe')).toHaveCount(0, {timeout: 15000});
  await expect(f.view.locator('.html-frame-note')).toContainText(CLOSED);
});

test('폭이 바뀌면 바깥 주소로 이동하는 문서는 닫힌다', async ({page}) => {
  await page.route('https://elsewhere.example/**', r => r.abort());
  const f = await openHtmlNote(page, 344, LEAVE_ON_RESIZE);
  // 칸 나누기가 바뀌면 처음 화면으로 다시 그려지고, 그 뒤 폭이 또 바뀔 때 이동한다.
  await page.setViewportSize({width: 690, height: 900});
  await page.waitForTimeout(1000);
  await page.setViewportSize({width: 884, height: 900});
  await expect(f.view.locator('iframe')).toHaveCount(0, {timeout: 15000});
  await expect(f.view.locator('.html-frame-note')).toContainText(CLOSED);
});

// 칸막이 부품만 띄워, 옮겨 붙이기가 이동 막기를 풀지 않는지 본다(화면 전환과 떼어 확인).
async function mountOnly(page, html) {
  await page.goto(appOrigin + '/404.html');
  await page.evaluate(async doc => {
    const m = await import('/app/html-frame.js');
    const host = document.createElement('section'), other = document.createElement('div'), home = document.createElement('div');
    host.id = 'hf'; other.id = 'other'; home.id = 'home';
    home.append(host); document.body.append(home, other);
    m.mountHtmlFrame(host, doc, {title: '가짜'});
    window.__move = () => (host.parentElement === home ? other : home).append(host);
  }, html);
}
const insideCard = page => page.frameLocator('#hf iframe').locator('#card');
const closed = async page => {
  await expect(page.locator('#hf iframe')).toHaveCount(0, {timeout: 15000});
  await expect(page.locator('#hf .html-frame-note')).toContainText(CLOSED);
};

test('잇달아 옮겨 붙여도(그리는 중 포함) 정상 문서는 남는다', async ({page}) => {
  await mountOnly(page, CARD);
  for (const wait of [0, 0, 10, 30, 80, 300]) { await page.waitForTimeout(wait); await page.evaluate(() => window.__move()); }
  await expect(insideCard(page)).toBeVisible();
  await page.waitForTimeout(2200);
  await expect(page.locator('#hf iframe')).toHaveCount(1);
  await expect(page.locator('#hf .html-frame-note')).toHaveText('');
});

test('옮겨 붙인 뒤에도 누름 이동·새로고침은 닫힌다', async ({page}) => {
  for (const action of ['location.href=\'about:blank\'', 'location.reload()']) {
    await mountOnly(page, `<!doctype html><body><div id="card">가짜</div><button id="leave" onclick="${action.replace(/'/g, '&#39;')}">떠나기</button>`);
    await expect(insideCard(page)).toBeVisible();
    await page.evaluate(() => window.__move());
    await page.waitForTimeout(2200);
    await expect(page.locator('#hf iframe')).toHaveCount(1);
    await page.frameLocator('#hf iframe').locator('#leave').click();
    await closed(page);
  }
});

const HOSTILE = {
  '자기 load 전 이동': '<!doctype html><body>x<script>location.href="about:blank"</script>',
  '자기 load 뒤 이동': '<!doctype html><body>x<script>addEventListener("load",function(){setTimeout(function(){location.href="about:blank"},50)})</script>',
  // 옮겨 붙임을 흉내 내려는 시도: 신호를 보내고 부모 창 쪽에 손을 대 본 뒤 이동.
  '옮김 흉내 뒤 이동': '<!doctype html><body>x<script>try{frameElement.remove()}catch(e){}try{parent.document.body.append(frameElement)}catch(e){}parent.postMessage({type:"web2-html-frame-ready"},"*");location.href="about:blank"</script>',
};
for (const [name, doc] of Object.entries(HOSTILE)) test(`옮겨 붙인 문서가 다시 이동해도 닫힌다: ${name}`, async ({page}) => {
  await mountOnly(page, doc);
  await page.evaluate(() => window.__move());
  await closed(page);
});

// 이슈 4945번: 넓히면 글이 짧아지는데 칸은 앞 높이를 물려받아 아래 빈 칸이 몇 초에 걸쳐 조금씩 줄었다. 넓히자마자 글 높이에 맞고, 가만히 있으면 더 바뀌지 않는다.
const WORDS = '바다와 산을 걸은 이야기를 적는다. '.repeat(90);
for (const [name, extra] of [['보통 글', ''], ['상자 밖으로 띄운 칸이 있는 글', '<div id="pop" style="position:absolute;top:30px;left:0;height:2600px;width:10px;background:teal"></div>']])
  for (const [from, to] of [[344, 880], [412, 1280]]) test(`넓히면 빈 칸이 바로 없어진다: ${name} (${from} → ${to})`, async ({page}) => {
    const f = await openHtmlNote(page, from, `<!doctype html><html><body><p id="card">${WORDS}</p>${extra}</body></html>`);
    const frame = f.view.locator('iframe.html-frame-view'), inside = page.frameLocator('[data-basket-html-view="note_html"] iframe');
    const gap = async () => { const box = await frame.boundingBox(); if (!box) return 999; return inside.locator('html').evaluate((d, h) => Math.round(h - 2 - Math.max(d.getBoundingClientRect().height, document.querySelector('#pop')?.getBoundingClientRect().bottom || 0)), box.height).catch(() => 999); };
    await expect.poll(async () => Math.abs(await gap())).toBeLessThanOrEqual(2);
    const tall = (await frame.boundingBox()).height;
    await page.setViewportSize({width: to, height: 900});
    await expect.poll(async () => Math.abs(await gap()), {timeout: 1500}).toBeLessThanOrEqual(2);
    if (!extra) expect((await frame.boundingBox()).height).toBeLessThan(tall - 200);
    await page.waitForTimeout(300); const h = (await frame.boundingBox()).height; await page.waitForTimeout(700); expect((await frame.boundingBox()).height).toBe(h);
    expect(f.errors).toEqual([]);
  });
test('글이 줄거나 배율을 바꿔도 칸 높이가 글에 맞고, 화면 높이만큼 쓰는 문서도 저절로 줄지 않는다', async ({page}) => {
  const f = await openHtmlNote(page, 1280, '<!doctype html><html><body style="margin:0"><button id="card" onclick="document.getElementById(\'x\').remove()">접기</button><div id="x" style="height:900px"></div></body></html>');
  const frame = f.view.locator('iframe.html-frame-view'), h = async () => Math.round((await frame.boundingBox()).height);
  await expect.poll(h).toBeGreaterThan(900);
  await page.frameLocator('[data-basket-html-view="note_html"] iframe').locator('#card').click();
  await expect.poll(h).toBeLessThanOrEqual(122);
  const g = await openHtmlNote(page, 1280, '<!doctype html><html><body style="margin:0"><div id="card" style="height:100vh">가득</div></body></html>').catch(() => null);
  if (g) { const at = await h(); await page.waitForTimeout(900); expect(await h()).toBe(at); }
});
