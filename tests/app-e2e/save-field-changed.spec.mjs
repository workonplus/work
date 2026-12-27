// 앱 점검 03 둘째(docs/design/app-audit/03 '나', RC7-07): 짧은 칸·한 줄·메모도 다른 기기에서 고친 것을 말없이 덮지 않는다.
// 화면에서 고치기를 열고 → 가짜 서버의 같은 줄을 바꾸고(다른 기기 흉내) → 저장하면 서버 것은 그대로, 쓴 것도 남고, [내 글로 저장]을 골라야 바뀐다.
// 다른 칸만 바뀐 것·혼자 연달아 저장한 것·답이 끊긴 내 저장은 막지 않는다. 이미 없는 줄은 저장됐다고 하지 않는다. 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {answerAsk,noticeText} from './helpers/small-notice.mjs';
import {strictTable} from './helpers/strict-table.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co',T0='2026-09-15T01:00:00.123456+00:00',T9='2026-09-20T01:00:00+00:00';
const CHANGED='그 사이 다른 곳에서 바뀌어 저장하지 않았어요. 입력은 남겨 뒀어요.';
const elsewhere=(row,change)=>Object.assign(row,change,{...(Object.hasOwn(row,'updated_at')?{updated_at:T9}:{})});
const inside=async l=>{await l.scrollIntoViewIfNeeded();expect(await l.evaluate(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.left>=0&&r.right<=innerWidth&&(hit===b||b.contains(hit))})).toBe(true)};
async function start(page,width,options={}){
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await openHome(page,options);return errors;
}

