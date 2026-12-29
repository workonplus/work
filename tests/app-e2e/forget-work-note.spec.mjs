// FORGET-업무노트(2026-11-28 사용자 결정 "가족 노트를 업무용으로 하나 더 만드는 거임" · "아예 업무 노트로·가정 노트로 나눠 달라"):
// - 잊지 말기 줄의 [노트로] 자리가 [업무 노트에]·[가족 노트에]. 고르기 창 없이 그 노트 맨 위 '☐ 내용 (출처 날짜)' 한 줄, 그 줄은 목록에서 빠지고 되돌리기는 노트 줄까지.
// - 업무 노트가 아직 없으면 처음 한 번만 폴더를 고른다('업무 노트', metadata.work_list — 일반 노트, AI 설정을 보내지 않음). 그 뒤로는 고르지 않는다.
// - 맨 위 '업무 · 기억할 것' 3줄(가족 칸과 같은 부품) · [↻ 다른 줄] · 줄 ⋯ [과거 기록으로](같은 폴더 '과거 기록' 업무 노트, metadata.work_past) · 되돌리기.
// - 가족 기능이 없는 계정에는 [가족 노트에]가 없고 가족 표를 부르지 않는다. 가족 줄은 [가족 노트에]만(업무 노트로 보내지 않음, AI 제외 노트에만 씀).
// 서버는 흉내(PATCH는 id·updated_at·ai_export_allowed·family_list·work_list 조건을 지킴), 글·이름은 모두 지어낸 것. 폰 412 · PC 1280.
import {test,expect} from '@playwright/test';
import {folderSheet,pickInSheet} from './helpers/folder-sheet.mjs';
import {pressRowAct,sendSheet} from './helpers/nbx-act.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {fingerIfPhone} from './helpers/finger.mjs'; 
// PCM2: 넓은 화면(761px~)은 업무 제안·가족·소식 줄 ⋯ 없음(우클릭·꾹 누르기) — 업데이트 줄(u:)은 제 ⋯ 그대로.
const rowActs4=(width,row='')=>['이미 함','참고함','무시',String(row).startsWith('u:')?'⋯':'보낼 곳']; // FORGET-보낼곳바깥단추(2026-12-18 사용자 결정): 메뉴 항목이 하나뿐인 가족 줄은 모든 폭에서 ⋯ 대신 [보낼 곳]
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const cid=n=>`c0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const famId='f0000000-0000-4000-8000-000000000001';
const WORK='a0000000-0000-4000-8000-000000000001',FAM='a0000000-0000-4000-8000-000000000002';
const N=n=>`b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const P=text=>({type:'paragraph',attrs:{style:'body2'},content:text?[{type:'text',text}]:[]});
const DOC=(...lines)=>({v:'ed1',doc:{type:'doc',content:lines.map(P)}});
const note=(n,over)=>({id:N(n),workspace_id:'w',kind:'note',title:`가짜 노트 ${n}`,attachments:[],created_at:'2026-10-01T00:00:00Z',archived_at:null,...over});
const OTHER=()=>note(1,{title:'가짜 회의 정리',raw_text:'예전 줄',doc:DOC('예전 줄'),updated_at:'2026-10-05T00:00:00Z',ai_export_allowed:true,metadata:{folder_id:WORK,folder:'01. 업무메모'}});
const FAMLIST=()=>note(2,{title:'잊지 말기',raw_text:'☐ 지어낸 예전 가족 줄',doc:DOC('☐ 지어낸 예전 가족 줄'),updated_at:'2026-10-04T00:00:00Z',ai_export_allowed:false,metadata:{family_list:true,folder_id:FAM,folder:'가족'}});
const WLINES=['☐ 예시: 회의 자료 미리 보내기','☐ 예시: 견적 다시 받기','☐ 예시: 방문 일정 확인','☐ 예시: 서류 도장 받기','☐ 예시: 보고서 초안 돌리기'];
const WORKLIST=(lines=WLINES)=>note(3,{title:'업무 노트',raw_text:lines.join('\n'),doc:DOC(...lines),updated_at:'2026-10-03T00:00:00Z',ai_export_allowed:true,metadata:{work_list:true,folder_id:WORK,folder:'01. 업무메모'}});
const FOLDERS=()=>[{id:WORK,parent_id:null,name:'01. 업무메모',sort_order:0,created_at:'2026-10-01T00:00:00Z'},{id:FAM,parent_id:null,name:'가족',sort_order:1,created_at:'2026-10-01T00:00:00Z'}];
const cand=n=>({id:cid(n),kind:'request',summary:`가짜 요청 ${n}`,due:null,source_kind:'telegram',source_id:`d0000000-0000-4000-8000-00000000000${n}`,source_day:'2026-10-06',evidence:'근거',project_id:null,organization_id:null,status:'open',task_id:null,task_due:null,created_at:`2026-10-06T0${n}:00:00Z`,decided_at:null});
// 미분류 업데이트 줄(app_notes kind basket) — 업무 제안 줄 대신 목록 줄 자리 시험에 쓴다.
const UPD=()=>({id:'10000000-0000-4000-8000-000000000001',workspace_id:'w',kind:'basket',title:null,raw_text:'지어낸 업데이트 하나',occurred_at:'2026-10-06T01:00:00Z',created_at:'2026-10-06T00:00:00Z',updated_at:'2026-10-06T00:00:00Z',archived_at:null,ai_export_allowed:true,metadata:{},attachments:[]});
const family=()=>[{id:famId,kind:'plan',body:'지어낸 약속 한 줄',said_when:null,firmness:'planned',origin:'telegram',origin_day:'2026-10-05',status:'new',created_at:'2026-10-06T00:30:00Z'}];
const eqv=v=>v?.replace(/^eq\./,'');
const textOf=row=>(row?.doc?.doc?.content||[]).map(p=>(p.content||[]).map(c=>c.text).join(''));

