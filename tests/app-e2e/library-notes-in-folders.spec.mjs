import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,libDoc,SB} from './helpers/library-folder-server.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';
import {openRowMenuOn} from './helpers/finger.mjs';
// WORKNOTE PR-3(요청 #4393, 설계 docs/design/work-notes-library.md 4절 (가), 사용자 결정 2026-12-14 질문 1):
// 업무 자료 폴더 묶기에 '업무 메모' 노트(노트 폴더 서버 표시 work_root·work = 업무 자료 폴더 거울)가 그 폴더 자리에 파일과 섞여 보인다.
// 줄 모양·'노트' 꼬리표·열기(노트 창, 닫으면 제자리)·폴더로 옮기기·삭제(노트 휴지통)·되돌리기·메뉴 항목·잠근 폴더 노트 가림·
// 업무 자료 폴더 삭제 앞 질문(0개면 묻지 않음, N개면 묻고 고른 값으로 서버 함수, 함수가 없으면 지금처럼 DELETE)·열 때 줄 수가 흔들리지 않음.
// 이름은 모두 지어낸 것이다.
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
const enter=async(page,id,width)=>{if(width>=761)await treeEnter(page.locator(`#libraryFolderNav [data-lu-nav="${id}"]`));else{const head=page.locator(`#documentList details[data-lu-node="f:${id}"] > summary`);await head.click();await expect(page.locator(`#documentList details[data-lu-node="f:${id}"]`)).toHaveAttribute('open','')}};
const rowKeys=page=>page.locator('#documentList .lu-row').evaluateAll(xs=>xs.filter(x=>x.checkVisibility()).map(x=>x.dataset.luDocument?'d:'+x.dataset.luDocument:'n:'+x.dataset.luNote));
async function openNoteMenu(page,id){await openRowMenuOn(noteRow(page,id),'[data-lu-menu]');await expect(page.locator('#luMorePanel')).toBeVisible()}

