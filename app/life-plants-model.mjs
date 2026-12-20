// 식물(요청 4187·4634, 설계 docs/design/plants.md·docs/design/life-tab.md 3-2절, 확정 docs/design/approved/life-tab.md 3번) — 화면 없는 계산 한 곳.
// 그리는 곳은 생활 › 식물(life-plants.js) 하나. 식물 한 그루 = '식물' 폴더(table_view.life = 'plants') 나무 안 노트 한 장(새 표 없음).
// 칸(번호·종류·심은 때·장소·상태·문제)은 노트 속성 그대로(틀 PROP_TEMPLATES.plant), 기록은 app_note_timeline(#4576)의 그 노트 줄들.
import {effectiveProps, ownProps, optionOf, patchTableView, ageText} from './note-props-model.mjs';
import {lifeFolder} from './life-folders.mjs';
import {TIMELINE_TEMPLATES, daysAgo, dayHead} from './note-timeline-model.mjs';

export const PLANT_MARKS = Object.freeze(TIMELINE_TEMPLATES.plant.marks);
export const PLANT_DEF = Object.freeze({on: true, marks: PLANT_MARKS});
export const PLANT_FOLDER_NAME = '식물';
const PREFIX = 'P-';

// 식물 틀 칸(번호 'P-')이 깔린 폴더(생활 표시가 아직 없는 옛 폴더 — 열 때 life를 붙인다). 옷장으로 쓰는 폴더는 뺀다.
export const hasPlantTemplate = folder => ownProps(folder).some(p => p.type === 'autonum' && p.prefix === PREFIX);
export const plantCandidates = (folders = []) => (folders || []).filter(f => !f.table_view?.life && hasPlantTemplate(f))
  .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
export const plantFolder = (folders = []) => lifeFolder(folders, 'plants') || plantCandidates(folders)[0] || null;
export const plantsOnView = folder => patchTableView(folder?.table_view, {life: 'plants'});

// 식물 칸 이름으로 찾기(사람이 이름을 바꿔도 종류로 찾는다).
export const plantProp = (props, name, type = null) => (props || []).find(p => p.name === name && (!type || p.type === type)) || null;
export const PLACE = '장소', STARTED = '심은 때', STATE = '상태', KIND = '종류', ISSUE = '문제', NUMBER = '번호';

