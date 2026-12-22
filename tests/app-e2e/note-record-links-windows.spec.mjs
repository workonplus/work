import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,detailOf,linksOf,sheet,U,N1,N2,R1,R2,UP,D1,SB} from './helpers/record-links-fixture.mjs';
// LINK-서로연결(요청 #4325) 검증에서 나온 것: 창 위에 창(실제로 맨 위인지), 다시 열 때 새로 읽기, 뒤로 오면 누르던 자리,
// 정보 줄 글, 일부 실패 알림, 연결 답이 늦어도 창은 바로. 이름은 모두 지어낸 것.
const UP2=U(4,2);
const row=(box,key)=>box.locator(`[data-link-key="${key}"]`);
const rec=page=>page.locator('#kptuRecordSheet');
const report=page=>page.locator('#meetingRoundDetailModal');
const inRec=page=>rec(page).locator('[data-record-sheet-links]');
const inReport=page=>page.locator('#mrdLinks');
const go=(box,key)=>row(box,key).locator('[data-link-go]').click({timeout:5000});
// 눈에 보이는 것이 아니라 손가락이 닿는 것: 그 창 카드 가운데를 누르면 그 창이 받는가.
const onTop=(page,id)=>expect.poll(()=>page.evaluate(id=>{
  const m=document.getElementById(id);if(!m||m.classList.contains('hidden'))return 'closed';
  const r=m.querySelector('.modal-card').getBoundingClientRect();
  return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('.modal')?.id||'none';
},id),{timeout:6000}).toBe(id);
const second=(f)=>f.tables.app_suborganization_updates.push({...f.tables.app_suborganization_updates[0],id:UP2,raw_text:'가상 둘째 기록'});
test.setTimeout(60000);
const REPORT='meetingRoundDetailModal',REC='kptuRecordSheet';

