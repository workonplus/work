import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {clickView} from './helpers/shell-navigation.mjs';
// BARGAIN ②(요청 #4399): 조직 상세 '교섭' 칸(기록 바로 아래, 기능 bargaining 켠 작업공간만)과 교섭 건 한 건 창.
// 서버는 가짜(저장 흐름만 확인). 이름은 모두 가짜(가상지부·가상공사·가상연맹). 시계는 2026-10-06 고정.
const SB='https://xmlkxfjeagycwttklxjw.supabase.co',stamp='2026-09-15T01:00:00Z',owner='home-test';
const orgs=[{id:'oa',workspace_id:'w',name:'가상 가 지부',active:true,created_by:owner,updated_at:stamp},{id:'ob',workspace_id:'w',name:'가상 나 지부',active:true,created_by:owner,updated_at:stamp},{id:'oc',workspace_id:'w',name:'A노조',active:true,created_by:owner,updated_at:stamp}];
const LONG='임금 정액 인상과 직무급 도입 반대, 성과급 지급 기준 공개, 인력 충원, 휴게 공간 개선, 교대제 개편 협의체 구성, 안전 인력 확보와 외주화 중단, 복지 포인트 확대와 자녀 학자금 지원 기준 정비를 요구한다.'.repeat(3);
function seedCases(){
 return [
  {id:'cu',workspace_id:'w',organization_id:'oc',year:2026,kind:'wage',title:'2026 임금교섭',counterpart:'가상공사',status:'concluded',demand_sent_on:null,first_session_on:null,broke_off_on:null,strike_right_on:null,tentative_on:null,signed_on:'2026-01-05',valid_from:null,valid_to:null,demand_summary:null,employer_summary:null,agreed_summary:null,folder_id:null,deleted_at:null,created_at:'2026-01-01T00:00:00Z',
   app_bargaining_mandates:[{id:'mu',case_id:'cu',kind:'conclude',serial:'2026-09',issued_on:'2026-09-01',recipient:'가상연맹',scope:'wage_only',scope_note:null,sort_order:0,created_at:'2026-09-01T00:00:00Z'}],app_bargaining_ratifications:[]},
  {id:'c1',workspace_id:'w',organization_id:'oa',year:2026,kind:'wage',title:'2026 임금교섭',counterpart:'가상공사',status:'bargaining',demand_sent_on:'2026-03-12',first_session_on:'2026-04-02',
   broke_off_on:null,strike_right_on:null,tentative_on:null,signed_on:null,valid_from:null,valid_to:null,demand_summary:LONG,employer_summary:'동결',agreed_summary:null,folder_id:null,deleted_at:null,created_at:'2026-03-01T00:00:00Z',
   app_bargaining_mandates:[{id:'m1',case_id:'c1',kind:'negotiate',serial:'2026-03',issued_on:'2026-03-02',recipient:'가상연맹',scope:'wage_collective',scope_note:null,sort_order:0,created_at:'2026-03-02T00:00:00Z'}],
   app_bargaining_ratifications:[]},
  {id:'c0',workspace_id:'w',organization_id:'oa',year:2025,kind:'collective',title:'2025 단체교섭',counterpart:'가상공사',status:'concluded',demand_sent_on:null,first_session_on:null,broke_off_on:null,strike_right_on:null,tentative_on:'2025-09-10',
   signed_on:'2025-09-20',valid_from:'2025-10-01',valid_to:'2027-09-30',demand_summary:null,employer_summary:null,agreed_summary:'합의',folder_id:null,deleted_at:null,created_at:'2025-03-01T00:00:00Z',app_bargaining_mandates:[],app_bargaining_ratifications:[]}];
}
async function fixture(page,{width,features=['bargaining'],failPatch=false,holdExpiry=false}={}){
 await page.setViewportSize({width,height:900});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const f=await openHome(page,{features});
 const withStamp=rows=>rows.map(c=>({...c,updated_at:stamp,app_bargaining_mandates:c.app_bargaining_mandates.map(m=>({...m,updated_at:stamp})),app_bargaining_ratifications:c.app_bargaining_ratifications.map(r=>({...r,updated_at:stamp}))})); // 서버 줄에는 늘 고친 시각이 있다
 const db={cases:withStamp(seedCases()),posts:[],patches:[],deletes:[],reads:0,seq:0};
 db.expiryGate=new Promise(r=>{db.releaseExpiry=r}); // holdExpiry: 만료 읽기(조직 관리 목록용)를 일부러 늦춘다
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('id');return json(route,id?orgs.filter(o=>'eq.'+o.id===id):orgs)});
 await page.route(SB+'/rest/v1/app_suborganization_assignees?**',route=>{const q=new URL(route.request().url()).searchParams;return json(route,q.get('user_id')?[{user_id:owner}]:orgs.map(o=>({organization_id:o.id,user_id:owner})))});
 for(const t of ['app_suborganization_updates','app_notes','app_record_links'])await page.route(SB+`/rest/v1/${t}?**`,route=>json(route,[]));
 const idOf=url=>(url.searchParams.get('id')||'').slice(3);
 await page.route(/\/rest\/v1\/app_bargaining_cases(\?|$)/,async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='GET'){db.reads++;const org=(url.searchParams.get('organization_id')||'').slice(3);if(!org){db.expiryReads=(db.expiryReads||0)+1;if(holdExpiry)await db.expiryGate}return json(route,db.cases.filter(c=>(!org||c.organization_id===org)&&!c.deleted_at))}
  if(req.method()==='POST'){const b=req.postDataJSON();db.posts.push({table:'cases',...b});const row={id:'cn'+(++db.seq),folder_id:null,deleted_at:null,created_at:'2026-10-06T00:00:0'+db.seq+'Z',updated_at:stamp,counterpart:null,app_bargaining_mandates:[],app_bargaining_ratifications:[],...b};db.cases.push(row);return json(route,[row],201)}
  if(req.method()==='PATCH'){const b=req.postDataJSON();db.patches.push({table:'cases',id:idOf(url),...b});if(failPatch)return json(route,{message:'가짜 실패'},500);const hit=db.cases.filter(c=>c.id===idOf(url));hit.forEach(c=>Object.assign(c,b));return json(route,hit)}
  return route.continue();
 });
 const child=(table,key)=>page.route(new RegExp(`/rest/v1/${table}(\\?|$)`),async route=>{
  const req=route.request(),url=new URL(req.url());
  if(req.method()==='POST'){const b=req.postDataJSON();db.posts.push({table:key,...b});const row={id:key[0]+'n'+(++db.seq),created_at:'2026-10-06T00:00:0'+db.seq+'Z',updated_at:stamp,...b};db.cases.find(c=>c.id===b.case_id)?.[table].push(row);return json(route,[row],201)}
  if(req.method()==='PATCH'){const b=req.postDataJSON();db.patches.push({table:key,id:idOf(url),...b});const hit=db.cases.flatMap(c=>c[table]).filter(x=>x.id===idOf(url));hit.forEach(r=>Object.assign(r,b));return json(route,hit)}
  if(req.method()==='DELETE'){db.deletes.push({table:key,id:idOf(url)});for(const c of db.cases)c[table]=c[table].filter(x=>x.id!==idOf(url));return json(route,[])}
  return route.continue();
 });
 await child('app_bargaining_mandates','mandates');
 await child('app_bargaining_ratifications','rounds');
 return {f,db,errors};
}
// RC5-01: 교섭 칸이 늦게 끼어들거나(보였다 숨음) 빈 채로 먼저 보이지 않는지 — 칸이 보일 때마다 줄 수를 적는다.
const watchSection=page=>page.evaluate(()=>{window.__bgSeen=[];new MutationObserver(list=>{const host=document.querySelector('#wdBargain');if(!host||!list.some(m=>host===m.target||host.contains(m.target)||[...m.addedNodes].includes(host)))return;window.__bgSeen.push(host.hidden?'hidden':'shown:'+host.querySelectorAll('[data-bg-case]').length)}).observe(document.body,{attributes:true,attributeFilter:['hidden'],childList:true,subtree:true})});
const row=(page,id)=>page.locator(`#soOrganizationList [data-so-org="${id}"]`);
async function openOrg(page,id){
 await clickView(page,'team');
 await row(page,id).click();
 await expect(page.locator('#wdModal')).toBeVisible();await expect(page.locator('#wdTitle')).toHaveText(orgs.find(o=>o.id===id).name);
}
const openGroup=async(win,key)=>{const d=win.locator(`[data-bg-group="${key}"]`);if(!(await d.evaluate(el=>el.open)))await d.locator('summary').click();await expect(d).toHaveJSProperty('open',true)};
const noOverflow=async page=>expect(await page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
// 단추 글자·이름표가 한 줄인지: 글자 줄 높이 1.6배보다 낮으면 한 줄.
const oneLine=page=>page.evaluate(()=>[...document.querySelectorAll('#bgModal:not(.hidden) :is(.bg-seg button,.bg-link-btn,.bg-fd,.bg-more:not([hidden]),.bg-lab>span,.bg-lab>small,.bg-grp>summary b), #wdBargain :is(.bg-row-s,.bg-row-t,.wd-add-plus)')]
 .filter(el=>el.offsetParent).filter(el=>{const lh=parseFloat(getComputedStyle(el).lineHeight)||parseFloat(getComputedStyle(el).fontSize)*1.4;const r=document.createRange();r.selectNodeContents(el);const lines=new Set([...r.getClientRects()].map(x=>Math.round(x.top)));return lines.size>1||el.getBoundingClientRect().height>lh*1.6+16}).map(el=>el.className+':'+el.textContent));

test('기능이 꺼진 작업공간은 교섭 칸·낱말·창이 없고 교섭 표를 읽지 않는다',async({page})=>{
 const {db,errors}=await fixture(page,{width:412,features:[]});
 await openOrg(page,'oa');
 await page.waitForTimeout(300);
 await expect(page.locator('#wdBargain')).toBeHidden();
 await expect(page.locator('#wdBargain')).toBeEmpty();
 await expect(page.locator('#bgModal')).toHaveCount(0);
 expect(db.reads).toBe(0);
 expect(errors).toEqual([]);
});

for(const width of [412,884,1280])test(`기록 바로 아래 교섭 칸: 줄·열기·칸마다 저장·차수·위임장·경고·다시 열어도 그대로 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await clickView(page,'team');await watchSection(page);
 await row(page,'oa').click();
 await expect(page.locator('#wdTitle')).toHaveText(orgs[0].name);
 const sec=page.locator('#wdBargain');
 await expect(sec).toBeVisible();
 // 처음 그릴 때 줄 2개와 함께 한 번에 보인다(빈 칸이 먼저 보이거나 보였다 숨지 않음).
 expect([...new Set((await page.evaluate(()=>window.__bgSeen)).filter((x,i,a)=>i===0||x!==a[i-1]))]).toEqual(['shown:2']);
 await expect(sec.locator('h3')).toContainText('교섭');
 await expect(sec.locator('[data-bg-case]')).toHaveCount(2);
 // 자리: 기록 바로 아래, 할 일 위
 const top=async sel=>page.locator(sel).evaluate(el=>el.getBoundingClientRect().top);
 expect(await top('#wdBargain')).toBeGreaterThan(await top('#wdLog'));
 expect(await top('#wdBargain')).toBeLessThan(await top('#wdTasks'));
 // 최신 연도부터, 진행상황은 글자(둥근 알약 없음)
 await expect(sec.locator('[data-bg-case]').first()).toContainText('2026 임금교섭');
 await expect(sec.locator('[data-bg-case]').first().locator('.bg-row-s')).toHaveText('교섭진행중');
 expect(await sec.locator('.bg-row-s').first().evaluate(el=>getComputedStyle(el).borderRadius)).toBe('0px');
 await noOverflow(page);
 expect(await oneLine(page)).toEqual([]);

 // 열기
 await sec.locator('[data-bg-case="c1"]').click();
 const win=page.locator('#bgModal');
 await expect(win).toBeVisible();
 await expect(page.locator('#bgTitle')).toHaveValue('2026 임금교섭');
 await expect(win.locator('[data-bg-seg="status"][aria-pressed="true"]')).toHaveText('교섭진행중');
 // 한 줄 요약: 안쪽 스크롤 없음, 길면 3줄까지 + [더 보기]
 const sum=win.locator('[data-bg-f="demand_summary"]');
 expect(await sum.evaluate(el=>getComputedStyle(el).overflowY)).toBe('hidden'); // 칸 안 스크롤 막대 없음(접힌 동안은 3줄까지만)
 await expect(win.locator('.bg-sumc').first().locator('[data-bg-sum-more]')).toBeVisible();
 expect(await win.locator('[data-bg-f="employer_summary"]').evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(0); // 짧은 글은 다 보임
 const h3=await sum.evaluate(el=>el.getBoundingClientRect().height);
 await win.locator('.bg-sumc').first().locator('[data-bg-sum-more]').click();
 await expect(win.locator('.bg-sumc').first().locator('[data-bg-sum-more]')).toHaveText('접기');
 expect(await sum.evaluate(el=>el.getBoundingClientRect().height)).toBeGreaterThan(h3);
 expect(await sum.evaluate(el=>el.scrollHeight-el.clientHeight)).toBeLessThanOrEqual(0);
 // 진행상황 바꾸기 → 저장 + 목록 줄
 await win.locator('[data-bg-seg="status"][data-v="tentative"]').click();
 await expect(win.locator('[data-bg-seg="status"][aria-pressed="true"]')).toHaveText('잠정합의');
 await expect.poll(()=>db.patches.at(-1)).toMatchObject({table:'cases',id:'c1',status:'tentative'});
 await expect(sec.locator('[data-bg-case="c1"] .bg-row-s')).toHaveText('잠정합의');
 // 기본 묶음: 교섭 상대
 await openGroup(win,'basic');
 await win.locator('[data-bg-f="counterpart"]').fill('가상공단');await win.locator('[data-bg-f="counterpart"]').press('Enter');
 await expect.poll(()=>db.patches.at(-1)).toMatchObject({id:'c1',counterpart:'가상공단'});
 await expect(win.locator('[data-bg-group="basic"] .bg-gist')).toHaveText('2026 · 임협 · 가상공단');
 await expect(sec.locator('[data-bg-case="c1"] .bg-row-m')).toHaveText('가상공단');
 // 인준투표 1차·2차
 await openGroup(win,'rounds');
 await win.locator('[data-bg-round-add]').click();
 await expect(win.locator('[data-bg-round]')).toHaveCount(1);
 await expect.poll(()=>db.posts.at(-1)).toMatchObject({table:'rounds',case_id:'c1',round:1,workspace_id:'w'});
 const r1=win.locator('[data-bg-round]').first();
 for(const [k,v] of [['eligible','120'],['voted','92'],['yes','70']]){await r1.locator(`[data-bg-r="${k}"]`).fill(v);await r1.locator(`[data-bg-r="${k}"]`).press('Tab')}
 await expect(r1.locator('[data-bg-calc]')).toContainText('76.1%');
 await expect(r1.locator('[data-bg-calc]')).toContainText('투표율 76.7%');
 await r1.locator('[data-bg-rseg$=":result"][data-v="passed"]').click();
 await expect(win.locator('[data-bg-group="rounds"] .bg-gist')).toHaveText('1차 · 찬성 76.1% · 가결');
 await win.locator('[data-bg-round-add]').click();
 await expect(win.locator('[data-bg-round]')).toHaveCount(2);
 await expect.poll(()=>db.posts.at(-1)).toMatchObject({table:'rounds',round:2});
 // 찬성수 > 투표수는 저장하지 않음
 await r1.locator('[data-bg-r="yes"]').fill('99');await r1.locator('[data-bg-r="yes"]').press('Tab');
 await expect(win.locator('[data-bg-msg]')).toHaveText('찬성수가 투표수보다 많아요.');
 await expect(r1.locator('[data-bg-r="yes"]')).toHaveValue('70');
 // 위임장: 체결권 두 장
 await openGroup(win,'mandates');
 await win.locator('[data-bg-mand-add="conclude"]').click();
 await expect(win.locator('[data-bg-mand-kind="conclude"] [data-bg-mand]')).toHaveCount(1);
 await win.locator('[data-bg-mand-add="conclude"]').click();
 await expect(win.locator('[data-bg-mand-kind="conclude"] [data-bg-mand]')).toHaveCount(2);
 await expect.poll(()=>db.posts.filter(p=>p.table==='mandates').map(p=>p.sort_order)).toEqual([0,1]);
 const m1=win.locator('[data-bg-mand-kind="conclude"] [data-bg-mand]').first();
 await m1.locator('[data-bg-m="issued_on"]').fill('2026-10-05');
 await m1.locator('[data-bg-m="serial"]').click();
 await expect.poll(()=>db.patches.find(p=>p.table==='mandates'&&p.issued_on)).toMatchObject({issued_on:'2026-10-05'});
 // 경고 ①: 조인일 < 체결권 위임장 날짜
 await openGroup(win,'dates');
 await win.locator('[data-bg-f="signed_on"]').fill('2026-10-01');
 await win.locator('[data-bg-f="tentative_on"]').click();
 await expect(win.locator('[data-bg-warn]')).toContainText('조인일(10.1)이 체결권 위임장 날짜(10.5)보다 빨라요.');
 await expect(sec.locator('[data-bg-case="c1"] .bg-row-warn')).toBeVisible();
 await noOverflow(page);
 expect(await oneLine(page)).toEqual([]);
 // 닫기(폰: 뒤로가기 = 이 겹만 닫힘) → 조직 상세 그대로
 if(width<761)await page.goBack();else await win.locator('[data-bg-close]').click();
 await expect(win).toBeHidden();
 await expect(page.locator('#wdModal')).toBeVisible();
 // 다시 열기: 서버에서 다시 읽어도 그대로
 const leave=async()=>{if(width<761){await page.goBack();await expect(page.locator('#wdModal')).toBeHidden()}};
 await leave();await openOrg(page,'ob');await leave();await openOrg(page,'oa');
 await sec.locator('[data-bg-case="c1"]').click();
 await expect(win.locator('[data-bg-seg="status"][aria-pressed="true"]')).toHaveText('잠정합의');
 await openGroup(win,'rounds');
 await expect(win.locator('[data-bg-round]')).toHaveCount(2);
 await expect(win.locator('[data-bg-warn]')).toBeVisible();
 expect(errors).toEqual([]);
});

test('새 교섭 건: [+] → 올해 임금교섭 제목으로 만들고 바로 열림, 삭제(휴지통으로)',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280});
 await openOrg(page,'oa');
 const sec=page.locator('#wdBargain');
 await sec.locator('[data-bg-add]').click();
 await expect(page.locator('#bgModal')).toBeVisible();
 await expect(page.locator('#bgTitle')).toHaveValue('2026 임금교섭');
 await expect.poll(()=>db.posts.at(-1)).toMatchObject({table:'cases',workspace_id:'w',organization_id:'oa',year:2026,kind:'wage',title:'2026 임금교섭',status:'preparing'});
 await page.locator('#bgTitle').fill('2026 원하청 공동교섭');await page.locator('#bgTitle').press('Enter');
 await expect.poll(()=>db.patches.at(-1)).toMatchObject({title:'2026 원하청 공동교섭'});
 await openGroup(page.locator('#bgModal'),'basic');
 await page.locator('#bgModal [data-bg-seg="kind"][data-v="subcontract"]').click();
 await expect.poll(()=>db.patches.at(-1)).toMatchObject({kind:'subcontract'});
 await expect(sec.locator('[data-bg-case]')).toHaveCount(3);
 await page.locator('#bgModal [data-bg-close]').click();
 // ⋯ = 우클릭 같은 메뉴 → 휴지통으로
 const newRow=sec.locator('[data-bg-case^="cn"]');
 await newRow.click({button:'right'});
 await expect(page.locator('#bgRowMenu [data-bg-act]')).toHaveText(['열기','삭제']);
 await page.keyboard.press('Escape');
 await newRow.locator('[data-bg-menu]').click();
 await page.locator('#bgRowMenu [data-bg-act="trash"]').click();
 await page.getByRole('button',{name:'삭제',exact:true}).last().click();
 await expect(page.getByText('휴지통으로 옮겼어요.')).toBeVisible();
 await expect(sec.locator('[data-bg-case]')).toHaveCount(2);
 await expect.poll(()=>db.patches.at(-1)?.deleted_at).toBeTruthy();
 expect(errors).toEqual([]);
});

test('저장이 실패하면 화면 값을 되돌리고 알린다',async({page})=>{
 const {errors}=await fixture(page,{width:412,failPatch:true});
 await openOrg(page,'oa');
 await page.locator('#wdBargain [data-bg-case="c1"]').click();
 const win=page.locator('#bgModal');
 await win.locator('[data-bg-seg="status"][data-v="concluded"]').click();
 await expect(win.locator('[data-bg-msg]')).toContainText('저장하지 못했어요.');
 await expect(win.locator('[data-bg-seg="status"][aria-pressed="true"]')).toHaveText('교섭진행중');
 await expect(page.locator('#wdBargain [data-bg-case="c1"] .bg-row-s')).toHaveText('교섭진행중');
 expect(errors).toEqual([]);
});

// BARGAIN ③(요청 #4399, 사용자 결정 ④): 파일 칸 — 종류 7줄, [+] [기기에서 올리기] = 업무 자료 올리기 길(library-files) + 조직 연결 + 조직 폴더 › 교섭 건 하위 폴더
// (처음 올릴 때 만들고 folder_id에 이음) + 종류 연결 줄. [끊기]는 연결 줄만 지움(자료는 그대로). 다시 열면 서버에서 읽은 파일이 그대로 보인다.
async function filesFixture(page,width){
 const base=await fixture(page,{width});
 const {db}=base;
 Object.assign(db,{uploads:[],docPatches:[],folderPosts:[],itemPosts:[],filePosts:[],fileDeletes:[]});
 db.cases.find(c=>c.id==='c0').app_bargaining_case_files=[{id:'cf0',document_id:'d0',file_kind:'agreement',sort_order:0,created_at:'2025-09-21T00:00:00Z',
  app_documents:{id:'d0',title:'2025 단체협약 체결본',file_name:'2025 단체협약 체결본.pdf',mime_type:'application/pdf',file_id:'g0',drive_url:'https://drive.google.com/file/d/g0/view',created_at:'2025-09-21T00:00:00Z'}}];
 const folders=[{id:'fp',workspace_id:'w',parent_id:null,project_id:null,name:'조직',sort_order:1024,created_at:stamp,organization_id:null},
  {id:'forg',workspace_id:'w',parent_id:'fp',project_id:null,name:'가상 가 지부',sort_order:1024,created_at:stamp,organization_id:'oa'}];
 const json=(route,data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data)});
 await page.route(SB+'/rest/v1/app_suborganizations?**',route=>{const q=new URL(route.request().url()).searchParams,id=q.get('id')||'';
  const ids=id.startsWith('in.(')?id.slice(4,-1).split(','):id?[id.slice(3)]:null;return json(route,ids?orgs.filter(o=>ids.includes(o.id)):orgs)});
 await page.route(/\/rest\/v1\/app_profiles(\?|$)/,route=>route.request().method()==='GET'&&new URL(route.request().url()).searchParams.get('select')==='org_files_folder'?json(route,[{org_files_folder:'fp'}]):route.fallback());
 await page.route(/\/rest\/v1\/app_library_folders(\?|$)/,route=>{const req=route.request(),url=new URL(req.url()),q=url.searchParams;
  if(req.method()==='POST'){const b=req.postDataJSON();db.folderPosts.push(b);const row={id:'fcase'+db.folderPosts.length,created_at:stamp,organization_id:null,...b};folders.push(row);return json(route,[row],201)}
  if(q.get('id'))return json(route,folders.filter(f=>'eq.'+f.id===q.get('id')));
  if(q.get('organization_id')==='not.is.null')return json(route,folders.filter(f=>f.organization_id).map(f=>({id:f.id,organization_id:f.organization_id})));
  return json(route,folders)});
 await page.route(/\/rest\/v1\/app_library_folder_items(\?|$)/,route=>{const req=route.request();if(req.method()==='POST'){db.itemPosts.push(req.postDataJSON());return route.fulfill({status:201,body:''})}return json(route,[])});
 await page.route(/\/rest\/v1\/app_documents(\?|$)/,route=>{const req=route.request(),url=new URL(req.url());
  if(req.method()==='PATCH'){const b=req.postDataJSON(),id=(url.searchParams.get('id')||'').slice(3);db.docPatches.push({id,...b});return json(route,[{id,organization_id:b.organization_id}])}
  return json(route,[])});
 await page.route(SB+'/functions/v1/library-files**',route=>{const req=route.request();
  if(!/multipart/.test(req.headers()['content-type']||''))return json(route,{ok:true,added:0});
  const raw=(req.postDataBuffer()||Buffer.from('')).toString('utf8'),name=raw.match(/filename="([^"]*)"/)?.[1]||'file',n=db.uploads.length+1;
  const row={id:'dn'+n,workspace_id:'w',title:name.replace(/\.[^.]+$/,''),file_name:name,mime_type:'application/pdf',file_id:'gn'+n,drive_url:'https://drive.google.com/file/d/gn'+n+'/view',created_at:'2026-10-06T00:00:00Z',category:'기타',tags:[],field_origin:{}};
  db.uploads.push(row);return json(route,{ok:true,document:row})});
 await page.route(/\/rest\/v1\/app_bargaining_case_files(\?|$)/,route=>{const req=route.request(),url=new URL(req.url());
  if(req.method()==='POST'){const b=req.postDataJSON();db.filePosts.push(b);return json(route,[{id:'cfn'+db.filePosts.length,created_at:'2026-10-06T00:00:00Z',...b}],201)}
  if(req.method()==='DELETE'){db.fileDeletes.push((url.searchParams.get('id')||'').slice(3));return json(route,[])}
  return json(route,[])});
 return base;
}
for(const width of [412,1280])test(`교섭 건 파일 칸: 종류 7줄·기기에서 올리기 → 교섭 건 폴더·종류 연결·끊기·다시 열어도 그대로 ${width}px`,async({page})=>{
 const {db,errors}=await filesFixture(page,width);
 await openOrg(page,'oa');
 // 서버에서 읽은 파일이 종류 줄에 보인다(2025 단체교섭 — 합의서).
 await page.locator('#wdBargain [data-bg-case="c0"]').click();
 let win=page.locator('#bgModal');
 await expect(win.locator('[data-bg-group="files"] .bg-gist')).toHaveText('1개 · 합의서');
 await openGroup(win,'files');
 await expect(win.locator('[data-bg-fk]')).toHaveCount(7);
 await expect(win.locator('[data-bg-fk="agreement"] .bg-fa')).toHaveText('2025 단체협약 체결본');
 await expect(win.locator('[data-bg-fk="demand"] [data-wait-empty]')).toHaveText('없음');
 await win.locator('[data-bg-close]').click();
 // 2026 임금교섭: 요구안 [+] → [기기에서 올리기]
 await page.locator('#wdBargain [data-bg-case="c1"]').click();
 win=page.locator('#bgModal');
 await openGroup(win,'files');
 await expect(win.locator('[data-bg-group="files"] .bg-gist')).toHaveText('없음');
 await win.locator('[data-bg-file-add="demand"]').click();
 const chooser=page.waitForEvent('filechooser');
 await page.locator('#reportAddMenu [data-report-add="device"]').click();
 await (await chooser).setFiles({name:'2026 요구안.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 가짜')});
 await expect(win.locator('[data-bg-fk="demand"] .bg-fa')).toHaveText('2026 요구안');
 await expect(win.locator('[data-bg-group="files"] .bg-gist')).toHaveText('1개 · 요구안');
 expect(db.uploads).toHaveLength(1);
 await expect.poll(()=>db.docPatches).toEqual([expect.objectContaining({id:'dn1',organization_id:'oa'})]); // 조직 자료로도 붙음 → 조직 [자료]에 그대로 보임
 await expect.poll(()=>db.folderPosts).toEqual([expect.objectContaining({parent_id:'forg',name:'2026 임금교섭',workspace_id:'w'})]); // 조직 폴더 › 교섭 건 하위 폴더
 await expect.poll(()=>db.patches).toContainEqual(expect.objectContaining({table:'cases',id:'c1',folder_id:'fcase1'}));
 await expect.poll(()=>db.itemPosts).toEqual([expect.objectContaining({document_id:'dn1',folder_id:'fcase1'})]);
 await expect.poll(()=>db.filePosts).toEqual([expect.objectContaining({case_id:'c1',document_id:'dn1',file_kind:'demand',workspace_id:'w'})]);
 // 두 번째 파일(합의서)은 이미 이은 하위 폴더를 다시 쓴다(폴더를 또 만들지 않음).
 await win.locator('[data-bg-file-add="agreement"]').click();
 const chooser2=page.waitForEvent('filechooser');
 await page.locator('#reportAddMenu [data-report-add="device"]').click();
 await (await chooser2).setFiles({name:'잠정 합의서.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 가짜')});
 await expect(win.locator('[data-bg-fk="agreement"] .bg-fa')).toHaveText('잠정 합의서');
 expect(db.folderPosts).toHaveLength(1);
 await expect.poll(()=>db.itemPosts.at(-1)).toEqual(expect.objectContaining({document_id:'dn2',folder_id:'fcase1'}));
 await noOverflow(page);
 expect(await oneLine(page)).toEqual([]);
 const plusRight=await win.locator('[data-bg-file-add="demand"]').evaluate(b=>{const r=b.getBoundingClientRect(),card=b.closest('.bg-body').getBoundingClientRect();return r.right<=card.right+0.5});
 expect(plusRight).toBe(true);
 // [끊기]: 연결 줄만 지운다.
 await win.locator('[data-bg-fk="demand"] [data-bg-file-unlink]').click();
 await expect(win.locator('[data-bg-fk="demand"] [data-wait-empty]')).toHaveText('없음');
 await expect.poll(()=>db.fileDeletes).toEqual(['cfn1']); // 화면의 '없음'은 줄을 지운 뒤 바로 나오고, 서버 삭제 요청은 그 뒤에 닿는다 → 요청이 닿기를 기다린다
 expect(db.deletes).toEqual([]);
 expect(errors).toEqual([]);
});

// VF121d 막는 문제: 한 종류에 파일이 2개 이상일 때 위 파일 [끊기]의 가운데를 누르면 위 파일만 끊긴다
// (공용 row-act의 44px 누르는 면이 붙은 아래 줄 [끊기]에 덮여 아래 파일이 끊기던 것). 마우스 좌표로 실제 누르는 자리를 본다.
for(const width of [412,1280])test(`교섭 건 파일 칸: 한 종류 파일 2개 — 위 [끊기]는 위 파일만, 아래 [끊기]는 아래 파일만 ${width}px`,async({page})=>{
 const {db,errors}=await filesFixture(page,width);
 const c0=db.cases.find(c=>c.id==='c0');
 c0.app_bargaining_case_files.push({id:'cf1',document_id:'d1',file_kind:'agreement',sort_order:1,created_at:'2025-09-22T00:00:00Z',
  app_documents:{id:'d1',title:'2025 부속 합의서',file_name:'2025 부속 합의서.pdf',mime_type:'application/pdf',file_id:'g1',drive_url:'https://drive.google.com/file/d/g1/view',created_at:'2025-09-22T00:00:00Z'}});
 await openOrg(page,'oa');
 await page.locator('#wdBargain [data-bg-case="c0"]').click();
 const win=page.locator('#bgModal');
 await openGroup(win,'files');
 const btns=win.locator('[data-bg-fk="agreement"] [data-bg-file-unlink]');
 await expect(btns).toHaveCount(2);
 // 단추마다 가운데 점에서 잡히는 것이 그 단추 자신이다.
 const hits=await btns.evaluateAll(bs=>bs.map(b=>{const r=b.getBoundingClientRect(),el=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);return el?.closest('[data-bg-file-unlink]')?.dataset.bgFileUnlink||''}));
 const ids=await btns.evaluateAll(bs=>bs.map(b=>b.dataset.bgFileUnlink));
 expect(hits).toEqual(ids);
 const upper=ids[0],box=await btns.first().boundingBox();
 await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
 await expect(win.locator(`[data-bg-file-unlink="${upper}"]`)).toHaveCount(0);
 await expect(btns).toHaveCount(1);
 await expect.poll(()=>db.fileDeletes).toEqual([upper]);
 expect(errors).toEqual([]);
});

// BARGAIN ④(요청 4399번 '단협 만료 6개월 안이면 조직 화면 표시', 설계 3절 경고 ②): 체결된 단협 만료가 오늘~6개월 안이면 조직 목록 줄 끝 작은 글씨와
// 조직 상세 '교섭' 머리 옆 같은 글씨. 쟁의 단계 꼬리표와 같은 그리기에서 그린다(따로 늦게 끼우지 않음). 기능이 꺼지면 표를 읽지 않고 아무것도 없다. 시계 2026-10-06.
for(const width of [412,1280])test(`단협 만료 6개월 안: 조직 목록 줄·상세 '교섭' 머리에 작은 글씨, 먼 만료·다른 구분은 없음 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 db.cases.push({id:'cx',workspace_id:'w',organization_id:'ob',year:2025,kind:'collective',title:'2025 단체교섭',counterpart:'가상공사',status:'concluded',demand_sent_on:null,first_session_on:null,
  broke_off_on:null,strike_right_on:null,tentative_on:'2025-03-10',signed_on:'2025-03-20',valid_from:'2025-04-01',valid_to:'2027-03-31',demand_summary:null,employer_summary:null,agreed_summary:null,
  folder_id:null,deleted_at:null,created_at:'2025-03-01T00:00:00Z',app_bargaining_mandates:[],app_bargaining_ratifications:[]},
  {id:'cy',workspace_id:'w',organization_id:'oa',year:2026,kind:'wage',title:'2026 임금 체결',counterpart:'가상공사',status:'concluded',valid_to:'2026-12-31',deleted_at:null,created_at:'2026-01-01T00:00:00Z',app_bargaining_mandates:[],app_bargaining_ratifications:[]});
 await clickView(page,'team');
 await expect(row(page,'ob').locator('.so-expiry-tag')).toHaveText('단협 만료 3.31');
 await expect(row(page,'oa').locator('.so-expiry-tag')).toHaveCount(0); // 단협은 2027.9.30(6개월 밖), 임협 만료는 보지 않음
 expect(db.expiryReads).toBe(1);
 // 쟁의 단계 꼬리표가 보일 때 만료 글씨도 이미 있다(같은 그리기).
 expect(await row(page,'ob').evaluate(r=>!!r.querySelector('.so-stage-tag')===!!r.querySelector('.so-expiry-tag')||!r.querySelector('.so-stage-tag'))).toBe(true);
 await noOverflow(page);
 await row(page,'ob').click();
 await expect(page.locator('#wdBargain [data-bg-expiry="soon"]')).toHaveText('단협 만료 3.31');
 expect(errors).toEqual([]);
});
test('단협 만료가 지났으면 상세 머리에 만료됨, 목록 줄에는 없음',async({page})=>{
 const {db,errors}=await fixture(page,{width:412});
 db.cases.find(c=>c.id==='c0').valid_to='2026-09-30';
 await openOrg(page,'oa');
 await expect(page.locator('#wdBargain [data-bg-expiry="expired"]')).toHaveText('단협 만료됨');
 await expect(row(page,'oa').locator('.so-expiry-tag')).toHaveCount(0);
 expect(errors).toEqual([]);
});
test('기능이 꺼지면 만료 표를 읽지 않고 목록 줄에 글씨가 없다',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280,features:[]});
 await clickView(page,'team');
 await expect(row(page,'ob')).toBeVisible();await page.waitForTimeout(300);
 await expect(page.locator('#soOrganizationList .so-expiry-tag')).toHaveCount(0);
 expect(db.reads).toBe(0);
 expect(errors).toEqual([]);
});

