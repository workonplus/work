// GOALS-TAB(설계 docs/design/goals-tab.md 3절, 확정 docs/design/approved/goals-tab.md): '생활 › 준비' 칸에 미리 넣은 틀.
// 틀(단계·과목·점검 줄)은 이 파일 한 곳에 있고 DB에 복사하지 않는다. 목표 줄에는 '어느 틀·어느 시작 단계·사람이 고친 것'만 남는다.
// 날짜는 여기에 없다: 공식 날짜는 자료 파일(goal-exam-dates.json — 몇 회·언제 읽음·어디서 읽음)에서 읽고, 없거나 낡았으면 '공고 확인'이다.
// 이 파일의 글은 누구에게나 같은 보기 글이다(사람 이름·실제 기록 없음).
const F = Object.freeze;
const step = (id, n, m, d) => F({id, n, m, d: F(d.map(k => F({k})))});
const check = rows => F(rows.map(([g, t]) => F({g, t})));

// 틀 종류(DB template) → 화면 이름. 새 목표 판의 순서 그대로.
export const TEMPLATES = F([
  F({id: 'exam', label: '자격시험'}),
  F({id: 'job', label: '취업 준비'}),
  F({id: 'blank', label: '빈 틀'}),
]);
export const NO_DATE = F({exam: '공고 확인', job: '날짜 없음', blank: '날짜 없음'});

// 자격시험 틀 안의 보기(DB preset). 'plain' = 빈 자격시험(원서 → 시험 → 발표 → 신청), 'tree_doctor' = 미리 채운 보기.
export const EXAM_PRESETS = F([
  F({id: 'tree_doctor', label: '나무의사'}),
  F({id: 'plain', label: '다른 시험'}),
]);

const TREE_STEPS = F([
  step('elig', '응시자격 확인', '누리집 자가진단', []),
  step('pre', '사전심사', '필요할 때만', ['신청', '결과']),
  step('edu', '양성기관 교육', '150시간 이상', ['교육 기간']),
  step('e1', '1차 원서·시험', '다섯 과목 · 과목마다 25문항', ['접수', '시험', '발표']),
  step('e2', '2차 원서·시험', '서술형 필기 + 실기', ['접수', '시험', '발표']),
  step('lic', '자격증 신청', '접수 뒤 15일 안에 발급', ['신청']),
]);
const TREE_SUBJECTS = F(['수목병리학', '수목해충학', '수목생리학', '산림토양학', '수목관리학']);
const TREE_SHORT = F(['병리', '해충', '생리', '토양', '관리']);
// 시작 단계: at = 지금 단계 자리, hours = 교육 시간 줄의 처음 값.
const TREE_STARTS = F([
  F({id: 'elig', label: '응시자격부터', at: 0, hours: 0}),
  F({id: 'edu', label: '교육 듣는 중', at: 2, hours: 0}),
  F({id: 'exam', label: '시험만 남음', at: 3, hours: 150}),
]);
const TREE_NOW = F({
  elig: F(['누리집에서 응시자격 자가진단', '학력·경력·자격 서류 모으기']),
  edu: F(['이번 주 교육 듣기', '1차 원서 접수 날짜 확인']),
  exam: F(['1차 원서 접수 날짜 확인', '모의고사 한 회 풀기']),
});
// [묶음, 글, 시작 단계별 처음 상태(0 안 함 · 1 하는 중 · 2 됨): elig·edu·exam]
const TREE_CHECK = F([
  ['서류', '응시자격 증빙 서류', [0, 2, 2]], ['서류', '증명사진 파일', [0, 0, 2]], ['서류', '교육 이수 확인', [0, 1, 2]],
  ['돈', '1차 응시료 20,000원', [0, 0, 0]], ['돈', '2차 응시료 47,000원', [0, 0, 0]], ['돈', '자격증 발급 17,000원', [0, 0, 0]],
  ['신청', '누리집 회원 가입', [0, 2, 2]], ['신청', '1차 원서 접수', [0, 0, 0]], ['신청', '2차 원서 접수', [0, 0, 0]], ['신청', '자격증 발급 신청', [0, 0, 0]],
].map(([g, t, s]) => F({g, t, s: F(s)})));

