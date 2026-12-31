import {test,expect} from '@playwright/test';
import {bootLibrary,libFolder,libDoc,movePicker,moveFolder,press} from './helpers/library-folder-server.mjs';
// 요청 #3838 LB5(사용자 결정 2026-12-09 16:11 "주간보고 폴더 설정 ㅇㅇ 둬"): 설정 '업무' 묶음 [주간 보고 폴더 ›] 장에서
// 내 주간 보고 저장 폴더(LB4·S69-67과 같은 서버 칸 weekly_folder)를 처음부터 고르고·바꾸고·비운다. 고르기는 공용 업무 자료 폴더 고르기 창.
// 고른 폴더가 다음 내보내기(weeklyTarget)의 폴더가 되고, 비우면 저장 뒤 지금처럼 한 번 묻는다. 내 폴더가 아닌 id는 서버가 거절한다.
// 가짜 서버만 쓴다. 이름은 지어낸 것.
const FOLDERS=[
  libFolder('team',null,{name:'가상 팀',sort_order:1024}),
  libFolder('wk',null,{name:'가상 보고',parent_id:'team',sort_order:1024}),
  libFolder('other',null,{name:'가상 다른',sort_order:2048}),
];
const P='주간보고›개인 확정본';
const DOCS=[libDoc('w-new',null,{category:P})];
const boot=(page,width,init)=>bootLibrary(page,width,{folders:FOLDERS,items:[],docs:DOCS,group:'폴더',init:{viewPrefs:null,downloads:[],...init}}); // downloads: 설정 '구글 드라이브' 장 읽기를 가짜 서버가 받게
const target=page=>page.evaluate(()=>import('/app/weekly-save-folder.js').then(m=>m.weeklyTarget({kind:'personal',day:'2026-12-07'})).then(f=>f?.id||null));
const openProfile=page=>page.evaluate(()=>window.KPTURouter.go('settings',{source:'delegated'}));
const root=page=>page.locator('#settingsView [data-st-root]');
const panel=page=>page.locator('#psWeeklyFolderPanel');
// 이 가짜 서버는 자료실용이라 내 프로필의 다른 장(백업·알림 등) 읽기는 받지 않는다 — 그 장 줄만 빼고 본다(이 장·앱 오류는 그대로 센다).
const mine=errors=>errors.filter(e=>!/^profile (backup|push|mcp|drive|home|status) /.test(e));

for(const width of [1280,412]){
  test.describe(`${width}`,()=>{
    test.use({hasTouch:width<761});
    test('설정에서 폴더 선택 → 서버 칸 저장 → 다음 내보내기가 그 폴더 · 비우기 → 저장 뒤 다시 묻기',async({page})=>{
      const {s,errors}=await boot(page,width,{weeklyFolder:null});
      expect(await target(page)).toBeNull();
      await openProfile(page);
      const row=root(page).locator('[data-ps-open="weekly"]');
      await expect(row).toBeVisible();
      await expect(row).toContainText('주간 보고 폴더');
      await expect(row.locator('.sl-sum')).toHaveText('정하지 않음');
      await row.click();
      await expect(page.locator('[data-ps-page="weekly"]')).toBeVisible();
      await expect(panel(page).locator('[data-wfs-path]')).toHaveText('정하지 않음');
      await expect(panel(page).locator('[data-wfs-clear]')).toHaveCount(0);
      await panel(page).locator('[data-wfs-pick]').click();
      await expect(movePicker(page)).toBeVisible();
      // 맨 위 '업무 자료'는 고를 수 없는 정하기 창(업무 자료 폴더만).
      await press(page,moveFolder(page,'team'),width);
      await expect(moveFolder(page,'wk')).toBeVisible();
      await press(page,moveFolder(page,'wk'),width);
      await press(page,movePicker(page).locator('[data-fx-dest-go]'),width);
      await expect.poll(()=>s.weeklyFolder).toBe('wk');
      expect(s.weeklyPatches).toEqual(['wk']);
      await expect(panel(page).locator('[data-wfs-path]')).toHaveText('가상 팀 › 가상 보고');
      await expect(panel(page).locator('[data-wfs-state]')).toHaveText('저장했어요');
      // 다음 내보내기는 그 폴더(LB4 weeklyTarget — 같은 서버 칸).
      expect(await target(page)).toBe('wk');
      // 비우기 → 칸이 비고, 저장 뒤 안내가 지금처럼 한 번 묻는다.
      await panel(page).locator('[data-wfs-clear]').click();
      await expect.poll(()=>s.weeklyFolder).toBeNull();
      expect(s.weeklyPatches).toEqual(['wk',null]);
      await expect(panel(page).locator('[data-wfs-path]')).toHaveText('정하지 않음');
      await expect(panel(page).locator('[data-wfs-clear]')).toHaveCount(0);
      expect(await target(page)).toBeNull();
      expect(await page.evaluate(()=>import('/app/weekly-save-folder.js').then(m=>m.fileWeeklyReport({docId:'w-new'})).then(r=>r.status))).toBe('asked');
      await expect(page.locator('#kptuNotice .kptu-notice-text')).toHaveText('주간 보고 파일을 모을 업무 자료 폴더를 선택할까요?');
      // ‹ → 첫 화면 요약도 서버 값 그대로.
      await page.locator('[data-ps-page="weekly"] [data-ps-back]').click();
      await expect(root(page).locator('[data-ps-open="weekly"] .sl-sum')).toHaveText('정하지 않음');
      expect(mine(errors)).toEqual([]);
    });
  });
}