// BARGAIN ⑥(요청 4399번 '반기 교섭현황 보고 표', 설계 6절): 조직 관리 ⋯ [교섭 현황 표](기능 켠 작업공간만) → 오늘이 든 반기 표 → [표 복사]·[엑셀 받기].
for(const width of [412,1280])test(`교섭 현황 표: ⋯ 메뉴 → 이번 반기 표·앞 해 넘기기·표 복사·엑셀 받기 ${width}px`,async({page,context})=>{
 await context.grantPermissions(['clipboard-read','clipboard-write']);
 const {db,errors}=await fixture(page,{width});
 db.cases.push({id:'cz',workspace_id:'w',organization_id:'ob',year:2026,kind:'collective',title:'2026 단체교섭',counterpart:'가상 나 공사',status:'tentative',demand_sent_on:'2026-02-01',
  first_session_on:null,broke_off_on:null,strike_right_on:null,tentative_on:'2026-05-30',signed_on:null,valid_from:null,valid_to:null,demand_summary:'단협 갱신',employer_summary:null,agreed_summary:'잠정 합의',
  folder_id:null,deleted_at:null,created_at:'2026-02-01T00:00:00Z',app_bargaining_mandates:[],app_bargaining_ratifications:[]});
 await clickView(page,'team');
 await expect(row(page,'oa')).toBeVisible();
 await expect.poll(()=>db.expiryReads||0).toBe(1); // 만료 읽기와 상관없이 메뉴 줄은 기능 목록으로 정해진다(아래 RC5 시험)
 await page.waitForTimeout(100);
 await page.locator('#soTeamMore').click();
 await expect(page.locator('#soTeamMenu [data-so-bargain-report]')).toBeVisible();
 await page.locator('#soTeamMenu [data-so-bargain-report]').click();
 const win=page.locator('#bgReportModal');
 await expect(win).toBeVisible();
 await expect(win.locator('[data-bgr-mode="2"]')).toHaveAttribute('aria-pressed','true'); // 시계 2026-10-06 → 하반기
 await expect(win.locator('[data-bgr-period]')).toHaveText('2026-07-01 ~ 2026-12-31');
 await expect(win.locator('[data-bgr-row]')).toHaveCount(1); // 2026 임금교섭(4.2 시작, 진행 중) — 상반기에 끝난 잠정 단협·개시일 없는 2025 단협은 없음
 await expect(win.locator('[data-bgr-row="c1"] td').first()).toHaveText('가상 가 지부');
 await win.locator('[data-bgr-mode="1"]').click();
 await expect(win.locator('[data-bgr-row]')).toHaveCount(2);
 await expect(win.locator('[data-bgr-row="cz"] td').nth(8)).toHaveText('2026.5.30(잠정)');
 await win.locator('[data-bgr-year="-1"]').click();
 await expect(win.locator('[data-bgr-period]')).toHaveText('2025-01-01 ~ 2025-06-30');
 await expect(win.locator('[data-bgr-row]')).toHaveCount(0);
 await win.locator('[data-bgr-year="1"]').click();
 await win.locator('[data-bgr-copy]').click();
 await expect.poll(()=>page.evaluate(()=>navigator.clipboard.readText())).toContain('조직명\t교섭 구분');
 expect(await page.evaluate(()=>navigator.clipboard.readText())).toContain('가상 나 지부\t단협\t가상 나 공사');
 const dl=page.waitForEvent('download');
 await win.locator('[data-bgr-xlsx]').click();
 const file=await dl;
 expect(file.suggestedFilename()).toBe('교섭 현황 2026 상반기.xlsx'); // (로컬 Playwright 1.63 Chromium은 한글 받기 이름을 'download'로 줌 — CI 판에서 확인)
 const bytes=await (await import('node:fs/promises')).readFile(await file.path());
 expect([...bytes.subarray(0,2)]).toEqual([0x50,0x4b]);
 await noOverflow(page);
 await win.locator('[data-bgr-close]').click();
 await expect(win).toBeHidden();
 expect(errors).toEqual([]);
});
// FIXD(점검표 RC5): 교섭 표 읽기가 늦어도 화면이 뜨자마자 연 ⋯ 메뉴에 [교섭 현황 표]가 이미 있다(메뉴 구성은 기능 목록 하나로 — 열 때 바뀌지 않음).
test('교섭 표 읽기가 늦어도 화면이 뜨자마자 연 ⋯ 메뉴 구성이 처음부터 같다',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280,holdExpiry:true});
 db.cases.push({id:'cx',workspace_id:'w',organization_id:'ob',year:2025,kind:'collective',title:'2025 단체교섭',counterpart:'가상공사',status:'concluded',valid_to:'2027-03-31',deleted_at:null,created_at:'2025-03-01T00:00:00Z',app_bargaining_mandates:[],app_bargaining_ratifications:[]});
 await clickView(page,'team');
 await expect(row(page,'oa')).toBeVisible();
 await page.locator('#soTeamMore').click();
 const menu=page.locator('#soTeamMenu');
 await expect(menu).toBeVisible();
 await expect(menu.locator('[data-so-bargain-report]')).toBeVisible();
 // 휴지통 줄의 수는 답이 온 뒤 채운다(CC149, tap-instant.spec.mjs — 메뉴를 그 답까지 붙들지 않음). 여기서는 줄 구성만 본다.
 const names=async()=>(await menu.locator('button').allTextContents()).map(x=>x.replace(/^휴지통 \d+$/,'휴지통'));
 const first=await names();
 expect(db.expiryReads||0).toBeLessThanOrEqual(1); // 만료 읽기는 아직 끝나지 않음(붙잡힘)
 await page.keyboard.press('Escape');await expect(menu).toBeHidden();
 db.releaseExpiry();
 await expect(row(page,'ob').locator('.so-expiry-tag')).toHaveText('단협 만료 3.31');
 await page.locator('#soTeamMore').click();
 await expect(menu).toBeVisible();
 expect(await names()).toEqual(first);
 expect(errors).toEqual([]);
});
test('기능이 꺼진 작업공간은 조직 관리 ⋯에 [교섭 현황 표]가 없다',async({page})=>{
 const {db,errors}=await fixture(page,{width:1280,features:[]});
 await clickView(page,'team');
 await expect(row(page,'oa')).toBeVisible();await page.waitForTimeout(300);
 await page.locator('#soTeamMore').click();
 await expect(page.locator('#soTeamMenu')).toBeVisible();
 await expect(page.locator('#soTeamMenu [data-so-bargain-report]')).toHaveCount(0);
 expect(db.reads).toBe(0);
 expect(errors).toEqual([]);
});
// 요청 #4399(남은 지적): 교섭 건 ⋯ 메뉴(조직 상세 줄 ⋯·교섭 건 창 ⋯)의 글자·줄 높이가 공용 ⋯ 메뉴 기준(.basket-link-menu = --kptu-text-meta·--kptu-touch-target)과 같다.
// 창(.modal) 안에서 공용 줄 글자 버튼(button.row-act 11px·높이 자동 ≈15px)에 덮여 작아지던 것을 막는다.
const menuLook=(page,sel)=>page.evaluate(s=>{
 const cs=getComputedStyle(document.documentElement);
 const probe=document.createElement('div');probe.style.cssText='position:absolute;visibility:hidden';document.body.appendChild(probe);
 probe.style.height=cs.getPropertyValue('--kptu-touch-target').trim()||'44px';probe.style.fontSize=cs.getPropertyValue('--kptu-text-meta').trim();
 const want={h:probe.getBoundingClientRect().height,f:getComputedStyle(probe).fontSize};probe.remove();
 return {want,got:[...document.querySelectorAll(s+' [data-bg-act]')].map(b=>({f:getComputedStyle(b).fontSize,h:Math.round(b.getBoundingClientRect().height)}))};
},sel);
for(const width of [412,1280])test(`교섭 건 ⋯ 메뉴 글자·줄 높이가 공용 ⋯ 메뉴와 같다(줄 ⋯·창 ⋯) ${width}px`,async({page})=>{
 const {errors}=await fixture(page,{width});
 await openOrg(page,'oa');
 const sec=page.locator('#wdBargain');
 await expect(sec.locator('[data-bg-case="c1"]')).toBeVisible();
 await sec.locator('[data-bg-case="c1"] [data-bg-menu]').click();
 await expect(page.locator('#bgRowMenu')).toBeVisible();
 let look=await menuLook(page,'#bgRowMenu');
 expect(look.got).toHaveLength(2);
 for(const g of look.got){expect(g.f).toBe(look.want.f);expect(g.h).toBe(Math.round(look.want.h))}
 await page.keyboard.press('Escape');await expect(page.locator('#bgRowMenu')).toBeHidden();
 await sec.locator('[data-bg-case="c1"]').click();
 await expect(page.locator('#bgModal')).toBeVisible();
 await page.locator('#bgModal [data-bg-win-menu]').click();
 await expect(page.locator('#bgRowMenu')).toBeVisible();
 look=await menuLook(page,'#bgRowMenu');
 expect(look.got).toHaveLength(2);
 for(const g of look.got){expect(g.f).toBe(look.want.f);expect(g.h).toBe(Math.round(look.want.h))}
 expect(errors).toEqual([]);
});

