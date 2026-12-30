// OUTSIDE-바깥성명 ③: Edge outside-feed(카탈로그·단체별 읽기·robots·비밀값·로그인 owner·SSRF·저장 경계).
// 네트워크 없음: 사이트·Supabase·OpenAI는 모두 지어낸 응답이다. 표본은 tests/fixtures/outside-feed/(지어낸 HTML·RSS).
import rawTest from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const {OUTSIDE_CATALOG,OUTSIDE_SOURCE_KEYS,allowedUrl,sourceByKey,publicCatalog,prefixOf}=await import('../../supabase/functions/_shared/outside-catalog.ts');
const P=await import('../../supabase/functions/outside-feed/parse.ts');
const H=await import('../../supabase/functions/outside-feed/handler.ts');
const {postView}=await import('../../app/outside-statements-model.mjs');

// 요청 #3646: 작업공간별 옛 표·옛 id 지도는 더 읽지도 쓰지도 않는다. 가짜 저장소가 옛 표 이름으로 오는 요청을 받으면 기록하고,
// 시험이 끝날 때(실패·성공 무관) 한 건이라도 있으면 그 시험을 실패시킨다(함수가 오류를 삼켜도 못 숨긴다).
const OLD_TABLES=/^(app_outside_posts|app_outside_sentences|app_feed_bodies|app_outside_id_map|app_news_items|app_news_id_map)$/;
const oldHits=[];
const test=(name,fn)=>rawTest(name,async(...a)=>{oldHits.length=0;await fn(...a);assert.deepEqual(oldHits,[],'옛 표로 요청이 갔다');});

const FX=name=>readFileSync(new URL(`../fixtures/outside-feed/${name}`,import.meta.url),'utf8');
const NOW=Date.parse('2026-10-31T03:00:00Z');
const SB='https://synthetic.supabase.test';
const SERVICE='synthetic-service-role-key',ANON='synthetic-anon-key';
const SECRET='synthetic-outside-feed-cron-secret-0123456789';
const WS='a0000000-0000-4000-8000-000000000001',WS2='a0000000-0000-4000-8000-000000000002';
const USER='b0000000-0000-4000-8000-000000000001',STRANGER='b0000000-0000-4000-8000-000000000002';
const JWT_OK='synthetic.user.jwt-owner-0001',JWT_STRANGER='synthetic.user.jwt-stranger-01';
const FN='https://synthetic.supabase.test/functions/v1/outside-feed';

// 단체 키 → 목록 표본(카탈로그 lists 순서대로).
const LISTS={kctu:['kctu.html'],kptu:['kptu.html'],kmwu:['kmwu.html'],kfsu:['kfsu.html'],hakbi:['hakbi.html'],edubonbu:['edubonbu.html'],laborparty:['laborparty.html'],kgreens:['kgreens-statement.html','kgreens-press.html'],
  jinboparty:['jinboparty-comment.html','jinboparty-press.html'],justice:['justice-telegram.html'],pssp:['pssp.html','pssp-focus.html','pssp-j2021.html','pssp-report.html','pssp-pamphlet.html','pssp-document.html'],ws:['ws.xml'],platformc:['platformc.html'],leftall:['leftall.html','leftall-newsletter.html'],
  socialism:['socialism.html'],socialist:['socialist-telegram.html'],jacobin:['jacobin.xml'],labornotes:['labornotes.xml'],redpepper:['redpepper.xml'],socialistworker:['socialistworker.xml'],comeandgo:['comeandgo.xml']};
// 단체별 기대: [정규화한 주소, 종류] 순서.
const EXPECT={
  kctu:[['https://nodong.org/statement/310002','statement'],['https://nodong.org/statement/310000','press']],
  kptu:[['https://www.kptu.net/board/detail.aspx?mid=F686C1F3&idx=9001','statement'],['https://www.kptu.net/board/detail.aspx?mid=F686C1F3&idx=9000','press']],
  kmwu:[['https://kmwu.kr/bbs/board.php?bo_table=ce_B12&wr_id=8102','statement'],['https://kmwu.kr/bbs/board.php?bo_table=ce_B12&wr_id=8101','press']],
  kfsu:[['https://kfsu.kr/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C/?mod=document&uid=3302','press'],['https://kfsu.kr/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C/?mod=document&uid=3301','statement']],
  hakbi:[['https://www.hakbi.org/board/media_reports/read/1205','statement'],['https://www.hakbi.org/board/media_reports/read/1203','press']],
  edubonbu:[['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=340','press'],['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=337','statement'],['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=333','comment'],['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=332','press']],
  laborparty:[['https://laborparty.kr/?mod=document&page_id=13642&uid=5001','comment'],['https://laborparty.kr/?mod=document&page_id=13642&uid=5000','comment']],
  kgreens:[['https://kgreens.org/statement/?bmode=view&idx=777','comment'],['https://kgreens.org/press/?bmode=view&idx=778','press']],
  jinboparty:[['https://jinboparty.com/pages/?p=15&b=b_1_2&bn=3001&m=read','comment'],['https://jinboparty.com/pages/?p=286&b=b_1_111&bn=4001&m=read','press']],
  justice:[['https://t.me/justicekr/9006','comment'],['https://t.me/justicekr/9005','comment'],['https://t.me/justicekr/9001','statement']],
  pssp:[['https://pssp.org/bbs/view.php?board=notice&nid=6003','press'],['https://pssp.org/bbs/view.php?board=notice&nid=6001','statement'],
    ['https://pssp.org/bbs/view.php?board=focus&nid=9641','article'],['https://pssp.org/bbs/view.php?board=focus&nid=9640','article'],['https://pssp.org/bbs/view.php?board=j2021&nid=9638','article'],
    ['https://pssp.org/bbs/view.php?board=report&nid=9872','article'],['https://pssp.org/bbs/view.php?board=pamphlet&nid=9460','article'],['https://pssp.org/bbs/view.php?board=document&nid=9714','article']],
  ws:[['https://ws.or.kr/article/40001','statement'],['https://ws.or.kr/article/40000','article'],['https://ws.or.kr/article/39999','statement']],
  platformc:[['https://platformc.kr/2026/10/fake-reading-one','article']],
  leftall:[['https://leftall.com/notice/120','statement'],['https://leftall.com/notice/118','statement'],['https://leftall.com/newsletter/93','article'],['https://leftall.com/newsletter/92','article']],
  socialism:[['https://socialism.jinbo.net/bbs/board.php?bo_table=news&wr_id=55','comment']],
  socialist:[['https://t.me/ksocialist/1203','article'],['http://socialist.kr/fake-statement-1201/','statement']],
  jacobin:[['https://jacobin.com/2026/10/fictional-strike-wave','article']],
  labornotes:[['https://labornotes.org/2026/10/fictional-organizing','article']],
  redpepper:[['https://www.redpepper.org.uk/fictional-red-essay/','article']],
  socialistworker:[['https://socialistworker.co.uk/news/fictional-picket-report/','article']],
  comeandgo:[['https://comeandgoansan.wordpress.com/2026/12/01/fictional-translated-essay/','article']],
};
const itemsOf=s=>LISTS[s.key].flatMap((f,i)=>s.mode==='rss'?P.parseFeed(s,FX(f),NOW):s.mode==='telegram'?P.parseTelegram(s,FX(f),NOW):P.parseListHtml(s,FX(f),s.lists[i]));

// ---- 카탈로그 ------------------------------------------------------------------------------------------------------

test('catalog = decided sources only (Q1·Q2·Q3·Q4·Q5): 정의당은 홈페이지 없이 텔레그램 채널만, no NLR, kptu·leftall·socialist·4 foreign', () => {
  assert.deepEqual(OUTSIDE_SOURCE_KEYS,['kctu','kptu','kmwu','kfsu','hakbi','edubonbu','laborparty','kgreens','jinboparty','justice','pssp','ws','platformc','leftall','socialism','socialist','jacobin','labornotes','redpepper','socialistworker','comeandgo']);
  const all=JSON.stringify(OUTSIDE_CATALOG.map(s=>[s.lists,s.hosts]));
  assert.doesNotMatch(all,/justice21|newleftreview|inthesetimes|thenation|tribunemag|spectrejournal/);
  assert.deepEqual(sourceByKey('kptu').lists,['https://www.kptu.net/board/list.aspx?mid=F686C1F3']);
  assert.deepEqual(sourceByKey('leftall').hosts.includes('leftall.com'),true);
  assert.deepEqual(OUTSIDE_CATALOG.filter(s=>s.lang==='en').map(s=>s.key),['jacobin','labornotes','redpepper','socialistworker']);
  for(const s of OUTSIDE_CATALOG){
    assert.match(s.key,/^[a-z0-9][a-z0-9-]{1,39}$/,'DB source_key check');
    for(const l of s.lists){assert.ok(allowedUrl(s,l),`${s.key} list inside its own hosts`);}
    assert.deepEqual(s.httpHosts??[],s.key==='socialist'?['socialist.kr','www.socialist.kr']:[],'http only for socialist.kr (Q4)');
    assert.equal('allowHttp' in s,false,'옛 칸(단체 전체 http 허용)은 없앰');
    assert.equal(s.hosts.includes('t.me'),['socialist','justice'].includes(s.key),'t.me는 사회주의자(사용자 결정 11/01 21:13)·정의당(S48-23) 채널만');
    assert.equal(s.mode==='telegram',['socialist','justice'].includes(s.key));
    if(s.mode==='html')assert.ok(s.item instanceof RegExp);
  }
  // 화면에 주는 모양에는 주소·규칙이 없다.
  assert.deepEqual(Object.keys(publicCatalog()[0]).sort(),['group','key','lang','name']);
  assert.doesNotMatch(JSON.stringify(publicCatalog()),/https?:/);
});

test('allowedUrl (SSRF): only catalog hosts, https (http only socialist), no userinfo/port/other hosts', () => {
  const k=sourceByKey('kctu'),s=sourceByKey('socialist');
  assert.ok(allowedUrl(k,'https://nodong.org/statement/1'));
  for(const bad of['http://nodong.org/statement/1','https://nodong.org.evil.example/x','https://evil.example/','https://user:pw@nodong.org/','https://nodong.org:8443/',
    'https://127.0.0.1/','http://169.254.169.254/latest/meta-data/','file:///etc/passwd','javascript:alert(1)','https://localhost/','not a url'])
    assert.equal(allowedUrl(k,bad),null,bad);
  assert.ok(allowedUrl(s,'http://socialist.kr/feed'));
  assert.equal(allowedUrl(s,'http://nodong.org/'),null);
  // t.me: 이 단체 채널의 목록·글 경로만, https만.
  assert.ok(allowedUrl(s,'https://t.me/s/ksocialist'));assert.ok(allowedUrl(s,'https://t.me/ksocialist/1201'));
  for(const bad of['http://t.me/s/ksocialist','https://t.me/s/otherchannel','https://t.me/otherchannel/1','https://t.me/ksocialist','https://t.me/s/ksocialist/1',
    'https://t.me/ksocialist/1/2','https://t.me/joinchat/x','https://t.me/robots.txt','https://telegram.me/s/ksocialist','https://t.me/ksocialist/abc'])
    assert.equal(allowedUrl(s,bad),null,bad);
  for(const o of OUTSIDE_CATALOG.filter(x=>x.key!=='socialist'))assert.equal(allowedUrl({...o,hosts:[...o.hosts,'t.me']},'https://t.me/s/ksocialist'),null,`${o.key}: telegram 칸 없으면 t.me 불가`);
});

test('title prefixes decide the kind; notices/press-call posts are dropped', () => {
  assert.equal(prefixOf('[노동자연대 성명] 제목'),'노동자연대성명');
  assert.equal(prefixOf('【논평】 제목'),'논평');
  assert.equal(prefixOf('제목만'),'');
  assert.equal(sourceByKey('kctu').kindOf('[취재요청] x',''),null);
  assert.equal(sourceByKey('leftall').kindOf('[공지] 토론회',''),null);
  // 노동자연대(사용자 결정 11/01 22:30): 기사도 받는다 — 성명 머리말은 statement, 나머지는 article(종류 칸 비움), 공지류 머리말은 뺀다.
  assert.equal(sourceByKey('ws').kindOf('그냥 기사',''),'article');
  assert.equal(sourceByKey('ws').kindOf('[긴 글] 가상 긴 글',''),'article');
  assert.equal(sourceByKey('ws').kindOf('[노동자연대 성명] x',''),'statement');
  assert.equal(sourceByKey('ws').kindOf('[성명] x',''),'statement');
  assert.equal(sourceByKey('ws').kindOf('노동자연대 학생그룹 성명: x',''),'statement');
  assert.equal(sourceByKey('ws').kindOf('[공지] 가상 모임',''),null);
  assert.equal(sourceByKey('ws').kindOf('[안내] 가상 행사',''),null);
});

// ---- 단체별 읽기(표본) -------------------------------------------------------------------------------------------

for(const s of OUTSIDE_CATALOG){
  test(`read ${s.key} (${s.mode}) from the stored sample`, () => {
    const items=itemsOf(s);
    assert.deepEqual(items.map(i=>[i.url,i.kind]),EXPECT[s.key]);
    for(const i of items){
      assert.ok(allowedUrl(s,i.url),'canonical url stays inside catalog hosts');
      assert.match(i.url,/^https?:\/\/\S+$/);assert.ok(i.url.length<=2000);
      assert.ok(i.title.length>=1&&[...i.title].length<=500);assert.doesNotMatch(i.title,/[\u0000-\u001f<>]/);
    }
  });
}

test('list parsing ignores script text, other boards, http links and outside hosts; keeps the longest anchor text', () => {
  const k=sourceByKey('kctu');
  const items=P.parseListHtml(k,FX('kctu.html'),k.lists[0]);
  assert.ok(!items.some(i=>/999|evil/.test(i.url)));
  assert.equal(items[1].title,'[보도자료] 가상 총파업 결과','the "[3]" comment-count link does not replace the title');
  const lp=sourceByKey('labornotes');
  assert.equal(P.parseFeed(lp,FX('labornotes.xml'),NOW)[0].title,'Fictional Organizing & You','Atom html title unescaped');
  assert.equal(P.parseFeed(lp,FX('labornotes.xml'),NOW)[0].author,'Sam Example');
  const ws=P.parseFeed(sourceByKey('ws'),FX('ws.xml'),NOW);
  assert.ok(ws[0].content.length>200&&!/<p>/.test(ws[0].content),'content:encoded as plain text');
  assert.equal(ws[0].published_at,'2026-10-30T00:00:00.000Z');
});

test('article body: scripts/nav/footer/date lines dropped, sentences split, 500-char cap, date read after the title', () => {
  const body=P.extractBody(FX('article-ko.html'),'[성명] 가상 노동법 개악 규탄');
  assert.doesNotMatch(body,/alert|메뉴|Copyright|목록|이전글|2026-10-30/);
  assert.deepEqual(P.splitSentences(body),['가상 정부가 노동법을 바꾸려 한다.','우리는 이를 규탄한다!','가상 구조조정은 인력 감축으로 이어진다.','정원 축소를 멈춰라.','모든 노동자는 함께 싸울 것이다.']);
  assert.equal(P.pageDate(FX('article-ko.html'),'[성명] 가상 노동법 개악 규탄',NOW),'2026-10-29T15:00:00.000Z','2026-10-30 KST midnight');
  const long=P.splitSentences('가'.repeat(1201));
  assert.deepEqual(long.map(s=>s.length),[500,500,201]);
  assert.equal(P.splitSentences('가. '.repeat(4000)).length,3001,'idx 0..3000');
  assert.equal(P.textDate('2027-01-05',NOW),null,'future date');
  assert.equal(P.textDate('2026-02-30',NOW),null,'invalid date');
});

test('decodeBody reads euc-kr boards and utf-8', () => {
  const euc=new Uint8Array([0x3c,0x6d,0x65,0x74,0x61,0x20,0x63,0x68,0x61,0x72,0x73,0x65,0x74,0x3d,0x22,0x65,0x75,0x63,0x2d,0x6b,0x72,0x22,0x3e,0xbc,0xba,0xb8,0xed]);
  assert.match(P.decodeBody(euc,null),/성명$/);
  assert.equal(P.decodeBody(new Uint8Array([0xbc,0xba,0xb8,0xed]),'text/html; charset=EUC-KR'),'성명');
  assert.equal(P.decodeBody(new TextEncoder().encode('성명'),'text/html'),'성명');
});

test('robots.txt: our group wins over *, longest rule wins, Allow wins ties, wildcards and $', () => {
  const r='User-agent: *\nDisallow: /board/\nAllow: /board/list\n\nUser-agent: GPTBot\nDisallow: /\n';
  assert.equal(P.robotsAllows(r,'Web2OutsideFeed','/board/detail.aspx?idx=1'),false);
  assert.equal(P.robotsAllows(r,'Web2OutsideFeed','/board/list.aspx?mid=F'),true);
  assert.equal(P.robotsAllows(r,'Web2OutsideFeed','/statement'),true);
  assert.equal(P.robotsAllows('User-agent: Web2OutsideFeed\nDisallow: /\n\nUser-agent: *\nAllow: /\n','Web2OutsideFeed','/x'),false);
  assert.equal(P.robotsAllows('User-agent: *\nDisallow: /*.aspx$\n','x','/a/list.aspx'),false);
  assert.equal(P.robotsAllows('User-agent: *\nDisallow: /*.aspx$\n','x','/a/list.aspx?x=1'),true);
  assert.equal(P.robotsAllows('','x','/'),true);
  assert.equal(P.robotsAllows('User-agent: *\nDisallow:\n','x','/'),true);
});

// ---- 지어낸 Supabase·사이트·OpenAI ----------------------------------------------------------------------------------

const respond=(body,status=200,headers={})=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers:{'Content-Type':'application/json',...headers}});
const html=(body,status=200,headers={})=>new Response(body,{status,headers:{'Content-Type':'text/html; charset=utf-8',...headers}});
const KEY_CHECK=/^[a-z0-9][a-z0-9-]{1,39}$/;

