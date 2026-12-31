import {test,expect} from '@playwright/test';
import {folderSheet,sheetRow,sheetGo,pickInSheet} from './helpers/folder-sheet.mjs';
import {openHome} from './helpers/home-entry.mjs';
// SEARCH-전체검색 S-3·S-4(2026-10-22 요청함 07:55·07:57·08:01). 상단 줄 검색칸 → 결과 창(종류 칩·띠·들여쓴 줄·형광·N건 모두 보기),
// ↑↓·엔터·Esc, 결과 누르면 원본 화면, 상단 줄 ←로 돌아오기. 폰(390)은 메뉴 창 맨 위 검색칸 → 화면 전체 검색(왼쪽 위 ←).
// 서버 검색(app_search_records)은 시험 응답으로 대신한다. 이름은 모두 합성 값.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const item=(kind,source,id,title,extra={})=>({kind,source,id,title,matched_in:'title',snippet:null,occurred_at:'2026-10-01T00:00:00+00:00',day:null,state:null,project_id:null,project_name:null,organization_id:null,organization_name:null,...extra});
function reply(body){
  const words=String(body.p_query).split(/\s+/).filter(Boolean);
  const all={
    update:{total:5,items:[
      item('update','note','n1','교섭 결과 정리',{matched_in:'title',occurred_at:'2026-10-05T00:00:00+00:00',organization_id:'o',organization_name:'테스트 조직'}),
      item('update','note','n2','지난 메모',{matched_in:'body',snippet:'…이번 교섭 일정은 다음 주…',occurred_at:'2026-10-04T00:00:00+00:00',state:'held'}),
      item('update','note','n3','사진 메모',{matched_in:'attachment',snippet:'교섭 공문 사진',occurred_at:'2026-10-03T00:00:00+00:00'}),
      item('update','note','n4','넷째 메모',{occurred_at:'2026-10-02T00:00:00+00:00'}),
      item('update','note','n5','다섯째 메모',{occurred_at:'2026-10-01T00:00:00+00:00'})]},
    note:{total:1,items:[item('note','note','d1','교섭 노트')]},
    work:{total:1,items:[item('work','note','w1','교섭 준비 한 줄',{day:'2026-10-06',occurred_at:'2026-10-06T00:00:00+09:00'})]},
    // SEARCH ②: 자료는 파일 안 글자(extracted_text)에서 찾으면 matched_in 'attachment'.
    document:{total:1,items:[item('document','document','doc1','교섭 자료',{matched_in:'attachment',snippet:'…3조 교섭 위원 구성은 노사 각 5명…'})]},
    meeting:{total:0,items:[]},
    project:{total:1,items:[item('project','project','p','테스트 프로젝트 교섭',{state:'done'})]},
    organization:{total:0,items:[]},
    milestone:{total:1,items:[item('milestone','milestone','ms','교섭 주요 일정',{project_id:'child',project_name:'자식 프로젝트',occurred_at:'2026-10-07T00:00:00+00:00'})]}
  };
  if(body.p_query.includes('<img'))return {words,groups:Object.keys(all).map(kind=>({kind,total:kind==='note'?1:0,capped:false,offset:0,items:kind==='note'?[item('note','note','x1',body.p_query)]:[]}))};
  if(body.p_query.includes('실패'))return null;
  all.telegram={total:0,items:[]}; // 따로 한 번 더 묻는 텔레그램 요약(global-search-telegram.spec.mjs가 본다)은 여기서는 없음
  const kinds=body.p_kind?[body.p_kind]:Object.keys(all);
  return {words,groups:kinds.map(kind=>{const g=all[kind];const off=body.p_kind?body.p_offset||0:0;return {kind,total:g.total,capped:false,offset:off,items:g.items.slice(off,off+body.p_per_kind)}})};
}
async function routeSearch(page,calls){
  await page.route(SB+'/rest/v1/rpc/app_search_records',route=>{
    const body=route.request().postDataJSON();if(body.p_kind!=='telegram')calls.push(body);
    const data=reply(body);
    if(!data)return route.fulfill({status:400,contentType:'application/json',body:JSON.stringify({code:'22023',message:'SEARCH_QUERY_TOO_SHORT'})});
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
}
const top=page=>page.locator('[data-search-slot] input[type="search"]');
const panel=page=>page.locator('#gsPanel');

for(const width of [1280,1440]){
 test(`PC ${width}: typing opens the result window with chips, bands, indented rows, highlights and Google items`,async({page})=>{
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[];
  await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
  await expect(top(page)).toBeVisible();
  // 홈 본문에는 검색칸이 없다(상단 줄에만).
  await expect(page.locator('#homeView input[type="search"]')).toHaveCount(0);
  await top(page).click();await top(page).fill('교');
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).locator('.gs-status')).toHaveText(/두 글자/);
  expect(calls.length).toBe(0);
  await top(page).fill('교섭');
  await expect(panel(page).locator('.gs-band')).not.toHaveCount(0);
  // S68-09: 종류를 이름으로 모두 불러 읽을 거리(reading)도 찾는다(서버는 이름으로 부를 때만 읽을 거리를 찾음).
  expect(calls.at(-1)).toEqual({p_query:'교섭',p_kinds:['update','note','document','meeting','project','organization','milestone','reading'],p_per_kind:3,p_offset:0,p_kind:null});
  // 칩: 전체·업데이트·노트·할 일·자료실·사업 보고·일정(+건수). 일기 없음.
  const chips=panel(page).locator('.gs-chips [data-filter-value]');
  await expect(chips).toHaveText([/^전체 \d+$/,'잊지 말기 5','노트 1',/^할 일 \d+$/,'업무 자료 1','사업 보고 0',/^일정 \d+$/]);
  await expect(panel(page)).not.toContainText('일기');
  // 업데이트 묶음: 띠(아이콘+굵은 이름+오른쪽 건수), 3줄 + "5건 모두 보기".
  const upd=panel(page).locator('[data-gs-group="update"]');
  await expect(upd.locator('.gs-band .gs-band-name')).toHaveText('잊지 말기');
  await expect(upd.locator('.gs-band .gs-band-count')).toHaveText('5');
  await expect(upd.locator('.gs-row')).toHaveCount(3);
  await expect(upd.locator('.gs-more')).toHaveText('5건 모두 보기');
  await expect(upd.locator('.gs-row').first().locator('mark')).toHaveText('교섭');
  await expect(upd.locator('.gs-row').nth(0)).toContainText('테스트 조직');
  await expect(upd.locator('.gs-row').nth(1).locator('.gs-state')).toHaveText('보류');
  await expect(upd.locator('.gs-row').nth(1).locator('.gs-row-snippet mark')).toHaveText('교섭');
  await expect(upd.locator('.gs-row').nth(2).locator('.gs-row-snippet')).toContainText('사진 글자');
  // 자료 파일 안 글자에서 찾은 줄: 작은 글자 한 줄(배지 아님) "파일 안 글자에서 찾음 · 앞뒤 한 줄", 찾은 낱말 형광.
  const docSnip=panel(page).locator('[data-gs-group="document"] .gs-row .gs-row-snippet');
  await expect(docSnip).toHaveText('파일 안 글자에서 찾음 · …3조 교섭 위원 구성은 노사 각 5명…');
  await expect(docSnip.locator('.gs-row-where')).toHaveText('파일 안 글자에서 찾음 · ');
  await expect(docSnip.locator('mark')).toHaveText('교섭');
  expect(await docSnip.evaluate(el=>getComputedStyle(el).fontSize)).toBe(await upd.locator('.gs-row').nth(1).locator('.gs-row-snippet').evaluate(el=>getComputedStyle(el).fontSize));
  await expect(upd.locator('.gs-row').nth(2).locator('.gs-row-where')).toHaveText('사진 글자 · ');
  // 한 칸 들여쓰기: 줄 글자가 띠 이름보다 오른쪽.
  const bandX=(await upd.locator('.gs-band .gs-icon').boundingBox()).x,rowX=(await upd.locator('.gs-row .gs-icon').first().boundingBox()).x;
  expect(rowX).toBeGreaterThan(bandX+8);
  // 옛 '업무일지' 묶음은 없다(2026-12-29) — 서버 답에 섞여 와도 그리지 않는다. 프로젝트는 칩 없이 '전체'에만, 끝난 프로젝트는 '끝남'.
  await expect(panel(page)).not.toContainText('업무일지');await expect(panel(page)).not.toContainText('교섭 준비 한 줄');
  await expect(panel(page).locator('[data-gs-group="project"] .gs-state')).toHaveText('끝남');
  // 일정 = 프로젝트 주요 일정 + (Google 일정 제목·장소로 찾음). 시험 일정 이름에는 '교섭'이 없어 주요 일정만.
  await expect(panel(page).locator('[data-gs-group="schedule"] .gs-row')).toContainText(['교섭 주요 일정']);
  await expect(panel(page).locator('.gs-foot').last()).toContainText('지난 3개월~앞 6개월');
  // 결과 창은 검색칸 바로 아래.
  const [f,p]=await Promise.all([top(page).boundingBox(),panel(page).boundingBox()]);
  expect(p.y).toBeGreaterThanOrEqual(f.y+f.height-1);expect(p.y).toBeLessThan(f.y+f.height+12);
  expect(errors).toEqual([]);
 });
}

