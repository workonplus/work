import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {typeInto} from './helpers/note-editor.mjs';
import {innerScrollers,docScroll} from './helpers/one-scroll.mjs';
// ORG-PC좌우(2026-10-21 요청): PC(≥1024) 담당조직 화면은 왼쪽 목록 1/3 + 오른쪽 상세 2/3(같은 상세 창을 칸에 옮겨 씀,
// 프로젝트 화면 UI-PC프로젝트좌우와 같은 짜임). 처음 열면 이 기기에서 마지막으로 본 조직(없거나 저장소가 막히면 맨 위).
// 상세의 기록 → 업데이트 화면에서 머리 줄 "‹ (조직)"·뒤로 가기 → 같은 조직·같은 스크롤. 761~1023px·폰은 목록 + 상세 창.
// 이름은 모두 합성 값이다.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
// S71-57: 잊지 말기에서 온 기록 줄은 이제 아무 데도 가지 않으므로, 기록 → 원문 → '‹ (조직)' 돌아가기는 노트에서 이은 기록 줄로 본다.
const note={id:'10000000-0000-4000-8000-0000000000bb',workspace_id:'w',kind:'note',title:'합성 조직 노트',metadata:{},occurred_at:stamp,updated_at:stamp,raw_text:'합성 조직 잊지 말기 원문',ai_export_allowed:true,archived_at:null,attachments:[]};
// The first two are in the 철도 group order (organization-order.js); the rest fall in "그 외" by name.
const orgs=[
 {id:'oa',workspace_id:'w',name:'합성 가 지부',active:true,created_by:owner,updated_at:stamp},
 {id:'ob',workspace_id:'w',name:'합성 나 지부',active:true,created_by:owner,updated_at:stamp},
 {id:'oc',workspace_id:'w',name:'합성 다 지부',active:true,created_by:owner,updated_at:stamp}
];
const day=i=>`2026-09-${String(30-i).padStart(2,'0')}T0${i%10}:00:00Z`;
async function fixture(page,{width=1280,blockStorage=false}={}){
 await page.setViewportSize({width,height:800});
 if(blockStorage)await page.addInitScript(()=>{const deny=()=>{throw new DOMException('blocked','SecurityError')};const s=Storage.prototype,get=s.getItem,set=s.setItem;s.getItem=function(k){return String(k).includes('organization-last')?deny():get.call(this,k)};s.setItem=function(k,v){return String(k).includes('organization-last')?deny():set.call(this,k,v)}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const f=await openHome(page);
 const state={writes:[],
  updates:Array.from({length:24},(_,i)=>({id:'u-'+i,organization_id:'oa',raw_text:'합성 기록 '+i,detail_text:null,occurred_at:day(i)})),
  links:[{id:'l-o',workspace_id:'w',note_id:note.id,project_id:null,organization_id:'oa',status:'confirmed',summary:'합성 조직 연결 요약'}]};
 const list=(route,rows)=>{const q=new URL(route.request().url()).searchParams;const o=Number(q.get('offset')||0);return route.fulfill({json:rows.slice(o,o+Number(q.get('limit')||rows.length||1))})};
 // S71-35: 조직 관리 '내 묶음' 칸의 내 묶음 목록(app_collab_my_groups)은 POST로 묻는 읽기라 쓰기에서 뺀다.
 page.on('request',req=>{if(req.url().startsWith(SB+'/rest/')&&!['GET','HEAD','OPTIONS'].includes(req.method())&&!/\/rpc\/(app_collab_my_groups|app_list_stamp)\b/.test(req.url()))state.writes.push(req.method()+' '+new URL(req.url()).pathname)});
 await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('id');return route.fulfill({json:id?orgs.filter(o=>'eq.'+o.id===id):orgs})});
 await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>{const q=new URL(route.request().url()).searchParams;return route.fulfill({json:q.get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner}))})});
 await page.route(SB+'/rest/v1/app_suborganization_updates?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('organization_id')||'';return list(route,state.updates.filter(u=>id==='eq.'+u.organization_id||id.startsWith('in.(')&&id.slice(4,-1).split(',').includes(u.organization_id)))});
 await page.route(SB+'/rest/v1/app_notes?**',route=>list(route,[note]));
 await page.route(SB+'/rest/v1/app_record_links?**',route=>{
  const q=new URL(route.request().url()).searchParams;if(q.has('google_task_id'))return route.fulfill({json:[]});
  let rows=state.links;const v=q.get('organization_id');if(v?.startsWith('in.('))rows=rows.filter(x=>v.slice(4,-1).split(',').includes(x.organization_id));else if(q.get('project_id')?.startsWith('in.('))rows=[];
  const n=q.get('note_id');if(n?.startsWith('eq.'))rows=rows.filter(x=>x.note_id===n.slice(3));
  return list(route,rows.map(row=>({...row,note,organization:{name:orgs.find(o=>o.id===row.organization_id)?.name||''},project:null})));
 });
 return {f,state,errors};
}
const pane=page=>page.locator('#wdDetailPane');
const title=page=>page.locator('#wdTitle');
const row=(page,id)=>page.locator(`#soOrganizationList [data-so-org="${id}"]`);
const lastKeys=page=>page.evaluate(()=>Object.keys(localStorage).filter(k=>k.includes('organization-last')).map(k=>[k,localStorage.getItem(k)])).catch(()=>[['navigating']]);
const top=locator=>locator.evaluate(el=>Math.round(el.getBoundingClientRect().top));
async function browserBack(page){const c=await page.context().newCDPSession(page);for(const type of ['mousePressed','mouseReleased'])await c.send('Input.dispatchMouseEvent',{type,x:1,y:1,button:'back',clickCount:1});await c.detach()}
const goBack=(page,how)=>how==='browser'?browserBack(page):page.goBack();
async function scrollToRecord(page,locator){
 await locator.evaluate(el=>{let n=el.parentElement;while(n&&!(n.scrollHeight>n.clientHeight+1&&/(auto|scroll)/.test(getComputedStyle(n).overflowY)))n=n.parentElement;(n||document.scrollingElement).scrollTop+=el.getBoundingClientRect().top-300});
 await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>r())));return top(locator);
}

