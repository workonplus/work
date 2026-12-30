import test from 'node:test';
import assert from 'node:assert/strict';

// READ-추천 ② 서버(S73-147, 설계 docs/design/reading-recommend.md 4-3·8절 ②): 진짜 ai-assist 처리기, kind=read_recs.
// 합성 Supabase(Auth + PostgREST owner 줄 + 기능 판정), OpenAI는 부르면 실패로 잡는다(AI 없음). 네트워크·실제 열쇠 없음, 합성 글만.
const {createAiAssistHandler}=await import('../supabase/functions/ai-assist/handler.ts');
const rec=await import('../supabase/functions/ai-assist/read-recs.ts');
// 맨 앞 문(이슈 #5071)이 모든 쓰임 앞에서 이번 달 판정을 한 번 읽는다 — 기본 답(운영자 아님·AI 켬)을 붙인다.
const {withAiMonth}=await import('./security/helpers/ai-month-fake.mjs');

const SB='https://synthetic.supabase.test',FN=`${SB}/functions/v1/ai-assist`;
const WS='a0000000-0000-4000-8000-000000000001',OWNER='b0000000-0000-4000-8000-000000000001',OTHER_WS='a0000000-0000-4000-8000-000000000009',STRANGER='b0000000-0000-4000-8000-000000000009';
const DAY='2026-12-01',NOW=Date.parse('2026-11-30T21:30:00Z'); // 한국 12/1 06:30
const id=i=>`c0000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
const oid=i=>`d0000000-0000-4000-8000-${String(i).padStart(12,'0')}`;
const art=(i,title,extra={})=>({id:id(i),title,title_ko:null,publisher:'가상신문',summary:'',url:`https://news.example.test/${i}`,published_at:null,created_at:new Date(NOW-i*60000).toISOString(),source_key:`src${i%9}-x`,lang:'ko',state:'ok',...extra});
const respond=(body,status=200)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json'}});

