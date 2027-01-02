// 전체 찾기의 '텔레그램' 묶음(요청 5557, docs/design/tg-search-d1.md 7절): 글·첨부·문서 속 글자. 찾기 Worker는 흉내이고 방·사람·글은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {laidOutBox} from './helpers/laid-out.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',FIND='https://find.bokdoong.com',SHOTS=process.env.TG_SHOTS||'';
test.use({hasTouch:true});
const item=(id,o)=>({id:String(id),room:'가상지부 간부방',room_key:'-1001234567890',message:Number(id),at:'2026-12-28T05:05:00Z',who:'가상 사람',hit:'text',how:'exact',text:'다음 주 화요일 간담회 자료 공유드립니다',marks:[[9,12]],...o});
const ITEMS=[item(11),item(12,{room:'홍길동 1대1',room_key:'12345',text:'간담회 끝나고 전화 주세요',marks:[[0,3]],at:'2026-12-20T05:05:00Z'}),
 item(13,{hit:'doc',file:'가상 계획.hwp',file_kind:'doc',text:'…3월 간담회 진행 순서…',marks:[[4,7]],at:'2026-12-10T05:05:00Z'}),item(14,{how:'also',text:'오늘 면담은 세 시로 옮겼습니다',marks:[[3,5]]}),item(15,{how:'typo',text:'간당회 순서지',marks:[[0,3]]})];
const NOTE={kind:'note',source:'note',id:'10000000-0000-4000-8000-000000000001',title:'간담회 노트',matched_in:'title',snippet:null,occurred_at:'2026-10-01T00:00:00Z',day:null,state:null};
const talk=(from,to)=>Array.from({length:to-from+1},(_,i)=>from+i).map(n=>({id:String(n+100),message:n,room:'홍길동 1대1',room_key:'12345',at:new Date(Date.parse('2026-12-20T05:00:00Z')+n*60000).toISOString(),who:n%2?'홍길동':'나',text:n===20?'간담회 끝나고 전화 주세요':`대화 ${n}`,...(n===21?{file:'',file_kind:'photo',file_id:'file_id_photo_1'}:{})}));
async function fixture(page,{width,features=OPERATOR_MENU_FEATURES,lock=[],answer=null,query='',summary=[]}={}){
 await page.setViewportSize({width,height:860});
 const calls=[],errors=[],asked=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{features,query,beforeLoad:async()=>{
  await page.route(SB+'/functions/v1/ai-assist',r=>r.fulfill({json:{words:[],from:'',to:''}}));
  if(lock.length)await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_lock_read',r=>r.fulfill({json:{has_pin:true,features:lock,relock:'5m',left:5,blocked_until:null}}));
  await page.route(SB+'/rest/v1/rpc/app_search_records',r=>{const b=r.request().postDataJSON();asked.push(`${b.p_kind||'all'}:${b.p_query}`);return r.fulfill({json:{words:b.p_query.split(' '),groups:(b.p_kind?[b.p_kind]:b.p_kinds).map(kind=>{const items=kind==='note'?[NOTE]:kind==='telegram'?summary:[];return {kind,total:items.length,capped:false,offset:0,items}})}});});
  await page.route(u=>u.origin===FIND,async r=>{
   const q=r.request(),head={'access-control-allow-origin':'*','access-control-allow-headers':'*'};
   if(q.method()==='OPTIONS')return r.fulfill({status:204,headers:head});
   const path=new URL(q.url()).pathname,body=q.postDataJSON();calls.push({url:q.url(),path,body,auth:q.headers().authorization});
   const own=answer&&await answer(path,body);if(own==='abort')return r.abort();if(own)return r.fulfill({headers:head,...own});
   if(path==='/around')return r.fulfill({headers:head,json:body.dir==='older'?{ok:true,room:'홍길동 1대1',older:false,newer:true,items:talk(1,9)}:body.dir==='newer'?{ok:true,room:'홍길동 1대1',older:true,newer:false,items:talk(31,35)}:{ok:true,room:'홍길동 1대1',older:true,newer:true,items:talk(10,30).map(m=>m.message===20?{...m,id:'12'}:m)}});
   return r.fulfill({headers:head,json:{ok:true,items:ITEMS,total:5,more:false}});
  });
 }});
 return {calls,errors,asked};
}
async function find(page,width,text){
 if(width>760){const top=page.locator('#gsTopInput');await top.click();await top.fill(text);return page.locator('#gsPanel');}
 await page.locator('#homeView [data-journal-find]').click();await page.locator('#gsHeadInput').fill(text);return page.locator('#searchView .gs-view-body');
}
const group=box=>box.locator('[data-gs-group="tg_message"]'),press=(loc,width)=>width<761?loc.tap():loc.click();

