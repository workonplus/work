import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {openKindMenu, basketKindButton} from './helpers/basket-kind.mjs';
import {openWriteFromEntry} from './helpers/write-opener.mjs';
import {edWin} from './helpers/note-editor.mjs';
// EW-창가장자리(V90-EW1·V91-EW2, 2026-12-08 사용자: "PC에서 노트 큰 쓰기 창을 열면 창 왼쪽·오른쪽 끝 바깥에 뒤 화면 테두리 선이 가늘게 삐져나와 보임").
// 원인: 창 좌우를 CSS px 정수로 반올림(Math.round)했는데 뒤 본문 칸은 소수점 자리(예: 209.67 → 1408.33)라, 125%·150%·175% 같은 분수 배율에서
// 창 가장자리와 뒤 카드·줄 테두리가 서로 다른 장치 픽셀에 그려져 한 줄이 비쳤다.
// EW1의 ::before 덮개는 창 자신의 쌓임 맥락 안(z-index:-1)이라 창 배경·테두리 *위*에 그려져 머리줄·아래 줄이 바탕색이 되고 테두리·모서리가 사라졌다(검증 판정 V91-VF10).
// EW2는 덮개를 창과 따로인 요소(.ed-window-edge, 창 바로 뒤 한 층)로 바꿨다. 지킴: 큰 창(ed-window 하나가 노트·업데이트·보고·조직 기록 창을 모두 그린다)을 연 동안
//  ① 창 사각형이 본문 칸(머리줄) 사각형을 덮는다(바깥으로만 올림),
//  ② 실제 그린 화면에서 창 좌우 끝 바깥 장치 픽셀 줄이 화면 바탕색 그대로다(스크린샷 픽셀),
//  ③ 창 크기를 바꾸거나 왼쪽 메뉴를 접은 채 열어도, 뒤 화면을 스크롤해도 같다,
//  ④ 창 모양(배경·테두리·둥근 모서리·그림자 없음)이 덮개가 없을 때(=main)와 같다 — 라이트·다크 모두 머리줄·아래 줄 바탕과 모서리가 살아 있다.
// 서버는 흉내 낸 것이고 노트 이름·글은 모두 가짜다. 폭 884는 폴드 펼침, 나머지는 PC.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const at = '2026-10-03T01:00:00Z';
const makeNotes = count => Array.from({length: count}, (_, i) => ({id: 'n' + i, workspace_id: 'w', kind: 'note', title: '예시 노트 ' + i, raw_text: '예시 본문 ' + i, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {}, doc: null}));

