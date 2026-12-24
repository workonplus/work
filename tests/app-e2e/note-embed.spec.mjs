// NOTE-기록넣기 06·07·08(요청 #4980): 노트 본문에 넣은 기록 — 보기(세 모양·상태·요청 한 번), 넣기(목록·칸·메뉴·빼기), 저장 뒤 저절로 잇기.
// 운영자 기능 키(full_app)가 있는 작업공간에서만 보인다. 서버·이름은 모두 가상.
import {test,expect} from '@playwright/test';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {asUser} from './helpers/session-login.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {linkFixture,openNotes,openNote,linksOf,N1,N2,O,R1,UP,U,SB} from './helpers/record-links-fixture.mjs';

const stamp='2026-10-06T01:00:00Z',NE=U(7,20),NX=U(7,21),RD=U('c',1),GONE=U('c',9);
const para=text=>({type:'paragraph',content:[{type:'text',text}]});
const embed=(kind,id,look)=>({type:'record_embed',attrs:{kind,id,...(look?{look}:{})}});
const ed=content=>({v:'ed1',doc:{type:'doc',content}});
const HOME={features:[...OPERATOR_MENU_FEATURES,'full_app']};
const withEmbeds=(over={})=>({id:NE,workspace_id:'w',kind:'note',title:'가상 넣은 노트',raw_text:'앞 본문\n[넣은 기록]\n끝 본문',attachments:[],ai_export_allowed:true,archived_at:null,deleted_at:null,occurred_at:stamp,created_at:stamp,updated_at:stamp,tags:[],metadata:{},parent_note_id:null,record_kind:null,record_ref:null,
  doc:ed([para('앞 본문'),embed('org_record',UP),embed('note',N2,'line'),embed('meeting',R1,'full'),embed('reading',GONE),embed('note',NE),para('끝 본문')]),...over});
// 가짜 app_embed_read·app_embed_pick: 물은 차례대로 답하고 요청을 센다. 모르는 것은 gone.
async function embedServer(page,{fail=false}={}){
  const calls={read:[],pick:[]};
  const rows={[`org_record.${UP}`]:{state:'live',title:'가상지부 · 가상 간담회 기록',at:stamp,rev:stamp,head:'가상 간담회 기록 첫 줄\n둘째 줄',more:false},
    [`meeting.${R1}`]:{state:'live',title:'가상 교섭 회의',at:stamp,rev:stamp,head:'가상 보고 결과',more:false,doc:ed([para('가상 보고 결과 전체 글')])},
    [`reading.${RD}`]:{state:'live',title:'가상 저장 글',sub:'가상 신문',at:stamp,rev:stamp,head:'가상 저장 글 앞머리',more:false}};
  await page.route(SB+'/rest/v1/rpc/app_embed_read',route=>{
    const refs=route.request().postDataJSON().p_refs;calls.read.push(refs);
    if(fail)return route.fulfill({status:500,json:{message:'QA failure'}});
    return route.fulfill({json:{rows:refs.map(r=>({type:r.type,ref:r.ref,...(rows[`${r.type}.${r.ref}`]||{state:'gone'})}))}});
  });
  await page.route(SB+'/rest/v1/rpc/app_embed_pick',route=>{
    const b=route.request().postDataJSON();calls.pick.push(b);
    const all=[{type:'org_record',ref:UP,title:'가상지부 · 가상 간담회 기록',at:stamp},{type:'meeting',ref:R1,title:'가상 교섭 회의',at:stamp},{type:'reading',ref:RD,title:'가상 저장 글',at:stamp}];
    const q=String(b.p_q||'').replace(/\s+/g,'');
    return route.fulfill({json:{rows:all.filter(r=>(!b.p_kind||r.type===b.p_kind)&&(!q||r.title.replace(/\s+/g,'').includes(q)))}});
  });
  return calls;
}
const card=(page,kind,id)=>page.locator(`[data-basket-read-text] .ed-embed[data-embed-kind="${kind}"][data-embed-id="${id}"]`);

