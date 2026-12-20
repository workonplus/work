import {test,expect} from '@playwright/test';
import {openHome, OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {accountButton,clickSettingsRow} from './helpers/shell-navigation.mjs';
// MENU-왼쪽메뉴바로끌기(요청함 11/10 23:29, 할 일 1~6 모두 승인): PC 왼쪽 메뉴 줄을 바로 끌어 순서를 바꾸고(위 줄 ↔ 맨 아래 묶음 포함), 폰 [메뉴] 창에서도 끌어 바꾼다.
// 저장은 메뉴 편집 창과 같은 view_prefs.menu_layout(흉내 낸 서버, 새 저장소 없음). 누르기는 화면 열기 그대로, 키보드는 Alt+↑·↓(메뉴 편집 창 화살표와 같은 규칙),
// 우클릭은 [숨기기]·[메뉴 수정](공용 줄 메뉴), 빈 곳 우클릭은 [메뉴 수정]. 합성 값만 쓴다.
const nav=page=>page.locator('#appNav');
const head=(page,id)=>nav(page).locator(`.nav-btn[data-reorder-id="${id}"]`);
// PC 왼쪽 메뉴의 위 줄·맨 아래 묶음(빈 공간 .sidebar-spacer 기준, 보이는 줄만).
const pcOrder=page=>page.evaluate(()=>{
  const root=document.querySelector('#appNav'),spacer=root.querySelector('.sidebar-spacer');
  const heads=[...root.querySelectorAll('.nav-btn[data-reorder-id]')].filter(el=>el.getClientRects().length);
  const below=el=>!!(spacer.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING);
  return {main:heads.filter(el=>!below(el)).map(el=>el.dataset.reorderId),tail:heads.filter(below).map(el=>el.dataset.reorderId)};
});
// MENU-폰막대(요청 4123번): 폰 하단바는 숨긴 메뉴 뺀 모든 메뉴(사용자 순서)이고 [메뉴] 창에는 메뉴 줄이 없다(창 안 끌기도 없음).
const phoneBar=page=>page.evaluate(()=>[...document.querySelectorAll('#appView .mobile-tabs > button:not(#mobileMenuTab)')].map(el=>el.dataset.menuId||el.dataset.view||el.dataset.basketKindNav||''));
const route=page=>page.evaluate(()=>window.KPTURouter?.current);
// 상자 위치가 두 번 연달아 같아질 때까지 기다린다: 폰 [메뉴] 창은 아래에서 올라오는 움직임이 있어, 열린 직후 읽은 자리는 움직임 중간 값이다.
async function steady(page,locator){
  let before='';
  for(let i=0;i<40;i++){
    const box=await locator.boundingBox(),key=JSON.stringify(box);
    if(key===before)return box;
    before=key;await page.waitForTimeout(100);
  }
  return locator.boundingBox();
}
// 마우스로 끌기: 줄 가운데를 누르고 8px 움직여 끌기를 시작한 뒤 (x,y)에서 놓는다.
async function drag(page,from,x,y){
  await from.scrollIntoViewIfNeeded();
  const box=await steady(page,from),sx=box.x+box.width/2,sy=box.y+box.height/2;
  await page.mouse.move(sx,sy);await page.mouse.down();
  await page.mouse.move(sx,sy+(y>sy?8:-8),{steps:3});
  await page.mouse.move(x,y,{steps:8});
  await page.mouse.up();
}
// MULTI-하단바기본노트·S68-37: 새 계정(저장값 없음) PC 위 줄 = 하단바 기본(노트·일정·자료실·사진) 뒤 위 메뉴(읽기부터 — NAV-잊지말기메뉴뺌: 잊지 말기 칸 없음). 다른 시험은 운영자 저장값(OPERATOR_MENU_LAYOUT)으로 연다.
// MENU125(2026-12-17 사용자 결정, 요청 4688번): 메뉴는 홈·노트·일정·생활·파일·조직·사업 6칸뿐이다. 하단바 칸이 가득(홈 포함 5칸)이면 밖에 한 칸만 남아
// '위 메뉴 한 줄 + 맨 아래 묶음 한 줄'을 함께 볼 수 없으므로, 하단바를 한 칸 비운 저장값으로 열고 시험 안에서 [생활]을 끌어(키보드로) 하단바를 채운 뒤 거절을 본다.
const ONE_EACH={bar:['home','calendar','team','files'],rest:['note','brief','bottom','life']}; // 옛 brief는 [파일]로 읽혀 빠진다(시험 서버가 '처음 값과 같은 쓰기'를 적지 않아, 되돌린 쓰기도 보이게 옛 이름 하나를 둔다)
// MENU125(2026-12-17 사용자 결정): 메뉴는 6칸이라 [사진]·[읽기] 줄이 없다 — 하단바 다섯(홈·노트·일정·생활·파일)이 가득이고 위 메뉴는 [조직·사업] 하나.
const DEFAULT_MAIN=['note','calendar','life','files','team']; // S71-61: HWP 편집은 메뉴가 아님
const DEFAULT_TAIL=[];

for(const width of [1280,1440]){
  test(`PC 왼쪽 메뉴 끌기 (${width}px): 위 줄 안에서 옮기고 새로고침에도 그대로, 짧게 누르기는 화면 열기`,async({page})=>{
    test.setTimeout(90000);
    await page.setViewportSize({width,height:900});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    // 위 메뉴에 줄이 셋 있게 하단바 칸을 줄여 둔 저장값(보이는 순서는 기본과 같다).
    const {prefs}=await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:{bar:['home','note','calendar'],rest:['life','files','team','bottom']}});
    expect(await pcOrder(page)).toEqual({main:DEFAULT_MAIN,tail:DEFAULT_TAIL});

    // [조직·사업]을 [파일] 위쪽 반으로 끌어 놓는다: 위 메뉴 칸 안에서 파일 앞으로 들어간다. 놓는 동안 놓일 자리 줄이 보인다.
    const moving=head(page,'team'),target=head(page,'files');
    const from=await moving.boundingBox(),to=await target.boundingBox(),sx=from.x+from.width/2,sy=from.y+from.height/2;
    await page.mouse.move(sx,sy);await page.mouse.down();
    await page.mouse.move(sx,sy-8,{steps:3});
    await page.mouse.move(sx,to.y+2,{steps:8});
    await expect(target).toHaveClass(/re-drop-before/);
    await expect(moving).toHaveClass(/re-dragging/);
    // 놓일 자리 줄이 실제로 그려진다(다른 규칙이 줄 배경을 덮어 줄이 안 보이는 일 방지): 줄 안쪽 ::before 2px 막대.
    const line=await target.evaluate(el=>{const s=getComputedStyle(el,'::before');return {height:s.height,color:s.backgroundColor}});
    expect(line.height).toBe('2px');
    expect(line.color).not.toBe('rgba(0, 0, 0, 0)');
    await page.mouse.up();
    // 끌기 뒤 따라오는 클릭은 삼켜서 화면이 열리지 않는다.
    await page.waitForTimeout(250);
    expect(await route(page)).toBe('home');
    await expect(moving).not.toHaveClass(/re-dragging/);
    await expect(nav(page).locator('.re-drop-before,.re-drop-end')).toHaveCount(0);
    // PC 위 줄은 메뉴 편집 창 미리보기와 같은 규칙(하단바 칸 메뉴가 위, 위 메뉴가 그 아래)이다. 위 메뉴 안 순서는 끌어 놓은 대로.
    const main=['note','calendar','life','team','files'];
    await expect.poll(()=>pcOrder(page)).toEqual({main,tail:DEFAULT_TAIL});
    // 서버 저장 모양은 {bar, rest}뿐(DB 검사가 받는 모양 그대로)이고, 하단바 칸은 그대로다.
    await expect.poll(()=>prefs.value?.menu_layout?.rest).toEqual(['life','team','files','bottom']);
    expect(prefs.value.menu_layout.bar).toEqual(['home','note','calendar']);
    expect(Object.keys(prefs.value.menu_layout).sort()).toEqual(['bar','rest']);
    // 폰 하단바도 같은 순서(같은 저장값).
    await expect.poll(()=>phoneBar(page)).toEqual(['home',...main]);

    // 새로고침(다른 기기와 같은 길: 서버에서 다시 읽음)해도 그대로.
    await page.reload();
    await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
    await expect.poll(()=>pcOrder(page)).toEqual({main,tail:DEFAULT_TAIL});

    // 4px도 안 움직이고 놓으면 끌기가 아니라 누르기다: 화면 열기 그대로.
    const teamRow=head(page,'team'),box=await teamRow.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();
    await page.mouse.move(box.x+box.width/2+2,box.y+box.height/2+1);await page.mouse.up();
    await expect.poll(()=>route(page)).toBe('team');
    await expect(page.locator('#teamView')).toBeVisible();
    expect(errors).toEqual([]);

    // 메뉴 편집 창도 같은 순서를 보이고 그대로 쓸 수 있다(회귀 없음).
    await clickSettingsRow(page,'[data-menu-edit-open]'); // UIU3(요청 3638 ① B): 메뉴 수정은 설정 화면 줄
    const modal=page.locator('#menuEditModal');
    await expect(modal).toBeVisible();
    await expect.poll(()=>modal.locator('[data-reorder-list="rest"] [data-reorder-id]').evaluateAll(rows=>rows.map(row=>row.dataset.reorderId)))
      .toEqual(['life','team','files']);
    await modal.locator('[data-menu-edit-reset]').click();
    await expect.poll(()=>prefs.value?.menu_layout??null).toBeNull();
    await modal.locator('[data-close="menuEditModal"]').click();
    await expect.poll(()=>pcOrder(page)).toEqual({main:DEFAULT_MAIN,tail:DEFAULT_TAIL});
  });
}

