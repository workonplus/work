import {test,expect} from '@playwright/test';
import {openHome, openQuickBox } from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {openForget} from './helpers/basket-kind.mjs';
// UI-상단줄(2026-10-22 요청함 07:53·07:54): PC(≥1024) 모든 화면 위 얇은 줄
// [사이드바 숨김] [‹][›] [지금 위치] [검색칸 자리] [+ 추가] [계정 ▾]. 사이드바를 숨기면 본문이 넓어지고 이 기기에 기억한다.
// NAV-PC앞뒤통일: ‹ ›는 라우터의 뒤로/앞으로(브라우저·폰 뒤로가기와 같은 길)이다. 폰·중간 폭은 그대로. 이름은 모두 합성 값.
const line=page=>page.locator('[data-app-topline]');
const toggle=page=>page.locator('[data-nav-toggle]');
const back=page=>page.locator('[data-history-step="back"]'),forward=page=>page.locator('[data-history-step="forward"]');
const where=page=>page.locator('[data-topline-where]');
// Move with the menu and wait for the screen (views load on first use).
async function show(page,view){await clickView(page,view);await expect(page.locator(`#${view}View`)).toBeVisible()}
// With the sidebar hidden the menu is not there: move through the router, as any in-app link does.
async function go(page,view){await page.evaluate(v=>window.KPTURouter.go(v,{source:'delegated'}),view);await expect(page.locator(`#${view}View`)).toBeVisible()}
const width=(page,sel)=>page.locator(sel).evaluate(el=>Math.round(el.getBoundingClientRect().width));

test('PC: the top line sits above every screen in order, the account moved there, the search slot holds the search field',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 await expect(line(page)).toBeVisible();
 const order=await line(page).evaluate(el=>[...el.children].map(c=>c.dataset.navToggle!==undefined?'nav':c.dataset.historyStep||(c.matches('.topline-where')?'where':c.dataset.screenNote!==undefined?'note':c.dataset.searchSlot!==undefined?'search':c.dataset.screenTools!==undefined?'tools':c.dataset.mindPause!==undefined?'pause':c.dataset.quickAdd!==undefined?'add':c.dataset.toplineAccount!==undefined?'account':'?')));
 expect(order).toEqual(['nav','back','forward','where','note','search','tools','pause','add','account']); // MENU-폰막대②(사용자 12/11 가안): + 추가 | 계정 — [⚙ 설정] 단추 없음(설정은 계정 메뉴 줄). // ORG-머리줄한줄(S70-53): 검색 칸 오른쪽 = 그 화면 만들기·⋯ 자리(screen-tools.js). NEWS-머리한줄(S71-27): 위치 뒤 = 화면 이름 옆 작은 글(screen-find.js noteBox, 비면 자리째 없음)
 // SEARCH-전체검색: the slot (owned here) now holds only the search field mounted by global-search.js.
 await expect(page.locator('[data-search-slot] input[type="search"]')).toBeVisible();
 await expect(page.locator('[data-search-slot]>*')).toHaveCount(1);
 // The account trigger is in the top line (right end), not the sidebar.
 await expect(page.locator('#appView>.app-nav [data-account-open]')).toHaveCount(0);
 const account=page.locator('[data-topline-account] [data-account-open]');
 await expect(account).toBeVisible();
 const box=await account.boundingBox(),vw=page.viewportSize().width;
 expect(box.x+box.width).toBeGreaterThan(vw-80);expect(box.y).toBeLessThan(60);
 await account.click();
 const panel=page.locator('#sidebarAccountPanel');await expect(panel).toBeVisible();
 const pbox=await panel.boundingBox();expect(pbox.y).toBeGreaterThan(box.y);expect(pbox.x+pbox.width).toBeLessThanOrEqual(vw);
 await expect(panel.locator('[data-settings-open]')).toBeVisible();await expect(panel.locator('[data-kptu-logout]')).toHaveCount(0); // MENU-폰막대②: 로그아웃은 내 프로필 맨 아래
 await page.keyboard.press('Escape');await expect(panel).toBeHidden();await expect(account).toBeFocused();
 // Small buttons (UI-버튼기준): 32px visible height.
 for(const sel of ['[data-nav-toggle]','[data-history-step="back"]','[data-quick-add]'])expect(Math.round((await page.locator(sel).boundingBox()).height)).toBe(32);
 // HOME-업무일지홈: 업무일지는 홈(#homeView)이다.
 for(const view of ['basket','calendar','tasks','home','diary','projects','library','meetings','team','hwp']){
  await show(page,view);await expect(line(page)).toBeVisible();
  const [l,v]=await Promise.all([line(page).boundingBox(),page.locator(`#${view}View`).boundingBox()]);
  expect(l.y+l.height).toBeLessThanOrEqual(v.y+1);
 }
 expect(errors).toEqual([]);
});

