// 설정 › [텔레그램 방·이름](요청 5420, 2026-12-31 사용자 결정): 텔레그램 소식 메뉴를 없애며 옮긴 뉴스방·AI 방 정하기와 보낸 사람 이름.
// 서버는 흉내(helpers/tg-room-day-server.mjs), 방·사람은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
import {installTgServer,telegramRows} from './helpers/tg-room-day-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',SHOTS=process.env.TG_SHOTS||'';
test.use({hasTouch:true});
const P1='91000000-0000-4000-8000-000000000001',P2='91000000-0000-4000-8000-000000000002',P3='91000000-0000-4000-8000-000000000003';
async function fixture(page,{width,news=null,locked=false,features,longRoom=''}={}){
 await page.setViewportSize({width,height:860});
 const writes=[],errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));page.on('request',r=>{if(/app_tg_/.test(r.url()))asked.push(new URL(r.url()).pathname);});
 const rooms=[{room_key:'-1001',room_label:'가상 채널',chat_kind:'channel',news_at:'2026-10-01T00:00:00Z'},{room_key:'room-a',room_label:'가상지부 단톡',chat_kind:'group'},{room_key:'room-b',room_label:'예시 간부방',chat_kind:'user'}];
 if(longRoom)rooms.push({room_key:'room-l',room_label:longRoom,chat_kind:'group',news_at:'2026-10-01T00:00:00Z',ai_at:'2026-10-01T00:00:00Z'});
 let people=[{id:P1,workspace_id:'w',name:null,auto_name:'가상갑',is_self:false,sender_key:'k1'},{id:P2,workspace_id:'w',name:'손이름',auto_name:null,is_self:false,sender_key:null},{id:P3,workspace_id:'w',name:null,auto_name:null,is_self:false,sender_key:null}];
 let links=[[P1,'room-a','A'],[P2,'room-b','A'],[P3,'room-b','B']].map(([sender_id,room_key,label])=>({workspace_id:'w',room_key,day:'2026-10-06',label,sender_id}));
 await openHome(page,{query:'?view=settings&pane=tgroom',...(features?{features}:{}),beforeLoad:async()=>{
  const on=(path,fn)=>page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+path,fn),list=get=>r=>r.fulfill({json:Number(new URL(r.request().url()).searchParams.get('offset')||0)?[]:get()});
  await installTgServer(page,{items:telegramRows(),writes,rooms,roomAi:2,news});
  await on('app_tg_senders',list(()=>people));await on('app_tg_day_senders',list(()=>links));
  const rpc=(name,run)=>on('rpc/'+name,r=>{const b=r.request().postDataJSON();writes.push({rpc:name,body:b});return r.fulfill({json:{ok:true,changed:true,keyed:true,...run(b)}});});
  await rpc('app_tg_sender_set_name',b=>{const s=people.find(p=>p.id===links.find(l=>l.room_key===b.p_room_key&&l.label===b.p_label).sender_id);s.name=b.p_name||null;return {id:s.id};});
  await rpc('app_tg_sender_set_self',b=>{people.find(p=>p.id===b.p_id).is_self=b.p_self;return {};});
  await rpc('app_tg_sender_merge',b=>{links.forEach(l=>{if(l.sender_id===b.p_from)l.sender_id=b.p_to;});people=people.filter(p=>p.id!==b.p_from);return {};});
  await rpc('app_tg_sender_forget',b=>{links=links.filter(l=>l.sender_id!==b.p_id);people=people.filter(p=>p.id!==b.p_id);return {};});
  if(locked)await page.route(SB+'/rest/v1/rpc/app_lock_read*',r=>r.fulfill({json:{has_pin:true,features:['telegram'],relock:'5m',left:5,blocked_until:null}}));
 }});
 return {writes,errors,asked};
}
const pane=page=>page.locator('#psTgRoomPanel'),press=(loc,width)=>width<761?loc.tap():loc.click();
const pick=(page,name)=>page.locator('button[data-row-item]:visible').filter({hasText:new RegExp('^'+name+'$')});

