// INPUT-묻지않고버림(앱 점검 지시서 02, docs/design/app-audit/02, docs/design/regression-checklist.md): 쓰던 글을 말없이 버리지 않는다.
// 입력칸마다 글을 쓰고 ① 옆 항목을 누름 ② 다른 메뉴에 다녀옴 ③ 뒤로가기 ④ 뒤에서 온 갱신 신호 — 그 뒤에 '글이 그대로'이거나 '물음이 떴다'여야 한다(말없이 빈 칸이면 실패).
// 입력칸을 새로 만들면 아래 표(ORG_ROWS 또는 SCREEN_ROWS)에 한 줄 더한다. 쓴 것이 없으면 묻지 않는 것도 함께 본다. 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {answerAsk} from './helpers/small-notice.mjs';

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
const FILE={name:'합성표.txt',mimeType:'text/plain',buffer:Buffer.from('합성')};
const attached=page=>page.locator('#wdInboxFiles');

const ORG_ROWS=[
  {name:'조직 기록 입력칸',ask:'새 기록',leavesQuietly:true,write:page=>box(page).fill(WRITTEN),kept:page=>expect(box(page)).toHaveValue(WRITTEN)},
  {name:'조직 기록 첨부만(글 없음)',ask:'첨부 파일',leavesQuietly:true,write:async page=>{await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표')},kept:async page=>{await expect(attached(page)).toBeVisible();await expect(attached(page)).toContainText('합성표')}},
  {name:'조직 기록 줄 [수정] 칸',ask:'기록 수정',write:async(page,id)=>{const r=page.locator(`#wdUpdates [data-wd-up="u-${id}"]`);await r.locator('[data-wd-up-menu]').click({force:true});await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click();await r.locator('[data-wd-up-input]').fill(WRITTEN)},kept:page=>expect(page.locator('[data-wd-up-input]')).toHaveValue(WRITTEN)},
  {name:"조직 '지금' 문단 수정 칸",ask:"'지금' 수정",write:async page=>{await page.locator('#wdNow [data-now-edit]').click();await page.locator('#wdNow [data-now-input]').fill(WRITTEN)},kept:page=>expect(page.locator('#wdNow [data-now-input]')).toHaveValue(WRITTEN)},
  {name:'조직 기본 정보 수정 칸',ask:'기본 정보 수정',write:async page=>{await page.locator('#wdTab_basic').click();await page.locator('#wdEditBasic').click();await page.locator('#wdDescription').fill(WRITTEN)},kept:async page=>{await expect(page.locator('#wdDescription')).toBeVisible();await expect(page.locator('#wdDescription')).toHaveValue(WRITTEN)}},
];

for(const width of [1280,412])for(const r of ORG_ROWS)test(`${width} ${r.name}: 옆 조직·뒤로가기는 한 번 묻고 아니오면 그대로, 뒤에서 온 갱신은 묻지 않고 그대로`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);
  if(width===1280){await shown(page,'oa');await openOrg(page,width,'oc')} // 뒤로가기가 돌아갈 앞 조직
  const id=width===1280?'ob':'oa',other=width===1280?'oa':'ob';
  await openOrg(page,width,id);
  await r.write(page,id);await r.kept(page);
  // ④ 뒤에서 온 갱신 신호: 다시 읽어도 글은 그대로, 물음 없음.
  const reads=state.reads;
  await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('kptu:org-records-changed'))});
  await expect.poll(()=>state.reads).toBeGreaterThan(reads);await page.waitForTimeout(200);
  await r.kept(page);expect(state.asked).toEqual([]);
  // ① 옆 조직
  if(width===1280)await row(page,other).click();else await callOpen(page,other);
  await expect.poll(()=>state.asked.length).toBe(1);
  expect(state.asked[0]).toBe(`저장하지 않은 ${r.ask}이 있습니다. 저장하지 않고 이동할까요?`);
  await expect(title(page)).toHaveText(nameOf(id));await r.kept(page);
  if(width===1280)await expect(row(page,id)).toHaveAttribute('aria-current','true');
  // ③ 뒤로가기(PC = 앞 조직으로, 폰 = 창 닫기)
  await page.evaluate(()=>{history.back()});
  await expect.poll(()=>state.asked.length).toBe(2);
  await expect(page.locator('#wdModal')).toBeVisible();await expect(title(page)).toHaveText(nameOf(id));await r.kept(page);
  // 같은 조직을 다시 열어도(검색 결과 등) 묻지 않고 그대로다.
  await callOpen(page,id);await page.waitForTimeout(300);await r.kept(page);expect(state.asked).toHaveLength(2);
  // '예'면 옮기고, 새 조직의 칸은 비어 있으며 다시 묻지 않는다.
  state.answer=true;
  if(width===1280)await row(page,other).click();else await callOpen(page,other);
  await shown(page,other);expect(state.asked).toHaveLength(3);
  await expect(box(page)).toHaveValue('');await expect(attached(page)).toBeHidden();
  await callOpen(page,id);await shown(page,id);expect(state.asked).toHaveLength(3);await expect(box(page)).toHaveValue('');
  expect(state.posts).toEqual([]);expect(errors).toEqual([]);
});