function harness({features=['outside'],articles=null,outsides=[],interests=[],ratings=[],picks=[],reads=[],marks=[],omarks=[],signals=[],profile=null,owner=true,now=NOW}={}){
  const calls={openai:0,rest:[],logs:[]};
  const arts=articles??Array.from({length:40},(_,i)=>art(i+1,`가상 글 ${i+1}번 이야기`));
  const db={app_workspace_members:owner?[{workspace_id:WS,user_id:OWNER,role:'owner'}]:[],app_home_day_picks:structuredClone(picks),app_news_articles:structuredClone(arts),app_outside_articles:structuredClone(outsides),
    app_now_interests:structuredClone(interests),app_read_ratings:structuredClone(ratings),app_news_reads:structuredClone(reads),app_outside_reads:[],app_news_marks:structuredClone(marks),app_outside_article_marks:structuredClone(omarks),
    app_news_now_signals:structuredClone(signals),app_outside_now_signals:[],app_suborganizations:[],app_suborganization_assignees:[],app_spaces:[],
    app_profiles:profile?[{user_id:OWNER,view_prefs:profile}]:[]};
  const cmp=(v,op,val)=>{
    if(op==='eq')return String(v)===val;
    if(op==='is')return val==='null'?v==null:String(v)===val;
    if(op==='not.is')return val==='null'?v!=null:String(v)!==val;
    if(op==='in')return val.slice(1,-1).split(',').includes(String(v));
    if(op==='not.in')return !val.slice(1,-1).split(',').includes(String(v));
    if(op==='not.like')return v!=null&&!String(v).startsWith(val.replace(/\*$/,''));
    if(op==='gte')return v!=null&&String(v)>=val;
    if(op==='lt')return v!=null&&String(v)<val;
    throw new Error('op '+op);
  };
  const one=(row,expr)=>{const m=/^(not\.(?:is|in|like)|[a-z]+)\.(.*)$/.exec(expr);return cmp(row,m[1],m[2]);};
  const matches=(row,url)=>{for(const [k,v] of url.searchParams){
    if(['select','limit','order','on_conflict'].includes(k))continue;
    if(k==='or'){const parts=v.slice(1,-1).split(',');if(!parts.some(p=>{const [c,...rest]=p.split('.');return one(row[c],rest.join('.'));}))return false;continue;}
    if(!one(row[k],v))return false;}return true;};
  const doFetch=async(input,init={})=>{
    const url=new URL(String(input)),method=init.method||'GET',headers=new Headers(init.headers);
    if(url.origin==='https://api.openai.com'){calls.openai++;return respond({error:'no'},500);}
    assert.equal(url.origin,SB);
    const auth=headers.get('Authorization')||'';
    if(url.pathname==='/auth/v1/user')return auth==='Bearer owner-token'?respond({id:OWNER}):auth==='Bearer stranger-token'?respond({id:STRANGER}):respond({msg:'bad'},401);
    assert.ok(auth==='Bearer owner-token'||auth==='Bearer stranger-token','REST only with the caller token');
    if(url.pathname==='/rest/v1/rpc/app_my_features')return respond(features);
    const table=url.pathname.replace('/rest/v1/','');
    calls.rest.push({table,method,query:decodeURIComponent(url.search),body:init.body?JSON.parse(init.body):null});
    const rows=db[table];assert.ok(rows,'unexpected table '+table);
    const caller=auth==='Bearer owner-token'?OWNER:STRANGER;
    if(method==='GET'){
      let out=rows.filter(r=>(table==='app_workspace_members'||table==='app_suborganization_assignees'||table==='app_profiles'?r.user_id===caller:table==='app_news_articles'||table==='app_outside_articles'?true:r.workspace_id===WS)&&matches(r,url));
      const order=url.searchParams.get('order');
      if(order&&order.endsWith('.desc')){const c=order.split('.')[0];out=[...out].sort((a,b)=>String(b[c]).localeCompare(String(a[c])));}
      return respond(out.slice(0,Number(url.searchParams.get('limit')||1e9)));
    }
    const b=init.body?JSON.parse(init.body):null;
    if(table==='app_home_day_picks'&&method==='POST'){
      assert.deepEqual(Object.keys(b).sort(),['day','workspace_id'],'insert only workspace and day');
      assert.equal(b.workspace_id,WS);
      if(!rows.some(r=>r.workspace_id===b.workspace_id&&r.day===b.day))rows.push({...b,reads:[],recs:[],recs_at:null,run_at:null});
      return respond('',201);
    }
    if(table==='app_home_day_picks'&&method==='PATCH'){
      assert.deepEqual(Object.keys(b).sort(),['recs','recs_at'],'update only recs and recs_at');
      assert.ok(url.searchParams.get('workspace_id')==='eq.'+WS,'update only my workspace row');
      for(const r of rows)if(r.workspace_id===WS&&matches(r,url))Object.assign(r,structuredClone(b));
      return new Response(null,{status:204});
    }
    throw new Error('unexpected write '+method+' '+table);
  };
  const env=k=>({SUPABASE_URL:SB,SUPABASE_ANON_KEY:'anon-key',OPENAI_API_KEY:'sk-test'}[k]);
  const handler=createAiAssistHandler(withAiMonth({env,fetch:doFetch,now:()=>now,log:(code,detail)=>calls.logs.push({code,detail}),sleep:async()=>{}}));
  const call=(body,token='owner-token')=>handler(new Request(FN,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body)}));
  return {db,calls,call};
}

test('입력 검사: kind·day만, 실제 날짜만 — 틀리면 400이고 아무것도 읽지 않는다',async()=>{
  assert.deepEqual(rec.parseReadRecsRequest({kind:'read_recs',day:DAY}),{day:DAY});
  for(const b of [{kind:'read_recs'},{kind:'read_recs',day:'2026-02-30'},{kind:'read_recs',day:'2026-12-1'},{kind:'read_recs',day:20261201},{kind:'read_recs',day:DAY,size:20},{kind:'read_recs',day:DAY,workspace_id:OTHER_WS}]){
    const h=harness();const r=await h.call(b);
    assert.equal(r.status,400,JSON.stringify(b));
    assert.ok(!h.calls.rest.some(c=>c.table==='app_news_articles'),'no reads on a bad request');
  }
});

test('owner가 아니거나 로그인이 없으면 거절(남의 작업공간 묶음을 만들지 않는다)',async()=>{
  const h=harness({owner:false});
  const r=await h.call({kind:'read_recs',day:DAY},'stranger-token');
  assert.equal(r.status,403);
  assert.ok(!h.calls.rest.some(c=>c.table==='app_home_day_picks'||c.table==='app_news_articles'));
  const a=await harness().call({kind:'read_recs',day:DAY},'nobody');
  assert.equal(a.status,401);
});

