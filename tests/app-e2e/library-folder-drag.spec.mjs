import {test,expect} from '@playwright/test';
import {expandLibraryTree,libraryNodeHead,libraryTopMenu} from './helpers/library-tree.mjs';
import {bootLibrary,libFolder,libDoc,childrenOf} from './helpers/library-folder-server.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';
// LIB-폴더탐색기 화면 ②(docs/design/library-tree.md 12절): 끌어 옮기기(폴더 보기는 프로젝트 틀과 무관), 놓을 곳 점선 표시,
// '옮겼어요 · 되돌리기', 여러 자료 한꺼번에 끌기, 화면 가장자리 자동 스크롤, 폰 길게 누르기(잡아 옮기기·떼면 고르기·세로 스크롤과 구분).
const FOLDERS=[libFolder('fa','top-a',{name:'가상 A',sort_order:1024}),libFolder('fc','child-a1',{name:'가상 C',parent_id:'fa',sort_order:0}),libFolder('fn',null,{name:'가상 N',sort_order:2048})];
const ITEMS=[{document_id:'a-1',folder_id:'fc'},{document_id:'n-1',folder_id:'fa'}];
const head=key=>`#documentList details[data-lu-node="${key}"] > summary`;
const row=id=>`[data-lu-document="${id}"]`;
const line=page=>page.locator('#libraryFolderStatusLine');
// S69-28 LIB-한칸탐색기: PC 한 칸 폴더 보기는 탐색기(왼쪽 나무 | 오른쪽 지금 자리 내용). 맨 위 자리는 왼쪽 나무 '자료실 전체' 줄, 폴더는 나무 줄로도 놓는다.
const nav=id=>`#libraryFolderNav [data-lu-nav="${id}"]`;
const go=async(page,id)=>{await treeEnter(page.locator(nav(id)));await expect(page.locator(nav(id))).toHaveAttribute('aria-current','true')};
// 찾는 글자가 있으면 한 칸 목록은 예전 나무 목록(찾은 것을 펼쳐 보임) — 펼친 폴더 안 줄에 놓기·머물면 열림 규칙은 거기서 본다.
const treeList=async page=>{await (await screenFind(page)).fill('자료');await expect(page.locator('#documentList details[data-lu-node="x:out"]')).toBeAttached()};
async function dragTo(page,from,to,{edge='middle'}={}){
  await page.evaluate(({from,to,edge})=>{
    const src=document.querySelector(from),dst=document.querySelector(to),dt=new DataTransfer(),r=dst.getBoundingClientRect();
    const y=edge==='top'?r.top+2:edge==='bottom'?r.bottom-2:r.top+r.height/2,x=r.left+r.width/2;
    src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
    const over=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y});dst.dispatchEvent(over);
    window.__luDropAllowed=over.defaultPrevented;window.__luDropClass=dst.className;
    dst.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
    src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
  },{from,to,edge});
  return page.evaluate(()=>({allowed:window.__luDropAllowed,cls:window.__luDropClass}));
}

