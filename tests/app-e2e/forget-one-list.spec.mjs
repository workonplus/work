// S52-20 HOME-잊지말기한목록(요청함 11/07 14:37, 시안 docs/design/mockups/forget-one-list.html, 사용자 14:44 '좋은데') ① 한 목록:
// - 정리함 화면 안은 칸 나눔 없이 한 목록, 새 것이 위. 텔레그램 요청·챙길 것·가족(잊지 말기 제안)·업데이트가 같은 줄(공용 notice-box)·같은 버튼
//   [할 일로][일정으로][노트로][이미 함] ×. 출처는 아래 작은 줄 맨 앞 흐린 꼬리표.
// FORGET-참고함(2026-11-29 사용자 결정 "참고함은 무시와 구분하기 위한 개념. 도움은 됐다는 소리. 무시는 도움도 안 됐다는 소리. 조직 사업 삭제 잘 안 씀"):
//   모든 줄(가족 포함) 같은 버튼 [할 일로][일정으로][노트로][이미 함][참고함] ×. 옛 [조직][사업]은 없다. 폰·폴드·PC에서 버튼 줄은 한 줄.
// - S71-58 FORGET-처리전만(사용자 결정 2026-11-26): 보기·출처 거르기([처리 전 ▾])는 없다 — 목록은 늘 처리 전(forget-pending-only.spec.mjs).
// - 각 버튼 동작은 기존 길 그대로(후보 상태 칸·가족 상태 칸·업데이트 보류 칸). 서버는 흉내, 글·이름은 모두 지어낸 것(가족 이름·번호·방 이름 없음).
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {pressRowAct} from './helpers/nbx-act.mjs';
import {openRowMenuOn,fingerIfPhone} from './helpers/finger.mjs'; // PCM2: 넓은 화면은 줄 ⋯ 없음 — 우클릭·꾹 누르기
// PCM2: 넓은 화면(761px~)은 업무 제안·가족·소식 줄 ⋯ 없음(우클릭·꾹 누르기) — 업데이트 줄(u:)은 제 ⋯ 그대로.
const rowActs4=(width,row='')=>['이미 함','참고함','무시',String(row).startsWith('u:')?'⋯':'보낼 곳']; // FORGET-보낼곳바깥단추(2026-12-18 사용자 결정): 메뉴 항목이 하나뿐인 가족 줄은 모든 폭에서 ⋯ 대신 [보낼 곳]
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const fid=n=>`a0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const uid=n=>`10000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const famId='f0000000-0000-4000-8000-000000000001';
const cand=(n,over={})=>({id:cid(n),kind:'request',summary:`가짜 요청 ${n}`,due:null,source_kind:'telegram',source_id:fid(n),source_day:'2026-10-06',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,task_due:null,created_at:`2026-10-06T0${n}:00:00Z`,decided_at:null,...over});
const family=()=>[{id:famId,kind:'plan',body:'지어낸 약속 한 줄',said_when:null,firmness:'planned',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:'2026-10-06T02:30:00Z'}];
const base={workspace_id:'w',kind:'basket',title:null,created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]};
const notes=()=>[{...base,id:uid(1),raw_text:'지어낸 업데이트 하나\n둘째 줄',occurred_at:'2026-10-06T04:00:00Z'},{...base,id:uid(2),raw_text:'지어낸 보류 업데이트',occurred_at:'2026-10-06T00:30:00Z',archived_at:'2026-10-06T01:00:00Z'}];

