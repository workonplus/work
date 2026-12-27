import test from 'node:test';
import assert from 'node:assert/strict';
import {store,reader,read,KEYS,IDS} from './blog-read-harness.mjs';
// V91-BL1 ②(#3786): 블로그 읽기 속도. DB에 묻는 일을 '차례로 기다리는 횟수(라운드)'로 센다 — 같은 라운드에 시작한 질의는 함께 돈다.
// 글 한 편 = 요청 1번에 화면 전체(머리·게시판 목록·이 게시판 글 목록·본문·사진 주소). 목록은 글 사본(blocks)을 읽지 않고, 사진 주소는 한 번에 받는다.
const {createShareReadHandler}=await import('../../supabase/functions/share-page-read/handler.ts');

function rounds(base){
 let queue=[],count=0;
 const wrap=obj=>Object.fromEntries(Object.entries(obj).map(([k,f])=>[k,typeof f!=='function'?f:(...a)=>new Promise((res,rej)=>queue.push(()=>Promise.resolve().then(()=>f(...a)).then(res,rej)))]));
 const r={...base,blog:wrap(base.blog)};
 const drive=async p=>{let done=false;p.then(()=>{done=true;},()=>{done=true;});
  while(!done){await new Promise(x=>setImmediate(x));if(queue.length){count++;const q=queue;queue=[];q.forEach(f=>f());}}
  return p;};
 return {reader:r,drive,count:()=>count};
}
const fast=s=>{const r=reader(s);
 r.blog.pageHeadsByIds=async ids=>{s.calls.push(['pageHeadsByIds',ids]);return s.pages.filter(p=>ids.includes(p.id)).map(({id,title,status})=>({id,title,status}));};
 r.blog.signMediaMany=async(paths,sec)=>{s.calls.push(['signMediaMany',[paths,sec]]);return new Map(paths.map(p=>[p,'https://example.supabase.co/storage/v1/object/sign/'+p+'?token=x']));};
 return r;};
async function measure(body,make=fast){
 const s=store(),m=rounds(make(s)),h=createShareReadHandler(m.reader,{log:()=>{}});
 const r=await m.drive(read(h,body));
 return {status:r.status,json:JSON.parse(r.text),rounds:m.count(),calls:s.calls};
}

test('글 한 편: 요청 1번으로 화면 전체, DB 라운드 6 이하', async()=>{
 const m=await measure({blog:'post',post:KEYS.postA});
 assert.equal(m.status,200);
 assert.ok(m.rounds<=6,`rounds ${m.rounds}`);
 assert.equal(m.json.blog.title,'가상 블로그');assert.equal(m.json.blog.intro,'한 줄 소개');
 assert.deepEqual(m.json.boards.map(b=>[b.key,b.count]),[[KEYS.boardA,2],[KEYS.boardB,0]]);
 assert.deepEqual(m.json.list.posts.map(p=>p.key),[KEYS.postB,KEYS.postA]);assert.equal(m.json.list.more,false);
 assert.deepEqual(Object.keys(m.json.media),[IDS.mediaA]);
});
test('첫 화면·게시판: DB 라운드 5 이하, 게시판 응답에도 게시판 목록(글 수)', async()=>{
 const home=await measure({blog:'home'});assert.equal(home.status,200);assert.ok(home.rounds<=5,`home ${home.rounds}`);
 const board=await measure({blog:'board',board:KEYS.boardA});assert.equal(board.status,200);assert.ok(board.rounds<=5,`board ${board.rounds}`);
 assert.deepEqual(board.json.boards.map(b=>[b.key,b.count]),[[KEYS.boardA,2],[KEYS.boardB,0]]);
 assert.equal(board.json.blog.intro,'한 줄 소개');
});
test('목록은 글 사본(blocks)을 읽지 않는다: 본문을 읽는 것은 그 글 페이지 하나뿐', async()=>{
 for(const body of [{blog:'home'},{blog:'board',board:KEYS.boardA}]){
  const m=await measure(body);
  assert.ok(!m.calls.some(c=>c[0]==='pagesByIds'),JSON.stringify(body));
  assert.ok(!JSON.stringify(m.json).includes('공개 본문'));
 }
 const m=await measure({blog:'post',post:KEYS.postA});
 assert.deepEqual(m.calls.filter(c=>c[0]==='pagesByIds').map(c=>c[1]),[[IDS.pageA]]);
});
test('사진 주소는 한 번에(signMediaMany), 그 글 페이지 소속 사진만', async()=>{
 const m=await measure({blog:'post',post:KEYS.postA});
 assert.deepEqual(m.calls.filter(c=>c[0]==='signMediaMany').map(c=>c[1]),[[['share/a.jpg'],300]]);
 assert.ok(!m.calls.some(c=>c[0]==='signMedia'));
});
test('내린 글·휴지통 노트 글·남의 글은 목록을 함께 준비해도 같은 404', async()=>{
 for(const post of [KEYS.postDraft,KEYS.postTrash,KEYS.postOther,'0123456789']){
  const m=await measure({blog:'post',post});assert.equal(m.status,404,post);assert.deepEqual(m.json,{error:'not_found'});
 }
});
test('key 찾기가 실패하고 작업공간이 없으면 같은 404, 처리 안 된 실패를 남기지 않음', async()=>{
 const s=store();s.allow=[];const r=reader(s);r.blog.postByKey=async()=>{throw new Error('down');};
 const seen=[];const on=e=>seen.push(e);process.on('unhandledRejection',on);
 try{
  const h=createShareReadHandler(r,{log:()=>{}});
  const out=await read(h,{blog:'post',post:KEYS.postA});assert.equal(out.status,404);
  await new Promise(x=>setTimeout(x,20));assert.deepEqual(seen,[]);
 }finally{process.off('unhandledRejection',on);}
 const s2=store();const r2=reader(s2);r2.blog.postByKey=async()=>{throw new Error('down');};
 const out=await read(createShareReadHandler(r2,{log:()=>{}}),{blog:'post',post:KEYS.postA});assert.equal(out.status,503);
});
