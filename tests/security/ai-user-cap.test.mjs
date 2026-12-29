import test from 'node:test';
import assert from 'node:assert/strict';
// AI-사람별한도(MULTI 단계 ③): 판정 공용 함수(_shared/ai-user-cap.mjs)와 뉴스·사회운동 멈춤 판정(_shared/news-days.ts aiMonthStop).
// 숫자는 DB 함수가 주고(이번 서울 달만 — tests/auth-handoff/ai-user-cap-db.test.mjs), 원 셈·한도 판정은 여기 한 곳이다.
const cap=await import('../../supabase/functions/_shared/ai-user-cap.mjs');
const prices=await import('../../supabase/functions/_shared/ai-prices.mjs');
const {aiMonthStop}=await import('../../supabase/functions/_shared/news-days.ts');
const app=await import('../../app/ai-cap.mjs');
const base={month:'2026-11',exempt:false,cap_krw:3000,openai_input_tokens:0,openai_output_tokens:0,gemini:[]};

test('judge: OpenAI + Gemini won from the one price table; under / at / over the cap; operator exempt',()=>{
  const at={...base,openai_input_tokens:20_000_000,openai_output_tokens:280_000}; // 2,800 + 196 = 2,996원
  assert.deepEqual(cap.judgeAiMonth(at),{month:'2026-11',exempt:false,ai_off:false,cap_krw:3000,used_krw:2996,capped:false});
  const g={model:'gemini-3.5-transcribe',input_tokens:10_000,audio_tokens:10_000,output_tokens:0};
  const krwG=prices.geminiKrw(g.model,g.input_tokens,g.audio_tokens,g.output_tokens);
  const over=cap.judgeAiMonth({...at,gemini:[g]});
  assert.equal(over.capped,2996+krwG>=3000);
  assert.equal(cap.judgeAiMonth({...base,openai_input_tokens:30_000_000}).capped,true); // 4,200원
  assert.equal(cap.judgeAiMonth({...base,openai_input_tokens:30_000_000,exempt:true}).capped,false,'operator workspace never capped');
  assert.equal(cap.judgeAiMonth({...base,cap_krw:0}).capped,true,'a cap of 0 stops AI from the first call');
  assert.equal(cap.judgeAiMonth({...base,openai_input_tokens:'12'}).used_krw,0,'tokens as text (bigint) are read');
  assert.equal(cap.AI_USER_CAP_DEFAULT_KRW,3000);
  assert.equal(prices.OPENAI_DEFAULT_IN_KRW,cap.DEFAULT_OPENAI_PRICE.input);
});

test('judge: bad shapes are unknown (null) → callers stay closed (usage_unavailable)',async()=>{
  for(const bad of [null,[],{},{...base,month:'2026-1'},{...base,exempt:'no'},{...base,cap_krw:-1},{...base,cap_krw:1.5},{...base,gemini:null},{...base,gemini:[{}]},{...base,ai_off:'yes'},{...base,ai_off:null},{...base,ai_off:true,exempt:true}])
    assert.equal(cap.judgeAiMonth(bad),null,JSON.stringify(bad));
  assert.deepEqual(await cap.checkAiUserCap(async()=>{throw new Error('down');}),{ok:false,status:503,code:'usage_unavailable',message:'AI 사용 기록을 확인하지 못했어요. 잠시 뒤 다시 시도해 주세요.'});
  const r=await cap.checkAiUserCap(async()=>({...base,openai_input_tokens:30_000_000,cap_krw:12000}));
  assert.deepEqual(r,{ok:true,month:{month:'2026-11',exempt:false,ai_off:false,cap_krw:12000,used_krw:4200,capped:false}});
});

test('message: one line with the cap amount; the screen helper recognizes it',async()=>{
  assert.equal(cap.aiCapMessage(),'이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.');
  assert.equal(cap.aiCapMessage(12000),'이번 달 AI 사용 한도(12,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.');
  assert.equal(app.AI_CAP_TEXT,cap.aiCapMessage());
  assert.equal(app.aiCapText(cap.aiCapMessage(12000)),cap.aiCapMessage(12000));
  assert.equal(app.aiCapText('<b>x</b>'),app.AI_CAP_TEXT,'only the fixed shape is shown as is');
  for(const x of ['ai_monthly_cap','AI_MONTHLY_CAP',cap.aiCapMessage(5000),{code:'http_429',message:cap.aiCapMessage()},{error:'ai_monthly_cap'}])assert.equal(app.isAiCap(x),true);
  for(const x of ['monthly_limit','',null,{code:'daily_limit'}])assert.equal(app.isAiCap(x),false);
  const r=await cap.checkAiUserCap(async()=>({...base,openai_input_tokens:30_000_000}));
  assert.deepEqual(r,{ok:false,status:429,code:'ai_monthly_cap',message:cap.aiCapMessage()});
});