for(const width of [412,1280]){
  test(`보기: 세 모양과 상태, 한 노트의 칸은 요청 한 번, 옆으로 넘치지 않는다 (${width})`,async({page})=>{
    const f=await linkFixture(page,width,{notes:[withEmbeds()],home:HOME});
    const calls=await embedServer(page);
    await openNotes(page);await openNote(page,NE);
    // 앞 몇 줄(처음 모양): 꼬리표·제목·앞 글
    await expect(card(page,'org_record',UP)).toHaveAttribute('data-embed-state','live');
    await expect(card(page,'org_record',UP).locator('.ed-embed-title')).toHaveText('가상지부 · 가상 간담회 기록');
    await expect(card(page,'org_record',UP).locator('.link-kind')).toHaveText('조직');
    await expect(card(page,'org_record',UP).locator('.ed-embed-headtext')).toContainText('가상 간담회 기록 첫 줄');
    // 제목 줄·꺾쇠는 노트 화면의 버튼 모양(테두리·가운데 정렬)을 입지 않는다
    const looks=await card(page,'org_record',UP).evaluate(el=>{const line=el.querySelector('.ed-embed-line'),fold=el.querySelector('.ed-embed-fold'),l=getComputedStyle(line);return{border:l.borderTopWidth,fold:getComputedStyle(fold).borderTopColor,left:Math.round(line.firstElementChild.getBoundingClientRect().left-line.getBoundingClientRect().left)};});
    expect(looks.border).toBe('0px');expect(looks.left).toBe(0);expect(looks.fold).toBe('rgba(0, 0, 0, 0)');
    // 한 줄: 화면이 가진 노트(요청 없음), 글 없음
    await expect(card(page,'note',N2).locator('.ed-embed-title')).toHaveText('가상 둘째 노트');
    await expect(card(page,'note',N2).locator('.ed-embed-body')).toHaveCount(0);
    // 전체 글
    await expect(card(page,'meeting',R1).locator('.ed-embed-body')).toContainText('가상 보고 결과 전체 글');
    // 상태: 지워짐(종류만), 자기 자신
    await expect(card(page,'reading',GONE)).toContainText('지워진 저장한 글');
    await expect(card(page,'note',NE)).toContainText('지금 보는 이 노트');
    // 요청은 한 번에 모아(노트는 묻지 않는다)
    expect(calls.read.length).toBe(1);
    expect(calls.read[0].map(r=>r.type).sort()).toEqual(['meeting','org_record','reading']);
    expect(calls.read[0].find(r=>r.type==='meeting').full).toBe(true);
    // 본문 글은 그대로, 옆으로 넘치지 않는다
    await expect(page.locator('[data-basket-read-text]')).toContainText('끝 본문');
    const wide=await page.locator('[data-basket-read-text]').evaluate(el=>[...el.querySelectorAll('.ed-embed')].every(c=>c.getBoundingClientRect().right<=el.getBoundingClientRect().right+1));
    expect(wide).toBe(true);
    // 펴기 꺾쇠: 한 줄 ↔ 앞 몇 줄(보는 동안만)
    await card(page,'org_record',UP).locator('[data-embed-fold]').click();
    await expect(card(page,'org_record',UP).locator('.ed-embed-body')).toHaveCount(0);
    await card(page,'org_record',UP).locator('[data-embed-fold]').click();
    await expect(card(page,'org_record',UP).locator('.ed-embed-headtext')).toBeVisible();
    expect(calls.read.length).toBe(1);
    expect(f.errors).toEqual([]);
  });
}

// 노트 읽기 체크(note-read-check.js)와 만나는 자리: 넣은 기록 전체 글 안의 체크 줄은 다른 기록의 것이라 누르는 칸이 아니고, 늦게 채워져도 이 노트의 줄 차례를 밀지 않는다.
test('넣은 기록 안에 체크 줄이 있어도, 이 노트의 체크는 누른 그 줄만 저장된다',async({page})=>{
  const li=(text,checked=false)=>({type:'list_item',attrs:{checked},content:[para(text)]}),checks=(...rows)=>({type:'bullet_list',attrs:{marker:'check'},content:rows});
  const f=await linkFixture(page,1280,{notes:[withEmbeds({raw_text:'앞 본문\n내 첫 줄\n내 둘째 줄',doc:ed([para('앞 본문'),embed('meeting',R1,'full'),checks(li('내 첫 줄'),li('내 둘째 줄'))])})],home:HOME});
  await embedServer(page);
  await page.route(SB+'/rest/v1/rpc/app_embed_read',route=>route.fulfill({json:{rows:route.request().postDataJSON().p_refs.map(r=>({type:r.type,ref:r.ref,state:'live',title:'가상 교섭 회의',at:stamp,rev:stamp,head:'남의 줄',more:false,doc:ed([checks(li('남의 첫 줄'),li('남의 둘째 줄'))])}))}}));
  const sent=[];page.on('request',r=>{if(r.method()==='PATCH'&&r.url().includes('app_notes'))sent.push(r.postDataJSON());});
  await openNotes(page);await openNote(page,NE);
  const body=page.locator('[data-basket-read-text]');
  await expect(card(page,'meeting',R1)).toContainText('남의 둘째 줄');
  await expect(body.locator('.ed-check-btn')).toHaveCount(2);
  await expect(card(page,'meeting',R1).locator('.ed-check-btn')).toHaveCount(0);
  await body.locator('li',{hasText:'내 첫 줄'}).locator('.ed-check-btn').click();
  await expect.poll(()=>sent.filter(b=>b.doc).length).toBe(1);
  const list=sent.find(b=>b.doc).doc.doc.content.find(n=>n.type==='bullet_list');
  expect(list.content.map(n=>!!n.attrs?.checked)).toEqual([true,false]);
  expect(f.errors||[]).toEqual([]);
});

