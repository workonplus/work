// 텔레그램 봇 기능 'browse': 자료실 폴더·파일, 노트 목록·열기, 파일 받기·올리기(설계 docs/design/tg-bot-commands.md 2.3절·10절, 약속 docs/design/tg-bot-build.md 3절).
// - 목록은 번호 줄 10개씩 + 번호 단추, [이전] [다음] [위로]. 새 메시지를 쌓지 않고 같은 메시지를 바꾼다(edit).
// - 읽기 상한 아끼기: DB에서 한 번에 다섯 쪽(50줄)을 받아 10분 맡겨 두고(ctx.hold) 그 안에서는 DB를 다시 부르지 않고 넘긴다.
//   맡기지 못하면(ctx.hold 없음·실패) 쪽마다 한 번씩 읽는다.
// - 단추에는 뜻 없는 값만 실린다(core가 한 번 쓰는 열쇠로 바꾼다). 단추 자료에 넣는 것은 기록 번호·쪽 번호·맡긴 번호뿐 — 이름·본문은 넣지 않는다.
// - 고르기 전 파일은 파일 번호·이름·크기만 맡긴다(바이트를 받지도 저장하지도 않는다). 고른 뒤에만 files.mjs가 받는다.
// - 로그를 남기지 않는다. 답은 꾸밈 없는 일반 글자.
import { downloadFile, saveMany, saveToLibrary, attachToRecord, failWord, uploadName, FILE_LIMITS } from '../files.mjs';
import { openPath } from '../open-path.mjs';

const PER = 10;      // 한 쪽
const FETCH = 50;    // 한 번에 받아 두는 줄 수(다섯 쪽)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_FILES = 10; // 한 번에 올리는 파일 수(쓰기 상한 1분 10번 안)

