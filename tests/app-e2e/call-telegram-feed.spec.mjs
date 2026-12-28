import {SHEET,pressName} from './helpers/area-org-picker.mjs';
// CALL-통화메뉴 4단계 (docs/design/call-telegram-feed.md 10절 시안): 사이드바 맨 아래 [통화]·[텔레그램 소식]. 텔레그램 화면 본 시험은 tg-room-day.spec.mjs.
// 서버는 흉내(app_feed_items·app_feed_days·조직 기록)이고 고정·지우기·조직 연결을 기억한다. 이름·방·내용은 모두 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {innerScrollers,docScroll} from './helpers/one-scroll.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const ORG='30000000-0000-4000-8000-0000000000c1';
const C1='60000000-0000-4000-8000-000000000001',C2='60000000-0000-4000-8000-000000000002',C3='60000000-0000-4000-8000-000000000003';
const T1='70000000-0000-4000-8000-000000000001',T2='70000000-0000-4000-8000-000000000002',T3='70000000-0000-4000-8000-000000000003';
const base={workspace_id:'w',drive_url:null,pinned_at:null,hidden_at:null,archived_at:null,project_id:null,updated_at:'2026-10-06T00:00:00Z'};
function rows(){
 return [
  {...base,id:C1,source:'call',day:'2026-10-06',occurred_at:'2026-10-06T00:42:00Z',room_key:null,room_label:null,title:'가상 교섭 일정 다음 주로 조정',summary:null,points:['가상 교섭 다음 주 화요일로 변경','[확정] 요구안 12명 유지','[예정] 회신 10. 12.(월)까지','[확인] 장소 다시 확인'],counterpart:'예시지부 홍길동 위원장',speaker_split:false,raw_count:0,organization_id:ORG,raw_text:'네 사측에서 목요일은 어렵다고 해서요 그럼 화요일 두 시는 어때요',drive_url:'https://drive.google.com/file/d/fake-id/view'},
  {...base,id:C2,source:'call',day:'2026-10-06',occurred_at:'2026-10-05T23:10:00Z',room_key:null,room_label:null,title:'가상 자료집 원고 마감 확인',summary:null,points:['원고 금요일 마감'],counterpart:null,speaker_split:true,raw_count:0,organization_id:null,raw_text:'나: 원고 언제까지예요?\n화자2: 금요일까지요.'},
  {...base,id:C3,source:'call',day:'2026-10-04',occurred_at:'2026-10-04T05:00:00Z',room_key:null,room_label:null,title:'가상 공문 회신 기한 문의',summary:null,points:[],counterpart:null,speaker_split:false,raw_count:0,organization_id:null,raw_text:null},
  {...base,id:T1,source:'telegram',day:'2026-10-06',occurred_at:'2026-10-06T00:31:00Z',room_key:'room-a',room_label:'가상지부 단톡',title:'교섭 연기',summary:'가상 교섭 다음 주 화요일로 미뤄짐. 서면 회신 월요일까지.',points:[],counterpart:null,speaker_split:false,raw_count:3,organization_id:null,raw_text:'09:31 A: 사측에서 목요일 어렵다고 연락 왔습니다\n09:33 B: 그럼 언제로요?\n09:40 A (전달): 다음 주 화요일 두 시로 잡혔어요'},
  {...base,id:T2,source:'telegram',day:'2026-10-06',occurred_at:'2026-10-05T23:12:00Z',room_key:'room-b',room_label:'예시 간부방',title:'원고 마감',summary:'자료집 원고 금요일 18시 마감.',points:[],counterpart:null,speaker_split:false,raw_count:2,organization_id:null,raw_text:'08:12 A: 원고 금요일 18시 마감입니다\n08:13 B: 확인'},
  {...base,id:T3,source:'telegram',day:'2026-10-05',occurred_at:'2026-10-05T01:05:00Z',room_key:'room-a',room_label:'가상지부 단톡',title:'기자회견',summary:'공동 기자회견 10. 8. 11시 확정.',points:[],counterpart:null,speaker_split:false,raw_count:1,organization_id:null,raw_text:'10:05 A: 기자회견 10. 8. 11시 확정',pinned_at:'2026-10-05T02:00:00Z'},
 ];
}
const days=[
 {workspace_id:'w',day:'2026-10-06',source:'call',total_count:5,kept_count:2,room_count:0,personal_count:2,unsure_count:1,failed_count:0},
 {workspace_id:'w',day:'2026-10-03',source:'call',total_count:2,kept_count:0,room_count:0,personal_count:1,unsure_count:0,failed_count:1},
 {workspace_id:'w',day:'2026-10-06',source:'telegram',total_count:412,kept_count:2,room_count:2,personal_count:0,unsure_count:0,failed_count:0},
];

