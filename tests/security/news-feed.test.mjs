// NEWS-클리핑 B: Edge news-feed(입구 열쇠·로그인 owner·열린 주소 규칙·robots·유료벽·번역 버튼·하루 한도·저장 경계).
// 네트워크 없음: 사이트·Supabase·OpenAI는 모두 지어낸 응답이다(example.org·synthetic 주소).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const F=await import('../../supabase/functions/_shared/feed-fetch.ts');
const C=await import('../../supabase/functions/_shared/news-catalog.ts');
const P=await import('../../supabase/functions/news-feed/page.ts');
const H=await import('../../supabase/functions/news-feed/handler.ts');

const NOW=Date.parse('2026-11-01T03:00:00Z');
const SB='https://synthetic.supabase.test',SERVICE='synthetic-service-role-key',ANON='synthetic-anon-key';
const SECRET='synthetic-news-feed-cron-secret-0123456789abc';
const WS='a0000000-0000-4000-8000-000000000001',USER='b0000000-0000-4000-8000-000000000001';
const JWT='synthetic.user.jwt-owner-0001';
const FN='https://synthetic.supabase.test/functions/v1/news-feed';
const ITEM='c0000000-0000-4000-8000-000000000001',ITEM_EN='c0000000-0000-4000-8000-000000000002',ITEM_G='c0000000-0000-4000-8000-000000000003';
const LONG='노동자들은 오늘 합성 기사 본문 문단을 읽는다. '.repeat(20);
const ARTICLE=`<html lang="ko"><head><meta property="og:title" content="합성 기사 제목"><meta property="og:site_name" content="합성일보">
<meta property="article:published_time" content="2026-10-31T09:00:00+09:00"><meta name="description" content="공개 리드 문단."></head>
<body><article><h1>합성 기사 제목</h1><p>${LONG}</p></article></body></html>`;
const PAYWALL=`<html lang="ko"><head><meta property="og:title" content="유료 합성 기사"><meta name="description" content="공개 리드만 있음."></head>
<body><article><p>짧은 앞부분</p><div class="paywall">유료회원 전용 기사입니다</div></article></body></html>`;

// 지어낸 Supabase: 필요한 경로만. 쓰기는 calls에 남긴다.
// 더 쓰지 않는 옛 표·보충 함수 이름(공용 표로 옮겨 감). app_news_now_details(공용 자세히)는 다른 표라 해당 없음.
const OLD_TABLES=/^(app_news_items|app_feed_bodies|app_news_id_map|app_now_details|rpc\/app_news_refs_sync)(\?|$|\/)/;
function fakeWorld(opts={}){
 const calls=[],w_oldHits=[],sites=opts.sites??{},items=opts.items??[],days=opts.days??[];
 const shared=rows=>rows.map(({workspace_id,...a})=>({...a,url_key:a.url_key??a.url,origin:a.origin??'site'})); // 공용 기사 줄에는 작업공간 칸이 없다
 const ai=opts.ai??{summary:'한 문장 요약.'};
 const res=(v,s=200)=>new Response(v===null?null:JSON.stringify(v),{status:s,headers:{'content-type':'application/json'}});
 const doFetch=async(url,init={})=>{
  const u=new URL(url),method=init.method??'GET',body=init.body?JSON.parse(init.body):undefined;
  calls.push({url:u.href,method,body,headers:init.headers});
  if(u.origin===SB){
   if(u.pathname==='/auth/v1/user')return init.headers.Authorization===`Bearer ${JWT}`?res({id:USER}):res({},401);
   const p=u.pathname.replace('/rest/v1/','');
   // NEWS-모두에게열기 E3: 공용 기사는 사용자 로그인(anon 열쇠 + 그 사람 로그인)으로만 읽는다. 여기서는 옛 줄 = 공용 기사(운영자 줄 id = 공용 id).
   if(init.headers.apikey===ANON){
    assert.equal(init.headers.Authorization,`Bearer ${JWT}`,'user reads carry the caller login');
    if(p==='rpc/app_news_article_of')return res([]);
    if(p==='app_news_articles'&&method==='GET')return res(items.filter(i=>`eq.${i.id}`===u.searchParams.get('id')).map(({workspace_id,...a})=>({...a,url_key:a.url_key??a.url,origin:'site'})));
    throw new Error('user login used for '+method+' '+p);
   }
   assert.equal(init.headers.apikey,SERVICE);
   // C1(요청 #3646): 옛 작업공간별 표·옛 id 지도·보충 함수로 오는 요청은 시험을 실패시킨다(요청을 기록하고 던짐 — call()도 끝에 다시 확인).
   if(OLD_TABLES.test(p)){w_oldHits.push(method+' '+p);throw new Error('옛 표 요청: '+method+' '+p);}
   if(p==='rpc/app_workspace_ai_month')return res(opts?.aiMonth??{month:'2026-11',exempt:false,cap_krw:3000,openai_input_tokens:0,openai_output_tokens:0,gemini:[]}); // AI-사람별한도: 기본은 한도 아래
   // NEWS-운영자만(S63-03): 'outside' 키 작업공간(기본은 이 시험의 WS, opts.newsWs로 바꿈 — null이면 아무 곳도 아님).
   if(p==='rpc/app_operator_feature_workspace'&&body?.p_feature==='outside')return res(opts.newsWs===undefined?WS:opts.newsWs);
   if(p==='rpc/app_operator_feature_workspace'&&body?.p_feature==='telegram')return res(opts.opWs??null);
   if(p==='app_workspace_members')return res([{workspace_id:WS}]);
   // 공용 기사 표(작업공간 칸 없음): 읽기는 조건별로 지어낸 줄을 돌려준다. 쓰기는 아래 기본 204(calls에 남음).
   if(p==='app_news_articles'&&method==='GET'){
    const sp=u.searchParams,id=sp.get('id'),state=sp.get('state');
    if(id)return res(shared(items.filter(i=>`eq.${i.id}`===id)));
    if(sp.get('url_key'))return res(shared(items.filter(i=>sp.get('url_key').includes(i.url_key??i.url))));
    if(sp.get('title_ko')==='is.null')return res(shared(opts.untitled??opts.sharedUntitled??[]));
    if(sp.get('translated_at'))return res(opts.todayTitles??[]);
    if(state==='eq.pending'&&sp.get('lane')==='eq.channel')return res(shared(items.filter(i=>i.state==='pending'&&i.lane==='channel')));
    if(sp.get('lane')==='eq.media'&&sp.get('select')==='id,title,title_ko,summary')return res(opts.mediaArticles??[]); // 키워드 단계가 읽는 최근 매체 기사
    return res([]);
   }
   if(p==='app_news_marks'&&method==='GET')return res(opts.marks??[]); // 사람별 표시(키워드)
   if(p==='app_news_days'&&method==='GET')return res(days);
   if(p==='app_outside_sources'&&method==='GET')return res(opts.sources??[]);
   if(p==='app_news_keywords'&&method==='GET')return res(opts.keywords??[]);
   if(p==='rpc/app_news_prune')return res(3);
   return res(null,204);
  }
  if(u.hostname==='translation.googleapis.com'){
   if(opts.google)return opts.google(u,init,body);
   return res({error:{code:403}},403);
  }
  if(u.hostname==='api.openai.com'){
   return res({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(ai)}]}],usage:{input_tokens:100,output_tokens:20}});
  }
  const site=sites[u.href]??sites[u.origin+u.pathname];
  if(site===undefined)return new Response('',{status:404});
  if(typeof site==='function')return site(u);
  return new Response(site.body??'',{status:site.status??200,headers:site.headers??{'content-type':'text/html; charset=utf-8'}});
 };
 const env=n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,SUPABASE_ANON_KEY:ANON,NEWS_FEED_CRON_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key-000000000000',GOOGLE_TRANSLATE_API_KEY:opts.googleKey}[n]);
 const logs=[];
 const handler=H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env,fetch:doFetch,now:()=>NOW,sleep:async()=>{},log:(code,detail)=>logs.push(JSON.stringify({code,...(detail??{})}))});
 const writes=()=>calls.filter(c=>c.url.startsWith(SB+'/rest/')&&c.method!=='GET'&&!c.url.includes('/rest/v1/rpc/app_news_article_of')&&!c.url.includes('/rest/v1/rpc/app_operator_feature_workspace')); // 지도 함수·기능 키 판정은 읽기(POST rpc)
 const outbound=()=>calls.filter(c=>!c.url.startsWith(SB)&&!c.url.startsWith('https://api.openai.com'));
 return {handler,calls,writes,outbound,logs,oldHits:w_oldHits};
}
const cronReq=(action,body={},headers={})=>new Request(`${FN}?action=${action}`,{method:'POST',headers:{[H.CRON_HEADER]:SECRET,'content-type':'application/json',...headers},body:JSON.stringify(body)});
const userReq=(action,body={},headers={})=>new Request(`${FN}?action=${action}`,{method:'POST',headers:{authorization:`Bearer ${JWT}`,'content-type':'application/json',...headers},body:JSON.stringify(body)});
const call=async(w,req)=>{const r=await w.handler(req);assert.deepEqual(w.oldHits,[],'옛 표·보충 함수로 요청이 가지 않는다');return {status:r.status,body:await r.json().catch(()=>null)};};

