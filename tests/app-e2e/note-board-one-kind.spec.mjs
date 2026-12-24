import { test, expect } from '@playwright/test';
import { boardFixture, nbNode, nbEditor, nbBox, nbCenter, nbBlank } from './helpers/note-board-fixture.mjs';

// BOARD-칸한종류 / B10(사용자 2026-11-28 21:21 "글상자는 일원화하기로 했잖아. +상자든 화살표 뻗어서 만드는 거든. 폰트 크기·굵게·삭제 여부 등. 이거 고쳐",
// 21:19 "노트를 보드에 추가했는데 더 왼쪽으로 이동이 안 됨, … 연결된 것처럼 선이 뜨고", "화살표 뻗어서 만든 … 왼쪽으로 드래그해서 놓으면 저기로 안 감").
// - 만드는 길([+ 상자]·연결점에서 뻗어 빈 곳에 놓은 새 칸·막대 [+ 하위]·노트 카드)과 관계없이 같은 글자 크기·굵기·테두리·모양, 고른 뒤 같은 막대, [삭제] 같음.
// - 노트 카드·화살표 칸·상자를 판 왼쪽 끝(좌표 0) 너머로 끌어 놓으면 그 자리(음수 좌표)에 저장.
// - 끄는 동안 줄 맞춤 안내선은 연결선과 다른 옅은 색, 놓으면 사라짐. 이름·글은 지어낸 것.
test.use({ hasTouch: true });
test.describe.configure({ timeout: 90000 });
const BID = 'bonekind';
const SEED = [{ id: 'R1', board_id: BID, body: '시작 칸', x: 420, y: 300 }];
const bar = page => page.locator('[data-nb-bar]');
// 칸 모양: 글자 크기·굵기·테두리 두께·모서리.
const lookOf = l => l.evaluate(el => {
  const s = getComputedStyle(el), t = getComputedStyle(el.querySelector('.nb-title') || el.querySelector('.nb-tx') || el);
  return { size: t.fontSize, weight: t.fontWeight, border: s.borderTopWidth, style: s.borderTopStyle, radius: s.borderTopLeftRadius, shadow: s.boxShadow };
});
// 고른 칸 위 막대의 보이는 단추 글자(줄 하나).
// 막대 단추 이름(첫 줄 + 폰에서 넘쳐 [… 더 보기] 줄로 접힌 단추, 원래 순서 — B29). 접어 넣느라 보인 [… 더 보기]는 빼고 센다.
const barLabels = page => bar(page).evaluate(el => [...el.querySelectorAll('.nb-bar-main > button, [data-nb-bar-row] > [data-nb-folded]')]
  .filter(b => !b.hidden && (b.dataset.nbFolded || b.getClientRects().length) && !b.hasAttribute('data-nb-fold-only'))
  .sort((a, b) => Number(a.dataset.nbIx ?? 0) - Number(b.dataset.nbIx ?? 0)).map(b => b.textContent.trim()));
const barOneLine = page => bar(page).locator('.nb-bar-main').evaluate(m => new Set([...m.children].filter(b => !b.hidden && b.offsetWidth).map(b => b.offsetTop)).size === 1);
const CARD_BAR = ['글자', '가−', '가+', '+ 하위', '+ 형제', '수정', '삭제', '…']; // S87-09b: 아이콘 + 제목 카드는 색·테두리·모양이 그려지지 않아 막대에도 없다
const FULL = ['색', '테두리', '글자', '모양', '가−', '가+', '+ 하위', '+ 형제', '수정', '삭제', '…'];
// BOARD-공통동작(B25): 손가락으로 고른 막대에는 [삭제] 앞에 [복사][붙여넣기][복제](키보드 Ctrl+C·V·D 대신) — 상자·카드 같음.
const touchBar = list => list.flatMap(l => (l === '삭제' ? ['복사', '붙여넣기', '복제', l] : [l]));
const cardPlace = (rows, id = 'n1') => rows.find(r => r.id === id).metadata.boards[BID];

