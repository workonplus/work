// 요청 #5420(docs/design/tg-ai-off.md 4절): 새 날 원문의 '아직 안 읽음 · 읽는 중 · 못 읽음 · 읽었는데 비었음'을 가르고, '기다리는 것'에서 약속이 나온 메시지를 바로 보인다.
// 서버는 흉내(helpers/tg-room-day-server.mjs), 방·사람·내용은 모두 지어낸 것이다. 시계는 2026-10-06 10:00(한국).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows} from './helpers/tg-room-day-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {noAhead} from './helpers/no-ahead.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`,WIDTHS=[1280,690,412,344],PC=761;
const MSGS=u=>u.origin===SB&&u.pathname==='/rest/v1/app_tg_archive_messages',LINES=u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_tg_archive_day_lines';
const msg=(room,id,day,time,body)=>({room_key:room,room_label:{'room-new':'새 가상 방','room-a':'가상지부 단톡'}[room]||`가상 방 ${room}`,message_id:id,sent_at:new Date(`${day}T${time}:00+09:00`).toISOString(),day,sender_key:null,body});
const many=(room,from,day,n)=>Array.from({length:n},(_,i)=>msg(room,from+i,day,`${String(9+Math.floor(i/60)).padStart(2,'0')}:${String(i%60).padStart(2,'0')}`,`긴 날 ${i+1}번째 글`));
const rows=()=>[msg('room-new',11,'2026-10-06','08:00','가상 첫 글입니다'),msg('room-new',12,'2026-10-06','08:05','가상 자료 보내 드릴게요'),
 msg('room-a',31,'2026-10-06','09:31','사측에서 목요일 어렵다고 연락 왔습니다'),msg('room-a',32,'2026-10-06','09:50','요약에 없던 가상 약속 글'),...many('room-new',100,'2026-10-04',330)];
const wait=(n,ref)=>({id:U(n),origin:'telegram',who_name:'가상 위원장',what:`가상 자료 ${n} 보내 주기`,due_day:null,said_day:'2026-10-01',status:'waiting',remind_at:null,created_at:'2026-10-01T01:00:00Z',source_ref:ref});
async function fixture(page,{width=1280,archive=rows(),waits=[],roomAi=false,go='telegram'}={}){
 await page.setViewportSize({width,height:800});await noAhead(page);
 const errors=[],calls=[],broken={lines:false,msgs:false};
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 await openHome(page,{beforeLoad:async()=>{
  for(const path of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items:telegramRows(),calls,archive,roomPins:true,roomAi,seen:[]});
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_waiting_items',r=>r.fulfill({json:waits}));
  for(const [at,k] of [[LINES,'lines'],[MSGS,'msgs']])await page.route(at,r=>broken[k]?r.fulfill({status:500,json:{message:'가상 고장'}}):r.fallback());
 }});
 if(go==='telegram')await clickView(page,'telegram');else await page.evaluate(()=>window.KPTURouter.go('basket'));
 const view=page.locator('#telegramView');
 return {errors,calls,broken,archive,view,d:view.locator('#tgDetail'),phone:width<PC};
}
const day=(v,key)=>v.locator(`[data-tg-rd="${key}"] [data-tg-rdopen]`),promise=(page,n)=>page.locator(`#basketView [data-nbx-row="w:${U(n)}"] [data-wait-open]`);
const NONE=/요약 없음|소식 없음/;
// 방별에서 방을 열어 본다(대화는 펼치지 않음).
async function peek(page,v,phone){
 await v.locator('[data-tg-by="room"]').click();await v.locator('[data-tg-roomopen="room-new"]').click();
 await expect(v.locator('[data-tg-rday="room-new|2026-10-06"]')).toContainText('가상 자료 보내 드릴게요');
 if(phone)await page.goBack();
}
// 방 줄 메뉴: PC는 오른쪽 클릭, 폰·폴드는 꾹 누르기(0.5초).
async function openMenu(page,row,phone){
 if(!phone)return row.click({button:'right'});
 const {x,y,height}=await laidOutBox(row);
 await page.evaluate(async({x,y})=>{
  const el=document.elementFromPoint(x,y),o={bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'touch',pointerId:21,isPrimary:true};
  el.dispatchEvent(new PointerEvent('pointerdown',o));await new Promise(r=>setTimeout(r,650));el.dispatchEvent(new PointerEvent('pointerup',o));
 },{x:x+20,y:y+height/2});
}

