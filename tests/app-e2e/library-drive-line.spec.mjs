// S69-20 ①: 자료실 저장 위치(드라이브 폴더). LIB-경로줄없앰부터 맨 위 경로 줄은 없고 머리 ⋯ [드라이브에서 열기]·밀렸을 때 [다시] 줄만.
// 가짜 서버만(실제 Supabase·Drive 없음): workspace-drive GET ?action=drive-place. 가짜 자료, 390·1280.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const now=()=>new Date().toISOString();
const DOC='e0000000-0000-4000-8000-000000000001';
const FOLDER='libraryFolder0001';
const PLACE={folder_id:FOLDER,url:`https://drive.google.com/drive/folders/${FOLDER}`,path:['웹2','자료실']};

async function boot(page,{width,place,mirror=[],topFiles=null,gate=null}){
  await page.setViewportSize({width,height:900});
  const state={user:{id:'user-1',email:'owner@example.org',user_metadata:{display_name:'자료실 관리자'}},workspace:{id:'workspace-1',slug:'team',name:'웹2'},asks:[],mirror,mirrorAsks:[]};
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'e2e-access',refresh_token:'e2e-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:state.user});
    if(path==='/auth/v1/user')return ok(state.user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
    if(path==='/functions/v1/workspace-drive'&&url.searchParams.get('action')==='drive-mirror'){const b=(()=>{try{return req.postDataJSON()}catch{return null}})();state.mirrorAsks.push(b);return ok(state.mirror.length?state.mirror.shift():{ok:true,state:'aligned',folders_made:0,folders_fixed:0,files_moved:0,cant:0,pending:0,more:false,stopped:false})}
    if(path==='/functions/v1/workspace-drive'){if(gate&&url.searchParams.get('action')==='drive-place')await gate;state.asks.push({method:req.method(),query:url.search,body:req.postData()});return ok(url.searchParams.get('action')==='drive-place'?{ok:true,place}:{error:'Unknown action'},url.searchParams.get('action')==='drive-place'?200:400)}
    if(path==='/functions/v1/library-files'&&/^\{"action":"drive-auto"\}$/.test(req.postData()||''))return ok({ok:true,added:0}); // S70-73: 자료실을 열 때 자동 등록 부탁(이 시험과 무관)
    if(path==='/functions/v1/library-files'&&topFiles&&req.method()==='POST'){const b=req.postDataJSON();state.topAsks=(state.topAsks||[]);state.topAsks.push(b);return ok(topFiles(b))}
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'workspace-1',user_id:state.user.id,role:'owner',workspace:state.workspace,created_at:now()}]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:state.user.id,display_name:'자료실 관리자',document_categories:['교섭','기타']}]);
    if(path==='/rest/v1/app_workspaces')return ok([state.workspace]);
    if(path==='/rest/v1/app_library_classify_attempts')return ok({message:'not found'},404);
    if(path==='/rest/v1/app_documents'&&req.method()==='GET')return ok([{id:DOC,workspace_id:'workspace-1',project_id:null,organization_id:null,meeting_id:null,title:'가짜 자료',category:'기타',tags:[],file_id:'driveFile0000001',file_name:'가짜.pdf',mime_type:'application/pdf',file_size:10,drive_url:'https://drive.google.com/file/d/driveFile0000001/view',created_at:'2026-11-01T00:00:00Z',updated_at:'2026-11-01T00:00:00Z',extraction_status:'ready',previous_files:[]}]);
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
  await page.goto(`${appOrigin}/app/?view=library`);
  await enterLogin(page);await signInWithSession(page,'owner@example.org');
  await expect(page.locator('#appView')).toBeVisible({timeout:10000});
  await expect(page.locator('[data-lu-document]')).toHaveCount(1);
  return state;
}

