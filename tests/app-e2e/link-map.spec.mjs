// LINK-서로연결 3단계(요청 #4325, 설계 highlight-note-link.md 5-3·17절): 연결 지도 — 둘레·전체, 상자 누르기·뒤로, 목록으로 보기, 겹침·넘침 없음.
// 서버는 모두 가상(helpers/record-links-fixture.mjs). 이름은 지어낸 것.
import {test,expect} from '@playwright/test';
import {asUser} from './helpers/session-login.mjs';
import {linkFixture,openNotes,openNote,onNote,linksOf,U,N1,N2,R1,UP,D1,O} from './helpers/record-links-fixture.mjs';

const LONG='가상 간담회에서 나온 이야기를 길게 옮겨 적은 제목이라 상자 안에 다 들어가지 않는 글';
const n=(type,ref,title,d,col,over={})=>({type,ref,title,d,col,n:1,...over});
const RING={nodes:[n('note',N1,'가상 첫 노트',0,2),n('org_record',UP,LONG,1,3),n('meeting',R1,'가상 교섭 회의',1,4),n('organization',O,'가상지부',1,3),n('note',N2,'가상 둘째 노트',2,2),n('document',D1,'가상 초안 파일',2,5)],edges:[[0,1],[0,2],[0,3],[1,4],[2,5]],more:{}};
const many=(type,col,k,d)=>Array.from({length:k},(_,i)=>n(type,U(k,900+i),`${LONG} ${i}`,d,col));
const FULL={nodes:[RING.nodes[0],...many('note',2,8,1),...many('reading',5,8,2).map((x,i)=>({...x,ref:U(6,700+i)}))],edges:[...Array.from({length:8},(_,i)=>[0,i+1]),...Array.from({length:8},(_,i)=>[i+1,i+9])],more:{}};
const ALL={nodes:[RING.nodes[0],...many('note',2,6,1),...RING.nodes.slice(1,4),RING.nodes[5],...many('memo',1,7,2).map((x,i)=>({...x,ref:U(6,800+i),home_type:'meeting',home_ref:R1}))],edges:[[0,1],[0,7],[0,8],[8,10],[1,12]],more:{2:25,1:4}};
const seed=(over={})=>({ties:[{a:['note',N1],b:['org_record',UP]}],map:(t,r,all)=>all?ALL:RING,...over});
const record=page=>page.locator('#kptuRecordSheet');
const map=page=>record(page).locator('[data-lm-map]');
const box=(page,key)=>map(page).locator(`[data-lm-key="${key}"]`);
const open=async page=>{await linksOf(page).locator('[data-link-map]').click();await expect(map(page)).toBeVisible();};
// 상자끼리 겹치지 않고 창 밖으로 나가지 않는다.
async function tidy(page,width){
  const list=await map(page).locator('.lm-cell').evaluateAll(els=>els.map(e=>{const r=e.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom];}));
  for(const r of list){expect(r[0]).toBeGreaterThanOrEqual(0);expect(r[1]).toBeLessThanOrEqual(width);}
  for(let i=0;i<list.length;i++)for(let j=0;j<i;j++){const a=list[i],b=list[j];expect(a[0]<b[1]-0.5&&b[0]<a[1]-0.5&&a[2]<b[3]-0.5&&b[2]<a[3]-0.5,`${i}·${j} 겹침`).toBe(false);}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)).toBe(false);
  return list.length;
}