for(const width of [412,1280]){
  test(`기록 창의 사업 보고 줄은 맨 위에 열리고, 보고→기록→보고도 바뀐다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['meeting',R1]},{a:['org_record',UP],b:['meeting',R2]}]});
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`meeting:${R1}`);await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    // 보고 → 기록(아래에 열려 있던 것) → 맨 위는 기록
    await go(inReport(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`meeting:${R2}`);await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
    // 뒤로 한 번에 하나씩, 온 길 그대로
    await page.goBack();await onTop(page,REC);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    await page.goBack();await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    await page.goBack();await onTop(page,REC);await expect(report(page)).toBeHidden();
    await page.goBack();await expect(rec(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });

  test(`보고 위 기록에서 다른 보고를 누르면 그 보고가 위, 뒤로 한 번이면 앞 화면 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['meeting',R1],b:['org_record',UP]},{a:['org_record',UP],b:['meeting',R2]}]});
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`meeting:${R1}`);await onTop(page,REPORT);
    await go(inReport(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`meeting:${R2}`);await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
    await page.goBack();await onTop(page,REC);
    await page.goBack();await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await expect(rec(page)).toBeHidden();
    await page.goBack();await expect(report(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });

  test(`같은 창에 다른 기록: 기록→기록, 보고→보고도 뒤로·닫기 한 번이면 누르던 기록 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['org_record',UP2]},{a:['note',N1],b:['note',N2]},{a:['meeting',R1],b:['meeting',R2]},{a:['org_record',UP2],b:['meeting',R1]}]});
    second(f);
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`org_record:${UP2}`);await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 둘째 기록');await onTop(page,REC);
    await page.goBack();await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 간담회 기록');await onTop(page,REC);
    await go(inRec(page),`org_record:${UP2}`);await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 둘째 기록');
    await go(inRec(page),`meeting:${R1}`);await onTop(page,REPORT);
    await go(inReport(page),`meeting:${R2}`);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);await onTop(page,REPORT);
    await report(page).locator('#mrdClose').click();await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await onTop(page,REPORT);
    await page.goBack();await onTop(page,REC);await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 둘째 기록');
    await rec(page).locator('[data-record-sheet-close]').click();await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 간담회 기록');await onTop(page,REC);
    await page.goBack();await expect(rec(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });

  test(`겹친 창에서 노트를 열면 창이 남지 않고 노트가 맨 위, 뒤로 한 번이면 그 창 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['meeting',R1],b:['org_record',UP]},{a:['org_record',UP],b:['note',N2]}]});
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`meeting:${R1}`);await go(inReport(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`note:${N2}`);await expect(rec(page)).toBeHidden();await expect(report(page)).toBeHidden();await onNote(page,'가상 둘째 노트');
    await page.goBack();await onNote(page,'가상 첫 노트');await onTop(page,REC);
    expect(f.errors).toEqual([]);
  });

  test(`다른 기록을 담은 창은 Esc·×로도 앞 기록으로, 앞으로 가면 다시 그 기록 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['meeting',R1],b:['org_record',UP]},{a:['org_record',UP],b:['meeting',R2]},{a:['org_record',UP],b:['org_record',UP2]}]});second(f);
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`meeting:${R1}`);await go(inReport(page),`org_record:${UP}`);await onTop(page,REC);
    await go(inRec(page),`meeting:${R2}`);await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
    await page.keyboard.press('Escape');await onTop(page,REC);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    await page.goForward();await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
    await report(page).locator('#mrdClose').click();await onTop(page,REC);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    await go(inRec(page),`org_record:${UP2}`);await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 둘째 기록');
    await page.keyboard.press('Escape');await expect(rec(page).locator('[data-record-sheet-text]')).toContainText('가상 간담회 기록');await onTop(page,REC);
    await page.keyboard.press('Escape');await onTop(page,REPORT);await expect(rec(page)).toBeHidden();
    await page.goBack();await expect(report(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });

  test(`고치던 보고에서 연결을 누르면 묻고, [저장 안 함]이면 열리고 뒤로 한 번이면 그 보고 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['meeting',R1],b:['org_record',UP]},{a:['meeting',R1],b:['meeting',R2]}]});
    await openNotes(page);await openNote(page,N1);
    const edit=async()=>{await report(page).locator('#mrdMore').click();await page.locator('#mrdMoreMenu [data-mrd-more="edit"]').click();await expect(report(page).locator('#mrdEditor')).toBeVisible();await report(page).locator('#mrdEditTitle').fill('가상 고친 이름');};
    await go(linksOf(page),`meeting:${R1}`);await onTop(page,REPORT);await edit();
    await go(inReport(page),`org_record:${UP}`);await expect(report(page).locator('#mrdLeave')).toBeVisible();await expect(rec(page)).toBeHidden();
    await report(page).locator('#mrdLeaveDiscard').click();await onTop(page,REC);
    await page.goBack();await onTop(page,REPORT);
    // 같은 창에 담은 보고를 고치다 뒤로: 먼저 묻고, 버리면 앞 보고
    await go(inReport(page),`meeting:${R2}`);await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
    await go(inReport(page),`meeting:${R1}`);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await edit();
    await page.goBack();await expect(report(page).locator('#mrdLeave')).toBeVisible();await expect(report(page)).toHaveAttribute('data-meeting-id',R1);
    await report(page).locator('#mrdLeaveDiscard').click();
    if(width===412){await expect(report(page).locator('#mrdView')).toBeVisible();await page.goBack();}
    await expect(report(page)).toHaveAttribute('data-meeting-id',R2);await onTop(page,REPORT);
    await page.goBack();await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await onTop(page,REPORT);
    await page.goBack();await expect(report(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(f.errors).toEqual([]);
  });

  test(`보고를 다시 열면 연결 줄을 새로 읽는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}]});
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),`meeting:${R1}`);await expect(row(inReport(page),`note:${N1}`)).toBeVisible();
    await page.goBack();await expect(report(page)).toBeHidden();
    f.db.ties.push({id:U('a',90),a:['meeting',R1],b:['note',N2],origin:'manual'});
    await go(linksOf(page),`meeting:${R1}`);await expect(row(inReport(page),`note:${N2}`)).toBeVisible({timeout:5000});
    expect(f.errors).toEqual([]);
  });

  test(`긴 노트에서 연결 줄로 갔다 뒤로 오면 누르던 자리 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['note',N2]}]});
    f.tables.app_notes[0].raw_text='가상 첫 노트 본문\n'+Array.from({length:150},(_,i)=>`가상 줄 ${i+1}`).join('\n\n');
    await openNotes(page);await openNote(page,N1);
    const link=row(linksOf(page),`note:${N2}`).locator('[data-link-go]');await link.scrollIntoViewIfNeeded();
    const before=await page.evaluate(()=>window.scrollY);expect(before).toBeGreaterThan(500);
    await link.click();await onNote(page,'가상 둘째 노트');
    await page.goBack();await onNote(page,'가상 첫 노트');
    await expect.poll(()=>page.evaluate(()=>window.scrollY),{timeout:5000}).toBeGreaterThan(before-20);
    expect(f.errors).toEqual([]);
  });

  test(`연결이 있는 노트의 정보 줄에 '연결 없음'이 없다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['note',N2]},{a:['note',N1],b:['org_record',UP]}]});
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('.link-row')).toHaveCount(2);
    await expect(detailOf(page).locator('[data-note-meta]')).not.toContainText('연결 없음');
    expect(f.errors).toEqual([]);
  });
}

test('사업 보고 화면(PC 옆 칸)에서 연 기록 창의 보고 줄은 창을 닫고 옆 칸에서 고른다',async({page})=>{
  const f=await linkFixture(page,1280,{ties:[{a:['meeting',R1],b:['org_record',UP]},{a:['org_record',UP],b:['meeting',R2]}]});
  await page.evaluate(()=>window.KPTURouter.go('meetings',{source:'delegated'}));
  await page.locator(`#meetingList [data-meeting-id="${R1}"],#meetingList [data-mrd-meeting="${R1}"],#meetingList [data-mcol-meeting="${R1}"]`).first().click();
  await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await expect(report(page)).toHaveAttribute('role','region');
  await go(inReport(page),`org_record:${UP}`);await onTop(page,REC);
  await go(inRec(page),`meeting:${R2}`);await expect(rec(page)).toBeHidden();await expect(report(page)).toHaveAttribute('data-meeting-id',R2);
  expect(f.errors).toEqual([]);
});

