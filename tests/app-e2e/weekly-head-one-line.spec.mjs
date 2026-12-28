import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';

// V90-TB1(2026-12-08): 큰 탭은 하단바 위 가운데로 내려가 날짜 묶음 줄에 탭이 없다(아래 expectOneLine). 아래 옛 설명은 11/29 결정 당시 모양.
// WEEKLY-머리한줄(2026-11-29 20:25 사용자 결정 "폰에서 여기 파란색 부분 한줄화" → 시안 A "A안" · "폴드 펼침도요",
// docs/design/approved/org-tab-view-menu.md 'D'): 폰·폴드(앱 폭 884px까지)의 [조직·사업] › [주간 보고]는 큰 탭 줄 한 줄 =
// 왼쪽 큰 탭 · 오른쪽 끝 ‹ 날짜(짧은 꼴) › [이번 주](다른 주일 때만). 좁은 폭(폰 412·폴드 접힘 344)은 큰 탭 짧은 이름 '조직'·'사업'
// (읽기 이름은 긴 이름), 폴드 펼침(884)은 긴 이름. PC 1280은 ORG-탭안보기메뉴 모양 그대로. 가짜 서버·합성 자료만(openHome).

const strip = page => page.locator('#homeView [data-orgbiz-tabs]');
const title = page => page.locator('#journalRoot [data-journal-title]');
const thisWeek = page => page.locator('#journalRoot [data-journal-today]');
const SHORT = /^(주간 보고 · )?\d{1,2}\.\d{1,2}~\d{1,2}\.\d{1,2}$/; // LOOK-다섯가지 ②: 모든 폭 '11.23~11.29'

