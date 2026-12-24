// Test-only sign-in. The Web2 login screen has only the Google button, so tests start a
// session the way the Google return does: a session object is written through the runtime
// session store (here taken from the fixture's mocked token response), then the login
// page's own "already signed in" path returns to the requested screen.
// 이용자 기능 줄이기(#5071): 시험 계정은 기본이 운영자(전체 기능 + AI)다. 시험이 흉내 낸 기능 답(app_my_features 목록)에 두 키를 더해 넘긴다 —
// 앱이 받는 답만 바뀌고 요청 수·순서는 그대로다. 목록이 아닌 답(못 읽음)은 손대지 않는다. 줄인 이용자 계정을 보는 시험은 로그인 전에 asUser(page)를 부른다.
const users=new WeakSet();
export const asUser=page=>{users.add(page)};
// E2E_ACCOUNT=user로 돌리면 모든 시험이 줄인 이용자 계정으로 돈다(남긴 기능을 기존 시험으로 눌러 볼 때 쓰는 손 점검용 — CI는 쓰지 않는다).
const ALL_USERS=process.env.E2E_ACCOUNT==='user';
async function operatorAccount(page){
  if(ALL_USERS&&process.env.E2E_GATE_LOG&&!page.__gateLog){
    page.__gateLog=true;
    const {appendFileSync}=await import('node:fs');
    page.on('request',r=>{
      const m=/\/functions\/v1\/(cloud-files|gdrive-photos|onedrive-photos|photo-looks-drive|library-files|document-actions|workspace-drive|ai-assist|plant-info|meeting-ai-draft|meeting-ai-ingest)(?:\?([^#]*))?/.exec(r.url());
      if(!m)return;
      let body='';try{body=(r.postData()||'').slice(0,400).replace(/\s+/g,' ')}catch{}
      appendFileSync(process.env.E2E_GATE_LOG,JSON.stringify({fn:m[1],method:r.method(),q:m[2]||'',body})+'\n');
    });
  }
  if(ALL_USERS){
    // 손 점검: 기능 답을 늘 '줄인 이용자' 목록으로 만든다(못 읽은 답·운영자 키가 든 답도) — '모름 = 켬' 규칙에 기대어 통과하지 않게.
    await page.addInitScript(()=>{
      if(window.__e2eUserAccount)return;window.__e2eUserAccount=true;
      const send=window.fetch;
      window.fetch=async function(input,init){
        if(!String(input?.url||input).includes('/rest/v1/rpc/app_my_features'))return send.call(this,input,init);
        const response=await send.call(this,input,init).catch(()=>null);
        const list=response?.ok?await response.clone().json().catch(()=>null):null;
        const drop=['full_app','ai_no_cap','ai_on','calls'];
        return new Response(JSON.stringify(Array.isArray(list)?list.filter(k=>!drop.includes(k)):[]),{status:200,headers:{'content-type':'application/json'}});
      };
    });
    return;
  }
  if(users.has(page))return;
  await page.addInitScript(keys=>{
    if(window.__e2eOperatorAccount)return;window.__e2eOperatorAccount=true;
    const send=window.fetch;
    window.fetch=async function(input,init){
      const response=await send.call(this,input,init);
      if(!String(input?.url||input).includes('/rest/v1/rpc/app_my_features')||!response.ok)return response;
      const list=await response.clone().json().catch(()=>null);
      if(!Array.isArray(list))return response;
      return new Response(JSON.stringify([...new Set([...list,...keys])]),{status:200,headers:{'content-type':'application/json'}});
    };
  },['full_app','ai_no_cap']);
}
export async function signInWithSession(page,email='qa@example.org'){
  await operatorAccount(page);
  await page.waitForFunction(()=>location.pathname.endsWith('/app/login/')&&!!window.KPTUAuth&&!!window.KPTURuntime&&!!document.querySelector('#googleLoginBtn'));
  await page.evaluate(async address=>{
    const {url,key}=window.KPTURuntime.config;
    const response=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:address,password:'fixture'}),cache:'no-store'});
    const data=await response.json();
    data.expires_at=data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600);
    window.KPTURuntime.session.write(data);
    const target=window.KPTUAuth.safeReturn(new URLSearchParams(location.search).get('return'));
    // 이동은 이 호출이 값을 돌려준 다음 틱에 한다 — 같은 호출 안에서 바로 이동하면 이동이 먼저 확정될 때
    // 'Execution context was destroyed'로 호출 자체가 실패한다(STAB-로그인이동경합, 시험이 겹쳐 돌 때 간헐).
    // 다음 틱은 setTimeout이 아니라 MessageChannel로 잡는다: 시계를 멈춘 시험(page.clock.install·pauseAt)은 setTimeout을 돌리지 않아 이동이 영영 안 일어난다.
    const tick=new MessageChannel();tick.port1.onmessage=()=>location.replace(target);tick.port2.postMessage(0);
  },email);
}

