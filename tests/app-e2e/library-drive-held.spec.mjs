import {test,expect} from '@playwright/test';
import {bootLibrary,libDoc} from './helpers/library-folder-server.mjs';
import {twoWayWorld,did,LIB} from '../helpers/library-two-way-world.mjs';
// PR #5481 검증에서 남은 세 가지: ① 드라이브 줄 [삭제]에 [되돌리기](K1)·누르는 자리 44px ② 폰에서 그 줄 모양 ③ 드라이브에서 파일이 들어올 때 보던 줄이 제자리.
// 서버는 진짜 자동 등록(library-files/drive-auto.mjs)과 진짜 드라이브 맞추기(library-mirror.mjs)를 가짜 드라이브·가짜 표에 물린 것(helpers/library-two-way-world.mjs). 지어낸 이름만.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',CORS={'access-control-allow-origin':'*'};
const IN=22,OUTSIDE=3,ALL=1+IN+OUTSIDE; // 폴더 하나(안에 22) + 폴더 밖 3 = 26개
const SHOTS=process.env.DRIVE_SHOTS||''; // 있으면 PR에 붙일 사진을 남긴다
const shot=(page,name)=>SHOTS?page.screenshot({path:`${SHOTS}/${name}.png`}):null;
async function open(page,width,{keep=8,height=900,answer=null,two=false,loose=0}={}){
  const w=twoWayWorld();
  w.mkdir('fold','가상 폴더',LIB);w.mkdir('stay','가상 남는 폴더',LIB);
  for(let i=0;i<IN;i++)w.put('in'+i,`가상 안 ${String(i).padStart(2,'0')}.pdf`,did('fold'));
  for(let i=0;i<OUTSIDE;i++)w.put('out'+i,`가상 밖 ${i}.pdf`,LIB);
  for(let i=0;i<keep;i++)w.put('keep'+i,`가상 남는 줄 ${String(i).padStart(2,'0')}.pdf`,did('stay'));
  for(let i=0;i<loose;i++)w.put('loose'+i,`가상 두 칸 줄 ${String(i).padStart(2,'0')}.pdf`,did('stay'));
  w.tick(20*60*1000);await w.settle();
  const T=w.tables,calls=[],asks=[];
  const sync=s=>{
    s.folders=T.app_library_folders.filter(f=>!f.deleted_at).map(f=>({sort_order:1024,created_at:'2026-10-01T00:00:00Z',...f,workspace_id:'workspace-1'}));
    s.items=T.app_library_folder_items.map(i=>({...i,workspace_id:'workspace-1'}));
    s.docs=T.app_documents.filter(d=>!d.deleted_at).map(d=>libDoc(d.id,null,{title:d.title,file_name:d.file_name,file_id:d.file_id,created_at:'2026-10-01T00:00:00Z',...(d.title.includes('새 파일')?{document_date:'2026-12-30',created_at:'2026-12-30T00:00:00Z'}:{})}));
  };
  await page.clock.install();await page.setViewportSize({width,height});
  const boot=await bootLibrary(page,width,{group:'폴더',docs:[],init:{viewPrefs:{library_two:two}},before:async(p,s)=>{
    sync(s);
    await p.route(`${SB}/functions/v1/workspace-drive?action=drive-place`,r=>r.fulfill({headers:CORS,json:{ok:true,place:{folder_id:LIB,url:`https://drive.google.com/drive/folders/${LIB}`,path:['가상','자료실'],pairs:{}}}}));
    await p.route(`${SB}/functions/v1/workspace-drive?action=drive-mirror`,async r=>{const out=await w.mirror();sync(s);await r.fulfill({headers:CORS,json:out});asks.push('mirror')});
    await p.route(`${SB}/functions/v1/library-files`,async r=>{
      let body=null;try{body=r.request().postDataJSON()}catch{/* 파일 보내기 */}
      if(body?.action!=='drive-auto')return r.fallback();
      calls.push(body);w.tick(1000);
      const given=await answer?.({body,w,r});if(given==='handled')return;
      const out=await w.poll(body.trash?{trash:true}:{});sync(s);
      if(given==='lost')return r.fulfill({status:504,headers:CORS,json:{error:'timeout'}});
      return r.fulfill({headers:CORS,json:out});
    });
    // 휴지통 목록·되살리기: 진짜 함수와 같은 모양(20261218100000 app_trash_list).
    await p.route(`${SB}/rest/v1/rpc/app_trash_*`,async r=>{
      const b=r.request().postDataJSON()||{},fn=new URL(r.request().url()).pathname.split('/').pop();
      if(!['document','library_folder'].includes(b.p_kind))return r.fallback();
      if(fn==='app_trash_restore'){const x=await w.app.db.rpc(fn,b);sync(s);return r.fulfill(x.error?{status:400,headers:CORS,json:x.error}:{headers:CORS,json:x.data})}
      return r.fulfill({headers:CORS,json:b.p_kind==='document'
        ?T.app_documents.filter(d=>d.deleted_at).map(d=>({kind:'document',id:d.id,workspace_id:'workspace-1',title:d.title,file_name:d.file_name,has_file:true,deleted_at:d.deleted_at}))
        :T.app_library_folders.filter(f=>f.deleted_at&&f.deleted_root_id===f.id).map(f=>({kind:'library_folder',id:f.id,workspace_id:'workspace-1',name:f.name,parent_id:f.parent_id,deleted_at:f.deleted_at,child_count:0,file_count:T.app_library_folder_items.filter(i=>i.folder_id===f.id).length}))});
    });
  }});
  await expect.poll(()=>calls.length).toBeGreaterThan(0);
  // 들어올 때 한 번 하는 드라이브 맞추기까지 답을 받은 뒤에 시계를 넘긴다 — 답이 오는 중에 60초를 넘기면 앱이 '시간 초과'(드라이브에 못 옮겼어요)로 본다.
  await expect.poll(()=>asks.length).toBeGreaterThan(0);
  for(let i=0;i<5;i++)await page.evaluate(()=>new Promise(done=>{const c=new MessageChannel();c.port1.onmessage=done;c.port2.postMessage(0)}));
  const next=async()=>{const n=calls.length;for(let i=0;i<60&&calls.length===n;i++)await page.clock.runFor(1000);await expect.poll(()=>calls.length).toBeGreaterThan(n)};
  // 드라이브에서 한꺼번에 삭제 → 다음 물음에 '그대로 뒀어요' 줄.
  const wipe=async()=>{w.person(did('fold'),{trashed:true});for(let i=0;i<OUTSIDE;i++)w.person(did('out'+i),{trashed:true});await next();await expect(note(page)).toHaveText(`드라이브에서 삭제한 ${ALL}개는 그대로 뒀어요`)};
  await page.setViewportSize({width,height}); // bootLibrary가 높이를 900으로 되돌린다
  return {...boot,w,T,calls,next,wipe};
}
const line=page=>page.locator('#libraryDriveLine'),note=page=>page.locator('.lu-drive-note'),del=page=>page.locator('[data-lu-drive-trash]'),undo=page=>page.locator('.kptu-undo-notice');
const gone=T=>[T.app_documents.filter(d=>d.deleted_at).length,T.app_library_folders.filter(f=>f.deleted_at).length];
const drives=w=>['fold','in0','in21','out0','out1','out2'].filter(k=>w.inTrash(k));
// 누르는 자리: 글자 가운데에서 가로·세로로 44px 안의 네 귀퉁이를 짚어도 그 단추인가(옆 줄에 덮이지 않음), 보이는 글자는 그대로 작은가.
const target=page=>del(page).evaluate(b=>{
  const text=document.createRange();text.selectNodeContents(b);const t=text.getBoundingClientRect(),x=t.left+t.width/2,hit=(px,py)=>document.elementFromPoint(px,py)===b;
  const run=(dx,dy)=>{let n=0;while(n<80&&hit(x+dx*(n+1),t.top+t.height/2+dy*(n+1)))n++;return n};
  return {wide:run(-1,0)+run(1,0)+1,tall:run(0,-1)+run(0,1)+1,text:Math.round(t.height)};
});
for(const width of [412,690,1280])test.describe(`${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`${width}: K1 드라이브 줄 [삭제] → 묻지 않고 휴지통 + [되돌리기] → 업무 자료와 드라이브 원본이 함께 돌아옴`,async({page})=>{
    const {w,T,calls,wipe,errors}=await open(page,width);await wipe();
    expect(drives(w)).toEqual(['fold','in0','in21','out0','out1','out2']);
    const sent=calls.length;
    await del(page).dblclick(); // 두 번 눌러도 한 번만 보낸다
    await expect(note(page)).toHaveCount(0);
    await expect(undo(page)).toContainText(`${ALL}개를 휴지통으로 옮겼어요.`);
    await shot(page,`trashed-${width}`);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    expect(calls.slice(sent).filter(b=>b.trash)).toEqual([{action:'drive-auto',trash:true}]);
    expect(gone(T)).toEqual([OUTSIDE,1]);
    if(width===1280)await page.keyboard.press('Control+z');else await undo(page).getByRole('button',{name:'되돌리기'}).click();
    await expect.poll(()=>gone(T)).toEqual([0,0]);
    await expect.poll(()=>drives(w)).toEqual([]);
    await expect(page.locator('#libraryListCard')).toContainText('가상 폴더');
    await expect(note(page)).toHaveCount(0);
    expect((await w.settle()).steady).toBe(true); // 몇 번 더 맞춰도 다시 지워지지 않는다
    expect([gone(T),drives(w)]).toEqual([[0,0],[]]);
    expect(errors).toEqual([]);
  });
  test(`${width}: 드라이브 줄 모양 — 상자 윗변에 안 붙고 '· ' 없이 시작, [삭제]는 글자 그대로 누르는 자리 44px`,async({page})=>{
    const {wipe}=await open(page,width);await wipe();
    await line(page).evaluate(e=>e.scrollIntoView({block:'center'}));
    await shot(page,`line-${width}`);
    const look=await note(page).evaluate(e=>{const r=document.createRange();r.selectNodeContents(e);const t=r.getBoundingClientRect(),card=document.querySelector('#libraryListCard').getBoundingClientRect(),list=document.querySelector('#documentList').getBoundingClientRect();return {before:getComputedStyle(e,'::before').content,top:t.top-card.top,bottom:list.top-t.bottom}});
    expect(look.before).toBe('none');
    expect(look.top).toBeGreaterThanOrEqual(8);expect(look.bottom).toBeGreaterThanOrEqual(4);
    const t=await target(page);
    expect(t.wide).toBeGreaterThanOrEqual(43);expect(t.tall).toBeGreaterThanOrEqual(43);expect(t.text).toBeLessThanOrEqual(18);
  });
  test(`${width}: 드라이브에서 파일이 들어와도 목록 상자·보고 있던 줄이 제자리`,async({page})=>{
    const {w,next,s,errors}=await open(page,width,{keep:18,height:600});
    await page.locator('#documentList summary',{hasText:'가상 남는 폴더'}).click();
    const row=page.locator('#documentList [data-lu-document]',{hasText:'가상 남는 줄 09'}).first();
    await row.evaluate(e=>e.scrollIntoView({block:'center'}));
    const at=()=>page.evaluate(()=>{const top=q=>Math.round(document.querySelector(q).getBoundingClientRect().top);return top('#documentList')-top('#libraryListCard')}),y=()=>row.evaluate(e=>Math.round(e.getBoundingClientRect().top));
    const was=[await at(),await y()];await shot(page,`add-before-${width}`);
    w.tick(60*1000);w.put('fresh','가상 새 파일.pdf',did('stay'));w.tick(60*1000);await next();
    await expect(page.locator('#documentList')).toContainText('가상 새 파일');
    expect(await page.locator('#documentList [data-lu-document]').evaluateAll(xs=>xs.findIndex(x=>x.textContent.includes('가상 새 파일'))<xs.findIndex(x=>x.textContent.includes('줄 09')))).toBe(true);
    await shot(page,`add-after-${width}`);
    expect(await at()).toEqual(was[0]);expect(Math.abs(await y()-was[1])).toBeLessThanOrEqual(1);
    await expect(page.locator('#kptuNotice')).toContainText('드라이브 자료실 폴더에서 새 자료 1개가 들어왔어요');
    await page.clock.runFor(12000); // 알림이 사라질 때도
    expect(await at()).toEqual(was[0]);expect(Math.abs(await y()-was[1])).toBeLessThanOrEqual(1);
    expect(s.docs.length).toBeGreaterThan(18);expect(errors).toEqual([]);
  });
});
for(const width of [690,1280])test(`${width}: 폴더 안 위치 줄 끝에서도 [삭제]가 44px, 앞의 [드라이브 ↗]와는 · 로 가름`,async({page})=>{
  const {wipe}=await open(page,width);await wipe();
  await page.locator('#libraryFolderNav [data-lu-nav]',{hasText:'가상 남는 폴더'}).first().click();
  await expect(page.locator('#libraryPath [data-lu-drive-trash]')).toBeVisible();
  await shot(page,`path-${width}`);
  expect(await note(page).evaluate(e=>getComputedStyle(e,'::before').content)).toContain('·');
  const t=await target(page);expect(t.wide).toBeGreaterThanOrEqual(43);expect(t.tall).toBeGreaterThanOrEqual(43);
});
test('412: 답을 못 받았지만 서버는 옮겼으면 그때도 [되돌리기]',async({page})=>{
  const {w,T,wipe}=await open(page,412,{answer:({body})=>body.trash?'lost':null});await wipe();
  await del(page).click();
  await expect(undo(page)).toContainText(`${ALL}개를 휴지통으로 옮겼어요.`);
  await undo(page).getByRole('button',{name:'되돌리기'}).click();
  await expect.poll(()=>gone(T)).toEqual([0,0]);await expect.poll(()=>drives(w)).toEqual([]);
});
test('412: 서버가 못 했으면 아무것도 안 바뀌고 줄이 남아 다시 누를 수 있음',async({page})=>{
  const {T,wipe}=await open(page,412,{answer:async({body,r})=>{if(!body.trash)return null;await r.fulfill({status:503,headers:CORS,json:{error:'x'}});return 'handled'}});await wipe();
  await del(page).click();
  await expect(page.locator('#kptuNotice')).toContainText('삭제하지 못했어요 · 잠시 뒤 다시');
  await expect(del(page)).toBeEnabled();await expect(undo(page)).toHaveCount(0);expect(gone(T)).toEqual([0,0]);
});
test('1280: 그 사이 사람이 따로 지운 자료가 섞이면 그것까지 되살리지 않게 [되돌리기]를 주지 않음(휴지통에 있음)',async({page})=>{
  const {T,wipe}=await open(page,1280,{answer:({body,w,r})=>{if(body.trash)w.doc('keep0').deleted_at=new Date(w.now).toISOString();return null}});await wipe();
  await del(page).click();
  await expect(page.locator('#kptuNotice')).toContainText('휴지통으로 옮겼어요.');
  await expect(undo(page)).toHaveCount(0);expect(gone(T)).toEqual([OUTSIDE+1,1]);
});
// 검증에서 나온 막는 문제: 두 칸 보기는 칸마다 따로 굴러가는데(.lu-pane-list) 바깥 틀만 찾아, 보던 줄이 더해진 줄 수만큼 밀렸다.
for(const width of [690,1280])for(const side of [0,1])test(`${width} 두 칸(${side?'오른쪽':'왼쪽'}): 드라이브에서 위에 파일이 더해지거나 빠져도 보던 줄이 제자리, 다른 칸도 그대로`,async({page})=>{
  const {w,next,errors}=await open(page,width,{two:true,keep:0,loose:30,height:600});
  const pane=i=>page.locator(`#documentList [data-lu-pane-i="${i}"]`),list=i=>pane(i).locator('.lu-pane-list');
  for(const i of [0,1])await pane(i).locator('[data-lu-nav]',{hasText:'가상 남는 폴더'}).first().click(); // 칸 안에서 펼침
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'두 칸 줄 20'})).toHaveCount(1);
  const other=side?0:1;
  await list(side).evaluate(e=>{e.scrollTop=Math.round((e.scrollHeight-e.clientHeight)*.6)});
  await list(other).evaluate(e=>{e.scrollTop=Math.round((e.scrollHeight-e.clientHeight)*.3)});
  // 칸마다 가운데에 가장 가까운 줄
  const mid=i=>list(i).evaluate(e=>{const b=e.getBoundingClientRect(),m=(b.top+b.bottom)/2;return [...e.querySelectorAll('[data-lu-document]')].map(x=>{const r=x.getBoundingClientRect();return [Math.abs((r.top+r.bottom)/2-m),x.dataset.luDocument]}).sort((p,q)=>p[0]-q[0])[0][1]});
  const ids=[await mid(0),await mid(1)],y=i=>pane(i).locator(`[data-lu-document="${ids[i]}"]`).evaluate(e=>e.getBoundingClientRect().top);
  const was=[await y(0),await y(1)];expect(await list(side).evaluate(e=>e.scrollTop)).toBeGreaterThan(100);
  const still=async()=>{for(const i of [0,1])expect(Math.abs(await y(i)-was[i])).toBeLessThanOrEqual(1)};
  w.tick(60*1000);for(let i=0;i<3;i++)w.put('up'+i,`가상 가 새 파일 ${i}.pdf`,did('stay'));w.tick(60*1000);await next();
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'가상 가 새 파일'})).toHaveCount(3);
  expect(await pane(side).locator('[data-lu-document]').first().textContent()).toContain('새 파일'); // 보던 줄 위에 끼어듦
  await still();await shot(page,`two-${side}-${width}`);
  for(const k of ['up0','up1'])w.person(did(k),{trashed:true});await next();
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'가상 가 새 파일'})).toHaveCount(1);
  await still();expect(errors).toEqual([]);
});
// 다시 받은 검증에서 나온 막는 문제: 화면 전체도 조금 내려가 있으면, 맨 위인 칸 때문에 바깥 화면을 굴려 다른 칸에서 보던 줄이 밀렸다.
for(const [width,height] of [[690,900],[690,600],[1280,900],[1280,800],[1280,600]])for(const down of [[.6,0],[0,.6],[0,0]])test(`${width}×${height} 두 칸, 화면도 조금 내림(왼쪽 ${down[0]}·오른쪽 ${down[1]}): 내린 칸은 보던 줄이, 맨 위 칸과 화면은 그 자리가 그대로`,async({page})=>{
  const {w,next,errors}=await open(page,width,{two:true,keep:0,loose:40,height});
  const pane=i=>page.locator(`#documentList [data-lu-pane-i="${i}"]`),list=i=>pane(i).locator('.lu-pane-list');
  for(const i of [0,1])await pane(i).locator('[data-lu-nav]',{hasText:'가상 남는 폴더'}).first().click();
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'두 칸 줄 20'})).toHaveCount(1);
  // 화면 전체를 굴릴 수 있는 만큼의 절반만 내린다(굴릴 곳이 없으면 아래쪽 여백을 더해 만든다).
  const pageY=()=>page.evaluate(()=>{for(let p=document.querySelector('#documentList');p;p=p.parentElement)if(p.scrollTop>0)return p.scrollTop;return document.scrollingElement.scrollTop});
  await page.evaluate(()=>{document.body.style.paddingBottom='300px';scrollTo(0,40)});
  if(!await pageY())await page.evaluate(()=>{for(let p=document.querySelector('#documentList').parentElement;p;p=p.parentElement)if(/auto|scroll/.test(getComputedStyle(p).overflowY)&&p.scrollHeight>p.clientHeight+1){p.scrollTop=Math.min(40,(p.scrollHeight-p.clientHeight)/2);break}});
  expect(await pageY()).toBeGreaterThan(0);
  for(const i of [0,1])if(down[i])await list(i).evaluate((e,f)=>{e.scrollTop=Math.round((e.scrollHeight-e.clientHeight)*f)},down[i]);
  const mid=i=>list(i).evaluate(e=>{const b=e.getBoundingClientRect(),m=(Math.max(0,b.top)+Math.min(innerHeight,b.bottom))/2;return [...e.querySelectorAll('[data-lu-document]')].map(x=>{const r=x.getBoundingClientRect();return [Math.abs((r.top+r.bottom)/2-m),x.dataset.luDocument]}).sort((p,q)=>p[0]-q[0])[0][1]});
  const ids=[await mid(0),await mid(1)],y=i=>pane(i).locator(`[data-lu-document="${ids[i]}"]`).evaluate(e=>e.getBoundingClientRect().top),was=[await y(0),await y(1)],top=await pageY();
  const still=async()=>{expect(Math.abs(await pageY()-top)).toBeLessThanOrEqual(1);for(const i of [0,1])if(down[i])expect(Math.abs(await y(i)-was[i])).toBeLessThanOrEqual(1);else expect(await list(i).evaluate(e=>e.scrollTop)).toBe(0)};
  w.tick(60*1000);for(let i=0;i<3;i++)w.put('up'+i,`가상 가 새 파일 ${i}.pdf`,did('stay'));w.tick(60*1000);await next();
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'가상 가 새 파일'})).toHaveCount(3);
  await still();
  for(const k of ['up0','up1'])w.person(did(k),{trashed:true});await next();
  for(const i of [0,1])await expect(pane(i).locator('[data-lu-document]',{hasText:'가상 가 새 파일'})).toHaveCount(1);
  await still();expect(errors).toEqual([]);
});
