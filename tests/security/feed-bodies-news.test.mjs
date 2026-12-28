// NEWS-전면개편 P2b ②: news-feed가 수집 때 본문 블록을 공용 본문 표 app_news_article_bodies(기사마다 한 줄)에 넣는다(설계 news-overhaul 4.3·4.7절).
// 요청 #3646: 작업공간별 옛 표(app_news_items·app_feed_bodies)에는 더 쓰지 않는다 — 그쪽으로 요청이 오면 시험이 실패한다.
// 네트워크 없음. 사이트·Supabase는 지어낸 응답이다(example.com·합성 글).
import test from 'node:test';
import assert from 'node:assert/strict';

const H=await import('../../supabase/functions/news-feed/handler.ts');
const NOW=Date.parse('2026-11-06T03:00:00Z');
const SB='https://synthetic.supabase.test',SERVICE='synthetic-service-role-key',SECRET='synthetic-news-feed-cron-secret-0123456789abc';
const WS='a0000000-0000-4000-8000-000000000001',WS2='a0000000-0000-4000-8000-000000000002';
const FN=`${SB}/functions/v1/news-feed`;
const LONG='노동자들은 오늘 합성 견본 기사 문단을 차례로 읽는다. 이 문단은 시험용으로 지어낸 글이다. '.repeat(5);
const PAGE=(n)=>`<html><head><meta property="og:title" content="합성 기사 ${n}"></head><body><nav>합성 메뉴</nav>
<article id="article-view-content-div"><p>${LONG}</p><figure class="photo-layout"><img src="/news/photo/${n}.jpg"><figcaption>합성 캡션 ${n}</figcaption></figure><p>${LONG}</p></article></body></html>`;
const ART=n=>`https://www.beminor.com/news/articleView.html?idxno=${n}`;

function world({items=[],sources=[],clockStep=0,sites={}}={}){
 const calls=[],bodies=[],old=[];let t=NOW;
 const res=(v,s=200)=>new Response(v===null?null:JSON.stringify(v),{status:s,headers:{'content-type':'application/json'}});
 const doFetch=async(url,init={})=>{
  const u=new URL(url),method=init.method??'GET',body=init.body?JSON.parse(init.body):undefined;
  calls.push({url:u.href,method,body,prefer:init.headers?.Prefer});
  if(u.origin===SB){
   const p=u.pathname.replace('/rest/v1/','');
   if(p==='rpc/app_workspace_ai_month')return res({month:'2026-11',exempt:false,cap_krw:3000,openai_input_tokens:0,openai_output_tokens:0,gemini:[]}); // AI-사람별한도: 기본은 한도 아래
   // NEWS-운영자만(S63-03): 'outside' 키 작업공간 = 켠 줄의 첫 작업공간.
   if(p==='rpc/app_operator_feature_workspace')return res(body?.p_feature==='outside'?(sources[0]?.workspace_id??null):null);
   if(p==='app_outside_sources')return res(sources.map(r=>({enabled:true,...r}))); // 이 시험의 줄은 모두 켠 줄(서버 함수가 enabled 칸으로 가른다)
   if(/^(app_news_items|app_feed_bodies|app_news_id_map|app_now_details|rpc\/app_news_refs_sync)(\?|$|\/)/.test(p)){old.push(method+' '+p);throw new Error('옛 표 요청: '+method+' '+p);}
   if(p==='app_news_article_bodies'&&method==='POST'){for(const b of [].concat(body)){const i=bodies.findIndex(x=>x.article_id===b.article_id);
     if(i<0)bodies.push(b);else if(/merge-duplicates/.test(init.headers.Prefer))bodies[i]=b;}return res(null,201);}
   if(p==='app_news_articles'&&method==='GET'){
    const q=u.searchParams;
    if(q.get('app_news_article_bodies')==='is.null'){ // 본문 블록 줄이 아직 없는 기사만(공용 본문은 기사 줄에 붙어 오는 embed)
     const lane=q.get('lane').slice(3),key=q.get('source_key')?.slice(3);
     return res(items.filter(i=>i.lane===lane&&(!key||i.source_key===key)&&!bodies.some(b=>b.article_id===i.id)));
    }
    return res([]);
   }
   return res(null,204);
  }
  t+=clockStep;
  const site=sites[u.href];
  if(site===undefined)return new Response('',{status:404});
  return new Response(site.body,{status:site.status??200,headers:{'content-type':site.type??'text/html; charset=utf-8'}});
 };
 const h=H.createNewsFeedHandler({resolve: async () => ['93.184.216.34'], env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,NEWS_FEED_CRON_SECRET:SECRET})[n],fetch:doFetch,now:()=>t,sleep:async()=>{},log:()=>{}});
 const cron=async(body)=>{const r=await h(new Request(`${FN}?action=run`,{method:'POST',headers:{[H.CRON_HEADER]:SECRET,'content-type':'application/json'},body:JSON.stringify(body)}));const j=await r.json();assert.deepEqual(old,[],'옛 표·보충 함수로 요청이 가지 않는다');return j;};
 return {calls,bodies,cron};
}
const media=(n)=>({id:`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`,lane:'media',source_key:'news-beminor',url:ART(n),title:`합성 기사 ${n}`,summary:'합성 소개',publisher:'비마이너',published_at:null});

