import {selectFilter,filterOptions} from './helpers/filter-chips.mjs';
import {expandLibraryTree,revealLibraryRow} from './helpers/library-tree.mjs';
import {test,expect} from '@playwright/test';
import {clickView} from './helpers/shell-navigation.mjs';
import {fillDateTime} from './helpers/date-time.mjs';
import { openSignedIn } from './helpers/session-login.mjs';
import {showAllLibraryCategories} from './helpers/library-categories.mjs';
import {openMeetingResult,closeMeetingResult,showReportsOf} from './helpers/meeting-open.mjs';
import {noticeText,answerAsk} from './helpers/small-notice.mjs';
import {documentTrashReply} from './helpers/document-trash-server.mjs';
import {addReport} from './helpers/report-add.mjs';
import {fillRecordText} from './helpers/record-doc.mjs';
// 회의 목록의 회의자료 표시: 폰은 줄의 "회의자료 있음", PC 3단(MEET-결과3단)은 가운데 줄에 표시가 없고 오른쪽 결과의 회의자료 줄 수로 본다.
async function expectMeetingDocs(page,width,count){
  await showReportsOf(page); // BIZ-주간표이번주: 가짜 보고가 지난 주뿐이면 [전체 기간]으로
  if(width<761){await expect(page.locator('#meetingList')).toContainText('회의자료 있음');return}
  await expect(page.locator('#meetingList .mcol-rounds')).not.toContainText('회의자료 있음');
  await expect(page.locator('#meetingList #mcolResult #mrdMaterials .mrd-file-row')).toHaveCount(count);
}


const BASE=process.env.APP_E2E_ORIGIN||'http://127.0.0.1:8123';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const file=name=>({name,mimeType:'application/pdf',buffer:Buffer.from(name)});
const selectionDraft=page=>page.evaluate(()=>{const detail={otherDraft:false};window.dispatchEvent(new CustomEvent('kptu:before-reload',{detail}));return detail.otherDraft});
const meeting={id:'meeting-1',workspace_id:'ws',title:'자료 확인 회의',series_name:'자료 확인 회의',meeting_at:'2026-10-10T10:00:00Z',transcript_text:'회의 원문',created_by:'owner'};

async function boot(page,width){
  await page.setViewportSize({width,height:900});
  const state={docs:['first.pdf','second.pdf'].map((name,i)=>({id:'doc-'+i,workspace_id:'ws',meeting_id:meeting.id,file_name:name,title:name,category:'회의자료',tags:[],created_at:'2026-10-10T00:00:00Z'})),deletes:[],uploads:[],error:null,hold:false,release:null,errors:[],refreshes:0,deleteStatus:200,meetingPatches:[]};
  page.on('pageerror',e=>state.errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')state.errors.push(m.text())});
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    if(path==='/auth/v1/token'){if(url.searchParams.get('grant_type')==='refresh_token')state.refreshes++;return ok({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'owner'}});}
    if(path==='/auth/v1/user')return ok({id:'owner',email:'owner@example.org'});
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'ws',user_id:'owner',role:'owner',workspace:{id:'ws',name:'테스트'}}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'ws',name:'테스트'}]);
    if(path==='/rest/v1/app_meetings'){if(req.method()==='PATCH')state.meetingPatches.push(req.postDataJSON());return ok([{...meeting,...(['POST','PATCH'].includes(req.method())?req.postDataJSON():{})}]);}
    if(path==='/rest/v1/app_documents'){
      // PostgREST 거르기 흉내: id=eq.x|in.(a,b), meeting_id=eq.x|is.null|not.is.null, workspace_id=eq.x.
      const q=Object.fromEntries(url.searchParams),idQ=q.id||'',midQ=q.meeting_id||'';
      const ids=idQ.startsWith('in.(')?idQ.slice(4,-1).split(','):idQ?[idQ.replace(/^eq\./,'')]:null;
      const match=d=>(!ids||ids.includes(d.id))&&(!midQ||(midQ==='is.null'?d.meeting_id==null:midQ==='not.is.null'?d.meeting_id!=null:d.meeting_id===midQ.replace(/^eq\./,'')))&&(!q.workspace_id||'eq.'+d.workspace_id===q.workspace_id);
      // FILE-첨부삭제 결정 3: [빼기] = 이 보고 줄만 PATCH meeting_id=null(내 작업공간·이 보고에 붙은 줄만). S67-39: 붙이기 = 안 붙은 줄만 meeting_id 채우기.
      if(req.method()==='PATCH'){const body=req.postDataJSON();(state.docPatches||=[]).push({q,body});const hit=state.docs.filter(match);hit.forEach(d=>Object.assign(d,body));return ok(hit.map(d=>({id:d.id,meeting_id:d.meeting_id})));}
      return ok(state.docs.filter(match));
    }
    if(path==='/functions/v1/document-actions'&&state.deleteStatus!==200){state.deletes.push(req.postDataJSON());return route.fulfill({status:state.deleteStatus,json:{error:'denied'}})}
    if(req.method()==='POST'&&(path==='/functions/v1/document-actions'||path.includes('/rpc/app_trash_'))){const reply=await documentTrashReply(state,path,req.postDataJSON());if(reply!==undefined)return ok(reply)} // TRASH-자료실자료 ③
    if(path==='/functions/v1/library-files'&&/^\{"action":"drive-auto"\}$/.test(req.postData()||''))return route.fulfill({status:200,json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
    if(['/functions/v1/library-files','/functions/v1/meeting-files'].includes(path)){
      const raw=req.postDataBuffer().toString('utf8');
      state.uploads.push({path,raw});
      if(state.hold)await new Promise(resolve=>state.release=resolve);
      const name=raw.match(/filename="([^"]+)"/)?.[1];
      const doc={id:'uploaded-'+state.uploads.length,workspace_id:'ws',file_name:name,title:name,tags:[],meeting_id:path.endsWith('meeting-files')||raw.includes('name="meeting_id"')?meeting.id:null};
      state.docs.push(doc);
      return ok({ok:true,document:doc});
    }
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path==='/functions/v1/google-tasks')return ok({tasks:[]});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    return ok([]);
  });
  await openSignedIn(page, BASE+'/app/?view=meetings', 'owner@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
  return state;
}