async function fixture(page,{width=412,features=['telegram'],rows=[OTHER()],cands=[cand(1),cand(2)],beforeBasket=null}={}){
  await page.setViewportSize({width,height:860});
  await fingerIfPhone(page,width); // 폰 폭 시험은 손가락 기기(helpers/finger.mjs)
  const fams=family(),f={rows,cands,famCalls:0,famPatches:[],candPatches:[],posts:[],docPatches:[],remind:[]};
  await openHome(page,{beforeLoad:async()=>{
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/rpc/app_my_features',r=>r.fulfill({json:features}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_candidates',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      if(req.method()==='PATCH'){const id=eqv(q.get('id')),body=req.postDataJSON(),row=cands.find(c=>c.id===id);f.candPatches.push({id,body});if(!row)return r.fulfill({json:[]});Object.assign(row,body);return r.fulfill({json:[{id,status:row.status,task_id:null,decided_at:row.decided_at}]});}
      return r.fulfill({json:q.get('status')==='eq.open'?cands.filter(c=>c.status==='open'):cands.filter(c=>c.status!=='open')});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_todo_feedback',r=>r.request().method()==='POST'?r.fulfill({status:201,json:[{id:'e0000000-0000-4000-8000-000000000001'}]}):r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&['/rest/v1/app_feed_items','/rest/v1/app_journal_memorable','/rest/v1/app_record_links','/rest/v1/app_note_comments'].includes(u.pathname),r=>r.fulfill({json:[]}));
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>r.fulfill({json:{ok:true,skipped:'fresh'}}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_family_notes',r=>{
      f.famCalls++;
      const req=r.request();
      if(req.method()==='PATCH'){const id=eqv(new URL(req.url()).searchParams.get('id')),body=req.postDataJSON();f.famPatches.push({id,body});Object.assign(fams.find(n=>n.id===id)||{},body);return r.fulfill({json:[{id}]});}
      return r.fulfill({json:fams.filter(n=>n.status==='new')});
    });
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',r=>r.fulfill({json:FOLDERS()}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
      const req=r.request(),q=new URL(req.url()).searchParams;
      const hit=row=>(!q.get('kind')||row.kind===eqv(q.get('kind')))&&(!q.get('id')||row.id===eqv(q.get('id')))&&(!q.get('updated_at')||row.updated_at===eqv(q.get('updated_at')))
        &&(!q.get('ai_export_allowed')||String(row.ai_export_allowed)===q.get('ai_export_allowed').replace(/^is\./,''))
        &&['family_list','family_past','work_list','work_past'].every(k=>!q.get(`metadata->>${k}`)||row.metadata?.[k]===true);
      if(req.method()==='POST'){const body=req.postDataJSON(),row={id:N(90+f.posts.length),attachments:[],archived_at:null,metadata:{},ai_export_allowed:true,...body,updated_at:`2026-10-06T0${f.posts.length+1}:00:00Z`};f.posts.push(body);rows.push(row);return r.fulfill({status:201,json:[row]});}
      if(req.method()==='PATCH'){
        const body=req.postDataJSON(),list=rows.filter(hit);
        if(body.metadata&&!('doc' in body))f.remind.push({query:Object.fromEntries(q),body});else f.docPatches.push({query:Object.fromEntries(q),body});
        list.forEach(row=>Object.assign(row,body,'doc' in body?{updated_at:`2026-10-07T0${f.docPatches.length}:00:00Z`}:{}));return r.fulfill({json:list});
      }
      const out=rows.filter(hit).sort((a,b)=>String(b.updated_at).localeCompare(String(a.updated_at)));
      return r.fulfill({json:q.get('limit')?out.slice(0,Number(q.get('limit'))):out});
    });
  }});
  await expect(page.locator('#homeView [data-journal-day]')).toBeVisible();
  if(beforeBasket)await beforeBasket();
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('#basketView [data-forget-section]')).toBeVisible();
  return f;
}
const line=(page,id)=>page.locator(`#basketView [data-nbx-row="${id}"]`);
const workBox=page=>page.locator('#basketView [data-work-remind]');
const undo=page=>page.locator('[data-undo-notice]');
// 화면 사진(docs/design/screens/forget-work-note)은 KPTU_SHOTS=1일 때만 찍는다(CI는 찍지 않음).
const shot=async(page,name)=>{if(!process.env.KPTU_SHOTS)return;const {mkdirSync}=await import('node:fs');mkdirSync('docs/design/screens/forget-work-note',{recursive:true});await page.screenshot({path:`docs/design/screens/forget-work-note/${name}.png`});};

