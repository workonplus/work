import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
// AGREEMENT ③(설계 docs/design/agreement-library.md 7절): 조직 관리 ⋯ [합의서 모음] 창 — 점검표·문서·찾기·올리기·고치기.
// 서버는 가짜(저장 흐름만 확인). 이름·조항 글은 모두 지어낸 것(가상 가 지부·가상공사). 시계는 2026-10-06 고정(점검표 2022~2026).
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
const orgs=[{id:'oa',workspace_id:'w',name:'가상 가 지부',active:true,created_by:owner,updated_at:stamp},{id:'ob',workspace_id:'w',name:'가상 나 지부',active:true,created_by:owner,updated_at:stamp},{id:'oc',workspace_id:'w',name:'가상 다 지부',active:true,created_by:owner,updated_at:stamp}];
const docOf=(id,name)=>({id:'d'+id,title:name.replace(/\.[^.]+$/,''),file_name:name,mime_type:'application/x-hwp',file_id:'g'+id,drive_url:'https://drive.google.com/file/d/g'+id+'/view',created_at:stamp});
const fileOf=(id,name,o={})=>({id,document_id:'d'+id,file_kind:'agreement',doc_kind:null,valid_from:null,valid_to:null,text_state:'ready',text_chars:120,split_rule:1,sort_order:0,created_at:stamp,app_documents:docOf(id,name),...o});
const caseOf=(id,org,year,kind,o={})=>({id,workspace_id:'w',organization_id:org,year,kind,title:`${year} ${kind==='wage'?'임금교섭':'단체교섭'}`,counterpart:'가상공사',status:'concluded',valid_from:null,valid_to:null,folder_id:null,deleted_at:null,created_at:stamp,
 demand_sent_on:null,first_session_on:null,broke_off_on:null,strike_right_on:null,tentative_on:null,signed_on:null,demand_summary:null,employer_summary:null,agreed_summary:null,app_bargaining_mandates:[],app_bargaining_ratifications:[],app_bargaining_case_files:[],...o});