test.describe('PC 1280 폴더 보기 끌어 옮기기',()=>{
  test('자료를 다른 프로젝트 폴더로·폴더 밖으로, 놓을 곳 표시, 되돌리기, 자료의 프로젝트는 그대로',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await expandLibraryTree(page);
    await expect(page.locator(row('a-2'))).toHaveAttribute('draggable','true');await expect(page.locator(head('f:fa'))).toHaveAttribute('draggable','true');
    // a1-1(프로젝트 child-a1)을 폴더 A(top-a 틀)로: 틀이 달라도 놓을 수 있다. 놓을 곳에는 점선 표시가 붙는다.
    let r=await dragTo(page,row('a1-1'),head('f:fa'));expect(r.allowed).toBe(true);expect(r.cls).toContain('lu-drop-into');
    await expect.poll(()=>s.items.find(x=>x.document_id==='a1-1')?.folder_id).toBe('fa');
    await expect(line(page)).toContainText('옮겼어요');await expect(line(page).locator('.lu-undo')).toHaveText('되돌리기');
    expect(s.docs.find(d=>d.id==='a1-1').project_id).toBe('child-a1');
    await line(page).locator('.lu-undo').click();await expect(line(page)).toContainText('되돌렸어요');// 서버 쪽 반영만이 아니라 화면의 되돌리기 끝(다시 불러오기까지)을 기다린다. 끝나기 전 다음 끌기는 처리 중이라 무시된다.
    await expect.poll(()=>s.items.some(x=>x.document_id==='a1-1')).toBe(false);
    // 이미 들어 있는 폴더(나무 줄)에는 놓을 수 없다. 폴더 안 자료를 나무 '자료실 전체'(맨 위)에 놓으면 폴더에서 나온다.
    await go(page,'fa');
    r=await dragTo(page,row('n-1'),nav('fa'));expect(r.allowed).toBe(false);
    r=await dragTo(page,row('n-1'),nav(''));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.items.some(x=>x.document_id==='n-1')).toBe(false);
    await expect(line(page)).toContainText('옮겼어요');
    // 폴더 밖 자료는 맨 위('자료실 전체')에 놓을 수 없다.
    await go(page,'');
    r=await dragTo(page,row('a-2'),nav(''));expect(r.allowed).toBe(false);
    expect(errors).toEqual([]);
  });

  test('폴더를 다른 폴더 안으로·맨 위로 옮기고 되돌리기, 3단·자기 아래는 놓을 수 없음, 같은 상위 안 순서 바꾸기',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await expandLibraryTree(page);
    // 가상 N(프로젝트 없음)을 가상 A 안으로: 틀이 달라도 된다.
    let r=await dragTo(page,head('f:fn'),head('f:fa'));expect(r.allowed).toBe(true);expect(r.cls).toContain('lu-drop-into');
    await expect.poll(()=>s.folders.find(f=>f.id==='fn').parent_id).toBe('fa');
    await expect(line(page)).toContainText('폴더를 옮겼어요');
    await line(page).locator('.lu-undo').click();await expect(line(page)).toContainText('되돌렸어요');// 서버 쪽 반영만이 아니라 화면의 되돌리기 끝(다시 불러오기까지)을 기다린다. 끝나기 전 다음 끌기는 처리 중이라 무시된다.
    await expect.poll(()=>s.folders.find(f=>f.id==='fn').parent_id).toBeNull();
    // 자기 아래(가상 C는 가상 A 안)로 A를 넣을 수는 없다(나무에서 A를 펼쳐 C 줄에).
    await page.locator('#libraryFolderNav [data-lu-nav-tog="fa"]').click();
    const n=s.writes.length;r=await dragTo(page,head('f:fa'),nav('fc'));expect(r.allowed).toBe(false);expect(s.writes.length).toBe(n);
    // 안에 있는 가상 C를 맨 위(나무 '자료실 전체')로.
    await go(page,'fa');
    r=await dragTo(page,head('f:fc'),nav(''));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.folders.find(f=>f.id==='fc').parent_id).toBeNull();
    await expect(line(page)).toContainText('폴더를 옮겼어요');// 서버 반영 뒤에도 앱은 다시 불러오는 중(처리 중)이라 다음 끌기를 무시한다. 끝 신호 = 상태 줄 글.
    // 같은 상위(맨 위) 안에서 N을 A 앞(위 끝)으로.
    await go(page,'');
    r=await dragTo(page,head('f:fn'),head('f:fa'),{edge:'top'});expect(r.allowed).toBe(true);expect(r.cls).toContain('lu-drop-before');
    await expect.poll(()=>s.folders.filter(f=>!f.parent_id).sort((a,b)=>a.sort_order-b.sort_order)[0].id).toBe('fn');
    await expect(line(page)).toContainText('순서를 바꿨어요');
    expect(errors).toEqual([]);
  });

  test('선택한 자료 여러 개를 한꺼번에 끌어 폴더로 옮기고 한 번에 되돌린다',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await expandLibraryTree(page);
    await libraryTopMenu(page,'select');
    await page.locator('[data-lu-pick="a-2"]').check();await page.locator('[data-lu-pick="a1-1"]').check();
    const r=await dragTo(page,row('a-2'),head('f:fn'));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.items.filter(x=>x.folder_id==='fn').map(x=>x.document_id).sort()).toEqual(['a-2','a1-1']);
    await expect(line(page)).toContainText(/옮겼어요 2개 → .+ 폴더/);
    await line(page).locator('.lu-undo').click();await expect(line(page)).toContainText('되돌렸어요');// 서버 쪽 반영만이 아니라 화면의 되돌리기 끝(다시 불러오기까지)을 기다린다. 끝나기 전 다음 끌기는 처리 중이라 무시된다.
    await expect.poll(()=>s.items.filter(x=>x.folder_id==='fn').length).toBe(0);
    expect(errors).toEqual([]);
  });

  // LIB-폴더로올리기(2026-10-30 사용자 결정): 폴더 묶기에서는 바깥 파일을 폴더 줄에 놓아 그 폴더로 올린다(library-folder-upload-drop.spec.mjs).
  // 그 밖의 묶기(사업영역)에서는 지금처럼 폴더 줄에 표시가 생기지 않는다(화면 끌어놓기 그대로).
  test('안에서 시작한 끌기만 본다: 폴더 묶기가 아니면 바깥 파일을 끌어 올 때(Files) 폴더 표시가 생기지 않는다',async({page})=>{
    const {errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'사업영역'});
    await expandLibraryTree(page);
    const marked=await page.evaluate(sel=>{const dst=document.querySelector(sel),dt=new DataTransfer();dt.items.add(new File(['x'],'x.pdf'));const r=dst.getBoundingClientRect();
      dst.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+5,clientY:r.top+r.height/2}));return dst.className},head('f:fa'));
    expect(marked).not.toMatch(/lu-drop-/);
    expect(errors).toEqual([]);
  });

  test('화면 가장자리 가까이 끌면 목록이 저절로 움직인다',async({page})=>{
    const docs=Array.from({length:60},(_,i)=>libDoc('m-'+i,null));
    const {errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:[],docs,group:'폴더'});
    await expandLibraryTree(page);
    await page.setViewportSize({width:1280,height:420});
    const top=()=>page.locator(row('m-0')).evaluate(el=>el.getBoundingClientRect().top);
    const before=await top();
    await page.evaluate(sel=>{const src=document.querySelector(sel),dt=new DataTransfer();src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      window.__luOver=setInterval(()=>document.querySelector('#documentList').dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:300,clientY:innerHeight-8})),30)},row('m-0'));
    await expect.poll(top,{timeout:5000}).toBeLessThan(before-60);
    await page.evaluate(()=>{clearInterval(window.__luOver);document.querySelector('#documentList').dispatchEvent(new DragEvent('dragend',{bubbles:true}))});
    expect(errors).toEqual([]);
  });
});

