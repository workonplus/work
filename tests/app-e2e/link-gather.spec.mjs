// LINK-서로연결 2단계(요청 #4325, 설계 highlight-note-link.md 5-1·15절): 연결 모아 보기 — 종류별 묶음, 한 다리 건너, 줄 누르기·뒤로, 운영자 작업공간에만.
// 서버는 모두 가상(helpers/record-links-fixture.mjs). 이름은 지어낸 것.
import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {linkFixture,openNotes,openNote,onNote,linksOf,sheet,reading,highlight,U,N1,N2,R1,UP,D1,H1} from './helpers/record-links-fixture.mjs';

const B=U(8,602);
const record=page=>page.locator('#kptuRecordSheet');
const gather=page=>record(page).locator('[data-record-sheet-gather]');
const row=(host,text)=>host.locator('.link-row',{hasText:text});
// 노트 하나에: 밑줄(둘째 노트에 그은 것)·조직 기록·저장한 글(새 연결 표) + 업무 자료(기존 연결 표). 한 다리 건너: 조직 기록 ↔ 둘째 노트, 저장한 글 ↔ 사업 보고.
const seed=()=>({readings:[reading(B,'가상 글 둘')],highlights:[highlight(H1,{source_id:N2,source_title:'가상 둘째 노트',quote:'가상 밑줄 글'})],links:[{note_id:N1,document_id:D1}],
  ties:[{a:['note',N1],b:['highlight',H1]},{a:['note',N1],b:['org_record',UP]},{a:['note',N1],b:['reading',B]},{a:['org_record',UP],b:['note',N2]},{a:['reading',B],b:['meeting',R1]},{a:['reading',B],b:['org_record',UP]}]});

for(const width of [412,1280]){
  test(`모아 보기: 종류별 묶음과 개수, 접힌 '한 다리 건너', 줄을 누르면 그 기록·뒤로 한 번이면 모아 보기 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,seed());
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('4');
    const open=linksOf(page).locator('[data-link-gather]');
    await expect(open).toBeVisible();await expect(open).toHaveText('모아 보기');
    await open.click();
    await expect(record(page)).toBeVisible();
    await expect(record(page).locator('[data-record-sheet-title]')).toHaveText('연결 모아 보기');
    const g=gather(page);
    await expect(g.locator('.lg-more [data-lg-more]')).toContainText('한 다리 건너');
    // 바로 이어진 것: 정한 차례(밑줄 → 조직 기록 → 파일 → 저장한 글), 묶음마다 개수.
    expect(await g.locator(':scope > [data-lg-group]').evaluateAll(list=>list.map(x=>x.dataset.lgGroup))).toEqual(['highlight','org_record','document','reading']);
    await expect(g.locator(':scope > [data-lg-group="highlight"] .lg-head')).toContainText('밑줄');
    await expect(g.locator(':scope > [data-lg-group="highlight"] .lg-head .link-count')).toHaveText('1');
    await expect(row(g.locator(':scope > [data-lg-group="highlight"]'),'가상 밑줄 글').locator('.link-sub')).toHaveText('가상 둘째 노트'); // 밑줄이 달린 기록
    await expect(g.locator(':scope > [data-lg-group="reading"] .lg-head')).toContainText('저장한 글');
    await expect(row(g.locator(':scope > [data-lg-group="document"]'),'가상 초안 파일')).toBeVisible();
    // 한 다리 건너: 접혀 있고 개수 2(둘째 노트·사업 보고 — 나 자신과 바로 이어진 조직 기록은 빠진다).
    const more=g.locator('[data-lg-more]');
    await expect(more).toHaveAttribute('aria-expanded','false');
    await expect(more.locator('.link-count')).toHaveText('2');
    await expect(g.locator('[data-lg-far]')).toBeHidden();
    await more.click();
    await expect(g.locator('[data-lg-far]')).toBeVisible();
    expect(await g.locator('[data-lg-far] [data-lg-group]').evaluateAll(list=>list.map(x=>x.dataset.lgGroup))).toEqual(['note','meeting']);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
    // 줄 → 그 노트, 뒤로 한 번 = 읽던 노트 위의 모아 보기.
    await row(g.locator('[data-lg-far]'),'가상 둘째 노트').locator('[data-lg-go]').click();
    await onNote(page,'가상 둘째 노트');await expect(record(page)).toBeHidden();
    await page.goBack();
    await onNote(page,'가상 첫 노트');
    await expect(record(page).locator('[data-record-sheet-title]')).toHaveText('연결 모아 보기');
    await expect(row(gather(page),'가상 밑줄 글')).toBeVisible();
    // 닫으면 노트 그대로.
    await record(page).locator('[data-record-sheet-close]').click();
    await expect(record(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });

  test(`운영자가 아닌 계정: 모아 보기 단추·저장한 글 칩·저장한 글의 연결 칸이 없다, 다른 연결 줄은 그대로 (${width})`,async({page})=>{
    asUser(page); // 시험 계정은 기본이 전체 기능이라, 없는 계정은 따로 밝힌다
    const {errors}=await linkFixture(page,width,{...seed(),features:[]});
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('4');
    await expect(linksOf(page).locator('[data-link-gather]')).toBeHidden();
    await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).locator('[data-link-chip="note"]')).toBeVisible();
    await expect(sheet(page).locator('[data-link-chip="reading"]')).toHaveCount(0);
    await page.keyboard.press('Escape');await expect(sheet(page)).toBeHidden();
    await page.evaluate(()=>window.KPTUViewLoader.load('reading'));await page.evaluate(()=>window.KPTURouter.go('reading'));
    await page.waitForFunction(()=>!!window.KPTUReading?.open);await page.evaluate(x=>window.KPTUReading.open(x),B);
    await expect(page.locator('#readingView [data-rd-prose]')).toContainText('가상 글 둘 첫 문단');
    await expect(page.locator('#readingView [data-rd-memos]')).toBeVisible();
    await expect(page.locator('#readingView [data-rd-links]')).toBeHidden();
    expect(errors).toEqual([]);
  });
}
