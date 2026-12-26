import { SHEET, openPicker, pressRow, chosenKeys } from './helpers/area-org-picker.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
import { answerAsk } from './helpers/small-notice.mjs';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const canonical=`${appOrigin}/tests/app-e2e/suborganization-filters-canonical-fixture.html`;

async function deleteRecord(page,row){await row.getByRole('button',{name:'기록 메뉴'}).click();await page.locator('#wdUpMenu').getByRole('button',{name:'삭제',exact:true}).click()}
async function openAssigned(page,suffix=''){
  await page.goto(canonical+suffix);
  await page.evaluate(()=>window.__KPTU_SUBORGANIZATIONS_READY__);
  await expect(page.locator('#soOrganizationList')).toBeVisible();
}
const visibleNames=page=>page.locator('.so-card h4').allTextContents();

test('담당조직 탭은 검색·협의회·유형 필터 없이 내 담당조직 목록부터 바로 표시한다',async({page})=>{
  await openAssigned(page);
  expect(await visibleNames(page)).toEqual(['전국철도노동조합']);
  await expect(page.locator('[data-so-org="org-consumer"]')).toHaveCount(0);
  await expect(page.locator('#sofToolbar,#sofSearch,#sofCouncil,#sofType,#sofReset')).toHaveCount(0);
  await expect(page.locator('#soOrganizationList .kptu-list-row')).toHaveCount(1);await expect(page.locator('#soOrgCount')).toHaveCount(0);
  await expect(page.locator('#soTeamSection h3')).toHaveCount(0);
  const rail=page.locator('[data-so-org="org-rail"]');
  await expect(rail.locator('.sof-type')).toHaveCount(0);
  await expect(page.locator('.so-group-heading')).toHaveText('철도1곳');
  await expect(rail.locator('.so-chevron')).toHaveText('›');
  await expect(rail).not.toContainText('김명진');
});

test('필터 모듈은 active asset graph에서 제거되고 담당조직 단일 렌더러만 사용한다',async()=>{
  const loader=readFileSync('app/loader-v2.js','utf8');
  const views=readFileSync('app/view-loader.js','utf8');
  const styles=readFileSync('app/styles.css','utf8');
  expect(views).toContain("suborganizations.js");
  expect(views).toContain("workplace-detail.js");
  expect(loader).not.toContain('suborganization-filters.js');
  expect(views).not.toContain('suborganization-filters.js');
  expect(styles).toContain("suborganizations.css");
  expect(styles).toContain("workplace-detail.css");
  expect(styles).not.toContain('suborganization-filters.css');
});

async function openRail(page,suffix=''){
  await openAssigned(page,suffix);
  await page.locator('[data-so-org="org-rail"]').click();
  await expect(page.locator('#wdModal')).toBeVisible();
  await expect(page.locator('#wdUpdates')).toContainText('지난주 지부장 통화');
}

