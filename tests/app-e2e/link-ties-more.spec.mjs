// LINK-서로연결 둘째 화면 묶음(요청 #4325): 검증·코드 점검에서 나온 것 — 목록 위 창에서 노트 열기, 일정 창의 쓰던 수정, 늦은 일정 제목, 메모의 연결, 파일 창 메모 한 줄. 서버·이름은 모두 가상.
import {test,expect} from '@playwright/test';
import {linkFixture,highlight,memo,openNotes,openNote,onNote,detailOf,linksOf,pick,N1,N2,NL,O,R1,R2,UP,D1,H1,U,SB} from './helpers/record-links-fixture.mjs';

const E1='evgasang0001',E2='evgasang0002',M1=U(8,501);
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const day=new Date(Date.parse(PAGE_NOW)+3*86400000).toISOString().slice(0,10);
const event=(id,title,over={})=>({id,calendarId:'primary',title,start:`${day}T10:00:00+09:00`,end:`${day}T11:00:00+09:00`,allDay:false,recurring:false,files:[],...over});
const record=page=>page.locator('#kptuRecordSheet');
const report=page=>page.locator('#meetingRoundDetailModal');
const ev=page=>page.locator('#ciGoogleModal');
const inRec=page=>record(page).locator('[data-record-sheet-links]');
const notice=(page,text)=>page.locator('.kptu-notice').filter({hasText:text});
const row=(box,key)=>box.locator(`[data-link-key="${key}"]`);
const goKey=(box,key)=>row(box,key).locator('[data-link-go]').click();
const openLink=(page,target)=>page.evaluate(t=>void window.KPTULinkOpen(t,{}),target);
async function openEvent(page,id){
  await page.evaluate(()=>window.KPTUViewLoader.load('calendar'));await page.evaluate(()=>window.KPTURouter.go('calendar'));
  await page.waitForFunction(()=>!!window.KPTUCalendarEvents);
  await page.evaluate(x=>window.KPTUCalendarEvents.open(x,'primary',{history:true}),id);
  await expect(ev(page).locator('#ciGoogleTitle')).not.toHaveValue('');await expect(ev(page).locator('#ciGoogleStatus')).toHaveText('');
}
const list=page=>expect(page.locator(`[data-note-row="${N1}"]`).first()).toBeVisible();

