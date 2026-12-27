import {expect} from '@playwright/test';
// LIB-토글트리: 자료실 목록은 토글 안 토글이고 들어올 때 맨 위 단만 보인다(결정 D13). 줄을 보거나 누르는 시험은
// 먼저 [모두 펴기]로 모든 토글을 연다(연 토글은 다시 그려도 열린 채). 이미 모두 펼쳐져 있으면 그대로 둔다.
export async function expandLibraryTree(page){
  await page.waitForFunction(()=>window.__KPTU_LIBRARY_UPLOAD_READY__);
  await page.evaluate(()=>window.__KPTU_LIBRARY_UPLOAD_READY__);
  await expect(page.locator('#libraryTopMenuBtn')).toBeVisible();
  await expect(page.locator('#documentList > *').first()).toBeAttached();
  const now=await libraryExpandItem(page);
  // S69-28 LIB-한칸탐색기: 넓은 화면 폴더 묶기 한 칸은 탐색기(왼쪽 나무 | 오른쪽 그 폴더 내용)라 펼칠 묶음이 없고 [모두 펴기]도 없다 — 지금 자리 그대로.
  if(now.missing)return;
  if(!now.disabled&&now.text==='모두 펴기')await libraryTopMenu(page,'expand');
  await expect.poll(()=>page.locator('#documentList details[data-lu-node]:not([open])').count()).toBe(0);
}
// 한 자료 줄이 보이도록 그 자료가 든 토글만 연다(사용자가 토글 머리를 누르는 것과 같음).
// 앱 점검 07(이슈 #4488): 접힌 묶음의 속은 펼칠 때 만들어지므로 줄이 아직 문서에 없을 수 있다. 그때는 접힌 묶음을 위에서부터 하나씩 펴 보고,
// 그 안에 없으면 도로 접는다 — 끝나면 전처럼 그 자료가 든 묶음만 열려 있다.
export async function revealLibraryRow(page,id){
  const row=page.locator(`#documentList [data-lu-document="${id}"]`);
  const head=key=>page.locator(`#documentList details[data-lu-node="${key}"] > summary`);
  // 지금 보이는 자리에서 바로 누를 수 있는 접힌 묶음(위 단이 모두 열린 것)들. scope가 있으면 그 묶음 속에서만.
  const closedIn=scope=>page.evaluate(scope=>{
    const all=[...document.querySelectorAll('#documentList details[data-lu-node]')],root=scope==null?document.querySelector('#documentList'):all.find(d=>d.dataset.luNode===scope);
    return root?all.filter(d=>d!==root&&root.contains(d)&&!d.open&&(()=>{for(let p=d.parentElement?.closest('details');p&&p!==root&&root.contains(p);p=p.parentElement?.closest('details'))if(!p.open)return false;return true})()).map(d=>d.dataset.luNode):[];
  },scope);
  const dig=async scope=>{
    if(await row.count())return true;
    for(const key of await closedIn(scope)){
      await head(key).click();
      if(await row.count()||await dig(key))return true;
      await head(key).click();
    }
    return false;
  };
  await expect(async()=>{expect(await dig(null),`자료 줄 ${id}이 든 묶음을 찾음`).toBe(true)}).toPass({timeout:10000});
  for(;;){
    const closed=await row.evaluate(el=>{const list=[];for(let d=el.closest('details');d;d=d.parentElement?.closest('details'))if(!d.open)list.push(d.dataset.luNode);return list.at(-1)||null});
    if(!closed)break;
    await head(closed).click();
  }
  await expect(row).toBeVisible();
  return row;
}
// 토글 하나(data-lu-node 키, 예: 'p:top-a')와 그 머리 줄.
export const libraryNode=(page,key)=>page.locator(`#documentList details[data-lu-node="${key}"]`);
export const libraryNodeHead=(page,key)=>libraryNode(page,key).locator(':scope > summary');
// 다른 화면(프로젝트 상세의 자료 "전체 보기")이 자료실을 프로젝트 하나로 걸러 여는 길과 같다. 'all'이면 거르기를 푼다.
// 자료실 안에는 프로젝트를 고르는 칩 줄이 없고(트리가 대신함), 이 [프로젝트] 줄은 걸러 열렸을 때만 보인다.
export async function focusLibraryProject(page,id){
  if(id==='all'){const all=page.locator('#documentProject [data-filter-value="all"]');if(await all.isVisible())await all.click();await expect(page.locator('#documentProject')).toBeHidden();return}
  await page.evaluate(id=>{document.querySelector('#documentProject').value=id;window.KPTULibrary.render()},id);
  await expect(page.locator('#documentProject')).toBeVisible();
}

// LIB-맨위메뉴하나(빠짐9): [새 폴더]·[여러 개 고르기]·[모두 펴기·접기]는 자료실 칸 맨 위 ⋯ 메뉴 하나에 있다.
// act: 'folder' | 'select' | 'select-stop' | 'expand'. tap=true면 손가락 누르기.
export async function libraryTopMenu(page,act,{tap=false}={}){
  const button=page.locator('#libraryTopMenuBtn');
  if(tap)await button.tap();else await button.click();
  const item=page.locator(`#luTopMenu [data-lu-top="${act}"]`);
  await expect(item).toBeVisible();
  if(tap)await item.tap();else await item.click();
  await expect(page.locator('#luTopMenu')).toBeHidden();
}
// 메뉴의 [모두 펴기·접기] 줄 글자와 눌림 여부를 읽고 메뉴를 닫는다(Esc).
export async function libraryExpandItem(page){
  await page.locator('#libraryTopMenuBtn').click();
  await expect(page.locator('#luTopMenu')).toBeVisible();
  const item=page.locator('#luTopMenu [data-lu-top="expand"]');
  const out=await item.count()?{text:(await item.textContent()).trim(),disabled:await item.isDisabled()}:{text:'',disabled:true,missing:true};
  await page.keyboard.press('Escape');
  await expect(page.locator('#luTopMenu')).toBeHidden();
  return out;
}
// LIB-사진숨김나머지(S61-1): 사진(사업 보고 사진 묶음 줄 포함)은 묶음 맨 아래 접힌 [사진 n] 안에 있다. 접힌 것을 모두 펼친다(누를 때마다 다시 그리므로 하나씩).
export async function openLibraryPhotoFolds(page){
  for(let i=0;i<30;i++){
    const shut=page.locator('#documentList [data-lu-photos][aria-expanded="false"]');
    if(!(await shut.count()))return;
    await shut.first().click();
  }
}