// FORGETWORK(2026-12-14 사용자 결정, 요청 4411): 업무 제안(후보) 줄은 잊지 말기 목록에서 없앴다 — 그 줄의 [업무 노트에]·[보낼 곳…]·폴더 고르기 시험은 줄과 함께 없앴다(업데이트 줄의 [업무 노트에]는 basket.spec이 본다).

for(const width of [412,1280])test(`가족 기능 계정: 가족 줄은 [가족 노트에]만 — 가족 '잊지 말기' 노트 맨 위(AI 제외 노트에만) ${width}`,async({page})=>{
  const f=await fixture(page,{width,features:['telegram','family'],rows:[OTHER(),FAMLIST(),WORKLIST()]});
  const fam=line(page,`f:${famId}`);
  await expect(fam).toBeVisible();
  // MU2-2: 노트 갈래는 ⋯ [보낼 곳…] 하위 창 맨 위. 가족 줄은 [가족 노트에]만(업무 제안 줄은 FORGETWORK로 없앴다).
  await expect(fam.locator('.nbx-acts > button:visible')).toHaveText(rowActs4(width));
  const send=sendSheet(page).locator('[data-nbx-send]');
  // FORGET-보낼곳바깥단추: 가족 줄은 ⋯ 없이 [보낼 곳] 단추 → 보낼 곳 창.
  await expect(fam.locator('.nbx-more')).toHaveCount(0);
  await fam.getByRole('button',{name:'보낼 곳',exact:true}).click();
  await expect(send).toHaveText(['가족 노트에','일정으로','할 일로','다른 노트에']);
  await shot(page,`menu-${width}`);
  await page.keyboard.press('Escape');await expect(sendSheet(page)).toBeHidden();
  await shot(page,`rows-${width}`);
  await pressRowAct(page,fam,'note-family');
  await expect.poll(()=>f.docPatches.length).toBe(1);
  expect(f.docPatches[0].query).toMatchObject({id:`eq.${N(2)}`,ai_export_allowed:'is.false'});
  expect(textOf(f.rows.find(r=>r.id===N(2)))).toEqual(['☐ 지어낸 약속 한 줄 (텔레그램 10/5)','☐ 지어낸 예전 가족 줄']);
  await expect.poll(()=>f.famPatches.length).toBe(1);
  expect(f.famPatches[0]).toMatchObject({id:famId,body:{status:'kept'}});
  await expect(undo(page)).toContainText('가족 노트에 넣었어요');
  await expect(fam).toHaveCount(0);
  expect(f.posts).toHaveLength(0);
  // 두 칸이 함께: 가족 위, 업무 아래. 업무 칸은 3/5.
  await expect(page.locator('#basketView [data-fam-remind] .nbx-head')).toContainText('가족 · 기억할 것');
  await expect(workBox(page).locator('.nbx-head')).toContainText('3/5');
  await shot(page,`two-boxes-${width}`);
});

