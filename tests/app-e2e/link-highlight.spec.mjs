// LINK-서로연결 둘째 화면 묶음 A(요청 #4325, 설계 highlight-note-link.md 3-1·3-3·3-4·3-5·4-4): 밑줄·메모의 연결. 서버·글은 모두 가상.
import {test,expect} from '@playwright/test';
import {linkFixture,highlight,memo,openNotes,openNote,onNote,detailOf,linksOf,pick,sheet,N1,N2,H1,U} from './helpers/record-links-fixture.mjs';
import {marksTab} from './helpers/note-view.mjs';

const WIDTHS=[412,1280];
const M1=U(8,501);
const markOf=page=>detailOf(page).locator(`[data-basket-read-text] mark.hl-mark[data-hl-id="${H1}"]`).first();
const menu=page=>page.locator('#hlMarkMenu');
const record=page=>page.locator('#kptuRecordSheet');

for(const width of WIDTHS){
  test(`밑줄 메뉴 [노트로 이어 쓰기]: 새 노트 맨 위에 글, 연결(continue), 그 노트가 열리고 '이어 쓴 계기' (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{highlights:[highlight(H1)]});
    await openNotes(page);await openNote(page,N1);
    await markOf(page).click();
    await expect(menu(page).locator('button')).toHaveText(['댓글 달기','노트로 이어 쓰기','연결하기','복사','삭제']);
    await menu(page).getByRole('button',{name:'노트로 이어 쓰기'}).click();
    await expect.poll(()=>db.ties.length).toBe(1);
    const made=db.calls.find(c=>c[0]==='note')[1];
    expect(made.raw_text).toContain('> 가상 첫 노트');
    expect(db.ties[0]).toMatchObject({a:['highlight',H1],origin:'continue'});
    expect(db.ties[0].b[0]).toBe('note');
    await expect(page.locator('#kptuNotices, .kptu-notice, [role="status"]').filter({hasText:'노트를 만들었어요 · 밑줄과 이어 두었어요'}).first()).toBeVisible();
    const row=linksOf(page).locator('.link-row');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('이어 쓴 계기');
    // 그 밑줄 줄을 누르면 원문 노트의 그 자리.
    await row.locator('[data-link-go]').click();
    await onNote(page,'가상 첫 노트');
    await expect(markOf(page)).toBeInViewport();
    // 알림 [되돌리기] = 만든 노트는 휴지통으로.
    await page.getByRole('button',{name:'되돌리기'}).last().click();
    await expect.poll(()=>db.calls.filter(c=>c[0]==='trash-note').length).toBe(1);
    expect(errors).toEqual([]);
  });

  test(`[노트로 이어 쓰기]를 누르고 저장이 끝나기 전에 뒤로 가면 보던 화면 그대로, 노트는 목록에 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{highlights:[highlight(H1)]});
    let release;const held=new Promise(r=>{release=r});let asked=0;
    await page.route(u=>u.pathname==='/rest/v1/app_notes',async route=>{if(route.request().method()!=='POST')return route.fallback();asked++;await held;return route.fallback()});
    await openNotes(page);await openNote(page,N1);
    await markOf(page).click();
    await menu(page).getByRole('button',{name:'노트로 이어 쓰기'}).click();
    await expect.poll(()=>asked).toBe(1);
    await page.goBack();
    await expect(detailOf(page)).toBeHidden();
    const at=page.url();
    release();
    await expect(page.locator('#kptuNotices, .kptu-notice, [role="status"]').filter({hasText:'노트를 만들었어요 · 밑줄과 이어 두었어요'}).first()).toBeVisible();
    await expect(page.locator('[data-note-row]').filter({hasText:'가상 첫 노트'})).toHaveCount(2); // 원래 노트 + 방금 만든 노트
    await expect(detailOf(page)).toBeHidden();
    expect(page.url()).toBe(at);
    expect(db.ties.length).toBe(1);
    expect(errors).toEqual([]);
  });

  test(`밑줄 [연결하기] → ↔N → [연결 1개 보기]; 본문 글자는 그대로 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{highlights:[highlight(H1)]});
    await openNotes(page);await openNote(page,N1);
    const before=await detailOf(page).locator('[data-basket-read-text]').textContent();
    await markOf(page).click();
    await pick(page,menu(page).getByRole('button',{name:'연결하기'}),'note',[`note:${N2}`]);
    await expect.poll(()=>db.ties.length).toBe(1);
    await expect(markOf(page)).toHaveAttribute('data-tie','↔1');
    expect(await detailOf(page).locator('[data-basket-read-text]').textContent()).toBe(before);
    await markOf(page).click();
    await expect(menu(page).locator('button').first()).toHaveText('연결 1개 보기');
    await menu(page).getByRole('button',{name:'연결 1개 보기'}).click();
    await expect(record(page)).toBeVisible();
    await expect(record(page).locator('.link-row')).toContainText('가상 둘째 노트');
    await page.goBack();
    await expect(record(page)).toBeHidden();
    await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });

  test(`밑줄을 지우면 알림에 남는다고 알리고, [되돌리기]는 연결을 새 밑줄로 옮긴다 (${width})`,async({page})=>{
    const {errors,db}=await linkFixture(page,width,{highlights:[highlight(H1)],ties:[{a:['highlight',H1],b:['note',N2]}]});
    await openNotes(page);await openNote(page,N1);
    await expect(markOf(page)).toHaveAttribute('data-tie','↔1');
    await markOf(page).click();
    await menu(page).getByRole('button',{name:'삭제'}).click();
    await page.getByRole('button',{name:'삭제',exact:true}).last().click();
    await expect(page.getByText('연결한 곳에는 지워진 밑줄로 남아요')).toBeVisible();
    await page.getByRole('button',{name:'되돌리기'}).last().click();
    await expect.poll(()=>db.calls.filter(c=>c[0]==='move').length).toBe(1);
    const [,type,from,to]=db.calls.find(c=>c[0]==='move');
    expect([type,from]).toEqual(['highlight',H1]);
    expect(db.ties[0].a).toEqual(['highlight',to]);
    await expect(detailOf(page).locator(`[data-basket-read-text] mark.hl-mark[data-hl-id="${to}"]`).first()).toHaveAttribute('data-tie','↔1');
    expect(errors).toEqual([]);
  });

  test(`밑줄 목록·메모 모아 보기 줄에 '연결 N' (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,{highlights:[highlight(H1)],memos:[memo(M1)],ties:[{a:['highlight',H1],b:['note',N2]},{a:['memo',M1],b:['note',N2]}]});
    await openNotes(page);
    let tab=await marksTab(page,'highlight');if((await tab.getAttribute('aria-pressed'))!=='true')await tab.click();
    await expect(page.locator(`#basketView [data-nnm] [data-nh-row="${H1}"] .nh-ties`)).toHaveText('연결 1');
    tab=await marksTab(page,'comment');await tab.click();
    const row=page.locator(`#basketView [data-memo-line="${M1}"]`);
    await expect(row.locator('.nh-ties')).toHaveText('연결 1');
    await row.locator('[data-memo-more]').click();
    await page.getByRole('button',{name:'연결 1개 보기'}).click();
    await expect(record(page).locator('.link-row')).toContainText('가상 둘째 노트');
    expect(errors).toEqual([]);
  });

  test(`연결 읽기가 실패해도 본문·밑줄은 그대로 (${width})`,async({page})=>{
    const {errors}=await linkFixture(page,width,{highlights:[highlight(H1)],readFail:true});
    await openNotes(page);await openNote(page,N1);
    await expect(markOf(page)).toBeVisible();
    await expect(markOf(page)).not.toHaveAttribute('data-tie',/./);
    await markOf(page).click();
    await expect(menu(page).locator('button')).toHaveText(['댓글 달기','노트로 이어 쓰기','연결하기','복사','삭제']);
    expect(errors).toEqual([]);
  });
}

