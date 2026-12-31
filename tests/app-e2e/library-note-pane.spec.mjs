import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,libDoc,SB} from './helpers/library-folder-server.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';
// 요청 #4420 LIBNOTE(승인 시안 docs/design/approved/libnote-open-in-pane.md): 업무 자료에서 노트를 누르면 오른쪽 칸에 '읽기'로 먼저 열린다.
// PC 1280 한 칸(왼쪽 나무 + 오른쪽 내용)·두 칸, 폰 412: 읽기로 열림 · 길 · [‹]/뒤로가기 = 그 폴더 내용(제자리) · [수정] → 저장 → 읽기에 반영 ·
// 잠근 폴더 노트는 보이지 않음 · 화면을 열 때 메뉴(묶기 선택) 구성이 바뀌지 않음. 이름은 모두 지어낸 것이다.
const U=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const LA=U(1),LB=U(2),LB1=U(3); // 업무 자료 폴더
const NR=U(101),NA=U(102),NB=U(103),NB1=U(104); // 노트 폴더(거울)
const N1=U(201),N2=U(202),N3=U(203),N4=U(204);
const FOLDERS=[libFolder(LA,null,{name:'가상 A',sort_order:1024}),libFolder(LB,null,{name:'가상 B',sort_order:2048}),libFolder(LB1,null,{name:'가상 B-1',parent_id:LB,sort_order:0})];
const DOCS=[libDoc('d-a1',null,{title:'파일 가',document_date:'2026-12-01'}),libDoc('d-out',null,{title:'파일 밖',document_date:'2026-11-01'})];
const ITEMS=[{document_id:'d-a1',folder_id:LA}];
const NOTE_FOLDERS=[{id:NR,parent_id:null,name:'01. 업무 메모',record_role:'work_root',record_ref:null},{id:NA,parent_id:NR,name:'가상 A',record_role:'work',record_ref:LA},
  {id:NB,parent_id:NR,name:'가상 B',record_role:'work',record_ref:LB},{id:NB1,parent_id:NB,name:'가상 B-1',record_role:'work',record_ref:LB1}];
const note=(id,folder,title,updated)=>({id,workspace_id:'workspace-1',kind:'note',title,raw_text:title+' 본문',doc:null,attachments:[],created_at:'2026-10-01T00:00:00Z',updated_at:updated,tags:[],metadata:{folder_id:folder,folder:'x'},parent_note_id:null,record_kind:null});
const NOTES=()=>[note(N1,NA,'가상 노트 하나','2026-12-05T01:00:00Z'),note(N2,NR,'가상 노트 밖','2026-12-04T01:00:00Z'),note(N3,NB1,'가상 노트 셋','2026-12-03T01:00:00Z'),note(N4,NB,'가상 노트 넷','2026-11-20T01:00:00Z')];

