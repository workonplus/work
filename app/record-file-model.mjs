// 이슈 5561번 [파일로 받기]의 순수 부분: 읽은 기록 → zip에 담을 파일들(이름·글). DOM·네트워크 없음(tests/record-file.test.mjs).
// 읽기·묶기·내려받기는 record-file.js가 한다. 무엇을 담는지(종류·표·읽는 조건)는 서버 record-backup(model.mjs) 한 곳이 정해 준다 — 표 이름을 여기 다시 적지 않는다.
// 담는 것: 노트는 노트마다 문서 하나(폴더 그대로), 그 밖의 기록은 종류마다 읽기 쉬운 글 하나, 모든 표를 엑셀용 표(csv)와 원본 자료(json)로 한 번씩, 첨부 목록.
// 담지 않는 것(파일 안내와 화면에 그대로 적는다): 첨부 파일 자체(내 구글 드라이브에 있음), 일정·할 일 원본(내 구글에 있음),
//   휴지통에 넣은 것(DB의 숨김 정책 app_*_trash_hidden이 화면 로그인 읽기에서 뺀다 — 드라이브 백업도 같다).
import {toCsv} from './backup-csv.mjs';
import {numberedName} from './file-rename-name.mjs';
import {word} from './brand/brand.mjs';

export const NOTE_KEY = 'notes';
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const count = n => Number(n || 0).toLocaleString('ko-KR');
// zip 안 이름: 윈도에서 못 쓰는 글자·끝의 점을 뺀다. 비면 대신 쓸 이름.
export function safeName(value, fallback = '제목 없음', max = 80) {
  // eslint-disable-next-line no-control-regex
  const name = String(value ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  return [...name].slice(0, max).join('').replace(/[. ]+$/, '').replace(/^\.+/, '') || fallback;
}
/** 읽을 수 있는 표 주소인가: 서버가 준 글자를 그대로 쓰기 전에 모양을 본다('app_표?…', 다른 서버·다른 길·다른 쓰임 없음). */
export const planPathOk = path => typeof path === 'string' && path.length < 1000 && /^app_[a-z0-9_]{1,80}\?[A-Za-z0-9_.,:!*()=&%+-]+$/.test(path);

// 읽기 쉬운 글의 칸 이름. 여기 없는 칸은 빠뜨리지 않고 '그 밖(칸 이름)'으로 보이고, SKIP은 사람이 읽을 것이 아니라 뺀다(csv·json에는 모든 칸이 있다).
const LABELS = Object.freeze({
  title: '제목', name: '이름', body: '내용', raw_text: '내용', doc: '내용', notes: '내용', notes_doc: '내용', transcript_doc: '받아쓴 글', summary: '한 줄 정리', one_line: '한 줄 정리', memo: '적은 글', quote: '인용한 글',
  day: '날짜', end_day: '끝난 날', occurred_at: '날짜', effective_on: '날짜', journal_day: '날짜', week_start: '주 시작', meeting_at: '때', saved_at: '저장한 날', created_at: '만든 날', read_at: '읽은 날', document_date: '문서 날짜', taken_day: '날짜',
  description: '설명', location: '장소', attendees: '참석', activity_kind: '종류', next_plan: '다음 할 일', series_name: '모임 이름', round_no: '회차', status: '상태', tags: '태그', url: '주소', drive_url: '드라이브 주소', site: '사이트',
  organization_type: '종류', representative_name: '대표', contact: '연락처', member_count: '인원', aliases: '다른 이름', category: '분류', file_name: '파일 이름', draft_text: '초안', text: '내용', label: '이름', color: null,
  display_name: '이름', union_name: '소속', department_name: '부서', job_title: '직책', recent_month_summary: '최근 한 달 정리', year_summary: '한 해 정리', target_title: '붙인 곳', nums: '숫자', data: '내용', said_when: '말한 때', kind: '종류', record_kind: '종류',
  year: '연도', counterpart: '상대', demand_sent_on: '요구안 보낸 날', first_session_on: word('첫 교섭'), broke_off_on: '결렬', strike_right_on: word('쟁의권 얻은 날'), tentative_on: '잠정합의', signed_on: '체결', valid_from: '시작', valid_to: '끝',
  demand_summary: '요구 정리', employer_summary: '사용자안 정리', agreed_summary: '합의 정리', serial: '번호', issued_on: '낸 날', recipient: '받는 곳', scope: '범위', scope_note: '범위 설명', round: '차수', eligible: '투표할 사람', voted: '투표한 사람', yes: '찬성', method: '방법',
  vote_from: '투표 시작', vote_to: '투표 끝', result: '결과', file_kind: '파일 종류', doc_kind: '문서 종류', chapter: '장', article_no: '조', topics: '주제', flag: '확인할 것', flag_reason: '확인할 까닭', owner_text: '내가 쓴 글', evidence: '근거', match_names: '다른 이름',
  event_title: '일정', event_start: '시작', event_end: '끝', event_location: '장소', groups: '내용', sections: '내용', top_lines: '맨 위 줄', task_completed: '완료', archived_at: '보관한 날', weekdays: '요일', per_week: '한 주 횟수', custom_words: '내 낱말',
  source_title: '글 제목', source_media: '매체', source_date: '글 날짜', source_url: '글 주소', target_id: '붙은 곳', case_id: word('교섭 건'),
  parent_id: '위', folder_id: '폴더', organization_id: word('조직'), project_id: '사업', space_id: '사업', business_area_id: '사업', note_id: '노트', meeting_id: '회의', document_id: '자료', track_id: '습관', parent_note_id: '위 노트', topic_id: '주제',
});
const SKIP = /^(id|workspace_id|created_by|updated_by|user_id|owner_id|updated_at|deleted_at|deleted_root_id|metadata|version|sort_order|list_no|list_mark|sha256|content_hash|color|bg|visibility|field_origin|previous_files|props_def|table_view|timeline_def|google_[a-z_]+|.*_etag|ai_export_allowed|model|props|record_props|source|source_type|source_kind|source_ref|source_hash|source_part|source_(?:update|note|status)_ids|target_type|item_key|event_key|bundle_id|origin|body_state|body_at|ai_status|made_by|edited|edited_by_user|state|sort|shape|cadence|in_review|estimated|text_state|text_chars|split_rule|split_at|seq|piece_type|in_addendum|topics_by|mark_kind|mark_color|quote_prefix|quote_suffix|day_none|business_area_none|report_group|is_struggle|is_ending|is_default|report_kind|task_checked_at|auto_lines|view_prefs|library_view|notify_prefs|quick_links|quick_link_groups|document_categories|weekly_hidden_meeting_kinds|weekly_schedule_memory|ledger_calendar|meeting_name_sorts|report_group_words|[a-z_]+_folder)$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const seoul = value => { const at = Date.parse(value); return Number.isFinite(at) ? new Date(at + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ') : String(value); };
export const titleOf = row => [row?.title, row?.name, row?.display_name, row?.file_name, row?.label].find(v => typeof v === 'string' && v.trim())?.trim() || '';
export const isTrashed = row => !!(row && row.deleted_at);
const isDoc = v => !!v && typeof v === 'object' && !Array.isArray(v) && (v.type === 'doc' || v.doc?.type === 'doc');
const isEmpty = v => v == null || v === '' || v === false || (typeof v === 'object' && !Object.keys(v).length);

/** 다른 기록을 번호로 가리키는 칸을 이름으로 바꿔 보이기 위한 표. */
export function namesOf(kinds) {
  const names = new Map();
  for (const kind of kinds) for (const {rows} of kind.tables) for (const row of rows) { const title = titleOf(row); if (row?.id && title) names.set(String(row.id), title); }
  return names;
}
const plainHtml = text => `<div class="text">${esc(text)}</div>`;
// 한 칸 → 보일 html('' = 보이지 않음). docHtml: 편집기 본문(doc)을 그리는 함수(화면이 준다).
function cellHtml(key, value, {names, docHtml}) {
  if (isEmpty(value)) return '';
  if (isDoc(value)) return docHtml?.(value) || '';
  if (/_id$/.test(key)) return names.has(String(value)) ? esc(names.get(String(value))) : '';
  if (Array.isArray(value)) return value.every(v => typeof v !== 'object') ? esc(value.join(', ')) : '';
  if (typeof value === 'object') return Object.values(value).every(v => typeof v !== 'object') ? esc(Object.entries(value).map(([k, v]) => `${k} ${v}`).join(' · ')) : '';
  if (value === true) return '예';
  if (TIME.test(String(value))) return esc(seoul(value));
  if (/^https:\/\//.test(String(value))) return `<a href="${esc(value)}" rel="noopener noreferrer">${esc(value)}</a>`;
  return String(value).includes('\n') || String(value).length > 120 ? plainHtml(value) : esc(value);
}
export function rowHtml(row, ctx) {
  const title = titleOf(row), lines = [];
  // 편집기 본문이 있으면 같은 글의 글자판(raw_text·body)은 한 번 더 적지 않는다.
  const drawn = isDoc(row.doc) || isDoc(row.notes_doc);
  for (const [key, value] of Object.entries(row || {})) {
    if (SKIP.test(key) || (title && ['title', 'name', 'display_name'].includes(key)) || (drawn && ['raw_text', 'body', 'notes'].includes(key)) || LABELS[key] === null) continue;
    const html = cellHtml(key, value, ctx);
    if (html) lines.push(`<tr><th>${esc(LABELS[key] || `그 밖(${key})`)}</th><td>${html}</td></tr>`);
  }
  if (!title && !lines.length) return '';
  return `<section${isTrashed(row) ? ' class="trash"' : ''}><h3>${esc(title || '제목 없음')}${isTrashed(row) ? ' <small>휴지통</small>' : ''}</h3><table>${lines.join('')}</table></section>`;
}
const STYLE = 'body{font:15px/1.7 system-ui,-apple-system,"Malgun Gothic","Noto Sans KR",sans-serif;color:#262a2e;max-width:820px;margin:0 auto;padding:28px 18px}h1{font-size:22px;margin:0 0 6px}h2{font-size:17px;margin:28px 0 8px;border-bottom:1px solid #d9d9d4;padding-bottom:4px}h3{font-size:15px;margin:0 0 4px}section{border:1px solid #e2e2dd;border-radius:6px;padding:10px 12px;margin:0 0 8px}section.trash{background:#f6f5f1}small,.sub{color:#6a7076;font-size:13px;font-weight:400}table{border-collapse:collapse;max-width:100%}th,td{text-align:left;vertical-align:top;padding:3px 10px 3px 0}th{color:#6a7076;font-weight:400;white-space:nowrap}.ed-doc table td,.ed-doc table th,table.list td,table.list th{border:1px solid #d9d9d4;padding:4px 8px}.text{white-space:pre-wrap;overflow-wrap:anywhere}.missing{border:1px solid #c9803a;border-radius:6px;padding:10px 12px;margin:12px 0}blockquote{border-left:3px solid #d9d9d4;margin:8px 0;padding-left:12px}pre{white-space:pre-wrap}a{color:#2f5d8a}';
export const page = (title, body) => `<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>${STYLE}</style></head><body>${body}</body></html>\n`;

// ---- 첨부 --------------------------------------------------------------------------------------------------
export const driveUrl = id => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;
export const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
/** 본문(doc)에 넣은 사진·파일 칸 {id, name}. */
export function docFiles(doc) {
  const out = [];
  const walk = node => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) { for (const x of node) walk(x); return; }
    if (['image', 'file'].includes(node.type)) out.push({kind: node.type, id: node.attrs?.id || node.attrs?.file_id || node.attrs?.driveId || node.attrs?.src || '', name: node.attrs?.name || node.attrs?.alt || node.attrs?.caption || ''});
    if (node.doc) walk(node.doc);
    if (node.content) walk(node.content);
  };
  walk(doc);
  return out;
}
/** 기록에 붙은 파일 전부(파일 자체는 내 드라이브·원드라이브에 있어 담지 않는다). 같은 파일은 한 번만. */
export function attachmentsOf(kinds) {
  const list = [], seen = new Set();
  const add = (where, title, name, id, url) => {
    const link = /^https:\/\//.test(url || '') ? url : DRIVE_ID.test(id || '') ? driveUrl(id) : '';
    const key = link || `${where}|${title}|${name}|${id}`;
    if (seen.has(key)) return;
    seen.add(key); list.push({where, title, name: name || '이름 없는 파일', link});
  };
  for (const kind of kinds) for (const {label, rows} of kind.tables) for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const title = titleOf(row);
    if (row.file_name || row.drive_url || (row.mime_type && row.file_id)) add(label, title, row.file_name || title, row.file_id, row.drive_url);
    for (const f of Array.isArray(row.attachments) ? row.attachments : []) if (f && typeof f === 'object') add(label, title, f.name || f.title || f.file_name || f.original_name, f.drive_file_id || f.file_id || f.id, f.drive_url || f.url);
    for (const id of Array.isArray(row.photo_files) ? row.photo_files : []) if (typeof id === 'string') add(label, title, '사진', id);
    for (const key of ['doc', 'notes_doc']) for (const f of docFiles(row[key])) add(label, title, f.name || (f.kind === 'image' ? '본문 사진' : '본문 파일'), String(f.id).replace(/^[a-z]+:/, ''), '');
  }
  return list;
}
export const attachmentsHtml = list => page('첨부 목록', `<h1>첨부 목록</h1><p class="sub">첨부한 파일과 사진 ${count(list.length)}개는 이 파일에 담지 않았어요. 원본은 내 구글 드라이브나 원드라이브에 그대로 있어요.</p><table class="list"><tr><th>파일</th><th>붙은 곳</th><th>기록</th></tr>${list.map(f => `<tr><td>${f.link ? `<a href="${esc(f.link)}" rel="noopener noreferrer">${esc(f.name)}</a>` : esc(f.name)}</td><td>${esc(f.where)}</td><td>${esc(f.title)}</td></tr>`).join('')}</table>`);

// ---- 노트: 노트마다 문서 하나 --------------------------------------------------------------------------------
/** 노트 표를 찾는다: 노트 종류의 첫 표(서버 목록 차례 그대로). */
const notesTable = kind => kind.key === NOTE_KEY ? kind.tables.find(t => /^app_notes$/.test(t.name)) : null;
function folderPath(id, folders) {
  const parts = [], seen = new Set();
  for (let at = id && folders.get(String(id)); at && !seen.has(at.id) && parts.length < 8; at = at.parent_id && folders.get(String(at.parent_id))) { seen.add(at.id); parts.unshift(safeName(at.name, '폴더', 50)); }
  return parts.join('/');
}
const noteFolderOf = note => note.folder_id || note.metadata?.folder_id || null;
export function noteFiles(kind, ctx) {
  const table = notesTable(kind);
  if (!table) return [];
  const folders = new Map(kind.tables.filter(t => t.name === 'app_note_folders').flatMap(t => t.rows).map(f => [String(f.id), f]));
  const memos = new Map();
  for (const t of kind.tables) if (t.name === 'app_memos') for (const m of t.rows) if (m.target_id) memos.set(String(m.target_id), [...(memos.get(String(m.target_id)) || []), m]);
  const taken = new Map();
  return table.rows.map(note => {
    // 일기·업무 한 줄은 '적은 날'이 아니라 그 기록의 날짜(journal_day)가 날짜다: 제목·파일 이름 맨 앞에 두어 날짜순으로도 선다.
    const day = /^\d{4}-\d{2}-\d{2}$/.test(note.journal_day || '') ? note.journal_day : '';
    const head = titleOf(note) || String(note.raw_text || '').split('\n').find(l => l.trim())?.trim().slice(0, 60) || (day ? '' : '제목 없음'), title = [day, head.startsWith(day) && day ? head.slice(day.length).trim() : head].filter(Boolean).join(' ');
    // 옛 노트는 폴더 번호 없이 이름(metadata.folder)만 있다 — 앱에서처럼 그 이름의 폴더 안에 둔다.
    const old = typeof note.metadata?.folder === 'string' && note.metadata.folder.trim() ? safeName(note.metadata.folder.trim(), '폴더', 50) : '';
    const dir = ['노트', folderPath(noteFolderOf(note), folders) || old].filter(Boolean).join('/');
    const used = taken.get(dir) || []; const file = numberedName(`${safeName(title)}.html`, used); used.push(file); taken.set(dir, used);
    const when = [day ? `날짜 ${day}` : '', note.occurred_at || note.created_at ? `쓴 날 ${seoul(note.occurred_at || note.created_at)}` : '', note.updated_at ? `수정한 날 ${seoul(note.updated_at)}` : ''].filter(Boolean).join(' · ');
    const body = (isDoc(note.doc) && ctx.docHtml?.(note.doc)) || (note.raw_text ? plainHtml(note.raw_text) : '');
    const mine = (memos.get(String(note.id)) || []).map(m => `<section>${m.quote ? `<blockquote>${esc(m.quote)}</blockquote>` : ''}${plainHtml(m.body || '')}</section>`).join('');
    const tags = Array.isArray(note.tags) && note.tags.length ? `<p class="sub">태그 ${esc(note.tags.join(', '))}</p>` : '';
    return {name: `${dir}/${file}`, data: page(title, `<h1>${esc(title)}</h1><p class="sub">${esc(when)}</p>${tags}${body}${mine ? `<h2>댓글</h2>${mine}` : ''}`)};
  });
}

// ---- 전체 --------------------------------------------------------------------------------------------------
export const totalOf = kinds => kinds.reduce((n, k) => n + k.tables.reduce((m, t) => m + t.rows.length, 0), 0);
/** 사람이 쓴 기록이 하나라도 있나(프로필 한 줄·번호표 같은 설정 줄은 세지 않는다). */
export const hasRecords = kinds => kinds.some(k => k.tables.some(t => t.rows.length && !/_(profiles|id_counters)$/.test(t.name)));
/** 파일 안내(맨 처음 여는 글). missing: 못 읽은 것 [{kind, table}]. */
export function readmeHtml({appName, date, kinds, missing, files}) {
  const miss = missing.length ? `<div class="missing"><b>아직 다 받지 못했어요.</b> 아래 ${missing.length}가지는 읽지 못해 이 파일에 없어요. ${esc(appName)}에서 다시 받아 주세요.<ul>${missing.map(m => `<li>${esc(m.kind)} › ${esc(m.table)}</li>`).join('')}</ul></div>` : '';
  const rows = kinds.map(k => `<tr><td>${esc(k.label)}</td><td>${k.tables.filter(t => t.rows.length).map(t => `${esc(t.label)} ${count(t.rows.length)}건`).join(', ') || '없음'}</td></tr>`).join('');
  return page(`${appName} 기록 ${date}`, `<h1>${esc(appName)} 기록</h1><p class="sub">${esc(date)}에 받음 · 모두 ${count(totalOf(kinds))}건</p>${miss}
<h2>무엇이 들어 있나</h2><ul><li><b>노트</b> 폴더: 노트마다 문서 하나. 두 번 누르면 인터넷 브라우저로 열려요.</li><li><b>기록</b> 폴더: ${word('조직')}·사업·일정 등 종류마다 읽기 쉬운 글 하나.</li><li><b>표</b> 폴더: 모든 기록을 엑셀에서 여는 표(csv)로.</li><li><b>원본 자료</b> 폴더: 다른 앱으로 옮길 때 쓰는 원본(json). 빠진 칸이 없어요.</li><li><b>첨부 목록</b>: 붙인 파일과 사진 ${count(files)}개의 이름과 자리.</li></ul>
<h2>담지 않은 것</h2><ul><li>붙인 파일과 사진 자체: 내 구글 드라이브나 원드라이브에 그대로 있어요. 자리는 '첨부 목록'에 있어요.</li><li>일정과 할 일 원본: 내 구글 캘린더와 구글 할 일에 그대로 있어요. 여기에는 기록과 이은 표시만 있어요.</li><li>휴지통에 넣은 노트와 기록: 필요하면 앱의 휴지통에서 되살린 뒤 다시 받아 주세요.</li></ul>
<h2>종류마다 몇 건인가</h2><table class="list">${rows}</table>`);
}
/** kinds: [{key,label,tables:[{name,label,rows}]}] → zip에 담을 [{name, data}]. */
export function buildFiles({kinds, missing = [], date, appName, docHtml}) {
  const ctx = {names: namesOf(kinds), docHtml}, files = attachmentsOf(kinds), out = [];
  out.push({name: '먼저 읽어 주세요.html', data: readmeHtml({appName, date, kinds, missing, files: files.length})});
  if (files.length) out.push({name: '첨부 목록.html', data: attachmentsHtml(files)});
  for (const kind of kinds) {
    out.push(...noteFiles(kind, ctx));
    const parts = kind.tables.filter(t => t.rows.length && t !== notesTable(kind)).map(t => { const body = t.rows.map(r => rowHtml(r, ctx)).join(''); return body ? `<h2>${esc(t.label)} <small>${count(t.rows.length)}건</small></h2>${body}` : ''; }).join('');
    if (parts) out.push({name: `기록/${safeName(kind.key === NOTE_KEY ? '노트 폴더 · 보드 · 댓글' : kind.label)}.html`, data: page(kind.label, `<h1>${esc(kind.key === NOTE_KEY ? '노트 폴더 · 보드 · 댓글' : kind.label)}</h1>${parts}`)});
    for (const t of kind.tables) if (t.rows.length) {
      const base = safeName(`${kind.label} - ${t.label}`);
      out.push({name: `표/${base}.csv`, data: toCsv(t.rows)}, {name: `원본 자료/${base}.json`, data: JSON.stringify(t.rows, null, 1)});
    }
  }
  return out;
}
export const zipFileName = (appName, date, missing = []) => `${safeName(appName)} 기록 ${date}${missing.length ? ' (일부)' : ''}.zip`;
/** 끝난 뒤 화면 한 줄. */
export function resultText({total, missing, files}) {
  const left = files ? ` 붙인 파일 ${count(files)}개는 목록만 담았어요.` : '';
  return missing.length ? `일부만 받았어요. ${missing.length}가지를 읽지 못했어요: ${missing.map(m => `${m.kind} › ${m.table}`).join(', ')}` : `기록 ${count(total)}건을 모두 받았어요.${left}`;
}
