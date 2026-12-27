import {SHEET as AOP_SHEET,pressName,pressNamesAndSave,openFolds} from './helpers/area-org-picker.mjs';
import {openBasketNote} from './helpers/basket-more.mjs';
import {expandLibraryTree,revealLibraryRow} from './helpers/library-tree.mjs';
import {onlyLibraryCategories,showAllLibraryCategories,readLibraryCategories} from './helpers/library-categories.mjs';
import {test,expect} from '@playwright/test';
import {mkdirSync} from 'node:fs';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import { pickBasketView, openBasketUpdate } from './helpers/forget-view.mjs';
import {screenFind} from './helpers/screen-find.mjs';
import {openRowMenuOn} from './helpers/finger.mjs';

// UI-바구니첨부메모 PR 1: 글 없는 첨부 메모 화면(①~⑥), 프로젝트 [자료로 넣기](⑦⑧), 프로젝트 [자료] 묶음·전체 보기(⑩),
// 분류 7개 칩·꼬리표(⑪, 저장 값은 그대로). Supabase REST·Edge 경계만 합성이고 화면은 실제 앱이다.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-10-06T01:00:00Z';
const ONLY='10000000-0000-4000-8000-000000000001',TEXT='10000000-0000-4000-8000-000000000002';
const P='20000000-0000-4000-8000-000000000001',OLD='20000000-0000-4000-8000-000000000002',O='30000000-0000-4000-8000-000000000001';
const HWP={drive_file_id:'drive-hwp',file_name:'임단협 요구안.hwp',mime_type:'application/x-hwp',size_bytes:2048};
const PDF={drive_file_id:'drive-pdf',file_name:'공문.pdf',mime_type:'application/pdf',size_bytes:4096};
const reviewDir=process.env.UI_REVIEW_DIR||'';
const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>['select','order','limit','offset'].includes(key)||(value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key])):value==='is.null'?row[key]==null:value==='not.is.null'?row[key]!=null:true)));

