// 구글 연결에서 돌아온 화면: 로그인한 화면이 마무리를 한 번 부르고, 첫 화면은 그 결과로 그린다(지어낸 서버, 바깥 호출 없음).
import {appOrigin} from './helpers/test-origin.mjs';
import {test,expect} from '@playwright/test';
import {openSignedIn,signInWithSession} from './helpers/session-login.mjs';

const APP=`${appOrigin}/app/`,SB='https://xmlkxfjeagycwttklxjw.supabase.co',TICKET='Ab3_-'.repeat(60);
const SIZES=[{width:412,height:915},{width:1280,height:900}];

async function server(page,answer={status:200,body:{ok:true,kind:'calendar'}}){
  const s={finish:[],leaks:[],connected:false,answer};
  page.on('request',r=>{if(r.url().includes(TICKET)&&!r.url().startsWith(APP+'?'))s.leaks.push(r.url())});
  await page.route(`${SB}/**`,async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    const send=(data,status=200)=>route.fulfill({status,contentType:'application/json',headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*'},body:JSON.stringify(data??null)});
    if(req.method()==='OPTIONS')return send({});
    if(path==='/auth/v1/token')return send({access_token:'access',refresh_token:'refresh',expires_in:3600,token_type:'bearer',user:{id:'u1',email:'qa@example.org'}});
    if(path==='/auth/v1/user')return send({id:'u1',email:'qa@example.org'});
    if(path==='/functions/v1/public-policy-drive'){
      const body=req.postDataJSON();
      if(body?.action!=='finish')return send({});
      s.finish.push({ticket:body.ticket,auth:req.headers().authorization,address:page.url()});
      s.connected=s.answer.status===200;
      return send(s.answer.body,s.answer.status);
    }
    if(path==='/rest/v1/app_workspace_members')return send([{workspace_id:'w1',role:'owner',user_id:'u1',workspace:{id:'w1',slug:'private',name:'시험 공간'}}]);
    if(path==='/rest/v1/app_workspaces')return send([{id:'w1',slug:'private',name:'시험 공간'}]);
    if(path==='/functions/v1/google-calendar')return send(s.connected?{connected:true,enabled:true,email:'qa@example.org',selected:[],calendars:[],events:[]}:{connected:false,enabled:false,selected:[],calendars:[],events:[]});
    if(path==='/functions/v1/google-tasks')return send({connected:s.connected,authorized:s.connected,tasks:[]});
    if(path.startsWith('/rest/v1/')&&!path.startsWith('/rest/v1/rpc/'))return send([]);
    return send(path.startsWith('/functions/')?{}:null);
  });
  return s;
}
const notice=(page,text)=>expect(page.locator('body')).toContainText(text,{timeout:20000});

for(const size of SIZES){
  test.describe(`${size.width}px`,()=>{
    test.use({viewport:size});

    test('캘린더: 마무리 한 번 뒤 일정 화면이 연결됨으로 열린다',async({page})=>{
      const s=await server(page);
      await openSignedIn(page,`${APP}?view=calendar&google=error&reason=not_finished#gfin=${TICKET}`);
      await expect(page.locator('#appView')).toBeVisible({timeout:20000});
      await expect(page.locator('#googleAccountLabel')).toHaveText('qa@example.org',{timeout:20000});
      expect(s.finish).toEqual([{ticket:TICKET,auth:'Bearer access',address:`${APP}?view=calendar&google=error&reason=not_finished`}]);
      expect(page.url()).not.toMatch(/gfin|not_finished/);
      await expect(page.locator('body')).not.toContainText('확인하지 못했어요');
      expect(s.leaks).toEqual([]);
      await page.reload();
      await expect(page.locator('#appView')).toBeVisible({timeout:20000});
      expect(s.finish.length).toBe(1);
    });

    test('드라이브: 폰 앱이 넘긴 모양도 마무리하고 자료실에서 알린다',async({page})=>{
      const s=await server(page,{status:200,body:{ok:true,kind:'drive'}});
      await openSignedIn(page,`${APP}?google=finish&reason=drive.${TICKET}`);
      await notice(page,'Google Drive를 다시 연결했어요');
      expect(s.finish.length).toBe(1);
      expect(page.url()).not.toContain(TICKET);
      expect(s.leaks).toEqual([]);
    });

    test('다른 계정이 시작한 연결·지난 연결은 까닭을 알리고 앱은 그대로 열린다',async({page})=>{
      const s=await server(page,{status:403,body:{error:'owner_mismatch',message:'계정이 다릅니다.'}});
      await openSignedIn(page,`${APP}?view=calendar&google=error&reason=not_finished#gfin=${TICKET}`);
      await notice(page,'연결을 시작한 계정과 지금 로그인한 계정이 달라서 연결하지 않았어요.');
      await expect(page.locator('#appView')).toBeVisible();
      s.answer={status:409,body:{error:'state_used',message:'지났습니다.'}};
      await page.goto('about:blank');
      await page.goto(`${APP}?view=library&drive=error&reason=not_finished#gfin=${TICKET}`);
      await notice(page,'연결 시간이 지났어요. 처음부터 다시 눌러 주세요.');
    });
  });
}

test('로그인이 풀린 채 돌아오면 마무리하지 않고, 로그인 뒤 다시 연결하라고 알린다',async({page})=>{
  const s=await server(page);
  await page.goto(`${APP}?view=calendar&google=error&reason=not_finished#gfin=${TICKET}`);
  await expect(page).toHaveURL(/\/app\/login\/?\?return=/,{timeout:20000});
  expect(decodeURIComponent(page.url())).not.toMatch(/gfin|Ab3_/);
  await signInWithSession(page);
  await notice(page,'안 되어 있으면 다시 연결해 주세요.');
  expect(s.finish).toEqual([]);
  expect(s.leaks).toEqual([]);
});

test('바깥 브라우저는 저장하지 않고 폰 앱으로 넘긴다',async({page})=>{
  const s=await server(page);
  await page.goto(`${APP}?view=calendar&google=error&reason=not_finished&native=android#gfin=${TICKET}`);
  await expect(page.locator('#openKptuApp')).toHaveAttribute('href',`kptuwork://auth?google=finish&reason=${TICKET}`);
  await expect(page.locator('body')).toContainText('WORK ON+ 앱으로 돌아가 연결을 마무리합니다.');
  expect(page.url()).toBe(APP);
  expect(s.finish).toEqual([]);
});
