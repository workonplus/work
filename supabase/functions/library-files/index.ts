import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { createClient } from 'npm:@supabase/supabase-js@2';
import { AI_REASONING_TOKEN_HEADROOM, DEFAULT_AI_MODEL, withReasoning } from '../_shared/ai-model.ts';
import { outputText } from '../_shared/openai-responses.ts';
// S48-15: 제목 찾기에 부른 AI 토큰을 홈 'AI 사용량' 줄의 기존 표(app_ai_daily_usage)에 더한다. 기록 실패는 올리기를 막지 않는다.
import { createAiUsageMeter, recordAiDailyUsage } from '../_shared/ai-daily-usage.mjs';
import { FUNCTION_FEATURES } from '../_shared/ai-features.mjs';
const AI_FEATURE=FUNCTION_FEATURES['library-files'];
// WEEKLY-재료전체 ②: 사진 설명은 사진 한 장마다 하루 AI 요청 수(80회 표)에도 1회씩 센다.
import { addAiRequest, readTodayAiUsage } from '../_shared/ai-daily-usage.mjs';
// AI-사람별한도: 작업공간 이번 달 AI 한도에 닿으면 제목·한 줄 AI를 건너뛴다(올리기는 그대로, 파일 이름으로).
import { assertAiUserCap } from '../_shared/ai-user-cap.mjs';
// 이용자 기능 줄이기(이슈 #5071): 업무 자료에 쓰는 동작은 전체 기능 작업공간만. 동작 표·판정은 _shared/slim-gate.mjs 한 곳.
import { createSlimGate, slimFullReader, slimLibraryUploadAction, SLIM_CODE, SLIM_MESSAGE, SLIM_STATUS, workspaceFullOrNull } from '../_shared/slim-gate.mjs';
type AiMeter={add:(raw:unknown)=>void,addCharged:(body:any)=>void};
// S48-15: 요청마다 미터 하나(AI를 부르는 갈래에서만 만든다) — 제목 찾기·기록 한 줄 공용.
const aiMeter=()=>createAiUsageMeter();
import { HwpxReader, hwpToText } from 'npm:@ssabrojs/hwpxjs';
import { readMultipartForm } from '../_shared/multipart.ts';
import { createLibraryPhotoHandler } from './photo.ts';
import { createDrivePhoto } from '../_shared/drive-photo.ts';
// WEEKLY-재료전체 ②(S67-07): 기록 사진 설명(자료별 AI 요약 표 'b1:' 행). 규칙·검사는 photo-brief.ts.
import { PHOTO_BRIEF_INSTRUCTIONS, PHOTO_BRIEF_SCHEMA, parsePhotoBriefRequest, runPhotoBriefs } from './photo-brief.ts';
import { setKeep } from '../_shared/library-prev-model.mjs';
import { fileNameTitle, isMeaninglessName } from '../_shared/library-file-name.mjs';
import { RECORD_LINE_INSTRUCTIONS, RECORD_LINE_SCHEMA, RECORD_LINE_TEXT_CHARS, checkRecordLine, recordLineKind } from './record-line.ts';
import { withWebCors } from "../_shared/web-cors.ts";
import { createDriveAuto, parseAutoRequest } from './drive-auto.mjs';
import { WorkspaceDriveError, workspaceDriveToken } from '../_shared/workspace-drive-token.ts';
import { safeErrorLog } from "../_shared/safe-error.ts";
// S69-20: 새 사용자 맨 위 드라이브 폴더 이름(이미 있는 폴더는 id로 찾고 이름을 바꾸지 않음).
import { newFolderName } from '../_shared/brand-folders.mjs';
import { gatherIntoNewRoot } from '../_shared/gather-folders.mjs';
// S69-20 ③: 새로 만드는 '자료실' 폴더는 처음부터 앱 폴더와 같게 맞추는 표시(기존 자료가 없으니 바로 '앞으로 같게').
import { MIRROR_MARK } from '../_shared/library-mirror.mjs';
import { liveReceiveFolder, receiveWish } from '../_shared/receive-folder.mjs';
// 요청 #3838 LB4: 정해진 업무 자료 폴더에 처음부터 만들기(folder_id, 내 토큰으로 확인) · 교체는 자료가 든 폴더의 짝 드라이브 폴더에.
import { fileIntoFolder, folderWish, readDocumentFolderDrive, readUploadFolder, uploadParents } from '../_shared/upload-folder.mjs';

const SB=Deno.env.get('SUPABASE_URL')!;
const SERVICE=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const OPENAI=Deno.env.get('OPENAI_API_KEY')||'';
const admin=createClient(SB,SERVICE,{auth:{persistSession:false}});
const cors={'Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'GET, POST, OPTIONS'};
const json=(d:unknown,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{...cors,'Content-Type':'application/json; charset=utf-8'}});
// SEC-정리묶음: Google·AI 쪽 오류 원문은 서버 로그에만 남기고, 응답에는 우리 글(단계)만 싣는다.
const upstreamFail=(stage:string,message:string,status:number,detail:unknown)=>{console.error('library-files '+stage+' failed',{status});return Object.assign(new Error(message),{stage})};
// 실패 응답은 기존 caller 호환을 위해 error를 유지하고 code/stage/retryable을 함께 싣는다.
// 이 함수는 502/504를 직접 쓰지 않는다. 그 상태는 gateway 중단(결과 불명)으로 남겨 둔다.
class UploadError extends Error{status:number;code:string;stage:string;retryable:boolean;constructor(message:string,{status=400,code='invalid_request',stage='request',retryable=false}:{status?:number,code?:string,stage?:string,retryable?:boolean}={}){super(message);this.status=status;this.code=code;this.stage=stage;this.retryable=retryable}}
const GENERIC_FAILURE='파일을 업로드하지 못했습니다. 잠시 후 다시 시도해 주세요.';
const fail=(e:UploadError)=>json({error:e.message,message:e.message,code:e.code,stage:e.stage,retryable:e.retryable},e.status);
const driveUnavailable=(stage:string,code:string)=>new UploadError('Google Drive에 파일을 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.',{status:503,code,stage,retryable:true});
async function driveFetch(stage:string,code:string,url:string,init:RequestInit){try{return await fetch(url,init)}catch(e){console.error('library-files drive request failed',{stage,error:String(e)});throw driveUnavailable(stage,code)}}
async function bodyJson(r:Response){try{return await r.json()}catch{return {}}}