for(const width of WIDTHS){
 test(`${width}: 방별에서 방을 열어 본 뒤 날짜별·앞뒤 날로 그 방의 새 날을 열면 원문이 나온다`,async({page})=>{
  const {errors,view:v,d,phone}=await fixture(page,{width});
  await peek(page,v,phone);
  await v.locator('[data-tg-by="day"]').click();
  await day(v,'room-new|2026-10-06').click();
  await expect(d.locator('[data-tg-msg]')).toHaveCount(2);
  await d.locator('[data-tg-nav="prev"]').click();await expect(d.locator('[data-tg-msg="100"]')).toBeVisible();
  expect(errors).toEqual([]);
 });

 test(`${width}: 방별에서 방을 열어 본 뒤 기다리는 것으로 그 방의 새 날을 열면 원문이 나온다`,async({page})=>{
  const {errors,view:v,d,phone}=await fixture(page,{width,waits:[wait(1,'wait:tg:r:room-new:2026-10-06:12')]});
  await peek(page,v,phone);
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await promise(page,1).click();
  await expect(d.locator('[data-tg-msg="12"]')).toBeInViewport();
  expect(errors).toEqual([]);
 });

 test(`${width}: 방·날 줄과 원문 읽기가 함께 실패하면 '없음'이라 하지 않고 실패 줄과 [다시], 누르면 약속 글이 나온다`,async({page})=>{
  const {errors,broken,view:v,d}=await fixture(page,{width,go:'basket',waits:[wait(1,'wait:tg:r:room-new:2026-10-06:12')]});
  broken.lines=broken.msgs=true;
  await promise(page,1).click();
  const fail=d.locator('[data-wait-fail]');
  await expect(fail).toContainText('대화를 불러오지 못했어요');await expect(fail.locator('button')).toBeInViewport();
  await expect(d).not.toContainText(NONE);await expect(d.locator('[data-wait]')).toHaveCount(0);
  await fail.locator('button').click();await expect(fail).toHaveCount(1);await expect(d).not.toContainText(NONE);
  broken.lines=broken.msgs=false;await fail.locator('button').click();
  await expect(d.locator('[data-tg-msg="12"]')).toBeInViewport();await expect(fail).toHaveCount(0);
  await page.goBack();await expect(page.locator('#basketView')).toBeVisible();
  expect(errors).toEqual([]);
 });

 test(`${width}: 기다리는 것 → 약속이 나온 메시지가 바로 보인다(긴 날은 그 앞뒤부터, 요약 있는 날은 대화를 펴서)`,async({page})=>{
  const {errors,calls,d}=await fixture(page,{width,go:'basket',waits:[wait(1,'wait:tg:r:room-new:2026-10-04:325'),wait(2,'wait:tg:r:room-a:2026-10-06:32')]});
  await promise(page,1).click();
  const hit=d.locator('[data-tg-msg="325"]');
  await expect(hit).toBeInViewport({ratio:1});await expect(hit).toHaveClass(/is-found/);
  expect(calls.filter(c=>c.fn==='messages')).toHaveLength(2);
  // 앞 대화를 더 읽어도 보던 글은 제자리.
  const older=d.locator('[data-tg-msgs-before]'),first=await d.locator('[data-tg-msg]').first().getAttribute('data-tg-msg');
  await older.scrollIntoViewIfNeeded();const at=d.locator(`[data-tg-msg="${first}"]`),top=(await laidOutBox(at)).y;
  await older.click();await expect.poll(async()=>Number(await d.locator('[data-tg-msg]').first().getAttribute('data-tg-msg'))).toBeLessThan(Number(first));
  expect(Math.abs((await laidOutBox(at)).y-top)).toBeLessThan(3);
  while(await older.count()){const n=await d.locator('[data-tg-msg]').count();await older.click();await expect.poll(()=>d.locator('[data-tg-msg]').count()).not.toBe(n);}
  while(await d.locator('[data-tg-msgs-more]').count()){const n=await d.locator('[data-tg-msg]').count();await d.locator('[data-tg-msgs-more]').click();await expect.poll(()=>d.locator('[data-tg-msg]').count()).not.toBe(n);}
  expect(await d.locator('[data-tg-msg]').evaluateAll(els=>els.map(e=>Number(e.dataset.tgMsg)))).toEqual(Array.from({length:330},(_,i)=>100+i));
  await page.goBack();
  await promise(page,2).click();
  await expect(d.locator('[data-tg-daybox]')).toContainText('교섭이 다음 주 화요일로 미뤄졌다.');
  await expect(d.locator('[data-tg-msg="32"]')).toBeInViewport({ratio:1});await expect(d.locator('[data-tg-whole]')).toHaveText('대화 접기');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
 });

 test(`${width}: 기다리는 것 → 약속이 나온 메시지가 그날에 없으면 그날 처음부터 보인다`,async({page})=>{
  const {errors,d}=await fixture(page,{width,go:'basket',waits:[wait(3,'wait:tg:r:room-new:2026-10-04:999')]});
  await promise(page,3).click();
  await expect(d.locator('[data-tg-msg="100"]')).toBeInViewport();await expect(d.locator('[data-tg-msg]')).toHaveCount(100);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
 });

 test(`${width}: 긴 목록에서 [AI 방으로]를 누르면 알림이 화면 안에 보인다`,async({page})=>{
  const archive=[...rows(),...Array.from({length:40},(_,i)=>msg(`far-${i}`,1000+i,'2026-10-06','07:00','가상 글'))];
  const {errors,view:v,phone}=await fixture(page,{width,archive,roomAi:2}),menu=page.locator('#tgRowMenu');
  await openMenu(page,v.locator('[data-tg-rd="room-new|2026-10-06"] .feed-rl'),phone);
  await menu.locator('[data-tg-ract="ai"]').click();
  const note=page.locator('.kptu-notice');
  await expect(note).toContainText('AI 방으로 정했어요');await expect(note).toContainText('기다리는 것 2줄도 뺐어요');
  await expect(note).toBeInViewport({ratio:1});
  expect(errors).toEqual([]);
 });
}

