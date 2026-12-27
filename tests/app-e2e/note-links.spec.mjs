import { test, expect } from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
// S69-98 NOTE-에버노트 ⑧(사용자 11/25 "좋아 모두 다 넣어!", S69-96 '@ 노트 연결'과 하나로): 노트 고치기에서 '[[' → 노트 고르기 목록 →
// Enter = 그 노트 제목 링크(보통 링크, 주소는 이 앱의 그 노트). 저장은 기존 노트 저장 하나(doc 안 링크). 읽기 화면에서 누르면 앱 안에서 그 노트,
// 그 노트 아래 '가리키는 노트' 한 줄. 새 칸·새 표 없음. 합성 데이터, 390·1280.
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const A='a6900000-0000-4000-8000-000000000001',B='a6900000-0000-4000-8000-000000000002',L='a6900000-0000-4000-8000-000000000009';
const note=(id,title,raw,at,extra={})=>({id,workspace_id:'w',kind:'note',title,raw_text:raw,occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null,...extra});
async function fixture(page,width,extra=[]){
 await page.setViewportSize({width,height:900});
 const notes=[note(A,'회의 메모','오늘 회의 정리','2026-11-20T01:00:00Z'),note(B,'임금 교섭 일정','교섭 날짜','2026-11-19T01:00:00Z'),note(L,'임금 비밀','잠긴 글','2026-11-18T01:00:00Z'),...extra];
 const writes=[],errors=[];let stamp=10;
 page.on('pageerror',e=>errors.push(e.message));
 await openHome(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams,method=req.method();
  const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'))&&(!q.get('updated_at')||'eq.'+row.updated_at===q.get('updated_at'));
  if(method==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:notes.filter(pick).map(x=>structuredClone(x))});}
  if(method==='PATCH'){const body=req.postDataJSON();writes.push({query:Object.fromEntries(q),body});const hit=notes.filter(pick);for(const row of hit)Object.assign(row,body,{updated_at:`2026-11-21T00:00:${String(stamp++).padStart(2,'0')}Z`});return r.fulfill({json:hit.map(x=>structuredClone(x))});}
  return r.fulfill({status:500,json:{}});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
 await page.route(SB+'/rest/v1/rpc/app_search_records',r=>r.fulfill({json:{words:[],groups:[]}}));
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
 await expect(page.locator(`[data-note-row="${A}"]`)).toBeVisible();
 return {notes,writes,errors};
}
for(const width of [390,1280]){
 test(`[[ 노트 연결: 고르기 → 링크 저장 → 누르면 그 노트 · 가리키는 노트 한 줄 (${width})`,async({page})=>{
  asUser(page); // 넣은 기록(운영자 기능)이 없는 계정의 [[ 목록 — 노트만 나온다. 운영자 계정의 목록은 note-embed.spec.mjs가 본다
  test.setTimeout(60000);
  const f=await fixture(page,width);
  await page.locator(`[data-note-row="${A}"]`).click();
  await noteMenuAction(page,'data-note-edit',{width});
  const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
  await expect(field).toBeVisible();
  await field.click();await page.keyboard.press('Control+End');
  await page.keyboard.type(' 참고 [[');
  const pop=page.locator('.ed-notelink');
  await expect(pop).toBeVisible();
  // 자기 자신은 없다(잠긴 노트 흉내가 없으므로 둘).
  await expect(pop.locator('[data-ed-note-link]')).toHaveCount(2);
  await page.keyboard.type('임금 교');
  await expect(pop.locator('[data-ed-note-link]')).toHaveCount(1);
  await expect(pop.locator('[data-ed-note-link]')).toHaveText('임금 교섭 일정');
  await page.keyboard.press('Enter');
  await expect(pop).toBeHidden();
  const link=field.locator('a').filter({hasText:'임금 교섭 일정'});
  await expect(link).toHaveCount(1);
  await expect(field).not.toContainText('[[');
  // 저장: 기존 노트 저장 PATCH 하나, doc 안 보통 링크(이 앱의 그 노트 주소).
  await page.locator('[data-note-detail] [data-note-save]').click();
  await expect.poll(()=>f.writes.length).toBe(1);
  const saved=JSON.stringify(f.writes[0].body.doc);
  expect(saved).toContain(`?view=basket&note=${B}`);
  expect(Object.keys(f.writes[0].body).sort()).toEqual(expect.arrayContaining(['doc','raw_text']));
  // 읽기 화면에서 누르면 새 창이 아니라 그 노트가 열린다.
  const readLink=page.locator('[data-note-detail] [data-basket-read-text] a').filter({hasText:'임금 교섭 일정'});
  await expect(readLink).toBeVisible();
  const popups=[];page.on('popup',p=>popups.push(p));
  await readLink.click();
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('교섭 날짜');
  expect(popups).toEqual([]);
  // 그 노트 아래 '가리키는 노트' 한 줄 → 누르면 처음 노트로.
  const back=page.locator('[data-note-detail] [data-note-linkedby]');
  await expect(back).toBeVisible();
  await expect(back.locator(`[data-note-linkedby-id="${A}"]`)).toHaveText('회의 메모');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await back.locator(`[data-note-linkedby-id="${A}"]`).click();
  await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('오늘 회의 정리');
  expect(f.errors).toEqual([]);
 });
}
test('[[ 목록 Esc: 목록만 닫고 친 글자는 그대로 (1280)',async({page})=>{
 const f=await fixture(page,1280);
 await page.locator(`[data-note-row="${A}"]`).click();
 await noteMenuAction(page,'data-note-edit',{width:1280});
 const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
 await field.click();await page.keyboard.press('Control+End');
 await page.keyboard.type(' [[임금');
 await expect(page.locator('.ed-notelink')).toBeVisible();
 await page.keyboard.press('Escape');
 await expect(page.locator('.ed-notelink')).toBeHidden();
 await expect(field).toContainText('[[임금');
 await expect(page.locator('[data-note-detail] [data-note-body-field]')).toBeVisible();
 expect(f.errors).toEqual([]);
});
// FIX-main시험 #3284: '[[' 목록 부품이 늦게 와도(느린 망) 편집기가 보이는 순간부터 친 '[['는 목록을 연다.
// 고치기 전에는 편집기가 먼저 뜨고 부품을 나중에 불러와, 그 사이 친 '[['를 놓쳐 목록이 끝내 안 떴다.
test('[[ 목록 부품이 늦게 와도 편집기가 보이자마자 친 [[ 는 목록을 연다 (1280)',async({page})=>{
 const f=await fixture(page,1280);
 await page.route(u=>u.pathname.endsWith('/ed-note-link.js'),async r=>{await new Promise(res=>setTimeout(res,1500));await r.continue();});
 await page.locator(`[data-note-row="${A}"]`).click();
 await noteMenuAction(page,'data-note-edit',{width:1280});
 const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror');
 await expect(field).toBeVisible();
 await field.click();await page.keyboard.press('Control+End');
 await page.keyboard.type(' [[');
 await expect(page.locator('.ed-notelink')).toBeVisible();
 await expect(page.locator('.ed-notelink [data-ed-note-link]')).toHaveCount(2);
 expect(f.errors).toEqual([]);
});

