import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {prepareMigration} from '../../scripts/ops/db-migration-plan.mjs';

// 요청 5543번: 노트 링크에 주인이 켜 둔 형광펜·댓글만 받는 화면에 실린다. 실제 처리 코드(handler.ts) + 합성 자료.
// 켰는지는 서버(DB 함수 app_note_share_marks — 짝 표에 저장된 값)만 정한다. 받는 쪽이 보낸 값은 아무것도 넓히지 못한다.
const {createShareReadHandler,cleanMarks,blocksText}=await import('../../supabase/functions/share-page-read/handler.ts');
const URL_='https://example.supabase.co/functions/v1/share-page-read';
const ORIGIN='https://share.bokdoong.com';
const P={off:'40000000-0000-4000-8000-000000000001',pens:'40000000-0000-4000-8000-000000000002',both:'40000000-0000-4000-8000-000000000003',
 trashed:'40000000-0000-4000-8000-000000000004',stopped:'40000000-0000-4000-8000-000000000005',closed:'40000000-0000-4000-8000-000000000006'};
const N={a:'41000000-0000-4000-8000-000000000001',trashed:'41000000-0000-4000-8000-000000000002',other:'41000000-0000-4000-8000-000000000009'};
const REC='42000000-0000-4000-8000-000000000001';
const tok=Object.fromEntries(Object.keys(P).map((k,i)=>[k,(i+1).toString(16).padStart(2,'0').repeat(32)]));
const h=t=>createHash('sha256').update(Buffer.from(t,'hex')).digest('hex');
const doc=content=>({v:'ed1',doc:{type:'doc',content}});
const p=text=>({type:'paragraph',content:[{type:'text',text}]});
const NOTE_DOC=doc([p('첫 문단은 공개되는 글이다.'),{type:'record_embed',attrs:{kind:'report',id:REC,title:'숨은 기록 제목'}},p('둘째 문단도 공개된다.')]);
// DB 함수가 돌려주는 모양(켠 쪽만 열쇠가 있다). 시험은 함수가 주지 않을 칸(id·작업공간·종류)이 섞여 와도 밖으로 나가지 않는지도 본다.
const PENS=[{quote:'공개되는 글',prefix:'첫 문단은 ',suffix:'이다.',color:'deep_blue',id:'x1',workspace_id:'w1'},
 {quote:'숨은 기록 제목',prefix:'',suffix:'',color:'pink'},{quote:'둘째 문단',prefix:'숨은 기록 제목',suffix:'도 공개',color:'없는색'}];
const MEMOS=[{body:'자리 있는 댓글',quote:'둘째 문단도',kind:'question',id:'m1',target_title:'노트 제목 사본'},
 {body:'숨은 글에 단 댓글',quote:'숨은 기록 제목'},{body:'글 전체 댓글\n둘째 줄',quote:null},
 {body:'기록 주소 https://bokdoong.com/work/app/?view=updates&rec=report.'+REC+' 를 본다',quote:null},{body:'   ',quote:null}];
