// TG-방고정(시안 A): 방 줄 메뉴(PC ⋯·오른쪽 클릭, 폰 꾹 누르기) 맨 위 [고정]/[고정 풀기], 고정한 방은 날짜 줄 위 맨 위 칸에 📌와 함께,
// 아래 날짜 묶음에는 다시 나오지 않음, 고정 순서·폴더·보관·새로고침, DB 적용 전에는 [고정]이 없음.
// 서버는 흉내(helpers/tg-room-day-server.mjs). 방·폴더 이름은 모두 지어낸 것. 시계는 2026-10-06 10:00(한국)으로 고정.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows,F} from './helpers/tg-room-day-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const A6='room-a|2026-10-06',B6='room-b|2026-10-06',A5='room-a|2026-10-05',B3='room-b|2026-10-03',Z='room-z|2026-09-15';
const oldRoom={workspace_id:'w',drive_url:null,pinned_at:null,hidden_at:null,archived_at:null,project_id:null,organization_id:null,counterpart:null,speaker_split:false,points:[],updated_at:'2026-09-15T00:00:00Z',
 id:'70000000-0000-4000-8000-000000000099',source:'telegram',day:'2026-09-15',occurred_at:'2026-09-15T03:00:00Z',room_key:'room-z',room_label:'가상 옛 모임',title:'옛 모임 공지',summary:'옛 모임 공지 내용.',raw_count:1,raw_text:'12:00 A: 옛 공지'};

async function fixture(page,{width=1440,roomPins=true,rooms=[{room_key:'room-b',room_label:'예시 간부방',folder_id:F.work},{room_key:'-1001234567',room_label:'가상 채널',archived_at:'2026-10-01T00:00:00Z'}],extra=[]}={}){
 await page.setViewportSize({width,height:860});
 const items=[...telegramRows(),...extra],errors=[],writes=[];let server;
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 const shared={items,writes,folders:[{id:F.work,name:'가상 업무'}],rooms:rooms.map(r=>({...r})),roomPins};
 await openHome(page,{beforeLoad:async()=>{
  for(const path of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,r=>r.fulfill({json:[]}));
  server=await installTgServer(page,shared);
 }});
 return {items,errors,writes,server,shared};
}
async function openTelegram(page,width){
 if(width>=761||width<760)await clickView(page,'telegram'); // NAV-파일·읽기합침 D: 내 프로필 메뉴 안 줄
 // 884(폴드 펼침)는 아래 메뉴 탭이 없는 폭이라 라우터로 연다.
 else{await page.waitForFunction(()=>!!window.KPTURouter?.go);await page.evaluate(()=>window.KPTURouter.go('telegram'));}
 await expect(page.locator('#telegramView')).toBeVisible();
 await expect(page.locator('#telegramView [data-tg-rd]').first()).toBeVisible();
}
const rd=(view,key)=>view.locator(`[data-tg-rd="${key}"]`);
const keys=view=>view.locator('[data-tg-rd]').evaluateAll(els=>els.map(e=>e.dataset.tgRd));
const pinKeys=view=>view.locator('[data-tg-pinrooms] [data-tg-rd]').evaluateAll(els=>els.map(e=>e.dataset.tgRd));
const rpc=(f,name)=>f.writes.filter(w=>w.rpc===name).map(w=>w.body);
// 폰 꾹 누르기: 터치 포인터를 누른 채 0.6초(feed-hold.js 0.5초) 기다렸다 뗀다.
async function hold(page,locator){
 await expect(locator).toBeVisible(); // 첫 그리기 뒤 줄이 다시 그려지는 사이에 재지 않도록(보이는 줄을 잰다)
 const box=await locator.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.evaluate(async({x,y})=>{
  const el=document.elementFromPoint(x,y),o={bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'touch',pointerId:21,isPrimary:true};
  el.dispatchEvent(new PointerEvent('pointerdown',o));await new Promise(r=>setTimeout(r,650));el.dispatchEvent(new PointerEvent('pointerup',o));
 },{x,y});
}

