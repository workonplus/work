// LINK-서로연결 둘째 화면 묶음(요청 #4325): 연결 줄의 일정 제목 — 지워진 일정 알아보기(실제 서버 답 모양)와 같은 일정을 되풀이해 묻지 않기. 서버·일정은 모두 가상.
import {test,expect} from '@playwright/test';
import {linkFixture,openNotes,openNote,onNote,linksOf,pick,N1,N2,R1} from './helpers/record-links-fixture.mjs';

const E1='evgasang0001',E2='evgasang0002',E3='evgasang0003',E4='evgasang0004';
// 화면 시계를 이때(2026-10-06 화 10:00 KST)로 굳히고 '오늘'도 여기서 센다 — 실제 날짜를 쓰면 시험 도중 자정(KST·UTC)을 넘길 때 자료의 오늘과 화면의 오늘이 갈린다.
const PAGE_NOW='2026-10-06T01:00:00Z';
test.beforeEach(async({page})=>{await page.clock.setFixedTime(new Date(PAGE_NOW))});
const day=new Date(Date.parse(PAGE_NOW)+3*86400000).toISOString().slice(0,10);
const event=(id,title,over={})=>({id,calendarId:'primary',title,start:`${day}T10:00:00+09:00`,end:`${day}T11:00:00+09:00`,allDay:false,recurring:false,files:[],location:'',description:'',organizationIds:[],...over});
const row=(page,id)=>linksOf(page).locator(`[data-link-key="event:${id}"]`);
const modal=page=>page.locator('#ciGoogleModal');
const asked=(f,id)=>f.db.calls.filter(c=>c[0]==='google'&&c[1]==='event'&&(!id||c[2]===id)).length;
const later=(page,ms)=>page.evaluate(ms=>{const now=Date.now.bind(Date);Date.now=()=>now()+ms;},ms);
// 노트 둘 사이를 오간다: 그때마다 연결 줄을 서버에서 다시 읽는다(ties 요청이 끝난 것까지 기다린다).
async function go(page,id,title){
  const read=page.waitForResponse(r=>r.url().includes('/rpc/app_ties_read')&&JSON.parse(r.request().postData()).p_refs.some(x=>x.ref===id));
  await page.evaluate(id=>window.KPTULinkOpen({type:'note',ref:id},{}),id);await onNote(page,title);await read;
}
const tie=(note,id)=>({a:['note',note],b:['event',id]});

