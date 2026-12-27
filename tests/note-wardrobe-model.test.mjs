// 생활 › 옷장 계산(app/note-wardrobe-model.mjs) — 화면 없는 시험. 자료는 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/note-wardrobe-model.mjs';
import {templateDef, patchTableView} from '../app/note-props-model.mjs';

const F = (id, parent_id, name, extra = {}) => ({id, parent_id, name, sort_order: 0, created_at: '2026-12-01T00:00:00Z', ...extra});
const folders = [F('r', null, '가상 옷장', {table_view: {wardrobe: {on: true}}}), F('t', 'r', '상의', {sort_order: 1}), F('b', 'r', '하의', {sort_order: 2}),
  F('c', 'r', '코디', {sort_order: 3}), F('tt', 't', '셔츠', {sort_order: 1}), F('x', null, '다른 폴더')];
const N = (id, title, folder, extra = {}) => ({id, title, metadata: {folder_id: folder}, ...extra});
const notes = [N('1', '나 니트', 't'), N('2', '가 바지', 'b'), N('3', '다 셔츠', 'tt'), N('4', '코디 1', 'c'), N('5', '다른', 'x'), N('6', '종류 없는 옷', 'r')];
const folderOf = n => n.metadata.folder_id;

test('생활 옷장 폴더: life 표시가 먼저, 없으면 예전에 켠 폴더 · 붙이기 값은 다른 설정을 남김', () => {
  assert.equal(m.wardrobeFolder(folders).id, 'r');
  assert.equal(m.wardrobeFolder([...folders, F('life', null, '새 옷장', {table_view: {life: 'wardrobe'}})]).id, 'life');
  assert.equal(m.wardrobeFolder([F('x', null, '다른 폴더', {table_view: {wardrobe: {on: 'yes'}}})]), null);
  assert.deepEqual(m.wardrobeOnView({table_view: {cols: ['a'], wardrobe: {on: false, region: '가상구'}}}), {cols: ['a'], wardrobe: {on: true, region: '가상구'}, life: 'wardrobe'});
  // 되돌리기(끄기) 값은 더 이상 없다 — 옷장 ⋯ 메뉴에서 뺐다
  assert.equal(m.wardrobeOffView, undefined);
  // 노트 화면이 표 설정을 고쳐도 생활 표시는 지워지지 않는다
  assert.deepEqual(patchTableView({life: 'plants', wardrobe: {on: true}}, {cols: ['a']}), {life: 'plants', wardrobe: {on: true}, cols: ['a']});
});

test('새 옷 종류: 있는 종류 폴더(코디 빼고) + 아직 없는 기본 종류', () => {
  assert.deepEqual(m.kindChoices('r', folders).map(k => [k.id, k.name]), [['t', '상의'], ['b', '하의'], [null, '반팔 티셔츠'], [null, '긴팔 티셔츠'], [null, '겉옷'], [null, '신발'], [null, '모자'], [null, '소품']]);
  assert.deepEqual(m.kindChoices(null, []).map(k => k.name), [...m.DEFAULT_KINDS]);
  // 티셔츠 폴더가 이미 있으면 그 소매는 또 내지 않는다(소매를 말하지 않는 '티셔츠'면 둘 다). 종류 이름만으로 티셔츠 줄에 간다.
  const tee = name => m.kindChoices('r', [...folders, {id: 'x', parent_id: 'r', name, sort_order: 9}]).filter(k => /티셔츠/.test(k.name)).map(k => k.name);
  assert.deepEqual([tee('티셔츠'), tee('반팔'), tee('긴팔 티셔츠'), tee('카라티')], [['티셔츠'], ['긴팔 티셔츠'], ['긴팔 티셔츠', '반팔 티셔츠'], ['반팔 티셔츠', '긴팔 티셔츠']]);
  for (const k of [m.HALF_TEE, m.LONG_TEE]) { assert.equal(m.clothKindOf(k, '가상 로고'), 'tee'); assert.ok(m.measureNames(k).length); }
});

test('입은 날·며칠 전·가격', () => {
  assert.deepEqual(m.cleanWorn(['2026-10-01', '2026-10-05', '2026-10-01', 'x', 3]), ['2026-10-05', '2026-10-01']);
  assert.equal(m.cleanWorn(Array.from({length: 400}, (_, i) => new Date(Date.UTC(2025, 0, 1 + i)).toISOString().slice(0, 10))).length, 365);
  assert.deepEqual(['2026-10-06', '2026-10-05', '2026-09-30', '2026-10-09', ''].map(d => m.agoText(d, '2026-10-06')), ['오늘', '어제', '6일 전', '오늘', '']);
  assert.deepEqual(['39,000원', '', '비쌈', ' 41000 '].map(m.parsePrice), [39000, null, undefined, 41000]);
  assert.equal(m.priceText(39000), '39,000'); assert.equal(m.priceText(null), '');
});