test('PC 1280: list 1/3 on the left, the first organization on the right without a dialog; another row switches the pane',async({page})=>{
 const {state,errors}=await fixture(page);
 await clickView(page,'team');
 await expect(title(page)).toHaveText('합성 가 지부');
 const modal=page.locator('#wdModal');
 await expect(pane(page).locator('#wdModal')).toBeVisible();
 await expect(modal).toHaveAttribute('role','region');await expect(modal).not.toHaveAttribute('aria-modal','true');
 await expect(modal.locator('[data-wd-close="wdModal"]')).toBeHidden();
 const list=await page.locator('#soOrganizationList').boundingBox(),right=await pane(page).boundingBox();
 expect(right.x).toBeGreaterThanOrEqual(list.x+list.width);expect(Math.abs(right.y-list.y)).toBeLessThanOrEqual(1);
 // 좌 1/3 : 우 2/3(--ds-split-*, UI-좌우비율): 오른쪽 폭이 왼쪽의 2배 안팎(틈 포함).
 expect(Math.abs(right.width/list.width-2)).toBeLessThan(0.1);
 // The detail fills the pane's width (the dialog's centring does not shrink it into a narrow column).
 const card=await modal.locator('.wd-card').boundingBox();expect(card.width).toBeGreaterThan(right.width-40);
 await expect(row(page,'oa')).toHaveAttribute('aria-current','true');await expect(row(page,'oa')).toHaveClass(/is-selected/);
 // The detail content is the same: input, tasks, documents, records, timeline, more.
 for(const id of ['#wdInboxText','#wdTasks','#wdDocs','#wdLog','#wdTime','#wdMore'])await expect(modal.locator(id)).toBeVisible();
 await expect(modal.locator('#wdUpdates')).toContainText('합성 기록 0');
 // ORG-입력칸⤢만: no height-drag handle on the input; the ⤢ button is the only way to enlarge.
 await expect(modal.locator('#wdInboxText')).toHaveCSS('resize','none');await expect(modal.locator('#wdInboxBig')).toBeVisible();
 // Another row: the pane changes in place, no history entry, the row shows the selection.
 const length=await page.evaluate(()=>history.length);
 await row(page,'ob').click();await expect(title(page)).toHaveText('합성 나 지부');
 await expect(row(page,'ob')).toHaveAttribute('aria-current','true');await expect(row(page,'oa')).not.toHaveAttribute('aria-current','true');
 await expect(pane(page).locator('#wdModal')).toBeVisible();await expect(modal).toHaveAttribute('role','region');
 expect(await page.evaluate(()=>history.length)).toBe(length);
 // The same row again leaves the pane as it is.
 await row(page,'ob').click();await expect(title(page)).toHaveText('합성 나 지부');
 await expect.poll(()=>lastKeys(page)).toEqual([[`kptu_owner_cache:organization-last-v1:${owner}`,'ob']]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
 // Next time the screen opens on this device, the last organization shows first: another screen and back, and a reload.
 await clickView(page,'home');await expect(page.locator('#wdModal')).toBeHidden();
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 나 지부');await expect(row(page,'ob')).toHaveAttribute('aria-current','true');
 await page.reload();await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:20000});
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 나 지부');
 expect(state.writes).toEqual([]);expect(errors).toEqual([]);
});