// 식물 노트들(맨 위 노트만, 그 폴더 나무 안). folderOf(note) → 폴더 id.
export function treeIds(rootId, folders = []) {
  const out = new Set([rootId]);
  for (let grew = true; grew;) { grew = false; for (const f of folders) if (f.parent_id && out.has(f.parent_id) && !out.has(f.id)) { out.add(f.id); grew = true; } }
  return out;
}
// 구분(사용자 2026-12-19 '내가 기르는 식물들이랑 길가면서 찍은 식물들'): 고르기 칸 '구분' 값이 '길에서 본 식물'이면 길에서 본 쪽, 비어 있거나 칸이 아직 없으면 내 식물.
export const GROUP = '구분', MINE = '내 식물', SEEN = '길에서 본 식물';
export const GROUP_PROP = Object.freeze({name: GROUP, type: 'select', options: [[MINE, 3], [SEEN, 5]]});
export const seenValue = props => { const p = plantProp(props, GROUP, 'select'), o = p?.options?.find(x => x.name === SEEN); return o ? {prop: p.id, value: o.id} : null; };
export const isSeen = (note, props) => { const v = seenValue(props); return !!v && note?.props?.[v.prop] === v.value; };
// 지난 식물(사용자 2026-12-20 '과거 식물로 보내고 사유를 붙이게'): 내 식물 안 보관함. 새 표 없이 노트 칸 셋(보낸 사유·보낸 날·보낸 한마디)이고, '보낸 사유' 값이 있으면 지난 식물이다.
// 전부터 있던 '상태' 칸의 끝(done) 항목(떠나보냄)을 사람이 골라 둔 식물도 같은 뜻이라 지난 식물로 읽는다 — 값은 고치지 않는다(사유 = 그 항목 이름, 날짜 없음).
// 앱·AI가 저절로 옮기는 길은 없다: 이 값은 [지난 식물로] 판에서 사람이 저장할 때만 쓴다.
export const PAST = '지난 식물', REASON = '보낸 사유', PAST_DAY = '보낸 날', PAST_MEMO = '보낸 한마디', REASON_MAX = 20;
export const PAST_PROPS = Object.freeze([{name: REASON, type: 'select', options: [['당근', 6], ['나눔', 3], ['떠나보냄', 8]]}, {name: PAST_DAY, type: 'date'}, {name: PAST_MEMO, type: 'text'}]);
const reasonProp = props => plantProp(props, REASON, 'select');
export const goneState = (props, value) => { const p = plantProp(props, STATE, 'status'), o = p && value ? optionOf(p, value) : null; return o?.group === 'done' ? o : null; };
// 지난 식물이면 {reason, day, memo}, 아니면 null. 길에서 본 식물은 보관함과 별개다.
export function pastOf(note, props) {
  if (isSeen(note, props)) return null;
  const val = (name, type) => { const p = plantProp(props, name, type), v = p && note?.props?.[p.id]; return typeof v === 'string' ? v : ''; };
  const reason = val(REASON, 'select');
  if (reason) return {reason: optionOf(reasonProp(props), reason)?.name || '', day: val(PAST_DAY, 'date'), memo: val(PAST_MEMO, 'text')};
  const gone = goneState(props, val(STATE, 'status'));
  return gone ? {reason: gone.name, day: '', memo: ''} : null;
}
export const isPast = (note, props) => !!pastOf(note, props);
// 카드 한 줄 '나눔 · 2026. 5. 3.'과 함께한 기간 '1년 3개월 함께함'(들인 날~보낸 날, 둘 중 하나가 없거나 차례가 뒤집혔으면 '').
export const pastLine = past => [past?.reason, past?.day ? dayHead(past.day).replace(/ \(.\)$/, '') : ''].filter(Boolean).join(' · ');
export function togetherText(note, props) {
  const past = pastOf(note, props), p = plantProp(props, STARTED, 'date'), start = p ? note?.props?.[p.id] : '', age = past?.day && start ? ageText(start, past.day) : '';
  return age ? `${age === '오늘' ? '하루' : age} 함께함` : '';
}
// 고를 사유 이름들(칸이 아직 없으면 기본 셋)과 사유별 거르기 칩(전체 n · 사유 n — 쓰인 사유만, 칸 차례).
export const reasonNames = props => (reasonProp(props)?.options?.map(o => o.name) || PAST_PROPS[0].options.map(([name]) => name));
export function reasonChips(notes, props) {
  const count = new Map(); for (const n of notes) { const r = pastOf(n, props)?.reason; if (r) count.set(r, (count.get(r) || 0) + 1); }
  const order = [...new Set([...reasonNames(props).filter(name => count.has(name)), ...count.keys()])];
  return [{name: null, label: '전체', count: notes.length}, ...order.map(name => ({name, label: name, count: count.get(name)}))];
}
// 저장할 칸 값. 보내기: 사유·날짜·한마디만 쓰고 상태는 그대로 둔다. 다시 기르기: 지난 식물로 만드는 값(사유, 상태가 끝 항목이면 그 값)만 비운다 — 보낸 날·한마디는 남는다.
export function pastPatch(props, {reason, day, memo}) {
  const r = reasonProp(props), o = r?.options?.find(x => x.name === reason), d = plantProp(props, PAST_DAY, 'date'), m = plantProp(props, PAST_MEMO, 'text');
  if (!o || !d || !m) return null;
  return {[r.id]: o.id, [d.id]: day, [m.id]: memo || null};
}
export function backPatch(note, props) {
  const r = reasonProp(props), s = plantProp(props, STATE, 'status'), out = {};
  if (r) out[r.id] = null;
  if (s && goneState(props, note?.props?.[s.id])) out[s.id] = null;
  return out;
}
const oneLine = v => String(v ?? '').replace(/\s+/g, ' ').trim();
export function reasonName(v) { const name = oneLine(v); if (!name) throw new Error('사유를 선택하거나 적어 주세요.'); if ([...name].length > REASON_MAX) throw new Error(`사유는 ${REASON_MAX}자까지예요.`); return name; }
export function pastInput({reason, day, memo}, today) {
  const d = String(day || ''), real = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d));
  const name = reasonName(reason); if (!real || d > today) throw new Error('보낸 날을 확인해 주세요.');
  return {reason: name, day: d, memo: oneLine(memo)};
}
// 길에서 본 쪽 카드 한 줄: '사진 5장 · 2026. 8. 2.'(마지막으로 본 날).
export const seenLine = (photos, day) => [photos ? `사진 ${photos}장` : '', day ? dayHead(day).replace(/ \(.\)$/, '') : ''].filter(Boolean).join(' · ');
export const placeOf = (note, props) => { const p = plantProp(props, PLACE, 'select'); return p ? optionOf(p, note?.props?.[p.id]) : null; };
export function plantItems({rootId, folders = [], notes = [], folderOf, place = null, seen = null, past = null}) {
  const tree = treeIds(rootId, folders), props = effectiveProps(rootId, folders);
  const rows = notes.filter(n => !n.parent_note_id && tree.has(folderOf(n)) && (seen === null || isSeen(n, props) === seen) && (past === null || isPast(n, props) === past));
  return place ? rows.filter(n => placeOf(n, props)?.id === place) : rows;
}
// 장소 칩 한 줄: 전체 n · 장소 n(그루가 있는 장소만, 장소 칸 차례).
export function placeChips({rootId, folders = [], notes = [], folderOf, seen = null, past = null}) {
  const props = effectiveProps(rootId, folders), all = plantItems({rootId, folders, notes, folderOf, seen, past});
  const prop = plantProp(props, PLACE, 'select'), count = new Map();
  for (const n of all) { const o = prop && optionOf(prop, n.props?.[prop.id]); if (o) count.set(o.id, (count.get(o.id) || 0) + 1); }
  const chips = (prop?.options || []).filter(o => count.has(o.id)).map(o => ({id: o.id, name: o.name, count: count.get(o.id)}));
  return [{id: null, name: '전체', count: all.length}, ...chips];
}
export const placeOptions = props => plantProp(props, PLACE, 'select')?.options || [];

