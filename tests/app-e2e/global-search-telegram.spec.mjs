// 전체 찾기의 텔레그램 지난 요약(요청 5420, docs/design/tg-ai-off.md 7절): 메뉴와 목록이 없어 찾기가 지난 요약을 낱말로 찾는 길이다.
// 서버 찾기는 흉내(운영 함수처럼 휴지통에 든 소식·날을 뺀 줄만 준다), 방·사람·내용은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome,OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {installTgServer,telegramRows,roomDayRows,T} from './helpers/tg-room-day-server.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const SHOTS=process.env.TG_SHOTS||'';
test.use({hasTouch:true});
const NOTE={kind:'note',source:'note',id:'10000000-0000-4000-8000-000000000001',title:'가상 교섭 노트',matched_in:'title',snippet:null,occurred_at:'2026-10-01T00:00:00Z',day:null,state:null,project_id:null,project_name:null,organization_id:null,organization_name:null};
const tgItem=(r,word)=>{const body=r.summary||'',title=[r.room_label,r.title].filter(Boolean).join(' · '),inBody=body.includes(word);
 return {kind:'telegram',source:'telegram',id:r.id,title,matched_in:inBody?'body':'title',snippet:inBody?body:null,occurred_at:r.occurred_at,day:r.day,state:null,project_id:null,project_name:null,organization_id:null,organization_name:null,summary:body,room_key:r.room_key}};
async function fixture(page,{width,features=OPERATOR_MENU_FEATURES,lock=[],fail=false,notes=[NOTE],query='',hold=null,also=null,edit=null}={}){
 await page.setViewportSize({width,height:860});
 const items=telegramRows(),roomDays=roomDayRows(),calls=[],errors=[];edit?.(items,roomDays);
 page.on('pageerror',e=>errors.push(e.message));
 const gone=r=>r.hidden_at||roomDays.some(d=>d.room_key===r.room_key&&d.day===r.day&&d.hidden_at);
 await openHome(page,{features,query,beforeLoad:async()=>{
  for(const t of ['app_tg_senders','app_tg_day_senders'])await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+t,r=>r.fulfill({json:[]}));
  await page.route(SB+'/functions/v1/ai-assist',async r=>r.fulfill({json:{words:also?await also:[],from:'',to:''}}));
  if(lock.length)await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_lock_read',r=>r.fulfill({json:{has_pin:true,features:lock,relock:'5m',left:5,blocked_until:null}}));
  await installTgServer(page,{items,roomDays});
  await page.route(SB+'/rest/v1/rpc/app_search_records',async r=>{
   const b=r.request().postDataJSON();calls.push(b);
   const words=String(b.p_query).split(/\s+/).filter(Boolean),off=b.p_offset||0;
   if(b.p_kind==='telegram'){const h=typeof hold==='function'?hold(b):hold;if(h)await h;if(fail)return r.fulfill({status:500,json:{}});}
   const of=kind=>kind==='telegram'?items.filter(x=>!gone(x)&&words.every(w=>`${x.room_label} ${x.title} ${x.summary}`.includes(w))).sort((a,c)=>c.occurred_at.localeCompare(a.occurred_at)).map(x=>tgItem(x,words[0])):kind==='note'?(typeof notes==='function'?notes(words):notes):[];
   return r.fulfill({json:{words,groups:(b.p_kind?[b.p_kind]:b.p_kinds).map(kind=>{const all=of(kind);return {kind,total:all.length,capped:false,offset:off,items:all.slice(off,off+b.p_per_kind)}})}});
  });
 }});
 return {calls,errors,tgCalls:()=>calls.filter(b=>b.p_kind==='telegram'||b.p_kinds?.includes('telegram'))};
}
async function find(page,width,text){
 if(width>760){const top=page.locator('#gsTopInput');await top.click();await top.fill(text);return page.locator('#gsPanel');}
 await page.locator('#homeView [data-journal-find]').click();
 await page.locator('#gsHeadInput').fill(text);return page.locator('#searchView .gs-view-body');
}
const group=box=>box.locator('[data-gs-group="telegram"]');
const press=(loc,width)=>width<761?loc.tap():loc.click();
const current=page=>page.evaluate(()=>window.KPTURouter?.current);

