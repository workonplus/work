import { test, expect } from '@playwright/test';
import { openWeeklyTab, openDayHome, expectWeeklyTab } from './helpers/weekly-tab.mjs';
import { openHome, defaultStageRows } from './helpers/home-entry.mjs';
import { servePagesCors } from './helpers/hwp-editor.mjs';
import { readFileSync } from 'node:fs';
import { zlib, SAMPLE } from '../../scripts/weekly-hwpx/cli.mjs';
import { makeFakeReport } from '../../scripts/weekly-hwpx/fixture.mjs';
import { openHwpx, packHwpx, validateHwpx, readXml } from '../../app/weekly-hwpx/hwpx.mjs';
import { extractBlankTemplate } from '../fixtures/weekly-engine-core.mjs';
import { discussDocBytes, DOC as DISCUSS_DOC } from '../fixtures/discuss-doc.mjs';
import { buildReport, readReport, CHANGED_COLOR } from '../fixtures/weekly-engine-core.mjs';
import {expectJournalDay} from './helpers/screen-title.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import {laidOutBox,pseudoContent} from './helpers/laid-out.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {installBusinessNowServer} from './helpers/business-now-server.mjs';
import {editCell,cellMenu,holdCell,cellAct} from './helpers/cell-menu.mjs';
// WEEKLY-머리한줄(2026-11-29 사용자 결정 A안): 폰·폴드(앱 폭 884px까지)의 주간 보고 머리는 짧은 날짜 '10.5–11'(달이 바뀌면 '9.28–10.4'), PC는 긴 날짜 그대로.
const weekTitle=(page,long)=>{
 if((page.viewportSize()?.width??0)>884)return long;
 const m=long.match(/^(\d+)월 (\d+)일 ~ (?:(\d+)월 )?(\d+)일$/);
 return `${m[1]}.${m[2]}–${m[3]?`${m[3]}.`:''}${m[4]}`;
};
import {dueBox,pickDueDate} from './helpers/task-due-pick.mjs';
import {docInput,expectDocOpen,expectDocValue,setDocValue,saveDoc} from './helpers/cell-doc.mjs';
import { openSheetRow, sheetRow } from './helpers/today-sheet.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// JOURNAL-일지 2단계: [일정] [달력|할 일|일지|일기] → [일지]. The clock is 2026-10-06 10:00 KST (Tuesday); the week is
// 10/5(월)~10/11(일). The mock keeps one app_notes store, honours PostgREST filters and the database's work-line rules
// (JOURNAL-오늘한줄목록, 20261020051027: one row a day — 409; raw_text = 1~50 lines joined by "\n", each 1~300 characters,
// no empty line, no attachments; oneLine:true is the rule before that change), and lets each material source fail on its own.
// JOURNAL-일지카드정리: an update is saved in one of three places (basket row, organization record, project record); the mock
// keeps all three plus the meetings, honouring the same filters, so 조직 소식 and 회의·행사 결과 read what the screen asks for.
// JOURNAL-주간보고허브 1단계: project records are 프로젝트 소식 (by project name), and the mock also keeps documents
// (자료실 새 자료, by created_at), share pages (공유 페이지, by updated_at) and pending Google tasks (할 일 예정, by due).
const at='2026-10-06T00:30:00Z';
const GREETING='안녕하세요 위원장님\n다음 주 일정 공유드립니다\n출처: 가상 소식지';
function store(){
 return [
  {id:'b1',workspace_id:'w',kind:'basket',title:null,journal_day:null,raw_text:'현장 간담회 메모\n둘째 줄',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'b2',workspace_id:'w',kind:'basket',title:null,journal_day:null,raw_text:GREETING,occurred_at:'2026-10-06T00:20:00Z',created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'b0',workspace_id:'w',kind:'basket',title:null,journal_day:null,raw_text:'지난주 메모',occurred_at:'2026-09-29T01:00:00Z',created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'n1',workspace_id:'w',kind:'note',title:'교섭 정리 노트',journal_day:null,raw_text:'본문',occurred_at:at,created_at:at,updated_at:'2026-10-06T00:40:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'k5',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-05',raw_text:'월요일 한 줄',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'k0',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-09-30',raw_text:'지난주 수요일',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
  {id:'d1',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-09-21',raw_text:'일기 JOURNAL_SECRET',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}},
 ];
}
// DAY-합치기(요청 #4273): '오늘 한 일'은 그날 일기(kind=diary) 글의 줄이다. DB 규칙: 글 20,000자, 글 또는 사진이 있어야 함.
function validDay(row){
 if(typeof row.raw_text!=='string'||!row.journal_day)return false;
 return [...row.raw_text].length<=20000&&(row.raw_text.length>=1||(row.attachments||[]).length>=1);
}
const others=()=>({
 orgs:[{id:'o1',workspace_id:'w',name:'가상 노동조합'},{id:'o2',workspace_id:'w',name:'나 지역 모임'}],
 links:[{id:'l1',workspace_id:'w',note_id:'b2',status:'confirmed',organization_id:'o1',project_id:null,meeting_id:null,document_id:null,summary:null,organization:{name:'가상 노동조합'}}],
 orgUpdates:[
  {id:'u1',organization_id:'o2',occurred_at:'2026-10-06T02:00:00Z',raw_text:'조직 화면에서 쓴 업데이트\n둘째 줄',detail_text:null},
  {id:'u0',organization_id:'o2',occurred_at:'2026-10-06T15:00:00Z',raw_text:'수요일 0시 기록',detail_text:null},
 ],
 progress:[{id:'p1',project_id:'p',summary:'진행상황 업데이트',effective_on:'2026-10-06',created_at:'2026-10-06T03:00:00Z'}],
 spaces:[{id:'p',workspace_id:'w',name:'가상 사업'}],
 meetings:[
  {id:'m1',workspace_id:'w',title:'가상 기자회견',series_name:'가상 기자회견',round_no:null,meeting_at:'2026-10-06T05:00:00Z'},
  {id:'m2',workspace_id:'w',title:'운영위원회',series_name:'운영위원회',round_no:3,meeting_at:'2026-10-08T01:00:00Z'},
 ],
 docs:[
  {id:'doc1',workspace_id:'w',title:'가상 교섭 요구안',file_name:'a.pdf',category:'교섭자료',meeting_id:null,created_at:'2026-10-06T01:00:00Z'},
  {id:'doc2',workspace_id:'w',title:'운영위 3차 자료',file_name:'b.hwp',category:'회의',meeting_id:'m2',created_at:'2026-10-08T02:00:00Z'},
  {id:'doc9',workspace_id:'w',title:'다음 주 자료',file_name:'c.pdf',category:'교육',meeting_id:null,created_at:'2026-10-11T15:00:00Z'},
 ],
 shares:[
  {id:'sp1',workspace_id:'w',title:'가상 안내 페이지',status:'published',updated_at:'2026-10-06T04:00:00Z'},
  {id:'sp0',workspace_id:'w',title:'지난주 페이지',status:'draft',updated_at:'2026-09-30T04:00:00Z'},
 ],
});
// ORG-담당13기준: the organization read also asks for my assignment rows; o1·o2 are mine. outside:true adds two organizations
// that are not mine (one active and unassigned, one assigned but inactive), each with a Tuesday record (fake names only).
async function fixture(page,{width=390,height=900,fail={},oneLine=false,doneServer='old',outside=false,extraEvents=[],beforeLoad=null,unlinked={}}={}){
 const rows=store(),writes=[],reads=[],errors=[],taskCalls=[],calendarReads=[],more=others();
 more.assignees=['o1','o2'].map(organization_id=>({organization_id,user_id:'home-test'}));
 if(outside){
  more.orgs.push({id:'o3',workspace_id:'w',name:'다 바깥 모임',active:true},{id:'o4',workspace_id:'w',name:'라 쉬는 모임',active:false});
  more.assignees.push({organization_id:'o4',user_id:'home-test'});
  more.orgUpdates.push({id:'u3',organization_id:'o3',occurred_at:'2026-10-06T03:00:00Z',raw_text:'바깥 모임 기록\n둘째 줄',detail_text:null},
   {id:'u4',organization_id:'o4',occurred_at:'2026-10-06T04:00:00Z',raw_text:'쉬는 모임 기록',detail_text:null});
 }
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource/.test(m.text()))errors.push(m.text());});
 await page.setViewportSize({width,height});
 await openHome(page,{beforeLoad});
 // WEEKLY-메뉴짝짓기 P6: 주별 조직보고 표는 기본으로 '아직 없음'(404) — 4. 1) 칸은 예전 칸 줄 그대로. 표가 있는 경우는 weekLinesFixture가 다시 가로챈다.
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_org_lines',r=>r.fulfill({status:404,json:{code:'PGRST205',message:'Could not find the table'}}));
 // PostgREST or=(and(col.op.val,…),…) — only the shape the journal sends (WEEKLY-자료날짜: put in the library in the week, or dated in the week).
 const orSplit=v=>{const out=[];let depth=0,cur='';for(const ch of v){if(ch==='(')depth++;if(ch===')')depth--;if(ch===','&&depth===0){out.push(cur);cur='';continue}cur+=ch}if(cur)out.push(cur);return out};
 const orCond=(row,c)=>{const [col,...rest]=c.split('.');if(row[col]==null)return false;const one=new URLSearchParams([[col,rest.join('.')]]);return match(instants(row,one),one)};
 const match=(row,q)=>{
  for(const [k,v] of q.entries()){
   if(['select','order','limit','offset'].includes(k))continue;
   if(k==='or'){if(!orSplit(v.slice(1,-1)).some(g=>g.startsWith('and(')?orSplit(g.slice(4,-1)).every(c=>orCond(row,c)):orCond(row,g)))return false;continue}
   const [op,...rest]=v.split('.'),val=rest.join('.'),cell=String(row[k]);
   if(op==='eq'&&cell!==val)return false;
   if(op==='gte'&&!(cell>=val))return false;
   if(op==='lte'&&!(cell<=val))return false;
   if(op==='lt'&&!(cell<val))return false;
   if(op==='in'&&!val.slice(1,-1).split(',').map(decodeURIComponent).includes(cell))return false;
  }
  return true;
 };
 const instants=(row,q)=>{const copy={...row};for(const k of ['occurred_at','meeting_at','created_at','updated_at'])if(q.has(k)&&row[k])copy[k]=new Date(row[k]).toISOString();return copy;};
 // Only the journal's reads (when) are answered here; other screens' reads of the same table fall back to the home mock.
 const table=(name,list,key,when)=>page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/'+name,async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()!=='GET'||!when(q))return r.fallback();
  reads.push({table:name,...Object.fromEntries([...q.entries()].map(([k])=>[k,q.getAll(k).join('&')]))});
  if(key&&fail[key])return r.fulfill({status:500,json:{message:'QA failure'}});
  // Every filter must hold for every value given (gte & lt on one column).
  const hit=list.filter(row=>[...q.keys()].every(k=>['select','order','limit','offset'].includes(k)||q.getAll(k).every(v=>match(instants(row,q),new URLSearchParams([[k,v]])))));
  const offset=Number(q.get('offset')||0),limit=Number(q.get('limit')||1000);
  return r.fulfill({json:hit.slice(offset,offset+limit)});
 });
 await table('app_suborganizations',more.orgs,null,q=>q.get('select')==='id,name,active');
 await table('app_suborganization_assignees',more.assignees,null,q=>q.get('select')==='organization_id'&&q.has('user_id'));
 await table('app_record_links',more.links,'memos',q=>q.has('note_id'));
 await table('app_suborganization_updates',more.orgUpdates,'orgUpdates',q=>q.has('occurred_at'));
 await table('app_project_progress_updates',more.progress,'progress',q=>q.has('effective_on'));
 await table('app_spaces',more.spaces,null,q=>q.get('select')==='id,name'&&q.has('id'));
 await table('app_meetings',more.meetings,'meetings',q=>q.has('meeting_at'));
 await table('app_documents',more.docs,'documents',q=>q.has('created_at')||q.has('or'));
 await table('app_share_pages',more.shares,'sharePages',q=>q.has('updated_at'));
 // updated_at filters come as ISO instants; compare them as instants.
 const norm=(row,q)=>{const copy={...row};if(q.has('updated_at'))copy.updated_at=new Date(row.updated_at).toISOString();return copy;};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method();
  if(method==='GET'){
   reads.push(Object.fromEntries([...q.entries()].map(([k])=>[k,q.getAll(k).join('&')])));
   if(fail.notes&&q.get('kind')==='eq.note')return r.fulfill({status:500,json:{message:'QA failure'}});
   if(fail.memos&&q.get('kind')==='eq.basket')return r.fulfill({status:500,json:{message:'QA failure'}});
   return r.fulfill({json:rows.filter(row=>match(norm(row,q),q)).slice(Number(q.get('offset')||0))});
  }
  if(method==='POST'){
   const body=req.postDataJSON();writes.push({method,body});
   const row={id:'k-new-'+writes.length,title:null,occurred_at:at,created_at:at,updated_at:'2026-10-06T01:00:0'+writes.length+'Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},...body};
   if(rows.some(x=>x.kind===row.kind&&x.journal_day===row.journal_day))return r.fulfill({status:409,json:{code:'23505',message:'duplicate key'}});
   if(row.kind==='diary'&&!validDay(row))return r.fulfill({status:400,json:{code:'23514'}});
   rows.push(row);return r.fulfill({status:201,json:[row]});
  }
  if(method==='PATCH'){
   const body=req.postDataJSON();writes.push({method,query:Object.fromEntries(q),body});
   const hit=rows.filter(row=>match(row,q));
   for(const row of hit){const next={...row,...body};if(next.kind==='diary'&&!validDay(next))return r.fulfill({status:400,json:{code:'23514'}});Object.assign(row,next);}
   return r.fulfill({json:hit});
  }
  if(method==='DELETE'){
   writes.push({method,query:Object.fromEntries(q)});
   const hit=rows.filter(row=>match(row,q));
   for(const row of hit)rows.splice(rows.indexOf(row),1);
   return r.fulfill({json:hit});
  }
  return r.fulfill({status:500,json:{}});
 });
 // WEEKLY-임원요청정리: the week's request rows (app_weekly_exec_requests, one row a week; no DELETE grant). PATCH honours the
 // updated_at condition like PostgREST; exec.missing answers 404 (the table before the migration).
 const exec={rows:[],calls:[],missing:!!fail.execMissing,draftMissing:!!fail.draftMissing,clock:0};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method(),body=method==='GET'?null:req.postDataJSON();
  exec.calls.push({method,query:Object.fromEntries(q),body});
  if(exec.missing)return r.fulfill({status:404,json:{message:'relation does not exist'}});
  if(fail.execRequests&&method==='GET')return r.fulfill({status:500,json:{message:'QA failure'}});
  // WEEKLY-임시저장: draft_saved_at=eq.<값>/is.null 조건도 PostgREST처럼. 임시저장 쓰기는 updated_at을 보내지 않으므로 바꾸지 않는다(트리거 없음).
  // WEEKLY-환류학습: week_start=lt./lte. (학습 재료·규칙 읽기)와 select 안 'alias:draft->칸'도 PostgREST처럼.
  const weekOk=row=>q.getAll('week_start').every(v=>v.startsWith('lte.')?row.week_start<=v.slice(4):v.startsWith('lt.')?row.week_start<v.slice(3):v===`eq.${row.week_start}`);
  const shape=row=>{const sel=q.get('select')||'';if(!sel.includes('->'))return row;const out={};for(const part of sel.split(',')){const m=/^(\w+):(\w+)->(\w+)$/.exec(part);if(m)out[m[1]]=row[m[2]]?.[m[3]]??null;else out[part]=row[part];}return out;};
  const hit=()=>exec.rows.filter(row=>['workspace_id','updated_at'].every(k=>!q.has(k)||q.get(k)===`eq.${row[k]}`)&&weekOk(row)&&(!q.has('draft_saved_at')||(q.get('draft_saved_at')==='is.null'?row.draft_saved_at==null:q.get('draft_saved_at')===`eq.${row.draft_saved_at}`)));
  if(exec.draftMissing&&body&&'draft' in body)return r.fulfill({status:400,json:{code:'PGRST204',message:"Could not find the 'draft' column of 'app_weekly_exec_requests' in the schema cache"}});
  if(exec.draftMissing&&method==='GET'&&/draft/.test(q.get('select')||''))return r.fulfill({status:400,json:{code:'42703',message:'column app_weekly_exec_requests.draft does not exist'}});
  if(method==='GET'){let list=hit();if(q.get('order')==='week_start.desc')list=[...list].sort((a,b)=>a.week_start<b.week_start?1:-1);return r.fulfill({json:list.map(shape)});}
  if(method==='POST'){if(exec.rows.some(x=>x.week_start===body.week_start))return r.fulfill({status:409,json:{code:'23505'}});const row={id:'x'+exec.rows.length,carried_at:null,draft:null,draft_saved_at:null,...body,updated_at:`2026-10-06T02:00:0${++exec.clock}Z`};exec.rows.push(row);return r.fulfill({status:201,json:[row]});}
  if(method==='PATCH'){const rows=hit();for(const row of rows)Object.assign(row,body,'updated_at' in body?{updated_at:`2026-10-06T02:00:0${++exec.clock}Z`}:{});return r.fulfill({json:rows});}
  return r.fulfill({status:405,json:{}});
 });
 const sources={events:!fail.events,tasks:!fail.tasks},links=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',async r=>{
  const a=new URL(r.request().url()).searchParams.get('action');
  // MULTI-처음쓰는사람 ①: 구글 캘린더를 연결한 적 없는 계정 — 일정 읽기는 실패, status는 connected:false, start는 연결 주소.
  if(unlinked.events&&a==='status')return r.fulfill({json:{connected:false}});
  if(unlinked.events&&a==='start'){links.push('events');return r.fulfill({json:{url:'about:blank#calendar-consent'}});}
  if(unlinked.events&&a==='events')return r.fulfill({status:400,json:{error:'Google 캘린더가 연결되지 않았습니다.'}});
  if(a==='status')return fail.calendarNames?r.fulfill({status:500,json:{error:'QA failure'}}):r.fulfill({json:{connected:true,enabled:true,selected:['c','p1','p2','p3'],calendars:[{id:'c',summary:'공공운수노조'},{id:'p1',summary:'가족달력'},{id:'p2',summary:'Arsenal  경기'},{id:'p3',summary:'가상 생일 달력'}]}});
  if(a!=='events')return r.fallback();
  const q=new URL(r.request().url()).searchParams;calendarReads.push([q.get('timeMin'),q.get('timeMax')]);
  if(!sources.events||(fail.upcoming&&q.get('timeMin')!==new Date('2026-10-05T00:00:00+09:00').toISOString()))return r.fulfill({status:500,json:{error:'QA failure'}});
  // WEEKLY-주요일정: the two weeks after the shown week (10/12~10/25) hold a meeting, a several-day event, a vacation and one
  // marked 일기 (left out); 10/27 is in the two weeks after 10/12's week only. The answer honours timeMin/timeMax like Google.
  const instant=v=>Date.parse(/T/.test(v)?v:v+'T00:00:00+09:00'),min=Date.parse(q.get('timeMin')),max=Date.parse(q.get('timeMax'));
  return r.fulfill({json:{events:[
   {id:'all',title:'여러 날 일정',allDay:true,start:'2026-10-05',end:'2026-10-08',calendarId:'c'},
   {id:'am',title:'오전 일정',start:'2026-10-06T10:00:00+09:00',end:'2026-10-06T11:00:00+09:00',calendarId:'c'},
   {id:'fri',title:'금요일 일정',start:'2026-10-09T15:00:00+09:00',end:'2026-10-09T16:00:00+09:00',calendarId:'c'},
   {id:'next',title:'가상 다음 주 회의',location:'가상 회의실',start:'2026-10-13T10:30:00+09:00',end:'2026-10-13T11:30:00+09:00',calendarId:'c'},
   {id:'camp',title:'가상 수련회',allDay:true,start:'2026-10-14',end:'2026-10-16',calendarId:'c'},
   {id:'leave',title:'연차',allDay:true,start:'2026-10-23',end:'2026-10-24',calendarId:'c'},
   {id:'diary',title:'일기 쓰는 날',start:'2026-10-20T20:00:00+09:00',end:'2026-10-20T21:00:00+09:00',calendarId:'c'},
   {id:'mine',title:'가상 개인 약속',start:'2026-10-14T19:00:00+09:00',end:'2026-10-14T20:00:00+09:00',calendarId:'p1'},
   {id:'match',title:'가상 아스날 경기',start:'2026-10-17T21:00:00+09:00',end:'2026-10-17T23:00:00+09:00',calendarId:'p2'},
   {id:'third',title:'가상 셋째 주 집회',start:'2026-10-27T14:00:00+09:00',end:'2026-10-27T15:00:00+09:00',calendarId:'c'},
   // WEEKLY-출력정리 ③: another calendar ('가상 생일 달력') — before, only the two named personal calendars were left out, so this came in.
   {id:'bday',title:'가상 생일 모임',start:'2026-10-20T19:00:00+09:00',end:'2026-10-20T20:00:00+09:00',calendarId:'p3'},
   ...extraEvents, // 시험마다 더하는 일정(S48-3: 2) 주요 일정 기준 제안)
  ].filter(e=>!q.has('timeMin')||(instant(e.start)<max&&instant(e.end)>min))}});
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',async r=>{
  const a=new URL(r.request().url()).searchParams.get('action');
  if(a==='status')return r.fulfill({json:unlinked.tasks==='none'?{connected:false,authorized:false}:unlinked.tasks==='reconnect'?{connected:true,authorized:false,needs_reconnect:true}:{connected:true,authorized:true}});
  if(a==='start'){links.push('tasks:'+new URL(r.request().url()).searchParams.get('platform'));return r.fulfill({json:{url:'about:blank#tasks-consent'}});}
  if(a!=='tasks')return r.fallback();
  if(unlinked.tasks==='none')return r.fulfill({status:400,json:{error:'Google 계정이 연결되지 않았습니다.'}});
  if(unlinked.tasks==='reconnect')return r.fulfill({json:{tasks:[],needs_reconnect:true,warning:'다시 연결해 주세요.'}});
  if(!sources.tasks)return r.fulfill({status:500,json:{error:'QA failure'}});
  // STAB115b: taskCalls는 업무일지의 끝낸 할 일 읽기만 센다. 홈 숫자(home-summary.js → forget-upcoming.js)의 '다가오는 것' 할 일 읽기
  // (pending_scope=all)는 앱 시작 때 따로 한 번 나가는데 openHome이 그 끝을 기다리지 않아, 이 가로채기가 붙은 뒤에 도착하면 null로 섞였다
  // (main에서도 바쁠 때 재현). 업무일지 읽기에는 pending_scope가 없으므로, 업무일지가 기간 없이 읽거나 두 번 읽으면 여전히 잡힌다.
  const sp=new URL(r.request().url()).searchParams,asked=sp.get('completed_days');if(!sp.has('pending_scope'))taskCalls.push(asked);
  const base=[
   {id:'t-done',title:'보도자료 배포',status:'completed',completed:'2026-10-06T00:10:00Z',taskListId:'@default'},
   {id:'t-open',title:'남은 할 일',status:'needsAction',due:'2026-10-07',taskListId:'@default'},
   {id:'t-today',title:'오늘 마감 할 일',status:'needsAction',due:'2026-10-06T00:00:00.000Z',taskListId:'@default'},
  ];
  // doneServer 'old' = the Edge before JOURNAL-끝낸할일범위: ignores completed_days, answers the last 3 days, no echo.
  if(doneServer!=='new')return r.fulfill({json:{tasks:base,needs_reconnect:false}});
  // 'new' = the widened Edge: the last completed_days days from 2026-10-06 10:00 KST (01:00Z), capped at 8, echoed back.
  const days=Math.min(Number(asked)||3,8),since=Date.parse('2026-10-06T01:00:00Z')-days*86400000;
  const more=[
   {id:'t-prev',title:'지난주 수요일에 끝냄',status:'completed',completed:'2026-09-30T05:00:00Z',taskListId:'@default'},
   {id:'t-sunday',title:'지난 일요일에 끝냄',status:'completed',completed:'2026-10-04T05:00:00Z',taskListId:'@default'},
   {id:'t-too-old',title:'너무 오래전',status:'completed',completed:'2026-09-26T05:00:00Z',taskListId:'@default'},
  ];
  return r.fulfill({json:{tasks:[...base,...more].filter(t=>t.status!=='completed'||Date.parse(t.completed)>=since),needs_reconnect:false,completed_days:days}});
 });
 return {rows,writes,reads,errors,taskCalls,calendarReads,more,exec,links,heal:key=>{sources[key]=true;delete fail[key];}};
}
// HOME-업무일지홈: 업무일지는 홈이다 — 폰은 하단 탭 [홈], PC는 사이드바 맨 위 [홈]. 들어오면 오늘(10월 6일 화요일, [하루]).
async function openJournal(page,width){
 if(width<=760)await page.locator('.mobile-tabs [data-view="home"]').click();
 else await page.locator('#appView>.app-nav .sidebar-brand').click();
 await expect(page.locator('#homeView')).toBeVisible();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 6일 화요일');
}
const date=(page,day)=>page.locator(`#journalRoot [data-journal-date="${day}"]`);
// HOMEFOLD2(사용자 "홈화면에서 보여주지 말고 그냥 오늘 일기로 가는 링크만"): 홈에는 줄 목록이 없다 — 그날 줄 수는 [일기 ›] 링크 글자로만 본다.
const diaryLink=page=>page.locator('#journalRoot [data-journal-diary-open]');
const dayLink=(page,n,today=true)=>expect(diaryLink(page)).toHaveText(`${today?'오늘':'그날'} 일기${n?` ${n}줄`:''} ›`);
const noList=page=>expect(page.locator('#journalRoot [data-journal-lines]')).toHaveCount(0);
const work=(f,day)=>f.rows.find(r=>r.kind==='diary'&&r.journal_day===day);
const group=(page,key)=>page.locator(`#journalRoot [data-journal-group="${key}"]`);
// JOURNAL-그밖의기록삭제: 하루 카드에 그 밖의 기록(자료실 새 자료·공유 페이지·기타 메모·참고·어디에도 안 보낸 업데이트)은 없다.
async function expectNoOthers(page){await expect(page.locator('#journalRoot [data-journal-report]')).toBeVisible();await expect(page.locator('#journalRoot [data-journal-others]')).toHaveCount(0);for(const key of ['docs','shares','memos','refs','unsent'])await expect(group(page,key)).toHaveCount(0);}
// JOURNAL-하루일정다시: 그날 일정 칸(오늘 한 줄 위)과 그 줄들.
const schedule=page=>page.locator('#journalRoot [data-journal-schedule]');
const eventTexts=page=>schedule(page).locator('.journal-event-open');
const itemTexts=(page,key)=>group(page,key).locator('.journal-item-open:not([data-journal-overdue] .journal-item-open)');
// HOME-업무일지홈 B·C: 할 일 줄 끝에는 기한(.task-due-text)·연결된 사업 보고 이름(.task-meeting-text)이 붙는다. 제목만 비교할 때는 그 둘을 뺀다.
const todoTitles=page=>page.evaluate(()=>[...document.querySelectorAll('#journalRoot [data-journal-group="todo"] .journal-item-open')].filter(e=>!e.closest('[data-journal-overdue]')).map(e=>{const c=e.cloneNode(true);c.querySelectorAll('[data-journal-task-due],[data-journal-task-meeting]').forEach(x=>x.remove());return c.textContent.replace(/\s+/g,' ').trim();}));
const expectTodo=(page,list)=>expect.poll(()=>todoTitles(page)).toEqual(list);

for(const width of [390,1280]){
 test(`[업무일지] 이번 주 날짜 줄·한 줄 쓴 날 초록 점·오늘 선택됨, 그날 재료(일정·끝낸 할 일·조직 소식·회의·행사 결과) ${width}`,async({page})=>{
  const f=await fixture(page,{width});await openJournal(page,width);
  const row=page.locator('#journalRoot [data-journal-date]');
  await expect(row).toHaveCount(7);
  // HOME-업무일지홈 → FOLD-넓은화면 ④(S57-16): 머리줄 ‹ › 사이 날짜 칸은 요일·날짜 한 줄('수 11'). 400px 미만 접은 폰만 자리가 모자라 요일 글자를 숨긴다(읽기 이름에는 있음).
  await expect(row.locator('.journal-weekday')).toHaveText(['일','월','화','수','목','금','토']);
  // HOME-날짜줄고른날(S60-2): 요일은 날짜 위 두 줄이라 접은 폰(<400)에서도 숨기지 않는다.
  for(const w of await row.locator('.journal-weekday').all())await expect(w).toBeVisible();
  expect(await page.evaluate(()=>{const d=document.querySelector('#journalRoot [data-journal-days]');return d.previousElementSibling?.matches('[data-journal-prev]')&&d.nextElementSibling?.matches('[data-journal-next]');})).toBe(true);
  await expect(row.locator('.journal-num')).toHaveText(['4','5','6','7','8','9','10']); // WEEK-일요일시작: 일~토
  // 7칸이 한 줄(폰에서도).
  const ys=await row.evaluateAll(els=>els.map(e=>Math.round(e.getBoundingClientRect().y)));expect(new Set(ys).size).toBe(1);
  await expect(date(page,'2026-10-06')).toHaveAttribute('aria-current','date');
  await expect(date(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');
  // 점 없음(요청 #4710): 한 줄을 쓴 날도 날짜 칸에 점을 그리지 않는다(읽기 이름의 '한 줄 있음'만 남는다).
  await expect(page.locator('#journalRoot [data-journal-dot]')).toHaveCount(0);
  await expect(page.locator('#journalRoot .journal-dot')).toHaveCount(0);
  await expect(date(page,'2026-10-05')).toHaveAttribute('aria-label','10월 5일 월요일, 한 줄 있음');
  // 고른 날: 머리줄 제목이 그 날, 그 아래 요약·입력줄·[그날 일정 | 할 일]·오늘 한 일·재료.
  await expectJournalDay(page,'10월 6일 화요일');
  const input=page.locator('#journalRoot [data-journal-input]');
  await expect(input).toHaveValue('');await expect(input).toBeEnabled();
  expect(await page.evaluate(()=>{const l=document.querySelector('[data-journal-line]').getBoundingClientRect(),m=document.querySelector('[data-journal-materials]').getBoundingClientRect();return l.bottom<=m.top;})).toBe(true);
  // HOME-업무일지홈: 하루 카드 순서 — [그날 일정 | 할 일](PC 좌우·폰 위아래) → 오늘 한 일(오늘 한 줄 + 끝낸 할 일) → 주간보고 재료(맨 아래).
  // 챙길 것 상자는 없다(요약 줄 '챙길 것 n'이 정리함으로 간다).
  const tops=await page.evaluate(()=>['[data-journal-tasks]','[data-journal-done-day]','[data-journal-line]','[data-journal-done-tasks]','[data-journal-report]'].map(s=>document.querySelector('#journalRoot '+s).getBoundingClientRect().top));
  for(let i=1;i<tops.length;i++)expect(tops[i]).toBeGreaterThanOrEqual(tops[i-1]);
  await expect(page.locator('#journalRoot [data-journal-radar]')).toHaveCount(0);
  await expect(page.locator('#journalRoot [data-journal-done-title]')).toHaveText('오늘 한 일');
  // 할 일 줄 끝 기한: 오늘 마감은 '오늘'(작은 진회색 .task-due-text).
  await expect(group(page,'todo').locator('[data-journal-task-due]')).toHaveText(['오늘']);
  await expect(group(page,'todo').locator('[data-journal-task-due]')).toHaveClass(/task-due-text/);
  // 할 일 = 오늘 기한인데 못 끝낸 것, 한 일 = 오늘 끝낸 것. '할 일 예정' 칸은 없다.
  await expectTodo(page,['오늘 마감 할 일']);
  await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
  await expect(page.locator('#journalRoot')).not.toContainText('할 일 예정');
  await expect(group(page,'due')).toHaveCount(0);
  // 주간보고 재료: 보고서 순서.
  await expect(page.locator('#journalRoot [data-journal-report] [data-journal-group] > h5')).toHaveText(['회의·활동 결과','사업 소식','조직 소식']);
  await expect(page.locator('#journalRoot')).not.toContainText('프로젝트 소식');await expect(page.locator('#journalRoot')).not.toContainText('회의·행사 결과');
  // 회의·활동 결과: 제목 아래 결과 요약 한 줄, 없으면 옅게 '결과 아직 없음'.
  await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
  await expect(group(page,'activities').locator('[data-journal-no-result]')).toHaveText('결과 아직 없음');
  await expect(page.locator('#journalRoot')).not.toContainText('수정한 노트');await expect(page.locator('#journalRoot')).not.toContainText('교섭 정리 노트');
  // 조직 소식: 조직별, 업데이트와 담당조직 기록을 출처 표시 없이 시간순. '미분류' 묶음은 없다.
  await expect(group(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','나 지역 모임']);
  await expect(group(page,'orgs').locator('[data-journal-org="가상 노동조합"] .journal-item-open')).toHaveText(['안녕하세요 위원장님']);
  await expect(group(page,'orgs').locator('[data-journal-org="나 지역 모임"] .journal-item-open')).toHaveText(['조직 화면에서 쓴 업데이트']);
  await expect(group(page,'orgs').locator('li')).toHaveCount(2);
  await expect(page.locator('#journalRoot [data-journal-org="미분류"]')).toHaveCount(0);
  // 사업 소식(옛 프로젝트 소식): 프로젝트 이름 아래.
  await expect(group(page,'business').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 사업']);
  await expect(group(page,'business').locator('[data-journal-org="가상 사업"] .journal-item-open')).toHaveText(['진행상황 업데이트']);
  await expect(group(page,'orgs')).not.toContainText('진행상황 업데이트');
  await expect(group(page,'orgs')).not.toContainText('출처: 가상 소식지');await expect(group(page,'orgs')).not.toContainText('둘째 줄');
  // JOURNAL-그밖의기록삭제: 그 밖의 기록은 없다(자료·공유 페이지·안 보낸 업데이트는 원래 자리에).
  await expectNoOthers(page);
  await expect(page.locator('#journalRoot')).not.toContainText('그 밖의 기록');
  // 그날 일정은 오늘 한 줄 위 칸에 있고, 줄마다 시각 + 제목.
  await expect(schedule(page).locator('h4')).toHaveText('오늘 일정');
  await expect(eventTexts(page)).toHaveText(['종일 여러 날 일정','10:00 오전 일정']);
  await expect(group(page,'events')).toHaveCount(0);
  await expect(page.locator('#journalRoot')).not.toContainText('현장 간담회 메모');
  // DAY-합치기: 다른 주의 일기 글은 이 주 화면에 나오지 않는다.
  await expect(page.locator('#journalRoot')).not.toContainText('JOURNAL_SECRET');
  // 다른 날을 누르면 그날 한 줄 목록·재료. 예전 하루 한 줄 기록은 그날 첫 줄로 입력칸 아래에 보이고, 입력칸은 비어 있다.
  await dayLink(page,0);await noList(page);
  await date(page,'2026-10-05').click();
  await expect(input).toHaveValue('');await dayLink(page,1,false);
  await expect(page.locator('#journalRoot [data-journal-save]')).toHaveText('저장');
  // 입력칸 아래에 줄 목록 대신 아무것도 끼지 않고 바로 재료 칸(링크는 머리 줄 오른쪽).
  await noList(page);
  expect(await page.evaluate(()=>{const f=document.querySelector('[data-journal-line]').getBoundingClientRect(),l=document.querySelector('[data-journal-diary-open]').getBoundingClientRect(),h=document.querySelector('#journalDoneTitle').getBoundingClientRect(),m=document.querySelector('[data-journal-materials]').getBoundingClientRect();return l.bottom<=f.top+1&&Math.abs((l.top+l.bottom)-(h.top+h.bottom))<8&&f.bottom<=m.top;})).toBe(true);
  await expect(eventTexts(page)).toHaveText(['종일 여러 날 일정']);
  await expect(page.locator('#journalRoot [data-journal-report-empty][data-wait-empty]')).toHaveText('없음');
  await expect(group(page,'orgs')).toHaveCount(0);await expect(group(page,'activities')).toHaveCount(0);
  // 목요일: 회의 결과(차수까지). HOME-오늘한장: 기한 지난 것('못 한 것')은 오늘을 볼 때만 '오늘 한 장'에 — 다른 날은 할 일 칸에도 접힌 줄에도 없다.
  await date(page,'2026-10-08').click();await expect(itemTexts(page,'activities')).toHaveText(['10:00 운영위원회 3차']);
  await expect(page.locator('#journalRoot [data-sheet-row]')).toHaveCount(0);await expect(group(page,'todo').locator('li[data-journal-task]')).toHaveCount(0);
  // 수요일 0시(한국 시간)의 조직 기록은 화요일이 아니라 수요일. 마감이 수요일인 할 일은 수요일 할 일.
  await date(page,'2026-10-07').click();await expect(itemTexts(page,'orgs')).toHaveText(['수요일 0시 기록']);
  await expectTodo(page,['남은 할 일']);
  await date(page,'2026-10-04').click();await expectNoOthers(page);
  // app_notes 읽기는 모두 종류를 가린다(일지 한 줄은 kind=work, 업데이트는 basket). S49-12: 하루 카드는 노트(note)를 더 읽지 않는다 —
  // HOME-오늘한장 TODAY-1의 '기억할 것' 줄만 예외: 업무·가족 기억 노트를 하나씩(가장 최근 1개, 잊지 말기 화면과 같은 읽기) 홈에 들어올 때마다.
  const remindRead=q=>q.limit==='1'&&(q['metadata->>work_list']==='eq.true'||q['metadata->>family_list']==='eq.true');
  expect(f.reads.filter(q=>!q.table&&q.kind==='eq.note'&&!remindRead(q))).toHaveLength(0);
  for(const key of ['metadata->>work_list','metadata->>family_list'])expect(f.reads.filter(q=>q.kind==='eq.note'&&q[key]==='eq.true').length).toBeGreaterThan(0);
  // HOME-하루채우기 ①: '오늘 사진' 한 줄은 그날 일기 사진을 읽는다(kind=diary, 그날 하루만). DAY-합치기: 오늘 한 일 줄은 그 주 일기(kind=diary, 한 주).
  expect(f.reads.filter(q=>!q.table&&q.kind==='eq.diary').every(q=>/^eq\.\d{4}-\d{2}-\d{2}$/.test(q.journal_day||'')||/^gte\.\d{4}-\d{2}-\d{2}&lte\.\d{4}-\d{2}-\d{2}$/.test(q.journal_day||''))).toBe(true);
  expect(f.reads.filter(q=>!q.table&&!['eq.note','eq.diary'].includes(q.kind)).every(q=>/^eq\.basket$/.test(q.kind||''))).toBe(true);
  expect(f.reads.some(q=>q.kind==='eq.work')).toBe(false);
  // 조직·회의 읽기는 이 업무 공간·이번 주(한국 시간, [하루]는 일~토 — WEEK-일요일시작)로 가린다.
  expect(f.reads.find(q=>q.table==='app_suborganization_updates'&&q.organization_id==='in.(o1,o2)')).toMatchObject({organization_id:'in.(o1,o2)',occurred_at:'gte.2026-10-03T15:00:00.000Z&lt.2026-10-10T15:00:00.000Z'});
  expect(f.reads.find(q=>q.table==='app_meetings')).toMatchObject({workspace_id:'eq.w',meeting_at:'gte.2026-10-03T15:00:00.000Z&lt.2026-10-10T15:00:00.000Z'});
  // 요청 4823 ②: 자료실·공유 페이지는 하루 카드에 없으므로 하루 화면에서는 읽지 않는다([주간 보고]를 열 때 읽는다 — 아래).
  expect(f.reads.filter(q=>['app_documents','app_share_pages'].includes(q.table))).toEqual([]);
  expect(f.reads.find(q=>q.table==='app_project_progress_updates')).toMatchObject({effective_on:'gte.2026-10-04&lte.2026-10-10'});
  expect(f.reads.find(q=>q.kind==='eq.diary'&&String(q.journal_day).startsWith('gte.'))).toMatchObject({journal_day:'gte.2026-10-04&lte.2026-10-10'});
  expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
  // 가로 넘침 없음.
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  // [주간 보고]를 열면 자료실·공유 페이지를 읽는다: 이 업무 공간·그 주(월~일)로 가리고, 칸을 줄이고(본문·블록 없음) 개수를 제한한다.
  // WEEKLY-자료날짜: 이번 주에 올린 자료 + 자료 날짜가 이번 주인 자료(한 번 읽기).
  await openWeeklyTab(page);
  await expect.poll(()=>['app_documents','app_share_pages'].every(t=>f.reads.some(q=>q.table===t))).toBe(true);
  expect(f.reads.find(q=>q.table==='app_documents')).toMatchObject({workspace_id:'eq.w',or:'(and(created_at.gte.2026-10-04T15:00:00.000Z,created_at.lt.2026-10-11T15:00:00.000Z),and(document_date.gte.2026-10-05,document_date.lte.2026-10-11))',select:'id,title,file_name,mime_type,category,meeting_id,created_at,document_date,organization_id,project_id,file_id',limit:'300'});
  expect(f.reads.find(q=>q.table==='app_share_pages')).toMatchObject({workspace_id:'eq.w',updated_at:'gte.2026-10-04T15:00:00.000Z&lt.2026-10-11T15:00:00.000Z',select:'id,title,status,updated_at',limit:'300'});
 });
}

for(const width of [390,1280]){
 test(`오늘 한 일: 저장하면 입력칸이 비고 링크의 줄 수가 하나씩 늘어남(세 번 = 세 줄, 목록 없음), 버튼은 늘 [저장] ${width}`,async({page})=>{
  const f=await fixture(page,{width});await openJournal(page,width);
  const input=page.locator('#journalRoot [data-journal-input]'),line=page.locator('#journalRoot [data-journal-line-status]'),save=page.locator('#journalRoot [data-journal-save]');
  await input.fill('  교섭 준비 회의 정리  ');
  await expect(page.locator('#journalRoot [data-journal-count]')).toHaveText('11/300자');
  await input.press('Enter');
  await expect(line).toHaveText('한 줄을 저장했어요.');
  await expect(input).toHaveValue('');await expect(page.locator('#journalRoot [data-journal-count]')).toHaveText('0/300자');
  await dayLink(page,1);await noList(page);
  await expect(save).toHaveText('저장');
  expect(f.writes[0]).toMatchObject({method:'POST',body:{workspace_id:'w',kind:'diary',journal_day:'2026-10-06',raw_text:'교섭 준비 회의 정리',ai_export_allowed:true}});
  expect(Object.keys(f.writes[0].body).sort()).toEqual(['ai_export_allowed','journal_day','kind','raw_text','workspace_id']);
  await expect(date(page,'2026-10-06')).toHaveAttribute('aria-label','10월 6일 화요일, 한 줄 있음');
  await input.fill('현장 간담회 자료 공유');await save.click();
  await expect(input).toHaveValue('');
  await input.fill('보도자료 초안');await input.press('Enter');
  await dayLink(page,3);
  await expect(save).toHaveText('저장');await expect(input).toHaveValue('');
  // 둘째·셋째 줄은 그날 행 하나를 고친다(본 판의 updated_at 조건, 종류·공간 조건 그대로).
  expect(f.writes.map(w=>w.method)).toEqual(['POST','PATCH','PATCH']);
  expect(f.writes[1].query).toMatchObject({kind:'eq.diary',workspace_id:'eq.w',id:'eq.'+work(f,'2026-10-06').id});
  expect(f.writes[1].query.updated_at).toMatch(/^eq\./);
  expect(f.rows.filter(r=>r.kind==='diary'&&r.journal_day==='2026-10-06')).toHaveLength(1);
  expect(work(f,'2026-10-06').raw_text).toBe('교섭 준비 회의 정리\n현장 간담회 자료 공유\n보도자료 초안');
  // 쓰던 글은 날짜를 오가도 남는다(저장 전), 목록은 그날 것만.
  await date(page,'2026-10-07').click();await dayLink(page,0,false);await input.fill('수요일 초안');
  await date(page,'2026-10-06').click();await expect(input).toHaveValue('');await dayLink(page,3);
  await date(page,'2026-10-07').click();await expect(input).toHaveValue('수요일 초안');
  expect(f.writes).toHaveLength(3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(f.errors).toEqual([]);
 });
}

test('예전 하루 한 줄 기록은 그날 첫 줄: 아래에 새 줄을 더하면 저장 순서대로 이어짐',async({page})=>{
 const f=await fixture(page);await openJournal(page,390);
 await date(page,'2026-10-05').click();
 await dayLink(page,1,false);
 const input=page.locator('#journalRoot [data-journal-input]');
 await input.fill('월요일 둘째 줄');await input.press('Enter');
 await dayLink(page,2,false);
 expect(f.writes).toEqual([expect.objectContaining({method:'PATCH',query:expect.objectContaining({id:'eq.k5'}),body:expect.objectContaining({raw_text:'월요일 한 줄\n월요일 둘째 줄'})})]);
 expect(f.errors).toEqual([]);
});

test('다른 기기가 먼저 쓴 날(409)은 그 행을 읽어 그 줄들 뒤에 더한다',async({page})=>{
 const f=await fixture(page);await openJournal(page,390);
 // STAB-갈래4흔들림: 이미 열린 홈을 다시 누르면 '연 화면 유지'로 뒤에서 조용히 다시 읽는다. 그 읽기가 끝난 뒤(data-journal-refreshing 없음)에
 // 다른 기기 줄을 서버에 넣는다 — 넣은 뒤에 이 읽기가 답하면 화면이 그 줄을 미리 알아 409 길(POST → 다시 읽기 → PATCH)을 타지 않던 경쟁.
 await expect(page.locator('#journalRoot[data-journal-refreshing]')).toHaveCount(0);
 // 화면이 읽은 뒤 다른 기기가 같은 날 한 줄을 씀.
 f.rows.push({id:'k-other',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'다른 기기 한 줄',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 await page.locator('#journalRoot [data-journal-input]').fill('이 기기 한 줄');
 await page.locator('#journalRoot [data-journal-save]').click();
 await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('한 줄을 저장했어요.');
 expect(f.writes.map(w=>w.method)).toEqual(['POST','PATCH']);
 expect(f.writes[1].query.id).toBe('eq.k-other');
 expect(f.rows.filter(r=>r.kind==='diary'&&r.journal_day==='2026-10-06').map(r=>r.raw_text)).toEqual(['다른 기기 한 줄\n이 기기 한 줄']);
 await dayLink(page,2);
 // 화면이 본 뒤 다른 기기가 줄을 더해도(updated_at이 달라져 조건부 PATCH가 빈 결과) 다시 읽어 그 뒤에 더한다.
 const row=work(f,'2026-10-06');row.raw_text+='\n또 다른 기기';row.updated_at='2026-10-06T02:00:00Z';
 await page.locator('#journalRoot [data-journal-input]').fill('셋째');await page.locator('#journalRoot [data-journal-input]').press('Enter');
 await dayLink(page,4);
 expect(row.raw_text).toBe('다른 기기 한 줄\n이 기기 한 줄\n또 다른 기기\n셋째');
 expect(f.errors).toEqual([]);
});

// UI-입력칸자동높이(STD-INPUT-01, 사용자 결정 2026-11-26): '오늘 한 일' 칸은 글만큼 아래로 늘어난다 — 안쪽 스크롤 없음·첫 줄 보임,
// 화면 높이 절반을 넘으면 그때부터만 칸 안 스크롤. [저장]은 칸 오른쪽 그대로. 고치기 칸도 같다.
const fieldBox=loc=>loc.evaluate(el=>{const r=el.getBoundingClientRect(),cs=getComputedStyle(el);return {h:Math.round(r.height),top:r.top,right:r.right,scrollTop:el.scrollTop,inner:el.scrollHeight-el.clientHeight,overflow:cs.overflowY,screen:innerHeight};});
for(const width of [390,1280])test(`홈 ${width}: 오늘 한 일 칸은 다섯 줄 글만큼 늘고, 화면 절반에서 멈춘 뒤에만 칸 안 스크롤`,async({page})=>{
 await fixture(page,{width,height:900});await openJournal(page,width);
 const input=page.locator('#journalRoot [data-journal-input]'),save=page.locator('#journalRoot [data-journal-save]');
 await expect(input).toBeVisible();
 const start=await fieldBox(input);
 // 다섯 줄쯤 되는 한 줄 글(줄바꿈 없음, 300자 안).
 const five='가나다라마바사아자차카타파하 '.repeat(width<=760?9:20).slice(0,width<=760?130:290);
 await input.click();await input.pressSequentially(five.slice(0,20));await input.fill(five);
 const grown=await fieldBox(input);
 expect(grown.h).toBeGreaterThan(start.h+30);
 expect(grown.inner,JSON.stringify(grown)).toBeLessThanOrEqual(1);
 expect(grown.scrollTop).toBe(0);
 // CAMPOS(요청 4407): [저장]은 칸이 늘어도 칸 아래 줄 오른쪽 끝(칸 바로 아래·칸 오른쪽 가장자리 안쪽).
 const btn=await save.boundingBox();expect(btn.y).toBeGreaterThanOrEqual(grown.top+grown.h-1);expect(btn.x+btn.width).toBeLessThanOrEqual(grown.right+1);expect(btn.x+btn.width).toBeGreaterThan(grown.right-16);
 // 지우면 처음 높이로.
 await input.fill('');expect((await fieldBox(input)).h).toBe(start.h);
 // 화면 절반을 넘는 글(300자를 넘는 긴 글, 저장은 거절되지만 칸 모양은 같다): 절반에서 멈추고 그때부터 칸 안 스크롤.
 await page.setViewportSize({width,height:420});
 await input.fill('가'.repeat(900));
 const capped=await fieldBox(input);
 expect(capped.h).toBeLessThanOrEqual(Math.round(capped.screen/2)+1);
 expect(capped.inner).toBeGreaterThan(0);expect(capped.overflow).toBe('auto');
});
test('줄마다 300자: 301자·줄바꿈·빈 줄은 저장하지 않고 이유를 보여 준다',async({page})=>{
 const f=await fixture(page);await openJournal(page,390);
 const input=page.locator('#journalRoot [data-journal-input]'),line=page.locator('#journalRoot [data-journal-line-status]'),save=page.locator('#journalRoot [data-journal-save]');
 await input.fill('가'.repeat(301));
 await expect(page.locator('#journalRoot [data-journal-count]')).toHaveText('301/300자');
 await expect(page.locator('#journalRoot [data-journal-count]')).toHaveClass(/over/);
 await save.click();
 await expect(line).toHaveText('한 줄은 300자까지 쓸 수 있어요.');await expect(input).toHaveAttribute('aria-invalid','true');
 await input.fill('첫 줄\n둘째 줄');
 await save.click();await expect(line).toHaveText('한 줄로 써 주세요. 줄바꿈은 넣을 수 없어요.');
 await input.fill('줄 하나');await input.press('Shift+Enter');
 await expect(line).toHaveText('한 줄로 써 주세요. 줄바꿈은 넣을 수 없어요.');await expect(input).toHaveValue('줄 하나');
 await input.fill('   ');await save.click();await expect(line).toHaveText('한 줄을 입력해 주세요.');
 expect(f.writes).toEqual([]);
 // 딱 300자는 저장된다.
 await input.fill('나'.repeat(300));await save.click();await expect(line).toHaveText('한 줄을 저장했어요.');
 expect(f.writes).toHaveLength(1);expect([...f.writes[0].body.raw_text].length).toBe(300);
 // 300자 제한은 줄마다: 둘째 줄도 300자까지.
 await input.fill('다'.repeat(300));await save.click();await expect(line).toHaveText('한 줄을 저장했어요.');
 expect(work(f,'2026-10-06').raw_text.split('\n').map(l=>[...l].length)).toEqual([300,300]);
 await input.fill('라'.repeat(301));await save.click();await expect(line).toHaveText('한 줄은 300자까지 쓸 수 있어요.');
 await expect(input).toHaveValue('라'.repeat(301));expect(f.writes).toHaveLength(2);
 expect(f.errors).toEqual([]);
});

// HOME-업무일지홈: [하루]의 머리줄 제목은 고른 날(주를 넘기면 같은 요일).
test('주 단위 넘기기: › 다음 주, ‹‹ 지난주(점 없음), [이번 주]로 돌아오기',async({page})=>{
 const f=await fixture(page,{width:1280});await openJournal(page,1280);
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 13일 화요일');
 // 같은 요일(화)이 골라진다.
 await expect(date(page,'2026-10-13')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#journalRoot [data-journal-dot]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [aria-current="date"]')).toHaveCount(0);
 // 제목·선택은 누르자마자 바뀌고 그 주 읽기 요청은 그 뒤에 도착한다: 요청이 온 것을 기다린다.
 await expect.poll(()=>f.reads.some(q=>q.kind==='eq.diary'&&q.journal_day==='gte.2026-10-11&lte.2026-10-17')).toBe(true);
 await page.locator('#journalRoot [data-journal-prev]').click();await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('9월 29일 화요일');
 await expect(date(page,'2026-09-30')).toHaveAttribute('aria-label',/한 줄 있음/);
 await expect(page.locator('#journalRoot [data-journal-dot]')).toHaveCount(0);
 await date(page,'2026-09-29').click();
 // 지난주 그 날의 한 줄 목록이 그 주 범위로 다시 읽힌다(어디에도 안 보낸 메모는 하루 카드에 없다 — JOURNAL-그밖의기록삭제).
 await expectNoOthers(page);
 // 지난주 일정은 그 주 범위로 다시 읽는다.
 await date(page,'2026-09-30').click();await dayLink(page,1,false);await expect(page.locator('#journalRoot [data-journal-input]')).toHaveValue('');
 await page.locator('#journalRoot [data-journal-today]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 6일 화요일');
 await expect(date(page,'2026-10-06')).toHaveAttribute('aria-pressed','true');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// 2026-10-23 (STAB-CI): 일지를 열자마자 주를 넘겨도, 방문당 한 번 읽는 재료(기록함 업데이트 등)는 주 넘기기에 버려지지 않고 도착한다.
// 예전에는 주를 넘기면 아직 오는 중이던 이 읽기가 버려져 "불러오는 중"으로 남았고, 느린 실행에서 위 시험이 간헐로 실패했다.
test('주를 먼저 넘겨도 방문당 한 번 읽는 재료(기록함 업데이트)는 버려지지 않고 나중에 도착한다',async({page})=>{
 const f=await fixture(page,{width:1280});
 let release;const gate=new Promise(r=>{release=r;});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.get('kind')==='eq.basket',async r=>{
  if(r.request().method()!=='GET')return r.fallback();
  await gate;return r.fallback();
 });
 await openJournal(page,1280);
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 13일 화요일');
 release();
 await page.locator('#journalRoot [data-journal-prev]').click();await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('9월 29일 화요일');
 await date(page,'2026-09-29').click();
 // 기록함 읽기가 버려졌으면 사업·조직 소식 묶음이 기다림으로 남는다: 그날 재료가 '없음'으로 끝나면 읽기가 도착한 것.
 await expect(page.locator('#journalRoot [data-journal-report] [data-wait]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-report-empty]')).toHaveText('없음');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('재료 일부를 못 읽어도 한 줄은 쓰고, 못 읽은 묶음만 안내·[다시 시도]',async({page})=>{
 const f=await fixture(page,{fail:{events:true,tasks:true}});await page.reload();await openJournal(page,390); // 새로 열어 처음부터 못 읽은 경우를 본다(보던 값이 있으면 그대로 두는 것은 home-read-fail.spec.mjs)
 await expect(page.locator('#journalRoot [data-journal-others]')).toHaveCount(0);
 await expect(schedule(page).locator('[data-journal-failed]')).toHaveText('일정을 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
 // 할 일 / 한 일은 같은 Google 할 일 읽기라 한 안내.
 await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-failed]')).toHaveText('할 일을 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);
 await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
 const input=page.locator('#journalRoot [data-journal-input]');
 await expect(input).toBeEnabled();
 await input.fill('일정 없이도 한 줄');await input.press('Enter');
 await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('한 줄을 저장했어요.');
 expect(f.writes).toHaveLength(1);
 f.heal('events');
 await schedule(page).locator('[data-journal-retry]').click();
 await expect(eventTexts(page)).toHaveText(['종일 여러 날 일정','10:00 오전 일정']);
 await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-failed]')).toBeVisible();
 f.heal('tasks');
 await page.locator('#journalRoot [data-journal-tasks] [data-journal-retry]').click();
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 expect(f.errors).toEqual([]);
});

// MULTI-처음쓰는사람 ①(docs/design/new-user-start.md 2-2): 구글 연결이 없는 새 계정은 빨간 고장 글 대신 "연결하면 여기 보여요" 한 줄 +
// 버튼 하나. 버튼은 일정·할 일 화면과 같은 Edge의 action=start 주소로 간다. 진짜 고장(서버 오류)은 지금 글·[다시] 그대로(위 시험).
// HOME-연결안내한줄아래(S62-03c): 연결 안내는 폭과 상관없이 '안내 한 줄 → 그 아래 줄 왼쪽에 버튼'.
const linkShape=note=>note.evaluate(p=>{const b=p.querySelector('button').getBoundingClientRect(),r=p.getBoundingClientRect(),t=document.createRange();t.selectNodeContents(p.firstChild);const tr=t.getBoundingClientRect();return{below:b.top>=tr.bottom-1,left:Math.abs(b.left-r.left)<=1}});
test('구글 연결이 없는 새 계정: 그날 일정·할 일 칸은 연결 안내 한 줄 + 연결 버튼(고장 글 없음)',async({page})=>{
 const f=await fixture(page,{unlinked:{events:true,tasks:'none'}});await openJournal(page,390);
 const ev=schedule(page).locator('[data-journal-link="events"]'),tk=page.locator('#journalRoot [data-journal-tasks] [data-journal-link="tasks"]');
 await expect(ev).toHaveText('구글 캘린더를 연결하면 그날 일정이 여기 보여요. 구글 캘린더 연결');
 await expect(tk).toHaveText('구글 할 일을 연결하면 할 일이 여기 보여요. 구글 할 일 연결');
 await expect(page.locator('#journalRoot [data-journal-failed]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-retry]')).toHaveCount(0);
 expect(await linkShape(ev)).toEqual({below:true,left:true});expect(await linkShape(tk)).toEqual({below:true,left:true});
 await expect(page.locator('#journalRoot [role="alert"]')).toHaveCount(0);
 // 한 줄은 그대로 쓴다.
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeEnabled();
 await tk.getByRole('button',{name:'구글 할 일 연결'}).click();
 await expect.poll(()=>f.links).toEqual(['tasks:web']);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('구글 할 일 권한만 빠진 계정: 할 일 칸은 [구글 할 일 다시 연결] 안내, 일정은 그대로',async({page})=>{
 const f=await fixture(page,{unlinked:{tasks:'reconnect'}});await openJournal(page,390);
 await expect(eventTexts(page)).toHaveText(['종일 여러 날 일정','10:00 오전 일정']);
 await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-link="tasks"]')).toHaveText('구글 할 일 권한이 빠졌어요. 다시 연결하면 할 일이 여기 보여요. 구글 할 일 다시 연결');
 await expect(page.locator('#journalRoot [data-journal-failed]')).toHaveCount(0);
 await schedule(page).locator('[data-journal-link]').count().then(n=>expect(n).toBe(0));
 await page.locator('#journalRoot [data-journal-connect="tasks"]').click();
 await expect.poll(()=>f.links).toEqual(['tasks:web']);
 expect(f.errors).toEqual([]);
});
test('구글 캘린더 연결 버튼은 일정 화면과 같은 연결 주소로 간다',async({page})=>{
 const f=await fixture(page,{width:1280,unlinked:{events:true}});await openJournal(page,1280);
 await expect(schedule(page).locator('[data-journal-link="events"]')).toBeVisible();
 expect(await linkShape(schedule(page).locator('[data-journal-link="events"]'))).toEqual({below:true,left:true});
 // 할 일은 연결돼 있으므로 평소대로.
 await expect(page.locator('#journalRoot [data-journal-tasks] [data-journal-link]')).toHaveCount(0);
 await schedule(page).getByRole('button',{name:'구글 캘린더 연결'}).click();
 await expect.poll(()=>f.links).toEqual(['events']);
 expect(f.errors).toEqual([]);
});

test('한 줄 목록을 못 읽어도 입력칸은 쓸 수 있다',async({page})=>{
 const f=await fixture(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.get('kind')==='eq.diary'&&!u.searchParams.has('id'),async r=>{
  if(r.request().method()==='GET'&&!r.request().url().includes('journal_day=eq.'))return r.fulfill({status:500,json:{message:'QA failure'}});
  return r.fallback();
 });
 await openJournal(page,390);
 await expect(page.locator('#journalRoot [data-journal-line-status]')).toContainText('저장된 한 줄을 불러오지 못했어요');
 const input=page.locator('#journalRoot [data-journal-input]');await expect(input).toBeEnabled();
 await input.fill('그래도 남기는 한 줄');await input.press('Enter');
 await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('한 줄을 저장했어요.');
 expect(f.writes.filter(w=>w.method==='POST')).toHaveLength(1);
 expect(f.errors).toEqual([]);
});

// WEEKLY-아래칸파일만(2026-11-28 22:37 사용자 결정 "... 안에 메뉴 다 없애"): [주간보고 초안 복사](⋯ [글로 복사])는 없앴다. 주간 정리를 열면
// 5. 주요 일정(다음 주 월요일부터 2주)을 그때 읽고, 아래 칸에는 [글로 복사]·⋯ 가 없다(초안은 [주간보고 초안 받기] 한글 파일로만).
test('[주간보고 초안 복사] 없음: 주간 정리를 열 때 5. 주요 일정을 읽고, 아래 칸에 글로 복사·⋯ 없음',async({page})=>{
 const f=await fixture(page,{width:1280});
 await openJournal(page,1280);
 await expect(itemTexts(page,'done')).toHaveCount(1);
 // 5. 주요 일정은 다음 주 월요일부터 2주(10/12~10/25)를 따로 읽는다 — 하루 화면에서는 읽지 않고 [주간 정리]를 열 때(PERF-첫로딩 요청 합치기, S48-59).
 const upcomingRead=()=>f.calendarReads.some(([min,max])=>min===new Date('2026-10-12T00:00:00+09:00').toISOString()&&max===new Date('2026-10-26T00:00:00+09:00').toISOString());
 expect(upcomingRead()).toBe(false);
 await openWeeklyTab(page);
 const bottom=page.locator('#journalRoot [data-weekly-flow-confirm]');
 await expect(bottom.locator('[data-hwpx-draft-get]')).toBeVisible();
 await expect.poll(upcomingRead).toBe(true);
 await expect(bottom.locator('[data-hwpx-copy],details.row-more,[data-hwpx-more]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-copy],#journalRoot [data-hwpx-copy]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// ORG-담당13기준: 조직 소식과 주간보고 초안은 내 담당 조직(담당 사업장 ∩ 활성)만 조직 이름별로 두고, 나머지 조직의 기록은
// 사라지지 않게 '그 외' 한 묶음(조직 이름 · 내용)으로 미분류 앞에 남긴다.
test('[업무일지] 내 담당 조직만 이름별, 담당 밖·쉬는 조직 기록은 그 외 한 묶음 — 화면과 주간보고 초안이 같다',async({page})=>{
 const f=await fixture(page,{width:390,outside:true});
 await openJournal(page,390);
 await expect(group(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','나 지역 모임','그 외']);
 await expect(group(page,'orgs').locator('[data-journal-org="그 외"] .journal-item-open')).toHaveText(['다 바깥 모임 · 바깥 모임 기록','라 쉬는 모임 · 쉬는 모임 기록']);
 await expect(group(page,'orgs').locator('[data-journal-org="나 지역 모임"] .journal-item-open')).toHaveText(['조직 화면에서 쓴 업데이트']);
 await expect(group(page,'orgs').locator('[data-journal-org="다 바깥 모임"]')).toHaveCount(0);
 await expect(group(page,'orgs').locator('[data-journal-org="라 쉬는 모임"]')).toHaveCount(0);
 // 읽기: 조직은 이 업무 공간, 담당 줄은 로그인한 나만. 기록은 담당 밖 조직 것까지 모두 읽는다(사라지지 않게).
 expect(f.reads.find(q=>q.table==='app_suborganization_assignees')).toMatchObject({user_id:'eq.home-test',select:'organization_id'});
 expect(f.reads.find(q=>q.table==='app_suborganizations')).toMatchObject({workspace_id:'eq.w',select:'id,name,active'});
 expect(f.reads.find(q=>q.table==='app_suborganization_updates'&&q.organization_id==='in.(o1,o2,o3,o4)')).toMatchObject({organization_id:'in.(o1,o2,o3,o4)'});
 expect(f.errors).toEqual([]);
});

// JOURNAL-하루일정다시: [하루] 맨 위 '그날 일정' — 오늘 한 줄 위, 일정마다 한 줄(시각·색 막대·제목), 일정을 누르면 달력과 같은 수정 창, [달력 ›]은 그 날짜 달력.
test('[하루] 그날 일정: 오늘 한 줄 위에 시각+제목, 없으면 일정 없음, 누르면 달력의 수정 창',async({page})=>{
 await fixture(page,{width:1280});await openJournal(page,1280);
 const box=schedule(page);
 await expect(box).toBeVisible();
 await expect(eventTexts(page)).toHaveText(['종일 여러 날 일정','10:00 오전 일정']);
 await expect(box.locator('.journal-event-bar')).toHaveCount(2);
 await expect(box.locator('[data-journal-calendar]')).toHaveText('달력 ›');
 // 위치: 날짜 줄 아래, 오늘 한 줄 위. HOME-업무일지홈: PC는 할 일 칸이 오른쪽 같은 줄, 머리에 개수.
 const y=await page.evaluate(()=>{const r=s=>document.querySelector(s).getBoundingClientRect();return {days:r('#journalRoot [data-journal-days]').top,schedule:r('#journalRoot [data-journal-schedule]').top,line:r('#journalRoot [data-journal-line]').top,tasks:r('#journalRoot [data-journal-tasks]').top,sx:r('#journalRoot [data-journal-schedule]').right,tx:r('#journalRoot [data-journal-tasks]').left};});
 expect(y.days).toBeLessThan(y.schedule);expect(y.schedule).toBeLessThan(y.line);
 expect(Math.round(y.tasks)).toBe(Math.round(y.schedule));expect(y.tx).toBeGreaterThanOrEqual(y.sx-1);
 await expect(box.locator('[data-journal-events-count]')).toHaveText('2');
 await box.locator('.journal-event-open',{hasText:'오전 일정'}).click();
 await expect(page.locator('#ciGoogleModal')).toBeVisible();
 await page.locator('#ciGoogleClose').click();
 await expect(page.locator('#ciGoogleModal')).toBeHidden();
 // 일정 없는 날(토요일 10/10).
 await date(page,'2026-10-10').click();
 await expect(box.locator('[data-journal-events-empty][data-wait-empty]')).toHaveText('없음');
});
test('[하루] 그날 일정 칸의 [달력 ›]은 그 날짜가 든 달력으로',async({page})=>{
 await fixture(page,{width:1280});await openJournal(page,1280);
 await page.locator('#journalRoot [data-journal-prev]').click();
 await date(page,'2026-10-01').click();
 await schedule(page).locator('[data-journal-calendar]').click();
 await expect(page.locator('#calendarView')).toBeVisible();
 await expect(page.locator('#monthTitle')).toHaveAttribute('aria-label',/9월 28일|9월/);
});

// UI-PC업무일지폭: PC(≥1024)는 [일기]처럼 본문 폭을 다 쓴다(모든 PC 화면과 같은 바깥 폭 규칙, desktop-ui.css main). 폰은 그대로(가운데 760px 상한·1열).
// JOURNAL-일지카드정리(시안 확정): PC 하루 카드 아래 칸은 넓은 창에서도 2칸씩 줄. JOURNAL-주간보고허브: 8칸이면 2칸씩 네 줄.
const journalBox=page=>page.evaluate(()=>{
 const r=e=>e.getBoundingClientRect(),view=document.querySelector('#homeView'),cs=getComputedStyle(view),main=getComputedStyle(document.querySelector('main'));
 const groups=[...document.querySelectorAll('#journalRoot [data-journal-group]')].map(r);
 return {root:r(document.querySelector('#journalRoot')).width,panel:view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),
  right:r(document.querySelector('#journalRoot')).right,copies:document.querySelectorAll('#journalRoot .journal-head [data-journal-copy]').length,days:r(document.querySelector('#journalRoot .journal-head')).width,
  rows:new Set(groups.map(g=>Math.round(g.y))).size,cols:new Set(groups.map(g=>Math.round(g.x))).size,
  schedule:(()=>{const s=document.querySelector('#journalRoot [data-journal-schedule]');return r(s.getBoundingClientRect().width?s:s.querySelector('.journal-schedule-body'));})(), // 폴드 두 단(<1200)에서는 일정 칸이 display:contents라 머리·목록 묶음을 잰다
  todo:r(document.querySelector('#journalRoot [data-journal-group="todo"]')),done:r(document.querySelector('#journalRoot [data-journal-group="done"]')),
  report:[...document.querySelectorAll('#journalRoot [data-journal-report] [data-journal-group]')].map(e=>{const b=r(e);return [Math.round(b.x),Math.round(b.y)];}),
  main:{max:main.maxWidth,pl:main.paddingLeft,pr:main.paddingRight},doc:document.documentElement.scrollWidth,vw:innerWidth};
});
for(const width of [1024,1279,1280,1920]){
 test(`PC 업무일지 폭: 일기와 같은 바깥 폭, 날짜 줄·카드가 끝까지(위 줄 복사 버튼 없음), 하루 카드 2칸씩 줄 ${width}`,async({page})=>{
  const f=await fixture(page,{width});await openJournal(page,width);
  await expect(itemTexts(page,'activities')).toHaveCount(1);
  // 연 화면 유지(S48-47): 이미 열린 홈을 다시 누르면 보던 화면을 두고 뒤에서 다시 읽으므로, 잴 칸(주간보고 재료 세 칸)이 다 온 뒤에 잰다.
  await expect(page.locator('#journalRoot [data-journal-report] [data-journal-group]')).toHaveCount(3);
  const j=await journalBox(page);
  expect(j.doc).toBeLessThanOrEqual(j.vw);
  expect(Math.abs(j.root-j.panel)).toBeLessThan(2);expect(Math.abs(j.days-j.root)).toBeLessThan(2);expect(j.copies).toBe(0);
  expect(j.root).toBeGreaterThan(760);
  // HOME-업무일지홈: [그날 일정 | 할 일]은 좌우(같은 줄, 할 일이 오른쪽, 폭 절반쯤), 끝낸 할 일(한 일)은 그 아래 '오늘 한 일' 칸. 주간보고 재료 세 칸은 보고서 순서대로 위아래.
  if(width<1200){
   // FOLD-넓은화면 ④(S57-16): 폴드 펼침·작은 창(600~1199)은 5:5 두 단.
   // HOME-줄마다두칸(요청 3949): 줄마다 두 칸 — HOME-오늘한장 뒤 첫 줄 [일정 | 오늘 한 장], 그 아래 줄 [할 일 | 오늘 한 일].
   expect(Math.round(j.todo.x)).toBe(Math.round(j.schedule.x));expect(j.todo.y).toBeGreaterThan(j.schedule.y);
   expect(j.done.y).toBeGreaterThanOrEqual(j.todo.y-1);expect(j.done.x).toBeGreaterThan(j.todo.x+j.todo.width-1);expect(j.todo.width).toBeLessThan(j.root*0.6);
  }else{
  expect(Math.round(j.todo.y)).toBe(Math.round(j.schedule.y));expect(j.todo.x).toBeGreaterThan(j.schedule.x+j.schedule.width-1);
  expect(j.todo.width).toBeLessThan(j.root*0.6);expect(j.done.y).toBeGreaterThan(j.todo.y);
  }
  expect(j.report).toHaveLength(3);
  for(let i=1;i<3;i++){expect(j.report[i][0]).toBe(j.report[0][0]);expect(j.report[i][1]).toBeGreaterThan(j.report[i-1][1]);}
  // 같은 창에서 [일기]로 옮겨도 바깥 폭(본문 칸 상한·좌우 여백)과 화면 칸 폭이 같다.
  await page.locator('.app-nav [data-view="diary"]').click();await expect(page.locator('#diaryView')).toBeVisible();
  const d=await page.evaluate(()=>{const view=document.querySelector('#diaryView'),cs=getComputedStyle(view),main=getComputedStyle(document.querySelector('main'));
   return {root:document.querySelector('#diaryRoot').getBoundingClientRect().width,panel:view.clientWidth-parseFloat(cs.paddingLeft)-parseFloat(cs.paddingRight),main:{max:main.maxWidth,pl:main.paddingLeft,pr:main.paddingRight}};});
  expect(d.main).toEqual(j.main);expect(Math.abs(d.panel-j.panel)).toBeLessThan(1);expect(Math.abs(d.root-j.root)).toBeLessThan(2);
  expect(j.main.max).toBe('1920px');
  expect(f.errors).toEqual([]);
 });
}
// 제목 5개·내용·한 줄 목록의 모양(PC·폰 비교용).
// 제목·내용·한 줄 목록의 모양(PC·폰 비교용). HOME-업무일지홈: 큰 제목은 그날 일정·할 일·오늘 한 일·주간보고 재료(JOURNAL-그밖의기록삭제),
// 주간보고 재료 안의 칸 이름은 작은 제목(14px).
const journalLook=page=>page.evaluate(()=>{
 const cs=sel=>getComputedStyle(document.querySelector(sel));
 const heads=[...document.querySelectorAll('#journalRoot .journal-schedule-head h4, #journalRoot [data-journal-done-day] h4, #journalRoot .journal-report-title')].map(e=>{const c=getComputedStyle(e);return {text:(e.firstChild?.textContent||'').trim(),size:c.fontSize,weight:Number(c.fontWeight)};});
 const subs=[...document.querySelectorAll('#journalRoot [data-journal-report] [data-journal-group] > h5')].map(e=>getComputedStyle(e).fontSize);
 const item=cs('#journalRoot [data-journal-group] .journal-item-open');
 return {heads,subs,item:item.fontSize};
});
test('PC 하루 카드 모양: 큰 제목(그날 일정·할 일·오늘 한 일·주간 보고 재료) 같은 크기 굵게(15px), 칸 이름·내용 14px, 오늘 한 일 칸에 줄 목록 없음 1280',async({page})=>{
 const f=await fixture(page,{width:1280});
 f.rows.push({id:'k6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'첫 줄\n둘째 줄',occurred_at:at,created_at:at,updated_at:'2026-10-06T00:50:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 await openJournal(page,1280);
 await dayLink(page,2);await noList(page);await expect(itemTexts(page,'activities')).toHaveCount(1);
 const look=await journalLook(page);
 expect(look.heads.map(h=>h.text)).toEqual(['오늘 일정','오늘 할 일','오늘 한 일','오늘 사진','주간 보고 재료']);
 // '오늘 한 줄' 이름은 입력칸의 읽기 이름으로만 남는다(화면에 두 번째 제목 줄 없음).
 await expect(page.locator('#journalRoot [data-journal-line] label')).toHaveText('오늘 한 줄');await expect(page.locator('#journalRoot [data-journal-line] label')).toHaveClass(/a11y-only/);
 expect(new Set(look.heads.map(h=>h.size))).toEqual(new Set(['15px']));
 expect(look.heads.every(h=>h.weight>=600)).toBe(true);
 expect(new Set(look.subs)).toEqual(new Set(['14px']));
 expect(look.item).toBe('14px');
 // 링크는 다른 칸 머리의 [달력 ›]와 같은 공용 모양(같은 클래스·같은 글자 크기).
 const sameLook=await page.evaluate(()=>{const a=document.querySelector('[data-journal-diary-open]'),b=document.querySelector('[data-journal-calendar]'),ca=getComputedStyle(a),cb=getComputedStyle(b);return a.className===b.className&&ca.fontSize===cb.fontSize&&ca.color===cb.color;});
 expect(sameLook).toBe(true);
 expect(f.errors).toEqual([]);
});
test('폰 업무일지: 폭·1열 그대로, 모양은 PC와 같게(제목 15px 굵게, 내용 14px, 줄 목록 없이 링크 하나) 390',async({page})=>{
 const f=await fixture(page,{width:390});
 f.rows.push({id:'k6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'첫 줄',occurred_at:at,created_at:at,updated_at:'2026-10-06T00:50:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 await openJournal(page,390);
 await expect(itemTexts(page,'activities')).toHaveCount(1);await dayLink(page,1);await noList(page);
 const j8=await journalBox(page);
 // HOME-업무일지홈: 폰은 그날 일정 위, 할 일 그 아래, 한 일(오늘 한 일 칸) 맨 아래(같은 왼쪽 끝), 주간보고 재료도 한 줄씩.
 expect(j8.doc).toBeLessThanOrEqual(j8.vw);expect(Math.abs(j8.root-j8.panel)).toBeLessThan(2);
 expect(Math.round(j8.todo.x)).toBe(Math.round(j8.schedule.x));expect(j8.todo.y).toBeGreaterThan(j8.schedule.y);
 expect(Math.round(j8.todo.x)).toBe(Math.round(j8.done.x));expect(j8.done.y).toBeGreaterThan(j8.todo.y);
 expect(j8.report.every(p=>p[0]===j8.report[0][0])).toBe(true);
 const look=await journalLook(page);
 // UI-일지폰정리: 폰도 PC와 같은 모양 — 큰 제목 같은 크기(15px) 굵게, 한 줄·내용 14px, 초록 바탕·왼쪽 막대 없는 점 목록.
 expect(new Set(look.heads.map(h=>h.size))).toEqual(new Set(['15px']));
 expect(look.heads.every(h=>h.weight>=600)).toBe(true);
 expect(look.item).toBe('14px');
 expect(f.errors).toEqual([]);
});
test('조직 소식 일부 읽기 실패: 읽은 업데이트는 보이고, 못 읽은 것만 안내·[다시 시도]하면 채워진다',async({page})=>{
 const f=await fixture(page,{width:390,fail:{orgUpdates:true}});await page.reload();await openJournal(page,390); // 처음부터 못 읽은 경우
 await expect(group(page,'orgs').locator('[data-journal-failed]')).toHaveText('조직 소식 일부를 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
 await expect(itemTexts(page,'orgs')).toHaveText(['안녕하세요 위원장님']);
 // 조직 기록 실패는 사업 소식에 번지지 않는다.
 await expect(itemTexts(page,'business')).toHaveText(['진행상황 업데이트']);await expect(group(page,'business').locator('[data-journal-failed]')).toHaveCount(0);
 f.heal('orgUpdates');
 await group(page,'orgs').locator('[data-journal-retry]').click();
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);
 await expect(group(page,'orgs').locator('[data-journal-failed]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

test('JOURNAL-주간보고허브: 사업 기록은 묶음마다 따로 실패·[다시 시도], 실패한 빈 묶음은 그대로 보인다(자료실·공유 페이지 실패는 하루 카드에 없음)',async({page})=>{
 const f=await fixture(page,{width:1280,fail:{documents:true,sharePages:true,progress:true}});await page.reload();await openJournal(page,1280); // 처음부터 못 읽은 경우
 await expect(group(page,'business').locator('[data-journal-failed]')).toHaveText('사업 소식을 불러오지 못했어요. 한 줄은 그대로 쓸 수 있어요. 다시');
 // JOURNAL-그밖의기록삭제: 자료실·공유 페이지는 하루 카드에 없어 실패 안내도 없다.
 await expectNoOthers(page);
 // 다른 묶음은 그대로.
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);await expectTodo(page,['오늘 마감 할 일']);
 // 빈 날(월)에도 실패한 묶음은 상자로 남는다.
 await date(page,'2026-10-05').click();
 await expect(group(page,'business').locator('[data-journal-retry]')).toBeVisible();
 await date(page,'2026-10-06').click();
 f.heal('progress');
 await group(page,'business').locator('[data-journal-retry]').click();
 await expect(itemTexts(page,'business')).toHaveText(['진행상황 업데이트']);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('[업무일지] 끝낸 할 일 범위: 넓어진 서버면 지난주 날짜(8일 안)에도 끝낸 할 일이 보이고 안내 문구가 없다',async({page})=>{
 const f=await fixture(page,{width:390,doneServer:'new'});await openJournal(page,390);
 // 한 번만 읽고, 최대 8일을 요청한다.
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 expect(f.taskCalls).toEqual(['8']);
 // 일요일(10/4)에 끝낸 할 일은 이번 주 첫 칸(WEEK-일요일시작)에서, 수요일(9/30)에 끝낸 것은 이전 주 9/30을 고르면 보인다.
 await date(page,'2026-10-04').click();
 await expect(itemTexts(page,'done')).toHaveText(['지난 일요일에 끝냄']);
 await expect(page.locator('#journalRoot .journal-muted',{hasText:'안에 끝낸 것만'})).toHaveCount(0);
 await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('9월 27일 일요일');
 await date(page,'2026-09-30').click();
 await expect(itemTexts(page,'done')).toHaveText(['지난주 수요일에 끝냄']);
 await expect(page.locator('#journalRoot .journal-muted',{hasText:'안에 끝낸 것만'})).toHaveCount(0);
 // 8일보다 앞(9/26)은 서버가 주지 않으므로 이 날만 안내가 나온다.
 await date(page,'2026-09-28').click();
 await expect(group(page,'done')).toContainText('최근 8일 안에 끝낸 것만 모여요.');
 expect(f.taskCalls).toEqual(['8']);
 expect(f.errors).toEqual([]);
});

test('[업무일지] 끝낸 할 일 범위: 옛 서버(기간을 무시하고 3일만 답함)면 지금처럼 3일 + 안내, 깨지지 않는다',async({page})=>{
 const f=await fixture(page,{width:390,doneServer:'old'});await openJournal(page,390);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 expect(f.taskCalls).toEqual(['8']);
 await page.locator('#journalRoot [data-journal-prev]').click();
 await date(page,'2026-09-30').click();
 await expect(group(page,'done').locator('li')).toHaveCount(0);
 await expect(group(page,'done')).toContainText('최근 3일 안에 끝낸 것만 모여요.');
 expect(f.errors).toEqual([]);
});

// JOURNAL-요청표시: an update marked [임원 요청]·[논의 요청] (metadata.requests) carries the same small tags in the day card, and the
// weekly report draft has no separate request lists at the top (the marked updates stay in their own groups with the tag).
for(const width of [390,1280])test(`[업무일지] 요청 표시: 하루 카드 항목 앞 꼬리표 ${width}`,async({page},info)=>{
 const f=await fixture(page,{width});
 f.rows.find(r=>r.id==='b2').metadata={requests:['exec_schedule','discussion']};
 f.rows.find(r=>r.id==='b1').metadata={requests:['discussion'],folder:'무시되는 값'};
 await openJournal(page,width);
 const orgs=group(page,'orgs');
 await expect(orgs.locator('li')).toHaveCount(2);
 const marked=orgs.locator('li[data-journal-requests]');
 await expect(marked).toHaveCount(1);
 await expect(marked.nth(0).locator('[data-request-tag]')).toHaveText(['임원 요청','논의 요청']);
 await expect(marked.nth(0)).toContainText('안녕하세요 위원장님');
 // The organization's own record has no tag.
 await expect(orgs.locator('li',{hasText:'조직 화면에서 쓴 업데이트'}).locator('[data-request-tag]')).toHaveCount(0);
 await page.screenshot({path:info.outputPath(`journal-requests-${width}.png`)});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// JOURNAL-주간보고허브 2단계: [하루 | 주간 정리]. [주간 정리] shows the same week's reads in the weekly report form's order
// (1. 요청사항 box with no material yet → 2. 요약 표(사업영역 → 세부 과제, 3단 = "세부과제 › 사안: 내용")·회의·행사 결과 →
// 4. 산하 조직 현황 → 참고). The project tree comes from the project catalog (app_spaces select=*); fake names only.
const weeklyTree=[
 {id:'wa',name:'사업영역 가',parent_id:null,status:'active',sort_order:1,metadata:{project_system:'v2'}},
 {id:'wa1',name:'세부 과제 가-1',parent_id:'wa',status:'active',sort_order:1},
 {id:'wa1x',name:'사안 가-1-ㄱ',parent_id:'wa1',status:'active',sort_order:1},
 {id:'wa2',name:'세부 과제 가-2',parent_id:'wa',status:'active',sort_order:2},
 {id:'wb',name:'사업영역 나',parent_id:null,status:'active',sort_order:2,metadata:{project_system:'v2'}},
 {id:'wb1',name:'세부 과제 나-1',parent_id:'wb',status:'active',sort_order:1},
];
async function weeklyFixture(page,options={}){
 const f=await fixture(page,options);
 f.more.spaces.push(...weeklyTree.map(({id,name})=>({id,workspace_id:'w',name})));
 // Records out of tree order (나 before 가, 2단 after its 3단) so the order on screen is the tree's.
 f.more.progress.push(
  {id:'p2',project_id:'wb1',summary:'나-1 월요일 기록',effective_on:'2026-10-05',created_at:'2026-10-05T03:00:00Z'},
  {id:'p3',project_id:'wa1x',summary:'사안 수요일 기록',effective_on:'2026-10-07',created_at:'2026-10-07T03:00:00Z'},
  {id:'p4',project_id:'wa1',summary:'가-1 목요일 기록',effective_on:'2026-10-08',created_at:'2026-10-08T03:00:00Z'},
  {id:'p5',project_id:'wa2',summary:'가-2 화요일 기록',effective_on:'2026-10-06',created_at:'2026-10-06T04:00:00Z'},
 );
 // A note moved from the basket ([노트로 옮기기]) is neither on the day card (S49-12) nor weekly material.
 f.rows.push({id:'n-moved',workspace_id:'w',kind:'note',title:'옮긴 합성 노트',journal_day:null,raw_text:'본문',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],moved_at:'2026-10-07T00:00:00.000Z',metadata:{moved_from_update_at:'2026-10-07T00:00:00.000Z'}});
 const catalog={fail:!!options.failCatalog};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_spaces',async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()!=='GET'||!/^\*/.test(q.get('select')))return r.fallback();
  if(catalog.fail)return r.fulfill({status:500,json:{message:'QA failure'}});
  return r.fulfill({json:weeklyTree.map(p=>({...p,workspace_id:'w',owner_id:'home-test',created_at:at}))});
 });
 return {...f,catalog};
}
const weekly=(page,key)=>page.locator(`#journalRoot [data-journal-weekly="${key}"]`);
// WEEKLY-화면디자인정리: 줄마다의 [고치기]·[지우기/빼기]는 줄 끝 작은 ⋯ 안. scope 안에서 그 버튼이 든 ⋯ 를 열고 버튼을 누른다.
// WEEKLY-한흐름확정 ②: 칸 밖 원래 기록(이번 주 기록·조직 소식)은 칸 아래 접힌 한 줄 — 그 안 줄을 누르려면 먼저 펼친다.
async function openRecords(page,key){const d=page.locator(`#journalRoot [data-journal-weekly-records="${key}"]`);await expect(d).toHaveCount(1);if(!(await d.evaluate(e=>e.open)))await d.locator(':scope > summary').click();await expect(d).toHaveJSProperty('open',true);}
// 그 주 처음 [주간 정리]를 열면 바탕을 한 번 열어 본다(없으면 칸 자리에 까닭 한 줄). 그 시도가 끝나 다시 그린 뒤에 ⋯ 메뉴를 연다.
async function settleBase(page){const slot=page.locator('#journalRoot [data-weekly-flow-cells="summary"]');await expect(slot.locator('[data-flow-cell]').or(slot.locator('[data-flow-no-base]').filter({hasText:'바탕을 열지 못해'})).first()).toBeVisible();await expect(page.locator('#journalRoot [data-weekly-flow-top]')).not.toContainText('바탕 여는 중');}
async function pressMore(scope,button){const m=scope.locator('details.row-more').filter({has:scope.page().locator(button)}).first();const one=scope.locator(button).first();await expect(one).toBeAttached();if(!(await one.evaluate(e=>!!e.closest('details.row-more')))){await one.click();return;} // MNU2: 항목 1개짜리 ⋯는 줄 끝 글자 단추 — 바로 누른다. 단추가 그려진 뒤에 그 자리로 가린다(저장 답으로 줄을 다시 그리는 틈에 ⋯ 수를 세면 0이었다)
if(!(await m.evaluate(e=>e.open)))await m.locator('summary').click();await expect(m).toHaveJSProperty('open',true);await m.locator(button).click();}
async function openWeekly(page){
 await openWeeklyTab(page);
 await expectWeeklyTab(page);
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible();
}
// WEEKLY-일정머리줄(weekly-tidy.md ⑤ A3 '굵은 글자 없음', PR #3359 검증 남은 문제): 5. 주요 일정 머리 줄(날짜 범위)은 보통 굵기·--ds-text-meta·흐린 글자, 한 줄.
// 장 제목(5. 주요 일정)과 다른 1) 제목(요청사항 표 제목 등)은 그대로 굵다.
for(const width of [412,1280])test(`[주간 정리] 5. 주요 일정 머리 줄은 굵지 않은 작은 흐린 글자 한 줄 ${width}`,async({page},info)=>{
 const f=await weeklyFixture(page,{width});
 await openJournal(page,width);
 await openWeekly(page);
 const head=weekly(page,'calendar').locator('h5');
 await expect(head).toHaveText('10월 12일(월) ~ 10월 25일(일)');
 // 화면이 한 번 더 그려질 수 있어(떨어진 마디의 계산 값은 빈 글자) 값이 맞을 때까지 다시 잰다.
 const measure=()=>head.evaluate(h=>{if(!h.isConnected)return null;const cs=getComputedStyle(h),root=getComputedStyle(document.documentElement);
  const ask=document.querySelector('#journalRoot [data-journal-weekly="ask"] > .journal-weekly-sub'),chapter=h.closest('[data-journal-weekly-chapter]')?.querySelector(':scope > h4');
  const r=document.createRange();r.selectNodeContents(h);
  return {weight:cs.fontWeight,size:cs.fontSize,meta:root.getPropertyValue('--ds-text-meta').trim(),muted:!!ask&&cs.color!==getComputedStyle(ask).color,
   oneLine:new Set([...r.getClientRects()].map(x=>Math.round(x.top))).size===1,askBold:!!ask&&+getComputedStyle(ask).fontWeight>=600,chapterBold:!!chapter&&+getComputedStyle(chapter).fontWeight>=600};}).catch(()=>null);
 await expect.poll(measure).toEqual({weight:'400',size:'12px',meta:'12px',muted:true,oneLine:true,askBold:true,chapterBold:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await head.evaluate(e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:info.outputPath(`weekly-schedule-head-${width}.png`)});
 expect(f.errors??[]).toEqual([]);
});

for(const width of [390,1440])test(`[주간 정리] 탭: 상집보고 순서(1. 요청사항 재료 없음·주요 일정 안내 → 2. 요약 표·회의 → 4. 조직 → 5. 주요 일정 2주 → 참고), 하루 카드로 돌아오기 ${width}`,async({page},info)=>{
 const f=await weeklyFixture(page,{width});
 await openJournal(page,width);
 // NAV-조직사업합침: 홈 머리줄에 [하루|주간 보고] 전환이 없고(홈 = 하루), 주간 보고는 [조직·사업] 큰 탭.
 await expect(page.locator('#journalRoot [data-journal-mode], #journalRoot .journal-mode-switch')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode','day');
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeHidden();
 // S49-12: 하루 카드에도 옮긴 노트가 없다(주간 정리에도 없다).
 await expect(page.locator('#journalRoot')).not.toContainText('옮긴 합성 노트');
 await openWeekly(page);
 // HOME-업무일지홈: [주간 정리]면 머리줄 제목은 그 주 범위(하루면 고른 날).
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 5일 ~ 11일'));
 await expect(page.locator('#journalRoot [data-journal-days]')).toBeHidden();
 await expect(page.locator('#journalRoot [data-journal-day]')).toBeHidden();
 await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toHaveText('주간 보고 · 10월 5일 월요일 ~ 10월 11일 일요일');
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter] > h4')).toHaveText(['1. 요청사항','2. 기본․영역․의제 사업','3. 투쟁 사업장 현황','4. 산하조직 현황','5. 주요 일정']); // WEEKLY-한흐름확정 ②: 3절이 흐름 안으로
 // WEEKLY-주간정리다듬기 ④: '참고 — 보고서 칸 밖 재료' 묶음은 없다. 배운 것(기억·규칙)은 ⋯ [배운 것 보기]를 눌러야 보인다.
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="notes"]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-weekly-learned]')).toBeHidden();
 // ■ 일시 = 상집 보고일(보고 있는 주의 다음 월요일) — 한글 파일·초안 복사와 같은 날짜. WEEKLY-한흐름확정 ②: 맨 위 한 줄.
 await expect(page.locator('#journalRoot [data-weekly-flow-top] .weekly-flow-top-text')).toContainText('10.12.(월)'); // WEEKLY-일정정돈 C: 맨 위 줄은 '■ 일시'·연도 없이 짧게
 // 1. 요청사항: 1) 요청 표(일 | 시간/내용/장소 | 참석 요청, 저장한 줄이 없으면 머리만 + 제목 줄 오른쪽 작은 [+ 추가]). 2) 주요 일정은 뜻만 한 줄로 알린다.
 await expect(weekly(page,'ask').locator('h5')).toHaveText('1) 임원 배정 요청');
 await expect(weekly(page,'discuss').locator('h5')).toHaveText('3) 상집 논의 요청');
 await expect(weekly(page,'hq-schedule').locator('h5')).toHaveText('2) 주요 일정');
 await expect(weekly(page,'hq-schedule').locator('[data-journal-weekly-guide]')).toHaveCount(0); // WEEKLY-주요일정기준 ③: 옛 회색 안내 문구 없음
 await expect(weekly(page,'hq-schedule')).not.toContainText('본부 주요 일정 —');
 // WEEKLY-주요일정칸: 안내 아래 수기 표(아직 줄 없음) + [+ 줄 추가]·[달력에서 선택해 넣기].
 await expect(weekly(page,'hq-schedule').locator('[data-journal-hq-row]')).toHaveCount(0);
 await expect(weekly(page,'hq-schedule').locator('[data-journal-hq-add]')).toBeVisible();
 await expect(weekly(page,'ask').locator('thead th')).toHaveText(['일','시간/내용/장소','참석 요청','']);
 await expect(weekly(page,'ask').locator('tbody tr')).toHaveCount(0);
 await expect(weekly(page,'ask').locator('[data-journal-exec-empty][data-wait-empty]')).toHaveText('없음');
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="requests"]').locator('input,textarea,select')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="requests"] button')).toHaveText(['+ 추가','달력에서','+ 추가','+ 추가']); // 묶음 제목 줄 오른쪽 작은 글자 버튼(WEEKLY-화면디자인정리)
 // 2. 요약: 사업영역 → 세부 과제 순서는 프로젝트 트리 그대로. 사업영역 칸은 세로로 합친다.
 const summary=weekly(page,'summary');
 await expect(summary.locator('tbody tr')).toHaveCount(3);
 // JOURNAL-주간정리다듬기 ②: 화면 요약 표에는 담당 팀원 칸·"손으로 채움" 안내가 없고, 그 자리만큼 진행 상황 칸이 넓다(PC).
 await expect(summary.locator('thead th')).toHaveText(['사업영역','세부 과제','진행 상황 및 이후 계획']);
 await expect(summary.locator('.journal-weekly-owner')).toHaveCount(0);
 await expect(summary).not.toContainText('담당 팀원');
 // 늦게 온 자료마다 주간 정리를 통째로 다시 그린다(journal.js renderWeekly_) — 먼저 잡은 표는 떼어질 수 있으니(폭 0/0) 화면에 붙어 있는 표를 한 번에 잰다.
 if(width>760){const share=await page.evaluate(()=>{const t=document.querySelector('#journalRoot [data-journal-weekly="summary"] table');return t.querySelector('thead th:nth-child(3)').getBoundingClientRect().width/t.getBoundingClientRect().width;});expect(share).toBeGreaterThan(0.6);}
 expect(await summary.locator('tbody tr').evaluateAll(rows=>rows.map(r=>[r.dataset.journalArea,r.dataset.journalTask]))).toEqual([
  ['사업영역 가','세부 과제 가-1'],['사업영역 가','세부 과제 가-2'],['사업영역 나','세부 과제 나-1']]);
 await expect(summary.locator('th.journal-weekly-area')).toHaveText(['사업영역 가','사업영역 나']);
 await expect(summary.locator('th.journal-weekly-area').first()).toHaveAttribute('rowspan','2');
 // 한 세부 과제 칸 안: 2단 기록 먼저, 그 아래 사안(3단)은 "세부과제 › 사안: 내용".
 const a1=summary.locator('tr[data-journal-task="세부 과제 가-1"] .journal-weekly-progress li');
 await expect(a1).toHaveText(['10월 8일(목)가-1 목요일 기록','10월 7일(수)세부 과제 가-1 › 사안 가-1-ㄱ: 사안 수요일 기록']);
 // 트리 밖 프로젝트(가상 사업)는 표 아래 이름별로 남는다.
 await expect(summary.locator('[data-journal-weekly-others] [data-journal-org="가상 사업"] li')).toHaveText(['10월 6일(화)진행상황 업데이트']);
 // 회의·행사 결과는 회의 날짜 기준.
 await expect(weekly(page,'meetings').locator('li')).toHaveText(['10월 6일(화)14:00 가상 기자회견','10월 8일(목)10:00 운영위원회 3차']);
 // 4. 산하 조직 현황: 조직 순서(이름 있는 조직 → 미분류), 프로젝트 기록은 없다.
 await expect(weekly(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','나 지역 모임','미분류']);
 await expect(weekly(page,'orgs')).not.toContainText('진행상황 업데이트');
 // 5. 주요 일정: 다음 주 월요일부터 2주(10/12~10/25), 일 | 시간/내용/장소 | 참석자, 휴가는 표 아래 ※ 줄, 일기 표시 일정은 없다.
 const cal=weekly(page,'calendar');
 await expect(cal.locator('h5')).toHaveText('10월 12일(월) ~ 10월 25일(일)');
 // WEEKLY-일정정돈 A: 머리줄 없이 날짜별 묶음(날짜 칸 한 번), 칸 안은 시간 · 내용 · 장소(둘째 줄).
 await expect(cal.locator('thead')).toHaveCount(0);
 await expect(cal.locator('tbody th')).toHaveText(['10.13.(화)','10.14.(수)~10.15.(목)']);
 await expect.poll(()=>schedText(cal.locator('tbody .journal-weekly-what'))).toEqual(['10:30 / 가상 다음 주 회의 / 가상 회의실','종일 / 가상 수련회']);
 await expect(cal.locator('[data-journal-weekly-vacation]')).toHaveText('※ 휴가: 10/23(금) 연차');
 await expect(cal).not.toContainText('가상 개인 약속');await expect(cal).not.toContainText('가상 아스날 경기');await expect(cal).not.toContainText("'공공운수노조' 달력 일정만"); /* 늘 보이던 안내 한 줄 삭제(S48-33) */await expect(cal).not.toContainText('가상 생일 모임');await expect(cal).not.toContainText('일기 쓰는 날');await expect(cal).not.toContainText('가상 셋째 주 집회');
 // 참고 재료 묶음(한 줄·끝낸 할 일·…)은 화면에 없다(WEEKLY-주간정리다듬기 ④). 옮긴 노트·일기도 없다.
 await expect(weekly(page,'note-lines')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).not.toContainText('옮긴 합성 노트');
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).not.toContainText('JOURNAL_SECRET');
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).not.toContainText('다음 주 자료');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath(`weekly-tab-${width}.png`),fullPage:true});
 // [주간보고 초안 복사] (JOURNAL-복사버튼·JOURNAL-주간정리다듬기 ①, WEEKLY-한흐름확정 ②): 위 줄 버튼·위 상자는 없고, 5. 주요 일정 맨 아래
 // [확정하고 한글 파일 받기] 옆 ⋯ 안 [글로 복사]가 같은 글을 복사한다. 안내문 '화면에서 보기만 하고 저장하지 않아요'는 없다.
 await expect(page.locator('#journalRoot [data-journal-copy]')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).not.toContainText('저장하지 않아요');
 await expect(page.locator('#journalRoot [data-hwpx-start]')).toHaveCount(0);
 // WEEKLY-화면정돈 ④: 확정 칸은 5. 주요 일정 안이 아니라 본문 옆 칸(폰은 본문 아래).
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="calendar"] [data-weekly-flow-confirm]')).toHaveCount(0);
 const confirmRow=page.locator('#journalRoot [data-journal-weekly] > [data-weekly-flow-confirm]');
 // WEEKLY-아래칸파일만: 아래 칸은 파일 줄 둘 — 초안 [받기]·수정본 [업로드](수정본 전), 확정·⋯·글로 복사 없음.
 await expect(fileActs(confirmRow)).toHaveText(['다운로드','업로드']);
 await expect(confirmRow.locator('[data-hwpx-draft-get]')).toHaveAccessibleName('주간 보고 초안 한글 파일 다운로드');
 await expect(confirmRow.locator('[data-hwpx-confirm],[data-hwpx-copy],details.row-more')).toHaveCount(0);
 // [하루]로 돌아오면 날짜 줄·하루 카드 그대로.
 await openDayHome(page);
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeHidden();
 await expectJournalDay(page,'10월 6일 화요일');
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeEnabled();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// 이슈 3383(12/23): 홈이 기록함 업데이트·할 일을 다 읽기 전에 주간 보고로 갔다 오면, 떠날 때 들고 간 '읽는 중'이 그사이 도착한 값을 덮어 하루 카드에서 빠졌다(이 재료는 방문당 한 번만 읽는다).
// 답을 붙들어 그 차례를 고정한다: 홈을 떠난 뒤 주간 보고에서 도착 → 홈으로.
test('[주간 보고]에 있는 사이 도착한 업데이트·할 일은 홈으로 돌아와도 하루 카드에 있다 1280',async({page})=>{
 const f=await weeklyFixture(page,{width:1280});
 let open=()=>{},asked=0,answered=0;const held=new Promise(done=>{open=done;});
 const hold=async r=>{asked++;await held;await r.fallback();answered++;};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.get('kind')==='eq.basket',hold);
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',hold);
 await page.reload();await openJournal(page,1280);
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeEnabled();
 await expect.poll(()=>asked).toBeGreaterThan(1);
 await openWeekly(page);
 open();
 await expect(page.locator('#journalRoot')).not.toHaveAttribute('data-journal-refreshing',/.*/);
 await expect.poll(()=>answered).toBe(asked);
 await expect(weekly(page,'orgs').locator('[data-journal-org="가상 노동조합"] li')).not.toHaveCount(0); // 늦은 업데이트가 주간 보고에 도착했다
 await openDayHome(page);
 await expectJournalDay(page,'10월 6일 화요일');
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);
 await expect(group(page,'tasks').locator('.kptu-wait,[data-wait]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// 같은 차례에서 홈이 앞서 읽은 값을 보이며 새로 읽던 중이면(다시 열기) 옛 값이 새 값을 덮어 한 줄이 끝까지 모자랐다(CI에서 떨어진 모양 — 2줄이어야 하는데 1줄).
test('홈이 새로 읽는 사이 [주간 보고]에 다녀와도 새로 읽은 업데이트가 하루 카드에 있다 390',async({page})=>{
 const f=await weeklyFixture(page,{width:390});
 const later=f.more.links.splice(0); // 처음 읽을 때는 조직에 보낸 업데이트가 아직 없다
 await page.reload();await openJournal(page,390);
 await expect(group(page,'orgs').locator('li')).toHaveCount(1);
 await expect(page.locator('#journalRoot')).not.toHaveAttribute('data-journal-refreshing',/.*/);
 f.more.links.push(...later);
 let open=()=>{},asked=0;const held=new Promise(done=>{open=done;});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.get('kind')==='eq.basket',async r=>{asked++;await held;return r.fallback();});
 await page.locator('.mobile-tabs [data-view="home"]').click(); // 홈을 다시 누르면 보던 값을 둔 채 새로 읽는다
 await expect.poll(()=>asked).toBeGreaterThan(0);
 await openWeekly(page);
 open();
 await expect(weekly(page,'orgs').locator('[data-journal-org="가상 노동조합"] li')).not.toHaveCount(0); // 늦은 업데이트가 주간 보고에 도착했다
 await openDayHome(page);
 await expectJournalDay(page,'10월 6일 화요일');
 await expect(group(page,'orgs').locator('li')).toHaveCount(2);
 expect(f.errors).toEqual([]);
});

// JOURNAL-오늘한일업무개인: '오늘 한 일'은 업무·개인을 나눠 적지 않는다. [주간 정리]·[글로 복사]의 '한 줄'에는 서버 AI(work_scope)가 '뺄 줄'로
// 돌려준 개인 줄이 빠진다(화면은 주 월요일만 보냄). 가르지 못하면 '한 줄'을 넣지 않는다(애매하면 빼기 — tests/work-scope-model.test.mjs). 가짜 내용만.
test('[주간 정리] 한 줄: 개인 줄(미술 학원)은 빠지고 업무 줄만, 같은 줄이면 다시 묻지 않음',async({page})=>{
 const f=await weeklyFixture(page,{width:1280});
 f.rows.push({id:'k7',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-07',raw_text:'미술 학원 다녀 옴\n가상 교섭 준비',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 const asked=[];
 await page.route(SB+'/functions/v1/ai-assist',async r=>{
  const body=r.request().postDataJSON();if(body.kind!=='work_scope')return r.fallback();
  asked.push(body);
  return r.fulfill({json:{ok:true,kind:'work_scope',week_start:body.week_start,drop:[{day:'2026-10-07',text:'미술 학원 다녀 옴'}],personal:1,skipped:0}});
 });
 await openJournal(page,1280);await openWeekly(page);
 // 서버 AI 요청은 [주간 정리]를 그린 뒤 따로 간다. 먼저 그 요청이 간 것을 기다리고, 그 답으로 다시 그린 화면에서 개인 줄이 빠졌는지 본다
 // (요청 전 화면은 아직 '한 줄'이 없어 '미술 학원 없음'이 저절로 맞는다 — CI에서 요청 전에 지나간 적 있음).
 await expect.poll(()=>asked).toEqual([{kind:'work_scope',week_start:'2026-10-05'}]);
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).not.toContainText('미술 학원');
 // 다시 그려도 같은 줄이면 다시 묻지 않는다.
 await openDayHome(page);await openWeekly(page);
 expect(asked).toHaveLength(1);
 expect(f.errors).toEqual([]);
});

test('[주간 정리] 주 넘기기: 빈 주는 칸마다 빈 안내, [이번 주]로 돌아오면 다시 채워진다',async({page})=>{
 const f=await weeklyFixture(page,{width:1280});await openJournal(page,1280);
 await openWeekly(page);
 await expect(weekly(page,'summary').locator('tbody tr')).toHaveCount(3);
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 12일 ~ 18일'));
 await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toHaveText('주간 보고 · 10월 12일 월요일 ~ 10월 18일 일요일');
 // 탭은 주간 정리 그대로.
 await expect(page.locator('#journalRoot [data-journal-days]')).toBeHidden();
 await expect(weekly(page,'summary').locator('[data-journal-weekly-empty]')).toHaveText('없음');
 await expect(weekly(page,'summary').locator('table')).toHaveCount(0);
 await expect(weekly(page,'meetings').locator('[data-journal-weekly-empty]')).toHaveText('없음');
 await expect(weekly(page,'orgs').locator('[data-journal-weekly-empty]')).toHaveText('없음');
 await expect(weekly(page,'ask').locator('[data-journal-exec-empty][data-wait-empty]')).toHaveText('없음');
 // 참고 재료 묶음은 없다(WEEKLY-주간정리다듬기 ④).
 await expect(page.locator('#journalRoot [data-journal-weekly-quiet-notes]')).toHaveCount(0);
 // 5. 주요 일정은 그 주 다음 월요일부터 2주(10/19~11/1)로 다시 읽는다.
 await expect(weekly(page,'calendar').locator('h5')).toHaveText('10월 19일(월) ~ 11월 1일(일)');
 await expect(page.locator('#journalRoot [data-weekly-flow-top] .weekly-flow-top-text')).toContainText('10.19.(월)');
 await expect(weekly(page,'calendar').locator('tbody th')).toHaveText(['10.27.(화)']);
 await expect(weekly(page,'calendar').locator('[data-journal-weekly-vacation]')).toHaveText('※ 휴가: 10/23(금) 연차');
 await page.locator('#journalRoot [data-journal-prev]').click();await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'9월 28일 ~ 10월 4일'));
 await expect(weekly(page,'orgs').locator('[data-journal-org="미분류"] li')).toHaveText(['9월 29일(화)지난주 메모']);
 await page.locator('#journalRoot [data-journal-today]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 5일 ~ 11일'));
 await expect(weekly(page,'summary').locator('tbody tr')).toHaveCount(3);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('[주간 정리] 일부 읽기 실패: 못 읽은 칸만 안내·[다시 시도], 프로젝트 순서를 못 읽으면 이름별로 보인다',async({page})=>{
 const fail={},f=await weeklyFixture(page,{width:390,fail});
 // The reads fail from the journal on (the home and the calendar read projects and meetings at start-up).
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();await expect(page.locator('#calendarView')).toBeVisible();
 Object.assign(fail,{orgUpdates:true,meetings:true,upcoming:true});f.catalog.fail=true;
 await page.locator('.mobile-tabs [data-view="home"]').click();await expect(page.locator('#homeView')).toBeVisible();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText('10월 6일 화요일');
 await openWeekly(page);
 await expect(weekly(page,'orgs').locator('[data-journal-failed]')).toHaveText('조직 소식 일부를 불러오지 못했어요. 다시');
 // 바구니에서 온 조직 소식은 그대로 보인다.
 await expect(weekly(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','미분류']);
 await expect(weekly(page,'meetings').locator('[data-journal-failed]')).toHaveText('회의·활동 결과를 불러오지 못했어요. 다시');
 await expect(weekly(page,'summary')).toContainText('사업영역 순서를 불러오지 못해 사업영역 이름별로 보여요.');
 await expect(weekly(page,'summary').locator('table')).toHaveCount(0);
 await expect(weekly(page,'summary').locator('[data-journal-weekly-others] [data-journal-org]')).toHaveCount(5);
 // 2주 달력 읽기도 제 칸만 실패. 다른 칸은 그대로.
 await expect(weekly(page,'calendar').locator('[data-journal-failed]')).toHaveText('달력 일정을 불러오지 못했어요. 다시');
 f.heal('orgUpdates');f.catalog.fail=false;
 await weekly(page,'orgs').locator('[data-journal-weekly-retry]').click();
 await expect(weekly(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','나 지역 모임','미분류']);
 await expect(weekly(page,'orgs').locator('[data-journal-failed]')).toHaveCount(0);
 await weekly(page,'summary').locator('[data-journal-weekly-retry]').click();
 await expect(weekly(page,'summary').locator('tbody tr')).toHaveCount(3);
 f.heal('upcoming');
 await weekly(page,'calendar').locator('[data-journal-weekly-retry]').click();
 await expect(weekly(page,'calendar').locator('tbody th')).toHaveText(['10.13.(화)','10.14.(수)~10.15.(목)']);
 await expect(weekly(page,'meetings').locator('[data-journal-failed]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// UI-화면점검 ④: 업무일지 위 조작 줄 — [하루|주간 정리]·‹ ›·[이번 주]가 하나의 작은 버튼 기준(--ds-compact-*: 높이 32px·13px·500)을 쓴다.
for(const width of [390,1280])test(`업무일지 위 조작 줄: 버튼 높이·굵기·글자 크기가 하나의 작은 버튼 기준 ${width}`,async({page})=>{
 const f=await fixture(page,{width});
 await openJournal(page,width);
 const metrics=await page.evaluate(()=>{
  const token=n=>{const e=document.createElement('i');e.style.cssText=`display:block;height:var(${n})`;document.body.append(e);const v=e.getBoundingClientRect().height;e.remove();return v};
  const root=document.querySelector('#journalRoot'),pick=s=>[...root.querySelectorAll(s)].filter(b=>b.getBoundingClientRect().width>0).map(b=>{const seg=b.matches('[data-journal-mode]'),p=getComputedStyle(b.parentElement),r=(seg?b.parentElement:b).getBoundingClientRect(),c=getComputedStyle(b);/* UI-보기탭한모양(S52-17): [하루|주간 정리]는 공용 ⑤ — 보이는 알약 높이(누르는 범위 여백 제외), 고른 칸만 굵게 */return {name:(b.getAttribute('aria-label')||b.textContent).trim(),h:Math.round((r.height-(seg?parseFloat(p.paddingTop)+parseFloat(p.paddingBottom):0))*10)/10,size:c.fontSize,weight:Number(c.fontWeight),on:seg&&b.getAttribute('aria-pressed')==='true'}});
  return {compact:token('--ds-compact-height'),bar:pick('.journal-head [data-journal-prev],.journal-head [data-journal-next],.journal-head [data-journal-today]')};
 });
 // HOME-업무일지홈: 머리줄은 날짜 제목 · ‹ 날짜 줄 › · 이번 주 순서다(NAV-조직사업합침: 오른쪽 끝 [하루|주간 정리]는 없앰).
 expect(metrics.bar.map(b=>b.name)).toEqual(['이전 주','다음 주','이번 주']);
 for(const b of metrics.bar){expect(b.h,`${b.name} 높이`).toBe(metrics.compact);expect(b.size,`${b.name} 글자`).toBe('13px');expect(b.weight,`${b.name} 굵기`).toBe(b.on?600:500)}
 // JOURNAL-주간정리다듬기 ①: 위 줄 [주간보고 초안 복사]는 [하루]·[주간 정리] 모두 없다. [한글 파일 만들기] 옆 [복사]는 [주간 정리]에서만 보인다.
 await expect(page.locator('#journalRoot [data-journal-copy]')).toHaveCount(0);await expect(page.locator('#journalRoot [data-hwpx-copy]')).toBeHidden();
 await openWeeklyTab(page);
 await expect(page.locator('#journalRoot [data-journal-copy]')).toHaveCount(0);await expect(page.locator('#journalRoot [data-weekly-flow-confirm] [data-hwpx-draft-get]')).toBeVisible();await expect(page.locator('#journalRoot [data-hwpx-copy]')).toHaveCount(0); // WEEKLY-아래칸파일만: [글로 복사] 없음
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// WEEKLY-한글초안 2단계: [주간 정리] → [주간보고 한글 파일 만들기]. 지난주 팀 확정본(합성 .hwpx: 저장소 rhwp 빈 문서 → 가짜 양식 → 합성 글)을
// 자료실 "주간보고 확정본"(document-actions hwp-open) 또는 기기 파일에서 열고, 내 줄·내 담당 조직 줄만 수정할 칸으로 보이고, 이번 주 기록을 줄 옆에
// [붙이기]로 더한 뒤 .hwpx / HWP를 내려받고, [확정]하면 library-files로 자료실에 저장한다. 이름·조직은 모두 합성.
const TEAM_REPORT={
 title:'가상팀 주간보고', date:'2026년 9월 28일(월)',
 // WEEKLY-임원요청정리: 지난 날짜 줄(10.1.)과 관련 없는 줄(남의 모임)은 빠지고, 날짜가 안 지난 내 담당 조직 줄만 이번 주 요청 표로 온다.
 requests:[{day:'10.1.(목)',items:[{what:'10:00 / 가상 노동조합 행사 / 가상 장소',who:['가상 임원']}]},
  {day:'10.14.(수)',items:[{what:'10:00 / 가상 노동조합 결의대회 / 가상 광장',who:['가상 임원 갑','가상 임원 을']},{what:'15:00 / 남의 모임 행사 / 어딘가',who:['가상 임원']}]}],
 summary:[
  {area:['사업영역 가'],rows:[{task:['세부 과제 가-1'],progress:['- 지난주 가-1 진행'],owner:['가상 담당']},{task:['세부 과제 가-2'],progress:['- 남의 진행'],owner:['다른 담당']}]},
  {area:['사업영역 나'],rows:[{task:['세부 과제 나-1'],progress:['- 지난주 나-1 진행'],owner:['가상 담당']}]},
 ],
 orgs:[{org:['가상 노동조합'],status:['- 지난주 조직 소식']},{org:['다 바깥 모임'],status:['- 남의 조직 소식']}],
};
const teamHwpx=(extra={})=>{const blank=extractBlankTemplate(makeFakeReport(openHwpx(new Uint8Array(readFileSync(SAMPLE)),zlib)));return Buffer.from(packHwpx(buildReport(blank,{...TEAM_REPORT,...extra}).pkg,zlib));};
function multipartBody(request){
 const type=request.headers()['content-type']||'',boundary=type.split('boundary=')[1],raw=request.postDataBuffer(),parts={};
 for(const chunk of raw.toString('latin1').split('--'+boundary).slice(1,-1)){
  const [head,...rest]=chunk.split('\r\n\r\n'),body=rest.join('\r\n\r\n').replace(/\r\n$/,'');
  const name=/name="([^"]+)"/.exec(head)?.[1],file=/filename="([^"]*)"/.exec(head)?.[1];
  parts[name]=file!==undefined?{file:Buffer.from(file,'latin1').toString('utf8'),bytes:Buffer.from(body,'latin1')}:Buffer.from(body,'latin1').toString('utf8');
 }
 return parts;
}
async function hwpxFixture(page,options={}){
 const f=await weeklyFixture(page,options),sent={open:[],library:[],other:[],personal:[],inbox:[]},bytes=teamHwpx(options.team);
 // WEEKLY-환류학습 1: 자료실 '주간보고 개인본'(내가 올린 것). 없으면 [] — 그때는 지금처럼 팀 확정본이 바탕이다. files: 자료 id → 가짜 보고서(그 id로 열면 그 파일).
 const files=Object.fromEntries(Object.entries(options.files??{}).map(([id,report])=>[id,teamHwpx(report)]));
 const cors={'access-control-allow-origin':'*','access-control-expose-headers':'X-Web2-Hwp'};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',r=>r.request().method()==='GET'?r.fulfill({json:[{display_name:options.profileName??'가상 담당'}]}):r.fallback());
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations',r=>new URL(r.request().url()).searchParams.get('select')==='id,name,aliases,active'?r.fulfill({json:f.more.orgs.map(o=>({...o,aliases:[],active:o.active!==false}))}):r.fallback());
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_documents',r=>{const q=new URL(r.request().url()).searchParams;if(!q.has('category'))return r.fallback();if(q.get('category')==='in.("주간보고›개인 확정본","주간보고›개인본","주간보고 개인본")'){sent.personal.push(Object.fromEntries(q));return r.fulfill({json:(options.personal??[]).filter(d=>!q.has('document_date')||q.get('document_date')===`eq.${d.document_date}`)});}sent.other.push({category:q.get('category')});return r.fulfill({json:options.noConfirmed?[]:[{id:'doc-team',title:'가상 상집보고',file_name:'team.hwpx',created_at:at}]});});
 await page.route(SB+'/functions/v1/document-actions',r=>{
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:cors});
  const body=r.request().postDataJSON();
  // S48-49: [만들기] 뒤 요청함 전달(dev-inbox)은 따로 모은다. 기본 답은 '요청함 문서 설정 전'(not_ready).
  if(body?.action==='dev-inbox'){sent.inbox.push(body);return r.fulfill({headers:cors,json:options.devInbox??{ok:true,result:'not_ready'}});}
  sent.open.push(body);
  // S67-29: rawFiles = 자료 id → 바이트 그대로(상집 논의 요청에 붙인 합성 문서).
  const file=options.rawFiles?.[body.document_id]??files[body.document_id]??options.baseOverride?.bytes??bytes,fileName=file===bytes?'team.hwpx':`${body.document_id}.hwpx`;
  return r.fulfill({status:200,headers:{...cors,'content-type':'application/octet-stream','x-web2-hwp':encodeURIComponent(JSON.stringify({source:'library',file_name:fileName,format:'hwpx',size:file.length,revision:'rev-1',md5:'a'.repeat(32),can_overwrite:false,shared:false}))},body:file});
 });
 await page.route(SB+'/functions/v1/library-files',r=>{if(/^\{"action":"drive-auto"\}$/.test(r.request().postData()||''))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
const body=multipartBody(r.request());sent.library.push(body);return r.fulfill({headers:cors,json:{ok:true,document:{id:'doc-new',title:body.title}}});});
 // WEEKLY-기본HWP: [확정하고 한글 파일 받기]·[확정 없이 파일만 받기]는 만든 .hwpx를 숨은 칸막이 엔진(hwp-frame.js)으로 .hwp로 바꾼다.
 // 기본은 가짜 엔진(fakeEngine — 빨리·늘 같게), engine:'real' = 진짜 엔진(servePagesCors는 시험이 부른다), 'broken' = 엔진이 뜨지 않음(.hwpx로 받고 알림).
 if(options.engine!=='real')await page.route(u=>u.pathname.endsWith('/app/hwp-frame.js'),r=>r.fulfill({contentType:'text/javascript; charset=utf-8',body:fakeEngine(options.engine==='broken')}));
 // HOME-하루채우기 PR-C: 홈 [하루] 읽을 글·기록 제안(home_day_picks)은 [주간 정리]와 무관한 홈 배경 부탁이라 work_scope처럼 기본 가짜 서버로 넘긴다.
 await page.route(SB+'/functions/v1/ai-assist',r=>{if(['work_scope','home_day_picks','journal_memorable'].includes(r.request().postDataJSON()?.kind))return r.fallback();sent.other.push({ai:true,kind:r.request().postDataJSON()?.kind});return r.fulfill({status:500,json:{}});});
 return {...f,sent};
}
const hwpx=page=>page.locator('#journalRoot [data-journal-hwpx]');
// WEEKLY-아래칸파일만(22:41 확정 시안): 아래 칸 파일 줄 동작의 짧은 글자(그림 뺀 글자만) — 보이는 단추만, 줄 순서대로.
const fileActs=l=>l.locator('[data-weekly-file] button:visible :is(.weekly-file-act-t,.up-clip-t)');
// 가짜 한글 엔진: .hwp = OLE 머리 512바이트 + 넣은 .hwpx 그대로(시험이 fakeHwpInner로 내용을 다시 읽는다). broken이면 엔진이 뜨지 않는다.
const FAKE_HWP_HEAD=512;
const fakeEngine=broken=>`export const RHWP='./hwp-lab/rhwp-0.8.7/';
export async function createSandboxedEditor(){
 if(${broken})throw new Error('HWP 편집을 불러오지 못했어요.');
 let last=new Uint8Array(0);
 return {async loadFile(bytes){last=new Uint8Array(bytes);},
  async exportHwp(){const out=new Uint8Array(${FAKE_HWP_HEAD}+last.length);out.set([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);out.set(last,${FAKE_HWP_HEAD});return out;},
  async exportHwpx(){throw new Error('fake engine: no hwpx');},destroy(){}};
}`;
const fakeHwpInner=bytes=>{const b=new Uint8Array(bytes);expect([...b.subarray(0,4)]).toEqual([0xd0,0xcf,0x11,0xe0]);return b.subarray(FAKE_HWP_HEAD);};
const reportOfBytes=bytes=>{expect(validateHwpx(bytes,zlib).errors).toEqual([]);const pkg=openHwpx(bytes,zlib);return {pkg,report:readReport(pkg)};};
const savedHwpReport=async download=>reportOfBytes(fakeHwpInner(readFileSync(await download.path())));
// WEEKLY-한흐름확정 ②: 보고서 칸(그 주 draft 한 벌). label = '사업영역 가 › 세부 과제 가-1' 또는 조직 이름.
const flowCell=(page,label)=>page.locator('#journalRoot [data-flow-cell]').filter({has:page.locator('.weekly-flow-label',{hasText:new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}$`)})});
const cellLines=cell=>cell.locator('.weekly-flow-lines > li[data-flow-line] .weekly-flow-text');
const topLine=page=>page.locator('#journalRoot [data-weekly-flow-top]');
const confirmRow=page=>page.locator('#journalRoot [data-weekly-flow-confirm]');
// WEEKLY-아래칸파일만: 아래 칸 [주간보고 초안 받기] — 지금 화면 초안을 .hwp로 받는다(시험은 가짜 엔진 — 안의 .hwpx를 savedHwpReport로 읽음).
const draftGet=page=>page.locator('#journalRoot [data-hwpx-draft-get]').click();
// [주간 정리]를 열면 그 주 처음에는 바탕(자료실 최신 개인본, 없으면 팀 확정본)을 한 번 열어 칸을 만든다(위 상자·[시작] 없음).
async function openDraft(page){
 await expect(cellLines(flowCell(page,'사업영역 가 › 세부 과제 가-1'))).toHaveText(['- 지난주 가-1 진행']);
}
const savedReport=async download=>{const bytes=new Uint8Array(readFileSync(await download.path()));expect(validateHwpx(bytes,zlib).errors).toEqual([]);const pkg=openHwpx(bytes,zlib);return {pkg,report:readReport(pkg)};};

for(const width of [390,1280])test(`[주간 정리] 한 흐름: 바탕 → 내 칸 줄·[+ 추가](제안 없음) → [주간보고 초안 받기] 받기·개인본 저장(묻지 않음) → 다시 받으면 새 판 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 expect(f.sent.other.filter(x=>!x.ai)).toEqual([{category:'in.("주간보고›팀 확정본","주간보고›확정본","주간보고 확정본")'}]); // LIB-소분류: 옛 이름·새 소분류 이름 모두 찾음
 expect(f.sent.open).toEqual([{action:'hwp-open',document_id:'doc-team'}]);
 // 위 [주간보고 한글 파일 만들기] 상자는 없다(사용자 결정 ①). 맨 위 한 줄: ■ 일시 · 이름 · 바탕.
 await expect(page.locator('#journalRoot [data-hwpx-start]')).toHaveCount(0);
 await expect(topLine(page).locator('.weekly-flow-top-part')).toHaveText(['10.12.(월)','가상 담당','바탕 팀 확정본']); // WEEKLY-일정정돈 C
 // 내 줄 2개(다른 담당의 가-2 줄은 없음), 3. 투쟁 사업장은 흐름 안, 4. 내 담당 조직 전부(바탕 순서, 바탕에 없는 조직은 끝에 빈 칸 — 한흐름 ④).
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="summary"] .weekly-flow-label')).toHaveText(['사업영역 가 › 세부 과제 가-1','사업영역 나 › 세부 과제 나-1']);
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"] .weekly-flow-label')).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="sites"] h4')).toHaveText('3. 투쟁 사업장 현황');
 await expect(flowCell(page,'나 지역 모임').locator('[data-flow-empty]')).toHaveText('빈 칸');
 // WEEKLY-임원요청정리: 지난주 요청 줄 가운데 고른 1줄을 그 주 요청 표에 한 번 저장(carried_at).
 const ask=weekly(page,'ask');
 await expect(ask.locator('tbody tr')).toHaveCount(1);
 await expect(ask.locator('tbody tr [data-journal-exec-field="what"]')).toHaveValue('10:00 / 가상 노동조합 결의대회 / 가상 광장');
 await expect(ask.locator('[data-journal-exec-carried]')).toHaveText('지난주에서');
 // RECORD-한줄 B-5: 칸 아래 제안(기록·자료·AI 제안·[넣기]류)은 없다. 칸 [+ 추가] = 칸 끝에 한 줄 + 서버 쓰기 한 번(rows + picks).
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1');
 await expect(page.locator('#journalRoot [data-flow-suggest-item], #journalRoot [data-flow-suggest]')).toHaveCount(0);
 const before=f.exec.calls.filter(c=>c.method==='PATCH').length;
 await a1.getByRole('button',{name:'사업영역 가 › 세부 과제 가-1 칸에 줄 추가'}).click();
 await a1.locator('[data-flow-input]').fill('가-1 목요일 기록');await a1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가-1 목요일 기록']);
 expect(f.exec.calls.filter(c=>c.method==='PATCH').length).toBe(before+1);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 expect(row().draft.picks.items.map(x=>[x.act,x.kind])).toContainEqual(['add','line']);
 // 줄 ⋯ → [고치기]: 그 자리 한 줄 칸, Enter 저장.
 await pressMore(a1.locator('[data-flow-line="1"]'),'[data-flow-fix]');
 await a1.locator('[data-flow-input]').fill('- 가-1 목요일 기록(수정됨)');await a1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가-1 목요일 기록(수정됨)']);
 // WEEKLY-아래칸파일만: 짝 없는 기록(남의 줄 가-2)을 붙이던 '기록 제안'은 없앴다(사용자 '잘 안 씀') — 아래 칸에도 칸 위에도 없다.
 await expect(hwpx(page).locator('[data-hwpx-unmatched],[data-weekly-confirm-tab]')).toHaveCount(0);
 // 칸 [+ 추가]: 손으로 한 줄.
 const org=flowCell(page,'가상 노동조합');
 await org.getByRole('button',{name:'가상 노동조합 칸에 줄 추가'}).click();
 await org.locator('[data-flow-input]').fill('손으로 수정한 조직 소식');await org.getByRole('button',{name:'저장'}).click();
 await expect(cellLines(org)).toHaveText(['- 지난주 조직 소식','- 손으로 수정한 조직 소식']);
 // 5. 주요 일정 줄 ⋯ [고치기] → 그 줄 자리에서 제목 고침 → [저장].
 await expect(weekly(page,'calendar').locator('tbody tr')).toHaveCount(2);
 await editSchedule(page,'가상 다음 주 회의');
 await schedField(page,'title').fill('가상 노동조합 다음 주 점검 회의');
 await saveSchedule(page);
 // WEEKLY-아래칸파일만: 확정 단계 없음. [주간보고 초안 받기](글자 단추, 이 화면에 채운 단추 없음) = .hwp 받기 + 수정본이 없는 주면 자료실 그 주 개인본에
 // 묻지 않고 저장(처음 = 새 자료, 다음 주 바탕) + 고침 기록·환류 정리(weekly_review — 여기선 서버 500)를 저절로.
 expect(await page.locator('#journalRoot [data-journal-weekly-root] button.primary:visible').count()).toBe(0);
 await expect(confirmRow(page).locator('[data-hwpx-draft-get]')).toHaveClass(/\brow-act\b/);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(download.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwp');
 const {report}=await savedHwpReport(download);
 expect(report.summary[0].rows.map(r=>r.progress)).toEqual([['- 지난주 가-1 진행','- 가-1 목요일 기록(수정됨)'],[]]);
 expect(report.summary[1].rows[0].progress).toEqual(['- 지난주 나-1 진행']);
 expect(report.orgs.map(o=>[o.org,o.status])).toEqual([[['가상 노동조합'],['- 지난주 조직 소식','- 손으로 수정한 조직 소식']],[['나 지역 모임'],[]]]);
 expect(report.requests).toEqual([{day:'10.14.(수)',items:[{what:'10:00 / 가상 노동조합 결의대회 / 가상 광장',who:['가상 임원 갑','가상 임원 을']}]}]);
 expect(report.calendar[1]).toEqual({day:'10.13.(화)',items:[{what:'10:30 / 가상 노동조합 다음 주 점검 회의 / 가상 회의실',who:['가상 담당']}]});
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('다음 주 바탕으로 업무 자료에도 저장했어요');
 await expect(page.locator('.kptu-ask')).toHaveCount(0); // 묻지 않는다
 await expect.poll(()=>f.sent.library.length).toBe(1);
 const saved=f.sent.library[0];
 expect([saved.title,saved.category,saved.document_date,saved.file.file]).toEqual(['주간보고 20261012 가상담당','주간보고 개인본','2026-10-12','주간보고_20261012_가상담당.hwp']);
 expect([...saved.file.bytes.subarray(0,4)]).toEqual([0xd0,0xcf,0x11,0xe0]);
 await expect.poll(()=>row().draft.confirmed?.document_id).toBe('doc-new');
 await expect.poll(()=>!!row().draft.feedback).toBe(true);
 // 다시 받으면 묻지 않고 그 개인본을 새 판으로 교체(replace_document_id, 새 자료 안 만듦 — 사용자 결정 ②).
 const [again]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(again.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwp');
 await expect.poll(()=>f.sent.library.length).toBe(2);
 expect(Object.keys(f.sent.library[1]).sort()).toEqual(['file','replace_document_id']);
 expect([f.sent.library[1].replace_document_id,f.sent.library[1].file.file]).toEqual(['doc-new','주간보고_20261012_가상담당.hwp']);
 // AI 는 처음 초안(weekly_draft)·처음 판 뒤 환류 정리(weekly_review)만 저절로. 다시 받기는 새 동작이 10건 넘을 때만 → 이 주 1번.
 await expect.poll(()=>f.sent.other.filter(x=>x.kind==='weekly_review').length).toBe(1);
 await page.waitForTimeout(500);
 expect(f.sent.other.filter(x=>x.kind==='weekly_review')).toHaveLength(1);
 expect(f.sent.other.filter(x=>x.ai&&!['weekly_draft','weekly_review'].includes(x.kind))).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // 주가 바뀌면 바탕을 닫고 그 주 것으로 다시.
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(hwpx(page).locator('[data-weekly-checks]')).toBeHidden(); // 바탕을 닫으면 칸 위 '확인할 것'도 비움
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-한흐름확정 ④(요청 11/01 01:18): 4. 산하 조직 칸 순서 = 바탕(지난 개인본) 순서. 가나다순으로 다시 세우지 않고, 소식 없는 조직도 빈 칸으로 제자리,
// 바탕에 없는 내 담당 조직은 맨 끝 빈 칸. 확정해서 받은 한글 파일 4번 표도 같은 순서.
for(const width of [412,1280])test(`[주간 정리] 한흐름 ④: 4. 산하 조직 칸은 개인 확정본 순서 그대로·빈 칸 유지, 한글 파일도 같은 순서 ${width}`,async({page})=>{
 const personalReport={summary:[{area:['사업영역 가'],rows:[{task:['세부 과제 가-1'],progress:['- 지난주 가-1 진행'],owner:['가상 담당']}]}],
  orgs:[{org:['나 지역 모임'],status:[]},{org:['다 바깥 모임'],status:['- 남의 조직 소식']}]};
 const f=await hwpxFixture(page,{width,files:{'doc-mine':personalReport},personal:[{id:'doc-mine',title:'가상 개인 확정본',file_name:'mine.hwpx',document_date:'2026-10-05',created_at:'2026-10-02T08:00:00Z'}]});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 await expect(topLine(page).locator('.weekly-flow-top-base')).toHaveText(/^바탕 (\d+\.\d+\. )?개인 확정본$/);
 // 개인본 순서: 나 지역 모임(소식 없음 → 빈 칸, 제자리) → 바탕에 없던 가상 노동조합(끝, 빈 칸). 남의 조직(다 바깥 모임)은 없다.
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"] .weekly-flow-label')).toHaveText(['나 지역 모임','가상 노동조합']);
 await expect(flowCell(page,'나 지역 모임').locator('[data-flow-empty]')).toHaveText('빈 칸');
 await expect(flowCell(page,'가상 노동조합').locator('[data-flow-empty]')).toHaveText('빈 칸');
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>(row()?.draft?.proposed?.cells??[]).filter(c=>c.section==='orgs').map(c=>c.key),{timeout:15000}).toEqual(['나 지역 모임','가상 노동조합']);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.orgs.map(o=>o.org.join(''))).toEqual(['나 지역 모임','가상 노동조합']);
});

// WEEKLY-환류학습 1·2: 다음 주 바탕은 내가 올린 최신 '주간보고 개인본'(보고일 앞). 그보다 나중 팀 확정본에서 내 칸이 바뀐 곳은 칸 옆 작은
// '확정본에서 바뀜'(눌러 그 글 보기·[이 글로 바꾸기], 참고용). [확정]하면 처음 초안 ↔ 최종 줄 비교(남김·고침·뺌·더함)가 그 주 행 draft.feedback 에 남는다.
test('[주간 정리] 환류: 개인 확정본 바탕 + 칸 아래 확정본에서 바뀜 표시 + [주간보고 초안 받기] 수정 기록',async({page})=>{
 const personalReport={summary:[
  {area:['사업영역 가'],rows:[{task:['세부 과제 가-1'],progress:['- 내가 쓴 가-1 진행'],owner:['가상 담당']}]},
  {area:['사업영역 나'],rows:[{task:['세부 과제 나-1'],progress:['- 지난주 나-1 진행'],owner:['가상 담당']}]},
 ],orgs:[{org:['가상 노동조합'],status:['- 지난주 조직 소식']}]};
 const f=await hwpxFixture(page,{width:1280,files:{'doc-mine':personalReport},personal:[{id:'doc-mine',title:'가상 개인 확정본',file_name:'mine.hwpx',document_date:'2026-10-05',created_at:'2026-10-02T08:00:00Z'}]});
 await openJournal(page,1280);await openWeekly(page);
 // 그 주 처음 [주간 정리]를 열면 자료실 최신 개인본(보고일 앞)을 바탕으로 칸을 만든다(위 상자·[시작] 없음).
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1'),b1=flowCell(page,'사업영역 나 › 세부 과제 나-1');
 await expect(cellLines(a1)).toHaveText(['- 내가 쓴 가-1 진행']);
 await expect(topLine(page).locator('.weekly-flow-top-base')).toHaveText(/^바탕 (\d+\.\d+\. )?개인 확정본$/);
 expect(f.sent.personal[0]).toMatchObject({category:'in.("주간보고›개인 확정본","주간보고›개인본","주간보고 개인본")',workspace_id:'eq.w'});
 // 바탕(개인본)을 연 뒤 팀 확정본도 열어 내 칸을 견준다. 바뀐 칸(가-1)에만 칸 아래 작은 표시, 같은 칸(나-1)은 없음.
 await expect(a1.locator('[data-flow-team] summary')).toHaveText('팀 확정본에서 바뀜');
 await expect(b1.locator('[data-flow-team]')).toHaveCount(0);
 expect(f.sent.open.map(o=>o.document_id)).toEqual(['doc-mine','doc-team']);
 await a1.locator('[data-flow-team] summary').click();
 await expect(a1.locator('[data-flow-team] p')).toHaveText('- 지난주 가-1 진행');
 const before=f.exec.calls.filter(c=>c.method==='PATCH').length;
 await a1.getByRole('button',{name:'이 글로 바꾸기'}).click();
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행']);
 expect(f.exec.calls.filter(c=>c.method==='PATCH').length).toBe(before+1); // 누름 한 번 = 서버 쓰기 한 번
 await expect(a1.locator('[data-flow-team]')).toHaveCount(0); // 같아졌으니 표시도 없음
 await b1.getByRole('button',{name:'사업영역 나 › 세부 과제 나-1 칸에 줄 추가'}).click();
 await b1.locator('[data-flow-input]').fill('- 새로 쓴 나-1 줄');await b1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(b1)).toHaveText(['- 지난주 나-1 진행','- 새로 쓴 나-1 줄']);
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('다음 주 바탕으로 업무 자료에도 저장했어요');
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>row()?.draft?.feedback?.counts,{timeout:15000}).toEqual({kept:2,changed:1,dropped:0,added:1,proposed:3,final:4});
 const fb=row().draft.feedback;
 expect(fb.week).toBe('2026-10-05');
 expect(fb.changed).toEqual([{where:'요약 · 사업영역 가 › 세부 과제 가-1',before:'- 내가 쓴 가-1 진행',after:'- 지난주 가-1 진행'}]);
 expect(fb.added).toEqual([{where:'요약 · 사업영역 나 › 세부 과제 나-1',text:'- 새로 쓴 나-1 줄'}]);
 // 처음 초안(proposed)은 개인본 바탕 그대로 — 사람이 고치기 전 글.
 expect(row().draft.proposed.base).toEqual({from:'personal',document_id:'doc-mine'});
 expect(row().draft.proposed.cells.find(c=>c.key==='사업영역 가›세부 과제 가-1').lines).toEqual(['- 내가 쓴 가-1 진행']);
 expect(f.errors).toEqual([]);
});

// WEEKLY-환류전칸 ⑤(사용자 결정 ③): 확정 전이라도 이 주 동작 기록이 30건 넘게 모이고 마지막 정리에서 6시간이 지났으면 [주간 정리]를 열 때
// 환류 정리(weekly_review)를 한 번 부르고, 부른 시각을 그 주 picks.reviews 에 남긴다(주 3회 상한). 새 규칙 후보는 '주간보고 규칙·환류'에. 가짜 서버·가짜 글만.
for(const width of [412,1280])test(`[주간 정리] 확정 전 환류 정리: 동작 30건 넘으면 열 때 한 번 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 const items=Array.from({length:31},(_,i)=>({key:`material|summary:가|가짜${i}`,kind:'material',from:'record',cell:'summary:가',org:'',act:i%2?'drop':'take',text:`가짜 제안 ${i}`,at:`2026-10-06T01:${String(i).padStart(2,'0')}:00.000Z`}));
 f.exec.rows.push({id:'x0',workspace_id:'w',week_start:'2026-10-05',carried_at:null,updated_at:'2026-10-06T01:00:00Z',items:[],draft_saved_at:'2026-10-06T03:00:00.000Z',
  draft:{v:1,base:null,me:'',me_from:'',date:'',rows:[],titles:[],picks:{at:'2026-10-06T01:30:00.000Z',items,released:[]}}});
 const ai=[];
 await page.route(SB+'/functions/v1/ai-assist',async r=>{
  const body=r.request().postDataJSON();if(body.kind==='work_scope')return r.fallback();ai.push(body.kind);
  if(body.kind!=='weekly_review')return r.fulfill({status:500,json:{}});
  const row=f.exec.rows.find(x=>x.week_start===body.week_start),at='2026-10-06T04:00:00.000Z';
  row.draft={...row.draft,rules:{v:2,at,week:body.week_start,lines:[],candidates:[{text:'가상 실시간 규칙 후보'}],retired:[]}};row.draft_saved_at=at;
  return r.fulfill({json:{ok:true,kind:'weekly_review',week_start:body.week_start,saved:true,review:{at,candidates:['가상 실시간 규칙 후보'],suggestions:[]}}});
 });
 await openJournal(page,width);await openWeekly(page);
 // FIX-main시험(이슈 3270): 바탕 칸이 다 그려진 뒤 ⋯ 를 연다. 바탕이 늦게 그려지면 열린 메뉴가 화면 아래로 밀리고, 항목까지 스크롤하면 공용 규칙(바깥 스크롤 = 닫기)이 메뉴를 닫는다.
 await openDraft(page);
 const row=()=>f.exec.rows.find(x=>x.week_start==='2026-10-05');
 await expect.poll(()=>row().draft.picks.reviews?.length??0,{timeout:15000}).toBe(1);
 expect(ai.filter(k=>k==='weekly_review')).toHaveLength(1);
 // WEEKLY-아래칸파일만: 새 규칙 후보는 서버 그 주 행에 남는다(⋯ [배운 것 보기]는 없앰 — 묻지 않는다).
 await expect.poll(()=>(row().draft.rules?.candidates??[]).map(c=>c.text)).toEqual(['가상 실시간 규칙 후보']);
 await expect(page.locator('#journalRoot [data-hwpx-learn-show],#journalRoot [data-weekly-flow-confirm] details.row-more')).toHaveCount(0);
 // 다시 그려도(주 바꿈 없이) 한 번만 부른다.
 await page.waitForTimeout(500);
 expect(ai.filter(k=>k==='weekly_review')).toHaveLength(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

// WEEKLY-환류학습 3·6·4: 처음 연 주는 AI 초안(weekly_draft)이 손대지 않은 칸에 들어가고, 이미 이번 주 개인본을 올린 주에도 [학습 시험]이
// 저장 없이 AI 초안 ↔ 이번 주 개인본을 줄마다 견준다(이번 주 개인본 글은 AI에 보내지 않음). [확정] 뒤 환류 보고 한 장, 제안 [승인]은 그 주 행에,
// [주간 정리] 맨 아래 '주간보고 규칙·환류'에서 규칙을 지우고 개발 후보를 본다. 가짜 서버·가짜 글만.
test('[주간 정리] 환류: AI 초안 → [주간보고 초안 받기] 뒤 환류 정리는 묻지 않고 서버에만(학습 시험·환류 칸 없음)',async({page})=>{
 const weekReport={summary:[
  {area:['사업영역 가'],rows:[{task:['세부 과제 가-1'],progress:['- 지난주 가-1 진행','- 가-1 목요일 기록(완료)'],owner:['가상 담당']}]},
  {area:['사업영역 나'],rows:[{task:['세부 과제 나-1'],progress:['- 이번 주 개인 확정본에만 쓴 줄'],owner:['가상 담당']}]},
 ],orgs:[{org:['가상 노동조합'],status:['- 지난주 조직 소식']}]};
 const f=await hwpxFixture(page,{width:1280,files:{'doc-week':weekReport},personal:[{id:'doc-week',title:'가상 이번 주 개인 확정본',file_name:'doc-week.hwpx',document_date:'2026-10-12',created_at:'2026-10-09T08:00:00Z'}]});
 // S48-35: 2) 세부 내용 줄 고침·그대로 넣음은 원래 기록 열쇠(meeting:<uuid>)가 있는 회의만 — 진짜 모양의 id 회의 하나.
 f.more.meetings.push({id:'00000000-0000-4000-8000-0000000000b1',workspace_id:'w',title:'가상 정책 회의',series_name:'가상 정책 회의',round_no:2,meeting_at:'2026-10-07T01:00:00Z'});
 const ai=[];
 await page.route(SB+'/functions/v1/ai-assist',async r=>{
  const body=r.request().postDataJSON();if(body.kind==='work_scope')return r.fallback();ai.push(body);
  if(body.kind==='weekly_draft')return r.fulfill({json:{ok:true,kind:'weekly_draft',week_start:body.week_start,mode:body.mode,learned:{weeks:1,rules:2},
   cells:body.cells.map(c=>({ref:c.ref,lines:c.where.includes('가-1')?['- 지난주 가-1 진행','- 가-1 목요일 기록']:c.where.includes('나-1')?['- AI 나-1 줄']:c.lines}))}});
  if(body.kind==='weekly_review'){
   const row=f.exec.rows.find(x=>x.week_start===body.week_start),at='2026-10-09T09:00:00.000Z',review={at,candidates:['가상 규칙 후보'],suggestions:[{id:'s1',area:'input',text:'가상 개선 제안'}]};
   // WEEKLY-규칙합의: 규칙 칸은 확정(lines)·후보(candidates)·폐기(retired). 서버는 확정을 바꾸지 않고 후보만 더한다.
   row.draft={...row.draft,feedback:{...row.draft.feedback,review},rules:{v:2,at,week:body.week_start,lines:[{text:'가상 규칙 하나',from:'added'},{text:'가상 규칙 둘',from:'added'}],candidates:[{text:'가상 규칙 후보'}],retired:[]}};row.draft_saved_at='2026-10-09T09:00:00.000Z';
   return r.fulfill({json:{ok:true,kind:'weekly_review',week_start:body.week_start,saved:true,review}});
  }
  return r.fulfill({status:500,json:{}});
 });
 await openJournal(page,1280);await openWeekly(page);
 // 이번 주 개인본은 바탕이 아니다(보고일이 같음) → 팀 확정본이 바탕. 그 주 처음 열 때 한 번 AI 초안이 손대지 않은 칸에 들어간다.
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1'),b1=flowCell(page,'사업영역 나 › 세부 과제 나-1');
 await expect(cellLines(b1)).toHaveText(['- AI 나-1 줄']);
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가-1 목요일 기록']);
 await expect(topLine(page)).toContainText('바탕 팀 확정본');
 await expect(hwpx(page).locator('[data-hwpx-ai-draft]')).toContainText('AI 초안: 지난 1주 수정 기록·규칙 2줄을 보고 2칸을 수정해 썼어요');
 const draftAsk=ai.find(x=>x.kind==='weekly_draft');
 expect(draftAsk.mode).toBe('draft');
 expect(draftAsk.cells.find(c=>c.where.includes('가-1'))).toMatchObject({lines:['- 지난주 가-1 진행'],material:expect.arrayContaining([expect.stringContaining('가-1 목요일 기록')])});
 // WEEKLY-아래칸파일만: [학습 시험]·환류 보고 칸·⋯ [배운 것 보기]는 없앴다(사용자 '환류는 나한테 묻지 말고 알아서').
 await expect(page.locator('#journalRoot [data-hwpx-learn-test],#journalRoot [data-hwpx-learn-show],#journalRoot [data-hwpx-review]')).toHaveCount(0);
 await expect(cellLines(b1)).toHaveText(['- AI 나-1 줄']);
 // [주간보고 초안 받기] → 개인본 저장·고침 기록 → 환류 정리(weekly_review)를 묻지 않고 한 번. 결과는 서버 그 주 행에만(화면 칸 없음).
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const row=()=>f.exec.rows.find(x=>x.week_start==='2026-10-05');
 await expect.poll(()=>ai.filter(x=>x.kind==='weekly_review')).toEqual([{kind:'weekly_review',week_start:'2026-10-05'}]);
 await expect.poll(()=>row().draft.feedback?.review?.candidates).toEqual(['가상 규칙 후보']);
 expect(row().draft.proposed.ai).toBe(true);
 await expect(hwpx(page).locator('[data-learn-review],[data-weekly-confirm-tab]')).toHaveCount(0);
 // S48-43: 판이 정해질 때 1) 임원 배정 요청에서 손대지 않고 남은 '지난주에서' 줄은 '그대로 넣음'(carried take)으로 남는다.
 await expect.poll(()=>row().draft.picks.items.filter(i=>i.cell==='requests:ask').length).toBe(1);
 const reqTakes=row().draft.picks.items.filter(i=>i.cell==='requests:ask');
 expect(reqTakes[0]).toMatchObject({kind:'carried',act:'take'});
 expect(reqTakes[0].text).toContain('가상 노동조합 결의대회');
 // S48-35: 2) 세부 내용에서 고치지도 빼지도 않은 원래 기록 줄은 '그대로 넣음'(take, 원래 기록 = 제안)으로 남는다.
 const detailTakes=row().draft.picks.items.filter(i=>i.cell==='details');
 expect(detailTakes.map(i=>i.text)).toEqual(['10:00 가상 정책 회의 2차']);
 expect(detailTakes.every(i=>i.act==='take'&&i.kind==='material'&&i.from==='record')).toBe(true);
 expect(row().draft.feedback.counts).toEqual({kept:4,changed:0,dropped:0,added:0,proposed:4,final:4});
 expect(f.sent.inbox).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// JOURNAL-주간정리다듬기 ②: 프로필 이름과 확정본 표기가 다르면 확정본 표기를 쓴다(가상 이름). 확정본에서 못 찾으면 프로필 이름 그대로.
// WEEKLY-한흐름확정 ②: 이름은 맨 위 한 줄(어디서 온 이름인지는 그 이름의 title). WEEKLY-일정정돈 C2: 맨 위 ⋮(이름·일시 수정 등)는 없다 — 필요하면 한글 파일에서 고친다.
test('[주간 정리] 담당 팀원 칸 이름: 직전 확정본 표기 우선, 없으면 프로필 이름',async({page})=>{
 const f=await hwpxFixture(page,{width:1280,profileName:'가상 담당자'});
 await openJournal(page,1280);await openWeekly(page);
 await openDraft(page);
 const name=topLine(page).locator('[data-hwpx-me]');
 await expect(name).toHaveText('가상 담당');
 await expect(name).toHaveAttribute('data-hwpx-me','confirmed');
 await expect(name).toHaveAttribute('title','담당 팀원 칸 이름은 직전 주 확정본에 쓴 표기 그대로예요.');
 await expect(hwpx(page).locator('[data-hwpx-me-from]')).toHaveCount(0); // 확인할 일이 없으면 안내 줄 없음
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.summary.map(a=>a.rows.map(r=>r.owner))).toEqual([[['가상 담당'],[]],[['가상 담당']]]);
 // 5. 주요 일정 참석자 칸도 같은 이름.
 expect(report.calendar.find(d=>d.items.length).items[0].who).toEqual(['가상 담당']);
 // WEEKLY-일정정돈 C2(사용자 11/29 07:19 "이름 수정할 일 없음"): 맨 위 줄에는 ⋮·메뉴·고치는 칸이 없다(읽기만).
 await expect(topLine(page).locator('details.row-more, summary, button, input')).toHaveCount(0);
 await expect(page.locator('#journalRoot :is([data-hwpx-top-more],[data-hwpx-top-me],[data-hwpx-top-date],[data-hwpx-pick],[data-hwpx-restart],[data-hwpx-file])')).toHaveCount(0);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 정리] 담당 팀원 칸 이름: 확정본에서 표기를 못 찾으면 프로필 이름을 쓰고 알린다',async({page})=>{
 const f=await hwpxFixture(page,{width:390,profileName:'전혀 다른 사람'});
 await openJournal(page,390);await openWeekly(page);
 await expect(topLine(page).locator('[data-hwpx-me]')).toHaveText('전혀 다른 사람');
 await expect(hwpx(page).locator('[data-hwpx-me-from]')).toHaveText('직전 주 확정본에서 내 이름 표기를 찾지 못해 프로필 이름을 썼어요.');
 await expect(hwpx(page).locator('[data-hwpx-no-mine]')).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-내양식자유변형 ②·③(S62-28): 바탕 없는 백지의 [파일 올리기]는 바탕으로 열지 않고 항목·표 머리 칸만 읽어 확인·짝짓기 화면을 열고,
// [저장]하면 '내 양식'으로 저장한다(app_weekly_forms). [빈 양식에서 만들기]는 빈 양식에서 항목을 직접 추가.
test('[주간 보고] 자료실에 확정본이 없으면 백지 + [파일 업로드] — 읽은 양식 확인·짝짓기 → 내 양식 저장, 다른 팀 양식 글자 없음',async({page})=>{
 const f=await hwpxFixture(page,{width:1280,noConfirmed:true});
 const forms=[];let row=null;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_forms',r=>{const m=r.request().method();if(m==='GET')return r.fulfill({json:row?[row]:[]});const body=r.request().postDataJSON();forms.push({method:m,query:Object.fromEntries(new URL(r.request().url()).searchParams),body});row={id:'form-1',...(row??{}),...body,updated_at:'2026-11-16T00:00:0'+forms.length+'Z'};return r.fulfill({status:m==='POST'?201:200,json:[row]});});
 // HWP-노조서식분류 ②: 파일에서 읽은 양식을 저장하면 원본 한글 파일을 자료실 '노조 서식'에 한 번 올리고 그 자료 번호를 내 양식에 둔다.
 const uploads=[],catAdds=[],SRC='0b8f5a3e-1111-4222-8333-444455556666';
 await page.route(SB+'/rest/v1/rpc/app_document_category_add',r=>{catAdds.push(r.request().postDataJSON());return r.fulfill({json:{ok:true,categories:['교섭','투쟁','교육','선전','정책','회의','노조 서식','기타'],documents:0}});});
 await page.unroute(SB+'/functions/v1/library-files');
 await page.route(SB+'/functions/v1/library-files',r=>{if(/^\{"action":"drive-auto"\}$/.test(r.request().postData()||''))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
const body=multipartBody(r.request());uploads.push(body);return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{ok:true,document:{id:SRC,title:body.title}}});});
 await openJournal(page,1280);await openWeekly(page);
 // WEEKLY-내양식자유변형 핫픽스 ①(S62-23): 자료실에 바탕이 없으면 [주간 보고]는 백지 + 한 줄 [파일 올리기] — 다른 팀 양식(항목 이름·표 칸)은 하나도 안 보인다.
 const weekly=page.locator('#journalRoot [data-journal-weekly]').first();
 // WEEKLY-처음시작고르기(★A안): 내 양식도 없으면 첫 화면 = [파일 올리기] 한 줄 + 번호 4개(이름·순서 시안 그대로) + [이 모양으로 시작]. 옛 [빈 양식에서 만들기] 단추는 없다.
 const startBox=weekly.locator('[data-weekly-start]');
 await expect(startBox.locator('.journal-weekly-start-file')).toContainText('예전에 쓴 주간 보고 파일이 있나요?');
 await expect(startBox.locator('.journal-weekly-start-opt-head b')).toHaveText(['1. 간단형','2. 사업별 표','3. 조직별','4. 직접 만들기']);
 await expect(startBox.getByRole('checkbox',{name:/1\. 간단형/})).toBeChecked();
 await expect(startBox.locator('.journal-weekly-start-ask')).toHaveText('파일이 없으면, 어떤 모양으로 만들까요? (여러 개 선택해도 돼요)');
 await expect(weekly.getByRole('button',{name:'빈 양식에서 만들기'})).toHaveCount(0);
 // '주요 일정'은 이제 처음 고르기 1번(간단형)의 항목 이름(시안 #2732, 사용자 결정)이라 고르기 화면 밖에서만 본다.
 for(const word of ['요청사항','임원 배정','상집','투쟁 사업장','산하','요약','기본·영역·의제'])await expect(weekly).not.toContainText(word);
 expect(await weekly.evaluate(n=>{const c=n.cloneNode(true);c.querySelector('[data-weekly-start]')?.remove();return c.textContent;})).not.toContain('주요 일정');
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).not.toContainText('이 기기 안에서만');
 expect(f.sent.open).toEqual([]);
 const [chooser]=await Promise.all([page.waitForEvent('filechooser'),weekly.getByRole('button',{name:'파일 업로드'}).click()]);
 await chooser.setFiles({name:'my-form.hwpx',mimeType:'application/octet-stream',buffer:teamHwpx()});
 // 읽은 양식 확인·짝짓기(시안 ②): 아직 저장 안 함, 바탕도 열지 않음.
 const ed=weekly.locator('[data-own-form]');
 await expect(ed.locator('.journal-own-form-intro')).toHaveText(/^항목 \d+개와 표 \d+개를 읽었어요\. 항목마다 무엇으로 채울지 선택해 주세요\.$/);
 const rows=ed.locator('[data-own-form-row]');const n=await rows.count();expect(n).toBeGreaterThan(2);
 expect(forms).toEqual([]);expect(f.sent.open).toEqual([]);
 // 이름 수정 → 채울 기록 선택 → 칸 추가 → 빼기 → 아래로
 const first=rows.first(),id=await first.getAttribute('data-own-form-row');
 await first.locator('.journal-own-form-title').click();
 await first.locator('input').fill('1. 이번 주 활동');await first.locator('input').press('Enter');
 await expect(first.locator('.journal-own-form-title')).toHaveText('1. 이번 주 활동');
 await first.locator('select').selectOption('todo');
 await first.getByRole('button',{name:'+ 칸'}).click();
 await first.locator('input').fill('담당');await first.locator('input').press('Enter');
 await expect(first.locator('.ds-chip').last()).toHaveText('담당');
 await rows.nth(1).locator('[data-own-form-more]').click();await rows.nth(1).getByRole('button',{name:'빼기'}).click();
 await expect(rows).toHaveCount(n-1);
 await rows.first().locator('[data-own-form-more]').click();await rows.first().getByRole('button',{name:'아래로'}).click();
 await expect(rows.nth(1)).toHaveAttribute('data-own-form-row',id);
 await ed.getByRole('button',{name:'저장'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveText(/^내 양식 · .+ · 항목 \d+개 양식 수정$/);
 await expect(weekly.locator('[data-weekly-blank-note]')).toHaveText("내 양식으로 저장했어요. 원본 파일은 업무 자료 '노조 서식'에 두었어요.");
 await expect(weekly.locator('[data-weekly-blank]')).toHaveCount(1);await expect(weekly.locator('[data-weekly-start]')).toHaveCount(0);
 expect(uploads).toHaveLength(1);
 expect(uploads[0]).toMatchObject({category:'노조 서식',title:'my-form'});
 expect(catAdds).toEqual([{p_name:'노조 서식'}]);
 expect(forms.map(x=>x.method)).toEqual(['POST']);
 expect(Object.keys(forms[0].body).sort()).toEqual(['form','name','source_file_id','source_name','workspace_id']);
 expect(forms[0].body).toMatchObject({workspace_id:'w',source_name:'my-form.hwpx',source_file_id:SRC,form:{v:1}});
 const saved=forms[0].body.form.sections;expect(saved.length).toBe(n-1);
 expect(saved[1]).toMatchObject({id,title:'1. 이번 주 활동',fill:'todo'});expect(saved[1].columns.at(-1)).toBe('담당');
 for(const s of saved)expect(Object.keys(s).sort()).toEqual(['columns','fill','id','level','title']);
 // 본문 글(보고 내용)은 저장하지 않는다 — 양식 글자만.
 expect(JSON.stringify(forms[0].body)).not.toContain('지난주 가-1 진행');
 // [양식 수정] → 이름 수정 → 저장: 읽은 판 조건 PATCH(작업공간은 보내지 않음).
 await weekly.getByRole('button',{name:'양식 수정'}).click();
 await expect(ed.getByRole('button',{name:'저장'})).toBeDisabled();
 await ed.locator('[data-own-form-row]').first().locator('select').selectOption('meeting');
 await ed.getByRole('button',{name:'저장'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toBeVisible();
 expect(forms[1]).toMatchObject({method:'PATCH',query:{workspace_id:'eq.w',id:'eq.form-1',updated_at:'eq.2026-11-16T00:00:01Z'}});
 expect(forms[1].body.workspace_id).toBeUndefined();
 expect(forms[1].body.source_file_id).toBeUndefined();expect(uploads).toHaveLength(1);
 // 한글이 아닌 파일: 열지 않고 한 줄.
 await weekly.locator('[data-weekly-blank-file]').setInputFiles({name:'note.txt',mimeType:'text/plain',buffer:Buffer.from('x')});
 await expect(weekly.locator('[data-weekly-blank-note]')).toHaveText('HWP(.hwp) 또는 한글 파일(.hwpx)만 선택할 수 있어요.');
 expect(forms.length).toBe(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('[주간 보고] 처음 고르기 [4. 직접 만들기]: 빈 양식에서 항목을 직접 추가하고 저장, 항목이 없으면 저장 못 함',async({page})=>{
 const f=await hwpxFixture(page,{width:412,noConfirmed:true});
 const forms=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_forms',r=>{const m=r.request().method();if(m==='GET')return r.fulfill({json:[]});const body=r.request().postDataJSON();forms.push(body);return r.fulfill({status:201,json:[{id:'form-1',...body,updated_at:'2026-11-16T00:00:01Z'}]});});
 await openJournal(page,412);await openWeekly(page);
 const weekly=page.locator('#journalRoot [data-journal-weekly]').first();
 // WEEKLY-처음시작여러개: 4 직접 만들기는 혼자만 — 4를 고르면 1~3이 풀리고, 1~3 중 하나를 고르면 4가 풀린다.
 await weekly.getByRole('checkbox',{name:/2\. 사업별 표/}).check();
 await weekly.getByRole('checkbox',{name:/4\. 직접 만들기/}).check();
 for(const n of [/1\. 간단형/,/2\. 사업별 표/,/3\. 조직별/])await expect(weekly.getByRole('checkbox',{name:n})).not.toBeChecked();
 await weekly.getByRole('checkbox',{name:/3\. 조직별/}).check();
 await expect(weekly.getByRole('checkbox',{name:/4\. 직접 만들기/})).not.toBeChecked();
 await weekly.getByRole('checkbox',{name:/4\. 직접 만들기/}).check();
 await expect(weekly.getByRole('checkbox',{name:/3\. 조직별/})).not.toBeChecked();
 await weekly.getByRole('button',{name:'이 모양으로 시작'}).click();
 const ed=weekly.locator('[data-own-form]');
 await expect(ed.locator('.journal-own-form-intro')).toHaveText('[+ 항목 추가]로 항목을 만들어 주세요.');
 await expect(ed.getByRole('button',{name:'저장'})).toBeDisabled();
 await ed.getByRole('button',{name:'+ 항목 추가'}).click();
 await ed.locator('input').fill('주요 활동');await ed.locator('input').press('Enter');
 await ed.locator('select').selectOption('biz');
 await ed.getByRole('button',{name:'+ 항목 추가'}).click();
 await ed.locator('input').fill('다음 일정');await ed.locator('input').press('Enter');
 // ⠿ 끌어서 순서: 둘째 항목을 첫째 위로(손가락·마우스 같은 pointer 사건)
 const rows=ed.locator('[data-own-form-row]'),grip=rows.nth(1).locator('[data-own-form-grip]'),top=await rows.first().boundingBox(),g=await grip.boundingBox();
 await page.mouse.move(g.x+g.width/2,g.y+g.height/2);await page.mouse.down();
 await page.mouse.move(g.x+g.width/2,top.y+4,{steps:5});await page.mouse.up();
 await expect(rows.locator('.journal-own-form-title')).toHaveText(['다음 일정','주요 활동']);
 await ed.getByRole('button',{name:'저장'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveText('내 양식 · 내 주간 보고 양식 · 항목 2개 양식 수정');
 expect(forms).toEqual([{workspace_id:'w',name:'내 주간 보고 양식',source_name:null,form:{v:1,sections:[{id:'s2',title:'다음 일정',level:1,columns:[],fill:'blank'},{id:'s1',title:'주요 활동',level:1,columns:[],fill:'biz'}]}}]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-처음시작고르기(시안 #2732 ★A안, 사용자 11/17 "ㅇ"): 처음 사람 → 2번 → [양식 수정] 한 번 거쳐 [저장] → '내 양식' 줄 + ⋯ [다른 모양 선택]으로 다시 열기.
// WEEKLY-처음시작여러개(사용자 11/17 16:04): 2·3번을 함께 고르면 항목을 번호 순서대로 이어 붙인 모양, 0개면 시작 못 함.
for(const width of [412,880,1440])test(`[주간 보고] 처음 고르기 2·3번 함께 → 양식 수정 → 저장 → ⋯ 다른 모양 선택 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width,noConfirmed:true});
 const forms=[];let row=null;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_forms',r=>{const m=r.request().method();if(m==='GET')return r.fulfill({json:row?[row]:[]});const body=r.request().postDataJSON();forms.push({method:m,body});row={id:'form-1',...(row??{}),...body,updated_at:'2026-11-17T00:00:0'+forms.length+'Z'};return r.fulfill({status:m==='POST'?201:200,json:[row]});});
 await openJournal(page,width);await openWeekly(page);
 const weekly=page.locator('#journalRoot [data-journal-weekly]').first(),startBox=weekly.locator('[data-weekly-start]');
 await expect(startBox.locator('[data-weekly-start-opt]')).toHaveCount(4);
 // 미리보기: 노란 칸(자동으로 채움)과 (직접) 칸이 함께 보인다.
 await expect(startBox.locator('[data-weekly-start-opt="biz"] th')).toHaveText(['사업명','진행','계획']);
 await expect(startBox.locator('[data-weekly-start-opt="biz"] td.is-own').first()).toHaveText('(직접)');
 const go=startBox.getByRole('button',{name:'이 모양으로 시작'});
 // 아무것도 안 고르면 시작 못 함(기본 1번을 풀면).
 await startBox.getByRole('checkbox',{name:/1\. 간단형/}).uncheck();
 await expect(go).toBeDisabled();await expect(startBox.locator('.is-on')).toHaveCount(0);
 await startBox.getByRole('checkbox',{name:/3\. 조직별/}).check();
 await startBox.getByRole('checkbox',{name:/2\. 사업별 표/}).check();
 await expect(go).toBeEnabled();
 await expect(startBox.locator('[data-weekly-start-opt].is-on')).toHaveCount(2);
 await expect(startBox.locator('[data-weekly-start-opt="biz"]')).toHaveClass(/is-on/);await expect(startBox.locator('[data-weekly-start-opt="org"]')).toHaveClass(/is-on/);
 if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/start-${width}.png`,fullPage:true});
 await go.click();
 // 바로 저장하지 않고 [양식 수정] 화면을 그 모양으로 연다 — 고른 순서와 상관없이 번호 순서(2→3).
 const ed=weekly.locator('[data-own-form]');
 await expect(ed.locator('.journal-own-form-title')).toHaveText(['사업별 진행','조직별 상황']);
 await expect(ed.locator('.ds-chip')).toHaveText(['사업명','진행','계획','조직','날짜','상황']);
 await expect(ed.locator('select').first()).toHaveValue('biz');await expect(ed.locator('select').nth(1)).toHaveValue('org');
 await expect(startBox).toHaveCount(0);expect(forms).toEqual([]);
 if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/editor-${width}.png`,fullPage:true});
 await ed.getByRole('button',{name:'저장'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveText('내 양식 · 사업별 표 · 조직별 · 항목 2개 양식 수정');
 expect(forms).toEqual([{method:'POST',body:{workspace_id:'w',name:'사업별 표 · 조직별',source_name:null,form:{v:1,sections:[{id:'s1',title:'사업별 진행',level:1,columns:['사업명','진행','계획'],fill:'biz'},{id:'s2',title:'조직별 상황',level:1,columns:['조직','날짜','상황'],fill:'org'}]}}}]);
 await expect(startBox).toHaveCount(0);
 // 저장한 줄 [다른 모양 선택](MNU2: 항목 1개짜리 ⋯ 없이 줄 끝 단추): 고르기 화면을 다시 열고(취소 있음), 3번으로 바꾸면 [양식 수정] → [저장]은 읽은 판 조건 PATCH.
 if(process.env.SHOT_DIR)await page.screenshot({path:`${process.env.SHOT_DIR}/saved-${width}.png`});
 await weekly.getByRole('button',{name:'다른 모양 선택'}).click();
 await expect(startBox).toHaveCount(1);await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveCount(0);
 await startBox.getByRole('button',{name:'취소'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toBeVisible();await expect(startBox).toHaveCount(0);
 await weekly.getByRole('button',{name:'다른 모양 선택'}).click();
 // 다시 열면 지난번 고른 2·3번이 켜져 있다. 2번을 풀어 3번만.
 await expect(startBox.getByRole('checkbox',{name:/2\. 사업별 표/})).toBeChecked();await expect(startBox.getByRole('checkbox',{name:/3\. 조직별/})).toBeChecked();
 await startBox.getByRole('checkbox',{name:/2\. 사업별 표/}).uncheck();await startBox.getByRole('button',{name:'이 모양으로 시작'}).click();
 await expect(ed.locator('.ds-chip')).toHaveText(['조직','날짜','상황']);
 await ed.getByRole('button',{name:'저장'}).click();
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveText('내 양식 · 조직별 · 항목 1개 양식 수정');
 expect(forms[1]).toMatchObject({method:'PATCH',body:{name:'조직별',source_name:null,source_file_id:null,form:{v:1,sections:[{id:'s1',title:'조직별 상황',columns:['조직','날짜','상황'],fill:'org'}]}}});
 expect(forms[1].body.workspace_id).toBeUndefined();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

test('[주간 정리] 한글 파일: [주간보고 초안 받기](.hwp)·자료실 HWP 바탕은 칸막이 편집기 엔진으로 바꾼다',async({page})=>{
 test.setTimeout(150000);
 await servePagesCors(page);
 const baseOverride={};
 const f=await hwpxFixture(page,{width:1280,engine:'real',baseOverride});
 await openJournal(page,1280);await openWeekly(page);
 await expect(cellLines(flowCell(page,'사업영역 가 › 세부 과제 가-1'))).toHaveText(['- 지난주 가-1 진행']);
 // WEEKLY-일정정돈 C2: 기기 파일을 바탕으로 고르는 길(맨 위 ⋯ [바탕 바꾸기(기기 파일)])은 없다.
 await expect(page.locator('#journalRoot :is([data-hwpx-file],[data-hwpx-pick])')).toHaveCount(0);
 await expect(topLine(page).locator('[data-hwpx-me]')).toHaveText('가상 담당');
 // [주간보고 초안 받기](WEEKLY-기본HWP: .hwp): 같은 엔진이 HWP 5로 저장(OLE 머리). 자료실 그 주 개인본도 같은 .hwp(묻지 않음, WEEKLY-아래칸파일만).
 await expect(page.locator('#journalRoot [data-hwpx-hwp],#journalRoot [data-hwpx-build]')).toHaveCount(0); // .hwpx로 받기 없음
 const [hwp]=await Promise.all([page.waitForEvent('download',{timeout:90000}),draftGet(page)]);
 expect(hwp.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwp');
 const hwpBytes=readFileSync(await hwp.path());
 expect([...hwpBytes.subarray(0,4)]).toEqual([0xd0,0xcf,0x11,0xe0]);
 await expect(hwpx(page).locator('[data-hwpx-status]')).toHaveText('"주간보고_20261012_가상담당.hwp"을(를) 다운로드했어요. 다음 주 바탕으로 업무 자료에도 저장했어요.');
 await expect.poll(()=>f.sent.library.length).toBe(1);
 expect([f.sent.library[0].file.file,[...f.sent.library[0].file.bytes.subarray(0,4)]]).toEqual(['주간보고_20261012_가상담당.hwp',[0xd0,0xcf,0x11,0xe0]]);
 // 새로고침 전에 '그 주 개인본 = doc-new'가 서버(그 주 행 draft.confirmed)에 닿을 때까지 기다린다. 앱은 안내 글을 먼저 바꾸고
 // 그 주 행 저장(PATCH)은 뒤따라 보내므로, 기다리지 않고 새로고침하면 저장이 끊겨 다시 받기가 새 자료로 저장되고(replace_document_id 없음) 흔들렸다.
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.confirmed?.document_id,{timeout:15000}).toBe('doc-new');
 // 자료실 바탕이 HWP(.hwp)면: 새로 연 화면에서 [초안 받기]가 바탕을 열며 엔진으로 .hwpx로 바꾼 뒤 같은 칸(칸 줄은 그 주 draft 그대로).
 baseOverride.bytes=hwpBytes;
 const opened=f.sent.open.length;
 await page.reload();await openJournal(page,1280);await openWeekly(page);
 await expect(cellLines(flowCell(page,'사업영역 가 › 세부 과제 가-1'))).toHaveText(['- 지난주 가-1 진행']);
 const st=hwpx(page).locator('[data-hwpx-status]');
 // 다시 받으면 진짜 엔진 .hwp, 자료실 개인본은 새 판으로 교체(새 자료 안 만듦).
 const [again]=await Promise.all([page.waitForEvent('download',{timeout:120000}),draftGet(page)]);
 expect(f.sent.open.length).toBeGreaterThan(opened); // 바탕(HWP)을 다시 열었다
 await expect(st).not.toHaveAttribute('data-kind','error');
 expect(again.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwp');
 expect([...readFileSync(await again.path()).subarray(0,4)]).toEqual([0xd0,0xcf,0x11,0xe0]);
 await expect.poll(()=>f.sent.library.length).toBe(2);
 expect(f.sent.library[1].replace_document_id).toBe('doc-new');
 await expect(hwpx(page).locator('[data-hwpx-status]')).not.toContainText('.hwpx로 받았어요');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-내양식자유변형 ④-2(S62-28b, 시안 ③): 내 양식이 있으면 백지 아래에 내 양식 그대로 그 주 초안 — 노란 칸 = 이번 주 기록에서 채운 곳,
// 칸을 눌러 수정하면 고친 항목만 app_weekly_own_drafts에 읽은 판 조건으로 저장. 지난주 고친 글은 '지난주 글 그대로' 항목에.
const OWN_FORM_ROW={id:'form-1',name:'가상 주간 보고',source_name:null,source_file_id:null,updated_at:'2026-10-01T00:00:00Z',form:{v:1,sections:[
 {id:'s1',title:'1. 이번 주 활동',level:1,columns:[],fill:'org'},
 {id:'s2',title:'2. 주요 일정',level:1,columns:['날짜','내용','장소'],fill:'schedule'},
 {id:'s3',title:'3. 기타',level:1,columns:[],fill:'last_week'},
 {id:'s4',title:'4. 메모',level:1,columns:['구분','내용'],fill:'blank'}]}};
async function ownDraftFixture(page,{width,calendarGate=null}={}){
 const f=await hwpxFixture(page,{width,noConfirmed:true});
 const drafts=[],state={row:null,conflict:false,reads:[]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_forms',r=>r.request().method()==='GET'?r.fulfill({json:[OWN_FORM_ROW]}):r.fallback());
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_own_drafts',r=>{
  const m=r.request().method(),query=Object.fromEntries(new URL(r.request().url()).searchParams);
  const last={id:'d-last',week_start:'2026-09-28',sections:[{id:'s3',lines:['- 지난주에 쓴 가상 줄'],rows:null}],updated_at:'2026-10-02T00:00:00Z'};
  if(m==='GET'){state.reads.push(query);return r.fulfill({json:[last,...(state.row?[state.row]:[])]});}
  const body=r.request().postDataJSON();drafts.push({method:m,query,body});
  if(m==='PATCH'&&state.conflict){state.row={...state.row,sections:[{id:'s1',lines:['- 다른 기기에서 쓴 줄'],rows:null}],updated_at:'2026-10-05T09:00:00Z'};return r.fulfill({json:[]});}
  state.row={id:'d-1',week_start:'2026-10-05',...(state.row??{}),...body,updated_at:'2026-10-05T00:00:0'+drafts.length+'Z'};
  return r.fulfill({status:m==='POST'?201:200,json:[state.row]});
 });
 if(calendarGate)await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',async r=>{await calendarGate;return r.fallback();});
 return {...f,drafts,state};
}
const ownSection=(page,id)=>page.locator(`#journalRoot [data-own-draft] [data-own-draft-section="${id}"]`);
for(const width of [412,880,1280])test(`[주간 보고] 내 양식이 있으면 그 모양 그대로 그 주 초안 — 노란 칸·칸 눌러 수정·지난주 글 ${width}`,async({page})=>{
 const f=await ownDraftFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 const weekly=page.locator('#journalRoot [data-journal-weekly]').first(),draft=weekly.locator('[data-own-draft]');
 await expect(weekly.locator('[data-weekly-own-form-saved]')).toHaveText('내 양식 · 가상 주간 보고 · 항목 4개 양식 수정');
 await expect(weekly.locator('[data-weekly-start]')).toHaveCount(0); // 내 양식이 있으면 처음 고르기 화면은 안 나온다
 await expect(draft.locator('.journal-own-draft-title')).toHaveText(['1. 이번 주 활동','2. 주요 일정','3. 기타','4. 메모']);
 await expect(draft.locator('.journal-own-draft-help')).toHaveText('노란 칸 = 이번 주 기록에서 채운 곳 · 칸을 눌러 수정');
 expect(f.state.reads[0]).toMatchObject({workspace_id:'eq.w',week_start:'in.(2026-09-28,2026-10-05)'});
 // 1. 조직 보고 → 노란 칸 줄 목록, 3. 지난주 글 그대로 → 지난주 고친 글(노란 칸 아님), 4. 빈칸 표 → 머리 칸만
 const s1=ownSection(page,'s1').locator('.journal-own-draft-cell');
 await expect(s1).toHaveClass(/is-filled/);await expect(s1.locator('.journal-own-draft-line').first()).toHaveText(/^- \d+\/\d+ /);
 await expect(ownSection(page,'s3').locator('.journal-own-draft-cell')).toHaveText('- 지난주에 쓴 가상 줄');
 await expect(ownSection(page,'s3').locator('.journal-own-draft-cell')).not.toHaveClass(/is-filled/);
 await expect(ownSection(page,'s4').locator('th')).toHaveText(['구분','내용']);await expect(ownSection(page,'s4').locator('tbody tr')).toHaveCount(0);
 await expect(ownSection(page,'s2').locator('th')).toHaveText(['날짜','내용','장소']);
 // 다른 팀 양식 글자 없음
 for(const word of ['요청사항','임원 배정','상집','투쟁 사업장','기본·영역·의제'])await expect(weekly).not.toContainText(word);
 if(process.env.OWN_DRAFT_SHOT)await page.screenshot({path:`docs/design/screens/s62-28/own-draft-${width}.png`,fullPage:true});
 // 1. 항목 눌러 수정 → 처음 넣기(POST), 고친 항목만, 글만
 await s1.click();
 const area=ownSection(page,'s1').locator('textarea');await area.fill('- 가상으로 고친 줄\n- 둘째 줄');await area.blur();
 await expect(draft.locator('[data-own-draft-note]')).toHaveText('저장했어요.');
 expect(f.drafts[0]).toMatchObject({method:'POST',body:{workspace_id:'w',week_start:'2026-10-05',sections:[{id:'s1',lines:['- 가상으로 고친 줄','- 둘째 줄'],rows:null}]}});
 expect(Object.keys(f.drafts[0].body).sort()).toEqual(['sections','week_start','workspace_id']);
 await expect(ownSection(page,'s1').locator('.journal-own-draft-line')).toHaveText(['- 가상으로 고친 줄','- 둘째 줄']);
 await expect(ownSection(page,'s1').locator('.journal-own-draft-cell')).not.toHaveClass(/is-filled/);
 // 4. [+ 줄] → 칸 하나 쓰기 → 읽은 판 조건 고치기(PATCH, 작업공간·주는 보내지 않음)
 await ownSection(page,'s4').getByRole('button',{name:'4. 메모 줄 추가'}).click();
 const cell=ownSection(page,'s4').locator('input');await cell.fill('가상 구분');await cell.press('Enter');
 await expect(ownSection(page,'s4').locator('tbody tr')).toHaveCount(1);
 await expect(ownSection(page,'s4').locator('tbody td').first()).toHaveText('가상 구분');
 expect(f.drafts[1]).toMatchObject({method:'PATCH',query:{workspace_id:'eq.w',id:'eq.d-1',updated_at:'eq.2026-10-05T00:00:01Z'},body:{sections:[{id:'s1'},{id:'s4',lines:null,rows:[['가상 구분','']]}]}});
 expect(Object.keys(f.drafts[1].body)).toEqual(['sections']);
 // Escape는 고치지 않음
 await ownSection(page,'s4').locator('tbody td').nth(1).locator('button').click();
 await ownSection(page,'s4').locator('input').fill('버릴 글');await ownSection(page,'s4').locator('input').press('Escape');
 await expect(ownSection(page,'s4').locator('tbody td').nth(1)).toHaveText('');expect(f.drafts.length).toBe(2);
 // 그사이 다른 기기가 고쳤으면: 0행 → 다시 읽은 서버 글 + 한 줄
 f.state.conflict=true;
 await ownSection(page,'s4').locator('tbody td').nth(1).locator('button').click();
 await ownSection(page,'s4').locator('input').fill('늦은 글');await ownSection(page,'s4').locator('input').press('Enter');
 await expect(draft.locator('[data-own-draft-note]')).toHaveText('다른 기기에서 먼저 수정했어요. 새로 불러온 글을 확인해 주세요.');
 await expect(ownSection(page,'s1').locator('.journal-own-draft-line')).toHaveText(['- 다른 기기에서 쓴 줄']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 보고] 내 양식 초안: 일정이 늦게 오면 그 항목만 다시 그리고, 고치는 중인 항목은 그대로',async({page})=>{
 let open;const gate=new Promise(r=>{open=r;});
 const f=await ownDraftFixture(page,{width:412,calendarGate:gate});
 await openJournal(page,412);await openWeekly(page);
 const s1=ownSection(page,'s1'),s2=ownSection(page,'s2');
 await expect(s1.locator('.journal-own-draft-cell')).toHaveClass(/is-filled/);
 await expect(s2.locator('[data-wait]')).toHaveCount(1);
 await s1.locator('.journal-own-draft-cell').click();await s1.locator('textarea').fill('- 고치는 중');
 await s1.evaluate(n=>{n.dataset.mark='kept';});
 open();
 await expect(s2.locator('th')).toHaveText(['날짜','내용','장소']);
 await expect(s2.locator('tbody tr').first()).toBeVisible();
 await expect(s2.locator('.journal-own-draft-cell.is-filled').first()).toBeVisible();
 await expect(s1.locator('textarea')).toHaveValue('- 고치는 중');
 expect(await s1.getAttribute('data-mark')).toBe('kept');
 expect(f.drafts).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-내양식자유변형 핫픽스 ①(S62-23): 바탕(자료실 확정본)이 있는 사람은 지금 화면 그대로 — 백지·올리기 줄 없이 양식 칸이 다 보인다.
for(const width of [412,1280])test(`[주간 보고] 바탕이 있으면 백지 없이 지금 화면 그대로 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 // ④-2: 바탕이 있는 사람(사용자)은 내 양식 초안을 읽지도 그리지도 않는다.
 // ⑤-2(사용자 결정 11/16 '가'): '내 양식'(app_weekly_forms)은 엔진 profile로 읽고 없으면 한 번 자동 저장하므로 그 표 요청은 허용 — 초안 표(own_drafts)만 0.
 const own=[];page.on('request',q=>{if(/\/rest\/v1\/app_weekly_own_drafts/.test(q.url()))own.push(q.url());});
 await openJournal(page,width);await openWeekly(page);
 const weekly=page.locator('#journalRoot [data-journal-weekly]').first();
 await expect(weekly).toContainText('1. 요청사항');await expect(weekly).toContainText('5. 주요 일정');
 await expect(cellLines(flowCell(page,'사업영역 가 › 세부 과제 가-1'))).toHaveText(['- 지난주 가-1 진행']);
 await expect(weekly.locator('[data-weekly-blank]')).toHaveCount(0);await expect(weekly.locator('[data-weekly-start]')).toHaveCount(0);
 await expect(weekly.locator('[data-own-draft]')).toHaveCount(0);expect(own).toEqual([]);
 expect(f.errors).toEqual([]);
});

// WEEKLY-기본HWP ⑤: 한글(.hwp)로 바꾸지 못하면(엔진이 뜨지 않음) 파일은 꼭 받게 .hwpx로 받고 상태 줄에 한 줄 알림. 자료실 개인 확정본도 그 .hwpx.
for(const width of [390,1280])test(`[주간 정리] 한글(.hwp)로 못 바꾸면 .hwpx로 받고 알림 — 초안 받기 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width,engine:'broken'});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const st=hwpx(page).locator('[data-hwpx-status]');
 // [주간보고 초안 받기]: .hwpx로 받고 자료실 개인본도 .hwpx(파일은 꼭 받는다), 상태 줄에 까닭.
 const [got]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(got.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwpx');
 expect((await savedReport(got)).report.summary[0].rows[0].progress[0]).toBe('- 지난주 가-1 진행');
 await expect.poll(()=>f.sent.library.length).toBe(1);
 expect(f.sent.library[0].file.file).toBe('주간보고_20261012_가상담당.hwpx');
 await expect(st).toHaveText('"주간보고_20261012_가상담당.hwpx"을(를) 다운로드했어요. 다음 주 바탕으로 업무 자료에도 저장했어요. 한글(.hwp)로 바꾸지 못해 .hwpx로 받았어요(변환기를 불러오지 못함).');
 await expect(st).toHaveAttribute('data-kind','error');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// WEEKLY-임원요청정리: [주간 정리] 1. 요청사항 › 1) 임원 배정 요청 표 — 작은 [+ 줄 추가]·[고치기]로 일(달력)·시간·내용·장소·참석 요청을
// 넣고 고치고 지운다(5초 되돌리기). 그 주 1행(app_weekly_exec_requests)에 서버 저장(브라우저 저장소 없음), 날짜·시간순. 복사·한글 파일은 같은 줄을
// 기존 표 모양으로 쓰고, 지난주 확정본에서 고른 줄(10.14.)은 한 번만 더해진다. 이름·조직은 모두 합성.
// 요청 줄(items) 쓰기만. 동작 기록(draft.picks)을 남기는 임시저장 쓰기(draft만 보냄)는 따로 본다.
const execWrites=f=>f.exec.calls.filter(c=>c.method!=='GET'&&!(c.body&&'draft' in c.body&&!('items' in c.body)));
// WEEKLY-표칸직접고치기: 1. 요청사항 표 칸은 글상자·달력 칸이라 글은 value 로 읽는다(여러 칸을 한 번에: 칸 모양 locator → value 목록).
const cellVals=loc=>loc.evaluateAll(ns=>ns.map(n=>n.value));
const expectVals=(loc,want)=>expect.poll(()=>cellVals(loc)).toEqual(want);
for(const width of [390,1280])test(`[주간 정리] 임원 참석 요청 표: 줄 추가(달력 날짜)·수정·삭제 → 서버 저장, 날짜·시간순, 복사·한글 파일도 같은 줄 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 // 바탕(지난주 확정본) 열기는 표를 다 고친 뒤까지 붙잡아 둔다(그 주 처음 [주간 정리]를 열면 바탕을 열어 지난주 요청 줄을 가져오므로).
 let release;const gate=new Promise(r=>{release=r;});
 await page.route(SB+'/functions/v1/document-actions',async r=>{if(r.request().method()!=='OPTIONS')await gate;return r.fallback();});
 await openJournal(page,width);await openWeekly(page);
 const ask=weekly(page,'ask'),draftCell=name=>ask.locator(`[data-journal-exec-id="new"][data-journal-exec-field="${name}"]`);
 const rowCell=(what,name)=>ask.locator(`tbody tr[data-journal-exec-row="${f.exec.rows[0].items.find(i=>i.what===what).id}"] [data-journal-exec-field="${name}"]`); // 저장된 내용으로 줄 찾기(글상자는 글자가 없어 hasText 불가)
 const whats=ask.locator('tbody tr[data-journal-exec-row] [data-journal-exec-field="what"]'),days=ask.locator('tbody tr[data-journal-exec-row] [data-journal-exec-field="day"]');
 await expect(ask.locator('[data-journal-exec-empty][data-wait-empty]')).toHaveText('없음');
 // 줄 추가: [+ 추가]는 빈 새 줄을 그린다(창 없음). 일은 달력 칸(type=date). 날짜만 쓰면 저장하지 않고 안내만, 내용까지 쓰면 저장된다.
 await ask.locator('[data-journal-exec-add]').click();
 await expect(draftCell('what')).toBeFocused();
 await expect(draftCell('day')).toHaveAttribute('type','date');
 await draftCell('day').fill('2026-10-15');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('날짜와 내용을 쓰면 저장돼요.');
 expect(execWrites(f)).toEqual([]);
 await draftCell('what').fill('14:00 / 가상 토론회 / 가상 회관');await draftCell('what').press('Enter');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('요청 줄을 더했어요.');
 await expect(ask.locator('[data-journal-exec-draft]')).toHaveCount(0);
 // 참석 요청 칸을 눌러 바로 쓴다 — 칸을 떠나면(다른 곳 누름) 저장.
 await rowCell('가상 토론회','who').click();await rowCell('가상 토론회','who').fill('가상 임원 갑, 가상 임원 을');await rowCell('가상 토론회','who').blur();
 await expect.poll(()=>f.exec.rows[0]?.items?.[0]?.who).toBe('가상 임원 갑, 가상 임원 을');
 // 더 이른 날 줄은 Enter로 저장 → 날짜순으로 앞에.
 await ask.locator('[data-journal-exec-add]').click();
 await draftCell('what').fill('가상 결의대회');await draftCell('day').fill('2026-10-13');
 await expectVals(days,['2026-10-13','2026-10-15']);
 await expectVals(whats,['가상 결의대회','14:00 / 가상 토론회 / 가상 회관']);
 await expectVals(ask.locator('tbody tr[data-journal-exec-row] [data-journal-exec-field="who"]'),['','가상 임원 갑, 가상 임원 을']);
 await expect(ask.locator('[data-journal-exec-carried]')).toHaveCount(0);
 // 서버: 그 주(10/5) 1행. 새 주는 POST, 다음부터 updated_at 조건 PATCH. 지우기 요청은 없다.
 expect(execWrites(f).map(c=>c.method)).toEqual(['POST','PATCH','PATCH']);
 expect(execWrites(f)[1].query).toMatchObject({workspace_id:'eq.w',week_start:'eq.2026-10-05',updated_at:'eq.2026-10-06T02:00:01Z'});
 expect(f.exec.rows.map(r=>[r.week_start,r.items.map(i=>[i.day,i.time,i.what,i.place,i.who])])).toEqual([['2026-10-05',[['2026-10-13','','가상 결의대회','',''],['2026-10-15','14:00','가상 토론회','가상 회관','가상 임원 갑, 가상 임원 을']]]]);
 // 고치기: 칸을 눌러 그 자리에서. Esc는 취소(저장 없음), 날짜를 바꾸면 다시 날짜순. 여러 날은 끝 날짜(줄 끝 ⋯ [끝 날짜 넣기]).
 const what2=rowCell('가상 토론회','what'),writes0=execWrites(f).length;
 await what2.click();await expect(what2).toBeFocused();await what2.fill('바꿀 뻔한 글');await what2.press('Escape');
 await expect(what2).toHaveValue('14:00 / 가상 토론회 / 가상 회관');
 expect(execWrites(f)).toHaveLength(writes0);
 await what2.click();await what2.fill('14:30 / 가상 토론회 / 가상 회관 2층');await what2.press('Enter');
 await expectVals(whats,['가상 결의대회','14:30 / 가상 토론회 / 가상 회관 2층']);
 await expect.poll(()=>f.exec.rows[0].items.map(i=>[i.time,i.place])).toEqual([['',''],['14:30','가상 회관 2층']]);
 await pressMore(ask.locator('tbody tr[data-journal-exec-row]').filter({has:page.locator('[data-journal-exec-field="what"]')}).nth(1),'[data-journal-exec-until]');
 const until=ask.locator('[data-journal-exec-field="until"]');
 await expect(until).toBeFocused();await until.fill('2026-10-16');
 await expect.poll(()=>f.exec.rows[0].items.map(i=>i.until??'')).toEqual(['','2026-10-16']);
 await days.nth(1).fill('2026-10-12');
 await expectVals(days,['2026-10-12','2026-10-13']);
 await expectVals(whats,['14:30 / 가상 토론회 / 가상 회관 2층','가상 결의대회']);
 // 지우기: 줄 끝 ⋯ 의 [삭제] → 바로 지우고 공용 5초 [되돌리기].
 await pressMore(ask.locator('tbody tr[data-journal-exec-row]').filter({has:page.locator('[data-journal-exec-field="what"]')}).nth(1),'[data-journal-exec-delete]');
 await expect(ask.locator('tbody tr')).toHaveCount(1);
 const undo=page.locator('[data-undo-notice]');
 await expect(undo.locator('[data-undo-text]')).toHaveText('요청 줄을 삭제했어요.');
 await undo.getByRole('button',{name:'되돌리기'}).click();
 await expect(undo.locator('[data-undo-text]')).toHaveText('삭제한 요청 줄을 되돌렸어요.');
 await expectVals(days,['2026-10-12','2026-10-13']);
 expect(f.exec.rows[0].items).toHaveLength(2);
 // WEEKLY-한흐름확정 ⑤: 요청 줄 동작도 그 주 동작 기록(draft.picks, 칸 requests:ask) — 더한 줄을 고치면 고침, 지우고 되돌리면 지운 표시.
 await expect.poll(()=>(f.exec.rows[0].draft?.picks?.items??[]).filter(x=>x.cell==='requests:ask').map(x=>x.act).includes('fix')).toBe(true);
 // 한글 파일: 확정본을 열면 지난주에서 고른 줄(10.14.)이 그 주 표에 한 번 더해지고(같은 줄은 다시 안 더함), 파일 요청 표 = 이 표 그대로.
 release();await openDraft(page);
 await expectVals(days,['2026-10-12','2026-10-13','2026-10-14']);
 await expect(page.locator('#journalRoot [data-journal-weekly="ask"] [data-hwpx-requests]')).toBeHidden(); // 가져온 줄 수·기준 안내는 없다(줄 옆 '지난주에서' 표시로 구분)
 await expect(ask.locator('tbody tr').nth(2).locator('[data-journal-exec-carried]')).toHaveText('지난주에서');
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.requests).toEqual([
  {day:'10.12.(월) ~ 10.16.(금)',items:[{what:'14:30 / 가상 토론회 / 가상 회관 2층',who:['가상 임원 갑','가상 임원 을']}]},
  {day:'10.13.(화)',items:[{what:'가상 결의대회',who:[]}]},
  {day:'10.14.(수)',items:[{what:'10:00 / 가상 노동조합 결의대회 / 가상 광장',who:['가상 임원 갑','가상 임원 을']}]}]);
 // 한 번 가져온 주는 확정본을 다시 열어도 다시 가져오지 않는다(지운 줄이 되살아나지 않음).
 // (WEEKLY-일정정돈 C2: [처음부터]는 없앴다 — 새로 연 화면에서 [초안 받기]가 바탕을 다시 연다.)
 await page.reload();await openJournal(page,width);await openWeekly(page);
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(page.locator('#journalRoot [data-hwpx-requests]')).toBeHidden();
 await expect(ask.locator('tbody tr')).toHaveCount(3);
 expect(execWrites(f).filter(c=>c.body.carried_at)).toHaveLength(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// 12:43 ①: 내 '임원 요청' 기록(업데이트 글의 "임원 요청" — 표시 버튼은 없고 글에 씀)이 가리키는 지난주 줄은 담당 조직·사업 이름이 없어도 남는다.
test('[주간 정리] 지난주 요청 줄: 내 임원 요청 기록이 가리키는 줄도 가져온다 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 f.rows.push({id:'b-exec',workspace_id:'w',kind:'basket',title:null,journal_day:null,raw_text:'10/14 남의 모임 행사에 본부장 임원 요청함',occurred_at:'2026-10-02T01:00:00Z',created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 await openJournal(page,1280);await openWeekly(page);
 await openDraft(page);
 const ask=weekly(page,'ask');
 await expectVals(ask.locator('tbody tr [data-journal-exec-field="what"]'),['10:00 / 가상 노동조합 결의대회 / 가상 광장','15:00 / 남의 모임 행사 / 어딘가']);
 await expect(ask.locator('[data-journal-exec-carried]')).toHaveText(['지난주에서','지난주에서']);
 await expect(page.locator('#journalRoot [data-hwpx-requests]')).toBeHidden();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 정리] 임원 참석 요청 표 화면 모양(PC 1280): 작은 버튼, 수정 줄 — 화면 사진',async({page},info)=>{
 const f=await weeklyFixture(page,{width:1280});
 f.exec.rows.push({id:'x0',workspace_id:'w',week_start:'2026-10-05',carried_at:'2026-10-06T01:00:00Z',updated_at:'2026-10-06T01:00:00Z',items:[
  {id:'a',day:'2026-10-13',time:'10:30',what:'가상 노동조합 결의대회',place:'가상 광장',who:'가상 임원 갑',carried:true},
  {id:'b',day:'2026-10-15',time:'14:00',what:'가상 토론회',place:'가상 회관',who:'가상 임원 을, 가상 임원 병'}]});
 await openJournal(page,1280);await openWeekly(page);await settleBase(page);
 const ask=weekly(page,'ask');
 await expect(ask.locator('tbody tr')).toHaveCount(2);
 // UI-버튼기준: 제목 줄 [+ 추가]·줄 끝 ⋯ 는 작은 버튼(32px 이하), 지난주에서 표시는 작은 글자.
 for(const h of await ask.locator('button:visible,summary:visible').evaluateAll(els=>els.map(e=>e.getBoundingClientRect().height)))expect(h).toBeLessThanOrEqual(32.5);
 expect(await ask.locator('[data-journal-exec-carried]').evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeLessThanOrEqual(12.5);
 // 칸을 누르면 그 자리에서 고친다(수정 창·단추 없음): 쓰는 칸은 그 줄 안에 그대로.
 const cell1=ask.locator('[data-journal-exec-field="what"]').nth(1);
 await cell1.click();await expect(cell1).toBeFocused();
 await expect(ask.locator('[data-journal-exec-form],[data-journal-exec-save]')).toHaveCount(0);
 expect((await cell1.boundingBox()).height).toBeLessThanOrEqual(40);
 await ask.scrollIntoViewIfNeeded();
 await ask.screenshot({path:info.outputPath('weekly-exec-after-1280.png')});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
test('[주간 정리] 임원 참석 요청 표: 저장 칸이 아직 없으면(404) 입력 없이 안내, 한글 파일 요청 표는 지난주에서 선택한 줄만 390',async({page})=>{
 const f=await hwpxFixture(page,{width:390,fail:{execMissing:true}});
 await openJournal(page,390);await openWeekly(page);
 const ask=weekly(page,'ask');
 await expect(ask.locator('[data-journal-exec-missing]')).toContainText('요청 표 저장 칸이 아직 준비되지 않았어요');
 await expect(ask.locator('button,input,table')).toHaveCount(0);
 // 임시저장 칸(그 주 행)도 없으니 칸 줄 자리는 한 줄 안내, 바탕은 파일을 만들 때 연다(칸 줄 = 바탕 그대로).
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="summary"]')).toContainText('임시저장 칸이 아직 준비 전이에요');
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(page.locator('#journalRoot [data-hwpx-requests]')).toHaveText('저장 칸 준비 전이라 지난주에서 선택한 줄은 이 파일에만 넣어요.'); // 줄 수·뺀 줄 수는 안 알린다
 const {report}=await savedHwpReport(download);
 expect(report.requests).toEqual([{day:'10.14.(수)',items:[{what:'10:00 / 가상 노동조합 결의대회 / 가상 광장',who:['가상 임원 갑','가상 임원 을']}]}]);
 expect(execWrites(f)).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors.filter(e=>!/404/.test(e))).toEqual([]);
});

// WEEKLY-임시저장 (docs/design/weekly-draft-feedback.md 2절) → WEEKLY-한흐름확정 ②: 칸 줄 누름은 그때마다, 일정 칸 고침·이름·일시는 2초 멈추면
// 그 주 요청 표 행의 draft 칸에 서버 저장(draft_saved_at 조건, updated_at 안 바꿈, 브라우저 저장소 없음). 다른 주에 갔다 와도(어느 기기에서든) draft 그대로,
// 다른 기기가 그사이 저장했으면 다시 읽고 그 판 위에 누름 하나를 얹는다(한쪽만 고친 칸은 합쳐짐). 칸이 없으면 "임시저장은 준비 중". 이름·조직은 모두 합성.
const draftWrites=f=>f.exec.calls.filter(c=>c.method!=='GET'&&c.body&&'draft' in c.body);
const draftLine=page=>topLine(page).locator('[data-hwpx-draft-status]');
async function addLine(page,label,text){const c=flowCell(page,label);await c.getByRole('button',{name:`${label} 칸에 줄 추가`}).click();await c.locator('[data-flow-input]').fill(text);await c.locator('[data-flow-input]').press('Enter');await expect(c.locator('[data-flow-input]')).toHaveCount(0);}
// S52-31 WEEKLY-주요일정제자리고치기: 5. 주요 일정 줄 ⋯ [고치기] → 그 줄 자리에 고치기 칸(공용 dayRowForm, 아래 [취소][저장]). 아래로 빠진 '칸 고치기' 덩어리는 없다.
const schedForm=page=>page.locator('#journalRoot [data-journal-weekly="calendar"] [data-journal-sched-form]');
const schedField=(page,name)=>schedForm(page).locator(`[data-journal-sched-field="${name}"]`);
// WEEKLY-일정정돈 A: 5. 주요 일정 줄 칸 하나 = [시간] [내용(+ '기억')] / 둘째 줄 [장소]. 시험은 세 칸을 '시간 / 내용 / 장소'로 이어 본다(한글 파일 줄과 같은 순서).
// 5. 주요 일정 머리 줄 단추: 머리와 같은 줄(가운데 높이 차 14px 안) 또는 머리 바로 아래 줄(머리 아래 8px 안).
const headLine=(head,b)=>Math.abs((b.y+b.height/2)-(head.y+head.height/2))<14||(b.y>=head.y+head.height-1&&b.y-(head.y+head.height)<8);
const schedText=loc=>loc.evaluateAll(ns=>ns.map(n=>[n.querySelector('.journal-sched-time')?.textContent,n.querySelector('.journal-sched-title')?.textContent.replace(/\s+/g,' ').trim(),n.querySelector('.journal-sched-place')?.textContent].filter(Boolean).join(' / ')));
async function editSchedule(page,title){await pressMore(page.locator('#journalRoot [data-journal-weekly="calendar"] tbody tr').filter({hasText:title}).first(),'[data-journal-schedule-fix]');await expect(schedForm(page)).toBeVisible({timeout:15000});return schedForm(page);}
async function saveSchedule(page){await schedForm(page).locator('[data-journal-sched-save]').click();await expect(schedForm(page)).toHaveCount(0,{timeout:15000});}
for(const width of [390,1280])test(`[주간 정리] 임시저장: 칸 줄·일정 칸 수정은 서버에 → 다른 주에 갔다 와도 그대로 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 await addLine(page,'가상 노동조합','- 임시저장할 조직 소식');
 await editSchedule(page,'가상 다음 주 회의');
 await schedField(page,'title').fill('가상 점검 회의');
 await saveSchedule(page);
 await expect(draftLine(page)).toHaveText(/^저장 \d\d:\d\d$/,{timeout:15000});
 const row=f.exec.rows.find(r=>r.week_start==='2026-10-05');
 expect(row.draft.v).toBe(1);
 // 칸 열쇠는 칸 이름(조직 이름), 고친 칸만. 일정은 일정 키. 바탕 = 자료실 확정본.
 await expect.poll(()=>row.draft.titles,{timeout:15000}).toEqual([{event:'c:next',title:'가상 점검 회의',place:'가상 회의실'}]);
 expect(row.draft.rows).toEqual([{section:'orgs',key:'가상 노동조합',n:0,lines:['- 지난주 조직 소식','- 임시저장할 조직 소식']}]);
 expect(row.draft.proposed.base).toMatchObject({from:'confirmed',document_id:'doc-team'});
 // 임시저장 쓰기는 updated_at을 보내지 않고, 처음 쓰기 뒤엔 draft_saved_at 조건으로만 고친다.
 for(const c of draftWrites(f))expect('updated_at' in c.body).toBe(false);
 const patches=draftWrites(f).filter(c=>c.method==='PATCH');
 expect(patches.length).toBeGreaterThan(0);
 for(const c of patches)expect(c.query.draft_saved_at).toMatch(/^(eq\.|is\.null)/);
 // 다른 주에 갔다 오기: 칸 줄은 draft 에서 바로(바탕을 다시 열지 않음), 일정 제목은 바탕을 열면 그대로.
 const opened=f.sent.open.length;
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 12일 ~ 18일'));
 await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(cellLines(flowCell(page,'가상 노동조합'))).toHaveText(['- 지난주 조직 소식','- 임시저장할 조직 소식']);
 await expect.poll(()=>f.sent.open.slice(opened).filter(o=>o.document_id==='doc-team').length).toBeLessThanOrEqual(1); // 다음 주(빈 주) 처음 열기 한 번뿐
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.orgs[0].status).toEqual(['- 지난주 조직 소식','- 임시저장할 조직 소식']);
 expect(report.calendar[1].items[0].what).toBe('10:30 / 가상 점검 회의 / 가상 회의실');
 // WEEKLY-개인본대조 W-2: 파일을 내주면 그 파일의 1~4절 글 줄이 draft.issued 에 적힌다(표 머리 칸 이름은 빠지고 칸 글은 들어간다).
 await expect.poll(()=>row.draft?.issued?.lines.map(l=>l.text)??[],{timeout:15000}).toContain('- 임시저장할 조직 소식');
 expect(row.draft.issued.lines.find(l=>l.text==='- 임시저장할 조직 소식').section).toBe('orgs');
 expect(row.draft.issued.lines.map(l=>l.text)).not.toContain('조직명');
 expect(row.draft.issued.from).toBe('generated');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// S47-58 E2E 안정화: 다음 주(빈 주)에서 바탕을 여는 중에 그 주 임시저장 읽기가 늦게 오면, 옛 열기가 돌아온 주의 새 열기를 밀어내고
// 결과 줄을 빈 줄로 덮었다(간헐 실패의 원인). 주를 바꾸거나 상자를 닫으면 아직 여는 중인 열기도 멈춘다 — 늦은 응답을 붙잡아 두고 확인.
// (WEEKLY-일정정돈 C2: [처음부터]는 없앴다 — 돌아온 주는 [초안 받기]가 바탕을 연다.)
test('[주간 정리] 다른 주에서 여는 중이던 바탕이 늦게 와도 돌아온 주의 바탕·상태 줄을 덮지 않는다 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 // 다음 주(10/12) 임시저장 읽기 가운데 두 번째(상자가 바탕을 열며 읽는 것)를 붙잡아 둔다. 첫 번째는 [주간 정리] 화면이 읽는 것.
 let n=0,release,held=new Promise(r=>{release=r;}),caught;const seen=new Promise(r=>{caught=r;});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests'&&u.searchParams.get('week_start')==='eq.2026-10-12'&&/draft/.test(u.searchParams.get('select')??''),async r=>{
  if(r.request().method()==='GET'&&++n===2){caught();await held;}
  return r.fallback();
 });
 await openJournal(page,1280);await openWeekly(page);
 await openDraft(page);
 await addLine(page,'가상 노동조합','- 임시저장할 조직 소식');
 await expect(draftLine(page)).toHaveText(/^저장 \d\d:\d\d$/,{timeout:15000});
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 12일 ~ 18일'));
 await seen; // 다음 주 바탕 열기가 그 주 임시저장 읽기에서 기다리는 중
 await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(cellLines(flowCell(page,'가상 노동조합'))).toHaveText(['- 지난주 조직 소식','- 임시저장할 조직 소식']);
 // 돌아온 주에서 [초안 받기]: 그 주 바탕을 다시 연다. 처음 1번 + 돌아온 주 1번 = 2번. 다음 주 열기는 읽기에서 멈춰 있어 보내지 않았다.
 const status=hwpx(page).locator('[data-hwpx-status]');
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(status).toContainText('다운로드했어요');
 await expect.poll(()=>f.sent.open.length).toBe(2);
 const opened=f.sent.open.length,said=await status.textContent();
 // 붙잡아 둔 다음 주 읽기를 이제 보낸다: 멈춘 열기라 바탕을 다시 열지 않고, 상태 줄·칸 줄도 그대로.
 const late=page.waitForResponse(r=>r.url().includes('week_start=eq.2026-10-12')&&r.request().method()==='GET');
 release();await late;
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,0)))));
 await expect(status).toHaveText(said);
 await expect(cellLines(flowCell(page,'가상 노동조합'))).toHaveText(['- 지난주 조직 소식','- 임시저장할 조직 소식']);
 expect(f.sent.open.length).toBe(opened);
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 5일 ~ 11일'));
 // 다음 주에 다시 가면 그 주 바탕을 다시 연다(멈춘 열기를 '못 엶'으로 남기지 않음).
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(page.locator('#journalRoot [data-journal-title]')).toHaveText(weekTitle(page,'10월 12일 ~ 18일'));
 await expect.poll(()=>f.sent.open.length,{timeout:15000}).toBeGreaterThan(opened);
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"]')).not.toContainText('바탕을 열지 못해');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 정리] 임시저장 두 기기: 다른 기기가 먼저 저장했으면 다시 읽고 그 판 위에 이 누름을 얹는다(다른 칸·같은 칸 모두 남음) 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 await openJournal(page,1280);await openWeekly(page);
 await openDraft(page);
 await addLine(page,'가상 노동조합','- PC에서 더한 줄');
 const row=f.exec.rows.find(r=>r.week_start==='2026-10-05'),before=row.draft_saved_at;
 // 다른 기기(폰)가 같은 칸과 다른 칸(나 지역 모임)을 고쳐 저장했다.
 row.draft={...row.draft,rows:[{section:'orgs',key:'가상 노동조합',n:0,lines:['- 폰에서 수정한 줄']},{section:'orgs',key:'나 지역 모임',n:0,lines:['- 폰에서 쓴 나 모임 소식']}]};
 row.draft_saved_at='2026-10-06T09:00:00.000Z';
 // 이 기기에서 같은 칸에 또 더한다 → 조건부 쓰기 0행 → 다시 읽고 서버 판 위에 이 누름 하나.
 await addLine(page,'가상 노동조합','- PC에서 또 더한 줄');
 await expect(cellLines(flowCell(page,'가상 노동조합'))).toHaveText(['- 폰에서 수정한 줄','- PC에서 또 더한 줄']);
 await expect(cellLines(flowCell(page,'나 지역 모임'))).toHaveText(['- 폰에서 쓴 나 모임 소식']);
 expect(before).not.toBe(row.draft_saved_at);
 expect(row.draft.rows.map(r=>[r.key,r.lines])).toEqual([['나 지역 모임',['- 폰에서 쓴 나 모임 소식']],['가상 노동조합',['- 폰에서 수정한 줄','- PC에서 또 더한 줄']]]);
 expect(draftWrites(f).some(c=>c.method==='PATCH'&&c.query.draft_saved_at==='eq.2026-10-06T09:00:00.000Z')).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 정리] 임시저장: 바탕이 바뀌어 이름이 없는 칸은 버리지 않고 "바탕에 없는 칸"으로 보인다 390',async({page})=>{
 const f=await hwpxFixture(page,{width:390});
 f.exec.rows.push({id:'x0',workspace_id:'w',week_start:'2026-10-05',carried_at:null,updated_at:'2026-10-06T01:00:00Z',items:[],draft_saved_at:'2026-10-06T03:00:00.000Z',draft:{v:1,
  base:{from:'library',document_id:'doc-team',file_name:'team.hwpx',title:'가상 상집보고',digest:'0000000000000000'},me:'',me_from:'',date:'',titles:[],
  rows:[{section:'orgs',key:'가상 노동조합',n:0,lines:['- 저장된 조직 소식']},{section:'summary',key:'없어진 사업›없어진 과제',n:0,lines:['- 옛 바탕에서 쓴 줄','- 둘째 줄']}]}});
 await openJournal(page,390);await openWeekly(page);
 await expect(cellLines(flowCell(page,'가상 노동조합'))).toHaveText(['- 저장된 조직 소식']);
 const gone=flowCell(page,'없어진 사업 › 없어진 과제');
 await expect(cellLines(gone)).toHaveText(['- 옛 바탕에서 쓴 줄','- 둘째 줄']);
 await expect(gone.locator('[data-flow-orphan]')).toHaveText('바탕에 없는 칸 — 파일에는 안 들어가요');
 await expect(flowCell(page,'사업영역 가 › 세부 과제 가-1').locator('[data-flow-orphan]')).toHaveCount(0);
 // 다른 칸을 고쳐 다시 저장해도 그 칸은 남는다.
 await addLine(page,'나 지역 모임','- 새 소식');
 await expect.poll(()=>f.exec.rows[0].draft.rows.map(r=>r.key).sort(),{timeout:15000}).toEqual(['가상 노동조합','나 지역 모임','없어진 사업›없어진 과제']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
test('[주간 정리] 임시저장 칸이 아직 없으면(DB 적용 전) "준비 중" 한 줄, 파일은 바탕 그대로 만든다 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280,fail:{draftMissing:true}});
 await openJournal(page,1280);await openWeekly(page);
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"]')).toContainText('임시저장 칸이 아직 준비 전이에요');
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(draftLine(page)).toHaveText('임시저장은 준비 중이에요. 상자를 닫으면 수정한 내용은 사라져요.');
 const {report}=await savedHwpReport(download);
 expect(report.orgs[0].status).toEqual(['- 지난주 조직 소식']);
 await page.waitForTimeout(2600);
 expect(draftWrites(f)).toEqual([]);
 expect(f.writes).toEqual([]);expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// JOURNAL-임시저장자리 (요청함 10/30) → WEEKLY-한흐름확정 ②: 임시저장 한 줄은 맨 위 한 줄(■ 일시 · 이름 · 바탕) 오른쪽 작은 글자. 화면에 하나뿐,
// 앞 글이 길어도 서로 겹치지 않고 가로로 넘치지 않는다. 폰 412·폴드 펼침 884·PC 1440.
for(const width of [412,884,1280])test(`[주간 정리] 임시저장 줄은 맨 위 한 줄 오른쪽, 긴 글도 겹치지 않음 ${width}`,async({page},info)=>{
 const f=await hwpxFixture(page,{width});
 await openJournalAt(page,width);await openWeekly(page);
 await openDraft(page);
 await addLine(page,'가상 노동조합','- 자리 확인 줄');
 const head=topLine(page);
 await expect(head.locator('[data-hwpx-draft-status]')).toHaveText(/^저장 \d\d:\d\d$/,{timeout:15000});
 await expect(page.locator('#journalRoot [data-hwpx-draft-status]')).toHaveCount(1);
 const measure=()=>head.evaluate(h=>{
  const t=h.querySelector('.weekly-flow-top-text').getBoundingClientRect(),d=h.querySelector('[data-hwpx-draft-status]').getBoundingClientRect(),b=h.getBoundingClientRect();
  return {overlap:t.right>d.left+0.5,inside:d.left>=b.left&&d.right<=b.right+0.5,small:parseFloat(getComputedStyle(h.querySelector('[data-hwpx-draft-status]')).fontSize)<=parseFloat(getComputedStyle(h.querySelector('.weekly-flow-top-text')).fontSize)};
 });
 expect(await measure()).toEqual({overlap:false,inside:true,small:true});
 // WEEKLY-일정정돈 C(사용자 11/29 07:18): 맨 위 줄은 한 줄 높이, '저장 HH:MM' 다 보이고 줄 오른쪽 끝 안, 굵기 보통. 이름이 길어도 바탕 부분부터 말줄임.
 // C2(07:19~07:20): ⋮ 메뉴 없음.
 await expect(head.locator('details.row-more, button')).toHaveCount(0);
 const one=()=>head.evaluate(h=>{const r=e=>e.getBoundingClientRect(),d=h.querySelector('[data-hwpx-draft-status]'),date=h.querySelector('.weekly-flow-top-date');
  return {oneLine:r(h.querySelector('.weekly-flow-top-text')).height<=r(date).height+2&&date.getClientRects().length===1,time:d.scrollWidth<=d.clientWidth+1&&r(d).right<=r(h).right+1,
   bold:[...h.querySelectorAll('.weekly-flow-top-text, .weekly-flow-top-text *, [data-hwpx-draft-status] *')].filter(e=>+getComputedStyle(e).fontWeight>400).length};});
 expect(await one()).toEqual({oneLine:true,time:true,bold:0});
 await expect(head.locator('.weekly-flow-top-text')).not.toContainText('■ 일시');await expect(head.locator('.weekly-flow-top-text')).not.toContainText('2026년');
 await head.locator('.weekly-flow-top-base').evaluate(n=>{n.textContent='바탕 아주 긴 바탕 이름 '.repeat(8);});
 expect(await one()).toEqual({oneLine:true,time:true,bold:0});
 expect(await head.locator('.weekly-flow-top-date').evaluate(e=>e.scrollWidth<=e.clientWidth+1)).toBe(true); // 날짜는 잘리지 않음
 await head.evaluate(e=>e.scrollIntoView({block:"start"}));await page.screenshot({path:info.outputPath(`weekly-top-line-${width}.png`)});
 await head.locator('.weekly-flow-top-text').evaluate(n=>{n.textContent='아주 긴 글 '.repeat(30);});
 expect(await measure()).toEqual({overlap:false,inside:true,small:true});
 await expect(head.locator('[data-hwpx-draft-status]')).toHaveText(/^저장 \d\d:\d\d$/);
 expect(await head.locator('[data-hwpx-draft-status]').evaluate(d=>d.scrollWidth<=d.clientWidth+1)).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-환류 (docs/design/weekly-draft-feedback.md 3절): 5. 주요 일정 [빼기]·제목 고치기 → [확정] 뒤 "다음 주에도 쓸까요?"에서 [기억하기] →
// 내 프로필 칸(weekly_schedule_memory) 하나만 PATCH → 다음 주에는 같은 원래 제목 일정에 기억한 이름이 먼저 들어가고 뺀 일정은 빠진다
// → [주간 정리] 맨 아래 '주간보고 기억'에서 [지우기]·[되돌리기]. 달력 원본은 그대로. 이름은 모두 합성.
async function memoryFixture(page,options={}){
 const f=await hwpxFixture(page,options),profile={memory:options.memory??[],patches:[]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;
  if(req.method()==='GET'&&q.get('select')==='weekly_schedule_memory')return r.fulfill({json:[{weekly_schedule_memory:profile.memory}]});
  if(req.method()==='PATCH'){const body=req.postDataJSON();profile.patches.push({user_id:q.get('user_id'),body});profile.memory=body.weekly_schedule_memory;return r.fulfill({json:[{weekly_schedule_memory:profile.memory}]});}
  return r.fallback();
 });
 // 보고 주(10/5) 일정표(10/12~10/25)에는 회의·수련회, 그다음 주(10/12) 일정표(10/19~11/1)에는 같은 원래 제목의 회차와 남는 일정 하나.
 const events=options.events??[
  {id:'next',title:'가상 다음 주 회의',location:'가상 회의실',start:'2026-10-13T10:30:00+09:00',end:'2026-10-13T11:30:00+09:00',calendarId:'c'},
  {id:'camp',title:'가상 수련회',allDay:true,start:'2026-10-14',end:'2026-10-16',calendarId:'c'},
  {id:'next2',title:'가상 다음 주 회의',location:'가상 회의실',start:'2026-10-27T10:30:00+09:00',end:'2026-10-27T11:30:00+09:00',calendarId:'c'},
  {id:'camp2',title:'가상 수련회',allDay:true,start:'2026-10-28',end:'2026-10-29',calendarId:'c'},
  {id:'plain',title:'가상 남는 일정',start:'2026-10-29T14:00:00+09:00',end:'2026-10-29T15:00:00+09:00',calendarId:'c'},
 ];
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(q.get('action')!=='events')return r.fallback();
  const instant=v=>Date.parse(/T/.test(v)?v:v+'T00:00:00+09:00'),min=Date.parse(q.get('timeMin')),max=Date.parse(q.get('timeMax'));
  return r.fulfill({json:{events:events.filter(e=>!q.has('timeMin')||(instant(e.start)<max&&instant(e.end)>min))}});
 });
 return {...f,profile};
}
// WEEKLY-환류전칸 ⑤(요청함 11/01 01:20): [주간 정리] 5. 주요 일정 줄 끝 작은 ⋯ → [빼기]·[고치기]. 값은 한글 파일 칸 고치기와 같은 임시저장(dropped·titles),
// 누름 한 번 = 바로 저장, 동작 기록(picks)에도 남는다. 뺀 일정 목록은 없고 방금 뺀 것만 [되돌리기](S48-3b). 가짜 서버·가짜 글만.
for(const width of [412,1280])test(`[주간 정리] 5. 주요 일정 줄 ⋯ [빼기]·[다시 넣기]·[수정] ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 const cal=page.locator('#journalRoot [data-journal-weekly="calendar"]');
 const camp=cal.locator('tbody tr').filter({hasText:'가상 수련회'});
 await expect(camp).toHaveCount(1);
 await pressMore(camp,'[data-journal-schedule-drop]');
 await expect(camp).toHaveCount(0,{timeout:15000});
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 expect(row().draft.dropped).toEqual(['c:camp']);
 expect(row().draft.picks.items.find(i=>i.cell==='calendar')).toMatchObject({kind:'line',act:'cut'});
 // ⑤: 방금 뺀 일정은 표 아래 줄이 아니라 화면 아래 5초 알림 하나('일정을 뺐어요 · 되돌리기').
 const notice=page.locator('#kptuNotice');
 await expect(notice).toContainText('일정을 뺐어요');
 await expect(cal.locator('[data-journal-schedule-cut]')).toHaveCount(0);
 await page.screenshot({path:`docs/design/screens/s61-42/5-drop-notice-${width}.png`});
 await notice.getByRole('button',{name:'되돌리기'}).click();
 await expect(camp).toHaveCount(1,{timeout:15000});
 expect(row().draft.dropped??[]).toEqual([]);
 // [고치기]: 그 줄 자리에 고치기 칸이 열리고 내용 칸에 초점(한 번에 한 줄 — 다른 줄 ⋯ 없음).
 await pressMore(cal.locator('tbody tr').filter({hasText:'가상 다음 주 회의'}),'[data-journal-schedule-fix]');
 await expect(schedField(page,'title')).toBeFocused({timeout:15000});
 await expect(cal.locator('tr[data-journal-schedule-edit-row]')).toHaveCount(1);
 await expect(cal.locator('tbody details.row-more')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
// WEEKLY-아래칸파일만(사용자 22:37 "주간보고 초안 다운 / 수정본 업로드 / 수정본 다운(수정본을 업로드한 경우에만) / 수정본 교체(수정본을 업로드한 경우에만)"):
// 아래 칸 글자 단추 — 수정본 전에는 [주간보고 초안 받기]·[수정본 업로드] 둘, 올린 뒤에는 [주간보고 초안 받기]·[수정본 받기]·[수정본 교체] 셋(올리기는 없음).
// 수정본은 그 주 자료실 개인본(없으면 새 자료, 있으면 새 판)으로 저장하고 그 주 행 draft.confirmed.final 에 기록(서버). 묻지 않는다. 가짜 서버·가짜 글만.
for(const width of [412,1280])test(`[주간 정리] 아래 칸: 초안 받기·수정본 업로드 → 수정본 받기·교체만, 묻지 않고 개인본 새 판 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const bar=page.locator('#journalRoot [data-weekly-confirm-bar]'),shown=fileActs(bar);
 await expect(shown).toHaveText(['다운로드','업로드']);
 await expect(bar.locator('[data-hwpx-final-get]')).toBeHidden();await expect(bar.locator('[data-hwpx-final-swap]')).toBeHidden(); // 흐리게가 아니라 없음
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 // 한글 파일이 아니면 올리지 않는다.
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'메모.txt',mimeType:'text/plain',buffer:Buffer.from('가상')});
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('HWP(.hwp) 또는 한글 파일(.hwpx)만');
 expect(f.sent.library).toHaveLength(0);
 // 초안을 받지 않은 주에도 수정본(.hwpx)을 바로 올린다 → 새 자료(개인본) 하나, 묻지 않음.
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본.hwpx',mimeType:'application/hwp+zip',buffer:teamHwpx()});
 await expect.poll(()=>f.sent.library.length).toBe(1);
 await expect(page.locator('.kptu-ask')).toHaveCount(0);
 expect([f.sent.library[0].file.file,f.sent.library[0].category,f.sent.library[0].replace_document_id]).toEqual(['주간보고_고친본.hwpx','주간보고 개인본',undefined]);
 await expect.poll(()=>row().draft.confirmed?.final?.file_name).toBe('주간보고_고친본.hwpx');
 expect(row().draft.confirmed.document_id).toBe('doc-new');
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('"주간보고_고친본.hwpx"을(를) 이번 주 수정본으로 저장했어요. 다음 주 바탕이 돼요.');
 await expect(shown).toHaveText(['다운로드','다운로드','바꾸기']);
 await expect(bar.locator('[data-weekly-file-sub="final"]')).toHaveText(/^주간보고_고친본\.hwpx · \d+\/\d+ \d+:\d+$/);
 await expect(bar.locator('[data-hwpx-final-pick]')).toBeHidden();
 await expect(bar.locator('[data-hwpx-final-get]')).toHaveAttribute('title',/^주간보고_고친본\.hwpx · \d+\/\d+ \d+:\d+ 업로드$/);
 // [수정본 받기] = 올린 파일 그대로(자료실 그 주 개인본의 지금 판).
 const [mine]=await Promise.all([page.waitForEvent('download'),bar.locator('[data-hwpx-final-get]').click()]);
 expect(mine.suggestedFilename()).toBe('주간보고_고친본.hwpx');
 expect(readFileSync(await mine.path()).equals(Buffer.from(teamHwpx()))).toBe(true);
 expect(f.sent.open.at(-1)).toEqual({action:'hwp-open',document_id:'doc-new'});
 // [수정본 교체]: 한글에서 .hwp로 저장한 판도 그대로(내용으로 HWP 5인지 보고) — 같은 자료의 새 판.
 await bar.locator('[data-hwpx-final-swap]').click();
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본2.hwp',mimeType:'application/x-hwp',buffer:readFileSync('tests/fixtures/hwp-lab/sample.hwp')});
 await expect.poll(()=>f.sent.library.length).toBe(2);
 expect([f.sent.library[1].replace_document_id,f.sent.library[1].file.file,[...f.sent.library[1].file.bytes.subarray(0,4)]]).toEqual(['doc-new','주간보고_고친본2.hwp',[0xd0,0xcf,0x11,0xe0]]);
 await expect.poll(()=>row().draft.confirmed?.final?.file_name).toBe('주간보고_고친본2.hwp');
 // 수정본이 있는 주의 [주간보고 초안 받기]는 파일만 받는다(이번 주 최종본·자료실은 수정본 그대로).
 const [draft]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(draft.suggestedFilename()).toBe('주간보고_20261012_가상담당.hwp');
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('이번 주 최종본은 업로드한 수정본 그대로예요.');
 await page.waitForTimeout(300);
 expect(f.sent.library).toHaveLength(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// WEEKLY-주간정리다듬기 ⑤(시안 weekly-tidy.html ④): [수정]은 누르는 즉시 그 줄에 열린다 — 바탕(한글 파일)을 여는 중이어도 기다리지 않고,
// 그 주 임시저장 행(draft.titles)에 바로 저장한다. [빼기]도 바탕 없이 그 주 행(dropped)에. 바탕 파일 받기를 붙잡아 두고 본다. 가짜 서버·가짜 글만.
for(const width of [412,1280])test(`[주간 정리] 5. 주요 일정 [수정]·[빼기]는 바탕을 열지 않고 바로 ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width});
 let release;const hold=new Promise(r=>{release=r});
 await page.route(SB+'/functions/v1/document-actions',async r=>{await hold;return r.fallback();});
 await openJournal(page,width);await openWeekly(page);
 const cal=page.locator('#journalRoot [data-journal-weekly="calendar"]');
 const meet=cal.locator('tbody tr').filter({hasText:'가상 다음 주 회의'});
 await expect(meet).toHaveCount(1,{timeout:15000});
 await pressMore(meet,'[data-journal-schedule-fix]');
 await expect(schedField(page,'title')).toBeFocused({timeout:3000}); // 바탕을 기다리지 않음
 await page.screenshot({path:`docs/design/screens/s61-42/5-fix-now-${width}.png`});
 await schedField(page,'title').fill('가상 점검 회의');
 await schedField(page,'title').press('Enter');
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>row()?.draft?.titles?.find(t=>t.title==='가상 점검 회의')?.title??null,{timeout:15000}).toBe('가상 점검 회의');
 expect(row().draft.picks.items.find(i=>i.cell==='calendar')).toMatchObject({kind:'line',act:'fix'});
 await expect(cal.locator('tbody tr').filter({hasText:'가상 점검 회의'})).toHaveCount(1,{timeout:15000});
 const camp=cal.locator('tbody tr').filter({hasText:'가상 수련회'});
 await pressMore(camp,'[data-journal-schedule-drop]');
 await expect(camp).toHaveCount(0,{timeout:15000});
 await expect.poll(()=>row().draft.dropped).toEqual(['c:camp']);
 await expect(page.locator('#kptuNotice')).toContainText('일정을 뺐어요');
 release();
 // 바탕이 열린 뒤에도 같은 값(그 주 행에서 읽음).
 await openDraft(page);
 await expect(cal.locator('tbody tr').filter({hasText:'가상 점검 회의'})).toHaveCount(1);
 await expect(camp).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
for(const width of [390,1280])test(`[주간 보고 기억] [빼기]·이름 수정 → [주간보고 초안 받기] 뒤 묻지 않고 기억 → 다음 주 초안·화면에 먼저 적용 ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 await editSchedule(page,'가상 다음 주 회의');
 await expect(schedForm(page).locator('[data-journal-schedule-drop]')).toHaveCount(0); // [빼기]는 줄 ⋯ 한 곳(S48-33)
 await schedField(page,'title').fill('가상 점검 회의');
 await saveSchedule(page);
 await pressMore(weekly(page,'calendar').locator('tbody tr').filter({hasText:'가상 수련회'}),'[data-journal-schedule-drop]');
 await expect(weekly(page,'calendar').locator('tbody tr').filter({hasText:'가상 수련회'})).toHaveCount(0,{timeout:15000});
 // 이번 주 빼기는 임시저장(dropped)에 들어간다.
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.dropped,{timeout:15000}).toEqual(['c:camp']);
 // [주간보고 초안 받기]: 파일은 고친 이름, 뺀 수련회 줄은 없다. 판이 정해지면 '다음 주에도 쓸까요?'를 묻지 않고(체크되던 후보 그대로) 기억 — 이 칸 하나만 PATCH.
 expect(f.profile.patches).toEqual([]);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 const cells=report.calendar.flatMap(d=>d.items.map(i=>i.what));
 expect(cells).toEqual(['10:30 / 가상 점검 회의 / 가상 회의실']);
 expect(report.calendar.some(d=>/~/.test(d.day))).toBe(false);
 await expect(hwpx(page).locator('[data-hwpx-remember],[data-hwpx-remember-ask],[data-weekly-confirm-tab]')).toHaveCount(0);
 await expect.poll(()=>f.profile.patches).toEqual([{user_id:'eq.home-test',body:{weekly_schedule_memory:[
  {key:'가상다음주회의',origin:'가상 다음 주 회의',title:'가상 점검 회의',saved:'2026-10-12'},
  {key:'가상수련회',origin:'가상 수련회',drop:true,saved:'2026-10-12'}]}}]);
 // [주간 정리] 5. 주요 일정 화면도 같은 기억(이 주 회차에도 적용).
 const cal=weekly(page,'calendar');
 await expect.poll(()=>schedText(cal.locator('tbody .journal-weekly-what'))).toEqual(['10:30 / 가상 점검 회의 기억 / 가상 회의실']); // '기억'은 내용 줄 끝
 await expect(cal.locator('[data-journal-schedule-memory-dropped]')).toHaveCount(0); // 뺀 목록 두지 않기(S48-3b)
 // 다음 주: 같은 원래 제목 회차에 기억한 이름이 먼저, 수련회는 빠진다.
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect.poll(()=>schedText(cal.locator('tbody .journal-weekly-what'))).toEqual(['10:30 / 가상 점검 회의 기억 / 가상 회의실','14:00 / 가상 남는 일정']);
 await expect(cal.locator('tbody')).not.toContainText('가상 수련회');
 await openDraft(page);
 await editSchedule(page,'가상 점검 회의');
 await expect(schedField(page,'title')).toHaveValue('가상 점검 회의');
 await expect(schedForm(page).locator('[data-hwpx-origin]')).toHaveText('원래: 가상 다음 주 회의 / 가상 회의실');
 await expect(schedForm(page).locator('[data-hwpx-memory-tag]')).toHaveText('기억');
 await schedForm(page).locator('[data-journal-sched-cancel]').click();await expect(schedForm(page)).toHaveCount(0);
 // '기억으로 뺀 일정 n개 [이번 주만 넣기]' 접힘은 두지 않는다(S48-33 — 뺀 것 목록 없음). 파일에도 수련회는 빠진 채.
 await expect(hwpx(page).locator('[data-hwpx-memory-dropped]')).toHaveCount(0);
 const [next]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report:nextReport}=await savedHwpReport(next);
 expect(nextReport.calendar.flatMap(d=>d.items.map(i=>i.what))).toEqual(['10:30 / 가상 점검 회의 / 가상 회의실','14:00 / 가상 남는 일정 / 미정']);
 expect(f.profile.patches.every(p=>Object.keys(p.body).join()==='weekly_schedule_memory'&&p.user_id==='eq.home-test')).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 보고 기억] 칸이 아직 없으면(읽지 못함) 기억 없이 지금처럼 — [주간보고 초안 받기] 뒤 기억 쓰기 없음 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 await openJournal(page,1280);await openWeekly(page);
 await openDraft(page);
 await pressMore(weekly(page,'calendar').locator('tbody tr').first(),'[data-journal-schedule-drop]');
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.dropped?.length??0,{timeout:15000}).toBe(1);
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect(hwpx(page).locator('[data-hwpx-status]')).toContainText('다음 주 바탕으로 업무 자료에도 저장했어요');
 expect(f.errors).toEqual([]);
});

// JOURNAL-회의종류표시: 회의 종류(series_name → title, 띄어쓰기 없음·소문자)가 내 프로필의 "주간보고에 올리지 않을 종류" 목록에 있으면
// [주간 정리] 2) 회의·행사 결과와 초안 복사에서 빠진다. 목록에 없는 종류(새 종류)·행사는 올라간다. 줄 옆 ⋯ 로 종류별 빼기/다시 올리기 —
// 저장은 내 프로필 행의 이 칸 하나만 PATCH. 목록을 못 읽으면(옛 응답) 전부 올린다.
// WEEKLY-내부회의사람별: 내부 정례 회의를 빼는 단어('*상집*' 등)는 코드가 아니라 운영자 프로필 목록에만 있다(migration 20261117190000).
// KINDS_DEFAULT = 운영자 목록(옛 기본 두 종류 + 단어 여섯). 새 사람은 빈 목록.
const OPERATOR_WORDS=['*상집*','*중집*','*집행위*','*집행국*','*상무집행*','*중앙집행*'];
const KINDS_DEFAULT=['궤도집행국회의','본부집행위',...OPERATOR_WORDS];
async function kindsFixture(page,{width=390,list=KINDS_DEFAULT,readStatus=200,patchStatus=200,column=true}={}){
 const f=await weeklyFixture(page,{width});
 f.more.meetings.push(
  {id:'mk1',workspace_id:'w',title:'궤도 집행국 회의',series_name:'궤도 집행국 회의',round_no:12,meeting_at:'2026-10-05T01:00:00Z'},
  {id:'mk2',workspace_id:'w',title:'본부집행위',series_name:null,round_no:null,meeting_at:'2026-10-07T01:00:00Z'},
  {id:'mk3',workspace_id:'w',title:'궤도집행국회의',series_name:'궤도집행국회의',round_no:13,meeting_at:'2026-10-10T01:00:00Z'},
  {id:'mk4',workspace_id:'w',title:'새 회의 종류',series_name:'새 회의 종류',round_no:null,meeting_at:'2026-10-09T01:00:00Z'},
 );
 const profile={list:[...list],reads:[],patches:[]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;
  if(req.method()==='GET'&&q.get('select')==='weekly_hidden_meeting_kinds'){
   profile.reads.push(q.get('user_id'));
   if(readStatus!==200||!column)return r.fulfill({status:readStatus===200?400:readStatus,json:{message:'column does not exist'}});
   return r.fulfill({json:[{weekly_hidden_meeting_kinds:profile.list}]});
  }
  if(req.method()==='PATCH'){
   const body=req.postDataJSON();profile.patches.push({user_id:q.get('user_id'),body});
   if(patchStatus!==200)return r.fulfill({status:patchStatus,json:{message:'QA failure'}});
   profile.list=body.weekly_hidden_meeting_kinds;return r.fulfill({json:[{weekly_hidden_meeting_kinds:profile.list}]});
  }
  return r.fallback();
 });
 return {...f,profile};
}
const kindLines=page=>weekly(page,'meetings').locator('.journal-weekly-list > li');
// 줄 글(날짜+회의 이름)만: ⋯ 메뉴 안의 글자는 뺀다.
const kindTexts=page=>kindLines(page).evaluateAll(list=>list.map(li=>{const c=li.cloneNode(true);c.querySelector('details')?.remove();return c.textContent;}));
const expectKindTexts=async(page,expected)=>expect.poll(()=>kindTexts(page)).toEqual(expected);
// WEEKLY-주요일정기준 ④·WEEKLY-뺀목록삭제: 운영자 목록이면 내부 정례 회의(집행국·집행위·상집·중집)는 빠지고, 이 주에 빠진 종류 목록·[다시 올리기]는 없다.
// 줄 끝 ⋯ 의 [이 종류 늘 빼기]로 다른 종류를 서버 목록에 더한다(저장은 내 프로필 행의 이 칸 하나만 PATCH).
for(const width of [390,1280])test(`[주간 정리] 회의 종류: 내부 정례 회의는 빠지고 새 종류·행사는 남음, ⋯ [이 종류 늘 빼기]가 저장·반영됨, 뺀 목록 없음 ${width}`,async({page},info)=>{
 const f=await kindsFixture(page,{width});
 // STAB-main간헐 1129: 그 주 처음 [주간 정리]를 열면 바탕을 한 번 열어 본 뒤 칸을 다시 그린다 — 그 다시 그리기가 ⋯ 크기를 재는 순간과 겹치면
 // boundingBox()가 떨어진 옛 마디를 재어 null이었다(CI 간헐). 다른 ⋯ 시험처럼 바탕 시도가 끝난 최종 화면에서 잰다.
 await openJournal(page,width);await openWeekly(page);await settleBase(page);
 await expectKindTexts(page,['10월 6일(화)14:00 가상 기자회견','10월 8일(목)10:00 운영위원회 3차','10월 9일(금)10:00 새 회의 종류']);
 expect(f.profile.reads).toEqual(['eq.home-test']);
 await expect(weekly(page,'meetings').locator('[data-journal-kinds-off],[data-journal-kind-off]')).toHaveCount(0);
 await expect(weekly(page,'meetings')).not.toContainText('다시 올리기');
 await page.locator('#journalRoot [data-journal-status]').evaluate(e=>{e.textContent='';});
 // ⋯ 는 작게: 처음엔 메뉴 버튼이 안 보이고, 눌러야 작은 글자 버튼이 나온다.
 const more=kindLines(page).nth(1).locator('details.row-more');
 await expect(kindLines(page).nth(1).locator('[data-journal-kind-toggle]')).toBeHidden();
 await expect(more.locator('summary')).toHaveAccessibleName('줄 메뉴: 10:00 운영위원회 3차'); // RECORD-한줄 B-5: 옛 주 2) 세부 내용 ⋯ 에는 [이 종류 늘 빼기]만
 const dot=await more.locator('summary').boundingBox();expect(dot.height).toBeLessThanOrEqual(32);expect(dot.height).toBeGreaterThanOrEqual(28);expect(dot.width).toBeGreaterThanOrEqual(28);
 await more.locator('summary').click();
 const toggle=kindLines(page).nth(1).locator('[data-journal-kind-toggle]');
 await expect(toggle).toBeVisible();await expect(toggle).toHaveText('이 종류 늘 빼기');
 await expect.poll(async()=>(await toggle.boundingBox())?.height??99).toBeLessThanOrEqual(32.5);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // STAB-main간헐 1129: fullPage 사진은 찍는 동안 창 크기를 바꿔 resize가 오면 공용 지킴이(menu-dismiss.js ③)가 열린 ⋯ 를 닫았다 —
 // 그 뒤 [이 종류 늘 빼기]가 안 보여 누르기가 30초 기다리다 실패(CI 간헐). 메뉴가 열린 동안은 창 크기를 바꾸지 않는 보이는 화면 사진만 찍는다.
 await page.screenshot({path:info.outputPath(`meeting-kinds-open-${width}.png`)});
 await toggle.click();
 await expectKindTexts(page,['10월 6일(화)14:00 가상 기자회견','10월 9일(금)10:00 새 회의 종류']);
 await expect(page.locator('#journalRoot [data-journal-status]')).toHaveText("'운영위원회' 종류는 앞으로 주간 보고에서 빼요.");
 expect(f.profile.patches).toEqual([{user_id:'eq.home-test',body:{weekly_hidden_meeting_kinds:[...KINDS_DEFAULT,'운영위원회']}}]);
 expect(f.profile.patches.every(p=>Object.keys(p.body).join()==='weekly_hidden_meeting_kinds')).toBe(true);
 await expect(weekly(page,'meetings').locator('[data-journal-kinds-off],[data-journal-kind-off]')).toHaveCount(0);
 // '주간보고 기억'에도 회의 종류 목록·[다시 올리기]는 없다.
 await expect(page.locator('#journalRoot [data-journal-memory-kind],#journalRoot [data-journal-memory-part="회의 종류 빼기"]')).toHaveCount(0);
 // 하루 카드에서는 빼지 않고 흐리게 '보고 안 함'(운영자 목록의 내부 정례 회의).
 await openDayHome(page);
 await page.locator('#journalRoot [data-journal-date="2026-10-05"]').click();
 await expect(itemTexts(page,'activities')).toHaveText(['10:00 궤도 집행국 회의 12차 보고 안 함']);
 await expect(group(page,'activities').locator('li[data-journal-report-off]')).toHaveCount(1);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// QA-주간정리메뉴간헐: 늦게 도착한 읽기가 [주간 정리]를 다시 그려도 열어 둔 줄 끝 ⋯ 는 열린 채(새로 그린 ⋯), 그 안 버튼을 바로 누를 수 있다.
// (예전에는 다시 그린 ⋯ 가 닫힌 채 그려져 메뉴가 사용자가 누르기 전에 닫혔다 — CI에서 :2198·:1097 간헐 실패.) 가짜 내용만.
test('[주간 정리] 열어 둔 줄 끝 ⋯ 는 늦은 읽기로 다시 그려도 열린 채, 다른 곳을 누르면 닫힘',async({page})=>{
 const f=await kindsFixture(page,{width:1280});
 // 끝낸 할 일 읽기를 붙잡아 둔다: ⋯ 를 연 뒤에 놓아 주면 그 읽기가 도착해 [주간 정리]를 다시 그린다.
 let release;const gate=new Promise(r=>{release=r;});
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',async r=>{
  if(new URL(r.request().url()).searchParams.get('action')!=='tasks')return r.fallback();
  await gate;return r.fallback();
 });
 await openJournal(page,1280);await openWeekly(page);
 await expectKindTexts(page,['10월 6일(화)14:00 가상 기자회견','10월 8일(목)10:00 운영위원회 3차','10월 9일(금)10:00 새 회의 종류']);
 const more=kindLines(page).nth(1).locator('details.row-more');
 await more.locator('summary').click();
 await expect(more).toHaveJSProperty('open',true);
 await more.evaluate(e=>{e.__beforeRedraw=true;});
 release();
 // 다시 그려졌다(⋯ 가 새 마디) — 그래도 열린 채.
 await expect.poll(()=>more.evaluate(e=>e.__beforeRedraw===true)).toBe(false);
 await expect(more).toHaveJSProperty('open',true);
 await expect(page.locator('#journalRoot details.row-more[open]')).toHaveCount(1);
 const toggle=kindLines(page).nth(1).locator('[data-journal-kind-toggle]');
 await expect(toggle).toBeVisible();
 // 다른 곳을 누르면 닫히고, 다음 다시 그리기에서 혼자 열리지 않는다.
 await page.locator('#journalRoot [data-journal-title]').click(); // S52-34: 주간 정리 제목 줄은 읽기 프로그램용(머리줄 기간과 중복)이라 머리줄 제목을 누른다.
 await expect(more).toHaveJSProperty('open',false);
 await expect(page.locator('#journalRoot details.row-more[open]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// WEEKLY-내부회의사람별: 고정 규칙이 없어 목록을 못 읽으면(옛 응답) 추측해 빼지 않고 전부 올린다.
test('[주간 정리] 회의 종류: 목록을 못 읽으면(옛 응답) 아무것도 빼지 않고 전부 올라간다, ⋯ 종류 빼기는 없다',async({page})=>{
 const f=await kindsFixture(page,{width:1280,column:false});
 await openJournal(page,1280);await openWeekly(page);
 await expect.poll(()=>kindTexts(page)).toEqual(expect.arrayContaining(['10월 6일(화)14:00 가상 기자회견','10월 8일(목)10:00 운영위원회 3차','10월 9일(금)10:00 새 회의 종류']));
 await expect(kindLines(page)).toHaveCount(6);
 await expect(weekly(page,'meetings').locator('[data-journal-kind-toggle],[data-journal-kinds-off]')).toHaveCount(0);
 expect(f.profile.patches).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-내부회의사람별(11/17 사용자 "이건 나에게만 해당되는"): 새 사람(빈 목록)·옛 기본 두 종류만 가진 사람에게는 운영자 전용 단어가 걸리지 않는다 —
// 자기 '집행위' 회의가 주간 정리·복사 글에 들어간다. 정확히 같은 종류만 빠진다.
for(const [label,list] of [['빈 목록',[]],['옛 기본 두 종류',['궤도집행국회의','본부집행위']]])test(`[주간 정리] 회의 종류: 다른 사람(${label})에게는 내부 정례 회의 단어가 걸리지 않음`,async({page})=>{
 const f=await kindsFixture(page,{width:1280,list});
 f.more.meetings.push({id:'mk5',workspace_id:'w',title:'가상노조 집행위원회',series_name:'가상노조 집행위원회',round_no:7,meeting_at:'2026-10-08T05:00:00Z'});
 await openJournal(page,1280);await openWeekly(page);
 await expect.poll(()=>kindTexts(page)).toContain('10월 8일(목)14:00 가상노조 집행위원회 7차');
 await expect(kindLines(page)).toHaveCount(list.length?4:7);
 expect(f.profile.patches).toEqual([]);expect(f.errors).toEqual([]);
});

test('[주간 정리] 회의 종류: 저장이 실패하면 안내하고 목록은 그대로',async({page})=>{
 const f=await kindsFixture(page,{width:1280,patchStatus:500});
 await openJournal(page,1280);await openWeekly(page);await settleBase(page);
 const line=kindLines(page).filter({hasText:'새 회의 종류'});
 await line.locator('summary').click();await line.locator('[data-journal-kind-toggle]').click();
 await expect(page.locator('#journalRoot [data-journal-status]')).toHaveText('저장하지 못했어요. 다시 시도해 주세요.');
 await expect(kindLines(page)).toHaveCount(3);
 expect(f.profile.list).toEqual(KINDS_DEFAULT);
 expect(f.errors.filter(e=>!/500/.test(e))).toEqual([]);
});

test('[주간 정리] 회의 종류: 이 주 회의가 모두 뺀 종류면 줄 대신 없음 — 되살리기 목록은 없다',async({page})=>{
 const f=await kindsFixture(page,{width:1280,list:['가상기자회견','운영위원회','새회의종류','궤도집행국회의','본부집행위']});
 await openJournal(page,1280);await openWeekly(page);
 await expect(kindLines(page)).toHaveCount(0);
 await expect(weekly(page,'meetings').locator('[data-journal-weekly-empty]')).toHaveText('없음');
 await expect(weekly(page,'meetings').locator('[data-journal-kinds-off]')).toHaveCount(0);
 expect(f.profile.patches).toEqual([]);
});

// WEEKLY-사업영역세부줄 → RECORD-한줄 B-5(설계 3-1 '도입 전 주 보고 줄 보존'): 전환 주 앞 옛 주의 2) 세부 내용은 읽기 전용 —
// 그 주에 저장해 둔 draft.hand(details 손 줄·details_edits 고침·뺌)를 그대로 반영해 보이고, [+ 추가]·⋯ [수정]·[빼기]·[되돌리기]는 없다. 복사 글도 같다.
const U1='00000000-0000-4000-8000-0000000000a1',U2='00000000-0000-4000-8000-0000000000a2';
for(const width of [412,1280])test(`[주간 정리] 옛 주 2) 세부 내용 줄: 저장된 고침·뺌·손 줄 그대로 읽기 전용, 복사 글 같음 ${width}`,async({page})=>{
 const f=await weeklyFixture(page,{width});
 f.more.meetings.push(
  {id:U1,workspace_id:'w',title:'가상 정책 회의',series_name:'가상 정책 회의',round_no:2,meeting_at:'2026-10-07T01:00:00Z'},
  {id:U2,workspace_id:'w',title:'가상 현장 결의대회',series_name:null,round_no:null,meeting_at:'2026-10-09T05:00:00Z'},
  {id:'00000000-0000-4000-8000-0000000000a3',workspace_id:'w',title:'노조 상집',series_name:'노조 상집',round_no:44,meeting_at:'2026-10-05T07:00:00Z'},
 );
 // 그 주(옛 주)에 저장해 둔 2) 세부 내용 고침·뺌·손 줄.
 f.exec.rows.push({id:'xd',workspace_id:'w',week_start:'2026-10-05',carried_at:null,updated_at:'2026-10-06T01:00:00Z',items:[],draft_saved_at:'2026-10-06T03:00:00.000Z',
  draft:{v:1,base:null,me:'',me_from:'',date:'',rows:[],titles:[],hand:{details:[{id:'h1',text:'가상 손 줄'}],details_edits:[{ref:`meeting:${U1}`,text:'가상 정책 회의 2차 — 결과 요약'},{ref:`meeting:${U2}`,drop:true}]}}});
 // 운영자 목록(내부 정례 회의 단어 포함)을 읽는다 — WEEKLY-내부회의사람별.
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',r=>r.request().method()==='GET'&&new URL(r.request().url()).searchParams.get('select')==='weekly_hidden_meeting_kinds'
  ?r.fulfill({json:[{weekly_hidden_meeting_kinds:KINDS_DEFAULT}]}):r.fallback());
 await openJournal(page,width);await openWeekly(page);
 const meet=weekly(page,'meetings'),lines=meet.locator('[data-journal-detail-list] > li .weekly-flow-text');
 // 노조 상집(내부 정례 회의)·뺀 줄은 없고, 고친 줄은 고친 글, 직접 쓴 줄도 같은 모양.
 await expect(lines).toHaveText(['14:00 가상 기자회견','가상 정책 회의 2차 — 결과 요약','10:00 운영위원회 3차','가상 손 줄']);
 await expect(meet.locator(`[data-journal-detail-item="meeting:${U1}"]`)).toHaveAttribute('data-journal-detail-edited','');
 await expect(meet.locator('[data-journal-detail-hand]')).toHaveCount(1);
 // 쓰기 길 없음.
 await expect(meet.locator('[data-journal-detail-add],[data-journal-detail-fix],[data-journal-detail-drop],[data-journal-detail-reset],[data-journal-detail-input]')).toHaveCount(0);
 // 이 화면은 그 주 행·회의 원본 행에 쓰지 않는다.
 expect(f.exec.rows.find(r=>r.week_start==='2026-10-05').draft.hand.details_edits).toHaveLength(2);
 expect(f.exec.calls.filter(c=>c.method!=='GET'&&JSON.stringify(c.body??'').includes('details'))).toEqual([]);
 expect(f.writes.filter(w=>/meeting/.test(JSON.stringify(w)))).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// JOURNAL-하루개편 ⑥: 모든 줄은 누르면 원본으로. 담당조직 기록 → 그 조직 화면의 그 기록 자리(스크롤 + 잠깐 강조), 업데이트 → 보낸 자리
// (조직·프로젝트 화면)에서 강조(⋯ [원래 글 보기]는 MNU2에서 없앰). 뒤로가기 한 번이면 일지 같은 자리(같은 날·스크롤·초점)로.
// PC(1280)는 조직·프로젝트 화면으로 옮겨 가고(기록 1칸, 상단 줄 ←와 같은 길), 폰(390)은 일지 위에 그 화면 창이 열린다(창 기록 1칸).
async function originals(page,f){
 // 조직·프로젝트 상세가 읽는 것(일지 읽기와 다른 조건)만 여기서 답한다.
 const orgRow=id=>({...f.more.orgs.find(o=>o.id===id),aliases:null,description:null,organization_type:null,representative_name:null,contact:null,member_count:null,recent_month_summary:null,year_summary:null,created_by:'home-test',updated_at:at});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations'&&/^eq\./.test(u.searchParams.get('id')||''),r=>r.fulfill({json:[orgRow(new URL(r.request().url()).searchParams.get('id').slice(3))]}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates'&&/^eq\./.test(u.searchParams.get('organization_id')||''),r=>{const id=new URL(r.request().url()).searchParams.get('organization_id').slice(3);return r.fulfill({json:f.more.orgUpdates.filter(x=>x.organization_id===id)});});
 const note=id=>{const n=f.rows.find(x=>x.id===id);return {id:n.id,workspace_id:'w',occurred_at:n.occurred_at,raw_text:n.raw_text};};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links'&&(u.searchParams.has('organization_id')||u.searchParams.has('project_id'))&&!u.searchParams.has('google_task_id'),r=>{
  const q=new URL(r.request().url()).searchParams,key=q.has('organization_id')?'organization_id':'project_id',ids=q.get(key).replace(/^(eq\.|in\.\()/,'').replace(/\)$/,'').split(',');
  return r.fulfill({json:f.more.links.filter(l=>ids.includes(l[key])).map(l=>({...l,note:note(l.note_id)}))});
 });
 // 회의 화면 자기 목록(전체 회의). APP-낭비줄이기 ①: 목록은 select=* 대신 쓰는 열만 받으므로 둘 다 받는다.
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_meetings'&&/^(\*|id,)/.test(u.searchParams.get('select')||'')&&!u.searchParams.has('id'),r=>r.fulfill({json:f.more.meetings}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_meetings'&&/^eq\./.test(u.searchParams.get('id')||''),r=>{const id=new URL(r.request().url()).searchParams.get('id').slice(3);return r.fulfill({json:f.more.meetings.filter(m=>m.id===id)});});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_project_progress_updates'&&u.searchParams.has('project_id'),r=>r.fulfill({json:f.more.progress.map(x=>({...x,workstream_id:null}))}));
}
const flashed=(page,sel)=>expect.poll(()=>page.evaluate(s=>{const e=document.querySelector(s);if(!e||!e.getClientRects().length)return 'none';const b=e.getBoundingClientRect();return e.hasAttribute('data-journal-flash')&&b.top>=0&&b.top<innerHeight-24?'lit':'dark';},sel)).toBe('lit');
// 하루 카드가 다 읽힌 뒤(불러오는 중 없음)에 누른다.
// 연 화면 유지(S48-47): 이미 열린 홈을 다시 누르면 기다림 표시 없이 뒤에서 다시 읽으므로, 그 다시 읽기가 끝난(data-journal-refreshing 없음) 뒤에 잰다.
const settled=async page=>{await expect(page.locator('#journalRoot[data-journal-refreshing]')).toHaveCount(0);await expect(page.locator('#journalRoot [data-journal-day] [data-wait]')).toHaveCount(0);};
const backToJournal=async(page,{pressed,scroll})=>{
 await expect(page.locator('#homeView')).toBeVisible();await expectJournalDay(page,'10월 6일 화요일');
 await expect(page.locator('#wdModal:not(.hidden),#ps3DetailModal:not(.hidden)')).toHaveCount(0);
 await expect(pressed).toBeFocused();
 await expect.poll(()=>page.evaluate(()=>Math.round(scrollY))).toBe(scroll);
};
// MNU2(요청 #3791, RC1-08·MN3): 조직·사업에 보낸 업데이트 줄에는 항목 1개짜리 ⋯ [원래 글 보기]를 두지 않는다 — 줄 글을 누르면 그 조직 화면이 열린다.
for(const width of [412,884,1440])test(`[업무일지] 조직 소식 줄에는 항목 1개짜리 ⋯가 없다(줄 글 누르기가 원본 길) ${width}`,async({page})=>{
 const f=await fixture(page,{width,height:700});await originals(page,f);await openJournal(page,width);await settled(page);
 const line=group(page,'orgs').locator('li',{hasText:'안녕하세요 위원장님'});
 await expect(line).toHaveCount(1);
 await expect(line.locator('.row-more, details, [data-journal-original]')).toHaveCount(0);
 await expect(line.getByRole('button',{name:'원래 글 보기'})).toHaveCount(0);
 await expect(line.locator('.journal-item-open')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
for(const width of [390,1280])test(`[업무일지] 누르면 원본: 담당조직 기록·조직으로 보낸 업데이트는 그 자리에서 강조, 사업 기록은 사업영역 화면, 뒤로가기 한 번이면 일지 그 자리 ${width}`,async({page},info)=>{
 const f=await fixture(page,{width,height:700});await originals(page,f);await openJournal(page,width);await settled(page);
 // ① 담당조직 화면에서 쓴 기록 → 그 조직 화면, 그 기록이 화면 안에 강조.
 const orgRecord=group(page,'orgs').locator('.journal-item-open',{hasText:'조직 화면에서 쓴 업데이트'});
 await orgRecord.scrollIntoViewIfNeeded();const scroll=await page.evaluate(()=>Math.round(scrollY));
 const reads=f.reads.length;
 await orgRecord.click();
 if(width>=761)await expect(page.locator('#teamView')).toBeVisible();else await expect(page.locator('#homeView')).toBeVisible();
 await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toContainText('나 지역 모임');
 await flashed(page,'#wdUpdates [data-wd-up="u1"]');
 await page.screenshot({path:info.outputPath(`journal-open-org-${width}.png`)});
 await page.goBack();
 await backToJournal(page,{pressed:orgRecord,scroll});
 // 돌아올 때 일지를 다시 읽지 않는다(같은 카드 그대로).
 expect(f.reads.filter(q=>q.table||q.kind).slice(reads).filter(q=>(q.kind==='eq.diary'&&String(q.journal_day).startsWith('gte.'))||q.table==='app_meetings')).toEqual([]);
 // ② 조직으로 보낸 업데이트 → 그 조직 화면의 연결 기록에서 강조.
 const linked=group(page,'orgs').locator('.journal-item-open',{hasText:'안녕하세요 위원장님'});
 await linked.click();
 await expect(page.locator('#wdTitle')).toContainText('가상 노동조합');
 await flashed(page,'#wdUpdates [data-basket-link="l1"]');
 await page.goBack();await expect(page.locator('#homeView')).toBeVisible();await expect(page.locator('#wdModal:not(.hidden)')).toHaveCount(0);
 // ③ 사업 기록 → 그 프로젝트(사업영역) 화면. MTG-프로젝트합치기 결정 ⑥: 상세 기록 목록은 옛 진행 기록 줄을 그리지 않아
 // 그 기록 줄도, 강조할 줄도 없다(화면만 열린다).
 const progress=group(page,'business').locator('.journal-item-open',{hasText:'진행상황 업데이트'});
 await progress.click();
 if(width>=761)await expect(page.locator('#projectsView')).toBeVisible();
 await expect(page.locator('#ps3DetailModal')).toBeVisible();
 await expect(page.locator('#ps3Body')).toHaveAttribute('data-project','p');await expect(page.locator('#ps3Body [data-ps3-records]')).toBeVisible();
 await expect(page.locator('#ps3Body [data-ps3-record]')).toHaveCount(0);await expect(page.locator('#ps3Body [data-journal-flash]')).toHaveCount(0);
 await page.goBack();
 await expect(page.locator('#homeView')).toBeVisible();await expect(page.locator('#ps3DetailModal:not(.hidden)')).toHaveCount(0);await expect(progress).toBeFocused();

 // ④ (MNU2) 조직 소식 줄에 ⋯ [원래 글 보기]는 없다 — 위 ②가 줄 글 누르기로 그 조직의 연결 기록을 연다.
 await expect(group(page,'orgs').locator('li',{hasText:'안녕하세요 위원장님'}).locator('.row-more')).toHaveCount(0);
 // ⑤ 회의·활동 결과 → 그 회의 결과(PC 회의 화면 오른쪽 칸, 폰 회의 결과 창).
 await itemTexts(page,'activities').first().click();
 if(width>=761){await expect(page.locator('#meetingsView')).toBeVisible();await expect(page.locator('#meetingList #mcolResult')).toHaveAttribute('data-meeting-result','m1');}
 else await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
 await page.goBack();
 await expect(page.locator('#homeView')).toBeVisible();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// JOURNAL-할일바로처리 (2026-10-22 22:37, 시안 22:29): 할 일 줄 = 동그라미(완료) + 글 + ⋯. 완료·되돌리기·삭제는 할 일 화면의 기존 요청(toggle·delete),
// [내일로]·[기한 바꾸기]는 수정 창이 보내는 update, [고치기]는 할 일 화면의 수정 창 그대로. 목록은 이 도우미의 가변 상태에서 답한다.
async function mockTasks(page,{failToggle=false}={}){
 const state=[
  {id:'t-done',title:'보도자료 배포',status:'completed',completed:'2026-10-06T00:10:00Z',taskListId:'@default'},
  {id:'t-open',title:'남은 할 일',status:'needsAction',due:'2026-10-07',taskListId:'@default'},
  {id:'t-today',title:'오늘 마감 할 일',status:'needsAction',due:'2026-10-06T00:00:00.000Z',taskListId:'@default'},
  {id:'t-late',title:'기한 지난 일',status:'needsAction',due:'2026-10-05T00:00:00.000Z',taskListId:'@default'},
 ];
 const calls={tasks:0,toggle:[],update:[],delete:[]};
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-tasks',async r=>{
  const url=new URL(r.request().url()),a=url.searchParams.get('action'),post=r.request().method()==='POST'?r.request().postDataJSON():null;
  const find=id=>state.find(t=>t.id===id);
  if(a==='tasks'){calls.tasks++;return r.fulfill({json:{tasks:state.map(t=>({...t})),needs_reconnect:false}});}
  if(a==='toggle'){
   calls.toggle.push(post);
   if(failToggle)return r.fulfill({status:500,json:{error:'QA failure'}});
   const t=find(post.task_id);Object.assign(t,post.completed?{status:'completed',completed:'2026-10-06T01:00:00.000Z'}:{status:'needsAction',completed:null});
   return r.fulfill({json:{ok:true,task:{...t}}});
  }
  if(a==='update'){
   calls.update.push(post);
   const t=find(post.task_id);Object.assign(t,{title:post.title,notes:post.notes,due:post.due?`${post.due}T00:00:00.000Z`:null});
   return r.fulfill({json:{ok:true,task:{...t}}});
  }
  if(a==='delete'){calls.delete.push(post);state.splice(state.indexOf(find(post.task_id)),1);return r.fulfill({json:{ok:true}});}
  return r.fallback();
 });
 return {state,calls};
}
const taskRowOf=(page,key,id)=>group(page,key).locator(`li[data-journal-task="${id}"]`);
const menuItems=page=>page.locator('#journalTaskMenu button');
const toastText=page=>page.locator('#toast');
// 동그라미 → 완료 요청 1번 → 그 줄이 한 일로 → 알림 [되돌리기] → 완료 취소 요청 1번 → 다시 할 일에.
for(const width of [390,1280])test(`[업무일지] 할 일 동그라미: 누르면 완료 요청 한 번·한 일로 이동, 알림 [되돌리기]는 완료 취소 ${width}`,async({page},info)=>{
 const f=await fixture(page,{width});const m=await mockTasks(page);
 await openJournal(page,width);
 await expectTodo(page,['오늘 마감 할 일']);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 const circle=taskRowOf(page,'todo','t-today').locator('.journal-check');
 await expect(circle).toHaveAttribute('aria-label','오늘 마감 할 일 완료');
 // 점(•)이 아니라 동그라미: 줄 앞 글자 없음, 28px 칸 안에 18px 동그라미.
 // 업무일지는 자료가 올 때마다 할 일 칸을 다시 그린다. 붙어 있는 줄에서 읽고 잰다.
 await expect.poll(()=>pseudoContent(taskRowOf(page,'todo','t-today'))).toBe('none');
 const box=await laidOutBox(circle);expect(box.width).toBeLessThanOrEqual(32);expect(box.height).toBeLessThanOrEqual(32);
 await circle.click();
 await expect(itemTexts(page,'todo')).toHaveCount(0);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포','오늘 마감 할 일']);
 expect(m.calls.toggle).toEqual([{action:'toggle',task_list_id:'@default',task_id:'t-today',completed:true}]);
 const undo=page.locator('[data-undo-notice]');
 await expect(undo).toContainText("'오늘 마감 할 일'을 끝냈어요.");
 await page.screenshot({path:info.outputPath(`journal-done-${width}.png`)});
 await undo.getByRole('button',{name:'되돌리기'}).click();
 await expect(undo).toContainText('다시 할 일로 돌려놨어요.');
 await expectTodo(page,['오늘 마감 할 일']);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 expect(m.calls.toggle.map(c=>c.completed)).toEqual([true,false]);
 await expect(undo).toHaveCount(0,{timeout:6000});
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[업무일지] 할 일 동그라미: 저장이 실패하면 줄이 할 일에 그대로 돌아오고 알림이 뜬다 390',async({page})=>{
 const f=await fixture(page,{width:390});const m=await mockTasks(page,{failToggle:true});
 await openJournal(page,390);
 await taskRowOf(page,'todo','t-today').locator('.journal-check').click();
 await expect(toastText(page)).toBeVisible();
 await expectTodo(page,['오늘 마감 할 일']);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 expect(m.calls.toggle.length).toBe(1);
 expect(f.writes).toEqual([]);
});
// ⋯: 할 일은 [내일로·기한 바꾸기·고치기·지우기], 한 일은 [다시 할 일로·고치기]. PC(1024px~)는 마우스를 올렸거나 초점이 있는 줄에만 보이고, 폰은 늘 보인다.
for(const width of [390,1280])test(`[업무일지] 줄 ⋯: 메뉴 항목, PC는 올린 줄·초점 줄에만 보이고 폰은 늘 보임 ${width}`,async({page},info)=>{
 const f=await fixture(page,{width});await mockTasks(page);
 await openJournal(page,width);
 const rowA=taskRowOf(page,'todo','t-today'),more=rowA.locator('.journal-more-btn');
 const opacity=loc=>loc.evaluate(e=>getComputedStyle(e).opacity);
 await expect(more).toHaveAccessibleName('오늘 마감 할 일 더 보기');
 const doneMore=taskRowOf(page,'done','t-done').locator('.journal-more-btn');
 if(width>=761){
  await page.mouse.move(5,5);
  await expect.poll(()=>opacity(more)).toBe('0');await expect.poll(()=>opacity(doneMore)).toBe('0');
  await rowA.hover();await expect.poll(()=>opacity(more)).toBe('1');await expect.poll(()=>opacity(doneMore)).toBe('0');
  await page.mouse.move(5,5);await expect.poll(()=>opacity(more)).toBe('0');
  await rowA.locator('.journal-item-open').focus();await expect.poll(()=>opacity(more)).toBe('1');
  await page.keyboard.press('Tab');await expect(more).toBeFocused();
  await page.keyboard.press('Enter');
 }else{
  await expect.poll(()=>opacity(more)).toBe('1');await expect.poll(()=>opacity(doneMore)).toBe('1');
  await expect(more).toBeVisible();
  await more.click();
 }
 await expect(menuItems(page)).toHaveText(['내일로','기한 바꾸기','수정','파일 붙이기','삭제']);
 await page.screenshot({path:info.outputPath(`journal-menu-${width}.png`)});
 for(const b of await menuItems(page).all()){const h=(await b.boundingBox()).height;expect(h).toBeLessThanOrEqual(40);}
 await page.keyboard.press('Escape');await expect(page.locator('#journalTaskMenu')).toBeHidden();
 await doneMore.click();
 await expect(menuItems(page)).toHaveText(['다시 할 일로','수정','파일 붙이기','삭제']);
 await page.keyboard.press('Escape');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// PC 우클릭: 줄을 오른쪽 눌러도 그 줄의 ⋯ 메뉴(UI-우클릭메뉴 규칙).
test('[업무일지] 줄 우클릭은 그 줄의 ⋯ 메뉴를 연다 1280',async({page})=>{
 const f=await fixture(page,{width:1280});await mockTasks(page);
 await openJournal(page,1280);
 await taskRowOf(page,'todo','t-today').locator('.journal-item-open').click({button:'right'});
 await expect(menuItems(page)).toHaveText(['내일로','기한 바꾸기','수정','파일 붙이기','삭제']);
 await page.keyboard.press('Escape');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// [내일로]: 수정 창과 같은 update 로 기한만 내일, 알림은 잠깐 떴다 사라지고 목록 아래에 남는 줄은 없다. [기한 바꾸기]: 달력 칸 → [바꾸기].
for(const width of [390,1280])test(`[업무일지] 줄 ⋯ 내일로·기한 바꾸기: update 요청으로 기한만, 작은 알림은 잠깐 뜨고 사라짐 ${width}`,async({page})=>{
 const f=await fixture(page,{width});const m=await mockTasks(page);
 await openJournal(page,width);
 await expect(page.locator('#journalRoot [data-journal-task-status]')).toHaveCount(0);
 const open=async(key,id)=>{const row=taskRowOf(page,key,id);await row.hover();await row.locator('.journal-more-btn').click();};
 await open('todo','t-today');await menuItems(page).filter({hasText:'내일로'}).click();
 await expect(toastText(page)).toHaveText("'오늘 마감 할 일' 기한을 내일로 옮겼어요.");
 expect(m.calls.update).toEqual([{action:'update',task_id:'t-today',task_list_id:'@default',title:'오늘 마감 할 일',notes:'',due:'2026-10-07'}]);
 await expect(itemTexts(page,'todo')).toHaveCount(0);
 await expect(group(page,'todo').locator('[data-wait-empty]')).toHaveText('없음');
 await expect(page.locator('#journalRoot [data-journal-task-status]')).toHaveCount(0);
 await expect(toastText(page)).toBeHidden({timeout:6000});
 // 수요일: 원래 수요일 마감 + 옮긴 것. 그 줄의 기한을 달력 칸으로 금요일로.
 await date(page,'2026-10-07').click();await expectTodo(page,['남은 할 일','오늘 마감 할 일']);
 await open('todo','t-open');await menuItems(page).filter({hasText:'기한 바꾸기'}).click();
 // TASK-바로처리통일 → TASK-기한창: 기한 목록은 모든 할 일 줄이 같은 것(task-due-pick.js), [날짜 선택…]은 기기 달력.
 await pickDueDate(page,'2026-10-09',{from:'2026-10-07'});
 await expect(toastText(page)).toHaveText("'남은 할 일' 기한을 10월 9일(금)로 바꿨어요.");
 expect(m.calls.update[1]).toEqual({action:'update',task_id:'t-open',task_list_id:'@default',title:'남은 할 일',notes:'',due:'2026-10-09'});
 await expectTodo(page,['오늘 마감 할 일']);
 await date(page,'2026-10-09').click();await expectTodo(page,['남은 할 일']);
 // Esc 는 요청 없이 닫는다.
 await open('todo','t-open');await menuItems(page).filter({hasText:'기한 바꾸기'}).click();
 await expect(dueBox(page)).toBeVisible();
 await page.keyboard.press('Escape');await expect(dueBox(page)).toHaveCount(0);
 await expect(taskRowOf(page,'todo','t-open').locator('.journal-more-btn')).toBeFocused();
 expect(m.calls.update.length).toBe(2);
 // 기한 지난 것(10/5): '오늘 한 장' '못 한 것' 줄(HOME-오늘한장)을 펼치면 같은 할 일 줄·같은 ⋯.
 await date(page,'2026-10-06').click();
 const overdue=await openSheetRow(page,'missed');
 await expect(overdue.locator('[data-sheet-count]')).toHaveText('1');await expect(overdue.locator('li').first()).toBeVisible();
 await expect(overdue.locator('.journal-item-open')).toHaveText(['기한 지난 일']);
 await expect(overdue.locator('[data-journal-task-due]')).toHaveText(['지남 10.5']);
 await overdue.locator('li').first().locator('.journal-check').click();
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포','기한 지난 일']);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// [지우기]: 확인 한 번(할 일 삭제 규칙대로) 뒤 delete 요청 1번. 취소하면 요청 없음.
for(const width of [390,1280])test(`[업무일지] 줄 ⋯ 삭제: 확인 한 번, 취소하면 그대로, 확인하면 delete 요청 ${width}`,async({page})=>{
 const f=await fixture(page,{width});const m=await mockTasks(page);const dialogs=[];
 await openJournal(page,width);
 const row=taskRowOf(page,'todo','t-today');
 await row.hover();await row.locator('.journal-more-btn').click();await menuItems(page).filter({hasText:'삭제'}).click();
 dialogs.push(await answerAsk(page,false));expect(dialogs[0]).toBe('이 Google 할 일을 삭제할까요?');
 expect(m.calls.delete).toEqual([]);await expectTodo(page,['오늘 마감 할 일']);
 await row.hover();await row.locator('.journal-more-btn').click();await menuItems(page).filter({hasText:'삭제'}).click();
 dialogs.push(await answerAsk(page,true));
 await expect(itemTexts(page,'todo')).toHaveCount(0);
 expect(dialogs.length).toBe(2);expect(m.calls.delete).toEqual([{action:'delete',task_list_id:'@default',task_id:'t-today'}]);
 await expect(toastText(page)).toHaveText('할 일을 삭제했어요.');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// 한 일 ⋯: [다시 할 일로]는 완료 취소 요청, 되돌리기 알림 없이 짧은 알림.
for(const width of [390,1280])test(`[업무일지] 한 일 ⋯ 다시 할 일로: 완료 취소 요청 한 번, 줄이 할 일로 ${width}`,async({page})=>{
 const f=await fixture(page,{width});const m=await mockTasks(page);
 await openJournal(page,width);
 await expect(itemTexts(page,'done')).toHaveText(['보도자료 배포']);
 const row=taskRowOf(page,'done','t-done');await row.hover();await row.locator('.journal-more-btn').click();
 await menuItems(page).filter({hasText:'다시 할 일로'}).click();
 await expect(toastText(page)).toContainText('다시 할 일로 돌려놨어요.');
 expect(m.calls.toggle.map(c=>[c.task_id,c.completed])).toEqual([['t-done',false]]);
 await expect(itemTexts(page,'done')).toHaveCount(0);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
// [고치기]: 할 일 화면의 수정 창(#gtTaskModal) 그대로. 저장하면 update 요청, 닫으면 일지 줄이 새 제목으로.
for(const width of [390,1280])test(`[업무일지] 줄 ⋯ 수정: 할 일 화면의 수정 창이 열리고 저장하면 줄이 따라 바뀜(한 일도 같은 창) ${width}`,async({page})=>{
 const f=await fixture(page,{width});const m=await mockTasks(page);
 await openJournal(page,width);
 const row=taskRowOf(page,'todo','t-today');await row.hover();await row.locator('.journal-more-btn').click();
 await menuItems(page).filter({hasText:'수정'}).click();
 const modal=page.locator('#gtTaskModal');await expect(modal).toBeVisible();
 await expect(modal.locator('#gtEditTitle')).toHaveValue('오늘 마감 할 일');
 await modal.locator('#gtEditTitle').fill('오늘 마감 할 일 수정됨');
 await modal.locator('#gtSaveBtn').click();
 await expect.poll(()=>m.calls.update.length).toBe(1);
 expect(m.calls.update[0]).toMatchObject({action:'update',task_id:'t-today',title:'오늘 마감 할 일 수정됨'});
 await expect(modal).toBeHidden();
 await expectTodo(page,['오늘 마감 할 일 수정됨']);
 // 한 일 줄도 같은 창.
 const done=taskRowOf(page,'done','t-done');await done.hover();await done.locator('.journal-more-btn').click();
 await menuItems(page).filter({hasText:'수정'}).click();
 await expect(modal).toBeVisible();await expect(modal.locator('#gtEditTitle')).toHaveValue('보도자료 배포');
 await modal.getByRole('button',{name:'닫기'}).first().click().catch(()=>{});
 expect(f.writes).toEqual([]);
});
// 줄의 글을 누르면 그 할 일이 할 일 화면에 열리는 것은 그대로.
test('[업무일지] 할 일 줄의 글을 누르면 홈 위에 그 할 일 창 1280',async({page})=>{
 const f=await fixture(page,{width:1280});await mockTasks(page);
 await openJournal(page,1280);
 await itemTexts(page,'done').click();
 await expect(page.locator('#gtTaskModal')).toBeVisible();await expect(page.locator('#homeView')).toBeVisible();await expect(page.locator('#tasksView')).toBeHidden();
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// JOURNAL-하루개편 ④: 주간보고에 안 올리는 회의 종류(app_profiles.weekly_hidden_meeting_kinds)는 하루 카드에서 흐리게 '보고 안 함',
// 결과가 있으면 제목 아래 요약 한 줄, 없으면 옅게 '결과 아직 없음'.
test('[업무일지] 회의·활동 결과: 보고 안 함 종류는 흐리게, 결과 요약 한 줄 / 결과 아직 없음 390',async({page})=>{
 const f=await kindsFixture(page,{width:390});
 f.more.meetings.find(m=>m.id==='m1').transcript_text='\n가상 기자회견 결과 첫 줄\n둘째 줄';
 await openJournal(page,390);
 await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
 await expect(group(page,'activities').locator('.journal-item-summary')).toHaveText(['가상 기자회견 결과 첫 줄']);
 await date(page,'2026-10-05').click();
 const off=group(page,'activities').locator('li[data-journal-report-off]');
 await expect(off).toHaveCount(1);await expect(off).toContainText('보고 안 함');await expect(off.locator('[data-journal-no-result]')).toHaveText('결과 아직 없음');
 expect(Number(await off.evaluate(e=>getComputedStyle(e).opacity))).toBeLessThan(1);
 // 주간보고 재료 순서는 보고서 순서(회의·활동 결과 → 사업 소식 → 조직 소식).
 await date(page,'2026-10-06').click();
 await expect(page.locator('#journalRoot [data-journal-report] [data-journal-group]')).toHaveCount(3);
 expect(await page.locator('#journalRoot [data-journal-report] [data-journal-group]').evaluateAll(els=>els.map(e=>e.dataset.journalGroup))).toEqual(['activities','business','orgs']);
 expect(f.errors).toEqual([]);
});

// WEEKLY-메뉴짝짓기 P6(설계 3.3): [주간 정리] 4. 조직보고 = 담당조직 '이번 주 조직보고'와 같은 부품·같은 줄(app_weekly_org_lines).
// 내 담당조직 전부(앱 순서), 넣은 줄·흐린 제안 줄([✓ 넣기]), 넣은 줄 1줄 이하인 조직은 지난주 줄을 펼쳐 [가져오기]·[지난주 모두 가져오기].
// AI 요약 버튼([요약 만들기]·[요약 고치기])은 없다. 복사·한글 파일은 넣은 줄을 쓴다. 이 주 = 10.5~10.11, 지난주 = 9.28~10.4. 이름은 모두 합성.
const OA='aaaaaaaa-0000-4000-8000-00000000000a',OB='bbbbbbbb-0000-4000-8000-00000000000b';
const WL=(id,org,week,day,body,state='in',x={})=>({id,organization_id:org,week_start:week,day,end_day:null,body,sort_order:0,state,origin:'user',edited:false,source_update_ids:[],source_note_ids:[],source_status_ids:[],updated_at:'2026-10-05T00:00:00Z',...x});
async function weekLinesFixture(page,{width,seed,hwpx=false,team}={}){
 const f=hwpx?await hwpxFixture(page,{width,...(team?{team}:{})}):await fixture(page,{width});
 const ids={o1:OA,o2:OB};
 for(const o of f.more.orgs)o.id=ids[o.id]||o.id;
 for(const l of f.more.links)l.organization_id=ids[l.organization_id]||l.organization_id;
 for(const u of f.more.orgUpdates)u.organization_id=ids[u.organization_id]||u.organization_id;
 for(const a of f.more.assignees)a.organization_id=ids[a.organization_id]||a.organization_id;
 const db={rows:(seed??[
  WL('l1',OA,'2026-10-05','2026-10-06','가상 교섭 상견례'),WL('l2',OA,'2026-10-05','2026-10-07','가상 찬반투표 간담회'),
  WL('l3',OA,'2026-10-05','2026-10-08','가상 선전전 참가','suggested',{origin:'plain',sort_order:2}),
  WL('p1',OB,'2026-09-28','2026-09-30','가상 지난주 설명회'),WL('p2',OB,'2026-09-28','2026-10-02','가상 지난주 간담회',undefined,{sort_order:1}),
 ]).map(r=>({...r})),posts:[],patches:[],seq:0},ai=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_org_lines',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,m=req.method(),eq=k=>{const v=q.get(k);return v&&v.startsWith('eq.')?v.slice(3):null};
  if(m==='GET'){const id=eq('id'),wk=eq('week_start'),org=q.get('organization_id')||'';return r.fulfill({json:db.rows.filter(x=>id?x.id===id:x.week_start===wk&&org.includes(x.organization_id))})}
  if(m==='POST'){const list=[].concat(req.postDataJSON());db.posts.push(...list);const made=list.map(b=>({...WL('n'+(++db.seq),b.organization_id,b.week_start,null,''),...b,updated_at:'2026-10-06T0'+db.seq+':00:00Z'}));db.rows.push(...made);return r.fulfill({status:201,json:made})}
  if(m==='PATCH'){const b=req.postDataJSON(),id=eq('id'),at=eq('updated_at');db.patches.push({id,...b});const hit=db.rows.filter(x=>x.id===id&&(!at||x.updated_at===at));hit.forEach(x=>Object.assign(x,b,{updated_at:'2026-10-06T09:00:0'+db.seq+'Z'}));return r.fulfill({json:hit})}
  return r.fulfill({status:405,json:{}});
 });
 await page.route(SB+'/functions/v1/ai-assist',r=>{const body=r.request().postDataJSON();if(['org_summary','org_week_lines'].includes(body?.kind))ai.push(body);return r.fallback();});
 return {...f,db,ai};
}
const orgTable=page=>page.locator('#journalRoot [data-weekly-flow-cells="orgs"]');
const orgRow=(page,id)=>orgTable(page).locator(`[data-wl-org-row="${id}"]`);
// ORG-기록하나로 O-6(설계 docs/design/record-one.md 3-1 '도입 전 주 보고 줄 보존'): 전환 주(11.9) 앞 주의 4. 조직보고는 옛 주별 표의 넣은 줄을
// 조직보고 창이 읽기 전용으로 보여 준다(작은 '옛 보고'). 제안 줄·지난주 가져오기·줄 ⋯·[+ 쓰기]·[↗] 없음, 표 쓰기 0. 복사 글은 넣은 줄 그대로.
for(const width of [390,1280])test(`[주간 정리] 4. 조직보고(옛 주): 옛 표 넣은 줄만 읽기 전용, 제안·가져오기·쓰기 없음, 복사 같음 ${width}`,async({page},info)=>{
 const f=await weekLinesFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 const orgs=weekly(page,'orgs');
 await expect(orgTable(page).locator('[data-wl-table]')).toBeVisible();
 await expect(orgTable(page)).toContainText('옛 보고');
 await expect(orgTable(page).locator('.wl-org')).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(orgs.locator('[data-journal-org-ai-run],[data-journal-org-edit-open]')).toHaveCount(0);
 const a=orgRow(page,OA),b=orgRow(page,OB);
 // 가상 노동조합: 넣은 줄 2(제안 줄 l3은 보이지 않음), 날짜 오름차순. 나 지역 모임: 그 주 줄 없음(지난주 줄을 끌어오지 않음).
 await expect(a.locator('.wl-text')).toHaveText(['가상 교섭 상견례','가상 찬반투표 간담회']);
 await expect(b.locator('.wl-text')).toHaveCount(0);
 await expect(orgTable(page).locator('tbody').locator('.wl-line.is-sug,[data-wl-take-all],[data-rw-add],[data-wl-src],.row-more')).toHaveCount(0); // 표 위 [⋯](줄 순서)만 남음
 expect(f.db.posts).toEqual([]);expect(f.db.patches).toEqual([]);
 expect(f.ai.filter(x=>['org_summary','org_week_lines'].includes(x.kind))).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
test('[주간 정리] 4. 조직보고: 표가 아직 없으면(404) 예전 칸 줄 그대로, AI 요약 버튼 없음',async({page})=>{
 const f=await fixture(page,{width:1280});
 await openJournal(page,1280);await openWeekly(page);
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"] [data-wl-table]')).toHaveCount(0);
 await expect(weekly(page,'orgs').locator('[data-journal-org-ai-run],[data-journal-org-edit-open]')).toHaveCount(0);
 await openRecords(page,'orgs');
 await expect(weekly(page,'orgs').locator('[data-journal-org] > .journal-org-name')).toHaveText(['가상 노동조합','나 지역 모임','미분류']);
 expect(f.errors).toEqual([]);
});
test('[주간 정리] 4. 조직보고: 한글 파일의 4. 산하조직 칸은 넣은 줄(제안 줄은 빠짐)',async({page})=>{
 const f=await weekLinesFixture(page,{width:1280,hwpx:true});
 await openJournal(page,1280);await openWeekly(page);
 await expect(orgRow(page,OA).locator('.wl-text')).toHaveText(['가상 교섭 상견례','가상 찬반투표 간담회']); // 옛 주: 제안 줄은 보이지 않는다(O-6)
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 const org=report.orgs.find(o=>o.org.join(' ')==='가상 노동조합');
 expect(org.status).toEqual(['- 10.6. 가상 교섭 상견례','- 10.7. 가상 찬반투표 간담회']);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// ORG-기록하나로 O-6(설계 docs/design/record-one.md 2-8·4절 '한글 파일'): 전환 주(11.9)부터 한글 파일 4. 1) 칸 = 화면 조직보고 창 줄 그대로(날짜 오름차순),
// [확정] 이 개인 확정본 저장에 성공한 직후 그 창 결과를 사진(app_report_snapshots, 주당 1행)으로 남긴다(처음 = 고치기 0건 → 넣기). 이름·글은 합성 값.
for(const width of [390,1280])test(`[주간 정리] 4. 조직보고(전환 주부터): 한글 파일 4. 1) = 창 줄 그대로, 초안 받기(개인본 저장) 뒤 그 줄로 사진 저장 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 const rec=(id,day,text)=>({id,organization_id:OA,occurred_at:`${day}T03:00:00Z`,raw_text:text,detail_text:null,doc:null,end_day:null,source_kind:null,created_at:`${day}T03:00:00Z`});
 f.more.orgUpdates.push(rec('r-now','2026-11-17','가상 창 교섭'),rec('r-past','2026-11-03','가상 지난 기록'),rec('r-old','2026-09-01','가상 창 밖 기록'));
 const snaps=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{
  const m=r.request().method();if(m==='GET')return r.fulfill({json:[]});
  const b=r.request().postDataJSON();snaps.push({m,url:r.request().url(),...b});
  return m==='PATCH'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:b.week_start,confirmed_at:'2026-11-17T05:00:00Z'}]});
 });
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 await expect(orgRow(page,OA)).toContainText('가상 창 교섭');await expect(orgRow(page,OA)).toContainText('가상 지난 기록');
 await expect(orgRow(page,OA)).not.toContainText('가상 창 밖 기록');
 await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible(); // 사업요약 창이 다 그려진 뒤(그 전엔 파일을 만들지 않고 '아직' 한 줄)
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual(['- 11.3. 가상 지난 기록','- 11.17. 가상 창 교섭']);
 // WEEKLY-아래칸파일만: 초안 받기로 그 주 개인본이 저장되면 그 파일을 만든 창 결과를 사진으로(예전 [확정] 때 하던 일).
 await expect.poll(()=>snaps.length).toBe(2);
 expect(snaps.map(x=>x.m)).toEqual(['PATCH','POST']);
 expect(snaps[0].url).toContain('week_start=eq.2026-11-16');
 expect(Object.keys(snaps[1]).filter(k=>!['m','url'].includes(k)).sort()).toEqual(['document_id','rows','week_start','workspace_id']);
 const org=snaps[1].rows.find(r=>r.section==='org'&&r.ref_key===OA);
 expect(org.lines.map(l=>[l.ref_kind,l.ref_key,l.day,l.text])).toEqual([['org_update','r-past','2026-11-03','가상 지난 기록'],['org_update','r-now','2026-11-17','가상 창 교섭']]);
 expect(snaps[1].rows.some(r=>r.section==='site')).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// CC-V84 주간보고 → 조직 기록 채우기(사용자 요청 12/4): [주간 정리] 4. 조직보고 칸의 일정 줄(조직 기록이 아님)에 보고용 글을 써 저장하면
// 그 조직 기록에 같은 글이 없을 때 그 조직 기록 한 줄로 바로 채운다(확정을 기다리지 않음, 표시 없음). 칸에는 같은 줄이 한 번만, 한글 파일 4. 1)도 한 줄.
// 같은 글을 다시 저장해도 다시 만들지 않는다. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 4. 조직보고: 일정 줄 보고용 글 → 조직 기록에 없으면 채움, 한 번만, 한글 파일 한 줄 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 const marks=[],markWrites=[],posts=[];let seq=0;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,m=req.method(),eq=k=>(q.get(k)||'').replace(/^eq\./,'');
  if(m==='GET'){const sec=eq('section');return r.fulfill({json:marks.filter(x=>x.section===sec)})}
  if(m==='POST'){const b=req.postDataJSON();markWrites.push({m,...b});const row={id:'mk'+(++seq),report_body:null,choice:null,detail:null,updated_at:'2026-11-19T01:00:00Z',...b};marks.push(row);return r.fulfill({status:201,json:[row]})}
  if(m==='PATCH'){const b=req.postDataJSON();markWrites.push({m,id:eq('id'),...b});const hit=marks.filter(x=>x.id===eq('id'));hit.forEach(x=>Object.assign(x,b));return r.fulfill({json:hit})}
  if(m==='DELETE'){markWrites.push({m,id:eq('id')});const i=marks.findIndex(x=>x.id===eq('id'));if(i>=0)marks.splice(i,1);return r.fulfill({status:204,body:''})}
  return r.fulfill({status:405,json:{}});
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{const m=r.request().method();return m==='GET'?r.fulfill({json:[]}):m==='PATCH'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-19T05:00:00Z'}]})});
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',r=>{
  if(new URL(r.request().url()).searchParams.get('action')!=='events')return r.fallback();
  return r.fulfill({json:{events:[{id:'ev-org',title:'가상 현장 방문',allDay:true,start:'2026-11-18',end:'2026-11-19',calendarId:'c',organizationIds:[OA]}]}});
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates',r=>{
  if(r.request().method()!=='POST')return r.fallback();
  const b=r.request().postDataJSON();posts.push(b);
  const row={detail_text:null,doc:null,end_day:null,source_kind:null,created_at:'2026-11-19T01:00:05Z',...b,id:'filled-'+posts.length};f.more.orgUpdates.push(row);
  return r.fulfill({status:201,json:[row]});
 });
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const row=orgRow(page,OA),line=text=>row.locator('.rw-line',{hasText:text});
 await expect(row.locator('.rw-line[data-rw-kind="event"]',{hasText:'가상 현장 방문'})).toBeVisible({timeout:15000});
 // MF1(main 시험 깨짐 #3929): 줄 메뉴는 화면이 다 그려진 뒤 연다. 주를 여섯 번 넘긴 뒤 2. 1) 요약표·한글 파일 칸이 늦게 들어오며 쪽 높이가 바뀌면
 // 스크롤 자리가 움직이고, 바깥 스크롤 = 메뉴 닫기(menu-dismiss.js) 규칙대로 열어 둔 메뉴가 닫혀 간헐 실패했다.
 await expect(page.locator('#journalRoot[data-journal-refreshing]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();
 await expect(page.locator('#journalRoot [data-weekly-file="final"]')).toBeVisible();
 const press=async(text,item)=>{const l=line(text).first();await l.locator('summary').click();await l.locator('.row-more').getByText(item,{exact:true}).click();};
 await press('가상 현장 방문','수정');
 await row.locator('[data-rw-field="body"]').fill('가상 현장 방문 — 요구 3건 받음');
 await row.locator('[data-rw-save]').click();
 await expect(orgTable(page).locator('[data-wl-status]')).toHaveText('저장하고 조직 기록에도 남겼어요.');
 expect(markWrites.at(-1)).toMatchObject({m:'POST',section:'org',ref_kind:'event',ref_key:'ev-org',report_body:'가상 현장 방문 — 요구 3건 받음',week_start:'2026-11-16'});
 expect(posts).toEqual([expect.objectContaining({organization_id:OA,raw_text:'가상 현장 방문 — 요구 3건 받음',occurred_at:'2026-11-18T12:00:00+09:00',source_kind:'user'})]);
 // 칸에는 같은 줄 한 번(기록 줄), 일정 줄은 감춤.
 await expect(row.locator('.rw-line',{hasText:'요구 3건 받음'})).toHaveCount(1);
 await expect(row.locator('.rw-line[data-rw-kind="event"]')).toHaveCount(0);
 // 한글 파일 4. 1)도 그 줄 한 번.
 await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status.filter(t=>t.includes('요구 3건'))).toEqual(['- 11.18. 가상 현장 방문 — 요구 3건 받음']);
 expect(posts).toHaveLength(1);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-수기수정본(요청 3661): 한글에서 고쳐 올린 '내 수정본'의 4. 1) 조직 칸에 사람이 새로 쓴 줄은 다음 주 보고(조직 기록 창)에서 사라지지 않게
// 그 조직 기록 한 줄로 채운다. 기준 = 그 주에 받은 초안 줄(draft.issued). 초안에 있던 줄·같은 글 기록은 건너뛰고, 같은 수정본을 다시 올려도 두 번 만들지 않는다.
// 상태 줄 [되돌리기] = 채운 기록을 휴지통으로(조직 창 [기록 삭제]와 같은 길). 이름·글은 합성 값.
// 수정본 만들기: 받은 초안(.hwpx 안 파일)에서 그 조직 칸 첫 줄 문단을 하나 더 복사해 글만 바꾼다(한글에서 줄을 더한 것과 같은 모양).
const withExtraLine=(hwpxBytes,after,text)=>{
 const pkg=openHwpx(new Uint8Array(hwpxBytes),zlib),dec=new TextDecoder(),enc=new TextEncoder();
 const esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 let done=false;
 for(const [name,bytes] of pkg.files){
  if(done||!/^Contents\/section\d+\.xml$/i.test(name))continue;
  const xml=dec.decode(bytes),at=xml.indexOf(`>${esc(after)}<`);
  if(at<0)continue;
  const start=xml.lastIndexOf('<hp:p ',at),end=xml.indexOf('</hp:p>',at)+'</hp:p>'.length;
  const para=xml.slice(start,end).replace(`>${esc(after)}<`,`>${esc(text)}<`);
  pkg.files.set(name,enc.encode(xml.slice(0,end)+para+xml.slice(end)));done=true;
 }
 expect(done).toBe(true);
 return Buffer.from(packHwpx(pkg,zlib));
};
for(const width of [412,1280])test(`[주간 정리] 수정본 업로드: 4. 1) 조직 칸에 새로 쓴 줄 → 그 조직 기록에 채움, 다시 올려도 한 번, [되돌리기]는 휴지통으로 ${width}`,async({page})=>{
 test.setTimeout(120000);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 const rec=(id,day,text)=>({id,organization_id:OA,occurred_at:`${day}T03:00:00Z`,raw_text:text,detail_text:null,doc:null,end_day:null,source_kind:null,created_at:`${day}T03:00:00Z`});
 f.more.orgUpdates.push(rec('r-now','2026-11-17','가상 창 교섭'));
 const posts=[],deletes=[],trash=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{const m=r.request().method();return m==='GET'?r.fulfill({json:[]}):m==='PATCH'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-19T05:00:00Z'}]})});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates',r=>{
  const req=r.request(),m=req.method();
  if(m==='POST'){const b=req.postDataJSON();posts.push(b);const row={detail_text:null,doc:null,end_day:null,source_kind:null,created_at:'2026-11-20T01:00:05Z',...b,id:'filled-'+posts.length};f.more.orgUpdates.push(row);return r.fulfill({status:201,json:[row]});}
  if(m==='DELETE'){const q=new URL(req.url()).searchParams,id=(q.get('id')||'').replace(/^eq\./,''),org=(q.get('organization_id')||'').replace(/^eq\./,'');deletes.push({id,org});
   const i=f.more.orgUpdates.findIndex(x=>x.id===id&&x.organization_id===org);if(i>=0)trash.push({...f.more.orgUpdates.splice(i,1)[0],deleted_at:'2026-11-20T02:00:00Z'});return r.fulfill({status:204,body:''});}
  return r.fallback();
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_trash_list',r=>r.fulfill({json:r.request().postDataJSON()?.p_kind==='org_record'?trash.map(x=>({kind:'org_record',id:x.id,table:'update',organization_id:x.organization_id,organization_name:'가상 노동조합',title:'',preview:x.raw_text,deleted_at:x.deleted_at,parent_in_trash:false})):[]}));
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 await expect(orgRow(page,OA)).toContainText('가상 창 교섭',{timeout:15000});
 await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();
 // 초안 받기 → 그 주 받은 초안 줄(draft.issued)이 기준으로 남는다.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const inner=fakeHwpInner(readFileSync(await download.path()));
 expect(reportOfBytes(inner).report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual(['- 11.17. 가상 창 교섭']);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16');
 await expect.poll(()=>row()?.draft?.issued?.lines?.some(l=>l.text==='- 11.17. 가상 창 교섭')).toBe(true);
 // 한글에서 고친 판: 가상 노동조합 칸에 손으로 두 줄(하나는 날짜를 붙여) 더함.
 const fixed=withExtraLine(withExtraLine(inner,'- 11.17. 가상 창 교섭','- 11.19. 가상 손으로 더한 간담회'),'- 11.17. 가상 창 교섭','- 가상 위원회 구성 논의');
 const status=hwpx(page).locator('[data-hwpx-status]');
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본.hwpx',mimeType:'application/hwp+zip',buffer:fixed});
 await expect(status).toContainText('새로 쓴 조직 줄 2개를 조직 기록에도 남겼어요.',{timeout:20000});
 expect(posts).toEqual([
  expect.objectContaining({organization_id:OA,raw_text:'가상 위원회 구성 논의',occurred_at:'2026-11-20T12:00:00+09:00',day_none:true,source_kind:'user'}),
  expect.objectContaining({organization_id:OA,raw_text:'가상 손으로 더한 간담회',occurred_at:'2026-11-19T12:00:00+09:00',source_kind:'user'}),
 ]);
 expect(posts.every(p=>!('end_day' in p))).toBe(true);
 expect(posts.map(p=>p.raw_text)).not.toContain('가상 창 교섭'); // 초안에 있던 줄은 다시 만들지 않음
 await expect(orgRow(page,OA)).toContainText('가상 손으로 더한 간담회',{timeout:15000}); // 조직 기록 창이 다시 읽어 보인다
 // 같은 수정본을 다시 올리면(바꾸기) 이미 있는 글이라 새 기록 없음.
 await hwpx(page).locator('[data-hwpx-final-swap]').click();
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본.hwpx',mimeType:'application/hwp+zip',buffer:fixed});
 await expect.poll(()=>f.sent.library.length,{timeout:20000}).toBeGreaterThanOrEqual(3);
 await expect(status).toContainText('이번 주 수정본으로 저장했어요');
 await page.waitForTimeout(1500);
 expect(posts).toHaveLength(2);
 await expect(status.locator('[data-hwpx-fill-undo]')).toHaveCount(0);
 // 첫 번째 올리기의 [되돌리기]를 다시 보려고 기록을 하나 지운 뒤 다시 올림 → 한 줄 채움 → [되돌리기] = 그 기록을 휴지통으로.
 f.more.orgUpdates.splice(f.more.orgUpdates.findIndex(x=>x.id==='filled-1'),1);
 await hwpx(page).locator('[data-hwpx-final-swap]').click();
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본.hwpx',mimeType:'application/hwp+zip',buffer:fixed});
 await expect(status).toContainText('새로 쓴 조직 줄 1개를 조직 기록에도 남겼어요.',{timeout:20000});
 expect(posts.at(-1)).toMatchObject({organization_id:OA,raw_text:'가상 위원회 구성 논의'});
 await status.locator('[data-hwpx-fill-undo]').click();
 await expect.poll(()=>deletes).toEqual([{id:'filled-3',org:OA}]);
 await expect(status).toContainText('채운 조직 기록 1줄을 휴지통으로 옮겼어요.');
 await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('채운 조직 기록 1줄을 휴지통으로 옮겼어요.'); // 휴지통 알림의 [되돌리기]로 다시 살린다
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// S67-30 B(요청함 11/20 13:07 '투쟁사업장 현황 내용 수정이 안되네;?'): 3. 투쟁 사업장 칸 줄은 확정한 주에도 그 자리에서 고치기(줄 ⋯ [수정](보고용 글))·
// 더하기([+ 쓰기] = 그 조직 기록 한 줄)·빼기([보고에서 빼기] → 뺀 줄 n·[되돌리기]). 원래 기록은 그대로, 보고에만 다른 것은 그 주 표시(app_report_line_marks, section site).
// 한 줄로 줄인 긴 글('…')은 글을 누르면 그 자리에서 펼친다. 한글 파일 3. 2)도 같은 줄. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 3. 투쟁 사업장 줄: 확정한 주에도 수정·추가·빼기, '…' 펼치기, 한글 파일 같음 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const team={sites:[{org:['가상 노동조합'],status:['- 지난 사업장 줄']}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 const rec=(id,day,text,created)=>({id,organization_id:OA,occurred_at:`${day}T03:00:00Z`,raw_text:text,detail_text:null,doc:null,end_day:null,source_kind:null,created_at:created??`${day}T03:00:00Z`});
 const long='가상 긴 사업장 기록 '+'교섭 경과와 다음 일정 정리 '.repeat(6);
 f.more.orgUpdates.push(rec('s-1','2026-11-17','가상 파업 찬반투표'),rec('s-2','2026-11-18',long));
 const marks=[],markWrites=[];let seq=0;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,m=req.method(),eq=k=>(q.get(k)||'').replace(/^eq\./,'');
  if(m==='GET'){const sec=eq('section');return r.fulfill({json:marks.filter(x=>x.section===sec)})}
  if(m==='POST'){const b=req.postDataJSON();markWrites.push({m,...b});const row={id:'mk'+(++seq),report_body:null,choice:null,detail:null,updated_at:'2026-11-19T01:00:00Z',...b};marks.push(row);return r.fulfill({status:201,json:[row]})}
  if(m==='PATCH'){const b=req.postDataJSON();markWrites.push({m,id:eq('id'),...b});const hit=marks.filter(x=>x.id===eq('id'));hit.forEach(x=>Object.assign(x,b,{updated_at:'2026-11-19T02:00:00Z'}));return r.fulfill({json:hit})}
  if(m==='DELETE'){markWrites.push({m,id:eq('id')});const i=marks.findIndex(x=>x.id===eq('id'));if(i>=0)marks.splice(i,1);return r.fulfill({status:204,body:''})}
  return r.fulfill({status:405,json:{}});
 });
 // 이 주는 이미 [확정]한 주: 사진에 사업장 칸 두 줄.
 const snap={week_start:'2026-11-16',confirmed_at:'2026-11-18T09:00:00Z',rows:[{section:'site',ref_kind:'organization',ref_key:OA,label:'가상 노동조합',lines:[{ref_kind:'org_update',ref_key:'s-1',day:'2026-11-17',text:'가상 파업 찬반투표'},{ref_kind:'org_update',ref_key:'s-2',day:'2026-11-18',text:long}],seen_events:[]}]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[snap]}):r.fulfill({status:405,json:{}}));
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const cell=page.locator(`#journalRoot [data-weekly-flow-cells="sites"] [data-wl-cell="${OA}"]`);
 const line=text=>cell.locator('.rw-line',{hasText:text});
 await expect(line('가상 파업 찬반투표')).toBeVisible({timeout:15000});
 // '…' 펼치기: 누르면 그 자리에서 원문 전체, 다시 누르면 한 줄.
 const cut=cell.locator('[data-rw-expand="org_update:s-2"]');
 await expect(cut).toHaveText(/…$/);
 await cut.click();
 await expect(cut).toHaveAttribute('aria-expanded','true');
 await expect(cut).toHaveText(long.trim());
 await page.screenshot({path:`docs/design/screens/s67-30/b-sites-${width}.png`});
 await cut.click();await expect(cut).toHaveText(/…$/);
 // 고치기: 줄 ⋯ [수정](보고용 글) → 그 자리 칸 → 저장하면 그 줄 글이 바뀐다(원래 기록은 그대로).
 const press=async(text,item)=>{const l=line(text);await l.locator('summary').click();await l.locator('.row-more').getByText(item,{exact:true}).click();};
 await press('가상 파업 찬반투표','수정');
 const field=cell.locator('[data-rw-field="body"]');
 await expect(field).toHaveValue('가상 파업 찬반투표');
 await field.fill('가상 파업 찬반투표 가결(87%)');
 await page.screenshot({path:`docs/design/screens/s67-30/b-sites-edit-${width}.png`});
 await cell.locator('[data-rw-save]').click();
 await expect(line('가상 파업 찬반투표 가결(87%)')).toBeVisible();
 expect(markWrites.at(-1)).toMatchObject({m:'POST',section:'site',ref_key:'s-1',report_body:'가상 파업 찬반투표 가결(87%)',week_start:'2026-11-16'});
 expect(f.more.orgUpdates.find(u=>u.id==='s-1').raw_text).toBe('가상 파업 찬반투표');
 // 빼기: [보고에서 빼기] → 뺀 줄 1, [되돌리기]로 다시.
 await press('가상 파업 찬반투표 가결(87%)','빼기');
 await expect(line('가상 파업 찬반투표 가결')).toHaveCount(0);
 await cell.locator('[data-rw-fold="out"]').click();
 await expect(cell.locator('[data-rw-fold-box="out"] .rw-line')).toHaveText([/가상 파업 찬반투표 가결/]);
 await press('가상 파업 찬반투표 가결(87%)','되돌리기');
 await expect(cell.locator(':scope > .rw-line',{hasText:'가상 파업 찬반투표 가결'})).toBeVisible();
 // 더하기: 확정한 주에도 [+ 쓰기](그 조직 기록 한 줄 — 그 주 창 안 날짜면 흐린 '확정 뒤 추가'로 보이고 다시 확정하면 정식 줄, 시험 시계는 10월이라 창 밖).
 await cell.locator(`[data-rw-add="${OA}"]`).click();
 await cell.locator('[data-rw-field="body"]').fill('가상 확정 뒤 새 기록');
 await cell.locator('[data-rw-save]').click();
 await expect(page.locator('#journalRoot').getByRole('status').filter({hasText:'기록을 남겼어요.'}).first()).toBeVisible();
 // 한글 파일 3. 2) = 화면 줄 그대로(고친 글).
 const [d]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(d);
 const site=report.sites.find(x=>x.org.join(' ')==='가상 노동조합');
 expect(site.status[0]).toBe('- 11.17. 가상 파업 찬반투표 가결(87%)');
 expect(site.status).toHaveLength(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// 요청 4728: 조직 보고 [요약 | 원문] — 그 주 전체 전환(표 위 오른쪽)과 줄 ⋯ [원문으로]·[요약으로](그 줄만). 화면·복사·한글 파일·확정 사진·3. 투쟁 사업장이 같은 글.
// 저장은 그 주 임시저장 draft.org_text 에 표시만(글은 담지 않음 — 기록을 고치면 따라감), 새로 열어도 그대로. 직접 쓴 보고용 글은 어느 쪽에서도 그대로. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 4. 조직보고 [요약|원문]: 주 전체·줄마다, 한글 파일·3장 같은 글, 새로 열어도 그대로 ${width}`,async({page})=>{
 test.setTimeout(120000);
 const f=await weekLinesFixture(page,{width,hwpx:true,team:{sites:[{org:['나 지역 모임'],status:['- 지난 사업장 줄']}]}});
 const rec=(id,org,day,text)=>({id,organization_id:org,occurred_at:`${day}T03:00:00Z`,raw_text:text,detail_text:null,doc:null,end_day:null,source_kind:null,created_at:`${day}T03:00:00Z`});
 const raw=n=>`가상 ${n} 교섭 경과를 자세히 적은 첫 줄이고 사측 답변은 다음 주까지 받기로 했으며 쟁점은 셋으로 좁혀짐\n- 임금은 **2안** 다시 검토\n1) 인력 충원은 다음 교섭에서`;
 const shown=n=>`가상 ${n} 교섭 경과를 자세히 적은 첫 줄이고 사측 답변은 다음 주까지 받기로 했으며 쟁점은 셋으로 좁혀짐\n임금은 2안 다시 검토\n1) 인력 충원은 다음 교섭에서`;
 f.more.orgUpdates.push(rec('t-1',OA,'2026-11-17',raw('갑')),rec('t-2',OA,'2026-11-18',raw('을')),rec('t-3',OA,'2026-11-19',raw('병')),rec('t-9',OB,'2026-11-17',raw('정')));
 const marks=[{id:'mk0',week_start:'2026-11-16',section:'org',ref_kind:'org_update',ref_key:'t-3',report_body:'가상 직접 쓴 보고용 글',choice:null,detail:null,updated_at:'2026-11-19T01:00:00Z'}],snaps=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>{const sec=(new URL(r.request().url()).searchParams.get('section')||'').slice(3);return r.request().method()==='GET'?r.fulfill({json:marks.filter(m=>m.section===sec)}):r.fulfill({status:405,json:{}});});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{const m=r.request().method();if(m==='GET')return r.fulfill({json:[]});const b=r.request().postDataJSON();if(m==='PATCH')return r.fulfill({json:[]});snaps.push(b);return r.fulfill({status:201,json:[{week_start:b.week_start,confirmed_at:'2026-11-20T05:00:00Z'}]});});
 const go=async()=>{await openJournal(page,width);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
  await expect(orgRow(page,OA).locator('.rw-line')).toHaveCount(3,{timeout:15000});await expect(page.locator('#journalRoot[data-journal-refreshing]')).toHaveCount(0);await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();await expect(page.locator('#journalRoot [data-weekly-file="final"]')).toBeVisible();};
 await go();
 const row=orgRow(page,OA),text=id=>row.locator(`[data-rw-line="org_update:${id}"] .wl-text`),seg=orgTable(page).locator('.rw-text-seg'),site=page.locator(`#journalRoot [data-weekly-flow-cells="sites"] [data-wl-cell="${OB}"] [data-rw-line="org_update:t-9"] .wl-text`);
 const press=async(id,item)=>{const l=row.locator(`[data-rw-line="org_update:${id}"]`);await l.locator('summary').click();await l.locator('.row-more').getByText(item,{exact:true}).click();};
 const saved=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.org_text;
 // 처음은 지금처럼 요약. 직접 쓴 줄 ⋯ 에는 고르기가 없다.
 await expect(seg.locator('[aria-pressed="true"]')).toHaveText('요약');
 await expect(text('t-1')).toHaveText(/…$/);
 await expect(row.locator('[data-rw-line="org_update:t-3"] [data-rw-whole]')).toHaveCount(0);
 // 두 칸 모두 잘리지 않고 눌린다.
 for(const b of await seg.getByRole('button').all()){const box=await b.boundingBox();expect(box.x>=0&&box.x+box.width<=width).toBe(true);expect(await b.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);}
 // 줄 하나만 원문으로.
 await press('t-2','원문으로');
 await expect.poll(()=>text('t-2').evaluate(e=>e.innerText)).toBe(shown('을'));
 await expect(text('t-1')).toHaveText(/…$/);
 expect(saved()).toMatchObject({all:false,lines:{'t-2':'full'}});
 // 그 주 전체를 원문으로: 직접 쓴 글은 그대로, 3. 투쟁 사업장도 같은 글. 저장에는 기록 글이 들어가지 않는다.
 await seg.getByRole('button',{name:'원문'}).click();
 await expect.poll(()=>text('t-1').evaluate(e=>e.innerText)).toBe(shown('갑'));
 await expect(text('t-3')).toHaveText('가상 직접 쓴 보고용 글');
 await expect.poll(()=>site.evaluate(e=>e.innerText)).toBe(shown('정'));
 expect(saved()).toMatchObject({all:true,lines:{}});expect(JSON.stringify(saved())).not.toContain('가상');
 // 줄 하나만 요약으로, 새로 열어도 그대로.
 await press('t-2','요약으로');await expect(text('t-2')).toHaveText(/…$/);
 await page.reload();await go();
 await expect(seg.locator('[aria-pressed="true"]')).toHaveText('원문');
 await expect.poll(()=>text('t-1').evaluate(e=>e.innerText)).toBe(shown('갑'));
 await expect(text('t-2')).toHaveText(/…$/);await expect(text('t-3')).toHaveText('가상 직접 쓴 보고용 글');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await seg.scrollIntoViewIfNeeded();await page.screenshot({path:`docs/design/screens/org-text/weekly-${width}.png`});
 // 한글 파일 4. 1)·3. 2)와 확정 사진: 화면과 같은 글(줄바꿈은 문단 하나씩).
 const short=await text('t-2').innerText();
 const [d]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(d),linesOf=n=>shown(n).split('\n');
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual([`- 11.17. ${linesOf('갑')[0]}`,...linesOf('갑').slice(1),`- 11.18. ${short}`,'- 11.19. 가상 직접 쓴 보고용 글']);
 expect(report.sites.find(o=>o.org.join(' ')==='나 지역 모임').status.slice(-3)).toEqual([`- 11.17. ${linesOf('정')[0]}`,...linesOf('정').slice(1)]);
 await expect.poll(()=>snaps.length).toBe(1);
 expect(snaps[0].rows.find(r=>r.section==='org'&&r.ref_key===OA).lines.map(l=>[l.full===true,l.text])).toEqual([[true,shown('갑')],[false,short],[false,'가상 직접 쓴 보고용 글']]);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// 요청 4726: 늘 빼기 낱말에 걸려 제안에 안 뜨던 회의도 폰에서 두 번 눌러 표로. 제안 0개여도 '늘 빼는 회의 n'이 보이고, 까닭(낱말·이름·이번 주에 뺌)이 함께 나온다.
// [+ 표 추가] = 빈 표 / 그 주 사업 보고 모두. [늘 빼기 목록]에서 낱말 하나를 지우면 그 회의가 제안으로, 되돌리기로 다시. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2) 세부 내용: 늘 빼는 회의도 두 번 눌러 표로, [+ 표 추가]에서 사업 보고 선택, 늘 빼기 목록 ${width}`,async({page})=>{
 test.setTimeout(120000);
 const f=await weekLinesFixture(page,{width,hwpx:true}),A='aaaaaaaa-0000-4000-8000-000000000011',B='aaaaaaaa-0000-4000-8000-000000000012';
 const prof={list:['*집행위*','가상정례모임'],writes:[]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',r=>{const q=new URL(r.request().url()).searchParams,m=r.request().method();
  if(m==='GET'&&q.get('select')==='weekly_hidden_meeting_kinds')return r.fulfill({json:[{weekly_hidden_meeting_kinds:prof.list}]});
  if(m==='PATCH'&&r.request().postDataJSON()?.weekly_hidden_meeting_kinds){prof.list=r.request().postDataJSON().weekly_hidden_meeting_kinds;prof.writes.push(prof.list);return r.fulfill({json:[{weekly_hidden_meeting_kinds:prof.list}]});}
  return r.fallback();});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-17T05:00:00Z'}]}));
 const meet=(id,title,at,extra={})=>({id,workspace_id:'w',title,series_name:title,round_no:null,meeting_at:at,transcript_text:'',decisions:'',next_plan:null,...extra});
 f.more.meetings.push(meet(A,'가상 협의체 집행위원회','2026-11-17T05:00:00Z',{transcript_text:'1. 가상 안건 하나'}),meet(B,'가상 정례 모임','2026-11-18T01:00:00Z'));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_meetings'&&/^eq\./.test(u.searchParams.get('id')||''),r=>{const id=new URL(r.request().url()).searchParams.get('id').slice(3);return r.fulfill({json:f.more.meetings.filter(x=>x.id===id)});});
 const go=async()=>{await openJournal(page,width);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();};
 await go();
 const part=weekly(page,'meetings'),skip=part.locator('[data-wdt-skip]'),skipRows=skip.locator('[data-wdt-skip-row]'),rows=part.locator('[data-wdt-sugg-row]'),tables=part.locator('[data-wdt-table]');
 // 제안은 0개여도 접힌 한 줄이 왜 안 떴는지 알린다.
 await expect(skip.locator(':scope > summary')).toHaveText('늘 빼는 회의 2');await expect(rows).toHaveCount(0);await expect(skipRows.first()).toBeHidden();
 await expect(page.locator('#journalRoot[data-journal-refreshing]')).toHaveCount(0);await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();
 // 한 번: 펼치기, 두 번: [불러오기] → 회의 결과가 채워진 표.
 await skip.locator(':scope > summary').click();
 await expect(skipRows.locator('.wdt-why')).toHaveText(['낱말 ‘집행위’','이름 ‘가상정례모임’']);
 for(const b of await skipRows.getByRole('button').all()){const x=await b.boundingBox();expect(x.x>=0&&x.x+x.width<=width).toBe(true);}
 await part.screenshot({path:`docs/design/screens/detail-pick/skip-${width}.png`});
 await skipRows.filter({hasText:'집행위원회'}).getByRole('button',{name:/불러오기/}).click();
 await expect(tables).toHaveCount(1);await expect(tables.first().locator('[data-wdt-cell$=":body"]')).toHaveValue('1. 가상 안건 하나');
 await expect(skip.locator(':scope > summary')).toHaveText('늘 빼는 회의 1');await expect(skipRows).toHaveCount(1); // 펼친 채 그대로
 // [+ 표 추가]: 빈 표 / 그 주 사업 보고 모두. 이미 넣은 것은 다시 못 고른다.
 await part.locator('[data-wdt-add]').click();
 const picks=page.locator('[data-ask-pick]');
 await expect(picks.locator('b')).toHaveText(['빈 표','11.17. 가상 협의체 집행위원회','11.18. 가상 정례 모임']);
 await expect(picks.nth(1)).toBeDisabled();await expect(picks.nth(2).locator('small')).toHaveText('이름 ‘가상정례모임’ · 회의 결과 없음');
 await page.screenshot({path:`docs/design/screens/detail-pick/add-${width}.png`});
 await picks.nth(2).click();
 await expect(tables.locator('.wdt-no')).toHaveText(['(1) 가상 협의체 집행위원회','(2) 가상 정례 모임']);
 // 늘 빼기 목록: 항목마다 이번 주에 걸린 회의, 지우기·되돌리기·더하기(걸릴 회의를 미리 보임).
 await skip.locator('[data-wdt-rules]').click();
 const rule=skip.locator('[data-wdt-rule]');
 await expect(rule.locator('.wdt-rule-text')).toHaveText(['집행위 낱말 · 11.17. 가상 협의체 집행위원회','가상정례모임 이름 · 11.18. 가상 정례 모임']);
 await rule.first().getByRole('button').click();
 await expect(rule).toHaveCount(1);expect(prof.list).toEqual(['가상정례모임']);
 await page.locator('.kptu-notice-undo').click();
 await expect(rule).toHaveCount(2);expect(prof.list).toEqual(['가상정례모임','*집행위*']); // 저장된 뒤에만 목록에 다시 보인다(늦게 눌린 되돌리기가 옛 목록을 그리지 않음)
 const input=skip.locator('[data-wdt-rule-input]');
 await input.fill('정례');await expect(skip.locator('[data-wdt-rule-hint]')).toHaveText('이번 주에 걸리는 회의: 11.18. 가상 정례 모임');
 await part.screenshot({path:`docs/design/screens/detail-pick/rules-${width}.png`});
 await input.press('Enter');
 await expect(rule).toHaveCount(3);expect(prof.list.at(-1)).toBe('*정례*');await expect(input).toHaveValue('');
 await input.fill('회');await input.press('Enter');await expect(page.locator('#kptuNotice')).toContainText('2글자 이상');expect(prof.writes).toHaveLength(3);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 // 새로 열어도 표가 그대로.
 await page.reload();await go();
 await expect(tables.locator('.wdt-no')).toHaveText(['(1) 가상 협의체 집행위원회','(2) 가상 정례 모임']);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-세부내용표(2026-11-29 사용자 결정, docs/design/approved/weekly-tidy.md ⑦): 전환 주(11.9)부터 2) 세부 내용 = 제목만 제안 + 하나씩 넣는 회의 결과 표.
// 머리 '2) 세부 내용'(뒤 설명 없음) · 제안 줄마다 [불러오기][넣기][빼기] 같은 자리 · 회의 결과 없는 줄 [불러오기] 꺼짐(누르면 요청 없음) · (1)(2) 차례 + 바로 밑 표 ·
// [넣기] = 제목·일시·장소 · [불러오기] = 모든 칸 · [빼기] → 되돌리기 · [+ 표 추가] 빈 표 자리표시 · ⋮ [회의 결과 불러오기] 칸에 글이 있으면 묻기 · 끌어 순서(키보드 Alt+↑) ·
// 새로고침 뒤 유지(그 주 임시저장 draft.hand.tables) · 한글 파일 = 같은 표(회의 결과 상자로 다시 읽힘) · (n) 초록·대비 4.5:1. 이름·글은 합성 값.
const WDT={a:'aaaaaaaa-0000-4000-8000-000000000001',b:'aaaaaaaa-0000-4000-8000-000000000002',c:'aaaaaaaa-0000-4000-8000-000000000003'};
for(const width of [412,884,1280])test(`[주간 정리] 2) 세부 내용(전환 주부터): 제목만 제안 [불러오기][넣기][빼기] · (n) 표 · 한글 파일 같은 상자 ${width}`,async({page})=>{
 test.setTimeout(120000);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-17T05:00:00Z'}]}));
 const meet=(id,title,at,extra={})=>({id,workspace_id:'w',title,series_name:title,round_no:null,meeting_at:at,transcript_text:'',decisions:'',next_plan:null,...extra});
 f.more.meetings.push(meet(WDT.a,'가상 교섭 회의','2026-11-17T05:00:00Z',{transcript_text:'1. 가상 안건 하나\n2. 가상 결정 둘',next_plan:'- 가상 다음 모임'}),
  meet(WDT.b,'가상 간담회','2026-11-18T01:00:00Z'),meet(WDT.c,'가상 선전전','2026-11-19T06:00:00Z'));
 const one=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_meetings'&&/^eq\./.test(u.searchParams.get('id')||''),r=>{const id=new URL(r.request().url()).searchParams.get('id').slice(3);one.push(id);const m=f.more.meetings.find(x=>x.id===id);return r.fulfill({json:m?[{...m,location:'가상 장소',attendees:'가상 참석 갑, 을'}]:[]});});
 const go=async()=>{await openJournal(page,width);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();};
 await go();
 const part=weekly(page,'meetings'),rows=part.locator('[data-wdt-sugg-row]'),tables=part.locator('[data-wdt-table]');
 const saved=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.hand?.tables??[];
 await expect(part.locator(':scope > h5')).toHaveText('2) 세부 내용');
 await expect(rows).toHaveCount(3);
 await expect(part).not.toContainText('회의 결과 있음');
 await expect(part).not.toContainText('다른 사업에 쓰기');
 await expect(rows.first().locator('.wdt-sugg-text')).toHaveText(/가상 교섭 회의/);
 // 줄마다 [불러오기][넣기][빼기] 같은 x 자리.
 const xs=await rows.evaluateAll(rs=>rs.map(r=>[...r.querySelectorAll('.wdt-act')].map(b=>`${b.textContent}@${Math.round(b.getBoundingClientRect().left)}`).join(' ')));
 expect(new Set(xs).size).toBe(1);
 expect(xs[0].replace(/@\d+/g,'')).toBe('불러오기 넣기 빼기');
 // 요청 4726: 세 단추 모두 화면·제안 상자 안에 온전히(폰 412에서도 잘리지 않음).
 expect(await rows.evaluateAll(rs=>rs.every(r=>{const box=r.closest('.wdt-sugg').getBoundingClientRect();return [...r.querySelectorAll('.wdt-act')].every(b=>{const x=b.getBoundingClientRect();return x.width>0&&x.left>=box.left&&x.right<=box.right&&x.right<=innerWidth;});}))).toBe(true);
 // 회의 결과 없는 줄: [불러오기] 꺼짐(자리는 그대로), 누르면 아무 요청 없음.
 const rowB=rows.filter({hasText:'가상 간담회'}),loadB=rowB.locator('[data-wdt-load]');
 await expect(loadB).toHaveAttribute('aria-disabled','true');
 await expect(loadB).toHaveAccessibleName(/^회의 결과 없음/);
 await expect(rowB.locator('.wdt-sugg-text')).toHaveText('11.18. 가상 간담회');
 const calls=f.exec.calls.length;
 // 꺼진 글자(aria-disabled)도 눌러 본다 — 아무 일 없음. 좌표로 누르는 force 누르기는 위쪽 칸(1. 1) 요청 안내·2. 1) 사업요약표)이
 // 늦게 자리를 바꾸는 동안 옆 줄 단추를 누를 수 있어(1280에서 12번 중 2번), 그 단추에 바로 누름을 보낸다(자리와 상관없이 같은 단추).
 await loadB.dispatchEvent('click');
 await page.waitForTimeout(300);
 expect(one).toEqual([]);expect(f.exec.calls.slice(calls).filter(c=>c.body?.draft?.hand)).toEqual([]); // 회의 읽기도 표 쓰기도 없음
 // [넣기] → (1) 표, 제목·일시/장소만.
 await rowB.locator('[data-wdt-put]').click();
 await expect(tables).toHaveCount(1);
 await expect(tables.first().locator('.wdt-no')).toHaveText('(1) 가상 간담회');
 const cell=(t,k)=>t.locator(`[data-wdt-cell$=":${k}"]`);
 await expect(cell(tables.first(),'title')).toHaveValue('가상 간담회');
 await expect(cell(tables.first(),'when')).toHaveValue('11.18.(수) 10:00');
 await expect(cell(tables.first(),'who')).toHaveValue('');
 await expect(cell(tables.first(),'who')).toHaveAttribute('placeholder','참석자');
 await expect(rows).toHaveCount(2);
 // [불러오기](회의 결과 있음) → (2) 표, 모든 칸.
 await rows.filter({hasText:'가상 교섭 회의'}).locator('[data-wdt-load]').click();
 await expect(tables).toHaveCount(2);
 const t2=tables.nth(1);
 await expect(t2.locator('.wdt-no')).toHaveText('(2) 가상 교섭 회의');
 await expect(cell(t2,'when')).toHaveValue('11.17.(화) 14:00 / 가상 장소');
 await expect(cell(t2,'who')).toHaveValue('가상 참석 갑, 을');
 // 요청 4949: 차기 일정 칸은 없고, 회의 내용 끝 한 줄.
 await expect(cell(t2,'body')).toHaveValue('1. 가상 안건 하나\n2. 가상 결정 둘\n- 차기 회의 : 가상 다음 모임');
 await expect(cell(t2,'next')).toHaveCount(0);
 expect(one).toEqual([WDT.a]);
 // (n) 머리 바로 밑에 그 표.
 expect(await t2.evaluate(li=>li.querySelector('.wdt-head').nextElementSibling?.matches('table.wdt-box'))).toBe(true);
 // [빼기] → 제안에서 빠짐, 되돌리기로 다시.
 await rows.filter({hasText:'가상 선전전'}).locator('[data-wdt-drop]').click();
 await expect(rows).toHaveCount(0);
 await page.locator('.kptu-notice-undo').click();
 await expect(rows).toHaveCount(1);
 await page.locator('.kptu-notice-close:visible').first().click({timeout:1000}).catch(()=>{});
 await part.screenshot({path:test.info().outputPath(`weekly-detail-tables-part-${width}.png`)});
 // [+ 표 추가] → 빈 표(칸 이름 자리표시), 칸을 눌러 바로 쓰기.
 await part.locator('[data-wdt-add]').click();
 await page.locator('[data-ask-pick=""]').click(); // 요청 4726: 빈 표 / 그 주 사업 보고에서 선택
 await expect(tables).toHaveCount(3);
 const t3=tables.nth(2);
 await expect(t3.locator('.wdt-no')).toHaveText('(3)');
 expect(await t3.locator('textarea').evaluateAll(a=>a.map(x=>[x.placeholder,x.value]))).toEqual([['제목',''],['일시/장소',''],['참석자',''],['회의 내용','']]);
 await cell(t3,'title').fill('가상 손 회의');
 await cell(t3,'body').click(); // 칸을 떠나면 그 칸만 저장
 await expect(t3.locator('.wdt-no')).toHaveText('(3) 가상 손 회의');
 // 끌어 순서 바꾸기(키보드 Alt+↑): (3) → (2), 번호 다시 매김.
 await cell(t3,'body').fill('가상 손 내용');await cell(t3,'title').click();
 await expect.poll(()=>saved().find(t=>t.title==='가상 손 회의')?.body).toBe('가상 손 내용');
 const drawn=()=>part.locator('[data-wdt]').getAttribute('data-wdt-saved'),serverAt=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft_saved_at;
 await expect.poll(async()=>(await drawn())===serverAt()).toBe(true); // 저장한 판이 다시 그려진 뒤
 await t3.locator('[data-wdt-more] > summary').focus();
 await page.keyboard.press('Alt+ArrowUp');
 await expect(tables.locator('.wdt-no')).toHaveText(['(1) 가상 간담회','(2) 가상 손 회의','(3) 가상 교섭 회의']);
 expect(saved().map(t=>t.title)).toEqual(['가상 간담회','가상 손 회의','가상 교섭 회의']);
 // ⋮ [회의 결과 불러오기]: 칸에 글이 있으면 한 번 묻는다.
 const tA=tables.filter({has:page.locator('.wdt-no',{hasText:'가상 교섭 회의'})});
 await cell(tA,'who').fill('가상 고친 참석');await cell(tA,'title').click();
 await expect.poll(()=>saved().find(t=>t.title==='가상 교섭 회의')?.who).toBe('가상 고친 참석');
 await tA.locator('[data-wdt-more] > summary').click();
 await tA.locator('[data-wdt-reload]').click();
 await expect(page.locator('#kptuAskText')).toHaveText('칸에 쓴 글을 회의 결과로 바꿀까요?');
 await page.locator('.kptu-ask-actions .primary').click();
 await expect(cell(tA,'who')).toHaveValue('가상 참석 갑, 을');
 // (n) 초록(작은 제목 토큰) · 대비 4.5:1 이상, 굵은 글자 없음.
 const look=await tA.locator('.wdt-no').evaluate(el=>{const cs=getComputedStyle(el),tok=getComputedStyle(document.documentElement).getPropertyValue('--ds-weekly-h3-ink').trim();
  const rgb=s=>s.match(/\d+(\.\d+)?/g).slice(0,3).map(Number),lum=c=>{const [r,g,b]=c.map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b;};
  let n=el,bg='rgba(0, 0, 0, 0)';while(n&&(bg=getComputedStyle(n).backgroundColor)&&/rgba\(0, 0, 0, 0\)|transparent/.test(bg))n=n.parentElement;
  const a=lum(rgb(cs.color)),b=lum(rgb(bg));const probe=document.createElement('span');probe.style.color=tok;document.body.append(probe);const want=getComputedStyle(probe).color;probe.remove();
  return {color:cs.color,want,weight:Number(cs.fontWeight),ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};});
 expect(look.color).toBe(look.want);expect(look.weight).toBeLessThan(600);expect(look.ratio).toBeGreaterThanOrEqual(4.5);
 expect(await part.locator('.wdt-label,.wdt-input,.wdt-sugg-text').evaluateAll(a=>a.filter(x=>Number(getComputedStyle(x).fontWeight)>=600).length)).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 await page.screenshot({path:test.info().outputPath(`weekly-detail-tables-${width}.png`),fullPage:false});
 // 새로고침 뒤에도 그대로(서버 저장).
 await page.reload();await go();
 await expect(tables.locator('.wdt-no')).toHaveText(['(1) 가상 간담회','(2) 가상 손 회의','(3) 가상 교섭 회의']);
 await expect(rows).toHaveCount(1);
 // 한글 파일 2. 2) = 같은 표(회의 결과 상자로 다시 읽힘). 사업요약 창이 다 그려진 뒤(그 전엔 파일을 만들지 않고 '아직' 한 줄 — 다른 전환 주 시험과 같음).
 await expect(page.locator('#journalRoot [data-biz-summary-box] table').first()).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.details.map(d=>[d.heading,d.box.map(b=>b.label)])).toEqual([1,2,3].map(n=>[[`(1) 가상 간담회`,`(2) 가상 손 회의`,`(3) 가상 교섭 회의`][n-1],['제목','일시/장소','참석자','회의 내용']]));
 const txt=b=>b.lines.map(l=>typeof l==='string'?l:l.text);
 expect(report.details[1].box.map(txt)).toEqual([['가상 손 회의'],[],[],['가상 손 내용']]);
 expect(report.details[2].box.map(txt)).toEqual([['가상 교섭 회의'],['11.17.(화) 14:00 / 가상 장소'],['가상 참석 갑, 을'],['1. 가상 안건 하나','2. 가상 결정 둘','- 차기 회의 : 가상 다음 모임']]);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// S73-148(사용자 12/2 급한 고장 '주간보고 내용 수정중 자꾸 맨 위로 올라감'): 긴 주간보고 아래쪽 2) 세부 내용 표 칸에 커서를 두고 쓰기·Ctrl+C/V 붙여넣기 →
// 칸을 떠나 자동 저장(그 칸만)·한글 파일 상자 맞춤·다시 돌아오기(visibilitychange) 뒤에도 표를 새로 그리지 않는다: 같은 칸 마디, 초점·커서·화면 자리 그대로.
for(const width of [412,1280])test(`[주간 정리] 2) 세부 내용 표 칸에서 쓰고 붙여넣어도 저장 뒤 화면이 다시 그려지지 않고 스크롤·초점·커서 그대로 ${width}`,async({page,context})=>{
 test.setTimeout(120000);
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-17T05:00:00Z'}]}));
 await openJournal(page,width);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const part=weekly(page,'meetings'),tables=part.locator('[data-wdt-table]'),cell=(t,k)=>t.locator(`[data-wdt-cell$=":${k}"]`);
 const saved=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.hand?.tables??[];
 const long=Array.from({length:6},(_,i)=>`가상 내용 줄 ${i+1}`).join('\n');
 // 앞 칸 저장이 도는 동안 다음 칸을 떠나도 그 칸 글이 버려지거나 서버 글로 덮이지 않는다(저장 끝난 뒤 이어서 저장). 첫 표는 쓰기를 늦춰 그 사이를 만든다.
 let slow=true;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{if(slow&&r.request().method()!=='GET')await new Promise(res=>setTimeout(res,800));await r.fallback();});
 for(let i=0;i<3;i++){
  if(i===1)slow=false;
  await part.locator('[data-wdt-add]').click();await expect(tables).toHaveCount(i+1);
  const t=tables.nth(i);await cell(t,'title').fill(`가상 표 ${i+1}`);await cell(t,'body').fill(long);await cell(t,'who').click();
  await expect.poll(()=>saved()[i]?.body).toBe(long);
  await expect(cell(t,'body')).toHaveValue(long);expect(saved()[i].title).toBe(`가상 표 ${i+1}`);
 }
 const drawn=()=>part.locator('[data-wdt]').getAttribute('data-wdt-saved'),serverAt=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft_saved_at;
 await expect.poll(async()=>(await drawn())===serverAt()).toBe(true);
 await page.waitForTimeout(800); // 앞 저장 뒤 한글 상자 맞춤까지 끝난 다음부터 잰다
 const last=tables.nth(2),body=cell(last,'body'),next=cell(last,'who'); // 요청 4949: 차기일정 칸이 없어 다른 칸(참석자)으로 옮긴다
 await body.scrollIntoViewIfNeeded();await body.click();
 await page.evaluate(()=>{for(const x of document.querySelectorAll('[data-wdt-cell],[data-wdt]'))x.__keep=1;});
 const now=()=>page.evaluate(()=>{const a=document.activeElement;return {cell:a?.dataset?.wdtCell?.split(':')[1]??'',same:!!a?.__keep,root:!!document.querySelector('[data-wdt]')?.__keep,top:Math.round(a?.getBoundingClientRect().top??-1),sel:[a?.selectionStart,a?.selectionEnd],y:Math.round(document.scrollingElement.scrollTop)};});
 // 칸 끝에 쓰고, 마지막 줄을 복사해 붙여넣는다(Ctrl+C·Ctrl+V).
 await page.keyboard.press('ControlOrMeta+End');await page.keyboard.type(' 가상 덧붙임');
 await page.keyboard.press('Shift+Home');await page.keyboard.press('ControlOrMeta+c');await page.keyboard.press('End');await page.keyboard.press('Enter');await page.keyboard.press('ControlOrMeta+v');
 await expect(body).toHaveValue(`${long} 가상 덧붙임\n가상 내용 줄 6 가상 덧붙임`);
 const typed=await body.inputValue();
 // 다음 칸으로 옮겨(앞 칸 저장) 그 칸에서도 쓰고 붙여넣는 사이에 저장이 돌아온다.
 await next.click();const before=await now();
 expect(before.cell).toBe('who');expect(before.same).toBe(true);
 await page.keyboard.type('가상 다음 ');await page.keyboard.press('ControlOrMeta+v');
 await expect.poll(()=>saved()[2]?.body).toBe(typed);
 await expect.poll(async()=>(await drawn())===serverAt()).toBe(true);
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange'))); // 다른 창에서 복사하고 돌아오기
 await page.waitForTimeout(1000);
 const after=await now();
 expect(after).toEqual({...before,sel:[before.sel[0]+'가상 다음 가상 내용 줄 6 가상 덧붙임'.length,before.sel[1]+'가상 다음 가상 내용 줄 6 가상 덧붙임'.length]});
 await expect(next).toHaveValue('가상 다음 가상 내용 줄 6 가상 덧붙임');
 await expect(body).toHaveValue(typed);
 // 이 칸도 떠나면 그 칸만 저장, 그래도 화면 자리 그대로.
 await body.click();const b2=await now();
 await expect.poll(()=>saved()[2]?.who).toBe('가상 다음 가상 내용 줄 6 가상 덧붙임');
 await page.waitForTimeout(800);
 expect(await now()).toEqual(b2);
 expect(b2.same).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// STAB8(위 시험의 간헐 실패 — [+ 표 추가]를 눌렀는데 표가 늘지 않음): 칸을 떠나 저장이 서버에 닿았지만 답이 아직 오지 않은 사이에 누른 [+ 표 추가]가
// 조용히 버려졌다(단추는 켜진 모양 그대로). 답을 붙잡아 그 틈을 반드시 만든다 — 그 사이 누름은 저장이 끝난 뒤 한 번 이어서 되고(두 번 눌러도 하나), 새 표 제목 칸에 초점.
test('[주간 정리] 2) 세부 내용 표: 앞 칸 저장 답을 기다리는 사이 누른 [+ 표 추가]도 저장 뒤 표 하나 더함 412',async({page})=>{
 const f=await weekLinesFixture(page,{width:412,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-17T05:00:00Z'}]}));
 await openJournal(page,412);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const part=weekly(page,'meetings'),tables=part.locator('[data-wdt-table]'),cell=(t,k)=>t.locator(`[data-wdt-cell$=":${k}"]`),add=part.locator('[data-wdt-add]');
 const saved=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.hand?.tables??[];
 await add.click();await expect(tables).toHaveCount(1);
 // STAB9: 붙잡기 전에 다른 쓰기가 다 끝나 화면이 서버 판을 그렸는지 본다. 첫 표 쓰기와 한글 파일 상자의 첫 쓰기가 부딪치면 상자는 다시 읽고 한 번 더 쓰는데,
 // 그 쓰기가 붙잡기 뒤에 나가면 답이 붙잡혀 표 칸 저장이 옛 판 번호로 나가고(0줄) 다시 쓰기까지 붙잡혀 멈췄다(시험이 만든 막힘, 앱은 답이 오면 다시 씀).
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16');
 await expect.poll(()=>row()?.draft?.base?.document_id).toBe('doc-team');
 await expect.poll(async()=>(await part.locator('[data-wdt]').getAttribute('data-wdt-saved'))===row()?.draft_saved_at).toBe(true);
 // 쓰기 답(서버에는 이미 저장됨)을 화면에 늦게 건넨다: 풀어 줄 때까지 붙잡기.
 await page.evaluate(()=>{const of=window.fetch;window.__stab8=new Promise(r=>{window.__stab8Go=r;});
  window.fetch=async(...a)=>{const res=await of(...a);const u=String(a[0]?.url??a[0]),m=String(a[1]?.method??'GET').toUpperCase();if(/app_weekly_exec_requests/.test(u)&&m!=='GET')await window.__stab8;return res;};});
 await cell(tables.first(),'title').fill('가상 표 1');await cell(tables.first(),'body').click();
 await expect.poll(()=>saved()[0]?.title).toBe('가상 표 1');
 await add.click();await add.click();
 expect(saved()).toHaveLength(1);
 await page.evaluate(()=>window.__stab8Go());
 await expect(tables).toHaveCount(2);
 await expect.poll(()=>saved().length).toBe(2);
 await expect(cell(tables.nth(1),'title')).toBeFocused();
 await expect(cell(tables.first(),'title')).toHaveValue('가상 표 1');
 await page.waitForTimeout(500);
 await expect(tables).toHaveCount(2);expect(saved()).toHaveLength(2);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// STAB-주간표저장: 앞 칸 저장이 도는 동안 고친 칸이 기다리는 채로 다른 주로 넘어가도 떠난 주에 저장된다(전에는 기다리던 글을 버렸다). 글은 합성 값.
for(const width of [412,1440])test(`[주간 정리] 2) 세부 내용 표: 저장하는 중에 다른 칸을 고치고 다른 주로 넘어가도 앞 주에 둘 다 저장된다 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:'2026-11-16',confirmed_at:'2026-11-17T05:00:00Z'}]}));
 await openJournal(page,width);await openWeekly(page);for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const part=weekly(page,'meetings'),tables=part.locator('[data-wdt-table]'),cell=k=>tables.first().locator(`[data-wdt-cell$=":${k}"]`);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-11-16'),saved=()=>row()?.draft?.hand?.tables??[];
 await part.locator('[data-wdt-add]').click();await expect(tables).toHaveCount(1);
 // 한글 파일 상자의 첫 쓰기까지 끝나 화면이 서버 판을 그린 뒤에 붙잡는다(위 412 시험과 같은 까닭).
 await expect.poll(()=>row()?.draft?.base?.document_id).toBe('doc-team');
 await expect.poll(async()=>(await part.locator('[data-wdt]').getAttribute('data-wdt-saved'))===row()?.draft_saved_at).toBe(true);
 const h=(await heldWrites(page))();
 await cell('title').fill('가상 표 1');await cell('body').click();await h.arrived;
 await cell('body').fill('가상 회의 내용');await cell('body').blur();
 await page.locator('#journalRoot [data-journal-next]').click();await expect(tables).toHaveCount(0);
 h.open();
 await expect.poll(()=>saved()[0]?.body).toBe('가상 회의 내용');expect(saved()[0]?.title).toBe('가상 표 1');
 await expect(tables).toHaveCount(0);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// BIZ-기록하나로 B-4 ①(설계 docs/design/record-one.md 4절 '한글 파일'): 전환 주(11.9)부터 한글 파일 2. 1) 요약 표의 내 줄 = 화면 2. 1) 사업요약 창
// (지금 상황 + 담당) 그대로. 지난주 행 글이 이어 보이는 칸·이번 주 행 칸·화면에서 방금 고친 칸이 모두 파일에 같은 글로. 바탕(팀 확정본)의 지난 글은 깔지 않고,
// 남의 줄은 개인본 규칙대로 빈 칸(표 틀 그대로), 남이 맡은 이름의 칸에 내 글이 있으면 그 묶음 맨 아래 내 줄. 폰 390·폴드 884·PC 1440. 이름·글은 합성 값.
for(const width of [390,884,1440])test(`[주간 정리] 2. 1) 사업요약(전환 주부터): 한글 파일 2. 1) = 화면 지금 상황·담당 그대로, 화면에서 고친 글도, [확정] 사진에도 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const snaps=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{
  const m=r.request().method();if(m==='GET')return r.fulfill({json:[]});
  const b=r.request().postDataJSON();snaps.push({m,...b});
  return m==='PATCH'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:b.week_start,confirmed_at:'2026-11-17T05:00:00Z'}]});
 });
 const now=(id,space,week,body,owner_text)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text,updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 지금 상황 가-1\n가상 둘째 줄','가상 담당/가상 동료'),now('n2','wa2','2026-11-16','가상 가-2 내 상황',''),now('n3','wb1','2026-11-09','','')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const row=task=>box.locator('.biz-sum-table tbody tr').filter({has:page.locator('td',{hasText:new RegExp(`^${task}$`)})});
 await expect(row('세부 과제 가-1').locator('.biz-hand-line')).toHaveText(['가상 지금 상황 가-1','가상 둘째 줄']);
 await expect(row('세부 과제 나-1').locator('.biz-now-empty')).toHaveText('—');
 // 화면에서 나-1 지금 상황을 쓰면(이번 주 행) 바로 파일에도.
 await editCell(page,row('세부 과제 나-1').locator('[data-bp-cell="progress"]'));
 // V91-BR2(이슈 3763): 칸 글의 굵게(**…**)·사이 빈 줄도 화면·한글 파일에 그대로(굵게 = 굵은 글자 모양, 빈 줄 = 빈 문단).
 await setDocValue(row('세부 과제 나-1'),'**가상 나-1 제목**\n\n가상 나-1 새 상황');
 await saveDoc(row('세부 과제 나-1'));
 await expect(row('세부 과제 나-1').locator('.biz-hand-line')).toHaveText(['가상 나-1 제목','','가상 나-1 새 상황']);
 await expect(row('세부 과제 나-1').locator('.biz-hand-line strong')).toHaveText(['가상 나-1 제목']);
 expect(db.writes.at(-1)).toMatchObject({space_id:'wb1',week_start:'2026-11-16',body:'**가상 나-1 제목**\n\n가상 나-1 새 상황'});
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report,pkg}=await savedHwpReport(download);
 {
  const {readXml}=await import('../../app/weekly-hwpx/hwpx.mjs'),{walk,kids,kid,textOf}=await import('../../app/weekly-hwpx/xml.mjs');
  const header=readXml(pkg,'Contents/header.xml'),sec=readXml(pkg,'Contents/section0.xml');
  const run=[...walk(sec.root)].filter(n=>n.name==='hp:run').find(r=>textOf(r)==='가상 나-1 제목');
  const pr=[...walk(header.root)].find(n=>n.name==='hh:charPr'&&n.attrs.id===run.attrs.charPrIDRef);
  expect(!!kid(pr,'hh:bold')).toBe(true);
  expect(kids(sec.root,'hp:p').length).toBeGreaterThan(0);
 }
 const grid=report.summary.map(a=>[a.area.join(' '),a.rows.map(r=>[(r.task??[]).join(' '),r.progress,r.owner])]);
 expect(grid).toEqual([
  ['사업영역 가',[['세부 과제 가-1',['가상 지금 상황 가-1','가상 둘째 줄'],['가상 담당/가상 동료']],['세부 과제 가-2',[],[]],['세부 과제 가-2',['가상 가-2 내 상황'],['가상 담당']]]],
  ['사업영역 나',[['세부 과제 나-1',['가상 나-1 제목','','가상 나-1 새 상황'],['가상 담당']]]],
 ]);
 // B-4 ④: 그 주 개인본 저장(초안 받기, 예전 [확정]) 직후 사진에 2. 1) 줄(파일에 넣은 지금 상황·담당)도 조직 칸과 함께.
 await expect.poll(()=>snaps.length).toBe(2);
 const biz=snaps[1].rows.filter(r=>r.section==='biz_summary');
 expect(biz.map(r=>[r.ref_key,r.label,r.owner,r.lines.map(l=>l.text)])).toEqual([
  ['wa1','사업영역 가 › 세부 과제 가-1','가상 담당/가상 동료',['가상 지금 상황 가-1','가상 둘째 줄']],
  ['wa2','사업영역 가 › 세부 과제 가-2','',['가상 가-2 내 상황']],
  ['wb1','사업영역 나 › 세부 과제 나-1','',['**가상 나-1 제목**','가상 나-1 새 상황']],
 ]);
 expect(snaps[1].rows.some(r=>r.section==='org')).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// V93-BR6(이슈 #3881, 사용자 2026-12-09 "요약표는 자유롭게 내가 수기 수정하는 편이 나음"): 홈 [주간 정리] 2. 1)도 사업 보고 화면과 같은 부품·같은 칸 글.
// 그 주 사업 기록 줄이 칸 글로 한 번 들어오고(바탕 글), 칸에서 한 줄을 지우고 고쳐 저장하면 한글 파일 2. 1)에도 고친 글 그대로(지운 줄 없음).
// (다시 읽어 그려도 지운 줄이 안 살아나는 것은 biz-week-records-inline.spec.mjs가 본다.)
// 폰 412·PC 1280. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) 저절로 들어온 기록 줄도 칸 글 — 지우고 고치면 한글 파일에도 그대로 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>{const m=r.request().method();if(m==='GET')return r.fulfill({json:[]});const b=r.request().postDataJSON();return m==='PATCH'?r.fulfill({json:[]}):r.fulfill({status:201,json:[{week_start:b.week_start,confirmed_at:'2026-11-17T05:00:00Z'}]})});
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const rec=(id,space,day,body)=>({id,workspace_id:'w',space_id:space,day,end_day:null,body,source_kind:'user',source_id:null,created_at:'2026-11-17T01:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-09','')],
  records:[rec('r1','wb1','2026-11-17','가상 나-1 기록 하나'),rec('r2','wb1','2026-11-18','가상 나-1 기록 둘')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const row=task=>box.locator('.biz-sum-table tbody tr').filter({has:page.locator('td',{hasText:new RegExp(`^${task}$`)})});
 // 빈 칸이던 나-1: 그 주 기록이 칸 글로(읽기만 줄 아님). 글이 있던 가-1은 전환이라 덧붙이지 않음.
 await expect(row('세부 과제 나-1').locator('.biz-hand-line')).toHaveText(['- 11.17. 가상 나-1 기록 하나','- 11.18. 가상 나-1 기록 둘']);
 await expect(row('세부 과제 나-1').locator('[data-bp-rec-inline]')).toHaveCount(0);
 await expect(row('세부 과제 가-1').locator('.biz-hand-line')).toHaveText(['가상 가-1 상황']);
 // 칸을 눌러 첫 줄을 지우고 둘째 줄을 고친다.
 await editCell(page,row('세부 과제 나-1').locator('[data-bp-cell="progress"]'));
 await expectDocValue(row('세부 과제 나-1'),'- 11.17. 가상 나-1 기록 하나\n- 11.18. 가상 나-1 기록 둘');
 await setDocValue(row('세부 과제 나-1'),'- 11.18. 가상 나-1 기록 둘(고침)');
 await saveDoc(row('세부 과제 나-1'));
 await expect(row('세부 과제 나-1').locator('.biz-hand-line')).toHaveText(['- 11.18. 가상 나-1 기록 둘(고침)']);
 expect(db.writes.at(-1)).toMatchObject({body:'- 11.18. 가상 나-1 기록 둘(고침)'});
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 const grid=report.summary.map(a=>[a.area.join(' '),a.rows.map(r=>[(r.task??[]).join(' '),r.progress])]);
 expect(grid.find(([a])=>a==='사업영역 나')).toEqual(['사업영역 나',[['세부 과제 나-1',['- 11.18. 가상 나-1 기록 둘(고침)']]]]);
 expect(JSON.stringify(report.summary)).not.toContain('가상 나-1 기록 하나');
 expect(db.records.map(r=>r.body)).toEqual(['가상 나-1 기록 하나','가상 나-1 기록 둘']); // 원래 기록은 그대로
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// MF2(#3956 spec-repeat에서 드러남): 같은 칸을 다른 그리기(겹친 다시 그리기·다른 탭)가 먼저 덧붙여 서버에 그 주 행이 이미 있으면 이 쪽 쓰기는 '이미 있음'(409)으로
// 실패한다. 전에는 그 실패를 말없이 넘기고 읽어 둔 옛 행으로 그려, 칸에 기록 줄이 빠진 채 남았다. 이제 쓰기가 실패하면 서버 행을 다시 읽어 그린다.
// 겹침은 시간 기다림 없이 일으킨다: 이 쪽 첫 쓰기가 서버에 닿기 직전에 같은 줄을 담은 그 주 행을 서버에 먼저 넣는다. 이름·글은 합성 값.
for(const width of [412,1280])test(`MF2 [주간 정리] 2. 1) 덧붙이기 쓰기가 '이미 있음'으로 실패해도 서버 행을 다시 읽어 칸 글 그대로 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const rec=(id,space,day,body)=>({id,workspace_id:'w',space_id:space,day,end_day:null,body,source_kind:'user',source_id:null,created_at:'2026-11-17T01:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-09','')],
  records:[rec('r1','wb1','2026-11-17','가상 나-1 기록 하나'),rec('r2','wb1','2026-11-18','가상 나-1 기록 둘')]});
 let raced=0;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_business_now',route=>{
  const req=route.request(),b=req.method()==='POST'?req.postDataJSON():null;
  if(b&&!Array.isArray(b)&&b.space_id==='wb1'&&b.week_start==='2026-11-16'&&!raced){raced++;db.now.push({...b,id:'other-paint',owner_text:'',updated_at:'2026-11-17T01:00:00Z'})}
  return route.fallback();
 });
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const row=task=>box.locator('.biz-sum-table tbody tr').filter({has:page.locator('td',{hasText:new RegExp(`^${task}$`)})});
 await expect(row('세부 과제 나-1').locator('.biz-hand-line')).toHaveText(['- 11.17. 가상 나-1 기록 하나','- 11.18. 가상 나-1 기록 둘']);
 expect(raced).toBe(1);
 expect(db.now.filter(r=>r.space_id==='wb1'&&r.week_start==='2026-11-16')).toHaveLength(1); // 같은 주 행은 하나(다시 넣지 않음)
 expect(f.errors.filter(e=>!/400|409/.test(e))).toEqual([]);
});

// WEEKLY-사업영역묶음 ①·①-b(시안 docs/design/mockups/weekly-tidy.html ②): 팀 양식은 첫 칸 = 묶음, 둘째 칸 = 내 사업영역. 한글 파일은 양식 둘째 칸 이름으로 내 줄을 찾아
// 그 칸을 채우고(세부 과제는 '◦ 이름' + 줄), 표 끝에 새 줄을 만들지 않는다. 양식에 없는 사업영역만 확정 줄 아래 한 줄에서 칸을 한 번 골라 그 주 draft(서버)에 저장. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) 한글 파일: 양식 둘째 칸으로 내 줄 찾기, 양식에 없는 사업영역은 칸 한 번 고르기 ${width}`,async({page})=>{
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['가상 빈 자리'],progress:[],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n2','wa2','2026-11-16','가상 가-2 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 await expect(box.locator('table[data-bp-grouped] tbody tr')).toHaveCount(2); // ② 묶음 표(사업영역마다 한 줄) — 바탕(양식)을 연 뒤
 const grid=report=>report.summary.map(a=>[a.area.join(' '),a.rows.map(r=>[(r.task??[]).join(' '),r.progress])]);
 const [d1]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(grid((await savedHwpReport(d1)).report)).toEqual([
  ['가상 묶음',[['사업영역 가',['◦ 세부 과제 가-1','가상 가-1 상황','◦ 세부 과제 가-2','가상 가-2 상황']],['가상 빈 자리',[]],['남의 칸',[]]]],
  ['사업영역 나',[['',[]],['세부 과제 나-1',['가상 나-1 상황']]]], // 양식에 없는 사업영역 = 아직 표 끝 새 줄(고르기 전)
 ]);
 // 확정 줄 아래 한 줄: 양식에 자리가 없는 사업영역만, 칸 고르기(내 양식 줄만 — 남의 칸 없음).
 const place=page.locator('#journalRoot [data-hwpx-place]');
 await expect(place.locator('[data-hwpx-place-row]')).toHaveCount(1);
 await expect(place).toContainText('사업영역 나: 양식에 자리가 없어 표 끝 새 줄로 넣었어요.');
 await expect(place.locator('select option')).toHaveText(['칸 선택','가상 묶음 › 사업영역 가','가상 묶음 › 가상 빈 자리','표 끝 새 줄로 두기']);
 const before=f.exec.calls.filter(c=>c.method==='PATCH'||c.method==='POST').length;
 await place.locator('select').selectOption({label:'가상 묶음 › 가상 빈 자리'});
 await expect(place).toBeHidden();
 // 고른 자리는 그 주 draft(서버)에 저장된다(앞서 돌던 임시저장이 있으면 그다음 쓰기에 실림).
 await expect.poll(()=>f.exec.calls.filter(c=>c.method==='PATCH'||c.method==='POST').slice(before).some(c=>JSON.stringify(c).includes('"places"')),{timeout:15000}).toBe(true);
 const [d2]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(grid((await savedHwpReport(d2)).report)).toEqual([
  ['가상 묶음',[['사업영역 가',['◦ 세부 과제 가-1','가상 가-1 상황','◦ 세부 과제 가-2','가상 가-2 상황']],['가상 빈 자리',['◦ 세부 과제 나-1','가상 나-1 상황']],['남의 칸',[]]]],
 ]);
 await expect(place).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-사업영역묶음 ②(시안 docs/design/mockups/weekly-tidy.html ①): 화면 2. 1) 요약표 첫 칸 = 내 양식(지난주 확정본)의 자리(한글 파일과 같은 자리 찾기).
// 한 줄 = 사업영역 하나(셋째 칸 = 자기 칸 + '◦ 세부 과제' 소제목과 줄, 지금 상황·기록이 없는 세부 과제는 줄 없음). [수정]은 수정할 칸을 고른다(저장 자리는 칸마다 그대로).
// 양식에 없는 사업영역은 첫 칸 = 자기 이름. 양식이 없는 사람은 지금 모양(위 시험들). 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) 화면 요약표 첫 칸 = 양식 자리, [수정]은 수정할 칸 고르기 ${width}`,async({page})=>{
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const table=box.locator('table[data-bp-grouped]');
 await expect(table).toBeVisible();
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 const row=name=>table.locator('tbody tr').filter({has:page.locator('td',{hasText:new RegExp(`^${name}$`)})});
 const ga=row('사업영역 가');
 // 지금 상황이 없는 세부 과제 가-2는 줄을 만들지 않는다.
 await expect(ga.locator('.biz-sub-head')).toHaveText(['◦ 세부 과제 가-1']);
 await expect(ga.locator('.biz-hand-line')).toHaveText(['가상 가-1 상황']);
 await expect(table.locator('tbody tr').nth(1).locator('.biz-sub-head')).toHaveText(['◦ 세부 과제 나-1']);
 await page.screenshot({path:`docs/design/screens/s61-42/2-groups-${width}.png`});
 // [수정](WEEKLY-화면정돈 ② STD C10): 칸 전체가 글상자 하나(자기 칸 줄 + '◦ 세부 과제' 줄). 칸 고르기 상자·안내 줄 없음.
 await editCell(page,ga.locator('[data-bp-cell="progress"]'));
 await expect(ga.locator('select[data-bp-target]')).toHaveCount(0);
 await expectDocValue(ga,'◦ 세부 과제 가-1\n가상 가-1 상황');
 // '◦ 세부 과제 가-2' 줄을 더해 쓰면 그 칸에, 맨 위(소제목 앞) 줄은 사업영역 자기 칸에 저장된다.
 await setDocValue(ga,'가상 가 자기 칸\n◦ 세부 과제 가-1\n가상 가-1 상황\n◦ 세부 과제 가-2\n가상 가-2 새 상황');
 await saveDoc(ga);
 await expect(ga.locator('.biz-sub-head')).toHaveText(['◦ 세부 과제 가-1','◦ 세부 과제 가-2']);
 await expect(ga.locator('.biz-hand-line').first()).toHaveText('가상 가 자기 칸');
 expect(db.writes.slice(-2)).toEqual([expect.objectContaining({space_id:'wa',week_start:'2026-11-16',body:'가상 가 자기 칸'}),expect.objectContaining({space_id:'wa2',week_start:'2026-11-16',body:'가상 가-2 새 상황'})]);
 await page.screenshot({path:`docs/design/screens/s61-42/2-groups-edited-${width}.png`});
 // 한글 파일도 같은 자리: 자기 칸 글이 맨 위, 세부 과제는 '◦ 이름' + 줄.
 const [d1]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(d1);
 expect(report.summary[0].rows[0].progress).toEqual(['가상 가 자기 칸','◦ 세부 과제 가-1','가상 가-1 상황','◦ 세부 과제 가-2','가상 가-2 새 상황']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-수정열기·글지우기: 묶음 표 [수정]은 글이 보이는 칸을 기존 글 그대로 열고(자기 칸이 비고 세부 과제 칸에 글이 있어도), 저장하면 그 칸이 바뀌며,
// 취소하면 원문 그대로. WEEKLY-화면정돈 ②: [이 칸 글 삭제] 대신 칸 메뉴 [비우기](확인 뒤 비우고 [되돌리기]로 살린다). 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) [수정]은 기존 글을 채워 열고 글 칸을 지울 수 있다 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const table=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box] table[data-bp-grouped]');
 await expect(table).toBeVisible();
 const ga=table.locator('tbody tr').filter({has:page.locator('td',{hasText:/^사업영역 가$/})});
 // [수정]은 칸 전체 글('◦ 세부 과제 가-1' + 줄)을 채워 열고 커서는 글 끝(V91-BR2: 노트와 같은 편집기 — 치면 글 끝에 붙는다).
 await editCell(page,ga.locator('[data-bp-cell="progress"]'));
 await expectDocOpen(ga);
 await expectDocValue(ga,'◦ 세부 과제 가-1\n가상 가-1 상황');
 await page.keyboard.insertText('끝');
 await expectDocValue(ga,'◦ 세부 과제 가-1\n가상 가-1 상황끝');
 // 안내 줄·칸 고르기·[이 칸 글 삭제] 없음, 저장·취소 단추도 없다(Enter·바깥 누름 저장, Esc 취소).
 await expect(ga.locator('.biz-write-hint,select[data-bp-target],[data-bp-edit-clear],[data-bp-edit-save],[data-bp-edit-cancel]')).toHaveCount(0);
 // Esc = 쓰던 글을 버리고 원문 그대로, 저장 요청도 없다.
 await setDocValue(ga,'◦ 세부 과제 가-1\n가상 쓰던 글');
 const writes=db.writes.length;
 await docInput(ga).press('Escape');
 await expect(ga.locator('.biz-hand-line')).toHaveText(['가상 가-1 상황']);
 expect(db.writes.length).toBe(writes);
 // 저장하면 같은 칸(가-1)이 바뀐다 — 자기 칸에 새 줄이 생기지 않는다. Enter로 저장.
 await editCell(page,ga.locator('[data-bp-cell="progress"]'));
 await setDocValue(ga,'◦ 세부 과제 가-1\n가상 가-1 고친 상황');
 await saveDoc(ga);
 await expect(ga.locator('.biz-hand-line')).toHaveText(['가상 가-1 고친 상황']);
 await expect(ga.locator('.biz-sub-head')).toHaveText(['◦ 세부 과제 가-1']);
 expect(db.writes.length).toBe(writes+1);
 expect(db.writes.at(-1)).toMatchObject({space_id:'wa1',body:'가상 가-1 고친 상황'});
 // [비우기]: 확인 → 칸의 모든 줄을 비움(저장은 빈 글) → [되돌리기]로 원문이 다시 보인다. 빈 칸의 [비우기]는 흐림.
 await cellAct(page,ga.locator('[data-bp-cell="progress"]'),'clear');
 await expect(page.locator('.kptu-ask .kptu-ask-text')).toHaveText('이 칸의 글을 비울까요?');
 await page.locator('.kptu-ask .kptu-ask-actions .danger').click();
 await expect(ga.locator('.biz-hand-line')).toHaveCount(0);
 expect(db.writes.at(-1)).toMatchObject({body:''});
 await page.locator('.kptu-notice-undo').click();
 await expect(ga.locator('.biz-hand-line')).toHaveText(['가상 가-1 고친 상황']);
 expect(db.writes.at(-1)).toMatchObject({body:'가상 가-1 고친 상황'});
 const own=await cellMenu(page,ga.locator('[data-bp-cell="owner"]'));
 await expect(own.locator('[data-row-item="clear"]')).toHaveAttribute('aria-disabled','true');
 await expect(own.locator('[data-row-item]')).toHaveText(['비우기']);
 await page.keyboard.press('Escape');
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-화면정돈 ② 0순위(사용자 2026-11-28 09:12 "파란색 표시부분 수정 삭제 안됨"): 사업영역 자기 칸과 세부 과제 칸에 같은 글이 들어가 있으면
// 화면에는 세부 과제 아래 한 번만 보이고, [수정] 글상자에도 한 번, 한글 파일에도 한 번. 글상자에서 지우면 두 칸 모두에서 빠진다(보이는 줄은 모두 고치고 지울 수 있음).
// 폰은 칸을 꾹 눌러 같은 메뉴. 이름·글은 합성 값.
for(const width of [412,1280])test(`C10 [주간 정리] 2. 1) 0순위: 자기 칸·세부 과제 칸에 같은 글 = 한 번만 보이고 지울 수 있다(화면·한글 파일) ${width}`,async({page})=>{
 test.setTimeout(90000);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n0','wa','2026-11-09','- 가상 연구 착수'),now('n1','wa1','2026-11-09','- 가상 연구 착수')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const table=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box] table[data-bp-grouped]');
 await expect(table).toBeVisible();
 const ga=table.locator('tbody tr[data-bp-area="사업영역 가"]');
 // 화면: 소제목 없는 맨 위 줄 없이 '◦ 세부 과제 가-1' 아래 한 번.
 await expect(ga.locator('[data-bp-box="progress"] > p')).toHaveText(['◦ 세부 과제 가-1','- 가상 연구 착수']);
 // 한글 파일도 한 번.
 const [d1]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect((await savedHwpReport(d1)).report.summary[0].rows[0].progress).toEqual(['◦ 세부 과제 가-1','- 가상 연구 착수']);
 // 꾹 누르기(폰)·우클릭(PC) [수정] → 글상자에 보이는 줄 그대로. 줄을 지우고 저장하면 두 칸 모두 비워진다.
 await editCell(page,ga.locator('[data-bp-cell="progress"]'),{hold:width<761});
 await expectDocValue(ga,'◦ 세부 과제 가-1\n- 가상 연구 착수');
 await setDocValue(ga,'');
 await saveDoc(ga);
 await expect(ga.locator('.biz-now-empty')).toHaveText('—');
 await expect.poll(()=>['wa','wa1'].map(sp=>db.now.filter(r=>r.space_id===sp).sort((a,b)=>b.week_start.localeCompare(a.week_start))[0]?.body)).toEqual(['','']);
 const [d2]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect((await savedHwpReport(d2)).report.summary[0].rows[0].progress).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// MF2(요청 #3943, main 시험 깨짐 #3929 뒤 spec-repeat에서 드러남): 주간 정리가 열린 뒤 늦게 온 읽기·저장 답으로 전체를 다시 그려도
// ① 2. 1) 요약표에서 열어 둔 [수정] 글상자는 닫히거나 저절로 저장되지 않고, 쓰던 글·초점이 그대로다(전에는 상자가 잠깐 떼어지며 '칸 떠남'으로 저장·닫힘).
// ② 4. 조직보고 칸은 그 주 표가 한 번 그려진 뒤 기다림 자리로 되돌아가지 않는다(그 주 초안이 오기 전에 '구성 정해짐'으로 먼저 그렸다가 다시 기다리던 깜박임).
// 다시 그리기는 앱이 이미 듣는 신호(자료 분류 바뀜 → 주간 정리 전체 다시 그리기)로 일으킨다 — 시간 기다림 없이 매번 같은 순서. 이름·글은 합성 값.
for(const width of [412,1280])test(`MF2 [주간 정리] 전체 다시 그리기: 2. 1) 열어 둔 글상자 그대로 · 4. 표는 기다림으로 되돌아가지 않음 ${width}`,async({page})=>{
 test.setTimeout(90000);
 await page.addInitScript(()=>{
  // 4. 칸이 바뀔 때마다 (보는 주 제목, 표/기다림)을 적는다.
  window.__orgsSeq=[];
  const look=()=>{const s=document.querySelector('[data-journal-weekly] [data-weekly-flow-cells="orgs"]');if(!s)return;const st=s.querySelector('table.wl-weekly')?'table':s.querySelector('[data-wait]')?'wait':'';if(!st)return;
   const w=document.querySelector('[data-journal-weekly-title]')?.textContent??'',last=window.__orgsSeq.at(-1);if(!last||last[0]!==w||last[1]!==st)window.__orgsSeq.push([w,st]);};
  new MutationObserver(look).observe(document,{subtree:true,childList:true});
 });
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','- 가상 연구 착수')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const table=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box] table[data-bp-grouped]');
 await expect(table).toBeVisible();
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="orgs"] table.wl-weekly')).toBeVisible();
 const ga=table.locator('tbody tr[data-bp-area="사업영역 가"]');
 await editCell(page,ga.locator('[data-bp-cell="progress"]'),{hold:width<761});
 await expectDocOpen(ga);
 await expectDocValue(ga,'◦ 세부 과제 가-1\n- 가상 연구 착수');
 await setDocValue(ga,'◦ 세부 과제 가-1\n- 쓰는 중인 글');
 const writes=db.writes.length;
 // 전체 다시 그리기 두 번(늦게 온 읽기 답과 같은 길).
 for(let i=0;i<2;i++){
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:document-categories-changed')));
  await expectDocOpen(ga); // 글상자가 그대로 있고 초점도 그 안
  await expectDocValue(ga,'◦ 세부 과제 가-1\n- 쓰는 중인 글');
 }
 expect(db.writes.length).toBe(writes); // 다시 그리기는 저장이 아니다
 // 사람이 저장하면 그때 저장된다(옮겨 붙은 같은 글상자).
 await saveDoc(ga);
 await expect.poll(()=>db.now.filter(r=>r.space_id==='wa1').sort((a,b)=>b.week_start.localeCompare(a.week_start))[0]?.body).toBe('- 쓰는 중인 글');
 // ② 보는 주(마지막 주)에서 4. 칸은 표가 보인 뒤 기다림으로 되돌아가지 않았다.
 const title=await page.locator('[data-journal-weekly-title]').textContent();
 const seq=(await page.evaluate(()=>window.__orgsSeq)).filter(([w])=>w===title).map(([,s])=>s);
 expect(seq.slice(seq.indexOf('table'))).toEqual(['table']);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// S67-31(S67-30 범위 밖 발견): 2. 1) 첫 칸 묶음(양식 자리)은 다른 주에 갔다 오거나 새로고침해도 그대로. 그 주 칸 줄이 이미 있어 [주간 정리]가
// 바탕을 다시 열지 않던 때는 묶음이 사라졌다 — 이제 묶음의 원본(그 주 바탕)을 한글 파일 상자가 한 번 다시 연다. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) 첫 칸 묶음: 주 이동 왕복·새로고침 뒤에도 그대로 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const heads=box.locator('table[data-bp-grouped] tbody th');
 await expect(heads).toHaveText(['가상 묶음','사업영역 나']);
 // 그 주 칸 줄이 서버에 저장될 때까지(다시 들어오면 [주간 정리]가 바탕을 열지 않는 상태).
 await expect.poll(()=>!!f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.proposed,{timeout:15000}).toBe(true);
 // 같은 종류 전수: 주간 정리 절마다 모양(제목·표 줄 수·첫 칸 이름)이 왕복·새로고침 뒤에도 같은지 함께 본다.
 const shape=()=>page.evaluate(()=>[...document.querySelectorAll('#journalRoot [data-journal-weekly-chapter]')].map(c=>[c.dataset.journalWeeklyChapter,c.querySelector('h4')?.textContent??'',
  [...c.querySelectorAll('table')].map(t=>[t.className,t.querySelectorAll('tbody tr').length,[...t.querySelectorAll('tbody th')].map(h=>h.textContent.trim()).join('/')].join(':')).join(' | ')]));
 await page.waitForTimeout(500);
 const shape0=await shape();
 // ① 지난주로 갔다가 다시 이 주로.
 await page.locator('#journalRoot [data-journal-prev]').click();
 await expect(page.locator('#journalRoot [data-journal-weekly-title]')).toContainText('11월 9일');
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(heads).toHaveText(['가상 묶음','사업영역 나'],{timeout:15000});
 await expect(box.locator('tbody tr[data-bp-area="사업영역 가"] .biz-sub-head')).toHaveText(['◦ 세부 과제 가-1']);
 await expect.poll(shape,{timeout:15000}).toEqual(shape0);
 // ② 새로고침 뒤에도.
 await page.reload();
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 await expect(heads).toHaveText(['가상 묶음','사업영역 나'],{timeout:15000});
 // 묶음이 한 번 늦게 들어온 뒤에는 더 바뀌지 않는다(같은 모양으로 머묾).
 await page.waitForTimeout(800);
 await expect(heads).toHaveText(['가상 묶음','사업영역 나']);
 await expect.poll(shape,{timeout:15000}).toEqual(shape0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// S67-30 WEEKLY-칸빼기합치기(요청함 11/20 13:06): 2. 1) 사업영역 줄 ⋯ [다른 칸 안으로](받는 칸 안 '◦ 이름'으로, 한글 파일도 그 자리) · [따로 두기] ·
// [이 칸 빼기](이번 주 글이 있으면 한 번 묻기, 표 아래 '주간보고에서 뺀 칸 [다시 넣기]'). 사업영역·지금 상황은 그대로, 그 주 draft.places(서버)에만 표시. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 2. 1) 칸 빼기·다시 넣기·다른 칸 안으로·따로 두기 ${width}`,async({page})=>{
 test.setTimeout(90000); // 한글 파일 두 번 만들기 + 주 오가기
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const db=await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const table=box.locator('table[data-bp-grouped]');
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 const row=name=>table.locator(`tbody tr[data-bp-area="${name}"]`);
 const menu=async(name,item)=>{const m=row(name).locator('details.row-more');if(!(await m.evaluate(e=>e.open)))await m.locator('summary').click();await m.locator('.row-more-menu button',{hasText:item}).first().click();};
 const placesOf=()=>{const r=f.exec.rows.find(x=>x.week_start==='2026-11-16');return r?.draft?.places?.map??null;};
 const grid=report=>report.summary.map(a=>[a.area.join(' '),a.rows.map(r=>[(r.task??[]).join(' '),r.progress])]);
 // ① 다른 칸 안으로: 사업영역 나 → 사업영역 가 칸 안. 표는 한 줄, 가 칸에 '◦ 사업영역 나 · 세부 과제 나-1'.
 await menu('사업영역 나','다른 칸 안으로');
 const pick=row('사업영역 나').locator('select[data-bp-into-pick]');
 await expect(pick.locator('option')).toHaveText(['선택','사업영역 가']);
 await page.screenshot({path:`docs/design/screens/s67-30/a-into-pick-${width}.png`});
 await pick.selectOption({label:'사업영역 가'});
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음']);
 await expect(row('사업영역 가').locator('.biz-sub-head')).toHaveText(['◦ 세부 과제 가-1','◦ 사업영역 나 · 세부 과제 나-1']);
 await expect.poll(placesOf,{timeout:15000}).toMatchObject({'사업영역 나':{into:'사업영역 가'}});
 await page.screenshot({path:`docs/design/screens/s67-30/a-into-done-${width}.png`});
 let [d]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(grid((await savedHwpReport(d)).report)).toEqual([
  ['가상 묶음',[['사업영역 가',['◦ 세부 과제 가-1','가상 가-1 상황','◦ 사업영역 나 · 세부 과제 나-1','가상 나-1 상황']],['남의 칸',[]]]],
 ]);
 // [수정] 글상자에도 넣은 칸이 '◦' 줄로 있고, 저장 자리는 원래 칸(wb1) 그대로.
 await editCell(page,row('사업영역 가').locator('[data-bp-cell="progress"]'));
 await expectDocValue(row('사업영역 가'),'◦ 세부 과제 가-1\n가상 가-1 상황\n◦ 사업영역 나 · 세부 과제 나-1\n가상 나-1 상황');
 await setDocValue(row('사업영역 가'),'◦ 세부 과제 가-1\n가상 가-1 상황\n◦ 사업영역 나 · 세부 과제 나-1\n가상 나-1 고친 상황');
 await saveDoc(row('사업영역 가'));
 await expect.poll(()=>db.now.find(r=>r.space_id==='wb1'&&r.week_start==='2026-11-16')?.body).toBe('가상 나-1 고친 상황');
 // ② 따로 두기: 가 칸 ⋯ → 다시 두 줄.
 await menu('사업영역 가','사업영역 나 따로 두기');
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 await expect.poll(placesOf,{timeout:15000}).toEqual({'사업영역 나':{area:'',task:''}});
 // ③ 이 칸 빼기: 이번 주 글이 있어 한 번 묻는다 → 빼면 표에서 빠지고 아래 한 줄.
 await menu('사업영역 나','빼기');
 expect(await answerAsk(page,true)).toContain('사업영역 나 칸에 이번 주 글이 있어요');
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음']);
 const hiddenLine=box.locator('[data-bp-hidden-line]');
 await expect(hiddenLine).toHaveText('주간 보고에서 뺀 칸: 사업영역 나 다시 넣기');
 await expect.poll(placesOf,{timeout:15000}).toMatchObject({'사업영역 나':{hide:true}});
 await page.screenshot({path:`docs/design/screens/s67-30/a-hidden-${width}.png`});
 [d]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 expect(grid((await savedHwpReport(d)).report)).toEqual([
  ['가상 묶음',[['사업영역 가',['◦ 세부 과제 가-1','가상 가-1 상황']],['남의 칸',[]]]],
 ]);
 // 새로고침 뒤에도(그 주 draft를 서버에서 다시 읽음) 뺀 그대로. 원래 지금 상황은 지우지 않았다.
 await page.reload();
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 // (새로 들어와도 첫 칸 묶음 그대로 — S67-31: 그 주 바탕을 다시 연다. 뺀 칸·넣은 칸 모양도 같다.)
 const areaRows=box.locator('table.biz-sum-table tbody tr[data-bp-area]');
 await expect.poll(()=>areaRows.evaluateAll(t=>t.map(r=>r.dataset.bpArea)),{timeout:15000}).toEqual(['사업영역 가']);
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음'],{timeout:15000});
 await expect(hiddenLine).toContainText('사업영역 나');
 expect(db.writes.every(w=>w.body!=='')).toBe(true);
 // ④ 다시 넣기.
 await hiddenLine.getByRole('button',{name:'사업영역 나 칸 다시 넣기'}).click();
 await expect.poll(()=>areaRows.evaluateAll(t=>t.map(r=>r.dataset.bpArea))).toEqual(['사업영역 가','사업영역 나']);
 await expect(hiddenLine).toHaveCount(0);
 await expect(box.locator('table.biz-sum-table')).toContainText('가상 나-1 고친 상황');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// SC1-요약표안쪽스크롤없음(요청 #3927, 사용자 결정 '창·화면 안에 또 작은 스크롤 상자를 두지 않는다'): 주간 보고 2. 1) 요약표 상자는
// 줄이 많아도·표 아래 '뺀 칸 [다시 넣기]' 줄이 있어도 안쪽 세로 스크롤이 없다(상자 scrollHeight == clientHeight, 표~본문 사이 스크롤 칸 0),
// 머리 줄은 상자 위에 다 보이고, 화면 스크롤 하나로 표 끝까지 보인다. 폰도 가로로 넘치지 않는다. 이름·글은 합성 값.
for(const width of [412,1280,1920])test(`[주간 정리] 2. 1) 요약표는 안쪽 스크롤 상자 없이 화면 스크롤 하나로 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 const long=Array.from({length:30},(_,i)=>`- 가상 진행 줄 ${i+1}`).join('\n');
 await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09',long),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 const table=box.locator('table[data-bp-grouped]');
 await expect(table.locator('tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 // 표 아래 '뺀 칸 [다시 넣기]' 줄(글자 버튼의 넓힌 누르는 자리가 상자 아래로 몇 px 넘친다)을 실제 동작으로 만든다.
 const m=table.locator('tbody tr[data-bp-area="사업영역 나"] details.row-more');
 await m.locator('summary').click();await m.locator('.row-more-menu button',{hasText:'빼기'}).first().click();
 expect(await answerAsk(page,true)).toContain('사업영역 나 칸에 이번 주 글이 있어요');
 await expect(box.locator('[data-bp-hidden-line]')).toContainText('다시 넣기');
 await expect(table.locator('tbody .biz-hand-line,tbody .biz-cell-line').filter({hasText:'가상 진행 줄 30'})).toHaveCount(1);
 const probe=()=>box.evaluate(b=>{
  const t=b.querySelector('table');const scrollers=[];
  for(let e=t.parentElement;e&&e!==document.body;e=e.parentElement){const s=getComputedStyle(e);if(/auto|scroll|hidden/.test(s.overflowY)&&e.scrollHeight>e.clientHeight)scrollers.push(e.className||e.tagName)}
  for(let e=t.parentElement;e&&e!==document.body;e=e.parentElement){const s=getComputedStyle(e);if(/auto|scroll/.test(s.overflowY))scrollers.push('scroll-container:'+(e.className||e.tagName))}
  const head=t.querySelector('thead').getBoundingClientRect(),br=b.getBoundingClientRect();
  return {sh:b.scrollHeight,ch:b.clientHeight,sw:b.scrollWidth,cw:b.clientWidth,top:b.scrollTop,scrollers:[...new Set(scrollers)],headIn:head.top>=br.top-0.5,pageW:document.documentElement.scrollWidth<=innerWidth};
 });
 const r=await probe();
 expect(r.scrollers).toEqual([]);
 expect(r.sh).toBe(r.ch);
 expect(r.top).toBe(0);
 expect(r.headIn).toBe(true);
 expect(r.sw).toBe(r.cw);
 expect(r.pageW).toBe(true);
 // 머리 줄 → 마지막 줄까지 화면 스크롤로: 마지막 줄을 화면에 들이면 상자는 그대로(scrollTop 0)이고 그 줄이 창 안에 보인다.
 const lastLine=table.locator('tbody').getByText('가상 진행 줄 30',{exact:false}).first();
 await lastLine.scrollIntoViewIfNeeded();
 await expect(lastLine).toBeInViewport();
 expect(await box.evaluate(b=>b.scrollTop)).toBe(0);
 expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(0);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// ORG-쟁의단계 ②(2026-10-24 사용자 결정): 3. 2) 투쟁 사업장 현황을 쟁의 단계로 채운다. 이 주(10.5~10.11): 투쟁 중은 첫 줄 '- 단계(M.D)' + 직전 확정본 줄 그대로,
// 이번 주 끝남은 한 줄만, 직전 확정본에 있던 줄인데 더는 투쟁 중이 아니면 말없이 지우지 않고 '삭제할까요?' 고칠 목록. 단계를 못 읽으면 직전 확정본 그대로.
const siteCell=(page,name)=>page.locator('#journalRoot [data-weekly-flow-cells="sites"] [data-flow-cell]').filter({has:page.locator('.weekly-flow-label',{hasText:new RegExp(`^${name}$`)})});
const SITES_TEAM={sites:[{org:['가상 노동조합'],status:['- 조정 신청(9.28)','- 지난주 현황 줄']},{org:['나 지역 모임'],status:['- 지난 투쟁 소식']}]};
async function stageFixture(page,width,{history,fail=false,noEnd=false,team=SITES_TEAM}){
 const f=await hwpxFixture(page,{width,team});
 await page.route(/\/rest\/v1\/app_dispute_stages(\?|$)/,r=>fail?r.fulfill({status:500,json:{message:'QA failure'}}):r.fulfill({json:defaultStageRows()}));
 // noEnd: DB 20261024180000 적용 전(end_date 칸 없음) → 끝 날짜를 고르면 400(42703).
 await page.route(/\/rest\/v1\/app_suborganization_dispute_stages(\?|$)/,r=>noEnd&&/end_date/.test(new URL(r.request().url()).searchParams.get('select')||'')?r.fulfill({status:400,json:{code:'42703',message:'column app_suborganization_dispute_stages.end_date does not exist'}}):r.fulfill({json:history}));
 return f;
}
const hist=(org,stage,date)=>({id:`h-${org}-${date}`,organization_id:org,stage_id:stage,stage_name:defaultStageRows().find(r=>r.id===stage).name,stage_date:date,created_at:`${date}T00:00:00Z`});
for(const width of [390,1280])test(`[주간 정리] 투쟁 사업장: 쟁의 단계 줄은 넣지 않음(사용자 11/13 — 투쟁 중은 칸 그대로) ${width}`,async({page})=>{
 await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-10-09')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const sites=page.locator('#journalRoot [data-weekly-flow-cells="sites"]');
 await expect(sites.locator('.weekly-flow-label')).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(cellLines(siteCell(page,'가상 노동조합'))).toHaveText(['- 지난주 현황 줄']); // 예전 앱 단계 줄('- 조정 신청(9.28)')도 뺌
 await expect(cellLines(siteCell(page,'나 지역 모임'))).toHaveText(['- 지난 투쟁 소식']);
 await expect(page.locator('#journalRoot [data-flow-site-stage]')).toHaveCount(0);
 await expect(hwpx(page).locator('[data-hwpx-stage-fix]')).toHaveCount(0); // WEEKLY-아래칸파일만: '수정할 목록(줄 비우기)'은 없앰
 await expect(hwpx(page).locator('[data-hwpx-stage-note]')).toHaveCount(0);
});
// WEEKLY-아래칸파일만(사용자 22:33 "기록 제안 없애 잘 안 씀"): 더는 투쟁 중이 아닌 확정본 줄을 묻던 '수정할 목록 · [줄 비우기]'는 없앴다 —
// 줄은 말없이 지우지 않고 칸에 그대로 남는다(사람이 칸에서 빼기).
for(const width of [390,1280])test(`[주간 정리] 투쟁 사업장: 더는 투쟁 중이 아닌 확정본 줄은 칸에 그대로, 묻는 목록 없음 ${width}`,async({page})=>{
 await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-09-28')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect(cellLines(siteCell(page,'나 지역 모임'))).toHaveText(['- 지난 투쟁 소식']);
 await expect(hwpx(page).locator('[data-hwpx-stage-fix],[data-hwpx-stage-clear],[data-weekly-confirm-tab]')).toHaveCount(0);
});
// WEEKLY-아래칸파일만(2026-11-28 22:33·22:37 사용자 결정, docs/design/approved/weekly-tidy.md ④ 절 — ② 3번 확정 막대를 대신함):
// 본문 한 칸(PC·폰) + 본문 맨 끝 파일 카드(고정 없음 — WEEKLY-파일칸고정풀기)(초안 [받기] · 수정본 [업로드]). 탭·확정 시각·확정 단추·⋯ 없음.
// 확인이 필요한 것(여기선 AI 초안 소식 한 줄)은 단추 줄 위에 있을 때만. 글자는 네 단계, 3·4번 같은 크기, 줄 입력 한 줄.
for(const width of [412,1280])test(`WEEKLY-아래칸파일만: 아래 칸 파일 줄 둘·탭 없음, 본문 한 칸, 글자 네 단계, 줄 입력 한 줄 ${width}`,async({page})=>{
 await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-09-28')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const box=hwpx(page),bar=box.locator('[data-weekly-confirm-bar]');
 await expect(fileActs(bar)).toHaveText(['다운로드','업로드']);
 for(const b of await bar.locator('button:visible').all())await expect(b).toHaveClass(/\brow-act\b/); // 공용 ③ 글자 단추(테두리·채움 없음)
 await expect(box.locator('[data-weekly-confirm-tab],[data-hwpx-confirm],[data-hwpx-confirm-state],details.row-more,[data-hwpx-unmatched],[data-hwpx-stage-fix]')).toHaveCount(0);
 // 칸 위 '확인할 것': AI 초안 소식(이 시험의 AI 서버는 바쁨 500)이 있을 때만, 단추 줄 위.
 const checks=box.locator('[data-weekly-checks]');
 await expect(box.locator('[data-hwpx-ai-draft]')).toBeVisible();
 expect((await checks.boundingBox()).y).toBeLessThan((await bar.boundingBox()).y);
 // 본문 한 칸: 아래 칸은 PC에서도 본문 오른쪽이 아니라 같은 폭.
 const slot=await page.locator('#journalRoot [data-journal-weekly] > [data-weekly-flow-confirm]').boundingBox();
 const one=await page.locator('#journalRoot [data-journal-weekly-chapter="requests"]').boundingBox();
 expect(Math.abs(slot.x-one.x)).toBeLessThan(24);expect(slot.width).toBeGreaterThan(one.width-48);
 // WEEKLY-파일칸고정풀기(2026-11-29 사용자 "걍 맨 아래 둬"): 고정(fixed/sticky) 아님 — 본문 맨 끝 보통 칸(5. 주요 일정 다음), 스크롤하면 본문과 함께 움직인다.
 await expectFilesInFlow(page);
 // 글자 단계(WEEKLY-제목서식이 '네 단계'를 고침): 보이는 글자 크기는 1.·1)·(1) 제목·줄 글자·날짜 값뿐. 3·4번 제목 같은 크기, 칸 이름도 같은 크기.
 const look=await page.evaluate(()=>{
  const px=v=>{const e=document.createElement('span');e.style.fontSize=`var(${v})`;document.body.append(e);const r=getComputedStyle(e).fontSize;e.remove();return r;};
  const root=document.querySelector('#journalRoot [data-journal-weekly]'),sizes=new Set();
  for(const e of root.querySelectorAll('*')){if(!e.getClientRects().length||e.closest('.row-more summary'))continue;if(![...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim()))continue;sizes.add(getComputedStyle(e).fontSize);}
  const fs=sel=>[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length).map(e=>getComputedStyle(e).fontSize);
  return {sizes:[...sizes],allowed:[px('--ds-weekly-h1-text'),px('--ds-weekly-h2-text'),px('--ds-weekly-h3-text'),px('--ds-text-row'),px('--ds-text-meta'),px('--ds-compact-text')],
   heads:fs('[data-journal-weekly-chapter] > h4'),subs:fs('[data-journal-weekly-chapter] > .journal-weekly-part > .journal-weekly-sub:not(.journal-weekly-range)'),range:fs('.journal-weekly-sub.journal-weekly-range'),meta:px('--ds-text-meta'),siteName:fs('[data-weekly-flow-cells="sites"] .weekly-flow-label b'),
   siteLine:fs('[data-weekly-flow-cells="sites"] .weekly-flow-text'),row:px('--ds-text-row'),h1:px('--ds-weekly-h1-text'),h2:px('--ds-weekly-h2-text'),h3:px('--ds-weekly-h3-text')};
 });
 for(const size of look.sizes)expect(look.allowed).toContain(size);
 expect(new Set(look.heads)).toEqual(new Set([look.h1]));
 expect(new Set(look.subs)).toEqual(new Set([look.h2]));
 expect(new Set(look.range)).toEqual(new Set([look.meta])); // 날짜 범위 머리 줄은 1) 단계가 아닌 작은 글자(weekly-tidy.md ⑤ A3)
 expect(new Set(look.siteName)).toEqual(new Set([look.h3]));
 expect(new Set(look.siteLine)).toEqual(new Set([look.row]));
 // 줄 입력: 입력칸·[취소](글자 단추)·[저장](작은 버튼)이 한 줄.
 const c=flowCell(page,'사업영역 가 › 세부 과제 가-1');
 await c.getByRole('button',{name:'사업영역 가 › 세부 과제 가-1 칸에 줄 추가'}).click();
 const form=c.locator('.weekly-flow-edit'),input=form.locator('[data-flow-input]'),cancel=form.getByRole('button',{name:'취소'}),save=form.getByRole('button',{name:'저장'});
 await expect(input).toBeVisible();
 const [bi,bc,bs]=await Promise.all([input,cancel,save].map(l=>l.boundingBox()));
 const mid=b=>b.y+b.height/2;
 expect(Math.abs(mid(bi)-mid(bs))).toBeLessThan(8);expect(Math.abs(mid(bc)-mid(bs))).toBeLessThan(2);
 expect(bc.x).toBeGreaterThan(bi.x);expect(bs.x).toBeGreaterThan(bc.x);
 const st=await Promise.all([cancel,save].map(l=>l.evaluate(e=>{const c=getComputedStyle(e);return {h:c.height,bg:c.backgroundColor,border:c.borderTopColor};})));
 const compact=await page.evaluate(()=>{const e=document.createElement('span');e.style.height='var(--ds-compact-height)';e.style.display='block';document.body.append(e);const r=getComputedStyle(e).height;e.remove();return r;});
 expect(st[1].h).toBe(compact); // [저장] = 작은 채운 버튼
 await expect(cancel).toHaveClass(/\brow-act\b/); // [취소] = 공용 글자 단추(③)
 expect(st[0].bg).toBe('rgba(0, 0, 0, 0)');expect(st[1].bg).not.toBe('rgba(0, 0, 0, 0)');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
// WEEKLY-아래칸파일만 — 2026-11-28 22:41 사용자 확정 시안(PR #3312 댓글, weekly-tidy.md ④-2): 아래 칸 = 얇은 테두리 카드 안 파일 줄 둘.
//   ① 주간 보고 초안: 파일 그림 + 이름(굵게 한 단계) / 아래 작은 회색 '자동 저장 · HH:MM' … [⤓ 받기]
//   ② 내 수정본: 연필 그림 + 이름 / 아래 '파일이름 · MM/DD HH:MM'(없으면 '아직 없음') … [⤓ 받기][⇄ 바꾸기](없으면 [📎 업로드])
//   동작은 그림 + 짧은 글자, 테두리·바탕 없음, 두 줄 모두 동작은 줄 오른쪽 끝 같은 자리, 누르는 범위 44px. 긴 단추 글자('주간 보고 초안 받기' 등) 없음.
//   폰(360·412·412 큰 글자)은 위아래 두 줄, 폴드 펼침 884·PC 1280은 옆으로 두 칸 + 가운데 가는 세로 선. 가로 밀기 없음, 아래 메뉴 막대와 안 겹침.
//   글자는 테마 10가지 × 밝은·어두운 화면에서 카드 바탕과 대비 4.5:1 이상.
const BAR_THEMES=['ink','olive','khaki','army','beige','sage','mocha','navy','teal'];
async function barLook(page){
 return page.evaluate(()=>{
  const bar=document.querySelector('#journalRoot [data-weekly-confirm-bar]'),z=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
  const br=bar.getBoundingClientRect(),box=e=>e.getBoundingClientRect();
  const rows=[...bar.querySelectorAll('[data-weekly-file]')].map(r=>{
   const acts=[...r.querySelectorAll('.weekly-file-acts > button')].filter(b=>b.getClientRects().length);
   const cs=b=>getComputedStyle(b),hit=b=>{const a=getComputedStyle(b,'::after');return parseFloat(a.height)||0;};
   return {key:r.dataset.weeklyFile,rect:box(r).toJSON(),name:r.querySelector('.weekly-file-name')?.textContent??'',sub:r.querySelector('[data-weekly-file-sub]')?.textContent??'',
    ico:!!r.querySelector(':scope > .weekly-file-ico svg'),nameW:Number(cs(r.querySelector('.weekly-file-name')).fontWeight),subW:Number(cs(r.querySelector('[data-weekly-file-sub]')).fontWeight),
    nameFs:cs(r.querySelector('.weekly-file-name')).fontSize,subFs:cs(r.querySelector('[data-weekly-file-sub]')).fontSize,
    actRight:acts.length?Math.round(box(acts.at(-1)).right):null,borderLeft:parseFloat(cs(r).borderLeftWidth)||0,
    acts:acts.map(b=>({glyph:!!b.querySelector('.weekly-file-glyph,svg'),bg:cs(b).backgroundColor,border:parseFloat(cs(b).borderTopWidth)||0,hit:hit(b),inside:box(b).left>=br.left-1&&box(b).right<=br.right+1}))};
  });
  const card=bar.closest('.journal-hwpx'),cc=getComputedStyle(card);
  const tab=document.querySelector('.mobile-tabs');const tabTop=tab&&tab.getClientRects().length&&getComputedStyle(tab).display!=='none'?tab.getBoundingClientRect().top:Infinity;
  return {rows,cardBorder:parseFloat(cc.borderTopWidth)||0,cardRight:Math.round(br.right),longText:/초안 받기|수정본 받기|수정본 교체|수정본 업로드/.test(bar.innerText),
   pageOverflow:document.documentElement.scrollWidth-innerWidth,barBottom:br.bottom*z,tabTop:tabTop*z,vh:innerHeight};
 });
}
async function barContrast(page){
 return page.evaluate(()=>{
  const cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
  const rgb=v=>{cv.clearRect(0,0,1,1);cv.fillStyle='#fff';cv.fillRect(0,0,1,1);cv.fillStyle=v;cv.fillRect(0,0,1,1);return [...cv.getImageData(0,0,1,1).data].slice(0,3);};
  const lum=a=>{const [r,g,b]=a.map(x=>{x/=255;return x<=.03928?x/12.92:((x+.055)/1.055)**2.4;});return .2126*r+.7152*g+.0722*b;};
  const under=e=>{for(let n=e;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;if(!/rgba\(0, 0, 0, 0\)|transparent/.test(c))return rgb(c);}return [255,255,255];};
  const bar=document.querySelector('#journalRoot [data-weekly-confirm-bar]');
  return [...bar.querySelectorAll('.weekly-file-acts > button,.weekly-file-name,[data-weekly-file-sub]')].filter(b=>b.getClientRects().length).map(b=>{
   const [l1,l2]=[lum(rgb(getComputedStyle(b).color)),lum(under(b))].sort((x,y)=>y-x);return {t:b.textContent.trim(),r:(l1+.05)/(l2+.05),op:Number(getComputedStyle(b).opacity)};});
 });
}
// WEEKLY-파일칸고정풀기(2026-11-29 사용자 "맨 아래 두 줄 틀 고정할 필요는 없어. 걍 맨 아래 둬", weekly-tidy.md ④-6):
//   아래 파일 칸은 position fixed/sticky가 아니고(조상까지), 주간 정리 본문의 마지막 보이는 칸(5. 주요 일정) 뒤에 있으며,
//   스크롤하면 본문과 함께 움직이고, 맨 아래까지 내리면 화면 안·폰 아래 메뉴 막대 위에 보인다.
async function expectFilesInFlow(page){
 const r=await page.evaluate(async()=>{
  const slot=document.querySelector('#journalRoot [data-journal-weekly] > [data-weekly-flow-confirm]');
  const root=slot.parentElement,z=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
  const pinned=[];for(let n=slot;n&&n!==root;n=n.parentElement){const p=getComputedStyle(n).position;if(p==='fixed'||p==='sticky')pinned.push(`${n.className}:${p}`);}
  for(const n of slot.querySelectorAll('*')){const p=getComputedStyle(n).position;if(p==='fixed'||p==='sticky')pinned.push(`${n.className}:${p}`);}
  const shown=[...root.children].filter(e=>e.getClientRects().length);
  const chapters=[...root.querySelectorAll(':scope > [data-journal-weekly-chapter]')].filter(e=>e.getClientRects().length);
  const lastChapter=chapters.at(-1);
  const sc=document.scrollingElement;
  const frame=()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));
  // 스크롤하면 함께 움직이는지: 위로 → 아래로 내린 뒤 화면 속 위치가 바뀐 만큼 = 스크롤한 만큼.
  sc.scrollTop=0;await frame();const top0=slot.getBoundingClientRect().top,s0=sc.scrollTop;
  sc.scrollTop=sc.scrollHeight;await frame();const top1=slot.getBoundingClientRect().top,s1=sc.scrollTop;
  const bar=slot.querySelector('[data-weekly-confirm-bar]').getBoundingClientRect();
  const tab=document.querySelector('.mobile-tabs');const tabTop=tab&&tab.getClientRects().length&&getComputedStyle(tab).display!=='none'?tab.getBoundingClientRect().top:Infinity;
  return {pinned,lastShown:shown.at(-1)===slot||shown.indexOf(slot)>shown.indexOf(lastChapter),afterLast:!!lastChapter&&lastChapter.getBoundingClientRect().bottom<=slot.getBoundingClientRect().top+1,
   lastKey:lastChapter?.dataset.journalWeeklyChapter,moved:Math.abs((top0-top1)-(s1-s0)),scrolled:s1-s0,
   barTop:bar.top*z,barBottom:bar.bottom*z,tabTop:tabTop*z,vh:innerHeight*z};
 });
 expect(r.pinned).toEqual([]);
 expect(r.lastKey).toBe('calendar');
 expect(r.lastShown).toBe(true);
 expect(r.afterLast).toBe(true);
 if(r.scrolled>0)expect(r.moved).toBeLessThanOrEqual(2); // 고정이면 화면 속 위치가 안 바뀐다
 expect(r.barTop).toBeGreaterThanOrEqual(0);
 expect(r.barBottom).toBeLessThanOrEqual(Math.min(r.tabTop,r.vh)+1); // 맨 아래에서 보이고 아래 메뉴 막대와 안 겹침
}
for(const [width,zoom] of [[360,1],[412,1],[412,1.3],[884,1],[1280,1]])test(`WEEKLY-아래칸파일만: 확정 시안 — 카드 안 파일 줄 둘(이름·아래 글·그림+짧은 동작), 폰 위아래·넓으면 두 칸, 글자 대비 ${width}${zoom>1?' 큰 글자':''}`,async({page})=>{
 const f=await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-09-28')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 if(zoom>1)await page.evaluate(z=>{document.documentElement.style.zoom=String(z);},zoom);
 const bar=hwpx(page).locator('[data-weekly-confirm-bar]');
 await expect(fileActs(bar)).toHaveText(['다운로드','업로드']);
 const wide=width>760;
 const check=async acts=>{
  const l=await barLook(page);
  // 카드 하나(얇은 테두리) 안 파일 줄 둘, 이름은 순서대로.
  expect(l.cardBorder).toBeGreaterThan(0);
  expect(l.rows.map(r=>r.key)).toEqual(['draft','final']);
  expect(l.rows.map(r=>r.name)).toEqual(['주간 보고 초안','내 수정본']);
  // 그림 있음, 이름은 굵게 한 단계(아래 글보다 굵고 크다), 아래 글은 작은 회색 한 줄.
  for(const r of l.rows){expect(r.ico).toBe(true);expect(r.nameW).toBeGreaterThan(r.subW);expect(parseFloat(r.nameFs)).toBeGreaterThan(parseFloat(r.subFs));}
  expect(l.rows[0].sub).toMatch(/^자동 저장( · \d+:\d+)?$/);
  expect(l.rows[1].sub).toMatch(acts==='before'?/^아직 없음$/:/^주간보고_고친본\.hwpx · \d+\/\d+ \d+:\d+$/);
  // 동작: 그림 + 짧은 글자, 테두리·바탕 없음, 누르는 범위 44px, 카드 밖으로 안 넘침. 긴 단추 글자 없음.
  for(const a of l.rows.flatMap(r=>r.acts)){expect(a.glyph).toBe(true);expect(a.bg).toBe('rgba(0, 0, 0, 0)');expect(a.border).toBe(0);expect(a.hit).toBeGreaterThanOrEqual(43.5);expect(a.inside).toBe(true);}
  expect(l.longText).toBe(false);
  // 폰 위아래(같은 왼쪽, 둘째 줄이 아래, 동작 오른쪽 끝 같은 자리) / 넓으면 옆으로 두 칸 + 가운데 세로 선.
  const [a,b]=l.rows;
  if(wide){expect(Math.abs(a.rect.top-b.rect.top)).toBeLessThanOrEqual(2);expect(b.rect.left).toBeGreaterThan(a.rect.right-1);expect(b.borderLeft).toBeGreaterThan(0);}
  else{expect(b.rect.top).toBeGreaterThanOrEqual(a.rect.bottom-1);expect(Math.abs(a.rect.left-b.rect.left)).toBeLessThanOrEqual(1);expect(Math.abs(a.actRight-b.actRight)).toBeLessThanOrEqual(1);}
  expect(l.pageOverflow).toBeLessThanOrEqual(1);
 };
 await check('before');
 // 수정본을 올린 뒤: 수정본 줄은 [받기][바꾸기], 아래 글은 파일 이름 · 시각.
 await page.locator('[data-hwpx-final-file]').setInputFiles({name:'주간보고_고친본.hwpx',mimeType:'application/hwp+zip',buffer:teamHwpx()});
 await expect(fileActs(bar)).toHaveText(['다운로드','다운로드','바꾸기']);
 await expect(bar.locator('[data-weekly-file-sub="final"]')).toHaveText(/^주간보고_고친본\.hwpx · /);
 await check('after');
 await expectFilesInFlow(page);
 await expect(bar.locator('[data-hwpx-final-swap]')).toHaveAccessibleName('수정본 바꾸기');
 const bad=[];
 for(const scheme of ['light','dark']){
  await page.emulateMedia({colorScheme:scheme});
  for(const theme of BAR_THEMES){
   await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
   for(const x of await barContrast(page))if(x.r<4.5||x.op<1)bad.push(`${scheme}/${theme}/${x.t}: ${x.r.toFixed(2)} op${x.op}`);
  }
 }
 expect(bad).toEqual([]);
 expect(f.errors).toEqual([]);
});
// WEEKLY-제목서식(2026-11-28 사용자 결정 시안 A, docs/design/approved/weekly-tidy.md ③): 1.(큰 제목) 붉은 갈색 굵게 > 1)(중간 제목) 네이비 굵게 >
// (1)(작은 제목 = 칸 이름·표 머리) 초록 > 본문 줄 글자. 색은 테마와 관계없이 고정(어두운 바탕은 밝은 판), 대비 4.5:1 이상. 단계마다 살짝 들여쓰기.
// ② "3번과 4번 좌우 말고 위아래로": PC에서도 3·4(와 나머지 모든 장)는 같은 왼쪽·같은 폭으로 위아래.
const HEAD_RGB={light:{h1:'rgb(138, 59, 42)',h2:'rgb(36, 64, 107)',h3:'rgb(61, 107, 58)'},dark:{h1:'rgb(232, 164, 147)',h2:'rgb(169, 194, 234)',h3:'rgb(156, 204, 149)'}};
async function headLook(page){
 return page.evaluate(()=>{
  const root=document.querySelector('#journalRoot [data-journal-weekly]');
  const vis=sel=>[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length);
  const rgb=s=>{const m=s.match(/[\d.]+/g).map(Number);return {c:m.slice(0,3),a:m.length>3?m[3]:1};};
  const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
  const ratio=e=>{let n=e,under=null;while(n&&!under){const bg=rgb(getComputedStyle(n).backgroundColor);if(bg.a>0)under=bg.c;n=n.parentElement;}
   const [a,b]=[lum(rgb(getComputedStyle(e).color).c),lum(under||[255,255,255])].sort((x,y)=>y-x);return (a+0.05)/(b+0.05);};
  const one=(sel,key)=>vis(sel).map(e=>{const c=getComputedStyle(e);return {key,size:parseFloat(c.fontSize),weight:Number(c.fontWeight),color:c.color,ratio:ratio(e),x:e.getBoundingClientRect().left};});
  return {
   h1:one('[data-journal-weekly-chapter] > h4.journal-heading','h1'),
   // 날짜 범위 머리 줄(5. 주요 일정 '11월 30일(월) ~ …')은 1) 단계가 아니다(weekly-tidy.md ⑤ A3 '굵은 글자 없음' — 시험 'WEEKLY-일정머리줄'이 본다).
   h2:one('[data-journal-weekly-chapter] > .journal-weekly-part > .journal-weekly-sub:not(.journal-weekly-range)','h2'),
   h3:[...one('[data-journal-weekly-chapter] [data-weekly-flow-cells="summary"] .weekly-flow-label','h3'),...one('[data-journal-weekly-chapter] .journal-weekly-table thead th','h3')],
   body:one('[data-journal-weekly-chapter] .weekly-flow-text','body'),
   chapters:vis('[data-journal-weekly-chapter]').map(e=>{const r=e.getBoundingClientRect();return {key:e.dataset.journalWeeklyChapter,x:r.left,w:r.width,top:r.top,bottom:r.bottom};}),
   bodyW:root.getBoundingClientRect().width,
   overflow:document.documentElement.scrollWidth-innerWidth,
  };
 });
}
for(const [width,zoom] of [[412,1],[412,1.3],[884,1],[1280,1],[1440,1]])test(`WEEKLY-제목서식: 1.·1)·(1) 색·크기 순서·대비(테마 10개·어두운 바탕), 3·4 위아래 한 칸 ${width}${zoom>1?' 큰 글자':''}`,async({page})=>{
 await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-09-28')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 if(zoom>1)await page.evaluate(z=>{document.documentElement.style.zoom=String(z);},zoom);
 await expect(siteCell(page,'가상 노동조합')).toBeVisible();
 const look=await headLook(page);
 for(const k of ['h1','h2','h3','body'])expect(look[k].length,`${k} 보임`).toBeGreaterThan(0);
 // 크기 순서: 1. > 1) > (1) > 본문, 단계마다 한 크기.
 const size=k=>{const s=new Set(look[k].map(x=>x.size));expect(s.size,`${k} 크기 하나`).toBe(1);return [...s][0];};
 const [s1,s2,s3,s4]=['h1','h2','h3','body'].map(size);
 expect(s1).toBeGreaterThan(s2);expect(s2).toBeGreaterThan(s3);expect(s3).toBeGreaterThan(s4);
 // 굵기: 1.·1) 굵게(700), (1) 약간 굵게(본문보다 굵음, 1)보다 가늘거나 같음).
 for(const x of [...look.h1,...look.h2])expect(x.weight).toBeGreaterThanOrEqual(700);
 for(const x of look.h3){expect(x.weight).toBeGreaterThanOrEqual(500);expect(x.weight).toBeLessThan(700);}
 // 색: 단계마다 양식 색 하나.
 for(const k of ['h1','h2','h3'])for(const x of look[k])expect(x.color,`${k} 색`).toBe(HEAD_RGB.light[k]);
 // 들여쓰기: 1) 은 1. 보다 안쪽, 칸 이름(1)은 1) 보다 안쪽(같은 장 안).
 expect(Math.min(...look.h2.map(x=>x.x))).toBeGreaterThan(Math.min(...look.h1.map(x=>x.x)));
 const sumLabel=await page.locator('#journalRoot [data-weekly-flow-cells="summary"] .weekly-flow-label').first().boundingBox();
 const sumSub=await page.locator('#journalRoot [data-journal-weekly="summary"] > .journal-weekly-sub').boundingBox();
 expect(sumLabel.x).toBeGreaterThan(sumSub.x);
 // ② 모든 장(3·4 포함)이 같은 왼쪽·같은 폭으로 위아래(좌우 두 칸 없음).
 const ch=look.chapters,x0=ch[0].x,w0=ch[0].w;
 for(const c of ch){expect(Math.abs(c.x-x0),`${c.key} 왼쪽`).toBeLessThanOrEqual(1);expect(Math.abs(c.w-w0),`${c.key} 폭`).toBeLessThanOrEqual(1);}
 expect(w0).toBeGreaterThan(look.bodyW-4);
 const three=ch.find(c=>c.key==='sites'),four=ch.find(c=>c.key==='orgs');
 expect(three&&four).toBeTruthy();expect(four.top).toBeGreaterThanOrEqual(three.bottom-1);
 for(let i=1;i<ch.length;i++)expect(ch[i].top).toBeGreaterThanOrEqual(ch[i-1].bottom-1);
 expect(look.overflow).toBeLessThanOrEqual(1);
 // 테마 10개 × 밝은·어두운 바탕: 색은 고정(테마와 무관), 대비 4.5:1 이상.
 for(const scheme of ['light','dark']){
  await page.emulateMedia({colorScheme:scheme});
  for(const theme of BAR_THEMES){
   await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
   const l=await headLook(page);
   for(const k of ['h1','h2','h3'])for(const x of l[k]){
    expect(x.color,`${scheme} ${theme} ${k} 색`).toBe(HEAD_RGB[scheme][k]);
    expect(x.ratio,`${scheme} ${theme} ${k} 대비`).toBeGreaterThanOrEqual(4.5);
   }
  }
 }
 await page.evaluate(()=>{delete document.documentElement.dataset.theme;});await page.emulateMedia({colorScheme:'light'});
});
// WEEKLY-조직이름막대(2026-11-29 사용자 결정 B안, docs/design/approved/weekly-tidy.md ⑧): 3. 사업장 이름·4. 조직 이름 줄은 초록이 아니라
// 본문 글자색·굵기 500·크기는 (1) 단계 그대로 + 왼쪽 3px 회색 세로 막대(모서리 각짐) + 막대와 글자 사이 8px. 초록은 (1) 단계 제목(요약 칸 이름·표 머리)에만.
// 테마 10개 × 밝은·어두운 바탕에서 이름 글자 대비 4.5:1, 막대 대비 3:1 이상.
async function nameLook(page){
 return page.evaluate(()=>{
  const root=document.querySelector('#journalRoot [data-journal-weekly]');
  const rgb=s=>{const m=s.match(/[\d.]+/g).map(Number);return {c:m.slice(0,3),a:m.length>3?m[3]:1};};
  const lum=([r,g,b])=>{const f=v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
  const under=e=>{let n=e;while(n){const bg=rgb(getComputedStyle(n).backgroundColor);if(bg.a>0)return bg.c;n=n.parentElement;}return [255,255,255];};
  const ratio=(c,e)=>{const [a,b]=[lum(rgb(c).c),lum(under(e))].sort((x,y)=>y-x);return (a+0.05)/(b+0.05);};
  const ink=getComputedStyle(root).getPropertyValue('--kptu-ink').trim(),probe=document.createElement('span');probe.style.color=ink;root.append(probe);const inkRgb=getComputedStyle(probe).color;probe.remove();
  const vis=sel=>[...root.querySelectorAll(sel)].filter(e=>e.getClientRects().length);
  const one=(sel,key)=>vis(sel).map(e=>{const c=getComputedStyle(e);return {key,text:e.textContent.trim(),size:c.fontSize,weight:Number(c.fontWeight),color:c.color,bw:c.borderLeftWidth,bs:c.borderLeftStyle,radius:c.borderTopLeftRadius,pad:c.paddingLeft,text4:ratio(c.color,e),bar3:ratio(c.borderLeftColor,e)};});
  return {inkRgb,h3:getComputedStyle(root).getPropertyValue('--ds-weekly-h3-ink').trim(),
   sites:one('[data-weekly-flow-cells="sites"] .weekly-flow-label','sites'),
   orgs:[...one('[data-weekly-flow-cells="orgs"] .weekly-flow-label','orgs'),...one('.wl-table.wl-weekly .wl-org','orgs')],
   summary:one('[data-weekly-flow-cells="summary"] .weekly-flow-label','summary'),
   siteB:vis('[data-weekly-flow-cells="sites"] .weekly-flow-label b').map(e=>({w:Number(getComputedStyle(e).fontWeight),c:getComputedStyle(e).color})),
   h3px:(()=>{const e=document.createElement('span');e.style.fontSize='var(--ds-weekly-h3-text)';root.append(e);const r=getComputedStyle(e).fontSize;e.remove();return r;})(),
   overflow:document.documentElement.scrollWidth-innerWidth};
 });
}
for(const width of [412,1280])test(`WEEKLY-조직이름막대: 사업장·조직 이름 = 본문색·굵기 500·왼쪽 회색 막대, (1) 제목은 초록 그대로(테마 10개·어두운 바탕) ${width}`,async({page})=>{
 await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-10','2026-09-28')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect(siteCell(page,'가상 노동조합')).toBeVisible();
 const l=await nameLook(page);
 expect(l.sites.length,'3. 사업장 이름 보임').toBeGreaterThan(0);
 expect(l.orgs.length,'4. 조직 이름 보임').toBeGreaterThan(0);
 expect(l.summary.length,'요약 칸 이름 보임').toBeGreaterThan(0);
 for(const x of [...l.sites,...l.orgs]){
  expect(x.color,`${x.key} ${x.text} 글자색 = 본문색`).toBe(l.inkRgb);
  expect(x.color,`${x.key} ${x.text} 초록 아님`).not.toBe(HEAD_RGB.light.h3);
  expect(x.weight,`${x.key} 굵기`).toBe(500);
  expect(x.size,`${x.key} 크기는 (1) 단계 그대로`).toBe(l.h3px);
  expect(x.bw,`${x.key} 막대 폭`).toBe('3px');expect(x.bs).toBe('solid');expect(x.radius).toBe('0px');
  expect(x.pad,`${x.key} 막대와 글자 사이`).toBe('8px');
 }
 for(const b of l.siteB){expect(b.w).toBe(500);expect(b.c).toBe(l.inkRgb);}
 for(const x of l.summary){expect(x.color,'(1) 요약 칸 이름은 초록').toBe(HEAD_RGB.light.h3);expect(x.bw).toBe('0px');}
 expect(l.overflow).toBeLessThanOrEqual(1);
 const bad=[];
 for(const scheme of ['light','dark']){
  await page.emulateMedia({colorScheme:scheme});
  for(const theme of BAR_THEMES){
   await page.evaluate(t=>{document.documentElement.dataset.theme=t;},theme);
   const t=await nameLook(page);
   for(const x of [...t.sites,...t.orgs]){
    if(x.color!==t.inkRgb)bad.push(`${scheme}/${theme}/${x.key} 글자색 ${x.color}`);
    if(x.text4<4.5)bad.push(`${scheme}/${theme}/${x.key} 글자 대비 ${x.text4.toFixed(2)}`);
    if(x.bar3<3)bad.push(`${scheme}/${theme}/${x.key} 막대 대비 ${x.bar3.toFixed(2)}`);
   }
   for(const x of t.summary)if(x.color!==HEAD_RGB[scheme].h3)bad.push(`${scheme}/${theme}/요약 초록 ${x.color}`);
  }
 }
 expect(bad).toEqual([]);
 await page.evaluate(()=>{delete document.documentElement.dataset.theme;});await page.emulateMedia({colorScheme:'light'});
});
// ORG-쟁의단계 다듬기(2026-10-24 11:05): 단계 기간. 이 주(10.5~10.11)에 기간이 걸친 끝남(10.2~10.6)은 이 주에 한 줄, 투쟁 중은 기간으로 표기.
const histP=(org,stage,date,end)=>({...hist(org,stage,date),end_date:end});
for(const width of [390,1280])test(`[주간 정리] 투쟁 사업장: 기간 단계도 줄로 넣지 않음 ${width}`,async({page})=>{
 await stageFixture(page,width,{history:[histP('o1','stage-6','2026-10-05','2026-10-07'),histP('o2','stage-10','2026-10-02','2026-10-06')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect(cellLines(siteCell(page,'가상 노동조합'))).toHaveText(['- 지난주 현황 줄']);
 await expect(cellLines(siteCell(page,'나 지역 모임'))).toHaveText(['- 지난 투쟁 소식']);
});
test('[주간 정리] 투쟁 사업장: 끝 날짜 칸이 아직 없어도(DB 적용 전) 단계 줄 없이 칸 그대로',async({page})=>{
 await stageFixture(page,390,{history:[hist('o1','stage-3','2026-10-07')],noEnd:true});
 await openJournal(page,390);await openWeekly(page);await openDraft(page);
 await expect(hwpx(page).locator('[data-hwpx-stage-note]')).toHaveCount(0);
 await expect(cellLines(siteCell(page,'가상 노동조합'))).toHaveText(['- 지난주 현황 줄']);
});
test('[주간 정리] 투쟁 사업장: 단계를 읽지 못하면 직전 확정본 줄 그대로 + 한 줄 알림',async({page})=>{
 await stageFixture(page,390,{history:[],fail:true});
 await openJournal(page,390);await openWeekly(page);await openDraft(page);
 await expect(hwpx(page).locator('[data-hwpx-stage-note]')).toContainText('단계를 불러오지 못했어요');
 await expect(cellLines(siteCell(page,'가상 노동조합'))).toHaveText(['- 조정 신청(9.28)','- 지난주 현황 줄']);
});

// WEEKLY-자료요약 화면 ① (docs/design/weekly-file-summary.md 4·5절): 그 주 자료가 조직 칸·프로젝트 줄에 '자료' 꼬리표 + "제목 — 요약"으로,
// 조직·프로젝트 둘 다 연결이면 조직 칸에만, 기록과 같으면 조용히 빠지고(S48-49 A: '기록과 같아 뺀 자료 N' 안내 없음), 회의자료는 '참고'에 남는다. 요약 표를 못 읽으면 제목만.
const HASH=c=>'b1:'+c.repeat(32);
const lineText=loc=>loc.evaluate(li=>{const c=li.cloneNode(true);c.querySelectorAll('details').forEach(d=>d.remove());return c.textContent.trim();});
const DOCID=n=>`f0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
async function fileFixture(page,{width,briefFail=false,box=false}={}){
 const f=box?await hwpxFixture(page,{width}):await weeklyFixture(page,{width});
 f.more.docs.push(
  {id:DOCID(1),workspace_id:'w',title:'가상 요구안',file_name:'r.hwp',category:'교섭자료',meeting_id:null,organization_id:'o1',project_id:'wa2',file_id:'F1',created_at:'2026-10-06T03:00:00Z'},
  {id:DOCID(2),workspace_id:'w',title:'가-2 참고 자료',file_name:'g.pdf',category:'교육',meeting_id:null,organization_id:null,project_id:'wa2',file_id:'F2',created_at:'2026-10-07T03:00:00Z'},
  {id:DOCID(3),workspace_id:'w',title:'나 모임 기록 사본',file_name:'n.hwp',category:'교육',meeting_id:null,organization_id:'o2',project_id:null,file_id:'F3',created_at:'2026-10-06T04:00:00Z'},
 );
 const briefs=[
  {document_id:DOCID(1),workspace_id:'w',content_hash:HASH('a'),summary:'기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정'},
  {document_id:DOCID(3),workspace_id:'w',content_hash:HASH('b'),summary:'조직 화면에서 쓴 업데이트'},
 ];
 const reads=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_document_ai_index',async r=>{
  const q=new URL(r.request().url()).searchParams;reads.push(Object.fromEntries(q));
  if(r.request().method()!=='GET')return r.fulfill({status:500,json:{}});
  if(briefFail)return r.fulfill({status:404,json:{code:'PGRST205'}});
  const ids=(q.get('document_id')||'').replace(/^in\.\(|\)$/g,'').split(',').filter(Boolean);
  const hashes=(q.get('content_hash')||'').startsWith('in.(')?q.get('content_hash').slice(4,-1).split(','):null;
  return r.fulfill({json:briefs.filter(b=>ids.length?ids.includes(b.document_id):hashes?hashes.includes(b.content_hash):true)});
 });
 return {...f,briefReads:reads};
}
for(const width of [390,1280])test(`[주간 정리] 자료 요약: 조직 칸 우선·프로젝트 줄·'자료' 꼬리표·같으면 안내 없이 빼기·참고에서 빼기, 복사 글에는 꼬리표 없음 ${width}`,async({page})=>{
 const f=await fileFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openRecords(page,'orgs');
 const orgs=weekly(page,'orgs');
 const ga=orgs.locator('[data-journal-org="가상 노동조합"]');
 const file=ga.locator(`li[data-journal-weekly-file="${DOCID(1)}"]`);
 // 줄 글만(화면 ②의 ⋯ 고치기·빼기 메뉴 글자는 뺀다).
 await expect.poll(()=>lineText(file)).toBe('10월 6일(화)자료 가상 요구안 — 기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정');
 await expect(file.locator('[data-journal-file-tag]')).toHaveText('자료');
 await expect(file.locator('[data-journal-weekly-file-open]')).toHaveAccessibleName('가상 요구안 — 기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정 (업무 자료에서 열기)');
 // 조직·프로젝트 둘 다 연결 → 조직 칸에만. 프로젝트만 연결 → 그 세부 과제 줄.
 const summary=weekly(page,'summary');
 await expect(summary).not.toContainText('가상 요구안');
 await expect.poll(()=>lineText(summary.locator(`tr[data-journal-task="세부 과제 가-2"] li[data-journal-weekly-file="${DOCID(2)}"]`))).toBe('10월 7일(수)자료 가-2 참고 자료');
 // 기록과 같은 자료는 조용히 빠진다 — 접힘·[넣기] 안내 없음(S48-49 A). 데이터(자료 줄)는 그대로.
 const nb=orgs.locator('[data-journal-org="나 지역 모임"]');
 await expect(nb.locator(`li[data-journal-weekly-file="${DOCID(3)}"]`)).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-file-folded], #journalRoot [data-journal-overlap-fold]')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).not.toContainText('기록과 같아 뺀 자료');
 // '참고 › 자료실 새 자료' 묶음은 화면에 없다(WEEKLY-주간정리다듬기 ④ — 복사 글의 참고는 그대로).
 await expect(weekly(page,'note-docs')).toHaveCount(0);
 // 요약 읽기는 이 주 자료 id로, 'b1:' 행만, 요약·지문 칸만(글자 없음).
 expect(f.briefReads[0]).toMatchObject({workspace_id:'eq.w',content_hash:'like.b1:*',select:'document_id,content_hash,summary'});
 // 터치·키보드: 누르는 범위와 가로 넘침.
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 // 자료 줄을 누르면 자료실이 열린다.
 await file.locator('[data-journal-weekly-file-open]').click();
 await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('library');
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});

// WEEKLY-자료요약 화면 ② (설계 6절): 자료 줄 ⋯ [고치기]·[빼기] → 그 주 임시저장 draft.docs(draft_saved_at 조건, updated_at 안 바꿈).
// 화면·[복사]·한글 파일 후보에 같이 적용되고, 다시 열어도(다시 읽기) 돌아온다. 자료 요약(요약 표)은 쓰지 않는다. 칸이 없으면 버튼 없음.
const fileMenu=(loc)=>loc.locator('[data-journal-file-more]');
async function openFileMenu(loc){const m=fileMenu(loc);if(!(await m.evaluate(e=>e.open)))await m.locator('summary').click();await expect(m).toHaveJSProperty('open',true);}
for(const width of [390,1280])test(`[주간 정리] 자료 줄 수정·빼기: 그 주 임시저장 docs에 저장, 복사·한글 파일 후보에 반영, 다시 열면 복원 ${width}`,async({page})=>{
 const f=await fileFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openRecords(page,'orgs');await openRecords(page,'summary');
 const orgs=weekly(page,'orgs'),ga=orgs.locator('[data-journal-org="가상 노동조합"]'),nb=orgs.locator('[data-journal-org="나 지역 모임"]');
 const file=ga.locator(`li[data-journal-weekly-file="${DOCID(1)}"]`);
 // [고치기]: 줄 자리의 한 줄 칸(처음 값 = 지금 줄), Enter 저장.
 await openFileMenu(file);
 await fileMenu(file).locator('[data-journal-file-edit]').click();
 const input=ga.locator('[data-journal-file-edit-input]');
 await expect(input).toBeFocused();
 await expect(input).toHaveValue('가상 요구안 — 기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정');
 await input.fill('가상 요구안 확정 — 기본급 5% 인상, 1차 교섭 10.28.(화)');
 await input.press('Enter');
 await expect(orgs.locator('[data-journal-file-edit-input]')).toHaveCount(0);
 // S53-1 WEEKLY-고침표시빼기: 고친 줄 끝에 '고침' 꼬리표가 없다. 원래 줄은 [고치기] 칸 위 '원래: …'.
 await expect.poll(()=>lineText(file)).toBe('10월 6일(화)자료 가상 요구안 확정 — 기본급 5% 인상, 1차 교섭 10.28.(화)');
 await expect(file.locator('[data-journal-file-edited]')).toHaveCount(0);
 await openFileMenu(file);
 await fileMenu(file).locator('[data-journal-file-edit]').click();
 await expect(ga.locator('[data-journal-file-origin]')).toHaveText('원래: 가상 요구안 — 기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정');
 await ga.locator('[data-journal-file-edit-cancel]').click();
 await expect(orgs.locator('[data-journal-file-edit-input]')).toHaveCount(0);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 expect(row().draft.docs).toEqual([{id:DOCID(1),text:'가상 요구안 확정 — 기본급 5% 인상, 1차 교섭 10.28.(화)'}]);
 // [빼기]: 프로젝트 줄 자료 → 뺀 자료 목록 없이 그 자리 '자료 줄을 뺐어요 [되돌리기]', 복사 글에서 빠짐.
 const summary=weekly(page,'summary'),proj=summary.locator(`tr[data-journal-task="세부 과제 가-2"]`);
 await openFileMenu(proj.locator(`li[data-journal-weekly-file="${DOCID(2)}"]`));
 await proj.locator(`[data-journal-file-drop="${DOCID(2)}"]`).click();
 await expect(proj.locator(`td > .journal-weekly-list > li[data-journal-weekly-file="${DOCID(2)}"]`)).toHaveCount(0);
 await expect(proj.locator('[data-journal-file-drop-undo]')).toContainText('자료 줄을 뺐어요');
 await expect(proj.locator('[data-journal-file-dropped]')).toHaveCount(0);
 // 기록과 같아 빠진 자료는 [넣기] 안내 없이 조용히 빠져 있다(S48-49 A).
 await expect(nb.locator('[data-journal-file-folded], [data-journal-file-keep]')).toHaveCount(0);
 await expect(nb.locator(`li[data-journal-weekly-file="${DOCID(3)}"]`)).toHaveCount(0);
 await expect.poll(()=>row().draft.docs).toEqual([{id:DOCID(1),text:'가상 요구안 확정 — 기본급 5% 인상, 1차 교섭 10.28.(화)'},{id:DOCID(2),drop:true}]);
 // 쓰기는 draft_saved_at 조건, updated_at·요청 줄은 보내지 않는다. 자료 요약 표에는 쓰지 않는다.
 const writes=f.exec.calls.filter(c=>c.method!=='GET');
 expect(writes.length).toBe(2);
 for(const c of writes){expect(Object.keys(c.body).filter(k=>!['draft','draft_saved_at','workspace_id','week_start','items'].includes(k))).toEqual([]);expect('updated_at' in c.body).toBe(false);}
 expect(writes.slice(1).every(c=>c.method==='PATCH'&&/^eq\./.test(c.query.draft_saved_at))).toBe(true);
 expect(f.briefReads.every(q=>!q.method)).toBe(true);
 // 다시 열기(주를 넘겼다 돌아오기 = 다시 읽기): 고침이 그대로.
 await page.locator('#journalRoot [data-journal-next]').click();
 await page.locator('#journalRoot [data-journal-prev]').click();
 await expect.poll(()=>lineText(file)).toBe('10월 6일(화)자료 가상 요구안 확정 — 기본급 5% 인상, 1차 교섭 10.28.(화)');
 await expect(proj.locator('[data-journal-file-drop-undo]')).toHaveCount(1);
 // [되돌리기]·[원래대로].
 await proj.locator(`[data-journal-file-undrop="${DOCID(2)}"]`).click();
 await expect(proj.locator(`td > .journal-weekly-list > li[data-journal-weekly-file="${DOCID(2)}"]`)).toHaveCount(1);
 await openFileMenu(file);
 await fileMenu(file).locator('[data-journal-file-edit]').click();
 await ga.locator('[data-journal-file-edit-reset]').click();
 await expect.poll(()=>lineText(file)).toBe('10월 6일(화)자료 가상 요구안 — 기본급 5% 인상 요구, 10.28.(화) 1차 교섭 예정');
 await expect.poll(()=>row().draft.docs??[]).toEqual([]);
 // 버튼은 작게(UI-버튼기준): 보이는 고침 버튼 높이 32px 이하.
 await openFileMenu(file);
 for(const b of await fileMenu(file).locator('button').all())expect((await b.boundingBox()).height).toBeLessThanOrEqual(32.5);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.writes).toEqual([]);expect(f.errors).toEqual([]);
});
test('[주간 정리] 자료 줄 수정: 칸 줄 쓰기가 docs를 삭제하지 않는다 1280',async({page})=>{
 const f=await fileFixture(page,{width:1280,box:true});
 // 다른 기기에서 이미 자료 줄을 고쳐 둔 주.
 f.exec.rows.push({id:'x0',workspace_id:'w',week_start:'2026-10-05',carried_at:null,updated_at:'2026-10-06T01:00:00Z',items:[],draft_saved_at:'2026-10-06T03:00:00.000Z',
  draft:{v:1,base:null,me:'',me_from:'',date:'',rows:[],titles:[],docs:[{id:DOCID(1),text:'다른 기기에서 수정한 자료 줄'}]}});
 await openJournal(page,1280);await openWeekly(page);
 const file=weekly(page,'orgs').locator(`li[data-journal-weekly-file="${DOCID(1)}"]`);
 await expect.poll(()=>lineText(file)).toBe('10월 6일(화)자료 다른 기기에서 수정한 자료 줄');
 // 그 주 임시저장본(자료 고침만)이 있어도 칸 줄은 바탕에서 새로(RECORD-한줄 B-5: 칸 아래 제안은 없다).
 const org=page.locator('#journalRoot [data-weekly-flow-cells="orgs"] [data-flow-cell]').filter({has:page.locator('.weekly-flow-label',{hasText:/^가상 노동조합$/})});
 await expect(org.locator('[data-flow-empty], [data-flow-line]').first()).toBeVisible();
 await expect(org.locator('[data-flow-suggest-item]')).toHaveCount(0);
 // 칸 줄을 써도 docs는 그대로 남는다.
 await org.getByRole('button',{name:'가상 노동조합 칸에 줄 추가'}).click();
 await org.locator('[data-flow-input]').fill('- 칸에서 더한 줄');await org.locator('[data-flow-input]').press('Enter');
 const row=f.exec.rows[0];
 await expect.poll(()=>row.draft.rows?.length,{timeout:15000}).toBe(1);
 expect(row.draft.docs).toEqual([{id:DOCID(1),text:'다른 기기에서 수정한 자료 줄'}]);
 expect(f.errors).toEqual([]);
});
test('[주간 정리] 자료 줄 수정: 임시저장 칸이 없으면(DB 적용 전) ⋯ 없이 지금처럼 1280',async({page})=>{
 const f=await fileFixture(page,{width:1280});
 f.exec.draftMissing=true;
 await openJournal(page,1280);await openWeekly(page);await openRecords(page,'orgs');
 const orgs=weekly(page,'orgs');
 await expect(orgs.locator(`li[data-journal-weekly-file="${DOCID(1)}"]`)).toBeVisible();
 await expect(page.locator('#journalRoot [data-journal-file-more]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-file-folded], #journalRoot [data-journal-file-keep]')).toHaveCount(0);
 expect(f.exec.calls.filter(c=>c.method!=='GET')).toEqual([]);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
test('[주간 정리] 자료 요약: 요약 표를 못 읽으면 조직 칸에 제목만, 화면은 깨지지 않는다',async({page})=>{
 const f=await fileFixture(page,{width:1280,briefFail:true});
 await openJournal(page,1280);await openWeekly(page);
 await expect.poll(()=>lineText(weekly(page,'orgs').locator(`[data-journal-org="가상 노동조합"] li[data-journal-weekly-file="${DOCID(1)}"]`))).toBe('10월 6일(화)자료 가상 요구안');
 await expect(weekly(page,'orgs').locator('[data-journal-file-folded]')).toHaveCount(0);
 await expect(weekly(page,'note-docs').locator('[data-journal-failed]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// HOME-업무일지홈: 업무일지는 홈 — 폰은 하단 탭 [홈], PC 틀(761px~, 폴드 884 포함)은 사이드바 맨 위 [홈].
async function openJournalAt(page,width){
 if(width<=760)await page.locator('.mobile-tabs [data-view="home"]').click();
 else await page.locator('#appView>.app-nav .sidebar-brand').click();
 await expect(page.locator('#homeView')).toBeVisible();
}
// WEEKLY-주요일정칸(요청함 10/30 13:17·13:38): [주간 정리] 1. 2) 주요 일정 수기 표와 한글 파일 상자 5. 주요 일정이 같은 자료(그 주 행 draft의 hq·titles)를 본다.
// 상자 5번은 줄마다 날짜·시간·제목·장소·참석 칸(파일에는 '시간 / 제목 / 장소' 한 줄), 3. 2) 투쟁 사업장은 넣기·빼기·순서가 다음 주에도 이어진다. 가짜 이름·일정만.
const hqBox=page=>weekly(page,'hq-schedule');
const hqField=(page,name)=>hqBox(page).locator(`[data-journal-hq-field="${name}"]`);
// WEEKLY-표칸직접고치기: 2) 표 칸은 글상자라 글은 value 로 읽는다. 달력에서 넣은 줄 꼬리표 '달력'은 칸 밖 따로.
const hqTexts=page=>hqBox(page).locator('[data-journal-hq-row] [data-journal-hq-field="what"]');
for(const width of [412,1440])test(`[주간 정리] 2) 주요 일정 수기 표: 줄 추가·수정·순서·빼기·[달력에서 선택해 넣기], 상자 5번과 같은 값, 새로고침 뒤 그대로, 한글 파일 1. 2) 칸 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);
 // 그 주 처음 열면 바탕을 열어 칸을 만든다(지난주 요청 줄 1개도 이때 1) 표로). 그 뒤에 2) 표를 쓴다.
 await openDraft(page);
 await expect(hqBox(page).locator('[data-journal-weekly-guide]')).toHaveCount(0);
 await expect(hqBox(page).locator('[data-journal-hq-empty]')).toBeVisible();
 // 줄 추가: [+ 추가]는 빈 새 줄(창 없음). 날짜(달력 칸)·'시간 / 내용 / 장소' 한 칸. 내용 없이 쓰면 저장하지 않는다.
 await hqBox(page).locator('[data-journal-hq-add]').click();
 await expect(hqField(page,'what')).toBeFocused();
 await expect(hqField(page,'day')).toHaveAttribute('type','date');
 await hqField(page,'day').fill('2026-10-16');
 await hqField(page,'what').fill('13:00');await hqField(page,'what').press('Enter');
 await expect(hqBox(page).locator('[data-journal-hq-status]')).toHaveText('내용을 적어 주세요.');
 expect(f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.hq ?? []).toEqual([]);
 await hqField(page,'what').fill('13:00 / 가상 공동 점검 / 가상 회관');await hqField(page,'what').press('Enter');
 await expectVals(hqTexts(page),['13:00 / 가상 공동 점검 / 가상 회관']);
 await expectVals(hqBox(page).locator('[data-journal-hq-row] [data-journal-hq-field="day"]'),['2026-10-16']);
 // [달력에서 선택해 넣기]: 상자 5번과 같은 2주 달력 일정에서 체크한 것만.
 await hqBox(page).locator('[data-journal-hq-pick]').click();
 const picker=hqBox(page).locator('[data-journal-hq-picker]');
 await expect(picker.locator('[data-journal-hq-pick-row]')).toHaveCount(2);
 await expect(picker.locator('[data-journal-hq-pick-save]')).toBeDisabled();
 await picker.locator('[data-journal-hq-pick-row]').filter({hasText:'가상 다음 주 회의'}).locator('input').check();
 await picker.locator('[data-journal-hq-pick-save]').click();
 await expectVals(hqTexts(page),['13:00 / 가상 공동 점검 / 가상 회관','10:30 / 가상 다음 주 회의 / 가상 회의실']);
 // 순서: ⠿에서 위 화살표(폰은 길게 눌러 끌기 — 같은 부품).
 await hqBox(page).locator('[data-journal-hq-row]').nth(1).locator('[data-reorder-handle]').focus();
 await page.keyboard.press('ArrowUp');
 await expect(hqTexts(page).first()).toHaveValue(/가상 다음 주 회의/);
 // 서버: 그 주 행 draft.hq(임시저장 칸), 요청 표 줄(items)은 그대로.
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.hq?.map(r=>r.title)).toEqual(['가상 다음 주 회의','가상 공동 점검']);
 expect(f.exec.rows[0].items.map(i=>i.what)).toEqual(['가상 노동조합 결의대회']); // 1) 표에는 지난주에서 가져온 줄뿐
 // 5. 주요 일정 줄 [고치기]에서 그 일정 제목을 고치면 [주간 정리] 2) 줄도 같은 값(같은 자료).
 await expect(hqBox(page).locator('[data-journal-hq-row]')).toHaveCount(2);
 await editSchedule(page,'가상 다음 주 회의');
 await schedField(page,'title').fill('가상 집행국 회의');
 await saveSchedule(page);
 await expect(draftLine(page)).toHaveText(/^저장 \d\d:\d\d$/,{timeout:15000});
 await expect(hqTexts(page).first()).toHaveValue('10:30 / 가상 집행국 회의 / 가상 회의실');
 // [주간 정리] 2)에서 그 줄 장소를 고치면 상자 5번 장소 칸도 같은 값.
 await hqTexts(page).first().click();
 await hqTexts(page).first().fill('10:30 / 가상 집행국 회의 / 가상 회관 6층');await hqTexts(page).first().press('Enter');
 await expect(hqTexts(page).first()).toHaveValue('10:30 / 가상 집행국 회의 / 가상 회관 6층');
 await expect(hqBox(page).locator('[data-journal-hq-linked]').first()).toHaveText('달력');
 await editSchedule(page,'가상 집행국 회의');
 await expect(schedField(page,'place')).toHaveValue('가상 회관 6층',{timeout:10000});
 await schedForm(page).locator('[data-journal-sched-cancel]').click();await expect(schedForm(page)).toHaveCount(0);
 // 한글 파일: 1. 2) 칸에 두 줄(같은 값), 5. 주요 일정 칸은 '시간 / 제목 / 장소' 한 줄.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {pkg,report}=await savedHwpReport(download);
 const sec=new TextDecoder().decode(pkg.files.get('Contents/section0.xml'));
 expect(sec).toContain('- 10.13.(화) 10:30 / 가상 집행국 회의 / 가상 회관 6층');
 expect(sec).toContain('- 10.16.(금) 13:00 / 가상 공동 점검 / 가상 회관');
 expect(sec.indexOf('가상 집행국 회의 / 가상 회관 6층')).toBeLessThan(sec.indexOf('가상 공동 점검'));
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items).toEqual([{what:'10:30 / 가상 집행국 회의 / 가상 회관 6층',who:['가상 담당']}]);
 // 줄 끝 ⋯ 의 [빼기].
 await pressMore(hqBox(page).locator('[data-journal-hq-row]').nth(1),'[data-journal-hq-delete]');
 await expect(hqTexts(page)).toHaveCount(1);
 // 새로고침 뒤에도 서버에서 그대로.
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expectVals(hqTexts(page),['10:30 / 가상 집행국 회의 / 가상 회관 6층']);
 // WEEKLY-한흐름확정 ⑤: 2) 줄 동작도 동작 기록(칸 requests:hq) — 손으로 더한 줄을 빼면 cut, [달력에서] 고른 일정은 제안 [넣기](calendar take) 뒤 고침(fix).
 expect((f.exec.rows.find(r=>r.week_start==='2026-10-05').draft.picks?.items??[]).filter(x=>x.cell==='requests:hq').map(x=>[x.kind,x.act]).sort()).toEqual([['calendar','take'],['line','cut'],['line','fix']]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// WEEKLY-한흐름확정 ⑤ 남은 부분(요청함 11/01 01:14·01:20·01:24): 모든 묶음에 [+ 추가] — 5. 주요 일정(달력에 없는 줄을 손으로)과 참고(내 메모)도
// 다른 묶음과 같은 부품(제목 줄 오른쪽 작은 [+ 추가], 줄 끝 ⋯ [고치기]·[지우기])·같은 저장(그 주 행 draft.hand). 동작은 그 주 동작 기록(draft.picks)에도.
// 5. 주요 일정 손 줄은 표·복사·한글 파일 표에 달력 일정과 같은 줄로, 메모는 화면·복사에만. 가짜 일정·글만.
const calBox=page=>weekly(page,'calendar');
const handField=(page,name)=>calBox(page).locator(`[data-journal-hand-field="${name}"]`);
for(const width of [412,1440])test(`[주간 정리] 5. 주요 일정·참고 [+ 추가]: 손 줄 더하기·수정·삭제, 표·복사·한글 파일, 동작 기록, 새로고침 뒤 그대로 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 // [+ 추가]는 묶음 제목 줄 오른쪽(다른 묶음과 같은 자리·크기).
 const head=await calBox(page).locator(':scope > h5').boundingBox(),add=await calBox(page).locator('[data-journal-hand-add="calendar"]').boundingBox();
 // WEEKLY-일정정돈 A: 머리 글자가 길어 한 줄에 다 못 들어가면 단추 묶음이 머리 바로 아래 줄 오른쪽으로(머리 글자는 접거나 자르지 않음).
 expect(headLine(head,add)).toBe(true);expect(add.x+add.width).toBeGreaterThan(head.x+head.width/2);expect(add.height).toBeLessThanOrEqual(32);
 // WEEKLY-파일칸고정풀기 덧붙임(사용자 11/29 06:46 "· 다음 주 월요일부터 2주 문구는 불필요"): 머리 줄은 날짜 범위만, 폰 412에서도 글자 한 줄.
 await expect(calBox(page).locator(':scope > h5')).toHaveText('10월 12일(월) ~ 10월 25일(일)');
 expect(await calBox(page).locator(':scope > h5').evaluate(h=>{const r=document.createRange();r.selectNodeContents(h);return new Set([...r.getClientRects()].filter(x=>x.width>0).map(x=>Math.round(x.top))).size;})).toBe(1);
 // 더하기: 날짜(표의 2주 안만)·시간·내용·장소 — 2) 주요 일정 줄과 같은 칸. 날짜가 2주 밖이면 저장하지 않는다.
 await calBox(page).locator('[data-journal-hand-add="calendar"]').click();
 await expect(handField(page,'day')).toHaveAttribute('type','date');
 await expect(handField(page,'day')).toHaveAttribute('min','2026-10-12');
 await handField(page,'day').fill('2026-11-30');await handField(page,'title').fill('가상 손 점검');
 await calBox(page).locator('[data-journal-hand-save="calendar"]').click();
 await expect(calBox(page).locator('[data-journal-hand-status="calendar"]')).toHaveText('날짜를 선택해 주세요(표의 2주 안).');
 await handField(page,'day').fill('2026-10-13');await handField(page,'time').fill('1500');await handField(page,'place').fill('가상 손 회관');
 await calBox(page).locator('[data-journal-hand-save="calendar"]').click();
 await expect(page.locator('#kptuNotice')).toContainText('10.13.(화) 줄을 더했어요.'); // ⑤: 표 아래가 아니라 화면 아래 5초 알림
 await expect(calBox(page).locator('[data-journal-hand-status="calendar"]')).toHaveText('');
 // 그날 줄에 시간 순으로(10:30 달력 일정 다음). 직접 쓴 줄이라는 표시 글자는 없다(요청 4729).
 const day13=calBox(page).locator('tr[data-journal-schedule-day="2026-10-13"] .journal-weekly-what');
 await expect.poll(()=>schedText(day13)).toEqual(['10:30 / 가상 다음 주 회의 / 가상 회의실','15:00 / 가상 손 점검 / 가상 손 회관']);
 await expect.poll(()=>week()?.draft?.hand?.calendar?.map(r=>[r.day,r.time,r.title])).toEqual([['2026-10-13','15:00','가상 손 점검']]);
 // 고치기: 줄 끝 ⋯ → [고치기]. 같은 칸, 값이 채워져 있다.
 const handRow=calBox(page).locator('tr').filter({has:page.locator('[data-journal-schedule-hand]')});
 await pressMore(handRow,'[data-journal-hand-fix]');
 await expect(handField(page,'title')).toHaveValue('가상 손 점검');
 await handField(page,'title').fill('가상 손 점검 회의');await handField(page,'title').press('Enter');
 await expect.poll(async()=>(await schedText(day13))[1]).toBe('15:00 / 가상 손 점검 회의 / 가상 손 회관');
 // WEEKLY-줄눌러고치기(#3818): 손 줄도 내용 글을 누르면(⋯ 없이) 고치는 칸이 열리고, 안 고치고 바깥을 누르면 저장 없이 닫히며, 고친 뒤 바깥을 누르면 저장된다.
 await handRow.locator('.journal-weekly-open').click();
 await expect(handField(page,'title')).toHaveValue('가상 손 점검 회의');
 await calBox(page).locator('tr[data-journal-schedule-day="2026-10-13"] th').first().click();
 await expect(handField(page,'title')).toHaveCount(0);
 await expect.poll(()=>week()?.draft?.hand?.calendar?.map(r=>r.title)).toEqual(['가상 손 점검 회의']);
 await handRow.locator('.journal-weekly-open').click();
 await handField(page,'place').fill('가상 손 별관');
 await calBox(page).locator('tr[data-journal-schedule-day="2026-10-13"] th').first().click();
 await expect.poll(()=>week()?.draft?.hand?.calendar?.map(r=>r.place)).toEqual(['가상 손 별관']);
 await expect.poll(async()=>(await schedText(day13))[1]).toBe('15:00 / 가상 손 점검 회의 / 가상 손 별관');
 await handRow.locator('.journal-weekly-open').click();await handField(page,'place').fill('가상 손 회관');await handField(page,'place').press('Enter');
 await expect.poll(async()=>(await schedText(day13))[1]).toBe('15:00 / 가상 손 점검 회의 / 가상 손 회관');
 // 손 줄 ⋯ 는 손 줄 수정·삭제뿐(달력 일정 [고치기] 없음), 파일 5. 주요 일정 표에는 들어간다.
 await expect(handRow.locator('[data-journal-schedule-fix]')).toHaveCount(0);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items.map(i=>i.what)).toEqual(['10:30 / 가상 다음 주 회의 / 가상 회의실','15:00 / 가상 손 점검 회의 / 가상 손 회관']);
 // 동작 기록: 손 줄 더하기·고치기·지우기가 칸 이름(calendar·notes)으로.
 await expect.poll(()=>(week()?.draft?.picks?.items??[]).filter(x=>x.cell==='calendar'||x.cell==='notes').map(x=>[x.cell,x.act]).sort()).toEqual([['calendar','fix'],['calendar','fix'],['calendar','fix']]); // 메뉴 [수정] 1번 + 바깥 누름 저장 1번 + Enter 1번(안 고치고 나간 것은 기록 없음)
 // 새로고침 뒤에도 서버에서 그대로(일정 줄은 남고 메모는 지움).
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect.poll(async()=>(await schedText(calBox(page).locator('tr[data-journal-schedule-day="2026-10-13"] .journal-weekly-what')))[1],{timeout:20000}).toBe('15:00 / 가상 손 점검 회의 / 가상 손 회관');
 await pressMore(calBox(page).locator('tr').filter({has:page.locator('[data-journal-schedule-hand]')}),'[data-journal-hand-delete]');
 await expect(calBox(page).locator('[data-journal-schedule-hand]')).toHaveCount(0);
 await expect.poll(()=>week()?.draft?.hand??null).toBeNull();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// 요청 4729: 5. 주요 일정에 직접 쓰는 줄도 [하루 | 기간](조직 기록 줄과 같은 부품). 화면·복사·한글 파일 날짜 글 '10.13.(화)~10.14.(수)', 새로 열어도 그대로.
// 이미 있는 하루 줄을 [수정]으로 기간으로, 앞 주에 시작한 기간도 표에 남고, 끝나는 날이 앞이면 저장하지 않는다. [수정] 상자는 그 줄 자리. '손' 표시 없음.
for(const width of [412,1280])test(`[주간 정리] 5. 주요 일정 기간 줄: 1박 2일 더하기·하루 줄을 기간으로·끝나는 날 검사·그 줄 자리 상자·한글 파일 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const box=calBox(page),week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05'),mode=name=>box.locator(`[data-row-day-mode="${name}"]`),save=()=>box.locator('[data-journal-hand-save="calendar"]').click();
 const head=text=>box.locator('tbody th',{hasText:text}),row=text=>box.locator('tr',{has:page.locator('.journal-sched-title',{hasText:text})});
 await box.locator('[data-journal-hand-add="calendar"]').click();
 await expect(mode('day')).toHaveAttribute('aria-pressed','true');await expect(mode('none')).toHaveCount(0);await expect(handField(page,'until')).toHaveCount(0);
 await handField(page,'title').fill('가상 1박 2일 수련');await handField(page,'day').fill('2026-10-20');
 // 기간으로 바꿔도 쓰던 글은 그대로, 끝나는 날은 시작일로 채워진다.
 await mode('range').click();
 await expect(handField(page,'title')).toHaveValue('가상 1박 2일 수련');await expect(handField(page,'until')).toHaveValue('2026-10-20');
 await handField(page,'until').fill('2026-10-19');await save();
 await expect(box.locator('[data-journal-hand-status="calendar"]')).toHaveText('끝나는 날은 시작일과 같거나 뒤여야 해요.');
 expect(week()?.draft?.hand??null).toBeNull();
 await handField(page,'until').fill('2026-10-21');
 for(const x of await box.locator('[data-journal-hand-form]').locator('input,button,textarea').all()){const b=await x.boundingBox();if(b)expect(b.x>=0&&b.x+b.width<=width).toBe(true);}
 await page.screenshot({path:`docs/design/screens/sched-range/add-${width}.png`});
 await save();
 await expect(page.locator('#kptuNotice')).toContainText('10.20.(화)~10.21.(수) 줄을 더했어요.');
 await expect(head('10.20.(화)')).toHaveText('10.20.(화)~10.21.(수)');
 await expect.poll(()=>schedText(row('가상 1박 2일 수련').locator('.journal-weekly-what'))).toEqual(['종일 / 가상 1박 2일 수련']); // 시간을 비우면 종일, '손' 글자 없음
 // 하루 줄 → [수정]에서 기간으로(앞 주에 시작). 상자는 그 줄 자리에 열린다.
 await box.locator('[data-journal-hand-add="calendar"]').click();
 await handField(page,'day').fill('2026-10-13');await handField(page,'time').fill('0900');await handField(page,'title').fill('가상 걸친 순회');await save();
 await expect(row('가상 걸친 순회')).toHaveCount(1);
 await pressMore(row('가상 걸친 순회'),'[data-journal-hand-fix]');
 await expect(box.locator('table [data-journal-hand-form]')).toHaveCount(1);await expect(box.locator('[data-journal-hand-slot] [data-journal-hand-form]')).toHaveCount(0);
 expect((await box.locator('[data-journal-hand-form]').boundingBox()).y).toBeLessThan((await row('가상 1박 2일 수련').boundingBox()).y);
 await expect(handField(page,'title')).toBeFocused();
 await mode('range').click();await handField(page,'day').fill('2026-10-10');await handField(page,'until').fill('2026-10-13');
 await page.screenshot({path:`docs/design/screens/sched-range/edit-${width}.png`});
 await save();
 await expect(head('10.10.(토)')).toHaveText('10.10.(토)~10.13.(화)');
 await expect.poll(()=>week()?.draft?.hand?.calendar?.map(r=>[r.day,r.until,r.time,r.title])).toEqual([['2026-10-20','2026-10-21','종일','가상 1박 2일 수련'],['2026-10-10','2026-10-13','09:00','가상 걸친 순회']]);
 // 새로 열어도 그대로, 한글 파일에도 기간으로.
 await page.reload();await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect(head('10.20.(화)')).toHaveText('10.20.(화)~10.21.(수)',{timeout:20000});await expect(head('10.10.(토)')).toHaveText('10.10.(토)~10.13.(화)');
 const [d]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(d),of=day=>report.calendar.find(x=>x.day===day)?.items.map(i=>i.what);
 expect(of('10.20.(화)~10.21.(수)')).toEqual(['종일 / 가상 1박 2일 수련 / 미정']);expect(of('10.10.(토)~10.13.(화)')).toEqual(['09:00 / 가상 걸친 순회 / 미정']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// S46-27(요청함 10/31 00:24, 시안 확정 21:15): 1. 요청사항 세 칸(1) 임원 배정 요청 · 2) 주요 일정 · 3) 상집 논의 요청)을 한글 파일 상자 안에서도 바로 입력한다.
// 상자와 [주간 정리]는 같은 부품·같은 자료(1)은 요청 표 행, 2)·3)은 그 주 행 draft의 hq·discuss) — 한쪽에서 고치면 다른 쪽도 같다. 가짜 안건·조직만.
const discussBox=page=>weekly(page,'discuss');
// WEEKLY-화면디자인정리·요청사항버튼정리·칸밖재료접기(요청함 11/01): 줄마다 버튼이 한 줄을 차지하지 않는다 — 줄 끝 작은 ⋯(고치기·지우기 메뉴),
// 묶음 제목 줄 오른쪽 [+ 추가], [3)으로 옮기기] 없음, '참고 — 보고서 칸 밖 재료'는 접힌 한 줄(제목 + 건수). 가짜 내용만.
for(const width of [412,1440])test(`[주간 정리] 버튼 모양 하나: 줄 끝 ⋯ 메뉴·제목 줄 [+ 추가]·옮기기 없음·칸 밖 재료 접힘 ${width}`,async({page},info)=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page); // 그 주 처음 바탕을 열어 칸을 만든 뒤(다시 그림이 끝난 뒤) 잰다
 const ask=weekly(page,'ask'),field=name=>ask.locator(`[data-journal-exec-field="${name}"]`);
 // [+ 추가]는 묶음 제목과 같은 줄(오른쪽), 작은 글자 버튼.
 for(const [key,add] of [['ask','[data-journal-exec-add]'],['hq-schedule','[data-journal-hq-add]'],['discuss','[data-journal-discuss-add]']]){
  const part=weekly(page,key),head=await part.locator(':scope > h5').boundingBox(),btn=await part.locator(add).boundingBox();
  expect(Math.abs((btn.y+btn.height/2)-(head.y+head.height/2))).toBeLessThan(12);
  expect(btn.x).toBeGreaterThan(head.x+head.width/2);
  expect(btn.height).toBeLessThanOrEqual(32);
 }
 await ask.locator('[data-journal-exec-add]').click();
 await ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="what"]').fill('가상 토론회 / 가상 회관');
 await ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="day"]').fill('2026-10-15');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('요청 줄을 더했어요.');
 // 줄 = 날짜 줄 + 내용 줄(+ 줄 끝 ⋯)까지만: 버튼 때문에 생기는 빈 줄 없음.
 // 줄 높이: 칸이 글상자라 빈 참석 요청 칸의 흐린 안내도 한 줄을 차지한다(폰은 날짜·내용·참석 요청 세 줄).
 const newId=f.exec.rows[0].items.find(i=>i.what==='가상 토론회').id,row=ask.locator(`tbody tr[data-journal-exec-row="${newId}"]`),rb=await row.boundingBox();
 expect(rb.height).toBeLessThanOrEqual(width<=760?112:50);
 const sum=row.locator('details.row-more > summary'),sb=await sum.boundingBox();
 expect(sb.height).toBeGreaterThanOrEqual(28);expect(sb.height).toBeLessThanOrEqual(32);
 expect(sb.y).toBeLessThan(rb.y+rb.height/2+4);expect(sb.x+sb.width).toBeGreaterThan(rb.x+rb.width-40);
 // ⋯ 를 누르면 작은 메뉴: [고치기]·[지우기]. 줄 높이는 그대로(메뉴가 줄을 밀지 않음), 화면 밖으로 넘치지 않음. Esc로 닫힘.
 await expect(row.locator('[data-journal-exec-delete]')).toBeHidden();
 await sum.click();
 const menu=row.locator('.row-more-menu');
 await expect(menu.locator('button')).toHaveText(['끝 날짜 넣기','삭제']); // 고치기는 칸을 눌러서 — 수정 항목 없음
 for(const b of await menu.locator('button').all())expect((await b.boundingBox()).height).toBeLessThanOrEqual(32.5);
 expect((await row.boundingBox()).height).toBeCloseTo(rb.height,0);
 const mb=await menu.boundingBox();expect(mb.x).toBeGreaterThanOrEqual(0);expect(mb.x+mb.width).toBeLessThanOrEqual(width);
 await page.screenshot({path:info.outputPath(`weekly-row-more-${width}.png`)});
 await page.keyboard.press('Escape');
 await expect(row.locator('details.row-more')).toHaveJSProperty('open',false);
 // 칸을 누르면 그 자리에서 고친다: 수정 창·[취소][저장]·[3)으로 옮기기] 없음.
 await row.locator('[data-journal-exec-field="what"]').click();
 await expect(row.locator('[data-journal-exec-field="what"]')).toBeFocused();
 await expect(ask.locator('[data-journal-exec-form],[data-journal-exec-save],[data-journal-exec-cancel]')).toHaveCount(0);
 await expect(page.locator('#journalRoot').getByRole('button',{name:/옮기기/})).toHaveCount(0);
 // WEEKLY-주간정리다듬기 ④: '참고' 묶음 없음. WEEKLY-아래칸파일만: ⋯ [배운 것 보기]는 없앴다 — 배운 것 칸은 화면에 열리지 않는다.
 await expect(page.locator('#journalRoot [data-journal-weekly-chapter="notes"]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-weekly-learned]')).toBeHidden();
 await expect(page.locator('#journalRoot [data-hwpx-learn-show]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
for(const width of [412,1440])test(`S46-27 → 한흐름 ②: 1. 요청사항 세 칸은 [주간 정리] 한 곳에서 바로 입력, 3) 줄 추가·수정·빼기, 파일 차례, 새로고침 뒤 그대로 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect.poll(()=>execWrites(f).filter(c=>c.body.carried_at).length).toBe(1); // 바탕을 열며 가져온 줄 저장까지 끝난 뒤
 await expect(page.locator('#journalRoot [data-hwpx-requests]')).toBeHidden();
 // 위 상자가 없으니 1. 요청사항은 [주간 정리]에 한 벌뿐(같은 칸이 두 번 보이지 않음).
 await expect(page.locator('#journalRoot [data-journal-exec-add]')).toHaveCount(1);
 await expect(page.locator('#journalRoot [data-journal-hq-add]')).toHaveCount(1);
 await expect(page.locator('#journalRoot [data-journal-discuss-add]')).toHaveCount(1);
 // 3)에서 줄 추가: [+ 추가]는 빈 새 줄(창 없음). 안건·설명·관련 조직(내 담당조직에서 고르기). 안건이 비면 저장하지 않는다.
 const d=discussBox(page),field=name=>d.locator(`[data-journal-discuss-draft] [data-journal-discuss-field="${name}"]`);
 const titles=d.locator('[data-journal-discuss-row] [data-journal-discuss-field="title"]');
 await expect(d.locator('[data-journal-discuss-empty]')).toBeVisible();
 await d.locator('[data-journal-discuss-add]').click();
 await expect(field('title')).toBeFocused();
 await field('title').fill(' ');await field('title').press('Enter');
 await expect(d.locator('[data-journal-discuss-status]')).toHaveText('안건을 적어 주세요.');
 await field('note').fill('가상 설명');await field('note').press('Enter');
 await field('org').selectOption({label:'가상 노동조합'});
 await field('title').fill('가상 안건 갑');await field('title').press('Enter');
 await expect(d.locator('[data-journal-discuss-status]')).toHaveText('저장했어요.');
 await expectVals(titles,['가상 안건 갑']);
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.discuss?.map(r=>[r.title,r.note,r.org])).toEqual([['가상 안건 갑','가상 설명','가상 노동조합']]);
 await expectVals(d.locator('[data-journal-discuss-row] [data-journal-discuss-field="note"]'),['가상 설명']);
 await discussBox(page).locator('[data-journal-discuss-add]').click();
 await field('title').fill('가상 안건 을');await field('title').press('Enter');
 await expectVals(titles,['가상 안건 갑','가상 안건 을']);
 // 칸을 눌러 바로 고친다: 안건을 고치고 Enter → 저장, Esc → 취소.
 await titles.nth(1).click();await titles.nth(1).fill('버릴 글');await titles.nth(1).press('Escape');
 await expectVals(titles,['가상 안건 갑','가상 안건 을']);
 // 1)에서 요청 줄 추가.
 const ask=weekly(page,'ask');
 await ask.locator('[data-journal-exec-add]').click();
 await expect(ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="what"]')).toBeFocused();
 await ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="day"]').fill('2026-10-14');
 await ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="what"]').fill('가상 집회');await ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="what"]').press('Enter');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('요청 줄을 더했어요.');
 // (그 주 처음 열 때 바탕(지난주 확정본)에서 가져온 줄 1개가 먼저 들어 있다.)
 await expectVals(weekly(page,'ask').locator('tbody tr [data-journal-exec-field="what"]'),['10:00 / 가상 노동조합 결의대회 / 가상 광장','가상 집회']);
 // WEEKLY-요청사항버튼정리: [3)으로 옮기기]는 없다. 고치는 칸은 칸 자리 그대로(창·[취소][저장] 없음).
 await ask.locator('tbody tr[data-journal-exec-row] [data-journal-exec-field="what"]').nth(1).click();
 await expect(page.locator('#journalRoot [data-journal-exec-move]')).toHaveCount(0);
 await expect(ask.getByRole('button',{name:/옮기기/})).toHaveCount(0);
 await expect(ask.locator('[data-journal-exec-save],[data-journal-exec-cancel]')).toHaveCount(0);
 // 1) 줄 끝 ⋯ 의 [삭제].
 await pressMore(ask.locator('tbody tr[data-journal-exec-row]').nth(1),'[data-journal-exec-delete]');
 await expect(ask.locator('tbody tr[data-journal-exec-row]')).toHaveCount(1);
 // 3) 안건·설명은 여러 줄 글상자(줄바꿈 그대로 저장·표시, Shift+Enter 줄바꿈). 줄 끝 ⋯ 의 [빼기].
 await d.locator('[data-journal-discuss-add]').click();
 await expect(field('title')).toHaveJSProperty('localName','textarea');await expect(field('note')).toHaveJSProperty('localName','textarea');
 await field('note').click();await field('note').pressSequentially('첫 줄');await field('note').press('Shift+Enter');await field('note').pressSequentially('둘째 줄');await field('note').press('Enter');
 await field('title').fill('가상 안건 병');await field('title').press('Enter');
 await expectVals(titles,['가상 안건 갑','가상 안건 을','가상 안건 병']);
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.discuss?.at(-1)?.note).toBe('첫 줄\n둘째 줄');
 // 저장 뒤 표를 다시 그리는 동안 한 번 읽으면 떨어져 나간 옛 칸('')을 읽을 수 있다 → 다시 그린 칸을 기다려 본다(V91-BR2 CI spec-repeat에서 1/24 재현).
 await expect(d.locator('[data-journal-discuss-row]').nth(2).locator('.journal-discuss-note')).toHaveCSS('white-space','pre-wrap');
 await pressMore(d.locator('[data-journal-discuss-row]').nth(2),'[data-journal-discuss-delete]');
 await expect(d.locator('[data-journal-discuss-row]')).toHaveCount(2);
 // 한글 파일: 1. 요청사항 아래 1) 임원 배정 요청 → 2) 주요 일정 → 3) 상집 논의 요청 + 줄.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {pkg}=await savedHwpReport(download);
 const sec=new TextDecoder().decode(pkg.files.get('Contents/section0.xml'));
 const at=k=>sec.indexOf(k);
 expect(at('1) 임원 배정 요청')).toBeGreaterThan(0);
 expect(at('1) 임원 배정 요청')).toBeLessThan(at('2) 주요 일정'));
 expect(at('2) 주요 일정')).toBeLessThan(at('3) 상집 논의 요청'));
 expect(at('3) 상집 논의 요청')).toBeLessThan(at('- 가상 안건 갑 — 가상 설명 (가상 노동조합)'));
 expect(at('- 가상 안건 갑 — 가상 설명 (가상 노동조합)')).toBeLessThan(at('- 가상 안건 을'));
 expect(sec).not.toContain('가상 집회');
 // 새로고침 뒤에도 서버에서 그대로.
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expectVals(discussBox(page).locator('[data-journal-discuss-row] [data-journal-discuss-field="title"]'),['가상 안건 갑','가상 안건 을']);
 // WEEKLY-한흐름확정 ⑤: 3) 줄 동작도 동작 기록(칸 requests:discuss).
 expect((f.exec.rows.find(r=>r.week_start==='2026-10-05').draft.picks?.items??[]).filter(x=>x.cell==='requests:discuss').length).toBeGreaterThan(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// S67-29(요청함 11/20 13:00·13:02): 3) 상집 논의 요청 줄에 한글 파일 올리기 → 안건·설명 미리 채움(빈 칸만) → 저장(줄에는 자료 연결만) →
// 한글 파일 만들기에 그 문서 본문이 안건 아래 그대로. 엔진이 열지 못하는 .hwp는 '첨부 문서: 파일 이름'. 합성 문서만(tests/fixtures/discuss-doc.mjs).
for(const width of [412,1280])test(`S67-29 상집 논의 요청 한글 파일: 올림 → 안건·설명 미리 채움 → 저장 → 한글 파일 안 안건 아래 그대로 ${width}`,async({page})=>{
 const doc=Buffer.from(discussDocBytes()),oldHwp=Buffer.alloc(1024);oldHwp.set([0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1]);
 const f=await hwpxFixture(page,{width,rawFiles:{'doc-new':doc}});
 // 두 번째 올리기(구형 .hwp)는 다른 자료 id로 답한다.
 await page.unroute(SB+'/functions/v1/library-files');
 let n=0;await page.route(SB+'/functions/v1/library-files',r=>{if(/^\{"action":"drive-auto"\}$/.test(r.request().postData()||''))return r.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
const body=multipartBody(r.request());f.sent.library.push(body);return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{ok:true,document:{id:n++?'doc-old':'doc-new',title:body.title,file_name:body.file?.file}}});});
 await page.unroute(SB+'/functions/v1/document-actions');
 await page.route(SB+'/functions/v1/document-actions',r=>{
  const cors={'access-control-allow-origin':'*','access-control-expose-headers':'X-Web2-Hwp'};
  if(r.request().method()==='OPTIONS')return r.fulfill({status:200,headers:cors});
  const body=r.request().postDataJSON();if(body?.action==='dev-inbox')return r.fulfill({headers:cors,json:{ok:true,result:'not_ready'}});
  f.sent.open.push(body);
  const file=body.document_id==='doc-new'?doc:body.document_id==='doc-old'?oldHwp:teamHwpx(),format=body.document_id==='doc-old'?'hwp':'hwpx';
  return r.fulfill({status:200,headers:{...cors,'content-type':'application/octet-stream','x-web2-hwp':encodeURIComponent(JSON.stringify({source:'library',file_name:`x.${format}`,format,size:file.length,revision:'rev-1',md5:'a'.repeat(32),can_overwrite:false,shared:false}))},body:file});
 });
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const d=discussBox(page),field=name=>d.locator(`[data-journal-discuss-draft] [data-journal-discuss-field="${name}"]`),status=d.locator('[data-journal-discuss-status]');
 const rowField=(i,name)=>d.locator('[data-journal-discuss-row]:not([data-journal-discuss-draft])').nth(i).locator(`[data-journal-discuss-field="${name}"]`);
 await d.locator('[data-journal-discuss-add]').click();
 // 새 줄 ⋯ 의 작은 [한글 파일 올리기](큰 단추 아님).
 await pressMore(d.locator('[data-journal-discuss-draft]'),'[data-journal-discuss-file-pick]');
 await d.locator('[data-journal-discuss-file-input]').setInputFiles({name:'가상 논의 요청.hwpx',mimeType:'application/hwp+zip',buffer:doc});
 // 문서 제목·첫 문단으로 빈 칸을 채워 바로 저장한다(칸을 눌러 고친다).
 await expect(status).toHaveText('문서 제목·첫 문단으로 빈 칸을 채워 저장했어요. 칸을 눌러 수정할 수 있어요.');
 await expect(rowField(0,'title')).toHaveValue(DISCUSS_DOC.title);
 await expect(rowField(0,'note')).toHaveValue(DISCUSS_DOC.note);
 await expect(d.locator('[data-journal-discuss-row] [data-journal-discuss-doc]')).toHaveText('한글 파일: 가상 논의 요청.hwpx');
 // 원본은 자료실로(library-files, 분류 없이·자료명 = 파일 이름).
 expect(f.sent.library.at(-1).file.file).toBe('가상 논의 요청.hwpx');
 expect(f.sent.library.at(-1).title).toBe('가상 논의 요청');
 expect(f.sent.library.at(-1).category).toBeUndefined();
 await d.locator('[data-journal-discuss-table]').evaluate(e=>e.scrollIntoView({block:'center'}));
 await page.screenshot({path:`docs/design/screens/s67-29/discuss-file-form-${width}.png`});
 await rowField(0,'note').click();await rowField(0,'note').fill('가상 요지(사람이 수정)');await rowField(0,'note').press('Enter');
 await expect(status).toHaveText('저장했어요.');
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.discuss?.[0]).toEqual({id:expect.any(String),title:DISCUSS_DOC.title,note:'가상 요지(사람이 수정)',file:{id:'doc-new',name:'가상 논의 요청.hwpx'}});
 await expect(d.locator('[data-journal-discuss-row] [data-journal-discuss-doc]')).toHaveText('한글 파일: 가상 논의 요청.hwpx');
 // 두 번째 줄: 안건을 먼저 적고 구형 .hwp를 끌어 놓는다 → 적은 안건은 그대로 저장되고, 엔진이 못 읽어 칸은 채우지 않음.
 await d.locator('[data-journal-discuss-add]').click();
 await field('title').fill('가상 안건 을');await field('title').press('Enter');
 await expect(rowField(1,'title')).toHaveValue('가상 안건 을');
 await rowField(1,'title').evaluate((el,bytes)=>{const row=el.closest('tr'),dt=new DataTransfer();dt.items.add(new File([new Uint8Array(bytes)],'가상 옛 문서.hwp',{type:'application/x-hwp'}));for(const type of ['dragover','drop'])row.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:dt}));},[...oldHwp]);
 await expect(status).toHaveText('한글 파일을 붙였어요. 내용을 읽지 못해 칸은 채우지 않았어요.');
 await expect(rowField(1,'title')).toHaveValue('가상 안건 을');
 await expect(rowField(1,'note')).toHaveValue('');
 await d.locator('[data-journal-discuss-table]').evaluate(e=>e.scrollIntoView({block:'center'}));
 await page.screenshot({path:`docs/design/screens/s67-29/discuss-file-rows-${width}.png`});
 // 한글 파일 만들기: 첫 안건 아래에 문서 본문(제목·요지·표·번호 문단) 그대로, 두 번째는 '첨부 문서: 파일 이름'.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {pkg}=await savedHwpReport(download);
 const sec=new TextDecoder().decode(pkg.files.get('Contents/section0.xml')),at=k=>sec.indexOf(k);
 const line=`- ${DISCUSS_DOC.title} — 가상 요지(사람이 수정)`;
 expect(at(line)).toBeGreaterThan(at('3) 상집 논의 요청'));
 expect(at(`>${DISCUSS_DOC.title}<`)).toBeGreaterThan(at(line));
 expect(at(DISCUSS_DOC.note)).toBeGreaterThan(at(`>${DISCUSS_DOC.title}<`));
 for(const c of DISCUSS_DOC.cells)expect(at(c)).toBeGreaterThan(at(DISCUSS_DOC.note));
 expect(at(DISCUSS_DOC.numbered)).toBeLessThan(at('- 가상 안건 을'));
 expect(at('첨부 문서: 가상 옛 문서.hwp')).toBeGreaterThan(at('- 가상 안건 을'));
 expect(new TextDecoder().decode(pkg.files.get('Contents/header.xml'))).toContain(DISCUSS_DOC.font);
 await expect(page.locator('#journalRoot [data-hwpx-status]').first()).toContainText('논의 요청 문서 1개를 안건 아래에 넣었어요(그림은 빠짐).');
 await expect(page.locator('#journalRoot [data-hwpx-status]').first()).toContainText("문서 1개는 열지 못해 '첨부 문서: 파일 이름'으로 적었어요.");
 expect(f.sent.open.filter(b=>b.document_id==='doc-new').length).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
for(const width of [412,1440])test(`[주간 정리] 5. 주요 일정 줄 제자리 수정: 날짜·시간·제목·장소·참석 칸 따로, [저장]하면 닫히며 '저장됨', 파일은 한 줄, 새로고침 뒤에도 그대로 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 // 아래로 따로 빠진 '5. 주요 일정 칸 고치기' 덩어리는 없다.
 await expect(page.locator('#journalRoot [data-hwpx-sched-gate],#journalRoot [data-hwpx-part="schedule"]')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).not.toContainText('칸 수정');
 const form=await editSchedule(page,'가상 다음 주 회의');
 await expect(weekly(page,'calendar').locator('tr[data-journal-schedule-edit-row] [data-journal-sched-form]')).toHaveCount(1); // 그 줄 자리
 await expect(form.locator('[data-hwpx-origin]')).toHaveText('원래: 가상 다음 주 회의 / 가상 회의실');
 await expect(schedField(page,'day')).toHaveValue('2026-10-13');
 await expect(schedField(page,'time')).toHaveValue('10:30');
 await expect(schedField(page,'title')).toHaveValue('가상 다음 주 회의');
 await expect(schedField(page,'place')).toHaveValue('가상 회의실');
 await expect(schedField(page,'who')).toHaveValue('가상 담당');
 await expect(form.locator('[data-journal-schedule-drop]')).toHaveCount(0); // [빼기]는 표 줄 ⋯ 한 곳(S48-33)
 // 공용 줄 아래 [취소][저장](UI-저장자리: [저장] 맨 오른쪽).
 await expect(form.locator('.save-row > button')).toHaveText(['취소','저장']);
 await schedField(page,'time').fill('1100');await schedField(page,'time').press('Tab');
 await expect(schedField(page,'time')).toHaveValue('11:00');
 await schedField(page,'who').fill('가상 담당, 가상 임원');
 await schedField(page,'day').fill('2026-10-16');
 const week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 expect(week()?.draft?.titles?.length??0).toBe(0); // [저장] 전에는 쓰지 않는다
 await saveSchedule(page);
 await expect(weekly(page,'calendar').locator('[data-journal-schedule-status]')).toHaveText('저장됨');
 await expect.poll(()=>week().draft.titles,{timeout:15000}).toEqual([{event:'c:next',title:'가상 다음 주 회의',place:'가상 회의실',day:'2026-10-16',time:'11:00',who:'가상 담당, 가상 임원'}]);
 await expect.poll(()=>schedText(weekly(page,'calendar').locator('[data-journal-schedule-day="2026-10-16"] .journal-weekly-what')),{timeout:20000}).toContain('11:00 / 가상 다음 주 회의 / 가상 회의실');
 await expect(weekly(page,'calendar').locator('[data-journal-schedule-status]')).toHaveCount(0,{timeout:6000}); // '저장됨'은 잠깐
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items).toEqual([]);
 expect(report.calendar.find(d=>d.day==='10.16.(금)').items).toEqual([{what:'11:00 / 가상 다음 주 회의 / 가상 회의실',who:['가상 담당','가상 임원']}]);
 // 새로고침 → 표는 draft 에서 그 값, 줄 [고치기]를 다시 열면(바탕을 그때 엶) 칸 값 그대로. [취소]는 쓰지 않고 닫는다, Esc 도 같다.
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect.poll(()=>schedText(weekly(page,'calendar').locator('[data-journal-schedule-day="2026-10-16"] .journal-weekly-what')),{timeout:20000}).toContain('11:00 / 가상 다음 주 회의 / 가상 회의실');
 await editSchedule(page,'가상 다음 주 회의');
 await expect(schedField(page,'time')).toHaveValue('11:00');
 await expect(schedField(page,'day')).toHaveValue('2026-10-16');
 await expect(schedField(page,'who')).toHaveValue('가상 담당, 가상 임원');
 const saves=week().draft_saved_at??null;
 await schedField(page,'title').fill('쓰지 않을 제목');
 await schedForm(page).locator('[data-journal-sched-cancel]').click();
 await expect(schedForm(page)).toHaveCount(0);
 await editSchedule(page,'가상 다음 주 회의');
 await expect(schedField(page,'title')).toHaveValue('가상 다음 주 회의');
 await schedField(page,'title').press('Escape');
 await expect(schedForm(page)).toHaveCount(0);
 expect(week().draft.titles.map(t=>t.title)).toEqual(['가상 다음 주 회의']);
 expect(week().draft_saved_at??null).toBe(saves);
 expect(f.errors).toEqual([]);
});
// WEEKLY-주요일정기준 ①: 다음 2주 달력 일정 가운데 기준(대표자회의 이상·기자회견·국회 토론회·공동 집회·파업 집회·결의대회)에 맞는 것만
// 2) 주요 일정 표 아래 흐린 제안 줄로 뜬다. [넣기]를 눌러야 표에 들어가고(저절로 안 넣음), ⋯[빼기]는 뺀 목록 없이 사라지며 직후 [되돌리기]만.
// 내부 정례 회의(본부 집행위 등)·평범한 회의는 뜨지 않는다. 뺀 제안은 새로고침 뒤에도 다시 안 뜬다(서버 동작 기록).
for(const width of [412,1440])test(`[주간 정리] 2) 주요 일정 기준 제안: 기준에 맞는 일정만 [넣기]·⋯[빼기]·되돌리기, 새로고침 뒤 그대로 ${width}`,async({page})=>{
 const ev=(id,title,day,time='11:00')=>({id,title,location:'가상 국회',start:`2026-10-${day}T${time}:00+09:00`,end:`2026-10-${day}T${String(Number(time.slice(0,2))+1).padStart(2,'0')}${time.slice(2)}:00+09:00`,calendarId:'c'});
 const f=await weeklyFixture(page,{width,extraEvents:[ev('press','가상 공동 기자회견','15'),ev('rally','가상 조합원 총력 결의대회','19','14:00'),ev('exec','본부 집행위','16','10:00')]});
 await openJournal(page,width);await openWeekly(page);
 const hq=weekly(page,'hq-schedule'),sug=hq.locator('[data-journal-hq-suggest] > li');
 await expect(sug).toHaveCount(2);
 await expect(sug.locator('.weekly-flow-text')).toHaveText([/가상 공동 기자회견/,/가상 조합원 총력 결의대회/]);
 await expect(hq).not.toContainText('본부 집행위');await expect(hq).not.toContainText('가상 다음 주 회의');
 await expect(hq.locator('[data-journal-hq-row]')).toHaveCount(0); // 저절로 넣지 않음
 // [넣기] → 표 줄(달력 표시), 제안에서는 사라짐. 서버 동작 기록 'take'.
 await pressMore(sug.filter({hasText:'기자회견'}),'[data-journal-hq-suggest-take]'); // S52-25: 제안 줄 끝 ⋯ 하나
 await expect(hq.locator('[data-journal-hq-row] [data-journal-hq-field="what"]')).toHaveValue(/11:00 \/ 가상 공동 기자회견 \/ 가상 국회/);
 await expect(sug).toHaveCount(1);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>row()?.draft?.hq?.map(r=>r.title)).toEqual(['가상 공동 기자회견']);
 expect(row().draft.picks.items.filter(x=>x.cell==='requests:hq').map(x=>[x.kind,x.act])).toEqual([['calendar','take']]);
 // ⋯[빼기] → 사라지고 직후 [되돌리기]만(뺀 제안 목록 없음). 되돌리면 다시 뜨고, 다시 빼면 새로고침 뒤에도 안 뜬다.
 await pressMore(sug.first(),'[data-journal-hq-suggest-drop]');
 await expect(sug).toHaveCount(0);
 await expect(hq.locator('[data-journal-hq-suggest-undo]')).toBeVisible();
 await expect(hq).not.toContainText('뺀 제안');
 await hq.locator('[data-journal-hq-suggest-undo]').click();
 await expect(sug).toHaveCount(1);
 await pressMore(sug.first(),'[data-journal-hq-suggest-drop]');
 await expect(sug).toHaveCount(0);
 await expect.poll(()=>row()?.draft?.picks?.items?.filter(x=>x.cell==='requests:hq'&&x.act==='drop').length).toBe(1);
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect(hq.locator('[data-journal-hq-row]')).toHaveCount(1);
 await expect(sug).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// WEEKLY-줄끌기·지우기버그(요청함 11/01 23:39): 칸 줄 ⋯ [빼기]는 화면에 보이는 그 줄을 지운다(칸 저장 줄에 빈 줄이 섞여 있어도 — 전에는 빈 줄을 지우고
// 끝나 '지워도 안 없어짐'), ⋯ [아래에 줄 추가], ⠿ 키보드(위·아래, 칸 끝에서 다음 칸으로)·마우스 끌기로 같은 묶음 안 아무 자리, 새로고침 뒤 그대로·파일 순서.
for(const width of [412,1440])test(`[주간 정리] 칸 줄: 빈 줄 섞인 칸에서도 ⋯[빼기]로 사라짐, [아래에 줄 추가], ⠿ 키보드·끌기로 옮기기 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1'),b1=flowCell(page,'사업영역 나 › 세부 과제 나-1');
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 const cellRow=key=>row().draft.rows.find(r=>r.section==='summary'&&r.key===key);
 // [+ 추가]로 'ㅇㅇ'(사용자 캡처와 같은 시험 줄).
 await a1.getByRole('button',{name:/칸에 줄 추가$/}).click();
 await a1.locator('[data-flow-input]').fill('ㅇㅇ');await a1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- ㅇㅇ']);
 // ⋯ [아래에 줄 추가]: 첫 줄 바로 아래.
 await pressMore(a1.locator('[data-flow-line="0"]'),'[data-flow-add-below]');
 await a1.locator('[data-flow-input]').fill('가운데 줄');await a1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가운데 줄','- ㅇㅇ']);
 // ★ 서버 칸 줄에 빈 줄이 섞인 판(상자에서 고친 칸 등)을 만들고 다시 연다 → ⋯ [빼기] 'ㅇㅇ' → 사라지고, 다시 열어도 없다.
 await expect.poll(()=>cellRow('사업영역 가›세부 과제 가-1')?.lines).toEqual(['- 지난주 가-1 진행','- 가운데 줄','- ㅇㅇ']);
 cellRow('사업영역 가›세부 과제 가-1').lines=['','- 지난주 가-1 진행','','- 가운데 줄','- ㅇㅇ',''];
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가운데 줄','- ㅇㅇ']);
 await pressMore(a1.locator('[data-flow-line="2"]'),'[data-flow-cut]');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가운데 줄']);
 expect(cellRow('사업영역 가›세부 과제 가-1').lines).toEqual(['- 지난주 가-1 진행','- 가운데 줄']);
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가운데 줄']);
 // ⠿ 키보드: 위 화살표로 한 칸 위, 초점은 옮긴 줄 손잡이에 남는다. 칸 맨 아래에서 아래 화살표 → 다음 칸 맨 앞.
 const grip=(cell,i)=>cell.locator(`[data-flow-line="${i}"] [data-flow-line-grip]`);
 await expect(grip(a1,1)).toHaveAccessibleName(/^줄 자리 바꾸기/);
 await grip(a1,1).focus();await page.keyboard.press('ArrowUp');
 await expect(cellLines(a1)).toHaveText(['- 가운데 줄','- 지난주 가-1 진행']);
 await expect(grip(a1,0)).toBeFocused();
 await grip(a1,1).focus();await page.keyboard.press('ArrowDown');
 await expect(cellLines(a1)).toHaveText(['- 가운데 줄']);
 await expect(cellLines(b1)).toHaveText(['- 지난주 가-1 진행','- 지난주 나-1 진행']);
 // 마우스로 끌기(PC): b1 첫 줄을 a1 줄 위로.
 if(width>760){
  const g=await grip(b1,0).boundingBox(),t=await a1.locator('[data-flow-line="0"]').boundingBox();
  await page.mouse.move(g.x+g.width/2,g.y+g.height/2);await page.mouse.down();
  await page.mouse.move(g.x+g.width/2,t.y+2,{steps:8});await page.mouse.up();
  await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 가운데 줄']);
  await expect(cellLines(b1)).toHaveText(['- 지난주 나-1 진행']);
 } else {
  await grip(b1,0).focus();await page.keyboard.press('ArrowUp');
  await expect(cellLines(a1)).toHaveText(['- 가운데 줄','- 지난주 가-1 진행']);
 }
 // 투쟁 사업장 칸 줄에는 줄 손잡이가 없다(칸째 옮김).
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="sites"] [data-flow-line-grip]')).toHaveCount(0);
 // 파일에도 그 순서.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 const want=width>760?['- 지난주 가-1 진행','- 가운데 줄']:['- 가운데 줄','- 지난주 가-1 진행'];
 expect(report.summary[0].rows[0].progress).toEqual(want);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// STAB7: 화면을 연 뒤 늦게 온 읽기(지난주 사업장 구성)가 [주간 정리]를 통째로 다시 그려도, 이미 잡은(초점) 줄 ⠿ 손잡이 초점이 남아
// 위 화살표가 그 줄을 옮긴다. 전에는 다시 그리며 칸 자리가 잠깐 떼어져 초점이 화면 바탕으로 빠지고 화살표가 아무 일도 하지 않았다(CI 간헐 실패 원인).
test('[주간 정리] 칸 줄 ⠿: 늦게 온 읽기로 다시 그려도 잡은 손잡이 초점이 남아 화살표로 옮겨짐 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 // 늦게 올 읽기: 지난주 사업장 구성(week_start=lt.) — 붙잡아 두었다가 손잡이에 초점을 준 뒤 풀어 준다.
 let hold=null;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{
  const late=r.request().method()==='GET'&&String(new URL(r.request().url()).searchParams.get('week_start')).startsWith('lt.');
  if(hold&&late){const h=hold;h.seen();await h.wait;}
  return r.fallback();
 });
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1');
 await a1.getByRole('button',{name:/칸에 줄 추가$/}).click();
 await a1.locator('[data-flow-input]').fill('둘째 줄');await a1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 둘째 줄']);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>row()?.draft?.rows?.find(r=>r.section==='summary'&&r.key==='사업영역 가›세부 과제 가-1')?.lines).toEqual(['- 지난주 가-1 진행','- 둘째 줄']);
 let open,seen;const arrived=new Promise(r=>{seen=r;});
 hold={wait:new Promise(r=>{open=r;}),seen};
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행','- 둘째 줄']);
 await arrived;
 const grip=i=>a1.locator(`[data-flow-line="${i}"] [data-flow-line-grip]`);
 await grip(1).focus();
 await expect(grip(1)).toBeFocused();
 // 풀어 준 읽기가 도착해 [주간 정리]를 다시 그린 것까지 본다(칸 줄 자리가 한 번 떼어졌다 다시 붙음).
 await page.evaluate(()=>{window.__stab7=0;const slot=document.querySelector('#journalRoot [data-weekly-flow-cells="summary"]');new MutationObserver(ms=>{for(const m of ms)for(const n of m.removedNodes)if(n===slot||n.contains?.(slot))window.__stab7++;}).observe(document.querySelector('#journalRoot'),{childList:true,subtree:true});});
 hold=null;open();
 await expect.poll(()=>page.evaluate(()=>window.__stab7)).toBeGreaterThan(0);
 await expect(grip(1)).toBeFocused();
 await page.keyboard.press('ArrowUp');
 await expect(cellLines(a1)).toHaveText(['- 둘째 줄','- 지난주 가-1 진행']);
 await expect(grip(0)).toBeFocused();
 expect(f.errors).toEqual([]);
});
const siteNames=page=>page.locator('#journalRoot [data-weekly-flow-cells="sites"] .weekly-flow-label');
for(const width of [412,1440])test(`[주간 정리] 투쟁 사업장 현황: ⋯ 빼기·[+ 사업장 추가](내 담당 조직만)·⠿ 순서, 파일에는 들어간 사업장만, 새로고침·다음 주에도 같은 구성 ${width}`,async({page})=>{
 const f=await stageFixture(page,width,{history:[hist('o1','stage-3','2026-10-07'),hist('o2','stage-3','2026-10-08')]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect(siteNames(page)).toHaveText(['가상 노동조합','나 지역 모임']);
 const site=name=>siteCell(page,name),sites=page.locator('#journalRoot [data-weekly-flow-cells="sites"]');
 const writes=()=>f.exec.calls.filter(c=>c.method==='PATCH').length;
 let n=writes();
 // WORD-사업장빼기(2026-11-29 사용자 결정) → V91-MU1(2026-12-08 사용자 결정 '빼기 하나로'): 칸 ⋯ 메뉴 글자는 [빼기], 읽는 이름은 칸 이름 그대로 '투쟁 사업장 현황에서 빼기'(뺀 곳은 다음 주에도 빠짐).
 const hide=site('나 지역 모임').locator('[data-flow-site-hide]');
 await expect(hide).toHaveText('빼기');
 await expect(hide).toHaveAttribute('aria-label','투쟁 사업장 현황에서 빼기: 나 지역 모임');
 await expect(sites.getByText('이번 주 보고에서 빼기')).toHaveCount(0);
 await pressMore(site('나 지역 모임'),'[data-flow-site-hide]');
 await expect(siteNames(page)).toHaveText(['가상 노동조합']);
 expect(writes()).toBe(n+1); // 누름 한 번 = 서버 쓰기 한 번(site_layout)
 await expect(sites.locator('[data-flow-site-note]')).toHaveText('나 지역 모임을 뺐어요. [+ 사업장 추가]에서 다시 넣을 수 있어요.');
 // WEEKLY-뺀목록삭제: 뺀 사업장 접힌 목록·[다시 넣기]는 없다 — [+ 사업장 추가] 고르기 목록에서 다시 넣는다.
 await expect(sites.locator('[data-flow-hidden-sites]')).toHaveCount(0);
 await expect(sites.getByRole('button',{name:'다시 넣기'})).toHaveCount(0);
 await sites.locator('[data-flow-site-add]').click();
 await sites.locator('[data-flow-site-pick]').selectOption('나 지역 모임');
 await expect(siteNames(page)).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(cellLines(site('나 지역 모임'))).toHaveText(['- 지난 투쟁 소식']);
 // 다시 빼고, [+ 사업장 추가]는 내 담당 조직 가운데 칸에 없는 것만(뺀 곳 포함) — 넣으면 적어 둔 글이 돌아온다.
 await pressMore(site('나 지역 모임'),'[data-flow-site-hide]');
 await expect(siteNames(page)).toHaveText(['가상 노동조합']);
 await sites.locator('[data-flow-site-add]').click();
 await expect(sites.locator('[data-flow-site-pick] option')).toHaveText(['사업장 선택','나 지역 모임']);
 await sites.locator('[data-flow-site-pick]').selectOption('나 지역 모임');
 await expect(siteNames(page)).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(cellLines(site('나 지역 모임'))).toHaveText(['- 지난 투쟁 소식']);
 // 순서: ⠿에서 위 화살표.
 n=writes();
 await site('나 지역 모임').locator('[data-reorder-handle]').focus();
 await page.keyboard.press('ArrowUp');
 await expect(siteNames(page)).toHaveText(['나 지역 모임','가상 노동조합']);
 expect(writes()).toBe(n+1);
 await expect(site('나 지역 모임').locator('[data-reorder-handle]')).toBeFocused();
 // 마지막으로 가상 노동조합을 빼고 파일: 들어간 사업장만.
 await pressMore(site('가상 노동조합'),'[data-flow-site-hide]');
 await expect(siteNames(page)).toHaveText(['나 지역 모임']);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.sites.map(s=>s.org)).toEqual([['나 지역 모임']]);
 expect(f.exec.rows.find(r=>r.week_start==='2026-10-05').draft.site_layout).toMatchObject({order:['나 지역 모임'],hidden:['가상 노동조합']});
 // 새로고침 뒤 같은 주: 같은 구성.
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await openDraft(page);
 await expect(siteNames(page)).toHaveText(['나 지역 모임']);
 // 다음 주: 그 주 구성이 없으니 지난주 구성을 이어 쓴다(매주 다시 빼지 않아도 됨).
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(hwpx(page).locator('[data-weekly-checks]')).toBeHidden(); // 바탕을 닫으면 칸 위 '확인할 것'도 비움
 await openDraft(page);
 await expect(siteNames(page)).toHaveText(['나 지역 모임']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// 바탕(지난주 확정본)에 없는 내 담당 조직도 [+ 사업장 추가]로 빈 칸을 만들고 줄을 써 넣을 수 있다. 파일에는 그 사업장이 구성 순서대로 들어간다.
test('[주간 정리] 투쟁 사업장 현황: 바탕에 없는 담당 조직 [+ 사업장 추가] → 빈 칸 → 줄 추가 → 파일 1280',async({page})=>{
 const f=await stageFixture(page,1280,{history:[],team:{sites:[{org:['가상 노동조합'],status:['- 지난주 현황 줄']}]}});
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 const sites=page.locator('#journalRoot [data-weekly-flow-cells="sites"]');
 await expect(siteNames(page)).toHaveText(['가상 노동조합']);
 await sites.locator('[data-flow-site-add]').click();
 await expect(sites.locator('[data-flow-site-pick] option')).toHaveText(['사업장 선택','나 지역 모임']);
 await sites.locator('[data-flow-site-pick]').selectOption('나 지역 모임');
 await expect(siteNames(page)).toHaveText(['가상 노동조합','나 지역 모임']);
 await expect(siteCell(page,'나 지역 모임').locator('[data-flow-empty]')).toHaveText('빈 칸');
 await siteCell(page,'나 지역 모임').getByRole('button',{name:'나 지역 모임 칸에 줄 추가'}).click();
 await siteCell(page,'나 지역 모임').locator('[data-flow-input]').fill('- 새로 넣은 사업장 소식');
 await siteCell(page,'나 지역 모임').locator('[data-flow-input]').press('Enter');
 await expect(cellLines(siteCell(page,'나 지역 모임'))).toHaveText(['- 새로 넣은 사업장 소식']);
 await expect(sites.locator('[data-flow-site-add]')).toBeDisabled(); // 더 넣을 담당 조직이 없음
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.sites.map(s=>[s.org,s.status])).toEqual([[['가상 노동조합'],['- 지난주 현황 줄']],[['나 지역 모임'],['- 새로 넣은 사업장 소식']]]);
 expect(f.errors).toEqual([]);
});

// ORG-기록하나로 O-6(설계 docs/design/record-one.md 2-9 끝): 조직 참고 캘린더 '캘린더 추천' 줄·[+]는 지웠다 — 그 캘린더 일정은 조직보고 창의
// 일정 줄(작은 '일정')로 보인다(org-overview.spec.mjs). [주간 정리]의 어느 칸에도 '캘린더 추천' 줄이 없고, 그 추천만을 위한 달력 읽기도 없다. 가상 캘린더·일정만.
for(const width of [390,1280])test(`[주간 정리] 조직 참고 캘린더: '캘린더 추천' 줄·[+] 없음 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,seed:[]});
 const reads=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_profiles',r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()==='GET'&&q.get('select')==='ledger_calendar')return r.fulfill({json:[{ledger_calendar:{calendar:'cal-org',org:OA}}]});
  return r.fallback();
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/google-calendar',r=>{
  const q=new URL(r.request().url()).searchParams;
  if(q.get('onlyCalendarId')!=='cal-org')return r.fallback();
  reads.push([q.get('timeMin'),q.get('timeMax')]);
  return r.fulfill({json:{events:[
   {id:'r1',title:'가상 총력결의대회',calendarId:'cal-org',start:'2026-10-07T14:00:00+09:00',end:'2026-10-07T16:00:00+09:00',allDay:false},
   {id:'r2',title:'중집',calendarId:'cal-org',start:'2026-10-08T10:00:00+09:00',end:'2026-10-08T12:00:00+09:00',allDay:false},
   {id:'r3',title:'상집 회의',calendarId:'cal-org',start:'2026-10-08T15:00:00+09:00',end:'2026-10-08T16:00:00+09:00',allDay:false},
   {id:'r4',title:'가상 농성장 설치',calendarId:'cal-org',start:'2026-10-19',end:'2026-10-20',allDay:true},
   {id:'r5',title:'석 주 뒤 집회',calendarId:'cal-org',start:'2026-10-27T10:00:00+09:00',end:'2026-10-27T11:00:00+09:00',allDay:false},
  ]}});
 });
 await openJournal(page,width);
 await expect(page.locator('#journalRoot [data-journal-calref]')).toHaveCount(0);
 await openWeekly(page);await openRecords(page,'orgs');
 await expect(weekly(page,'orgs').locator('[data-journal-org="가상 노동조합"]')).toBeVisible();
 await expect(page.locator('#journalRoot [data-journal-org-ref], #journalRoot [data-journal-org-refs], #journalRoot [data-hwpx-org-ref]')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).not.toContainText('캘린더 추천');
 await expect(page.locator('#journalRoot')).not.toContainText('총력결의대회');
 expect(reads).toEqual([]); // 옛 주(10.5) [주간 정리]는 조직 참고 캘린더를 읽지 않는다(창은 전환 주부터)
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

// FORM-시간숫자 + WEEKLY-장소칸(요청함 10/31 00:28·00:31): 상자 5. 주요 일정 칸의 흐린 글자는 칸 이름(시간·제목·장소·참석), 빈 장소는 파일에 '미정'.
// 시간 칸은 숫자 자판(1030 → 10:30), 틀린 시간은 칸 아래 '시간을 확인해 주세요'(저장 안 함), 옆 작은 단추는 시간이면 [종일], 종일이면 [시간].
// 예전 한 줄 모양('10:30 / 제목 / 장소')으로 저장된 기억은 읽을 때 시간·제목·장소 칸으로 나뉘고 파일 칸도 한 번만 들어간다(서버 값은 그대로). 이름은 모두 합성.
for(const width of [412,1440])test(`[주간 정리] 5. 주요 일정 줄 수정 칸: 칸 이름표, 숫자 시간 칸·[종일], 한 줄 모양 기억은 칸별로 나눠 읽기 ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width,memory:[{key:'가상수련회',origin:'가상 수련회',title:'10:30 / 가상 결의대회 / 가상 시의회',saved:'2026-10-01'}]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const form=await editSchedule(page,'가상 다음 주 회의'),time=schedField(page,'time');
 // WEEKLY-일정정돈 B: 칸 이름 줄은 없고, 빈 칸 흐린 자리표시·읽기 이름이 칸 이름(2) 주요 일정 고치기와 같은 공용 줄).
 expect(await form.evaluate(f=>[...f.querySelectorAll('label.journal-exec-field')].some(l=>[...l.childNodes].some(n=>(n.nodeType===3&&n.textContent.trim())||(n.nodeType===1&&!n.matches('.time-cell,.date-field,input,textarea')))))).toBe(false);
 for(const [n,l] of [['day','날짜'],['time','시간'],['place','장소'],['who','참석'],['title','내용']])await expect(schedField(page,n)).toHaveAttribute('aria-label',l);
 for(const [n,l] of [['time','시간'],['place','장소'],['who','참석'],['title','내용']])await expect(schedField(page,n)).toHaveAttribute('placeholder',l);
 await expect(time).toHaveAttribute('inputmode','numeric');
 // 숫자만: 930 → 떠나면 09:30, 1030 → 바로 10:30.
 await time.fill('930');await time.press('Tab');await expect(time).toHaveValue('09:30');
 await time.fill('1030');await expect(time).toHaveValue('10:30');
 // 틀린 시간: 안내만, 파일은 바탕 시간.
 await time.fill('2575');await time.press('Tab');
 await expect(time).toHaveAttribute('aria-invalid','true');
 await expect(form.locator('.time-input-hint')).toHaveText('시간을 확인해 주세요');
 await time.fill('1100');await expect(time).toHaveValue('11:00');await expect(form.locator('.time-input-hint')).toBeHidden();
 // [종일]: 누르면 종일(시간을 비움), 다시 누르면 누르기 전 시간. 종일에서 숫자를 치면 그 시간(S67-30).
 const allDay=form.locator('[data-time-all-day-toggle]');
 await expect(allDay).toHaveText('종일');await expect(allDay).not.toHaveAttribute('aria-pressed');
 await allDay.click();
 await expect(time).toHaveValue('종일');await expect(allDay).toHaveText('시간');
 await allDay.click();
 await expect(time).toHaveValue('11:00');await expect(allDay).toHaveText('종일');
 await allDay.click();
 await saveSchedule(page);
 let [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 let {report}=await savedHwpReport(download);
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items.map(i=>i.what)).toEqual(['종일 / 가상 다음 주 회의 / 가상 회의실']);
 await editSchedule(page,'가상 다음 주 회의');
 await expect(schedField(page,'time')).toHaveValue('종일');
 await schedForm(page).locator('[data-time-all-day-toggle]').click();
 await schedField(page,'time').fill('1100');
 await saveSchedule(page);
 // 한 줄 모양 기억: 시간·제목·장소 칸으로 나뉘어 보이고, 파일 칸에 시간이 두 번 들어가지 않는다.
 await editSchedule(page,'가상 결의대회');
 await expect(schedField(page,'time')).toHaveValue('10:30');
 await expect(schedField(page,'title')).toHaveValue('가상 결의대회');
 await expect(schedField(page,'place')).toHaveValue('가상 시의회');
 await schedForm(page).locator('[data-journal-sched-cancel]').click();await expect(schedForm(page)).toHaveCount(0);
 [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 ({report}=await savedHwpReport(download));
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items.map(i=>i.what)).toEqual(['11:00 / 가상 다음 주 회의 / 가상 회의실']);
 expect(report.calendar.find(d=>d.day==='10.14.(수)~10.15.(목)').items.map(i=>i.what)).toEqual(['10:30 / 가상 결의대회 / 가상 시의회']);
 // 읽기만으로 쓰는 것은 없고, 초안 받기(판이 정해짐) 뒤 일정 기억 칸 하나만 저절로 쓴다(WEEKLY-아래칸파일만).
 expect(f.profile.patches.every(p=>Object.keys(p.body).join()==='weekly_schedule_memory')).toBe(true);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// S67-30 C(요청함 11/20 13:09): 5. 주요 일정 [수정]을 누르면 그 줄 자리에 칸이 열리고 화면이 움직이지 않는다(주간 정리 전체를 다시 끼우지 않고 그 칸만).
// 종일인 줄의 시간 칸에 숫자를 치면 그 시간이 되고 단추가 [종일]로 돌아온다(전에는 칸이 읽기만이라 계속 종일). [종일]을 누르면 시간이 비고 켜진다. 칸 높이는 모두 같다. 이름·글은 합성 값.
for(const width of [412,1280])test(`[주간 정리] 5. 주요 일정 [수정]: 그 자리에서 열림(화면 그대로), 시간·종일 한 곳에서 맞음, 칸 높이 같음 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const calRow=title=>page.locator('#journalRoot [data-journal-weekly="calendar"] tbody tr').filter({hasText:title}).first();
 const row=calRow('가상 수련회');
 // 줄을 화면 가운데에(WEEKLY-화면정돈 ④: PC는 확정 칸이 오른쪽으로 옮겨 5. 주요 일정이 페이지 맨 끝 — 아래 여유가 없으면 열린 칸의 입력칸에
 // 초점이 가며 브라우저가 화면을 내린다. 이 시험은 다시 그리기 때문의 튐만 보므로 시험 안에서만 페이지 아래에 빈 자리를 둔다).
 await page.evaluate(()=>{document.querySelector('#journalRoot').style.paddingBottom='70vh';});
 await row.evaluate(e=>e.scrollIntoView({block:'center'}));
 const top0=await row.evaluate(e=>e.getBoundingClientRect().top),y0=await page.evaluate(()=>scrollY);
 // ⋯ 를 열고 [수정]을 누른다. 줄이 페이지 끝 가까이면 메뉴가 화면 아래로 넘쳐 시험 도구가 누르려고 화면을 내리므로, 메뉴 단추는 화면을 움직이지 않고 누른다.
 const more=row.locator('details.row-more').filter({has:page.locator('[data-journal-schedule-fix]')}).first();
 await more.locator('summary').click();await expect(more).toHaveJSProperty('open',true);
 await more.locator('[data-journal-schedule-fix]').evaluate(b=>b.click());
 await expect(schedForm(page)).toBeVisible();
 await page.waitForTimeout(400);
 // 화면이 위로 튀지 않는다: 연 칸 줄이 누르기 전 그 줄 자리 그대로.
 const top1=await page.locator('[data-journal-schedule-edit-row]').evaluate(e=>e.getBoundingClientRect().top);
 expect(Math.abs(top1-top0)).toBeLessThan(2);
 expect(await page.evaluate(()=>scrollY)).toBe(y0);
 // 칸 높이 가지런히: 일·시간·내용·장소·참석 모두 같은 높이.
 const heights=await schedForm(page).evaluate(f=>['day','time','title','place','who'].map(n=>Math.round(f.querySelector(`[data-journal-sched-field="${n}"]`).getBoundingClientRect().height)));
 expect(new Set(heights).size).toBe(1);
 await page.screenshot({path:`docs/design/screens/s67-30/c-schedule-edit-${width}.png`});
 // 종일인 줄: 옆 단추는 [시간] → 시간을 치면 그 시간, 단추는 [종일].
 const time=schedField(page,'time'),allDay=schedForm(page).locator('[data-time-all-day-toggle]');
 await expect(time).toHaveValue('종일');await expect(allDay).toHaveText('시간');
 await expect(allDay).toHaveClass(/row-act/); // WEEKLY-일정정돈 B: 줄 고치기 칸의 [종일]은 글자 토글(공용 ③)
 await time.click();await page.keyboard.type('1000');
 await expect(time).toHaveValue('10:00');await expect(allDay).toHaveText('종일');
 // [종일]을 누르면 시간이 비고(종일) 켜짐, 다시 누르면 친 시간.
 await allDay.click();await expect(time).toHaveValue('종일');await expect(allDay).toHaveText('시간');
 await allDay.click();await expect(time).toHaveValue('10:00');await expect(allDay).toHaveText('종일');
 await saveSchedule(page);
 await expect.poll(()=>schedText(calRow('가상 수련회').locator('.journal-weekly-what'))).toEqual(['10:00 / 가상 수련회']);
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.titles?.find(t=>t.event==='c:camp')?.time,{timeout:15000}).toBe('10:00');
 // 저장 뒤 닫힌 줄은 화면 안에 그대로 보인다(다른 곳으로 튀지 않음).
 await expect(calRow('가상 수련회')).toBeInViewport();
 // 새로고침 뒤에도 고친 시간.
 await page.reload();await openJournal(page,width);await openWeekly(page);
 await expect.poll(()=>schedText(calRow('가상 수련회').locator('.journal-weekly-what')),{timeout:15000}).toEqual(['10:00 / 가상 수련회']);
 expect(f.errors).toEqual([]);
});

// S67-31(S67-30 범위 밖 발견): 1) 임원 배정 요청 줄 [수정]·[+ 추가]도 그 칸만 다시 그린다 — 연 칸 자리·화면 위치 그대로, 다른 절은 그대로(같은 마디).
for(const width of [412,1280])test(`[주간 정리] 1) 임원 배정 요청 칸 고치기: 그 자리에서 고쳐짐(화면 그대로), 다른 절은 다시 그리지 않음 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect.poll(()=>execWrites(f).filter(c=>c.body.carried_at).length).toBe(1);
 const ask=weekly(page,'ask'),row=ask.locator('tbody tr[data-journal-exec-row]').first(),what=row.locator('[data-journal-exec-field="what"]');
 // 줄이 화면 위쪽 가까이 오게 내려 둔다(전체를 다시 끼우면 이 자리에서 화면이 위로 튀었다).
 await row.evaluate(e=>window.scrollBy(0,e.getBoundingClientRect().top-140));
 expect(await page.evaluate(()=>scrollY)).toBeGreaterThan(0);
 // 다른 절 마디에 표시를 달아 둔다 — 그 칸만 다시 그리면 표시가 남는다.
 await page.evaluate(()=>{for(const k of ['business','calendar'])document.querySelector(`#journalRoot [data-journal-weekly-chapter="${k}"]`).__keep=k;});
 const top0=await row.evaluate(e=>e.getBoundingClientRect().top),y0=await page.evaluate(()=>scrollY);
 // 칸을 누르면 그 자리에서 쓸 수 있다(창·단추 없음, 줄 위치·화면 위치 그대로).
 await what.click();await expect(what).toBeFocused();
 await page.waitForTimeout(400);
 expect(Math.abs((await row.evaluate(e=>e.getBoundingClientRect().top))-top0)).toBeLessThan(2);
 expect(await page.evaluate(()=>scrollY)).toBe(y0);
 await expect(ask.locator('[data-journal-exec-form],[data-journal-exec-save],[data-journal-exec-cancel]')).toHaveCount(0);
 const kept=()=>page.evaluate(()=>['business','calendar'].map(k=>document.querySelector(`#journalRoot [data-journal-weekly-chapter="${k}"]`)?.__keep??''));
 expect(await kept()).toEqual(['business','calendar']);
 await page.screenshot({path:`docs/design/screens/s67-31/exec-edit-${width}.png`});
 // Esc: 쓰던 글을 버리고 원래 글, 저장 요청 없음.
 const before=await what.inputValue(),writes0=execWrites(f).length;
 await what.fill('버릴 글');await what.press('Escape');
 await expect(what).toHaveValue(before);
 expect(execWrites(f)).toHaveLength(writes0);
 expect(await page.evaluate(()=>scrollY)).toBe(y0);
 // Enter: 고친 줄이 서버에 저장되고 그 칸만 다시(화면 위치 그대로).
 await what.click();await what.fill(`${before} 입구`);await what.press('Enter');
 await expect.poll(()=>execWrites(f).length).toBe(writes0+1);
 await expect(row.locator('[data-journal-exec-field="what"]')).toHaveValue(/입구$/);
 expect(await page.evaluate(()=>scrollY)).toBe(y0);
 expect(await kept()).toEqual(['business','calendar']);
 // [+ 추가] 새 줄도 그 칸만.
 await ask.locator('[data-journal-exec-add]').click();
 await expect(ask.locator('[data-journal-exec-id="new"][data-journal-exec-field="what"]')).toBeFocused();
 expect(await kept()).toEqual(['business','calendar']);
 await ask.locator('[data-journal-exec-draft-cancel]').click();
 await expect(ask.locator('[data-journal-exec-draft]')).toHaveCount(0);
 expect(f.errors).toEqual([]);
});

// WEEKLY-한흐름확정 ③(확정 규칙 '내 담당 사업은 사업 요약표에 모두 들어간다'): 바탕에 내 줄이 없는 내 사업영역도 2. 1) 요약에 빈 칸,
// 이번 주에 손대지 않은 칸은 지난주 줄 그대로 + 작은 '지난주에서', '이 주 기록 없는 사업영역: …' 한 줄 없음, 빈 칸에 쓴 줄은 한글 파일에 내 줄로. 글은 모두 가짜.
for(const width of [390,1280])test(`[주간 정리] 2. 1) 요약: 내 사업영역 칸 전부 — 바탕에 없던 사업영역 빈 칸·지난주에서·파일에 들어감 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 // 내 사업 목록에 바탕(팀 확정본)에 없는 사업영역 하나를 더하고, 나-1 의 이 주 기록은 없앤다(→ 지난주 줄 그대로).
 const tree=[...weeklyTree,{id:'wc',name:'사업영역 다',parent_id:null,status:'active',sort_order:3,metadata:{project_system:'v2'}}];
 f.more.spaces.push({id:'wc',workspace_id:'w',name:'사업영역 다'});
 f.more.progress.splice(f.more.progress.findIndex(p=>p.id==='p2'),1);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_spaces',async r=>{const q=new URL(r.request().url()).searchParams;if(r.request().method()!=='GET'||!/^\*/.test(q.get('select')))return r.fallback();return r.fulfill({json:tree.map(p=>({...p,workspace_id:'w',owner_id:'home-test',created_at:at}))});});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 const labels=page.locator('#journalRoot [data-weekly-flow-cells="summary"] .weekly-flow-label');
 await expect(labels).toHaveText(['사업영역 가 › 세부 과제 가-1','사업영역 나 › 세부 과제 나-1','사업영역 다 › —']);
 const c=flowCell(page,'사업영역 다 › —');
 await expect(c.locator('[data-flow-empty]')).toHaveText('빈 칸');
 await expect(c.locator('[data-flow-orphan]')).toHaveCount(0);
 // 손대지 않은 바탕 줄 칸(가-1·나-1)에만 '지난주에서', 빈 칸에는 없다(RECORD-한줄 B-5: 이번 주 기록 제안이 없어져 기록 유무로 가르지 않음).
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-flow-carried]')).toHaveCount(2);
 await expect(c.locator('[data-flow-carried]')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-journal-weekly-quiet]')).toHaveCount(0);
 // 빈 칸 [+ 추가] → 서버 쓰기 한 번, 다시 그려도 같은 칸.
 const before=f.exec.calls.filter(x=>x.method==='PATCH').length;
 await c.getByRole('button',{name:'사업영역 다 › — 칸에 줄 추가'}).click();
 await c.locator('[data-flow-input]').fill('- 다 영역 손 줄');await c.getByRole('button',{name:'저장'}).click();
 await expect(cellLines(c)).toHaveText(['- 다 영역 손 줄']);
 expect(f.exec.calls.filter(x=>x.method==='PATCH').length).toBe(before+1);
 expect(f.exec.rows.find(r=>r.week_start==='2026-10-05').draft.rows).toContainEqual({section:'summary',key:'사업영역 다›',n:0,lines:['- 다 영역 손 줄']});
 // 손댄 칸(나-1 줄 고치기)은 '지난주에서'가 사라진다.
 const b1=flowCell(page,'사업영역 나 › 세부 과제 나-1');
 await expect(b1.locator('[data-flow-carried]')).toHaveText('지난주에서');
 await pressMore(b1.locator('[data-flow-line="0"]'),'[data-flow-fix]');
 await b1.locator('[data-flow-input]').fill('- 지난주 나-1 진행(수정됨)');await b1.locator('[data-flow-input]').press('Enter');
 await expect(cellLines(b1)).toHaveText(['- 지난주 나-1 진행(수정됨)']);
 await expect(b1.locator('[data-flow-carried]')).toHaveCount(0);
 // 한글 파일: 바탕에 없던 사업영역이 표 맨 아래 내 줄로(담당 = 내 이름), 쓴 줄 그대로.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.summary.map(a=>a.area.join(' '))).toEqual(['사업영역 가','사업영역 나','사업영역 다']);
 expect(report.summary[2].rows.map(r=>[r.progress,r.owner])).toEqual([[['- 다 영역 손 줄'],['가상 담당']]]);
 expect(report.summary[1].rows[0].progress).toEqual(['- 지난주 나-1 진행(수정됨)']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// S52-24 WEEKLY-칸합치기(요청함 11/07 19:03): 사업 목록의 사업영역 이름이 바탕 칸의 세부 과제 이름과 부호·띄어쓰기만 다르면 새 칸을 만들지 않는다
// (한글 파일에도 새 묶음 없음). RECORD-한줄 B-5: 칸 아래 제안·[넣기]·[이미 있음]은 지웠다 — 이번 주 기록이 있어도 제안 줄은 없다. 글은 모두 가짜.
for(const width of [390,1280])test(`[주간 정리] 2. 1) 요약: 부호만 다른 주제 이름은 한 칸 · 제안 줄 없음 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 const tree=[...weeklyTree,{id:'wt',name:'세부 과제·가-1',parent_id:null,status:'active',sort_order:3,metadata:{project_system:'v2'}}];
 f.more.spaces.push({id:'wt',workspace_id:'w',name:'세부 과제·가-1'});
 f.more.progress.push({id:'pt1',project_id:'wt',summary:'주제 칸 수요일 기록',effective_on:'2026-10-07',created_at:'2026-10-07T05:00:00Z'},
  {id:'pt2',project_id:'wa1',summary:'가-1 목요일 기록.',effective_on:'2026-10-09',created_at:'2026-10-09T05:00:00Z'});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_spaces',async r=>{const q=new URL(r.request().url()).searchParams;if(r.request().method()!=='GET'||!/^\*/.test(q.get('select')))return r.fallback();return r.fulfill({json:tree.map(p=>({...p,workspace_id:'w',owner_id:'home-test',created_at:at}))});});
 await openJournal(page,width);await openWeekly(page);
 await openDraft(page);
 await expect(page.locator('#journalRoot [data-weekly-flow-cells="summary"] .weekly-flow-label')).toHaveText(['사업영역 가 › 세부 과제 가-1','사업영역 나 › 세부 과제 나-1']);
 const a1=flowCell(page,'사업영역 가 › 세부 과제 가-1');
 await expect(cellLines(a1)).toHaveText(['- 지난주 가-1 진행']);
 await expect(page.locator('#journalRoot [data-flow-suggest-item], #journalRoot [data-flow-suggest]')).toHaveCount(0);
 // 한글 파일: 새 사업영역 묶음 없이 같은 칸에.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.summary.map(a=>a.area.join(' '))).toEqual(['사업영역 가','사업영역 나']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// PERF-첫로딩 '연 화면 유지'(요청함 11/02 00:13 2)): 다른 탭에 갔다 같은 주의 홈으로 돌아오면 기다림 표시 없이 보던 화면을 바로 보이고
// (입력칸도 바로 쓸 수 있음), 뒤에서 새로 읽은 자료(다른 기기에서 쓴 한 줄)는 읽기가 끝나면 그 칸만 바뀐다.
test('[업무일지] 연 화면 유지: 탭을 갔다 오면 기다림 표시 없이 그대로, 새 자료는 뒤에서 바뀐다 390',async({page})=>{
 const f=await fixture(page,{width:390});await openJournal(page,390);
 await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
 await dayLink(page,0);
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeEnabled();
 const waits=page.locator('#journalRoot [data-wait]');
 await expect.poll(()=>waits.count()).toBe(0);
 await page.locator('.mobile-tabs [data-mobile-schedule-tab]').click();await expect(page.locator('#calendarView')).toBeVisible();
 // 자리를 비운 사이 다른 기기에서 오늘 한 줄을 썼다. 돌아온 뒤의 다시 읽기는 붙잡아 둔다.
 f.rows.push({id:'k6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'다른 기기 한 줄',occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
 let release;const held=new Promise(resolve=>{release=resolve;});
 const rest=u=>u.origin===SB&&u.pathname.startsWith('/rest/v1/'),hold=async r=>{await held;await r.fallback();};
 await page.route(rest,hold);
 await page.locator('.mobile-tabs [data-view="home"]').click();await expect(page.locator('#homeView')).toBeVisible();
 // 읽기가 붙잡혀 있는 동안에도 보던 화면 그대로: 재료·입력칸, 기다림 표시 없음.
 await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
 await expect(page.locator('#journalRoot [data-journal-input]')).toBeEnabled();
 expect(await waits.count()).toBe(0);
 await dayLink(page,0);
 release();
 await dayLink(page,1);
 await expect(itemTexts(page,'activities')).toHaveText(['14:00 가상 기자회견']);
 expect(await waits.count()).toBe(0);
 await page.unroute(rest,hold);
 expect(f.errors).toEqual([]);
});

// FORGET-소식합치기(11/08): 옛 '기억할 통화·텔레그램' 묶음은 업무일지에 없다 — 같은 줄은 잊지 말기 '소식'(tests/app-e2e/forget-one-list.spec.mjs).
// 운영자 작업공간이어도 하루 카드는 그 표를 읽지 않는다.
test('[하루] 기억할 통화·텔레그램 묶음은 없다(잊지 말기 소식으로 옮김), 하루 카드는 그 표를 읽지 않는다',async({page})=>{
 const reads=[];
 const routes=async()=>{
 await page.route(SB+'/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['calls','telegram']}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_journal_memorable_runs',r=>{reads.push('runs');return r.fulfill({json:[]});});
 };
 await fixture(page,{width:1280,beforeLoad:routes});
 await openJournal(page,1280);
 await expect(page.locator('#journalRoot [data-journal-report]')).toBeVisible();
 await expect(group(page,'memorable')).toHaveCount(0);
 await expect(page.locator('#journalRoot')).not.toContainText('기억할 통화');
 expect(reads).toEqual([]);
});

// WEEKLY-입력줄없애기(요청함 11/07 19:23): 홈 [주간 정리]에서는 아래 입력 세 줄(사업영역·날짜 칩 / 업데이트|할 일 / 입력칸)을 그리지 않는다.
// 가리지 않고 상자 자체가 화면에 없다. 폰은 주간 정리 마지막 줄이 하단바(전환 줄·탭) 바로 위까지 오고, [하루]로 돌아오면 쓰던 글 그대로 다시 보인다.
// 주소에 ?mode=week를 단 채로 새로 열어도(NAV-새로고침제자리) 입력줄이 없다.

// S52-25 WEEKLY-조직현황폰 → ORG-기록하나로 O-6: 옛 주 4.는 조직보고 창(읽기 전용) — 조직마다 넣은 줄만(제안 줄·'제안 n개 더'·줄 ⋯ 없음), 표 쓰기 0.
for(const width of [390,1280])test(`WEEKLY-조직현황폰: 옛 주는 조직마다 넣은 줄만, 제안 줄 없음 ${width}`,async({page},info)=>{
 const seed=[
  WL('l1',OA,'2026-10-05','2026-10-06','가상 교섭 상견례'),
  ...['가상 제안 하나','가상 제안 둘','가상 제안 셋','가상 제안 넷'].map((t,i)=>WL('s'+i,OA,'2026-10-05','2026-10-07',t,'suggested',{origin:i?'plain':'ai',sort_order:i+1})),
  WL('k1',OB,'2026-10-05','2026-10-06','가상 지난주 설명회.'),
  WL('p1',OB,'2026-09-28','2026-09-30','가상 지난주 설명회'),WL('p2',OB,'2026-09-28','2026-10-02','가상 지난주 간담회',undefined,{sort_order:1}),
 ];
 const f=await weekLinesFixture(page,{width,seed});
 await openJournal(page,width);await openWeekly(page);
 const a=orgRow(page,OA),b=orgRow(page,OB);
 await expect(a.locator('.wl-text')).toHaveText(['가상 교섭 상견례']);
 await expect(b.locator('.wl-text')).toHaveText(['가상 지난주 설명회.']);
 await expect(orgTable(page).locator('tbody').locator('.wl-line.is-sug,[data-wl-sug-toggle],.row-more,button')).toHaveCount(0);
 await page.screenshot({path:info.outputPath(`weekly-org-phone-${width}.png`),fullPage:true});
 expect(f.db.patches).toEqual([]);expect(f.db.posts).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});

// S52-25 WEEKLY-투쟁사업장참고(요청함 11/07 19:26): '3. 투쟁 사업장 현황'에 들어간 조직은 '4. 산하 조직 현황'의 그 조직 칸이 '- 투쟁 사업장 보고 참고' 한 줄(제안 없음),
// 그 칸에 쓴 줄은 지우지 않고 흐린 접힌 줄 '쓴 줄 n개'. 한글 파일도 그 한 줄. 3장에서 빼면 4장 칸은 원래대로(쓴 줄 그대로). 이름은 모두 합성.
test('WEEKLY-투쟁사업장참고: 3장에 든 조직은 4장에 참고 한 줄(화면·한글 파일), 3장에서 빼면 원래대로 1280',async({page})=>{
 const f=await stageFixture(page,1280,{history:[],team:{sites:[{org:['가상 노동조합'],status:['- 지난주 현황 줄']}],orgs:[{org:['가상 노동조합'],status:['- 조직 칸에 쓴 줄']},{org:['나 지역 모임'],status:['- 나 지역 모임 줄']}]}});
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 await expect(siteNames(page)).toHaveText(['가상 노동조합']);
 const orgs=page.locator('#journalRoot [data-weekly-flow-cells="orgs"]');
 const a=orgs.locator('[data-flow-cell]').filter({has:page.locator('.weekly-flow-label',{hasText:/^가상 노동조합$/})});
 const b=orgs.locator('[data-flow-cell]').filter({has:page.locator('.weekly-flow-label',{hasText:/^나 지역 모임$/})});
 await expect(a.locator('[data-flow-site-ref-line]')).toHaveText('- 투쟁 사업장 보고 참고');
 await expect(a.locator('[data-flow-suggest-item]')).toHaveCount(0);
 // 쓴 줄은 숨기지 않고 접힌 '쓴 줄 1개' 안에 그대로.
 const fold=a.locator('details[data-flow-ref-fold]');
 await expect(fold.locator('summary')).toHaveText('쓴 줄 1개');
 await fold.locator('summary').click();
 await expect(fold.locator('li')).toHaveText(['- 조직 칸에 쓴 줄']);
 // 3장에 없는 조직은 그대로.
 await expect(b.locator('[data-flow-site-ref-line]')).toHaveCount(0);
 await expect(cellLines(b)).toHaveText(['- 나 지역 모임 줄']);
 // 한글 파일: 4. 1)의 그 조직 칸은 참고 한 줄, 다른 조직은 쓴 줄.
 let [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 let {report}=await savedHwpReport(download);
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual(['- 투쟁 사업장 보고 참고']);
 expect(report.orgs.find(o=>o.org.join(' ')==='나 지역 모임').status).toEqual(['- 나 지역 모임 줄']);
 // 3장에서 빼면 4장 칸은 원래 줄(데이터는 그대로였음), 파일도 원래 줄.
 await pressMore(siteCell(page,'가상 노동조합'),'[data-flow-site-hide]');
 await expect(siteNames(page)).toHaveCount(0);
 await expect(a.locator('[data-flow-site-ref-line]')).toHaveCount(0);
 await expect(cellLines(a)).toHaveText(['- 조직 칸에 쓴 줄']);
 [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 ({report}=await savedHwpReport(download));
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual(['- 조직 칸에 쓴 줄']);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// 주별 조직보고 표 쪽(폰): 3장에 든 조직은 4. 칸이 참고 한 줄(옛 주 표의 넣은 줄은 그대로 남고 화면·파일에만 참고 한 줄 — ORG-기록하나로 O-6: 옛 주는 읽기 전용 창).
test('WEEKLY-투쟁사업장참고: 주별 조직보고 표 쪽도 참고 한 줄, 한글 파일 같음 390',async({page})=>{
 const f=await weekLinesFixture(page,{width:390,hwpx:true,team:{sites:[{org:['가상 노동조합'],status:['- 지난주 현황 줄']}]}});
 await openJournal(page,390);await openWeekly(page);await openDraft(page);
 await expect(siteNames(page)).toHaveText(['가상 노동조합']);
 const a=orgRow(page,OA),b=orgRow(page,OB);
 await expect(a.locator('[data-wl-site-ref] .wl-text')).toHaveText('- 투쟁 사업장 보고 참고');
 await expect(a.locator('.wl-line.is-sug,[data-wl-count]')).toHaveCount(0);
 await expect(b.locator('[data-wl-site-ref]')).toHaveCount(0);
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.orgs.find(o=>o.org.join(' ')==='가상 노동조합').status).toEqual(['- 투쟁 사업장 보고 참고']);
 // 표의 줄은 지우거나 고치지 않았다.
 expect(f.db.patches).toEqual([]);expect(f.db.posts).toEqual([]);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// WEEKLY-손잡이왼쪽(요청함 11/08 00:18 "pc버전 주간 정리 위치 바꾸는 버튼 맨 왼쪽"): 주간 정리의 끌어 옮기는 줄은 모두 ⠿가 줄 맨 왼쪽(표는 첫 칸 앞),
// ⋯는 줄 맨 오른쪽 — 2. 1) 요약 줄·3. 투쟁 사업장 칸과 같은 자리. 폰·폴드·PC 세 폭 모두. 가짜 이름·일정만.
for(const width of [390,884,1280])test(`WEEKLY-손잡이왼쪽: 2) 주요 일정·3) 상집 논의 표·요약 줄의 ⠿는 맨 왼쪽, ⋯는 맨 오른쪽 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const hq=hqBox(page),d=discussBox(page);
 for(const [day,title] of [['2026-10-16','가상 공동 점검'],['2026-10-17','가상 현장 순회']]){
  await hq.locator('[data-journal-hq-add]').click();
  const nf=n=>hq.locator('[data-journal-hq-draft]').locator(`[data-journal-hq-field="${n}"]`);
  await nf('day').fill(day);await nf('what').fill(title);await nf('what').press('Enter');
  await expect(hq.locator('[data-journal-hq-draft]')).toHaveCount(0);
 }
 await expect(hq.locator('[data-journal-hq-row]')).toHaveCount(2);
 await d.locator('[data-journal-discuss-add]').click();
 await d.locator('[data-journal-discuss-field="title"]').fill('가상 안건 갑');await d.locator('[data-journal-discuss-field="title"]').press('Enter');
 await expect(d.locator('[data-journal-discuss-row]:not([data-journal-discuss-draft])')).toHaveCount(1);
 const box=l=>l.evaluate(e=>{const r=e.getBoundingClientRect();return {l:r.left,r:r.right,t:r.top,b:r.bottom};});
 // 표 줄: ⠿는 그 줄의 맨 왼쪽(첫 칸 글보다 왼쪽), ⋯는 맨 오른쪽(마지막 칸 글보다 오른쪽), 둘 다 같은 줄 위쪽.
 for(const row of [...await hq.locator('[data-journal-hq-row]').all(),...await d.locator('[data-journal-discuss-row]').all()]){
  const grip=await box(row.locator('[data-reorder-handle]')),more=await box(row.locator('details.row-more > summary'));
  const cells=await row.locator(':scope > :is(th,td):not(.journal-grip-cell):not(.journal-exec-tools)').evaluateAll(els=>els.filter(e=>e.textContent.trim()||e.querySelector('textarea,input')?.value).map(e=>{const t=e.querySelector('textarea,input'),b=t?t.getBoundingClientRect():(()=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();})();return {l:b.left,r:b.right};}));
  await expect(row.locator(':scope > :first-child [data-reorder-handle]')).toHaveCount(1); // 첫 칸이 손잡이 칸
  await expect(row.locator(':scope > :last-child details.row-more')).toHaveCount(1); // 끝 칸이 ⋯
  for(const c of cells){expect(grip.r).toBeLessThanOrEqual(c.l+0.5);expect(more.l).toBeGreaterThanOrEqual(c.r-0.5);}
  const rb=await box(row);expect(grip.l-rb.l).toBeLessThan(12);expect(rb.r-more.r).toBeLessThan(12);
 }
 // 머리줄도 손잡이 칸이 맨 앞(글 없는 칸), 그다음 '일'·'안건'.
 await expect(hq.locator('thead th')).toHaveText(['','일','시간 / 내용 / 장소','']);
 await expect(d.locator('thead th')).toHaveText(['','안건','설명','관련 조직','']);
 // 2. 1) 요약 줄: ⠿ 맨 왼쪽 · ⋯ 맨 오른쪽(원래 자리 그대로).
 const line=flowCell(page,'사업영역 가 › 세부 과제 가-1').locator('[data-flow-line]').first();
 const lg=await box(line.locator('[data-reorder-handle]')),lt=await box(line.locator('.weekly-flow-text')),lm=await box(line.locator('details.row-more > summary'));
 expect(lg.r).toBeLessThanOrEqual(lt.l+0.5);expect(lm.l).toBeGreaterThanOrEqual(lt.r-0.5);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors).toEqual([]);
});
// WEEKLY-조직이름한줄(요청함 11/08 00:19 "조직 명 폰트크기 너무 큼. 한줄로 딱딱나왔으면" + "칸 크기 드래그조절 가능하게"): 4. 산하 조직 현황 조직 이름은
// 3. 투쟁 사업장 현황과 같은 글자 크기·굵기, 한 줄(넘치면 끝 …, 올리면 전체 이름), '· 빈 칸'·⋯ 는 같은 줄 오른쪽 끝, [조직현황] 글도 3장 줄과 같은 크기.
// [조직] 칸 폭은 가장 긴 이름 줄에 맞추고(표 폭 45%까지), 머리 칸 경계를 끌어 바꾸면 서버(view_prefs.col_widths.weekly)에 화면 종류별로 남는다. 가짜 이름만.
const LONG_ORG='나 지역 아주 긴 이름의 가상 산하 조직 모임';
// WEEKLY-화면정돈 ④: PC는 확정 칸이 오른쪽으로 가 4장 칸이 넓어졌다 — 칸 폭(45%)을 넘는 이름은 더 길게.
const LONGER_ORG='나 지역 아주 아주 긴 이름의 가상 산하 조직 연합 모임 본부';
// WEEKLY-제목서식 ②: PC에서 4장이 전체 폭이 되어 [조직] 칸(표 폭 45% 안)이 넓어졌다 — 넘치는 이름 확인은 더 긴 가짜 이름으로.
const LONGEST_ORG=`${LONGER_ORG} 상설 협의 위원회 사무처 지원단 가상 분과`;
for(const width of [390,884,1280])test(`WEEKLY-조직이름한줄: 4장 조직 이름은 3장과 같은 작은 글자 한 줄, 칸 폭 끌기는 서버 저장 ${width}`,async({page})=>{
 const prefs=await installViewPrefsServer(page);
 const f=await weekLinesFixture(page,{width,hwpx:true,team:{sites:[{org:['가상 노동조합'],status:['- 지난주 현황 줄']}]}});
 const longName=width>=1200?LONGEST_ORG:width>=761?LONGER_ORG:LONG_ORG;
 for(const o of f.more.orgs)if(o.id===OB)o.name=longName;
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const a=orgRow(page,OA),b=orgRow(page,OB);
 // ORG-기록하나로 O-6: 옛 주 4.도 조직보고 창(읽기 전용) — 이름 줄은 이름만(⋯·'· 빈 칸' 없음), 줄 없는 조직 칸은 '—'.
 await expect(b.locator('.wl-empty')).toHaveCount(1);
 const siteName=page.locator('#journalRoot [data-weekly-flow-cells="sites"] .weekly-flow-label b').first(); // WEEKLY-제목서식: 둘 다 (1) 단계 모양
 const siteLine=page.locator('#journalRoot [data-weekly-flow-cells="sites"] .weekly-flow-lines > li').first();
 const look=l=>l.evaluate(e=>{const s=getComputedStyle(e);return {size:s.fontSize,weight:s.fontWeight};});
 // ① 글자 눈금: 조직 이름 = 3장 사업장 이름, 조직현황 글 = 3장 줄.
 expect(await look(b.locator('.wl-org'))).toEqual(await look(siteName));
 expect((await look(a.locator('td.wl-c-rows .wl-text').first())).size).toBe((await look(siteLine)).size);
 // ② 한 줄: 이름 줄 안 것은 같은 줄(위아래 겹침), 긴 이름은 끝 …·올리면 전체 이름.
 for(const row of [a,b]){
  const parts=await row.locator('.wl-org-line > *').evaluateAll(els=>els.filter(e=>e.getClientRects().length).map(e=>{const r=e.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right};}));
  const mid=parts.map(p=>(p.t+p.b)/2);expect(Math.max(...mid)-Math.min(...mid)).toBeLessThan(6);
 }
 const name=b.locator('.wl-org');
 await expect(name).toHaveAttribute('title',longName);
 expect(await name.evaluate(e=>getComputedStyle(e).whiteSpace)).toBe('nowrap');
 if(width>=761){ // 표 모양은 4장 칸이 넓을 때(PC·폴드 펼침). WEEKLY-제목서식 ②: 3장·4장이 위아래 한 칸이 되어 폴드 펼침도 4장 칸이 넓다(옛 S52-42는 나란해 좁았음)
  expect(await name.evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true); // 넘치는 이름은 끝 …
  expect(await name.evaluate(e=>getComputedStyle(e).textOverflow)).toBe('ellipsis');
  // ③ 칸 폭: 처음엔 가장 긴 이름 줄에 맞춘 폭(표 폭 45% 안), 짧은 이름 줄은 다 보임.
  const table=orgTable(page).locator('table.wl-weekly');
  const tw=(await table.boundingBox()).width,orgHead=table.locator('thead th.wl-c-org');
  const w0=(await orgHead.boundingBox()).width;expect(w0).toBeLessThanOrEqual(tw*0.45+2);expect(w0).toBeGreaterThan(80);
  expect(await a.locator('.wl-org').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  // ④ 끌기: [조직] 머리 칸 오른쪽 금을 왼쪽으로 40px → 칸이 좁아지고 서버에 화면 종류별로 남음(폴드 _f · PC 꼬리 없음).
  const grip=orgHead.locator('[data-col-grip="org"]');
  await expect(grip).toHaveAttribute('role','separator');
  await grip.scrollIntoViewIfNeeded();
  const g=await grip.boundingBox(),y=g.y+g.height/2,x=g.x+g.width/2;
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x-20,y,{steps:4});await page.mouse.move(x-40,y,{steps:4});await page.mouse.up();
  await expect.poll(async()=>(await orgHead.boundingBox()).width).toBeLessThan(w0-30);
  const key=width>=1200?'org':'org_f';
  await expect.poll(()=>prefs.value?.col_widths?.weekly?.[key]??0).toBeGreaterThan(0);
  expect(Math.abs(prefs.value.col_widths.weekly[key]-(w0-40))).toBeLessThan(6);
  expect(Object.keys(prefs.value.col_widths.weekly)).toEqual([key]);
  // 다른 표(1) 임원 배정·2) 주요 일정·3) 상집 논의·5. 주요 일정)도 같은 손잡이 부품.
  for(const k of ['exec_day','exec_who','hq_day','disc_title','disc_org'])await expect(page.locator(`#journalRoot [data-col-grip="${k}"]`),k).toHaveCount(1);
  // 5. 주요 일정 표는 보고 캘린더가 정해진 때만 있다(이 흉내 서버는 설정 없음) — 표가 있으면 [일] 손잡이도 있다.
  // 5. 주요 일정 표는 머리줄 없는 날짜별 묶음이라 끄는 손잡이가 없다(WEEKLY-일정정돈 A — 날짜 칸 고정 폭).
  await expect(page.locator('#journalRoot [data-col-grip="cal_day"]')).toHaveCount(0);
 }else{
  await expect(orgTable(page).locator('[data-col-grip]')).toBeHidden(); // 폰(좁은 4장 칸)은 머리줄 없음 — 끌기 없음
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// 다시 열면 저장된 폭(PC 값)으로 그린다 — 다른 화면 종류 값은 섞이지 않는다.
test('WEEKLY-조직이름한줄: 저장된 칸 폭(PC)으로 다시 그리고, 1) 임원 배정 [일] 칸도 같은 저장 길 1280',async({page})=>{
 await installViewPrefsServer(page,{col_widths:{weekly:{org:180,org_f:300,hq_day:140}}});
 const f=await weekLinesFixture(page,{width:1280,hwpx:true});
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 const head=orgTable(page).locator('table.wl-weekly thead th.wl-c-org');
 await expect(head).toBeVisible();await expect(page.locator('#journalRoot [data-journal-hq-table]')).toBeVisible();
 await expect.poll(async()=>Math.round((await head.boundingBox()).width)).toBe(180);
 await expect.poll(async()=>Math.round((await page.locator('#journalRoot [data-journal-hq-table] thead th').nth(1).boundingBox()).width)).toBe(140);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// S52-42 WEEKLY-조직현황폰다시(요청함 11/08 04:05 "주간 정리 산하조직 현황이 계속 이상햐"): 4장 칸이 좁으면(폰, 3장·4장이 나란한 폴드 펼침) 조직마다 쌓고
// [조직] 이름 줄도 칸 폭 그대로(PC 칸 폭 — 이름에 맞춘 폭·끌어 정한 폭 — 은 머리줄 있는 넓은 PC 표에서만). 이름은 한 줄, 넘칠 때만 끝 …, ⋯ 는 줄 오른쪽 끝.
// '· 빈 칸'은 정말 빈 조직에만 한 번(아래 '—' 없음). 넣은 줄은 없어도 제안 줄이 있으면 '빈 칸'을 띄우지 않는다. 저장된 폭이 있어도 폰은 화면 폭. 가짜 이름만.
for(const width of [412,884,1440])test(`WEEKLY-조직현황폰다시: 폰은 조직 이름 줄 = 소식 줄 폭, 빈 조직은 '—' 한 번 ${width}`,async({page},info)=>{
 await installViewPrefsServer(page,{col_widths:{weekly:{org:180,org_f:290,org_p:290}}});
 // ORG-기록하나로 O-6: 옛 주 4.는 조직보고 창(읽기 전용) — 넣은 줄만 보이고(제안 줄 없음), 줄 없는 조직 칸은 '—' 한 번.
 const seed=[WL('s1',OA,'2026-10-05','2026-10-06','가상 넣은 줄 하나'),WL('s2',OA,'2026-10-05','2026-10-07','가상 넣은 줄 둘','in',{sort_order:1})];
 const f=await weekLinesFixture(page,{width,seed});
 for(const o of f.more.orgs)if(o.id===OB)o.name=LONG_ORG;
 await openJournal(page,width);await openWeekly(page);
 const a=orgRow(page,OA),b=orgRow(page,OB);
 await expect(a.locator('.wl-line')).toHaveCount(2);
 await expect(b.locator('.wl-line')).toHaveCount(0);await expect(b.locator('.wl-empty')).toHaveCount(1);
 // 자리는 다시 그리기가 끝난 뒤 한 번에 잰다(조직 칸 두 줄·소식 줄).
 const geo=()=>orgTable(page).evaluate((t,[oa,ob])=>{const r=s=>{const e=t.querySelector(s);if(!e)return null;const b=e.getBoundingClientRect();return {l:b.left,r:b.right,w:b.width};};
  const A=`[data-wl-org-row="${oa}"]`,B=`[data-wl-org-row="${ob}"]`;
  return {line:r(`${A} .wl-org-line`),lineB:r(`${B} .wl-org-line`),cell:r(`${A} td.wl-c-rows`),sug:r(`${A} .wl-line`),head:r('thead th.wl-c-org')};},[OA,OB]);
 if(width<761){
  // 폰(4장 칸이 좁음): 표 대신 쌓기. WEEKLY-제목서식 ②: 폴드 펼침은 3장·4장이 위아래 한 칸이라 4장 칸이 넓어 표(아래). 이름 줄 = 소식 줄 폭·같은 들여쓰기(저장된 290px·이름 맞춤 폭에 갇히지 않음).
  await expect.poll(async()=>{const g=await geo();return g.line&&g.cell&&g.sug&&g.line.w>0?Math.max(Math.abs(g.line.w-g.cell.w),Math.abs(g.line.l-g.sug.l),Math.abs(g.lineB.w-g.cell.w)):99;}).toBeLessThan(4);
  // 긴 이름도 화면 폭 안에 들면 … 없음(넘칠 때만 …).
  for(const row of [a,b])expect(await row.locator('.wl-org').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
 }else{
  // PC·폴드 펼침: 표 그대로 — [조직] 칸은 그 화면 종류에 저장된 폭(PC 180·폴드 290), 오른쪽 [조직현황] 칸은 따로.
  await expect.poll(async()=>Math.round((await geo()).head?.w??0)).toBe(width>=1200?180:290);
  await expect.poll(async()=>{const g=await geo();return g.cell&&g.line&&g.cell.w>0?g.cell.l-g.line.r:-1;}).toBeGreaterThan(0);
 }
 await page.screenshot({path:info.outputPath(`weekly-org-again-${width}.png`),fullPage:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// S53-1 WEEKLY-고침표시빼기(요청함 11/08 08:45): 고친 주요 일정 줄에 '고침' 꼬리표가 없다(폰·폴드·PC). 고친 값은 그대로 보이고,
// 원래 값은 줄 ⋯ [원래 값 보기](표 아래 한 줄)·[이번 주만 되돌리기]. 가짜 일정·가짜 이름만.
for(const width of [390,884,1280])test(`WEEKLY-수정표시빼기: 수정한 주요 일정 줄에 '수정' 없음·⋯ [원래 값 보기]·[이번 주만 되돌리기] ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const cal=weekly(page,'calendar'),week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await editSchedule(page,'가상 다음 주 회의');
 // 폰에서 두 줄로 넘어가는 긴 제목으로 고친다.
 const long='가상 점검 회의 — 하반기 교섭 준비와 현장 순회 일정 함께 정리';
 await schedField(page,'title').fill(long);
 await saveSchedule(page);
 await expect.poll(()=>week()?.draft?.titles,{timeout:15000}).toEqual([{event:'c:next',title:long,place:'가상 회의실'}]);
 const row=cal.locator('tbody tr').filter({hasText:long});
 await expect(row).toHaveAttribute('data-journal-schedule-edited','');
 await expect.poll(()=>schedText(row.locator('.journal-weekly-what'))).toEqual([`10:30 / ${long} / 가상 회의실`]);
 // '고침' 글자·꼬리표가 표 어디에도 없다.
 await expect(cal.locator('table')).not.toContainText('수정됨');
 await expect(row.locator('.journal-exec-carried')).toHaveCount(0);
 // ⋯ : [고치기] · [원래 값 보기] · [이번 주만 되돌리기] · [빼기].
 const more=row.locator('details.row-more');
 await more.locator('summary').click();
 await expect(more.locator('.row-more-menu > button')).toHaveText(['수정','일정 열기','원래 값 보기','이번 주만 되돌리기','빼기']);
 await more.locator('[data-journal-schedule-peek]').click();
 await expect(cal.locator('[data-journal-schedule-status]')).toHaveText('원래: 가상 다음 주 회의 / 가상 회의실');
 // 보기만 하고 저장 값은 그대로.
 expect(week().draft.titles).toEqual([{event:'c:next',title:long,place:'가상 회의실'}]);
 await expect.poll(()=>schedText(row.locator('.journal-weekly-what'))).toEqual([`10:30 / ${long} / 가상 회의실`]);
 // [이번 주만 되돌리기] → 원래 제목 줄, 그 줄 ⋯ 에는 다시 [고치기]·[빼기]만.
 await pressMore(row,'[data-journal-schedule-origin]');
 const back=cal.locator('tbody tr').filter({hasText:'가상 다음 주 회의'});
 await expect(back).toHaveCount(1,{timeout:15000});
 await expect.poll(()=>week().draft.titles,{timeout:15000}).toEqual([{event:'c:next',title:'가상 다음 주 회의',place:'가상 회의실'}]);
 await back.locator('details.row-more summary').click();
 await expect(back.locator('.row-more-menu > button')).toHaveText(['수정','일정 열기','빼기']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// S52-31 WEEKLY-주요일정제자리고치기(요청함 11/08 00:19): '원래: …'·'기억' 표시는 고치기 칸 위, [이번 주만 되돌리기]는 그 줄 ⋯ 작은 메뉴,
// [제목 다듬기]는 5. 주요 일정 제목 줄 오른쪽(+ 추가 옆) 작은 글자 버튼. 가짜 일정·가짜 이름만.
for(const width of [390,884,1280])test(`WEEKLY-주요일정제자리고치기: 줄 ⋯ [이번 주만 되돌리기]·제목 줄 [제목 다듬기]·[일] 칸 폭 손잡이 ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width,memory:[{key:'가상다음주회의',origin:'가상 다음 주 회의',title:'가상 점검 회의',saved:'2026-10-01'}]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const cal=weekly(page,'calendar');
 const next=cal.locator('tbody tr').filter({hasText:'가상 점검 회의'});
 await expect(next.locator('.journal-weekly-what')).toContainText('가상 점검 회의');
 // 제목 줄: [제목 다듬기] · [+ 추가]가 제목과 같은 줄 오른쪽, 작은 글자 버튼(32px 이하).
 const head=await cal.locator(':scope > h5').boundingBox(),ai=cal.locator('[data-journal-schedule-ai]'),add=cal.locator('[data-journal-hand-add="calendar"]');
 const ab=await ai.boundingBox(),db=await add.boundingBox();
 expect(headLine(head,ab)).toBe(true);expect(Math.abs(ab.y-db.y)).toBeLessThan(2); // 같은 줄이거나(넓을 때) 머리 바로 아래 줄(좁을 때, WEEKLY-일정정돈 A)
 expect(ab.x+ab.width).toBeLessThanOrEqual(db.x+1);expect(ab.height).toBeLessThanOrEqual(32);
 await expect(ai).toHaveText('제목 다듬기');await expect(ai).toHaveAttribute('aria-label','5. 주요 일정 제목 다듬기');
 // 기억한 이름으로 바뀐 줄 ⋯ : [고치기] · [이번 주만 되돌리기] · [빼기].
 const more=next.locator('details.row-more');
 await more.locator('summary').click();
 await expect(more.locator('.row-more-menu > button')).toHaveText(['수정','일정 열기','이번 주만 되돌리기','빼기']);
 await more.locator('[data-journal-schedule-origin]').click();
 await expect(cal.locator('tbody tr').filter({hasText:'가상 다음 주 회의'})).toHaveCount(1,{timeout:15000});
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.titles,{timeout:15000}).toEqual([{event:'c:next',title:'가상 다음 주 회의',place:'가상 회의실'}]);
 // 원래대로 된 줄 ⋯ 에는 그 메뉴가 없다(고친 값이 있음).
 const back=cal.locator('tbody tr').filter({hasText:'가상 다음 주 회의'}).locator('details.row-more');
 await back.locator('summary').click();
 await expect(back.locator('.row-more-menu > button')).toHaveText(['수정','일정 열기','빼기']);
 await back.locator('summary').click();
 // [제목 다듬기]: 누르면 표 아래 한 줄로 진행·결과(칸 고치기 덩어리 없이).
 await ai.click();
 await expect(cal.locator('[data-journal-schedule-status]')).not.toBeEmpty({timeout:15000});
 await expect(page.locator('#journalRoot [data-hwpx-part="schedule"],#journalRoot [data-hwpx-titles]')).toHaveCount(0);
 // 칸 폭 끌기 손잡이 없음(WEEKLY-일정정돈 A: 머리줄 없는 날짜별 묶음, 날짜 칸 고정 폭).
 await expect(cal.locator('[data-col-grip="cal_day"]')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(f.profile.patches).toEqual([]);
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// OPS-빠진일2차 4(S59-22, 사용자 11/11 14:55 "제안대로 전부"): [주간 정리] AI 초안 안내 줄의 [AI 초안 다시 쓰기]는 [초안 다시 쓰기].
// 안내 글자 'AI 초안: …'(AI가 쓴 글임을 알림)은 그대로. KPTU_SHOTS=1이면 docs/design/screens/s59-22/에 PC 1280·폰 412 사진을 남긴다(가짜 자료만).
for(const [width,label] of [[1280,'pc-1280'],[412,'phone-412']])test(`[주간 정리] AI 초안 안내 줄: [초안 다시 쓰기] 단추 없음 ${label}`,async({page})=>{
 const weekReport={summary:[
  {area:['사업영역 가'],rows:[{task:['세부 과제 가-1'],progress:['- 지난주 가-1 진행'],owner:['가상 담당']}]},
 ],orgs:[{org:['가상 노동조합'],status:['- 지난주 조직 소식']}]};
 await hwpxFixture(page,{width,files:{'doc-week':weekReport},personal:[{id:'doc-week',title:'가상 이번 주 개인 확정본',file_name:'doc-week.hwpx',document_date:'2026-10-12',created_at:'2026-10-09T08:00:00Z'}]});
 await page.route(SB+'/functions/v1/ai-assist',async r=>{
  const body=r.request().postDataJSON();if(body.kind==='work_scope')return r.fallback();
  if(body.kind==='weekly_draft')return r.fulfill({json:{ok:true,kind:'weekly_draft',week_start:body.week_start,mode:body.mode,learned:{weeks:1,rules:2},
   cells:body.cells.map(c=>({ref:c.ref,lines:c.where.includes('가-1')?['- 지난주 가-1 진행','- 가-1 목요일 기록']:c.lines}))}});
  return r.fulfill({status:500,json:{}});
 });
 await openJournal(page,width);await openWeekly(page);
 const note=hwpx(page).locator('[data-hwpx-ai-draft]');
 await expect(note).toContainText('AI 초안: 지난 1주 수정 기록·규칙 2줄을 보고');
 // WEEKLY-아래칸파일만: [초안 다시 쓰기](⋯ 안)는 없앴다 — 안내 줄에도 단추 없음(초안은 화면에 들어갈 때 손대지 않은 칸만 저절로).
 await expect(note.getByRole('button')).toHaveCount(0);
 await expect(page.locator('#journalRoot [data-hwpx-ai-again],#journalRoot details[data-hwpx-more]')).toHaveCount(0);
 await expect(page.locator('#journalRoot').getByRole('button',{name:/초안 다시 쓰기/})).toHaveCount(0);
 await note.scrollIntoViewIfNeeded();
 if(process.env.KPTU_SHOTS==='1'){await page.waitForTimeout(250);await page.screenshot({path:`docs/design/screens/s59-22/${label}-weekly-draft-again-button.png`})}
});

// UX-올림보기그자료(S64-12, 요청함 11/17 09:13·10:16): [주간보고 초안 받기](개인본 저장) 뒤 하단 한 줄 '1개 올림 [보기]'는 홈 하루가 아니라
// 자료실에서 방금 저장한 그 자료를 연다(자료 id는 서버 답에서). 이름·조직은 모두 합성.
test('[주간 정리] 초안 받기 뒤 하단 한 줄 [보기] = 자료실에서 그 자료',async({page})=>{
 const f=await hwpxFixture(page,{width:412});
 const saved={id:'doc-new',workspace_id:'w',project_id:null,organization_id:null,meeting_id:null,title:'주간보고 20261012 가상담당',category:'주간보고 개인본',source:null,document_date:'2026-10-12',
  description:null,tags:[],file_id:'drive-new',file_name:'주간보고_20261012_가상담당.hwp',mime_type:'application/x-hwp',file_size:2048,drive_url:'https://drive.google.com/file/d/drive-new/view',
  created_at:'2026-10-12T01:00:00Z',updated_at:'2026-10-12T01:00:00Z',field_origin:{},classification_note:null,extracted_text:null,extraction_status:'ready',previous_files:[],reclassify_needed:false};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_documents',r=>{const q=new URL(r.request().url()).searchParams;if(r.request().method()!=='GET'||q.has('category'))return r.fallback();return r.fulfill({json:f.sent.library.length&&(!q.get('id')||q.get('id')==='eq.doc-new')?[saved]:[]});});
 await openJournal(page,412);await openWeekly(page);
 await openDraft(page);
 await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 await expect.poll(()=>f.sent.library.length).toBe(1);
 const dock=page.locator('#uploadDock:not([hidden])');
 await expect(dock.locator('.up-dock-text')).toHaveText('1개 올림');
 await dock.getByRole('button',{name:'올린 화면 보기'}).click();
 await expect(page.locator('#libraryView')).toBeVisible();
 await expect(page.locator('#homeView')).toBeHidden();
 await expect(page.locator('#documentList [data-lu-document="doc-new"]')).toBeVisible();
 expect(f.errors).toEqual([]);
});

// WEEKLY-일정정돈(사용자 11/29 06:52·07:02, docs/design/approved/weekly-tidy.md ⑤): 5. 주요 일정 목록은 날짜별 묶음(같은 날 일정 둘이 날짜 하나 아래)·흐린 작은 날짜·
// 장소는 내용 아래 둘째 줄('/' 없음)·'기억'은 내용 줄 끝·굵은 글자 없음. 줄 수정 칸(A안)은 그 일정 자리에 작게 — 칸 이름 줄 없음·빈 칸 자리표시·굵기 400 이하·
// [저장] 28px·누르는 범위 44px·저장/취소·새로고침 뒤 유지, 한글 파일 일정 줄은 '시간 / 내용 / 장소' 한 줄 그대로. 이름·글은 모두 합성.
for(const [width,height] of [[412,900],[884,1000],[1280,900]])test(`WEEKLY-일정정돈: 5. 주요 일정 날짜별 묶음·장소 둘째 줄 · 수정 칸은 그 자리에 작게 ${width}`,async({page},info)=>{
 await page.addInitScript(()=>{window.__schedHead=0;new MutationObserver(()=>{if(document.querySelector('table.journal-weekly-schedule thead'))window.__schedHead++;}).observe(document,{childList:true,subtree:true});});
 const f=await memoryFixture(page,{width,height,memory:[{key:'가상다음주회의',origin:'가상 다음 주 회의',title:'가상 점검 회의',saved:'2026-10-01'}],events:[
  {id:'next',title:'가상 다음 주 회의',location:'가상 회의실',start:'2026-10-13T10:30:00+09:00',end:'2026-10-13T11:30:00+09:00',calendarId:'c'},
  {id:'pm',title:'가상 둘째 일정',start:'2026-10-13T14:00:00+09:00',end:'2026-10-13T15:00:00+09:00',calendarId:'c'},
  {id:'camp',title:'가상 수련회',allDay:true,start:'2026-10-14',end:'2026-10-16',calendarId:'c'},
 ]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const cal=weekly(page,'calendar'),week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 const day=cal.locator('tr[data-journal-schedule-day="2026-10-13"]');
 await expect(day).toHaveCount(2);
 // A. 같은 날 일정 둘이 한 날짜 아래: 날짜 글자는 한 번, 둘째 줄에는 날짜 칸이 없다.
 await expect(day.locator('th')).toHaveText(['10.13.(화)']);
 expect(await cal.locator('tbody').evaluate(b=>(b.textContent.match(/10\.13\.\(화\)/g)??[]).length)).toBe(1);
 await expect.poll(()=>schedText(day.locator('.journal-weekly-what'))).toEqual(['10:30 / 가상 점검 회의 기억 / 가상 회의실','14:00 / 가상 둘째 일정']);
 await expect.poll(()=>schedText(cal.locator('tr').filter({hasText:'가상 수련회'}).locator('.journal-weekly-what'))).toEqual(['종일 / 가상 수련회']);
 const look=await cal.locator('tbody').evaluate(b=>{
  const cs=e=>getComputedStyle(e),r=e=>e.getBoundingClientRect();
  const th=b.querySelector('th'),first=b.querySelector('tr .journal-weekly-what'),title=first.querySelector('.journal-sched-title'),place=first.querySelector('.journal-sched-place'),tag=title.querySelector('[data-journal-schedule-memory]');
  const second=b.querySelectorAll('tr[data-journal-schedule-day="2026-10-13"]')[1];
  const firstLine=title.getClientRects()[0];
  return {thColor:cs(th).color,titleColor:cs(title).color,thSize:parseFloat(cs(th).fontSize),titleSize:parseFloat(cs(title).fontSize),
   thRight:r(th).right,secondLeft:r(second.querySelector('.journal-weekly-what')).left,
   placeBelow:r(place).top>=firstLine.bottom-1,tagSameLine:Math.abs(r(tag).top-firstLine.top)<8&&!!title.contains(tag),
   slash:[...b.querySelectorAll('.journal-weekly-what')].some(n=>n.textContent.includes('/')),
   secondPlace:second.querySelectorAll('.journal-sched-place').length,
   bold:[...b.querySelectorAll('th, td, td *')].filter(e=>e.getClientRects().length&&!e.closest('.row-more')&&+cs(e).fontWeight>400).map(e=>e.tagName+'.'+e.className+':'+cs(e).fontWeight).join('|'),
   gap:r(second).top-r(b.querySelector('tr')).bottom};
 });
 expect(look.thColor).not.toBe(look.titleColor);          // 날짜 칸 흐린 색
 expect(look.thSize).toBeLessThan(look.titleSize);        // 날짜 칸 작은 글자
 expect(look.secondLeft).toBeGreaterThanOrEqual(look.thRight-1); // 둘째 일정도 날짜 칸 오른쪽(날짜 아래로 떨어지지 않음)
 expect(look.placeBelow).toBe(true);                      // 장소는 내용 아래 둘째 줄
 expect(look.tagSameLine).toBe(true);                     // '기억'은 내용 줄 끝
 expect(look.slash).toBe(false);                          // '/' 없음
 expect(look.secondPlace).toBe(0);                        // 장소 없으면 둘째 줄 없음
 expect(look.bold).toBe('');                               // 굵은 글자 없음(⋮ 점 그림은 글자가 아님)
 expect(Math.abs(look.gap)).toBeLessThanOrEqual(1);       // 같은 날 일정 사이 따로 띄운 여백 없음
 await expect(cal.locator('thead')).toHaveCount(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await cal.scrollIntoViewIfNeeded();
 await page.screenshot({path:info.outputPath(`weekly-schedule-list-${width}.png`)});
 // B. 줄 수정 칸: 그 일정 자리(top 차이 4px 이하).
 const pm=day.filter({hasText:'가상 둘째 일정'});
 await pm.evaluate(e=>e.scrollIntoView({block:'center'}));
 const top0=await pm.evaluate(e=>e.getBoundingClientRect().top);
 await pressMore(pm,'[data-journal-schedule-fix]');
 const form=schedForm(page);await expect(form).toBeVisible();
 await page.waitForTimeout(300);
 const top1=await page.locator('[data-journal-schedule-edit-row]').evaluate(e=>e.getBoundingClientRect().top);
 expect(Math.abs(top1-top0)).toBeLessThanOrEqual(4);
 const box=await form.evaluate(f=>{
  const cs=e=>getComputedStyle(e),r=e=>e.getBoundingClientRect();
  const hit=(el,dy)=>{const b=r(el),x=b.left+b.width/2,y=b.top+b.height/2+dy,t=document.elementFromPoint(x,y);return !!t&&(t===el||el.contains(t)||t.contains(el)||t===el.closest('label'));};
  const save=f.querySelector('[data-journal-sched-save]'),cancel=f.querySelector('[data-journal-sched-cancel]'),allDay=f.querySelector('[data-time-all-day-toggle]'),place=f.querySelector('[data-journal-sched-field="place"]');
  return {weights:[...f.querySelectorAll('*')].filter(e=>e.getClientRects().length&&!e.matches('[data-journal-sched-save]')&&+cs(e).fontWeight>400).map(e=>e.tagName+'.'+e.className+':'+cs(e).fontWeight).join('|'),
   saveH:r(save).height,cancelBorder:parseFloat(cs(cancel).borderTopWidth),cancelBg:cs(cancel).backgroundColor,
   hits:[save,cancel,allDay].map(b=>hit(b,-20)&&hit(b,20)),placeHit:hit(place,-20)&&Math.round(r(place.closest('label')).height)>=44,
   placeValue:place.value,placeHolder:place.placeholder,
   rows:[...new Set(['day','time'].map(n=>Math.round(r(f.querySelector(`[data-journal-sched-field="${n}"]`)).top)))].length,
   whereRows:[...new Set(['place','who'].map(n=>Math.round(r(f.querySelector(`[data-journal-sched-field="${n}"]`)).top)))].length,
   placeBelowTitle:r(f.querySelector('[data-journal-sched-field="place"]')).top>=r(f.querySelector('[data-journal-sched-field="title"]')).bottom-1,
   titleBelow:r(f.querySelector('[data-journal-sched-field="title"]')).top>r(f.querySelector('[data-journal-sched-field="day"]')).bottom,
   actionsBelow:r(save).top>r(f.querySelector('[data-journal-sched-field="who"]')).bottom,
   origin:f.querySelector('[data-hwpx-origin]')?.textContent??'',originRight:r(f.querySelector('.journal-row-edit-note')).right<=r(cancel).left+1};
 });
 expect(box.weights).toBe('');                             // 굵은 글자 없음([저장]은 창 아래 단추 가족 공용 글자)
 // 상자 틀은 조직 기록 줄 수정 상자와 한 부품(base-ui.css .row-edit-box): 1px 강조 테두리.
 await expect(form).toHaveClass(/\brow-edit-box\b/);await expect(form).toHaveCSS('border-top-width','1px');
 expect(Math.abs(box.saveH-28)).toBeLessThanOrEqual(0.5); // [저장] 28px
 expect(box.cancelBorder).toBe(0);expect(box.cancelBg).toMatch(/rgba\(0, 0, 0, 0\)|transparent/); // [취소] 테두리 없는 글자
 expect(box.hits).toEqual([true,true,true]);              // 누르는 범위 44px(저장·취소·종일)
 expect(box.placeHit).toBe(true);                         // 칸도 누르는 상자 44px(칸 위아래로 넓힘 — 아래 칸과 닿는 곳은 아래 칸 차지)
 expect(box.placeValue).toBe('');expect(box.placeHolder).toBe('장소'); // 빈 칸 흐린 자리표시
 expect(box.rows).toBe(1);                                // 1줄: 날짜·시간·종일(WEEKLY-일정수정순서)
 expect(box.whereRows).toBe(1);expect(box.placeBelowTitle).toBe(true); // 3줄: 장소·참석(내용 아래)
 expect(box.titleBelow).toBe(true);expect(box.actionsBelow).toBe(true);
 expect(box.origin).toBe('원래: 가상 둘째 일정');expect(box.originRight).toBe(true);
 await expect(form.locator('.save-row > button')).toHaveText(['취소','저장']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:info.outputPath(`weekly-schedule-edit-${width}.png`)});
 // [취소]는 쓰지 않고 닫는다.
 await schedField(page,'place').fill('가상 쓰지 않을 곳');
 await form.locator('[data-journal-sched-cancel]').click();await expect(form).toHaveCount(0);
 expect(week()?.draft?.titles??[]).toEqual([]);
 // [저장] → 서버 임시저장, 그 줄 둘째 줄에 장소.
 await pressMore(day.filter({hasText:'가상 둘째 일정'}),'[data-journal-schedule-fix]');
 await schedField(page,'place').fill('가상 별관');
 await saveSchedule(page);
 await expect.poll(()=>week()?.draft?.titles,{timeout:15000}).toEqual([{event:'c:pm',title:'가상 둘째 일정',place:'가상 별관'}]);
 await expect.poll(()=>schedText(day.locator('.journal-weekly-what'))).toEqual(['10:30 / 가상 점검 회의 기억 / 가상 회의실','14:00 / 가상 둘째 일정 / 가상 별관']);
 // 한글 파일 일정 줄은 '시간 / 내용 / 장소' 한 줄 그대로.
 const [download]=await Promise.all([page.waitForEvent('download'),draftGet(page)]);
 const {report}=await savedHwpReport(download);
 expect(report.calendar.find(d=>d.day==='10.13.(화)').items.map(i=>i.what)).toEqual(['10:30 / 가상 점검 회의 / 가상 회의실','14:00 / 가상 둘째 일정 / 가상 별관']);
 // [주간보고 초안 받기]로 판이 정해지면 고친 장소를 묻지 않고 일정 기억에 쓴다(journal-hwpx.js rememberNow — 기다리지 않는 쓰기).
 // 그 쓰기가 끝난 뒤 새로고침한다: 전에는 새로고침과 쓰기가 경합해, 쓰기가 먼저 끝난 실행만 '기억' 표시가 붙어 간헐 실패했다(#3824).
 await expect.poll(()=>f.profile.patches.length,{timeout:15000}).toBe(1);
 expect(f.profile.memory.find(e=>e.key==='가상둘째일정')).toMatchObject({origin:'가상 둘째 일정',title:'가상 둘째 일정',place:'가상 별관'});
 // 새로고침 뒤에도 그대로. 이번 주 고친 값이 기억과 같으면 '기억' 표시가 남는다(journal-weekly.js withTitleEdits).
 await page.reload();
 await expect(page.locator('#journalRoot [data-journal-weekly-root]')).toBeVisible({timeout:20000});
 await expect.poll(()=>schedText(weekly(page,'calendar').locator('tr[data-journal-schedule-day="2026-10-13"] .journal-weekly-what')),{timeout:20000}).toEqual(['10:30 / 가상 점검 회의 기억 / 가상 회의실','14:00 / 가상 둘째 일정 기억 / 가상 별관']);
 expect(f.profile.patches).toHaveLength(1); // 새로고침해도 기억을 다시 쓰지 않는다
 // 화면을 여는 동안 옛 머리줄(일 | 시간/내용/장소 | 참석자)을 먼저 그렸다 바꾸지 않는다.
 expect(await page.evaluate(()=>window.__schedHead)).toBe(0);
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// WEEKLY-일정수정한줄(사용자 11/29 11:32~11:33 "나" + "칸이 글자가 늘어나면 반응형으로 늘어나", weekly-tidy.md ⑤ B2): 5. 주요 일정 줄 수정 칸 1줄은
// 폰 412에서도 한 줄([날짜(폰은 요일 없이)] [시간] 종일 [장소] [참석]) — 칸은 처음엔 자리표시 폭만큼 작게, 글만큼 옆으로 늘고, 한 줄에 다 안 들어가면
// 그 칸부터 아래 줄로(가로 넘침·글자 잘림 없음), 지우면 다시 한 줄. 누르는 범위 44px. PC 1280도 같은 규칙. 이름·글은 모두 합성.
for(const [width,height] of [[412,900],[1280,900]])test(`WEEKLY-일정수정한줄: 주요 일정 수정 칸 한 줄 · 글자 따라 늘어나는 칸 ${width}`,async({page},info)=>{
 const f=await memoryFixture(page,{width,height,events:[
  {id:'pm',title:'가상 둘째 일정',start:'2026-10-13T14:00:00+09:00',end:'2026-10-13T15:00:00+09:00',calendarId:'c'},
 ]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const day=weekly(page,'calendar').locator('tr[data-journal-schedule-day="2026-10-13"]');
 await expect(day).toHaveCount(1);
 await day.evaluate(e=>e.scrollIntoView({block:'center'}));
 await pressMore(day,'[data-journal-schedule-fix]');
 const form=schedForm(page);await expect(form).toBeVisible();
 await schedField(page,'who').fill('');await schedField(page,'place').fill('');
 const look=()=>form.evaluate(f=>{
  const r=e=>e.getBoundingClientRect(),q=n=>f.querySelector(`[data-journal-sched-field="${n}"]`);
  const hit=(el,dy)=>{const b=r(el),x=b.left+Math.min(b.width/2,8),y=b.top+b.height/2+dy,t=document.elementFromPoint(x,y);return !!t&&(t===el||el.contains(t)||t.contains(el)||t===el.closest('label'));};
  // WEEKLY-일정수정순서(⑤ B3): 1줄 날짜·시간·종일, 2줄 내용, 3줄 장소·참석 — 줄마다 한 줄인지 본다.
  const cells=[q('day').closest('.date-field'),q('time'),f.querySelector('[data-time-all-day-toggle]')],where=[q('place'),q('who')];
  const mids=list=>list.map(e=>Math.round(r(e).top+r(e).height/2)),mid=mids(cells),wmid=mids(where),place=q('place'),fr=r(f);
  return {mid:[...mid,...wmid],oneLine:Math.max(...mid)-Math.min(...mid)<=2&&Math.max(...wmid)-Math.min(...wmid)<=2&&r(place).top>=r(q('title')).bottom-1,
   whoTop:r(q('who')).top,
   dateText:getComputedStyle(q('day').closest('.date-field'),'::after').content,
   placeW:r(place).width,placeTop:r(place).top,dayTop:r(q('day')).top,
   placeInside:r(place).left>=fr.left-0.5&&r(place).right<=fr.right+0.5,
   placeClip:place.scrollWidth>place.clientWidth+1||place.scrollHeight>place.clientHeight+1,
   hits:[q('time'),place,q('who')].map(e=>hit(e,-20)&&Math.round(r(e.closest('label')).height)>=44), // 위로 20px까지 그 칸(아래쪽은 아래 칸 차지 — 위 시험과 같음)
   pageWide:document.documentElement.scrollWidth>innerWidth};
 });
 // 1) 빈 칸: 한 줄, 폰은 날짜 칸에 요일 없음(PC는 요일 그대로).
 const empty=await look();
 const widths=await form.evaluate(f=>[f,...f.querySelectorAll('.journal-row-edit-line > *, .journal-row-edit-line .time-cell > *')].map(e=>(e.dataset.journalSchedField||e.className.split(' ').pop())+':'+Math.round(e.getBoundingClientRect().width)).join(' ')); // 실패 때 원인 보기용(칸별 폭)
 await form.locator('xpath=ancestor::tr[1]').screenshot({path:info.outputPath(`weekly-schedule-edit-oneline-form-${width}.png`)});
 expect(empty.oneLine,`줄 가운데 ${empty.mid} · 폭 ${widths}`).toBe(true);
 if(width<=760)expect(empty.dateText).toBe('"10.13."');else expect(empty.dateText).toContain('(화)');
 expect(empty.hits).toEqual([true,true,true]);             // 누르는 범위 44px(보이는 칸은 작아도)
 expect(empty.pageWide).toBe(false);
 await page.screenshot({path:info.outputPath(`weekly-schedule-edit-oneline-empty-${width}.png`)});
 // 2) 짧은 장소: 그대로 한 줄, 칸은 글만큼 넓어짐.
 await schedField(page,'place').fill('가상 별관');
 const short=await look();
 expect(short.oneLine,`줄 가운데 ${short.mid}`).toBe(true);
 expect(short.placeW).toBeGreaterThan(empty.placeW+4);
 expect(short.placeClip).toBe(false);
 // 3) 긴 장소: 칸이 더 넓어지고, 한 줄에 다 안 들어가면 장소 칸부터 아래 줄로. 상자 밖으로 나가거나 글이 잘리지 않음.
 await schedField(page,'place').pressSequentially('가상 아주 긴 장소 이름 둘째 별관 삼층 큰 회의실');
 const long=await look();
 expect(long.placeW).toBeGreaterThan(short.placeW+20);
 if(width<=760)expect(long.whoTop).toBeGreaterThan(long.placeTop+10); // 한 줄에 다 안 들어가면 참석 칸이 아래 줄로
 expect(long.placeInside).toBe(true);expect(long.placeClip).toBe(false);expect(long.pageWide).toBe(false);
 await page.screenshot({path:info.outputPath(`weekly-schedule-edit-oneline-long-${width}.png`)});
 // 4) 지우면 다시 작게 · 한 줄.
 await schedField(page,'place').fill('');
 const back=await look();
 expect(back.oneLine,`줄 가운데 ${back.mid}`).toBe(true);
 expect(Math.abs(back.placeW-empty.placeW)).toBeLessThanOrEqual(1);
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// WEEKLY-일정수정순서(사용자 11/29 18:09 "내용을 두번째줄, 장소 참석자를 세번째 줄로", weekly-tidy.md ⑤ B3): 줄 수정 칸은
// 1줄 [날짜]·[시간]·종일 / 2줄 [내용] / 3줄 [장소]·[참석] / 4줄 '원래: …'·[취소][저장]. 마디 순서 = 보이는 순서 = Tab 순서. 폰 412·PC 1280. 이름·글은 모두 합성.
for(const [width,height] of [[412,900],[1280,900]])test(`WEEKLY-일정수정순서: 주요 일정 수정 칸 내용 둘째 줄 · 장소·참석 셋째 줄 · Tab 순서 ${width}`,async({page},info)=>{
 const f=await memoryFixture(page,{width,height,events:[
  {id:'pm',title:'가상 둘째 일정',location:'가상 회의실',start:'2026-10-13T14:00:00+09:00',end:'2026-10-13T15:00:00+09:00',calendarId:'c'},
 ]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const day=weekly(page,'calendar').locator('tr[data-journal-schedule-day="2026-10-13"]');
 await expect(day).toHaveCount(1);
 await day.evaluate(e=>e.scrollIntoView({block:'center'}));
 await pressMore(day,'[data-journal-schedule-fix]');
 const form=schedForm(page);await expect(form).toBeVisible();
 await expect(schedField(page,'title')).toBeFocused();       // 처음 커서는 내용 칸 그대로
 const look=await form.evaluate(f=>{
  const r=e=>e.getBoundingClientRect(),q=n=>f.querySelector(`[data-journal-sched-field="${n}"]`),mid=e=>r(e).top+r(e).height/2;
  const allDay=f.querySelector('[data-time-all-day-toggle]'),save=f.querySelector('[data-journal-sched-save]');
  const when=[q('day').closest('.date-field'),q('time'),allDay].map(mid);
  return {whenLine:Math.max(...when)-Math.min(...when)<=2,
   titleBelowWhen:r(q('title')).top>=Math.max(r(q('day')).bottom,r(q('time')).bottom,r(allDay).bottom)-1,
   placeBelowTitle:r(q('place')).top>=r(q('title')).bottom-1,
   whereLine:Math.abs(mid(q('place'))-mid(q('who')))<=2,
   actionsBelow:r(save).top>=Math.max(r(q('place')).bottom,r(q('who')).bottom)-1,
   titleFull:r(q('title')).width>=r(f).width*0.8};
 });
 expect(look).toEqual({whenLine:true,titleBelowWhen:true,placeBelowTitle:true,whereLine:true,actionsBelow:true,titleFull:true});
 // Tab 순서 = 보이는 순서: 날짜→시간→종일→내용→장소→참석.
 await schedField(page,'day').focus();
 const order=[];
 for(let i=0;i<12&&order.length<6;i++){
  const id=await page.evaluate(()=>{const a=document.activeElement;return a?.dataset?.journalSchedField||(a?.matches?.('[data-time-all-day-toggle]')?'allDay':'');});
  if(id&&order.at(-1)!==id)order.push(id);
  await page.keyboard.press('Tab');
 }
 expect(order).toEqual(['day','time','allDay','title','place','who']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await form.locator('xpath=ancestor::tr[1]').screenshot({path:info.outputPath(`weekly-schedule-edit-order-${width}.png`)});
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// WEEKLY-일정수정한줄 덧붙임(CC 11:53 — 실기기 갤럭시 폴드 접힘 11:52 캡처): 수정 상자를 열면 상자가 화면 오른쪽 밖으로 나가 [참석]·[저장]이 잘리고
// 목록 전체의 날짜 칸이 한 글자 폭으로 눌려 세로로 감기던 것. 폰 360·412에서 긴 참석·장소가 든 줄을 열어도 가로 넘침 없음 · 날짜 칸 글자 한 줄 ·
// [저장]·[참석]이 화면 안 · 머리 줄('11월 30일(월) ~ …')은 한 줄. 이름·글은 모두 합성.
for(const [width,height] of [[360,800],[412,900]])test(`WEEKLY-일정수정한줄: 수정 상자를 열어도 가로 넘침 없음 · 날짜 칸 한 줄 ${width}`,async({page},info)=>{
 const f=await memoryFixture(page,{width,height,events:[
  {id:'am',title:'가상 아침 회의',location:'가상 회의실',start:'2026-10-12T09:00:00+09:00',end:'2026-10-12T10:00:00+09:00',calendarId:'c'},
  {id:'pm',title:'가상 둘째 일정 이름이 조금 긴 회의',location:'가상아주긴장소이름둘째별관삼층큰회의실',start:'2026-10-13T14:00:00+09:00',end:'2026-10-13T15:00:00+09:00',calendarId:'c',
   attendees:[{email:'a@example.invalid',displayName:'가상참석자일이삼사오육칠팔구십'},{email:'b@example.invalid',displayName:'가상참석자둘'}]},
  {id:'camp',title:'가상 수련회',allDay:true,start:'2026-10-14',end:'2026-10-16',calendarId:'c'},
 ]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const cal=weekly(page,'calendar'),day=cal.locator('tr[data-journal-schedule-day="2026-10-13"]');
 await expect(day).toHaveCount(1);
 // 머리 줄('10월 12일(월) ~ 10월 25일(일)')은 한 줄(굵기·크기는 보통·--ds-text-meta — WEEKLY-일정머리줄 시험이 지킴).
 const head=await cal.locator(':scope > .journal-weekly-sub').evaluate(h=>{const range=document.createRange();range.selectNodeContents(h);return new Set([...range.getClientRects()].map(x=>Math.round(x.top))).size;});
 expect.soft(head,'머리 줄 한 줄').toBe(1);
 await day.evaluate(e=>e.scrollIntoView({block:'center'}));
 await pressMore(day,'[data-journal-schedule-fix]');
 const form=schedForm(page);await expect(form).toBeVisible();
 await schedField(page,'who').fill('가상참석자일이삼사오육칠팔구십, 가상참석자둘, 가상참석자셋넷');
 await schedField(page,'place').fill('가상아주긴장소이름둘째별관삼층큰회의실');
 await page.waitForTimeout(200);
 const look=await page.evaluate(()=>{
  const r=e=>e.getBoundingClientRect(),W=innerWidth;
  const ths=[...document.querySelectorAll('#journalRoot [data-journal-weekly="calendar"] table.journal-weekly-schedule th.journal-weekly-area')];
  const oneLine=th=>{const range=document.createRange();range.selectNodeContents(th);const lines=new Set([...range.getClientRects()].map(x=>Math.round(x.top)));return lines.size;};
  const f=document.querySelector('#journalRoot [data-journal-sched-form]');
  const save=f.querySelector('[data-journal-sched-save]'),who=f.querySelector('[data-journal-sched-field="who"]');
  return {pageWide:document.documentElement.scrollWidth-W,
   dates:ths.filter(th=>!th.textContent.includes('~')).map(th=>[th.textContent,oneLine(th)]),
   saveIn:r(save).right<=W&&r(save).left>=0,whoIn:r(who).right<=W&&r(who).left>=0,formIn:r(f).right<=W};
 });
 await page.screenshot({path:info.outputPath(`weekly-schedule-edit-narrow-${width}.png`)});
 expect.soft(look.pageWide).toBeLessThanOrEqual(0);
 for(const [text,lines] of look.dates)expect.soft(lines,`날짜 칸 '${text}'`).toBe(1);
 expect.soft(look.saveIn).toBe(true);expect.soft(look.whoIn).toBe(true);expect.soft(look.formIn).toBe(true);
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// CC-V83 주간 보고 자동 저장(사용자 12/4 "자동 저장이 지금 동작을 안 하나? 계속 글자 바꿀 때마다 자동 저장돼야 하는디"):
// 아래 칸 '주간 보고 초안' 줄은 저장 시각을 정직하게 보인다 — 어느 칸을 고쳐 저장했든 방금 저장한 시각, 못 쓰면 '저장하지 못했어요'(성공 시각으로 가리지 않음).
// 서버 시계는 시험이 정한다(쓰기 본문의 draft_saved_at 을 바꿔 보냄): 시각이 분 단위로 달라져야 '안 바뀜'이 보인다.
const fileSub=page=>hwpx(page).locator('[data-weekly-file-sub="draft"]');
async function controlSaves(page,{times=['2026-10-06T01:00:00.000Z','2026-10-06T02:30:00.000Z','2026-10-06T04:00:00.000Z','2026-10-06T05:30:00.000Z','2026-10-06T07:00:00.000Z']}={}){
 const ctl={fail:false,failFor:0,writes:0,fails:0,delayMs:0,times:[...times]};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{
  const req=r.request(),body=req.method()==='GET'?null:req.postDataJSON();
  if(!body||!('draft' in body))return r.fallback();
  ctl.writes++;
  if(ctl.delayMs)await new Promise(ok=>setTimeout(ok,ctl.delayMs));
  if(ctl.fail||ctl.failFor>0){ctl.fails++;if(ctl.failFor>0)ctl.failFor--;return r.fulfill({status:500,json:{message:'QA failure'}});}
  const at=ctl.times.length>1?ctl.times.shift():ctl.times[0];
  if(ctl.times.length===1)ctl.times[0]=new Date(Date.parse(ctl.times[0])+30*60000).toISOString();
  return r.fallback({postData:JSON.stringify({...body,draft_saved_at:at})});
 });
 return ctl;
}
const kst=iso=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(iso));
for(const width of [412,1280])test(`[주간 정리] 아래 칸 초안 줄: 칸 줄 더하기·일정 고치기 어느 길로 저장해도 방금 저장한 시각이 보인다 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 const ctl=await controlSaves(page);
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await editSchedule(page,'가상 다음 주 회의');
 await schedField(page,'title').fill('가상 점검 회의');
 await saveSchedule(page);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await expect.poll(()=>row().draft_saved_at).toBeTruthy();
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
 const first=row().draft_saved_at;
 await addLine(page,'가상 노동조합','- 임시저장할 조직 소식');
 await expect.poll(()=>row().draft_saved_at).not.toBe(first);
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
 expect(f.errors).toEqual([]);
});
// 칸 바로 쓰기(직접 쓰기)가 실패하면 칸 안 알림과 같이 아래 칸 줄도 '저장하지 못했어요'(성공 시각으로 가리지 않음). 다시 저장하면 시각이 새로 보인다.
for(const width of [412,1280])test(`[주간 정리] 아래 칸 초안 줄: 칸 바로 쓰기가 실패하면 저장하지 못했다고 보이고, 다시 하면 저장·시각 갱신 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 const ctl=await controlSaves(page);
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await addLine(page,'가상 노동조합','- 첫 줄');
 await expect.poll(()=>row().draft_saved_at).toBeTruthy();
 const first=row().draft_saved_at;
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(first)}`);
 ctl.failFor=1;
 const c=flowCell(page,'가상 노동조합');
 await c.getByRole('button',{name:'가상 노동조합 칸에 줄 추가'}).click();
 await c.locator('[data-flow-input]').fill('- 못 쓰는 줄');
 await c.locator('[data-flow-input]').press('Enter');
 await expect(fileSub(page)).toHaveText('저장하지 못했어요',{timeout:15000});
 expect(await fileSub(page).getAttribute('data-kind')).toBe('error');
 expect(row().draft_saved_at).toBe(first);
 // 서버가 돌아온 뒤 다시: 저장되고 실패 표시가 사라진다.
 await c.getByRole('button',{name:'가상 노동조합 칸에 줄 추가'}).click().catch(()=>{});
 await c.locator('[data-flow-input]').fill('- 다시 쓴 줄');
 await c.locator('[data-flow-input]').press('Enter');
 await expect.poll(()=>row().draft_saved_at,{timeout:15000}).not.toBe(first);
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
 expect(row().draft.rows[0].lines).toContain('- 다시 쓴 줄');
});
// 바탕을 연 뒤 고치는 길(일정 빼기 등 한글 파일 상자 임시저장): 서버가 거절하면 '저장하지 못했어요 · 다시 시도 중', 간격을 늘려 자동으로 다시 시도해 저장된다. 이후 고침도 계속 저장된다.
for(const width of [412,1280])test(`[주간 정리] 아래 칸 초안 줄: 바탕을 연 뒤 저장 실패는 보이고 자동으로 다시 시도해 저장되며 이후 고침도 저장된다 ${width}`,async({page})=>{
 test.setTimeout(90000); // 자동 다시 시도 간격(3초·10초)을 기다린다
 const f=await memoryFixture(page,{width});
 const ctl=await controlSaves(page);
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 const cal=page.locator('#journalRoot [data-journal-weekly="calendar"]');
 await addLine(page,'가상 노동조합','- 먼저 쓴 줄');
 await expect.poll(()=>row().draft_saved_at).toBeTruthy();
 const first=row().draft_saved_at;
 ctl.failFor=2;
 await pressMore(cal.locator('tbody tr').filter({hasText:'가상 수련회'}),'[data-journal-schedule-drop]');
 await expect(fileSub(page)).toHaveText(/^저장하지 못했어요( · 다시 시도 중)?$/,{timeout:15000});
 expect(await fileSub(page).getAttribute('data-kind')).toBe('error');
 // 저장 못 함의 [다시] 단추가 맨 위 줄 높이를 키우지 않는다: 저장되어 단추가 사라져도 아래 칸이 밀리지 않는다.
 const topH=()=>page.locator('#journalRoot [data-hwpx-draft-status]').evaluate(e=>Math.round(e.closest('.weekly-flow-top,.journal-hwpx-head')?.getBoundingClientRect().height??-1));
 const failedH=await page.locator('#journalRoot [data-hwpx-draft-retry]').count()?await topH():null;
 await expect.poll(()=>row().draft?.dropped,{timeout:40000}).toEqual(['c:camp']);
 await expect(page.locator('#journalRoot [data-hwpx-draft-retry]')).toHaveCount(0);
 if(failedH!=null){expect(failedH).toBeGreaterThan(0);expect(await topH()).toBe(failedH);}
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
 expect(row().draft_saved_at).not.toBe(first);
 expect(ctl.fails).toBe(2);
 // 실패 뒤에도 이후 고침은 계속 저장된다(저장 못 함 표시가 영구히 남지 않는다).
 const second=row().draft_saved_at;
 await addLine(page,'가상 노동조합','- 실패 뒤 더한 줄');
 await expect.poll(()=>row().draft_saved_at).not.toBe(second);
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
});
// 서버가 느릴 때: 저장 중에는 '저장 중…', 끝나면 시각.
test('[주간 정리] 아래 칸 초안 줄: 느린 저장은 저장 중으로 보이고 끝나면 시각이 보인다 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 const ctl=await controlSaves(page);
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 const row=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await addLine(page,'가상 노동조합','- 먼저 쓴 줄');
 await expect.poll(()=>row().draft_saved_at).toBeTruthy();
 const first=row().draft_saved_at;
 ctl.delayMs=1500;
 const c=flowCell(page,'가상 노동조합');
 await c.getByRole('button',{name:'가상 노동조합 칸에 줄 추가'}).click();
 await c.locator('[data-flow-input]').fill('- 느리게 저장되는 줄');
 await c.locator('[data-flow-input]').press('Enter');
 await expect(fileSub(page)).toHaveText('저장 중…');
 await expect.poll(()=>row().draft_saved_at,{timeout:20000}).not.toBe(first);
 await expect(fileSub(page)).toHaveText(`자동 저장 · ${kst(row().draft_saved_at)}`);
});
// 오늘이 아닌 저장 시각은 날짜와 함께('12.03 17:09'), 오늘이면 시각만.
test('[주간 정리] 아래 칸 초안 줄: 저장 시각이 오늘이 아니면 날짜를 같이 보인다 1280',async({page})=>{
 const f=await hwpxFixture(page,{width:1280});
 await controlSaves(page,{times:['2026-10-05T08:09:00.000Z']});
 await openJournal(page,1280);await openWeekly(page);await openDraft(page);
 await addLine(page,'가상 노동조합','- 어제 줄');
 await expect(fileSub(page)).toHaveText(/^자동 저장 · 10\.05 \d\d:\d\d$/);
});

// 2026-12-04 사용자 결정: 주간 보고에 줄 수·가져온 수·기준 날짜를 알리는 안내 문장을 두지 않는다. 저장 상태 표시(저장 시각)는 그대로 보인다.
for(const width of [412,1280])test(`[주간 정리] 1) 임원 배정 요청 아래에 줄 수·가져온 수·기준 안내가 없고 저장 시각 표시는 남는다 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await expect.poll(()=>execWrites(f).filter(c=>c.body.carried_at).length).toBe(1);
 const root=page.locator('#journalRoot');
 await expect(root.locator('[data-hwpx-requests]')).toBeHidden();
 for(const bad of [/아래 표 그대로/,/가져왔어요/,/기준: /,/관련 줄만/,/\d+줄을 선택했어요/])await expect(root.locator('[data-journal-weekly="ask"]')).not.toContainText(bad);
 // 소제목 바로 아래가 표(또는 입력 줄)다 — 숨긴 안내가 자리를 차지하지 않는다.
 const gap=await root.locator('[data-journal-weekly="ask"]').evaluate(e=>{const sub=e.querySelector('.journal-weekly-sub'),t=e.querySelector('table');return sub&&t?Math.round(t.getBoundingClientRect().top-sub.getBoundingClientRect().bottom):-1;});
 expect(gap).toBeLessThan(40);
 await expect(fileSub(page)).toBeVisible();
 expect(f.errors.filter(e=>!/404/.test(e))).toEqual([]);
});

// WEEKLY-표칸이어쓰기: 칸 A 를 고치다 칸 B 를 한 번만 눌러도 B 가 바로 열린다(A 는 저장). 칸 끝에서 다음 칸으로 이어 쓰는 흐름 — 1) 요청사항 표.
for(const width of [390,1280])test(`[주간 정리] 1) 요청사항 표: 칸 A 를 고치다 칸 B 를 한 번 누르면 A 는 저장되고 B 가 바로 열린다 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 // 바탕(지난주 확정본) 열기는 표를 다 고친 뒤까지 붙잡아 둔다(열리면서 표를 다시 그려 쓰던 칸이 끊기지 않게).
 let release;const gate=new Promise(r=>{release=r;});
 await page.route(SB+'/functions/v1/document-actions',async r=>{if(r.request().method()!=='OPTIONS')await gate;return r.fallback();});
 await openJournal(page,width);await openWeekly(page);
 const ask=weekly(page,'ask'),draftCell=name=>ask.locator(`[data-journal-exec-id="new"][data-journal-exec-field="${name}"]`);
 const rowCells=name=>ask.locator(`tbody tr[data-journal-exec-row]:not([data-journal-exec-draft]) [data-journal-exec-field="${name}"]`);
 await ask.locator('[data-journal-exec-add]').click();
 await draftCell('day').fill('2026-10-15');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('날짜와 내용을 쓰면 저장돼요.');
 await draftCell('what').fill('가상 토론회');await draftCell('what').press('Enter');
 await expect(ask.locator('[data-journal-exec-status]')).toHaveText('요청 줄을 더했어요.');
 await expect(rowCells('what')).toHaveCount(1);
 const who=rowCells('who').first(),what=rowCells('what').first();
 await who.click();await who.fill('가상 임원 갑');
 await what.click(); // 누름 한 번 — 앞 칸 저장 + 이 칸이 바로 열림
 await expect(what).toBeFocused();
 const id=await what.getAttribute('data-journal-exec-id'),saved=key=>f.exec.rows[0]?.items?.find(i=>i.id===id)?.[key];
 await expect.poll(()=>saved('who')).toBe('가상 임원 갑');
 await expect(what).toBeFocused(); // 저장 뒤 다시 그려도 열린 칸은 그대로
 await what.press('End');await page.keyboard.type(' 2층');await who.click();
 await expect(who).toBeFocused();
 await expect.poll(()=>saved('what')).toBe('가상 토론회 2층');
 await expect(who).toBeFocused();
 release();
 expect(f.errors).toEqual([]);
});
// 2) 주요 일정·3) 상집 논의 표도 같은 흐름: 칸 A 를 고치다 칸 B 를 한 번 누르면 B 가 바로 열린다.
for(const width of [412,1440])test(`[주간 정리] 2) 주요 일정·3) 상집 논의 표: 칸 A 를 고치다 칸 B 를 한 번 누르면 B 가 바로 열린다 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 for(const [day,what] of [['2026-10-16','13:00 / 가상 회의'],['2026-10-17','14:00 / 가상 행사']]){
  await hqBox(page).locator('[data-journal-hq-add]').click();
  const draft=name=>hqBox(page).locator(`[data-journal-hq-draft] [data-journal-hq-field="${name}"]`);
  await draft('day').fill(day);await draft('what').fill(what);await draft('what').press('Enter');
  await expect(hqBox(page).locator('[data-journal-hq-draft]')).toHaveCount(0);
 }
 await expectVals(hqTexts(page),['13:00 / 가상 회의','14:00 / 가상 행사']);
 const hqA=hqTexts(page).nth(0),hqB=hqTexts(page).nth(1);
 await hqA.click();await hqA.fill('13:00 / 가상 회의 둘');
 await hqB.click();
 await expect(hqB).toBeFocused();
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.hq?.[0]?.title).toBe('가상 회의 둘');
 await expect(hqB).toBeFocused();
 const d=discussBox(page),titles=d.locator('[data-journal-discuss-row] [data-journal-discuss-field="title"]'),notes=d.locator('[data-journal-discuss-row] [data-journal-discuss-field="note"]');
 await d.locator('[data-journal-discuss-add]').click();
 await d.locator('[data-journal-discuss-draft] [data-journal-discuss-field="title"]').fill('가상 안건 갑');
 await d.locator('[data-journal-discuss-draft] [data-journal-discuss-field="title"]').press('Enter');
 await expectVals(titles,['가상 안건 갑']);
 // 새 줄 저장 답을 기다리지 않고 바로 고친다 — 답이 고치는 도중에 와도 쓰던 글이 그 줄에 남는다(#3715, 아래 '느린 저장' 시험).
 await titles.first().click();await titles.first().fill('가상 안건 갑 고침');
 await notes.first().click();
 await expect(notes.first()).toBeFocused();
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-10-05')?.draft?.discuss?.[0]?.title).toBe('가상 안건 갑 고침');
 await expect(notes.first()).toBeFocused();
 expect(f.errors).toEqual([]);
});
// STAB-흔들림 #3654: 쓰는 중에 다른 칸의 저장 답이 늦게 와 주간 정리 전체가 다시 그려져도, 쓰던 칸(새 줄·있는 줄)은 저절로 저장되지 않고
// 글·초점이 그대로 남는다(전에는 다시 그리며 떼어 낸 칸을 '떠남'으로 받아 새 줄이 저절로 저장·닫혀 Enter 를 칠 칸이 없어졌고, 쓰던 글이 빠졌다).
// 앞 칸(주요 일정)의 저장 답을 붙잡아 두었다가 쓰는 도중에 풀어 다시 그리기를 일부러 그 순간에 일으킨다. 이름·글은 합성 값.
for(const width of [412,1440])test(`[주간 정리] 3) 상집 논의 표: 쓰는 도중 다른 칸 저장 답으로 다시 그려져도 쓰던 글·초점 그대로, 떠날 때 한 번 저장 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 
 const week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 await hqBox(page).locator('[data-journal-hq-add]').click();
 const hqDraft=name=>hqBox(page).locator(`[data-journal-hq-draft] [data-journal-hq-field="${name}"]`);
 await hqDraft('day').fill('2026-10-16');await hqDraft('what').fill('13:00 / 가상 회의');await hqDraft('what').press('Enter');
 await expectVals(hqTexts(page),['13:00 / 가상 회의']);
 // 앞 칸 저장 답 붙잡기: 주간 행 쓰기(PATCH)를 풀어 줄 때까지 기다리게 한다.
 let release=null;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{if(release&&r.request().method()==='PATCH')await release.wait;return r.fallback();});
 const hold=()=>{let open;release={wait:new Promise(r=>{open=r;}),open:()=>{const o=open;release=null;o();}};};
 const d=discussBox(page),draftTitle=d.locator('[data-journal-discuss-draft] [data-journal-discuss-field="title"]');
 const titles=d.locator('[data-journal-discuss-row] [data-journal-discuss-field="title"]'),notes=d.locator('[data-journal-discuss-row] [data-journal-discuss-field="note"]');
 // ① 새 줄: 주요 일정 칸을 고치다 [+ 추가] → 그 저장 답은 붙잡힘 → 새 줄 안건을 쓰는 도중 답이 와서 다시 그려짐.
 hold();
 await hqTexts(page).nth(0).click();await hqTexts(page).nth(0).fill('13:00 / 가상 회의 둘');
 await d.locator('[data-journal-discuss-add]').click();
 await draftTitle.fill('가상 안건 갑');
 await draftTitle.evaluate(el=>{el.dataset.oldDraw='1'});
 release.open();
 await expect.poll(()=>week()?.draft?.hq?.map(r=>r.title)).toEqual(['가상 회의 둘']); // 새 줄 저장이 아직 도는 중이었어도 둘째 줄로 갈라지지 않는다
 await expect(draftTitle).not.toHaveAttribute('data-old-draw','1'); // 정말 다시 그려졌다(새 칸)
 await expect(draftTitle).toHaveValue('가상 안건 갑');await expect(draftTitle).toBeFocused();
 expect(week()?.draft?.discuss??[]).toEqual([]); // 다시 그리기로는 저장하지 않는다
 await draftTitle.press('Enter');
 await expectVals(titles,['가상 안건 갑']);
 await expect.poll(()=>week()?.draft?.discuss?.[0]?.title).toBe('가상 안건 갑');
 // ② 있는 줄: 안건을 고치는 도중 다시 그려져도 고친 글·초점 그대로, 설명 칸으로 옮겨 가면 그때 저장.
 hold();
 await hqTexts(page).nth(0).click();await hqTexts(page).nth(0).fill('13:00 / 가상 회의 셋');
 await titles.first().click();await titles.first().fill('가상 안건 갑 고침');
 await titles.first().evaluate(el=>{el.dataset.oldDraw='1'});
 release.open();
 await expect.poll(()=>week()?.draft?.hq?.[0]?.title).toBe('가상 회의 셋');
 await expect(titles.first()).not.toHaveAttribute('data-old-draw','1');
 await expect(titles.first()).toHaveValue('가상 안건 갑 고침');await expect(titles.first()).toBeFocused();
 expect(week()?.draft?.discuss?.[0]?.title).toBe('가상 안건 갑');
 await notes.first().click();await expect(notes.first()).toBeFocused();
 await expect.poll(()=>week()?.draft?.discuss?.[0]?.title).toBe('가상 안건 갑 고침');
 await expect(notes.first()).toBeFocused();
 expect(f.errors).toEqual([]);
});
// STAB-주간표저장: 앞 저장이 도는 동안 고친 칸은 잃지 않는다(느린 저장을 일부러 만든다 — 쓰기 요청을 실제로 받은 뒤 붙잡아 두고, 풀어 줄 때까지 답하지 않음).
// 세 표(1) 요청사항·2) 주요 일정·3) 상집 논의)가 같은 칸 부품·같은 저장 순서를 쓰므로 같은 시험을 표마다 돌린다. 글은 합성 값.
async function heldWrites(page){
 let held=null;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_weekly_exec_requests',async r=>{
  const h=held;if(h&&r.request().method()!=='GET'){h.hit();if(await h.wait)return r.fulfill({status:500,contentType:'application/json',body:'{}'});}
  return r.fallback();
 });
 // hold() 뒤의 쓰기를 붙잡는다. arrived: 붙잡은 쓰기가 하나라도 도착함, open: 풀어 줌(그 뒤 쓰기는 바로 지나감), open(true): 붙잡은 쓰기는 실패로 답함.
 return ()=>{let hit,open;const arrived=new Promise(r=>{hit=r;}),wait=new Promise(r=>{open=r;});held={hit,wait};return {arrived,open:(fail=false)=>{held=null;open(fail);}};};
}
const hqWeekRow=f=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
const whatText=r=>[r.time,r.what??r.title,r.place].filter(Boolean).join(' / ');
const EDIT_TABLES=[
 {name:'1) 요청사항',box:page=>weekly(page,'ask'),p:'exec',main:'what',side:'who',sideText:'가상 임원 갑',need:['day','2026-10-15'],saved:f=>hqWeekRow(f)?.items??[],main_:whatText,side_:r=>r.who??''},
 {name:'2) 주요 일정',box:hqBox,p:'hq',main:'what',side:'day',sideText:'2026-10-19',saved:f=>hqWeekRow(f)?.draft?.hq??[],main_:whatText,side_:r=>r.day??''},
 {name:'3) 상집 논의',box:discussBox,p:'discuss',main:'title',side:'note',sideText:'가상 설명 갑',saved:f=>hqWeekRow(f)?.draft?.discuss??[],main_:r=>r.title,side_:r=>r.note??''},
];
async function openEditTable(page,t,width){
 const f=await hwpxFixture(page,{width});
 // 1) 표는 바탕을 열며 지난주 줄을 가져오므로(다른 줄이 섞임) 이 시험 동안 바탕을 열지 않는다. 2)·3)은 바탕을 연 뒤에 쓴다.
 let base=()=>{};
 if(t.p==='exec'){const gate=new Promise(r=>{base=r;});await page.route(SB+'/functions/v1/document-actions',async r=>{if(r.request().method()!=='OPTIONS')await gate;return r.fallback();});}
 await openJournal(page,width);await openWeekly(page);if(t.p!=='exec')await openDraft(page);
 const box=t.box(page),hold=await heldWrites(page);
 const row=n=>box.locator(`tr[data-journal-${t.p}-row]`).nth(n),cell=(n,name)=>row(n).locator(`[data-journal-${t.p}-field="${name}"]`);
 const draft=box.locator(`tr[data-journal-${t.p}-draft]`),add=async()=>{await box.locator(`[data-journal-${t.p}-add]`).click();await expect(draft).toHaveCount(1);};
 const addRow=async(n,text)=>{await add();if(t.need)await cell(n,t.need[0]).fill(t.need[1]);await cell(n,t.main).fill(text);await cell(n,t.main).press('Enter');await expect(draft).toHaveCount(0);await expect(cell(n,t.main)).toHaveValue(text);await expect.poll(()=>t.saved(f).map(t.main_)).toContain(text);};
 const mains=()=>t.saved(f).map(t.main_),sides=()=>t.saved(f).map(t.side_);
 return {f,box,hold,row,cell,draft,add,addRow,mains,sides,base:()=>base()};
}
for(const t of EDIT_TABLES)for(const width of [412,1440])test.describe(`C13 [주간 정리] ${t.name} 표 느린 저장 ${width}`,()=>{
 test(`새 줄을 저장하는 중에 다시 고쳐 떠나도 고친 글로 한 줄만 저장된다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);
  await e.add();if(t.need)await e.cell(0,t.need[0]).fill(t.need[1]);
  await e.cell(0,t.main).fill('가상 글 하나');
  const h=e.hold();await e.cell(0,t.main).press('Enter');await h.arrived;
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();
  h.open();
  await expect.poll(e.mains).toEqual(['가상 글 둘']);
  await expect(e.draft).toHaveCount(0);await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘');
  await expect(e.cell(0,t.side)).toBeFocused();
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`새 줄 저장 답이 고치는 도중에 와도 쓰던 글·초점이 그 줄에 남고 떠날 때 저장된다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);
  await e.add();if(t.need)await e.cell(0,t.need[0]).fill(t.need[1]);
  await e.cell(0,t.main).fill('가상 글 하나');
  const h=e.hold();await e.cell(0,t.main).press('Enter');await h.arrived;
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');
  h.open();
  await expect(e.draft).toHaveCount(0);
  await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘');await expect(e.cell(0,t.main)).toBeFocused();
  expect(e.mains()).toEqual(['가상 글 하나']); // 떠나기 전에는 저장하지 않는다
  await e.cell(0,t.main).press('Enter');
  await expect.poll(e.mains).toEqual(['가상 글 둘']);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`한 칸을 저장하는 중에 같은 줄 다른 칸을 고쳐도 두 칸 다 저장된다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();await h.arrived;
  await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘'); // 저장하는 동안에도 옛 글로 돌아가 보이지 않는다
  await e.cell(0,t.side).fill(t.sideText);await e.cell(0,t.side).blur();
  h.open();
  await expect.poll(e.sides).toEqual([t.sideText]);
  expect(e.mains()).toEqual(['가상 글 둘']);
  await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘');await expect(e.cell(0,t.side)).toHaveValue(t.sideText);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`저장하는 중에 그 칸을 다시 눌렀다 떠나도 저장한 글이 옛 글로 돌아가지 않는다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();await h.arrived;
  await e.cell(0,t.main).click();await expect(e.cell(0,t.main)).toBeFocused();
  await e.cell(0,t.main).evaluate(el=>{el.dataset.oldDraw='1';});
  h.open();
  await expect(e.cell(0,t.main)).not.toHaveAttribute('data-old-draw','1'); // 저장 답으로 다시 그려짐
  await expect(e.cell(0,t.main)).toBeFocused();
  await e.cell(0,t.side).focus();await e.cell(0,t.side).fill(t.sideText);await e.cell(0,t.side).blur(); // 저장은 차례로 — 이 칸이 저장되면 앞 저장도 다 끝난 것
  await expect.poll(e.sides).toEqual([t.sideText]);
  expect(e.mains()).toEqual(['가상 글 둘']);await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘');
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`저장하는 중에 다른 칸을 고치고 다른 주로 넘어가도 앞 주에 둘 다 저장된다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();await h.arrived;
  await e.cell(0,t.side).fill(t.sideText);await e.cell(0,t.side).blur();
  await page.locator('#journalRoot [data-journal-next]').click();await expect(e.cell(0,t.main)).toHaveCount(0);
  h.open();
  await expect.poll(e.sides).toEqual([t.sideText]);expect(e.mains()).toEqual(['가상 글 둘']);
  await expect(e.cell(0,t.main)).toHaveCount(0); // 앞 주 줄이 보고 있는 주에 그려지지 않는다
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`저장하는 중에 다른 주로 갔다가 돌아와도 두 칸 다 저장된다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();await h.arrived;
  await e.cell(0,t.side).fill(t.sideText);await e.cell(0,t.side).blur();
  await page.locator('#journalRoot [data-journal-next]').click();await expect(e.cell(0,t.main)).toHaveCount(0);
  await page.locator('#journalRoot [data-journal-prev]').click();await expect(e.cell(0,t.main)).toBeVisible(); // 옛 판으로 다시 그려진 뒤에 앞 저장이 끝난다
  h.open();
  await expect.poll(e.sides).toEqual([t.sideText]);expect(e.mains()).toEqual(['가상 글 둘']);
  await expect(e.cell(0,t.main)).toHaveValue('가상 글 둘');await expect(e.cell(0,t.side)).toHaveValue(t.sideText);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`저장하는 사이 다른 기기가 고친 같은 줄의 다른 칸은 그대로 남는다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.main).press('Enter');await h.arrived;
  // 다른 기기의 저장: 같은 줄의 다른 칸 + 판 번호.
  const row=hqWeekRow(e.f);
  if(t.p==='exec'){row.items=row.items.map(i=>({...i,[t.side]:t.sideText}));row.updated_at='2026-10-06T03:00:00Z';}
  else{row.draft={...row.draft,[t.p]:row.draft[t.p].map(i=>({...i,[t.side]:t.sideText}))};row.draft_saved_at=new Date(Date.parse(row.draft_saved_at)+1000).toISOString();}
  h.open();
  await expect.poll(e.mains).toEqual(['가상 글 둘']);expect(e.sides()).toEqual([t.sideText]);
  await expect(e.cell(0,t.side)).toHaveValue(t.sideText);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`앞 칸 저장이 실패하고 줄 선 다음 칸이 저장돼도 실패 안내가 남고, 앞 칸을 다시 저장하면 없어진다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width),status=e.box.locator(`[data-journal-${t.p}-status]`);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.side).focus();await h.arrived;
  await e.cell(0,t.side).fill(t.sideText);await e.cell(0,t.side).blur();
  h.open(true);
  await expect.poll(e.sides).toEqual([t.sideText]);expect(e.mains()).toEqual(['가상 글 하나']);
  await expect(status).toHaveText('앞 칸은 저장하지 못했어요. 다시 써 주세요.');await expect(status).toHaveClass(/journal-failed/);
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 셋');await e.cell(0,t.main).press('Enter');
  await expect.poll(e.mains).toEqual(['가상 글 셋']);await expect(status).not.toContainText('못했어요');await expect(status).not.toHaveClass(/journal-failed/);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`저장하는 중에 다른 주로 넘어간 뒤 그 저장이 실패하면 알린다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.main).press('Enter');await h.arrived;
  await page.locator('#journalRoot [data-journal-next]').click();await expect(e.cell(0,t.main)).toHaveCount(0);
  h.open(true);
  await expect(t.p==='exec'?e.box.locator('[data-journal-exec-status]'):page.locator('.kptu-notice-text')).toContainText('저장하지 못했어요');
  expect(e.mains()).toEqual(['가상 글 하나']);
  e.base();expect(e.f.errors).toEqual([]);
 });
 test(`쓰다 둔 새 줄은 다른 줄 저장이 끝나도 그대로 남는다 ${width}`,async({page})=>{
  const e=await openEditTable(page,t,width);await e.addRow(0,'가상 글 하나');
  // 새 줄에 저장 조건이 안 되는 칸만 쓴다(1) 내용만 — 날짜 없음, 2) 날짜만, 3) 설명만).
  await e.add();const only=t.p==='exec'?'what':t.side,text=t.p==='exec'?'가상 새 줄':t.sideText;
  await e.cell(1,only).fill(text);
  const h=e.hold();
  await e.cell(0,t.main).click();await e.cell(0,t.main).fill('가상 글 둘');await e.cell(0,t.main).press('Enter');await h.arrived;h.open();
  await expect.poll(e.mains).toEqual(['가상 글 둘']);
  await expect(e.box.locator(`[data-journal-${t.p}-status]`)).not.toHaveText('저장하는 중…');
  await expect(e.draft).toHaveCount(1);await expect(e.cell(1,only)).toHaveValue(text);
  expect(e.mains()).toEqual(['가상 글 둘']);
  e.base();expect(e.f.errors).toEqual([]);
 });
});
// 2) 표의 달력 줄과 5. 주요 일정 [수정]은 같은 값: 2) 표 저장이 도는 동안 [수정]을 눌러도 옛 값이 채워지지 않고, 저장이 끝난 새 값으로 열린다(옛 값으로 열리면 그 상자를 저장할 때 새 글을 덮는다).
for(const width of [412,1440])test(`C13 [주간 정리] 2) 주요 일정 표를 저장하는 중에 5. 주요 일정 [수정]을 눌러도 새 값으로 열린다 ${width}`,async({page})=>{
 const f=await hwpxFixture(page,{width});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 await hqBox(page).locator('[data-journal-hq-pick]').click();
 await hqBox(page).locator('[data-journal-hq-pick-row]').filter({hasText:'가상 다음 주 회의'}).locator('input').check();
 await hqBox(page).locator('[data-journal-hq-pick-save]').click();
 await expectVals(hqTexts(page),['10:30 / 가상 다음 주 회의 / 가상 회의실']);
 const h=(await heldWrites(page))();
 await hqTexts(page).first().click();await hqTexts(page).first().fill('10:30 / 가상 다음 주 회의 / 가상 회관 6층');await hqTexts(page).first().press('Enter');
 await h.arrived;
 await pressMore(calBox(page).locator('tbody tr').filter({hasText:'가상 다음 주 회의'}).first(),'[data-journal-schedule-fix]');
 h.open();
 await expect(schedField(page,'place')).toHaveValue('가상 회관 6층');
 expect(f.errors).toEqual([]);
});
// WEEKLY-요약표처음부터묶음: 주간 보고 요약표는 양식(묶음 첫 칸) 읽기가 늦어도 '한 단계 밀린 모양'(묶음 없는 표)을 한 번도 그리지 않고, 묶음이 오면 처음부터 묶음 표로만 그린다.
// 가짜 서버가 양식 읽기를 일부러 늦게 준다. 표가 바뀔 때마다 그 모양(묶음 표인지·첫 칸 글자)을 기록해 틀린 모양이 한 번도 없었는지 본다. 이름·글은 합성 값.
for(const width of [412,884,1280])test(`[주간 정리] 2. 1) 요약표는 양식이 늦게 와도 묶음 없는 밀린 모양을 그리지 않는다 ${width}`,async({page})=>{
 await page.addInitScript(()=>{
  window.__shapes=[];
  const snap=()=>{const t=document.querySelector('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box] table.biz-sum-table');if(!t)return;
   const k=JSON.stringify([t.hasAttribute('data-bp-grouped'),[...t.querySelectorAll('tbody th')].map(x=>x.textContent.trim())]);if(window.__shapes.at(-1)!==k)window.__shapes.push(k)};
  new MutationObserver(snap).observe(document,{subtree:true,childList:true,characterData:true});
 });
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 const slow=async r=>{await new Promise(x=>setTimeout(x,1500));await r.fallback()};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_documents'&&new URL(u).searchParams.has('category'),slow);
 await page.route(SB+'/functions/v1/document-actions',slow);
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box]');
 await expect(box.locator('table[data-bp-grouped]')).toBeVisible({timeout:20000});
 await expect(box.locator('table[data-bp-grouped] tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 await page.waitForTimeout(800);
 const shapes=(await page.evaluate(()=>window.__shapes)).map(x=>JSON.parse(x));
 expect(shapes.length).toBeGreaterThan(0);
 expect(shapes.every(([grouped,heads])=>grouped&&heads[0]==='가상 묶음')).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// WEEKLY-요약표사업관리마감: 사업 관리의 '이번 주 주간 보고' 요약표도 홈 [주간 정리] 2. 1)과 같은 부품·같은 양식 묶음 읽기(weekly-area-groups.js)를 쓴다.
// 양식 읽기가 늦어도 묶음 없는 밀린 모양을 한 번도 그리지 않고, 처음부터 묶음 표(양식 첫 칸 › 사업영역 › 세부 과제 묶음)로만 그린 뒤 바뀌지 않는다. 이름·글은 합성 값.
const bizBox=page=>page.locator('#meetingsView #bizWeekBox');
// 지금 상황 표를 쓰는 주(전환 주 11.9부터)에서만 묶음 표가 있다 — 시계는 10.6이라 주 넘기기 ›로 11.16 주까지 간다(11.2 주까지는 옛 보고).
async function openBizView(page){await page.evaluate(()=>window.KPTURouter?.go?.('meetings',{source:'delegated'}));await expect(page.locator('#meetingsView')).toBeVisible();
 const next=page.locator('#meetingsView [data-report-week="next"]');
 for(let i=0;i<4;i++)await next.click(); // 11.2 주(옛 보고 — 묶음 없는 표가 맞는 주)까지
 await page.evaluate(()=>{window.__from=window.__shapes.length}); // 여기서부터 보기: 11.9·11.16 주는 처음부터 묶음 표만(11.2 주 표는 그 앞)
 for(let i=0;i<2;i++)await next.click()}
const watchBizShapes=page=>page.addInitScript(()=>{
 window.__shapes=[];
 const snap=()=>{const t=document.querySelector('#meetingsView #bizWeekBox table.biz-sum-table');if(!t)return;
  const k=JSON.stringify([t.hasAttribute('data-bp-grouped'),[...t.querySelectorAll('tbody th')].map(x=>x.textContent.trim())]);if(window.__shapes.at(-1)!==k)window.__shapes.push(k)};
 new MutationObserver(snap).observe(document,{subtree:true,childList:true,characterData:true});
});
for(const width of [412,884,1280])test(`[사업 관리] 이번 주 요약표는 양식이 늦게 와도 묶음 없는 밀린 모양을 그리지 않고 처음부터 묶음 표로 뜬다 ${width}`,async({page})=>{
 await watchBizShapes(page);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await installBusinessNowServer(page,{});
 const slow=async r=>{await new Promise(x=>setTimeout(x,1500));await r.fallback()};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_documents'&&new URL(u).searchParams.has('category'),slow);
 await page.route(SB+'/functions/v1/document-actions',slow);
 await openJournal(page,width);await openBizView(page);
 const box=bizBox(page);
 await expect(box.locator('table[data-bp-grouped]')).toBeVisible({timeout:20000});
 await expect(box.locator('table[data-bp-grouped] tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 await expect(box.locator('table[data-bp-grouped] tbody tr').first().locator('td').first()).toHaveText('사업영역 가');
 // 사업 관리의 2) 주요 사업·회의결과는 표 아래에 그대로 이어진다.
 await expect(box.locator('h3',{hasText:'2) 주요 사업·회의결과'})).toBeVisible();
 await page.waitForTimeout(800);
 const shapes=(await page.evaluate(()=>window.__shapes.slice(window.__from??0))).map(x=>JSON.parse(x));
 expect(shapes.length).toBeGreaterThan(0);
 expect(JSON.stringify(shapes)).toBe(JSON.stringify(shapes.filter(([grouped,heads])=>grouped&&heads[0]==='가상 묶음')));
 // 접었다 펴도 같은 묶음 표(다시 읽지 않아도 같은 모양).
 const fold=box.locator('[data-bw-fold]');
 await fold.click();await expect(fold).toHaveAttribute('aria-expanded','false');
 await fold.click();await expect(fold).toHaveAttribute('aria-expanded','true');
 await expect(box.locator('table[data-bp-grouped] tbody th')).toHaveText(['가상 묶음','사업영역 나']);
 const after=(await page.evaluate(()=>window.__shapes.slice(window.__from??0))).map(x=>JSON.parse(x));
 expect(after.every(([grouped,heads])=>grouped&&heads[0]==='가상 묶음')).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
// PERF-요약표첫그림(S86-02): 서버 응답마다 같은 지연(왕복 시간)을 넣고 '사업 관리 열기 → 묶음 요약표 첫 그림'까지 걸린 시간을 잰다.
// 양식 읽기(내 양식·바탕 찾기·내려받기)가 직렬로 줄 서면 왕복 수만큼 늦어지고, 사업 관리를 떠났다 돌아올 때마다 처음부터 다시 읽으면 그때마다 늦다.
// 숫자(ms)는 시험 로그에 남기고, 기준은 아주 넉넉한 상한(느린 러너에서도 흔들리지 않는 값)으로만 건다 — 구조(빨라졌는지)는 전·후 숫자와 단위 시험(weekly-area-groups)이 지킨다. 이름·글은 합성 값.
for(const width of [412,1280])test(`[사업 관리] 묶음 요약표 첫 그림이 왕복 지연 아래서도 빠르고, 다시 들어오면 기다림 없이 바로 뜬다 ${width}`,async({page})=>{
 await watchBizShapes(page);
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await installBusinessNowServer(page,{});
 const RTT=Number(process.env.E2E_RTT_MS||400);
 let calls=0;
 await page.route(u=>u.origin===SB&&u.pathname!=='/auth/v1/token',async r=>{if(r.request().method()!=='OPTIONS'){calls++;await new Promise(x=>setTimeout(x,RTT))}await r.fallback()});
 await openJournal(page,width);
 await page.evaluate(()=>window.KPTURouter?.go?.('meetings',{source:'delegated'}));await expect(page.locator('#meetingsView')).toBeVisible();
 const next=page.locator('#meetingsView [data-report-week="next"]');
 for(let i=0;i<4;i++)await next.click();
 await page.evaluate(()=>{window.__from=window.__shapes.length});
 calls=0;const t0=Date.now();
 for(let i=0;i<2;i++)await next.click();
 const box=bizBox(page);
 await expect(box.locator('table[data-bp-grouped]')).toBeVisible({timeout:30000});
 const first=Date.now()-t0;
 console.log(`PERF 사업 관리 묶음 요약표 첫 그림 ${width}: ${first}ms (왕복 ${RTT}ms, 서버 호출 ${calls}번)`);
 expect(first).toBeLessThan(Number(process.env.E2E_FIRST_MAX_MS||RTT*20)); // 상한은 일부러 넉넉히(병렬 실행에서 흔들리지 않게) — 전·후 비교 숫자는 위 PERF 줄과 PR 본문에 남긴다
 const shapes=(await page.evaluate(()=>window.__shapes.slice(window.__from??0))).map(x=>JSON.parse(x));
 expect(shapes.length).toBeGreaterThan(0);
 expect(shapes.every(([grouped,heads])=>grouped&&heads[0]==='가상 묶음')).toBe(true); // 빨라도 묶음 없는 밀린 모양은 한 번도 없다
 // 다른 화면에 갔다 다시 들어오면 묵은 묶음으로 바로 그린다(양식 다시 읽기를 기다리지 않음).
 await page.evaluate(()=>window.KPTURouter?.go?.('weekly',{source:'delegated'}));
 await expect(page.locator('#journalRoot')).toHaveAttribute('data-journal-mode','week');
 const t1=Date.now();
 await page.evaluate(()=>window.KPTURouter?.go?.('meetings',{source:'delegated'}));
 await expect(box.locator('table[data-bp-grouped]')).toBeVisible({timeout:30000});
 const again=Date.now()-t1;
 console.log(`PERF 사업 관리 다시 들어옴 ${width}: ${again}ms`);
 const after=(await page.evaluate(()=>window.__shapes.slice(window.__from??0))).map(x=>JSON.parse(x));
 expect(after.every(([grouped,heads])=>grouped&&heads[0]==='가상 묶음')).toBe(true);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});
for(const width of [412,1280])test(`[사업 관리] 양식 묶음을 읽지 못하면 더 기다리지 않고 사업영역별 표 + 안내 한 줄 ${width}`,async({page})=>{
 await watchBizShapes(page);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await installBusinessNowServer(page,{});
 await page.route(SB+'/functions/v1/document-actions',r=>r.request().method()==='OPTIONS'?r.fallback():r.fulfill({status:500,json:{error:'QA failure'}}));
 await openJournal(page,width);await openBizView(page);
 const box=bizBox(page);
 await expect(box.locator('table.biz-sum-table')).toBeVisible({timeout:20000});
 await expect(box.locator('table.biz-sum-table')).not.toHaveAttribute('data-bp-grouped','');
 await expect(box.locator('table.biz-sum-table tbody th').first()).toHaveText('사업영역 가');
 await expect(box.locator('[data-bp-status]')).toContainText('양식 묶음을 읽지 못해');
 const shapes=(await page.evaluate(()=>window.__shapes)).map(x=>JSON.parse(x));
 expect(shapes.every(([grouped])=>!grouped)).toBe(true);
 expect(f.errors.filter(e=>!/400|500/.test(e))).toEqual([]);
});

// PF2-요약표빠르게(요청 #3912, 두 탭 요약표가 실사용에서 약 10초 뒤에 뜸): 요약표 첫 칸(양식 묶음)이 그 주 바탕 파일
// (드라이브 받기 + 한글 파일 풀기)을 열어야만 알 수 있어, 표가 그만큼 늦게 떴다. 이제 서버에 이미 있는 칸(그 주 첫 초안 또는 지난주 확정 파일의 칸)이
// 지금 바탕 파일과 맞으면 그 칸으로 바로 묶음을 안다. 양식 파일 받기를 아주 늦춰도 두 탭(주간 보고·사업 관리) 요약표가 처음부터 묶음 표로
// 그 받기를 기다리지 않고 뜬다(E2E_PF2_STRICT=1: 10초 지연에서 PC 1.5초·폰 CPU 4배 3초 기준). 이름·글은 합성 값.
// how='this': 그 주 주간 보고를 이미 한 번 연 주(그 주 첫 초안 칸). how='last': 그 주는 아직 안 열었고 지난주에 Web2가 만든 확정 파일이 이번 주 바탕(지난주 칸).
// how='old': 저장된 첫 초안은 있으나 지금 바탕 파일의 것인지 모르는 주(자료실에 새 확정본이 올라옴) — 그 칸의 묶음으로 먼저 그리고 파일은 뒤에서 연다.
for(const how of ['this','last','old'])for(const width of [412,1280])test(`PF2: 서버 칸(${{this:'그 주 첫 초안',last:'지난주 확정',old:'다른 바탕의 옛 초안'}[how]})으로 두 탭 요약표가 양식 파일 받기를 기다리지 않고 처음부터 묶음 표 ${width}`,async({page})=>{
 test.setTimeout(180000);
 await page.addInitScript(()=>{
  window.__pf2=[];
  const snap=()=>{for(const [k,sel] of [['weekly','#journalRoot [data-weekly-flow-cells="summary"] table.biz-sum-table'],['biz','#meetingsView #bizWeekBox table.biz-sum-table']]){const t=document.querySelector(sel);if(!t)continue;
   if(t.__pf2Old)continue;t.__pf2Week??=((k==='biz'?document.querySelector('#meetingsView #bizWeekBox'):document.querySelector('#journalRoot [data-journal-weekly-title]'))?.textContent.match(/(\d+)\.(\d+)~|(\d+)월 (\d+)일/)?.slice(1).filter(Boolean).join('.'))??'';
   const v=JSON.stringify([k,t.hasAttribute('data-bp-grouped'),[...t.querySelectorAll('tbody th')].map(x=>x.textContent.trim()),t.__pf2Week]);if(!window.__pf2.includes(v))window.__pf2.push(v)}};
  window.__pf2Reset=()=>{window.__pf2=[];for(const t of document.querySelectorAll('table.biz-sum-table'))t.__pf2Old=true}; // 이미 그려져 있던 표(앞 주)는 빼고, 그 뒤 새로 그린 표만 본다
  new MutationObserver(snap).observe(document,{subtree:true,childList:true,characterData:true});
 });
 const team={summary:[{area:['가상 묶음'],rows:[{task:['사업영역 가'],progress:['- 지난 글'],owner:['가상 담당']},{task:['남의 칸'],progress:['- 남의 글'],owner:['다른 담당']}]}]};
 const f=await weekLinesFixture(page,{width,hwpx:true,team});
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 const now=(id,space,week,body)=>({id,workspace_id:'w',space_id:space,week_start:week,body,owner_text:'',updated_at:'2026-11-10T00:00:00Z'});
 await installBusinessNowServer(page,{now:[now('n1','wa1','2026-11-09','가상 가-1 상황'),now('n3','wb1','2026-11-16','가상 나-1 상황')]});
 // ① 지난번에 주간 보고를 한 번 연 상태(그 주 첫 초안 칸이 서버에 저장됨) — 양식 파일은 이때 한 번 열린다.
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const wheads=page.locator('#journalRoot [data-weekly-flow-cells="summary"] [data-biz-summary-box] table[data-bp-grouped] tbody th');
 await expect(wheads).toHaveText(['가상 묶음','사업영역 나']);
 await expect.poll(()=>f.exec.rows.find(r=>r.week_start==='2026-11-16')?.draft?.proposed?.base?.document_id,{timeout:15000}).toBe('doc-team');
 if(how!=='this'){
  // 이번 주 칸을 지우고, 같은 칸을 지난주(11.9) 칸 + 지난주 확정 파일 id(= 이번 주 바탕 doc-team)로 옮긴다.
  const row=f.exec.rows.find(r=>r.week_start==='2026-11-16'),p=row.draft.proposed;delete row.draft.proposed;
  let prev=f.exec.rows.find(r=>r.week_start==='2026-11-09');
  if(!prev){prev={id:'x-prev',workspace_id:'w',week_start:'2026-11-09',items:[],carried_at:null,draft:null,draft_saved_at:null,updated_at:'2026-11-10T00:00:00Z'};f.exec.rows.push(prev)}
  prev.draft={...(prev.draft??{v:1,base:null,me:'',me_from:'',date:'',rows:[],titles:[]}),proposed:{...p,base:{from:'confirmed',document_id:'doc-prev'}},...(how==='last'?{confirmed:{document_id:'doc-team',at:'2026-11-14T00:00:00.000Z'}}:{})};
 }
 // ② 새로 들어온다. 양식 파일 받기는 10초(실사용 드라이브 받기·한글 풀기 흉내), 폰은 CPU 4배.
 // 기본(CI 병렬 실행)은 30초로 아주 늦춰 '파일을 기다렸나'를 크게 가른다(상한 = 그 절반). E2E_PF2_STRICT=1 은 10초 + 숫자 기준(PC 1.5초·폰 3초)으로 혼자 돌려 잰다.
 const STRICT=!!process.env.E2E_PF2_STRICT,LATE=STRICT?10000:30000;
 await page.route(SB+'/functions/v1/document-actions',async r=>{if(r.request().method()!=='OPTIONS')await new Promise(x=>setTimeout(x,LATE));await r.fallback()});
 await page.reload();
 // 폰은 잰 누름 동안만 CPU 4배(화면 모듈 처음 받기는 재는 구간 밖).
 const cdp=await page.context().newCDPSession(page);
 const cpu=rate=>width<761?cdp.send('Emulation.setCPUThrottlingRate',{rate}):null;
 const limit=STRICT?(width<761?3000:1500):LATE/2;
 await openJournal(page,width);
 // 사업 관리 '이번 주' 요약표 먼저(주간 보고 상자가 양식 파일을 받아 두기 전).
 await page.evaluate(()=>window.KPTURouter?.go?.('meetings',{source:'delegated'}));await expect(page.locator('#meetingsView')).toBeVisible();
 const next=page.locator('#meetingsView [data-report-week="next"]');
 for(let i=0;i<4;i++)await next.click(); // 11.2 주(옛 보고 — 묶음 없는 표가 맞는 주)까지
 await expect(bizBox(page).locator('table.biz-sum-table:not([data-bp-grouped])')).toBeVisible();
 await page.evaluate(()=>window.__pf2Reset()); // 여기서부터 보기: 11.9·11.16 주는 처음부터 묶음 표만
 await next.click();
 await cpu(4);
 let t0=Date.now();
 await next.click();
 const bheads=bizBox(page).locator('table[data-bp-grouped] tbody th');
 await expect(bheads).toHaveText(['가상 묶음','사업영역 나'],{timeout:LATE+20000});
 const bizMs=Date.now()-t0;
 await cpu(1);
 // 주간 보고 2. 1) 요약표(같은 주).
 await openWeekly(page);
 for(let i=0;i<5;i++)await page.locator('#journalRoot [data-journal-next]').click();
 await cpu(4);
 t0=Date.now();
 await page.locator('#journalRoot [data-journal-next]').click();
 await expect(wheads).toHaveText(['가상 묶음','사업영역 나'],{timeout:LATE+20000});
 const weeklyMs=Date.now()-t0;
 await cpu(1);
 console.log(`PERF PF2 요약표 첫 그림 ${width}: 주간 보고 ${weeklyMs}ms · 사업 관리 ${bizMs}ms (양식 파일 받기 ${LATE}ms)`);
 expect(weeklyMs).toBeLessThan(limit);
 expect(bizMs).toBeLessThan(limit);
 // 한 번에 최종 모양: 두 탭 모두 묶음 없는 표를 한 번도 그리지 않았다(11.16 주 — 11.9 주 표는 같은 묶음 모양).
 // 표마다 처음 보인 때의 주(머리 주 이름)를 붙여 둔다 — 앞 주(11.2 옛 보고, 묶음 없는 표가 맞음)가 늦게 그려진 것은 뺀다.
 const shapes=(await page.evaluate(()=>window.__pf2)).map(x=>JSON.parse(x)).filter(([,,,wk])=>/^11\.(9|16)$/.test(wk));
 expect(shapes.length).toBeGreaterThan(0);
 expect(shapes.filter(([,grouped])=>!grouped)).toEqual([]);
 expect(f.errors.filter(e=>!/400/.test(e))).toEqual([]);
});

// 기다림의 끝: 사업 목록을 못 읽으면 2. 1) 요약표가 회색 줄로 남지 않고 실패 한 줄 + [다시], 누르면 다시 읽어 표가 뜬다.
for(const width of [412,1280])test(`[주간 정리] 요약표: 사업 목록을 못 읽으면 회색 줄 대신 실패 안내와 [다시] → 누르면 표 ${width}`,async({page})=>{
 const f=await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&['/rest/v1/app_report_line_marks','/rest/v1/app_report_snapshots'].includes(u.pathname),r=>r.fulfill({json:[]}));
 await installBusinessNowServer(page,{});
 f.catalog.fail=true;
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const box=page.locator('#journalRoot [data-weekly-flow-cells="summary"]');
 await expect(box.locator('[data-wait-fail]')).toContainText('불러오지 못했어요');
 await expect(box.locator('[data-wait]')).toHaveCount(0);
 f.catalog.fail=false;
 await box.locator('[data-bp-reload]').click();
 await expect(box.locator('table.biz-sum-table tbody th').first()).toBeVisible();
 await expect(box.locator('[data-wait-fail]')).toHaveCount(0);
});
// 4. 조직보고: 기록을 못 읽으면 실패 한 줄 + [다시].
for(const width of [412,1280])test(`[주간 정리] 4. 조직보고: 기록을 못 읽으면 [다시]로 다시 읽는다 ${width}`,async({page})=>{
 await weekLinesFixture(page,{width,hwpx:true});
 let fail=true;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',r=>fail?r.fulfill({status:500,json:{message:'QA failure'}}):r.fulfill({json:[]}));
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.fulfill({json:[]}));
 await installBusinessNowServer(page,{});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 await expect(orgTable(page).locator('[data-wait-fail]')).toContainText('조직보고를 불러오지 못했어요');
 fail=false;
 await orgTable(page).locator('[data-rw-reload]').click();
 await expect(orgRow(page,OA)).toBeVisible();
 await expect(orgTable(page).locator('[data-wait-fail]')).toHaveCount(0);
});

// 주간 보고의 표 제목(머리 칸·줄 이름)은 한 낱말이 두 줄로 끊기거나 …로 잘리지 않는다. 폰 폭 '1) 요약' 표 1·2·4열 세로 글씨는 사용자 결정(weekly-table-phone-cols.spec.mjs)이라 세지 않는다.
for(const width of [344,412,880,1280])test(`[주간 정리] 표 제목이 한 낱말 안에서 끊기거나 잘리지 않는다 ${width}`,async({page})=>{
 await weekLinesFixture(page,{width,hwpx:true});
 await page.route(u=>u.origin===SB&&['/rest/v1/app_report_line_marks','/rest/v1/app_report_snapshots'].includes(u.pathname),r=>r.fulfill({json:[]}));
 await installBusinessNowServer(page,{});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const root=page.locator('#journalRoot .journal-weekly-body');
 await expect(orgRow(page,OA)).toBeVisible();await expect(root.locator('table.biz-sum-table [data-bp-cell="progress"]').first()).toBeVisible();
 const measure=()=>root.evaluate(el=>{
  const seen=[],bad=[];
  for(const th of el.querySelectorAll('table th')){
   const walk=document.createTreeWalker(th,NodeFilter.SHOW_TEXT);
   for(let n=walk.nextNode();n;n=walk.nextNode()){
    const box=n.parentElement;
    if(!box.getClientRects().length||box.closest('.a11y-only,.row-more')||getComputedStyle(box).writingMode!=='horizontal-tb')continue;
    for(const m of n.data.matchAll(/\S+/g)){
     const r=document.createRange();r.setStart(n,m.index);r.setEnd(n,m.index+m[0].length);
     if(!seen.includes(m[0]))seen.push(m[0]);
     if(new Set([...r.getClientRects()].filter(x=>x.width>0).map(x=>Math.round(x.top))).size>1)bad.push(`끊김: ${m[0]}`);
    }
    if(n.data.trim()&&getComputedStyle(box).overflowX==='hidden'&&box.scrollWidth>box.clientWidth)bad.push(`잘림: ${n.data.trim()}`);
   }
  }
  return {seen,bad};
 });
 await expect.poll(async()=>(await measure()).bad).toEqual([]);
 const {seen}=await measure();
 for(const t of [...(width>760?['안건','설명','참석','조직현황','담당']:[]),'진행','노동조합'])expect(seen).toContain(t);
});

// WEEKLY-줄눌러고치기(이슈 #3818, 사용자 12/8 "주간 보고 담당조직별 줄·5. 주요 일정 줄도 눌러서 바로 고치기"): 줄 ⋯ 메뉴를 거치지 않고
// 줄 글을 누르면 그 자리에서 바로 고치고, 바깥을 누르면 서버에 저장한다. 고친 게 없으면 저장 요청 없이 닫고, 실패하면 쓰던 글 그대로 + 알림 + 다시 나가면 다시 시도.
// 조직 줄(record-window-view.js)·5. 주요 일정 달력 줄(journal-hwpx.js)·손으로 더한 줄(weekly-hand-lines.js). 이름·글은 합성 값.
for(const width of [412,1280])test(`WEEKLY-줄눌러고치기: 4. 조직보고 줄 글을 누르면 바로 고치고 바깥을 누르면 저장, 안 고치면 요청 없음, 실패하면 그대로 ${width}`,async({page})=>{
 test.setTimeout(90000);
 const f=await weekLinesFixture(page,{width,hwpx:true});
 const marks=[],markWrites=[];let seq=0,fail=false;
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_line_marks',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,m=req.method(),eq=k=>(q.get(k)||'').replace(/^eq\./,'');
  if(m!=='GET'&&fail)return r.fulfill({status:500,json:{message:'x'}});
  if(m==='GET'){const sec=eq('section');return r.fulfill({json:marks.filter(x=>x.section===sec)})}
  if(m==='POST'){const b=req.postDataJSON();markWrites.push({m,...b});const row={id:'mk'+(++seq),report_body:null,choice:null,detail:null,updated_at:'2026-11-19T01:00:00Z',...b};marks.push(row);return r.fulfill({status:201,json:[row]})}
  if(m==='PATCH'){const b=req.postDataJSON();markWrites.push({m,id:eq('id'),...b});const hit=marks.filter(x=>x.id===eq('id'));hit.forEach(x=>Object.assign(x,b));return r.fulfill({json:hit})}
  return r.fulfill({status:405,json:{}});
 });
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_report_snapshots',r=>r.request().method()==='GET'?r.fulfill({json:[]}):r.fulfill({status:405,json:{}}));
 f.more.orgUpdates.push({id:'u-1',organization_id:OA,occurred_at:'2026-11-17T03:00:00Z',raw_text:'가상 교섭 경과 보고',detail_text:null,doc:null,end_day:null,source_kind:null,created_at:'2026-11-17T03:00:00Z'});
 await openJournal(page,width);await openWeekly(page);
 for(let i=0;i<6;i++)await page.locator('#journalRoot [data-journal-next]').click();
 const row=orgRow(page,OA),line=row.locator('.rw-line',{hasText:'가상 교섭 경과 보고'}),box=row.locator('[data-rw-edit-box]'),outside=row.locator('th').first();
 await expect(line).toBeVisible({timeout:15000});
 // 1) 줄 글을 누르면(⋯ 메뉴 없이) 그 자리에 고치는 상자가 열리고 글 칸에 초점.
 await line.locator('[data-rw-edit]').first().click();
 await expect(box).toHaveCount(1);
 await expect(row.locator('[data-rw-field="body"]')).toBeFocused();
 await expect(row.locator('[data-rw-field="body"]')).toHaveValue('가상 교섭 경과 보고');
 // 2) 안 고치고 바깥을 누르면 저장 요청 없이 조용히 닫힌다.
 await outside.click();
 await expect(box).toHaveCount(0);
 expect(markWrites).toEqual([]);
 // 3) 고친 뒤 바깥을 누르면 서버(그 주 표시)에 저장되고 줄 글이 바뀐다. 원래 기록은 그대로.
 await line.locator('[data-rw-edit]').first().click();
 await row.locator('[data-rw-field="body"]').fill('가상 교섭 경과 보고 — 쟁점 2건');
 await outside.click();
 await expect(row.locator('.rw-line',{hasText:'쟁점 2건'})).toBeVisible();
 await expect(box).toHaveCount(0);
 expect(markWrites.at(-1)).toMatchObject({m:'POST',section:'org',ref_key:'u-1',report_body:'가상 교섭 경과 보고 — 쟁점 2건'});
 expect(f.more.orgUpdates.find(u=>u.id==='u-1').raw_text).toBe('가상 교섭 경과 보고');
 // 4) 저장이 실패하면 쓰던 글은 상자에 그대로 + 알림, 서버가 되살아난 뒤 다시 나가면 저장된다.
 fail=true;
 await row.locator('.rw-line',{hasText:'쟁점 2건'}).locator('[data-rw-edit]').first().click();
 await row.locator('[data-rw-field="body"]').fill('가상 교섭 경과 보고 — 쟁점 3건');
 await outside.click();
 await expect(orgTable(page).locator('[data-wl-status]')).toContainText('저장하지 못했어요');
 await expect(row.locator('[data-rw-field="body"]')).toHaveValue('가상 교섭 경과 보고 — 쟁점 3건');
 await expect(row.locator('[data-rw-field="body"]')).toBeFocused();
 fail=false;
 await outside.click();
 await expect(row.locator('.rw-line',{hasText:'쟁점 3건'})).toBeVisible();
 await expect(box).toHaveCount(0);
 expect(markWrites.at(-1)).toMatchObject({m:'PATCH',report_body:'가상 교섭 경과 보고 — 쟁점 3건'});
 // 5) Esc 는 쓰던 글을 버리고 닫는다(저장 요청 없음).
 const n=markWrites.length;
 await row.locator('.rw-line',{hasText:'쟁점 3건'}).locator('[data-rw-edit]').first().click();
 await row.locator('[data-rw-field="body"]').fill('버릴 글');await row.locator('[data-rw-field="body"]').press('Escape');
 await expect(box).toHaveCount(0);
 await expect(row.locator('.rw-line',{hasText:'쟁점 3건'})).toBeVisible();
 expect(markWrites).toHaveLength(n);
 // 6) 줄 ⋯ 메뉴의 다른 항목은 그대로(수정·빼기·기록 열기·기록 삭제).
 await row.locator('.rw-line',{hasText:'쟁점 3건'}).locator('summary').click();
 await expect(row.locator('.rw-line',{hasText:'쟁점 3건'}).locator('.row-more button')).toContainText(['수정','빼기','기록 열기','기록 삭제']);
 expect(f.errors.filter(e=>!/400|500/.test(e))).toEqual([]);
});

for(const [width,height] of [[412,900],[1280,900]])test(`WEEKLY-줄눌러고치기: 5. 주요 일정 줄을 누르면 그 자리에서 고치고 바깥을 누르면 서버에 저장, 안 고치면 저장 없음, ⋯ [일정 열기] ${width}`,async({page})=>{
 const f=await memoryFixture(page,{width,height,events:[
  {id:'pm',title:'가상 둘째 일정',start:'2026-10-13T14:00:00+09:00',end:'2026-10-13T15:00:00+09:00',calendarId:'c'},
 ]});
 await openJournal(page,width);await openWeekly(page);await openDraft(page);
 const cal=weekly(page,'calendar'),week=()=>f.exec.rows.find(r=>r.week_start==='2026-10-05');
 const day=cal.locator('tr[data-journal-schedule-day="2026-10-13"]'),outside=day.locator('th');
 await day.evaluate(e=>e.scrollIntoView({block:'center'}));
 // 1) 내용 글을 누르면(⋯ 없이) 그 줄 자리에 고치는 칸이 열린다.
 await day.locator('.journal-weekly-open').click();
 await expect(schedForm(page)).toBeVisible();
 // 2) 안 고치고 바깥을 누르면 저장 없이 닫힌다.
 await outside.click();
 await expect(schedForm(page)).toHaveCount(0);
 expect(week()?.draft?.titles??[]).toEqual([]);
 // 3) 줄의 시간 칸(빈 곳)을 눌러도 같은 칸이 열리고, 고친 뒤 바깥을 누르면 서버 임시저장에 한 번 저장.
 await day.locator('.journal-sched-time').click();
 await expect(schedForm(page)).toBeVisible();
 await schedField(page,'place').fill('가상 별관');
 await outside.click();
 await expect(schedForm(page)).toHaveCount(0);
 await expect.poll(()=>week()?.draft?.titles,{timeout:15000}).toEqual([{event:'c:pm',title:'가상 둘째 일정',place:'가상 별관'}]);
 await expect.poll(()=>schedText(day.locator('.journal-weekly-what'))).toEqual(['14:00 / 가상 둘째 일정 / 가상 별관']);
 // 4) [취소]는 쓰던 글을 버린다(바깥 누름 저장과 섞이지 않음).
 await day.locator('.journal-weekly-open').click();
 await schedField(page,'place').fill('가상 버릴 곳');
 await schedForm(page).locator('[data-journal-sched-cancel]').click();
 await expect(schedForm(page)).toHaveCount(0);
 expect(week()?.draft?.titles).toEqual([{event:'c:pm',title:'가상 둘째 일정',place:'가상 별관'}]);
 // 5) 줄 ⋯: 수정·일정 열기·빼기(일정 열기는 누르기가 고치기가 되며 ⋯로 옮김).
 await day.locator('details.row-more summary').click();
 await expect(day.locator('details.row-more button')).toContainText(['수정','일정 열기','빼기']);
 await expect(day.locator('details.row-more [data-journal-weekly-event]')).toHaveCount(1);
 expect(f.errors.filter(e=>!/400|429|500|503/.test(e))).toEqual([]);
});

// DAY-합치기(요청 #4273): 홈 '오늘 한 일' = 그날 일기. 일기 글의 줄이 홈에 보이고, 홈에서 더한 줄은 그 글 뒤에 붙고(다른 줄·빈 줄 그대로),
// 일기에서 고친 글은 홈에 그대로 보이고, 홈 [사진]은 그날 일기에 사진을 넣는다(일기 화면과 같은 basket-files 길, note_id = 그 일기).
// 모두 합성 자료. 폰 412·폴드 884·PC 1280.
for(const width of [412,884,1280]){
 test(`DAY-합치기: 일기 글이 오늘 한 일 줄, 홈에서 더한 줄은 일기 끝에, 일기 수정이 홈에, [사진]은 일기에 ${width}`,async({page})=>{
  const f=await fixture(page,{width});
  f.rows.push({id:'dd6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'가짜 일기 첫 문단\n\n가짜 둘째 문단',occurred_at:at,created_at:at,updated_at:'2026-10-06T00:50:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
  const uploads=[];
  await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',async r=>{
   const req=r.request(),url=new URL(req.url());
   if(url.searchParams.get('action')==='photo')return r.fulfill({status:200,contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')});
   if(req.method()!=='POST')return r.fulfill({status:404,json:{}});
   const raw=req.postDataBuffer()?.toString('latin1')||'',noteId=raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1];
   uploads.push(noteId);
   const row=f.rows.find(x=>x.id===noteId);if(!row)return r.fulfill({status:404,json:{code:'note_not_found'}});
   row.attachments=[...(row.attachments||[]),{drive_file_id:'ph'+uploads.length,file_name:'a.jpg',mime_type:'image/jpeg',size_bytes:10}];row.updated_at='2026-10-06T03:00:0'+uploads.length+'Z';
   return r.fulfill({json:{ok:true,note_id:row.id,attachments:row.attachments}});
  });
  await openJournal(page,width);
  // 일기 글의 줄(빈 줄 빼고)은 링크의 줄 수로만 보인다(홈에는 줄 목록·글이 없다).
  await dayLink(page,2);await expect(page.locator('#journalRoot')).not.toContainText('가짜 일기 첫 문단');
  const input=page.locator('#journalRoot [data-journal-input]');
  await input.fill('홈에서 쓴 가짜 줄');await input.press('Enter');
  await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('한 줄을 저장했어요.');
  // 원본은 일기 하나: 업무일지 행을 새로 만들지 않고 그 일기 글 끝에 붙는다(빈 줄 그대로).
  expect(f.writes.at(-1)).toMatchObject({method:'PATCH',query:{id:'eq.dd6',kind:'eq.diary'}});
  expect(work(f,'2026-10-06').raw_text).toBe('가짜 일기 첫 문단\n\n가짜 둘째 문단\n홈에서 쓴 가짜 줄');
  expect(f.rows.some(r=>r.kind==='work')).toBe(false);
  // 일기 화면에서 글을 고친 것(같은 행)은 홈을 다시 열면 그대로 보인다.
  const row=work(f,'2026-10-06');row.raw_text='가짜 일기 첫 문단 고침\n\n가짜 둘째 문단\n홈에서 쓴 가짜 줄';row.updated_at='2026-10-06T02:30:00Z';
  await date(page,'2026-10-07').click();await page.reload();await openJournal(page,width);
  await dayLink(page,3);
  // 홈 [사진]: 그날 일기에 사진을 넣는다.
  const photo=page.locator('#journalRoot [data-journal-add-photo]');
  await expect(photo).toBeVisible();await expect(photo).toHaveAttribute('aria-label','사진');await expect(photo.locator('svg')).toHaveCount(1);
  const chooser=page.waitForEvent('filechooser');await photo.click();
  await (await chooser).setFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')});
  await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('일기에 사진 1장 넣었어요.');
  expect(uploads).toEqual(['dd6']);
  expect(work(f,'2026-10-06').attachments).toHaveLength(1);
  // 줄 수는 그대로(사진은 줄이 아니다).
  await dayLink(page,3);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(f.errors.filter(e=>!/400|404|429|500|503/.test(e))).toEqual([]);
 });
}

test('DAY-합치기: 일기가 없는 날 홈 [사진]은 사진 자리 글로 일기를 만들고 사진을 넣은 뒤 자리 글을 비운다',async({page})=>{
 const f=await fixture(page,{width:412});
 const uploads=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/basket-files',async r=>{
  const req=r.request();if(req.method()!=='POST')return r.fulfill({status:404,json:{}});
  const raw=req.postDataBuffer()?.toString('latin1')||'',noteId=raw.match(/name="note_id"\r\n\r\n([^\r]+)/)?.[1];uploads.push(noteId);
  const row=f.rows.find(x=>x.id===noteId);row.attachments=[{drive_file_id:'ph1',file_name:'a.jpg',mime_type:'image/jpeg',size_bytes:10}];row.updated_at='2026-10-06T03:00:09Z';
  return r.fulfill({json:{ok:true,note_id:row.id,attachments:row.attachments}});
 });
 await openJournal(page,412);
 await dayLink(page,0);
 const chooser=page.waitForEvent('filechooser');await page.locator('#journalRoot [data-journal-add-photo]').click();
 await (await chooser).setFiles({name:'a.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64')});
 await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('일기에 사진 1장 넣었어요.');
 const made=work(f,'2026-10-06');
 expect(f.writes[0]).toMatchObject({method:'POST',body:{kind:'diary',journal_day:'2026-10-06',raw_text:' ',ai_export_allowed:true}});
 expect(uploads).toEqual([made.id]);
 expect(made.raw_text).toBe('');expect(made.attachments).toHaveLength(1);
 await dayLink(page,0);
});

// HOMEFOLD2(사용자 "이거 홈화면에서 보여주지 말고 그냥 오늘 일기로 가는 링크만 가능하게" · "사진은 이모티콘으로 / 저장 맨 우측" · "입력칸은 안잠궈"): 홈 오늘 한 일.
// ① 홈에는 일기 줄 목록(글·'[사진]' 줄 포함)을 그리지 않는다 — 머리 오른쪽 링크 하나('오늘 일기 ›', 줄이 있으면 'N줄'), 누르면 그날 일기 화면, 뒤로가기는 홈.
// ② 입력칸 오른쪽 단추 차례 = [📷(아이콘, 테두리 없음)] → [저장](맨 오른쪽). ③ 일기가 잠겨 있어도 입력·사진·저장은 켜져 있고, 링크만 있다(글은 읽지 않음).
const LONG='가짜 긴 문단입니다 '.repeat(40).trim();
for(const width of [412,884,1280]){
 test(`HOMEFOLD2: 홈에 줄 목록 없음·링크 하나(줄 수), 누르면 그날 일기 화면·뒤로가기는 홈, 단추 차례 📷→저장 ${width}`,async({page})=>{
  const f=await fixture(page,{width});
  f.rows.push({id:'dd6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:`${LONG}\n[사진]\n짧은 줄`,occurred_at:at,created_at:at,updated_at:'2026-10-06T00:50:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
  await openJournal(page,width);
  // 줄 목록·글은 홈에 없다. 링크는 하나.
  await noList(page);
  await expect(page.locator('#journalRoot')).not.toContainText('가짜 긴 문단입니다');
  await expect(page.locator('#journalRoot [data-journal-done-day] .journal-line-text, #journalRoot [data-journal-done-day] .journal-line-item')).toHaveCount(0);
  await expect(page.locator('#journalRoot [data-journal-diary-open]')).toHaveCount(1);
  await dayLink(page,3);
  // CAMPOS(요청 4407, 시안 '가'): 📷는 입력칸 안 오른쪽 아래 테두리 없는 아이콘, [저장]은 칸 아래 줄 오른쪽 글자 단추(글자 수는 같은 줄 왼쪽).
  const line=page.locator('#journalRoot [data-journal-line]');
  const photo=line.locator('[data-journal-add-photo]'),save=line.locator('[data-journal-save]'),box=line.locator('.ds-iline-box'),count=line.locator('[data-journal-count]');
  await expect(photo).toHaveAttribute('aria-label','사진');
  await expect(photo.locator('svg')).toHaveCount(1);
  await expect(photo).toHaveCSS('border-top-color','rgba(0, 0, 0, 0)');
  await expect(box.locator('[data-journal-add-photo]')).toHaveCount(1); // 칸 안
  await expect(line.locator('.ds-iline-meta [data-journal-save]')).toHaveCount(1); // 칸 아래 줄
  const pb=await photo.boundingBox(),sb=await save.boundingBox(),ib=await line.locator('textarea').boundingBox(),cb=await count.boundingBox();
  expect(pb.x).toBeGreaterThanOrEqual(ib.x);expect(pb.x+pb.width).toBeLessThanOrEqual(ib.x+ib.width+0.5);
  expect(pb.y).toBeGreaterThanOrEqual(ib.y);expect(pb.y+pb.height).toBeLessThanOrEqual(ib.y+ib.height+0.5);
  expect(ib.x+ib.width-(pb.x+pb.width)).toBeLessThanOrEqual(8); // 오른쪽 끝
  expect(ib.y+ib.height-(pb.y+pb.height)).toBeLessThanOrEqual(8); // 아래 끝
  expect(sb.y).toBeGreaterThanOrEqual(ib.y+ib.height-0.5); // [저장]은 칸 아래
  expect(sb.x+sb.width).toBeGreaterThan(ib.x+ib.width-16);expect(cb.x+cb.width).toBeLessThan(sb.x); // 오른쪽 끝, 글자 수는 그 왼쪽 같은 줄
  expect(Math.abs((cb.y+cb.height/2)-(sb.y+sb.height/2))).toBeLessThan(8);
  // 링크: 머리 줄 오른쪽(제목과 같은 줄), 가로 넘침 없음.
  const lb=await diaryLink(page).boundingBox(),hb=await page.locator('#journalDoneTitle').boundingBox();
  expect(lb.x).toBeGreaterThan(hb.x+hb.width);expect(Math.abs((lb.y+lb.height/2)-(hb.y+hb.height/2))).toBeLessThan(8);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(f.errors.filter(e=>!/400|404|429|500|503/.test(e))).toEqual([]);
  // 누르면 그 날 일기 화면, 뒤로가기는 홈.
  await diaryLink(page).click();
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter?.current)).toBe('diary');
  await expect(page.locator('#homeView')).toBeHidden();
  // 공용 원문 열기 이동(openFrom)이라 일기 화면이 여는 그날 상세(diary-day 겹)가 같은 기록 칸을 이어받아, 뒤로가기 한 번이면 홈이다.
  await page.goBack();
  await expect.poll(()=>page.evaluate(()=>window.KPTURouter?.current)).toBe('home');
  await expect(page.locator('#homeView')).toBeVisible();
 });
}

for(const width of [412,1280]){
 test(`HOMEFOLD2: 일기가 잠겨 있어도 입력·사진·저장은 되고 홈에는 링크만(글은 읽지 않음) ${width}`,async({page})=>{
  const routes=async()=>{
   await page.route(u=>u.origin===SB&&u.pathname.startsWith('/rest/v1/rpc/app_lock_'),r=>{
    const name=new URL(r.request().url()).pathname.split('/').pop();
    if(name==='app_lock_read')return r.fulfill({json:{has_pin:true,features:['diary'],relock:'5m',left:5,blocked_until:null}});
    if(name==='app_lock_note_folders')return r.fulfill({json:{folders:[],covered:[],top_names:[]}});
    return r.fulfill({status:404,body:''});
   });
  };
  const f=await fixture(page,{width,beforeLoad:routes});
  f.rows.push({id:'dd6',workspace_id:'w',kind:'diary',title:null,journal_day:'2026-10-06',raw_text:'가짜 잠긴 첫 문단',occurred_at:at,created_at:at,updated_at:'2026-10-06T00:50:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}});
  await openJournal(page,width);
  const input=page.locator('#journalRoot [data-journal-input]');
  // 잠겨 있으면 링크 글자만(줄 수도 글도 읽지 않음). 입력칸·[📷]·[저장]은 켜져 있다.
  await noList(page);
  await dayLink(page,0);
  await expect(page.locator('#journalRoot')).not.toContainText('가짜 잠긴 첫 문단');
  await expect(input).toBeEnabled();
  await expect(page.locator('#journalRoot [data-journal-add-photo]')).toBeEnabled();
  await expect(page.locator('#journalRoot [data-journal-save]')).toBeEnabled();
  // 입력칸을 누르면 커서가 들어간다.
  await input.click();
  expect(await input.evaluate(el=>document.activeElement===el)).toBe(true);
  // 더하기: 같은 저장 길(일기 글 끝에 한 줄) — 잠금은 풀지 않고, 알림만 '더했어요', 링크는 잠긴 글자 그대로.
  await input.fill('잠겨 있어도 더한 가짜 줄');await input.press('Enter');
  await expect(page.locator('#journalRoot [data-journal-line-status]')).toHaveText('일기에 더했어요.');
  expect(work(f,'2026-10-06').raw_text).toBe('가짜 잠긴 첫 문단\n잠겨 있어도 더한 가짜 줄');
  expect(f.rows.filter(r=>r.kind==='diary'&&r.journal_day==='2026-10-06')).toHaveLength(1);
  await dayLink(page,0);
  await expect(page.locator('#journalRoot')).not.toContainText('잠겨 있어도 더한 가짜 줄');
  await expect(input).toHaveValue('');
  expect(f.errors.filter(e=>!/400|404|429|500|503/.test(e))).toEqual([]);
 });
}
