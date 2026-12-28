import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
// S69-98 NOTE-에버노트 ⑦(사용자 11/25 "좋아 모두 다 넣어!"): 노트 읽기 아래 '관련' 칸 — 태그·제목·글자가 겹치는 노트(최대 4)와
// 기존 전체 검색(app_search_records, 자료만·대표 낱말 하나)으로 찾은 자료(최대 2). 접을 수 있음, 누르면 그 노트·자료로.
// 합성 데이터, 390·1280.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const note=(id,title,raw,at,tags=[])=>({id,workspace_id:'w',kind:'note',title,raw_text:raw,occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null,tags});
async function fixture(page,width){
 await page.setViewportSize({width,height:900});
 const notes=[
  note('n-me','교섭 준비 메모','임금 교섭 준비\n사측 제안 검토','2026-11-20T01:00:00Z',['교섭']),
  note('n-tag','지난 회의','이번 결과','2026-11-19T01:00:00Z',['교섭']),
  note('n-word','임금 교섭 일정','교섭 날짜 정리','2026-11-18T01:00:00Z'),
  note('n-other','여행 계획','바다 산','2026-11-17T01:00:00Z'),
 ];
 const rpc=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()!=='GET')return r.fulfill({status:500,json:{}});
  if(q.get('metadata'))return r.fulfill({json:[]});
  const id=(q.get('id')||'').replace(/^eq\./,'');
  return r.fulfill({json:notes.filter(n=>(!q.get('kind')||'eq.'+n.kind===q.get('kind'))&&(!id||n.id===id)).map(x=>structuredClone(x))});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
 await page.route(SB+'/rest/v1/rpc/app_search_records',r=>{const b=r.request().postDataJSON();rpc.push(b);return r.fulfill({json:{words:[b.p_query],groups:[{kind:'document',total:1,items:[{kind:'document',source:'document',id:'d-1',title:'교섭 자료집',matched_in:'title'}]}]}});});
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(page.locator('[data-note-row="n-me"]')).toBeVisible();
 return {rpc,errors};
}
for(const width of [390,1280]){
 test(`관련 노트·자료: 겹치는 노트와 자료를 접는 칸에, 누르면 그 노트로 (${width})`,async({page})=>{
  const f=await fixture(page,width);
  await page.locator('[data-note-row="n-me"]').click();
  const box=page.locator('[data-note-detail] [data-note-related]');
  await expect(box).toBeVisible();
  const rows=box.locator('[data-note-rel]');
  await expect(rows).toHaveCount(3);
  // CC149-K: 줄은 테두리 상자가 아니고 제목은 길이와 상관없이 왼쪽에서 시작한다(공용 단추 규칙이 덮지 않게).
  expect(await rows.evaluateAll(els=>els.map(e=>getComputedStyle(e).borderTopWidth))).toEqual(['0px','0px','0px']);
  expect(new Set(await box.locator('.note-rel-name').evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().left)))).size).toBe(1);
  await expect(box.locator('[data-note-rel="note"]')).toHaveCount(2);
  await expect(box.locator('[data-note-rel-id="n-other"]')).toHaveCount(0);
  await expect(box.locator('[data-note-rel-id="n-tag"]')).toContainText('#교섭');
  await expect(box.locator('[data-note-rel="document"]')).toContainText('교섭 자료집');
  // 자료는 기존 전체 검색을 자료 종류로만, 한 번. (AI를 부르지 않는 것은 단위 시험이 소스로 본다 — 이 화면 밖 AI 요청이 섞일 수 있어 여기서는 세지 않음.)
  expect(f.rpc).toHaveLength(1);
  expect(f.rpc[0]).toMatchObject({p_kind:'document',p_per_kind:2,p_kinds:null});
  // 접기·펴기
  await box.locator('summary').click();
  await expect(rows.first()).toBeHidden();
  await box.locator('summary').click();
  await expect(rows.first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // 누르면 그 노트가 열린다(그 노트의 관련 칸으로 바뀜).
  await box.locator('[data-note-rel-id="n-word"]').click();
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('교섭 날짜 정리');
  await expect(page.locator('[data-note-detail] [data-note-related] [data-note-rel-id="n-me"]')).toBeVisible();
  expect(f.errors).toEqual([]);
 });
}

