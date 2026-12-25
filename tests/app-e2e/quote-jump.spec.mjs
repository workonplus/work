import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { noteMenuAction } from './helpers/note-menu.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { noteField } from './helpers/note-editor.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// QUOTEJUMP PR1(요청 4474, docs/design/quotejump.md, 합성 데이터만): 노트 인용 칸이 원래 글을 기억한다.
// 인용 만들기 → 인용 칸을 끌어 한참 아래로 옮기기 → 저장 → 페이지를 새로 불러와도 연결 유지 → 읽는 화면에서 인용 칸을 누르면
// 원래 글 자리로 올라가 형광으로 깜박임 → 원래 글을 지우고 저장하면 인용 칸은 남고 '원래 글 없음'(누를 곳 아님).
const P=t=>({type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text:t}]});
const FILL=Array.from({length:14},(_,i)=>P(`채움 문단 ${i+1} — 가상 모임 기록의 긴 설명 줄이 이어집니다. 화면을 한참 내려야 끝이 보이도록 같은 길이로 씁니다.`));
function store(){
 const at='2026-10-20T01:00:00Z';
 const doc={v:'ed1',doc:{type:'doc',content:[P('첫 문단은 그대로 둔다'),P('둘째 문단 앞말 이 문장을 인용한다 뒷말'),...FILL,P('끝 문단')]}};
 return [{id:'n-qj',workspace_id:'w',kind:'note',title:'합성 인용 이동 노트',raw_text:'첫 문단은 그대로 둔다',doc,occurred_at:at,created_at:at,updated_at:at,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{block_edit:true}}];
}
async function fixture(page){
 const rows=store(),writes=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
 await openHome(page);
 await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',async r=>{
  const req=r.request(),q=new URL(req.url()).searchParams;
  const pick=row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'))&&(!q.get('workspace_id')||'eq.'+row.workspace_id===q.get('workspace_id'))&&(!q.get('updated_at')||'eq.'+row.updated_at===q.get('updated_at'));
  if(req.method()==='GET'){if(q.get('metadata'))return r.fulfill({json:[]});return r.fulfill({json:rows.filter(pick).slice(Number(q.get('offset')||0)).map(x=>structuredClone(x))});}
  if(req.method()==='PATCH'){const body=req.postDataJSON();writes.push(body);const hit=rows.filter(pick);for(const row of hit){Object.assign(row,body);row.updated_at=new Date(Date.parse(row.updated_at)+1000).toISOString();}return r.fulfill({json:hit.map(x=>structuredClone(x))});}
  return r.fulfill({status:500,json:{}});
 });
 await page.route(SB+'/rest/v1/app_record_links?**',r=>{const q=new URL(r.request().url()).searchParams;if(!q.has('note_id'))return r.fallback();return r.fulfill({json:[]});});
 return {rows,writes,errors};
}
async function openNote(page,width){
 await page.evaluate(()=>window.KPTURouter.go('basket'));
 await chooseBasketKind(page,'note');
 const row=page.locator('[data-note-host] [data-note-row]').filter({hasText:'합성 인용 이동 노트'});
 if(width<761)await row.tap();else await row.click();
 await expect(page.locator('[data-note-detail] [data-basket-read-text] .ed-doc')).toBeVisible();
}
// 편집기 안 글자 word를 브라우저 선택으로 고른다(사람이 끌어 고른 것과 같은 선택).
const chooseText=(page,word)=>page.evaluate(word=>{
 for(const p of document.querySelectorAll('[data-note-detail] [data-note-body-field] .ProseMirror p')){
  const w=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
  for(let n=w.nextNode();n;n=w.nextNode()){if(!n.data.includes(word))continue;
   const i=n.data.indexOf(word),range=document.createRange();range.setStart(n,i);range.setEnd(n,i+word.length);
   const s=getSelection();s.removeAllRanges();s.addRange(range);p.closest('.ProseMirror').dispatchEvent(new KeyboardEvent('keyup',{bubbles:true}));return true;}
 }
 throw new Error('없음 '+word);
},word);
const topTypes=doc=>doc.doc.content.map(n=>n.type);
const inView=loc=>loc.evaluate(el=>{const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight;});

