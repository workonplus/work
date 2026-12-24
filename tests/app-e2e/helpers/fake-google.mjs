// 시험용 구글 로그인: 로그인 버튼이 가는 주소를 받아 구글 화면 대신 돌아올 주소에 code를 붙여 돌려보내고, 코드 내기(grant_type=pkce)에 답한다.
// Supabase Auth처럼 짝 값의 지문이 맞을 때만 한 번 답한다. 각 시험의 SB 흉내보다 뒤에 부른다(나중에 건 길이 먼저 받음).
import {createHash,randomUUID} from 'node:crypto';

const AUTH='https://xmlkxfjeagycwttklxjw.supabase.co/auth/v1/';
const s256=value=>createHash('sha256').update(value).digest('base64url');
/** auto=false면 구글 자리에 빈 장을 두고 머문다(뒤로가기·여러 탭 시험). backs = 돌아올 주소들. */
export async function fakeGoogle(page,user,{auto=true}={}){
  const seen={asked:[],backs:[],posts:[],codes:new Map()};
  await page.route(AUTH+'authorize**',route=>{
    const asked=new URL(route.request().url()).searchParams,code=randomUUID(),back=new URL(asked.get('redirect_to'));
    seen.asked.push(asked);seen.codes.set(code,asked.get('code_challenge'));
    back.searchParams.set('code',code);back.searchParams.sort();
    seen.backs.push(back.href);
    const go=auto?`<script>location.replace(${JSON.stringify(back.href)})</script>`:'';
    return route.fulfill({status:200,contentType:'text/html',body:`<!doctype html><title>fake google</title>${go}`});
  });
  await page.route(AUTH+'token?grant_type=pkce',route=>{
    const body=route.request().postDataJSON(),ok=seen.codes.get(body.auth_code)===s256(body.code_verifier);
    seen.posts.push({...body,at:page.url()});seen.codes.delete(body.auth_code);
    return route.fulfill(ok?{status:200,contentType:'application/json',body:JSON.stringify({access_token:'pkce-access',refresh_token:'pkce-refresh',expires_in:3600,token_type:'bearer',user})}
      :{status:400,contentType:'application/json',body:'{"message":"synthetic-private"}'});
  });
  return seen;
}
/** 로그인 확인이 끝나 버튼에 동작이 붙은 뒤에 누른다. */
export async function pressGoogle(page){
  await page.waitForFunction(()=>!!document.querySelector('#googleLoginBtn')?.onclick);
  await page.locator('#googleLoginBtn').click();
}