for(const width of [412,1280]){
  for(const way of ['뒤로','Esc','폰 앱 뒤로'])test(`노트 목록 위 기록 창에서 노트 줄: 노트가 맨 위, ${way} 한 번 = 목록 + 그 창, 또 한 번 = 목록 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['org_record',UP],b:['note',N2]}]});
    const back=()=>way==='뒤로'?page.goBack():way==='Esc'?page.keyboard.press('Escape'):page.evaluate(()=>window.KPTURouter.back());
    await openNotes(page);await openLink(page,{type:'org_record',ref:UP});await expect(record(page)).toBeVisible();
    await row(inRec(page),`note:${N2}`).locator('[data-link-go]').dblclick(); // 빠르게 두 번 눌러도 한 번만
    await onNote(page,'가상 둘째 노트');await expect(record(page)).toBeHidden();await page.waitForTimeout(500);await expect(record(page)).toBeHidden();
    await back();await expect(record(page)).toBeVisible();await expect(detailOf(page)).toBeHidden();
    await back();await expect(record(page)).toBeHidden();await list(page);
    expect(f.errors).toEqual([]);
  });

  test(`목록 위 창에서 누른 노트를 못 열면 말로 알리고 그 창이 남는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['org_record',UP],b:['note',N2]}]});
    await page.route(SB+'/rest/v1/app_notes**',r=>{const q=decodeURIComponent(r.request().url());return q.includes(N2)&&q.includes('raw_text')?r.fulfill({status:500,json:{message:'QA'}}):r.fallback();});
    await openNotes(page);await openLink(page,{type:'org_record',ref:UP});await expect(record(page)).toBeVisible();
    await goKey(inRec(page),`note:${N2}`);
    await expect(notice(page,'노트를 열지 못했어요')).toBeVisible();await expect(record(page)).toBeVisible();
    await page.goBack();await expect(record(page)).toBeHidden();await list(page);
    expect(f.errors).toEqual([]);
  });

  test(`노트를 고치던 중 창에서 다른 노트를 누르면 먼저 묻고, [취소]면 쓰던 글과 창이 그대로 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{ties:[{a:['org_record',UP],b:['note',N2]}]});
    await openNotes(page);await openNote(page,N1);await detailOf(page).locator('[data-note-more]').dispatchEvent('click');await page.locator('#noteDocMenu').getByRole('button',{name:'수정',exact:true}).click();
    const text=detailOf(page).locator('[data-note-body-field] .ProseMirror');await expect(text).toBeVisible();await text.click();await page.keyboard.type('쓰던 말 ');
    await openLink(page,{type:'org_record',ref:UP});await expect(record(page)).toBeVisible();
    await goKey(inRec(page),`note:${N2}`);
    await expect(page.getByText('수정하던 노트를 저장하지 않고')).toBeVisible();
    await page.getByRole('button',{name:'취소',exact:true}).last().click();
    await expect(record(page)).toBeVisible();await expect(text).toContainText('쓰던 말');
    await goKey(inRec(page),`note:${N2}`);await page.getByRole('button',{name:'저장 안 함'}).click();
    await onNote(page,'가상 둘째 노트');await expect(record(page)).toBeHidden();
    expect(f.errors).toEqual([]);
  });

  test(`저장한 글 화면 안에서 다른 글의 밑줄로: 창이 다시 덮지 않고, 원문이 없으면 말로 알리고 그대로 (${width})`,async({page})=>{
    const A=U(8,601),B=U(8,602),H2=U(6,2),quote='문단 3: 가상 이야기';
    const items=[A,B].map((id,i)=>({id,url:`https://example.com/${i}`,title:`가상 글 ${i+1}`,site:'example.com',saved_at:'2026-10-01T01:00:00Z',read_at:'2026-10-01T02:00:00Z',body_state:'ok',body_at:'2026-10-01T01:00:10Z',business_area_id:null,updated_at:'2026-10-01T02:00:00Z'}));
    const f=await linkFixture(page,width,{highlights:[highlight(H1,{source_type:'reading',source_id:B,quote}),highlight(H2,{source_type:'reading',source_id:U(8,699),quote:'없는 글의 밑줄'})],ties:[{a:['org_record',UP],b:['highlight',H1]},{a:['org_record',UP],b:['highlight',H2]}]});
    await page.route('**/rest/v1/app_reading_items**',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('news_article_id')||q.get('outside_article_id'))return route.fulfill({json:[]});
      const want=(q.get('id')||'').match(/[0-9a-f-]{36}/g);return route.fulfill({json:items.filter(x=>!want||want.includes(x.id)).map(x=>(q.get('select')||'').includes('body')?{...x,body:`첫 문단\n\n${quote} 셋째 대목\n\n끝`}:x)});});
    await page.evaluate(()=>window.KPTUViewLoader.load('reading'));await page.evaluate(()=>window.KPTURouter.go('reading'));
    await page.waitForFunction(()=>!!window.KPTUReading?.open);await page.evaluate(id=>window.KPTUReading.open(id),A);
    await expect(page.locator('#readingView')).toContainText('첫 문단');
    await openLink(page,{type:'org_record',ref:UP});await expect(record(page)).toBeVisible();
    await goKey(inRec(page),`highlight:${H2}`);await expect(notice(page,'원래 기록이 없어요')).toBeVisible();await expect(record(page)).toBeVisible();
    await goKey(inRec(page),`highlight:${H1}`);
    await expect(page.locator(`#readingView mark.hl-mark[data-hl-id="${H1}"]`).first()).toBeInViewport();
    await page.waitForTimeout(400);await expect(record(page)).toBeHidden();
    // 두 칸(오른쪽만 바뀜)에서도 뒤로가기 한 번 = 누르던 창(전에는 기록 칸이 늘지 않아 돌아갈 길이 없었다).
    if(await page.evaluate(()=>matchMedia('(min-width: 761px)').matches)){await page.goBack();await expect(record(page)).toBeVisible();}
    expect(f.errors).toEqual([]);
  });

  test(`일정 창: 조직을 모두 해제한 것도 쓰던 수정, 그 위 기록 창에서 노트로 갈 때도 막는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임',{organizationIds:[O]})],ties:[{a:['event',E1],b:['note',N2]},{a:['event',E1],b:['org_record',UP]},{a:['org_record',UP],b:['note',N2]}]});
    await page.evaluate(()=>window.KPTUViewLoader.load('team'));await page.waitForFunction(()=>!!window.__KPTU_EDIT_GOOGLE_ORGS__);
    await openEvent(page,E1);
    await page.waitForFunction(()=>window.__KPTU_SELECTED_GOOGLE_EDIT_ORGS__?.().length===1);
    await page.evaluate(()=>window.__KPTU_EDIT_GOOGLE_ORGS__([],{areas:window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__()}));
    const links=ev(page).locator('#ciGoogleLinks');
    await goKey(links,`note:${N2}`);await expect(ev(page).locator('#ciGoogleStatus')).toContainText('먼저 저장해 주세요');await expect(ev(page)).toBeVisible();
    await goKey(links,`org_record:${UP}`);await expect(record(page)).toBeVisible(); // 위에 겹쳐 여는 것은 그대로
    await goKey(inRec(page),`note:${N2}`);await expect(notice(page,'일정에서 수정한 내용을 먼저 저장해 주세요')).toBeVisible();
    await expect(record(page)).toBeVisible();await expect(ev(page)).toBeVisible();
    // 되돌려 놓으면 간다. 뒤로 한 번 = 기록 창, 또 = 일정 창, 또 = 일정 화면.
    await page.evaluate(o=>window.__KPTU_EDIT_GOOGLE_ORGS__([o],{areas:window.__KPTU_SELECTED_GOOGLE_EDIT_AREAS__()}),O);
    await goKey(inRec(page),`note:${N2}`);await onNote(page,'가상 둘째 노트');await expect(ev(page)).toBeHidden();await expect(record(page)).toBeHidden();
    await page.goBack();await expect(record(page)).toBeVisible();
    await page.goBack();await expect(record(page)).toBeHidden();await expect(ev(page)).toBeVisible();await expect(ev(page).locator('#ciGoogleTitle')).toHaveValue('가상 준비 모임');
    await page.goBack();await expect(ev(page)).toBeHidden();await expect(page.locator('#calendarView')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test(`일정 → 기록 → 다른 일정: 그 일정이 맨 위, 닫기·뒤로 한 번에 한 칸씩 온 길 그대로 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임'),event(E2,'가상 다음 모임')],ties:[{a:['event',E1],b:['org_record',UP]},{a:['event',E2],b:['org_record',UP]}]});
    await openEvent(page,E1);
    await goKey(ev(page).locator('#ciGoogleLinks'),`org_record:${UP}`);await expect(record(page)).toBeVisible();
    await goKey(inRec(page),`event:${E2}`);await expect(ev(page).locator('#ciGoogleTitle')).toHaveValue('가상 다음 모임');
    const top=()=>page.evaluate(()=>[...document.querySelectorAll('.modal:not(.hidden)')].at(-1)?.id||'');
    await expect.poll(top).toBe('ciGoogleModal');
    await ev(page).locator('#ciGoogleClose').click();await expect.poll(top).toBe('kptuRecordSheet');await expect(ev(page).locator('#ciGoogleTitle')).toHaveValue('가상 준비 모임');
    await page.goBack();await expect.poll(top).toBe('ciGoogleModal');
    await page.goBack();await expect.poll(top).toBe('');await expect(page.locator('#calendarView')).toBeVisible();
    // 닫힌 창의 연결 줄은 떼고, 달력에서 다시 연 창은 (PC에서) 뒤로가기 칸을 쌓지 않는다.
    await expect(ev(page).locator('#ciGoogleLinks')).toBeHidden();expect(await ev(page).locator('#ciGoogleLinks').innerHTML()).toBe('');
    if(width>900){const was=await page.evaluate(()=>navigation.currentEntry.index);await page.evaluate(x=>window.KPTUCalendarEvents.open(x,'primary'),E1);await expect(ev(page)).toBeVisible();expect(await page.evaluate(()=>navigation.currentEntry.index)).toBe(was);}
    expect(f.errors).toEqual([]);
  });

  test(`일정 창의 연결 줄은 '보고할 일정' 뒤, 창이 뜰 때 자리가 있어 단추 줄이 밀리지 않는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임')]});
    let free;const held=new Promise(ok=>{free=ok;});await page.route('**/link-line.js*',async r=>{await held;await r.fallback();});
    await openEvent(page,E1);
    const tall=()=>ev(page).locator('#ciGoogleLinks').evaluate(e=>{const c=getComputedStyle(e);return Math.round(e.offsetHeight+parseFloat(c.marginTop)+parseFloat(c.marginBottom));});
    const before=await tall();expect(before).toBeGreaterThan(20);free();await expect(ev(page).locator('#ciGoogleLinks [data-link-add]')).toBeVisible();
    expect(await tall()).toBe(before);
    expect(await page.evaluate(()=>!!(document.querySelector('#ciGooglePlanRow').compareDocumentPosition(document.querySelector('#ciGoogleLinks'))&4))).toBe(true);
    expect(f.errors).toEqual([]);
  });

  test(`일정 제목이 늦거나 잠깐 안 돼도 다른 줄은 바로 서고, 그 줄은 '일정'으로 남아 누를 수 있다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임')],ties:[{a:['note',N1],b:['event',E1]},{a:['note',N1],b:['event',E2]},{a:['note',N1],b:['note',N2]}]});
    let free;const held=new Promise(ok=>{free=ok;});
    await page.route('**/functions/v1/google-calendar**',async r=>{const q=new URL(r.request().url()).searchParams;if(q.get('action')!=='event')return r.fallback();if(q.get('eventId')===E2)return r.fulfill({status:503,json:{error:'QA'}});await held;return r.fallback();});
    await openNotes(page);await openNote(page,N1);
    const box=linksOf(page);await expect(box.locator('.link-row')).toHaveCount(3);
    await expect(row(box,`note:${N2}`)).toContainText('가상 둘째 노트');await expect(row(box,`event:${E1}`).locator('.link-title')).toHaveText('일정');
    const at=await row(box,`note:${N2}`).boundingBox();free();
    await expect(row(box,`event:${E1}`)).toContainText('가상 준비 모임');expect((await row(box,`note:${N2}`).boundingBox()).y).toBe(at.y);
    await expect(row(box,`event:${E2}`)).toHaveAttribute('data-link-state','event');await expect(row(box,`event:${E2}`).locator('[data-link-go]')).toBeVisible();
    expect(f.errors).toEqual([]);
  });

  test(`메모 칸·본문 메모 줄: [연결하기]·연결 수, 지우면 남는다고 알리고 [되돌리기]는 연결도 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{memos:[memo(M1,{quote:'가상 첫 노트'})]});
    await openNotes(page);await openNote(page,N1);
    const cell=detailOf(page).locator(`[data-cm-row="${M1}"]`),items=page.locator('[role="menu"]:visible, .row-menu:visible').last();
    await cell.click({button:'right'});await expect(items).toContainText('연결하기');
    await pick(page,page.getByRole('menuitem',{name:'연결하기'}).or(page.getByRole('button',{name:'연결하기',exact:true})).last(),'note',[`note:${N2}`]);
    await expect.poll(()=>f.db.ties.length).toBe(1);await expect(cell.locator('[data-cm-ties]')).toHaveText('연결 1');
    // 본문 속 메모 줄도 같은 항목
    await detailOf(page).locator('.hl-memo-line').first().click({button:'right'});await expect(page.getByText('연결 1개 보기').last()).toBeVisible();
    await page.getByText('연결 1개 보기').last().click();await expect(inRec(page).locator('.link-row')).toContainText('가상 둘째 노트');
    await page.goBack();await expect(record(page)).toBeHidden();
    await cell.click({button:'right'});await page.getByText('메모 삭제',{exact:true}).last().click();
    await expect(page.getByText('연결한 곳에는 지워진 메모로 남아요')).toBeVisible();
    await page.getByRole('button',{name:'되돌리기'}).last().click();
    await expect.poll(()=>f.db.calls.filter(c=>c[0]==='move').length).toBe(1);
    expect(f.db.ties[0].a[1]).not.toBe(M1);
    expect(f.errors).toEqual([]);
  });

  test(`파일 창 머리 아래 메모 한 줄: 없으면 [+ 메모], 쓰면 그 글, [수정]은 아래 메모 칸에서 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{links:[{note_id:N1,document_id:D1}]});
    await openNotes(page);await openNote(page,N1);await goKey(linksOf(page),`document:${D1}`);
    const line=record(page).locator('[data-record-sheet-memoline]');
    await expect(line).toHaveText(/메모 없음\s*\+ 메모/);
    await line.getByRole('button',{name:'+ 메모'}).click();
    const box=record(page).locator('[data-cm-text]');await expect(box).toBeFocused();await box.fill('가상 고친 초안\n둘째 줄');
    await record(page).locator('[data-cm-save]').click();
    await expect(line.locator('.memo-th-line-text')).toHaveText(/^가상 고친 초안/);
    await line.getByRole('button',{name:'수정'}).click();
    const edit=record(page).locator('[data-cm-edit-text]');await expect(edit).toBeFocused();await edit.fill('가상 다시 고친 초안');await record(page).locator('[data-cm-edit-save]').click();
    await expect(line.locator('.memo-th-line-text')).toHaveText('가상 다시 고친 초안');
    expect(f.errors).toEqual([]);
  });

  test(`이은 노트를 휴지통에 넣고 되살리면 밑줄 ↔N이 따라온다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{highlights:[highlight(H1)],ties:[{a:['highlight',H1],b:['note',N2]}]});
    await openNotes(page);await openNote(page,N1);
    const mark=detailOf(page).locator(`mark.hl-mark[data-hl-id="${H1}"]`).first();await expect(mark).toHaveAttribute('data-tie','↔1');
    const other=f.tables.app_notes.find(n=>n.id===N2);
    other.deleted_at='2026-10-06T01:00:00Z';await page.evaluate(()=>window.dispatchEvent(new Event('kptu:basket-links-changed')));await expect(mark).not.toHaveAttribute('data-tie',/./);
    other.deleted_at=null;await page.evaluate(()=>window.dispatchEvent(new Event('kptu:basket-links-changed')));await expect(mark).toHaveAttribute('data-tie','↔1');
    expect(f.errors).toEqual([]);
  });
}

test('연결로 한 번 연 보고 창도, 다음에 다른 길로 열면 PC에서 뒤로가기 칸을 쌓지 않는다',async({page})=>{
  const f=await linkFixture(page,1280,{links:[{note_id:N1,meeting_id:R1}]});
  await openNotes(page);await openNote(page,N1);await goKey(linksOf(page),`meeting:${R1}`);await expect(report(page)).toBeVisible();
  await page.goBack();await expect(report(page)).toBeHidden();
  const was=await page.evaluate(()=>navigation.currentEntry.index);
  await page.evaluate(async id=>{const m=await import('/app/report-open.js');await m.openReport(id);},R2);await expect(report(page)).toBeVisible();
  expect(await page.evaluate(()=>navigation.currentEntry.index)).toBe(was);
  expect(f.errors).toEqual([]);
});
