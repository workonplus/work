// AI-서버연동 S7-c: 원장 목록·검색 화면(app/ledger-browse.js)의 순수 함수. 설계: docs/design/ledger-web2.md 8·15절.
// 검색 RPC(app_ledger_search, 20261021082000)에 보낼 인자 만들기, 날짜·고정 목록 표시, 상세 칸 정리만 한다(DOM·네트워크 없음).
import {word, APP_NAME} from './brand/brand.mjs';
export const KIND_LABEL = Object.freeze({ event: '사건', change: '변화기록', decision: '결정', evidence: '근거', commitment: '약속' });
export const KINDS = Object.freeze(Object.keys(KIND_LABEL));
// 화면에 보이는 이름만 쉬운 말로(DB 값·필터 값·원장 안의 이름 KIND_LABEL은 그대로). 설명은 docs/design/ledger-web2.md 종류 정의를 짧게 줄인 것.
export const KIND_DISPLAY = Object.freeze({ event: '일어난 일', change: '바뀐 점', decision: '정한 것', evidence: '근거', commitment: '약속' });
export const KIND_HINT = Object.freeze({
  event: '추적할 일 하나(원장의 사건)', change: '일어난 일에 생긴 변화·진전(원장의 변화기록)',
  decision: '채택·기각·보류 등 정한 내용(원장의 결정)', evidence: '법령·통계·합의문 등 뒷받침 자료(원장의 근거)',
  commitment: '상대가 하기로 한 일, 후속확인일이 있음(원장의 약속)' });
export const VALIDITY_LABEL = Object.freeze({ current: '현재유효', fulfilled: '이행완료', superseded: '대체', retired: '폐기', needs_check: '확인필요' });
// 화면 글자만 쉬운 말로(값 S0~S2는 그대로, 설계 8.3절).
export const SENSITIVITY_LABEL = Object.freeze({ S0: '공개 가능', S1: '내부', S2: word('교섭·전략') });
export const IMPORTANCE_LABEL = Object.freeze({ very_high: '매우높음', high: '높음', normal: '보통', low: '낮음' });
export const EVENT_STATUS_LABEL = Object.freeze({ tracking: '추적중', watching: '관찰', closed: '종료', on_hold: '보류' });
export const DECISION_TYPE_LABEL = Object.freeze({ adopted: '채택', rejected: '기각', on_hold: '보류', changed: '변경' });
export const EVIDENCE_TYPE_LABEL = Object.freeze({ law: '법령', statistics: '통계', budget: '예산', agreement: '합의문', precedent: '판례·선례',
  gov_position: '정부 입장', counterpart_statement: '상대측 발언', field_fact: '현장 사실', argument: word('교섭 논거'), other: '기타' });
export const COMMITMENT_STATUS_LABEL = Object.freeze({ waiting: '대기', fulfilled: '이행', broken: '불이행', cancelled: '취소' });
export const CONFIDENCE_LABEL = Object.freeze({ high: '높음', medium: '중간', low: '낮음' });
export const VERIFICATION_LABEL = Object.freeze({ verified: '확인', partial: '부분확인', unverified: '미확인' });
export const DOC_TYPE_LABEL = Object.freeze({ meeting_material: '회의자료', minutes: '회의록', official_letter: '공문', news: '기사',
  statement: '성명·보도자료', law: '법령', gov_report: '정부·기관 보고서', bargaining: word('교섭자료'), call_transcript: '통화 전사',
  telegram: '텔레그램', email: '메일', ai_chat: 'AI 대화', internal_doc: '내부 문서', other: '기타' });
export const RELATION_LABEL = Object.freeze({ belongs_to: '소속', follow_up: '후속', supports: '뒷받침', contradicts: '반박', related: '관련',
  direct: '직접관련', joint: '공동사업', counterpart: '상대기관', reference: '참고', other: '기타' });
// 범위(L1): 기본은 업무만. 관심 정보는 따로 골라야 보인다.
export const SCOPE_CHOICES = Object.freeze([['work', '업무만'], ['all', '전체'], ['interest', '관심만']]);
export const PAGE = 50;
export const MAX_LIMIT = 200;
export const QUERY_MAX = 200;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const isDay = v => typeof v === 'string' && DAY.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'))
  && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;