test('PC: Google tasks and events from this device are found by title and place',async({page})=>{
 await page.setViewportSize({width:1280,height:860});
 const calls=[];
 await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
 await top(page).click();await top(page).fill('오늘 항목');
 await expect(panel(page).locator('[data-gs-group="task"] .gs-row')).toHaveCount(1);
 await expect(panel(page).locator('[data-gs-group="task"] .gs-row mark')).toHaveText(['오늘','항목']);
 await top(page).fill('오전 일정');
 await expect(panel(page).locator('[data-gs-group="schedule"] .gs-row').filter({hasText:'오전 일정'})).toHaveCount(1);
});

test('PC: chips switch the kind, ↑↓ skip chips and bands, Enter opens the original, ← on the top line comes back',async({page})=>{
 await page.setViewportSize({width:1280,height:860});
 const calls=[];
 await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
 await top(page).click();await top(page).fill('교섭');
 await expect(panel(page).locator('[data-gs-group="update"] .gs-row')).toHaveCount(3);
 // 칩 [자료실]: 그 종류만(서버 p_kind).
 await panel(page).locator('.gs-chips [data-filter-value="document"]').click();
 await expect(panel(page).locator('[data-gs-group]')).toHaveCount(1);
 await expect(panel(page).locator('[data-gs-group="document"] .gs-row')).toHaveText(/교섭 자료/);
 expect(calls.at(-1)).toMatchObject({p_kind:'document',p_kinds:null,p_offset:0});
 await panel(page).locator('.gs-chips [data-filter-value="all"]').click();
 await expect(panel(page).locator('[data-gs-group="update"] .gs-row')).toHaveCount(3);
 // ↓ 첫 줄(업데이트 첫 줄), 활성 줄은 aria-activedescendant.
 await top(page).focus();await page.keyboard.press('ArrowDown');
 const active=panel(page).locator('[role="option"].is-active');
 await expect(active).toContainText('교섭 결과 정리');
 await expect(top(page)).toHaveAttribute('aria-activedescendant',await active.getAttribute('id'));
 await page.keyboard.press('ArrowDown');await expect(active).toContainText('지난 메모');
 await page.keyboard.press('ArrowUp');await expect(active).toContainText('교섭 결과 정리');
 // Esc 닫기, 다시 ↓로 열림.
 await page.keyboard.press('Escape');await expect(panel(page)).toBeHidden();
 await expect(top(page)).toHaveValue('교섭');
 await page.keyboard.press('ArrowDown');await expect(panel(page)).toBeVisible();
 // 자료 줄로 가서 엔터 → 자료실 화면.
 const docRow=panel(page).locator('[data-gs-group="document"] .gs-row');
 for(let i=0;i<20&&!(await docRow.evaluate(el=>el.classList.contains('is-active')));i++)await page.keyboard.press('ArrowDown');
 await page.keyboard.press('Enter');
 await expect(page.locator('#libraryView')).toBeVisible();
 await expect(panel(page)).toBeHidden();
 // 상단 줄 ‹ 로 홈으로 돌아온다(브라우저 뒤로와 같은 길: 닫힌 검색 창 칸은 지나간다).
 await page.locator('[data-history-step="back"]').click();
 await expect(page.locator('#homeView')).toBeVisible();
});

