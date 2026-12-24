import test from 'node:test';
import {withAiMonth, AI_MONTH_UNDER,withWeeklyFeature} from './helpers/ai-month-fake.mjs';
import assert from 'node:assert/strict';

// HAB-식사음주(요청 #4184): the real ai-assist handler, kind=meal_photo, with a synthetic Supabase (Auth + PostgREST) and a mocked OpenAI.
// No network, no real key, synthetic food names and a tiny synthetic picture only.
// The screen sends one picture; the server sends the AI that picture and fixed instructions only, never stores or logs it, checks the AI answer
// as untrusted input (shape, lengths, number ranges, kcal vs macros), recomputes numbers from the shared nutrition table when the name is there,
// saves nothing (the screen saves the entry with the owner's login), and counts the call inside the daily and monthly limits.
const {createAiAssistHandler,DAILY_LIMITS,DAILY_TOTAL_LIMIT}=await import('../../supabase/functions/ai-assist/handler.ts');
const mp=await import('../../supabase/functions/ai-assist/meal-photo.ts');
const {AI_ASSIST_KIND_FEATURES}=await import('../../supabase/functions/_shared/ai-features.mjs');

const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/ai-assist`;
const WS='a0000000-0000-4000-8000-000000000001',OWNER='b0000000-0000-4000-8000-000000000001';
const NOW=Date.parse('2026-12-12T03:30:00Z');
const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});
const answer=obj=>({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(obj)}]}],usage:{input_tokens:900,output_tokens:120}});
// 가짜 JPEG(첫 바이트만 맞춘 작은 그림 자리).
const jpeg=n=>'data:image/jpeg;base64,'+Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(n,7)]).toString('base64');
const IMG=jpeg(300);
const AI_OK={food:true,items:[
 {name:'가상 볶음밥',amount:'1인분',grams:300,kcal:560,carb_g:80,protein_g:15,fat_g:18},
 {name:'가상 국',amount:'1그릇',grams:250,kcal:60,carb_g:5,protein_g:4,fat_g:2},
]};
const REF=[{code:'D001',name:'가상 볶음밥',base_g:100,serving_g:300,kcal:180,carb_g:28,protein_g:5,fat_g:5}];

function harness({openai=null,usage=[],refs=REF,refStatus=200,aiMonth=AI_MONTH_UNDER,features=['life']}={}){
  const calls={openai:[],rest:[],logs:[]};
  const db={app_workspace_members:[{workspace_id:WS,user_id:OWNER,role:'owner'}],app_ai_daily_usage:structuredClone(usage),app_ai_usage_events:[]};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET',headers=new Headers(init.headers);
    if(url.origin==='https://api.openai.com'){calls.openai.push(JSON.parse(init.body));return openai?openai(calls.openai.at(-1)):respond(answer(AI_OK));}
    assert.equal(url.origin,SB,'unexpected outbound host');
    const token=(headers.get('Authorization')||'').replace(/^Bearer /,'');
    if(url.pathname==='/auth/v1/user')return token==='owner-token'?respond({id:OWNER}):respond({msg:'bad'},401);
    assert.equal(token,'owner-token','REST only with the caller token');
    const table=url.pathname.replace('/rest/v1/','');calls.rest.push({table,method,query:url.search,body:init.body??null});
    if(table==='app_food_ref'){assert.equal(method,'GET','the nutrition table is read only');if(refStatus!==200)return respond({},refStatus);
      const names=decodeURIComponent(url.searchParams.get('name')).replace(/^in\.\(|\)$/g,'').split(',').map(s=>s.replace(/^"|"$/g,''));return respond(refs.filter(r=>names.includes(r.name)));}
    assert.ok(!/app_repeat_/.test(table),'the server does not read or write meal entries');
    const rows=db[table];assert.ok(rows,'unexpected table '+table);
    if(method==='GET')return respond(rows.filter(r=>!url.searchParams.get('day')||true));
    if(method==='POST'&&table==='app_ai_daily_usage'){const b=JSON.parse(init.body);const i=rows.findIndex(r=>r.user_id===b.user_id&&r.day===b.day);if(i>=0)rows[i]={...rows[i],...b};else rows.push(b);return respond('',201);}
    if(method==='POST'&&table==='app_ai_usage_events'){rows.push(JSON.parse(init.body));return respond('',201);}
    throw new Error('unexpected write '+method+' '+table);
  };
  const handler=createAiAssistHandler(withWeeklyFeature(withAiMonth({env:n=>({SUPABASE_URL:SB,SUPABASE_ANON_KEY:'synthetic-anon-key',WEB2_OPENAI_API_KEY:'synthetic-web2-openai-key'})[n],
    fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>calls.logs.push({code,detail})},aiMonth),features));
  return {handler,calls,db};
}
const post=(handler,body,token='owner-token')=>handler(new Request(FN,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:typeof body==='string'?body:JSON.stringify(body)}));
const err=async(res,status,code)=>{assert.equal(res.status,status);assert.equal((await res.json()).error,code);};

test('one picture goes to the AI with fixed instructions; numbers recomputed from the table when the name is there, AI numbers otherwise; nothing saved; usage counted',async()=>{
  const {handler,calls,db}=harness();
  const res=await post(handler,{kind:'meal_photo',image:IMG});
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{ok:true,kind:'meal_photo',food:true,items:[
    {name:'가상 볶음밥',amount:'1인분',kcal:540,carb_g:84,protein_g:15,fat_g:15,ref:'D001'}, // 표 값 × 1인분(300g)
    {name:'가상 국',amount:'1그릇',kcal:60,carb_g:5,protein_g:4,fat_g:2},                     // 표에 없음 = AI 추정
  ]});
  assert.equal(calls.openai.length,1);
  const o=calls.openai[0];
  assert.equal(o.store,false);assert.equal(o.text.format.name,'meal_photo');assert.equal(o.text.format.strict,true);
  assert.deepEqual(o.input.map(m=>m.role),['developer','user']);
  assert.equal(o.input[0].content,mp.MEAL_PHOTO_INSTRUCTIONS);
  assert.deepEqual(o.input[1].content.map(c=>c.type),['input_text','input_image']);
  assert.equal(o.input[1].content[1].image_url,IMG,'the same picture, nothing else');
  assert.equal(o.tools,undefined);
  // 서버는 기록 줄을 읽거나 쓰지 않는다. 참고 표는 읽기만, 내 로그인으로.
  assert.deepEqual([...new Set(calls.rest.map(c=>c.table))].sort(),['app_ai_daily_usage','app_ai_usage_events','app_food_ref','app_workspace_members']);
  assert.equal(db.app_ai_daily_usage[0].requests,1);assert.equal(db.app_ai_daily_usage[0].input_tokens,900);
  assert.equal(db.app_ai_usage_events[0].feature,'other');
  // 사진·음식 이름은 로그·사용 기록 어디에도 없다(숫자만).
  const trail=JSON.stringify([calls.logs,db.app_ai_daily_usage,db.app_ai_usage_events]);
  assert.ok(!trail.includes('base64')&&!trail.includes('볶음밥'),'no picture or food name in logs/usage');
  assert.deepEqual(calls.logs.find(l=>l.code==='meal_photo_done').detail,{items:2,matched:1});
  assert.equal(AI_ASSIST_KIND_FEATURES.meal_photo,'other');
  assert.ok(DAILY_LIMITS.meal_photo>0&&DAILY_LIMITS.meal_photo<=DAILY_TOTAL_LIMIT);
});

test('a strange AI answer is dropped: bad lines removed, kcal vs macros mismatch removed, too many lines or wrong shape → whole answer refused',async()=>{
  const odd={food:true,items:[
    {name:'가상 김밥',amount:'1줄',grams:200,kcal:320,carb_g:55,protein_g:8,fat_g:7},
    {name:'<script>',amount:'1',grams:1,kcal:1,carb_g:0,protein_g:0,fat_g:0},
    {name:'가상 떡',amount:'1개',grams:50,kcal:4000,carb_g:10,protein_g:1,fat_g:0}, // 칼로리와 탄단지가 크게 어긋남
    {name:'가상 우유',amount:'1컵',grams:200,kcal:-5,carb_g:9,protein_g:6,fat_g:7},
    {name:'가상 빵 http://x',amount:'1개',grams:80,kcal:200,carb_g:30,protein_g:6,fat_g:5},
    {name:'가상 사과',amount:'1개',grams:200,kcal:100,carb_g:25,protein_g:0,fat_g:0,extra:1},
  ]};
  {const {handler}=harness({openai:()=>respond(answer(odd))});
   const body=await (await post(handler,{kind:'meal_photo',image:IMG})).json();
   assert.deepEqual(body.items.map(i=>i.name),['가상 김밥','가상 사과']);}
  for(const bad of [
    {food:true,items:Array.from({length:9},(_,i)=>({name:'가상'+i,amount:'1',grams:1,kcal:4,carb_g:1,protein_g:0,fat_g:0}))},
    {food:true,items:[{name:'<b>',amount:'1',grams:1,kcal:1,carb_g:0,protein_g:0,fat_g:0}]},
    {food:'yes',items:[]},
    {items:[]},
    'not json',
  ]){
    const {handler,calls}=harness({openai:()=>typeof bad==='string'?respond({status:'completed',output:[{type:'message',content:[{type:'output_text',text:bad}]}],usage:{input_tokens:1,output_tokens:1}}):respond(answer(bad))});
    await err(await post(handler,{kind:'meal_photo',image:IMG}),502,'ai_invalid_response');
    assert.ok(!calls.rest.some(c=>c.table==='app_food_ref'),'no table read for a refused answer');
  }
  // 음식이 아닌 사진: 빈 줄 + food=false(화면은 칸을 비우고 한 줄 안내).
  {const {handler}=harness({openai:()=>respond(answer({food:false,items:[]}))});
   assert.deepEqual(await (await post(handler,{kind:'meal_photo',image:IMG})).json(),{ok:true,kind:'meal_photo',food:false,items:[]});}
});

test('over the daily or monthly limit: no AI call (429); AI failure → error code (the screen keeps the hand entry); table read failure → AI numbers',async()=>{
  const daily=harness({usage:[{workspace_id:WS,user_id:OWNER,day:'2026-12-12',requests:DAILY_TOTAL_LIMIT,input_tokens:1,output_tokens:1}]});
  await err(await post(daily.handler,{kind:'meal_photo',image:IMG}),429,'daily_limit');
  assert.equal(daily.calls.openai.length,0);
  const monthly=harness({usage:[{workspace_id:WS,user_id:OWNER,day:'2026-12-01',requests:1,input_tokens:9e9,output_tokens:9e9}]});
  await err(await post(monthly.handler,{kind:'meal_photo',image:IMG}),429,'monthly_limit');
  assert.equal(monthly.calls.openai.length,0);
  const down=harness({openai:()=>respond({error:{message:'x'}},500)});
  const r=await post(down.handler,{kind:'meal_photo',image:IMG});
  assert.ok([502,503].includes(r.status));
  const noTable=harness({refStatus:404});
  const body=await (await post(noTable.handler,{kind:'meal_photo',image:IMG})).json();
  assert.deepEqual(body.items[0],{name:'가상 볶음밥',amount:'1인분',kcal:560,carb_g:80,protein_g:15,fat_g:18});
  assert.ok(noTable.calls.logs.some(l=>l.code==='food_ref_unavailable'));
});

test('bad requests are refused before any AI call; signed-out callers get 401; too-large body 413',async()=>{
  const png='data:image/png;base64,'+Buffer.concat([Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]),Buffer.alloc(200,1)]).toString('base64');
  {const {handler,calls}=harness();assert.equal((await post(handler,{kind:'meal_photo',image:png})).status,200);assert.equal(calls.openai.length,1);}
  for(const body of [
    {kind:'meal_photo'},
    {kind:'meal_photo',image:IMG,workspace_id:WS},
    {kind:'meal_photo',image:IMG,day:'2026-12-12'},
    {kind:'meal_photo',image:'https://example.test/a.jpg'},
    {kind:'meal_photo',image:'data:image/gif;base64,R0lGODlhAQABAAAAACw='},
    {kind:'meal_photo',image:'data:image/png;base64,'+Buffer.concat([Buffer.from([0xff,0xd8,0xff,0xe0]),Buffer.alloc(200,1)]).toString('base64')}, // 종류와 첫 바이트가 다름
    {kind:'meal_photo',image:'data:image/jpeg;base64,/9j/'},
    {kind:'meal_photo',image:'data:image/jpeg;base64,'+'A'.repeat(101)},
    {kind:'meal_photo',image:123},
  ]){const {handler,calls}=harness();await err(await post(handler,body),400,'invalid_request');assert.equal(calls.openai.length,0,JSON.stringify(body).slice(0,60));}
  {const {handler,calls}=harness();await err(await post(handler,{kind:'meal_photo',image:jpeg(mp.MEAL_PHOTO_BODY_BYTES)}),413,'invalid_request');assert.equal(calls.openai.length,0);}
  // 다른 쓰임은 여전히 2KB 몸통(사진 쓰임이 넓힌 상한을 빌려 쓰지 못함).
  {const {handler,calls}=harness();const r=await post(handler,JSON.stringify({kind:'find_expand',text:'가',pad:'x'.repeat(5000)}));assert.ok([400,413].includes(r.status));assert.equal(calls.openai.length,0);}
  {const {handler,calls}=harness();assert.equal((await post(handler,{kind:'meal_photo',image:IMG},'stranger-token')).status,401);assert.equal(calls.openai.length,0);}
});

test('pure helpers: servings, macro check, table recompute stays in the entry ranges',()=>{
  assert.equal(mp.servings('1인분'),1);assert.equal(mp.servings('½인분'),0.5);assert.equal(mp.servings('1½인분'),1.5);assert.equal(mp.servings('2인분'),2);
  assert.equal(mp.servings('1공기'),null);assert.equal(mp.servings('인분'),null);
  assert.equal(mp.macrosAgree(600,90,20,15),true);assert.equal(mp.macrosAgree(4000,10,1,0),false);assert.equal(mp.macrosAgree(0,50,0,0),false);
  const ref=mp.asFoodRef({code:'D9',name:'가',base_g:'100',serving_g:null,kcal:'50',carb_g:10,protein_g:1,fat_g:0});
  assert.deepEqual(mp.mealItem({name:'가',amount:'1개',grams:200,kcal:90,carb_g:20,protein_g:2,fat_g:0},ref),{name:'가',amount:'1개',kcal:100,carb_g:20,protein_g:2,fat_g:0,ref:'D9'});
  // 양을 모르면(g 0·1인분 g 없음) 표가 있어도 AI 숫자.
  assert.equal(mp.mealItem({name:'가',amount:'1개',grams:0,kcal:90,carb_g:20,protein_g:2,fat_g:0},ref).ref,undefined);
  assert.equal(mp.asFoodRef({code:'bad code',name:'가',base_g:100,kcal:1,carb_g:0,protein_g:0,fat_g:0}),null);
  assert.deepEqual(mp.refNames([{name:'가'},{name:'가'},{name:'나,다'},{name:'라"'}]),['가']);
});

// 요청 #4323: 같은 meal_photo 길로 글(이름+양) 입력. 같은 응답 모양·같은 검사·같은 한도, 표에 있으면 표 값으로 다시 계산.
test('text input (name + amount): same kind and response shape; fixed instructions; the name stays as sent; table recompute when the name is there',async()=>{
  const {handler,calls,db}=harness({openai:()=>respond(answer({food:true,items:[{name:'가상 국물',amount:'아무 양',grams:250,kcal:60,carb_g:5,protein_g:4,fat_g:2},{name:'덤',amount:'1',grams:1,kcal:4,carb_g:1,protein_g:0,fat_g:0}]}))});
  const res=await post(handler,{kind:'meal_photo',name:'가상 국',amount:'1그릇'});
  assert.equal(res.status,200);
  assert.deepEqual(await res.json(),{ok:true,kind:'meal_photo',food:true,items:[{name:'가상 국',amount:'1그릇',kcal:60,carb_g:5,protein_g:4,fat_g:2}]}); // 한 줄만, 받은 이름·양 그대로
  const o=calls.openai[0];
  assert.equal(o.store,false);assert.equal(o.text.format.name,'meal_photo');assert.equal(o.tools,undefined);
  assert.equal(o.input[0].content,mp.MEAL_TEXT_INSTRUCTIONS);
  assert.equal(o.input[1].content,'음식 이름: 가상 국\n양: 1그릇');
  assert.equal(db.app_ai_daily_usage[0].requests,1);
  assert.ok(!JSON.stringify([calls.logs,db.app_ai_daily_usage,db.app_ai_usage_events]).includes('가상 국'),'no food name in logs/usage');
  // 표에 같은 이름이 있으면 표 값 × 양.
  const t=harness({openai:()=>respond(answer({food:true,items:[{name:'다른 이름',amount:'1인분',grams:300,kcal:560,carb_g:80,protein_g:15,fat_g:18}]}))});
  const body=await (await post(t.handler,{kind:'meal_photo',name:'가상 볶음밥',amount:'1인분'})).json();
  assert.deepEqual(body.items,[{name:'가상 볶음밥',amount:'1인분',kcal:540,carb_g:84,protein_g:15,fat_g:15,ref:'D001'}]);
  // 양을 안 주면 1인분. 음식이 아니면 food=false.
  {const h=harness({openai:()=>respond(answer({food:false,items:[]}))});
   assert.deepEqual(await (await post(h.handler,{kind:'meal_photo',name:'가상 돌'})).json(),{ok:true,kind:'meal_photo',food:false,items:[]});
   assert.equal(h.calls.openai[0].input[1].content,'음식 이름: 가상 돌\n양: 1인분');}
});

test('text input: bad names/extra fields are refused before any AI call, over the limit → 429, signed-out → 401, a strange AI answer → 502',async()=>{
  for(const body of [
    {kind:'meal_photo',name:''},
    {kind:'meal_photo',name:'가'.repeat(41)},
    {kind:'meal_photo',name:'가상 <b>'},
    {kind:'meal_photo',name:'가상 http://x.test'},
    {kind:'meal_photo',name:'가상',amount:'x'.repeat(21)},
    {kind:'meal_photo',name:'가상',workspace_id:WS},
    {kind:'meal_photo',name:'가상',image:IMG},
    {kind:'meal_photo',name:123},
  ]){const {handler,calls}=harness();await err(await post(handler,body),400,'invalid_request');assert.equal(calls.openai.length,0,JSON.stringify(body).slice(0,60));}
  {const {handler,calls}=harness();assert.equal((await post(handler,{kind:'meal_photo',name:'가상 국'},'stranger-token')).status,401);assert.equal(calls.openai.length,0);}
  {const daily=harness({usage:[{workspace_id:WS,user_id:OWNER,day:'2026-12-12',requests:DAILY_TOTAL_LIMIT,input_tokens:1,output_tokens:1}]});
   await err(await post(daily.handler,{kind:'meal_photo',name:'가상 국'}),429,'daily_limit');assert.equal(daily.calls.openai.length,0);}
  {const {handler}=harness({openai:()=>respond(answer({food:true,items:[{name:'가상 국',amount:'1',grams:1,kcal:4000,carb_g:1,protein_g:0,fat_g:0}]}))});
   await err(await post(handler,{kind:'meal_photo',name:'가상 국'}),502,'ai_invalid_response');}
});

// 요청 #4344: 사진 여러 장(1~4장)을 한 번의 AI 호출로. 같은 음식은 한 줄, 장수·합계 상한은 서버가 막는다.
test('several pictures: one AI call with all pictures, same food merged to one line, caps enforced on the server',async()=>{
  const A=jpeg(300),B=jpeg(400);
  const ai={food:true,items:[
    {name:'가상 볶음밥',amount:'1인분',grams:300,kcal:560,carb_g:80,protein_g:15,fat_g:18},
    {name:'가상 국',amount:'1그릇',grams:250,kcal:60,carb_g:5,protein_g:4,fat_g:2},
    {name:'가상  볶음밥',amount:'1인분',grams:300,kcal:560,carb_g:80,protein_g:15,fat_g:18},
  ]};
  const {handler,calls,db}=harness({openai:()=>respond(answer(ai))});
  const res=await post(handler,{kind:'meal_photo',images:[A,B]});
  assert.equal(res.status,200);
  const body=await res.json();
  assert.deepEqual(body.items.map(i=>i.name),['가상 볶음밥','가상 국']);
  assert.equal(calls.openai.length,1,'one AI call for all pictures');
  const o=calls.openai[0];
  assert.deepEqual(o.input[1].content.map(c=>c.type),['input_text','input_image','input_image']);
  assert.deepEqual(o.input[1].content.slice(1).map(c=>c.image_url),[A,B]);
  const single=harness();await post(single.handler,{kind:'meal_photo',images:[A]});
  assert.equal(o.max_output_tokens-single.calls.openai[0].max_output_tokens,mp.MEAL_PHOTO_MAX_OUTPUT_TOKENS_MULTI-mp.MEAL_PHOTO_MAX_OUTPUT_TOKENS,'more output room for several pictures');
  assert.equal(db.app_ai_daily_usage[0].requests,1,'counted once');
  // 한 장짜리 images 배열도 받는다. 옛 image 모양과 같은 결과(출력 상한은 한 장 그대로).
  {const h=harness();assert.equal((await post(h.handler,{kind:'meal_photo',images:[A]})).status,200);assert.equal(h.calls.openai[0].max_output_tokens,single.calls.openai[0].max_output_tokens);}
  // 거절: 0장·5장·섞인 칸·잘못된 장·합계 초과.
  const five=[A,A,A,A,A];
  for(const bad of [{images:[]},{images:five},{images:[A],image:A},{images:[A,'https://example.test/a.jpg']},{images:[A,123]},{images:'x'},{images:[A],workspace_id:WS}]){
    const h=harness();await err(await post(h.handler,{kind:'meal_photo',...bad}),400,'invalid_request');assert.equal(h.calls.openai.length,0,JSON.stringify(bad).slice(0,50));
  }
  {const big=jpeg(232500);assert.ok(big.length*4>mp.MEAL_IMAGES_TOTAL_CHARS&&big.length*4<mp.MEAL_PHOTO_BODY_BYTES);const h=harness();await err(await post(h.handler,{kind:'meal_photo',images:[big,big,big,big]}),400,'invalid_request');assert.equal(h.calls.openai.length,0,'total chars cap');}
  // 순수 함수.
  assert.equal(mp.MEAL_IMAGES_MAX,4);
  assert.deepEqual(mp.dedupeMealItems([{name:'가 나'},{name:'가나'},{name:'다'}]).map(i=>i.name),['가 나','다']);
  assert.equal(mp.parseMealPhoto(JSON.stringify({food:true,items:Array.from({length:10},(_,i)=>({name:'음식'+i,amount:'1',grams:1,kcal:10,carb_g:2,protein_g:0,fat_g:0}))})),null,'10 lines is too many for one picture');
  assert.equal(mp.parseMealPhoto(JSON.stringify({food:true,items:Array.from({length:10},(_,i)=>({name:'음식'+i,amount:'1',grams:1,kcal:10,carb_g:2,protein_g:0,fat_g:0}))}),mp.MEAL_ITEMS_MAX_MULTI).items.length,10);
});

// 이용자 기능 줄이기(이슈 #5071): 식사 기록은 [생활](기능 키 life) 화면이다. 서버도 같은 키로 닫는다 — 키 없음·함수 없음·읽기 실패 모두 403, AI·표 읽기 0번.
test('life feature gate: without the life key (or when the feature list cannot be read) → 403 feature_off before any AI call or table read; AI off → 403 ai_off first',async()=>{
  const body=JSON.parse(JSON.stringify({kind:'meal_photo',image:IMG}));
  for(const features of [[],['calls','full_app'],()=>new Response('{}',{status:404}),()=>new Response('{}',{status:500}),'life',[1]]){
    const {handler,calls,db}=harness({features});
    const res=await post(handler,body);
    assert.equal(res.status,403);assert.deepEqual(await res.json(),{ok:false,error:'feature_off',message:'이 계정에서는 쓰지 않는 기능이에요.'});
    assert.equal(calls.openai.length,0);assert.deepEqual(db.app_ai_daily_usage,[]);
    assert.deepEqual(calls.rest.map(c=>c.table),['app_workspace_members'],'only the owner check ran');
  }
  const off=harness({aiMonth:{...AI_MONTH_UNDER,cap_krw:0,ai_off:true}});
  const r=await post(off.handler,body);
  assert.equal(r.status,403);assert.equal((await r.json()).error,'ai_off');assert.equal(off.calls.openai.length,0);
  const ok=harness();
  assert.equal((await post(ok.handler,body)).status,200,'the operator workspace (life key) is unchanged');assert.equal(ok.calls.openai.length,1);
});