function harness({marksFail=false}={}){
 const links=new Map(Object.entries(P).map(([k,id])=>[h(tok[k]),{page_id:id,token_hash:h(tok[k]),expires_at:null,disabled_at:k==='closed'?'2026-12-01T00:00:00Z':null}]));
 const pages=new Map(Object.values(P).map(id=>[id,{id,title:'제목 사본',blocks:[],status:id===P.stopped?'draft':'published'}]));
 const pairs=new Map([[P.off,N.a],[P.pens,N.a],[P.both,N.a],[P.trashed,N.trashed],[P.stopped,N.a],[P.closed,N.a]]);
 const notes=new Map([[N.a,{id:N.a,kind:'note',title:'회의 정리',raw_text:'',doc:NOTE_DOC,deleted_at:null,archived_at:null}],
  [N.trashed,{id:N.trashed,kind:'note',title:'지운 노트',raw_text:'',doc:NOTE_DOC,deleted_at:'2026-12-01T00:00:00Z',archived_at:null}]]);
 const stored=new Map([[P.off,null],[P.pens,{highlights:PENS}],[P.both,{highlights:PENS,comments:MEMOS}],[P.trashed,{highlights:PENS,comments:MEMOS}]]);
 const calls={marks:[]},logs=[];
 const handler=createShareReadHandler({
  async linkByHash(x){return links.get(x)??null;},
  async pageById(id){return pages.get(id)??null;},
  async noteForPage(id){return pairs.has(id)?{note_id:pairs.get(id)}:null;},
  async noteById(id){return notes.get(id)??null;},
  async noteMarks(id){calls.marks.push(id);if(marksFail)throw new Error('function does not exist: '+JSON.stringify(MEMOS));return stored.get(id)??null;},
 },{log:c=>logs.push(c)});
 return {handler,calls,logs};
}
const post=(handler,body)=>handler(new Request(URL_,{method:'POST',headers:{Origin:ORIGIN,'Content-Type':'application/json'},body:JSON.stringify(body)}));

test('꺼짐: 응답에 표시 열쇠가 없다(개수·있음도 없음) — 켜기 전 링크는 지금과 같은 모양',async()=>{
 const {handler,calls}=harness();
 const r=await post(handler,{token:tok.off});
 assert.equal(r.status,200);
 const body=await r.json();
 assert.deepEqual(Object.keys(body),['ok','page']);
 assert.doesNotMatch(JSON.stringify(body),/marks|highlights|comments/);
 assert.deepEqual(calls.marks,[P.off],'그 링크의 페이지로만 묻는다');
});

test('형광펜만 켬: 자리 실마리와 색만. 공개 글에 없는 글(넣은 기록 제목)에 칠한 것은 빠지고, 앞뒤 글도 공개 글자로 다시 만든다',async()=>{
 const {handler}=harness();
 const body=await (await post(handler,{token:tok.pens})).json();
 assert.deepEqual(Object.keys(body.marks),['highlights']);
 assert.deepEqual(body.marks.highlights,[
  {q:'공개되는글',p:'첫문단은',s:'이다.둘째문단도공개된다.',c:'deep_blue'},
  {q:'둘째문단',p:'첫문단은공개되는글이다.',s:'도공개된다.',c:'yellow'}]);
 assert.doesNotMatch(JSON.stringify(body),/숨은|x1|w1|workspace|없는색/);
});

test('밑줄(요청 5559번): 밑줄 줄에만 k가 붙고, 모르는 모양은 칠하기로 — 모양 값 원문은 나가지 않는다',()=>{
 const blocks=[{type:'doc',doc:doc([p('가나다 라마바')])}];
 const out=cleanMarks({highlights:[{quote:'나다',color:'blue',style:'underline'},{quote:'라마',color:'pink',style:'<b>'},{quote:'가',color:'green'}]},blocks).highlights;
 assert.deepEqual(out.map(h=>[h.q,h.c,h.k]),[['나다','blue','u'],['라마','pink',undefined],['가','green',undefined]]);
 assert.deepEqual(Object.keys(out[1]),['q','p','s','c']);
});

test('둘 다 켬: 댓글은 글과 자리 실마리만 — 종류·번호·제목 사본 없음, 숨은 글의 인용은 빠지고, 앱 안 기록 주소는 노트 글과 같은 규칙으로 걸러진다',async()=>{
 const {handler}=harness();
 const body=await (await post(handler,{token:tok.both})).json();
 assert.deepEqual(Object.keys(body.marks),['highlights','comments']);
 assert.equal(body.marks.comments.length,4,'빈 댓글은 빠진다');
 assert.deepEqual(body.marks.comments[0],{body:'자리 있는 댓글',q:'둘째문단도'});
 assert.deepEqual(body.marks.comments[1],{body:'숨은 글에 단 댓글'},'공개 글에 없는 인용은 나가지 않는다');
 assert.deepEqual(body.marks.comments[2],{body:'글 전체 댓글\n둘째 줄'});
 const text=JSON.stringify(body);
 assert.doesNotMatch(text,/숨은 기록 제목|question|m1|노트 제목 사본|target_|kind/);
 assert.ok(!text.includes(REC)&&!text.includes('rec='),'기록 주소·번호가 댓글에 실려 나가지 않는다');
});