test('PC: "N건 모두 보기" opens the result screen with the address, and reload / back restore it',async({page})=>{
 await page.setViewportSize({width:1440,height:860});
 const calls=[];
 await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
 await top(page).click();await top(page).fill('교섭');
 await panel(page).locator('[data-gs-more="update"]').click();
 await expect(page.locator('#searchView')).toBeVisible();
 await expect(page).toHaveURL(/view=search/);await expect(page).toHaveURL(/kind=update/);
 await expect(panel(page)).toBeHidden();
 const body=page.locator('#searchView .gs-view-body');
 await expect(body.locator('[data-gs-group="update"] .gs-row')).toHaveCount(5);
 await expect(body.locator('.gs-chips [data-filter-value="update"]')).toHaveAttribute('aria-checked','true');
 expect(calls.at(-1)).toMatchObject({p_kind:'update',p_per_kind:20,p_offset:0});
 await expect(page.locator('#searchView .gs-view-title')).toHaveText('‘교섭’ 검색 결과');
 // 결과 화면의 줄을 누르면 원본 화면(바구니 메모), ‹ 로 결과 화면으로 돌아온다(브라우저 뒤로와 같은 길).
 await body.locator('.gs-row').filter({hasText:'넷째 메모'}).click();
 await expect(page.locator('#basketView')).toBeVisible();
 await page.locator('[data-history-step="back"]').click();
 await expect(page.locator('#searchView')).toBeVisible();
 await expect(page.locator('#searchView .gs-view-body [data-gs-group="update"] .gs-row')).toHaveCount(5);
 await page.reload();
 await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/);
 await expect(page.locator('#searchView')).toBeVisible();
 await expect(page.locator('#searchView .gs-view-body [data-gs-group="update"] .gs-row')).toHaveCount(5);
 await expect(top(page)).toHaveValue('교섭');
});