async function addBox(page, text) {
  await page.locator('[data-nb-add-text]').click();
  await expect(nbEditor(page)).toBeFocused();
  await page.keyboard.type(text); await page.keyboard.press('Enter');
  await expect(nbNode(page, text)).toHaveCount(1);
}
async function choose(page, l, touch) {
  const c = await nbCenter(l), isCard = await l.getAttribute('data-nb-card') !== null;
  if (touch && isCard) { // 폰 카드: 누르면 노트가 열리므로 꾹 눌러 고르기
    const cdp = await page.context().newCDPSession(page), pt = [{ x: c.x, y: c.y, id: 1, radiusX: 1, radiusY: 1, force: 1 }];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt }); await page.waitForTimeout(700);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } else if (touch) await page.touchscreen.tap(c.x, c.y);
  else if (isCard) await l.locator('.nb-open').focus();
  else { // 흔들림 이슈 4076: 앞 칸을 만들며 판이 움직이면 이 칸이 판 위 도구 줄(배율 단추) 밑·화면 밖으로 가 누름이 도구 줄로 갔다 — 칸이 실제로 보이는 곳을 누른다.
    const seen = () => l.evaluate(el => { const r = el.getBoundingClientRect(); for (const fy of [0.5, 0.3, 0.7]) for (const fx of [0.5, 0.25, 0.75, 0.1, 0.9]) { const x = r.left + r.width * fx, y = r.top + r.height * fy, hit = document.elementFromPoint(x, y); if (hit && el.contains(hit)) return { x, y }; } return null; });
    let pt = await seen();
    if (!pt) { // 도구 줄 밑·화면 밖이면 그 칸을 판 가운데로 옮긴다(가로·세로 휠 = 판 이동, 사람이 하는 대로).
      // [맞추기]는 가장자리 여유(24px)가 도구 줄 높이(위 8px + 32px)보다 작아 맨 위 칸이 도구 줄 밑에 남을 수 있었다(흔들림 이슈 4076 재발).
      const sv = await nbBox(page.locator('[data-nb-scroll]')), b = await nbBox(l);
      await page.mouse.move(sv.x + sv.width / 2, sv.y + sv.height / 2);
      await page.mouse.wheel(b.x + b.width / 2 - (sv.x + sv.width / 2), b.y + b.height / 2 - (sv.y + sv.height / 2));
      await expect.poll(async () => (pt = await seen())).not.toBeNull(); // 찾은 그 자리를 바로 누른다(두 번 재면 그사이 알림 줄 등이 덮을 수 있다)
    }
    await page.mouse.click(pt.x, pt.y);
  }
  await expect(bar(page)).toBeVisible();
}
// 마우스로 끌기(왼쪽으로 dx).
async function dragBy(page, l, dx, dy = 0) {
  const c = await nbCenter(l);
  await page.mouse.move(c.x, c.y); await page.mouse.down();
  await page.mouse.move(c.x + dx / 3, c.y + dy / 3, { steps: 6 });
  await page.mouse.move(c.x + dx, c.y + dy, { steps: 10 });
  await page.mouse.up();
}

