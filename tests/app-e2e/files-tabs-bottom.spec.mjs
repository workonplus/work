import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { start, openFiles, filesViewButton } from './helpers/files-server.mjs';
import { bootLibrary } from './helpers/library-folder-server.mjs';

// V93-FT1 (요청 3879, 2026-12-09 사용자 요청 — 폰 앱 [파일] 화면 사진과 함께):
//  "파일 업무자료 자료요약 탭 위치를 하단바 위 중앙으로" / "자료요약 탭은 파일 메뉴 안에서 삭제" / "파일이랑 업무자료 상단 버튼 메뉴 남은 건 그 윗줄 제목줄로 합쳐"
// 폰·폴드(~760px) [파일] 칸:
//  MENU125(2026-12-17 사용자 결정 "사진은 파일 안으로"): 하위 탭은 [업무 자료|드라이브|사진] 셋.
//  ① 하위 탭은 [드라이브|업무 자료] 둘(보강 2026-12-09: 하위 이름 '파일' → '드라이브')(자료 요약 없음), 하단바 바로 위 가운데 전환 줄([조직·사업] 큰 탭 V90-TB1과 같은 자리·같은 부품). 칸 맨 위 탭 줄은 없다.
//  ② 탭이 빠진 화면 머리 줄의 단추는 앱 머리 줄 제목 오른쪽·찾기 앞으로 — [파일] 출처 그림·보기 단추, [업무 자료] [폴더 ▾][분류 ▾]. 탭을 바꾸면 그 탭 것으로.
//     단추가 빠져 빈 화면 머리 줄은 없다. 앱 머리 줄에 들어가지 않는 좁은 폭에서는 글자를 자르지 않고 화면 첫 줄에 남는다.
//  ③ 누르기로 탭 전환(좌우 밀기로는 옮기지 않음 — 2027-01-01 사용자 결정), 뒤로가기 = 이전 탭. 목록 마지막 줄은 탭에 가리지 않는다. 열 때·탭 바꿀 때 자리가 흔들리지 않는다.
// PC 틀(761px~): 왼쪽 메뉴 하위 줄에 [업무 자료]만(자료 요약 없음), 머리 줄 단추 자리는 그대로(화면 안 첫 줄).
// 가짜 서버·합성 자료만 쓴다.

const PANEL = { photos: '#photosView', files: '#filesView', library: '#libraryView' };
const HEAD = '#appView > .mobile-shell-header';
const view = page => page.evaluate(() => window.KPTURouter?.current);
const strip = (page, v) => page.locator(`${PANEL[v]} > [data-menu-sub-tabs]`);
const tabNames = loc => loc.locator('button').evaluateAll(xs => xs.map(x => x.getAttribute('aria-label') || x.textContent.trim()));

// 한 번에 재기: 아래 탭 줄 자리·앱 머리 줄 단추·화면 머리 줄(빈 줄 없음).
const geo = (page, v) => page.evaluate(({ sel, head }) => {
  const r = el => el.getBoundingClientRect();
  const panel = document.querySelector(sel), s = panel.querySelector(':scope > [data-menu-sub-tabs]');
  const bar = document.querySelector('#appView .mobile-tabs'), h = document.querySelector(head);
  const name = h.querySelector(':scope > [data-mobile-view-name]'), seg = h.querySelector('[data-screen-seg="head"]');
  const shown = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const parts = [...seg.children].filter(shown);
  const slot = panel.querySelector('[data-sub-tabs-slot]');
  const nc = r(name).top + r(name).height / 2;
  return {
    pos: s && getComputedStyle(s).position, strip: s && { x: r(s).x, w: r(s).width, top: r(s).top, bottom: r(s).bottom },
    barTop: r(bar).top, width: innerWidth,
    parts: parts.map(el => el.id || el.dataset.fxSrcs !== undefined && 'srcs' || el.dataset.fxView !== undefined && 'view' || el.className),
    partsCentered: parts.every(el => Math.abs(r(el).top + r(el).height / 2 - nc) <= 2),
    beforeFind: parts.every(el => r(el).right <= r(h.querySelector('.mobile-shell-find')).left + 0.5),
    afterName: parts.every(el => r(el).left >= r(name).right - 0.5),
    nameClipped: name.scrollWidth > name.clientWidth,
    slotShown: shown(slot) && r(slot).height > 0, slotTabs: slot ? slot.querySelectorAll('[data-menu-sub-tabs]').length : 0,
    overflow: document.documentElement.scrollWidth - innerWidth,
  };
}, { sel: PANEL[v], head: HEAD });

