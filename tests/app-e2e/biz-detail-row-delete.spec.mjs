import {test,expect} from '@playwright/test';
import {appOrigin} from './helpers/test-origin.mjs';
// ORG-빠진일2차 3번(S59-3, 사용자 결정 11/11 14:55 '가'): 사업 보고 상세 창(app/biz-detail-window.js)의 줄 ⋯.
//  · 사업 기록(한 줄 글) 줄 ⋯ 맨 아래에만 빨간 [삭제] — TRASH-사업기록 ②(이슈 #3636): 묻지 않고 그 작업공간의 그 기록 한 행 DELETE(기존 owner RLS, 서버 트리거가
//    휴지통 표시로 바꿈) → 휴지통 목록(app_trash_list 'project_record')으로 확인 → '사업 기록을 휴지통으로 옮겼어요 · [되돌리기]'. 보이는 줄·뺀 줄 모두.
//    서버가 아직 휴지통 종류를 모르면(DB 적용 전) 지우기 요청을 보내지 않고 '준비 중'을 알린다.
//  · 사업 보고 줄 ⋯에는 [삭제]가 없고 [보고 열기](예전 [기록 열기] 자리)만 있다 — 보고 삭제는 보고 창에서.
// 부품 하나(createBizDetailBox)를 실제 앱 CSS가 걸린 빈 쪽에 붙여 시험한다(서버 응답은 가짜, 이름·글은 모두 합성). 사진: BIZ_ROW_SHOTS 폴더가 있으면 남긴다.
const SHOTS=process.env.BIZ_ROW_SHOTS||'';
const W='2026-11-16';
const CSS=['theme-tokens','base-ui','desktop-ui','ui-standard','journal','weekly-org-lines','biz-summary'];
async function mount(page,width,{trashMissing=false,deleteFails=false}={}){
 await page.setViewportSize({width,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const blank=`${appOrigin}/__biz-detail-blank__.html`;
 await page.route(blank,route=>route.fulfill({contentType:'text/html',body:`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${CSS.map(n=>`<link rel="stylesheet" href="/app/${n}.css">`).join('')}</head><body><main id="appView" class="view-panel kptu-ui-ready"><section class="biz-detail-test" style="padding:12px"><h2 style="font-size:15px;margin:0 0 8px">주요 사업·회의결과</h2><div id="mount"></div></section></main></body></html>`}));
 await page.goto(blank);
 await page.evaluate(async ({week,trashMissing,deleteFails})=>{
  const db={marks:[{id:'mk1',week_start:week,section:'biz_detail',ref_kind:'biz_record',ref_key:'r2',report_body:null,choice:'out',detail:null,updated_at:'2026-11-17T01:00:00Z'}],
   records:[{id:'r1',space_id:'sp1',day:'2026-11-17',end_day:null,body:'합성 사업 기록 하나',source_kind:'user',source_id:null,created_at:'2026-11-17T01:00:00Z'},
    {id:'r2',space_id:'sp1',day:'2026-11-18',end_day:null,body:'합성 사업 기록 둘',source_kind:'user',source_id:null,created_at:'2026-11-18T01:00:00Z'},
    {id:'r3',space_id:'sp1',day:'2026-11-19',end_day:null,body:'합성 사업 기록 셋',source_kind:'user',source_id:null,created_at:'2026-11-19T01:00:00Z'}],
   meetings:[{id:'m1',title:'합성 사업 보고',series_name:'합성 사업 보고',meeting_at:'2026-11-20T01:00:00Z',business_area_id:'sp1',activity_kind:'meeting',transcript_text:'합성 결과 첫째\n합성 결과 둘째'}],
   trash:[],deletes:[],rpc:[],markWrites:[],events:[]};
  window.__bizDb=db;
  window.addEventListener('kptu:business-now-changed',e=>db.events.push(e.detail));
  const rt={context:{read:()=>({workspace:{id:'w'},user:{id:'u'}})},api:async(path,opts={})=>{
   const m=(opts.method||'GET').toUpperCase(),url=new URL(path,location.origin),id=(url.searchParams.get('id')||'').replace(/^eq\./,'');
   // 서버 흉내: 지우기는 삭제 가로채기처럼 휴지통으로 옮기고 0줄을 돌려준다(돌려받기 없음). 휴지통 함수는 'project_record'만.
   if(url.pathname.endsWith('/rpc/app_trash_list')||url.pathname.endsWith('/rpc/app_trash_restore')){
    const fn=url.pathname.split('/').pop();db.rpc.push({fn,...opts.body});
    if(trashMissing)throw Object.assign(new Error('Could not find the function'),{status:404});
    if(fn==='app_trash_list')return db.trash.map(r=>({kind:'project_record',id:r.id,table:'record',project_id:r.space_id,project_name:'합성 사업 가',title:'',preview:r.body,occurred_at:r.day,deleted_at:'2026-11-20T01:00:00Z',parent_in_trash:false}));
    const hit=db.trash.find(r=>r.id===opts.body.p_id);if(!hit)throw new Error('TRASH_NOT_FOUND');
    db.trash=db.trash.filter(r=>r!==hit);db.records=[...db.records,hit].sort((a,b)=>a.id.localeCompare(b.id));return {ok:true,kind:'project_record',id:hit.id,table:'record',restored:1};
   }
   if(url.pathname.endsWith('/app_business_records')){
    if(m==='GET')return db.records;
    if(m==='DELETE'){db.deletes.push({id,workspace:url.searchParams.get('workspace_id'),select:url.searchParams.get('select'),prefer:opts.prefer||''});
     if(deleteFails)throw Object.assign(new Error('permission denied'),{status:403});
     const hit=db.records.filter(r=>r.id===id);db.records=db.records.filter(r=>r.id!==id);db.trash.push(...hit);return null}
    return [];
   }
   if(url.pathname.endsWith('/app_report_line_marks')){
    if(m==='GET')return db.marks;
    db.markWrites.push({m,id});return [];
   }
   return [];
  }};
  const mod=await import('/app/biz-detail-window.js');
  const box=mod.createBizDetailBox({rt,kinds:false});
  document.querySelector('#mount').append(box.el);
  await box.update({week,meetings:()=>db.meetings,hidden:null,tree:()=>[{project:{id:'sp1',name:'합성 사업 가'},depth:0}]});
 },{week:W,trashMissing,deleteFails});
 await expect(page.locator('[data-bd-group]')).toHaveCount(1);
 return errors;
}
const line=(page,text)=>page.locator('.bd-line',{hasText:text});
const menuTexts=row=>row.locator('.row-more-menu button').allTextContents();
const noWide=page=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
const db=page=>page.evaluate(()=>({deletes:window.__bizDb.deletes,rpc:window.__bizDb.rpc,markWrites:window.__bizDb.markWrites,events:window.__bizDb.events,records:window.__bizDb.records.map(r=>r.id),trash:window.__bizDb.trash.map(r=>r.id)}));
const undoLine=page=>page.locator('[data-undo-notice]');

for(const width of [412,1280])test(`사업 보고 상세 창 줄 ⋯ ${width}px: 사업 기록 줄은 맨 아래 빨간 [삭제], 사업 보고 줄은 [보고 열기]만(삭제 없음)`,async({page})=>{
 const errors=await mount(page,width);
 const rec=line(page,'합성 사업 기록 하나'),rep=line(page,'합성 사업 보고');
 await expect(rec).toHaveCount(1);await expect(rep).toHaveCount(1);
 // 줄마다 ⋯ 하나(두 벌 아님), 큰 단추 없음.
 await expect(rec.locator('> .row-more')).toHaveCount(1);
 await expect(rep.locator('> .row-more')).toHaveCount(1);
 await rep.locator('summary').click();
 if(SHOTS)await page.screenshot({path:`${SHOTS}/biz-row-menu-report-${width}.png`});
 const repMenu=await menuTexts(rep);
 expect(repMenu).toContain('보고 열기');
 expect(repMenu).not.toContain('기록 열기');
 expect(repMenu).not.toContain('삭제');
 expect(repMenu).toContain('빼기'); // 보고에서 빼는 일은 그대로(V91-MU1: 글자는 '빼기')
 await page.keyboard.press('Escape');
 await rec.locator('summary').click();
 const recMenu=await menuTexts(rec);
 expect(recMenu.at(-1)).toBe('삭제');
 expect(recMenu).toContain('기록 열기');
 expect(recMenu).not.toContain('보고 열기');
 await expect(rec.locator('.row-more-menu button',{hasText:'삭제'})).toHaveClass(/row-more-danger/);
 if(SHOTS)await page.screenshot({path:`${SHOTS}/biz-row-menu-record-${width}.png`});
 expect(await noWide(page)).toBe(true);
 expect(errors).toEqual([]);
});

for(const width of [412,1280])test(`사업 기록 줄 ⋯ [삭제] ${width}px: 묻지 않고 휴지통으로 + [되돌리기], 사업 보고 줄·다른 기록은 그대로`,async({page})=>{
 const errors=await mount(page,width);
 const rec=line(page,'합성 사업 기록 하나');
 await rec.locator('summary').click();
 await rec.locator('.row-more').getByText('삭제',{exact:true}).click();
 // 묻지 않는다(K1: 되돌리기가 있으면 확인 없음). DELETE 한 번(그 작업공간 id·돌려받기 없음) → 휴지통 목록으로 확인 → 줄이 사라지고 되돌리기 알림.
 await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('사업 기록을 휴지통으로 옮겼어요.');
 await expect(page.locator('.kptu-ask')).toHaveCount(0);
 if(SHOTS)await page.screenshot({path:`${SHOTS}/biz-row-trashed-${width}.png`});
 const after=await db(page);
 expect(after.deletes).toHaveLength(1);
 expect(after.deletes[0]).toMatchObject({id:'r1',workspace:'eq.w',select:null});
 expect(after.deletes[0].prefer).toContain('return=minimal');
 expect(after.rpc.filter(r=>r.fn==='app_trash_list').map(r=>r.p_kind)).toEqual(['project_record','project_record']);
 expect(after.trash).toEqual(['r1']);
 expect(after.markWrites).toEqual([]); // 보고용 표시는 건드리지 않는다
 expect(after.events.some(e=>e?.records)).toBe(true);
 await expect(line(page,'합성 사업 기록 하나')).toHaveCount(0);
 await expect(line(page,'합성 사업 기록 셋')).toHaveCount(1);
 await expect(line(page,'합성 사업 보고')).toHaveCount(1);
 await expect(page.locator('[data-bd-status]')).toHaveText('');
 // 초점은 남은 첫 줄의 메뉴로(줄이 없어졌으니). 새로 쓰는 [+ 쓰기]는 없다(요청 #5412).
 await expect(page.locator('[data-bd-more] > summary').first()).toBeFocused();
 await expect(page.locator('[data-bd-add]')).toHaveCount(0);
 expect(await noWide(page)).toBe(true);
 // [되돌리기] → 휴지통에서 되살리고 상자가 다시 읽어 줄이 돌아온다.
 await undoLine(page).locator('[data-undo-action]').click();
 await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('되돌렸습니다.');
 expect((await db(page)).rpc.filter(r=>r.fn==='app_trash_restore')).toEqual([{fn:'app_trash_restore',p_kind:'project_record',p_id:'r1'}]);
 await expect(line(page,'합성 사업 기록 하나')).toHaveCount(1);
 expect(errors).toEqual([]);
});

test('뺀 줄(이번 보고에서 뺀 사업 기록)도 ⋯ 맨 아래 [삭제] — 뺀 줄 접힘을 열어도 같은 휴지통 길',async({page})=>{
 const errors=await mount(page,1280);
 await page.locator('[data-bd-fold]').click();
 const out=page.locator('.rw-fold .bd-line',{hasText:'합성 사업 기록 둘'});
 await expect(out).toHaveCount(1);
 await out.locator('summary').click();
 const texts=await menuTexts(out);
 expect(texts[0]).toBe('되돌리기');
 expect(texts.at(-1)).toBe('삭제');
 await out.locator('.row-more').getByText('삭제',{exact:true}).click();
 await expect(undoLine(page).locator('[data-undo-text]')).toHaveText('사업 기록을 휴지통으로 옮겼어요.');
 expect((await db(page)).deletes.map(d=>d.id)).toEqual(['r2']);
 await expect(page.locator('.rw-fold .bd-line',{hasText:'합성 사업 기록 둘'})).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('서버가 아직 사업 기록 휴지통을 모르면(DB 적용 전) 지우기 요청을 보내지 않고 준비 중이라고 알린다',async({page})=>{
 const errors=await mount(page,412,{trashMissing:true});
 const rec=line(page,'합성 사업 기록 하나');
 await rec.locator('summary').click();
 await rec.locator('.row-more').getByText('삭제',{exact:true}).click();
 await expect(page.locator('[data-bd-status]')).toHaveText('사업 기록 휴지통은 준비 중입니다. 준비가 끝나기 전에는 삭제할 수 없어요.');
 await expect(page.locator('[data-bd-status]')).toHaveClass(/is-error/);
 expect((await db(page)).deletes).toEqual([]);
 await expect(rec).toHaveCount(1);
 await expect(undoLine(page)).toHaveCount(0);
 expect(errors).toEqual([]);
});

test('삭제가 서버에서 거절되면 줄을 지우지 않고 다시 눌러 달라고 알린다',async({page})=>{
 const errors=await mount(page,412,{deleteFails:true});
 const rec=line(page,'합성 사업 기록 하나');
 await rec.locator('summary').click();
 await rec.locator('.row-more').getByText('삭제',{exact:true}).click();
 await expect(page.locator('[data-bd-status]')).toHaveText('사업 기록을 삭제하지 못했어요. 다시 눌러 주세요.');
 await expect(page.locator('[data-bd-status]')).toHaveClass(/is-error/);
 await expect(rec).toHaveCount(1);
 await expect(undoLine(page)).toHaveCount(0);
 expect(errors).toEqual([]);
});