function harness({sources=[],articles=[],sentences=[],members=[{user_id:USER,workspace_id:WS,role:'owner'}],sites={},robots={},ai,env={},failSentences=false,bodies=[],days=[],google,aiMonth={month:'2026-11',exempt:false,cap_krw:3000,openai_input_tokens:0,openai_output_tokens:0,gemini:[]},map=[],blocked=false,newsWs=WS,articlesDown=false}={}){
  // 공용 표 셋(글·문장·본문 블록)만 있다. 글은 작업공간 칸 없이 주소마다 한 줄. map은 지도 함수(rpc app_outside_article_of)가 돌려줄 옛 id → 공용 id 뿐(표 요청이 아님).
  const db={app_outside_sources:sources.map(r=>({enabled:true,last_ok_at:null,last_error:null,...r})),
    app_outside_articles:articles.map(r=>({title_ko:null,author:null,key_sentences:[],has_body:false,body_ko:null,summary_ko:null,fetched_at:new Date(NOW).toISOString(),...r})),
    app_outside_article_sentences:sentences.map(s=>({...s})),app_outside_article_bodies:bodies.map(b=>({...b})),
    app_workspace_members:members,app_news_days:days.map(d=>({...d}))};
  const calls={site:[],rest:[],ai:[],auth:0,logs:[],google:[]};
  let seq=0;
  const inList=v=>{const m=/^in\.\((.*)\)$/.exec(v);if(!m)return null;const out=[];const re=/"((?:[^"\\]|\\.)*)"|([^,]+)/g;let x;while((x=re.exec(m[1])))out.push(x[1]!==undefined?x[1].replace(/\\(.)/g,'$1'):x[2]);return out;};
  const match=(row,q)=>{for(const [k,v] of q){if(['select','limit','on_conflict','or','order'].includes(k))continue;
    if(v==='is.null'){if(row[k]!=null)return false;}
    else if(v.startsWith('eq.')){if(String(row[k])!==v.slice(3))return false;}
    else if(v.startsWith('neq.')){if(String(row[k])===v.slice(4))return false;}
    else if(v.startsWith('gte.')){if(!(String(row[k])>=v.slice(4)))return false;}
    else if(v==='is.true'){if(row[k]!==true)return false;}
    else if(v.startsWith('in.')){if(!inList(v).includes(String(row[k])))return false;}
    else throw new Error('unsupported filter '+k+'='+v);}
    const or=q.get('or');if(or){
      const lt=/published_at\.lt\.([^,]+),/.exec(or);
      if(lt){const t=Date.parse(lt[1]);const at=row.published_at?Date.parse(row.published_at):null;if(!(at!==null?at<t:Date.parse(row.fetched_at)<t))return false;}
      else{const hand=/^\(rule\.is\.null,rule\.neq\.([^)]+)\)$/.exec(or);if(!hand)throw new Error('unsupported or '+or);if(!(row.rule==null||row.rule!==hand[1]))return false;}}
    return true;};
  // select 칸 나누기: 'a,b,app_outside_article_bodies(state,reason,rule)' → 바깥 쉼표만으로 자른다. 본문 줄은 글 줄에 객체(없으면 null)로 붙는다(PostgREST embed — 글 하나에 하나).
  const splitSel=sel=>{const out=[];let d=0,cur='';for(const c of sel){if(c==='(')d++;if(c===')')d--;if(c===','&&d===0){out.push(cur);cur='';}else cur+=c;}if(cur)out.push(cur);return out;};
  const pick=(row,sel,table)=>{if(!sel||sel==='*')return row;const o={};
    for(const c of splitSel(sel)){const e=/^(app_outside_article_bodies)\((.*)\)$/.exec(c);
      if(e){const b=db.app_outside_article_bodies.find(x=>x.article_id===row.id);o[e[1]]=b?Object.fromEntries(e[2].split(',').map(k=>[k,b[k]])):null;}
      else o[c]=row[c];}return o;};
  function checkPost(p){
    assert.match(p.source_key,KEY_CHECK);assert.ok(['statement','comment','press','article'].includes(p.kind));assert.ok(['ko','en'].includes(p.lang));
    assert.ok(p.title.length>=1&&[...p.title].length<=500&&!/[\u0000-\u001f\u007f]/.test(p.title));
    assert.match(p.url,/^https?:\/\/\S+$/);assert.ok(p.url.length<=2000);
    assert.ok(p.summary_ko==null||([...p.summary_ko].length>=1&&[...p.summary_ko].length<=2000));
    const ks=p.key_sentences??[];assert.ok(Array.isArray(ks)&&ks.length<=3);if(p.lang!=='en')assert.equal(ks.length,0);
    for(const k of ks){assert.deepEqual(Object.keys(k).sort(),['ko','orig']);assert.ok([...k.orig].length>=1&&[...k.orig].length<=300&&[...k.ko].length>=1&&[...k.ko].length<=300);}
    if(p.lang==='en')assert.equal(p.has_body,false,'DB: foreign posts never has_body');
    assert.deepEqual(Object.keys(p).filter(k=>!['source_key','kind','lang','title','title_ko','author','url','published_at','summary_ko','key_sentences','has_body'].includes(k)),[]);
  }
  async function rest(url,init){
    const u=new URL(url),table=u.pathname.replace('/rest/v1/',''),q=u.searchParams,method=init?.method??'GET';
    // NEWS-모두에게열기 E3: 사용자 로그인 읽기(anon 열쇠 + 그 사람 로그인) — 공용 글 읽기 정책 흉내(owner 줄 1개 + 차단 아님), 지도 함수는 자기 작업공간 옛 id만.
    if(init.headers.apikey===ANON){
      const uid=init.headers.Authorization===`Bearer ${JWT_OK}`?USER:init.headers.Authorization===`Bearer ${JWT_STRANGER}`?STRANGER:null;assert.ok(uid,'user reads carry the caller login');
      const mine=db.app_workspace_members.filter(m=>m.user_id===uid&&m.role==='owner'),ok=mine.length===1&&!blocked;
      calls.rest.push(`USER ${method} ${table}?${decodeURIComponent(u.search.slice(1))}`);
      if(OLD_TABLES.test(table)){oldHits.push(`USER ${method} ${table}`);throw new Error('old table '+table);}
      if(table==='rpc/app_outside_article_of'){const b=JSON.parse(init.body);return respond(ok?map.filter(m=>b.p_old.includes(m.old_id)&&m.workspace_id===mine[0].workspace_id).map(m=>({old_id:m.old_id,article_id:m.article_id})):[]);}
      if(table==='app_outside_articles'&&method==='GET')return respond(ok?db.app_outside_articles.filter(r=>match(r,q)).map(r=>pick(r,q.get('select'))):[]);
      throw new Error('user login used for '+method+' '+table);
    }
    assert.equal(init.headers.apikey,SERVICE);
    // NEWS-운영자만(S63-03): 'outside' 키 작업공간(정확히 한 곳, 기본 WS). 읽기라 calls.rest에는 적지 않는다(newsRpc로 셈).
    if(table==='rpc/app_operator_feature_workspace'){calls.newsRpc=(calls.newsRpc??0)+1;return respond(JSON.stringify(JSON.parse(init.body).p_feature==='outside'?newsWs:null));}
    if(table==='app_ai_usage_events'){assert.equal(method,'POST');(calls.events??=[]).push(JSON.parse(init.body));return new Response(null,{status:201});}
    calls.rest.push(`${method} ${table}?${decodeURIComponent(u.search.slice(1))}`);
    if(OLD_TABLES.test(table)){oldHits.push(`${method} ${table}`);throw new Error('old table '+table);}
    if(table==='rpc/app_workspace_ai_month')return new Response(JSON.stringify(aiMonth),{status:200,headers:{'content-type':'application/json'}}); // AI-사람별한도: 기본은 한도 아래
    const rows=db[table];if(!rows)throw new Error('table not allowed: '+table);
    if(table==='app_workspace_members'&&method!=='GET')throw new Error('members are read only');
    if(articlesDown&&table==='app_outside_articles')return respond({code:'x'},500);
    if(method==='GET'){let out=rows.filter(r=>match(r,q));if(q.get('limit'))out=out.slice(0,Number(q.get('limit')));return respond(out.map(r=>pick(r,q.get('select'),table)));}
    const body=init.body?JSON.parse(init.body):null;
    if(method==='POST'&&/^app_outside_(articles|article_sentences|article_bodies)$/.test(table)){
      // 공용 표: on_conflict 칸이 같으면 무시(ignore) 또는 덮기(merge). 작업공간 칸은 없다.
      if(table==='app_outside_article_sentences'&&failSentences)return respond({code:'x'},400);
      const list=Array.isArray(body)?body:[body],keys=(q.get('on_conflict')??'id').split(','),out=[];
      for(const row of list){
        assert.ok(!('workspace_id' in row),'공용 표에 작업공간 칸 없음');
        if(table==='app_outside_articles')checkPost(Object.fromEntries(Object.entries(row).filter(([k])=>k!=='id')));
        if(table==='app_outside_article_sentences'){const art=db.app_outside_articles.find(a=>a.id===row.article_id);assert.ok(art,'sentence must point to a shared article');assert.equal(art.lang,'ko','DB: no sentence rows for foreign posts');
          assert.deepEqual(Object.keys(row).sort(),['article_id','idx','text']);assert.ok(row.idx>=0&&row.idx<=3000&&row.text.length>=1&&[...row.text].length<=500);}
        if(table==='app_outside_article_bodies'){
          // NEWS-전면개편 P2b: 칸 이름·DB 모양·글마다 한 줄(겹치면 그대로 둠 또는 덮기).
          assert.deepEqual(Object.keys(row).filter(k=>k!=='updated_at').sort(),['article_id','blocks','chars','extracted_at','images','reason','rule','state']);
          assert.ok(db.app_outside_articles.some(a=>a.id===row.article_id),'body must point to a shared article');
          assert.ok(['ok','lead','image_only','failed'].includes(row.state));assert.ok(row.blocks.length<=400);
          assert.equal(row.chars,row.blocks.filter(b=>b.t!=='img').reduce((n,b)=>n+[...b.text].length,0));
          assert.equal(row.images,row.blocks.filter(b=>b.t==='img').length);
          for(const b of row.blocks)if(b.t==='img')assert.match(b.src,/^https:\/\/\S+$/);else assert.ok(b.text&&!/[\u0000-\u001f]/.test(b.text));}
        const hit=rows.find(r=>keys.every(k=>r[k]===row[k]));
        if(hit){if(/merge-duplicates/.test(init.headers.Prefer??''))Object.assign(hit,row);continue;}
        const nr={...(table==='app_outside_articles'?{title_ko:null,author:null,key_sentences:[],has_body:false,body_ko:null,fetched_at:new Date(NOW).toISOString()}:{}),...row};rows.push(nr);out.push(nr);}
      return /return=representation/.test(init.headers.Prefer??'')?respond(out.map(r=>pick(r,q.get('select'))),201):new Response(null,{status:201});}
    if(table==='app_news_days'&&method==='POST'){rows.push({...body});return new Response(null,{status:201});}
    if(table==='app_outside_articles'&&method==='PATCH'&&'body_ko' in (body??{})){
      // S52-36 [번역]: body_ko(·비어 있을 때만 title_ko) 한 줄만, 공용 글 id로 고친다.
      assert.ok(q.get('id'),'translate patch names the article');assert.ok(!q.get('workspace_id'),'공용 글에 작업공간 칸 없음');
      assert.deepEqual(Object.keys(body).filter(k=>!['body_ko','title_ko'].includes(k)),[]);
      assert.ok(typeof body.body_ko==='string'&&[...body.body_ko].length>=1&&[...body.body_ko].length<=100000&&!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(body.body_ko));}
    if(method==='PATCH'){for(const r of rows.filter(r=>match(r,q)))Object.assign(r,body);return new Response(null,{status:204});}
    if(method==='DELETE'){const keep=rows.filter(r=>!match(r,q));rows.length=0;rows.push(...keep);return new Response(null,{status:204});}
    throw new Error('unexpected '+method+' '+table);
  }
  const defaultAi=(name,input)=>{
    if(name==='outside_ko_summary')return{summary:'가상 단체가 노동법 개악 규탄 입장 밝힘.'};
    if(name==='outside_en_intro')return{title_ko:'가상 파업 물결',summary_ko:'가상 도시 노동자 파업이 번짐. 다음 단계는 총회임.',
      key_sentences:[{orig:'Workers in a fictional city walked out on Monday.',ko:'가상 도시 노동자들이 월요일 일손을 놓음.'},{orig:'This sentence is not in the article.',ko:'지어낸 문장.'},{orig:'x'.repeat(301),ko:'너무 긴 문장.'}]};
    if(name==='outside_expand')return{terms:['인력 감축','정원 축소','구조조정','감원','  ','인력 감축']};
    throw new Error('unknown ai '+name);};
  const fetcher=async(url,init={})=>{
    const u=new URL(url);
    if(u.origin===SB&&u.pathname.startsWith('/rest/v1/'))return rest(url,init);
    if(u.origin===SB&&u.pathname==='/auth/v1/user'){calls.auth++;const a=init.headers.Authorization;
      return a===`Bearer ${JWT_OK}`?respond({id:USER}):a===`Bearer ${JWT_STRANGER}`?respond({id:STRANGER}):respond({msg:'bad jwt'},401);}
    if(url==='https://translation.googleapis.com/language/translate/v2'){const b=JSON.parse(init.body);calls.google.push({headers:init.headers,body:b});
      if(google)return google(b);return respond({data:{translations:b.q.map(t=>({translatedText:'번역 '+t}))}});}
    if(url==='https://api.openai.com/v1/responses'){const b=JSON.parse(init.body);const name=b.text.format.name;calls.ai.push({name,input:b.input[1].content});
      const out=(ai??defaultAi)(name,b.input[1].content);if(out instanceof Response)return out;
      return respond({status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(out)}]}],usage:{input_tokens:100,output_tokens:50}});}
    // 바깥 사이트: GET만, User-Agent 필수, 리다이렉트는 직접 따라감.
    assert.equal(init.method,'GET');assert.equal(init.redirect,'manual');assert.match(init.headers['User-Agent'],/^Mozilla\/5\.0 \(compatible; Web2OutsideFeed\/1\.0; \+https:\/\/github\.com\/workonplus\/work\//);
    assert.doesNotMatch(init.headers['User-Agent'],/Chrome|Safari|Firefox|Edg\/|Gecko|AppleWebKit|Windows NT|Android|iPhone/,'브라우저 제품 이름으로 위장하지 않음(S68-49)');
    assert.match(init.headers['Accept-Language'],/^ko-KR,ko;/);assert.equal(init.headers['Accept-Encoding'],undefined,'압축은 실행 환경이 알림');
    assert.equal(init.headers.Cookie,undefined);
    assert.equal(init.headers.Authorization,undefined,'never send credentials to outside sites');
    calls.site.push(url);
    if(u.pathname==='/robots.txt'){const r0=robots[u.origin];const r=typeof r0==='function'?r0():r0;return r===undefined?new Response('',{status:404}):r instanceof Response?r:new Response(r,{status:200});}
    const s=sites[url];if(s===undefined)return html('not found',404);return typeof s==='function'?s():s instanceof Response?s:html(s);
  };
  const handler=H.createOutsideFeedHandler({env:n=>({SUPABASE_URL:SB,SUPABASE_SERVICE_ROLE_KEY:SERVICE,SUPABASE_ANON_KEY:ANON,OUTSIDE_FEED_CRON_SECRET:SECRET,WEB2_OPENAI_API_KEY:'synthetic-openai-key',...env})[n],
    fetch:fetcher,now:()=>NOW,sleep:async()=>{},log:(code,d)=>calls.logs.push({code,...d})});
  const cron=(action,body={},headers={})=>handler(new Request(`${FN}?action=${action}`,{method:'POST',headers:{'x-outside-feed-cron-secret':SECRET,'Content-Type':'application/json',...headers},body:JSON.stringify(body)}));
  const user=(action,body={},jwt=JWT_OK,headers={})=>handler(new Request(`${FN}?action=${action}`,{method:'POST',headers:{Authorization:`Bearer ${jwt}`,'Content-Type':'application/json',...headers},body:JSON.stringify(body)}));
  return {db,calls,handler,cron,user};
}

// ---- 입구: 비밀값·로그인·401 ------------------------------------------------------------------------------------

const notKeyRead=(rest)=>rest.filter(c=>!c.startsWith('GET app_cron_keys?'));
test('no key, wrong/short/missing secret, mixed or foreign keys → 401 before any DB or site call; OPTIONS 204', async () => {
  const h=harness();
  const r0=await h.handler(new Request(FN,{method:'OPTIONS'}));assert.equal(r0.status,204);
  const plain=await h.handler(new Request(FN,{method:'POST',body:'{}'}));assert.equal(plain.status,401,'unauthenticated POST (deploy check)');
  const get=await h.handler(new Request(`${FN}?action=run_plan`));assert.equal(get.status,401);
  assert.equal((await h.cron('run_plan',{},{'x-outside-feed-cron-secret':'wrong-secret-wrong-secret-wrong-secret'})).status,401);
  assert.equal((await h.cron('run_plan',{},{'x-outside-feed-cron-secret':SECRET.slice(0,-1)})).status,401);
  assert.equal((await h.cron('run_plan',{},{Authorization:`Bearer ${JWT_OK}`})).status,401,'cron + jwt together');
  assert.equal((await h.cron('run_plan',{},{'x-collector-feed-secret':'x'})).status,401,'foreign secret header');
  assert.equal((await h.user('catalog',{},JWT_OK,{'x-drive-summary-cron-secret':'x'})).status,401);
  assert.equal((await h.user('catalog',{},'short')).status,401,'malformed bearer');
  for(const env of[{OUTSIDE_FEED_CRON_SECRET:undefined},{OUTSIDE_FEED_CRON_SECRET:''},{OUTSIDE_FEED_CRON_SECRET:'too-short-secret'}]){
    const hh=harness({env});assert.equal((await hh.cron('run_plan')).status,401);assert.deepEqual(notKeyRead(hh.calls.rest),[]);}
  // NEWS-전면개편 P1c: 비밀값이 틀린 예약 열쇠는 지문 표(app_cron_keys) 읽기 1번만 하고 다른 표·사이트는 건드리지 않는다.
  assert.deepEqual(notKeyRead(h.calls.rest),[]);assert.equal(h.calls.site.length,0);assert.equal(h.calls.auth,0);
  assert.equal(await H.secretMatches(SECRET,SECRET),true);assert.equal(await H.secretMatches(null,SECRET),false);
});

test('actions are split by entrance; body takes only a catalog key (no url) → no SSRF path', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}]});
  assert.equal((await h.cron('catalog')).status,400,'screen action through cron entrance');
  assert.equal((await h.user('run',{source:'kctu'})).status,400,'cron action through screen entrance');
  assert.equal((await h.cron('run',{source:'kctu',url:'http://169.254.169.254/'})).status,400);
  assert.equal((await h.cron('run',{url:'https://evil.example/'})).status,400);
  const unk=await h.cron('run',{source:'evil'});assert.equal(unk.status,400);assert.equal((await unk.json()).error,'UNKNOWN_SOURCE');
  assert.equal((await h.cron('run',{source:'justice21'})).status,400,'정의당 홈페이지 키는 카탈로그에 없다(Q1, 텔레그램 채널 키는 justice)');
  assert.equal((await h.cron('run_plan',{workspace_id:WS})).status,400,'no workspace from the caller');
  assert.equal(h.calls.site.length,0);
  const big=await h.cron('run',{source:'kctu',pad:'x'.repeat(5000)});assert.ok([400,413].includes(big.status),'body over 4 KB is refused');
});

test('screen entrance: Auth user + exactly one owner row; stranger 403; catalog has no addresses; expand is bounded', async () => {
  const h=harness();
  const bad=await h.user('catalog',{},'synthetic.user.jwt-bad-000000');assert.equal(bad.status,401);
  const s=await h.user('catalog',{},JWT_STRANGER);assert.equal(s.status,403);
  const ok=await h.user('catalog');assert.equal(ok.status,200);const c=await ok.json();
  assert.equal(c.sources.length,OUTSIDE_CATALOG.length);assert.doesNotMatch(JSON.stringify(c),/https?:/);
  assert.equal((await h.user('catalog',{workspace_id:WS2})).status,400);
  const e=await h.user('expand',{query:'구조조정'});assert.equal(e.status,200);
  assert.deepEqual((await e.json()).terms,['인력 감축','정원 축소','감원'],'original dropped, duplicates/blank dropped');
  assert.equal(h.calls.ai.at(-1).input,'구조조정');
  for(const body of[{query:''},{query:'x'.repeat(101)},{query:3},{query:'a',extra:1},{}])assert.equal((await h.user('expand',body)).status,400);
  assert.equal(h.calls.site.length,0,'screen actions never read outside sites');
  const noAi=harness({env:{WEB2_OPENAI_API_KEY:undefined}});assert.equal((await noAi.user('expand',{query:'파업'})).status,503);
});

test('expand: daily cap per user', async () => {
  const h=harness();
  for(let i=0;i<H.EXPAND_DAILY_PER_USER;i++)assert.equal((await h.user('expand',{query:'파업'})).status,200);
  assert.equal((await h.user('expand',{query:'파업'})).status,429);
});

// ---- 예약 실행 ------------------------------------------------------------------------------------------------------

const kctuSites=()=>({
  'https://nodong.org/statement':FX('kctu.html'),
  'https://nodong.org/statement/310002':FX('article-ko.html'),
  'https://nodong.org/statement/310000':FX('article-ko.html').replace('[성명] 가상 노동법 개악 규탄','[보도자료] 가상 총파업 결과').replace('2026-10-30','2023-01-02'),
});

// ---- 화면 입구 read_now(OUTSIDE-이름·바로읽기): 켠 단체 하나를 그 사람 작업공간에만 바로 한 번 ------------------------

test('read_now: owner only, catalog key only, must be enabled in own workspace; cron entrance cannot call it', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'},{workspace_id:WS,source_key:'kptu',enabled:false}],sites:kctuSites()});
  assert.equal((await h.user('read_now',{source:'kctu'},'synthetic.user.jwt-bad-000000')).status,401);
  assert.equal((await h.user('read_now',{source:'kctu'},JWT_STRANGER)).status,403);
  assert.equal((await h.cron('read_now',{source:'kctu'})).status,400,'screen action through cron entrance');
  assert.equal((await h.user('run',{source:'kctu'})).status,400,'cron action through screen entrance');
  for(const body of[{},{source:'justice21'},{source:'kctu',workspace_id:WS2},{source:'kctu',url:'https://evil.example/'},{source:3}])
    assert.ok([400].includes((await h.user('read_now',body)).status),JSON.stringify(body));
  const off=await h.user('read_now',{source:'kptu'});assert.equal(off.status,409);assert.equal((await off.json()).error,'NOT_ENABLED');
  assert.equal((await h.user('read_now',{source:'laborparty'})).status,409,'no row = not enabled');
  assert.equal(h.calls.site.length,0,'nothing read before the checks pass');
});

