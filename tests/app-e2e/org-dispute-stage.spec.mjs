import {test,expect} from '@playwright/test';
import {openHome,defaultStageRows} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
// ORG-쟁의단계 화면(2026-10-24 사용자 결정): 조직 상세 '쟁의 단계' 한 줄(선택·달력 날짜·저장)과 접힌 단계 이력, 목록 꼬리표(모든 조직의 지금 단계 — 투쟁 중 주황·끝남 초록·평시 회색, ORG-단계꼬리표전부),
// 담당조직 화면 ⋯ › 쟁의 단계 관리(추가·이름 바꾸기·투쟁 중 켬/끔·순서·지우기 → 기본 단계로 이동). 서버는 가짜(저장 흐름만 확인). 이름은 모두 합성 값.
// 시계는 2026-10-06(화)로 고정 → 이번 주는 10.5~10.11.
// MNU2(요청 #3791 ⑤): 쟁의 단계 관리는 조직 관리 ⋯ [설정…] 창의 한 줄이다.
const openStageManager=async page=>{await page.locator('#soTeamMenu [data-so-settings]').click();await page.locator('#soSetSheet [data-so-set="stage"]').click();};
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
const orgs=[
 {id:'oa',workspace_id:'w',name:'합성 가 지부',active:true,created_by:owner,updated_at:stamp},
 {id:'ob',workspace_id:'w',name:'합성 나 지부',active:true,created_by:owner,updated_at:stamp}
];
async function fixture(page,{width,tables=true,seeded=true,period=true}){
 await page.setViewportSize({width,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const f=await openHome(page,{features:[]}); // MULTI-처음쓰는사람 ④: 운영자 기능 없는 계정(이 시험은 수집 기능 없는 ⋯ 메뉴를 본다)
 const db={stages:seeded?defaultStageRows():[],history:[],rpc:[],patches:[],hpatches:[],hdeletes:[],hposts:[],seq:0};
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('id');return json(route,id?orgs.filter(o=>'eq.'+o.id===id):orgs)});
 await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>{const q=new URL(route.request().url()).searchParams;return json(route,q.get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner})))});
 for(const t of ['app_suborganization_updates','app_notes','app_record_links'])await page.route(SB+`/rest/v1/${t}?**`,route=>json(route,[]));
 const current=orgId=>db.history.filter(h=>h.organization_id===orgId).sort((a,b)=>b.stage_date.localeCompare(a.stage_date)||b.created_at.localeCompare(a.created_at))[0];
 await page.route(/\/rest\/v1\/app_dispute_stages(\?|$)/,async route=>{
  const req=route.request(),url=new URL(req.url());
  if(!tables)return json(route,{code:'PGRST205',message:'Could not find the table in the schema cache'},404);
  if(req.method()==='GET')return json(route,db.stages);
  if(req.method()==='POST'){for(const b of [].concat(req.postDataJSON()))db.stages.push({id:'stage-new-'+(++db.seq),is_default:false,is_struggle:false,is_ending:false,created_at:'2026-10-06T00:00:00Z',...b});return json(route,[],201)}
  if(req.method()==='PATCH'){const id=url.searchParams.get('id').slice(3),b=req.postDataJSON();db.patches.push({id,...b});Object.assign(db.stages.find(s=>s.id===id),b);return json(route,[])}
  return route.continue();
 });
 await page.route(/\/rest\/v1\/app_suborganization_dispute_stages(\?|$)/,async route=>{
  const req=route.request(),url=new URL(req.url());
  if(!tables)return json(route,{message:'x'},404);
  // DB 20261024180000 적용 전: end_date 칸이 없으면 PostgREST는 400(42703).
  const noEnd=()=>json(route,{code:'42703',message:'column app_suborganization_dispute_stages.end_date does not exist'},400);
  if(req.method()==='GET'){if(!period&&/end_date/.test(url.searchParams.get('select')||''))return noEnd();return json(route,period?db.history:db.history.map(({end_date,...h})=>h))}
  if(req.method()==='POST'){const b=req.postDataJSON();db.hposts.push(b);if(!period&&'end_date' in b)return noEnd();if(b.end_date&&b.end_date<b.stage_date)return json(route,{code:'23514',message:'violates check constraint'},400);db.history.push({id:'h-'+(++db.seq),created_at:`2026-10-06T00:00:${String(db.seq).padStart(2,'0')}Z`,end_date:null,...b});return json(route,[],201)}
  if(req.method()==='PATCH'){if(!period)return noEnd();const id=url.searchParams.get('id').slice(3),b=req.postDataJSON();db.hpatches.push({id,...b});const h=db.history.find(x=>x.id===id);if(!h)return json(route,[]);Object.assign(h,b);return json(route,[h])}
  if(req.method()==='DELETE'){const id=url.searchParams.get('id').slice(3),gone=db.history.filter(h=>h.id===id);db.hdeletes.push(id);db.history=db.history.filter(h=>h.id!==id);return json(route,gone)}
  return route.continue();
 });
 await page.route(SB+'/rest/v1/rpc/app_dispute_stage_delete',async route=>{
  const b=route.request().postDataJSON();db.rpc.push(b);
  const stage=db.stages.find(s=>s.id===b.p_stage_id);
  if(!stage)return json(route,{ok:false,error:'STAGE_MISSING',moved:0});
  if(stage.is_default)return json(route,{ok:false,error:'DEFAULT_STAGE',moved:0});
  const at=orgs.map(o=>o.id).filter(id=>current(id)?.stage_id===stage.id);
  if(at.length&&!b.p_move_organizations)return json(route,{ok:false,error:'ORGS_AT_STAGE',moved:0,count:at.length,organization_ids:at});
  const base=db.stages.find(s=>s.is_default);
  for(const id of at)db.history.push({id:'h-'+(++db.seq),organization_id:id,stage_id:base.id,stage_name:base.name,stage_date:'2026-10-06',created_at:`2026-10-06T01:00:${String(db.seq).padStart(2,'0')}Z`});
  db.stages=db.stages.filter(s=>s.id!==stage.id);db.history.forEach(h=>{if(h.stage_id===stage.id)h.stage_id=null});
  return json(route,{ok:true,moved:at.length});
 });
 return {f,db,errors};
}
const row=(page,id)=>page.locator(`#soOrganizationList [data-so-org="${id}"]`);
async function openOrg(page,id,width){
 await clickView(page,'team');
 if(width<761)await row(page,id).click();
 else await row(page,id).click();
 await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText(orgs.find(o=>o.id===id).name);
}
const stageSelect=page=>page.locator('#wdStage [data-stage-select]');

