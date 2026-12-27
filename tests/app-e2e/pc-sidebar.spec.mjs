import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import { chooseBasketKind, openForget } from './helpers/basket-kind.mjs';
// UI-PC사이드바 + UI-PC메모노트(BASKET-업데이트통합 PR 3): PC 사이드바 맨 위 아이콘+"홈" 줄이 홈 메뉴(고른 표시도 그 줄),
// 아래 따로 있던 [홈]은 PC 사이드바에서 없음. [바구니] 아래 하위 메뉴 [업데이트]·[노트](항상 펼침). 옛 "게시판"(공유 페이지) 메뉴는 NOTE-게시 ③에서 없앴다.
// 폰 하단 탭 [홈]은 그대로. 761~1023px(UI-폴드PC틀)는 좁은 그림 메뉴이고 맨 위 줄이 홈.
const nav=page=>page.locator('#appView>.app-nav');
async function open(page,width){
 await page.setViewportSize({width,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{menuLayout:null});return errors; // MULTI-하단바기본노트: 메뉴를 바꾸지 않은 새 계정의 왼쪽 메뉴
}

test('PC 1280: 맨 위 "홈" 줄이 홈 메뉴이고 고른 표시를 가진다; 아래 [홈] 줄은 없다',async({page})=>{
 const errors=await open(page,1280),brand=nav(page).locator('.sidebar-brand');
 await expect(brand).toHaveText('홈');await expect(brand).toHaveAccessibleName('홈');
 await expect(brand).toHaveClass(/active/);await expect(brand).toHaveAttribute('aria-current','page');
 await expect(nav(page).locator('.nav-btn[data-view="home"]')).toBeHidden();
 const before=await brand.evaluate(el=>getComputedStyle(el).backgroundColor);
 await nav(page).locator('.nav-btn[data-view="calendar"]').click();await expect(page.locator('#calendarView')).toBeVisible();
 await expect(brand).not.toHaveClass(/active/);await expect(brand).not.toHaveAttribute('aria-current','page');
 expect(await brand.evaluate(el=>getComputedStyle(el).backgroundColor)).not.toBe(before);
 await brand.click();await expect(page.locator('#homeView')).toBeVisible();
 await expect(brand).toHaveClass(/active/);
 const box=await brand.boundingBox();expect(box.height).toBeGreaterThanOrEqual(44);
 // 키보드로도 홈으로 간다.
 await nav(page).locator('.nav-btn[data-view="team"]').click();await expect(page.locator('#teamView')).toBeVisible();
 await brand.focus();await page.keyboard.press('Enter');await expect(page.locator('#homeView')).toBeVisible();
 expect(errors).toEqual([]);
});

// NAV-잊지말기메뉴뺌(2026-11-30): [잊지 말기] 줄은 왼쪽 메뉴에 없다(홈 줄로만 들어감). 잊지 말기 화면에서는 [노트] 줄이 켜지지 않는다.
test('PC 1280: 잊지 말기 줄은 없고, [노트]는 [일정] 앞 독립 줄, 누르면 노트 쪽을 연다',async({page})=>{
 const errors=await open(page,1280),noteRow=nav(page).locator('.nav-btn[data-basket-kind-nav="note"]');
 await expect(nav(page).locator('.nav-btn[data-view="basket"]')).toHaveCount(0);await expect(nav(page).locator('.nav-sub[aria-label="정리함"]')).toHaveCount(0);
 await expect(nav(page).locator('.nav-sub[aria-label="일정"] .nav-sub-btn')).toHaveText(['달력','할 일']);
 await expect(noteRow).toBeVisible();await expect(noteRow).toHaveText('노트');
 // 순서(MULTI-하단바기본노트·S68-37, 하단바 기본과 같음): 노트 / 읽을 거리 / 일정 / 달력…일기 / 파일 / 업무 자료 / 사진 / 조직·사업(NAV-파일·읽기합침)(NAV-조직사업합침: 조직 관리·사업 관리 한 줄).
 // MENU125: 읽기 줄은 [노트] 바로 아래 하위 줄, 사진은 [파일] 하위 줄.
 const readRow=nav(page).locator('[data-nav-sub="note"] [data-read-bar-item="feed"]');
 const ys=[];for(const l of [noteRow,readRow,nav(page).locator('.nav-btn[data-view="calendar"]'),nav(page).locator('.nav-sub[aria-label="일정"] [data-goto="calendar"]'),nav(page).locator('.nav-btn[data-menu-id="files"]'),nav(page).locator('.nav-sub[aria-label="파일"] [data-goto="library"]'),nav(page).locator('.nav-sub[aria-label="파일"] [data-view="photos"]'),nav(page).locator('.nav-btn[data-view="team"]')])ys.push((await l.boundingBox()).y);
 expect([...ys].sort((a,b)=>a-b)).toEqual(ys);
 const n=await noteRow.boundingBox(),b=await nav(page).locator('.nav-btn[data-menu-id="files"]').boundingBox();expect(Math.abs(n.x-b.x)).toBeLessThan(2);
 await noteRow.click();
 await expect(page.locator('#basketView')).toBeVisible();
 await expect(page.locator('#basketView')).toHaveAttribute('data-kind','note');await expect(page.locator('[data-note-host]')).toBeVisible();
 await expect(noteRow).toHaveAttribute('aria-current','page');
 await openForget(page);
 await expect(page.locator('#basketView')).toHaveAttribute('data-kind','memo');await expect(page.locator('[data-basket-list]')).toBeVisible();
 await expect(noteRow).not.toHaveAttribute('aria-current','page');
 await chooseBasketKind(page,'note');await expect(noteRow).toHaveAttribute('aria-current','page');
 // Leaving the basket clears the mark.
 await nav(page).locator('.nav-btn[data-view="calendar"]').click();await expect(page.locator('#calendarView')).toBeVisible();
 await expect(noteRow).not.toHaveAttribute('aria-current','page');
 // From another screen, [노트] opens the basket on the note side.
 await noteRow.click();await expect(page.locator('#basketView')).toBeVisible();
 await expect(page.locator('#basketView')).toHaveAttribute('data-kind','note');
 expect(errors).toEqual([]);
});

// S71-29 FORGET-머리한줄 + S71-58 FORGET-처리전만 + V91-HM6(2026-12-08 사용자 "새로고침 버튼은 맨윗줄에 합쳐도되잖아"): 최신화(↻)는 PC 틀에서 맨 위 줄 찾기 칸 오른쪽
// 단추 상자 — 화면 안에는 없고, ↻ 하나만 남던 화면 안 빈 줄·따로 된 둘째 줄·보기 단추도 없음.
// RADAR-AI없앰(2026-12-12 사용자 결정): 맨 위 줄 최신화(↻ = 잊지 말기 다시 찾기)는 단추·상자째 없앴다.
test('PC 1280: 정리함 한 화면 — 맨 위 줄에 ↻ 없음, 그 아래 한 목록(칸 나눔 없음), 옛 ?pane=todo 주소도 같은 목록',async({page})=>{
 const errors=await open(page,1280),basket=page.locator('#basketView');
 await openForget(page);await expect(basket).toBeVisible();
 const head=page.locator('#appView > .app-topline'),list=basket.locator('[data-forget-section]');
 await expect(page.locator('[data-sf-tools="forget"],[data-inbox-find]')).toHaveCount(0);
 await expect(basket.locator('[data-basket-more]')).toHaveCount(0);await expect(basket.locator('.forget-head,.basket-switch-row')).toHaveCount(0);
 await expect(head).toBeVisible();await expect(list).toBeVisible();
 expect((await head.boundingBox()).y).toBeLessThan((await list.boundingBox()).y);
 expect((await basket.locator('.basket-head').boundingBox()).height,'↻만 남던 화면 안 줄 없음').toBeLessThanOrEqual(1);
 await expect(page.locator('[data-forget-view-open]')).toHaveCount(0); // S71-58 FORGET-처리전만: 보기 단추 없음
 await expect(basket.locator('[data-inbox-todo-section],[data-inbox-chip],h3')).toHaveCount(0);
 await page.evaluate(()=>window.KPTURouter.go('basket',{sub:'todo'}));
 await expect(list).toBeVisible();await expect(page).not.toHaveURL(/pane=/);
 expect(errors).toEqual([]);
});

test('NOTE-게시 ③: 사이드바·폰 메뉴에 "공유 페이지"(옛 "게시판") 메뉴가 없다',async({page})=>{
 const errors=await open(page,1280);
 await expect(nav(page).locator('.nav-btn[data-view="pages"]')).toHaveCount(0);
 await expect(nav(page)).not.toContainText('공유 페이지');
 await page.setViewportSize({width:390,height:844});
 await page.locator('#mobileMenuTab').click();await expect(page.locator('#mobileMenu')).toBeVisible();
 await expect(page.locator('#mobileMenu [data-view="pages"]')).toHaveCount(0);
 await expect(page.locator('#mobileMenu')).not.toContainText('공유 페이지');
 await expect(page.locator('body')).not.toContainText('게시판');
 expect(errors).toEqual([]);
});

test('폰 390: 하단 탭 [홈] 그대로, 하위 메뉴는 없다; 870(UI-폴드PC틀): 좁은 그림 메뉴의 맨 위 줄이 홈',async({page})=>{
 const errors=await open(page,390);
 await expect(page.locator('.mobile-tabs [data-view="home"]')).toBeVisible();await expect(page.locator('.mobile-tabs [data-view="home"]')).toHaveAttribute('aria-current','page');
 await expect(nav(page)).toBeHidden();
 await page.setViewportSize({width:870,height:900});
 await expect(nav(page).locator('.nav-btn[data-view="home"]')).toBeHidden();
 await expect(nav(page).locator('.sidebar-brand')).toBeVisible();await expect(nav(page).locator('.sidebar-brand')).toHaveAttribute('aria-current','page');
 await expect(nav(page).locator('.nav-sub-btn[data-goto="calendar"]')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
});

// UI-PC일정묶음: [일정] 아래 하위 메뉴 [달력]·[할 일]·[일기](바구니 하위 메뉴와 같은 모양·항상 펼침). HOME-업무일지홈: 업무일지는 홈이라 이 묶음에 없다.
// 상위 [일정]은 달력, 현재 화면의 하위 줄이 고른 표시, 따로 있던 할 일·일기 줄은 없다.
test('PC 1280: [일정] 아래 [달력]·[할 일], 상위는 달력, 현재 화면의 하위 줄이 고른 표시',async({page})=>{
 const errors=await open(page,1280),head=nav(page).locator('.nav-btn[data-view="calendar"]'),sub=nav(page).locator('.nav-sub[aria-label="일정"]');
 await expect(head).toHaveText('일정');
 await expect(sub).toBeVisible();await expect(sub.getByRole('link')).toHaveText(['달력','할 일']);
 // 바로 아래, 들여 쓴 하위 메뉴.
 const shape=loc=>loc.evaluate(el=>{const r=el.getBoundingClientRect(),s=getComputedStyle(el);return {h:Math.round(r.height),x:Math.round(r.x),font:s.fontSize,weight:s.fontWeight,color:s.color};});
 const hb=await head.boundingBox(),first=await sub.getByRole('link').first().boundingBox();
 expect(first.y).toBeGreaterThan(hb.y);expect(first.x).toBeGreaterThan(hb.x);
 // 따로 있던 줄은 없다(사이드바 전체에서 화면마다 줄 하나).
 for(const view of ['tasks','diary'])await expect(nav(page).locator(`[data-view="${view}"]`)).toHaveCount(1);
 await expect(nav(page).locator('[data-view="review"]')).toHaveCount(0); // P11: 돌아보기는 왼쪽 줄이 아니라 읽을 거리 고르기
 await expect(nav(page).locator('[data-view="journal"]')).toHaveCount(0);
 await expect(nav(page).locator('.nav-btn[data-view="tasks"],.nav-btn[data-view="diary"]')).toHaveCount(0);
 // 상위 [일정] → 달력, [달력] 줄이 고른 표시.
 const item=name=>sub.getByRole('link',{name,exact:true});
 await head.click();await expect(page.locator('#calendarView')).toBeVisible();await expect(page).toHaveURL(/view=calendar/);
 await expect(head).toHaveAttribute('aria-current','page');await expect(head).toHaveClass(/active/);
 await expect(item('달력')).toHaveAttribute('aria-current','true');await expect(sub.locator('[aria-current]')).toHaveCount(1);
 for(const [name,view] of [['할 일','tasks'],['달력','calendar']]){
  await item(name).click();await expect(page.locator(`#${view}View`)).toBeVisible();await expect(page).toHaveURL(new RegExp(`view=${view}`));
  await expect(item(name)).toHaveAttribute('aria-current',view==='calendar'?'true':'page');await expect(item(name)).toHaveClass(/active/);
  await expect(sub.locator('[aria-current]')).toHaveCount(1);
  // 상위 [일정]은 세 화면 어디서든 고른 모양(현재 페이지 표시는 달력에서만).
  await expect(head).toHaveClass(/active/);
  if(view==='calendar')await expect(head).toHaveAttribute('aria-current','page');else await expect(head).not.toHaveAttribute('aria-current');
 }
 const look=await shape(item('달력'));expect(look.weight).toBe('500');
 expect(await shape(item('할 일'))).toMatchObject({weight:'400'});
 // 다른 화면으로 가면 [일정] 묶음의 표시는 모두 꺼진다.
 await nav(page).locator('.nav-btn[data-view="team"]').click();await expect(page.locator('#teamView')).toBeVisible();
 await expect(head).not.toHaveClass(/active/);await expect(sub.locator('[aria-current],.active')).toHaveCount(0);
 // 키보드로도 연다.
 await item('할 일').focus();await page.keyboard.press('Enter');await expect(page.locator('#tasksView')).toBeVisible();
 expect(errors).toEqual([]);
});

for(const view of ['calendar','tasks','diary'])test(`옛 주소 ?view=${view}: 그 화면이 열리고 [일정](하루 기록은 [생활]) 하위 줄이 고른 표시(PC 1280)`,async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{query:`?view=${view}`});
 await expect(page.locator(`#${view}View`)).toBeVisible();await expect(page).toHaveURL(new RegExp(`view=${view}`));
 const group=view==='diary'?'life':'calendar',sub=nav(page).locator(`[data-nav-sub="${group}"]`),label={calendar:'달력',tasks:'할 일',diary:'하루 기록'}[view];
 await expect(sub.locator('[aria-current]')).toHaveText(label);
 await expect(nav(page).locator(`.nav-btn[data-menu-id="${group}"]`)).toHaveClass(/active/);
 // 뒤로 가기·앞으로 가기에도 표시가 따라온다.
 await nav(page).locator('.nav-btn[data-view="team"]').click();await expect(page.locator('#teamView')).toBeVisible();
 await page.goBack();await expect(page.locator(`#${view}View`)).toBeVisible();await expect(sub.locator('[aria-current]')).toHaveText(label);
 expect(errors).toEqual([]);
});