test.describe('마우스 PC',()=>{test.use({hasTouch:false});
test('PC 1440: 오른쪽 클릭 메뉴 맨 위 [고정] → 날짜 줄 위 맨 위 칸에 📌, 아래 날짜 묶음에서 빠지고, 새로고침 뒤에도 그대로, [고정 풀기]로 원래 자리',async({page})=>{
 const f=await fixture(page);
 await openTelegram(page,1440);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 expect(await keys(view)).toEqual([A6,B6,A5,B3]);
 await rd(view,B6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','삭제 이 날 한 줄만']);
 await menu.getByRole('button',{name:'고정',exact:true}).click();
 await expect.poll(()=>rpc(f,'app_feed_room_pin')).toEqual([{p_room_key:'room-b',p_pinned:true}]);
 await expect.poll(()=>pinKeys(view)).toEqual([B6]);
 // 맨 위 칸이 첫 날짜 줄보다 위, 고정 방의 다른 날(10/3)은 아래 날짜 묶음에 다시 나오지 않는다.
 expect(await keys(view)).toEqual([B6,A6,A5]);
 const pinBox=await view.locator('[data-tg-pinrooms]').boundingBox(),dayBox=await view.locator('[data-tg-day]').first().boundingBox();
 expect(pinBox.y+pinBox.height).toBeLessThanOrEqual(dayBox.y+1);
 const prow=rd(view,B6);
 await expect(prow.locator('[data-tg-pinned] svg')).toHaveCount(1);
 await expect(prow.locator('[data-tg-pinday]')).toHaveText('10. 6.');
 await expect(view.locator('[data-tg-undobar]')).toContainText('고정했어요');
 // 두 번째로 고정한 방은 그 아래(고정한 순서).
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await menu.getByRole('button',{name:'고정',exact:true}).click();
 await expect.poll(()=>pinKeys(view)).toEqual([B6,A6]);
 // 새로고침해도 서버에서 그대로 읽는다.
 await page.reload();await page.waitForFunction(()=>!!window.KPTURouter?.go);await page.evaluate(()=>window.KPTURouter.go('telegram'));
 await expect(page.locator('#telegramView [data-tg-rd]').first()).toBeVisible();
 await expect.poll(()=>pinKeys(view)).toEqual([B6,A6]);
 expect(await keys(view)).toEqual([B6,A6]);
 await rd(view,B6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button').first()).toHaveText('고정 풀기');
 await menu.getByRole('button',{name:'고정 풀기'}).click();
 await expect.poll(()=>pinKeys(view)).toEqual([A6]);
 expect(await keys(view)).toEqual([A6,B6,B3]);
 // 되돌리기 줄로 다시 고정된다.
 await view.locator('[data-tg-undobar] [data-tg-undo]').click();
 await expect.poll(()=>pinKeys(view)).toEqual([A6,B6]);
 expect(f.errors).toEqual([]);
});

test('PC: 불러온 기간 밖의 고정 방은 그 방의 가장 최근 날 한 줄로 맨 위에, 보관하면 고정에서 빠진다',async({page})=>{
 const f=await fixture(page,{extra:[oldRoom],rooms:[{room_key:'room-z',room_label:'가상 옛 모임',pinned_at:'2026-10-01T00:00:00Z'},{room_key:'room-a',room_label:'가상지부 단톡',pinned_at:'2026-10-02T00:00:00Z'}]});
 await openTelegram(page,1440);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await expect.poll(()=>pinKeys(view)).toEqual([Z,A6]);
 await expect(rd(view,Z).locator('[data-tg-pinday]')).toHaveText('9. 15.');
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await menu.getByRole('button',{name:'보관',exact:true}).click();
 await expect.poll(()=>rpc(f,'app_feed_room_pin')).toEqual([{p_room_key:'room-a',p_pinned:false}]);
 await expect.poll(()=>pinKeys(view)).toEqual([Z]);
 expect(await keys(view)).toEqual([Z,'-1001234567|2026-10-06',B6,B3]);
 // 고정 방 줄을 누르면 그 날 상세가 열린다.
 await rd(view,Z).locator('[data-tg-rdopen]').click();
 await expect(page.locator('#tgDetail [data-tg-detail]')).toHaveAttribute('data-tg-detail',Z);
 expect(f.errors).toEqual([]);
});

test('DB 적용 전(고정 칸 없음): 메뉴에 [고정]이 없고 목록은 그대로',async({page})=>{
 const f=await fixture(page,{roomPins:false});
 await openTelegram(page,1440);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 expect(await keys(view)).toEqual([A6,B6,A5,B3]);
 await expect(view.locator('.feed-chiprow .feed-chip')).toHaveText(['전체','가상 업무','+ 폴더','보관함 1']);
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['폴더로','보관','삭제 이 날 한 줄만']);
 await expect(view.locator('[data-tg-pinrooms]')).toHaveCount(0);
 expect(rpc(f,'app_feed_room_pin')).toEqual([]);
 expect(f.errors).toEqual([]);
});
});

for(const width of [412,884])test.describe(`폰 ${width}`,()=>{test.use({hasTouch:true});
test(`폰 ${width}: 꾹 누르기 [고정] → 맨 위 칸, 폴더를 선택하면 그 폴더의 고정 방만 위에, [고정 풀기]`,async({page})=>{
 const f=await fixture(page,{width});
 await openTelegram(page,width);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await hold(page,rd(view,A6).locator('.feed-rl'));
 await expect(menu).toBeVisible();
 await expect(menu.locator('button').first()).toHaveText('고정');
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6]);
 await hold(page,rd(view,B6).locator('.feed-rl'));
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6,B6]);
 // 폴더 '가상 업무'에는 room-b만 있다.
 await view.locator('.feed-chiprow').getByRole('button',{name:'가상 업무'}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([B6]);
 expect(await keys(view)).toEqual([B6]);
 await view.locator('.feed-chiprow [data-tg-folder=""]').tap();
 await hold(page,rd(view,A6).locator('.feed-rl'));
 await menu.getByRole('button',{name:'고정 풀기'}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([B6]);
 expect(await keys(view)).toEqual([B6,A6,A5]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(rpc(f,'app_feed_room_pin')).toEqual([{p_room_key:'room-a',p_pinned:true},{p_room_key:'room-b',p_pinned:true},{p_room_key:'room-a',p_pinned:false}]);
 expect(f.errors).toEqual([]);
});
// STAB-메뉴닫힘(흔들림 묶음 B, main 실행 50621599979 tg-room-pin 884 [고정] 누르기 30초 초과): 첫 [고정]의 서버 답이 늦게 와
// 다음 꾹 누르기 메뉴가 열린 뒤 목록을 다시 그리면, 공용 keepMenus가 새로 그린 숨은 ⋯(펼침 표시 전이라 안 그려짐)를 '안 보임'으로 보고
// 메뉴를 닫았다. 답을 메뉴가 열린 뒤로 붙잡아 같은 차례를 만든다(시간이 아니라 순서로): 다시 그린 뒤에도 메뉴가 같은 자리에 남고 [고정]이 된다.
test(`폰 ${width}: [고정] 답이 다음 꾹 누르기 메뉴가 열린 뒤 와서 목록을 다시 그려도 메뉴는 그대로`,async({page})=>{
 const f=await fixture(page,{width});
 let release;const gate=new Promise(r=>{release=r});let held=0;
 await page.route(u=>u.pathname==='/rest/v1/rpc/app_feed_room_pin',async r=>{if(held++===0)await gate;await r.fallback();});
 await openTelegram(page,width);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await hold(page,rd(view,A6).locator('.feed-rl'));
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6]); // 화면은 곧바로(서버 답 전)
 await hold(page,rd(view,B6).locator('.feed-rl'));
 await expect(menu).toBeVisible();
 const at=await menu.boundingBox();
 // 목록 줄에 표시를 달고 답을 놓는다 → 표시가 사라짐 = 다시 그렸음.
 await rd(view,B6).evaluate(el=>{el.dataset.before='1';});
 release();
 await expect(view.locator('[data-tg-rd][data-before]')).toHaveCount(0);
 await expect(menu).toBeVisible();
 expect(await menu.boundingBox()).toEqual(at);
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6,B6]);
 expect(rpc(f,'app_feed_room_pin')).toEqual([{p_room_key:'room-a',p_pinned:true},{p_room_key:'room-b',p_pinned:true}]);
 expect(f.errors).toEqual([]);
});
});

