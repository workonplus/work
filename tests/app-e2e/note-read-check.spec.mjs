import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
// NRC1 노트 읽기 화면 체크(standard-interactions.md NRC1): 읽는 화면에서 체크 줄의 네모를 바로 눌러 체크·해제한다.
// 서식 노트·마크다운 노트(글자 한 글자만)·그림이 있는 마크다운 노트, 안쪽 목록·같은 글 여러 줄·코드 칸, 빠르게 여러 번, 실패·다른 곳에서 바뀜,
// 구글 할 일에 이은 줄, 키보드·화면 읽기, 폰 44px, 글 누르기는 그대로, 붙지 않는 노트(기록 노트). 합성 데이터, 390·1280.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const at='2026-10-22T01:00:00Z';
const PNG=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64');
const P=text=>({type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text}]});
const LI=(text,attrs,...more)=>({type:'list_item',...(attrs?{attrs}:{}),content:[P(text),...more]});
const CHECK=(...items)=>({type:'bullet_list',attrs:{marker:'check'},content:items});
const DOC=()=>({v:'ed1',doc:{type:'doc',content:[P('머리 글'),
 CHECK(LI('접수',{checked:false},CHECK(LI('접수',{checked:true}),LI('사진',{checked:false}))),LI('접수',{checked:false}),LI('긴 줄 '.repeat(30),{checked:false})),
 {type:'code_block',content:[{type:'text',text:'- [ ] 접수'}]},P('끝 글')]}});
