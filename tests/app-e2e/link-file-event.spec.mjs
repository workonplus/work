// LINK-서로연결 둘째 화면 묶음 B(요청 #4325, 설계 highlight-note-link.md 9-2·9-3): 업무 자료 파일·일정의 '연결' 줄. 서버·일정은 모두 가상.
import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,linksOf,pick,N1,N2,D1} from './helpers/record-links-fixture.mjs';

const E1='evgasang0001';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const day=new Date(Date.parse(PAGE_NOW)+3*86400000).toISOString().slice(0,10);
const md=`${Number(day.slice(5,7))}.${Number(day.slice(8,10))}`;
const event={id:E1,calendarId:'primary',title:'가상 준비 모임',start:`${day}T10:00:00+09:00`,end:`${day}T11:00:00+09:00`,allDay:false,recurring:false,files:[]};
const record=page=>page.locator('#kptuRecordSheet');
const modal=page=>page.locator('#ciGoogleModal');

for(const width of [412,1280]){
  test(`업무 자료 파일 창의 연결 줄: 이은 노트가 보이고 [연결하기]로 일정을 잇는다 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{events:[event],links:[{note_id:N1,document_id:D1}]});
    await openNotes(page);await openNote(page,N1);
    await linksOf(page).locator('.link-row',{hasText:'가상 초안 파일'}).locator('[data-link-go]').click();
    await expect(record(page)).toBeVisible();
    const box=record(page).locator('[data-record-sheet-links]');
    await expect(box.locator('.link-row')).toContainText('가상 첫 노트');
    await pick(page,box.locator('[data-link-add]'),'event',[`event:${E1}`]);
    await expect(box.locator('.link-row',{hasText:`${md} 가상 준비 모임`})).toBeVisible();
    expect(db.ties[0]).toMatchObject({a:['document',D1],b:['event',E1]});
    expect(errors).toEqual([]);
  });

  test(`노트의 일정 줄: 제목은 Google에서, 누르면 일정 창(연결 줄 있음), 뒤로 = 노트. 못 읽는 일정은 회색 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,{events:[event],ties:[{a:['note',N1],b:['event',E1]},{a:['note',N1],b:['event','evjiwojin0001']}]});
    await openNotes(page);await openNote(page,N1);
    const gone=linksOf(page).locator('.link-row',{hasText:'일정 (열 수 없음)'});
    await expect(gone).toHaveAttribute('data-link-state','closed');
    await expect(gone.locator('[data-link-go]')).toHaveCount(0);
    await linksOf(page).locator('.link-row',{hasText:`${md} 가상 준비 모임`}).locator('[data-link-go]').click();
    await expect(modal(page)).toBeVisible();
    await expect(modal(page).locator('#ciGoogleTitle')).toHaveValue('가상 준비 모임');
    await expect(modal(page).locator('#ciGoogleLinks .link-row')).toContainText('가상 첫 노트');
    // 일정 창에서도 잇기. 일정끼리는 고를 수 없다.
    await modal(page).locator('#ciGoogleLinks [data-link-add]').click();
    await expect(page.locator('#linkPickSheet [data-link-chip="note"]')).toBeVisible();
    await expect(page.locator('#linkPickSheet [data-link-chip="event"]')).toHaveCount(0);
    await page.goBack();
    await expect(page.locator('#linkPickSheet')).toBeHidden();
    await page.goBack();
    await expect(modal(page)).toBeHidden();
    await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });

  test(`일정 창에서 노트 줄을 누르면 창을 닫고 노트로. 수정 중이면 열지 않는다 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,{events:[event],ties:[{a:['event',E1],b:['note',N2]}]});
    await page.evaluate(()=>window.KPTURouter.go('calendar'));
    await page.evaluate(()=>window.__KPTU_CALENDAR_INTERACTIONS_READY__||window.KPTUViewLoader?.load?.('calendar'));
    await page.waitForFunction(()=>!!window.KPTUCalendarEvents);
    await page.evaluate(id=>window.KPTUCalendarEvents.open(id,'primary'),E1);
    const row=modal(page).locator('#ciGoogleLinks .link-row [data-link-go]');
    await expect(row).toContainText('가상 둘째 노트');
    await modal(page).locator('#ciGoogleTitle').fill('바꾼 제목');
    await row.click();
    await expect(modal(page).locator('#ciGoogleStatus')).toContainText('먼저 저장해 주세요');
    await expect(modal(page)).toBeVisible();
    await modal(page).locator('#ciGoogleTitle').fill('가상 준비 모임');
    await row.click();
    await expect(modal(page)).toBeHidden();
    await onNote(page,'가상 둘째 노트');
    expect(errors).toEqual([]);
  });
}
