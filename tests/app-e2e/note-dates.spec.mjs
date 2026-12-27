import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { basketKindButton, openKindMenu } from './helpers/basket-kind.mjs';
import { installViewPrefsServer } from './helpers/view-prefs-server.mjs';
// NOTE-날짜3가지(요청 #3641): 노트에는 날짜가 셋 — 노트 날짜(occurred_at, 사용자가 고침)·만든 날(created_at)·수정한 날(updated_at).
// 노트 열기 정보 줄 오른쪽 끝에 '노트 날짜'(공용 날짜 칸 — 누르면 달력, 바꾸면 바로 저장)와 작은 글 '만든 날 · 수정한 날'.
// 저장은 읽은 판(updated_at)이 그대로일 때만(PATCH 조건), 수정한 날도 지금으로 옮긴다. [목록] '노트 날짜' 칸·정렬이 같은 값을 쓴다.
// 기록 노트(본문에 날짜 줄)는 날짜를 기록이 정하므로 글로만 보인다. 자료는 모두 가짜(네트워크 없음).
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const note=(id,title,ext={})=>({id,workspace_id:'w',kind:'note',title,raw_text:title+' 본문',occurred_at:'2026-11-20T03:00:00Z',created_at:'2026-11-20T03:00:00Z',updated_at:'2026-11-25T05:00:00Z',archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null,tags:[],...ext});
const RECORD_DOC={v:'ed1',doc:{type:'doc',content:[{type:'paragraph',content:[{type:'text',text:'기록 노트 본문'}]}]}};
async function fixture(page,width,{prefs=null,extra=[],first=null}={}){
  await page.setViewportSize({width,height:width>900?800:900});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  if(prefs)await installViewPrefsServer(page,prefs);
  await openHome(page);
  const rows=[note('d-one','날짜 바꿀 노트',first||{}),note('d-two','다른 노트',{occurred_at:'2026-11-22T03:00:00Z',created_at:'2026-11-22T03:00:00Z',updated_at:'2026-11-23T05:00:00Z'}),...extra];
  const patches=[];
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
    const req=r.request(),q=new URL(req.url()).searchParams;
    if(req.method()==='PATCH'){
      const body=req.postDataJSON(),id=(q.get('id')||'').replace(/^eq\./,''),row=rows.find(n=>n.id===id);
      patches.push({id,version:(q.get('updated_at')||'').replace(/^eq\./,''),body});
      if(!row||'eq.'+row.updated_at!==q.get('updated_at'))return r.fulfill({json:[]});
      Object.assign(row,body);return r.fulfill({json:[structuredClone(row)]});
    }
    if(req.method()!=='GET')return r.fulfill({status:500,json:{}});
    if(q.get('metadata'))return r.fulfill({json:[]});
    const id=(q.get('id')||'').replace(/^eq\./,'');
    return r.fulfill({json:rows.filter(n=>(!q.get('kind')||'eq.'+n.kind===q.get('kind'))&&(!id||n.id===id)).map(x=>structuredClone(x))});
  });
  await page.route(SB+'/rest/v1/app_record_links?**',r=>r.fulfill({json:[]}));
  await page.route(SB+'/rest/v1/rpc/app_search_records',r=>r.fulfill({json:{words:[],groups:[]}}));
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await openKindMenu(page,'note');const kind=basketKindButton(page,'note');await expect(kind).toBeVisible();await kind.click();
  await expect(page.locator('[data-note-row="d-one"]')).toBeVisible();
  return {errors,rows,patches};
}

for(const width of [412,1280]){
  test(`노트 열기: 노트 날짜(달력 칸)·만든 날·수정한 날, 노트 날짜를 바꾸면 판 조건으로 저장 (${width})`,async({page})=>{
    const f=await fixture(page,width);
    await page.locator('[data-note-row="d-one"]').click();
    const days=page.locator('[data-note-detail] [data-note-meta] [data-note-meta-days]');
    await expect(days).toBeVisible();
    const input=days.locator('input[type="date"][data-note-day]');
    await expect(input).toHaveValue('2026-11-20');
    await expect(input).toHaveAttribute('aria-label','노트 날짜');
    await expect(days.locator('[data-note-meta-made]')).toContainText('만든 날');
    await expect(days.locator('[data-note-meta-made]')).toContainText('수정한 날');
    await expect(days.locator('.date-field')).toBeVisible(); // 공용 날짜 칸(누르면 달력)
    // 정보 줄은 화면 밖으로 넘치지 않는다(폰 412에서도).
    const box=await days.boundingBox(),vw=page.viewportSize().width;
    expect(box.x+box.width).toBeLessThanOrEqual(vw+1);
    await input.fill('2026-11-03');
    await input.dispatchEvent('change');
    await expect.poll(()=>f.patches.length).toBe(1);
    expect(f.patches[0].id).toBe('d-one');
    expect(f.patches[0].version).toBe('2026-11-25T05:00:00Z'); // 읽은 판 그대로일 때만
    expect(f.patches[0].body.occurred_at).toBe('2026-11-03T03:00:00.000Z'); // 서울 그날 정오
    expect(Object.keys(f.patches[0].body).sort()).toEqual(['occurred_at','updated_at']);
    await expect(input).toHaveValue('2026-11-03');
    await expect(input).toBeEnabled();
    expect(f.errors).toEqual([]);
  });

  test(`노트 날짜 줄(요청 #4495): 이름표 한 줄·날짜는 테두리 없는 작은 글자 단추 (${width})`,async({page})=>{
    await fixture(page,width);
    await page.locator('[data-note-row="d-one"]').click();
    const field=page.locator('[data-note-detail] [data-note-meta] .note-meta-day-field');
    await expect(field.locator('.date-field')).toBeVisible();
    const name=field.locator('.note-meta-day-name');
    const lh=await name.evaluate(el=>parseFloat(getComputedStyle(el).lineHeight)||parseFloat(getComputedStyle(el).fontSize)*1.4);
    const h=(await name.boundingBox()).height;
    expect(h).toBeLessThanOrEqual(lh*1.3); // 한 줄
    const border=await field.locator('.date-field').evaluate(el=>getComputedStyle(el,'::before').borderTopWidth);
    expect(parseFloat(border)).toBe(0);
    const inputBorder=await field.locator('input').evaluate(el=>getComputedStyle(el).borderTopWidth);
    expect(parseFloat(inputBorder)).toBe(0);
    await expect(field.locator('.date-field')).toHaveAttribute('data-date-text',/\d+\.\d+ \(.\)/);
  });

  test(`노트 날짜: 다른 곳에서 바뀐 노트는 저장 거절 → 원래 날짜로 되돌림 (${width})`,async({page})=>{
    const f=await fixture(page,width);
    await page.locator('[data-note-row="d-one"]').click();
    const input=page.locator('[data-note-detail] [data-note-day]');
    await expect(input).toHaveValue('2026-11-20');
    f.rows[0].updated_at='2026-11-26T00:00:00Z'; // 그사이 다른 기기에서 고침
    await input.fill('2026-11-01');
    await input.dispatchEvent('change');
    await expect.poll(()=>f.patches.length).toBe(1);
    await expect(input).toHaveValue('2026-11-20');
    expect(f.rows[0].occurred_at).toBe('2026-11-20T03:00:00Z');
    expect(f.errors).toEqual([]);
  });
}

