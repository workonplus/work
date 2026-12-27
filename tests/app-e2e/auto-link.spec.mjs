// 요청 4944: 읽는 글 속 http(s) 주소는 링크를 따로 걸지 않아도 누르면 새 창에서 열린다(사업 보고·노트 모양 글 모두).
// ① 사업 보고 결과(서식 저장 글)·노트 읽기: PC 1280 마우스 / 폰 412 손가락 — 누르면 새 창, 고치기로 들어가지 않음, 고치는 칸은 글자 그대로.
// ② 공용 그리기 표: 있는 그대로·마크다운·기록 글·서식 문서·기록 창·접는 기록 줄. 위험 주소는 링크가 되지 않고 글은 글자 그대로.
// 실제 앱 CSS + 가짜 서버(합성 자료)만 쓴다.
import {test,expect} from '@playwright/test';
import {openSignedIn} from './helpers/session-login.mjs';
import {openHome} from './helpers/home-entry.mjs';
import {openMeetingResult} from './helpers/meeting-open.mjs';
import {chooseBasketKind} from './helpers/basket-kind.mjs';
import {docToMarkdown} from '../../app/ed-markdown-out.mjs';
import {testOrigin} from './helpers/test-origin.mjs';
import {finger} from './helpers/finger.mjs';

const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const URL1='https://news.example.org/articles/view.html?idxno=123456&section=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const URL2='https://example.org/wiki/(가상)';
const AT='2026-10-10T10:00:00Z';
const p=(...content)=>({type:'paragraph',attrs:{style:'body2'},content});
const t=(text,marks)=>({type:'text',text,...(marks?{marks}:{})});
// 주소 한 곳은 밑줄 서식이 중간에서 갈린 모양(붙여 넣은 글).
const DOC={v:'ed1',doc:{type:'doc',content:[p(t('가상 기사 제목')),p(t('가상 기자')),p(t(URL1.slice(0,20),[{type:'underline'}]),t(URL1.slice(20))),p(t('참고('),t(URL2),t(').'))]}};
const LETTERS=`가상 기사 제목\n가상 기자\n${URL1}\n참고(${URL2}).`;

const external=page=>page.context().route(/^https:\/\/(news\.)?example\.org\//,r=>r.fulfill({status:200,contentType:'text/html',body:'<!doctype html><title>x</title>'}));
async function press(page,locator,phone){
  if(!phone){await locator.click();return}
  // 결과 칸은 늦게 온 연결 정보로 한 번 더 그려질 수 있다: 누를 자리를 잡는 것만 다시 하고 누르기는 한 번.
  let b=null;
  await expect(async()=>{
    await locator.evaluate(e=>e.scrollIntoView({block:'center'}),null,{timeout:2000});
    b=await locator.boundingBox({timeout:2000});
    expect(b).toBeTruthy();
  }).toPass({timeout:15000});
  const cdp=await page.context().newCDPSession(page),pt=[{x:b.x+Math.min(20,b.width/2),y:b.y+Math.min(8,b.height/2),id:0}];
  await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:pt});
  await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
  await cdp.detach();
}
async function opensNewTab(page,link,url,phone){
  await expect(link).toHaveAttribute('target','_blank');
  await expect(link).toHaveAttribute('rel','noopener noreferrer');
  const opened=page.waitForEvent('popup');
  await press(page,link,phone);
  const tab=await opened;
  await tab.waitForLoadState();
  expect(tab.url()).toBe(new URL(url).href);
  expect(await tab.evaluate(()=>window.opener)).toBeNull();
  await tab.close();
}

async function bootMeeting(page,width,meeting){
  await page.setViewportSize({width,height:900});
  if(width<=760)await finger(page);
  await external(page);
  const row={id:'meeting-1',workspace_id:'ws',title:'합성 운영 회의',series_name:'합성 운영 회의',meeting_at:AT,notes:'',notes_doc:null,created_by:'owner',updated_at:AT,...meeting};
  await page.route(`${SB}/**`,async route=>{
    const url=new URL(route.request().url()),path=url.pathname;
    const ok=data=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)});
    if(path==='/auth/v1/token')return ok({access_token:'test-access',refresh_token:'test-refresh',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,user:{id:'owner'}});
    if(path==='/auth/v1/user')return ok({id:'owner',email:'owner@example.org'});
    if(path==='/rest/v1/app_workspace_members')return ok([{workspace_id:'ws',user_id:'owner',role:'owner',workspace:{id:'ws',name:'테스트'}}]);
    if(path==='/rest/v1/app_workspaces')return ok([{id:'ws',name:'테스트'}]);
    if(path==='/rest/v1/app_meetings')return ok([row]);
    if(path==='/functions/v1/google-calendar')return ok({connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path==='/functions/v1/google-tasks')return ok({tasks:[]});
    if(path.startsWith('/rest/v1/rpc/'))return ok(null);
    return ok([]);
  });
  await openSignedIn(page,testOrigin+'/app/?view=meetings','owner@example.org');
  await expect(page.locator('#appView')).toHaveClass(/kptu-ui-ready/,{timeout:40000});
}

