import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {slimVerdict,slimLibraryUploadAction} from '../../supabase/functions/_shared/slim-gate.mjs';

// 이용자 기능 줄이기(이슈 5071): 줄인 이용자 계정에 **남기는** 파일 붙이기 — 조직 상세·사업 상세의 자료 올리기·이름 바꾸기.
// 화면이 보내는 요청을 서버 동작 표(supabase/functions/_shared/slim-gate.mjs — 배포되는 그 파일)로 갈라, 서버가 '전체 기능만'(full)으로 닫는 동작이
// 하나도 나가지 않는지 본다(나가면 실제 서버에서는 403이라 남긴 기능이 깨진다). AI 요청도 0번이어야 한다.
// Supabase REST·Edge 경계만 합성이고 화면은 실제 앱이다. 이름·자료는 지어낸 값.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-10-06T01:00:00Z';
const O='30000000-0000-4000-8000-000000000001',P='30000000-0000-4000-8000-000000000002',D='30000000-0000-4000-8000-0000000000d1';
const GATED=/\/functions\/v1\/(cloud-files|gdrive-photos|onedrive-photos|photo-looks-drive|library-files|document-actions|workspace-drive)(?:\?([^#]*))?/;
const AI=/\/functions\/v1\/(ai-assist|plant-info|meeting-ai-)/;

// 요청 하나의 서버 동작 이름: JSON 몸통·쿼리의 action, library-files 올리기는 서버와 같은 규칙으로 폼 칸에서.
function actionOf(request,fn,query){
 const body=request.postData()||'',q=new URLSearchParams(query||'').get('action')||'';
 if(q)return q;
 try{const a=JSON.parse(body)?.action;if(typeof a==='string')return a}catch{}
 if(fn==='library-files'&&request.method()==='POST'){
  const has=name=>body.includes(`name="${name}"`),val=name=>(new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(body)||[])[1]||'';
  return slimLibraryUploadAction({mode:val('mode'),replaceId:val('replace_document_id'),receive:val('receive'),folderId:has('folder_id')?'set':'',meetingId:val('meeting_id')});
 }
 return '';
}
function watch(page){
 const seen={errors:[],ai:[],gated:[]};
 page.on('pageerror',e=>seen.errors.push(e.message));
 page.on('request',r=>{
  const url=r.url();if(r.method()==='OPTIONS')return;
  if(AI.test(url)||/"action":"brief-st/.test(r.postData()||''))seen.ai.push(url);
  const m=GATED.exec(url);if(!m)return;
  const action=actionOf(r,m[1],m[2]);
  seen.gated.push({fn:m[1],action,verdict:slimVerdict(m[1],action)});
 });
 return seen;
}
// 서버가 닫는 동작(full·표에 없음)이 하나도 없어야 한다.
const closed=seen=>seen.gated.filter(g=>g.verdict!=='keep'&&g.verdict!=='split');

async function fixture(page,width,{user=true}={}){
 await page.setViewportSize({width,height:900});
 const seen=watch(page);
 if(user)asUser(page);
 await openHome(page,user?{features:[]}:{});
 const space={id:P,workspace_id:'w',owner_id:'home-test',created_by:'home-test',name:'가상 사업',status:'active',visibility:'private',sort_order:10,parent_id:null,created_at:stamp,updated_at:stamp,metadata:{project_system:'v2'}};
 const tables={
  app_suborganizations:[{id:O,workspace_id:'w',name:'가상 조직',active:true,created_by:'home-test'}],
  app_suborganization_assignees:[{organization_id:O,user_id:'home-test'}],
  app_spaces:[space],
  app_documents:[{id:D,workspace_id:'w',title:'가상 자료.pdf',file_name:'가상 자료.pdf',file_id:'drive-d1',drive_url:'https://drive.google.com/file/d/drive-d1/view',mime_type:'application/pdf',category:'기타',organization_id:O,project_id:P,meeting_id:null,created_at:stamp}],
  app_record_links:[],app_notes:[],app_suborganization_updates:[],
  app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_milestones:[],app_project_comments:[],
 };
 const state={tables,uploads:[],patches:[],renames:[],seen};
 const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>['select','order','limit','offset'].includes(key)||(value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value==='is.null'?row[key]==null:value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key]??'')):true)));
 await page.route(SB+'/rest/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop(),method=req.method();
  if(!Object.hasOwn(tables,table))return route.fallback();
  const rows=matching(tables[table],url.searchParams);
  if(method==='PATCH'){const body=req.postDataJSON();state.patches.push({table,body});rows.forEach(r=>Object.assign(r,body))}
  return route.fulfill({json:rows});
 });
 await page.route(SB+'/functions/v1/library-files',route=>{
  const body=route.request().postData()||'';
  if(/^\{"action":"drive-auto"\}$/.test(body))return route.fulfill({json:{ok:true,added:0}});
  const n=state.uploads.push(body);
  const id='new-doc-'+n,project=(/name="project_id"\r\n\r\n([^\r]*)/.exec(body)||[])[1]||null;
  tables.app_documents.push({id,workspace_id:'w',title:'새 자료 '+n,file_name:'새 자료.pdf',mime_type:'application/pdf',category:'기타',organization_id:null,project_id:project,created_at:stamp});
  return route.fulfill({json:{document:{id,title:'새 자료 '+n,project_id:project}}});
 });
 await page.route(SB+'/functions/v1/document-actions*',route=>{
  let body={};try{body=route.request().postDataJSON()||{}}catch{}
  if(body.action==='rename-file'){state.renames.push(body);const name=body.base+'.pdf';tables.app_documents.filter(d=>d.id===body.id).forEach(d=>{d.file_name=name;d.title=name});return route.fulfill({json:{ok:true,file_name:name,title:name,name}})}
  return route.fulfill({json:{ok:true}});
 });
 return state;
}
async function openOrg(page){
 await page.evaluate(async id=>{await window.KPTUViewLoader.load('team');await window.KPTUWorkplace.open(id)},O);
 await expect(page.locator('#wdModal')).toBeVisible();
}
async function openProject(page){
 await clickView(page,'projects');await page.evaluate(()=>window.__KPTU_PROJECT_V3_READY__);
 await page.locator(`[data-ps3-project="${P}"]`).first().click();
 await expect(page.locator('#ps3-documents')).toBeVisible();
}
async function register(page,state,count){
 await expect(page.locator('#documentModal')).toBeVisible();
 await page.locator('#libraryFileInput').setInputFiles({name:'새 자료.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 synthetic')});
 await expect(page.locator('#librarySelectedFiles')).toContainText('새 자료.pdf');
 await page.locator('#saveDocumentBtn').click();
 await expect.poll(()=>state.uploads.length).toBe(count);
 await expect(page.locator('#documentModal')).toBeHidden();
}
// 끝 확인: 서버가 닫는 동작 0개, AI 요청 0번, 화면 오류 0개. 올리기는 서버 표에서 '이어진 곳 없는 새 파일'(keep) 모양이어야 한다.
function settle(state,{uploads}){
 expect(closed(state.seen)).toEqual([]);
 expect(state.seen.gated.filter(g=>g.fn==='library-files'&&g.action.startsWith('upload:')).map(g=>g.action)).toEqual(Array(uploads).fill('upload:new'));
 expect(state.seen.ai).toEqual([]);
 expect(state.seen.errors).toEqual([]);
}

