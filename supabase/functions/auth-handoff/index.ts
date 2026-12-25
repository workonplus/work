import { isDelegatedToken, tokenClaims } from "../_shared/delegated-token-guard.mjs";
import { openBox, sealBox } from "../_shared/sealed-box.mjs";
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SB = Deno.env.get('SUPABASE_URL')!;
const SERVICE = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
// No fallback to the service key: a missing public key is a setup error, and the service key never goes to Auth calls made for a user.
const ANON = Deno.env.get('SUPABASE_ANON_KEY') || '';
const ORIGINS = new Set([
  'https://desk.bokdoong.com',
  'https://work.bokdoong.com',
  // Pages 주소(저장소 단체 이전 뒤, 정확한 출처 하나).
  'https://workonplus.github.io',
  'https://bokdoong.com',
  // DOMAIN-nojoplus 1단계: 새 Web2 주소. 정확한 출처 하나만 더한다(www·하위 주소 없음).
  'https://nojoplus.com',
  // DOMAIN-workonplus 1단계: WORK ON+ 주소. 정확한 출처 하나만 더한다(www·하위 주소 없음).
  'https://workonplus.com'
]);
const TTL = 5 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NONCE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const cors = {
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Vary': 'Origin'
};

// 봉인 이름표. 이미 나간 봉인이 열려야 하므로 바꾸지 않는다(시험으로 고정).
const LABEL = 'kptu-auth-handoff-v1:';
// version 2 봉인(확인 값 없는 봉인)을 받는다.
const LEGACY_OPEN = true;
// 위젯 로그인 발급은 방금 갱신한 로그인으로만: 접근 열쇠가 만들어진 지 120초 안(시계 차이는 앞으로 60초까지).
const FRESH_SECONDS = 120;
const AHEAD_SECONDS = 60;
// 앱이 만든 확인 값: 지문(SHA-256 base64url, 43자)을 봉인에 넣고, 원래 값을 함께 내야 열린다.
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;
const seal = (obj: unknown) => sealBox(LABEL, SERVICE, obj);
const open = (token: string) => openBox(LABEL, SERVICE, token);
// 기록에는 길 이름만 싣는다(사람·열쇠·봉인 없음).
const note = (path: string) => console.log(JSON.stringify({ fn: 'auth-handoff', path }));
async function fingerprint(value: string) {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)));
  let raw = ''; for (const b of digest) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0; for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Bound the entire RPC, including reading its body. An aborted/unknown result
// is never retried here: the DB may already have committed the nonce claim.
async function consumeNonce(p: { nonce: string; sub: string; exp: number }) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);
  try {
    const response = await fetch(SB + '/rest/v1/rpc/app_consume_auth_handoff', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + SERVICE, apikey: SERVICE, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_nonce: p.nonce, p_subject: p.sub, p_expires_at: new Date(p.exp).toISOString() }),
      signal: controller.signal
    });
    const result = response.ok ? await response.json() : null;
    return !controller.signal.aborted && result === true;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