for(const width of [344,412,880])test(`노트 날짜 줄은 좁은 폭에서도 잘리지 않는다(요청 4824번) (${width})`,async({page})=>{
  await fixture(page,width,{first:{occurred_at:'2025-11-22T03:00:00Z',created_at:'2025-11-22T03:00:00Z',updated_at:'2025-12-25T05:00:00Z',tags:['가나다','라마바사','아자차카']}});
  await page.locator('[data-note-row="d-one"]').click();
  const days=page.locator('[data-note-detail] [data-note-meta-days]');await expect(days.locator('.date-field')).toHaveAttribute('data-date-text',/2025\.11\.22/);
  const got=await days.evaluate(el=>{
    const card=el.closest('[data-note-detail]').getBoundingClientRect(),cut=[];
    for(const x of el.querySelectorAll('.note-meta-day-name,.note-meta-made,.date-field')){
      const r=x.getBoundingClientRect(),over=getComputedStyle(x).overflowX!=='visible'&&x.scrollWidth>x.clientWidth+1;
      if(over||r.left<card.left-1||r.right>Math.min(card.right,innerWidth)+1)cut.push([x.className,r.left,r.right,x.scrollWidth,x.clientWidth]);
    }
    const f=el.querySelector('.date-field'),a=getComputedStyle(f,'::after'),c=document.createElement('canvas').getContext('2d');c.font=a.font;
    return {cut,text:c.measureText(f.dataset.dateText).width,room:f.clientWidth-parseFloat(a.left)-parseFloat(a.right),wide:document.documentElement.scrollWidth-innerWidth};
  });
  expect(got.cut).toEqual([]);expect(got.text).toBeLessThanOrEqual(got.room+1);expect(got.wide).toBeLessThanOrEqual(0);
});

test('기록 노트(본문에 날짜 줄)는 노트 날짜를 글로만 보인다',async({page})=>{
  // 기록 노트 판정 = 본문 doc의 record_line(basket-data.js recordLinesOf).
  const doc={v:'ed1',doc:{type:'doc',content:[{type:'record_line',attrs:{rid:'r1'}},...RECORD_DOC.doc.content]}};
  const f=await fixture(page,1280,{extra:[note('d-rec','기록 노트',{doc})]});
  await page.locator('[data-note-row="d-rec"]').click();
  const days=page.locator('[data-note-detail] [data-note-meta-days]');
  await expect(days).toContainText('노트 날짜');
  await expect(days.locator('[data-note-day]')).toHaveCount(0);
  await expect(days.locator('time')).toHaveAttribute('datetime','2026-11-20T03:00:00Z');
  expect(f.errors).toEqual([]);
});

test('[목록] 노트 날짜 칸은 노트 날짜(occurred_at)를 쓴다 — 만든 날과 다를 때',async({page})=>{
  const f=await fixture(page,1280,{prefs:{note_view:'list',note_cols:['made']},first:{occurred_at:'2026-10-05T03:00:00Z'}});
  const cell=page.locator('#basketView [data-note-rows] [data-nx-note="d-one"] [data-nl-cell="made"]');
  await expect(cell).toHaveText('10.05');
  await expect(cell).toHaveAttribute('title','노트 날짜 2026. 10. 5.'); // 노트 날짜는 날짜만(시각 없음)
  await expect(cell).toHaveAttribute('title',/^노트 날짜 /);
  await expect(page.locator('#basketView [data-note-rows] [data-nl-head] [data-nl-col="made"]')).toContainText('노트 날짜');
  expect(f.errors).toEqual([]);
});
