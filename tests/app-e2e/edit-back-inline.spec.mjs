// EBK2(이슈 4877번): 창·표 안에서 그 자리에 열리는 수정 칸 — 뒤로가기 한 번은 수정 칸만 닫고(창·화면·기록 칸은 그대로), 한 번 더 누르면 창이 닫히거나 앞 화면으로 간다.
// 쓰던 글이 바뀌었으면 [머물기]·[닫기]로 묻고, [취소]·[저장]으로 닫은 뒤에는 헛도는 뒤로가기가 없다(공용 edit-back.js createInlineEditBack). 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
const orgs=[['oa','합성 가 지부'],['ob','합성 나 지부'],['oc','합성 다 지부']].map(([id,name])=>({id,workspace_id:'w',name,active:true,created_by:owner,updated_at:stamp,aliases:[],description:'합성 설명'}));
const WRITTEN='합성 쓰던 글';

async function orgFixture(page,width){
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const state={asked:[],answer:false,posts:[],reads:0,gate:null,fail:false,updates:orgs.map(o=>({id:'u-'+o.id,organization_id:o.id,raw_text:'합성 기록 '+o.id,detail_text:null,occurred_at:stamp,doc:null}))};
  page.on('dialog',d=>{state.asked.push(d.message());return state.answer?d.accept():d.dismiss()});
  await openHome(page);
  const q=route=>new URL(route.request().url()).searchParams,json=(route,data,status=200)=>route.fulfill({status,json:data});
  await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const id=q(route).get('id');return json(route,id?orgs.filter(o=>'eq.'+o.id===id):orgs)});
  await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>json(route,q(route).get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner}))));
  await page.route(SB+'/rest/v1/app_suborganization_timeline?**',route=>json(route,[]));
  await page.route(/\/rest\/v1\/app_suborganization_updates(\?|$)/,async route=>{
    const req=route.request();
    if(req.method()==='POST'){const body=req.postDataJSON();state.posts.push(body);if(state.gate)await state.gate;if(state.fail)return json(route,{message:'합성 저장 실패'},500);const row={id:'n-'+state.posts.length,occurred_at:stamp,detail_text:null,doc:null,...body};state.updates.push(row);return json(route,[row],201)}
    if(Number(q(route).get('offset')||0))return json(route,[]);
    state.reads++;const id=q(route).get('organization_id')||'';return json(route,state.updates.filter(u=>id==='eq.'+u.organization_id));
  });
  await page.route(SB+'/rest/v1/app_org_key_people_briefs?**',route=>json(route,[{organization_id:'oa',workspace_id:'w',now_text:null,now_edited:'합성 지금 문단',now_edited_at:stamp,now_edited_seen:null}]));
  await clickView(page,'team');
  await expect(page.locator('#soOrganizationList [data-so-org="oa"]')).toBeVisible();
  return {state,errors};
}
const box=page=>page.locator('#wdInboxText'),title=page=>page.locator('#wdTitle');
const nameOf=id=>orgs.find(o=>o.id===id).name;
const row=(page,id)=>page.locator(`#soOrganizationList [data-so-org="${id}"]`);
// 조직을 다 읽어 입력칸이 보일 때까지.
async function shown(page,id){await expect(title(page)).toHaveText(nameOf(id));await expect(page.locator(`#wdUpdates [data-wd-up="u-${id}"]`)).toBeVisible();await expect(box(page)).toBeVisible();await expect(page.locator('#wdInboxDayChip button')).toBeVisible()}
// 여는 약속을 붙잡지 않고 걸기만 한다(결과는 화면으로 본다).
const callOpen=(page,id)=>page.evaluate(id=>{void window.KPTUWorkplace.open(id)},id);
async function openOrg(page,width,id){if(width>=600)await row(page,id).click();else{await expect(page.locator('#wdModal')).toBeHidden();await row(page,id).click()}await shown(page,id)}


