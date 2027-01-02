(()=>{
  'use strict';
  const $=s=>document.querySelector(s);
  const params=new URLSearchParams(location.search);
  const returnTo=window.KPTUAuth.safeReturn(params.get('return'));
  function status(message,type=''){const el=$('#authStatus');if(!el)return;el.textContent=message||'';el.className='status'+(type?' '+type:'')}
  function goBack(){location.replace(returnTo)}
  async function init(){
    // SEC-기능PIN잠금 ②: PIN을 잊었을 때 '구글로 다시 로그인'은 again=1로 온다 — 로그인돼 있어도 돌려보내지 않고 다시 로그인하게 한다(서버가 최근 로그인을 본다).
    if(!params.has('again')&&await window.KPTURuntime.session.ensure()){goBack();return}
    // 로그인이 끝난 기기에 남은 작은 사진 사본을 지운다(나갈 때 못 다 지운 것까지 — app/loader-v2.js leaveAfterClear가 먼저 지운다). 잠깐 끊긴 것뿐이면 그대로.
    if(!window.KPTURuntime.session.read())import('../od-thumb-cache.js').then(()=>window.ODThumbCache.clearAll()).catch(()=>{});
    const btn=$('#googleLoginBtn'),unlock=()=>{btn.disabled=false};
    btn.onclick=async()=>{
      btn.disabled=true;status('Google 로그인으로 이동합니다…');
      // 폰 앱은 바깥 브라우저가 열리고 이 화면이 남으므로 잠깐 뒤 다시 누를 수 있게 한다.
      try{location.href=await window.KPTUAuth.googleStart(returnTo);setTimeout(unlock,3000)}
      catch{unlock();status('로그인을 시작하지 못했어요. 브라우저에서 이 사이트의 데이터 저장(쿠키)을 허용한 뒤 다시 눌러 주세요.','error')}
    };
    window.addEventListener('pageshow',unlock); // 뒤로 와서 다시 누르기
  }
  init().catch(err=>status(err.message||String(err),'error'));
})();