test('media: 피드 읽은 뒤 새 기사마다 글 쪽 1번 → 기사 body full + 블록 줄(사진·캡션), AI·열기 한도 안 씀',async()=>{
 const rss=`<rss><channel><item><title>합성 기사 1</title><link>${ART(1)}</link><description>합성 소개</description></item></channel></rss>`;
 const a=media(1); // 공용 기사는 한 줄 — 두 작업공간이 같은 매체를 켜도 기사·본문·원문 읽기는 한 번
 const w=world({items:[a],sources:[{workspace_id:WS,source_key:'news-beminor'},{workspace_id:WS2,source_key:'news-beminor'}],
  sites:{'https://www.beminor.com/rss/allArticle.xml':{body:rss,type:'application/rss+xml'},[ART(1)]:{body:PAGE(1)}}});
 const out=await w.cron({step:'media',source:'news-beminor'});
 assert.equal(out.ok,true);assert.equal(out.bodies,1);assert.equal(out.bodies_deferred,0);
 assert.equal(w.calls.filter(c=>c.url===ART(1)).length,1,'같은 주소는 한 번만 읽음(작업공간 둘이 켜도)');
 assert.deepEqual(w.bodies.map(x=>[x.article_id,x.state,x.rule,x.images]),[[a.id,'ok','news-beminor@2',1]],'본문 블록은 기사마다 한 줄');
 assert.ok(w.bodies.every(x=>!('workspace_id' in x)&&!('news_item_id' in x)),'공용 본문 줄에는 작업공간·옛 줄 칸 없음');
 const img=w.bodies[0].blocks.find(x=>x.t==='img');assert.deepEqual(img,{t:'img',src:'https://www.beminor.com/news/photo/1.jpg',cap:'합성 캡션 1',alt:null});
 assert.ok(!JSON.stringify(w.bodies).includes('합성 메뉴'));
 const patches=w.calls.filter(c=>c.method==='PATCH'&&c.url.includes('/app_news_articles?id=eq.'));
 assert.equal(patches.length,1,'공용 기사 한 줄만 고침');assert.ok(patches.every(p=>p.body.body_kind==='full'&&p.body.body===w.bodies[0].blocks.filter(x=>x.t!=='img').map(x=>x.text).join('\n')));
 assert.ok(!w.calls.some(c=>c.url.includes('api.openai.com')),'요약은 P3 — 수집 때 AI 없음');
 assert.ok(!w.calls.some(c=>c.url.includes('/app_news_days')&&c.method!=='GET'),'열기 하루 한도(fetch_n) 안 셈');
 assert.ok(w.calls.filter(c=>c.method==='POST'&&c.url.includes('/app_news_article_bodies')).every(c=>/on_conflict=article_id/.test(c.url)&&/merge-duplicates/.test(c.prefer)));
});

test('media: 시간 예산을 넘으면 멈추고 남은 것은 다음 대기 기사(pending) 일이 읽음, 30건 상한',async()=>{
 const items=Array.from({length:40},(_,i)=>media(i+1));
 const sites=Object.fromEntries(items.map(i=>[i.url,{body:PAGE(1)}]));
 sites['https://www.beminor.com/rss/allArticle.xml']={body:'<rss><channel></channel></rss>',type:'application/rss+xml'};
 const w=world({items,sources:[{workspace_id:WS,source_key:'news-beminor'}],sites,clockStep:H.RUN_BUDGET_MS/5});
 const out=await w.cron({step:'media',source:'news-beminor'});
 assert.ok(out.bodies>=1&&out.bodies<30,`읽은 수 ${out.bodies}`);assert.ok(out.bodies_deferred>0);
 assert.equal(out.bodies+out.bodies_deferred,H.MEDIA_BODY_PER_RUN,'한 번 30건 상한');
 const w2=world({items,sources:[{workspace_id:WS,source_key:'news-beminor'}],sites});
 const p=await w2.cron({step:'pending'});
 assert.equal(p.bodies,H.MEDIA_BODY_PER_RUN);assert.equal(w2.bodies.length,30);
});

test('읽기 실패·허용 밖 주소·키워드(구글 중계)는 블록 없이 까닭 코드만',async()=>{
 const off={...media(7),url:'https://other.example.com/a/7'};
 const down=media(8);
 const w=world({items:[off,down],sources:[{workspace_id:WS,source_key:'news-beminor'}],
  sites:{'https://www.beminor.com/rss/allArticle.xml':{body:'<rss><channel></channel></rss>',type:'application/rss+xml'},[ART(8)]:{body:'',status:503}}});
 await w.cron({step:'media',source:'news-beminor'});
 assert.deepEqual(w.bodies.map(b=>[b.article_id,b.state,b.reason,b.blocks.length]).sort(),[[off.id,'failed','off_host',0],[down.id,'failed','http_5xx',0]].sort());
 assert.ok(!w.calls.some(c=>c.url.startsWith('https://other.example.com')),'허용 밖 주소는 요청하지 않음');
 // 키워드 단계(S59-1)는 밖에서 새로 찾지 않고 본문 줄도 만들지 않는다 — 옛 키워드 기사(구글 중계 주소)도 읽지 않는다.
 const kw={id:'c0000000-0000-4000-8000-000000000201',lane:'keyword',url:'https://news.google.com/rss/articles/x'};
 const w2=world({items:[kw]});
 const k=await w2.cron({step:'keywords'});
 assert.equal(k.ok,true);assert.equal(k.relay,undefined);assert.deepEqual(w2.bodies,[]);
 assert.ok(!w2.calls.some(c=>!c.url.startsWith(SB)),'바깥 주소(중계 주소 포함)는 읽지 않음');
});
