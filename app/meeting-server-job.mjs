// REC-서버정리(S49-2, 설계 docs/design/meeting-transcript-server.md 8절)에서 시작한 서버 작업 글 표. 지금은 보고 잇기·합치기(join_*, meeting-join.js)만 쓴다.
// V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제, 녹음은 앱 밖에서만' · '올린 녹음 파일을 글로 바꾸는 기능도 같이 지워'):
//   녹음기(meeting-recorder.js·phone-recorder*.js)와 녹음 정리(전사) 작업을 지켜보던 순서·띠 글·초안 버리기·멈춤 줄은 지웠다.
//   아래 FAIL_TEXT는 잇기 실패 글(joinFailText)이 없는 코드를 찾을 때 쓰고, SERVER_TEXT는 서버 글로 실패 코드를 되찾는 표다(시험이 서버 표와 맞춰 본다).

// 실패 글은 이유마다 일상어로 나눈다(REC-정리멈춤반복 11/09: 이유 없이 '그 밖' 문구만 떠 왜 멈췄는지 알 수 없었음).
// 서버 정리(Edge meeting-transcribe runStep)가 남기는 error_code를 모두 적는다. 새 코드를 서버에 더하면 여기에도 더한다(시험이 서버 코드 목록과 맞춰 본다).
const KEEP='소리는 Drive에 남아 있어요.';
const AGAIN='[다시]를 누르면 멈춘 곳부터 이어요.';
const FAIL_TEXT={
  empty_transcript:'녹음에서 글을 찾지 못했어요.',
  // REC-글못찾음: 전사 서비스 답이 글 없이 옴 · 끝까지 못 만듦(같은 소리도 다시 하면 될 수 있음).
  gemini_empty:`전사 서비스가 글 없이 답했어요. ${KEEP} ${AGAIN}`,
  gemini_incomplete:`전사 서비스가 끝까지 옮기지 못했어요. ${KEEP} ${AGAIN}`,
  // S60-9: 받아 적은 글에 같은 말이 되풀이됨(조각을 반으로 나눠 다시 하고도 남을 때).
  gemini_repeat:`전사 서비스가 같은 말을 되풀이해 적었어요. ${KEEP} ${AGAIN}`,
  draft_failed:'전사는 끝났는데 요약을 만들지 못했어요. 전사한 글은 남아 있어요. [다시]를 누르세요.',
  draft_cut:'회의가 길어 요약이 중간에 잘렸어요. 전사한 글은 남아 있어요. [다시]를 누르세요.',
  draft_timeout:'요약이 오래 걸려 멈췄어요. 전사한 글은 남아 있어요. [다시]를 누르면 멈춘 곳부터 이어요.',
  draft_step_cut:'요약이 서버 시간 안에 끝나지 않아 끊겼어요. 전사한 글은 남아 있어요. [다시]를 누르면 멈춘 곳부터 이어요.',
  daily_limit:'오늘의 AI 사용 한도에 닿아 요약을 만들지 못했어요. 내일 [다시]를 누르세요.',
  // 한도·준비 중은 [다시]를 눌러도 같은 답이다(REC-정리상태확인못함). 폰 띠는 두 줄에서 잘리므로 그 말을 앞에 둔다. 한도가 풀리거나 준비가 끝나면 [다시]로 이어진다.
  monthly_limit:`이번 달 녹음 전사 한도에 닿았어요. 한도가 풀리기 전엔 [다시]도 같아요. ${KEEP}`,
  ai_monthly_cap:'이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.',
  ai_off:'이 계정에서는 AI 기능을 쓰지 않아요.',
  too_long:'녹음은 구간마다 1시간까지 전사할 수 있어요.',
  too_large:'녹음 파일은 100MB까지 전사할 수 있어요.',
  bad_type:'녹음 파일(m4a·mp3·wav 등)만 전사할 수 있어요.',
  not_found:'녹음을 찾지 못했어요.',
  not_ready:`녹음 전사는 준비 중이에요. 준비가 끝나기 전엔 [다시]도 같아요. ${KEEP}`,
  too_many_steps:`정리가 너무 오래 걸려 멈췄어요. ${AGAIN}`,
  gemini_timeout:`전사가 오래 걸려 멈췄어요. ${KEEP} ${AGAIN}`,
  step_cut:`한 구간이 서버 시간 안에 끝나지 않아 끊겼어요. ${KEEP} ${AGAIN}`,
  interrupted:`정리가 중간에 끊겼어요. ${KEEP} ${AGAIN}`,
  busy:`정리가 중간에 끊겼어요. ${KEEP} ${AGAIN}`,
  gemini_failed:`전사 서비스가 잠깐 실패했어요. ${KEEP} ${AGAIN}`,
  gemini_upload:`전사 서비스에 소리를 올리지 못했어요. ${KEEP} ${AGAIN}`,
  gemini_file_failed:`전사 서비스가 소리 파일을 읽지 못했어요. ${KEEP}`,
  gemini_rejected:`전사 서비스가 소리 파일을 받지 않았어요. ${KEEP}`,
  bad_format:`소리 파일이 깨져 읽지 못했어요. ${KEEP}`,
  drive_failed:`Drive에서 소리를 읽지 못했어요. ${KEEP} ${AGAIN}`,
  drive_not_connected:'Google Drive 연결이 끊겼어요. 업무 자료에서 Drive를 연결한 뒤 [다시]를 누르세요.',
  usage_unavailable:`이번 달 사용량을 확인하지 못했어요. ${AGAIN}`,
  // REC-한회의로잇기(PR-2): 잇기·합치기 작업이 멈춘 이유(Edge meeting-transcribe join_*). 어느 경우에도 보고는 그대로다. 쓰는 화면은 meeting-join.js(joinFailText).
  report_changed:'그 사이 보고를 수정해서 잇지 않았어요. [다시]를 누르면 수정한 글로 처음부터 이어요.',
  report_gone:'그 보고를 찾지 못했어요. 바뀐 것은 없어요.',
  source_changed:'그 사이 합칠 보고를 수정해서 합치지 않았어요. [다시]를 누르세요.',
  source_gone:'합칠 보고나 녹음을 찾지 못했어요. 바뀐 것은 없어요.',
  already_joined:'이미 다른 보고에 들어간 녹음이에요.',
  no_first_transcript:'회의록 전문이 없는 보고에는 이어 붙일 수 없어요.',
  bad_target:'[회의] 보고에만 이어 붙일 수 있어요.',
  not_applied:'되돌릴 내용을 찾지 못했어요.',
  text_too_long:'글이 너무 길어 이어 붙일 수 없어요.',
  // S61-5 REC-전사삭제: 배포 때 돌던 서버 정리가 다음 단계에서 멈춘 이유 · 저장할 녹음이 없음.
  transcribe_off:`회의 녹음 전사는 이제 하지 않아요. 녹음 파일은 업무 자료 '회의 녹음' 폴더에 있어요.`,
  no_recording:'저장할 녹음 파일을 찾지 못했어요.',
};
// REC-한회의로잇기 PR-3: 잇기·합치기(join_*)가 멈추거나 시작하지 못한 이유 → 알림 줄·작은 알림 글. 위 표와 뜻이 다른 코드만 따로 두고
// (같은 코드라도 잇기에서는 '소리는 Drive에…'·'정리가…'가 맞지 않음), 나머지(요약 실패·한도 등)는 위 표 그대로. 어느 경우에도 보고는 그대로다.
const JOIN_FAIL_TEXT={
  busy:'그 보고는 지금 잇는 중이에요. 끝난 뒤 다시 해 주세요.',
  not_found:'그 보고나 녹음을 찾지 못했어요. 바뀐 것은 없어요.',
  not_done:'녹음 정리가 아직 끝나지 않았어요.',
  empty_transcript:'녹음에서 글을 찾지 못해 잇지 않았어요.',
  interrupted:'잇다가 중간에 끊겼어요. 보고는 그대로예요. [다시]를 누르세요.',
  too_many_steps:'잇기가 너무 오래 걸려 멈췄어요. 보고는 그대로예요. [다시]를 누르세요.',
  draft_failed:'전체 글로 요약을 다시 만들지 못했어요. 보고는 그대로예요. [다시]를 누르세요.',
  // REC-정리상태확인못함(S60-3): 답을 못 받음 — 서버가 받았는지 모르므로 '보고는 그대로'라고 하지 않는다.
  network_error:'연결이 끊겨 잇기를 확인하지 못했어요. 잠시 뒤 그 보고를 열어 확인해 주세요.',
  timeout:'연결이 끊겨 잇기를 확인하지 못했어요. 잠시 뒤 그 보고를 열어 확인해 주세요.',
};
export function joinFailText(code){
  return JOIN_FAIL_TEXT[code]||FAIL_TEXT[code]||'잇다가 멈췄어요. 보고는 그대로예요. [다시]를 누르세요.';
}
// 공용 요청(runtime api)은 실패 답의 code를 넘기지 않고 status('http_429')와 서버 글(error)만 남긴다. 서버 글은 code마다 정해진 글
// (Edge meeting-transcribe model.mjs MESSAGES)이라 그 글로 code를 되찾는다. 시험(tests/meeting-join-model.test.mjs·meeting-server-job.test.mjs)이 서버 표와 글자 그대로 맞춰 본다.
// 서버 MESSAGES에 코드를 더하면 여기에도 더한다(시험이 빠짐을 잡는다). 녹음 정리(전사) 입구용 글은 V93-RM1에 화면과 함께 지웠다.
export const SERVER_TEXT=Object.freeze({
  not_ready:'녹음 전사는 준비 중이에요.',
  monthly_limit:'이번 달 녹음 전사 한도에 닿았어요.',
  ai_monthly_cap:'이번 달 AI 사용 한도(3,000원)를 다 썼어요. 다음 달 1일에 다시 쓸 수 있어요.',
  ai_off:'이 계정에서는 AI 기능을 쓰지 않아요.',
  busy:'다른 녹음을 전사하는 중이에요. 끝난 뒤 다시 눌러 주세요.',
  too_large:'녹음 파일은 100MB까지 전사할 수 있어요.',
  too_long:'녹음은 1시간까지 전사할 수 있어요.',
  bad_type:'녹음 파일(m4a·mp3·wav 등)만 전사할 수 있어요.',
  bad_request:'요청을 확인하지 못했어요.',
  not_found:'전사 작업을 찾지 못했어요.',
  not_done:'전사가 끝난 녹음만 붙일 수 있어요.',
  drive_failed:'녹음 파일을 Drive에서 읽거나 저장하지 못했어요.',
  drive_not_connected:'Google Drive가 아직 연결되지 않았어요. 자료실에서 Drive를 연결해 주세요.', // 서버(Edge) 글 그대로 — 글로 실패 코드를 되찾는다
  gemini_failed:'전사 서비스(Gemini)가 실패했어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  gemini_upload:'전사 서비스(Gemini)에 녹음을 올리지 못했어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  gemini_timeout:'전사 서비스(Gemini) 응답이 늦어 멈췄어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  gemini_file_failed:'전사 서비스가 녹음 파일 형식을 읽지 못했어요. 녹음은 Drive에 그대로 있어요.',
  gemini_rejected:'전사 서비스가 녹음 파일을 받지 않았어요(파일 형식). 녹음은 Drive에 그대로 있어요.',
  bad_format:'녹음 파일이 깨져 읽지 못했어요(파일 형식). 녹음은 Drive에 그대로 있어요.',
  empty_transcript:'녹음에서 글을 찾지 못했어요.',
  gemini_empty:'전사 서비스(Gemini)가 글 없이 답했어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  gemini_incomplete:'전사 서비스(Gemini)가 녹음 끝까지 글로 옮기지 못했어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  gemini_repeat:'전사 서비스(Gemini)가 같은 말을 되풀이해 적었어요. 녹음은 그대로 있어요. 잠시 뒤 다시 눌러 주세요.',
  usage_unavailable:'이번 달 사용량을 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  failed:'처리하지 못했어요. 잠시 뒤 다시 눌러 주세요.',
  step_cut:'한 구간이 서버 시간 안에 끝나지 않아 끊겼어요. 소리는 Drive에 남아 있어요.',
  draft_cut:'회의가 길어 요약이 중간에 잘렸어요. 전사한 글은 남아 있어요.',
  draft_failed:'전사는 끝났는데 요약을 만들지 못했어요. [다시]를 누르세요.',
  daily_limit:'오늘의 AI 사용 한도에 닿아 요약을 만들지 못했어요. 전사 전문은 남아 있어요.',
  jobs_unavailable:'서버 정리를 아직 쓸 수 없어요.',
  too_many_steps:'정리가 너무 오래 걸려 멈췄어요. [다시]를 누르세요.',
  draft_timeout:'요약이 오래 걸려 멈췄어요. 전사한 글은 남아 있어요. [다시]를 누르세요.',
  draft_step_cut:'요약이 서버 시간 안에 끝나지 않아 끊겼어요. 전사한 글은 남아 있어요. [다시]를 누르세요.',
  report_changed:'그 사이 보고를 수정해서 잇지 않았어요. [다시]를 누르면 수정한 글로 처음부터 이어요.',
  report_gone:'그 보고를 찾지 못했어요. 바뀐 것은 없어요.',
  source_changed:'그 사이 합칠 보고를 수정해서 합치지 않았어요. [다시]를 누르세요.',
  source_gone:'합칠 보고나 녹음을 찾지 못했어요. 바뀐 것은 없어요.',
  already_joined:'이미 다른 보고에 들어간 녹음이에요.',
  no_first_transcript:'회의록 전문이 없는 보고에는 이어 붙일 수 없어요.',
  bad_target:'[회의] 보고에만 이어 붙일 수 있어요.',
  not_applied:'되돌릴 내용을 찾지 못했어요.',
  text_too_long:'글이 너무 길어 이어 붙일 수 없어요.',
  transcribe_off:'회의 녹음 전사는 이제 하지 않아요. 녹음 파일은 자료실 \'회의 녹음\' 폴더에 있어요.', // 서버 글 그대로
  no_recording:'저장할 녹음 파일을 찾지 못했어요.',
});
export const JOIN_SERVER_TEXT=SERVER_TEXT;
// 화면이 받은 오류 → 이유 코드. 서버 code(글로 되찾음) · 화면 쪽 이유(session_required·timeout·network_error) · 모름이면 HTTP 상태로.
export function serverErrorCode(e){
  const c=String(e?.code||'');
  if(c&&!/^http_\d+$/.test(c)&&c!=='request_failed')return c; // session_required·timeout·network_error 등 화면 쪽 이유
  const msg=String(e?.message||'').trim();
  for(const [code,text] of Object.entries(SERVER_TEXT))if(text===msg)return code;
  const s=Number(e?.status)||0;
  if(s===401)return 'session_required';
  if(s===403)return 'forbidden';
  return s===503?'jobs_unavailable':s===400?'bad_request':s===0&&!c?'network_error':'failed';
}
export const joinErrorCode=serverErrorCode;
// 이 서버가 잇기를 모름: 표·함수 적용 전(503 jobs_unavailable) 또는 옛 Edge(모르는 action = 400 bad_request). 화면은 묻지 않고 지금 길로 간다.
export const joinUnknown=e=>['jobs_unavailable','bad_request'].includes(joinErrorCode(e));
// 되돌리기(join_undo)가 거절된 이유 → 작은 알림 글(3-5절).
const UNDO_FAIL_TEXT={
  report_changed:'이은 뒤 보고를 수정했거나 그 뒤에 또 이어서, 통째로는 되돌릴 수 없어요. 회의 결과 글은 보고에서 [합치기 전 글로 되돌리기]로 되돌릴 수 있어요.',
  source_gone:'뒤에 한 잇기·합치기부터 되돌려 주세요.',
  report_gone:'그 보고를 찾지 못했어요. 바뀐 것은 없어요.',
  not_applied:'되돌릴 내용을 찾지 못했어요.',
};
export const undoFailText=code=>UNDO_FAIL_TEXT[code]||'되돌리지 못했어요. 바뀐 것은 없어요. 잠시 뒤 다시 해 주세요.';
// 잇기 [다시]가 뜻이 있는 실패인가. 찾지 못함·이미 다른 보고에 들어감·전문 없음·칸 다름·글 너무 김은 다시 해도 같다.
export const joinCanRetry=code=>!['report_gone','source_gone','already_joined','no_first_transcript','bad_target','not_found','text_too_long','not_applied','ai_off'].includes(code);