test('PC 1280: sign-out and another user on this device drop the remembered organization',async({page})=>{
 const {errors}=await fixture(page);
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');
 await row(page,'oc').click();await expect(title(page)).toHaveText('합성 다 지부');
 await expect.poll(()=>lastKeys(page)).toEqual([[`kptu_owner_cache:organization-last-v1:${owner}`,'oc']]);
 // Another user on the same device never sees it: the key goes with the owner change.
 // The runtime drops the key at once and the loader then reloads the page for the new owner (loader-v2.js handleIdentityChange),
 // so wait for that reload to finish before touching the page again.
 const reloaded=page.waitForEvent('load');
 await page.evaluate(()=>window.KPTURuntime.session.write({access_token:'token-b',refresh_token:'token-b',expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'other-user'}}));
 await reloaded;
 await expect.poll(()=>lastKeys(page)).toEqual([]);
 await page.evaluate(owner=>localStorage.setItem('kptu_owner_cache:organization-last-v1:other-user','ob'),owner);
 await page.evaluate(()=>window.KPTURuntime.session.write(null));
 await expect.poll(()=>lastKeys(page)).toEqual([]);
 expect(errors).toEqual([]);
});

test('PC 1280: a blocked browser storage still opens the first organization',async({page})=>{
 const {errors}=await fixture(page,{blockStorage:true});
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');
 await row(page,'ob').click();await expect(title(page)).toHaveText('합성 나 지부');
 await clickView(page,'home');await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');expect(errors).toEqual([]);
});

// S71-71 RECORD-기록하나로: 기록 줄은 노트로 가지 않는다(노트 연결 줄도) — 그 시험(노트 열기 → '‹ 조직'으로 돌아오기)은 지웠다. record-one.spec.mjs가 본다.

test('PC 1024: the list keeps its minimum width, the pane takes the rest, nothing overflows sideways',async({page})=>{
 const {errors}=await fixture(page,{width:1024});
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');
 const list=await page.locator('#soOrganizationList').boundingBox(),right=await pane(page).boundingBox();
 expect(list.width).toBeGreaterThanOrEqual(239);expect(right.width).toBeGreaterThan(list.width);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);expect(errors).toEqual([]);
});