const FAIL = Object.freeze({
  LOCKED: '잠겨 있어요. 앱에서 잠금을 풀고 보세요.', NOT_FOUND: '찾지 못했어요. 지워졌거나 옮겨졌을 수 있어요.', RATE_LIMITED: '잠시 뒤 다시 해 주세요(너무 자주 불렀어요).',
  NOT_ALLOWED: '이 연결로는 할 수 없어요.', NOT_READY: '아직 준비 중이에요.', DISCONNECTED: '연결이 끊겼어요. 앱에서 다시 연결해 주세요.', WRITE_OFF: '쓰기가 꺼져 있어요.',
  UNKNOWN: '확인 못 했어요. 잠시 뒤 다시 해 주세요.', BAD_INPUT: '알아듣지 못했어요.', NO_FILE: '이 자료에는 받을 파일이 없어요.',
  DRIVE_NOT_CONNECTED: '구글 드라이브 연결이 필요해요. 앱 자료실에서 연결해 주세요.', DRIVE_FAILED: '드라이브에서 받지 못했어요. 잠시 뒤 다시 해 주세요.',
});
const failText = (code) => FAIL[code] || FAIL.UNKNOWN;
const one = (text, max = 60) => { const s = [...String(text ?? '').replace(/\s+/g, ' ').trim()]; return s.length > max ? s.slice(0, max - 1).join('') + '…' : s.join(''); };
const sizeText = (n) => { const v = Number(n); if (!Number.isFinite(v) || v <= 0) return ''; if (v < 1024) return `${v} B`; if (v < 1024 * 1024) return `${Math.round(v / 1024)} KB`; return `${(v / 1024 / 1024).toFixed(1)} MB`; };
const dayText = (d) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${Number(m[2])}/${Number(m[3])}` : ''; };
const KIND = Object.freeze({ 'application/pdf': 'PDF', 'application/x-hwp': '한글', 'application/haansofthwp': '한글', 'application/vnd.hancom.hwp': '한글', 'application/vnd.hancom.hwpx': '한글',
  'application/vnd.google-apps.document': '구글 문서', 'application/vnd.google-apps.spreadsheet': '구글 시트', 'application/vnd.google-apps.presentation': '구글 슬라이드' });
function kindText(row) {
  const mime = String(row.mime || '').toLowerCase();
  if (KIND[mime]) return KIND[mime];
  if (mime.startsWith('image/')) return '사진';
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(String(row.name || ''))?.[1];
  if (ext) return /^hwpx?$/i.test(ext) ? '한글' : ext.toUpperCase();
  return '파일';
}
const dataOf = (r) => (r && r.data && typeof r.data === 'object' ? r.data : {});
const link = (ctx, path) => { try { return ctx.appUrl(path); } catch { return null; } };
const openButton = (ctx, path) => { const url = link(ctx, path); return url ? [{ label: '앱에서 열기', url }] : []; };
const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

// ---- 받아 둔 목록(다섯 쪽). 못 맡기면 hold = null이고 쪽마다 다시 읽는다.
async function stash(ctx, body) {
  if (typeof ctx.hold !== 'function') return null;
  try { const id = await ctx.hold(body); return typeof id === 'string' && UUID.test(id) ? id : null; } catch { return null; }
}
async function stashed(ctx, id, keep = true) {
  if (!id || typeof ctx.held !== 'function' || !UUID.test(String(id))) return null;
  try { const body = await ctx.held(id, keep); return body && typeof body === 'object' ? body : null; } catch { return null; }
}
// 목록 한 쪽을 구한다. view = { v: 종류, …열쇠 }, fetch(page, per) → ctx.tool 결과.
async function pageOf(ctx, view, page, holdId, fetch) {
  const kept = await stashed(ctx, holdId);
  if (kept && kept.v === view.v && kept.key === view.key && Array.isArray(kept.rows) && page >= kept.from && (page - kept.from) * PER < kept.rows.length) {
    return { ok: true, hold: holdId, head: kept.head || null, total: kept.total, pages: kept.pages, page, rows: kept.rows.slice((page - kept.from) * PER, (page - kept.from + 1) * PER) };
  }
  const r = await fetch(page, FETCH);
  if (!r || r.ok !== true) return { ok: false, code: (r && r.code) || 'UNKNOWN' };
  const d = dataOf(r);
  if (d.found === 0 || d.found > 1) return { ok: true, pick: d };
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const total = Number(d.total) || 0, pages = Math.max(1, Number(d.pages) || 1);
  const head = d.folder || null;
  // 한 쪽을 넘을 때만 맡긴다(작은 목록은 맡길 것이 없다).
  const hold = total > PER ? await stash(ctx, { v: view.v, key: view.key, from: page, rows, total, pages, head }) : null;
  return { ok: true, hold, head, total, pages, page, rows: rows.slice(0, PER) };
}
// 번호 단추 + [이전] [다음] [위로]. 넘기기 단추는 같은 메시지를 바꾸므로 여러 번 쓴다(reuse).
function listButtons(got, numberOf, nav, extra = []) {
  const numbers = got.rows.map((row, i) => ({ label: String(i + 1), reuse: true, ...numberOf(row) }));
  const move = [];
  if (got.page > 1) move.push({ label: '이전', reuse: true, ...nav(got.page - 1) });
  if (got.page < got.pages) move.push({ label: '다음', reuse: true, ...nav(got.page + 1) });
  move.push(...extra);
  return [...chunk(numbers, 5), ...(move.length ? [move] : [])];
}
const countText = (got) => `${got.total}개${got.pages > 1 ? ` · ${got.page}/${got.pages}쪽` : ''}`;
const choose = (text, choices, button) => ({ text, buttons: chunk(choices.slice(0, 6).map((c, i) => ({ label: String(i + 1), ...button(c) })), 6) });
const pathLines = (list) => list.slice(0, 6).map((c, i) => `${i + 1}. ${one(c.path || c.title || '', 70)}${c.folder ? ` (${one(c.folder, 20)})` : ''}${c.date ? ` · ${dayText(c.date)}` : ''}`).join('\n');

// ---- 자료실
async function libraryView(ctx, { folderId = null, name = null, page = 1, hold = null, edit = false } = {}) {
  const view = { v: 'lib', key: folderId || '' };
  const got = await pageOf(ctx, view, page, name ? null : hold, (p, per) => ctx.tool('tgb_library_list', { ...(folderId ? { folder_id: folderId } : {}), ...(name ? { name } : {}), page: p, per }));
  if (!got.ok) return { text: failText(got.code), edit };
  if (got.pick) {
    const d = got.pick;
    if (d.found > 1) return choose(`'${one(name, 30)}' 폴더가 ${d.found}개예요. 어느 폴더인가요?\n${pathLines(d.choices || [])}`, d.choices || [], (c) => ({ action: 'browse.lib', data: { f: c.id, p: 1 }, reuse: true }));
    const near = Array.isArray(d.near) ? d.near : [];
    if (!near.length) return { text: `'${one(name, 30)}' 폴더를 찾지 못했어요. 폴더 라고 치면 맨 위 폴더가 보여요.` };
    return choose(`'${one(name, 30)}' 폴더는 없어요. 비슷한 폴더:\n${pathLines(near)}`, near, (c) => ({ action: 'browse.lib', data: { f: c.id, p: 1 }, reuse: true }));
  }
  const here = got.head;
  const id = here ? here.id : null;
  const lines = got.rows.map((row, i) => row.type === 'folder'
    ? `${i + 1}. 📁 ${one(row.name, 40)} — 폴더 ${row.folders || 0} · 파일 ${row.files || 0}`
    : `${i + 1}. ${one(row.title || row.name, 46)} — ${[kindText(row), sizeText(row.size), dayText(row.date)].filter(Boolean).join(' · ')}`);
  const title = `자료실${here ? ' › ' + one(here.path || here.name, 80) : ''} (${countText(got)})`;
  const up = here ? [{ label: '위로', reuse: true, action: 'browse.lib', data: { f: here.parent_id || null, p: 1 } }] : [];
  const buttons = listButtons(got,
    (row) => row.type === 'folder' ? { action: 'browse.lib', data: { f: row.id, p: 1 } } : { action: 'browse.file', data: { id: row.id, f: id, p: got.page, h: got.hold } },
    (p) => ({ action: 'browse.lib', data: { f: id, p, h: got.hold } }), up);
  return { text: got.rows.length ? `${title}\n${lines.join('\n')}` : `${title}\n비어 있어요.`, buttons, edit };
}
async function findView(ctx, { query, page = 1, hold = null, edit = false }) {
  const q = one(query, 100);
  if (!q) return { text: '찾을 낱말을 함께 쓰세요. 예: 파일 회의자료' };
  const got = await pageOf(ctx, { v: 'find', key: q }, page, hold, (p, per) => ctx.tool('tgb_library_find', { query: q, page: p, per }));
  if (!got.ok) return { text: failText(got.code), edit };
  if (!got.rows.length) return { text: `'${one(q, 30)}'(으)로 찾은 파일이 없어요.`, edit };
  const lines = got.rows.map((row, i) => `${i + 1}. ${one(row.title || row.name, 44)} — ${[kindText(row), sizeText(row.size), dayText(row.date)].filter(Boolean).join(' · ')}${row.path ? `\n    ${one(row.path, 60)}` : ''}`);
  const buttons = listButtons(got, (row) => ({ action: 'browse.file', data: { id: row.id, q, p: got.page, h: got.hold } }), (p) => ({ action: 'browse.find', data: { q, p, h: got.hold } }));
  return { text: `파일 찾기 '${one(q, 30)}' (${countText(got)})\n${lines.join('\n')}`, buttons, edit };
}
// 파일 한 건: [받기] [앱에서 열기] [목록으로]
async function fileCard(ctx, data) {
  if (!UUID.test(String(data.id || ''))) return { text: failText('BAD_INPUT') };
  const r = await ctx.tool('tgb_library_file', { id: data.id });
  if (!r || r.ok !== true) return { text: failText(r && r.code), edit: true };
  const f = dataOf(r).file || {};
  const lines = [one(f.title || f.name, 100), [kindText(f), sizeText(f.size), dayText(f.date)].filter(Boolean).join(' · '), f.path ? `자료실 › ${one(f.path, 80)}` : '자료실 맨 위'];
  if (f.name && f.name !== f.title) lines.splice(1, 0, one(f.name, 100));
  const back = data.q ? { label: '목록으로', reuse: true, action: 'browse.find', data: { q: data.q, p: data.p || 1, h: data.h || null } }
    : { label: '목록으로', reuse: true, action: 'browse.lib', data: { f: data.f || null, p: data.p || 1, h: data.h || null } };
  const row = [];
  if (f.drive_file_id) row.push({ label: '받기', action: 'browse.get', data: { id: data.id } });
  else lines.push('받을 파일이 없는 자료예요.');
  row.push(...openButton(ctx, openPath('file', data.id, { folder: data.f })), back);
  return { text: lines.filter(Boolean).join('\n'), buttons: [row], edit: true };
}
// 받기: 10 MB·하루 30 MB 안이면 파일로, 넘으면 드라이브 링크(공유 상태는 바꾸지 않는다).
async function getFile(ctx, data) {
  const ref = UUID.test(String(data.id || '')) ? { id: data.id } : { noteId: data.n, index: Number(data.i) };
  const got = await downloadFile(ctx, ref);
  if (!got.ok) return { text: failText(got.code) };
  if (got.send === 'file') return { text: `${one(got.file.name, 80)} · ${sizeText(got.document.bytes.length)}`, document: got.document };
  const why = got.why === 'DAY_LIMIT' ? `오늘 텔레그램으로 받은 파일이 ${Math.round(FILE_LIMITS.downloadDay / 1024 / 1024)} MB를 넘었어요.`
    : got.why === 'GOOGLE_TYPE' ? '이 종류는 파일로 바꿔 보낼 수 없어요.' : `${Math.round(FILE_LIMITS.download / 1024 / 1024)} MB보다 커서 텔레그램으로 보내지 않아요.`;
  return { text: `${one(got.file.name, 80)}\n${why} 드라이브에서 여세요(본인 구글 로그인이 있어야 열려요).`, buttons: [[{ label: '드라이브에서 열기', url: got.url }]] };
}

// ---- 노트
async function notesHome(ctx) {
  const folders = await ctx.tool('tgb_note_folders', {});
  if (!folders || folders.ok !== true) return { text: failText(folders && folders.code) };
  const list = await pageOf(ctx, { v: 'notes', key: '' }, 1, null, (p, per) => ctx.tool('tgb_notes_list', { page: p, per }));
  if (!list.ok) return { text: failText(list.code) };
  const fs = (Array.isArray(dataOf(folders).rows) ? dataOf(folders).rows : []).slice(0, 10);
  const folderLines = fs.map((f, i) => `${'가나다라마바사아자차'[i]}. 📁 ${one(f.name, 40)} — 폴더 ${f.folders || 0} · 노트 ${f.notes || 0}`);
  const noteLines = list.rows.map((n, i) => `${i + 1}. ${one(n.title || '제목 없음', 44)}${n.folder ? ` (${one(n.folder, 16)})` : ''} · ${dayText(n.date)}`);
  const text = [`노트 폴더 ${dataOf(folders).total || 0}개`, ...(folderLines.length ? folderLines : ['폴더가 없어요.']), '', `최근 노트 (${countText(list)})`, ...(noteLines.length ? noteLines : ['노트가 없어요.'])].join('\n');
  const folderButtons = chunk(fs.map((f, i) => ({ label: '가나다라마바사아자차'[i], reuse: true, action: 'browse.notes', data: { f: f.id, p: 1 } })), 5);
  const buttons = [...folderButtons, ...listButtons(list, (n) => ({ action: 'browse.note', data: { id: n.id, p: 1 } }), (p) => ({ action: 'browse.notes', data: { f: null, p, h: list.hold } }))];
  return { text, buttons };
}
async function notesView(ctx, { folderId = null, name = null, page = 1, hold = null, edit = false } = {}) {
  const got = await pageOf(ctx, { v: 'notes', key: folderId || '' }, page, name ? null : hold, (p, per) => ctx.tool('tgb_notes_list', { ...(folderId ? { folder_id: folderId } : {}), ...(name ? { name } : {}), page: p, per }));
  if (!got.ok) return { text: failText(got.code), edit };
  if (got.pick) {
    const d = got.pick;
    if (d.found > 1) return choose(`'${one(name, 30)}' 노트 폴더가 ${d.found}개예요. 어느 폴더인가요?\n${pathLines(d.choices || [])}`, d.choices || [], (c) => ({ action: 'browse.notes', data: { f: c.id, p: 1 }, reuse: true }));
    const near = Array.isArray(d.near) ? d.near : [];
    if (!near.length) return { text: `'${one(name, 30)}' 노트 폴더를 찾지 못했어요. 노트목록 이라고 치면 폴더가 보여요.` };
    return choose(`'${one(name, 30)}' 노트 폴더는 없어요. 비슷한 폴더:\n${pathLines(near)}`, near, (c) => ({ action: 'browse.notes', data: { f: c.id, p: 1 }, reuse: true }));
  }
  const here = got.head, id = here ? here.id : null;
  const lines = got.rows.map((row, i) => row.type === 'folder'
    ? `${i + 1}. 📁 ${one(row.name, 40)} — 폴더 ${row.folders || 0} · 노트 ${row.notes || 0}`
    : `${i + 1}. ${one(row.title || '제목 없음', 46)}${row.folder ? ` (${one(row.folder, 16)})` : ''} · ${dayText(row.date)}${row.files ? ` · 첨부 ${row.files}` : ''}`);
  const title = `${here ? '노트 › ' + one(here.path || here.name, 80) : '최근 노트'} (${countText(got)})`;
  const up = here ? [{ label: '위로', reuse: true, action: here.parent_id ? 'browse.notes' : 'browse.notesHome', data: here.parent_id ? { f: here.parent_id, p: 1 } : {} }] : [];
  const buttons = listButtons(got,
    (row) => row.type === 'folder' ? { action: 'browse.notes', data: { f: row.id, p: 1 } } : { action: 'browse.note', data: { id: row.id, p: 1 } },
    (p) => ({ action: 'browse.notes', data: { f: id, p, h: got.hold } }), up);
  return { text: got.rows.length ? `${title}\n${lines.join('\n')}` : `${title}\n비어 있어요.`, buttons, edit };
}
// 글자로 다 보이지 않는 것(표·사진·파일·넣은 기록·달력)의 자리와 개수 — 빠진 것이 있다고 꼭 알린다.
const BLOCKS = Object.freeze([['table', '표', '개'], ['image', '사진', '장'], ['file', '파일', '개'], ['record_embed', '넣은 기록', '개'], ['calendar', '달력', '개']]);
export function missingLine(blocks) {
  const parts = BLOCKS.map(([key, word, unit]) => (Number(blocks?.[key]) > 0 ? `${word} ${Number(blocks[key])}${unit}` : '')).filter(Boolean);
  return parts.length ? `※ 글자로 다 보이지 않는 것: ${parts.join(' · ')}. 모양은 앱에서 열어야 보여요.` : '';
}
async function noteView(ctx, { id = null, title = null, page = 1 } = {}) {
  const r = await ctx.tool('tgb_note_open', { ...(id ? { id } : { title }), page });
  if (!r || r.ok !== true) return { text: failText(r && r.code) };
  const d = dataOf(r);
  if (d.found > 1) return choose(`'${one(title, 30)}' 노트가 ${d.found}개예요. 어느 노트인가요?\n${pathLines(d.choices || [])}`, d.choices || [], (c) => ({ action: 'browse.note', data: { id: c.id, p: 1 } }));
  if (d.found === 0) {
    const near = Array.isArray(d.near) ? d.near : [];
    if (!near.length) return { text: `'${one(title, 30)}' 노트를 찾지 못했어요. 찾기 낱말 로 본문까지 찾을 수 있어요.` };
    return choose(`'${one(title, 30)}' 제목의 노트는 없어요. 비슷한 제목:\n${pathLines(near)}`, near, (c) => ({ action: 'browse.note', data: { id: c.id, p: 1 } }));
  }
  const n = d.note || {};
  const pages = Math.max(1, Number(n.pages) || 1), at = Math.min(Math.max(1, Number(n.page) || 1), pages);
  const atts = Array.isArray(n.attachments) ? n.attachments : [];
  const head = [one(n.title || '제목 없음', 100), [n.folder ? one(n.folder, 30) : '', dayText(n.date), pages > 1 ? `${at}/${pages}쪽` : ''].filter(Boolean).join(' · ')].filter(Boolean);
  const tail = [missingLine(n.blocks)];
  if (atts.length) tail.push(`첨부 ${n.attachment_count || atts.length}개: ${atts.slice(0, 5).map((a, i) => `${i + 1}) ${one(a.name || '이름 없음', 30)}${sizeText(a.size) ? ' ' + sizeText(a.size) : ''}`).join(' ')}${(n.attachment_count || atts.length) > 5 ? ' …(나머지는 앱에서)' : ''}`);
  const body = typeof n.text === 'string' && n.text ? n.text : (at === 1 ? '(글이 없어요)' : '(끝)');
  const row = [];
  if (at < pages) row.push({ label: '이어 보기', action: 'browse.note', data: { id: n.id, p: at + 1 } });
  row.push(...openButton(ctx, openPath('note', n.id)));
  const gets = atts.slice(0, 5).filter((a) => a.has_file).map((a) => ({ label: `받기 ${a.index + 1}`, action: 'browse.get', data: { n: n.id, i: a.index } }));
  return { text: [...head, '', body, ...tail.filter(Boolean).map((t, i) => (i === 0 ? '\n' + t : t))].join('\n'), buttons: [row, gets].filter((x) => x.length) };
}

// ---- 올리기(텔레그램 → 앱). 고르기 전에는 파일 번호만 맡긴다.
const fileMeta = (ctx, f) => ({ fileId: String(f.fileId || ''), name: one(f.kind === 'photo' ? '' : f.name, 120), mime: one(f.mime, 100), size: Number(f.size) || 0, kind: f.kind === 'photo' ? 'photo' : 'document' });
const usable = (files) => (Array.isArray(files) ? files : []).filter((f) => f && typeof f.fileId === 'string' && f.fileId);
function splitBySize(ctx, files) {
  const list = usable(files).map((f) => fileMeta(ctx, f));
  return { fit: list.filter((f) => f.size <= FILE_LIMITS.upload).slice(0, MAX_FILES), big: list.filter((f) => f.size > FILE_LIMITS.upload).length, over: Math.max(0, list.filter((f) => f.size <= FILE_LIMITS.upload).length - MAX_FILES) };
}
const sideNotes = ({ big, over }, hasPhoto) => [
  big ? `${big}개는 ${Math.round(FILE_LIMITS.upload / 1024 / 1024)} MB보다 커서 받지 않아요. 앱에서 올려 주세요.` : '',
  over ? `한 번에 ${MAX_FILES}개까지 올려요. 나머지 ${over}개는 다시 보내 주세요.` : '',
  hasPhoto ? "사진은 '파일로 보내기'로 보내면 압축되지 않아요." : '',
].filter(Boolean);
function resultText(r, where, extra = []) {
  const names = r.done.filter((d) => d.result.ok && d.result.renamed).map((d) => one(d.result.document.name, 50));
  return [`${where} · ${r.text}`, names.length ? `같은 이름이 있어 번호를 붙였어요: ${names.join(', ')}` : '', r.done.some((d) => d.result.code === 'UNKNOWN') ? '확인 못 한 파일은 앱 자료실에서 들어갔는지 봐 주세요.' : '', ...extra].filter(Boolean).join('\n');
}
async function uploadToFolder(ctx, files, folder, extra = []) {
  const r = await saveMany(ctx, files, (file) => saveToLibrary(ctx, { file, folderId: folder ? folder.id : null }));
  // 하나만 올렸으면 그 파일, 여럿이면 넣은 폴더.
  const only = r.ok === 1 ? r.done.find((d) => d.result.ok).result.document?.id : null;
  const url = link(ctx, openPath('file', only, { folder: folder ? folder.id : null }));
  return { text: resultText(r, folder ? `자료실 › ${one(folder.path || folder.name, 60)}` : '자료실', extra), buttons: r.ok && url ? [[{ label: '앱에서 열기', url }]] : undefined };
}
// 이름으로 폴더 하나를 정한다. 여럿·없음이면 고르기 단추(파일은 맡긴 번호로 이어 간다).
async function folderByName(ctx, name, holdId) {
  const r = await ctx.tool('tgb_library_list', { name, page: 1, per: 10 });
  if (!r || r.ok !== true) return { reply: { text: `${failText(r && r.code)} 파일은 저장하지 않았어요.` } };
  const d = dataOf(r);
  if (d.found === 1 && d.folder) return { folder: d.folder };
  const list = d.found > 1 ? (d.choices || []) : (d.near || []);
  if (!list.length || !holdId) return { reply: { text: `'${one(name, 30)}' 폴더를 찾지 못했어요. 파일은 저장하지 않았어요. 폴더 이름을 다시 쓰거나 폴더 라고 쳐서 이름을 확인하세요.` } };
  return { reply: choose(`${d.found > 1 ? `'${one(name, 30)}' 폴더가 ${d.found}개예요.` : `'${one(name, 30)}' 폴더는 없어요. 비슷한 폴더:`} 어디에 넣을까요? 고르기 전에는 저장하지 않아요.\n${pathLines(list)}`, list, (c) => ({ action: 'browse.up', data: { h: holdId, to: 'folder', f: c.id } })) };
}
// 설명 없는 파일: 넣을 곳을 묻는다. 고르기 전에는 앱에 저장하지 않는다(파일 번호만 10분 맡김).
async function askWhere(ctx, input) {
  const split = splitBySize(ctx, input && input.files);
  const notes = sideNotes(split, split.fit.some((f) => f.kind === 'photo'));
  if (!split.fit.length) return { text: notes.length ? notes.join('\n') : '올릴 파일을 보내 주세요.' };
  const holdId = await stash(ctx, { v: 'up', files: split.fit });
  if (!holdId) return { text: "지금은 파일을 맡아 둘 수 없어요. 파일에 설명으로 '폴더 이름'을 달아 다시 보내 주세요." };
  const d = (to) => ({ h: holdId, to });
  return {
    text: [`파일 ${split.fit.length}개를 어디에 넣을까요? 고르기 전에는 저장하지 않아요(10분 뒤 버려요).`, ...notes].join('\n'),
    buttons: [[{ label: '자료실', action: 'browse.up', data: d('library') }, { label: '폴더 고르기', action: 'browse.up', data: d('ask') }], [{ label: '노트에 붙이기', action: 'browse.up', data: d('note') }, { label: '버리기', action: 'browse.up', data: d('drop') }]],
  };
}
async function upload(ctx, data) {
  const to = String(data.to || '');
  if (to === 'ask') return { text: '넣을 폴더 이름을 쓰세요.', expect: { action: 'browse.upName', data: { h: data.h } } };
  // 저장을 시작할 때 맡긴 것을 꺼내며 지운다(두 번 눌러도 한 번만).
  const kept = await stashed(ctx, data.h, false);
  const files = kept && kept.v === 'up' ? usable(kept.files).slice(0, MAX_FILES) : [];
  if (to === 'drop') return { text: '버렸어요. 저장하지 않았어요.', edit: true };
  if (!files.length) return { text: '맡아 둔 파일이 없어요(10분이 지났거나 이미 넣었어요). 파일을 다시 보내 주세요.' };
  if (to === 'library') return uploadToFolder(ctx, files, null);
  if (to === 'folder') {
    if (!UUID.test(String(data.f || ''))) return { text: failText('BAD_INPUT') };
    const r = await ctx.tool('tgb_library_list', { folder_id: data.f, page: 1, per: 10 });
    if (!r || r.ok !== true || !dataOf(r).folder) return { text: `${failText(r && r.code)} 파일은 저장하지 않았어요.` };
    return uploadToFolder(ctx, files, dataOf(r).folder);
  }
  if (to === 'note') {
    const title = one(uploadName(ctx, files[0]).replace(/\.[A-Za-z0-9]{1,8}$/, ''), 80) || '파일';
    const made = await ctx.tool('web2_note_create', { title });
    if (!made || made.ok !== true) return { text: `${made && made.code === 'UNKNOWN' ? '노트를 만들었는지 확인 못 했어요. 앱에서 봐 주세요.' : failText(made && made.code)} 파일은 붙이지 않았어요.` };
    const note = dataOf(made);
    let version = note.version;
    const r = await saveMany(ctx, files, async (file) => {
      const out = await attachToRecord(ctx, { kind: 'note', id: note.id, baseVersion: version, file });
      if (out.ok && out.version) version = out.version;
      return out;
    });
    const url = link(ctx, openPath('note', note.id));
    return { text: r.ok ? `노트 만들었어요 · ${title} · 파일 ${r.text}` : `노트는 만들었지만 파일은 붙이지 못했어요 · ${title} · ${failWord(r.done[0]?.result.code)}`, buttons: url ? [[{ label: '열기', url }]] : undefined };
  }
  return { text: failText('BAD_INPUT') };
}

export const feature = Object.freeze({
  id: 'browse',
  commands: {
    '폴더': {
      help: '자료실 폴더 보기 · 폴더 이름 → 그 폴더 · 파일에 설명으로 달면 그 폴더에 올리기',
      run: async (ctx, cmd) => {
        const name = one(cmd.title, 40);
        const files = usable(cmd.files);
        if (!files.length) return libraryView(ctx, name ? { name } : {});
        // 파일 + '폴더 이름' 설명: 그 폴더에 올린다. 이름이 없으면 넣을 곳을 묻는다.
        if (!name) return askWhere(ctx, cmd);
        const split = splitBySize(ctx, files);
        const notes = sideNotes(split, split.fit.some((f) => f.kind === 'photo'));
        if (!split.fit.length) return { text: notes.join('\n') || '올릴 파일을 보내 주세요.' };
        const holdId = await stash(ctx, { v: 'up', files: split.fit });
        const found = await folderByName(ctx, name, holdId);
        if (found.reply) return found.reply;
        if (holdId) await stashed(ctx, holdId, false);
        return uploadToFolder(ctx, split.fit, found.folder, notes);
      },
    },
    '파일': { help: '자료실에서 파일 찾기 · 파일 낱말', run: async (ctx, cmd) => (usable(cmd.files).length && !one(cmd.title) ? askWhere(ctx, cmd) : findView(ctx, { query: cmd.title })) },
    '노트목록': { help: '노트 폴더와 최근 노트 · 노트목록 폴더이름', run: async (ctx, cmd) => (one(cmd.title) ? notesView(ctx, { name: one(cmd.title, 40) }) : notesHome(ctx)) },
    '열기': { help: '노트 글 읽기 · 열기 제목', run: async (ctx, cmd) => (one(cmd.title) ? noteView(ctx, { title: one(cmd.title, 100) }) : { text: '열 노트 제목을 함께 쓰세요. 예: 열기 회의 준비' }) },
  },
  actions: {
    'browse.lib': async (ctx, data) => libraryView(ctx, { folderId: UUID.test(String(data.f || '')) ? data.f : null, page: Math.max(1, Number(data.p) || 1), hold: data.h || null, edit: true }),
    'browse.find': async (ctx, data) => findView(ctx, { query: data.q, page: Math.max(1, Number(data.p) || 1), hold: data.h || null, edit: true }),
    'browse.file': async (ctx, data) => fileCard(ctx, data),
    'browse.get': async (ctx, data) => getFile(ctx, data),
    'browse.notesHome': async (ctx) => ({ ...(await notesHome(ctx)), edit: true }),
    'browse.notes': async (ctx, data) => notesView(ctx, { folderId: UUID.test(String(data.f || '')) ? data.f : null, page: Math.max(1, Number(data.p) || 1), hold: data.h || null, edit: true }),
    'browse.note': async (ctx, data) => (UUID.test(String(data.id || '')) ? noteView(ctx, { id: data.id, page: Math.max(1, Number(data.p) || 1) }) : { text: failText('BAD_INPUT') }),
    // 설명 없는 파일(사진 아님): core나 capture가 넘겨준다.
    'browse.files': async (ctx, data) => askWhere(ctx, data.input),
    'browse.up': async (ctx, data) => upload(ctx, data),
    // [폴더 고르기] 뒤에 친 폴더 이름. 글 속 다른 낱말은 명령으로 보지 않는다.
    'browse.upName': async (ctx, data) => {
      const name = one(data.input && (data.input.raw || data.input.title), 40);
      if (!name) return { text: '폴더 이름을 알아듣지 못했어요. 파일은 저장하지 않았어요.' };
      const found = await folderByName(ctx, name, data.h);
      if (found.reply) return found.reply;
      return upload(ctx, { h: data.h, to: 'folder', f: found.folder.id });
    },
  },
});