// FORGET-소식합치기: AI가 고른 그날 업무 통화·텔레그램 소식(서버 표 app_journal_memorable) — 지어낸 글·지어낸 조직 이름.
const nid=n=>`b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const newsRow=(n,over={})=>({id:nid(n),day:'2026-10-06',source:'telegram',feed_item_id:fid(n),org_name:null,line:`가상 소식 ${n}`,status:'suggested',final_line:null,picked_at:`2026-10-06T0${n}:10:00Z`,decided_at:null,...over});
async function fixture(page,{failReopen=false,width=390,touch=true,features=['telegram','family'],lockFeatures=null,news=[],cands=[cand(1),cand(3,{source_kind:'basket',summary:'지어낸 챙길 것'}),cand(5,{status:'tasked',decided_at:'2026-10-06T06:00:00Z'})]}={}){
  await page.setViewportSize({width,height:900});
  if(touch)await fingerIfPhone(page,width); // 폰 폭 시험은 손가락 기기(helpers/finger.mjs)
  const lockChecks=[],patches=[],feedback=[],famPatches=[],notePatches=[],rows=notes(),newsPatches=[],orgPosts=[],asked=[],fixes=[],orgDeletes=[],bizPosts=[],bizDeletes=[];
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:features}));
    // SEC-기능PIN잠금: 잠근 기능(서버 설정 흉내). 없으면 공용 기본값(잠금 없음).
    if(lockFeatures)await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_lock_read',r=>r.fulfill({json:{has_pin:true,features:lockFeatures,relock:'5m',left:5,blocked_until:null}}));
    // S67-25 그 자리 풀기: PIN 대조·남은 횟수는 서버(흉내) — 화면은 결과만 받는다. 맞는 PIN은 합성 값 '1234'.
    if(lockFeatures){let fail=0;await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_lock_check',r=>{lockChecks.push(1);const ok=r.request().postDataJSON()?.p_pin==='1234';if(ok)fail=0;else fail++;return r.fulfill({json:ok?{ok:true,left:5,blocked_until:null}:{ok:false,left:5-fail,blocked_until:null}});});}
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='PATCH'){
        const id=q.get('id').replace(/^eq\./,''),from=q.get('status').replace(/^eq\./,''),body=req.postDataJSON(),row=cands.find(c=>c.id===id&&c.status===from);
        patches.push({id,from,body});if(!row)return r.fulfill({json:[]});
        Object.assign(row,body);return r.fulfill({json:[{id,status:row.status,task_id:row.task_id,decided_at:row.decided_at}]});
      }
      let out=cands;const st=q.get('status');
      if(st==='eq.open')out=out.filter(c=>c.status==='open');else if(st?.startsWith('in.'))out=out.filter(c=>c.status!=='open');
      if(q.get('source_kind')==='eq.telegram')out=out.filter(c=>c.source_kind==='telegram');
      return r.fulfill({json:out});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_feedback',async r=>{
      const req=r.request();
      if(req.method()==='POST'){feedback.push(req.postDataJSON());return r.fulfill({status:201,json:[{id:`e0000000-0000-4000-8000-00000000000${feedback.length}`}]});}
      if(req.method()==='DELETE')return r.fulfill({status:204,body:''});
      return r.fulfill({json:[]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_feed_items',r=>r.fulfill({json:[{id:fid(1),room_key:'room-a',room_label:'가상 지부방'}]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_family_notes',r=>{
      const req=r.request();
      if(req.method()==='PATCH'){famPatches.push(req.postDataJSON());return r.fulfill({json:[{id:famId}]});}
      return r.fulfill({json:family()});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'));
      if(req.method()==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:rows.filter(pick)});}
      if(req.method()==='PATCH'){const body=req.postDataJSON();notePatches.push({id:q.get('id'),body});const hit=rows.filter(pick);hit.forEach(row=>Object.assign(row,body));return r.fulfill({json:hit});}
      return r.fulfill({status:500,json:{}});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_record_links',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_journal_memorable',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='PATCH'){const id=q.get('id').replace(/^eq\./,''),body=req.postDataJSON(),row=news.find(x=>x.id===id);newsPatches.push({id,body});if(!row||(failReopen&&body.status==='suggested'))return r.fulfill({json:[]});Object.assign(row,body);return r.fulfill({json:[{id,status:row.status}]});}
      return r.fulfill({json:news});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganizations',r=>r.fulfill({json:[{id:'d0000000-0000-4000-8000-000000000001',name:'가상 지부',aliases:['가상지부'],active:true}]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_assignees',r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_suborganization_updates',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      // FORGET-넣기되돌리기: [되돌리기]는 넣을 때 받은 id·그 조직 id로 한 줄 DELETE(org-row-delete.js 기존 길).
      if(req.method()==='DELETE'){orgDeletes.push({id:q.get('id'),org:q.get('organization_id')});return r.fulfill({json:[{id:q.get('id').replace(/^eq\./,'')}]});}
      if(req.method()!=='POST')return r.fulfill({json:[]});
      const body=req.postDataJSON();orgPosts.push(body);return r.fulfill({status:201,json:[{id:`e1000000-0000-4000-8000-00000000000${orgPosts.length}`,...body,occurred_at:'2026-10-06T09:00:00Z'}]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_business_records',r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='DELETE'){bizDeletes.push({id:q.get('id'),ws:q.get('workspace_id')});return r.fulfill({json:[{id:q.get('id').replace(/^eq\./,'')}]});}
      if(req.method()!=='POST')return r.fulfill({json:[]});
      const body=req.postDataJSON();bizPosts.push(body);return r.fulfill({status:201,json:[{id:`e2000000-0000-4000-8000-00000000000${bizPosts.length}`,...body}]});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>{
      let body=null;try{body=r.request().postDataJSON();}catch{body=null;}
      if(body?.kind==='journal_memorable'){asked.push(body);return r.fulfill({json:{ok:true,kind:'journal_memorable',day:body.day,skipped:'fresh'}});}
      // S70-29: 옛 소식 다시 판정은 지웠다 — 혹시 부르면 기록만 해 두고(시험이 0개를 확인) 서버처럼 거절한다.
      if(body?.kind==='journal_memorable_recheck'){fixes.push(body);return r.fulfill({status:400,json:{ok:false,error:'invalid_request'}});}
      return r.fallback();
    });
  }});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return {lockChecks,patches,feedback,famPatches,notePatches,cands,newsPatches,orgPosts,asked,fixes,orgDeletes,bizPosts,bizDeletes};
}
const list=page=>page.locator('#basketView [data-forget-section] .nbx-list');
const line=(page,key)=>page.locator(`#basketView [data-nbx-row="${key}"]`);
const noWide=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
const undoBox=page=>page.locator('[data-undo-notice]');
const ROW_SHOTS=process.env.FORGET_ROW_SHOTS||'';
const opacity=l=>l.evaluate(e=>Number(getComputedStyle(e).opacity));
const menuTexts=m=>m.locator('button, hr').evaluateAll(xs=>xs.map(x=>x.tagName==='HR'?'—':x.textContent.trim()));
const ROW_ACTS=['done','noted','dismissed'];
const rowActs=row=>row.locator('.nbx-acts').evaluate(g=>[...g.children].filter(b=>b.getClientRects().length&&getComputedStyle(b).visibility!=='hidden'&&Number(getComputedStyle(b).opacity)>0).map(b=>b.dataset.nbxAct||(b.classList.contains('nbx-more')?'more':b.className)));
// 버튼 줄이 한 줄인가: 모든 버튼의 세로 범위가 겹친다(가장 아래 버튼의 위가 가장 위 버튼의 아래보다 위). right = 가장 오른쪽 끝.
const oneLine=gs=>gs.map(g=>{const bs=[...g.children].filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect());return {one:Math.max(...bs.map(b=>b.top))<Math.min(...bs.map(b=>b.bottom)),right:Math.max(...bs.map(b=>b.right))};});

