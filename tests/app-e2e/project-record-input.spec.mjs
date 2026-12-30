import { test, expect } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { openHome } from './helpers/home-entry.mjs';
import { clickView } from './helpers/shell-navigation.mjs';
import {expectProjectTitle,projectColorDot} from './helpers/screen-title.mjs';

// PRJ-기록입력: project detail redesign. The real app runs in Chromium; only the Supabase REST and Google Tasks boundaries are synthetic.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const dir='docs/review/prj-record-input';
const owner='home-test',workspace='w',stamp='2026-09-01T01:00:00Z';
// openHome fixes the browser clock at 2026-10-06T01:00:00Z (10.6 in Seoul).
const NOW=Date.parse('2026-10-06T01:00:00Z');
const seoulKey=(ms=NOW)=>new Date(ms+9*3600000).toISOString().slice(0,10);
const shortDay=key=>{const [y,m,d]=key.split('-').map(Number);return (y===Number(seoulKey().slice(0,4))?'':y+'.')+m+'.'+d};
const project=(id,name,extra={},metadata={})=>({id,name,workspace_id:workspace,owner_id:owner,created_by:owner,parent_id:null,status:'active',visibility:'private',sort_order:10,created_at:stamp,updated_at:stamp,description:'- 하위 하나 - 하위 둘',...extra,metadata:{project_system:'v2',objective:'- 하위 하나 - 하위 둘',color:'green',...metadata}});
const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>key.includes('.')||(value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key])):value==='is.null'?row[key]==null:true)));

function seed({records=true}={}){
  const tables={
    app_spaces:[project('main','민자철도 대응'),project('kid-a','국회 토론회',{parent_id:'main',sort_order:11}),project('kid-b','현장 조직',{parent_id:'main',sort_order:12})],
    app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_comments:[],app_project_milestones:[],
    app_documents:[{id:'doc-1',project_id:'main',title:'국토부 답변서',category:'정부자료',document_date:'2026-09-14',drive_url:'https://example.org/doc-1'}],
    app_record_links:[{google_task_id:'g1',project_id:'main',status:'confirmed',task_completed:false},{google_task_id:'g2',project_id:'main',status:'confirmed',task_completed:false}],
    app_suborganizations:[],app_suborganization_assignees:[],app_profiles:[{user_id:owner,display_name:'테스트 사용자'}],
  };
  const soon=new Date(Date.parse(seoulKey()+'T03:00:00Z')+5*86400000).toISOString();
  tables.app_project_milestones.push({id:'mile-1',project_id:'main',title:'국회 토론회',milestone_type:'action',status:'planned',start_at:soon,created_by:owner});
  const basket=[];
  if(records){
    tables.app_project_workstreams.push(
      {id:'ws-old',project_id:'main',title:'정책 대응',phase:'follow_up',sort_order:10,created_at:'2026-09-02T01:00:00Z'},
      {id:'ws-empty',project_id:'main',title:'빈 옛 항목',phase:'done',sort_order:20,created_at:'2026-09-05T01:00:00Z'});
    tables.app_project_progress_updates.push(
      {id:'pu-old',project_id:'main',workstream_id:'ws-old',author_id:owner,status_label:'후속조치',summary:'국토부 협의 시작',next_step:'자료 요청',effective_on:'2026-09-10',created_at:'2026-09-10T01:00:00Z',metadata:{}},
      {id:'pu-new',project_id:'main',workstream_id:null,author_id:owner,status_label:null,summary:'토론회 발제자 확정',next_step:null,effective_on:'2026-10-03',created_at:'2026-10-03T01:00:00Z',metadata:{}});
    basket.push({id:'bl-1',workspace_id:workspace,summary:'현장 간부 면담 결과 정리',note_id:'note-1',organization_id:null,project_id:'main',status:'confirmed',note:{id:'note-1',workspace_id:workspace,occurred_at:'2026-09-20T05:00:00Z',raw_text:'면담 원문'}});
  }
  return {tables,basket};
}