for(const width of [412,1280]){
 test(`이용자 ${width}: 조직 상세 자료 [+] [기기에서 업로드]로 새 파일을 올려 조직에 붙인다 — 서버가 닫는 동작 0개`,async({page})=>{
  const state=await fixture(page,width);
  await openOrg(page);
  const add=page.locator('#wdDocAdd');await expect(add).toBeVisible();await add.click();
  const menu=page.locator('#reportAddMenu');
  await expect(menu.getByRole('button')).toHaveText(['기기에서 업로드','업무 자료에서 선택']);
  await menu.locator('[data-report-add="device"]').click();
  await expect(page.locator('#libraryUploadOrg')).toContainText('가상 조직');
  await register(page,state,1);
  // 조직에 잇기: 자료 줄의 잇는 칸만 고친다(파일·정보 칸은 건드리지 않는다 — DB가 줄인 작업공간에서 막는 칸).
  await expect.poll(()=>state.patches.filter(p=>p.table==='app_documents'&&p.body.organization_id===O).length).toBe(1);
  for(const p of state.patches.filter(p=>p.table==='app_documents'))
   for(const blocked of ['file_id','drive_url','mime_type','file_size','tags','document_date','source','description'])expect(Object.hasOwn(p.body,blocked),blocked).toBe(false);
  await expect(page.locator('#wdDocBody')).toContainText('새 자료 1');
  settle(state,{uploads:1});
 });

 test(`이용자 ${width}: 사업 상세 [자료 업로드 +]로 새 파일을 올린다 — 서버가 닫는 동작 0개`,async({page})=>{
  const state=await fixture(page,width);
  await openProject(page);
  const add=page.locator('#ps3-documents [data-ps3-global="document"]');
  await expect(add).toBeVisible();await add.click();
  await register(page,state,1);
  expect(state.uploads[0]).toContain(`name="project_id"\r\n\r\n${P}`);
  // 자료 줄 ⋯에 [정보 수정…]은 없다(자료 정보 칸은 전체 기능 계정만).
  await expect(page.locator('#ps3-documents [data-ps3-edit-doc]')).toHaveCount(0);
  settle(state,{uploads:1});
 });
}