const piece=(id,file,seq,o={})=>({id,case_file_id:file,workspace_id:'w',seq,piece_type:'article',chapter:null,in_addendum:false,article_no:String(seq),title:null,body:'',topics:[],topics_by:'rule',flag:'ok',flag_reason:null,edited_by_user:false,...o});
function seed(){
 return {
  cases:[
   caseOf('c25','oa',2025,'collective',{valid_from:'2025-04-01',valid_to:'2027-03-31',app_bargaining_case_files:[fileOf('f25','가지부_2025_단체협약.hwp',{doc_kind:'collective'})]}),
   caseOf('c22','oa',2022,'collective',{valid_from:'2022-04-01',valid_to:'2025-03-31',app_bargaining_case_files:[fileOf('f22','가지부_2022_단체협약.hwp')]}),
   caseOf('w26','oa',2026,'wage'),
   caseOf('c24','ob',2024,'collective',{app_bargaining_case_files:[fileOf('fscan','나지부_2024_단체협약.pdf',{text_state:'scan',text_chars:null})]})],
  pieces:[
   piece('p1','f25',1,{piece_type:'preamble',article_no:null,title:'전문',body:'가상공사와 가상 가 지부는 다음과 같이 맺는다.'}),
   piece('p2','f25',2,{chapter:'제1장 총칙',article_no:'1',title:'목적',body:'이 협약은 근로조건을 정한다.'}),
   piece('p3','f25',3,{chapter:'제2장 근로시간과 휴가',article_no:'6',title:'휴일근로수당',body:'휴일에 일하면 통상임금의 100분의 150을 준다.\n제7조(연차휴가) 연차휴가는 법에서 정한 날수에 2일을 더한다.',topics:['휴일수당','임금'],flag:'doubt',flag_reason:'조 번호 건너뜀 · 제1조 다음 제6조'}),
   piece('p4','f25',4,{chapter:'부칙',in_addendum:true,article_no:'1',title:'시행일',body:'체결한 날부터 시행한다.',topics:['유효기간']}),
   piece('q1','f22',1,{article_no:'6',title:'휴일근로수당',body:'휴일에 일하면 통상임금의 100분의 130을 준다.',topics:['휴일수당']})],
 };
}
async function fixture(page,{width,features=['bargaining']}={}){
 await page.setViewportSize({width,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await openHome(page,{features});
 const db={...seed(),posts:[],patches:[],rpcs:[],splits:[],uploads:[],seq:0};
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 // 실제 서버처럼: 답 하나는 1,000줄에서 말없이 자르고, offset부터 준다.
 const cut=(url,rows)=>{const at=Number(url.searchParams.get('offset')||0),n=Math.min(Number(url.searchParams.get('limit')||1000),1000);return rows.slice(at,at+n)};
 const idOf=url=>(url.searchParams.get('id')||'').slice(3);
 await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('id')||'';
  const ids=id.startsWith('in.(')?id.slice(4,-1).split(','):id?[id.slice(3)]:null;return json(route,ids?orgs.filter(o=>ids.includes(o.id)):orgs)});
 await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>{const q=new URL(route.request().url()).searchParams;return json(route,q.get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner})))});
 for(const t of ['app_suborganization_updates','app_notes','app_record_links'])await page.route(SB+`/rest/v1/${t}?**`,route=>json(route,[]));
 await page.route(/\/rest\/v1\/app_bargaining_cases(\?|$)/,route=>{const req=route.request(),url=new URL(req.url());
  if(req.method()==='GET'){const org=(url.searchParams.get('organization_id')||'').slice(3);return json(route,cut(url,db.cases.filter(c=>(!org||c.organization_id===org)&&!c.deleted_at)))}
  if(req.method()==='POST'){const b=req.postDataJSON();db.posts.push({table:'cases',...b});const row=caseOf('cn'+(++db.seq),b.organization_id,b.year,b.kind,b);db.cases.push(row);return json(route,[row],201)}
  if(req.method()==='PATCH'){const b=req.postDataJSON();db.patches.push({table:'cases',id:idOf(url),...b});Object.assign(db.cases.find(c=>c.id===idOf(url))||{},b);return json(route,[])}
  return route.continue()});
 await page.route(/\/rest\/v1\/app_bargaining_clauses(\?|$)/,route=>{const req=route.request(),url=new URL(req.url()),q=url.searchParams;
  if(req.method()==='PATCH'){const b=req.postDataJSON();db.patches.push({table:'clauses',id:idOf(url),...b});const row=db.pieces.find(p=>p.id===idOf(url));if(!row)return json(route,[]);Object.assign(row,b);return json(route,[{id:row.id}])}
  if(q.get('case_file_id')){if(db.failPieces){db.failPieces--;return json(route,{message:'x'},500)}return json(route,cut(url,db.pieces.filter(p=>'eq.'+p.case_file_id===q.get('case_file_id')).sort((a,b)=>a.seq-b.seq)))}
  if(q.get('and')){db.finds=(db.finds||[]).concat(q.get('and'));const topic=/topics\.cs\.\{"([^"]+)"\}/.exec(q.get('and'))?.[1],words=[...q.get('and').matchAll(/body\.ilike\.\*([^*]*)\*/g)].map(m=>m[1]);
   return json(route,cut(url,db.pieces.filter(p=>(!topic||p.topics.includes(topic))&&words.every(w=>((p.title||'')+p.body).includes(w)))))}
  return json(route,cut(url,db.pieces.map(p=>({case_file_id:p.case_file_id,piece_type:p.piece_type,flag:p.flag}))))});
 await page.route(SB+'/rest/v1/rpc/app_bargaining_clauses_replace',route=>{const b=route.request().postDataJSON();db.rpcs.push(b);
  db.pieces=db.pieces.filter(p=>p.case_file_id!==b.p_case_file_id).concat(b.p_pieces.map((p,i)=>piece('r'+(++db.seq),b.p_case_file_id,i+1,p)));return json(route,{ok:true,state:b.p_state,clauses:b.p_pieces.length})});
 await page.route(/\/rest\/v1\/app_bargaining_case_files(\?|$)/,route=>{const req=route.request(),url=new URL(req.url());
  if(req.method()==='POST'){const b=req.postDataJSON();db.posts.push({table:'files',...b});const up=db.uploads.find(u=>u.id===b.document_id);
   const row={id:'fn'+(++db.seq),doc_kind:null,valid_from:null,valid_to:null,text_state:'none',text_chars:null,split_rule:null,created_at:'2026-10-06T00:00:00Z',...b,app_documents:up||docOf('x','x.hwp')};
   db.cases.find(c=>c.id===b.case_id)?.app_bargaining_case_files.push(row);const {app_documents,...plain}=row;return json(route,[plain],201)}
  if(req.method()==='PATCH'){const b=req.postDataJSON();db.patches.push({table:'files',id:idOf(url),...b});if(db.failFilePatch){db.failFilePatch--;return json(route,{message:'x'},400)}for(const c of db.cases){const f=c.app_bargaining_case_files.find(x=>x.id===idOf(url));if(f)Object.assign(f,b)}return json(route,[])}
  return json(route,[])});
 // 조항 나누기(서버 동작 흉내): 올린 파일을 '글 있음'으로 바꾸고 조항 둘을 만든다. 글은 돌려주지 않는다.
 await page.route(SB+'/functions/v1/document-actions**',route=>{const b=route.request().postDataJSON();if(b?.action!=='agreement-split')return route.fallback();db.splits.push(b);
  if(db.failSplit)return json(route,{error:'AGREEMENT_READ_FAILED',code:'AGREEMENT_READ_FAILED'},503);
  for(const c of db.cases){const f=c.app_bargaining_case_files.find(x=>x.id===b.case_file_id);if(f&&f.text_state!=='scan'){Object.assign(f,{text_state:'ready',text_chars:40,split_rule:1});
   db.pieces=db.pieces.filter(p=>p.case_file_id!==f.id).concat([piece('s'+(++db.seq),f.id,1,{article_no:'1',title:'목적',body:'새로 올린 가상 합의서의 목적.'}),piece('s'+(++db.seq),f.id,2,{article_no:'2',title:'정년',body:'정년은 만 61세로 한다.',topics:['정년']})])}}
  return json(route,{ok:true,state:'ready',clauses:2,articles:2,doubts:0,unsplit:false,cut:false})});
 // 올리기(업무 자료 올리기 길 흉내 — bargaining-cases.spec.mjs 파일 칸 시험과 같은 모양).
 const folders=[{id:'fp',workspace_id:'w',parent_id:null,project_id:null,name:'조직',sort_order:1024,created_at:stamp,organization_id:null},...orgs.map((o,i)=>({id:'forg'+i,workspace_id:'w',parent_id:'fp',project_id:null,name:o.name,sort_order:1024,created_at:stamp,organization_id:o.id}))];
 await page.route(/\/rest\/v1\/app_profiles(\?|$)/,route=>route.request().method()==='GET'&&new URL(route.request().url()).searchParams.get('select')==='org_files_folder'?json(route,[{org_files_folder:'fp'}]):route.fallback());
 await page.route(/\/rest\/v1\/app_library_folders(\?|$)/,route=>{const req=route.request(),q=new URL(req.url()).searchParams;
  if(req.method()==='POST'){const row={id:'fcase'+(++db.seq),created_at:stamp,organization_id:null,...req.postDataJSON()};folders.push(row);return json(route,[row],201)}
  if(q.get('id'))return json(route,folders.filter(f=>'eq.'+f.id===q.get('id')));
  if(q.get('organization_id')==='not.is.null')return json(route,folders.filter(f=>f.organization_id).map(f=>({id:f.id,organization_id:f.organization_id})));
  return json(route,folders)});
 await page.route(/\/rest\/v1\/app_library_folder_items(\?|$)/,route=>route.request().method()==='POST'?route.fulfill({status:201,body:''}):json(route,[]));
 await page.route(/\/rest\/v1\/app_documents(\?|$)/,route=>{const req=route.request(),url=new URL(req.url());
  if(req.method()==='PATCH'){const b=req.postDataJSON();return json(route,[{id:idOf(url),organization_id:b.organization_id}])}return json(route,[])});
 await page.route(SB+'/functions/v1/library-files**',route=>{const req=route.request();
  if(!/multipart/.test(req.headers()['content-type']||''))return json(route,{ok:true,added:0});
  const raw=(req.postDataBuffer()||Buffer.from('')).toString('utf8'),name=raw.match(/filename="([^"]*)"/)?.[1]||'file',n=db.uploads.length+1;
  const row={id:'dn'+n,workspace_id:'w',title:name.replace(/\.[^.]+$/,''),file_name:name,mime_type:'application/x-hwp',file_id:'gn'+n,drive_url:'https://drive.google.com/file/d/gn'+n+'/view',created_at:'2026-10-06T00:00:00Z',category:'기타',tags:[],field_origin:{}};
  db.uploads.push(row);return json(route,{ok:true,document:row})});
 return {db,errors};
}
const win=page=>page.locator('#agModal');
async function openLibrary(page){
 await clickView(page,'team');
 await expect(page.locator('#soOrganizationList [data-so-org="oa"]')).toBeVisible();
 await page.locator('#soTeamMore').click();
 await expect(page.locator('#soTeamMenu [data-so-agreements]')).toBeVisible();
 await page.locator('#soTeamMenu [data-so-agreements]').click();
 await expect(win(page)).toBeVisible();
 await expect(win(page).locator('.ag-gap')).toBeVisible();
}
const noOverflow=async page=>expect(await page.evaluate(()=>{const c=document.querySelector('#agModal .ag-card');return Math.max(document.documentElement.scrollWidth-document.documentElement.clientWidth,c.scrollWidth-c.clientWidth)})).toBeLessThanOrEqual(0);
const tab=(page,key)=>win(page).locator(`[data-ag-tabs] [data-ag-view="${key}"]`).locator('visible=true');
const cells=(page,org)=>win(page).locator(`.ag-gap [data-ag-row="${org}"] td`).allTextContents();

