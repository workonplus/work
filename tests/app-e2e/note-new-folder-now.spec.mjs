// NOTE-새폴더바로(2026-12-27 사용자 신고): 노트에서 만든 새 폴더가 그 자리에서 바로 보인다 — 업무 자료 거울 폴더(맨 위·아래)·보통 폴더, 왼쪽 나무·오른쪽 칸·빈칸 우클릭·폰 ⋯.
// 고치기 전: 오른쪽 칸 줄에서 만들면 그 폴더가 접힌 채라 어디에도 안 보였고, 다른 화면에 다녀와야 보였다. 이름은 모두 지어낸 것.
import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { openNoteFolderMenu } from './helpers/note-row-menu.mjs';
test.use({ hasTouch: true });
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const T='2026-10-01T00:00:00Z';
const f=(n,parent,name,role,ref)=>({id:U(n),workspace_id:'w',parent_id:parent?U(parent):null,name,sort_order:n,created_at:T,record_role:role||null,record_ref:ref?U(ref):null});
const note=(id,title,folder)=>({id,workspace_id:'w',kind:'note',title,raw_text:title+' 본문',occurred_at:T,created_at:T,updated_at:T,archived_at:null,ai_export_allowed:true,attachments:[],metadata:folder?{folder_id:folder}:{}});
async function boot(page,width,o={}){
  await page.setViewportSize({width,height:900});
  const s={folders:[f(1,null,'업무 메모','work_root'),f(2,1,'가 자료','work',12),f(3,2,'가 하위','work',13),f(5,1,'빈 자료','work',15),f(4,null,'회의')],rpc:[],...o};
  await openHome(page);
  const notes=[note('n1','가 노트',U(2)),note('n3','다 노트',null)];
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>r.fulfill({json:structuredClone(notes)}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',async r=>{const q=new URL(r.request().url()).searchParams;
    if(r.request().method()==='POST'){const b=r.request().postDataJSON();const row={...f(60,null,b.name),parent_id:b.parent_id,sort_order:b.sort_order};s.folders.push(row);return r.fulfill({json:[row]});}
    const id=(q.get('id')||'').replace(/^eq\./,'');const json=structuredClone(id?s.folders.filter(x=>x.id===id):s.folders);
    if(!id&&s.gate){s.gated++;await s.gate;}
    return r.fulfill({json});});
  await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
  await page.route(`${SB}/rest/v1/rpc/app_note_work_folder_edit`,async r=>{const b=r.request().postDataJSON();s.rpc.push(b);if(s.hold)await s.hold;if(s.fail)return r.fulfill({status:500,json:{}});const p=s.folders.find(x=>x.id===b.p_folder);
    if(b.p_action==='rename')p.name=b.p_name;if(b.p_action==='move')Object.assign(p,{parent_id:b.p_target,sort_order:b.p_sort??p.sort_order});if(b.p_action!=='create')return r.fulfill({json:{ok:true,action:b.p_action,library_id:p.record_ref,folder_id:p.id,pending:false}});
    const id=U(30+s.rpc.length);if(!s.noMirror)s.folders.push({...f(1,null,b.p_name,'work',40),id,parent_id:p.id,sort_order:b.p_sort});
    return r.fulfill({json:{ok:true,action:'create',library_id:U(40),folder_id:s.noMirror?null:id,pending:!!s.noMirror}});});
  await page.route(u=>u.pathname.endsWith('/functions/v1/workspace-drive'),r=>r.fulfill({json:{ok:true,pending:0,more:false}}));
  await page.evaluate(()=>window.KPTURouter.go('basket'));await chooseBasketKind(page,'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 2');return s;
}

const menu=page=>page.locator('#noteDocMenu');
async function make(page,name='새것'){await menu(page).locator('[data-nx-new-in]').click();const ask=page.locator('.kptu-ask');await ask.locator('.kptu-ask-field').fill(name);await ask.locator('.kptu-ask-actions button').nth(1).click();await ask.waitFor({state:'detached'});}
const made=(page,box,name='새것')=>page.locator(`${box} [data-nx-folder]:not([inert]) .ft-name`).filter({hasText:new RegExp(`^${name}$`)}).filter({visible:true});
const TREE='[data-nx-tree]',PANE='#noteRows',NAMES={1:'맨 위 거울',2:'아래 거울',5:'빈 거울',4:'보통 폴더'};
const enterRoot=page=>page.locator(`${TREE} [data-nx-open="${U(1)}"]`).click();

