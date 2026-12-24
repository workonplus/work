// AGREEMENT ②(설계 docs/design/agreement-library.md 4-1절): document-actions action=agreement-split — 합의서 파일의 글을 끝까지 읽어 조항 줄로 나눠 둔다.
// - AI·새 외부 서비스 없음. 파일 글자는 이미 있는 문서 읽기 길(_shared/document-text.ts, hwp-text.mjs, pdf-text.mjs)로만 읽는다. 원본 Drive 파일은 읽기만 한다.
// - DB 읽기·쓰기는 모두 부른 사람의 로그인 열쇠로 한다(userDb). 표 정책(주인 + 운영자 기능 bargaining)이 그대로 걸려,
//   남의 작업공간·기능 꺼진 작업공간의 줄은 보이지 않고(= AGREEMENT_NOT_FOUND) 저장 함수도 거절한다. 서버 키로 조항을 읽거나 쓰지 않는다.
// - PDF는 글자층만 읽는다. 글자가 없으면 '스캔본'(scan)이라고만 적고 OCR 글을 조항으로 쓰지 않는다(숫자 오독이 비교를 틀리게 만든다). 사진도 같다.
// - 잠긴 파일(암호·배포용)은 locked, 다시 해도 같은 실패(못 읽는 형식·너무 큼·빈 글)는 error로 적는다. 잠깐 못 읽은 것(내려받기 끊김 등)은
//   아무것도 적지 않고 AGREEMENT_READ_FAILED로 답한다 — 있던 조항이 그대로 남고, 아직 안 나눈 문서는 다음에 다시 나눈다.
// - 글이 없는 결과(scan·locked·error)는 이미 있는 조항을 지우지 않는다(저장 함수가 거절 → AGREEMENT_KEPT). 글은 화면에 돌려주지 않는다(상태·개수만).
// - 읽은 글은 자료일 뿐이다: 줄 모양만 보고 나누며 글 속 문장을 따르지 않는다.
import { splitAgreement, SPLIT_RULE, TEXT_MAX } from '../_shared/agreement-split.mjs';

