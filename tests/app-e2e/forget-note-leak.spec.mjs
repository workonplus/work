// V91-HM6 FORGET-노트새어나옴(2026-12-08 사용자 요청 이슈 3816 — "노트 탭에 잊지말기가 들어가있다", 새로 불러오면 없어짐):
// 노트는 잊지 말기와 한 화면 칸(#basketView)을 같이 쓴다. 잊지 말기 목록 틀([data-basket-list])은 노트 쪽에서 hidden인데,
// 네 덩어리 순서 규칙(ui-standard.css, V90-HM5)의 display:flex가 hidden을 이겨 업무·가족 '기억할 것'·'잊지 말기 제안'이 노트 위에 남았다
// (묶음이 그려진 뒤에만 걸려 — 새로 불러온 노트 화면에서는 묶음이 아직 없어 안 보였다).
// 지키는 것: 잊지 말기 ↔ 노트를 새로 불러오기 없이 여러 번(왼쪽 메뉴·뒤로가기·[노트 열기 ›], 서버 응답 늦음 포함) 오가도 노트 쪽에 잊지 말기 칸 0개.
// 같은 원인 전수: 업데이트 글을 연 동안(같은 화면 칸, 목록 틀 hidden)도 같다 — 화면 칸 안 hidden 요소가 보이는 일이 없음(어느 쪽이든)을 함께 본다.
// ↻(최신화): 그 자리가 맨 위 줄(폰 앱 머리 줄, PC 맨 위 줄 찾기 칸 오른쪽)이고, 오간 뒤에도 그대로(사용자 "맨윗줄에 합쳐도되잖아").
// 서버는 흉내, 글은 모두 지어낸 것. 폰 412는 손가락 기기(CDP 터치), PC 1280은 마우스.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {installViewPrefsServer} from './helpers/view-prefs-server.mjs';
import {finger} from './helpers/finger.mjs';
import {chooseBasketKind,openForget} from './helpers/basket-kind.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const fid=n=>`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const famId='f0000000-0000-4000-8000-000000000001';
const WORK='a0000000-0000-4000-8000-0000000000a1',FAM='a0000000-0000-4000-8000-0000000000a2';
const N=n=>`b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const P=text=>({type:'paragraph',attrs:{style:'body2'},content:text?[{type:'text',text}]:[]});
const DOC=(...lines)=>({v:'ed1',doc:{type:'doc',content:lines.map(P)}});
const note=(n,over)=>({id:N(n),workspace_id:'w',kind:'note',title:`가짜 노트 ${n}`,attachments:[],created_at:'2026-10-01T00:00:00Z',archived_at:null,...over});
const WL=['☐ 예시: 회의 자료 미리 보내기','☐ 예시: 견적 다시 받기','☐ 예시: 방문 일정 확인'];
const FL=['☐ 예시: 집안 준비물 챙기기','☐ 예시: 가상 모임 시간 확인','☐ 예시: 가상 서류 제출'];
const WORKLIST=()=>note(3,{title:'업무 노트',raw_text:WL.join('\n'),doc:DOC(...WL),updated_at:'2026-10-03T00:00:00Z',ai_export_allowed:true,metadata:{work_list:true,folder_id:WORK,folder:'01. 업무메모'}});
const FAMLIST=()=>note(2,{title:'잊지 말기',raw_text:FL.join('\n'),doc:DOC(...FL),updated_at:'2026-10-04T00:00:00Z',ai_export_allowed:false,metadata:{family_list:true,folder_id:FAM,folder:'가족'}});
const FOLDERS=()=>[{id:WORK,parent_id:null,name:'01. 업무메모',sort_order:0,created_at:'2026-10-01T00:00:00Z'},{id:FAM,parent_id:null,name:'가족',sort_order:1,created_at:'2026-10-01T00:00:00Z'}];
const cand=(n,over={})=>({id:cid(n),kind:'request',summary:`가짜 요청 ${n}`,due:null,source_kind:'telegram',source_id:fid(n),source_day:'2026-10-06',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,task_due:null,created_at:`2026-10-06T0${n}:00:00Z`,decided_at:null,...over});
const family=()=>[{id:famId,kind:'plan',body:'지어낸 약속 한 줄',said_when:null,firmness:'planned',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:'2026-10-06T02:30:00Z'}];
const eqv=v=>v?.replace(/^eq\./,'');
// slow: 기억할 것 노트·잊지 말기 제안 읽기를 이만큼 늦춘다(ms) — 노트로 옮긴 뒤에 도착한 그리기도 노트 쪽에 나오면 안 된다.
async function fixture(page,{width,slow=0}={}){
  await page.setViewportSize({width,height:900});
  if(width<=760)await finger(page);
  await installViewPrefsServer(page,null);
  const cands=[cand(1),cand(3,{source_kind:'basket',summary:'지어낸 챙길 것'})];
  const rows=[WORKLIST(),FAMLIST(),note(5,{kind:'basket',title:null,raw_text:'지어낸 업데이트 한 줄',doc:null,updated_at:'2026-10-05T00:00:00Z',metadata:{}})];
  const wait=()=>slow?new Promise(r=>setTimeout(r,slow)):null;
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:['telegram','family']}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',async r=>{await wait();const q=new URL(r.request().url()).searchParams;let out=cands;const st=q.get('status');if(st==='eq.open')out=out.filter(c=>c.status==='open');else if(st?.startsWith('in.'))out=out.filter(c=>c.status!=='open');if(q.get('source_kind')==='eq.telegram')out=out.filter(c=>c.source_kind==='telegram');return r.fulfill({json:out}).catch(()=>{});});
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>r.fulfill({json:[{id:fid(1),room_key:'room-a',room_label:'가상 지부방'}]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_family_notes',async r=>{await wait();return r.fulfill({json:family()}).catch(()=>{});});
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',r=>r.fulfill({json:FOLDERS()}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()!=='GET')return r.fulfill({json:[]});
      const remindRead=['family_list','work_list'].some(k=>q.get(`metadata->>${k}`));
      if(remindRead)await wait();
      const hit=row=>(!q.get('kind')||row.kind===eqv(q.get('kind')))&&(!q.get('id')||row.id===eqv(q.get('id')))
        &&['family_list','family_past','work_list','work_past'].every(k=>!q.get(`metadata->>${k}`)||row.metadata?.[k]===true);
      const out=rows.filter(hit).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));
      return r.fulfill({json:q.get('limit')?out.slice(0,Number(q.get('limit'))):out}).catch(()=>{});
    });
    await page.route(u=>u.origin===SB&&['/rest/v1/app_record_links','/rest/v1/app_journal_memorable','/rest/v1/app_note_comments'].includes(u.pathname),r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>{let b=null;try{b=r.request().postDataJSON();}catch{b=null;}return b?.kind==='journal_memorable'?r.fulfill({json:{ok:true,kind:'journal_memorable',day:b.day,skipped:'fresh'}}):r.fallback();});
  }});
}
const view=page=>page.locator('#basketView');
const list=page=>view(page).locator('[data-forget-section] .nbx-list');
const grp=(page,kind)=>list(page).locator(`[data-nbx-kind="${kind}"]`);
const remind=(page,kind)=>view(page).locator(`[data-${kind==='work'?'work':'fam'}-remind]`);
// 화면 칸 안에서 hidden인데 보이는 요소(숨김을 CSS가 이긴 것) — 어느 쪽이든 0개여야 한다.
const hiddenShown=page=>page.evaluate(()=>[...document.querySelectorAll('#basketView [hidden]')].filter(el=>getComputedStyle(el).display!=='none').map(el=>el.outerHTML.slice(0,80)));
// RADAR-AI없앰(2026-12-12): 잊지 말기 ↻(다시 찾기)와 그 상자는 어디에도 없다.
async function refreshInTopRow(page){
  await expect(page.locator('[data-sf-tools="forget"], [data-inbox-find]')).toHaveCount(0);
}
// 잊지 말기 쪽 최종 모양(네 덩어리 모두 그려짐).
async function forgetSettled(page){
  await expect(view(page)).toHaveAttribute('data-kind','memo');
  await expect(remind(page,'work')).toBeVisible();await expect(remind(page,'family')).toBeVisible();
  await expect(grp(page,'work').locator('> details > summary')).toBeVisible();await expect(grp(page,'family').locator('> details > summary')).toBeVisible();
  await refreshInTopRow(page);
  expect(await hiddenShown(page),'숨긴 요소가 보임').toEqual([]);
}
// 노트 쪽: 노트 칸은 보이고, 잊지 말기 칸(목록 틀·기억할 것 상자·제안 묶음·목록 상자)은 하나도 보이지 않는다.
const FORGET_BITS='[data-basket-list], [data-work-remind], [data-fam-remind], [data-forget-section], .nbx-group[data-nbx-kind], [data-basket-rows]';
async function noteClean(page){
  await expect(view(page)).toHaveAttribute('data-kind','note');
  await expect(view(page).locator('[data-note-host]')).toBeVisible();
  const shown=()=>page.evaluate(sel=>[...document.querySelectorAll(`#basketView :is(${sel})`)].filter(el=>el.checkVisibility()).length,FORGET_BITS);
  expect(await shown(),'노트 쪽에 보이는 잊지 말기 칸').toBe(0);
  // 늦게 도착한 그리기(기억할 것·제안 다시 읽기)가 끝난 뒤에도 그대로.
  await page.waitForTimeout(400);
  expect(await shown(),'늦게 도착한 그리기 뒤에도 0').toBe(0);
  for(const t of ['업무 · 기억할 것','가족 · 기억할 것','업무 · 잊지 말기 제안','가족 · 잊지 말기 제안'])await expect(view(page).getByText(t,{exact:false}).filter({visible:true})).toHaveCount(0);
  expect(await hiddenShown(page),'숨긴 요소가 보임').toEqual([]);
  await expect(page.locator('[data-sf-tools="forget"]'),'잊지 말기 ↻ 없음(RADAR-AI없앰)').toHaveCount(0);
}