test('keys: no key, both keys, foreign secret header, wrong secret, wrong action → refused before any read',async()=>{
 const w=fakeWorld();
 assert.equal((await call(w,new Request(FN+'?action=run_plan',{method:'POST',body:'{}'}))).status,401);
 assert.equal((await call(w,cronReq('run_plan',{},{authorization:`Bearer ${JWT}`}))).status,401);
 assert.equal((await call(w,cronReq('run_plan',{},{'x-outside-feed-cron-secret':'x'}))).status,401);
 assert.equal((await call(w,cronReq('run_plan',{},{[H.CRON_HEADER]:SECRET+'x'}))).status,401);
 assert.equal((await call(w,cronReq('translate',{id:ITEM}))).status,400,'user action not on cron key');
 assert.equal((await call(w,userReq('run',{step:'prune'}))).status,400,'cron action not on user key');
 assert.equal(w.outbound().length,0);
 const opt=await w.handler(new Request(FN,{method:'OPTIONS'}));assert.equal(opt.status,204);
});

test('open article url rule: https public hosts only',()=>{
 for(const ok of ['https://example.org/a/1','https://news.example.co.kr/view?id=3'])assert.ok(F.openArticleUrl(ok),ok);
 for(const bad of ['http://example.org/a','https://localhost/a','https://127.0.0.1/a','https://[::1]/a','https://10.0.0.1/','https://0x7f000001/',
  'https://2130706433/','https://intranet/','https://a.internal/x','https://x.local/','https://abc.supabase.co/rest/v1/','https://example.org:8443/',
  'https://user:pw@example.org/','javascript:alert(1)','file:///etc/passwd','https://'+'a'.repeat(2000)+'.org/'])
  assert.equal(F.openArticleUrl(bad),null,bad);
 assert.equal(F.cleanArticleUrl('https://www.example.org/a/1/?utm_source=x&id=7&fbclid=y#top'),'https://www.example.org/a/1/?id=7');
 assert.equal(F.urlKey('https://www.example.org/a/1/?id=7'),'example.org/a/1?id=7');
});

test('catalog: fixed hosts, news- keys, no Naver search API, no Google News search (robots 금지, S59-1)',()=>{
 for(const s of C.NEWS_CATALOG){assert.match(s.key,/^news-[a-z0-9-]{1,34}$/);for(const l of s.lists)assert.ok(new URL(l).protocol==='https:');assert.equal(s.httpHosts,undefined,`${s.key}: http 허용 없음`);}
 const src=readFileSync(new URL('../../supabase/functions/_shared/news-catalog.ts',import.meta.url),'utf8')+readFileSync(new URL('../../supabase/functions/news-feed/handler.ts',import.meta.url),'utf8');
 assert.doesNotMatch(src,/openapi\.naver\.com|X-Naver-Client/i);
 // 구글 뉴스 검색 RSS는 그쪽 robots.txt가 금지 — 그 주소를 만드는 부품·호스트가 수집기 코드에 없다(되살리지 않음).
 assert.doesNotMatch(src,/news\.google\.com|googleNewsUrl|googleSite/);
 for(const s of C.NEWS_CATALOG)assert.ok(!s.hosts.some(h=>/google/i.test(h)),s.key);
 assert.equal(C.newsSourceByKey('https://evil.example'),null);
});

test('article page: full body, paywall lead only, bot check stores nothing, language',()=>{
 const a=P.readArticlePage(ARTICLE,NOW);
 assert.equal(a.state,'ok');assert.equal(a.body_kind,'full');assert.equal(a.title,'합성 기사 제목');assert.equal(a.publisher,'합성일보');assert.equal(a.lang,'ko');
 assert.equal(a.published_at,'2026-10-31T00:00:00.000Z');
 const p=P.readArticlePage(PAYWALL,NOW);
 assert.equal(p.state,'paywall');assert.equal(p.body_kind,'lead');assert.equal(p.body,'공개 리드만 있음.');
 assert.equal(P.readArticlePage('<html><body>Checking your browser before accessing. Just a moment...</body></html>',NOW).state,'bot_check');
 assert.equal(P.guessLang('Workers strike for safe staffing in public services.'),'en');
 assert.equal(P.titleKey('[단독] 합성 기사, 제목! - 합성일보'),P.titleKey('합성 기사 제목'.replace(' 제목',', 제목')));
});

