import { test, expect } from '@playwright/test';
import { asUser } from './helpers/session-login.mjs'; // 시험 도구가 full_app(돌아보기 = 읽을 거리 고르기 넷째 칸, P11)을 더하지 않는 진짜 새 계정
import { openHome } from './helpers/home-entry.mjs';
import { clickView, openReadPlace } from './helpers/shell-navigation.mjs';
import { NOTE_CELLS, NOTE_CELLS_NO_FEED } from './helpers/note-view.mjs';

// NAV-파일·읽기합침(2026-11-28 19:54·19:55, 2026-11-29 07:21·07:22 사용자 결정):
// - 메뉴 [파일] 한 칸, 그 아래 하위 줄 [드라이브][업무 자료](옛 자료실 — V93-FT1 보강: 하위 이름 '파일' → '드라이브'). 메뉴 [읽기] 한 칸, 그 아래 [읽을 거리][추천][저장한 글][아스날].
// - MENU125(2026-12-17 사용자 결정, 요청 4688번 "읽기는 노트 안으로" · "목표는 7개 유지"): [읽기] 칸은 없어지고 그 줄들이 [노트] 칸 아래로, [사진] 칸은 [파일] 셋째 하위 줄로 들어갔다.
//   화면·주소는 그대로다. 칸 [노트]를 누르면 노트 화면이고, 읽기 화면에 있으면 [노트] 칸이 켜진다.
// - PC는 왼쪽 메뉴 칸 아래 하위 줄(일정 아래 달력·할 일·일기와 같은 부품), 폰은 그 화면 맨 위 하위 탭 줄(공용 보기 바꾸기).
// - 통화·텔레그램 소식은 메뉴 칸이 아니라 내 프로필 화면 안 줄(NAV-프로필안수집). 운영자 기능(읽을 거리·아스날·통화·텔레그램)은 서버 기능 목록에 있을 때만 줄이 있다.
// - 화면 내용·주소는 그대로이고 들어가는 길과 이름만 바뀌었다. 옛 주소·저장된 메뉴 구성(옛 칸)은 새 자리로 이어진다. 가짜 서버·합성 자료만 쓴다(openHome).

const SHEET = '#mobileMenu .mobile-menu-panel nav[aria-label="더 보기"]';
const PANEL = { home: '#homeView', photos: '#photosView', files: '#filesView', library: '#libraryView', outside: '#outsideView', recs: '#recsView', reading: '#readingView', arsenal: '#arsenalView', calls: '#callsView' };
const GONE = ['읽기', '사진', '자료실', '저장한 글', '읽을 거리', '아스날', '통화', '텔레그램 소식'];
const view = page => page.evaluate(() => window.KPTURouter?.current);
const texts = async loc => (await loc.allTextContents()).map(t => t.trim());
const pcHead = (page, id) => page.locator(`#appView > .app-nav .nav-btn[data-menu-id="${id}"]`);
const pcSubs = (page, id) => page.locator(`#appView > .app-nav [data-nav-sub="${id}"] .nav-sub-btn`);
const strip = (page, v) => page.locator(`${PANEL[v]} [data-menu-sub-tabs]`);
// FILES-머리한줄: [파일]·[업무 자료] 탭 줄은 좁으면 짧은 이름('업무'·'브리핑')을 보이고 읽기 이름은 긴 이름 — 이름은 읽기 이름으로 본다(글꼴 폭에 따라 다름).
const tabNames = loc => loc.locator('button').evaluateAll(xs => xs.map(x => x.getAttribute('aria-label') || x.textContent.trim()));

async function expectView(page, v) {
  await expect.poll(() => view(page), { timeout: 15000 }).toBe(v);
  await expect(page.locator(PANEL[v])).toBeVisible();
}
async function menuNames(page, width) {
  if (width > 760) return texts(page.locator('#appView > .app-nav .nav-btn'));
  const bar = await texts(page.locator('#appView .mobile-tabs > button'));
  await page.locator('#mobileMenuTab').click();
  const sheet = await texts(page.locator(`${SHEET} button`));
  await page.keyboard.press('Escape');
  await expect(page.locator('#mobileMenu')).toBeHidden();
  return [...bar, ...sheet];
}
async function openMenuItem(page, width, id) {
  if (width > 760) { await pcHead(page, id).click(); return; }
  const inBar = page.locator(`#appView .mobile-tabs > button[data-menu-id="${id}"]`);
  if (await inBar.count()) { await inBar.click(); return; }
  await page.locator('#mobileMenuTab').click();
  await page.locator(`${SHEET} button[data-menu-id="${id}"]`).click();
}