// 위임장: 노조(본조)는 칸 자체가 없고(안내문도 없음) 지부는 그대로. 저장된 위임장·그 날짜 경고는 노조 화면에서 안 보일 뿐 자료는 남는다.
for(const width of [412,1280])test(`위임장 칸: 노조(A노조)는 없고 지부(가상지부)는 있다 ${width}px`,async({page})=>{
 const {db,errors}=await fixture(page,{width});
 await openOrg(page,'oc');
 const sec=page.locator('#wdBargain');
 await expect(sec.locator('[data-bg-case]')).toHaveCount(1);
 await expect(sec.locator('.bg-row-warn')).toHaveCount(0);
 await sec.locator('[data-bg-case]').click();
 const win=page.locator('#bgModal');
 await expect(win).toBeVisible();
 await expect(win.locator('[data-bg-group="rounds"]')).toHaveCount(1);
 await expect(win.locator('[data-bg-group="mandates"]')).toHaveCount(0);
 await expect(win.locator('[data-bg-mand-kind]')).toHaveCount(0);
 await expect(win.locator('[data-bg-warn]')).toHaveCount(0);
 await openGroup(win,'files');
 await expect(win.locator('[data-bg-fk]')).toHaveCount(5);
 await expect(win.locator('[data-bg-fk="negotiate_mandate"],[data-bg-fk="conclude_mandate"]')).toHaveCount(0);
 await expect(win).not.toContainText('위임장');
 await noOverflow(page);
 expect(db.cases.find(c=>c.id==='cu').app_bargaining_mandates).toHaveLength(1);
 expect(db.deletes).toEqual([]);
 expect(errors).toEqual([]);
});
for(const width of [412,1280])test(`위임장 칸: 지부(가상지부)는 위임장 칸·파일 줄 7개가 그대로 있다 ${width}px`,async({page})=>{
 const {errors}=await fixture(page,{width});
 await openOrg(page,'oa');
 await page.locator('#wdBargain [data-bg-case]').first().click();
 const win=page.locator('#bgModal');
 await expect(win).toBeVisible();
 await expect(win.locator('[data-bg-group="mandates"]')).toHaveCount(1);
 await openGroup(win,'mandates');
 await expect(win.locator('[data-bg-mand-kind]')).toHaveCount(2);
 await openGroup(win,'files');
 await expect(win.locator('[data-bg-fk]')).toHaveCount(7);
 expect(errors).toEqual([]);
});
// DANGER125 · RC1-06: 교섭 건 ⋯ 메뉴 [삭제]는 경고색, 위 구분선은 직각 모서리 가는 선(공용 메뉴와 같은 모양). 밝은·어두운 모드, 폰·PC.
for(const width of [412,1280])for(const scheme of ['light','dark'])test(`교섭 건 ⋯ 메뉴 [삭제]는 경고색이고 구분선은 직각이다 ${width}px ${scheme}`,async({page})=>{
 await page.emulateMedia({colorScheme:scheme});
 const {errors}=await fixture(page,{width});
 await openOrg(page,'oa');
 await page.locator('#wdBargain [data-bg-case="c1"] [data-bg-menu]').click();
 await expect(page.locator('#bgRowMenu')).toBeVisible();
 const r=await page.locator('#bgRowMenu').evaluate(box=>{
  const probe=document.createElement('span');probe.style.color='var(--kptu-danger)';box.appendChild(probe);const danger=getComputedStyle(probe).color;probe.remove();
  const b=box.querySelector('[data-bg-act="trash"]'),s=getComputedStyle(b),o=getComputedStyle(box.querySelector('[data-bg-act="open"]'));
  return {danger,color:s.color,openColor:o.color,top:parseFloat(getComputedStyle(b,'::before').borderTopWidth),shadow:s.boxShadow};
 });
 expect(r.color,'[삭제] 글자색 = 경고색').toBe(r.danger);
 expect(r.openColor,'[열기]는 일반 글자색').not.toBe(r.danger);
 expect(r.top,'위 구분선은 테두리 한 줄').toBeGreaterThan(0);
 expect(r.shadow,'구분선을 안쪽 그림자로 그리지 않는다').toBe('none');
 expect(errors).toEqual([]);
});