test.describe('폰 390 길게 누르기',()=>{
  test.use({hasTouch:true});
  const center=async(page,sel)=>page.locator(sel).evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}});
  // 줄 위에 '최근 올린 파일' 칸이 생겨 목록이 화면 밖으로 밀릴 수 있으므로, 길게 누르기 전에 그 줄을 화면 안으로 가져온다.
  const centerView=async(page,sel)=>{await page.locator(sel).scrollIntoViewIfNeeded();return center(page,sel)};
  const touch=async(cdp,type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p.x,y:p.y,id:i}))});
  test('누른 채 움직이면 놓은 폴더로 옮기고, 움직이지 않고 떼면 선택 모드 + 그 줄 선택(메뉴는 ⋯), 짧게 움직이면 스크롤로 본다',async({page})=>{
    const {s,errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await expandLibraryTree(page);
    const cdp=await page.context().newCDPSession(page);
    // 1) 자료 줄을 길게 누르고 폴더 A 머리까지 끌어 놓기.
    await page.locator(row('a-2')).scrollIntoViewIfNeeded();
    let from=await center(page,row('a-2'));
    await touch(cdp,'touchStart',[from]);await page.waitForTimeout(700);
    await expect(page.locator(row('a-2'))).toHaveClass(/lu-grabbed/);
    const to=await center(page,head('f:fa'));
    for(const f of [0.25,0.5,0.75,1])await touch(cdp,'touchMove',[{x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f}]);
    await expect(page.locator(head('f:fa'))).toHaveClass(/lu-drop-into/);
    await touch(cdp,'touchEnd',[]);
    await expect.poll(()=>s.items.find(x=>x.document_id==='a-2')?.folder_id).toBe('fa');
    await expect(line(page)).toContainText('옮겼어요');
    // 2) S69 LONGPRESS-선택(사용자 11/24): 폴더 머리를 길게 눌렀다가 그대로 떼면 메뉴가 아니라 선택 모드 + 그 폴더 안 자료 모두 선택.
    //    FOLDMOVE112: 폴더 머리는 폴더째 고른다(+ 안 자료 표시) — [폴더로 옮기기]가 폴더를 옮기고 안 파일이 따라간다.
    await expandLibraryTree(page);
    from=await centerView(page,head('f:fa')+' .lu-node-name');
    await touch(cdp,'touchStart',[from]);await page.waitForTimeout(700);await touch(cdp,'touchEnd',[]);
    await expect(page.locator('#librarySelectBar')).toBeVisible();
    await expect(page.locator('#librarySelectCount')).toHaveText(/^폴더 1 · 파일 [1-9]\d* 선택됨/);
    await expect(page.locator('#luFolderMenu')).toBeHidden();
    await expect(page.locator(head('f:fa')+' [data-lu-pick-node]')).toBeChecked();
    // 3) 선택 모드에서 자료 줄을 길게 눌렀다가 그대로 떼면 그 줄을 더한다(메뉴 없음, 자료는 열리지 않는다). 다시 길게 눌러도 풀리지 않는다.
    await expandLibraryTree(page);
    from=await centerView(page,row('a1-1')+' .lu-row-title');
    await touch(cdp,'touchStart',[from]);await page.waitForTimeout(700);await touch(cdp,'touchEnd',[]);
    await expect(page.locator(row('a1-1')+' [data-lu-pick]')).toBeChecked();
    from=await centerView(page,row('a1-1')+' .lu-row-title');
    await touch(cdp,'touchStart',[from]);await page.waitForTimeout(700);await touch(cdp,'touchEnd',[]);
    await expect(page.locator(row('a1-1')+' [data-lu-pick]')).toBeChecked();
    await expect(page.locator('#luMorePanel')).toBeHidden();
    await expect(page.locator('#documentModal')).toBeHidden();
    // 메뉴는 줄 오른쪽 ⋯로 연다.
    await page.locator(row('a1-1')+' [data-lu-menu]').click();
    await expect(page.locator('#luMorePanel')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('#librarySelectBar')).toBeHidden();
    // 4) 누르자마자 세로로 움직이면(스크롤) 잡히지 않는다.
    from=await centerView(page,row('a1-1')+' .lu-row-title');
    await touch(cdp,'touchStart',[from]);await touch(cdp,'touchMove',[{x:from.x,y:from.y-40}]);await page.waitForTimeout(700);
    await expect(page.locator('#documentList .lu-grabbed')).toHaveCount(0);
    await touch(cdp,'touchEnd',[]);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
  // S69-74: 메뉴(줄 ⋯·폴더 ⋯)를 Esc로 닫자마자 Esc로 선택 모드를 끄면, 메뉴의 뒤로가기와 선택 모드 겹의 뒤로가기가 겹쳐 자료실 밖(앞 화면)까지 갔다.
  // 두 Esc를 한 번에(뒤로가기가 도착하기 전) 보내도 자료실·목록 그대로, 선택 모드만 꺼진다.
  test('메뉴를 닫은 바로 뒤 선택 모드를 꺼도 자료실에 그대로(줄 ⋯·폴더 ⋯)',async({page})=>{
    const {errors}=await bootLibrary(page,390,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await expandLibraryTree(page);
    const cdp=await page.context().newCDPSession(page);
    const twoEsc=()=>page.evaluate(()=>{const k=()=>document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));k();k()});
    for(const menu of [{open:row('a1-1')+' [data-lu-menu]',panel:'#luMorePanel'},{open:head('f:fa')+' [data-lu-node-menu]',panel:'#luFolderMenu'}]){
      const from=await centerView(page,row('a1-1')+' .lu-row-title');
      await touch(cdp,'touchStart',[from]);await page.waitForTimeout(700);await touch(cdp,'touchEnd',[]);
      await expect(page.locator('#librarySelectBar')).toBeVisible();
      await page.locator(menu.open).click();
      await expect(page.locator(menu.panel)).toBeVisible();
      await twoEsc();
      await expect(page.locator('#librarySelectBar')).toBeHidden();
      await expect(page.locator(menu.panel)).toBeHidden();
      await expect.poll(()=>new URL(page.url()).searchParams.get('view')).toBe('library');
      await expect(page.locator('#libraryView')).toBeVisible();
      await expect(page.locator(row('a1-1'))).toBeVisible();
    }
    expect(errors).toEqual([]);
  });
});