async function fixture(page,{width=1280,missing=false,empty=false,many=0}={}){
 await page.setViewportSize({width,height:860});
 const items=empty?[]:rows(),writes=[],errors=[],pulls=[],pull={status:200,error:'',reported:null};
 // UI-칸안스크롤하나로 시험: 목록이 화면보다 길도록 지어낸 통화 줄을 더한다(10. 4. 하루, 시각만 다름).
 for(let i=0;i<many;i++)items.push({...base,id:`61000000-0000-4000-8000-${String(i).padStart(12,'0')}`,source:'call',day:'2026-10-04',occurred_at:`2026-10-04T0${Math.floor(i/60)%4}:${String(i%60).padStart(2,'0')}:00Z`,room_key:null,room_label:null,title:`가상 통화 ${i+1}`,summary:null,points:[],counterpart:null,speaker_split:false,raw_count:0,organization_id:null,raw_text:null});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',e=>{if(e.type()==='error'&&!/Failed to load resource/.test(e.text()))errors.push(e.text());});
 await openHome(page,{beforeLoad:async()=>{
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>{
   if(missing)return r.fulfill({status:404,json:{code:'PGRST205',message:"Could not find the table 'public.app_feed_items' in the schema cache"}});
   const req=r.request(),q=new URL(req.url()).searchParams,eq=k=>q.get(k)?.startsWith('eq.')?decodeURIComponent(q.get(k).slice(3)):null;
   if(req.method()==='GET'){
    if(Number(q.get('offset')||0))return r.fulfill({json:[]});
    let out=items.filter(x=>x.workspace_id===eq('workspace_id'));
    if(eq('id'))out=out.filter(x=>x.id===eq('id'));
    if(eq('source'))out=out.filter(x=>x.source===eq('source'));
    if(q.get('hidden_at')==='is.null')out=out.filter(x=>!x.hidden_at);
    if(q.get('hidden_at')==='not.is.null')out=out.filter(x=>!!x.hidden_at);
    if(q.get('archived_at')==='is.null')out=out.filter(x=>!x.archived_at);
    if(q.get('archived_at')==='not.is.null')out=out.filter(x=>!!x.archived_at);
    const fields=(q.get('select')||'').split(',');
    return r.fulfill({json:out.map(x=>Object.fromEntries(fields.map(f=>[f,x[f]])))});
   }
   if(req.method()==='PATCH'){
    const body=req.postDataJSON();writes.push({id:eq('id'),body});
    const row=items.find(x=>x.id===eq('id')&&x.workspace_id===eq('workspace_id'));if(!row)return r.fulfill({json:[]});
    Object.assign(row,body);return r.fulfill({json:[{...row}]});
   }
   return r.fulfill({status:405,json:{}});
  });
  // TG-방날짜묶기: 텔레그램 화면의 방·날 목록 함수(이 파일의 텔레그램 시험은 빈 상태뿐이고, 본 시험은 tg-room-day.spec.mjs).
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_feed_room_day_lines',r=>missing?r.fulfill({status:404,json:{code:'PGRST202',message:'Could not find the function'}}):r.fulfill({json:[]}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_call_personal',r=>r.fulfill({json:[]}));
  // FEED-최신화즉시수집: [최신화] → drive-summary ?action=collector_pull(요청만 기록), 끝 판정은 ?action=status의 call_send·telegram_send 알린 시각.
  await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/drive-summary',r=>{
   const req=r.request(),action=new URL(req.url()).searchParams.get('action');
   if(action==='collector_pull'){
    const body=req.postDataJSON();pulls.push({body,auth:req.headers().authorization||''});
    if(pull.status!==200)return r.fulfill({status:pull.status,json:{ok:false,error:pull.error,checked_at:'2026-10-06T01:00:00Z'}});
    return r.fulfill({json:{ok:true,source:body.source,requested_at:'2026-10-06T01:00:00Z',left:19}});
   }
   if(action==='status'){const at=pull.reported;const beat=at?{last_at:at,state:'ok',reported_at:at}:null;
    return r.fulfill({json:{ok:true,checked_at:'2026-10-06T01:00:00Z',copy:{state:'none',last_success_at:null,last_failure_at:null,last_failure_code:null},
     collectors:{telegram:null,transcript:at?{last_at:'2026-10-06T00:55:00Z',count:null,reported_at:at}:null,telegram_send:beat,call_send:beat},ai_usage:null}});}
   return r.fulfill({status:404,json:{ok:false}});
  });
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_call_edits',r=>r.fulfill({json:[]}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_days',r=>{
   if(missing)return r.fulfill({status:404,json:{code:'PGRST205'}});
   const q=new URL(r.request().url()).searchParams,src=decodeURIComponent((q.get('source')||'').slice(3));
   return r.fulfill({json:Number(q.get('offset')||0)||empty?[]:days.filter(d=>d.source===src)});
  });
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations',r=>r.fulfill({json:Number(new URL(r.request().url()).searchParams.get('offset')||0)?[]:[{id:ORG,workspace_id:'w',name:'예시지부',active:true},{id:'o',workspace_id:'w',name:'테스트 조직',active:true}]}));
  // ORG-고르기통일: 예시지부만 내 담당조직(테스트 조직은 담당 밖이라 조직 고르기 창에 나오지 않는다).
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_assignees',r=>r.fulfill({json:Number(new URL(r.request().url()).searchParams.get('offset')||0)?[]:[{organization_id:ORG}]}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates',r=>{
   if(r.request().method()==='POST'){writes.push({table:'org_update',body:r.request().postDataJSON()});return r.fulfill({status:201,json:[]});}
   return r.fulfill({json:[]});
  });
 }});
 return {items,writes,errors,pulls,pull};
}
// NAV-파일·읽기합침 D(2026-11-29): [통화]·[텔레그램 소식]은 메뉴 칸이 아니라 내 프로필(계정) 메뉴 안 줄이다(이동 도우미 clickView가 사람의 길로 연다).
async function openMenu(page,width,label){
 await clickView(page,{'통화':'calls','텔레그램 소식':'telegram'}[label]);
}
// 폰은 손가락 탭(locator.tap): 누르기 전에 보이는지·자리가 멈췄는지·그 자리에서 눌리는지(다른 것에 덮이지 않았는지)를 시험 도구가 확인한다.
// 좌표를 먼저 재고 따로 누르면 카드가 비켜서는 중(.18s)·목록이 다시 그려지는 중의 옛 자리를 누를 수 있다.
async function tap(page,locator,width){await expect(locator).toBeVisible();if(width<761)await locator.tap();else await locator.click();}
const noWideScroll=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