test('받는 쪽이 값을 우겨 넣어도 넓어지지 않는다: 모르는 열쇠는 400이고 표시를 묻지도 않는다',async()=>{
 const {handler,calls}=harness();
 for(const extra of [{marks:true},{highlights:true},{comments:true},{share_comments:true},{head:true,marks:true}]){
  const r=await post(handler,{token:tok.off,...extra});
  assert.equal(r.status,400);
 }
 assert.deepEqual(calls.marks,[]);
});

test('제목·미리보기·그림 요청에는 표시가 없고 묻지도 않는다(링크 미리보기 카드에 댓글이 실리지 않는다)',async()=>{
 const {handler,calls}=harness();
 for(const mode of ['head','preview']){
  const r=await post(handler,{token:tok.both,[mode]:true});
  assert.equal(r.status,200);
  const text=JSON.stringify(await r.json());
  assert.doesNotMatch(text,/marks|댓글|comments|highlights/);
 }
 assert.equal((await post(handler,{token:tok.both,image:true})).status,404);
 assert.deepEqual(calls.marks,[]);
});

test('지운 노트·멈춘 링크·꺼진 링크·없는 링크: 지금과 같은 404이고 표시를 묻지 않는다',async()=>{
 const {handler,calls}=harness();
 for(const t of [tok.trashed,tok.stopped,tok.closed,'f'.repeat(64)]){
  const r=await post(handler,{token:t});
  assert.equal(r.status,404);
  assert.deepEqual(await r.json(),{error:'not_found'});
 }
 assert.deepEqual(calls.marks,[]);
});

test('표시 읽기가 실패해도(옛 DB·일시 오류) 글은 그대로 보이고, 로그에는 고정 글자만 남는다',async()=>{
 const {handler,logs}=harness({marksFail:true});
 const r=await post(handler,{token:tok.both});
 assert.equal(r.status,200);
 assert.deepEqual(Object.keys(await r.json()),['ok','page']);
 assert.deepEqual(logs,['share_page_marks_unavailable']);
});

test('표시 읽기 길이 없는 배포(옛 Edge 구성)에서도 노트 글 읽기는 그대로다',async()=>{
 const links=new Map([[h(tok.both),{page_id:P.both,token_hash:h(tok.both),expires_at:null,disabled_at:null}]]);
 const handler=createShareReadHandler({async linkByHash(x){return links.get(x)??null;},async pageById(id){return {id,title:'t',blocks:[],status:'published'};},
  async noteForPage(){return {note_id:N.a};},async noteById(id){return {id,kind:'note',title:'회의 정리',raw_text:'',doc:NOTE_DOC,deleted_at:null,archived_at:null};}},{log:()=>{}});
 assert.deepEqual(Object.keys(await (await post(handler,{token:tok.both})).json()),['ok','page']);
});

test('cleanMarks: 모양이 틀린 값은 버리고, 켜지 않은 쪽은 열쇠가 없다',()=>{
 const blocks=[{type:'doc',doc:doc([p('가나다 라마바')])}];
 assert.equal(blocksText(blocks),'가나다 라마바');
 assert.equal(cleanMarks(null,blocks),null);
 assert.equal(cleanMarks([],blocks),null);
 assert.equal(cleanMarks({},blocks),null);
 assert.equal(cleanMarks({highlights:'x',comments:7},blocks),null);
 assert.deepEqual(cleanMarks({highlights:[null,7,{quote:''},{quote:'없는 글'},{quote:'나다 라'}]},blocks),{highlights:[{q:'나다라',p:'가',s:'마바',c:'yellow'}]});
 assert.deepEqual(cleanMarks({comments:[]},blocks),{comments:[]},'켰지만 하나도 없으면 빈 목록');
 const long={comments:[{body:'가'.repeat(5000)}]};
 assert.equal(cleanMarks(long,blocks).comments[0].body.length,4000);
});

