// REC-한회의로잇기 6번 확인(S57-22, 설계 docs/design/rec-join.md 2절)과 PR-0 '초안 지키기'(S59-6, 2-3절).
// S57-22가 적어 둔 '고치기 전 동작'(저장 안 한 초안이 묻지 않고 사라짐)을 PR-0의 새 동작으로 바꾼 시험이다(지우거나 건너뛰지 않음):
// ① 저장 안 한 초안 창을 닫을 때 묻고, 닫은 초안은 띠 [초안 열기]로 다시 연다. '열었음'(job_opened)은 저장할 때 그 보고 id와 함께만.
// ② 녹음 중 입력 창에 직접 쓰던 글이 있으면 정리 결과가 창을 비우기 전에 묻는다(두면 쓰던 글 그대로 · 결과는 띠에).
// ③ 녹음 결과 창에 다른 녹음 결과가 오면 묻고, 새로 열기를 고르면 앞 결과는 '버림'으로 '열었음'(보고 id 없이).
// ④ 폰: 뒤로가기로 닫을 때도 묻고, 두기로 하면 창과 뒤로가기 칸이 그대로다.
// V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제'): 녹음기로 여는 ①②③은 기능과 함께 지웠고, 녹음과 무관한 ④(쓰던 보고 지키기)만 남는다.
// 운영 서버는 쓰지 않는다: 가짜 Supabase(page.route). 글은 모두 가짜다.
import {test,expect} from '@playwright/test';
import { openSignedIn } from './helpers/session-login.mjs';
import {appOrigin} from './helpers/test-origin.mjs';
import {answerAsk} from './helpers/small-notice.mjs';

import {fillRecordText} from './helpers/record-doc.mjs';
test.use({timezoneId:'Asia/Seoul'});

const BASE=appOrigin;
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const SESSION=n=>`00000000-0000-4000-8000-0000000000a${n}`;
const JOB=n=>`00000000-0000-4000-8000-0000000000b${n}`;
const WORD=['','첫','둘째'];
const MEETING='00000000-0000-4000-8000-0000000000c1';

// 가짜 서버: 녹음마다 다른 session → 다른 서버 정리 작업 → 다른 결과 글(첫·둘째). 보고를 쓰는 요청(app_meetings POST·PATCH·DELETE)은 세고,
// POST(저장)는 만든 보고 한 줄(가짜 id)을 돌려준다.
async function mock(page){
  const calls=[],meetingPosts=calls.meetingPosts=[];
  let recordings=0;
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'rec-access',refresh_token:'rec-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'rec-user'}});
    if(path==='/auth/v1/user')return ok({id:'rec-user',email:'rec@example.org',user_metadata:{display_name:'녹음 QA'}});
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'rec-ws',user_id:'rec-user',role:'owner',email:'rec@example.org',workspace:{id:'rec-ws',name:'QA Workspace'}}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'rec-ws',name:'QA Workspace'}]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:'rec-user',display_name:'녹음 QA'}]);
    if(path==='/rest/v1/app_meetings'){if(method==='POST'||method==='PATCH'||method==='DELETE')meetingPosts.push(method);return ok(method==='POST'?[{id:MEETING,workspace_id:'rec-ws',title:'가짜 회의',series_name:'가짜 회의',meeting_at:'2026-10-29T06:00:00Z',activity_kind:'meeting'}]:[])}
    if(path==='/functions/v1/meeting-transcribe'){
      const action=url.searchParams.get('action');
      const body=action==='rec_piece'?null:(()=>{try{return JSON.parse(req.postData()||'{}')}catch{return {}}})();
      calls.push({action,body});
      if(action==='rec_pending')return ok({ok:true,sessions:[],live:[]});
      if(action==='rec_start'){const n=body.session_id?recordings:++recordings;return ok({ok:true,recording_id:`00000000-0000-4000-8000-00000000000${n}`,session_id:body.session_id||SESSION(n),segment_no:1,piece_seconds:300,segment_seconds:3540})}
      if(action==='rec_piece')return ok({ok:true,pieces:1});
      if(action==='config')return ok({ok:true,ready:true});
      if(action==='job_list')return ok({ok:true,jobs:[]});
      if(action==='job_start'){const n=body.session_id===SESSION(2)?2:1;return ok({ok:true,job:{id:JOB(n),kind:'recording',status:'queued',stage:'combine',session_id:body.session_id,parts_done:0,parts_total:0,step_no:0,step_total:0,jobs:[]}})}
      if(action==='job_read'){const n=body.job_id===JOB(2)?2:1,w=WORD[n];return ok({ok:true,job:{id:JOB(n),kind:'recording',status:'done',stage:'done',session_id:SESSION(n),
        created_at:'2026-10-29T06:10:00Z',seconds:600,jobs:[`00000000-0000-4000-8000-0000000000j${n}`],parts_done:1,parts_total:1,step_no:1,step_total:1,
        transcript_text:`가짜 ${w} 녹음 전문입니다.`,
        draft:{decisions:`가짜 ${w} 결정`,information:`가짜 ${w} 공유`,actions:[],meeting_date:'',attendees:[]}}})}
      return ok({ok:true});
    }
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path==='/functions/v1/google-tasks')return ok({tasks:[],needs_reconnect:false});
    if(path==='/functions/v1/push-notifications')return ok({enabled:false,web_enabled:false,native_enabled:false,public_key:'qa'});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path.startsWith('/rest/v1/')||path.startsWith('/functions/v1/'))return ok([]);
    return ok({});
  });
  return calls;
}