test('PC 1280: [통화]·[텔레그램 소식]은 왼쪽 메뉴·계정 메뉴가 아니라 내 프로필 화면 안 줄(NAV-프로필안수집 — profile-holds-feeds.spec.mjs)',async({page})=>{
 const f=await fixture(page,{width:1280});
 const items=await page.locator('#appView>.app-nav .nav-btn:visible').allTextContents();
 for(const gone of ['통화','텔레그램 소식','아스날'])expect(items).not.toContain(gone);expect(items).not.toContain('쓰는 법'); // S69-71: '쓰는 법'은 계정 메뉴 안
 await page.locator('#appView>.app-topline [data-account-open]').click();
 const rows=(await page.locator('.account-panel:not([hidden]) .account-action:visible').allTextContents()).map(t=>t.trim());
 expect(rows[0]).toBe('내 프로필');for(const gone of ['통화','텔레그램 소식'])expect(rows).not.toContain(gone);
 await page.keyboard.press('Escape');
 // 하단 탭은 늘지 않는다.
 await page.setViewportSize({width:390,height:860});
 await expect(page.locator('.mobile-tabs > button')).toHaveText(['홈','노트','일정','조직·사업','파일','생활','메뉴']); // MENU-폰막대: 하단바는 숨긴 메뉴 뺀 모든 메뉴(통화·텔레그램은 없음); // NAV-잊지말기메뉴뺌: 저장값의 하단바 잊지 말기 자리에는 다른 기본 칸(노트)이 선다; // NAV-조직사업합침: 저장된 두 칸은 한 칸으로
 expect(f.errors).toEqual([]);
});

