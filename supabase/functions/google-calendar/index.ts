import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { createClient } from 'npm:@supabase/supabase-js@2';
import { withWebCors } from "../_shared/web-cors.ts";
import { safeErrorMessage } from "../_shared/safe-error.ts";
import { createEventFiles } from './event-files.ts';
// CAL-반복일정수정(요청 #5206): 반복 일정의 [이 일정만 / 이후 모두 / 전체] 고치기·지우기·되돌리기는 series.ts 한 곳.
import { createSeries } from './series.ts';
// S71-01 AUTH-구글권한나누기: 구글 동의 화면 주소는 심사용 창구 도우미로만(콘솔에 등록한 권한 안에서, include_granted_scopes 없음).
import { reviewAuthUrl, SCOPE } from '../_shared/google-oauth-clients.mjs';
import { refreshRefused, forbiddenKind } from '../_shared/google-reply.mjs'; // 갱신 거절·권한 모자람·사용량 제한 가르기
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')!;
const SERVICE_KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON_KEY=Deno.env.get('SUPABASE_ANON_KEY')!;
const admin=createClient(SUPABASE_URL,SERVICE_KEY,{auth:{persistSession:false}});
const CALLBACK=`${SUPABASE_URL}/functions/v1/public-policy-drive/callback`;
const cors={'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{...cors,'Content-Type':'application/json'}});
async function sha256(s:string){const b=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return [...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('')}
async function getConfig(){const {data,error}=await admin.from('public_policy_drive_config').select('google_client_id,google_client_secret').eq('id',1).single();if(error||!data?.google_client_id||!data?.google_client_secret)throw new Error('Google OAuth 설정이 없습니다.');return data}
// Login failures answer 401 so the app refreshes its session once and retries (runtime-client.js); every other failure keeps 400.
// An auth server outage (network 0 or 5xx) is not a login failure: a second 401 makes the app drop the session.
const authError=(m:string)=>Object.assign(new Error(m),{authRequired:true});
// SEC-정리묶음: 로그인만으로는 부족하다. 작업공간 소유자 행(app_workspace_members role=owner, private.app_is_workspace_owner와 같은 기준)이 있어야 쓴다.
async function requireOwner(userId:string){const {data,error}=await admin.from('app_workspace_members').select('workspace_id,role').eq('user_id',userId).eq('role','owner').maybeSingle();if(error){console.error('google-calendar owner check failed',{code:(error as any)?.code||null});throw new Error('작업공간 확인에 실패했습니다.')}if(data?.role!=='owner'||!data?.workspace_id)throw Object.assign(new Error('작업공간 소유자만 쓸 수 있습니다.'),{forbidden:true});return data.workspace_id as string}

async function getUser(req:Request){const token=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');if(!token)throw authError('로그인이 필요합니다.');const {data,error}=await admin.auth.getUser(token);const status=(error as any)?.status;if(error&&typeof status==='number'&&(status===0||status>=500))throw new Error('로그인 세션을 확인할 수 없습니다.');if(error||!data.user)throw authError('로그인 세션을 확인할 수 없습니다.');if(isDelegatedToken(token))throw authError('로그인 세션을 확인할 수 없습니다.');return data.user}
async function ensureAccess(userId:string){let {data:conn,error}=await admin.from('app_google_calendar_connections').select('*').eq('user_id',userId).maybeSingle();if(error)throw error;if(!conn)throw new Error('Google Calendar가 연결되지 않았습니다.');const exp=conn.token_expires_at?new Date(conn.token_expires_at).getTime():0;if(conn.access_token&&exp>Date.now()+60000)return conn;if(!conn.refresh_token)throw new Error('Google 재인증이 필요합니다.');const cfg=await getConfig();const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:cfg.google_client_id,client_secret:cfg.google_client_secret,refresh_token:conn.refresh_token,grant_type:'refresh_token'})});const d=await r.json();if(!r.ok){console.error('google-calendar token refresh failed',{status:r.status});throw new Error(refreshRefused(d)?'Google 재인증이 필요합니다. (토큰 갱신 실패)':'Google 토큰 갱신 실패')};const expires=new Date(Date.now()+(d.expires_in||3600)*1000).toISOString();const {data:updated,error:uerr}=await admin.from('app_google_calendar_connections').update({access_token:d.access_token,token_expires_at:expires,updated_at:new Date().toISOString()}).eq('user_id',userId).select('*').single();if(uerr)throw uerr;return updated}
async function googleReq(url:string,token:string,method='GET',body?:unknown){const r=await fetch(url,{method,headers:{Authorization:`Bearer ${token}`,...(body!==undefined?{'Content-Type':'application/json'}:{})},body:body===undefined?undefined:JSON.stringify(body)});const d=await r.json().catch(()=>({}));if(!r.ok){console.error('google-calendar google request failed',{status:r.status,method});if(forbiddenKind(r.status,d)==='scope')throw Object.assign(new Error('Google Calendar 편집 권한이 필요합니다. Google 계정을 다시 연결해 주세요.'),{scopeMissing:true});throw Object.assign(new Error(r.status===401?'Google 재인증이 필요합니다. (401)':`Google Calendar 요청 실패 (${r.status})`),{status:r.status})}return d}
function colorMap(raw:any){const out:any={};for(const [id,v] of Object.entries(raw?.event||{}))out[id]={background:(v as any).background||'#4285f4',foreground:(v as any).foreground||'#ffffff'};return out}
// Google /colors is Google's fixed global palette (no per-user data). Only the normalized event palette
// (color id -> background/foreground hex) is cached per isolate, never tokens or user data, and only after
// the caller passed getUser + ensureAccess. A miss is fetched with the caller's own token; failures are not cached.
const EVENT_COLORS_TTL=30*60*1000;let eventColorsCache:{at:number,value:any}|null=null;
async function eventColors(token:string){if(eventColorsCache&&Date.now()-eventColorsCache.at<EVENT_COLORS_TTL)return eventColorsCache.value;const value=colorMap(await googleReq('https://www.googleapis.com/calendar/v3/colors',token));if(Object.keys(value).length)eventColorsCache={at:Date.now(),value};return value}
// Per-calendar events requests run in parallel but at most 4 at once: typical selections (1-6 calendars)
// finish in 1-2 rounds, while a user with many calendars cannot burst Google's per-user rate limit or
// open unbounded sockets inside one Edge invocation.
const EVENTS_CONCURRENCY=4;
async function mapLimit<T,R>(items:T[],limit:number,fn:(x:T)=>Promise<R>){const out:R[]=new Array(items.length);let next=0;const worker=async()=>{while(next<items.length){const i=next++;out[i]=await fn(items[i])}};await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));return out}
const errText=(e:unknown)=>safeErrorMessage(e);
// 연결은 됐지만 캘린더 권한 칸이 빠짐(다시 연결하면 풀림). 화면은 이 칸만 보고 알린다 — 사용량 제한·그 달력만 막힌 403에는 없다.
const scopeFlag=(e:any)=>e?.scopeMissing===true?{scope_missing:true}:{};
// CAL-일정첨부: 일정의 Google 캘린더 첨부 중 Drive 파일만, 세 칸(파일 id·이름·종류)만 화면에 준다(아이콘 주소 등은 복사하지 않음).
const DRIVE_FILE_ID=/^[A-Za-z0-9_-]{1,255}$/;
function normFiles(raw:any){return (Array.isArray(raw)?raw:[]).filter((a:any)=>typeof a?.fileId==='string'&&DRIVE_FILE_ID.test(a.fileId)).slice(0,25).map((a:any)=>({drive_file_id:a.fileId,file_name:String(a.title||'파일').replace(/[\u0000-\u001f\u007f]+/g,' ').slice(0,255)||'파일',mime_type:typeof a.mimeType==='string'&&a.mimeType.length<=255?a.mimeType:''}))}
// 첨부 처리(event-files.ts)는 첨부 요청이 올 때만 만든다(다른 요청은 지금 그대로).
let eventFiles:ReturnType<typeof createEventFiles>|null=null;
const eventFileActions=()=>eventFiles??=createEventFiles(admin,{files:normFiles,fetch:(u:any,i?:any)=>fetch(u,i)});
// 반복 일정 처리(series.ts)도 그 요청이 올 때만 만든다(다른 요청은 지금 그대로). 화면에 주는 일정 모양은 아래 normEvent 하나.
let series:ReturnType<typeof createSeries>|null=null;
const seriesActions=()=>series??=createSeries({fetch:(u:any,i?:any)=>fetch(u,i),norm:(e:any,calendarId:string)=>normEvent(e,calendarId,{})});
// 범위 없이 온 요청(그 일정 하나만 고치거나 지움)이 반복 일정의 본 일정 id를 가리키면 묶음 전체가 바뀌거나 지워진다(요청 #5206 검토 막음 1).
// 쓰기 전에 한 번 읽어 본 일정이면 거절한다. 읽지 못하면 지금처럼 쓰기로 넘어가 그 오류를 그대로 답한다.
async function refuseSeriesId(token:string,calendarId:string,eventId:string){let e:any=null;try{e=await googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,token)}catch{return}if(e?.status!=='cancelled'&&Array.isArray(e?.recurrence)&&e.recurrence.length&&!e.recurringEventId)throw new Error('반복 일정의 날짜를 달력에서 선택해 주세요.')}
const callerDb=(req:Request)=>createClient(SUPABASE_URL,ANON_KEY,{auth:{persistSession:false},global:{headers:{Authorization:req.headers.get('Authorization')||''}}});
const EVENT_FILE_ACTIONS:Record<string,'detach'|'trash'|'restore'|'rename'>={'detach-file':'detach','trash-file':'trash','restore-file':'restore','rename-file':'rename'};
// Whitelist only: creator/organizer/attendees (emails, names) from Google are never copied. `mine` is the single boolean
// derived from creator.self (true only when the signed-in Google account created the event); the creator's address is not returned.
function normEvent(e:any,calendarId:string,colors:any){let organizationIds:string[]=[];try{organizationIds=JSON.parse(e.extendedProperties?.private?.kptu_suborg_ids||'[]')}catch{}return {id:e.id,title:e.summary||'(제목 없음)',start:e.start?.dateTime||e.start?.date,end:e.end?.dateTime||e.end?.date,allDay:!!e.start?.date,location:e.location||'',description:e.description||'',calendarId,colorId:e.colorId||null,color:e.colorId&&colors?.[e.colorId]?.background?colors[e.colorId].background:null,htmlLink:e.htmlLink||'',files:normFiles(e.attachments),organizationIds:Array.isArray(organizationIds)?organizationIds:[],recurring:!!(e.recurringEventId||e.recurrence?.length),recurringEventId:e.recurringEventId||null,etag:typeof e.etag==='string'?e.etag:null,mine:e.creator?.self===true,source:'google'}}
// Linkage reads/writes use the authenticated caller's JWT. The service client is only for
// that caller's Google connection; never use it to bypass milestone/project RLS.
async function moveAndUpdateEvent(req:Request,token:string,calendarId:string,eventId:string,targetId:string,patch:any){
  const authorization=req.headers.get('Authorization')?.trim();
  if(!authorization)throw authError('로그인이 필요합니다.');
  const calendars=await googleReq('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=writer',token);
  const target=(calendars.items||[]).find((c:any)=>c.id===targetId||(targetId==='primary'&&c.primary));
  if(!target||!['owner','writer'].includes(target.accessRole))throw new Error('쓰기 가능한 대상 캘린더를 선택해 주세요.');
  const primary=(calendars.items||[]).find((c:any)=>c.primary);
  if(calendarId==='primary'&&!primary?.id)throw new Error('현재 기본 캘린더를 확인하지 못했습니다. 캘린더는 옮기지 않았습니다.');
  const sourceIds=[...new Set([calendarId,...((calendarId==='primary'||calendarId===primary?.id)?['primary',primary.id]:[])])];
  const eventUrl=(id:string)=>`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events/${encodeURIComponent(eventId)}`;
  const original=await googleReq(eventUrl(calendarId),token);
  if(original.recurringEventId||original.recurrence?.length)throw new Error('반복 일정은 Google 캘린더에서 옮겨 주세요.');
  if(original.eventType&&original.eventType!=='default')throw new Error('이 종류의 일정은 Google 캘린더에서 옮길 수 없습니다.');
  const caller=createClient(SUPABASE_URL,ANON_KEY,{auth:{persistSession:false},global:{headers:{Authorization:authorization}}});
  const {data:linked,error:readError}=await caller.from('app_project_milestones').select('id,google_calendar_id,google_event_id').in('google_calendar_id',sourceIds).eq('google_event_id',eventId);
  if(readError||!Array.isArray(linked))throw new Error('프로젝트 주요 일정 연결을 확인하지 못했습니다. 캘린더는 옮기지 않았습니다.');
  // Private properties belong to a calendar/event copy. Explicitly carry them to the
  // destination, including organization IDs when an older client omits that field.
  patch.extendedProperties={...original.extendedProperties,...patch.extendedProperties,private:{...original.extendedProperties?.private,...patch.extendedProperties?.private}};
  const moved=await googleReq(eventUrl(calendarId)+'/move?'+new URLSearchParams({destination:targetId}),token,'POST');
  const failures:string[]=[];
  try{
    if(linked.length){
      const ids=linked.map((row:any)=>row.id);
      const {data:updated,error}=await caller.from('app_project_milestones').update({google_calendar_id:targetId}).in('google_calendar_id',sourceIds).eq('google_event_id',eventId).in('id',ids).select('id,google_calendar_id,google_event_id');
      if(error||!Array.isArray(updated)||updated.length!==ids.length||ids.some((id:string)=>!updated.some((row:any)=>row.id===id&&row.google_calendar_id===targetId&&row.google_event_id===eventId)))throw new Error('프로젝트 주요 일정 연결 저장 실패');
    }
  }catch{failures.push('milestone')}
  try{
    // Independently restore private metadata even if the DB update failed.
    await googleReq(eventUrl(targetId),token,'PATCH',{extendedProperties:patch.extendedProperties});
  }catch{failures.push('organization')}
  try{
    if(failures.length)throw new Error('Move reconciliation failed');
    const updated=await googleReq(eventUrl(targetId),token,'PATCH',patch);
    return json({ok:true,moved:true,event:normEvent(updated,targetId,{})});
  }catch{
    let actual=moved;
    try{actual=await googleReq(eventUrl(targetId),token)}catch{}
    if(!failures.length)failures.push('contents');
    const stage=failures.join(','),message='캘린더는 옮겨졌지만 '+failures.map(stage=>stage==='milestone'?'프로젝트 주요 일정 연결':stage==='organization'?'관리 대상 연결':'일부 내용').join('·')+' 저장에 실패했습니다.'+(failures.includes('contents')?'':' 내용 수정은 적용하지 않았습니다.');
    // HTTP 200 carries a structured partial result. A generic HTTP error would hide the
    // actual destination from the runtime and tempt a retry against the old calendar.
    return json({ok:false,moved:true,partial_failure:true,failed_stage:stage,message,event:normEvent(actual,targetId,{})});
  }
}
function hexRgb(hex:string){const h=String(hex||'').replace('#','');if(!/^[0-9a-fA-F]{6}$/.test(h))return null;return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]}
function nearestColorId(hex:string,colors:any){const rgb=hexRgb(hex);if(!rgb)return null;let best:any=null,score=Infinity;for(const [id,v] of Object.entries(colors||{})){const c=hexRgb((v as any).background);if(!c)continue;const s=(rgb[0]-c[0])**2+(rgb[1]-c[1])**2+(rgb[2]-c[2])**2;if(s<score){score=s;best=id}}return best}
// 달력 설정 저장(preferences)이 받는 값: 달력 번호는 onlyCalendarId와 같은 규칙(글자 1~200·제어 문자 없음)·100개까지, 색은 달력 번호 → #rrggbb 또는 구글 색 번호·300개까지.
// 모양이 하나라도 다르면 null(아무것도 적지 않음). 안 온 칸은 그대로 둔다.
const calendarIdOk=(v:any)=>typeof v==='string'&&v.length>=1&&v.length<=200&&!/[\u0000-\u001f\u007f]/.test(v);
function preferencePatch(body:any){const patch:any={updated_at:new Date().toISOString()};if(body.calendar_ids!=null){if(!Array.isArray(body.calendar_ids)||body.calendar_ids.length>100||!body.calendar_ids.every(calendarIdOk))return null;patch.calendar_ids=body.calendar_ids}if(typeof body.enabled==='boolean')patch.enabled=body.enabled;if(body.calendar_colors!=null){const c=body.calendar_colors;if(typeof c!=='object'||Array.isArray(c))return null;const rows=Object.entries(c);if(rows.length>300||!rows.every(([id,v])=>calendarIdOk(id)&&typeof v==='string'&&/^(?:#[0-9a-f]{6}|\d{1,2})$/i.test(v)))return null;patch.calendar_colors=c}return patch}
// DOMAIN-nojoplus 1단계: nojoplus.com 화면(Origin이 정확히 이 값)에서 연결을 시작하면 state의 칸이 'web' 대신 'nojo'가 되고,
// workonplus.com(DOMAIN-workonplus)이면 'won'. public-policy-drive callback이 그 주소로 돌려보낸다. 인증·state 검증은 그대로다.
Deno.serve(withWebCors(async(req:Request)=>{if(req.method==='OPTIONS')return new Response('ok',{headers:cors});const url=new URL(req.url);try{const user=await getUser(req);const workspaceId=await requireOwner(user.id);const action=url.searchParams.get('action')||(req.method==='POST'?'post':'status');
if(req.method==='GET'&&action==='file-photo')return await eventFileActions().photo(url,{workspaceId,db:callerDb(req),access:()=>ensureAccess(user.id)});
if(action==='attach-file'){if(req.method!=='POST'||!/^multipart\/form-data/i.test(req.headers.get('content-type')||''))return json({error:'파일 업로드 형식이 올바르지 않습니다.',code:'invalid_request'},400);const r=await eventFileActions().attach(req,{workspaceId,db:callerDb(req),access:()=>ensureAccess(user.id)});return json(r.body,r.status)}
if(req.method==='GET'&&action==='start'){const cfg=await getConfig();const platform=url.searchParams.get('platform')==='android'?(req.headers.get('Origin')==='https://workonplus.com'?'android.won':'android'):req.headers.get('Origin')==='https://nojoplus.com'?'nojo':req.headers.get('Origin')==='https://workonplus.com'?'won':'web';const raw='calendar.'+platform+'.'+crypto.randomUUID()+crypto.randomUUID(),hash=await sha256(raw);await admin.from('app_google_oauth_states').insert({state_hash:hash,user_id:user.id,expires_at:new Date(Date.now()+10*60*1000).toISOString()});return json({url:reviewAuthUrl({cfg,redirectUri:CALLBACK,scopes:[SCOPE.openid,SCOPE.email,SCOPE.calendarEvents,SCOPE.calendarList],state:raw}),callback:CALLBACK})}
if(req.method==='GET'&&action==='status'){const {data:conn}=await admin.from('app_google_calendar_connections').select('user_id,enabled,calendar_ids,calendar_colors,google_email').eq('user_id',user.id).maybeSingle();if(!conn)return json({connected:false,callback:CALLBACK});const c=await ensureAccess(user.id);try{const [list,evColors]=await Promise.all([googleReq('https://www.googleapis.com/calendar/v3/users/me/calendarList?minAccessRole=reader',c.access_token),eventColors(c.access_token)]);return json({connected:true,enabled:conn.enabled,email:conn.google_email,selected:conn.calendar_ids||['primary'],colors:conn.calendar_colors||{},eventColors:evColors,calendars:(list.items||[]).map((x:any)=>({id:x.id,summary:x.summary,primary:!!x.primary,backgroundColor:x.backgroundColor||'#4285f4',accessRole:x.accessRole||'reader'}))})}catch(e){return json({connected:true,enabled:conn.enabled,email:conn.google_email,selected:conn.calendar_ids||['primary'],colors:conn.calendar_colors||{},eventColors:{},calendars:[],warning:safeErrorMessage(e),...scopeFlag(e)})}}
if(req.method==='GET'&&action==='events'){const c=await ensureAccess(user.id);try{const timeMin=url.searchParams.get('timeMin')||new Date().toISOString(),timeMax=url.searchParams.get('timeMax')||new Date(Date.now()+31*86400000).toISOString();
// Optional single-calendar read (ledger reference events): `onlyCalendarId` replaces the saved calendar list for this request only. The caller's own Google token still decides what is readable; nothing is saved.
const only=url.searchParams.get('onlyCalendarId');if(only!==null&&(only.length<1||only.length>200||/[\u0000-\u001f\u007f]/.test(only)))throw new Error('캘린더 ID가 올바르지 않습니다.');const ids=only!==null?[only]:Array.isArray(c.calendar_ids)?c.calendar_ids:['primary'];const colorsP=eventColors(c.access_token).then((v:any)=>({ok:true,v}),(e:unknown)=>({ok:false,v:{},error:errText(e)}));const results=await mapLimit(ids,EVENTS_CONCURRENCY,async(id:string)=>{const q=new URLSearchParams({timeMin,timeMax,singleEvents:'true',orderBy:'startTime',maxResults:'250'});try{const d=await googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(id)}/events?${q}`,c.access_token);return {id,items:d.items||[],error:''}}catch(e){return {id,items:[],error:errText(e),...scopeFlag(e)}}});const col:any=await colorsP,colors=col.v,out:any[]=[],failed=results.filter(r=>r.error).map(r=>({calendarId:r.id,error:r.error}));for(const r of results)if(!r.error)for(const e of r.items)out.push(normEvent(e,r.id,colors));if(failed.length&&failed.length===results.length)return json({events:[],warning:failed[0].error,failedCalendars:failed,...(results.some((r:any)=>r.scope_missing)?{scope_missing:true}:{})});const warnings:string[]=[];if(failed.length)warnings.push(`일부 캘린더를 불러오지 못했습니다(${failed.length}/${results.length}): `+[...new Set(failed.map(f=>f.error))].join(' / '));if(!col.ok)warnings.push('일정 색상 정보를 불러오지 못했습니다: '+col.error);const body:any={events:out,colors:c.calendar_colors||{}};if(col.ok)body.eventColors=colors;if(failed.length)body.failedCalendars=failed;if(warnings.length)body.warning=warnings.join(' · ');return json(body)}catch(e){return json({events:[],warning:errText(e)})}}
if(req.method==='GET'&&action==='event'){const c=await ensureAccess(user.id);const calendarId=url.searchParams.get('calendarId')||'primary',eventId=url.searchParams.get('eventId');if(!eventId)throw new Error('일정 ID가 없습니다.');const [e,colors]=await Promise.all([googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,c.access_token),eventColors(c.access_token)]);const event:any=normEvent(e,calendarId,colors);
// 반복 일정이면 수정 창의 반복 칸이 쓸 값(규칙·본 일정 판·첫 회차인지)을 같이 준다. 읽지 못하면 null(화면은 이 일정만 고친다).
if(event.recurring)event.series=await seriesActions().info({token:c.access_token,calendarId,db:null},e).catch(()=>null);return json({event,eventColors:colors})}
if(req.method==='POST'){const body=await req.json().catch(()=>({}));
const fileAction=EVENT_FILE_ACTIONS[String(body?.action||'')];if(fileAction){const r=await eventFileActions()[fileAction](body,{workspaceId,db:callerDb(req),access:()=>ensureAccess(user.id)});return json(r.body,r.status)}
if(body?.action==='preferences'){const patch=preferencePatch(body);if(!patch)return json({error:'달력 설정 값이 올바르지 않습니다.',code:'invalid_request'},400);const {error}=await admin.from('app_google_calendar_connections').update(patch).eq('user_id',user.id);if(error)throw error;return json({ok:true})}
if(body.action==='disconnect'){await admin.from('app_google_calendar_connections').delete().eq('user_id',user.id);return json({ok:true})}
if(body.action==='create-event'){const c=await ensureAccess(user.id);const calendarId=String(body.calendar_id||'primary');const payload:any={summary:String(body.title||'').trim()||'(제목 없음)',description:String(body.memo||''),location:String(body.location||'')};if(Array.isArray(body.organization_ids))payload.extendedProperties={private:{kptu_suborg_ids:JSON.stringify(body.organization_ids.map(String))}};if(body.all_day){if(!body.start_date||!body.end_date)throw new Error('시작일과 종료일을 입력해 주세요.');const end=new Date(String(body.end_date)+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);payload.start={date:String(body.start_date)};payload.end={date:end.toISOString().slice(0,10)}}else{if(!body.start_iso||!body.end_iso)throw new Error('시작·종료 시간을 입력해 주세요.');payload.start={dateTime:String(body.start_iso)};payload.end={dateTime:String(body.end_iso)}}if(body.color_hex){const colors=await eventColors(c.access_token),id=nearestColorId(String(body.color_hex),colors);if(id)payload.colorId=id}let first:((id:string)=>string)|null=null;
// 반복 칸을 고른 새 일정: 규칙 한 줄과, 시간 일정이면 시간대(Google은 반복 일정의 시작·끝에 시간대를 요구한다).
if(body.recurrence!==undefined&&body.recurrence!==null){const rule=seriesActions().createLines(body);if(rule){payload.recurrence=rule.recurrence;if(rule.timeZone){payload.start.timeZone=rule.timeZone;payload.end.timeZone=rule.timeZone}first=rule.first}}const created=await googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,c.access_token,'POST',payload);
// 반복 일정을 만들었으면 화면에는 첫 회차를 준다(화면·우리 기록이 본 일정 id가 아니라 달력에 보이는 회차 id를 쥐게).
const shown=first&&created?.id?await seriesActions().read({token:c.access_token,calendarId,db:null},first(created.id)).catch(()=>null):null;return json({ok:true,event:normEvent(shown||created,calendarId,{})})}
// Google PATCH merges start/end objects: clear the other form with null, or an all-day<->timed switch keeps both date and dateTime and Google rejects it ("Invalid start time").
if(body.action==='update-event'){const c=await ensureAccess(user.id);const calendarId=String(body.calendar_id||'primary'),eventId=String(body.event_id||'');if(!eventId)throw new Error('일정 ID가 없습니다.');const patch:any={summary:String(body.title||'').trim()||'(제목 없음)',description:String(body.memo||'')};if(Object.prototype.hasOwnProperty.call(body,'location'))patch.location=String(body.location||'');if(Array.isArray(body.organization_ids))patch.extendedProperties={private:{kptu_suborg_ids:JSON.stringify(body.organization_ids.map(String))}};if(body.all_day){if(!body.start_date||!body.end_date)throw new Error('시작일과 종료일을 입력해 주세요.');const end=new Date(String(body.end_date)+'T00:00:00Z');end.setUTCDate(end.getUTCDate()+1);patch.start={date:String(body.start_date),dateTime:null};patch.end={date:end.toISOString().slice(0,10),dateTime:null}}else{if(!body.start_iso||!body.end_iso)throw new Error('시작·종료 시간을 입력해 주세요.');patch.start={dateTime:String(body.start_iso),date:null};patch.end={dateTime:String(body.end_iso),date:null}}if(body.color_hex){const colors=await eventColors(c.access_token),id=nearestColorId(String(body.color_hex),colors);if(id)patch.colorId=id}
// 범위(scope)나 반복 규칙이 온 요청만 series.ts로 간다. 옛 화면(둘 다 없음)은 아래 지금 길 그대로 = 그 회차만.
if(body.scope!==undefined||body.recurrence!==undefined)return json(await seriesActions().update({token:c.access_token,calendarId,db:callerDb(req)},body,patch));
await refuseSeriesId(c.access_token,calendarId,eventId);
const targetId=String(body.target_calendar_id||'').trim();if(targetId&&targetId!==calendarId)return await moveAndUpdateEvent(req,c.access_token,calendarId,eventId,targetId,patch);const updated=await googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,c.access_token,'PATCH',patch);return json({ok:true,event:normEvent(updated,calendarId,{})})}
if(body.action==='delete-event'){const c=await ensureAccess(user.id);const calendarId=String(body.calendar_id||'primary'),eventId=String(body.event_id||'');if(!eventId)throw new Error('일정 ID가 없습니다.');if(body.scope!==undefined)return json(await seriesActions().remove({token:c.access_token,calendarId,db:callerDb(req)},body));await refuseSeriesId(c.access_token,calendarId,eventId);await googleReq(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,c.access_token,'DELETE');return json({ok:true})}
// 반복 일정 고치기·지우기의 [되돌리기]: 서버가 준 되돌리기 표를 모양 검사 뒤 부른 사람 자기 Google 일정에만 다시 쓴다.
if(body.action==='undo-series'){const c=await ensureAccess(user.id);const calendarId=String(body.calendar_id||'primary');return json(await seriesActions().undo({token:c.access_token,calendarId,db:callerDb(req)},body.undo))}}
return json({error:'Unknown action'},400)}catch(e){return json({error:safeErrorMessage(e),...((e as any)?.code==='changed'?{code:'changed'}:{})},(e as any)?.authRequired?401:(e as any)?.forbidden?403:400)}}));