// ── 사업영역 ──
async function openArea(page,width){
  const errors=await start(page,width),db={errors};
  db.spaces=await strictTable(page,'app_spaces',[
    {id:'pa',workspace_id:'w',owner_id:'home-test',name:'합성 정책 사업',description:null,parent_id:null,status:'active',sort_order:10,created_at:T0,updated_at:T0,metadata:{project_system:'v2',management_version:2,color:'green'}},
    {id:'pb',workspace_id:'w',owner_id:'home-test',name:'합성 조직 사업',description:null,parent_id:null,status:'active',sort_order:20,created_at:T0,updated_at:T0,metadata:{project_system:'v2',management_version:2}}],
    {read:(q,rows)=>q.get('select')?.includes('milestones:')?rows.map(x=>({id:x.id,milestones:[]})):q.get('id')?null:rows});
  for(const t of ['sections','blocks','progress_updates','modules','workstreams','decisions','comments','milestones'])await page.route(new RegExp(`/rest/v1/app_project_${t}(\\?|$)`),r=>r.fulfill({json:[]}));
  await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
  await clickView(page,'projects');await page.locator('#projectGrid .ps3-plist [data-ps3-project="pa"]').click();await expect(page.locator('#ps3Body')).toHaveAttribute('data-project','pa');
  return db;
}
test('사업영역 ⋯ 메뉴: 연 채로 상세 자료가 다시 와도 닫히지 않는다',async({page})=>{
  const db=await openArea(page,1280),more=page.locator('#ps3Menu .ps3-more'),edit=page.locator('#ps3Menu [data-ps3-edit-project]');
  await more.locator('> summary').click();await expect(edit).toBeVisible();
  // 상세 칸이 정말 다시 그려진 것을 본 뒤(표시해 둔 첫 줄이 바뀜) 메뉴를 본다.
  await page.evaluate(()=>{document.querySelector('#ps3Body').firstElementChild.dataset.before='1';window.dispatchEvent(new CustomEvent('kptu:basket-notes-restored'))});
  await expect(page.locator('#ps3Body > [data-before]')).toHaveCount(0);
  await expect(more).toHaveAttribute('open','');await edit.click();await expect(page.locator('#ps3CreateModal')).toBeVisible();expect(db.errors).toEqual([]);
});
// 저장 뒤처럼 메뉴 글자가 바뀌어 다시 그려질 때도 같다: 막 연 메뉴가 닫히면 [수정]을 누를 수 없었다(여러 번 돌리기에서 드물게 30초 초과).
test('사업영역 ⋯ 메뉴: 연 채로 메뉴 내용이 바뀌어 다시 그려져도 닫히지 않고 새 내용을 보인다',async({page})=>{
  const db=await openArea(page,1280),row=db.spaces.rows[0],more=page.locator('#ps3Menu .ps3-more'),edit=page.locator('#ps3Menu [data-ps3-edit-project]');
  await more.locator('> summary').click();await expect(edit).toBeVisible();await expect(more.locator('[data-ps3-toggle-done]')).toHaveText('완료');
  await more.evaluate(el=>{el.dataset.same='1'});elsewhere(row,{status:'done'});
  await page.evaluate(()=>{document.querySelector('#ps3Body').firstElementChild.dataset.before='1';window.dispatchEvent(new CustomEvent('kptu:basket-notes-restored'))});
  await expect(page.locator('#ps3Body > [data-before]')).toHaveCount(0);
  await expect(more.locator('[data-ps3-toggle-done]')).toHaveText('완료 취소');
  await expect(more).toHaveAttribute('open','');await expect(more).toHaveAttribute('data-same','1');
  await edit.click();await expect(page.locator('#ps3CreateModal')).toBeVisible();expect(db.errors).toEqual([]);
});
test('사업영역 정보·접어 두기: 묶음 칸(metadata)의 다른 표시를 옛 값으로 되돌리지 않고, 손댄 칸이 바뀌었을 때만 고르게 한다',async({page})=>{
  const db=await openArea(page,1280),row=db.spaces.rows[0],modal=page.locator('#ps3CreateModal'),status=page.locator('#ps3CreateStatus');
  const openEdit=async()=>{await page.locator('#ps3Menu .ps3-more > summary').click();await page.locator('#ps3Menu [data-ps3-edit-project]').click();await expect(modal).toBeVisible()};
  // 다른 기기가 접어 두고 이름을 바꾼 뒤, 이 화면은 목표만 고친다.
  await openEdit();elsewhere(row,{name:'다른 이름',metadata:{...row.metadata,folded:true,weekly_summary:false}});
  await page.locator('#ps3CreateObjective').fill('내 목표');await page.locator('#ps3CreateSave').click();await expect(modal).toBeHidden();
  expect(row.metadata).toMatchObject({folded:true,weekly_summary:false,objective:'내 목표',color:'green'});expect(row.name).toBe('다른 이름');
  // 둘 다 이름을 고쳤으면 고르게 한다.
  await openEdit();await page.locator('#ps3CreateName').fill('내 이름');elsewhere(row,{name:'또 다른 이름',updated_at:T0});await page.locator('#ps3CreateSave').click();
  await expect(status).toContainText(CHANGED);await expect(page.locator('#ps3CreateName')).toHaveValue('내 이름');expect(row.name).toBe('또 다른 이름');
  await status.getByRole('button',{name:'내 글로 저장'}).click();await expect(modal).toBeHidden();expect(row.name).toBe('내 이름');expect(row.metadata.folded).toBe(true);
  // 접어 두기: 화면이 모르는 표시를 지우지 않는다.
  elsewhere(db.spaces.rows[1],{metadata:{...db.spaces.rows[1].metadata,objective:'다른 기기 목표'}});
  await page.locator('#projectGrid .ps3-plist [data-ps3-project="pb"]').click({button:'right'});await page.locator('#ps3FoldMenu [data-ps3-fold-action="fold"]').click();
  await expect.poll(()=>db.spaces.rows[1].metadata.folded).toBe(true);expect(db.spaces.rows[1].metadata.objective).toBe('다른 기기 목표');expect(db.errors).toEqual([]);
});

