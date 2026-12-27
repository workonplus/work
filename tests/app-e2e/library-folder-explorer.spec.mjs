import {toggleLibraryCategory,readLibraryCategories} from './helpers/library-categories.mjs';
import {test,expect} from '@playwright/test';
import {expandLibraryTree,libraryNode,libraryNodeHead} from './helpers/library-tree.mjs';
import {bootLibrary,libFolder,libDoc,childrenOf,menuButton,folderMenuItem,press,openMove,moveFolder,moveEnabledNames,movePicker,pickMove} from './helpers/library-folder-server.mjs';
import { treeEnter } from './helpers/tree-enter.mjs';
// LIB-폴더탐색기 화면 ①(docs/design/library-tree.md 12절): 묶기 '폴더'(프로젝트와 상관없는 폴더 나무), 폴더 메뉴(이름 바꾸기 F2·안에 새 폴더·접기/펼치기·폴더 지우기),
// 줄 안 이름 바꾸기, 빈 곳 우클릭 [새 폴더], 틀을 넘는 옮기기(DB 적용 전에는 '준비 중' 안내).
const FOLDERS=[libFolder('fa','top-a',{name:'가상 A',sort_order:1024}),libFolder('fc','child-a1',{name:'가상 C',parent_id:'fa',sort_order:0}),libFolder('fn',null,{name:'가상 N',sort_order:2048})];
const ITEMS=[{document_id:'a-1',folder_id:'fc'},{document_id:'n-1',folder_id:'fa'}];
const tops=page=>page.locator('#documentList > details').evaluateAll(xs=>xs.map(x=>x.dataset.luNode));
const noScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
const count=(page,key)=>libraryNodeHead(page,key).locator('.lu-node-count');
// LIB-위쪽한줄: 묶기는 고르기 상자 [폴더 ▾](#libraryGroupBy, select) 하나.
const pickGroup=(page,label)=>page.locator('#libraryGroupBy').selectOption({label});
const groupNow=page=>page.locator('#libraryGroupBy option:checked');
// S69-28 LIB-한칸탐색기: 넓은 화면(600px~) 폴더 보기 한 칸은 탐색기 — 목록은 지금 자리 바로 안 폴더 줄 + 자료 줄('폴더 밖' 묶음 머리 없음, 폴더 밖 자료는 맨 위에 바로).
// 폰은 맨 위 = 나무(폴더 밖 묶음 + 폴더), 폴더 안 = 탐색기 칸. TOP(width) = 맨 위 목록의 묶음 열쇠.
const wideOf=width=>width>=600;
const TOP=width=>wideOf(width)?['f:fa','f:fn']:['x:out','f:fa','f:fn'];
const rowsHere=page=>page.locator('#documentList > [data-lu-document]').evaluateAll(xs=>xs.map(x=>x.dataset.luDocument));