for(const width of [390,884,1280])test(`${width}px: 업무·가족 두 묶음(묶음 안은 새 것이 위), 같은 줄·같은 버튼(참고함 포함, 조직·사업 없음), 출처 꼬리표`,async({page},info)=>{
  const fx=await fixture(page,{width,news:[newsRow(2),newsRow(4,{source:'call',line:'가상 통화 소식'})]});
  await expect(list(page).locator('[data-nbx-row]')).toHaveCount(2);
  // V89-HM2 FORGET-두묶음: 가족 기능이 있으면 업무 묶음(미분류 업데이트 04:00) 다음 가족 묶음(02:30).
  // FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 후보 표(처리 전 요청·챙길 것)·소식 표에 줄이 있어도 목록에 c:·n: 줄이 없고, 소식 고르기(AI)도 부르지 않는다.
  expect(await list(page).locator('[data-nbx-row]').evaluateAll(ls=>ls.map(l=>l.dataset.nbxRow))).toEqual([`u:${uid(1)}`,`f:${famId}`]);
  await expect(list(page).locator('[data-nbx-row^="c:"],[data-nbx-row^="n:"]')).toHaveCount(0);
  await expect(list(page)).not.toContainText('가상 통화 소식');
  expect(fx.asked).toEqual([]);
  await expect(list(page).locator('.nbx-src')).toHaveText(['가족']);
  // FORGET-줄단추정리: 줄마다 같은 버튼 [이미 함][참고함][무시] + ⋯ 하나, 모든 폭에서 늘 보인다. [할 일로]·노트 갈래·[일정으로]는 ⋯ 안(아래 시험).
  for(const r of [`f:${famId}`,`u:${uid(1)}`]){
    await expect(line(page,r).locator('.nbx-acts > button')).toHaveText(rowActs4(width,r));
    await expect(line(page,r).locator('.nbx-acts > button:visible')).toHaveText(rowActs4(width,r));
  }
  await expect(list(page).locator('[data-nbx-act="org"],[data-nbx-act="area"]')).toHaveCount(0);
  // 버튼 줄은 줄마다 한 줄(두 줄로 꺾이지 않음)이고 화면 밖으로 나가지 않는다.
  const rows=await list(page).locator('[data-nbx-row] .nbx-acts').evaluateAll(oneLine);
  for(const r of rows){expect(r.one).toBe(true);expect(r.right).toBeLessThanOrEqual(width);}
  // '분류' 글자·옛 칸 제목(나한테 온 요청·챙길 것·업데이트 칸)·옛 칩 줄은 없다.
  await expect(page.locator('#basketView')).not.toContainText('분류');
  await expect(page.locator('#basketView [data-inbox-todo-section],#basketView [data-inbox-asks-host],#basketView [data-update-filters],#basketView [data-basket-filter]')).toHaveCount(0);
  // 같은 줄 모양: 출처마다 내용·작은 줄·버튼의 글자 크기·높이가 같다.
  const look=await list(page).locator('[data-nbx-row]').evaluateAll(ls=>ls.map(l=>{const s=(sel,p)=>getComputedStyle(l.querySelector(sel))[p];return [s('.nbx-body','fontSize'),s('.nbx-meta','fontSize'),s('[data-nbx-act="done"]','fontSize'),s('[data-nbx-act="done"]','height')].join('|');}));
  expect(new Set(look).size).toBe(1);
  expect(await noWide(page)).toBe(true);
  await page.screenshot({path:info.outputPath(`forget-one-list-${width}.png`)});
});