for(const width of [412,1280])test(`잊지 말기 → 노트 → 잊지 말기 → 노트를 새로 불러오기 없이 여러 번 오가도 노트 쪽에 잊지 말기 칸 0개 ${width}`,async({page})=>{
  await fixture(page,{width});
  await openForget(page);
  for(let i=0;i<3;i++){
    await forgetSettled(page);
    await chooseBasketKind(page,'note');
    await noteClean(page);
    await openForget(page);
  }
  await forgetSettled(page);
});

for(const width of [412,1280])test(`[노트 열기 ›]·뒤로가기·앞으로로 오가도 노트 쪽에 잊지 말기 칸 0개 ${width}`,async({page})=>{
  await fixture(page,{width});
  const noteDetail=()=>view(page).locator('[data-note-host] [data-note-detail]');
  for(const kind of ['work','family']){
    await openForget(page);
    await forgetSettled(page);
    // 기억할 것 상자의 [노트 열기 ›]: 그 노트가 노트 쪽에서 열린다 — 위에 잊지 말기 칸이 남지 않는다.
    await remind(page,kind).locator('[data-fam-open]').click();
    await expect(noteDetail()).toBeVisible();
    await noteClean(page);
    // 뒤로가기 = 누른 줄이 있던 잊지 말기(표준 동작 B1). 화면을 처음 연 칸에서는 아직 노트 목록으로 간다(전부터 있던 것, 따로 고침).
    // 이 시험이 지키는 것은 어느 쪽에 닿든 그 쪽 모양만 보이는 것. 앞으로 = 그 노트.
    const first=kind==='work';
    await page.goBack();
    await expect(noteDetail()).toBeHidden();
    if(first)await noteClean(page);else await forgetSettled(page);
    await page.goForward();
    await expect(noteDetail()).toBeVisible();
    await noteClean(page);
  }
  await openForget(page);
  await forgetSettled(page);
});

