import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {store,reader,read,KEYS,IDS} from './blog-read-harness.mjs';
// BLP2(요청 3982): 한 글에 사진이 아주 많아도(120장) 링크·블로그 받는 서버가 모두 서명한다. 묶음(SIGN_BATCH장)마다 기록 한 번·서명 한 번.
// 실제 share-page-read 처리 코드 위에서 합성 자료로만 돈다(운영 연결 없음).
const {createShareReadHandler,sharePhotoIds,MAX_MEDIA}=await import('../../supabase/functions/share-page-read/handler.ts');
const {signPhotos,SIGN_BATCH}=await import('../../supabase/functions/share-page-read/blog.ts');
const {PUBLISH_PHOTO_MAX}=await import('../../app/ed-schema.mjs');
const {MIRROR_MAX}=await import('../../app/note-publish-model.mjs');

const PAGE='30000000-0000-4000-8000-000000000001',OTHER='30000000-0000-4000-8000-000000000002';
const MID=n=>'53000000-0000-4000-8000-'+String(n).padStart(12,'0');
const N=120;
// 한 줄 사진(3장씩)·표·접기 안 사진이 섞인 120장 글.
function manyDoc(n=N){
 const img=i=>({type:'image',attrs:{src:'share:'+MID(i)}});
 const content=[{type:'paragraph',content:[{type:'text',text:'사진 많은 글'}]}];
 let i=1;
 while(i<=n-2){const row=[];for(let k=0;k<3&&i<=n-2;k++)row.push(img(i++));content.push(row.length>1?{type:'photo_row',content:row}:row[0]);}
 content.push({type:'table',content:[{type:'table_row',content:[{type:'table_cell',content:[img(i++)]}]}]});
 content.push({type:'toggle',content:[{type:'paragraph'},img(i++)]});
 return [{type:'doc',doc:{v:'ed1',doc:{type:'doc',content}}}];
}
const rowsFor=(pageId,n=N)=>Array.from({length:n},(_,k)=>({id:MID(k+1),page_id:pageId,storage_path:`${pageId}/${MID(k+1)}.jpg`}));
const fakeSigner=(rows,calls)=>({
 async mediaForPage(pageId,ids){calls.push(['mediaForPage',ids.length]);return rows.filter(r=>r.page_id===pageId&&ids.includes(r.id)).map(({id,storage_path})=>({id,storage_path}));},
 async signMediaMany(paths,sec){calls.push(['signMediaMany',paths.length,sec]);return new Map(paths.map(p=>[p,'https://example.supabase.co/storage/v1/object/sign/'+p+'?token=x']));},
 async signMedia(){calls.push(['signMedia']);return null;},
});

test('한도는 한 값: 화면 사본 한도(MIRROR_MAX) = 서버 서명 한도(MAX_MEDIA) = ed-schema PUBLISH_PHOTO_MAX(500), 서버 복사본도 같은 값', async()=>{
 assert.equal(PUBLISH_PHOTO_MAX,500);
 assert.equal(MIRROR_MAX,PUBLISH_PHOTO_MAX);
 assert.equal(MAX_MEDIA,PUBLISH_PHOTO_MAX);
 const edge=await import('../../supabase/functions/_shared/ed-schema.mjs');
 assert.equal(edge.PUBLISH_PHOTO_MAX,PUBLISH_PHOTO_MAX);
 assert.equal(SIGN_BATCH,100);
});

test('sharePhotoIds: 120장(한 줄·표·접기 안 포함)을 차례대로 모두, 한도(500)를 넘으면 500장까지', ()=>{
 const ids=sharePhotoIds(manyDoc());
 assert.equal(ids.length,N);
 assert.equal(ids[0],MID(1));assert.equal(ids.at(-1),MID(N));
 assert.equal(sharePhotoIds(manyDoc(520)).length,500);
});

test('signPhotos 120장: 100장·20장 두 묶음, 묶음마다 기록 한 번·서명 한 번, 이 페이지 소속만', async()=>{
 const calls=[];const rows=[...rowsFor(PAGE),...rowsFor(OTHER,3).map(r=>({...r,id:MID(900+Number(r.id.slice(-3)))}))];
 const ids=[...sharePhotoIds(manyDoc()),MID(901)];
 const media=await signPhotos(fakeSigner(rows,calls),PAGE,ids,300);
 assert.equal(Object.keys(media).length,N);
 assert.ok(!Object.hasOwn(media,MID(901)),'다른 페이지 사진은 서명하지 않는다');
 assert.deepEqual(calls.filter(c=>c[0]==='mediaForPage').map(c=>c[1]),[100,21]);
 assert.deepEqual(calls.filter(c=>c[0]==='signMediaMany').map(c=>c[1]),[100,20]);
 assert.ok(!calls.some(c=>c[0]==='signMedia'),'한 장씩 서명하지 않는다');
});

test('signPhotos: 묶음 하나라도 실패하면 던진다(부르는 쪽이 사진만 비움)', async()=>{
 const calls=[];const s=fakeSigner(rowsFor(PAGE),calls);let n=0;
 s.signMediaMany=async paths=>{if(++n===2)throw new Error('sign failed');return new Map(paths.map(p=>[p,'u']));};
 await assert.rejects(signPhotos(s,PAGE,sharePhotoIds(manyDoc()),300));
});

test('링크 길: 120장 글은 사진 주소 120개를 한 응답에, 서명은 묶음 두 번', async()=>{
 const T='a1'.repeat(32),hash=createHash('sha256').update(Buffer.from(T,'hex')).digest('hex');
 const calls=[];
 const handler=createShareReadHandler({
  async linkByHash(x){return x===hash?{page_id:PAGE,token_hash:hash,expires_at:null,disabled_at:null}:null;},
  async pageById(id){return id===PAGE?{id:PAGE,title:'사진 많은 글',blocks:manyDoc(),status:'published'}:null;},
  ...fakeSigner(rowsFor(PAGE),calls),
 },{log:()=>{}});
 const r=await handler(new Request('https://example.supabase.co/functions/v1/share-page-read',{method:'POST',
  headers:{Origin:'https://share.workonplus.com','Content-Type':'application/json'},body:JSON.stringify({token:T})}));
 assert.equal(r.status,200);
 const json=await r.json();
 assert.equal(Object.keys(json.media).length,N);
 assert.ok(sharePhotoIds(json.page.blocks).every(id=>typeof json.media[id]==='string'));
 assert.deepEqual(calls.filter(c=>c[0]==='signMediaMany').map(c=>c[1]),[100,20]);
});

test('블로그 길: 120장 글은 사진 주소 120개, 서명은 묶음 두 번', async()=>{
 const s=store();
 s.pages.find(p=>p.id===IDS.pageA).blocks=manyDoc();
 s.media.push(...rowsFor(IDS.pageA));
 const r=reader(s);
 r.blog.signMediaMany=async(paths,sec)=>{s.calls.push(['signMediaMany',paths.length,sec]);return new Map(paths.map(p=>[p,'https://example.supabase.co/storage/v1/object/sign/'+p+'?token=x']));};
 const res=await read(createShareReadHandler(r,{log:()=>{}}),{blog:'post',post:KEYS.postA});
 assert.equal(res.status,200);
 const json=JSON.parse(res.text);
 assert.equal(Object.keys(json.media).length,N);
 assert.deepEqual(s.calls.filter(c=>c[0]==='signMediaMany').map(c=>c[1]),[100,20]);
});