for(const width of [412,690,1280])test(`${width}: 텔레그램 묶음 — 모두 보기, 메시지 주소가 있으면 텔레그램으로, 없으면 앞뒤 대화 창, 뒤로 한 번이면 찾기`,async({page,context})=>{
 const f=await fixture(page,{width});
 await context.route('https://t.me/**',r=>r.fulfill({contentType:'text/html',body:'tg'}));
 const box=await find(page,width,'간담회');
 await expect(group(box).locator('.gs-band-name')).toHaveText('텔레그램');await expect(group(box).locator('.gs-band-count')).toHaveText('5');
 const rows=group(box).locator('.gs-row');
 await expect(rows).toHaveCount(3);await expect(rows.locator('mark')).toHaveText(['간담회','간담회','간담회']);await expect(rows.nth(2)).toContainText('가상 계획.hwp 안 글자 · ');
 expect(f.calls).toHaveLength(1);expect(f.calls[0]).toMatchObject({path:'/find',url:FIND+'/find',body:{query:'간담회',limit:60}});expect(f.calls[0].auth).toMatch(/^Bearer .+/);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-find-${width}.png`});
 const [tab]=await Promise.all([context.waitForEvent('page'),press(rows.first(),width)]);
 expect(tab.url()).toBe('https://t.me/c/1234567890/11');await tab.close();
 await expect(rows).toHaveCount(3);
 // 모두 보기: 정확한 것 → 비슷한 말 → 비슷한 글자 차례 그대로(날짜로 다시 세우지 않는다). 다시 묻지 않는다.
 await press(group(box).locator('.gs-more'),width);
 const view=page.locator('#searchView'),all=group(view).locator('.gs-row');
 await expect(all).toHaveCount(5);await expect(all.nth(3)).toContainText('비슷한 말');await expect(all.nth(4)).toContainText('비슷한 글자');await expect(all.nth(4).locator('mark')).toHaveText('간당회');
 expect(f.calls.filter(c=>c.path==='/find')).toHaveLength(1);
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-find-all-${width}.png`});
 await press(all.nth(1),width);
 const win=page.locator('#gsTgTalk');await expect(win.locator('h2')).toHaveText('홍길동 1대1');
 await expect(win.locator('.is-found')).toHaveText(/간담회 끝나고 전화 주세요/);await expect(win.locator('.is-found')).toBeInViewport();
 await expect(win.locator('.gs-talk-file')).toHaveText('사진');
 if(SHOTS)await page.screenshot({path:`${SHOTS}tg-talk-${width}.png`});
 // 앞을 더 붙여도 보던 줄이 제자리.
 const body=win.locator('.sfm-body');await body.evaluate(n=>{n.scrollTop=0;});
 const first=win.locator('.gs-talk-line',{hasText:/대화 10$/}),y0=(await laidOutBox(first)).y;
 await press(win.getByRole('button',{name:'앞 대화 더 보기'}),width);await expect(win.locator('.gs-talk-line')).toHaveCount(30);
 expect(Math.abs((await laidOutBox(first)).y-y0)).toBeLessThan(40);await expect(win.getByRole('button',{name:'앞 대화 더 보기'})).toHaveCount(0);
 await win.getByRole('button',{name:'뒤 대화 더 보기'}).scrollIntoViewIfNeeded();await press(win.getByRole('button',{name:'뒤 대화 더 보기'}),width);await expect(win.locator('.gs-talk-line')).toHaveCount(35);
 await page.goBack();
 await expect(win).toHaveCount(0);await expect(view).toBeVisible();await expect(all).toHaveCount(5);
 expect(f.errors).toEqual([]);
});

const SUMMARY={kind:'telegram',source:'telegram',id:'20000000-0000-4000-8000-000000000001',title:'가상 방 · 간담회 준비',matched_in:'title',snippet:'간담회 자리',occurred_at:'2026-10-06T00:00:00Z',day:'2026-10-06',state:null};
for(const width of [412,1280])test(`${width}: 글 찾기 서버가 늦어도 텔레그램 요약은 먼저 뜨고, 글은 그 아래에 붙어 요약 줄이 움직이지 않는다`,async({page})=>{
 let go;const hold=new Promise(r=>{go=r});
 const f=await fixture(page,{width,summary:[SUMMARY],answer:()=>hold}),box=await find(page,width,'간담회'),old=box.locator('[data-gs-group="telegram"]');
 await expect(old.locator('.gs-row')).toHaveCount(1);await expect(old).not.toHaveClass(/is-old/);await expect(group(box)).toHaveCount(0);
 await expect(box).not.toContainText('찾지 못했어요');
 const y=(await laidOutBox(old)).y;go(null);
 await expect(group(box).locator('.gs-row')).toHaveCount(3);
 expect((await laidOutBox(old)).y).toBe(y);await expect(box.locator('[data-gs-group]').last()).toHaveAttribute('data-gs-group','tg_message');
 expect(f.errors).toEqual([]);
});

