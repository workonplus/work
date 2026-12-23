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
    slow=true;await link.click();
    await expect(report(page).locator(`#mrdMaterials [data-mrd-doc-row="${D1}"]`)).toBeVisible();
    await expect(inReport(page).locator('.link-head')).toBeVisible();
    expect(answered).toBe(false); // 3초 뒤에 오는 답을 기다리지 않았다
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

// 같은 기록으로 되돌아가는 왕복(노트·보고·조직 기록 표): 어느 기록을 다시 눌러도 한 칸, 뒤로 한 번 = 방금 누르던 기록.
const KINDS={note:[N1,N2,'가상 첫 노트','가상 둘째 노트'],meeting:[R1,R2],org_record:[UP,UP2,'가상 간담회 기록','가상 둘째 기록']};
const spot=(kind,n=0)=>({kind,n,key:`${kind}:${KINDS[kind][n]}`});
const boxOf=(page,at)=>at.kind==='note'?linksOf(page):at.kind==='meeting'?inReport(page):inRec(page);
async function isAt(page,at){
  if(at.kind==='note'){await expect(rec(page)).toBeHidden();await expect(report(page)).toBeHidden();await onNote(page,KINDS.note[2+at.n]);return;}
  if(at.kind==='meeting'){await onTop(page,REPORT);await expect(report(page)).toHaveAttribute('data-meeting-id',KINDS.meeting[at.n]);return;}
  await onTop(page,REC);await expect(rec(page).locator('[data-record-sheet-text]')).toContainText(KINDS.org_record[2+at.n]);
}
const all=[spot('note'),spot('note',1),spot('meeting'),spot('meeting',1),spot('org_record'),spot('org_record',1)];
const every=()=>{ // 모든 짝을 잇는다(노트↔보고는 옛 표, 나머지는 새 표)
  const links=[],ties=[];
  all.forEach((a,i)=>all.slice(i+1).forEach(b=>{
    if(a.kind==='note'&&b.kind==='meeting')links.push({note_id:KINDS.note[a.n],meeting_id:KINDS.meeting[b.n]});
    else ties.push({a:[a.kind,KINDS[a.kind][a.n]],b:[b.kind,KINDS[b.kind][b.n]]});
  }));
  return {links,ties};
};
const [n1,n2,r1,r2,o1,o2]=all;
const TRIPS=[
  ['노트→보고→노트',[n1,r1,n1]],['노트→조직 기록→노트',[n1,o1,n1]],['노트→노트→노트',[n1,n2,n1]],
  ['보고→조직 기록→보고',[n1,r1,o1,r1]],['조직 기록→보고→조직 기록',[n1,o1,r1,o1]],['보고→보고→보고',[n1,r1,r2,r1]],['조직 기록→조직 기록→조직 기록',[n1,o1,o2,o1]],
  ['노트→보고→조직 기록→노트',[n1,r1,o1,n1]],['노트→조직 기록→보고→노트',[n1,o1,r1,n1]],['노트→노트→보고→노트',[n1,n2,r1,n1]],['노트→보고→보고→노트',[n1,r1,r2,n1]],
  ['노트→노트→조직 기록→보고→같은 노트',[n1,n2,o1,r1,n2]],['보고→조직 기록→다른 보고→노트',[n1,r1,o1,r2,n1]],['두 번 왕복',[n1,r1,n1,r1,n1]],
];
// 돌아가는 방법: 무엇으로 돌아가든 한 번에 한 칸. 창 위에서는 화살표·폰 단추가 가려져 있어 그 자리의 ✕로 닫는다.
const closeOf=page=>page.locator('.modal:not(.hidden) :is(#mrdClose,[data-record-sheet-close])').last();
const appBack=page=>page.evaluate(()=>window.KPTURouter.back()); // 폰 앱의 KPTUNativeBack.handle()이 부르는 곳
const WAYS={
  '뒤로':page=>page.goBack(),
  'Esc':page=>page.keyboard.press('Escape'),
  '화살표':async(page,at)=>at.kind==='note'?page.locator('[data-history-step="back"]').click():closeOf(page).click(),
  '폰 단추':async(page,at)=>at.kind==='note'?page.locator('[data-note-detail] [data-note-back]').click():closeOf(page).click(),
  '폰 앱 뒤로':appBack,
};
const waysOf=width=>width<761?['뒤로','Esc','폰 단추','폰 앱 뒤로']:['뒤로','Esc','화살표'];
for(const width of [412,1280])for(const [name,path] of TRIPS)test(`되돌아가는 왕복 ${name}: ${waysOf(width).join('·')} (${width})`,async({page})=>{
  test.setTimeout(150000);
  const f=await linkFixture(page,width,every());second(f);
  await openNotes(page);await openNote(page,N1);
  for(const way of waysOf(width))await test.step(way,async()=>{
    for(let i=1;i<path.length;i++){await go(boxOf(page,path[i-1]),path[i].key);await isAt(page,path[i]);}
    for(let i=path.length-2;i>=0;i--){
      await WAYS[way](page,path[i+1]);await isAt(page,path[i]);
      await expect.poll(()=>page.evaluate(()=>document.activeElement!==document.body&&document.activeElement.getClientRects().length>0)).toBe(true); // 초점이 막 닫힌 창 안(보이지 않음)이 아니라 지금 보이는 것에 있다
    }
  });
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280]){
  for(const way of waysOf(width))test(`긴 노트에서 갔다 ${way}로 와도 누르던 자리 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);
    f.tables.app_notes[0].raw_text='가상 첫 노트 본문\n'+Array.from({length:150},(_,i)=>`가상 줄 ${i+1}`).join('\n\n');
    await openNotes(page);await openNote(page,N1);
    const link=row(linksOf(page),n2.key).locator('[data-link-go]');await link.scrollIntoViewIfNeeded();
    const before=await page.evaluate(()=>window.scrollY);expect(before).toBeGreaterThan(500);
    await link.click();await isAt(page,n2);await WAYS[way](page,n2);await isAt(page,n1);
    await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBeGreaterThan(before-20);
    expect(f.errors).toEqual([]);
  });
  // 늦게 뜨는 창: 떠난 화면 위에 뜨지 않는다. 보고 읽기를 늦춰 두고, 다 온 뒤에도 창이 없는지 본다.
  const slow=async page=>{let on=false,done=0,asked=0;await page.route(SB+'/rest/v1/app_meetings**',async r=>{if(!on)return r.fallback();asked++;await new Promise(x=>setTimeout(x,3000));await r.fallback();done++;});
    return {start:()=>{on=true;},settled:async()=>{await expect.poll(()=>asked&&done===asked).toBe(true);await page.waitForTimeout(400);}};};
  for(const [name,path,gap] of [['노트→보고→다른 노트, 0.05초',[n1,r1,n2],50],['노트→보고→다른 노트, 0.9초',[n1,r1,n2],900],['노트→보고→같은 노트, 0.9초',[n1,r1,n1],900]])test(`뒤로를 빠르게 두 번(${name}) 눌러 목록이면 보고 창이 늦게 뜨지 않는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);const late=await slow(page);
    await openNotes(page);await openNote(page,N1);
    for(let i=1;i<path.length;i++){await go(boxOf(page,path[i-1]),path[i].key);await isAt(page,path[i]);}
    late.start();await page.evaluate(gap=>{history.back();return new Promise(r=>setTimeout(()=>{history.back();r();},gap));},gap);
    await expect(detailOf(page)).toBeHidden();await page.waitForTimeout(3600);
    await expect(report(page)).toBeHidden();await expect(detailOf(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });
  test(`보고가 열리는 사이 홈으로 가면 홈 위에 뜨지 않는다: 뒤로 와서 열릴 때·처음 누를 때 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);const late=await slow(page);
    await openNotes(page);await openNote(page,N1);await go(linksOf(page),r1.key);await isAt(page,r1);await go(inReport(page),n2.key);await isAt(page,n2);
    late.start();await page.goBack();await page.waitForTimeout(600);await page.evaluate(()=>window.KPTURouter.go('home'));
    await late.settled();await expect(page.locator('#homeView')).toBeVisible();await expect(report(page)).toBeHidden();
    await openNotes(page);await openNote(page,N1);await go(linksOf(page),r1.key);await page.waitForTimeout(600);await page.evaluate(()=>window.KPTURouter.go('home'));
    await late.settled();await expect(page.locator('#homeView')).toBeVisible();await expect(report(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });
  // known: 목록에 있는 노트 / 목록을 읽은 뒤에 생긴 노트(목록 읽기부터 실패)
  for(const at of [r1,o1])for(const known of [true,false])test(`${at.kind==='meeting'?'보고':'조직 기록'} 창에서 누른 ${known?'':'새로 생긴 '}노트를 못 열면 말로 알리고 그 창이 남는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);const X=U(7,77);let down=false;
    await page.route(SB+'/rest/v1/app_notes**',r=>{const q=decodeURIComponent(r.request().url());return down||q.includes(X)&&q.includes('raw_text')?r.fulfill({status:500,json:{message:'QA'}}):r.fallback();});
    const add=()=>f.tables.app_notes.push({...f.tables.app_notes[1],id:X,title:'가상 새 노트',raw_text:'가상 새 노트 본문'});
    if(at.kind==='meeting')f.db.links.push({...f.db.links[0],id:U(8,77),note_id:X,meeting_id:R1});else f.db.ties.push({id:U('a',77),a:['org_record',UP],b:['note',X],origin:'manual'});
    if(known)add();
    await openNotes(page);await openNote(page,N1);if(!known)add();
    await go(linksOf(page),at.key);await isAt(page,at);const line=row(boxOf(page,at),`note:${X}`).locator('[data-link-go]');await expect(line).toBeVisible();
    down=!known;await line.click();
    await expect(page.locator('.kptu-notice').filter({hasText:'노트를 열지 못했어요'})).toBeVisible();await isAt(page,at);
    await page.goBack();await isAt(page,n1);
    expect(f.errors).toEqual([]);
  });
}

