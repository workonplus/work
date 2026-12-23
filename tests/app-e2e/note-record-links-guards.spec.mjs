import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,detailOf,linksOf,sheet,U,O,N1,N2,NO,R1,R2,UP,H1,H2,P1,FOLD,SB} from './helpers/record-links-fixture.mjs';
import {pressNamesAndSave} from './helpers/area-org-picker.mjs';
// LINK-서로연결(요청 #4325) 재검증에서 나온 것: 떠나기 전 묻기, 떠날 때의 겹 전체로 돌아오기, 밑줄·메모 자리, 잠금, 작은 것들. 이름은 모두 지어낸 것.
test.setTimeout(90000);
const row=(box,key)=>box.locator(`[data-link-key="${key}"]`);
const go=(box,key)=>row(box,key).locator('[data-link-go]').click();
const rec=page=>page.locator('#kptuRecordSheet'),report=page=>page.locator('#meetingRoundDetailModal');
const inRec=page=>rec(page).locator('[data-record-sheet-links]'),inReport=page=>page.locator('#mrdLinks');
const ask=page=>page.locator('.kptu-ask');
const stamp='2026-10-06T01:00:00Z',M1=U('b',1),M2=U('b',2),TG=U('c',1);
const mark=(id,quote,type,home)=>({id,workspace_id:'w',quote,prefix:'',suffix:'',source_type:type,source_id:home,source_title:'가상 원문',memo:null,color:'yellow',mark:'hl',created_at:stamp,updated_at:stamp,created_by:'home-test'});
const memo=(id,body,type,home)=>({id,workspace_id:'w',body,quote:null,kind:null,target_type:type,target_id:home,target_title:'가상 원문',created_at:stamp,updated_at:stamp,created_by:'home-test'});
const backs={뒤로:page=>page.goBack(),Esc:page=>page.keyboard.press('Escape')};

