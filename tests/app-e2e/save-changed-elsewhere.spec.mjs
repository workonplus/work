// 앱 점검 03(docs/design/app-audit/03, RC7-07): 다른 기기·AI 연결에서 고친 글을 말없이 덮지 않는다.
// 화면에서 고치기를 열고 → 가짜 서버의 같은 줄을 바꾸고(다른 기기 흉내) → 저장하면: 서버 글은 그대로, 쓴 글도 칸에 그대로, [바뀐 글 보기]·[내 글로 저장]을 고른다.
// 다른 칸만 바뀐 것은 막지 않는다. 글 칸 저장을 새로 만들면 아래 표(SCREENS)에 한 줄 더한다. 이름·글은 모두 지어낸 것.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
import {openForget} from './helpers/basket-kind.mjs';
import {noteAction} from './helpers/basket-more.mjs';
import {answerAsk} from './helpers/small-notice.mjs';
import {typeInto} from './helpers/note-editor.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co',T0='2026-09-15T01:00:00.123456+00:00',T1='2026-09-16T01:00:00+00:00';
const MINE='합성 내 글',OTHER='합성 다른 기기 글',START='합성 처음 글';
const org={id:'oa',workspace_id:'w',name:'합성 가 지부',active:true,created_by:'home-test',updated_at:T0};

// 한 표를 서버처럼 흉내: 조건(id·updated_at·doc)이 안 맞으면 0줄. 글이 바뀌면 AI 한 줄을 비운다.
async function table(page,name,rows,state){
  await page.route(new RegExp(`/rest/v1/${name}(\\?|$)`),route=>{
    const req=route.request(),q=new URL(req.url()).searchParams,id=q.get('id');
    if(req.method()==='GET')return route.fulfill({json:Number(q.get('offset')||0)?[]:rows.filter(r=>!id?.startsWith('eq.')||id==='eq.'+r.id)});
    if(req.method()!=='PATCH')return route.fallback();
    const body=req.postDataJSON(),hit=rows.filter(r=>id==='eq.'+r.id&&(!q.has('updated_at')||q.get('updated_at')==='eq.'+r.updated_at)&&(q.get('doc')!=='is.null'||!r.doc));
    state.patches.push(body);hit.forEach(r=>Object.assign(r,body));return route.fulfill({json:hit});
  });
}
async function start(page,width){
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));await openHome(page);
  return {patches:[],errors};
}
const SCREENS=[
  {name:'잊지 말기 글 칸',async open(page,width){
    const s=await start(page,width);s.row={id:'n1',kind:'basket',raw_text:START,doc:null,occurred_at:T0,created_at:T0,updated_at:T0,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{}};
    await table(page,'app_notes',[s.row],s);await openForget(page);await page.locator('[data-basket-row="n1"]').click();
    s.edit=()=>noteAction(page,'[data-basket-edit]');s.box=page.locator('[data-basket-text]');s.save=page.locator('[data-basket-save]');s.status=page.locator('[data-basket-status]');
    s.big=page.locator('[data-basket-big-write]');s.shown=page.locator('[data-basket-read-text]');s.other={archived_at:T1};
    await s.edit();return s;
  },afterView:async s=>{await expect(s.box).toHaveValue(OTHER)}},
  {name:'조직 기록 줄',async open(page,width){
    const s=await start(page,width);s.row={id:'u1',organization_id:'oa',raw_text:START,detail_text:null,occurred_at:T0,end_day:null,day_none:false,one_line:null,doc:null,source_kind:null,source_id:null,created_at:T0,updated_at:T0};
    await page.route(SB+'/rest/v1/app_suborganizations?**',route=>route.fulfill({json:[org]}));
    await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>route.fulfill({json:[{user_id:'home-test',organization_id:'oa'}]}));
    await table(page,'app_suborganization_updates',[s.row],s);await clickView(page,'team');
    const rec=page.locator('#wdUpdates [data-wd-up="u1"]');
    if(width<600)await page.locator('#soOrganizationList [data-so-org="oa"]').click();
    await expect(rec).toBeVisible();
    s.edit=async()=>{await rec.locator('[data-wd-up-menu]').click();await page.locator('#wdUpMenu').getByRole('button',{name:'수정',exact:true}).click()};
    s.box=rec.locator('[data-wd-up-input]');s.save=rec.locator('[data-wd-up-save]');s.status=rec.locator('[data-wd-up-state]');s.big=rec.locator('[data-wd-field-big]');s.shown=rec.locator('.wd-log-main');
    s.other={one_line:'합성 AI 한 줄',occurred_at:T1};s.day=()=>rec.locator('[data-wd-up-day] input[type=date]').first();
    await s.edit();return s;
  },afterView:async s=>{await expect(s.box).toHaveCount(0);await expect(s.shown).toContainText(OTHER)}},
];
const elsewhere=(s,change)=>Object.assign(s.row,change,{updated_at:'2026-09-16T02:00:00.5+00:00'});