async function fixture(page,{width=390,scheme='light',docs=null}={}){
 await page.setViewportSize({width,height:900});await page.emulateMedia({colorScheme:scheme});
 await openHome(page);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error')errors.push(e.text());});
 const note=(id,raw,attachments)=>({id,workspace_id:'w',kind:'basket',occurred_at:stamp,updated_at:stamp,raw_text:raw,ai_export_allowed:true,archived_at:null,attachments,metadata:{}});
 const space=(id,name)=>({id,workspace_id:'w',owner_id:'home-test',created_by:'home-test',name,status:'active',visibility:'private',sort_order:10,parent_id:null,created_at:stamp,updated_at:stamp,metadata:{project_system:'v2'}});
 const tables={
  app_notes:[note(ONLY,'',[HWP,PDF]),note(TEXT,'10/20 교섭 결과\n2차 교섭 일정 합의',[PDF])],
  app_spaces:[space(P,'합성 임단협'),space(OLD,'합성 지난 교섭')],
  app_suborganizations:[{id:O,workspace_id:'w',name:'합성 한빛지부',active:true}],
  app_suborganization_assignees:[{organization_id:O,user_id:'home-test'}],
  app_documents:docs||[{id:'doc-hwp',workspace_id:'w',project_id:OLD,meeting_id:null,title:'임단협 요구안',file_id:'drive-hwp',file_name:'임단협 요구안.hwp',mime_type:'application/x-hwp',category:'교섭자료',document_date:'2026-09-14',drive_url:'https://example.org/hwp',created_at:'2026-09-14T01:00:00Z'}],
  app_record_links:[],app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_milestones:[],app_project_comments:[],app_suborganization_updates:[],
 };
 const state={tables,requests:[],rpc:[],sends:[],errors};
 state.calls=(table,method)=>state.requests.filter(r=>r.table===table&&r.method===method);
 await page.route(SB+'/rest/v1/**',async route=>{
  const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop(),method=req.method();
  if(table==='app_basket_confirm_links'){
   const body=req.postDataJSON();state.rpc.push(body);
   for(const t of body.p_targets)tables.app_record_links.push({id:'40000000-0000-4000-8000-'+String(tables.app_record_links.length+1).padStart(12,'0'),workspace_id:'w',note_id:body.p_note_id,status:'confirmed',summary:t.summary,[t.kind==='project'?'project_id':'organization_id']:t.target_id});
   return route.fulfill({json:{ok:true,created:body.p_targets.length,existing:0}});
  }
  if(!Object.hasOwn(tables,table))return route.fallback();
  const body=method==='GET'?null:req.postDataJSON();state.requests.push({table,method,query:Object.fromEntries(url.searchParams),body});
  let rows=matching(tables[table],url.searchParams);
  if(method==='PATCH')rows.forEach(row=>Object.assign(row,body));
  if(table==='app_record_links'&&method==='GET'){
   const spaceName=id=>tables.app_spaces.find(s=>s.id===id)?.name;
   rows=rows.filter(r=>!url.searchParams.has('google_task_id')).map(r=>({...r,note:tables.app_notes.find(n=>n.id===r.note_id),project:r.project_id?{name:spaceName(r.project_id)}:null,organization:r.organization_id?{name:'합성 한빛지부'}:null}));
  }
  const offset=Number(url.searchParams.get('offset')||0);
  return route.fulfill({json:method==='GET'?rows.slice(offset):rows});
 });
 // register-basket-attachment: the server makes one library document per Drive file.
 await page.route(SB+'/functions/v1/document-actions',route=>{
  const body=route.request().postDataJSON();state.sends.push(body);
  const found=tables.app_documents.find(d=>d.file_id===body.drive_file_id);
  if(found)return route.fulfill({json:{ok:true,result:'exists',document:{id:found.id,title:found.title}}});
  const file=[HWP,PDF].find(f=>f.drive_file_id===body.drive_file_id);
  const doc={id:'doc-'+body.drive_file_id.slice(6),workspace_id:'w',project_id:null,meeting_id:null,title:file.file_name.replace(/\.[^.]+$/,''),file_id:file.drive_file_id,file_name:file.file_name,mime_type:file.mime_type,category:'기타',document_date:null,drive_url:'https://example.org/'+file.drive_file_id,created_at:'2026-10-06T01:00:00Z'};
  tables.app_documents.push(doc);return route.fulfill({json:{ok:true,result:'created',document:{id:doc.id,title:doc.title}}});
 });
 return state;
}
// 폰 폭은 손가락 누르기. locator.tap()은 목록이 다시 그려져 줄이 바뀌어도 새 줄을 다시 찾아 그 가운데를 누른다
// (좌표를 먼저 재고 누르면, 재는 사이 목록이 다시 그려질 때 'Element is not attached'로 깨졌다).
async function tap(page,locator,width){await expect(locator).toBeVisible();if(width<761)await locator.tap();else await locator.click();}
async function openNote(page,id,width){
 await page.evaluate(()=>window.KPTURouter.go('basket'));await openBasketNote(page,id,width<761?l=>l.tap():null); // S71-58: 자료로 넣은(처리한) 메모는 주소로
 const detail=page.locator('[data-basket-detail]');await expect(detail.locator('[data-basket-attachments]')).not.toBeEmpty();return detail;
}
async function pick(page,detail,kind,name,width){
 await tap(page,detail.locator(`[data-manual-pick="${kind}"]`),width);
 // S52-01 ③a: 담당조직·사업영역은 공용 고르기 창(여러 개 고르기 + [넣기]).
 await pressNamesAndSave(page,name);
}
async function capture(page,info,name,locator=null){
 const path=reviewDir?`${reviewDir}/${name}.png`:info.outputPath(name+'.png');
 if(reviewDir)mkdirSync(reviewDir,{recursive:true});
 if(locator){await locator.scrollIntoViewIfNeeded();await locator.screenshot({path});}else await page.screenshot({path,fullPage:true});
}
const noWideScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

