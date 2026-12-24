import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {openKindMenu,basketKindButton} from './helpers/basket-kind.mjs';
import {expectProjectTitle} from './helpers/screen-title.mjs';
// LINK-서로연결 1-나(요청 #4325, 설계 docs/design/highlight-note-link.md 9-1·10절): 노트 머리 '놓인 곳' 칩.
// 노트가 놓인 조직·사업(app_record_links 확정 줄)을 두 글자 꼬리표 칩으로 본문 위에 보이고, 누르면 그 화면, 뒤로가기 한 번이면 그 노트.
// 놓인 곳이 없으면 줄·안내 없음. DB 변경 없음. 이름은 모두 지어낸 것이다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-10-06T01:00:00Z';
const U=(a,n)=>`${a}0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const O=U(3,1),P=U(2,1),PA=U(2,2),N1=U(7,1),N2=U(7,2);
const note=(id,title,body='가상 본문 첫 줄')=>({id,workspace_id:'w',kind:'note',title,raw_text:body,doc:null,attachments:[],ai_export_allowed:true,archived_at:null,occurred_at:stamp,created_at:stamp,updated_at:stamp,tags:[],metadata:{},parent_note_id:null,record_kind:null});
const link=(n,note_id,over)=>({id:U(8,n),workspace_id:'w',note_id,organization_id:null,project_id:null,status:'confirmed',summary:null,...over});

async function fixture(page,width,{body='가상 본문 첫 줄',height}={}){
  await page.setViewportSize({width,height:height||(width>900?800:900)});
  await openHome(page);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const space=(id,name,status='active')=>({id,workspace_id:'w',owner_id:'home-test',created_by:'home-test',name,status,visibility:'private',sort_order:10,parent_id:null,created_at:stamp,updated_at:stamp,metadata:{project_system:'v2'}});
  const tables={
    app_spaces:[space(P,'가상 임금 교섭'),space(PA,'가상 지난 행사','archived')],
    app_suborganizations:[{id:O,workspace_id:'w',name:'가상지부',active:true,created_by:'home-test'}],
    app_suborganization_assignees:[{organization_id:O,user_id:'home-test'}],
    app_notes:[note(N1,'가상 놓인 노트',body),note(N2,'가상 외톨이 노트')],
    // 놓인 곳: 조직·사업·보관한 사업. 제안 줄(확정 아님)은 보이지 않는다.
    app_record_links:[link(1,N1,{project_id:P}),link(2,N1,{organization_id:O}),link(3,N1,{project_id:PA}),link(4,N2,{organization_id:O,status:'suggested'})],
    app_documents:[],app_project_modules:[],app_project_workstreams:[],app_project_progress_updates:[],app_project_milestones:[],app_project_comments:[],app_suborganization_updates:[],
  };
  const matching=(rows,query)=>rows.filter(row=>[...query].every(([key,value])=>!(key in row)||(value.startsWith('eq.')?String(row[key]??'')===value.slice(3):value.startsWith('in.(')?value.slice(4,-1).split(',').includes(String(row[key])):value==='is.null'?row[key]==null:value==='not.is.null'?row[key]!=null:true)));
  await page.route(SB+'/rest/v1/**',async route=>{
    const req=route.request(),url=new URL(req.url()),table=url.pathname.split('/').pop();
    if(req.method()!=='GET'||!Object.hasOwn(tables,table))return route.fallback();
    let rows=matching(tables[table],url.searchParams);
    if(table==='app_record_links'){
      if(url.searchParams.has('google_task_id'))rows=[];
      rows=rows.map(r=>{const s=tables.app_spaces.find(x=>x.id===r.project_id),o=tables.app_suborganizations.find(x=>x.id===r.organization_id);
        return {...r,note:tables.app_notes.find(n=>n.id===r.note_id),project:s?{name:s.name,status:s.status}:null,organization:o?{name:o.name}:null};});
    }
    const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||rows.length||1);
    return route.fulfill({json:rows.slice(offset,offset+limit)});
  });
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
  await expect(page.locator(`[data-note-row="${N1}"]`).first()).toBeVisible();
  return {errors};
}
const detailOf=page=>page.locator('[data-note-detail]');
const openNote=async(page,id)=>{await page.locator(`[data-note-row="${id}"]`).first().click();await expect(detailOf(page)).toBeVisible();await expect(detailOf(page).locator('[data-basket-read-text]')).toContainText('가상 본문');};
const stillOnNote=async page=>{await expect(detailOf(page).locator('[data-basket-read-text]')).toBeVisible();await expect(detailOf(page).locator('[data-note-place="organization"]')).toBeVisible();};

for(const width of [412,1280])test(`놓인 곳 칩: 본문 위에 조직·사업, 눌러 열고 뒤로가기 한 번이면 그 노트 (${width})`,async({page})=>{
  const f=await fixture(page,width),d=detailOf(page);
  await openNote(page,N1);
  const places=d.locator('[data-note-places]');
  await expect(places).toBeVisible();
  await expect(places).toContainText('놓인 곳');
  // 조직 먼저, 두 글자 꼬리표 + 이름. 보관한 사업은 글자만(열 화면 없음).
  await expect(places.locator('.basket-chip')).toHaveText(['조직가상지부','사업가상 임금 교섭','사업가상 지난 행사']);
  await expect(places.locator('button[data-note-place]')).toHaveCount(2);
  const top=await places.boundingBox(),body=await d.locator('[data-basket-read-text]').boundingBox();
  expect(top.y+top.height).toBeLessThanOrEqual(body.y+1);
  // 정보 줄에는 같은 곳을 다시 보이지 않고, '연결 없음'·'분류 완료' 글도 덧붙이지 않는다.
  await expect(d.locator('[data-note-meta] .basket-chip')).toHaveCount(0);
  await expect(d.locator('[data-note-meta] .basket-state-text')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);

  await places.locator('[data-note-place="organization"]').click();
  await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText('가상지부');
  await page.goBack();
  await expect(page.locator('#wdModal')).toBeHidden();await stillOnNote(page);

  // 키보드: 칩에서 Enter.
  await places.locator('[data-note-place="project"]').focus();await page.keyboard.press('Enter');
  await expect(page.locator('#ps3DetailModal')).toBeVisible();await expectProjectTitle(page,'가상 임금 교섭',{contains:true});
  await page.goBack();
  await expect(page.locator('#ps3DetailModal')).toBeHidden();await expect(page.locator('#areaWindow')).toBeHidden();await stillOnNote(page);
  expect(f.errors).toEqual([]);
});

test('놓인 곳 끝 [+ 조직·사업]은 [연결하기]와 같은 고르기를 연다',async({page})=>{
  const f=await fixture(page,412),d=detailOf(page);
  await openNote(page,N1);
  await d.locator('[data-note-place-add]').click();
  await expect(d.locator('[data-manual-link]')).toBeVisible();
  expect(f.errors).toEqual([]);
});

test('놓인 곳이 없으면 줄도 안내도 없다(확정 전 제안은 세지 않음)',async({page})=>{
  const f=await fixture(page,412),d=detailOf(page);
  await openNote(page,N2);
  await expect(d.locator('[data-note-places]')).toBeHidden();
  await expect(d.locator('[data-note-place-add]')).toHaveCount(0);
  await expect(d.locator('[data-note-read]')).not.toContainText('놓인 곳');
  await expect(d.locator('[data-note-meta]')).not.toContainText('연결 없음');
  expect(f.errors).toEqual([]);
});

// 화면보다 긴 노트도 열 때는 맨 위(칩이 보이는 자리)에서 시작한다.
const LONG=Array.from({length:60},(_,i)=>`가상 본문 ${i+1}째 줄`).join('\n\n');
const inView=page=>page.evaluate(()=>{const r=document.querySelector('[data-note-places]').getBoundingClientRect(),h=document.querySelector('[data-note-detail] .basket-detail-head').getBoundingClientRect();return {top:r.top,bottom:r.bottom,head:h.top<0?0:h.bottom,vh:window.innerHeight,y:window.scrollY};});
for(const [width,height] of [[412,900],[720,840],[884,1000],[1280,800]])test(`긴 노트를 열면 '놓인 곳' 줄이 화면 안 (${width})`,async({page})=>{
  const f=await fixture(page,width,{body:LONG,height});
  await openNote(page,N1);await expect(detailOf(page).locator('[data-note-places]')).toBeVisible();await page.waitForTimeout(600);
  const r=await inView(page);
  expect(r.top,JSON.stringify(r)).toBeGreaterThanOrEqual(r.head-1);expect(r.bottom).toBeLessThanOrEqual(r.vh);
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280])test(`조직 칩에서 뒤로 오면 읽던 스크롤 그대로 (${width})`,async({page})=>{
  const f=await fixture(page,width,{body:LONG}),d=detailOf(page);
  await openNote(page,N1);await page.waitForTimeout(600);
  await page.evaluate(()=>window.scrollTo({top:10,behavior:'instant'}));
  await d.locator('[data-note-place="organization"]').click();
  await expect(page.locator('#wdTitle')).toHaveText('가상지부');await expect(page.locator('#wdModal')).toBeVisible();
  await page.goBack();
  await expect(page.locator('#wdModal')).toBeHidden();await stillOnNote(page);
  await expect.poll(()=>page.evaluate(()=>window.scrollY)).toBe(10);
  await page.waitForTimeout(600);expect(await page.evaluate(()=>window.scrollY)).toBe(10);
  expect(f.errors).toEqual([]);
});

for(const width of [412,1280])test(`남기지 않은 메모가 있을 때 조직 칩: [나가기]면 그 조직이 열린다 (${width})`,async({page})=>{
  const f=await fixture(page,width),d=detailOf(page);
  await openNote(page,N1);
  await d.locator('[data-note-comments] textarea').fill('남기지 않은 가상 메모');
  await d.locator('[data-note-place="organization"]').click();
  const ask=page.getByRole('button',{name:'나가기',exact:true});
  await expect(ask).toBeVisible();await ask.click();
  await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText('가상지부');
  // 확인 창을 거쳐도 뒤로 한 번이면 그 노트(요청 #4973: 라우터 openFrom이 [나가기] 뒤까지 이어 준다).
  await page.goBack();
  await expect(page.locator('#wdModal')).toBeHidden();
  await stillOnNote(page);
  expect(f.errors).toEqual([]);
});

test('[나가기] 대신 남으면, 나중에 조직·사업 메뉴로 가도 그 조직이 저절로 열리지 않는다',async({page})=>{
  const f=await fixture(page,412),d=detailOf(page);
  await openNote(page,N1);
  await d.locator('[data-note-comments] textarea').fill('남기지 않은 가상 메모');
  await d.locator('[data-note-place="organization"]').click();
  await expect(page.getByRole('button',{name:'나가기',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button',{name:'나가기',exact:true})).toBeHidden();
  await d.locator('[data-note-comments] textarea').fill('');
  await page.evaluate(()=>window.KPTURouter.go('team'));
  await expect(page.locator('#soOrganizationList')).toBeVisible();await page.waitForTimeout(600);
  await expect(page.locator('#wdModal')).toBeHidden();
  expect(f.errors).toEqual([]);
});

test('칩이 두 줄이어도 윗줄 칩은 맨 아래 끝까지 윗줄 칩이 눌린다',async({page})=>{
  await fixture(page,412);await openNote(page,N1);
  const hit=await page.evaluate(()=>{
    const row=document.querySelector('[data-note-places]'),first=row.querySelector('[data-note-place="organization"]');
    row.style.maxWidth='200px'; // 칩이 줄마다 하나씩 놓이게
    const chips=[...row.querySelectorAll('.basket-chip')],r=first.getBoundingClientRect(),next=chips[1].getBoundingClientRect();
    return {wrapped:next.top>r.bottom,taken:[r.bottom-1,r.bottom-4].map(y=>document.elementFromPoint(r.left+r.width/2,y)?.closest('[data-note-place]')!==first)};
  });
  expect(hit).toEqual({wrapped:true,taken:[false,false]});
});

// #4979: 쓰던 글 물음창이 떠 있을 때 뒤로가기 = 물음창만 닫기([머물기]와 같음). 아래 노트·쓰던 글·기록 칸은 그대로.
for(const width of [412,1280])test(`쓰던 글 물음창이 떠 있을 때 뒤로가기: 물음창만 닫히고 노트는 그대로 (${width})`,async({page})=>{
  const f=await fixture(page,width),d=detailOf(page),box=d.locator('[data-note-comments] textarea');
  await openNote(page,N1);
  await box.fill('남기지 않은 가상 메모');
  const at=await page.evaluate(()=>navigation.currentEntry.index);
  await page.evaluate(()=>{window.__opened=0;window.__answer=undefined;void window.KPTURouter.openFrom('team',()=>{window.__opened++;return true;}).then(v=>{window.__answer=v;});});
  const leave=page.getByRole('button',{name:'나가기',exact:true});
  await expect(leave).toBeVisible();
  await page.goBack();
  await expect(leave).toBeHidden();
  await expect.poll(()=>page.evaluate(()=>window.__answer)).toBe(null);
  await page.waitForTimeout(400);
  await stillOnNote(page);
  await expect(box).toHaveValue('남기지 않은 가상 메모');
  expect(await page.evaluate(()=>[window.__opened,window.KPTURouter.current,navigation.currentEntry.index])).toEqual([0,await page.evaluate(()=>window.KPTURouter.current),at]);
  // 그 뒤에도 물음은 다시 뜨고 [나가기]가 된다(멈추지 않음).
  await page.evaluate(()=>{window.__answer=undefined;void window.KPTURouter.openFrom('team',()=>{window.__opened++;return true;}).then(v=>{window.__answer=v;});});
  await leave.click();
  await expect.poll(()=>page.evaluate(()=>window.__answer)).toBe(true);
  expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('team');
  expect(f.errors).toEqual([]);
});

// 요청 #4973: 라우터 openFrom 자체 — 쓰던 글 물음 뒤 [머물기]면 null(열지 않음·글 그대로), [나가기]면 open()을 부르고 뒤로 한 번에 그 노트.
for(const width of [412,1280])test(`openFrom: 쓰던 글 확인 뒤 [머물기]는 null, [나가기]는 열고 뒤로 한 번에 제자리 (${width})`,async({page})=>{
  const f=await fixture(page,width),d=detailOf(page),box=d.locator('[data-note-comments] textarea');
  await openNote(page,N1);
  await box.fill('남기지 않은 가상 메모');
  const start=()=>page.evaluate(()=>{window.__opened=0;window.__answer=undefined;void window.KPTURouter.openFrom('team',()=>{window.__opened++;return true;}).then(v=>{window.__answer=v;});});
  await start();
  await page.getByRole('button',{name:'머물기',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__answer)).toBe(null);
  expect(await page.evaluate(()=>window.__opened)).toBe(0);
  await expect(box).toHaveValue('남기지 않은 가상 메모');
  const at=await page.evaluate(()=>navigation.currentEntry.index);
  await start();
  await page.getByRole('button',{name:'나가기',exact:true}).click();
  await expect.poll(()=>page.evaluate(()=>window.__answer)).toBe(true);
  expect(await page.evaluate(()=>[window.__opened,window.KPTURouter.current,navigation.currentEntry.index])).toEqual([1,'team',at+1]);
  await page.goBack();
  await stillOnNote(page);
  expect(await page.evaluate(()=>navigation.currentEntry.index)).toBe(at);
  expect(f.errors).toEqual([]);
});
