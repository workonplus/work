// LINK-서로연결(요청 #4325, 설계 highlight-note-link.md 14절): 저장한 글을 끝점으로 — 글 아래 '연결' 줄, 고르기 창 '저장한 글' 칩, 노트 ↔ 저장한 글 오가기.
// 서버는 모두 가상(helpers/record-links-fixture.mjs). 이름은 지어낸 것.
import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,linksOf,pick,sheet,reading,U,N1,N2} from './helpers/record-links-fixture.mjs';

const A=U(8,601),B=U(8,602);
const view=page=>page.locator('#readingView');
const box=page=>view(page).locator('[data-rd-links]');
const row=(host,text)=>host.locator('.link-row',{hasText:text});
async function openReading(page,id,title){
  await page.evaluate(()=>window.KPTUViewLoader.load('reading'));await page.evaluate(()=>window.KPTURouter.go('reading'));
  await page.waitForFunction(()=>!!window.KPTUReading?.open);await page.evaluate(x=>window.KPTUReading.open(x),id);
  await expect(view(page).locator('[data-rd-prose]')).toContainText(`${title} 첫 문단`);
}
const items=()=>[reading(A,'가상 글 하나'),reading(B,'가상 글 둘')];

for(const width of [412,1280]){
  test(`저장한 글 아래 연결 줄: 이은 노트가 보이고, 노트를 더 잇고, 줄을 누르면 그 노트·뒤로 한 번이면 읽던 글 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{readings:items(),ties:[{a:['reading',A],b:['note',N1]}]});
    await page.evaluate(()=>window.KPTUViewLoader.load('basket')); // 노트 화면 묶음을 먼저 받는다(받는 시간이 아래 '보임' 기다림에 섞이지 않게 — openNotes와 같은 까닭)
    await openReading(page,A,'가상 글 하나');
    await expect(box(page).locator('[data-link-count]')).toHaveText('1');
    await expect(row(box(page),'가상 첫 노트').locator('.link-kind')).toHaveText('노트');
    // 연결 줄은 메모 칸 위에 있다.
    expect(await view(page).evaluate(v=>!!(v.querySelector('[data-rd-links]').compareDocumentPosition(v.querySelector('[data-rd-memos]'))&Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    // 고르기 창: '저장한 글' 칩에 지금 글은 없고 다른 글만. 노트를 하나 더 잇는다.
    await box(page).locator('[data-link-add]').click();await expect(sheet(page)).toBeVisible();
    await sheet(page).locator('[data-link-chip="reading"]').click();
    await expect(sheet(page).locator(`[data-sheet-value="reading:${B}"]`)).toBeVisible();
    await expect(sheet(page).locator(`[data-sheet-value="reading:${A}"]`)).toHaveCount(0);
    await sheet(page).locator('[data-link-chip="note"]').click();
    await sheet(page).locator(`[data-sheet-value="note:${N2}"]`).click();
    await sheet(page).getByRole('button',{name:'연결하기'}).click();
    await expect(row(box(page),'가상 둘째 노트')).toBeVisible();
    expect(db.calls.filter(c=>c[0]==='add').at(-1)).toEqual(['add',{type:'reading',ref:A},{type:'note',ref:N2}]);
    await row(box(page),'가상 둘째 노트').locator('[data-link-go]').click();
    await onNote(page,'가상 둘째 노트');
    await page.goBack();
    await expect(view(page).locator('[data-rd-prose]')).toContainText('가상 글 하나 첫 문단');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
    expect(errors).toEqual([]);
  });

  test(`노트에서 저장한 글로: 고르기 창 '저장한 글' 칩으로 잇고, 꼬리표 '저장' 줄을 누르면 그 글·뒤로 한 번이면 노트 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{readings:items()});
    await openNotes(page);await openNote(page,N1);
    await pick(page,linksOf(page).locator('[data-link-add]'),'reading',[`reading:${B}`]);
    const line=row(linksOf(page),'가상 글 둘');
    await expect(line.locator('.link-kind')).toHaveText('저장');
    expect(db.ties[0]).toMatchObject({a:['note',N1],b:['reading',B]});
    await line.locator('[data-link-go]').click();
    await expect(view(page).locator('[data-rd-prose]')).toContainText('가상 글 둘 첫 문단');
    // 반대쪽에서도 같은 연결이 보인다.
    await expect(row(box(page),'가상 첫 노트')).toBeVisible();
    await page.goBack();
    await onNote(page,'가상 첫 노트');
    // 지워진(없는) 글의 줄은 누르면 말로 알리고 노트에 그대로 있다.
    expect(errors).toEqual([]);
  });

  test(`서버가 아직 저장한 글을 잇지 못하면 연결 칸이 없다(실패 줄 아님), 글·메모 칸은 그대로 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,{readings:items(),lateReading:true});
    await openReading(page,A,'가상 글 하나');
    await expect(view(page).locator('[data-rd-memos]')).toBeVisible();
    await expect(box(page)).toBeHidden();
    await expect(view(page).locator('[data-link-fail]:visible')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