test('하루 한 번: 처음 열면 규칙 점수로 하루 개수만큼 저장(AI 없음), 다시 열면 고르지 않고 저장된 묶음',async()=>{
  const h=harness({profile:{rec_size:12}});
  const r=await h.call({kind:'read_recs',day:DAY});
  assert.equal(r.status,200);
  const j=await r.json();
  assert.equal(j.kind,'read_recs');assert.equal(j.size,12);assert.equal(j.recs.length,12);assert.ok(j.recs_at);
  assert.equal(h.calls.openai,0,'AI를 부르지 않는다');
  assert.ok(!h.calls.rest.some(c=>c.table==='app_ai_daily_usage'),'사용량·한도에 잡지 않는다');
  for(const it of j.recs){assert.deepEqual(Object.keys(it).sort(),['id','score','type','why']);assert.equal(it.type,'news');assert.ok(it.why);}
  const saved=h.db.app_home_day_picks.find(x=>x.day===DAY);
  assert.equal(saved.recs.length,12);assert.ok(!JSON.stringify(saved.recs).includes('가상 글'),'제목은 저장하지 않는다');
  const perSource={};for(const it of j.recs){const s=h.db.app_news_articles.find(a=>a.id===it.id).source_key;perSource[s]=(perSource[s]||0)+1;}
  assert.ok(Object.values(perSource).every(n=>n<=4),'한 매체 1/3까지');
  // 두 번째 열기: 같은 날 → 글을 다시 읽지도 쓰지도 않는다.
  const before=h.calls.rest.length;
  const j2=await (await h.call({kind:'read_recs',day:DAY})).json();
  assert.equal(j2.skipped,'fresh');assert.deepEqual(j2.recs,j.recs);
  const after=h.calls.rest.slice(before);
  assert.ok(!after.some(c=>c.method!=='GET'),'no writes on the second open');
  assert.ok(!after.some(c=>c.table==='app_news_articles'),'no article reads on the second open');
  assert.ok(h.calls.logs.every(l=>!JSON.stringify(l).includes('가상 글')),'로그에는 숫자만');
});

test('하루 개수 N은 10~20: 프로필 값(10·12·15·20) 아니면 15, 글이 모자라면 있는 만큼',async()=>{
  for(const [prefs,n] of [[{rec_size:10},10],[{rec_size:20},20],[{rec_size:11},15],[null,15]]){
    const j=await (await harness({profile:prefs}).call({kind:'read_recs',day:DAY})).json();
    assert.equal(j.size,n);assert.equal(j.recs.length,n);
  }
  const few=await (await harness({articles:[art(1,'가상 하나'),art(2,'가상 둘')]}).call({kind:'read_recs',day:DAY})).json();
  assert.equal(few.recs.length,2);
});

test('재료 거르기: 제외 키워드·읽은 글·숨긴 글·지난 묶음 글은 빠지고, 관심 키워드 글이 앞에, 남의 작업공간 줄은 쓰지 않는다',async()=>{
  const articles=[art(1,'가상 노동 파업 기획'),art(2,'가상 연예 가십'),art(3,'가상 읽은 글'),art(4,'가상 숨긴 글'),art(5,'가상 어제 추천 글'),art(6,'[속보] 가상 사고'),
    ...Array.from({length:20},(_,i)=>art(10+i,`가상 평범 ${i}번`))];
  const h=harness({articles,profile:{rec_size:10},
    interests:[{workspace_id:WS,place:'read',side:'avoid',state:'confirmed',topic:'연예'},{workspace_id:WS,place:'read',side:'like',state:'confirmed',topic:'노동'},
      {workspace_id:WS,place:'brief',side:'rule',state:'confirmed',topic:'평범'},{workspace_id:OTHER_WS,place:'read',side:'avoid',state:'confirmed',topic:'평범'}],
    reads:[{workspace_id:WS,article_id:id(3),read_at:new Date(NOW-3600000).toISOString()}],
    marks:[{workspace_id:WS,article_id:id(4),hidden_at:new Date(NOW).toISOString()}],
    picks:[{workspace_id:WS,day:'2026-11-30',reads:[],recs:[{type:'news',id:id(5),score:3,why:'노동'}],recs_at:new Date(NOW-86400000).toISOString()}]});
  const j=await (await h.call({kind:'read_recs',day:DAY})).json();
  const ids=j.recs.map(r=>r.id);
  assert.equal(ids.length,10);
  for(const n of [2,3,4,5,6])assert.ok(!ids.includes(id(n)),'excluded '+n);
  assert.equal(ids[0],id(1),'관심 키워드 글이 맨 앞');assert.match(j.recs[0].why,/노동/);
  const q=h.calls.rest.find(c=>c.table==='app_now_interests').query;
  assert.ok(q.includes('place=eq.read')&&q.includes(`workspace_id=eq.${WS}`),'읽기 곳 줄만, 내 작업공간만');
});