// 화면이 보이는 첫 그림부터 매 그림 모양(아래 탭 자리·앱 머리 줄 단추 차례·자리)을 적는다 — 처음 보이는 그림 = 최종 그림.
async function recordFrames(page, v) {
  await page.evaluate(({ sel, head }) => {
    window.__ftFrames = [];
    const ch = new MessageChannel(), tick = () => ch.port2.postMessage(0);
    ch.port1.onmessage = () => {
      const p = document.querySelector(sel);
      // 업무 자료의 [+]·⋯는 화면 모듈이 처음 열 때 앱 머리 줄에 붙인다(이 작업 전부터 — 늦게 붙는 그림은 범위 밖 발견사항). 붙은 뒤부터 잰다.
      const ready = sel !== '#libraryView' || !!document.querySelector(`${head} #libraryTopMenuBtn`);
      if (ready && p && !p.classList.contains('hidden') && p.getClientRects().length) {
        const s = p.querySelector(':scope > [data-menu-sub-tabs]'), seg = document.querySelector(`${head} [data-screen-seg="head"]`);
        const rr = el => el ? [el.getBoundingClientRect().x, el.getBoundingClientRect().y, el.getBoundingClientRect().width].map(Math.round).join(',') : '-';
        const kids = [...seg.children].filter(el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden').map(el => `${el.id || el.className.split(' ')[0]}@${rr(el)}`);
        window.__ftFrames.push(JSON.stringify({ s: rr(s), t: s ? s.textContent : '', kids, top: rr(p.querySelector('[data-sub-tabs-slot]')) }));
      }
      if (window.__ftFrames.length < 30) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { sel: PANEL[v], head: HEAD });
}
const frames = page => page.evaluate(() => [...new Set(window.__ftFrames)]);

async function expectDock(page, v, width) {
  const g = await geo(page, v);
  expect(g.pos, `${v} 아래 고정 줄`).toBe('fixed');
  expect(Math.abs(g.strip.x + g.strip.w / 2 - width / 2), `${v} 가운데`).toBeLessThanOrEqual(1);
  expect(g.strip.bottom, `${v} 하단바와 겹치지 않음`).toBeLessThanOrEqual(g.barTop + 1);
  expect(g.barTop - g.strip.bottom, `${v} 하단바 바로 위`).toBeLessThanOrEqual(8);
  expect(g.slotTabs, `${v} 화면 머리 줄에 탭 없음`).toBe(0);
  expect(g.overflow, `${v} 가로 넘침 없음`).toBeLessThanOrEqual(0);
  await expect.poll(() => tabNames(strip(page, v))).toEqual(['업무 자료', '드라이브', '사진']); // FILETAB(요청) 순서 + MENU125 [사진]
  await expect(strip(page, v)).toHaveClass(/ds-seg/);
  await expect(strip(page, v).locator(`[data-view="${v}"]`)).toHaveAttribute('aria-pressed', 'true');
  return g;
}

// 밀기는 칸 안 끝 여백(목록 끝 빈 곳 — 줄 밀기·가로 스크롤 칸이 없는 곳, 탭 줄 위)에서 시작한다. 칸 밖(내용이 짧을 때 그 아래)에서 시작하면 칸의 밀기가 받지 않는다.
async function swipe(page, dx) {
  const y = await page.evaluate(() => {
    const panel = document.querySelector(`#${window.KPTURouter.current}View`), strip = panel.querySelector(':scope > [data-menu-sub-tabs]');
    return Math.round(Math.min(panel.getBoundingClientRect().bottom - 8, strip.getBoundingClientRect().top - 12)); // 칸 안(끝 여백)
  });
  const cdp = await page.context().newCDPSession(page);
  const x0 = 206 - dx / 2;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: x0, y }] });
  for (let i = 1; i <= 6; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x0 + dx * i / 6, y }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await cdp.detach();
}

