import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,menuButton,folderMenuItem,press} from './helpers/library-folder-server.mjs';
// FOLDSORT112: 업무 자료 폴더 ⋯ → [이름 순으로 정리]. 그 폴더 바로 안의 하위 폴더만 자연 정렬('2차' < '10차'), 순서 칸(sort_order) 저장,
// 새로고침해도 그대로, '… · 되돌리기'로 직전 순서. 하위 폴더가 하나뿐이면 그 줄이 없다. 이름은 모두 가짜.
const FOLDERS=[
  libFolder('par','top-a',{name:'가상 묶음',sort_order:1024}),
  libFolder('k10','top-a',{name:'가상 10차',parent_id:'par',sort_order:1024}),
  libFolder('k2','top-a',{name:'가상 2차',parent_id:'par',sort_order:2048}),
  libFolder('k1','top-a',{name:'가상 1차',parent_id:'par',sort_order:3072}),
  libFolder('kz','top-a',{name:'가상 하나',parent_id:'par',sort_order:4096}),
  libFolder('deep','top-a',{name:'가상 안쪽',parent_id:'k10',sort_order:1024}),
  libFolder('deep2','top-a',{name:'가상 가',parent_id:'k10',sort_order:2048}),
  libFolder('solo','top-a',{name:'가상 하나뿐',sort_order:2048}),
  libFolder('only','top-a',{name:'가상 혼자',parent_id:'solo',sort_order:1024}),
];
const kids=(s,pid)=>s.folders.filter(f=>f.parent_id===pid).sort((a,b)=>a.sort_order-b.sort_order).map(f=>f.id);
const line=page=>page.locator('#libraryFolderStatusLine');