async function openWeekly(page, width) {
  await page.setViewportSize({ width, height: 860 });
  await openHome(page, { menuLayout: null, query: '?view=weekly' });
  // NAV-조직사업하위줄: PC 틀(761px~)은 큰 탭 바꾸기가 왼쪽 메뉴 하위 줄 — 칸 위 줄에 그린 탭이 없다.
  if (width > 760) await expect(page.locator('#appView > .app-nav [data-nav-sub="team"] [data-view="weekly"]')).toHaveAttribute('aria-current', 'page');
  else await expect(strip(page).locator('[data-view="weekly"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible();
}
// 한 줄: ‹ 날짜 › [이번 주]의 세로 가운데가 같은 줄(3px 안), 줄 왼쪽부터(탭이 없으니 오른쪽 끝에 홀로 붙지 않는다).
// V90-TB1(2026-12-08 사용자 결정): 큰 탭 줄은 이 줄에서 하단바 위 가운데 고정 줄로 내려갔다 — 날짜 줄과 같은 줄이 아니다(화면 아래쪽, 겹침 없음).
async function expectOneLine(page) {
  const prev = page.locator('#journalRoot [data-journal-prev]');
  for (const other of [title(page), page.locator('#journalRoot [data-journal-next]')]) {
    await expect.poll(async () => {
      const [a, b] = [await prev.boundingBox(), await other.boundingBox()];
      return a && b ? Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) : 999;
    }).toBeLessThanOrEqual(3);
  }
  const [p, d, panel] = [await prev.boundingBox(), await title(page).boundingBox(), await page.locator('#homeView').boundingBox()];
  expect(d.x).toBeGreaterThanOrEqual(p.x + p.width - 0.5);
  expect(p.x - panel.x).toBeLessThan(40);
  if (await thisWeek(page).isVisible()) {
    const b = await thisWeek(page).boundingBox();
    expect(Math.abs((p.y + p.height / 2) - (b.y + b.height / 2))).toBeLessThanOrEqual(3);
  }
  const tabs = await strip(page).boundingBox(), nav = await page.locator('.mobile-tabs').boundingBox();
  expect(tabs.y).toBeGreaterThan(p.y + p.height + 100);
  expect(tabs.y + tabs.height).toBeLessThanOrEqual(nav.y + 1);
}
// 가로 넘침·글자 잘림 없음: 문서·큰 탭 줄(옆으로 굴러가는 칸)·날짜 글자 모두 제 폭 안.
async function expectNoOverflow(page) {
  const m = await page.evaluate(() => {
    const doc = document.scrollingElement, s = document.querySelector('#homeView [data-orgbiz-tabs]'), t = document.querySelector('#journalRoot [data-journal-title]');
    const nav = ['[data-journal-prev]', '[data-journal-title]', '[data-journal-next]', '[data-journal-today]']
      .map(sel => document.querySelector(`#journalRoot ${sel}`)).filter(el => el && el.getClientRects().length);
    const right = Math.max(...nav.map(el => el.getBoundingClientRect().right));
    const panel = document.querySelector('#homeView').getBoundingClientRect();
    // 누르는 범위 44px(공용 ::after, 보이는 칸 가운데)도 화면 안 — 글꼴 폭이 조금 달라도 가로 넘침이 생기지 않게.
    const hit = Math.max(...nav.filter(el => el.matches('button')).map(el => { const r = el.getBoundingClientRect(); return r.right + Math.max(0, (44 - r.width) / 2); }));
    // 큰 탭 줄: 폰은 하단바 위 고정 줄(V90-TB1 — 줄 바탕 판이 화면 밖으로 깔려 scrollWidth가 크다)이라 칸 단추들이 화면 안인지로 본다.
    const btns = [...s.querySelectorAll('button')], clipX = btns.length ? Math.max(0, -Math.min(...btns.map(b => b.getBoundingClientRect().left)), Math.max(...btns.map(b => b.getBoundingClientRect().right)) - innerWidth) : 0;
    return { doc: doc.scrollWidth - doc.clientWidth, strip: Math.round(clipX), title: t.scrollWidth - t.clientWidth, right: right - panel.right, hit: hit - innerWidth };
  });
  expect(m).toEqual({ doc: 0, strip: 0, title: 0, right: expect.any(Number), hit: expect.any(Number) });
  expect(m.right).toBeLessThanOrEqual(1);
  expect(m.hit).toBeLessThanOrEqual(0);
}

for (const [width, short] of [[344, true], [412, true], [690, false]]) {
  test(`${width}px 주간 보고 머리 한 줄: ‹ 짧은 날짜 › · 큰 탭은 아래 가운데 · 이번 주면 [이번 주] 없음 · 지난주로 가면 생기고 누르면 돌아옴`, async ({ page }) => {
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await openWeekly(page, width);
    const tabs = strip(page).locator('button');
    await expect(tabs).toHaveText(short ? ['조직', '사업', '주간 보고'] : ['조직 관리', '사업 관리', '주간 보고']);
    // 읽기 이름은 늘 긴 이름.
    await expect(strip(page).getByRole('button', { name: '조직 관리', exact: true })).toHaveCount(1);
    await expect(strip(page).getByRole('button', { name: '사업 관리', exact: true })).toHaveCount(1);

    await expect(title(page)).toHaveText(SHORT);
    const now = await title(page).textContent();
    await expect(thisWeek(page)).toBeHidden();
    await expectOneLine(page);
    await expectNoOverflow(page);

    // ‹ = 지난주(합성 오늘의 지난주는 달이 바뀌는 주라 가장 긴 꼴 '9.28–10.4'일 수 있다) — [이번 주]가 생겨도 한 줄·넘침 없음, 탭 자리 그대로.
    const tabBox = await strip(page).boundingBox();
    await page.locator('#journalRoot [data-journal-prev]').click();
    await expect(title(page)).not.toHaveText(now);
    await expect(title(page)).toHaveText(SHORT);
    await expect(thisWeek(page)).toBeVisible();
    await expect(thisWeek(page)).toHaveText('이번 주');
    await expectOneLine(page);
    await expectNoOverflow(page);
    expect(await strip(page).boundingBox()).toEqual(tabBox);

    await thisWeek(page).click();
    await expect(title(page)).toHaveText(now);
    await expect(thisWeek(page)).toBeHidden();
    await expect(page.locator('#journalRoot [data-journal-prev]')).toBeFocused(); // 사라진 [이번 주] 대신 바로 옆 ‹에 초점
    await expectOneLine(page);
    expect(errors).toEqual([]);
  });
}

// NAV-조직사업하위줄: PC 틀(761px~ — 폴드 펼침 '화면 크기 작게' 884 포함)은 칸 위 큰 탭 줄이 없고(왼쪽 메뉴 하위 줄), 날짜 묶음은 그대로 한 줄·왼쪽부터.
test('884px PC 틀: 큰 탭 줄 없음 · ‹ 짧은 날짜 › 한 줄 · 줄 왼쪽부터 · 넘침 없음', async ({ page }) => {
  await openWeekly(page, 884);
  await expect(strip(page).locator('button')).toHaveCount(0);
  await expect(title(page)).toHaveText(SHORT);
  const prev = page.locator('#journalRoot [data-journal-prev]'), next = page.locator('#journalRoot [data-journal-next]');
  for (const other of [title(page), next]) {
    await expect.poll(async () => {
      const [a, b] = [await prev.boundingBox(), await other.boundingBox()];
      return a && b ? Math.abs((a.y + a.height / 2) - (b.y + b.height / 2)) : 999;
    }).toBeLessThanOrEqual(3);
  }
  const [p, panel] = [await prev.boundingBox(), await page.locator('#homeView').boundingBox()];
  expect(p.x - panel.x).toBeLessThan(40); // 탭이 없으니 날짜 묶음이 오른쪽 끝에 홀로 붙지 않는다
  await expectNoOverflow(page);
});

test('1280px PC: 큰 탭 줄 없음(왼쪽 메뉴 하위 줄) · 날짜 제목 · [이번 주] 늘 있음', async ({ page }) => {
  await openWeekly(page, 1280);
  await expect(strip(page).locator('button')).toHaveCount(0);
  await expect(page.locator('#appView > .app-nav [data-nav-sub="team"] .nav-sub-btn')).toHaveText(['조직 관리', '사업 관리', '주간 보고']);
  await expect(title(page)).toHaveText(SHORT);
  await expect(thisWeek(page)).toBeVisible();
});

test('412px 처음 열 때 한 번에 최종 모양: 큰 탭 글자·날짜 글자·[이번 주] 없음이 처음부터 그대로', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 860 });
  await page.addInitScript(() => {
    const seen = window.__weeklyHeadSeen = [];
    const note = () => {
      const panel = document.querySelector('#homeView');
      if (!panel || panel.classList.contains('hidden')) return;
      const t = document.querySelector('#journalRoot [data-journal-title]'), b = document.querySelector('#journalRoot [data-journal-today]');
      const tabs = [...document.querySelectorAll('#homeView [data-orgbiz-tabs] button')].map(x => x.textContent).join('|');
      if (t?.textContent) seen.push(`${tabs}/${t.textContent}/${b?.hidden ? 'no-today' : 'today'}`);
    };
    new MutationObserver(note).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'hidden'] });
  });
  await openWeekly(page, 412);
  await expect(title(page)).toHaveText(SHORT);
  const seen = await page.evaluate(() => [...new Set(window.__weeklyHeadSeen)]);
  expect(seen).toEqual([`조직|사업|주간 보고/${await title(page).textContent()}/no-today`]);
});