test.describe('PC 1280',()=>{
  test('노트 줄 자리·꼬리표·정렬(고친 날로 파일과 섞임)·폴더 밖·메뉴 항목·열 때 줄 수 그대로',async({page})=>{
    const {errors,s}=await boot(page,1280);
    // 맨 위(탐색기 오른쪽 칸 = 폴더 밖 줄): 노트 '가상 노트 밖'(work_root 바로 아래, 12.04) + 파일 '파일 밖'(11.01).
    await expect(noteRow(page,N2)).toBeVisible();
    expect(await rowKeys(page)).toEqual(['n:'+N2,'d:d-out']);
    await enter(page,LA,1280);
    await expect(noteRow(page,N1)).toBeVisible();
    await expect(noteRow(page,N1).locator('.lu-row-tag')).toHaveText('노트');await expect(noteRow(page,N1).locator('.lu-file-kind[data-lu-kind="note"] svg')).toHaveCount(1);
    await expect(noteRow(page,N1).locator('.lu-row-title')).toHaveText('가상 노트 하나');
    // 정렬: 노트(12.05) → 파일(12.01) — 고친 날·자료 날짜 최신순으로 섞인다.
    expect(await rowKeys(page)).toEqual(['n:'+N1,'d:d-a1']);
    await expect(noteRow(page,N1).locator('.lu-row-date')).toHaveText('12.05');
    // 하위 폴더 거울(가상 B-1)의 노트는 그 폴더에만.
    await enter(page,LB,1280);await enter(page,LB1,1280);
    expect(await rowKeys(page)).toEqual(['n:'+N3]);
    // 메뉴: 노트 줄에 맞는 항목만(파일 전용 항목 없음).
    await enter(page,LA,1280);
    await openNoteMenu(page,N1);
    const items=await page.locator('#luMorePanel button').allTextContents();
    expect(items.filter(t=>t!=='폴더로 가기')).toEqual(['열기','이름 바꾸기F2','폴더로 옮기기…','노트에서 보기','삭제']);
    for(const no of ['분류 바꾸기…','다운로드','Drive에서 열기','정보 수정…','선택'])expect(items).not.toContain(no);
    await page.keyboard.press('Escape');
    // 노트 메뉴 줄 모양 = 자료 메뉴 줄 모양(같은 높이·글자 크기·왼쪽 끝).
    const look=()=>page.locator('#luMorePanel button').evaluateAll(xs=>xs.map(b=>{const c=getComputedStyle(b),r=b.getBoundingClientRect();return [Math.round(r.height),c.fontSize,Math.round(r.left)]}));
    await openNoteMenu(page,N1);const noteLook=await look();await page.keyboard.press('Escape');
    await openRowMenuOn(page.locator('#documentList .lu-row[data-lu-document="d-a1"]'),'[data-lu-menu]');await expect(page.locator('#luMorePanel')).toBeVisible();
    const docLook=await look();await page.keyboard.press('Escape');
    expect(new Set(noteLook.map(x=>x.join('|'))).size).toBe(1);
    expect(noteLook[0]).toEqual(docLook[0]);
    // [삭제]는 노트 줄에서도 자료 줄과 같은 경고색, 날짜는 노트 줄과 자료 줄이 한 세로줄.
    const redOf=()=>page.locator('#luMorePanel .lu-menu-danger').evaluate(b=>getComputedStyle(b).color);
    await openRowMenuOn(page.locator('#documentList .lu-row[data-lu-document="d-a1"]'),'[data-lu-menu]');const docRed=await redOf();await page.keyboard.press('Escape');
    await openNoteMenu(page,N1);expect(await redOf()).toBe(docRed);await page.keyboard.press('Escape');
    const ends=await page.locator('#documentList .lu-row .lu-row-date').evaluateAll(xs=>xs.map(x=>Math.round(x.getBoundingClientRect().right)));
    expect(ends).toHaveLength(2);expect(Math.abs(ends[0]-ends[1])).toBeLessThanOrEqual(1);
    expect(s.noteWrites).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('열 때 노트를 다 받은 뒤 한 번에 그린다(노트 읽기가 늦으면 파일 줄도 먼저 그리지 않음)',async({page})=>{
    let release,asked;const hold=new Promise(r=>{release=r}),askedP=new Promise(r=>{asked=r});
    const booting=bootLibrary(page,1280,{folders:FOLDERS,items:ITEMS,docs:DOCS,init:{viewPrefs:{library_two:false}},before:async(p,s)=>{await noteServer()(p,s);s.noteReadHold=hold;s.onNoteRead=asked}});
    await askedP;
    await expect(page.locator('#documentList .lu-row')).toHaveCount(0);
    release();
    const {errors}=await booting;
    await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
    await enter(page,LA,1280);
    expect(await rowKeys(page)).toEqual(['n:'+N1,'d:d-a1']);
    expect(errors).toEqual([]);
  });

  test('열기 = 노트 창, 닫으면 제자리 · 이름 바꾸기(F2) · 폴더로 옮기기 · 삭제는 노트 휴지통 + 되돌리기',async({page})=>{
    const {errors,s}=await boot(page,1280);
    await enter(page,LA,1280);
    // 열기: 줄 누르기 → 오른쪽 칸 읽기(요청 4420, tests/app-e2e/library-note-pane.spec.mjs) → [수정] → 노트 창(업무 자료 화면 위), 닫으면 읽기 화면 → [‹]로 그 폴더 그 줄.
    await noteRow(page,N1).click();
    await page.locator('#documentList [data-lu-nr-edit]').click();
    const win=page.locator('.ed-window');await expect(win).toBeVisible();
    await expect(win.locator('[data-edw-title]')).toHaveValue('가상 노트 하나');
    await win.locator('.ed-window-close').click();await expect(win).toHaveCount(0);
    await page.locator('#documentList [data-lu-nr-back]').click();
    await expect(page.locator('#libraryView')).toBeVisible();await expect(noteRow(page,N1)).toBeVisible();
    // 읽기를 닫자마자(같은 순간) F2를 눌러도 이름 칸이 바로 닫히지 않는다(닫힘이 한 박자 늦게 줄로 초점을 옮기던 것).
    await noteRow(page,N1).click();await expect(page.locator('#documentList [data-lu-nr-back]')).toBeVisible();
    await page.evaluate(id=>{document.querySelector('#documentList [data-lu-nr-back]').click();const row=document.querySelector(`#documentList .lu-row[data-lu-note="${id}"]`);row.focus();row.dispatchEvent(new KeyboardEvent('keydown',{key:'F2',bubbles:true,cancelable:true}))},N1);
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await expect(noteRow(page,N1).locator('.lu-rename-input')).toBeFocused();await page.keyboard.press('Escape');await expect(noteRow(page,N1).locator('.lu-rename-input')).toHaveCount(0);
    // 이름 바꾸기: F2 → 입력칸 → Enter. 노트 제목만 판 확인으로 고친다.
    await noteRow(page,N1).focus();await page.keyboard.press('F2');
    const input=noteRow(page,N1).locator('.lu-rename-input');await expect(input).toBeFocused();
    await input.fill('쓰던 이름');
    // 쓰는 동안 뒤에서 목록을 다시 읽어 그려도 칸과 글이 그대로다(다시 그리기는 칸이 닫힌 뒤로 미룬다).
    const redraw=()=>page.evaluate(async()=>{const seen=document.querySelector('#documentList').firstElementChild;window.dispatchEvent(new CustomEvent('kptu:documents-changed'));await window.KPTURuntime.quiet();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return seen===document.querySelector('#documentList').firstElementChild});
    expect(await redraw()).toBe(true);await expect(input).toBeFocused();await expect(input).toHaveValue('쓰던 이름');
    await input.press('Escape');await expect(input).toHaveCount(0);await expect(noteRow(page,N1).locator('.lu-row-title')).toHaveText('가상 노트 하나');
    await noteRow(page,N1).focus();await page.keyboard.press('F2');await expect(input).toBeFocused();
    await input.fill('가상 노트 새 이름');await input.press('Enter');
    await expect(noteRow(page,N1).locator('.lu-row-title')).toHaveText('가상 노트 새 이름');
    await expect.poll(()=>s.notes.find(n=>n.id===N1).title).toBe('가상 노트 새 이름');
    // 폴더로 옮기기…: 업무 자료 폴더 고르기 창 → 가상 B → 노트 metadata.folder_id = 그 거울(NB).
    await openNoteMenu(page,N1);await page.locator('#luMorePanel [data-lu-note-act="move"]').click();
    const sheet=page.locator('dialog[data-fd-sheet][open]');await expect(sheet).toBeVisible();
    await sheet.locator(`.fx-dest-tree [data-fx-dest-pick="${LB}"]`).click();await sheet.locator('[data-fx-dest-go]').click();
    await expect(noteRow(page,N1)).toHaveCount(0);
    await expect.poll(()=>s.notes.find(n=>n.id===N1).metadata.folder_id).toBe(NB);
    expect(s.notes.find(n=>n.id===N1).metadata.folder).toBe('가상 B');
    await enter(page,LB,1280);await expect(noteRow(page,N1)).toBeVisible();
    // 삭제: 노트 휴지통(바로 빠짐) + 되돌리기 → 다시 보임.
    await openNoteMenu(page,N1);await page.locator('#luMorePanel [data-lu-note-act="delete"]').click();
    await expect(noteRow(page,N1)).toHaveCount(0);
    await expect.poll(()=>s.noteTrash).toEqual([N1]);
    const undo=page.locator('[data-undo-notice] [data-undo-action]');await expect(undo).toBeVisible();await undo.click();
    await expect.poll(()=>s.noteTrash).toEqual([]);
    await expect(noteRow(page,N1)).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('잠근 노트 폴더 안 노트는 업무 자료에서도 보이지 않는다',async({page})=>{
    const {errors}=await boot(page,1280,{lock:[NB]});
    await enter(page,LA,1280);await expect(noteRow(page,N1)).toBeVisible();
    await enter(page,LB,1280);
    await expect(page.locator('#documentList')).toBeVisible();
    await expect(noteRow(page,N4)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('표시가 없는 서버(적용 전)는 노트 줄 없이 지금 화면 그대로',async({page})=>{
    const {errors}=await boot(page,1280,{mirror:false});
    await enter(page,LA,1280);
    expect(await rowKeys(page)).toEqual(['d:d-a1']);
    expect(errors).toEqual([]);
  });
});

test.describe('업무 자료 폴더 삭제 앞 노트 질문(질문 1)',()=>{
  const folderMenu=async(page,id)=>{await openRowMenuOn(page.locator(`#documentList details[data-lu-node="f:${id}"] > summary, #libraryFolderNav [data-lu-nav="${id}"]`).first(),'[data-lu-node-menu],[data-lu-nav-more]');await expect(page.locator('#luFolderMenu')).toBeVisible()};
  const del=page=>page.locator('#luFolderMenu').getByRole('button',{name:'삭제',exact:true}).click();
  test('노트 N개 → 묻고 [함께 삭제] → 서버 함수(trash), 노트도 휴지통',async({page})=>{
    const {errors,s}=await boot(page,412);
    await folderMenu(page,LB);await del(page);
    const ask=page.locator('.kptu-ask');await expect(ask).toBeVisible();
    await expect(ask.locator('.kptu-ask-text')).toHaveText('이 폴더 안 노트 2개도 함께 삭제할까요?');
    await expect(ask.locator('.kptu-ask-actions button')).toHaveText(['함께 삭제','노트는 남기기','취소']);
    await ask.getByRole('button',{name:'함께 삭제'}).click();
    await expect.poll(()=>s.folderRpc.map(x=>x.fn+':'+(x.p_notes||''))).toEqual(['app_library_folder_note_count:','app_library_folder_trash:trash']);
    expect(s.writes.filter(w=>w.table==='folders'&&w.method==='DELETE')).toEqual([]);
    await expect.poll(()=>[...s.noteTrash].sort()).toEqual([N3,N4].sort());
    expect(errors).toEqual([]);
  });
  test('[노트는 남기기] → keep, [취소] → 아무것도 안 함',async({page})=>{
    const {errors,s}=await boot(page,412);
    await folderMenu(page,LB);await del(page);
    await page.locator('.kptu-ask').getByRole('button',{name:'취소'}).click();
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    expect(s.folderRpc.map(x=>x.fn)).toEqual(['app_library_folder_note_count']);expect(s.trash).toEqual([]);
    await folderMenu(page,LB);await del(page);
    await page.locator('.kptu-ask').getByRole('button',{name:'노트는 남기기'}).click();
    await expect.poll(()=>s.folderRpc.at(-1)).toMatchObject({fn:'app_library_folder_trash',p_id:LB,p_notes:'keep'});
    expect(s.noteTrash).toEqual([]);
    expect(errors).toEqual([]);
  });
  test('노트 0개면 묻지 않고 지금 확인창 + 폴더 DELETE',async({page})=>{
    const {errors,s}=await boot(page,412);
    s.notes=s.notes.filter(n=>n.id!==N1);
    await folderMenu(page,LA);await del(page);
    const ask=page.locator('.kptu-ask');await expect(ask).toBeVisible();
    await expect(ask.locator('.kptu-ask-text')).not.toContainText('노트');
    await ask.locator('.kptu-ask-actions button').nth(1).click();
    await expect.poll(()=>s.writes.filter(w=>w.table==='folders'&&w.method==='DELETE').map(w=>w.id)).toEqual([LA]);
    expect(s.folderRpc.map(x=>x.fn)).toEqual(['app_library_folder_note_count']);
    expect(errors).toEqual([]);
  });
  test('서버 함수가 없으면(적용 전 404) 묻지 않고 지금처럼 DELETE',async({page})=>{
    const {s}=await boot(page,412,{rpc:false});
    await folderMenu(page,LB);await del(page);
    const ask=page.locator('.kptu-ask');await expect(ask).toBeVisible();
    await expect(ask.locator('.kptu-ask-text')).not.toContainText('노트');
    await ask.locator('.kptu-ask-actions button').nth(1).click();
    await expect.poll(()=>s.writes.filter(w=>w.table==='folders'&&w.method==='DELETE').map(w=>w.id)).toEqual([LB]);
  });
});

test.describe('폰 412',()=>{
  test('폴더를 펼치면 노트 줄이 파일과 같은 줄 틀로 보이고 ⋯ 메뉴가 같다',async({page})=>{
    const {errors}=await boot(page,412);
    await enter(page,LA,412);
    await expect(noteRow(page,N1)).toBeVisible();
    const h=await noteRow(page,N1).evaluate(e=>e.getBoundingClientRect().height),hd=await page.locator('#documentList .lu-row[data-lu-document="d-a1"]').evaluate(e=>e.getBoundingClientRect().height);
    expect(Math.abs(h-hd)).toBeLessThanOrEqual(2);
    await openNoteMenu(page,N1);
    expect((await page.locator('#luMorePanel button').allTextContents()).filter(t=>t!=='폴더로 가기')).toEqual(['열기','이름 바꾸기F2','폴더로 옮기기…','노트에서 보기','삭제']);
    expect(errors).toEqual([]);
  });
});

// LIBDRAG112(사용자 "업무자료에서 노트를 끌어서 이동이 안되네 / 노트에서는 됨"): 업무 자료 노트 줄도 파일 줄처럼 끌어 폴더에 놓으면
// 그 폴더 짝 노트 폴더로 옮겨진다(메뉴 [폴더로 옮기기]와 같은 저장 — metadata.folder_id = 거울, 노트 화면도 같은 칸을 읽는다). 같은 자리·짝 없는 폴더는 놓기 거절.
async function htmlDrag(page,from,to){
  await page.evaluate(({from,to})=>{
    const src=document.querySelector(from),dst=document.querySelector(to),dt=new DataTransfer(),r=dst.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    src.dispatchEvent(new DragEvent('dragstart',{bubbles:true,cancelable:true,dataTransfer:dt}));
    const over=new DragEvent('dragover',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y});dst.dispatchEvent(over);
    window.__ndAllowed=over.defaultPrevented;window.__ndClass=dst.closest('.ft-row')?.className||dst.className;
    dst.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:dt,clientX:x,clientY:y}));
    src.dispatchEvent(new DragEvent('dragend',{bubbles:true,dataTransfer:dt}));
  },{from,to});
  return page.evaluate(()=>({allowed:window.__ndAllowed,cls:window.__ndClass}));
}
const noteSel=id=>`#documentList .lu-row[data-lu-note="${id}"]`,navSel=id=>`#libraryFolderNav [data-lu-nav="${id}"]`;
test.describe('노트 끌어 옮기기(LIBDRAG112)',()=>{
  test('PC 1280 마우스: 노트 줄을 나무 폴더에 놓으면 짝 노트 폴더로 · 되돌리기 · 같은 자리는 거절',async({page})=>{
    const {errors,s}=await boot(page,1280);
    await expect(page.locator(noteSel(N2))).toHaveAttribute('draggable','true');
    // 맨 위(업무 메모)에 있는 노트를 다시 맨 위('자료실 전체')로 = 할 일 없음 → 거절.
    let r=await htmlDrag(page,noteSel(N2),navSel(''));expect(r.allowed).toBe(false);
    r=await htmlDrag(page,noteSel(N2),navSel(LA));expect(r.allowed).toBe(true);expect(r.cls).toContain('lu-drop-into');
    await expect.poll(()=>s.notes.find(n=>n.id===N2).metadata.folder_id).toBe(NA);
    expect(s.notes.find(n=>n.id===N2).metadata.folder).toBe('가상 A');
    await expect(page.locator(noteSel(N2))).toHaveCount(0);
    // 되돌리기 → 원래 자리(업무 메모 맨 위), 다시 끌어 옮긴 뒤 그 폴더에서 보인다.
    await expect(page.locator('.kptu-notice-text')).toHaveText('노트를 옮겼어요');
    await page.locator('.kptu-notice-undo').click();
    await expect.poll(()=>s.notes.find(n=>n.id===N2).metadata.folder_id).toBe(NR);
    await expect(page.locator(noteSel(N2))).toBeVisible();
    r=await htmlDrag(page,noteSel(N2),navSel(LA));expect(r.allowed).toBe(true);
    await expect.poll(()=>s.notes.find(n=>n.id===N2).metadata.folder_id).toBe(NA);
    await enter(page,LA,1280);
    expect(await rowKeys(page)).toEqual(['n:'+N1,'n:'+N2,'d:d-a1']);
    expect(errors).toEqual([]);
  });
  test('PC 1280 마우스: 짝 노트 폴더가 없는 업무 자료 폴더에는 놓을 수 없다',async({page})=>{
    const {errors,s}=await bootLibrary(page,1280,{folders:[...FOLDERS,libFolder(U(9),null,{name:'가상 짝없음',sort_order:4096})],items:ITEMS,docs:DOCS,init:{viewPrefs:{library_two:false}},before:noteServer()});
    await page.locator('#libraryGroupBy').selectOption({label:'폴더'});
    const r=await htmlDrag(page,noteSel(N2),navSel(U(9)));expect(r.allowed).toBe(false);
    await page.waitForTimeout(200);
    expect(s.noteWrites).toEqual([]);
    expect(errors).toEqual([]);
  });
  test.describe('폰 412 길게 눌러 끌기',()=>{
    test.use({hasTouch:true});
    test('노트 줄을 길게 눌러 폴더 머리에 놓으면 그 폴더로 옮겨진다',async({page})=>{
      const {errors,s}=await boot(page,412);
      const cdp=await page.context().newCDPSession(page);
      const touch=(type,pts)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:pts.map((p,i)=>({x:p.x,y:p.y,id:i}))});
      const center=sel=>page.locator(sel).evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}});
      await enter(page,LA,412);
      await page.locator(noteSel(N1)).scrollIntoViewIfNeeded();
      const from=await center(noteSel(N1)+' .lu-row-title');
      await touch('touchStart',[from]);await page.waitForTimeout(700);
      await expect(page.locator(noteSel(N1))).toHaveClass(/lu-grabbed/);
      const headSel=`#documentList details[data-lu-node="f:${LB}"] > summary`,to=await center(headSel);
      for(const f of [0.25,0.5,0.75,1])await touch('touchMove',[{x:from.x+(to.x-from.x)*f,y:from.y+(to.y-from.y)*f}]);
      await expect(page.locator(headSel)).toHaveClass(/lu-drop-into/);
      await touch('touchEnd',[]);
      await expect.poll(()=>s.notes.find(n=>n.id===N1).metadata.folder_id).toBe(NB);
      const lb=page.locator(`#documentList details[data-lu-node="f:${LB}"]`);
      await page.waitForTimeout(700); // 뗀 직후 클릭은 끌기 부품이 삼킨다(suppressUntil 600ms)
      if(await lb.getAttribute('open')===null)await enter(page,LB,412);
      await expect(lb.locator(noteSel(N1).replace('#documentList ',''))).toBeVisible();
      expect(errors).toEqual([]);
    });
  });
});

