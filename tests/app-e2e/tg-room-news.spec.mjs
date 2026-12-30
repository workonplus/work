// NEWS-모두에게열기 ③: 텔레그램 방 메뉴 [뉴스방으로]·[뉴스방에서 빼기]. 채널은 [글까지 모으기]·[기사 링크만 모으기]도(이슈 5430). 판정은 서버 함수(app_feed_room_news_set — 텔레그램 허용 작업공간 주인만,
// 그룹·채널만, 1:1·가족 방 거절). 화면은 1:1 방에 단추를 두지 않고, 서버가 거절하면 까닭 한 줄만 보이고 표시를 바꾸지 않는다.
// 방·글은 모두 가상(tg-room-day-server.mjs).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows,F} from './helpers/tg-room-day-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const A6='room-a|2026-10-06',B6='room-b|2026-10-06';

async function fixture(page,{answer,kind='group',width=1440,archive,roomAi=false}){
 await page.setViewportSize({width,height:860});
 const items=telegramRows(),errors=[],writes=[],calls=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 // room-a = 그룹, room-b = 1:1. 뉴스방 표시(news_at)는 서버 칸.
 const rooms=[{room_key:'room-a',room_label:'가상지부 단톡',chat_kind:kind,news_at:null},{room_key:'room-b',room_label:'예시 간부방',chat_kind:'user',news_at:null,folder_id:F.work}];
 await openHome(page,{beforeLoad:async()=>{
  for(const path of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items,writes,folders:[{id:F.work,name:'가상 업무'}],rooms,roomPins:true,archive,roomAi});
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_feed_room_news_set',r=>{
   const b=r.request().postDataJSON();calls.push(b);
   const a=answer(b);
   if(a.error)return r.fulfill({status:400,json:{code:'22023',message:a.error}});
   const row=rooms.find(x=>x.room_key===b.p_room_key);const on=b.p_mode!=='off';row.news_at=on?'2026-10-06T02:00:00Z':null;row.news_mode=on?b.p_mode:null;
   return r.fulfill({json:{ok:true,changed:true,room_key:b.p_room_key,news_at:row.news_at,news_mode:row.news_mode}});
  });
 }});
 return {errors,calls,rooms};
}
async function openTelegram(page){
 await clickView(page,'telegram'); // NAV-파일·읽기합침 D: 내 프로필 메뉴 안 줄
 await expect(page.locator('#telegramView [data-tg-rd]').first()).toBeVisible();
}
// 폰·폴드의 방 줄 메뉴: 꾹 누르기(0.5초).
async function longPress(page,row){
 const {x,y,height}=await laidOutBox(row);
 await page.evaluate(async({x,y})=>{
  const el=document.elementFromPoint(x,y),o={bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'touch',pointerId:21,isPrimary:true};
  el.dispatchEvent(new PointerEvent('pointerdown',o));await new Promise(r=>setTimeout(r,650));el.dispatchEvent(new PointerEvent('pointerup',o));
 },{x:x+20,y:y+height/2});
}
const rd=(view,key)=>view.locator(`[data-tg-rd="${key}"]`);
const note=page=>page.locator('.kptu-notice'); // 결과는 공용 작은 알림(목록 맨 아래 상태 줄이 아님)

