import {testOrigin} from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {expectProjectTitle} from './helpers/screen-title.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import { openBasketUpdate } from './helpers/forget-view.mjs';
import {openForget} from './helpers/basket-kind.mjs';
// BUG-바구니연결해제: the same disconnect on four screens — organization detail, project detail, basket list, note screen.
// S71-71 RECORD-기록하나로: on the two detail screens it is the record's ⋯ [삭제] ('이 기록을 삭제할까요?' · '기록을 삭제했어요.'); the update stays.
// One confirmation ("○○ 연결을 해제할까요? 메모는 남아요"), one owner-RLS row delete, then 5 seconds of [되돌리기]
// that re-links through the existing app_basket_confirm_links RPC.
test.use({hasTouch:true});
const fixture=testOrigin+'/tests/app-e2e/basket-link-detail-fixture.html',SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// Report captures go to CAPTURE_DIR when it is set (docs/review/basket-disconnect), else the test output folder.
const shot=(info,name)=>process.env.CAPTURE_DIR?`${process.env.CAPTURE_DIR}/${name}`:info.outputPath(name);
async function tap(page,locator,width){await expect(locator).toBeVisible();if(width<761){await locator.tap();}else await locator.click();}
// S48-28: 확인은 공용 작은 확인창. 누른 뒤 [해제]를 누르고 확인창 글을 돌려준다.
const accept=async page=>[await answerAsk(page,true)];
const undo=page=>page.locator('[data-undo-notice]');

// ---- organization and project detail (shared detail fixture) ----
async function ready(page,kind){
 const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(fixture);await expect.poll(()=>page.evaluate(()=>window.__detailReady===true)).toBe(true);
 await page.evaluate(kind=>{const s=window.__detailState;s.notes[0].archived_at=null;s.notes[0].updated_at='2026-10-11T01:30:00Z';window.__went=[];window.KPTURouter.go=(view,options)=>window.__went.push([view,options]);window.__linkEvents=0;addEventListener('kptu:basket-links-changed',()=>window.__linkEvents++);
  if(kind==='project')for(const row of s.links){row.project_id=s.ids.project;row.organization_id=null}},kind);
 await page.evaluate(kind=>{const s=window.__detailState;return kind==='organization'?window.KPTUWorkplace.open(s.ids.org):window.KPTUProjects.open(s.ids.project)},kind);
 const host=page.locator(kind==='organization'?'#wdUpdates':'#ps3-progress [data-ps3-records]');await expect(host.locator('[data-basket-link]')).toHaveCount(2);
 return {errors,host,ids:await page.evaluate(()=>window.__detailState.ids)};
}
const deletes=page=>page.evaluate(()=>(window.__detailState.deletes||[]).map(path=>{const u=new URL(path,'https://fixture.invalid');return {table:u.pathname.split('/').pop(),params:Object.fromEntries(u.searchParams)};}));
const confirms=page=>page.evaluate(()=>window.__detailState.confirms||[]);
const menuItems=(page,id)=>page.locator(`#${id} button`).allTextContents();

