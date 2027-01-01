import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { openReadPlace } from './helpers/shell-navigation.mjs';
import { NOTE_CELLS } from './helpers/note-view.mjs';

// V89-SW1 P1(결정 장부)로 붙였던 폰 하위 탭 줄 좌우 밀기는 이제 어느 메뉴에도 없다. 손짓은 실제 터치(CDP Input.dispatchTouchEvent)로 넣는다. 가짜 서버·합성 자료만 쓴다.
// RSW1(2026-12-10 사용자 결정, 요청 3976번 "읽기에서 좌우 스와이프로 탭 이동 아예 빼자"): [읽기](읽을 거리·추천·저장한 글·아스날)는 하위 탭·[글|밑줄|메모]·
// [저장한 글] 칩 모두 밀어도 그대로(눌러서만 옮김). 2027-01-01 사용자 결정: [파일] 하위 탭도 눌러서만 옮긴다. 밀기 연결이 코드에 없다(side-swipe-model.test.mjs).
// 공용 밀기 부품(side-swipe.js)의 받지 않는 자리는 밀기가 남은 노트 보기(폴더·목록·태그)에서 지킨다.
test.use({ hasTouch: true });

const PANEL = { photos: '#photosView', files: '#filesView', library: '#libraryView', outside: '#outsideView', recs: '#recsView', reading: '#readingView', arsenal: '#arsenalView' };
const view = page => page.evaluate(() => window.KPTURouter?.current);

async function swipe(page, view, dx, { at = null } = {}) {
  const cdp = await page.context().newCDPSession(page);
  const p = at || await page.evaluate(sel => {
    // V93-FT1: 하단바 위 탭 줄([파일])이면 화면 가운데 높이에서 민다(줄 아래 200px은 화면 밖). RTB2: [읽기] 칸은 하위 탭 줄이 없다 — 앱 머리 줄 아래에서 민다.
    const el = document.querySelector(`${sel} [data-menu-sub-tabs]`), r = (el || document.querySelector('#appView > .mobile-shell-header')).getBoundingClientRect();
    return { x: Math.round(innerWidth / 2), y: el && getComputedStyle(el).position === 'fixed' ? Math.round(innerHeight / 2) : Math.round(r.bottom + 200) };
  }, PANEL[view]);
  const x0 = p.x - Math.sign(dx) * Math.abs(dx) / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y: p.y }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 6, y: p.y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}
const frames = page => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
async function open(page, query) {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query });
  await expect.poll(() => view(page)).toBe(query.replace('?view=', ''));
}
async function expectStays(page, v) { await page.waitForTimeout(400); expect(await view(page)).toBe(v); }

const url = page => page.evaluate(() => location.pathname + location.search + location.hash);
const barNow = page => page.locator('[data-read-bar]:visible [aria-pressed="true"]').getAttribute('data-read-bar-item');
const rdChip = page => page.evaluate(() => document.querySelector('#readingView [data-filter-value][aria-checked="true"]')?.dataset.filterValue || '');

test('P1 [읽기] 폰 412(RSW1·RTB2): 추천·저장한 글·아스날 어디서 좌우로 밀어도 화면·주소 그대로, 누르면 옮김(아래 막대·제목 고르기), 뒤로가기 = 이전 화면', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page, '?view=recs');
  await expect(page.locator('[data-menu-sub-tabs]')).toHaveCount(0);
  await expect(page.locator('[data-read-bar]:visible button')).toHaveCount(NOTE_CELLS.length);
  for (const v of ['recs', 'reading', 'arsenal']) {
    if (v !== 'recs') { await openReadPlace(page, v); await expect.poll(() => view(page)).toBe(v); }
    const before = await url(page);
    for (const dx of [-140, 140]) { await swipe(page, v, dx); await expectStays(page, v); }
    expect(await url(page)).toBe(before);
  }
  // 뒤로가기 = 이전 화면. RTB2: 저장한 글 → 아래 막대 [읽을 거리](마지막으로 본 추천) → 제목 고르기 [아스날] — 앞 화면은 추천.
  await page.goBack();
  await expect.poll(() => view(page)).toBe('recs');
  await page.goBack();
  await expect.poll(() => view(page)).toBe('reading');
  await page.goForward();
  await page.goForward();
  await expect.poll(() => view(page)).toBe('arsenal');
  expect(errors).toEqual([]);
});

