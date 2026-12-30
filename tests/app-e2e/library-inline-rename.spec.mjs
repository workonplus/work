// LIB-줄안이름바꾸기: 자료실 줄에서 창 없이 제목을 바꾼다(메뉴 [이름 바꾸기 F2] · 줄을 고른 채 F2). Synthetic server only. Fake documents, 390 and 1280.
import { appOrigin } from './helpers/test-origin.mjs';
import { test, expect } from '@playwright/test';
import { enterLogin } from './helpers/login-entry.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { revealLibraryRow } from './helpers/library-tree.mjs';
import {expectRenameButtonsOneLook} from './helpers/rename-buttons.mjs';
import { screenFind } from './helpers/screen-find.mjs';
import { openRowMenuOn, fingerIfPhone } from './helpers/finger.mjs'; // S73-137: 손가락 기기는 줄 ⋯, 마우스 기기는 그 줄 우클릭(C11)

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const now=()=>new Date().toISOString();
const eq=(url,key)=>String(url.searchParams.get(key)||'').replace(/^eq\./,'');
const DOC=n=>`e1000000-0000-4000-8000-${String(n).padStart(12,'0')}`;

function doc(n,over={}){
  return {id:DOC(n),workspace_id:'workspace-1',project_id:null,organization_id:null,meeting_id:null,title:'가상 본교섭 요구안',category:'교섭',source:null,document_date:null,
    description:null,tags:[],file_id:'driveFile'+n,file_name:'원본'+n+'.hwpx',mime_type:'application/x-hwp',file_size:2048,drive_url:'https://drive.google.com/file/d/driveFile'+n+'/view',
    created_at:'2026-09-01T00:00:00Z',updated_at:'2026-09-01T00:00:00Z',field_origin:{title:'ai'},auto_classified:true,classification_note:'자동 분류',
    extracted_text:'글자',extraction_status:'ready',previous_files:[],reclassify_needed:false,...over};
}
function baseState(){
  return {user:{id:'user-1',email:'owner@example.org',user_metadata:{display_name:'업무 자료 관리자'}},workspace:{id:'workspace-1',slug:'team',name:'웹2'},
    docs:[doc(1),doc(2,{title:'두 번째 자료'})],patches:[],opened:0};
}
async function mockApp(page,state){
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname,method=req.method();
    const body=(()=>{try{return req.postDataJSON()}catch{return null}})();
    const ok=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data??null)});
    if(path==='/auth/v1/token')return ok({access_token:'e2e-access',refresh_token:'e2e-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:state.user});
    if(path==='/auth/v1/user')return ok(state.user);
    if(path==='/auth/v1/logout')return ok({});
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[],eventColors:{}});
    if(path.startsWith('/functions/v1/'))return ok({});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'workspace-1',user_id:state.user.id,role:'owner',workspace:state.workspace,created_at:now()}]);
    if(path==='/rest/v1/app_profiles')return ok([{user_id:state.user.id,display_name:'업무 자료 관리자',document_categories:['교섭','투쟁','교육','선전','정책','회의','기타']}]);
    if(path==='/rest/v1/app_workspaces')return ok([state.workspace]);
    if(path==='/rest/v1/app_meetings')return ok([]);
    if(path==='/rest/v1/app_library_classify_attempts')return ok({message:'not found'},404);
    if(path==='/rest/v1/app_documents'){
      const id=eq(url,'id');
      if(method==='GET')return ok(state.docs.filter(x=>(!id||x.id===id)&&(!url.searchParams.has('or')||!['ready','error'].includes(x.extraction_status))));
      if(method==='PATCH'){
        state.patches.push({id,body});
        const rows=state.docs.filter(row=>row.id===id);rows.forEach(row=>Object.assign(row,body||{}));
        return ok(rows);
      }
    }
    if(path.startsWith('/rest/v1/'))return ok([]);
    return ok({});
  });
}
async function boot(page,width,{edit=null,before=null}={}){
  await page.setViewportSize({width,height:900});await fingerIfPhone(page,width);
  const state=baseState();edit?.(state);await mockApp(page,state);await before?.(state);
  // 입력칸을 눌러도 줄의 '열기'(Drive 새 탭)가 일어나지 않는지 본다.
  page.context().on('page',()=>{state.opened++});
  await page.goto(`${appOrigin}/app/?view=library`);
  await enterLogin(page);await signInWithSession(page,'owner@example.org');
  await expect(page.locator('#appView')).toBeVisible({timeout:10000});
  await expect(page.locator('[data-lu-document]')).toHaveCount(2);
  return state;
}
const row=(page,n)=>page.locator(`[data-lu-document="${DOC(n)}"]`);

