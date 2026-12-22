// WEEKLY-세부내용표(docs/design/approved/weekly-tidy.md ⑦): 주간보고 '2. › 2) 세부 내용' = 손으로 하나씩 넣는 회의 결과 표 — 화면 없는 부분.
// - 자료: 그 주 주간보고 행(app_weekly_exec_requests, 주마다 1행)의 임시저장 칸 draft.hand.tables [{id, title, when, who, body, next, from?}] (순서 = 화면·파일 순서).
//   5. 주요 일정 손 줄(draft.hand.calendar)과 같은 자리·같은 쓰기(weekly-draft-store.js changeWeekDocs)라 DB 모양은 바뀌지 않는다(draft 안쪽 모양은 화면이 검사).
//   from = 불러온·넣은 회의(겹침 참조 'meeting:<id>'). 그 회의는 제안에서 빠진다.
// - 표 칸 = 회의 결과 상자 네 칸(요청 4949 사용자 결정 2026-12-22): 제목 · 일시/장소 · 참석자 · 회의 내용. 한글 파일에도 늘 이 이름을 쓴다
//   (팀 자료집의 다른 상자와 같은 이름 — 전에는 사람마다 양식 칸 이름을 따라 '회의제목·내용·차기일정' 다섯 칸으로 나와 한 사람만 달랐다).
//   '차기일정' 칸은 없앴다 — 차기 일정 글은 '회의 내용' 칸 끝에 한 줄('- 차기 회의 : …', 팀 자료집에서 가장 많이 쓰는 모양)로 넣는다.
//   옛 칸 이름(회의제목·내용·차기일정·*차기회의 등)은 읽을 때 같은 칸의 다른 이름으로 계속 알아본다(BOX_WORDS → boxProfile).
//   옛 임시저장의 next 칸은 읽을 때 '회의 내용' 끝 한 줄로 옮긴다(cleanTable — DB 모양은 그대로, 다음 저장 때 next 칸이 빠진다).
// - 제안: 이번 주 회의·활동(weekly 모델 meetings 줄 — 한 줄 기록·늘 빼는 종류는 이미 빠짐) 가운데 아직 표로 넣지 않고 빼지 않은 것. 답 저장은 지금 길(동작 기록 picks 칸 'details', take·drop·none).
// 브라우저 저장소에 아무것도 두지 않는다. 내용은 업무 글이라 로그에 쓰지 않는다.
import {nextPlanLines} from './business-area-model.mjs';
import {resultLines} from './biz-detail-model.mjs';

export const TABLES_MAX = 30;
export const FIELDS = Object.freeze([
  Object.freeze({key: 'title', label: '제목', also: ['회의제목'], max: 200, multi: false}),
  Object.freeze({key: 'when', label: '일시/장소', also: [], max: 200, multi: false}),
  Object.freeze({key: 'who', label: '참석자', also: ['참석'], max: 300, multi: true}),
  Object.freeze({key: 'body', label: '회의 내용', also: ['내용', '논의결과'], max: 6000, multi: true}),
]);
// 없앤 '차기일정' 칸의 옛 이름(옛 보고서·지난 확정본의 상자를 다시 읽을 때 상자 칸으로 알아보게).
export const OLD_NEXT_LABELS = Object.freeze(['차기일정', '*차기회의', '차기회의']);
// 상자 칸으로 알아볼 이름 전부(지금 이름 + 같은 칸의 다른 이름 + 없앤 칸의 옛 이름).
export const BOX_WORDS = Object.freeze([...new Set([...FIELDS.flatMap(f => [f.label, ...f.also]), ...OLD_NEXT_LABELS])]);
// 한글 파일 엔진 profile 에 상자 칸 이름(BOX_WORDS)을 더한다(앱이 쓰는 이름을 엔진이 상자로 알아보게 — 엔진 코드에는 양식 글자를 두지 않는다, ⑤-3a).
export const boxProfile = profile => (profile && Array.isArray(profile.boxLabels) && !BOX_WORDS.every(w => profile.boxLabels.includes(w))
  ? Object.freeze({...profile, boxLabels: Object.freeze([...new Set([...profile.boxLabels, ...BOX_WORDS])])}) : profile);
