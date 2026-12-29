(()=>{
  if(window.KPTURuntime)return;
  const config={
    url:'https://xmlkxfjeagycwttklxjw.supabase.co',
    key:'sb_publishable_X-0lXJztIQUriUidBZ1PLQ_QemTRSpA',
    sessionKey:'kptu_collab_session_v1',
    loginKey:'kptu_login_pending_v1',
    timeoutMs:15000
  };
  let refreshPromise=null;
  let sessionEpoch=0;
  let bootContext=null;
  const mutationFlights=new Map();
  const getFlights=new Map();

  class RuntimeError extends Error{
    constructor(message,{status=0,code='request_failed',retryable=false,cause=null,retryAfter=null,serverCode=''}={}){
      super(message);
      this.name='KPTURuntimeError';
      this.status=status;
      this.code=code;
      this.retryable=retryable;
      if(retryAfter!==null)this.retryAfter=retryAfter;
      // 서버 답의 짧은 오류 이름(error 칸, 예: no_material). 모양이 맞을 때만(글자·숫자·밑줄 64자) — 화면이 오류 글 대신 이름으로 판단한다(S68-49).
      if(serverCode)this.serverCode=serverCode;
      if(cause)this.cause=cause;
    }
  }

  // Provider-backed File handles can fail only when fetch reads the body on Android.
  // Make one in-memory copy immediately before upload; never cache copies here.
  async function copyUploadFile(file){
    try{
      const buffer=await file.arrayBuffer();
      return new File([buffer],file.name,{type:file.type,lastModified:file.lastModified});
    }catch(cause){
      throw new RuntimeError('파일을 읽지 못했어요. 파일을 다시 선택해 주세요.',{code:'file_read_failed',retryable:false,cause});
    }
  }

  function read(){
    try{return JSON.parse(localStorage.getItem(config.sessionKey)||'null')}catch{return null}
  }
  function sessionOwner(value=read()){return value?.user?.id||''}
  // Per-owner display caches ("<prefix><name>:<owner id>") are dropped when the signed-in owner changes or signs out.
  const OWNER_CACHE_PREFIX='kptu_owner_cache:';
  function clearOwnerCaches(keepOwner=''){
    try{
      for(let i=localStorage.length-1;i>=0;i--){const k=localStorage.key(i);if(k&&k.startsWith(OWNER_CACHE_PREFIX)&&!(keepOwner&&k.endsWith(':'+keepOwner)))localStorage.removeItem(k)}
    }catch{}
  }
  // 지금 로그인한 사람의 사본 하나를 읽기만 한다(요청 4823 — 홈이 일정 화면의 저장본을 먼저 보일 때). 없거나 막혔으면 null.
  function readOwnerCache(name){const owner=sessionOwner();if(!owner)return null;try{return JSON.parse(localStorage.getItem(OWNER_CACHE_PREFIX+name+':'+owner)||'null')}catch{return null}}
  // 요청 4992: 폰 앱에 지금 로그인한 사람의 id(또는 없음)만 알린다 — 앱 쪽 로그인(위젯·뒤에서 올리기·공유 저장)이 다른 사람으로 남지 않게.
  // 로그아웃은 이 자리(세션 쓰기)에서 바로 나가므로 인터넷이 없어도, 로그인 화면을 못 열어도 전해진다. 토큰·메일은 보내지 않는다.
  let toldApp=null;
  function tellApp(value=read()){
    if(!/KPTUAndroid/i.test(window.navigator?.userAgent||''))return;
    const id=value?(sessionOwner(value)||tokenOwner(value.access_token)):'none';
    if(!id||id===toldApp)return;
    try{window.KPTUAppShell.postMessage('widget:user:'+id);toldApp=id}catch{/* 다리가 없는 옛 앱·바깥 화면 */}
  }
  function tokenOwner(token){
    try{const id=JSON.parse(atob(String(token).split('.')[1].replace(/-/g,'+').replace(/_/g,'/')))?.sub;return typeof id==='string'?id:''}catch{return ''}
  }
  tellApp();
  function matchesSessionSnapshot(expected){
    const latest=read();
    return !!latest&&latest.access_token===expected?.access_token&&latest.refresh_token===expected?.refresh_token;
  }
  // 기다리는 로그인(PKCE, PC 파일 올리기 앱과 같은 방식): 로그인 버튼을 누른 브라우저(또는 폰 앱 안 화면)가 만든 한 번짜리 짝 값 [{id,v,t}].
  // 돌아온 코드는 짝 값과 함께 내야만 로그인이 된다. 10분, 최대 네 줄(탭마다 하나). 내용·계정은 없다.
  const LOGIN_MS=10*60*1000,LOGIN_MAX=4;
  const LOGIN_CODE=/^[A-Za-z0-9-]{16,128}$/,LOGIN_ID=/^[A-Za-z0-9_-]{8,64}$/;
  const RETURN_QUERY=['code','lr','handoff','error','error_code','error_description'];
  const RETURN_HASH=['access_token','refresh_token','provider_token','provider_refresh_token','id_token','expires_in','expires_at','token_type','error','error_code','error_description','sb'];
  const base64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const randomText=size=>base64url(crypto.getRandomValues(new Uint8Array(size)));
  function pendingLogins(){
    let rows=null;
    try{rows=JSON.parse(localStorage.getItem(config.loginKey)||'null')}catch{}
    return Array.isArray(rows)?rows.filter(row=>typeof row?.id==='string'&&typeof row.v==='string'&&Math.abs(Date.now()-row.t)<=LOGIN_MS):[];
  }
  // 저장하지 못하면 던진다: 짝 값 없이 떠나면 돌아와도 로그인되지 않으므로 부르는 쪽이 이동하지 않는다.
  async function loginBegin(){
    const id=randomText(16),v=randomText(32);
    const challenge=base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))));
    const rows=[...pendingLogins(),{id,v,t:Date.now()}].slice(-LOGIN_MAX);
    localStorage.setItem(config.loginKey,JSON.stringify(rows));
    return {id,challenge};
  }
  function pendingDrop(id){
    const rows=pendingLogins().filter(row=>row.id!==id);
    try{
      if(rows.length)localStorage.setItem(config.loginKey,JSON.stringify(rows));
      else localStorage.removeItem(config.loginKey);
    }catch{}
  }
  // 로그인에서 돌아온 칸을 꺼내고 주소에서 지운다(다른 칸과 다른 # 값은 그대로). # 뒤에 실린 열쇠는 읽지 않고 지우기만 한다.
  // 브라우저는 ?code=&lr=, 폰 앱은 정해진 두 칸 ?handoff=<코드>&reason=<번호>로 넘긴다.
  function takeReturn(){
    if(typeof location==='undefined'||typeof history==='undefined')return null;
    const q=new URLSearchParams(location.search||''),h=new URLSearchParams((location.hash||'').replace(/^#/,''));
    const fromApp=q.has('handoff');
    const back={code:q.get(fromApp?'handoff':'code')||'',id:q.get(fromApp?'reason':'lr')};
    const strip=(params,names)=>{const found=names.filter(name=>params.has(name));for(const name of found)params.delete(name);return found.length>0};
    const queryChanged=strip(q,fromApp?[...RETURN_QUERY,'reason']:RETURN_QUERY),hashChanged=strip(h,RETURN_HASH);
    if(!queryChanged&&!hashChanged)return null;
    const query=queryChanged?q.toString():location.search.replace(/^\?/,''),hash=hashChanged?h.toString():location.hash.replace(/^#/,'');
    history.replaceState({},'',location.pathname+(query?'?'+query:'')+(hash?'#'+hash:''));
    return back;
  }
  // 코드와 짝 값을 한 번 낸다. 오류 원문은 화면·콘솔에 싣지 않는다.
  async function exchangeCode(code,verifier){
    try{
      const r=await fetchWithTimeout(config.url+'/auth/v1/token?grant_type=pkce',{
        method:'POST',
        headers:{apikey:config.key,'Content-Type':'application/json'},
        body:JSON.stringify({auth_code:code,code_verifier:verifier}),
        cache:'no-store',
        referrerPolicy:'no-referrer'
      });
      const d=await dataWithin(r);
      if(!r.ok)return {refused:!retryableStatus(r.status)};
      if(!d?.access_token||!d.refresh_token||!d.user?.id)return {};
      const expires_in=Number(d.expires_in)||3600;
      return {session:{access_token:d.access_token,refresh_token:d.refresh_token,expires_in,expires_at:d.expires_at||Math.floor(Date.now()/1000)+expires_in,token_type:d.token_type||'bearer',user:d.user}};
    }catch{return {}}
  }
  // 돌아온 로그인을 끝낸다. 이 브라우저가 시작한 로그인이 아니면(짝 값 없음) 요청도 글도 없이 지금 로그인 그대로 둔다.
  async function finishLogin(){
    try{
      const back=takeReturn();
      if(!back||!LOGIN_CODE.test(back.code)||(back.id!==null&&!LOGIN_ID.test(back.id)))return false;
      // 번호가 있으면 그 줄 하나만, 한 번만. 돌아오는 길에 번호 칸이 빠졌으면 이 브라우저의 짝 값을 새것부터 내 본다(맞지 않는 짝은 서버가 거절한다).
      const rows=pendingLogins().filter(row=>back.id===null||row.id===back.id).reverse();
      if(back.id!==null)pendingDrop(back.id);
      for(const row of rows){
        const got=await exchangeCode(back.code,row.v);
        if(got.session){pendingDrop(row.id);write(got.session);return true}
        if(!got.refused)return false;
      }
    }catch{}
    return false;
  }
  function write(value){
    const before=read();
    const beforeOwner=sessionOwner(before);
    const afterOwner=value?.user?.id||'';
    if(value)localStorage.setItem(config.sessionKey,JSON.stringify(value));
    else localStorage.removeItem(config.sessionKey);
    // 로그아웃·세션 끝남이면 기다리는 로그인도 지운다. 지울 세션이 없던 부름(다른 탭의 늦은 401)은 지금 하고 있는 로그인을 건드리지 않는다.
    if(!value&&before)try{localStorage.removeItem(config.loginKey)}catch{}
    tellApp(value||null);
    if(beforeOwner!==afterOwner){
      clearOwnerCaches(afterOwner);
      sessionEpoch+=1;
      getFlights.clear();
      bootContext=null;
    }
    window.dispatchEvent(new CustomEvent('kptu:session-changed',{detail:{session:value||null,epoch:sessionEpoch}}));
    return value||null;
  }
  function contextRead(){return bootContext}
  function contextSet(next){
    const owner=sessionOwner();
    if(!next?.user?.id||!next?.workspace?.id||next.user.id!==owner)return null;
    bootContext={user:next.user,membership:next.membership||null,workspace:next.workspace};
    return bootContext;
  }
  function contextClear(){bootContext=null;return null}
  function timeoutError(cause){
    return new RuntimeError('요청 시간이 초과되었습니다. 다시 시도해 주세요.',{code:'timeout',retryable:true,cause});
  }
  function networkError(cause){
    return new RuntimeError('네트워크 연결을 확인한 뒤 다시 시도해 주세요.',{code:'network_error',retryable:true,cause});
  }
  async function fetchWithTimeout(url,options={},timeoutMs=config.timeoutMs){
    const controller=new AbortController();
    const upstream=options.signal;
    const onAbort=()=>controller.abort();
    if(upstream){
      if(upstream.aborted)controller.abort();
      else upstream.addEventListener('abort',onAbort,{once:true});
    }
    const timer=Number(timeoutMs)>0?setTimeout(()=>controller.abort(),Number(timeoutMs)):null;
    try{
      return await fetch(url,{...options,signal:controller.signal});
    }catch(e){
      if(upstream?.aborted)throw new RuntimeError('화면을 떠나 요청을 거뒀어요.',{code:'aborted',retryable:true,cause:e});
      if(controller.signal.aborted)throw timeoutError(e);
      if(e?.name==='AbortError')throw timeoutError(e);
      throw networkError(e);
    }finally{
      if(timer)clearTimeout(timer);
      upstream?.removeEventListener?.('abort',onAbort);
    }
  }
  // 요청 5426: 표 읽기의 여벌 — 읽기 하나가 서버에서 막히면 그것을 기다리는 화면 전체가 멈춘다. SPARE_MS 안에 답이 없으면 같은 읽기를 한 번 더 보내 먼저 온 답을 쓰고,
  // 연결 끊김·5xx면 바로 한 번 더. 기다리는 한도(timeoutMs)는 그대로, GET에만 쓴다(readOnly 표시가 붙은 POST에는 초안 지우기 같은 쓰기도 있다). 늦어서 겹쳐 보내는 것은 앱 전체에 SPARE_MAX개까지(바쁜 서버에 더 얹지 않게).
  const SPARE_MS=3000,SPARE_MAX=2;let spares=0;
  function withSpare(url,options,timeoutMs){
    const upstream=options.signal;
    return new Promise((done,fail)=>{
      const tries=new Set();let sent=0,timer=0,over=false;
      const settle=(end,value,mine)=>{if(over)return;over=true;clearTimeout(timer);upstream?.removeEventListener?.('abort',leave);for(const t of tries)if(t!==mine)t.abort();end(value)};
      const leave=()=>{for(const t of tries)t.abort()};
      const go=late=>{
        const mine=new AbortController();sent++;tries.add(mine);if(late)spares++;
        const end=()=>{tries.delete(mine);if(late)spares--};
        const again=()=>{if(over)return true;if(sent<2&&!upstream?.aborted){clearTimeout(timer);go(false);return true}return tries.size>0};
        fetchWithTimeout(url,{...options,signal:mine.signal},timeoutMs).then(r=>{end();if(r.status>=500&&again()){try{r.body?.cancel?.()?.catch?.(()=>{})}catch{}return}settle(done,r,mine)},e=>{end();if(e?.code==='network_error'&&again())return;settle(fail,e,mine)});
      };
      upstream?.addEventListener?.('abort',leave,{once:true});
      go(false);if(upstream?.aborted)leave();
      timer=setTimeout(()=>{if(!over&&sent<2&&spares<SPARE_MAX)go(true)},SPARE_MS);
    });
  }
  // LOAD-끝있는불러오기(S51-29): 응답 머리를 받은 뒤 본문 읽기도 같은 시간 한도 안에서 끝낸다(전에는 한도 밖이라 멈추면 같은 GET 합치기까지 끝없이 기다림).
  function dataWithin(r,timeoutMs=config.timeoutMs){
    const ms=Number(timeoutMs);
    if(!(ms>0))return responseData(r);
    let timer=null;
    const late=new Promise((_,fail)=>{timer=setTimeout(()=>{fail(timeoutError());try{r.body?.cancel?.()?.catch?.(()=>{})}catch{}},ms)});
    return Promise.race([responseData(r),late]).finally(()=>clearTimeout(timer));
  }
  async function responseData(r){
    const text=await r.text();
    if(!text)return null;
    try{return JSON.parse(text)}catch{return text}
  }
  function responseMessage(data,status){
    return data?.message||data?.error_description||data?.hint||data?.error||('요청 실패 '+status);
  }
  function retryableStatus(status){
    return status===408||status===425||status===429||status>=500;
  }
  function sessionRequired(message='로그인이 필요합니다.'){
    return new RuntimeError(message,{status:401,code:'session_required',retryable:false});
  }
  function mutationBodyKey(body){
    if(body===null||body===undefined)return '';
    // 파일 그대로 보내는 몸통(녹음 전사 올리기): 이름·크기·종류·시각으로만 구분한다.
    if(typeof Blob!=='undefined'&&body instanceof Blob)return JSON.stringify(['blob',body.name||'',Number(body.size)||0,body.type||'',Number(body.lastModified)||0]);
    if(body instanceof FormData){
      const parts=[];
      for(const [key,value] of body.entries()){
        if(typeof value==='string')parts.push([key,'text',value]);
        else parts.push([key,'blob',value.name||'',Number(value.size)||0,value.type||'',Number(value.lastModified)||0]);
      }
      return JSON.stringify(parts);
    }
    try{return JSON.stringify(body)}catch{return null}
  }
  function getKey(path,{method='GET',auth=true,headers={},expectedSessionEpoch=null}={}){
    const verb=String(method||'GET').toUpperCase();
    if(verb!=='GET')return null;
    const headerKey=JSON.stringify(Object.entries(headers||{}).sort(([a],[b])=>a.localeCompare(b)));
    return [sessionEpoch,path,auth?'auth':'anon',headerKey,expectedSessionEpoch==null?'default':'session:'+expectedSessionEpoch].join('\n');
  }
  function mutationKey(path,{method='GET',body=null,prefer='',auth=true,headers={},expectedSessionEpoch=null}={}){
    const verb=String(method||'GET').toUpperCase();
    if(!['POST','PUT','PATCH','DELETE'].includes(verb))return null;
    const bodyKey=mutationBodyKey(body);
    if(bodyKey===null)return null;
    const headerKey=JSON.stringify(Object.entries(headers||{}).sort(([a],[b])=>a.localeCompare(b)));
    return [verb,path,auth?'auth':'anon',prefer||'',headerKey,bodyKey,expectedSessionEpoch==null?'default':'session:'+expectedSessionEpoch].join('\n');
  }

  async function refresh(){
    if(refreshPromise)return refreshPromise;
    const current=read();
    if(!current?.refresh_token)return false;
    refreshPromise=(async()=>{
      try{
        const r=await fetchWithTimeout(config.url+'/auth/v1/token?grant_type=refresh_token',{
          method:'POST',
          headers:{apikey:config.key,'Content-Type':'application/json'},
          body:JSON.stringify({refresh_token:current.refresh_token}),
          cache:'no-store'
        });
        const data=await dataWithin(r);
        if(!r.ok){
          if([400,401,403].includes(r.status)){
            if(matchesSessionSnapshot(current))write(null);
            return false;
          }
          throw new RuntimeError(responseMessage(data,r.status),{status:r.status,code:'session_refresh_failed',retryable:retryableStatus(r.status)});
        }
        const next=data||{};
        next.expires_at=next.expires_at||Math.floor(Date.now()/1000)+(next.expires_in||3600);
        if(!matchesSessionSnapshot(current))return false;
        write(next);
        return next;
      }catch(e){
        if(e instanceof RuntimeError&&e.code==='session_refresh_failed')throw e;
        throw new RuntimeError('로그인을 잠깐 이어 가지 못했어요. 다시 해 주세요.',{
          status:e?.status||0,
          code:'session_refresh_failed',
          retryable:true,
          cause:e
        });
      }finally{refreshPromise=null}
    })();
    return refreshPromise;
  }
  async function ensure(){
    await loginReady; // 로그인에서 막 돌아왔으면 그 처리가 끝난 뒤에 답한다(끝났으면 바로 지나감).
    const current=read();
    if(!current)return false;
    if((current.expires_at||0)<Math.floor(Date.now()/1000)+60)return !!(await refresh());
    return true;
  }
  // Opted-in editors bind retries to the authentication generation that started the save.
  // This cancels future requests/returned results, not writes already received by a server.
  function checkRequestSession(expectedSessionEpoch){
    if(expectedSessionEpoch!=null&&expectedSessionEpoch!==sessionEpoch)throw new RuntimeError('로그인 상태가 바뀌어 요청을 중단했습니다.',{code:'session_changed',retryable:false});
  }
  // 쓰기 기록(메모리만): 길마다 끝난 쓰기 수·가는 중인 쓰기. 쓰기가 끝난 뒤의 읽기는 앞 읽기에 붙지 않고(writeTurn), freshRead의 on이 writes로 본다(ARCHITECTURE.md 읽기 차례).
  const writeLog=new Map();let writeTurn=0;
  function writes(match){let turn=0;const going=[];for(const [name,w] of writeLog)if(match.test(name)){turn+=w.turn;going.push(...w.going)}return {turn,going}}
  function apiRequest(path,options={}){
    if(options.readOnly||String(options.method||'GET').toUpperCase()==='GET')return sendVia(path,options);
    const name=path.split('?')[0].split('/').slice(0,5).join('/'),log=writeLog.get(name)||{turn:0,going:new Set()};writeLog.set(name,log);
    const flight=sendVia(path,options).finally(()=>{log.turn++;writeTurn++;log.going.delete(flight)});
    log.going.add(flight);return flight;
  }
  const sendVia=(path,options={})=>turns?turns.request(path,options):sendNow(path,options);
  async function sendNow(path,{method='GET',body=null,prefer='',auth=true,headers={},timeoutMs=config.timeoutMs,refreshSession=true,expectedSessionEpoch=null,keepalive=false,readOnly=false,signal=null,back=false}={}){
    checkRequestSession(expectedSessionEpoch);
    if(back){await quiet();if(signal?.aborted)throw new RuntimeError('화면을 떠나 요청을 거뒀어요.',{code:'aborted',retryable:true});checkRequestSession(expectedSessionEpoch)}
    if(auth&&refreshSession){
      let ensured;
      try{ensured=await ensure()}catch(e){checkRequestSession(expectedSessionEpoch);throw e}
      checkRequestSession(expectedSessionEpoch);
      if(!ensured)throw sessionRequired();
    }
    const requestEpoch=sessionEpoch;
    const url=path.startsWith('http')?path:config.url+path;
    const rawBody=body instanceof FormData||(typeof Blob!=='undefined'&&body instanceof Blob);
    const requestBody=body===null?null:(rawBody?body:JSON.stringify(body));

    async function request(){
      checkRequestSession(expectedSessionEpoch);
      const current=read();
      if(auth&&!current?.access_token)throw sessionRequired();
      const h={apikey:config.key,...headers};
      if(!(body instanceof FormData)&&!h['Content-Type'])h['Content-Type']=rawBody?(body.type||'application/octet-stream'):'application/json';
      h.Authorization='Bearer '+(auth?current.access_token:config.key);
      if(prefer)h.Prefer=prefer;
      const started=performance.now();
      try{
        const response=await (path.startsWith('/rest/v1/')&&method.toUpperCase()==='GET'?withSpare:fetchWithTimeout)(url,{method,headers:h,body:requestBody,cache:'no-store',...(keepalive?{keepalive:true}:{}),...(signal?{signal}:{})},timeoutMs);
        window.__KPTU_STARTUP__?.request?.(url,performance.now()-started,response.status);
        return response;
      }catch(e){
        window.__KPTU_STARTUP__?.request?.(url,performance.now()-started,e?.status||0);
        throw e;
      }
    }

    let r=await request();
    checkRequestSession(expectedSessionEpoch);
    if(auth&&refreshSession&&r.status===401){
      let refreshed;
      try{refreshed=await refresh()}catch(e){checkRequestSession(expectedSessionEpoch);throw e}
      checkRequestSession(expectedSessionEpoch);
      if(!refreshed)throw sessionRequired();
      r=await request();
      checkRequestSession(expectedSessionEpoch);
      if(r.status===401){
        write(null);
        throw sessionRequired();
      }
    }

    const data=await dataWithin(r,timeoutMs);
    checkRequestSession(expectedSessionEpoch);
    if(!r.ok){
      throw new RuntimeError(responseMessage(data,r.status),{
        status:r.status,
        code:'http_'+r.status,
        retryable:retryableStatus(r.status),
        retryAfter:Number.isFinite(data?.retry_after)?data.retry_after:null,
        serverCode:typeof data?.error==='string'&&/^[A-Za-z0-9_]{1,64}$/.test(data.error)?data.error:''
      });
    }
    // Publish only successful write metadata, never source text or response content.
    // Subscribers cannot change the original save result. Ignore stale-account writes.
    // readOnly: POST로 보내지만 읽기만 하는 함수(휴지통 목록 app_trash_list)는 저장으로 알리지 않는다.
    if(auth&&!readOnly&&requestEpoch===sessionEpoch&&['POST','PUT','PATCH','DELETE'].includes(method.toUpperCase())&&data?.ok!==false&&!data?.error&&!(prefer.includes('return=representation')&&Array.isArray(data)&&!data.length)){
      const rows=body instanceof FormData?[]:(Array.isArray(body)?body:[body]);
      const fields=[...new Set(rows.flatMap(row=>row&&typeof row==='object'?Object.keys(row):[]))];
      const linked=(body instanceof FormData&&!!body.get('project_id'))||!!data?.document?.project_id||rows.some(row=>row?.project_id||row?.links?.some(link=>link.project_id))||data?.links?.some?.(link=>link.project_id);
      try{window.dispatchEvent(new CustomEvent('kptu:api-saved',{detail:{path,method:method.toUpperCase(),fields,action:body?.action||'',projectLinked:!!linked,epoch:requestEpoch}}))}catch{}
    }
    return data;
  }
  // SPEED117(요청 4488): 미리 보낸 읽기. 첫 화면이 곧 물을 GET을 앱 시작이 먼저 보내 두고(prefetch), 같은 주소·같은 로그인의 api() 호출이 그 결과를 쓴다.
  // 첫 화면이 드러날 때까지(kptu:app-ui-ready)만 함께 쓰고 그 뒤에는 버린다 — 드러난 뒤의 묻기는 늘 새로 읽는다. 아무도 안 받으면 holdMs 뒤에 버린다. 메모리만 쓴다.
  // 실패했으면 바로 버리고 받는 쪽이 새로 읽는다. 시간 초과만은 그대로 실패로 넘긴다(또 끝까지 기다리면 첫 화면이 두 배로 비어 있다, 요청 4823).
  // singleFlight:false(늘 새로 읽기)인 호출은 받지 않는다.
  const held=new Map();
  function dropHeld(key,flight){const entry=held.get(key);if(entry&&(!flight||entry.flight===flight)){clearTimeout(entry.timer);held.delete(key)}}
  function prefetch(path,{holdMs=15000,...options}={}){
    const key=getKey(path,options);
    if(!key||held.has(key))return false;
    const flight=api(path,options);
    held.set(key,{flight,timer:setTimeout(()=>dropHeld(key,flight),holdMs)});
    flight.catch(()=>dropHeld(key,flight));
    return true;
  }
  const takeHeld=key=>key?held.get(key)?.flight||null:null;
  // 첫 화면 들어오기(라우터도 같은 신호를 듣고 화면에 들어온다)가 다 묻고 난 다음 차례에 버린다.
  window.addEventListener?.('kptu:app-ui-ready',()=>setTimeout(()=>{for(const key of [...held.keys()])dropHeld(key)},0));
  // SPEEDNAV(요청 4488): 차례 — 지금 보이는 화면의 요청이 먼저다. 뒤에서 하는 일(사진 미리 받기·사진 목록 맞추기·드라이브 맞추기)은 api(…,{back:true})로
  // 보내거나 quiet()를 기다린다: 화면 요청이 모두 끝나고 QUIET_MS 동안 새 요청·화면 이동이 없을 때 풀린다. 오래 걸리는 요청(AI 답 등)은 SCREEN_MS까지만 센다.
  // 메뉴를 누르면(kptu:view-changed) 새 화면이 다 읽을 때까지 다시 기다린다. 메모리만 쓴다.
  const QUIET_MS=300,SCREEN_MS=8000;
  const screenFlights=new Set();let lastTurn=-QUIET_MS,quietWaiters=[],quietTimer=0;
  const clock=()=>performance.now();
  // 조용해질 때까지 남은 시간(0 이하 = 지금 조용함). 되풀이해 묻지 않고 그때 한 번만 깬다 — 화면 요청이 먼저 끝나면 end가 다시 맞춘다.
  const turnLeft=()=>{const now=clock();let ms=lastTurn+QUIET_MS-now;for(const f of screenFlights)ms=Math.max(ms,f.at+SCREEN_MS-now);return ms};
  function checkQuiet(){quietTimer=0;const ms=turnLeft();if(ms>0){quietTimer=setTimeout(checkQuiet,Math.ceil(ms));return}const list=quietWaiters;quietWaiters=[];for(const done of list)done()}
  // 부른 바로 뒤에 화면 요청이 이어질 수 있으므로(들어오기 처리 중) 적어도 한 번은 QUIET_MS를 기다려 본다.
  function quiet(){return new Promise(done=>{quietWaiters.push(done);quietTimer||=setTimeout(checkQuiet,QUIET_MS)})}
  function countScreen(flight){const mine={at:clock()};lastTurn=mine.at;screenFlights.add(mine);const end=()=>{screenFlights.delete(mine);lastTurn=clock();if(quietTimer){clearTimeout(quietTimer);quietTimer=setTimeout(checkQuiet,QUIET_MS)}};flight.then(end,end);return flight}
  window.addEventListener?.('kptu:view-changed',()=>{lastTurn=clock()});
  // 읽기 차례표(read-turns.mjs, 첫 화면 뒤에 붙음) — ARCHITECTURE.md 읽기 차례.
  let turns=null;
  function setTurns(make){turns=make({send:sendNow,quiet,keyOf:getKey,epoch:()=>sessionEpoch,RuntimeError});return turns}
  // 이용자 기능 줄이기(이슈 5071): AI가 꺼진 계정은 AI 주소로 요청을 보내지 않는다. 어떤 주소가 AI인지·켬 판정은 ai-on.mjs 한 곳이 정한다(AI 주소가 아니면 null — 기다림 없음).
  let aiGate=null;
  function setAiGate(gate){aiGate=typeof gate==='function'?gate:null}
  async function api(path,options={}){
    const wait=aiGate?.(path,options.body)||null;
    if(wait)await wait;
    // Validate before sharing a flight: a stale caller must not join a current one.
    checkRequestSession(options.expectedSessionEpoch);
    if(options.back)return apiRequest(path,options); // 뒤에서 하는 요청은 화면 요청과 합치지 않는다(차례를 기다리는 것에 화면이 붙지 않게)
    const dedupe=options.singleFlight!==false;
    const readKey=dedupe?getKey(path,options):null,getFlightKey=readKey&&readKey+'\n'+writeTurn;
    const early=takeHeld(readKey);
    if(early)return early.catch(e=>{if(e?.code==='timeout')throw e;return api(path,options)});
    if(getFlightKey&&getFlights.has(getFlightKey)){turns?.lift(path,options);return getFlights.get(getFlightKey)}
    const mutationFlightKey=dedupe?mutationKey(path,options):null;
    if(mutationFlightKey&&mutationFlights.has(mutationFlightKey))return mutationFlights.get(mutationFlightKey);
    const flight=countScreen(apiRequest(path,options));
    const map=getFlightKey?getFlights:(mutationFlightKey?mutationFlights:null);
    const key=getFlightKey||mutationFlightKey;
    if(!map||!key)return flight;
    map.set(key,flight);
    try{return await flight}
    finally{if(map.get(key)===flight)map.delete(key)}
  }

  // 이 파일이 불릴 때 바로 시작한다: 주소 지우기는 여기서 곧바로, 코드 내기는 이어서. 던지지 않는다.
  const loginReady=finishLogin();

  window.KPTURuntime={
    version:'1.3.1',
    config,
    RuntimeError,
    copyUploadFile,
    session:{read,write,refresh,ensure,epoch:()=>sessionEpoch},
    login:{begin:loginBegin,ready:loginReady},
    ownerCache:{prefix:OWNER_CACHE_PREFIX,clear:clearOwnerCaches,read:readOwnerCache},
    context:{read:contextRead,set:contextSet,clear:contextClear},
    api,
    setAiGate,
    quiet,
    writes,
    prefetch,
    setTurns,
    get turns(){return turns}
  };
})();