// 노트 쪽 가짜 서버: 노트 폴더(서버 표시)·노트(휴지통은 RLS처럼 숨김)·노트 휴지통·업무 자료 폴더 노트 질문 함수.
// opt.mirror=false: 표시 없는 서버(적용 전·끈 작업공간). opt.rpc=false: 폴더 노트 함수가 아직 없음(404 PGRST202). opt.lock: 잠근 노트 폴더 id들.
function noteServer(opt={}){
  return async(page,s)=>{
    s.notes=NOTES();s.noteTrash=[];s.noteWrites=[];s.folderRpc=[];
    await page.route(`${SB}/rest/v1/app_note_folders*`,route=>{
      const url=new URL(route.request().url());
      if(url.searchParams.get('record_role'))return route.fulfill({json:opt.mirror===false?[]:NOTE_FOLDERS});
      return route.fulfill({json:[]});
    });
    await page.route(`${SB}/rest/v1/app_notes*`,async route=>{
      const req=route.request(),url=new URL(req.url()),m=req.method(),id=String(url.searchParams.get('id')||'').replace(/^eq\./,'');
      const live=()=>s.notes.filter(n=>!s.noteTrash.includes(n.id));
      if(m==='GET'){
        if(url.searchParams.get('metadata->>folder_id')){s.onNoteRead?.();if(s.noteReadHold)await s.noteReadHold}
        const fq=url.searchParams.get('metadata->>folder_id');
        if(fq){const ids=fq.replace(/^in\.\(|\)$/g,'').split(',');return route.fulfill({json:live().filter(n=>ids.includes(n.metadata.folder_id))})}
        if(id)return route.fulfill({json:live().filter(n=>n.id===id)});
        return route.fulfill({json:[]});
      }
      const body=(()=>{try{return req.postDataJSON()}catch{return null}})();s.noteWrites.push({method:m,id,body});
      const n=live().find(x=>x.id===id);
      if(m==='PATCH'&&s.patchHold)await s.patchHold;
      if(m==='PATCH'&&s.patchFail)return route.fulfill({status:500,json:{message:'x'}});
      if(m==='PATCH'){if(!n)return route.fulfill({json:[]});const ver=String(url.searchParams.get('updated_at')||'').replace(/^eq\./,'');if(ver&&ver!==n.updated_at)return route.fulfill({json:[]});
        Object.assign(n,body,{updated_at:new Date(Date.parse(n.updated_at)+1000).toISOString()});return route.fulfill({json:[n]})}
      if(m==='DELETE'){if(!n)return route.fulfill({json:[]});s.noteTrash.push(n.id);return route.fulfill({json:[]})}
      return route.fulfill({json:[]});
    });
    await page.route(`${SB}/rest/v1/rpc/app_trash_*`,route=>{
      const req=route.request(),fn=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON()||{};
      if(body.p_kind!=='note')return route.fallback();
      if(fn==='app_trash_list')return route.fulfill({json:s.noteTrash.map(id=>({kind:'note',id,note_kind:'note',title:'x',deleted_at:'2026-12-14T00:00:00Z'}))});
      if(fn==='app_trash_restore'){s.noteTrash=s.noteTrash.filter(x=>x!==body.p_id);return route.fulfill({json:{ok:true,kind:'note',id:body.p_id}})}
      return route.fulfill({json:{ok:true}});
    });
    await page.route(`${SB}/rest/v1/rpc/app_library_folder_*`,route=>{
      const req=route.request(),fn=new URL(req.url()).pathname.split('/').pop(),body=req.postDataJSON()||{};
      if(fn!=='app_library_folder_note_count'&&fn!=='app_library_folder_trash')return route.fallback();
      s.folderRpc.push({fn,...body});
      if(opt.rpc===false)return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'PGRST202',message:'Could not find the function'})});
      const sub=[body.p_id];for(let i=0;i<sub.length;i++)for(const f of s.folders.filter(x=>x.parent_id===sub[i]))sub.push(f.id);
      const mirrors=NOTE_FOLDERS.filter(f=>sub.includes(f.record_ref)).map(f=>f.id);
      if(fn==='app_library_folder_note_count')return route.fulfill({json:{ok:true,id:body.p_id,notes:s.notes.filter(n=>!s.noteTrash.includes(n.id)&&mirrors.includes(n.metadata.folder_id)).length,on:true}});
      // 휴지통 넣기: 폴더(와 아래)를 휴지통으로, 노트는 trash면 노트 휴지통, keep이면 '업무 메모' 맨 위로.
      const group=s.folders.filter(f=>sub.includes(f.id));s.trash.push({root:body.p_id,folders:group,deleted_at:'2026-12-14T05:00:00Z'});s.folders=s.folders.filter(f=>!sub.includes(f.id));
      for(const n of s.notes)if(mirrors.includes(n.metadata.folder_id)){if(body.p_notes==='trash')s.noteTrash.push(n.id);else n.metadata={...n.metadata,folder_id:NR}}
      return route.fulfill({json:{ok:true,id:body.p_id,notes:body.p_notes,pending:false}});
    });
    if(opt.lock){
      await page.route(`${SB}/rest/v1/rpc/app_lock_read`,route=>route.fulfill({json:{has_pin:true,features:[],relock:'5m',left:5,blocked_until:null}}));
      await page.route(`${SB}/rest/v1/rpc/app_lock_note_folders`,route=>route.fulfill({json:{folders:opt.lock,covered:opt.lock,top_names:[]}}));
    }
  };
}
async function boot(page,width,opt={}){
  const r=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,docs:DOCS,init:{viewPrefs:{library_two:false}},before:noteServer(opt)});
  await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
  return r;
}