// 2026-12-27 사용자 요청: 업무 자료 폴더 우클릭·폴더에 들어가 빈칸 우클릭(폰은 ⋯)에 [새 노트] — 그 폴더가 골라진 새 노트 창, 저장하면 보던 화면 그대로 그 폴더에 노트 줄이 생긴다.
async function bootNew(page,width,opt={}){
  const r=await bootLibrary(page,width,{folders:FOLDERS,items:ITEMS,docs:DOCS,init:{viewPrefs:{library_two:false}},before:async(p,s)=>{
    await noteServer(opt)(p,s);
    await p.route(`${SB}/rest/v1/app_note_folders*`,route=>opt.mirror===false?route.fallback():route.fulfill({json:NOTE_FOLDERS.map(f=>({...f,workspace_id:'workspace-1',sort_order:0,color:null}))}));
    await p.route(`${SB}/rest/v1/app_notes*`,route=>{const req=route.request();if(req.method()!=='POST')return route.fallback();
      const body=req.postDataJSON(),row={...note(body.id||U(300+s.notes.length),body.metadata?.folder_id||null,body.title,'2026-12-27T01:00:00Z'),...body,metadata:body.metadata||{}};row.id||=U(300+s.notes.length);s.noteWrites.push({method:'POST',id:row.id,body});s.notes.push(row);return route.fulfill({status:201,json:[row]})});
  }});
  await page.locator('#libraryGroupBy').selectOption({label:'폴더'});return r;
}
const newWin=page=>page.locator('.ed-window');
async function writeNew(page,title){const w=newWin(page);await expect(w).toBeVisible();await w.locator('[data-edw-title]').fill(title);await w.locator('[data-edw-save]').click();await expect(w).toHaveCount(0)}
const madeRow=(page,title)=>page.locator('#documentList .lu-row[data-lu-note]',{hasText:title});
const spot=async(page,title,s,folder)=>{await expect(madeRow(page,title)).toBeVisible();expect(s.notes.find(n=>n.title===title)?.metadata.folder_id).toBe(folder)};