// S71-58: 처리한 줄(보냄·이미 함·무시·연결 완료)은 처리 전 목록에 없다.
test('처리한 줄(보냄 후보·보류 업데이트)은 목록에 없다',async({page})=>{
  await fixture(page,{width:1280});
  await expect(list(page).locator('[data-nbx-row]')).toHaveCount(2);
  await expect(line(page,`c:${cid(5)}`)).toHaveCount(0);
  await expect(line(page,`u:${uid(2)}`)).toHaveCount(0);
});

test('버튼 동작은 기존 길 그대로: 가족 [×], 업데이트 [×](보류) — 모두 되돌리기',async({page})=>{
  const {patches,famPatches,notePatches}=await fixture(page,{width:1280});
  await pressRowAct(page,line(page,`f:${famId}`),'dismissed');
  await expect(line(page,`f:${famId}`)).toHaveCount(0);
  await expect.poll(()=>famPatches.length).toBe(1);expect(famPatches[0]).toMatchObject({status:'dismissed'});
  await page.locator('[data-undo-action]').click();
  await expect.poll(()=>famPatches.length).toBe(2);expect(famPatches[1]).toMatchObject({status:'new'});
  await expect(line(page,`f:${famId}`)).toBeVisible();

  await pressRowAct(page,line(page,`u:${uid(1)}`),'dismissed');
  await expect(line(page,`u:${uid(1)}`)).toHaveCount(0);
  await expect.poll(()=>notePatches.length).toBe(1);expect(notePatches[0].body.archived_at).toBeTruthy();
  await page.locator('[data-undo-action]').click();
  await expect.poll(()=>notePatches.length).toBe(2);expect(notePatches[1].body).toMatchObject({archived_at:null});
  await expect(line(page,`u:${uid(1)}`)).toBeVisible();
  expect(patches).toEqual([]);
});

test('업데이트 줄: 내용을 누르면 그 업데이트가 열리고, [참고함]은 보류로 빼고 \'참고했어요\' 되돌리기',async({page})=>{
  const {notePatches}=await fixture(page,{width:1280});
  await line(page,`u:${uid(1)}`).locator('[data-basket-row]').click();
  await expect(page.locator('[data-basket-detail]')).toBeVisible();
  await page.goBack();
  await expect(line(page,`u:${uid(1)}`)).toBeVisible();
  await pressRowAct(page,line(page,`u:${uid(1)}`),'noted');
  await expect(line(page,`u:${uid(1)}`)).toHaveCount(0);
  await expect.poll(()=>notePatches.length).toBe(1);expect(notePatches[0].body.archived_at).toBeTruthy();
  await expect(page.locator('[data-undo-notice]')).toContainText('참고했어요.');
  await page.locator('[data-undo-action]').click();
  await expect.poll(()=>notePatches.length).toBe(2);expect(notePatches[1].body).toMatchObject({archived_at:null});
  await expect(line(page,`u:${uid(1)}`)).toBeVisible();
});