test('read_now: reads the source into the caller workspace only, counts only, then cooldown', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'},{workspace_id:WS2,source_key:'kctu'}],sites:kctuSites()});
  const r=await h.user('read_now',{source:'kctu'});assert.equal(r.status,200);
  const out=await r.json();
  assert.deepEqual(out,{ok:true,source:'kctu',status:'ok',inserted:2,deferred:0});
  assert.equal(h.db.app_outside_articles.length,2,'글은 공용 표에 한 벌(작업공간 칸 없음) — 켠 작업공간이 둘이어도 줄이 따로 생기지 않는다');
  assert.ok(h.db.app_outside_articles.every(p=>!('workspace_id' in p)));
  assert.ok(h.calls.site.every(u=>u.startsWith('https://nodong.org/')),'catalog hosts only');
  const mine=h.db.app_outside_sources.find(s=>s.workspace_id===WS),other=h.db.app_outside_sources.find(s=>s.workspace_id===WS2);
  assert.equal(mine.last_ok_at,new Date(NOW).toISOString());assert.equal(other.last_ok_at,null);
  assert.doesNotMatch(JSON.stringify(h.calls.logs),/가상|https?:/);
  // 10분 안에 다시 켜면 읽지 않는다(서버 DB 시각 기준, 인스턴스가 달라도 같음).
  const before=h.calls.site.length;
  const again=await h.user('read_now',{source:'kctu'});assert.equal(again.status,200);
  assert.deepEqual(await again.json(),{ok:true,source:'kctu',status:'recent',inserted:0});
  assert.equal(h.calls.site.length,before);
});

test('read_now: new-post cap is smaller than the scheduled run; daily cap per user', async () => {
  assert.ok(H.READ_NOW_MAX_NEW<=H.MAX_NEW_PER_RUN&&H.READ_NOW_BUDGET_MS<H.RUN_BUDGET_MS&&H.READ_NOW_COOLDOWN_MS>=60000);
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites()});
  for(let i=0;i<H.READ_NOW_DAILY_PER_USER;i++){
    h.db.app_outside_sources[0].last_ok_at=null;
    assert.equal((await h.user('read_now',{source:'kctu'})).status,200);
  }
  h.db.app_outside_sources[0].last_ok_at=null;
  const r=await h.user('read_now',{source:'kctu'});assert.equal(r.status,429);assert.equal((await r.json()).error,'DAILY_LIMIT');
});

test('run_plan lists only enabled catalog sources and prunes 2-year-old bodies (titles·summaries kept)', async () => {
  const old='2024-10-01T00:00:00.000Z';
  const h=harness({sources:[{workspace_id:WS,source_key:'jacobin'},{workspace_id:WS,source_key:'kctu'},{workspace_id:WS2,source_key:'kctu'},{workspace_id:WS,source_key:'kptu',enabled:false},{workspace_id:WS,source_key:'gone-source'}],
    articles:[{id:'c1000000-0000-4000-8000-000000000001',lang:'ko',has_body:true,published_at:old,fetched_at:old,title:'옛 글',summary_ko:'요약'},
      {id:'c1000000-0000-4000-8000-000000000002',lang:'ko',has_body:true,published_at:null,fetched_at:old,title:'날짜 없는 옛 글'},
      {id:'c1000000-0000-4000-8000-000000000003',lang:'ko',has_body:true,published_at:'2026-10-01T00:00:00Z',fetched_at:old,title:'새 글'}],
    sentences:[{article_id:'c1000000-0000-4000-8000-000000000001',idx:0,text:'옛 문장'},{article_id:'c1000000-0000-4000-8000-000000000002',idx:0,text:'옛 문장2'},{article_id:'c1000000-0000-4000-8000-000000000003',idx:0,text:'새 문장'}]});
  const r=await h.cron('run_plan');assert.equal(r.status,200);
  assert.deepEqual(await r.json(),{ok:true,sources:['kctu','jacobin'],pruned:2});
  assert.deepEqual(h.db.app_outside_article_sentences.map(s=>s.text),['새 문장']);
  assert.deepEqual(h.db.app_outside_articles.map(p=>[p.title,p.has_body,p.summary_ko??null]),[['옛 글',false,'요약'],['날짜 없는 옛 글',false,null],['새 글',true,null]]);
  assert.equal(h.calls.site.length,0);
});

// 요청 #3646: 글은 공용 표에 한 벌(작업공간 칸 없음). 켠 작업공간이 둘이어도 글 쪽·AI는 글마다 한 번, 이미 있는 주소는 건너뛴다.
test('run (domestic): reads list + new posts once, stores one shared copy, sentences only for ≤2y posts, skips known urls', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'},{workspace_id:WS2,source_key:'kctu'}],
    articles:[{id:'c2000000-0000-4000-8000-000000000001',source_key:'kctu',kind:'press',lang:'ko',title:'이미 있음',url:'https://nodong.org/statement/310000',has_body:false,published_at:'2023-01-01T15:00:00.000Z',fetched_at:'2026-10-30T00:00:00Z'}],
    sites:kctuSites()});
  const r=await h.cron('run',{source:'kctu'});assert.equal(r.status,200);
  const out=await r.json();
  assert.deepEqual(out,{ok:true,source:'kctu',status:'ok',workspaces:1,listed:2,fresh:1,inserted:1,skipped:0,deferred:0,refilled:0,redated:0});
  assert.deepEqual(h.db.app_outside_articles.find(p=>p.title==='이미 있음'),{id:'c2000000-0000-4000-8000-000000000001',source_key:'kctu',kind:'press',lang:'ko',title:'이미 있음',url:'https://nodong.org/statement/310000',has_body:false,published_at:'2023-01-01T15:00:00.000Z',fetched_at:'2026-10-30T00:00:00Z',title_ko:null,author:null,key_sentences:[],body_ko:null,summary_ko:null},'이미 있는 공용 글은 건드리지 않음(지우지도 고치지도 않음)');
  assert.doesNotMatch(JSON.stringify(out),/가상|nodong/,'response carries counts only');
  // 사이트 요청: robots 1번 + 목록 1번 + 새 글마다 1번(이미 있는 주소는 글 쪽을 읽지 않음, 작업공간이 둘이어도 한 번).
  assert.deepEqual(h.calls.site,['https://nodong.org/robots.txt','https://nodong.org/statement','https://nodong.org/statement/310002']);
  assert.equal(h.calls.ai.length,1,'one AI call per new post, not per workspace');
  // 요청 #5421 ②: 예약 수집의 요약 AI도 운영자 작업공간 몫으로 1행(하루 숫자 app_news_days·[번역] 한도는 그대로).
  assert.deepEqual(h.calls.events.map(e=>[e.workspace_id,e.feature,e.calls,e.input_tokens,e.output_tokens]),[[WS,'news',1,100,50]]);
  assert.equal(h.db.app_news_days.length,0);
  const posts=h.db.app_outside_articles.filter(p=>p.title!=='이미 있음');
  assert.deepEqual(posts.map(p=>[p.url,p.kind,p.has_body]),[['https://nodong.org/statement/310002','statement',true]]);
  assert.ok(posts.every(p=>!('workspace_id' in p)),'글은 한 벌(작업공간 칸 없음)');
  const fresh=posts[0];
  assert.equal(fresh.published_at,'2026-10-29T15:00:00.000Z');assert.equal(fresh.summary_ko,'가상 단체가 노동법 개악 규탄 입장 밝힘.');
  assert.deepEqual(h.db.app_outside_article_sentences.filter(s=>s.article_id===fresh.id).map(s=>s.text),['가상 정부가 노동법을 바꾸려 한다.','우리는 이를 규탄한다!','가상 구조조정은 인력 감축으로 이어진다.','정원 축소를 멈춰라.','모든 노동자는 함께 싸울 것이다.']);
  // 2년 지난 글(310000)은 먼저 들어와 있어도 문장·본문 블록을 새로 만들지 않는다. 별도로 2년 지난 새 글은 제목·요약만(Q7).
  const old=await (async()=>{const o=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites()});await o.cron('run',{source:'kctu'});return o;})();
  const oldArt=old.db.app_outside_articles.find(p=>p.url.endsWith('/310000'));
  assert.equal(oldArt.has_body,false);assert.equal(old.db.app_outside_article_sentences.filter(s=>s.article_id===oldArt.id).length,0,'2-year-old post: title·summary only (Q7)');
  assert.equal(old.db.app_outside_article_bodies.some(b=>b.article_id===oldArt.id),false,'2년 지난 글은 블록도 없음');
  // 본문 블록(P2b): 새 글마다 한 줄(공용 본문), 문장 표와 같은 추출 결과(블록 글자 = 문장 재료).
  const bodies=h.db.app_outside_article_bodies;
  assert.deepEqual(bodies.map(b=>[b.article_id===fresh.id,b.state,b.rule]),[[true,'ok','kctu@1']]);
  const text=bodies[0].blocks.filter(b=>b.t!=='img').map(b=>b.text).join(' ');
  for(const sent of h.db.app_outside_article_sentences.filter(s=>s.article_id===fresh.id))assert.ok(text.includes(sent.text),sent.text);
  assert.ok(h.db.app_outside_sources.filter(s=>s.workspace_id===WS).every(s=>s.last_ok_at===new Date(NOW).toISOString()&&s.last_error===null));
  assert.ok(h.db.app_outside_sources.filter(s=>s.workspace_id===WS2).every(s=>s.last_ok_at===null),'키 없는 WS2 켬 줄은 읽은 표시도 없음');
  // 로그에는 제목·본문·주소가 없다.
  assert.doesNotMatch(JSON.stringify(h.calls.logs),/가상|https?:/);
  // 두 번째 실행: 새 글 없음 → 글 페이지·AI 요청 없음.
  const h2site=h.calls.site.length,h2ai=h.calls.ai.length;
  const again=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(again.fresh,0);assert.equal(again.inserted,0);
  assert.equal(h.calls.site.length-h2site,2,'robots + list only');assert.equal(h.calls.ai.length,h2ai);
});

test('run: no enabled workspace → no outside request at all', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu',enabled:false}],sites:kctuSites()});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.status,'no_workspace');assert.equal(h.calls.site.length,0);
});

test('robots.txt disallow / unreachable → source skipped with last_error, nothing read (robots를 지키는 단체)', async () => {
  const sites={'https://kgreens.org/statement':FX('kgreens-statement.html'),'https://kgreens.org/press':FX('kgreens-press.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'kgreens'}],sites,robots:{'https://kgreens.org':'User-agent: *\nDisallow: /\n'}});
  const out=await (await h.cron('run',{source:'kgreens'})).json();
  assert.equal(out.status,'robots');assert.deepEqual(h.calls.site,['https://kgreens.org/robots.txt']);
  assert.equal(h.db.app_outside_sources[0].last_error,'robots');assert.equal(h.db.app_outside_articles.length,0);
  const h2=harness({sources:[{workspace_id:WS,source_key:'kgreens'}],sites,robots:{'https://kgreens.org':new Response('',{status:503})}});
  assert.equal((await (await h2.cron('run',{source:'kgreens'})).json()).status,'robots_unreachable');
  assert.deepEqual(h2.calls.site,['https://kgreens.org/robots.txt']);
  // robots가 글 경로만 막으면 목록은 읽되 글은 건너뛴다.
  const h3=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites(),robots:{'https://nodong.org':'User-agent: Web2OutsideFeed\nDisallow: /statement/\n'}});
  const o3=await (await h3.cron('run',{source:'kctu'})).json();
  assert.equal(o3.skipped,2);assert.equal(o3.inserted,0);assert.ok(!h3.calls.site.some(u=>/statement\/\d/.test(u)));
});

test('redirects: followed only inside the same source hosts; outside redirect stops (SSRF)', async () => {
  const sites={
    'https://nodong.org/statement':()=>new Response(null,{status:302,headers:{Location:'http://169.254.169.254/latest/meta-data/'}}),
  };
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.status,'redirect_outside');assert.ok(!h.calls.site.some(u=>/169\.254|evil/.test(u)));
  assert.equal(h.db.app_outside_sources[0].last_error,'redirect_outside');
  const ok=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:{...kctuSites(),'https://nodong.org/statement':()=>new Response(null,{status:301,headers:{Location:'https://www.nodong.org/statement'}}),'https://www.nodong.org/statement':FX('kctu.html')}});
  const o2=await (await ok.cron('run',{source:'kctu'})).json();
  assert.equal(o2.listed,2,'same-source host redirect is fine');
  const loop=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:{'https://nodong.org/statement':()=>new Response(null,{status:302,headers:{Location:'/statement'}})}});
  assert.equal((await (await loop.cron('run',{source:'kctu'})).json()).status,'redirect_loop');
});

test('size cap: responses over 2 MB are not read', async () => {
  const big='<a href="/statement/1">[성명] x</a>'+' '.repeat(H.FETCH_MAX_BYTES);
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:{'https://nodong.org/statement':big}});
  assert.equal((await (await h.cron('run',{source:'kctu'})).json()).status,'too_large');
  const h2=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:{'https://nodong.org/statement':html('x',200,{'Content-Length':String(H.FETCH_MAX_BYTES+1)})}});
  assert.equal((await (await h2.cron('run',{source:'kctu'})).json()).status,'too_large');
});

test('run (foreign): title·Korean summary·≤3 verified key sentences only — no body, no sentence rows, no full translation', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites:{'https://jacobin.com/rss':FX('jacobin.xml'),'https://jacobin.com/2026/10/fictional-strike-wave':FX('article-en.html')}});
  const out=await (await h.cron('run',{source:'jacobin'})).json();
  assert.equal(out.inserted,1);
  const p=h.db.app_outside_articles[0];
  assert.equal(p.lang,'en');assert.equal(p.kind,'article');assert.equal(p.has_body,false);assert.equal(p.title_ko,'가상 파업 물결');assert.equal(p.author,'Jane Example');
  assert.deepEqual(p.key_sentences,[{orig:'Workers in a fictional city walked out on Monday.',ko:'가상 도시 노동자들이 월요일 일손을 놓음.'}],'made-up or >300-char sentences dropped');
  assert.equal(h.db.app_outside_article_sentences.length,0);
  assert.doesNotMatch(JSON.stringify(p),/general assembly|three fictional plants/,'article body is not stored in the post row');
  // D1(가)·M3: 외국 글 원문(영어)은 본문 블록 표에만(번역 저장 없음).
  assert.equal(h.db.app_outside_article_bodies.length,1);assert.equal(h.db.app_outside_article_bodies[0].article_id,p.id);assert.equal(h.db.app_outside_article_bodies[0].rule,'jacobin@1');
  assert.match(JSON.stringify(h.db.app_outside_article_bodies[0].blocks),/general assembly/);assert.doesNotMatch(JSON.stringify(h.db.app_outside_article_bodies[0].blocks),/[가-힣]/);
  assert.match(h.calls.ai[0].input,/general assembly/,'body used only as AI material');
  // AI가 없거나 틀리면 외국 글은 넣지 않는다(다음 실행에 다시).
  const h2=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],env:{WEB2_OPENAI_API_KEY:undefined},sites:{'https://jacobin.com/rss':FX('jacobin.xml'),'https://jacobin.com/2026/10/fictional-strike-wave':FX('article-en.html')}});
  const o2=await (await h2.cron('run',{source:'jacobin'})).json();
  assert.equal(o2.inserted,0);assert.equal(o2.skipped,1);
});

test('run (domestic) keeps working when AI fails (summary empty) and when sentence insert fails (has_body reset)', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites(),ai:()=>respond({},500)});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.inserted,2);assert.ok(h.db.app_outside_articles.every(p=>p.summary_ko===null));
  const h2=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites(),failSentences:true});
  await h2.cron('run',{source:'kctu'});
  assert.ok(h2.db.app_outside_articles.every(p=>p.has_body===false));
});

test('per-run cap: at most MAX_NEW_PER_RUN new posts, rest deferred to the next run', async () => {
  const many=Array.from({length:12},(_,i)=>`<a href="/statement/${400000+i}">[성명] 가상 성명 ${i}</a>`).join('');
  const sites={'https://nodong.org/statement':`<html><body>${many}</body></html>`};
  for(let i=0;i<12;i++)sites[`https://nodong.org/statement/${400000+i}`]=FX('article-ko.html').replace('가상 노동법 개악 규탄',`가상 성명 ${i}`);
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.inserted,H.MAX_NEW_PER_RUN);assert.equal(out.deferred,12-H.MAX_NEW_PER_RUN);
});

test('every catalog source runs end to end from its stored sample (domestic and foreign)', async () => {
  const ko=FX('article-ko.html'),en=FX('article-en.html');
  for(const s of OUTSIDE_CATALOG){
    const sites={};s.lists.forEach((l,i)=>{sites[l]=FX(LISTS[s.key][i]);});
    for(const [url] of EXPECT[s.key])sites[url]=s.lang==='en'?en:ko;
    const h=harness({sources:[{workspace_id:WS,source_key:s.key}],sites});
    const out=await (await h.cron('run',{source:s.key})).json();
    assert.equal(out.status,'ok',s.key);assert.equal(out.listed,EXPECT[s.key].length,s.key);
    assert.equal(out.inserted+out.skipped,EXPECT[s.key].length,s.key);
    // robots.txt는 그 단체 호스트의 것만(t.me는 채널 경로만 허용하므로 robots.txt는 따로 본다 — 리더가 출처 origin에서만 만든다).
    for(const u of h.calls.site)assert.ok(allowedUrl(s,u)||(new URL(u).pathname==='/robots.txt'&&new URL(u).protocol==='https:'&&s.hosts.includes(new URL(u).hostname)),`${s.key} requested only its own hosts`);
  }
});

// ---- OUTSIDE-막힌단체(S47-31): 2026-11-01 실제 목록 모양에 맞춘 표본 · 막힌 까닭 코드 ---------------------------------

const listOf=(key,file,base)=>P.parseListHtml(sourceByKey(key),FX(file),base,30);

test('진보당: javascript:js_board_view 링크를 글 주소로 바꾸고, 제목은 제목 칸만(좋아요 수·요약 빼기)', () => {
  const c=listOf('jinboparty','jinboparty-comment.html','https://jinboparty.com/pages/?p=15&b=b_1_2');
  assert.deepEqual(c.map(i=>[i.url,i.title,i.kind]),[['https://jinboparty.com/pages/?p=15&b=b_1_2&bn=3001&m=read','[가상 대변인 브리핑] 가상 예산안 논평','comment']]);
  const p=listOf('jinboparty','jinboparty-press.html','https://jinboparty.com/pages/?p=286&b=b_1_111');
  assert.deepEqual(p.map(i=>[i.url,i.title,i.kind]),[['https://jinboparty.com/pages/?p=286&b=b_1_111&bn=4001&m=read','[보도자료] 가상 기자회견 보도자료','press']]);
  // 바꾸기 규칙이 없는 단체는 javascript: 링크를 버린다. 목록 주소에 p·b가 없거나 이상하면 바꾸지 않는다.
  assert.deepEqual(listOf('kctu','jinboparty-comment.html','https://nodong.org/statement'),[]);
  assert.deepEqual(listOf('jinboparty','jinboparty-comment.html','https://jinboparty.com/pages/?p=15'),[]);
  assert.deepEqual(listOf('jinboparty','jinboparty-comment.html','https://jinboparty.com/pages/?p=15&b=../x'),[]);
});

test('사회진보연대: 공지·성명 게시판(board=notice) nid 링크를 읽고 다른 게시판·http 링크는 거른다', () => {
  const r=listOf('pssp','pssp.html','https://pssp.org/bbs/list.php?board=notice');
  assert.deepEqual(r.map(i=>[i.url,i.kind]),[['https://pssp.org/bbs/view.php?board=notice&nid=6003','press'],['https://pssp.org/bbs/view.php?board=notice&nid=6001','statement']]);
});

test('사회진보연대(S50-32): 목록은 공지·성명 게시판, 분류 칸은 제목에서 빼고 종류로 쓰며, 머리말 없는 공지는 넣지 않는다', () => {
  const s=sourceByKey('pssp');
  assert.equal(s.lists[0],'https://pssp.org/bbs/list.php?board=notice','공지·성명 게시판이 첫 목록');
  assert.ok(!s.lists.some(l=>/board=statement/.test(l)),'2019년에 멈춘 성명 게시판(board=statement)은 읽지 않는다');
  const r=listOf('pssp','pssp.html','https://pssp.org/bbs/list.php?board=notice');
  assert.deepEqual(r.map(i=>i.title),['[기자회견] 가상 법 개정 촉구 기자회견(10/14)','가상 전쟁 반대 공동성명'],'분류 글자(공지·성명)는 제목에 붙지 않는다');
  assert.deepEqual(r.map(i=>i.published_at),['2026-10-13T15:00:00.000Z','2026-03-25T15:00:00.000Z'],'목록 날짜 칸(2026.10.14)을 게시 날짜로');
  assert.equal(s.kindOf('[모집] 참가단','u','공지'),null);
  assert.equal(s.kindOf('가상 공연','u','공지'),null,'머리말 없는 공지는 뺀다');
  assert.equal(s.kindOf('[논평] 가상','u','공지'),'comment');
  assert.equal(s.kindOf('가상 성명','u','성명'),'statement');
  assert.equal(s.kindOf('[공동성명] 가상','u','성명'),'statement');
  assert.equal(s.kindOf('[취재요청] 가상','u','성명'),null);
});