// UI-폴드PC틀: 761px~는 PC 틀(왼쪽 목록 + 오른쪽 상세 칸). 목록 + 상세 창은 폰뿐.
// FOLD-넓은화면 2차(S59-19): 칸 나누기는 공용 판정 600px~(펼친 폴드 폰 틀 포함, fold-org-biz-list-detail.spec.mjs)라 목록 + 상세 창의 가장 넓은 폭은 599.
for(const width of [390,599])test(`${width}: list with the detail dialog as before (no pane, no auto-open)`,async({page})=>{
 const {errors}=await fixture(page,{width});
 await clickView(page,'team');await expect(row(page,'oa')).toBeVisible();
 await expect(pane(page)).toBeHidden();await expect(page.locator('#wdModal')).toBeHidden();
 const list=await page.locator('#soOrganizationList').boundingBox();expect(list.width).toBeGreaterThan(width*0.8);
 await row(page,'ob').click();const modal=page.locator('#wdModal');await expect(title(page)).toHaveText('합성 나 지부');
 await expect(modal).toHaveAttribute('aria-modal','true');await expect(modal).toHaveAttribute('role','dialog');
 expect(await modal.evaluate(el=>el.parentElement===document.body)).toBe(true);
 await expect(row(page,'ob')).not.toHaveAttribute('aria-current','true');
 await modal.locator('[data-wd-close="wdModal"]').click();await expect(modal).toBeHidden();await expect(row(page,'oa')).toBeVisible();
 await expect.poll(()=>lastKeys(page)).toEqual([[`kptu_owner_cache:organization-last-v1:${owner}`,'ob']]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);expect(errors).toEqual([]);
});

test('PC 1280: an organization opened over another screen stays a dialog and goes back into the pane on the 담당조직 screen',async({page})=>{
 const {errors}=await fixture(page);
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');
 await clickView(page,'basket');await expect(page.locator('#wdModal')).toBeHidden();
 await page.evaluate(()=>window.KPTUWorkplace.open('oc'));
 const modal=page.locator('#wdModal');await expect(title(page)).toHaveText('합성 다 지부');
 await expect(modal).toHaveAttribute('aria-modal','true');expect(await modal.evaluate(el=>el.parentElement===document.body)).toBe(true);
 await modal.locator('[data-wd-close="wdModal"]').click();await expect(modal).toBeHidden();
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 다 지부');await expect(pane(page).locator('#wdModal')).toBeVisible();
 expect(errors).toEqual([]);
});