test('PC 왼쪽 메뉴 끌기: 맨 아래 묶음으로 옮기고 다시 위 줄로, 일정은 달력·할 일·하루 기록과 함께, 하단바 칸이 가득 차면 거절',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1280,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const {prefs}=await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:ONE_EACH});
  const spacer=nav(page).locator('.sidebar-spacer');
  // 줄이 오가면 빈 공간 자리도 달라지므로 놓기 직전에 다시 잰다. low = 아래쪽 반(맨 아래 묶음 맨 앞), high = 위쪽 반(위 줄 맨 끝).
  const spot=async low=>{const b=await spacer.boundingBox();return [b.x+b.width/2,low?b.y+b.height-2:b.y+4]};
  expect(await pcOrder(page)).toEqual({main:['calendar','team','files','note'],tail:['life']});
  // 빈 공간 아래쪽 반에 놓으면 맨 아래 묶음 맨 앞.
  await drag(page,head(page,'note'),...await spot(true));
  await expect.poll(()=>pcOrder(page)).toEqual({main:['calendar','team','files'],tail:['note','life']});
  await expect(head(page,'note')).toHaveClass(/nav-feed-first/);
  await expect.poll(()=>prefs.value?.menu_layout?.rest).toEqual(['bottom','note','life']);
  // 맨 아래 묶음의 [노트]를 위 줄 맨 끝(빈 공간 위쪽 반)으로: 위 메뉴로 들어가고 하단바 칸은 그대로(하단바 칸은 메뉴들 사이에 놓을 때만 바뀐다).
  await drag(page,head(page,'note'),...await spot(false));
  await expect.poll(()=>pcOrder(page)).toEqual({main:['calendar','team','files','note'],tail:['life']});
  expect(prefs.value.menu_layout.bar).toEqual(['home','calendar','team','files']);
  // 하단바 칸 메뉴들 사이([파일] 위쪽)에 놓으면 하단바에 든다 — 이제 홈 포함 5칸으로 가득.
  const filesTop=await head(page,'files').boundingBox();
  await drag(page,head(page,'life'),filesTop.x+filesTop.width/2,filesTop.y+2);
  await expect.poll(()=>prefs.value?.menu_layout?.bar).toEqual(['home','calendar','team','life','files']);
  const full=['calendar','team','life','files','note'];
  await expect.poll(()=>pcOrder(page)).toEqual({main:full,tail:[]});
  // 하단바 칸이 가득 찬 채 하단바 칸 메뉴들 사이로 위 메뉴의 [노트]를 끌면 옮기지 않고 한 줄로 알려 준다.
  const calendar=await head(page,'calendar').boundingBox();
  await drag(page,head(page,'note'),calendar.x+calendar.width/2,calendar.y+2);
  await expect(page.locator('#toast')).toContainText('하단바');
  expect((await pcOrder(page)).main).toEqual(full);
  // 옮기기가 거절돼 줄이 그대로여도, 끌었다 놓은 줄의 화면은 열리지 않는다(끌기 뒤 따라오는 클릭은 문서 위임 클릭보다 먼저 삼킨다).
  await page.waitForTimeout(250);
  expect(await route(page)).toBe('home');
  // 끌었다가 같은 자리에 놓아도(자리가 안 바뀜) 마찬가지.
  const note=await head(page,'note').boundingBox();
  await page.mouse.move(note.x+60,note.y+14);await page.mouse.down();
  await page.mouse.move(note.x+60,note.y+24,{steps:3});await page.mouse.move(note.x+60,note.y+15,{steps:3});
  await page.mouse.up();
  await page.waitForTimeout(250);
  expect(await route(page)).toBe('home');
  expect((await pcOrder(page)).main).toEqual(full);
  // [일정]을 끌면 아래 달력·할 일·일기가 붙은 채 같이 움직인다(그 셋끼리 순서 바꾸기는 없다). 위 줄 맨 끝(빈 공간 위쪽) = 위 메뉴 끝.
  await drag(page,head(page,'calendar'),...await spot(false));
  await expect.poll(()=>prefs.value?.menu_layout?.bar).toEqual(['home','team','life','files']);
  expect(prefs.value.menu_layout.rest).toEqual(['note','calendar','bottom']);
  const unit=await nav(page).evaluate(root=>{
    const h=root.querySelector('.nav-btn[data-reorder-id="calendar"]'),sub=h.nextElementSibling;
    return {sub:sub?.classList.contains('nav-sub'),labels:[...sub.querySelectorAll('a')].map(a=>a.textContent.trim())};
  });
  expect(unit.sub).toBe(true);expect(unit.labels).toEqual(['달력','할 일','하루 기록','돌아보기']);
  // 홈 줄(맨 위)은 끌려 가지 않는다.
  const brand=nav(page).locator('.sidebar-brand'),bb=await brand.boundingBox(),before=JSON.stringify(prefs.value);
  await drag(page,brand,bb.x+bb.width/2,(await spot(true))[1]);
  await page.waitForTimeout(250);
  expect(JSON.stringify(prefs.value)).toBe(before);
  expect(await route(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('PC 왼쪽 메뉴: 키보드 Alt+↑·↓로 한 칸 옮기고 포커스는 그 줄에 남는다',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1280,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const {prefs}=await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:ONE_EACH});
  const note=head(page,'note'),life=head(page,'life'); // 위 메뉴 한 줄(노트)·맨 아래 묶음 한 줄(생활)
  await note.focus();
  // 위 메뉴 끝 줄에서 아래로 = 맨 아래 묶음 맨 위, 맨 아래 묶음 첫 줄에서 위로 = 위 메뉴 맨 끝(메뉴 편집 창 화살표와 같은 규칙).
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(()=>prefs.value?.menu_layout?.rest).toEqual(['bottom','note','life']);
  await expect(note).toBeFocused();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(()=>prefs.value?.menu_layout?.rest).toEqual(['note','bottom','life']);
  await expect(note).toBeFocused();
  // 맨 아래 묶음 끝에서 아래로는 더 못 간다(칸 끝).
  let before=JSON.stringify(prefs.value);
  await life.focus();await page.keyboard.press('Alt+ArrowDown');
  await page.waitForTimeout(250);
  expect(JSON.stringify(prefs.value)).toBe(before);
  // 맨 아래 묶음 첫 줄([생활])에서 위로 = 위 메뉴 맨 끝, 다시 아래로 = 맨 아래 묶음 맨 위.
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(()=>pcOrder(page)).toMatchObject({tail:[]});
  await page.keyboard.press('Alt+ArrowDown');
  await expect.poll(()=>pcOrder(page)).toMatchObject({tail:['life']});
  // [생활]을 위로 세 번: 위 메뉴 끝 → [노트] 앞 → 하단바 칸 끝. 이제 하단바가 홈 포함 5칸으로 가득.
  for(const rest of [['note','life','bottom'],['life','note','bottom'],['note','bottom']]){
    await page.keyboard.press('Alt+ArrowUp');
    await expect.poll(()=>prefs.value?.menu_layout?.rest).toEqual(rest);
    await expect(life).toBeFocused();
  }
  expect(prefs.value.menu_layout.bar).toEqual(['home','calendar','team','files','life']);
  // 위 메뉴 맨 위 줄에서 위로 = 하단바 칸 끝으로 넘어가는데 하단바가 가득이라 옮기지 않고 한 줄로 알린다. 일반 화살표·다른 조합은 아무 일도 하지 않는다.
  before=JSON.stringify(prefs.value);
  await note.focus();await page.keyboard.press('Alt+ArrowUp');
  await expect(page.locator('#toast')).toContainText('하단바');
  await page.keyboard.press('ArrowDown');await page.keyboard.press('Shift+Alt+ArrowDown');
  await page.waitForTimeout(250);
  expect(JSON.stringify(prefs.value)).toBe(before);
  expect(await route(page)).toBe('home');
  expect(errors).toEqual([]);
});