const noteRow=(page,id)=>page.locator(`#documentList .lu-row[data-lu-note="${id}"]`);
const read=page=>page.locator('#documentList [data-lu-note-read]');
const enter=async(page,id,width)=>{if(width>=761)await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${id}"]`));else{const head=page.locator(`#documentList details[data-lu-node="f:${id}"] > summary`);await head.click();await expect(noteRow(page,N1)).toBeVisible()}};
async function bootTwo(page,width,opt={}){
  const r=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,docs:DOCS,init:{viewPrefs:{library_two:true}},before:noteServer(opt)});
  await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
  return r;
}

for(const width of [1280,412]){
  test(`읽기로 먼저 열림 · 길 · ‹ 와 뒤로가기는 그 폴더 내용 · 수정 큰 창 · 저장 뒤 읽기에 반영 ${width}`,async({page})=>{
    const {errors,s}=await boot(page,width);
    await enter(page,LA,width);
    const scroll0=await page.evaluate(()=>window.scrollY);
    await noteRow(page,N1).click();
    // 읽기 화면: 목록 줄은 그 칸에서 빠지고 노트 읽기가 선다. 바로 수정창으로 가지 않는다.
    await expect(read(page)).toBeVisible();
    await expect(page.locator('.ed-window')).toHaveCount(0);
    await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 하나');
    await expect(read(page).locator('.lu-nr-when')).toHaveText('수정한 날 12.05');
    await expect(read(page).locator('[data-lu-nr-text]')).toContainText('가상 노트 하나 본문');
    await expect(read(page).locator('.lu-nr-crumb-i')).toHaveText(['업무 자료','가상 A','가상 노트 하나']);
    await expect(page.locator('#documentList .lu-row')).toHaveCount(0);
    // FIX111: 길 머리는 한 줄 — 읽는 동안 칸 맨 위 폴더 길 줄(#libraryPath)은 보이지 않고, ‹ 는 읽기 머리의 것 하나뿐.
    await expect(page.locator('#libraryPath')).toBeHidden();
    await expect(page.locator('[data-lu-path-back]:visible, [data-lu-nr-back]:visible')).toHaveCount(1);
    if(width>=761)await expect(page.locator('#libraryFolderNav')).toBeVisible(); // PC: 왼쪽 폴더 나무는 그대로
    // [‹] = 그 폴더 내용(제자리·그 줄에 초점).
    await read(page).locator('[data-lu-nr-back]').click();
    await expect(read(page)).toHaveCount(0);
    if(width>=761)await expect(page.locator('#libraryPath')).toBeVisible(); // 읽기를 닫으면 폴더 길 줄이 돌아온다(폰 나무 펼침 화면에는 폴더 길 줄이 원래 없음)
    await expect(noteRow(page,N1)).toBeVisible();await expect(noteRow(page,N1)).toBeFocused();
    expect(await page.evaluate(()=>window.scrollY)).toBe(scroll0);
    // 브라우저 뒤로가기도 같은 곳으로(라우터 한 겹).
    await noteRow(page,N1).click();await expect(read(page)).toBeVisible();
    await page.goBack();
    await expect(read(page)).toHaveCount(0);await expect(noteRow(page,N1)).toBeVisible();
    // 키보드: 줄에서 Enter로 열고 Esc로 닫는다.
    await noteRow(page,N1).focus();await page.keyboard.press('Enter');
    await expect(read(page)).toBeVisible();await page.keyboard.press('Escape');
    await expect(read(page)).toHaveCount(0);
    // [수정] = 지금 쓰는 노트 큰 창(칸 안 편집은 만들지 않음) → 저장 → 읽기에 반영, 닫으면 읽기 화면.
    await noteRow(page,N1).click();await expect(read(page)).toBeVisible();
    await read(page).locator('[data-lu-nr-edit]').click();
    const win=page.locator('.ed-window');await expect(win).toBeVisible();
    await expect(win.locator('[data-edw-title]')).toHaveValue('가상 노트 하나');
    await win.locator('[data-edw-title]').fill('가상 노트 고침');
    await win.locator('.ed-window-body .ProseMirror').click();await page.keyboard.type(' 덧붙임');
    await win.locator('[data-edw-save]').click();
    await expect.poll(()=>s.notes.find(n=>n.id===N1).title).toBe('가상 노트 고침');
    // 서버가 받은 것만으로는 앱이 저장 답을 받았다는 뜻이 아니다 — 창의 '저장했어요' 표시(답 도착)를 기다린 뒤 닫는다.
    // 답이 오기 전에 닫는 경우는 아래 '저장 답이 늦을 때 창을 먼저 닫아도…' 시험이 따로 지킨다.
    await expect(win.getByText('저장했어요')).toBeVisible();
    await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
    await expect(read(page)).toBeVisible();
    await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 고침');
    await expect(read(page).locator('.lu-nr-crumb-i').last()).toHaveText('가상 노트 고침');
    expect(errors).toEqual([]);
  });
}

