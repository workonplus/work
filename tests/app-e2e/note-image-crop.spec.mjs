// NOTE-사진자르기(명진 12/5 "사진 자르기 가능하게. 넣은 후 잘라서 본문에 쓰기"): 노트 본문 사진 → 블록 메뉴 [자르기] → 창에서 틀을 맞추고 [적용]
// = 잘린 JPEG 한 장이 노트의 기존 [사진] 길로 올라가고, 본문의 그 사진 마디가 새 파일을 가리킨다(크기·정렬·설명은 그대로, 원본 첨부는 남음).
// [취소]·뒤로가기·Esc는 아무것도 올리지 않고 본문도 그대로. ↶ 한 번에 이전 모습. 올리기·불러오기 실패·멈춤은 일상어 안내(무한 '처리 중' 없음).
// 시험 틀 tests/app-e2e/ed-crop-fixture.html(합성 그림 640×480: 왼위 빨강·오른위 초록·왼아래 파랑·오른아래 노랑). 폰 412·폴드 884·PC 1280.
import {test, expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
import {finger} from './helpers/finger.mjs';

const fixture = `${appOrigin}/tests/app-e2e/ed-crop-fixture.html`;
const para = text => ({type: 'paragraph', attrs: {style: 'body'}, content: [{type: 'text', text}]});
const photoNode = (attrs = {}) => ({type: 'image', attrs: {src: 'drive:orig', alt: '설명', width: 320, align: 'center', ...attrs}});
const DOC = {v: 'ed1', doc: {type: 'doc', content: [para('윗글'), photoNode(), para('아랫글')]}};
const modal = page => page.locator('#noteCropModal');
const images = page => page.evaluate(() => window.ed.getValue().doc.content.filter(n => n.type === 'image').map(n => n.attrs));
const rgbNear = (px, want) => px.every((v, i) => Math.abs(v - want[i]) < 40);
const RED = [0xee, 0x22, 0x22], GREEN = [0x22, 0xbb, 0x22], BLUE = [0x22, 0x22, 0xee], YELLOW = [0xee, 0xee, 0x22];

async function open(page, {width = 1280, exif = '', touch = false, name = ''} = {}) {
  await page.setViewportSize({width, height: 900});
  if (touch) await finger(page);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`${fixture}?doc=${encodeURIComponent(JSON.stringify(DOC))}${exif ? `&exif=${exif}` : ''}${name ? `&name=${encodeURIComponent(name)}` : ''}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.ed-input .ed-photo-img').first()).toBeVisible();
  return errors;
}
// 사진을 눌러 고른 뒤 블록 메뉴(PC: 손잡이 ⠿, 폰: 서식 줄 [블록 메뉴])에서 [자르기].
async function openCrop(page, {phone = false} = {}) {
  await page.locator('.ed-input .ed-photo').first().click();
  if (phone) await page.getByRole('button', {name: '블록 메뉴', exact: true}).first().click();
  else {
    await expect.poll(async () => { const g = await page.locator('.ed-grip').boundingBox(), p = await page.locator('.ed-input .ed-photo').first().boundingBox(); return !!g && g.y >= p.y - 30 && g.y <= p.y + p.height; }).toBe(true);
    await page.locator('.ed-grip').click();
  }
  await page.locator('.ed-block-menu [data-ed-block-cmd="x:crop"]').click();
  await expect(modal(page)).toBeVisible();
  await expect(modal(page).locator('[data-ncrop-stage]')).toBeVisible();
}
const box = page => modal(page).locator('[data-ncrop-box]');
const rect = async page => { const s = await modal(page).locator('[data-ncrop-stage]').boundingBox(), b = await box(page).boundingBox(); return {s, b}; };
const sizeText = page => modal(page).locator('[data-ncrop-size]').innerText();
const apply = page => modal(page).locator('[data-sfm-ok]').click();
// 마우스로 손잡이를 (fx, fy)(사진 칸 비율 위치)까지 끌기.
async function dragHandle(page, handle, fx, fy) {
  const s = (await rect(page)).s, h = await modal(page).locator(`[data-ncrop-h="${handle}"]`).boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  await page.mouse.move(s.x + s.width * fx, s.y + s.height * fy, {steps: 6}); await page.mouse.up();
}

test('화면 갈무리를 자르면 새 파일 이름도 갈무리로 알아본다(요청 4844번)', async ({page}) => {
  const errors = await open(page, {width:1280, name:'Screenshot_20261205_090000.png'});
  await openCrop(page); await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
  await expect(modal(page)).toHaveCount(0);
  expect((await page.evaluate(() => window.cropAdds[0])).name).toMatch(/^화면 캡처 자름 \d{8}-\d{6}\.jpg$/);
  expect(errors).toEqual([]);
});
for (const width of [1280, 884, 412]) {
  test(`[자르기]: 블록 메뉴 → 틀 끌기 → [적용] → 본문 사진이 잘린 새 파일로 (${width})`, async ({page}) => {
    const errors = await open(page, {width});
    await openCrop(page);
    // 손잡이 여덟 개·비율 다섯 개, 창이 화면 안
    await expect(modal(page).locator('[data-ncrop-h]')).toHaveCount(8);
    await expect(modal(page).locator('[data-ncrop-ratio]')).toHaveText(['자유', '1:1', '4:3', '16:9', '원본 비율']);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    if (width <= 760) { const m = await modal(page).locator('.sfm-card').boundingBox(); expect(m.width).toBeGreaterThanOrEqual(width - 1); } // 폰은 전체 화면
    await expect(modal(page).locator('[data-ncrop-size]')).toHaveText('640 × 480');
    // 오른쪽 아래 손잡이를 사진 가운데로 → 왼쪽 위 칸(빨강)만
    await dragHandle(page, 'se', 0.5, 0.5);
    const t = await sizeText(page);
    expect(Math.abs(Number(t.split('×')[0]) - 320)).toBeLessThan(12);
    await apply(page);
    await expect(modal(page)).toHaveCount(0);
    expect(await page.evaluate(() => window.cropAdds.length)).toBe(1);
    const add = await page.evaluate(() => window.cropAdds[0]);
    expect(add).toMatchObject({type: 'image/jpeg', jpeg: true, exif: false});
    expect(add.name).toMatch(/^사진 자름 \d{8}-\d{6}\.jpg$/);
    expect(Math.abs(add.w - 320)).toBeLessThan(12); expect(Math.abs(add.h - 240)).toBeLessThan(10);
    for (const px of add.px) expect(rgbNear(px, RED)).toBe(true);
    // 본문 마디: src만 새 파일, 크기·정렬·설명은 그대로
    expect(await images(page)).toEqual([{src: 'drive:crop1', alt: '설명', width: 320, align: 'center'}]);
    // 같은 모습으로 읽는 곳: 읽기 그리기는 같은 src 길(새 파일 id)
    expect(await page.evaluate(() => window.renderOut())).toContain('data-ed-drive="crop1"');
    await expect(page.locator('.ed-input .ed-photo-img').first()).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('틀: 비율 고르기·원본 비율·안쪽 끌기·방향키 (1280)', async ({page}) => {
  await open(page);
  await openCrop(page);
  await modal(page).locator('[data-ncrop-ratio="1:1"]').click();
  await expect(modal(page).locator('[data-ncrop-ratio="1:1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(modal(page).locator('[data-ncrop-size]')).toHaveText('480 × 480');
  await modal(page).locator('[data-ncrop-ratio="16:9"]').click();
  const [w, h] = (await sizeText(page)).split('×').map(Number);
  expect(Math.abs(w / h - 16 / 9)).toBeLessThan(0.03);
  await modal(page).locator('[data-ncrop-ratio="orig"]').click();
  expect(Math.abs((await sizeText(page).then(x => x.split('×').map(Number))).reduce((a, b) => a / b) - 4 / 3)).toBeLessThan(0.03);
  // 비율을 지키며 손잡이 끌기
  await modal(page).locator('[data-ncrop-ratio="1:1"]').click();
  await dragHandle(page, 'se', 0.6, 0.6);
  const [sw, sh] = (await sizeText(page)).split('×').map(Number);
  expect(Math.abs(sw - sh)).toBeLessThanOrEqual(1);
  expect(sw).toBeLessThan(480);
  // 안쪽 끌기: 위치만 바뀌고 크기는 그대로
  const before = await rect(page);
  await page.mouse.move(before.b.x + before.b.width / 2, before.b.y + before.b.height / 2); await page.mouse.down();
  await page.mouse.move(before.b.x + before.b.width / 2 + 30, before.b.y + before.b.height / 2 + 5, {steps: 4}); await page.mouse.up();
  const after = await rect(page);
  expect(after.b.x).toBeGreaterThan(before.b.x + 10); expect(Math.abs(after.b.width - before.b.width)).toBeLessThan(2);
  // 방향키: 틀에 초점 → 옮기기, 손잡이에 초점 → 크기
  await box(page).focus(); const k0 = (await rect(page)).b.x;
  await page.keyboard.press('ArrowRight'); expect((await rect(page)).b.x).toBeGreaterThan(k0);
  await modal(page).locator('[data-ncrop-h="se"]').focus(); const w0 = (await rect(page)).b.width;
  await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowLeft'); expect((await rect(page)).b.width).toBeLessThan(w0);
});

test('손가락 끌기로 자르기 + 폰 블록 메뉴 (412)', async ({page}) => {
  await open(page, {width: 412, touch: true});
  await openCrop(page, {phone: true});
  const cdp = await page.context().newCDPSession(page);
  const s = (await rect(page)).s, h = await modal(page).locator('[data-ncrop-h="nw"]').boundingBox();
  const from = {x: h.x + h.width / 2, y: h.y + h.height / 2}, to = {x: s.x + s.width * 0.5, y: s.y + s.height * 0.5};
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchStart', touchPoints: [{...from, id: 1}]});
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', {type: 'touchMove', touchPoints: [{x: from.x + (to.x - from.x) * i / 6, y: from.y + (to.y - from.y) * i / 6, id: 1}]});
  await cdp.send('Input.dispatchTouchEvent', {type: 'touchEnd', touchPoints: []});
  const [w] = (await sizeText(page)).split('×').map(Number);
  expect(w).toBeLessThan(400);
  await apply(page);
  await expect(modal(page)).toHaveCount(0);
  const add = await page.evaluate(() => window.cropAdds[0]);
  for (const px of [add.px[3]]) expect(rgbNear(px, YELLOW)).toBe(true); // 오른쪽 아래 칸만 남음
});

test('[취소]·✕·Esc·뒤로가기·변경 없음 [적용]: 아무것도 올리지 않고 본문 그대로 (412)', async ({page}) => {
  await open(page, {width: 412});
  for (const how of ['cancel', 'x', 'esc', 'back', 'full']) {
    await openCrop(page);
    if (how !== 'full') await dragHandle(page, 'se', 0.5, 0.5);
    if (how === 'cancel') await modal(page).locator('[data-sfm-cancel]').click();
    if (how === 'x') await modal(page).locator('[data-sfm-close]').click();
    if (how === 'esc') await page.keyboard.press('Escape');
    if (how === 'back') await page.goBack();
    if (how === 'full') await apply(page);
    await expect(modal(page), how).toHaveCount(0);
  }
  expect(await page.evaluate(() => window.cropAdds.length)).toBe(0);
  expect(await images(page)).toEqual([{src: 'drive:orig', alt: '설명', width: 320, align: 'center'}]);
});

test('끌던 중 Esc는 그 끌기만 취소 (창은 열린 채)', async ({page}) => {
  await open(page);
  await openCrop(page);
  const s = (await rect(page)).s, h = await modal(page).locator('[data-ncrop-h="se"]').boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await page.mouse.down();
  await page.mouse.move(s.x + s.width * 0.4, s.y + s.height * 0.4, {steps: 4});
  await expect(modal(page).locator('[data-ncrop-size]')).not.toHaveText('640 × 480');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(modal(page)).toBeVisible();
  await expect(modal(page).locator('[data-ncrop-size]')).toHaveText('640 × 480');
});

test('↶ 한 번에 이전 모습 · 자른 사진을 다시 자를 수 있다 (1280)', async ({page}) => {
  await open(page);
  await openCrop(page);
  await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
  await expect(modal(page)).toHaveCount(0);
  expect((await images(page))[0].src).toBe('drive:crop1');
  await page.locator('.ed-input').click({position: {x: 5, y: 5}}); // 글 쪽에 초점
  await page.keyboard.press('Control+z');
  await expect.poll(async () => (await images(page))[0].src).toBe('drive:orig');
  await page.keyboard.press('Control+Shift+z');
  await expect.poll(async () => (await images(page))[0].src).toBe('drive:crop1');
  // 자른 사진을 다시 자르기(두 번째 파일)
  await openCrop(page);
  await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
  await expect.poll(async () => (await images(page))[0].src).toBe('drive:crop2');
  expect(await page.evaluate(() => window.cropAdds.length)).toBe(2);
});

test('EXIF 회전은 그림에 반영하고 위치 표식은 옮기지 않는다 (큰 가로 사진 → 세로로 보임)', async ({page}) => {
  await open(page, {exif: '6'});
  await openCrop(page);
  await expect(modal(page).locator('[data-ncrop-size]')).toHaveText('480 × 640'); // 회전 반영
  await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
  await expect(modal(page)).toHaveCount(0);
  const add = await page.evaluate(() => window.cropAdds[0]);
  expect(add).toMatchObject({exif: false, jpeg: true}); expect(add.h).toBeGreaterThan(add.w);
});

test('실패 안내: 올리기 실패는 창이 열린 채 안내 · 불러오기 실패·멈춤은 시간 안에 안내 (1280)', async ({page}) => {
  await page.clock.install();
  await open(page);
  // 올리기 실패
  await page.evaluate(() => { window.cropMode = 'fail'; });
  await openCrop(page);
  await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
  await expect(modal(page).locator('[data-sfm-status]')).toContainText('올리지 못했어요');
  await expect(modal(page)).toBeVisible();
  expect((await images(page))[0].src).toBe('drive:orig');
  // 올리기 멈춤: 60초 안에 실패 안내(무한 처리 중 아님)
  await page.evaluate(() => { window.cropMode = 'hang'; });
  await apply(page);
  await page.waitForFunction(() => window.cropHanging === true); // 올리기가 시작된 뒤에 시계를 감는다
  await page.clock.runFor(61000);
  await expect(modal(page).locator('[data-sfm-status]')).toContainText('너무 오래');
  await modal(page).locator('[data-sfm-cancel]').click();
  // 불러오기 실패
  await page.evaluate(() => { window.cropLoad = 'fail'; });
  await page.locator('.ed-input .ed-photo').first().click();
  await page.locator('.ed-grip').click(); await page.locator('.ed-block-menu [data-ed-block-cmd="x:crop"]').click();
  await expect(modal(page).locator('[data-ncrop-wait] [data-wait-fail]')).toContainText('읽지 못했어요');
  await expect(modal(page).locator('[data-sfm-ok]')).toBeDisabled();
  await modal(page).locator('[data-sfm-cancel]').click();
  // 불러오기 멈춤
  await page.evaluate(() => { window.cropLoad = 'hang'; });
  await page.locator('.ed-input .ed-photo').first().click();
  await page.locator('.ed-grip').click(); await page.locator('.ed-block-menu [data-ed-block-cmd="x:crop"]').click();
  await expect(modal(page).locator('[data-ncrop-wait] [data-wait]')).toHaveAttribute('aria-label', '불러오는 중');
  await page.clock.runFor(26000);
  await expect(modal(page).locator('[data-ncrop-wait] [data-wait-fail]')).toContainText('읽지 못했어요');
  expect((await images(page))[0].src).toBe('drive:orig');
});

test('[자르기]는 사진을 올릴 수 있는 노트 편집기에만 (crop 표시가 없으면 메뉴에 없음)', async ({page}) => {
  await page.setViewportSize({width: 1280, height: 900});
  await page.goto(`${fixture}?nocrop=1&doc=${encodeURIComponent(JSON.stringify(DOC))}`);
  await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
  await expect(page.locator('.ed-input .ed-photo-img').first()).toBeVisible();
  await page.locator('.ed-input .ed-photo').first().click();
  await page.locator('.ed-grip').click();
  await expect(page.locator('.ed-block-menu')).toBeVisible();
  await expect(page.locator('.ed-block-menu [data-ed-block-cmd="x:crop"]')).toHaveCount(0);
  const {readFileSync} = await import('node:fs');
  const body = readFileSync(new URL('../../app/note-body.js', import.meta.url), 'utf8');
  expect(body).toMatch(/crop: true/);
  for (const f of ['share-photos.js', 'diary.js']) { try { expect(readFileSync(new URL(`../../app/${f}`, import.meta.url), 'utf8')).not.toMatch(/\bcrop: true/); } catch (e) { if (e.code !== 'ENOENT') throw e; } }
});

// 편집 화면 반영(CROPFIX, 명진 "자르기 적용했는데 편집화면에서 반영 안 됨, 저장하니 반영"): 이번 편집에서 넣은 사진(하루 기록·노트의 즉시 넣기 = 기기 사본 → 올라가면 서버 주소)도
// [적용] 즉시 편집 화면 그림이 잘린 모양이어야 한다(저장·다시 열기 없이). ↶·[취소]는 위 시험들이 지킨다(즉시 넣은 사진의 ↶는 PR 본문 범위 밖 발견사항).
const shownSize = page => page.evaluate(() => { const i = document.querySelector('.ed-input .ed-photo-img'); return i ? {w: i.naturalWidth, h: i.naturalHeight, src: i.currentSrc.slice(0, 5)} : null; });
async function pastePhoto(page) {
  await page.locator('.ed-input').click();
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#e22'; g.fillRect(0, 0, 640, 480);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'p.png', {type: 'image/png'}));
    document.querySelector('.ed-input').dispatchEvent(new ClipboardEvent('paste', {clipboardData: dt, bubbles: true, cancelable: true}));
  });
  await expect.poll(async () => (await images(page))[0]?.src).toBe('drive:crop1'); // 올라가 서버 주소가 됨(그림 칸은 기기 사본 그대로)
  await expect.poll(async () => (await shownSize(page))?.w).toBe(640);
}
for (const width of [1280, 412]) {
  test(`즉시 넣은 사진도 [적용] 즉시 편집 화면이 잘린 모양 (${width})`, async ({page}) => {
    await page.setViewportSize({width, height: 900});
    if (width <= 760) await finger(page); // 폰 블록 메뉴는 손가락 환경에서만 나온다
    await page.goto(`${fixture}?instant=1`);
    await expect(page.locator('body')).toHaveAttribute('data-ready', '1');
    await pastePhoto(page);
    await openCrop(page, {phone: width <= 760});
    await dragHandle(page, 'se', 0.5, 0.5); await apply(page);
    await expect(modal(page)).toHaveCount(0);
    await expect.poll(async () => (await images(page))[0]?.src).toBe('drive:crop2');
    await expect.poll(async () => (await shownSize(page))?.w).toBeLessThan(400);
    expect((await shownSize(page)).w / (await shownSize(page)).h).toBeCloseTo(4 / 3, 1);
  });
}