for(const width of [412,1280]){
  // ── 쓰던 입력 있음: 어느 길로 건너가든 묻고, [취소]면 그대로 ──
  test(`쓰던 연결 입력이 있으면 노트를 떠나기 전에 묻는다: 연결 줄·글 속 링크·하위 노트·창에서 누른 노트 (${width})`,async({page})=>{
    const SUB=U(7,40),f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['note',N2]},{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['note',N2]}]});
    f.tables.app_notes[0].raw_text+=`\n\n[글 속 노트](${new URL(page.url()).origin}/app/?view=basket&note=${N2})`;
    f.tables.app_notes.push({...f.tables.app_notes[1],id:SUB,title:'가상 하위 노트',raw_text:'가상 하위 노트 본문',parent_note_id:N1});
    await openNotes(page);await openNote(page,N1);const d=detailOf(page);
    await d.locator('[data-note-more]').click();await page.locator('[data-basket-link-open]:visible').click();
    await d.locator('[data-manual-pick="organization"]').click();await pressNamesAndSave(page,'가상지부');
    const text=d.locator(`[data-manual-summary="organization:${O}"]`);await text.fill('가상 쓰던 요약');
    const ways=[()=>go(linksOf(page),`note:${N2}`),()=>d.locator('[data-basket-read-text] a',{hasText:'글 속 노트'}).click(),()=>d.locator(`a.ed-subnote[data-subnote="${SUB}"]`).first().click()];
    for(const way of ways){await way();await expect(ask(page)).toContainText('작성 중인 연결 입력');await ask(page).getByRole('button',{name:'취소'}).click();await expect(ask(page)).toHaveCount(0);await expect(text).toHaveValue('가상 쓰던 요약');}
    await go(linksOf(page),`org_record:${UP}`);await expect(rec(page)).toBeVisible();await go(inRec(page),`note:${N2}`);
    await expect(ask(page)).toContainText('작성 중인 연결 입력');await ask(page).getByRole('button',{name:'취소'}).click();await expect(rec(page)).toBeVisible();
    await page.goBack();await expect(rec(page)).toBeHidden();await expect(text).toHaveValue('가상 쓰던 요약');
    await ways[0]();await ask(page).getByRole('button',{name:'삭제'}).click();await onNote(page,'가상 둘째 노트');
    await page.goBack();await onNote(page,'가상 첫 노트');await expect(text).toHaveCount(0);
    expect(f.errors).toEqual([]);
  });

  // ── 메모·밑줄 줄: 그 자리로 가고, 뒤로 한 번이면 누르던 곳 ──
  for(const [name,back] of Object.entries(backs))test(`노트의 메모·밑줄 줄은 그 노트 그 자리로, ${name} 한 번이면 읽던 노트, 열기 부탁이 남지 않는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['memo',M1]},{a:['note',N1],b:['highlight',H1]}]});
    f.tables.app_notes[1].raw_text+='\n\n'+Array.from({length:80},(_,i)=>`가상 줄 ${i+1}`).join('\n\n')+'\n\n여기가 가상 밑줄 자리';
    f.tables.app_news_highlights.push(mark(H1,'가상 밑줄 자리','note',N2));f.tables.app_memos.push(memo(M1,'가상 둘째 메모','note',N2));
    await openNotes(page);await openNote(page,N1);
    for(const key of [`memo:${M1}`,`highlight:${H1}`]){
      await go(linksOf(page),key);await onNote(page,'가상 둘째 노트');
      await expect.poll(()=>page.evaluate(()=>scrollY)).toBeGreaterThan(400);
      await back(page);await onNote(page,'가상 첫 노트');
    }
    await page.goBack();await expect(detailOf(page)).toBeHidden();await page.evaluate(()=>window.KPTURouter.go('home'));await expect(page.locator('#homeView')).toBeVisible();
    await openNotes(page);await page.waitForTimeout(800);
    await expect(detailOf(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });
  test(`창 안의 메모·밑줄 줄: 노트·저장한 글로 갔다 뒤로 오면 그 창, 조직 기록·보고 메모는 창으로 (${width})`,async({page})=>{
    const RD=U('d',1),f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['memo',M1]},{a:['org_record',UP],b:['highlight',H1]},{a:['org_record',UP],b:['highlight',H2]},{a:['org_record',UP],b:['memo',M2]}]});
    f.tables.app_news_highlights.push(mark(H1,'가상 둘째','note',N2),mark(H2,'가상 저장한','reading',RD));f.tables.app_memos.push(memo(M1,'가상 둘째 메모','note',N2),memo(M2,'가상 보고 메모','meeting',R1));
    f.tables.app_reading_items=[{id:RD,workspace_id:'w',kind:'link',title:'가상 저장한 글',url:'https://example.org/a',saved_at:stamp,created_at:stamp,updated_at:stamp,deleted_at:null}];
    await openNotes(page);await openNote(page,N1);await go(linksOf(page),`org_record:${UP}`);await expect(rec(page)).toBeVisible();
    for(const key of [`memo:${M1}`,`highlight:${H1}`]){await go(inRec(page),key);await onNote(page,'가상 둘째 노트');await page.goBack();await expect(rec(page)).toBeVisible();await onNote(page,'가상 첫 노트');}
    await go(inRec(page),`highlight:${H2}`);await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('reading');
    await page.goBack();await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');await expect(rec(page)).toBeVisible();
    await go(inRec(page),`memo:${M2}`);await expect(report(page)).toHaveAttribute('data-meeting-id',R1);await expect(report(page)).toBeVisible();
    await page.goBack();await expect(report(page)).toBeHidden();await expect(rec(page)).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  // ── 상세 창 위에서 시작: 떠날 때의 겹 전체로 ──
  for(const [name,back] of Object.entries(backs))test(`조직 상세 위 기록·보고 창에서 노트로 갔다 ${name} 한 번이면 조직 상세까지 그대로 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}],ties:[{a:['org_record',UP],b:['note',N1]},{a:['org_record',UP],b:['meeting',R1]}]});
    await page.evaluate(async()=>{await window.KPTUViewLoader.load('team');window.KPTURouter.go('team',{source:'delegated'});});
    await page.evaluate(async([o,u])=>{if(!window.KPTUWorkplace?.openMemo)await window.KPTUWorkplace?.load?.();await window.KPTUWorkplace.openMemo(o,u);},[O,UP]);
    const org=page.locator('#wdModal'),here=async()=>{await expect(org).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText('가상지부');};
    await expect(rec(page)).toBeVisible();await here();
    await go(inRec(page),`note:${N1}`);await onNote(page,'가상 첫 노트');await back(page);await expect(rec(page)).toBeVisible();await here();
    await go(inRec(page),`meeting:${R1}`);await expect(report(page)).toBeVisible();await go(inReport(page),`note:${N1}`);await onNote(page,'가상 첫 노트');
    await back(page);await expect(report(page)).toBeVisible();await here();
    await page.goBack();await expect(report(page)).toBeHidden();await expect(rec(page)).toBeVisible();await here();
    await page.goBack();await expect(rec(page)).toBeHidden();await here();
    if(width<761){await page.goBack();await expect(org).toBeHidden();await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('team');}
    expect(f.errors).toEqual([]);
  });
  test(`사업영역 창 위 보고 창에서 노트로 갔다 뒤로 오면 사업영역 창·상세까지 그대로 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,meeting_id:R1}]});
    await page.evaluate(async()=>{await window.KPTUViewLoader.load('meetings');window.KPTURouter.go('meetings',{source:'delegated'});});
    await page.evaluate(id=>window.KPTUAreaWindow.open({id}),P1);
    const area=page.locator('#areaWindow'),detail=page.locator('#ps3DetailModal');const here=async()=>{await expect(area).toBeVisible();await expect(detail).toBeVisible();await expect(page.locator('#ps3Body')).toHaveAttribute('data-project',P1);};
    await here();await page.evaluate(id=>window.KPTUMeetingRoundDetail.open(id),R1);await expect(report(page)).toBeVisible();await expect(report(page)).not.toHaveAttribute('role','region');
    await go(inReport(page),`note:${N1}`);await onNote(page,'가상 첫 노트');await expect(area).toBeHidden();
    await page.goBack();await expect(report(page)).toBeVisible();await expect(report(page)).not.toHaveAttribute('role','region');await here();
    await page.goBack();await expect(report(page)).toBeHidden();await here();
    expect(f.errors).toEqual([]);
  });

  // ── 잠금 ──
  test(`텔레그램·노트 폴더를 잠그면 후보와 연결 줄에 그 글이 없고, 떠 있는 고르기 창에서도 사라진다 (${width})`,async({page})=>{
    let on=false;const NL=U(7,3);
    await page.route(SB+'/rest/v1/rpc/app_lock_read**',r=>r.fulfill({json:{has_pin:on,features:on?['telegram']:[],relock:'5m',left:5,blocked_until:null}}));
    await page.route(SB+'/rest/v1/rpc/app_lock_note_folders**',r=>r.fulfill({json:{folders:on?[FOLD]:[],covered:on?[FOLD]:[],top_names:[]}}));
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['highlight',H1]},{a:['note',N1],b:['memo',M1]}],locks:async p=>{
      await p.route(SB+'/rest/v1/rpc/app_lock_read**',r=>r.fulfill({json:{has_pin:on,features:on?['telegram']:[],relock:'5m',left:5,blocked_until:null}}));
      await p.route(SB+'/rest/v1/rpc/app_lock_note_folders**',r=>r.fulfill({json:{folders:on?[FOLD]:[],covered:on?[FOLD]:[],top_names:[]}}));}});
    f.tables.app_notes.push({...f.tables.app_notes[1],id:NL,title:'가상 비밀 노트',raw_text:'가상 비밀',metadata:{folder_id:FOLD}});
    f.tables.app_news_highlights.push(mark(H1,'비밀 소식 이은 밑줄','telegram',TG),mark(H2,'비밀 소식 밑줄','telegram',TG),mark(U(6,3),'비밀 노트 밑줄','note',NL),mark(U(6,4),'보이는 밑줄','note',N2));
    f.tables.app_memos.push(memo(M1,'비밀 소식 이은 메모','telegram',TG),memo(M2,'비밀 소식 메모','telegram',TG),memo(U('b',3),'비밀 노트 메모','note',NL),memo(U('b',4),'보이는 메모','note',N2));
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page)).toContainText('비밀 소식 이은 밑줄');
    await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toContainText('비밀 소식 밑줄');await expect(sheet(page)).toContainText('비밀 노트 메모');
    on=true;await page.evaluate(()=>window.KPTUFeatureLock.refresh());
    await expect(sheet(page)).not.toContainText('비밀');await expect(sheet(page)).toContainText('보이는 밑줄');await expect(sheet(page)).toContainText('보이는 메모');
    await page.keyboard.press('Escape');await expect(sheet(page)).toBeHidden();
    await expect(linksOf(page).locator('.link-row')).toHaveCount(2);await expect(linksOf(page)).not.toContainText('비밀');await expect(linksOf(page)).toContainText('잠김');
    await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toContainText('보이는 밑줄');await expect(sheet(page)).not.toContainText('비밀');
    expect(f.errors).toEqual([]);
  });

  test(`기록 창에서 끊고 [되돌리기] 뒤에도 Esc가 먹는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['note',N1],b:['org_record',UP]},{a:['org_record',UP],b:['note',N2]}]});
    await openNotes(page);await openNote(page,N1);await go(linksOf(page),`org_record:${UP}`);await expect(rec(page)).toBeVisible();
    await row(inRec(page),`note:${N2}`).locator('[data-link-x]').click();await page.locator('.kptu-notice-undo').click();
    await expect(row(inRec(page),`note:${N2}`)).toBeVisible();await expect.poll(()=>page.evaluate(()=>!!document.activeElement.closest('#kptuRecordSheet'))).toBe(true);
    await page.keyboard.press('Escape');await expect(rec(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });
}