for(const width of [390,1280]){
  // TRASH-자료실자료 ③: 사업 보고의 자료 [삭제]도 업무 자료와 같은 휴지통 길 — 업무 자료 쪽은 library-trash.spec.mjs가 본다.
  for(const view of ['meetings'])test(`trash module fetch failure keeps documents and says so ${view} ${width}px`,async({page})=>{
    const state=await boot(page,width),pageErrors=[];
    page.on('pageerror',e=>pageErrors.push(e.message));
    await page.route('**/app/library-trash.js*',route=>route.abort());
    if(view==='meetings'){
      await openMeetingResult(page,'meeting-1');
      await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
    }else{
      await clickView(page,'library');
    await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
      await showAllLibraryCategories(page);await expandLibraryTree(page);// UI-PC자료실: 자료실은 기본으로 [회의]가 꺼져 있어 회의자료 분류 자료를 보려면 켠다. LIB-토글트리: 모두 편다.
      await page.locator('[data-lu-menu="doc-0"]').click();
    }
    if(view==='meetings')await mrdMore(page);
    await page.locator(view==='meetings'?'[data-mrd-delete-document="doc-0"]':'[data-lu-delete="doc-0"]').click();
    expect(await noticeText(page)).toBe('자료를 삭제하지 못했어요 · 잠시 뒤 다시');
    expect(state.deletes).toEqual([]);expect(state.docs).toHaveLength(2);expect(pageErrors).toEqual([]);
  });
  test(`meeting material goes to the trash without asking, undo restores it, all lists refresh ${width}px`,async({page})=>{
    const state=await boot(page,width);
    await expectMeetingDocs(page,width,2);
    await openMeetingResult(page,'meeting-1');
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2);
    const remove=page.locator('[data-mrd-delete-document="doc-0"]');
    await mrdMore(page);await remove.click();
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(1);
    await expect(page.locator('.kptu-ask')).toHaveCount(0);
    await expect(page.locator('[data-undo-notice] [data-undo-text]')).toHaveText('자료를 휴지통으로 옮겼어요.');
    await page.locator('[data-undo-notice] [data-undo-action]').click();
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2);expect(state.docTrash).toEqual([]);
    await mrdMore(page);await remove.click();
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(1);
    expect(state.deletes).toEqual([1,2].map(()=>({action:'delete-many',document_ids:['doc-0']})));
    await closeMeetingResult(page);
    await expectMeetingDocs(page,width,1);
    await clickView(page,'library');
    await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    await showAllLibraryCategories(page);// UI-PC자료실: 회의 분류는 기본으로 꺼져 있다.
    await expect(page.locator('[data-lu-document]')).toHaveCount(1);
    expect(state.errors).toEqual([]);
  });

  test(`refused meeting material deletion says so and keeps lists ${width}px`,async({page})=>{
    const state=await boot(page,width);state.deleteStatus=400;
    await openMeetingResult(page,'meeting-1');
    await mrdMore(page);await page.locator('[data-mrd-delete-document="doc-0"]').click();
    expect(await noticeText(page)).toBe('자료를 삭제하지 못했어요 · 잠시 뒤 다시');
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2);
    await closeMeetingResult(page);
    await expectMeetingDocs(page,width,2);
    expect(state.deletes).toEqual([{action:'delete-many',document_ids:['doc-0']}]);
  });

  test(`library cancellation controls request files, empty reselection, and saving queues without locking ${width}px`,async({page})=>{
    const state=await boot(page,width);
    await clickView(page,'library');
    await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    await page.locator('#newDocumentBtn').click();
    const input=page.locator('#libraryFileInput'),rows=page.locator('[data-lu-upload-file]');
    await input.setInputFiles([file('keep-a.pdf'),file('remove.pdf'),file('keep-b.pdf')]);
    await expect(rows).toHaveCount(3);
    const remove=page.getByRole('button',{name:'remove.pdf 선택 취소',exact:true});
    await remove.focus();await page.keyboard.press('Enter');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('#librarySelectedFiles')).not.toContainText('remove.pdf');
    state.hold=true;
    await page.locator('#saveDocumentBtn').click();
    // UX-먼저묻고뒤에처리 3차(S57-1): [저장]하면 창은 바로 닫히고 올리기는 뒤 줄에서 한다 — 올리는 동안 창·[+ 자료 등록]·파일 고르기가 잠기지 않는다.
    await expect(page.locator('#documentModal')).toBeHidden();
    await expect.poll(()=>state.uploads.length).toBe(1);
    // 보내는 파일은 고른 목록이 아니라 자료실 목록 위 공용 올리는 줄(막대 + ✕ 올리기 취소)에 보인다.
    const sending=page.locator('#libraryView .up-rows .up-row');
    await expect(sending.first()).toContainText('keep-a.pdf');
    await expect(sending.first().locator('[role="progressbar"]')).toBeVisible();
    await expect(sending.first().getByRole('button',{name:'keep-a.pdf 업로드 취소'})).toBeVisible();
    await expect(page.locator('#newDocumentBtn')).toBeEnabled();
    // 올리는 중에 창을 다시 열어 다른 파일을 골라 저장해도 거절하지 않는다. 뒤 줄에 선 파일은 새 창의 고른 목록에 섞이지 않는다.
    await page.locator('#newDocumentBtn').click();
    await expect(input).toBeEnabled();
    await expect(rows).toHaveCount(0);
    await input.setInputFiles([file('queued.pdf')]);
    await expect(rows).toHaveCount(1);
    await expect(page.getByRole('button',{name:'queued.pdf 선택 취소',exact:true})).toBeEnabled();
    await page.locator('#saveDocumentBtn').click();
    await expect(page.locator('#documentModal')).toBeHidden();
    await page.waitForTimeout(300);
    expect(state.uploads.length).toBe(1); // 줄 서기: 앞 올리기가 끝나기 전에는 다음 파일을 보내지 않는다
    state.release();
    await expect.poll(()=>state.uploads.length).toBe(2);
    state.hold=false;state.release();
    await expect.poll(()=>state.uploads.length).toBe(3);
    await expect(page.locator('#uploadDock:not([hidden]) .up-dock-text')).toHaveText('queued.pdf 올렸어요');
    await expect(sending).toHaveCount(0);
    expect(state.uploads.every(u=>u.path.endsWith('library-files')&&!u.raw.includes('remove.pdf'))).toBe(true);
    expect(state.uploads.map(u=>u.raw.match(/filename="([^"]+)"/)?.[1])).toEqual(['keep-a.pdf','keep-b.pdf','queued.pdf']);
    await page.locator('#newDocumentBtn').click();
    await input.setInputFiles([file('same.pdf')]);
    await page.getByRole('button',{name:'same.pdf 선택 취소',exact:true}).click();
    await expect(rows).toHaveCount(0);
    await input.setInputFiles([file('same.pdf')]);
    await expect(rows).toHaveCount(1);
    expect(state.errors).toEqual([]);
  });

  // BIZ-저장먼저닫기(S58-1): [저장]은 글 저장이 끝나면 창을 먼저 닫고 고른 파일은 뒤에서 올린다 — 올리는 동안 창·[+ 사업 보고]를 잠그지 않는다.
  test(`new meeting cancellation sends only retained files and closes on save, uploading behind ${width}px`,async({page})=>{
    const state=await boot(page,width);
    await addReport(page);
    await page.locator('#meetingNameSelect').selectOption('__other__');
    await page.locator('#meetingTitle').fill('새 회의');
    await fillDateTime(page,'#meetingAt','2026-10-10T10:00');
    await fillRecordText(page.locator('#meetingTranscript'),'회의 원문');
    await page.locator('#meetingFiles').setInputFiles([file('keep.pdf'),file('remove.pdf')]);
    expect(await selectionDraft(page)).toBe(true);
    const remove=page.getByRole('button',{name:'remove.pdf 선택 취소',exact:true});
    await remove.focus();await page.keyboard.press('Space');
    await expect(page.locator('#meetingSelectedFiles')).not.toContainText('remove.pdf');
    state.hold=true;
    await page.locator('#saveMeetingBtn').click();
    await expect.poll(()=>state.uploads.length).toBe(1);
    // 첫 파일이 아직 서버에 붙잡혀 있는데 창은 이미 닫혔다. 고른 목록에서 뺄 수 없고(창이 없음), 올리는 줄은 공용 막대 줄(보내는 동안 ✕ 올리기 취소)이 맡는다:
    // 폰은 하단바 위 한 줄, PC는 저장한 보고가 붙은 오른쪽 칸의 회의자료 올리는 줄.
    await expect(page.locator('#meetingModal')).toBeHidden();
    await expect(page.getByRole('button',{name:'keep.pdf 선택 취소',exact:true})).toBeHidden();
    // (PC는 그 칸이 화면 안에 보이면 칸의 줄이, 화면 아래에 있으면 하단바 위 한 줄이 맡는다 — 어느 쪽이든 공용 막대가 보인다.)
    const bar=page.locator('#uploadDock:not([hidden]) .up-bar');
    await expect(width<761?bar:bar.or(page.locator('#mcolResult #mrdDropRows .up-row [role="progressbar"]')).first()).toBeVisible();
    await expect(page.locator('#newMeetingBtn')).toBeEnabled();
    expect(await selectionDraft(page)).toBe(true); // 올리는 중 새로 고치면 줄에 선 파일이 사라지므로 먼저 묻는다
    state.hold=false;state.release();
    await expect(page.locator('#uploadDock:not([hidden]) .up-dock-text')).toHaveText('자료 1개 올렸어요');
    expect(state.uploads).toHaveLength(1);
    // MEET-파일AI분류: 새 사업 보고의 자료도 자료실 올리기와 같은 요청(meeting_id로 연결)이다.
    expect(state.uploads[0].path).toBe('/functions/v1/library-files');
    expect(state.uploads[0].raw).toContain('name="meeting_id"');
    expect(state.uploads[0].raw).toContain('keep.pdf');
    expect(state.uploads[0].raw).not.toContain('remove.pdf');
    expect(state.errors).toEqual([]);
  });

  // HOTFIX-회의첨부칸(S48-51): ⋯ [수정]으로 고치는 화면이 되어도 사진·회의자료 첨부 칸이 그대로 보이고, 거기서 올린 파일은 수정 저장 뒤 보는 화면에 남는다.
  test(`meeting edit screen keeps the attach area: pick file → save → file shows in view ${width}px`,async({page})=>{
    const state=await boot(page,width);
    await openMeetingResult(page,'meeting-1');
    const modal=page.locator('#meetingRoundDetailModal');
    await expect(modal.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2);
    await modal.locator('#mrdMore').click();
    await modal.locator('#mrdMoreMenu [data-mrd-more="edit"]').click();
    await expect(modal.locator('#mrdEditor')).toBeVisible();await expect(modal.locator('#mrdView')).toBeHidden();
    const attach=modal.locator('#mrdAttach');
    await expect(attach).toBeVisible();
    await expect(attach.locator('#mrdPickFiles')).toBeVisible();await expect(attach.locator('#mrdPickPhotos')).toBeVisible();
    await expect(attach.locator('#mrdMaterials .mrd-file-row')).toHaveCount(2);
    await attach.locator('#mrdPickFiles').click();await page.locator('#reportAddMenu [data-report-add="device"]').click(); // S67-39: [+] = 작은 메뉴 [기기에서 업로드]·[자료실에서 선택]
    await expect(page.locator('#documentModal')).toBeVisible();
    await page.locator('#libraryFileInput').setInputFiles([file('edit-added.pdf')]);
    await page.locator('#saveDocumentBtn').click();
    await expect(page.locator('#documentModal')).toBeHidden();
    await expect.poll(()=>state.uploads.length).toBe(1);
    expect(state.uploads[0].raw).toContain('name="meeting_id"');expect(state.uploads[0].raw).toContain('edit-added.pdf');
    await expect(modal.locator('#mrdEditor')).toBeVisible();
    await expect(attach.locator('#mrdMaterials .mrd-file-row')).toHaveCount(3);
    await fillRecordText(modal.locator('#mrdEditTranscript'),'첨부 뒤 고친 결과');
    await modal.locator('#mrdSaveEdit').click();
    await expect.poll(()=>state.meetingPatches.length).toBe(1);
    await expect(modal.locator('#mrdEditor')).toBeHidden();await expect(modal.locator('#mrdView')).toBeVisible();
    await expect(modal.locator('#mrdAttach #mrdMaterials .mrd-file-row')).toHaveCount(3);
    await expect(modal.locator('#mrdAttach #mrdMaterials')).toContainText('edit-added.pdf');
    await expect(modal.locator('#mrdEditAttach')).toHaveCount(0);
    expect(state.errors).toEqual([]);
  });

  // MEET-파일AI분류: 사업 보고 상세의 자료 [+]는 담당조직·프로젝트와 같은 자료실 올리기 창을 연다. 대기 파일은 ×로 뺄 수 있고 [등록]하면 meeting_id로 이 사업 보고에 붙는다.
  test(`meeting detail [+] opens the shared library upload window and attaches to the report ${width}px`,async({page})=>{
    const state=await boot(page,width);
    await openMeetingResult(page,'meeting-1');
    await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
    await expect(page.locator('#mrdFiles')).toHaveCount(0);
    await page.locator('#mrdPickFiles').click();await page.locator('#reportAddMenu [data-report-add="device"]').click(); // S67-39: [+] = 작은 메뉴 [기기에서 업로드]·[자료실에서 선택]
    await expect(page.locator('#documentModal')).toBeVisible();
    await expect(page.locator('#libraryUploadMeeting')).toContainText('사업 보고');
    await page.locator('#libraryFileInput').setInputFiles([file('detail-keep.pdf'),file('detail-remove.pdf')]);
    await expect(page.locator('[data-lu-upload-file]')).toHaveCount(2);
    await page.getByRole('button',{name:'detail-remove.pdf 선택 취소',exact:true}).click();
    await expect(page.locator('[data-lu-upload-file]')).toHaveCount(1);
    await page.locator('#saveDocumentBtn').click();
    await expect(page.locator('#documentModal')).toBeHidden();
    await expect.poll(()=>state.uploads.length).toBe(1);
    expect(state.uploads[0].path).toBe('/functions/v1/library-files');
    expect(state.uploads[0].raw).toContain('name="meeting_id"');
    expect(state.uploads[0].raw).toContain('detail-keep.pdf');
    expect(state.uploads[0].raw).not.toContain('detail-remove.pdf');
    await expect(page.locator('#mrdMaterials .mrd-file-row')).toHaveCount(3);
    expect(state.errors).toEqual([]);
  });
}

