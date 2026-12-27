import {test,expect} from '@playwright/test';
import {THEMES} from './helpers/theme-list.mjs';
import {openHome} from './helpers/home-entry.mjs';
// UI-선택표시톤다운(2026-10-28, UI-테마선택색 2026-10-22를 바꿈): 전환·필터·메뉴의 고른 쪽 = 연한 바탕(--ds-select-bg) + 얇은 선 + 보통 글자,
// 꽉 칠한 주 색은 [추가] 같은 누르는 주 버튼에만. 폰 하단 탭·PC 사이드바는 지금 화면 하나만. 폰 메뉴 판 타일은 같은 모양. 테마 10종(THEMES)에서 글자 대비 4.5:1 이상.
const nav=page=>page.locator('#appView>.app-nav');
async function open(page,width,theme='olive'){
 await page.setViewportSize({width,height:width<761?844:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 await page.evaluate(t=>{document.documentElement.dataset.theme=t},theme);
 return errors;
}
const rgb=(page,expr)=>page.evaluate(v=>{const d=document.createElement('i');d.style.color=v;document.body.append(d);const c=getComputedStyle(d).color;d.remove();return c},expr);
const bg=loc=>loc.evaluate(el=>getComputedStyle(el).backgroundColor);
const fg=loc=>loc.evaluate(el=>getComputedStyle(el).color);
const lum=c=>{const [r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};
const ratio=(a,b)=>{const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05)};

const shadow=loc=>loc.evaluate(el=>getComputedStyle(el).boxShadow);
// 가로 전환의 아래 얇은 선은 ::before 막대(버튼 자체 그림자는 없음).
const underline=loc=>loc.evaluate(el=>{const s=getComputedStyle(el,'::before');return s.content==='none'?'':s.backgroundColor});
// VIEW-탭거르기통일: 보기 바꾸기(.ds-seg)는 고른 칸만 사람별 바탕색(--ds-pick-bg) + 그 글자 색(--ds-pick-ink), 밑줄 없음. 붙은 두 칸(.ds-seg-group)은 두 칸이 함께.
const segPill=loc=>loc.evaluate(el=>({bg:getComputedStyle(el).backgroundColor,fg:getComputedStyle(el).color,line:getComputedStyle(el,'::before').content==='none'}));
for(const theme of THEMES){
 test(`${theme}: 고른 쪽은 연한 바탕 + 얇은 선, 꽉 칠한 색은 [추가]만, 글자 대비 4.5:1 이상`,async({page})=>{
  const errors=await open(page,1280,theme);
  const primary=await rgb(page,'var(--kptu-primary)'),on=await rgb(page,'var(--kptu-on-primary)');
  const soft=await rgb(page,'var(--ds-select-bg)'),ink=await rgb(page,'var(--ds-select-ink)'),line=await rgb(page,'var(--ds-select-line)');
  expect(ratio(primary,on)).toBeGreaterThanOrEqual(4.5);expect(ratio(soft,ink)).toBeGreaterThanOrEqual(4.5);
  expect(soft).not.toBe(primary);
  // 홈 [저장]은 CAMPOS부터 글자 단추라 채우지 않는다(주 색으로 채운 단추는 이 화면에 없다). QUICK-입력정리·NAV-조직사업합침(2026-11-28): 홈의 보기 바꾸기([하루|주간 보고]·빠른 입력 칸)는 없어졌다 —
  // 보기 바꾸기 한 모양(VIEW-탭거르기통일: 사람별 바탕색 + 그 글자 색, 밑줄 없음 — 테마와 상관없이 같은 바탕색)은 아래에서 [조직·사업] 큰 탭 줄(같은 공용 ⑤)로 본다.
  const segOn=await rgb(page,'var(--ds-pick-bg)'),segInk=await rgb(page,'var(--ds-pick-ink)');expect(ratio(segOn,segInk)).toBeGreaterThanOrEqual(4.5);
  const save=page.locator('#homeView [data-journal-save]').first();
  expect(await bg(save)).toBe('rgba(0, 0, 0, 0)'); // CAMPOS(요청 4407): 홈 [저장]은 칸 아래 글자 단추(바탕 없음) — 주 색으로 채운 단추는 아니다.
  // 사이드바: 지금 화면 하나만 연한 바탕 + 왼쪽 얇은 선, 주 색으로 채운 항목은 없다.
  // 운영자 전용 항목 배경색(2026-12-09 사용자 요청, docs/design-decisions.md UI-운영자줄배경색): 운영자 줄(.ds-ops-only)은 고른 표시와 다른 톤다운 바탕(--ds-ops-row-bg)만 깐다.
  const filled=await nav(page).locator('button,a').evaluateAll(els=>els.filter(e=>e.getClientRects().length&&!e.classList.contains('ds-ops-only')&&getComputedStyle(e).backgroundColor!=='rgba(0, 0, 0, 0)').map(e=>e.textContent.trim()));
  expect(filled).toEqual(['홈']);
  const opsBg=await rgb(page,'var(--ds-ops-row-bg)');
  for(const c of await nav(page).locator('.ds-ops-only:visible').evaluateAll(els=>els.map(e=>getComputedStyle(e).backgroundColor))){expect(c).toBe(opsBg);expect(c).not.toBe(soft);expect(c).not.toBe(primary)}
  const home=nav(page).locator('.active:visible, [aria-current]:visible').first();
  expect(await bg(home)).toBe(soft);expect(await shadow(home)).toContain(line);
  expect(await nav(page).locator('button,a').evaluateAll((els,p)=>els.filter(e=>getComputedStyle(e).backgroundColor===p).length,primary)).toBe(0);
  // [조직·사업] 큰 탭 줄: 고른 탭만 사람별 바탕색 + 그 글자 색(VIEW-탭거르기통일).
  await nav(page).locator('.nav-btn[data-view="team"]').click();
  const modes=page.locator('#teamView [data-orgbiz-tabs] .ds-seg-btn[aria-pressed="true"]');
  await expect(modes).toBeVisible();
  expect(await segPill(modes)).toEqual({bg:segOn,fg:segInk,line:true});
  // NAV-조직사업하위줄: PC 칸 위 줄은 켜진 탭(보기 메뉴) 하나뿐 — 다른 큰 탭은 왼쪽 메뉴 하위 줄이고, 그 줄은 사이드바 규칙(연한 바탕 + 얇은 선)을 따른다.
  await expect(page.locator('#teamView [data-orgbiz-tabs] .ds-seg-btn')).toHaveCount(1);
  const sub=nav(page).locator('[data-nav-sub="team"] .nav-sub-btn[data-goto="team"]');
  expect(await bg(sub)).toBe(soft);expect(await shadow(sub)).toContain(line);
  expect(await bg(nav(page).locator('[data-nav-sub="team"] .nav-sub-btn[data-view="meetings"]'))).not.toBe(soft);
  expect(errors).toEqual([]);
 });
}

test('PC 1280: 이동 뒤에도 사이드바에 채워진 항목은 지금 화면 하나(이전 항목 표시가 남지 않음)',async({page})=>{
 const errors=await open(page,1280);
 const soft=await rgb(page,'var(--ds-select-bg)');
 const filledNames=()=>nav(page).locator('button,a').evaluateAll((els,p)=>els.filter(e=>e.getClientRects().length&&getComputedStyle(e).backgroundColor===p).map(e=>e.textContent.trim()),soft);
 const seen=async name=>{await expect.poll(filledNames).toEqual([name]);await expect(nav(page).locator('.active:visible, [aria-current]:visible')).not.toHaveCount(0)};
 // 자료실 → 파일: 포인터가 이전 항목(자료실) 위에 남아 있어도 표시는 한 곳.
 await nav(page).locator('.nav-sub-btn:is([data-view="library"],[data-goto="library"])').click(); /* NAV-파일·읽기합침: [파일] 아래 하위 줄 */await expect(page.locator('#libraryView')).toBeVisible();await seen('업무 자료');
 await page.evaluate(()=>window.KPTURouter.go('files'));await expect(page.locator('#filesView')).toBeVisible();await seen('드라이브');
 // FILETAB: 첫 하위 줄은 [업무 자료](머리와 같은 화면, data-goto). 드라이브 화면에서는 [드라이브] 줄만 현재 쪽(page), 머리는 업무 자료 화면에서만.
 await expect(nav(page).locator('[aria-current]')).toHaveCount(1);await expect(nav(page).locator('.nav-sub-btn[data-view="files"]')).toHaveAttribute('aria-current','page');await expect(nav(page).locator('.nav-btn[data-menu-id="files"]')).not.toHaveAttribute('aria-current',/.+/); // 머리는 자기 화면(첫 탭 업무 자료)에서만 현재 쪽 — [읽기]와 같다
 await page.evaluate(()=>window.KPTURouter.go('library'));await expect(page.locator('#libraryView')).toBeVisible();await seen('업무 자료');await expect(nav(page).locator('[aria-current]')).toHaveCount(2);await expect(nav(page).locator('.nav-btn[data-menu-id="files"]')).toHaveAttribute('aria-current','page');
 // 일정 → 사업 보고: [일정] 머리와 [달력]이 둘 다 채워지지 않는다(MTG-프로젝트합치기 3단계: [프로젝트] 줄은 없다).
 await nav(page).locator('.nav-btn[data-view="calendar"]').click();await expect(page.locator('#calendarView')).toBeVisible();await seen('달력');
 // NAV-조직사업하위줄: [조직·사업] 아래 하위 줄이 생겨 [일정]·[달력]처럼 채워지는 것은 지금 화면 하위 줄 하나(머리 줄은 채우지 않음).
 await nav(page).locator('.nav-btn[data-view="team"]').click();await expect(page.locator('#teamView')).toBeVisible();await seen('조직 관리');
 await nav(page).locator('[data-nav-sub="team"] [data-view="meetings"]').click();await expect(page.locator('#meetingsView')).toBeVisible();await seen('사업 관리');
 await expect(nav(page).locator('.nav-btn.active')).toHaveCount(1);
 // 사업영역 관리(라우터 이름 projects)는 사업 관리 위 창이라 [사업 관리] 줄 하나가 채워진다.
 await page.evaluate(()=>window.KPTURouter.go('projects'));await expect(page.locator('#projectsView')).toBeVisible();await seen('사업 관리');
 await expect(nav(page).locator('.nav-btn.active')).toHaveCount(1);
 // 바구니 [노트] → 다른 화면.
 await nav(page).locator('.nav-btn[data-basket-kind-nav="note"]').click();await expect(page.locator('#basketView')).toBeVisible();await seen('노트');
 await nav(page).locator('.nav-btn[data-view="team"]').click();await expect(page.locator('#teamView')).toBeVisible();await seen('조직 관리'); // NAV-조직사업하위줄: 채워지는 것은 하위 줄 [조직 관리]
 expect(errors).toEqual([]);
});

for(const theme of ['olive','khaki','army']){
 test(`폰 390 ${theme}: 하단 탭 지금 화면은 위쪽 짧은 줄 + 굵은 글자 + 강조색 아이콘(둥근 바탕 없음), 메뉴 화면에서는 칠하지 않음`,async({page})=>{
  const errors=await open(page,390,theme);
  // 글자로 쓰는 강조색은 --kptu-primary-text(주 버튼 색). PILL-D(요청 #4390): 고른 탭은 아이콘 뒤 둥근 바탕 대신 위쪽 짧은 줄(--ds-select-line).
  const line=await rgb(page,'var(--ds-select-line)'),text=await rgb(page,'var(--kptu-primary-text)');
  const tabs=page.locator('#appView>.mobile-tabs');
  const cur=tabs.locator('[aria-current="page"]');
  await expect(cur).toHaveCount(1);await expect(cur).toContainText('홈');
  expect(await bg(cur.locator('svg'))).toBe('rgba(0, 0, 0, 0)');expect(await cur.evaluate(el=>{const b=getComputedStyle(el,'::before');return {bg:b.backgroundColor,h:b.height}})).toEqual({bg:line,h:'2px'});expect(await fg(cur.locator('svg'))).toBe(text);expect(await fg(cur)).toBe(text);
  expect(await bg(tabs.locator('button:not([aria-current]) svg').first())).toBe('rgba(0, 0, 0, 0)');
  // 메뉴로 닿는 화면: 하단바에 칸이 없으니 아무 칸도 칠하지 않는다(UI-화면정리 C5, S48-30 — 위쪽 제목이 지금 메뉴).
  // NAV-잊지말기메뉴뺌: 운영자 저장값의 하단바 잊지 말기 자리에 [노트]가 서서 노트 안 화면(hwp)은 [노트] 칸 — 메뉴 창 화면은 사진으로 본다.
  // MENU-폰막대(요청 4123번): 메뉴 칸은 모두 하단바라, 하단바에 칸이 없는 화면은 [메뉴] 창 계정 줄이 여는 화면(내 프로필·설정)이다.
  for(const view of ['profile','settings']){
   await page.evaluate(v=>window.KPTURouter.go(v),view);await expect(page.locator(`#${view}View`)).toBeVisible();
   await expect(tabs.locator('[aria-current="page"]')).toHaveCount(0);await expect(tabs.locator('#mobileMenuTab')).not.toHaveAttribute('aria-current','page');
   expect(await bg(tabs.locator('#mobileMenuTab svg'))).toBe('rgba(0, 0, 0, 0)');
  }
  // 사업 보고와 그 아래 사업영역 관리(라우터 이름 projects)는 하단바 [사업 보고] 칸.
  for(const view of ['meetings','projects']){
   await page.evaluate(v=>window.KPTURouter.go(v),view);await expect(page.locator(`#${view}View`)).toBeVisible();
   await expect(tabs.locator('#mobileMenuTab')).not.toHaveAttribute('aria-current','page');await expect(tabs.locator('[aria-current="page"]')).toHaveCount(1);await expect(tabs.locator('[aria-current="page"]')).toContainText('조직·사업'); // NAV-조직사업합침
  }
  expect(errors).toEqual([]);
 });
}

test('폰 390: 메뉴 창 줄이 같은 모양이고 낮다(MENU-폰막대 요청 4123번: 메뉴 칸은 모두 하단바라 창에는 계정 줄만)',async({page})=>{
 const errors=await open(page,390);
 await page.locator('#mobileMenuTab').click();await expect(page.locator('#mobileMenu .mobile-menu-panel')).toBeVisible();
 await expect(page.locator('#mobileMenu .mobile-menu-panel nav')).toHaveCount(0);
 const rows=page.locator('#mobileMenu .mobile-menu-settings .account-action:visible');
 expect(await rows.count()).toBeGreaterThanOrEqual(3);
 // 줄은 보이는 32px, 누르는 범위(::after) 44px — 모두 같은 모양.
 const look=await rows.evaluateAll(els=>els.map(e=>{const s=getComputedStyle(e),a=getComputedStyle(e,'::after'),h=e.getBoundingClientRect().height;return {bg:s.backgroundColor,color:s.color,h:Math.round(h),touch:Math.round(h-parseFloat(a.top)-parseFloat(a.bottom))}}));
 for(const t of look){expect(t).toEqual(look[0]);expect(t.h).toBe(32);expect(t.touch).toBe(44)}
 expect(errors).toEqual([]);
});

test('폰 390: 일정 전환은 보기 바꾸기 한 모양(사람별 바탕색), 자료실 칩의 고른 쪽은 연한 바탕 + 얇은 선',async({page})=>{
 const errors=await open(page,390,'navy');
 const primary=await rgb(page,'var(--ds-select-bg)'),on=await rgb(page,'var(--ds-select-ink)'),line=await rgb(page,'var(--ds-select-line)');
 await page.evaluate(()=>window.KPTURouter.go('calendar'));await expect(page.locator('#calendarView')).toBeVisible();
 const sw=page.locator('#appView [data-menu-sub-tabs] button[aria-pressed="true"]').first();await expect(sw).toBeVisible();
 expect(await segPill(sw)).toEqual({bg:await rgb(page,'var(--ds-pick-bg)'),fg:await rgb(page,'var(--ds-pick-ink)'),line:true});
 await page.evaluate(()=>window.KPTURouter.go('library'));await expect(page.locator('#libraryView')).toBeVisible();
 const chip=page.locator('#libraryView .filter-chips button[aria-checked="true"], #libraryView #libraryCategoryFilter button[data-cc-fill]').first();// LIB-맨위다듬기: 분류 칩은 고른 칩(data-cc-fill)만 색
 if(await chip.count()){expect(await bg(chip)).toBe(primary);expect(await fg(chip)).toBe(on);expect(await chip.evaluate(el=>getComputedStyle(el).borderTopColor)).toBe(line)}
 expect(errors).toEqual([]);
});
