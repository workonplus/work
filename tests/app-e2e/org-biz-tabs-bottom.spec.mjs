import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {openWeeklyTab} from './helpers/weekly-tab.mjs';

// V90-TB1 (이슈 #3767, 2026-12-08 사용자 요청·시안 확인 "맞아", docs/design/approved/org-biz-tabs-bottom.html):
// 폰 세로·폴드 접힘·폴드 펼침(~760px) [조직·사업] 화면 —
//  ① 큰 탭 [조직|사업|주간 보고]는 하단바 바로 위 가운데(일정·노트 보기 탭과 같은 전환 줄 자리, 같은 공용 ⑤ 보기 바꾸기 부품). 맨 위 따로 있던 탭 줄은 없다.
//  ② [목록|전체 표]는 조직 탭에서만, 앱 머리 줄 제목 '조직·사업' 오른쪽·찾기 앞(작은 크기). 사업·주간 보고 탭 머리 줄에는 없다.
// PC 틀(761px~)은 그대로: 큰 탭 바꾸기는 왼쪽 메뉴 하위 줄, 보기 고르기는 켜진 큰 탭 안 메뉴(첫 줄) — 줄 위치 변화 없음.
// 가짜 서버·합성 자료만 쓴다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
const OA='0a0a0a0a-0000-4000-8000-00000000000a',OB='0b0b0b0b-0000-4000-8000-00000000000b';
const orgs=[{id:OA,workspace_id:'w',name:'합성 가 지부',aliases:[],active:true,created_by:owner,updated_at:stamp},{id:OB,workspace_id:'w',name:'합성 나 지회',aliases:[],active:true,created_by:owner,updated_at:stamp}];
const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
async function fixture(page,width,height=860){
 await page.setViewportSize({width,height});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{menuLayout:null,beforeLoad:async()=>{
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations',route=>json(route,orgs));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_assignees',route=>json(route,orgs.map(o=>({organization_id:o.id,user_id:owner}))));
 }});
 return errors;
}
const rect=async loc=>loc.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,r:r.right,b:r.bottom}});
const head='#appView > .mobile-shell-header';
const navTop=page=>page.evaluate(()=>{const n=document.querySelector('.mobile-tabs');return n?n.getBoundingClientRect().top:innerHeight});
const PANEL={team:'#teamView',meetings:'#meetingsView',weekly:'#homeView'};
async function openTab(page,id){ if(id==='weekly')await openWeeklyTab(page); else await clickView(page,id); await expect(page.locator(PANEL[id])).toBeVisible(); }

for(const width of [390,412,700])test(`${width}px: 큰 탭은 하단바 바로 위 가운데, 맨 위 탭 줄 없음 — 조직·사업·주간 보고 세 칸 모두`,async({page})=>{
 const errors=await fixture(page,width);
 for(const id of ['team','meetings','weekly']){
  await openTab(page,id);
  const tabs=page.locator(`${PANEL[id]} [data-orgbiz-tabs]`);
  await expect(tabs).toBeVisible();
  expect(await tabs.evaluate(el=>getComputedStyle(el).position),id).toBe('fixed');
  const tb=await rect(tabs),nav=await navTop(page);
  // 가운데·하단바 바로 위(겹침 없음)
  expect(Math.abs(tb.x+tb.w/2-width/2),`${id} 가운데`).toBeLessThanOrEqual(2);
  expect(tb.b,`${id} 하단바와 겹치지 않음`).toBeLessThanOrEqual(nav+1);
  expect(nav-tb.b,`${id} 하단바 바로 위`).toBeLessThanOrEqual(8);
  // 화면 맨 위에는 탭 줄이 없다(첫 보이는 단추가 화면 아래쪽)
  expect(tb.y,`${id} 맨 위가 아님`).toBeGreaterThan(400);
  await expect(page.locator(`${PANEL[id]} [data-orgbiz-tabs] button`)).toHaveCount(3);
  // 일정·노트 아래 보기 탭과 같은 부품(.ds-seg)·같은 칸 높이
  await expect(tabs).toHaveClass(/ds-seg/);
  // 목록 끝이 탭에 가리지 않게: 끝 여백 몫이 있다
  const pad=await page.locator(PANEL[id]).evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom));
  expect(pad,`${id} 끝 여백`).toBeGreaterThanOrEqual(44);
 }
 expect(errors).toEqual([]);
});