for(const [name,width] of [['PC',1280],['폰',412]]){
  const phone=width<=760;
  for(const [kind,meeting] of [['서식 저장 글',{transcript_text:null,transcript_doc:DOC}],['글자만 저장한 글',{transcript_text:LETTERS,transcript_doc:null}]]){
    test(`${name} ${width}: 사업 보고 결과(${kind})의 주소를 누르면 새 창, 고치기 안 들어감`,async({page})=>{
      const stored=meeting.transcript_doc?{...meeting,transcript_text:docToMarkdown(DOC)}:meeting;
      await bootMeeting(page,width,stored);
      await openMeetingResult(page,'meeting-1');
      const result=page.locator('#mrdResult');
      await expect(result).toContainText('가상 기사 제목');
      // 서식 때문에 갈린 주소도 조각마다 온전한 주소를 가리킨다.
      const link=result.locator(`a[href="${URL1}"]`).last();
      await page.waitForLoadState('networkidle');
      await opensNewTab(page,link,URL1,phone);
      await expect(result.locator(`a[href="${URL2}"]`).first()).toHaveText(URL2);
      await expect(page.locator('#mrdEditor')).toBeHidden();
    });
  }
}

const NOTE=(id,extra)=>({id,workspace_id:'w',kind:'note',title:id,occurred_at:AT,created_at:AT,updated_at:AT,archived_at:null,ai_export_allowed:true,attachments:[],metadata:{},doc:null,...extra});
async function bootNotes(page){
  const rows=[{...NOTE('m1',{raw_text:'가상 메모'}),kind:'basket',title:null},NOTE('n-doc',{raw_text:LETTERS,doc:DOC}),NOTE('n-md',{raw_text:`## 가상 머리\n\n- ${URL1}`})];
  await external(page);
  await openHome(page);
  await page.route(u=>u.origin===SB&&u.pathname==='/rest/v1/app_notes',r=>{
    const q=new URL(r.request().url()).searchParams;
    if(r.request().method()!=='GET')return r.fulfill({json:[]});
    if(q.get('metadata'))return r.fulfill({json:[]});
    return r.fulfill({json:rows.filter(row=>(!q.get('kind')||'eq.'+row.kind===q.get('kind'))&&(!q.get('id')||'eq.'+row.id===q.get('id'))).slice(Number(q.get('offset')||0))});
  });
  await page.evaluate(()=>window.KPTURouter.go('basket'));
  await expect(page.locator('[data-basket-row="m1"]')).toBeVisible({timeout:20000});
}

for(const [name,width] of [['PC',1280],['폰',412]]){
  const phone=width<=760;
  for(const [id,kind] of [['n-doc','서식 저장 노트'],['n-md','마크다운 노트']]){
    test(`${name} ${width}: ${kind} 읽기의 주소를 누르면 새 창, 고치기 안 들어감`,async({page})=>{
      await page.setViewportSize({width,height:900});
      if(phone)await finger(page);
      await bootNotes(page);
      await chooseBasketKind(page,'note');
      await page.locator(`[data-note-host] [data-note-row="${id}"]`).click();
      const text=page.locator('[data-basket-read-text]');
      await expect(text).toBeVisible();
      await opensNewTab(page,text.locator(`a[href="${URL1}"]`).last(),URL1,phone);
      await expect(page.locator('[data-note-editor]')).toBeHidden();
      await expect(text).toBeVisible();
    });
  }
}