test('PC: a query that looks like HTML is shown as text, never injected; server errors show plain words',async({page})=>{
 await page.setViewportSize({width:1280,height:860});
 const calls=[],errors=[];page.on('pageerror',e=>errors.push(e.message));
 let alerted=false;page.on('dialog',d=>{alerted=true;void d.dismiss()});
 await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
 await top(page).click();await top(page).fill('<img src=x onerror=alert(1)>');
 const row=panel(page).locator('[data-gs-group="note"] .gs-row');
 await expect(row).toHaveCount(1);
 await expect(row.locator('img')).toHaveCount(0);
 await expect(row.locator('mark')).toHaveText(['<img','src=x','onerror=alert(1)>']);
 await expect(row.locator('.gs-row-title')).toHaveText('<img src=x onerror=alert(1)>');
 await top(page).fill('실패 검색');
 await expect(panel(page).locator('.gs-status')).toHaveText('두 글자 이상 입력하면 찾아요.');
 expect(alerted).toBe(false);expect(errors).toEqual([]);
});

test('Phone 390: the home date line ends with the one search magnifier (not the menu sheet); tapping it opens the full-screen search field in that first line (S71-07·S71-41)',async({page})=>{
 await page.setViewportSize({width:390,height:844});
 const calls=[];
 await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
 await expect(page.locator('#homeView input[type="search"]')).toHaveCount(0);
 await expect(page.locator('[data-search-slot]')).toBeHidden();
 // S70-57(사용자 11/26 "전체 검색은 홈에만"): 입구는 홈 하나. 메뉴 창에는 없다.
 // S71-41 HOME-머리한줄: 입구는 따로 된 칸 줄이 아니라 날짜 머리줄 끝 돋보기.
 const entry=page.locator('#homeView [data-journal-find]');
 await expect(entry).toBeVisible();
 await expect(page.locator('#appView > .mobile-shell-header')).toBeHidden();
 await page.locator('#mobileMenuTab').click();
 await expect(page.locator('#mobileMenu .gs-menu-entry')).toHaveCount(0);
 await page.keyboard.press('Escape');await expect(page.locator('#mobileMenu')).toBeHidden();
 await entry.click();
 await expect(page.locator('#searchView')).toBeVisible();
 // S71-07 SEARCH-누른자리그대로: 화면 안 두 번째 칸 없이, 머리 줄 칸 그대로 입력(S71-41: 돋보기를 누른 그 첫 줄 자리).
 const input=page.locator('#gsHeadInput');
 await expect(input).toBeFocused();
 await expect(page.locator('#searchView input')).toHaveCount(0);
 await input.fill('교섭');
 const body=page.locator('#searchView .gs-view-body');
 await expect(body.locator('.gs-chips [data-filter-value]')).toHaveCount(7);
 await expect(body.locator('[data-gs-group="update"] .gs-band')).toBeVisible();
 await expect(body.locator('[data-gs-group="update"] .gs-row')).toHaveCount(3);
 // 가로 스크롤 없음.
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
 // 칩 [업데이트] → 그 종류만 5건.
 await body.locator('.gs-chips [data-filter-value="update"]').click();
 await expect(body.locator('[data-gs-group="update"] .gs-row')).toHaveCount(5);
 // 줄 누르기 → 원본(바구니), 뒤로 가기 → 검색 화면, 또 뒤로 → 홈(머리 줄 칸은 비운 원래 상태).
 await body.locator('.gs-row').filter({hasText:'다섯째 메모'}).click();
 await expect(page.locator('#basketView')).toBeVisible();
 await page.goBack();
 await expect(page.locator('#searchView')).toBeVisible();
 await expect(input).toHaveValue('교섭');
 await page.goBack();
 await expect(page.locator('#homeView')).toBeVisible();
 await expect(input).toHaveValue('');
 await expect(input).not.toBeFocused();
 await expect(input).toBeHidden();
});