for(const width of [390,412,700])test(`${width}px: [목록|전체 표]는 조직 탭 머리 줄 제목 오른쪽·찾기 앞에만, 사업·주간 보고 탭에는 없다`,async({page})=>{
 const errors=await fixture(page,width);
 await openTab(page,'team');
 const seg=page.locator('#soTeamTabs');
 await expect(seg).toBeVisible();
 await expect(page.locator(`${head} [data-screen-seg="head"] #soTeamTabs`)).toHaveCount(1);
 await expect(seg.locator('button')).toHaveText(['목록','전체 표']);
 const h=await rect(page.locator(head)),s=await rect(seg.locator('button').first()),name=await rect(page.locator(`${head} [data-mobile-view-name]`));
 // 머리 줄 안, 제목 오른쪽, 같은 줄(세로가 머리 줄 안)
 expect(s.y).toBeGreaterThanOrEqual(h.y-1); expect(s.b).toBeLessThanOrEqual(h.b+1);
 expect(s.x).toBeGreaterThanOrEqual(name.r-1);
 // 찾기 앞(찾기 입구가 보이면 그 왼쪽, 폴드 펼침은 찾기 칸 왼쪽), 오른쪽 끝 단추(⋯) 앞
 const find=page.locator(`${head} .mobile-shell-find`);
 if(await find.isVisible()){const f=await rect(find);expect(s.r).toBeLessThanOrEqual(f.r+1);const icon=find.locator('.sf-open:visible, .gs-field:visible').first();if(await icon.count()){const i=await rect(icon);expect(s.r).toBeLessThanOrEqual(i.x+1)}}
 const tools=page.locator(`${head} [data-screen-tools="head"]`);
 if(await tools.isVisible()){const t=await rect(tools);expect(s.r).toBeLessThanOrEqual(t.x+1)}
 // 작은 크기: 큰 탭 줄 칸보다 낮다
 const big=await rect(page.locator('#teamView [data-orgbiz-tabs] button').first()),small=await rect(seg.locator('button').first());
 expect(small.h).toBeLessThan(big.h);
 // 눌러 바꾸기: 전체 표 → 목록
 await seg.getByRole('tab',{name:'전체 표'}).click();
 await expect(page.locator('#soOverview')).toBeVisible();
 await expect(seg.getByRole('tab',{name:'전체 표'})).toHaveAttribute('aria-selected','true');
 await seg.getByRole('tab',{name:'목록'}).click();
 await expect(page.locator('#soOrganizationList [data-so-org]').first()).toBeVisible();
 // 사업·주간 보고: 머리 줄에 없다(빈자리도 없음)
 for(const id of ['meetings','weekly']){
  await openTab(page,id);
  await expect(seg).toBeHidden();
  await expect(page.locator(`${head} [data-screen-seg="head"] #soTeamTabs`)).toHaveCount(0);
  const slot=page.locator(`${head} [data-screen-seg="head"]`);
  expect((await slot.boundingBox())?.width||0,`${id} 빈자리 없음`).toBe(0);
 }
 // 다시 조직 탭으로 돌아오면 머리 줄에 다시
 await openTab(page,'team');
 await expect(page.locator(`${head} [data-screen-seg="head"] #soTeamTabs`)).toBeVisible();
 expect(errors).toEqual([]);
});