test.describe('마우스 PC',()=>{test.use({hasTouch:false});
test('PC 1440: 그룹 방만 [뉴스방으로], 1:1 방은 단추 없음 · 서버가 받으면 [뉴스방에서 빼기]로 · 다시 누르면 빼기',async({page})=>{
 const f=await fixture(page,{answer:()=>({})});
 await openTelegram(page);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await rd(view,B6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','삭제 이 날 한 줄만']);
 await page.keyboard.press('Escape');
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','뉴스방으로','삭제 이 날 한 줄만']);
 await menu.getByRole('button',{name:'뉴스방으로',exact:true}).click();
 await expect.poll(()=>f.calls).toEqual([{p_room_key:'room-a',p_mode:'links'}]);
 await expect(note(page)).toContainText('뉴스방으로 정했어요');
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','뉴스방에서 빼기','삭제 이 날 한 줄만']); // 그룹은 기사 링크만
 await menu.getByRole('button',{name:'뉴스방에서 빼기',exact:true}).click();
 await expect.poll(()=>f.calls.at(-1)).toEqual({p_room_key:'room-a',p_mode:'off'});
 await expect(note(page)).toContainText('이미 들어간 것은 남아요');
 expect(f.errors).toEqual([]);
});
test('PC 1440: 채널은 뉴스방으로 정한 뒤 같은 메뉴에서 글까지 모으기 ↔ 기사 링크만으로 바꾼다',async({page})=>{
 const f=await fixture(page,{answer:()=>({}),kind:'channel'});
 await openTelegram(page);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 const press=async name=>{await rd(view,A6).locator('.feed-rl').click({button:'right'});await menu.getByRole('button',{name,exact:true}).click();};
 await press('뉴스방으로');await expect(note(page)).toContainText('뉴스방으로 정했어요');
 await press('글까지 모으기');await expect(note(page)).toContainText('이제 올린 글까지 읽을 거리에 들어가요');
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','기사 링크만 모으기','뉴스방에서 빼기','삭제 이 날 한 줄만']);
 await menu.getByRole('button',{name:'기사 링크만 모으기',exact:true}).click();
 await expect.poll(()=>f.calls.map(c=>c.p_mode)).toEqual(['links','posts','links']);
 await expect(note(page)).toContainText('이제 기사 링크만 읽을 거리에 들어가요');
 expect(f.errors).toEqual([]);
});
test('PC 1440: 서버가 거절하면(가족 방) 까닭 한 줄, 표시는 그대로 [뉴스방으로]',async({page})=>{
 const f=await fixture(page,{answer:()=>({error:'TGNEWS_FAMILY'})});
 await openTelegram(page);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await menu.getByRole('button',{name:'뉴스방으로',exact:true}).click();
 await expect(note(page)).toContainText('가족 방은 뉴스방으로 정할 수 없어요.');
 expect(f.rooms.find(r=>r.room_key==='room-a').news_at).toBeNull();
 await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.getByRole('button',{name:'뉴스방으로',exact:true})).toBeVisible();
 expect(f.errors).toEqual([]);
});
});
// 이슈 5430: 결과 글이 목록 맨 아래 상태 줄이라 긴 목록에서 화면 밖에 뜨던 것. 메뉴 차례는 뉴스방 단추 다음이 [AI 방으로].
for(const width of [1280,412,344])test(`${width}: 긴 목록에서 글까지 모으기를 눌러도 결과 알림이 화면 안에 보인다`,async({page})=>{
 const phone=width<761,archive=Array.from({length:40},(_,i)=>({room_key:`far-${i}`,room_label:`가상 방 ${i}`,message_id:1000+i,sent_at:'2026-10-05T22:00:00Z',day:'2026-10-06',sender_key:null,body:'가상 글'}));
 const f=await fixture(page,{answer:()=>({}),kind:'channel',width,archive,roomAi:1});
 await openTelegram(page);
 const view=page.locator('#telegramView'),menu=page.locator('#tgRowMenu');
 const press=async name=>{const row=rd(view,A6).locator('.feed-rl');if(phone)await longPress(page,row);else await row.click({button:'right'});await menu.getByRole('button',{name,exact:true}).click();};
 await press('뉴스방으로');await expect(note(page)).toContainText('뉴스방으로 정했어요');await expect(note(page)).toBeInViewport({ratio:1});
 if(phone)await longPress(page,rd(view,A6).locator('.feed-rl'));else await rd(view,A6).locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','글까지 모으기','뉴스방에서 빼기','AI 방으로 약속을 찾지 않음','삭제 이 날 한 줄만']);
 await expect(menu.locator('button').last()).toBeInViewport({ratio:1});
 await menu.getByRole('button',{name:'글까지 모으기',exact:true}).click();
 await expect(note(page)).toContainText('이제 올린 글까지 읽을 거리에 들어가요');await expect(note(page)).toBeInViewport({ratio:1});
 expect(f.calls.map(c=>c.p_mode)).toEqual(['links','posts']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