// #4981 폰: 새 노트 창에도 '[[' 목록 · 목록은 자판 위 · [넣기 ▾] › [노트 연결]·[하위 노트] · 읽기 화면 링크에서 뒤로 한 번. 폰 412·폴드 폭 700, 터치, 자판 흉내(보이는 화면 520).
const KB=520,D='a6900000-0000-4000-8000-000000000004';
async function phone(page,width,extra=[]){
 const f=await fixture(page,width,extra);
 for(const n of f.notes)n.parent_note_id=null;
 const posts=f.posts=[];
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request();if(req.method()!=='POST')return r.fallback();
  const body=req.postDataJSON(),at=`2026-11-22T00:00:0${posts.length}Z`,row=note(`a6900000-0000-4000-8000-0000000001${String(posts.length).padStart(2,'0')}`,body.title,body.raw_text,at,{parent_note_id:null,...body});
  posts.push(body);f.notes.unshift(row);return r.fulfill({json:[structuredClone(row)]});
 });
 return f;
}
const keyboard=(page,on)=>page.evaluate(([on,h])=>{const vv=window.visualViewport;if(on)Object.defineProperty(vv,'height',{configurable:true,get:()=>h});else delete vv.height;vv.dispatchEvent(new Event('resize'));},[on,KB]);
const NEW='#edWindow .ProseMirror';
async function newWindow(page){await page.locator('[data-note-new]:visible').first().click();await expect(page.locator(NEW)).toBeVisible();await page.locator(NEW).click();}
const insert=async(page,root,key)=>{await page.locator(`${root} .ed-tools [data-ed-cmd="gInsert"]`).click();await page.locator(`${root} [data-ed-panel="gInsert"] [data-ed-cmd="${key}"]`).click();};
// 상자가 다 보인다: 자판 위, 화면 안, 맨 위 겹.
const inSight=async(page,sel)=>expect.poll(()=>page.locator(sel).evaluate((b,h)=>{const r=b.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,r.bottom-6);return r.top>=0&&r.bottom<=h&&r.left>=0&&r.right<=innerWidth&&b.contains(t);},KB)).toBe(true);
for(const width of [412,700]){
 test(`폰 새 노트 창: [[ (자판 넣기·전각·미리 닫힌 괄호·조합) → 고르면 링크로 저장 (${width})`,async({page})=>{
  test.setTimeout(120000);
  const f=await phone(page,width);
  await newWindow(page);await keyboard(page,true);
  const pop=page.locator('.ed-notelink'),field=page.locator(NEW);
  await page.keyboard.insertText('［［');
  await expect(pop.locator('[data-ed-note-link]')).toHaveCount(3);await inSight(page,'.ed-notelink');
  await page.keyboard.press('Backspace');await page.keyboard.press('Backspace');await expect(pop).toBeHidden();
  // 자판이 ']]'를 미리 넣는 경우: 고르면 ']]'도 함께 바뀐다.
  await page.keyboard.insertText('[[]]');await page.keyboard.press('ArrowLeft');await page.keyboard.press('ArrowLeft');
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Input.imeSetComposition',{text:'임금 교',selectionStart:4,selectionEnd:4});
  await expect(pop.locator('[data-ed-note-link]')).toHaveText(['임금 교섭 일정']);
  await pop.locator('[data-ed-note-link]').tap();
  await expect(field.locator('a')).toHaveText('임금 교섭 일정');
  await expect.poll(async()=>(await field.innerText()).trim()).toBe('임금 교섭 일정');
  await keyboard(page,false);
  await page.locator('#edWindow [data-edw-save]').click();
  await expect.poll(()=>f.posts.length).toBe(1);
  expect(JSON.stringify(f.posts[0].doc)).toContain(`?view=basket&note=${B}`);
  // 저장하고 열린 새 노트에서 그 링크로 건너가면, 무엇으로 돌아가든 한 번에 새 노트로(요청 4325).
  const read=page.locator('[data-note-detail] [data-basket-read-text]'),link=read.locator('a',{hasText:'임금 교섭 일정'});
  for(const back of [()=>page.goBack(),()=>page.keyboard.press('Escape'),()=>page.locator('[data-note-detail] [data-note-back]').click(),()=>page.evaluate(()=>window.KPTURouter.back())]){
   await link.tap();await expect(read).toContainText('교섭 날짜');await back();await expect(link).toBeVisible();
  }
  expect(f.errors).toEqual([]);
 });
 test(`폰 고치기: 커서 줄이 자판에 가려도 [[·/ 목록은 자판 위 · [노트 연결]은 찾기 칸으로 (${width})`,async({page})=>{
  asUser(page); // 넣은 기록(운영자 기능)이 없는 계정의 [[ 목록 — 노트만 나온다. 운영자 계정의 목록은 note-embed.spec.mjs가 본다
  test.setTimeout(120000);
  const f=await phone(page,width,[note(D,'긴 노트',Array.from({length:40},(_,i)=>`줄 ${i}`).join('\n'),'2026-11-21T01:00:00Z')]);
  await page.locator(`[data-note-row="${D}"]`).click();
  await noteMenuAction(page,'data-note-edit',{width});
  const root='[data-note-detail]',field=page.locator(`${root} [data-note-body-field] .ProseMirror`),pop=page.locator('.ed-notelink');
  await expect(field).toBeVisible();await field.click();await page.keyboard.press('Control+End');await page.keyboard.press('Enter');
  await page.keyboard.type('[[');await expect(pop).toBeVisible();
  await keyboard(page,true);await inSight(page,'.ed-notelink'); // 목록이 뜬 뒤에 자판이 올라와도
  await page.keyboard.press('Backspace');await page.keyboard.press('Backspace');
  await page.keyboard.type('/');await inSight(page,'.ed-slash[aria-label="넣을 블록"]');await page.keyboard.press('Backspace');
  await insert(page,root,'noteLink');
  const find=pop.locator('.ed-notelink-find');await expect(find).toBeFocused();await inSight(page,'.ed-notelink');
  await expect(pop.locator('[data-ed-note-link]')).toHaveCount(3);
  await page.keyboard.insertText('교섭');await expect(pop.locator('[data-ed-note-link]')).toHaveCount(1);
  await pop.locator('[data-ed-note-link]').tap();
  await expect(pop).toBeHidden();await expect(field.locator('a')).toHaveText('임금 교섭 일정');await expect(field).toBeFocused();
  expect(f.errors).toEqual([]);
 });
}
test('폰 새 노트에서 하위 노트: 쓰던 글을 먼저 저장 → 하위 노트 → 이어 쓰고 뒤로가도 글이 남는다 (412)',async({page})=>{
 test.setTimeout(120000);
 const f=await phone(page,412);
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 await insert(page,'#edWindow','subnote');
 await expect.poll(()=>f.posts.length).toBe(2);
 expect(f.posts[0].raw_text).toContain('쓰던 글');expect(f.posts[0].parent_note_id).toBeUndefined();
 const parent=f.notes.find(n=>n.raw_text.includes('쓰던 글')).id,child=f.notes.find(n=>n.parent_note_id===parent).id;
 const name=page.locator('#edWindow .ed-subnote-input');await expect(name).toBeFocused();
 await page.keyboard.insertText('첫 하위');await page.keyboard.press('Enter');
 await expect.poll(()=>f.notes.find(n=>n.id===child).title).toBe('첫 하위');
 await page.locator(NEW).locator('p').last().click();await page.keyboard.type('뒤에 쓴 글');
 await page.goBack();
 await expect(page.locator('#edWindow')).toHaveCount(0);
 const read=page.locator('[data-note-detail] [data-basket-read-text]');
 await expect(read).toContainText('뒤에 쓴 글');
 expect(f.posts.length).toBe(2);
 await read.locator('.ed-subnote',{hasText:'첫 하위'}).tap();
 await expect(page.locator('[data-note-crumb]')).toContainText('첫 하위');
 await page.goBack();
 await expect(read).toContainText('뒤에 쓴 글');
 expect(f.errors).toEqual([]);
});
test('폰 읽기 화면: 연결한 노트를 누르고 뒤로 한 번 = 읽던 자리 (412)',async({page})=>{
 test.setTimeout(120000);
 const p=content=>({type:'paragraph',attrs:{style:'body'},content});
 const doc={v:'ed1',doc:{type:'doc',content:[...Array.from({length:50},(_,i)=>p([{type:'text',text:`줄 ${i}`}])),p([{type:'text',text:'임금 교섭 일정',marks:[{type:'link',attrs:{href:`https://work.example.com/app/?view=basket&note=${B}`}}]}])]}};
 const f=await phone(page,412,[note(D,'긴 노트','줄','2026-11-21T01:00:00Z',{doc,parent_note_id:null})]);
 await page.locator(`[data-note-row="${D}"]`).click();
 const read=page.locator('[data-note-detail] [data-basket-read-text]'),link=read.locator('a',{hasText:'임금 교섭 일정'});
 await link.scrollIntoViewIfNeeded();await page.waitForTimeout(200);
 const y=await page.evaluate(()=>scrollY);expect(y).toBeGreaterThan(200);
 await link.tap();await expect(read).toContainText('교섭 날짜');
 await page.goBack();
 await expect(link).toBeVisible();
 await expect.poll(async()=>Math.abs(await page.evaluate(()=>scrollY)-y)).toBeLessThan(40);
 expect(f.errors).toEqual([]);
});
test('폰: 노트 화면 밖에서 연 노트 창(새 글·업무 자료 노트)도 스스로 노트를 읽어 [[ 와 하위 노트가 된다 (412)',async({page})=>{
 test.setTimeout(120000);
 const f=await phone(page,412),pop=page.locator('.ed-notelink');
 await page.evaluate(async()=>{(await import('/app/note-window.js')).openNoteWindow({title:'새 글'});});
 await expect(page.locator(NEW)).toBeVisible();await page.locator(NEW).click();
 await page.keyboard.type('[[');await expect(pop.locator('[data-ed-note-link]')).toHaveCount(3);
 await page.keyboard.press('Backspace');await page.keyboard.press('Backspace');await expect(pop).toBeHidden();
 await insert(page,'#edWindow','subnote');
 await expect.poll(()=>f.posts.length).toBe(2); // 빈 새 글이어도 상위 노트가 먼저
 expect(f.posts[1].parent_note_id).toBe(f.notes.find(n=>n.parent_note_id===null&&n.created_at.startsWith('2026-11-22')).id);
 await page.locator('#edWindow [data-edw-save]').click();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect(f.posts.length).toBe(2);expect(JSON.stringify(f.writes.at(-1).body.doc)).toContain('"subnote"');
 await page.evaluate(async id=>{await (await import('/app/library-notes.js')).openWorkNote(id);},A);
 await expect(page.locator(NEW)).toContainText('오늘 회의 정리');await page.locator(NEW).click();await page.keyboard.press('Control+End');
 await page.keyboard.type(' [[임금 교');await expect(pop.locator('[data-ed-note-link]')).toHaveText(['임금 교섭 일정']);
 expect(f.errors).toEqual([]);
});