const DOC_TEXT='머리 글\n\n☐ 접수\n\n☑ 접수\n\n☐ 사진\n\n☐ 접수\n\n끝 글';
const MD='## 챙길 것\n\n- [ ] 접수\n  - [x] 접수\n  - [ ] 사진\n- [ ] 접수\n\n```\n- [ ] 접수\n```\n\n[가상 링크](https://example.org/a) 끝 글';
const checksOf=doc=>{const out=[];const walk=(n,c)=>{if(n.type==='list_item'&&c)out.push(!!n.attrs?.checked);for(const k of n.content||[])walk(k,n.type==='bullet_list'&&n.attrs?.marker==='check');};walk(doc.doc,false);return out;};
async function fixture(page,width,note,{patch=null}={}){
 await page.setViewportSize({width,height:900});
 const notes=[{id:'n-text',workspace_id:'w',kind:'note',title:'체크 노트',raw_text:'',occurred_at:at,created_at:at,updated_at:'2026-10-22T02:00:00.000Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null,...note}];
 const writes=[],errors=[],gtasks=[];let stamp=10,hold=null;
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await openHome(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method();
  const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'))&&(!q.get('updated_at')||'eq.'+row.updated_at===q.get('updated_at'));
  if(method==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:notes.filter(pick).slice(Number(q.get('offset')||0)).map(x=>structuredClone(x))});}
  if(method==='PATCH'){
   const body=req.postDataJSON();writes.push({query:Object.fromEntries(q),body});
   if(hold)await hold;
   if(patch){const out=patch(writes.length,notes[0]);if(out)return r.fulfill(out);}
   const hit=notes.filter(pick);for(const row of hit){Object.assign(row,body);row.updated_at=`2026-10-22T05:00:${String(stamp++).padStart(2,'0')}.000Z`;}
   return r.fulfill({json:hit.map(x=>structuredClone(x))});
  }
  return r.fulfill({status:500,json:{}});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>new URL(r.request().url()).searchParams.has('note_id')?r.fulfill({json:[]}):r.fallback());
 await page.route(SB+'/functions/v1/basket-files**',r=>new URL(r.request().url()).searchParams.get('action')==='photo'?r.fulfill({status:200,headers:{'content-type':'image/png'},body:PNG}):r.fulfill({status:404,json:{ok:false}}));
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(page.locator('[data-note-row="n-text"]')).toBeVisible();
 await page.locator('[data-note-row="n-text"]').click();
 const read=page.locator('[data-note-detail] [data-basket-read-text]');
 return {notes,writes,errors,gtasks,read,holdSaves(){let free;hold=new Promise(r=>{free=r;});return()=>{hold=null;free();};}};
}
const press=async(box,width)=>{if(width<761)await box.tap();else await box.click();};
// 화면 모양·스크롤 자리가 그대로인지 재는 값
const shape=read=>read.evaluate(el=>{const r=el.getBoundingClientRect();return {w:Math.round(r.width),h:Math.round(r.height),top:Math.round(r.top),y:Math.round(scrollY),last:Math.round(el.querySelector('p:last-of-type,.ed-p:last-of-type')?.getBoundingClientRect().top||0)};});
for(const width of [390,1280]){
 test(`서식 노트: 네모를 누르면 바로 체크되고 그 줄만 저장된다(안쪽 목록·같은 글 여러 줄·코드 칸) ${width}`,async({page})=>{
  const f=await fixture(page,width,{doc:DOC(),raw_text:DOC_TEXT});
  await expect(f.read).toHaveAttribute('data-note-view','doc');
  const boxes=f.read.getByRole('checkbox');
  await expect(boxes).toHaveCount(5);
  await expect(boxes.nth(1)).toHaveAttribute('aria-checked','true');await expect(boxes.nth(1)).toHaveAttribute('aria-label',/접수/);
  const before=await shape(f.read);
  // 안쪽 목록의 둘째 줄(같은 글 '접수'가 셋): 그 줄만 풀린다
  await press(boxes.nth(1),width);
  await expect(boxes.nth(1)).toHaveAttribute('aria-checked','false');
  await expect.poll(()=>f.writes.length).toBe(1);
  expect(f.writes[0].query.updated_at).toBe('eq.2026-10-22T02:00:00.000Z');
  expect(checksOf(f.writes[0].body.doc)).toEqual([false,false,false,false,false]);
  expect(JSON.stringify(f.writes[0].body.doc)).toContain('"text":"- [ ] 접수"'); // 코드 칸은 그대로
  expect(f.writes[0].body.title).toBe('체크 노트');
  // 넷째 네모(바깥 목록의 둘째 '접수')
  await press(boxes.nth(3),width);
  await expect(f.read.locator('ul.ed-ul-check > li').nth(3)).toHaveAttribute('data-checked','true');
  await expect.poll(()=>f.writes.length).toBe(2);
  expect(f.writes[1].query.updated_at).toBe('eq.2026-10-22T05:00:10.000Z'); // 앞 저장의 판으로
  expect(checksOf(f.writes[1].body.doc)).toEqual([false,false,false,true,false]);
  await expect.poll(()=>checksOf({doc:f.notes[0].doc.doc??f.notes[0].doc})).toEqual([false,false,false,true,false]);
  // 화면 모양·스크롤 자리는 그대로(취소선·색만 바뀐다)
  expect(await shape(f.read)).toEqual(before);
  // 글을 눌러서는 체크되지 않는다
  await press(f.read.locator('ul.ed-ul-check > li').nth(0).locator(':scope > .ed-p'),width);
  await press(f.read.locator('.ed-p').first(),width);
  await page.waitForTimeout(300);
  expect(f.writes).toHaveLength(2);await expect(boxes.nth(0)).toHaveAttribute('aria-checked','false');
  // 새로 읽어도 그대로(서버에 저장된 값)
  await noteMenuAction(page,'data-note-edit',{width});
  const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
  await expect(field.locator('ul.ed-ul-check li[data-checked="true"]')).toHaveCount(1);
  expect(f.errors).toEqual([]);
 });
 test(`서식 노트: 빠르게 여러 번 눌러도 마지막 상태가 저장되고, 키보드 Space·Enter로도 된다 ${width}`,async({page})=>{
  const f=await fixture(page,width,{doc:DOC(),raw_text:DOC_TEXT});
  const boxes=f.read.getByRole('checkbox');await expect(boxes).toHaveCount(5);
  const free=f.holdSaves();
  await press(boxes.nth(0),width);                       // 켬(저장이 떠남)
  await expect.poll(()=>f.writes.length).toBe(1);
  await press(boxes.nth(0),width);await press(boxes.nth(0),width);await press(boxes.nth(0),width); // 끔·켬·끔
  await press(boxes.nth(2),width);
  await expect(boxes.nth(0)).toHaveAttribute('aria-checked','false');await expect(boxes.nth(2)).toHaveAttribute('aria-checked','true');
  free();
  await expect.poll(()=>f.writes.length).toBe(2);
  await page.waitForTimeout(300);expect(f.writes).toHaveLength(2); // 기다리던 것은 한 번에
  expect(checksOf(f.writes[0].body.doc)).toEqual([true,true,false,false,false]);
  expect(checksOf(f.writes[1].body.doc)).toEqual([false,true,true,false,false]);
  await expect(boxes.nth(0)).toHaveAttribute('aria-checked','false');
  // 키보드
  await boxes.nth(3).focus();await page.keyboard.press('Space');
  await expect(boxes.nth(3)).toHaveAttribute('aria-checked','true');
  await expect.poll(()=>f.writes.length).toBe(3);
  await page.keyboard.press('Enter');
  await expect(boxes.nth(3)).toHaveAttribute('aria-checked','false');
  await expect.poll(()=>f.writes.length).toBe(4);
  expect(checksOf(f.writes[3].body.doc)).toEqual([false,true,true,false,false]);
  await expect(boxes.nth(3)).toBeFocused();
  expect(f.errors).toEqual([]);
 });
 test(`마크다운 노트: 그 줄의 [ ]↔[x] 한 글자만 바뀌고 서식 노트로 바뀌지 않는다 ${width}`,async({page})=>{
  const f=await fixture(page,width,{raw_text:MD,metadata:{markdown:true}});
  await expect(f.read).toHaveAttribute('data-note-view','markdown');
  const boxes=f.read.getByRole('checkbox');
  await expect(boxes).toHaveCount(4);await expect(boxes.nth(0)).toBeEnabled();
  await expect(boxes.nth(1)).toBeChecked();
  const before=await shape(f.read);
  await press(boxes.nth(3),width); // 바깥 목록의 둘째 '접수'
  await expect(boxes.nth(3)).toBeChecked();
  await expect.poll(()=>f.writes.length).toBe(1);
  expect(f.writes[0].body.raw_text).toBe(MD.replace('  - [ ] 사진\n- [ ] 접수','  - [ ] 사진\n- [x] 접수'));
  expect(Object.keys(f.writes[0].body).sort()).toEqual(['raw_text','updated_at']); // 서식(doc)·제목·metadata는 보내지 않는다
  expect(f.writes[0].query.updated_at).toBe('eq.2026-10-22T02:00:00.000Z');
  await press(boxes.nth(1),width); // 안쪽 '접수' 풀기
  await expect(boxes.nth(1)).not.toBeChecked();
  await expect.poll(()=>f.writes.length).toBe(2);
  expect(f.writes[1].body.raw_text).toBe(MD.replace('  - [ ] 사진\n- [ ] 접수','  - [ ] 사진\n- [x] 접수').replace('  - [x] 접수','  - [ ] 접수'));
  await boxes.nth(0).focus();await page.keyboard.press('Space');
  await expect.poll(()=>f.writes.length).toBe(3);
  expect(f.writes[2].body.raw_text.split('\n')[2]).toBe('- [x] 접수');expect(f.writes[2].body.raw_text.split('\n')[8]).toBe('- [ ] 접수');
  expect(await shape(f.read)).toEqual(before);
  await expect(f.read).toHaveAttribute('data-note-view','markdown');
  // 글·링크 누르기는 체크가 아니다
  await press(f.read.locator('li.md-task-item').nth(2),width);
  await page.waitForTimeout(300);expect(f.writes).toHaveLength(3);
  await expect(f.read.locator('a[href="https://example.org/a"]')).toHaveAttribute('target','_blank');
  expect(f.errors).toEqual([]);
 });
 test(`그림이 있는 마크다운 노트: 네모를 누르면 글자 한 글자만 저장된다 ${width}`,async({page})=>{
  const raw='## 현장\n\n![현장 사진](drive:photo_md1)\n\n- [ ] 접수\n- [x] 전화\n  - [ ] 접수\n\n```\n- [ ] 접수\n```\n\n끝 줄';
  const f=await fixture(page,width,{raw_text:raw,metadata:{markdown:true},attachments:[{drive_file_id:'photo_md1',file_name:'현장.png',mime_type:'image/png',size_bytes:PNG.length}]});
  await expect(f.read).toHaveAttribute('data-note-view','doc');
  await expect(f.read.locator('img.ed-photo-img')).toHaveCount(1);
  const boxes=f.read.getByRole('checkbox');await expect(boxes).toHaveCount(3);
  await press(boxes.nth(2),width);
  await expect(boxes.nth(2)).toHaveAttribute('aria-checked','true');
  await expect.poll(()=>f.writes.length).toBe(1);
  expect(f.writes[0].body.raw_text).toBe(raw.replace('  - [ ] 접수','  - [x] 접수'));
  expect(Object.keys(f.writes[0].body).sort()).toEqual(['raw_text','updated_at']);
  await press(boxes.nth(1),width);
  await expect.poll(()=>f.writes.length).toBe(2);
  expect(f.writes[1].body.raw_text).toBe(raw.replace('  - [ ] 접수','  - [x] 접수').replace('- [x] 전화','- [ ] 전화'));
  await expect(f.read.locator('img.ed-photo-img')).toHaveCount(1); // 다시 그리지 않는다
  expect(f.errors).toEqual([]);
 });
 test(`저장 실패는 되돌리고 알리며, 다른 곳에서 바뀐 노트는 덮지 않고 최신을 다시 읽는다 ${width}`,async({page})=>{
  let mode='fail';
  const f=await fixture(page,width,{doc:DOC(),raw_text:DOC_TEXT},{patch:(n,row)=>{
   if(mode==='fail')return {status:500,json:{}};
   if(mode==='changed'){const d=DOC();d.doc.content[0]=P('다른 기기에서 고친 글');row.doc=d;row.updated_at='2026-10-22T09:00:00.000Z';return {json:[]};} // 판이 달라 아무 줄도 안 바뀜
   return null;}});
  const boxes=f.read.getByRole('checkbox');await expect(boxes).toHaveCount(5);
  await press(boxes.nth(0),width);
  await expect(page.locator('#toast')).toContainText('체크를 저장하지 못해 되돌렸어요');
  await expect(boxes.nth(0)).toHaveAttribute('aria-checked','false');
  mode='changed';
  await press(boxes.nth(0),width);
  await expect(page.locator('#toast')).toContainText('노트가 그사이 바뀌었어요');
  await expect(f.read).toContainText('다른 기기에서 고친 글');
  await expect(f.read.getByRole('checkbox').nth(0)).toHaveAttribute('aria-checked','false');
  expect(f.notes[0].doc.doc.content[0].content[0].text).toBe('다른 기기에서 고친 글'); // 덮지 않았다
  mode='ok';
  await press(f.read.getByRole('checkbox').nth(0),width);
  await expect.poll(()=>f.writes.at(-1).query.updated_at).toBe('eq.2026-10-22T09:00:00.000Z');
  await expect.poll(()=>checksOf(f.notes[0].doc)).toEqual([true,true,false,false,false]);
  expect(f.notes[0].doc.doc.content[0].content[0].text).toBe('다른 기기에서 고친 글');
  expect(f.errors).toEqual([]);
 });
}
test('폰 390: 네모 왼쪽 빈 곳(44px 자리)을 눌러도 체크되고, 글 첫 글자를 눌러서는 안 된다',async({page})=>{
 const f=await fixture(page,390,{doc:DOC(),raw_text:DOC_TEXT});
 const boxes=f.read.getByRole('checkbox');await expect(boxes).toHaveCount(5);
 const li=f.read.locator('ul.ed-ul-check > li').nth(3),b=await boxes.nth(3).boundingBox(),t=await li.locator(':scope > .ed-p').boundingBox();
 expect(b.x+b.width).toBeLessThanOrEqual(t.x+1); // 누르는 칸은 글이 시작하는 곳을 넘지 않는다
 await page.touchscreen.tap(t.x+6,t.y+t.height/2); // 글 첫 글자
 await page.waitForTimeout(300);expect(f.writes).toHaveLength(0);
 await page.touchscreen.tap(Math.max(2,t.x-36),t.y+t.height/2); // 네모보다 왼쪽, 글 시작에서 36px
 await expect(boxes.nth(3)).toHaveAttribute('aria-checked','true');
 await expect.poll(()=>f.writes.length).toBe(1);
 // 마지막 줄(여러 줄로 넘어가는 긴 줄)의 둘째 줄 높이 왼쪽은 그 줄 네모에서 22px 넘게 떨어져 체크가 아니다
 const long=await f.read.locator('ul.ed-ul-check > li').nth(4).locator(':scope > .ed-p').boundingBox();
 expect(long.height).toBeGreaterThan(60);
 await page.touchscreen.tap(Math.max(2,long.x-12),long.y+long.height-8);
 await page.waitForTimeout(300);expect(f.writes).toHaveLength(1);
 expect(f.errors).toEqual([]);
});
test('구글 할 일에 이은 체크 줄: 구글에 먼저 보내고 노트에도 저장한다. 구글이 거절하면 되돌린다',async({page})=>{
 const doc={v:'ed1',doc:{type:'doc',content:[CHECK(LI('구글 줄',{checked:false,gtask:'gt_1'}),LI('보통 줄',{checked:false}))]}};
 const f=await fixture(page,1280,{doc,raw_text:'☐ 구글 줄\n\n☐ 보통 줄'});
 const calls=[];let fail=false;
 await page.route(SB+'/functions/v1/google-tasks**',async r=>{
  const a=new URL(r.request().url()).searchParams.get('action');
  if(a==='pick')return r.fulfill({json:{tasks:[{id:'gt_1',status:'needsAction'}],gone:[]}});
  if(a==='toggle'){calls.push(r.request().postDataJSON());return fail?r.fulfill({status:500,json:{}}):r.fulfill({json:{task:{id:'gt_1'}}});}
  return r.fallback();
 });
 const boxes=f.read.getByRole('checkbox');await expect(boxes).toHaveCount(2);
 await boxes.nth(0).click();
 await expect(boxes.nth(0)).toHaveAttribute('aria-checked','true');
 await expect.poll(()=>calls.length).toBe(1);
 expect(calls[0]).toMatchObject({action:'toggle',task_id:'gt_1',completed:true});
 await expect.poll(()=>f.writes.length).toBe(1);
 expect(checksOf(f.writes[0].body.doc)).toEqual([true,false]);
 fail=true;
 await boxes.nth(0).click();
 await expect(page.locator('#toast')).toContainText('구글 할 일에 반영하지 못해 체크를 되돌렸어요');
 await expect(boxes.nth(0)).toHaveAttribute('aria-checked','true');
 await page.waitForTimeout(300);expect(f.writes).toHaveLength(1);
 expect(f.errors).toEqual([]);
});
test('붙지 않는 곳: 기록 노트(날짜 줄이 있는 노트)와 수정 화면으로 넘어간 뒤의 읽기 칸은 지금처럼 보기만 한다',async({page})=>{
 const doc={v:'ed1',doc:{type:'doc',content:[{type:'record_line',attrs:{rid:'11111111-1111-4111-8111-111111111111',date:'2026-10-20'},content:[{type:'text',text:'가상 기록'}]},CHECK(LI('기록 노트의 체크',{checked:false}))]}};
 const f=await fixture(page,1280,{doc,raw_text:'가상 기록\n\n☐ 기록 노트의 체크'});
 await expect(f.read.locator('ul.ed-ul-check > li')).toHaveCount(1);
 await expect(f.read.getByRole('checkbox')).toHaveCount(0);
 const li=await f.read.locator('ul.ed-ul-check > li').boundingBox();
 await page.mouse.click(li.x-10,li.y+10);
 await page.waitForTimeout(300);
 expect(f.writes).toHaveLength(0);
 await expect(f.read.locator('ul.ed-ul-check > li')).not.toHaveAttribute('data-checked','true');
 expect(f.errors).toEqual([]);
});