for(const width of [390,1280])for(const scheme of ['light','dark'])test(`a memo with only attachments puts its files first ${width} ${scheme}`,async({page},info)=>{
 const f=await fixture(page,{width,scheme}),detail=await openNote(page,ONLY,width);
 // ① no text box and no "글 없이 첨부만" notice.
 await expect(detail.locator('[data-basket-read-text]')).toBeHidden();
 await expect(detail).not.toContainText('글 없이 첨부만 있는 글입니다');
 // ② one row per file: kind mark, name, size · in the library. UI-바구니상세개편: KB (not KiB).
 const hwp=detail.locator('[data-basket-file-card="drive-hwp"]'),pdf=detail.locator('[data-basket-file-card="drive-pdf"]');
 await expect(hwp.locator('.file-kind')).toHaveText('HWP');await expect(hwp.locator('.file-kind')).toHaveAttribute('data-kind','hwp');
 await expect(hwp.locator('.basket-file-name')).toHaveText('임단협 요구안.hwp');
 await expect(hwp.locator('.basket-file-meta')).toHaveText('2.0 KB · 업무 자료에 있음 ✓');
 await expect(pdf.locator('.file-kind')).toHaveText('PDF');await expect(pdf.locator('.basket-file-meta')).toHaveText('4.0 KB');
 // ③④ UI-바구니상세개편: under the name and size, small text links with icons (no buttons, no file ⋯).
 await expect(hwp.locator('.basket-file-links > *')).toHaveText(['Drive에서 열기','다운로드','업무 자료에서 보기','수정']);
 await expect(pdf.locator('.basket-file-links > *')).toHaveText(['Drive에서 열기','다운로드','업무 자료로 보내기']);
 await expect(detail.locator('[data-basket-file-more]')).toHaveCount(0);
 await expect(hwp.getByRole('link',{name:'임단협 요구안.hwp 업무 자료에서 보기'})).toBeVisible();
 // Small text to the eye (12px, an icon before it, no box), and the press area is 44px high.
 for(const link of await detail.locator('.basket-file-links > *').all()){
  const look=await link.evaluate(el=>{const s=getComputedStyle(el);return {size:s.fontSize,border:s.borderTopStyle,bg:s.backgroundColor,icon:!!el.querySelector('svg')};});
  expect(look).toEqual({size:'12px',border:'none',bg:'rgba(0, 0, 0, 0)',icon:true});
  expect((await link.boundingBox()).height).toBeGreaterThanOrEqual(44);
 }
 // ⑥ "state · 날짜" is one line under the files; [연결하기]·[할 일 만들기] stay at the bottom.
 // BUG-자료넣기미분류: the HWP is already a document of 합성 지난 교섭, so the state is that place, not 미분류.
 const meta=detail.locator('.basket-note-meta'),cards=detail.locator('[data-basket-attachments]');
 await expect(meta).toContainText('합성 지난 교섭 · 자료');await expect(meta).not.toContainText('미분류');expect((await meta.boundingBox()).y).toBeGreaterThan((await cards.boundingBox()).y+(await cards.boundingBox()).height-1);
 await expect(detail.locator('[data-basket-read-actions] button')).toHaveText(['연결하기','할 일 만들기','노트로 옮기기']);
 expect(await noWideScroll(page)).toBe(true);
 await capture(page,info,`memo-files-${width}-${scheme}`);
 // ⑤ sending shows the library state in the file line, without the "자료실로 보냈어요" sentence.
 await tap(page,pdf.getByRole('button',{name:'공문.pdf 업무 자료로 보내기'}),width);
 await expect(pdf.locator('.basket-file-meta')).toHaveText('4.0 KB · 업무 자료에 있음 ✓');
 await expect(pdf.locator('.basket-file-links > *')).toHaveText(['Drive에서 열기','다운로드','업무 자료에서 보기']);
 await expect(detail).not.toContainText('업무 자료로 보냈어요');
 expect(f.sends).toEqual([{action:'register-basket-attachment',note_id:ONLY,drive_file_id:'drive-pdf'}]);
 expect(f.errors).toEqual([]);
});

for(const width of [390,1280])test(`[자료로 넣기] puts the files into the project without a progress record ${width}`,async({page},info)=>{
 const f=await fixture(page,{width}),detail=await openNote(page,ONLY,width);
 await tap(page,detail.getByRole('button',{name:'연결하기'}),width);
 await expect(detail.locator('#basketManualLinkTitle')).toHaveText('조직·사업영역 자료로 넣기');
 await expect(detail.locator('[data-manual-original]')).toHaveCount(0);
 await expect(detail.getByRole('button',{name:'자료로 넣기',exact:true})).toBeVisible();
 await pick(page,detail,'project','합성 임단협',width);
 const target=detail.locator(`[data-manual-target="project:${P}"]`);
 await expect(target.locator('textarea')).toHaveCount(0);
 await expect(target.locator('[data-manual-file-note]')).toHaveText('파일 2개를 이 사업영역 자료로 넣어요. 합성 지난 교섭에서 옮겨요.');
 await expect(target.getByRole('button',{name:'기록도 남기기'})).toHaveAttribute('aria-pressed','false');
 expect(await noWideScroll(page)).toBe(true);
 if(width===390)await capture(page,info,'put-panel-390');
 await tap(page,detail.getByRole('button',{name:'자료로 넣기',exact:true}),width);
 await expect(detail.locator('[data-basket-status]')).toHaveText('파일 2개를 합성 임단협 자료로 넣었어요.');
 await expect(detail.locator('[data-manual-link]')).toHaveCount(0);
 // No record (progress list) is made; one Drive file stays one library document (no copy).
 expect(f.rpc).toEqual([]);expect(f.tables.app_record_links).toEqual([]);
 expect(f.sends).toEqual([{action:'register-basket-attachment',note_id:ONLY,drive_file_id:'drive-pdf'}]);
 expect(f.calls('app_documents','PATCH').map(c=>[c.query.id,c.body.project_id])).toEqual([['eq.doc-hwp',P],['eq.doc-pdf',P]]);
 expect(f.tables.app_documents.map(d=>[d.file_id,d.project_id])).toEqual([['drive-hwp',P],['drive-pdf',P]]);
 await expect(detail.locator('[data-basket-file-card="drive-pdf"] .basket-file-meta')).toHaveText('4.0 KB · 업무 자료에 있음 ✓');
 // The project detail shows them in [자료] with a category tag, and nothing in its progress.
 await clickView(page,'projects');await page.evaluate(()=>window.__KPTU_PROJECT_V3_READY__);
 await page.locator(`[data-ps3-project="${P}"]`).first().click();
 const docs=page.locator('#ps3-documents');await expect(docs.locator('.ps3-doc-row')).toHaveCount(2);
 await expect(docs.locator('.doc-category-tag')).toHaveText(['교섭','기타']);
 await expect(docs.getByRole('button',{name:'전체 2개 보기'})).toBeVisible();
 await expect(page.locator('#ps3Body')).not.toContainText('임단협 요구안.hwp 기록');
 expect(f.errors).toEqual([]);
});