for (const width of [412, 690, 1280]) test(`${width}: 메뉴 [파일](하위 업무 자료·드라이브·사진)·[노트](하위 읽을 거리·저장한 글·아스날), 옛 칸 이름 없음`, async ({ page }) => {
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height: width > 760 ? 900 : 860 });
  await openHome(page, { menuLayout: null });
  const names = await menuNames(page, width);
  expect(names.filter(t => t === '파일')).toHaveLength(1);
  expect(names.filter(t => t === '노트')).toHaveLength(1);
  for (const gone of GONE) expect(names, `메뉴 칸에 '${gone}' 없음`).not.toContain(gone);
  if (width > 760) {
    await expect(pcSubs(page, 'files')).toHaveText(['업무 자료', '드라이브', '사진']); // NAV-파일안브리핑 → V93-FT1: 자료 요약 없음
    await expect(pcSubs(page, 'note')).toHaveText(NOTE_CELLS); // RLN1(2026-12-10 사용자 결정, 요청 4014): 아래 막대와 같은 줄
    // 하위 줄 모양은 [일정] 아래 줄과 같은 부품(.nav-sub-btn).
    await expect(page.locator('#appView > .app-nav [data-nav-sub="note"]')).toHaveClass(/nav-sub/);
  } else {
    // MENU-폰막대(요청 4123번): 폰 하단바는 어느 폭이든 숨긴 메뉴 뺀 모든 메뉴.
    await expect(page.locator('#appView .mobile-tabs > button')).toHaveText(['홈', '노트', '일정', '생활', '파일', '조직·사업', '메뉴']);
  }
  // [파일] → 첫 탭 [업무 자료](옛 자료실) 화면(FILETAB 순서 바꿈), 하위 [드라이브] → 드라이브 파일 화면.
  await openMenuItem(page, width, 'files');
  await expectView(page, 'library');
  await expect(page).toHaveURL(/[?&]view=library(?:&|$)/);
  if (width > 760) {
    await expect(pcHead(page, 'files')).toHaveClass(/active/);
    await pcSubs(page, 'files').filter({ hasText: '드라이브' }).click();
  } else {
    await expect.poll(() => tabNames(strip(page, 'library'))).toEqual(['업무 자료', '드라이브', '사진']); // FILETAB: 업무 자료가 첫 탭
    await expect(strip(page, 'library').locator('button').first()).toHaveAttribute('aria-pressed', 'true');
    await strip(page, 'library').locator('[data-view="files"]').click();
  }
  await expectView(page, 'files');
  await expect(page).toHaveURL(/[?&]view=files(?:&|$)/);
  if (width > 760) {
    await expect(pcHead(page, 'files')).toHaveClass(/active/);
    await expect(pcSubs(page, 'files').filter({ hasText: '드라이브' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-topline-where]')).toHaveText(/파일\s*드라이브/);
  } else {
    await expect.poll(() => tabNames(strip(page, 'files'))).toEqual(['업무 자료', '드라이브', '사진']);
    await expect(strip(page, 'files').locator('[data-view="files"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#appView .mobile-tabs > button[data-menu-id="files"]')).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#appView > .mobile-shell-header [data-mobile-view-name]')).toHaveText('드라이브'); // 머리줄은 그 화면 이름(찾기 칸 '업무 자료에서 찾기'와 같게)
  }
  // [파일] 하위 [사진] → 사진 화면, 켜진 칸은 그대로 [파일](MENU125).
  if (width > 760) await pcSubs(page, 'files').filter({ hasText: '사진' }).click();
  else await strip(page, 'files').locator('[data-view="photos"]').click();
  await expectView(page, 'photos');
  await expect(page).toHaveURL(/[?&]view=photos(?:&|$)/);
  if (width > 760) await expect(pcSubs(page, 'files').filter({ hasText: '사진' })).toHaveAttribute('aria-current', 'page');
  else await expect(page.locator('#appView .mobile-tabs > button[data-menu-id="files"]')).toHaveAttribute('aria-current', 'page');
  // [노트] 칸 = 노트 화면. 그 안 [읽을 거리] → 그 다음 [저장한 글]·[아스날]. 읽기 화면에서도 켜진 칸은 [노트].
  await openMenuItem(page, width, 'note');
  await expect.poll(() => view(page)).toBe('basket');
  await expect(page.locator('#basketView')).toHaveAttribute('data-kind', 'note');
  await clickView(page, 'outside');
  await expectView(page, 'outside');
  if (width <= 760) await expect(page.locator('#appView .mobile-tabs > button[data-menu-id="note"]')).toHaveAttribute('aria-current', 'page');
  for (const next of ['reading', 'arsenal']) {
    if (width > 760) { // RLN1: 저장한 글은 왼쪽 줄, 아스날은 '읽을 거리' 줄 → 제목 고르기
      if (next === 'reading') await page.locator('#appView > .app-nav [data-nav-sub="note"] [data-read-bar-item="saved"]').click();
      else { await page.locator('#appView > .app-nav [data-nav-sub="note"] [data-read-bar-item="feed"]').click(); await expectView(page, 'recs'); await openReadPlace(page, next); }
    }
    else {
      // RTB2(2026-12-10 사용자 결정, 요청 3992): 폰 [읽기]는 맨 위 하위 탭 줄 대신 아래 막대 + 제목 '읽을 거리 ▾' 고르기(read-bottom-bar.spec.mjs가 자세히 지킨다).
      await expect(page.locator(`#${await view(page)}View [data-menu-sub-tabs]`)).toHaveCount(0);
      await expect(page.locator('[data-read-bar]:visible .ds-seg-btn')).toHaveText(NOTE_CELLS);
      await openReadPlace(page, next);
    }
    await expectView(page, next);
    if (width > 760) await expect(pcHead(page, 'note')).toHaveClass(/active/);
  }
  // 뒤로가기 = 이전 화면. RTB2: 폰은 저장한 글 → 아래 막대 [읽을 거리](읽을 거리 한 걸음) → 제목 고르기 [아스날]이라 한 걸음이 더 있다.
  await page.goBack(); await expectView(page, 'recs'); // P10: 읽을 거리 줄 = 추천. RLN1: PC도 왼쪽 '읽을 거리' 줄 → 제목 고르기 [아스날]이라 한 걸음이 더 있다
  await page.goBack();
  await expectView(page, 'reading');
  await page.goBack();
  await expectView(page, 'outside');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

// NAV-프로필안수집: 통화·텔레그램 소식이 계정 메뉴가 아니라 내 프로필 화면 안 줄인 것은 tests/app-e2e/profile-holds-feeds.spec.mjs가 지킨다.

for (const width of [412, 1280]) test(`${width}: 운영자 기능이 없는 계정 — [노트] 아래 읽기 줄은 저장한 글·밑줄·메모만, 내 프로필에 통화·텔레그램 없음`, async ({ page }) => {
  await page.setViewportSize({ width, height: width > 760 ? 900 : 860 });
  asUser(page); await openHome(page, { menuLayout: null, features: [] });
  const names = await menuNames(page, width);
  expect(names.filter(t => t === '노트')).toHaveLength(1);
  for (const gone of GONE) expect(names).not.toContain(gone);
  if (width > 760) {
    await expect(pcSubs(page, 'note')).toHaveText(NOTE_CELLS_NO_FEED); // RLN1: 아래 막대와 같은 줄, 읽을 거리 줄만 빠짐
    await expect(pcSubs(page, 'files')).toHaveText(['업무 자료']); // 이슈 5071번: 드라이브·사진은 전체 기능만
  }
  await clickView(page, 'reading');
  await expectView(page, 'reading');
  // 하위 화면이 하나뿐이면 폰 하위 탭 줄도 없다.
  if (width <= 760) await expect(strip(page, 'reading')).toHaveCount(0);
  if (width > 760) {
    await page.locator('#appView>.app-topline [data-account-open]').click();
    await expect(page.locator('.account-panel:not([hidden]) .account-action').first()).toBeVisible();
    await expect(page.locator('.account-panel [data-account-view]')).toHaveCount(0);
  } else {
    await page.locator('#mobileMenuTab').click();
    await expect(page.locator('#mobileAccountGroup [data-account-view]')).toHaveCount(0);
  }
});

for (const [query, v, group] of [
  ['?view=library', 'library', 'files'],
  ['?view=media', 'library', 'files'],
  ['?view=files', 'files', 'files'],
  ['?view=photos', 'photos', 'files'],
  ['?view=news', 'outside', 'note'],
  ['?view=outside', 'outside', 'note'],
  ['?view=reading', 'reading', 'note'],
  ['?view=arsenal', 'arsenal', 'note'],
  ['?view=calls', 'calls', null],
]) test(`옛 주소 ${query} → 새 자리(${group || '내 프로필 화면 줄'})에서 그 화면`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { menuLayout: null, query });
  await expectView(page, v);
  if (group) await expect(pcHead(page, group)).toHaveClass(/active/);
  else await expect(page.locator('#appView > .app-nav .nav-btn.active')).toHaveCount(0);
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/, { timeout: 20000 });
  await expectView(page, v);
});

