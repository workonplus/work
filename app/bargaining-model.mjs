// BARGAIN(요청 4399번): 교섭 건 계산의 유일한 정의(DOM·네트워크 없음). docs/design/bargaining-cases.md 3절.
// 화면(조직 상세 '교섭' 칸·한 건 창)·뒤 단계(만료 표시·보고 표·Claude 읽기 도구)가 모두 이 모듈 하나로 계산한다.
// 값 목록은 DB 검사(supabase/migrations/20261214100000_bargaining_cases.sql)와 같아야 한다 — tests/bargaining-model.test.mjs가 대조한다.

import {daySpan} from './business-area-model.mjs'; // LOOK-다섯가지 ②: 기간 적는 법 하나
import {orgKind} from './org-name-match.mjs';

// AGREEMENT ①(20261226170000): '별도 합의'(교섭 없이 맺은 합의서가 놓일 자리)를 더했다 — DB 구분 검사와 같은 값.
export const KINDS = Object.freeze([['wage', '임협'], ['collective', '단협'], ['supplement', '보충협약'], ['subcontract', '원하청'], ['separate', '별도 합의']]);
export const KIND_TITLE = Object.freeze({wage: '임금교섭', collective: '단체교섭', supplement: '보충교섭', subcontract: '원하청교섭', separate: '별도 합의'});
export const STATUSES = Object.freeze([['preparing', '준비중'], ['bargaining', '교섭진행중'], ['tentative', '잠정합의'], ['concluded', '체결']]);
export const METHODS = Object.freeze([['assembly', '총회'], ['electronic', '전자투표'], ['delegates', '대의원대회']]);
export const RESULTS = Object.freeze([['passed', '가결'], ['failed', '부결']]);
export const MANDATE_KINDS = Object.freeze([['negotiate', '교섭권 위임장'], ['conclude', '체결권 위임장']]);
// 위임장은 지부 조직만 쓴다(2026-12-18 사용자 요청: 노조 본조는 해당 없음). 'union'만 칸을 빼고, 종류를 모르면 지금처럼 둔다. 이미 저장된 자료는 지우지 않는다(안 보일 뿐).
export const needsMandate = orgName => orgKind(orgName) !== 'union';
export const MANDATE_FILE_KINDS = Object.freeze(['negotiate_mandate', 'conclude_mandate']);
export const fileKindsFor = orgName => needsMandate(orgName) ? FILE_KINDS : FILE_KINDS.filter(([k]) => !MANDATE_FILE_KINDS.includes(k));
export const visibleFiles = (files, orgName) => needsMandate(orgName) ? (files ?? []) : (files ?? []).filter(f => !MANDATE_FILE_KINDS.includes(f.file_kind));
export const SCOPES = Object.freeze([['wage_only', '임협만'], ['wage_collective', '임단협'], ['other', '기타']]);
// 파일 종류 7개(③ PR 화면에서 씀). 셋째 칸은 이름표 아래 작은 회색 줄.
export const FILE_KINDS = Object.freeze([
  ['demand', '요구안', ''], ['negotiate_mandate', '교섭권 위임장', ''], ['tentative', '잠정합의안', ''], ['ratify_result', '인준투표 결과', '공고문'],
  ['explainer', '잠정합의 해설서', '있을 때만'], ['conclude_mandate', '체결권 위임장', ''], ['agreement', '합의서', '체결본·부속·부대']]);
// 날짜 6개(교섭 순서). 셋째 칸은 이름표 아래 작은 회색 줄.
export const DATE_FIELDS = Object.freeze([
  ['demand_sent_on', '요구안 전달', ''], ['first_session_on', '1차 본교섭', '상견례'], ['broke_off_on', '결렬', ''],
  ['strike_right_on', '쟁의권 확보', ''], ['tentative_on', '잠정합의', ''], ['signed_on', '조인', '']]);
export const SUMMARY_FIELDS = Object.freeze([['demand_summary', '요구안'], ['employer_summary', '사측입장'], ['agreed_summary', '합의안']]);
export const TITLE_LIMIT = 60, COUNTERPART_LIMIT = 80, SUMMARY_LIMIT = 1000, SERIAL_LIMIT = 40, RECIPIENT_LIMIT = 80, SCOPE_NOTE_LIMIT = 100, ROUND_LIMIT = 20;