for(const width of [390,1280])test(`통화 ${width}: 날짜별 목록 → 상세(핵심내용 머리표·전문 펼치기) → 뒤로, 걸러짐 개수, 고정·삭제 저장`,async({page})=>{
 const f=await fixture(page,{width});
 await openMenu(page,width,'통화');
 const view=page.locator('#callsView');await expect(view).toBeVisible();
 await expect(page).toHaveURL(/view=calls/);
 await expect(view.locator('[data-cf-day]')).toHaveText(['10. 6. (화)','10. 4. (일)']);
 const first=view.locator(`[data-cf-row="${C1}"]`);
 await expect(first.locator('.feed-time')).toHaveText('09:42');await expect(first.locator('.feed-title')).toHaveText('가상 교섭 일정 다음 주로 조정');await expect(first.locator('.feed-org')).toHaveText('홍길동');// CALL-상대표시정리 ①: 목록 꼬리표는 이름만(직책 빼고)
 // 같은 날은 시각 내림차순.
 await expect(view.locator('[data-cf-row]')).toHaveCount(3);
 expect(await view.locator('[data-cf-row]').evaluateAll(els=>els.map(e=>e.dataset.cfRow))).toEqual([C1,C2,C3]);
 // 맨 위 오른쪽 작은 '개인 통화함 n ›'(개인 통화함 줄이 없으면 0).
 await expect(view.locator('[data-cf-box="personal"]')).toHaveText('개인 통화함 0 ›');
 expect(await noWideScroll(page)).toBe(true);

 await tap(page,first,width);
 const detail=view.locator('#cfDetail');
 await expect(detail.locator('[data-cf-meta]')).toHaveText('10. 6. (화) · 09:42 · 예시지부 · 홍길동 위원장');
 await expect(detail.locator('[data-cf-points] li')).toHaveText(['가상 교섭 다음 주 화요일로 변경','요구안 12명 유지확정','회신 10. 12.(월)까지예정','장소 다시 확인확인']);
 await expect(detail.locator('[data-cf-points] .feed-tag')).toHaveText(['확정','예정','확인']);
 if(width>=761){await expect(page.locator('[data-topline-where] [aria-current="page"]')).toHaveText('가상 교섭 일정 다음 주로 조정');await expect(detail.locator('[data-cf-title]')).toHaveCount(0);}
 else await expect(detail.locator('[data-cf-title]')).toHaveText('가상 교섭 일정 다음 주로 조정');
 // 전문(사본)이 도착하면 상세를 한 번 다시 그린다. 위치를 재기 전에 그 다시 그리기를 기다린다.
 await expect(detail.locator('[data-cf-script],[data-cf-raw-empty]')).toHaveCount(1);
 // UI-더보기제목줄: ⋯는 빈 줄을 따로 차지하지 않고 첫 줄(폰은 제목, PC는 날짜·시간 줄) 오른쪽 끝에 같은 줄로 놓인다.
 {const first=await detail.locator(width>=761?'[data-cf-meta]':'[data-cf-title]').boundingBox(),more=await detail.locator('[data-cf-more]').boundingBox();
  expect(first&&more).toBeTruthy();expect(Math.abs(more.y+more.height/2-(first.y+Math.min(first.height,more.height)/2))).toBeLessThan(more.height);
  expect(more.x).toBeGreaterThan(first.x+first.width-1);expect(more.y).toBeLessThan(first.y+first.height);
  expect(await detail.locator('.feed-detail-head').evaluateAll(a=>a.filter(h=>h.querySelector('[data-cf-more]')).length)).toBe(0);}
 // 전문은 접혀 있다가 펼치면 한 문단 + "화자 구분은 전사 수정 뒤".
 const full=detail.locator('[data-cf-full]');await expect(full).not.toHaveAttribute('open','');
 await tap(page,full.locator('summary'),width);
 await expect(full.locator('[data-cf-script="one"]')).toContainText('사측에서 목요일은 어렵다고');
 await expect(full.locator('.feed-badge')).toHaveText('화자 구분은 전사 수정 뒤');
 await expect(full.locator('summary')).toContainText('전문 접기');

 // 핵심내용 제목 줄 오른쪽 [복사] → 클립보드에 제목·날짜·본문, 짧게 "복사했어요".
 await page.context().grantPermissions(['clipboard-read','clipboard-write']);
 const copy=detail.locator('[data-cf-copy]');await expect(copy).toHaveCount(1);
 await tap(page,copy,width);
 await expect(detail.locator('[data-cf-detail-status]')).toHaveText('복사했어요');
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toBe('예시지부 · 홍길동 위원장 · 가상 교섭 일정 다음 주로 조정\n10. 6. (화) 09:42\n\n- 가상 교섭 다음 주 화요일로 변경\n- 요구안 12명 유지 [확정]\n- 회신 10. 12.(월)까지 [예정]\n- 장소 다시 확인 [확인]');
 // 폰의 '‹ 통화'는 본문 글자 크기(14px 이상)이고 누르는 자리가 글자보다 넓다.
 if(width<761){const back=detail.locator('[data-cf-back]');await expect(back).toHaveText('‹ 통화');await expect(page.locator('.mobile-shell-header [data-mobile-view-name]')).toBeHidden();expect(await back.evaluate(e=>parseFloat(getComputedStyle(e).fontSize))).toBeGreaterThanOrEqual(14);}
 // 고정: ⋯ → 고정 → 서버에 pinned_at.
 await tap(page,detail.locator('[data-cf-more]'),width);
 const menu=page.locator('#cfMenu');await expect(menu).toBeVisible();
 await expect(menu.locator('button')).toHaveText([/^제목 바꾸기/,'조직·이름 바꾸기','요약 수정','고정','조직 연결','요약 복사','Drive 원본 열기','개인 통화로 옮기기','삭제 목록에서만']);
 await tap(page,menu.getByRole('button',{name:'고정',exact:true}),width);
 await expect.poll(()=>f.writes.filter(w=>w.id===C1&&w.body.pinned_at).length).toBe(1);
 await expect(detail.locator('[data-cf-meta]')).toContainText('· 고정');

 if(width<761){
  // 폰 뒤로가기 한 칸 = 목록.
  await page.goBack();await expect(view.locator('#cfList')).toBeVisible();await expect(detail).toBeHidden();
  await expect(view.locator('#callsView, #cfList')).toHaveCount(1);await expect(view).toBeVisible();
  await expect(first.locator('.feed-pin')).toHaveText('고정');
  await tap(page,view.locator(`[data-cf-row="${C2}"]`),width);
 }else await view.locator(`[data-cf-row="${C2}"]`).click();
 // 화자 구분이 있는 통화는 줄 단위.
 await expect(detail.locator('[data-cf-script],[data-cf-raw-empty]')).toHaveCount(1);
 await tap(page,detail.locator('[data-cf-full] summary'),width);
 await expect(detail.locator('[data-cf-script="lines"] p')).toHaveText(['나원고 언제까지예요?','화자2금요일까지요.']);
 await expect(detail.locator('[data-cf-script="lines"] p.is-me b')).toHaveText('나');
 await expect(detail.locator('.feed-badge')).toHaveCount(0);

 // 지우기: 목록에서 빠지고 hidden_at 저장, 되돌리기 가능.
 await tap(page,detail.locator('[data-cf-more]'),width);
 await tap(page,page.locator('#cfMenu').getByRole('button',{name:/^삭제/}),width);
 await expect.poll(()=>f.writes.filter(w=>w.id===C2&&w.body.hidden_at).length).toBe(1);
 await expect(view.locator(`[data-cf-row="${C2}"]`)).toHaveCount(0);
 await expect(view.locator('[data-cf-status]')).toContainText('목록에서 삭제했어요');
 await tap(page,view.locator('[data-cf-undo]'),width);
 await expect.poll(()=>f.writes.filter(w=>w.id===C2&&w.body.hidden_at===null).length).toBe(1);
 await expect(view.locator(`[data-cf-row="${C2}"]`)).toHaveCount(1);
 // 바뀐 칸은 허용된 칸뿐(고정·지우기 + updated_at).
 for(const w of f.writes)for(const k of Object.keys(w.body))expect(['pinned_at','hidden_at','raw_text','organization_id','project_id','updated_at']).toContain(k);
 expect(f.errors).toEqual([]);
});