async function signIn(page){
  const calls=await mock(page);
  const returnTo=`${BASE}/app/?view=meetings`;
  await openSignedIn(page, returnTo, 'rec@example.org');
  await expect(page.locator('#meetingsView')).toBeVisible({timeout:10000});
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
  return calls;
}
const recCalls=(calls,action)=>calls.filter(c=>c.action===action);

const askBox=page=>page.locator('.kptu-ask');




test('초안 지키기 ④ 폰: 뒤로가기로 닫을 때도 묻고, [계속 쓰기]면 창과 뒤로가기 칸이 그대로, [닫기]면 닫힌다',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:412,height:915});
  await signIn(page);
  const modal=page.locator('#meetingModal'),result=page.locator('#meetingTranscript');
  await page.evaluate(()=>window.KPTUReportEntry.open({kind:'meeting'}));
  await expect(modal).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||'')).toBe('meetingModal');
  await fillRecordText(result,'가짜 폰에서 쓴 메모');

  await page.goBack();
  await expect(askBox(page).locator('.kptu-ask-text')).toHaveText('쓰던 사업 보고를 저장하지 않고 닫을까요?');
  await askBox(page).getByRole('button',{name:'계속 쓰기'}).click();
  await expect(askBox(page)).toHaveCount(0);
  await expect(modal).toBeVisible();
  await expect(result).toHaveValue('가짜 폰에서 쓴 메모');
  await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||'')).toBe('meetingModal');

  // 다시 뒤로가기 → [닫기]: 창이 닫히고 창의 뒤로가기 칸도 빠진다.
  await page.goBack();
  await answerAsk(page,true);
  await expect(modal).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>history.state?.kptuOverlay||'')).toBe('');
  await expect(page.locator('#meetingsView')).toBeVisible();

  // 쓴 글이 없으면 지금처럼 묻지 않고 닫는다.
  await page.evaluate(()=>window.KPTUReportEntry.open({kind:'meeting'}));
  await expect(modal).toBeVisible();
  await page.goBack();
  await expect(modal).toBeHidden();
  await expect(askBox(page)).toHaveCount(0);
});

test('초안 지키기 PC: 쓰던 채 브라우저 뒤로가기는 옮기기 전에 한 번만 묻는다 — [머물기]는 그대로, [나가기]는 또 묻지 않고 닫힌다',async({page})=>{
  test.setTimeout(60000);
  await page.setViewportSize({width:1280,height:900});
  const calls=await signIn(page);
  const modal=page.locator('#meetingModal'),result=page.locator('#meetingTranscript'),current=()=>page.evaluate(()=>window.KPTURouter.current);
  await page.evaluate(()=>window.KPTURouter.go('profile',{source:'delegated'}));await expect.poll(current).toBe('profile');
  await page.evaluate(()=>window.KPTURouter.go('meetings',{source:'delegated'}));await expect.poll(current).toBe('meetings');
  await page.evaluate(()=>window.KPTUReportEntry.open({kind:'meeting'}));
  await expect(modal).toBeVisible();
  await fillRecordText(result,'가짜 PC에서 쓴 메모');
  await page.evaluate(()=>{history.back()});
  await expect(askBox(page).locator('.kptu-ask-text')).toHaveText('쓰던 내용을 저장하지 않고 나갈까요?');expect(await current()).toBe('meetings');
  await askBox(page).getByRole('button',{name:'머물기'}).click();
  await expect(askBox(page)).toHaveCount(0);await expect(modal).toBeVisible();await expect(result).toHaveValue('가짜 PC에서 쓴 메모');
  await page.evaluate(()=>{history.back()});
  await askBox(page).getByRole('button',{name:'나가기'}).click();
  await expect.poll(current).toBe('profile');await expect(modal).toBeHidden();await expect(askBox(page)).toHaveCount(0);
  expect(calls.meetingPosts).toEqual([]);
});
