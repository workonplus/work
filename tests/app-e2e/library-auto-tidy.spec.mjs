// LIB-자동정리 (docs/design/library-ai-fill.md 6절): opening the library quietly asks the server to tidy the not-yet-tidy
// fields of old documents — no button, no progress text, no AI marker — and never waits for it before showing the list.
// The mock ai-assist applies the server rules (only untidy, non-user fields; tried documents skipped). No real Supabase/Drive/OpenAI.
// LIB-AI분류보완: the tried record is app_library_classify_attempts (with_text); empty project/organization links also make a document a
// candidate, so documents meant to be "done" here mark both links as the person's.
import {openLibraryCategoryEditor} from './helpers/library-categories.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { isStartupRead } from './helpers/startup-reads.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { expandLibraryTree } from './helpers/library-tree.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const now=()=>new Date().toISOString();
const DOC_ID=n=>`e0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const CATS=['교섭','투쟁','교육','선전','정책','회의','기타'];
const WS_ID='b0000000-0000-4000-8000-000000000001';
const OLD='2026-09-01T00:00:00Z';
const LINKS_DONE={project_id:'user',organization_id:'user'};

function makeDocs(count,over={}){
  return Array.from({length:count},(_,i)=>({id:DOC_ID(i+1),workspace_id:WS_ID,project_id:null,organization_id:null,title:`2026_요구안_${i+1}`,category:'기타',source:null,
    document_date:null,file_name:`2026_요구안_${i+1}.hwp`,tags:[],created_at:OLD,updated_at:OLD,field_origin:{},extraction_status:'ready',...(over[i+1]||{})}));
}
// WEEKLY-자료요약 화면 ①: briefs = 자료별 AI 요약 표(app_document_ai_index)에 행이 있는 자료 id. 기본은 모든 자료에 이미 요약이 있음
// (예전 시험의 뜻 그대로). 요약이 없는 자료는 정리가 끝났어도 요약 후보로 보내진다(아래 시험). 가짜 서버는 보낸 자료 중 글자가 있는 것에 행을 만든다.
function baseState(docs,{aiMode='ok',attemptsMode='ok',tried=[],briefs=docs.map(d=>d.id)}={}){
  return {
    user:{id:'user-1',email:'owner@example.org',user_metadata:{display_name:'업무 자료 관리자'}},
    workspace:{id:WS_ID,slug:'team',name:'웹2'},
    docs,aiMode,attemptsMode,tried:new Set(tried),briefs:new Set(briefs),briefReads:[],aiCalls:[],texts:[],patches:[],otherWrites:[],held:[],
  };
}
const AI_TITLE=n=>`2026년 임금교섭 요구안 ${n}`;

async function mockApp(page,state){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const body=(()=>{try{return req.postDataJSON()}catch{return null}})();
    const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data??null)});
    // 서버처럼 한 번에 1,000줄까지만 준다(limit를 더 크게 적어도).
    const cut=rows=>{const from=Number(url.searchParams.get('offset')||0);return rows.slice(from,from+Math.min(Number(url.searchParams.get('limit')||1000),1000))};
    if(path==='/auth/v1/token')return ok({access_token:'e2e-access',refresh_token:'e2e-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:state.user});
    if(path==='/auth/v1/user')return ok(state.user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
    if(path==='/functions/v1/document-actions'){state.texts.push(body);const d=state.docs.find(x=>x.id===body?.document_id);if(d)d.extraction_status='ready';return ok({ok:true,status:'ready',reason:'ok'})}
    if(path==='/functions/v1/ai-assist'){
      // Other screens (home) call ai-assist for their own kinds; only the library tidy is counted here.
      if(body?.kind!=='library_fill'||body?.mode!=='tidy')return ok({ok:false,error:'unsupported_kind',message:'x'},400);
      state.aiCalls.push(body);
      if(state.aiMode==='hold'){state.held.push(route);return}
      if(state.aiMode==='limit')return ok({ok:false,error:'daily_limit',message:'x'},429);
      if(state.aiMode==='missing')return route.fulfill({status:404,contentType:'application/json',body:'{}'});
      let updated=0;
      for(const id of body.document_ids)if(state.docs.find(d=>d.id===id)?.extraction_status==='ready')state.briefs.add(id);
      for(const id of body.document_ids){
        const doc=state.docs.find(d=>d.id===id);if(!doc||state.tried.has(id))continue;
        state.tried.add(id);
        const n=Number(id.slice(-12));let changed=false;
        const want={title:AI_TITLE(n),category:'교섭',source:'공공운수노조',document_date:'2026-10-20'};
        for(const [f,v] of Object.entries(want)){
          if(doc.field_origin[f]==='user')continue;
          if(f==='title'&&doc.title&&!doc.title.startsWith('2026_요구안'))continue;
          if(f==='category'&&doc.category&&doc.category!=='기타'&&CATS.includes(doc.category))continue;
          if((f==='source'||f==='document_date')&&doc[f])continue;
          doc[f]=v;doc.field_origin={...doc.field_origin,[f]:'ai'};changed=true;
        }
        if(changed){doc.updated_at=now();updated++}
      }
      return ok({ok:true,kind:'library_fill',mode:'tidy',updated,fields:updated*4,skipped:body.document_ids.length-updated});
    }
    // UI-앱안알림 4·5: 맨 위 알림 줄이 시작 때 묻는 phone-push notices(POST로 묻는 읽기)는 쓰기로 세지 않는다.
    if(path==='/functions/v1/phone-push'&&['notices','recent'].includes(url.searchParams.get('action')))return ok({ok:true,items:[]});
    // 원드라이브 연결 상태 묻기({action:'status'}, 일정 화면이 읽기만 함)는 쓰기가 아니다. 화면이 빨리 뜨면 이 시험 안에 들어온다(S51-28에서 드러남).
    if(path.startsWith('/functions/v1/')){if(method!=='GET'&&method!=='OPTIONS'&&!isStartupRead(req.url())&&!(path==='/functions/v1/onedrive-photos'&&/^\{"action":"status"\}$/.test(req.postData()||''))&&!(path==='/functions/v1/workspace-drive'&&url.searchParams.get('action')==='drive-mirror')&&!(path==='/functions/v1/library-files'&&/^\{"action":"drive-auto"\}$/.test(req.postData()||'')))state.otherWrites.push(path);return ok({})} // STAB110a(#4274): 앱이 시작 2.5초 뒤 스스로 묻는 잇기 줄 읽기(join_list) 등은 공용 판정(helpers/startup-reads.mjs)으로 뺀다 — 느린 실행에서만 끼어들어 흔들렸다 // S70-73: 자료실을 열 때 드라이브 자동 등록 부탁도 이 시험의 쓰기가 아님 // S69-20: 드라이브 폴더 '앞으로 같게' 부탁은 이 시험의 쓰기가 아님
    if(path==='/rest/v1/app_library_classify_attempts'){
      if(state.attemptsMode==='missing')return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST205'})});
      return ok(cut([...state.tried].map(id=>({document_id:id,with_text:true}))));
    }
    if(path==='/rest/v1/app_document_ai_index'){state.briefReads.push(Object.fromEntries(url.searchParams));return ok(cut([...state.briefs].map(document_id=>({document_id}))))}
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:WS_ID,user_id:state.user.id,role:'owner',workspace:state.workspace,created_at:now()}]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:state.user.id,display_name:'업무 자료 관리자',document_categories:CATS}]);
    if(path==='/rest/v1/app_workspaces')return ok([state.workspace]);
    if(path==='/rest/v1/app_meetings')return ok([]);
    if(path==='/rest/v1/app_documents'){
      if(method==='GET')return ok(url.searchParams.has('or')?state.docs.filter(x=>!['ready','error'].includes(x.extraction_status)):cut(state.docs));
      state.patches.push({method,body});return ok([]);
    }
    if(path.startsWith('/rest/v1/')){if(method!=='GET')state.otherWrites.push(`${method} ${path}`);return ok([])}
    return ok({});
  });
}

// rows:false — 자료가 아주 많으면 닫힌 묶음의 줄은 펼 때 그린다. 줄을 보지 않는 시험은 화면이 뜬 것까지만 기다린다.
async function boot(page,state,{width=390,rows=true}={}){
  await page.setViewportSize({width,height:900});
  await mockApp(page,state);
  await page.goto(`${appOrigin}/app/?view=library`);
  await enterLogin(page);await signInWithSession(page,'owner@example.org');
  await expect(page.locator('#appView')).toBeVisible({timeout:10000});
  if(!rows)return expect(page.locator('#libraryView')).toBeVisible();
  // LIB-토글트리: 들어올 때 맨 위 단만 보이므로(결정 D13) 줄은 그려졌는지(attached)만 보고, 줄을 보는 시험처럼 [모두 펴기]로 연다.
  await expect(page.locator('[data-lu-document]').first()).toBeAttached();
  await expandLibraryTree(page);
  await expect(page.locator('[data-lu-document]').first()).toBeVisible();
}
// LIB-토글트리: 한 토글은 20개까지 그리고 나머지는 [n개 더 보기]로 그린다(설계 5절). 모든 줄 수를 셀 때는 그것을 모두 누른다.
async function showAllRows(page){
  for(let more=page.locator('#documentList [data-lu-more]');await more.count();)await more.first().click();
}
async function leave(page){
  await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'tidy-test'}));
  await expect(page.locator('#calendarView')).toBeVisible();
}
async function reopen(page,{rows=true}={}){
  await page.evaluate(()=>window.KPTURouter.go('library',{source:'tidy-test'}));
  await expect(page.locator('#libraryView')).toBeVisible();
  if(!rows)return;
  await expect(page.locator('[data-lu-document]').first()).toBeAttached();
  await expandLibraryTree(page);
  await expect(page.locator('[data-lu-document]').first()).toBeVisible();
}
// No AI marker, progress or notice anywhere on the library (사용자 결정 ③).
async function expectQuiet(page){
  const text=await page.locator('#libraryView').innerText();
  expect(text).not.toMatch(/AI|자동 ?정리|정리 중|정리 제안|찾는 중|이어서 찾기|✨/);
  expect(await page.locator('#libraryTidy, #libraryTidyBtn, .lt-row, [data-ai], [data-field-origin]').count()).toBe(0);
}

for(const width of [390,1440]){
  test(`opening the library quietly tidies untidy old documents with no button or marker (${width})`,async({page})=>{
    const state=baseState(makeDocs(3,{3:{title:'정리된 제목',category:'정책',source:'국토교통부',document_date:'2026-01-02',field_origin:LINKS_DONE}}));
    await boot(page,state,{width});
    // Document 3 is already tidy and is not sent; 1 and 2 go in one request with ids only.
    await expect.poll(()=>state.aiCalls.length).toBe(1);
    expect(state.aiCalls[0]).toEqual({kind:'library_fill',mode:'tidy',document_ids:[DOC_ID(1),DOC_ID(2)]});
    // Text is already stored for these documents: no document-text call.
    expect(state.texts).toEqual([]);
    // The list refreshes by itself; the screen never writes the documents itself.
    await expect(page.locator('.lu-row-title',{hasText:AI_TITLE(1)})).toHaveCount(1);
    expect(state.patches).toEqual([]);expect(state.otherWrites).toEqual([]);
    await expectQuiet(page);
    // The 자료 분류 수정 window no longer has the proposal list.
    await openLibraryCategoryEditor(page);
    await expect(page.locator('#libraryManageModal')).toBeVisible();
    expect(await page.locator('#libraryManageModal').innerText()).not.toMatch(/정리 제안|이어서 찾기/);
  });
}

test('user fields and tried documents are not sent; reopening does not call AI for the same documents again',async({page})=>{
  const state=baseState(makeDocs(4,{2:{field_origin:{title:'user',category:'user',source:'user',document_date:'user',...LINKS_DONE}},3:{classification_note:'사용자 수정',field_origin:{organization_id:'user'}}}),{tried:[DOC_ID(4)]});
  await boot(page,state);
  await expect.poll(()=>state.aiCalls.length).toBe(1);
  expect(state.aiCalls[0].document_ids).toEqual([DOC_ID(1)]);
  await expect(page.locator('.lu-row-title',{hasText:AI_TITLE(1)})).toHaveCount(1);
  // Leave and come back: the same documents are not sent again.
  await leave(page);await reopen(page);
  await page.waitForTimeout(400);
  expect(state.aiCalls.length).toBe(1);
});

// 시도·요약 기록이 1,000줄을 넘으면 뒤가 잘려, 이미 해 본 자료를 열 때마다 다시 보내던 고장(한 번 열 때 최대 8묶음).
for(const width of [412,1280]){
  test(`more than 1,000 tried documents: only the new one is sent, and reopening sends nothing (${width})`,async({page})=>{
    const docs=makeDocs(1205),fresh=DOC_ID(1205);
    const state=baseState(docs,{tried:docs.map(d=>d.id).filter(id=>id!==fresh)});
    await boot(page,state,{width,rows:false});
    await expect.poll(()=>state.aiCalls.flatMap(c=>c.document_ids)).toEqual([fresh]);
    const again=async()=>{const reads=state.briefReads.length;await leave(page);await reopen(page,{rows:false});await expect.poll(()=>state.briefReads.slice(reads).some(q=>q.offset==='1000')).toBe(true)};
    // 두 번째 열기: 보낼 것이 없다. 세 번째 열기 전에 새 자료 하나를 더하면 그것만 보낸다 — 두 번째 열기가 하나라도 보냈으면 이 차례에 끼어 있다.
    await again();
    const [added]=makeDocs(1206).slice(-1);state.docs.push(added);
    await again();
    await expect.poll(()=>state.aiCalls.flatMap(c=>c.document_ids)).toEqual([fresh,added.id]);
  });
}

test('documents without stored text are read first (3 at a time), at most 8 requests of 10 per opening',async({page})=>{
  const docs=makeDocs(95).map((d,i)=>i<4?{...d,extraction_status:'pending'}:d);
  const state=baseState(docs);
  await boot(page,state);
  await expect.poll(()=>state.aiCalls.length,{timeout:15000}).toBe(8);
  expect(state.aiCalls.map(c=>c.document_ids.length)).toEqual(Array(8).fill(10));
  expect(state.texts.map(t=>t.document_id)).toEqual(docs.slice(0,4).map(d=>d.id));
  await page.waitForTimeout(300);
  expect(state.aiCalls.length).toBe(8);
});

test('the list shows without waiting for AI; leaving the library stops further requests',async({page})=>{
  const state=baseState(makeDocs(25),{aiMode:'hold'});
  await boot(page,state);
  await expect.poll(()=>state.aiCalls.length).toBe(1);
  // List is visible and usable while the AI answer is pending.
  await showAllRows(page);
  await expect(page.locator('[data-lu-document]')).toHaveCount(25);
  await expectQuiet(page);
  await leave(page);
  for(const r of state.held)await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,kind:'library_fill',mode:'tidy',updated:0,fields:0,skipped:10})});
  await page.waitForTimeout(400);
  expect(state.aiCalls.length).toBe(1);
});

test('browser storage is the same before and after a tidy run (the tidy record lives on the server only)',async({page})=>{
  const state=baseState(makeDocs(3),{aiMode:'hold'});
  await boot(page,state);
  await expect.poll(()=>state.aiCalls.length).toBe(1);
  const snapshot=async()=>JSON.stringify(await page.context().storageState());
  const before=await snapshot();
  // The server tidies documents 1–3, then the screen reloads the list.
  for(const d of state.docs){d.title=AI_TITLE(Number(d.id.slice(-12)));d.field_origin={title:'ai'};d.updated_at=now()}
  for(const r of state.held)await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({ok:true,kind:'library_fill',mode:'tidy',updated:3,fields:3,skipped:0})});
  await expect(page.locator('.lu-row-title',{hasText:AI_TITLE(1)})).toHaveCount(1);
  expect(await snapshot()).toBe(before);
});

test('limit reached or server not ready: stops quietly, the library keeps working, no retry in this session',async({page})=>{
  {const state=baseState(makeDocs(25),{aiMode:'limit'});
   await boot(page,state);
   await expect.poll(()=>state.aiCalls.length).toBe(1);
   await expectQuiet(page);
   await leave(page);await reopen(page);
   await page.waitForTimeout(400);
   expect(state.aiCalls.length).toBe(1);
   await showAllRows(page);
   await expect(page.locator('[data-lu-document]')).toHaveCount(25);}
});

test('before the DB is applied (no attempts table) nothing is sent to AI',async({page})=>{
  const state=baseState(makeDocs(5),{attemptsMode:'missing'});
  await boot(page,state);
  await page.waitForTimeout(600);
  expect(state.aiCalls).toEqual([]);
  await expectQuiet(page);
});

// SEARCH-전체검색 ② 기존 자료 글자 채우기: 자료실을 열 때 아직 안 읽은 자료를 한 번에 5개씩만, 화면 표시 없이 읽는다.
test('opening the library reads at most 5 unread documents at a time, quietly, and not again for the same ones',async({page})=>{
  const docs=makeDocs(12,{}).map(d=>({...d,title:'정리된 제목 '+d.id,category:'정책',source:'국토교통부',document_date:'2026-01-02',extraction_status:'pending',field_origin:LINKS_DONE}));
  const state=baseState(docs);
  await boot(page,state);
  await expect.poll(()=>state.texts.length).toBe(5);
  expect(state.texts.map(t=>t.document_id)).toEqual(docs.slice(0,5).map(d=>d.id));
  await page.waitForTimeout(300);
  expect(state.texts.length).toBe(5);
  await expectQuiet(page);
  await leave(page);await reopen(page);
  await expect.poll(()=>state.texts.length).toBe(10);
  await page.waitForTimeout(300);
  expect(state.texts.length).toBe(10);
  expect(state.otherWrites).toEqual([]);
});

// WEEKLY-자료요약 화면 ① (설계 2.2절 Q4 ②): 이미 정리·시도가 끝난 예전 자료도 요약 표에 행이 없으면 한 번 보낸다(오래된 것부터, 정리할 자료 뒤).
// 요약이 생기면(가짜 서버가 행을 만듦) 다시 열어도 보내지 않는다. 옛 요약 행이 있는 자료(행 있음)와 글자 없는 자료는 보내지 않는다.
test('already tidied old documents without a summary row are sent once for the summary, oldest first; not again after the row exists',async({page})=>{
  const done={title:'정리된 제목',category:'정책',source:'국토교통부',document_date:'2026-01-02',field_origin:LINKS_DONE};
  const docs=makeDocs(5,{1:{...done,created_at:'2026-08-20T00:00:00Z'},2:{...done,created_at:'2026-08-01T00:00:00Z'},3:{...done},4:{...done,extraction_status:'error'},5:{}});
  const state=baseState(docs,{tried:[DOC_ID(1),DOC_ID(2),DOC_ID(3),DOC_ID(4)],briefs:[DOC_ID(3),DOC_ID(5)]});
  await boot(page,state);
  await expect.poll(()=>state.aiCalls.length).toBe(1);
  expect(state.aiCalls[0]).toEqual({kind:'library_fill',mode:'tidy',document_ids:[DOC_ID(5),DOC_ID(2),DOC_ID(1)]});
  expect(state.briefReads[0]).toMatchObject({workspace_id:`eq.${WS_ID}`,select:'document_id'});
  await expectQuiet(page);
  await leave(page);await reopen(page);
  await page.waitForTimeout(400);
  expect(state.aiCalls.length).toBe(1);
  expect(state.patches).toEqual([]);expect(state.otherWrites).toEqual([]);
});

// STAB110a(#4274): 앱은 연 뒤 2.5초 뒤 스스로 잇기 줄을 한 번 묻는다(meeting-transcribe join_list, POST지만 읽기). 위 시험들이 2.5초를 넘길 만큼
// 느린 실행에서만 그 읽기가 '다른 쓰기'로 잡혀 흔들렸다. 그 읽기가 실제로 온 뒤에도 다른 쓰기가 없는지 본다(고치기 전 실패).
test('the read the app sends by itself after start (join_list) is not taken for a write',async({page})=>{
  const state=baseState(makeDocs(3));
  const joined=page.waitForResponse(r=>r.url().includes('/functions/v1/meeting-transcribe')&&r.url().includes('action=join_list'),{timeout:15000});
  await boot(page,state);
  await joined;
  expect(state.otherWrites).toEqual([]);
});