// UI-PC다듬기묶음 ④: [조직·프로젝트 자료로 넣기] 칸 버튼은 작은 버튼 기준(보이는 32px, 누르는 범위 44px).
// UI-버튼전수조사(2026-10-24): 폰·중간 폭도 같은 32px. UI-창아래버튼통일(11/07): 아래 줄 [취소][자료로 넣기]는 한 가족 28px(DESIGN-단추정리 ③ 사용자 선택 B)(모든 폭).
// 누르는 범위 검사는 이름대로 버튼 위·아래 3px(36px 버튼의 44px 범위는 위아래 4px까지라 4px 지점은 경계 소수점에 걸린다).
for(const [width,painted] of [[1280,32],[1024,32],[900,32],[390,32]])test(`[자료로 넣기] panel buttons are small at every width ${width}`,async({page})=>{
 const f=await fixture(page,{width}),detail=await openNote(page,ONLY,width);
 await tap(page,detail.getByRole('button',{name:'연결하기'}),width);
 await pick(page,detail,'project','합성 임단협',width);
 const panel=detail.locator('[data-manual-link]');
 const target=panel.locator(`[data-manual-target="project:${P}"]`);
 await expect(target.getByRole('button',{name:'기록도 남기기'})).toBeVisible();
 const measure=async locator=>{await locator.scrollIntoViewIfNeeded();return locator.evaluate(el=>{const r=el.getBoundingClientRect(),p=getComputedStyle(el,'::after'),x=r.left+r.width/2;return {h:r.height,touch:p.content!=='none'?parseFloat(p.height):r.height,above:document.elementFromPoint(x,r.top-3)?.closest('button')===el,below:document.elementFromPoint(x,r.bottom+3)?.closest('button')===el}})};
 const buttons={'담당조직 선택':panel.locator('[data-manual-pick="organization"]'),'프로젝트 선택':panel.locator('[data-manual-pick="project"]'),'빼기':target.locator('[data-manual-remove]'),'기록도 남기기':target.locator('[data-manual-record]'),'자료로 넣기':panel.locator('[data-manual-confirm]'),'취소':panel.locator('[data-manual-cancel]')};
 for(const [name,locator] of Object.entries(buttons)){
  const m=await measure(locator);expect(m.h,name).toBe(name==='자료로 넣기'||name==='취소'?28:painted);expect(m.touch,name).toBeGreaterThanOrEqual(44);
  if(width>=761){expect(m.above,name+' 위 3px 누름').toBe(true);expect(m.below,name+' 아래 3px 누름').toBe(true)}
 }
 await expect(buttons['자료로 넣기']).toHaveText('자료로 넣기');
 // 같은 화면 위쪽 파일 줄 링크는 그대로(12px 글자 링크).
 expect(await detail.locator('.basket-file-links > *').first().evaluate(el=>getComputedStyle(el).fontSize)).toBe('12px');
 expect(await noWideScroll(page)).toBe(true);
 expect(f.errors).toEqual([]);
});