// LIB-후속1 ② / SEARCH-선택옮기기(1차): 자료실 결과 줄 우클릭 = 작은 메뉴(맨 위 [선택], [열기]). [선택]은 결과 창을 닫고 자료실 화면의 같은 선택 모드로 넘긴다.
// 다른 종류 결과(업데이트 등) 우클릭은 이 메뉴를 열지 않는다.
test('PC 1280: 자료실 결과 우클릭 메뉴 [선택]·[열기], [선택]은 자료실 화면으로',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[];
  await openHome(page,{beforeLoad:()=>routeSearch(page,calls)});
  await top(page).click();await top(page).fill('교섭');
  await expect(panel(page).locator('.gs-band')).not.toHaveCount(0);
  await panel(page).locator('[data-gs-group="update"] .gs-row').first().click({button:'right'});
  await expect(page.locator('#gsRowMenu')).toBeHidden();
  await panel(page).locator('[data-gs-group="document"] .gs-row').first().click({button:'right'});
  const menu=page.locator('#gsRowMenu');
  await expect(menu).toBeVisible();await expect(panel(page)).toBeVisible();
  await expect(menu.getByRole('button')).toHaveText(['선택','폴더로 옮기기…','열기']);
  await menu.getByRole('button',{name:'선택',exact:true}).click();
  await expect(page.locator('#libraryView')).toBeVisible();
  await expect(panel(page)).toBeHidden();
  expect(errors).toEqual([]);
});

// SEARCH-선택옮기기 ③(2026-10-28 10:44): 자료실 결과 줄마다 지금 들어 있는 폴더를 작게 '📁 이름'(자료실 폴더 표를 읽기만, 한 번에).
// 자료가 바뀌면(자료실에서 옮긴 뒤 kptu:documents-changed) 다시 읽어 바로 바뀐다.
test('PC 1280: 자료실 결과 줄에 지금 폴더 표시, 옮기면 바뀜',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],reads=[];let folderOf='f-1';
  const D='00000000-0000-4000-8000-0000000000d1';
  await openHome(page,{beforeLoad:async()=>{
    await page.route(SB+'/rest/v1/rpc/app_search_records',route=>{const body=route.request().postDataJSON();if(body.p_kind!=='telegram')calls.push(body);const data=reply(body);
      for(const g of data.groups)for(const it of g.items)if(it.source==='document')it.id=D;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})});
    await page.route(SB+'/rest/v1/app_library_folder_items*',route=>{reads.push(route.request().url());return route.fulfill({json:folderOf?[{document_id:D,folder_id:folderOf==='f-1'?'00000000-0000-4000-8000-0000000000f1':'00000000-0000-4000-8000-0000000000f2'}]:[]})});
    await page.route(SB+'/rest/v1/app_library_folders*',route=>route.fulfill({json:[{id:'00000000-0000-4000-8000-0000000000f1',name:'회의자료'},{id:'00000000-0000-4000-8000-0000000000f2',name:'교섭 자료'}]}));
  }});
  await top(page).click();await top(page).fill('교섭');
  const row=panel(page).locator('[data-gs-group="document"] .gs-row').first();
  await expect(row.locator('.gs-row-folder')).toHaveText('회의자료');
  expect(reads.length).toBe(1);expect(reads[0]).toContain(`document_id=in.(${D})`);
  // 자료실에서 옮긴 뒤(같은 신호) → 다시 읽어 바뀐다.
  folderOf='f-2';await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:documents-changed')));
  await expect(row.locator('.gs-row-folder')).toHaveText('교섭 자료');
  // 다른 종류 결과 줄에는 폴더 표시가 없다.
  await expect(panel(page).locator('[data-gs-group="update"] .gs-row-folder')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// 빠짐11(SEARCH-선택옮기기 남은 일): 자료실 결과도 검색 결과 안에서 바로 폴더로 — 자료실 화면으로 넘어가지 않고, 자료실과 같은 고르기 창·같은 쓰기 길.
// 옮긴 뒤 결과 줄의 '📁 이름'이 바로 바뀌고 '되돌리기'는 원래 폴더로.
test('PC 1280: 자료실 결과 우클릭 [폴더로 옮기기…] → 그 자리에서 옮기기·되돌리기',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],writes=[];
  const D='00000000-0000-4000-8000-0000000000d1',F1='00000000-0000-4000-8000-0000000000f1',F2='00000000-0000-4000-8000-0000000000f2';
  let items=[{document_id:D,folder_id:F1}];
  await openHome(page,{beforeLoad:async()=>{
    await page.route(SB+'/rest/v1/rpc/app_search_records',route=>{const body=route.request().postDataJSON();if(body.p_kind!=='telegram')calls.push(body);const data=reply(body);
      for(const g of data.groups)for(const it of g.items)if(it.source==='document')it.id=D;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})});
    await page.route(SB+'/rest/v1/app_library_folder_items*',route=>{const req=route.request(),m=req.method();
      if(m==='GET')return route.fulfill({json:items});
      const body=m==='DELETE'?null:req.postDataJSON();writes.push({method:m,body});
      if(m==='PATCH')items=items.map(x=>({...x,...body}));else if(m==='POST')items=[...items,body];else items=[];
      return route.fulfill({status:m==='POST'?201:204,body:''})});
    await page.route(SB+'/rest/v1/app_library_folders*',route=>route.fulfill({json:[{id:F1,parent_id:null,name:'회의자료',sort_order:1024},{id:F2,parent_id:null,name:'교섭 자료',sort_order:2048}]}));
  }});
  await top(page).click();await top(page).fill('교섭');
  const row=panel(page).locator('[data-gs-group="document"] .gs-row').first();
  await expect(row.locator('.gs-row-folder')).toHaveText('회의자료');
  await row.click({button:'right'});
  const menu=page.locator('#gsRowMenu');
  await menu.getByRole('button',{name:'폴더로 옮기기…'}).click();
  // S69-62: [파일] '옮길 곳' 창과 같은 창. 지금 든 폴더는 '지금 여기'로 [여기에 옮기기]가 꺼져 있고, 맨 위 줄 '자료실' = 폴더 밖.
  const sheet=folderSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('#fdSheetTitle')).toHaveText('1개 옮길 곳');
  await expect(sheetRow(page,'회의자료')).toHaveAttribute('aria-current','true');
  await expect(sheetGo(page)).toBeDisabled();
  await expect(sheetRow(page,'업무 자료')).toBeVisible();
  await pickInSheet(page,['교섭 자료'],{go:false});
  expect(writes).toEqual([]); // 고르기만으로는 옮기지 않는다
  await expect(sheet.locator('.fx-dest-at')).toHaveText('업무 자료 › 교섭 자료');
  await sheetGo(page).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toEqual({method:'PATCH',body:{folder_id:F2}});
  // 자료실 화면으로 넘어가지 않는다. 결과 줄 폴더 표시가 바로 바뀐다.
  await expect(page.locator('#libraryView')).toBeHidden();
  await expect(row.locator('.gs-row-folder')).toHaveText('교섭 자료');
  const notice=page.locator('#kptuNotice');
  await expect(notice).toContainText('옮겼어요 1개 → 교섭 자료 폴더');
  await notice.locator('.kptu-notice-undo').click();
  await expect.poll(()=>writes.length).toBe(2);
  expect(writes[1]).toEqual({method:'PATCH',body:{folder_id:F1}});
  expect(errors).toEqual([]);
});