for(const width of [390,1280])test(`organization detail: ⋯ [삭제] removes only the record (link) with one confirmation, [되돌리기] re-links ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,host,ids}=await ready(page,'organization'),row=host.locator(`[data-basket-link="${ids.link}"]`);
 const more=row.getByRole('button',{name:'기록 메뉴',exact:true});
 const box=await more.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await tap(page,more,width);await expect(page.locator('#basketLinkMenu')).toBeVisible();
 expect(await menuItems(page,'basketLinkMenu')).toEqual(['수정','댓글','삭제']); // S71-71 RECORD-기록하나로: 기록 ⋯ 한 벌
 if(width===390)await page.screenshot({path:info.outputPath('org-menu-390.png')});
 await tap(page,page.locator('#basketLinkMenu').getByRole('button',{name:'삭제',exact:true}),width);const messages=await accept(page);
 await expect(row).toHaveCount(0);expect(messages).toEqual(['이 기록을 삭제할까요?']);
 expect(await deletes(page)).toEqual([{table:'app_record_links',params:{id:'eq.'+ids.link,workspace_id:'eq.detail-workspace',select:'id'}}]);
 expect(await page.evaluate(n=>window.__detailState.notes.some(x=>x.id===n),ids.note)).toBe(true);
 // The notice sits inside the open dialog so its focus loop reaches [되돌리기].
 const notice=page.locator('#wdModal [data-undo-notice]');await expect(notice).toBeVisible();await expect(notice).toContainText('기록을 삭제했어요.');
 if(width===390)await page.screenshot({path:info.outputPath('org-undo-390.png')});
 await tap(page,notice.getByRole('button',{name:'되돌리기'}),width);
 await expect(notice).toContainText('연결을 되돌렸어요.');await expect(host.locator('[data-basket-link]')).toHaveCount(2);await expect(host).toContainText('연결 요약');
 expect(await confirms(page)).toEqual([{p_note_id:ids.note,p_note_updated_at:'2026-10-11T01:30:00Z',p_targets:[{kind:'organization',target_id:ids.org,reason:'직접 연결',summary:'연결 요약'}]}]);
 expect(await page.evaluate(()=>window.__detailState.links.length)).toBe(2);expect(errors).toEqual([]);
});

// S71-57 RECORD-잊지말기연결표시삭제: 잊지 말기에서 온 기록 줄은 눌러도 잊지 말기로 가지 않는다(링크·[업데이트 열기] 없음).
test('organization detail: tapping a record line that came from 잊지 말기 goes nowhere',async({page})=>{
 const {errors,host,ids}=await ready(page,'organization'),row=host.locator(`[data-basket-link="${ids.link}"]`);
 await expect(row.locator('a')).toHaveCount(0);
 await row.locator('[data-link-summary-text]').click();await expect(page.locator('#wdModal')).toBeVisible();
 expect(await page.evaluate(()=>window.__went)).toEqual([]);expect(await deletes(page)).toEqual([]);expect(errors).toEqual([]);
});

test('organization detail: cancelling the confirmation changes nothing and returns focus to ⋯',async({page})=>{
 const {errors,host,ids}=await ready(page,'organization'),row=host.locator(`[data-basket-link="${ids.link}"]`),more=row.getByRole('button',{name:'기록 메뉴',exact:true});
 await more.click();await page.locator('#basketLinkMenu').getByRole('button',{name:'삭제',exact:true}).click();await answerAsk(page,false);
 await expect(more).toBeFocused();await expect(more).toBeEnabled();await expect(host.locator('[data-basket-link]')).toHaveCount(2);await expect(undo(page)).toHaveCount(0);
 expect(await deletes(page)).toEqual([]);expect(await page.evaluate(()=>window.__linkEvents)).toBe(0);expect(errors).toEqual([]);
});

for(const width of [390,1280])test(`project detail: ⋯ holds [수정][메모][삭제]; the notice ends after 5 seconds ${width}`,async({page},info)=>{
 await page.setViewportSize({width,height:900});const {errors,host,ids}=await ready(page,'project'),row=host.locator(`[data-basket-link="${ids.link}"]`);
 await expect(row.locator('a')).toHaveCount(0);
 const more=row.getByRole('button',{name:'기록 메뉴',exact:true}),box=await more.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
 await expect(host.locator('[data-link-summary-edit],[data-link-note-delete]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await tap(page,more,width);await expect(page.locator('#ps3RecordMenu')).toBeVisible();expect(await menuItems(page,'ps3RecordMenu')).toEqual(['수정','댓글','삭제']);
 if(width===390)await page.screenshot({path:info.outputPath('project-menu-390.png')});
 await tap(page,page.locator('#ps3RecordMenu').getByRole('button',{name:'삭제',exact:true}),width);const messages=await accept(page);
 await expect(row).toHaveCount(0);expect(messages).toEqual(['이 기록을 삭제할까요?']);await expect(host.locator('[data-basket-link]')).toHaveCount(1);
 expect(await deletes(page)).toEqual([{table:'app_record_links',params:{id:'eq.'+ids.link,workspace_id:'eq.detail-workspace',select:'id'}}]);
 const notice=page.locator('#ps3DetailModal [data-undo-notice]');await expect(notice).toBeVisible();await expect(notice).toContainText('기록을 삭제했어요.');
 if(width===390)await page.screenshot({path:info.outputPath('project-undo-390.png')});
 // No undo: after 5 seconds the notice goes away and nothing is re-linked.
 await expect(notice).toHaveCount(0,{timeout:7000});expect(await confirms(page)).toEqual([]);await expect(host.locator('[data-basket-link]')).toHaveCount(1);expect(errors).toEqual([]);
});

test('project detail: [되돌리기] re-links the same project with its summary; a cancelled confirmation sends nothing',async({page})=>{
 const {errors,host,ids}=await ready(page,'project'),row=host.locator(`[data-basket-link="${ids.link}"]`),more=row.getByRole('button',{name:'기록 메뉴',exact:true});
 await more.click();await page.locator('#ps3RecordMenu').getByRole('button',{name:'삭제',exact:true}).click();await answerAsk(page,false);
 await expect(more).toBeFocused();expect(await deletes(page)).toEqual([]);await expect(undo(page)).toHaveCount(0);
 await more.click();await page.locator('#ps3RecordMenu').getByRole('button',{name:'삭제',exact:true}).click();await accept(page);await expect(row).toHaveCount(0);
 await page.locator('#ps3DetailModal [data-undo-notice]').getByRole('button',{name:'되돌리기'}).click();
 await expect(page.locator('#ps3DetailModal [data-undo-notice]')).toContainText('연결을 되돌렸어요.');await expect(host.locator('[data-basket-link]')).toHaveCount(2);await expect(host).toContainText('연결 요약');
 expect(await confirms(page)).toEqual([{p_note_id:ids.note,p_note_updated_at:'2026-10-11T01:30:00Z',p_targets:[{kind:'project',target_id:ids.project,reason:'직접 연결',summary:'연결 요약'}]}]);
 // A refused undo (here: the note was archived meanwhile) is said plainly and changes nothing.
 await page.evaluate(()=>{window.__detailState.confirmError='NOTE_ARCHIVED'});const again=host.locator('[data-basket-link]').first();
 await again.getByRole('button',{name:'기록 메뉴',exact:true}).click();await page.locator('#ps3RecordMenu').getByRole('button',{name:'삭제',exact:true}).click();await accept(page);await expect(host.locator('[data-basket-link]')).toHaveCount(1);
 await page.locator('#ps3DetailModal [data-undo-notice]').getByRole('button',{name:'되돌리기'}).click();
 await expect(page.locator('#ps3DetailModal [data-undo-notice]')).toContainText('보류한 글이라 연결을 되돌리지 못했어요.');await expect(host.locator('[data-basket-link]')).toHaveCount(1);
 await host.locator('[data-basket-link] .ps3-rec-text').first().click();await expect(page.locator('#ps3DetailModal')).toBeVisible();expect(await page.evaluate(()=>window.__went)).toEqual([]);
 expect(errors).toEqual([]);
});

// ---- basket list and note screen (real app shell, mocked API) ----
async function basket(page){
 const errors=[],deleted=[],confirmed=[];page.on('pageerror',e=>errors.push(e.message));
 const notes=[{id:'n',workspace_id:'w',raw_text:'연결된 메모\n둘째 줄',occurred_at:'2026-10-06T01:00:00Z',updated_at:'2026-10-06T01:30:00Z',ai_export_allowed:true,attachments:[]}];
 const links=[{id:'l1',note_id:'n',workspace_id:'w',status:'confirmed',summary:'조직 요약',organization_id:'o',project_id:null,organization:{name:'합성 조직'}},
  {id:'l2',note_id:'n',workspace_id:'w',status:'confirmed',summary:null,organization_id:null,project_id:'p',project:{name:'테스트 프로젝트'}},
  {id:'l3',note_id:'n',workspace_id:'w',status:'confirmed',summary:null,meeting_id:'m',meeting:{title:'합성 회의'}}];
 await openHome(page);
 await page.route(SB+'/rest/v1/app_notes**',r=>{const req=r.request(),u=new URL(req.url()),id=u.searchParams.get('id')?.slice(3);if(req.method()==='GET')return r.fulfill({json:id?notes.filter(n=>n.id===id):notes});return r.fallback();});
 await page.route(SB+'/rest/v1/app_record_links?**',r=>{const req=r.request(),u=new URL(req.url()),q=u.searchParams.get('note_id');
  if(req.method()==='DELETE'){const id=u.searchParams.get('id')?.slice(3);deleted.push(Object.fromEntries(u.searchParams));const i=links.findIndex(l=>l.id===id);const removed=i<0?[]:links.splice(i,1);return r.fulfill({json:removed.map(l=>({id:l.id}))});}
  // Detail screens read confirmed note links with the note embedded (basket-link-records.js readLinkRecords).
  if(q==='not.is.null'){const pick=key=>{const v=u.searchParams.get(key);return v?.startsWith('in.(')?v.slice(4,-1).split(','):null;},orgs=pick('organization_id'),projects=pick('project_id');
   return r.fulfill({json:links.filter(l=>(l.organization_id||l.project_id)&&(!orgs||orgs.includes(l.organization_id))&&(!projects||projects.includes(l.project_id))).map(l=>({id:l.id,workspace_id:'w',summary:l.summary,note_id:l.note_id,organization_id:l.organization_id,project_id:l.project_id,status:l.status,note:{id:'n',workspace_id:'w',occurred_at:notes[0].occurred_at,raw_text:notes[0].raw_text}}))});}
  if(!q||!q.startsWith('in.('))return r.fallback();const wanted=q.slice(4,-1).split(',');return r.fulfill({json:links.filter(l=>wanted.includes(l.note_id))});});
 await page.route(SB+'/rest/v1/rpc/app_basket_confirm_links',r=>{const body=JSON.parse(r.request().postData());confirmed.push(body);const t=body.p_targets[0];
  links.push({id:'l'+(9+confirmed.length),note_id:body.p_note_id,workspace_id:'w',status:'confirmed',summary:t.summary??null,organization_id:t.kind==='organization'?t.target_id:null,project_id:t.kind==='project'?t.target_id:null,...(t.kind==='organization'?{organization:{name:'합성 조직'}}:{project:{name:'테스트 프로젝트'}})});
  return r.fulfill({json:{ok:true,created:1,existing:0}});});
 return {errors,deleted,confirmed,links};
}
// S71-58 FORGET-처리전만: 연결된(처리한) 업데이트는 잊지 말기 목록에 없다 — 줄 칩 ×도 없다. 상세는 다른 화면이 여는 것과 같은 요청 길로 연다.
async function openList(page,width){await openForget(page);await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();await expect(page.locator('[data-basket-row="n"]')).toHaveCount(0);}
// The × paints 24px but answers anywhere in a 44px square around its center.
async function hitArea(locator){return locator.evaluate(el=>{const r=el.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;return [[-21,0],[21,0],[0,-21],[0,21]].every(([dx,dy])=>el.contains(document.elementFromPoint(cx+dx,cy+dy)));});}

for(const scheme of ['light','dark'])for(const width of [390,1280])test(`note screen: chip × disconnects, the notice ends after 5 seconds, the list matches (${scheme}) ${width}`,async({page},info)=>{
 await page.emulateMedia({colorScheme:scheme});await page.setViewportSize({width,height:900});const f=await basket(page);await openList(page,width);
 await openBasketUpdate(page,'n');const state=page.locator('[data-basket-detail] [data-basket-state]');await expect(page.locator('[data-basket-read-text]')).toBeVisible();
 const projectX=state.getByRole('button',{name:'테스트 프로젝트 연결 해제'});await expect(projectX).toBeVisible();await expect(state.getByRole('button',{name:'합성 조직 연결 해제'})).toBeVisible();
 await expect(state.getByRole('button',{name:/테스트 프로젝트$/})).toBeVisible();expect(await hitArea(projectX)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 if(width===390)await page.screenshot({path:shot(info,`note-chips-390-${scheme}.png`)});
 await tap(page,projectX,width);const messages=await accept(page);
 await expect(projectX).toHaveCount(0);expect(messages).toEqual(['테스트 프로젝트 연결을 해제할까요? 글은 남아요']);expect(f.deleted.map(d=>d.id)).toEqual(['eq.l2']);
 await expect(undo(page)).toBeVisible();await expect(page.locator('[data-basket-read-text]')).toBeVisible();
 if(width===390)await page.screenshot({path:shot(info,`note-undo-390-${scheme}.png`)});
 await expect(undo(page)).toHaveCount(0,{timeout:7000});expect(f.confirmed).toEqual([]);
 await expect(state.getByRole('button',{name:'합성 조직 연결 해제'})).toBeVisible();expect(f.errors).toEqual([]);
});

test('note screen: tapping a chip opens that project; its 🧺 line opens back the note',async({page})=>{
 const f=await basket(page);await openList(page,1280);await openBasketUpdate(page,'n');
 await page.locator('[data-basket-state] [data-basket-chip-open="l2"]').click();
 await expect(page.locator('#ps3DetailModal')).toBeVisible();await expectProjectTitle(page,'테스트 프로젝트',{contains:true});expect(f.deleted).toEqual([]);expect(f.errors).toEqual([]);
});

// 노트에서 연 조직·사업영역 창은 뒤로 한 번이면 그 노트로 돌아온다(PC에서는 조직 창이 남고 뒤의 노트가 닫혔다).
for(const [kind,link,modal] of [['조직','l1','#wdModal'],['사업영역','l2','#ps3DetailModal']])for(const width of [412,884,1280])test(`note screen: ${kind} chip, back once returns to the note ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});const f=await basket(page);await openList(page,width);await openBasketUpdate(page,'n');
 const text=page.locator('[data-basket-read-text]');await expect(text).toBeVisible();
 await page.locator(`[data-basket-state] [data-basket-chip-open="${link}"]`).click();await expect(page.locator(modal)).toBeVisible();
 await page.goBack();await expect(page.locator(modal)).toBeHidden();await expect(text).toBeVisible();expect(f.errors).toEqual([]);
});