export function freshFilters() {
  return { q: '', kinds: [], from: '', to: '', organization: '', topic: '', scope: 'work', inactive: false };
}

// 화면 칸 → 검사한 RPC 인자. 잘못된 칸은 {error}로 돌려주고 RPC를 부르지 않는다(DB도 22023으로 한 번 더 막음).
export function searchArgs(filters, limit = PAGE) {
  const f = { ...freshFilters(), ...(filters || {}) };
  const q = String(f.q ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim();
  if ([...q].length > QUERY_MAX) return { error: `검색어는 ${QUERY_MAX}자까지 쓸 수 있습니다.` };
  const kinds = [...new Set((f.kinds || []).filter(k => KINDS.includes(k)))];
  if (f.from && !isDay(f.from)) return { error: '시작 날짜를 확인하세요.' };
  if (f.to && !isDay(f.to)) return { error: '끝 날짜를 확인하세요.' };
  if (f.from && f.to && f.to < f.from) return { error: '끝 날짜가 시작 날짜보다 앞입니다.' };
  const organization = UUID.test(String(f.organization || '')) ? f.organization : null;
  const topic = UUID.test(String(f.topic || '')) ? f.topic : null;
  const scope = f.scope === 'all' ? null : f.scope === 'interest' ? 'interest' : 'work';
  const n = Math.min(MAX_LIMIT, Math.max(1, Number.isSafeInteger(limit) ? limit : PAGE));
  return {
    args: {
      p_query: q, p_kinds: kinds.length && kinds.length < KINDS.length ? kinds : null,
      p_organization_id: organization, p_topic_id: topic, p_date_from: f.from || null, p_date_to: f.to || null,
      p_scope: scope, p_include_inactive: f.inactive === true, p_limit: n
    }
  };
}

// 기준일 표시: 정밀도에 맞춰(일·월·연·기간·모름). 원래 표기(date_note)가 있으면 함께.
export function dateLabel(row) {
  const s = row?.date_start, e = row?.date_end, p = row?.date_precision;
  let text = '';
  if (p === 'day' && isDay(s)) text = s;
  else if (p === 'month' && isDay(s)) text = s.slice(0, 7);
  else if (p === 'year' && isDay(s)) text = s.slice(0, 4);
  else if (p === 'range' && isDay(s) && isDay(e)) text = `${s} ~ ${e}`;
  const note = typeof row?.date_note === 'string' ? row.date_note.trim() : '';
  if (!text) return note || '날짜 모름';
  return note && note !== text ? `${text} (${note})` : text;
}

const seoulToday = (now = new Date()) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
// 기한 지남은 저장하지 않고 볼 때 계산한다(3.1절): 대기 중인 약속의 후속확인일이 오늘보다 앞.
export function overdue(record, now = new Date()) {
  return record?.kind === 'commitment' && record.commitment_status === 'waiting' && isDay(record.follow_up_on) && record.follow_up_on < seoulToday(now);
}

// 검색 결과 행: 모양이 맞는 행만 보여 준다(DB 응답도 믿지 않음).
export function validResult(row) {
  return !!row && typeof row === 'object' && UUID.test(String(row.id)) && typeof row.ledger_id === 'string' && KINDS.includes(row.kind)
    && typeof row.title === 'string' && row.title.trim() !== '';
}

// 상세의 칸 목록 [이름, 값]. 비어 있는 칸은 뺀다. 종류별 칸은 그 종류에서만.
export function detailFields(r, { topicName = '', supersededBy = '' } = {}) {
  if (!r) return [];
  const label = (map, v) => (v == null || v === '' ? '' : map[v] || String(v));
  const rows = [
    ['ID', r.ledger_id], ['종류', KIND_DISPLAY[r.kind] || r.kind], ['기준일', dateLabel(r)],
    ['범위', r.scope === 'interest' ? '관심' : '업무'], ['업무주제', topicName],
    ['민감도', label(SENSITIVITY_LABEL, r.sensitivity)], ['중요도', label(IMPORTANCE_LABEL, r.importance)],
    ['유효상태', label(VALIDITY_LABEL, r.validity)], ['신뢰도', label(CONFIDENCE_LABEL, r.confidence)],
    ['확인상태', label(VERIFICATION_LABEL, r.verification)]
  ];
  if (r.kind === 'event') rows.push(['사건 상태', label(EVENT_STATUS_LABEL, r.event_status)]);
  if (r.kind === 'decision') rows.push(['결정유형', label(DECISION_TYPE_LABEL, r.decision_type)], ['결정이유', r.decision_reason || '']);
  if (r.kind === 'evidence') rows.push(['근거 유형', label(EVIDENCE_TYPE_LABEL, r.evidence_type)]);
  if (r.kind === 'commitment') rows.push(['상대측', r.counterparty || ''], ['이행상태', label(COMMITMENT_STATUS_LABEL, r.commitment_status)],
    ['후속확인일', isDay(r.follow_up_on) ? r.follow_up_on + (overdue(r) ? ' (기한 지남)' : '') : '']);
  if (supersededBy || r.supersede_reason) rows.push(['대체기록', supersededBy], ['대체사유', r.supersede_reason || '']);
  rows.push(['비고', r.note || '']);
  return rows.filter(([, v]) => v != null && String(v).trim() !== '');
}

// 출처 위치가 웹 주소면 연결로, 아니면 글자로. Drive 파일 ID는 Drive 보기 주소로만 만든다.
export function sourceHref(source) {
  const loc = typeof source?.location === 'string' ? source.location.trim() : '';
  if (/^https:\/\/[^\s<>"']+$/i.test(loc)) return loc;
  if (typeof source?.drive_file_id === 'string' && /^[A-Za-z0-9_-]{10,200}$/.test(source.drive_file_id)) {
    return `https://drive.google.com/file/d/${source.drive_file_id}/view`;
  }
  return '';
}

// 연결 행 → 표시용. dir: 'out'(이 기록 → 대상) / 'in'(다른 기록 → 이 기록).
export function linkLabel(link, names, dir) {
  const rel = RELATION_LABEL[link?.relation] || link?.relation || '';
  if (dir === 'in') {
    const r = names.records.get(link.record_id);
    return { relation: rel, kind: 'record', ledgerId: r?.ledger_id || '', title: r?.title || '(읽을 수 없는 기록)', dir };
  }
  if (link.target_record_id) {
    const r = names.records.get(link.target_record_id);
    return { relation: rel, kind: 'record', ledgerId: r?.ledger_id || '', title: r?.title || '(읽을 수 없는 기록)', dir };
  }
  if (link.target_organization_id) {
    const o = names.organizations.get(link.target_organization_id);
    return { relation: rel, kind: 'organization', ledgerId: o?.ledger_id || '', title: o?.name || word('(읽을 수 없는 조직)'), dir };
  }
  if (link.target_project_id) return { relation: rel, kind: 'project', ledgerId: '', title: names.projects.get(link.target_project_id) || word`(${APP_NAME} 사업영역)`, dir };
  if (link.target_meeting_id) return { relation: rel, kind: 'meeting', ledgerId: '', title: names.meetings.get(link.target_meeting_id) || word`(${APP_NAME} 사업 보고)`, dir };
  return { relation: rel, kind: 'other', ledgerId: '', title: '', dir };
}

// ---------- 목록 표시(화면 전용 순수 함수) ----------
const thisYear = (now = new Date()) => seoulToday(now).slice(0, 4);
// 'YYYY-MM-DD' → 올해면 'MM.DD', 아니면 'YY.MM.DD'.
export function shortDay(day, now = new Date()) {
  if (!isDay(day)) return '';
  const [y, m, d] = day.split('-');
  return y === thisYear(now) ? `${m}.${d}` : `${y.slice(2)}.${m}.${d}`;
}
// 목록 줄의 짧은 날짜. 정밀도: 일 → 10.21 / 월 → 2026.09 / 연 → 2026 / 기간 → 10.01~10.22 / 모름 → 빈칸. 전체 표기는 dateLabel(툴팁·상세).
export function shortDate(row, now = new Date()) {
  const s = row?.date_start, e = row?.date_end, p = row?.date_precision;
  if (p === 'day' && isDay(s)) return shortDay(s, now);
  if (p === 'month' && isDay(s)) return s.slice(0, 7).replace('-', '.');
  if (p === 'year' && isDay(s)) return s.slice(0, 4);
  if (p === 'range' && isDay(s) && isDay(e)) return `${shortDay(s, now)}~${shortDay(e, now)}`;
  return '';
}
export function periodLabel(from, to, now = new Date()) {
  if (!from && !to) return '';
  return `${from ? shortDay(from, now) : ''}~${to ? shortDay(to, now) : ''}`;
}

// 가져온 글에 남은 기계식 표기 '(계속추적=아니오, 상태=종료)'를 글에서 빼고 상태만 따로 돌려준다.
const MACHINE_NOTE = /\s*[(（]\s*계속\s*추적\s*[=:：]\s*[^,，)）]*[,，]\s*상태\s*[=:：]\s*([^)）]*?)\s*[)）]/g;
export function splitMachineNote(text) {
  let status = '';
  const clean = String(text ?? '').replace(MACHINE_NOTE, (_, st) => { status ||= st.trim(); return ''; }).trim();
  return { text: clean, status };
}
const norm = v => String(v ?? '').normalize('NFC').replace(/\s+/g, ' ').replace(/[\s.。…·]+$/u, '').trim();
// 요지가 제목과 같은 문장이면 요지 줄을 만들지 않는다.
export function sameSentence(a, b) { const x = norm(a); return x !== '' && x === norm(b); }

// 목록 한 줄의 표시값. 제목·요지는 기계식 표기를 뺀 글, 요지는 제목과 같으면 빈 글.
export function rowView(row, now = new Date()) {
  const t = splitMachineNote(row?.title), s = splitMachineNote(row?.summary);
  const title = t.text || String(row?.title ?? '').trim();
  const summary = sameSentence(s.text, title) ? '' : s.text;
  return { title, summary, status: s.status || t.status, date: shortDate(row, now), dateFull: dateLabel(row) };
}

// 걸려 있는 조건 → 칩 목록 [{key, label}]. key는 clearCondition에 그대로 쓴다.
export function activeConditions(filters, { organizations = [], topics = [] } = {}, now = new Date()) {
  const f = { ...freshFilters(), ...(filters || {}) };
  const out = [];
  for (const k of KINDS) if (f.kinds.includes(k)) out.push({ key: `kind:${k}`, label: KIND_DISPLAY[k] });
  const period = periodLabel(f.from, f.to, now);
  if (period) out.push({ key: 'period', label: period });
  const org = organizations.find(o => o.id === f.organization);
  if (f.organization) out.push({ key: 'organization', label: org?.name || word('조직') });
  const topic = topics.find(o => o.id === f.topic);
  if (f.topic) out.push({ key: 'topic', label: topic?.name || '주제' });
  if (f.scope !== 'work') out.push({ key: 'scope', label: (SCOPE_CHOICES.find(([v]) => v === f.scope) || [])[1] || '범위' });
  if (f.inactive) out.push({ key: 'inactive', label: '지난 기록 포함' });
  return out;
}
export function clearCondition(filters, key) {
  const f = { ...freshFilters(), ...(filters || {}) };
  if (key.startsWith('kind:')) f.kinds = f.kinds.filter(k => k !== key.slice(5));
  else if (key === 'period') { f.from = ''; f.to = ''; }
  else if (key === 'organization') f.organization = '';
  else if (key === 'topic') f.topic = '';
  else if (key === 'scope') f.scope = 'work';
  else if (key === 'inactive') f.inactive = false;
  return f;
}
export const countLabel = (n, limit) => (n >= limit ? `최근 ${limit}건` : `${n}건`);

// ---------- LEDGER-자동기록 3단계(설계 docs/design/ledger-auto-record.md 3.3·8.1·9.2절) ----------
// 출처 위치 web2:<종류>:<id> → {kind, id}. 종류는 자동 기록 재료 여섯 + 업무 통화(call, docs/design/ledger-sources.md 6.3). 개인본·캘린더는 해당 화면 PR에서 더한다.
export const WEB2_SOURCE_KINDS = Object.freeze(['basket', 'note', 'work', 'meeting', 'org_update', 'project_update', 'call']);
export const WEB2_SOURCE_NAME = Object.freeze({ basket: '잊지 말기', note: '노트', work: '업무일지 한 줄', meeting: word('사업 보고'), org_update: word('담당조직 기록'), project_update: word('사업영역 기록'), call: '통화' });
export function web2Source(location) {
  const m = /^web2:([a-z_]+):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(String(location ?? '').trim());
  if (!m || !WEB2_SOURCE_KINDS.includes(m[1])) return null;
  return { kind: m[1], id: m[2].toLowerCase() };
}
// 원문을 여는 곳(전체 검색의 openTarget과 같은 모양: 각 화면의 기존 여는 함수). 원문 행이 없으면 null(지워졌거나 보관됨).
export function web2OpenTarget(src, row) {
  if (!src || !row) return null;
  if (src.kind === 'basket') return row.archived_at ? null : { view: 'basket', note: 'memo', id: src.id };
  if (src.kind === 'note') return row.archived_at ? null : { view: 'basket', note: 'doc', id: src.id };
  if (src.kind === 'work') return isDay(row.journal_day) ? { view: 'journal', day: row.journal_day } : null;
  if (src.kind === 'meeting') return { view: 'meetings', id: src.id };
  if (src.kind === 'org_update') return UUID.test(String(row.organization_id || '')) ? { view: 'team', id: String(row.organization_id) } : null;
  if (src.kind === 'project_update') return UUID.test(String(row.project_id || '')) ? { view: 'projects', id: String(row.project_id) } : null;
  // 통화: 사용자가 통화 메뉴에서 지웠으면(hidden_at) 원문이 지워진 것으로 본다(설계 6.3).
  if (src.kind === 'call') return row.hidden_at ? null : { view: 'calls', id: src.id };
  return null;
}
// 근거 줄 글: "업데이트 · 10/22", "사업 보고 · 가 지부 3차 · 10/21".
export function web2SourceLabel(src, source) {
  const name = WEB2_SOURCE_NAME[src?.kind] || `${APP_NAME}에 쓴 기록`;
  const m = /\(([^()]{1,80})\)\s*$/.exec(String(source?.title ?? ''));
  const date = isDay(source?.source_date) ? `${Number(source.source_date.slice(5, 7))}/${Number(source.source_date.slice(8, 10))}` : '';
  return [name, m ? m[1].trim() : '', date].filter(Boolean).join(' · ');
}

// 변경 기록(app_ledger_record_changes) 행 → 기록별 {auto, runId, notes}. 모양이 틀린 행은 버린다(DB 응답도 믿지 않음).
const ACTIONS = ['created', 'source_added', 'needs_check', 'replaced', 'retired'];
export function changeInfo(rows) {
  const out = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !UUID.test(String(r.record_id)) || !ACTIONS.includes(r.action) || !['auto', 'correction'].includes(r.route)) continue;
    const id = String(r.record_id);
    const it = out.get(id) || { auto: false, manual: false, runId: null, notes: [] };
    if (r.action === 'created' && r.route === 'auto') { it.auto = true; if (UUID.test(String(r.run_id || ''))) it.runId = String(r.run_id); }
    // 사용자가 직접 넣거나 고쳐서 생긴 기록(수정 요청 route=correction이 만든 기록): "직접" 꼬리표.
    if (r.action === 'created' && r.route === 'correction') it.manual = true;
    const note = typeof r.note === 'string' ? r.note.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 300) : '';
    if (note) it.notes.push(note);
    out.set(id, it);
  }
  return out;
}
// 자동 기록 행의 첫 줄 글(변경 기록 note가 없을 때): "자동 기록".
export const AUTO_TAG = '자동';
export const MANUAL_TAG = '직접';

