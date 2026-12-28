import {test,expect} from '@playwright/test';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
// MENU-폰막대(요청 #4123, 2026-12-11 사용자 "폰화면 메뉴를 폴드 펼침 처럼 바꿔줘 파일 읽기도 저기 아래 넣어주고 로그아웃은 둘 다에서 프로필 안으로 넣어"):
// 폰 하단바(접은 폰 412·펼친 폴드 600~760 모두)는 숨긴 메뉴를 뺀 모든 메뉴 + [메뉴], 순서는 메뉴 수정의 사용자 순서(PC 왼쪽 메뉴와 같음).
// [메뉴] 창에는 메뉴 줄·구분선이 없다(계정 줄 내 프로필·설정·업데이트만 — MENU-폰막대②, 로그아웃 없음). 옛 FBB1(펼친 폴드만 +2칸)·FBB2(빈 묶음)를 대신한다.
// 화면을 열 때 한 번에 최종 칸 수이고, 접기·펼치기(폭 바꾸기)에도 칸이 바뀌지 않는다. 761px~는 PC 틀이라 하단바가 없다.
const USER={bar:['home','note','calendar','team','photos'],rest:['read','files','bottom']};
// MENU125(2026-12-17 사용자 결정): 메뉴는 6칸 — 저장값의 옛 사진 칸은 [파일], 옛 읽기 칸은 [노트]로 읽는다(위 USER도 그 옛 모양 그대로 둔다).
const barIds=page=>page.locator('#appView .mobile-tabs > button').evaluateAll(list=>list.map(el=>el.id==='mobileMenuTab'?'menu':el.dataset.menuId||el.dataset.basketKindNav||el.dataset.view));
// 앱 화면이 공개된(kptu-shell-ready) 뒤 하단바가 보이는 동안 본 칸 수를 모두 적는다(처음 보일 때부터 — 나중에 칸 수가 바뀌는 깜박임이 있으면 둘 이상).
const watchCounts=page=>page.addInitScript(()=>{
  const seen=window.__fbbCounts=[];
  const tick=()=>{const bar=document.querySelector('#appView .mobile-tabs');const app=document.getElementById('appView');if(bar&&bar.getClientRects().length&&app&&!app.closest('.hidden,[hidden]')&&app.matches('.kptu-shell-ready,.kptu-ui-ready')&&getComputedStyle(app).visibility!=='hidden'){const n=bar.querySelectorAll(':scope > button').length;if(seen.at(-1)!==n)seen.push(n);}requestAnimationFrame(tick);};
  requestAnimationFrame(tick);
});
const sheetShape=page=>page.locator('#mobileMenu .mobile-menu-panel').evaluate(panel=>{
  const shown=el=>!!el&&el.getClientRects().length>0;
  return {
    nav:shown(panel.querySelector('nav')),sep:shown(panel.querySelector('.mobile-menu-sep')),
    rows:[...panel.querySelectorAll('.account-action')].filter(shown).map(el=>(el.querySelector('.account-action-name')||el).textContent.trim()).filter(n=>!/앱 설치|다운로드/.test(n)),
    logout:panel.querySelectorAll('[data-kptu-logout]').length,
  };
});
async function openSheet(page){
  await page.locator('#mobileMenuTab').click();
  await expect(page.locator('#mobileMenu')).toBeVisible();
}
async function closeSheet(page){await page.goBack();await expect(page.locator('#mobileMenu')).toBeHidden();}
// 칸 이름이 한 줄이고 잘리지 않음(글자 상자 높이가 한 줄, 넘침 없음).
const labelsFit=page=>page.locator('#appView .mobile-tabs > button > span').evaluateAll(list=>list.map(s=>{const lh=parseFloat(getComputedStyle(s).lineHeight)||parseFloat(getComputedStyle(s).fontSize)*1.3;return {t:s.textContent,ok:s.scrollWidth<=s.clientWidth+1&&s.getBoundingClientRect().height<=lh*1.5};}).filter(x=>!x.ok).map(x=>x.t));

for(const width of [412,700,760]){
  test(`MENU-폰막대 ${width}px: 하단바 = 모든 메뉴(사용자 순서) + 메뉴 7칸, 처음부터 7칸, 이름 한 줄, [메뉴] 창은 계정 줄 넷(로그아웃 없음)`,async({page})=>{
    test.setTimeout(90000);
    await page.setViewportSize({width,height:width<600?844:820});
    await watchCounts(page);
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:USER});
    await expect.poll(()=>barIds(page)).toEqual(['home','note','calendar','team','files','life','menu']); // LIFE-L1: 저장값에 없던 [생활]은 위 메뉴 끝
    expect(await page.evaluate(()=>window.__fbbCounts)).toEqual([7]);
    expect(await page.locator('#appView .mobile-tabs').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(7);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(await labelsFit(page)).toEqual([]);
    await openSheet(page);
    expect(await sheetShape(page)).toEqual({nav:false,sep:false,rows:['내 프로필','설정','업데이트'],logout:0});
    await closeSheet(page);
    // 막대의 [파일]을 누르면 그 화면이고 그 칸이 켜진다.
    await page.locator('#appView .mobile-tabs [data-menu-id="files"]').click();
    await expect(page.locator('#appView .mobile-tabs [data-menu-id="files"]')).toHaveAttribute('aria-current','page');
    expect(errors).toEqual([]);
  });
}