const index=page=>page.evaluate(()=>window.navigation.currentEntry.index);
const back=page=>page.evaluate(()=>{history.back()});
const ask=page=>page.getByText('수정하던 내용을 저장하지 않고 닫을까요?',{exact:true});
const rowOf=(page,id)=>page.locator(`#wdUpdates [data-wd-up="u-${id}"]`);
const EDITS=[
 {name:'기록 줄',open:async(page,id)=>{await rowOf(page,id).locator('[data-wd-up-menu]').click({force:true});await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click()},form:'[data-wd-up-edit]',input:'[data-wd-up-input]',cancel:'[data-wd-up-cancel]'},
 {name:"'지금' 문단",open:page=>page.locator('#wdNow [data-now-edit]').click(),form:'[data-now-form]',input:'[data-now-input]',cancel:'[data-now-cancel]'},
 {name:'담당조직 정보',open:async page=>{await page.locator('#wdTab_basic').click();await page.locator('#wdEditBasic').click()},form:'#wdBasicForm',input:'#wdDescription',cancel:'#wdCancelBasic'},
];
for(const width of [344,412,880,1280])for(const e of EDITS)test(`EBK2 ${e.name} 수정 중 뒤로가기 = 수정 칸만 닫힘, 한 번 더 = 창 (${width})`,async({page})=>{
 const {state,errors}=await orgFixture(page,width);if(width>=600)await shown(page,'oa');await openOrg(page,width,'ob');
 const win=page.locator('#wdModal'),form=win.locator(e.form),input=win.locator(e.input);
 await page.waitForTimeout(100);const at=await index(page);
 // 바꾼 것이 없으면 묻지 않고 수정 칸만
 await e.open(page,'ob');await expect(input).toBeVisible();expect(await index(page)).toBeGreaterThan(at);await back(page);
 await expect(form).toBeHidden();await expect(win).toBeVisible();await expect(title(page)).toHaveText(nameOf('ob'));await expect.poll(()=>index(page)).toBe(at);
 // 쓰던 글이 있으면 묻는다: 머물기 = 그대로, 닫기 = 저장 없이 수정 칸만
 await e.open(page,'ob');await input.fill('합성 쓰던 글');await back(page);await expect(ask(page)).toBeVisible();
 await page.getByRole('button',{name:'머물기',exact:true}).click();await expect(ask(page)).toBeHidden();await expect(input).toHaveValue('합성 쓰던 글');
 await back(page);await expect(ask(page)).toBeVisible();await page.getByRole('button',{name:'닫기',exact:true}).last().click();
 await expect(form).toBeHidden();await expect(win).toBeVisible();await expect(win).not.toContainText('합성 쓰던 글');await expect.poll(()=>index(page)).toBe(at);
 // [취소]로 닫은 뒤에도 기록 칸이 남지 않는다: 뒤로가기 한 번 = 창 닫힘(폰) / 앞 조직(PC 칸)
 await e.open(page,'ob');await expect(input).toBeVisible();await win.locator(e.cancel).click();await expect(form).toBeHidden();await expect.poll(()=>index(page)).toBe(at);
 await back(page);
 if(width<600)await expect(win).toBeHidden();else await expect.poll(async()=>await win.isHidden()||await title(page).textContent()).not.toBe(nameOf('ob'));
 expect(state.asked).toEqual([]);expect(errors).toEqual([]);
});
for(const width of [412,1280])test(`EBK2 수정 칸 셋을 다 열어도 기록 칸은 하나: 뒤로가기마다 나중 것부터 닫고, 조직을 바꾸거나 창을 닫으면 헛도는 칸이 없다 (${width})`,async({page})=>{
 const {errors}=await orgFixture(page,width);if(width>=600)await shown(page,'oa');await openOrg(page,width,'ob');
 const win=page.locator('#wdModal');await page.waitForTimeout(100);const at=await index(page),openAll=async id=>{for(const e of EDITS)await e.open(page,id)};
 await openAll('ob');expect(await index(page)).toBe(at+1);
 for(const e of [...EDITS].reverse()){await back(page);await expect(win.locator(e.form)).toBeHidden();await expect(win).toBeVisible()}
 await expect.poll(()=>index(page)).toBe(at);
 await openAll('ob');await callOpen(page,'oc');await shown(page,'oc');for(const e of EDITS)await expect(win.locator(e.form)).toBeHidden();
 if(width<600){await back(page);await expect(win).toBeHidden();await openOrg(page,width,'oa');await openAll('oa');await page.locator('[data-wd-close="wdModal"]').click();await expect(win).toBeHidden();
  await page.waitForTimeout(300);await back(page);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).not.toBe('team')} // 창을 닫은 뒤의 뒤로가기는 앞 화면
 expect(errors).toEqual([]);
});
test('EBK2 기록 줄을 저장하면 한 겹도 함께 닫혀 뒤로가기 한 번 = 창 닫힘 (412)',async({page})=>{
 const {state,errors}=await orgFixture(page,412);
 await page.route(/\/rest\/v1\/app_suborganization_updates(\?|$)/,async route=>{const r=route.request();if(r.method()!=='PATCH')return route.fallback();const id=new URL(r.url()).searchParams.get('id').slice(3),row=state.updates.find(u=>u.id===id);Object.assign(row,r.postDataJSON());return route.fulfill({json:[row]})});
 await openOrg(page,412,'oa');await page.waitForTimeout(100);const at=await index(page);
 await EDITS[0].open(page,'oa');await page.locator('[data-wd-up-input]').fill('합성 고친 기록');await page.locator('[data-wd-up-save]').click();
 await expect(rowOf(page,'oa')).toContainText('합성 고친 기록');await expect(page.locator('[data-wd-up-edit]')).toHaveCount(0);await expect.poll(()=>index(page)).toBe(at);
 await back(page);await expect(page.locator('#wdModal')).toBeHidden();expect(errors).toEqual([]);
});