for(const width of [390,1280])test.describe(`줄 안 이름 바꾸기 ${width}`,()=>{
  // 빠짐12(ATT-이름고치기 자료실): 보이는 이름이 파일 이름 그대로인 자료는 첨부 공용 고치는 칸 — 확장자 따로, [AI 이름] 추천, 저장은 Drive 원본 이름도 같이.
  test('파일 이름 그대로인 자료: 공용 수정하는 칸·[AI 이름]·Drive 원본 이름 같이',async({page})=>{
    const calls=[];
    const state=await boot(page,width,{edit:s=>{s.docs[1]=doc(2,{title:'',file_name:'216079.pdf',mime_type:'application/pdf'})},before:async s=>{
      await page.route(`${SB}/functions/v1/ai-assist`,route=>{calls.push(route.request().postDataJSON());return route.fulfill({json:{ok:true,name:'교섭 위원 명단'}})});
      await page.route(`${SB}/functions/v1/document-actions`,route=>{const b=route.request().postDataJSON();calls.push(b);const d=s.docs[1];d.file_name=b.base+'.pdf';
        return route.fulfill({json:{ok:true,drive_file_id:d.file_id,name:d.file_name,notes:[],updated:{documents:1}}})});
    }});
    await revealLibraryRow(page,DOC(2));
    await openRowMenuOn(row(page,2),'.lu-more-trigger');
    await page.locator('#luMorePanel [data-lu-rename]').click();
    const input=row(page,2).locator('.fr-input');
    await expect(input).toBeFocused();await expect(input).toHaveValue('216079');
    await expect(row(page,2).locator('.fr-ext')).toHaveText('.pdf');
    await row(page,2).locator('[data-fr-ai]').click();
    await expect(input).toHaveValue('교섭 위원 명단');
    expect(calls[0]).toEqual({kind:'file_name',target:'document',id:DOC(2),drive_file_id:'driveFile2'});
    await input.press('Enter');
    await expect.poll(()=>calls.length).toBe(2);
    expect(calls[1]).toEqual({action:'rename-file',target:'document',id:DOC(2),drive_file_id:'driveFile2',base:'교섭 위원 명단'});
    await expect(row(page,2).locator('.lu-row-title')).toHaveText(/교섭 위원 명단/);
    expect(state.patches).toHaveLength(0);expect(state.opened).toBe(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });

  // 2026-12-29 화면 검증: 올린 파일(제목이 파일 이름 그대로)의 이름 칸은 쓰는 동안 목록이 다시 그려지면 쓰던 글과 함께 사라졌다.
  test('파일 이름 칸: 쓰는 동안 뒤에서 목록을 다시 읽어도 칸·글·초점 그대로, 칸 밖을 누른 뒤 다시 그려도 새 줄로 이어짐',async({page})=>{
    const state=await boot(page,width,{edit:s=>{s.docs[1]=doc(2,{title:'',file_name:'216079.pdf',mime_type:'application/pdf'})}});
    await revealLibraryRow(page,DOC(2));
    await openRowMenuOn(row(page,2),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-rename]').click();
    const input=row(page,2).locator('.fr-input');await expect(input).toBeFocused();
    await input.fill('쓰던 이름');
    await input.evaluate(el=>{window.__box=el;el.setSelectionRange(2,2)});
    const refresh=()=>page.evaluate(async()=>{window.dispatchEvent(new CustomEvent('kptu:documents-changed'));await window.KPTURuntime.quiet();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
    state.docs.push(doc(3,{title:'셋째 자료'}));
    await refresh();
    await expect(input).toBeFocused();await expect(input).toHaveValue('쓰던 이름');
    expect(await input.evaluate(el=>[el===window.__box,el.selectionStart])).toEqual([true,2]);
    // 칸 밖을 눌러 초점이 나간 뒤에는 목록이 새로 그려지고, 쓰던 칸은 새 줄 같은 자리로 옮겨진다.
    await page.evaluate(()=>document.activeElement.blur());await refresh();
    await expect(row(page,3)).toHaveCount(1);
    await expect(input).toHaveValue('쓰던 이름');expect(await input.evaluate(el=>el===window.__box)).toBe(true);
    await input.press('Escape');await expect(input).toHaveCount(0);await expect(row(page,2).locator('.lu-row-title')).toContainText('216079');
    expect(state.patches).toHaveLength(0);
  });

  // 공용 수정하는 칸도 이름 칸이다: 쓰는 동안 뒤에서 목록을 다시 읽어 그려도 칸과 글이 그대로다(다시 그리기는 칸이 닫힌 뒤로 미룬다).
  // 자료 제목·노트·폴더 칸만 미루고 이 칸은 빠져 있어, 쓰던 이름이 말없이 사라졌다.
  test('파일 이름 그대로인 자료: 쓰는 동안 목록이 다시 그려져도 쓰던 이름이 남고, 닫으면 한 번 그린다',async({page})=>{
    await boot(page,width,{edit:s=>{s.docs[1]=doc(2,{title:'',file_name:'216079.pdf',mime_type:'application/pdf'})}});
    await revealLibraryRow(page,DOC(2));
    await openRowMenuOn(row(page,2),'.lu-more-trigger');
    await page.locator('#luMorePanel [data-lu-rename]').click();
    const input=row(page,2).locator('.fr-input');
    await expect(input).toBeFocused();await input.fill('쓰던 이름');
    const redraw=()=>page.evaluate(async()=>{const seen=document.querySelector('#documentList').firstElementChild;window.dispatchEvent(new CustomEvent('kptu:documents-changed'));await window.KPTURuntime.quiet();await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return seen===document.querySelector('#documentList').firstElementChild});
    expect(await redraw()).toBe(true);await expect(input).toBeFocused();await expect(input).toHaveValue('쓰던 이름');
    // [취소]로 닫으면 미뤄 둔 그리기가 돈다(목록이 새로 쓰여 표시해 둔 옛 줄이 없다). 이름은 그대로다.
    await page.evaluate(()=>{document.querySelector('#documentList').firstElementChild.dataset.e2eOld='1'});
    await row(page,2).locator('[data-fr-cancel]').click();
    await expect(page.locator('#documentList [data-e2e-old]')).toHaveCount(0);
    await expect(row(page,2).locator('.fr-box')).toHaveCount(0);
    await expect(row(page,2).locator('.lu-row-title')).toHaveText(/216079/);
  });
  // 이 칸은 바깥을 눌러도 닫히지 않는다: 칸을 연 채 사람이 한 일(찾기·접기·선택·삭제)은 바로 목록에 보여야 한다. 쓰던 글은 새 줄로 이어지고, 그 줄이 목록에서 빠지면 칸도 닫힌다.
  test('파일 이름 칸을 연 채 찾기·접기·선택·다른 자료 삭제가 바로 반영되고 쓰던 이름은 남는다',async({page})=>{
    await boot(page,width,{edit:s=>{s.docs[1]=doc(2,{title:'',file_name:'216079.pdf',mime_type:'application/pdf',created_at:now()});s.docs[0].created_at=now()},before:async st=>{
      await page.route(`${SB}/rest/v1/rpc/app_trash_list`,route=>route.fulfill({json:[]}));await page.route(`${SB}/functions/v1/document-actions`,route=>{const gone=route.request().postDataJSON().document_ids||[];st.docs=st.docs.filter(d=>!gone.includes(d.id));return route.fulfill({json:{ok:true}})});
    }});
    await revealLibraryRow(page,DOC(2));
    const list=n=>page.locator(`#documentList [data-lu-document="${DOC(n)}"]`),input=page.locator('#documentList .fr-input');
    const fold=page.locator('[data-lu-recent-fold]'),openBox=async()=>{await openRowMenuOn(list(2),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-rename]').click();await expect(input).toBeFocused();await input.fill('쓰던 이름')};
    await openBox();
    // 최근 올린 파일 접기: 쓰던 칸은 폴더 쪽 줄에 그대로 있다.
    const was=await fold.getAttribute('aria-expanded');
    await fold.click();await expect(fold).toHaveAttribute('aria-expanded',was==='true'?'false':'true');await expect(input).toHaveValue('쓰던 이름');
    await fold.click();await expect(fold).toHaveAttribute('aria-expanded',was);await expect(input).toHaveValue('쓰던 이름');
    // 찾기: 쓰던 줄이 걸리면 칸이 남고, 다른 자료만 걸리면 칸도 닫힌다.
    const search=await screenFind(page);await expect(input).toHaveValue('쓰던 이름');
    await search.fill('216079');await expect(list(1)).toHaveCount(0);await expect(input).toHaveValue('쓰던 이름');
    await search.fill('요구안');await expect(list(2)).toHaveCount(0);await expect(list(1)).toHaveCount(1);await expect(input).toHaveCount(0);
    await search.fill('');await expect(list(2)).toHaveCount(1);await expect(list(2).locator('.lu-row-title')).toHaveText(/216079/);
    await search.press('Escape');await expect(page.locator('.mobile-shell-header #gsScreenInput')).toBeHidden(); // 폰: 펼친 찾기 칸을 접고 이어 간다
    // 다른 줄 메뉴 [선택]: 선택 칸이 바로 보인다.
    await openBox();
    await openRowMenuOn(list(1),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-pick-start]').click();
    await expect(page.locator(`#documentList [data-lu-pick="${DOC(1)}"]`)).toBeChecked();await expect(input).toHaveValue('쓰던 이름');
    await page.keyboard.press('Escape');await expect(page.locator('#documentList [data-lu-pick]')).toHaveCount(0);await expect(input).toHaveValue('쓰던 이름');
    // 다른 자료 [삭제]: 그 줄이 바로 빠진다.
    await openRowMenuOn(list(1),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-delete]').click();
    await expect(list(1)).toHaveCount(0);await expect(input).toHaveValue('쓰던 이름');
    await input.press('Escape');await expect(input).toHaveCount(0);await expect(list(2).locator('.lu-row-title')).toHaveText(/216079/);
  });

  test('메뉴: 맨 위 [이름 바꾸기] → Enter 저장(사용자 값) → 되돌리기',async({page})=>{
    const state=await boot(page,width);
    await revealLibraryRow(page,DOC(1));
    await openRowMenuOn(row(page,1),'.lu-more-trigger');
    const buttons=page.locator('#luMorePanel button');
    await expect(buttons.first()).toHaveText('선택');await expect(buttons.nth(1)).toHaveText(/^이름 바꾸기/);
    await expect(buttons.filter({hasText:/^(Drive에서 열기|다운로드)$/})).toHaveText(['Drive에서 열기','다운로드']);
    await expect(page.locator('#luMorePanel [data-lu-edit]')).toHaveText('정보 수정…');
    await expect(buttons.last()).toHaveText('삭제');
    await expect(page.locator('#luMorePanel .lu-menu-sep')).toHaveCount(1);
    for(const b of await buttons.all())expect((await b.boundingBox()).height).toBeLessThan(44);
    await page.locator('#luMorePanel [data-lu-rename]').click();
    const input=row(page,1).locator('.lu-rename-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('가상 본교섭 요구안');
    expect(await input.evaluate(el=>[el.selectionStart,el.selectionEnd])).toEqual([0,'가상 본교섭 요구안'.length]);
    await input.fill('새 이름 요구안');await input.press('Enter');
    await expect(row(page,1).locator('.lu-row-title')).toHaveText('새 이름 요구안');
    await expect(page.locator('#libraryFolderStatusLine')).toContainText('이름을 바꿨어요');
    expect(state.patches).toHaveLength(1);
    const sent=state.patches[0].body;
    expect(sent.title).toBe('새 이름 요구안');expect(sent.field_origin.title).toBe('user');expect(sent.auto_classified).toBe(false);
    expect('file_name' in sent).toBe(false);
    expect(state.docs[0].file_name).toBe('원본1.hwpx');
    expect(state.opened).toBe(0);
    await page.locator('#libraryFolderStatusLine .lu-undo').click();
    await expect(row(page,1).locator('.lu-row-title')).toHaveText('가상 본교섭 요구안');
    expect(state.patches).toHaveLength(2);expect(state.patches[1].body.field_origin).toEqual({title:'ai'});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });

  test('Esc는 취소, 바깥 누르기는 저장, 같은 이름·빈 이름은 저장하지 않음',async({page})=>{
    const state=await boot(page,width);
    await revealLibraryRow(page,DOC(1));
    const start=async()=>{await openRowMenuOn(row(page,1),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-rename]').click();return row(page,1).locator('.lu-rename-input')};
    let input=await start();await input.fill('버릴 이름');await input.press('Escape');
    await expect(row(page,1).locator('.lu-rename-input')).toHaveCount(0);
    await expect(row(page,1).locator('.lu-row-title')).toHaveText('가상 본교섭 요구안');
    input=await start();await input.press('Enter');
    await expect(row(page,1).locator('.lu-rename-input')).toHaveCount(0);
    input=await start();await input.fill('   ');await input.press('Enter');
    await expect(row(page,1).locator('.lu-row-title')).toHaveText('가상 본교섭 요구안');
    expect(state.patches).toHaveLength(0);
    input=await start();await input.fill('바깥을 눌러 저장');
    if(page.viewportSize().width<=760)await page.locator('.mobile-shell-header [data-mobile-view-name]').click();else await page.locator('#libraryView .lu-search-row').click({position:{x:1,y:1}});/* 바깥 누르기(LOOK-다섯가지 ④: 폰은 고르기가 앱 머리 줄로 올라가 본문 첫 줄이 비어 있다) */
    await expect(row(page,1).locator('.lu-row-title')).toHaveText('바깥을 눌러 저장');
    expect(state.patches).toHaveLength(1);expect(state.patches[0].body.title).toBe('바깥을 눌러 저장');
    expect(state.opened).toBe(0);
  });

  if(width>=761)test('PC: 줄을 선택한 채 F2',async({page})=>{
    const state=await boot(page,width);
    await revealLibraryRow(page,DOC(2));
    await row(page,2).focus();await page.keyboard.press('F2');
    const input=row(page,2).locator('.lu-rename-input');
    await expect(input).toBeFocused();await expect(input).toHaveValue('두 번째 자료');
    await input.fill('F2로 바꿈');await input.press('Enter');
    await expect(row(page,2).locator('.lu-row-title')).toHaveText('F2로 바꿈');
    expect(state.patches.map(p=>p.id)).toEqual([DOC(2)]);
    // 입력칸 안의 F2·Space는 줄을 열거나 다시 시작하지 않는다.
    await expect(row(page,2)).toBeFocused();
  });
});

// OPS-빠진일2차 4(S59-22, 사용자 11/11 14:55 "제안대로 전부"): 파일 이름 수정 칸의 [AI 이름]은 [이름 추천 받기]. 폰 412에서도 칸 안에서 넘치지 않는다.
// KPTU_SHOTS=1이면 docs/design/screens/s59-22/에 PC 1280·폰 412 사진을 남긴다(가짜 자료만).
const SHOTS=process.env.KPTU_SHOTS==='1';
const shot22=async(page,name)=>{if(SHOTS){await page.waitForTimeout(250);await page.screenshot({path:`docs/design/screens/s59-22/${name}.png`})}};
for(const width of [1280,412])test(`파일 이름 수정 칸 단추 이름: [이름 추천 받기] ${width}`,async({page})=>{
  await boot(page,width,{edit:s=>{s.docs[1]=doc(2,{title:'',file_name:'216079.pdf',mime_type:'application/pdf'})}});
  await revealLibraryRow(page,DOC(2));
  await openRowMenuOn(row(page,2),'.lu-more-trigger');
  await page.locator('#luMorePanel [data-lu-rename]').click();
  await expect(row(page,2).locator('.fr-input')).toBeFocused();
  const ai=row(page,2).locator('[data-fr-ai]');
  await expect(ai).toBeVisible();
  await expect(ai).toHaveText('이름 추천 받기');
  await expect(row(page,2).getByRole('button',{name:'AI 이름',exact:true})).toHaveCount(0);
  await expectRenameButtonsOneLook(row(page,2)); // UI-이름고치기단추(S69-100): 세 단추 한 모양
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await shot22(page,`${width===1280?'pc-1280':'phone-412'}-file-rename-suggest-button`);
});
