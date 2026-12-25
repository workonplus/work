// 이슈 4956 ④: 주간 보고 표에 적은 글 속 주소도 누르면 새 창에서 열린다. 링크를 누르면 칸 고치기로 들어가지 않고, 링크 밖을 누르면 전처럼 고친다.
// 서버는 가짜, 이름·글은 모두 합성 값.
import {test,expect} from '@playwright/test';
import {baseState,mockApp,signIn} from './helpers/filter-chip-fixture.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {installBusinessNowServer} from './helpers/business-now-server.mjs';
import {expectDocOpen,expectDocValue} from './helpers/cell-doc.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {finger} from './helpers/finger.mjs';
test.use({timezoneId:'Asia/Seoul'});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',NOW='2026-11-17T01:00:00Z',FROM='2026-11-09';
const AREA='공공기관 기능개혁 대응',TASK='국토부 대응',URL1='https://news.example.org/a?id=1',LINE=`- 합성 자료 ${URL1}에서 확인`;
async function openTable(page,width){
  await page.setViewportSize({width,height:900});
  if(width<=760)await finger(page);
  await page.context().route(/^https:\/\/news\.example\.org\//,r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>x</title>'}));
  const s=baseState();s.meetings=[];
  const draft={id:'wk-1',workspace_id:s.workspace.id,week_start:FROM,items:[],draft:{v:1,base:null,me:'',me_from:'',date:'',rows:[{section:'summary',key:`${AREA}›${TASK}`,n:0,lines:[LINE]}],titles:[],owners:{}},draft_saved_at:'2026-11-10T00:00:00.000Z',updated_at:'2026-11-10T00:00:00.000Z'};
  await page.clock.setFixedTime(new Date(NOW));
  await mockApp(page,s);
  await page.route(`${SB}/rest/v1/app_weekly_exec_requests**`,route=>{
    const week=(new URL(route.request().url()).searchParams.get('week_start')||'').replace(/^eq\./,'');
    return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(route.request().method()==='GET'&&week===FROM?[draft]:[])});
  });
  await installBusinessNowServer(page,{records:[]});
  await signIn(page,testOrigin+'/app/?view=reports');await page.waitForFunction(()=>window.KPTUViewLoader?.isLoaded('meetings'));
  const box=page.locator('#meetingsView #bizWeekBox');
  await expect(box).toBeVisible();
  if(await box.evaluate(el=>el.tagName==='DETAILS'&&!el.open))await box.locator(':scope > summary').click();
  await expect(box.locator('.biz-sum-table')).toBeVisible();
  return box.locator('.biz-sum-table tbody tr',{has:page.locator('td:nth-child(1), td:nth-child(2)',{hasText:TASK})}).first();
}
for(const width of [1280,412,360,344])test(`${width}px: 사업요약표 칸 속 주소를 누르면 새 창만 열리고, 링크 밖을 누르면 고친다(글은 그대로)`,async({page})=>{
  const row=await openTable(page,width),cell=row.locator('[data-bp-cell="progress"]'),link=cell.locator('a[href]');
  await expect(cell.locator('.biz-hand-line')).toHaveText([LINE]);
  await expect(link).toHaveCount(1);await expect(link).toHaveAttribute('href',URL1);await expect(link).toHaveAttribute('rel','noopener noreferrer');
  await page.waitForLoadState('networkidle');
  const opened=page.waitForEvent('popup');await link.click({position:{x:12,y:6}});const tab=await opened;await tab.waitForLoadState();
  expect(tab.url()).toBe(URL1);await tab.close();
  await expect(row.locator('[data-bp-field]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(1);
  await cell.locator('.biz-hand-line').click({position:{x:4,y:6}});
  await expectDocOpen(row);await expectDocValue(row,LINE);
});

test('칸 줄·내 메모·주간 정리 줄의 주소도 링크, 단추 안 글과 고치는 칸은 그대로',async({page})=>{
  await openHome(page);
  const got=await page.evaluate(async url=>{
    const load=name=>import(new URL(name,document.baseURI).href);
    const [flow,hand,weekly]=await Promise.all(['./weekly-flow-cells.js','./weekly-hand-lines.js','./journal-weekly.js'].map(load));
    const start='2026-11-09',text=`- 합성 ${url}에서`,out={};
    const box=()=>{const root=document.createElement('div'),slot=document.createElement('div');root.dataset.journalWeeklyRoot='';root.append(slot);document.body.append(root);return slot};
    const read=slot=>({hrefs:[...slot.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')),inButton:slot.querySelectorAll('button a').length,texts:[...slot.querySelectorAll('.weekly-flow-text')].map(e=>e.textContent)});
    const a=box(),draft={v:1,base:null,me:'',me_from:'',date:'',titles:[],owners:{},rows:[{section:'orgs',key:'A노조',n:0,lines:[text]}]};
    flow.paintFlowCells(a,{section:'orgs',start,row:{exists:true,draft,saved_at:null},status:'ok',model:{summary:{names:[]}},rt:window.KPTURuntime,onSaved(){},redraw(){},prepare(){}});out['칸 줄']=read(a);
    const b=box();hand.paintHandLines(b,{part:'notes',start,model:{hand:{editable:true,calendar:[],notes:[{id:'n1',text}]}}});out['내 메모']=read(b);
    const c=box(),ok=items=>({status:'ok',items}),none=ok([]);
    const model=weekly.weeklySummary({start:'2026-10-05',today:'2026-10-06',lines:new Map(),linesState:'ok',materials:{events:none,upcoming:none,tasks:none,basket:ok({notes:[],links:[],docs:[]}),orgUpdates:none,projectUpdates:ok([{id:'p1',project_id:'A1',project:{name:'가상 과제'},summary:text,effective_on:'2026-10-06',created_at:'2026-10-06T01:00:00Z'}]),
      catalog:ok([{project:{id:'A',name:'가상 영역'},depth:0},{project:{id:'A1',name:'가상 과제'},depth:1}]),meetings:none,documents:none,sharePages:none}});
    weekly.renderWeekly(c,model,v=>String(v??''));out['주간 정리']={...read(c),texts:[c.textContent.includes(text.slice(2))?text:'글이 없음'] /* 이 표는 줄 머리의 '- '를 떼고 보인다 */};
    return out;
  },URL1);
  for(const [name,g] of Object.entries(got)){
    expect(g.hrefs,name).toEqual([URL1]);expect(g.inButton,name).toBe(0);expect(g.texts,name).toEqual([`- 합성 ${URL1}에서`]);
  }
});