for(const width of [1280,412,360,344]){
  test(`연결 지도: 둘레가 먼저, 전체로 바꿔도 화면이 쌓이지 않음, 상자끼리 안 겹침 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,seed({map:(t,r,all)=>all?ALL:FULL}));
    await openNotes(page);await openNote(page,N1);
    // 머리 줄 단추 다섯이 한 줄에 서로 겹치지 않는다.
    await expect(linksOf(page).locator('[data-link-map]')).toBeVisible();
    const head=await linksOf(page).locator('.link-head > button:visible').evaluateAll(list=>list.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,Math.round(r.top),b.scrollWidth-b.clientWidth];}));
    expect(head).toHaveLength(5);expect(new Set(head.map(r=>r[2])).size).toBe(1);
    head.forEach((r,i)=>{expect(r[3]).toBeLessThanOrEqual(1);if(i)expect(r[0]).toBeGreaterThanOrEqual(head[i-1][1]-0.5);expect(r[1]).toBeLessThanOrEqual(width);});
    await open(page);
    await expect(record(page).locator('[data-record-sheet-title]')).toHaveText('연결 지도');
    await expect(map(page)).toHaveAttribute('data-lm-map','ring');
    expect(await tidy(page,width)).toBe(17);await expect(map(page).locator('svg path')).toHaveCount(16);
    await expect(box(page,'note:'+N1)).toHaveAttribute('aria-current','true');
    const all=record(page).locator('[data-lm-mode="all"]');
    await all.click();await expect(map(page)).toHaveAttribute('data-lm-map','all');await expect(all).toHaveAttribute('aria-pressed','true');await expect(all).toBeFocused();
    expect(await tidy(page,width)).toBe(ALL.nodes.length+2);
    await expect(map(page).locator('.lm-more')).toHaveText(['+4','+25']);
    await record(page).locator('[data-lm-mode="ring"]').click();await expect(map(page)).toHaveAttribute('data-lm-map','ring');
    expect(db.mapAsks).toEqual([false,true]); // 바꿨다 돌아와도 다시 받지 않는다
    await page.goBack();await expect(record(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });
}

// 이 기계의 글꼴 폭에서는 머리 줄 단추 다섯이 칸 안에 한 줄로 들어간다(시험 기계마다 글꼴 폭이 다르고, CI 글꼴은 폰보다 넓다). 거기서 더 넓어져도(+10%·+40%)
// 두 줄로 접히거나 이름이 잘리지 않고, 화면이 아니라 이 줄만 옆으로 민다.
for(const width of [344,360,412]){
  test(`연결 머리 줄: 칸 안에 한 줄, 글꼴이 더 넓어도 화면이 밀리지 않음 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,seed());
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-map]')).toBeVisible();
    const measure=()=>linksOf(page).locator('.link-head > button:visible').evaluateAll(list=>list.map(b=>{const r=b.getBoundingClientRect();return [r.left,r.right,Math.round(r.top),b.scrollWidth-b.clientWidth];}));
    const sideways=()=>page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);
    const head=await measure(),edge=await linksOf(page).evaluate(e=>e.getBoundingClientRect().right);
    expect(head).toHaveLength(5);expect(new Set(head.map(r=>r[2])).size).toBe(1);
    head.forEach((r,i)=>{expect(r[3]).toBeLessThanOrEqual(1);if(i)expect(r[0]).toBeGreaterThanOrEqual(head[i-1][1]-0.5);expect(r[1]).toBeLessThanOrEqual(edge+0.5);});
    expect(await sideways()).toBe(false);
    for(const em of [.1,.4]){
      await page.addStyleTag({content:`.link-head button{letter-spacing:${em}em}`});
      const wide=await measure();expect(new Set(wide.map(r=>r[2])).size).toBe(1);wide.forEach(r=>expect(r[3]).toBeLessThanOrEqual(1));
      expect(await sideways()).toBe(false);
    }
    expect(errors).toEqual([]);
  });
}