test('노트를 여러 번 열어도 창에 붙는 듣는 귀가 늘지 않는다',async({page})=>{
  await page.addInitScript(()=>{window.__ears={};for(const [k,by] of [['addEventListener',1],['removeEventListener',-1]]){const own=window[k];window[k]=function(type,...a){if(['kptu:ties-changed','kptu:feature-lock-changed'].includes(type))window.__ears[type]=(window.__ears[type]||0)+by;return own.call(this,type,...a);};}});
  const f=await linkFixture(page,1280,{ties:[{a:['note',N1],b:['note',N2]}]});
  await openNotes(page);await openNote(page,N1);const count=()=>page.evaluate(()=>JSON.stringify(window.__ears)),first=await count();
  for(let i=0;i<4;i++){await go(linksOf(page),`note:${i%2?N1:N2}`);await onNote(page,i%2?'가상 첫 노트':'가상 둘째 노트');}
  expect(await count()).toBe(first);expect(f.errors).toEqual([]);
});

test('생활 노트는 후보에 없고, 다른 화면에서도 방금 생긴 노트가 후보에 있다',async({page})=>{
  const f=await linkFixture(page,1280);const LIFE=U(1,7);
  f.tables.app_note_folders=[{id:LIFE,workspace_id:'w',name:'가상 옷장',parent_id:null,color:null,table_view:{life:'wardrobe'},sort_order:1,created_at:stamp,updated_at:stamp}];
  f.tables.app_notes.push({...f.tables.app_notes[1],id:NO,title:'가상 외투',raw_text:'가상',metadata:{folder_id:LIFE}});
  await openNotes(page);await openNote(page,N1);
  await linksOf(page).locator('[data-link-add]').click();await expect(sheet(page)).toContainText('가상 둘째 노트');await expect(sheet(page)).not.toContainText('가상 외투');
  await page.keyboard.press('Escape');await page.evaluate(async()=>{await window.KPTUViewLoader.load('calendar');window.KPTURouter.go('calendar',{source:'delegated'});});await expect(page.locator('#calendarView')).toBeVisible();
  f.tables.app_notes.push({...f.tables.app_notes[1],id:U(7,90),title:'가상 방금 노트',updated_at:'2026-10-06T02:00:00Z'});
  await page.evaluate(ref=>window.KPTULinkOpen({type:'org_record',ref},{kind:'note'}),UP);await expect(rec(page)).toBeVisible();
  await inRec(page).locator('[data-link-add]').click();await expect(sheet(page)).toContainText('가상 방금 노트');await expect(sheet(page)).not.toContainText('가상 외투');
  expect(f.errors).toEqual([]);
});

test('새 노트를 만들어 잇는 사이 다른 노트로 갔으면 끌고 가지 않는다',async({page})=>{
  const f=await linkFixture(page,1280,{ties:[{a:['note',N1],b:['note',N2]}]});let made=0;
  await page.route(SB+'/rest/v1/app_notes**',async route=>{
    if(route.request().method()!=='POST')return route.fallback();
    const body=route.request().postDataJSON(),saved={...f.tables.app_notes[1],...body,id:U(7,61)};await new Promise(r=>setTimeout(r,1500));f.tables.app_notes.push(saved);made++;return route.fulfill({status:201,json:[saved]});
  });
  await openNotes(page);await openNote(page,N1);
  await linksOf(page).locator('[data-link-add]').click();await sheet(page).locator('[data-link-chip="note"]').click();await sheet(page).locator('[data-link-new]').click();await expect(sheet(page)).toBeHidden();
  await go(linksOf(page),`note:${N2}`);await onNote(page,'가상 둘째 노트');
  await expect.poll(()=>made).toBe(1);await expect.poll(()=>f.db.ties.length).toBe(2);await page.waitForTimeout(500);await onNote(page,'가상 둘째 노트');
  expect(f.errors).toEqual([]);
});
