(()=>{
  'use strict';
  if(window.KPTUAuth)return;
  // OPS-기능갈래미리보기: 기능 갈래 미리보기(…/app/preview/<이름>/, scripts/build-previews.mjs)에서는 그 미리보기 폴더가 앱 뿌리다
  // (로그인 화면·돌아올 주소가 운영 앱으로 새지 않게). 운영 주소에서는 전과 같이 첫 '/app/'까지.
  const rootMatch=location.pathname.match(/^(.*?\/app\/(?:preview\/[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?\/)?)/);
  const rootPath=rootMatch?rootMatch[1]:'/work/app/';
  const APP_ROOT=new URL(rootPath,location.origin).href;
  const rt=window.KPTURuntime;
  if(!rt)throw new Error('KPTURuntime is required before KPTUAuth');
  const {url:SB,key:KEY}=rt.config;
  function safeReturn(raw){if(!raw)return APP_ROOT;try{const u=new URL(raw,APP_ROOT),app=new URL(APP_ROOT);if(u.origin!==app.origin||!u.pathname.startsWith(app.pathname))return APP_ROOT;if(u.pathname.startsWith(app.pathname+'login/'))return APP_ROOT;return u.href}catch{return APP_ROOT}}
  function loginUrl(returnTo=location.href){const u=new URL('login/',APP_ROOT);u.searchParams.set('return',safeReturn(returnTo));return u.href}
  // 로그인 시작(PKCE): 짝 값은 이 브라우저에 남고(runtime-client.js login), 주소에는 그 지문과 번호만 싣는다. 폰 앱이면(nativePlatform) 앱으로 돌려보내는 페이지로 돌아온다.
  async function googleStart(returnTo=APP_ROOT){
    const {id,challenge}=await rt.login.begin();
    const platform=window.KPTUAuth.nativePlatform;
    const back=platform?new URL('native-callback.html?native='+platform,APP_ROOT):new URL(safeReturn(returnTo));
    back.hash='';
    for(const name of ['code','handoff'])back.searchParams.delete(name);
    back.searchParams.set('lr',id);
    const u=new URL(SB+'/auth/v1/authorize');
    for(const [name,value] of Object.entries({provider:'google',redirect_to:back.href,code_challenge:challenge,code_challenge_method:'s256'}))u.searchParams.set(name,value);
    return u.href;
  }
  window.KPTUAuth={APP_ROOT,safeReturn,loginUrl,googleStart};
})();