// ---- S52-37 사회진보연대 모든 글: 글 게시판 전부 + 지난 쪽 차례로 + 옆 칸 다른 게시판 거르기 -------------------------------

test('사회진보연대(S52-37): 글 게시판 6개(공지·성명·사회운동포커스·계간·보고서·소책자·자료실)를 읽고, 유튜브·옛 성명 게시판은 읽지 않는다', () => {
  const s=sourceByKey('pssp');
  assert.deepEqual(s.lists.map(l=>new URL(l).searchParams.get('board')),['notice','focus','j2021','report','pamphlet','document']);
  for(const l of [...s.lists,...s.older])assert.ok(allowedUrl(s,l),`허용 주소: ${l}`);
  assert.ok(![...s.lists,...s.older].some(l=>/board=(youtube|statement)\b/.test(l)));
  assert.equal(new Set(s.older).size,s.older.length,'지난 쪽 목록은 겹치지 않는다');
  assert.ok(!s.older.some(l=>s.lists.includes(l)),'첫 쪽은 지난 쪽 목록에 없다');
  // 깊이 차례: 앞쪽은 게시판마다 2쪽부터(최근 글부터 고르게).
  assert.deepEqual(s.older.slice(0,3),['https://pssp.org/bbs/list.php?board=notice&page=2','https://pssp.org/bbs/list.php?board=focus&page=2','https://pssp.org/bbs/list.php?board=j2021&page=2']);
  assert.ok(s.older.includes('https://pssp.org/bbs/list.php?board=notice&page=137')&&s.older.includes('https://pssp.org/bbs/list.php?board=j2021&page=2&category1=401'));
});

test('사회진보연대(S52-37): 게시판마다 그 게시판 글만(옆 칸 다른 게시판·www 주소 거름), 목록 날짜를 게시 날짜로, 주소는 board·nid만', () => {
  const at=(y,m,d)=>new Date(Date.UTC(y,m-1,d)-9*3600000).toISOString();
  const f=listOf('pssp','pssp-focus.html','https://pssp.org/bbs/list.php?board=focus');
  assert.deepEqual(f.map(i=>[i.url,i.title,i.kind,i.published_at]),[
    ['https://pssp.org/bbs/view.php?board=focus&nid=9641','가상 변화한 세계와 우리의 미래','article',at(2026,9,23)],
    ['https://pssp.org/bbs/view.php?board=focus&nid=9640','가상 정부 정책의 문제는 그대로다','article',at(2026,9,22)]],'옆 칸 j2021·notice·youtube 글은 이 쪽에서 받지 않는다');
  const j=listOf('pssp','pssp-j2021.html','https://pssp.org/bbs/list.php?board=j2021');
  assert.deepEqual(j.map(i=>[i.url,i.published_at]),[['https://pssp.org/bbs/view.php?board=j2021&nid=9638',at(2026,9,12)]],'호 번호(category1)·쪽 번호는 주소에서 뺀다');
  const j2=listOf('pssp','pssp-j2021.html','https://pssp.org/bbs/list.php?board=j2021&category1=432');
  assert.deepEqual(j2.map(i=>i.url),['https://pssp.org/bbs/view.php?board=j2021&nid=9638'],'지난 호 목록도 같은 게시판으로 본다');
  for(const [b,nid,d] of [['report',9872,at(2024,9,9)],['pamphlet',9460,at(2025,10,25)],['document',9714,at(2026,5,21)]]){
    const r=listOf('pssp',`pssp-${b}.html`,`https://pssp.org/bbs/list.php?board=${b}`);
    assert.deepEqual(r.map(i=>[i.url,i.kind,i.published_at]),[[`https://pssp.org/bbs/view.php?board=${b}&nid=${nid}`,'article',d]],b);
  }
  // 공지·성명 게시판은 그대로(S50-32): 옆 칸 www 주소의 같은 글은 http라 거르고, pamphlet·statement 링크는 다른 게시판이라 거른다.
  const n=listOf('pssp','pssp.html','https://pssp.org/bbs/list.php?board=notice');
  assert.deepEqual(n.map(i=>i.url),['https://pssp.org/bbs/view.php?board=notice&nid=6003','https://pssp.org/bbs/view.php?board=notice&nid=6001']);
  // 종류: 공지·성명 밖 게시판은 기사, 머리말이 성명·논평이면 그 종류. 안내 머리말([모집] 등)은 넣지 않는다.
  const s=sourceByKey('pssp');
  assert.equal(s.kindOf('[성명] 가상','https://pssp.org/bbs/view.php?board=focus&nid=1',null),'statement');
  assert.equal(s.kindOf('[모집] 가상','https://pssp.org/bbs/view.php?board=document&nid=1',null),null);
  assert.equal(s.kindOf('가상 공연','https://pssp.org/bbs/view.php?board=notice&nid=1','공지'),null,'공지 게시판 규칙은 그대로');
});

test('전국결집(S52-37): 공지사항 + 소식지 게시판, 소식지는 기사(안내 머리말은 뺌), 주소는 /게시판/번호 하나로', () => {
  const s=sourceByKey('leftall');
  assert.deepEqual(s.lists,['https://leftall.com/bbs/board.php?bo_table=notice','https://leftall.com/bbs/board.php?bo_table=newsletter']);
  for(const l of s.older)assert.ok(allowedUrl(s,l));
  const r=listOf('leftall','leftall-newsletter.html','https://leftall.com/bbs/board.php?bo_table=newsletter');
  assert.deepEqual(r.map(i=>[i.url,i.kind,i.published_at]),[['https://leftall.com/newsletter/93','article','2026-10-21T15:00:00.000Z'],['https://leftall.com/newsletter/92','article','2026-10-20T15:00:00.000Z']],
    '목록 날짜 칸(제목 안 날짜 아님)');
  assert.deepEqual(listOf('leftall','leftall.html','https://leftall.com/bbs/board.php?bo_table=notice').map(i=>i.url),['https://leftall.com/notice/120','https://leftall.com/notice/118'],'공지사항은 그대로');
  assert.equal(s.kindOf('[입장] 가상','https://leftall.com/newsletter/1'),'statement');
  assert.equal(s.kindOf('가상 공지','https://leftall.com/notice/1'),null);
});

test('지난 쪽 차례(S52-37): 예약 세 번(08:07·13:07·18:07 KST)이 서로 다른 칸 → 실행마다 다음 2쪽, 한 바퀴에 모든 쪽을 한 번씩', () => {
  const s=sourceByKey('pssp');
  const day=Date.parse('2026-11-07T23:07:00Z');
  const runs=[0,5,10].map(h=>H.olderPick(s,day+h*3600000));
  assert.deepEqual(runs.flat(),s.older.slice(...(()=>{const slot=Math.floor(day/H.OLDER_SLOT_MS);const st=(slot*2)%s.older.length;return [st,st+6];})()),'이어지는 6쪽');
  const seen=new Set();const slot0=Math.floor(day/H.OLDER_SLOT_MS);
  for(let k=0;k<Math.ceil(s.older.length/H.OLDER_PER_RUN);k++)for(const u of H.olderPick(s,(slot0+k)*H.OLDER_SLOT_MS))seen.add(u);
  assert.equal(seen.size,s.older.length,'한 바퀴 안에 모든 지난 쪽');
  assert.deepEqual(H.olderPick(sourceByKey('kctu'),day),[],'지난 쪽 목록이 없는 단체는 첫 쪽만');
});

test('지난 쪽 실행(S52-37): 예약 실행은 첫 쪽 글 다음에 지난 쪽 글을 넣고, 지난 쪽을 못 읽어도 고장으로 적지 않으며, 바로 읽기는 첫 쪽만', async () => {
  const s=sourceByKey('leftall');const ko=FX('article-ko.html');
  const [o1,o2]=H.olderPick(s,NOW);
  const older=`<ul><li><a href="https://leftall.com/newsletter/40">[전국결집통신] 가상 지난 소식</a> <span>2026-01-05</span></li></ul>`;
  const sites={[s.lists[0]]:FX('leftall.html'),[s.lists[1]]:FX('leftall-newsletter.html'),[o1]:older,[o2]:()=>html('down',503)};
  for(const u of ['https://leftall.com/notice/120','https://leftall.com/notice/118','https://leftall.com/newsletter/93','https://leftall.com/newsletter/92','https://leftall.com/newsletter/40'])sites[u]=ko;
  const h=harness({sources:[{workspace_id:WS,source_key:'leftall'}],sites});
  const out=await (await h.cron('run',{source:'leftall'})).json();
  assert.equal(out.status,'ok');assert.equal(out.listed,5);assert.equal(out.inserted,5);
  assert.deepEqual(h.db.app_outside_articles.map(p=>p.url).at(-1),'https://leftall.com/newsletter/40','지난 쪽 글은 첫 쪽 글 뒤');
  assert.equal(h.db.app_outside_articles.find(p=>p.url.endsWith('/40')).published_at,'2026-01-04T15:00:00.000Z');
  assert.equal(h.db.app_outside_sources[0].last_error,null,'지난 쪽 503은 단체 고장이 아니다');
  assert.ok(h.calls.site.includes(o1)&&h.calls.site.includes(o2));
  const u=harness({sources:[{workspace_id:WS,source_key:'leftall'}],sites});
  await u.user('read_now',{source:'leftall'});
  assert.ok(!u.calls.site.includes(o1)&&!u.calls.site.includes(o2),'바로 읽기는 지난 쪽을 읽지 않는다');
  // 첫 쪽을 못 읽은 실행은 지난 쪽도 읽지 않는다(첫 쪽 고장을 지난 쪽 글이 가리지 않게).
  const f=harness({sources:[{workspace_id:WS,source_key:'leftall'}],sites:{...sites,[s.lists[1]]:()=>html('down',503)}});
  await f.cron('run',{source:'leftall'});
  assert.ok(!f.calls.site.includes(o1),'첫 쪽 실패 → 지난 쪽 안 읽음');
});

test('이미 있는 글 묻기는 주소 30개씩 나눠 묻는다(게시판이 많은 단체의 요청 주소 길이)', async () => {
  const many='<table>'+Array.from({length:20},(_,i)=>`<tr><td><a href="./view.php?board=focus&nid=${8000+i}&page=1">가상 글 ${i}번 제목</a></td><td>2026.09.${String(i+1).padStart(2,'0')}</td></tr>`).join('')+'</table>';
  const s=sourceByKey('pssp');const sites={};
  s.lists.forEach((l,i)=>{sites[l]=i===0?FX('pssp.html'):many.replaceAll('board=focus',`board=${new URL(l).searchParams.get('board')}`).replaceAll('nid=8',`nid=${i}8`);});
  const h=harness({sources:[{workspace_id:WS,source_key:'pssp'}],sites});
  const out=await (await h.cron('run',{source:'pssp'})).json();
  assert.equal(out.listed,102);
  const asks=h.calls.rest.filter(c=>c.startsWith('GET app_outside_articles?')&&c.includes('url=in.'));
  assert.equal(asks.length,4);
  assert.equal(out.inserted+out.deferred+out.skipped,102);
});

test('플랫폼C: 첫 화면 카드 제목(h2 …__title)만 제목으로, 스크립트 속 주소는 안 읽음, 목록 주소는 2MB 아래 첫 화면', () => {
  const r=listOf('platformc','platformc.html','https://platformc.kr/');
  assert.deepEqual(r.map(i=>[i.url,i.title]),[['https://platformc.kr/2026/10/fake-reading-one','가상 읽을거리 하나']]);
  assert.deepEqual(sourceByKey('platformc').lists,['https://platformc.kr/']);
  assert.equal(H.FETCH_MAX_BYTES,2*1024*1024,'size cap unchanged');
});

test('노동자연대: 피드는 읽었지만 이번 첫 쪽에 넣을 글(성명·기사)이 없으면 고장 아님(no_match, 실패 표시 지움)', async () => {
  const feed=`<?xml version="1.0"?><rss version="2.0"><channel><item><title><![CDATA[[공지] 가상 모임 안내]]></title><link>https://ws.or.kr/article/41001</link></item><item><title><![CDATA[[안내] 가상 행사]]></title><link>https://ws.or.kr/article/41000</link></item></channel></rss>`;
  const h=harness({sources:[{workspace_id:WS,source_key:'ws',last_error:'parse_empty'}],sites:{'https://ws.or.kr/feed':new Response(feed,{status:200,headers:{'Content-Type':'application/xml'}})}});
  const out=await (await h.cron('run',{source:'ws'})).json();
  assert.equal(out.status,'no_match');assert.equal(out.listed,0);assert.equal(out.inserted,0);
  assert.equal(h.db.app_outside_sources[0].last_error,null);assert.ok(h.db.app_outside_sources[0].last_ok_at);
  assert.deepEqual(h.calls.site,['https://ws.or.kr/robots.txt','https://ws.or.kr/feed'],'no article page, no AI');assert.equal(h.calls.ai.length,0);
  // 목록에서 글을 하나도 못 찾으면 여전히 parse_empty.
  const h2=harness({sources:[{workspace_id:WS,source_key:'ws'}],sites:{'https://ws.or.kr/feed':new Response('<rss><channel></channel></rss>',{status:200})}});
  assert.equal((await (await h2.cron('run',{source:'ws'})).json()).status,'parse_empty');
});

test('로봇 확인 쪽이 오면 풀지 않고 bot_check로 남긴다(사회주의자 채널 목록 자리에 와도 같음)', async () => {
  const gate='<html><body><script type="text/javascript" src="/cupid.js" ></script><script>function toNumbers(d){var e=[];return e}var a=toNumbers("00");document.cookie="__test="+a;location.href="http://socialist.kr/feed?i=1";</script></body></html>';
  assert.equal(P.looksLikeBotCheck(gate),true);
  assert.equal(P.looksLikeBotCheck(FX('ws.xml')),false);
  assert.equal(P.looksLikeBotCheck(FX('socialist-telegram.html')),false);
  const h=harness({sources:[{workspace_id:WS,source_key:'socialist'}],sites:{'https://t.me/s/ksocialist':html(gate)}});
  const out=await (await h.cron('run',{source:'socialist'})).json();
  assert.equal(out.status,'bot_check');assert.equal(h.db.app_outside_sources[0].last_error,'bot_check');
  assert.deepEqual(h.calls.site,['https://t.me/robots.txt','https://t.me/s/ksocialist'],'the gate is not solved or retried with other requests');
});

// 사회주의자(사용자 결정 11/01 21:13): 사이트는 로봇 확인 화면이라 읽지 않고, 공개 텔레그램 채널 웹 미리보기를 읽는다.
test('사회주의자: 텔레그램 공개 채널 글 — 새 글부터, 본문 안 사이트 글 주소를 원문으로(없으면 채널 글 주소), 사진뿐·다른 채널·공지 글은 뺀다', () => {
  const s=sourceByKey('socialist');
  assert.equal(s.mode,'telegram');assert.deepEqual(s.lists,['https://t.me/s/ksocialist']);assert.equal(H.robotsExempt(s),false,'robots 예외 아님');
  const stats={candidates:0};
  const items=P.parseTelegram(s,FX('socialist-telegram.html'),NOW,30,stats);
  assert.equal(stats.candidates,4,'이 채널 글 4개(다른 채널 글은 셈하지 않음)');
  assert.deepEqual(items.map(i=>[i.url,i.kind,i.title,i.published_at]),[
    ['https://t.me/ksocialist/1203','article','✊ 가상 잡지 새 호가 나왔습니다','2026-10-31T02:00:00.000Z'],
    ['http://socialist.kr/fake-statement-1201/','statement','[성명] 가상 노동법 개악을 멈춰라','2026-10-29T09:30:00.000Z']]);
  assert.match(items[1].content,/가상 국회는 개정안을 멈추고/);assert.doesNotMatch(items[1].content,/스크립트 안 글자/);
  assert.equal(items[0].author,null);
});

test('사회주의자: 채널 목록 한 번만 읽고 글 쪽·단체 사이트는 요청하지 않는다(로봇 확인 화면을 건드리지 않음), 짧은 글은 제목만', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'socialist'}],sites:{'https://t.me/s/ksocialist':FX('socialist-telegram.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /admin\n'}});
  const out=await (await h.cron('run',{source:'socialist'})).json();
  assert.equal(out.status,'ok');assert.equal(out.inserted,2);assert.equal(out.skipped,0);
  assert.deepEqual(h.calls.site,['https://t.me/robots.txt','https://t.me/s/ksocialist']);
  const st=h.db.app_outside_articles.find(p=>p.url==='http://socialist.kr/fake-statement-1201/');
  assert.equal(st.kind,'statement');assert.equal(st.has_body,true);assert.ok(st.summary_ko);
  assert.equal(h.calls.ai.length,2);
  // robots.txt가 채널 미리보기를 막으면 그대로 따른다(우회 없음).
  const r=harness({sources:[{workspace_id:WS,source_key:'socialist'}],sites:{'https://t.me/s/ksocialist':FX('socialist-telegram.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /s/\n'}});
  assert.equal((await (await r.cron('run',{source:'socialist'})).json()).status,'robots');assert.deepEqual(r.calls.site,['https://t.me/robots.txt']);
  // 채널 미리보기가 다른 채널·앱 주소로 넘기면 따라가지 않는다.
  const red=harness({sources:[{workspace_id:WS,source_key:'socialist'}],sites:{'https://t.me/s/ksocialist':()=>new Response('',{status:302,headers:{location:'https://t.me/otherchannel'}})}});
  assert.equal((await (await red.cron('run',{source:'socialist'})).json()).status,'redirect_outside');
});

// 정의당(S48-23): 홈페이지는 robots.txt가 막아 읽지 않고, 공개 텔레그램 채널 '정의당 뉴스채널'(@justicekr) 웹 미리보기를 읽는다.
test('정의당: 홈페이지 주소는 허용 호스트에 없고 채널 경로만 — 다른 채널·홈페이지 주소는 거절', () => {
  const s=sourceByKey('justice');
  assert.equal(s.name,'정의당');assert.equal(s.group,'party');assert.equal(s.mode,'telegram');assert.equal(s.telegram,'justicekr');
  assert.deepEqual(s.lists,['https://t.me/s/justicekr']);assert.deepEqual(s.hosts,['t.me']);assert.equal(H.robotsExempt(s),false,'robots 예외 아님');
  assert.equal(s.robotsException,undefined);assert.ok(!H.ROBOTS_EXEMPT_KEYS.includes('justice'));
  assert.ok(allowedUrl(s,'https://t.me/s/justicekr'));assert.ok(allowedUrl(s,'https://t.me/justicekr/9001'));
  for(const bad of['https://www.justice21.org/robots.txt','http://www.justice21.org/900001','https://www.justice21.org/newhome/board/board.html?bbs_code=JS21',
    'https://m.justice21.org/','https://t.me/s/ksocialist','https://t.me/ksocialist/1','http://t.me/s/justicekr','https://t.me/justicekr','https://t.me/s/justicekr/1'])
    assert.equal(allowedUrl(s,bad),null,bad);
});

test('정의당: 머리말([성명]·[논평]·[브리핑]) 글만, 원문은 채널 글 주소(본문 안 justice21.org 주소는 쓰지 않음), 게시 시각은 채널 글 시각', () => {
  const s=sourceByKey('justice');
  const stats={candidates:0};
  const items=P.parseTelegram(s,FX('justice-telegram.html'),NOW,30,stats);
  assert.equal(stats.candidates,6,'이 채널 글 6개(다른 채널 글은 셈하지 않음)');
  assert.deepEqual(items.map(i=>[i.url,i.kind,i.title,i.published_at]),[
    ['https://t.me/justicekr/9006','comment','[브리핑] 가상 대변인, 가상 국정감사 관련','2026-10-31T02:30:00.000Z'],
    ['https://t.me/justicekr/9005','comment','[논평] 가상 생명안전기본법, 시행령에서도 피해자의 권리를 지키십시오','2026-10-31T05:18:00.000Z'],
    ['https://t.me/justicekr/9001','statement','[성명] 가상 공공임대 확대, 가상 정부 계획으로 내놓으십시오','2026-10-30T07:32:00.000Z']],
    '생중계·머리말 없는 카드뉴스·사진뿐인 글·다른 채널 글은 뺀다');
  assert.ok(items.every(i=>!/justice21/.test(i.url)));
  assert.match(items[2].content,/가상 세입자의 삶은/);assert.doesNotMatch(items[2].content,/스크립트 안 글자/);
  for(const k of['생중계','공지','안내'])assert.equal(s.kindOf(`[${k}] 가상`,''),null,k);
  assert.equal(s.kindOf('가상 머리말 없는 글',''),null);assert.equal(s.kindOf('[보도자료] 가상',''),'press');
});