for(const width of [412,1280])test(`'업무 · 기억할 것' 3줄 · [↻ 다른 줄] · ⋯ [과거 기록으로]는 같은 폴더 업무 '과거 기록' 노트(일반 노트), 되돌리기는 제자리 ${width}`,async({page})=>{
  const f=await fixture(page,{width,features:[],rows:[OTHER(),WORKLIST()]});
  await expect(workBox(page).locator('.fam-remind-text')).toHaveText(WLINES.slice(0,3));
  await expect(workBox(page).locator('.nbx-head')).toContainText('3/5');
  await expect.poll(()=>f.remind.length).toBe(1);
  expect(f.remind[0].body.metadata).toMatchObject({work_list:true,remind:{day:'2026-10-06'}});
  expect(f.remind[0].query.ai_export_allowed).toBeUndefined();
  await workBox(page).locator('[data-fam-other]').click();
  await expect.poll(()=>workBox(page).locator('.fam-remind-text').allTextContents()).toEqual([WLINES[0],WLINES[3],WLINES[4]]);
  await workBox(page).locator('[data-fam-more]').nth(1).click();
  const menu=page.locator('#familyRemindMenu');
  await expect(menu.locator('button')).toHaveText(['노트에서 보기','과거 기록으로']);
  await menu.locator('[data-fam-menu="past"]').click();
  await expect.poll(()=>f.posts.length).toBe(1);
  expect(f.posts[0]).toMatchObject({kind:'note',title:'과거 기록',metadata:{work_past:true,folder_id:WORK,folder:'01. 업무메모'},raw_text:`10/6 · ${WLINES[3]}`});
  expect('ai_export_allowed' in f.posts[0]).toBe(false);
  expect(f.posts[0].metadata.family_past).toBeUndefined();
  expect(f.docPatches[0].query).toMatchObject({id:`eq.${N(3)}`});
  expect(f.docPatches[0].query.ai_export_allowed).toBeUndefined();
  await expect(undo(page)).toContainText('과거 기록으로 옮겼어요');
  await expect(workBox(page).locator('.nbx-head')).toContainText('/4');
  await undo(page).locator('[data-undo-action]').click();
  await expect(undo(page)).toContainText('되돌렸어요');
  expect(textOf(f.rows.find(r=>r.id===N(3)))).toEqual(WLINES);
  await expect(workBox(page).locator('.nbx-head')).toContainText('/5');
  // 가족 칸은 없다(가족 노트 없음).
  await expect(page.locator('#basketView [data-fam-remind]')).toBeHidden();
});