test('DB: 승인 한 번 흐름(확장 규칙)을 지나고, 켬 칸 둘은 주인만 고치며, 표시는 service_role만 실행하는 함수로만 읽는다',()=>{
 assert.equal(prepareMigration({mode:'apply',version:'20270204000000',runId:'1',root:process.cwd()}).rules,'expanded');
 const sql=readFileSync(new URL('../../supabase/migrations/20270204000000_note_share_marks.sql',import.meta.url),'utf8');
 const body=sql.replace(/^\s*--.*$/gm,'');
 assert.match(body,/add column share_highlights boolean not null default false;/);
 assert.match(body,/add column share_comments boolean not null default false;/);
 assert.deepEqual(body.match(/^grant .*$/gm),['grant update (share_highlights, share_comments) on table public.app_note_share_pages to authenticated;',
  'grant execute on function public.app_note_share_marks(uuid) to service_role;']);
 assert.match(body,/revoke all on function public\.app_note_share_marks\(uuid\) from public, anon, authenticated, service_role;/);
 assert.match(body,/security definer\s+set search_path = ''/);
 assert.doesNotMatch(body,/to anon|to public\b|create policy|drop policy|disable row level/i);
 // 함수: 저장된 켬 값·같은 작업공간·살아 있는 노트·게시 중 페이지·그 노트 것만, 보일 칸만.
 const fn=body.slice(body.indexOf('create function'),body.indexOf('revoke all on function'));
 assert.match(fn,/case when sp\.share_highlights then/);
 assert.match(fn,/case when sp\.share_comments then/);
 assert.match(fn,/where sp\.page_id = p_page and \(sp\.share_highlights or sp\.share_comments\)/);
 assert.match(fn,/x\.workspace_id = sp\.workspace_id and x\.source_type = 'note' and x\.source_id = sp\.note_id and x\.source_part is null/);
 assert.match(fn,/y\.workspace_id = sp\.workspace_id and y\.target_type = 'note' and y\.target_id = sp\.note_id/);
 assert.match(fn,/n\.workspace_id = sp\.workspace_id and n\.kind = 'note' and n\.deleted_at is null and n\.archived_at is null/);
 assert.match(fn,/p\.workspace_id = sp\.workspace_id and p\.status = 'published' and p\.deleted_at is null/);
 const built=[...fn.matchAll(/'([a-z]+)', /g)].map(m=>m[1]);
 assert.deepEqual(built.sort(),['body','color','comments','highlights','prefix','quote','quote','suffix'].sort(),'돌려주는 칸은 이것뿐');
 assert.doesNotMatch(fn,/target_title|\bkind\b(?! = 'note')|user_id|updated_at|\bmemo\b|source_title|source_url/);
 for(const k of ['precheck','snapshot','postcheck','rollback']) assert.ok(readFileSync(new URL(`../../docs/20270204000000_note_share_marks.${k}.sql`,import.meta.url),'utf8').length>100);
 const index=readFileSync(new URL('../../supabase/functions/share-page-read/index.ts',import.meta.url),'utf8');
 assert.match(index,/admin\.rpc\("app_note_share_marks", \{ p_page: pageId \}\)/);
 assert.doesNotMatch(index,/from\("app_memos"\)|from\("app_news_highlights"\)|share_highlights|share_comments/);
});

test('Edge 사본(_shared/text-highlights-model.mjs)의 머리말 아래가 앱 파일과 같다',()=>{
 const app=readFileSync('app/text-highlights-model.mjs','utf8'),edge=readFileSync('supabase/functions/_shared/text-highlights-model.mjs','utf8');
 assert.equal(edge.split('\n').slice(2).join('\n'),app);
});
