import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,detailOf,linksOf,sheet,pick,U,O,N1,N2,NL,NM,NO,R1,R2,UP,D1,H1,FOLD,SB} from './helpers/record-links-fixture.mjs';
// LINK-서로연결 1단계 화면(요청 #4325, 설계 docs/design/highlight-note-link.md 3-2·3-3·3-5·4-0·4-3·11절): 공용 '연결' 줄.
const row=(box,key)=>box.locator(`[data-link-key="${key}"]`);

for(const width of [412,1280]){
  test(`노트↔노트: 잇기 → 양쪽에 보임 → 열고 뒤로 제자리 → 끊기와 되돌리기 (${width})`,async({page})=>{
    const f=await linkFixture(page,width),box=linksOf(page);
    await openNotes(page);await openNote(page,N1);
    await expect(box.locator('.link-head')).toContainText('+ 연결하기');
    await expect(box.locator('.link-row')).toHaveCount(0);
    await pick(page,box.locator('[data-link-add]'),'note',[`note:${N2}`]);
    await expect(row(box,`note:${N2}`)).toContainText('가상 둘째 노트');
    await expect(row(box,`note:${N2}`).locator('.link-kind')).toHaveText('노트');
    await expect(box.locator('[data-link-count]')).toHaveText('1');
    // 노트 화면의 넓은 단추 모양에 덮이지 않는다: 테두리 없는 왼쪽 글자 줄.
    await expect(row(box,`note:${N2}`).locator('[data-link-go]')).toHaveCSS('border-top-width','0px');
    await expect(row(box,`note:${N2}`).locator('[data-link-go]')).toHaveCSS('text-align','left');
    // 이미 이은 것은 '연결됨'
    await box.locator('[data-link-add]').click();
    await expect(sheet(page).locator(`[data-link-done="note:${N2}"]`)).toContainText('연결됨');
    await expect(sheet(page).locator(`[data-sheet-value="note:${N2}"]`)).toHaveCount(0);
    await page.keyboard.press('Escape');await expect(sheet(page)).toBeHidden();
    await row(box,`note:${N2}`).locator('[data-link-go]').click();
    await onNote(page,'가상 둘째 노트');
    await expect(row(box,`note:${N1}`)).toContainText('가상 첫 노트');
    await page.goBack();await onNote(page,'가상 첫 노트');
    await expect(row(box,`note:${N2}`)).toBeVisible();
    await row(box,`note:${N2}`).locator('[data-link-x]').click();
    await expect(box.locator('.link-row')).toHaveCount(0);
    await expect.poll(()=>f.db.ties.length).toBe(0);
    await page.locator('.kptu-notice-undo').click();
    await expect(row(box,`note:${N2}`)).toBeVisible();
    await expect.poll(()=>f.db.ties.length).toBe(1);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
    expect(f.errors).toEqual([]);
  });

  test(`노트↔사업 보고는 기존 표: 양쪽에 보이고 뒤로 한 번이면 노트 (${width})`,async({page})=>{
    const f=await linkFixture(page,width),box=linksOf(page);
    await openNotes(page);await openNote(page,N1);
    await pick(page,box.locator('[data-link-add]'),'meeting',[`meeting:${R1}`]);
    await expect(row(box,`meeting:${R1}`)).toContainText('가상 교섭 회의');
    await expect(row(box,`meeting:${R1}`).locator('.link-kind')).toHaveText('사업');
    await expect(row(box,`meeting:${R1}`).locator('.link-sub')).toHaveText('보고');
    expect(f.db.calls.filter(c=>c[0]==='add')).toEqual([]);
    expect(f.db.links).toMatchObject([{note_id:N1,meeting_id:R1}]);
    await expect(detailOf(page).locator('[data-note-meta] .basket-chip')).toHaveCount(0); // 같은 짝은 한 번만
    await row(box,`meeting:${R1}`).locator('[data-link-go]').click();
    const modal=page.locator('#meetingRoundDetailModal');await expect(modal).toBeVisible();
    await expect(row(page.locator('#mrdLinks'),`note:${N1}`)).toContainText('가상 첫 노트');
    await page.goBack();await expect(modal).toBeHidden();await onNote(page,'가상 첫 노트');
    await row(box,`meeting:${R1}`).locator('[data-link-x]').click();
    await expect.poll(()=>f.db.links.length).toBe(0);
    await page.locator('.kptu-notice-undo').click();
    await expect.poll(()=>f.db.links.length).toBe(1);
    await expect(row(box,`meeting:${R1}`)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test(`노트↔조직 기록, 조직 기록↔사업 보고: 기록 창에서 잇고 열고 뒤로 (${width})`,async({page})=>{
    const f=await linkFixture(page,width),box=linksOf(page);
    await openNotes(page);await openNote(page,N1);
    await pick(page,box.locator('[data-link-add]'),'org_record',[`org_record:${UP}`]);
    await expect(row(box,`org_record:${UP}`).locator('.link-kind')).toHaveText('조직');
    await expect(row(box,`org_record:${UP}`).locator('.link-sub')).toHaveText('기록');
    await row(box,`org_record:${UP}`).locator('[data-link-go]').click();
    const rec=page.locator('#kptuRecordSheet'),inRec=rec.locator('[data-record-sheet-links]');
    await expect(rec).toBeVisible();await expect(rec).toContainText('가상 간담회 기록');
    await expect(row(inRec,`note:${N1}`)).toContainText('가상 첫 노트');
    await pick(page,inRec.locator('[data-link-add]'),'meeting',[`meeting:${R1}`]);
    await expect(row(inRec,`meeting:${R1}`)).toContainText('가상 교섭 회의');
    await row(inRec,`meeting:${R1}`).locator('[data-link-go]').click();
    const modal=page.locator('#meetingRoundDetailModal');await expect(modal).toBeVisible();
    await expect(row(page.locator('#mrdLinks'),`org_record:${UP}`)).toContainText('가상 간담회 기록');
    await page.goBack();await expect(modal).toBeHidden();await expect(rec).toBeVisible();
    await page.goBack();await expect(rec).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });
}

test('기록 창에서 노트를 열면 뒤로 한 번에 그 기록 창으로',async({page})=>{
  const f=await linkFixture(page,412,{ties:[{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['note',N2]}]}),box=linksOf(page);
  await openNotes(page);await openNote(page,N1);
  await row(box,`org_record:${UP}`).locator('[data-link-go]').click();
  const rec=page.locator('#kptuRecordSheet');await expect(rec).toBeVisible();
  await row(rec.locator('[data-record-sheet-links]'),`note:${N2}`).locator('[data-link-go]').click();
  await expect(rec).toBeHidden();await onNote(page,'가상 둘째 노트');
  await page.goBack();await onNote(page,'가상 첫 노트');await expect(rec).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('사업 보고 창에서 노트를 열고 뒤로 한 번이면 그 보고 창',async({page})=>{
  const f=await linkFixture(page,412,{links:[{note_id:N1,meeting_id:R1},{note_id:N2,meeting_id:R1}]}),box=linksOf(page);
  await openNotes(page);await openNote(page,N1);
  await row(box,`meeting:${R1}`).locator('[data-link-go]').click();
  const modal=page.locator('#meetingRoundDetailModal');await expect(modal).toBeVisible();
  await row(page.locator('#mrdLinks'),`note:${N2}`).locator('[data-link-go]').click();
  await expect(modal).toBeHidden();await onNote(page,'가상 둘째 노트');
  await page.goBack();await expect(modal).toBeVisible();
  await page.goBack();await expect(modal).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('휴지통에 든 상대는 숨고, 영구 삭제는 회색 줄 — 끊기는 되돌리기 시간이 지난 뒤에 보낸다',async({page})=>{
  const f=await linkFixture(page,412,{notes:[],ties:[{a:['note',N1],b:['note',NL]},{a:['note',N1],b:['highlight',H1],quote:'지워진 가상 글'}]}),box=linksOf(page);
  f.tables.app_notes.push({...f.tables.app_notes[1],id:NL,title:'휴지통 노트',deleted_at:'2026-10-06T02:00:00Z'});
  await openNotes(page);await openNote(page,N1);
  await expect(box.locator('.link-row')).toHaveCount(1);
  const gone=row(box,`highlight:${H1}`);
  await expect(gone).toContainText('지워진 밑줄');await expect(gone.locator('[data-link-go]')).toHaveCount(0);
  await gone.locator('[data-link-x]').click();await expect(box.locator('.link-row')).toHaveCount(0);
  await page.locator('.kptu-notice-undo').click();await expect(gone).toBeVisible();
  expect(f.db.calls).toEqual([]);
  await gone.locator('[data-link-x]').click();
  expect(f.db.calls).toEqual([]);
  await expect.poll(()=>f.db.calls.filter(c=>c[0]==='remove').length,{timeout:9000}).toBe(1);
  expect(f.errors).toEqual([]);
});

test('연결 읽기에 실패해도 본문은 그대로, [다시]로 읽는다',async({page})=>{
  const f=await linkFixture(page,412,{readFail:true,ties:[{a:['note',N1],b:['note',N2]}]}),box=linksOf(page);
  await openNotes(page);await openNote(page,N1);
  await expect(box.locator('[data-link-fail]')).toContainText('연결을 못 읽었어요');
  await onNote(page,'가상 첫 노트');
  f.db.fail=false;await box.locator('[data-link-retry]').click();
  await expect(row(box,`note:${N2}`)).toBeVisible();await expect(box.locator('[data-link-fail]')).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('글 속 연결·관련 추천은 연결 줄에 있으면 빠진다',async({page})=>{
  const f=await linkFixture(page,1280,{ties:[{a:['note',N1],b:['note',N2]}]});
  f.tables.app_notes[1].raw_text=`가상 둘째 노트 본문 [가상 첫 노트](?view=basket&note=${N1})`;
  await openNotes(page);await openNote(page,N1);
  await expect(row(linksOf(page),`note:${N2}`)).toBeVisible();
  await expect(detailOf(page).locator(`[data-note-linkedby-id="${N2}"]`)).toHaveCount(0);
  await expect(detailOf(page).locator(`[data-note-rel-id="${N2}"]`)).toHaveCount(0);
  expect(f.errors).toEqual([]);
});

test('새 노트 만들어 잇기: 만든 노트를 열고 뒤로 한 번이면 제자리',async({page})=>{
  const f=await linkFixture(page,412);
  const made=U(7,9);
  await page.route(SB+'/rest/v1/app_notes',route=>{
    if(route.request().method()!=='POST')return route.fallback();
    const body=route.request().postDataJSON(),saved={...f.tables.app_notes[0],...body,id:made,raw_text:'만든 노트 본문'};f.tables.app_notes.push(saved);
    return route.fulfill({status:201,json:[saved]});
  });
  await openNotes(page);await openNote(page,N1);
  await linksOf(page).locator('[data-link-add]').click();
  await sheet(page).locator('[data-link-chip="note"]').click();
  await sheet(page).locator('[data-link-new]').click();
  await expect(detailOf(page).locator('[data-basket-read-text]')).toContainText('만든 노트 본문');
  await expect(row(linksOf(page),`note:${N1}`)).toBeVisible();
  await page.goBack();await onNote(page,'가상 첫 노트');
  expect(f.errors).toEqual([]);
});

test('잠긴 폴더 노트의 제목은 연결 줄·고르기 창에 새지 않는다',async({page})=>{
  const f=await linkFixture(page,412,{ties:[{a:['note',N1],b:['note',NL]}]});
  f.tables.app_notes.push({...f.tables.app_notes[1],id:NL,title:'가상 비밀 제목',raw_text:'가상 비밀 본문',metadata:{folder_id:FOLD}});
  await openNotes(page);
  await page.evaluate(id=>{const lock=window.KPTUFeatureLock;lock.noteHidden=n=>n?.metadata?.folder_id===id;},FOLD);
  await openNote(page,N1);
  const box=linksOf(page);
  await expect(row(box,`note:${NL}`)).toContainText('잠긴 노트');
  await expect(box).not.toContainText('비밀');
  await box.locator('[data-link-add]').click();await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).not.toContainText('비밀');
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280])test(`거울 노트(조직·사업 보고) 머리에 놓인 곳 (${width})`,async({page})=>{
  const f=await linkFixture(page,width,{links:[{source_meeting_id:R1,organization_id:O},{source_meeting_id:R1,project_id:'20000000-0000-4000-8000-000000000001'}]});
  f.tables.app_notes.push({...f.tables.app_notes[1],id:NO,title:'가상지부 노트',raw_text:'가상지부 노트 본문',record_kind:'org',record_ref:O},
    {...f.tables.app_notes[1],id:NM,title:'가상 보고 노트',raw_text:'가상 보고 노트 본문',record_kind:'report',record_ref:R1});
  await openNotes(page);
  const places=detailOf(page).locator('[data-note-places]');
  await openNote(page,NO);
  await expect(places.locator('.basket-chip')).toHaveText(['조직가상지부']);
  await expect(places.locator('[data-note-place-add]')).toHaveCount(0);
  await page.evaluate(()=>window.history.back());
  await openNote(page,NM);
  await expect(places.locator('.basket-chip')).toHaveText(['조직가상지부','사업가상 임금 교섭']);
  expect(f.db.calls).toEqual([]);
  expect(f.errors).toEqual([]);
});