for(const width of [412,1280])test(`${width}: 방 줄 → [뉴스방으로]·[AI 방으로]와 빼기, 1:1 방에는 뉴스방 없음, 글까지 모으기 없음`,async({page})=>{
 const f=await fixture(page,{width}),row=key=>pane(page).locator(`[data-tgr-room="${key}"]`),notice=page.locator('.kptu-notice');
 await expect(pane(page).locator('[data-tgr-room]')).toHaveCount(3);
 await expect(row('-1001').locator('.sl-sum')).toHaveText('뉴스방');
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-rooms-${width}.png`});
 await press(row('-1001'),width);
 await expect(pick(page,'뉴스방에서 빼기')).toBeVisible();await expect(page.getByRole('button',{name:/글까지/})).toHaveCount(0);
 await press(pick(page,'뉴스방에서 빼기'),width);await expect(row('-1001').locator('.sl-sum')).toHaveText('');
 await press(row('room-a'),width);await press(pick(page,'뉴스방으로'),width);
 await expect(row('room-a').locator('.sl-sum')).toHaveText('뉴스방');await expect(notice).toContainText('뉴스방으로 정했어요');
 await press(row('room-b'),width);await expect(pick(page,'AI 방으로')).toBeVisible();await expect(pick(page,'뉴스방으로')).toHaveCount(0);
 await press(pick(page,'AI 방으로'),width);
 await expect(row('room-b').locator('.sl-sum')).toHaveText('AI 방');await expect(notice).toContainText('기다리는 것 2줄도 뺐어요');
 expect(f.writes.map(w=>w.body)).toEqual([{p_room_key:'-1001',p_mode:'off'},{p_room_key:'room-a',p_mode:'links'},{p_room_key:'room-b',p_on:true}]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.asked.filter(p=>/archive|senders/.test(p))).toEqual([]); // 이름표는 펼 때만 읽는다
 expect(f.errors).toEqual([]);
});

test('412: 서버가 거절하면(가족 방) 까닭을 알리고 표시는 그대로',async({page})=>{
 await fixture(page,{width:412,news:()=>'TGNEWS_FAMILY'});
 const row=pane(page).locator('[data-tgr-room="room-a"]');await row.tap();await pick(page,'뉴스방으로').tap();
 await expect(page.locator('.kptu-notice')).toContainText('가족 방은 뉴스방으로 정할 수 없어요');await expect(row.locator('.sl-sum')).toHaveText('');
});

for(const width of [412,1280])test(`${width}: 보낸 사람 이름 — 이름 없는 사람이 위, 이름 붙이기·나로 표시·합치기·삭제, 뒤로가기는 칸만 닫음`,async({page})=>{
 const f=await fixture(page,{width}),fold=pane(page).locator('[data-tgr-people]'),rows=fold.locator('[data-tgr-person]'),row=id=>fold.locator(`[data-tgr-person="${id}"]`);
 await press(fold.locator('summary'),width);
 await expect(rows).toHaveCount(3);await expect(rows.first()).toContainText('이름 없음');await expect(rows.first()).toContainText('예시 간부방 · 10. 6.');
 await press(row(P3),width);await press(pick(page,'이름 붙이기'),width);
 const name=fold.locator('[data-tgr-name]');await expect(name).toBeFocused();
 await page.goBack();await expect(name).toHaveCount(0);await expect(pane(page)).toBeVisible();
 await press(row(P3),width);await press(pick(page,'이름 붙이기'),width);
 await fold.getByRole('button',{name:'저장',exact:true}).click();await expect(fold.locator('.sl-error')).toHaveText('이름을 적어 주세요.');
 await name.fill('가상을');await name.press('Enter');
 await expect(row(P3)).toContainText('가상을');
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-people-${width}.png`,fullPage:true});
 await press(row(P1),width);await press(pick(page,'나로 표시'),width);await expect(row(P1).locator('.sl-sum')).toHaveText('나');
 await press(row(P3),width);await press(pick(page,'다른 사람과 합치기'),width);
 const go=fold.getByRole('button',{name:'합치기',exact:true});await expect(go).toBeDisabled();await expect(fold).toContainText('합치면 되돌릴 수 없어요');
 await fold.locator('[data-tgr-to]').selectOption(P2);await go.click();await expect(rows).toHaveCount(2);
 await press(row(P2),width);await press(pick(page,'삭제'),width);await expect(page.getByText('이름표를 삭제할까요?')).toBeVisible();
 await page.getByRole('button',{name:'삭제',exact:true}).last().click();await expect(rows).toHaveCount(1);
 expect(f.writes.map(w=>w.rpc.slice(14))).toEqual(['set_name','set_self','merge','forget']);
 expect(f.writes[0].body).toEqual({p_room_key:'room-b',p_day:'2026-10-06',p_label:'B',p_name:'가상을'});expect(f.errors).toEqual([]);
});