// FORGET-업무메모입력(2026-12-12 사용자 결정 "잊지말기 창에 업무 기록으로 수기로 입력해서 보낼 입력창 하나 … 랜덤으로 3개씩 보여주는 건 유지"):
// '업무 · 기억할 것' 칸 맨 아래 한 줄 입력칸. Enter = 업무 노트 맨 위 '☐ 메모' 한 줄(일반 노트 그대로 — AI 설정 조건 없음), 빈 글은 아무것도 안 씀,
// 더한 뒤 입력칸은 비고 초점 그대로, 3줄 보기는 그대로(전체 수만 늘어남). 업무 입력칸은 가족 노트를 쓰지 않는다(가족 칸 입력칸은 아래 시험).
const memoInput=page=>workBox(page).locator('[data-fam-input]');
for(const width of [412,1280])test(`업무 칸 손 메모 입력칸: Enter로 업무 노트 맨 위 한 줄 · 빈 글 막기 · 비우고 초점 유지 · 3줄 보기 그대로 · 가족 칸 그대로 ${width}`,async({page})=>{
  const f=await fixture(page,{width,features:['telegram','family'],rows:[OTHER(),FAMLIST(),WORKLIST()]});
  await expect(workBox(page).locator('.fam-remind-text')).toHaveText(WLINES.slice(0,3));
  await expect(memoInput(page)).toBeVisible();
  await expect(memoInput(page)).toHaveAttribute('placeholder','한 줄 쓰고 Enter');
  // 콤팩트 한 줄(창 안 한 줄 입력칸 높이 --ds-field-height), 단추 없음, 가로로 넘치지 않음.
  const geo=await memoInput(page).evaluate(el=>{const r=el.getBoundingClientRect(),b=el.closest('[data-work-remind]').getBoundingClientRect();return {h:r.height,l:r.left-b.left,r:b.right-r.right,sw:document.documentElement.scrollWidth,w:innerWidth,btn:el.form.querySelectorAll('button').length};});
  expect(geo.h).toBeLessThanOrEqual(32);expect(geo.h).toBeGreaterThanOrEqual(24);expect(geo.btn).toBe(0);expect(geo.sw).toBeLessThanOrEqual(geo.w);
  // 가족 칸: 줄 그대로, 가족 칸에도 자기 입력칸이 하나(FORGET-가족메모입력).
  const famBox=page.locator('#basketView [data-fam-remind]');
  await expect(famBox.locator('.fam-remind-text')).toHaveText(['☐ 지어낸 예전 가족 줄']);
  await expect(famBox.locator('[data-fam-input]')).toHaveCount(1);
  // PC 우클릭은 입력칸의 기본 메뉴(줄 메뉴가 뜨지 않음).
  if(width>=761){await memoInput(page).click({button:'right'});await expect(page.locator('#familyRemindMenu')).toBeHidden();await page.keyboard.press('Escape');}
  // 빈 글(띄어쓰기만)은 아무것도 쓰지 않는다.
  await memoInput(page).fill('   ');await memoInput(page).press('Enter');
  await page.waitForTimeout(300);
  expect(f.docPatches).toEqual([]);expect(f.posts).toEqual([]);
  // 쓴 글은 업무 노트 맨 위 한 줄(고르기 창 없이).
  await memoInput(page).fill('지어낸 손 메모 한 줄');await memoInput(page).press('Enter');
  await expect.poll(()=>f.docPatches.length).toBe(1);
  expect(f.docPatches[0].query).toMatchObject({id:`eq.${N(3)}`,kind:'eq.note'});
  expect(f.docPatches[0].query.ai_export_allowed).toBeUndefined();
  expect('ai_export_allowed' in f.docPatches[0].body).toBe(false);
  expect(textOf(f.rows.find(r=>r.id===N(3)))).toEqual(['☐ 지어낸 손 메모 한 줄',...WLINES]);
  expect(f.posts).toEqual([]);
  await expect(folderSheet(page)).toHaveCount(0);
  await expect(memoInput(page)).toHaveValue('');
  await expect(memoInput(page)).toBeFocused();
  // 3줄 보기는 그대로, 전체 수만 늘어남.
  await expect(workBox(page).locator('.nbx-head')).toContainText('3/6');
  await expect(workBox(page).locator('.fam-remind-text')).toHaveText(WLINES.slice(0,3));
  // 가족 노트는 쓰지 않았다.
  expect(f.docPatches.some(p=>p.query.id===`eq.${N(2)}`)).toBe(false);
  await expect(famBox.locator('.fam-remind-text')).toHaveText(['☐ 지어낸 예전 가족 줄']);
  // 입력칸은 하단바·다른 칸에 가리지 않는다(가운데 점이 입력칸 자신).
  const top=await memoInput(page).evaluate(el=>{el.scrollIntoView({block:'center'});const r=el.getBoundingClientRect();const hit=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return hit===el;});
  expect(top).toBe(true);
  await shot(page,`memo-input-${width}`);
});

test('업무 노트가 없을 때 첫 손 메모: 폴더를 한 번 골라 업무 노트를 만들고 그 줄이 칸에 보인다',async({page})=>{
  const f=await fixture(page,{width:412,features:[]});
  await expect(memoInput(page)).toBeVisible();
  await memoInput(page).fill('첫 손 메모');await memoInput(page).press('Enter');
  await pickInSheet(page,['01. 업무메모']);
  await expect.poll(()=>f.posts.length).toBe(1);
  expect(f.posts[0]).toMatchObject({kind:'note',title:'업무 노트',raw_text:'☐ 첫 손 메모',metadata:{work_list:true,folder_id:WORK,folder:'01. 업무메모'}});
  expect('ai_export_allowed' in f.posts[0]).toBe(false);
  await expect(workBox(page).locator('.fam-remind-text')).toHaveText(['☐ 첫 손 메모']);
  await expect(memoInput(page)).toHaveValue('');
  await expect(memoInput(page)).toBeFocused();
});

test('업무 노트에 넣지 못하면 쓴 글은 입력칸에 남고 칸 안 상태 줄에 알린다',async({page})=>{
  const f=await fixture(page,{width:412,features:[],rows:[OTHER(),WORKLIST()]});
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{const req=r.request();if(req.method()==='PATCH'&&'doc' in (req.postDataJSON()||{}))return r.fulfill({status:500,json:{message:'지어낸 서버 오류'}});return r.fallback();});
  await memoInput(page).fill('남아야 할 메모');await memoInput(page).press('Enter');
  await expect(workBox(page).locator('[data-fam-status]')).toHaveText('업무 노트에 넣지 못했어요. 다시 해 주세요.');
  await expect(memoInput(page)).toHaveValue('남아야 할 메모');
  expect(textOf(f.rows.find(r=>r.id===N(3)))).toEqual(WLINES);
});

