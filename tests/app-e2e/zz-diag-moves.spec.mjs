// [진단용 — 결과를 받으면 지운다] '실행 문맥이 사라짐'이 진짜로 문서가 바뀐 것인지, 약속을 붙잡은 호출만 끊긴 것인지 CI에서 잰다.
import {test,expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
const T={id:'saved',title:'원래 할 일',notes:'서버 메모',due:null,status:'needsAction',taskListId:'@default',taskListTitle:'내 할 일'};
async function start(page){
  const log=[],t0=Date.now(),add=s=>log.push(`${Date.now()-t0} ${s}`);
  await page.addInitScript(()=>{const say=s=>console.log('DIAG '+s);for(const k of ['pushState','replaceState','back','forward','go']){const o=history[k];history[k]=function(...a){say(k+' '+(a[2]??a[0]??''));return o.apply(this,a)}}addEventListener('popstate',()=>say('popstate'));addEventListener('pagehide',()=>say('pagehide'))});
  page.on('console',m=>{if(m.text().startsWith('DIAG'))add(m.text())});
  page.on('request',r=>{if(r.isNavigationRequest()&&r.frame()===page.mainFrame())add('문서 요청 '+r.url())});
  await openHome(page);
  await page.route(SB+'/functions/v1/google-tasks**',r=>{const a=new URL(r.request().url()).searchParams.get('action');return r.fulfill({json:a==='links'?{links:[],meeting_links:[]}:{connected:true,authorized:true,pending_scope:'all',tasks:[T]}})});
  await page.waitForFunction(()=>window.KPTUGoogleTasks);
  await page.evaluate(()=>{window.__mark='처음 문서'});
  return {log,add};
}
const flows={
  할일:async(page,hold)=>{
    await page.evaluate(()=>window.KPTURouter.go('tasks'));await expect(page.locator('#gtTaskSection')).toBeVisible();
    return ()=>hold?page.evaluate(t=>window.KPTUGoogleTasks.openEditor(t),T):page.evaluate(t=>{void window.KPTUGoogleTasks.openEditor(t)},T);
  },
  자료실:async(page,hold)=>{
    await page.evaluate(()=>{void window.KPTURouter.go('library')});await expect(page.locator('#libraryView')).toBeVisible();
    await page.evaluate(()=>{void window.KPTURouter.go('home')});await expect(page.locator('#homeView')).toBeVisible();
    return ()=>hold?page.evaluate(async()=>{const m=await import('/app/basket-library-send.js');m.requestLibraryDocument('meeting');window.KPTURouter.go('library')}):page.evaluate(()=>{void import('/app/basket-library-send.js').then(m=>{m.requestLibraryDocument('meeting');window.KPTURouter.go('library')})});
  },
};
const N=Number(process.env.DIAG_N||100);
for(const name of Object.keys(flows))for(const hold of [true,false])for(let i=0;i<N;i++)test(`진단 ${name} ${hold?'붙잡음':'걸기만'} ${i}`,async({page})=>{
  const {log,add}=await start(page);let bad='';
  try{const act=await flows[name](page,hold);add('부름');await act();add('답 옴')}catch(e){bad=String(e).split('\n')[0];add('오류 '+bad)}
  await page.waitForTimeout(bad?1500:200);
  const mark=await page.evaluate(()=>window.__mark||'새 문서').catch(e=>'읽지 못함 '+e.message);
  console.log(`DIAGSUM ${name} ${hold?'붙잡음':'걸기만'} ${bad?'끊김':'정상'} ${mark}`);
  if(bad)console.log('DIAGLOG '+name+' | '+log.slice(-16).join(' | '));
});