test('412: 텔레그램을 잠갔으면 방·사람 이름 대신 잠김 한 줄, 기능이 없는 계정에는 줄이 없다',async({page,context})=>{
 await fixture(page,{width:412,locked:true});
 await expect(pane(page).locator('[data-locked-line]')).toContainText('잠김');await expect(pane(page)).not.toContainText('가상 채널');
 const other=await context.newPage();await fixture(other,{width:412,features:[]});
 await other.evaluate(()=>window.KPTURouter.go('settings'));
 await expect(other.locator('#settingsView [data-st-root] [data-ps-open="push"]')).toBeVisible();await expect(other.locator('#settingsView [data-st-root] [data-ps-open="tgroom"]')).toHaveCount(0);
});

for(const width of [412,1280])test(`${width}: 방 이름이 길어도 '뉴스방 · AI 방' 표시는 다 보이고 이름이 줄어든다`,async({page})=>{
 await fixture(page,{width,longRoom:'가상 이름이 아주 길어서 한 줄에 다 들어가지 않는 예시 단체방 이름 '.repeat(4)});
 const row=pane(page).locator('[data-tgr-room="room-l"]'),sum=row.locator('.sl-sum');
 await expect(sum).toHaveText('뉴스방 · AI 방');
 expect(await sum.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
 expect(await row.locator('.sl-label').evaluate(el=>el.scrollWidth>el.clientWidth)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for(const width of [412,1280])test(`${width}: 이름 붙이기·합치기 칸의 안내와 단추는 줄 글자와 같은 왼쪽에서, 다른 화면에 갔다 오면 칸이 닫혀 있고 뒤로가기는 장만 떠난다`,async({page})=>{
 await fixture(page,{width});
 const fold=pane(page).locator('[data-tgr-people]'),row=id=>fold.locator(`[data-tgr-person="${id}"]`),form=fold.locator('[data-tgr-form]'),view=()=>page.evaluate(()=>[window.KPTURouter.current,window.KPTURouter.sub]);
 await press(fold.locator('summary'),width);
 // 글자·단추가 실제로 시작하는 자리(여백 뺀 왼쪽).
 const left=loc=>loc.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);return Math.round(r.getBoundingClientRect().left)});
 const base=await left(row(P1).locator('.sl-label'));
 const open=async(id,name)=>{await press(row(id),width);await press(pick(page,name),width);await expect(form).toBeVisible();};
 await open(P1,'다른 사람과 합치기');
 expect(Math.abs(await left(form.locator('.sl-note').first())-base)).toBeLessThanOrEqual(1);
 expect(Math.abs(Math.round((await laidOutBox(form.locator('[data-tgr-close]'))).x)-base)).toBeLessThanOrEqual(1);
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-merge-${width}.png`});
 await form.locator('[data-tgr-close]').click();await expect(form).toHaveCount(0);
 await open(P3,'이름 붙이기');
 await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'delegated'}));
 await expect.poll(view).toEqual(['calendar',null]);
 await page.evaluate(()=>window.KPTURouter.go('settings',{source:'delegated',sub:'tgroom'}));
 await expect.poll(view).toEqual(['settings','tgroom']);await expect(row(P3)).toBeVisible();await expect(form).toHaveCount(0);
 await page.goBack();await expect.poll(view).toEqual(['calendar',null]);
 await page.goBack();await expect.poll(view).toEqual(['settings','tgroom']);await expect(form).toHaveCount(0);
});