// NOTE-관련숨기기(요청 #3639 ③ 가안, 사용자 결정 2026-12-11, 시안 docs/design/approved/note-related-dismiss.html): 줄마다 ✕ → 이 노트의 관련 칸에서만 빠지고,
// 기록은 서버 표(app_note_related_hidden)에 남아 다시 열어도(다른 기기) 빠져 있으며, '추천에서 뺐어요 [되돌리기]'로 되돌린다. 폰 412·PC 1280.
// 새로 불러온 뒤 노트 화면으로: 주소가 노트 화면이면 바로 목록이 보이고, 아니면 메뉴로 들어간다.
async function openNotes(page){
 await page.waitForFunction(()=>typeof window.KPTURouter?.go==='function');
 const row=page.locator('[data-note-row="n-me"]');
 try{await row.waitFor({state:'visible',timeout:5000});return;}catch{}
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(row).toBeVisible();
}
for(const width of [412,1280])test.describe(`관련 줄 ✕ ${width}`,()=>{
 test.use({hasTouch:width<1000}); // PC는 마우스(올리면 진하게), 폰은 손가락(늘 흐린 회색)
 test(`관련 줄 ✕: 이 노트에서만 빼고 서버에 남김, 다음 자료가 올라옴, 되돌리기 (${width})`,async({page})=>{
  const f=await fixture(page,width);
  const store=[],writes=[];let hold=null;
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_related_hidden',async r=>{
   const req=r.request(),q=new URL(req.url()).searchParams;
   if(req.method()==='GET'){await hold;expect(q.get('workspace_id')).toBe('eq.w');return r.fulfill({json:store.map(x=>({...x}))});}
   if(req.method()==='POST'){const b=req.postDataJSON();writes.push(['add',b]);store.push({note_id:b.note_id,target_kind:b.target_kind,target_id:b.target_id});return r.fulfill({status:201,body:''});}
   if(req.method()==='DELETE'){const id=v=>(q.get(v)||'').replace(/^eq\./,'');writes.push(['del',id('note_id'),id('target_kind'),id('target_id')]);
    const i=store.findIndex(x=>x.note_id===id('note_id')&&x.target_kind===id('target_kind')&&x.target_id===id('target_id'));if(i>=0)store.splice(i,1);return r.fulfill({status:204,body:''});}
   return r.fulfill({status:405,json:{}});
  });
  // 자료 검색: 받은 칸 수(p_per_kind)만큼 차례로 돌려준다 — 뺀 자료가 있으면 그만큼 더 받아 다음 자료로 채우는지 본다.
  const docs=[['d-1','교섭 자료집'],['d-2','교섭 안내문'],['d-3','교섭 일지']];
  await page.route(SB+'/rest/v1/rpc/app_search_records',r=>{const b=r.request().postDataJSON();f.rpc.push(b);return r.fulfill({json:{words:[b.p_query],groups:[{kind:'document',total:3,items:docs.slice(0,b.p_per_kind).map(([id,title])=>({kind:'document',source:'document',id,title,matched_in:'title'}))}]}});});
  await page.locator('[data-note-row="n-me"]').click();
  const box=page.locator('[data-note-detail] [data-note-related]');
  await expect(box.locator('[data-note-rel]')).toHaveCount(4);
  const x=(k,id)=>box.locator(`[data-note-rel-hide="${k}"][data-note-rel-hide-id="${id}"]`);
  await expect(box.locator('[data-note-rel-hide]')).toHaveCount(4);
  await expect(x('note','n-tag')).toHaveAttribute('aria-label','추천에서 빼기: 지난 회의');
  if(width>=1280){
   // PC: ✕는 평소 흐리게 자리만, 줄에 마우스를 올리면 진하게(줄 폭은 그대로).
   const op=()=>x('note','n-word').evaluate(e=>Number(getComputedStyle(e).opacity));
   const w0=await box.locator('[data-note-rel-id="n-word"]').evaluate(e=>e.getBoundingClientRect().width);
   expect(await page.evaluate(()=>matchMedia('(hover:hover) and (pointer:fine)').matches)).toBe(true);
   expect(await op()).toBeLessThan(0.5);
   await box.locator('[data-note-rel-id="n-word"]').hover();
   await expect.poll(op).toBe(1);
   expect(await box.locator('[data-note-rel-id="n-word"]').evaluate(e=>e.getBoundingClientRect().width)).toBe(w0);
  }
  // 노트 줄 ✕: 그 줄만 빠지고 숫자가 줄며, 서버에 한 줄. 노트는 열리지 않는다(✕ 자리만 따로).
  await x('note','n-tag').click();
  await expect(box.locator('[data-note-rel-id="n-tag"]')).toHaveCount(0);
  await expect(box.locator('.note-rel-count')).toHaveText('3');
  await expect(page.locator('.kptu-notice')).toContainText('추천에서 뺐어요');
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('사측 제안 검토');
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual(['add',{workspace_id:'w',note_id:'n-me',target_kind:'note',target_id:'n-tag'}]);
  // 자료 줄 ✕: 그 자료가 빠지고 검색을 하나 더 받아 다음 자료가 올라온다.
  await x('document','d-1').click();
  await expect(box.locator('[data-note-rel-id="d-1"]')).toHaveCount(0);
  await expect(box.locator('[data-note-rel-id="d-3"]')).toBeVisible();
  await expect(box.locator('[data-note-rel="document"]')).toHaveCount(2);
  expect(f.rpc.at(-1)).toMatchObject({p_kind:'document',p_per_kind:3});
  await expect.poll(()=>writes.length).toBe(2);
  // 되돌리기: 서버 줄을 지우고 그 자료가 다시 보인다.
  await page.locator('.kptu-notice .kptu-notice-undo').click();
  await expect(box.locator('[data-note-rel-id="d-1"]')).toBeVisible();
  await expect.poll(()=>writes.length).toBe(3);
  expect(writes[2]).toEqual(['del','n-me','document','d-1']);
  expect(store).toEqual([{note_id:'n-me',target_kind:'note',target_id:'n-tag'}]);
  // 다른 노트의 관련 칸이 그대로인지(이 노트에서만 숨김)는 단위 시험(tests/note-related-model.test.mjs)이 본다.
  // 다시 열기(새로 불러옴 = 다른 기기와 같음): 서버 기록을 받기 전에는 칸을 그리지 않아 뺀 줄이 잠깐도 보이지 않고, 받은 뒤 빠진 채로 그린다.
  let release;hold=new Promise(r=>{release=r;});
  await page.reload();await openNotes(page);
  await page.locator('[data-note-row="n-me"]').click();
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('사측 제안 검토');
  await expect(box).toBeHidden();
  await expect(box.locator('[data-note-rel-id="n-tag"]')).toHaveCount(0);
  release();
  await expect(box.locator('[data-note-rel-id="n-word"]')).toBeVisible();
  await expect(box.locator('[data-note-rel-id="n-tag"]')).toHaveCount(0);
  await expect(box.locator('[data-note-rel-id="d-1"]')).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(f.errors).toEqual([]);
 });
});
test('관련 줄 ✕: 숨김 표가 없는 서버(적용 전)는 지금처럼 그리고 ✕만 없다',async({page})=>{
 const f=await fixture(page,412);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_related_hidden',r=>r.fulfill({status:404,json:{code:'PGRST205',message:'Could not find the table'}}));
 await page.locator('[data-note-row="n-me"]').click();
 const box=page.locator('[data-note-detail] [data-note-related]');
 await expect(box.locator('[data-note-rel]')).toHaveCount(3);
 await expect(box.locator('[data-note-rel-hide]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});