test('PC: hiding the sidebar widens the body and is remembered on the server',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 const prefs=await installViewPrefsServer(page);
 await openHome(page);
 await show(page,'home');
 const before=await width(page,'#homeView');
 await expect(toggle(page)).toHaveAttribute('aria-expanded','true');
 await toggle(page).focus();await page.keyboard.press('Enter');
 await expect(page.locator('#appView>.app-nav')).toBeHidden();
 await expect(toggle(page)).toHaveAttribute('aria-expanded','false');await expect(toggle(page)).toHaveAttribute('aria-label','메뉴 보이기');
 await expect(toggle(page)).toBeFocused();
 const after=await width(page,'#homeView');
 expect(after).toBeGreaterThan(before+140);
 await expect.poll(()=>prefs.value?.nav_collapsed).toBe(true);
 await page.reload();await openQuickBox(page);
 await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
 await expect(page.locator('#appView>.app-nav')).toBeHidden();
 await toggle(page).click();
 await expect(page.locator('#appView>.app-nav')).toBeVisible();
 await expect.poll(()=>prefs.value?.nav_collapsed??null).toBeNull();
});

test('PC: an unreadable or unsaveable server value keeps the sidebar shown and the toggle still works',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await installViewPrefsServer(page,{nav_collapsed:true},{failRead:true,failWrite:true});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 await expect(page.locator('#appView>.app-nav')).toBeVisible();
 await toggle(page).click();await expect(page.locator('#appView>.app-nav')).toBeHidden();
 await toggle(page).click();await expect(page.locator('#appView>.app-nav')).toBeVisible();
 expect(errors).toEqual([]);
});

test('PC: ‹ › are the router back and forward — the same path as the browser, dim when there is nowhere to go',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await openHome(page);
 await expect(back(page)).toBeDisabled();await expect(forward(page)).toBeDisabled();
 // 얇은 꺾쇠 그림(글자 화살표 아님).
 await expect(back(page).locator('svg path')).toHaveCount(1);await expect(back(page)).not.toContainText('←');
 await show(page,'library');await show(page,'tasks');
 await expect(where(page)).toHaveText(/일정\s*›?\s*할 일/);
 await back(page).click();
 await expect(page).toHaveURL(/view=library/);await expect(page.locator('#libraryView')).toBeVisible();
 await expect(forward(page)).toBeEnabled();
 await back(page).click();
 // Web2의 첫 기록(홈)보다 더 뒤로는 가지 않는다.
 await expect(page.locator('#homeView')).toBeVisible();await expect(back(page)).toBeDisabled();
 await forward(page).click();await expect(page.locator('#libraryView')).toBeVisible();
 await forward(page).click();await expect(page.locator('#tasksView')).toBeVisible();await expect(forward(page)).toBeDisabled();
 // A move made by a menu after stepping back drops the forward part, as a browser would.
 await back(page).click();await expect(page.locator('#libraryView')).toBeVisible();
 await show(page,'team');await expect(forward(page)).toBeDisabled(); // NAV-조직사업합침: 메뉴 한 번에 여는 화면
 // The browser's back is the same path: one browser back and one ‹ land where two ‹ would.
 await page.goBack();await expect(page.locator('#libraryView')).toBeVisible();await expect(forward(page)).toBeEnabled();
 await back(page).focus();await page.keyboard.press('Enter');
 await expect(page.locator('#homeView')).toBeVisible();
 // The button that went dim hands the keyboard focus to the other arrow.
 await expect(back(page)).toBeDisabled();await expect(forward(page)).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.locator('#libraryView')).toBeVisible();
});