for(const width of [412,1280])test(`${width}: 지난 요약이 맨 아래 묶음으로 나오고, 누르면 그 방·그날 요약, 뒤로 한 번이면 찾기`,async({page})=>{
 const f=await fixture(page,{width});
 let box=await find(page,width,'교섭');
 await expect(group(box).locator('.gs-band-name')).toHaveText('텔레그램 요약');
 await expect(box.locator('[data-gs-group]').last()).toHaveAttribute('data-gs-group','telegram');
 const row=group(box).locator('.gs-row');
 await expect(row).toHaveCount(1);await expect(row.locator('.gs-row-title')).toHaveText('가상지부 단톡 · 교섭 연기');
 await expect(row.locator('.gs-row-meta')).toHaveText('2026. 10. 6.');await expect(row.locator('.gs-row-snippet mark')).toHaveText('교섭');
 // 다른 결과를 묻는 요청은 전과 같고(텔레그램이 섞이지 않음), 텔레그램은 세 줄만 한 번 따로 묻는다.
 expect(f.calls).toEqual([{p_query:'교섭',p_kinds:['update','note','document','meeting','project','organization','milestone','reading'],p_per_kind:3,p_offset:0,p_kind:null},
  {p_query:'교섭',p_kinds:null,p_per_kind:3,p_offset:0,p_kind:'telegram'}]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(SHOTS)await page.screenshot({path:`${SHOTS}search-telegram-${width}.png`});
 await press(row,width);
 await expect.poll(()=>current(page)).toBe('telegram');
 await expect(page.locator('#tgDetail .feed-detail-name')).toHaveText('가상지부 단톡');await expect(page.locator('#tgDetail [data-tg-navday]')).toContainText('10. 6.');
 await expect(page.locator(`#tgDetail [data-tg-di="${T.a1}"]`)).toHaveClass(/is-open/);
 if(SHOTS)await page.screenshot({path:`${SHOTS}search-telegram-open-${width}.png`});
 await page.goBack();
 if(width<761){ // 폰: 찾던 화면 그대로
  await expect(page.locator('#searchView')).toBeVisible();await expect(page.locator('#gsHeadInput')).toHaveValue('교섭');await expect(group(box).locator('.gs-row')).toHaveCount(1);
 }else{ // PC 결과 창: 찾던 화면이고 칸에 찾던 말이 남아, 칸을 누르면 결과가 다시 열린다(다른 결과 줄과 같음)
  await expect.poll(()=>current(page)).toBe('home');await expect(page.locator('#gsTopInput')).toHaveValue('교섭');
  await page.locator('#gsTopInput').blur();await page.locator('#gsTopInput').click();await expect(group(box).locator('.gs-row')).toHaveCount(1);
 }
 // 폰은 돌아올 때 화면이 찾기를 다시 한다(전부터 같음). 그때도 한 번씩만.
 expect(f.tgCalls()).toHaveLength(f.calls.length/2);expect(f.errors).toEqual([]);
});

test('1280: 모두 보기 화면에서 열고 뒤로 한 번이면 그 결과 그대로, 새로고침해도 같다',async({page})=>{
 const f=await fixture(page,{width:1280});
 const box=await find(page,1280,'가상지부');
 await expect(group(box).locator('.gs-row')).toHaveCount(3);
 await group(box).locator('.gs-more').click();
 const view=page.locator('#searchView');await expect(view).toBeVisible();await expect(group(view).locator('.gs-row')).toHaveCount(4);
 await expect(view.locator('.gs-chips [aria-checked="true"]')).toHaveText('텔레그램 요약 4');
 await group(view).locator('.gs-row').last().click();
 await expect(page.locator('#tgDetail [data-tg-navday]')).toContainText('9. 20.');
 await page.goBack();
 await expect(view).toBeVisible();await expect(group(view).locator('.gs-row')).toHaveCount(4);
 await page.reload();
 await expect(group(view).locator('.gs-row')).toHaveCount(4);await expect(view.locator('.gs-chips [aria-checked="true"]')).toHaveText('텔레그램 요약 4');
 expect(f.errors).toEqual([]);
});

test('412: 휴지통에 든 소식과 휴지통에 든 날은 나오지 않는다',async({page})=>{
 await fixture(page,{width:412,edit:(items,days)=>{items.find(x=>x.id===T.a2).hidden_at='2026-10-07T00:00:00Z';days.push({room_key:'room-a',day:'2026-09-20',hidden_at:'2026-10-07T00:00:00Z',parts:[]});}});
 const box=await find(page,412,'가상지부');
 await expect(group(box).locator('.gs-row-title')).toHaveText(['가상지부 단톡 · 교섭 연기','가상지부 단톡 · 기자회견']);
});

test('1280: 기능 키가 없는 계정에는 묻지도 보이지도 않는다(주소로 종류를 넣어도)',async({page})=>{
 const f=await fixture(page,{width:1280,features:OPERATOR_MENU_FEATURES.filter(k=>k!=='telegram'),query:'?view=search&q=교섭&kind=telegram'});
 const view=page.locator('#searchView');
 await expect(view.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1);
 await expect(view.locator('.gs-chips [aria-checked="true"]')).toHaveText(/^전체 1$/);
 await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
 const box=await find(page,1280,'가상지부');await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1);
 await expect(page.locator('body')).not.toContainText('텔레그램 요약은 이번에');await expect(group(page)).toHaveCount(0);
 await expect.poll(()=>f.calls.length).toBe(2);await expect(box.locator('.gs-status')).toBeEmpty();expect(f.tgCalls()).toEqual([]);expect(f.errors).toEqual([]);
});