// ── 담당조직 ──
const org={id:'oa',workspace_id:'w',name:'합성 가 지부',organization_type:'지부',active:true,aliases:[],created_by:'home-test',updated_at:T0};
async function openOrg(page,width,{features}={}){
  const errors=await start(page,width,features?{features}:{}),db={errors};
  db.orgs=await strictTable(page,'app_suborganizations',[{...org}]);
  await page.route(SB+'/rest/v1/app_suborganization_assignees?**',r=>r.fulfill({json:[{user_id:'home-test',organization_id:'oa'}]}));
  await page.route(SB+'/rest/v1/app_suborganization_updates?**',r=>r.fulfill({json:[]}));
  db.time=await strictTable(page,'app_suborganization_timeline',[{id:'t1',organization_id:'oa',event_year:2026,event_date:'2026-09-01',category:'회의',title:'처음 일',summary:'처음 요약',occurrence_count:1,sort_order:0,created_at:T0,updated_at:T0}]);
  db.cases=await strictTable(page,'app_bargaining_cases',[{id:'c1',workspace_id:'w',organization_id:'oa',year:2026,kind:'wage',title:'합성 교섭',counterpart:'합성공사',status:'bargaining',demand_sent_on:null,first_session_on:null,broke_off_on:null,strike_right_on:null,tentative_on:null,signed_on:null,valid_from:null,valid_to:null,
    demand_summary:'처음 요구',employer_summary:null,agreed_summary:null,folder_id:null,deleted_at:null,created_at:T0,updated_at:T0,app_bargaining_mandates:[],app_bargaining_ratifications:[]}]);
  await clickView(page,'team');if(width<761)await page.locator('#soOrganizationList [data-so-org="oa"]').click();
  await expect(page.locator('#wdTitle')).toHaveText(org.name);return db;
}
for(const width of [1280,412])test(`${width} 조직 타임라인: 고친 칸이 그사이 바뀌었으면 묻고, 아니오면 창과 쓴 글이 그대로다`,async({page})=>{
  const db=await openOrg(page,width),row=db.time.rows[0],modal=page.locator('#wdTimeModal'),name=page.locator('#wdTimeName'),save=page.locator('#wdTimeSave');
  await page.evaluate(()=>{const d=document.querySelector('#wdTime');d.open=true;const m=document.querySelector('#wdMore');if(m&&'open' in m)m.open=true});
  const edit=async()=>{await page.locator('[data-wd-time-edit="t1"]').click();await expect(modal).toBeVisible()};
  await edit();await name.fill('내 일');elsewhere(row,{title:'다른 일'});await save.click();expect(await answerAsk(page,false)).toContain('내 글로 저장할까요?');
  await expect(modal).toBeVisible();await expect(name).toHaveValue('내 일');expect(row.title).toBe('다른 일');expect(db.time.patches).toEqual([]);
  await save.click();await answerAsk(page,true);await expect(modal).toBeHidden();expect(row.title).toBe('내 일');expect(db.time.patches).toHaveLength(1);
  // 손대지 않은 칸이 바뀐 것은 막지도 되돌리지도 않는다.
  await edit();await name.fill('내 둘째');elsewhere(row,{summary:'다른 요약',updated_at:T0});await save.click();await expect(modal).toBeHidden();expect(row).toMatchObject({title:'내 둘째',summary:'다른 요약'});
  await edit();await name.fill('내 셋째');row.id='gone';await save.click();await expect(page.locator('#toast')).toContainText('이미 없는 글');await expect(modal).toBeVisible();await expect(name).toHaveValue('내 셋째');
  expect(db.errors).toEqual([]);
});
// 저장하면 창이 먼저 닫히고 목록은 뒤에서 다시 읽는다. 그 답이 오기 전에 바로 다시 [수정]을 눌러도 방금 저장한 글에서 시작한다.
test('조직 타임라인: 저장 뒤 다시 읽기가 늦어도 바로 이어 고치면 방금 저장한 글이 보이고 묻지 않는다',async({page})=>{
  const db=await openOrg(page,1280),row=db.time.rows[0],modal=page.locator('#wdTimeModal'),name=page.locator('#wdTimeName'),save=page.locator('#wdTimeSave');
  await page.evaluate(()=>{document.querySelector('#wdTime').open=true;const m=document.querySelector('#wdMore');if(m&&'open' in m)m.open=true});
  const edit=async()=>{await page.locator('[data-wd-time-edit="t1"]').click();await expect(modal).toBeVisible()};
  let go,held=0;const gate=new Promise(r=>{go=r});
  await page.route(/\/rest\/v1\/app_suborganization_timeline\?/,async r=>{if(r.request().method()==='GET'){held++;await gate}return r.fallback()});
  await edit();await name.fill('내 일');await save.click();await expect(modal).toBeHidden();await expect.poll(()=>held).toBeGreaterThan(0);
  await edit();await expect(name).toHaveValue('내 일');await name.fill('내 둘째');go();
  await save.click();await expect(modal).toBeHidden();await expect(page.locator('.kptu-ask')).toHaveCount(0);
  expect(row.title).toBe('내 둘째');expect(db.time.patches).toHaveLength(2);expect(db.errors).toEqual([]);
});
test('조직 이름: 그사이 이름이 바뀌었으면 묻고, 다른 정보만 바뀌었으면 그대로 저장한다',async({page})=>{
  const db=await openOrg(page,1280),row=db.orgs.rows[0],modal=page.locator('#soEditModal'),name=page.locator('#soEditName');
  const edit=async()=>{await page.locator('#wdOrgMore').click();await page.getByRole('button',{name:'이름 바꾸기',exact:true}).click();await expect(modal).toBeVisible()};
  await edit();await name.fill('내 지부');elsewhere(row,{name:'다른 지부'});await page.locator('#soSaveOrg').click();await answerAsk(page,false);
  await expect(page.locator('#soEditStatus')).toContainText(CHANGED);await expect(name).toHaveValue('내 지부');expect(row.name).toBe('다른 지부');
  await page.locator('#soSaveOrg').click();await answerAsk(page,true);await expect(modal).toBeHidden();expect(row.name).toBe('내 지부');
  await edit();await name.fill('내 둘째 지부');elsewhere(row,{organization_type:'본부',updated_at:T0});await page.locator('#soSaveOrg').click();await expect(modal).toBeHidden();
  expect(row).toMatchObject({name:'내 둘째 지부',organization_type:'본부'});expect(db.errors).toEqual([]);
});
// 조직 상세 [기본 정보]: 손댄 칸만 보내고, 그 칸이 그사이 바뀌었으면 묻는다. 손대지 않은 칸을 옛 값으로 되돌리지 않는다.
test('조직 기본 정보: 고친 칸이 그사이 바뀌었으면 묻고, 다른 칸만 바뀌었으면 그 칸을 되돌리지 않고 저장한다',async({page})=>{
  const db=await openOrg(page,1280),row=db.orgs.rows[0],form=page.locator('#wdBasicForm'),rep=page.locator('#wdRep'),save=page.locator('#wdSave');
  await page.route(SB+'/rest/v1/app_profile_workplaces?**',r=>r.fulfill({json:[]}));
  const edit=async()=>{await page.evaluate(()=>{for(const d of document.querySelectorAll('#wdModal details'))if(d.querySelector('#wdEditBasic'))d.open=true});const tab=page.locator('#wdModal [data-wd-tab="basic"]');if(await tab.count())await tab.click();await page.locator('#wdEditBasic').click();await expect(form).toBeVisible()};
  await edit();await rep.fill('내 대표');elsewhere(row,{representative_name:'다른 대표'});await save.click();expect(await answerAsk(page,false)).toContain('내 글로 저장할까요?');
  await expect(page.locator('#wdState')).toContainText(CHANGED);await expect(page.locator('#wdState button')).toHaveCount(0);await expect(rep).toHaveValue('내 대표');expect(row.representative_name).toBe('다른 대표');expect(db.orgs.patches).toEqual([]);
  await save.click();await answerAsk(page,true);await expect(form).toBeHidden();expect(row.representative_name).toBe('내 대표');
  // 손대지 않은 칸(연락처)이 다른 곳에서 바뀐 것은 묻지 않고, 옛 값으로 되돌리지도 않는다.
  await edit();await rep.fill('내 둘째 대표');elsewhere(row,{contact:'02-000-0000',updated_at:T0});await save.click();await expect(form).toBeHidden();
  expect(row).toMatchObject({representative_name:'내 둘째 대표',contact:'02-000-0000'});
  expect(Object.keys(db.orgs.patches.at(-1)).sort()).toEqual(['representative_name','updated_at']);
  expect(db.errors).toEqual([]);
});
for(const width of [1280,412])test(`${width} 교섭 건 칸: 고친 칸이 그사이 바뀌었으면 쓴 글을 둔 채 고르게 하고, 연달아 고친 것은 막지 않는다`,async({page})=>{
  const db=await openOrg(page,width,{features:['bargaining']}),row=db.cases.rows[0],win=page.locator('#bgModal'),msg=win.locator('[data-bg-msg]'),box=win.locator('#bg_demand_summary');
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();await expect(win).toBeVisible();
  const type=async v=>{await box.fill(v);await box.blur()};
  await type('하나');await type('둘');await type('셋');await expect.poll(()=>row.demand_summary).toBe('셋');await expect(msg).toBeHidden();
  elsewhere(row,{demand_summary:'다른 기기 요구'});await type('내 요구');await expect(msg).toContainText(CHANGED);await expect(box).toHaveValue('내 요구');expect(row.demand_summary).toBe('다른 기기 요구');
  // 다른 칸은 그대로 저장되고, 고르기는 남아 있다.
  await win.locator('#bg_employer_summary').fill('회사 안');await win.locator('#bg_employer_summary').blur();await expect.poll(()=>row.employer_summary).toBe('회사 안');await expect(msg).toContainText(CHANGED);await expect(box).toHaveValue('내 요구');
  const mine=msg.getByRole('button',{name:'내 글로 저장'});await inside(mine);await mine.click();await expect.poll(()=>row.demand_summary).toBe('내 요구');await expect(msg).toBeHidden();
  elsewhere(row,{demand_summary:'또 다른 요구',updated_at:T0});await type('버릴 글');await msg.getByRole('button',{name:'바뀐 글 보기'}).click();await expect(box).toHaveValue('또 다른 요구');
  // 고르지 않고 닫으려 하면 묻는다(✕·Esc·뒤로가기). 아니오면 창과 쓴 글이 그대로, 닫으면 저장된 것처럼 남지 않는다.
  elsewhere(row,{demand_summary:'마지막 요구'});await type('안 고른 글');await expect(msg).toContainText(CHANGED);
  await win.locator('[data-bg-close]').click();expect(await answerAsk(page,false)).toContain('저장하지 않고 닫을까요?');await expect(win).toBeVisible();await expect(box).toHaveValue('안 고른 글');
  await page.keyboard.press('Escape');await answerAsk(page,false);await expect(win).toBeVisible();await expect(box).toHaveValue('안 고른 글');
  if(width<761){await page.goBack();await answerAsk(page,false);await expect(win).toBeVisible();await expect(box).toHaveValue('안 고른 글');await expect(msg).toContainText(CHANGED)}
  await win.locator('[data-bg-close]').click();await answerAsk(page,true);await expect(win).toBeHidden();
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();await expect(box).toHaveValue('마지막 요구');expect(row.demand_summary).toBe('마지막 요구');
  // 고를 것이 없으면 묻지 않고 닫힌다.
  await win.locator('[data-bg-close]').click();await expect(win).toBeHidden();await expect(page.locator('.kptu-ask')).toHaveCount(0);expect(db.errors).toEqual([]);
});
for(const width of [1280,412])test(`${width} 교섭 건 칸: 저장이 실패해도 쓴 글이 칸에 남고, 다시 시도하면 저장된다. 닫으려 하면 묻는다`,async({page})=>{
  const db=await openOrg(page,width,{features:['bargaining']}),row=db.cases.rows[0],win=page.locator('#bgModal'),msg=win.locator('[data-bg-msg]'),box=win.locator('#bg_demand_summary');
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();await expect(win).toBeVisible();
  db.cases.fail=1;await box.fill('실패한 내 글');await box.blur();await expect(msg).toContainText('저장하지 못했어요');await expect(msg).toContainText('입력은 남겨 뒀어요');
  await expect(box).toHaveValue('실패한 내 글');expect(row.demand_summary).toBe('처음 요구');expect(await msg.textContent()).not.toMatch(/저장하지 못했어요.*저장하지 못했어요/);
  await win.locator('[data-bg-close]').click();expect(await answerAsk(page,false)).toContain('저장하지 않고 닫을까요?');await expect(box).toHaveValue('실패한 내 글');
  const retry=msg.getByRole('button',{name:'다시 시도'});await inside(retry);await retry.click();await expect.poll(()=>row.demand_summary).toBe('실패한 내 글');await expect(msg).toBeHidden();
  // [되돌리기]면 서버 값으로. 고르는 단추(종류)는 지금처럼 실패하면 되돌린다.
  db.cases.fail=1;await box.fill('버릴 글');await box.blur();await msg.getByRole('button',{name:'되돌리기'}).click();await expect(box).toHaveValue('실패한 내 글');await expect(msg).toBeHidden();
  await win.locator('[data-bg-close]').click();await expect(win).toBeHidden();expect(row.demand_summary).toBe('실패한 내 글');expect(db.errors).toEqual([]);
});
test('교섭 건 칸: 쓰던 칸에 초점을 둔 채 뒤로가기·Esc로 닫혀도 쓴 글이 저장된다(PC)',async({page})=>{
  const db=await openOrg(page,1280,{features:['bargaining']}),row=db.cases.rows[0],win=page.locator('#bgModal'),box=win.locator('#bg_demand_summary');
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();await expect(win).toBeVisible();await box.fill('Esc 전에 쓴 글');await page.keyboard.press('Escape');await expect(win).toBeHidden();await expect.poll(()=>row.demand_summary).toBe('Esc 전에 쓴 글');
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();await expect(win).toBeVisible();await box.fill('뒤로가기 전에 쓴 글');await page.goBack();await expect.poll(()=>row.demand_summary).toBe('뒤로가기 전에 쓴 글');expect(db.errors).toEqual([]);
});
test('교섭 건 칸: 서버에는 들어갔는데 답이 끊긴 내 저장 뒤에 고쳐도 묻지 않는다',async({page})=>{
  const db=await openOrg(page,1280,{features:['bargaining']}),row=db.cases.rows[0],win=page.locator('#bgModal'),box=win.locator('#bg_demand_summary');
  await page.locator('#wdBargain').getByText('합성 교섭').first().click();db.cases.cut=1;await box.fill('끊긴 글');await box.blur();await expect(win.locator('[data-bg-msg]')).toContainText('저장하지 못했어요');await expect(box).toHaveValue('끊긴 글');expect(row.demand_summary).toBe('끊긴 글');
  await box.fill('다시 쓴 글');await box.blur();await expect.poll(()=>row.demand_summary).toBe('다시 쓴 글');await expect(win.locator('[data-bg-msg]')).toBeHidden();expect(db.errors).toEqual([]);
});