async function openNoteList(page, count = 14) {
  const notes = makeNotes(count);
  await openHome(page, {features: []});
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', async r => {
    const q = new URL(r.request().url()).searchParams;
    if (r.request().method() === 'GET') {
      if (q.get('metadata')) return r.fulfill({json: []});
      return r.fulfill({json: notes.filter(x => !q.get('kind') || 'eq.' + x.kind === q.get('kind')).slice(Number(q.get('offset') || 0))});
    }
    return r.fulfill({json: []});
  });
  await page.route(SB + '/rest/v1/app_record_links?**', r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await openKindMenu(page, 'note');
  await basketKindButton(page, 'note').click();
  await expect(page.locator('[data-note-row="n0"]')).toBeVisible();
}
async function openNewNote(page) {
  await page.locator('[data-note-list] [data-note-new]').click();
  await expect(edWin(page)).toBeVisible();
  await expect(edWin(page)).toHaveAttribute('data-ed-nav', 'side');
  await expect(edWin(page).locator('.ed-window-body .ProseMirror')).toBeVisible();
}
// 화면에 그린 그대로의 장치 픽셀을 읽는다(스크린샷 → 빈 쪽의 canvas). 이미지 도구를 따로 깔지 않는다.
async function pixelsOf(page, clip) {
  const png = (await page.screenshot({clip})).toString('base64');
  const other = await page.context().newPage();
  try {
    return await other.evaluate(async b64 => {
      const bmp = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
      const canvas = new OffscreenCanvas(bmp.width, bmp.height), ctx = canvas.getContext('2d');
      ctx.drawImage(bmp, 0, 0);
      return {width: bmp.width, height: bmp.height, data: Array.from(ctx.getImageData(0, 0, bmp.width, bmp.height).data)};
    }, png);
  } finally { await other.close(); }
}
// 창 사각형·본문 칸(머리줄) 사각형.
const frame = page => page.evaluate(() => {
  const w = document.querySelector('#edWindow'), line = document.querySelector('#appView>.app-topline');
  const R = w.getBoundingClientRect(), C = line.getBoundingClientRect(), dpr = window.devicePixelRatio;
  return {dpr, win: {left: R.left, right: R.right, top: R.top, bottom: R.bottom}, col: {left: C.left, right: C.right}, width: document.documentElement.clientWidth, height: window.innerHeight, bg: getComputedStyle(document.body).backgroundColor};
});
// 창 둘레(좌·우·위·아래 끝 바깥 장치 픽셀 3칸과 창 자신의 테두리 쪽 안쪽 2칸)를 실제 그린 장치 픽셀로 읽어, 뒤 화면 요소를 모두 감춘(visibility:hidden) 같은 화면과 비교한다.
// 같으면 뒤 화면이 이 둘레에 한 칸도 비치지 않은 것이다(창 자신의 테두리가 분수 배율에서 번지는 칸은 두 그림에 똑같이 있어 걸리지 않는다).
async function ringLeaks(page, f) {
  const dpr = f.dpr, W = 5 / dpr; // 장치 픽셀 5칸 = 바깥 3(덮개 4칸 안) + 안쪽 2
  const L = Math.round(f.win.left * dpr) / dpr, Rt = Math.round(f.win.right * dpr) / dpr, T = Math.round(f.win.top * dpr) / dpr, B = Math.round(f.win.bottom * dpr) / dpr;
  const clips = [];
  const vy = {y: Math.ceil(f.win.top + 16), height: Math.floor(f.win.bottom - 16) - Math.ceil(f.win.top + 16)}, hx = {x: Math.ceil(f.win.left + 16), width: Math.floor(f.win.right - 16) - Math.ceil(f.win.left + 16)};
  if (f.win.left >= 8) clips.push(['왼쪽', {x: L - 3 / dpr, width: W, ...vy}]);
  if (f.width - f.win.right >= 8) clips.push(['오른쪽', {x: Rt - 2 / dpr, width: W, ...vy}]);
  if (f.win.top >= 8) clips.push(['위', {y: T - 3 / dpr, height: W, ...hx}]);
  if (f.height - f.win.bottom >= 8) clips.push(['아래', {y: B - 2 / dpr, height: W, ...hx}]);
  const shots = async () => { const out = []; for (const [, clip] of clips) out.push(await pixelsOf(page, clip)); return out; };
  const real = await shots();
  const hide = await page.addStyleTag({content: 'body > :not(#edWindow) { visibility:hidden !important; }'});
  const reference = await shots();
  await hide.evaluate(el => el.remove());
  const bad = [];
  clips.forEach(([name], i) => {
    let n = 0, sample = '';
    for (let k = 0; k < real[i].data.length; k += 4) {
      // 장치 픽셀 1칸 어긋남(뒤 화면 선)은 색이 5 이상 달라진다. 창 자신의 번짐은 두 그림에 같고, 레이아웃 1/64px 반올림 차이만 2 이내로 본다.
      if (Math.max(Math.abs(real[i].data[k] - reference[i].data[k]), Math.abs(real[i].data[k + 1] - reference[i].data[k + 1]), Math.abs(real[i].data[k + 2] - reference[i].data[k + 2])) > 2) { n++; sample ||= `${[...real[i].data.slice(k, k + 3)]} ← 뒤 화면 없이 ${[...reference[i].data.slice(k, k + 3)]}`; }
    }
    if (n) bad.push(`${name} 끝 둘레 ${n}칸에 뒤 화면이 비침(예 ${sample})`);
  });
  return bad;
}
async function expectClean(page, label) {
  const f = await frame(page);
  // ① 창이 본문 칸을 덮는다(바깥으로만 올림 — 아래 한 장치 픽셀 이내).
  const slack = 1 / f.dpr + 0.02;
  expect(f.win.left, `${label} 창 왼쪽이 본문 칸 왼쪽(${f.col.left})보다 안쪽`).toBeLessThanOrEqual(f.col.left + 0.001);
  expect(f.win.right, `${label} 창 오른쪽이 본문 칸 오른쪽(${f.col.right})보다 안쪽`).toBeGreaterThanOrEqual(f.col.right - 0.001);
  expect(f.col.left - f.win.left, `${label} 창 왼쪽이 본문 칸에서 너무 바깥`).toBeLessThanOrEqual(slack);
  expect(f.win.right - f.col.right, `${label} 창 오른쪽이 본문 칸에서 너무 바깥`).toBeLessThanOrEqual(slack);
  // ② 실제 그린 화면의 창 둘레에 뒤 화면이 비치지 않는다.
  expect(await ringLeaks(page, f), `${label} 창 끝 바깥에 뒤 화면 선이 비침`).toEqual([]);
  return f;
}