// 요청 5553번: 뒤로 돌아온 뒤 [앞으로] → 뒤로를 되풀이해도 읽던 노트가 열린 채다(두 번째 뒤로부터 글이 닫힌 목록으로 지나갔다).
for(const width of [412,690,884,1280])test(`note screen: 조직 chip, back · forward · back keeps the note open ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});const f=await basket(page);await openList(page,width);await openBasketUpdate(page,'n');
 const text=page.locator('[data-basket-read-text]'),now=()=>page.evaluate(()=>window.KPTURouter.current);await expect(text).toBeVisible();
 await page.locator('[data-basket-state] [data-basket-chip-open="l1"]').click();await expect(page.locator('#wdModal')).toBeVisible();
 await page.goBack();await expect.poll(now).toBe('basket');await expect(text).toBeVisible();
 for(let n=0;n<2;n++){
  await page.goForward();await expect.poll(now).toBe('team');
  await page.goBack();await expect.poll(now).toBe('basket');await expect(text).toBeVisible();await expect(page.locator('#wdModal')).toBeHidden();
 }
 await page.goBack();await expect(text).toBeHidden();expect(await now()).toBe('basket');expect(f.errors).toEqual([]);
});

// 요청 5553번: 창 파일을 받는 사이 뒤로 가 노트만 닫으면 그 창이 목록 위에 뒤늦게 뜨지 않는다. 다시 누르면 열린다.
for(const [kind,link,file,modal] of [['조직','l1','workplace-detail.js','#wdModal'],['사업영역','l2','project-system-v3.js','#ps3DetailModal']])for(const width of [412,1280])test(`note screen: ${kind} chip, then back to the list while it loads — no late window ${width}`,async({page})=>{
 await page.setViewportSize({width,height:900});let free,asked=0;const gate=new Promise(r=>{free=r;});
 await page.route(`**/${file}*`,async r=>{asked++;await gate;await r.fallback();});
 const f=await basket(page);await openList(page,width);await openBasketUpdate(page,'n');
 const chip=page.locator(`[data-basket-state] [data-basket-chip-open="${link}"]`),text=page.locator('[data-basket-read-text]');
 await chip.click();await expect.poll(()=>asked).toBeGreaterThan(0);
 const onNote=kind==='조직'; // 조직은 화면부터 옮기고 창을 받으므로 뒤로 한 번이면 노트, 사업영역은 아직 노트 위라 노트가 닫힌다
 if(onNote)await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('team');
 await page.goBack();await expect(text).toBeVisible({visible:onNote});
 const came=page.waitForResponse(r=>r.url().includes(file));free();await came;await page.evaluate(()=>new Promise(r=>setTimeout(r,600)));
 await expect(page.locator(modal)).toBeHidden();await expect(page.locator('#areaWindow')).toBeHidden();
 if(!onNote)await openBasketUpdate(page,'n');await chip.click();await expect(page.locator(modal)).toBeVisible();expect(f.errors).toEqual([]);
});

test('a disconnect elsewhere re-reads the basket list underneath (shared event): a note with no link left comes back to 처리 전',async({page})=>{
 const f=await basket(page);await openList(page,1280);
 f.links.splice(0);await page.evaluate(()=>dispatchEvent(new Event('kptu:basket-links-changed')));
 await expect(page.locator('[data-basket-row="n"]')).toBeVisible();expect(f.errors).toEqual([]);
});

// Report captures of the two detail screens inside the real app shell, light and dark, at 390.
for(const scheme of ['light','dark'])test(`detail screens in the app: ⋯ menu and undo notice (${scheme}) 390`,async({page},info)=>{
 await page.emulateMedia({colorScheme:scheme});await page.setViewportSize({width:390,height:900});const f=await basket(page);await openList(page,390);
 await page.evaluate(async()=>{await window.KPTUViewLoader.load('team');await window.KPTUWorkplace.open('o');});
 const org=page.locator('#wdUpdates [data-basket-link="l1"]');await expect(org).toBeVisible();await expect(org).toContainText('조직 요약');
 await org.getByRole('button',{name:'기록 메뉴',exact:true}).click();await expect(page.locator('#basketLinkMenu')).toBeVisible();
 await page.screenshot({path:shot(info,`org-menu-390-${scheme}.png`)});
 await page.locator('#basketLinkMenu').getByRole('button',{name:'삭제',exact:true}).click();await accept(page);await expect(org).toHaveCount(0);
 await expect(page.locator('#wdModal [data-undo-notice]')).toBeVisible();await page.screenshot({path:shot(info,`org-undo-390-${scheme}.png`)});
 await page.locator('#wdModal [data-undo-notice]').getByRole('button',{name:'되돌리기'}).click();await expect(page.locator('#wdUpdates [data-basket-link]')).toHaveCount(1);
 await page.locator('[data-wd-close="wdModal"]').click();await expect(page.locator('#wdModal')).toBeHidden();
 await page.evaluate(async()=>{await window.KPTUViewLoader.load('projects');await window.KPTUProjects.open('p');});
 const project=page.locator('#ps3-progress [data-basket-link="l2"]');await expect(project).toBeVisible();
 await project.getByRole('button',{name:'기록 메뉴',exact:true}).click();await expect(page.locator('#ps3RecordMenu')).toBeVisible();
 await page.screenshot({path:shot(info,`project-menu-390-${scheme}.png`)});
 await page.locator('#ps3RecordMenu').getByRole('button',{name:'삭제',exact:true}).click();await accept(page);await expect(project).toHaveCount(0);
 await expect(page.locator('#ps3DetailModal [data-undo-notice]')).toBeVisible();await page.screenshot({path:shot(info,`project-undo-390-${scheme}.png`)});
 expect(f.deleted.map(d=>d.id)).toEqual(['eq.l1','eq.l2']);expect(f.confirmed).toHaveLength(1);expect(f.errors).toEqual([]);
});
