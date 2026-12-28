// HAB-보기(요청 4184, 고른 안 docs/design/approved/repeat-carry.md A①·C①, 설계 docs/design/repeat-tracks.md 4-1 가·4-3): 그날 습관 기록을
// 다른 화면에 잇는 글 한 곳. DOM 없음(Node 시험이 돌림). 저장하지 않는다 — 원본은 습관 기록(했음 줄 app_repeat_checks·기록 줄 app_repeat_entries) 하나.
//   dayValue(track, check, dayEntries)        — 그날 값 짧은 글('3,200보'·'5.20km'·'2세트'·'1,850kcal'·'맥주 2잔'·'조금'·'함'). 기록이 없으면 ''.
//   steadyItems(tracks, checks, entries, day, today) — 그날 보일 습관 [{id, name, text, missed}]. 한 것은 값과 함께, 매일 습관을 지난날에 안 했으면 missed.
//   steadyLine(items)                           — 일기 글 위 한 줄 '습관 · 걷기 3200보 · 달리기 5.20km · 약 ✕'(화면 말은 '습관', habit-words 시험). 보일 것이 없으면 ''(줄 없음).
//   noteDraft(track, day, check, dayEntries)    — [노트로]가 만들 새 노트 {title:'걷기 12.12', text:'그날 값·세부·메모 줄'}. 기록이 없으면 null.
import {chipValue, trimNum} from './repeat-model.mjs';
import {chipExtra, setsSummary, exerciseName, distanceLine, isHike} from './repeat-exercise-model.mjs';
import {chipExtraMd, mealTotals, fmtInt, foodLabel} from './repeat-meal-model.mjs';
import {DRINK_LEVELS, drinkLevelOf} from './habit-view.mjs';
import {stepsValue, dayText} from './repeat-steps-model.mjs';

const isDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const live = t => t && !t.archived_at && !t.deleted_at;
const md = day => `${+day.slice(5, 7)}.${+day.slice(8, 10)}`;
const entriesOf = (entries, id, day) => (Array.isArray(entries) ? entries : []).filter(e => e && !e.deleted_at && e.track_id === id && e.day === day);

export function dayValue(track, check, dayEntries = []) {
  if (!track || (!check && !dayEntries.length)) return '';
  if (track.shape === 'steps') return dayText(stepsValue(dayEntries[0], check)); // 걸음 수(숫자가 없으면 '')
  if (track.shape === 'drink') return chipExtraMd('drink', dayEntries) || (check ? DRINK_LEVELS[drinkLevelOf(check)] : '');
  if (track.shape === 'meal') return chipExtraMd('meal', dayEntries) || (check ? '함' : '');
  if (track.shape === 'sets' || track.shape === 'distance') return chipExtra(track.shape, dayEntries) || (check ? '함' : '');
  return chipValue(track, check) || '함';
}

export function steadyItems(tracks, checks, entries, day, today) {
  if (!isDay(day)) return [];
  const byTrack = new Map();
  for (const c of Array.isArray(checks) ? checks : []) if (c?.day === day) byTrack.set(c.track_id, c);
  const out = [];
  for (const t of (Array.isArray(tracks) ? tracks : []).filter(live)) {
    const check = byTrack.get(t.id) || null, dayEntries = entriesOf(entries, t.id, day);
    const text = dayValue(t, check, dayEntries);
    if (text) { out.push({id: t.id, name: t.name, text, missed: false}); continue; }
    // 안 한 날: 매일 습관만, 지난날만, 습관을 만든 뒤의 날만 ✕(오늘은 아직 할 수 있으니 보이지 않는다).
    const at = Date.parse(t.created_at || ''), made = Number.isFinite(at) ? new Date(at + 9 * 3600e3).toISOString().slice(0, 10) : ''; // 서버 시각(UTC) → 한국 날짜: 아침 9시 전에 만든 습관이 전날에도 ✕로 보이지 않게
    if (t.cadence === 'daily' && isDay(today) && day < today && (!isDay(made) || made <= day)) out.push({id: t.id, name: t.name, text: '', missed: true});
  }
  return out;
}

export function steadyLine(items) {
  const list = Array.isArray(items) ? items.filter(i => i && i.name) : [];
  if (!list.length) return '';
  return ['습관', ...list.map(i => (i.missed ? `${i.name} ✕` : `${i.name} ${i.text}`))].join(' · ');
}

// 세부 줄: 종목·거리·끼니·술 기록마다 한 줄(그날 값 한 줄 다음), 메모는 맨 끝.
function detailLines(track, check, dayEntries) {
  const lines = [];
  for (const e of dayEntries) {
    const d = e.data || {};
    if (e.kind === 'sets' && Array.isArray(d.sets)) lines.push(`${exerciseName(d.exercise) || '운동'} ${setsSummary(d.sets)}`.trim());
    else if (e.kind === 'distance' && (Number.isFinite(d.meters) || isHike(d))) lines.push(distanceLine(d));
    else if (e.kind === 'meal') { const t = mealTotals([e]); const names = (d.items || []).map(foodLabel).filter(Boolean).join(', '); lines.push([names, t.kcal ? `${fmtInt(t.kcal)}kcal` : ''].filter(Boolean).join(' · ')); }
    else if (e.kind === 'drink') { const v = chipExtraMd('drink', [e]); if (v) lines.push(v); }
    if (e.memo) lines.push(String(e.memo));
  }
  if (check && 'number_unit' in (track.fields || {}) && check.num != null && check.num !== '' && !lines.length) lines.push(`${trimNum(check.num)}${track.fields.number_unit || ''}`);
  if (check?.memo) lines.push(String(check.memo));
  return lines.filter(Boolean);
}

export function noteDraft(track, day, check, dayEntries = []) {
  if (!track || !isDay(day)) return null;
  const value = dayValue(track, check, dayEntries);
  if (!value) return null;
  const title = `${String(track.name || '').trim() || '습관'} ${md(day)}`;
  const head = `${day} ${String(track.name || '').trim()} ${value}`.replace(/\s+/g, ' ').trim();
  const rest = detailLines(track, check, dayEntries).filter(line => line !== value);
  return {title, text: [head, ...rest].join('\n')};
}