for(const width of [390,1280])test(`단계 저장·이력·목록 꼬리표 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await openOrg(page,'oa',width);
 const line=page.locator('#wdStage');
 await expect(line).toContainText('쟁의 단계');await expect(stageSelect(page)).toHaveValue('stage-1');
 await expect(line.locator('[data-stage-save]')).toBeHidden();
 // 이름 줄 바로 아래, 기록 입력보다 위
 const y=await line.evaluate(el=>el.getBoundingClientRect().top),yi=await page.locator('#wdInbox').evaluate(el=>el.getBoundingClientRect().top);expect(y).toBeLessThan(yi);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 await stageSelect(page).selectOption({label:'쟁의발생 결의'});
 await expect(line.locator('[data-stage-date]')).toHaveValue('2026-10-06');
 await line.locator('[data-stage-date]').fill('2026-10-02');
 await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');
 expect(db.history).toHaveLength(1);expect(db.history[0]).toMatchObject({organization_id:'oa',stage_id:'stage-3',stage_name:'쟁의발생 결의',stage_date:'2026-10-02'});
 await expect(line.locator('summary')).toHaveText('단계 이력 1');
 await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('쟁의발생 결의');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveAttribute('data-so-stage','struggle');
 // 단계를 정하지 않은 조직도 기본 단계 꼬리표(회색)
 await expect(row(page,'ob').locator('.so-stage-tag')).toHaveText('교섭 시작 전');await expect(row(page,'ob').locator('.so-stage-tag')).toHaveClass(/is-quiet/);
 // 같은 단계를 다시 저장하면 날짜만 고친 것(줄이 늘지 않음)
 await line.locator('[data-stage-date]').fill('2026-10-03');await line.locator('[data-stage-save]').click();
 // 저장이 끝날 때까지(새 줄 넣기 → 옛 줄 지우기 → 다시 읽기) 기다린 뒤 다음 조작을 한다. 끝나기 전에 고르면 다시 그리기가 고른 값을 덮는다(기존 시험의 간헐 실패 원인).
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');await expect(line.locator('[data-stage-save]')).toBeHidden();
 expect(db.history).toHaveLength(1);expect(db.history[0].stage_date).toBe('2026-10-03');
 // 끝남: 이번 주(10.5~10.11)든 지난 주든 늘 초록 꼬리표
 await stageSelect(page).selectOption({label:'협약체결'});await line.locator('[data-stage-date]').fill('2026-10-05');await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');
 await expect(line.locator('summary')).toHaveText('단계 이력 2');
 await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('협약체결');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveClass(/is-end/);
 await line.locator('[data-stage-date]').fill('2026-10-04');await line.locator('[data-stage-save]').click(); // 지난 주로 고쳐도 꼬리표는 그대로
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');await expect(line.locator('[data-stage-save]')).toBeHidden();
 await expect(line.locator('summary')).toHaveText('단계 이력 2');
 await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('협약체결');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveClass(/is-end/);
 await line.locator('summary').click();
 await expect(line.locator('details')).toContainText('10.4 협약체결');await expect(line.locator('details')).toContainText('10.3 쟁의발생 결의');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

// S51-28 LIB-화면정리 ② 같은 종류 전수: 쟁의 단계 관리 창도 공용 '목록 고치기' 모양(⠿ · 이름 그 자리 고침 · 꼬리표 · ⋯ 메뉴, 맨 위 추가 칸, 지우기는 빨강 없이 한 번 묻기).
const rows=dlg=>dlg.locator('.le-list > .le-row');
async function act(page,row,label){await row.locator('.le-more').click();await page.locator('#stgMenu').getByRole('button',{name:label,exact:true}).click();}
for(const width of [390,1280])test(`쟁의 단계 관리: 추가·이름·투쟁 중·순서·삭제(기본 단계로 이동) ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await clickView(page,'team');
 await page.locator('#soTeamMore').click();
 await openStageManager(page);
 const dlg=page.locator('#soStageModal');await expect(dlg).toBeVisible();
 await expect(rows(dlg)).toHaveCount(11);await expect(dlg.locator('[data-le-count]')).toHaveText('11개');
 await expect(rows(dlg).first()).toContainText('교섭 시작 전');await expect(rows(dlg).first().locator('.le-tag')).toHaveText('기본');
 // 맨 위 추가 칸, 큰 버튼·빨강 없음, 기본 단계는 끌 손잡이 없음·메뉴는 이름 바꾸기만
 expect(await dlg.locator('#soStageBody > *').first().evaluate(el=>el.matches('form[data-stg-add-form]'))).toBe(true);
 await expect(dlg.locator('.danger')).toHaveCount(0);await expect(rows(dlg).first().locator('button.le-handle')).toHaveCount(0);
 await rows(dlg).first().locator('.le-more').click();await expect(page.locator('#stgMenu').getByRole('button')).toHaveText(['이름 바꾸기']);await page.keyboard.press('Escape');
 // 추가
 const addInput=dlg.locator('[data-stg-add-input]');
 await addInput.fill('교섭 중');await addInput.press('Enter');
 await expect(dlg.locator('[data-stg-msg]')).toContainText('같은 이름');
 await addInput.fill('합성 새 단계');await addInput.press('Enter');
 await expect(rows(dlg)).toHaveCount(12);
 const added=rows(dlg).last();await expect(added).toContainText('합성 새 단계');
 // 투쟁 중 켬 → 끝남 켬(투쟁 중은 같은 저장에서 꺼짐). 상태는 꼬리표로 보인다.
 await act(page,added,'투쟁 중 켜기');await expect(added.locator('[data-stg-tag="struggle"]')).toHaveText('투쟁 중');
 await act(page,added,'끝남 켜기');
 await expect(added.locator('[data-stg-tag="ending"]')).toHaveText('끝남');await expect(added.locator('[data-stg-tag="struggle"]')).toHaveCount(0);
 expect(db.stages.at(-1)).toMatchObject({is_struggle:false,is_ending:true});
 // 이름 바꾸기: 이름을 누르면 그 자리에서, 엔터 = 완료
 await added.locator('.le-name').click();
 const ren=dlg.locator('[data-stg-rename-input]');await expect(ren).toBeFocused();await ren.fill('합성 바뀐 단계');await ren.press('Enter');
 await expect(rows(dlg).last()).toContainText('합성 바뀐 단계');
 // 순서: 위 화살표로 한 칸 위로, 그리고 끌어서 맨 위 바로 아래로(폰은 꾹 눌러 끌기라 PC만 마우스로)
 await rows(dlg).last().locator('.le-handle').focus();await page.keyboard.press('ArrowUp');
 await expect(rows(dlg).nth(10)).toContainText('합성 바뀐 단계');
 if(width>=761){
  const grip=await rows(dlg).nth(10).locator('.le-handle').boundingBox(),target=await rows(dlg).nth(1).boundingBox();
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await page.mouse.down();
  await page.mouse.move(grip.x+grip.width/2,grip.y-10,{steps:4});await page.mouse.move(grip.x+grip.width/2,target.y+4,{steps:12});await page.mouse.up();
  await expect(rows(dlg).nth(1)).toContainText('합성 바뀐 단계');
  await expect(rows(dlg).first()).toContainText('교섭 시작 전');
  expect(db.stages.filter(s=>s.name==='합성 바뀐 단계')[0].sort_order).toBe(2);
 }
 // 조직 하나를 이 단계에 두고 지우기: 한 번 묻기(조직 이름과 옮겨 갈 기본 단계) → 기본 단계로 이동
 db.history.push({id:'hx',organization_id:'oa',stage_id:db.stages.find(s=>s.name==='합성 바뀐 단계').id,stage_name:'합성 바뀐 단계',stage_date:'2026-10-04',created_at:'2026-10-04T00:00:00Z'});
 await dlg.locator('button[aria-label="닫기"]').click();
 await page.locator('#soTeamMore').click();await openStageManager(page);
 const again=page.locator('#soStageModal .le-row',{hasText:'합성 바뀐 단계'});await expect(again).toBeVisible();
 // 창은 가진 내용으로 먼저 열리고 뒤에서 새로 읽는다: 위에서 서버에 바로 넣은 이력이 도착한 뒤에 지운다
 await expect.poll(()=>page.evaluate(async()=>(await import('/app/org-dispute-stage.js')).peekDisputeState()?.histories?.get('oa')?.some(h=>h.id==='hx'))).toBe(true);
 await act(page,again,'삭제');
 const ask=page.locator('.kptu-ask');await expect(ask).toContainText('합성 가 지부 1곳이 이 단계예요.');await expect(ask).toContainText('교섭 시작 전');await expect(ask.locator('.danger')).toHaveCount(0);
 expect(db.rpc).toEqual([]);
 await ask.locator('.kptu-ask-actions button').nth(1).click();
 await expect(rows(page.locator('#soStageModal'))).toHaveCount(11);
 expect(db.rpc).toEqual([{p_stage_id:expect.any(String),p_move_organizations:true}]);
 expect(db.history.at(-1)).toMatchObject({organization_id:'oa',stage_name:'교섭 시작 전',stage_id:'stage-1'});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

test('조직이 없는 단계를 삭제할 때는 알림 없이 한 번 확인 뒤 지움(기본 단계 삭제 불가)',async({page})=>{
 const {db}=await fixture(page,{width:390});
 await clickView(page,'team');await page.locator('#soTeamMore').click();await openStageManager(page);
 const dlg=page.locator('#soStageModal'),second=rows(dlg).nth(1),ask=page.locator('.kptu-ask');
 await act(page,second,'삭제');
 await expect(ask).toContainText('‘교섭 중’ 단계를 삭제할까요?');
 await ask.locator('.kptu-ask-actions button').nth(0).click();await expect(rows(dlg)).toHaveCount(11);expect(db.rpc).toEqual([]);
 await act(page,second,'삭제');await ask.locator('.kptu-ask-actions button').nth(1).click();
 await expect(rows(dlg)).toHaveCount(10);expect(db.rpc).toEqual([{p_stage_id:'stage-2',p_move_organizations:false}]);
});

for(const width of [390,1280])test(`표가 아직 없을 때는 '준비 중' 한 줄이고 화면은 그대로 ${width}px`,async({page})=>{
 const {errors}=await fixture(page,{width,tables:false});
 await clickView(page,'team');
 await page.locator('#soTeamMore').click();await openStageManager(page);
 await expect(page.locator('#soStageBody [data-stage-preparing]')).toBeVisible();
 await page.locator('#soStageModal button[aria-label="닫기"]').click();await expect(page.locator('#soStageModal')).toBeHidden();
 await openOrg(page,'oa',width);
 await expect(page.locator('#wdStage [data-stage-preparing]')).toHaveText('준비 중');
 await expect(page.locator('#wdStage select')).toHaveCount(0);
 await expect(page.locator('#soOrganizationList .so-stage-tag')).toHaveCount(0);
 expect(errors).toEqual([]);
});

for(const width of [390,1280])test(`기본 단계가 아직 없을 때: 보기만 해서는 쓰지 않고, 저장할 때 업종 없는 기본 5개가 채워진다(S67-51) ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width,seeded:false});
 await openOrg(page,'oa',width);
 await expect(page.locator('#wdStage [data-stage-select] option')).toHaveCount(5);
 await expect(page.locator('#wdStage [data-stage-select] option')).toHaveText(['시작 전','진행 중','주의 필요','완료','종료']);
 await expect(stageSelect(page)).toHaveValue('seed:시작 전');
 expect(db.stages).toEqual([]);
 await stageSelect(page).selectOption({label:'주의 필요'});
 await page.locator('#wdStage [data-stage-save]').click();
 await expect(page.locator('#wdStage [data-stage-msg]')).toHaveText('저장했어요.');
 expect(db.stages).toHaveLength(5);expect(db.stages[0]).toMatchObject({name:'시작 전',is_default:true});
 expect(db.stages.map(s=>s.name).join(' ')).not.toMatch(/교섭|쟁의|파업|임단협|협약/);
 expect(db.history).toHaveLength(1);expect(db.history[0]).toMatchObject({stage_name:'주의 필요',stage_id:db.stages[2].id});
 await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('주의 필요');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveAttribute('data-so-stage','struggle');
 expect(errors).toEqual([]);
});
test('기본 단계가 없을 때 관리 창을 처음 열면 기본 5개를 채운다(S67-51)',async({page})=>{
 const {db}=await fixture(page,{width:390,seeded:false});
 await clickView(page,'team');expect(db.stages).toEqual([]);
 await page.locator('#soTeamMore').click();await openStageManager(page);
 await expect(page.locator('#soStageModal .le-list > .le-row')).toHaveCount(5);expect(db.stages[0]).toMatchObject({name:'시작 전',is_default:true});
});

// ORG-쟁의단계 다듬기(2026-10-24 11:05~11:08): ① 단계 기간(끝 날짜) ② 이력 한 줄 수정·삭제 ③ 화면 전체 ⋯는 제목 '담당조직' 줄 오른쪽.
for(const width of [390,1280])test(`단계 기간 저장: [~ 끝 날짜] → 이력 '11.3 ~ 11.5', 끝 < 시작은 저장 전에 막음 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await openOrg(page,'oa',width);
 const line=page.locator('#wdStage');
 await expect(line.locator('[data-stage-end]')).toHaveCount(0);
 await stageSelect(page).selectOption({label:'파업 찬반투표'});
 await line.locator('[data-stage-date]').fill('2026-10-05');
 await line.locator('[data-stage-end-open]').click();
 await expect(line.locator('[data-stage-end]')).toBeFocused();
 await expect(stageSelect(page)).toHaveValue('stage-6');await expect(line.locator('[data-stage-date]')).toHaveValue('2026-10-05');
 await line.locator('[data-stage-end]').fill('2026-10-04');
 await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('끝 날짜는 시작 날짜와 같거나 뒤여야 해요.');
 expect(db.history).toEqual([]);
 await line.locator('[data-stage-end]').fill('2026-10-07');
 await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');
 expect(db.history).toHaveLength(1);expect(db.history[0]).toMatchObject({stage_name:'파업 찬반투표',stage_date:'2026-10-05',end_date:'2026-10-07'});
 await expect(line.locator('[data-stage-end]')).toHaveValue('2026-10-07');
 await line.locator('summary').click();
 await expect(line.locator('[data-stage-hrow] .wd-stage-htext')).toHaveText(['10.5 ~ 10.7 파업 찬반투표']);
 // 끝 날짜 없이 저장하면 하루(end_date 보내지 않음)
 await stageSelect(page).selectOption({label:'쟁의중'});await line.locator('[data-stage-date]').fill('2026-10-08');await line.locator('[data-stage-end]').fill('');
 await line.locator('[data-stage-save]').click();await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');
 expect(db.history[1]).toMatchObject({stage_name:'쟁의중',stage_date:'2026-10-08',end_date:null});
 await expect(line.locator('[data-stage-hrow] .wd-stage-htext').first()).toHaveText('10.8 쟁의중');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

for(const width of [390,1280])test(`이력 한 줄 ⋯ → 수정(단계·날짜·끝 날짜)·삭제(한 번 더 확인), 현재 단계 다시 계산 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 db.history.push({id:'h-a',organization_id:'oa',stage_id:'stage-2',stage_name:'교섭 중',stage_date:'2026-09-20',end_date:null,created_at:'2026-09-20T00:00:00Z'},
  {id:'h-b',organization_id:'oa',stage_id:'stage-3',stage_name:'쟁의발생 결의',stage_date:'2026-10-02',end_date:null,created_at:'2026-10-02T00:00:00Z'});
 await openOrg(page,'oa',width);
 const line=page.locator('#wdStage');
 await expect(stageSelect(page)).toHaveValue('stage-3');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('쟁의발생 결의');
 await line.locator('summary').click();
 const rowB=line.locator('[data-stage-hrow="h-b"]');
 await rowB.locator('[data-stage-hmore]').click();
 await expect(rowB.locator('.wd-stage-hsub button')).toHaveText(['수정','삭제']);
 // 고치기: 끝 < 시작은 막고, 바르게 고치면 PATCH 한 번
 await rowB.locator('[data-stage-hedit]').click();
 await expect(rowB.locator('[data-stage-hselect]')).toBeFocused();
 await rowB.locator('[data-stage-hselect]').selectOption({label:'파업 찬반투표'});
 await rowB.locator('[data-stage-hdate]').fill('2026-10-03');await rowB.locator('[data-stage-hend]').fill('2026-10-01');
 await rowB.locator('button[type=submit]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('끝 날짜는 시작 날짜와 같거나 뒤여야 해요.');expect(db.hpatches).toEqual([]);
 await rowB.locator('[data-stage-hend]').fill('2026-10-05');await rowB.locator('button[type=submit]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('이력을 수정했어요.');
 expect(db.hpatches).toEqual([{id:'h-b',stage_id:'stage-6',stage_name:'파업 찬반투표',stage_date:'2026-10-03',end_date:'2026-10-05'}]);
 await expect(line.locator('[data-stage-hrow="h-b"] .wd-stage-htext')).toHaveText('10.3 ~ 10.5 파업 찬반투표');
 await expect(stageSelect(page)).toHaveValue('stage-6');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('파업 찬반투표');
 await expect(line.locator('details')).toHaveAttribute('open','');
 // 지우기: 확인 단계 → 취소하면 그대로, 확인하면 DELETE 한 번, 현재 단계는 남은 최신 줄(교섭 중)
 await line.locator('[data-stage-hrow="h-b"] [data-stage-hmore]').click();await line.locator('[data-stage-hrow="h-b"] [data-stage-hdel]').click();
 await expect(line.locator('[data-stage-hrow="h-b"] .stg-confirm')).toContainText('이 줄을 삭제할까요?');
 await line.locator('[data-stage-hrow="h-b"] [data-stage-hcancel]').click();expect(db.hdeletes).toEqual([]);
 await line.locator('[data-stage-hrow="h-b"] [data-stage-hmore]').click();await line.locator('[data-stage-hrow="h-b"] [data-stage-hdel]').click();
 await line.locator('[data-stage-hrow="h-b"] [data-stage-hdel-yes]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('이력 한 줄을 삭제했어요.');
 expect(db.hdeletes).toEqual(['h-b']);
 await expect(stageSelect(page)).toHaveValue('stage-2');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveText('교섭 중');await expect(row(page,'oa').locator('.so-stage-tag')).toHaveClass(/is-quiet/);
 await expect(line.locator('summary')).toHaveText('단계 이력 1');
 // 마지막 줄까지 지우면 기본 단계(교섭 시작 전)
 await line.locator('[data-stage-hrow="h-a"] [data-stage-hmore]').click();await line.locator('[data-stage-hrow="h-a"] [data-stage-hdel]').click();await line.locator('[data-stage-hrow="h-a"] [data-stage-hdel-yes]').click();
 await expect(stageSelect(page)).toHaveValue('stage-1');await expect(line.locator('details')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});

for(const width of [390,1280])test(`끝 날짜 칸이 아직 없을 때(DB 적용 전): 읽기·하루짜리 저장은 그대로, 끝 날짜·수정은 저장 시 안내 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width,period:false});
 db.history.push({id:'h-a',organization_id:'oa',stage_id:'stage-3',stage_name:'쟁의발생 결의',stage_date:'2026-10-02',created_at:'2026-10-02T00:00:00Z'});
 await openOrg(page,'oa',width);
 const line=page.locator('#wdStage');
 await expect(stageSelect(page)).toHaveValue('stage-3');
 await expect(line.locator('[data-stage-end-open]')).toBeVisible(); // 숨기지 않음
 await stageSelect(page).selectOption({label:'파업 찬반투표'});await line.locator('[data-stage-end-open]').click();await line.locator('[data-stage-end]').fill('2026-10-09');
 await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toContainText('아직 준비 중');expect(db.history).toHaveLength(1);
 await line.locator('[data-stage-end]').fill('');await line.locator('[data-stage-save]').click();
 await expect(line.locator('[data-stage-msg]')).toHaveText('저장했어요.');expect(db.history).toHaveLength(2);expect('end_date' in db.hposts.at(-1)).toBe(false);
 await line.locator('summary').click();
 await line.locator('[data-stage-hrow="h-a"] [data-stage-hmore]').click();await line.locator('[data-stage-hrow="h-a"] [data-stage-hedit]').click();
 await expect(line.locator('[data-stage-msg]')).toContainText('아직 준비 중');await expect(line.locator('[data-stage-hform]')).toHaveCount(0);
 expect(db.hpatches).toEqual([]);
 expect(errors).toEqual([]);
});