for(const width of [884,1280])test(`${width}px(PC 틀): 큰 탭은 왼쪽 메뉴 하위 줄·보기는 켜진 큰 탭 안 메뉴, 아래 고정 줄·머리 줄 [목록|전체 표] 없음`,async({page})=>{
 const errors=await fixture(page,width,900);
 await openTab(page,'team');
 const tabs=page.locator('#teamView [data-orgbiz-tabs]');
 expect(await tabs.evaluate(el=>getComputedStyle(el).position)).not.toBe('fixed');
 await expect(page.locator('#soTeamTabs')).toBeHidden();
 await expect(page.locator(`${head} [data-screen-seg="head"] #soTeamTabs`)).toHaveCount(0);
 await expect(page.locator('#teamView [data-orgbiz-menu="team"] [data-orgbiz-view-now]')).toHaveText('목록');
 const tb=await rect(tabs);
 expect(tb.y).toBeLessThan(200);
 // V90-TB2: 조직 탭의 [목록 ▾]는 그 화면 첫 줄 오른쪽 끝(⋯ 바로 앞) — '화면 전용 단추는 첫 줄 오른쪽 끝' 규칙, 사업 관리 첫 줄이 본보기. 첫 줄 왼쪽에 남지 않는다.
 const menuBtn=await rect(page.locator('#teamView [data-orgbiz-menu="team"]')),panel=await rect(page.locator('#teamView')),tools=page.locator('#teamView > .screen-line-slot');
 await expect(tools).toBeVisible();
 const tl=await rect(tools);
 expect(menuBtn.x,'[목록 ▾]가 첫 줄 왼쪽에 있음').toBeGreaterThan(panel.x+panel.w/2);
 expect(tl.x-menuBtn.r,'[목록 ▾]는 ⋯ 바로 앞').toBeGreaterThanOrEqual(-1);
 expect(tl.x-menuBtn.r,'[목록 ▾]와 ⋯ 사이가 벌어짐').toBeLessThanOrEqual(16);
 expect(Math.abs(menuBtn.y+menuBtn.h/2-(tl.y+tl.h/2)),'[목록 ▾]와 ⋯가 같은 줄').toBeLessThanOrEqual(3);
 expect(panel.r-tl.r,'⋯가 줄 오른쪽 끝').toBeLessThanOrEqual(2);
 // 조직 탭에서만: 사업 관리의 [목록 ▾]는 원래 자리(첫 줄 왼쪽) 그대로.
 await openTab(page,'meetings');
 const mb=await rect(page.locator('#meetingsView [data-orgbiz-menu="meetings"]')),mp=await rect(page.locator('#meetingsView'));
 expect(mb.x,'사업 관리 [목록 ▾]가 옮겨짐').toBeLessThan(mp.x+mp.w/2);
 expect(errors).toEqual([]);
});

// 열 때 한 번에 최종 모양: 탭이 위에 그려졌다가 내려가거나, [목록|전체 표]가 자리를 옮기지 않는다(매 프레임 기록).
for(const width of [360,412,700])test(`${width}px: 조직·사업을 열 때 큰 탭이 맨 위에 그려졌다 내려가지 않고, [목록|전체 표]·찾기 칸도 자리가 한 번 정해진 뒤 바뀌지 않는다`,async({page})=>{
 const errors=await fixture(page,width);
 await page.evaluate(()=>{
  const log=window.__tbLog=[];
  const sample=()=>{
   const t=document.querySelector('#teamView [data-orgbiz-tabs]'),s=document.querySelector('#soTeamTabs');
   const vis=el=>el&&el.checkVisibility&&el.checkVisibility();
   const r=el=>{const b=el.getBoundingClientRect();return [Math.round(b.x),Math.round(b.y),Math.round(b.width),Math.round(b.height)]};
   const f=document.querySelector('.mobile-shell-header .mobile-shell-find'),inp=f&&f.querySelector('input,button,.gs-field');
   log.push({big:vis(t)?r(t):null,seg:vis(s)?r(s):null,segIn:s?(s.closest('.mobile-shell-header')?'head':'body'):null,find:vis(f)?r(f):null,inner:vis(inp)?r(inp):null});
   window.__tbRaf=requestAnimationFrame(sample);
  };
  sample();
 });
 await clickView(page,'team');
 await expect(page.locator('#soTeamTabs')).toBeVisible();
 await page.waitForTimeout(600);
 const log=await page.evaluate(()=>{cancelAnimationFrame(window.__tbRaf);return window.__tbLog});
 const bigs=log.map(l=>l.big).filter(Boolean),segs=log.filter(l=>l.seg);
 expect(bigs.length).toBeGreaterThan(0);
 expect(bigs.every(b=>b[1]>400),`큰 탭이 맨 위에 그려진 프레임: ${JSON.stringify(bigs.find(b=>b[1]<=400))}`).toBe(true);
 expect(new Set(bigs.map(b=>b.join(','))).size,'큰 탭 자리가 바뀜').toBe(1);
 expect(segs.length).toBeGreaterThan(0);
 expect(segs.every(l=>l.segIn==='head'),'[목록|전체 표]가 머리 줄 밖에 보인 프레임').toBe(true);
 expect(new Set(segs.map(l=>l.seg.join(','))).size,'[목록|전체 표] 자리가 바뀜').toBe(1);
 // 늦게 오는 [목록|전체 표]의 자리·폭을 처음부터 잡는다: 찾기 칸 자리·폭이 처음 그린 프레임부터 끝까지 같다(조직 탭이 열린 프레임부터).
 const finds=log.filter(l=>l.find&&l.big);
 expect(finds.length,'찾기 칸이 그려진 프레임').toBeGreaterThan(0);
 expect(new Set(finds.map(l=>l.find.join(','))).size,`찾기 칸 자리·폭이 바뀜: ${[...new Set(finds.map(l=>l.find.join(',')))].join(' → ')}`).toBe(1);
 const inners=finds.filter(l=>l.inner);
 if(inners.length)expect(new Set(inners.map(l=>l.inner.join(','))).size,'찾기 단추 자리가 바뀜').toBe(1);
 expect(errors).toEqual([]);
});