test('PC 1280: [+ 상자]·연결점에서 뻗은 칸·[+ 하위]·노트 카드가 같은 모양·같은 막대, [삭제] 같음', async ({ page }) => {
  const { errors, textCalls, textRows, rows } = await boardFixture(page, 1280, { bid: BID, seed: SEED });
  // ① [+ 상자] — 기본 글자 크기(보통)로 저장(예전에는 '크게').
  await addBox(page, '상자 칸');
  await expect.poll(() => textCalls.filter(c => c.method === 'POST').at(-1)?.body).toMatchObject({ font: 2, parent_id: null });
  // ② 연결점에서 뻗어 빈 곳에 놓은 새 칸.
  const start = nbNode(page, '시작 칸');
  await start.hover();
  const h = start.locator('[data-nb-handle="right"]'); await expect(h).toBeVisible();
  const hc = await nbCenter(h), blank = await nbBlank(page);
  await page.mouse.move(hc.x, hc.y); await page.mouse.down();
  await page.mouse.move(blank.x, blank.y, { steps: 10 }); await page.mouse.up();
  await expect(nbEditor(page)).toBeFocused();
  await page.keyboard.type('뻗은 칸'); await page.keyboard.press('Enter');
  await expect(nbNode(page, '뻗은 칸')).toHaveCount(1);
  expect(textCalls.filter(c => c.method === 'POST').at(-1).body).toMatchObject({ font: 2 });
  // ③ 막대 [+ 하위].
  await choose(page, start, false);
  await bar(page).locator('[data-nb-bar-child]').click();
  await expect(nbEditor(page)).toBeFocused();
  await page.keyboard.type('하위 칸'); await page.keyboard.press('Enter');
  await expect(nbNode(page, '하위 칸')).toHaveCount(1);
  // 같은 모양(글자 크기·굵기·테두리·모서리·그림자) — 뿌리(상자 칸·시작 칸)도 가지(하위 칸)도, 노트 카드도.
  const card = page.locator('[data-nb-card="n1"]');
  await expect(async () => { // 새로 그린 칸(저장 뒤 다시 그림)이 자리 잡을 때까지
    const looks = await Promise.all([nbNode(page, '상자 칸'), nbNode(page, '뻗은 칸'), nbNode(page, '하위 칸'), start, card].map(lookOf));
    const last = looks.length - 1;
    for (const [i, l] of looks.slice(0, last).entries()) expect(l, `칸 ${i}`).toEqual(looks[0]); // 노트 카드(마지막)는 S87-09 A안: 상자 없는 아이콘 + 제목 — 글자만 같은 크기·굵기
    expect(looks[last]).toMatchObject({ size: '14px', weight: '400', shadow: 'none' });
    expect(looks[0]).toMatchObject({ size: '14px', weight: '400', style: 'solid', border: '1px' });
  }).toPass({ timeout: 5000 });
  // 같은 막대(카드의 [수정] = 보드에 보일 글자, […] = 노트 메뉴).
  for (const l of [nbNode(page, '상자 칸'), nbNode(page, '뻗은 칸'), nbNode(page, '하위 칸'), card]) {
    await page.keyboard.press('Escape');
    await choose(page, l, false);
    expect(await barLabels(page), await l.textContent()).toEqual(await l.getAttribute('data-nb-card') !== null ? CARD_BAR : FULL);
  }
  // 카드 막대로 글자 크게·굵게 → 노트 자리 정보에 저장, 상자와 같은 크기 단계.
  await bar(page).locator('[data-nb-font="1"]').click();
  await expect.poll(() => cardPlace(rows).font).toBe(3);
  await bar(page).locator('[data-nb-bar-open="ink"]').click();
  await bar(page).locator('[data-nb-bold]').click();
  await expect.poll(() => cardPlace(rows).bold).toBe(true);
  await expect.poll(() => lookOf(page.locator('[data-nb-card="n1"]')).then(l => `${l.size}|${l.weight}`)).toBe('17px|700');
  // 카드 […] = 노트 메뉴.
  await bar(page).locator('[data-nb-bar-note]').click();
  await expect(page.locator('#noteDocMenu')).toBeVisible();
  await page.keyboard.press('Escape');
  // [삭제] 같음: 상자도 카드도 막대 [삭제] → 바로 빠지고 [되돌리기] 한 줄.
  await choose(page, nbNode(page, '상자 칸'), false);
  await bar(page).locator('[data-nb-bar-del]').click();
  await expect(nbNode(page, '상자 칸')).toHaveCount(0);
  await expect.poll(() => textRows.some(t => t.body === '상자 칸')).toBe(false);
  await choose(page, page.locator('[data-nb-card="n1"]'), false);
  await bar(page).locator('[data-nb-bar-del]').click();
  await expect(page.locator('[data-nb-card="n1"]')).toHaveCount(0);
  await expect.poll(() => rows[0].metadata.boards?.[BID]).toBeUndefined();
  await expect(page.getByRole('button', { name: '되돌리기' }).last()).toBeVisible();
  expect(errors).toEqual([]);
});

