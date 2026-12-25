// 습관 설정([수정]) 화면 글과 저장 값(HABITAPPLY 확정 시안). habit-view.mjs에서 떼어 냄(첫 화면 무게) — [수정]을 누를 때만 불러온다. 순수 함수.
import {mealGoalOf, checkGoalOf, MEAL_MAINT_KEY} from './repeat-model.mjs';
import {MEAL_KEYS, DRINK_LEVELS, habitKind, perOf} from './habit-view.mjs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));

// ---------- 설정([수정]) 화면 ----------
// 시안 editHtml 그대로: 이름 · 적는 것 · 모양별 줄(식사 하루 목표 4칸 · 음주 목표·적는 법 · 주 n회 − + · 걸음 하루 목표 · 독서 자주) + [휴지통으로] [취소] [저장].
// draft = {name, per, goal, cad, g0..g3}(화면 메모리, home-repeat.js sheet.form.draft). 저장 값 만들기는 editValue.
const MEAL_GOAL_IDS = MEAL_KEYS.map(k => k.id);
export function editDraft(track) {
  const g = mealGoalOf(track) || {}, d = {name: track.name, per: track.cadence === 'daily' && habitKind(track) === 'read' ? 3 : perOf(track), // 매일 독서에서 '주 몇 번'을 고르면 3부터
    goal: checkGoalOf(track) ?? '', cad: track.cadence};
  MEAL_GOAL_IDS.forEach((k, i) => { d['g' + i] = g[k] ?? ''; });
  d.maint = g[MEAL_MAINT_KEY] ?? '';
  return d;
}
const unitOf = track => (track.shape === 'steps' ? '걸음' : track.fields?.number_unit || '');
const kindText = (track, kind) => {
  if (track.shape === 'steps') return '하루 걸음·거리·운동 시간';
  if (track.shape === 'check' && 'number_unit' in (track.fields || {})) return track.fields.number_unit === '보' ? '하루 걸음 수' : `하루 ${track.fields.number_unit || '숫자'}`;
  return {meal: '먹은 음식', drink: '마신 날(조금·적당히·많이)', distance: '거리·시간', sets: '한 날 칠하기', read: '한 날 칠하기'}[kind];
};
const edRow = (l, body, note = '') => `<div class="hv-ed-row"><span class="hv-ed-l">${l}</span><div class="hv-ed-v">${body}${note ? `<span class="hv-ed-n">${note}</span>` : ''}</div></div>`;
const stepper = v => `<span class="hv-ed-step"><button type="button" data-hv-step="-1" aria-label="줄이기">−</button><b>${v}</b><button type="button" data-hv-step="1" aria-label="늘리기">+</button></span>`;
const CAD_NAMES = {daily: '매일', weekly_n: '주 몇 번', weekdays: '요일', log: '정하지 않음'};
export function editHtml(track, e, {canTrash = true, error = ''} = {}) {
  const kind = habitKind(track); let b = '';
  b += edRow('이름', `<input class="hv-ed-in" data-hv-f="name" value="${esc(e.name)}" maxlength="20" aria-label="이름">`);
  b += edRow('적는 것', `<span>${esc(kindText(track, kind))}</span>`, '띠 색은 종류마다 저절로 정해져요');
  if (kind === 'meal') b += edRow('하루 목표', `<div class="hv-ed-goals">${MEAL_KEYS.map((k, i) => `<label class="hv-ed-g"><span>${k.n}</span><input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="g${i}" value="${esc(e['g' + i])}" aria-label="${k.n} 목표"><i>${k.u}${k.min ? ' 이상' : ''}</i></label>`).join('')}</div>`, '목표 ±10% 안이면 알맞음(초록). 단백질은 모자라면 노랑, 나머지는 넘치면 노랑 · 덜 먹으면 파랑');
  if (kind === 'meal') b += edRow('유지 칼로리', `<input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="maint" value="${esc(e.maint)}" aria-label="유지 칼로리"><i class="hv-ed-u">kcal</i>`, '하루 이만큼 먹으면 몸무게가 그대로예요. 달력 색의 기준이고, 비우면 위 열량 목표가 기준이에요');
  if (kind === 'drink') {
    b += edRow('목표', '<span>정하지 않음</span>', '최근 7일을 그 전 7일과 견줘요');
    b += edRow('적는 법', `<span class="hv-ed-lv">${[1, 2, 3].map(n => `<span class="hv-dc hv-on${n > 1 ? ' hv-lv' + n : ''}">${DRINK_LEVELS[n]}</span>`).join('')}</span>`, '달력 칸을 누를 때마다 조금 → 적당히 → 많이 → 안 마심');
  }
  if (kind === 'distance' || kind === 'sets') b += edRow('목표', `주 ${stepper(e.per)} 회`, '이번 주 동그라미·달력 오른쪽 숫자가 이 목표로 바뀌어요');
  if (kind === 'sets') b += edRow('적는 법', '<span>달력에서 한 날을 눌러 칠하기</span>', '무게·횟수는 그날 내용의 [운동 넣기]에 적어요');
  if (kind === 'check' || (kind === 'read' && 'number_unit' in (track.fields || {}))) b += edRow('하루 목표', `<input class="hv-ed-in hv-num" inputmode="numeric" data-hv-f="goal" value="${esc(e.goal)}" aria-label="하루 목표 ${esc(unitOf(track))}"><i class="hv-ed-u">${esc(unitOf(track))}</i>`, '막대의 목표 점선과 진한 막대가 이 값으로 바뀌어요');
  if (kind === 'read') {
    const cads = ['daily', 'weekly_n', ...(['weekdays', 'log'].includes(e.cad) ? [e.cad] : [])]; // 요일·정하지 않음으로 쓰던 습관은 그 칸도 보인다(저장해도 그대로)
    b += edRow('자주', `<span class="hv-ed-seg">${cads.map(v => `<button type="button" data-hv-cad="${v}" aria-pressed="${e.cad === v}">${CAD_NAMES[v]}</button>`).join('')}</span>${e.cad === 'weekly_n' ? ` 주 ${stepper(e.per)} 회` : ''}`, '적는 법: 달력에서 읽은 날을 눌러 칠하기');
  }
  return `<div class="hv-detail-head hv-card" data-shape="${kind}" style="border-left:0"><button type="button" class="hv-row-act" data-hv-ed-cancel>‹ ${esc(track.name)}</button><b class="hv-c-name">설정</b><span class="hv-c-sp"></span></div>`
    + `<div class="hv-ed hv-card" data-shape="${kind}" data-repeat-edit-box="${esc(track.id)}" style="border-left:0">${b}${error ? `<p class="hv-ed-err" data-repeat-form-err role="alert">${esc(error)}</p>` : ''}<div class="hv-ed-foot">${canTrash ? `<button type="button" class="hv-ed-del" data-repeat-trash-track="${esc(track.id)}">휴지통으로</button>` : ''}<span class="hv-c-sp"></span><button type="button" class="hv-ed-btn" data-hv-ed-cancel>취소</button><button type="button" class="hv-ed-btn hv-pri" data-hv-ed-save>저장</button></div></div>`;
}
// 설정 칸 → 서버에 보낼 {name, cadence, per_week, weekdays, fields} 재료(repeat-model trackDraft가 검사). 모양은 바꾸지 않는다.
export function editValue(track, e) {
  const kind = habitKind(track), fields = {...(track.fields || {})};
  let cadence = track.cadence, perWeek = e.per;
  if (kind === 'distance' || kind === 'sets') cadence = 'weekly_n';
  if (kind === 'read') cadence = e.cad;
  if (kind === 'meal') fields.goal = {...Object.fromEntries(MEAL_GOAL_IDS.map((k, i) => [k, e['g' + i]])), [MEAL_MAINT_KEY]: e.maint};
  if ('number_unit' in fields || track.shape === 'steps') fields.goal = {num: e.goal}; // 숫자 칸 습관의 하루 목표(비우면 목표 없음)
  return {name: e.name, shape: track.shape, cadence, perWeek, weekdays: track.weekdays || [], fields};
}
