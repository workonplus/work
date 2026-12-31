const q=new URLSearchParams(location.search);
const native=q.get('native');
const p=new URLSearchParams(location.hash.replace(/^#/,''));
const isLoginCallback=location.pathname.slice(-21)==='/native-callback.html';
// S62-34: 'android-play' = 플레이 스토어 판(com.workonplus.app). 돌아갈 앱 패키지는 아래 두 값만 쓴다(주소에서 패키지를 받지 않는다).
// V67: 로그인 창은 폰 기본 브라우저(사용자마다 다름, 옛 판일 수 있음)에서 열린다. Object.hasOwn(크롬 93+)·?.는 옛 브라우저에서
// 문법·실행 오류로 이 파일 전체를 멈춰 '돌아가는 중' 글만 남겼다 — 옛 브라우저도 읽는 문법만 쓴다.
const androidPackage={android:'kr.or.kptu.work','android-play':'com.workonplus.app'};
const knownAndroid=typeof native==='string'&&Object.prototype.hasOwnProperty.call(androidPackage,native);
if(knownAndroid&&isLoginCallback){
  window.__KPTU_NATIVE_BRIDGE__=true;
  // 로그인 화면이 시작한 로그인: 코드와 번호. 앱 안 화면이 짝 값을 갖고 있어 거기서 마무리한다(runtime-client.js login).
  const code=q.get('code')||'',lr=q.get('lr');
  const codeOk=/^[A-Za-z0-9-]{16,128}$/.test(code)&&(lr===null||/^[A-Za-z0-9_-]{8,64}$/.test(lr));
  // 옛 폰 앱 위젯 로그인용. 웹은 이 봉인을 열지 않는다.
  const access=p.get('access_token')||q.get('access_token');
  const refresh=p.get('refresh_token')||q.get('refresh_token');
  // Capture in memory, then erase the callback before DOM work or any await.
  // Query support is for callback compatibility, never for an app-link fallback.
  for(const name of ['access_token','refresh_token','provider_token','provider_refresh_token','id_token','token_type','expires_in','expires_at','error','error_code','error_description','code','lr','state','payload'])q.delete(name);
  let cleaned=false;
  try{
    const query=q.toString();
    history.replaceState({},'',location.pathname+(query?'?'+query:''));
    cleaned=true;
  }catch(e){}
  const appTarget=params=>'intent://auth?'+params+'#Intent;scheme=kptuwork;package='+androidPackage[native]+';end';
  const app=location.hostname==='workonplus.com'?'WORK ON+':'복둥닷컴'; // 앱 이름(brand/faces.mjs와 같은 글자)
  document.documentElement.innerHTML='<head><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:system-ui,sans-serif;padding:28px;line-height:1.6"><h2>'+app+' 앱으로 돌아가는 중입니다.</h2><p id="handoffStatus">로그인 정보를 안전하게 전달하고 있습니다.</p><p><a id="backToApp" style="display:none;padding:12px 16px;border-radius:10px;background:#17324d;color:#fff;text-decoration:none;font-weight:700">앱으로 돌아가기</a></p></body>';
  (async()=>{
    const st=document.querySelector('#handoffStatus');
    const link=document.querySelector('#backToApp');
    const openApp=params=>{
      const target=appTarget(params);
      if(link){link.href=target;link.style.display='inline-block'}
      if(st)st.textContent='앱으로 돌아갑니다.';
      setTimeout(()=>{location.href=target},120);
    };
    try{
      if(!cleaned||!(codeOk||(access&&refresh)))throw new Error('invalid callback');
      if(codeOk)return openApp('handoff='+code+(lr?'&reason='+lr:''));
      const r=await fetch('https://xmlkxfjeagycwttklxjw.supabase.co/functions/v1/auth-handoff',{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:JSON.stringify({action:'seal',refresh_token:refresh})});
      const d=await r.json().catch(()=>({}));
      if(!r.ok||!d||typeof d.token!=='string'||!d.token)throw new Error('seal failed');
      openApp('handoff='+encodeURIComponent(d.token));
    }catch(e){
      if(st)st.textContent='로그인 정보를 전달하지 못했어요. 앱에서 새 로그인을 시작해 주세요.';
      if(link){link.removeAttribute('href');link.style.display='none'}
    }
  })();
}