test('읽기 실패: 본문 글은 그대로, 칸에 불러오지 못했어요 + [다시]',async({page})=>{
  await linkFixture(page,1280,{notes:[withEmbeds()],home:HOME});
  const calls=await embedServer(page,{fail:true});
  await openNotes(page);await openNote(page,NE);
  await expect(card(page,'org_record',UP)).toContainText('불러오지 못했어요');
  await expect(card(page,'org_record',UP).locator('[data-embed-retry]')).toBeVisible();
  await expect(card(page,'note',N2).locator('.ed-embed-title')).toHaveText('가상 둘째 노트'); // 노트는 화면이 가진 글로
  await expect(page.locator('[data-basket-read-text]')).toContainText('끝 본문');
  expect(calls.read.length).toBeGreaterThan(0);
});

test('운영자 기능 키가 없으면: 칸을 그리지 않고 서버에 묻지 않으며, 넣는 입구는 [노트 연결] 그대로',async({page})=>{
  asUser(page); // 시험 계정은 기본이 운영자(전체 기능)라, 키 없는 계정은 로그인 전에 이렇게 정한다
  await linkFixture(page,1280,{notes:[withEmbeds()]});
  const calls=await embedServer(page);
  await openNotes(page);await openNote(page,NE);
  await expect(page.locator('[data-basket-read-text]')).toContainText('끝 본문');
  await expect(page.locator('[data-basket-read-text] .ed-embed')).toHaveCount(0);
  expect(calls.read).toEqual([]);
  await noteMenuAction(page,'data-note-edit',{width:1280});
  await expect(page.locator('[data-note-detail] [data-note-body-field] .ProseMirror')).toBeVisible();
  await expect(page.locator('[data-note-detail] [data-ed-cmd="noteLink"]').first()).toHaveText('노트 연결');
  expect(calls.pick).toEqual([]);
});