export class AgreementError extends Error {
  constructor(code, status = 400) { super(code); this.code = code; this.status = status; }
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PDF = /\.pdf$/i, IMAGE = /\.(jpe?g|png|gif|bmp|tiff?|heic|webp)$/i;
export const SCAN_MIN_CHARS = 20;   // 글자층에서 읽은 글(공백 제외)이 이보다 적으면 글자 없는 스캔본으로 본다.
export const FINAL_REASONS = Object.freeze(['locked', 'unsupported', 'too_large', 'empty', 'preview_only', 'no_file']); // 다시 읽어도 같은 까닭.
export const READ_PARTS_MAX = 60;   // HWP·HWPX 나눠 읽기 몫 상한(끝없이 돌지 않게).

// 파일 하나의 글을 끝까지 읽는다 → { state: 'ready'|'scan'|'locked'|'error', text, reason }.
export async function readAgreementText(file, { extract, pdfBytes, pdfText }) {
  const name = String(file.name || ''), mime = String(file.mime || '');
  if (IMAGE.test(name) || /^image\//i.test(mime)) return { state: 'scan', text: '', reason: 'image' };
  if (PDF.test(name) || /^application\/pdf$/i.test(mime)) {
    const got = await pdfBytes(file);
    if (!got.bytes) return { state: 'error', text: '', reason: got.reason };
    const text = String(await pdfText(got.bytes, { maxChars: TEXT_MAX }) || '');
    return text.replace(/\s/g, '').length >= SCAN_MIN_CHARS ? { state: 'ready', text, reason: 'ok' } : { state: 'scan', text: '', reason: 'no_text_layer' };
  }
  let text = '', from = null;
  for (let i = 0; i < READ_PARTS_MAX; i += 1) {
    const r = await extract(file, { raw: true, from, maxChars: TEXT_MAX - text.length });
    if (r.source !== 'content') {
      if (text && r.reason === 'empty') break;
      return { state: r.reason === 'locked' ? 'locked' : 'error', text: '', reason: r.reason };
    }
    // 본문을 못 읽어 미리보기 글자만 받은 경우(앞부분뿐)는 조항으로 쓰지 않는다.
    if (r.partial === 'preview') return { state: 'error', text: '', reason: 'preview_only' };
    text += r.text;
    from = r.next ?? null;
    if (!from || text.length >= TEXT_MAX) break;
    if (i === READ_PARTS_MAX - 1) return { state: 'error', text: '', reason: 'too_large' };
  }
  return text.trim() ? { state: 'ready', text, reason: 'ok' } : { state: 'error', text: '', reason: 'empty' };
}

// body: { case_file_id, force? }. deps: { userDb, extractFor(workspaceId) → { extract, pdfBytes }, pdfText }.
export async function agreementSplit(body, deps) {
  const id = String(body?.case_file_id || '').toLowerCase(), force = body?.force === true;
  if (!UUID.test(id) || (body?.force !== undefined && typeof body.force !== 'boolean')) throw new AgreementError('INVALID_REQUEST');
  let link, doc;
  try {
    link = (await deps.userDb(`app_bargaining_case_files?id=eq.${id}&file_kind=eq.agreement&select=id,workspace_id,document_id&limit=1`))?.[0];
    if (link && link.id === id && UUID.test(String(link.document_id || '')) && UUID.test(String(link.workspace_id || ''))) {
      doc = (await deps.userDb(`app_documents?id=eq.${link.document_id}&workspace_id=eq.${link.workspace_id}&deleted_at=is.null&select=id,file_id,file_name,mime_type,file_size&limit=1`))?.[0];
    }
  } catch {
    throw new AgreementError('AGREEMENT_NOT_FOUND', 404);
  }
  if (!link || link.id !== id || !doc) throw new AgreementError('AGREEMENT_NOT_FOUND', 404);
  const reader = deps.extractFor(link.workspace_id);
  let read;
  try {
    read = await readAgreementText({
      fileId: typeof doc.file_id === 'string' ? doc.file_id : '', name: String(doc.file_name || ''), mime: String(doc.mime_type || ''),
      size: Number.isSafeInteger(doc.file_size) ? doc.file_size : null,
    }, { extract: reader.extract, pdfBytes: reader.pdfBytes, pdfText: deps.pdfText });
  } catch (e) {
    if (e && typeof e.code === 'string' && (e.code === 'DRIVE_NOT_CONNECTED' || e.code === 'FORBIDDEN')) throw new AgreementError(e.code, e.code === 'FORBIDDEN' ? 403 : 400);
    read = { state: 'error', text: '', reason: 'read_failed' };
  }
  if (read.state === 'error' && !FINAL_REASONS.includes(read.reason)) throw new AgreementError('AGREEMENT_READ_FAILED', 503);
  const split = read.state === 'ready' ? splitAgreement(read.text) : { pieces: [], articles: 0, doubts: 0, chars: 0, cut: false };
  const state = read.state === 'ready' && !split.pieces.length ? 'error' : read.state;
  try {
    await deps.userDb('rpc/app_bargaining_clauses_replace', {
      method: 'POST', body: { p_case_file_id: id, p_state: state, p_rule: SPLIT_RULE, p_pieces: state === 'ready' ? split.pieces : [], p_force: force },
    });
  } catch (e) {
    if (e?.status === 409) throw new AgreementError(state === 'ready' ? 'AGREEMENT_EDITED' : 'AGREEMENT_KEPT', 409);
    if (e?.status === 404 || e?.status === 403 || e?.status === 401) throw new AgreementError('AGREEMENT_NOT_FOUND', 404);
    throw new AgreementError('AGREEMENT_SAVE_FAILED', 503);
  }
  const unsplit = split.pieces.some((p) => p.flag === 'unsplit' && p.piece_type === 'raw') && split.articles === 0;
  return { ok: true, state, reason: read.reason, clauses: state === 'ready' ? split.pieces.length : 0, articles: split.articles, doubts: split.doubts,
    unsplit: state === 'ready' && unsplit, cut: split.cut };
}