test('pending: body, meta and summary stored; S68-25 — robots.txt is not read for an article page (blocked robots still reads the page)',async()=>{
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://news.example.org/a/1',title:null,summary:null}];
 const w=fakeWorld({items,opWs:WS,sites:{'https://news.example.org/robots.txt':{body:'User-agent: *\nAllow: /',headers:{'content-type':'text/plain'}},'https://news.example.org/a/1':{body:ARTICLE}}});
 const r=await call(w,cronReq('run',{step:'pending'}));
 assert.equal(r.status,200);assert.equal(r.body.done,1);
 const patch=w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM)&&c.body.state).body;
 assert.equal(patch.state,'ok');assert.equal(patch.body_kind,'full');assert.equal(patch.summary,'한 문장 요약.');assert.equal(patch.title,'합성 기사 제목');
 assert.ok(w.calls.some(c=>c.url==='https://news.example.org/a/1'&&c.headers['User-Agent']===H.USER_AGENT));
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://news.example.org')&&(c.headers.Authorization||c.headers.Cookie)));

 assert.ok(!w.calls.some(c=>c.url==='https://news.example.org/robots.txt'),'robots.txt not requested for article pages (S68-25)');

 const w2=fakeWorld({items,opWs:WS,sites:{'https://news.example.org/robots.txt':{body:'User-agent: *\nDisallow: /a/',headers:{'content-type':'text/plain'}},'https://news.example.org/a/1':{body:ARTICLE}}});
 await call(w2,cronReq('run',{step:'pending'}));
 assert.equal(w2.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM)&&c.body?.state).body.state,'ok');
 assert.equal(w2.calls.filter(c=>c.url==='https://news.example.org/a/1').length,1,'page read once, honest User-Agent');
 assert.ok(w2.calls.some(c=>c.url==='https://news.example.org/a/1'&&c.headers['User-Agent']===H.USER_AGENT));
 assert.ok(!w2.calls.some(c=>c.url==='https://news.example.org/robots.txt'));
});

test('pending: redirect to an internal host or a non-https item is not followed',async()=>{
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://news.example.org/a/1'},
  {id:ITEM_EN,workspace_id:WS,lane:'channel',state:'pending',url:'http://news.example.org/plain'}];
 const w=fakeWorld({items,sites:{'https://news.example.org/robots.txt':{body:''},'https://news.example.org/a/1':{status:302,headers:{location:'https://127.0.0.1/admin'}}}});
 await call(w,cronReq('run',{step:'pending'}));
 const states=w.writes().filter(c=>c.url.includes('/app_news_articles')&&c.body?.state).map(c=>c.body.state);
 assert.deepEqual(states,['blocked','blocked']);
 // 본문 블록 줄(P2b): 읽지 않은 까닭만(허용 밖 주소 → off_host), 블록 없음.
 const bodies=w.writes().filter(c=>c.method==='POST'&&c.url.includes('/app_news_article_bodies')).map(c=>[c.body.state,c.body.reason,c.body.blocks.length]);
 assert.deepEqual(bodies,[['failed','off_host',0],['failed','off_host',0]]);
 assert.equal(w.outbound().filter(c=>/127\.0\.0\.1|^http:/.test(c.url)).length,0);
});

test('translate: foreign only, stored once, daily limit, server writes translation',async()=>{
 const en={id:ITEM_EN,workspace_id:WS,lane:'channel',url:'https://example.org/en',title:'Synthetic headline',lang:'en',body:'Synthetic body paragraph.',body_kind:'full',translated_at:null};
 const w=fakeWorld({items:[en],ai:{title_ko:'합성 제목',body_ko:'합성 본문 문단.'}});
 const r=await call(w,userReq('translate',{id:ITEM_EN}));
 assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.status,'translated');
 const patch=w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body;
 assert.equal(patch.title_ko,'합성 제목');assert.equal(patch.body_ko,'합성 본문 문단.');assert.ok(patch.translated_at);
 const stored=fakeWorld({items:[{...en,translated_at:'2026-10-31T00:00:00Z',title_ko:'x',body_ko:'y'}]});
 const s=await call(stored,userReq('translate',{id:ITEM_EN}));
 assert.equal(s.body.status,'stored');assert.ok(!stored.calls.some(c=>c.url.includes('openai')),'no second translation');
 const ko=fakeWorld({items:[{...en,lang:'ko'}]});
 assert.equal((await call(ko,userReq('translate',{id:ITEM_EN}))).status,409);
 const full=fakeWorld({items:[en],days:[{workspace_id:WS,day:'2026-11-01',translate_n:H.TRANSLATE_DAILY}]});
 assert.equal((await call(full,userReq('translate',{id:ITEM_EN}))).status,429);
 assert.ok(!full.calls.some(c=>c.url.includes('openai')));
 for(const bad of [{},{id:'not-a-uuid'},{id:ITEM_EN,url:'https://example.org'}])
  assert.equal((await call(w,userReq('translate',bad))).status,400,JSON.stringify(bad));
 assert.equal((await call(fakeWorld({items:[]}),userReq('translate',{id:ITEM_EN}))).status,404,'other workspace item not found');
});

test('translate after background title: body only, keeps title_ko and first translated_at; stored when body_ko or title-only without body',async()=>{
 const base={id:ITEM_EN,workspace_id:WS,lane:'media',url:'https://example.org/en',title:'Synthetic headline',lang:'en',body:'Synthetic body paragraph.',body_kind:'lead',title_ko:'배경 제목',translated_at:'2026-11-01T00:00:00Z',body_ko:null};
 const w=fakeWorld({items:[base],ai:{title_ko:'다른 제목',body_ko:'합성 본문.'}});
 const r=await call(w,userReq('translate',{id:ITEM_EN}));
 assert.equal(r.body.status,'translated');
 const patch=w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body;
 assert.equal(patch.title_ko,'배경 제목');assert.equal(patch.body_ko,'합성 본문.');assert.equal(patch.translated_at,'2026-11-01T00:00:00Z');
 const done=fakeWorld({items:[{...base,body_ko:'이미'}]});
 assert.equal((await call(done,userReq('translate',{id:ITEM_EN}))).body.status,'stored');assert.ok(!done.calls.some(c=>c.url.includes('openai')));
 const noBody=fakeWorld({items:[{...base,body:null,body_kind:null}]});
 assert.equal((await call(noBody,userReq('translate',{id:ITEM_EN}))).body.status,'stored');assert.ok(!noBody.calls.some(c=>c.url.includes('openai')));
});

