// 생활의 '지난 것' 보관함(지난 식물 요청 4187번 · 지난 옷 요청 4851번) — 식물과 옷이 같이 쓰는 화면 없는 계산.
// 새 표 없이 노트 칸(속성)이다: '보낸 사유' 값이 있으면 지난 것. 보낸 날·보낸 한마디·판 값(옷만)은 비어 있어도 된다.
// 앱이 저절로 옮기는 길은 없다: 사람이 보내기 판에서 저장하거나, 사람이 자기 시트에 적은 '처분'(옷)으로만 바뀐다.
import {optionOf} from './note-props-model.mjs';
import {dayHead} from './note-timeline-model.mjs';

export const REASON = '보낸 사유', PAST_DAY = '보낸 날', PAST_MEMO = '보낸 한마디', PAST_PRICE = '판 값', REASON_MAX = 20;
export const DAY_PROP = Object.freeze({name: PAST_DAY, type: 'date'}), MEMO_PROP = Object.freeze({name: PAST_MEMO, type: 'text'}), PRICE_PROP = Object.freeze({name: PAST_PRICE, type: 'number', unit: '원'});
const named = (props, name, type) => (props || []).find(p => p.name === name && p.type === type) || null;
export const reasonProp = props => named(props, REASON, 'select');
export const oneLine = v => String(v ?? '').replace(/\s+/g, ' ').trim();
export const shortDay = day => (day ? dayHead(day).replace(/ \(.\)$/, '') : '');

// 노트에 적힌 {reason, day, memo, price} 또는 null(지난 것이 아님).
export function readPast(note, props) {
  const val = (name, type) => { const p = named(props, name, type), v = p && note?.props?.[p.id]; return v ?? null; }, text = v => (typeof v === 'string' ? v : '');
  const reason = text(val(REASON, 'select')); if (!reason) return null;
  const price = val(PAST_PRICE, 'number');
  return {reason: optionOf(reasonProp(props), reason)?.name || '', day: text(val(PAST_DAY, 'date')), memo: text(val(PAST_MEMO, 'text')), price: typeof price === 'number' ? price : null};
}
export const pastLine = past => [past?.reason, shortDay(past?.day)].filter(Boolean).join(' · ');
// 고를 사유 이름들(칸이 아직 없으면 base의 기본 사유)과 사유별 거르기 칩(전체 n · 사유 n — 쓰인 사유만, 칸 차례).
export const reasonNames = (props, base = []) => (reasonProp(props)?.options?.map(o => o.name) || base.find(p => p.name === REASON)?.options.map(([name]) => name) || []);
export function reasonCounts(pasts, names) {
  const count = new Map(); for (const p of pasts) if (p?.reason) count.set(p.reason, (count.get(p.reason) || 0) + 1);
  const order = [...new Set([...names.filter(name => count.has(name)), ...count.keys()])];
  return [{name: null, label: '전체', count: pasts.length}, ...order.map(name => ({name, label: name, count: count.get(name)}))];
}
// 보내기 판의 값 → 노트 칸 값들. 사유 칸·항목이 아직 없으면 null(먼저 life-past-data.js savePastProps로 갖춘다).
export function sentPatch(props, {reason, day, memo, price}) {
  const r = reasonProp(props), o = r?.options?.find(x => x.name === reason), d = named(props, PAST_DAY, 'date'), m = named(props, PAST_MEMO, 'text'), p = named(props, PAST_PRICE, 'number');
  if (!o || !d || !m || (price !== undefined && !p)) return null;
  return {[r.id]: o.id, [d.id]: day || null, [m.id]: memo || null, ...(price === undefined ? {} : {[p.id]: price})};
}
export function reasonName(v) { const name = oneLine(v); if (!name) throw new Error('사유를 선택하거나 적어 주세요.'); if ([...name].length > REASON_MAX) throw new Error(`사유는 ${REASON_MAX}자까지예요.`); return name; }
// dayNeeded = 날짜가 꼭 있어야 하나(식물은 함께한 기간을 세므로 필수, 옷은 모르면 비움).
export function sentInput({reason, day, memo, price}, today, {dayNeeded = true} = {}) {
  const d = String(day || ''), real = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)), name = reasonName(reason);
  if (d || dayNeeded) if (!real || d > today) throw new Error('보낸 날을 확인해 주세요.');
  return {reason: name, day: d, memo: oneLine(memo), ...(price === undefined ? {} : {price})};
}
