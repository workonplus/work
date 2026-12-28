// A3 INPUT-묻지않고버림(앱 점검 지시서 02, docs/design/app-audit/02, docs/design/regression-checklist.md): 쓰던 글을 말없이 버리지 않는다.
// 입력칸마다 글을 쓰고 ① 옆 항목을 누름 ② 다른 메뉴에 다녀옴 ③ 뒤로가기 ④ 뒤에서 온 갱신 신호 — 그 뒤에 '글이 그대로'이거나 '물음이 떴다'여야 한다(말없이 빈 칸이면 실패).
// 입력칸을 새로 만들면 아래 표(ORG_ROWS 또는 SCREEN_ROWS)에 한 줄 더한다. 쓴 것이 없으면 묻지 않는 것도 함께 본다. 이름·글은 모두 지어낸 것.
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
const FILE={name:'합성표.txt',mimeType:'text/plain',buffer:Buffer.from('합성')};
const attached=page=>page.locator('#wdInboxFiles');

const ORG_ROWS=[
  {name:'조직 기록 입력칸',ask:'새 기록',leavesQuietly:true,write:page=>box(page).fill(WRITTEN),kept:page=>expect(box(page)).toHaveValue(WRITTEN)},
  {name:'조직 기록 첨부만(글 없음)',ask:'첨부 파일',leavesQuietly:true,write:async page=>{await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표')},kept:async page=>{await expect(attached(page)).toBeVisible();await expect(attached(page)).toContainText('합성표')}},
  {name:'조직 기록 줄 [수정] 칸',layer:true,ask:'기록 수정',write:async(page,id)=>{const r=page.locator(`#wdUpdates [data-wd-up="u-${id}"]`);await r.locator('[data-wd-up-menu]').click({force:true});await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click();await r.locator('[data-wd-up-input]').fill(WRITTEN)},kept:page=>expect(page.locator('[data-wd-up-input]')).toHaveValue(WRITTEN)},
  {name:"조직 '지금' 문단 수정 칸",layer:true,ask:"'지금' 수정",write:async page=>{await page.locator('#wdNow [data-now-edit]').click();await page.locator('#wdNow [data-now-input]').fill(WRITTEN)},kept:page=>expect(page.locator('#wdNow [data-now-input]')).toHaveValue(WRITTEN)},
  {name:'조직 기본 정보 수정 칸',layer:true,ask:'기본 정보 수정',write:async page=>{await page.locator('#wdTab_basic').click();await page.locator('#wdEditBasic').click();await page.locator('#wdDescription').fill(WRITTEN)},kept:async page=>{await expect(page.locator('#wdDescription')).toBeVisible();await expect(page.locator('#wdDescription')).toHaveValue(WRITTEN)}},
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
  // 이슈 4877번: 창 안 수정 칸은 한 겹이라 뒤로가기가 그 칸만 닫으려 묻는다(공용 물음 [머물기]·[닫기]).
  if(r.layer){await expect(page.getByText('수정하던 내용을 저장하지 않고 닫을까요?',{exact:true})).toBeVisible();await page.getByRole('button',{name:'머물기',exact:true}).click()}
  else await expect.poll(()=>state.asked.length).toBe(2);
  const asked=r.layer?1:2;expect(state.asked).toHaveLength(asked);
  await expect(page.locator('#wdModal')).toBeVisible();await expect(title(page)).toHaveText(nameOf(id));await r.kept(page);
  // 같은 조직을 다시 열어도(검색 결과 등) 묻지 않고 그대로다.
  await callOpen(page,id);await page.waitForTimeout(300);await r.kept(page);expect(state.asked).toHaveLength(asked);
  // '예'면 옮기고, 새 조직의 칸은 비어 있으며 다시 묻지 않는다.
  state.answer=true;
  if(width===1280)await row(page,other).click();else await callOpen(page,other);
  await shown(page,other);expect(state.asked).toHaveLength(asked+1);
  await expect(box(page)).toHaveValue('');await expect(attached(page)).toBeHidden();
  await callOpen(page,id);await shown(page,id);expect(state.asked).toHaveLength(asked+1);await expect(box(page)).toHaveValue('');
  expect(state.posts).toEqual([]);expect(errors).toEqual([]);
});

// 접은 폰은 조직 창이 메뉴를 덮고 있어 창을 닫아야(위 ③의 물음) 다른 화면에 간다. 메뉴로 바로 나가는 것은 칸으로 붙은 폭(PC·펼친 폴드)이다.
for(const width of [1280,690])test(`${width} 조직 기록 입력칸: 다른 메뉴에 다녀오면 묻지 않고 글·첨부 그대로, 그 뒤 다른 조직을 열면 어느 조직 글인지 묻는다`,async({page})=>{
  const {state,errors}=await orgFixture(page,width);
  await openOrg(page,width,'ob');await box(page).fill(WRITTEN);
  await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표');
  const go=view=>page.evaluate(v=>{void window.KPTURouter.go(v)},view);
  await go('home');await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('home');await expect(page.locator('#wdModal')).toBeHidden();
  // 다른 화면 위에서 다른 조직을 연다: 묻고, 아니오면 열지 않는다.
  await callOpen(page,'oc');await expect.poll(()=>state.asked.length).toBe(1);
  expect(state.asked[0]).toContain('저장하지 않은 새 기록(합성 나 지부)이 있습니다.');await expect(page.locator('#wdModal')).toBeHidden();
  await go('team');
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

test('1280 타임라인 창에 쓰던 채 브라우저 뒤로가기: 옮기기 전에 한 번만 묻고, [머물기]면 그 조직·창 그대로, [나가기]면 또 묻지 않고 닫힌다',async({page})=>{
  const {state,errors}=await orgFixture(page,1280);await openOrg(page,1280,'oa');await openOrg(page,1280,'ob');
  const win=page.locator('#wdTimeModal'),ask=page.locator('.kptu-ask:visible',{hasText:'쓰던 내용을 저장하지 않고 나갈까요?'}),current=()=>page.evaluate(()=>window.KPTURouter.current);
  await page.locator('#wdTime').evaluate(d=>{d.open=true});
  await page.locator('#wdAddTime').click();await page.locator('#wdTimeBody').fill(WRITTEN);
  await page.evaluate(()=>{history.back()});await expect(ask).toBeVisible();expect(await current()).toBe('team');
  await ask.getByRole('button',{name:'머물기'}).click();await expect(ask).toBeHidden();
  await expect(win).toBeVisible();await expect(page.locator('#wdTimeBody')).toHaveValue(WRITTEN);await expect(title(page)).toHaveText(nameOf('ob'));
  await page.evaluate(()=>{history.back()});await expect(ask).toBeVisible();await ask.getByRole('button',{name:'나가기'}).click();
  await expect.poll(current).not.toBe('team');await expect(win).toBeHidden();
  expect(state.asked).toEqual([]);expect(state.posts).toEqual([]);expect(errors).toEqual([]);
});

test('1280 타임라인 창에 쓰던 채 다른 조직을 열면: 묻고, 이동하면 창도 닫힌다(다른 조직에 저장되지 않는다)',async({page})=>{
  const {state,errors}=await orgFixture(page,1280);await openOrg(page,1280,'ob');
  const win=page.locator('#wdTimeModal');
  await page.locator('#wdTime').evaluate(d=>{d.open=true});
  await page.locator('#wdAddTime').click();await page.locator('#wdTimeBody').fill(WRITTEN);
  await callOpen(page,'oa');await expect.poll(()=>state.asked.length).toBe(1);expect(state.asked[0]).toContain('타임라인 일정');
  await expect(win).toBeVisible();await expect(page.locator('#wdTimeBody')).toHaveValue(WRITTEN);await expect(title(page)).toHaveText(nameOf('ob'));
  state.answer=true;await callOpen(page,'oa');await shown(page,'oa');await expect(win).toBeHidden();
  expect(state.posts).toEqual([]);expect(errors).toEqual([]);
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

// 앱 [최신화]·당겨서 새로고침은 version-notice.js가 이 신호로 묻고(공용 작은 확인창 한 번), 저절로 새 판 바꾸기(quiet)는 쓰던 것이 있으면 하지 않는다.
test('새로고침: 앱의 최신화에는 쓰던 것이 있다고만 알리고(물음은 한 번), 브라우저 새로고침은 쓴 것이 있을 때만 브라우저가 묻는다',async({page})=>{
  const {state,errors}=await orgFixture(page,1280);await openOrg(page,1280,'oa');
  const unload=()=>page.evaluate(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented});
  const signal=quiet=>page.evaluate(quiet=>{const detail={projectDraft:false,otherDraft:false,quiet},ok=window.dispatchEvent(new CustomEvent('kptu:before-reload',{cancelable:true,detail}));return [ok,detail.otherDraft]},quiet);
  expect(await unload()).toBe(false);expect(await signal(true)).toEqual([true,false]);expect(await signal(false)).toEqual([true,false]);
  await page.locator('#wdInboxClip input[type=file]').first().setInputFiles(FILE);await expect(attached(page)).toContainText('합성표'); // 첨부만 있어도
  expect(await unload()).toBe(true);expect(await signal(true)).toEqual([true,true]);expect(await unload()).toBe(true);
  expect(await signal(false)).toEqual([true,true]);expect(await unload()).toBe(true);
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:drafts-discard',{detail:{waits:[]}})));expect(await unload()).toBe(false); // 앱의 물음에서 '저장 안 함'을 골랐다: 브라우저가 또 묻지 않는다
  await box(page).fill(WRITTEN);expect(await unload()).toBe(true);                     // '취소'하고 이어 쓰면 다시 지킨다
  expect(state.asked).toEqual([]);expect(errors).toEqual([]);
});

// ── 다른 화면의 입력칸 ── 사업영역 상세는 project-system-v3.spec.mjs('저장하지 않은 사업영역 내용'), [+ 추가] 여섯 창은 keep-open-on-resume.spec.mjs가 본다.
const refresh=page=>page.evaluate(()=>{for(const type of ['kptu:api-saved','kptu:documents-changed','kptu:meetings-changed','kptu:org-records-changed'])window.dispatchEvent(new CustomEvent(type,{detail:{}}));window.dispatchEvent(new Event('focus'))});
const SCREEN_ROWS=[
  {name:'할 일 빠른 입력',view:'tasks',field:page=>page.locator('#tasksView [data-quick-input]')},
  {name:'홈 일기 한 줄',view:'home',field:page=>page.locator('#journalRoot [data-journal-input]')},
];
for(const width of [1280,412])for(const r of SCREEN_ROWS)test(`${width} ${r.name}: 갱신 신호·다른 메뉴·뒤로가기 뒤에도 글이 그대로`,async({page})=>{
  await page.setViewportSize({width,height:860});const asked=[];page.on('dialog',d=>{asked.push(d.message());return d.dismiss()});
  await openHome(page);await clickView(page,r.view==='home'?'tasks':'home');await clickView(page,r.view);
  const field=r.field(page);await field.fill(WRITTEN);
  await refresh(page);await page.waitForTimeout(300);await expect(field).toHaveValue(WRITTEN);
  await clickView(page,'calendar');await clickView(page,r.view);await expect(field).toBeVisible();await expect(field).toHaveValue(WRITTEN);
  // STAB(#4131과 같은 까닭): 뒤로가기가 끝나는 때와 겹친 evaluate를 CI 브라우저가 'Execution context was destroyed'로 끊는다(문서는 그대로). 끊겨도 다시 묻는 waitForFunction으로 기다린다.
  await page.evaluate(()=>{history.back()});await page.waitForFunction(view=>window.KPTURouter.current!==view,r.view);
  await clickView(page,r.view);await expect(field).toBeVisible();await expect(field).toHaveValue(WRITTEN);expect(asked).toEqual([]);
});
