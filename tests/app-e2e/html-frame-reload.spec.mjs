import { test, expect } from '@playwright/test';
import { appOrigin } from './helpers/test-origin.mjs';
// STAB-main간헐(#4934): HTML 보기 칸막이는 안쪽 문서(html-frame-host.html)를 연 뒤 HTML을 document.write로 써 넣는다.
// 이 두 load(안쪽 문서 자체 · 쓴 뒤)는 '문서가 스스로 이동한 것'이 아니다. 예전에는 시간 맞춤에 따라 두 번 나서 둘째를 이동으로 오판해
// 칸막이를 지웠다(노트의 .html 첨부 미리보기가 사라짐). 이 시험은 ① 여러 칸막이가 동시에 떠도 모두 남고 load가 정확히 두 번인지,
// ② 진짜 이동(세 번째 load·즉시 이동)은 여전히 닫히는지 본다.
const CARD = n => `<!doctype html><html><body><div id="card">카드 ${n}</div><script>parent.postMessage({type:'probe-ran',n:${n}},'*')</script></body></html>`;
async function mountPage(page) {
  await page.goto(appOrigin + '/404.html');
  await page.evaluate(async () => {
    const m = await import('/app/html-frame.js');
    window.__mount = (htmlList) => {
      const root = document.createElement('div'); root.id = 'hf-root'; document.body.append(root);
      window.__loads = []; window.__mounted = [];
      htmlList.forEach((html, i) => {
        const host = document.createElement('section'); host.dataset.hf = String(i); root.append(host);
        window.__loads[i] = 0;
        new MutationObserver(() => {
          const f = host.querySelector('iframe');
          if (f && !f.__counted) { f.__counted = true; f.addEventListener('load', () => { window.__loads[i]++; }); }
        }).observe(host, {childList: true, subtree: true});
        window.__mounted.push(m.mountHtmlFrame(host, html, {title: 'h' + i}));
      });
    };
  });
}
const inner = async (page, i) => (await (await page.locator(`[data-hf="${i}"] iframe`).elementHandle())?.contentFrame()) || null;

test('여러 칸막이가 동시에 떠도 모두 남고, 스스로 내는 load는 정확히 두 번이다', async ({page}) => {
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [1, 2, 3, 4, 5, 6].map(CARD));
  for (let i = 0; i < 6; i++) {
    await expect.poll(async () => (await inner(page, i))?.locator('#card').textContent().catch(() => ''), {timeout: 15000}).toBe(`카드 ${i + 1}`);
  }
  await page.waitForTimeout(1500);
  await expect(page.locator('#hf-root iframe')).toHaveCount(6);
  await expect(page.locator('.html-frame-note')).toHaveText(['', '', '', '', '', '']);
  expect(await page.evaluate(() => window.__loads)).toEqual([2, 2, 2, 2, 2, 2]);
});

test('진짜 이동은 여전히 닫힌다: 그린 뒤 스스로 이동(세 번째 load)', async ({page}) => {
  await mountPage(page);
  const leave = '<!doctype html><button id="leave" onclick="location.href=\'about:blank\'">떠나기</button>';
  await page.evaluate(list => window.__mount(list), [leave]);
  await (await inner(page, 0)) ;
  await expect.poll(async () => (await inner(page, 0))?.locator('#leave').count().catch(() => 0)).toBe(1);
  await (await inner(page, 0)).locator('#leave').click();
  await expect(page.locator('#hf-root iframe')).toHaveCount(0);
  await expect(page.locator('.html-frame-note')).toContainText('다른 주소로 이동하려 해서 닫았어요');
});

test('진짜 이동은 여전히 닫힌다: 문서가 그려지자마자 스스로 새로고침', async ({page}) => {
  await mountPage(page);
  const reload = '<!doctype html><body>x<script>setTimeout(function(){location.reload()},50)</script>';
  await page.evaluate(list => window.__mount(list), [reload]);
  await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 15000});
  await expect(page.locator('.html-frame-note')).toContainText('다른 주소로 이동하려 해서 닫았어요');
});

