import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {treeEnter} from './helpers/tree-enter.mjs';

// NFS1(요청 #4114, 2026-12-11 사용자 결정 A+C): 노트 › 폴더 보기 두 칸(폴드 펼침 884·PC 1280)에서 노트 전체 화면.
// A 노트 머리 줄 [복사] 옆 ⤢ [전체 화면] → 폴더 나무가 빠지고 노트가 전체 폭, 같은 자리 ⤡ [두 칸으로]. 뒤로가기 한 번 = 두 칸으로.
// C 나무와 노트 사이 칸막이를 왼쪽 끝까지 끌면 접힘(얇은 막대만), 막대를 누르거나 끌면 펼침 — 마우스·손가락 모두.
// 폰 412(한 칸)에는 ⤢가 없다. 화면을 열 때 ⤢는 처음부터 제자리(나중에 나타나 머리 줄이 밀리지 않음). 기억은 이번 접속만(서버 쓰기 없음).
// 가짜 서버만, 이름은 모두 지어낸 것이다(공용 칸 경계 부품 split-resize.js fold.btn·drag·back·when).
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const F='00000000-0000-4000-8000-000000000001';
const settle=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
async function fixture(page,width){
  await page.setViewportSize({width,height:900});
  const errors=[],prefWrites=[];page.on('pageerror',e=>errors.push(e.message));
  await openHome(page);
  const row=(id,title,t,metadata={})=>({id,workspace_id:'w',kind:'note',title,raw_text:title+' 본문 글',occurred_at:t,created_at:t,updated_at:t,archived_at:null,ai_export_allowed:true,attachments:[],metadata});
  const rows=[row('n1','가 노트','2026-10-16T01:00:00Z',{folder_id:F}),row('n2','나 노트','2026-10-12T01:00:00Z',{folder_id:F})];
  const folders=[{id:F,workspace_id:'w',parent_id:null,name:'가상 폴더',sort_order:1024,created_at:'2026-10-01T00:00:00Z'}];
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>r.request().method()==='GET'?r.fulfill({json:structuredClone(rows)}):r.fulfill({status:500,json:{}}));
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_note_folders',r=>r.request().method()==='GET'?r.fulfill({json:structuredClone(folders)}):r.fulfill({status:500,json:{}}));
  await page.route(SB+'/rest/v1/app_record_links?**',r=>{const q=new URL(r.request().url()).searchParams;return q.has('note_id')?r.fulfill({json:[]}):r.fallback()});
  page.on('request',q=>{if(q.method()!=='GET'&&/split_shut/.test(q.postData()||''))prefWrites.push(q.postData())});
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await chooseBasketKind(page,'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 2');
  return {errors,prefWrites};
}
const tree=page=>page.locator('[data-nx-tree]');
const detail=page=>page.locator('[data-note-detail]');
const full=page=>detail(page).locator('[data-note-full]');
const handle=page=>page.locator('[data-nx-body]>.split-resize-handle');
// 노트 열기: 폴더를 펼쳐 노트 줄을 누른다. 열기 전·후 머리 줄 단추 차례가 처음 그림부터 같았는지(깜박임 없음) 함께 잰다.
async function openNote(page){
  await treeEnter(tree(page).locator(`[data-nx-folder="${F}"] .ft-main`));
  await page.evaluate(()=>{
    window.__nfsSeen=[];
    const host=document.querySelector('[data-note-detail]');
    new MutationObserver(()=>{const m=host.querySelector('[data-note-head-main]');if(!m)return;
      window.__nfsSeen.push([...m.querySelectorAll('.ds-doc-icon')].filter(b=>!b.hidden).map(b=>b.getAttribute('aria-label')).join('|'))}).observe(host,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','aria-label']});
  });
  await tree(page).locator('[data-nx-note="n1"] [data-note-row]').click();
  await expect(detail(page).locator('[data-basket-read-text]')).toContainText('가 노트 본문 글');
  await settle(page);
}
const width=(page,sel)=>page.locator(sel).evaluate(e=>e.getBoundingClientRect().width);
const two=async page=>{await expect(tree(page)).toBeVisible();await expect(full(page)).toHaveAttribute('aria-label','전체 화면');expect(await width(page,'[data-nx-tree]')).toBeGreaterThan(150)};
// NFS2(요청 #4158): ⤢ 전체 화면에서는 노트 왼쪽 바깥에 아무것도 없다 — 접힌 나무 막대·칸막이를 그리지 않고 나무 칸 폭 0.
const noRail=async page=>{
  const r=await page.evaluate(()=>{
    const body=document.querySelector('[data-nx-body]'),h=body.querySelector(':scope>.split-resize-handle'),t=body.querySelector('[data-nx-tree]'),d=body.querySelector('[data-note-detail]');
    const hb=h&&!h.hidden?h.getBoundingClientRect():null,bar=h?getComputedStyle(h,'::before'):null;
    return {handle:hb&&hb.width>0&&hb.height>0?hb.width:0,shutBar:!!h?.classList.contains('is-shut'),barBg:bar?.backgroundColor,
      track:parseFloat(getComputedStyle(body).gridTemplateColumns),seen:getComputedStyle(t).visibility,gap:d.getBoundingClientRect().left-body.getBoundingClientRect().left-(parseFloat(getComputedStyle(body).paddingLeft)||0)};
  });
  expect(r.handle,'칸막이·막대 없음: '+JSON.stringify(r)).toBe(0);
  expect(r.shutBar).toBe(false);
  expect(r.track,'나무 칸 폭 0: '+JSON.stringify(r)).toBeLessThan(1);
  expect(r.seen).toBe('hidden');
  expect(Math.abs(r.gap),'노트가 칸 왼쪽 끝부터').toBeLessThan(1);
};
const shut=async page=>{await expect(full(page)).toHaveAttribute('aria-label','두 칸으로');await expect(tree(page)).toHaveAttribute('inert','');expect(await width(page,'[data-nx-tree]')).toBeLessThan(20)};

// 2026-12-29 사용자 요청: 업무 자료에서 연 노트처럼 [폴더] 보기 오른쪽 칸의 노트에도 칸 머리 왼쪽에 '‹ 노트'가 있다. 누르면 나무는 그대로, 오른쪽 칸만 그 폴더 목록으로.
for(const w of [1280,884]){
  test(`${w}: 오른쪽 칸 노트 머리 왼쪽 [‹ 노트] → 나무는 그대로, 칸은 그 폴더 목록 · 다시 열림 · 전체 화면에서도 한 번에 돌아옴`,async({page})=>{
    const f=await fixture(page,w);await openNote(page);
    const back=detail(page).locator('[data-note-back]'),pane=page.locator('.nx-pane');
    await expect(back).toBeVisible();await expect(back).toHaveAccessibleName('노트 목록으로');
    const at=await page.evaluate(()=>{const b=s=>document.querySelector(s).getBoundingClientRect(),d=b('[data-note-detail]'),k=b('[data-note-detail] [data-note-back]'),h=b('[data-note-detail] [data-note-head-main]');return{left:k.left-d.left,same:Math.abs((k.top+k.bottom)/2-(h.top+h.bottom)/2),before:k.right<=h.left+1,wide:document.documentElement.scrollWidth<=innerWidth}});
    expect(at.left).toBeLessThan(24);expect(at.same).toBeLessThan(4);expect(at.before).toBe(true);expect(at.wide).toBe(true);
    if(process.env.CAPTURE_DIR)await page.screenshot({path:`${process.env.CAPTURE_DIR}/note-pane-back-${w}.png`});
    await back.click();
    await expect(detail(page)).toBeHidden();await expect(tree(page)).toBeVisible();await expect(pane).toBeVisible();await expect(pane).toContainText('나 노트');
    await expect(page).not.toHaveURL(/doc=/);
    await tree(page).locator('[data-nx-note="n2"] [data-note-row]').click();
    await expect(detail(page).locator('[data-basket-read-text]')).toContainText('나 노트 본문 글');
    await full(page).click();await shut(page);
    await back.click();await expect(detail(page)).toBeHidden();await expect(tree(page)).toBeVisible();expect(await width(page,'[data-nx-tree]')).toBeGreaterThan(150);
    expect(f.errors).toEqual([]);
  });
}

for(const w of [1280,884]){
  test(`${w}: ⤢ [전체 화면] → 나무가 빠지고 노트가 넓어짐 · ⤡ [두 칸으로] · 뒤로가기 한 번 = 두 칸, 처음부터 제자리`,async({page})=>{
    const f=await fixture(page,w);await openNote(page);
    await expect(full(page)).toBeVisible();await two(page);
    // [복사] 바로 다음 자리, 화면을 열 때 단추 차례가 한 번도 바뀌지 않았다(⤢가 나중에 끼어들지 않음).
    const order=await detail(page).locator('[data-note-head-main] .ds-doc-icon').evaluateAll(bs=>bs.filter(b=>!b.hidden).map(b=>b.getAttribute('aria-label')));
    expect(order.indexOf('전체 화면')).toBe(order.indexOf('복사')+1);
    const seen=await page.evaluate(()=>window.__nfsSeen.filter(Boolean));
    expect(new Set(seen).size,'머리 줄 단추 차례가 열 때 바뀌지 않음: '+JSON.stringify(seen)).toBeLessThanOrEqual(1);
    const before=await width(page,'[data-note-detail]'),url=page.url(),len=await page.evaluate(()=>history.length);
    await full(page).click();await settle(page);
    await shut(page);await noRail(page);
    expect(await width(page,'[data-note-detail]')).toBeGreaterThan(before+120);
    await full(page).click();await settle(page);await two(page);
    expect(Math.abs(await width(page,'[data-note-detail]')-before)).toBeLessThan(3); // 전과 같은 폭
    // 뒤로가기 한 번 = 두 칸(노트는 그대로 열림, 주소 그대로)
    await full(page).click();await settle(page);await shut(page);await noRail(page);
    await page.goBack();await settle(page);
    await two(page);await expect(detail(page).locator('[data-basket-read-text]')).toContainText('가 노트 본문 글');
    expect(page.url()).toBe(url);
    expect(await page.evaluate(()=>history.length)).toBeGreaterThanOrEqual(len);
    // 노트를 닫으면(Esc) 두 칸으로 끝난다.
    await full(page).click();await settle(page);await shut(page);
    await page.keyboard.press('Escape');await expect(detail(page)).toBeHidden();await settle(page);
    await expect(tree(page)).toBeVisible();await expect(tree(page)).not.toHaveAttribute('inert','');
    expect(f.prefWrites,'이번 접속만 기억(서버 쓰기 없음)').toEqual([]);
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 칸막이를 마우스로 왼쪽 끝까지 끌면 접힘(얇은 막대) · 막대 누르기·끌기로 펼침 · 폭은 끌기 전 그대로`,async({page})=>{
    const f=await fixture(page,w);await openNote(page);await two(page);
    const t0=await width(page,'[data-nx-tree]');
    let b=await handle(page).boundingBox();const y=b.y+Math.min(b.height/2,200);
    await page.mouse.move(b.x+b.width/2,y);await page.mouse.down();
    for(const x of [b.x-30,b.x-120,8,4])await page.mouse.move(x,y,{steps:3});
    await page.mouse.up();await settle(page);
    await shut(page);
    b=await handle(page).boundingBox();expect(b).not.toBeNull();expect(b.width).toBeLessThan(30); // 얇은 막대만 남음
    // 막대 누르기 = 펼침, 폭은 끌기 전 그대로.
    await page.mouse.click(b.x+b.width/2,y);await settle(page);await two(page);
    expect(Math.abs(await width(page,'[data-nx-tree]')-t0)).toBeLessThan(4);
    // 다시 끌어 접고, 막대를 오른쪽으로 끌어 펼침.
    b=await handle(page).boundingBox();
    await page.mouse.move(b.x+b.width/2,y);await page.mouse.down();await page.mouse.move(6,y,{steps:6});await page.mouse.up();await settle(page);await shut(page);
    b=await handle(page).boundingBox();
    await page.mouse.move(b.x+b.width/2,y);await page.mouse.down();await page.mouse.move(b.x+150,y,{steps:4});await page.mouse.move(b.x+300,y,{steps:4});await page.mouse.up();await settle(page);
    await two(page);expect(await width(page,'[data-nx-tree]')).toBeGreaterThan(220);
    // 끌어 접은 것도 뒤로가기 한 번 = 두 칸
    b=await handle(page).boundingBox();
    await page.mouse.move(b.x+b.width/2,y);await page.mouse.down();await page.mouse.move(6,y,{steps:6});await page.mouse.up();await settle(page);await shut(page);
    await page.goBack();await settle(page);await two(page);
    expect(f.errors).toEqual([]);
  });

  test(`${w}: 손가락으로 칸막이를 왼쪽 끝까지 끌어 접고, 막대를 톡 눌러 펼침`,async({page})=>{
    const f=await fixture(page,w);await openNote(page);await two(page);
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,p)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:p?[{x:p.x,y:p.y,id:0}]:[]});
    let b=await handle(page).boundingBox();const y=b.y+Math.min(b.height/2,200),x0=b.x+b.width/2;
    await touch('touchStart',{x:x0,y});for(const d of [8,30,80,160,x0-8])await touch('touchMove',{x:Math.max(6,x0-d),y});await touch('touchEnd');
    await settle(page);await page.waitForTimeout(100);
    await shut(page);await expect(detail(page)).toBeVisible(); // 옆 보기로 넘어가지 않음
    b=await handle(page).boundingBox();
    await touch('touchStart',{x:b.x+b.width/2,y});await touch('touchEnd');await settle(page);await page.waitForTimeout(100);
    await two(page);
    expect(f.errors).toEqual([]);
  });
}

test('폰 412(한 칸): ⤢ [전체 화면]이 없다',async({page})=>{
  const f=await fixture(page,412);
  await page.locator(`#noteRows [data-nx-folder="${F}"] .ft-main`).tap();
  await page.locator('#noteRows [data-nx-note="n1"] [data-note-row]').tap();
  await expect(detail(page).locator('[data-basket-read-text]')).toContainText('가 노트 본문 글');
  await expect(full(page)).toBeHidden();await expect(full(page)).toHaveAttribute('hidden','');
  expect(f.errors).toEqual([]);
});

// 2026-12-29 화면 검증: 펼친 폴드(690, 폰 틀 두 칸)에서 노트를 수정하면 떠 있는 [+]가 [저장]을 거의 다 가려 누르면 새 노트가 열렸다.
test('폴드 690: 노트를 수정하는 동안 [저장]이 떠 있는 [+]에 가리지 않고, 끝내면 [+]가 다시 보인다',async({page})=>{
  const f=await fixture(page,690);await openNote(page);
  const add=page.locator('#basketView [data-note-new]'),save=detail(page).locator('[data-note-save]');
  await expect(add).toBeVisible();
  await detail(page).locator('[data-note-more]').click();await page.getByRole('button',{name:/^수정/}).first().click();
  await expect(save).toBeVisible();await expect(add).toBeHidden();
  expect(await save.evaluate(b=>{const r=b.getBoundingClientRect();return [.1,.5,.9].every(x=>b.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height/2)))})).toBe(true);
  await detail(page).locator('[data-note-cancel]').click();await expect(add).toBeVisible();
  expect(f.errors).toEqual([]);
});