// LIB-정리보충 ④(10:41): 열린 폴더 안의 자료 줄 위에 놓아도 그 폴더로(놓일 폴더 전체를 칠함), '폴더 밖' 자료 줄이면 폴더 밖으로.
// 10:42: 끄는 채 닫힌 폴더 위에 1초 머물면 저절로 열린다(목록을 다시 그리지 않아 끌기가 끊기지 않음).
test.describe('PC 1280 자료 줄 위에 놓기·머물면 열림',()=>{
  test('열린 폴더 안 자료 줄 위에 놓으면 그 폴더로, 폴더 밖 줄이면 폴더 밖으로',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await treeList(page);await expandLibraryTree(page);
    const over=await page.evaluate(({from,to})=>{
      const src=document.querySelector(from),dst=document.querySelector(to),dt=new DataTransfer(),r=dst.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      const ev=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y});dst.dispatchEvent(ev);
      const group=document.querySelector('#documentList details[data-lu-node="f:fa"]').classList.contains('lu-drop-group');
      dst.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
      return {allowed:ev.defaultPrevented,group};
    },{from:row('a-2'),to:row('n-1')});
    expect(over).toEqual({allowed:true,group:true});
    await expect.poll(()=>s.items.find(x=>x.document_id==='a-2')?.folder_id).toBe('fa');
    await expect(line(page)).toContainText('옮겼어요');
    // 폴더 밖 자료 줄(a1-1) 위에 폴더 안 자료(a-1)를 놓으면 폴더 밖으로.
    await treeList(page);await expandLibraryTree(page);
    const r=await dragTo(page,row('a-1'),row('a1-1'));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.items.some(x=>x.document_id==='a-1')).toBe(false);
    // 같은 폴더 안 다른 줄 위(이미 그 폴더)는 놓을 수 없다.
    await treeList(page);await expandLibraryTree(page);
    const same=await dragTo(page,row('n-1'),row('a-2'));expect(same.allowed).toBe(false);
    expect(errors).toEqual([]);
  });
  // S59-9 LIB-펼친폴더안놓기: 두 칸 보기에 같은 규칙을 넓히면서 한 칸 목록은 그대로인지 — 여러 겹 열린 폴더면 가장 가까운(안쪽) 폴더, 표시는 그 폴더 머리.
  test('한 칸 목록 그대로: 여러 겹 열린 폴더 안 자료 줄 위에 놓으면 안쪽 폴더로, 이미 든 폴더는 놓을 수 없음',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await treeList(page);await expandLibraryTree(page);
    await expect(page.locator('#documentList [data-lu-two]')).toHaveCount(0);
    const r=await dragTo(page,row('a1-1'),row('a-1'));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.items.find(x=>x.document_id==='a1-1')?.folder_id).toBe('fc');
    await expect(line(page)).toContainText('옮겼어요 1개 → 가상 C 폴더');
    await treeList(page);await expandLibraryTree(page);
    const same=await dragTo(page,row('a1-1'),row('a-1'));expect(same.allowed).toBe(false);
    expect(errors).toEqual([]);
  });
  test('끄는 채 닫힌 폴더 위에 1초 머물면 열리고, 바로 지나가면 열리지 않는다',async({page})=>{
    const {errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    // 찾기 목록(나무)에서는 머물면 열린다. 탐색기 칸의 폴더 줄은 펼치지 않는 줄이라 열리지 않는다(아래 끝).
    await treeList(page);await libraryNodeHead(page,'f:fa').click();
    await expect.poll(()=>page.locator('#documentList details[data-lu-node="f:fa"]').evaluate(d=>d.open)).toBe(false);await expect(page.locator(row('a-2'))).toBeVisible();
    const result=await page.evaluate(async({from,fa,out})=>{
      const src=document.querySelector(from),dt=new DataTransfer(),at=sel=>{const el=document.querySelector(sel),r=el.getBoundingClientRect();return {el,x:r.left+r.width/2,y:r.top+r.height/2}};
      const over=({el,x,y})=>el.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
      const isOpen=()=>document.querySelector('#documentList details[data-lu-node="f:fa"]').open;
      src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      // 폴더 A 위를 잠깐 지나 '폴더 밖' 머리로: A는 열리지 않는다.
      over(at(fa));await new Promise(r=>setTimeout(r,300));over(at(out));await new Promise(r=>setTimeout(r,1300));
      const passed=isOpen();
      // 다시 A 위에 머물면 열린다. 1초 머무름 타이머가 돌 시간을 고정으로 두지 않고, 열릴 때까지(최대 8초) 본다. 느린 CI에서도 같다.
      over(at(fa));
      for(let i=0;i<160&&!isOpen();i++)await new Promise(r=>setTimeout(r,50));
      const out2={fa:isOpen(),fn:passed};
      src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return out2;
    },{from:row('a-2'),fa:head('f:fa'),out:head('x:out')});
    expect(result).toEqual({fa:true,fn:false});
    // 탐색기 칸(찾는 글자 없음): 폴더 줄 위에 오래 머물러도 열리지 않는다(놓으면 그 폴더 안).
    await (await screenFind(page)).fill('');await expect(page.locator('#libraryFolderNav')).toBeVisible();await expect(page.locator('#documentList details[data-lu-node="f:fa"][data-lu-enter]')).toBeAttached();
    const stay=await page.evaluate(async({from,fa})=>{const src=document.querySelector(from),dt=new DataTransfer(),el=document.querySelector(fa),r=el.getBoundingClientRect();
      src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
      for(let i=0;i<30;i++){el.dispatchEvent(new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));await new Promise(res=>setTimeout(res,60))}
      const open=document.querySelector('#documentList details[data-lu-node="f:fa"]').open;src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));return open},{from:row('a-2'),fa:head('f:fa')});
    expect(stay).toBe(false);
    expect(errors).toEqual([]);
  });
});