for(const width of [390,1280])test.describe(`폴더 보기 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`묶기 '폴더': 프로젝트와 무관한 나무, 맨 위 '폴더 밖', 건수·들여쓰기 ${width}`,async({page},info)=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS});
    await pickGroup(page,'폴더');await expect(groupNow(page)).toHaveText('폴더');
    expect(await tops(page)).toEqual(TOP(width));
    if(wideOf(width)){
      // 탐색기: 맨 위 = 맨 위 폴더 줄 + 폴더 밖 자료 줄. '폴더 밖'은 왼쪽 나무 줄(회색 점선 폴더). 폴더 줄은 닫힌 폴더 그림, 건수는 그 안 전체.
      expect((await rowsHere(page)).sort()).toEqual(['a-2','a1-1']);
      await expect(page.locator('#libraryFolderNav [data-lu-nav="x:out"] .ft-name')).toHaveText('폴더 밖');
      await expect(page.locator('#libraryFolderNav [data-lu-nav="x:out"] .tree-ico-outside svg path[stroke-dasharray]')).toHaveCount(1);
      await expect(libraryNodeHead(page,'f:fa').locator('.lu-folder-emoji .lu-fe-closed')).toBeVisible();
      await expect(count(page,'f:fa')).toHaveText('폴더 1 · 파일 1');await expect(count(page,'f:fn')).toHaveText('0');
      await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="fa"]'));
      expect(await tops(page)).toEqual(['f:fc']);expect(await rowsHere(page)).toEqual(['n-1']);
      // S69-68(사용자 11/24 20:09): 오른쪽 폴더 줄 누르기 = 그 자리 펼치기(들어가지 않음). 들어가기는 왼쪽 나무.
      await page.locator('#documentList details[data-lu-node="f:fc"] > summary').click();
      await expect(page.locator('#documentList details[data-lu-node="f:fc"]')).toHaveAttribute('open','');
      await expect(page.locator('#documentList details[data-lu-node="f:fc"] [data-lu-document="a-1"]')).toBeVisible();
      expect(await tops(page)).toEqual(['f:fc']);
      await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="fc"]'));
      await expect.poll(()=>tops(page)).toEqual([]);expect(await rowsHere(page)).toEqual(['a-1']);
      await pickGroup(page,'사업영역');await expandLibraryTree(page);
      expect(await childrenOf(page,'p:none')).toContain('n-1');expect(await childrenOf(page,'f:fa')).toEqual([]);
      expect(await page.locator('#libraryView').evaluate(v=>{const c=v.cloneNode(true);c.querySelectorAll('.lu-node-name,[data-lu-document]').forEach(x=>x.remove());return c.innerText})).not.toContain('프로젝트');
      await pickGroup(page,'폴더');
      expect(s.writes).toEqual([]);expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
      return;
    }
    await expect(libraryNodeHead(page,'x:out').locator('.lu-node-name')).toHaveText('폴더 밖');
    // FOLDER-나무새기준: 폴더 묶기의 폴더 줄은 ▸ 대신 공용 닫힌/열린 폴더 그림, '폴더 밖'은 회색 점선 폴더 그림(S51-25).
    await expect(libraryNodeHead(page,'x:out').locator('.lu-folder-emoji .tree-ico-outside svg path[stroke-dasharray]')).toHaveCount(1);await expect(libraryNodeHead(page,'x:out').locator('.lu-folder-emoji')).toHaveText('');await expect(libraryNodeHead(page,'f:fa').locator('.lu-folder-emoji .lu-fe-closed')).toBeVisible();
    await expect(libraryNodeHead(page,'f:fa').locator('.lu-folder-emoji .lu-fe-closed')).toHaveAttribute('data-ft-shape','closed');await expect(libraryNodeHead(page,'f:fa').locator('.lu-fe-open')).toBeHidden();
    // 들어올 때는 모두 접힘(결정 D13). 폴더 안 폴더는 프로젝트가 달라도 parent_id를 따른다. 건수는 그 안 전체.
    await expect(page.locator('#documentList details[open]')).toHaveCount(0);
    await expect(count(page,'x:out')).toHaveText('2');await expect(count(page,'f:fa')).toHaveText('폴더 1 · 파일 1');await expect(count(page,'f:fn')).toHaveText('0');
    await expandLibraryTree(page);
    expect(await childrenOf(page,'x:out')).toEqual(['a-2','a1-1']);
    expect(await childrenOf(page,'f:fa')).toEqual(['f:fc','n-1']);expect(await childrenOf(page,'f:fc')).toEqual(['a-1']);
    await expect(libraryNode(page,'f:fc')).toHaveAttribute('style',/--lu-depth:\s*1/);
    // 프로젝트 묶기에서는 틀이 다른 연결(n-1은 프로젝트 없음인데 폴더 fa는 top-a)을 '폴더에 없는 것'으로 본다(이전 동작 그대로).
    await pickGroup(page,'사업영역');await expandLibraryTree(page);
    expect(await childrenOf(page,'p:none')).toContain('n-1');expect(await childrenOf(page,'f:fa')).toEqual([]);
    // S52-05 B LIB-사업영역글자: 자료실 화면 글자에 '프로젝트'가 남아 있지 않다(저장 값 project_id는 그대로).
    // 시험 자료 이름(가짜 사업영역 '고아 하위 프로젝트' 등, 사용자가 붙인 이름)은 빼고 화면 글자만 본다.
    expect(await page.locator('#libraryView').evaluate(v=>{const c=v.cloneNode(true);c.querySelectorAll('.lu-node-name,[data-lu-document]').forEach(x=>x.remove());return c.innerText})).not.toContain('프로젝트');
    await pickGroup(page,'폴더');
    expect(s.writes).toEqual([]);
    expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
    if(width<761)await page.screenshot({path:info.outputPath('folder-view-390.png'),fullPage:true});
  });

  // LIB-폴더묶기기억(2026-10-26 사용자 결정 '기억'): 폴더 묶기도 다른 묶기와 똑같이 서버(library_view.group_by)에 저장하고, 다른 기기에서도 폴더로 열린다.
  test(`폴더 묶기를 서버에 기억해 다른 기기에서도 폴더로 열린다 ${width}`,async({page,browser})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS});
    await pickGroup(page,'폴더');
    await expect.poll(()=>(s.profilePatches||[]).length,{timeout:5000}).toBe(1);
    expect(s.profilePatches[0]).toEqual({library_view:{group_by:'folder'}});expect(s.libraryView).toEqual({group_by:'folder'});
    const other=await browser.newPage();
    try{
      const o=await bootLibrary(other,width,{state:s});
      await expect(groupNow(other)).toHaveText('폴더');
      expect(await tops(other)).toEqual(TOP(width));
      // 다른 묶기로 바꾸면 그 값으로 바뀐다(폴더도 다른 값과 똑같이 덮어쓴다).
      await pickGroup(other,'사업영역');
      await expect.poll(()=>s.libraryView?.group_by,{timeout:5000}).toBe('project');
      expect(o.errors).toEqual([]);
    }finally{await other.close()}
    expect(s.writes).toEqual([]);expect(errors).toEqual([]);
  });

  test(`기억된 폴더 묶기는 폴더 표를 읽은 뒤 폴더로 열린다 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,init:{libraryView:{group_by:'folder'}}});
    // 폴더 표가 읽히므로 폴더로 열린다.
    await expect(groupNow(page)).toHaveText('폴더');
    expect(s.profilePatches||[]).toEqual([]);expect(errors).toEqual([]);
  });

  test(`DB 적용 전 서버에서도 화면이 깨지지 않는다: 폴더는 이번 방문만, 종류 칩 기억은 그대로 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,init:{libraryViewNoFolder:true,libraryView:{group_by:'month'}}});
    await pickGroup(page,'폴더');
    await expect.poll(()=>(s.profilePatches||[]).length,{timeout:5000}).toBe(2);
    // 첫 요청은 검사에 거절되고(400), 폴더만 빼고 앞서 기억한 묶기 그대로 다시 보낸다.
    expect(s.profilePatches[0]).toEqual({library_view:{group_by:'folder'}});expect(s.profilePatches[1]).toEqual({library_view:{group_by:'month'}});
    expect(s.libraryView).toEqual({group_by:'month'});
    await expect(groupNow(page)).toHaveText('폴더');expect(await tops(page)).toEqual(TOP(width));
    // 폴더 보기에서 분류를 바꿔도 기억은 저장된다(폴더 때문에 막히지 않음).
    const st=await readLibraryCategories(page),name=st.names[0];// LIB-위쪽한줄: 분류는 [분류 ▾] 창
    const before=st.all||st.on.includes(name);
    await toggleLibraryCategory(page,name);
    await expect.poll(()=>s.libraryView?.categories_off?.includes(name),{timeout:5000}).toBe(before);
    expect(s.libraryView.group_by).toBe('month');
    await expect(groupNow(page)).toHaveText('폴더');
    expect(s.writes).toEqual([]);expect(errors).toEqual([]);
  });

  test(`폴더 메뉴: 이름 바꾸기 F2·안에 새 폴더·접기/펼치기·구분선·폴더 삭제, 폴더 밖 ⋯는 새 폴더만 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    await press(page,menuButton(page,'f:fa'),width);
    // S69-28: 탐색기(넓은 화면 한 칸)의 폴더 줄은 펼치지 않고 들어가므로 [펼치기·접기] 줄이 없다.
    // UI-폴더이름펼치기(사용자 11/24 18:09): 폴더 이름 누르기는 펼치기·접기만이라 [이 폴더로 들어가기]가 첫 줄.
    await expect(page.locator('#luFolderMenu button')).toHaveText(['이 폴더로 들어가기','새 폴더','이름 바꾸기F2','폴더로 옮기기…','색 선택…',...(wideOf(width)?[]:['펼치기']),'정돈 제안','삭제']);
    await expect(page.locator('#luFolderMenu hr[role="separator"]')).toHaveCount(2); // V91-MU1 ③ 폴더 줄 ⋯ 한 표: 곁 항목 묶음 앞 + [삭제] 앞
    // 구분선은 [폴더 지우기] 바로 앞.
    await expect(page.locator('#luFolderMenu > :nth-last-child(2)')).toHaveAttribute('role','separator');
    if(wideOf(width)){await page.keyboard.press('Escape');expect(s.writes).toEqual([]);expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);return}
    await press(page,folderMenuItem(page,'펼치기'),width);await expect(libraryNode(page,'f:fa')).toHaveAttribute('open','');
    await press(page,menuButton(page,'f:fa'),width);await expect(folderMenuItem(page,'접기')).toBeVisible();
    await press(page,folderMenuItem(page,'접기'),width);await expect(libraryNode(page,'f:fa')).not.toHaveAttribute('open','');
    // 폴더 밖 줄의 ⋯는 [새 폴더]만.
    await press(page,menuButton(page,'x:out'),width);await expect(page.locator('#luFolderMenu button')).toHaveText(['새 폴더','전체 선택']);await page.keyboard.press('Escape');
    expect(s.writes).toEqual([]);expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
  });

  test(`새 폴더: 폴더 밖에서는 맨 위(프로젝트 틀 없음), 폴더 안에서는 그 폴더 아래(상위와 같은 틀) ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    // 넓은 화면 탐색기는 '폴더 밖' 묶음 머리가 없으므로 맨 위 ⋯ [새 폴더](맨 위에서 = 폴더 밖).
    if(wideOf(width)){await press(page,page.locator('#libraryTopMenuBtn'),width);await press(page,page.locator('#luTopMenu [data-lu-top="folder"]'),width)}
    else{await press(page,menuButton(page,'x:out'),width);await press(page,folderMenuItem(page,'새 폴더'),width)}
    await expect(page.locator('#libraryFolderHint')).toContainText('폴더 밖(맨 위)에 만들어요');await expect(page.locator('#libraryFolderHint')).toContainText('Drive 폴더는 바뀌지 않아요');
    await page.locator('#libraryFolderName').fill('가상 새것');await page.keyboard.press('Enter');await expect(page.locator('#libraryFolderModal')).toBeHidden();
    await expect.poll(()=>s.writes.at(-1)).toEqual({table:'folders',method:'POST',id:null,body:{workspace_id:'workspace-1',project_id:null,parent_id:null,name:'가상 새것',sort_order:3072}});
    const made=s.folders.at(-1).id;await expect.poll(()=>tops(page)).toEqual([...TOP(width),'f:'+made]);
    await press(page,menuButton(page,'f:fn'),width);await press(page,folderMenuItem(page,'새 폴더'),width);
    await page.locator('#libraryFolderName').fill('가상 안');await page.keyboard.press('Enter');await expect(page.locator('#libraryFolderModal')).toBeHidden();
    await expect.poll(()=>s.writes.at(-1)?.body).toMatchObject({project_id:null,parent_id:'fn',name:'가상 안'});
    if(wideOf(width))await expect(page.locator('#libraryFolderNav [data-lu-nav-tog="fn"]')).toHaveAttribute('aria-expanded','false'); // 왼쪽 나무의 그 폴더에 펼치기 그림이 생긴다(들어가지 않음)
    else await expect(libraryNode(page,'f:fn')).toHaveAttribute('open','');
    expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
  });

  test(`줄 안 이름 바꾸기: F2·메뉴로 입력칸, Enter 저장·Esc 취소·빈 이름 거절, 되돌리기 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    const input=libraryNodeHead(page,'f:fn').locator('input.lu-folder-rename'),name=libraryNodeHead(page,'f:fn').locator('.lu-node-name');
    // 메뉴 → 입력칸(글자 전체 선택), 창은 뜨지 않는다. Esc는 아무것도 저장하지 않는다.
    await press(page,menuButton(page,'f:fn'),width);await press(page,folderMenuItem(page,'이름 바꾸기'),width);
    await expect(input).toBeFocused();await expect(input).toHaveValue('가상 N');await expect(page.locator('#libraryFolderModal')).toBeHidden();
    expect(await input.evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length)).toBe(true);
    await input.fill('다른 이름');await page.keyboard.press('Escape');await expect(input).toHaveCount(0);await expect(name).toHaveText('가상 N');await expect(libraryNode(page,'f:fn')).not.toHaveAttribute('open','');expect(s.writes).toEqual([]);
    // F2(줄에 초점) → Enter 저장. 입력칸 안의 Space는 토글을 열지 않는다.
    await libraryNodeHead(page,'f:fn').focus();await page.keyboard.press('F2');await expect(input).toBeFocused();
    await page.keyboard.type(' 가 나');await expect(libraryNode(page,'f:fn')).not.toHaveAttribute('open','');
    await input.fill('  가상 새 이름 ');await page.keyboard.press('Enter');
    await expect(name).toHaveText('가상 새 이름');expect(s.writes).toEqual([{table:'folders',method:'PATCH',id:'fn',body:{name:'가상 새 이름'}}]);
    await expect(libraryNodeHead(page,'f:fn')).toBeFocused();
    await expect(page.locator('#libraryFolderStatusLine')).toContainText('이름을 바꿨어요');
    await page.locator('#libraryFolderStatusLine .lu-undo').click();await expect(name).toHaveText('가상 N');await expect.poll(()=>s.writes.at(-1)).toEqual({table:'folders',method:'PATCH',id:'fn',body:{name:'가상 N'}});
    // 빈 이름은 저장하지 않고 한 줄로 알린다. 바깥을 누르면(blur) 저장한다.
    const writes=s.writes.length;
    await libraryNodeHead(page,'f:fn').focus();await page.keyboard.press('F2');await input.fill('   ');await page.keyboard.press('Enter');
    await expect(page.locator('#libraryFolderStatusLine')).toHaveText('폴더 이름은 1~40자로 써 주세요.');expect(s.writes.length).toBe(writes);await expect(name).toHaveText('가상 N');
    await libraryNodeHead(page,'f:fn').focus();await page.keyboard.press('F2');await input.fill('가상 바깥');await (width<=760?page.locator('#appView > .mobile-shell-header > [data-mobile-view-name]').click():page.locator('#libraryView .lu-search-row').click({position:{x:1,y:1}}))/* 바깥 누르기(LIB-위쪽한줄: 위 줄 빈 곳. V93-FT1: 폰은 [폴더 ▾][분류 ▾]가 앱 머리 줄로 올라가 그 줄이 비면 접히므로 앱 머리 줄 제목) */;
    await expect(name).toHaveText('가상 바깥');await expect.poll(()=>s.writes.at(-1)?.body).toEqual({name:'가상 바깥'});
    expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
  });

  test(`틀을 넘는 옮기기(폴더 보기): 자료 ⋯ 폴더로 옮기기…·폴더 옮기기…는 모든 폴더가 후보, DB 적용 뒤에는 되고 자료의 프로젝트는 그대로 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더',dbFree:true});
    await expandLibraryTree(page);
    await openMove(page,'a-2',width);
    expect(await moveEnabledNames(page)).toEqual(['가상 A','가상 C','가상 N']);
    await pickMove(page,'fn',width);await expect(movePicker(page)).toHaveCount(0);
    await expect.poll(()=>s.writes.at(-1)).toEqual({table:'items',method:'POST',id:null,body:{document_id:'a-2',folder_id:'fn',workspace_id:'workspace-1'}});
    if(wideOf(width)){await expect(page.locator('#documentList > [data-lu-document="a-2"]')).toHaveCount(0);await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="fn"]'));await expect(page.locator('#documentList > [data-lu-document="a-2"]')).toBeAttached();await page.locator('#libraryFolderNav [data-lu-nav=""]').click()}
    else await expect(page.locator('#documentList details[data-lu-node="f:fn"] [data-lu-document="a-2"]')).toBeAttached();
    expect(s.docs.find(d=>d.id==='a-2').project_id).toBe('top-a');expect(s.patches).toEqual([]);
    // 폴더를 다른 틀의 폴더 안으로(맨 위 폴더 fn → fc 아래): 3단 안이라 허용.
    await press(page,menuButton(page,'f:fn'),width);await press(page,folderMenuItem(page,'폴더로 옮기기…'),width);
    // S69-62: 폴더 옮기기도 [파일] '옮길 곳' 창 — 갈 수 있는 곳은 가상 A·가상 A › 가상 C(자기는 막힘, 맨 위는 지금 자리).
    expect(await moveEnabledNames(page)).toEqual(['가상 A','가상 C']);
    await press(page,moveFolder(page,'fc'),width);await expect(movePicker(page).locator('.fx-dest-at')).toHaveText('업무 자료 › 가상 A › 가상 C');
    await press(page,movePicker(page).locator('[data-fx-dest-go]'),width);await expect(movePicker(page)).toHaveCount(0);
    await expect.poll(()=>s.writes.at(-1)).toMatchObject({table:'folders',method:'PATCH',id:'fn',body:{parent_id:'fc'}});
    expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
  });

  test(`DB 적용 전에는 틀을 넘는 옮기기가 '준비 중'으로 안내되고 화면은 그대로, 같은 틀 안 옮기기는 된다 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더',dbFree:false});
    await expandLibraryTree(page);
    await openMove(page,'a-2',width);
    await pickMove(page,'fn',width);
    await expect(page.locator('#kptuNotice.error')).toContainText('아직 준비 중이에요');await expect(page.locator('#libraryFolderStatusLine')).not.toContainText('옮겼어요'); // 요청 3885: 화면이 먼저 옮겨지고, 거절되면 제자리로 + 공용 실패 알림
    await expect(movePicker(page)).toHaveCount(0);
    expect(s.items.map(x=>x.document_id).sort()).toEqual(['a-1','n-1']);
    await expect(page.locator(wideOf(width)?'#documentList > [data-lu-document="a-2"]':'#documentList details[data-lu-node="x:out"] [data-lu-document="a-2"]')).toBeAttached();
    // 같은 틀(top-a) 안: a-2 → fa 는 된다.
    await openMove(page,'a-2',width);
    await pickMove(page,'fa',width);await expect(movePicker(page)).toHaveCount(0);
    await expect.poll(()=>s.items.find(x=>x.document_id==='a-2')?.folder_id).toBe('fa');
    // 폴더를 다른 틀 폴더 아래로 옮기려는 시도(fn → fa)도 같은 안내.
    await press(page,menuButton(page,'f:fn'),width);await press(page,folderMenuItem(page,'폴더로 옮기기…'),width);await pickMove(page,'fa',width);
    await expect(page.locator('#kptuNotice.error')).toContainText('아직 준비 중이에요');expect(s.folders.find(f=>f.id==='fn').parent_id).toBeNull();
    expect(errors).toEqual([]);
  });

  // STAB111(#4417): 실패 알림('준비 중')이 보이자마자 다시 옮겨도 그 옮기기가 된다. 전: 알림을 먼저 띄우고 목록을 다시 읽는 동안(바쁨)
  // 들어온 다음 옮기기를 아무 말 없이 버렸다 — 다시 읽기가 늦는 바쁜 기기에서 '같은 틀 안 옮기기'가 안 됨. 여기서는 다시 읽기를 일부러 늦춘다.
  test(`'준비 중' 알림 직후 다시 읽기가 늦어도 바로 한 같은 틀 안 옮기기는 된다 ${width}`,async({page})=>{
    let slow=false;
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,group:'폴더',dbFree:false,before:async p=>{
      await p.route(u=>/\/rest\/v1\/app_library_folder(s|_items)$/.test(new URL(u).pathname),async route=>{
        if(slow&&route.request().method()==='GET'){slow=false;await new Promise(r=>setTimeout(r,1500));}
        return route.fallback();
      });
    }});
    await expandLibraryTree(page);
    await openMove(page,'a-2',width);
    slow=true;
    await pickMove(page,'fn',width);
    await expect(page.locator('#kptuNotice.error')).toContainText('아직 준비 중이에요');
    await openMove(page,'a-2',width);
    await pickMove(page,'fa',width);await expect(movePicker(page)).toHaveCount(0);
    await expect.poll(()=>s.items.find(x=>x.document_id==='a-2')?.folder_id).toBe('fa');
    expect(errors).toEqual([]);
  });
});

