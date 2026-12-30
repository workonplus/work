// 요청 #5420(docs/design/tg-ai-off.md): AI 정리가 없는 새 날의 텔레그램 소식 화면 — 방 줄 = 그날 메시지 수·마지막 글 한 줄, 연 방·날 = 수집함 원문(시간 차례).
// 이미 만든 요약이 있는 날은 전과 같다. 서버는 흉내(helpers/tg-room-day-server.mjs), 방·사람·내용은 모두 지어낸 것이다. 시계는 2026-10-06 10:00(한국).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows} from './helpers/tg-room-day-server.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {noAhead} from './helpers/no-ahead.mjs';
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const KEY1='a1b2c3d4e5f60718',KEY2='0f1e2d3c4b5a6978',P1='80000000-0000-4000-8000-0000000000a1',P2='80000000-0000-4000-8000-0000000000a2';
const msg=(room,id,day,time,body,o={})=>({room_key:room,room_label:{'room-new':'새 가상 방','room-b':'예시 간부방','room-a':'가상지부 단톡'}[room],message_id:id,sent_at:new Date(`${day}T${time}:00+09:00`).toISOString(),day,sender_key:KEY1,body,...o});
export function archiveRows(){
 return [
  msg('room-new',11,'2026-10-06','08:00','가상 첫 글입니다'),
  msg('room-new',12,'2026-10-06','08:05','제가 답합니다',{sender_key:KEY2}),
  msg('room-new',13,'2026-10-06','08:10',null,{file_name:'가상_안내문.hwp',file_kind:'doc',drive_file_id:'FAKE_DRIVE_ID_1'}),
  msg('room-new',14,'2026-10-06','08:20','마지막 가상 글 <b>굵게</b>'),
  msg('room-b',21,'2026-10-05','18:00','어제 가상 회의 장소 바뀜'),
  // AI 정리가 이미 있는 날의 원문.
  msg('room-a',31,'2026-10-06','09:31','사측에서 목요일 어렵다고 연락 왔습니다'),
  msg('room-a',32,'2026-10-06','09:50','정리에 없던 가상 글'),
  ...Array.from({length:130},(_,i)=>msg('room-new',100+i,'2026-10-04',`${String(9+Math.floor(i/60)).padStart(2,'0')}:${String(i%60).padStart(2,'0')}`,`긴 날 ${i+1}번째 글`)),
 ];
}
async function fixture(page,{width=1280,archive=archiveRows(),rooms=[]}={}){
 await page.setViewportSize({width,height:860});await noAhead(page);
 const errors=[],calls=[],writes=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 const people=[{id:P1,workspace_id:'w',name:null,auto_name:null,is_self:false,sender_key:KEY1},{id:P2,workspace_id:'w',name:null,auto_name:null,is_self:true,sender_key:KEY2}];
 await openHome(page,{beforeLoad:async()=>{
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_tg_senders',r=>r.fulfill({json:Number(new URL(r.request().url()).searchParams.get('offset')||0)?[]:people}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_tg_day_senders',r=>r.fulfill({json:Number(new URL(r.request().url()).searchParams.get('offset')||0)?[]:[{workspace_id:'w',room_key:'room-new',day:'2026-10-06',label:'A',sender_id:P1},{workspace_id:'w',room_key:'room-new',day:'2026-10-06',label:'B',sender_id:P2}]}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_tg_sender_set_name',r=>{const b=r.request().postDataJSON();writes.push(b);people[0].name=b.p_name;return r.fulfill({json:{ok:true,changed:true,id:P1,name:b.p_name,keyed:true}});});
  await installTgServer(page,{items:telegramRows(),calls,writes,archive,rooms,roomPins:true,seen:[],senderKeys:{[KEY1]:P1,[KEY2]:P2}});
 }});
 await clickView(page,'telegram');
 return {errors,calls,writes,view:page.locator('#telegramView')};
}
const row=(v,key)=>v.locator(`[data-tg-rd="${key}"]`);

for(const width of [1280,412])test(`새 날 ${width}: 방 줄은 메시지 수·마지막 글 한 줄, 열면 원문이 시간 차례(이름표·첨부 이름), AI 요약 자리 없음`,async({page})=>{
 const {errors,calls,view:v}=await fixture(page,{width}),r=row(v,'room-new|2026-10-06');
 await expect(r.locator('.feed-rl')).toHaveText('마지막 가상 글 <b>굵게</b>');
 await expect(r.locator('[data-tg-msgcount]')).toHaveText('메시지 4');
 await expect(r.locator('[data-tg-unseen]')).toHaveCount(0);
 // 요약이 있는 날은 전과 같다.
 await expect(row(v,'room-a|2026-10-06').locator('.feed-rl')).toHaveText('교섭 일정 연기와 자료 요청');
 await expect(row(v,'room-a|2026-10-06').locator('.feed-ft')).toContainText('소식 2');
 expect(calls.filter(c=>c.fn==='messages')).toHaveLength(0);
 await r.locator('[data-tg-rdopen]').click();
 const d=v.locator('#tgDetail'),m=d.locator('[data-tg-msg]');
 await expect(m).toHaveCount(4);
 expect(await m.evaluateAll(els=>els.map(e=>e.dataset.tgMsg))).toEqual(['11','12','13','14']);
 await expect(m.nth(0).locator('.feed-at')).toHaveText('08:00');
 await expect(m.nth(0).locator('.feed-who')).toContainText('A');
 await expect(m.nth(1).locator('.feed-who')).toHaveText('나');
 await expect(m.nth(2).locator('a')).toHaveAttribute('href','https://drive.google.com/file/d/FAKE_DRIVE_ID_1/view');
 await expect(m.nth(2).locator('a')).toHaveText('문서 · 가상_안내문.hwp');
 await expect(m.nth(3).locator('.feed-rt')).toHaveText('마지막 가상 글 <b>굵게</b>');
 await expect(d.locator('[data-tg-daybox]')).toHaveCount(0);
 expect(await d.evaluate(e=>[...e.querySelectorAll('*')].filter(x=>x.getClientRects().length&&x.getBoundingClientRect().right>innerWidth+1&&!x.closest('.a11y-only')).map(x=>x.className||x.tagName))).toEqual([]);
 // 연 방·날만, 한 쪽씩.
 const reads=calls.filter(c=>c.fn==='messages');expect(reads).toHaveLength(1);expect(reads[0].q.day).toBe('eq.2026-10-06');expect(reads[0].q.limit).toBe('100');
 expect(errors).toEqual([]);
});

test('이름 붙이기: 원문 줄의 A에 이름을 붙이면 그 줄이 이름으로 바뀐다',async({page})=>{
 const {errors,writes,view:v}=await fixture(page);
 await row(v,'room-new|2026-10-06').locator('[data-tg-rdopen]').click();
 const d=v.locator('#tgDetail');
 await d.locator('[data-tg-name-open="A"]').click();
 await d.locator('[data-tg-sbox-input]').fill('가상 위원장');await d.locator('[data-tg-sbox-save]').click();
 await expect(d.locator('[data-tg-msg="11"] .feed-who')).toHaveText('가상 위원장');
 expect(writes.find(w=>w.p_name)).toEqual({p_room_key:'room-new',p_day:'2026-10-06',p_label:'A',p_name:'가상 위원장'});
 expect(errors).toEqual([]);
});

test('긴 날은 100개씩 이어 받고, 요약이 있는 날은 [대화 전체]를 누를 때만 원문을 받는다',async({page})=>{
 const {errors,calls,view:v}=await fixture(page),d=v.locator('#tgDetail');
 await row(v,'room-new|2026-10-04').locator('[data-tg-rdopen]').click();
 await expect(d.locator('[data-tg-msg]')).toHaveCount(100);
 await d.locator('[data-tg-msgs-more]').click();
 await expect(d.locator('[data-tg-msg]')).toHaveCount(130);await expect(d.locator('[data-tg-msgs-more]')).toHaveCount(0);
 await row(v,'room-a|2026-10-06').locator('[data-tg-rdopen]').click();
 await expect(d.locator('[data-tg-daybox]')).toContainText('교섭이 다음 주 화요일로 미뤄졌다.');
 const before=calls.filter(c=>c.fn==='messages').length;
 await d.locator('[data-tg-whole]').click();
 await expect(d.locator('[data-tg-msg="32"]')).toContainText('정리에 없던 가상 글');
 expect(calls.filter(c=>c.fn==='messages').length).toBe(before+1);
 await d.locator('[data-tg-whole]').click();await expect(d.locator('[data-tg-msg]')).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('방별: 새 날은 마지막 글과 [대화 n], 누르면 원문 · 방 안 찾기는 원문도 찾아 그 자리로',async({page})=>{
 const {errors,calls,view:v}=await fixture(page),d=v.locator('#tgDetail');
 await v.locator('[data-tg-by="room"]').click();
 await v.locator('[data-tg-roomopen="room-new"]').click();
 const box=d.locator('[data-tg-rday="room-new|2026-10-06"]');
 await expect(box.locator('[data-tg-rexp]')).toHaveText('대화 4');await expect(box).toContainText('마지막 가상 글');
 expect(calls.filter(c=>c.fn==='messages')).toHaveLength(0);
 await box.locator('[data-tg-rexp]').click();await expect(box.locator('[data-tg-msg]')).toHaveCount(4);
 await box.locator('[data-tg-rexp]').click();await expect(box.locator('[data-tg-msg]')).toHaveCount(0);
 const find=await screenFind(page);
 await find.fill('125번째');await find.press('Enter');
 await expect(d.locator('[data-tg-found-go]')).toHaveCount(1);
 await d.locator('[data-tg-found-go]').click();
 await expect(d.locator('[data-tg-msg="224"]')).toBeInViewport();
 await expect(d.locator('[data-tg-msg="224"]')).toHaveClass(/is-found/);
 expect(errors).toEqual([]);
});

test('방 메뉴: 새 날 줄은 고정·폴더로·보관만(지울 정리가 없어 삭제 없음), 수집함에만 있는 방도 보관된다',async({page})=>{
 const {errors,writes,view:v}=await fixture(page),r=row(v,'room-new|2026-10-06');
 await r.click({button:'right'});
 const m=page.locator('#tgRowMenu');
 await expect(m.locator('[data-tg-ract="archive"]')).toBeVisible();await expect(m.locator('[data-tg-ract="trash"]')).toHaveCount(0);
 await m.locator('[data-tg-ract="archive"]').click();
 await expect(r).toHaveCount(0);
 expect(writes.find(w=>w.rpc==='app_feed_room_set').body).toEqual({p_room_key:'room-new',p_folder:null,p_archived:true});
 expect(errors).toEqual([]);
});

test('DB 적용 전(함수 없음): 화면은 전처럼 이미 만든 요약만 보이고 오류가 없다',async({page})=>{
 const {errors,view:v}=await fixture(page,{archive:null});
 await expect(v.locator('[data-tg-rd]')).toHaveCount(5);
 await row(v,'room-a|2026-10-06').locator('[data-tg-rdopen]').click();
 await expect(v.locator('#tgDetail [data-tg-daybox]')).toBeVisible();await expect(v.locator('[data-tg-whole]')).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('쉬는 틈에 미리 열 때는 최근 3일 줄만 받고, 들어오면 첫 창의 나머지 날을 아래에 잇는다(원문은 받지 않음)',async({page})=>{
 const calls=[];await page.setViewportSize({width:1280,height:860});await noAhead(page);
 const old={room_key:'room-new',room_label:'새 가상 방',message_id:5,sent_at:'2026-09-28T03:00:00Z',day:'2026-09-28',sender_key:null,body:'여드레 앞 글'};
 await openHome(page,{beforeLoad:async()=>{
  for(const path of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,r=>r.fulfill({json:[]}));
  await installTgServer(page,{items:telegramRows(),calls,archive:[...archiveRows(),old]});
 }});
 await page.evaluate(async()=>{
  const {makeTurns}=await import('/app/read-turns.mjs'),none=()=>{},t=makeTurns({send:none,quiet:none,keyOf:none,epoch:none,RuntimeError:Error});
  t.ahead('telegram');await window.KPTUViewLoader.ahead.load('telegram');t.ahead(null);
 });
 const asked=()=>calls.filter(c=>c.fn==='archive').map(c=>[c.p_from,c.p_to]);
 expect(asked()).toEqual([['2026-10-04','2026-10-06']]);
 await clickView(page,'telegram');const v=page.locator('#telegramView');
 await expect(row(v,'room-new|2026-09-28').locator('.feed-rl')).toHaveText('여드레 앞 글');
 expect(asked().slice(1)).toEqual([['2026-09-27','2026-10-03'],['2026-09-23','2026-09-26']]);
 expect(calls.filter(c=>c.fn==='messages')).toHaveLength(0);
});

// 재발 방지 점검 RC5-09·RC5-10: 못 읽은 것을 '없음'처럼 보이지 않는다.
for(const width of [1280,412])test(`방·날 줄 읽기 실패 ${width}: 요약 줄은 그대로 두고 실패 줄과 [다시], 누르면 새 날이 나온다(날짜별·방별·방 상세)`,async({page})=>{
 const {errors,view:v}=await fixture(page,{width}),fail=v.locator('#tgList [data-wait-fail]');
 await expect(row(v,'room-new|2026-10-06')).toHaveCount(1);await expect(fail).toHaveCount(0);
 let broken=true;const ARCH=u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_tg_archive_day_lines';
 await page.route(ARCH,r=>broken?r.fulfill({status:500,json:{message:'가상 고장'}}):r.fallback());
 await page.reload();
 await expect(fail).toContainText('일부 날의 대화를 불러오지 못했어요');
 await expect(row(v,'room-a|2026-10-06')).toHaveCount(1);await expect(row(v,'room-new|2026-10-06')).toHaveCount(0);
 await v.locator('[data-tg-by="room"]').click();await expect(fail).toHaveCount(1);
 await v.locator('[data-tg-roomopen="room-a"]').click();
 await expect(v.locator('#tgDetail [data-tg-roomdetail] [data-wait-fail]')).toHaveCount(1);
 // 다시 눌러도 실패면 줄이 남고, 읽히면 사라지며 새 날이 채워진다.
 // 읽은 뒤 상세를 몇 번 다시 그리므로 그 순간의 단추에 바로 누름을 보낸다.
 const retry=v.locator('#tgDetail [data-tg-retry]');await expect(retry).toBeInViewport();
 const again=page.waitForResponse(r=>ARCH(new URL(r.url())));await retry.dispatchEvent('click');await again;
 await expect(retry).toBeVisible();
 broken=false;await retry.dispatchEvent('click');
 await expect(v.locator('[data-wait-fail]')).toHaveCount(0);
 if(width===412)await page.goBack();
 await v.locator('[data-tg-by="day"]').click();
 await expect(row(v,'room-new|2026-10-06')).toHaveCount(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(errors).toEqual([]);
});

for(const width of [1280,412])test(`보관함 ${width}: 방을 열고 뒤로가기는 보관함, 한 번 더는 소식 목록(들어오기 전에 고른 방이 다시 열리지 않음)`,async({page})=>{
 const rooms=['room-new','room-b'].map(k=>({room_key:k,room_label:{'room-new':'새 가상 방','room-b':'예시 간부방'}[k],folder_id:null,archived_at:'2026-10-06T00:00:00Z'}));
 const {errors,view:v}=await fixture(page,{width,rooms}),title=v.locator('.feed-head-title').first(),d=v.locator('#tgDetail');
 if(width===1280){await row(v,'room-a|2026-10-06').locator('[data-tg-rdopen]').click();await expect(d.locator('[data-tg-daybox]')).toBeVisible();}
 await v.locator('[data-tg-shelf="archive"]').click();await expect(title).toHaveText('보관함 2');
 await v.locator('[data-tg-arow="room-new"] .feed-rdb').click();await expect(d.locator('[data-tg-msg]')).toHaveCount(4);
 if(width===1280){await v.locator('[data-tg-arow="room-b"] .feed-rdb').click();await expect(d.locator('[data-tg-msg="21"], [data-tg-daybox]').first()).toBeVisible();await page.goBack();await expect(d.locator('[data-tg-msg]')).toHaveCount(4);}
 await page.goBack();
 await expect(title).toHaveText('보관함 2');await expect(v.locator('[data-tg-archive]')).toBeVisible();
 await expect(d.locator('[data-tg-msg], [data-tg-daybox]')).toHaveCount(0);
 await page.goBack();
 await expect(v.locator('[data-tg-shelf="archive"]')).toBeVisible();await expect(v.locator('[data-tg-archive]')).toHaveCount(0);
 expect(errors).toEqual([]);
});