// [틀린 기록으로 표시]의 이유(사람이 고름). 수정 요청 함수 app_apply_ledger_fix의 retire로 보낸다(폐기, 지우지 않음).
export const RETIRE_REASONS = Object.freeze([['wrong', '사실과 달라요'], ['duplicate', '같은 기록이 이미 있어요'], ['not_ledger', '원장에 둘 일이 아니에요']]);
export function retireRequest(ledgerId, reasonKey) {
  const reason = (RETIRE_REASONS.find(([k]) => k === reasonKey) || [])[1];
  if (!reason || !/^[A-Z]{2,6}-[0-9]{4,6}$/.test(String(ledgerId || ''))) return null;
  return { format: 'kptu-ledger-fix', version: 1, received_from: 'user', items: [{ target: ledgerId, do: 'retire', reason }] };
}
// DB 함수 거절 → 일상어(코드 글자는 화면에 쓰지 않음).
export function undoErrorText(e) {
  const m = String(e?.message || '');
  if (e?.status === 404 || /PGRST202|42883/.test(m)) return '되돌리기 준비 전이에요.';
  if (/UNDO_CHANGED/.test(m)) return '그 뒤에 수정한 기록이 있어 되돌리지 않았어요.';
  if (/UNDO_REFERENCED/.test(m)) return '다른 기록이 이 기록을 가리키고 있어 되돌리지 않았어요.';
  if (/UNDO_NOT_DONE|UNDO_NOT_APPLIED/.test(m)) return '이미 되돌렸어요.';
  if (/TARGET_INACTIVE/.test(m)) return '이미 대체됐거나 폐기된 기록이에요.';
  if (/NOT_OWNER|42501/.test(m) || e?.status === 401 || e?.status === 403) return '로그인한 소유자만 할 수 있어요.';
  return '저장하지 못했어요. 잠시 뒤 다시 시도해 주세요.';
}