for(const width of [1280,412])test(`${width} 조직 기록 입력칸: 다른 메뉴에 다녀오면 묻지 않고 글·첨부 그대로, 그 뒤 다른 조직을 열면 어느 조직 글인지 묻는다`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);
  await openOrg(page,width,'ob');await box(page).fill(WRITTEN);
  await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표');
  // 폰에서는 창이 메뉴를 덮으므로 창 안의 연결 줄처럼 openFrom으로 다른 화면에 간다.
  const go=view=>page.evaluate(([v,phone])=>{if(phone&&v!=='team')void window.KPTURouter.openFrom(v,()=>{});else void window.KPTURouter.go(v)},[view,width===412]);
  await go('home');await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('home');await expect(page.locator('#wdModal')).toBeHidden();
  // 다른 화면 위에서 다른 조직을 연다: 묻고, 아니오면 열지 않는다.
  await callOpen(page,'oc');await expect.poll(()=>state.asked.length).toBe(1);
  expect(state.asked[0]).toContain('저장하지 않은 새 기록(합성 나 지부)이 있습니다.');await expect(page.locator('#wdModal')).toBeHidden();
  await go('team');
  if(width===412)await openOrg(page,width,'ob');
  await shown(page,'ob');await expect(box(page)).toHaveValue(WRITTEN);await expect(attached(page)).toContainText('합성표');
  expect(state.asked).toHaveLength(1);expect(errors).toEqual([]);
});

for(const width of [1280,412])test(`${width} 쓴 것이 없거나 지웠으면 어느 길에서도 묻지 않는다`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);
  await openOrg(page,width,'oa');await box(page).fill('  \n ');
  await callOpen(page,'ob');await shown(page,'ob');
  // 수정 칸을 열기만 한 것도 쓴 것이 아니다.
  await page.locator('#wdNow [data-now-edit]').click();await page.locator('#wdTab_basic').click();await page.locator('#wdEditBasic').click();
  await callOpen(page,'oc');await shown(page,'oc');
  if(width===412){await page.evaluate(()=>{history.back()});await expect(page.locator('#wdModal')).toBeHidden()}
  await clickView(page,'home');expect(state.asked).toEqual([]);expect(errors).toEqual([]);
});

test('여러 칸에 써 두었어도 물음은 한 번, 폰 ✕도 같은 물음',async({page})=>{
  const {state,errors}=await orgFixture(page,412);await openOrg(page,412,'oa');
  await ORG_ROWS[4].write(page);await box(page).fill(WRITTEN);
  const x=page.locator('[data-wd-close="wdModal"]');
  await x.click();expect(state.asked).toEqual(['저장하지 않은 기본 정보 수정·새 기록이 있습니다. 저장하지 않고 이동할까요?']);
  await expect(box(page)).toHaveValue(WRITTEN);state.answer=true;await x.click();
  await expect(page.locator('#wdModal')).toBeHidden();expect(state.asked).toHaveLength(2);
  await openOrg(page,412,'oa');await expect(box(page)).toHaveValue('');expect(state.asked).toHaveLength(2);expect(errors).toEqual([]);
});

test("'지금' 문단: 쓴 뒤 Esc는 묻고, 안 썼으면 바로 닫힌다",async({page})=>{
  const {errors}=await orgFixture(page,1280);await openOrg(page,1280,'oa');
  const input=page.locator('#wdNow [data-now-input]'),pen=page.locator('#wdNow [data-now-edit]');
  await pen.click();await input.press('Escape');await expect(input).toHaveCount(0);await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await pen.click();await input.fill(WRITTEN);await input.press('Escape');
  expect(await answerAsk(page,false)).toBe('수정한 내용을 저장하지 않을까요?');await expect(input).toHaveValue(WRITTEN);
  await input.press('Escape');await answerAsk(page,true);await expect(input).toHaveCount(0);expect(errors).toEqual([]);
});

for(const width of [1280,412])test(`${width} 타임라인 작은 창: 쓰던 글이 있으면 ✕·뒤로가기가 묻고, 없으면 바로 닫힌다`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);await openOrg(page,width,'oa');
  const win=page.locator('#wdTimeModal'),x=page.locator('[data-wd-close="wdTimeModal"]');
  await page.locator('#wdTime').evaluate(d=>{d.open=true});
  await page.locator('#wdAddTime').click();await expect(win).toBeVisible();await x.click();await expect(win).toBeHidden();expect(state.asked).toEqual([]);
  await page.locator('#wdAddTime').click();await page.locator('#wdTimeBody').fill(WRITTEN);
  await x.click();expect(state.asked).toEqual(['저장하지 않은 타임라인 일정이 있습니다. 저장하지 않고 닫을까요?']);
  await expect(win).toBeVisible();await expect(page.locator('#wdTimeBody')).toHaveValue(WRITTEN);
  if(width===412){
    await page.evaluate(()=>{history.back()});await expect.poll(()=>state.asked.length).toBe(2);
    await expect(win).toBeVisible();await expect(page.locator('#wdTimeBody')).toHaveValue(WRITTEN);
    state.answer=true;await page.evaluate(()=>{history.back()});await expect(win).toBeHidden();
  }else{state.answer=true;await x.click();await expect(win).toBeHidden()}
  await expect(page.locator('#wdModal')).toBeVisible();await expect(title(page)).toHaveText(nameOf('oa'));expect(errors).toEqual([]);
});