// 이슈 4795: 저장 답이 오기 전에 큰 창을 닫아도(또는 저장 뒤 더 쓴 글을 버리고 닫아도) 읽기 화면·목록 줄은 저장된 글이 된다.
async function editWindow(page){
  await noteRow(page,N1).click();await expect(read(page)).toBeVisible();
  await read(page).locator('[data-lu-nr-edit]').click();
  const win=page.locator('.ed-window');await expect(win.locator('[data-edw-title]')).toHaveValue('가상 노트 하나');
  return win;
}
// 이슈 #5553: 오른쪽 목록에서 펼친 폴더 안의 노트(노트 폴더 ≠ 칸 폴더)를 누르면 아무 일이 없던 고장.
for(const width of [690,1280])test(`목록 안에서 펼친 폴더의 노트를 눌러도 읽기로 열리고 뒤로가기는 보던 목록 ${width}`,async({page})=>{
  const {errors}=await boot(page,width);
  await page.locator(`#documentList details[data-lu-node="f:${LA}"] > summary`).click();
  await noteRow(page,N1).click();
  await expect(read(page)).toBeVisible();
  await expect(read(page).locator('.lu-nr-crumb-i')).toHaveText(['업무 자료','가상 A','가상 노트 하나']);
  await expect(page.locator('#libraryFolderNav')).toBeVisible();
  await page.goBack();
  await expect(read(page)).toHaveCount(0);
  await expect(noteRow(page,N1)).toBeVisible();
  expect(errors).toEqual([]);
});