// ---------- LEDGER-화면정리(사용자 요청 2026-10-24 07:17): 첫 화면 칸과 이야기(타임라인) ----------
// 검색·조건이 하나라도 걸렸으면 결과 목록, 아니면 첫 화면(안 지킨 약속·추적 중·조직/주제 칩·최근 자동 기록).
export function isSearching(filters) {
  const f = { ...freshFilters(), ...(filters || {}) };
  return !!(String(f.q || '').trim() || f.kinds.length || f.from || f.to || f.organization || f.topic || f.scope !== 'work' || f.inactive);
}
// 안 지킨 약속 읽기 경로: 원장 첫 화면(ledger-browse.js)과 모바일 홈 '놓친 약속'(home-fill.js)이 같은 조건을 쓴다.
// 조건은 overdue()와 같다: 대기 중인 약속 + 후속확인일이 오늘(서울)보다 앞.
export const LEDGER_ROW_COLS = 'id,ledger_id,kind,title,summary,date_start,date_end,date_precision,validity,sensitivity,counterparty,commitment_status,follow_up_on';
export const overdueRecordsPath = (workspaceId, today, limit = 30) =>
  `/rest/v1/app_ledger_records?workspace_id=eq.${encodeURIComponent(workspaceId)}&kind=eq.commitment&commitment_status=eq.waiting&validity=in.(current,needs_check)&follow_up_on=lt.${today}&select=${LEDGER_ROW_COLS},follow_up_basis&order=follow_up_on.asc&limit=${limit}`;