// 좌우 밀기로는 옮기지 않는다(2027-01-01 사용자 결정): 화면(탭 줄 위 빈 곳)에서 밀어도 그대로, 누르면 옮기고 뒤로가기는 이전 큰 탭.
test('412px: 좌우로 밀어도 큰 탭은 그대로, 누르면 옮기고 뒤로가기는 이전 탭',async({page})=>{
 const errors=await fixture(page,412);
 await openTab(page,'team');
 const swipe=(panel,dx)=>page.evaluate(({panel,dx})=>{
  const box=document.querySelector(`${panel} [data-orgbiz-tabs]`).getBoundingClientRect();
  const x=Math.round(innerWidth/2),y=Math.round(box.top-24),target=document.querySelector(panel); // 칸 안 빈 곳(줄 밀기가 가로채지 않는 자리)에서 시작한 손짓
  const touch=cx=>new Touch({identifier:7,target,clientX:cx,clientY:y});
  target.dispatchEvent(new TouchEvent('touchstart',{bubbles:true,cancelable:true,touches:[touch(x)],changedTouches:[touch(x)]}));
  target.dispatchEvent(new TouchEvent('touchend',{bubbles:true,cancelable:true,touches:[],changedTouches:[touch(x+dx)]}));
 },{panel,dx});
 const cur=()=>page.evaluate(()=>window.KPTURouter?.current);
 const stays=async(panel,view)=>{for(const dx of [-160,160]){await swipe(panel,dx);await page.evaluate(()=>import('./gesture-claim.js').then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))));expect(await cur(),`${view} ${dx}`).toBe(view)}};
 const press=async(panel,view)=>{await page.locator(`${panel} [data-orgbiz-tabs] [data-view="${view}"]`).click();await expect.poll(cur).toBe(view)};
 await stays('#teamView','team');
 await press('#teamView','meetings');
 await stays('#meetingsView','meetings');
 await press('#meetingsView','weekly');
 await stays('#homeView','weekly');
 await page.goBack();
 await expect.poll(cur).toBe('meetings');
 await expect(page.locator('#meetingsView [data-orgbiz-tabs] [data-view="meetings"]')).toHaveAttribute('aria-pressed','true');
 expect(errors).toEqual([]);
});

// 자판이 열리면 아래에 붙은 줄은 숨는다(UI-자판가림 공용 규칙 목록에 큰 탭 줄이 들어 있다).
test('412px: 자판이 열리면 하단 큰 탭 줄은 숨는다',async({page})=>{
 const errors=await fixture(page,412);
 await openTab(page,'team');
 const tabs=page.locator('#teamView [data-orgbiz-tabs]');
 await expect(tabs).toBeVisible();
 // 공용 감지가 class를 곧바로 걷지 않게 한 번에 켜고 읽고 끈다(숨는 규칙 자체를 본다).
 const hidden=await page.evaluate(()=>{const el=document.querySelector('#teamView [data-orgbiz-tabs]');document.body.classList.add('kptu-mobile-keyboard');document.documentElement.classList.add('kptu-mobile-keyboard');const d=getComputedStyle(el).display;document.body.classList.remove('kptu-mobile-keyboard');document.documentElement.classList.remove('kptu-mobile-keyboard');return d});
 expect(hidden).toBe('none');
 await expect(tabs).toBeVisible();
 expect(errors).toEqual([]);
});