// These checks fail if any screen sends the provider-backed original, reads the
// next file before the current request settles, or posts an unreadable file.
async function observeSelectedFiles(page){
  await page.addInitScript(()=>{
    const originals=new Set(),nativeRead=File.prototype.arrayBuffer,nativeFetch=window.fetch;
    window.__copyReads=[];window.__copyUploads=[];window.__copyFailName='';
    document.addEventListener('change',event=>{
      if(event.target.matches('input[type=file]'))for(const file of event.target.files)originals.add(file);
    },true);
    File.prototype.arrayBuffer=async function(){
      if(originals.has(this)){
        window.__copyReads.push(this.name);
        if(this.name===window.__copyFailName)throw new DOMException('mock provider read failed','NotReadableError');
      }
      return nativeRead.call(this);
    };
    const note=(url,body)=>{
      if(/\/functions\/v1\/(library|meeting)-files$/.test(String(url))&&body instanceof FormData){
        const sent=body.get('file'),source=[...originals].find(file=>file.name===sent.name);
        window.__copyUploads.push({isOriginal:originals.has(sent),name:sent.name,type:sent.type,lastModified:sent.lastModified,sourceModified:source.lastModified,size:sent.size,sourceSize:source.size});
      }
    };
    window.fetch=function(url,options){note(url,options?.body);return nativeFetch.apply(this,arguments)};
    // UI-올리기진행표시 ②: 자료실·회의 파일은 XMLHttpRequest(실제 보낸 양)로 보낸다 — 보낸 몸통을 같은 자리에서 본다.
    const nativeOpen=XMLHttpRequest.prototype.open,nativeSend=XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open=function(method,url,...rest){this.__url=String(url);return nativeOpen.call(this,method,url,...rest)};
    XMLHttpRequest.prototype.send=function(body){note(this.__url,body);return nativeSend.call(this,body)};
  });
}
async function openUploadScreen(page,screen){
  if(screen==='library'){
    await clickView(page,'library');
    await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('library'));
    await page.locator('#newDocumentBtn').click();
    return {input:'#libraryFileInput',save:'#saveDocumentBtn',rows:'[data-lu-upload-file]',status:'#documentStatus'};
  }
  if(screen==='new meeting'){
    await addReport(page);
    await page.locator('#meetingNameSelect').selectOption('__other__');
    await page.locator('#meetingTitle').fill('사본 업로드 회의');
    await fillDateTime(page,'#meetingAt','2026-10-10T10:00');
    await fillRecordText(page.locator('#meetingTranscript'),'원문');
    return {input:'#meetingFiles',save:'#saveMeetingBtn',rows:'#meetingSelectedFiles > div',status:'#toast'};
  }
  await openMeetingResult(page,'meeting-1');
  await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
  // MEET-파일AI분류: 사업 보고 상세의 [+]는 자료실 올리기 창을 연다(저장 버튼 [등록]).
  await page.locator('#mrdPickFiles').click();await page.locator('#reportAddMenu [data-report-add="device"]').click(); // S67-39: [+] = 작은 메뉴 [기기에서 업로드]·[자료실에서 선택]
  await expect(page.locator('#documentModal')).toBeVisible();
  return {input:'#libraryFileInput',save:'#saveDocumentBtn',rows:'[data-lu-upload-file]',status:'#documentStatus'};
}
const READ_ERROR='파일을 읽지 못했어요. 파일을 다시 선택해 주세요.';
// 자료실·사업 보고 상세는 같은 자료 등록 창(#documentModal)으로 올린다 — [저장] 뒤 바로 닫히고 끝·실패는 공용 작은 알림.
// BIZ-저장먼저닫기(S58-1): 새 사업 보고 창도 [저장] 뒤 바로 닫힌다 — 끝·실패는 하단바 위 한 줄(#uploadDock: 글 + 작은 둘째 줄 까닭, 못 올린 것만 [다시 올리기]).
const viaWindow=screen=>screen!=='new meeting',noticeLine=page=>page.locator('#uploadDock:not([hidden]) .up-dock-text');
const dockLine=page=>page.locator('#uploadDock:not([hidden])'),dockRetry=page=>dockLine(page).getByRole('button',{name:'못 올린 파일 다시 올리기'});
for(const width of [390,1280])for(const screen of ['library','new meeting','meeting detail']){
  test(`memory copy: ${screen} sends metadata-preserving copies sequentially ${width}px`,async({page})=>{
    await observeSelectedFiles(page);
    const state=await boot(page,width),ui=await openUploadScreen(page,screen);
    state.hold=true;
    await page.locator(ui.input).setInputFiles([file('한글 자료.pdf'),file('second.pdf')]);
    if(ui.save){expect(await page.evaluate(()=>window.__copyReads)).toEqual([]);await page.locator(ui.save).click()}
    await expect.poll(()=>state.uploads.length).toBe(1);
    expect(await page.evaluate(()=>window.__copyReads)).toEqual(['한글 자료.pdf']);
    state.hold=false;state.release();
    await expect.poll(()=>state.uploads.length).toBe(2);
    if(ui.save)await expect(page.locator(ui.save)).toBeEnabled();
    const sent=await page.evaluate(()=>window.__copyUploads);
    expect(sent.map(file=>file.name)).toEqual(['한글 자료.pdf','second.pdf']);
    for(const file of sent){
      expect(file.isOriginal).toBe(false);
      expect(file.type).toBe('application/pdf');
      expect(file.lastModified).toBe(file.sourceModified);
      expect(file.size).toBe(file.sourceSize);
    }
    expect(state.uploads[0].raw).toContain('Content-Type: application/pdf');
    expect(state.uploads[0].raw).toContain('한글 자료.pdf');
    expect(await page.evaluate(()=>window.__copyReads)).toEqual(['한글 자료.pdf','second.pdf']);
    expect(state.errors).toEqual([]);
  });
  test(`memory copy: ${screen} read failure sends zero file requests ${width}px`,async({page})=>{
    await observeSelectedFiles(page);
    const state=await boot(page,width),ui=await openUploadScreen(page,screen);
    await page.evaluate(()=>window.__copyFailName='unreadable.pdf');
    await page.locator(ui.input).setInputFiles(file('unreadable.pdf'));
    if(ui.save)await page.locator(ui.save).click();
    if(viaWindow(screen)){
      // UX-먼저묻고뒤에처리 3차(S57-1): 자료 등록 창은 [저장] 뒤 바로 닫히고, 읽지 못한 까닭은 공용 작은 알림으로 뜬다. 다시 보낼 수 없는 파일이라 [다시]는 없다.
      await expect(page.locator('#documentModal')).toBeHidden();
      await expect(noticeLine(page)).toHaveText(READ_ERROR);
      await expect(page.locator('#uploadDock:not([hidden])')).toHaveAttribute('role','alert');
      await expect(page.locator('#uploadDock:not([hidden]) [data-up-act="note-act"]')).toHaveCount(0);
    }else{
      // 새 사업 보고: 창은 바로 닫히고, 읽지 못한 까닭은 하단바 위 한 줄에 남는다. 다시 보낼 수 없는 파일이라 [다시 올리기]는 없다.
      await expect(page.locator('#meetingModal')).toBeHidden();
      await expect(dockLine(page).locator('.up-dock-text')).toHaveText('자료 1개 못 올렸어요');
      await expect(dockLine(page).locator('.up-dock-note')).toHaveText(READ_ERROR);
      await expect(dockLine(page)).toHaveAttribute('role','alert');
      await expect(dockRetry(page)).toHaveCount(0);
    }
    if(ui.save)await expect(page.locator(ui.save)).toBeEnabled();
    expect(state.uploads).toEqual([]);
    expect(await page.evaluate(()=>window.__copyUploads)).toEqual([]);
    expect(await page.evaluate(()=>window.__copyReads)).toEqual(['unreadable.pdf']);
    if(screen==='library'){
      // 창을 다시 열면 읽지 못한 파일은 남아 있지 않다(다시 읽지도, 보내지도 않는다). 파일을 다시 고르면 올라간다.
      await page.locator('#newDocumentBtn').click();
      await expect(page.locator(ui.rows)).toHaveCount(0);
      expect(state.uploads).toEqual([]);
      expect(await page.evaluate(()=>window.__copyReads)).toEqual(['unreadable.pdf']);
      await page.locator(ui.input).setInputFiles(file('reselected.pdf'));
      // UX-알림하나로(S59-21): 못 올린 알림(아래 한 줄)은 누를 때까지 남지만, 창이 열려 있으면 위쪽으로 올라가 창의 [등록]을 가리지 않는다.
      const note=await page.locator('#uploadDock:not([hidden])').boundingBox(),save=await page.locator(ui.save).boundingBox();
      if(note&&save)expect(note.y+note.height<=save.y||note.y>=save.y+save.height,'아래 한 줄이 창 단추를 가리지 않는다').toBe(true);
      await page.locator(ui.save).click();
      await expect(page.locator('#documentModal')).toBeHidden();
      await expect.poll(()=>state.uploads.length).toBe(1);
      expect(await page.evaluate(()=>window.__copyReads)).toEqual(['unreadable.pdf','reselected.pdf']);
    }
    expect(state.errors).toEqual([]);
  });
  test(`memory copy: ${screen} skips only the unreadable file ${width}px`,async({page})=>{
    await observeSelectedFiles(page);
    const state=await boot(page,width),ui=await openUploadScreen(page,screen);
    await page.evaluate(()=>window.__copyFailName='unreadable.pdf');
    await page.locator(ui.input).setInputFiles([file('unreadable.pdf'),file('good.pdf')]);
    if(ui.save)await page.locator(ui.save).click();
    if(viaWindow(screen)){
      // 창은 바로 닫히고, 읽은 파일은 올라가고 읽지 못한 파일만 알림에 남는다([다시] 없음).
      await expect(page.locator('#documentModal')).toBeHidden();
      await expect(noticeLine(page)).toHaveText('1개 완료 · 1개 미완료. '+READ_ERROR);
      await expect(page.locator('#uploadDock:not([hidden]) [data-up-act="note-act"]')).toHaveCount(0);
    }else{
      // 새 사업 보고: 읽은 파일은 올라가고 읽지 못한 파일만 하단바 위 한 줄에 남는다([다시 올리기] 없음).
      await expect(page.locator('#meetingModal')).toBeHidden();
      await expect(dockLine(page).locator('.up-dock-text')).toHaveText('자료 1개 못 올렸어요');
      await expect(dockLine(page).locator('.up-dock-note')).toHaveText('자료 1개 올렸어요 · '+READ_ERROR);
      await expect(dockRetry(page)).toHaveCount(0);
    }
    if(ui.save)await expect(page.locator(ui.save)).toBeEnabled();
    expect(state.uploads).toHaveLength(1);
    expect(state.uploads[0].raw).toContain('good.pdf');
    expect(state.uploads[0].raw).not.toContain('unreadable.pdf');
    expect(await page.evaluate(()=>window.__copyReads)).toEqual(['unreadable.pdf','good.pdf']);
    expect(state.errors).toEqual([]);
  });
}

