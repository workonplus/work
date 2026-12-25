import {test,expect} from '@playwright/test';
import {expandLibraryTree,revealLibraryRow,libraryTopMenu} from './helpers/library-tree.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {bootLibrary,libFolder,libDoc,childrenOf,openFolderMenu,folderMenuItem} from './helpers/library-folder-server.mjs';
// 앱 점검 07(이슈 #4488, docs/design/app-audit/07-큰목록-보이는만큼.md 3번): 업무 자료의 그 자리 펼치는 나무는 접힌 묶음의 속(자료 줄)을
// 문서에 만들어 두지 않고, 펼치기 직전에 그 묶음 속만 채운다. 지키는 것:
//  ① 접힌 묶음 속에는 줄이 없다 ② 머리를 누르면 펼쳐지는 바로 그 순간 줄이 있다(빈 채로 한 번 그려지지 않음)
//  ③ 닫았다 다시 열어도 그대로 ④ ⋯ [펼치기]·[모두 펴기]도 같은 줄 ⑤ 고르기([전체])는 접힌 속 자료까지 센다(자료 기준)
//  ⑥ 안쪽 묶음이 열린 채 바깥이 닫혀 있다가 바깥을 열면 안쪽 줄도 함께 있다. 이름은 모두 지어낸 것이다.
const FOLDERS=[libFolder('fa',null,{name:'가상 폴더 가',sort_order:1024}),libFolder('fb',null,{name:'가상 폴더 나',sort_order:2048}),libFolder('fa1',null,{name:'가상 폴더 가-1',parent_id:'fa',sort_order:1024}),libFolder('fc',null,{name:'가상 폴더 다',sort_order:3072})];
// 늦게 채우기는 자료가 300건을 넘을 때만 켜진다(library-upload.js LU_LAZY) — 셋째 폴더에 310건을 둔다(펼치면 20줄 + 'n개 더 보기').
const MANY=Array.from({length:310},(_,i)=>libDoc('m'+i,null,{title:'가상 자료 '+i}));
const DOCS=[libDoc('d1',null),libDoc('d2',null),libDoc('d3',null),libDoc('d4',null),libDoc('d5',null),...MANY];
const ITEMS=[{document_id:'d1',folder_id:'fa'},{document_id:'d2',folder_id:'fa'},{document_id:'d3',folder_id:'fa1'},{document_id:'d4',folder_id:'fb'},...MANY.map(d=>({document_id:d.id,folder_id:'fc'}))];
const FEW=[libDoc('d1',null),libDoc('d2',null),libDoc('d3',null)],FEW_ITEMS=[{document_id:'d1',folder_id:'fa'},{document_id:'d2',folder_id:'fa'},{document_id:'d3',folder_id:'fa1'}];
const node=(page,key)=>page.locator(`#documentList details[data-lu-node="${key}"]`);
const rowsIn=(page,key)=>node(page,key).locator(':scope > .lu-node-body > .lu-row');
const allRows=page=>page.locator('#documentList .lu-row');
// 머리를 누른 바로 그 일 안에서(다음 그림 틀 전) 속 줄 수를 읽는다: 펼쳐진 묶음이 빈 채로 그려지는 틀이 없어야 한다.
const pressAndCount=(page,key)=>page.evaluate(key=>{const d=[...document.querySelectorAll('#documentList details[data-lu-node]')].find(x=>x.dataset.luNode===key);d.querySelector(':scope > summary').click();return {open:d.open,rows:d.querySelectorAll(':scope > .lu-node-body > .lu-row').length,unfilled:d.querySelector(':scope > .lu-node-body').hasAttribute('data-lu-unfilled')}},key);

