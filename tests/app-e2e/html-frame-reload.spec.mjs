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

test('진짜 이동은 여전히 닫힌다: 문서가 쓰이자마자 곧바로 이동(자기 load가 나기 전)', async ({page}) => {
  await mountPage(page);
  await page.evaluate(list => window.__mount(list), ['<!doctype html><body>x<script>location.href="about:blank"</script>']);
  await expect(page.locator('#hf-root iframe')).toHaveCount(0, {timeout: 15000});
  await expect(page.locator('.html-frame-note')).toContainText('다른 주소로 이동하려 해서 닫았어요');
});
