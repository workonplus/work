// APP-뒤에서올리기 ②(요청 4226 ②): [파일] 이 폰 → 클라우드(원드라이브·구글 드라이브) 올리기(복사·옮기기)를 폰 앱 '뒤에서 올리기' 작업에 맡길 때의 계산.
// 화면은 '무엇을 어디로'(이 폰 파일 경로·크기·받을 클라우드 폴더 id)만 앱에 넘기고(app-upload.js put), 올리기는 앱이 WorkManager 앞쪽 작업으로 한다 —
// 앱을 나가도·화면을 꺼도 이어 올리고, 앱으로 돌아오면 이 화면 전송 줄이 앱이 알려 준 묶음 상태(up:pjob)를 이어 보인다.
// 파일 바이트·로그인 정보·이어 올리기 주소는 화면에 오지 않는다. 기기 저장 없음.
// 옮기기: 앱은 폰 원본을 지우지 않는다. 다 끝난 묶음의 moved(올린 폰 파일 경로)를 화면이 지금 길(폰 휴지통)로 보낸 뒤 putSeen.

// 앱 BackPutRules.MAX_ITEMS와 같다(한 묶음 파일 수 — 웹 UPLOAD_MAX와 같음).
export const PUT_MAX = 200;
// 앱·서버와 같다(200MB 넘으면 사람이 [그래도 업로드]를 누른 것만, 2GB까지).
export const PUT_BIG = 200 * 1024 * 1024;
export const PUT_BIG_MAX = 2 * 1024 * 1024 * 1024;
const SOURCES = new Set(['od', 'gd']);

// 고른 폰 파일 줄 → 앱에 넘길 칸. dest = {source, parent}(받을 클라우드 폴더, 맨 위는 parent 없음). 모양이 틀린 줄이 있으면 null(부른 곳이 지금 길로).
//   toOf(row) = 그 파일을 받을 클라우드 폴더 id(폴더째 — 화면이 먼저 만든 하위 폴더). 없으면 dest.parent.
export function putItems(rows, dest, toOf = null) {
  if (!dest || !SOURCES.has(dest.source)) return null;
  const out = [];
  for (const r of rows || []) {
    const at = toOf ? toOf(r) : dest.parent;
    const to = typeof at === 'string' ? at : '';
    if (toOf && !to) return null;
    const size = Number(r?.size_bytes);
    if (!r || r.is_folder || r.size_bytes == null || r.size_bytes === '' || typeof r.item_id !== 'string' || !r.item_id
      || !Number.isSafeInteger(size) || size < 0 || size > PUT_BIG_MAX) return null;
    const one = {path: r.item_id, size, source: dest.source};
    if (to) one.to = to;
    if (size > PUT_BIG) one.big = true;
    out.push(one);
  }
  return out.length && out.length <= PUT_MAX ? out : null;
}

// FIX4561 → FOLDER147: 한 묶음(PUT_MAX)보다 많으면 PUT_MAX개씩 나눈다. 전체 수 한도는 없다 — 앱에 한꺼번에 맡겨 두는 것은 PUT_LIVE묶음까지고,
//   남은 묶음은 앞 묶음이 끝나는 대로 이어 맡긴다(files-put-groups.mjs). 앱이 묶음 상태를 알려 주는 수(BackUploadRules.JOBS_MAX 20) 안에서 다른 묶음 몫을 남긴 수다.
export const PUT_LIVE = 10;

// 고른 폰 파일 줄 → PUT_MAX개씩 나눈 칸 묶음들. 줄 하나라도 모양이 틀리면 null(부른 곳이 정한다).
export function putChunks(rows, dest, toOf = null) {
  const list = rows || [];
  if (!list.length) return null;
  const out = [];
  for (let i = 0; i < list.length; i += PUT_MAX) {
    const items = putItems(list.slice(i, i + PUT_MAX), dest, toOf);
    if (!items) return null;
    out.push(items);
  }
  return out;
}

const live = j => j && j.state !== 'done' && j.state !== 'stopped';

// 한 번에 나눠 맡긴 묶음들(한 무리)을 한 묶음처럼 합친다 — 끝 알림 한 번·옮기기 원본 한 번에.
//   하나라도 멈췄으면 멈춤(남은 수는 모두 더함), 아니면 끝.
export function putMerge(jobs) {
  const list = (jobs || []).filter(Boolean);
  if (!list.length) return null;
  if (list.length === 1) return list[0];
  const sum = k => list.reduce((n, j) => n + (Number(j[k]) || 0), 0);
  const stopped = list.find(j => j.state === 'stopped');
  const failed = list.find(j => j.failed > 0 && j.first);
  return {
    id: list[0].id, mode: list.every(j => j.mode === 'move') ? 'move' : 'copy', whole: list.some(j => j.whole),
    total: sum('total'), done: sum('done'), failed: sum('failed'), left: sum('left'),
    state: stopped ? 'stopped' : list.some(live) ? 'run' : 'done', reason: stopped ? stopped.reason : '', first: failed ? failed.first : '',
    sent: sum('sent'), size: sum('size'),
    sids: list.flatMap(j => j.sids || []), moved: list.flatMap(j => j.moved || []), dirs: [...new Set(list.flatMap(j => j.dirs || []))],
  };
}

