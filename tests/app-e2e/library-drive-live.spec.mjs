import {test,expect} from '@playwright/test';
import {bootLibrary,libDoc,libFolder} from './helpers/library-folder-server.mjs';
// LIBTWO ②(이슈 #5477, 설계 docs/design/library-drive-two-way.md 4절): 업무 자료를 보고 있는 동안 드라이브에서 한 일이 1분 안에 보인다.
// 가짜 서버: 부를 때마다 서버가 할 일(steps, 차례대로)을 하고 답한다. 지어낸 이름만. 폰 412·PC 1280.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',ONE='5f770000-0000-4000-8000-000000000001',TWO='5f770000-0000-4000-8000-000000000002',LIB='libraryFolder0001';
const quiet={ok:true,watch:true,added:0,followed:0,more:false,held:0};
const seen=(page,v)=>page.evaluate(v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v});Object.defineProperty(document,'hidden',{configurable:true,get:()=>v==='hidden'});document.dispatchEvent(new Event('visibilitychange'))},v);
// 앱이 서버 답을 다 받아 다음 물음을 정한 뒤에 시계를 넘긴다(답이 오기 전에 넘기면 다음 물음이 아직 안 정해져 있다).
const answer=page=>page.waitForResponse(r=>r.url()===`${SB}/functions/v1/library-files`&&/drive-auto/.test(r.request().postData()||''));
async function settled(page){for(let i=0;i<5;i++)await page.evaluate(()=>new Promise(done=>{const c=new MessageChannel();c.port1.onmessage=done;c.port2.postMessage(0)}))}
// 1분 안에 n번째 물음이 오는가. 1초씩 넘긴다 — 한꺼번에 넘기면 답을 받고 목록을 다시 읽는 요청까지 '시간 초과'가 된다.
// 60초를 다 넘긴 뒤에는 이미 떠난 물음이 가짜 서버에 닿기만 기다린다(시계는 더 안 넘김).
const within=async(page,calls,n)=>{for(let i=0;i<60&&calls.length<n;i++)await page.clock.runFor(1000);await expect.poll(()=>calls.length).toBe(n)};
async function open(page,width,steps,{many=0}={}){
  await page.clock.install();
  const calls=[],docs=[libDoc('a-1',null,{title:'가상 자료 하나'}),libDoc('a-2',null,{title:'가상 자료 둘'}),...Array.from({length:many},(_,i)=>libDoc('m-'+i,null,{title:`가상 줄 ${String(i).padStart(2,'0')}`}))];
  const first=answer(page);
  const boot=await bootLibrary(page,width,{group:'폴더',docs,items:[],folders:[libFolder(ONE,null,{name:'가상 폴더'})],init:{viewPrefs:{library_two:false}},
    before:async(p,s)=>{
      await p.route(`${SB}/functions/v1/workspace-drive?action=drive-place`,r=>r.fulfill({headers:{'access-control-allow-origin':'*'},json:{ok:true,place:{folder_id:LIB,url:`https://drive.google.com/drive/folders/${LIB}`,path:['가상','자료실'],pairs:{}}}}));
      await p.route(`${SB}/functions/v1/library-files`,r=>{
        const body=(()=>{try{return r.request().postDataJSON()}catch{return null}})();
        if(body?.action!=='drive-auto')return r.fallback();
        calls.push(body);const step=steps[calls.length-1];
        return r.fulfill({headers:{'access-control-allow-origin':'*'},json:{...quiet,...(step?step(s):{})}});
      });
    }});
  await expect.poll(()=>calls.length).toBe(1);
  await (await first).finished();await settled(page);
  return {...boot,calls};
}
const row=(page,id)=>page.locator(`#documentList [data-lu-document="${id}"]`);
for(const width of [412,1280])test.describe(`${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`${width}: 열어 둔 채 드라이브에서 이름 바꿈·휴지통·새 폴더 → 1분 안에 보이고 글은 안 띄움, 숨으면 멈추고 돌아오면 바로`,async({page})=>{
    const {calls,errors}=await open(page,width,[null,
      s=>{s.docs[0].title='바뀐 이름';s.docs[0].file_name='바뀐 이름.pdf';s.docs.splice(1,1);s.folders.push(libFolder(TWO,null,{workspace_id:'workspace-1',name:'드라이브 새 폴더',created_at:'2026-10-01T00:00:00Z'}));return {renamed:1,trashed:1,folders_made:1}},
      s=>{s.docs[0].title='돌아온 뒤 이름';return {renamed:1}}]);
    await expect(row(page,'a-2')).toHaveCount(1);
    await within(page,calls,2);
    await expect(row(page,'a-1')).toContainText('바뀐 이름');
    await expect(row(page,'a-2')).toHaveCount(0);
    await expect(page.locator('#libraryListCard')).toContainText('드라이브 새 폴더');
    await expect(page.locator('#libraryFolderStatusLine')).toBeHidden();
    await seen(page,'hidden');await page.clock.runFor(10*60*1000);
    expect(calls.length).toBe(2);
    await seen(page,'visible');
    await expect.poll(()=>calls.length).toBe(3);
    await expect(row(page,'a-1')).toContainText('돌아온 뒤 이름');
    expect(calls.every(b=>JSON.stringify(b)==='{"action":"drive-auto"}')).toBe(true);
    expect(errors).toEqual([]);
  });
  test(`${width}: 반영할 때 목록이 튀지 않음(내려 본 자리·고른 것 그대로)`,async({page})=>{
    let target='';
    const {calls,errors}=await open(page,width,[null,s=>{s.docs.find(d=>d.id===target).title='바뀐 줄';return {renamed:1}}],{many:60});
    await page.setViewportSize({width,height:420}); // 줄이 화면보다 길게
    const rows=page.locator('#documentList [data-lu-document]');
    if(width<761)await page.locator('#documentList details:not([open])',{has:page.locator('[data-lu-document="m-0"]')}).locator('> summary').click(); // 폰은 '폴더 없음' 묶음이 접혀 있음
    target=await rows.nth(await rows.count()-3).getAttribute('data-lu-document');
    const line=row(page,target),picked=()=>page.locator('#documentList [data-lu-pick]').evaluateAll(xs=>xs.filter(x=>x.checked).map(x=>x.dataset.luPick));
    if(width>760){await line.click({modifiers:['Control']});await expect.poll(picked).toEqual([target])}
    await line.evaluate(e=>e.scrollIntoView({block:'center'}));
    const at=()=>line.evaluate(e=>Math.round(e.getBoundingClientRect().top));
    const before=await at(),marked=await picked();
    expect(await page.evaluate(()=>[...document.querySelectorAll('*')].some(e=>e.scrollTop>0))).toBe(true);
    await within(page,calls,2);
    await expect(line).toContainText('바뀐 줄');
    expect(Math.abs(await at()-before)).toBeLessThanOrEqual(1);
    expect(await picked()).toEqual(marked);
    expect(errors).toEqual([]);
  });
  test(`${width}: 한꺼번에 많이 지워지면 그대로 두고 한 줄 + [삭제] → 누르면 휴지통으로, 줄이 사라짐`,async({page})=>{
    const {calls,errors}=await open(page,width,[()=>({held:24}),s=>{s.docs.splice(1,1);return {trashed:24,held:0}}]);
    const line=page.locator('#libraryDriveLine');
    await expect(line).toHaveText('드라이브에서 삭제한 24개는 그대로 뒀어요삭제');
    await expect(row(page,'a-2')).toHaveCount(1);
    await line.getByRole('button',{name:'삭제'}).click();
    await expect.poll(()=>calls.length).toBe(2);
    expect(calls[1]).toEqual({action:'drive-auto',trash:true});
    await expect(line).toBeHidden();await expect(row(page,'a-2')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
test('1280: 오래 만지지 않으면 묻는 간격을 늦추고, 다시 만지면 바로 묻는다',async({page})=>{
  const {calls}=await open(page,1280,[]);
  const next=answer(page);
  await page.clock.fastForward(16*60*1000);
  await (await next).finished();await settled(page);
  expect(calls.length).toBe(2);
  await page.clock.runFor(3*60*1000);
  expect(calls.length).toBe(2); // 만지고 있었으면 45초마다 물었을 시간
  await page.mouse.click(1200,850);
  await expect.poll(()=>calls.length).toBe(3);
});