test('PC 1280: 노트 카드·연결점에서 뻗은 칸·상자를 왼쪽 끝(좌표 0) 너머로 끌어 놓으면 그 자리, 안내선은 옅은 점선·놓으면 사라짐', async ({ page }) => {
  const { errors, textRows, rows } = await boardFixture(page, 1280, { bid: BID, seed: [...SEED, { id: 'B2', board_id: BID, body: '줄 맞춤 칸', x: 40, y: 140 }] });
  // 보이는 판 왼쪽이 좌표 0 가까이 오게 먼저 판을 오른쪽으로 옮겨 둔다(빈 곳 끌기).
  const blank = await nbBlank(page);
  await page.mouse.move(blank.x, blank.y); await page.mouse.down(); await page.mouse.move(blank.x + 300, blank.y, { steps: 6 }); await page.mouse.up();
  // 노트 카드(x 40) → 왼쪽으로 화면 260px.
  await dragBy(page, page.locator('[data-nb-card="n1"]'), -260);
  await expect.poll(() => cardPlace(rows).x).toBeLessThan(-100);
  // 연결점에서 뻗은 칸(시작 칸 오른쪽 연결점 → 빈 곳) → 왼쪽 끝 너머.
  const start = nbNode(page, '시작 칸');
  await start.hover();
  const h = start.locator('[data-nb-handle="right"]'); await expect(h).toBeVisible();
  const hc = await nbCenter(h);
  await page.mouse.move(hc.x, hc.y); await page.mouse.down(); await page.mouse.move(hc.x + 160, hc.y + 200, { steps: 10 }); await page.mouse.up();
  await expect(nbEditor(page)).toBeFocused();
  await page.keyboard.type('뻗은 칸'); await page.keyboard.press('Enter');
  const grown = nbNode(page, '뻗은 칸');
  await expect(grown).toHaveCount(1);
  await expect(grown).not.toHaveClass(/nb-pending/); // 흔들림 이슈 4075: 저장 중(임시) 칸은 끌 수 없다 — 저장된 뒤 끈다
  // 좌표 0보다 60px 왼쪽 화면 자리. 판(.nb-board, 크기 0·원점 0 0)의 화면 왼쪽 = 좌표 0.
  // 흔들림 이슈 4075: 예전엔 카드 왼쪽으로 쟀는데, 카드를 끄는 동안 가장자리 밀기로 판이 많이 움직이면 카드가 화면 밖이 되어 그리지 않아(S71-52) 기다리다 끝났다.
  const leftOfZero = async () => (await page.locator('[data-nb-board]').evaluate(el => el.getBoundingClientRect().left)) - 60;
  const zero = await leftOfZero();
  const gb = await nbBox(grown);
  await dragBy(page, grown, Math.max(zero, 40) - gb.x - 20);
  await expect.poll(() => textRows.find(t => t.body === '뻗은 칸').x).toBeLessThan(0);
  // 상자(시작 칸) → 줄 맞춤 칸 왼쪽 끝과 줄이 맞는 자리에서 잠깐 멈춤 = 안내선(옅은 짧은 점선), 더 왼쪽으로 가서 놓으면 그 자리·안내선 사라짐.
  // 흔들림 이슈 4075: 앞의 끌기들이 왼쪽 가장자리 띠(EDGE 36px)에서 판을 저절로 밀어(누른 시간만큼) 판 자리가 실행마다 다르다.
  // 줄 맞춤 자리가 그 띠 안·밖이면 끄는 동안 판이 밀려 줄 맞춤 칸이 비켜 가 안내선이 안 생겼다 — 줄 맞춤 자리가 보드 안쪽에 오게 판을 먼저 옮긴다(사람이 하는 대로).
  // 또 맞춤선은 그려진 칸에만 붙는다(화면 밖 칸은 떼어 둠, S71-52). 줄 맞춤 칸은 보이는 영역 바로 위(도구 줄 위)에 있어, 그때까지의 화면 이동에 따라 떼어져 있기도 했다(CI 20번 중 1번)
  // — 줄 맞춤 칸이 보이는 영역 안(도구 줄 아래)에도 오게 세로로도 옮긴다.
  const sv = await nbBox(page.locator('[data-nb-scroll]'));
  const target = nbNode(page, '줄 맞춤 칸');
  const alignX = async () => { const a = await nbBox(start), b = await nbBox(target), c = await nbCenter(start); return c.x + (b.x - a.x) + 2; };
  const lackX = Math.max(0, sv.x + 120 - await alignX()), lackY = Math.max(0, sv.y + 80 - (await nbBox(target)).y);
  if (lackX || lackY) { // 판 이동 = 휠(PC 마우스 빈 곳 끌기는 사각형 고르기라 판이 안 움직인다)
    await page.mouse.move(sv.x + sv.width / 2, sv.y + sv.height - 30);
    await page.mouse.wheel(-Math.ceil(lackX), -Math.ceil(lackY));
  }
  await expect.poll(alignX).toBeGreaterThan(sv.x + 60);
  await expect.poll(async () => (await nbBox(target)).y).toBeGreaterThan(sv.y + 50);
  await expect(target).toHaveCount(1);
  const sb = await nbBox(start), tb = await nbBox(nbNode(page, '줄 맞춤 칸')), sc = await nbCenter(start);
  const zeroNow = await leftOfZero(); // 판을 옮겼으면 좌표 0 화면 자리도 바뀐다
  await page.mouse.move(sc.x, sc.y); await page.mouse.down();
  await page.mouse.move(sc.x - 30, sc.y + 30, { steps: 5 });
  await page.mouse.move(sc.x + (tb.x - sb.x) + 2, sc.y + 30, { steps: 10 });
  // 안내선은 끄는 동안 다시 그려진다(요소가 바뀜) — 한 번에 찾아 읽는다(흔들림 이슈 4075: 찾은 뒤 읽기 전에 바뀌어 기다리다 끝남).
  const readGuide = () => page.evaluate(() => { const el = document.querySelector('.nb-guide:not([visibility="hidden"])'); if (!el) return null; const s = getComputedStyle(el); return { stroke: s.stroke, opacity: s.strokeOpacity, dash: s.strokeDasharray, link: s.getPropertyValue('--nb-link-on').trim() }; });
  let guide = null;
  await expect.poll(async () => (guide = await readGuide())).not.toBeNull();
  expect(Number(guide.opacity)).toBeLessThan(1);
  expect(guide.dash.replace(/px|,/g, ' ').trim().split(/\s+/).join(' ')).toBe('2 4');
  await page.mouse.move(Math.max(zeroNow, 40) + 10, sc.y + 30, { steps: 10 });
  await page.mouse.up();
  await expect.poll(() => textRows.find(t => t.id === 'R1').x).toBeLessThan(0);
  await expect(page.locator('.nb-guide:not([visibility="hidden"])')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('폰 412: [+ 상자]·[+ 하위]·노트 카드가 같은 모양·같은 막대, 카드 [삭제] = 보드에서 빼기', async ({ page }) => {
  const { errors, rows } = await boardFixture(page, 412, { bid: BID, seed: SEED });
  await addBox(page, '상자 칸');
  const start = nbNode(page, '시작 칸');
  await choose(page, start, true);
  await bar(page).locator('[data-nb-bar-child]').tap();
  await expect(nbEditor(page)).toBeFocused();
  await page.keyboard.type('하위 칸'); await page.keyboard.press('Enter');
  await expect(nbNode(page, '하위 칸')).toHaveCount(1);
  const card = page.locator('[data-nb-card="n1"]');
  await expect(async () => {
    const looks = await Promise.all([nbNode(page, '상자 칸'), nbNode(page, '하위 칸'), start, card].map(lookOf));
    const last = looks.length - 1;
    for (const [i, l] of looks.slice(0, last).entries()) expect(l, `칸 ${i}`).toEqual(looks[0]); // 노트 카드(마지막)는 S87-09 A안: 상자 없는 아이콘 + 제목 — 글자만 같은 크기·굵기
    expect(looks[last]).toMatchObject({ size: '14px', weight: '400', shadow: 'none' });
    expect(looks[0]).toMatchObject({ size: '14px', weight: '400', style: 'solid', border: '1px' });
  }).toPass({ timeout: 5000 });
  const unselect = async () => { const b = await nbBlank(page); await page.touchscreen.tap(b.x, b.y); await expect(bar(page)).toBeHidden(); }; // 고른 칸을 다시 누르면 고치기, 고른 채 꾹 누르면 함께 고르기
  await unselect();
  await choose(page, nbNode(page, '하위 칸'), true);
  const boxBar = await barLabels(page);
  expect(await barOneLine(page)).toBe(true); // 폰 막대도 한 줄(B29) — 넘친 단추는 [… 더 보기] 줄
  await unselect();
  await choose(page, card, true);
  expect(await barLabels(page)).toEqual(touchBar(CARD_BAR));
  expect(await barOneLine(page)).toBe(true);
  expect(boxBar).toEqual(touchBar(FULL));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await bar(page).locator('[data-nb-bar-del]').tap();
  await expect(card).toHaveCount(0);
  await expect.poll(() => rows[0].metadata.boards?.[BID]).toBeUndefined();
  expect(errors).toEqual([]);
});
