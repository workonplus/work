import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
// UIU3 ②(요청 3638, 2026-12-11 06:51 사용자 결정 A안 — 결정 장부 F, docs/design/approved/nav-group-head-plain-3638.md):
// PC 왼쪽 메뉴에서 하위 줄(달력·드라이브·저장한 글·조직 관리 …)을 고르면, 그 묶음 이름(일정·파일·읽기·조직·사업)은 다른 묶음 이름과 똑같은 보통 글자다.
// 표시는 고른 하위 줄 한 곳뿐(왼쪽 막대 + 옅은 바탕). 화면을 열 때 메뉴 줄 구성은 바뀌지 않는다.
const look=loc=>loc.evaluate(el=>{const s=getComputedStyle(el);return {color:s.color,weight:s.fontWeight,bg:s.backgroundColor,shadow:s.boxShadow}});
const navRows=page=>page.locator('#appView>.app-nav :is(.nav-btn,.nav-sub-btn)').evaluateAll(list=>list.filter(el=>el.getClientRects().length).map(el=>el.textContent.trim()));
const selectedRows=page=>page.locator('#appView>.app-nav :is(.nav-btn,.nav-sub-btn,.sidebar-brand)').evaluateAll(list=>{
  const probe=document.createElement('i');probe.style.background='var(--ds-select-bg)';document.body.append(probe);
  const want=getComputedStyle(probe).backgroundColor;probe.remove();
  return list.filter(el=>el.getClientRects().length&&getComputedStyle(el).backgroundColor===want&&/inset/.test(getComputedStyle(el).boxShadow)).map(el=>el.textContent.trim());
});

// [하위 줄, 그 묶음]. 묶음 머리 찾는 선택자는 HEAD.
const HEAD={calendar:'.nav-btn[data-nav-group~="calendar"]',files:'.nav-btn[data-menu-id="files"]',note:'.nav-btn[data-menu-id="note"]',team:'.nav-btn[data-menu-id="team"]'};
const CASES=[['할 일','calendar'],['드라이브','files'],['업무 자료','files'],['사진','files'],['저장한 글','note'],['조직 관리','team']];
test('PC 1280: 하위 줄을 고르면 묶음 이름은 다른 묶음 이름과 같은 보통 글자, 표시는 고른 줄 하나',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:1280,height:800});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page,{features:['life'],menuLayout:null}); // OPS-생활주간운영자만(요청 4882번): 기준 머리 [생활]은 생활 키가 있는 계정에만 있다
  const nav=page.locator('#appView>.app-nav');
  const first=await navRows(page);
  await page.waitForTimeout(1500);
  expect(await navRows(page)).toEqual(first); // 화면 열 때 메뉴 줄 구성이 바뀌지 않는다
  await page.mouse.move(640,700);
  // 기준: 지금 고르지 않은 묶음 머리 [생활]의 모양(MENU125: [노트]도 하위 줄이 생겨 고르는 묶음이 됐다).
  const plain=await look(nav.locator('.nav-btn[data-menu-id="life"]'));
  for(const [label,group] of CASES){
    const head=nav.locator(HEAD[group]).first();
    await nav.locator(`${HEAD[group]} + .nav-sub .nav-sub-btn`,{hasText:label}).first().click();
    await expect(nav.locator(`${HEAD[group]} + .nav-sub .nav-sub-btn`,{hasText:label}).first()).toHaveAttribute('aria-current',/./);
    await page.mouse.move(640,700);
    await expect.poll(()=>look(head),{message:`${label}: 묶음 이름 모양`}).toEqual(plain);
    expect(await selectedRows(page),label).toEqual([label]);
    expect(await navRows(page)).toEqual(first);
  }
  await page.screenshot({path:'test-results/nav-group-head-plain-1280.png'});
  expect(errors).toEqual([]);
});

test('폰 412: 왼쪽 메뉴가 없고 하단바·[메뉴] 창 고른 표시는 그대로',async({page})=>{
  await page.setViewportSize({width:412,height:915});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page,{features:[],menuLayout:null});
  await expect(page.locator('#appView>.app-nav')).toBeHidden();
  await page.locator('.mobile-tabs [data-menu-id="files"]').click();
  await expect(page.locator('#libraryView')).toBeVisible(); // FILETAB: [파일]을 누르면 첫 탭 [업무 자료]
  await expect(page.locator('.mobile-tabs [data-menu-id="files"]')).toHaveAttribute('aria-current','page');
  expect(errors).toEqual([]);
});