for(const width of [1280,412])for(const scr of SCREENS){
  test(`${width} ${scr.name}: 다른 곳에서 글이 바뀌었으면 덮지 않고, 쓴 글은 그대로, [내 글로 저장]을 골라야 저장한다`,async({page})=>{
    const s=await scr.open(page,width);
    await s.box.fill(MINE);elsewhere(s,{raw_text:OTHER});await s.save.click();
    await expect(s.status).toContainText('그 사이 다른 곳에서 바뀌어 저장하지 않았어요. 입력은 남겨 뒀어요.');
    await expect(s.status.getByRole('button')).toHaveText(['바뀐 글 보기','내 글로 저장']);
    expect(s.row.raw_text).toBe(OTHER);expect(s.patches).toEqual([]);await expect(s.box).toHaveValue(MINE);await expect(s.box).toBeEnabled();
    // 고르는 단추가 화면 안에 있고 하단바에 가리지 않는다.
    const mine=s.status.getByRole('button',{name:'내 글로 저장'});await mine.scrollIntoViewIfNeeded();
    expect(await mine.evaluate(b=>{const r=b.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return r.left>=0&&r.right<=innerWidth&&(hit===b||b.contains(hit))})).toBe(true);
    // 고르기 전에 또 바뀌면 본 적 없는 글이라 다시 멈춘다.
    elsewhere(s,{raw_text:OTHER+' 둘',updated_at:T1});s.row.updated_at=T1;await mine.click();
    await expect.poll(()=>s.row.raw_text).toBe(OTHER+' 둘');await expect(mine).toBeEnabled();await expect(s.box).toHaveValue(MINE);expect(s.patches).toEqual([]);
    await mine.click();await expect(s.shown).toContainText(MINE);expect(s.row.raw_text).toBe(MINE);expect(s.patches).toHaveLength(1);
    expect(s.errors).toEqual([]);
  });
  test(`${width} ${scr.name}: [바뀐 글 보기]는 쓰던 글을 비워도 되는지 묻고 지금 글을 보인다`,async({page})=>{
    const s=await scr.open(page,width);
    await s.box.fill(MINE);elsewhere(s,{raw_text:OTHER});await s.save.click();
    const view=s.status.getByRole('button',{name:'바뀐 글 보기'});
    await view.click();await answerAsk(page,false);await expect(s.box).toHaveValue(MINE);
    await view.click();await answerAsk(page,true);await scr.afterView(s);
    expect(s.row.raw_text).toBe(OTHER);expect(s.patches).toEqual([]);expect(s.errors).toEqual([]);
  });
  test(`${width} ${scr.name}: 다른 칸만 바뀌었거나 연달아 저장하면 막지 않고, 이미 없는 글은 저장됐다고 하지 않는다`,async({page})=>{
    const s=await scr.open(page,width);
    await s.box.fill(MINE);elsewhere(s,s.other);await s.save.click();
    await expect(s.shown).toContainText(MINE);expect(s.row.raw_text).toBe(MINE);
    for(const [k,v] of Object.entries(s.other))if(k!=='one_line')expect(s.row[k]).toBe(v);
    await s.edit();await s.box.fill(MINE+' 둘');await s.save.click();await expect(s.shown).toContainText(MINE+' 둘');expect(s.patches).toHaveLength(2);
    await s.edit();await s.box.fill(MINE+' 셋');s.row.id='gone';await s.save.click();
    await expect(s.status).toContainText('이미 없는 글');await expect(s.box).toHaveValue(MINE+' 셋');expect(s.patches).toHaveLength(2);expect(s.errors).toEqual([]);
  });
  test(`${width} ${scr.name} 큰 창: 다른 곳에서 바뀌었으면 묻고, 취소면 창과 글이 그대로, [내 글로 저장]이면 저장한다`,async({page})=>{
    const s=await scr.open(page,width);
    await s.big.click();const win=page.locator('#edWindow'),text=win.locator('.ed-window-body .ProseMirror');await expect(text).toContainText(START);
    await typeInto(page,text,MINE);elsewhere(s,{raw_text:OTHER});
    await win.locator('[data-edw-save]').click();expect(await answerAsk(page,false)).toContain('내 글로 저장할까요?');
    await expect(win.locator('.ed-window-status')).toContainText('저장하지 않았어요');await expect(text).toContainText(MINE);expect(s.row.raw_text).toBe(OTHER);expect(s.patches).toEqual([]);
    await win.locator('[data-edw-save]').click();await answerAsk(page,true);await expect(win).toHaveCount(0);
    expect(s.row.raw_text).toContain(MINE);expect(s.row.doc).toMatchObject({v:'ed1'});expect(s.patches).toHaveLength(1);expect(s.errors).toEqual([]);
  });
}

