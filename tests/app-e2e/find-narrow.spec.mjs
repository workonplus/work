// 찾기 바로잡기(사용 점검 2026-12-28 1·6·10·12번). 폰 412 · PC 1280. 서버는 흉내, 글·이름은 모두 지어낸 것.
// ① 노트 [폴더]·[목록]·[태그]와 '잊지 말기' 첫 화면: 낱말이 있으면 보이는 모든 칸이 맞는 것만(폴더·개수·기억할 것 칸까지), 지우면 처음 그대로.
// ② 전체 검색: 날짜면 그날 일정·할 일·일기·기록이, 사람 이름이면 그 사람이 맨 위.
// ③ 노트에서 쓴 낱말은 보드로 따라가지 않고, 글자가 있으면 지우기(×)가 커서가 없어도 보인다.
// ④ 결과 미리보기에 ###·|·** 가 없다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {screenFind,screenFindLocator} from './helpers/screen-find.mjs';
import {noteViewOpen} from './helpers/note-view.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const A='a0000000-0000-4000-8000-000000000001',A1='a0000000-0000-4000-8000-000000000002',B='a0000000-0000-4000-8000-000000000003';
const N=n=>`b0000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const FOLDERS=[{id:A,parent_id:null,name:'가상 업무',sort_order:0},{id:A1,parent_id:A,name:'가상 지역',sort_order:0},{id:B,parent_id:null,name:'가상 취미',sort_order:1}].map(f=>({...f,created_at:'2026-10-01T00:00:00Z'}));
const DOC=lines=>({v:'ed1',doc:{type:'doc',content:lines.map(t=>({type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text:t}]}))}});
const note=(n,title,folder,over={})=>({id:N(n),workspace_id:'w',kind:'note',title,raw_text:'',attachments:[],tags:[],occurred_at:'2026-10-05T01:00:00Z',created_at:'2026-10-01T00:00:00Z',updated_at:`2026-10-0${n}T00:00:00Z`,archived_at:null,ai_export_allowed:true,
  metadata:folder?{folder_id:folder,folder:FOLDERS.find(f=>f.id===folder).name}:{},...over});
const list=(n,title,key,lines)=>note(n,title,null,{raw_text:lines.join('\n'),doc:DOC(lines),metadata:{[key]:true}});
const NOTES=()=>[note(1,'바다마을 방문 정리',A1,{raw_text:'바다마을 둘러보기',tags:['답사']}),note(2,'회의 준비',A,{raw_text:'다음 회의',tags:['회의']}),note(3,'바다마을 사진',null),note(4,'등산 기록',B,{raw_text:'능선',tags:['산']})];
const REMIND=()=>[list(5,'업무 노트','work_list',['☐ 견적 받기','☐ 서류 도장','☐ 자료 보내기','☐ 바다마을 전화','☐ 보고서 돌리기']),list(6,'잊지 말기','family_list',['☐ 우유 사기'])];
const UPDATES=()=>[{...note(7,null,null),kind:'basket',raw_text:'지어낸 업데이트 하나'}];
const search=(kind,id,title,over={})=>({kind,source:kind,id,title,matched_in:'title',snippet:null,occurred_at:'2026-10-01T00:00:00+00:00',day:null,state:null,project_id:null,project_name:null,organization_id:null,organization_name:null,...over});

async function open(page,width,{rows=[],found=[],more=async()=>{}}={}){
  await page.setViewportSize({width,height:860});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const get=(path,answer)=>page.route(u=>u.origin===SB&&u.pathname===path,r=>r.fulfill({json:answer(new URL(r.request().url()).searchParams,r.request())}));
  await openHome(page,{beforeLoad:async()=>{
    await get('/rest/v1/app_note_folders',()=>FOLDERS);
    for(const t of ['app_record_links','app_note_comments','app_journal_memorable','app_todo_candidates'])await get('/rest/v1/'+t,()=>[]);
    await page.route(u=>u.origin===SB&&u.pathname==='/functions/v1/ai-assist',r=>r.fulfill({json:{words:[],from:'',to:''}}));
    await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
      const q=new URL(r.request().url()).searchParams,is=(k,v)=>!q.get(k)||q.get(k)==='eq.'+v;
      if(r.request().method()!=='GET')return r.fulfill({json:[]});
      const out=rows.filter(x=>is('kind',x.kind)&&is('id',x.id)&&(!q.get('journal_day')||x.journal_day&&q.getAll('journal_day').every(v=>v==='eq.'+x.journal_day||/^(gte|lte|lt)\./.test(v)))
        &&['family_list','work_list'].every(k=>!q.get(`metadata->>${k}`)||x.metadata[k]===true));
      return r.fulfill({json:q.get('limit')?out.slice(0,Number(q.get('limit'))):out});
    });
    await get('/rest/v1/rpc/app_search_records',(q,req)=>{const b=req.postDataJSON(),kinds=b.p_kind?[b.p_kind]:['update','note','work','document','meeting','project','organization','milestone','reading'];
      return {words:String(b.p_query).split(/\s+/).filter(Boolean),groups:kinds.map(kind=>{const items=found.filter(x=>x.kind===kind);return {kind,total:items.length,capped:false,offset:0,items}})}});
    await more(get);
  }});
  return errors;
}
const shot=(page,name)=>page.screenshot({path:test.info().outputPath(name+'.png')});
const fits=page=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

for(const width of [1280,412]){
  test(`노트 ${width}: 낱말이 있으면 폴더·개수·목록·태그가 모두 맞는 것만, 지우면 그대로`,async({page})=>{
    const errors=await open(page,width,{rows:NOTES()});
    await chooseBasketKind(page,'note');await noteViewOpen(page,'folder');
    const wide=width>760,tree=page.locator('[data-nx-tree]'),rows=page.locator('#noteRows [data-note-row]');
    const names=()=>tree.locator('.nx-folder .ft-name').allTextContents();
    if(wide)await expect.poll(names).toEqual(['가상 업무','가상 취미']);
    const find=await screenFind(page);await find.fill('바다마을');
    await expect(rows).toHaveCount(2);
    if(wide){
      // 맞는 노트가 있는 폴더만 펼친 채, 개수는 맞는 수. '최근'·휴지통·[+ 새 폴더]는 없다.
      await expect.poll(names).toEqual(['가상 업무','가상 지역']);
      await expect(tree.locator('.nx-folder .ft-num')).toHaveText(['1','1']);
      await expect(tree.locator('[data-nx-outside] .ft-num')).toHaveText('1');
      await expect(tree.locator('[data-note-row]')).toHaveText([/바다마을 방문 정리/]);
      await expect(tree.locator('[data-nx-recent-item],[data-nx-trash-item],[data-nx-new-top]')).toHaveCount(0);
      await shot(page,'notes-folder-find');
      // 폴더 이름 = 오른쪽을 그 폴더의 맞는 노트만, 다시 누르면 전부. 꺾쇠 = 접기.
      await tree.locator(`[data-nx-open="${A1}"]`).click();
      await expect(rows).toHaveText([/바다마을 방문 정리/]);
      await tree.locator(`[data-nx-open="${A1}"]`).press('Enter');
      await expect(rows).toHaveCount(2);
      await tree.locator(`[data-nx-tog="${A}"]`).click();
      await expect.poll(names).toEqual(['가상 업무']);
      await find.fill('없는낱말입니다');
      await expect(tree).toHaveText('');await expect(rows).toHaveCount(0);await expect(page.locator('#basketView').getByText('맞는 노트 없음')).toHaveCount(1);
      await find.fill('바다마을');
      await expect.poll(names).toEqual(['가상 업무','가상 지역']); // 낱말이 바뀌면 접은 것도 처음으로
    }else await shot(page,'notes-folder-find');
    // [목록]: 줄과 '노트 N'이 모두 맞는 것만.
    await noteViewOpen(page,'list');
    await expect(rows).toHaveCount(2);
    await expect(page.locator('#appView')).not.toContainText(/노트 4(?!\d)/);
    await shot(page,'notes-list-find');
    // [태그]: 맞는 노트의 태그만.
    await noteViewOpen(page,'tag');
    await expect(page.locator('[data-nt-tag]')).toHaveText([/#답사/]);
    await expect(rows).toHaveCount(1);
    await shot(page,'notes-tag-find');
    await noteViewOpen(page,'folder');
    await (await screenFind(page)).fill('');
    if(wide){await expect.poll(names).toEqual(['가상 업무','가상 취미']);await expect(tree.locator('[data-nx-recent-item]')).toHaveCount(1);}
    expect(await fits(page)).toBe(true);expect(errors).toEqual([]);
  });

  test(`노트 ${width}: 쓴 낱말은 보드로 따라가지 않는다 · 글자가 있으면 지우기가 늘 보인다`,async({page})=>{
    const errors=await open(page,width,{rows:NOTES()});
    await chooseBasketKind(page,'note');await noteViewOpen(page,'folder');
    const find=await screenFind(page);await find.fill('바다마을');
    await find.blur();await page.mouse.move(2,400);
    // 지우기(×)는 커서도 마우스도 없을 때 눌린다(브라우저 기본은 그때 숨김).
    expect(await find.evaluate(el=>getComputedStyle(el,'::-webkit-search-cancel-button').opacity)).toBe('1');
    await noteViewOpen(page,'list');await expect(screenFindLocator(page)).toHaveValue('바다마을'); // 폴더·목록·태그 사이는 이어진다
    await noteViewOpen(page,'board');
    await expect(screenFindLocator(page)).toHaveValue('');
    await expect(page.locator('#basketView')).not.toContainText('맞는 상자가 없어요');
    await shot(page,'board-after-find');
    await noteViewOpen(page,'folder');
    await expect(screenFindLocator(page)).toHaveValue('');
    expect(errors).toEqual([]);
  });

  test(`잊지 말기 ${width}: 기억할 것 칸도 맞는 줄만, '없음'은 아무 데도 없을 때만`,async({page})=>{
    const errors=await open(page,width,{rows:[...REMIND(),...UPDATES()]});
    await page.evaluate(()=>window.KPTURouter.go('basket'));
    const work=page.locator('#basketView [data-work-remind]'),fam=page.locator('#basketView [data-fam-remind]'),empty=page.locator('[data-forget-empty]');
    await expect(work.locator('.fam-remind-text')).toHaveCount(3);await expect(fam.locator('.fam-remind-text')).toHaveCount(1);
    const before=await work.locator('.fam-remind-text').allTextContents();
    const find=await screenFind(page);await find.fill('바다마을');
    // 오늘 뽑힌 3줄이 아니라 그 노트에서 맞는 줄. 맞는 줄이 없는 칸은 칸째 없다.
    await expect(work.locator('.fam-remind-text')).toHaveText(['☐ 바다마을 전화']);
    await expect(work.locator('[data-fam-other]')).toHaveCount(0);
    await expect(fam).toBeHidden();await expect(empty).toHaveCount(0);
    await expect(page.locator('#basketView')).not.toContainText('지어낸 업데이트');
    await shot(page,'forget-find');
    await find.fill('없는낱말입니다');
    await expect(work).toBeHidden();await expect(empty).toHaveCount(1);
    await find.fill('');
    await expect(work.locator('.fam-remind-text')).toHaveText(before);await expect(fam).toBeVisible();
    expect(await fits(page)).toBe(true);expect(errors).toEqual([]);
  });

  const all=async(page,text)=>{
    if(width>760){const top=page.locator('#gsTopInput');await top.click();await top.fill(text);return page.locator('#gsPanel');}
    await page.evaluate(()=>window.KPTURouter.go('home'));await page.locator('#homeView [data-journal-find]').click(); // 늘 홈 돋보기에서 시작
    await page.locator('#gsHeadInput').fill(text);return page.locator('#searchView .gs-view-body');
  };
  test(`전체 검색 ${width}: 날짜면 그날 일정·할 일·일기·기록이 맨 위, 누르면 그 원본`,async({page})=>{
    const day='2026-10-06',diary={...note(8,null,null),kind:'diary',journal_day:day,raw_text:'비밀스러운 하루 글',updated_at:'2026-10-06T00:00:00Z'};
    const errors=await open(page,width,{rows:[diary],found:[search('note',N(1),'10월 6일 낱말이 든 노트')],
      more:get=>get('/rest/v1/app_meetings',()=>[{id:'m1',title:'가상 회의',meeting_at:`${day}T14:00:00+09:00`,transcript_text:'가상 결과'}])});
    for(const text of ['10월 6일','10/6','10.6','오늘']){
      const box=await all(page,text),first=box.locator('[data-gs-group]').first();
      await expect(first).toHaveAttribute('data-gs-group','day');
      await expect(first.locator('.gs-band-name')).toHaveText('2026년 10월 6일 (화)');
      const metas=first.locator('.gs-row');
      await expect(metas.filter({hasText:'오전 일정'})).toHaveCount(1);
      await expect(metas.filter({hasText:'오늘 항목'})).toHaveCount(1);
      await expect(metas.filter({hasText:'가상 회의'})).toHaveCount(1);
      await expect(metas.filter({hasText:/^일기$/})).toHaveCount(1);
      await expect(box).not.toContainText('비밀스러운'); // 일기 글은 싣지 않는다
      const order=await metas.allTextContents(),at=t=>order.findIndex(x=>x.includes(t));
      expect(at('오전 일정')).toBeLessThan(at('오늘 항목'));expect(at('오늘 항목')).toBeLessThan(at('일기'));expect(at('일기')).toBeLessThan(at('가상 회의'));
      await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1); // 낱말 결과는 그 아래 그대로
    }
    await shot(page,'search-day');
    const box=await all(page,'10월 6일');
    await box.locator('[data-gs-group="day"] .gs-row').filter({hasText:'오늘 항목'}).click();
    await expect(page.locator('#tasksView')).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`찾기 ${width}: 이어 치는 동안 글자마다 서버에 묻지 않고, 목록도 멈춘 뒤 한 번만 그린다`,async({page})=>{
    const errors=await open(page,width,{rows:NOTES(),found:[search('note',N(1),'바다마을 노트')],more:async get=>{for(const t of ['app_org_key_people','app_suborganizations'])await get('/rest/v1/'+t,()=>[])}});
    const asked=[];page.on('request',r=>{const u=new URL(r.url());if(u.origin===SB)asked.push(u.pathname+(u.pathname.endsWith('/app_search_records')&&r.postDataJSON()?.p_kind==='telegram'?'#telegram':''))});
    const count=t=>asked.filter(p=>p.endsWith(t)).length,box=await all(page,'');
    // 글자 사이를 두지 않고 이어 친다(시험 기계가 느려도 '빨리 치기'가 되게 화면 안에서 한 번에).
    const type=input=>input.evaluate((el,words)=>{for(const w of words){el.value=w;el.dispatchEvent(new Event('input',{bubbles:true}))}},['바다','바다마','바다마을']);
    await type(page.locator(width>760?'#gsTopInput':'#gsHeadInput'));
    await expect(box.locator('[data-gs-group="note"] .gs-row')).toHaveCount(1);
    expect(count('app_search_records')).toBe(1);await expect.poll(()=>count('#telegram')).toBe(1);expect(count('app_org_key_people')).toBe(1);
    await page.keyboard.press('Escape');
    await chooseBasketKind(page,'note');await noteViewOpen(page,'folder');
    const rows=page.locator('#noteRows [data-note-row]');await expect(page.locator('#noteRows > *').first()).toBeVisible();
    const find=await screenFind(page);
    await page.evaluate(()=>{window.__draws=0;new MutationObserver(()=>{window.__draws++}).observe(document.querySelector('#noteRows'),{childList:true})});
    asked.length=0;await type(find);
    await expect(rows).toHaveCount(2);
    expect(await page.evaluate(()=>window.__draws)).toBe(1);
    expect(asked.filter(p=>/app_notes|app_note_|app_search|app_org_|ai-assist/.test(p))).toEqual([]); // 찾기와 상관없는 화면 시작 뒤 읽기는 보지 않는다
    expect(errors).toEqual([]);
  });

  test(`전체 검색 ${width}: 사람 이름이면 그 사람이 맨 위(조직과 함께), 아래는 종류별 · 미리보기에 기호 없음`,async({page})=>{
    const errors=await open(page,width,{found:[search('update',N(2),'### 가온누리 통화',{source:'note'}),search('note',N(1),'가상 노트',{matched_in:'body',snippet:'…### 결과 | 항목 | 내용 | |---|---| | 담당 | **가온누리** ||| 끝'})],
      more:async get=>{
        await get('/rest/v1/app_org_key_people',()=>[{id:'k1',organization_id:'o',workspace_id:'w',name:'가온누리',match_names:['가온']},{id:'k2',organization_id:'o',workspace_id:'w',name:'다른이',match_names:[]}]);
        await get('/rest/v1/app_tg_contacts',()=>[]);
        await get('/rest/v1/app_suborganizations',()=>[{id:'o',workspace_id:'w',name:'가상 지부',active:true}]);
      }});
    const box=await all(page,'가온누리'),groups=box.locator('[data-gs-group]');
    await expect(groups.first()).toHaveAttribute('data-gs-group','people');
    await expect(groups.first().locator('.gs-row')).toHaveCount(1);
    await expect(groups.first().locator('.gs-row-title')).toHaveText('가온누리');
    await expect(groups.first().locator('.gs-row-meta')).toHaveText('주요 인물 · 가상 지부');
    expect(await groups.evaluateAll(xs=>xs.map(x=>x.dataset.gsGroup))).toEqual(['people','update','note']);
    await expect(box.locator('[data-gs-group="update"] .gs-row-title')).toHaveText('가온누리 통화');
    await expect(box.locator('[data-gs-group="note"] .gs-row-snippet')).toHaveText('… 결과 · 항목 · 내용 · 담당 · 가온누리 · 끝');
    await shot(page,'search-person');
    await groups.first().locator('.gs-row').click();
    await expect(page.locator('#wdModal [data-okp-pick="k1"]')).toHaveAttribute('aria-pressed','true');
    await expect(page.locator('#wdModal [data-okp-pick="k1"]')).toBeInViewport();
    expect(errors).toEqual([]);
  });
}