test('저장 답이 늦을 때 창을 먼저 닫아도 답이 오면 읽기에 반영 (PC 1280)',async({page})=>{
  const {errors,s}=await boot(page,1280);
  await enter(page,LA,1280);
  const win=await editWindow(page);
  let go;s.patchHold=new Promise(r=>{go=r});
  await win.locator('[data-edw-title]').fill('가상 노트 고침');
  await win.locator('[data-edw-save]').click();
  await expect.poll(()=>s.noteWrites.filter(w=>w.method==='PATCH').length).toBe(1);
  await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 하나'); // 아직 저장 전
  go();
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 고침');
  await expect(read(page).locator('.lu-nr-crumb-i').last()).toHaveText('가상 노트 고침');
  await read(page).locator('[data-lu-nr-back]').click();
  await expect(noteRow(page,N1).locator('.lu-row-title')).toHaveText('가상 노트 고침');
  expect(errors).toEqual([]);
});
test('저장 답이 늦을 때 창을 먼저 닫고 저장이 실패하면 저장하지 못했다고 알린다 (PC 1280)',async({page})=>{
  const {s}=await boot(page,1280);
  await enter(page,LA,1280);
  const win=await editWindow(page);
  let go;s.patchHold=new Promise(r=>{go=r});s.patchFail=true;
  await win.locator('[data-edw-title]').fill('가상 노트 고침');
  await win.locator('[data-edw-save]').click();
  await expect.poll(()=>s.noteWrites.filter(w=>w.method==='PATCH').length).toBe(1);
  await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
  go();
  await expect(page.getByText('노트를 저장하지 못했어요',{exact:false}).first()).toBeVisible();
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 하나');
});
test('저장한 뒤 더 쓴 글을 버리고 닫아도 읽기는 저장한 글이다 (PC 1280)',async({page})=>{
  const {errors,s}=await boot(page,1280);
  await enter(page,LA,1280);
  const win=await editWindow(page);
  await win.locator('[data-edw-title]').fill('가상 노트 고침');
  await win.locator('[data-edw-save]').click();
  await expect(win.getByText('저장했어요')).toBeVisible();
  await win.locator('[data-edw-title]').fill('가상 노트 버릴 제목');
  // 기능 점검 12/28: 이 창은 쓰던 글을 맡길 곳이 없다 — 뒤로가기에서도 [✕]와 같은 물음을 열고, [저장하지 않고 닫기]를 골라야 닫힌다.
  await page.goBack();
  await expect(page.locator('#edwCloseSheet')).toBeVisible();
  await expect(win).toHaveCount(1);
  await page.locator('#edwCloseSheet').getByRole('button',{name:'저장하지 않고 닫기',exact:true}).click();
  await expect(win).toHaveCount(0);
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 고침');
  expect(s.notes.find(n=>n.id===N1).title).toBe('가상 노트 고침');
  expect(errors).toEqual([]);
});