test("기능 키 'outside'가 없으면 글을 읽지 않고 묶음을 만들지 않는다; 다른 날은 만들지 않고 저장된 것만",async()=>{
  const h=harness({features:[]});
  const j=await (await h.call({kind:'read_recs',day:DAY})).json();
  assert.equal(j.skipped,'no_feature');assert.deepEqual(j.recs,[]);
  assert.ok(!h.calls.rest.some(c=>c.table==='app_news_articles'||c.method!=='GET'));
  const past=[{workspace_id:WS,day:'2026-11-28',reads:[],recs:[{type:'news',id:id(7),score:2,why:'사설·칼럼'}],recs_at:'2026-11-27T21:00:00Z'}];
  const h2=harness({picks:past});
  const j2=await (await h2.call({kind:'read_recs',day:'2026-11-28'})).json();
  assert.equal(j2.skipped,'not_today');assert.deepEqual(j2.recs.map(r=>r.id),[id(7)]);
  assert.ok(!h2.calls.rest.some(c=>c.method!=='GET'||c.table==='app_news_articles'));
});

test('새 글이 없으면 저장하지 않고(다음 열기에 다시), 어제 만든 묶음은 오늘 다시 만든다',async()=>{
  const h=harness({articles:[]});
  const j=await (await h.call({kind:'read_recs',day:DAY})).json();
  assert.equal(j.skipped,'no_material');assert.ok(!h.calls.rest.some(c=>c.method!=='GET'));
  const stale=[{workspace_id:WS,day:DAY,reads:[],recs:[{type:'news',id:id(1),score:1,why:'새 글'}],recs_at:'2026-11-30T14:00:00Z'}]; // 한국 11/30 23시에 만든 줄
  const h2=harness({picks:stale,profile:{rec_size:10}});
  const j2=await (await h2.call({kind:'read_recs',day:DAY})).json();
  assert.equal(j2.recs.length,10);assert.ok(!j2.skipped);
  assert.ok(rec.recsFresh({recs:j2.recs,recs_at:j2.recs_at},DAY));
  assert.ok(!rec.recsFresh({recs:[],recs_at:j2.recs_at},DAY),'빈 묶음은 새것으로 보지 않는다');
});

test('사회운동 글도 함께 고르고(읽을 거리 묶음), 별로예요 받은 같은 제목은 빠진다',async()=>{
  const outsides=[{id:oid(1),title:'가상 연대 기고',title_ko:null,summary_ko:'요약',url:'https://move.example.test/1',published_at:null,fetched_at:new Date(NOW-60000).toISOString(),source_key:'move-x',lang:'ko'}];
  const articles=[art(1,'가상 싫은 글'),...Array.from({length:15},(_,i)=>art(10+i,`가상 평범 ${i}번`))];
  const h=harness({articles,outsides,profile:{rec_size:10},ratings:[{workspace_id:WS,news_article_id:id(1),outside_article_id:null,rating:-1,rated_at:new Date(NOW).toISOString()}]});
  const j=await (await h.call({kind:'read_recs',day:DAY})).json();
  assert.ok(j.recs.some(r=>r.type==='outside'&&r.id===oid(1)));
  assert.match(j.recs.find(r=>r.id===oid(1)).why,/읽을 거리/);
  assert.ok(!j.recs.some(r=>r.id===id(1)),'👎 받은 글은 빠진다');
});