// 2026-12-12 사용자 결정("굳이 알려줄 필요 없어"): 통화를 지울 때 "이 통화에서 원장에 들어간 기록은 남아요" 안내와
// [원장에서도 틀림으로]를 없앴다. 지우기 동작과 원장 기록 보존은 그대로이고, 지울 때 원장 표를 읽거나 고치지 않는다.
for(const width of [1280,412])test(`통화 ${width}: 삭제할 때 원장 안내·원장 읽기 없음, 상태 줄은 삭제 안내와 되돌리기만`,async({page})=>{
 const f=await fixture(page,{width});
 const ledgerCalls=[];
 await page.route(u=>u.origin===SB&&(/^\/rest\/v1\/app_ledger_/.test(u.pathname)||u.pathname==='/rest/v1/rpc/app_apply_ledger_fix'),r=>{ledgerCalls.push(new URL(r.request().url()).pathname);return r.fulfill({json:[]});});
 await openMenu(page,width,'통화');
 await tap(page,page.locator(`#callsView [data-cf-row="${C1}"]`),width);
 await tap(page,page.locator('#cfDetail [data-cf-more]'),width);
 await tap(page,page.locator('#cfMenu').getByRole('button',{name:/^삭제/}),width);
 const status=page.locator('#callsView [data-cf-status]');
 await expect(status).toContainText('목록에서 삭제했어요');
 await expect.poll(()=>f.writes.filter(w=>w.id===C1&&w.body.hidden_at).length).toBe(1);
 await expect(status).not.toContainText('원장');
 await expect(page.locator('#callsView [data-cf-ledger-retire]')).toHaveCount(0);
 await expect(status.locator('[data-cf-undo]')).toHaveCount(1);
 expect(ledgerCalls).toEqual([]);
 // 상태 줄은 한 줄(안내 글 + 되돌리기)뿐이다: 빈 자리·덧붙은 줄이 남지 않는다.
 const box=await status.evaluate(el=>({h:el.getBoundingClientRect().height,lh:parseFloat(getComputedStyle(el).lineHeight)||0,text:el.textContent.trim()}));
 expect(box.text).toMatch(/^목록에서 삭제했어요\. 원본은 Drive에 있어요\.\s*되돌리기$/);
 if(box.lh)expect(box.h).toBeLessThan(box.lh*2+12);
 expect(f.errors).toEqual([]);
});