for(const width of [412,1280]){
  test(`없는 일정만 '열 수 없음': 실제 서버의 404·410 글과 빈 껍데기. 로그인 풀림·잠깐 오류는 누를 수 있다 (${width})`,async({page})=>{
    const ids={ok:E1,gone404:E2,gone410:E3,shell:E4,auth:'evauth0001',login:'evlogin0001',busy:'evbusy0001',limit:'evlimit0001',perm:'evperm0001'};
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임')],ties:Object.values(ids).map(id=>tie(N1,id))});
    const says={[ids.gone410]:'Google Calendar 요청 실패 (410)',[ids.auth]:'Google 재인증이 필요합니다. (401)',[ids.login]:'Google 캘린더가 연결되지 않았습니다.',[ids.busy]:'Google Calendar 요청 실패 (503)',[ids.limit]:'Google Calendar 요청 실패 (429)',[ids.perm]:'Google Calendar 요청 실패 (403)'};
    const seen=[];
    await page.route('**/functions/v1/google-calendar**',r=>{
      const q=new URL(r.request().url()).searchParams,id=q.get('eventId');if(q.get('action')!=='event')return r.fallback();seen.push(id);
      if(id===ids.shell)return r.fulfill({json:{event:{id,title:'(제목 없음)',calendarId:'primary',files:[]},eventColors:{}}}); // Google이 취소된 일정을 200으로 준 것(서버는 status를 넘기지 않음)
      return says[id]?r.fulfill({status:400,json:{error:says[id]}}):r.fallback();
    });
    await openNotes(page);await openNote(page,N1);
    await expect(row(page,E1)).toContainText('가상 준비 모임');
    for(const id of [ids.gone404,ids.gone410,ids.shell]){
      await expect(row(page,id)).toHaveAttribute('data-link-state','closed');await expect(row(page,id)).toContainText('일정 (열 수 없음)');
      await expect(row(page,id).locator('[data-link-go]')).toHaveCount(0);await expect(row(page,id).locator('[data-link-x]')).toBeVisible();
    }
    await expect.poll(()=>new Set(seen).size).toBe(Object.keys(ids).length);
    for(const id of [ids.auth,ids.login,ids.busy,ids.limit,ids.perm]){
      await expect(row(page,id)).toHaveAttribute('data-link-state','event');await expect(row(page,id).locator('[data-link-go]')).toBeVisible();
    }
    expect(f.errors).toEqual([]);
  });

  test(`같은 일정은 5분 안에 다시 묻지 않는다: 노트를 오가고 잇고 끊어도 일정마다 한 번 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임'),event(E2,'가상 다음 모임'),event(E3,'가상 셋째 모임')],ties:[...[E1,E2,E3].map(id=>tie(N1,id)),tie(N2,E1)]});
    await openNotes(page);await openNote(page,N1);await expect(row(page,E3)).toContainText('가상 셋째 모임');
    await go(page,N2,'가상 둘째 노트');await expect(row(page,E1)).toContainText('가상 준비 모임');
    await go(page,N1,'가상 첫 노트');await expect(row(page,E2)).toContainText('가상 다음 모임');
    await pick(page,linksOf(page).locator('[data-link-add]'),'meeting',[`meeting:${R1}`]);
    await expect(linksOf(page).locator('.link-row')).toHaveCount(4);
    await row(page,E3).locator('[data-link-x]').click();await expect(linksOf(page).locator('.link-row')).toHaveCount(3);
    await expect.poll(()=>f.db.calls.some(c=>c[0]==='remove')).toBe(true);
    await go(page,N2,'가상 둘째 노트');await expect(row(page,E1)).toContainText('가상 준비 모임');await page.waitForTimeout(300);
    expect(asked(f)).toBe(3);
    // 5분이 지나면 다시 묻는다(바깥에서 바뀐 제목이 언젠가 맞게).
    await later(page,5*60000+1000);
    await go(page,N1,'가상 첫 노트');await expect.poll(()=>asked(f)).toBe(5);
    expect(f.errors).toEqual([]);
  });

  test(`이 앱에서 일정을 저장·삭제하면 그 일정만 다시 묻고 줄이 바로 맞는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{events:[event(E1,'가상 준비 모임'),event(E2,'가상 다음 모임')],ties:[tie(N1,E1),tie(N1,E2)]});
    await openNotes(page);await openNote(page,N1);await expect(row(page,E1)).toContainText('가상 준비 모임');await expect(row(page,E2)).toContainText('가상 다음 모임');
    const other=asked(f,E2);
    await row(page,E1).locator('[data-link-go]').click();await expect(modal(page).locator('#ciGoogleTitle')).toHaveValue('가상 준비 모임');await expect(modal(page).locator('#ciGoogleSave')).toBeEnabled();
    await modal(page).locator('#ciGoogleTitle').fill('가상 바뀐 모임');await modal(page).locator('#ciGoogleSave').click();
    await expect(modal(page)).toBeHidden();await expect(row(page,E1)).toContainText('가상 바뀐 모임');
    expect(asked(f,E2)).toBe(other);
    await row(page,E1).locator('[data-link-go]').click();await expect(modal(page).locator('#ciGoogleTitle')).toHaveValue('가상 바뀐 모임');await expect(modal(page).locator('#ciGoogleDelete')).toBeEnabled();
    await modal(page).locator('#ciGoogleDelete').click();await page.getByRole('button',{name:'삭제',exact:true}).last().click();
    await expect(row(page,E1)).toHaveAttribute('data-link-state','closed');expect(asked(f,E2)).toBe(other);
    expect(f.errors).toEqual([]);
  });

  test(`접혀 있으면 묻지 않고 펼 때 묻는다. '없음'은 오래 믿지 않는다 (${width})`,async({page})=>{
    const events=[event(E1,'가상 준비 모임')],f=await linkFixture(page,width,{events,ties:[tie(N1,E1),tie(N2,E1),tie(N2,E2)]});
    await openNotes(page);await openNote(page,N1);await expect(row(page,E1)).toContainText('가상 준비 모임');
    const toggle=linksOf(page).locator('[data-link-toggle]');await toggle.click();
    await go(page,N2,'가상 둘째 노트');await expect(linksOf(page).locator('[data-link-count]')).toHaveText('2');await page.waitForTimeout(300);
    expect(asked(f,E2)).toBe(0);
    await toggle.click();await expect(row(page,E2)).toHaveAttribute('data-link-state','closed');expect([asked(f,E1),asked(f,E2)]).toEqual([1,1]);
    events.push(event(E2,'가상 되살린 모임'));await later(page,31000);
    await go(page,N1,'가상 첫 노트');await go(page,N2,'가상 둘째 노트');
    await expect(row(page,E2)).toContainText('가상 되살린 모임');expect([asked(f,E1),asked(f,E2)]).toEqual([1,2]);
    expect(f.errors).toEqual([]);
  });
}

test('동시에 묻는 같은 일정은 요청 하나. 묻는 사이 바뀐 일정의 옛 답은 버리고, 작업공간이 바뀌면 비운다',async({page})=>{
  const events=[event(E1,'가상 준비 모임')],f=await linkFixture(page,1280,{events});
  let free,held=new Promise(ok=>{free=ok;}),count=0;
  await page.route('**/functions/v1/google-calendar**',async r=>{if(new URL(r.request().url()).searchParams.get('action')!=='event')return r.fallback();count++;const now={...events[0]};await held;return r.fulfill({json:{event:now,eventColors:{}}});});
  const read=()=>page.evaluate(async id=>{const m=await import('/app/link-store.js'),rows=[{type:'event',ref:id,calendar:'primary',state:'event'}];await Promise.all([m.readEventLines(rows),m.readEventLines(rows)]);return m.dressEvents(rows)[0].title;},E1);
  const title=()=>page.evaluate(async id=>(await import('/app/link-store.js')).dressEvents([{type:'event',ref:id,calendar:'primary',state:'event'}])[0].title,E1);
  const first=read();await expect.poll(()=>count).toBe(1);await page.waitForTimeout(200);expect(count).toBe(1);
  // 묻는 사이 저장: 옛 답은 남기지 않는다.
  await page.evaluate(async id=>{(await import('/app/link-store.js')).staleEvents(id);},E1);
  events[0]=event(E1,'가상 바뀐 모임');free();expect(await first).toBe('');
  expect(await read()).toContain('가상 바뀐 모임');expect(count).toBe(2);
  expect(await read()).toContain('가상 바뀐 모임');expect(count).toBe(2);
  await page.evaluate(()=>{const c=window.KPTURuntime.context.read();window.KPTURuntime.context.set({...c,workspace:{...c.workspace,id:'other'}});});
  expect(await title()).toBe('');
  expect(f.errors).toEqual([]);
});
