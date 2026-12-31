// UI-업데이트안내(docs/design/update-notice-release-notes.md 9장, 2026-10-27 사용자 결정): "업데이트 기록"의 모양과 계산.
// - 작업 세션이 앱 화면이 바뀐 PR마다 app/release-notes/<날짜>-<시각>-<작업이름>.json 파일 1개를 더한다(PR끼리 충돌 없음).
//   {"date":"2026-10-28","changes":["바뀐 점 한 줄"],"checks":["확인할 것 한 줄"]}
//   선택 칸 "area": 업데이트 화면의 분류(update-news-areas.mjs의 id, 예: "note"). 없으면 글의 낱말로 정한다.
// - Pages 빌드(scripts/build-pages.mjs)가 그 파일들을 모아 버전명(날짜-그날 순번, 예: 10/28-2)을 붙여 배포물에만 app/release-notes.json을 만든다.
//   DB·Edge·Worker·기기 저장소는 쓰지 않는다. 앱(새 버전 알림·내 프로필 맨 아래 업데이트 기록)은 그 파일 하나만 읽는다.
// - 공개 배포물이라 누구나 읽을 수 있다: 일상어 한 줄씩, 업무 내용·이름·주소·키 모양은 넣지 않는다(아래 검사가 모양만 막는다).
// 이 파일은 DOM을 쓰지 않는 순수 함수만 둔다(빌드·검사·앱·단위 시험이 같이 쓴다).