test.describe('업무 자료: 접힌 묶음 속은 펼칠 때 만든다 (폰 390)',()=>{
  test.use({hasTouch:true});

  test('접힌 묶음 속에는 줄이 없고, 머리를 누르면 그 순간 줄이 있다 · 닫았다 열어도 그대로',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS,group:'폴더'});
    await expect(node(page,'f:fa')).toBeAttached();
    await expect(node(page,'f:fa')).not.toHaveAttribute('open','');
    await expect(allRows(page)).toHaveCount(0);
    await expect(node(page,'f:fa').locator(':scope > .lu-node-body')).toHaveAttribute('data-lu-unfilled','');
    expect(await pressAndCount(page,'f:fa')).toEqual({open:true,rows:2,unfilled:false});
    await expect(rowsIn(page,'f:fa')).toHaveCount(2);
    await expect(rowsIn(page,'f:fa').first()).toBeVisible();
    expect(await childrenOf(page,'f:fa')).toEqual(expect.arrayContaining(['f:fa1','d1','d2']));
    // 안쪽 묶음은 아직 접힌 채 — 속이 없다.
    await expect(rowsIn(page,'f:fa1')).toHaveCount(0);
    await expect(allRows(page)).toHaveCount(2);
    // 닫았다 다시 열기: 줄 그대로(두 번 채우지 않는다).
    await node(page,'f:fa').locator(':scope > summary').tap();
    await expect(node(page,'f:fa')).not.toHaveAttribute('open','');
    expect(await pressAndCount(page,'f:fa')).toEqual({open:true,rows:2,unfilled:false});
    expect(errors).toEqual([]);
  });

  test('안쪽 묶음을 연 채 바깥을 닫았다 열면 안쪽 줄도 함께 있다 · 다시 그려도 열린 묶음만 채워진다',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS,group:'폴더'});
    await node(page,'f:fa').locator(':scope > summary').tap();
    await node(page,'f:fa1').locator(':scope > summary').tap();
    await expect(rowsIn(page,'f:fa1')).toHaveCount(1);
    await node(page,'f:fa').locator(':scope > summary').tap();
    await expect(node(page,'f:fa')).not.toHaveAttribute('open','');
    // 통째로 다시 그린다(다른 화면이 부르는 것과 같은 길) — 바깥은 접힌 채 속이 없고, 열면 안쪽(열린 채 기억됨) 줄까지 한 번에.
    await page.evaluate(()=>window.KPTULibrary.render());
    await expect(allRows(page)).toHaveCount(0);
    expect(await pressAndCount(page,'f:fa')).toEqual({open:true,rows:2,unfilled:false});
    await expect(rowsIn(page,'f:fa1')).toHaveCount(1);
    await expect(node(page,'f:fa1')).toHaveAttribute('open','');
    expect(errors).toEqual([]);
  });

  test('⋯ [펼치기]·[모두 펴기]·줄 드러내기 도우미도 같은 줄을 만든다',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS,group:'폴더'});
    await openFolderMenu(page,'f:fb');
    await folderMenuItem(page,'펼치기').tap();
    await expect(node(page,'f:fb')).toHaveAttribute('open','');
    await expect(rowsIn(page,'f:fb')).toHaveCount(1);
    await expect(rowsIn(page,'f:fb').first()).toBeVisible();
    // 깊은 자료 하나만 드러내기: 그 자료가 든 묶음만 열린다.
    const row=await revealLibraryRow(page,'d3');
    await expect(row).toBeVisible();
    await expect(node(page,'f:fa1')).toHaveAttribute('open','');
    await expandLibraryTree(page);
    // 모두 펴면 묶음마다 20줄까지 + 'n개 더 보기': 가 2 · 가-1 1 · 나 1 · 폴더 밖 1 · 다 20.
    await expect(allRows(page)).toHaveCount(25);
    await expect(node(page,'f:fc').locator('[data-lu-more]')).toHaveText(/290개 더 보기/);
    await expect(page.locator('#documentList [data-lu-unfilled]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('자료가 적으면(300건 이하) 전처럼 접힌 속도 만들어 둔다',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:FEW_ITEMS,docs:FEW,group:'폴더'});
    await expect(node(page,'f:fa')).toBeAttached();
    await expect(node(page,'f:fa')).not.toHaveAttribute('open','');
    await expect(allRows(page)).toHaveCount(FEW.length);
    await expect(page.locator('#documentList [data-lu-unfilled]')).toHaveCount(0);
    expect(await pressAndCount(page,'f:fa')).toEqual({open:true,rows:2,unfilled:false});
    expect(errors).toEqual([]);
  });

  test('[여러 개 고르기] → [전체]는 접힌 묶음 속 자료까지 고른다(자료 기준)',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,docs:DOCS,group:'폴더'});
    await libraryTopMenu(page,'select',{tap:true});
    await expect(page.locator('#librarySelectBar')).toBeVisible();
    await page.locator('#librarySelectAll').tap();
    await expect(page.locator('#librarySelectCount')).toHaveText(`${DOCS.length}개 선택됨 — 접힌 ${DOCS.length}개 포함`);
    // 고르는 중 머리 누르기 = 그 묶음째 고르기·풀기(펼치지 않는다) — 속이 문서에 없어도 그 안 자료가 풀린다.
    expect(await pressAndCount(page,'f:fb')).toEqual({open:false,rows:0,unfilled:true});
    await expect(page.locator('#librarySelectCount')).toHaveText(`${DOCS.length-1}개 선택됨 — 접힌 ${DOCS.length-1}개 포함`);
    expect(errors).toEqual([]);
  });
});