const WIDTHS = [884, 1280, 1366, 1440, 1600, 1920], SCALES = [1, 1.25, 1.5, 1.75];
for (const dsf of SCALES) {
  test.describe(`화면 배율 ${dsf}`, () => {
    test.use({deviceScaleFactor: dsf});
    for (const width of WIDTHS) {
      test(`새 노트 큰 창: 목록이 찬 화면에서 창 좌우 끝 바깥에 뒤 화면이 안 비침 ${width}`, async ({page}) => {
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.setViewportSize({width, height: 900});
        await openNoteList(page);
        await openNewNote(page);
        await expectClean(page, `${width}@${dsf}`);
        // ③-a 창을 연 채 창 크기를 바꾼다(PC 폭 안에서).
        const narrower = width > 1000 ? width - 90 : width - 40;
        await page.setViewportSize({width: narrower, height: 860});
        await expect.poll(async () => (await frame(page)).width).toBe(narrower);
        await expect.poll(async () => { const f = await frame(page); return f.col.left - f.win.left >= -0.001 && f.win.right - f.col.right >= -0.001; }).toBe(true);
        await expectClean(page, `${narrower}@${dsf} 크기 바꾼 뒤`);
        expect(errors).toEqual([]);
      });
    }
  });
}

// ③-b 왼쪽 메뉴를 접은 채 열어도 창 뒤로 뒤 화면이 비치지 않는다(창이 화면 끝까지 쓰거나, 쓰더라도 본문 칸을 덮는다).
for (const dsf of [1, 1.25, 1.5]) {
  test.describe(`메뉴 접음 배율 ${dsf}`, () => {
    test.use({deviceScaleFactor: dsf});
    test(`왼쪽 메뉴를 접고 연 새 노트 큰 창 1440@${dsf}`, async ({page}) => {
      await page.setViewportSize({width: 1440, height: 900});
      await openNoteList(page);
      await page.locator('#appView > .app-topline .topline-nav-toggle').click();
      await expect(page.locator('#appView')).toHaveClass(/nav-collapsed/);
      await page.locator('[data-note-list] [data-note-new]').click();
      await expect(edWin(page)).toBeVisible();
      await expect(edWin(page).locator('.ed-window-body .ProseMirror')).toBeVisible();
      const f = await frame(page);
      expect(f.win.left).toBeLessThanOrEqual(f.col.left + 0.001);
      expect(f.win.right).toBeGreaterThanOrEqual(f.col.right - 0.001);
      expect(await ringLeaks(page, f)).toEqual([]);
    });
  });
}

// ⑥ 같은 큰 창 부품을 쓰는 다른 창(업데이트 창 — 사업 보고·조직 기록 창도 같은 ed-window.js)도 같은 틀.
for (const [width, dsf] of [[1440, 1.25], [1366, 1.25], [1600, 1.5]]) {
  test.describe(`업데이트 창 배율 ${dsf}`, () => {
    test.use({deviceScaleFactor: dsf});
    test(`업데이트 큰 창도 창 끝 바깥에 뒤 화면이 안 비침 ${width}@${dsf}`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await openHome(page, {features: []});
      await openWriteFromEntry(page, width);
      await expect(edWin(page)).toHaveAttribute('data-ed-nav', 'side');
      await expectClean(page, `업데이트 ${width}@${dsf}`);
    });
  });
}

// ③-c 뒤 화면이 스크롤되는 만큼 긴 화면(노트 90개)에서 창을 연 채 뒤 화면을 소수점 위치까지 스크롤해도 창 자리는 그대로고 끝 바깥에 뒤 선이 안 비친다.
for (const [width, dsf] of [[1366, 1.25], [1600, 1.5], [1680, 1.75]]) {
  test.describe(`뒤 화면 스크롤 배율 ${dsf}`, () => {
    test.use({deviceScaleFactor: dsf});
    test(`창을 연 채 뒤 화면을 스크롤해도 창 끝 바깥이 깨끗함 ${width}@${dsf}`, async ({page}) => {
      await page.setViewportSize({width, height: 900});
      await openNoteList(page, 90);
      expect(await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight), '스크롤이 생기는 화면이어야 시험이 뜻이 있음').toBeGreaterThan(400);
      await openNewNote(page);
      const first = await expectClean(page, `${width}@${dsf} 스크롤 전`);
      for (const y of [37.4, 123.7, 311.3]) {
        await page.evaluate(top => window.scrollTo(0, top), y);
        expect(await page.evaluate(() => Math.round(document.scrollingElement.scrollTop)), '뒤 화면이 실제로 스크롤됨').toBeGreaterThan(30);
        const f = await expectClean(page, `${width}@${dsf} 스크롤 ${y}`);
        expect(f.win, `창 자리가 스크롤에 안 움직임(${y})`).toEqual(first.win);
      }
    });
  });
}