test('담당조직 상세 맨 위는 조직명과 입력칸 하나, 저장 버튼이고 예전 입력 경로는 없다',async({page})=>{
  await openRail(page);
  await expect(page.locator('#wdTitle')).toHaveText('전국철도노동조합');
  await expect(page.locator('#wdInboxText')).toBeVisible();
  await expect(page.locator('#wdInboxText')).toHaveAttribute('placeholder','통화·회의·교섭 내용을 그냥 적으세요');
  await expect(page.locator('#wdInboxSave')).toHaveText('저장');
  // ORG-기록첨부(S50-22): 📎의 파일 고르기 칸(input[type=file], 화면 밖 1px)은 글 입력칸이 아니다.
  await expect(page.locator('#wdModal textarea:visible, #wdModal input:visible:not(#wdStage input):not([type="file"])')).toHaveCount(1);
  await expect(page.locator('#wdUpdateCurrent,#wdCurrentModal,#wdAddItem,#wdItemModal,#warRaw,#warSaveRaw')).toHaveCount(0);
  await expect(page.locator('#wdDeleteOrg')).toHaveCount(0);
  const order=await page.locator('#wdModal .wd-card').evaluate(card=>[...card.querySelectorAll(':scope > .wd-body > .wd-sec:not([hidden])')].map(sec=>(sec.querySelector('h3')||sec.querySelector('[role="tab"]'))?.firstChild?.textContent?.trim()));
  // UI-상세기록맨위(S64-19): 폰 창도 입력칸 바로 아래가 기록이다.
  // BARGAIN ②: 기록 아래 '교섭' 칸은 기능 bargaining 켠 작업공간만 보인다(꺼지면 hidden — 이 시험 계정은 꺼짐).
  expect(order).toEqual(['기록','할 일','자료','사업 보고','연도별 타임라인','주요 인물']);
  const pos=await page.locator('#wdModal .wd-card').evaluate(card=>({
    title:card.querySelector('#wdTitle').getBoundingClientRect().top,
    input:card.querySelector('#wdInboxText').getBoundingClientRect().top,
    tasks:card.querySelector('#wdTasks').getBoundingClientRect().top,
    log:card.querySelector('#wdLog').getBoundingClientRect().top
  }));
  expect(pos.title).toBeLessThan(pos.input);
  expect(pos.input).toBeLessThan(pos.log);
  expect(pos.log).toBeLessThan(pos.tasks);
  // ORG-주요인물: 맨 아래는 작은 탭 [주요 인물][기본 정보][소속][이전 요약], 주요 인물이 첫 탭.
  await expect(page.locator('#wdMore [role="tab"]')).toHaveText(['주요 인물','기본 정보','소속','이전 요약']);
  await expect(page.locator('#wdMore [data-wd-tab="people"]')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#wdMore [data-wd-panel="basic"]')).toBeHidden();
});

test('저장하면 날짜·시간과 함께 기록 맨 위에 쌓이고 입력칸이 비워진다',async({page})=>{
  await openRail(page);
  await page.locator('#wdInboxText').fill('오늘 지부장 통화. 사측 12명, 노조 20명 요구.');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxText')).toHaveValue('');
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');
  await page.locator('#wdInboxText').fill('다음주 화요일 교섭 예정');
  await page.locator('#wdInboxText').press('Control+Enter');
  await expect(page.locator('#wdInboxText')).toHaveValue('');
  const rows=page.locator('#wdUpdates .wd-log-row');
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0).locator('p')).toHaveText('다음주 화요일 교섭 예정');
  await expect(rows.nth(1).locator('p')).toHaveText('오늘 지부장 통화. 사측 12명, 노조 20명 요구.');
  await expect(rows.nth(2).locator('p')).toHaveText('지난주 지부장 통화: 인력 요구안 확정');
  await expect(rows.nth(0).locator('.wd-log-day')).toHaveText('9.26.'); // ORG-기록하나로 O-5: '날짜 | 기록' 한 표 — 왼쪽 날짜 칸(시각 없이)
  const posts=await page.evaluate(()=>window.__updatePosts);
  expect(posts).toEqual([
    {id:expect.stringMatching(/^[0-9a-f-]{36}$/),organization_id:'org-rail',raw_text:'오늘 지부장 통화. 사측 12명, 노조 20명 요구.',created_by:'user-me'},
    {id:expect.stringMatching(/^[0-9a-f-]{36}$/),organization_id:'org-rail',raw_text:'다음주 화요일 교섭 예정',created_by:'user-me'}
  ]);
  expect(await page.evaluate(()=>window.__patches.length)).toBe(0);
});