// 요청 4981 검증 뒤: 새 노트 창의 노트는 하나 — 겹쳐 누르기·만드는 중 저장·뒤로·닫기·서버 실패.
// 서버 답을 붙잡아 둔다: hold()부터 온 만들기(POST)·저장(PATCH)은 release()까지 기다린다. fail(n) = 다음 n번의 그 요청은 500.
async function slow(page){
 const s={wait:null,fails:{},go:null,held:0};
 s.hold=()=>{s.wait=new Promise(r=>{s.go=()=>{s.wait=null;r();};});};s.release=()=>s.go();
 s.fail=(method,n=1)=>{s.fails[method]=n;};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const m=r.request().method();if(m==='GET')return r.fallback();
  if(s.wait){s.held++;await s.wait;}
  if(s.fails[m]>0){s.fails[m]--;return r.fulfill({status:500,json:{}});}
  return r.fallback();
 });
 return s;
}
const tops=f=>f.notes.filter(n=>n.created_at.startsWith('2026-11-22')&&!n.parent_note_id),kids=f=>f.notes.filter(n=>n.parent_note_id);
const toastText=page=>page.locator('#toast');
const lastP=page=>page.locator(NEW).locator('p').last();
test('새 노트: 만드는 중 [하위 노트]를 한 번 더 누르고 더 쓰고 [저장]해도 상위 노트는 하나, 자리는 둘 다 글에 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 s.hold();await insert(page,'#edWindow','subnote');await expect.poll(()=>s.held).toBe(1);
 await insert(page,'#edWindow','subnote');
 await lastP(page).click();await page.keyboard.type('더 쓴 글');
 await page.locator('#edWindow [data-edw-save]').click();s.release();
 await expect(page.locator('#edWindow')).toHaveCount(0);
 expect(tops(f).length).toBe(1);const top=tops(f)[0];
 expect(kids(f).map(n=>n.parent_note_id)).toEqual([top.id,top.id]);
 expect(top.raw_text).toContain('더 쓴 글');
 for(const k of kids(f))expect(JSON.stringify(top.doc)).toContain(k.id);
 expect(f.errors).toEqual([]);
});
test('새 노트: 하위 노트를 만드는 중 뒤로 = 끝난 뒤 쓴 글까지 그 노트에, 다음 새 노트는 빈 창 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 s.hold();await insert(page,'#edWindow','subnote');await expect.poll(()=>s.held).toBe(1);
 await lastP(page).click();await page.keyboard.type('더 쓴 글');
 await page.goBack();await expect(page.locator('#edWindow')).toHaveCount(0);s.release();
 const read=page.locator('[data-note-detail] [data-basket-read-text]');
 await expect(read).toContainText('더 쓴 글');await expect(read.locator('.ed-subnote')).toHaveCount(1);
 expect(tops(f).length).toBe(1);expect(JSON.stringify(tops(f)[0].doc)).toContain(kids(f)[0].id);
 await page.goBack();await newWindow(page);
 expect((await page.locator(NEW).innerText()).trim()).toBe('');
 expect(f.errors).toEqual([]);
});
test('새 노트: [저장] 답이 오기 전에 뒤로 가도 노트는 하나, 다음 새 노트는 빈 창 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 await newWindow(page);await page.keyboard.type('쓰던 글');
 s.hold();await page.locator('#edWindow [data-edw-save]').click();await expect.poll(()=>s.held).toBe(1);
 await page.goBack();await expect(page.locator('#edWindow')).toHaveCount(0);s.release();
 await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('쓰던 글');
 await page.goBack();await newWindow(page);
 expect((await page.locator(NEW).innerText()).trim()).toBe('');expect(tops(f).length).toBe(1);
 expect(f.errors).toEqual([]);
});
test('새 노트: 뒤로 닫으며 저장 실패 → 다시 열면 이어 쓰고 같은 노트에 저장, 안내는 일상어 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 const open=()=>page.evaluate(async()=>{(await import('/app/note-window.js')).openNoteWindow({title:'새 글',onClose:r=>{window.closedWith=r;}});}); // 노트 화면 밖 창과 같은 길
 await open();await expect(page.locator(NEW)).toBeVisible();await page.locator(NEW).click();
 await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 await lastP(page).click();await page.keyboard.type('더 쓴 글');
 s.fail('PATCH');await page.goBack();
 await expect(toastText(page)).toHaveText('저장하지 못했어요. 새 노트를 열면 쓰던 글이 그대로 있어요.');
 await expect.poll(()=>page.evaluate(()=>!!window.closedWith?.saved?.id)).toBe(true);
 await open();await expect(page.locator(NEW)).toContainText('더 쓴 글');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 s.fail('PATCH');await page.locator('#edWindow [data-edw-save]').click();
 await expect(page.locator('#edWindow .ed-window-status')).toHaveText('저장하지 못했어요. 다시 눌러 주세요.');
 await page.locator('#edWindow [data-edw-save]').click();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect(tops(f).length).toBe(1);expect(kids(f).length).toBe(1);expect(tops(f)[0].raw_text).toContain('더 쓴 글');
 expect(f.errors).toEqual([]);
});
test('새 노트: 상위 저장이 실패하면 일상어 안내, 글은 남고 다시 만들면 노트 하나 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 await newWindow(page);await page.keyboard.type('쓰던 글');
 s.fail('POST');await insert(page,'#edWindow','subnote');
 await expect(toastText(page)).toHaveText('하위 노트를 만들지 못했어요. 잠시 뒤 다시 해 주세요.');
 await expect(page.locator(NEW)).toContainText('쓰던 글');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 await page.locator('#edWindow [data-edw-save]').click();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect(tops(f).length).toBe(1);expect(kids(f).length).toBe(1);expect(f.errors).toEqual([]);
});
test('새 노트: 하위 노트를 만든 뒤 저장하지 않고 닫으면 저장된 노트가 남는다고 알린다 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412);
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 await lastP(page).click();await page.keyboard.type('버릴 글');
 await page.locator('#edWindow .ed-window-close').click();await page.locator('#edwCloseSheet [data-sheet-value="close"]').click();
 await expect(toastText(page)).toHaveText('앞서 저장된 노트는 남아 있어요.');
 expect(tops(f).length).toBe(1);expect(tops(f)[0].raw_text).not.toContain('버릴 글');expect(f.errors).toEqual([]);
});
test('새 노트: 상위를 먼저 저장한 뒤 폴더를 바꾸면(폴더 밖 포함) 상위·하위 노트가 그 폴더로 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),F1='a6900000-0000-4000-8000-0000000000f1';
 await page.evaluate(async F1=>{window.pickNow=F1;(await import('/app/note-window.js')).openNoteWindow({title:'새 노트',noteFolder:{get:()=>window.pickNow,label:()=>window.pickNow?'가 폴더':'',open(){}}});},F1);
 await expect(page.locator(NEW)).toBeVisible();await page.locator(NEW).click();await page.keyboard.type('쓰던 글');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 expect([tops(f)[0],kids(f)[0]].map(n=>n.metadata.folder_id)).toEqual([F1,F1]);
 await page.evaluate(()=>{window.pickNow='';});
 await page.locator('#edWindow [data-edw-save]').click();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect([tops(f)[0],kids(f)[0]].map(n=>n.metadata.folder_id)).toEqual([undefined,undefined]);expect(f.errors).toEqual([]);
});
test('[[ 고르기: 커서 뒤에 원래 있던 ] 하나는 남는다 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412);
 await newWindow(page);await page.keyboard.insertText('[참고 ]');await page.keyboard.press('ArrowLeft');
 await page.keyboard.insertText('[[임금 교');await page.locator('.ed-notelink [data-ed-note-link]').tap();
 await expect.poll(async()=>(await page.locator(NEW).innerText()).trim()).toBe('[참고 임금 교섭 일정 ]');
 expect(f.errors).toEqual([]);
});
test('새 노트: 하위 노트를 만드는 중 저장하지 않고 닫아도 노트는 하나, 남는다고 알리고 다음 새 노트는 빈 창 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page);
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 s.hold();await insert(page,'#edWindow','subnote');await expect.poll(()=>s.held).toBe(1);
 await page.locator('#edWindow .ed-window-close').click();await page.locator('#edwCloseSheet [data-sheet-value="close"]').click();
 await expect(page.locator('#edWindow')).toHaveCount(0);s.release();
 await expect(toastText(page)).toHaveText('앞서 저장된 노트는 남아 있어요.');
 await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('쓰던 글');
 await page.goBack();await newWindow(page);
 expect((await page.locator(NEW).innerText()).trim()).toBe('');expect(tops(f).length).toBe(1);expect(kids(f).length).toBe(1);
 expect(f.errors).toEqual([]);
});
test('읽기 화면: 연결한 노트를 열지 못하면 그 자리에 있고 화면 자리 맡기(scrollRestoration)도 그대로 (412)',async({page})=>{
 test.setTimeout(120000);
 const doc={v:'ed1',doc:{type:'doc',content:[{type:'paragraph',attrs:{style:'body'},content:[{type:'text',text:'임금 교섭 일정',marks:[{type:'link',attrs:{href:`https://work.example.com/app/?view=basket&note=${B}`}}]}]}]}};
 await page.setViewportSize({width:412,height:900});await openHome(page);
 // 가벼운 목록에는 글이 없고, B가 든 글 읽기는 실패한다.
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const q=new URL(r.request().url()).searchParams;
  if(r.request().method()!=='GET'||q.get('metadata'))return r.fallback();
  const all=[note(D,'긴 노트','줄','2026-11-21T01:00:00Z',{doc}),note(A,'회의 메모','오늘 회의 정리','2026-11-20T01:00:00Z'),note(B,'임금 교섭 일정','교섭 날짜','2026-11-19T01:00:00Z')].map(n=>({...n,parent_note_id:null})),id=q.get('id');
  if(id?.includes(B))return r.fulfill({status:500,json:{}});
  if(id)return r.fulfill({json:all.filter(n=>id.includes(n.id))});
  return r.fulfill({json:all.map(({raw_text,doc,...n})=>n)});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
 await page.evaluate(()=>window.KPTURouter.go('basket'));await openKindMenu(page,'note');await basketKindButton(page,'note').click();
 await page.locator(`[data-note-row="${D}"]`).click();
 const link=page.locator('[data-note-detail] [data-basket-read-text] a',{hasText:'임금 교섭 일정'});await expect(link).toBeVisible();
 const was=await page.evaluate(()=>history.scrollRestoration);
 await link.tap();await expect(page.getByText('노트를 열지 못했어요. 다시 눌러 주세요.').first()).toBeVisible();
 await expect(link).toBeVisible();expect(await page.evaluate(()=>history.scrollRestoration)).toBe(was);
});

