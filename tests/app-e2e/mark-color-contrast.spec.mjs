// 색 글자 × 형광펜(색 그대로인지), 색 글자 그대로, 밑줄 선 색의 읽힘(밝은·어두운 화면). 실제 앱 CSS만 읽는 화면에서 잰다(가짜 글).
import {test, expect} from '@playwright/test';
import {testOrigin} from './helpers/test-origin.mjs';

const ORIGIN = process.env.APP_E2E_ORIGIN || testOrigin;
const INKS = ['red', 'orange', 'green', 'blue', 'purple', 'gray'];
const PEN = ['yellow', 'green', 'blue', 'pink', 'orange', 'deep-green', 'deep-blue', 'deep-pink'];
const ED = ['yellow', 'green', 'blue', 'pink', 'orange'];

async function measure(page) {
  await page.route(ORIGIN + '/app/zz-contrast.html', route => route.fulfill({contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="./base-ui.css"><link rel="stylesheet" href="./theme-tokens.css"><link rel="stylesheet" href="./ed-doc.css"><body style="background:var(--kptu-surface)"><div class="ed-doc"></div>'}));
  await page.goto(ORIGIN + '/app/zz-contrast.html');
  // 색 규칙이 실제로 읽힌 뒤에 잰다. 하나라도 못 읽으면 여기서 그 파일 이름으로 드러난다.
  await page.waitForFunction(() => [...document.querySelectorAll('link[rel="stylesheet"]')].every(link => link.sheet?.cssRules.length > 0), null, {timeout: 5000});
  return page.evaluate(({INKS, PEN, ED}) => {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
    const ctx = canvas.getContext('2d', {willReadFrequently: true});
    const rgb = color => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = color; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data].slice(0, 3); };
    const lum = c => { const [r, g, b] = rgb(c).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
    const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + .05) / (y + .05); };
    const host = document.querySelector('.ed-doc'), surface = getComputedStyle(document.body).backgroundColor, out = {plain: {}, marked: {}, changed: [], line: {}, chroma: {}};
    const put = html => { host.innerHTML = html; return host.querySelector('[data-t]'); };
    const text = (name, el, mark) => { if (getComputedStyle(el).color !== chosen) out.changed.push(name); return ratio(getComputedStyle(el).color, getComputedStyle(mark).backgroundColor); };
    let chosen = '';
    for (const ink of INKS) {
      const el = put(`<p><span class="ed-c ed-c-${ink}" data-t>가</span></p>`);
      out.plain[ink] = ratio(getComputedStyle(el).color, surface);
      // 고른 색(--ed-c)이 실제로 그려지는 값.
      const probe = put(`<p><span class="ed-c ed-c-${ink}" style="color:var(--ed-c)" data-t>가</span></p>`);
      chosen = getComputedStyle(probe).color;
      for (const c of PEN) {
        const a = put(`<p><span class="ed-c ed-c-${ink}"><mark class="hl-mark hl-pen hl-c-${c}" data-t>가</mark></span></p>`);
        out.marked[`${ink}/pen ${c}`] = text(`${ink}/pen ${c}`, a, a);
        const b = put(`<p><mark class="hl-mark hl-pen hl-c-${c}"><span class="ed-c ed-c-${ink}" data-t>가</span></mark></p>`);
        text(`${ink}/pen ${c} 밖`, b, b.parentElement);
      }
      for (const c of ED) {
        const a = put(`<p><span class="ed-c ed-c-${ink}"><mark class="ed-hl ed-hl-${c}" data-t>가</mark></span></p>`);
        out.marked[`${ink}/ed ${c} 안`] = text(`${ink}/ed ${c} 안`, a, a);
        const b = put(`<p><mark class="ed-hl ed-hl-${c}"><span class="ed-c ed-c-${ink}" data-t>가</span></mark></p>`);
        out.marked[`${ink}/ed ${c} 밖`] = text(`${ink}/ed ${c} 밖`, b, b.parentElement);
      }
    }
    for (const c of PEN) {
      const el = put(`<p><mark class="hl-mark hl-ul hl-c-${c}" data-t>가</mark></p>`);
      const line = getComputedStyle(el).textDecorationColor, [r, g, b] = rgb(line);
      out.line[c] = ratio(line, surface);
      out.chroma[c] = Math.max(r, g, b) - Math.min(r, g, b);
    }
    return out;
  }, {INKS, PEN, ED});
}
const low = (rows, min) => Object.entries(rows).filter(([, v]) => v < min).map(([k, v]) => `${k} ${v.toFixed(2)}`);

for (const scheme of ['light', 'dark']) {
  test(`색 글자·형광펜·밑줄의 읽힘: ${scheme === 'dark' ? '어두운' : '밝은'} 화면`, async ({page}) => {
    await page.emulateMedia({colorScheme: scheme});
    const out = await measure(page);
    expect(low(out.plain, 4.5), '색 글자').toEqual([]);
    // 형광 위 색 글자는 고른 색 그대로(칠해도 색이 사라지지 않는다). 읽힘 값은 기준 없이 적어 두기만 한다.
    expect(out.changed, '형광 위에서 고른 색과 달라진 글자').toEqual([]);
    test.info().annotations.push({type: '형광 위 색 글자 4.5 미만', description: low(out.marked, 4.5).join(', ') || '없음'});
    expect(low(out.line, scheme === 'dark' ? 3 : 2.5), '밑줄 선').toEqual([]);
    // '진한' 색 선은 옅은 색 선보다 색이 짙다.
    if (scheme === 'dark') for (const [pale, deep] of [['yellow', 'orange'], ['green', 'deep-green'], ['blue', 'deep-blue'], ['pink', 'deep-pink']]) expect(out.chroma[deep], deep).toBeGreaterThan(out.chroma[pale]);
  });
}