// HOME-급한것(요청 #4510·#4696) → 요청 4890번: 잊지 말기 안 '지난 약속' 묶음(forget-promise-model.mjs)이 위 overdueRecordsPath를 그대로 쓴다.
// ORG-주요인물: 아직 기다리는 약속 전부(놓친 약속과 같은 조건에서 확인일 조건만 뺌). 상대(counterparty)로 사람을 고른다.
export const waitingCommitmentsPath = (workspaceId, limit = MAX_LIMIT) =>
  `/rest/v1/app_ledger_records?workspace_id=eq.${encodeURIComponent(workspaceId)}&kind=eq.commitment&commitment_status=eq.waiting&validity=in.(current,needs_check)&select=${LEDGER_ROW_COLS}&order=follow_up_on.asc.nullslast&limit=${limit}`;
// UI-앱안알림 3단계(A5): 홈 요약 줄 '내일 약속 n'. 대기 중·유효한 약속 중 후속확인일(없으면 끝난 날)이 그날(서울 날짜 'YYYY-MM-DD')인 것. 수만 세므로 id만.
export const tomorrowCommitmentsPath = (workspaceId, day, limit = 50) =>
  `/rest/v1/app_ledger_records?workspace_id=eq.${encodeURIComponent(workspaceId)}&kind=eq.commitment&commitment_status=eq.waiting&validity=in.(current,needs_check)&or=(follow_up_on.eq.${day},and(follow_up_on.is.null,date_end.eq.${day}))&select=id&limit=${limit}`;