test.describe('폰 412', () => {
  test.use({ viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });

  test('[파일]: 탭 [업무 자료|드라이브|사진]은 하단바 바로 위 가운데, 출처 그림·보기 단추는 앱 머리 줄 제목 오른쪽, 화면 머리 줄 없음, 열 때 한 번에 최종 모양', async ({ page }) => {
    const { errors } = await start(page, 412);
    await recordFrames(page, 'files');
    await openFiles(page, 412);
    const g = await expectDock(page, 'files', 412);
    expect(g.parts, '앱 머리 줄 = 출처 그림 · 보기 단추').toEqual(['srcs', 'view']);
    expect(g.partsCentered && g.afterName && g.beforeFind, '제목 오른쪽·찾기 앞 같은 줄').toBe(true);
    expect(g.nameClipped).toBe(false);
    expect(g.slotShown, '맨 위 화면 머리 줄(빈 줄) 없음').toBe(false);
    expect(await frames(page), '열 때 자리·단추가 바뀌지 않음').toHaveLength(1);
    // 머리 줄로 옮긴 단추도 그대로 동작: 보기 단추 = 한 칸 ↔ 두 칸, 출처 그림 = 켜기·끄기.
    const btn = filesViewButton(page);
    await expect(page.locator(`${HEAD} [data-fx-view]`)).toHaveCount(1);
    const before = await btn.getAttribute('data-fx-view');
    await btn.tap();
    await expect(btn).not.toHaveAttribute('data-fx-view', before);
    await expect(page.locator('#filesRoot')).toHaveAttribute('data-fx-two', /.+/);
    await btn.tap();
    await expect(btn).toHaveAttribute('data-fx-view', before);
    const gd = page.locator(`${HEAD} [data-fx-src="gd"]`);
    await expect(gd).toHaveAttribute('aria-pressed', 'true');
    await gd.tap();
    await expect(gd).toHaveAttribute('aria-pressed', 'false');
    expect(errors).toEqual([]);
  });

  test('[파일] 폴더 안: 위치 길·정렬 줄은 남고 탭·출처·보기 단추는 그 줄에 없다 · 목록 마지막 줄이 탭에 가리지 않는다', async ({ page }) => {
    const { errors } = await start(page, 412);
    await openFiles(page, 412);
    await page.locator('#filesRoot [data-fx-tree] [data-fx-box="od"] [data-fx-boxmenu]').tap();
    await page.locator('#rowMenu').getByRole('button', { name: '이 폴더로 들어가기' }).tap();
    await expect(page.locator('#filesRoot [data-fx-tree]')).toBeHidden();
    const top = page.locator('#filesRoot .fx-top');
    await expect(top).toBeVisible();
    await expect(top.locator('[data-fx-srcs], [data-fx-view], [data-menu-sub-tabs]')).toHaveCount(0);
    await expectDock(page, 'files', 412);
    // 끝까지 내려도 마지막 줄은 탭 줄 위(목록 끝 여백 = 전환 줄 몫).
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = page.locator('#filesRoot [data-fx-list] [data-fx-row]').last();
    await expect(last).toBeVisible();
    const lb = await last.evaluate(el => el.getBoundingClientRect().bottom);
    const st = (await geo(page, 'files')).strip.top;
    expect(lb, '마지막 줄이 탭에 가리지 않음').toBeLessThanOrEqual(st + 0.5);
    expect(errors).toEqual([]);
  });

  // [폴더 ▾][분류 ▾]가 앱 머리 줄에 들어가는지는 글꼴 폭에 달렸다(들어가지 않으면 화면 첫 줄 — 아래 360 시험). 글꼴이 넓은 CI에서도 들어가는 폭(폰 틀 460)으로
  // '올라간 경우'의 자리·동작·흔들림을 본다. 412에서 어느 쪽이든 규칙대로인지는 files-head-one-line.spec.mjs가 본다.
  test('[업무 자료] 폰 460: 탭은 하단바 위, [폴더 ▾][분류 ▾]는 앱 머리 줄 제목 오른쪽(찾기·＋·⋯ 앞), 탭 누르기·뒤로가기(좌우 밀기는 그대로), 바꿀 때 자리 흔들림 없음', async ({ page }) => {
    await page.setViewportSize({ width: 460, height: 860 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openHome(page, { menuLayout: null, query: '?view=files' });
    await expect.poll(() => view(page)).toBe('files');
    await expectDock(page, 'files', 460);
    // 탭 누르기 → 업무 자료. 처음 보이는 그림부터 최종 모양.
    await recordFrames(page, 'library');
    await strip(page, 'files').locator('[data-view="library"]').tap();
    await expect.poll(() => view(page)).toBe('library');
    await expect(page.locator('#libraryView')).toBeVisible();
    const g = await expectDock(page, 'library', 460);
    expect(g.parts, '앱 머리 줄 = [폴더 ▾][분류 ▾]').toEqual(['libraryGroupBy', 'libraryCategoryPick']);
    expect(g.partsCentered && g.afterName && g.beforeFind, '제목 오른쪽·찾기 앞 같은 줄').toBe(true);
    expect(g.nameClipped, '제목 글자 그대로').toBe(false);
    expect(g.slotShown, '[폴더 ▾][분류 ▾] 줄(빈 줄) 없음').toBe(false);
    await expect(page.locator(`${HEAD} [data-fx-srcs]`), '[파일] 단추는 머리 줄에 없음').toHaveCount(0);
    expect(await frames(page), '탭을 바꿀 때 자리·단추가 바뀌지 않음').toHaveLength(1);
    // 앱 머리 줄로 옮긴 [분류 ▾]도 그대로 고르기 창을 연다.
    await page.locator(`${HEAD} #libraryCategoryPick`).tap();
    await expect(page.locator('#libraryCategoryPick')).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    // 뒤로가기 = 이전 탭, 머리 줄 단추도 그 탭 것.
    await page.goBack();
    await expect.poll(() => view(page)).toBe('files');
    expect((await geo(page, 'files')).parts).toEqual(['srcs', 'view']);
    // 좌우 밀기로는 옮기지 않는다(2027-01-01 사용자 결정). 탭 순서 [업무 자료 | 드라이브 | 사진]은 눌러서만 옮긴다.
    const stays = async v => { for (const dx of [-140, 140]) { await swipe(page, dx); await page.waitForTimeout(400); expect(await view(page), `${v} ${dx}`).toBe(v); } };
    await stays('files');
    await strip(page, 'files').locator('[data-view="photos"]').tap();
    await expect.poll(() => view(page)).toBe('photos');
    await expect(page.locator('#photosView')).toBeVisible();
    const s = await page.evaluate(() => { const r = q => document.querySelector(q).getBoundingClientRect(); return { strip: r('#photosView > [data-menu-sub-tabs]').bottom, bar: r('#appView .mobile-tabs').top, dock: getComputedStyle(document.documentElement).getPropertyValue('--kptu-switch-dock').trim() }; });
    expect(Math.abs(s.bar - s.strip), '사진도 탭 줄은 하단바 바로 위').toBeLessThanOrEqual(8);
    expect(s.dock, '사진도 탭 줄 몫을 화면 아래에서 비움').toBe('44px');
    await expect.poll(() => tabNames(strip(page, 'photos'))).toEqual(['업무 자료', '드라이브', '사진']);
    await stays('photos');
    await strip(page, 'photos').locator('[data-view="library"]').tap();
    await expect.poll(() => view(page)).toBe('library');
    await expect(page.locator('#libraryView')).toBeVisible();
    await stays('library');
    await strip(page, 'library').locator('[data-view="files"]').tap();
    await expect.poll(() => view(page)).toBe('files');
    // 다른 메뉴로 가면 머리 줄 단추는 화면 안 원래 자리로 돌아가 숨는다.
    await page.locator('.mobile-tabs [data-view="home"]:visible').tap();
    await expect.poll(() => view(page)).toBe('home');
    await expect(page.locator(`${HEAD} [data-screen-seg="head"] > :is([data-fx-srcs],[data-fx-view],#libraryGroupBy,#libraryCategoryPick)`)).toHaveCount(0);
    await expect(page.locator('#filesRoot [data-fx-srcs]')).toHaveCount(1);
    await expect(page.locator('#libraryView .lu-pick-row #libraryCategoryPick')).toHaveCount(1);
    expect(errors).toEqual([]);
  });

  test('[업무 자료] 목록 마지막 줄이 탭에 가리지 않는다', async ({ page }) => {
    const { errors } = await bootLibrary(page, 412, {});
    await expectDock(page, 'library', 412);
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const last = page.locator('#documentList > :visible').last();
    const lb = await last.evaluate(el => el.getBoundingClientRect().bottom);
    expect(lb, '마지막 줄이 탭에 가리지 않음').toBeLessThanOrEqual((await geo(page, 'library')).strip.top + 0.5);
    expect(errors).toEqual([]);
  });
});

// 좁은 폭: [업무 자료] 머리 줄에 [폴더 ▾][분류 ▾]까지 다 들어가지 않으면 글자를 자르지 않고 화면 첫 줄에 남는다(탭은 그대로 아래). [파일] 단추는 들어간다.
test('폰 360: [파일]은 앱 머리 줄로, [업무 자료] [폴더 ▾][분류 ▾]는 안 들어가 화면 첫 줄에 남는다 — 제목·찾기·⋯ 그대로, 넘침 없음', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page, { menuLayout: null, query: '?view=files' });
  await expect.poll(() => view(page)).toBe('files');
  let g = await expectDock(page, 'files', 360);
  expect(g.parts).toEqual(['srcs', 'view']);
  expect(g.nameClipped).toBe(false);
  await strip(page, 'files').locator('[data-view="library"]').click();
  await expect.poll(() => view(page)).toBe('library');
  g = await expectDock(page, 'library', 360);
  expect(g.parts, '머리 줄에 안 올림').toEqual([]);
  expect(g.nameClipped, '제목 글자 그대로').toBe(false);
  expect(g.slotShown, '[폴더 ▾][분류 ▾]는 화면 첫 줄').toBe(true);
  await expect(page.locator('#libraryView .lu-pick-row > #libraryGroupBy')).toBeVisible();
  await expect(page.locator(`${HEAD} .mobile-shell-find .sf-open`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('폴드 펼침 700: 탭은 하단바 위 가운데, [파일] 단추는 앱 머리 줄', async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=files' });
  await expect.poll(() => view(page)).toBe('files');
  const g = await expectDock(page, 'files', 700);
  expect(g.parts).toEqual(['srcs', 'view']);
});

test('PC 1280: 왼쪽 메뉴 [파일] 아래 [업무 자료|드라이브|사진](자료 요약 없음), 화면 안 첫 줄 단추 그대로, 아래 탭 줄 없음', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { menuLayout: null, query: '?view=files' });
  await expect.poll(() => view(page)).toBe('files');
  await expect(page.locator('#appView > .app-nav [data-nav-sub="files"] .nav-sub-btn')).toHaveText(['업무 자료', '드라이브', '사진']);
  await expect(page.locator('#appView > .app-nav')).not.toContainText('자료 요약');
  await expect(page.locator('#appView [data-menu-sub-tabs]')).toHaveCount(0);
  await expect(page.locator('#filesRoot .fx-top [data-fx-srcs]')).toHaveCount(1);
  await expect(page.locator('#filesRoot .fx-top [data-fx-view]')).toBeVisible();
});