const ID = /^[A-Za-z0-9_-]{1,40}$/;
const REF = /^meeting:[A-Za-z0-9_-]{1,64}$/;
const one = s => String(s ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
const multi = s => String(s ?? '').replace(/\r\n?|[\u2028\u2029]/g, '\n').split('\n').map(one).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const cutTo = (text, n) => [...text].slice(0, n).join('').trim();
export const cleanField = (f, v) => cutTo(f.multi ? multi(v) : one(v), f.max);
// 차기 일정 줄들 → '회의 내용' 끝 한 줄. 줄 앞 '- '·'※'는 떼고 ' / '로 잇는다. 없으면 ''.
export const NEXT_PREFIX = '- 차기 회의 : ';
export function nextLine(text) {
  const parts = String(text ?? '').split(/\r\n?|\n/).map(l => one(l).replace(/^(?:[-·※*]\s*)+/, '').trim()).filter(Boolean);
  return parts.length ? `${NEXT_PREFIX}${parts.join(' / ')}` : '';
}
// 본문 끝에 차기 일정 한 줄(이미 같은 줄이 있으면 그대로).
export function withNextLine(body, next) {
  const line = nextLine(next), b = String(body ?? '');
  if (!line || b.split('\n').map(one).includes(line)) return b;
  return b.trim() ? `${b.replace(/\s+$/, '')}\n${line}` : line;
}

// 표 하나를 모양대로(모르는 칸은 버림). id가 틀리면 null. 빈 표도 남는다([+ 표 추가] 빈 표).
export function cleanTable(t) {
  if (!t || typeof t !== 'object' || Array.isArray(t) || typeof t.id !== 'string' || !ID.test(t.id)) return null;
  const out = {id: t.id};
  const src = typeof t.next === 'string' && t.next.trim() ? {...t, body: withNextLine(t.body, t.next)} : t; // 옛 next 칸 → 회의 내용 끝 한 줄
  for (const f of FIELDS) { const v = cleanField(f, src[f.key]); if (v) out[f.key] = v; }
  if (typeof t.from === 'string' && REF.test(t.from)) out.from = t.from;
  return out;
}
export function readTables(list) {
  const seen = new Set(), out = [];
  for (const t of Array.isArray(list) ? list : []) { const c = cleanTable(t); if (c && !seen.has(c.id) && out.length < TABLES_MAX) { seen.add(c.id); out.push(c); } }
  return out;
}
export const isBlank = t => FIELDS.every(f => !t?.[f.key]);
// 불러오기 전에 물을까: 제목·일시/장소 밖 칸(참석자·회의 내용)에 글이 있으면.
export const hasWritten = t => ['who', 'body'].some(k => !!t?.[k]);

// 더하기·바꾸기(순수). 넘치면 null.
export function withTable(list, table) {
  const rows = readTables(list), c = cleanTable(table);
  if (!c) return null;
  const at = rows.findIndex(r => r.id === c.id);
  if (at >= 0) { rows[at] = c; return rows; }
  if (rows.length >= TABLES_MAX) return null;
  return [...rows, c];
}
export const withoutTable = (list, id) => readTables(list).filter(r => r.id !== id);
export function movedTable(list, id, index) {
  const rows = readTables(list), from = rows.findIndex(r => r.id === id);
  if (from < 0) return rows;
  const [row] = rows.splice(from, 1);
  rows.splice(Math.max(0, Math.min(index, rows.length)), 0, row);
  return rows;
}
// 칸 하나 바꾸기(빈 글 = 그 칸 비움).
export const withField = (list, id, key, value) => {
  const rows = readTables(list), t = rows.find(r => r.id === id), f = FIELDS.find(x => x.key === key);
  if (!t || !f) return null;
  return withTable(rows, {...t, [key]: value});
};

// ---- 회의 → 표 칸 ----
const seoulParts = at => { const t = Date.parse(String(at ?? '')); if (!Number.isFinite(t)) return null; const d = new Date(t + 9 * 3600000); return {m: d.getUTCMonth() + 1, d: d.getUTCDate(), w: '일월화수목금토'[d.getUTCDay()], hh: d.getUTCHours(), mm: d.getUTCMinutes()}; };
// 일시/장소 칸: '11.25.(화) 14:00 / 장소'(시각 00:00이면 날짜만, 장소 없으면 '/ ' 없이).
export function whenText(at, place = '') {
  const p = seoulParts(at), where = one(place);
  const day = p ? `${p.m}.${p.d}.(${p.w})${p.hh || p.mm ? ` ${String(p.hh).padStart(2, '0')}:${String(p.mm).padStart(2, '0')}` : ''}` : '';
  return [day, where].filter(Boolean).join(' / ');
}
// 결과 본문 = 전사 글, 없으면 예전 회의결과(회의 화면과 같은 차례 — meeting-columns.js resultText, biz-detail-model.mjs resultText).
export const resultOf = m => (String(m?.transcript_text ?? '').trim() ? String(m.transcript_text) : String(m?.decisions ?? '').trim() ? String(m.decisions) : '');
export const hasResult = m => !!resultOf(m).trim();
// [넣기]: 제목·일시·장소만. [불러오기]: 회의 결과에서 모든 칸. nameOf(meeting) = 회의 이름(journal-data.js meetingName).
export function tableOf(m, {full = false, nameOf = x => String(x?.series_name || x?.title || '')} = {}) {
  const out = {title: one(nameOf(m)), when: whenText(m?.meeting_at, m?.location), ...(m?.id ? {from: `meeting:${String(m.id).toLowerCase()}`} : {})};
  if (!full) return out;
  return {...out, who: one(m?.attendees), body: withNextLine(resultLines(m).join('\n'), nextPlanLines(m?.next_plan).join('\n'))};
}

// ---- 제안 ----
// items: weekly 모델 meetings.items(손 줄·참조 없는 줄 뺌). tables: 지금 표. 표로 넣은 회의(from)는 빠진다.
export function suggestions(items, tables) {
  const used = new Set(readTables(tables).map(t => t.from).filter(Boolean));
  return (Array.isArray(items) ? items : []).filter(i => i && !i.hand && typeof i.ref === 'string' && REF.test(i.ref) && !used.has(i.ref));
}
// 요청 4726 '늘 빼는 회의 n': 늘 빼기 목록(rule)에 걸리거나 이번 주에 [빼기]한(dropped) 회의 가운데 아직 표로 넣지 않은 것. all = weekly 모델 meetings.all.
const usedRefs = tables => new Set(readTables(tables).map(t => t.from).filter(Boolean));
const listed = all => (Array.isArray(all) ? all : []).filter(i => i && typeof i.ref === 'string' && REF.test(i.ref));
export const skippedMeetings = (all, tables) => { const used = usedRefs(tables); return listed(all).filter(i => !used.has(i.ref) && !i.oneline && (i.rule || i.dropped)); };
// [+ 표 추가] › 사업 보고에서 선택: 그 주 사업 보고 모두. used = 이미 표로 넣은 것.
export const pickable = (all, tables) => { const used = usedRefs(tables); return listed(all).map(i => ({...i, used:used.has(i.ref)})); };
// 제안 줄 날짜 '11.18.'(그 주 안이라 요일·연도 없이 짧게).
export const dotDay = day => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(day ?? '')); return m ? `${Number(m[1])}.${Number(m[2])}.` : ''; };
export const meetingIdOf = ref => (REF.test(String(ref ?? '')) ? String(ref).slice(8) : '');