test('못 읽은 날은 다시 열 때 저절로 다시 읽고, 방별에서 다시 펼쳐도 다시 읽는다',async({page})=>{
 const {errors,broken,view:v,d}=await fixture(page);
 broken.msgs=true;await day(v,'room-new|2026-10-06').click();await expect(d.locator('[data-wait-fail]')).toBeVisible();
 await day(v,'room-a|2026-10-06').click();await expect(d.locator('[data-tg-daybox]')).toBeVisible();
 broken.msgs=false;await day(v,'room-new|2026-10-06').click();await expect(d.locator('[data-tg-msg]')).toHaveCount(2);
 await v.locator('[data-tg-by="room"]').click();await v.locator('[data-tg-roomopen="room-new"]').click();
 const old=d.locator('[data-tg-rday="room-new|2026-10-04"]'),open=old.locator('[data-tg-rexp]');
 broken.msgs=true;await open.click();await expect(old.locator('[data-wait-fail]')).toBeVisible();await open.click();
 broken.msgs=false;await open.click();await expect(old.locator('[data-tg-msg]')).toHaveCount(100);
 expect(errors).toEqual([]);
});

test('다른 기기에서 새 글이 온 뒤 새로 고치면 열려 있는 원문(새 날·[대화 전체]·방별)에 이어진다',async({page})=>{
 const {errors,archive,view:v,d}=await fixture(page),reload=()=>page.evaluate(()=>window.KPTUTelegramFeed.reload());
 await day(v,'room-new|2026-10-06').click();await expect(d.locator('[data-tg-msg]')).toHaveCount(2);
 archive.push(msg('room-new',13,'2026-10-06','09:55','다른 기기에서 온 새 글'));
 await reload();await expect(d.locator('[data-tg-msg="13"]')).toBeVisible();
 await day(v,'room-a|2026-10-06').click();await d.locator('[data-tg-whole]').click();await expect(d.locator('[data-tg-msg]')).toHaveCount(2);
 archive.push(msg('room-a',33,'2026-10-06','09:56','요약 날의 새 글'));
 await reload();await expect(d.locator('[data-tg-msg="33"]')).toBeVisible();await expect(d.locator('[data-tg-msgs-more]')).toHaveCount(0);
 await v.locator('[data-tg-by="room"]').click();await v.locator('[data-tg-roomopen="room-new"]').click();
 const box=d.locator('[data-tg-rday="room-new|2026-10-06"]');await box.locator('[data-tg-rexp]').click();await expect(box.locator('[data-tg-msg]')).toHaveCount(3);
 archive.push(msg('room-new',14,'2026-10-06','09:57','또 온 글'));
 await reload();await expect(box.locator('[data-tg-msg="14"]')).toBeVisible();
 expect(errors).toEqual([]);
});