// 이슈 3383(12/23): 고정은 화면부터 바꾸고 서버 답이 오면 한 번 더 그린다. 그 답이 다른 줄을 꾹 누르는 사이에 오면 누르던 줄이 새 줄로 바뀌어 손을 떼도 메뉴가 열리지 않았다.
// 답을 붙들었다가 누르는 도중에 풀고, 진짜 손가락(브라우저 터치)으로 누른다.
test.describe('꾹 누르는 사이',()=>{test.use({hasTouch:true,isMobile:true});
const finger=async page=>{const cdp=await page.context().newCDPSession(page);return (type,at)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:at?[at]:[]});};
const spot=async locator=>{await expect(locator).toBeVisible();const b=await locator.boundingBox();return {x:Math.round(b.x+b.width/2),y:Math.round(b.y+b.height/2)};};
test('폰 412: 앞 고정의 서버 답이 다른 줄을 꾹 누르는 사이에 와도 누르던 줄이 그대로고, 손을 떼면 메뉴가 열린다',async({page})=>{
 const f=await fixture(page,{width:412});
 let answer=()=>{},asked=0;const held=new Promise(done=>{answer=done;});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_feed_room_pin',async r=>{asked++;await held;return r.fallback();});
 await openTelegram(page,412);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu'),touch=await finger(page);
 await hold(page,rd(view,A6).locator('.feed-rl'));
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6]);
 await expect.poll(()=>asked).toBe(1);
 await expect(menu).toBeHidden();
 await rd(view,B6).evaluate(el=>{window.__pressed=el;});
 const at=await spot(rd(view,B6).locator('.feed-rl'));
 const answered=page.waitForResponse(r=>r.url().includes('/rpc/app_feed_room_pin'));
 await touch('touchStart',at);
 answer();await answered;
 await page.waitForTimeout(700); // 꾹 누르기 시간(0.5초)이 지나게 누르고 있는다
 expect(await page.evaluate(()=>window.__pressed.isConnected),'누르던 줄').toBe(true);
 await touch('touchEnd');
 await expect(menu).toBeVisible();
 await menu.getByRole('button',{name:'고정',exact:true}).tap();
 await expect.poll(()=>pinKeys(view)).toEqual([A6,B6]);
 expect(f.errors).toEqual([]);
});
test('폰 412: 화면이 바빠 꾹 누르기 시각이 늦게 와도 0.5초 넘게 눌렀다 떼면 메뉴가 열린다',async({page})=>{
 const f=await fixture(page,{width:412});
 await openTelegram(page,412);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await expect(rd(view,A6)).toBeVisible();
 // 누른 뒤 0.7초 동안 화면이 멈춰, 꾹 누르기 예약보다 손을 뗀 이벤트가 먼저 처리되는 차례.
 await rd(view,A6).locator('.feed-rl').evaluate(el=>{
  const b=el.getBoundingClientRect(),o={bubbles:true,cancelable:true,clientX:b.x+b.width/2,clientY:b.y+b.height/2,pointerType:'touch',pointerId:21,isPrimary:true};
  el.dispatchEvent(new PointerEvent('pointerdown',o));const until=performance.now()+700;while(performance.now()<until);el.dispatchEvent(new PointerEvent('pointerup',o));
 });
 await expect(menu).toBeVisible();
 expect(f.errors).toEqual([]);
});
test('폰 412: 손 뗌·취소 신호가 둘 다 오지 않아도, 다른 화면에 갔다 오면 미룬 그리기가 된다',async({page})=>{
 const f=await fixture(page,{width:412});
 await openTelegram(page,412);
 const view=page.locator('#telegramView');
 await rd(view,B6).locator('.feed-rl').evaluate(el=>{window.__old=el;const b=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:b.x+20,clientY:b.y+8,pointerType:'touch',pointerId:31,isPrimary:true}));});
 await page.evaluate(()=>{window.KPTURouter.go('home');window.KPTURouter.go('telegram');});
 await expect.poll(()=>page.evaluate(()=>window.__old.isConnected),'다시 그려졌는가').toBe(false);
 await expect(rd(view,B6)).toBeVisible();
 expect(f.errors).toEqual([]);
});
});
