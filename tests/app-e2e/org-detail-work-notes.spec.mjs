import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
// WORKNOTE PR-4(요청 #4393, 설계 docs/design/work-notes-library.md 4절 (나), 사용자 결정 2026-12-14 질문 2 — 기록 칸 그대로, 자료 칸에도):
// 조직 상세 '자료' 칸 = 이 조직 자료 + 업무 메모 노트(ⓐ 이 조직에 확정 연결 + ⓑ 조직 짝 업무 자료 폴더·그 아래 거울 안, 겹치면 하나),
// 사업영역 상세 '자료' 칸 = 이 영역 자료 + 이 영역·하위 영역에 확정 연결된 업무 메모 노트. 파일과 노트를 날짜로 섞어 최근 5개, 개수는 합.
// 노트 줄 ⋯ = 열기·노트에서 보기·(조직 확정 연결이면) 연결 해제·삭제. 연결 해제는 그 연결 한 줄만(기록 칸과 같은 길).
// 표시가 없는 서버(적용 전)는 노트 없이 지금 그대로. 이름은 모두 지어낸 것이다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-10-06T01:00:00Z';
const U=(a,n)=>`${a}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const O=U(3,1),O2=U(3,2),P=U(2,1),PC=U(2,2);
const LF_ORG=U(5,1),LF_SUB=U(5,2),LF_OTHER=U(5,3);
const NR=U(6,1),NF_ORG=U(6,2),NF_SUB=U(6,3),NF_OTHER=U(6,4),NF_PLAIN=U(6,9);
const N1=U(7,1),N2=U(7,2),N3=U(7,3),N4=U(7,4),N5=U(7,5),N6=U(7,6);
const L1=U(8,1),L3=U(8,3),L5=U(8,5),L6=U(8,6);
const doc=(id,title,date,extra={})=>({id,workspace_id:'w',project_id:null,organization_id:null,meeting_id:null,title,file_id:'f-'+id,file_name:title+'.pdf',mime_type:'application/pdf',category:'정책',document_date:date,drive_url:'https://example.org/'+id,created_at:'2026-08-01T01:00:00Z',tags:[],...extra});
const note=(id,title,folder,updated)=>({id,workspace_id:'w',kind:'note',title,raw_text:title,doc:null,attachments:[],ai_export_allowed:true,archived_at:null,occurred_at:updated,created_at:updated,updated_at:updated,tags:[],metadata:{folder_id:folder,folder:'x'},parent_note_id:null,record_kind:null});

async function fixture(page,{width=1280,mirror=true}={}){
  await page.setViewportSize({width,height:900});
  await openHome(page);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const space=(id,name,parent=null)=>({id,workspace_id:'w',owner_id:'home-test',created_by:'home-test',name,status:'active',visibility:'private',sort_order:parent?20:10,parent_id:parent,created_at:stamp,updated_at:stamp,metadata:{project_system:'v2'}});
  const org=(id,name)=>({id,workspace_id:'w',name,active:true,created_by:'home-test'});
  const tables={
    app_spaces:[space(P,'가상 사업'),space(PC,'가상 하위 사업',P)],
    app_suborganizations:[org(O,'가상 지부'),org(O2,'가상 다른 지부')],
    app_suborganization_assignees:[{organization_id:O,user_id:'home-test'}],
    app_documents:[doc('od1','가상 자료 하나','2026-10-07',{organization_id:O}),doc('od2','가상 자료 둘','2026-10-01',{organization_id:O}),doc('pd1','가상 사업 자료','2026-10-03',{project_id:P})],
    app_library_folders:[{id:LF_ORG,workspace_id:'w',project_id:null,parent_id:null,name:'01. 가상 지부',sort_order:1024,created_at:stamp,organization_id:O},{id:LF_SUB,workspace_id:'w',project_id:null,parent_id:LF_ORG,name:'가상 회의',sort_order:0,created_at:stamp,organization_id:null},{id:LF_OTHER,workspace_id:'w',project_id:null,parent_id:null,name:'가상 기타',sort_order:2048,created_at:stamp,organization_id:null}],
    app_note_folders:mirror?[{id:NR,workspace_id:'w',parent_id:null,name:'01. 업무 메모',record_role:'work_root',record_ref:null},{id:NF_ORG,workspace_id:'w',parent_id:NR,name:'01. 가상 지부',record_role:'work',record_ref:LF_ORG},{id:NF_SUB,workspace_id:'w',parent_id:NF_ORG,name:'가상 회의',record_role:'work',record_ref:LF_SUB},{id:NF_OTHER,workspace_id:'w',parent_id:NR,name:'가상 기타',record_role:'work',record_ref:LF_OTHER}]:[],
    app_notes:[note(N1,'가상 연결 노트',NF_OTHER,'2026-10-08T01:00:00Z'),note(N2,'가상 폴더 노트',NF_SUB,'2026-10-02T01:00:00Z'),note(N3,'가상 사업 노트',NR,'2026-10-04T01:00:00Z'),
      note(N4,'가상 남의 노트',NF_OTHER,'2026-10-09T01:00:00Z'),note(N5,'가상 제안 노트',NF_OTHER,'2026-10-09T01:00:00Z'),note(N6,'가상 보통 노트',NF_PLAIN,'2026-10-09T01:00:00Z')],
    app_record_links:[{id:L1,workspace_id:'w',note_id:N1,organization_id:O,project_id:null,status:'confirmed',summary:null},{id:L3,workspace_id:'w',note_id:N3,organization_id:null,project_id:PC,status:'confirmed',summary:null},
      {id:L5,workspace_id:'w',note_id:N5,organization_id:O,project_id:null,status:'suggested',summary:null},{id:L6,workspace_id:'w',note_id:N6,organization_id:O,project_id:null,status:'confirmed',summary:null}],
    app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_milestones:[],app_project_comments:[],app_suborganization_updates:[],
  };
  const state={tables,writes:[],errors};
  const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>['select','order','limit','offset'].includes(key)||(key==='metadata->>folder_id'?value.slice(4,-1).split(',').includes(String(row.metadata?.folder_id)):value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key])):value==='is.null'?row[key]==null:value==='not.is.null'?row[key]!=null:true)));
  await page.route(SB+'/rest/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop(),method=req.method();
    if(!Object.hasOwn(tables,table))return route.fallback();
    const body=method==='GET'?null:req.postDataJSON();if(method!=='GET')state.writes.push({table,method,query:Object.fromEntries(url.searchParams),body});
    let rows=matching(tables[table],url.searchParams);
    if(method==='PATCH')rows.forEach(row=>Object.assign(row,body));
    if(method==='DELETE')tables[table]=tables[table].filter(r=>!rows.includes(r));
    if(table==='app_record_links'&&method==='GET'){
      rows=rows.filter(r=>!url.searchParams.has('google_task_id')).map(r=>({...r,note:tables.app_notes.find(n=>n.id===r.note_id),project:r.project_id?{name:tables.app_spaces.find(s=>s.id===r.project_id)?.name}:null,organization:r.organization_id?{name:tables.app_suborganizations.find(o=>o.id===r.organization_id)?.name}:null}));
    }
    if(table==='app_documents'&&method==='GET')rows=[...rows].sort((a,b)=>String(b.document_date).localeCompare(String(a.document_date)));
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||rows.length);
    return route.fulfill({json:method==='GET'?rows.slice(offset,offset+limit):rows});
  });
  return state;
}
async function openOrg(page,id=O){
  await page.evaluate(async orgId=>{await window.KPTUViewLoader.load('team');await window.KPTUWorkplace.open(orgId)},id);
  await expect(page.locator('#wdModal')).toBeVisible();
}
const rowNames=box=>box.locator('.wd-doc-lines > .wd-doc-row, .ps3-lines > .ps3-doc-row').evaluateAll(xs=>xs.map(x=>x.dataset.wnNote?'n:'+x.querySelector('b').textContent:'d:'+x.querySelector('b').textContent));
const menuOf=(box,id)=>box.locator(`[data-wn-note="${id}"] details > summary`);
const items=(box,id)=>box.locator(`[data-wn-note="${id}"] details [data-wn-act]`).allTextContents();

for(const width of [1280,390])test(`조직 상세 자료 칸: 파일 + 업무 메모 노트(확정 연결 + 짝 폴더 거울), 날짜로 섞고 개수는 합 ${width}`,async({page})=>{
  const s=await fixture(page,{width});
  await openOrg(page);
  const box=page.locator('#wdDocs');
  await expect(box.locator('[data-wn-note]').first()).toBeVisible();
  // N1(확정 연결, 10.08) · od1(10.07) · N2(짝 폴더 아래 거울, 10.02) · od2(10.01). 제안 연결(N5)·남의 노트(N4)·업무 메모 밖(N6)은 없음.
  expect(await rowNames(box)).toEqual(['n:가상 연결 노트','d:가상 자료 하나','n:가상 폴더 노트','d:가상 자료 둘']);
  await expect(box.locator('[data-wd-doc-count]')).toHaveText('4');
  await expect(box.locator('[data-wd-library]')).toContainText('전체 4개 보기');
  await expect(box.locator(`[data-wn-note="${N1}"] .wn-tag`)).toHaveText('노트');
  // 메뉴: 확정 연결 노트는 [연결 해제]가 있고, 폴더로만 들어온 노트는 없다. 파일 전용 항목 없음.
  await menuOf(box,N1).click();
  expect(await items(box,N1)).toEqual(['열기','노트에서 보기','연결 해제','삭제']);
  // 노트 메뉴 줄 모양 = 같은 칸 파일 줄 메뉴 모양(높이·글자 크기).
  const look=sel=>box.locator(sel).first().evaluate(b=>{const c=getComputedStyle(b);return [Math.round(b.getBoundingClientRect().height),c.fontSize,c.fontWeight,c.color]});
  const noteLook=await look(`[data-wn-note="${N1}"] details [data-wn-act]`);
  await menuOf(box,N1).click();
  await box.locator('[data-wd-doc="od1"] details > summary').click();
  expect(await look('[data-wd-doc="od1"] details .wd-doc-panel button')).toEqual(noteLook);
  await box.locator('[data-wd-doc="od1"] details > summary').click();
  expect(await items(box,N2)).toEqual(['열기','노트에서 보기','삭제']);
  // 기록 칸(#wdUpdates, readLinkRecords)은 이 PR에서 바꾸지 않았다(두 곳 모두 보임 — 질문 2).
  // 연결 해제: 그 연결 한 줄만 지우고 자료 칸을 다시 그린다(N1은 짝 폴더 밖이라 빠짐).
  await menuOf(box,N1).click();
  await box.locator(`[data-wn-note="${N1}"] [data-wn-act="unlink"]`).click();
  const ask=page.locator('.kptu-ask');await expect(ask).toBeVisible();await ask.locator('.kptu-ask-actions button').nth(1).click();
  await expect(box.locator(`[data-wn-note="${N1}"]`)).toHaveCount(0);
  expect(s.writes.filter(w=>w.method==='DELETE').map(w=>[w.table,w.query.id])).toEqual([['app_record_links','eq.'+L1]]);
  expect(s.tables.app_notes.some(n=>n.id===N1)).toBe(true);
  await expect(box.locator('[data-wd-doc-count]')).toHaveText('3');
  expect(s.errors).toEqual([]);
});

test('조직 상세: 노트 열기 = 노트 창, 닫으면 그 자리',async({page})=>{
  await fixture(page);
  await openOrg(page);
  const box=page.locator('#wdDocs');
  await box.locator(`[data-wn-open="${N2}"]`).click();
  const win=page.locator('.ed-window');await expect(win).toBeVisible();
  await expect(win.locator('[data-edw-title]')).toHaveValue('가상 폴더 노트');
  await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
  await expect(page.locator('#wdModal')).toBeVisible();await expect(box.locator(`[data-wn-note="${N2}"]`)).toBeVisible();
  // 키보드: 줄 본문에서 Enter = 열기.
  await box.locator(`[data-wn-open="${N2}"]`).focus();await page.keyboard.press('Enter');await expect(win).toBeVisible();
});

// 이슈 4795: 저장 답이 오기 전에 노트 창을 닫아도 답이 오면 자료 칸 줄이 저장된 제목이 된다(openWorkNote onSavedLate).
test('조직 상세: 저장 답이 늦을 때 창을 먼저 닫아도 답이 오면 줄 제목이 바뀐다',async({page})=>{
  const s=await fixture(page);
  let go,asked=0;const hold=new Promise(r=>{go=r});
  await page.route(SB+'/rest/v1/app_notes*',async route=>{if(route.request().method()==='PATCH'){asked++;await hold}return route.fallback()});
  await openOrg(page);
  const box=page.locator('#wdDocs');
  await box.locator(`[data-wn-open="${N2}"]`).click();
  const win=page.locator('.ed-window');await expect(win.locator('[data-edw-title]')).toHaveValue('가상 폴더 노트');
  await win.locator('[data-edw-title]').fill('가상 고친 노트');
  await win.locator('[data-edw-save]').click();
  await expect.poll(()=>asked).toBe(1);
  await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
  await expect(box.locator(`[data-wn-note="${N2}"] b`)).toHaveText('가상 폴더 노트'); // 아직 저장 전
  go();
  await expect(box.locator(`[data-wn-note="${N2}"] b`)).toHaveText('가상 고친 노트');
  expect(s.errors).toEqual([]);
});

test('사업영역 상세 자료 칸: 이 영역·하위 영역에 확정 연결된 업무 메모 노트',async({page})=>{
  await fixture(page);
  await clickView(page,'projects');await page.evaluate(()=>window.__KPTU_PROJECT_V3_READY__);
  await page.locator(`[data-ps3-project="${P}"]`).first().click();
  const box=page.locator('#ps3-documents');await expect(box).toBeVisible();
  await expect(box.locator('[data-wn-note]')).toHaveCount(1);
  expect(await rowNames(box)).toEqual(['n:가상 사업 노트','d:가상 사업 자료']);
  await expect(box.locator('h3')).toContainText('2');
  await menuOf(box,N3).click();
  expect(await items(box,N3)).toEqual(['열기','노트에서 보기','삭제']);
});

test('표시가 없는 서버(적용 전)는 노트 없이 지금 그대로',async({page})=>{
  await fixture(page,{mirror:false});
  await openOrg(page);
  const box=page.locator('#wdDocs');
  await expect(box.locator('.wd-doc-row').first()).toBeVisible();
  expect(await rowNames(box)).toEqual(['d:가상 자료 하나','d:가상 자료 둘']);
  await expect(box.locator('[data-wd-doc-count]')).toHaveText('2');
});