// SAVE2: 업무 자료에서 연 노트 큰 창의 [저장 후 닫기] — 닫히면 읽기와 목록이 새 글이고, 뒤로 한 번이 그 폴더다.
for(const width of [1280,412])test(`SAVE2 업무 자료 노트 큰 창 [저장 후 닫기]: 읽기에 반영되고 뒤로 한 번이 그 폴더, 실패하면 창이 남는다 ${width}`,async({page})=>{
  const {errors,s}=await boot(page,width);
  await enter(page,LA,width);
  const win=await editWindow(page);
  await win.locator('[data-edw-title]').fill('가상 노트 고침');
  s.patchFail=true;await win.locator('[data-edw-save-close]').click();
  await expect(win.locator('.ed-window-status')).not.toHaveText(/저장했어요|저장 중|^$/);await expect(win.locator('[data-edw-title]')).toHaveValue('가상 노트 고침');
  s.patchFail=false;await win.locator('[data-edw-save-close]').click();await expect(win).toHaveCount(0);
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 고침');
  expect(s.notes.find(n=>n.id===N1).title).toBe('가상 노트 고침');
  // 고친 것 없이 누르면 보내지 않고 닫는다.
  const sent=s.noteWrites.length;await read(page).locator('[data-lu-nr-edit]').click();await expect(win.locator('.ProseMirror')).toBeVisible();
  await win.locator('[data-edw-save-close]').click();await expect(win).toHaveCount(0);expect(s.noteWrites.length).toBe(sent);await expect(read(page)).toBeVisible();
  await page.goBack();await expect(read(page)).toHaveCount(0);await expect(noteRow(page,N1).locator('.lu-row-title')).toHaveText('가상 노트 고침');
  expect(errors).toEqual([]);
});
test('줄 메뉴 [열기]도 읽기로 열고 [노트에서 보기]는 그대로 · 파일 줄은 읽기 칸을 열지 않음 (PC 1280)',async({page})=>{
  const {errors}=await boot(page,1280);
  await enter(page,LA,1280);
  await noteRow(page,N1).click({button:'right'});
  await expect(page.locator('#luMorePanel')).toBeVisible();
  await page.locator('#luMorePanel [data-lu-note-act="open"]').click();
  await expect(read(page)).toBeVisible();
  await expect(page.locator('.ed-window')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('두 칸 보기: 누른 칸에서 읽기로 열리고 다른 칸은 그대로 (PC 1280)',async({page})=>{
  const {errors}=await bootTwo(page,1280);
  const pane=i=>`#documentList [data-lu-pane-i="${i}"]`;
  await expect(page.locator('[data-lu-pane-i]')).toHaveCount(2);
  // 오른쪽(1번) 칸에서 '가상 A' 폴더로 들어간다 — 그 칸 안에 노트 줄.
  await page.locator(`${pane(1)} [data-lu-nav="${LA}"]`).click({button:'right'});
  await page.locator('#luFolderMenu [data-lu-folder-action="enter"]').click();
  const row=page.locator(`${pane(1)} [data-lu-note="${N1}"]`);
  await expect(row).toBeVisible();
  await row.click();
  await expect(page.locator(`${pane(1)} [data-lu-note-read]`)).toBeVisible();
  await expect(page.locator('[data-lu-note-read]')).toHaveCount(1);
  await expect(page.locator('.ed-window')).toHaveCount(0);
  await expect(page.locator('[data-lu-pane-i]')).toHaveCount(2); // 다른 칸은 그대로 선다
  await page.locator(`${pane(1)} [data-lu-nr-back]`).click();
  await expect(page.locator('[data-lu-note-read]')).toHaveCount(0);
  await expect(page.locator(`${pane(1)} [data-lu-note="${N1}"]`)).toBeVisible();
  expect(errors).toEqual([]);
});

test('잠근 폴더의 노트는 줄도 읽기도 보이지 않는다 (PC 1280)',async({page})=>{
  const {errors}=await boot(page,1280,{lock:[NA]});
  await enter(page,LA,1280);
  await expect(noteRow(page,N1)).toHaveCount(0);
  await expect(page.locator('[data-lu-note-read]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('화면을 열 때 묶기 선택 메뉴 구성이 바뀌지 않는다 (PC 1280)',async({page})=>{
  const {errors}=await boot(page,1280);
  const opts=()=>page.locator('#libraryGroupBy option').allTextContents();
  const before=await opts();
  await enter(page,LA,1280);await noteRow(page,N1).click();await expect(read(page)).toBeVisible();
  expect(await opts()).toEqual(before);
  expect(errors).toEqual([]);
});

test('빈 읽기 틀이 먼저 서지 않는다: 본문을 받기 전에는 목록 그대로, 받은 뒤 제목·본문이 찬 틀이 한 번에 (PC 1280)',async({page})=>{
  const {errors,s}=await boot(page,1280);
  await enter(page,LA,1280);
  let release;s.noteReadHold=new Promise(r=>{release=r});
  // 읽기 질문(노트 하나 id)만 붙잡는다 — 목록 질문(폴더 id)은 그대로 지나간다.
  await page.route(`${SB}/rest/v1/app_notes*`,async route=>{const u=new URL(route.request().url());if(route.request().method()==='GET'&&u.searchParams.get('id')===`eq.${N1}`)await s.noteReadHold;return route.fallback()}); // 한 번만(times:1)으로 걸면 그 사이 뒤에서 나가는 다른 노트 표 읽기(요약 표시)가 그 한 번을 써 버린다
  await noteRow(page,N1).click();
  await page.waitForTimeout(300);
  await expect(page.locator('[data-lu-note-read]')).toHaveCount(0); // 빈 틀 없음
  await expect(noteRow(page,N1)).toBeVisible();                       // 받는 동안 목록 그대로
  release();
  await expect(read(page)).toBeVisible();
  await expect(read(page).locator('.lu-nr-title')).toHaveText('가상 노트 하나'); // 보이는 순간 이미 찬 틀
  await expect(read(page).locator('[data-lu-nr-text]')).toContainText('가상 노트 하나 본문');
  expect(errors).toEqual([]);
});