// 번호 'P-001'(서버가 붙임)·장소·나이 한 줄: '집 거실 · 들인 지 3개월'. 오늘 들였으면 '오늘 들임'(0일이라고 쓰지 않음).
export function ageLine(note, props, today) {
  const start = plantProp(props, STARTED, 'date'), day = start ? note?.props?.[start.id] : null, age = day ? ageText(day, today) : '';
  return age ? (age === '오늘' ? '오늘 들임' : `들인 지 ${age}`) : '';
}
export const factsOf = (note, props, today) => [placeOf(note, props)?.name, ageLine(note, props, today)].filter(Boolean);
export const numberOf = (note, props) => { const p = plantProp(props, NUMBER, 'autonum'); const v = p ? note?.props?.[p.id] : ''; return typeof v === 'string' ? v : ''; };
// 물 준 날 줄: '물 오늘'·'물 3일 전'·기록이 없으면 '물 기록 없음'. day = 마지막으로 물 준 날(YYYY-MM-DD) 또는 null.
export const waterText = (day, today) => (day ? `물 ${daysAgo(day, today)}` : '물 기록 없음');

// 기록 줄들에서 식물마다 마지막으로 물 준 날: Map(note_id → day).
export function lastWater(rows) {
  const out = new Map();
  for (const r of rows || []) { if (r?.deleted_at || !Array.isArray(r?.marks) || !r.marks.includes('water')) continue; if (!out.has(r.note_id) || r.day > out.get(r.note_id)) out.set(r.note_id, r.day); }
  return out;
}
// 그 노트 기록 중 가장 최근 키(📏). 한 그루 화면 머리 줄에 '키 64cm'로 보인다.
export function lastMeasure(rows) {
  const live = (rows || []).filter(r => !r?.deleted_at && typeof r?.nums?.measure === 'number').sort((a, b) => (a.day === b.day ? String(b.created_at || '').localeCompare(String(a.created_at || '')) : b.day.localeCompare(a.day)));
  return live[0] ? {day: live[0].day, cm: live[0].nums.measure} : null;
}
// 상태 칩: 진행(doing) 묶음 옵션만(좋음·보통·나쁨). 쉼·떠나보냄은 '더 적기' 안 고르기.
export const stateChips = props => (plantProp(props, STATE, 'status')?.options || []).filter(o => o.group === 'doing');

// 새 식물 저장 전 검사. 이름 하나만 필수.
export function newPlantInput({name, place, day}, today) {
  const title = String(name ?? '').replace(/\s+/g, ' ').trim();
  if (!title) throw new Error('이름을 적어 주세요.');
  const d = String(day || '');
  if (d && (!/^\d{4}-\d{2}-\d{2}$/.test(d) || d > today)) throw new Error('들인 날을 확인해 주세요.');
  return {title, place: String(place ?? '').replace(/\s+/g, ' ').trim(), day: d || today};
}
// 사진·영상을 어느 날 기록에 넣는지 알리는 한 줄(저장 전). plan = note-timeline-model photoDays 결과, days = 하나마다 찍은 날(모르면 null), picked = 사람이 직접 고른 날짜, clips = 그중 영상 수.
export function photoDayText(plan, days, picked = null, {clips = 0} = {}) {
  if (!days.length) return '';
  const short = day => `${+day.slice(5, 7)}. ${+day.slice(8)}.`, what = !clips ? '사진' : clips === days.length ? '영상' : '사진·영상', unit = clips ? '개' : '장';
  if (picked) { const other = [...new Set(days.filter(d => d && d !== picked))].sort().reverse(); return other.length ? `${what} 찍은 날은 ${other.slice(0, 3).map(short).join(', ')}${other.length > 3 ? ` 외 ${other.length - 3}일` : ''} · 선택한 날짜에 넣어요` : ''; }
  const none = plan.unknown ? (plan.unknown === days.length ? '찍은 날 모름 · 오늘 기록에 넣어요' : `찍은 날 모름 ${plan.unknown}${unit}${clips ? '는' : '은'} 오늘`) : '';
  if (plan.groups.length < 2) return none || `${what} 찍은 날 ${dayHead(plan.day)} 기록에 넣어요`;
  return [`${plan.groups.length}일로 나눠 넣어요`, plan.groups.slice(0, 4).map(g => `${short(g.day)} ${g.photos.length}${unit}`).join(', ') + (plan.groups.length > 4 ? ` 외 ${plan.groups.length - 4}일` : ''), none].filter(Boolean).join(' · ');
}
export {dayHead};
