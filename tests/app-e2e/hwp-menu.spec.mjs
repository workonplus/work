import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {openHome} from './helpers/home-entry.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {servePagesCors,hwpPress,openHwpMenu,hwpMenuItem} from './helpers/hwp-editor.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import {openHwpFromNote} from './helpers/shell-navigation.mjs';
// HWP-편집기 입구: 노트 화면 ⋯ [HWP 편집](S71-61, 예전에는 ☰ 메뉴·사이드바) opens the editor screen. The editor (about 20MB) loads only on this
// screen. A device file is downloaded as HWP or handed to the library's own [+ 자료 등록] dialog, where the person
// picks project and category; nothing else goes to the server. Leaving with unsaved edits asks first.
test.setTimeout(120000);
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const HWP_MAGIC=[0xd0,0xcf,0x11,0xe0];
const sample=name=>new URL(`../fixtures/hwp-lab/${name}`,import.meta.url).pathname;
const status=page=>page.locator('#hwpLabStatus');

// File name and first bytes of the multipart file part.
function uploadedFile(request){
  const boundary=(request.headers()['content-type']||'').split('boundary=')[1],text=request.postDataBuffer().toString('latin1');
  for(const chunk of text.split('--'+boundary).slice(1,-1)){
    const [head,...rest]=chunk.split('\r\n\r\n'),file=/filename="([^"]*)"/.exec(head)?.[1];
    if(file!==undefined)return {name:Buffer.from(file,'latin1').toString('utf8'),bytes:[...Buffer.from(rest.join('\r\n\r\n'),'latin1').subarray(0,4)]};
  }
  return null;
}

async function setup(page,width){
  await page.setViewportSize({width,height:width<761?844:900});
  await servePagesCors(page);
  const seen={external:[],editor:[],errors:[],dialogs:[],library:[]};
  page.on('request',request=>{
    const url=new URL(request.url());
    if(!['http:','https:'].includes(url.protocol))return;
    if(url.origin!==testOrigin&&url.origin!==SB)seen.external.push(request.url());
    if(url.pathname.includes('/hwp-lab/'))seen.editor.push(request.url());
  });
  page.on('pageerror',error=>seen.errors.push(error.message));
  await openHome(page);
  for(const t of ['app_suborganizations','app_suborganization_assignees','app_spaces','app_record_links','app_meetings','app_documents'])await page.route(SB+'/rest/v1/'+t+'?**',r=>r.fulfill({json:[]}));
  await page.route(SB+'/functions/v1/library-files',route=>{if(/^\{"action":"drive-auto"\}$/.test(route.request().postData()||''))return route.fulfill({status:200,headers:{'access-control-allow-origin':'*'},json:{ok:true,added:0}}); // S70-73: 자료실을 열 때 자동 등록 부탁 — 올리기가 아님
    seen.library.push(uploadedFile(route.request()));
    return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{ok:true,document:{id:'doc-new',title:'sample'}}});
  });
  return seen;
}
// S71-61 HWP-노트안으로: [HWP 편집]은 메뉴가 아니다 — 노트 화면 ⋯ [HWP 편집]으로 들어간다(사람처럼 노트 → ⋯ → HWP 편집).
async function enterFromMenu(page,width,{ready=true}={}){
  await openHwpFromNote(page);
  await expect(page.locator('#hwpView')).toBeVisible();
  if(ready)await expect(status(page)).toHaveText(/HWP 편집이 준비됐습니다/,{timeout:60000});
  expect(new URL(page.url()).searchParams.get('view')).toBe('hwp');
}
// 노트 화면 = 정리함 화면(#basketView)의 '노트' 종류. HWP 편집에서 나오면 여기로 돌아온다.
async function expectNoteScreen(page){
  await expect(page.locator('#basketView')).toBeVisible();
  await expect(page.locator('#basketView')).toHaveAttribute('data-kind','note');
  await expect(page.locator('#hwpView')).toBeHidden();
}
async function openAndType(page,width,name='sample.hwp'){
  await page.locator('#hwpLabFile').setInputFiles(sample(name));
  await expect(status(page)).toHaveText(new RegExp(`${name.replace('.','\\.')} · 1쪽을 열었습니다`),{timeout:30000});
  await page.frameLocator('#hwpLabEditor iframe').locator('#scroll-container').click({position:{x:width<761?60:200,y:width<761?60:120}});
  await page.keyboard.press('Control+Home');
  await page.keyboard.type('메뉴입구');
  // The screen reads the editor's change counter every 2 seconds.
  await page.waitForTimeout(2500);
}
const box=locator=>locator.evaluate(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height}});