// 원문 열기(전체 검색 등)가 부르는 KPTUCallFeed.open: 목록을 읽은 뒤 그 통화를 열고, 없는 통화는 열지 않는다.
test('통화 1280: KPTUCallFeed.open(id)은 그 통화 상세를 연다',async({page})=>{
 const f=await fixture(page,{width:1280});
 await openMenu(page,1280,'통화');
 await expect(page.locator('#callsView [data-cf-row]').first()).toBeVisible();
 await page.evaluate(id=>window.KPTUCallFeed.open(id),C2);
 await expect(page.locator(`#callsView [data-cf-row="${C2}"]`)).toHaveAttribute('aria-current','true');
 await expect(page.locator(`#cfDetail [data-cf-detail="${C2}"]`)).toBeVisible();
 await page.evaluate(()=>window.KPTUCallFeed.open('60000000-0000-4000-8000-0000000000ff'));
 await expect(page.locator(`#cfDetail [data-cf-detail="${C2}"]`)).toBeVisible();
 expect(f.errors).toEqual([]);
});

test('통화 1280: 조직 연결은 핵심내용을 요약 기본값으로, 저장하면 조직 칸과 조직 기록',async({page})=>{
 const f=await fixture(page,{width:1280});
 await openMenu(page,1280,'통화');
 await page.locator(`#callsView [data-cf-row="${C2}"]`).click();
 await page.locator('#cfDetail [data-cf-more]').click();
 await page.locator('#cfMenu').getByRole('button',{name:'조직 연결'}).click();
 const text=page.locator('#cfDetail [data-cf-link-text]');
 await expect(text).toHaveValue('- 원고 금요일 마감');
 await page.locator('#cfDetail [data-cf-link-pick]').click();
 // S52-01 ③c: 공용 고르기 창(하나만) — 맨 위 '연결 안 함', 내 담당조직만, 누르면 고르고 닫힘.
 const sheet=page.locator(SHEET);await expect(sheet).toBeVisible();await expect(sheet.locator('h2')).toHaveText('연결할 조직');
 await expect(sheet.locator('.aop-list [data-sheet-value=""]')).toHaveText('연결 안 함');
 await expect(sheet.locator('.aop-list .home-choice-name',{hasText:'테스트 조직'})).toHaveCount(0);
 await pressName(page,'예시지부');await expect(sheet).toBeHidden();
 await expect(page.locator('#cfDetail [data-cf-link-pick]')).toHaveText('예시지부 ▾');
 await page.locator('#cfDetail [data-cf-link-save]').click();
 await expect.poll(()=>f.writes.find(w=>w.id===C2&&w.body.organization_id)?.body.organization_id).toBe(ORG);
 await expect.poll(()=>f.writes.find(w=>w.table==='org_update')?.body).toEqual({organization_id:ORG,raw_text:'- 원고 금요일 마감',created_by:'home-test',source_kind:'feed',source_id:C2});
 await expect(page.locator(`#callsView [data-cf-row="${C2}"] .feed-org`)).toHaveText('예시지부');
 await expect(page.locator('#cfDetail [data-cf-detail-status]')).toContainText('예시지부에 연결하고 기록을 남겼어요.');
 expect(f.errors).toEqual([]);
});

// FIX-main(2026-10-30): 전문이 ⋯ 메뉴를 연 뒤에 도착해도 메뉴에서 고른 항목이 실행된다(전문 칸만 다시 그리고 ⋯ 버튼은 그대로).
test('통화 1280: 전문이 늦게 와도 열린 ⋯ 메뉴의 조직 연결이 실행됨',async({page})=>{
 const f=await fixture(page,{width:1280});
 let release;const held=new Promise(r=>{release=r});
 await page.route(u=>u.pathname==='/rest/v1/app_feed_items'&&new URL(u).searchParams.get('id')===`eq.${C2}`,async r=>{await held;await r.fallback();});
 await openMenu(page,1280,'통화');
 await page.locator(`#callsView [data-cf-row="${C2}"]`).click();
 const more=page.locator('#cfDetail [data-cf-more]');
 await more.click();
 await expect(page.locator('#cfMenu').getByRole('button',{name:'조직 연결'})).toBeVisible();
 release();
 await expect(page.locator('#cfDetail [data-cf-script="lines"]')).toBeAttached();
 await expect(more).toHaveAttribute('aria-expanded','true');
 await page.locator('#cfMenu').getByRole('button',{name:'조직 연결'}).click();
 await expect(page.locator('#cfDetail [data-cf-link-text]')).toHaveValue('- 원고 금요일 마감');
 expect(f.errors).toEqual([]);
});