for(const width of [1280,412]){
  test(`연결 지도: 상자를 누르면 그 기록, 뒤로 한 번이면 같은 보기의 지도 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,seed({map:(t,r,all)=>all?{...RING,nodes:RING.nodes}:RING}));
    await openNotes(page);await openNote(page,N1);await open(page);
    await expect(box(page,'org_record:'+UP)).toHaveAttribute('title',LONG);
    await box(page,'note:'+N2).click();await onNote(page,'가상 둘째 노트');await expect(record(page)).toBeHidden();
    await page.goBack();await onNote(page,'가상 첫 노트');await expect(map(page)).toHaveAttribute('data-lm-map','ring');
    await record(page).locator('[data-lm-mode="all"]').click();
    await box(page,'org_record:'+UP).click(); // 같은 기록 창 위에 한 겹
    await expect(record(page).locator('[data-record-sheet-title]')).toHaveText('기록');
    await page.goBack();await expect(map(page)).toHaveAttribute('data-lm-map','all');
    // 목록으로 보기 = 연결 모아 보기, 뒤로 = 지도, 또 뒤로 = 노트.
    await record(page).locator('.lm-list').click();
    await expect(record(page).locator('[data-record-sheet-title]')).toHaveText('연결 모아 보기');
    await expect(record(page).locator('[data-record-sheet-gather] .link-row')).not.toHaveCount(0);
    await page.goBack();await expect(map(page)).toHaveAttribute('data-lm-map','all');
    await page.goBack();await expect(record(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    // 가운데 상자 = 지도를 연 기록으로.
    await open(page);await box(page,'note:'+N1).click();await expect(record(page)).toBeHidden();await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });

  test(`연결 지도: 조직 상자는 그 조직 화면, 뒤로 한 번이면 지도 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,seed());
    await openNotes(page);await openNote(page,N1);await open(page);
    await box(page,'organization:'+O).click();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('team');
    await expect(record(page)).toBeHidden();
    await page.goBack();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    await expect(map(page)).toBeVisible();
    expect(errors).toEqual([]);
  });

  // 조직 상세는 늦게 받는 파일을 기다린 뒤에 뜬다. 그 전에 뒤로 가면 늦게 온 조직 창이 돌아온 노트·지도를 덮지 않는다(느린 기기에서 지도가 안 보이던 고장).
  test(`연결 지도: 조직 화면이 다 뜨기 전에 뒤로 가도 지도가 보이고 조직 창이 따라오지 않는다 (${width})`,async({page})=>{
    let release;const gate=new Promise(r=>release=r);let asked=false;
    await page.route('**/app/workplace-detail.js*',async route=>{asked=true;await gate;await route.continue();}); // 앱이 한가할 때 미리 받기도 하므로 앱을 열기 전부터 붙든다
    const {errors}=await linkFixture(page,width,seed());
    await openNotes(page);await openNote(page,N1);await open(page);
    await box(page,'organization:'+O).click();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('team');
    await expect.poll(()=>asked).toBe(true);
    await page.goBack();
    await expect.poll(()=>page.evaluate(()=>window.KPTURouter.current)).toBe('basket');
    await expect(map(page)).toBeVisible();
    const done=page.waitForResponse(r=>r.url().includes('/app/workplace-detail.js'));release();await done;
    await page.waitForFunction(()=>window.KPTUWorkplace?.openRecord); // 조직 상세가 다 실렸다
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    await expect(page.locator('#wdModal:not(.hidden)')).toHaveCount(0);
    await expect(map(page)).toBeVisible();
    expect(await page.evaluate(()=>history.state?.kptuOverlay)).toBe('kptuRecordSheet');
    expect(errors).toEqual([]);
  });

  test(`연결 지도: 못 읽으면 [다시] (${width})`,async({page})=>{
    let ok=false;
    const {errors}=await linkFixture(page,width,seed({map:()=>ok?RING:null}));
    await openNotes(page);await openNote(page,N1);
    await linksOf(page).locator('[data-link-map]').click();
    await expect(record(page).locator('.lm-fail')).toContainText('연결을 못 읽었어요');
    ok=true;await record(page).locator('[data-lm-retry]').click();await expect(map(page)).toBeVisible();
    await page.goBack();await expect(record(page)).toBeHidden();
    expect(errors).toEqual([]);
  });

  test(`연결 지도: 이은 것이 없는 노트에는 단추가 없다 (${width})`,async({page})=>{
    await linkFixture(page,width,seed({ties:[]}));
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-similar-open]')).toBeVisible();
    await expect(linksOf(page).locator('[data-link-map]')).toBeHidden();
  });

  test(`연결 지도: 운영자가 아닌 계정에는 단추가 없다 (${width})`,async({page})=>{
    asUser(page);
    await linkFixture(page,width,{...seed(),features:[]});
    await openNotes(page);await openNote(page,N1);
    await expect(linksOf(page).locator('[data-link-count]')).toHaveText('1');
    await expect(linksOf(page).locator('[data-link-map]')).toBeHidden();
  });
}
