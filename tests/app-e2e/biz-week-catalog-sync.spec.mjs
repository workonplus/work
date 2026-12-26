// 사업 관리 '이번 주 주간 보고' 1) 사업요약표가 다른 화면(주간 보고·사업영역 관리 창)에서 바뀐 사업영역·세부 과제 목록을 다시 읽는다.
// 원인: 표가 연결할 곳 목록을 한 번 읽어 기억해 두고(report-places-sheet.js) 공용 목록 변경 신호(kptu:project-catalog-updated)를 듣지 않아,
// 화면을 새로 고치기 전에는 새로 더한 세부 과제 줄·그 줄의 주간 보고 글이 사업 관리 표에 오지 않았다. 모든 이름·글은 합성 값.
import {test,expect} from '@playwright/test';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {installBusinessNowServer} from './helpers/business-now-server.mjs';

test.use({timezoneId:'Asia/Seoul'});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 화면 시계를 이때(2026-12-08 화 10:00 KST — 새 기록 방식이 시작된 주 뒤, app/record-window-model.mjs RECORD_ONE_FROM)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-12-08T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const seoul=d=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Seoul'}).format(d);
function monday(){const d=new Date(`${seoul(new Date(PAGE_NOW))}T00:00:00Z`),back=(d.getUTCDay()+6)%7;return new Date(d.getTime()-back*864e5).toISOString().slice(0,10)}
const NEW_TASK='합성 새 세부 과제';

for(const width of [1280,412])test(`${width}: 다른 화면에서 더한 세부 과제와 그 줄의 글이 새로 고침 없이 사업 관리 표에 보인다`,async({page})=>{
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const s=baseState();s.week=monday();
  await page.setViewportSize({width,height:900});await mockApp(page,s);
  await page.route(`${SB}/rest/v1/app_weekly_exec_requests**`,route=>route.fulfill({status:200,contentType:'application/json',body:'[]'}));
  const db=await installBusinessNowServer(page);
  await signIn(page,testOrigin+'/app/?view=reports');await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'));
  const box=page.locator('#meetingsView #bizWeekBox');
  await expect(box.locator('.biz-sum-table')).toBeVisible();
  await expect(box.locator('.biz-sum-table')).not.toContainText(NEW_TASK);
  // 주간 보고 쪽에서 세부 과제를 더하고 그 줄에 진행 글을 쓴다(같은 서버 자료).
  s.spaces.push({id:'child-a-new',workspace_id:s.workspace.id,owner_id:s.user.id,parent_id:'top-a',name:NEW_TASK,status:'active',sort_order:25,metadata:{},created_at:'2026-11-01T00:00:00Z',updated_at:'2026-12-04T00:00:00Z'});
  db.now.push({id:'bn-new',workspace_id:s.workspace.id,space_id:'child-a-new',week_start:s.week,body:'합성 진행 글',owner_text:'합성 담당',updated_at:'2026-12-04T01:00:00Z'});
  // 공용 목록이 다시 읽혀 바뀌면(주간 보고·사업영역 관리 창이 하는 일) 신호가 나가고, 표가 그 목록으로 다시 그려진다.
  await page.evaluate(()=>{const c=window.KPTURuntime.context.read();return window.KPTUProjectCatalog.load({workspaceId:c.workspace.id,userId:c.user.id,force:true})});
  const row=box.locator('.biz-sum-table tbody tr',{hasText:NEW_TASK});
  await expect(row).toContainText('합성 진행 글');
  await expect(row).toContainText('합성 담당');
  // 고치면 바뀐다(같은 칸 다시 읽기).
  db.now.find(r=>r.id==='bn-new').body='합성 고친 글';
  await page.evaluate(()=>window.dispatchEvent(new CustomEvent('kptu:business-now-changed',{detail:{week:'x'}})));
  await expect(row).toContainText('합성 고친 글');
  await expect(row).not.toContainText('합성 진행 글');
  // 새로 고침해도 유지.
  await page.reload();await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'));
  await expect(box.locator('.biz-sum-table tbody tr',{hasText:NEW_TASK})).toContainText('합성 고친 글');
  expect(errors).toEqual([]);
});