// 확인일이 오늘(서울)보다 며칠 지났나. 지나지 않았거나 날짜가 아니면 0.
export function overdueDays(day, now = new Date()) {
  if (!isDay(day)) return 0;
  const diff = Math.round((Date.parse(seoulToday(now) + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) / 86400000);
  return diff > 0 ? diff : 0;
}
export const seoulDay = seoulToday;
// 안 지킨 약속 한 줄의 뒤쪽 글: "가 사측 · 확인일 10/30 · 5일 지남".
export function overdueLabel(r, now = new Date()) {
  const n = overdueDays(r?.follow_up_on, now);
  const d = isDay(r?.follow_up_on) ? `확인일 ${Number(r.follow_up_on.slice(5, 7))}/${Number(r.follow_up_on.slice(8, 10))}` : '';
  return [typeof r?.counterparty === 'string' ? r.counterparty.trim() : '', d, n ? `${n}일 지남` : ''].filter(Boolean).join(' · ');
}
// 이야기는 시간순(오래된 것 먼저), 날짜 없는 기록은 끝에. 같은 날은 고정 ID 순.
export function storySort(rows) {
  const key = r => (isDay(r?.date_start) ? r.date_start : '9999-99-99');
  return [...(Array.isArray(rows) ? rows : [])].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : String(a.ledger_id).localeCompare(String(b.ledger_id))));
}
// 칩: [{id, name, count}] 많은 순, 같으면 이름 순. ids는 기록마다 붙은 조직·주제 id 목록(중복 가능).
export function chipList(ids, names) {
  const count = new Map();
  for (const id of ids) if (UUID.test(String(id || ''))) count.set(String(id), (count.get(String(id)) || 0) + 1);
  return [...count].map(([id, n]) => ({ id, name: names.get(id) || '', count: n })).filter(c => c.name)
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'));
}