test('정의당: 채널 목록 한 번만 읽고 justice21.org는 한 번도 요청하지 않는다, 제목은 한 줄(머리말 뗌)·짧은 글은 제목만', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'justice'}],sites:{'https://t.me/s/justicekr':FX('justice-telegram.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /admin\n'}});
  const out=await (await h.cron('run',{source:'justice'})).json();
  assert.equal(out.status,'ok');assert.equal(out.inserted,3);assert.equal(out.skipped,0);
  assert.deepEqual(h.calls.site,['https://t.me/robots.txt','https://t.me/s/justicekr']);
  assert.ok(!h.calls.site.some(u=>/justice21/.test(u)),'홈페이지(robots로 막힘) 요청 없음');
  const st=h.db.app_outside_articles.find(p=>p.url==='https://t.me/justicekr/9001');
  assert.equal(st.kind,'statement');assert.equal(st.has_body,true);assert.ok(st.summary_ko);
  assert.equal(st.title,'가상 공공임대 확대, 가상 정부 계획으로 내놓으십시오');assert.doesNotMatch(st.title,/\n/);
  assert.equal(st.published_at,'2026-10-30T07:32:00.000Z');
  const short=h.db.app_outside_articles.find(p=>p.url==='https://t.me/justicekr/9006');
  assert.equal(short.has_body,false);assert.equal(h.calls.ai.length,2,'짧은 글은 AI에 보내지 않음');
  // t.me robots.txt가 채널 미리보기를 막으면 그대로 따른다.
  const r=harness({sources:[{workspace_id:WS,source_key:'justice'}],sites:{'https://t.me/s/justicekr':FX('justice-telegram.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /s/\n'}});
  assert.equal((await (await r.cron('run',{source:'justice'})).json()).status,'robots');assert.deepEqual(r.calls.site,['https://t.me/robots.txt']);
});

test('노동자연대: 성명 머리말([노동자연대 성명]·[성명]·[노동자연대 학생그룹 성명]·괄호 없는 \'노동자연대 성명:\')은 성명, 나머지 기사는 article(사용자 결정 11/01 22:30)', () => {
  const k=sourceByKey('ws').kindOf;
  for(const t of['[노동자연대 성명] 가상','[성명] 가상','[노동자연대 학생그룹 성명] 가상','노동자연대 성명: 가상','노동자연대 학생그룹 성명 — 가상'])assert.equal(k(t,''),'statement',t);
  for(const t of['〈노동자 연대〉가 뽑은: 가상 10대 뉴스','가상 기사에서 성명을 다룸','노동자연대 성명서 낭독 현장 기사','[긴 글] 가상 긴 글'])assert.equal(k(t,''),'article',t);
  for(const t of['[공지] 가상 모임','[모집] 가상 기자','[알림] 가상 휴간','■ 가상 주간 홍보 일정'])assert.equal(k(t,''),null,t);
});

test('노동자연대: 기사가 하루 수십 건이어도 한 번에 MAX_NEW_PER_RUN건만, 나머지는 다음 실행 — 종류 칸은 성명만 \'성명\', 기사는 비움', async () => {
  const items=Array.from({length:20},(_,i)=>`<item><title><![CDATA[${i%5===0?'[노동자연대 성명] ':''}가상 기사 ${i}]]></title><link>https://ws.or.kr/article/${50100-i}</link><pubDate>Sun, 01 Nov 2026 0${i%10}:00:00 +0900</pubDate></item>`).join('');
  const sites={'https://ws.or.kr/feed':new Response(`<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`,{status:200,headers:{'Content-Type':'application/xml'}})};
  for(let i=0;i<20;i++)sites[`https://ws.or.kr/article/${50100-i}`]=FX('article-ko.html');
  const h=harness({sources:[{workspace_id:WS,source_key:'ws'}],sites});
  const out=await (await h.cron('run',{source:'ws'})).json();
  assert.equal(out.listed,20);assert.equal(out.inserted,H.MAX_NEW_PER_RUN);assert.equal(out.deferred,20-H.MAX_NEW_PER_RUN);
  const kinds=h.db.app_outside_articles.map(p=>p.kind);
  assert.ok(kinds.includes('statement')&&kinds.includes('article'),'성명·기사 함께');
  assert.ok(kinds.every(x=>x==='statement'||x==='article'));
  assert.equal(postView({kind:'statement'}).kind,'성명');assert.equal(postView({kind:'article'}).kind,'');
});

// 공공운수노조 robots 예외(사용자 결정 11/01 16:49): 소속 노조의 공개 성명 게시판 한 곳만. 일반 robots 검사는 약하게 하지 않는다.
const KPTU_ROBOTS='User-agent: *\nDisallow: /\n\nUser-agent: Yeti\nDisallow: /adm\nDisallow: /member\n';
test('robots 예외: 예외 목록은 kptu·laborparty 두 곳뿐, 카탈로그 robotsException도 두 곳뿐(사용자 결정 주석)', () => {
  assert.deepEqual([...H.ROBOTS_EXEMPT_KEYS],['kptu','laborparty']);
  assert.ok(Object.isFrozen(H.ROBOTS_EXEMPT_KEYS));
  assert.deepEqual(OUTSIDE_CATALOG.filter(s=>s.robotsException).map(s=>s.key),['kptu','laborparty']);
  assert.match(sourceByKey('kptu').robotsException,/사용자 결정 11\/01 16:49/);
  assert.match(sourceByKey('laborparty').robotsException,/사용자 결정 11\/01 21:08/);
  assert.ok(H.robotsExempt(sourceByKey('kptu')));assert.ok(H.robotsExempt(sourceByKey('laborparty')));
  for(const s of OUTSIDE_CATALOG.filter(s=>!['kptu','laborparty'].includes(s.key))){
    assert.equal(H.robotsExempt(s),false,s.key);
    assert.equal(H.robotsExempt({...s,robotsException:'누가 몰래 적어도'}),false,`${s.key}: 카탈로그 칸만으로는 예외가 되지 않음`);
  }
  assert.equal(H.robotsExempt({...sourceByKey('kptu'),robotsException:undefined}),false,'kptu도 결정 기록이 없으면 예외 아님');
  assert.equal(H.robotsExempt({...sourceByKey('laborparty'),robotsException:''}),false,'laborparty도 결정 기록이 없으면 예외 아님');
  assert.equal(H.robotsExempt({...sourceByKey('kctu'),key:'laborparty-x',robotsException:'x'}),false,'비슷한 이름도 아님');
  assert.equal(publicCatalog().some(s=>'robotsException' in s),false,'화면에는 싣지 않음');
});

test('공공운수노조: robots.txt가 모두 막아도(Disallow: /) 목록 한 쪽 + 새 글만 읽는다 — robots.txt는 묻지 않고, 요청 머리는 그대로', async () => {
  const sites={'https://www.kptu.net/board/list.aspx?mid=F686C1F3':FX('kptu-list-2026-11.html'),
    'https://www.kptu.net/board/detail.aspx?mid=F686C1F3&idx=96558':FX('kptu-article.html'),
    'https://www.kptu.net/board/detail.aspx?mid=F686C1F3&idx=96549':FX('kptu-article-image-only.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'kptu'}],sites,robots:{'https://www.kptu.net':KPTU_ROBOTS}});
  const out=await (await h.cron('run',{source:'kptu'})).json();
  assert.equal(out.status,'ok');assert.equal(out.listed,2,'[주간홍보] 공지 글은 넣지 않음');assert.equal(out.inserted,2);assert.equal(out.skipped,0);
  assert.ok(!h.calls.site.includes('https://www.kptu.net/robots.txt'));
  assert.deepEqual(h.calls.site.filter(u=>/list\.aspx/.test(u)),['https://www.kptu.net/board/list.aspx?mid=F686C1F3'],'목록은 첫 쪽 한 번만');
  const [a,b]=['96558','96549'].map(i=>h.db.app_outside_articles.find(p=>p.url.endsWith(`idx=${i}`)));
  assert.equal(a.kind,'statement');assert.equal(a.has_body,true);assert.equal(a.summary_ko,'가상 단체가 노동법 개악 규탄 입장 밝힘.');assert.equal(a.published_at,'2026-10-28T15:00:00.000Z');
  assert.ok(h.db.app_outside_article_sentences.some(x=>/상급심에서 바로잡을 것/.test(x.text)));
  assert.ok(!h.db.app_outside_article_sentences.some(x=>/\.hwp|수정|삭제|이전글/.test(x.text)),'첨부 이름·단추 글자는 본문이 아님');
  assert.equal(b.kind,'press');assert.equal(b.has_body,false);assert.equal(b.summary_ko,null,'그림뿐인 글은 제목만(요약 줄 비움)');
  assert.equal(h.calls.ai.length,1,'본문 없는 글은 AI에 보내지 않음');
  // 두 번째 예약 실행: 이미 넣은 글은 다시 읽지 않는다(새 글만).
  const again=await (await h.cron('run',{source:'kptu'})).json();
  assert.equal(again.fresh,0);assert.equal(h.calls.site.filter(u=>/detail\.aspx/.test(u)).length,2);
});

test('공공운수노조: 바로 읽기는 하지 않는다(하루 3번 예약 때만) — 바깥 요청 0', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kptu'}],sites:{'https://www.kptu.net/board/list.aspx?mid=F686C1F3':FX('kptu-list-2026-11.html')}});
  const r=await (await h.user('read_now',{source:'kptu'})).json();
  assert.deepEqual(r,{ok:true,source:'kptu',status:'scheduled_only',inserted:0});assert.equal(h.calls.site.length,0);
});

// 노동당 robots 예외(사용자 결정 11/01 21:08): 공공운수노조 예외와 같은 조건.
test('노동당: robots.txt를 거절(403)해도 목록 한 쪽 + 새 글만 읽는다 — robots.txt는 묻지 않고, 요청 머리 그대로, 바로 읽기 없음', async () => {
  const sites={'https://laborparty.kr/?page_id=13642':FX('laborparty.html'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=5001':FX('article-ko.html'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=5000':FX('article-ko.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'laborparty'}],sites,robots:{'https://laborparty.kr':()=>new Response('<h1>403 Forbidden</h1>',{status:403})}});
  const out=await (await h.cron('run',{source:'laborparty'})).json();
  assert.equal(out.status,'ok');assert.equal(out.listed,2);
  assert.ok(!h.calls.site.some(u=>u.endsWith('/robots.txt')),'robots.txt 요청 없음');
  assert.deepEqual(h.calls.site.filter(u=>/page_id=13642$/.test(u)),['https://laborparty.kr/?page_id=13642'],'목록은 첫 쪽 한 번만');
  const again=await (await h.cron('run',{source:'laborparty'})).json();
  assert.equal(again.fresh,0,'두 번째 실행은 새 글만(없음)');
  const r=await (await h.user('read_now',{source:'laborparty'})).json();
  assert.deepEqual(r,{ok:true,source:'laborparty',status:'scheduled_only',inserted:0});
});

test('robots 예외는 kptu·laborparty 열쇠에만: 다른 단체는 같은 robots(Disallow: /)면 그대로 막힘', async () => {
  for(const key of ['kctu','leftall','socialism','pssp','kgreens','jinboparty','platformc','ws','socialist','justice','jacobin']){
    const s=sourceByKey(key);const origin=new URL(s.lists[0]).origin;
    const h=harness({sources:[{workspace_id:WS,source_key:key}],sites:{[s.lists[0]]:'<html></html>'},robots:{[origin]:KPTU_ROBOTS}});
    const out=await (await h.cron('run',{source:key})).json();
    assert.equal(out.status,'robots',key);assert.deepEqual(h.calls.site,[`${origin}/robots.txt`],key);
  }
});

test('robots.txt를 못 읽을 때: 401·403은 robots_denied(읽지 않음), 5xx·연결 실패는 robots_unreachable, 다음 실행은 다시 읽는다', async () => {
  const sites={'https://pssp.org/bbs/list.php?board=notice':FX('pssp.html')};
  for(const status of [401,403]){
    const h=harness({sources:[{workspace_id:WS,source_key:'pssp'}],sites,robots:{'https://pssp.org':()=>new Response('<h1>403 Forbidden</h1>',{status})}});
    const out=await (await h.cron('run',{source:'pssp'})).json();
    assert.equal(out.status,'robots_denied');assert.deepEqual(h.calls.site,['https://pssp.org/robots.txt'],'list is not read when robots.txt is refused');
    assert.equal(h.db.app_outside_sources[0].last_error,'robots_denied');
  }
  let n=0;
  const h=harness({sources:[{workspace_id:WS,source_key:'pssp'}],sites,robots:{'https://pssp.org':()=>(++n===1?new Response('',{status:503}):'User-agent: *\nDisallow:\n')}});
  assert.equal((await (await h.cron('run',{source:'pssp'})).json()).status,'robots_unreachable');
  assert.equal(h.db.app_outside_sources[0].last_error,'robots_unreachable');
  const again=await (await h.cron('run',{source:'pssp'})).json();
  assert.equal(again.status,'ok','next run reads robots.txt again (memory is per run)');
  assert.equal(h.calls.site.filter(u=>u.endsWith('/robots.txt')).length,2);
  assert.equal(h.db.app_outside_sources[0].last_error,null);
});

// ---- 문서 표·index ------------------------------------------------------------------------------------------------

test('docs 5절 table: outside-feed row is verify_jwt=false and 운영 중; index wires the handler with Deno.env only', () => {
  const doc=readFileSync('docs/web2-env6b-edge-source.md','utf8');
  const rows=doc.split('\n').filter(l=>/^\| \d+ \| `outside-feed` \|/.test(l));
  assert.equal(rows.length,1);assert.match(rows[0],/\| 운영 중\(버전은 functions list\) \| [^|]+ \| false \|/);
  const idx=readFileSync('supabase/functions/outside-feed/index.ts','utf8');
  assert.match(idx,/Deno\.serve\(withWebCors\(createOutsideFeedHandler\(\{ env: \(name\) => Deno\.env\.get\(name\) \}\)\)\);/);
  const src=readFileSync('supabase/functions/outside-feed/handler.ts','utf8');
  assert.doesNotMatch(src,/console\.(log|info)\(/);
  assert.doesNotMatch(src,/"DELETE", `app_outside_articles/,'never deletes shared articles');
});

// ---- OUTSIDE-읽기고침·요약·순서(S47-34): 2026-11-01 실제 글 쪽 모양 표본 · 요약 실패 문구 ----------------------------------

test('사회주의를향한전진: 메뉴·옆 칸 링크는 빼고 성명/논평 게시판(me_code=20)만, 제목은 그림 title(전체), 날짜는 카드 날짜', () => {
  const s=sourceByKey('socialism');
  const items=P.parseListHtml(s,FX('socialism-list-2026-11.html'),s.lists[0],30,undefined,NOW);
  assert.deepEqual(items.map(i=>[i.url,i.kind,i.published_at]),[
    ['https://socialism.jinbo.net/bbs/board.php?bo_table=news&wr_id=9102','statement','2026-10-20T15:00:00.000Z'],
    ['https://socialism.jinbo.net/bbs/board.php?bo_table=news&wr_id=9098','comment','2026-09-24T15:00:00.000Z']]);
  assert.equal(items[0].title,'[성명] 가상 특별법 발의, 노동개악 흥정을 멈추고 가상 총파업을 조직하자!','줄임표로 잘린 카드 제목이 아님');
});

test('사회주의를향한전진 \'건너뜀 8\'의 까닭: 첫 <article>은 공유 단추 칸 → 본문 칸(#body_content)만 읽어 넣는다', async () => {
  const s=sourceByKey('socialism');
  assert.doesNotMatch(P.extractBody(FX('socialism-article.html'),'[성명] 가상 특별법 발의, 노동개악 흥정을 멈추고 가상 총파업을 조직하자!'),/가상 10월 20일/,'단체 본문 칸 없이 읽으면 공유 단추 칸만 나옴(옛 \'건너뜀\' 재현)');
  const body=P.extractBody(FX('socialism-article.html'),'[성명] 가상 특별법 발의, 노동개악 흥정을 멈추고 가상 총파업을 조직하자!',s.bodyClass);
  assert.match(body,/^가상 10월 20일, 가상 정당이 가상 특별법을 냈다/);assert.doesNotMatch(body,/페이스북|후원|계좌|최종편집|다른 기사/);
  const sites={[s.lists[0]]:FX('socialism-list-2026-11.html'),
    'https://socialism.jinbo.net/bbs/board.php?bo_table=news&wr_id=9102':FX('socialism-article.html'),
    'https://socialism.jinbo.net/bbs/board.php?bo_table=news&wr_id=9098':FX('socialism-article.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'socialism'}],sites,robots:{'https://socialism.jinbo.net':'User-agent: *\nAllow: /\n'}});
  const out=await (await h.cron('run',{source:'socialism'})).json();
  assert.equal(out.status,'ok');assert.equal(out.skipped,0);assert.equal(out.inserted,2);
  assert.ok(h.db.app_outside_articles.every(p=>p.has_body===true&&p.summary_ko));
  assert.equal(h.db.app_outside_articles.find(p=>p.url.endsWith('9102')).published_at,'2026-10-20T15:00:00.000Z','글 쪽 \'최종편집\' 날짜가 아니라 카드 날짜');
});

test('진보당 글 쪽: 머리 칸(작성자·등록일·좋아요)이 아니라 본문 칸(content_box)을 읽는다', () => {
  const s=sourceByKey('jinboparty');
  const body=P.extractBody(FX('jinboparty-article.html'),'[가상 대변인 브리핑] 가상 판결, 국민이 납득할 수 있습니까!',s.bodyClass);
  assert.match(body,/가상 법원은 같은 일을 두고/);assert.doesNotMatch(body,/작성자|좋아요|스크랩|목록/);
});

test('외국 글: 피드에 본문이 있으면 그것으로(글 쪽 안 읽음), 없으면 글 쪽 본문 칸 앞부분을 AI 재료로만 — 저장은 요약·핵심 문장뿐', async () => {
  // Labor Notes처럼 피드에 본문(content:encoded)이 있으면 글 쪽의 옆 칸 글자가 본문을 덮어쓰지 않는다.
  const feed=`<rss><channel><item><title>A Fictional Strike</title><link>https://labornotes.org/2026/10/fictional-organizing</link><pubDate>Thu, 29 Oct 2026 20:21:11 +0000</pubDate><description>Short teaser.</description><content:encoded><![CDATA[<p>${'Workers in a fictional city walked out on Monday. '.repeat(8)}</p>]]></content:encoded></item></channel></rss>`;
  const h=harness({sources:[{workspace_id:WS,source_key:'labornotes'}],sites:{'https://labornotes.org/feed':feed,'https://labornotes.org/2026/10/fictional-organizing':'<html><body><div>Sidebar: other stories »</div></body></html>'}});
  const out=await (await h.cron('run',{source:'labornotes'})).json();
  assert.equal(out.inserted,1);assert.ok(!h.calls.site.includes('https://labornotes.org/2026/10/fictional-organizing'));
  assert.match(h.calls.ai[0].input,/walked out on Monday/);
  // Jacobin: 피드엔 소개 글뿐 → 글 쪽 본문 칸(po-bo__content 여러 칸)만 재료로. 겹친 다른 글 카드·광고는 빼고.
  const jfeed=`<rss><channel><item><title>A Fictional War Might Get Worse</title><link>https://jacobin.com/2026/10/fictional-war</link><pubDate>Sat, 31 Oct 2026 14:43:45 +0000</pubDate><description>A short teaser line.</description></item></channel></rss>`;
  const j=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites:{'https://jacobin.com/rss':jfeed,'https://jacobin.com/2026/10/fictional-war':FX('jacobin-article.html')}});
  const jo=await (await j.cron('run',{source:'jacobin'})).json();
  assert.equal(jo.inserted,1);
  assert.match(j.calls.ai[0].input,/widen a fictional war[\s\S]*Antiwar groups/);assert.doesNotMatch(j.calls.ai[0].input,/Settler Vanguard|Advertisement|related article/);
  assert.doesNotMatch(JSON.stringify(j.db.app_outside_articles),/widen a fictional war after/,'본문은 저장하지 않음');
});

test('요약 실패 문구: AI가 \'요약할 수 없음\'류를 쓰면 요약 칸을 비운다(국내·외국), 본문이 없으면 AI를 부르지 않고 제목만', async () => {
  for(const bad of ['본문이 제공되지 않아 요약할 수 없음.','요약 불가함.','기사 본문이 없음.','The article body was not provided, so it cannot be summarized.']){
    assert.equal(H.readKoSummary({summary:bad}),null,bad);
    const en=H.readEnIntro({title_ko:'가상 제목',summary_ko:bad,key_sentences:[{orig:'A line.',ko:'한 줄.'}]},'A line.');
    assert.deepEqual(en,{title_ko:'가상 제목',summary_ko:null,key_sentences:[]},bad);
  }
  assert.equal(H.readKoSummary({summary:'가상 정부 대책에 실질 내용이 없어 비판함.'}),'가상 정부 대책에 실질 내용이 없어 비판함.','실제 요약 속 \'내용이 없어\'는 그대로');
  assert.equal(H.readEnIntro({summary:'x'},'m'),null,'답 모양이 틀리면 AI 실패(넣지 않고 다음 실행에)');
  // 국내: AI가 실패 문구 → 넣되 요약 null.
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites(),ai:()=>({summary:'본문이 없어 요약할 수 없음.'})});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.inserted,2);assert.ok(h.db.app_outside_articles.every(p=>p.summary_ko===null));assert.ok(h.db.app_outside_articles.some(p=>p.has_body===true),'본문 문장은 그대로 넣음');
  // 국내: 글 쪽은 읽었는데 본문 칸이 비면 → 제목만(AI 안 부름).
  const empty='<html><body><article><h1>[성명] 가상 노동법 개악 규탄</h1><p>작성자 가상</p></article></body></html>';
  const sites={...kctuSites()};for(const k of Object.keys(sites))if(/statement\/\d/.test(k))sites[k]=empty;
  const h2=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites});
  const o2=await (await h2.cron('run',{source:'kctu'})).json();
  assert.equal(o2.inserted,2);assert.equal(o2.skipped,0);assert.equal(h2.calls.ai.length,0);
  assert.ok(h2.db.app_outside_articles.every(p=>p.summary_ko===null&&p.has_body===false));
  // 외국: AI가 빈 요약 → 제목(+한국어 제목)만 넣음.
  const j=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites:{'https://jacobin.com/rss':FX('jacobin.xml'),'https://jacobin.com/2026/10/fictional-strike-wave':FX('article-en.html')},
    ai:()=>({title_ko:'가상 파업 물결',summary_ko:'',key_sentences:[]})});
  const jo=await (await j.cron('run',{source:'jacobin'})).json();
  assert.equal(jo.inserted,1);assert.deepEqual([j.db.app_outside_articles[0].title_ko,j.db.app_outside_articles[0].summary_ko],['가상 파업 물결',null]);
});