// BUG-자료넣기미분류: [자료로 넣기] makes no record link, yet the memo leaves [미분류] and shows "○○ · 자료".
const filedChip=(scope,project=P)=>scope.locator(`[data-basket-filed="${project}"]`);
for(const width of [390,1280])test(`[자료로 넣기] takes the memo out of 미분류 with a "project · 자료" line, also after a reload ${width}`,async({page})=>{
 // The HWP is in the library but in no project yet, so both memos start 미분류.
 const f=await fixture(page,{width,docs:[{id:'doc-hwp',workspace_id:'w',project_id:null,meeting_id:null,title:'임단협 요구안',file_id:'drive-hwp',file_name:'임단협 요구안.hwp',category:'교섭자료',created_at:'2026-09-14T01:00:00Z'}]});
 // The text memo gets its own Drive file here (the shared fixture reuses the same PDF, which would file it too).
 f.tables.app_notes[1].attachments=[{...PDF,drive_file_id:'drive-pdf-text'}];
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await expect(page.locator(`[data-basket-row="${ONLY}"]`)).toBeVisible();
 await expect(page.locator('#basketView [data-forget-src="update"]')).toHaveCount(2);
 const detail=await openNote(page,ONLY,width);
 await tap(page,detail.getByRole('button',{name:'연결하기'}),width);await pick(page,detail,'project','합성 임단협',width);
 await tap(page,detail.getByRole('button',{name:'자료로 넣기',exact:true}),width);
 await expect(detail.locator('[data-basket-status]')).toHaveText('파일 2개를 합성 임단협 자료로 넣었어요.');
 expect(f.tables.app_record_links).toEqual([]);
 // The note screen line says where the files went, instead of 미분류.
 await expect(filedChip(detail.locator('[data-basket-state]'))).toHaveText('사업영역 자료: 합성 임단협 · 자료');
 await expect(detail.locator('.basket-note-meta')).not.toContainText('미분류');
 await tap(page,detail.locator('[data-basket-close]'),width);
 await expect(page.locator('#basketView [data-forget-src="update"]')).toHaveCount(1);
 await pickBasketView(page,'unclassified');
 await expect(page.locator(`[data-basket-row="${ONLY}"]`)).toHaveCount(0);
 await expect(page.locator(`[data-basket-row="${TEXT}"]`)).toBeVisible();
 // S71-58 FORGET-처리전만: the filed memo is handled — not in the 처리 전 list; its detail (opened by its address) says where the files went.
 await openBasketUpdate(page,ONLY);
 await expect(filedChip(page.locator('[data-basket-detail] [data-basket-state]'))).toHaveText('사업영역 자료: 합성 임단협 · 자료');
 await page.locator('[data-basket-detail] [data-basket-close]').click();await expect(page.locator('[data-basket-detail]')).toBeHidden();
 // A fresh load reads the same state from the documents alone (no stored flag).
 await page.reload();await page.waitForFunction(()=>!!window.KPTURouter?.go);await page.evaluate(()=>window.KPTURouter.go('basket'));
 await expect(page.locator(`[data-basket-row="${TEXT}"]`)).toBeVisible();
 await expect(page.locator(`[data-basket-row="${ONLY}"]`)).toHaveCount(0);
 await expect(page.locator('#basketView [data-forget-src="update"]')).toHaveCount(1);
 await openBasketUpdate(page,ONLY);
 await expect(filedChip(page.locator('[data-basket-detail] [data-basket-state]'))).toHaveText('사업영역 자료: 합성 임단협 · 자료');
 expect(f.errors).toEqual([]);
});

