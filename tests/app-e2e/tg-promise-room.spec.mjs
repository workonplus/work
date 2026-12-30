// 요청 #5420(2026-12-30 사용자 결정, docs/design/tg-ai-off.md): 약속은 계속 뽑고, AI와 이야기하는 방은 방 메뉴 [AI 방으로]로 뺀다.
// 잊지 말기 '기다리는 것' 줄을 누르면 약속이 나온 그 방·그 날의 대화가 열린다(새 줄 = 원문, 옛 줄 = 그 소식). 서버는 흉내, 방·사람·내용은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows,T} from './helpers/tg-room-day-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {noAhead} from './helpers/no-ahead.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,HEX='0123456789abcdef0123456789abcdef';
const msg=(room,id,day,body)=>({room_key:room,room_label:room==='room-old'?'지난달 가상 방':'새 가상 방',message_id:id,sent_at:`${day}T01:00:00Z`,day,sender_key:null,body});
const wait=(n,o)=>({id:U(n),origin:'telegram',who_name:'가상 위원장',what:`가상 자료 ${n} 보내 주기`,due_day:null,said_day:'2026-10-01',status:'waiting',remind_at:null,created_at:'2026-10-01T01:00:00Z',...o});
async function fixture(page,{width=1280,roomAi=2,rooms=[],waits=[]}={}){
 await page.setViewportSize({width,height:860});await noAhead(page);
 const errors=[],calls=[],writes=[],items=telegramRows();items.find(x=>x.id===T.a1).source_ref=`tg:${HEX}:1`;
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 await openHome(page,{beforeLoad:async()=>{
  for(const path of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items,calls,writes,rooms,roomPins:true,roomAi,seen:[],archive:[msg('room-new',11,'2026-10-06','가상 자료 1 금요일까지 보내 드릴게요'),msg('room-old',5,'2026-09-02','한 달 전 가상 약속 글')]});
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items'&&u.searchParams.has('source_ref'),r=>{const ref=new URL(r.request().url()).searchParams.get('source_ref').slice(3);return r.fulfill({json:items.filter(x=>x.source_ref===ref).map(x=>({id:x.id,room_key:x.room_key,day:x.day}))});});
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_waiting_items',r=>r.fulfill({json:waits}));
 }});
 return {errors,calls,writes,view:page.locator('#telegramView')};
}

test('방 메뉴 [AI 방으로]: 서버가 받으면 빠진 줄 수를 알리고 [AI 방에서 빼기]로 바뀐다. 원문 줄은 그대로 보인다',async({page})=>{
 const {errors,writes,view:v}=await fixture(page);await clickView(page,'telegram');
 const r=v.locator('[data-tg-rd="room-new|2026-10-06"]'),menu=page.locator('#tgRowMenu');
 await r.locator('.feed-rl').click({button:'right'});
 await expect(menu.locator('button')).toHaveText(['고정','폴더로','보관','AI 방으로 약속을 찾지 않음']);
 await menu.locator('[data-tg-ract="ai"]').click();
 await expect(page.locator('.kptu-notice')).toContainText('AI 방으로 정했어요 · 기다리는 것 2줄도 뺐어요');
 await expect(r).toBeVisible();
 await r.locator('.feed-rl').click({button:'right'});
 await menu.getByRole('button',{name:'AI 방에서 빼기',exact:true}).click();
 await expect(page.locator('.kptu-notice')).toContainText('AI 방에서 뺐어요');
 expect(writes.filter(w=>w.rpc==='app_feed_room_ai').map(w=>w.body)).toEqual([{p_room_key:'room-new',p_on:true},{p_room_key:'room-new',p_on:false}]);
 expect(errors).toEqual([]);
});

test('DB 적용 전(칸 없음)이면 [AI 방으로]가 없다',async({page})=>{
 const {view:v}=await fixture(page,{roomAi:false});await clickView(page,'telegram');
 await v.locator('[data-tg-rd="room-new|2026-10-06"] .feed-rl').click({button:'right'});
 await expect(page.locator('#tgRowMenu button')).toHaveText(['고정','폴더로','보관']);
});

for(const width of [412,1280])test(`${width}px 기다리는 것 줄 → 그 방·그 날: 새 줄은 원문, 옛 줄은 그 소식, 통화 줄은 누르는 줄이 아님. 뒤로가기 한 번이면 목록`,async({page})=>{
 const {errors,view:v}=await fixture(page,{width,waits:[wait(1,{source_ref:'wait:tg:r:room-new:2026-10-06:11'}),wait(2,{source_ref:'wait:tg:r:room-old:2026-09-02:5'}),wait(3,{source_ref:`wait:tg:${HEX}:1`}),wait(4,{source_ref:'wait:call:x:1',origin:'call'}),wait(5,{source_ref:`wait:tg:${HEX}:9`}),wait(6,{source_ref:'wait:tg:r:room-new:2026-10-06:12',due_day:'2026-10-20'})]});
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 const row=n=>page.locator(`#basketView [data-nbx-row="w:${U(n)}"]`),d=v.locator('#tgDetail');
 await expect(row(4)).toBeVisible();await expect(row(4).locator('[data-wait-open]')).toHaveCount(0);
 // 아직 기다리는 중인 줄은 누르는 줄이 되어도 흐린 글자 그대로(옆의 작은 글과 같은 색).
 const pend=row(6),color=l=>l.evaluate(e=>getComputedStyle(e).color);
 expect(await color(pend.locator('[data-wait-open]'))).toBe(await color(pend.locator('.nbx-body')));expect(await color(pend.locator('[data-wait-open]'))).not.toBe(await color(row(1).locator('[data-wait-open]')));
 for(const [n,check] of [[1,()=>expect(d.locator('[data-tg-msg="11"]')).toContainText('보내 드릴게요')],[2,()=>expect(d.locator('[data-tg-msg="5"]')).toContainText('한 달 전')],[3,()=>expect(d.locator(`[data-tg-di="${T.a1}"]`)).toBeVisible()]]){
  await row(n).locator('[data-wait-open]').click();await check();
  await page.goBack();await expect(row(n)).toBeVisible();
 }
 await row(5).locator('[data-wait-open]').click();await expect(page.locator('#basketView')).toContainText('원래 대화를 열지 못했어요');
 expect(errors).toEqual([]);
});
