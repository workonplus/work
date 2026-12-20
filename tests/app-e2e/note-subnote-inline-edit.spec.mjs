// NTB3(요청 4475): 노트 편집 중 하위 노트 줄 — ① 제목을 그 자리에서 고치면 서버에 저장되고 새로 불러와도 남는다
// ② 줄(열기)을 누르면 상위 글이 저장되고 하위 노트가 바로 편집 상태로 열린다 ③ 뒤로 가면 상위 노트가 다시 편집 상태다. 합성 노트만. PC 1280·폰 412.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind, openForget } from './helpers/basket-kind.mjs';
import { pickBasketView } from './helpers/forget-view.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const P='b2000000-0000-4000-8000-000000000001', C='b2000000-0000-4000-8000-000000000002';
const para=t=>({type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text:t}]});
const mk=(id,title,parent,doc)=>({id,kind:'note',title,raw_text:`${title} 본문`,occurred_at:'2026-10-05T01:00:00Z',updated_at:'2026-10-05T01:00:00Z',ai_export_allowed:true,attachments:[],metadata:{},parent_note_id:parent||null,doc:doc||null});
const memos=[{id:'m1',kind:'basket',title:null,raw_text:'메모',occurred_at:'2026-10-05T01:00:00Z',updated_at:'2026-10-05T01:00:00Z',ai_export_allowed:true,attachments:[]}];

// 서버 흉내: 한 번 저장하면 다시 읽을 때도 그 값(= 새로 불러와도 남음). 보낸 PATCH도 기록한다.
async function fixture(page){
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 const rows=[
  mk(P,'상위 시험 노트',null,{v:'ed1',doc:{type:'doc',content:[para('상위 본문'),{type:'subnote',attrs:{id:C}},para('끝')]}}),
  mk(C,'하위 시험 노트',P,{v:'ed1',doc:{type:'doc',content:[para('하위 본문')]}}),
 ];
 const patches=[];let tick=0;
 await openHome(page,{});
 await page.route(SB+'/rest/v1/app_notes**',async r=>{
  const req=r.request(),url=new URL(req.url());
  if(req.method()==='GET')return r.fulfill({json:url.searchParams.get('kind')==='eq.note'?rows:memos});
  if(req.method()==='PATCH'){
   const id=(url.searchParams.get('id')||'').replace('eq.','');const row=rows.find(n=>n.id===id);
   if(!row)return r.fulfill({json:[]});
   const body=req.postDataJSON();patches.push({id,body});
   Object.assign(row,body,{updated_at:`2026-12-15T01:00:${String(++tick).padStart(2,'0')}Z`});
   return r.fulfill({json:[row]});
  }
  return r.fulfill({status:403,json:{}});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>new URL(r.request().url()).searchParams.has('note_id')?r.fulfill({json:[]}):r.fallback());
 await openForget(page);await expect(page.locator('#basketView')).toBeVisible();
 await pickBasketView(page,'unclassified');
 await chooseBasketKind(page,'note');
 return {errors,rows,patches};
}
const body=page=>page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
const sub=page=>page.locator('[data-note-body-field] .ed-subnote');
const startParentEdit=async page=>{
 await page.locator(`[data-note-row="${P}"]`).click();
 await noteMenuAction(page,'data-note-edit',{width:page.viewportSize().width});
 await expect(body(page)).toBeVisible();
 await expect(sub(page)).toHaveCount(1);
};

for(const [name,size] of [['PC 1280',{width:1280,height:800}],['폰 412',{width:412,height:800}]])test.describe(`하위 노트 줄 바로 편집 (${name})`,()=>{
 test.use({viewport:size,hasTouch:size.width<761});

 test('편집 중 하위 노트 제목을 그 자리에서 고치면 서버에 저장되고 새로 불러와도 남는다',async({page})=>{
  const {errors,rows,patches}=await fixture(page);
  await startParentEdit(page);
  const input=sub(page).locator('.ed-subnote-input');
  await expect(input).toHaveValue('하위 시험 노트');
  await input.fill('고친 하위 제목');
  await input.press('Enter');
  await expect.poll(()=>rows.find(n=>n.id===C).title).toBe('고친 하위 제목');
  expect(patches.some(p=>p.id===C&&p.body.title==='고친 하위 제목'&&!('doc' in p.body))).toBe(true); // 제목만 고친다(본문 판은 그대로)
  expect(rows.find(n=>n.id===P).title).toBe('상위 시험 노트');
  await expect(input).toHaveValue('고친 하위 제목');
  await page.reload();
  await openHome(page,{}).catch(()=>{});
  expect(rows.find(n=>n.id===C).title).toBe('고친 하위 제목'); // 서버 값이 그대로
  expect(errors).toEqual([]);
 });

 test('편집 중 하위 노트 [열기] = 상위 글 저장 + 하위 노트 편집 상태, 뒤로 = 하위 노트 읽기, 한 번 더 = 상위 노트 편집 상태',async({page})=>{
  const {errors,rows,patches}=await fixture(page);
  await startParentEdit(page);
  await body(page).locator('p',{hasText:'끝'}).click();
  await page.keyboard.type(' 추가');
  await sub(page).locator('.ed-subnote-open').click();
  // 상위 글이 저장됐다
  await expect.poll(()=>patches.some(p=>p.id===P&&p.body.doc)).toBe(true);
  expect(JSON.stringify(rows.find(n=>n.id===P).doc)).toContain('끝 추가');
  // 하위 노트가 바로 편집 상태
  await expect(page.locator('[data-note-title-input]')).toHaveValue('하위 시험 노트');
  await expect(body(page)).toBeVisible();
  await expect(body(page)).toContainText('하위 본문');
  // 뒤로 한 번 = 하위 노트 읽기(수정 겹만 닫힘, 요청 4855번), 한 번 더 = 상위 노트가 편집 상태
  await page.evaluate(()=>history.back());
  await expect(page.locator('[data-note-edit-actions]')).toBeHidden();
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('하위 본문');
  await page.evaluate(()=>history.back());
  await expect(page.locator('[data-note-title-input]')).toHaveValue('상위 시험 노트');
  await expect(body(page)).toContainText('끝 추가');
  await expect(sub(page)).toHaveCount(1);
  expect(errors).toEqual([]);
 });
});
