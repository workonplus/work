// 옷장 유형 판별(설계 docs/design/wardrobe-types.md 2~4절, 고른 안 docs/design/approved/wardrobe-types.md). 가짜 옷 이름만.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CHIPS_FROM, OTHER, TYPES, autoType, typeChips, typeName, typeOf, typeSet} from '../app/wardrobe-type-model.mjs';
import {WEAR_ROWS, clothLayer, plyPart, rowSet} from '../app/note-wardrobe-model.mjs';
import {setSlot, tapCloth} from '../app/wardrobe-outfit-model.mjs';

const say = (row, name, made = '') => typeName(row, autoType(row, name, made));
const table = (row, rows) => { for (const [name, want, made] of rows) assert.equal(say(row, name, made), want, `${row} · ${name} · ${made || ''}`); };

test('겉옷: 눈에 띄는 모양·천을 먼저, 코트는 마지막', () => table('outer', [
  ['네이비 더플 코트', '코트'], ['베이지 트렌치 코트', '코트'], ['카키 파카', '코트'], ['패딩 코트', '패딩'], ['크림 다운 점퍼', '패딩'], ['퀼팅 재킷', '패딩'], ['레인 코트', '바람막이'], ['블루 하드쉘', '바람막이'], ['소프트셸 재킷', '바람막이'], ['블랙 윈드 재킷', '바람막이'],
  ['데님 코트', '워크·데님'], ['청 자켓', '워크·데님'], ['연청 트러커 재킷', '워크·데님'], ['브라운 워크 재킷', '워크·데님'], ['올리브 왁스 재킷', '왁스·필드'], ['카키 야상', '왁스·필드'], ['스웨이드 재킷', '가죽·블레이저'], ['네이비 블레이저', '가죽·블레이저'],
  ['블루종', OTHER], ['블루종', '가죽·블레이저', '양가죽'], ['버튼다운 카라 재킷', OTHER], ['패치워크 재킷', OTHER]]));
test('미드레이어: 조끼·플리스가 집업·니트보다 먼저, 겨울·버튼다운·베스트셀러는 낱말이 아니다', () => table('knit', [
  ['크림 케이블 니트', '니트'], ['브라운 카디건', '니트'], ['그레이 가디건', '니트'], ['오트밀 하프집업', '하프집업'], ['반집업 스웨트', '하프집업'], ['니트 집업', '집업'], ['그레이 후드 집업', '집업'], ['플리스 하프집업', '플리스'], ['플리스 조끼', '조끼·경량패딩'], ['그레이 울 조끼', '조끼·경량패딩'], ['블랙 경량 패딩', '조끼·경량패딩'],
  ['겨울 상의', OTHER], ['버튼다운 상의', OTHER], ['베스트셀러 상의', OTHER], ['울 상의', '니트'], ['회색 상의', '니트', '울 80 나일론 20']]));
test('셔츠: 플란넬 → 데님 → 체크 → 워크 → 드레스 → 옥스퍼드·면, 이름에 없으면 재질', () => table('shirt', [
  ['얇은 체크 셔츠', '체크'], ['체크 플란넬 셔츠', '플란넬'], ['그린 깅엄 셔츠', '체크'], ['데님 체크 셔츠', '데님'], ['라이트 샴브레이 셔츠', '데님'], ['카키 워크 셔츠', '워크'], ['브라운 코듀로이 셔츠', '워크'], ['패치워크 셔츠', OTHER], ['와이드 칼라 셔츠', '드레스'], ['화이트 린넨 셔츠', '옥스퍼드·면'], ['버튼다운 셔츠', '옥스퍼드·면'],
  ['네이비 셔츠', '옥스퍼드·면', '면 100'], ['네이비 셔츠', '옥스퍼드·면', '폴리40/면60'], ['네이비 셔츠', OTHER, '폴리 100'], ['네이비 셔츠', OTHER], ['화면 셔츠', OTHER]]));
test('하의: 청바지는 기모여도 데님, 모르면 방한·기타', () => table('bottom', [
  ['블랙 청바지', '데님'], ['기모 데님 팬츠', '데님'], ['인디고 진', '데님'], ['진회색 팬츠', '방한·기타'], ['베이지 치노 팬츠', '치노·면바지'], ['기모 치노 팬츠', '방한·기타'], ['크림 면바지', '치노·면바지'], ['검정 팬츠', '치노·면바지', '면 98'], ['네이비 카고 팬츠', '워크'], ['올리브 퍼티그 팬츠', '워크'], ['골덴 바지', '코듀로이'], ['그레이 울 슬랙스', '방한·기타'], ['검정 바지', '방한·기타']]));