test('412: 찾기 Worker가 아직 없으면 아무 말 없이 다른 결과만, 되풀이해 부르지 않는다',async({page})=>{
 const f=await fixture(page,{width:412,answer:()=>'abort'}),gone=page.waitForEvent('requestfailed',r=>r.url().startsWith(FIND)),box=await find(page,412,'간담회');
 await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1);await gone;
 await page.locator('#gsHeadInput').fill('간담회 자료');
 await expect.poll(()=>f.asked.filter(q=>q==='telegram:간담회 자료').length).toBe(1); // 새 낱말의 텔레그램 요약은 물었다 = 글도 물을 차례가 지났다
 await expect(group(box)).toHaveCount(0);await expect(box).not.toContainText('텔레그램 글은');expect(f.calls).toHaveLength(1);expect(f.errors).toEqual([]);
});
test('1280: 찾지 못했으면 한 줄로 알리고 다른 결과는 그대로',async({page})=>{
 const f=await fixture(page,{width:1280,answer:()=>({status:429,json:{ok:false,error:'DAY_FULL'}})}),box=await find(page,1280,'간담회');
 await expect(box).toContainText('텔레그램 글은 이번에 찾지 못했어요.');await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1);await expect(group(box)).toHaveCount(0);expect(f.errors).toEqual([]);
});
test('1280: 기능 키가 없는 계정은 묻지 않는다(주소로 종류를 넣어도)',async({page})=>{
 const f=await fixture(page,{width:1280,features:OPERATOR_MENU_FEATURES.filter(k=>k!=='telegram'),query:'?view=search&q=간담회&kind=tg_message'});
 await expect(page.locator('#searchView [data-gs-group="note"] .gs-row')).toHaveCount(1);
 await page.locator('#gsTopInput').fill('간담회 노트');await expect.poll(()=>f.asked.at(-1)).toBe('all:간담회 노트');await expect(page.locator('#searchView [data-gs-group="note"] mark')).toHaveCount(2);
 expect(f.calls).toEqual([]);expect(f.asked.filter(q=>q.startsWith('telegram'))).toEqual([]);await expect(group(page)).toHaveCount(0);
});
test('412: 텔레그램을 잠그면 방 이름·글 대신 잠김',async({page})=>{
 await fixture(page,{width:412,lock:['telegram']});const box=await find(page,412,'간담회');
 await expect(group(box).locator('.gs-row')).toHaveCount(3);await expect(group(box)).not.toContainText(/가상지부|간담회|홍길동/);
 await group(box).locator('.gs-row').first().tap();await expect(page.getByText('텔레그램 잠김')).toBeVisible();
});
test('412: 글 속 태그는 글자로만 보인다',async({page})=>{
 await fixture(page,{width:412,answer:path=>path==='/find'?{json:{ok:true,items:[item(1,{room:'<img src=x onerror=window.__x=1>',text:'<b>간담회</b><script>window.__x=1</script>',marks:[[3,6]]})],total:1,more:false}}:null});
 const box=await find(page,412,'간담회');await expect(group(box).locator('.gs-row-title')).toHaveText('<img src=x onerror=window.__x=1>');expect(await page.evaluate(()=>window.__x)).toBeUndefined();await expect(group(box).locator('img,b.x,script')).toHaveCount(0);
});
test('412: 앞뒤 대화를 못 읽으면 [다시], 누르면 열린다',async({page})=>{
 let broken=true;const f=await fixture(page,{width:412,answer:path=>path==='/around'&&broken?{status:503,json:{ok:false,error:'UNAVAILABLE'}}:null}),box=await find(page,412,'간담회');
 await group(box).locator('.gs-row').nth(1).tap();
 const win=page.locator('#gsTgTalk');await expect(win).toContainText('불러오지 못했어요');broken=false;
 await win.getByRole('button',{name:'다시'}).tap();await expect(win.locator('.is-found')).toBeVisible();expect(f.errors).toEqual([]);
});