test('새 노트 PC 1280: 폴더 줄 우클릭 → 그 폴더, 들어간 폴더 빈칸 우클릭 → 그 폴더, 맨 위 빈칸 → 폴더 밖. 화면은 업무 자료 그대로, 저장 안 하면 없음',async({page})=>{
  const {errors,s}=await bootNew(page,1280);
  await page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`).click({button:'right'});const fm=page.locator('#luFolderMenu button');await expect(fm.nth(0)).toContainText('이 폴더로 들어가기');await expect(fm.nth(1)).toHaveText('새 노트');await expect(fm.nth(2)).toHaveText('새 폴더');
  await fm.nth(1).click();await expect(newWin(page)).toContainText('가상 A');await writeNew(page,'가상 새 노트 갑');await expect(page.locator('#libraryView')).toBeVisible();await expect.poll(()=>s.notes.find(n=>n.title==='가상 새 노트 갑')?.metadata.folder_id).toBe(NA);
  await enter(page,LA,1280);await spot(page,'가상 새 노트 갑',s,NA);
  const card=await page.locator('#libraryListCard').boundingBox(),blank=()=>page.mouse.click(card.x+card.width-60,card.y+card.height-14,{button:'right'});
  await blank();const am=page.locator('#luAreaMenu button');await expect(am.nth(0)).toHaveText('새 노트');await expect(am.nth(1)).toHaveText('새 폴더');await am.nth(0).click();await expect(newWin(page)).toContainText('가상 A');await writeNew(page,'가상 새 노트 을');await spot(page,'가상 새 노트 을',s,NA);
  // 저장하지 않고 닫으면 아무것도 생기지 않는다.
  const before=s.notes.length;await blank();await am.nth(0).click();await expect(newWin(page)).toBeVisible();await newWin(page).locator('.ed-window-close').click();await expect(newWin(page)).toHaveCount(0);expect(s.notes.length).toBe(before);
  await page.locator('#libraryFolderNav').getByText('업무 자료 전체').click();await blank();await am.nth(0).click();await expect(newWin(page)).toContainText('01. 업무');await writeNew(page,'가상 밖 노트');await spot(page,'가상 밖 노트',s,NR);
  expect(errors).toEqual([]);
});
test('새 노트: 업무 메모 거울이 없는 작업공간에는 줄이 없다',async({page})=>{
  await bootNew(page,1280,{mirror:false});await page.locator(`#libraryFolderNav [data-lu-nav="${LA}"]`).click({button:'right'});await expect(page.locator('#luFolderMenu button').nth(1)).toHaveText('새 폴더');await expect(page.locator('#luFolderMenu')).not.toContainText('새 노트');
});
test.describe('새 노트 폰 412',()=>{
  test.use({hasTouch:true,isMobile:true});
  test('폴더 ⋯ → [새 노트] → 저장하면 그 폴더에 줄',async({page})=>{
    const {errors,s}=await bootNew(page,412);await page.locator(`#documentList [data-lu-node-menu="f:${LA}"]`).click();const item=page.locator('#luFolderMenu button',{hasText:'새 노트'});await expect(item).toBeVisible();await item.click();
    await expect(newWin(page)).toContainText('가상 A');await writeNew(page,'가상 폰 노트');await expect.poll(()=>s.notes.find(n=>n.title==='가상 폰 노트')?.metadata.folder_id).toBe(NA);await enter(page,LA,412);await expect(madeRow(page,'가상 폰 노트')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(errors).toEqual([]);
  });
});