// 창이 닫힌 뒤 초점은 다음 그림에서야 아래로 옮겨 간다. 기계가 바쁘면 그 사이가 길다: 그 사이에 누른 Esc도 버려지지 않고 한 겹을 닫는다.
// 다음 그림을 붙잡아(requestAnimationFrame) 그 사이를 늘 만든다.
for(const width of [412,1280])for(const [name,path] of [['조직 기록→보고→조직 기록',[n1,o1,r1,o1]],['보고→조직 기록→보고',[n1,r1,o1,r1]],['노트→조직 기록→보고',[n1,o1,r1]],['노트→노트→조직 기록',[n1,n2,o1]]])test(`초점이 옮겨 가기 전에 누른 Esc도 한 번에 한 겹 ${name} (${width})`,async({page})=>{
  const f=await linkFixture(page,width,every());second(f);
  await openNotes(page);await openNote(page,N1);
  for(let i=1;i<path.length;i++){await go(boxOf(page,path[i-1]),path[i].key);await isAt(page,path[i]);}
  await page.evaluate(()=>{const raf=window.requestAnimationFrame,held=[];window.requestAnimationFrame=f=>held.push(f);window.letFrames=()=>{window.requestAnimationFrame=raf;held.forEach(f=>raf(f));};});
  for(let i=path.length-2;i>=0;i--){await page.keyboard.press('Escape');await isAt(page,path[i]);}
  await page.evaluate(()=>window.letFrames());await isAt(page,n1);
  await expect.poll(()=>page.evaluate(()=>!!document.activeElement.closest('[data-note-detail]'))).toBe(true);
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280]){
  test(`✕로 하나씩 닫으면 초점이 아래 창으로 가서 Esc가 먹는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),o1.key);await isAt(page,o1);await go(inRec(page),r1.key);await isAt(page,r1);await go(inReport(page),o2.key);await isAt(page,o2);
    await rec(page).locator('[data-record-sheet-close]').click();await isAt(page,r1);
    await report(page).locator('#mrdClose').click();await isAt(page,o1);
    await expect.poll(()=>page.evaluate(()=>!!document.activeElement.closest('#kptuRecordSheet'))).toBe(true);
    await page.keyboard.press('Escape');await isAt(page,n1);
    expect(f.errors).toEqual([]);
  });
  for(const [name,a,b] of [['보고',r1,r2],['조직 기록',o1,o2],['노트에 다녀온 보고',r1,n2],['노트에 다녀온 조직 기록',o1,n2]])test(`긴 ${name} 창에서 갔다 뒤로 오면 누르던 자리 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,every());second(f);
    const long='\n'+Array.from({length:120},(_,i)=>`가상 줄 ${i+1}`).join('\n\n');
    f.tables.app_meetings[0].transcript_text+=long;f.tables.app_suborganization_updates[0].raw_text+=long;
    await openNotes(page);await openNote(page,N1);
    await go(linksOf(page),a.key);await isAt(page,a);
    const link=row(boxOf(page,a),b.key).locator('[data-link-go]');await link.scrollIntoViewIfNeeded();
    const y=()=>page.evaluate(id=>{const m=document.getElementById(id);return (m.querySelector('[data-record-sheet-body]')||m.querySelector('.modal-card')).scrollTop;},a.kind==='meeting'?REPORT:REC);
    const before=await y();expect(before).toBeGreaterThan(500);
    await link.click();await isAt(page,b);await page.goBack();await isAt(page,a);
    await expect.poll(async()=>Math.abs(await y()-before),{timeout:6000}).toBeLessThan(20);
    expect(f.errors).toEqual([]);
  });
}