test('합의서 모음: 기능이 꺼진 작업공간에는 메뉴 줄이 없다',async({page})=>{
 asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
 const {errors}=await fixture(page,{width:1280,features:[]});
 await clickView(page,'team');
 await expect(page.locator('#soOrganizationList [data-so-org="oa"]')).toBeVisible();
 await page.locator('#soTeamMore').click();
 await expect(page.locator('#soTeamMenu')).toBeVisible();
 await expect(page.locator('#soTeamMenu [data-so-agreements]')).toHaveCount(0);
 await expect(page.locator('#agModal')).toHaveCount(0);
 expect(errors).toEqual([]);
});

for(const width of [412,1280])test(`합의서 모음: 점검표 → 문서 → 조항, 맞음·주제·종류·유효기간 저장, 다시 열어도 그대로 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await openLibrary(page);
 // 점검표: 그해 문서는 조 수, 앞 문서의 유효기간이 덮는 해는 ↳, 스캔본·없음은 글자로. 빠진 것 숫자.
 expect(await cells(page,'oa')).toEqual(['가상 가 지부','1조','↳','↳','3조','↳']);
 expect(await cells(page,'ob')).toEqual(['가상 나 지부','없음','없음','스캔본','없음','없음']);
 expect(await cells(page,'oc')).toEqual(['가상 다 지부','없음','없음','없음','없음','없음']);
 await expect(win(page).locator('[data-ag-counts]')).toHaveText('없음 9 · 스캔본 1 · 확인 1');
 await noOverflow(page);
 await win(page).locator('[data-ag-group="wage"]').click();
 expect(await cells(page,'oa')).toEqual(['가상 가 지부','없음','없음','없음','없음','파일 없음']);
 await win(page).locator('[data-ag-group="collective"]').click();
 // 칸을 누르면 그 문서. 문서 줄에 종류·유효기간·현행·조 수, 조항 줄에 조 번호·제목·확인.
 await win(page).locator('.ag-gap [data-ag-row="oa"] td').nth(4).locator('[data-ag-open]').click();
 const docPane=win(page).locator('[data-ag-doc]');
 await expect(docPane.locator('.ag-lhead b')).toHaveText('가상 가 지부 2025 단체협약');
 await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(4);
 await expect(docPane.locator('[data-ag-piece-open="p3"]')).toContainText('제6조');
 await expect(docPane.locator('[data-ag-piece-open="p3"] .ag-e')).toHaveText('확인');
 await expect(docPane.locator('[data-ag-piece-open="p4"] .ag-no')).toHaveText('부칙 제1조');
 if(width===1280){await expect(win(page).locator('[data-ag-list] [data-ag-open="f25"] .ag-t')).toHaveText('2025 단체협약');
  await expect(win(page).locator('[data-ag-list] [data-ag-open="f25"] .ag-m')).toHaveText('2025.04~2027.03 · 현행 · 3조');}
 // 조항: 출처 줄(조 번호·문서·유효기간·현행)·확인 까닭·주제·원문.
 await docPane.locator('[data-ag-piece-open="p3"]').click();
 const pc=win(page).locator('[data-ag-piece]');
 await expect(pc.locator('.ag-lhead b')).toHaveText('제6조(휴일근로수당)');
 await expect(pc.locator('[data-ag-cite]')).toHaveText('가상 가 지부 2025 단체협약 제6조(휴일근로수당) · 2025.04~2027.03 · 현행');
 await expect(pc.locator('[data-ag-why]')).toHaveText('조 번호 건너뜀 · 제1조 다음 제6조');
 await expect(pc.locator('[data-ag-text]')).toContainText('통상임금의 100분의 150');
 await noOverflow(page);
 // [맞음] → 확인 표시 사라짐, 서버 저장(사람이 고친 줄 표시).
 await pc.locator('[data-ag-ok]').click();
 await expect(pc.locator('[data-ag-why]')).toHaveCount(0);
 await expect.poll(()=>db.patches.find(p=>p.table==='clauses'&&p.id==='p3'&&p.flag==='ok')).toMatchObject({flag:'ok',flag_reason:null,edited_by_user:true});
 // 주제 빼기·더하기.
 await pc.locator('[data-ag-untag="임금"]').click();
 await expect(pc.locator('[data-ag-untag]')).toHaveCount(1);
 await pc.locator('[data-ag-tag]').selectOption('휴가');
 await expect(pc.locator('[data-ag-untag="휴가"]')).toBeVisible();
 await expect.poll(()=>db.pieces.find(p=>p.id==='p3').topics).toEqual(['휴일수당','휴가']);
 expect(db.patches.filter(p=>p.table==='clauses').every(p=>p.topics_by!=='rule'&&!('body' in p))).toBe(true); // 원문은 화면에서 고치지 않는다
 // 폰: 뒤로가기는 한 겹씩(조항 → 문서 → 목록). PC는 세 칸이 나란히.
 if(width===412){
  await expect(docPane).toBeHidden();
  await pc.locator('[data-ag-back]').click();
  await expect(docPane).toBeVisible();await expect(pc).toBeHidden();
 }else{await expect(win(page).locator('[data-ag-list]')).toBeVisible();await expect(docPane).toBeVisible();await expect(pc).toBeVisible();}
 // 문서 종류·유효기간 고치기(달력 입력) → 서버 저장.
 await docPane.locator('[data-ag-kind="f25"]').selectOption('supplement');
 await expect.poll(()=>db.patches.find(p=>p.table==='files'&&p.doc_kind==='supplement')).toMatchObject({id:'f25',doc_kind:'supplement'});
 await expect(docPane.locator('.ag-lhead b')).toHaveText('가상 가 지부 2025 보충협약');
 await docPane.locator('[data-ag-kind="f25"]').selectOption('collective');
 await docPane.locator('[data-ag-to="f25"]').fill('2026-09-30');
 await docPane.locator('[data-ag-to="f25"]').dispatchEvent('change');
 await expect.poll(()=>db.patches.find(p=>p.table==='files'&&p.valid_to==='2026-09-30')).toMatchObject({id:'f25',valid_from:'2025-04-01',valid_to:'2026-09-30'});
 await docPane.locator('[data-ag-from="f25"]').fill('2027-01-01');
 await docPane.locator('[data-ag-from="f25"]').dispatchEvent('change'); // 시작이 끝보다 늦으면 저장하지 않고 되돌림
 await expect(docPane.locator('[data-ag-from="f25"]')).toHaveValue('2025-04-01');
 expect(db.patches.some(p=>p.valid_from==='2027-01-01')).toBe(false);
 // 스캔본 문서: '스캔본'이라고만 보이고 조항 줄이 없다.
 if(width===412)await docPane.locator('[data-ag-back]').click();
 await win(page).locator('[data-ag-list] [data-ag-open="fscan"]').click();
 await expect(docPane.locator('[data-ag-state]')).toHaveText('스캔본 · 글자 없음');
 await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(0);
 await expect(docPane.locator('.ag-lines')).toHaveText('스캔본');
 // 닫고 다시 열어도(서버에서 다시 읽음) 고친 것이 그대로.
 await win(page).locator('[data-ag-close]').click();
 await expect(win(page)).toBeHidden();
 await page.locator('#soTeamMore').click();
 await page.locator('#soTeamMenu [data-so-agreements]').click();
 await expect(win(page).locator('[data-ag-counts]')).toHaveText('없음 9 · 스캔본 1'); // 확인 0
 await tab(page,'docs').click();
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 await docPane.locator('[data-ag-piece-open="p3"]').click();
 await expect(pc.locator('[data-ag-untag]')).toHaveText(['휴일수당×','휴가×']);
 await expect(pc.locator('[data-ag-ok]')).toHaveCount(0);
 await noOverflow(page);
 expect(errors).toEqual([]);
});

test('합의서 모음: 나누기·합치기는 조항 목록을 통째로 갈아 끼우고, 다시 나누기는 고친 줄이 있으면 한 번 묻는다 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 await openLibrary(page);
 await tab(page,'docs').click();
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 const docPane=win(page).locator('[data-ag-doc]'),pc=win(page).locator('[data-ag-piece]');
 await docPane.locator('[data-ag-piece-open="p3"]').click();
 // [나누기]: 새 조가 시작되는 줄을 누른다 → 그 줄부터 새 조(제7조(연차휴가)).
 await pc.locator('[data-ag-split]').click();
 await expect(pc.locator('[data-ag-cut-at]')).toHaveCount(1);
 await pc.locator('[data-ag-cut-at="1"]').click();
 await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(5);
 await expect(pc.locator('.ag-lhead b')).toHaveText('제7조(연차휴가)');
 await expect(pc.locator('[data-ag-text]')).toHaveText('연차휴가는 법에서 정한 날수에 2일을 더한다.');
 await expect.poll(()=>db.rpcs.length).toBe(1); // 화면이 먼저 바뀌고 저장은 그 뒤에 간다 — 저장이 간 것을 기다려서 본다
 expect(db.rpcs[0]).toMatchObject({p_case_file_id:'f25',p_state:'ready',p_force:true,p_rule:1});
 expect(db.rpcs[0].p_pieces.map(p=>[p.article_no,p.title,p.edited_by_user])).toEqual([[null,'전문',false],['1','목적',false],['6','휴일근로수당',true],['7','연차휴가',true],['1','시행일',false]]);
 expect(db.rpcs[0].p_pieces[2].body).toBe('휴일에 일하면 통상임금의 100분의 150을 준다.');
 // [합치기]: 앞 조에 붙인다(조 머리는 글자로 되살림 — 버리는 글자 없음).
 // 앞의 [나누기] 저장이 도는 동안에는 받지 않는다('저장하는 중이에요') — 받아지면 화면이 그 자리에서 바뀐다.
 await expect(async()=>{if(await docPane.locator('[data-ag-piece-open]').count()===5)await pc.locator('[data-ag-merge]').click();await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(4,{timeout:1500});}).toPass({timeout:15000});
 await expect(pc.locator('.ag-lhead b')).toHaveText('제6조(휴일근로수당)');
 await expect(pc.locator('[data-ag-text]')).toContainText('제7조(연차휴가)');
 await expect.poll(()=>db.rpcs.length).toBe(2);
 expect(db.rpcs[1].p_pieces[2].body).toBe('휴일에 일하면 통상임금의 100분의 150을 준다.\n제7조(연차휴가)\n연차휴가는 법에서 정한 날수에 2일을 더한다.');
 // [다시 나누기]: 고친 줄이 있으면 확인 한 번(취소하면 그대로), 확인하면 서버에 덮기(force)로 부른다.
 // 앞의 [합치기] 저장이 도는 동안에는 '저장하는 중이에요'만 뜨고 받지 않는다 — 저장이 끝난 뒤 누른 것이 묻는 창을 연다.
 const cancel=page.getByRole('button',{name:'취소',exact:true});
 await expect(async()=>{await docPane.locator('[data-ag-resplit]').click();await expect(cancel).toBeVisible({timeout:700});}).toPass({timeout:15000});
 await cancel.click();
 expect(db.splits).toHaveLength(0);
 await docPane.locator('[data-ag-resplit]').click();
 await page.getByRole('button',{name:'다시 나누기',exact:true}).last().click();
 await expect.poll(()=>db.splits.length).toBe(1);
 expect(db.splits[0]).toEqual({action:'agreement-split',case_file_id:'f25',force:true});
 await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(2);
 expect(errors).toEqual([]);
});

test('합의서 모음: 찾기 — 조직마다 한 덩어리, 없음은 까닭을 가른다(찾아봤지만 없음 / 읽을 수 있는 합의서 없음 / 합의서 없음) 412px',async({page})=>{
 const {db,errors}=await fixture(page,{width:412});
 await openLibrary(page);
 await tab(page,'find').click();
 await win(page).locator('[data-ag-topic="휴일수당"]').click();
 const res=win(page).locator('[data-ag-results]');
 await expect(res.locator('[data-ag-hit]')).toHaveCount(1); // 기본은 현행만
 // 고른 주제는 공용 칩 모양(글자 + 짧은 밑줄): 덧그린 칠이 글자를 덮지 않는다(고른 칩이 검은 상자로 보이던 것).
 const mark=await win(page).locator('[data-ag-topic="휴일수당"]').evaluate(el=>['::before','::after'].map(k=>{const c=getComputedStyle(el,k),on=c.content!=='none'&&c.backgroundColor!=='rgba(0, 0, 0, 0)';return on?parseFloat(c.height):0}));
 expect(Math.max(...mark)).toBeGreaterThan(0);expect(Math.max(...mark)).toBeLessThanOrEqual(4);
 await expect(res.locator('[data-ag-hit="p3"] .ag-c')).toContainText('제6조(휴일근로수당)');
 await expect(res.locator('[data-ag-hit="p3"] .ag-c')).toContainText('2025 단체협약 · 2025.04~2027.03 · 현행');
 await expect(res.locator('[data-ag-hit="p3"] .ag-q')).toContainText('통상임금의 100분의 150');
 await expect(res.locator('[data-ag-none="ob"]')).toContainText('읽을 수 있는 합의서 없음');
 await expect(res.locator('[data-ag-none="ob"]')).toContainText('못 읽음 2024 단체협약(스캔본)');
 await expect(res.locator('[data-ag-none="oc"]')).toHaveText('합의서 없음');
 expect(db.finds.at(-1)).toContain('topics.cs.{"휴일수당"}');
 await noOverflow(page);
 // [지난 판도]: 지난 판 조항도 유효기간과 함께.
 await win(page).locator('[data-ag-scope="all"]').click();
 await expect(res.locator('[data-ag-hit]')).toHaveCount(2);
 await expect(res.locator('[data-ag-hit="q1"] .ag-c')).toContainText('2022 단체협약 · 2022.04~2025.03 · 지난 판');
 // 낱말: 찾아봤지만 없음(찾아본 문서가 붙는다).
 await win(page).locator('[data-ag-topic="휴일수당"]').click(); // 주제 끄기
 await win(page).locator('.ag-word').fill('정년');
 await win(page).locator('[data-ag-find-form] button[type=submit]').click();
 await expect(res.locator('[data-ag-none="oa"]')).toContainText('찾아봤지만 없음');
 await expect(res.locator('[data-ag-none="oa"]')).toContainText('찾아본 문서 2025 단체협약, 2022 단체협약');
 // 결과를 누르면 그 문서의 그 조항으로.
 await win(page).locator('.ag-word').fill('시행한다');
 await win(page).locator('[data-ag-find-form] button[type=submit]').click();
 await res.locator('[data-ag-hit="p4"] .ag-q').click();
 await expect(win(page).locator('[data-ag-piece] .ag-lhead b')).toHaveText('부칙 제1조(시행일)');
 expect(errors).toEqual([]);
});

test('합의서 모음: 올리기 — 맞는 교섭 건이 없으면 함께 만들고, 종류·유효기간을 적고, 조항을 나눠 보여 준다 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 await openLibrary(page);
 await win(page).locator('[data-ag-upload]').click();
 const sheet=win(page).locator('#agSheet');
 await expect(sheet).toBeVisible();
 await sheet.locator('[name=file]').setInputFiles({name:'다지부_2026_별도합의.hwp',mimeType:'application/x-hwp',buffer:Buffer.from('가짜 파일')});
 await sheet.locator('[name=org]').selectOption('oc');
 await sheet.locator('[name=kind]').selectOption('separate');
 await sheet.locator('[name=from]').fill('2026-07-01');
 await sheet.locator('[name=to]').fill('2026-01-01');
 await sheet.locator('[data-ag-sheet-save]').click();
 await expect(sheet.locator('[data-ag-sheet-msg]')).toHaveText('시작일이 끝보다 늦어요.');
 expect(db.posts).toHaveLength(0);
 await sheet.locator('[name=to]').fill('2027-06-30');
 await sheet.locator('[data-ag-sheet-save]').click();
 await expect(sheet).toBeHidden();
 // 교섭 건 한 줄(체결·별도 합의) → 파일 줄(합의서) → 종류·유효기간 → 조항 나누기.
 expect(db.posts.find(p=>p.table==='cases')).toMatchObject({workspace_id:'w',organization_id:'oc',year:2026,kind:'separate',title:'2026 별도 합의',status:'concluded',valid_from:'2026-07-01',valid_to:'2027-06-30'});
 expect(db.posts.find(p=>p.table==='files')).toMatchObject({case_id:'cn1',document_id:'dn1',file_kind:'agreement'});
 await expect.poll(()=>db.patches.find(p=>p.table==='files'&&p.doc_kind==='separate')).toMatchObject({doc_kind:'separate',valid_from:'2026-07-01',valid_to:'2027-06-30'});
 await expect.poll(()=>db.splits.length).toBeGreaterThan(0);
 expect(db.splits[0].action).toBe('agreement-split');
 const docPane=win(page).locator('[data-ag-doc]');
 await expect(docPane.locator('.ag-lhead b')).toHaveText('가상 다 지부 2026 별도 합의서');
 await expect(docPane.locator('[data-ag-piece-open]')).toHaveCount(2);
 await expect(docPane.locator('[data-ag-piece-open]').nth(1)).toContainText('정년');
 await tab(page,'gap').click();
 await win(page).locator('[data-ag-group="extra"]').click();
 expect(await cells(page,'oc')).toEqual(['가상 다 지부','','','','','2조']);
 expect(errors).toEqual([]);
});

test('합의서 모음: 다시 나누기가 파일을 못 읽으면 있던 조항이 그대로고, 다른 곳에서 고친 문서는 덮지 않는다 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 await openLibrary(page);
 await tab(page,'docs').click();
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 const docPane=win(page).locator('[data-ag-doc]'),pc=win(page).locator('[data-ag-piece]'),lines=docPane.locator('[data-ag-piece-open]');
 await expect(lines).toHaveCount(4);
 db.failSplit=true;
 await docPane.locator('[data-ag-resplit]').click();
 await expect(page.getByText('다시 나누지 못했어요.')).toBeVisible();
 await expect(lines).toHaveCount(4);
 await expect(docPane.locator('[data-ag-state]')).toHaveText('120자');
 // 다른 기기에서 같은 문서가 다시 나뉜 뒤(줄 id가 바뀜) 합치기: 저장하지 않고 새로 불러온다.
 await docPane.locator('[data-ag-piece-open="p3"]').click();
 await expect(pc.locator('.ag-lhead b')).toHaveText('제6조(휴일근로수당)');
 db.pieces=db.pieces.filter(p=>p.case_file_id!=='f25').concat([piece('n1','f25',1,{title:'목적',body:'다른 곳에서 나눈 글.'}),piece('n2','f25',2,{title:'휴가',body:'다른 곳에서 나눈 둘째 글.'})]);
 await pc.locator('[data-ag-merge]').click();
 await expect(page.getByText('다른 곳에서 수정한 조항이 있어 새로 불러왔어요.')).toBeVisible();
 await expect(lines).toHaveCount(2);
 expect(db.rpcs).toHaveLength(0);
 // 없어진 줄을 고치면 저장된 척하지 않고 되돌린다.
 await docPane.locator('[data-ag-piece-open="n2"]').click();
 db.pieces=db.pieces.filter(p=>p.id!=='n2');
 await pc.locator('[data-ag-tag]').selectOption('휴가');
 await expect(page.getByText('저장하지 못했어요.')).toBeVisible();
 await expect(pc.locator('[data-ag-untag]')).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('합의서 모음: 조항을 못 불러오면 빈 문서로 보이지 않고, 다시 누르면 다시 읽는다. 자료가 휴지통에 든 합의서는 없다 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 db.cases.find(c=>c.id==='c22').app_bargaining_case_files[0].app_documents=null;
 await openLibrary(page);
 await tab(page,'docs').click();
 await expect(win(page).locator('[data-ag-list] [data-ag-open]')).toHaveCount(2);
 db.failPieces=2; // 읽기 한 번 = 실패하면 여벌까지 두 번(요청 5426, runtime-client.js withSpare)
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 await expect(win(page).locator('[data-ag-doc] .ag-lines')).toHaveText('조항을 불러오지 못했어요.');
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 await expect(win(page).locator('[data-ag-doc] [data-ag-piece-open]')).toHaveCount(4);
 expect(errors).toEqual([]);
});

test('합의서 모음: 1,000줄을 넘어도 끝까지 읽는다(목록 숫자·조항·찾기·합치기) 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 // 앞 문서의 긴 조항 1,200줄 뒤에 다른 조직의 조항이 온다.
 db.pieces=Array.from({length:1200},(_,i)=>piece('b'+(i+1),'f25',i+1,{title:'가상 조항',body:'가상 조항 '+(i+1),topics:['임금']}));
 db.cases.push(caseOf('co','oc',2025,'collective',{valid_from:'2025-01-01',valid_to:'2027-12-31',app_bargaining_case_files:[fileOf('fo','다지부_2025_단체협약.hwp')]}));
 db.pieces.push(piece('last','fo',1,{title:'임금',body:'다 지부의 임금 조항.',topics:['임금']}));
 await openLibrary(page);
 expect((await cells(page,'oa'))[4]).toBe('1200조');
 expect((await cells(page,'oc'))[4]).toBe('1조');
 await tab(page,'find').click();
 await win(page).locator('[data-ag-topic="임금"]').click();
 await expect(win(page).locator('[data-ag-hit="last"]')).toHaveCount(1);
 await expect(win(page).locator('[data-ag-none="oc"]')).toHaveCount(0);
 await tab(page,'docs').click();
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 await expect(win(page).locator('[data-ag-doc] [data-ag-piece-open]')).toHaveCount(1200);
 await win(page).locator('[data-ag-piece-open="b2"]').click();
 await win(page).locator('[data-ag-merge]').click();
 await expect.poll(()=>db.rpcs.length).toBe(1);
 expect(db.rpcs[0].p_pieces).toHaveLength(1199);
 expect(db.rpcs[0].p_pieces.at(-1).body).toBe('가상 조항 1200');
 await expect(win(page).locator('[data-ag-doc] [data-ag-piece-open]')).toHaveCount(1199);
 expect(errors).toEqual([]);
});

test('합의서 모음: 폰의 뒤로가기는 한 겹씩(조항 → 문서 → 목록 → 창 닫기) 412px',async({page})=>{
 const {errors}=await fixture(page,{width:412});
 await openLibrary(page);
 await tab(page,'docs').click();
 await win(page).locator('[data-ag-list] [data-ag-open="f25"]').click();
 await win(page).locator('[data-ag-piece-open="p3"]').click();
 const docPane=win(page).locator('[data-ag-doc]'),pc=win(page).locator('[data-ag-piece]');
 await expect(pc).toBeVisible();
 await page.goBack();
 await expect(pc).toBeHidden();await expect(docPane).toBeVisible();
 await page.goBack();
 await expect(docPane).toBeHidden();await expect(win(page).locator('[data-ag-list]')).toBeVisible();
 await page.goBack();
 await expect(win(page)).toBeHidden();
 await expect(page.locator('#soOrganizationList [data-so-org="oa"]')).toBeVisible();
 expect(errors).toEqual([]);
});

test('합의서 모음: 업로드가 끝에서 실패해 다시 눌러도 교섭 건·파일이 두 번 생기지 않는다 1280px',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 await openLibrary(page);
 await win(page).locator('[data-ag-upload]').click();
 const sheet=win(page).locator('#agSheet');
 await sheet.locator('[name=file]').setInputFiles({name:'다지부_2026_별도합의.hwp',mimeType:'application/x-hwp',buffer:Buffer.from('가짜 파일')});
 await sheet.locator('[name=org]').selectOption('oc');
 await sheet.locator('[name=kind]').selectOption('separate');
 db.failFilePatch=1;
 await sheet.locator('[data-ag-sheet-save]').click();
 await expect(sheet.locator('[data-ag-sheet-msg]')).toHaveClass(/ag-warn/);
 await sheet.locator('[data-ag-sheet-save]').click();
 await expect(sheet).toBeHidden();
 expect(db.posts.filter(p=>p.table==='cases')).toHaveLength(1);
 expect(db.posts.filter(p=>p.table==='files')).toHaveLength(1);
 expect(db.uploads).toHaveLength(1);
 await expect(win(page).locator('[data-ag-doc] [data-ag-piece-open]')).toHaveCount(2);
 expect(errors).toEqual([]);
});