// NOTE-탐색기 후속 ⑥(2026-10-28 10:44 ②): 노트 결과 줄 우클릭 = [폴더로 옮기기…]·[자료실 결과 n개 모두 선택]·[열기]. 노트는 노트 폴더(노트 화면과 같은
// 폴더 나무 고르기 창)로 그 자리에서 옮기고, 자료실 자료는 자료실 선택 모드로 넘긴다(종류별로 나눠 묻기). 옮긴 뒤 '되돌리기'는 원래 폴더(폴더 밖)로.
test('PC 1280: 노트 결과 우클릭 [폴더로 옮기기…] → 노트 폴더 나무 창 → 옮기기·되돌리기',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],patches=[];let meta={},stamp=1;
  const F1='00000000-0000-4000-8000-0000000000a1',F2='00000000-0000-4000-8000-0000000000a2';
  await openHome(page,{beforeLoad:async()=>{
    await routeSearch(page,calls);
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',r=>r.fulfill({json:[{id:F1,parent_id:null,name:'회의',sort_order:1024,created_at:'2026-10-01T00:00:00+00:00'},{id:F2,parent_id:F1,name:'교섭 기록',sort_order:1024,created_at:'2026-10-01T00:00:00+00:00'}]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const at=`2026-10-0${stamp}T00:00:00+00:00`;
      if(r.request().method()==='PATCH'){const body=r.request().postDataJSON();patches.push(body);meta=body.metadata;stamp++;return r.fulfill({json:[{id:'d1',updated_at:`2026-10-0${stamp}T00:00:00+00:00`,metadata:meta}]})}
      return r.fulfill({json:[{id:'d1',updated_at:at,metadata:meta}]});
    });
  }});
  await top(page).click();await top(page).fill('교섭');
  await expect(panel(page).locator('.gs-band')).not.toHaveCount(0);
  await panel(page).locator('[data-gs-group="note"] .gs-row').first().click({button:'right'});
  const menu=page.locator('#gsRowMenu');
  await expect(menu).toBeVisible();
  await expect(menu.getByRole('button')).toHaveText(['폴더로 옮기기…','업무 자료 결과 1개 모두 선택','열기']);
  await menu.getByRole('button',{name:'폴더로 옮기기…'}).click();
  // S69-62: [파일] '옮길 곳' 창과 같은 창 — 맨 위 줄 '노트'(= 폴더 밖), 하위 폴더는 위 폴더를 눌러 펼쳐야 보인다.
  const sheet=folderSheet(page);
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.fx-dest-tree [data-fx-dest-pick]')).toHaveText(['노트','회의']);
  await pickInSheet(page,['회의','교섭 기록']);
  await expect.poll(()=>patches.length).toBe(1);
  expect(patches[0].metadata).toEqual({folder_id:F2,folder:'교섭 기록'});
  const notice=page.locator('#kptuNotice');
  await expect(notice).toContainText('옮겼어요 노트 1개 → 교섭 기록 폴더');
  await notice.locator('.kptu-notice-undo').click();
  await expect.poll(()=>patches.length).toBe(2);
  expect(patches[1].metadata).toEqual({});
  expect(errors).toEqual([]);
});