test('안내 글은 넣지 않음: \'■ … 주간 홍보 일정\'·\'취재요청서 양식\'·[주간홍보]', () => {
  for(const key of ['kctu','kptu']){
    const s=sourceByKey(key);
    for(const t of ['■ 가상 주간 홍보 일정 (11/2~11/8)','취재요청서 양식','[주간홍보] 가상 주간 홍보 일정(11/2~11/8)'])assert.equal(s.kindOf(t,s.lists[0]),null,`${key}: ${t}`);
    assert.equal(s.kindOf('[성명] 가상 성명',s.lists[0]),'statement');
  }
});

// ---- OUTSIDE-노동묶음·정돈 1단계(S48-4, 요청 11/02 00:17·00:19): 제목 한 줄·진짜 게시 날짜·공용 정돈 함수 ------------------------

const T=await import('../../supabase/functions/_shared/outside-tidy.ts');

test('정돈 함수: 제목 한 줄 — 종류 꼬리표·단체명·날짜 꼬리 떼기, 긴 제목만 부제 나누기, 다른 머리말은 그대로', () => {
  assert.deepEqual(T.tidyTitle('[성명] 가상 노동법 개악 규탄','민주노총'),{title:'가상 노동법 개악 규탄',subtitle:null});
  assert.equal(T.tidyTitle('【보도자료】 가상 지부 출범 (2026.10.31)','공공운수노조').title,'가상 지부 출범');
  assert.equal(T.tidyTitle('[노동자연대 성명] 가상 파업을 지지한다','노동자연대').title,'가상 파업을 지지한다');
  assert.equal(T.tidyTitle('노동자연대 학생그룹 성명: 가상 등록금 인상 반대','노동자연대').title,'가상 등록금 인상 반대');
  assert.equal(T.tidyTitle('[성명] 가상 지역 공공의료를 지켜라 – 노동당','노동당').title,'가상 지역 공공의료를 지켜라','글 쪽 제목의 \' – 단체명\' 꼬리');
  assert.equal(T.tidyTitle('가상 공공부문 구조조정 반대 2026-10-31','').title,'가상 공공부문 구조조정 반대');
  assert.equal(T.tidyTitle('[단독] 가상 기사','').title,'[단독] 가상 기사','종류가 아닌 머리말은 둔다');
  assert.equal(T.tidyTitle('[주간홍보] 가상 일정','').title,'[주간홍보] 가상 일정');
  assert.equal(T.tidyTitle('가상 A - B','').title,'가상 A - B','짧은 제목의 \' - \'는 제목의 일부');
  const long=T.tidyTitle('[성명] 가상 지역 공공의료를 지켜라 - 가상 병원 폐업 결정을 철회하라 - 가상 시민의 건강권은 시장에 맡길 수 없다.','노동당');
  assert.deepEqual(long,{title:'가상 지역 공공의료를 지켜라',subtitle:'가상 병원 폐업 결정을 철회하라 - 가상 시민의 건강권은 시장에 맡길 수 없다.'});
  assert.deepEqual(T.tidyTitle('가상 제목\n가상 부제 줄\n본문','').subtitle,'가상 부제 줄');
  const noSplit=T.tidyTitle('가상 아주 긴 기사 제목이 여기에 길게 이어지고 또 이어진다 - 가상 부제처럼 보이는 말','',{split:false});
  assert.match(noSplit.title,/ - 가상 부제처럼/,'뉴스 기사 제목은 나누지 않음');
  const cutT=T.tidyTitle('가'.repeat(300),'');assert.equal([...cutT.title].length,100);assert.match(cutT.title,/…$/);
  assert.equal(T.tidyTitle('[성명]','x').title,'[성명]','꼬리표뿐이면 그대로(빈 제목 금지)');
  assert.equal(T.betterTitle('[성명] 가상 지역 공공의료를 지켜라 - 가상 병원 폐업 결정을 철회하라 - 본문',T.pageTitleFrom(FX('laborparty-article.html')),'노동당'),'가상 지역 공공의료를 지켜라');
  assert.equal(T.betterTitle('[성명] 가상 제목','노동당','노동당'),null,'사이트 이름뿐인 글 쪽 제목은 쓰지 않음');
  assert.equal(T.betterTitle('[성명] 가상 제목','다른 글 제목',''),null);
  assert.equal(T.isNoiseLine('조회 123'),true);assert.equal(T.isNoiseLine('공유하기'),true);assert.equal(T.isNoiseLine('첨부파일'),true);
  assert.equal(T.isNoiseLine('공유경제는 노동자를 보호하지 않는다는 점에서 우리는 이 법안을 반대한다.'),false,'긴 문장은 건드리지 않음');
  assert.equal(T.tidySummary('  요약: 가상 단체가\n반대함. '),'가상 단체가 반대함.');assert.equal(T.tidySummary(''),null);
  assert.equal([...T.tidySummary('가 '.repeat(300))].length<=200,true);
});

test('노동당 목록: 링크 하나에 제목·부제·본문 앞부분이 함께 있어도 제목은 첫 줄, 같은 줄 날짜 칸을 게시 날짜로(11/02 00:17)', () => {
  const s=sourceByKey('laborparty');
  const items=P.parseListHtml(s,FX('laborparty-list-2026-11.html'),s.lists[0],30,undefined,NOW);
  assert.deepEqual(items.map(i=>[i.url,i.kind,i.title,i.subtitle,i.published_at]),[
    ['https://laborparty.kr/?mod=document&page_id=13642&uid=6002','comment','[논평] 가상 노동시간 개악을 멈춰라','가상 부제: 장시간 노동은 답이 아니다','2026-10-30T15:00:00.000Z'],
    ['https://laborparty.kr/?mod=document&page_id=13642&uid=6001','statement','[성명] 가상 지역 공공의료를 지켜라 - 가상 병원 폐업 결정을 철회하라 - 가상 시민의 건강권은 시장에 맡길 수 없다. 가상 지자체는 지금 당장 폐업 결정을 거두고 공공의료 확충 계획을 내놓아야 한다.',null,null]]);
  assert.doesNotMatch(items[0].title,/개편안|2019/,'본문 앞부분이 제목에 들어가지 않음');
});