test('가족 기능이 없는 작업공간은 가족 줄이 없고(서버 기능 목록), 나머지는 같은 한 목록',async({page})=>{
  await fixture(page,{features:[]});
  await expect(list(page).locator('[data-nbx-row]')).toHaveCount(1);
  await expect(list(page).locator('[data-forget-src="family"]')).toHaveCount(0);
  await expect(line(page,`u:${uid(1)}`)).toBeVisible();
});

// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 쪽 잊지 말기 제안(후보 c:·소식 n:·상대 약속) 줄은 목록에서 없앴다 — 그 줄만 지키던 시험(소식 꼬리표·소식 [무시]·새 기준 이유 줄·옛 소식 정리·운영자 기능 없는 소식 읽기·상대 약속·답장한 텔레그램 요청·어제 묶음·후보 바로 반영)은 줄과 함께 없앴다. 표에 줄이 있어도 목록에 없다는 확인은 맨 위 시험이 한다.

test('통화·텔레그램을 잠가도 가족 줄(출처 텔레그램)이 그대로 보인다',async({page})=>{
  await fixture(page,{width:412,features:['telegram','calls','family'],lockFeatures:['calls','telegram']});
  await expect(list(page).locator('[data-forget-src="family"]')).toHaveCount(1);
  await expect(list(page)).toContainText('지어낸 약속 한 줄');
  await expect(list(page).locator('[data-forget-locked]')).toHaveCount(0);
});