test('titles step: one AI call for many foreign titles of the shared articles, title only, daily cap, bad AI lines ignored',async()=>{
 const ids=[1,2,3].map(i=>`d0000000-0000-4000-8000-00000000000${i}`);
 const untitled=ids.map((id,k)=>({id,workspace_id:WS,title:`Synthetic headline ${k+1}`}));
 const w=fakeWorld({untitled,opWs:WS,ai:{titles:[{i:1,ko:'합성 제목 1'},{i:3,ko:'합성 제목 3'},{i:9,ko:'범위 밖'},{i:1,ko:'중복'},{i:2,ko:''}]}});
 const r=await call(w,cronReq('run',{step:'titles'}));
assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.done,3,'done = 이번에 다룬 묶음 줄 수(공용 표 기준, 실제로 채운 줄은 아래 PATCH 수 2)');
 const ai=w.calls.filter(c=>c.url.includes('openai'));
 assert.equal(ai.length,1,'titles batched into one AI call');
 const sent=ai[0].body.input[1].content;
 assert.ok(sent.includes('1\tSynthetic headline 1')&&sent.includes('3\tSynthetic headline 3'));
 const q=w.calls.find(c=>c.method==='GET'&&c.url.includes('title_ko=is.null'));
 assert.ok(q.url.includes('lang=neq.ko'),'foreign only');
 const patches=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(patches.length,2);
 for(const p of patches){assert.ok(p.url.includes('title_ko=is.null'),'never overwrites');assert.deepEqual(Object.keys(p.body).sort(),['title_ko','translated_at','updated_at']);}
 assert.equal(patches[0].body.title_ko,'합성 제목 1');
 const full=fakeWorld({untitled,opWs:WS,todayTitles:Array.from({length:H.TITLES_DAILY},()=>({id:'x'}))});
 const r2=await call(full,cronReq('run',{step:'titles'}));
 assert.equal(r2.body.done,0);assert.equal(r2.body.deferred,3);assert.ok(!full.calls.some(c=>c.url.includes('openai')),'daily cap → no AI');
 assert.equal((await call(fakeWorld(),userReq('run',{step:'titles'}))).status,400,'cron step not on user key');
 const plan=await call(fakeWorld(),cronReq('run_plan'));
 assert.ok(plan.body.steps.includes('titles'));
});

test('open: Google relay links are not read; media items only on catalog hosts',async()=>{
 const g={id:ITEM_G,workspace_id:WS,lane:'keyword',source_key:null,url:'https://news.google.com/rss/articles/synthetic',title:'t',lang:'ko',body:null,body_kind:null};
 const w=fakeWorld({items:[g]});
 const r=await call(w,userReq('open',{id:ITEM_G}));
 assert.equal(r.body.status,'original_only');assert.equal(w.outbound().length,0);
});

// S59-1: 카탈로그에서 뺀 매체(옛 구글 뉴스 매체 단위 줄)의 기사·남의 매체 링크 피드의 기사는 서버가 읽지 않는다 — 누를 때 열기도 원문 링크로만.
test('open·probe: 카탈로그에서 뺀 매체의 기사와 남의 매체 링크 기사는 읽지 않는다(요청 없음, 하루 열기 횟수도 안 씀), 뺀 매체 probe는 400',async()=>{
 const G2='c0000000-0000-4000-8000-000000000013',L1='c0000000-0000-4000-8000-000000000014';
 const g={id:G2,workspace_id:WS,lane:'media',source_key:'news-edaily',url:'https://news.google.com/rss/articles/synthetic2?oc=5',title:'t',lang:'ko',body:null,body_kind:null};
 const l={id:L1,workspace_id:WS,lane:'media',source_key:'news-labourstart',url:'https://other.example.org/news/1',title:'t',lang:'en',body:null,body_kind:null};
 const w=fakeWorld({items:[g,l],sites:{'https://news.google.com/robots.txt':{body:''},'https://news.google.com/rss/articles/synthetic2':{body:'<html><body><article><p>'+LONG+'</p></article></body></html>'}}});
 for(const id of [G2,L1]){const r=await call(w,userReq('open',{id}));assert.equal(r.status,200);assert.equal(r.body.status,'original_only');}
 assert.equal(w.outbound().length,0,'중계 주소·남의 매체 주소로 요청하지 않음');
 assert.equal(w.writes().length,0,'기사 줄·하루 횟수를 고치지 않음');
 for(const key of ['news-edaily','news-busan','news-google']){const pr=await call(w,cronReq('probe',{source:key}));assert.equal(pr.status,400,key);}
 assert.equal(w.outbound().length,0);
 // 화면 목록에는 주소·도메인이 실리지 않는다(키·이름·지역·말·기본 켬뿐).
 assert.ok(!JSON.stringify(C.publicNewsCatalog()).includes('google'));
});

// S59-1 노동과세계(httpsLinks): 글 링크를 https로 바꿔 받아도 서버가 http를 읽는 길은 없다 — 누를 때 열기에서 사이트가 http로 넘기면 따라가지 않는다.
test('open: https로 바꿔 받은 노동과세계 글이 http로 넘겨도 따라가지 않는다(blocked, http 요청 없음)',async()=>{
 const N1='c0000000-0000-4000-8000-000000000015';
 const n={id:N1,workspace_id:WS,lane:'media',source_key:'news-worknworld',url:'https://worknworld.kctu.org/news/articleView.html?idxno=1',title:'t',lang:'ko',body:null,body_kind:null,state:'ok'};
 const w=fakeWorld({items:[n],sites:{'https://worknworld.kctu.org/robots.txt':{body:'User-agent: *\nDisallow: /admin/\n',headers:{'content-type':'text/plain'}},
  'https://worknworld.kctu.org/news/articleView.html':()=>new Response('',{status:302,headers:{location:'http://worknworld.kctu.org/news/articleView.html?idxno=1'}})}});
 const r=await call(w,userReq('open',{id:N1}));
 assert.equal(r.status,200);assert.equal(r.body.status,'blocked');
 assert.ok(w.outbound().every(c=>c.url.startsWith('https://')),'http 주소는 요청하지 않음');
});

test('fill now and prune: daily limit counted on the server; prune via rpc',async()=>{
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://news.example.org/a/1'}];
 const w=fakeWorld({items,days:[{workspace_id:WS,day:'2026-11-01',fill_n:H.FILL_DAILY}]});
 assert.equal((await call(w,userReq('fill_now'))).status,429);
 const p=fakeWorld();
 const r=await call(p,cronReq('run',{step:'prune'}));
 assert.equal(r.body.removed,3);
 assert.ok(p.calls.some(c=>c.url.endsWith('/rest/v1/rpc/app_news_prune')&&c.body.p_limit===H.PRUNE_LIMIT));
});