// HOME-업무일지홈: 업무일지는 홈이다. 옛 주소 ?view=journal은 홈(그 날)을 열고 주소에서 view를 뺀다. [일정] 사이드바·폰 전환 줄에 업무일지가 없다.
test('업무일지 = 홈: 옛 ?view=journal은 홈, 사이드바·폰 전환 줄에 업무일지 없음; 폰 하단 탭·메뉴 판 구조는 그대로',async({page})=>{
 await page.setViewportSize({width:1280,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{query:'?view=journal&day=2026-10-07'});
 await expect(page.locator('#homeView')).toBeVisible();await expect(page.locator('#journalView')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-date="2026-10-07"]')).toHaveAttribute('aria-pressed','true');
 await expect(page).not.toHaveURL(/view=journal/);await expect(page).toHaveURL(/[?&]day=2026-10-07(?:&|$)/);
 await expect(nav(page).locator('.sidebar-brand')).toHaveAttribute('aria-current','page');
 await expect(nav(page).locator('.nav-sub[aria-label="일정"]').getByRole('link',{name:'업무일지',exact:true})).toHaveCount(0);
 // 화면 어디에도 "일지"만 따로 쓰인 이름이 없다(업무일지·주간 업무일지는 괜찮다).
 const bare=()=>page.evaluate(()=>{const t=document.querySelector('#appView').innerText;return (t.match(/(^|[^무])일지/g)||[]).length;});
 expect(await bare()).toBe(0);
 await page.setViewportSize({width:870,height:900});await expect(page.locator('#homeView')).toBeVisible();
 expect(await bare()).toBe(0);
 await page.setViewportSize({width:390,height:844});await expect(page.locator('#homeView')).toBeVisible();
 // 숨은 화면의 전환 줄이라 역할 이름이 아니라 버튼 글자로 본다.
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();await expect(page.locator('#calendarView [data-menu-sub-tabs] button')).toHaveText(['달력','할 일']);await page.locator('.mobile-tabs [data-view="home"]').click();await expect(page.locator('#homeView')).toBeVisible();
 await expect(page.locator('[data-menu-sub-tabs] [data-view="journal"]')).toHaveCount(0);
 expect(await bare()).toBe(0);
 // 폰: 하단 탭(MENU125: 메뉴 6칸 + [메뉴])·메뉴 판 항목은 그대로, 홈 탭이 고른 칸.
 // MENU-폰막대(요청 4123번): 하단바는 숨긴 메뉴 뺀 모든 메뉴(저장 칸 다음 위 메뉴), [메뉴] 창에는 메뉴 줄이 없다.
 await expect(page.locator('.mobile-tabs > button')).toHaveText(['홈','노트','일정','조직·사업','파일','생활','메뉴']); // NAV-잊지말기메뉴뺌: 저장값의 하단바 잊지 말기 자리에는 다른 기본 칸(노트)이 선다
 await expect(page.locator('.mobile-tabs [data-view="home"]')).toHaveAttribute('aria-current','page');
 await page.locator('#mobileMenuTab').click();
 await expect(page.locator('#mobileMenu nav')).toHaveCount(0);
 await expect(nav(page)).toBeHidden();
 expect(errors).toEqual([]);
});