// 끌다 닫힌 폴더 위에 머물기(library-folders.js hoverOpen, 1초). 끌던 줄이 문서에 그대로 있어야 놓기·취소가 끝난다.
const holdOver=(page,from,key,ms)=>page.evaluate(async({from,key,ms})=>{
  const src=document.querySelector(`#documentList [data-lu-document="${from}"]`),nodeOf=()=>document.querySelector(`#documentList details[data-lu-node="${key}"]`),dt=new DataTransfer();
  const over=()=>{const el=nodeOf().querySelector(':scope > summary'),r=el.getBoundingClientRect();el.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+r.width/2,clientY:r.top+r.height/2}))};
  src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
  const end=performance.now()+ms;while(performance.now()<end&&!nodeOf().open){over();await new Promise(r=>setTimeout(r,60))}
  const out={open:nodeOf().open,rows:nodeOf().querySelectorAll(':scope > .lu-node-body > .lu-row').length,kept:src.isConnected};
  src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return out},{from,key,ms});
test.describe('업무 자료: 끌다 머물러 열기 (PC 1280)',()=>{
  test('찾기 나무(자료 300건 넘음): 속을 만들지 않은 접힌 폴더도 줄이 채워져 열린다',async({page})=>{
    const docs=DOCS.map(d=>({...d,title:'가상 자료 '+(d.id==='d4'?'아주 긴 이름 '.repeat(40):d.id)}));
    const {errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,docs,group:'폴더'});
    await (await screenFind(page)).fill('자료');
    await expect(node(page,'f:fb')).toHaveAttribute('open','');
    await node(page,'f:fb').locator(':scope > summary').click();
    await expect(node(page,'f:fb')).not.toHaveAttribute('open','');
    await page.evaluate(()=>window.KPTULibrary.render());
    await expect(node(page,'f:fb').locator(':scope > .lu-node-body')).toHaveAttribute('data-lu-unfilled','');
    expect(await holdOver(page,'d1','f:fb',8000)).toEqual({open:true,rows:1,kept:true});
    // 펼칠 때 만든 줄도 그때 재어, 잘린 긴 이름에 펼치기 단추가 붙는다.
    await expect(rowsIn(page,'f:fb').first().locator('[data-lu-expand]')).toBeVisible();
    expect(errors).toEqual([]);
  });
  test('탐색기 칸: 펼친 폴더 안의 닫힌 폴더 위에 머물러도 목록을 다시 그리지 않는다(끌던 줄 그대로)',async({page})=>{
    const {errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:FEW_ITEMS,docs:FEW,group:'폴더'});
    await node(page,'f:fa').locator(':scope > summary').click();
    await expect(node(page,'f:fa1')).toBeVisible();
    expect(await holdOver(page,'d1','f:fa1',1800)).toEqual({open:false,rows:0,kept:true});
    expect(errors).toEqual([]);
  });
});