// S59-1 NEWS-키워드살리기: 키워드 단계는 밖에서 새로 찾지 않는다 — 받은 매체 글(lane=media)을 읽어 '내 표시'(app_news_marks.keywords)만 맞춘다. 새 기사 줄을 넣지 않는다.
// 공용 표 기준: 기사는 한 벌(공용 app_news_articles는 읽기만), 키워드는 작업공간별 내 표시 한 줄(app_news_marks)에만 적는다.
test('keywords: no outbound read, no new article rows; only my marks (app_news_marks) of each workspace get keywords; catalog shows the limits',async()=>{
 const SITES={'https://news.google.com/robots.txt':{body:'User-agent: *\nAllow: /\n',headers:{'content-type':'text/plain'}}};
 const A1='e0000000-0000-4000-8000-000000000071',A2='e0000000-0000-4000-8000-000000000072';
 const mediaArticles=[{id:A1,title:'합성어가 든 제목',title_ko:null,summary:null},{id:A2,title:'다른 제목',title_ko:null,summary:null}];
 const w=fakeWorld({sites:SITES,mediaArticles,keywords:[{workspace_id:WS,word:'합성어'}],sources:[{workspace_id:WS,source_key:'news-khan'}]});
 const r=await call(w,cronReq('run',{step:'keywords'}));
 assert.equal(r.status,200);assert.equal(r.body.step,'keywords');
 assert.equal(w.outbound().length,0,'구글 뉴스 등 바깥 주소를 읽지 않음');
 assert.ok(!w.writes().some(c=>/app_news_articles|app_news_article_bodies/.test(c.url)),'새 기사 줄·본문 줄을 넣거나 고치지 않음(공용 기사는 읽기만)');
 for(const c of w.calls.filter(c=>c.url.includes('/rest/v1/app_news_articles')))assert.match(c.url,/lane=eq\.media/,'매체 글만 본다(채널 기사 아님)');
 const marks=w.writes().filter(c=>c.url.includes('/rest/v1/app_news_marks'));
 assert.equal(marks.length,1,'내 표시는 한 번에 묶어 적음');
 assert.equal(marks[0].method,'POST');assert.match(marks[0].url,/on_conflict=workspace_id,article_id/);
 assert.deepEqual(marks[0].body.map(m=>[m.workspace_id,m.article_id,m.keywords]),[[WS,A1,['합성어']]],'키워드가 든 기사만, 내 작업공간 표시로');
 assert.equal(w.writes().length,marks.length,'다른 쓰기 없음');
 // 끈·지운 키워드는 내 표시에서만 빠진다(별표·폴더·숨김 칸은 건드리지 않음).
 const off=fakeWorld({mediaArticles,marks:[{article_id:A2,keywords:['옛어']}],sources:[{workspace_id:WS,source_key:'news-khan'}]});
 await call(off,cronReq('run',{step:'keywords'}));
 const clr=off.writes();
 assert.equal(clr.length,1);assert.equal(clr[0].method,'PATCH');assert.match(clr[0].url,new RegExp(`app_news_marks\\?workspace_id=eq\\.${WS}&article_id=in\\.\\(${A2}\\)`));
 assert.deepEqual(Object.keys(clr[0].body).sort(),['keywords','updated_at']);assert.deepEqual(clr[0].body.keywords,[]);
 assert.equal(H.KEYWORD_ITEMS_DAILY,undefined,'키워드 기사 하루 상한은 없다(새 줄을 넣지 않음)');
 const cat=await call(fakeWorld(),userReq('catalog'));
 assert.equal(cat.body.limits.keyword_items,undefined);assert.equal(cat.body.limits.keywords,H.KEYWORDS_PER_WORKSPACE);assert.equal(cat.body.limits.translate,20);
 assert.deepEqual(cat.body.ai,{month_capped:false},'AI 한도: 예/아니오만(금액 없음)');
 const capped=await call(fakeWorld({days:[{workspace_id:WS,day:'2026-11-01',ai_input_tokens:1e9,ai_output_tokens:1e9}]}),userReq('catalog'));
 assert.deepEqual(capped.body.ai,{month_capped:true});
});

// NEWS-채널밀림(11/02): 새 것부터, 남은 건수·3일 넘은 건수, 짧은 주소는 열린 주소 규칙 안에서 따라감, 영상은 제목만, 주소 제목은 바꿈.
test('pending: 새 것부터 읽고 남은 대기 건수·3일 넘은 건수를 적는다(건수만)',async()=>{
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://news.example.org/a/1',title:null,summary:null}];
 const w=fakeWorld({items,opWs:WS,sites:{'https://news.example.org/robots.txt':{body:''},'https://news.example.org/a/1':{body:ARTICLE}}});
 const r=await call(w,cronReq('run',{step:'pending'}));
 assert.equal(r.status,200);assert.equal(r.body.done,1);
 assert.equal(typeof r.body.remaining,'number');assert.equal(typeof r.body.stale,'number');
 const first=w.calls.find(c=>c.method==='GET'&&c.url.includes('app_news_articles?state=eq.pending'));
 assert.match(first.url,/order=created_at\.desc/);assert.match(first.url,new RegExp(`limit=${H.PENDING_PER_RUN}`));
 assert.ok(w.calls.some(c=>c.method==='GET'&&/created_at=lt\./.test(c.url)),'3일 넘은 대기 줄을 셈');
 assert.doesNotMatch(JSON.stringify(r.body),/example\.org|합성/,'응답은 건수만');
});

test('pending: 짧은 주소는 열린 주소 규칙 안에서 진짜 기사로 따라가 읽고, 내부 주소로 넘기면 따라가지 않는다',async()=>{
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://naver.me/xAbC12',title:'naver.me/xAbC12',summary:null}];
 const w=fakeWorld({items,opWs:WS,sites:{'https://naver.me/robots.txt':{body:''},'https://naver.me/xAbC12':{status:302,headers:{location:'https://news.example.org/a/1'}},
  'https://news.example.org/robots.txt':{body:''},'https://news.example.org/a/1':{body:ARTICLE}}});
 await call(w,cronReq('run',{step:'pending'}));
 const patch=w.writes().find(c=>c.body?.state).body;
 assert.equal(patch.state,'ok');assert.equal(patch.title,'합성 기사 제목','주소 제목은 기사 제목으로 바꿈');assert.equal(patch.summary,'한 문장 요약.');
});

test('pending: 영상(youtu.be)은 기사로 읽지 않고 공개 oEmbed 제목만, 못 읽으면 제목 "영상"',async()=>{
 const VID='https://youtu.be/AbCdEf12345';
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:VID,title:null,summary:null}];
 const w=fakeWorld({items,sites:{'https://www.youtube.com/robots.txt':{body:''},'https://www.youtube.com/oembed':{body:JSON.stringify({title:'합성 영상 제목',author_name:'합성 채널'}),headers:{'content-type':'application/json'}}}});
 await call(w,cronReq('run',{step:'pending'}));
 const patch=w.writes().find(c=>c.body?.state).body;
 assert.equal(patch.state,'ok');assert.equal(patch.title,'[영상] 합성 영상 제목');assert.equal(patch.publisher,'합성 채널');
 assert.equal(patch.body,undefined);assert.equal(patch.summary,undefined);
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://youtu.be')),'영상 쪽은 요청하지 않음');
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')),'AI 없음');
 const w2=fakeWorld({items,sites:{'https://www.youtube.com/robots.txt':{body:'User-agent: *\nDisallow: /oembed'}}});
 await call(w2,cronReq('run',{step:'pending'}));
 assert.equal(w2.writes().find(c=>c.body?.state).body.title,'영상','못 읽으면 제목 "영상"');
 assert.ok(!w2.calls.some(c=>c.url==='https://www.youtube.com/robots.txt'),'기사·영상 쪽은 robots.txt를 읽지 않음(S68-25)');
 assert.equal(H.videoId('https://www.youtube.com/watch?v=AbCdEf12345'),'AbCdEf12345');assert.equal(H.videoId('https://example.org/watch?v=x'),null);
});

