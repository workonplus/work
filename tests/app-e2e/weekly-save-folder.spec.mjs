import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,libDoc} from './helpers/library-folder-server.mjs';
// S69-67 WEEKLY-저장폴더(사용자 11/24 "주간보고에서 한글파일 만들기를 하든, 내가 수정해서 올리기를 하든 그 파일은 … 주간보고 폴더로"):
// [주간 보고] [확정]·② [올리기]가 자료실에 저장한 자료(journal-hwpx.js → weekly-save-folder.js fileWeeklyReport)는 사람마다 고른 저장 폴더에 하나 들어간다(복사 아님).
// 처음 한 번 묻고(지난 주간보고가 모인 폴더를 권함), 고르면 서버(내 프로필 weekly_folder)에 저장. 칸이 없는 서버면 지금처럼(아무것도 안 함).
// 폴더에 넣은 뒤 드라이브는 기존 맞추기(drive-mirror auto)만 부탁한다. 가짜 서버만 쓴다. 이름은 지어낸 것.
const FOLDERS=[
  libFolder('team',null,{name:'가상 팀',sort_order:1024}),
  libFolder('wk',null,{name:'가상 보고',parent_id:'team',sort_order:1024}),
  libFolder('other',null,{name:'가상 다른',sort_order:2048}),
];
const P='주간보고›개인 확정본';
const DOCS=[libDoc('w-1',null,{category:P}),libDoc('w-2',null,{category:P}),libDoc('w-new',null,{category:P}),libDoc('n-1',null)];
const ITEMS=[{document_id:'w-1',folder_id:'wk'},{document_id:'w-2',folder_id:'wk'},{document_id:'n-1',folder_id:'other'}];
const boot=(page,width,init,items=ITEMS)=>bootLibrary(page,width,{folders:FOLDERS,items,docs:DOCS,group:'폴더',init:{viewPrefs:null,...init}});
const file=(page,docId)=>page.evaluate(id=>import('/app/weekly-save-folder.js').then(m=>m.fileWeeklyReport({docId:id})).then(r=>r.status),docId);
const itemOf=(s,id)=>s.items.find(x=>x.document_id===id)?.folder_id;

for(const width of [1440,390]){
  test.describe(`${width}`,()=>{
    test.use({hasTouch:false});
    test('처음 한 번: 지난 주간보고가 모인 폴더를 권하고 [예] → 저장, 이번 자료도 그 폴더에, 드라이브 맞추기 부탁',async({page})=>{
      const {s,errors}=await boot(page,width,{weeklyFolder:null});
      expect(await file(page,'w-new')).toBe('asked');
      const notice=page.locator('#kptuNotice');
      await expect(notice.locator('.kptu-notice-text')).toHaveText('주간 보고 파일을 ‘가상 팀 › 가상 보고’ 폴더에 모을까요?');
      await expect(notice.getByRole('button',{name:'다른 폴더'})).toBeVisible();
      expect(itemOf(s,'w-new')).toBeUndefined(); // 답하기 전에는 지금처럼(폴더 밖)
      await notice.getByRole('button',{name:'예',exact:true}).click();
      await expect.poll(()=>s.weeklyFolder).toBe('wk');
      await expect.poll(()=>itemOf(s,'w-new')).toBe('wk');
      expect(s.items.filter(x=>x.document_id==='w-new')).toHaveLength(1);
      await expect(notice.locator('.kptu-notice-text')).toHaveText('앞으로 주간 보고 파일은 ‘가상 팀 › 가상 보고’ 폴더에 넣어요.');
      await expect.poll(()=>s.mirrors||[]).toContain('auto');
      expect(s.weeklyPatches).toEqual(['wk']);
      expect(errors).toEqual([]);
    });
  });
}