for(const width of [412,1280])test(`서버 응답이 늦어 노트로 옮긴 뒤에 도착한 그리기도 노트 쪽에 나오지 않음 ${width}`,async({page})=>{
  await fixture(page,{width,slow:700});
  await openForget(page);
  await forgetSettled(page);
  for(let i=0;i<2;i++){
    // 잊지 말기로 돌아오면 기억할 것·제안을 다시 읽는다(늦음) — 답이 오기 전에 노트로 옮긴다.
    await openForget(page);
    await chooseBasketKind(page,'note');
    await page.waitForTimeout(900);
    await noteClean(page);
  }
  await openForget(page);
  await forgetSettled(page);
});

for(const width of [412,1280])test(`업데이트 글을 연 동안·닫은 뒤에도 위에 잊지 말기 네 덩어리가 남지 않음(같은 화면 칸, 같은 원인) ${width}`,async({page})=>{
  await fixture(page,{width});
  await openForget(page);
  await forgetSettled(page);
  await view(page).getByText('지어낸 업데이트 한 줄').first().click();
  const detail=view(page).locator('[data-basket-detail]');
  await expect(detail).toBeVisible();
  const wide=await view(page).evaluate(v=>v.classList.contains('basket-split'));
  // 두 칸(폴드 펼침 등)이 아니면 목록 틀은 숨는다 — 숨긴 목록의 기억할 것·제안 묶음이 글 위에 보이면 안 된다.
  if(!wide){
    for(const sel of ['[data-work-remind]','[data-fam-remind]','.nbx-group[data-nbx-kind]'])await expect(view(page).locator(sel).filter({visible:true}),sel).toHaveCount(0);
  }
  expect(await hiddenShown(page),'숨긴 요소가 보임').toEqual([]);
  await detail.locator('[data-basket-close]').click();
  await forgetSettled(page);
  await chooseBasketKind(page,'note');
  await noteClean(page);
});