test.describe('빈 곳 우클릭(PC)',()=>{
  test.use({hasTouch:false});
  // S69-28 LIB-한칸탐색기: 탐색기 칸의 빈 곳 = 지금 자리(맨 위·들어간 폴더)의 빈 자리 메뉴 — 지금 자리 자료가 있으면 [전체 선택]도(옛 '폴더 밖' ⋯ [전체 선택] 자리).
  test('빈 곳 = 지금 자리 메뉴: 목록 바탕은 [새 폴더][파일 업로드][정돈 제안][모두 선택], 자료 줄·폴더 줄 우클릭은 그 줄 메뉴',async({page})=>{
    const {s,errors}=await bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,group:'폴더'});
    const ctx=(x,y)=>page.evaluate(([x,y])=>document.querySelector('#documentList').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:x,clientY:y})),[x,y]);
    await ctx(420,360);
    await expect(page.locator('#luAreaMenu')).toBeVisible();await expect(page.locator('#luAreaMenu button')).toHaveText(['새 폴더','파일 업로드','폴더째 업로드','정돈 제안','모두 선택','여러 개 선택']);
    const box=await page.locator('#luAreaMenu').boundingBox();expect(Math.abs(box.x-420)).toBeLessThan(40);expect(Math.abs(box.y-360)).toBeLessThan(40);
    // [모두 선택] = 지금 자리(맨 위 = 폴더 밖) 자료 모두 고른 선택 모드.
    await page.locator('#luAreaMenu').getByRole('button',{name:'모두 선택',exact:true}).click();
    await expect(page.locator('#documentList .lu-row input.lu-pick:checked')).toHaveCount(2);
    await page.keyboard.press('Escape'); // S70-64b: [✕] 대신 Esc
    // 파일 줄 위 우클릭은 [새 폴더]를 열지 않는다(파일 ⋯ 메뉴).
    await page.locator('#documentList [data-lu-document="a-2"]').click({button:'right'});
    await expect(page.locator('#luAreaMenu')).toBeHidden();await expect(page.locator('#luMorePanel')).toBeVisible();await page.keyboard.press('Escape');
    // 폴더 줄 우클릭 = 그 줄의 ⋯ 메뉴(공용 우클릭 규칙).
    await libraryNodeHead(page,'f:fn').click({button:'right',position:{x:40,y:8}});
    await expect(page.locator('#luFolderMenu button').first()).toContainText('이 폴더로 들어가기');await expect(page.locator('#luFolderMenu button').nth(1)).toHaveText('새 폴더');await expect(page.locator('#luFolderMenu button').nth(2)).toContainText('이름 바꾸기');await page.keyboard.press('Escape'); // UI-폴더이름펼치기: 첫 줄 = 들어가기
    // 들어간 폴더의 빈 곳도 같은 메뉴(그 폴더 자리).
    await treeEnter(page.locator('#libraryFolderNav [data-lu-nav="fa"]'));
    await ctx(700,600);
    await expect(page.locator('#luAreaMenu button')).toHaveText(['새 폴더','파일 업로드','폴더째 업로드','정돈 제안','모두 선택','여러 개 선택']);await page.keyboard.press('Escape');
    expect(s.writes).toEqual([]);expect(errors).toEqual([]);
  });

  // LIB-폴더100단 ②(2026-10-28 10:34): 깊은 폴더는 [이 폴더로 들어가기](PC는 폴더 줄 두 번 누르기도) → 그 폴더만 보이고 위치 줄 '자료실 › …'.
  // 위치 줄의 칸을 누르면 그 단계로, '자료실'은 처음 목록으로. 들어간 폴더의 들여쓰기는 그 폴더 기준 0단부터. 묶기를 바꾸면 처음으로.
});