test('노동당 저장: 제목 한 줄(꼬리표 떼고, 글 쪽 og:title로 부제·본문 앞부분 떼기), 날짜는 목록 → 글 쪽, 본문에 첨부·공유 덧줄 없음', async () => {
  const s=sourceByKey('laborparty');
  const sites={[s.lists[0]]:FX('laborparty-list-2026-11.html'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=6002':FX('laborparty-article.html').replace(/지역 공공의료를 지켜라/g,'노동시간 개악을 멈춰라').replace('[성명]','[논평]'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=6001':FX('laborparty-article.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'laborparty'}],sites});
  const out=await (await h.cron('run',{source:'laborparty'})).json();
  assert.equal(out.status,'ok');assert.equal(out.inserted,2);
  const byUid=uid=>h.db.app_outside_articles.find(p=>p.url.endsWith(`uid=${uid}`));
  assert.equal(byUid(6002).title,'가상 노동시간 개악을 멈춰라');assert.equal(byUid(6002).kind,'comment');
  assert.equal(byUid(6002).published_at,'2026-10-30T15:00:00.000Z','목록 줄 날짜');
  assert.equal(byUid(6001).title,'가상 지역 공공의료를 지켜라');assert.equal(byUid(6001).kind,'statement');
  assert.equal(byUid(6001).published_at,'2026-10-26T15:00:00.000Z','목록에 날짜가 없으면 글 쪽 작성일');
  const text=h.db.app_outside_article_sentences.filter(x=>x.article_id===byUid(6001).id).map(x=>x.text).join(' ');
  assert.match(text,/가상 시민의 건강권은/);assert.doesNotMatch(text,/첨부파일|공유하기|페이스북|조회|\.hwp/);
  // AI 재료에도 정돈한 제목(꼬리표 없음)이 간다.
  assert.ok(h.calls.ai.every(a=>/^단체: 노동당\n제목: 가상 /.test(a.input)));
});

test('녹색당 목록: 줄마다 날짜 — 옛 선거 때 글은 그 날짜로(오늘로 묶이지 않음), 날짜 없는 글은 글 쪽에도 없으면 \'날짜 모름\'(null)', async () => {
  const s=sourceByKey('kgreens');
  const items=P.parseListHtml(s,FX('kgreens-list-2026-11.html'),s.lists[0],30,undefined,NOW);
  assert.deepEqual(items.map(i=>[i.url.replace(/^.*idx=/,''),i.published_at]),[['501','2022-02-09T15:00:00.000Z'],['903','2026-10-29T15:00:00.000Z'],['902',null]]);
  const sites={'https://kgreens.org/statement':FX('kgreens-list-2026-11.html'),'https://kgreens.org/press':'<html><body></body></html>',
    'https://kgreens.org/statement/?bmode=view&idx=501':FX('article-ko.html'),'https://kgreens.org/statement/?bmode=view&idx=903':FX('article-ko.html'),
    'https://kgreens.org/statement/?bmode=view&idx=902':FX('article-nodate.html')};
  const h=harness({sources:[{workspace_id:WS,source_key:'kgreens'}],sites});
  const out=await (await h.cron('run',{source:'kgreens'})).json();
  assert.equal(out.inserted,3);
  const at=idx=>h.db.app_outside_articles.find(p=>p.url.endsWith(`idx=${idx}`));
  assert.equal(at(501).published_at,'2022-02-09T15:00:00.000Z');
  assert.equal(at(902).published_at,null,'읽은 시각을 게시 시각으로 쓰지 않음');assert.equal(at(902).title,'가상 날짜 없는 글');
  // 화면: 날짜 모름 글은 '오늘'이 아니라 '날짜 모름' 묶음, 시각 칸도 '날짜 모름'.
  const M=await import('../../app/outside-statements-model.mjs');
  const rows=h.db.app_outside_articles.map(p=>({...p})).sort((a,b)=>(b.published_at??'').localeCompare(a.published_at??''));
  const groups=M.groupPosts(rows,NOW);
  assert.equal(groups.at(-1).label,'날짜 모름');assert.ok(!groups.some(g=>g.label==='오늘'));
  assert.equal(M.postView(at(902),NOW).time,'들어온 날 10.31.','게시 날짜 모름 → 받은 날만 작게(S50-1)');
});

test('글 쪽 날짜: 메타(article:published_time) → 제목 뒤 날짜 → <time datetime>, 없으면 null', () => {
  assert.equal(P.pageDate('<meta property="article:published_time" content="2026-10-28T09:10:00+09:00"><h1>가상</h1><p>2020-01-01</p>','가상',NOW),'2026-10-28T00:10:00.000Z');
  assert.equal(P.pageDate('<h1>가상</h1><p>등록일 2026.10.27</p>','가상',NOW),'2026-10-26T15:00:00.000Z');
  assert.equal(P.pageDate('<h1>가상</h1><p>본문</p><time datetime="2026-10-25T01:00:00Z">어제</time>','가상',NOW),'2026-10-25T01:00:00.000Z');
  assert.equal(P.pageDate(FX('article-nodate.html'),'[논평] 가상 날짜 없는 글',NOW),null);
});

test('묶음: [노동](labor)은 민주노총·공공운수노조·금속노조·서비스연맹·학비노조(L1), 묶음은 노동·정당·사회운동·외국 넷뿐', () => {
  assert.deepEqual(OUTSIDE_CATALOG.filter(s=>s.group==='labor').map(s=>s.key),['kctu','kptu','kmwu','kfsu','hakbi','edubonbu']);
  assert.deepEqual([...new Set(OUTSIDE_CATALOG.map(s=>s.group))].sort(),['foreign','labor','movement','party']);
  // 뉴스 클리핑도 같은 정돈 함수만 부른다(다른 동작은 그대로).
  const news=readFileSync('supabase/functions/news-feed/handler.ts','utf8');
  assert.match(news,/from "\.\.\/_shared\/outside-tidy\.ts"/);
  const feed=readFileSync('supabase/functions/outside-feed/handler.ts','utf8');
  assert.match(feed,/tidyTitle\(/);assert.match(feed,/tidySummary\(/);
});

// ---- OUTSIDE-노동묶음·정돈 2단계(S48-4b'): [노동] 단체 추가(L1)·넣지 않은 단체(L2·L4)·공대위 표시(L3) ----------------------------

test('[노동] 추가 단체 목록 표본: 고정 공지·다른 게시판·http·쪽 번호 링크는 거르고, 줄 날짜를 게시 날짜로', () => {
  const rows=(key,file)=>{const s=sourceByKey(key);return P.parseListHtml(s,FX(file),s.lists[0],30,undefined,NOW).map(i=>[i.url,i.kind,i.title,i.published_at]);};
  assert.deepEqual(rows('kmwu','kmwu.html'),[
    ['https://kmwu.kr/bbs/board.php?bo_table=ce_B12&wr_id=8102','statement','[성명] 가상 하청노동자 교섭 거부 규탄 - 금속노조','2026-10-29T15:00:00.000Z'],
    ['https://kmwu.kr/bbs/board.php?bo_table=ce_B12&wr_id=8101','press','[보도자료] 가상 완성차 공동투쟁 결과','2026-10-28T15:00:00.000Z']]);
  assert.deepEqual(rows('kfsu','kfsu.html'),[
    ['https://kfsu.kr/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C/?mod=document&uid=3302','press','[보도자료] 가상 돌봄노동자 처우개선 기자회견','2026-10-30T15:00:00.000Z'],
    ['https://kfsu.kr/%EC%84%B1%EB%AA%85-%EB%B3%B4%EB%8F%84%EC%9E%90%EB%A3%8C/?mod=document&uid=3301','statement','[성명] 가상 유통업 의무휴업 폐지 반대','2026-10-27T15:00:00.000Z']]);
  // 학비노조: 머리말 없는 '기자회견 개최 알림'·[취재요청]은 넣지 않는다.
  assert.deepEqual(rows('hakbi','hakbi.html'),[
    ['https://www.hakbi.org/board/media_reports/read/1205','statement','[성명] 가상 학교급식 노동자 산재 대책 촉구','2026-10-29T15:00:00.000Z'],
    ['https://www.hakbi.org/board/media_reports/read/1203','press','[보도자료] 가상 집단교섭 결렬 기자회견','2026-10-26T15:00:00.000Z']]);
  // 교육공무직본부(S62-42): 한 게시판(브리핑룸)에 머리말로 섞임 — [취재요청서]·다른 게시판·쪽 번호·http 링크는 거르고, 한글 도메인 링크는 punycode 주소로.
  assert.deepEqual(rows('edubonbu','edubonbu.html'),[
    ['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=340','press','[보도자료] 가상 학교 청소노동자 선도파업','2026-10-29T15:00:00.000Z'],
    ['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=337','statement','[성명] 가상 학교 돌봄 국가책임 촉구','2026-10-28T15:00:00.000Z'],
    ['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=333','comment','[브리핑] 가상 교육감 취임 100일 평가','2026-10-07T15:00:00.000Z'],
    ['https://xn--ob0btg349a4slcgd.com/sub/sub02_02.php?boardid=briefing&mode=view&idx=332','press','[공동보도자료] 가상 교육재정 개편 반대 기자회견','2026-10-06T15:00:00.000Z']]);
  const e=sourceByKey('edubonbu');
  assert.equal(e.name,'교육공무직본부');assert.equal(e.group,'labor');
  assert.equal(e.kindOf('[취재요청서] 가상 기자회견',''),null);assert.equal(e.kindOf('[공지] 가상',''),null);
  assert.ok(allowedUrl(e,'https://교육공무직.com/sub/sub02_02.php'),'한글 도메인도 같은 호스트(punycode)');
  for(const bad of ['http://xn--ob0btg349a4slcgd.com/sub/sub02_02.php','https://xn--ob0btg349a4slcgd.com.evil.example/','https://xn--ob0btg349a4slcgd.com:8443/'])assert.equal(allowedUrl(e,bad),null,bad);
});

test('[노동] 추가 단체 저장: 정돈 함수를 거쳐 제목 한 줄(꼬리표·단체명 꼬리 떼기), 목록 날짜 — robots.txt는 그대로 먼저 읽는다', async () => {
  for(const [key,file,want] of [['kmwu','kmwu.html',['가상 하청노동자 교섭 거부 규탄','가상 완성차 공동투쟁 결과']],
    ['kfsu','kfsu.html',['가상 돌봄노동자 처우개선 기자회견','가상 유통업 의무휴업 폐지 반대']],
    ['hakbi','hakbi.html',['가상 학교급식 노동자 산재 대책 촉구','가상 집단교섭 결렬 기자회견']],
    ['edubonbu','edubonbu.html',['가상 학교 청소노동자 선도파업','가상 학교 돌봄 국가책임 촉구','가상 교육감 취임 100일 평가','가상 교육재정 개편 반대 기자회견']]]){
    const s=sourceByKey(key);
    const sites={[s.lists[0]]:FX(file)};for(const [u] of EXPECT[key])sites[u]=FX('article-ko.html');
    const h=harness({sources:[{workspace_id:WS,source_key:key}],sites});
    const out=await (await h.cron('run',{source:key})).json();
    assert.equal(out.status,'ok',key);assert.equal(out.inserted,EXPECT[key].length,key);
    assert.deepEqual(EXPECT[key].map(([u])=>h.db.app_outside_articles.find(p=>p.url===u).title),want,key);
    assert.ok(h.calls.site.some(u=>new URL(u).pathname==='/robots.txt'),`${key}: robots 예외 아님 — robots.txt를 읽는다`);
  }
});

test('[노동] 추가 단체도 robots.txt가 막으면(Disallow: /) 읽지 않는다 — robots 예외는 늘리지 않음(L1·L2)', async () => {
  assert.deepEqual(H.ROBOTS_EXEMPT_KEYS,['kptu','laborparty']);
  for(const key of ['kmwu','kfsu','hakbi','edubonbu']){
    const s=sourceByKey(key);assert.equal(s.robotsException,undefined,key);
    const origin=new URL(s.lists[0]).origin;
    const h=harness({sources:[{workspace_id:WS,source_key:key}],sites:{[s.lists[0]]:FX(`${key}.html`)},robots:{[origin]:'User-agent: *\nDisallow: /\n'}});
    const out=await (await h.cron('run',{source:key})).json();
    assert.equal(out.status,'robots',key);assert.deepEqual(h.calls.site,[`${origin}/robots.txt`],`${key}: 목록도 읽지 않음`);
    assert.equal(h.db.app_outside_articles.length,0,key);
  }
});

test('넣지 않은 단체(L2 robots 미확인·L4): 전국공무원노조·전교조·건설노조·한국노총·공공연맹·보건의료노조·사무금융·공공노련 주소 없음', () => {
  const all=JSON.stringify(OUTSIDE_CATALOG.map(s=>[s.lists,s.hosts]));
  assert.doesNotMatch(all,/kgeu\.org|eduhope\.net|kcwu\.or\.kr|inochong\.org|publicunion\.kr|bogun\.nodong\.org|kfiu\.org/);
});

test('공대위 표시(L3): 민주노총·공공운수노조 글 중 제목·요약에 \'공대위\'·\'공동대책위원회\'가 든 글만', async () => {
  const M=await import('../../app/outside-statements-model.mjs');
  const v=p=>M.postView({lang:'ko',kind:'statement',url:'https://nodong.org/statement/1',published_at:'2026-10-30T00:00:00Z',...p},NOW).tag;
  assert.equal(v({source_key:'kctu',title:'[성명] 가상 공대위 공동성명'}),'공대위');
  assert.equal(v({source_key:'kptu',title:'[보도자료] 가상 기자회견',summary_ko:'양대노총 공공기관 노동조합 공동대책위원회가 가상 기자회견을 열었다.'}),'공대위');
  assert.equal(v({source_key:'kptu',title:'[성명] 가상 공공기관 성명',summary_ko:'가상 요약이다.'}),'');
  assert.equal(v({source_key:'kmwu',title:'[성명] 가상 공대위 이름이 든 다른 단체 글'}),'','민주노총·공공운수노조 글만');
  assert.equal(v({source_key:'laborparty',title:'[논평] 가상 공대위'}),'');
  // S51-8 News 목록: 사회운동 줄은 공용 줄(news-row.mjs)의 badge 칸에 그대로 넘기고, 줄은 매체 이름 바로 뒤에 글자로만 그린다.
  const js=readFileSync('app/outside-statements.js','utf8'),row=readFileSync('app/news-row.mjs','utf8');
  assert.match(js,/badge: v\.tag/);
  assert.match(row,/<span class="nw-badge">\$\{esc\(r\.badge\)\}<\/span>/);
});

// OUTSIDE-텔레그램미리보기제목(11/02): 본문이 주소뿐인 글은 링크 미리보기 제목을 제목으로, 설명을 요약 재료로. 주소는 제목이 되지 않는다.
test('제목 판정: 주소·뜻 없는 한 낱말은 제목으로 쓰지 않는다', () => {
  for(const t of['http://socialist.kr/special-issue-3-two-major-capitalist-…','https://nodong.org/statement/1','www.example.org/a','labortoday.co.kr','newscham.net/news/view.php','공지','[공지]','알림','제목 없음',P.NO_TITLE,''])
    assert.equal(P.usableTitle(t),false,t);
  for(const t of['[성명] 가상 노동법 개악을 멈춰라','공지 없이 바뀐 가상 근무표를 철회하라','가상 잡지 새 호가 나왔습니다'])
    assert.equal(P.usableTitle(t),true,t);
  assert.equal(P.isUrlTitle('http://socialist.kr/x'),true);assert.equal(P.isUrlTitle('공지'),false);
});

test('사회주의자: 주소뿐인 글 — 미리보기 제목 → 주소 아닌 다음 줄 → "제목 없음 · 원문 링크", 새 요청 없음', async () => {
  const s=sourceByKey('socialist');
  const items=P.parseTelegram(s,FX('socialist-telegram-preview.html'),NOW);
  assert.deepEqual(items.map(i=>[i.url,i.title]),[
    ['http://socialist.kr/second-line-fake/','가상 둘째 줄 제목입니다'],
    ['http://socialist.kr/no-preview-fake/',P.NO_TITLE],
    ['http://socialist.kr/special-issue-3-two-major-capitalist-fake/','[특집 3] 가상 두 자본가 진영의 대결과 가상 노동자 정치']]);
  for(const i of items)assert.equal(P.isUrlTitle(i.title),false,'주소가 제목이 되지 않음');
  const pv=items[2];
  assert.match(pv.content,/가상 노동자 정치가 어디로 가야 하는지/,'미리보기 설명이 요약 재료');
  assert.doesNotMatch(pv.content,/^https?:/m,'주소뿐인 줄은 재료에서 뺌');
  assert.equal(items[1].content,null);
  const h=harness({sources:[{workspace_id:WS,source_key:'socialist'}],sites:{'https://t.me/s/ksocialist':FX('socialist-telegram-preview.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /admin\n'}});
  const out=await (await h.cron('run',{source:'socialist'})).json();
  assert.equal(out.inserted,3);
  assert.deepEqual(h.calls.site,['https://t.me/robots.txt','https://t.me/s/ksocialist'],'socialist.kr는 요청하지 않음');
  const row=h.db.app_outside_articles.find(p=>p.url==='http://socialist.kr/special-issue-3-two-major-capitalist-fake/');
  assert.equal(row.title,'[특집 3] 가상 두 자본가 진영의 대결과 가상 노동자 정치');assert.ok(row.summary_ko,'미리보기 설명으로 요약');
  assert.equal(h.db.app_outside_articles.find(p=>p.url==='http://socialist.kr/no-preview-fake/').summary_ko,null);
});

test('이미 들어간 주소 제목 글은 다음 수집 때 제목·요약만 다시 채운다(새 행·새 요청 없음, 건수 refilled)', async () => {
  const id='c3000000-0000-4000-8000-000000000001',keep='c3000000-0000-4000-8000-000000000002';
  const articles=[
    {id,source_key:'socialist',kind:'article',lang:'ko',title:'http://socialist.kr/special-issue-3-two-major-capitalist-…',url:'http://socialist.kr/special-issue-3-two-major-capitalist-fake/',summary_ko:null,has_body:false,fetched_at:'2026-10-31T01:10:00Z'},
    {id:keep,source_key:'socialist',kind:'article',lang:'ko',title:'가상 둘째 줄 제목입니다',url:'http://socialist.kr/second-line-fake/',summary_ko:null,has_body:false,fetched_at:'2026-10-31T02:40:00Z'}];
  const h=harness({sources:[{workspace_id:WS,source_key:'socialist'}],articles,sites:{'https://t.me/s/ksocialist':FX('socialist-telegram-preview.html')},robots:{'https://t.me':'User-agent: *\nDisallow: /admin\n'}});
  const out=await (await h.cron('run',{source:'socialist'})).json();
  assert.equal(out.refilled,1);assert.equal(out.inserted,1,'새 글(미리보기 없음)만 넣음');
  const row=h.db.app_outside_articles.find(p=>p.id===id);
  assert.equal(row.title,'[특집 3] 가상 두 자본가 진영의 대결과 가상 노동자 정치');assert.ok(row.summary_ko);
  assert.equal(h.db.app_outside_articles.filter(p=>p.url===row.url).length,1);
  assert.equal(h.db.app_outside_articles.find(p=>p.id===keep).title,'가상 둘째 줄 제목입니다','좋은 제목 글은 그대로');
  assert.deepEqual(h.calls.site,['https://t.me/robots.txt','https://t.me/s/ksocialist']);
});

test('목록 칸 첫 줄이 "공지"뿐이면 다음 줄이 제목, 글 쪽에서도 뜻 없는 제목이면 og:title', () => {
  const s=sourceByKey('kgreens');
  const html='<ul><li><a href="https://kgreens.org/statement/?bmode=view&idx=77"><span>공지</span><div>[논평] 가상 기후 정책을 다시 세워라</div></a></li></ul>';
  const items=P.parseListHtml(s,html,'https://kgreens.org/statement',30,undefined,NOW);
  assert.deepEqual(items.map(i=>i.title),['[논평] 가상 기후 정책을 다시 세워라']);
});

test('뜻 없는 제목("공지")은 글 쪽 og:title로, 주소 제목 글은 "제목 없음 · 원문 링크"로 넣는다(어느 단체든)', async () => {
  const list='<ul><li><a href="https://kgreens.org/statement/?bmode=view&idx=78">공지</a></li><li><a href="https://kgreens.org/statement/?bmode=view&idx=79">https://kgreens.org/statement/?bmode=view&amp;idx=79</a></li></ul>';
  const page='<html><head><meta property="og:title" content="[논평] 가상 녹색 전환 계획을 내놓아라"></head><body><article><p>가상 정부의 계획은 가상 기후 위기를 막기에 턱없이 모자라다. 우리는 가상 녹색 전환 계획을 다시 내놓으라고 요구한다.</p></article></body></html>';
  const bare='<html><head><title>녹색당</title></head><body><article><p>짧음</p></article></body></html>';
  const h=harness({sources:[{workspace_id:WS,source_key:'kgreens'}],robots:{'https://kgreens.org':'User-agent: *\nDisallow: /admin\n'},
    sites:{'https://kgreens.org/statement':html(list),'https://kgreens.org/press':html('<ul></ul>'),
      'https://kgreens.org/statement/?bmode=view&idx=78':html(page),'https://kgreens.org/statement/?bmode=view&idx=79':html(bare)}});
  const out=await (await h.cron('run',{source:'kgreens'})).json();
  assert.equal(out.inserted,2);
  const t=Object.fromEntries(h.db.app_outside_articles.map(p=>[p.url.replace(/.*idx=/,''),p.title]));
  assert.equal(t['78'],'가상 녹색 전환 계획을 내놓아라','종류 꼬리표는 정돈에서 뗌');
  assert.equal(t['79'],P.NO_TITLE);
});

test('S50-1 날짜 모름 글 다시 읽기: 목록에 없는 옛 글은 글 쪽을 읽어 날짜만 채우고, 못 찾으면 그대로(다른 칸·다른 단체 글은 건드리지 않음)', async () => {
  const OLDURL='https://nodong.org/statement/300001',NODATE='https://nodong.org/statement/300002';
  const row=(id,url,extra={})=>({id,source_key:'kctu',kind:'statement',lang:'ko',title:'[성명] 가상 옛 성명',url,has_body:false,published_at:null,fetched_at:'2026-11-04T00:00:00Z',summary_ko:'요약',...extra});
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],
    articles:[row('c3000000-0000-4000-8000-000000000001',OLDURL),row('c3000000-0000-4000-8000-000000000002',NODATE),
      row('c3000000-0000-4000-8000-000000000003','https://other.test/x',{source_key:'kptu'})],
    sites:{...kctuSites(),
      [OLDURL]:'<html><body><article><h1>[성명] 가상 옛 성명</h1><p>정부는 계획을 철회하라.</p><p>2019년 3월 8일</p></article></body></html>',
      [NODATE]:'<html><body><article><h1>[성명] 가상 옛 성명</h1><p>날짜 없는 본문.</p></article></body></html>'}});
  const r=await h.cron('run',{source:'kctu'});assert.equal(r.status,200);
  const out=await r.json();assert.ok(out.redated>=1);
  const by=u=>h.db.app_outside_articles.find(p=>p.url===u);
  assert.equal(by(OLDURL).published_at,'2019-03-07T15:00:00.000Z','본문 끝 서명 날짜로 채움');
  assert.equal(by(OLDURL).summary_ko,'요약','다른 칸은 그대로');
  assert.equal(by(NODATE).published_at,null,'못 찾으면 날짜 모름 그대로(읽은 시각을 쓰지 않음)');
  assert.equal(by('https://other.test/x').published_at,null,'다른 단체 글은 건드리지 않음');
});

test('S50-26 옛 글 다시 정돈: 정돈 전에 들어간 제목(꼬리표·한 덩어리)은 다음 수집 때 같은 정돈 함수로 제목만 다시 맞춘다 — 이미 정돈된 글은 그대로(헛 쓰기 없음)', async () => {
  const s=sourceByKey('laborparty');
  const sites={[s.lists[0]]:FX('laborparty-list-2026-11.html'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=6002':FX('laborparty-article.html').replace(/지역 공공의료를 지켜라/g,'노동시간 개악을 멈춰라').replace('[성명]','[논평]'),
    'https://laborparty.kr/?mod=document&page_id=13642&uid=6001':FX('laborparty-article.html')};
  const old='c5000000-0000-4000-8000-000000000001',tidy='c5000000-0000-4000-8000-000000000002';
  const articles=[
    {id:old,source_key:'laborparty',kind:'statement',lang:'ko',title:'[성명] 가상 지역 공공의료를 지켜라 - 가상 병원 폐업 결정을 철회하라 - 가상 시민의 건강권은 시장에 맡길 수 없다. 가상 본문 앞부분이 길게 이어진다',
     url:'https://laborparty.kr/?mod=document&page_id=13642&uid=6001',summary_ko:'합성 요약.',has_body:true,published_at:'2026-10-26T15:00:00.000Z',fetched_at:'2026-11-01T01:00:00Z'},
    {id:tidy,source_key:'laborparty',kind:'comment',lang:'ko',title:'가상 노동시간 개악을 멈춰라',
     url:'https://laborparty.kr/?mod=document&page_id=13642&uid=6002',summary_ko:'합성 요약.',has_body:true,published_at:'2026-10-30T15:00:00.000Z',fetched_at:'2026-11-02T01:00:00Z'}];
  const h=harness({sources:[{workspace_id:WS,source_key:'laborparty'}],articles,sites});
  const out=await (await h.cron('run',{source:'laborparty'})).json();
  assert.equal(out.status,'ok');assert.equal(out.inserted,0,'새 행 없음');assert.equal(out.refilled,1,'정돈 전 제목 1건만');
  const row=h.db.app_outside_articles.find(p=>p.id===old);
  assert.equal(row.title,'가상 지역 공공의료를 지켜라','글 쪽 제목으로 한 줄');assert.equal(row.summary_ko,'합성 요약.','요약은 있으면 그대로');
  assert.equal(h.db.app_outside_articles.find(p=>p.id===tidy).title,'가상 노동시간 개악을 멈춰라');
  assert.equal(h.calls.ai.length,0,'요약이 있으면 AI를 부르지 않는다');
  assert.equal(h.db.app_outside_articles.length,2);
  // 다음 실행: 이미 정돈된 제목이라 다시 고치지 않는다.
  const again=await (await h.cron('run',{source:'laborparty'})).json();
  assert.equal(again.refilled,0);assert.equal(again.fresh,0);
});

// ---- S52-36 NEWS-바깥소식번역: 사회운동 영어 소식 [번역](news-feed translate와 같은 엔진·규칙, 저장은 공용 글 app_outside_articles.body_ko) ----------

const POST_EN='d0000000-0000-4000-8000-000000000001',POST_KO='d0000000-0000-4000-8000-000000000002',POST_OTHER='d0000000-0000-4000-8000-000000000003';
const GKEY='synthetic_google_key_0123456789abcdef';
// 요청 #3646: 번역은 공용 글(app_outside_articles.body_ko)에 한 번 저장한다. 작업공간별 옛 글·옛 본문 표는 없다.
const enPost={id:POST_EN,source_key:'jacobin',kind:'article',lang:'en',title:'Synthetic strike wave',title_ko:'가상 파업 물결',url:'https://jacobin.com/2026/11/synthetic',body_ko:null};
const enBody={article_id:POST_EN,state:'ok',blocks:[{t:'p',text:'First line.'},{t:'img',src:'https://images.jacobin.com/a.jpg',cap:'Cap',alt:''},{t:'h',text:'Head'},{t:'quote',text:'Quoted.'},{t:'p',text:'Last line.'}]};
const trAi=(name)=>{if(name==='outside_translate')return{title_ko:'가상 제목',body_ko:'첫 줄.\n소제목\n인용.\n끝 줄.'};throw new Error('unknown ai '+name);};

test('translate (Google): 글자 블록만 줄 순서대로 보내고 줄 수 맞춘 body_ko 저장, 제목 번역이 있으면 그대로, AI 없음, 하루 횟수 1', async () => {
  const h=harness({articles:[enPost],bodies:[enBody],env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi});
  const r=await h.user('translate',{id:POST_EN});const j=await r.json();
  assert.equal(r.status,200,JSON.stringify(j));assert.equal(j.status,'translated');assert.equal(j.engine,'google');
  assert.equal(h.db.app_outside_articles[0].body_ko,'번역 First line.\n번역 Head\n번역 Quoted.\n번역 Last line.','공용 글에 저장');
  assert.equal(h.calls.google.length,1);assert.deepEqual(h.calls.google[0].body.q,['First line.','Head','Quoted.','Last line.'],'사진·캡션은 보내지 않음, 제목은 이미 있어 안 보냄');
  assert.equal(h.calls.google[0].headers['x-goog-api-key'],GKEY);assert.equal(h.calls.google[0].body.source,'en');
  assert.equal(h.calls.ai.length,0);
  assert.equal(h.db.app_outside_articles[0].title_ko,'가상 파업 물결');
  assert.equal(h.db.app_news_days.length,1);assert.equal(h.db.app_news_days[0].translate_n,1);assert.equal(h.db.app_news_days[0].day,'2026-10-31');
  assert.ok(!h.calls.logs.some(l=>JSON.stringify(l).includes('First line')),'로그에 본문 없음');
  // 두 번째는 저장본: 엔진을 다시 부르지 않고 횟수도 쓰지 않음.
  const again=await h.user('translate',{id:POST_EN});assert.equal((await again.json()).status,'stored');
  assert.equal(h.calls.google.length,1);assert.equal(h.db.app_news_days[0].translate_n,1);
});

test('translate (AI 대신): 비밀값이 없으면 outside_translate AI, 토큰·횟수는 app_news_days에, 빈 제목 번역은 채움', async () => {
  const h=harness({articles:[{...enPost,title_ko:null}],bodies:[enBody],ai:trAi});
  const r=await h.user('translate',{id:POST_EN});const j=await r.json();
  assert.equal(r.status,200,JSON.stringify(j));assert.equal(j.engine,'ai');assert.equal(h.calls.google.length,0);
  assert.deepEqual(h.calls.ai.map(a=>a.name),['outside_translate']);assert.match(h.calls.ai[0].input,/^제목: Synthetic strike wave\n\n본문:\nFirst line\.\nHead\nQuoted\.\nLast line\.$/);
  const p=h.db.app_outside_articles[0];assert.equal(p.body_ko,'첫 줄.\n소제목\n인용.\n끝 줄.');assert.equal(p.title_ko,'가상 제목');
  const d=h.db.app_news_days[0];assert.equal(d.translate_n,1);assert.equal(d.ai_requests,1);assert.equal(d.ai_input_tokens,100);assert.equal(d.ai_output_tokens,50);
});

test('translate: 한국어 글 409·본문 블록 없음 409·하루 한도 429·월 한도 429·다른 작업공간 옛 id 404·남 403·비로그인 401·예약 입구 400·몸통은 id만', async () => {
  const ko={...enPost,id:POST_KO,lang:'ko',source_key:'kctu',title_ko:null,url:'https://nodong.org/statement/1'};
  // 남의 작업공간 옛 글 id(POST_OTHER): 지도 함수는 자기 작업공간 것만 바꿔 주므로 그 id 그대로 공용 글로 찾음 → 없음(404).
  const h=harness({articles:[enPost,ko],bodies:[enBody,{...enBody,article_id:POST_KO}],ai:trAi,map:[{old_id:POST_OTHER,workspace_id:WS2,article_id:POST_EN}]});
  const code=async(r)=>[r.status,(await r.json()).error];
  assert.deepEqual(await code(await h.user('translate',{id:POST_KO})),[409,'NOT_FOREIGN']);
  assert.deepEqual(await code(await h.user('translate',{id:POST_OTHER})),[404,'NOT_FOUND'],'다른 작업공간 글은 없는 글과 같다');
  assert.deepEqual(await code(await h.user('translate',{id:POST_EN},JWT_STRANGER)),[403,'FORBIDDEN']);
  assert.equal((await h.user('translate',{id:POST_EN},'synthetic.user.jwt-bad-000000')).status,401);
  assert.equal((await h.handler(new Request(`${FN}?action=translate`,{method:'POST',body:JSON.stringify({id:POST_EN})}))).status,401,'비로그인');
  assert.equal((await h.cron('translate',{id:POST_EN})).status,400,'예약 입구에는 없음');
  for(const bad of[{},{id:'x'},{id:POST_EN,workspace_id:WS},{id:POST_EN,url:'https://evil.example/'}])assert.equal((await h.user('translate',bad)).status,400,JSON.stringify(bad));
  assert.equal(h.calls.ai.length+h.calls.google.length,0);assert.ok(!h.db.app_outside_articles.some(p=>p.body_ko));
  assert.ok(!h.calls.rest.some(c=>/^(PATCH|POST|DELETE) /.test(c)&&!c.startsWith('POST rpc/')),'거절된 요청은 쓰기 없음');
  const noBody=harness({articles:[enPost],ai:trAi});assert.deepEqual(await code(await noBody.user('translate',{id:POST_EN})),[409,'NOTHING_TO_TRANSLATE']);
  const full=harness({articles:[enPost],bodies:[enBody],days:[{workspace_id:WS,day:'2026-10-31',translate_n:H.TRANSLATE_DAILY}],ai:trAi});
  assert.deepEqual(await code(await full.user('translate',{id:POST_EN})),[429,'DAILY_LIMIT']);assert.equal(full.calls.ai.length,0);
  const capped=harness({articles:[enPost],bodies:[enBody],days:[{workspace_id:WS,day:'2026-10-01',ai_input_tokens:1e9,ai_output_tokens:1e9}],ai:trAi});
  assert.deepEqual(await code(await capped.user('translate',{id:POST_EN})),[429,'MONTHLY_LIMIT']);assert.equal(capped.calls.ai.length,0);
});

test('translate 공용 엔진: news-feed·outside-feed가 같은 _shared 번역 모듈을 쓰고, 하루 한도 값은 하나', async () => {
  const news=readFileSync('supabase/functions/news-feed/handler.ts','utf8'),feed=readFileSync('supabase/functions/outside-feed/handler.ts','utf8');
  for(const src of[news,feed]){assert.match(src,/from "\.\.\/_shared\/feed-translate\.ts"/);assert.match(src,/from "\.\.\/_shared\/news-days\.ts"/);assert.match(src,/translateText\(/);}
  const N=await import('../../supabase/functions/news-feed/handler.ts');assert.equal(N.TRANSLATE_DAILY,H.TRANSLATE_DAILY);
  const T=await import('../../supabase/functions/_shared/feed-translate.ts');
  assert.equal(T.blocksText([{t:'p',text:' A  b '},{t:'img',src:'https://x/a.jpg'},{t:'h',text:'H'},{t:'quote',text:'Q'},{t:'x',text:'no'}]),'A b\nH\nQ');
  assert.equal(T.blocksText(null),'');
});

// ---- NEWS-모두에게열기 E1b: 공용 글 한 벌(D1b 표) — 글마다 AI 1번, 작업공간별 옛 표·옛 id 지도는 더 쓰지 않는다(요청 #3646) ------------

const ART_A='e0000000-0000-4000-8000-000000000001';
test('E1b run: 공용 글은 주소마다 1줄(작업공간 칸 없음)·AI 글마다 1번·공용 문장·본문 — 켠 작업공간이 둘이어도 글은 한 벌, 옛 표·지도 요청 0', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'},{workspace_id:WS2,source_key:'kctu'}],sites:kctuSites()});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.inserted,2);assert.equal(h.calls.ai.length,2,'글마다 AI 1번');
  const arts=h.db.app_outside_articles;
  assert.equal(arts.length,2);
  for(const a of arts)assert.ok(!('workspace_id' in a));
  const fresh=arts.find(a=>a.has_body);
  assert.equal(fresh.summary_ko,'가상 단체가 노동법 개악 규탄 입장 밝힘.');
  assert.deepEqual(h.db.app_outside_article_sentences.filter(s=>s.article_id===fresh.id).map(s=>s.text),
    ['가상 정부가 노동법을 바꾸려 한다.','우리는 이를 규탄한다!','가상 구조조정은 인력 감축으로 이어진다.','정원 축소를 멈춰라.','모든 노동자는 함께 싸울 것이다.']);
  assert.deepEqual(h.db.app_outside_article_bodies.map(b=>[b.article_id,b.state,b.rule]),[[fresh.id,'ok','kctu@1']],'2년 지난 글은 본문 없음');
  // 요청 전체에 옛 표 이름이 한 번도 없다(wrapper가 시험 끝에서도 확인).
  assert.ok(!h.calls.rest.some(c=>OLD_TABLES.test(c.replace(/^\S+ /,'').split('?')[0])),'옛 표 요청 없음');
  assert.deepEqual(oldHits,[]);
  // 두 번째 실행: 공용 글 늘지 않음.
  await h.cron('run',{source:'kctu'});
  assert.equal(h.db.app_outside_articles.length,2);
  assert.doesNotMatch(JSON.stringify(h.calls.logs),/가상|https?:/,'로그에 제목·주소 없음');
});

test('E1b run: 같은 주소 공용 글이 이미 있으면(다른 사람이 먼저) 글 쪽·AI 없이 건너뜀 — 공용 글·문장·본문 블록은 그대로 한 벌', async () => {
  const url='https://nodong.org/statement/310002';
  const art={id:ART_A,source_key:'kctu',kind:'statement',lang:'ko',title:'공용 제목',url,published_at:'2026-10-29T15:00:00.000Z',summary_ko:'공용 요약',has_body:true,key_sentences:[]};
  const sentences=[{article_id:ART_A,idx:0,text:'공용 첫 문장.'},{article_id:ART_A,idx:1,text:'공용 둘째 문장.'}];
  const bodies=[{article_id:ART_A,blocks:[{t:'p',text:'공용 본문'}],state:'ok',reason:null,rule:'kctu@1',chars:5,images:0,extracted_at:'2026-10-30T00:00:00Z'}];
  const h=harness({newsWs:WS2,sources:[{workspace_id:WS2,source_key:'kctu'}],sites:kctuSites(),articles:[art],sentences,bodies});
  const out=await (await h.cron('run',{source:'kctu'})).json();
  assert.equal(out.fresh,1,'공용 글이 없던 다른 글 하나만 새 글');
  assert.ok(!h.calls.site.includes(url),'공용 글이 있는 글 쪽은 읽지 않음');
  assert.equal(h.calls.ai.length,1,'공용 글이 없던 다른 글 하나만 AI');
  const p=h.db.app_outside_articles.find(x=>x.url===url);
  assert.deepEqual([p.id,p.title,p.summary_ko,p.has_body],[ART_A,'공용 제목','공용 요약',true],'있는 공용 글은 그대로');
  assert.deepEqual(h.db.app_outside_article_sentences.filter(s=>s.article_id===ART_A).map(s=>[s.idx,s.text]),[[0,'공용 첫 문장.'],[1,'공용 둘째 문장.']]);
  assert.deepEqual(h.db.app_outside_article_bodies.filter(b=>b.article_id===ART_A).map(b=>b.blocks[0].text),['공용 본문']);
  assert.equal(h.db.app_outside_articles.length,2,'다른 글만 새 공용 글');
});

test('E1b: 공용 표를 못 읽으면(일시 장애) 그 단체는 실패(503)로 끝나고 글 쪽·AI·쓰기 없음 — 옛 표로 넘어가지 않음', async () => {
  // 공용 글 표 요청에만 500을 주는 저장소.
  const down=harness({sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites(),articlesDown:true});
  const r=await down.cron('run',{source:'kctu'});
  assert.equal(r.status,503);assert.equal(down.calls.ai.length,0,'있는 글 확인이 먼저라 AI를 부르지 않는다');
  assert.ok(!down.calls.site.some(u=>/statement\/\d/.test(u)),'글 쪽을 읽지 않는다');
  assert.ok(!down.calls.rest.some(c=>/^(POST|PATCH|DELETE) app_outside_/.test(c)),'공용 표 쓰기 없음');
  assert.equal(down.db.app_outside_articles.length,0);
});

test('E1b translate: 노트·밑줄에 남은 옛 id도 지도 함수로 공용 글에 닿고, 번역은 공용 글에 한 번(비어 있을 때만), 이미 있으면 엔진·하루 횟수 없이 저장본', async () => {
  const art={id:ART_A,source_key:'jacobin',kind:'article',lang:'en',title:'Synthetic strike wave',url:enPost.url,has_body:false,key_sentences:[]};
  const h=harness({articles:[art],bodies:[{...enBody,article_id:ART_A}],env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,map:[{old_id:POST_EN,workspace_id:WS,article_id:ART_A}]});
  assert.equal((await (await h.user('translate',{id:POST_EN})).json()).status,'translated');
  assert.equal(h.db.app_outside_articles[0].body_ko,'번역 First line.\n번역 Head\n번역 Quoted.\n번역 Last line.','공용 글에 저장');
  const h2=harness({articles:[{...art,body_ko:'공용 번역'}],env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,map:[{old_id:POST_OTHER,workspace_id:WS,article_id:ART_A}]});
  assert.equal((await (await h2.user('translate',{id:POST_OTHER})).json()).status,'stored');
  assert.equal(h2.calls.google.length,0);assert.equal(h2.calls.ai.length,0);assert.equal(h2.db.app_news_days.length,0,'하루 한도 안 씀');
  assert.equal(h2.db.app_outside_articles[0].body_ko,'공용 번역');
});

test('E1b 소스: outside-feed는 작업공간별 옛 표·옛 id 지도·텔레그램 소식·방·가족·통화 표를 읽거나 쓰지 않고, 사람별 표시·읽음·자세히·반응 새 표에도 쓰지 않는다', () => {
  const src=readFileSync(new URL('../../supabase/functions/outside-feed/handler.ts',import.meta.url),'utf8').replace(/\/\/.*$/gm,'');
  assert.doesNotMatch(src,/app_feed_items|app_feed_rooms|app_feed_days|app_family|app_tg_|app_call/,'사용자 텔레그램·통화 표 없음');
  assert.doesNotMatch(src,/app_outside_(article_marks|reads|now_details|now_signals)/,'사람별 새 표 직접 쓰기 없음');
  assert.doesNotMatch(src,/app_outside_posts|app_outside_sentences|app_feed_bodies|app_outside_id_map|app_news_items|app_news_id_map/,'작업공간별 옛 표·옛 id 지도 없음(요청 #3646)');
  assert.match(src,/app_outside_articles/);assert.match(src,/app_outside_article_bodies/);assert.match(src,/app_outside_article_sentences/);
});

test('E1b run_plan: 2년 지난 국내 공용 글도 문장을 지우고 has_body=false(제목·요약은 남김)', async () => {
  const h=harness({sources:[{workspace_id:WS,source_key:'kctu'}],
    articles:[{id:ART_A,source_key:'kctu',kind:'statement',lang:'ko',title:'옛 공용 글',url:'https://nodong.org/statement/1',published_at:'2023-01-01T00:00:00Z',fetched_at:'2023-01-01T00:00:00Z',summary_ko:'요약',has_body:true,key_sentences:[]}],
    sentences:[{article_id:ART_A,idx:0,text:'옛 문장.'}]});
  assert.equal((await h.cron('run_plan')).status,200);
  assert.equal(h.db.app_outside_article_sentences.length,0);
  assert.deepEqual([h.db.app_outside_articles[0].has_body,h.db.app_outside_articles[0].summary_ko],[false,'요약']);
});

// ---- NEWS-모두에게열기 E3: [번역]은 공용 글 id로, 글마다 1번, 막힌 사람은 못 읽음 ---------------------------------------

test('E3 translate: 공용 id로 번역, 공용 글에 1번 저장·두 번째 사람은 저장본(엔진·하루 횟수 0)', async () => {
  const art={id:ART_A,source_key:'jacobin',kind:'article',lang:'en',title:'Synthetic strike wave',title_ko:null,url:enPost.url,has_body:false,key_sentences:[],body_ko:null};
  const bodies=[{article_id:ART_A,state:'ok',blocks:enBody.blocks}];
  const h=harness({env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,articles:[art],bodies});
  const r=await h.user('translate',{id:ART_A});const j=await r.json();
  assert.equal(r.status,200,JSON.stringify(j));assert.equal(j.status,'translated');
  assert.equal(h.calls.google.length,1);assert.equal(h.db.app_news_days[0].workspace_id,WS,'하루 한도는 누른 사람 작업공간');
  assert.equal(h.db.app_outside_articles[0].body_ko,'번역 First line.\n번역 Head\n번역 Quoted.\n번역 Last line.');
  assert.ok(h.calls.rest.some(c=>/^PATCH app_outside_articles\?id=eq\.[^&]+&lang=eq\.en&body_ko=is\.null/.test(c)),'이미 있는 번역은 덮지 않음');
  assert.ok(!h.calls.rest.some(c=>/^POST app_outside_articles/.test(c)),'화면 입구는 공용 글을 만들지 않음');
  // 두 번째 사람(다른 작업공간): 저장본.
  const h2=harness({newsWs:WS2,members:[{user_id:USER,workspace_id:WS2,role:'owner'}],env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,articles:[{...h.db.app_outside_articles[0]}],bodies});
  assert.equal((await (await h2.user('translate',{id:ART_A})).json()).status,'stored');
  assert.equal(h2.calls.google.length+h2.calls.ai.length,0);assert.equal(h2.db.app_news_days.length,0);
});

test('E3 translate 거절: 차단 명단 사람·owner 아닌 사람·없는 id는 공용 글을 못 읽음(엔진·쓰기 0), 남의 작업공간 옛 id는 바꿔 주지 않음', async () => {
  const art={id:ART_A,source_key:'jacobin',kind:'article',lang:'en',title:'Synthetic strike wave',url:enPost.url,has_body:false,key_sentences:[],body_ko:null};
  const bodies=[{article_id:ART_A,state:'ok',blocks:enBody.blocks}];
  const code=async(r)=>[r.status,(await r.json()).error];
  const blocked=harness({env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,articles:[art],bodies,blocked:true});
  assert.deepEqual(await code(await blocked.user('translate',{id:ART_A})),[404,'NOT_FOUND']);
  assert.deepEqual(await code(await blocked.user('translate',{id:'e0000000-0000-4000-8000-000000000099'})),[404,'NOT_FOUND']);
  assert.equal(blocked.calls.google.length+blocked.calls.ai.length,0);
  assert.ok(!blocked.calls.rest.some(c=>/^(PATCH|POST|DELETE) /.test(c)&&!c.startsWith('POST rpc/')),'쓰기 없음');
  const stranger=harness({members:[],articles:[art],bodies});assert.deepEqual(await code(await stranger.user('translate',{id:ART_A})),[403,'FORBIDDEN']);
  // 남의 작업공간 옛 id는 지도 함수가 자기 작업공간 것만 바꿔 주므로 그 id 그대로 찾고 → 공용 글이 아니라 404. 공용 id로는 번역된다.
  const h=harness({env:{GOOGLE_TRANSLATE_API_KEY:GKEY},ai:trAi,articles:[art],bodies,map:[{old_id:POST_OTHER,workspace_id:WS2,article_id:ART_A}]});
  assert.deepEqual(await code(await h.user('translate',{id:POST_OTHER})),[404,'NOT_FOUND']);
  assert.equal(h.db.app_outside_articles[0].body_ko,null,'남의 옛 id로는 아무것도 고치지 않음');
  assert.equal((await (await h.user('translate',{id:ART_A})).json()).status,'translated');
});

// NEWS-운영자만(S63-03, 사용자 11/16): [사회운동] 수집·화면 입구도 운영자 기능 키 'outside' 작업공간만. 화면 숨김만으로 끝내지 않는다.
test("NEWS-운영자만: 'outside' 키가 없는 작업공간의 화면 입구는 읽기·AI·저장 없이 403, 키가 아무 곳에도 없으면 예약 수집도 하지 않음", async () => {
  for(const newsWs of [WS2,null]){
    const h=harness({newsWs,sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites()});
    for(const [action,body] of [['catalog',{}],['expand',{query:'인력 감축'}],['read_now',{source:'kctu'}],['translate',{id:'c1000000-0000-4000-8000-000000000009'}]]){
      const r=await h.user(action,body);assert.equal(r.status,403,`${action} ${newsWs}`);assert.match(JSON.stringify(await r.json()),/FEATURE_OFF/);
    }
    assert.equal(h.calls.site.length+h.calls.ai.length+h.calls.google.length,0,'바깥 요청·AI 없음');
    assert.ok(!h.calls.rest.some(c=>/^(POST|PATCH|DELETE) /.test(c)),'쓰기 없음');
  }
  const off=harness({newsWs:null,sources:[{workspace_id:WS,source_key:'kctu'}],sites:kctuSites()});
  assert.deepEqual((await (await off.cron('run_plan')).json()).sources,[]);
  const run=await (await off.cron('run',{source:'kctu'})).json();
  assert.equal(run.status,'no_workspace');assert.equal(off.calls.site.length+off.calls.ai.length,0);
  assert.equal(off.db.app_outside_sources.length,1,'켬 줄은 지우지 않음');
});

// V91-TT1(사용자 12/08 "제목 부터 한국어로 번역해서 보여줘야 호기심이 감"): 외국 단체 글의 빈 한국어 제목은 예약 수집 때 Google 한 요청으로 채운다.
test('V91-TT1 run (foreign): 빈 한국어 제목을 Google 한 요청으로 채움 — 있는 제목은 그대로, 실패·열쇠 없음이면 아무것도 안 씀', async () => {
  const at=new Date(NOW-86400000).toISOString(),old=new Date(NOW-40*86400000).toISOString();
  const art=(n,extra={})=>({id:`e0000000-0000-4000-8000-00000000009${n}`,source_key:'jacobin',kind:'article',lang:'en',title:`Synthetic headline ${n}`,title_ko:null,url:`https://jacobin.com/2026/10/synthetic-${n}`,published_at:at,fetched_at:at,summary_ko:null,key_sentences:[],has_body:false,body_ko:null,...extra});
  const articles=[art(1),art(2),art(3,{title_ko:'이미 있는 제목'}),art(4,{fetched_at:old,published_at:old})];
  const sites={'https://jacobin.com/rss':FX('jacobin.xml'),'https://jacobin.com/2026/10/fictional-strike-wave':FX('article-en.html')};
  const GK='synthetic_google_key_0123456789abcdef';
  const h=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites,env:{GOOGLE_TRANSLATE_API_KEY:GK},articles});
  const out=await (await h.cron('run',{source:'jacobin'})).json();
  assert.equal(out.titled,2,JSON.stringify(out));
  assert.equal(h.calls.google.length,1,'제목 묶음은 Google 한 요청');
  assert.deepEqual(h.calls.google[0].body.q,['Synthetic headline 1','Synthetic headline 2']);
  assert.equal(h.calls.google[0].headers['x-goog-api-key'],GK);
  const by=id=>h.db.app_outside_articles.find(r=>r.id===id);
  assert.equal(by(articles[0].id).title_ko,'번역 Synthetic headline 1');assert.equal(by(articles[1].id).title_ko,'번역 Synthetic headline 2');
  assert.equal(by(articles[2].id).title_ko,'이미 있는 제목','있는 한국어 제목은 덮지 않음');
  assert.equal(by(articles[3].id).title_ko,null,'TITLE_FILL_DAYS일보다 오래된 글은 고르지 않음');
  assert.ok(!h.calls.rest.some(c=>/app_outside_posts/.test(c)),'옛 표에는 같이 쓰지 않는다(요청 0)');
  assert.ok(!JSON.stringify(h.calls.logs).includes(GK),'로그에 열쇠 없음');
  // Google 실패 → 아무것도 안 씀(다음 수집 때 다시). 열쇠 없음 → Google을 부르지 않음.
  const bad=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites,env:{GOOGLE_TRANSLATE_API_KEY:GK},google:()=>respond({error:{code:500}},500),articles:[art(1)]});
  const o2=await (await bad.cron('run',{source:'jacobin'})).json();
  assert.equal(o2.titled,undefined);assert.equal(bad.db.app_outside_articles.find(r=>r.id===articles[0].id).title_ko,null);
  const none=harness({sources:[{workspace_id:WS,source_key:'jacobin'}],sites,articles:[art(1)]});
  await none.cron('run',{source:'jacobin'});
  assert.equal(none.calls.google.length,0);assert.equal(none.db.app_outside_articles.find(r=>r.id===articles[0].id).title_ko,null);
});