export const NOTE_DIR = 'app/release-notes/';
export const OUTPUT_PATH = 'app/release-notes.json';
export const FILE_RE = /^app\/release-notes\/(\d{4})(\d{2})(\d{2})-([01]\d|2[0-3])([0-5]\d)-[a-z0-9][a-z0-9-]{0,59}\.json$/;
export const LINE_MAX = 100, CHANGES_MAX = 3, CHECKS_MAX = 3, PAGE_SIZE = 20;
const VERSION_RE = /^(1[0-2]|[1-9])\/(3[01]|[12]\d|[1-9])-[1-9]\d{0,2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const AREA_RE = /^[a-z]{2,12}$/; // 분류 칸의 모양만 본다. 이름표와 낱말 규칙은 update-news-areas.mjs 한 곳(이 파일은 첫 화면이 받으므로 규칙을 싣지 않는다)
export const NOTE_FILE_RE = /^\d{8}-\d{4}-[a-z0-9][a-z0-9-]{0,59}$/;

// 공개 파일에 들어가면 안 되는 모양(줄 단위). 뜻(업무 내용)은 기계가 못 가리므로 작성 규칙(AGENTS.md §10)에 맡긴다.
const FORBIDDEN = [
  [/[\p{Cc}\p{Cf}]/u, '제어 문자'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, '메일 주소 모양'],
  [/\b(?:https?|ftp):\/\/|\bwww\./i, '인터넷 주소'],
  [/[A-Za-z0-9_-]{32,}/, '긴 영문·숫자 덩어리(키 모양)'],
  [/\b(?:eyJ|sk-|ghp_|gho_|github_pat_|sb_|xox[abp]-)/, '키 머리'],
  [/\b\d{1,3}(?:\.\d{1,3}){3}\b/, 'IP 주소'],
  [/(?:^|\s)(?:\/home\/|\/Users\/|[A-Za-z]:\\)/, '파일 경로'],
  [/\b(?:bearer|authorization|password|passwd|token)\b/i, '인증 낱말'],
  [/[<>]/, '꺾쇠 기호'],
  [/\b(?:RLS|Edge Function|migration|supabase)/i, '개발 용어']
];

export function lineProblem(line) {
  if (typeof line !== 'string') return '글자가 아님';
  const text = line.trim();
  if (!text) return '빈 줄';
  if (text !== line) return '앞뒤 공백';
  if ([...text].length > LINE_MAX) return `${LINE_MAX}자 넘음`;
  for (const [re, why] of FORBIDDEN) if (re.test(text)) return why;
  return '';
}

/** 기록 파일 하나 검사. 돌려주는 값: {note:{date,changes,checks}|null, errors:[...]} */
export function checkNoteFile(path, text) {
  const errors = [], m = FILE_RE.exec(path);
  if (!m) return { note: null, errors: [`${path}: 파일 이름은 app/release-notes/YYYYMMDD-HHMM-작업이름.json (소문자 영문·숫자·-)`] };
  let data;
  try { data = JSON.parse(typeof text === 'string' ? text : Buffer.from(text).toString('utf8')); } catch { return { note: null, errors: [`${path}: JSON이 아님`] }; }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { note: null, errors: [`${path}: 객체가 아님`] };
  for (const key of Object.keys(data)) if (!['date', 'changes', 'checks', 'area'].includes(key)) errors.push(`${path}: 모르는 칸 ${key}`);
  const date = `${m[1]}-${m[2]}-${m[3]}`;
  if (data.date !== date) errors.push(`${path}: date는 파일 이름 날짜(${date})와 같아야 함`);
  if (data.area !== undefined && !(typeof data.area === 'string' && AREA_RE.test(data.area))) errors.push(`${path}: area는 분류 id(소문자 2~12자)`);
  const lines = (key, min, max) => {
    const list = data[key] ?? [];
    if (!Array.isArray(list) || list.length < min || list.length > max) { errors.push(`${path}: ${key}는 ${min}~${max}줄`); return []; }
    list.forEach((line, i) => { const why = lineProblem(line); if (why) errors.push(`${path}: ${key}[${i}] ${why}`); });
    return list;
  };
  const changes = lines('changes', 1, CHANGES_MAX), checks = lines('checks', 0, CHECKS_MAX);
  return errors.length ? { note: null, errors } : { note: { date, changes: [...changes], checks: [...checks], ...(data.area ? { area: data.area } : {}) }, errors };
}

/**
 * 기록 파일들([경로, 내용])을 모아 버전명을 붙인다. 파일 이름(날짜-시각) 순서가 곧 순번이다.
 * 맞지 않는 파일은 빼고 errors에 적는다(빌드는 그래도 진행, 검사·단위 시험이 막는다).
 * S68-46 UPDATE-소식자동: 기록마다 파일 이름(file, 확장자 뺀 것)도 붙인다. 순번(v)은 같은 날 기록이 늦게 merge되면 밀리므로,
 * 서버가 '새로 생긴 기록'을 자동으로 업데이트 소식으로 보낼 때는 이 파일 이름으로 가린다(app_release_notes_put → private.app_update_news_auto).
 * areaOf(changes, 적힌 area)를 넘기면 기록마다 분류(area)를 정해 붙인다(서버로 보내는 묶음만 — scripts/ops/release-notes-sync.mjs).
 * 돌려주는 값: {notes: 최신 먼저 [{v,file,date,changes,checks[,area]}], errors}
 */
export function collectNotes(entries, { areaOf } = {}) {
  const errors = [], ordered = [];
  for (const [path, text] of [...entries].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    const { note, errors: found } = checkNoteFile(path, text);
    errors.push(...found);
    if (note) ordered.push({ file: path.slice(NOTE_DIR.length, -'.json'.length), ...note });
  }
  const perDay = new Map(), notes = [];
  for (const note of ordered) {
    const n = (perDay.get(note.date) || 0) + 1; perDay.set(note.date, n);
    const [, mm, dd] = note.date.split('-');
    const { file, ...rest } = note;
    notes.push({ v: `${Number(mm)}/${Number(dd)}-${n}`, file, ...rest, ...(areaOf ? { area: areaOf(rest.changes, rest.area) } : {}) });
  }
  return { notes: notes.reverse(), errors };
}

export const isNoteFile = path => path.startsWith(NOTE_DIR) && path.endsWith('.json') && !path.slice(NOTE_DIR.length).includes('/');

/** 배포물 app/release-notes.json 내용(한 줄에 기록 하나). */
export function buildReleaseNotes(entries, options) {
  const { notes } = collectNotes(entries, options);
  const lines = notes.map(note => JSON.stringify(note));
  return `{"schema":1,"current":${JSON.stringify(notes[0]?.v ?? null)},"notes":[\n${lines.join(',\n')}\n]}\n`;
}

const okLines = (list, min, max) => Array.isArray(list) && list.length >= min && list.length <= max && list.every(line => !lineProblem(line));
/** 앱이 받은 JSON을 믿을 수 있는 모양으로. 맞지 않으면 null(앱은 지금 알림 그대로). 기록 하나가 틀리면 그것만 뺀다. */
export function parseReleaseNotes(value) {
  if (!value || typeof value !== 'object' || value.schema !== 1 || !Array.isArray(value.notes)) return null;
  const notes = value.notes.filter(n => n && typeof n === 'object' && typeof n.v === 'string' && VERSION_RE.test(n.v)
    && typeof n.date === 'string' && DATE_RE.test(n.date) && okLines(n.changes, 1, CHANGES_MAX) && okLines(n.checks ?? [], 0, CHECKS_MAX))
    .map(n => ({ v: n.v, ...(typeof n.file === 'string' && NOTE_FILE_RE.test(n.file) ? { file: n.file } : {}), date: n.date, changes: [...n.changes], checks: [...(n.checks ?? [])] }));
  const current = typeof value.current === 'string' && notes.some(n => n.v === value.current) ? value.current : notes[0]?.v ?? null;
  return { current, notes };
}

/**
 * 업데이트 소식 한 쪽(최신 먼저 [{id, lines, sent_at}])에서 이 화면이 열릴 때 알던 마지막 소식(known {id, sent_at}) 뒤로 생긴 것.
 * done: known까지(그 소식을 거뒀으면 그보다 먼저 보낸 것까지) 닿았나 — 아니면 다음 쪽도 봐야 한다. 글 모양이 틀린 소식은 세지 않는다.
 */
export function newsAfter(items, known) {
  const mark = Date.parse(known.sent_at), at = items.findIndex(item => item.id === known.id || Date.parse(item.sent_at) < mark);
  return { newer: (at < 0 ? items : items.slice(0, at)).filter(item => okLines(item.lines, 1, Infinity)), done: at >= 0 };
}

/** 새 버전 알림 한 줄. 새 소식을 모르면 지금 문구 그대로. */
export function noticeText(newer) {
  if (!newer || !newer.length) return '새 버전이 있어요';
  return newer.length === 1 ? `새 버전: ${newer[0].lines[0]}` : `새 버전 · 바뀐 것 ${newer.length}건`;
}

/** 목록의 날짜 표시(10/28). */
export const shortDate = date => { const [, mm, dd] = date.split('-'); return `${Number(mm)}/${Number(dd)}`; };

// UI-업데이트기록찾기(요청함 11/02): 업데이트 기록 화면 위 검색 칸. 화면 안에서만 거른다(서버·기기 저장 없음).
export const SEARCH_MAX_WORDS = 6;
/** 검색어를 낱말로(빈칸으로 나눔, 소문자, 6개까지). 빈 검색어면 []. */
export const searchWords = query => String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean).slice(0, SEARCH_MAX_WORDS);
/**
 * 낱말이 모두 들어 있는 줄만 남긴다. 버전명·날짜(10/28)로도 찾을 수 있다(그 기록의 줄은 모두 남음).
 * 돌려주는 값: 낱말이 없으면 null(전체 그대로), 있으면 최신 먼저 [{note, changes, checks}] — 맞는 줄이 하나도 없는 기록은 뺀다.
 */
export function searchNotes(notes, query) {
  const words = searchWords(query);
  if (!words.length) return null;
  const found = [];
  for (const note of notes || []) {
    const label = `${note.v} ${shortDate(note.date)}`.toLowerCase();
    const hit = line => { const text = line.toLowerCase(); return words.every(w => text.includes(w) || label.includes(w)); };
    const changes = note.changes.filter(hit), checks = note.checks.filter(hit);
    if (changes.length || checks.length) found.push({ note, changes, checks });
  }
  return found;
}