// FILE-첨부삭제 결정 3(S56-57): 보고 자료 줄의 ×는 없어지고 [삭제]는 줄 ⋯ 안에 있다 — ⋯를 연 뒤 누른다.
const mrdMore=(page,id='doc-0')=>page.locator(`#mrdMaterials [data-mrd-doc-row="${id}"] .file-line-more > summary`).click();
// FILE-첨부삭제 결정 3(2026-11-11 사용자 '추천대로'): 보고 자료 줄 ⋯ → [빼기](이 보고에서만 떼기, 자료실·Drive 그대로) / [삭제](예전 × 길).
for(const width of [412,1280])test(`보고 자료 ⋯ [빼기]: 한 번 묻고 이 보고 줄만 떼고, 자료실 자료·Drive는 그대로 ${width}px`,async({page})=>{
  const state=await boot(page,width);
  await openMeetingResult(page,'meeting-1');
  const rows=page.locator('#mrdMaterials .mrd-file-row');await expect(rows).toHaveCount(2);
  await expect(page.locator('#mrdMaterials .file-line-x')).toHaveCount(0);
  await mrdMore(page);
  const panel=page.locator('#mrdMaterials [data-mrd-doc-row="doc-0"] .file-line-more-panel');
  await expect(panel.getByRole('button')).toHaveText(['빼기','삭제']); // 이 가짜 자료는 Drive 파일 번호가 없어 열기·다운로드 없음(있으면 그 앞에, meeting-columns.spec)
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/report-file-menu-${width}.png`});
  // 아니오: 아무 요청 없음
  await panel.locator('[data-mrd-detach-document]').click();
  await expect(page.locator('.kptu-ask .kptu-ask-note')).toHaveText('자료와 파일은 업무 자료·Drive에 그대로 있고, 이 보고에 붙은 표시만 풀려요.');
  expect(await answerAsk(page,false)).toBe('“first.pdf”을(를) 이 보고에서 뺄까요?');
  expect(state.docPatches||[]).toEqual([]);await expect(rows).toHaveCount(2);
  await mrdMore(page);await panel.locator('[data-mrd-detach-document]').click();await answerAsk(page,true);
  await expect(rows).toHaveCount(1);await expect(rows).toContainText('second.pdf');
  expect(state.docPatches).toHaveLength(1);
  expect(state.docPatches[0].q).toMatchObject({id:'eq.doc-0',workspace_id:'eq.ws',meeting_id:'eq.meeting-1'});
  expect(state.docPatches[0].body).toMatchObject({meeting_id:null});
  expect(state.deletes).toEqual([]);expect(state.docs.map(d=>d.id)).toEqual(['doc-0','doc-1']);
  // S67-39: 뺀 뒤 [되돌리기] 작은 알림(연결 해제와 같은 공용). 누르면 아직 어느 보고에도 안 붙은 그 줄만 다시 이 보고에.
  const undo=page.locator('[data-undo-notice]');
  await expect(undo.locator('[data-undo-text]')).toHaveText('이 보고에서 뺐어요. 자료는 업무 자료에 그대로 있어요.');
  await undo.locator('[data-undo-action]').click();
  await expect(rows).toHaveCount(2);
  expect(state.docPatches).toHaveLength(2);
  expect(state.docPatches[1].q).toMatchObject({id:'eq.doc-0',workspace_id:'eq.ws',meeting_id:'is.null'});
  expect(state.docPatches[1].body).toMatchObject({meeting_id:'meeting-1'});
  await expect(undo.locator('[data-undo-text]')).toHaveText('다시 붙였어요.');
  expect(state.errors).toEqual([]);
});