for(const width of [390,1280])test.describe(`폴더 들어가기 ${width}`,()=>{
  test.use({hasTouch:width<761});
  test(`폴더 들어가기와 위치 줄 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS});
    await pickGroup(page,'폴더');
    const path=page.locator('#libraryPath');
    await expect(path).toHaveCount(0);
    await press(page,menuButton(page,'f:fa'),width);await press(page,folderMenuItem(page,'이 폴더로 들어가기'),width);
    // S69-28 LIB-한칸탐색기: 들어간 폴더는 탐색기 칸 — 그 폴더 바로 안 폴더 줄(0단) + 자료 줄. 지금 폴더 줄(제목)은 없고 위치 줄 끝이 지금 폴더(폰도 굵게 한 번).
    await expect.poll(()=>tops(page)).toEqual(['f:fc']);expect(await rowsHere(page)).toEqual(['n-1']);
    await expect(libraryNode(page,'f:fc')).toHaveAttribute('style',/--lu-depth:\s*0/);
    const here=(...n)=>['‹업무 자료',...(width>=761?n.slice(0,-1):n)].join('›'); // UI-중복제목(요청 4515): 넓은 탐색기 위치 줄은 지금 폴더(왼쪽 나무 강조)를 빼고 위 단계까지만
    await expect(path).toBeVisible();await expect(path).toHaveText(here('가상 A'));if(width>=761){await expect(path.locator('[aria-current="location"]')).toHaveCount(0);await expect(page.locator('#libraryFolderNav .ft-current')).toContainText('가상 A')}else await expect(path.locator('[aria-current="location"]')).toHaveText('가상 A');
    // S69-68: 안의 폴더 줄 누르기 = 그 자리 펼치기(위치 줄 그대로). 한 단계 더는 ⋯ [이 폴더로 들어가기].
    await press(page,libraryNodeHead(page,'f:fc'),width);
    await expect(libraryNode(page,'f:fc')).toHaveAttribute('open','');
    await expect(path).toHaveText(here('가상 A'));
    await press(page,menuButton(page,'f:fc'),width);await press(page,folderMenuItem(page,'이 폴더로 들어가기'),width);
    await expect.poll(()=>tops(page)).toEqual([]);expect(await rowsHere(page)).toEqual(['a-1']);
    await expect(path).toHaveText(here('가상 A','가상 C'));
    // 위치 줄의 '가상 A'를 누르면 그 단계로.
    await path.getByRole('button',{name:'가상 A'}).click();await expect.poll(()=>tops(page)).toEqual(['f:fc']);await expect(path).toHaveText(here('가상 A'));
    // '자료실'을 누르면 처음 목록.
    await path.getByRole('button',{name:'업무 자료'}).click();await expect.poll(()=>tops(page)).toEqual(TOP(width));await expect(path).toBeHidden();
    // 들어간 채 묶기를 바꾸면 처음으로 돌아오고 위치 줄은 사라진다.
    await press(page,menuButton(page,'f:fn'),width);await press(page,folderMenuItem(page,'이 폴더로 들어가기'),width);await expect(path).toHaveText(here('가상 N'));expect(await tops(page)).toEqual([]);
    await pickGroup(page,'사업영역');await expect(path).toBeHidden();await pickGroup(page,'폴더');expect(await tops(page)).toEqual(TOP(width));
    // 프로젝트 묶기의 폴더 메뉴에는 [이 폴더로 들어가기]가 없다(폴더 보기 전용).
    expect(s.writes).toEqual([]);expect(await noScroll(page)).toBe(true);expect(errors).toEqual([]);
  });

  // LIB-폴더100단(10:34): 들어간 폴더에서 뒤로가기(폰 갤럭시 뒤로·브라우저 뒤로) = 한 단계 위. 맨 위에 닿으면 처음 목록, 자료실에 남는다.
  test(`폴더 안에서 뒤로가기는 한 단계 위 ${width}`,async({page})=>{
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS});
    await pickGroup(page,'폴더');
    const path=page.locator('#libraryPath');
    await press(page,menuButton(page,'f:fa'),width);await press(page,folderMenuItem(page,'이 폴더로 들어가기'),width);
    const here=(...n)=>['‹업무 자료',...(width>=761?n.slice(0,-1):n)].join('›'); // UI-중복제목(요청 4515): 넓은 탐색기 위치 줄은 지금 폴더(왼쪽 나무 강조)를 빼고 위 단계까지만
    await expect(path).toHaveText(here('가상 A'));
    await press(page,menuButton(page,'f:fc'),width);await press(page,folderMenuItem(page,'이 폴더로 들어가기'),width);
    await expect(path).toHaveText(here('가상 A','가상 C'));
    await page.goBack();
    await expect(path).toHaveText(here('가상 A'));expect(await tops(page)).toEqual(['f:fc']);
    await expect(page).toHaveURL(/[?&]folder=fa(?:&|$)/);
    await page.goBack();
    await expect(path).toBeHidden();await expect.poll(()=>tops(page)).toEqual(TOP(width));
    await expect(page).not.toHaveURL(/[?&]folder=/);await expect(page.locator('#libraryView')).toBeVisible();
    expect(s.writes).toEqual([]);expect(errors).toEqual([]);
  });

  // LIB-정리보충(10:34): '폴더 밖'이 비면 그 줄은 없고, 맨 위 새 폴더는 맨 위 폴더 메뉴 [맨 위에 새 폴더](UI-폴더이름펼치기 11/24부터 첫 줄 [이 폴더로 들어가기] 다음).
  test(`폴더 밖이 비면 그 줄 없음·맨 위에 새 폴더 ${width}`,async({page})=>{
    const items=[...ITEMS,{document_id:'a-2',folder_id:'fn'},{document_id:'a1-1',folder_id:'fa'}];
    const {s,errors}=await bootLibrary(page,width,{folders:FOLDERS,items,group:'폴더'});
    expect(await tops(page)).toEqual(['f:fa','f:fn']);
    await press(page,menuButton(page,'f:fa'),width);
    // 넓은 화면 탐색기는 '폴더 밖' 머리가 늘 없고 맨 위 ⋯·빈 자리 우클릭 [새 폴더]가 맨 위 자리라 폴더 메뉴에 [맨 위에 새 폴더]가 없다(S69-28).
    if(wideOf(width)){await expect(page.locator('#luFolderMenu button')).toHaveText(['이 폴더로 들어가기','새 폴더','이름 바꾸기F2','폴더로 옮기기…','색 선택…','정돈 제안','삭제']);await page.keyboard.press('Escape');await press(page,page.locator('#libraryTopMenuBtn'),width);await press(page,page.locator('#luTopMenu [data-lu-top="folder"]'),width)}
    // V91-MU1 ③: 폴더 메뉴의 [맨 위에 새 폴더]는 없앴다(라-6 '새 폴더 하나') — 폰도 맨 위 ⋯ [새 폴더]가 폴더 밖 자리.
    else{await expect(page.locator('#luFolderMenu button')).toHaveText(['이 폴더로 들어가기','새 폴더','이름 바꾸기F2','폴더로 옮기기…','색 선택…','펼치기','정돈 제안','삭제']);await page.keyboard.press('Escape');await press(page,page.locator('#libraryTopMenuBtn'),width);await press(page,page.locator('#luTopMenu [data-lu-top="folder"]'),width)}
    await expect(page.locator('#libraryFolderHint')).toContainText('폴더 밖(맨 위)에 만들어요');
    await page.locator('#libraryFolderName').fill('가상 새것');await page.keyboard.press('Enter');await expect(page.locator('#libraryFolderModal')).toBeHidden();
    await expect.poll(()=>s.writes.at(-1)).toMatchObject({table:'folders',method:'POST',body:{project_id:null,parent_id:null,name:'가상 새것'}});
    const made=s.folders.at(-1).id;await expect.poll(()=>tops(page)).toEqual(['f:fa','f:fn','f:'+made]);
    expect(errors).toEqual([]);
  });
});

// LIB-정리보충 ③(10:41): '폴더 밖' 비우기 — ⋯ [전체 고르기]로 폴더 밖 자료 모두 고르기, 자료마다 작은 폴더 추천 '📁 ○○?'(AI 없음, 제목 첫 낱말이 같은 자료가 든 폴더).
for(const width of [390,1280])test.describe(`폴더 밖 정리 ${width}`,()=>{test.use({hasTouch:width<761});test(`폴더 밖 전체 선택·폴더 추천 ${width}`,async({page})=>{
  const docs=[libDoc('a-1','top-a',{title:'임단협 1차 회의'}),libDoc('a-2','top-a',{title:'임단협 2차 회의'}),libDoc('a1-1','child-a1',{title:'성명 초안'}),libDoc('n-1',null,{title:'투쟁속보 10호'})];
  const {s,errors}=await bootLibrary(page,width,{docs,folders:FOLDERS,items:ITEMS,group:'폴더'});
  await expandLibraryTree(page);
  // a-2('임단협…')는 a-1이 든 '가상 C'를 추천. a1-1('성명…')은 같은 첫 낱말이 없어 추천 없음.
  const tip=page.locator('[data-lu-document="a-2"] [data-lu-suggest]');
  await expect(tip).toHaveText('가상 C?');await expect(tip.locator('svg')).toHaveCount(1);await expect(page.locator('[data-lu-document="a1-1"] [data-lu-suggest]')).toHaveCount(0);
  expect(await noScroll(page)).toBe(true);
  // 추천을 누르면 자료는 열리지 않고 그 폴더로 옮겨진다.
  await press(page,tip,width);
  await expect.poll(()=>s.items.find(x=>x.document_id==='a-2')?.folder_id).toBe('fc');
  await expect(page).toHaveURL(/view=library/);
  // ⋯ [전체 고르기] → 폴더 밖에 남은 자료(a1-1) 모두 골라진 선택 모드.
  // 넓은 화면 탐색기: '폴더 밖' 묶음 머리 대신 빈 자리 우클릭 [모두 선택](맨 위 = 폴더 밖 자료).
  if(wideOf(width)){await page.evaluate(()=>document.querySelector('#documentList').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true,cancelable:true,clientX:600,clientY:500})));await page.locator('#luAreaMenu').getByRole('button',{name:'모두 선택',exact:true}).click()}
  else{await press(page,menuButton(page,'x:out'),width);await press(page,folderMenuItem(page,'전체 선택'),width)}
  await expect(page.locator('#documentList .lu-row input.lu-pick:checked')).toHaveCount(1);
  await expect(page.locator('[data-lu-document="a1-1"] input.lu-pick')).toBeChecked();
  expect(errors).toEqual([]);
});});