for(const width of [1280,412])test.describe(`자료실 폴더 이름 순 정리 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`메뉴 줄 → 자연 정렬 저장 → 새로고침 유지 → 되돌리기, 하위의 하위는 그대로 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,group:'폴더'});
    expect(kids(s,'par')).toEqual(['k10','k2','k1','kz']);
    const deepBefore=JSON.stringify(s.folders.filter(f=>f.parent_id==='k10'));
    await press(page,menuButton(page,'f:par'),width);
    const items=await page.locator('#luFolderMenu button').allInnerTexts();
    const i=items.findIndex(t=>t.includes('색 선택…'));expect(items[i+1].trim()).toBe('이름 순으로 정리');
    const n0=s.writes.length;
    await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect.poll(()=>kids(s,'par')).toEqual(['k1','k2','k10','kz']);
    await expect(line(page)).toContainText('이름 순으로 정리했어요');
    expect(s.writes.slice(n0).every(w=>w.method==='PATCH'&&Object.keys(w.body).join()==='sort_order')).toBe(true);
    expect(JSON.stringify(s.folders.filter(f=>f.parent_id==='k10'))).toBe(deepBefore);
    // 새로고침해도 그대로(서버 값).
    await page.reload();await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    if((await page.locator('#libraryGroupBy').inputValue())!=='folder')await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
    expect(kids(s,'par')).toEqual(['k1','k2','k10','kz']);
    // 이미 이름 순이면 저장하지 않고 한 줄만.
    await expect(menuButton(page,'f:par')).toBeVisible();
    await press(page,menuButton(page,'f:par'),width);const n1=s.writes.length;
    await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect(line(page)).toContainText('이미 이름 순이에요');expect(s.writes.length).toBe(n1);
    expect(errors).toEqual([]);
  });

  test(`되돌리기: 직전 순서로 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,group:'폴더'});
    await press(page,menuButton(page,'f:par'),width);await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect.poll(()=>kids(s,'par')).toEqual(['k1','k2','k10','kz']);
    await line(page).locator('.lu-undo').click();await expect(line(page)).toContainText('되돌렸어요');
    await expect.poll(()=>kids(s,'par')).toEqual(['k10','k2','k1','kz']);
    expect(errors).toEqual([]);
  });

  test(`하위 폴더가 하나뿐이면 메뉴에 그 줄이 없다 ${width}`,async({page})=>{
    await bootLibrary(page,width,{folders:FOLDERS,group:'폴더'});
    await press(page,menuButton(page,'f:solo'),width);
    await expect(page.locator('#luFolderMenu')).toBeVisible();
    await expect(folderMenuItem(page,'이름 순으로 정리')).toHaveCount(0);
  });
});

// FOLDSORT2(사용자 결정 2026-12-15): [이름 순으로 정리]가 바로 안 파일·노트도 이름 순(자연 정렬)으로 저장한다 —
// 파일 = 연결 줄 순서 값(서버 함수 app_library_folder_order 한 번, 폴더는 '정한 순서'), 노트 = 노트 순서 값(metadata.order, 노트 화면과 같은 칸).
// 새로 불러와도 그 순서, 되돌리기 = 이전 값(값 없음)과 날짜순. 서버에 칸이 없으면(적용 전) 파일만 있는 폴더에는 줄이 없다. 이름은 모두 가짜.
import {noteServer,note,LA,LB,LB1,NA,N1} from './helpers/library-notes-server.mjs';
import {libDoc} from './helpers/library-folder-server.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';
const N5='00000000-0000-4000-8000-000000000205';
const SORT_FOLDERS=(ready=true)=>[libFolder(LA,null,{name:'가상 A',sort_order:1024,...(ready?{item_sort:null}:{})}),libFolder(LB,null,{name:'가상 B',sort_order:2048,...(ready?{item_sort:null}:{})}),
  libFolder(LB1,null,{name:'가상 B-1',parent_id:LB,sort_order:0,...(ready?{item_sort:null}:{})})];
const SORT_DOCS=[libDoc('d-10',null,{title:'가상 10차',document_date:'2026-12-01'}),libDoc('d-2',null,{title:'가상 2차',document_date:'2026-12-03'}),libDoc('d-1',null,{title:'가상 1차',document_date:'2026-11-01'})];
const SORT_ITEMS=[{document_id:'d-10',folder_id:LA},{document_id:'d-2',folder_id:LA},{document_id:'d-1',folder_id:LA}];
const withNotes=async(page,s)=>{await noteServer()(page,s);s.notes.push(note(N5,NA,'가상 3차','2026-12-02T01:00:00Z'))};
const bootSort=(page,width,ready=true)=>bootLibrary(page,width,{folders:SORT_FOLDERS(ready),items:SORT_ITEMS,docs:SORT_DOCS,group:'폴더',init:{viewPrefs:{library_two:false}},before:withNotes});
const enterLA=async(page,width)=>{if(width>=761)await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`));else{const d=page.locator(`#documentList details[data-lu-node="f:${LA}"]`);if(!(await d.evaluate(x=>x.open)))await d.locator('> summary').click();await expect(d).toHaveAttribute('open','')}};
// 폴더 메뉴: PC는 왼쪽 나무 줄 우클릭(들어간 폴더 줄은 오른쪽 칸에 없음), 폰은 그 폴더 머리 ⋯.
const openLAMenu=async(page,width)=>{if(width>=761)await page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`).click({button:'right'});else await press(page,menuButton(page,'f:'+LA),width);await expect(page.locator('#luFolderMenu')).toBeVisible()};
const rowKeys=(page,width)=>page.locator(width>=761?'#documentList .lu-row':`#documentList details[data-lu-node="f:${LA}"] .lu-row`).evaluateAll(xs=>xs.filter(x=>x.checkVisibility()).map(x=>x.dataset.luDocument?'d:'+x.dataset.luDocument:'n:'+x.dataset.luNote));
const DATE_ORDER=['n:'+N1,'d:d-2','n:'+N5,'d:d-10','d:d-1'],NAME_ORDER=['d:d-1','d:d-2','n:'+N5,'d:d-10','n:'+N1];
const savedOrder=s=>[...s.items.filter(x=>x.folder_id===LA).map(x=>['d:'+x.document_id,x.sort_order??null]),...s.notes.filter(n=>n.metadata.folder_id===NA).map(n=>['n:'+n.id,n.metadata.order??null])].sort((a,b)=>(a[1]??0)-(b[1]??0)).map(x=>x[0]);

for(const width of [1280,412])test.describe(`자료실 폴더 이름 순 정리 — 파일·노트 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`파일·노트를 이름 순으로 저장 → 새로고침 유지 → 되돌리기는 날짜순 ${width}`,async({page})=>{
    const {s,errors}=await bootSort(page,width);
    await enterLA(page,width);
    await expect.poll(()=>rowKeys(page,width)).toEqual(DATE_ORDER);
    await openLAMenu(page,width);
    await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect(line(page)).toContainText('이름 순으로 정리했어요');
    // 화면은 바로 바뀌고 서버 쓰기는 뒤에서 이어진다(요청 3885) — 다 들어간 뒤를 본다.
    await expect.poll(()=>rowKeys(page,width)).toEqual(NAME_ORDER);await expect.poll(()=>savedOrder(s)).toEqual(NAME_ORDER);
    // 서버: 파일은 함수 한 번(폴더 '정한 순서' + 파일 값), 노트는 노트 순서 값 — 한 벌의 값(1024 간격)으로 섞여 이름 순.
    expect(s.orderCalls.length).toBe(1);expect(s.orderCalls[0].p_manual).toBe(true);
    expect(s.folders.find(f=>f.id===LA).item_sort).toBe('manual');
    expect(s.items.find(x=>x.document_id==='d-1').sort_order).toBe(1024);expect(s.notes.find(n=>n.id===N1).metadata.order).toBe(5120);
    expect(s.notes.find(n=>n.id===N1).metadata.folder_id).toBe(NA,'노트 폴더는 그대로');
    expect(s.folders.find(f=>f.id===LB).item_sort,'다른 폴더는 그대로').toBe(null);
    await expect.poll(()=>rowKeys(page,width)).toEqual(NAME_ORDER);
    // 새로 불러와도 그 순서(서버 값).
    await page.reload();await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    if((await page.locator('#libraryGroupBy').inputValue())!=='folder')await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
    await enterLA(page,width);
    await expect.poll(()=>rowKeys(page,width)).toEqual(NAME_ORDER);
    // 이미 이름 순이면 저장하지 않고 한 줄만.
    await openLAMenu(page,width);
    const calls=s.orderCalls.length,patches=s.noteWrites.length;
    await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect(line(page)).toContainText('이미 이름 순이에요');
    expect(s.orderCalls.length).toBe(calls);expect(s.noteWrites.length).toBe(patches);
    expect(errors).toEqual([]);
  });

  test(`되돌리기: 이전 값(값 없음)과 날짜순으로 ${width}`,async({page})=>{
    const {s,errors}=await bootSort(page,width);
    await enterLA(page,width);
    await openLAMenu(page,width);await press(page,folderMenuItem(page,'이름 순으로 정리'),width);
    await expect(line(page)).toContainText('이름 순으로 정리했어요');
    await line(page).locator('.lu-undo').click();await expect(line(page)).toContainText('되돌렸어요');
    expect(s.folders.find(f=>f.id===LA).item_sort).toBe(null);
    expect(s.items.filter(x=>x.folder_id===LA).every(x=>x.sort_order==null)).toBe(true);
    expect(s.notes.filter(n=>n.metadata.folder_id===NA).every(n=>!('order'in n.metadata))).toBe(true);
    await expect.poll(()=>rowKeys(page,width)).toEqual(DATE_ORDER);
    expect(errors).toEqual([]);
  });
});

test.describe('자료실 폴더 이름 순 정리 — 정리 뒤 새로 들어온 파일·적용 전 서버',()=>{
  test('정리한 폴더에 새로 옮겨 온 파일은 맨 위(값 없음), 다른 폴더로 옮긴 파일은 값이 비워진다',async({page})=>{
    const docs=[...SORT_DOCS,libDoc('d-new',null,{title:'가상 0차',document_date:'2026-10-01'})];
    const {s,errors}=await bootLibrary(page,1280,{folders:SORT_FOLDERS(),items:[...SORT_ITEMS,{document_id:'d-new',folder_id:LB}],docs,group:'폴더',init:{viewPrefs:{library_two:false}},before:withNotes});
    await enterLA(page,1280);
    await openLAMenu(page,1280);await press(page,folderMenuItem(page,'이름 순으로 정리'),1280);
    await expect(line(page)).toContainText('이름 순으로 정리했어요');
    await expect.poll(()=>savedOrder(s)).toEqual(NAME_ORDER); // 뒤에서 하는 저장이 끝난 뒤
    // 다른 기기에서 옮긴 것처럼 서버 줄을 바꾸고 다시 불러온다(옮기면 서버가 값을 비움).
    Object.assign(s.items.find(x=>x.document_id==='d-new'),{folder_id:LA,sort_order:null});
    Object.assign(s.items.find(x=>x.document_id==='d-2'),{folder_id:LB,sort_order:null});
    await page.reload();await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    if((await page.locator('#libraryGroupBy').inputValue())!=='folder')await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
    await enterLA(page,1280);
    await expect.poll(()=>rowKeys(page,1280)).toEqual(['d:d-new','d:d-1','n:'+N5,'d:d-10','n:'+N1]);
    expect(errors).toEqual([]);
  });
  test('서버에 순서 칸이 아직 없으면(적용 전) 하위 폴더가 없는 폴더에는 그 줄이 없다',async({page})=>{
    const {s}=await bootSort(page,1280,false);
    await openLAMenu(page,1280);
    await expect(page.locator('#luFolderMenu')).toBeVisible();
    await expect(folderMenuItem(page,'이름 순으로 정리')).toHaveCount(0);
    expect(s.orderCalls||[]).toEqual([]);
  });
});
