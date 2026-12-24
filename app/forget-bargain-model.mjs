// FORGETWORK ③-b(요청 4411, 설계 docs/design/forget-work-repurpose.md 3절): 잊지 말기 '교섭 건에 넣을까요?' 묶음의 순수 계산(DOM·네트워크 없음).
// 줄 = 수집한 대화에서 찾은 교섭 날짜 후보 한 줄(app_bargaining_hints, 수집이 넣음). 교섭 건에는 [넣기]를 눌러야 들어간다(서버 함수가 빈 칸에만 넣음).
import {DATE_FIELDS} from './bargaining-model.mjs';

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const HINT_SELECT = 'id,case_id,field,value_day,basis,origin,status,created_at';
const FIELD = new Map(DATE_FIELDS.map(([key, name]) => [key, name]));
const clean = (v, max) => [...String(v ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('');
const md = key => `${Number(key.slice(5, 7))}/${Number(key.slice(8, 10))}`;

/** 서버 줄 + 교섭 건·조직 이름 → 믿을 수 있는 줄(모양이 다르거나 건을 못 찾은 줄은 뺀다). 새 것이 위. */
export function cleanHints(rows, cases = [], orgs = []) {
  const caseOf = new Map((Array.isArray(cases) ? cases : []).map(c => [c.id, c])), orgOf = new Map((Array.isArray(orgs) ? orgs : []).map(o => [o.id, o.name]));
  return (Array.isArray(rows) ? rows : []).filter(r => r && UUID.test(String(r.id)) && r.status === 'open' && FIELD.has(r.field) && DAY.test(String(r.value_day)) && caseOf.has(r.case_id))
    .map(r => { const c = caseOf.get(r.case_id); return {id: r.id, caseId: r.case_id, field: r.field, day: r.value_day, basis: clean(r.basis, 200), origin: r.origin === 'call' ? 'call' : 'telegram',
      org: clean(orgOf.get(c.organization_id), 40), title: clean(c.title, 60), created: r.created_at || ''}; })
    .sort((a, b) => String(b.created).localeCompare(String(a.created)));
}
/** 줄 글: '가상지부 · 2026 임금교섭 — 잠정합의 12/12', 아래 작은 줄: '근거: "…" (텔레그램)'. */
export function hintLine(h) {
  return {body: `${[h.org, h.title].filter(Boolean).join(' · ')} — ${FIELD.get(h.field)} ${md(h.day)}`, meta: `근거: "${h.basis}" (${h.origin === 'call' ? '통화' : '텔레그램'})`};
}
export const HINT_ACTS = Object.freeze([['hint-apply', '넣기'], ['hint-reject', '아님']]);
// 이 묶음의 화면 글자는 이 파일에만 둔다(기능 bargaining을 켠 작업공간에서만 그려짐 — 줄이 없으면 묶음도 없다).
export const HINT_TEXT = Object.freeze({group: '교섭 건에 넣을까요?', applied: '교섭 건에 넣었어요.', rejected: '넣지 않기로 했어요.',
  undoChanged: '그사이 날짜가 바뀌어 되돌리지 못했어요. 교섭 건에서 확인해 주세요.'});
/** [넣기]가 안 된 까닭(서버 답) → 한 줄. */
export const hintRefusal = reason => reason === 'FILLED' ? '그 칸에 이미 날짜가 있어요. 교섭 건에서 확인해 주세요' : reason === 'DECIDED' ? '이미 처리한 줄이에요' : '넣지 못했어요. 다시 눌러 주세요';
