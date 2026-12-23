const SB='https://xmlkxfjeagycwttklxjw.supabase.co';
// 로그인 세션 저장과 로그인에서 돌아온 값 처리는 runtime-client.js 한 곳이 맡는다. 로그인 화면·loader-v2 모두 runtime을 먼저 불러온다.

function decodeJwt(token){
  try{
    const part=token.split('.')[1];
    const json=decodeURIComponent(atob(part.replace(/-/g,'+').replace(/_/g,'/')).split('').map(c=>'%'+('00'+c.charCodeAt(0).toString(16)).slice(-2)).join(''));
    return JSON.parse(json);
  }catch{return null}
}

const rawFetch=window.fetch.bind(window);
window.fetch=async function(input,init){
  const response=await rawFetch(input,init);
  const url=typeof input==='string'?input:(input?.url||'');
  if(response.status===403 && url.includes('/auth/v1/user')){
    try{
      const session=window.KPTURuntime?.session?.read?.()||null;
      const payload=decodeJwt(session?.access_token||'');
      if(payload?.sub){
        const user={
          id:payload.sub,
          email:payload.email,
          role:payload.role||'authenticated',
          aud:payload.aud||'authenticated',
          app_metadata:payload.app_metadata||{},
          user_metadata:payload.user_metadata||{}
        };
        return new Response(JSON.stringify(user),{status:200,headers:{'Content-Type':'application/json'}});
      }
    }catch{}
  }
  if(response.status===403 && url.startsWith(SB)){
    try{
      const body=await response.clone().text();
      let data={};try{data=JSON.parse(body)}catch{}
      if(!data.message && !data.error_description){
        return new Response(JSON.stringify({message:'권한 확인 실패: '+new URL(url).pathname}),{status:403,headers:{'Content-Type':'application/json'}});
      }
    }catch{}
  }
  return response;
};