test('[대화 전체]를 읽는 사이 목록을 새로 읽어도 기다림 줄에 멈추지 않는다',async({page})=>{
 const {errors,view:v,d}=await fixture(page);
 let free;const gate=new Promise(r=>{free=r;});
 await page.route(MSGS,async r=>{await gate;return r.fallback();});
 await day(v,'room-a|2026-10-06').click();await d.locator('[data-tg-whole]').click();
 await page.evaluate(()=>window.KPTUTelegramFeed.reload());await expect(d.locator('[data-tg-daybox]')).toBeVisible();
 free();await expect(d.locator('[data-tg-msg]')).toHaveCount(2);
 expect(errors).toEqual([]);
});

test('소식 원문을 못 읽었으면 [다시]가 있고, 접었다 다시 펴도 다시 읽는다',async({page})=>{
 const {errors,view:v,d}=await fixture(page),raw=d.locator('[data-tg-di]').first();
 let bad=true;await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items'&&u.searchParams.has('id')&&(u.searchParams.get('select')||'').includes('raw_text'),r=>bad?r.fulfill({status:500,json:{message:'가상 고장'}}):r.fallback());
 await day(v,'room-a|2026-10-06').click();await raw.locator('[data-tg-open]').click();
 await expect(raw.locator('[data-wait-fail]')).toContainText('원문을 불러오지 못했어요');
 await raw.locator('[data-tg-open]').click();bad=false;await raw.locator('[data-tg-open]').click();
 await expect(raw.locator('[data-tg-raw]')).toContainText('사측에서 목요일 어렵다고');
 const two=d.locator('[data-tg-di]').nth(1);bad=true;await two.locator('[data-tg-open]').click();await expect(two.locator('[data-wait-fail]')).toBeVisible();
 bad=false;await two.locator('[data-tg-raw-retry]').click();await expect(two.locator('[data-tg-raw]')).toContainText('자료집 초안 올려 주세요');
 expect(errors).toEqual([]);
});

test('소식 읽기가 실패한 날에도 [다시]가 있고, 정말 빈 날은 원문 없음이라고만 한다',async({page})=>{
 const {errors,view:v,d}=await fixture(page);
 let bad=true;await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items'&&u.searchParams.get('day')==='eq.2026-10-06',r=>bad?r.fulfill({status:500,json:{message:'가상 고장'}}):r.fallback());
 await day(v,'room-a|2026-10-06').click();await expect(d.locator('[data-wait-fail]')).toContainText('이 방의 소식을 불러오지 못했어요');
 bad=false;await d.locator('[data-wait-fail] button').click();await expect(d.locator('[data-tg-daybox]')).toContainText('교섭이 다음 주 화요일로 미뤄졌다.');
 await page.evaluate(()=>window.KPTUTelegramFeed.show('room-new','2026-07-01'));
 await expect(d.locator('[data-wait-empty]')).toHaveText('원문 없음 · 원본은 Drive');await expect(d).not.toContainText(NONE);
 expect(errors).toEqual([]);
});
