// 요청 #5215 색 목록 계산(app/wardrobe-color-model.mjs, 설계 docs/design/wardrobe-looks.md 4절). 가짜 낱말만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {changeColors, cleanColor, colorNamed, colorProp, colorUsers, splitOlive} from '../app/wardrobe-color-model.mjs';
import {OPTION_LIMIT, PROP_TEMPLATES, templateDef, validateDef} from '../app/note-props-model.mjs';
import {colorCss} from '../app/note-wardrobe-model.mjs';
import {colorName, mergeItem} from '../app/wardrobe-sheet-model.mjs';

const o = (n, name, color = 1) => ({id: `o_${String(n).padStart(8, '0')}`, name, color}), PROP = 'p_color000';
const def = (...options) => [{id: 'p_brand000', name: '브랜드', type: 'text'}, {id: PROP, name: '색', type: 'select', options}], prop = d => d[1], names = d => prop(d).options.map(x => x.name);

test('같은 이름은 띄어쓰기·큰 글자를 무시하고 하나, 새 이름은 뒤에, 가득 차면 사람 말', () => {
  const d = def(o(1, '회색'), o(2, 'Navy')); assert.equal(changeColors(d, prop(d), {add: ['회 색', 'navy', '  ']}), d); assert.deepEqual(names(changeColors(d, prop(d), {add: ['버건디', '버건디', '머스터드']})), ['회색', 'Navy', '버건디', '머스터드']);
  validateDef(changeColors(d, prop(d), {add: ['버건디']})); assert.equal(cleanColor('  가 '.padEnd(40, '나')).length <= 20, true);
  const full = def(...Array.from({length: OPTION_LIMIT}, (_, i) => o(i, `색${i}`))); assert.throws(() => changeColors(full, prop(full), {add: ['하나 더']}), e => e.plain && e.code === 'color_full');
});
test('이름 고치기는 항목 번호를 그대로 둔다(옷의 값이 따라온다), 겹치는 이름·빈 이름·없어진 색은 거절', () => {
  const d = def(o(1, '회색'), o(2, '남색')), next = changeColors(d, prop(d), {rename: {id: o(1).id, name: '먹색'}}); assert.deepEqual(prop(next).options, [{...o(1, '먹색')}, o(2, '남색')]);
  for (const [change, code] of [[{id: o(1).id, name: '남 색'}, 'color_same'], [{id: o(1).id, name: ' '}, 'color_empty'], [{id: o(9).id, name: '가'}, 'color_gone']]) assert.throws(() => changeColors(d, prop(d), {rename: change}), e => e.plain && e.code === code);
  assert.equal(changeColors(d, prop(d), {rename: {id: o(1).id, name: '회색'}}), d);
});
test('지운 색은 같은 번호·같은 자리로 되돌린다', () => {
  const d = def(o(1, '회색'), o(2, '남색'), o(3, '흰색')), gone = changeColors(d, prop(d), {remove: o(2).id}); assert.deepEqual(names(gone), ['회색', '흰색']); assert.deepEqual(changeColors(gone, prop(gone), {put: {option: o(2, '남색'), at: 1}}), d); assert.equal(changeColors(gone, prop(gone), {remove: o(2).id}), gone);
  const again = changeColors(gone, prop(gone), {add: ['남색']}); assert.throws(() => changeColors(again, prop(again), {put: {option: o(2, '남색'), at: 1}}), e => e.code === 'color_same');
  assert.deepEqual(colorUsers(prop(d), o(2).id, [{id: 'a', props: {[PROP]: o(2).id}}, {id: 'b', props: null}, {id: 'c', props: {[PROP]: o(1).id}}]), ['a']);
});
test('올리브와 카키: 점 색이 다르고 기본 목록에 둘 다, 예전 목록은 한 번만 가른다', () => {
  assert.notEqual(colorCss('올리브'), colorCss('카키')); assert.equal(colorCss('올리브그린'), colorCss('올리브')); assert.notEqual(colorCss('올리브'), colorCss('초록'));
  const base = PROP_TEMPLATES.find(t => t.key === 'wardrobe').props.find(p => p.name === '색').options.map(x => x[0]); assert.equal(new Set(base.map(colorCss)).size, base.length); assert.ok(base.includes('올리브') && base.includes('카키'));
  const d = def(o(1, '초록', 2), o(2, '카키', 2), o(3, '베이지', 6)), split = splitOlive(d, prop(d)); validateDef(split); assert.deepEqual(prop(split).options.map(x => [x.name, x.color]), [['초록', 2], ['올리브', 2], ['카키', 6], ['베이지', 6]]); assert.equal(prop(split).options[2].id, o(2).id);
  assert.equal(splitOlive(split, prop(split)), null); const without = changeColors(split, prop(split), {remove: prop(split).options[1].id}); assert.equal(splitOlive(without, prop(without)), null); // 지운 뒤 되살아나지 않는다
  const typed = def(o(2, '카키', 2), o(3, '올리브', 4)), kept = splitOlive(typed, prop(typed)); assert.deepEqual(names(kept), ['카키', '올리브']); assert.equal(splitOlive(def(o(1, '남색')), prop(def(o(1, '남색')))), null);
  const fresh = templateDef(null, 'wardrobe'); assert.equal(splitOlive(fresh, fresh.find(p => p.name === '색')), null);
});
test('시트의 색: 올리브는 올리브로, 사람이 고친 옷의 색은 그대로', () => {
  const p = prop(def(o(1, '올리브', 2), o(2, '카키', 6), o(3, '남색'))); assert.equal(colorName(p, '올리브'), '올리브'); assert.equal(colorName(p, '올리브그린'), '올리브'); assert.equal(colorName(p, '카키'), '카키'); assert.equal(colorName(p, '네이비'), '남색'); assert.equal(colorName(prop(def(o(2, '카키', 6))), '올리브'), undefined); assert.equal(colorNamed(p, '올 리브').id, o(1).id);
  const place = {id: 'k', name: '하의', defs: [p]}, item = {code: 'B-001', key: 'b-001', values: {'색': '올리브'}}, cloth = (id, last) => ({title: '가상 바지', props: {[PROP]: id}, metadata: {wardrobe: {sheet: {code: 'B-001', last: {'색': last}, at: 'k'}}}});
  assert.equal(mergeItem(cloth(o(3).id, '카키'), item, place).props[PROP], o(3).id); // 사람이 남색으로 고친 옷
  assert.equal(colorProp('r', [{id: 'r', parent_id: null, props_def: def(o(1, '회색'))}]).from, 'r');
});