test.describe('PC 1440',()=>{
  test.use({hasTouch:false});
  test('정해 둔 폴더가 있으면 묻지 않고 넣는다 — 받는 폴더에 먼저 들어간 자료도 옮기고, 이미 그 폴더면 쓰지 않는다',async({page})=>{
    const {s,errors}=await boot(page,1440,{weeklyFolder:'wk'},[...ITEMS,{document_id:'w-new',folder_id:'other'}]);
    expect(await file(page,'w-new')).toBe('filed');
    expect(itemOf(s,'w-new')).toBe('wk');
    await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('주간 보고 파일을 ‘가상 팀 › 가상 보고’ 폴더에 넣었어요.');
    await expect.poll(()=>(s.mirrors||[]).length).toBe(1);
    const writes=s.writes.filter(w=>w.table==='items').length, mirrors=s.mirrors.length;
    // 같은 주 다시 확정·② [올리기](같은 자료의 파일만 바뀜): 연결은 그대로, 새 드라이브 파일을 맞추기만 부탁한다.
    expect(await file(page,'w-new')).toBe('same');
    expect(s.writes.filter(w=>w.table==='items').length).toBe(writes);
    await expect.poll(()=>s.mirrors.length).toBe(mirrors+1);
    expect(s.weeklyPatches||[]).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('정해 둔 폴더가 휴지통에 갔으면 다시 묻는다',async({page})=>{
    const {s}=await boot(page,1440,{weeklyFolder:'gone'});
    expect(await file(page,'w-new')).toBe('asked');
    await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('주간 보고 파일을 ‘가상 팀 › 가상 보고’ 폴더에 모을까요?');
    expect(itemOf(s,'w-new')).toBeUndefined();
  });

  test('서버 칸이 아직 없으면 지금처럼: 묻지도 넣지도 않는다',async({page})=>{
    const {s,errors}=await boot(page,1440,{weeklyFolderMissing:true});
    expect(await file(page,'w-new')).toBe('off');
    expect(itemOf(s,'w-new')).toBeUndefined();
    expect(s.weeklyPatches).toBeUndefined();
    expect(s.mirrors).toBeUndefined();
    await expect(page.locator('#kptuNotice')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

// 요청 #3838 LB4(사용자 결정 2026-12-09 13:58·13:59): 내 주간 보고 내보내기는 저장 전에 넣을 폴더를 정해(weeklyTarget) 서버가 처음부터 그 폴더에 만든다.
// 정해 둔 폴더의 부모가 연도 이름이면 보고일의 해 폴더 → 같은 이름 폴더를 쓰고, 없으면 한 번만 만든다.
test.describe('LB4 내보내기 폴더',()=>{
  test.use({hasTouch:false});
  const YF=[
    libFolder('team',null,{name:'가상 팀',sort_order:1024}),
    libFolder('wkroot',null,{name:'가상 보고',parent_id:'team',sort_order:1024}),
    libFolder('y26',null,{name:'2026',parent_id:'wkroot',sort_order:1024}),
    libFolder('mine26',null,{name:'가상 개인 주간보고',parent_id:'y26',sort_order:1024}),
  ];
  const target=(page,day)=>page.evaluate(d=>import('/app/weekly-save-folder.js').then(m=>m.weeklyTarget({kind:'personal',day:d})).then(f=>f?.id||null),day);
  const bootY=(page,init)=>bootLibrary(page,1440,{folders:YF,items:[],docs:DOCS,group:'폴더',init:{viewPrefs:null,...init}});

  test('같은 해: 정해 둔 폴더 그대로(만들기 없음) · 해가 바뀌면 그 해 폴더와 같은 이름 폴더를 한 번만 만든다',async({page})=>{
    const {s,errors}=await bootY(page,{weeklyFolder:'mine26'});
    expect(await target(page,'2026-12-07')).toBe('mine26');
    expect(s.writes.filter(w=>w.table==='folders')).toEqual([]);
    const made=await target(page,'2027-01-04');
    const y27=s.folders.find(f=>f.name==='2027');
    expect(y27?.parent_id).toBe('wkroot');
    const mine27=s.folders.find(f=>f.parent_id===y27.id);
    expect(mine27?.name).toBe('가상 개인 주간보고');
    expect(made).toBe(mine27.id);
    // 다시 불러도 새로 만들지 않는다.
    const posts=s.writes.filter(w=>w.table==='folders'&&w.method==='POST').length;
    expect(await target(page,'2027-01-11')).toBe(mine27.id);
    expect(s.writes.filter(w=>w.table==='folders'&&w.method==='POST').length).toBe(posts);
    expect(posts).toBe(2);
    // 저장 뒤 넣기(target)는 묻지 않고 그 해 폴더에, 업무 자료에는 한 줄.
    expect(await page.evaluate(id=>import('/app/weekly-save-folder.js').then(m=>m.fileWeeklyReport({docId:'w-new',target:id})).then(r=>r.status),mine27.id)).toBe('filed');
    expect(s.items.filter(x=>x.document_id==='w-new').map(x=>x.folder_id)).toEqual([mine27.id]);
    expect(s.weeklyPatches||[]).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('폴더를 정하지 않았으면 null — 저장 뒤 지금처럼 한 번 묻는다',async({page})=>{
    const {s}=await bootY(page,{weeklyFolder:null});
    expect(await target(page,'2026-12-07')).toBeNull();
    expect(s.writes.filter(w=>w.table==='folders')).toEqual([]);
    expect(await file(page,'w-new')).toBe('asked');
    await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('주간 보고 파일을 모을 업무 자료 폴더를 선택할까요?');
  });

  test('저장(saveWeeklyReport)은 정한 폴더를 서버에 보내고, 서버가 폴더를 거절하면 폴더 없이 한 번 더 보낸다',async({page})=>{
    await bootY(page,{weeklyFolder:'mine26'});
    const sent=[];
    await page.route('**/functions/v1/library-files',async route=>{
      const body=route.request().postDataBuffer()?.toString('utf8')||'';
      if(body==='{"action":"drive-auto"}')return route.fulfill({json:{ok:true,added:0}}); // 자료실이 뒤에서 묻는 드라이브 확인(첫 화면 뒤에 옴) — 올리기가 아님
      const folder=/name="folder_id"\r\n\r\n([^\r]+)/.exec(body)?.[1]||null;
      sent.push(folder);
      if(folder==='gone-folder')return route.fulfill({status:404,contentType:'application/json',body:JSON.stringify({code:'folder_not_found',error:'x'})});
      return route.fulfill({json:{ok:true,document:{id:'d-'+sent.length,title:'가상'},folder_id:folder}});
    });
    const save=folderId=>page.evaluate(f=>import('/app/hwp-drive.js').then(m=>m.saveWeeklyReport(new Uint8Array([1,2]),{fileName:'주간보고_20261207_가상.hwp',title:'가상',documentDate:'2026-12-07',folderId:f})).then(r=>({kind:r.kind,placed:r.placed})),folderId);
    expect(await save('mine26')).toEqual({kind:'created',placed:true});
    expect(sent).toEqual(['mine26']);
    expect(await save('gone-folder')).toEqual({kind:'created',placed:false});
    expect(sent).toEqual(['mine26','gone-folder',null]);
  });
});