test('titles step: 소개(summary)는 한국어만 받고, 영어 소개를 한국어로 바꿔 쓴다',()=>{
 const ok=H.readTitleSums({titles:[{i:1,ko:'',sum_ko:'합성 소개 요약.'},{i:2,ko:'x',sum_ko:'English only'},{i:3,ko:'x',sum_ko:''},{i:9,ko:'x',sum_ko:'범위 밖'}]},3);
 assert.deepEqual([...ok.entries()],[[1,'합성 소개 요약.']]);
});

// S52-12 NEWS-원문먼저번역 ②: translate 엔진 Google Cloud Translation(가짜 fetch). 열쇠는 비밀값에서만·헤더로만, 없거나 실패하면 AI 번역.
const G=await import('../../supabase/functions/_shared/google-translate.ts');
const GKEY='synthetic-google-key-0123456789abcdef';
const gEcho=(seen)=>async(u,init,body)=>{seen.push({url:u.href,headers:init.headers,body});return new Response(JSON.stringify({data:{translations:body.q.map(t=>({translatedText:'번역 '+t}))}}),{status:200,headers:{'content-type':'application/json'}});};
const gItem={id:ITEM_EN,workspace_id:WS,lane:'channel',url:'https://example.org/en',title:'Synthetic headline',lang:'en',body:'First line.\nSecond line.\n\nThird line.',body_kind:'full',translated_at:null,title_ko:null,body_ko:null};

test('translate google: one call, key in header only, lines kept in order, title only when missing, no AI',async()=>{
 const seen=[];
 const w=fakeWorld({items:[gItem],googleKey:GKEY,google:gEcho(seen)});
 const r=await call(w,userReq('translate',{id:ITEM_EN}));
 assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.status,'translated');assert.equal(r.body.engine,'google');
 assert.equal(seen.length,1);
 assert.equal(seen[0].url,G.GOOGLE_TRANSLATE_URL,'key not in address');
 assert.equal(seen[0].headers['x-goog-api-key'],GKEY);
 assert.deepEqual(seen[0].body,{q:['Synthetic headline','First line.','Second line.','Third line.'],target:'ko',format:'text',source:'en'});
 const patch=w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body;
 assert.equal(patch.title_ko,'번역 Synthetic headline');
 assert.equal(patch.body_ko,'번역 First line.\n번역 Second line.\n번역 Third line.');
 assert.ok(patch.translated_at);
 assert.ok(!w.calls.some(c=>c.url.includes('openai')),'no AI');
 const text=JSON.stringify(r.body)+w.logs.join('')+JSON.stringify(w.writes());
 assert.ok(!text.includes(GKEY),'key never in response, log or DB');
 // 제목 번역이 이미 있으면 본문 줄만 보내고 제목·첫 번역 시각은 그대로.
 const seen2=[];
 const w2=fakeWorld({items:[{...gItem,title_ko:'배경 제목',translated_at:'2026-11-01T00:00:00Z'}],googleKey:GKEY,google:gEcho(seen2)});
 await call(w2,userReq('translate',{id:ITEM_EN}));
 assert.deepEqual(seen2[0].body.q,['First line.','Second line.','Third line.']);
 const p2=w2.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body;
 assert.equal(p2.title_ko,'배경 제목');assert.equal(p2.translated_at,'2026-11-01T00:00:00Z');
 // 저장본이 있으면 Google도 부르지 않는다. 한글 글·하루 한도도 그대로.
 const seen3=[];
 const stored=fakeWorld({items:[{...gItem,body_ko:'이미'}],googleKey:GKEY,google:gEcho(seen3)});
 assert.equal((await call(stored,userReq('translate',{id:ITEM_EN}))).body.status,'stored');assert.equal(seen3.length,0);
 assert.equal((await call(fakeWorld({items:[{...gItem,lang:'ko'}],googleKey:GKEY,google:gEcho(seen3)}),userReq('translate',{id:ITEM_EN}))).status,409);
 assert.equal((await call(fakeWorld({items:[gItem],googleKey:GKEY,google:gEcho(seen3),days:[{workspace_id:WS,day:'2026-11-01',translate_n:H.TRANSLATE_DAILY}]}),userReq('translate',{id:ITEM_EN}))).status,429);
 assert.equal(seen3.length,0);
 // 로그인 없음·다른 작업공간 기사: 막힘, Google 안 부름.
 assert.equal((await call(fakeWorld({items:[],googleKey:GKEY,google:gEcho(seen3)}),userReq('translate',{id:ITEM_EN}))).status,404);
 const anon=fakeWorld({items:[gItem],googleKey:GKEY,google:gEcho(seen3)});
 assert.equal((await call(anon,new Request(`${FN}?action=translate`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({id:ITEM_EN})}))).status,401);
 assert.equal(seen3.length,0);
});

test('translate google: failure or bad shape or no key falls back to AI translation (same entrance, same save)',async()=>{
 for(const google of [async()=>new Response('{}',{status:500}),async()=>new Response(JSON.stringify({data:{translations:[{translatedText:'하나'}]}}),{status:200}),async()=>{throw new Error('net');}]){
  const w=fakeWorld({items:[gItem],googleKey:GKEY,google,ai:{title_ko:'AI 제목',body_ko:'AI 본문.'}});
  const r=await call(w,userReq('translate',{id:ITEM_EN}));
  assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.engine,'ai');
  assert.ok(w.calls.some(c=>c.url.includes('openai')));
  assert.equal(w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body.body_ko,'AI 본문.');
  assert.ok(w.logs.some(l=>l.includes('google_translate_failed')));
  assert.ok(!w.logs.join('').includes(GKEY));
 }
 for(const key of [undefined,'','has space key 0123456789abcdef']){
  const seen=[];
  const w=fakeWorld({items:[gItem],googleKey:key,google:gEcho(seen),ai:{title_ko:'AI 제목',body_ko:'AI 본문.'}});
  const r=await call(w,userReq('translate',{id:ITEM_EN}));
  assert.equal(r.body.engine,'ai');assert.equal(seen.length,0,'no google without a valid key');
 }
});

test('translate google: long body sends only lines up to the limit (in batches) and marks the rest',async()=>{
 const line='x'.repeat(250);
 const body=Array.from({length:150},()=>line).join('\n');
 const seen=[];
 const w=fakeWorld({items:[{...gItem,title_ko:'제목',body}],googleKey:GKEY,google:gEcho(seen)});
 await call(w,userReq('translate',{id:ITEM_EN}));
 const sent=seen.flatMap(s=>s.body.q);
 assert.equal(sent.length,H.TRANSLATE_MAX_CHARS/250,'whole lines up to the limit');
 assert.ok(seen.length>1&&seen.every(s=>s.body.q.length<=G.GOOGLE_BATCH_SEGMENTS&&s.body.q.join('').length<=G.GOOGLE_BATCH_CHARS));
 const ko=w.writes().find(c=>c.url.includes('app_news_articles?id=eq.'+ITEM_EN)).body.body_ko.split('\n').filter(Boolean);
 assert.equal(ko.at(-1),G.TRANSLATE_REST_MARK);assert.equal(ko.length,sent.length+1);
});