// ORG-기록입력날짜(요청함 11/14): 입력 칸 아래 줄 왼쪽 [오늘 ▾] → 날짜 수정 칸과 같은 [하루|기간|없음] + 달력. 고른 날짜로 저장, 저장하면 다시 오늘.
test('기록 입력 칸에서 저장 전에 날짜를 고르면 그 날짜로 기록된다(11.10)',async({page})=>{
  await openRail(page);
  const chip=page.locator('#wdInboxDayChip [data-wdd-day-chip]');
  await expect(chip).toHaveText(/^오늘/);
  await expect(page.locator('#wdInboxDay')).toBeHidden();
  await chip.click();
  const panel=page.locator('#wdInboxDay');
  await expect(panel.locator('[data-wdd-mode="day"]')).toHaveAttribute('aria-pressed','true');
  await panel.locator('[data-wdd-field="day"]').fill('2026-11-10');
  await expect(chip).toHaveText(/^11\.10\./);
  // 버튼은 칸 오른쪽 끝(ORG-날짜고치기버튼오른쪽)
  const [box,btn]=await Promise.all([panel.locator('[data-wdd-day-form]').boundingBox(),panel.locator('[data-wdd-day-close]').boundingBox()]);
  expect(box.x+box.width-(btn.x+btn.width)).toBeLessThan(16);
  await panel.locator('[data-wdd-day-close]').click();
  await expect(panel).toBeHidden();
  await page.locator('#wdInboxText').fill('11월 10일 지부 간담회');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');
  const posts=await page.evaluate(()=>window.__updatePosts);
  expect(posts.at(-1)).toEqual({id:expect.stringMatching(/^[0-9a-f-]{36}$/),organization_id:'org-rail',raw_text:'11월 10일 지부 간담회',created_by:'user-me',occurred_at:'2026-11-10T12:00:00+09:00'});
  await expect(chip).toHaveText(/^오늘/);
  // 기간: 끝나는 날이 앞서면 저장하지 않고 칸을 연다
  await chip.click();
  await panel.locator('[data-wdd-mode="range"]').click();
  await panel.locator('[data-wdd-field="day"]').fill('2026-11-10');
  await panel.locator('[data-wdd-field="end_day"]').fill('2026-11-08');
  await page.locator('#wdInboxText').fill('기간 기록');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('끝나는 날은 시작일과 같거나 뒤여야 해요.');
  expect(await page.evaluate(()=>window.__updatePosts.length)).toBe(posts.length);
  await panel.locator('[data-wdd-field="end_day"]').fill('2026-11-12');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('저장했습니다.');
  expect((await page.evaluate(()=>window.__updatePosts)).at(-1)).toMatchObject({occurred_at:'2026-11-10T12:00:00+09:00',end_day:'2026-11-12'});
});

test('빈칸·공백만 있으면 저장하지 않고, 저장 실패 시 입력 내용을 지우지 않는다',async({page})=>{
  await openRail(page);
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('내용을 입력해 주세요.');
  await page.locator('#wdInboxText').fill('   \n  ');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('내용을 입력해 주세요.');
  expect(await page.evaluate(()=>window.__updatePosts.length)).toBe(0);
  await expect(page.locator('#wdUpdates .wd-log-row')).toHaveCount(1);
  await page.evaluate(()=>{window.__failUpdateSave=true});
  await page.locator('#wdInboxText').fill('저장 실패 시험');
  await page.locator('#wdInboxSave').click();
  await expect(page.locator('#wdInboxState')).toHaveText('기록 저장 실패');
  await expect(page.locator('#wdInboxText')).toHaveValue('저장 실패 시험');
  await expect(page.locator('#wdUpdates .wd-log-row')).toHaveCount(1);
});

test('이미 저장된 요약·메모는 유지하고 팀 AI 초안 버튼은 없다',async({page})=>{
  await openRail(page);
  await expect(page.locator('#wdMonthSummary')).toBeHidden();
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  await expect(page.locator('#wdMonthSummary')).toHaveText('9월 정책교섭과 인력대응 진행 중');
  await expect(page.locator('#wdYearSummary')).toHaveText('산별전환과 안전인력 사업 추진');
  await expect(page.locator('#wdItems')).toContainText('최근 교섭');
  await expect(page.locator('#wdItems')).toContainText('정책교섭 자료 취합 중');
  await expect(page.locator('#wdItems button')).toHaveCount(1);
  await expect(page.locator('#wdItems button')).toHaveText('삭제');
  await expect(page.locator('#wdRecent textarea,#wdRecent input')).toHaveCount(0);
  await expect(page.locator('#wdMore #warGenerate,#wdMore #warTimeline')).toHaveCount(0);
  await expect(page.locator('#wdMore #warReports')).toBeVisible();
  await expect(page.locator('#wdMore #warReports .war-report')).toHaveCount(1);
  expect(await page.evaluate(()=>window.__teamAiCalls)).toBe(0);
  await page.locator('#wdMore [data-wd-tab="basic"]').click();
  await expect(page.locator('#wdMore #wdBasicView')).toBeVisible();
  await expect(page.locator('#wdMonthSummary')).toBeHidden();
  await page.locator('#wdMore [data-wd-tab="aff"]').click();
  await expect(page.locator('#wdMore #wdAffChips')).toContainText('궤도협의회');
});