test('여럿 중 하나만 실패하면 사실대로 알리고 된 것은 보인다',async({page})=>{
  const f=await linkFixture(page,412);second(f);
  await page.route(SB+'/rest/v1/rpc/app_tie_add',route=>route.request().postDataJSON().p_b.ref===UP2?route.fulfill({status:500,json:{message:'QA'}}):route.fallback());
  await openNotes(page);await openNote(page,N1);
  await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toBeVisible();
  for(const key of [`note:${N2}`,`org_record:${UP}`,`org_record:${UP2}`,`meeting:${R1}`])await sheet(page).locator(`[data-sheet-value="${key}"]`).click();
  await sheet(page).locator('[data-sheet-save]').click();
  await expect(page.locator('.kptu-notice').last()).toContainText('3개 연결했어요 · 1개는 못 했어요');
  await expect(linksOf(page).locator('.link-row')).toHaveCount(3);
  expect(f.errors).toEqual([]);
});

test('새 노트 만들어 잇기가 실패한 뒤 다시 누르면 그 노트를 다시 잇는다(빈 노트가 늘지 않음)',async({page})=>{
  const f=await linkFixture(page,412);let fail=true,made=0;
  await page.route(SB+'/rest/v1/rpc/app_tie_add',route=>fail?route.fulfill({status:500,json:{message:'QA'}}):route.fallback());
  await page.route(SB+'/rest/v1/app_notes**',route=>{
    if(route.request().method()!=='POST')return route.fallback();
    const body=route.request().postDataJSON(),id=U(7,60+(++made));
    const saved={...f.tables.app_notes[1],...(Array.isArray(body)?body[0]:body),id};f.tables.app_notes.push(saved);
    return route.fulfill({status:201,json:[saved]});
  });
  await openNotes(page);await openNote(page,N1);
  const add=async()=>{await linksOf(page).locator('[data-link-add]').click();await sheet(page).locator('[data-link-chip="note"]').click();await sheet(page).locator('[data-link-new]').click();await expect(sheet(page)).toBeHidden();};
  await add();await expect(page.locator('.kptu-notice').last()).toContainText('못');
  expect(made).toBe(1);
  fail=false;await add();
  await expect.poll(()=>f.db.ties.length).toBe(1);
  expect(made).toBe(1);
  expect(f.db.ties[0].b[1]).toBe(U(7,61));
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280]){
  test(`연결 답이 3초 늦어도 보고 창은 바로 뜨고, 기다리는 동안 이름 꾹 누르기가 된다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['meeting',R1],b:['note',N2]}]});
    Object.assign(f.tables.app_documents[0],{meeting_id:R1,file_id:'fakeDriveFile',mime_type:'application/pdf',drive_url:'https://drive.google.com/file/d/fakeDriveFile/view',file_size:20480,category:'회의자료',tags:[]});
    await openNotes(page);await openNote(page,N1);
    let slow=false,asked=0,answered=false;
    await page.route(SB+'/rest/v1/rpc/app_ties_read',async route=>{if(!slow)return route.fallback();asked=Date.now();await new Promise(r=>setTimeout(r,3000));answered=true;return route.fallback();});
    const link=row(linksOf(page),`meeting:${R1}`).locator('[data-link-go]');await expect(link).toBeVisible();
    slow=true;const at=Date.now();await link.click();
    await expect(report(page).locator(`#mrdMaterials [data-mrd-doc-row="${D1}"]`)).toBeVisible();
    await expect(inReport(page).locator('.link-head')).toBeVisible();
    expect(Date.now()-at).toBeLessThan(2000);expect(answered).toBe(false);
    const head=async()=>(await inReport(page).locator('.link-head').boundingBox()).height;
    const before=await head(),memo=report(page).locator('#mrdMemos');
    await expect(memo).toHaveCSS('opacity','0'); // 아래 메모 칸은 줄이 선 뒤 제자리에(보였다가 밀리지 않음)
    const name=await report(page).locator(`#mrdMaterials [data-mrd-doc-row="${D1}"] .file-line-main b`).boundingBox();
    const x=name.x+Math.min(12,name.width/2),y=name.y+name.height/2;
    const touch=type=>page.evaluate(([type,x,y])=>{const t=window.__pressed||document.elementFromPoint(x,y);window.__pressed=type==='pointerdown'?t:null;t.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,pointerId:5,pointerType:'touch',isPrimary:true,clientX:x,clientY:y}));},[type,x,y]);
    // 누르고 있는 동안 답이 온다(줄은 연결 칸 안에만 찬다).
    await expect.poll(()=>asked).toBeGreaterThan(0);await page.waitForTimeout(Math.max(0,2500-(Date.now()-asked)));
    expect(answered).toBe(false);
    await touch('pointerdown');await page.waitForTimeout(900);
    await expect.poll(()=>answered).toBe(true);await expect(inReport(page).locator('.link-row')).toHaveCount(2);
    await touch('pointerup');await expect(memo).toHaveCSS('opacity','1');
    await expect(report(page).locator(`[data-mrd-doc-row="${D1}"] .fr-input`)).toBeVisible();
    expect(await head()).toBe(before);
    expect(f.errors).toEqual([]);
  });
}