async function fixture(page,{width=390,records=true,scheme='light'}={}){
  await page.setViewportSize({width,height:900});
  await page.emulateMedia({colorScheme:scheme});
  await openHome(page);
  const {tables,basket}=seed({records});
  const state={requests:[],serial:0,tables,basket};
  state.calls=(table,method)=>state.requests.filter(r=>r.table===table&&r.method===method);
  await page.route(SB+'/functions/v1/google-tasks**',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('action')!=='linked')return route.fallback();return route.fulfill({status:200,json:{tasks:q.get('project_id')==='main'?[{id:'g1',title:'자료 요청',status:'needsAction'},{id:'g2',title:'발제 섭외',status:'needsAction'}]:[],removed:0}})});
  await page.route(SB+'/rest/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop(),method=req.method();
    if(!Object.hasOwn(state.tables,table))return route.fallback();
    const body=method==='GET'?null:req.postDataJSON(),prefer=req.headers().prefer||'';
    state.requests.push({table,method,query:Object.fromEntries(url.searchParams),body:structuredClone(body)});
    if(table==='app_record_links'&&url.searchParams.get('select')?.includes('note:app_notes')){
      const ids=(url.searchParams.get('project_id')||'').replace(/^in\.\(|\)$/g,'').split(',');
      return route.fulfill({status:200,json:Number(url.searchParams.get('offset')||0)?[]:state.basket.filter(row=>ids.includes(row.project_id))});
    }
    const rows=state.tables[table];let result;
    if(method==='GET'){
      result=matching(rows,url.searchParams);
      if(table==='app_spaces'&&url.searchParams.get('select')?.includes('milestones:'))result=result.map(row=>({id:row.id,milestones:tables.app_project_milestones.filter(m=>m.project_id===row.id)}));
    }else if(method==='POST'){
      result=(Array.isArray(body)?body:[body]).map(row=>({...row,id:row.id||'new-'+(++state.serial),created_at:new Date().toISOString(),updated_at:new Date().toISOString()}));rows.push(...result);
    }else if(method==='PATCH'){
      result=matching(rows,url.searchParams);result.forEach(row=>Object.assign(row,body));
    }else if(method==='DELETE'){
      result=matching(rows,url.searchParams);state.tables[table]=rows.filter(row=>!result.includes(row));
    }else throw new Error('Unexpected synthetic method: '+method);
    await route.fulfill({status:200,json:method==='GET'||prefer.includes('return=representation')?result:null});
  });
  await clickView(page,'projects');
  await page.evaluate(()=>window.__KPTU_PROJECT_V3_READY__);
  await expect(page.locator('#projectGrid[data-ps3-ready="1"]')).toBeVisible();
  await page.locator('[data-ps3-project="main"]').first().click();
  await expectProjectTitle(page,'민자철도 대응');
  return state;
}
const capture=async(page,name)=>{if(process.env.PRJ_RECORD_CAPTURE!=='1')return;mkdirSync(dir,{recursive:true});await page.screenshot({path:`${dir}/${name}.png`,fullPage:true})};
const lines=page=>page.locator('#ps3-progress [data-ps3-records] > *');

test('PRJ-기록입력 header: color dot + name, one summary line, no child-name listing',async({page})=>{
  await fixture(page);
  await expect(await projectColorDot(page)).toHaveAttribute('data-color','green');
  // Summary: children · open tasks (Google answer) · D-n of the next milestone. No "진행 N", no stored description text.
  await expect(page.locator('#ps3Summary')).toHaveText('하위 2 · 할 일 2 · D-5');
  await expect(page.locator('.ps3-modal-head')).not.toContainText('- 하위 하나');
  await expect(page.locator('#ps3Summary')).not.toContainText('진행');
  // Child project: no "하위", and no D-n without an upcoming milestone.
  await page.locator('#ps3-children [data-ps3-project="kid-a"]').click();
  await expectProjectTitle(page,'국회 토론회');
  await expect(page.locator('#ps3Summary')).toHaveText('할 일 0');
  await expect(page.locator('#ps3Hierarchy .ps3-parent-link')).toContainText('민자철도 대응');
});