const label = (list, key) => (list.find(([k]) => k === key) || [])[1] || '';
export const kindName = key => label(KINDS, key);
export const statusName = key => label(STATUSES, key);
export const methodName = key => label(METHODS, key);
export const resultName = key => label(RESULTS, key);
export const isIsoDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) && !Number.isNaN(Date.parse(v + 'T00:00:00Z'));
const day = v => (isIsoDate(v) ? v : '');
// '2026-03-12' → '3.12'
export const shortDay = v => (isIsoDate(v) ? `${Number(v.slice(5, 7))}.${Number(v.slice(8, 10))}` : '');

// 새 교섭 건 기본 제목: '2026 임금교섭'(고칠 수 있음).
export const defaultTitle = (year, kind) => `${year} ${KIND_TITLE[kind] || KIND_TITLE.wage}`;

const num = v => (v === null || v === undefined || v === '' ? null : Number(v));
const pct = (a, b) => Math.round((a / b) * 1000) / 10;
// 찬성률: 찬성수 ÷ 투표수 × 100(소수 첫째 자리). 투표수가 없거나 0이면 null.
export function approvalRate(round) {
  const voted = num(round?.voted), yes = num(round?.yes);
  return voted && yes !== null && Number.isFinite(voted) && Number.isFinite(yes) ? pct(yes, voted) : null;
}
// 투표율: 투표수 ÷ 재적 × 100. 재적이 없거나 0이면 null.
export function turnout(round) {
  const eligible = num(round?.eligible), voted = num(round?.voted);
  return eligible && voted !== null && Number.isFinite(eligible) && Number.isFinite(voted) ? pct(voted, eligible) : null;
}
export const sortRounds = rounds => [...(rounds ?? [])].sort((a, b) => (Number(a.round) || 0) - (Number(b.round) || 0));
export const lastRound = rounds => sortRounds(rounds).at(-1) ?? null;
export const nextRoundNo = rounds => Math.min(ROUND_LIMIT, (Math.max(0, ...(rounds ?? []).map(r => Number(r.round) || 0)) + 1));
export const sortMandates = list => [...(list ?? [])].sort((a, b) => (Number(a.sort_order) || 0) - (Number(b.sort_order) || 0)
  || String(a.created_at ?? '').localeCompare(String(b.created_at ?? '')) || String(a.id).localeCompare(String(b.id)));

// 개시일(보고 표): 1차 본교섭일, 비면 요구안 전달일.
export const startDay = c => day(c?.first_session_on) || day(c?.demand_sent_on);
// 타결일(보고 표): 조인일, 비면 잠정합의일(잠정 표시).
export function settleDay(c) {
  if (day(c?.signed_on)) return {day: c.signed_on, tentative: false};
  if (day(c?.tentative_on)) return {day: c.tentative_on, tentative: true};
  return null;
}

// 날짜 앞뒤 어긋남: 있는 날짜끼리 교섭 순서(DATE_FIELDS)와 앞뒤가 바뀐 칸 이름들.
export function misorderedDates(c) {
  const have = DATE_FIELDS.map(([k]) => k).filter(k => day(c?.[k]));
  const bad = new Set();
  for (let i = 0; i < have.length; i++) for (let j = i + 1; j < have.length; j++) {
    if (c[have[j]] < c[have[i]]) { bad.add(have[i]); bad.add(have[j]); }
  }
  return bad;
}

// 경고 목록(화면 경고 줄·목록 '!'·Claude 읽기 도구가 같은 글을 쓴다). 저장하지 않는다.
//  ① 조인일 < 체결권 위임장 날짜(체결권 위임장 중 가장 이른 날짜와 비교)
//  ② 날짜 앞뒤 어긋남
//  ③ 인준투표 찬성수 > 투표수 같은 숫자 어긋남은 DB가 막으므로 여기서 보지 않는다.
export function warnings(c, mandates = []) {
  const out = [];
  const conclude = (mandates ?? []).filter(m => m.kind === 'conclude' && day(m.issued_on)).map(m => m.issued_on).sort();
  if (day(c?.signed_on) && conclude.length && c.signed_on < conclude[0]) {
    out.push({key: 'signed-before-mandate', text: `조인일(${shortDay(c.signed_on)})이 체결권 위임장 날짜(${shortDay(conclude[0])})보다 빨라요.`});
  }
  const bad = misorderedDates(c);
  if (bad.size) {
    const names = DATE_FIELDS.filter(([k]) => bad.has(k)).map(([, n]) => n);
    out.push({key: 'date-order', text: `날짜 순서가 어긋나요: ${names.join(' · ')}`});
  }
  return out;
}