test('google helpers: key shape, line picking, batches',()=>{
 assert.equal(G.googleKeyFrom(()=>GKEY),GKEY);
 for(const v of [undefined,'','short','has space 0123456789abcdefghij','a'.repeat(201)])assert.equal(G.googleKeyFrom(()=>v),null);
 assert.deepEqual(G.bodyLines(' a \n\n b\n'),['a','b']);
 assert.deepEqual(G.pickLines(['aa','bb','cc'],4),{take:['aa','bb'],rest:true});
 assert.deepEqual(G.pickLines(['aaaaaa'],4),{take:['aaaa'],rest:true});
 assert.deepEqual(G.pickLines(['a','b'],4),{take:['a','b'],rest:false});
 assert.deepEqual(G.batches(['aa','bb','cc'],2,100),[['aa','bb'],['cc']]);
 assert.deepEqual(G.batches(['aaaa','b','cccccc'],10,5),[['aaaa','b'],['cccccc']]);
});

test('S54-16 titles step: lines the AI answered without a translation get title_tried_at (one PATCH), only retried after TITLE_RETRY_HOURS',async()=>{
 const ids=[1,2,3].map(i=>`d0000000-0000-4000-8000-00000000001${i}`);
 const untitled=ids.map((id,k)=>({id,workspace_id:WS,title:`Synthetic headline ${k+1}`}));
 const w=fakeWorld({untitled,opWs:WS,ai:{titles:[{i:1,ko:'합성 제목 1',sum_ko:''},{i:2,ko:'',sum_ko:''}]}});
 const r=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(r.status,200,JSON.stringify(r.body));assert.equal(r.body.done,3,'done = 이번에 다룬 묶음 줄 수(채운 줄 1 + 시도만 적은 줄 2)');
 // 고르는 줄: 시도 시각이 없거나 TITLE_RETRY_HOURS시간 전보다 오래된 줄만.
 const q=w.calls.find(c=>c.method==='GET'&&c.url.includes('title_ko=is.null'));
 const or=new URL(q.url).searchParams.get('or');
 const before=new Date(NOW-H.TITLE_RETRY_HOURS*3600000).toISOString();
 assert.equal(or,`(title_tried_at.is.null,title_tried_at.lt.${before})`);
 assert.ok(H.TITLE_RETRY_HOURS>=12,'at most twice a day');
 const tried=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('id=in.'));
 assert.equal(tried.length,1,'one PATCH for all untranslated lines');
 assert.deepEqual(tried[0].body,{title_tried_at:new Date(NOW).toISOString()},'only the tried time, no translation columns');
 assert.ok(!tried[0].url.includes('workspace_id'),'공용 기사 줄에는 작업공간 칸이 없다');
 const inList=decodeURIComponent(new URL(tried[0].url).searchParams.get('id'));
 assert.equal(inList,`in.(${ids[1]},${ids[2]})`);
 const filled=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(filled.length,1);assert.deepEqual(Object.keys(filled[0].body).sort(),['title_ko','translated_at','updated_at'],'fully translated line is not marked tried');
});

// NEWS-운영자만(S63-03, 사용자 11/16): News 몫 서버 일은 운영자 기능 키 'outside' 작업공간만. 화면 숨김만으로 끝내지 않는다.
test("NEWS-운영자만: 'outside' 키가 없는 작업공간의 화면 입구는 읽기·AI·저장 없이 403 FEATURE_OFF",async()=>{
 const OTHER='a0000000-0000-4000-8000-0000000000ff';
 const items=[{id:ITEM,workspace_id:WS,lane:'channel',state:'pending',url:'https://news.example.org/a/1'}];
 for(const newsWs of [OTHER,null]){
  const w=fakeWorld({newsWs,items,sites:{'https://news.example.org/robots.txt':{body:''},'https://news.example.org/a/1':{body:ARTICLE}}});
  for(const [action,body] of [['catalog',{}],['fill_now',{}],['open',{id:ITEM}],['translate',{id:ITEM}],['save_url',{url:'https://news.example.org/a/1'}]]){
   const r=await call(w,userReq(action,body));
   assert.equal(r.status,403,`${action} ${newsWs}`);assert.match(JSON.stringify(r.body),/FEATURE_OFF/);
  }
  assert.equal(w.outbound().length,0,'바깥 주소를 읽지 않음');
  assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')),'AI를 부르지 않음');
  assert.equal(w.writes().length,0,'저장하지 않음');
 }
});
test("NEWS-운영자만: 예약 수집(키워드·제목)은 'outside' 키가 없는 작업공간 몫을 하지 않는다",async()=>{
 const OTHER='a0000000-0000-4000-8000-0000000000ff';
 const w=fakeWorld({newsWs:OTHER,keywords:[{workspace_id:WS,word:'합성어'}],sources:[{workspace_id:WS,source_key:'news-khan'}],
  untitled:[{id:ITEM_EN,workspace_id:WS,url_key:'k1',title:'Synthetic headline',summary:null,lang:'en'}]});
 const k=await call(w,cronReq('run',{step:'keywords'}));
 assert.equal(k.status,200);assert.equal(k.body.workspaces,0);
 const t=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(t.status,200);
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')),'제목 번역 AI를 부르지 않음');
 assert.equal(w.writes().length,0);
 const plan=await call(fakeWorld({newsWs:null,sources:[{workspace_id:WS,source_key:'news-khan'}]}),cronReq('run_plan'));
 assert.equal(plan.status,200);assert.deepEqual(plan.body.media??[],[]);
});