for(const width of [1280,412])test(`${width} 저장을 누르고 바로 다른 조직: 묻지 않고 원래 조직에 저장된다`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);await openOrg(page,width,'oa');
  let open;state.gate=new Promise(r=>{open=r});
  await box(page).fill(WRITTEN);await page.locator('#wdInboxSave').click();await expect.poll(()=>state.posts.length).toBe(1);
  await callOpen(page,'ob');await shown(page,'ob');expect(state.asked).toEqual([]);await expect(box(page)).toHaveValue('');
  await box(page).fill('나 지부에 새로 쓰는 글');open();
  await expect(page.locator('#wdInboxSave')).toBeEnabled();
  expect(state.posts).toHaveLength(1);expect(state.posts[0]).toMatchObject({organization_id:'oa',raw_text:WRITTEN});
  await expect(box(page)).toHaveValue('나 지부에 새로 쓰는 글');await expect(page.locator('#wdInboxState')).toHaveText('');expect(errors).toEqual([]);
});

test('저장을 누르고 떠난 뒤 저장이 실패하면 알리고, 그 조직을 다시 열면 글이 돌아온다(다른 조직에 붙지 않는다)',async({page})=>{
  const {state}=await orgFixture(page,1280);await openOrg(page,1280,'oa');
  let open;state.gate=new Promise(r=>{open=r});state.fail=true;
  await box(page).fill(WRITTEN);await page.locator('#wdInboxSave').click();await expect.poll(()=>state.posts.length).toBe(1);
  await row(page,'ob').click();await shown(page,'ob');open();
  const notice=page.locator('#kptuNotice:not([hidden])');
  await expect(notice).toContainText('합성 가 지부 기록을 저장하지 못했어요. 쓴 글은 남아 있어요.');await expect(box(page)).toHaveValue('');
  await notice.getByRole('button',{name:'열기'}).click();
  await shown(page,'oa');await expect(box(page)).toHaveValue(WRITTEN);await expect(page.locator('#wdInboxState')).toHaveText('저장하지 못한 글이에요. 다시 저장해 주세요.');
  state.gate=null;state.fail=false;await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');await expect(box(page)).toHaveValue('');
  expect(state.posts.map(p=>[p.organization_id,p.raw_text])).toEqual([['oa',WRITTEN],['oa',WRITTEN]]);
});

test('저장하는 동안 이어 쓴 글은 지워지지 않는다',async({page})=>{
  const {state}=await orgFixture(page,1280);await openOrg(page,1280,'oa');
  let open;state.gate=new Promise(r=>{open=r});
  await box(page).fill(WRITTEN);await page.locator('#wdInboxSave').click();await expect.poll(()=>state.posts.length).toBe(1);
  await box(page).fill(WRITTEN+'\n이어 쓴 글');open();
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');await expect(box(page)).toHaveValue('이어 쓴 글');
});

test('새로고침: 앱의 최신화는 한 번만 묻고, 브라우저 새로고침은 쓴 것이 있을 때만 브라우저가 묻는다',async({page})=>{
  const {state}=await orgFixture(page,1280);await openOrg(page,1280,'oa');
  const unload=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented});
  const clean=()=>page.evaluate(()=>window.KPTUReloadGuard.clean());
  expect(await unload()).toBe(false);expect(await clean()).toBe(true);
  await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표'); // 첨부만 있어도
  expect(await unload()).toBe(true);expect(await clean()).toBe(false);
  expect(await page.evaluate(()=>window.KPTUReloadGuard.allow())).toBe(false);
  expect(await answerAsk(page,false)).toBe('저장하지 않은 내용이 있습니다. 저장하지 않고 최신화할까요?');
  await box(page).fill(WRITTEN);expect(await unload()).toBe(true); // 아니오 뒤 이어 쓰면 브라우저 새로고침도 다시 지킨다
  expect(await page.evaluate(()=>window.KPTUReloadGuard.allow())).toBe(false);await expect(page.locator('.kptu-ask')).toBeVisible();
  expect(state.asked).toEqual([]);                                     // 브라우저 확인창이 겹치지 않는다
  await Promise.all([page.waitForEvent('load'),answerAsk(page,true).catch(()=>{})]);
  expect(state.asked).toEqual([]);
});