test('폭이 바뀌면 큰 탭 이름을 다시 그리고(412 짧은 이름 ↔ 600 긴 이름) 날짜 꼴도 맞춘다 · 다시 그려도 초점은 그 탭에', async ({ page }) => {
  await openWeekly(page, 412);
  const weekly = strip(page).locator('[data-view="weekly"]');
  await weekly.focus();
  await page.setViewportSize({ width: 600, height: 860 });
  await expect(strip(page).locator('button')).toHaveText(['조직 관리', '사업 관리', '주간 보고']);
  await expect(weekly).toBeFocused();
  await expect(title(page)).toHaveText(SHORT);
  await expectOneLine(page);
  await page.setViewportSize({ width: 1280, height: 860 });
  await expect(title(page)).toHaveText(SHORT); // PC 폭이면 [이번 주] 늘 있음
  await expect(thisWeek(page)).toBeVisible();
  await page.setViewportSize({ width: 412, height: 860 });
  await expect(strip(page).locator('button')).toHaveText(['조직', '사업', '주간 보고']);
  await expect(title(page)).toHaveText(SHORT);
  await expect(thisWeek(page)).toBeHidden();
  await expectOneLine(page);
});

// 검증 '남은 문제'(PR #3378): 폴드 접힘 344 + 큰 글자(글자 단계 ×1.3 흉내) + 달이 바뀌는 지난주('9.28–10.4') + [이번 주]가 함께 있으면
// 날짜가 '9…'로, [이번 주] 끝 글자가 잘렸다. 폭 계산 한 곳(journal.js fitWeekHead)이 차례로 줄인다:
// ① 큰 탭 짧은 이름(이미) → ② [이번 주]를 작은 그림 단추(읽는 이름 '이번 주') → ③ 날짜를 주차 꼴('40주차', 읽는 글은 날짜 그대로). 어느 단계든 글자는 잘리지 않는다.
const BIG_TEXT = ':root{--ds-text-meta:16px;--ds-text-row:17px;--ds-text-button:17px;--ds-compact-text:17px}';
async function expectNothingClipped(page) {
  const m = await page.evaluate(() => {
    const els = ['[data-journal-prev]', '[data-journal-title]', '[data-journal-next]', '[data-journal-today]']
      .map(sel => document.querySelector(`#journalRoot ${sel}`)).filter(el => el && el.getClientRects().length);
    const panel = document.querySelector('#homeView').getBoundingClientRect();
    const tabs = [...document.querySelectorAll('#homeView [data-orgbiz-tabs] button')];
    // 잘림 = 보이는 글자(또는 그림)의 폭이 칸 안쪽 폭보다 넓음. scrollWidth는 단추의 누르는 범위(::after 44px)까지 세므로 쓰지 않는다.
    const inner = el => { const cs = getComputedStyle(el); return el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); };
    const content = el => { const r = document.createRange(); r.selectNodeContents(el.querySelector(':scope > [aria-hidden="true"]') || el); // 화면에 보이는 글자만(읽는 글 .a11y-only 제외)
      return [...r.getClientRects()].reduce((w, b) => Math.max(w, b.right), 0) - el.getBoundingClientRect().left - el.clientLeft - parseFloat(getComputedStyle(el).paddingLeft); };
    return {
      clipped: [...els, ...tabs].filter(el => content(el) > inner(el) + 0.5).map(el => el.textContent),
      outside: els.filter(el => el.getBoundingClientRect().right > panel.right + 1).map(el => el.textContent),
      ellipsis: els.some(el => /…/.test(el.textContent))
    };
  });
  expect(m).toEqual({ clipped: [], outside: [], ellipsis: false });
}
for (const width of [344, 412]) test(`${width}px 큰 글자 · 지난주(가장 긴 날짜) · [이번 주]: 날짜·단추 글자가 잘리지 않는다`, async ({ page }) => {
  await page.addInitScript(css => { addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = css; document.head.append(s); }); }, BIG_TEXT);
  await openWeekly(page, width);
  await expectNothingClipped(page);
  await page.locator('#journalRoot [data-journal-prev]').click();
  await expect(thisWeek(page)).toBeVisible();
  await expect(thisWeek(page)).toHaveAccessibleName('이번 주');
  await expectOneLine(page);
  await expectNothingClipped(page);
  // 읽는 글은 날짜 범위 그대로(그림 단추·주차 꼴이어도).
  await expect(title(page)).toContainText(/9\.28~10\.4/);
  await thisWeek(page).click();
  await expect(thisWeek(page)).toBeHidden();
  await expectNothingClipped(page);
});