// S71-19·S67-25(잠김 줄 모양·그 자리 PIN 창)는 이 화면에서 없어졌다 — 폰 폭 390·412에서도 잠김 줄·PIN 창이 안 뜨고, 줄을 눌러도 PIN을 묻지 않는다(서버 잠금 확인 0번).
for(const width of [390,412])test(`${width}: 잠금을 켜도 잊지 말기에 잠김 줄·PIN 창이 없고 줄이 그대로, 가로로 넘치지 않음`,async({page})=>{
  const {lockChecks}=await fixture(page,{width,features:['telegram','calls','family'],lockFeatures:['calls','telegram']});
  await expect(list(page)).toContainText('지어낸 약속 한 줄');
  await expect(list(page).locator('[data-forget-locked],[data-locked-line],button.lk-open')).toHaveCount(0);
  await line(page,`f:${famId}`).locator('.nbx-body').click();
  await expect(page.locator('dialog.lk-here')).toHaveCount(0);
  expect(await page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
  expect(await noWide(page)).toBe(true);
  expect(lockChecks.length).toBe(0);
});

for(const width of [412,1280])test(`[참고함]: 줄이 빠지고 '참고했어요' 되돌리기, 서버에는 무시와 다른 값(가족), 새로고침 뒤에도 안 보임 ${width}`,async({page})=>{
  const fx=await fixture(page,{width});
  const {famPatches}=fx;
  // 가족: [참고함] = 상태 noted(무시 dismissed와 다른 값), 되돌리기 = new.
  await pressRowAct(page,line(page,`f:${famId}`),'noted');
  await expect(line(page,`f:${famId}`)).toHaveCount(0);
  await expect(undoBox(page)).toContainText('참고했어요.');
  await expect(undoBox(page).locator('[data-undo-action]')).toHaveText('되돌리기');
  await expect.poll(()=>famPatches.length).toBe(1);expect(famPatches[0]).toMatchObject({status:'noted'});
  await undoBox(page).locator('[data-undo-action]').click();
  await expect.poll(()=>famPatches.length).toBe(2);expect(famPatches[1]).toMatchObject({status:'new'});
  await expect(line(page,`f:${famId}`)).toBeVisible();
  // [무시]는 다른 값(dismissed).
  await pressRowAct(page,line(page,`f:${famId}`),'dismissed');
  await expect.poll(()=>famPatches.length).toBe(3);expect(famPatches[2]).toMatchObject({status:'dismissed'});
  expect(famPatches[2].status).not.toBe(famPatches[0].status);
  await expect(line(page,`f:${famId}`)).toHaveCount(0);
  expect(await noWide(page)).toBe(true);
});
test('PC 1280: 줄 버튼은 마우스를 올리지 않아도 보이고, 우클릭은 [보낼 곳] 단추와 같은 창 — [무시]는 줄 버튼·되돌리기',async({page},info)=>{
  // FORGETWORK(2026-12-14): 업무 제안 줄 대신 같은 줄 메뉴(#forgetRowMenu)를 쓰는 가족 줄로 본다.
  const {famPatches}=await fixture(page,{width:1280});
  const a=line(page,`f:${famId}`),b=a;
  await page.mouse.move(2,2);
  await expect(a).toBeVisible();
  await expect.poll(()=>opacity(a.locator('.nbx-acts'))).toBe(1);await expect(a.locator('.nbx-acts > button:visible')).toHaveText(rowActs4(1280));
  if(ROW_SHOTS)await page.screenshot({path:`${ROW_SHOTS}/forget-row-pc-1280.png`});
  await page.screenshot({path:info.outputPath('forget-row-pc-1280.png')});
  // 우클릭(줄 내용 위) = 그 줄 ⋯ 메뉴. ([내 일 아님]은 업무 제안 줄과 함께 없앴다.)
  await a.locator('.nbx-meta').click({button:'right'});
  const menu=page.locator('#forgetRowMenu');
  // FORGET-보낼곳순서: 가족 줄은 항목이 [보낼 곳…] 하나뿐이라 우클릭도 [보낼 곳] 단추처럼 곧바로 보낼 곳 창(MN3) — 순서 [가족 노트에][일정으로][할 일로][다른 노트에].
  await expect(page.locator('#forgetSendSheet [data-nbx-send]')).toHaveText(['가족 노트에','일정으로','할 일로','다른 노트에']);
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();await expect(page.locator('#forgetSendSheet')).toBeHidden();
  // [무시]는 줄 버튼(무시로 빼고 되돌리기).
  await b.locator('[data-nbx-act="dismissed"]').click();
  await expect(b).toHaveCount(0);
  await expect.poll(()=>famPatches.length).toBe(1);expect(famPatches[0]).toMatchObject({status:'dismissed'});
  await page.locator('[data-undo-action]').click();
  await expect(line(page,`f:${famId}`)).toBeVisible();
});

// 폴드 접힘(344)·폰 412·폴드 펼침 884(터치): 같은 규칙, 줄 버튼은 한 줄·넘침 없음, 출처·날짜 글이 먼저 줄어든다. 동작은 기존 길 그대로.
for(const width of [344,412,884])test(`폰 ${width}(터치): 줄에는 [이미 함][참고함][무시] + [보낼 곳] 또는 ⋯, 각 동작은 기존 길`,async({browser},info)=>{
  const ctx=await browser.newContext({hasTouch:true,isMobile:width<761,viewport:{width,height:900}});
  const page=await ctx.newPage();
  const {famPatches,notePatches}=await fixture(page,{width});
  for(const r of [`f:${famId}`,`u:${uid(1)}`])await expect(line(page,r).locator('.nbx-acts > button:visible')).toHaveText(rowActs4(width,r));
  // 출처·날짜 글은 줄마다 조금은 남는다(단추가 다 밀어내지 않음 — 0이 아니라 글자 몇 자 + …). 리눅스 CI 글꼴은 로컬보다 넓어 344에서 약 30px.
  for(const w of await list(page).locator('[data-nbx-row] .nbx-row2 > .nbx-meta').evaluateAll(ms=>ms.map(m=>m.getBoundingClientRect().width)))expect(w).toBeGreaterThanOrEqual(24);
  // 줄 버튼은 내용 아래 작은 줄 한 줄(출처 꼬리표와 같은 줄, 아래로 떨어지지 않음).
  for(const r of await list(page).locator('[data-nbx-row] .nbx-row2').evaluateAll(rs=>rs.map(r=>{const m=r.querySelector('.nbx-meta'),a=r.querySelector('.nbx-acts');return Math.abs(m.getBoundingClientRect().top-a.getBoundingClientRect().top)<m.getBoundingClientRect().height+4&&a.getBoundingClientRect().top<m.getBoundingClientRect().bottom;})))expect(r).toBe(true);
  for(const r of await list(page).locator('[data-nbx-row] .nbx-acts').evaluateAll(oneLine)){expect(r.one).toBe(true);expect(r.right).toBeLessThanOrEqual(width);}
  expect(await noWide(page)).toBe(true);
  if(ROW_SHOTS)await page.screenshot({path:`${ROW_SHOTS}/forget-row-phone-${width}.png`});
  await page.screenshot({path:info.outputPath(`forget-row-phone-${width}.png`)});
  // 가족 줄 [보낼 곳] 단추 → 창(업무 노트 없음). [무시]는 줄 버튼(가족 상태 dismissed).
  await line(page,`f:${famId}`).getByRole('button',{name:'보낼 곳',exact:true}).tap();
  const menu=page.locator('#forgetRowMenu');
  await expect(page.locator('#forgetSendSheet [data-nbx-send]')).toHaveText(['가족 노트에','일정으로','할 일로','다른 노트에']);
  if(ROW_SHOTS&&width===412)await page.screenshot({path:`${ROW_SHOTS}/forget-row-phone-menu-412.png`});
  await page.keyboard.press('Escape');await expect(page.locator('#forgetSendSheet')).toBeHidden();await expect(menu).toBeHidden();
  await line(page,`f:${famId}`).locator('[data-nbx-act="dismissed"]').tap();
  await expect.poll(()=>famPatches.length).toBe(1);expect(famPatches[0]).toMatchObject({status:'dismissed'});
  // 업데이트 줄 ⋯(정리함 메뉴, 같은 표): [할 일로][보낼 곳…] · 가는 줄 · 나머지. [참고함]·[보류로](=[무시])는 없다. [무시]는 줄 버튼 = 보류.
  await openRowMenuOn(line(page,`u:${uid(1)}`),'.nbx-more');
  const umenu=page.locator('#basketRowMenu');
  await expect(umenu).toBeVisible();
  expect(await menuTexts(umenu)).toEqual(['보낼 곳…','—','복사','수정','연결하기','한 일 재료로 남기기','삭제']);
  await page.keyboard.press('Escape');await expect(umenu).toBeHidden();
  await line(page,`u:${uid(1)}`).locator('[data-nbx-act="dismissed"]').tap();
  await expect.poll(()=>notePatches.length).toBe(1);expect(notePatches[0].body.archived_at).toBeTruthy();
  await ctx.close();
});


for(const width of [344,412,1280])test(`FORGET-줄단추정리 ${width}px: 줄 [이미 함][참고함][무시] + (항목 하나 줄 [보낼 곳] · 둘 이상 줄 ⋯) · 하위 창 노트 갈래 · ⋯ 안 [참고함][무시] 없음 · 한 줄`,async({page})=>{
  await fixture(page,{width,features:['telegram','family']});
  const keys=[`f:${famId}`,`u:${uid(1)}`]; // FORGETWORK(2026-12-14): 업무 제안(c:) 줄은 없다
  for(const k of keys)await expect(line(page,k)).toBeVisible();
  for(const k of keys){
    expect(await rowActs(line(page,k)),k).toEqual([...ROW_ACTS,k.startsWith('u:')?'more':'send']); // 항목 둘 이상 = ⋯ 유지, 하나 = [보낼 곳] 단추(모든 폭)
    await expect(line(page,k).locator('[data-nbx-act="dismissed"]')).toHaveText('무시');
    // 작은 줄은 한 줄(단추·⋯ 세로 범위가 겹침), 오른쪽 끝이 화면 안, 단추는 줄지 않음(글자 그대로), 누르는 범위 44px.
    const g=await line(page,k).locator('.nbx-row2').evaluate(r=>{const kids=[...r.querySelectorAll('.nbx-acts > *')].filter(b=>b.getClientRects().length).map(b=>b.getBoundingClientRect());const meta=r.firstElementChild.getBoundingClientRect();
      return {one:Math.max(...kids.map(b=>b.top))<Math.min(...kids.map(b=>b.bottom))&&meta.top<Math.min(...kids.map(b=>b.bottom)),right:Math.max(...kids.map(b=>b.right)),fits:[...r.querySelectorAll('.nbx-act')].every(b=>{const t=document.createRange();t.selectNodeContents(b);return t.getBoundingClientRect().width<=b.getBoundingClientRect().width+0.5;}),
        touch:[...r.querySelectorAll('.nbx-act')].every(b=>parseFloat(getComputedStyle(b,'::after').height)>=44)};});
    expect(g.one,k).toBe(true);expect(g.right,k).toBeLessThanOrEqual(width);expect(g.fits,`fits ${k}`).toBe(true);expect(g.touch,`touch ${k}`).toBe(true);
  }
  // 폰: 단추의 누르는 범위(44px)가 위 글의 가운데를 덮지 않는다(글을 눌렀는데 [이미 함]이 눌리지 않게) — 줄 단추 바로 위, 글 가운데 높이에서 본다.
  if(width<=760)for(const k of keys)expect(await line(page,k).evaluate(r=>{const b=r.querySelector('.nbx-body').getBoundingClientRect(),y=b.top+b.height/2;
    return [...r.querySelectorAll('.nbx-acts > button')].filter(x=>{const q=x.getBoundingClientRect();return document.elementFromPoint(q.left+q.width/2,y)?.closest('button')===x;}).map(x=>x.textContent);}),`글 가운데를 덮는 단추 ${k}`).toEqual([]);
  expect(await noWide(page)).toBe(true);
  // MU2-2 FORGET-보낼곳: 줄 ⋯ = [할 일로][보낼 곳…], [참고함]·[무시]·[이미 함] 없음. [보낼 곳…] 하위 창 = 그 줄의 노트 갈래 · [일정으로] · [다른 노트에].
  const menu=page.locator('#forgetRowMenu'),sheet=page.locator('#forgetSendSheet');
  const items=async()=>menu.locator('button, hr').evaluateAll(xs=>xs.map(x=>x.tagName==='HR'?'—':x.textContent.trim()));
  const sendOf=async row=>{await expect(line(page,row).locator('.nbx-more')).toHaveCount(0);await line(page,row).getByRole('button',{name:'보낼 곳',exact:true}).click();await expect(sheet).toBeVisible();
    const t=await sheet.locator('[data-nbx-send]').allTextContents();await page.keyboard.press('Escape');await expect(sheet).toBeHidden();return t;};
  // 가족 줄: 업무 노트로 보내지 않으므로 하위 창에 [업무 노트에] 없음(FORGET-업무노트).
  // 가족 줄은 메뉴 항목이 하나뿐이라 ⋯ 없이 [보낼 곳] 단추 → 보낼 곳 창(MN3). 순서: 가족 노트에 · 일정으로 · 할 일로 · 다른 노트에.
  expect(await sendOf(`f:${famId}`)).toEqual(['가족 노트에','일정으로','할 일로','다른 노트에']);
  await expect(menu).toBeHidden();
  // 업데이트 줄 ⋯(basket.js 메뉴, 같은 표): [할 일로][보낼 곳…] · 가는 줄 · 나머지, [참고함]·[보류로](=[무시]) 없음.
  const umenu=page.locator('#basketRowMenu');
  await openRowMenuOn(line(page,`u:${uid(1)}`),'.nbx-more');await expect(umenu).toBeVisible();
  const u=await umenu.locator('button, hr').evaluateAll(xs=>xs.map(x=>x.tagName==='HR'?'—':x.textContent.trim()));
  expect(u.slice(0,2)).toEqual(['보낼 곳…','—']);
  expect(u.filter(x=>x!=='—').length).toBeLessThanOrEqual(8); // MN1
  expect(u).not.toContain('참고함');expect(u).not.toContain('보류로');expect(u).not.toContain('무시');expect(u).not.toContain('이미 함');
  expect(u).not.toContain('할 일로'); // 창 안으로 옮김 — 두 곳에 두지 않는다
  // 업데이트 줄 창 순서: [가족 노트에][업무 노트에][일정으로][할 일로] 그 뒤 나머지(가족 기능 켠 계정).
  await umenu.getByRole('button',{name:'보낼 곳…',exact:true}).click();await expect(sheet).toBeVisible();
  expect((await sheet.locator('[data-nbx-send]').allTextContents()).slice(0,4)).toEqual(['가족 노트에','업무 노트에','일정으로','할 일로']);
  await page.keyboard.press('Escape');await expect(sheet).toBeHidden();
});
test('FORGET-줄단추정리 412: 가족 기능이 없으면 [보낼 곳…] 하위 창 노트 갈래는 [업무 노트에]만',async({page})=>{
  // 메뉴 항목만 보는 시험 — 마우스 창(좁은 창 우클릭, C11)으로 연다. 손가락 흉내로 ⋯를 누르면 CI에서 180번 중 1번 메뉴가 안 열렸다(원인 미확정, PR #3918 남은 위험).
  // FORGETWORK(2026-12-14): 업무 제안 줄 대신 업데이트 줄 ⋯(정리함 메뉴, 같은 하위 창)로 본다.
  await fixture(page,{width:412,features:['telegram'],touch:false});
  await openRowMenuOn(line(page,`u:${uid(1)}`),'.nbx-more');
  const menu=page.locator('#basketRowMenu');await expect(menu).toBeVisible();
  await menu.getByRole('button',{name:'보낼 곳…',exact:true}).click();
  const send=page.locator('#forgetSendSheet [data-nbx-send]');
  await expect(send.first()).toHaveText('업무 노트에');
  await expect(page.locator('#forgetSendSheet [data-nbx-send="note-family"]')).toHaveCount(0);
});