// 전송 줄 한 줄(돌고 있는 것을 모두 더해): '파일 3/12 클라우드로 올리는 중'(옮기기면 '옮기는 중'), 막대 % = 보낸 바이트/전체. 도는 것이 없으면 null.
//   list = 앱 묶음, 또는 한 무리를 합친 것(files-put-groups.mjs view — 아직 맡기지 않은 rest까지 전체 수에 든다).
export function putStrip(list) {
  const run = (list || []).filter(live);
  if (!run.length) return null;
  const total = run.reduce((n, j) => n + j.total, 0), ended = run.reduce((n, j) => n + j.done + j.failed, 0);
  const size = run.reduce((n, j) => n + j.size, 0), sent = run.reduce((n, j) => n + Math.min(j.sent, j.size), 0);
  const percent = size > 0 ? Math.max(0, Math.min(100, Math.floor(sent / size * 100))) : Math.round(ended / Math.max(1, total) * 100);
  const verb = run.every(j => j.mode === 'move') ? '옮기는 중' : '올리는 중';
  const rest = run.reduce((n, j) => n + (Number(j.rest) || 0), 0);
  return {text: `파일 ${Math.min(ended + 1, total)}/${total} 클라우드로 ${verb}`, percent, note: rest ? putRestText(rest) : '앱을 나가도 이어서 해요'};
}
// 앱에 아직 맡기지 않은 파일이 있을 때(PUT_LIVE묶음을 넘는 큰 폴더): 앱을 닫으면 여기서 멈춘다는 것을 미리 알린다.
export const putRestText = rest => `뒤 ${rest}개는 앱을 닫지 않아야 이어서 올라가요`;

// 까닭 코드(앱 BackPutRules와 같음) → 한 줄. 인터넷 탓이 아닐 때 '인터넷' 문구를 쓰지 않는다.
export function putReasonText(code) {
  switch (String(code || '')) {
    case 'network': return '인터넷이 끊겨 있어요';
    case 'server': return '클라우드가 잠시 답하지 않아요';
    case 'signed_out': return '앱 로그인을 확인하지 못했어요';
    case 'forbidden': return '올릴 권한을 확인하지 못했어요';
    case 'gone': return '받을 클라우드 폴더를 찾지 못했어요';
    case 'missing': return '폰에서 파일을 찾지 못했어요';
    case 'changed': return '그사이 폰 파일이 바뀌었어요';
    case 'too_large': return '파일이 너무 커요(2GB까지)';
    case 'permission': return '파일 접근 허용이 꺼져 있어요';
    case 'cancelled': return '다른 곳에서 멈췄어요';
    case 'unknown': return '올렸는지 확인하지 못했어요';
    case 'internal': return '앱이 업로드를 잇지 못했어요';
    default: return '클라우드가 받지 않았어요';
  }
}

// 끝난(또는 멈춘) 묶음 한 줄 알림: {text, note, error}. kept = 옮기기에서 휴지통으로 못 보낸 폰 원본 수(화면이 센 것).
export function putDoneText(j, {kept = 0} = {}) {
  if (j.state === 'done' && j.mode === 'move' && j.whole && j.failed > 0) {
    return {text: `클라우드로 파일 ${j.total}개 중 ${j.failed}개를 올리지 못했어요`, note: `${putReasonText(j.first)} · 폰 원본은 모두 그대로 두었어요`, error: true};
  }
  if (j.state === 'stopped') {
    const tail = j.reason === 'signed_out' ? '앱 로그인을 확인하면 이어 올려요' : '앱을 다시 열면 남은 것부터 이어 올려요';
    return {text: `클라우드로 업로드가 멈췄어요(${j.left}개 남음)`, note: `${putReasonText(j.reason)} · ${tail}`, error: true};
  }
  // 여러 묶음으로 나눠 맡긴 폴더째 옮기기인데 화면이 그 무리를 잊은 경우(앱을 닫았다 엶): 원본은 하나도 치우지 않는다(files-put-groups.mjs).
  if (j.mode === 'copy' && j.whole) {
    const bad = j.failed > 0;
    return {text: bad ? `클라우드로 파일 ${j.total}개 중 ${j.failed}개를 올리지 못했어요` : `클라우드로 파일 ${j.done}개를 올렸어요`,
      note: `${bad ? putReasonText(j.first) + ' · ' : ''}옮기는 중에 앱이 닫혀 폰 원본은 모두 그대로 두었어요`, error: true};
  }
  const verb = j.mode === 'move' ? '옮겼어요' : '올렸어요';
  const text = j.failed <= 0 ? `클라우드로 파일 ${j.done}개를 ${verb}`
    : j.done <= 0 ? `클라우드로 파일 ${j.total}개를 올리지 못했어요` : `클라우드로 파일 ${j.total}개 중 ${j.failed}개를 올리지 못했어요`;
  const notes = [j.failed > 0 ? putReasonText(j.first) : '', j.mode === 'move' && kept > 0 ? `폰 원본 ${kept}개는 그대로 두었어요` : ''].filter(Boolean);
  return {text, note: notes.join(' · '), error: j.failed > 0 || (j.mode === 'move' && kept > 0)};
}