// 안쪽 HTML은 믿을 수 없다: 칸막이 신호를 흉내 내도 이동하면 닫혀야 한다(자기 load가 난 뒤의 이동).
for (const forged of [['web2-html-frame-loaded'], ['web2-html-frame-loaded', 'web2-html-frame-ready']]) {
  test(`신호를 흉내 낸 뒤 이동해도 닫힌다: ${forged.join(' + ')}`, async ({page}) => {
    await mountPage(page);
    const doc = `<!doctype html><body>x<script>addEventListener('load',function(){${forged.map(type => `parent.postMessage({type:'${type}'},'*');`).join('')}setTimeout(function(){location.href='about:blank'},50)})</script>`;
    await page.evaluate(list => window.__mount(list), [doc]);
    await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 15000});
    await expect(page.locator('.html-frame-note')).toContainText('다른 주소로 이동하려 해서 닫았어요');
  });
}

test('그리는 동안 스스로 document.write 하는 HTML은 남는다(load 두 번 그대로)', async ({page}) => {
  await mountPage(page);
  const doc = '<!doctype html><body><script>document.write("<div id=\\"card\\">쓴 카드</div>")</script>';
  await page.evaluate(list => window.__mount(list), [doc]);
  await expect.poll(async () => (await inner(page, 0))?.locator('#card').textContent().catch(() => ''), {timeout: 15000}).toBe('쓴 카드');
  await page.waitForTimeout(1500);
  await expect(page.locator('#hf-root iframe')).toHaveCount(1);
  expect(await page.evaluate(() => window.__loads)).toEqual([2]);
});

const CLOSED = '다른 주소로 이동하려 해서 닫았어요';
const expectClosed = async page => {
  await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 15000});
  await expect(page.locator('.html-frame-note')).toContainText(CLOSED);
};
// 써 넣은 문서가 자기 load 전에 이동하면 load는 두 번 그대로다 → port의 'drawn'이 없어서 닫힌다.
const EARLY = {
  '곧바로': '<!doctype html><body>x<script>location.href="about:blank"</script>',
  '긴 작업 뒤 바깥 주소': '<!doctype html><body>x<script>location.href="https://elsewhere.example/p";var t=Date.now();while(Date.now()-t<500);</script>',
  '창 message·load 위조 뒤': '<!doctype html><body>x<script>["drawn","web2-html-frame-loaded"].forEach(function(t){parent.postMessage({type:t},"*")});dispatchEvent(new Event("load"));location.href="about:blank"</script>',
  // port를 훔치려는 시도: 처리 중 event·원형 바꿔치기. 훔치면 'drawn'을 흉내 내 남게 된다.
  'port 훔치기 시도 뒤': '<!doctype html><body>x<script>var p=window.event&&window.event.ports&&window.event.ports[0];if(p)p.postMessage({type:"drawn"});var o=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(){o.call(this,{type:"drawn"})};dispatchEvent(new Event("load"));location.href="about:blank"</script>',
};
for (const [name, doc] of Object.entries(EARLY)) test(`자기 load 전에 이동하면 닫힌다: ${name}`, async ({page}) => {
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [doc]);
  await expectClosed(page);
});