// 요청 #5420: 텔레그램 소식 화면은 없다. 옛 주소는 홈을 열고, 그 화면만 쓰던 주소 칸(by·room)은 지운다.
test('옛 주소 ?view=telegram은 홈으로 가고 그 화면의 주소 칸이 남지 않는다', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openHome(page, { menuLayout: null, query: '?view=telegram&by=room&room=room-a' });
  await expectView(page, 'home');
  await expect(page.locator('#homeView')).toBeVisible();
  await expect.poll(() => new URL(page.url()).searchParams.get('room')).toBe(null);
  expect(new URL(page.url()).searchParams.get('by')).toBe(null);
  expect(new URL(page.url()).searchParams.get('view')).not.toBe('telegram');
});

test('저장된 메뉴 구성의 옛 칸은 합쳐 먼저 나온 자리를 지키고, 통화·텔레그램 칸은 빠진다(하단바 포함)', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await openHome(page, { menuLayout: { bar: ['home', 'library', 'calls', 'reading', 'telegram'], rest: ['note', 'files', 'outside', 'basket', 'bottom', 'arsenal', 'photos'] } });
  const bar = page.locator('#appView .mobile-tabs > button');
  // MENU-폰막대(요청 4123번): 저장 칸 다음에 위 메뉴가 하단바에 이어진다. MENU125: 옛 저장한 글·읽을 거리·아스날 칸은 [노트], 옛 사진 칸은 [파일] 자리. [메뉴] 창에는 메뉴 줄이 없다.
  await expect(bar).toHaveText(['홈', '파일', '노트', '일정', '생활', '조직·사업', '메뉴']); // LIFE-L1: 저장값에 없던 [생활]은 일정 뒤(위 메뉴에 일정이 있을 때)
  const items = await texts(bar);
  expect(items).not.toContain('잊지 말기'); // NAV-잊지말기홈맨아래: 저장값의 잊지 말기 칸은 빠진다
  for (const gone of GONE) expect(items).not.toContain(gone);
  expect(items.filter(t => t === '파일' || t === '노트')).toEqual(['파일', '노트']);
  await page.locator('#mobileMenuTab').click();
  await expect(page.locator(`${SHEET}`)).toHaveCount(0);
  await page.keyboard.press('Escape');
  // 하단바 [노트] 칸: 노트·읽을 거리·저장한 글 어느 쪽이든 그 칸이 켜진다.
  await bar.nth(2).click();
  await expect.poll(() => view(page)).toBe('basket');
  await expect(bar.nth(2)).toHaveAttribute('aria-current', 'page');
  await clickView(page, 'outside');
  await expectView(page, 'outside');
  await expect(bar.nth(2)).toHaveAttribute('aria-current', 'page');
  await openReadPlace(page, 'reading'); // RTB2: 아래 막대 [저장한 글]
  await expectView(page, 'reading');
  await expect(bar.nth(2)).toHaveAttribute('aria-current', 'page');
});