// 로그인한 채로 바로 화면 열기(OPS-CI속도 ③, V92-CI4). 위 signInWithSession과 같은 세션을 같은 방법으로 만든다 —
// 시험이 흉내 낸 토큰 응답(/auth/v1/token)을 페이지 안에서 받아 앱의 세션 저장 함수(KPTURuntime.session.write)로 넣고,
// 요청한 화면으로 location.replace 한다. 다른 점은 로그인 화면(로그인 스크립트·CSS·앱 받기 모듈을 다 불러오는 페이지)을 거치지 않고,
// 같은 출처의 빈 문서 한 장(시험 안에서만 돌려주는 가짜 주소, 서버에 가지 않음)에 앱의 runtime-client.js 하나만 불러 한다는 것뿐이다.
// 방문 기록도 같다: 빈 문서는 replace로 바뀌므로 [이전 페이지, 요청한 화면] 그대로다(뒤로가기 시험 영향 없음).
// 로그인 화면·익명 차단·로그인으로 보내기 자체를 보는 시험은 이 도우미를 쓰지 않고 loginEntry + signInWithSession을 그대로 쓴다.
// 로그인 화면·로그인 경계 자체를 보는 시험 파일: openSignedIn으로 바꾸지 않고 로그인 화면을 그대로 거친다(tests/ci-e2e-signed-in.test.mjs가 지킴).
export const LOGIN_SCREEN_SPECS=Object.freeze([
  'public-workspace-auth.spec.mjs', // 로그인 화면·작업공간 경계
  'nonmember-access.spec.mjs',      // 로그인 화면에 가입·초대 칸이 없음을 본다
  'workspace.spec.mjs',             // 로그인 버튼이 보인 뒤 로그인
  'workspace-start.spec.mjs',       // 처음 온 사람 로그인 → 작업공간 시작
  'save-bookmarklet.spec.mjs',      // 저장 주소 → 로그인 화면 → 되돌아가기
  'startup-performance.spec.mjs',   // 로그인 화면부터 첫 화면까지 시간을 잰다
  'mcp-read-settings.spec.mjs',     // 연결 동의 화면 로그인 흐름
]);
const START_PATH='/app/__e2e-signed-in-start__';
const START_HTML='<!doctype html><meta charset="utf-8"><title>e2e</title><script src="/app/runtime-client.js"></script>';
export async function openSignedIn(page,targetUrl,email='qa@example.org'){
  const target=new URL(targetUrl);
  // 로그인 화면의 safeReturn과 같은 조건: 앱 안 주소이고 로그인 화면이 아니어야 한다(시험 실수를 바로 알리기 위해 던진다).
  if(!target.pathname.startsWith('/app/')||target.pathname.startsWith('/app/login/'))throw new Error(`openSignedIn: 앱 화면 주소가 아님: ${target.href}`);
  const start=new URL(START_PATH,target.origin).href;
  await operatorAccount(page);
  const serve=route=>route.fulfill({status:200,contentType:'text/html; charset=utf-8',body:START_HTML});
  await page.route(start,serve);
  try{
    await page.goto(start);
    await page.waitForFunction(()=>!!window.KPTURuntime);
    await page.evaluate(async ({address,href})=>{
      const {url,key}=window.KPTURuntime.config;
      const response=await fetch(url+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({email:address,password:'fixture'}),cache:'no-store'});
      const data=await response.json();
      data.expires_at=data.expires_at||Math.floor(Date.now()/1000)+(data.expires_in||3600);
      window.KPTURuntime.session.write(data);
      // 다음 틱 이동: signInWithSession과 같은 이유(실행 문맥 사라짐 경합·멈춘 시계).
      const tick=new MessageChannel();tick.port1.onmessage=()=>location.replace(href);tick.port2.postMessage(0);
    },{address:email,href:target.href});
    await page.waitForURL(url=>url.origin===target.origin&&url.pathname===target.pathname,{waitUntil:'commit'});
  }finally{
    await page.unroute(start,serve);
  }
}
