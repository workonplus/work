// 요청 5180: 텔레그램 봇 [열기]로 폰 앱에 들어온 기록 하나의 주소. 앱(MainActivity.openInPlace)이 KPTUAppNav.open(질의)를 부르면
// 화면을 다시 불러오지 않고 그 기록을 열고, 쓰던 글이 있으면 먼저 묻는다. 앱은 흉내(사용자 에이전트만), 이름은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,detailOf,O,N1,N2,R1} from './helpers/record-links-fixture.mjs';
import {pressNamesAndSave} from './helpers/area-org-picker.mjs';
const ANDROID='Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.65';
test.use({userAgent:ANDROID,viewport:{width:412,height:860}});
test.setTimeout(90000);
const press=(page,query)=>page.evaluate(q=>window.KPTUAppNav.open(q),query);
const ask=page=>page.locator('.kptu-ask');
const current=page=>page.evaluate(()=>window.KPTURouter.current);
async function boot(page,options={}){
  const f=await linkFixture(page,412,options);
  await page.waitForFunction(()=>typeof window.KPTUAppNav?.open==='function');
  await page.evaluate(()=>{window.__samePage=true});
  return f;
}
const same=page=>page.evaluate(()=>window.__samePage===true);

test('다른 화면을 보다가: 그 노트가 열리고 뒤로 한 번이면 보던 화면',async({page})=>{
  const f=await boot(page);
  expect(await press(page,'?view=calendar')).toBe(true);await expect(page.locator('#calendarView')).toBeVisible();
  expect(await press(page,`?view=basket&note=${N2}`)).toBe(true);
  await onNote(page,'가상 둘째 노트');expect(await same(page)).toBe(true);
  await page.goBack();await expect(page.locator('#calendarView')).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('노트에 쓰던 입력이 있으면 먼저 묻는다: [취소]면 그대로, [삭제]면 그 노트',async({page})=>{
  const f=await boot(page);
  await openNotes(page);await openNote(page,N1);const d=detailOf(page);
  await d.locator('[data-note-more]').click();await page.locator('[data-basket-link-open]:visible').click();
  await d.locator('[data-manual-pick="organization"]').click();await pressNamesAndSave(page,'가상지부');
  const text=d.locator(`[data-manual-summary="organization:${O}"]`);await text.fill('가상 쓰던 요약');
  expect(await press(page,`?view=basket&note=${N2}`)).toBe(true);
  await expect(ask(page)).toContainText('작성 중인 연결 입력');await ask(page).getByRole('button',{name:'취소'}).click();
  await expect(ask(page)).toHaveCount(0);await expect(text).toHaveValue('가상 쓰던 요약');
  // 보던 그 노트의 주소면 아무것도 바꾸지 않는다.
  expect(await press(page,`?view=basket&note=${N1}`)).toBe(true);
  await page.waitForTimeout(500);await expect(ask(page)).toHaveCount(0);await expect(text).toHaveValue('가상 쓰던 요약');
  expect(await press(page,`?view=basket&note=${N2}`)).toBe(true);
  await ask(page).getByRole('button',{name:'삭제'}).click();await onNote(page,'가상 둘째 노트');
  expect(await same(page)).toBe(true);expect(f.errors).toEqual([]);
});

test('조직·사업 보고·업무 자료 폴더·일정 날짜도 다시 불러오지 않고 그 자리, 없는 노트는 말로 알린다',async({page})=>{
  const f=await boot(page);
  expect(await press(page,`?view=team&org=${O}`)).toBe(true);
  await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText('가상지부');
  expect(await press(page,`?view=meetings&meeting=${R1}`)).toBe(true);
  await expect(page.locator('#meetingRoundDetailModal')).toHaveAttribute('data-meeting-id',R1);await expect(page.locator('#meetingRoundDetailModal')).toBeVisible();
  expect(await press(page,'?view=library&folder=00000000-0000-4000-8000-0000000000ff')).toBe(true);
  await expect.poll(()=>current(page)).toBe('library');
  expect(await press(page,'?view=calendar&date=2026-11-20')).toBe(true);
  await expect.poll(()=>current(page)).toBe('calendar');
  expect(await press(page,'?view=basket&note=00000000-0000-4000-8000-0000000000ff')).toBe(true);
  await expect(page.getByText('글을 찾을 수 없어요. 이미 삭제했거나 주소가 다를 수 있어요.').first()).toBeVisible();
  expect(await current(page)).toBe('calendar');
  expect(await same(page)).toBe(true);expect(f.errors).toEqual([]);
});