for(const width of [412,1280])for(const way of ['뒤로','Esc',...(width<761?['폰 단추']:['화살표'])])test(`다른 화면 위 기록 창에서 연 노트도 ${way} 한 번이면 그 창 (${width})`,async({page})=>{
  const f=await linkFixture(page,width,every());second(f);
  await page.evaluate(()=>window.KPTURouter.go('calendar',{source:'delegated'}));await expect(page.locator('#calendarView')).toBeVisible();
  await page.evaluate(ref=>window.KPTULinkOpen({type:'org_record',ref},{kind:'note'}),UP);await isAt(page,o1);
  await go(inRec(page),n2.key);await isAt(page,n2);
  await WAYS[way](page,n2);await isAt(page,o1);await expect(page.locator('#calendarView')).toBeVisible();
  await page.goBack();await expect(rec(page)).toBeHidden();await expect(page.locator('#calendarView')).toBeVisible();
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280])test(`목록을 읽은 뒤에 생긴 노트도 창에서 열리고 뒤로 한 번이면 그 창 (${width})`,async({page})=>{
  const f=await linkFixture(page,width,every());second(f);const X=U(7,78);
  await openNotes(page);await openNote(page,N1);
  f.tables.app_notes.push({...f.tables.app_notes[1],id:X,title:'가상 새 노트',raw_text:'가상 새 노트 본문'});f.db.ties.push({id:U('a',78),a:['org_record',UP],b:['note',X],origin:'manual'});
  await go(linksOf(page),o1.key);await isAt(page,o1);await go(inRec(page),`note:${X}`);await onNote(page,'가상 새 노트');
  await page.keyboard.press('Escape');await isAt(page,o1);await page.goBack();await isAt(page,n1);
  expect(f.errors).toEqual([]);
});