// 이슈 4988번(저장 답 끊김·하위 노트 자리·폴더): 서버에는 들어갔는데 답만 끊긴 저장. cut(n) = 다음 PATCH n번은 저장하고 답을 끊는다.
async function cutting(page,f){const s={cut:0};
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;if(req.method()!=='PATCH'||!s.cut)return r.fallback();
  const row=f.notes.find(n=>'eq.'+n.id===q.get('id')&&(!q.get('updated_at')||'eq.'+n.updated_at===q.get('updated_at')));
  if(!row)return r.fallback();
  s.cut--;Object.assign(row,req.postDataJSON(),{updated_at:`2026-11-23T00:00:0${s.cut}Z`});return r.abort();
 });return s;}
const status=page=>page.locator('#edWindow .ed-window-status');
test('이슈4988-1 새 노트 창: 하위 노트를 만든 뒤 저장 답만 끊겨도 더 쓰고 다시 저장된다 — 그사이 다른 곳에서 고쳤으면 그대로 멈춘다 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await cutting(page,f),save=()=>page.locator('#edWindow [data-edw-save]').click();
 await newWindow(page);await page.keyboard.type('쓰던 글');await page.keyboard.press('Enter');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 await lastP(page).click();await page.keyboard.type('둘째 글');
 s.cut=1;await save();await expect(status(page)).toContainText('다시 시도');
 expect(tops(f)[0].raw_text).toContain('둘째 글'); // 서버에는 들어가 있다
 await lastP(page).click();await page.keyboard.press('End');await page.keyboard.type(' 셋째 글');
 s.cut=1;await save();await expect.poll(()=>tops(f)[0].raw_text).toContain('셋째 글');await expect(status(page)).toContainText('다시 시도'); // 이어 쓴 저장의 답이 또 끊겨도
 await lastP(page).click();await page.keyboard.press('End');await page.keyboard.type(' 넷째 글');
 const mine=tops(f)[0].raw_text;Object.assign(tops(f)[0],{raw_text:'다른 기기에서 고친 글',updated_at:'2026-11-24T00:00:00Z'});
 await save();await expect(status(page)).toContainText('그사이 바뀌었어요');expect(tops(f)[0].raw_text).toBe('다른 기기에서 고친 글');
 Object.assign(tops(f)[0],{raw_text:mine,updated_at:'2026-11-24T00:00:01Z'});
 await save();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect(tops(f).length).toBe(1);expect(tops(f)[0].raw_text).toContain('넷째 글');expect(f.errors).toEqual([]);
});
for(const width of [344,412,880,1280]){
 test(`이슈4988-1·3 고치기 화면: 하위 노트를 만드는 중 [저장]해도 자리가 글에 남고, 답만 끊긴 저장도 이어서 저장된다 (${width})`,async({page})=>{
  test.setTimeout(120000);const f=await phone(page,width),s=await cutting(page,f),w=await slow(page);
  await page.locator(`[data-note-row="${A}"]`).click();await noteMenuAction(page,'data-note-edit',{width});
  const field=page.locator('[data-note-detail] [data-note-body-field] .ProseMirror'),save=page.locator('[data-note-detail] [data-note-save]');
  await field.click();await page.keyboard.press('Control+End');await page.keyboard.type(' 더 쓴 글');
  w.hold();await page.keyboard.press('Enter');await page.keyboard.type('/하위');await page.keyboard.press('Enter');await expect.poll(()=>w.held).toBe(1);
  s.cut=1;await save.click();await page.waitForTimeout(300);expect(f.writes.length).toBe(0);w.release();
  await expect(page.locator('[data-note-detail] [role="status"]').filter({hasText:'저장하지 못했어요'}).first()).toBeVisible();
  const row=()=>f.notes.find(n=>n.id===A),kid=()=>kids(f)[0].id;
  expect(JSON.stringify(row().doc)).toContain(kid());
  await field.locator('p').last().click();await page.keyboard.press('Control+End');await page.keyboard.type('끊긴 뒤 글');
  await save.click();await expect(field).toHaveCount(0,{timeout:8000});await expect(page.locator('[data-note-detail] [data-basket-read-text]')).toContainText('끊긴 뒤 글');
  expect(JSON.stringify(row().doc)).toContain(kid());expect(kids(f).length).toBe(1);expect(f.errors).toEqual([]);
 });
}
test('이슈4988-4 저장 못 한 채 닫힌 노트를 다른 폴더에서 이어 쓰면 폴더는 그때 것 그대로 (412)',async({page})=>{
 test.setTimeout(120000);const f=await phone(page,412),s=await slow(page),F1='a6900000-0000-4000-8000-0000000000f1',F2='a6900000-0000-4000-8000-0000000000f2';
 const open=at=>page.evaluate(async at=>{let now=at;window.closedWith=null;(await import('/app/note-window.js')).openNoteWindow({title:'새 글',noteFolder:{get:()=>now,set:id=>{now=id;},label:()=>now?'폴더 '+now.slice(-1):'',open(){}},onClose:r=>{window.closedWith=r;}});},at);
 await open(F1);await expect(page.locator(NEW)).toBeVisible();await page.locator(NEW).click();await page.keyboard.type('쓰던 글');
 await insert(page,'#edWindow','subnote');await expect(page.locator('#edWindow .ed-subnote')).toHaveCount(1);
 await lastP(page).click();await page.keyboard.type('더 쓴 글');s.fail('PATCH');await page.goBack();
 await expect.poll(()=>page.evaluate(()=>!!window.closedWith?.saved?.id)).toBe(true);
 await open(F2);await expect(page.locator(NEW)).toContainText('더 쓴 글');await expect(page.locator('#edWindow [data-edw-folder]')).toContainText('폴더 1');
 await page.locator('#edWindow [data-edw-save]').click();await expect(page.locator('#edWindow')).toHaveCount(0);
 expect([tops(f)[0],kids(f)[0]].map(n=>n.metadata.folder_id)).toEqual([F1,F1]);expect(tops(f)[0].raw_text).toContain('더 쓴 글');expect(f.errors).toEqual([]);
});