// 거짓 닫힘이 없어야 한다: 바쁜 기기(CPU 20배 느리게 + 문서가 쓰이는 중·load 때 오래 걸리는 일)에서도 'drawn'이 여유 안에 와서 남는다.
test('바쁜 기기에서도 정상 문서는 남는다', async ({page}) => {
  test.setTimeout(180000);
  const cdp = await page.context().newCDPSession(page);
  await mountPage(page);
  await cdp.send('Emulation.setCPUThrottlingRate', {rate: 20});
  const busy = ms => `var t=Date.now();while(Date.now()-t<${ms});`;
  const heavy = n => `<!doctype html><body><div id="card">카드 ${n}</div><script>${busy(2500)}addEventListener('load',function(){${busy(2500)}})</script>`;
  await page.evaluate(list => window.__mount(list), [heavy(1), heavy(2), CARD(3), CARD(4)]);
  for (let i = 0; i < 4; i++) await expect.poll(async () => (await inner(page, i))?.locator('#card').textContent().catch(() => ''), {timeout: 60000}).toBe(`카드 ${i + 1}`);
  await page.waitForTimeout(4000);
  await expect(page.locator('#hf-root iframe')).toHaveCount(4);
  expect(await page.evaluate(() => window.__loads)).toEqual([2, 2, 2, 2]);
});

// 이슈 4945번 ②: 답이 끝나지 않는 주소로 이동하면 load가 오지 않는다. 떠나려는 순간의 신호로 바로 닫는다.
const HANG = 'https://elsewhere.example/hang';
const hanging = async page => {
  const asked = [];
  await page.route('https://elsewhere.example/**', r => { asked.push(r.request().url()); /* 끝까지 답하지 않는다 */ });
  return asked;
};
for (const [name, doc, click] of [
  ['그린 뒤 스스로', `<!doctype html><body>x<script>addEventListener('load',function(){setTimeout(function(){location.href='${HANG}'},100)})</script>`, false],
  ['링크를 눌러', `<!doctype html><body><a id="go" href="${HANG}">가기</a>`, true],
  ['자기 load 전에', `<!doctype html><body>x<script>location.href='${HANG}'</script>`, false],
  ['떠남 신호를 막으려 한 뒤', `<!doctype html><body>x<script>onbeforeunload=null;var o=MessagePort.prototype.postMessage;MessagePort.prototype.postMessage=function(){};addEventListener('beforeunload',function(e){e.stopImmediatePropagation()},true);window.addEventListener=function(){};addEventListener('load',function(){});setTimeout(function(){location.href='${HANG}'},300)</script>`, false],
]) test(`끝나지 않는 주소로 이동하면 닫힌다: ${name}`, async ({page}) => {
  await hanging(page);
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [doc]);
  if (click) { await expect.poll(async () => (await inner(page, 0))?.locator('#go').count().catch(() => 0)).toBe(1); await (await inner(page, 0)).locator('#go').click({noWaitAfter: true}); }
  await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 5000});
  await expect(page.locator('.html-frame-note')).toContainText(CLOSED);
});

test('떠나지 않는 누름은 닫지 않는다: 문서 안 자리·메일·전화·다운로드·새 창·폼·앱 화면의 전화 링크', async ({page}) => {
  await hanging(page);
  await mountPage(page);
  const doc = `<!doctype html><body><a id="hash" href="#low">아래로</a> <a id="mail" href="mailto:a@example.org">메일</a> <a id="tel" href="tel:0000">전화</a> <a id="down" download="a.csv" href="data:text/csv,a">받기</a> <a id="blank" target="_blank" href="${HANG}">새 창</a><form action="${HANG}"><button id="send">보내기</button></form><p id="low">아래</p>`;
  await page.evaluate(list => window.__mount(list), [doc]);
  await expect.poll(async () => (await inner(page, 0))?.locator('#low').count().catch(() => 0)).toBe(1);
  await page.waitForTimeout(1700); // 그리기 확인 여유가 지난 뒤
  for (const id of ['hash', 'mail', 'tel', 'down', 'blank', 'send']) {
    await (await inner(page, 0)).locator('#' + id).click({noWaitAfter: true});
    await page.waitForTimeout(700);
    await expect(page.locator('#hf-root iframe'), id).toHaveCount(1);
    await expect(page.locator('.html-frame-note'), id).toHaveText('');
  }
  await page.evaluate(() => { const a = document.createElement('a'); a.id = 'appTel'; a.href = 'tel:0000'; a.textContent = '앱 전화'; document.body.prepend(a); });
  await page.locator('#appTel').click({noWaitAfter: true});
  await page.waitForTimeout(700);
  await expect(page.locator('#hf-root iframe')).toHaveCount(1);
  // 앞의 누름들이 이동 막기를 풀어 두지 않는다.
  await page.waitForTimeout(600);
  await (await inner(page, 0)).evaluate(url => { location.href = url; }, HANG).catch(() => {});
  await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 5000});
});