// S71-35 ORG-조직관리로모으기: 맨 위 [+ 담당조직]은 없앴다(추가는 ⋯ 안 '새 담당조직') — 화면 단추는 ⋯ 하나.
// ORG-머리줄한줄(S70-53, 2026-11-25 사용자 폴드 사진): 폰·폴드(~760px)는 ⋯가 앱 머리 줄(이름·찾기 오른쪽) 끝 — 목록 위에 따로 한 줄을 차지하지 않는다.
// S71-59 UI-화면메뉴안으로(2026-11-26 사용자 "위치가 더 '조직관리' 화면 내로 들어와야. 지금은 전체 시스템 메뉴에 있는 느낌"): PC 틀(761px~)은
// 맨 위 줄이 아니라 화면 안 첫 줄(ORG-탭안보기메뉴 뒤로는 [조직·사업] 큰 탭 줄) 오른쪽 끝(공용 screen-tools.js lineSlot). 목록 HTML 안에는 없다.
// 단계 칩은 모든 폭에서 보인다(예전 ORG-담당조직버튼자리폴드 ② '폴드 펼침에서는 칩을 그리지 않음'은 거둠) — 좁으면 이름이 먼저 '…'.
const S70_53=process.env.S70_53_SHOTS;
for(const width of [390,412,690,884,900,1280])test(`조직 관리 ⋯ 자리(폰: 화면 이름 줄 끝, PC: 탭 줄 끝)·[+ 담당조직] 없음·단계 칩 보임 ${width}px`,async({page})=>{
 const {errors}=await fixture(page,{width});
 await clickView(page,'team');
 const more=page.locator('#soTeamMore');await expect(page.locator('#soAddOrg')).toHaveCount(0);await expect(more).toBeVisible();await expect(more).toHaveCount(1);
 await expect(page.locator('#soOrganizationList #soTeamMore, #soTeamSection #soAddOrg')).toHaveCount(0);
 await expect(page.locator('#soOrganizationList .so-stage-tag')).toHaveCount(orgs.length);
 const m=await more.boundingBox(),list=await page.locator('#soOrganizationList').boundingBox();
 if(width<761){
  const line=page.locator('#appView>.mobile-shell-header');
  await expect(line.locator('#soTeamMore')).toHaveCount(1);
  const L=await line.boundingBox();
  // 같은 줄 가운데, 줄 오른쪽 끝 가까이. 검색 칸과 겹치지 않는다.
  expect(Math.abs((m.y+m.height/2)-(L.y+L.height/2))).toBeLessThanOrEqual(3);expect(m.x+m.width).toBeLessThanOrEqual(L.x+L.width+1);
  expect(L.x+L.width-(m.x+m.width)).toBeLessThanOrEqual(8);
  const search=page.locator('.mobile-shell-search:visible').first();
  if(await search.count()){const s=await search.boundingBox();expect(s.x+s.width).toBeLessThanOrEqual(m.x+1)}
  // 따로 한 줄이 없다: 목록은 머리 줄 바로 아래(NAV-조직사업합침: 그 사이는 [조직·사업] 큰 탭 줄 하나 — 줄 아래 간격만), 오른쪽 상세 칸은 목록과 같은 높이.
  // V90-TB1(2026-12-08): [조직·사업] 큰 탭 줄은 하단바 위 가운데로 내려갔다 — 머리 줄 아래 바로 목록(줄 아래 간격만).
  const T=await page.locator('#teamView [data-orgbiz-tabs]').boundingBox();
  expect(T.y).toBeGreaterThan(list.y);
  expect(list.y-(L.y+L.height)).toBeLessThanOrEqual(16);
  if(width>=600){const pane=await page.locator('#wdDetailPane').boundingBox();expect(Math.abs(pane.y-list.y)).toBeLessThanOrEqual(1)}
 }else{
  // 맨 위 줄에는 없고, 탭 줄과 같은 줄 오른쪽 끝. 탭 줄 아래 바로 목록·상세 칸.
  // ORG-탭안보기메뉴(2026-11-29): PC에는 [목록|전체 표] 줄이 없다 — 그 줄 = [조직·사업] 큰 탭 줄(조직 관리 탭 안 보기 메뉴).
  await expect(page.locator('#appView>.app-topline #soTeamMore')).toHaveCount(0);
  await expect(page.locator('#teamView [data-screen-tools="line"] #soTeamMore')).toHaveCount(1);
  const tabs=await page.locator('#teamView [data-orgbiz-tabs] [data-view="team"]').boundingBox(),view=await page.locator('#teamView').boundingBox();
  expect(Math.abs((m.y+m.height/2)-(tabs.y+tabs.height/2))).toBeLessThanOrEqual(6);
  expect(view.x+view.width-(m.x+m.width)).toBeLessThanOrEqual(12);
  expect(m.x).toBeGreaterThan(tabs.x+tabs.width);
  expect(list.y-(tabs.y+tabs.height)).toBeLessThanOrEqual(16);
  const pane=await page.locator('#wdDetailPane').boundingBox();expect(Math.abs(pane.y-list.y)).toBeLessThanOrEqual(1);
 }
 // 칩 · › 는 줄 안, 이름은 '…'로 줄어도 칩은 남는다.
 for(const r of await page.locator('#soOrganizationList .so-row').evaluateAll(rows=>rows.map(row=>{const t=row.querySelector('.so-stage-tag').getBoundingClientRect(),c=row.querySelector('.kptu-list-chevron').getBoundingClientRect(),b=row.getBoundingClientRect();return {w:t.width,in:t.left>=b.left&&c.right<=b.right}})))expect(r.w).toBeGreaterThan(20),expect(r.in).toBe(true);
 if(S70_53)await page.screenshot({path:`${S70_53}/org-head-${width}.png`});
 await more.click();await expect(page.locator('#soTeamMenu [data-so-settings]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});
test('다른 화면으로 가면 조직 관리 ⋯는 빠지고, 폭이 바뀌면 맞는 줄로 옮겨 간다(칩은 그대로)',async({page})=>{
 const pcLine='#teamView [data-screen-tools="line"] #soTeamMore';
 await fixture(page,{width:1280});await clickView(page,'team');
 await expect(page.locator(pcLine)).toBeVisible();
 await page.setViewportSize({width:884,height:900});await expect(page.locator(pcLine)).toBeVisible();
 await expect(page.locator('#soOrganizationList .so-stage-tag')).toHaveCount(orgs.length);
 await page.setViewportSize({width:690,height:900});await expect(page.locator('.mobile-shell-header #soTeamMore')).toBeVisible();
 await expect(page.locator('#soOrganizationList .so-stage-tag')).toHaveCount(orgs.length);
 await page.setViewportSize({width:1280,height:900});await expect(page.locator(pcLine)).toBeVisible();
 await expect(page.locator('#appView>.app-topline #soTeamMore')).toHaveCount(0);
 await clickView(page,'calendar');
 await expect(page.locator('#soTeamMore')).toBeHidden();await expect(page.locator(`.app-topline #soTeamMore, .mobile-shell-header #soTeamMore, ${pcLine}`)).toHaveCount(0);
 await clickView(page,'team');await expect(page.locator(pcLine)).toBeVisible();
});
test('조직 관리 빈 곳 우클릭은 화면 ⋯ 메뉴를 연다 1280px',async({page})=>{
 await fixture(page,{width:1280});await clickView(page,'team');await expect(page.locator('#teamView [data-screen-tools="line"] #soTeamMore')).toBeVisible();
 // SPL1(2026-12-12): 두 칸 보기의 목록 칸은 창 남은 높이까지만 자라는 자기 스크롤 틀이다. 줄이 많아 칸이 창 아래 끝까지 차면 '목록 아래 빈 곳'은
 // 칸 안 마지막 줄 아래이고, 줄이 적어 칸이 줄 높이만큼이면 칸 바로 아래다(칸 안 아래 끝은 마지막 줄 위라 줄 우클릭이 된다).
 const pane=await page.locator('#soOrganizationList').boundingBox(),last=await page.locator('#soOrganizationList [data-so-org]').last().boundingBox();
 const paneBottom=pane.y+pane.height,lastBottom=last.y+last.height,y=paneBottom-lastBottom>=24?lastBottom+Math.min(40,(paneBottom-lastBottom)/2):paneBottom+40;
 expect(y,'빈 곳이 창 안').toBeLessThan(page.viewportSize().height);
 await page.mouse.click(pane.x+pane.width/2,y,{button:'right'});
 await expect(page.locator('#soTeamMenu [data-so-settings]')).toBeVisible();
});

// UI-PC손맛묶음 ⑦(2026-11-11 사용자 결정 B안): PC에서 고르지 않은 조직 줄 우클릭 = [열기] ─ 그 조직 일(MULTI-다른담당자맞춤 ①: 이름 바꾸기·담당 조직에서 제외 ─ 삭제) ─ [쟁의 단계 관리].
// [열기]는 그 조직을 오른쪽 상세로. 고른 줄 우클릭·⋯ 그냥 누르기는 지금 메뉴 그대로, 폰 폭은 공용 규칙대로 메뉴를 띄우지 않는다.
const menuLabels=page=>page.locator('#soTeamMenu button').allTextContents();
test('C9 조직 줄 우클릭: 고르지 않은 줄은 [열기]·[쟁의 단계 관리], [열기]는 오른쪽 상세를 그 조직으로 1280px',async({page})=>{
 const {errors}=await fixture(page,{width:1280});
 await clickView(page,'team');
 await expect(row(page,'ob')).toBeVisible();
 const target=await row(page,'ob').evaluate(el=>el.classList.contains('is-selected')?'oa':'ob');
 const box=await row(page,target).boundingBox();
 // MULTI-다른담당자맞춤 ②: 묶음이 있으면 줄 맨 앞에 끌기 손잡이 ⋮⋮(누르는 범위 44px)가 있어 이름 쪽(x 80)을 누른다.
 await row(page,target).click({button:'right',position:{x:80,y:box.height/2}});
 const menu=page.locator('#soTeamMenu');await expect(menu).toBeVisible();
 expect(await menuLabels(page)).toEqual(['열기','이름 바꾸기','보관','삭제','쟁의 단계 관리']);
 await expect(menu.locator('hr.so-menu-sep')).toHaveCount(3);
 await expect(menu.locator('button').first()).toBeFocused();
 if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/org-row-menu-1280.png`});
 // 메뉴는 누른 자리에(⋯ 밑이 아니라)
 const m=await menu.boundingBox();expect(Math.abs(m.x-(box.x+80))).toBeLessThanOrEqual(16);
 await menu.getByRole('button',{name:'열기',exact:true}).click();
 await expect(menu).toBeHidden();
 await expect(page.locator('#wdTitle')).toHaveText(orgs.find(o=>o.id===target).name);
 await expect(row(page,target)).toHaveClass(/is-selected/);
 // C9 ORG-목록줄메뉴없음(S71-08): 줄 ⋯가 없어도 고른 줄 우클릭 = 그 조직 메뉴([열기]만 빠짐 — 이미 오른쪽에 열려 있음)
 await row(page,target).click({button:'right',position:{x:80,y:box.height/2}});
 await expect(menu).toBeVisible();expect(await menuLabels(page)).toEqual(['이름 바꾸기','보관','삭제','쟁의 단계 관리']);
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 // 다른 줄 우클릭 → [열기] 붙음, 메뉴가 열린 채로 또 다른 줄을 우클릭해도 그 줄 기준
 const other=target==='oa'?'ob':'oa';
 await row(page,other).click({button:'right'});
 await expect(menu).toBeVisible();expect(await menuLabels(page)).toEqual(['열기','이름 바꾸기','보관','삭제','쟁의 단계 관리']);
 // ⋯ 그냥 누르기는 [열기] 없이
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 await page.locator('#soTeamMore').click();
 await expect(menu).toBeVisible();await expect.poll(()=>menuLabels(page)).toEqual(['새 담당조직','목록 구분 만들기','설정…','여러 개 선택','휴지통 0']);/* 휴지통 수는 답이 온 뒤 채운다(CC149) */ // 쓰는 법 줄 없음(HELP-쓰는법삭제). S71-35: 맨 위 '새 담당조직' ─ 부서·노조 묶음 만들기 ─ 그다음 원래 항목([묶음 만들기]부터)
 await page.keyboard.press('Escape');
 // 우클릭 메뉴의 [쟁의 단계 관리]도 그대로 열린다
 await row(page,other).click({button:'right'});
 await menu.getByRole('button',{name:'쟁의 단계 관리'}).click();
 await expect(page.locator('#soStageModal')).toBeVisible();
 expect(errors).toEqual([]);
});
test('조직 줄 우클릭: 폰 폭(412)은 메뉴를 띄우지 않는다',async({page})=>{
 const {errors}=await fixture(page,{width:412});
 await clickView(page,'team');
 await row(page,'oa').click({button:'right'});
 await page.waitForTimeout(300);
 await expect(page.locator('#soTeamMenu')).toHaveCount(0);
 if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/org-list-412.png`});
 await expect(page.locator('#wdModal')).toBeHidden();
 expect(errors).toEqual([]);
});

// ORG-목록단계칩위치(2026-11-25 사용자 "쟁의권확보 종료 교섭 중 이런게 우측 끝에 붙어야"): 단계 칩은 줄 오른쪽 끝 › 바로 앞.
// 줄 끝 = [칩 ·8· › ·8· 줄 끝](› 는 글자 폭만큼). ORG-단계오른쪽(S71-22, 사용자 "없앤 자리에 쟁의단계가 차고 들어가야지 … 우측 정렬"):
// S71-08에서 줄 ⋯를 지운 뒤 남던 빈 자리(8+32+8)를 없앴다. › 오른쪽 끝 = 묶음 머리줄 오른쪽 끝선(머리줄 ⋯ 끝, ⋯ 없으면 'N곳' 끝).
// 폰 폭 · PC 좁은 목록 칸(1280) · PC 넓은 목록 칸(1920). 폴드 폭(600~1023)은 칩을 그리지 않는다(위 시험).
for(const width of [390,1280,1920])test(`목록 줄 단계 칩이 줄 오른쪽 끝 › 바로 앞 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 db.history.push({id:'h-oa',organization_id:'oa',stage_id:'stage-3',stage_name:'쟁의발생 결의',stage_date:'2026-10-01',created_at:'2026-10-01T00:00:00Z',end_date:null});
 await clickView(page,'team');
 await expect(page.locator('#soOrganizationList .so-stage-tag')).toHaveCount(orgs.length);
 const rows=await page.evaluate(()=>{const r=el=>el.getBoundingClientRect();const head=document.querySelector('#soOrganizationList .so-group-heading');
  return [...document.querySelectorAll('#soOrganizationList .so-row')].map(row=>{const tag=r(row.querySelector('.so-stage-tag')),chev=r(row.querySelector('.kptu-list-chevron')),box=r(row);
   const end=head?r(head.querySelector('.so-group-more')||head.querySelector('.so-group-count')).right:null;
   return {tagToChev:chev.left-tag.right,chevW:chev.width,chevToEnd:box.right-chev.right,tagToEnd:box.right-tag.right,rowMenus:row.querySelectorAll('.more-dots').length,headVsChev:end==null?0:Math.abs(end-chev.right)}})});
 // 바꾸기 전·후 사진(PR 본문용): ORG_CHIP_SHOTS=폴더
 if(process.env.ORG_CHIP_SHOTS)await page.locator('#soOrganizationList').screenshot({path:`${process.env.ORG_CHIP_SHOTS}/org-chip-${width}.png`});
 expect(rows).toHaveLength(orgs.length);
 for(const x of rows){
  expect(x.tagToChev,'칩 → ›').toBeGreaterThanOrEqual(0);expect(x.tagToChev,'칩 → ›').toBeLessThanOrEqual(8.5);
  expect(x.chevW,'› 폭').toBeLessThanOrEqual(12);
  // 줄 ⋯는 없고(S71-08), 그 자리도 비워 두지 않는다: 칩 오른쪽 끝 → 줄 끝은 › 폭 + 8 + 8 이내, › → 줄 끝은 8.
  expect(x.rowMenus,'줄 ⋯ 없음').toBe(0);expect(x.chevToEnd,'› → 줄 끝').toBeLessThanOrEqual(8.5);
  expect(x.tagToEnd,'칩 → 줄 끝').toBeLessThanOrEqual(x.chevW+16.5);
  expect(x.headVsChev,'머리줄 오른쪽 끝선 = › 끝').toBeLessThanOrEqual(1);
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 expect(errors).toEqual([]);
});