test('사람이 고친 유형이 이기고, 다른 줄로 옮기면 그 줄의 낱말로, 되돌아오면 고친 유형이 다시 쓰인다', () => {
  const cloth = {set: 'shirt.check', name: '데님 셔츠'};
  assert.equal(typeOf('shirt', {name: '데님 셔츠'}), 'denim'); assert.equal(typeOf('shirt', cloth), 'check'); assert.equal(typeOf('outer', cloth), 'work'); assert.equal(typeOf('shirt', cloth), 'check');
  for (const set of ['shirt.coat', 'shirt', '.check', 'x.check', 'shirt.check.y', null, 7]) assert.equal(typeSet({metadata: {wardrobe: {type: set}}}), '', String(set));
  assert.equal(typeSet({metadata: {wardrobe: {type: 'shirt.check'}}}), 'shirt.check'); assert.equal(typeSet({}), ''); assert.equal(typeSet(null), '');
  for (const row of ['tee', 'shoes', 'hat', 'acc', 'hanger', 'toString']) assert.equal(typeOf(row, {name: '체크 데님 니트', set: 'shirt.check'}), '', row);
});

test('칩: 8벌부터, 두 가지부터, 0벌은 숨기고, 모르는 옷이 있을 때만 맨 뒤에 그 밖', () => {
  const kinds = (n, ...more) => [...Array(n).fill('check'), ...more], names = list => list.map(c => `${c.name} ${c.n}`);
  assert.equal(CHIPS_FROM, 8); assert.deepEqual(typeChips('shirt', kinds(6, 'denim')), []); assert.deepEqual(names(typeChips('shirt', kinds(7, 'denim'))), ['체크 7', '데님 1']); assert.deepEqual(typeChips('shirt', kinds(9)), []);
  assert.deepEqual(names(typeChips('shirt', kinds(6, '', 'work', 'oxford'))), ['옥스퍼드·면 1', '체크 6', '워크 1', '그 밖 1']); assert.deepEqual(typeChips('tee', Array(20).fill('')), []);
  for (const [row, list] of Object.entries(TYPES)) { assert.ok(list.length <= 6, row); assert.equal(new Set(list.map(([k]) => k)).size, list.length); }
});

test('섞어 입기: 유형만 바꾼 같은 옷들은 어떤 짝으로 눌러도 코디가 똑같다', () => {
  const clothes = [['a', '겉옷', '더플 코트'], ['b', '상의', '케이블 니트'], ['c', '상의', '하프집업'], ['d', '겉옷', '플리스 재킷'], ['e', '상의', '체크 셔츠'], ['f', '상의', '데님 셔츠'], ['g', '상의', '맨투맨'], ['h', '하의', '청바지']];
  const closet = type => { const notes = new Map(clothes.map(([id, kind, name], i) => { const row = clothLayer(kind, name).row, list = TYPES[row]; return [id, {id, kind, name, metadata: {wardrobe: list && type != null ? {type: `${row}.${list[(i + type) % list.length][0]}`} : {}}}]; }));
    const layer = id => { const n = notes.get(id); return clothLayer(n.kind, n.name, rowSet(n)); }; return {slot: id => layer(id).row, part: id => plyPart(layer(id).part, notes.get(id).name)}; };
  const run = ({slot, part}) => clothes.flatMap(([a]) => clothes.flatMap(([b]) => clothes.map(([c]) => [a, b, c].reduce((rows, id) => tapCloth(rows, slot(id), id, part), [])))).concat(clothes.map(([a]) => setSlot([], closet(null).slot(a), a, part)));
  const base = JSON.stringify(run(closet(null))); for (let t = 0; t < 6; t++) assert.equal(JSON.stringify(run(closet(t))), base);
  assert.deepEqual([...WEAR_ROWS].filter(r => !TYPES[r]), ['tee']);
});

test('입는 규칙·추천·서버 사본은 유형을 모른다', () => {
  for (const f of ['app/wardrobe-outfit-model.mjs', 'app/wardrobe-weather-pick.mjs', 'app/note-wardrobe-model.mjs', 'supabase/functions/ai-assist/wardrobe-style.ts']) assert.doesNotMatch(readFileSync(new URL(`../${f}`, import.meta.url), 'utf8'), /wardrobe-type-model|wardrobe\??\.type\b/, f);
});
