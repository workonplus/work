// NOTE-기록넣기 06(요청 #4980): 노트 본문에 넣은 기록 — 보기(세 모양·상태·요청 한 번).
// 운영자 기능 키(full_app)가 있는 작업공간에서만 보인다. 서버·이름은 모두 가상.
import {test,expect} from '@playwright/test';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {linkFixture,openNotes,openNote,N2,R1,UP,U,SB} from './helpers/record-links-fixture.mjs';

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