// S61-46 UI-새폴더넣기안됨: 전체 검색 결과의 [폴더로 옮기기…] 창에서도 [+ 새 폴더 만들어 넣기]가 동작한다(흐린 채 안 되던 단추) —
// 이름을 받아 맨 위에 새 폴더를 만들고(노트 폴더 표·자료실 폴더 표에 POST 한 번, 화면과 같은 쓰기) 곧바로 그 폴더로 옮긴다.
test('PC 1280: 노트 결과 [폴더로 옮기기…] → [+ 새 폴더 만들어 넣기]',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],patches=[],made=[];let meta={};
  const F1='00000000-0000-4000-8000-0000000000a1',NEW='00000000-0000-4000-8000-0000000000a9';
  await openHome(page,{beforeLoad:async()=>{
    await routeSearch(page,calls);
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',r=>{
      if(r.request().method()==='POST'){const body=r.request().postDataJSON();made.push(body);return r.fulfill({status:201,json:[{id:NEW,parent_id:null,name:body.name,sort_order:body.sort_order,created_at:'2026-11-14T00:00:00+00:00'}]})}
      return r.fulfill({json:[{id:F1,parent_id:null,name:'회의',sort_order:1024,created_at:'2026-10-01T00:00:00+00:00'}]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      if(r.request().method()==='PATCH'){const body=r.request().postDataJSON();patches.push(body);meta=body.metadata;return r.fulfill({json:[{id:'d1',updated_at:'2026-10-02T00:00:00+00:00',metadata:meta}]})}
      return r.fulfill({json:[{id:'d1',updated_at:'2026-10-01T00:00:00+00:00',metadata:meta}]});
    });
  }});
  await top(page).click();await top(page).fill('교섭');
  await panel(page).locator('[data-gs-group="note"] .gs-row').first().click({button:'right'});
  await page.locator('#gsRowMenu').getByRole('button',{name:'폴더로 옮기기…'}).click();
  // S69-62: [새 폴더]는 고른 곳(맨 위 줄 '노트') 안에 만들고 그 폴더를 고른다 — 옮기기는 [여기에 옮기기]로.
  await pickInSheet(page,['노트'],{go:false});
  const make=folderSheet(page).locator('[data-fx-dest-mkdir]');
  await expect(make).toBeEnabled();
  await make.click();
  await page.locator('.kptu-ask-field').fill('새 교섭');
  await page.locator('.kptu-ask-actions .primary').click();
  await expect.poll(()=>made.length).toBe(1);
  expect(made[0]).toMatchObject({name:'새 교섭',parent_id:null,sort_order:2048});
  await expect(sheetRow(page,'새 교섭')).toHaveAttribute('aria-current','true');
  expect(patches).toEqual([]);
  await sheetGo(page).click();
  await expect.poll(()=>patches.length).toBe(1);
  expect(patches[0].metadata).toEqual({folder_id:NEW,folder:'새 교섭'});
  await expect(page.locator('#kptuNotice')).toContainText('옮겼어요 노트 1개 → 새 교섭 폴더');
  expect(errors).toEqual([]);
});