// 목록 줄 정렬: 최신 연도부터, 같은 해는 만든 순서 뒤부터.
export const sortCases = list => [...(list ?? [])].sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0)
  || String(b.created_at ?? '').localeCompare(String(a.created_at ?? '')) || String(a.id).localeCompare(String(b.id)));

// 접힌 묶음 머리의 한 줄 요지.
export function basicGist(c) { return [c?.year, kindName(c?.kind), c?.counterpart || '상대 없음'].filter(Boolean).join(' · '); }
export function datesGist(c) {
  const have = DATE_FIELDS.filter(([k]) => day(c?.[k]));
  return have.length ? have.slice(-3).map(([k, n]) => `${n} ${shortDay(c[k])}`).join(' · ') : '없음';
}
export function roundsGist(rounds) {
  const last = lastRound(rounds);
  if (!last) return '없음';
  const rate = approvalRate(last), parts = [`${last.round}차`];
  if (rate !== null) parts.push(`찬성 ${rate}%`);
  if (last.result) parts.push(resultName(last.result));
  return parts.join(' · ');
}
export function mandatesGist(mandates) {
  return MANDATE_KINDS.map(([k, n]) => {
    const list = sortMandates((mandates ?? []).filter(m => m.kind === k));
    const name = n.replace(' 위임장', '');
    if (!list.length) return `${name} 없음`;
    const first = shortDay(list[0].issued_on) || '날짜 없음';
    return list.length > 1 ? `${name} ${first} 외 ${list.length - 1}` : `${name} ${first}`;
  }).join(' · ');
}
export function validGist(c) {
  if (!day(c?.valid_from) && !day(c?.valid_to)) return '없음';
  if (!day(c?.valid_from)) return `?~${c.valid_to.slice(0, 4)}.${shortDay(c.valid_to)}`;
  return day(c?.valid_to) ? daySpan(c.valid_from, c.valid_to) : `${shortDay(c.valid_from)}~?`;
}

// 칸 값 검사(서버 검사와 같은 한도). 문제 없으면 ''.
export function fieldProblem(field, value) {
  const text = value === null || value === undefined ? '' : String(value);
  if (field === 'title') { const t = text.trim(); if (!t) return '제목을 적어 주세요.'; if ([...t].length > TITLE_LIMIT) return `제목은 ${TITLE_LIMIT}자까지예요.`; return ''; }
  if (field === 'year') { const n = Number(text); return Number.isInteger(n) && n >= 2000 && n <= 2100 ? '' : '연도는 2000~2100이에요.'; }
  if (field === 'counterpart') return [...text].length > COUNTERPART_LIMIT ? `교섭 상대는 ${COUNTERPART_LIMIT}자까지예요.` : '';
  if (SUMMARY_FIELDS.some(([k]) => k === field)) return [...text].length > SUMMARY_LIMIT ? `요약은 ${SUMMARY_LIMIT}자까지예요.` : '';
  if (field === 'serial') return [...text].length > SERIAL_LIMIT ? `일련번호는 ${SERIAL_LIMIT}자까지예요.` : '';
  if (field === 'recipient') return [...text].length > RECIPIENT_LIMIT ? `받는 사람은 ${RECIPIENT_LIMIT}자까지예요.` : '';
  if (field === 'scope_note') return [...text].length > SCOPE_NOTE_LIMIT ? `기타 범위는 ${SCOPE_NOTE_LIMIT}자까지예요.` : '';
  return '';
}
// 유효기간·투표 기간: 시작 ≤ 끝(서버 검사와 같음).
export const periodProblem = (from, to) => (day(from) && day(to) && from > to ? '시작일이 끝보다 늦어요.' : '');
// 인준투표 숫자: 투표수 ≤ 재적, 찬성수 ≤ 투표수, 0 이상 정수(서버 검사와 같음).
export function countsProblem(r) {
  const e = num(r?.eligible), v = num(r?.voted), y = num(r?.yes);
  for (const x of [e, v, y]) if (x !== null && (!Number.isInteger(x) || x < 0)) return '숫자는 0 이상 정수예요.';
  if (v !== null && e !== null && v > e) return '투표수가 재적보다 많아요.';
  if (y !== null && v !== null && y > v) return '찬성수가 투표수보다 많아요.';
  return '';
}