test('이용자: 조직 상세에 파일을 끌어 놓으면 올리기 창이 열리고 올라간다',async({page})=>{
 const state=await fixture(page,1280);
 await openOrg(page);
 await page.evaluate(()=>{const dt=new DataTransfer();dt.items.add(new File(['%PDF-1.4'],'새 자료.pdf',{type:'application/pdf'}));document.querySelector('#wdDocs').dispatchEvent(new DragEvent('drop',{dataTransfer:dt,bubbles:true,cancelable:true}))});
 await expect(page.locator('#documentModal')).toBeVisible();
 await expect(page.locator('#librarySelectedFiles')).toContainText('새 자료.pdf');
 await page.locator('#saveDocumentBtn').click();
 await expect.poll(()=>state.uploads.length).toBe(1);
 await expect.poll(()=>state.patches.some(p=>p.body.organization_id===O)).toBe(true);
 settle(state,{uploads:1});
});

test('이용자: 조직 자료 줄 이름 바꾸기는 남는다 — 서버 표에서 붙은 줄만 지나는 동작(split)으로 나간다',async({page})=>{
 const state=await fixture(page,1280);
 await openOrg(page);
 const row=page.locator(`#wdDocBody [data-wd-doc="${D}"]`);
 await expect(row).toBeVisible();
 await row.locator('[data-fr-name]').first().dblclick();
 const input=row.locator('.fr-input');
 await expect(input).toBeVisible();
 await expect(row.locator('[data-fr-ai]')).toHaveCount(0); // [AI 이름]은 없다
 await input.fill('바꾼 이름');
 await row.locator('[data-fr-save]').click();
 await expect.poll(()=>state.renames.length).toBe(1);
 expect(state.renames[0]).toMatchObject({action:'rename-file',target:'document',id:D,base:'바꾼 이름'});
 expect(state.seen.gated.filter(g=>g.action==='rename-file').map(g=>g.verdict)).toEqual(['split']);
 expect(closed(state.seen)).toEqual([]);
 expect(state.seen.ai).toEqual([]);
 expect(state.seen.errors).toEqual([]);
});

test('운영자: 같은 자리의 단추가 그대로다(조직 자료 [+] 두 줄, 사업 [자료 업로드 +]·[정보 수정…])',async({page})=>{
 await fixture(page,1280,{user:false});
 await openOrg(page);
 await page.locator('#wdDocAdd').click();
 await expect(page.locator('#reportAddMenu').getByRole('button')).toHaveText(['기기에서 업로드','업무 자료에서 선택']);
 await page.keyboard.press('Escape');
 await page.locator('#wdModal [data-wd-close]').first().click();
 await expect(page.locator('#wdModal')).toBeHidden();
 await openProject(page);
 await expect(page.locator('#ps3-documents [data-ps3-global="document"]')).toBeVisible();
 await expect(page.locator('#ps3-documents [data-ps3-edit-doc]')).toHaveCount(1);
});

test('이용자: 업무 자료와 내 프로필·설정을 열어도 서버가 닫는 동작(드라이브 자리 읽기·앱 폴더 세기)을 부르지 않는다',async({page})=>{
 const state=await fixture(page,1280);
 await clickView(page,'library');
 await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
 await expect(page.locator('#libraryView')).toBeVisible();
 await page.evaluate(()=>window.KPTURouter.go('profile',{source:'qa'}));
 await expect(page.locator('#profileView')).toBeVisible();
 await expect(page.locator('#psRoot [data-ps-open="backup"]')).toBeVisible(); // 내 기록 백업 줄은 남는다
 await page.evaluate(()=>window.KPTURouter.go('settings',{source:'qa'}));
 await expect(page.locator('#settingsView [data-ps-open="push"]')).toBeVisible();
 await expect(page.locator('#settingsView [data-ps-open="drive"]')).toBeHidden(); // 앱 폴더 자리 줄은 묻지 않고 비운다
 expect(closed(state.seen)).toEqual([]);
 expect(state.seen.ai).toEqual([]);
 expect(state.seen.errors).toEqual([]);
});
