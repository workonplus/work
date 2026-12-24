import {basketOcrFor} from './basket-ocr-runtime.js';
import {bindPaste} from './paste-files.mjs';
import {uploadTimeoutMs} from './upload-budget.mjs';
// UI-올리기진행표시: 보낸 양을 아는 공용 보내기(upload-send.mjs)와 올리는 중 표시 공용 부품(upload-progress.js).
import {sendUpload} from './upload-send.mjs';
import {trackUpload, setUploadRetry, mountUploadRows, paintUploadLine, watchUploads, announceDock} from './upload-progress.js';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('basket-upload');
// Basket-only sequencing and clip picker; library/meeting uploads keep their own controls.
const MAX_BYTES = 100 * 1024 * 1024;
const UNKNOWN = '저장 결과를 확인하지 못했어요. 잊지 말기에서 확인 후 다시 시도하세요';
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// UI-바구니상세개편: shown as KB·MB (1024 steps, the everyday labels) instead of KiB·MiB.
export const fileSize = size => size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : size >= 1024 ? `${(size / 1024).toFixed(1)} KB` : `${size || 0} B`;
export function driveFileUrl(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id) ? `https://drive.google.com/file/d/${id}/view` : null;
}
const EAGER_BYTES = 120 * 1048576;
export function createUploadBatch(note_id = null, attachments = []) {
  return {note_id, attachments, entries:[], blocked:null};
}
// UX-먼저묻고뒤에처리 3차 (2): 노트·업데이트 첨부의 뒤 줄(메모리뿐, 새 저장소 없음). 같은 글(id)에 붙일 묶음은 줄 서서 하나씩 올라가고,
// 다른 글의 줄과는 따로 돈다. files: 그 글로 올라가는 중이거나 못 올린 파일(그 글의 창이 공용 올리는 줄에서 자기 것을 찾는 열쇠).
// add(id, batch, work) — work()가 끝나면 올라간·취소한 파일은 열쇠에서 빠지고, 못 올린 파일은 [다시]를 위해 남는다.
export function createAttachQueue() {
  const lines = new Map();
  const left = batch => batch.entries.filter(entry => entry.kind !== 'success').map(entry => entry.upFile || entry.file);
  // BIZ-저장먼저닫기 2차(S59-10): 글 없이 파일만 저장한 새 업데이트는 첫 파일이 글을 만든다 — 그때까지는 임시 열쇠로 줄을 서고,
  // 글 id가 생기면(batch.note_id) 그 id로도 같은 줄을 찾는다(그 업데이트를 열면 같은 잠금·올리는 줄).
  const lineOf = id => lines.get(id) || (id ? [...lines.values()].find(line => [...line.batches].some(batch => batch.note_id === id)) : null) || null;
  return {
    going: id => (lineOf(id)?.live || 0) > 0,
    any: () => [...lines.values()].some(line => line.live > 0), // 어느 글이든 올리는 중(최신화 전에 막는 데 쓴다)
    has: (id, file) => !!lineOf(id)?.files.has(file),
    settled: id => lineOf(id)?.tail || Promise.resolve(),
    add(id, batch, work) {
      const line = lines.get(id) || {tail:Promise.resolve(), files:new Set(), batches:new Set(), live:0};
      lines.set(id, line); line.live++; line.batches.add(batch);
      const mine = left(batch); for (const file of mine) line.files.add(file);
      line.tail = line.tail.then(work).catch(() => {}).then(() => {
        const still = new Set(left(batch));
        for (const file of mine) if (!still.has(file)) line.files.delete(file);
        line.live--;
        if (!line.live && !line.files.size && lines.get(id) === line) lines.delete(id);
      });
      return line.tail;
    },
  };
}
// BIZ-저장먼저닫기 2차(S59-8): 노트·업데이트 첨부의 뒤 줄은 한 곳에 하나씩만 둔다(한 글에 줄 하나 — 상태 주인 하나).
// 노트 큰 창 [📎 첨부](basket-notes.js)와 새 노트 [저장](큰 창·빠른 입력칸·폰 공유)이 noteFileLine을, 업데이트 [첨부 저장](basket.js)과
// 파일이 있는 새 업데이트 저장(업데이트 큰 창·빠른 입력칸 업데이트·조직 기록 입력칸 — update-places.js saveUpdateFilesBehind, S59-10)이 updateFileLine을 같이 쓴다.
// 할 일 첨부의 뒤 줄(taskFileLine)도 같은 createAttachQueue 하나로 task-files.js에 있다(S59-18 — 서버 길만 google-tasks attach).
// 그래서 새 노트를 저장한 뒤 그 노트를 열면 올리는 줄이 보이고, 그 노트를 바꾸는 일은 올라간 뒤에 한다(basket-notes.js filesGoing).
export const noteFileLine = createAttachQueue();
export const updateFileLine = createAttachQueue();
const isPhotoFile = file => /^image\//.test(file?.type || '');
// '사진 2장·파일 1개'(1차 사업 보고의 '사진 n장·자료 n개'와 같은 꼴 — 노트·업데이트에 붙는 것은 '첨부 파일'이라 '파일').
export function fileWords(list) {
  const photos = list.filter(isPhotoFile).length, files = list.length - photos;
  return [photos ? `사진 ${photos}장` : '', files ? `파일 ${files}개` : ''].filter(Boolean).join('·');
}
const lineScope = rt => { const c = rt?.context?.read?.(); return c?.user?.id && c?.workspace?.id ? `${c.user.id}:${c.workspace.id}` : ''; };
const behindNotes = new WeakMap(), behindJobs = new WeakMap();
// 묶음의 끝 알림은 하나만: 다시 줄 서면 떠 있던 알림을 닫는다(1차 사업 보고와 같은 규칙).
const behindNote = (batch, options) => { behindNotes.get(batch)?.close(); if (options) behindNotes.set(batch, announceDock(options)); else behindNotes.delete(batch); };
/**
 * 글은 이미 저장됐다. 고른 파일(batch의 아직 안 올린 것)을 그 글의 줄(line, key)에 세워 뒤에서 하나씩 올린다 — 창은 부른 곳이 바로 닫는다.
 * 화면(메뉴)을 옮겨도 멈추지 않는다. 멈추는 것은 계정·작업공간이 바뀔 때뿐(그때는 알리지도 않는다). 파일은 탭 메모리에만 있다.
 * send({request, isCurrent}): 그 글로 올리기(uploadNoteFiles·uploadBatch). request는 미리 만든 '대기' 표시를 쓴다(묶음 전체의 %가 한 줄로 끝까지).
 * finish(): 다 올린 뒤 할 일(글 속 사진 자리 맞추기 등) → 알림에 덧붙일 까닭('' = 없음). 실패해도 올린 파일은 그대로다.
 * done(): 끝난 뒤 화면 쪽 일(목록 다시 읽기). where: '노트'·'업데이트'(끝 알림 첫머리).
 * 끝 알림은 하단바 위 한 줄(upload-progress.js announceDock): '노트에 사진 2장·파일 1개 올렸어요'. 못 올렸으면 '사진 1장 못 올렸어요' + 까닭 + [다시 올리기]
 * (못 올린 것만, 누를 때까지 남음). 결과를 알 수 없는 실패(이미 붙었을 수 있음)에는 [다시 올리기]를 두지 않는다.
 */