// ORG-입력칸⤢통일: the record edit box and the 요약 edit box in the 담당조직 detail behave like the input box above them: no
// height-drag handle, ⤢ (the new big window, #edWindow) is the only way to enlarge. Same at desktop and phone width.
for(const width of [1280,390])test(`${width}: record edit and 요약 edit boxes have no resize handle; ⤢ opens the big window and hands the text back`,async({page})=>{
 const {state,errors}=await fixture(page,{width});
 await clickView(page,'team');
 if(width<761)await row(page,'oa').click();
 await expect(title(page)).toHaveText('합성 가 지부');
 const modal=page.locator('#wdModal'),editor=page.locator('#edWindow'),editorText=editor.locator('.ed-window-body .ProseMirror');
 await expect(modal.locator('#wdInboxText')).toHaveCSS('resize','none');await expect(modal.locator('#wdInboxBig')).toBeVisible();
 // 1) The edit box of a record.
 const rec=modal.locator('[data-wd-up="u-0"]');await scrollToRecord(page,rec);
 await rec.locator('[data-wd-up-menu]').click();await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click();
 const box=rec.locator('[data-wd-up-input]');await expect(box).toBeFocused();await expect(box).toHaveCSS('resize','none');
 const bigBtn=rec.locator('[data-wd-field-big]');await expect(bigBtn).toBeVisible();await expect(bigBtn).toHaveAccessibleName('크게');
 await bigBtn.click();await expect(editor).toBeVisible();await expect(editorText).toContainText('합성 기록 0');
 await typeInto(page,editorText,'합성 기록 0 큰 창에서 수정됨');
 await editor.locator('[data-close="edWindow"]').click();
 await page.locator('#edwCloseSheet').getByRole('button',{name:'저장하지 않고 닫기',exact:true}).click();await expect(editor).toHaveCount(0);
 await expect(box).toHaveValue('합성 기록 0 큰 창에서 수정됨');await expect(box).toBeFocused();
 expect(state.writes).toEqual([]);
 await rec.locator('[data-wd-up-cancel]').click();await expect(rec.locator('[data-wd-up-edit]')).toHaveCount(0);
 // 2) The 요약 box of a linked record.
 await modal.locator('[data-wd-log-older]:not([open]) > summary').click(); // ORG-기록하나로 O-5: 오래된 연결 기록은 '지난 기록 n' 안
 const link=modal.locator('[data-basket-link="l-o"]');await scrollToRecord(page,link);
 await link.getByRole('button',{name:'기록 메뉴',exact:true}).click();await page.locator('#basketLinkMenu').getByRole('button',{name:'수정',exact:true}).click();
 const sum=link.locator('[data-link-summary-input]');await expect(sum).toBeFocused();await expect(sum).toHaveCSS('resize','none');
 const sumBig=link.locator('[data-link-summary-big]');await expect(sumBig).toBeVisible();await expect(sumBig).toHaveAccessibleName('크게');
 // 요약 keeps letters only (결정 E): the window says so, and its [저장] hands the letters to the box; the box's own [저장] is the only save.
 await sumBig.click();await expect(editor).toBeVisible();await expect(editorText).toContainText('합성 조직 연결 요약');
 await expect(editor.locator('.ed-window-note')).toBeVisible();
 await typeInto(page,editorText,'합성 요약 큰 창에서 수정됨');
 await editor.locator('[data-edw-save]').click();await expect(editor).toHaveCount(0);
 await expect(sum).toHaveValue('합성 요약 큰 창에서 수정됨');await expect(sum).toBeFocused();
 expect(state.writes).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);expect(errors).toEqual([]);
});

// UI-칸안스크롤하나로(2026-10-30 사용자 결정, 시안 A): PC 담당조직 화면은 칸 안에 작은 스크롤 상자를 따로 만들지 않는다.
// SPL1 두칸따로(2026-12-12 사용자 요청 #4264): 두 칸 보기에서는 목록·상세 칸 둘 다 화면에 붙은 칸(follow-pane.js)이고, 길면 그 칸 안에서만 스크롤한다.
test('PC 1440: 담당조직 목록·상세 칸은 둘 다 화면에 붙은 칸(길면 칸 안에서만 스크롤), 그 밖에 따로 스크롤 상자는 없다',async({page})=>{
 const {errors}=await fixture(page,{width:1440});
 await clickView(page,'team');await expect(title(page)).toHaveText('합성 가 지부');
 await expect(pane(page).locator('#wdModal')).toBeVisible();
 expect(await innerScrollers(page,'#teamView')).toEqual([]);
 await expect(page.locator('#soOrganizationList')).toHaveClass(/kptu-follow-pane/);await expect(page.locator('#soOrganizationList')).toHaveCSS('position','sticky');await expect(page.locator('#soOrganizationList')).toHaveCSS('overflow-y','auto');
 await expect(pane(page)).toHaveCSS('overflow-y','auto');await expect(pane(page)).toHaveCSS('position','sticky');// UI-상세칸고정: 상세 칸은 제자리, 길면 칸만 스크롤
 const d=await docScroll(page);expect(d.wide).toBeLessThanOrEqual(0);
 const y0=(await pane(page).boundingBox()).y;
 await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
 await expect(pane(page)).toBeInViewport();
 // UI-상세칸고정(2026-11-03): 상세 칸은 처음 자리보다 내려가지 않는다(화면 끝에서 칸을 품은 줄이 끝나면 줄과 함께 올라가는 것은 sticky의 한계). 목록 긴 화면의 제자리 고정은 tasks-pc-columns가 본다.
 const bb=await pane(page).boundingBox();expect(bb.y).toBeLessThanOrEqual(y0+1);
 expect(errors).toEqual([]);
});