test('412: 텔레그램을 잠그면 제목·글 대신 잠김, 누르면 그 자리 PIN 창',async({page})=>{
 await fixture(page,{width:412,lock:['telegram']});
 const box=await find(page,412,'교섭'),row=group(box).locator('.gs-row');
 await expect(row).toHaveCount(1);await expect(row).toContainText('잠김');await expect(group(box)).not.toContainText(/가상지부|교섭/);
 await row.tap();await expect(page.getByText('텔레그램 잠김')).toBeVisible();expect(await current(page)).toBe('search');
});

test('412: 텔레그램 답을 기다리는 동안 없다고 하지 않고, 못 찾았으면 그렇게 말한다',async({page})=>{
 let go;const hold=new Promise(r=>{go=r});
 const f=await fixture(page,{width:412,notes:[],fail:true,hold});
 const box=await find(page,412,'교섭');
 await expect.poll(()=>f.tgCalls().length).toBe(1);
 await expect(box.locator('.gs-status [data-wait-empty]')).toHaveCount(0);
 go();
 await expect(box).toContainText('텔레그램 요약은 이번에 찾지 못했어요.');expect(f.errors).toEqual([]);
});

const gate=()=>{let go;const wait=new Promise(r=>{go=r});return {wait,go}};
for(const width of [412,1280])test(`${width}: 비슷한 말 결과가 정해진 뒤에 맨 아래로 붙어, 보이던 텔레그램 줄이 내려가지 않는다`,async({page})=>{
 const ai=gate(),f=await fixture(page,{width,also:ai.wait,notes:words=>words[0]==='가상비슷'?[NOTE,{...NOTE,id:'10000000-0000-4000-8000-000000000002',title:'가상 둘째 노트'}]:[]});
 await page.evaluate(()=>{window.__tops=[];const see=()=>{const x=document.querySelector('[data-gs-group="telegram"]');if(x){const t=Math.round(x.getBoundingClientRect().top);if(window.__tops.at(-1)!==t)window.__tops.push(t);}requestAnimationFrame(see)};see()});
 const answered=page.waitForResponse(r=>r.url().includes('app_search_records')&&r.request().postDataJSON().p_kind==='telegram');
 const box=await find(page,width,'교섭');
 await answered;await expect(box.locator('.gs-status > *')).not.toHaveCount(0); // 기다리는 표시, '없음' 아님
 await expect(box.locator('.gs-status [data-wait-empty]')).toHaveCount(0);
 ai.go(['가상비슷']);
 await expect(group(box).locator('.gs-row')).toHaveCount(1);await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(2);
 await expect(box.locator('[data-gs-group]').last()).toHaveAttribute('data-gs-group','telegram');
 expect(await page.evaluate(()=>window.__tops)).toHaveLength(1);expect(f.errors).toEqual([]);
});