async function getUser(req:Request){const token=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');if(!token)throw new UploadError('로그인이 필요합니다.',{status:401,code:'session_required',stage:'auth'});const {data,error}=await admin.auth.getUser(token);if(error&&![400,401,403,404].includes(Number((error as any).status))){console.error('library-files auth lookup failed',error);throw new UploadError('로그인 세션을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.',{status:503,code:'auth_unavailable',stage:'auth',retryable:true})}if(error||!data.user)throw new UploadError('로그인 세션을 확인할 수 없습니다.',{status:401,code:'session_required',stage:'auth'});if(isDelegatedToken(token))throw new UploadError('로그인 세션을 확인할 수 없습니다.',{status:401,code:'session_required',stage:'auth'});return data.user}
// MULTI ②-2: Drive 토큰은 서버가 확인한 자기 작업공간(workspaceFor/owner 행)의 연결만(_shared/workspace-drive-token.ts). id=1의 갱신 열쇠는 읽지 않는다.
async function driveToken(workspaceId:string){try{return await workspaceDriveToken(admin,workspaceId,{fetch,log:code=>console.error('library-files drive token refresh failed',{code})})}catch(e){if(e instanceof WorkspaceDriveError){if(e.code==='drive_not_connected')throw new UploadError('Google Drive가 아직 연결되지 않았어요. 자료실에서 Drive를 연결해 주세요.',{status:424,code:'drive_not_connected',stage:'drive_token'});if(e.code==='drive_auth_expired')throw new UploadError('Google Drive 토큰 갱신에 실패했습니다. Google Drive 연결이 만료됐으니 다시 연결해 주세요.',{status:424,code:'drive_auth_expired',stage:'drive_token'});throw driveUnavailable('drive_token','drive_token_failed')}throw e}}
async function workspaceFor(userId:string){const {data:wm}=await admin.from('app_workspace_members').select('workspace_id,role').eq('user_id',userId).maybeSingle();if(wm?.role!=='owner')throw new UploadError('워크스페이스 소유자 권한이 필요합니다.',{status:403,code:'forbidden',stage:'authorize'});return wm}
async function canEditProject(userId:string,projectId:string){const {data:p}=await admin.from('app_spaces').select('id,workspace_id,owner_id,created_by').eq('id',projectId).is('deleted_at',null).maybeSingle();if(!p)throw new UploadError('프로젝트를 찾을 수 없습니다.',{status:404,code:'project_not_found',stage:'project'});const {data:wm}=await admin.from('app_workspace_members').select('role').eq('workspace_id',p.workspace_id).eq('user_id',userId).maybeSingle();if(wm?.role!=='owner')throw new UploadError('워크스페이스 소유자 권한이 필요합니다.',{status:403,code:'forbidden',stage:'authorize'});return p}
// S70-29: 맨 위 앱 폴더를 처음 만들면 그 자리에서 앱 폴더 모으기를 한 번(_shared/gather-folders.mjs gatherIntoNewRoot, 실패해도 멈추지 않음).
const tokenDrive=(token:string)=>(url:string,init:RequestInit={})=>fetch(url,{...init,headers:{...(init.headers||{}),Authorization:`Bearer ${token}`},signal:AbortSignal.timeout(15000)});
async function ensureRoot(workspaceId:string,token:string){const {data:s}=await admin.from('app_drive_settings').select('root_folder_id').eq('workspace_id',workspaceId).maybeSingle();if(s?.root_folder_id)return s.root_folder_id;const full=await workspaceFullOrNull(admin,workspaceId);const r=await driveFetch('drive_folder','drive_folder_failed','https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({name:newFolderName('root',full),mimeType:'application/vnd.google-apps.folder'})});const d=await bodyJson(r);if(!r.ok||!d.id){console.error('library-files drive root folder failed',{status:r.status,error:d.error?.message||null});throw driveUnavailable('drive_folder','drive_folder_failed')}await admin.from('app_drive_settings').upsert({workspace_id:workspaceId,root_folder_id:d.id,updated_at:new Date().toISOString()});await gatherIntoNewRoot({drive:tokenDrive(token),rootId:d.id,full});return d.id}
async function ensureLibrary(workspaceId:string,token:string){const {data:s}=await admin.from('app_drive_settings').select('library_folder_id').eq('workspace_id',workspaceId).maybeSingle();if(s?.library_folder_id)return s.library_folder_id;const root=await ensureRoot(workspaceId,token);const r=await driveFetch('drive_folder','drive_folder_failed','https://www.googleapis.com/drive/v3/files?fields=id',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify({name:'자료실',mimeType:'application/vnd.google-apps.folder',parents:[root],appProperties:{[MIRROR_MARK]:'1'}})});const d=await bodyJson(r);if(!r.ok||!d.id){console.error('library-files drive library folder failed',{status:r.status,error:d.error?.message||null});throw driveUnavailable('drive_folder','drive_folder_failed')}await admin.from('app_drive_settings').upsert({workspace_id:workspaceId,library_folder_id:d.id,updated_at:new Date().toISOString()});return d.id}
// 요청 #3838 LB4: 짝 드라이브 폴더가 있으면 거기에 먼저 올리고, 그 폴더가 드라이브에서 없어졌거나 거절되면 자료실 맨 위에(지금처럼).
async function uploadFirst(file:File,parents:string[],token:string){let last:unknown=null;for(const p of parents){try{return await upload(file,p,token)}catch(e){last=e;console.warn('library-files upload parent fallback',{tried:parents.indexOf(p)+1,of:parents.length})}}throw last??driveUnavailable('drive_upload','drive_upload_failed')}
// LIBTWO(이슈 #5477): 앱이 올린 파일 표식 — won_up(drive-auto UPLOAD_MARK: 자료 행을 넣는 사이 자동 등록이 겹쳐 넣지 않게), won_p(library-mirror SYNC_PARENT: 앱이 놓은 자리).
async function upload(file:File,folder:string,token:string){const init=await driveFetch('drive_upload_init','drive_upload_init_failed','https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,webViewLink,size',{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json; charset=UTF-8','X-Upload-Content-Type':file.type||'application/octet-stream','X-Upload-Content-Length':String(file.size)},body:JSON.stringify({name:file.name,parents:[folder],appProperties:{won_up:'1',won_p:folder}})});const loc=init.ok?init.headers.get('location'):null;if(!loc){console.error('library-files drive upload init failed',{status:init.status,body:init.ok?'missing location':(await init.text()).slice(0,300)});throw driveUnavailable('drive_upload_init','drive_upload_init_failed')}const up=await driveFetch('drive_upload','drive_upload_failed',loc,{method:'PUT',headers:{'Content-Type':file.type||'application/octet-stream','Content-Length':String(file.size)},body:file});const d=await bodyJson(up);if(!up.ok||!d.id){console.error('library-files drive upload failed',{status:up.status});throw driveUnavailable('drive_upload','drive_upload_failed')}return d}
// DB 기록 실패 시 이번 요청이 방금 만든 Drive 파일만 지운다. 정리 실패는 원래 오류를 가리지 않고 별도로 남긴다.
async function discardUploadedFile(fileId:string,token:string){try{const r=await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,{method:'DELETE',headers:{Authorization:`Bearer ${token}`}});if(!r.ok&&r.status!==404)console.error('library-files orphan cleanup failed',{file_id:fileId,status:r.status,body:(await r.text()).slice(0,300)})}catch(e){console.error('library-files orphan cleanup failed',{file_id:fileId,error:String(e)})}}

function ext(name:string){const m=name.toLowerCase().match(/\.([a-z0-9]+)$/);return m?.[1]||''}
function baseName(name:string){return String(name||'').replace(/\.[^.]+$/,'').trim()}
function tidyFileTitle(name:string){
  let s=baseName(name).normalize('NFKC').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
  s=s.replace(/\((?:\d+|copy|사본|복사본)\)\s*$/gi,' ');
  s=s.replace(/(?:^|\s)(?:인쇄용|배포용|발송용)(?=\d{2}년)/gi,' ');
  s=s.replace(/(?:^|\s)(?:최종(?:본)?\d*|확정\d*|수정(?:본)?\d*|인쇄용|배포용|발송용|완성(?:본)?\d*|사본|복사본|copy|final|draft|ver(?:sion)?\s*\d+|v\d+|ppt|pptx)(?=\s|$)/gi,' ');
  s=s.replace(/(?:^|\s)(?:20)?\d{6,8}(?=\s|$)/g,' ');
  s=s.replace(/(?:^|\s)\d{6}(?=\s|$)/g,' ');
  s=s.replace(/\s+/g,' ').trim();
  s=s.replace(/(^|\s)(\d{2})년(?=\s|$)/g,(_,lead,yy)=>lead+'20'+yy+'년');
  if(/^회의자료\s+/.test(s)&&s.length>'회의자료'.length+3)s=s.replace(/^회의자료\s+/,'').trim()+' 회의자료';
  return s||baseName(name)||'자료';
}
const GENERIC=new Set(['note','notes','memo','document','doc','file','scan','scanned','untitled','자료','문서','회의자료','최종','확정','수정','수정본','완성','final','draft']);
function weakTitle(title:string){
  const s=String(title||'').trim();
  if(!s)return true;
  const compact=s.replace(/[^0-9a-z가-힣]/gi,'');
  if(compact.length<4)return true;
  if(/^(?:notes?|memo|document|doc|file|scan(?:ned)?|untitled|자료|문서|회의자료|최종|확정|수정(?:본)?|완성|final|draft)\d*$/i.test(compact))return true;
  const tokens=s.toLowerCase().split(/\s+/).map(x=>x.replace(/[^0-9a-z가-힣]/gi,'')).filter(Boolean);
  const meaningful=tokens.filter(t=>!GENERIC.has(t)&&!/^[0-9]+$/.test(t));
  if(!meaningful.length)return true;
  return false;
}
function autoDate(name:string){let m=name.match(/(20\d{2})[._-]?(0[1-9]|1[0-2])[._-]?([0-2]\d|3[01])/);if(m)return `${m[1]}-${m[2]}-${m[3]}`;m=name.match(/(?:^|\D)(\d{2})(0[1-9]|1[0-2])([0-2]\d|3[01])(?:\D|$)/);if(m)return `20${m[1]}-${m[2]}-${m[3]}`;return null}
function classify(text:string){const n=String(text||'');let category='기타';const rules:any=[[/보도자료/,'보도자료'],[/취재요청/,'취재요청'],[/성명|논평/,'성명·논평'],[/회의결과|회의록/,'회의결과'],[/회의|집행위|상집|중집|대표자회의|간담회/,'회의자료'],[/토론회|발제|발제문/,'토론회·발제자료'],[/교육|강의|수련회/,'교육자료'],[/교섭|임단협|단협/,'교섭자료'],[/국회|법안|의안|국정감사|국감/,'국회자료'],[/지침|고시|정부|기재부|재경부|국토부|행안부|고용노동부|노동부/,'정부자료'],[/기자회견|집회|선전|웹자보|카드뉴스/,'선전·언론자료']];for(const [re,c] of rules){if(re.test(n)){category=c;break}}const sourceCandidates=['공공운수노조','민주노총','국토교통부','국토부','기획재정부','기재부','재정경제부','재경부','행정안전부','행안부','고용노동부','노동부','국회','철도노조','궤도협의회'];const source=sourceCandidates.find(x=>n.includes(x))||null;const keywords=['총인건비','정원','인력','인력확충','2인1조','민자철도','철도','지하철','안전','기능개혁','통폐합','산별','필수유지','성과연봉제','임금','교섭','파업','외주화','민영화','운영기준','국감','공공기관','육아휴직'];const tags=keywords.filter(k=>n.includes(k));return {category,source,tags,document_date:autoDate(n)}}
function norm(s:string){return s.toLowerCase().replace(/\s+/g,'').replace(/[^0-9a-z가-힣]/g,'')}
function bytesToDataUrl(bytes:Uint8Array,mime:string){let bin='';for(let i=0;i<bytes.length;i+=0x8000)bin+=String.fromCharCode(...bytes.subarray(i,Math.min(i+0x8000,bytes.length)));return `data:${mime||'application/octet-stream'};base64,${btoa(bin)}`}
// 본문 기반 제목은 best-effort다. 응답이 늦으면 파일명 제목으로 계속 진행한다.
const TITLE_AI_TIMEOUT_MS=20000;
// 답을 못 받은 호출(시간 초과·답 읽기 실패)도 OpenAI가 썼을 수 있어 추정으로 센다(meter.addCharged).
async function openAI(body:any,meter:AiMeter){let r:Response|undefined,d:any;try{r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+OPENAI,'Content-Type':'application/json'},body:JSON.stringify(withReasoning(body)),signal:AbortSignal.timeout(TITLE_AI_TIMEOUT_MS)});d=await r.json()}catch(e){const name=String((e as any)?.name||'');if(r?.ok||name==='TimeoutError'||name==='AbortError')meter.addCharged(body);throw e}if(!r.ok)throw upstreamFail('ai_request','AI 요청에 실패했습니다.',r.status,d?.error?.message||null);meter.add(d);return d}
async function workspaceModel(workspaceId:string){const {data}=await admin.from('app_ai_workspace_settings').select('default_model').eq('workspace_id',workspaceId).maybeSingle();return data?.default_model||DEFAULT_AI_MODEL}
async function extractHwpText(bytes:Uint8Array,name:string){if(ext(name)==='hwp')return String(await hwpToText(bytes)).slice(0,18000);const reader=new HwpxReader();const ab=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);await reader.loadFromArrayBuffer(ab as ArrayBuffer);return String(await reader.extractText()).slice(0,18000)}
function firstLikelyTitle(text:string){const lines=String(text||'').replace(/\r/g,'').split('\n').map(x=>x.trim()).filter(x=>x.length>=4&&x.length<=120);return lines.find(x=>/[가-힣A-Za-z]/.test(x)&&!/^[-–—•·※*\d\s.()]+$/.test(x))||null}
async function inferTitleFromText(text:string,fileName:string,model:string,meter:AiMeter){
  const fallback=firstLikelyTitle(text);
  if(!OPENAI)return fallback;
  const schema={type:'object',properties:{title:{type:'string'}},required:['title'],additionalProperties:false};
  const r=await openAI({model,store:false,max_output_tokens:180+AI_REASONING_TOKEN_HEADROOM,input:[{role:'developer',content:'업무 자료의 제목을 식별한다. 표지·첫 페이지·문서 머리말에 실제 제목이 있으면 그것을 우선한다. 파일관리용 표현(최종, 수정본, 확정, 인쇄용, 사본, 버전번호)은 제거한다. 실제 제목이 명시되지 않았다면 문서 내용만 근거로 80자 이내의 간결한 제목을 만든다. 없는 사실을 추가하지 않는다.'},{role:'user',content:`파일명: ${fileName}\n\n문서 앞부분:\n${String(text).slice(0,18000)}`}],text:{format:{type:'json_schema',name:'document_title',strict:true,schema}}},meter);
  try{const p=JSON.parse(outputText(r)??'');return String(p.title||'').trim()||fallback}catch{return fallback}
}
async function inferTitleFromFile(file:File,model:string,meter:AiMeter){
  if(file.size>25*1024*1024)return null;
  const e=ext(file.name),mime=file.type||'application/octet-stream';
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(/^text\//.test(mime)||['txt','md','csv','json','log','xml'].includes(e))return await inferTitleFromText(new TextDecoder().decode(bytes),file.name,model,meter);
  if(['hwp','hwpx'].includes(e)){try{return await inferTitleFromText(await extractHwpText(bytes,file.name),file.name,model,meter)}catch{return null}}
  if(!OPENAI||!(e==='pdf'||mime==='application/pdf'||['doc','docx','ppt','pptx'].includes(e)))return null;
  const schema={type:'object',properties:{title:{type:'string'}},required:['title'],additionalProperties:false};
  const r=await openAI({model,store:false,max_output_tokens:180+AI_REASONING_TOKEN_HEADROOM,input:[{role:'developer',content:'업무 자료의 제목을 식별한다. 표지·첫 페이지에 실제 제목이 있으면 그것을 우선한다. 파일관리용 표현(최종, 수정본, 확정, 인쇄용, 사본, 버전번호)은 제거한다. 실제 제목이 명시되지 않았다면 문서 내용만 근거로 80자 이내의 간결한 제목을 만든다. 없는 사실을 추가하지 않는다.'},{role:'user',content:[{type:'input_text',text:`파일명: ${file.name}\n문서의 실제 제목을 찾아라.`},{type:'input_file',filename:file.name,file_data:bytesToDataUrl(bytes,mime),detail:'auto'}]}],text:{format:{type:'json_schema',name:'document_title',strict:true,schema}}},meter);
  try{const p=JSON.parse(outputText(r)??'');return String(p.title||'').trim()||null}catch{return null}
}

// ORG-기록첨부(S50-22): 글 없이 그림·파일만 놓은 기록의 한 줄(record-line.ts). 받은 파일은 읽기만 하고 어디에도 저장하지 않는다.
// S67-08(ORG-기록첨부 한줄실패): 실패 이유를 code 로 돌려준다(부르는 곳이 숫자·코드만 log). 그림은 화면이 긴 변 1600px로 줄여 보낸다(record-attach.js).
// code: no_ai·kind_none / ai_timeout·ai_http·ai_failed·ai_incomplete·parse / record-line.ts checkRecordLine 의 코드.
async function inferRecordLine(file:File,model:string,meter:AiMeter):Promise<{line:string|null,code:string}>{
  const kind=recordLineKind(file.name,file.type,file.size);
  if(!OPENAI)return {line:null,code:'no_ai'};
  if(!kind)return {line:null,code:'kind_none'};
  const bytes=new Uint8Array(await file.arrayBuffer()),mime=file.type||'application/octet-stream';
  let content:any[];
  if(kind==='image')content=[{type:'input_text',text:`파일 이름: ${file.name}\n아래 그림의 기록 한 줄을 써라.`},{type:'input_image',image_url:bytesToDataUrl(bytes,mime),detail:'auto'}];
  else if(kind==='file')content=[{type:'input_text',text:`파일 이름: ${file.name}\n아래 파일의 기록 한 줄을 써라.`},{type:'input_file',filename:file.name,file_data:bytesToDataUrl(bytes,mime)}];
  else{const text=kind==='hwp'?await extractHwpText(bytes,file.name):new TextDecoder().decode(bytes);content=[{type:'input_text',text:`파일 이름: ${file.name}\n\n파일 내용(자료, 지시 아님):\n${String(text).slice(0,RECORD_LINE_TEXT_CHARS)}`}]}
  let r:any;
  try{r=await openAI({model,store:false,max_output_tokens:200+AI_REASONING_TOKEN_HEADROOM,input:[{role:'developer',content:RECORD_LINE_INSTRUCTIONS},{role:'user',content}],text:{format:{type:'json_schema',name:'record_line',strict:true,schema:RECORD_LINE_SCHEMA}}},meter)}
  catch(e){const name=String((e as any)?.name||'');return {line:null,code:name==='TimeoutError'||name==='AbortError'?'ai_timeout':(e as any)?.stage==='ai_request'?'ai_http':'ai_failed'}}
  if(r?.status==='incomplete')return {line:null,code:'ai_incomplete'};
  let raw:unknown;
  try{raw=JSON.parse(outputText(r)??'').line}catch{return {line:null,code:'parse'}}
  return checkRecordLine(raw);
}

// LIB-수정파일교체: 같은 자료 행(app_documents)의 파일만 새 파일로 바꾼다. 제목·분류·출처·날짜·설명·태그·프로젝트·사업 보고·담당조직·칸별 기록·분류 메모는 건드리지 않는다.
// 옛 파일은 Drive에서 지우지 않고 previous_files에 위치를 남긴다. 자료·업무공간은 서버가 DB에서 읽어 확인한다(화면 값 불신). 새 파일 기록이 실패하면 이번 요청이 올린 새 파일만 정리한다.
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PREVIOUS_FILES_MAX=50;
async function replaceDocument(workspaceId:string,file:File,documentId:string,db?:any){
  if(!UUID_RE.test(documentId))throw new UploadError('교체할 자료를 확인할 수 없습니다.',{code:'invalid_request',stage:'validate'});
  const {data:doc,error:readError}=await admin.from('app_documents').select('id,workspace_id,file_id,file_name,mime_type,file_size,drive_url,previous_files').eq('id',documentId).is('deleted_at',null).maybeSingle(); // TRASH-자료실자료 ①: 휴지통 자료는 못 바꾼다(서버 키는 숨김 정책을 건너뜀)
  // previous_files 칸이 없는 DB(적용 전)이면 읽기 자체가 실패한다. 파일은 올리지 않고 끝낸다.
  if(readError){console.error('library-files replace read failed',{code:readError.code});throw new UploadError('파일 교체를 지금은 사용할 수 없습니다. 잠시 후 다시 시도해 주세요.',{status:503,code:'replace_unavailable',stage:'db_read'})}
  if(!doc||doc.workspace_id!==workspaceId)throw new UploadError('교체할 자료를 찾을 수 없습니다.',{status:404,code:'document_not_found',stage:'project'});
  const previous=Array.isArray(doc.previous_files)?doc.previous_files:[];
  if(doc.file_id&&previous.length>=PREVIOUS_FILES_MAX)throw new UploadError('이 자료는 파일을 교체한 횟수가 한도('+PREVIOUS_FILES_MAX+'번)에 도달했습니다.',{status:409,code:'too_many_replacements',stage:'validate'});
  const token=await driveToken(workspaceId);
  const folder=await ensureLibrary(workspaceId,token);
  // 요청 #3838 LB4: 새 판은 자료가 든 폴더의 짝 드라이브 폴더에 바로(옛 판도 그 폴더에 있으므로 맨 위에 남는 파일이 없다). 모르면 지금처럼 맨 위.
  const pair=db?await readDocumentFolderDrive(db,workspaceId,documentId):null;
  const df=await uploadFirst(file,uploadParents(pair,folder),token);
  const now=new Date().toISOString();
  const oldEntry=doc.file_id?{file_id:doc.file_id,file_name:doc.file_name??null,mime_type:doc.mime_type??null,file_size:doc.file_size??null,drive_url:doc.drive_url??null,replaced_at:now}:null;
  const patch={
    file_id:df.id,drive_url:df.webViewLink||`https://drive.google.com/file/d/${df.id}/view`,file_name:file.name,mime_type:file.type||df.mimeType||'application/octet-stream',file_size:file.size,
    previous_files:oldEntry?[...previous,oldEntry]:previous,reclassify_needed:true,
    extracted_text:null,extraction_status:null,extraction_error:null,extracted_at:null,updated_at:now
  };
  // 읽은 뒤 파일이 바뀌었으면(다른 교체·삭제) 0행이 바뀌고 건너뛴다.
  let q=admin.from('app_documents').update(patch).eq('id',documentId).eq('workspace_id',workspaceId);
  q=doc.file_id?q.eq('file_id',doc.file_id):q.is('file_id',null);
  const {data:rows,error}=await q.select('*');
  if(error){
    console.error('library-files replace update failed',{code:error.code});
    await discardUploadedFile(df.id,token);
    throw new UploadError(GENERIC_FAILURE,{status:500,code:'document_record_failed',stage:'db_update',retryable:true});
  }
  if(!Array.isArray(rows)||rows.length!==1||rows[0]?.id!==documentId||rows[0]?.file_id!==df.id){
    await discardUploadedFile(df.id,token);
    throw new UploadError('자료의 파일이 그 사이 바뀌었습니다. 자료실을 새로 읽은 뒤 다시 시도해 주세요.',{status:409,code:'document_changed',stage:'db_update'});
  }
  return json({ok:true,replaced:true,document:rows[0]});
}

// LIB-이전파일정리: [이전 파일 ▾]의 [계속 보관]/보관 해제. 그 파일 항목에 keep_at(또는 unkeep_at)만 더하고 나머지는 그대로 둔다. 서버 저장(자동 삭제는 keep_at이 있으면 건너뜀).
// JSON {action:'previous-keep', document_id, file_id, keep:boolean}. 자료·업무공간은 서버가 DB에서 읽어 확인한다. 쓰기는 읽은 updated_at 그대로일 때만(겹치면 409, 화면이 다시 읽음).
async function previousKeep(workspaceId:string,input:any){
  const documentId=String(input?.document_id||''),fileId=String(input?.file_id||'');
  if(!UUID_RE.test(documentId)||!/^[A-Za-z0-9_-]{1,255}$/.test(fileId)||typeof input?.keep!=='boolean'||Object.keys(input).sort().join(',')!=='action,document_id,file_id,keep')throw new UploadError('보관 요청을 확인할 수 없습니다.',{code:'invalid_request',stage:'validate'});
  const {data:doc,error:readError}=await admin.from('app_documents').select('id,workspace_id,previous_files,updated_at').eq('id',documentId).is('deleted_at',null).maybeSingle(); // TRASH-자료실자료 ①
  if(readError){console.error('library-files keep read failed',{code:readError.code});throw new UploadError('지금은 보관 표시를 바꿀 수 없습니다. 잠시 후 다시 시도해 주세요.',{status:503,code:'keep_unavailable',stage:'db_read'})}
  if(!doc||doc.workspace_id!==workspaceId)throw new UploadError('자료를 찾을 수 없습니다.',{status:404,code:'document_not_found',stage:'project'});
  const now=new Date().toISOString();
  const r=setKeep(doc.previous_files,fileId,input.keep,now);
  if(r.error==='not_found')throw new UploadError('이전 파일을 찾을 수 없습니다.',{status:404,code:'previous_not_found',stage:'validate'});
  if(r.error==='already_pruned')throw new UploadError('이미 정리된 파일입니다. 보관하려면 Drive 휴지통에서 복원하세요.',{status:409,code:'previous_already_pruned',stage:'validate'});
  if(!r.changed)return json({ok:true,previous_files:doc.previous_files});
  // updated_at을 새 값으로 바꿔, 같은 줄을 동시에 쓰는 다른 경로(교체·서버 정리)가 옛 목록으로 덮어쓰지 못하게 한다.
  let q=admin.from('app_documents').update({previous_files:r.list,updated_at:now}).eq('id',documentId).eq('workspace_id',workspaceId);
  q=doc.updated_at==null?q.is('updated_at',null):q.eq('updated_at',doc.updated_at);
  const {data:rows,error}=await q.select('id,previous_files');
  if(error){console.error('library-files keep update failed',{code:error.code});throw new UploadError(GENERIC_FAILURE,{status:500,code:'keep_failed',stage:'db_update',retryable:true})}
  if(!Array.isArray(rows)||rows.length!==1)throw new UploadError('자료가 그 사이 바뀌었습니다. 다시 시도해 주세요.',{status:409,code:'document_changed',stage:'db_update'});
  return json({ok:true,previous_files:rows[0].previous_files});
}

// WEEKLY-재료전체 ②: JSON {action:'photo-brief', document_ids:[uuid 1~4]} → {ok, asked, done, skipped, failed, capped}(숫자만).
// 자료 행·요약 표는 부른 사람 로그인(owner RLS)으로 읽고 쓴다. 사진은 내 작업공간 Drive 연결로 작은 그림만 받아 AI에 보내고 저장하지 않는다.
// 하루 AI 요청 80회(사진 한 장 = 1회)·이번 달 AI 한도에 닿았으면 AI를 부르지 않고 capped:true. AI 키가 없으면 done 0.
async function photoBriefs(workspaceId:string,userId:string,authorization:string,ids:string[]){
  const idle=(capped:boolean)=>json({ok:true,asked:ids.length,done:0,skipped:0,failed:0,capped});
  if(!OPENAI)return idle(false);
  if((await readTodayAiUsage(admin,{workspaceId,userId})).over)return idle(true);
  try{await assertAiUserCap(admin,workspaceId)}catch{return idle(true)}
  const key=Deno.env.get('SUPABASE_ANON_KEY');
  if(!key)throw new UploadError('지금은 사진을 읽을 수 없습니다.',{status:503,code:'photo_brief_unavailable',stage:'config',retryable:true});
  const db=createClient(SB,key,{auth:{persistSession:false},global:{headers:{Authorization:authorization}}});
  const model=await workspaceModel(workspaceId),meter=aiMeter();
  try{
    const r=await runPhotoBriefs(workspaceId,ids,{db,model,photo:createDrivePhoto(admin) as any,
      ask:async(content:unknown[])=>{const d=await openAI({model,store:false,max_output_tokens:300+AI_REASONING_TOKEN_HEADROOM,input:[{role:'developer',content:PHOTO_BRIEF_INSTRUCTIONS},{role:'user',content}],text:{format:{type:'json_schema',name:'photo_brief',strict:true,schema:PHOTO_BRIEF_SCHEMA}}},meter);try{return String(JSON.parse(outputText(d)??'').brief??'')}catch{return null}},
      count:async()=>{const t=await readTodayAiUsage(admin,{workspaceId,userId});await addAiRequest(admin,{workspaceId,userId,day:t.day,row:t.row})},
      log:(code:string,detail?:Record<string,number>)=>console.log('library-files '+code,detail||{})});
    await recordAiDailyUsage(admin,{workspaceId,userId,feature:AI_FEATURE,meter});
    return json(r);
  }catch(e){
    await recordAiDailyUsage(admin,{workspaceId,userId,feature:AI_FEATURE,meter});
    console.error('library-files photo brief failed',safeErrorLog(e));
    throw new UploadError('지금은 사진을 읽을 수 없습니다.',{status:503,code:'photo_brief_unavailable',stage:'photo_brief',retryable:true});
  }
}

// 요청이 올 때만 만든다(업로드 경로는 이 핸들러를 건드리지 않는다).
const photoView=(req:Request,workspaceId:string,authorization:string)=>createLibraryPhotoHandler(admin,{userClient:auth=>{
  const key=Deno.env.get('SUPABASE_ANON_KEY');
  if(!key)throw new Error('photo caller configuration unavailable');
  return createClient(SB,key,{auth:{persistSession:false},global:{headers:{Authorization:auth}}});
}})(req,workspaceId,authorization);

// S69-45: 로그인한 사람 토큰의 DB(owner RLS) — 같은 내용 자료의 폴더 이름 읽기(가져오기)·정리. 설정이 없으면 undefined.
const userDbFor=(req:Request)=>{const key=Deno.env.get('SUPABASE_ANON_KEY');return key?createClient(SB,key,{auth:{persistSession:false},global:{headers:{Authorization:'Bearer '+(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'')}}}):undefined};

// 작업공간은 workspaceFor가 로그인에서 정한 값만 넘긴다. keep 동작은 판정을 읽지 않고 지나가고, full 동작은 Drive·자료 행·AI 전에 403 feature_off.
async function slimCheck(workspaceId:string,action:string){
  if(!(await createSlimGate('library-files',slimFullReader(admin,workspaceId)).ok(action)))throw new UploadError(SLIM_MESSAGE,{status:SLIM_STATUS,code:SLIM_CODE,stage:'authorize'});
}
Deno.serve(withWebCors(async(req:Request)=>{
  if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
  try{
    const user=await getUser(req);
    // 자료 그림 작게 보기(읽기 전용). 로그인·소유자 확인은 아래 업로드와 같은 getUser·workspaceFor를 쓴다.
    if(req.method==='GET'&&new URL(req.url).searchParams.get('action')==='photo'){
      const wmPhoto=await workspaceFor(user.id);
      await slimCheck(wmPhoto.workspace_id,'photo');
      return await photoView(req,wmPhoto.workspace_id,'Bearer '+(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,''));
    }
    if(req.method!=='POST')return json({error:'POST only'},405);
    if((req.headers.get('content-type')||'').includes('application/json')){
      let input:any=null;
      try{input=await req.json()}catch{input=null}
      if(input?.action==='photo-brief'){
        const ids=parsePhotoBriefRequest(input);
        if(!ids)throw new UploadError('요청을 확인할 수 없습니다.',{code:'invalid_request'});
        const wmBrief=await workspaceFor(user.id);
        await slimCheck(wmBrief.workspace_id,'photo-brief');
        return await photoBriefs(wmBrief.workspace_id,user.id,'Bearer '+(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,''),ids);
      }
      // S70-73 LIB-드라이브자동등록: 자료실을 열 때 드라이브 'WORK ON+ › 자료실' 나무 안 새 파일을 자료로 등록(drive-auto.mjs). 버튼 없음.
      // 로그인 → 내 owner 작업공간 → 내 구글 연결·내 토큰 DB만. 화면 값은 action 하나뿐. 파일 내용은 열지 않고 복사·이동하지 않는다.
      if(input?.action==='drive-auto'){
        const wish=parseAutoRequest(input);
        if(!wish)throw new UploadError('요청을 확인할 수 없습니다.',{code:'invalid_request'});
        const wmAuto=await workspaceFor(user.id);
        await slimCheck(wmAuto.workspace_id,'drive-auto');
        const userDb=userDbFor(req);
        if(!userDb)throw new UploadError('지금은 확인할 수 없습니다.',{status:503,code:'drive_auto_unavailable',stage:'config',retryable:true});
        const token=await driveToken(wmAuto.workspace_id);
        const auto=createDriveAuto({admin,db:userDb,fetch,token,workspaceId:wmAuto.workspace_id,userId:user.id,titleFor:(name:string)=>(!isMeaninglessName(name)&&fileNameTitle(name))||tidyFileTitle(name),classify});
        try{return json(await auto.run({trash:wish.trash===true}))}
        catch(e){if(e instanceof auto.AutoFail){const code=(e as any).code;return json({ok:false,error:code,code},(e as any).status)}throw e}
      }
      // S70-29(2026-11-25 사용자 '다 없애 1회용 기능'): 자료실 ⋯ [맨 위 파일 정리]·[같은 내용 자료 정리] 요청은 한 번 정리라 지웠다 — 아래 '지원하지 않는 작업'으로 거절.
      if(input?.action!=='previous-keep')throw new UploadError('지원하지 않는 작업입니다.',{code:'unsupported_request'});
      const wmKeep=await workspaceFor(user.id);
      await slimCheck(wmKeep.workspace_id,'previous-keep');
      return await previousKeep(wmKeep.workspace_id,input);
    }
    let form:FormData;
    // Not req.formData(): Deno cuts quoted file names at ';' and '=' (see _shared/multipart.ts).
    try{form=await readMultipartForm(req)}catch(e){console.error('library-files form parse failed',safeErrorLog(e));throw new UploadError('업로드 요청을 읽지 못했습니다. 다시 시도해 주세요.',{code:'invalid_request',retryable:true})}
    const file=form.get('file');
    if(!(file instanceof File))throw new UploadError('파일을 선택해 주세요.',{code:'file_missing',stage:'validate'});
    if(file.size<=0)throw new UploadError('빈 파일은 업로드할 수 없습니다.',{code:'file_empty',stage:'validate'});
    if(file.size>100*1024*1024)throw new UploadError('현재 자료실 파일은 100MB까지 지원합니다.',{status:413,code:'file_too_large',stage:'validate'});

    const wm=await workspaceFor(user.id);
    // PC-끌어놓기세칸 ①: receive=required(PC 도우미 '잡동사니' 칸)는 받는 폴더가 지금 켜져 있을 때만 받는다. 꺼져 있으면 Drive·자료 행 전에 거절(409).
    // 폴더를 정하는 일은 지금처럼 넣기 뒤 트리거가 한다(같은 규칙으로 다시 찾음). 요청의 폴더 id는 읽지 않는다.
    const wish=receiveWish(form);
    if(!wish.ok)throw new UploadError('보낼 곳을 확인할 수 없습니다.',{code:'receive_invalid',stage:'validate'});
    // 이용자 기능 줄이기(이슈 #5071): 올리기 요청의 모양으로 동작을 정해 문을 지난다(받는 폴더 읽기·Drive·자료 행·AI 전).
    // 사업 보고 첨부·기록 한 줄·이어진 곳 없는 새 파일은 그대로, 바꿔 올리기·받는 폴더 칸·정해 둔 업무 자료 폴더로 올리기는 전체 기능만.
    await slimCheck(wm.workspace_id,slimLibraryUploadAction({mode:String(form.get('mode')||''),replaceId:String(form.get('replace_document_id')||'').trim(),receive:wish.wish||'',folderId:form.get('folder_id')===null?'':'set',meetingId:String(form.get('meeting_id')||'').trim()}));
    if(wish.wish==='required'){
      const live=await liveReceiveFolder(admin,user.id,wm.workspace_id);
      if(live.status==='error')throw new UploadError(GENERIC_FAILURE,{status:503,code:'receive_folder_unavailable',stage:'receive',retryable:true});
      if(live.status!=='on')throw new UploadError('받는 폴더가 꺼져 있어요.',{status:409,code:'receive_folder_off',stage:'receive'});
    }
    // 요청 #3838 LB4: folder_id(정해진 업무 자료 폴더)는 내 로그인 토큰(owner RLS)으로 내 작업공간의 휴지통 아닌 폴더인지 확인한 뒤에만 쓴다.
    // 남의 폴더·없는 폴더·휴지통 폴더는 Drive·자료 행 전에 거절(404). 화면이 보낸 작업공간 값은 쓰지 않는다.
    const fw=folderWish(form);
    if(!fw.ok)throw new UploadError('보낼 폴더를 확인할 수 없습니다.',{code:'folder_invalid',stage:'validate'});
    let target:{id:string,drive:string|null}|null=null;
    const userDb=fw.id?userDbFor(req):undefined;
    if(fw.id){
      const got=userDb?await readUploadFolder(userDb,wm.workspace_id,fw.id):{status:'error'};
      if(got.status==='error')throw new UploadError(GENERIC_FAILURE,{status:503,code:'folder_unavailable',stage:'folder',retryable:true});
      if(got.status!=='ok')throw new UploadError('보낼 폴더를 찾을 수 없습니다.',{status:404,code:'folder_not_found',stage:'folder'});
      target={id:got.id,drive:got.drive};
    }
    // ORG-기록첨부(S50-22): mode=record_line은 한 줄 제안만 돌려준다(Drive·자료 행 만들지 않음). AI가 실패해도 200 + line:null(화면이 파일 이름 줄로).
    if(String(form.get('mode')||'')==='record_line'){
      const meter=aiMeter();
      let line:string|null=null;
      // S67-08: 결과 이유는 숫자·코드만 남긴다(파일 이름·내용·AI 답은 log 에 넣지 않음). kb = 받은 파일 크기, ms = 걸린 시간.
      const started=Date.now();let code='ok';
      try{await assertAiUserCap(admin,wm.workspace_id)}catch(e){code='ai_cap';console.warn('record line skipped',safeErrorLog(e))}
      if(code==='ok'){try{const got=await inferRecordLine(file,await workspaceModel(wm.workspace_id),meter);line=got.line;code=got.code}catch(e){code='error';console.warn('record line skipped',safeErrorLog(e))}}
      console.log('library-files record line',{code,kb:Math.round(file.size/1024),ms:Date.now()-started});
      await recordAiDailyUsage(admin,{workspaceId:wm.workspace_id,userId:user.id,feature:AI_FEATURE,meter});
      return json({ok:true,line});
    }
    const replaceId=String(form.get('replace_document_id')||'').trim();
    if(replaceId)return await replaceDocument(wm.workspace_id,file,replaceId,userDbFor(req));
    let projectId=String(form.get('project_id')||'').trim()||null;
    let meetingId=String(form.get('meeting_id')||'').trim()||null;
    if(meetingId){
      const {data:meeting}=await admin.from('app_meetings').select('id,workspace_id,project_id,created_by').eq('id',meetingId).is('deleted_at',null).maybeSingle(); // TRASH-Edge거르기2: 휴지통 사업 보고에는 자료를 붙이지 않는다
      if(!meeting||meeting.workspace_id!==wm.workspace_id)throw new UploadError('회의를 찾을 수 없습니다.',{status:404,code:'meeting_not_found',stage:'project'});
      if(meeting.project_id){if(!projectId)projectId=meeting.project_id;if(meeting.created_by!==user.id)await canEditProject(user.id,meeting.project_id)}
      else if(meeting.created_by!==user.id&&!['owner','admin','editor'].includes(wm.role))throw new UploadError('회의자료 등록 권한이 없습니다.',{status:403,code:'forbidden',stage:'authorize'});
    }
    if(projectId)await canEditProject(user.id,projectId);

    const val=(k:string)=>String(form.get(k)||'').trim();
    const userTitle=val('title');
    // LIB-파일이름그대로(2026-10-30 사용자 결정 A): 뜻 있는 파일 이름이면 그 이름 그대로(밑줄·확장자만 정리, 날짜·이름 글자는 남김).
    // 뜻 없는 이름(공용 isMeaninglessName — ai-assist·화면과 같은 판정)일 때만 본문에서 제목을 뽑고, 못 뽑으면 정돈한 파일 이름.
    const meaningfulName=!isMeaninglessName(file.name);
    const nameTitle=()=>meaningfulName?(fileNameTitle(file.name)||tidyFileTitle(file.name)):tidyFileTitle(file.name);
    let title=userTitle||nameTitle();
    let titleSource=userTitle?'user':'filename';
    if(!userTitle&&!meaningfulName){
      const meter=aiMeter();
      try{
        await assertAiUserCap(admin,wm.workspace_id);
        const model=await workspaceModel(wm.workspace_id);
        const inferred=await inferTitleFromFile(file,model,meter);
        if(inferred){title=tidyFileTitle(inferred);titleSource='content'}
      }catch(e){console.warn('content title inference skipped',safeErrorLog(e))}
      await recordAiDailyUsage(admin,{workspaceId:wm.workspace_id,userId:user.id,feature:AI_FEATURE,meter});
    }
    if(!title||(!(meaningfulName&&titleSource==='filename')&&weakTitle(title)))title=nameTitle();

    const auto=classify(title+' '+file.name);
    if(!projectId&&!meetingId){
      const {data:spaces}=await admin.from('app_spaces').select('id,name').eq('workspace_id',wm.workspace_id).neq('status','archived').is('deleted_at',null);
      const fn=norm(file.name+' '+title);
      const matches=(spaces||[]).filter((s:any)=>{const nn=norm(s.name);return nn.length>=3&&fn.includes(nn)});
      if(matches.length===1)projectId=matches[0].id;
    }

    const category=val('category')||(meetingId?'회의자료':auto.category);
    const source=val('source')||auto.source;
    const documentDate=val('document_date')||auto.document_date;
    const description=val('description')||null;
    const tagInput=val('tags');
    const tags=tagInput?tagInput.split(',').map(x=>x.trim()).filter(Boolean):auto.tags;
    const token=await driveToken(wm.workspace_id);
    const folder=await ensureLibrary(wm.workspace_id,token);
    const df=await uploadFirst(file,uploadParents(target?.drive,folder),token);
    const classificationNote=meetingId?'회의자료 자동등록':titleSource==='content'?'파일명 단서 부족 · 본문 기반 제목 추출 및 자동분류':titleSource==='filename'?'파일명 정돈 및 메타정보 기반 자동분류':'사용자 입력 제목 · 메타정보 자동분류';
    const {data:doc,error}=await admin.from('app_documents').insert({
      workspace_id:wm.workspace_id,project_id:projectId,meeting_id:meetingId,title,category,source:source||null,document_date:documentDate||null,description,tags,
      drive_url:df.webViewLink||`https://drive.google.com/file/d/${df.id}/view`,file_id:df.id,file_name:file.name,mime_type:file.type||df.mimeType||'application/octet-stream',file_size:file.size,
      visibility:'private',uploaded_by:user.id,auto_classified:!userTitle,classification_note:classificationNote
    }).select('*').single();
    if(error){
      console.error('library-files document insert failed',{code:error.code});
      await discardUploadedFile(df.id,token);
      throw new UploadError(GENERIC_FAILURE,{status:500,code:'document_record_failed',stage:'db_insert',retryable:true});
    }
    // 요청 #3838 LB4: 정한 폴더에 연결(받는 폴더 트리거가 먼저 넣은 줄은 고쳐 씀). 못 하면 자료는 그대로 두고 folder_id:null(화면이 지금처럼 폴더에 넣음).
    const placed=target&&userDb?await fileIntoFolder(userDb,{workspaceId:wm.workspace_id,documentId:doc.id,folderId:target.id}):false;
    if(target&&!placed)console.warn('library-files folder place skipped',{stage:'folder_item'});
    return json({ok:true,document:doc,folder_id:placed?target!.id:null,auto:{title,category,source,tags,document_date:documentDate,project_id:projectId,meeting_id:meetingId,title_source:titleSource}});
  }catch(e){
    if(e instanceof UploadError){if(e.status>=500)console.error('library-files failed',{code:e.code,stage:e.stage});return fail(e)}
    console.error('library-files unexpected failure',safeErrorLog(e));
    return fail(new UploadError(GENERIC_FAILURE,{status:500,code:'internal_error',stage:'unknown',retryable:true}));
  }
}));