for(const width of [390,1280])test(`menu entry opens a device HWP and hands the edited file to the library upload dialog ${width}`,async({page},info)=>{
  const seen=await setup(page,width);
  // Other screens never fetch the editor.
  await page.evaluate(()=>window.KPTURouter.go('library'));
  await expect(page.locator('#libraryView')).toBeVisible();
  await page.waitForTimeout(300);
  expect(seen.editor).toEqual([]);

  await enterFromMenu(page,width);
  expect(seen.editor.length).toBeGreaterThan(0);
  // HWP-화면가득: 겹친 제목·안내문 없이 화면 이름은 읽는 이름으로만 둔다.
  await expect(page.locator('#hwpView')).toHaveAttribute('aria-label','HWP 편집');
  await expect(page.locator('#hwpView h2')).toHaveCount(0);
  await expect(page.locator('#hwpView .hwp-lab-note')).toHaveCount(0);
  await expect(page.locator('#hwpLabEditor iframe')).toHaveAttribute('sandbox','allow-scripts');
  await expect(page.locator('#hwpLabUpload')).toBeDisabled();
  const editor=await box(page.locator('#hwpLabEditor'));
  if(width<761){
    // 폰: 편집기가 화면 가득. 위 얇은 한 줄([✕]·파일 이름·[파일 ▾]·[저장 ▾])만 보이고 버튼 줄·[전체 화면]·폰 머리줄·아래 메뉴 줄은 없다.
    await expect(page.locator('#hwpLabBar')).toBeVisible();
    await expect(page.locator('#hwpLabName')).toHaveText('HWP 편집');
    for(const hidden of ['.hwp-lab-head','#hwpLabFull','.mobile-tabs','.mobile-shell-header'])await expect(page.locator(hidden)).toBeHidden();
    const bar=await box(page.locator('#hwpLabBar'));
    expect(bar.y).toBeLessThanOrEqual(1);
    expect(bar.h).toBeLessThanOrEqual(48);
    expect(editor.x).toBeLessThanOrEqual(1);
    expect(editor.w).toBeGreaterThanOrEqual(width-1);
    expect(editor.y).toBeLessThanOrEqual(90);
    expect(editor.y+editor.h).toBeGreaterThanOrEqual(844-1);
    // [파일 ▾]: 파일 선택·노조 양식으로 새 문서(옛 [노조 서식으로 만들기]는 2026-12-12 사용자 결정으로 지움). [저장 ▾]: 내 기기에 저장·자료실에 올리기(파일을 열기 전에는 꺼짐).
    await openHwpMenu(page,'hwpLabPick');
    await expect(page.locator('#hwpBarMenu button')).toHaveText(['파일 선택','노조 양식으로 새 문서']);
    await expect(page.locator('#hwpLabConvert')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(page.locator('#hwpBarMenu')).toBeHidden();
    await openHwpMenu(page,'hwpLabSave');
    await expect(page.locator('#hwpBarMenu button')).toHaveText(['내 기기에 저장','업무 자료에 업로드']);
    await expect(hwpMenuItem(page,'hwpLabSave')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(page.locator('#hwpBarMenu')).toBeHidden();
  }else{
    for(const name of ['파일 선택','내 기기에 저장','업무 자료에 업로드','전체 화면'])await expect(page.locator('#hwpView').getByRole('button',{name,exact:true})).toBeVisible();
    await expect(page.locator('#hwpLabBar')).toBeHidden();
    const [pick,save,upload,full]=await Promise.all(['#hwpLabPick','#hwpLabSave','#hwpLabUpload','#hwpLabFull'].map(id=>box(page.locator(id))));
    // UI-버튼줄이기: [파일 선택]·[자료실에 올리기]는 보조 32px, [내 기기에 저장]은 주 동작 36px. 누르는 범위는 ::after 44px.
    expect([pick.h,save.h,upload.h]).toEqual([32,36,32]);
    for(const id of ['#hwpLabPick','#hwpLabSave','#hwpLabUpload'])expect(await page.locator(id).evaluate(el=>parseFloat(getComputedStyle(el,'::after').minHeight))).toBeGreaterThanOrEqual(44);
    // 버튼 한 줄(오른쪽 끝 [전체 화면]). 높이가 달라(32·36·32) 가운데로 비교.
    expect(new Set([pick,save,upload,full].map(b=>Math.round(b.y+b.h/2))).size).toBe(1);
    expect(full.x).toBeGreaterThan(upload.x);
    // 편집기는 내용 폭과 창 높이를 가득 채운다(PC 상단 줄 40px + 간격 8px 포함). 편집기 아래가 창 안에 들어온다.
    expect(editor.w).toBeGreaterThanOrEqual(900);
    expect(editor.h).toBeGreaterThanOrEqual(700-48);
    expect(editor.y+editor.h).toBeLessThanOrEqual(900);
  }

  page.on('dialog',dialog=>{seen.dialogs.push(dialog.message());void dialog.dismiss()});
  await openAndType(page,width);
  await page.screenshot({path:info.outputPath(`hwp-menu-${width}.png`)});
  await hwpPress(page,'hwpLabUpload');
  // The library's own dialog opens with the edited HWP selected; project and category stay for the person.
  await expect(page.locator('#libraryView')).toBeVisible();
  await expect(page.locator('#documentModal')).toBeVisible();
  await expect(page.locator('#librarySelectedFiles')).toContainText('sample-수정.hwp');
  await expect(page.locator('#documentStatus')).toHaveText('HWP 편집에서 수정한 파일을 넣었어요. 사업영역·분류를 선택한 뒤 [등록]을 누르세요.');
  await expect(page.locator('#docProject')).toHaveValue('');
  await expect(page.locator('#docCategory')).toHaveValue('');
  expect(seen.library).toEqual([]);
  await page.screenshot({path:info.outputPath(`hwp-menu-library-${width}.png`)});
  await page.locator('#saveDocumentBtn').click();
  await expect.poll(()=>seen.library.length).toBe(1);
  expect(seen.library[0]).toEqual({name:'sample-수정.hwp',bytes:HWP_MAGIC});

  expect(seen.dialogs).toEqual([]);
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

test('leaving with unsaved edits asks first; a downloaded file leaves without asking',async({page})=>{
  const seen=await setup(page,390);
  await enterFromMenu(page,390);
  await openAndType(page,390);
  const asked=[];
  // UI-알림창정리(S61-31): 브라우저 기본 확인창이 아니라 공용 작은 확인창으로 묻는다.
  page.on('dialog',dialog=>{throw Error('unexpected dialog '+dialog.message())});
  // HWP-화면가득: 폰은 [✕](= 뒤로가기)로 이전 화면. 저장 안 한 내용이 있으면 한 번 묻는다.
  await page.locator('#hwpLabClose').click();
  asked.push(await answerAsk(page,false));
  expect(asked[0]).toContain('저장하지 않은 수정 내용');
  await expect(page.locator('#hwpView')).toBeVisible();

  const [file]=await Promise.all([page.waitForEvent('download'),hwpPress(page,'hwpLabSave')]);
  expect(file.suggestedFilename()).toBe('sample-수정.hwp');
  await expect(status(page)).toHaveText(/sample-수정\.hwp\(\d+KB\)을 다운로드했습니다/);
  await page.locator('#hwpLabClose').click();
  // S71-61: 들어온 곳이 노트 화면이므로 [✕](= 뒤로가기)는 노트 화면으로 돌아간다(예전 메뉴 입구 때는 홈).
  await expectNoteScreen(page);
  await expect(page.locator('.kptu-ask')).toHaveCount(0);

  // Edits after the download ask again; accepting leaves.
  // The device file stays open on return.
  await enterFromMenu(page,390,{ready:false});
  await expect(page.locator('#hwpLabSave')).toBeEnabled();
  await page.frameLocator('#hwpLabEditor iframe').locator('#scroll-container').click({position:{x:60,y:60}});
  await page.keyboard.type('또');
  await page.waitForTimeout(2500);
  // 폰 뒤로가기도 [✕]와 같이 이전 화면으로 간다(묻고 나서 — [나가기]면 같은 뒤 기록 칸으로).
  await page.evaluate(()=>history.back());
  asked.push(await answerAsk(page,true));
  await expectNoteScreen(page);
  expect(asked).toHaveLength(2);
  expect(seen.library).toEqual([]);
  expect(seen.external).toEqual([]);
  expect(seen.errors).toEqual([]);
});