// 사업 보고 줄(biz-detail-window.js)·조직보고 줄(record-window-view.js): 부품을 실제 앱 화면에 붙여 라우터와 함께 본다(서버 값은 가짜).
const WEEK='2026-11-16';
async function mountBox(page,width,kind){
 await page.setViewportSize({width,height:860});const errors=[];page.on('pageerror',e=>errors.push(e.message));await openHome(page);
 // 화면 옮김의 기록 한 칸이 들어간 뒤에 세기 시작한다(PC에서 화면이 먼저 보이고 기록이 뒤에 들어가면 at이 한 칸 적게 잡혀 흔들렸다).
 const home=await index(page);await clickView(page,'team');await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('team');await expect.poll(()=>index(page)).toBe(home+1);
 await page.evaluate(async([kind,week])=>{
  const db={marks:[],records:[{id:'r1',space_id:'sp1',day:week,end_day:null,body:'합성 사업 기록 하나',source_kind:'user',source_id:null,created_at:week+'T01:00:00Z'}],
   ups:[{id:'r1',organization_id:'oa',raw_text:'합성 조직 기록 하나',occurred_at:week+'T03:00:00Z',end_day:null,source_kind:null,created_at:week+'T03:00:00Z'}]};
  const rt={context:{read:()=>({workspace:{id:'w'},user:{id:'u'}})},session:{read:()=>({user:{id:'u'}})},api:async(path,o={})=>{const m=(o.method||'GET').toUpperCase();
   if(path.includes('/app_business_records'))return m==='GET'?db.records:[];if(path.includes('/app_suborganization_updates'))return m==='GET'?db.ups:[];
   if(path.includes('/app_report_line_marks')){if(m==='GET')return db.marks;if(m==='POST'){const row={id:'mk'+(db.marks.length+1),report_body:null,choice:null,detail:null,updated_at:week+'T04:00:00Z',...o.body};db.marks.push(row);return [row]}if(m==='PATCH'){Object.assign(db.marks[0],o.body);return [db.marks[0]]}return []}
   return []}};
  const host=document.createElement('section');host.id='ebkHost';host.style.cssText='position:fixed;inset:60px 0 60px 0;z-index:60;background:var(--ds-surface,#fff);overflow:auto';document.querySelector('#appView').append(host);
  if(kind==='biz'){const {createBizDetailBox}=await import('/app/biz-detail-window.js');const b=createBizDetailBox({rt});host.append(b.el);await b.update({week,meetings:()=>[],hidden:null,tree:()=>[{project:{id:'sp1',name:'합성 사업 가'},depth:0}]})}
  else{const m=await import('/app/record-window-view.js');let msg='',ctl=null;const orgs=[{id:'oa',name:'합성 가 지부'}];const paint=()=>{host.innerHTML=m.windowTableHtml(ctl,orgs,{msg});};
   ctl=m.createRecordWindow({rt,workspaceId:'w',week,withEvents:false,repaint:()=>paint(),say:t=>{msg=t||'';const s=host.querySelector('[data-wl-status]');if(s)s.textContent=msg}});ctl.bind(host);await ctl.load(orgs);paint();ctl.afterPaint()}
 },[kind,WEEK]);
 await page.waitForTimeout(300);return errors;
}
const BOX={
 biz:{line:'[data-bd-line]',edit:'[data-bd-edit]',input:'[data-bd-field="body"]',add:null,cancel:'[data-bd-cancel]',save:'[data-bd-save]'},
 org:{line:'.rw-line',edit:'[data-rw-edit]',input:'[data-rw-field="body"]',add:'[data-rw-add="oa"]',cancel:'[data-rw-cancel]',save:'[data-rw-save]'},
};
for(const width of [412,1280])for(const kind of ['biz','org'])test(`EBK2 ${kind==='biz'?'사업 보고':'조직보고'} 줄 수정·[+ 쓰기] 중 뒤로가기 = 그 칸만 닫힘 (${width})`,async({page})=>{
 const errors=await mountBox(page,width,kind),b=BOX[kind],host=page.locator('#ebkHost'),input=host.locator(b.input),at=await index(page);
 const edit=async()=>{if(kind==='biz')await host.locator(b.line).first().locator('summary').last().click();await host.locator(b.edit).first().click();await expect(input).toBeVisible();await expect.poll(()=>index(page)).toBe(at+1)};
 await edit();await back(page);await expect(input).toHaveCount(0);await expect.poll(()=>index(page)).toBe(at);await expect(host.locator(b.line).first()).toBeVisible();
 await edit();await input.fill('합성 쓰던 글');await back(page);await expect(ask(page)).toBeVisible();await page.getByRole('button',{name:'머물기',exact:true}).click();await expect(ask(page)).toBeHidden();await expect(input).toHaveValue('합성 쓰던 글');
 await back(page);await page.getByRole('button',{name:'닫기',exact:true}).last().click();await expect(input).toHaveCount(0);await expect(host).not.toContainText('합성 쓰던 글');await expect.poll(()=>index(page)).toBe(at);
 await edit();await input.fill('합성 저장한 글');await host.locator(b.save).click();await expect(host.locator(b.line).first()).toContainText('합성 저장한 글');await expect.poll(()=>index(page)).toBe(at);
 if(b.add){await host.locator(b.add).click();await input.fill('합성 새 줄');await back(page);await expect(page.getByText('쓰던 내용을 저장하지 않고 닫을까요?',{exact:true})).toBeVisible();await page.getByRole('button',{name:'닫기',exact:true}).last().click()}
 await expect(input).toHaveCount(0);await expect.poll(()=>index(page)).toBe(at);expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('team');
 await back(page);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).not.toBe('team');expect(errors).toEqual([]);
});