test('조직 기록 줄: 날짜만 고칠 때는 글이 바뀌어도 막지 않고(새 글 그대로), 날짜가 바뀌었으면 멈춘다',async({page})=>{
  const s=await SCREENS[1].open(page,1280);
  await s.day().fill('2026-09-10');elsewhere(s,{raw_text:OTHER});await s.save.click();
  await expect(s.shown).toContainText(OTHER);expect(s.row.raw_text).toBe(OTHER);expect(s.row.occurred_at).toContain('2026-09-10');expect(s.patches[0]).not.toHaveProperty('raw_text');
  await s.edit();await s.day().fill('2026-09-11');elsewhere(s,{occurred_at:'2026-09-05T01:00:00+00:00'});await s.save.click();
  await expect(s.status.getByRole('button',{name:'내 글로 저장'})).toBeVisible();expect(s.row.occurred_at).toContain('2026-09-05');expect(s.patches).toHaveLength(1);expect(s.errors).toEqual([]);
});

test('조직 기록 줄: 고치는 사이 목록이 뒤에서 새로 와도 처음 연 글과 견준다(큰 창 포함)',async({page})=>{
  const s=await SCREENS[1].open(page,1280);
  await s.box.fill(MINE);elsewhere(s,{raw_text:OTHER});
  const read=page.waitForResponse(r=>r.url().includes('/app_suborganization_updates')&&r.request().method()==='GET');
  await page.evaluate(()=>{window.dispatchEvent(new CustomEvent('kptu:org-records-changed'))});await read;await page.waitForTimeout(300);
  await expect(s.box).toHaveValue(MINE);await s.big.click();const win=page.locator('#edWindow');await expect(win.locator('.ProseMirror')).toContainText(MINE);
  await typeInto(page,win.locator('.ed-window-body .ProseMirror'),MINE+' 둘');
  await win.locator('[data-edw-save]').click();await answerAsk(page,false);expect(s.row.raw_text).toBe(OTHER);expect(s.patches).toEqual([]);expect(s.errors).toEqual([]);
});
