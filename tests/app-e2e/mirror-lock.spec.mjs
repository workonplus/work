// 거울 노트 잠금: 잠근 폴더에 노트가 있는 사업 보고·조직 기록은 다른 노트에 넣어도(세 모양·넣은 글 속의 넣은 글) 읽기 화면·보내기 파일·연결 줄에 나오지 않는다.
// PIN을 풀면 보이고, 다시 잠기면 떠 있던 칸도 가려진다. 값은 모두 합성.
import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {OPERATOR_MENU_FEATURES} from './helpers/home-entry.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {linkFixture,openNotes,openNote,linksOf,N1,N2,O,R1,R2,UP,U,SB} from './helpers/record-links-fixture.mjs';

const at='2026-10-06T01:00:00Z',NE=U(7,20),LOCKED=U(1,7),HOME={features:[...OPERATOR_MENU_FEATURES,'full_app']};
const para=text=>({type:'paragraph',content:[{type:'text',text}]}),embed=(kind,id,look)=>({type:'record_embed',attrs:{kind,id,...(look?{look}:{})}}),ed=(...content)=>({v:'ed1',doc:{type:'doc',content}});
const base=(id,title,over)=>({id,workspace_id:'w',kind:'note',title,raw_text:title,doc:null,attachments:[],ai_export_allowed:true,archived_at:null,deleted_at:null,occurred_at:at,created_at:at,updated_at:at,tags:[],metadata:{},parent_note_id:null,record_kind:null,record_ref:null,...over});
const notes=()=>[base(NE,'가상 넣은 노트',{doc:ed(para('앞 본문'),embed('meeting',R1,'full'),embed('org_record',UP),embed('meeting',R1,'line'),embed('meeting',R2,'full'),para('끝 본문'))}),
  base(U(7,30),'비밀 보고',{record_kind:'report',record_ref:R1,metadata:{folder_id:LOCKED}}),base(U(7,31),'비밀 조직',{record_kind:'org',record_ref:O,metadata:{folder_id:LOCKED}}),base(U(7,32),'가상 열린 보고',{record_kind:'report',record_ref:R2})];
async function boot(page,{mirrorFail=false}={}){
  const f=await linkFixture(page,1280,{notes:notes(),home:HOME,ties:[{a:['note',NE],b:['org_record',UP]}],links:[{note_id:NE,meeting_id:R1}],locks:async p=>{
    await p.route(SB+'/rest/v1/rpc/app_lock_read**',r=>r.fulfill({json:{has_pin:true,features:[],relock:'5m',left:5,blocked_until:null}}));
    await p.route(SB+'/rest/v1/rpc/app_lock_note_folders**',r=>r.fulfill({json:{folders:[LOCKED],covered:[LOCKED],top_names:[]}}));
  }});
  const s={mirrorFail};
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.has('record_ref'),r=>s.mirrorFail?r.fulfill({status:500,json:{}}):r.fallback());
  await page.route(SB+'/rest/v1/rpc/app_embed_read',r=>r.fulfill({json:{rows:r.request().postDataJSON().p_refs.map(x=>({type:x.type,ref:x.ref,state:'live',at,rev:at,more:false,
    ...(x.ref===R2?{title:'가상 열린 보고',head:'열린 글',...(x.full?{doc:ed(para('열린 전체 글'),embed('meeting',R1,'full'),embed('org_record',UP,'full'))}:{})}:{title:'비밀 제목',head:'비밀 글',...(x.full?{doc:ed(para('비밀 전체 글'))}:{})})}))}}));
  await page.evaluate(()=>window.KPTUFeatureLock.refresh());
  await openNotes(page);await openNote(page,NE);
  return {f,s};
}
const body=page=>page.locator('[data-basket-read-text]');
const unlock=page=>page.evaluate(()=>window.KPTUFeatureLock.openHere());
const relock=page=>page.evaluate(()=>{window.KPTUFeatureLock.applySaved({features:[],relock:'now'});window.KPTUFeatureLock.notesHidden();});

test('읽기 화면·연결 줄: 잠긴 동안 글·제목 없음, 풀면 보이고, 다시 잠기면 떠 있던 칸도 가려진다',async({page})=>{
  const {f}=await boot(page);
  await expect(body(page).locator('.ed-embed[data-embed-state="lock"]')).toHaveCount(5); // 바로 넣은 셋 + 열린 보고 속의 둘
  await expect(body(page)).toContainText('열린 전체 글');await expect(body(page)).not.toContainText('비밀');
  const lines=linksOf(page).locator('.link-row');
  await expect(lines).toHaveCount(2);await expect(linksOf(page)).not.toContainText('가상 교섭 회의');await expect(linksOf(page)).not.toContainText('간담회');
  await unlock(page);
  await expect(body(page)).toContainText('비밀 전체 글');await expect(linksOf(page)).toContainText('가상 교섭 회의');
  await relock(page);
  await expect(body(page)).not.toContainText('비밀');await expect(body(page)).toContainText('열린 전체 글');await expect(linksOf(page)).not.toContainText('가상 교섭 회의');
  expect(f.errors).toEqual([]);
});

test('보내기 파일에도 잠긴 글·제목이 없다',async({page})=>{
  await boot(page);
  await expect(body(page).locator('.ed-embed[data-embed-state="lock"]')).toHaveCount(5);
  await noteMenuAction(page,'data-note-share',{width:1280});
  const [dl]=await Promise.all([page.waitForEvent('download'),page.locator('#noteShareSheet [data-ns-send="html"]').click()]);
  const html=readFileSync(await dl.path(),'utf8');
  expect(html).toContain('열린 전체 글');expect(html).toContain('잠긴 노트');expect(html).not.toContain('비밀');
});

test('거울 노트를 못 읽으면 열지 않고, [다시]로 읽으면 잠그지 않은 것만 보인다',async({page})=>{
  const {s}=await boot(page,{mirrorFail:true});
  const open=body(page).locator(`.ed-embed[data-embed-id="${R2}"]`).first();
  await expect(open).toHaveAttribute('data-embed-state','fail');await expect(body(page)).not.toContainText('열린 전체 글');await expect(body(page)).not.toContainText('비밀');
  s.mirrorFail=false;await open.locator('[data-embed-retry]').click();
  await expect(open).toContainText('열린 전체 글');await expect(body(page)).not.toContainText('비밀');
});