// 머리 ⋯ 메뉴는 열 때 그 순간의 저장 위치로 줄을 만든다(열린 뒤 바뀌지 않음). 서버가 요청을 받은 것(asks)은 화면이 답을 받은 것이 아니므로,
// 시험은 [드라이브에서 열기] 줄이 있는 메뉴가 열릴 때까지 '열기 → 확인 → 없으면 닫기'를 되풀이한다(화면이 답을 받은 신호가 곧 이 줄이다).
async function openTopMenuWithDrive(page){
  const menu=page.locator('#luTopMenu'),open=menu.locator('[data-lu-top="drive-open"]');
  await expect(async()=>{
    if(!(await menu.isVisible()))await page.locator('#libraryTopMenuBtn').click();
    try{await expect(open).toBeVisible({timeout:1000})}
    catch(e){await page.keyboard.press('Escape');throw e}
  }).toPass({timeout:15000});
  return open;
}

// LIB-경로줄없앰(2026-11-29 사용자 결정 "맨 위 상단 구글 드라이브 work on 자료실 열기 이거 없애 글자"):
// 맨 위 '구글 드라이브 · (앱 폴더) › 자료실  열기 ↗' 줄은 지웠다. 드라이브에서 열기는 머리 ⋯ [드라이브에서 열기] 하나.
for(const width of [412,1280]){
  test(`업무 자료 맨 위에 드라이브 경로·[열기 ↗] 글자가 없고, 머리 ⋯ [드라이브에서 열기]로 연다 (${width})`,async({page})=>{
    const state=await boot(page,{width,place:PLACE});
    await expect.poll(()=>state.asks.length).toBeGreaterThan(0); // drive-place 읽기는 그대로(메뉴 주소·[다시] 줄)
    const card=page.locator('#libraryListCard');
    await expect(card).not.toContainText('구글 드라이브');
    await expect(card).not.toContainText('열기 ↗');
    await expect(page.locator('#libraryDriveLine')).toBeHidden();
    await expect(page.locator('#libraryDriveLine a')).toHaveCount(0);
    expect(state.asks.every(a=>a.method==='GET'&&a.query==='?action=drive-place')).toBe(true);
    const open=await openTopMenuWithDrive(page);
    await expect(open).toHaveText('Drive에서 열기');
    await page.context().route('https://drive.google.com/**',r=>r.fulfill({status:200,contentType:'text/html',body:'drive'})); // 바깥 주소는 가짜로 받는다
    const [popup]=await Promise.all([page.context().waitForEvent('page'),open.click()]);
    await expect.poll(()=>popup.url()).toContain(PLACE.url);
    await popup.close();
  });
}

test('화면을 열 때 저장 위치를 늦게 받아도 목록 자리가 바뀌지 않는다',async({page})=>{
  let release;const gate=new Promise(r=>{release=r});
  const state=await boot(page,{width:412,place:PLACE,gate});
  expect(state.asks.length).toBe(0); // 아직 답 전
  const before=(await page.locator('#documentList').boundingBox()).y;
  release();
  await expect.poll(()=>state.asks.length).toBeGreaterThan(0);
  await openTopMenuWithDrive(page); // 답은 받았다
  await page.keyboard.press('Escape');
  expect((await page.locator('#documentList').boundingBox()).y).toBe(before);
});

test('저장 위치가 없으면(자료를 올린 적 없음·연결 없음) 줄도 ⋯ [드라이브에서 열기]도 없다',async({page})=>{
  const state=await boot(page,{width:390,place:null});
  await expect.poll(()=>state.asks.length).toBeGreaterThan(0);
  await expect(page.locator('#libraryDriveLine')).toBeHidden();
  await expect(page.locator('#libraryDriveLine a')).toHaveCount(0);
  await page.locator('#libraryTopMenuBtn').click();
  await expect(page.locator('#luTopMenu')).toBeVisible();
  await expect(page.locator('#luTopMenu [data-lu-top="drive-open"]')).toHaveCount(0);
});

test('서버 답 주소가 드라이브 폴더 주소가 아니면 그리지 않는다',async({page})=>{
  await boot(page,{width:1280,place:{folder_id:FOLDER,url:'https://example.org/x',path:['웹2','자료실']}});
  await expect(page.locator('#libraryDriveLine')).toBeHidden();
});