const PLAIN_STEPS = F([
  step('apply', '원서 접수', '', ['접수']),
  step('exam', '시험', '', ['시험']),
  step('result', '발표', '', ['발표']),
  step('lic', '자격증 신청', '', ['신청']),
]);
const JOB_STEPS = F([
  step('dir', '방향 정하기', '가고 싶은 일·조건', ['']),
  step('cv', '이력서·경력 정리', '', ['']),
  step('pf', '포트폴리오', '', ['']),
  step('ap', '지원', '', ['']),
  step('iv', '면접', '', ['']),
  step('rs', '결과', '', ['']),
]);
export const JOB_STAGES = F(['살펴봄', '서류 준비', '지원함', '면접', '결과']);
export const CHECK_STATES = F(['안 함', '하는 중', '됨']);

const key = (template, preset) => (template === 'exam' ? `exam:${preset === 'tree_doctor' ? 'tree_doctor' : 'plain'}` : template);
// 틀 하나의 고정 모양. steps = 틀이 준 단계(빈 틀은 없음 — 사람이 만든 단계는 목표 줄에 있다).
const SHAPES = F({
  'exam:tree_doctor': F({steps: TREE_STEPS, starts: TREE_STARTS, subjects: TREE_SUBJECTS, short: TREE_SHORT, mocks: true, official: 'tree_doctor'}),
  'exam:plain': F({steps: PLAIN_STEPS, starts: null, subjects: F([]), short: F([]), mocks: false, official: null}),
  job: F({steps: JOB_STEPS, starts: null, subjects: F([]), short: F([]), mocks: false, official: null, apps: true}),
  blank: F({steps: null, starts: null, subjects: F([]), short: F([]), mocks: false, official: null}),
});
export const shapeOf = (template, preset = null) => SHAPES[key(template, preset)] || SHAPES.blank;
export const presetOf = (template, preset) => (template === 'exam' ? (preset === 'tree_doctor' ? 'tree_doctor' : 'plain') : null);
export const startsOf = (template, preset) => shapeOf(template, preset).starts || [];

// 새 목표의 처음 내용(body). 날짜는 넣지 않는다. today = 'YYYY-MM-DD'(계획 시작일), uid = 줄 번호 만드는 함수.
export function firstBody(template, preset, {start = null, today, uid}) {
  const shape = shapeOf(template, preset), now = t => ({id: uid(), t});
  const plan = {from: today, to: '', base: 0};
  if (template === 'exam' && shape.starts) {
    const st = shape.starts.find(s => s.id === start) || shape.starts[0], si = shape.starts.indexOf(st);
    return {start: st.id, now: TREE_NOW[st.id].map(now), check: TREE_CHECK.map(c => ({g: c.g, t: c.t, s: c.s[si]})),
      prog: [{n: '양성기관 교육', u: '시간', done: st.hours, total: 150, step: 8, fixed: true}, ...shape.subjects.map(n => ({n, u: '단원', done: 0, total: 20, step: 1}))],
      plan, mocks: [], links: []};
  }
  if (template === 'exam') return {at: 0, now: [], check: check([['서류', '응시 서류'], ['돈', '응시료'], ['신청', '원서 접수']]).map(c => ({...c, s: 0})), prog: [], plan, links: []};
  if (template === 'job') return {at: 0, now: [], check: check([['서류', '이력서'], ['서류', '자기소개서'], ['서류', '경력 증명서'], ['돈', '증명서 발급 수수료'], ['신청', '채용 사이트 프로필 정리']]).map(c => ({...c, s: 0})),
    prog: [{n: '이력서 항목', u: '개', done: 0, total: 5, step: 1}, {n: '포트폴리오 꼭지', u: '개', done: 0, total: 4, step: 1}, {n: '면접 예상 질문', u: '개', done: 0, total: 30, step: 1}],
    plan, apps: [], docs: [{n: '이력서', v: 1, d: today, used: 0}, {n: '자기소개서', v: 1, d: today, used: 0}], links: []};
  return {at: 0, now: [], check: [], prog: [], plan, links: [], steps: [{id: uid(), n: '첫 단계', m: '', d: [{k: ''}]}]};
}