for (const features of [[], ['arsenal', 'calls', 'files', 'outside', 'telegram']]) test(`처음 열 때 한 번에 최종 모양: 메뉴 칸 수·하위 줄 수가 보인 뒤 바뀌지 않는다(기능 ${features.length ? '운영자' : '없음'})`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.addInitScript(() => {
    const seen = window.__menuSeen = [];
    const note = () => {
      const app = document.querySelector('#appView');
      if (!app || app.classList.contains('hidden') || !app.classList.contains('kptu-ui-ready')) return;
      const nav = app.querySelector('.app-nav'), sheet = document.querySelector('#mobileMenu nav[aria-label="더 보기"]');
      seen.push([nav?.querySelectorAll('.nav-btn[data-view],.nav-btn[data-basket-kind-nav]').length, nav?.querySelectorAll('[data-nav-sub="note"] .nav-sub-btn').length, nav?.querySelector('[data-menu-id="note"]')?.dataset.basketKindNav, sheet?.children.length].join(':'));
    };
    new MutationObserver(note).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'data-view'] });
  });
  if (!features.length) asUser(page);
  await openHome(page, { menuLayout: null, features });
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => [...new Set(window.__menuSeen)]);
  expect(seen).toHaveLength(1);
  expect(seen[0]).toBe(features.length ? '5:6:note:' : '5:5:note:'); // OPS-생활주간운영자만(요청 4882번): 두 경우 모두 생활 키가 없어 [생활] 칸이 처음부터 없다(메뉴 칸 5) // NAV-파일안브리핑: 브리핑 룸 칸 없음 · NAV-잊지말기홈맨아래: 잊지 말기 칸 없음(메뉴 칸 6 — MENU125) · MENU-폰막대: [메뉴] 창 메뉴 줄 없음
});
