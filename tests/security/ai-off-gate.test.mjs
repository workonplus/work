// 이용자 AI 끄기(이슈 #5071, docs/design/slim-users.md 2-2): ai-assist 맨 앞 문. 네트워크 없음(지어낸 Auth·DB), 자료는 모두 가짜.
// - AI를 끈 작업공간(DB 답 ai_off: true)은 쓰임이 무엇이든(ai_month만 빼고) 403 ai_off — 자료 읽기·쓰기·AI 호출 0번.
// - 쓰임 이름은 처리기 원문에서 빠짐없이 뽑는다. 새 쓰임을 더해도 이 시험이 그대로 덮는다.
// - 판정 함수가 없거나(404) 읽지 못하면 닫힌 쪽(503). 운영자·AI 켠 작업공간은 문을 그냥 지난다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {withAiMonth, AI_MONTH_UNDER} from './helpers/ai-month-fake.mjs';

const {createAiAssistHandler}=await import('../../supabase/functions/ai-assist/handler.ts');
const SRC=readFileSync(new URL('../../supabase/functions/ai-assist/handler.ts',import.meta.url),'utf8');
const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/ai-assist`;
const WS='a0000000-0000-4000-8000-000000000001',OWNER='b0000000-0000-4000-8000-000000000001';
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const OFF={...AI_MONTH_UNDER,cap_krw:0,ai_off:true};

function harness(aiMonth){
  const calls={rest:[],openai:0,month:0};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input));
    if(url.origin!==SB){calls.openai++;return respond({error:'no'},500);}
    if(url.pathname==='/auth/v1/user')return respond({id:OWNER});
    const table=url.pathname.replace('/rest/v1/','');calls.rest.push(`${init.method||'GET'} ${table}`);
    if(table==='app_workspace_members')return respond([{workspace_id:WS,user_id:OWNER,role:'owner'}]);
    return respond([]);
  };
  const handler=createAiAssistHandler(withAiMonth({env:n=>({SUPABASE_URL:SB,SUPABASE_ANON_KEY:'synthetic-anon-key',WEB2_OPENAI_API_KEY:'synthetic-key'})[n],
    fetch:doFetch,now:()=>Date.parse('2026-12-24T03:00:00Z'),sleep:async()=>{},log:()=>{}},(b,init)=>{calls.month++;assert.deepEqual(b,{p_workspace:WS});return typeof aiMonth==='function'?aiMonth():aiMonth;}));
  const post=body=>handler(new Request(FN,{method:'POST',headers:{Authorization:'Bearer owner-token','Content-Type':'application/json'},body:JSON.stringify(body)}));
  return {post,calls};
}

// 처리기가 아는 쓰임 이름 전부: 몸통 검사(b.kind === "…")·갈림(input.kind === "…")·하루 횟수 표의 이름.
const KINDS=[...new Set([
  ...[...SRC.matchAll(/\b(?:b|input)\.kind === "([a-z0-9_]+)"/g)].map(m=>m[1]),
  ...[...SRC.match(/export const DAILY_LIMITS[^{]*\{([^}]*)\}/)[1].matchAll(/([a-z0-9_]+):/g)].map(m=>m[1]),
])].sort();

test('쓰임 이름을 빠짐없이 뽑았다(갈림 줄마다 하나씩)',()=>{
  assert.ok(KINDS.length>=35,String(KINDS.length));
  for(const k of ['link_summary','todo_radar','review_report','meal_photo','hwp_convert','ask_web2','now_detail','read_recs','ai_month'])assert.ok(KINDS.includes(k),k);
  // 갈림 줄(run…)이 맨 앞 문보다 뒤에 있다: 문 앞에서 쓰임을 처리하는 줄이 없다.
  const gate=SRC.indexOf('await aiFrontGate(ctx, deps.env)');
  assert.ok(gate>0);
  const first=SRC.indexOf('if (input.kind ===',SRC.indexOf('export function createAiAssistHandler'));
  assert.ok(first>gate,'쓰임 갈림은 문 뒤');
  assert.equal(SRC.slice(SRC.indexOf('export function createAiAssistHandler'),gate).includes('parseRequest('),false,'몸통 검사도 문 뒤');
});

test('AI 끔: ai_month만 빼고 모든 쓰임이 403 ai_off — 주인 확인 말고는 읽기·쓰기·AI 호출 0번',async()=>{
  for(const kind of KINDS){
    if(kind==='ai_month')continue;
    const {post,calls}=harness(OFF);
    const res=await post({kind});
    assert.equal(res.status,403,kind);
    assert.deepEqual(await res.json(),{ok:false,error:'ai_off',message:'이 계정에서는 AI 기능을 쓰지 않아요.'},kind);
    assert.deepEqual(calls.rest,['GET app_workspace_members'],kind);
    assert.equal(calls.openai,0,kind);assert.equal(calls.month,1,kind);
  }
  // 모르는 쓰임·틀린 몸통도 문이 먼저다(앞으로 더할 쓰임까지 덮는다).
  for(const body of [{kind:'some_new_kind'},{},{kind:'AI_MONTH'},{kind:['ai_month']},[],'x',null,{kind:'ai_month '}]){
    const {post,calls}=harness(OFF);
    const res=await post(body);
    assert.equal(res.status,403,JSON.stringify(body));assert.equal((await res.json()).error,'ai_off');assert.deepEqual(calls.rest,['GET app_workspace_members']);
  }
  const {post,calls}=harness(OFF);
  const m=await post({kind:'ai_month'});
  assert.equal(m.status,200);assert.equal((await m.json()).ai_off,true);assert.equal(calls.openai,0);
});

test('판정을 읽지 못하면(함수 없음 404 포함) 닫힌 쪽 503 — 쓰임을 시작하지 않는다',async()=>{
  for(const bad of [()=>respond({code:'PGRST202'},404),()=>respond({},500),()=>respond({code:'42501'},403),{month:'bad'},null,{...OFF,ai_off:'true'},{...OFF,exempt:true}]){
    for(const kind of ['read_recs','note_title','todo_radar','link_summary']){
      const {post,calls}=harness(bad);
      const res=await post({kind});
      assert.equal(res.status,503,kind);assert.equal((await res.json()).error,'usage_unavailable');
      assert.deepEqual(calls.rest,['GET app_workspace_members']);assert.equal(calls.openai,0);
    }
  }
});

test('AI 켠 작업공간(운영자·ai_on)은 문을 그냥 지난다: 몸통 검사 답이 전과 같다',async()=>{
  for(const month of [AI_MONTH_UNDER,{...AI_MONTH_UNDER,exempt:true,ai_off:false},{...AI_MONTH_UNDER,ai_off:false}]){
    const {post}=harness(month);
    const res=await post({kind:'some_new_kind'});
    assert.equal(res.status,400);assert.equal((await res.json()).error,'unsupported_kind');
  }
  // 한도에 닿은 작업공간(429)은 문에서 막지 않는다 — 전처럼 AI 직전 판정이 막고, 저장된 답 읽기는 그대로다.
  const {post}=harness({...AI_MONTH_UNDER,openai_input_tokens:30_000_000});
  assert.equal((await post({kind:'some_new_kind'})).status,400);
});