for(const width of [1280,412]){
 test.describe(`${width}`,()=>{
 test.use({viewport:{width,height:800},hasTouch:width<761});
 test(`QJ1 인용 만들기 → 끌어 옮기기 → 저장·새로 불러오기 → 누르면 원래 글로·깜박임 → 원래 글 지우면 '원래 글 없음' ${width}`,async({page})=>{
  const f=await fixture(page);
  await openNote(page,width);
  await noteMenuAction(page,'data-note-edit',{width});
  const field=noteField(page);await expect(field).toBeVisible();
  await field.focus();
  await chooseText(page,'이 문장을 인용한다');
  const quoteBtn=page.locator(`[data-note-detail] ${width<761?'.ed-fmtpop':'.ed-qmenu'}`).getByRole(width<761?'button':'menuitem',{name:'선택한 글 인용'});
  if(width<761)await quoteBtn.tap();else await quoteBtn.click();
  const quote=field.locator('blockquote.ed-quote');
  await expect(quote).toHaveText('이 문장을 인용한다');
  await expect(quote).toHaveAttribute('data-quote-src',/^q[0-9a-z]{6,24}$/);
  const id=await quote.getAttribute('data-quote-src');
  await expect(field.locator(`.ed-qsrc[data-qsrc="${id}"]`)).toHaveText('이 문장을 인용한다');
  await page.keyboard.insertText('인용에 단 내 생각');
  // 인용 칸을 끌어 '끝 문단' 아래로 옮긴다: PC는 손잡이를 마우스로, 폰은 인용 칸 빈자리(글자 오른쪽)를 꾹 눌러 끈다.
  const last=field.locator('p',{hasText:'끝 문단'});
  if(width<761){
   await quote.scrollIntoViewIfNeeded();
   await page.evaluate(async()=>{
    const q=document.querySelector('[data-note-detail] [data-note-body-field] blockquote.ed-quote'),r=q.getBoundingClientRect(),x=Math.round(r.right-8),y=Math.round(r.top+r.height/2);
    const target=document.elementFromPoint(x,y);
    const ev=(type,cx,cy,el=target)=>el.dispatchEvent(new PointerEvent(type,{bubbles:true,cancelable:true,composed:true,pointerId:9,pointerType:'touch',isPrimary:true,clientX:cx,clientY:cy,button:0,buttons:type==='pointerup'?0:1}));
    ev('pointerdown',x,y);await new Promise(res=>setTimeout(res,650));
    // 끝 문단이 보일 때까지 손을 화면 아래 가장자리에 두면 끌기가 스크롤한다(가장자리 자동 스크롤).
    const end=()=>[...document.querySelectorAll('[data-note-detail] [data-note-body-field] .ProseMirror > p')].find(p=>p.textContent==='끝 문단');
    let cy=y;
    for(let i=0;i<400;i++){const e=end().getBoundingClientRect();const want=Math.min(innerHeight-4,e.bottom+4);if(e.bottom>0&&e.bottom<innerHeight-60){cy=Math.round(e.top+e.height*0.9);ev('pointermove',x,cy,document.elementFromPoint(x,cy)||target);break;}cy=Math.round(innerHeight-6);ev('pointermove',x,cy,document.elementFromPoint(x,cy)||target);await new Promise(res=>setTimeout(res,16));void want;}
    await new Promise(res=>setTimeout(res,60));
    ev('pointerup',x,cy,document.elementFromPoint(x,cy)||target);
   });
  }else{
   await quote.hover();
   const grip=page.locator('[data-note-detail] .ed-grip');await expect(grip).toBeVisible();
   await expect(grip).toHaveAttribute('data-ed-block','2');
   const g=await grip.boundingBox();
   await page.mouse.move(g.x+g.width/2,g.y+g.height/2);await page.mouse.down();
   for(let i=0;i<300;i++){
    const b=await last.boundingBox();
    if(b&&b.y+b.height<760&&b.y>0){await page.mouse.move(g.x+g.width/2,b.y+b.height*0.9,{steps:4});break;}
    await page.mouse.move(g.x+g.width/2,795,{steps:1});await page.waitForTimeout(16);
   }
   await page.waitForTimeout(60);await page.mouse.up();
  }
  // 인용 칸이 끝 문단 바로 아래로 갔다(연결 id 그대로).
  await expect.poll(()=>page.evaluate(()=>{const kids=[...document.querySelector('[data-note-detail] [data-note-body-field] .ProseMirror').children];const i=kids.findIndex(k=>k.matches('blockquote.ed-quote'));return kids[i-1]?.textContent;})).toBe('끝 문단');
  await expect(quote).toHaveAttribute('data-quote-src',id);
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  expect(f.writes).toHaveLength(1);
  const saved=f.writes[0].doc,types=topTypes(saved);
  const qi=types.indexOf('blockquote');
  expect(types.lastIndexOf('blockquote')).toBe(qi);
  expect(saved.doc.content[qi-1].content[0].text).toBe('끝 문단');
  expect(saved.doc.content[qi].attrs).toEqual({src:id});
  const second=saved.doc.content[1].content;
  expect(second.find(t=>t.text==='이 문장을 인용한다').marks).toEqual([{type:'quote_src',attrs:{id}}]);
  expect(second.map(t=>t.text).join('')).toBe('둘째 문단 앞말 이 문장을 인용한다 뒷말');
  expect(f.writes[0].raw_text).not.toContain(id);

  // 새로 불러오기: 연결 그대로.
  await page.reload();
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:15000});
  await openNote(page,width);
  const read=page.locator('[data-note-detail] [data-basket-read-text]');
  const rq=read.locator('blockquote.ed-quote');
  await expect(rq).toHaveClass(/ed-quote-link/);await expect(rq).toHaveClass(/ed-quote-jump/);
  await expect(rq).toHaveAttribute('data-quote-src',id);
  const srcSpan=read.locator(`.ed-qsrc[data-qsrc="${id}"]`);
  await expect(srcSpan).toHaveText('이 문장을 인용한다');
  // 원래 글은 늘 옅은 점선 밑줄.
  expect(await srcSpan.evaluate(el=>getComputedStyle(el).textDecorationStyle)).toBe('dotted');
  await rq.scrollIntoViewIfNeeded();
  expect(await inView(srcSpan)).toBe(false);
  // 인용 칸 아무 데나 누르면 원래 글로.
  if(width<761)await rq.tap();else await rq.click();
  await expect.poll(()=>inView(srcSpan)).toBe(true);
  await expect(srcSpan).toHaveClass(/is-flash/);
  await expect(srcSpan).not.toHaveClass(/is-flash/,{timeout:6000});
  // 키보드: 인용 칸에 초점 → Enter도 같은 길.
  await rq.focus();await rq.evaluate(el=>el.scrollIntoView({block:'center'}));
  await page.keyboard.press('Enter');
  await expect.poll(()=>inView(srcSpan)).toBe(true);
  // 글 고르는 중(고른 글이 있음)에 누른 것은 가지 않는다.
  await rq.evaluate(el=>{el.scrollIntoView({block:'center'});const r=document.createRange();r.selectNodeContents(el.querySelector('p'));const s=getSelection();s.removeAllRanges();s.addRange(r);el.dispatchEvent(new MouseEvent('click',{bubbles:true,button:0}));});
  expect(await inView(srcSpan)).toBe(false);
  await page.evaluate(()=>getSelection().removeAllRanges());
  // 폰: 하단바에 가리지 않게 원래 글이 화면 가운데 근처(아래 가장자리 아님).
  // 원래 글 지우기: 편집에서 표시 든 글자를 지우고 저장 → 인용 칸은 남고 '원래 글 없음'.
  await noteMenuAction(page,'data-note-edit',{width});
  await expect(noteField(page)).toBeVisible();
  await noteField(page).focus();
  await chooseText(page,'이 문장을 인용한다');
  await page.keyboard.press('Backspace');
  await expect(noteField(page).locator('.ed-qsrc')).toHaveCount(0);
  await page.keyboard.press('Control+Enter');
  await expect(page.locator('#toast')).toContainText('노트를 저장했습니다.');
  const after=f.writes.at(-1).doc;
  expect(after.doc.content.find(n=>n.type==='blockquote')).toMatchObject({attrs:{src:id}});
  expect(JSON.stringify(after)).not.toContain('quote_src');
  await expect(rq).toHaveClass(/ed-quote-gone/);
  await expect(rq).not.toHaveClass(/ed-quote-jump/);
  await expect(rq.locator('.ed-quote-meta')).toHaveText('원래 글 없음');
  await expect(rq.locator('p')).toHaveText('이 문장을 인용한다');
  expect(f.errors).toEqual([]);
 });
 });
}