test('넣기: [기록 넣기] 목록 → 빈 줄에는 칸, 글 중간 [[는 이름만 → 저장 뒤 연결 줄에 저절로, 빼면 알림 [되돌리기]',async({page})=>{
  test.setTimeout(90000);
  const f=await linkFixture(page,1280,{home:HOME});
  const calls=await embedServer(page),writes=[];
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async route=>{
    const req=route.request();if(req.method()!=='PATCH')return route.fallback();
    const q=new URL(req.url()).searchParams,body=req.postDataJSON(),row=f.tables.app_notes.find(n=>'eq.'+n.id===q.get('id'));
    if(!row||(q.get('updated_at')&&'eq.'+row.updated_at!==q.get('updated_at')))return route.fulfill({json:[]});
    writes.push(body);Object.assign(row,body,{updated_at:`2026-10-06T02:00:${String(writes.length).padStart(2,'0')}Z`});
    return route.fulfill({json:[structuredClone(row)]});
  });
  await openNotes(page);await openNote(page,N1);
  await noteMenuAction(page,'data-note-edit',{width:1280});
  const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror'),pop=page.locator('.ed-notelink');
  await expect(field).toBeVisible();
  // 입구: 도구 줄의 [노트 연결] 자리가 [기록 넣기]
  const tool=page.locator('[data-note-detail] [data-ed-cmd="noteLink"]').first();
  await expect(tool).toHaveText('기록 넣기');
  await field.click();await page.keyboard.press('Control+End');await page.keyboard.press('Enter');
  if(!(await tool.isVisible()))await page.locator('[data-note-detail] .ed-tools [data-ed-cmd="gMore"]').click(); // 넓은 화면은 더 보기(⋯) 안
  await tool.click();
  await expect(pop).toBeVisible();await expect(pop.locator('.ed-notelink-find')).toBeFocused();
  await expect(pop.locator('[data-ed-embed-chip]')).toHaveText(['전체','노트','조직 기록','사업 보고','저장한 글']);
  await expect(pop.locator(`[data-ed-note-link="org_record.${UP}"]`)).toContainText('가상지부 · 가상 간담회 기록');
  await expect(pop.locator(`[data-ed-note-link="note.${N1}"]`)).toHaveCount(0); // 지금 노트는 없다
  // 칩으로 거르기, 찾기
  await pop.locator('[data-ed-embed-chip="meeting"]').click();
  await expect(pop.locator('[data-ed-note-link]')).toHaveCount(1);
  await pop.locator('[data-ed-embed-chip=""]').click();
  await pop.locator('.ed-notelink-find').fill('간담회');
  await expect(pop.locator(`[data-ed-note-link="org_record.${UP}"]`)).toBeVisible();
  await expect(pop.locator('.ed-notelink-new')).toContainText('새 노트 ‘간담회’ 만들어 넣기');
  await page.keyboard.press('Enter'); // 맨 위 줄 = 조직 기록
  await expect(pop).toBeHidden();
  // 빈 줄에 넣으면 칸(앞 몇 줄)
  const block=field.locator(`.ed-embed[data-embed-kind="org_record"][data-embed-id="${UP}"]`);
  await expect(block).toHaveCount(1);await expect(block.locator('.ed-embed-title')).toHaveText('가상지부 · 가상 간담회 기록');
  await expect(block).toHaveAttribute('data-embed-show','mid');
  // 글 중간 [[ = 이름만(기록 주소 링크)
  await field.locator('p').first().click();await page.keyboard.press('End');
  await page.keyboard.type(' 참고 [[교섭');
  await expect(pop.locator(`[data-ed-note-link="meeting.${R1}"]`)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(field.locator('a').filter({hasText:'가상 교섭 회의'})).toHaveCount(1);
  await expect(field.locator('.ed-embed')).toHaveCount(1);
  // 칸 메뉴: 원본 열기 / 한 줄 · 앞 몇 줄 · 전체 글 / 빼기 — 모양을 바꾸면 그 자리에서 바뀐다
  await block.locator('[data-embed-more]').click();
  const menu=page.locator('.ed-block-menu:not([hidden])');
  await expect(menu.locator('button')).toHaveText(['원본 열기','한 줄','앞 몇 줄','전체 글','빼기']);
  await menu.locator('button',{hasText:'한 줄'}).click();
  await expect(block).toHaveAttribute('data-embed-show','line');
  // 저장: 칸과 이름 링크가 본문에, 저장 뒤 조직 기록은 app_tie_add, 사업 보고는 app_record_links로 이어진다
  await page.locator('[data-note-detail] [data-note-save]').click();
  await expect.poll(()=>writes.length).toBe(1);
  const saved=JSON.stringify(writes[0].doc);
  expect(saved).toContain(`"type":"record_embed","attrs":{"kind":"org_record","id":"${UP}","look":"line"}`);
  expect(saved).toContain(`rec=meeting.${R1}`);
  expect(writes[0].doc.g).toBe(2);
  expect(writes[0].raw_text).toContain('[넣은 기록]');
  await expect.poll(()=>f.db.calls.filter(c=>c[0]==='add').length).toBe(1);
  expect(f.db.calls.find(c=>c[0]==='add')).toEqual(['add',{type:'note',ref:N1},{type:'org_record',ref:UP}]);
  await expect.poll(()=>f.db.calls.filter(c=>c[0]==='link').length).toBe(1);
  expect(f.db.calls.find(c=>c[0]==='link')[1]).toMatchObject({note_id:N1,meeting_id:R1});
  await expect(linksOf(page).locator(`[data-link-key="org_record:${UP}"]`)).toBeVisible();
  // 다시 고쳐서 빼기 → 알림 [되돌리기] → 같은 자리로. 그대로 저장해도 다시 잇지 않는다.
  await noteMenuAction(page,'data-note-edit',{width:1280});
  await expect(block).toHaveCount(1);
  await block.locator('[data-embed-more]').click();
  await page.locator('.ed-block-menu:not([hidden]) button',{hasText:'빼기'}).click();
  await expect(block).toHaveCount(0);
  const notice=page.locator('.kptu-notice').filter({hasText:'노트에서 뺐어요. 원본은 그대로예요.'});
  await expect(notice).toBeVisible();
  await notice.locator('button',{hasText:'되돌리기'}).click();
  await expect(block).toHaveCount(1);
  const adds=f.db.calls.filter(c=>c[0]==='add').length;
  await field.locator('p').first().click();await page.keyboard.type('고침 ');
  await page.locator('[data-note-detail] [data-note-save]').click();
  await expect.poll(()=>writes.length).toBe(2);
  await page.waitForTimeout(300);
  expect(f.db.calls.filter(c=>c[0]==='add').length).toBe(adds);
  expect(f.errors).toEqual([]);expect(calls.pick.length).toBeGreaterThan(0);
});