test('an already filed memo (no record link) is not 미분류 on load, and follows its documents when they move or leave',async({page})=>{
 const docs=[{id:'doc-hwp',workspace_id:'w',project_id:OLD,meeting_id:null,title:'임단협 요구안',file_id:'drive-hwp',file_name:'임단협 요구안.hwp',category:'교섭자료',created_at:'2026-09-14T01:00:00Z'},{id:'doc-pdf',workspace_id:'w',project_id:OLD,meeting_id:null,title:'공문',file_id:'drive-pdf',file_name:'공문.pdf',category:'기타',created_at:'2026-09-15T01:00:00Z'}];
 const f=await fixture(page,{width:1280,docs});
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 // ONLY's files are both in OLD; TEXT's single PDF is too, so both memos are classified.
 await expect(page.locator('#basketView [data-forget-src="update"]')).toHaveCount(0);
 // S71-58: handled memos are not in the list; the detail (opened by its address) shows where the files are.
 await openBasketUpdate(page,ONLY);
 const only=page.locator('[data-basket-detail] [data-basket-state]');
 await expect(filedChip(only,OLD)).toHaveText('사업영역 자료: 합성 지난 교섭 · 자료');
 await expect(only.locator('[data-basket-filed]')).toHaveCount(1);
 // Moved to another project (library edit): the line follows on the next read.
 f.tables.app_documents[0].project_id=P;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:documents-changed')));
 await expect(only.locator('[data-basket-filed]')).toHaveText(['사업영역 자료: 합성 임단협 · 자료','사업영역 자료: 합성 지난 교섭 · 자료']);
 // Taken out of every project: back to 미분류.
 for(const doc of f.tables.app_documents)doc.project_id=null;
 await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:documents-changed')));
 await expect(only.locator('[data-basket-filed]')).toHaveCount(0);
 // UI-바구니거르기: it is back in 처리 전(미분류).
 await page.locator('[data-basket-detail] [data-basket-close]').click();
 const onlyRow=page.locator(`[data-basket-row-item="${ONLY}"]`);
 await pickBasketView(page,'unclassified');await expect(onlyRow.locator('[data-basket-row]')).toBeVisible();
 // UI-화면정리 C4(S48-46): 처리 전 목록 줄에는 '미분류'를 또 쓰지 않는다.
 await expect(onlyRow).not.toContainText('미분류');
 expect(f.calls('app_documents','PATCH')).toEqual([]);
 expect(f.errors).toEqual([]);
});

test('[기록도 남기기] adds an optional summary and also records the memo',async({page})=>{
 const f=await fixture(page,{width:1280}),detail=await openNote(page,ONLY,1280);
 await detail.getByRole('button',{name:'연결하기'}).click();await pick(page,detail,'project','합성 임단협',1280);
 const target=detail.locator(`[data-manual-target="project:${P}"]`);
 await target.getByRole('button',{name:'기록도 남기기'}).click();
 await expect(target.getByRole('button',{name:'기록도 남기기'})).toHaveAttribute('aria-pressed','true');
 await expect(target.locator('textarea')).toBeFocused();
 await expect(detail.getByRole('button',{name:'연결',exact:true})).toBeVisible();
 // BASKET-연결요약선택: the summary is optional, so nothing is refused for a blank box; the written one is sent.
 await target.locator('textarea').fill('10/6 요구안 최종본 공유');
 await detail.getByRole('button',{name:'연결',exact:true}).click();
 await expect(detail.locator('[data-basket-status]')).toHaveText('1곳에 연결했어요. 파일 2개를 합성 임단협 자료로 넣었어요.');
 expect(f.rpc).toHaveLength(1);expect(f.rpc[0].p_targets).toEqual([{kind:'project',target_id:P,reason:'직접 연결',origin:'basket',summary:'10/6 요구안 최종본 공유'}]);
 expect(f.calls('app_documents','PATCH')).toHaveLength(2);
 await expect(detail.locator('[data-basket-state]')).toContainText('사업영역: 합성 임단협');
 expect(f.errors).toEqual([]);
});

test('a memo with text still needs a summary, and its attachment goes into that project automatically',async({page})=>{
 const f=await fixture(page,{width:1280}),detail=await openNote(page,TEXT,1280);
 await expect(detail.locator('[data-basket-read-text]')).toContainText('10/20 교섭 결과');
 // UI-바구니상세개편: a memo with text shows the same file rows under its text, inside the same card.
 await expect(detail.locator('[data-basket-file-card]')).toHaveCount(1);
 expect((await detail.locator('[data-basket-file-card]').boundingBox()).y).toBeGreaterThan((await detail.locator('[data-basket-read-text]').boundingBox()).y);
 await detail.getByRole('button',{name:'연결하기'}).click();
 await expect(detail.locator('#basketManualLinkTitle')).toHaveText('조직·사업영역에 연결');
 await pick(page,detail,'project','합성 임단협',1280);
 const target=detail.locator(`[data-manual-target="project:${P}"]`);
 await expect(target.getByRole('button',{name:'기록도 남기기'})).toHaveCount(0);
 await expect(target.locator('[data-manual-file-note]')).toHaveText('파일 1개를 이 사업영역 자료로 넣어요.');
 await target.locator('textarea').fill('2차 교섭 일정 합의');
 await detail.getByRole('button',{name:'연결',exact:true}).click();
 await expect(detail.locator('[data-basket-status]')).toHaveText('1곳에 연결했어요. 파일 1개를 합성 임단협 자료로 넣었어요.');
 expect(f.rpc[0].p_targets).toEqual([{kind:'project',target_id:P,reason:'직접 연결',origin:'basket',summary:'2차 교섭 일정 합의'}]);
 expect(f.tables.app_documents.find(d=>d.file_id==='drive-pdf').project_id).toBe(P);
 expect(f.errors).toEqual([]);
});