test('기존 주간보고는 AI 없이 열고 수정하며 타임라인 수동 입력을 유지한다',async({page})=>{
  await openRail(page);
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  await page.locator('#warReports [data-war-detail="report-1"]').click();
  await expect(page.locator('#warDraftModal')).toBeVisible();
  await expect(page.locator('#warSummary')).toHaveValue('E2E 주간보고');
  await page.locator('#warSummary').fill('수정한 E2E 주간보고');
  await page.locator('#warSaveDraft').click();
  await expect(page.locator('#warReports')).toContainText('수정한 E2E 주간보고');
  const patches=await page.evaluate(()=>window.__reportPatches);
  expect(patches).toHaveLength(1);
  expect(patches[0].id).toBe('report-1');
  expect(patches[0].body).not.toHaveProperty('ai_draft');
  expect(await page.evaluate(()=>window.__teamAiCalls)).toBe(0);
  await expect(page.locator('#warDraftModal')).toBeHidden();
  await page.locator('#wdTime > summary').click();
  await expect(page.locator('#wdAddTime')).toBeVisible();
});

test('편집 권한이 없으면 입력칸과 저장 버튼이 보이지 않고 저장 요청도 없다',async({page})=>{
  await openAssigned(page,'?role=viewer');
  await page.evaluate(()=>{const b=document.createElement('button');b.id='openRailE2E';b.dataset.psWorkplaceOrg='org-rail';document.body.appendChild(b)});
  await page.locator('#openRailE2E').click();
  await expect(page.locator('#wdModal')).toBeVisible();
  await expect(page.locator('#wdUpdates')).toContainText('지난주 지부장 통화');
  await expect(page.locator('#wdInbox')).toBeHidden();
  await expect(page.locator('#wdInboxSave')).toBeHidden();
  await page.locator('#wdInboxSave').evaluate(b=>b.click());
  expect(await page.evaluate(()=>window.__updatePosts.length)).toBe(0);
});

// TRASH-조직기록 ②(이슈 #3636): 조직 기록·메모 [삭제]는 묻지 않고 휴지통으로(서버 삭제 가로채기) + '…휴지통으로 옮겼어요 · [되돌리기]'(K1: 되돌리기가 있으면 확인 없음).
const undoLine=page=>page.locator('[data-undo-notice]');
test('기록 [삭제]는 묻지 않고 그 항목만 휴지통으로 옮기고, [되돌리기]로 원래 자리에 돌아온다',async({page})=>{
  await openRail(page);
  await page.locator('#wdInboxText').fill('삭제할 기록');
  await page.locator('#wdInboxSave').click();
  const rows=page.locator('#wdUpdates .wd-log-row');
  await expect(rows).toHaveCount(2);
  // ORG-기록수정삭제: [삭제] sits in the record's ⋯ (no separate red button).
  await expect(rows.nth(0).getByRole('button',{name:'기록 삭제'})).toHaveCount(0);
  await deleteRecord(page,rows.nth(0));
  await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('기록을 휴지통으로 옮겼어요.');
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(rows).toHaveCount(1);
  await expect(rows.nth(0).locator('p')).toHaveText('지난주 지부장 통화: 인력 요구안 확정');
  await expect.poll(()=>page.evaluate(()=>window.__deletes.length)).toBe(1); // 요청 3885: 서버 요청은 화면보다 늦게 도착
  const deletes=await page.evaluate(()=>window.__deletes);
  expect(deletes).toEqual([{path:'/rest/v1/app_suborganization_updates?id=eq.up-2&organization_id=eq.org-rail',prefer:'return=minimal'}]);
  await undoLine(page).getByRole('button',{name:'되돌리기'}).click();
  await expect(rows).toHaveCount(2);
  await expect(rows.filter({hasText:'삭제할 기록'})).toHaveCount(1);
  await expect.poll(()=>page.evaluate(()=>window.__recRestores)).toEqual(['up-2']);
});