test('server reader: service role function with the server-verified workspace only; AiCapError carries status·code',async()=>{
  const calls=[];
  const admin=m=>({rpc:async(name,args)=>{calls.push([name,args]);return m;}});
  await cap.assertAiUserCap(admin({data:base,error:null}),'ws-1');
  assert.deepEqual(calls,[['app_workspace_ai_month',{p_workspace:'ws-1'}]]);
  await assert.rejects(cap.assertAiUserCap(admin({data:{...base,openai_input_tokens:30_000_000},error:null}),'ws-1'),e=>e instanceof cap.AiCapError&&e.status===429&&e.code==='ai_monthly_cap');
  await assert.rejects(cap.assertAiUserCap(admin({data:null,error:{code:'42501'}}),'ws-1'),e=>e instanceof cap.AiCapError&&e.status===503&&e.code==='usage_unavailable');
});

test('news·outside: old news month limit first, then the per-person cap; unreadable cap stays closed',async()=>{
  const db=(newsRows,month,fail=false)=>({get:async p=>{
    if(p.startsWith('rpc/app_workspace_ai_month?')){assert.equal(p,'rpc/app_workspace_ai_month?p_workspace=ws-1');if(fail)throw new Error('down');return [month];}
    if(p.startsWith('app_news_days?'))return newsRows;throw new Error('unexpected '+p);},send:async()=>[]});
  const NOW=Date.parse('2026-11-13T03:00:00Z');
  assert.equal(await aiMonthStop(db([],base),'ws-1',NOW),null);
  assert.equal(await aiMonthStop(db([{ai_input_tokens:40_000_000,ai_output_tokens:0}],base),'ws-1',NOW),'MONTHLY_LIMIT');
  assert.equal(await aiMonthStop(db([],{...base,openai_input_tokens:30_000_000}),'ws-1',NOW),'AI_MONTHLY_CAP');
  assert.equal(await aiMonthStop(db([],{...base,openai_input_tokens:30_000_000,exempt:true}),'ws-1',NOW),null);
  assert.equal(await aiMonthStop(db([],base,true),'ws-1',NOW),'USAGE_UNAVAILABLE');
});

// 이용자 기능 줄이기(이슈 #5071): DB가 허용 없는 작업공간에 cap_krw 0 + ai_off를 준다. 0을 '한도 없음'이나 기본값(3,000원)으로 읽는 곳이 없어야 한다.
const OFF={...base,cap_krw:0,ai_off:true};
test('ai off: the DB answer ai_off → 403 ai_off everywhere; an old answer without ai_off and cap 0 still reads 0 as 0 (429)',async()=>{
  assert.deepEqual(cap.judgeAiMonth(OFF),{month:'2026-11',exempt:false,ai_off:true,cap_krw:0,used_krw:0,capped:true});
  const off={ok:false,status:403,code:'ai_off',message:'이 계정에서는 AI 기능을 쓰지 않아요.'};
  assert.deepEqual(await cap.checkAiUserCap(async()=>OFF),off);
  assert.deepEqual(await cap.checkAiUserCap(async()=>({...OFF,cap_krw:3000})),off,'ai_off가 한도 숫자보다 먼저다(한도 표에 줄이 있어도 끔)');
  await assert.rejects(cap.assertAiUserCap({rpc:async()=>({data:OFF,error:null})},'ws-1'),e=>e.code==='ai_off'&&e.status===403);
  // DB 적용 전 옛 답(ai_off 칸 없음): 한도 0원은 전처럼 429.
  const OLD={...base,cap_krw:0};
  const refused={ok:false,status:429,code:'ai_monthly_cap',message:cap.aiCapMessage(0)};
  assert.match(refused.message,/한도\(0원\)/);
  assert.deepEqual(await cap.checkAiUserCap(async()=>OLD),refused);
  assert.deepEqual(await cap.checkAiUserCap(async()=>({...OLD,cap_krw:'0'})),refused,'글자 0도 0');
  // 한도 칸이 비어 와도(null·없음) 열리지 않는다.
  assert.equal((await cap.checkAiUserCap(async()=>({...OFF,cap_krw:null}))).ok,false);
  assert.equal((await cap.checkAiUserCap(async()=>({...OFF,cap_krw:undefined}))).code,'usage_unavailable');
  await assert.rejects(cap.assertAiUserCap({rpc:async()=>({data:OLD,error:null})},'ws-1'),e=>e.code==='ai_monthly_cap'&&e.status===429);
  // 함수가 없거나 읽지 못하면 닫힌 쪽.
  await assert.rejects(cap.assertAiUserCap({rpc:async()=>({data:null,error:{code:'PGRST202'}})},'ws-1'),e=>e.code==='usage_unavailable'&&e.status===503);
  for(const row of [OFF,OLD]){
    const db={get:async p=>p.startsWith('rpc/')?[row]:[],send:async()=>[]};
    assert.equal(await aiMonthStop(db,'ws-1',Date.parse('2026-11-13T03:00:00Z')),'AI_MONTHLY_CAP');
  }
  assert.equal(app.isAiCap(refused),true);
  assert.equal(app.aiCapText(refused.message),refused.message,'화면도 0원을 3,000원으로 바꾸지 않는다');
  assert.deepEqual(app.aiMonthLine({ok:true,exempt:false,used_krw:0,cap_krw:0,capped:true}),{text:refused.message,capped:true});
  assert.equal(app.aiMonthLine({ok:true,exempt:true,used_krw:0,cap_krw:0,capped:false}),null);
});