test('1280: 이어 치면 앞 묶음과 건수가 자리를 지키고 누를 수 없다가, 새 답으로 바뀐다',async({page})=>{
 const g=gate(),many=Array.from({length:3},(_,i)=>({...NOTE,id:`10000000-0000-4000-8000-00000000001${i}`}));
 const f=await fixture(page,{width:1280,notes:many,hold:b=>b.p_query==='기자회견'?g.wait:null});
 const box=await find(page,1280,'교섭'),all=box.locator('.gs-chips [data-filter-value="all"]');
 await expect(group(box).locator('.gs-row')).toHaveCount(1);await expect(all).toHaveText('전체 4');
 await page.evaluate(()=>{window.__seen=[];const see=()=>{const x=[document.querySelectorAll('#gsPanel [data-gs-group="telegram"]').length,document.querySelector('#gsPanel [data-filter-value="all"]')?.textContent].join('/');if(window.__seen.at(-1)!==x)window.__seen.push(x);requestAnimationFrame(see)};see()});
 await page.locator('#gsTopInput').fill('기자회견');
 await expect(group(box)).toHaveAttribute('aria-busy','true');await expect(group(box).locator('[role="option"]')).toHaveCount(0);
 await group(box).locator('.gs-row').click();expect(await current(page)).toBe('home');
 g.go();
 await expect(group(box).locator('.gs-row-title')).toHaveText('가상지부 단톡 · 기자회견');await expect(group(box).locator('[role="option"]')).toHaveCount(1);
 expect(await page.evaluate(()=>window.__seen)).toEqual(['1/전체 4']);expect(f.errors).toEqual([]);
});

test('1280: 다른 줄을 누르고 있는 사이 텔레그램 답이 와도 그 줄이 열린다',async({page})=>{
 const g=gate(),many=Array.from({length:3},(_,i)=>({...NOTE,id:`10000000-0000-4000-8000-00000000001${i}`}));
 await fixture(page,{width:1280,notes:many,hold:g.wait});
 const box=await find(page,1280,'교섭'),row=box.locator('[data-gs-group="note"] .gs-row').first();
 await row.hover();await page.mouse.down();g.go();
 await expect(group(box).locator('.gs-row')).toHaveCount(1);
 await page.mouse.up();
 await expect.poll(()=>current(page)).toBe('basket');
});

test("1280: '모두 보기'에서 못 읽으면 없음이 아니라 못 찾았다고 한다",async({page})=>{
 const f=await fixture(page,{width:1280});
 const box=await find(page,1280,'가상지부');await expect(group(box).locator('.gs-more')).toBeVisible();
 await page.route(SB+'/rest/v1/rpc/app_search_records',r=>r.request().postDataJSON().p_per_kind===20?r.fulfill({status:500,json:{}}):r.fallback());
 await group(box).locator('.gs-more').click();
 const view=page.locator('#searchView');
 await expect(view.locator('.gs-status')).toHaveText('찾지 못했어요. 잠시 뒤 다시 시도해 주세요.');
 await expect(view.locator('[data-wait-empty]')).toHaveCount(0);await expect(group(view)).toHaveCount(0);expect(f.errors).toEqual([]);
});

test("1280: 다른 종류를 고른 채 새 낱말을 쳐도 텔레그램에만 있으면 '전체 0'이라 하지 않는다",async({page})=>{
 const f=await fixture(page,{width:1280,notes:words=>words[0]==='교섭'?[NOTE]:[]});
 const box=await find(page,1280,'교섭');await expect(group(box).locator('.gs-row')).toHaveCount(1);
 await box.locator('.gs-chips [data-filter-value="note"]').click();await expect(box.locator('.gs-chips [aria-checked="true"]')).toHaveText('노트 1');
 await page.locator('#gsTopInput').fill('기자회견');
 await expect(box.locator('.gs-chips [aria-checked="true"]')).toHaveText('노트 0');await expect(box.locator('.gs-chips [data-filter-value="all"]')).toHaveText('전체 1');
 await box.locator('.gs-chips [data-filter-value="all"]').click();await expect(group(box).locator('.gs-row')).toHaveCount(1);
 expect(f.tgCalls().filter(b=>b.p_query==='기자회견')).toHaveLength(1);expect(f.errors).toEqual([]);
});

test('412: 비슷한 말 답이 오지 않아도 텔레그램 줄은 나온다',async({page})=>{
 const f=await fixture(page,{width:412,notes:[],also:new Promise(()=>{})});
 const box=await find(page,412,'교섭');
 await expect(group(box).locator('.gs-row')).toHaveCount(1);await expect(box.locator('.gs-status')).toBeEmpty();expect(f.errors).toEqual([]);
});
