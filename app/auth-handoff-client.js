const AH_SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 로그인 세션 저장 이름은 runtime-client.js(KPTURuntime.config.sessionKey) 한 곳이 가진다. loader-v2가 runtime을 먼저 기다린다.
const ah=new URLSearchParams(location.search);
const sealed=ah.get('handoff');
// 주소에서 먼저 지우고(섞여 온 값까지), 로그인 버튼을 누른 브라우저에만 있는 표시(runtime-client.js login)가 있을 때만 이어서 받는다.
// 표시가 없으면 요청도 글도 없이 지금 로그인 그대로 둔다. 새로고침해도 같은 값을 다시 쓰지 않는다.
function scrubHandoff(){
  for(const name of ['handoff','access_token','refresh_token','provider_token','provider_refresh_token','id_token','payload','code'])ah.delete(name);
  const qs=ah.toString();
  history.replaceState({},'',location.pathname+(qs?'?'+qs:''));
  return window.KPTURuntime.login.take();
}
if(ah.has('handoff')&&scrubHandoff()){
  const status=document.querySelector('#authStatus');
  try{
    if(!sealed)throw new Error('missing handoff');
    if(status){status.textContent='로그인 정보를 앱으로 가져오는 중입니다…';status.className='status'}
    const r=await fetch(AH_SB+'/functions/v1/auth-handoff',{method:'POST',cache:'no-store',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'consume',token:sealed})});
    const d=await r.json().catch(()=>({}));
    if(!r.ok||!d?.session?.access_token||!d?.session?.refresh_token)throw new Error('handoff failed');
    const s=d.session;
    s.expires_at=s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600);
    window.KPTURuntime.session.write(s);
    if(status){status.textContent='로그인 완료';status.className='status ok'}
  }catch{
    if(status){status.textContent='로그인 정보를 전달하지 못했어요. 새 로그인을 시작해 주세요.';status.className='status error'}
  }
}