// MTG-프로젝트합치기 3단계: 맨 위 진행 기록 입력칸·[기록]·⤢ 큰 창은 없어졌다(기록은 사업 보고 한 곳, 사용자 결정). 기록 목록은 맨 앞에 남고 아무것도 쓰지 않는다.
// 결정 ⑥: 목록에는 정리함 연결 줄(여기서는 bl-1 하나)만 그려진다.
test('PRJ-기록입력 detail has no record input or ⤢, and the record list stays first',async({page})=>{
  const state=await fixture(page);
  await expect(page.locator('#ps3Body [data-ps3-record-input],#ps3Body [data-ps3-record-big],#ps3Body .ps3-record-input')).toHaveCount(0);
  await expect(page.locator('#ps3-progress').getByRole('button',{name:'기록',exact:true})).toHaveCount(0);
  await expect(page.locator('#ps3-progress input')).toHaveCount(0);
  // The record list is still the first thing in the detail body; per-item inputs, item creation and kind labels stay gone.
  expect(await page.locator('#ps3Body > :first-child').getAttribute('id')).toBe('ps3-progress');
  await expect(page.locator('#ps3Body [data-ps3-quick-progress],#ps3Body [data-ps3-add-ws],#ps3Body .ps3-phase')).toHaveCount(0);
  await expect(page.locator('#ps3-progress')).not.toContainText('후속조치');
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText('현장 간부 면담 결과 정리');
  expect(state.calls('app_project_progress_updates','POST')).toHaveLength(0);
});

// MTG-프로젝트합치기 결정 ⑥: 옛 진행 기록(pu-new·pu-old)과 기록 없는 진행 항목(ws-empty)은 데이터에 있어도 목록에 없다.
test('PRJ-기록입력 one list holds only basket links; old records and items are not drawn',async({page})=>{
  const state=await fixture(page);
  await expect(page.locator('#ps3-progress [data-ps3-record-count]')).toHaveText('1');
  await expect(lines(page)).toHaveCount(1);
  const texts=await lines(page).evaluateAll(xs=>xs.map(x=>x.innerText.replace(/\s+/g,' ').trim()));
  expect(texts).toEqual(['9.20 현장 간부 면담 결과 정리 ⋯']);
  await expect(page.locator('#ps3-progress [data-ps3-record]')).toHaveCount(0);
  for(const text of ['토론회 발제자 확정','국토부 협의 시작','정책 대응','빈 옛 항목'])await expect(page.locator('#ps3-progress')).not.toContainText(text);
  // S71-57 RECORD-잊지말기연결표시삭제: 잊지 말기에서 온 줄은 그냥 기록 — 표시 아이콘·링크 없음, 눌러도 어디로도 가지 않는다. ⋯ 하나만.
  const basket=lines(page).first();
  await expect(basket.locator('a')).toHaveCount(0);await expect(basket.locator('[data-record-mark]')).toHaveCount(0);await expect(basket).not.toContainText('🧺');
  await expect(basket.locator('button')).toHaveCount(1);await expect(basket.getByRole('button',{name:'기록 메뉴',exact:true})).toBeVisible();
  await expect(page.locator('#ps3Body [data-link-summary-edit],#ps3Body [data-link-disconnect],#ps3Body [data-link-note-delete],#ps3BasketLinks')).toHaveCount(0);
  await basket.locator('.ps3-rec-text').click();
  await expect(page.locator('#kptuRecordSheet:not(.hidden)')).toHaveCount(0);await expect(page.locator('#ps3DetailModal')).toBeVisible();
  expect(await page.evaluate(()=>window.KPTURouter.current)).not.toBe('basket');
  expect(state.calls('app_record_links','PATCH').length+state.calls('app_record_links','DELETE').length).toBe(0);
});

// MTG-프로젝트합치기 결정 ⑥: 예전 'tapping a record line edits or deletes it; old items edit without a kind' 시험은 옛 기록 줄의
// 수정·삭제와 진행 항목 창을 보던 것이다. 그 줄이 없어져, 고칠 길이 없고 데이터는 그대로 남는지를 본다.
test('PRJ-기록입력 old records and items have no line to edit or delete, and their rows are kept',async({page})=>{
  const state=await fixture(page);
  const before={progress:structuredClone(state.tables.app_project_progress_updates),workstreams:structuredClone(state.tables.app_project_workstreams)};
  await expect(lines(page)).toHaveCount(1);
  await expect(page.locator('#ps3-progress [data-ps3-record],#ps3-progress [data-ps3-record-kind="item"],[data-ps3-edit-record]')).toHaveCount(0);
  // 남은 줄의 ⋯ 메뉴는 연결 기록 메뉴(S71-71 기록 ⋯ 한 벌 [수정][메모][삭제] — 그 연결 기록만 다룬다). 옛 진행 기록을 고치는 길은 없다.
  await lines(page).first().getByRole('button',{name:'기록 메뉴',exact:true}).click();
  const menu=page.locator('#ps3RecordMenu');await expect(menu).toBeVisible();
  await expect(menu.getByRole('button')).toHaveText([/^수정$/,/^댓글( \d+)?$/,/^삭제$/]);
  await page.keyboard.press('Escape');await expect(menu).toBeHidden();
  await expect(page.locator('#ps3WorkstreamModal')).toBeHidden();
  // 상세는 두 표를 그대로 읽어 오고, 쓰지 않는다.
  for(const table of ['app_project_progress_updates','app_project_workstreams']){
    expect(state.calls(table,'GET').length,table).toBeGreaterThan(0);
    for(const method of ['POST','PATCH','DELETE'])expect(state.calls(table,method),table+' '+method).toHaveLength(0);
  }
  expect(state.tables.app_project_progress_updates).toEqual(before.progress);expect(state.tables.app_project_workstreams).toEqual(before.workstreams);
});