test('옷 목록: 옷장 나무 안 노트만, 코디 폴더는 빼고, 종류 차례 → 이름 차례, 종류 칩 거르기', () => {
  const all = m.wardrobeItems({rootId: 'r', folders, notes, folderOf});
  assert.deepEqual(all.map(x => [x.note.id, x.kind]), [['1', 't'], ['3', 't'], ['2', 'b'], ['6', null]]);
  assert.deepEqual(m.wardrobeItems({rootId: 'r', folders, notes, folderOf, kind: 't'}).map(x => x.note.id), ['1', '3']);
  assert.deepEqual(m.kindChips({rootId: 'r', folders, notes, folderOf}).map(c => [c.name, c.count]), [['전체', 4], ['상의', 2], ['하의', 1]]);
  assert.equal(m.kindOf('tt', 'r', folders), 't');
  assert.equal(m.kindOf('r', 'r', folders), null);
});

test('그림: <svg로 시작하는 글만, 48,000자까지, data: 주소로만 · 사진은 image 첨부 첫 장', () => {
  const svg = '<svg viewBox="0 0 10 10"><path d="M0 0"/></svg>';
  assert.equal(m.drawingOf({metadata: {wardrobe: {svg}}}), svg);
  assert.equal(m.drawingOf({metadata: {wardrobe: {svg: '<script>x</script>'}}}), null);
  assert.equal(m.drawingOf({metadata: {wardrobe: {svg: '<svg ' + 'a'.repeat(48000)}}}), null);
  assert.match(m.drawingSrc(svg), /^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  assert.equal(m.firstPhoto({attachments: [{mime_type: 'application/pdf', drive_file_id: 'a'}, {mime_type: 'image/png', drive_file_id: 'b'}]}).drive_file_id, 'b');
  assert.equal(m.firstPhoto({attachments: [{mime_type: 'image/png'}]}), null);
});

test('아이콘 모양·색: 종류 이름 낱말, 색 칸 항목 이름', () => {
  assert.equal(m.shapeOf('겉옷'), 'outer'); assert.equal(m.shapeOf('하의'), 'bottom'); assert.equal(m.shapeOf('운동화'), 'shoes');
  assert.equal(m.shapeOf('상의'), 'top'); assert.equal(m.shapeOf('뭔가'), 'hanger');
  const def = [{id: 'p_color001', name: '색', type: 'select', options: [{id: 'o_gray0001', name: '회색', color: 8}, {id: 'o_odd00001', name: '무지개', color: 1}]}];
  const fs = [F('r', null, '옷장', {props_def: def})];
  assert.deepEqual(m.colorOfItem({props: {p_color001: 'o_gray0001'}}, 'r', fs), {name: '회색', css: '#8d8f93'});
  assert.deepEqual(m.colorOfItem({props: {p_color001: 'o_odd00001'}}, 'r', fs), {name: '무지개', css: null});
  assert.equal(m.colorOfItem({props: {}}, 'r', fs), null);
});

test('옷장 틀: 칸 19개, 가격은 원 단위, 색 13가지, 상태 셋(정리 예정 = 끝 묶음)', () => {
  const def = templateDef(null, 'wardrobe', {getRandomValues: a => { for (let i = 0; i < a.length; i++) a[i] = Math.floor(Math.random() * 256); return a; }});
  assert.equal(def.length, 19);
  assert.equal(def.find(p => p.name === '가격').unit, '원');
  assert.equal(def.find(p => p.name === '색').options.length, 13);
  assert.deepEqual(def.find(p => p.name === '상태').options.map(o => [o.name, o.group]), [['입음', 'doing'], ['보관', 'todo'], ['정리 예정', 'done']]);
});

test('[자세히]: 보기 모양은 폴더 설정 한 칸(다른 설정 그대로), 예전 옷장에는 없는 칸만 더하고 지운 칸은 되살리지 않음, 한 줄 글', async () => {
  const m = await import('../app/note-wardrobe-model.mjs'), {templateDef, removeProp} = await import('../app/note-props-model.mjs');
  const f = {id:'r', parent_id:null, table_view:{cols:['p_abcdefgh'], wardrobe:{on:true, fit:true}, life:'wardrobe'}};
  const on = m.wardrobeLookView(f, 'detail');
  assert.deepEqual(on, {cols:['p_abcdefgh'], wardrobe:{on:true, fit:true, look:'detail'}, life:'wardrobe'});
  assert.equal(m.wardrobeLook({table_view:on}), 'detail'); assert.deepEqual(m.wardrobeLookView({table_view:on}, 'grid'), f.table_view); assert.equal(m.wardrobeLook(f), 'grid');
  const full = templateDef(null, 'wardrobe'), old = full.filter(p => !m.DETAIL_PROPS.includes(p.name)), root = {...f, props_def:old};
  const next = m.withDetailProps(root, [root]);
  assert.deepEqual(next.slice(0, old.length), old); assert.deepEqual(next.slice(old.length).map(p => p.name), [...m.DETAIL_PROPS]);
  assert.deepEqual(next.find(p => p.name === m.CONDITION).options.map(o => o.name), [...m.CONDITIONS]);
  assert.equal(m.withDetailProps({...root, props_def:full}, [{...root, props_def:full}]), null);
  const gone = {...root, props_def:removeProp(full, full.find(p => p.name === '실측').id)}; assert.equal(m.withDetailProps(gone, [gone]), null);
  const id = n => full.find(p => p.name === n).id, opt = full.find(p => p.name === '색').options[0];
  assert.deepEqual(m.detailLine({props:{[id('브랜드')]:'가상상회', [id('색')]:opt.id, [id('봄')]:true, [id('가을')]:true}}, full), ['가상상회', opt.name, '봄·가을']);
  assert.deepEqual(m.detailLine({props:null}, full), []);
});

test('핏·실측 칸: 종류에 맞는 칸만, 지운 칸은 안 되살림, 숫자 읽기, 한 줄', async () => {
  const M = await import('../app/note-wardrobe-model.mjs');
  assert.deepEqual(M.measureNames('니트'), ['어깨', '가슴 단면', '총장', '소매']); assert.deepEqual(M.measureNames('팬츠'), M.measureNames('하의')); assert.deepEqual(M.measureNames('신발'), []);
  const top = {id: 'f1', name: '셔츠', parent_id: null, props_def: null}, def = M.withMeasureProps(top, [top]);
  assert.deepEqual(def.map(p => p.name), ['핏', '어깨', '가슴 단면', '총장', '소매']); assert.deepEqual(def[0].options.map(o => o.name), ['끼임', '딱', '적당', '큼']);
  const cut = {...top, props_def: def.map(p => p.name === '소매' ? {...p, removed: true} : p)}; assert.equal(M.withMeasureProps(cut, [cut]), null);
  assert.equal(M.withMeasureProps({id: 'x', name: '소품', props_def: null}, []), null);
  assert.deepEqual(['47.5', ' 66 cm', '', '길다', '1000', '47~48'].map(M.parseMeasure), [47.5, 66, null, undefined, undefined, undefined]);
  assert.equal(M.measureText({props: {[def[1].id]: 47.5, [def[3].id]: 66}}, def, '셔츠'), '어깨 47.5 · 총장 66cm'); assert.equal(M.measureText({props: {}}, def, '셔츠'), '');
});
test('저장 답 합치기: 다른 기기가 적은 칸을 받고, 아직 안 보낸 칸은 남긴다', async () => {
  const {mergeSaved} = await import('../app/life-folders.mjs');
  const note = {updated_at: '1', props: {a: 1, b: 2, c: 3}};
  assert.deepEqual(mergeSaved(note, {updated_at: '2', props: {a: 9, d: 4}}, new Set(['b'])), {updated_at: '2', props: {a: 9, d: 4, b: 2}});
  assert.deepEqual(mergeSaved(note, {updated_at: '2'}).props, note.props); assert.equal(mergeSaved(note, null), note);
});

test('옷 구분 정보: 재질·핏·색 가운데 값이 있는 것만, 긴 재질은 줄이고, 칸이 없어도 빈 목록', async () => {
  const {traitsOf} = await import('../app/note-wardrobe-model.mjs');
  const props = [{id: 'm', name: '재질', type: 'text'}, {id: 'f', name: '핏', type: 'select', options: [{id: 'w', name: '큼'}]}, {id: 'c', name: '색', type: 'select', options: [{id: 'n', name: '남색'}]}];
  assert.deepEqual(traitsOf({props: {m: ' 면 ', f: 'w', c: 'n'}}, props), ['면', '핏 큼', '남색']);
  assert.deepEqual(traitsOf({props: {m: '', c: 'n'}}, props), ['남색']);
  assert.deepEqual(traitsOf({props: {f: 'gone'}}, props), []); assert.deepEqual(traitsOf({props: null}, props), []); assert.deepEqual(traitsOf({props: {m: '면'}}, []), []);
  const long = traitsOf({props: {m: '면 60% 폴리에스터 35% 폴리우레탄 5%'}}, props)[0]; assert.ok(long.endsWith('…') && long.length <= 21);
});

test('종류 낱말: 반팔·긴팔 티셔츠와 카라티는 상의, 신발·모자는 제 자리, 모자 폴더가 없으면 소품에', () => {
  for (const w of ['반팔티', '긴팔 티셔츠', '카라티', '폴로', '맨투맨']) assert.equal(m.shapeOf(w), 'top', w);
  for (const w of ['신발', '스니커즈', '로퍼']) assert.equal(m.shapeOf(w), 'shoes', w); for (const w of ['모자', '볼캡', '비니']) assert.equal(m.shapeOf(w), 'hat', w); assert.ok(m.SHAPE_PATHS.hat); assert.equal(m.shapeOf('가방'), 'acc');
});

test('지난 옷(요청 4851번): 옷 목록·종류 칩에서 빠지고, 산 값 → 판 값 한 줄과 합계는 적은 것만', async () => {
  const w = await import('../app/note-wardrobe-model.mjs'), {propsDef} = await import('../app/note-props-model.mjs');
  const def = propsDef([], [...w.CLOTH_PAST_PROPS, {name: '산 날', type: 'date'}, {name: '가격', type: 'number', unit: '원'}]), id = n => def.find(p => p.name === n).id, gone = {[id('보낸 사유')]: def[0].options[0].id};
  const folders = [{id: 'r', parent_id: null, name: '옷장', table_view: {life: 'wardrobe'}}, {id: 't', parent_id: 'r', name: '상의', props_def: def}], notes = [{id: 'a', title: '가', f: 't', props: gone}, {id: 'b', title: '나', f: 't', props: null}], at = {rootId: 'r', folders, notes, folderOf: n => n.f};
  const ids = past => w.wardrobeItems({...at, past}).map(x => x.note.id); assert.deepEqual([ids(null), ids(false), ids(true)], [['a', 'b'], ['b'], ['a']]);
  assert.deepEqual(w.kindChips({...at, past: false}).map(c => c.count), [1, 1]); assert.equal(w.isPastCloth(notes[0], folders), true); assert.equal(w.isPastCloth(notes[1], folders), false);
  const read = props => w.pastCloth({props: {...gone, ...props}}, w.clothProps('t', 'r', folders)), full = read({[id('산 날')]: '2025-03-05', [id('가격')]: 39000, [id('보낸 날')]: '2026-12-01', [id('판 값')]: 20000});
  assert.equal(w.dealText(full), '2025. 3. 5. · 39,000원 → 2026. 12. 1. · 20,000원'); assert.equal(w.dealText(read({[id('판 값')]: 0})), '→ 0원'); assert.equal(w.dealText(read({[id('가격')]: 5000})), '5,000원'); assert.equal(w.dealText(read({})), ''); assert.equal(w.dealText(read({[id('가격')]: 0, [id('판 값')]: 7000})), '0원 → 7,000원'); assert.equal(w.dealSum([read({[id('가격')]: 0})]), '산 값 0원');
  assert.equal(w.dealSum([full, read({[id('판 값')]: 5000})]), '산 값 39,000원 · 판 값 25,000원'); assert.equal(w.dealSum([read({[id('판 값')]: 5000})]), '판 값 5,000원'); assert.equal(w.dealSum([read({})]), '');
});

test('윗옷 종류 한 곳(요청 4873번): 종류 폴더 이름이 먼저, 가르지 못하는 폴더면 옷 이름, 셋 다 아니면 미드레이어 줄', async () => {
  const {topKindOf, clothKindOf, kindIconOf} = await import('../app/note-wardrobe-model.mjs');
  for (const n of ['가상 체크 셔츠', '가상 남방', '옥스포드 버튼다운', 'Linen Shirt', '시티 셔츠', '가상 블라우스']) assert.equal(topKindOf('상의', n), 'shirt', n);
  for (const n of ['가상 니트', '가상 카디건', '터틀넥', 'Wool Sweater']) assert.equal(topKindOf('상의', n), 'knit', n);
  for (const n of ['가상 티셔츠', '반팔 티', 'T-shirt', '가상 폴로', '히트텍 이너', '긴팔 티셔츠']) assert.equal(topKindOf('상의', n), 'tee', n);
  for (const n of ['스웨트셔츠', '스웨트 셔츠', 'sweatshirt', '가상 맨투맨', '가상 후디', '가상 유니폼', '가상 축구 셔츠', '가상 저지', '운동복 상의']) assert.equal(topKindOf('상의', n), 'tee', `${n} — 티셔츠·맨투맨 줄`);
  for (const n of ['가상 집업', '가상 후드집업', '가상 플리스', '가상 조끼', '']) assert.equal(topKindOf('상의', n), 'knit', `${n} — 미드레이어 줄`);
  assert.equal(topKindOf('셔츠', '가상 니트'), 'shirt', '종류 폴더가 셔츠면 이름보다 폴더'); assert.equal(topKindOf('니트 상의', '가상 셔츠'), 'knit'); assert.equal(topKindOf('티셔츠', ''), 'tee');
  assert.deepEqual(['겉옷', '하의', '신발', '모자', '소품', ''].map(k => clothKindOf(k, '가상 셔츠')), ['outer', 'bottom', 'shoes', 'hat', 'acc', 'hanger']);
  assert.equal(clothKindOf('상의', '가상 셔츠'), 'shirt'); assert.equal(kindIconOf('상의', '가상 티셔츠'), 'tee'); assert.equal(kindIconOf('', '가상 니트'), 'knit'); assert.equal(kindIconOf('', '가상 우산'), 'tee');
});

import {neckWordOf} from '../app/note-wardrobe-model.mjs';
test('목 모양을 말하는 낱말: 감싼 목·깃·깃 없음, 비슷하게 생긴 다른 말은 아님', () => {
  for (const n of ['가상 캐시미어 터틀넥', '가상 목폴라', '가상 목 폴라', '가상 폴라 니트', '폴라티', '가상 반폴라', '가상 지퍼 니트', '가상 하프지퍼 니트', '가상 풀집 니트', '가상 하프 집업', '가상 스탠드카라 니트', '가상 스탠드 칼라 니트', '가상 하이넥', '가상 mock neck knit', '집업 카디건']) assert.equal(neckWordOf(n), 'wrap', n);
  for (const n of ['가상 카라티', '가상 카라 티셔츠', '가상 피케 티셔츠', '가상 칼라 티셔츠', '가상 숄칼라 카디건', '가상 폴로 티셔츠', '가상 라운드카라 코트']) assert.equal(neckWordOf(n), 'collar', n);
  for (const n of ['가상 울 카디건', '가상 가디건', '가상 노카라 코트', '가상 무카라 코트', '가상 무칼라 재킷', '가상 노칼라 재킷', '가상 칼라리스 재킷', '가상 라운드 니트', '가상 브이넥 니트', '가상 crew neck']) assert.equal(neckWordOf(n), 'bare', n);
  for (const n of ['가상 카라멜 티셔츠', '가상 카라멜색 니트', '가상 칼라블록 티셔츠', '가상 칼라 블록 티', '가상 칼라풀 티', '가상 투칼라 티셔츠', '가상 폴라플리스', '가상 폴라 플리스', '가상 폴라텍 집', '가상 폴라베어 니트', '가상 폴로 니트', '가상 점퍼', '']) assert.equal(neckWordOf(n), '', n);
});

test('겉옷의 깃을 이름으로: 조끼라는 종류를 먼저 보고(집업 조끼도 깃 없음), 깃이라고 말하는 조끼만 깃 있음. 말이 없으면 모름', async () => {
  const {outerNeckOf} = await import('../app/note-wardrobe-model.mjs');
  for (const n of ['가상 패딩 조끼', '가상 베스트', '가상 퀼팅베스트', '가상 집업 조끼', '가상 down vest', '가상 질레', '가상 민소매 재킷', '가상 무카라 코트', '가상 울 카디건', '집업 카디건', '가상 노카라 조끼']) assert.equal(outerNeckOf(n), 'bare', n);
  for (const n of ['가상 카라 조끼', '가상 스탠드카라 베스트', '가상 코듀로이칼라 패딩 조끼', '가상 숄칼라 카디건', '가상 라운드카라 코트']) assert.equal(outerNeckOf(n), 'collar', n);
  for (const n of ['가상 후드 베스트', '가상 후드퀼팅베스트', '가상 후드 집업', '가상 hooded vest']) assert.equal(outerNeckOf(n), 'hood', n);
  for (const n of ['가상 점퍼', '가상 집업', '가상 베스트셀러 코트', '가상 하베스트 재킷', '가상 칼라블록 바람막이', '']) assert.equal(outerNeckOf(n), '', n);
});

// ---------- 입는 차례의 줄과 겹(설계 docs/design/wardrobe-layers.md 1절) ----------
test('줄과 겹: 셸·코트는 겉옷, 플리스·경량 패딩·조끼·니트는 미드레이어, 운동복·맨투맨은 티셔츠 줄', () => {
  const at = (k, n, set) => { const {row, part} = m.clothLayer(k, n, set); return part === row ? row : `${row}/${part}`; };
  for (const [k, n, want] of [['겉옷', '가상 하드쉘 재킷', 'outer'], ['겉옷', '가상 울 코트', 'outer'], ['겉옷', '가상 누빔 코트', 'outer'], ['겉옷', '가상 롱패딩', 'outer'], ['겉옷', '가상 패딩 집업', 'outer'], ['겉옷', '가상 초경량 바람막이', 'outer'], ['겉옷', '가상 재킷', 'outer'], ['패딩', '가상', 'outer'],
    ['겉옷', '가상 플리스 재킷', 'knit/mid'], ['겉옷', '가상 경량 패딩', 'knit/mid'], ['겉옷', '가상 패딩 조끼', 'knit/mid'], ['겉옷', '가상 퀼팅 재킷', 'knit/mid'], ['겉옷', '가상 울 가디건', 'knit/mid'], ['겉옷', '가상 니트 조끼', 'knit/mid'], ['상의', '가상 롱슬리브', 'tee/long'], ['상의', '가상 후드집업', 'knit/mid'], ['미드레이어', '가상', 'knit/mid'],
    ['상의', '가상 니트', 'knit'], ['상의', '가상 니트 조끼', 'knit'], ['상의', '가상 하프집업 니트', 'knit'], ['상의', '가상 가디건', 'knit'], ['가디건', '가상', 'knit'], ['상의', '가상 로고', 'knit'],
    ['상의', '가상 맨투맨', 'tee/sweat'], ['니트', '가상 맨투맨', 'tee/sweat'], ['니트', '가상 후디', 'tee/sweat'], ['맨투맨', '가상', 'tee/sweat'], ['니트·맨투맨', '가상 스웨트셔츠', 'tee/sweat'], ['니트·맨투맨', '가상 니트', 'knit'],
    ['상의', '가상 축구 유니폼', 'tee'], ['니트', '가상 유니폼', 'tee'], ['상의', '가상 러닝 셔츠', 'shirt'], ['상의', '가상 트레이닝 상의', 'tee'], ['상의', '가상 카라티', 'tee'], ['반팔 티셔츠', '가상', 'tee'], ['상의', '가상 긴팔 티셔츠', 'tee/long'], ['긴팔 티셔츠', '가상', 'tee/long'], ['상의', '가상 긴팔 히트텍', 'tee'],
    ['니트', '가상 긴팔 라운드', 'knit'], ['셔츠', '가상 맨투맨', 'shirt'], ['하의', '가상 플리스 바지', 'bottom'], ['신발', '가상 경량 운동화', 'shoes']]) assert.equal(at(k, n), want, `${k}/${n}`);
  // 사람이 고른 줄이 이긴다. 바지·신발에는 쓰지 않는다.
  assert.equal(at('겉옷', '가상 재킷', 'knit'), 'knit/mid'); assert.equal(at('겉옷', '가상 플리스', 'outer'), 'outer'); assert.equal(at('상의', '가상 맨투맨', 'knit'), 'knit'); assert.equal(at('상의', '가상 니트', 'tee'), 'tee/sweat'); assert.equal(at('하의', '가상 바지', 'tee'), 'bottom'); assert.equal(at('상의', '가상 니트', '없는 줄'), 'knit');
  assert.deepEqual([{}, {metadata: {wardrobe: {row: 'knit'}}}, {metadata: {wardrobe: {row: 'bottom'}}}, null].map(m.rowSet), ['', 'knit', '', '']);
  assert.equal(m.kindIconOf('겉옷', '가상 플리스 재킷'), 'outer'); assert.equal(m.kindIconOf('상의', '가상 맨투맨'), 'tee'); assert.equal(m.shapeOf('미드레이어'), 'top');
});
