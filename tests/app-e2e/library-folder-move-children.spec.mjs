import {test,expect} from '@playwright/test';
import {expandLibraryTree,libraryTopMenu} from './helpers/library-tree.mjs';
import {bootLibrary,libFolder,libDoc,childrenOf,openFolderMenu,folderMenuItem,pickMove,movePicker,press} from './helpers/library-folder-server.mjs';
import {screenFind} from './helpers/screen-find.mjs';
// FOLDMOVE112(2026-12-15 사용자 "폴더를 옮기면 안에 파일이 따라가야 하는데 못 따라가고 파일이 폴더 밖으로 튕겨나옴"):
// 업무 자료에서 폴더를 옮기면 그 아래 모든 것(파일·하위 폴더·하위 폴더 안 파일)이 폴더를 따라간다. 세 길 —
// (a) 고르기(꾹 누르기·폴더 머리 누르기) → 막대 [폴더로 옮기기], (b) 폴더 ⋯ → [폴더로 옮기기…], (c) 고른 채 끌어 놓기.
// 원인(사실): 폴더 머리 고르기가 폴더가 아니라 안 자료만 골라, [폴더로 옮기기]가 자료만 받는 곳으로 옮기고 폴더는 제자리에 두었다.
// 저장(가짜 서버 s)과 새로 고침 뒤 목록을 둘 다 본다. 이름은 모두 지어낸 것.
const FOLDERS=[libFolder('fa','top-a',{name:'가상 A',sort_order:1024}),libFolder('fc','top-a',{name:'가상 C',parent_id:'fa',sort_order:0}),libFolder('fn',null,{name:'가상 N',sort_order:2048})];
const ITEMS=[{document_id:'a-1',folder_id:'fc'},{document_id:'a-2',folder_id:'fa'},{document_id:'n-1',folder_id:'fn'}];
const DOCS=[libDoc('a-1','top-a'),libDoc('a-2','top-a'),libDoc('n-1',null)];
const head=key=>`#documentList details[data-lu-node="${key}"] > summary`;
const bar=page=>page.locator('#librarySelectBar');
const line=page=>page.locator('#libraryFolderStatusLine');
// 고르기 중 폴더 머리 줄 이름 자리를 누른다(S10: 이름을 눌러도 고르기 — 이름 글자는 머리 줄이 누르기를 받는다).
async function pressHead(page,key,width){const h=page.locator(head(key)),n=await h.locator('.lu-node-name').boundingBox(),b=await h.boundingBox(),position={x:n.x-b.x+n.width/2,y:b.height/2};if(width<761)await h.tap({position});else await h.click({position})}
async function boot(page,width){
  const r=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,docs:structuredClone(DOCS),group:'폴더'});
  await treeView(page,width);
  return r;
}
// 넓은 화면 폴더 묶기는 탐색기(폴더 머리 줄 없음)라, 찾기 글자를 넣어 폴더 머리 줄이 있는 나무 목록으로 본다(폰은 원래 나무).
async function treeView(page,width){
  if(width>760){await (await screenFind(page)).fill('자료');await expect(page.locator('#documentList details[data-lu-node="f:fa"]')).toBeAttached()}
  await expandLibraryTree(page);
}
// 폴더가 받는 곳으로 가고, 안 파일·하위 폴더는 그대로 그 폴더 안(연결 줄을 받는 곳으로 고쳐 쓰지 않음).
async function expectFollowed(page,s,width){
  await expect.poll(()=>s.folders.find(f=>f.id==='fa')?.parent_id).toBe('fn');
  expect(s.folders.find(f=>f.id==='fc')?.parent_id).toBe('fa');
  expect(Object.fromEntries(s.items.map(x=>[x.document_id,x.folder_id]))).toEqual({'a-1':'fc','a-2':'fa','n-1':'fn'});
  expect(s.writes.filter(w=>w.table==='items')).toEqual([]);
  // 옮긴 뒤 알림까지 끝나고, 닫힌 메뉴·옮길 곳 창·고르기 막대가 제 기록 칸을 뒤로가기로 다 뺀 다음 새로 고침한다
  // (그 뒤로가기가 새로 고침과 겹치면 새로 고침이 취소되거나 뒤로가기가 새 화면에 도착한다).
  await expect(line(page)).toContainText('옮겼어요');
  await expect(movePicker(page)).toHaveCount(0);
  await expect(bar(page)).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>JSON.stringify(history.state||{}))).not.toMatch(/kptuOverlay|kptuLibraryMenu|"kptuLayers":\["/);
  // 새로 고침 뒤에도: 받는 곳 안에 폴더, 폴더 안에 파일·하위 폴더, 하위 폴더 안 파일.
  // 묶기 '폴더'는 서버 기억으로 다시 열린다. 사업영역 묶기로 열리면 사업영역이 다른 받는 곳 안에 폴더가 없는 것이 맞으므로, 그때는 폴더 줄이 아니라 여기서 떨어지게 한다
  // (흔들림 실행 52762770216의 모양과 같음 — 저장 쪽인지 읽기 쪽인지 가른다).
  await expect.poll(()=>s.libraryView?.group_by,{message:'새로 고침 전에 묶기 기억이 서버에 있다'}).toBe('folder');
  await page.reload();
  await treeView(page,width);
  await expect(page.locator('#libraryGroupBy'),'새로 고침 뒤 기억한 묶기로 열린다').toHaveValue('folder');
  await expect.poll(()=>childrenOf(page,'f:fn')).toEqual(expect.arrayContaining(['f:fa','n-1']));
  const inA=await childrenOf(page,'f:fa');
  expect(inA).toContain('a-2');expect(inA).toContain('f:fc');
  expect(await childrenOf(page,'f:fc')).toContain('a-1');
  expect(await childrenOf(page,'f:fn')).not.toContain('a-2');
}

for(const width of [412,1280])test.describe(`폴더 옮기기 — 안 것이 따라간다 ${width}`,()=>{
  test.use({hasTouch:width<761});

  test(`(a) 폴더 머리를 골라 막대 [폴더로 옮기기] ${width}`,async({page})=>{
    const {s,errors}=await boot(page,width);
    await libraryTopMenu(page,'select',{tap:width<761});
    await pressHead(page,'f:fa',width);
    await expect(page.locator('#librarySelectCount')).toHaveText(/^폴더 1 · 파일 2 선택됨/);
    await press(page,bar(page).getByRole('button',{name:'폴더로 옮기기',exact:true}),width);
    await expect(movePicker(page)).toBeVisible();
    await pickMove(page,'fn',width);
    await expect(line(page)).toContainText('옮겼어요 폴더 1개');
    await expectFollowed(page,s,width);
    expect(errors).toEqual([]);
  });

  test(`(b) 폴더 ⋯ → [폴더로 옮기기…] ${width}`,async({page})=>{
    const {s,errors}=await boot(page,width);
    await openFolderMenu(page,'f:fa');
    await press(page,folderMenuItem(page,'폴더로 옮기기…'),width);
    await expect(movePicker(page)).toBeVisible();
    await pickMove(page,'fn',width);
    await expectFollowed(page,s,width);
    expect(errors).toEqual([]);
  });
});

// 폰에서 사용자가 쓴 길 그대로: 폴더 머리를 꾹 눌러 고르기 → [폴더로 옮기기].
test.describe('폰 412 꾹 누르기',()=>{
  test.use({hasTouch:true});
  test('(a) 폴더 머리를 꾹 눌러 고른 뒤 [폴더로 옮기기]',async({page})=>{
    const {s,errors}=await boot(page,412);
    const cdp=await page.context().newCDPSession(page);
    const name=page.locator(head('f:fa')+' .lu-node-name');await name.scrollIntoViewIfNeeded();
    const b=await name.boundingBox(),p={x:b.x+b.width/2,y:b.y+b.height/2,id:0};
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await page.waitForTimeout(700);await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await expect(page.locator('#librarySelectCount')).toHaveText(/^폴더 1 · 파일 2 선택됨/);
    // 꾹 누르기를 뗀 뒤 0.6초 동안의 누르기는 목록 상자가 먹는다(손을 떼며 생기는 누르기를 막는 규칙, library-folders.js suppressUntil) — 사람처럼 잠시 뒤 누른다.
    await page.waitForTimeout(700);
    await bar(page).getByRole('button',{name:'폴더로 옮기기',exact:true}).tap();
    await expect(movePicker(page)).toBeVisible();
    await pickMove(page,'fn',412);
    await expectFollowed(page,s,412);
    expect(errors).toEqual([]);
  });
});

// (c) 고른 채(폴더 + 그 안 파일) 끌어 놓기 — 메뉴와 같은 한 길(movePicked). PC HTML 끌기.
test('(c) 폴더와 안 파일을 함께 고르고 끌어 놓기 1280',async({page})=>{
  const {s,errors}=await boot(page,1280);
  await libraryTopMenu(page,'select');
  await pressHead(page,'f:fa',1280);
  await expect(page.locator('#librarySelectCount')).toHaveText(/^폴더 1 · 파일 2 선택됨/);
  await page.evaluate(({from,to})=>{
    const src=document.querySelector(from),dst=document.querySelector(to),dt=new DataTransfer(),r=dst.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
    dst.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
    dst.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
    src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
  },{from:'[data-lu-document="a-2"]',to:head('f:fn')});
  await expectFollowed(page,s,1280);
  expect(errors).toEqual([]);
});

// 같은 규칙의 삭제: 폴더 머리를 골라 [삭제]하면 폴더째 휴지통으로 가고, 안 파일은 따로 지우지 않는다(폴더를 되살리면 함께 돌아온다).
test('폴더 머리를 골라 [삭제]: 폴더째 휴지통, 안 파일은 따로 지우지 않는다 1280',async({page})=>{
  test.setTimeout(45000);
  const {s,errors}=await boot(page,1280);
  const sent=[];
  await page.route('**/functions/v1/document-actions*',route=>{sent.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,results:[]}})});
  await libraryTopMenu(page,'select');
  await pressHead(page,'f:fa',1280);
  await expect(page.locator('#librarySelectCount')).toHaveText(/^폴더 1 · 파일 2 선택됨/);
  await page.locator('#librarySelectDelete').click();
  await expect.poll(()=>s.trash.map(t=>t.root)).toEqual(['fa']);
  // 자료 지우기는 되돌리기 대기(6초) 뒤에 보낸다 — 그 뒤에도 보낸 것이 없어야 한다.
  await page.waitForTimeout(7000);
  expect(sent).toEqual([]);
  expect(errors).toEqual([]);
});