// V91-TT1(사용자 12/08 "제목 부터 한국어로 번역해서 보여줘야 호기심이 감"): 수집 때 외국어 제목은 Google 번역 한 요청으로 묶어 title_ko에 저장.
// 실패하면 최근 글은 지금처럼 AI로, 오래된 글은 비워 두고 다음 수집 때 다시. 이미 들어온 빈 제목은 TITLE_BACKFILL_DAYS일까지 조금씩.
const TT_KEY='synthetic_google_key_0123456789abcdef';
const ttGoogleOk=(calls)=>(u,init,body)=>{calls.push({u,headers:init.headers,body});return new Response(JSON.stringify({data:{translations:body.q.map(t=>({translatedText:'합성 번역: '+t}))}}),{status:200,headers:{'content-type':'application/json'}});};
test('V91-TT1 titles step: Google 열쇠가 있으면 외국어 제목 여럿을 Google 한 요청으로 → title_ko 저장, 제목만이면 AI 없음',async()=>{
 const g=[];
 const untitled=[1,2,3].map(i=>({id:`d0000000-0000-4000-8000-00000000002${i}`,workspace_id:WS,url_key:`k2${i}`,title:`Synthetic headline ${i}`,summary:null,lang:'en',created_at:new Date(NOW-3600000).toISOString()}));
 const w=fakeWorld({untitled,opWs:WS,googleKey:TT_KEY,google:ttGoogleOk(g)});
 const r=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(g.length,1,'제목 묶음은 Google 한 요청');
 assert.deepEqual(g[0].body.q,['Synthetic headline 1','Synthetic headline 2','Synthetic headline 3']);
 assert.equal(g[0].body.target,'ko');assert.equal(g[0].body.source,undefined,'원문 언어는 Google이 판단');
 assert.equal(g[0].headers['x-goog-api-key'],TT_KEY,'열쇠는 헤더로만');assert.ok(!g[0].u.href.includes(TT_KEY),'주소에 열쇠 없음');
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')),'제목만이면 AI를 부르지 않음');
 const patches=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(patches.length,3);
 for(const p of patches){assert.ok(p.url.includes('title_ko=is.null'),'덮어쓰지 않음');assert.deepEqual(Object.keys(p.body).sort(),['title_ko','translated_at','updated_at']);}
 assert.equal(patches.find(p=>p.url.includes(untitled[0].id)).body.title_ko,'합성 번역: Synthetic headline 1');
 // 빈 제목 고르기는 Google이 있을 때 TITLE_BACKFILL_DAYS일까지(이미 들어온 글도 조금씩 채움), 한 번에 GOOGLE_TITLE_BATCH개.
 const q=w.calls.find(c=>c.method==='GET'&&c.url.includes('/app_news_articles?')&&c.url.includes('title_ko=is.null'));
 const created=new URL(q.url).searchParams.get('created_at');
 assert.equal(created,'gte.'+new Date(NOW-H.TITLE_BACKFILL_DAYS*86400000).toISOString());
 assert.ok(H.TITLE_BACKFILL_DAYS>H.TITLE_WINDOW_DAYS&&H.GOOGLE_TITLE_BATCH>=H.TITLE_BATCH&&H.GOOGLE_TITLES_DAILY>=H.TITLES_DAILY);
 assert.ok(w.logs.some(l=>l.includes('"titles_done"')&&l.includes('"google":3')));
 assert.ok(!w.logs.some(l=>l.includes(TT_KEY)),'로그에 열쇠 없음');
});
test('V91-TT1 titles step: 공용 기사도 Google 한 요청 → 공용 기사에 title_ko, 오래된 글은 제목만(소개 AI 없음)',async()=>{
 const g=[];
 const OP='a0000000-0000-4000-8000-0000000000aa';
 const sharedUntitled=[
  {id:'e0000000-0000-4000-8000-000000000031',url_key:'s31',title:'Synthetic new headline',title_ko:null,summary:null,lang:'en',created_at:new Date(NOW-3600000).toISOString()},
  {id:'e0000000-0000-4000-8000-000000000032',url_key:'s32',title:'Synthetic old headline',title_ko:null,summary:'Synthetic english lead.',lang:'en',created_at:new Date(NOW-10*86400000).toISOString()},
 ];
 const w=fakeWorld({sharedUntitled,opWs:OP,googleKey:TT_KEY,google:ttGoogleOk(g)});
 const r=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(g.length,1);assert.deepEqual(g[0].body.q,['Synthetic new headline','Synthetic old headline']);
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')),'오래된 글 소개는 AI에 보내지 않음');
 const arts=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(arts.length,2);
 for(const p of arts){assert.ok(p.url.includes('title_ko=is.null'));assert.match(p.body.title_ko,/^합성 번역: /);assert.equal(p.body.title_tried_at,undefined,'소개를 부탁하지 않았으면 시도로 치지 않음');assert.equal(p.body.summary,undefined);}
});
test('V91-TT1 titles step: Google이 실패하면 최근 글은 AI로, 오래된 글은 비워 두고 다음 수집 때 다시(시도 시각도 안 적음)',async()=>{
 const untitled=[
  {id:'d0000000-0000-4000-8000-000000000041',workspace_id:WS,url_key:'k41',title:'Synthetic headline 1',summary:null,lang:'en',created_at:new Date(NOW-3600000).toISOString()},
  {id:'d0000000-0000-4000-8000-000000000042',workspace_id:WS,url_key:'k42',title:'Synthetic headline 2',summary:null,lang:'en',created_at:new Date(NOW-9*86400000).toISOString()},
 ];
 const w=fakeWorld({untitled,opWs:WS,googleKey:TT_KEY,ai:{titles:[{i:1,ko:'합성 AI 제목',sum_ko:''}]}}); // google 응답 없음 → 403
 const r=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(w.calls.filter(c=>c.url.startsWith('https://translation.googleapis.com')).length,1);
 const ai=w.calls.filter(c=>c.url.startsWith('https://api.openai.com'));
 assert.equal(ai.length,1,'최근 글만 AI 한 번');
 const sent=ai[0].body.input[1].content;
 assert.ok(sent.includes('Synthetic headline 1')&&!sent.includes('Synthetic headline 2'),'오래된 글은 AI에 보내지 않음');
 const patches=w.writes().filter(c=>c.method==='PATCH');
 assert.equal(patches.length,1,'최근 글 하나만 고침(오래된 글은 그대로 → 다음 수집 때 다시)');
 assert.equal(patches[0].body.title_ko,'합성 AI 제목');assert.ok(patches[0].url.includes(untitled[0].id));
 assert.ok(!patches.some(p=>'title_tried_at' in p.body));
 // Google 열쇠가 없으면 예전 그대로: 최근 창(TITLE_WINDOW_DAYS일)만, AI 묶음.
 const w2=fakeWorld({untitled:[untitled[0]],opWs:WS,ai:{titles:[{i:1,ko:'합성 AI 제목',sum_ko:''}]}});
 await call(w2,cronReq('run',{step:'titles'}));
 assert.ok(!w2.calls.some(c=>c.url.startsWith('https://translation.googleapis.com')));
 const q2=w2.calls.find(c=>c.method==='GET'&&c.url.includes('title_ko=is.null'));
 assert.equal(new URL(q2.url).searchParams.get('created_at'),'gte.'+new Date(NOW-H.TITLE_WINDOW_DAYS*86400000).toISOString());
});
test('V91-TT1 titles step: AI 월 한도여도 Google 제목은 계속 채운다',async()=>{
 const g=[];
 const untitled=[{id:'d0000000-0000-4000-8000-000000000051',workspace_id:WS,url_key:'k51',title:'Synthetic headline',summary:'Synthetic english lead.',lang:'en',created_at:new Date(NOW-3600000).toISOString()}];
 const capped={month:'2026-11',exempt:false,cap_krw:1,openai_input_tokens:100000000,openai_output_tokens:100000000,gemini:[]};
 const w=fakeWorld({untitled,opWs:WS,googleKey:TT_KEY,google:ttGoogleOk(g),aiMonth:capped});
 const r=await call(w,cronReq('run',{step:'titles'}));
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.equal(g.length,1);assert.ok(!w.calls.some(c=>c.url.startsWith('https://api.openai.com')));
 const patches=w.writes().filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(patches.length,1);assert.equal(patches[0].body.title_ko,'합성 번역: Synthetic headline');assert.equal(patches[0].body.title_tried_at,undefined);
});