Deno.serve(async req=>{
  const origin = req.headers.get('Origin');
  const allowed = origin !== null && ORIGINS.has(origin);
  const headers = allowed ? { ...cors, 'Access-Control-Allow-Origin': origin } : cors;
  const reply = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers });
  const fail = (error: string, status: number) => reply({ error, message: '새 로그인을 시작해 주세요.' }, status);
  if (!allowed) return fail('origin_not_allowed', 403);
  if(req.method==='OPTIONS') return new Response('ok',{headers});
  if(req.method!=='POST') return fail('method_not_allowed', 405);
  if(!SB||!SERVICE||!ANON) return reply({ error: 'server_misconfigured', message: '로그인 전달 설정을 확인해 주세요.' }, 500);
  try{
    const body=await req.json().catch(()=>({}));
    if(body?.action==='seal'){
      if(!LEGACY_OPEN) return fail('invalid_request',400);
      const auth=req.headers.get('authorization')||'';
      const access=/^Bearer\s+(\S+)$/i.exec(auth)?.[1];
      if(!access||typeof body.refresh_token!=='string'||!body.refresh_token||body.refresh_token.length>16384) return fail('invalid_request',400);
      const ur=await fetch(SB+'/auth/v1/user',{headers:{Authorization:'Bearer '+access,apikey:ANON}});
      if(!ur.ok) return fail('authentication_failed',401);
      const user=await ur.json();
      if(typeof user?.id!=='string'||!UUID.test(user.id)) return fail('authentication_failed',401);
      if(isDelegatedToken(access)) return fail('authentication_failed',401);
      const now=Date.now();
      const token=await seal({version:2,nonce:crypto.randomUUID(),sub:user.id,rt:body.refresh_token,iat:now,exp:now+TTL});
      note('legacy_seal');
      return reply({token});
    }
    // 폰 앱 위젯 자동 로그인(docs/design/phone-widget-auth.md 12절). 로그인된 웹 화면(앱 안)이 자기 접근 토큰으로
    // 같은 사용자의 '새 세션'(위젯 전용, 웹 세션과 다른 새로고침 토큰 줄기)을 만들어 seal과 같은 봉인으로만 돌려받는다.
    // 원문 토큰은 응답에 없다. 봉인은 consume(1회용 nonce·5분)으로만 열리고, 앱이 만든 확인 값의 지문을 받았으면 그 값이 함께 와야 열린다. 사용자 id는 Auth가 확인한 값만 쓴다.
    if(body?.action==='widget_seal'){
      const auth=req.headers.get('authorization')||'';
      const access=/^Bearer\s+(\S+)$/i.exec(auth)?.[1];
      if(!access) return fail('invalid_request',400);
      const ur=await fetch(SB+'/auth/v1/user',{headers:{Authorization:'Bearer '+access,apikey:ANON}});
      if(!ur.ok) return fail('authentication_failed',401);
      const user=await ur.json();
      if(typeof user?.id!=='string'||!UUID.test(user.id)||user?.is_anonymous===true||
         typeof user?.email!=='string'||!user.email||user.email.length>320) return fail('authentication_failed',401);
      if(isDelegatedToken(access)) return fail('authentication_failed',401);
      // 링크를 만들기 전에 본다: 방금 갱신한 로그인인지, 확인 값 지문의 모양이 맞는지.
      const issued=tokenClaims(access)?.iat;
      const age=Math.floor(Date.now()/1000)-issued;
      if(!Number.isSafeInteger(issued)||age>FRESH_SECONDS||age<-AHEAD_SECONDS) return fail('fresh_login_needed',401);
      const bound=body.challenge!==undefined&&body.challenge!==null;
      if(bound&&(typeof body.challenge!=='string'||!CHALLENGE.test(body.challenge))) return fail('invalid_request',400);
      if(!bound&&!LEGACY_OPEN) return fail('invalid_request',400);
      const gl=await fetch(SB+'/auth/v1/admin/generate_link',{method:'POST',headers:{Authorization:'Bearer '+SERVICE,apikey:SERVICE,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',email:user.email})});
      const g=await gl.json().catch(()=>({}));
      const hashed=typeof g?.hashed_token==='string'?g.hashed_token:g?.properties?.hashed_token;
      const linkUser=typeof g?.id==='string'?g.id:g?.user?.id;
      if(!gl.ok||typeof hashed!=='string'||!hashed||hashed.length>1024||linkUser!==user.id) return fail('widget_session_failed',502);
      const vr=await fetch(SB+'/auth/v1/verify',{method:'POST',headers:{apikey:ANON,'Content-Type':'application/json'},body:JSON.stringify({type:'magiclink',token_hash:hashed})});
      const v=await vr.json().catch(()=>({}));
      if(!vr.ok||v?.user?.id!==user.id||typeof v?.refresh_token!=='string'||!v.refresh_token||v.refresh_token.length>16384)
        return fail('widget_session_failed',502);
      const now=Date.now();
      const base={nonce:crypto.randomUUID(),sub:user.id,rt:v.refresh_token,iat:now,exp:now+TTL};
      const token=await seal(bound?{version:3,...base,ch:body.challenge}:{version:2,...base});
      if(!bound) note('legacy_widget_seal');
      return reply({token});
    }
    if(body?.action==='consume'){
      if(typeof body.token!=='string'||!body.token||body.token.length>32768) return fail('invalid_handoff',400);
      const p=await open(body.token);
      const now=Date.now();
      // v1 is deliberately rejected. Claims come only from authenticated
      // ciphertext and the Auth user endpoint, never client user/workspace IDs.
      const bound=p?.version===3;
      if(!(bound||(p?.version===2&&LEGACY_OPEN))||typeof p.nonce!=='string'||!NONCE.test(p.nonce)||
         typeof p.sub!=='string'||!UUID.test(p.sub)||typeof p.rt!=='string'||!p.rt||p.rt.length>16384||
         !Number.isSafeInteger(p.iat)||!Number.isSafeInteger(p.exp)||p.iat<=0||
         p.exp<=now||p.iat>now+60000||p.exp<=p.iat||p.exp-p.iat>TTL||p.exp>now+TTL)
        return fail('invalid_handoff',401);
      // 확인 값은 한 번 쓰기 표에 적기 전에 본다. 틀리면 표를 건드리지 않는다.
      // 확인 값을 낸 앱에는 지문 없는 봉인을 열어 주지 않는다(검사를 건너뛰는 길이 없게). 옛 앱은 확인 값을 내지 않는다.
      if(!bound&&body.verifier!==undefined) return fail('invalid_handoff',401);
      if(bound){
        if(typeof p.ch!=='string'||!CHALLENGE.test(p.ch)||typeof body.verifier!=='string'||!VERIFIER.test(body.verifier)||
           !sameText(await fingerprint(body.verifier),p.ch)) return fail('invalid_handoff',401);
      }
      if(!await consumeNonce(p)) return fail('handoff_unavailable',401);
      // A committed claim is never undone, even on expiry, Auth failure,
      // mismatched subject, or response loss. Start a new login instead.
      if(p.exp<=Date.now()) return fail('invalid_handoff',401);
      const tr=await fetch(SB+'/auth/v1/token?grant_type=refresh_token',{method:'POST',headers:{apikey:ANON,'Content-Type':'application/json'},body:JSON.stringify({refresh_token:p.rt})});
      const d=await tr.json().catch(()=>({}));
      if(!tr.ok||d?.user?.id!==p.sub||typeof d?.access_token!=='string'||!d.access_token||
         typeof d?.refresh_token!=='string'||!d.refresh_token) return fail('authentication_failed',401);
      note(bound?'bound_consume':'legacy_consume');
      return reply({session:d});
    }
    return fail('invalid_request',400);
  }catch{
    return fail('handoff_failed',400);
  }
});