test('예전 메모는 읽기 전용이고 [삭제]는 묻지 않고 휴지통으로 옮긴다',async({page})=>{
  await openRail(page);
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  const memo=page.locator('#wdItems .wd-row');
  await expect(memo).toHaveCount(1);
  await memo.getByRole('button',{name:'메모 삭제'}).click();
  await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('메모를 휴지통으로 옮겼어요.');
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(page.locator('#wdItems [data-wait-empty]')).toHaveText('없음');
  await expect.poll(()=>page.evaluate(()=>window.__deletes.length)).toBe(1); // 요청 3885
  const deletes=await page.evaluate(()=>window.__deletes);
  expect(deletes).toEqual([{path:'/rest/v1/app_suborganization_status_items?id=eq.memo-1&organization_id=eq.org-rail',prefer:'return=minimal'}]);
  await expect(page.locator('#wdMonthSummary')).toHaveText('9월 정책교섭과 인력대응 진행 중');
  await expect(page.locator('#wdYearSummary')).toHaveText('산별전환과 안전인력 사업 추진');
  await expect(page.locator('#wdMonthSummary button,#wdYearSummary button')).toHaveCount(0);
});

test('삭제 요청이 실패하거나 휴지통에서 확인하지 못하면 항목이 다시 보이고 안내하고, 휴지통 준비 전에는 요청을 보내지 않는다',async({page})=>{
  await openRail(page);
  const row=page.locator('#wdUpdates .wd-log-row');
  const del=row.getByRole('button',{name:'기록 메뉴'});
  await page.evaluate(()=>{window.__failDelete=true});
  await deleteRecord(page,row);
  // 요청 3885(UI-바로반영): 줄은 곧바로 빠졌다가 서버가 거절하면 다시 나타나고 '저장하지 못했어요 [다시 시도]'(공용 quick-act.js).
  await expect(page.getByText('저장하지 못했어요')).toBeVisible();
  await expect(row).toHaveCount(1);
  await expect(del).toBeEnabled();
  await page.evaluate(()=>{window.__failDelete=false;window.__deleteNoRows=true});
  await deleteRecord(page,row);
  await expect(page.locator('#toast')).toHaveText('삭제 요청은 보냈지만 휴지통에서 확인하지 못했어요. 보관 창의 휴지통을 확인해 주세요.');
  await expect(row).toHaveCount(1);
  await expect(row.locator('p')).toHaveText('지난주 지부장 통화: 인력 요구안 확정');
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  await page.locator('#wdItems').getByRole('button',{name:'메모 삭제'}).click();
  await expect(page.locator('#toast')).toHaveText('삭제 요청은 보냈지만 휴지통에서 확인하지 못했어요. 보관 창의 휴지통을 확인해 주세요.');
  await expect(page.locator('#wdItems .wd-row')).toHaveCount(1);
  expect(await page.evaluate(()=>window.__deletes.length)).toBe(3);
  // 서버에 조직 기록 휴지통이 아직 없으면(DB 적용 전) 영구 삭제가 되지 않게 요청을 보내지 않는다.
  await page.evaluate(()=>{window.__deleteNoRows=false;window.__trashMissing=true});
  await page.locator('#wdItems').getByRole('button',{name:'메모 삭제'}).click();
  await expect(page.locator('#toast')).toHaveText('조직 기록 휴지통은 준비 중입니다. 준비가 끝나기 전에는 삭제할 수 없어요.');
  expect(await page.evaluate(()=>window.__deletes.length)).toBe(3);
  await expect(page.locator('#wdItems .wd-row')).toHaveCount(1);
});