for(const width of [390,1280])test(`빈 상태 ${width}: 표가 없으면 '준비 중', 비었으면 한 줄(메뉴는 숨기지 않음)`,async({page})=>{
 const f=await fixture(page,{width,missing:true});
 await openMenu(page,width,'통화');
 await expect(page.locator('#callsView [data-cf-empty="ready"]')).toHaveText('준비 중이에요. 통화 수집이 연결되면 여기에 보여요.');
 await expect(page.locator('#callsView [data-cf-box]')).toHaveCount(0);
 await openMenu(page,width,'텔레그램 소식');
 await expect(page.locator('#telegramView [data-tg-empty="ready"]')).toHaveText('준비 중이에요. 텔레그램 수집이 연결되면 여기에 보여요.');
 expect(f.errors).toEqual([]);
});
test('빈 상태: 표는 있고 줄이 없으면 빈 한 줄',async({page})=>{
 const f=await fixture(page,{width:390,empty:true});
 await openMenu(page,390,'통화');
 await expect(page.locator('#callsView [data-cf-empty="none"][data-wait-empty]')).toHaveText('없음');
 await expect(page.locator('#callsView [data-cf-box="personal"]')).toHaveText('개인 통화함 0 ›');
 await openMenu(page,390,'텔레그램 소식');
 await expect(page.locator('#telegramView [data-tg-empty="none"][data-wait-empty]')).toHaveText('받은 소식이 없어요');
 await expect(page.locator('#telegramView [data-tg-today]')).toHaveText(''); // 같은 말을 두 번 하지 않는다(CC149-K)
 expect(f.errors).toEqual([]);
});

// UI-칸안스크롤하나로(2026-10-30 사용자 결정, 시안 A): 칸 안에 작은 스크롤 상자를 따로 두지 않는다.
// SPL1 두칸따로(2026-12-12 사용자 요청 4264번): 목록·상세 두 칸은 각자 붙은 칸이고, 길면 그 칸 안에서만 스크롤(문서·옆 칸으로 번지지 않음).
test('통화 PC 1440: 목록이 길면 목록 칸 안에서만 스크롤, 아래쪽 통화를 눌러도 상세가 바로 보임',async({page})=>{
 const f=await fixture(page,{width:1440,many:40});
 await openMenu(page,1440,'통화');
 const view=page.locator('#callsView');await expect(view).toBeVisible();
 await expect(view.locator('[data-cf-row]')).toHaveCount(43);
 await view.locator(`[data-cf-row="${C1}"]`).click();
 await expect(view.locator('#cfDetail [data-cf-meta]')).toBeVisible();
 expect(await innerScrollers(page,'#callsView')).toEqual([]);
 const d=await docScroll(page);expect(d.wide).toBeLessThanOrEqual(0);
 for(const id of ['#cfList','#cfDetail']){await expect(view.locator(id)).toHaveCSS('position','sticky');await expect(view.locator(id)).toHaveCSS('overflow-y','auto')}
 const last=view.locator('[data-cf-row]').last();await last.scrollIntoViewIfNeeded();await last.click();
 await expect(view.locator('#cfDetail [data-cf-meta]')).toContainText('10. 4. (일)');
 expect(await view.locator('#cfList').evaluate(e=>e.scrollTop)).toBeGreaterThan(200);
 await expect(view.locator('#cfDetail [data-cf-meta]')).toBeInViewport();
 expect(await innerScrollers(page,'#callsView')).toEqual([]);
 expect(f.errors).toEqual([]);
});

