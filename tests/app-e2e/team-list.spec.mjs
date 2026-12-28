import { appOrigin } from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
const url=`${appOrigin}/tests/app-e2e/suborganization-filters-canonical-fixture.html?orgs=order&teamstats=1`;
// UI-디자인기준 3/3(2026-10-16 사용자 결정): one line per organization — the colored dot before the name shows how long ago the last
// record was (KST days from this fixed now), and the row's accessible name says it in words. No second line and no task count.
const now=new Date('2026-10-16T03:00:00Z');
test.beforeEach(async({page})=>{await page.clock.setFixedTime(now)});
const recency=(page,id)=>page.locator(`[data-so-org="${id}"] [data-so-dot]`);
const expectRecency=async(page,id,level,words,at)=>{
  await expect(recency(page,id)).toHaveAttribute('data-so-recency',level);
  if(at)await expect(recency(page,id)).toHaveAttribute('data-so-at',at);else await expect(recency(page,id)).not.toHaveAttribute('data-so-at',/./);
  await expect(page.locator(`[data-so-org="${id}"]`)).toHaveAttribute('aria-label',new RegExp(`, ${words}, 상세 열기$`));
};
for(const width of [360,390,1280])test(`담당조직 머리줄·한 줄 목록·기록 점·배치·상세 ${width}px`,async({page})=>{
  await page.setViewportSize({width,height:900});await page.goto(url);
  // UI-디자인손질 3: the "N개 담당조직" line is gone; the groups keep their own "N곳".
  await expect(page.locator('#soOrganizationList .kptu-list-row')).toHaveCount(16);await expect(page.locator('#soOrgCount')).toHaveCount(0);
  await expect(page.locator('.so-group-heading')).toHaveText(['철도1곳','지하철4곳','민자철도4곳','민간도시철도4곳','그 외2곳','보관한 조직1곳']);
  await expect(page.locator('#soOrganizationList .sof-type')).toHaveCount(0);
  const rail=page.locator('[data-so-org="ord-5"]');
  // Before the read answers the dot stays empty and the name is the whole accessible label.
  await expect(recency(page,'ord-5')).not.toHaveAttribute('data-so-recency',/./);
  await expect(rail).toHaveAttribute('aria-label','전국철도노동조합 상세 열기');
  await page.evaluate(()=>window.__releaseTeamStats());
  await expectRecency(page,'ord-5','warn','8일 전 기록','2026-10-08T09:00:00Z');
  await expectRecency(page,'ord-3','stale','기록 없음');
  // One line: name, dot and › only. No second line, no date, no task count.
  await expect(page.locator('#soOrganizationList .so-task-count,#soOrganizationList time,#soOrganizationList .so-sub,#soOrganizationList [data-so-summary]')).toHaveCount(0);
  expect(await rail.locator('.kptu-list-row-main > *').evaluateAll(xs=>xs.map(x=>x.className))).toEqual(['so-dot','kptu-list-name','so-chevron kptu-list-chevron']);
  const layout=await rail.evaluate(el=>({height:el.getBoundingClientRect().height,padding:getComputedStyle(el).paddingLeft}));
  // MULTI-다른담당자맞춤 ②: 묶음이 있으면 줄 맨 앞에 끌기 손잡이 ⋮⋮ 자리(36px)가 생긴다(줄 높이는 그대로).
  expect(layout.height).toBe(44);expect(layout.padding).toBe('36px');
  // ORG-목록줄메뉴없음(S71-08): 줄에는 ⋯가 없다. ORG-단계오른쪽(S71-22): 그 빈자리를 남기지 않아 줄 › 오른쪽 끝 = 묶음 머리줄 오른쪽 끝선
  // (⋯가 있는 머리줄은 ⋯ 오른쪽 끝, ⋯가 없는 머리줄은 'N곳' 끝).
  const ends=await page.evaluate(()=>{const r=el=>el.getBoundingClientRect(),chev=g=>r(g.querySelector('.so-row .kptu-list-chevron')).right;
   const g=document.querySelector('[data-so-group]:has(.so-group-more)'),plain=[...document.querySelectorAll('[data-so-group]:not(:has(.so-group-more))')].find(x=>x.querySelector('.so-row .kptu-list-chevron'));
   return {more:r(g.querySelector('.so-group-more')).right-chev(g),count:plain?r(plain.querySelector('.so-group-count')).right-chev(plain):0,rowMenus:document.querySelectorAll('#soOrganizationList .so-row .more-dots').length}});
  expect(Math.abs(ends.more)).toBeLessThanOrEqual(1);expect(Math.abs(ends.count)).toBeLessThanOrEqual(1);expect(ends.rowMenus).toBe(0);
  await expect(page.locator('[data-so-row] [data-so-grip="org"]')).toHaveCount(15);
  // S71-35 ORG-조직관리로모으기(2026-11-26 사용자): 맨 위 [+ 담당조직]은 없다(추가는 ⋯ '새 담당조직', org-manage-gather.spec). 옛 폰 글자 링크도 없음.
  await expect(page.locator('#soAddOrg,#soAddOrgLink,.so-add-link')).toHaveCount(0);await expect(page.locator('#soTeamMore')).toBeVisible();
  await page.evaluate(()=>{document.querySelector('[data-so-org="ord-3"] h4').textContent='아주 긴 조직 이름 '.repeat(30)});
  const name=await page.locator('[data-so-org="ord-3"] h4').evaluate(e=>({overflow:e.scrollWidth>e.clientWidth,ellipsis:getComputedStyle(e).textOverflow,white:getComputedStyle(e).whiteSpace}));expect(name).toEqual({overflow:true,ellipsis:'ellipsis',white:'nowrap'});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  // The list reads only the record dates, once. It no longer reads Google tasks or their links.
  expect(await page.evaluate(()=>window.__teamStatsCalls)).toEqual({tasks:0,links:0,updates:1});
  await rail.click();await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText('전국철도노동조합');
});
test('기록 조회 실패해도 목록·상세 유지, 그 외 없는 경우 머리줄 숨김',async({page})=>{
  await page.goto(url+'&statsfail=1&knownonly=1');
  await expect(page.locator('#soOrganizationList .kptu-list-row')).toHaveCount(13);await expect(page.locator('#soOrgCount')).toHaveCount(0);
  await page.evaluate(()=>window.__releaseTeamStats());
  await expect.poll(()=>page.evaluate(()=>window.__teamStatsCalls)).toEqual({tasks:0,links:0,updates:1});
  await expect(page.locator('.so-group-heading')).toHaveText(['철도1곳','지하철4곳','민자철도4곳','민간도시철도4곳']);
  await expect(page.locator('#soOrganizationList .so-card')).toHaveCount(13);
  // A failed read paints nothing (no false red dot) and keeps the plain labels.
  await expect(page.locator('#soOrganizationList [data-so-recency]')).toHaveCount(0);
  await expect(page.locator('[data-so-org="ord-5"]')).toHaveAttribute('aria-label','전국철도노동조합 상세 열기');
  await page.locator('[data-so-org="ord-5"]').click();await expect(page.locator('#wdModal')).toBeVisible();
});

// 첫 쪽이 꽉 차면(fixture는 물은 limit만큼 채워 준다 — 지금 한 쪽은 1000줄) 다음 쪽까지 읽어 마지막 쪽의 조직 날짜를 찾는다.
test('과거 기록이 한 쪽을 넘어도 마지막 페이지 조직 날짜를 찾는다',async({page})=>{
  await page.goto(url+'&historypages=1');await page.evaluate(()=>window.__releaseTeamStats());
  await expectRecency(page,'ord-7','stale','653일 전 기록','2025-01-01T00:00:00Z');
  expect((await page.evaluate(()=>window.__teamStatsCalls)).updates).toBe(2);
});
test('기기에 할 일 캐시가 있어도 목록은 할 일을 읽지 않고 기록 점만 칠한다',async({page})=>{
  await page.goto(url+'&cachedstats=1&statsfail=tasks');
  await page.evaluate(()=>window.__releaseTeamStats());
  await expectRecency(page,'ord-5','warn','8일 전 기록','2026-10-08T09:00:00Z');
  await expect(page.locator('#soOrganizationList .so-task-count')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__teamStatsCalls)).toEqual({tasks:0,links:0,updates:1});
  await expect(page.locator('#soOrganizationList .so-card')).toHaveCount(16);
});