// 3: 노트 밖 원문(읽을 거리 글)의 밑줄 — 연결 줄에서 누르면 그 글의 그 자리.
const ART=U(8,601);
const para=n=>`문단 ${n}: 가상 인력 이야기 ${n}번째 대목이에요. 현장 상황을 하나씩 짚어 보며 길게 이어지는 설명이 계속돼요.`;
const BODY=Array.from({length:60},(_,i)=>para(i+1)).join('\n\n');
for(const width of WIDTHS){
  test(`연결 줄의 읽을 거리 밑줄 → 글의 그 자리, 뒤로 한 번 = 누르던 노트 (${width})`,async({page})=>{
    const quote='문단 45: 가상 인력 이야기 45번째 대목이에요.';
    const {errors}=await linkFixture(page,width,{highlights:[highlight(H1,{source_type:'reading',source_id:ART,quote,source_title:'가상 긴 글',source_media:'example.com'})],ties:[{a:['highlight',H1],b:['note',N1]}]});
    const item={id:ART,url:'https://example.com/a',title:'가상 긴 글',site:'example.com',saved_at:'2026-10-01T01:00:00Z',read_at:'2026-10-01T02:00:00Z',body_state:'ok',body_at:'2026-10-01T01:00:10Z',business_area_id:null,updated_at:'2026-10-01T02:00:00Z'};
    await page.route('**/rest/v1/app_reading_items**',route=>{const q=new URL(route.request().url()).searchParams;if(q.get('news_article_id')||q.get('outside_article_id'))return route.fulfill({json:[]});return route.fulfill({json:[(q.get('select')||'').includes('body')?{...item,body:BODY}:item]});});
    await openNotes(page);await openNote(page,N1);
    const row=linksOf(page).locator('.link-row');
    await expect(row).toContainText(quote);
    await row.locator('[data-link-go]').click();
    await expect(page.locator(`#readingView mark.hl-mark[data-hl-id="${H1}"]`).first()).toBeInViewport();
    await page.goBack();
    await onNote(page,'가상 첫 노트');
    expect(errors).toEqual([]);
  });
}