test.describe('PC 1280',()=>{
  test.use({hasTouch:false});
  test('내 폴더가 아닌 id: 화면에 경로가 없고(찾을 수 없음) 내보내기는 폴더 없이, 그 id로 저장하면 서버가 거절한다',async({page})=>{
    const {s,errors}=await boot(page,1280,{weeklyFolder:'someone-else'});
    expect(await target(page)).toBeNull();
    await openProfile(page);
    await expect(root(page).locator('[data-ps-open="weekly"] .sl-sum')).toHaveText('찾을 수 없음');
    await root(page).locator('[data-ps-open="weekly"]').click();
    await expect(panel(page).locator('[data-wfs-path]')).toContainText('찾을 수 없는 폴더');
    // 고르기 창에는 내 작업공간 폴더만 있다.
    await panel(page).locator('[data-wfs-pick]').click();
    await expect(movePicker(page)).toBeVisible();
    await expect(moveFolder(page,'someone-else')).toHaveCount(0);
    await page.keyboard.press('Escape');
    // 화면을 거치지 않고 남의 폴더 id를 보내도 서버가 거절한다(칸은 그대로).
    expect(await page.evaluate(()=>import('/app/weekly-save-folder.js').then(m=>m.saveWeeklyFolder('another-ws-folder')))).toBe(false);
    expect(s.weeklyFolder).toBe('someone-else');
    // 비우기는 된다.
    await panel(page).locator('[data-wfs-clear]').click();
    await expect.poll(()=>s.weeklyFolder).toBeNull();
    expect(mine(errors)).toEqual([]);
  });

  test('서버 칸이 아직 없으면 첫 화면에 줄이 없다',async({page})=>{
    const {errors}=await boot(page,1280,{weeklyFolderMissing:true});
    await openProfile(page);
    await expect(root(page).locator('[data-ps-open="push"]')).toBeVisible();
    await expect(root(page).locator('[data-ps-open="weekly"]:not([disabled])')).toHaveCount(0);
    expect(mine(errors)).toEqual([]);
  });

  test('저장 뒤 안내 [설정] → 내 프로필 주간 보고 폴더 장',async({page})=>{
    const {errors}=await boot(page,1280,{weeklyFolder:'wk'});
    expect(await page.evaluate(()=>import('/app/weekly-save-folder.js').then(m=>m.fileWeeklyReport({docId:'w-new'})).then(r=>r.status))).toBe('filed');
    const notice=page.locator('#kptuNotice');
    await expect(notice.locator('.kptu-notice-text')).toHaveText('주간 보고 파일을 ‘가상 팀 › 가상 보고’ 폴더에 넣었어요.');
    await notice.getByRole('button',{name:'설정',exact:true}).click();
    await expect(page.locator('[data-ps-page="weekly"]')).toBeVisible();
    await expect(panel(page).locator('[data-wfs-path]')).toHaveText('가상 팀 › 가상 보고');
    expect(mine(errors)).toEqual([]);
  });
});