// FEED-최신화즉시수집(S52-46): 머리 줄 작은 [최신화] → 서버 한 번(몸통은 출처만) → 20초 뒤 다시 읽어 새 줄이 보이고 '수집 끝' 한 줄. 거절은 한 줄.
test('통화 1280: [최신화] → 요청 한 번 → 다시 읽기로 새 통화 줄 → 수집 끝 한 줄',async({page})=>{
 test.setTimeout(120000);
 const f=await fixture(page,{width:1280});
 await openMenu(page,1280,'통화');
 const view=page.locator('#callsView'),btn=view.locator('[data-cf-pull]');
 await expect(btn).toHaveText('최신화');
 await expect(view.locator('[data-cf-row]')).toHaveCount(3);
 await btn.click();
 await expect(view.locator('[data-feed-pull="call"]')).toHaveText('수집 요청함 · 1~3분 안에 새 줄이 보여요');
 expect(f.pulls).toHaveLength(1);expect(f.pulls[0].body).toEqual({source:'call'});expect(f.pulls[0].auth).toMatch(/^Bearer /);
 await expect(btn).toBeDisabled();
 // 그사이 수집기가 새 통화를 보냈고 보내기 실행이 끝났다고 알렸다.
 f.items.push({...base,id:'60000000-0000-4000-8000-0000000000aa',source:'call',day:'2026-10-06',occurred_at:'2026-10-06T00:58:00Z',room_key:null,room_label:null,title:'가상 새 통화',summary:null,points:[],counterpart:null,speaker_split:false,raw_count:0,organization_id:null,raw_text:null});
 f.pull.reported='2026-10-06T01:00:40Z';
 await expect(view.locator('[data-cf-row]')).toHaveCount(4,{timeout:40000});
 await expect(view.locator('[data-feed-pull="call"]')).toHaveText('수집 끝 · 전사가 마지막으로 끝난 시각 09:55');
 await expect(btn).toBeEnabled();
 expect(f.pulls).toHaveLength(1);
 expect(f.errors).toEqual([]);
});
// S53-11: 실패는 까닭별 한 줄(설정 안 됨 / 수집기가 거절 / 응답 없음 / 너무 자주 / 권한 없음).
for(const [width,error,text] of [[390,'PULL_COOLDOWN','방금 눌렀어요 · 3분 뒤에 다시 누를 수 있어요'],[1280,'PULL_WAKE_REFUSED','수집기가 거절했어요 · Supabase와 앱 스크립트의 COLLECTOR_PULL_SECRET 값이 서로 달라요 · 매시 수집은 그대로 돌아요'],[390,'PULL_WAKE_TIMEOUT','수집기가 10초 안에 답하지 않았어요 · 3분 뒤 다시 눌러 보세요 · 매시 수집은 그대로 돌아요'],[1280,'SERVER_CONFIG_MISSING','연결 설정이 아직 안 끝났어요 · 지금은 눌러도 소용없어요 · 매시 수집은 그대로 돌아요'],[390,'NOT_OPERATOR','이 작업공간에서는 쓸 수 없어요']])
 test(`텔레그램 ${width}: [최신화] 거절(${error})은 한 줄, 버튼은 다시 눌림`,async({page})=>{
  const f=await fixture(page,{width,empty:true});
  f.pull.status=error==='PULL_COOLDOWN'?429:error==='NOT_OPERATOR'?403:error==='SERVER_CONFIG_MISSING'?503:502;f.pull.error=error;
  await openMenu(page,width,'텔레그램 소식');
  const view=page.locator('#telegramView'),btn=view.locator('[data-tg-pull]');
  await tap(page,btn,width);
  await expect(view.locator('[data-feed-pull="telegram"]')).toHaveText(text);
  expect(f.pulls.map(p=>p.body)).toEqual([{source:'telegram'}]);
  await expect(btn).toBeEnabled();
  expect(await noWideScroll(page)).toBe(true);
  expect(f.errors).toEqual([]);
 });

// 텔레그램 소식(tg-room-pin.spec.mjs '꾹 누르는 사이')과 같은 규칙: 다시 읽은 목록이 줄을 꾹 누르는 사이에 와도 누르던 줄이 새 줄로 바뀌지 않는다.
test.describe('통화 꾹 누르는 사이',()=>{test.use({hasTouch:true,isMobile:true});
const item=(page,id)=>page.locator(`#cfList [data-cf-item="${id}"]`);
async function openCalls(page){
 const f=await fixture(page,{width:412});
 await page.evaluate(()=>{void window.KPTURouter.go('calls');});
 await expect(item(page,C2)).toBeVisible();
 f.items.find(x=>x.id===C1).title='가상 새로 읽은 제목';
 return f;
}
test('폰 412: 다시 읽은 목록이 꾹 누르는 사이에 와도 누르던 줄이 그대로고, 손을 떼면 메뉴가 열리고 새 목록이 보인다',async({page})=>{
 const f=await openCalls(page),menu=page.locator('#cfMenu'),cdp=await page.context().newCDPSession(page);
 const touch=(type,at)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:at?[at]:[]});
 const b=await item(page,C2).evaluate(el=>{window.__pressed=el;const r=el.getBoundingClientRect();return {x:Math.round(r.x+r.width/3),y:Math.round(r.y+r.height/2)};});
 await touch('touchStart',b);
 await page.evaluate(()=>window.KPTUCallFeed.reload().then(()=>true)); // 답까지 다 왔다
 await page.waitForTimeout(600); // 꾹 누르기 시간(0.5초)이 지나게 누르고 있는다
 expect(await page.evaluate(()=>window.__pressed.isConnected),'누르던 줄').toBe(true);
 await touch('touchEnd');
 await expect(menu).toBeVisible();
 await expect(item(page,C1)).toContainText('가상 새로 읽은 제목');
 await expect(menu).toBeVisible();
 expect(f.errors).toEqual([]);
});
test('폰 412: 손 뗌·취소 신호가 둘 다 오지 않아도, 다른 화면에 갔다 오면 미룬 목록이 그려진다',async({page})=>{
 const f=await openCalls(page);
 await item(page,C2).evaluate(el=>{const b=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:b.x+20,clientY:b.y+8,pointerType:'touch',pointerId:31,isPrimary:true}));});
 await page.evaluate(()=>window.KPTUCallFeed.reload().then(()=>true));
 await page.evaluate(()=>{window.KPTURouter.go('home');window.KPTURouter.go('calls');});
 await expect(item(page,C1)).toContainText('가상 새로 읽은 제목');
 expect(f.errors).toEqual([]);
});
});
