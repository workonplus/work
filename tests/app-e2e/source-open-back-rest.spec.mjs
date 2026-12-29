// S56-14 NAV-원문열기나머지(FORGET-원문열기·뒤로가기 ③ 이어서): 다른 화면에서 연 상세도 뒤로가기 한 번이면 원래 화면·같은 자리.
// 도착 화면이 자료를 읽은 뒤에야 여는 상세(업데이트 겹·조직 창)도 라우터 openFrom의 기록 칸 하나를 같이 쓴다.
// 폰 = 안드로이드 앱과 같은 KPTURouter.back(), PC = 브라우저 뒤로. 서버는 모두 흉내이고 이름·글은 지어낸 것이다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
test.use({hasTouch:true});
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const json=(r,body)=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
const back=(page,width)=>width<761?page.evaluate(()=>window.KPTURouter.back()):page.goBack();
const index=page=>page.evaluate(()=>navigation.currentEntry.index);
const tap=(page,locator,width)=>width<761?locator.tap():locator.click();

// ---------- 전체 검색 → 업데이트(자료를 읽은 뒤 상세를 여는 길) ----------
const NOTE='10000000-0000-4000-8000-000000000005',stamp='2026-10-05T01:00:00.000000+00:00';
const hit={kind:'update',source:'note',id:NOTE,title:'가상 교섭 메모',matched_in:'title',snippet:null,occurred_at:stamp,day:null,state:null,project_id:null,project_name:null,organization_id:null,organization_name:null};
async function searchRoutes(page){
  await page.route(SB+'/rest/v1/rpc/app_search_records',r=>{
    const body=r.request().postDataJSON();
    return json(r,{words:[body.p_query],groups:[{kind:'update',total:1,capped:false,offset:0,items:[hit]}]});
  });
  // 상세를 늦게 읽게 해서(도착 화면이 openFrom이 끝난 뒤 상세를 여는 길) 그 경우도 같은 칸인지 본다.
  await page.route(SB+'/rest/v1/app_notes?**',async r=>{
    await new Promise(resolve=>setTimeout(resolve,300));
    const q=new URL(r.request().url()).searchParams;
    if(q.get('metadata'))return json(r,[]);
    return json(r,Number(q.get('offset')||0)?[]:[{id:NOTE,workspace_id:'w',occurred_at:stamp,updated_at:stamp,raw_text:'가상 교섭 메모\n가상 본문',ai_export_allowed:true,archived_at:null,attachments:[],metadata:{}}]);
  });
  await page.route(SB+'/rest/v1/app_record_links?**',r=>json(r,[]));
}
for(const width of [412,1280]){
  test(`${width}: 전체 검색 결과(업데이트) → 업데이트 상세, 뒤로가기 한 번 → 검색 결과`,async({page})=>{
    await page.setViewportSize({width,height:800});
    await openHome(page,{beforeLoad:()=>searchRoutes(page)});
    let input,row;
    if(width<761){
      await page.locator('#homeView [data-journal-find]').click(); // S71-41: 폰 전체 검색 입구는 홈 날짜 줄 끝 돋보기
      input=page.locator('#gsHeadInput'); // S71-07: 전체 검색 화면 머리 줄 칸(돋보기 줄 자리)
      row=page.locator('#searchView .gs-row').filter({hasText:'가상 교섭 메모'});
    }else{
      input=page.locator('[data-search-slot] input[type="search"]');
      await input.click();
      row=page.locator('#gsPanel .gs-row').filter({hasText:'가상 교섭 메모'});
    }
    await input.fill('교섭');
    await expect(row).toBeVisible();
    const at=await index(page);
    await tap(page,row,width);
    await expect(page.locator('#basketView')).toBeVisible();
    await expect(page.locator('[data-basket-read-text]')).toBeVisible();
    await back(page,width);
    await expect(page.locator('#basketView')).toBeHidden();
    if(width<761){
      // 폰: 검색 화면 그대로(같은 낱말·같은 결과), 기록 칸도 누르기 전 그 칸.
      await expect(page.locator('#searchView')).toBeVisible();
      await expect(input).toHaveValue('교섭');
      await expect(row).toBeVisible();
      expect(await index(page)).toBe(at);
    }else{
      // PC: 결과 창은 원본을 열 때 닫히고, 뒤로가기 한 번이면 검색을 연 화면(홈).
      await expect(page.locator('#homeView')).toBeVisible();
      expect(await index(page)).toBe(at-1);
    }
  });
}

// ---------- 지킴: 도착 화면에서 사람이 먼저 누른 뒤 열린 겹은 그 칸을 가져가지 않는다 ----------
test('412: openFrom 뒤 사람이 먼저 누르면, 그다음 열린 겹은 제 칸을 따로 쓴다',async({page})=>{
  await page.setViewportSize({width:412,height:800});
  await openHome(page);
  const at=await index(page);
  await page.evaluate(()=>{void window.KPTURouter.openFrom('basket')}); // 걸기만 한다: 주소 기록을 쓰는 약속을 붙잡고 있으면 CI 브라우저가 이 호출을 끊는다(#3383)
  await expect(page.locator('#basketView')).toBeVisible();
  expect(await index(page)).toBe(at+1);
  await page.locator('#basketView').dispatchEvent('pointerdown');
  await page.evaluate(()=>{window.__s56Layer=window.KPTURouter.layer.open('s56-test',{close:()=>true})});
  expect(await index(page)).toBe(at+2);
  await page.evaluate(()=>window.KPTURouter.back());
  await expect.poll(()=>index(page)).toBe(at+1);
  await expect(page.locator('#basketView')).toBeVisible();
});
