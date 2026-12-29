// 사업 보고 화면의 두 목록(보고·자료) 맞추기. 이 화면을 열 때만 받는 파일이다(team.js가 import()로 부름) — 목록 자체를 읽는 길은 report-list-read.js 한 곳.
// 자료(요청 4954, 12/29): 이 화면은 보고에 붙은 자료만 본다(줄의 '회의자료 있음'·달력과 [사진] 보기의 그림). 업무 자료 화면이 이미 자료 한 벌을 받아 두었으면 그 한 벌을 쓰고,
// 아니면 붙은 자료만 받는다 — 사업 화면을 (미리) 여는 것만으로 자료 전부(약 5천 줄)를 받지 않게.
// 받은 때의 판은 모르는 것으로 두고(다시 들어올 때 한 번 새로 받음), 그 뒤로는 판이 같으면 줄을 받지 않는다.
import {readPages,listOf} from './page-reads.mjs';
import {listInfo,listRead,readStamps,saveCount,FRESH_MS} from './list-sync.mjs';
import {readDocuments,readShared,addTimeText,isColumnRefused,DOCUMENT_PAGE,DOCUMENT_ORDER} from './report-list-read.js';

export const ATTACHED_FIELDS='id,workspace_id,project_id,meeting_id,title,category,document_date,drive_url,file_id,file_name,mime_type,file_size,created_at,updated_at';
const attached=new WeakMap(); // 붙은 자료 묶음 → {stamp: 그때의 자료 판(모르면 ''), at, saves}
// 방금 받았고 그 뒤 이 탭의 저장이 없으면 다시 묻지 않는다(list-sync.mjs와 같은 규칙).
const justRead=rows=>{const got=attached.get(rows);return !!got&&got.saves===saveCount()&&Date.now()-got.at<FRESH_MS};
async function readAttached(api,workspaceId,stamp=''){
  const path=`/rest/v1/app_documents?workspace_id=eq.${workspaceId}&meeting_id=not.is.null&select=${ATTACHED_FIELDS}&${DOCUMENT_ORDER},id.asc`,saves=saveCount(),at=Date.now();
  const rows=await readPages(async from=>listOf(await api(`${path}&limit=${DOCUMENT_PAGE}&offset=${from}`)),{size:DOCUMENT_PAGE,key:'documents:attached'});
  attached.set(rows,{stamp,at,saves});
  return rows;
}
export async function readReportDocuments(api,workspaceId,options={}){
  if(listRead('documents'))return readDocuments(api,workspaceId,options);
  try{return await readAttached(api,workspaceId)}
  catch(error){if(!isColumnRefused(error))throw error;return readDocuments(api,workspaceId,options)}
}
// 붙은 자료 묶음을 맞춘다: 자료 판이 그때와 같으면 그대로(보고 판과 한 요청), 다르면 붙은 자료만 새로 받고 내용이 정말 다를 때만 새 묶음을 준다. 판을 모르는 서버면 null.
async function changedAttached(api,workspaceId,rows){
  const stamp=(await readStamps(['documents']))?.documents;
  if(!stamp)return null;
  if(attached.get(rows)?.stamp===stamp)return rows;
  const now=await readAttached(api,workspaceId,stamp);
  if(JSON.stringify(now)!==JSON.stringify(rows))return now;
  attached.set(rows,attached.get(now));
  return rows;
}

// 다시 들어온 화면이 이미 보여 주는 두 목록을 뒤에서 맞춘다. 바뀐 것이 없으면 판 요청 하나로 끝나고 null(다시 그리지 않음), 있으면 두 목록의 새 줄.
// 묻는 사이 이 탭이 무엇이든 저장했으면 저장 전 답일 수 있어 버리고 한 번 더 묻는다(상관없는 저장 때문에 다른 기기의 바뀜을 놓치지 않게).
// 그 사이에도 또 저장했으면 null(다음에 들어올 때 다시 묻는다). 아직 안 읽었거나 판을 모르는 서버면 묻지 않고 null.
export async function readChangedReports(api,workspaceId,shown){
  if(!listRead('meetings')||!(listRead('documents')||attached.has(shown.documents)))return null;
  if(justRead(shown.documents))return null;
  const same=(now,before)=>now===before||(!!listInfo(now)&&listInfo(now).stamp===listInfo(before)?.stamp);
  for(let turn=0;turn<2;turn++){
    const started=saveCount();
    const [meetings,documents]=await Promise.all([readShared('meetings',workspaceId),listRead('documents')?readShared('documents',workspaceId):changedAttached(api,workspaceId,shown.documents)]);
    if(!meetings||!documents)return null;
    if(saveCount()!==started)continue;
    const meetingsChanged=!same(meetings,shown.meetings);
    if(!meetingsChanged&&same(documents,shown.documents))return null;
    await addTimeText(api,workspaceId,meetings);
    if(saveCount()===started)return {meetings,documents,meetingsChanged};
  }
  return null;
}