// 이슈 4945번 ③: load 뒤 스스로 document.open으로 다시 쓰는 문서(계산기·차트 등)는 이동이 아니다 — 창 안 host가 살아 있어 물음에 답하므로 남는다.
// 다시 쓴 뒤 이동하면(끝나지 않는 주소·바로 이동·신호 흉내 포함) 전처럼 닫고, 묻는 동안 이동해 간 문서는 보이지 않는다.
const REWRITE = (after = '', body = '<p id="card">다시 쓴 글</p>') => `<!doctype html><body>x<script>addEventListener("load",function(){setTimeout(function(){document.open();document.write(${JSON.stringify(body).replace(/<\//g, '<\\/')});document.close();${after}},50)})</script>`;
for (const width of [344, 412, 880, 1280]) test(`load 뒤 스스로 다시 열어 쓰는 문서는 남고 높이도 맞는다 (${width})`, async ({page}) => {
  await page.setViewportSize({width, height: 900});
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [REWRITE('', '<div id="card" style="height:900px">다시 쓴 글</div>')]);
  await expect.poll(async () => (await inner(page, 0))?.locator('#card').textContent().catch(() => ''), {timeout: 15000}).toBe('다시 쓴 글');
  await page.waitForTimeout(2200);
  await expect(page.locator('#hf-root iframe')).toHaveCount(1); await expect(page.locator('#hf-root iframe')).toBeVisible();
  await expect(page.locator('.html-frame-note')).toHaveText('');
  const h = (await page.locator('#hf-root iframe').boundingBox()).height; expect(h).toBeGreaterThan(900); expect(h).toBeLessThan(935);
});
for (const [name, after] of Object.entries({
  '바로 이동': 'location.href="about:blank"',
  '잠시 뒤 이동': 'setTimeout(function(){location.href="about:blank"},400)',
  '답을 흉내 낸 뒤 이동': 'parent.postMessage({type:"same"},"*");parent.postMessage({type:"drawn"},"*");setTimeout(function(){location.href="about:blank"},30)',
  '스스로 새로고침': 'setTimeout(function(){location.reload()},300)',
  '끝나지 않는 주소': `setTimeout(function(){location.href=${JSON.stringify(HANG)}},600)`,
})) test(`스스로 다시 쓴 뒤 이동하면 닫힌다: ${name}`, async ({page}) => {
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [REWRITE(after)]);
  await expectClosed(page);
});
test('다시 쓴 문서에도 같은 막음(CSP)이 남는다: 바깥 그림·요청이 나가지 않는다', async ({page}) => {
  // 막힌 읽기도 브라우저는 '요청'으로 알린다 — 실패 까닭이 csp가 아닌 것만 나간 것이다.
  const out = [], csp = []; const far = r => r.url().includes('elsewhere.example');
  page.on('request', r => { if (far(r)) out.push(r.url()); }); page.on('requestfailed', r => { if (far(r) && r.failure()?.errorText === 'csp') csp.push(r.url()); });
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), [REWRITE('', '<p id="card">다시 쓴 글</p><img src="https://elsewhere.example/a.png"><script>fetch("https://elsewhere.example/b").catch(function(){})<' + '/script>')]);
  await expect.poll(async () => (await inner(page, 0))?.locator('#card').textContent().catch(() => ''), {timeout: 15000}).toBe('다시 쓴 글');
  await page.waitForTimeout(500); expect(out).toEqual(csp);
});