export function sendFilesBehind({line, key, batch, rt = window.KPTURuntime, send, finish = null, done = () => {}, where = ''}) {
  const owner = lineScope(rt), here = () => !!owner && lineScope(rt) === owner;
  const again = () => sendFilesBehind({line, key, batch, rt, send, finish, done, where});
  behindNote(batch, null);
  return line.add(key, batch, async () => {
    if (!here()) return;
    const mine = batch.entries.filter(entry => entry.kind !== 'success');
    if (!mine.length) return;
    // 앞 차례에서 남은 실패 표시는 지운다(같은 파일이 두 줄로 겹치지 않게).
    for (const job of behindJobs.get(batch)?.values() || []) if (job.phase === 'failed') job.cancel();
    const picked = new Map(mine.map(entry => [entry, entry.file]));
    // DUP1: '있는 자료'(다시 올리지 않고 붙이는 줄)는 보낼 것이 없어 올리는 중 표시를 만들지 않는다.
    const group = {sent:0}, jobs = new Map(mine.filter(entry => entry.kind !== 'existing').map(entry => [entry.file, trackUpload({file:entry.file, waiting:true, group})]));
    behindJobs.set(batch, jobs);
    const request = (fd, file, runtime, fetcher, isCurrent) => uploadBasketFile(fd, file, runtime, fetcher, isCurrent, {job:jobs.get(file) || null});
    let error = null, extra = '';
    // job: 그 파일의 미리 만든 '대기' 표시 — basket-files가 아닌 서버 길(할 일 첨부, S59-18)이 같은 표시를 쓰게 넘긴다.
    try { await send({request, isCurrent:here, job:file => jobs.get(file) || null}); } catch (e) { if (e?.code !== 'upload_cancelled') error = e; }
    const sent = mine.filter(entry => entry.kind === 'success').map(entry => picked.get(entry));
    const left = mine.filter(entry => batch.entries.includes(entry) && entry.kind !== 'success');
    const cancelled = mine.length - sent.length - left.length;
    // 앞 파일이 실패해 보내지 않은 것: '대기'로 남기지 않고 못 올림으로(하단 한 줄이 '올리는 중'에 머물지 않게).
    for (const entry of left) { const job = jobs.get(entry.file); if (job?.phase === 'waiting') job.fail(error?.message || ''); }
    if (!here()) return;
    if (finish && sent.length) { try { extra = String(await finish() || ''); } catch { extra = ''; } }
    if (!here()) return;
    try { done(); } catch { /* 화면 쪽 일이 끝 알림을 막지 않는다 */ }
    const head = where ? `${where}에 ` : '', okText = sent.length ? `${head}${fileWords(sent)} 올렸어요` : '';
    const retry = left.length && !batch.blocked ? again : null;
    if (retry) for (const entry of left) setUploadRetry(entry.file, retry);
    // UX-알림하나로(S59-21): 끝·실패는 이 한 줄 하나 — files로 맡겨 그 글의 창·상세에 열린 올리는 줄이 '실패 [다시]'·'✓ 완료'를 따로 그리지 않게.
    const files = [...picked.values()];
    if (left.length) {
      const reason = error?.message || '';
      behindNote(batch, {text:`${head}${fileWords(left.map(entry => entry.file))} 못 올렸어요`, note:[sent.length ? `${fileWords(sent)} 올렸어요` : '', reason, extra].filter(Boolean).join(' · '),
        error:true, ms:0, files, actions:retry ? [{label:'다시 올리기', aria:'못 올린 파일 다시 올리기', run:retry}] : []});
    } else if (extra) behindNote(batch, {text:okText || `${head}업로드를 마쳤어요`, note:extra, error:true, ms:0, files});
    else if (sent.length) behindNote(batch, {text:okText + (cancelled ? ` · ${cancelled}개 취소` : ''), files});
    else if (cancelled) behindNote(batch, {text:'업로드를 취소했어요', files});
  });
}
// 새 노트의 첨부(새 노트 큰 창·빠른 입력칸·폰 공유): 노트 줄에 서서 그 노트로 올린다. 끝나면 노트 화면이 그 노트를 다시 읽는다(kptu:note-files-sent).
// onChange: 파일 하나가 끝날 때마다(글 속 사진 자리 맞추기용) · finish: 다 올린 뒤 할 일 · textChanged(): finish가 글을 고쳤는지 · done(): 끝난 뒤 화면 쪽 일.
export function sendNoteBehind(noteId, batch, {rt = window.KPTURuntime, onChange = () => {}, finish = null, textChanged = () => false, done = () => {}} = {}) {
  return sendFilesBehind({line:noteFileLine, key:noteId, batch, rt, where:'노트', finish,
    send:({request, isCurrent}) => uploadNoteFiles(noteId, batch, {rt, isCurrent, onChange, request, photoText:'wait'}),
    done:() => { try { done(); } finally { globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:note-files-sent', {detail:{id:noteId, text:!!textChanged()}})); } }});
}
// 줄은 메모리뿐이라 새로 고치면 남은 파일이 사라진다: 올리는 동안 [최신화]·당겨서 새로고침은 먼저 묻는다(1차 사업 보고 줄과 같음).
globalThis.window?.addEventListener?.('kptu:before-reload', event => { if (event?.detail && (noteFileLine.any() || updateFileLine.any())) event.detail.otherDraft = true; });
function uploadError(message, code, status = 0) { return Object.assign(new Error(message), {code, status}); }
function failure(e) {
  // 다 보내기 전에 끊김·한도: 서버는 파일을 받지 못했으므로 다시 보내도 겹치지 않는다(결과 불명이 아님).
  if (e.code === 'upload_not_sent' || e.code === 'upload_timeout_sending') return uploadError('연결이 끊겨 다 보내지 못했어요. 연결을 확인하고 다시 올려 주세요.', e.code);
  if (e.code === 'file_read_failed') return uploadError('파일을 읽지 못했어요. 파일을 다시 선택해 주세요.', e.code);
  if (e.code === 'note_changed') return uploadError('글이 변경되었습니다. 글을 다시 불러온 후 첨부를 확인해 주세요.', e.code, e.status);
  if (e.code === 'note_save_result_unknown' || !e.status || e.status >= 500) return uploadError(UNKNOWN, 'note_save_result_unknown', e.status);
  if (e.status === 401) return uploadError('로그인이 필요합니다. 다시 로그인한 후 시도해 주세요.', e.code, e.status);
  if (e.status === 413) return uploadError('파일은 100MiB까지 첨부할 수 있습니다.', e.code, e.status);
  // NOTE-파일붙이기: basket-files refuses a shared (or unreadable) "노트 첨부" folder before it uploads anything.
  if (e.code === 'drive_folder_not_private') return uploadError('Drive의 "노트 첨부" 폴더가 공유되어 있어 올리지 않았어요. 공유를 끈 뒤 다시 시도해 주세요.', e.code, e.status);
  if (e.code === 'drive_folder_permissions_unavailable') return uploadError('Drive 폴더의 공유 상태를 확인하지 못해 올리지 않았어요. 잠시 뒤 다시 시도해 주세요.', e.code, e.status);
  // 서버가 돌려주는 거절 이유(코드)는 어느 것이든 일상어로 보인다 — 모르는 코드여도 '반응 없음'이 되지 않게 아래 한 줄로 끝낸다.
  const known = {
    file_empty: '빈 파일은 올릴 수 없어요.',
    file_missing: '올릴 파일을 받지 못했어요. 파일을 다시 선택해 주세요.',
    file_metadata_invalid: '파일 이름이나 형식을 확인하지 못해 올리지 않았어요. 이름을 바꾸거나 다른 파일로 해 보세요.',
    too_many_attachments: '한 번에 보낼 수 있는 파일 수를 넘었어요. 나눠서 올려 주세요.',
    duplicate_attachment: '이미 이 노트에 붙어 있는 파일이에요.',
    title_invalid: '제목을 확인하지 못해 올리지 않았어요.',
    raw_text_too_long: '글은 20,000자까지 저장할 수 있어요.',
  };
  if (known[e.code]) return uploadError(known[e.code], e.code, e.status);
  return uploadError('첨부를 저장하지 못했어요. 선택한 파일과 Drive 연결 상태를 확인해 주세요.' + (e.status ? ` (오류 ${e.status})` : ''), e.code, e.status);
}
export function validateBatch(batch, raw_text = '') {
  if (batch.blocked) throw batch.blocked;
  if (!batch.note_id && [...raw_text.replace(/\r\n|\r|\n/g, '\r\n')].length > 20000) throw Error('글은 20,000자까지 저장할 수 있습니다.');
  const pending = batch.entries.filter(e => e.kind !== 'success');
  for (const {file} of pending) {
    if (!file?.size) throw Error('빈 파일은 첨부할 수 없어요.');
    if (file.size > MAX_BYTES) throw Error('파일은 100MiB까지 첨부할 수 있습니다.');
  }
}
// fetcher: 시험에서만 넘긴다(그때는 보낸 양 없이 fetch). 화면에서는 XMLHttpRequest로 실제 보낸 양을 올리는 중 표시에 알린다.
// source: 표시가 찾는 원래 파일(일기는 줄인 사진을 보내므로 고른 사진). job: 화면이 미리 만든 표시(없으면 여기서 만든다).
export async function uploadBasketFile(fd, file, rt = window.KPTURuntime, fetcher = null, isCurrent = () => true, {source = null, job = null} = {}) {
  if (!(await rt.session.ensure()) || !isCurrent()) throw uploadError('로그인이 필요합니다.', 'session_required', 401);
  const session = rt.session.read();
  if (!session?.access_token) throw uploadError('로그인이 필요합니다.', 'session_required', 401);
  const shown = job || trackUpload({file: source || file, name: (source || file)?.name, size: file?.size});
  // The shared upload budget (upload-budget.mjs, by file size). No replay on unknown outcomes; ✕ stops only before everything is sent.
  try {
    const response = await sendUpload(rt.config.url + '/functions/v1/basket-files', {headers:{apikey:rt.config.key,Authorization:'Bearer ' + session.access_token}, body:fd, size:file?.size || 0,
      timeoutMs:uploadTimeoutMs(file?.size), signal:shown.signal, onProgress:shown.progress, ...(fetcher ? {Xhr:null, fetcher} : {})});
    let data; try { data = JSON.parse(response.text); } catch { data = null; }
    if (!response.ok) throw uploadError(data?.error || '첨부 저장 실패', data?.code || 'http_' + response.status, response.status);
    shown.done();
    return data;
  } catch (e) {
    if (e?.code !== 'upload_cancelled') shown.fail(failure(e).message);
    throw e;
  }
}
// DUP1(요청 3969): '있는 자료' 줄 — 파일을 다시 올리지 않고, 이미 저장된 노트(batch.note_id)에 그 자료의 Drive 파일을 첨부 한 칸으로 붙인다
// (basket-data.js attachExistingNoteFile: 서버에서 그 자료 줄을 다시 읽어 칸을 만들고 소유자 RLS로 씀). 노트가 아직 없으면(글을 먼저 만들지 않는 길) 붙이지 않는다.
// 붙인 Drive 파일 id는 batch.linked에 남겨 사진 글자 읽기(OCR)가 원래 자료를 새 사진으로 읽지 않게 한다.
async function attachExisting(batch, entry, {rt, isCurrent, onChange}) {
  if (!batch.note_id) { entry.kind = 'error'; entry.label = '실패'; onChange(); throw uploadError('있는 자료는 저장된 노트에만 붙일 수 있어요.', 'existing_needs_note'); }
  entry.label = '붙이는 중'; onChange();
  try {
    const {attachExistingNoteFile} = await import('./basket-data.js');
    const before = new Set(batch.attachments.map(file => file?.drive_file_id));
    const result = await attachExistingNoteFile(batch.note_id, entry.hit, rt);
    if (!isCurrent()) throw uploadError('입력 세션이 변경되었습니다.', 'session_changed', 401);
    batch.attachments = result.attachments;
    batch.linked = new Set([...(batch.linked || []), ...result.attachments.map(file => file?.drive_file_id).filter(id => id && !before.has(id))]);
    entry.kind = 'success'; entry.label = '완료';
    try { globalThis.window?.dispatchEvent(new CustomEvent('kptu:api-saved', {detail:{path:'/rest/v1/app_notes',method:'PATCH',fields:['attachments'],action:'',projectLinked:false}})); } catch { /* 알림 받는 곳이 붙인 결과를 되돌리지 않는다 */ }
    onChange();
  } catch (e) {
    entry.kind = 'error'; entry.label = '실패';
    if (e?.code === 'note_changed') batch.blocked = uploadError(e.message, 'note_changed', 409);
    onChange();
    throw e?.code ? uploadError(e.message, e.code, e.status || 0) : uploadError('있는 자료를 붙이지 못했어요. 다시 눌러 주세요.', 'existing_failed');
  }
}
export async function uploadBatch(batch, {raw_text = '', rt = window.KPTURuntime, onChange = () => {}, onOcrChange = () => {}, isCurrent = () => true, request = uploadBasketFile, ocr} = {}) {
  validateBatch(batch, raw_text);
  const originalIds=new Set(batch.attachments.map(file=>file.drive_file_id));
  const hadPending=batch.entries.some(entry=>entry.kind!=='success');
  let cancelled=0, tried=0;
  for (const entry of batch.entries.filter(e => e.kind !== 'success')) {
    if (!isCurrent()) throw Error('입력 세션이 변경되었습니다.');
    if (!batch.entries.includes(entry)) continue; // 앞 파일을 올리는 동안 ×로 뺀 파일은 보내지 않는다
    if (entry.kind === 'existing') { await attachExisting(batch, entry, {rt, isCurrent, onChange}); continue; }
    // upFile: 올리는 중 표시가 이 줄을 찾는 열쇠(성공 뒤 entry.file은 이름·크기만 남으므로). 표시가 끝나면 고른 줄 그리기가 지운다.
    entry.kind = 'uploading'; entry.label = '업로드 중'; entry.upFile = entry.file; tried++; onChange();
    let fd;
    try {
      // UPD-사진여러장: a file read as soon as it was chosen (mountBasketPicker) is used as is; the rest are read now.
      const copy = entry.copy || await (entry.read || rt.copyUploadFile(entry.file));
      if (!isCurrent()) throw uploadError('입력 세션이 변경되었습니다.', 'session_changed', 401);
      fd = new FormData(); fd.append('file', copy);
      if (batch.note_id) fd.append('note_id', batch.note_id);
      else if (raw_text) fd.append('raw_text', raw_text);
      const result = await request(fd, entry.file, rt, null, isCurrent);
      if (!isCurrent()) throw uploadError('입력 세션이 변경되었습니다.', 'session_changed', 401);
      if (!result?.ok || typeof result.note_id !== 'string' || !result.note_id || !Array.isArray(result.attachments) || (batch.note_id && result.note_id !== batch.note_id)) throw uploadError(UNKNOWN, 'note_save_result_unknown');
      batch.note_id = result.note_id; batch.attachments = result.attachments;
      // 요청 3669 2단계: 서버가 알려 준 이번 요청의 첨부 id(added — 배포 전 서버는 없음). 같은 노트에 함께 올린 다른 사진과 가려내는 데 쓴다.
      if (Array.isArray(result.added)) batch.added = [...(batch.added || []), ...result.added.filter(id => typeof id === 'string' && id)];
      entry.kind = 'success'; entry.label = '완료'; entry.file = {name:entry.file.name,size:entry.file.size}; entry.copy = entry.read = null;
      // Multipart uses native fetch, so publish the same safe event as runtime.api
      // only after response, note ID and current input session validation succeed.
      try { globalThis.window?.dispatchEvent(new CustomEvent('kptu:api-saved', {detail:{path:'/functions/v1/basket-files',method:'POST',fields:['attachments'],action:'',projectLinked:false}})); } catch { /* A subscriber cannot turn a saved attachment into a failed upload. */ }
      onChange();
    } catch (e) {
      // ✕(올리기 취소): 다 보내기 전에 멈춘 그 파일만 고른 목록에서 빼고 다음 파일을 이어서 올린다.
      if (e?.code === 'upload_cancelled') { const at = batch.entries.indexOf(entry); if (at >= 0) batch.entries.splice(at, 1); cancelled++; onChange(); continue; }
      const error = failure(e); entry.kind = 'error'; entry.label = '실패';
      if (['note_save_result_unknown','note_changed'].includes(error.code)) batch.blocked = error;
      onChange(); throw error;
    } finally { fd?.delete('file'); }
  }
  // 고른 파일을 모두 ✕로 취소했으면 아무것도 올라가지 않았다: 부른 곳이 '저장함'으로 보지 않게 알린다(노트·일기 글 안 사진이 건너뜀).
  if (tried && cancelled === tried) throw uploadError('업로드를 취소했어요.', 'upload_cancelled');
  // Multipart success is final before this separate phase. An OCR failure never
  // changes upload entries, blocks the batch, or sends the source file again.
  if(hadPending && isCurrent()) await readNewPhotos(batch,originalIds,{rt,isCurrent,ocr,onOcrChange});
  return {ok:true,note_id:batch.note_id,attachments:batch.attachments,...(batch.added ? {added:[...batch.added]} : {})};
}
// The photo text reading (OCR) of files this batch just added: originalIds = the attachments' ids before the upload.
// uploadBatch runs it right after its uploads; a caller that uploads behind the screen (ocr:{enabled:false}) may run it afterwards,
// only while the same update is still shown.
export async function readNewPhotos(batch, originalIds, {rt = window.KPTURuntime, isCurrent = () => true, ocr, onOcrChange = () => {}} = {}) {
  const controller=ocr||basketOcrFor({rt,isCurrent});
  const photos=batch.attachments.filter(file=>!originalIds.has(file.drive_file_id)&&!batch.linked?.has(file.drive_file_id)&&['image/jpeg','image/png'].includes(file.mime_type));
  const notice=value=>{if(isCurrent()){try{onOcrChange(value);}catch{/* A notice cannot undo a confirmed upload. */}}};
  if((controller.enabled??controller.state.enabled) && photos.length) {
    let supported=false;
    try{supported=(await controller.capabilities()).ok===true;}catch{/* Saved sources remain saved. */}
    for(const file of photos) {
      if(!isCurrent())break;
      let result;
      try{result=supported?await controller.read(batch.note_id,file.drive_file_id):{ok:false,code:'OCR_UNSUPPORTED',result_unknown:false};}
      catch{result={ok:false,code:'OCR_RESULT_UNKNOWN',result_unknown:true};}
      if(!isCurrent())break;
      if(result.ok && result.attachment)batch.attachments=batch.attachments.map(source=>source.drive_file_id===file.drive_file_id?result.attachment:source);
      notice({...result,note_id:batch.note_id,drive_file_id:file.drive_file_id});
    }
  }
}
// NOTE-파일붙이기: files for a note go through the same basket-files upload with the note's id; the server puts them in
// Drive "노트 첨부" (it reads the row's kind itself). A batch already tied to another row (a basket save waiting for its result) is never sent to this note.
// S69-98 NOTE-에버노트 ④: the note's new photos (JPEG·PNG) are then read for their letters (OCR, basket-files — the same reading as a basket
// update's), one at a time and only after the whole upload succeeded, so search finds them (app_search_records "사진 글자"). A failed or skipped
// reading never touches the upload. photoText:
//   'later' (default — the note screen: a photo put in the text shows at once): the reading runs behind, after this returns; when a reading
//          saved letters the note screen reads the note again (kptu:note-files-sent, text:false — an open edit keeps its guard on that version).
//   'wait'  (new notes sent behind a closed window, sendNoteBehind): the reading runs before this returns, so the text-place fix and the AI title
//          that follow read the note after it and never race it.
//   One note's uploads and readings take turns (noteTurn): the server refuses an upload or a reading when the note changed between its own
//   read and write, so a second photo put in while the first is being read goes up right after that reading, not in the middle of it.
const NO_OCR = Object.freeze({enabled:false});
// 요청 3669 2단계: 노트 하나의 줄 — 올리기(shared)는 NOTE_PARALLEL개까지 함께 가고(서버가 겹친 첨부 저장을 다시 읽어 붙인다, PR 4069),
// 글자 읽기(혼자)는 앞 일이 모두 끝난 뒤 혼자 간다. 차례는 들어온 순서 그대로(앞에 혼자 일이 기다리면 뒤 올리기도 그 뒤에 선다).
const NOTE_PARALLEL = 3;
const noteLines = new Map(); // 노트 id → {running, alone, queue}
const noteOwed = new Map(); // 노트 id → Map(글자 읽기를 미뤄 둔 사진 id → 첨부)(S87-05 'hold')
function noteTurn(id, fn, {shared = false} = {}) {
  let line = noteLines.get(id);
  if (!line) { line = {running:0, alone:false, queue:[]}; noteLines.set(id, line); }
  return new Promise((resolve, reject) => { line.queue.push({fn, shared, resolve, reject}); pumpNoteLine(id, line); });
}
// 지금 올리기를 맡기면 차례를 기다려야 하나(함께 가는 자리가 다 찼거나, 글자 읽기가 혼자 가는 중이거나, 앞에 기다리는 일이 있음).
const noteLineFull = id => { const line = noteLines.get(id); return !!line && (line.alone || line.queue.length > 0 || line.running >= NOTE_PARALLEL); };
function pumpNoteLine(id, line) {
  while (line.queue.length && !line.alone) {
    const next = line.queue[0];
    if (next.shared ? line.running >= NOTE_PARALLEL : line.running > 0) break;
    line.queue.shift(); line.running++; if (!next.shared) line.alone = true;
    Promise.resolve().then(next.fn).then(next.resolve, next.reject).finally(() => {
      line.running--; if (!next.shared) line.alone = false;
      if (!line.running && !line.queue.length) { if (noteLines.get(id) === line) noteLines.delete(id); } else pumpNoteLine(id, line);
    });
  }
}
let photoChain = Promise.resolve();
function readNotePhotos(noteId, batch, originalIds, {rt, ocr}) {
  const owner = lineScope(rt), here = () => !!owner && lineScope(rt) === owner;
  const run = async () => {
    if (!here()) return 0;
    let saved = 0;
    await readNewPhotos(batch, originalIds, {rt, isCurrent:here, ...(ocr ? {ocr} : {}), onOcrChange:value => { if (value?.ok && value.attachment) saved++; }});
    return here() ? saved : 0;
  };
  // One reading at a time for every note (basket-ocr-runtime refuses a second one while one runs).
  const mine = photoChain.then(run, run);
  photoChain = mine.then(() => {}, () => {});
  return mine.catch(() => 0);
}
export async function uploadNoteFiles(noteId, batch, {rt = window.KPTURuntime, isCurrent = () => true, onChange = () => {}, request, ocr, photoText = 'later'} = {}) {
  if (batch.blocked) throw batch.blocked;
  if (batch.note_id && batch.note_id !== noteId) throw uploadError('앞선 글의 첨부 저장 결과를 먼저 확인해 주세요.', 'batch_other_row');
  batch.note_id = noteId;
  const options = {rt, isCurrent, onChange, request, ocr, photoText};
  // 요청 3669(남은 것): 앞 사진들이 함께 가는 동안 차례를 기다리는 사진은 올리기 표시에 없어, 4장을 넣어도 합계 줄이 '3개'였다.
  // 이 노트의 줄이 차 있어 기다려야 하면 처음부터 '대기'로 표시에 넣고, 차례가 오면 그 표시가 그대로 '올리는 중'이 된다(뒤에서 올리는 묶음과 같은 방식).
  // 표시를 미리 만들어 온 곳(request — sendFilesBehind)은 그대로 둔다.
  let waits = null;
  if (!request && noteLineFull(noteId)) {
    waits = new Map(batch.entries.filter(entry => entry.kind !== 'success' && entry.kind !== 'existing').map(entry => [entry.file, trackUpload({file:entry.file, waiting:true})]));
    request = (fd, file, runtime, fetcher, current) => uploadBasketFile(fd, file, runtime, fetcher, current, {job:waits.get(file) || null});
  }
  let originalIds = null, result;
  try {
    result = await noteTurn(noteId, () => {
      originalIds = new Set(batch.attachments.map(file => file?.drive_file_id));
      return uploadBatch(batch, {rt, isCurrent, onChange, ocr:NO_OCR, ...(request ? {request} : {})});
    }, {shared:true});
  } catch (error) { throw noteUploadError(error, noteId, batch, options); }
  // 보내지 않고 끝난 것(앞 파일 실패·×로 뺌)은 '대기'로 남기지 않는다.
  finally { for (const job of waits?.values() || []) if (job.phase === 'waiting') job.cancel(); }
  // 함께 올린 다른 사진이 먼저 저장됐으면 결과 목록에 그 사진도 있다: 이번 요청이 붙인 것(added)만 새 사진으로 센다(그 사진 글자 읽기는 제 요청이 맡는다).
  if (Array.isArray(batch.added)) { const mine = new Set(batch.added); originalIds = new Set(batch.attachments.map(file => file?.drive_file_id).filter(id => !mine.has(id))); }
  // photoText가 함수면 올린 뒤에 정한다(요청 3669 2단계: 함께 올릴 때 마지막에 끝난 한 장만 'later').
  if (typeof photoText === 'function') { photoText = photoText(); options.photoText = photoText; }
  // S87-05 'hold'(사진을 여러 장 잇달아 올리는 중 — 아직 뒤에 더 올릴 사진이 있다): 사진 글자 읽기를 지금 하지 않는다. 읽기는 노트의 줄(noteTurn)을 잡고 있어
  // 다음 사진 올리기를 그 뒤로 밀었다(사진마다 읽기가 끝나야 다음 장이 시작). 이 사진들은 모아 두었다가 마지막 사진을 올린 뒤 한 번에 읽는다.
  if (photoText === 'hold') {
    const owed = noteOwed.get(noteId) || new Map();
    for (const file of batch.attachments) if (file?.drive_file_id && !originalIds.has(file.drive_file_id)) owed.set(file.drive_file_id, file);
    noteOwed.set(noteId, owed);
    return result;
  }
  if (photoText !== 'later' && photoText !== 'wait') return result;
  // 미뤄 둔 사진 id는 읽기 차례가 왔을 때 모은다(그 사이 함께 가던 앞 사진들이 끝나며 더 보탠다 — 읽기는 앞 올리기가 다 끝난 뒤에 혼자 간다).
  const reading = noteTurn(noteId, () => {
    const owed = noteOwed.get(noteId); noteOwed.delete(noteId);
    if (!owed) return readNotePhotos(noteId, batch, originalIds, {rt, ocr});
    // 함께 가던 앞 사진이 이 사진보다 늦게 저장됐으면 이 결과 목록에 없다 — 미뤄 둔 첨부를 붙여 함께 읽는다.
    const have = new Set(batch.attachments.map(file => file?.drive_file_id));
    const reading = {...batch, attachments:[...batch.attachments, ...[...owed.values()].filter(file => !have.has(file.drive_file_id))]};
    return readNotePhotos(noteId, reading, new Set([...originalIds].filter(id => !owed.has(id))), {rt, ocr});
  });
  if (photoText === 'wait') { await reading; return result; }
  void reading.then(saved => { if (saved) globalThis.window?.dispatchEvent?.(new CustomEvent('kptu:note-files-sent', {detail:{id:noteId, text:false}})); });
  return result;
}
// A failed note upload: [다시] for the files that did not go up (same note, same options), and the basket wording said in the note's own words.
function noteUploadError(error, noteId, batch, options) {
  // [다시]: 노트는 이미 있으므로 실패한 파일만 같은 노트로 다시 보낸다. 결과를 알 수 없는 실패(저장됐을 수 있음)는 [다시]를 두지 않는다.
  if (!batch.blocked) for (const entry of batch.entries.filter(e => e.kind === 'error')) setUploadRetry(entry.file, () => uploadNoteFiles(noteId, batch, options).catch(() => {}));
  if (error?.code === 'note_save_result_unknown') error.message = '첨부 저장 결과를 확인하지 못했어요. 노트를 다시 열어 첨부를 확인해 주세요.';
  else if (error?.code === 'note_changed') error.message = '노트가 그사이 바뀌었어요. 노트를 다시 열어 첨부를 확인해 주세요.';
  return error;
}
// A new note made only of files is titled with the first file's name (one line, 200 characters at most).
export const fileTitle = name => [...String(name || '').replace(/[\r\n]+/g, ' ').trim()].slice(0, 200).join('').trim();
// UPD-그림붙여넣기: pasteTarget (the input where the cursor is, or the box around it) takes Ctrl+V pictures into the same add() as the clip and the drop.
// existing: true = 같은 자료 안내에 [있는 자료 붙이기]를 둔다(DUP1 — 글을 먼저 저장하고 그 id로 첨부를 보내는 노트 쓰기 창만). 고르면 그 줄은 '있는 자료'로 남고
//   저장 때 다시 올리지 않고 붙는다(uploadBatch → attachExisting).
export function mountBasketPicker(host, {id, filesHost, dropTarget, pasteTarget = null, getBatch, isBusy, isActive = () => true, onChange = () => {}, onError, existing = false, iconOnly = false}) {
  host.classList.add('basket-clip-picker');
  // 아이콘만(글자 '첨부' 없이 44px 칸 안 📎 + 숫자 배지): 입력 줄·수정 칸처럼 칸 옆에 놓는 곳. 글자를 숨기는 규칙은 basket-picker.css 한 곳.
  if (iconOnly) host.dataset.iconOnly = '';
  host.innerHTML = `<input id="${id}" class="library-file-input" type="file" multiple tabindex="-1" aria-hidden="true"><button type="button" class="basket-clip" data-basket-clip aria-label="파일 첨부" aria-controls="${id}"><svg class="basket-clip-icon" viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false"><path d="M13.2 7.6 8.1 12.7a3.3 3.3 0 0 1-4.7-4.7l5.4-5.4a2.2 2.2 0 0 1 3.1 3.1L6.6 11a1.1 1.1 0 0 1-1.6-1.6l4.8-4.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg><span class="basket-clip-label">첨부</span><span class="basket-clip-count" data-basket-count aria-hidden="true" hidden></span></button>`;
  filesHost.classList.add('basket-file-selection');
  filesHost.innerHTML = `<small class="basket-file-hint" data-basket-hint hidden>파일당 100MiB까지</small><div data-basket-progress hidden></div><div class="library-selected-files" data-basket-files aria-live="polite"></div>`;
  dropTarget.classList.add('basket-drop-target');
  const input = host.querySelector('input'), clip = host.querySelector('button'), badge = host.querySelector('[data-basket-count]'), hint = filesHost.querySelector('[data-basket-hint]'), rows = filesHost.querySelector('[data-basket-files]');
  let renderedBatch;
  let dragDepth = 0;
  // UI-올리기진행표시: 고른 줄은 그대로 두고, 올리는 동안 그 줄 안에 공용 막대 + % + ✕를 그린다(paintUploadLine).
  // 위 합계 줄과 '느려요 · [계속 기다리기]'는 공용 올리는 줄(compact). 끝나면 줄의 글자가 '완료'·'실패'로 바뀐다.
  const sentFile = entry => entry.upFile || entry.file;
  const progress = mountUploadRows(filesHost.querySelector('[data-basket-progress]'), {compact:true, failed:false, has: job => getBatch().entries.some(entry => sentFile(entry) === job.file)});
  function paintLines() {
    if (typeof rows.querySelectorAll !== 'function') return;
    const batch = getBatch();
    rows.querySelectorAll('[data-basket-file]').forEach(row => { const entry = batch.entries[Number(row.dataset.basketFile)]; if (entry) paintUploadLine(row, entry.kind === 'uploading' ? sentFile(entry) : null); });
  }
  watchUploads(() => { if (host.isConnected) paintLines(); });
  function clearDrag() { dragDepth = 0; dropTarget.classList.remove('basket-dragover'); }
  function render() {
    const batch = getBatch();
    if (batch !== renderedBatch) { input.value = ''; renderedBatch = batch; }
    input.disabled = isBusy() || !!batch.blocked || !isActive();
    clip.disabled = input.disabled;
    if (input.disabled) clearDrag();
    badge.textContent = String(batch.entries.length); badge.hidden = !batch.entries.length;
    hint.hidden = !batch.entries.length; filesHost.hidden = !batch.entries.length;
    for (const entry of batch.entries) if (entry.upFile && entry.kind !== 'uploading') entry.upFile = null;
    rows.innerHTML = batch.entries.map((entry, index) => `<div class="library-selected-file ${entry.kind}" data-basket-file="${index}"><div class="library-selected-file-main"><b>${esc(entry.file.name)}</b><small>${esc(fileSize(entry.file.size))}</small></div><span class="library-upload-state">${esc(entry.label || '대기')}</span>${entry.kind === 'success' ? '' : `<button type="button" class="icon-btn" data-basket-remove="${index}" aria-label="${esc(entry.file.name)} 선택 취소"${isBusy() || batch.blocked ? ' disabled' : ''}>×</button>`}</div>`).join('');
    paintLines();
  }
  // UPD-사진여러장: on the phone app a chosen photo is only a pointer the system picker lent for a moment, and the upload used to
  // read file 2, 3… minutes later, one request after another. Read each one into memory right away (within EAGER_BYTES in all);
  // one that cannot be read leaves the list at once with a plain line instead of failing in the middle of the upload.
  function readNow(batch, added) {
    const rt = window.KPTURuntime;
    if (typeof rt?.copyUploadFile !== 'function') return;
    let used = batch.entries.reduce((sum, e) => sum + (e.copy ? e.copy.size : 0), 0);
    for (const entry of added) {
      if (used + entry.file.size > EAGER_BYTES) continue;
      used += entry.file.size;
      entry.read = rt.copyUploadFile(entry.file).then(copy => { entry.copy = copy; return copy; });
      entry.read.catch(() => {
        const at = getBatch().entries.indexOf(entry);
        if (at < 0 || entry.kind !== 'pending') return;
        getBatch().entries.splice(at, 1);
        render(); onChange();
        onError(`사진을 못 받았어요 · 다시 선택해 주세요 (${entry.file.name || '이름 없음'})`);
      });
    }
  }
  function add(files) {
    if (!isActive() || isBusy() || getBatch().blocked) return false;
    const batch = getBatch(), old = batch.entries;
    const added = Array.from(files || []).map(file => ({file,kind:'pending',label:'대기'}));
    batch.entries = [...old, ...added];
    try { validateBatch(batch); } catch(e) { batch.entries = old; render(); onError(e.message); return false; }
    input.value = ''; render(); onChange();
    readNow(batch, added);
    void sameCheck(added);
    return true;
  }
  // UX-이미있는파일알림: 넣은 직후 같은 이름·크기 파일이 내 작업공간에 있는지 뒤에서 보고(same-file.js), 있으면 묻는다.
  // 넣기는 먼저 한다(폰 앱 사진은 고른 순간 읽어 둬야 해서 readNow를 미루지 않음). [올리지 않기]면 아직 대기인 그 줄만 뺀다.
  async function sameCheck(added) {
    try {
      const {screenSameFiles} = await import('./same-file.js');
      // 찾는 사이 [추가]로 이미 저장·올린 파일(대기에서 나감)은 묻지 않는다 — 늦게 끝난 찾기가 방금 올린 자기 파일을 찾아내므로.
      const still = file => !isBusy() && !getBatch().blocked && getBatch().entries.some(e => e.kind === 'pending' && e.file === file);
      const r = await screenSameFiles(added.map(e => e.file), {anchor: clip, still, useExisting: existing});
      if ((!r.skipped.length && !r.used.length) || isBusy()) return;
      const batch = getBatch(), drop = new Set(r.skipped), use = new Map(r.used.map(u => [u.file, u.hit]));
      if (batch.blocked) return;
      // [있는 자료 붙이기]: 그 줄을 '있는 자료'로 바꾼다(기기 파일·읽어 둔 사본은 버림). 같은 자료를 두 줄로 붙이지 않는다.
      const keyOf = hit => `${hit?.kind}:${hit?.ref?.id}:${hit?.key}`;
      const taken = new Set(batch.entries.filter(e => e.kind === 'existing').map(e => keyOf(e.hit)));
      const next = [];
      for (const e of batch.entries) {
        if (e.kind !== 'pending') { next.push(e); continue; }
        if (drop.has(e.file)) continue;
        const hit = use.get(e.file);
        if (!hit) { next.push(e); continue; }
        if (taken.has(keyOf(hit))) continue;
        taken.add(keyOf(hit));
        next.push({file:{name:e.file.name, size:e.file.size, type:e.file.type}, kind:'existing', label:'있는 자료', hit});
      }
      const changed = next.length !== batch.entries.length || next.some((e, i) => e !== batch.entries[i]);
      batch.entries = next;
      if (changed) { render(); onChange(); }
    } catch {}
  }
  input.addEventListener('change', () => add(input.files));
  if (pasteTarget) bindPaste(pasteTarget, files => add(files), {key: id, canTake: () => isActive() && !isBusy() && !getBatch().blocked, taken: () => getBatch().entries.map(e => e.file.name)});
  // Native button activation covers touch, click, Enter and Space.
  clip.addEventListener('click', () => { if (!input.disabled) input.click(); });
  const fileDrag = e => Array.from(e.dataTransfer?.types || []).includes('Files');
  dropTarget.addEventListener('dragenter', e => {
    if (!isActive() || !fileDrag(e)) return;
    e.preventDefault();
    if (!input.disabled) { dragDepth++; dropTarget.classList.add('basket-dragover'); }
  });
  dropTarget.addEventListener('dragover', e => {
    if (!isActive() || !fileDrag(e)) return;
    e.preventDefault();
    if (!input.disabled) { e.dataTransfer.dropEffect = 'copy'; dropTarget.classList.add('basket-dragover'); }
  });
  dropTarget.addEventListener('dragleave', e => {
    if (!fileDrag(e)) return;
    dragDepth = Math.max(0, dragDepth - 1);
    if (!dragDepth) clearDrag();
  });
  dropTarget.addEventListener('dragend', clearDrag);
  dropTarget.addEventListener('drop', e => {
    clearDrag();
    if (!isActive() || !fileDrag(e)) return;
    e.preventDefault(); add(e.dataTransfer?.files);
  });
  rows.addEventListener('click', e => {
    const b = e.target.closest('[data-basket-remove]'), batch = getBatch();
    if (!b || isBusy() || batch.blocked) return;
    const index = Number(b.dataset.basketRemove); if (batch.entries[index]?.kind === 'success') return;
    batch.entries.splice(index, 1); render(); onChange();
    (rows.querySelectorAll('button')[Math.min(index, rows.querySelectorAll('button').length - 1)] || clip).focus();
  });
  render(); return {render, add, progress};
}