test('PC 왼쪽 메뉴: 우클릭 [숨기기]·[메뉴 수정], 빈 곳 우클릭은 [메뉴 수정]',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1280,height:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const {prefs}=await openHome(page,{features:OPERATOR_MENU_FEATURES});
  const menu=page.locator('#rowMenu');
  // 줄 우클릭 = 브라우저 기본 메뉴 대신 공용 줄 메뉴 [숨기기]·[메뉴 수정].
  await head(page,'life').click({button:'right'});
  await expect(menu).toBeVisible();
  await expect(menu.locator('button')).toHaveText(['숨기기','메뉴 수정']);
  await menu.getByRole('button',{name:'숨기기'}).click();
  await expect(head(page,'life')).toHaveCount(0); // 숨긴 메뉴는 왼쪽 메뉴에서 빠진다(접힌 줄도 없음)
  await expect.poll(()=>prefs.value?.menu_layout?.rest.slice(-2)).toEqual(['hidden','life']);
  // 빈 곳(빈 공간)·일정 아래 작은 메뉴·홈 줄 우클릭 = [메뉴 수정]만.
  for(const target of [nav(page).locator('.sidebar-spacer'),nav(page).locator('.nav-sub-btn[data-view="tasks"]'),nav(page).locator('.sidebar-brand')]){
    await target.click({button:'right',force:true});
    await expect(menu).toBeVisible();
    await expect(menu.locator('button')).toHaveText(['메뉴 수정']);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
  }
  await nav(page).locator('.sidebar-spacer').click({button:'right',force:true});
  await menu.getByRole('button',{name:'메뉴 수정'}).click();
  await expect(page.locator('#menuEditModal')).toBeVisible();
  // 메뉴 편집 창에서 숨긴 메뉴 칸에 그대로 있다.
  await expect.poll(()=>page.locator('#menuEditModal [data-reorder-list="hidden"] [data-reorder-id]').evaluateAll(rows=>rows.map(row=>row.dataset.reorderId))).toEqual(['life']);
  expect(errors).toEqual([]);
});