// ───── 파일 칸(③ PR, 요청 4399번) ─────
export const fileKindName = key => label(FILE_KINDS, key);
export const FILE_LIMIT_PER_CASE = 200;
// 같은 종류 안 차례: 순서 값 → 붙인 때 → id.
export const sortFiles = sortMandates;
// 접힌 머리 요지: '3개 · 요구안, 합의서' | '없음'.
export function filesGist(files) {
  const list = files ?? [];
  if (!list.length) return '없음';
  const kinds = FILE_KINDS.filter(([k]) => list.some(f => f.file_kind === k)).map(([, n]) => n);
  return `${list.length}개 · ${kinds.join(', ')}`;
}
// 교섭 건 하위 폴더 이름(업무 자료 폴더 이름 규칙: 1~40자, 앞뒤 빈칸·제어 문자 없음). 제목이 비면 기본 제목.
export const FOLDER_NAME_LIMIT = 40;
export function caseFolderName(c) {
  const clean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ').replace(/\s+/g, ' ').trim();
  const base = clean(c?.title) || defaultTitle(c?.year ?? '', c?.kind);
  return clean([...base].slice(0, FOLDER_NAME_LIMIT).join('')) || '교섭';
}
// 이미 이 건에 붙은 자료인지(교섭 건 하나에 자료 하나는 한 종류 — DB unique(case_id, document_id)).
export const linkedDocIds = files => new Set((files ?? []).map(f => f.document_id));
// ───── 단협 만료 표시(④ PR, 요청 4399번 '단협 만료 6개월 안이면 조직 화면 표시', 설계 3절 경고 ②) ─────
// day('2026-08-31')에 n달 더하기(달 끝을 넘으면 그 달 마지막 날). 서울 날짜 글자끼리만 다룬다.
export function addMonths(dayText, n) {
  if (!isIsoDate(dayText)) return '';
  const y = Number(dayText.slice(0, 4)), m = Number(dayText.slice(5, 7)) - 1 + n, d = Number(dayText.slice(8, 10));
  const ty = y + Math.floor(m / 12), tm = ((m % 12) + 12) % 12, last = new Date(Date.UTC(ty, tm + 1, 0)).getUTCDate();
  return `${ty}-${String(tm + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
// 한 조직의 교섭 건들 → 단협 만료 표시 하나 | null.
//   대상: 구분 = 단협, 진행상황 = 체결, 휴지통 아님, 만료일 있음. 여럿이면 만료일이 가장 늦은 것 하나(새 단협이 체결되면 옛 만료 표시는 저절로 사라짐).
//   오늘 ≤ 만료일 ≤ 오늘 + 6개월 → {kind:'soon', day}, 만료일 < 오늘 → {kind:'expired', day}, 그보다 멀면 null.
export function expiryOf(cases, today) {
  if (!isIsoDate(today)) return null;
  const days = (cases ?? []).filter(c => c && c.kind === 'collective' && c.status === 'concluded' && !c.deleted_at && isIsoDate(c.valid_to)).map(c => c.valid_to).sort();
  const last = days.at(-1);
  if (!last) return null;
  if (last < today) return {kind: 'expired', day: last};
  return last <= addMonths(today, 6) ? {kind: 'soon', day: last} : null;
}
// 조직별로 묶어 계산(목록 줄 꼬리표). rows = [{organization_id, kind, status, valid_to, deleted_at}] → Map(조직 id → 표시).
export function expiriesByOrg(rows, today) {
  const by = new Map();
  for (const r of rows ?? []) { if (!r?.organization_id) continue; (by.get(r.organization_id) || by.set(r.organization_id, []).get(r.organization_id)).push(r); }
  const out = new Map();
  for (const [org, list] of by) { const e = expiryOf(list, today); if (e) out.set(org, e); }
  return out;
}