// RC5-01 열 때 최종 모양: 업무 칸(머리 줄 + 입력칸)은 업무 노트를 읽기 전부터 자리에 있다. 읽은 뒤에 칸이 새로 끼어들어 아래 목록·열린 줄 메뉴를
// 밀면 안 된다(메뉴가 ⋯에서 떨어져 보이던 고장). 업무 노트 읽기를 붙잡아 둔 동안 칸이 보이고, 풀어도 잊지 말기 목록 첫 줄 자리가 그대로.
test('업무 칸은 업무 노트를 읽기 전부터 자리에 있고, 읽은 뒤에도 아래 목록이 밀리지 않는다',async({page})=>{
  let release;const held=new Promise(r=>{release=r;});
  await fixture(page,{width:412,features:[],rows:[OTHER(),UPD()],beforeBasket:()=>page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes'&&u.searchParams.has('metadata->>work_list'),async r=>{if(r.request().method()==='GET')await held;return r.fallback();})});
  await expect(memoInput(page)).toBeVisible();
  const row=line(page,`u:${UPD().id}`);await expect(row).toBeVisible();
  const before=await row.evaluate(el=>Math.round(el.getBoundingClientRect().top));
  release();
  await page.waitForTimeout(400);
  expect(await row.evaluate(el=>Math.round(el.getBoundingClientRect().top))).toBe(before);
  await expect(memoInput(page)).toBeVisible();
});

// REMIND-글만노트(2026-12-13): Claude 연결로 본문을 바꿔 편집기 서식(doc)이 없고 글만 남은 업무 노트도 '업무 · 기억할 것' 3줄이 보인다.
for(const width of [412,1280])test(`글만 남은 업무 노트도 '업무 · 기억할 것' 3줄 ${width}`,async({page})=>{
  const plain=WORKLIST();plain.doc=null;plain.raw_text=WLINES.join('\n\n');
  await fixture(page,{width,features:[],rows:[OTHER(),plain]});
  await expect(workBox(page).locator('.fam-remind-text')).toHaveText(WLINES.slice(0,3));
  await expect(workBox(page).locator('.nbx-head')).toContainText('3/5');
});

// FORGET-가족메모입력(2026-12-13 사용자 결정 "가족에도 위에처럼 입력창 하나 추가"): 가족 칸 입력칸 Enter = 가족 '잊지 말기' 노트 맨 위 한 줄.
// 업무 노트는 쓰지 않고, 입력칸은 비고 초점 그대로. 가족 노트가 없으면 가족 칸(과 입력칸)은 없다(위 시험).
for(const width of [412,1280])test(`가족 칸 손 메모 입력칸: Enter로 가족 노트 맨 위 한 줄 · 업무 노트 그대로 ${width}`,async({page})=>{
  const f=await fixture(page,{width,features:['telegram','family'],rows:[OTHER(),FAMLIST(),WORKLIST()]});
  const famBox=page.locator('#basketView [data-fam-remind]'),famInput=famBox.locator('[data-fam-input]');
  await expect(famInput).toBeVisible();
  await expect(famInput).toHaveAttribute('placeholder','한 줄 쓰고 Enter');
  await expect(famInput).toHaveAttribute('aria-label','가족 잊지 말기 더하기');
  await famInput.fill('   ');await famInput.press('Enter');
  await page.waitForTimeout(300);
  expect(f.docPatches).toEqual([]);
  await famInput.fill('지어낸 가족 메모');await famInput.press('Enter');
  await expect.poll(()=>f.docPatches.length).toBe(1);
  expect(f.docPatches[0].query).toMatchObject({id:`eq.${N(2)}`,ai_export_allowed:'is.false'});
  expect(textOf(f.rows.find(r=>r.id===N(2)))).toEqual(['☐ 지어낸 가족 메모','☐ 지어낸 예전 가족 줄']);
  expect(f.posts).toEqual([]);
  await expect(famInput).toHaveValue('');
  await expect(famInput).toBeFocused();
  await expect(famBox.locator('.nbx-head')).toContainText('2/2');
  expect(f.docPatches.some(p=>p.query.id===`eq.${N(3)}`)).toBe(false);
});