// UI-바구니첨부메모 PR 3 ⑨: 담당조직도 프로젝트와 같은 흐름이다(자세한 검사는 attach-memo-org.spec.mjs).
test('an organization takes the files as its documents with no record, like a project',async({page})=>{
 const f=await fixture(page,{width:390}),detail=await openNote(page,ONLY,390);
 await tap(page,detail.getByRole('button',{name:'연결하기'}),390);await pick(page,detail,'organization','합성 한빛지부',390);
 const target=detail.locator(`[data-manual-target="organization:${O}"]`);
 await expect(target.locator('textarea')).toHaveCount(0);
 await expect(target.locator('[data-manual-file-note]')).toHaveText('파일 2개를 이 담당조직 자료로 넣어요.');
 await tap(page,detail.getByRole('button',{name:'자료로 넣기',exact:true}),390);
 await expect(detail.locator('[data-basket-status]')).toHaveText('파일 2개를 합성 한빛지부 자료로 넣었어요.');
 expect(f.rpc).toEqual([]);expect(f.tables.app_record_links).toEqual([]);
 expect(f.calls('app_documents','PATCH').map(c=>[c.query.id,c.body.organization_id,c.body.project_id])).toEqual([['eq.doc-hwp',O,undefined],['eq.doc-pdf',O,undefined]]);
 expect(f.errors).toEqual([]);
});

test('a refused send keeps the panel open so the person can try again',async({page})=>{
 const f=await fixture(page,{width:1280});
 await page.route(SB+'/functions/v1/document-actions',route=>{f.sends.push(route.request().postDataJSON());return route.fulfill({status:400,json:{error:'Drive 원본이 휴지통에 있어 보내지 않았습니다.',code:'DRIVE_FILE_TRASHED'}});});
 const detail=await openNote(page,ONLY,1280);
 await detail.getByRole('button',{name:'연결하기'}).click();await pick(page,detail,'project','합성 임단협',1280);
 await detail.getByRole('button',{name:'자료로 넣기',exact:true}).click();
 await expect(detail.locator('[data-manual-status]')).toHaveText('업무 자료로 보내지 못했어요. 아무것도 바뀌지 않았어요. Drive 원본이 휴지통에 있어 보내지 않았습니다.');
 await expect(detail.locator('[data-manual-link]')).toBeVisible();await expect(detail.getByRole('button',{name:'자료로 넣기',exact:true})).toBeEnabled();
 // The HWP already in the library moved before the refused PDF; nothing was recorded.
 expect(f.rpc).toEqual([]);expect(f.calls('app_documents','PATCH')).toHaveLength(1);
});