test('편집 권한이 없으면 기록·메모 삭제 버튼이 없고 삭제 요청도 보내지 않는다',async({page})=>{
  await openAssigned(page,'?role=viewer');
  await page.evaluate(()=>{const b=document.createElement('button');b.id='openRailE2E';b.dataset.psWorkplaceOrg='org-rail';document.body.appendChild(b)});
  await page.locator('#openRailE2E').click();
  await expect(page.locator('#wdUpdates')).toContainText('지난주 지부장 통화');
  await page.locator('#wdMore [data-wd-tab="recent"]').click();
  await expect(page.locator('#wdItems')).toContainText('최근 교섭');
  await expect(page.locator('#wdUpdates button,#wdItems button')).toHaveCount(0);
  await expect(page.locator('[data-wd-up-del],[data-wd-up-menu],[data-wd-memo-del]')).toHaveCount(0);
  let dialogs=0;
  page.on('dialog',d=>{dialogs++;d.accept()});
  // Forge the real delete controls so both module-scoped handlers must reject the viewer.
  await page.evaluate(()=>{
    for(const [key,id] of [['wdUpDel','up-old'],['wdMemoDel','memo-1']]){
      const button=document.createElement('button');button.id='forged-'+key;
      button.dataset[key]=id;button.textContent='위조 삭제';document.querySelector('#wdModal .wd-card').appendChild(button);
    }
  });
  await page.locator('#forged-wdUpDel').click();
  await page.locator('#forged-wdMemoDel').click();
  expect(dialogs).toBe(0);
  await expect(page.locator('.kptu-ask')).toHaveCount(0);
  await expect(page.locator('[data-undo-notice]')).toHaveCount(0);
  expect(await page.evaluate(()=>window.__deletes.length)).toBe(0);
  await expect(page.locator('#wdUpdates .wd-log-row')).toHaveCount(1);
  await expect(page.locator('#wdItems .wd-row')).toHaveCount(1);
});

test('기본정보는 읽기전용으로 시작하고 수정 버튼을 눌러야 입력 폼이 열린다',async({page})=>{
  await openAssigned(page);
  await page.locator('[data-so-org="org-rail"]').click();
  await page.locator('#wdMore [data-wd-tab="basic"]').click();
  await expect(page.locator('#wdBasicView')).toBeVisible();
  await expect(page.locator('#wdBasicForm')).toBeHidden();
  await expect(page.locator('#wdBasicView')).toContainText('김철도');
  await expect(page.locator('#wdBasicView')).toContainText('12,000명');
  await page.locator('#wdEditBasic').click();
  await expect(page.locator('#wdBasicView')).toBeHidden();
  await expect(page.locator('#wdBasicForm')).toBeVisible();
  await expect(page.locator('#wdName')).toHaveValue('전국철도노동조합');
  await page.locator('#wdCancelBasic').click();
  await expect(page.locator('#wdBasicView')).toBeVisible();
  await expect(page.locator('#wdBasicForm')).toBeHidden();
});

test('일반 상세에서 조직 삭제 실행 경로가 제거되고 데이터 삭제는 수행하지 않는다',async()=>{
  const detail=readFileSync('app/workplace-detail.js','utf8');
  expect(detail).not.toContain('id="wdDeleteOrg"');
  expect(detail).not.toContain('function wdDeleteOrg');
  expect(detail).not.toContain("addEventListener('click',wdDeleteOrg)");
  expect(detail).toContain('id="wdInboxSave"');
  expect(detail).toContain('id="wdBasicView"');
});

test('viewer에게 담당조직 추가 컨트롤이 노출되거나 탭되지 않는다',async({page})=>{
  await openAssigned(page,'?role=viewer');
  // UI-조직추가숨김: the add button is not drawn for anyone, so a viewer has nothing to see or Tab to.
  await expect(page.locator('#soAddOrg,#soAddOrgLink')).toHaveCount(0);
  await expect(page.locator('.so-card')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await expect(page.locator('#soAddOrg,#soAddOrgLink')).toHaveCount(0);
});

test('360 390 412 430px에서 담당조직 목록과 상세가 가로 넘침 없이 표시된다',async({page})=>{
  for(const width of [360,390,412,430]){
    await page.setViewportSize({width,height:844});
    await openAssigned(page);
    let overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow,`list overflow at ${width}px`).toBeLessThanOrEqual(1);
    await page.locator('[data-so-org="org-rail"]').click();
    await expect(page.locator('#wdModal')).toBeVisible();
    overflow=await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth);
    expect(overflow,`detail overflow at ${width}px`).toBeLessThanOrEqual(1);
    const card=await page.locator('#wdModal .wd-card').evaluate(el=>el.getBoundingClientRect().width);
    expect(card,`detail width at ${width}px`).toBeLessThanOrEqual(width);
  }
});