// ---- 공용 그리기 표 ----
const BAD='javascript:alert(1) data:text/html,<b>x</b> file:///etc/passwd ftp://example.org/a <img src=x onerror="window.__xss=1">';
test('공용 그리기마다 http(s) 주소만 링크, 글자는 그대로, 고치기용 그림은 링크 없음, 접힌 기록 줄도 링크(누르면 펴지지 않고 주소만)',async({page})=>{
  await openHome(page);
  const out=await page.evaluate(async({url,bad})=>{
    const load=name=>import(new URL(name,document.baseURI).href);
    const [view,record,render,sheet,clamp,read]=await Promise.all(['./markdown-view.js','./record-text-view.js','./ed-render.mjs','./record-sheet.js','./text-clamp.js','./note-read-body.js'].map(load));
    const raw=`앞줄\n${url}\n${bad}`;
    const doc={v:'ed1',doc:{type:'doc',content:[{type:'paragraph',attrs:{style:'body2'},content:[{type:'text',text:raw.replace(/\n/g,' ')}]}]}};
    const box=()=>{const el=document.createElement('div');document.body.append(el);return el};
    const hrefs=el=>[...el.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'));
    const table={};
    const plain=box();read.paintNoteBody(plain,{raw_text:raw,markdown:false},{});table['있는 그대로 노트']={hrefs:hrefs(plain),same:plain.textContent===raw};
    // [원문 그대로 보기]가 쓰는 그림은 요소 없이 글자만.
    const letters=box();view.showPlainText(letters,raw);
    const md=box();await view.renderMarkdownInto(md,`**굵게** ${url}`);table['마크다운']={hrefs:hrefs(md),same:true};
    const written=box();record.paintRecordText(written,raw);table['기록 글']={hrefs:hrefs(written),same:true};
    const saved=box();saved.append(render.renderDoc(doc));table['서식 문서']={hrefs:hrefs(saved),same:saved.textContent===raw.replace(/\n/g,' ')};
    const editing=box();editing.append(render.renderDoc(doc,null,{links:false}));
    sheet.openRecordSheet({row:{raw_text:raw,summary:null,occurred_at:'2026-10-10T00:00:00Z'}});
    const sheetText=document.querySelector('[data-record-sheet-text]');table['기록 창']={hrefs:hrefs(sheetText),same:sheetText.textContent===raw};
    // 접는 기록 줄(조직 관리·사업 관리 기록 공용).
    const list=box();list.style.width='300px';
    list.innerHTML='<style>.al-row p{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden;white-space:pre-wrap;line-height:20px;max-height:40px;margin:0}.al-row p.is-open{display:block;max-height:none}</style><div class="al-row" id="alLong"><p></p></div><div class="al-row" id="alShort"><p></p></div>';
    const long=list.querySelector('#alLong p'),short=list.querySelector('#alShort p');
    long.textContent=`하나\n둘\n셋\n${url}`;long.dataset.writtenRaw=long.textContent;short.textContent=url;
    const opts={row:'.al-row',text:'p'};clamp.bindRecordFold(list,opts);clamp.syncRecordFold(list,opts);
    // 이슈 4956 ②: 접힌 줄에서도 주소는 링크다. 링크를 누르면 줄이 펴지지 않고(주소만 열림 — 여기서는 새 창을 막고 본다), 링크 밖 글자를 누르면 펴진다.
    const folded=hrefs(long);let followed=0;const stop=e=>{if(e.target.closest?.('a[href]')){followed++;e.preventDefault()}};document.addEventListener('click',stop);
    long.querySelector('a[href]')?.click();await new Promise(r=>setTimeout(r,50));const foldedStays=!long.classList.contains('is-open');document.removeEventListener('click',stop);
    long.click();await new Promise(r=>setTimeout(r,50));const opened=hrefs(long),openedSame=long.textContent===long.dataset.writtenRaw;
    list.querySelector('#alLong button').click();await new Promise(r=>setTimeout(r,50));
    return {table,letters:letters.children.length,editing:hrefs(editing),folded,foldedStays,followed,opened,openedSame,closed:hrefs(long),short:hrefs(short),xss:window.__xss||0,images:document.querySelectorAll('img[src="x"]').length};
  },{url:URL1,bad:BAD});
  for(const [screen,got] of Object.entries(out.table)){
    expect(got.hrefs,screen).toEqual([URL1]);
    expect(got.same,`${screen} 글자 그대로`).toBe(true);
  }
  expect(out.editing).toEqual([]);
  expect(out.letters).toBe(0);
  expect(out.folded).toEqual([URL1]);
  expect(out.foldedStays).toBe(true);
  expect(out.followed).toBe(1);
  expect(out.opened).toEqual([URL1]);
  expect(out.openedSame).toBe(true);
  expect(out.closed).toEqual([URL1]);
  expect(out.short).toEqual([URL1]);
  expect(out.xss).toBe(0);
  expect(out.images).toBe(0);
});
// 이슈 4956 ③: 칠한(밑줄·형광펜) 글이 주소이면 누름은 링크만 연다 — 밑줄 메뉴와 새 창이 함께 뜨지 않는다. 주소가 아닌 칠한 글은 전처럼 메뉴가 열린다.
test('칠한 글이 주소이면 누를 때 링크만 열리고 밑줄 메뉴는 뜨지 않는다(주소가 아닌 칠한 글은 메뉴)',async({page})=>{
  await openHome(page);
  await page.evaluate(async url=>{
    const marks=await import(new URL('./text-highlights.js',document.baseURI).href),{autoLink}=await import(new URL('./video-embed.mjs',document.baseURI).href);
    const box=document.createElement('div');box.id='alMarks';box.style.cssText='position:fixed;left:8px;top:120px;z-index:5;background:Canvas;padding:8px';
    const p=document.createElement('p');
    const mark=(id,text)=>{const m=document.createElement('mark');m.className='hl-mark';m.dataset.hlId=id;m.tabIndex=0;m.textContent=text;return m};
    p.append(mark('al-url',url),document.createTextNode(' 그리고 '),mark('al-text','칠한 글'));box.append(p);document.body.append(box);
    autoLink(box);marks.bindMarks(box);
    window.__alFollowed=0;document.addEventListener('click',e=>{if(e.target.closest?.('#alMarks a[href]')){window.__alFollowed++;e.preventDefault()}}); // 새 창은 열지 않고 센다
  },URL1);
  const menu=page.locator('#hlMarkMenu');
  await expect(page.locator('#alMarks a[href]')).toHaveCount(1);
  await page.locator('#alMarks mark[data-hl-id="al-url"]').click();
  await expect.poll(()=>page.evaluate(()=>window.__alFollowed)).toBe(1);
  await expect(menu).toBeHidden();
  await page.locator('#alMarks mark[data-hl-id="al-text"]').click();
  await expect(menu).toBeVisible();
});