// S70-76 LIB-드라이브늘같게: 앱에서 자료실 표를 바꾸면 그 자리에서 '드라이브도 같게'를 부탁하고,
// 드라이브 쪽이 밀리면 줄 끝에 '드라이브에 못 옮겼어요 [다시]' — 누르면 그 자리에서 다시. 가짜 서버만.
test('자료실 표를 바꾸면 그 자리에서 드라이브도 같게 부탁, 밀리면 [다시]',async({page})=>{
  const state=await boot(page,{width:1280,place:PLACE,mirror:[{ok:true,state:'aligned',pending:0,more:false}]});
  await expect.poll(()=>state.mirrorAsks.length).toBe(1); // 처음 들어오면 한 번(드라이브에서 바꾼 것 따라가기·밀린 것 다시)
  expect(state.mirrorAsks[0]).toEqual({mode:'auto'});
  // 옮기기(자료 연결 줄 쓰기) 직후: 드라이브 쪽이 실패 → 줄 끝에 [다시]
  state.mirror.push({ok:true,state:'aligned',folders_made:0,folders_fixed:0,files_moved:0,cant:0,pending:1,more:false,stopped:false,stage:'files'});
  await page.evaluate(()=>window.KPTURuntime.api('/rest/v1/app_library_folder_items',{method:'POST',prefer:'return=minimal',body:{document_id:'e0000000-0000-4000-8000-000000000001',folder_id:'a7600000-0000-4000-8000-000000000001',workspace_id:'workspace-1'},singleFlight:false}));
  await expect.poll(()=>state.mirrorAsks.length).toBe(2);
  const note=page.locator('#libraryDriveLine .lu-drive-note');
  await expect(note).toHaveText('드라이브에 못 옮겼어요');
  const again=page.locator('#libraryDriveLine [data-lu-drive-retry]');
  await expect(again).toHaveText('다시');
  await again.click();
  await expect.poll(()=>state.mirrorAsks.length).toBe(3);
  await expect(note).toHaveCount(0);
  await expect(again).toHaveCount(0);
});

// S70-29(2026-11-25 사용자 '다 없애 1회용 기능'): 자료실 ⋯ [드라이브 폴더 맞추기]·[맨 위 파일 정리]·[같은 내용 자료 정리]·[드라이브와 맞는지 보기]는 지웠다.
// 저장 위치가 있어도 ⋯에 넷 다 없다(S70-73: [드라이브에서 가져오기]도 지움 — 자료실을 열 때 자동 등록). S70-76: 드라이브 쪽이 밀리면 줄 끝은 '드라이브에 못 옮겼어요 [다시]'.
for(const width of [390,1280]){
  test(`자료실 ⋯에 한 번 정리 메뉴 넷·가져오기가 없다, 자동 맞추기는 그대로 (${width})`,async({page})=>{
    const state=await boot(page,{width,place:PLACE,mirror:[{ok:true,state:'not_aligned',folders_made:0,folders_fixed:0,files_moved:0,cant:0,pending:1,more:false,stopped:false}]});
    await expect.poll(()=>state.mirrorAsks.length).toBe(1); // 처음 들어오면 '앞으로 같게' 한 번
    expect(state.mirrorAsks[0]).toEqual({mode:'auto'});
    await expect(page.locator('#libraryDriveLine .lu-drive-note')).toHaveText('드라이브에 못 옮겼어요');
    await page.locator('#libraryTopMenuBtn').click();
    const menu=page.locator('#luTopMenu');
    await expect(menu).toBeVisible();
    await expect(menu.locator('[data-lu-top="drive-import"],[data-lu-top="drive-align"],[data-lu-top="top-files"],[data-lu-top="same-content"],[data-lu-top="drive-check"]')).toHaveCount(0);
    for(const word of ['드라이브에서 가져오기','드라이브 폴더 맞추기','맨 위 파일 정리','같은 내용 자료 정리','드라이브와 맞는지 보기'])await expect(menu).not.toContainText(word);
    expect(state.mirrorAsks.every(b=>b?.mode==='auto')).toBe(true);
    expect(state.asks.filter(a=>/drive-check|gather-folders/.test(a.query))).toEqual([]);
  });
}