test('P1 [읽기] 읽을 거리·저장한 글 폰 412(RSW1·RTB2): 아래 막대 칸과 [저장한 글] 칩도 좌우로 밀어도 그대로', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page, '?view=outside');
  await expect(page.locator('#outsideView [data-os-tab]')).toHaveCount(0);
  const before = await url(page);
  for (const dx of [-140, -140, 140]) { await swipe(page, 'outside', dx); await expectStays(page, 'outside'); expect(await barNow(page)).toBe('feed'); }
  expect(await url(page)).toBe(before);
  // 누르면 옮긴다(대조).
  await page.locator('[data-read-bar-item="marks"]:visible').click();
  await expect.poll(() => barNow(page)).toBe('marks');
  await page.locator('[data-read-bar-item="saved"]:visible').click();
  await expect.poll(() => barNow(page)).toBe('saved');
  await expect.poll(() => view(page)).toBe('reading');
  await expect.poll(() => rdChip(page)).not.toBe('');
  const chip = await rdChip(page), at = await url(page);
  for (const dx of [-140, -140, 140]) { await swipe(page, 'reading', dx); await expectStays(page, 'reading'); expect(await rdChip(page)).toBe(chip); }
  expect(await url(page)).toBe(at);
  expect(errors).toEqual([]);
});

test('P1 좌우 밀기(노트 보기): 가로 스크롤 칸·입력 칸·글 쓰는 칸·끈 칸 안에서 시작한 밀기는 넘기지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=basket' }); // 노트 화면 모듈을 첫 화면에서 받아 두고
  await chooseBasketKind(page, 'note'); // [노트] 칸으로
  const shown = () => page.locator('[data-note-list]').getAttribute('data-notes-view');
  await expect.poll(shown).toBe('folder');
  await page.evaluate(() => {
    const host = document.querySelector('[data-note-list]');
    const box = (id, html, style = '') => { const d = document.createElement('div'); d.id = id; d.style.cssText = `position:fixed;left:0;width:412px;height:40px;z-index:99999;background:#eee;${style}`; d.innerHTML = html; host.appendChild(d); return d; };
    box('swScroll', '<div style="width:1200px;height:40px">가로로 긴 표</div>', 'top:440px;overflow-x:auto');
    box('swInput', '<textarea style="width:100%;height:36px"></textarea>', 'top:500px');
    box('swEdit', '<div contenteditable="true" style="height:36px">편집기</div>', 'top:560px');
    box('swOff', '<div style="height:36px">끈 칸</div>', 'top:620px').setAttribute('data-no-tab-swipe', '');
    box('swPlain', '<div style="height:36px">받는 칸</div>', 'top:680px');
  });
  for (const y of [460, 520, 580, 640]) { await swipe(page, 'basket', -140, { at: { x: 206, y } }); await frames(page); expect(await shown()).toBe('folder'); }
  await swipe(page, 'basket', -140, { at: { x: 206, y: 700 } }); // 그 밖에서는 넘어간다(대조)
  await expect.poll(shown).toBe('list');
});

test('P1 [파일] 하위 탭 폰 412(2027-01-01 사용자 결정): 업무 자료·드라이브·사진 어디서 좌우로 밀어도 화면·주소 그대로, 누르면 옮김, 뒤로가기 = 이전 탭', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await open(page, '?view=library');
  const press = async (from, to) => { await page.locator(`${PANEL[from]} [data-menu-sub-tabs] [data-view="${to}"]`).tap(); await expect.poll(() => view(page)).toBe(to); await expect(page.locator(PANEL[to])).toBeVisible(); };
  const stays = async v => {
    await expect(page.locator(PANEL[v])).toBeVisible();
    const before = await url(page);
    for (const dx of [-140, 140]) { await swipe(page, v, dx); await expectStays(page, v); }
    expect(await url(page)).toBe(before);
  };
  await stays('library');
  await press('library', 'files'); await stays('files');
  await press('files', 'photos'); await stays('photos');
  await page.goBack();
  await expect.poll(() => view(page)).toBe('files');
  await page.goBack();
  await expect.poll(() => view(page)).toBe('library');
  expect(errors).toEqual([]);
});