// LEDGER-첫화면정리: 원장 모든 목록의 첫 보임 건수(5~8건 중 6). 칩 두 줄은 앱 공용 칩 줄 부품(chip-rows.js·chip-rows-model.mjs, UI-칩줄두줄).
export const LIST_FIRST = 6;
// 목록 하나를 처음엔 LIST_FIRST건만. 펼쳤거나 펼친 기록(openId)이 숨는 쪽에 있으면 전부.
// fromEnd=true는 시간순(오래된 것 먼저) 타임라인용: 가장 최근 쪽 LIST_FIRST건을 남기고 앞(오래된 쪽)을 접는다.
// 반환 {shown, hidden}: hidden은 접힌 건수.
export function capList(rows, { expanded = false, openId = null, fromEnd = false, first = LIST_FIRST } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  if (expanded || list.length <= first) return { shown: list, hidden: 0 };
  const cut = fromEnd ? list.slice(0, list.length - first) : list.slice(first);
  if (openId && cut.some(r => r?.id === openId)) return { shown: list, hidden: 0 };
  return { shown: fromEnd ? list.slice(list.length - first) : list.slice(0, first), hidden: cut.length };
}
// ---------- 원문 단위로 틀림 처리(설계 2.4 · 6.5): 통화 지우기 확인의 [원장에서도 틀림으로] ----------
// FEAT-1029묶음 ⑥ 결정 변경 이력(설계 docs/design/feature-bundle-1029.md 6절, 사용자 결정 10/29): 상세 맨 아래 접힌 '이전 결정 n ▸'.
// 원장 고치기(app_apply_ledger_fix replace)가 남긴 '대체됨' 기록(validity=superseded, superseded_by=새 기록)을 거꾸로 따라간다.
// 6-① 결정이 아닌 기록(약속·일어난 일 등)도 같은 방식으로 '이전 기록 n'. 6-② 같은 주제의 다른 결정은 섞지 않고 따로 한 줄.
export const HISTORY_COLS = 'id,ledger_id,kind,title,summary,date_start,created_at,supersede_reason,validity,superseded_by';
export const HISTORY_STEPS = 10, HISTORY_MAX = 30;
// 한 단계 읽기 경로: 이 기록들을 대체된 쪽에서 가리키는 옛 기록(대체됨만, 합치기 폐기는 넣지 않음).
export const historyPath = (workspaceId, ids) => `/rest/v1/app_ledger_records?workspace_id=eq.${encodeURIComponent(workspaceId)}&validity=eq.superseded&superseded_by=in.(${ids.map(encodeURIComponent).join(',')})&select=${HISTORY_COLS}&order=created_at.asc,id.asc&limit=${HISTORY_MAX}`;
const kstDayOf = value => {
  if (isDay(value)) return String(value).slice(0, 10);
  const t = Date.parse(String(value ?? ''));
  return Number.isFinite(t) ? new Date(t + 9 * 3600000).toISOString().slice(0, 10) : '';
};
// '9.03' 꼴(올해가 아니면 '25.9.03'). 시안과 같다.
export function historyDay(value, now = new Date()) {
  const d = kstDayOf(value); if (!d) return '';
  const year = kstDayOf(now.toISOString()).slice(0, 4);
  return `${d.slice(0, 4) === year ? '' : d.slice(2, 4) + '.'}${Number(d.slice(5, 7))}.${d.slice(8, 10)}`;
}
// 지금 기록 + 거꾸로 읽은 옛 기록 → 오래된 것부터 한 줄씩 [{id, day, title, reason, now}]. 옛 기록이 없으면 [].
// 날짜는 기록의 날(date_start), 없으면 만든 날. 한 기록을 대체한 옛 기록이 둘 이상이면(갈래) 날짜순으로 한 줄에 편다.
// reason = 이 줄이 바로 앞 기록(들)을 대체한 사유(옛 기록에 남은 supersede_reason).
export function historyLines(current, olders, now = new Date()) {
  const seen = new Set([current?.id]);
  const old = (olders || []).filter(r => r?.id && !seen.has(r.id) && (seen.add(r.id), true)).slice(0, HISTORY_MAX);
  if (!current?.id || !old.length) return [];
  const all = [...old, current];
  const at = r => kstDayOf(r.date_start) || kstDayOf(r.created_at);
  const reasonOf = id => [...new Set(all.filter(r => r.superseded_by === id && typeof r.supersede_reason === 'string' && r.supersede_reason.trim()).map(r => r.supersede_reason.trim()))].join(' · ');
  return all.map(r => ({id:r.id, day:historyDay(r.date_start || r.created_at, now), sort:at(r), created:String(r.created_at || ''), title:rowView(r, now).title || r.ledger_id || '(제목 없음)', reason:reasonOf(r.id), now:r.id === current.id}))
    .sort((a, b) => (a.now ? 1 : 0) - (b.now ? 1 : 0) || a.sort.localeCompare(b.sort) || a.created.localeCompare(b.created) || String(a.id).localeCompare(String(b.id)))
    .map(({sort, created, ...line}) => line);
}
export const historyLabel = (kind, n) => `${kind === 'decision' ? '이전 결정' : '이전 기록'} ${n}`;
// 같은 주제 결정 수: 이야기 화면(openStory topic)과 같은 검색 조건이라 누르면 같은 수가 보인다.
export const topicDecisionArgs = topicId => ({p_query: '', p_kinds: ['decision'], p_organization_id: null, p_topic_id: topicId, p_date_from: null, p_date_to: null, p_scope: null, p_include_inactive: false, p_limit: MAX_LIMIT});