// ④ 창 모양: 큰 창(배경·테두리·둥근 모서리·안쪽 줄)이 바깥 덮개가 없을 때(= main의 모양)와 같다.
// 바깥 덮개를 끈 같은 화면과 창 안쪽 그림을 비교하고, 창 자신의 색·테두리·모서리·그림자를 값과 픽셀로 지킨다.
for (const scheme of ['light', 'dark']) {
  for (const [width, dsf] of [[1280, 1], [1366, 1.25], [1600, 1.5], [1680, 1.75], [884, 1.25]]) {
    test.describe(`창 모양 ${scheme} 배율 ${dsf}`, () => {
      test.use({deviceScaleFactor: dsf, colorScheme: scheme});
      test(`큰 창 모양이 바깥 둘레 없을 때와 같음 ${scheme} ${width}@${dsf}`, async ({page}) => {
        await page.setViewportSize({width, height: 900});
        await openNoteList(page);
        await openNewNote(page);
        const shape = await page.evaluate(() => {
          const w = document.querySelector('#edWindow'), cs = getComputedStyle(w), head = w.querySelector('.ed-window-head'), probe = document.createElement('i');
          const resolve = name => { probe.style.color = `var(${name})`; document.body.append(probe); const c = getComputedStyle(probe).color; probe.remove(); return c; };
          return {bg: cs.backgroundColor, surface: resolve('--kptu-surface'), border: cs.borderTopColor, borderToken: resolve('--kptu-border'), borderWidth: cs.borderTopWidth, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow, headBg: getComputedStyle(head).backgroundColor, page: resolve('--kptu-bg'), pageBody: getComputedStyle(document.body).backgroundColor};
        });
        // 창 자신: 흰 바탕(표면색) + 테두리색 1px + 둥근 모서리 12px + 그림자 없음(= main). 바깥 둘레는 화면 바탕색.
        expect(shape.bg, '창 바탕이 표면색').toBe(shape.surface);
        expect(shape.border, '창 테두리색').toBe(shape.borderToken);
        expect(shape.borderWidth).toBe('1px');
        expect(shape.radius, '창 모서리').toBe('12px');
        expect(shape.shadow, '창 그림자(main과 같게 없음)').toBe('none');
        expect(shape.surface, '창 바탕과 화면 바탕이 서로 다른 색(시험이 뜻이 있음)').not.toBe(shape.page);
        const f = await frame(page);
        const parse = c => c.match(/\d+/g).slice(0, 3).join(','), R = f.win;
        // 머리줄 한가운데·창 안쪽 칸이 창 바탕(표면색)이다 — 화면 바탕색이면 덮개가 창 위로 올라온 것(EW1 결함).
        const at = async (x, y) => (await pixelsOf(page, {x: Math.floor(x), y: Math.floor(y), width: 1, height: 1})).data.slice(0, 3).join(',');
        expect(await at((R.left + R.right) / 2, R.top + 6), '머리줄 바탕').toBe(parse(shape.surface));
        expect(await at(R.left + 40, R.bottom - 6), '아래 줄 바탕').toBe(parse(shape.surface));
        // 둥근 모서리: 곡선 바깥 한 칸은 화면 바탕색, 안쪽은 창 바탕(모서리가 살아 있다).
        expect(await at(R.left + 1, R.top + 1), '왼쪽 위 모서리 바깥').toBe(parse(shape.page));
        expect(await at(R.left + 7, R.top + 7), '왼쪽 위 모서리 안쪽').toBe(parse(shape.surface));
        // 창 안쪽 그림(안쪽 2px 안, 모서리 곡선 밖)은 바깥 덮개를 감춘 같은 화면과 한 칸도 다르지 않다.
        const inset = 2, size = 48;
        const clips = [
          {x: R.left + inset, y: R.top + size, width: size, height: 120}, {x: R.right - inset - size, y: R.top + size, width: size, height: 120},
          {x: R.left + size, y: R.top + inset, width: 200, height: 46}, {x: R.left + size, y: R.bottom - inset - 46, width: 200, height: 46},
        ];
        const shoot = async () => { const out = []; for (const clip of clips) out.push((await page.screenshot({clip, animations: 'disabled', caret: 'hide'})).toString('base64')); return out; };
        // 창을 연 직후에는 늦게 그려지는 것(글꼴·상태 글)이 있을 수 있다. 이어서 두 번 찍은 그림이 같아진 뒤의 그림을 기준으로 삼는다.
        const settled = async () => { let last = await shoot(); await expect.poll(async () => { const now = await shoot(), same = now.every((x, i) => x === last[i]); last = now; return same; }).toBe(true); return last; };
        const withEdge = await settled();
        await page.addStyleTag({content: '.ed-window-edge { display:none !important; }'});
        const withoutEdge = await settled();
        clips.forEach((_, i) => expect(withEdge[i] === withoutEdge[i], `창 안쪽 그림 ${i + 1}번이 바깥 덮개 없을 때와 다름`).toBe(true));
      });
    });
  }
}