test('PC 1280: 자료실 결과 [폴더로 옮기기…] → [+ 새 폴더 만들어 넣기]',async({page})=>{
  await page.setViewportSize({width:1280,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],writes=[],made=[];
  const D='00000000-0000-4000-8000-0000000000d1',F1='00000000-0000-4000-8000-0000000000f1',NEW='00000000-0000-4000-8000-0000000000f9';
  let items=[];
  await openHome(page,{beforeLoad:async()=>{
    await page.route(SB+'/rest/v1/rpc/app_search_records',route=>{const body=route.request().postDataJSON();if(body.p_kind!=='telegram')calls.push(body);const data=reply(body);
      for(const g of data.groups)for(const it of g.items)if(it.source==='document')it.id=D;
      return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})});
    await page.route(SB+'/rest/v1/app_library_folder_items*',route=>{const req=route.request(),m=req.method();
      if(m==='GET')return route.fulfill({json:items});
      const body=req.postDataJSON();writes.push({method:m,body});if(m==='POST')items=[...items,body];
      return route.fulfill({status:201,body:''})});
    await page.route(SB+'/rest/v1/app_library_folders*',route=>{const req=route.request();
      if(req.method()==='POST'){const body=req.postDataJSON();made.push(body);return route.fulfill({status:201,json:[{id:NEW,project_id:null,parent_id:null,name:body.name,sort_order:body.sort_order}]})}
      return route.fulfill({json:[{id:F1,parent_id:null,name:'회의자료',sort_order:1024}]})});
  }});
  await top(page).click();await top(page).fill('교섭');
  const row=panel(page).locator('[data-gs-group="document"] .gs-row').first();
  await row.click({button:'right'});
  await page.locator('#gsRowMenu').getByRole('button',{name:'폴더로 옮기기…'}).click();
  // S69-62: 폴더에 들지 않은 자료라 맨 위 줄 '자료실'이 '지금 여기'. [새 폴더]는 고른 곳 안에 만들고 그 폴더를 고른다.
  await expect(sheetRow(page,'업무 자료')).toHaveAttribute('aria-current','true');
  await folderSheet(page).locator('[data-fx-dest-mkdir]').click();
  await page.locator('.kptu-ask-field').fill('교섭 새 폴더');
  await page.locator('.kptu-ask-actions .primary').click();
  await expect.poll(()=>made.length).toBe(1);
  expect(made[0]).toMatchObject({name:'교섭 새 폴더',project_id:null,parent_id:null,sort_order:2048});
  await expect(folderSheet(page).locator('.fx-dest-at')).toHaveText('업무 자료 › 교섭 새 폴더');
  await sheetGo(page).click();
  await expect.poll(()=>writes.length).toBe(1);
  expect(writes[0]).toMatchObject({method:'POST',body:{document_id:D,folder_id:NEW}});
  await expect(page.locator('#kptuNotice')).toContainText('옮겼어요 1개 → 교섭 새 폴더 폴더');
  expect(errors).toEqual([]);
});

// 요청 #4189(2026-12-12 사용자 결정 "쓰지도 않고 있어 지워"): 찾기 창의 AI 묻기 줄·답 상자·'최근 물어본 것'은 지웠다.
// 질문처럼 쳐도 결과 맨 위·맨 아래에 묻기 자리가 없고, Enter는 아무것도 부르지 않으며, AI(ai-assist)·옛 답 표를 부르지 않는다.
for(const width of [1280,412]){
 test(`요청 4189 ${width}: 질문처럼 쳐도 AI 묻기 줄·답 상자·최근 물어본 것이 없고 AI를 부르지 않는다`,async({page})=>{
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const calls=[],ai=[],recent=[];
  await openHome(page,{beforeLoad:async()=>{
    await routeSearch(page,calls);
    await page.route(SB+'/functions/v1/ai-assist',route=>{const b=route.request().postDataJSON?.();ai.push(b?.kind);return route.fulfill({status:500,contentType:'application/json',body:'{}'});});
    await page.route(SB+'/rest/v1/app_ask_answers**',route=>{recent.push(route.request().url());return route.fulfill({status:200,contentType:'application/json',body:'[]'});});
  }});
  const input=width>760?top(page):null;
  if(input){await input.click();await input.fill('교섭 결과 뭐였지?');}
  else{await page.goto(page.url().replace(/[?#].*$/,'')+'?view=search&q='+encodeURIComponent('교섭 결과 뭐였지?'));}
  const host=width>760?panel(page):page.locator('#searchView');
  await expect(host.locator('.gs-band').first()).toBeVisible();
  await expect(host.locator('[data-gs-ask], [data-gs-ask-more], [data-gs-ask-again], [data-gs-recent], .gs-recent')).toHaveCount(0);
  await expect(host).not.toContainText('물어보기');
  await expect(host).not.toContainText('최근 물어본 것');
  if(input){await input.press('Enter');}
  expect(ai.filter(k=>k==='ask_web2')).toEqual([]);
  expect(recent).toEqual([]);
  expect(errors).toEqual([]);
 });
}