for(const width of [412,700]){
  test(`MENU-폰막대 ${width}px · 저장값 없는 기본 구성: 처음 모양 그대로 7칸(6칸 + 메뉴), 칸 수 안 바뀜`,async({page})=>{
    test.setTimeout(90000);
    await page.setViewportSize({width,height:820});
    await watchCounts(page);
    await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:null});
    await expect.poll(()=>barIds(page)).toEqual(['home','note','calendar','life','files','team','menu']);
    expect(await page.evaluate(()=>window.__fbbCounts)).toEqual([7]);
    // 처음 모양(index.html)은 다시 그리지 않으므로 CSS 기본 칸 수가 단추 수와 같아야 한다 — 다르면 [메뉴]가 둘째 줄로 밀리거나 오른쪽이 빈다.
    expect(await page.locator('#appView .mobile-tabs').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length)).toBe(7);
    expect(await labelsFit(page)).toEqual([]);
  });
}

// 폴드 접힘(344)·좁은 폰(360): '조직·사업'도 늘 한 줄. 화면 모양 파일(ui-standard.css)이 아직 안 온 첫 그림에서도, 글자를 1.3배로 키워도 두 줄로 접히거나 잘리지 않는다.
for(const width of [344,360]){
  test(`MENU-폰막대 ${width}px: 칸 이름은 첫 그림·큰 글자에서도 한 줄`,async({page})=>{
    await page.setViewportSize({width,height:882});
    await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:null});
    expect(await labelsFit(page)).toEqual([]);
    await page.locator('#appView .mobile-tabs > button > span').evaluateAll(list=>list.forEach(s=>{s.style.fontSize=parseFloat(getComputedStyle(s).fontSize)*1.3+'px';}));
    expect(await labelsFit(page)).toEqual([]);
    const lines=await page.evaluate(()=>{
      for(const l of document.querySelectorAll('link[rel="stylesheet"][href*="ui-standard"]'))l.disabled=true;
      return [...document.querySelectorAll('#appView .mobile-tabs > button > span')].map(s=>{s.style.fontSize='';const r=document.createRange();r.selectNodeContents(s);return new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size;});
    });
    expect(lines).toEqual(lines.map(()=>1));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}

test('MENU-폰막대 412px: 숨긴 메뉴는 하단바에 없고, 아래 붙는 메뉴는 하단바 끝',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:412,height:844});
  await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:{bar:['home','note','calendar','files'],rest:['bottom','team','hidden','life']}});
  await expect.poll(()=>barIds(page)).toEqual(['home','note','calendar','files','team','menu']);
  await openSheet(page);
  expect(await sheetShape(page)).toEqual({nav:false,sep:false,rows:['내 프로필','설정','업데이트'],logout:0});
  await closeSheet(page);
});

test('MENU-폰막대 접기·펼치기(412 → 700 → 412): 칸이 바뀌지 않고 저장값도 그대로',async({page})=>{
  test.setTimeout(90000);
  await page.setViewportSize({width:412,height:844});
  await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:USER});
  const all=['home','note','calendar','team','files','life','menu'];
  await expect.poll(()=>barIds(page)).toEqual(all);
  await page.locator('#appView .mobile-tabs [data-menu-id="files"]').click();
  await expect(page.locator('#appView .mobile-tabs [data-menu-id="files"]')).toHaveAttribute('aria-current','page');
  await page.setViewportSize({width:700,height:820});
  await expect.poll(()=>barIds(page)).toEqual(all);
  await page.setViewportSize({width:412,height:844});
  await expect.poll(()=>barIds(page)).toEqual(all);
  await expect(page.locator('#appView .mobile-tabs [data-menu-id="files"]')).toHaveAttribute('aria-current','page');
  expect(await page.evaluate(()=>window.KPTUMenuLayout.current().bar)).toEqual(['home','note','calendar','team','files']); // 옛 사진 자리 = [파일]
});

for(const width of [412,700]){
  test(`MENU-폰막대 ${width}px: 로그아웃은 내 프로필 화면 맨 아래 한 곳`,async({page})=>{
    test.setTimeout(90000);
    await page.setViewportSize({width,height:844});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await openHome(page,{features:OPERATOR_MENU_FEATURES,menuLayout:USER});
    await openSheet(page);
    await page.locator('#mobileMenu [data-profile-open]').click();
    await expect(page.locator('#profileView')).toBeVisible();
    const out=page.locator('#psRoot [data-ps-logout]');
    await expect(out).toHaveCount(1);
    await expect(out).toHaveText('로그아웃');
    // 맨 아래 묶음의 줄(다른 줄보다 아래).
    expect(await page.locator('#psRoot').evaluate(root=>{const rows=[...root.querySelectorAll('.sl-row')].filter(el=>el.getClientRects().length);return rows.at(-1)?.hasAttribute('data-ps-logout');})).toBe(true);
    // 보이는 로그아웃 단추는 이것 하나.
    expect(await page.evaluate(()=>[...document.querySelectorAll('button')].filter(b=>b.getClientRects().length&&b.textContent.trim()==='로그아웃').length)).toBe(1);
    expect(errors).toEqual([]);
  });
}
