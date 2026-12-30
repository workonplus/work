import {test,expect} from '@playwright/test';
import {bootLibrary,libDoc,libFolder,press} from './helpers/library-folder-server.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';
// S70-73 LIB-드라이브자동등록(사용자 11/26 "자동으로 들어오게해야지 메뉴 없애고"): 자료실 ⋯에 [드라이브에서 가져오기]가 없고,
// 자료실을 열면 서버에 자동 등록 부탁(library-files {action:'drive-auto'})을 한 번 보낸다. 새 자료가 들어오면 목록에 보이고 한 줄('새 자료 n개').
// 들어온 게 없으면 아무 글도 없다. 가짜 서버·지어낸 이름만.
const RECV='5f730000-0000-4000-8000-000000000001';
for(const width of [390,1280])test.describe(`${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`${width}: 자료실 ⋯에 [드라이브에서 가져오기] 없음 · 열면 자동 등록 부탁 한 번 · 새 자료 한 줄`,async({page})=>{
    const added=[libDoc('auto-1',null,{title:'가상 드라이브 새 자료',file_name:'auto-1.pdf'})];
    const {s,errors}=await bootLibrary(page,width,{folders:[libFolder(RECV,null,{name:'잡동사니'})],items:[],docs:[libDoc('a-1',null)],group:'폴더',init:{viewPrefs:{library_two:false},receiveFolder:RECV,autoAdded:added}});
    await expect.poll(()=>(s.autoCalls||[]).length).toBe(1);
    expect(s.autoCalls[0]).toEqual({action:'drive-auto'}); // 화면은 action 하나만(작업공간·폴더 값 없음)
    await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('드라이브 자료실 폴더에서 새 자료 1개가 들어왔어요');
    await expect(page.locator('#documentList [data-lu-document="auto-1"]')).toHaveCount(1);
    await press(page,page.locator('#libraryTopMenuBtn'),width);
    await expect(page.locator('#luTopMenu')).toBeVisible();
    await expect(page.locator('#luTopMenu [data-lu-top="drive-import"]')).toHaveCount(0);
    await expect(page.locator('#luTopMenu')).not.toContainText('드라이브에서 가져오기');
    await expect(page.locator('#libraryDriveImportModal')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
});
test('새 자료가 없으면 한 줄도 없음',async({page})=>{
  const {s,errors}=await bootLibrary(page,1280,{folders:[],items:[],docs:[libDoc('a-1',null)],group:'폴더',init:{viewPrefs:{library_two:false}}});
  await expect.poll(()=>(s.autoCalls||[]).length).toBe(1);
  await page.waitForTimeout(300);
  await expect(page.locator('#libraryFolderStatusLine')).toBeHidden();
  await expect(page.locator('#kptuNotice:not([hidden])')).toHaveCount(0);
  expect(errors).toEqual([]);
});
// DRIVEIN126(요청 #4719): 자료실을 열어 둔 채 드라이브에 넣은 파일도 들어온다. 예전에는 자료실을 열 때 한 번만 부탁해, 폴더만 생기고(막 만든 파일은 서버가 건너뜀) '비어 있음'으로 남았다.
// drive = 부를 때마다 서버가 할 일(차례대로, 다 쓰면 새 것 없음). 가짜 서버·지어낸 이름만.
const TOP='5f730000-0000-4000-8000-000000000011',MID='5f730000-0000-4000-8000-000000000012',LOW='5f730000-0000-4000-8000-000000000013',NEW='5f730000-0000-4000-8000-000000000014';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
async function openLibrary(page,width,drive){
  await page.clock.install();
  const calls=[];
  const first=page.waitForResponse(r=>r.url()===`${SB}/functions/v1/library-files`&&/^\{"action":"drive-auto"\}$/.test(r.request().postData()||''));
  const booted=await bootLibrary(page,width,{group:'폴더',docs:[libDoc('a-1',null)],items:[],
    folders:[libFolder(TOP,null,{name:'가상 정책'}),libFolder(MID,null,{name:'가상 제도',parent_id:TOP}),libFolder(LOW,null,{name:'가상 세부',parent_id:MID})],
    init:{viewPrefs:{library_two:false}},
    before:(p,s)=>p.route(`${SB}/functions/v1/library-files`,route=>{
      if(!/^\{"action":"drive-auto"\}$/.test(route.request().postData()||''))return route.fallback();
      calls.push(1);const step=drive[calls.length-1];
      return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0,followed:0,more:false,...(step?step(s):{})}});
    })});
  await expect.poll(()=>calls.length).toBe(1);
  // 앱이 첫 답을 받아 '마지막 확인 시각'을 적은 뒤에 시계를 넘긴다(답이 오기 전에 넘기면 5분 뒤가 마지막 확인이 되어 다음 부름이 간격에 걸림).
  await (await first).finished();
  for(let i=0;i<5;i++)await page.evaluate(()=>new Promise(done=>{const c=new MessageChannel();c.port1.onmessage=done;c.port2.postMessage(0)}));
  return {...booted,calls};
}
const put=(s,n)=>{for(let i=0;i<n;i++){const id=`in-${i}`;s.docs.push(libDoc(id,null,{title:`가상 새 자료 ${i}`,file_name:`${id}.${i%2?'pdf':'hwp'}`}));s.items.push({workspace_id:'workspace-1',document_id:id,folder_id:NEW})}return {added:n}};
const makeFolder=s=>{s.folders.push(libFolder(NEW,null,{workspace_id:'workspace-1',name:'가상 새 폴더',parent_id:LOW,created_at:'2026-10-01T00:00:00Z'}));return {folders_made:1}};
const seen=(page,v)=>page.evaluate(v=>{Object.defineProperty(document,'visibilityState',{configurable:true,get:()=>v});Object.defineProperty(document,'hidden',{configurable:true,get:()=>v==='hidden'});document.dispatchEvent(new Event('visibilitychange'))},v);
// 새 폴더 안 자료 줄. 폰은 한 칸 나무(접혀 있어도 그 폴더 묶음에 그려짐), PC는 왼쪽 나무에서 위부터 차례로 열어 그 폴더로 들어간다.
const inNew=page=>page.locator(`#documentList details[data-lu-node="f:${NEW}"] [data-lu-document]`);
async function expectInNew(page,width,n){
  if(width<761){await expect(inNew(page)).toHaveCount(n);return}
  for(const id of [TOP,MID,LOW]){const tog=page.locator(`#libraryFolderNav [data-lu-nav-tog="${id}"]`);if(await tog.getAttribute('aria-expanded')!=='true')await tog.click()}
  await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${NEW}"]`));
  await expect(page.locator('#documentList [data-lu-document]')).toHaveCount(n);
}
for(const width of [412,1280])test.describe(`DRIVEIN126 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`${width}: 열어 둔 채 드라이브에 새 폴더·파일 13개 → 화면이 다시 보이면 깊은 폴더째 들어옴`,async({page})=>{
    const {calls,errors}=await openLibrary(page,width,[null,s=>({...makeFolder(s),...put(s,13)})]);
    await seen(page,'hidden');
    await page.clock.fastForward(5*60*1000);
    expect(calls.length).toBe(1); // 안 보이는 동안은 부르지 않음
    await seen(page,'visible');
    await expect.poll(()=>calls.length).toBe(2);
    await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('드라이브 자료실 폴더에서 새 자료 13개가 들어왔어요');
    await expectInNew(page,width,13);
    expect(errors).toEqual([]);
  });
  test(`${width}: 폴더만 먼저 생기고 막 넣은 파일은 건너뛴 답이면, 그대로 열어 두어도 파일이 들어옴`,async({page})=>{
    const {calls,errors}=await openLibrary(page,width,[s=>({...makeFolder(s),wait_ms:6*60*1000}),s=>put(s,13)]);
    await expectInNew(page,width,0); // 새 폴더는 목록을 다시 열지 않아도 보임(아직 비어 있음)
    if(width<761)await expect(page.locator(`#documentList details[data-lu-node="f:${NEW}"]`)).toHaveCount(1);
    await page.clock.fastForward(7*60*1000);
    await expect.poll(()=>calls.length).toBe(2);
    if(width<761)await expect(inNew(page)).toHaveCount(13);else await expect(page.locator('#documentList [data-lu-document]')).toHaveCount(13); // PC: 열어 둔 그 폴더에 바로
    expect(errors).toEqual([]);
  });
  test(`${width}: 폴더를 열 때도 확인 · 간격(3분) 안에 여러 번 열어도 한 번으로 모음`,async({page})=>{
    const {calls,errors}=await openLibrary(page,width,[null,s=>({...makeFolder(s),...put(s,2)})]);
    const head=page.locator(width<761?`#documentList details[data-lu-node="f:${TOP}"] > summary`:`#libraryFolderNav [data-lu-nav="${TOP}"]`);
    await press(page,head,width);await press(page,head,width);
    expect(calls.length).toBe(1);
    await page.clock.fastForward(3*60*1000+1000);
    await expect.poll(()=>calls.length).toBe(2);
    await expect(page.locator('#kptuNotice')).toContainText('새 자료 2개');
    await page.clock.fastForward(10*60*1000);
    expect(calls.length).toBe(2); // 아무 일 없으면 저절로 계속 부르지 않음
    expect(errors).toEqual([]);
  });
});
test('DRIVEIN126 1280: 폴더 이름을 쓰는 중에 새 자료가 들어와도 쓰던 글자를 빼앗지 않음',async({page})=>{
  const {calls}=await openLibrary(page,1280,[null,s=>({...makeFolder(s),...put(s,1)})]);
  const head=page.locator(`#documentList details[data-lu-node="f:${TOP}"] > summary`);
  await head.focus();await page.keyboard.press('F2');
  const input=page.locator('#libraryListCard input.lu-folder-rename').first();
  await expect(input).toBeFocused();await input.fill('쓰는 중');
  await page.clock.fastForward(5*60*1000);await seen(page,'visible');
  await expect.poll(()=>calls.length).toBe(2);
  await page.waitForTimeout(300);
  await expect(input).toBeFocused();await expect(input).toHaveValue('쓰는 중');
  await page.keyboard.press('Escape');await page.clock.runFor(1000);
  await expect(page.locator('#kptuNotice')).toContainText('새 자료 1개');
});