// MTG-프로젝트합치기 ①(#1523): 사업영역 관리는 화면이 아니라 사업 보고 위의 창이다. 창 안에서 고른 사업영역은 기록이 아니다.
// NAV-PC앞뒤통일: 창은 '열린 것'이라 ‹ 한 번에 닫히고(폰 뒤로가기와 같은 길), 그다음 ‹ 가 이전 화면. 창을 닫으면 사업 보고 같은 주.
test('PC: 사업영역 창 안 고르기는 기록이 아니고, ‹ 는 창부터 닫고 그다음 이전 화면, 사업 보고는 같은 주',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await openHome(page);
 await show(page,'meetings');
 const label=page.locator('#bizWeekBox .biz-week-nav .report-week-label');
 await expect(label).toBeVisible();const thisWeek=await label.textContent();
 await page.locator('#bizWeekBox [data-report-week="prev"]').click();
 await expect(label).not.toHaveText(thisWeek);
 await expect(back(page)).toBeEnabled();await expect(forward(page)).toBeDisabled();
 await clickView(page,'projects');await expect(page.locator('#areaWindow')).toBeVisible();
 // 창 밑의 사업 보고가 보이던 주(창을 연 순간).
 const week=await label.textContent();
 const row=id=>page.locator(`#projectGrid .ps3-plist [data-ps3-project="${id}"]`);
 // UI-스와이프·주소: 목록부터 — 사업영역을 고르면 오른쪽 칸(고르기는 기록을 남기지 않음).
 await row('p').click();await expect(row('p')).toHaveAttribute('aria-current','true');
 const length=await page.evaluate(()=>history.length);
 await row('child').click();
 await expect(row('child')).toHaveAttribute('aria-current','true');
 // 창 안 고르기는 기록이 아니다: 기록 수가 그대로이고, → 는 꺼져 있고, 화면은 여전히 사업 보고다.
 expect(await page.evaluate(()=>history.length)).toBe(length);
 await expect(forward(page)).toBeDisabled();
 expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('meetings');
 // ‹ 한 번이면 창이 닫히고 사업 보고가 넘겨 본 그 주 그대로.
 await back(page).click();
 await expect(page.locator('#areaWindow')).toBeHidden();
 await expect(page.locator('#meetingsView')).toBeVisible();await expect(label).toHaveText(week);
 // 그다음 ‹ 는 사업 보고 바로 앞 화면(홈) — 창 안에서 고른 두 사업영역은 그 사이에 끼지 않는다.
 await back(page).click();
 await expect(page.locator('#homeView')).toBeVisible();
 await forward(page).click();
 await expect(page.locator('#meetingsView')).toBeVisible();await expect(page.locator('#areaWindow')).toBeHidden();
 // ✕ 로 닫아도 같다: 다시 열고 ✕ → 사업 보고, ‹ → 홈.
 await clickView(page,'projects');await expect(page.locator('#areaWindow')).toBeVisible();
 await page.locator('#areaWindow .area-window-close').click();
 await expect(page.locator('#areaWindow')).toBeHidden();await expect(page.locator('#meetingsView')).toBeVisible();
 await back(page).click();
 await expect(page.locator('#homeView')).toBeVisible();
});