test('PRJ-기록입력 groups: same line lists, small + beside the title, documents open on tap',async({page})=>{
  await fixture(page);
  for(const [section,label] of [['#ps3-children','하위 사업영역 추가'],['#ps3-tasks','할 일 추가'],['#ps3-documents','자료 업로드']]){
    const plus=page.locator(`${section} .ps3-section-head`).getByRole('button',{name:label});
    await expect(plus).toHaveText('+');const box=await plus.boundingBox();expect(box.width).toBeGreaterThanOrEqual(44);expect(box.height).toBeGreaterThanOrEqual(44);
  }
  // Child creation stays inside the child list (AGENTS.md §5).
  await page.locator('#ps3-children').getByRole('button',{name:'하위 사업영역 추가'}).click();
  await expect(page.locator('#ps3CreateHeading')).toHaveText('하위 사업영역 만들기');await page.locator('[data-ps3-close="ps3CreateModal"]').click();
  const doc=page.locator('#ps3-documents .ps3-doc-row');
  await expect(doc.locator('a.ps3-line-main')).toHaveAttribute('href','https://example.org/doc-1');
  await expect(doc.locator('a.ps3-line-main')).toHaveAttribute('target','_blank');
  await expect(doc.getByRole('button',{name:'수정'})).toBeHidden();
  await doc.locator('.ps3-line-more > summary').click();
  await expect(doc.getByRole('button',{name:'수정'})).toBeVisible();
  await page.keyboard.press('Escape');await expect(doc.locator('.ps3-line-more')).not.toHaveAttribute('open','');
  // Milestones no longer show a kind label; the stored milestone_type is untouched.
  await page.locator('#ps3-milestones > summary').click();
  await expect(page.locator('#ps3-milestones .ps3-row')).toHaveText(/국회 토론회/);
  await expect(page.locator('#ps3-milestones .ps3-phase')).toHaveCount(0);
  await expect(page.locator('#ps3-milestones')).not.toContainText('행동·사업');
  // The ⋯ project menu and hierarchy keep their places.
  await expect(page.locator('#ps3Menu details.ps3-more')).toHaveCount(1);
});

for(const scheme of ['light','dark'])for(const records of [false,true])test(`PRJ-기록입력 390 ${scheme} ${records?'mixed records':'no records'} fits the phone`,async({page})=>{
  await fixture(page,{scheme,records});
  if(!records){await expect(page.locator('#ps3-progress [data-ps3-rec-empty][data-wait-empty]')).toHaveText('없음');await expect(page.locator('#ps3-progress [data-ps3-record-count]')).toHaveText('0')}
  else{await expect(lines(page)).toHaveCount(1);await expect(page.locator('#ps3-progress [data-ps3-record-count]')).toHaveText('1')}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  // MTG-프로젝트합치기 3단계: 입력칸·[기록]·⤢가 없다(입력칸 높이 검사는 기능과 함께 없앴다).
  await expect(page.locator('#ps3-progress [data-ps3-record-input],#ps3-progress [data-ps3-record-big]')).toHaveCount(0);
  for(const row of await lines(page).all()){const box=await row.boundingBox();expect(box.height).toBeGreaterThanOrEqual(44)}
  await capture(page,`detail-390-${scheme}-${records?'mixed':'empty'}`);
});