// 글 속에서 건너간 길도 같은 표: 글 속 연결한 노트(글), 하위 노트 블록(하위). 하위 노트의 폰 '‹ 노트'는 목록으로 가는 확정 동작이라 여기서 뺀다.
const SUB=U(7,40);
const HOPS={
  글:(page,to)=>detailOf(page).locator('[data-basket-read-text] a',{hasText:`글 속 ${KINDS.note[2+to.n]}`}).click(),
  하위:page=>detailOf(page).locator(`a.ed-subnote[data-subnote="${SUB}"]`).first().click(),
  줄:(page,to,from)=>go(boxOf(page,from),to.key),
};
const sub={kind:'sub',key:`note:${SUB}`};
const at=async(page,x)=>x===sub?(await expect(rec(page)).toBeHidden(),await expect(report(page)).toBeHidden(),await onNote(page,'가상 하위 노트')):isAt(page,x);
const hopsOf=[
  ['글 속 노트',[n1,['글',n2]]],['글 속 노트→글 속 처음 노트',[n1,['글',n2],['글',n1]]],['글 속 노트→보고→처음 노트→글 속 노트',[n1,['글',n2],['줄',r1],['줄',n1],['글',n2]]],
  ['하위 노트',[n1,['하위',sub]]],['하위 노트→보고→하위 노트→조직 기록',[n1,['하위',sub],['줄',r1],['줄',sub],['줄',o1]]],['글 속 노트→처음 노트→하위 노트',[n1,['글',n2],['글',n1],['하위',sub]]],
];
for(const width of [412,1280])for(const [name,[first,...hops]] of hopsOf)test(`되돌아가는 왕복(글 속) ${name} (${width})`,async({page})=>{
  test.setTimeout(150000);
  const all=every(),f=await linkFixture(page,width,{...all,links:[...all.links,{note_id:SUB,meeting_id:R1}],ties:[...all.ties,{a:['note',SUB],b:['org_record',UP]}]});second(f);
  const href=id=>`${new URL(page.url()).origin}/app/?view=basket&note=${id}`,lines='\n\n'+Array.from({length:60},(_,i)=>`가상 줄 ${i+1}`).join('\n\n');
  const [a,b]=f.tables.app_notes;a.raw_text+=`${lines}\n\n[글 속 가상 둘째 노트](${href(N2)})`;b.raw_text+=`${lines}\n\n[글 속 가상 첫 노트](${href(N1)})`;
  f.tables.app_notes.push({...b,id:SUB,title:'가상 하위 노트',raw_text:'가상 하위 노트 본문',parent_note_id:N1});
  await openNotes(page);await openNote(page,N1);
  for(const way of waysOf(width))await test.step(way,async()=>{
    const path=[first],left=[];
    for(const [how,to] of hops){const from=path.at(-1);await HOPS[how](page,to,from===sub?{kind:'note'}:from);await at(page,to);path.push(to);left.push(how);}
    for(let i=path.length-2;i>=0;i--){
      const here=path[i+1],how=left[i]==='하위'&&way==='폰 단추'?'뒤로':way;
      await WAYS[how](page,here===sub?{kind:'note'}:here);await at(page,path[i]);
      if(left[i]!=='줄')await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(300); // 읽던 자리(누른 링크가 글 아래쪽)
    }
  });
  expect(f.errors).toEqual([]);
});