for(const width of [390,1280])for(const scheme of ['light','dark'])test(`library: 7 category chips, a small tag per row, newest first by month ${width} ${scheme}`,async({page},info)=>{
 const doc=(id,title,category,date,project=P,file='a.pdf')=>({id,workspace_id:'w',project_id:project,meeting_id:null,title,file_id:'f-'+id,file_name:file,mime_type:'',category,document_date:date,drive_url:'https://example.org/'+id,created_at:'2026-08-01T01:00:00Z',tags:[]});
 const docs=[doc('d1','국토부 지침','정부자료','2026-09-02'),doc('d2','교섭 요구안','교섭자료','2026-10-05',P,'b.hwp'),doc('d3','기자회견 웹자보','선전·언론자료','2026-10-01'),doc('d4','집회 계획','투쟁',null),doc('d5','다른 프로젝트 자료','회의결과','2026-10-04',OLD),doc('d6','회의 메모','기타','2026-09-20')];
 await fixture(page,{width,scheme,docs});
 await clickView(page,'projects');await page.evaluate(()=>window.__KPTU_PROJECT_V3_READY__);
 await page.locator(`[data-ps3-project="${P}"]`).first().click();
 const section=page.locator('#ps3-documents');await expect(section.locator('.ps3-doc-row')).toHaveCount(5);
 if(width===390)await capture(page,info,`project-docs-390-${scheme}`,section);
 await section.getByRole('button',{name:'전체 5개 보기'}).click();
 await expect(page.locator('#libraryView')).toBeVisible();await expect(page.locator('#documentProject')).toHaveJSProperty('value',P);
 // UI-PC자료실 C → LIB-위쪽한줄: 분류는 위 줄 [분류: … ▾] 창(여러 개 선택). 들어올 때는 [회의]만 꺼져 있다.
 await expect(page.locator('#libraryCategoryPick')).toHaveAccessibleName('분류: 회의 빼고');
 {const st=await readLibraryCategories(page);expect(['전체',...st.names]).toEqual(['전체','교섭','투쟁','교육','선전','정책','회의','기타']);expect(st.names.filter(n=>!st.on.includes(n))).toEqual(['회의']);expect(st.all).toBe(false);}
 // LIB-토글트리: 프로젝트로 걸러 들어오면 그 프로젝트 토글이 펼쳐져 있고, 안은 날짜 최신순(자료 날짜가 없으면 올린 날).
 await expect(page.locator(`#documentList details[data-lu-node="p:${P}"]`)).toHaveAttribute('open','');
 await expect(page.locator('#documentList .lu-row')).toHaveText([/교섭 요구안/,/기자회견 웹자보/,/회의 메모/,/국토부 지침/,/집회 계획/]);
 await expect(page.locator('[data-lu-document="d2"] .lu-file-kind')).toHaveText('HWP');
 // UI-PC자료실: 분류 꼬리표는 이름 왼쪽(폰은 이름 아래), 날짜는 오른쪽.
 await expect(page.locator('[data-lu-document="d2"] .doc-category-tag')).toHaveText('교섭');await expect(page.locator('[data-lu-document="d2"] .lu-row-date')).toHaveText('10.05');
 await expect(page.locator('#documentList .doc-category-tag')).toHaveText(['교섭','선전','기타','정책','투쟁']);
 expect(await noWideScroll(page)).toBe(true);
 await capture(page,info,`library-${width}-${scheme}`);
 await onlyLibraryCategories(page,['정책']);await expect(page.locator('.lu-row')).toHaveCount(1);await expect(page.locator('.lu-row')).toContainText('국토부 지침');
 await onlyLibraryCategories(page,['투쟁']);await expect(page.locator('.lu-row')).toHaveText([/집회 계획/]);
 await showAllLibraryCategories(page);await expect(page.locator('#libraryCategoryPick')).toHaveAccessibleName('분류: 전체');await (await screenFind(page)).fill('선전');await expect(page.locator('.lu-row')).toHaveText([/기자회견 웹자보/]);
});

test('the library forms choose one of the 7 categories; an old value is shown as its match and kept unless changed',async({page})=>{
 const docs=[{id:'d1',workspace_id:'w',project_id:null,meeting_id:null,title:'국토부 지침',file_id:'f1',file_name:'a.pdf',category:'정부자료',document_date:'2026-09-02',drive_url:'https://example.org/d1',created_at:stamp,tags:[]}];
 const f=await fixture(page,{width:1280,docs});
 await clickView(page,'library');await revealLibraryRow(page,'d1');
 await page.locator('#newDocumentBtn').click();
 await expect(page.locator('#docCategory option')).toHaveText(['자동 분류','교섭','투쟁','교육','선전','정책','회의','기타']);await expect(page.locator('#docCategory')).toHaveValue('');
 await page.locator('[data-close="documentModal"]').click();
 await openRowMenuOn(page.locator('#documentList [data-lu-document="d1"]'),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-edit]').click(); // PCM3: 넓은 손가락 화면은 ⋯ 대신 꾹 눌러 고른 뒤 막대 [메뉴]
 await expect(page.locator('#libraryEditModal')).toBeVisible();await expect(page.locator('#libraryEditCategory')).toHaveValue('정책');
 await page.locator('#libraryEditTitle').fill('국토부 지침(정리)');await page.locator('#libraryEditSave').click();
 await expect.poll(()=>f.calls('app_documents','PATCH').length).toBe(1);
 expect(f.calls('app_documents','PATCH')[0].body.category).toBe('정부자료');
 // 요청 도착은 저장 끝이 아니다: 서버 답을 받아 목록을 그리고 창이 닫힌 뒤 다음 ⋯를 연다(STAB-저장먼저닫기흔들림).
 await expect(page.locator('#libraryEditModal')).toBeHidden();
 await openRowMenuOn(page.locator('#documentList [data-lu-document="d1"]'),'.lu-more-trigger');await page.locator('#luMorePanel [data-lu-edit]').click();
 await page.locator('#libraryEditCategory').selectOption('교섭');await page.locator('#libraryEditSave').click();
 await expect.poll(()=>f.calls('app_documents','PATCH').length).toBe(2);
 expect(f.calls('app_documents','PATCH')[1].body.category).toBe('교섭');
});