// TASK-조직순서: the list and both event checks use the shared order, with a thin line between groups.
const ORDERED=['전국철도노동조합','|','서울교통공사노동조합','부산지하철노동조합','대구교통공사노동조합','인천교통공사노동조합','|','서해선지부','신분당선지부','지티엑스에이운영지부','공항철도지부','|','메트로9호선노동조합','서울교통공사9호선지부','김포도시철도지부','용인경전철지부','|'];
// 공용 고르기 창(area-org-picker.js) 안 담당조직 순서, 묶음 사이 '|'.
const pickerSequence=page=>page.locator(SHEET).evaluate(sheet=>[...sheet.querySelectorAll('.aop-list > .aop-group')].flatMap((g,i)=>[...(i?['|']:[]),...[...g.querySelectorAll('.aop-org-items .home-choice-name')].map(el=>el.textContent.trim())]));
const sequence=(page,selector,item)=>page.locator(selector).evaluate((box,item)=>[...box.querySelectorAll(':scope>.so-org-group')].flatMap((g,i)=>[...(i?['|']:[]),...[...g.querySelectorAll(item)].map(el=>el.firstChild?.textContent?.trim())]),item);

test('담당조직 목록은 정한 13개 순서와 묶음 구분선, 그 밖은 가나다순으로 표시한다',async({page})=>{
  for(const width of [412,1280]){
    await page.setViewportSize({width,height:900});
    await openAssigned(page,'?orgs=order');
    expect(await sequence(page,'#soOrganizationList','h4')).toEqual([...ORDERED,'국민연금지부','한국소비자원지부','|','궤도협의회']); // MULTI-다른담당자맞춤 ①: 제외한 조직(궤도협의회)은 맨 아래 '제외한 조직' 묶음
    await expect(page.locator('#soOrganizationList .kptu-list-row')).toHaveCount(16);await expect(page.locator('#soOrgCount')).toHaveCount(0);
    await expect(page.locator('#soOrganizationList>.so-org-group')).toHaveCount(6);
    const groups=await page.locator('#soOrganizationList').evaluate(box=>({gap:getComputedStyle(box).gap,borders:[...box.querySelectorAll('.so-group-card')].map(g=>getComputedStyle(g).borderTopWidth)}));
    expect(groups.gap).toBe('12px');expect(groups.borders).toEqual(Array(6).fill('1px'));
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),`list overflow at ${width}px`).toBeLessThanOrEqual(1);
    await page.locator('[data-so-org="ord-5"]').focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('#wdModal')).toBeVisible();
  }
});

test('일정 등록의 담당조직 체크는 같은 순서·구분선이고 궤도협의회는 고를 수 없다',async({page})=>{
  for(const width of [412,1280]){
    await page.setViewportSize({width,height:900});
    await openAssigned(page,'?orgs=order');
    await page.evaluate(()=>{const m=document.querySelector('#eventModal');m.classList.remove('hidden')});
    // S52-01 ③b: '관련 담당조직'은 한 줄 + 공용 고르기 창(묶음만 + 펼침). 창 안 순서·묶음은 그대로.
    await openPicker(page,'#soEventOrgChecks','org');
    expect(await pickerSequence(page)).toEqual([...ORDERED,'국민연금지부','한국소비자원지부']);
    await expect(page.locator(SHEET)).not.toContainText('궤도협의회');
    await expect(page.locator(SHEET+' .aop-group')).toHaveCount(5);
    await pressRow(page,'o:ord-12');await page.locator(SHEET+' [data-sheet-save]').click();await expect(page.locator(SHEET)).toBeHidden();
    expect(await chosenKeys(page,'#soEventOrgChecks')).toEqual(['o:ord-12']);
    expect(await page.evaluate(()=>window.__KPTU_SELECTED_EVENT_ORGS__())).toEqual(['ord-12']);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth-window.innerWidth),`checks overflow at ${width}px`).toBeLessThanOrEqual(1);
  }
});