test('PC: where shows group › screen and the group word opens the group',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await openHome(page);
 await expect(where(page)).toHaveText('홈');
 // HOME-업무일지홈: 홈 날짜는 본문 머리줄 제목([data-journal-title])이고 상단 줄에는 날짜를 두지 않는다(같은 이름 두 번 없음).
 await expect(line(page).locator('[data-topline-date]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(/\d+월 \d+일 [일월화수목금토]요일/);
 await show(page,'diary');
 await expect(line(page).locator('[data-topline-date]')).toHaveCount(0);
 await expect(where(page).locator('[aria-current="page"]')).toHaveText('하루 기록');
 await where(page).getByRole('button',{name:'일정'}).click();
 await expect(page.locator('#calendarView')).toBeVisible();
 await expect(where(page).locator('[aria-current="page"]')).toHaveText('달력');
 // MTG-프로젝트합치기 ①: 사업영역 관리는 사업 보고 위 창이다. 위쪽 줄은 밑의 화면(사업 보고)을 가리키고, 창의 ✕로 사업 보고에 돌아온다.
 await show(page,'projects');
 await expect(page.locator('#areaWindow')).toBeVisible();await expect(where(page).locator('li').nth(0)).toHaveText('조직·사업'); // NAV-조직사업합침: 사업 관리는 [조직·사업] 안 큰 탭
 await page.locator('#areaWindow .area-window-close').click();await expect(page.locator('#areaWindow')).toBeHidden();
 await expect(page.locator('#meetingsView')).toBeVisible();
 await page.locator('#appView>.app-nav [data-basket-kind-nav="note"]').click();
 await expect(where(page).locator('li')).toHaveText(['노트']);
 await openForget(page);
 await expect(where(page).locator('li')).toHaveText(['잊지 말기']);
});

test('PC: [+ 추가] opens the existing windows for 할 일·노트·일정',async({page})=>{
 await page.setViewportSize({width:1280,height:800});
 await openHome(page);
 const add=page.locator('[data-quick-add]'),menu=page.locator('#toplineAddMenu');
 await add.click();await expect(menu).toBeVisible();
 // QUICK-입력정리(2026-11-28): '잊지 말기' 줄은 없다.
 await expect(menu.locator('button')).toHaveText(['할 일','노트','일정','하루 기록','사업 보고']);
 await expect(menu.locator('button').first()).toBeFocused();
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();await expect(add).toBeFocused();
 // 노트 (ED③ 노트): the note's new big window (title row, new editor, no [업데이트|노트] switch).
 {
  await add.click();await menu.getByRole('button',{name:'노트'}).click();
  const win=page.locator('#edWindow');await expect(win).toBeVisible();await expect(win).toHaveAccessibleName('새 노트');
  await expect(win.locator('[data-edw-title]')).toBeVisible();await expect(win.locator('.ed-window-body .ProseMirror')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('#edWindow')).toHaveCount(0);
 }
 // 일정 / 할 일: the existing event window, on its own side.
 for(const [name,mode] of [['일정','event'],['할 일','task']]){
  await add.click();await menu.getByRole('button',{name}).click();
  const modal=page.locator('#eventModal');await expect(modal).toBeVisible();
  await expect(modal.locator(`[data-event-mode="${mode}"]`)).toHaveAttribute('aria-pressed','true');
  await modal.locator('[data-close="eventModal"]').click();await expect(modal).toBeHidden();
 }
});

test('phone keeps its own shell; 761~1023px has the PC top line and a narrow menu that a saved hidden sidebar does not hide (UI-폴드PC틀)',async({page})=>{
 await page.setViewportSize({width:390,height:800});
 await installViewPrefsServer(page,{nav_collapsed:true});
 await openHome(page);
 await expect(line(page)).toBeHidden();
 await expect(page.locator('.mobile-tabs')).toBeVisible();
 await page.setViewportSize({width:900,height:800});
 await expect(line(page)).toBeVisible();
 await expect(page.locator('#appView>.app-nav')).toBeVisible();
 expect((await page.locator('#appView>.app-nav').boundingBox()).width).toBeLessThanOrEqual(76); // UI-폴드메뉴이름: 그림 아래 작은 이름이 붙은 72px 칸
 await expect(page.locator('#mobileMenuOpen')).toHaveCount(0);
});

// Representative widths: with the sidebar hidden each PC layout widens and keeps its own shape.
for(const vw of [1280,1440,1920]){
 test(`PC ${vw}: hidden sidebar widens split, 3-column, calendar week, journal and basket screens`,async({page})=>{
  await page.setViewportSize({width:vw,height:900});
  await openHome(page);
  const measure=async(view,sel)=>{await go(page,view);await expect(page.locator(sel).first()).toBeVisible();return width(page,sel)};
  const cases=[['projects','#projectGrid'],['team','#soTeamSection'],['tasks','#gtTaskSection'],['meetings','#meetingList'],['calendar','#calendarCard'],['home','#journalRoot'],['basket','#basketView']];
  const shown={};for(const [v,s] of cases)shown[v]=await measure(v,s);
  await toggle(page).click();
  for(const [v,s] of cases){
   const w=await measure(v,s);
   // basket keeps its reading width limit (1100px), the rest grow by the sidebar's width.
   if(v==='basket')expect(w).toBeGreaterThanOrEqual(shown[v]);else expect(w,v).toBeGreaterThan(shown[v]+120);
  }
  // Split screens keep list 1/3 : detail 2/3.
  await go(page,'projects');
  await expect(page.locator('#ps3DetailPane')).toBeVisible();await expect(page.locator('#projectGrid .ps3-plist')).toBeVisible();
  // STAB-분할시험: 두 칸을 화면 안에서 한 번에 잰다. 프로젝트 목록은 첫 항목을 열 때 한 번 더 교체되므로(renderGrid), locator.boundingBox()로
  // 요소를 찾은 뒤 따로 자리를 물으면 그 사이에 사라져 null이 된다. 오른쪽 상세 칸도 다 그려진 뒤에 잰다.
  // UI-스와이프·주소: 목록부터라 오른쪽 칸은 빈 칸(안내 한 줄) 그대로 잰다.
  await expect(page.locator('#ps3DetailPane .ps3-pane-empty')).toBeVisible();
  const {list,detail}=await page.evaluate(()=>{const w=s=>document.querySelector(s).getBoundingClientRect().width;return {list:{width:w('#projectGrid .ps3-plist')},detail:{width:w('#ps3DetailPane')}}});
  expect(detail.width/list.width).toBeGreaterThan(1.6);expect(detail.width/list.width).toBeLessThan(2.4);
  // Basket stays left-aligned next to where the sidebar was.
  await go(page,'basket');
  const [b,l]=await Promise.all([page.locator('#basketView').boundingBox(),line(page).boundingBox()]);
  expect(Math.abs(b.x-l.x)).toBeLessThanOrEqual(1);
  // Nothing overflows the page sideways.
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 });
}