// ---- 한글 파일·[확정] 사진 ----
const lines = v => String(v ?? '').split('\n');
// 표마다 '(n) 제목' 소제목 + 회의 결과 상자(네 칸, 빈 칸도 칸은 둔다 — 다시 읽을 때 상자로 알아보게). 빈 표는 넣지 않는다.
// 칸 이름은 늘 FIELDS 이름(요청 4949 — 사람 양식의 옛 이름을 따르지 않는다).
export function fileDetails(tables) {
  return readTables(tables).filter(t => !isBlank(t)).map((t, i) => ({heading: `(${i + 1}) ${t.title ?? ''}`.trim(),
    box: FIELDS.map(f => ({label: f.label, lines: t[f.key] ? lines(t[f.key]) : []}))}));
}
export const SECTION = 'biz_detail';
// [확정] 사진 한 칸(section 'biz_detail' — 전에 사업 묶음 사진이 쓰던 칸 이름 그대로): 표 하나 = 한 행, 칸마다 한 줄 묶음.
export function snapshotRows(tables) {
  return readTables(tables).filter(t => !isBlank(t)).map(t => ({section: SECTION, ref_kind: 'table', ref_key: t.id, label: t.title ?? '',
    lines: FIELDS.filter(f => t[f.key]).map(f => ({ref_kind: 'field', ref_key: f.key, text: t[f.key]}))}));
}
// 복사 글(초안 복사): '(1) 제목' 다음 칸마다 '칸 이름: 글'.
export const copyLines = tables => readTables(tables).filter(t => !isBlank(t)).flatMap((t, i) => [`(${i + 1}) ${t.title ?? ''}`.trim(),
  ...FIELDS.filter(f => f.key !== 'title' && t[f.key]).flatMap(f => lines(t[f.key]).map((l, n) => (n ? `  ${l}` : `  ${f.label}: ${l}`)))]);