test('Google 일정 수정은 내 담당조직만 표시하고 기존 숨은 연결을 보존한다',async({page})=>{
  await openAssigned(page,'?orgs=order');
  await page.evaluate(()=>{document.querySelector('#ciGoogleModal').classList.remove('hidden');window.__KPTU_EDIT_GOOGLE_ORGS__(['ord-other'])});
  const box='#soGoogleEditOrgChecks';
  await expect(page.locator(box+' [data-aop-line="org"]')).toBeVisible();await expect(page.locator(box+' [data-aop-chip]')).toHaveCount(0);
  await openPicker(page,box,'org');
  expect(await pickerSequence(page)).toEqual([...ORDERED,'국민연금지부','한국소비자원지부']);
  await expect(page.locator(SHEET)).not.toContainText('가나다 다른 담당');
  await page.locator(SHEET+' [data-sheet-close]').click();await expect(page.locator(SHEET)).toBeHidden();
  expect(await page.evaluate(()=>window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__())).toEqual(['ord-other']);
});

// TASK-조직상세: the organization detail shows the Google tasks linked to it and links more from there.
test('담당조직 상세는 연결된 할 일을 보여 주고 이 조직으로 할 일 추가·기존 할 일 연결을 연다',async({page})=>{
  await openRail(page);
  await expect(page.locator('#wdTasks h3')).toHaveText('할 일 2');
  await expect(page.locator('#wdTaskBody [data-google-task]')).toHaveCount(2);
  expect(await page.evaluate(()=>window.__gtCalls)).toEqual([{action:'mount',target:{organization_id:'org-rail'},boxId:'wdTaskBody'}]);
  await page.locator('#wdTaskAdd').click();
  await page.locator('#wdTaskLink').click();
  expect((await page.evaluate(()=>window.__gtCalls)).slice(1)).toEqual([
    {action:'editor',task:null,opts:{links:[{organization_id:'org-rail'}]}},
    {action:'picker',target:{organization_id:'org-rail'}}
  ]);
  // Closing empties the box, so a closed detail is not refreshed; opening again mounts a fresh box.
  await page.locator('[data-wd-close="wdModal"]').click();
  await expect(page.locator('#wdTaskBody')).toBeEmpty();
  await expect(page.locator('#wdTasks [data-wd-task-count]')).toBeHidden();
  await page.locator('[data-so-org="org-rail"]').click();
  await expect(page.locator('#wdTaskBody [data-google-task]')).toHaveCount(2);
  expect((await page.evaluate(()=>window.__gtCalls)).filter(x=>x.action==='mount')).toHaveLength(2);
});

test('담당조직 상세의 할 일 칸은 편집 권한이 없으면 추가·연결 버튼이 없고, 기능을 못 불러오면 안내한다',async({page})=>{
  await openAssigned(page,'?role=viewer');
  await page.evaluate(()=>{const b=document.createElement('button');b.id='openRailE2E';b.dataset.psWorkplaceOrg='org-rail';document.body.appendChild(b)});
  await page.locator('#openRailE2E').click();
  await expect(page.locator('#wdTaskBody [data-google-task]')).toHaveCount(2);
  await expect(page.locator('#wdTaskAdd')).toBeHidden();
  await expect(page.locator('#wdTaskLink')).toBeHidden();
  await page.locator('#wdTaskAdd').evaluate(b=>b.click());
  expect((await page.evaluate(()=>window.__gtCalls)).filter(x=>x.action!=='mount')).toEqual([]);
  await page.route('**/app/google-tasks.js*',route=>route.abort());
  await openAssigned(page,'?gtasks=none');
  await page.locator('[data-so-org="org-rail"]').click();
  await expect(page.locator('#wdTaskBody')).toHaveText('Google 할 일 기능을 불러오지 못했어요.');
});