// 입구 전수: AI 주소를 가진 서버 함수는 이 목록뿐이고, 부르는 곳마다 앞에 한도 판정이 있다(새 함수·새 호출이 판정 없이 들어오면 깨진다).
test('every edge function that can call AI passes the cap (or is operator-only)',async()=>{
  const {readdirSync,readFileSync}=await import('node:fs');
  const dir=new URL('../../supabase/functions/',import.meta.url);
  const src=p=>readFileSync(new URL(p,dir),'utf8');
  const files=readdirSync(dir,{recursive:true}).map(f=>String(f).split('\\').join('/')).filter(f=>/\.(ts|mjs|js)$/.test(f)&&!f.includes('node_modules/'));
  const callers=files.filter(f=>/https:\/\/(api\.openai\.com|generativelanguage\.googleapis\.com|api\.anthropic\.com)/.test(src(f).replace(/^\s*\/\/.*$/gm,'')
    .replace('https://api.openai.com/v1/organization/costs',''))).sort(); // 비용 조회(drive-summary/openai-costs.mjs)는 AI를 부르지 않는다
  assert.deepEqual(callers,['ai-assist/handler.ts','collector-feed/handler.ts','document-actions/brief.ts','library-files/index.ts',
    'meeting-ai-draft/index.ts','meeting-transcribe/index.ts','news-feed/handler.ts','outside-feed/handler.ts','plant-info/handler.ts']);
  for(const f of callers.filter(f=>f!=='collector-feed/handler.ts'))assert.match(src(f),/checkAiUserCap\(|assertAiUserCap\(|aiMonthStop\(/,f);
  // 수집 함수는 작업공간을 서버가 운영자 기능에서 정한다(이용자 작업공간으로는 돌지 않음).
  assert.match(src('collector-feed/handler.ts'),/FEATURE_WORKSPACE_FN = "app_operator_feature_workspace"/);
  for(const f of ['news-feed/handler.ts','outside-feed/handler.ts'])assert.match(src(f),/if \(!newsAllowed\(who\.workspaceId, [^\n]*throw new Fail\(403, "FEATURE_OFF"\)/,f);
  // ai-assist: AI 호출마다 같은 함수 안 앞쪽에 checkBudget이 있다.
  const a=src('ai-assist/handler.ts');
  const starts=[...a.matchAll(/^(?:export )?(?:async )?function (\w+)/gm)].map(m=>[m.index,m[1]]);
  const calls=[...a.matchAll(/await callOpenAi\(/g)].map(m=>m.index);
  assert.ok(calls.length>=30);
  for(const at of calls){const [from,name]=starts.filter(([i])=>i<at).at(-1);assert.match(a.slice(from,at),/await checkBudget\(/,name);}
  assert.match(src('ai-assist/now-detail.ts'),/budget = await kit\.budget\([\s\S]*await kit\.ai\(/);
  // 회의에 이어 붙이기: 만들 때와 단계마다(돌던 작업·[다시]) 판정.
  const t=src('meeting-transcribe/index.ts');
  assert.match(t,/async function stepOnce\([^\n]*\n\s*await userCap\(job\.workspace_id\);/);
  assert.match(t,/insertJoin: async [^\n]*\n\s*await userCap\(String\(row\.workspace_id\)\);/);
  assert.match(t,/TRANSCRIBE_OFF_ACTIONS = new Set\(\['upload', 'transcribe', 'job_start', 'job_retry'\]\)/);
});