for(const p of [1,2,5,4])test(`왼쪽 나무 우클릭 [새 폴더] → 바로 보임: ${NAMES[p]}`,async({page})=>{
  await boot(page,1280);
  if(p===2||p===5)await page.locator(`${TREE} [data-nx-tog="${U(1)}"]`).click();
  await openNoteFolderMenu(page,U(p),{root:TREE});await make(page);
  await expect(made(page,TREE)).toHaveCount(1);
});
for(const p of [2,5])test(`오른쪽 칸 줄 우클릭 [새 폴더] → 두 칸 모두 바로 보임: ${NAMES[p]}`,async({page})=>{
  await boot(page,1280);await enterRoot(page);
  await openNoteFolderMenu(page,U(p),{root:PANE});await make(page);
  await expect(made(page,PANE)).toHaveCount(1);await expect(made(page,TREE)).toHaveCount(1);
});
for(const p of [1,5])test(`들어간 폴더 빈칸 우클릭 [새 폴더] → 바로 보임: ${NAMES[p]}`,async({page})=>{
  await boot(page,1280);await enterRoot(page);
  if(p===5)await page.locator(`${PANE} [data-nx-open="${U(5)}"]`).click();
  await expect(page.locator(`${TREE} .ft-current, ${PANE}`).first()).toBeVisible();
  const b=await page.locator(PANE).boundingBox();await page.mouse.click(b.x+200,b.y+b.height+60,{button:'right'});await make(page);
  await expect(made(page,PANE)).toHaveCount(1);await expect(made(page,TREE)).toHaveCount(1);
});
for(const p of [1,2,5])test(`폰 412 ⋯ [새 폴더] → 바로 보임: ${NAMES[p]}`,async({page})=>{
  await boot(page,412);if(p!==1)await page.locator(`${PANE} [data-nx-open="${U(1)}"]`).tap();
  await openNoteFolderMenu(page,U(p),{root:PANE,tap:true});await make(page);
  await expect(made(page,PANE)).toHaveCount(1);
});
test('서버 답이 늦어도 줄이 먼저 보이고(누를 수 없음), 답이 오면 한 줄 그대로 진짜 폴더가 된다',async({page})=>{
  const s=await boot(page,1280);let go;s.hold=new Promise(r=>{go=r;});
  await enterRoot(page);await openNoteFolderMenu(page,U(2),{root:PANE});await make(page);
  const wait=page.locator(`${PANE} [data-nx-folder][inert]`);await expect(wait).toHaveCount(1);await expect(wait).toContainText('새것');
  go();await expect(wait).toHaveCount(0);await expect(made(page,PANE)).toHaveCount(1);
});
test('만들지 못하면 먼저 보인 줄을 거두고 알린다',async({page})=>{
  await boot(page,1280,{fail:true});await openNoteFolderMenu(page,U(1),{root:TREE});await make(page);
  await expect(page.locator('[data-note-folder-status]')).toHaveText('저장하지 못했어요. 잠시 뒤 다시 해 주세요.');
  await expect(page.locator('[data-nx-folder] .ft-name',{hasText:'새것'})).toHaveCount(0);
});
test('업무 자료에는 만들었는데 노트 쪽이 늦으면 저장 실패라고 하지 않는다',async({page})=>{
  await boot(page,1280,{noMirror:true});await openNoteFolderMenu(page,U(1),{root:TREE});await make(page);
  await expect(page.locator('[data-note-folder-status]')).toHaveText('업무 자료에 폴더를 만들었어요. 노트에는 조금 뒤 보여요.');
});
test('화면에 막 들어와 목록을 읽는 사이 만든 폴더가 늦게 온 옛 목록에 덮이지 않는다 · 다른 화면에서 만든 폴더도 들어오면 보인다',async({page})=>{
  const s=await boot(page,1280);
  await page.evaluate(()=>window.KPTURouter.go('home'));
  s.folders.push({...f(9,1,'다른 화면 폴더','work',19)});
  let free;s.gate=new Promise(r=>{free=r;});s.gated=0;
  await page.evaluate(()=>window.KPTURouter.go('basket',{sub:'note'}));
  await expect.poll(()=>s.gated).toBeGreaterThan(0);
  await openNoteFolderMenu(page,U(1),{root:TREE});await make(page);
  await expect(made(page,TREE)).toHaveCount(1);
  s.gate=null;free();
  await expect(made(page,TREE,'다른 화면 폴더')).toHaveCount(1);
  await expect(made(page,TREE)).toHaveCount(1);
});
test('거울 폴더 이름 바꾸기도 오른쪽 칸에 바로 반영되고, 업무 자료 화면에 폴더가 바뀌었다고 알린다',async({page})=>{
  await boot(page,1280);await page.evaluate(()=>{window.__told=0;window.addEventListener('kptu:library-folders-changed',()=>{window.__told++;});});
  await enterRoot(page);await openNoteFolderMenu(page,U(2),{root:PANE});
  await menu(page).locator('[data-nx-rename]').click();const ask=page.locator('.kptu-ask');await ask.locator('.kptu-ask-field').fill('바뀐 자료');await ask.locator('.kptu-ask-actions button').nth(1).click();
  await expect(made(page,PANE,'바뀐 자료')).toHaveCount(1);await expect(made(page,TREE,'바뀐 자료')).toHaveCount(0); // 왼쪽 나무의 맨 위는 접힌 그대로
  expect(await page.evaluate(()=>window.__told)).toBe(1);
});
