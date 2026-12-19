// 옷장 시트 계산(app/wardrobe-sheet-model.mjs)과 저장 길(basket-data.js saveWardrobeNote·life-wardrobe-data.js applySheet) — 화면 없는 시험. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/wardrobe-sheet-model.mjs';
import {templateDef, propsDef} from '../app/note-props-model.mjs';
import {withMeasureProps, wardrobeSourceView, propNamed} from '../app/note-wardrobe-model.mjs';

const HEAD = ['코드', '카테고리', '브랜드', '제품명', '색', '색 자세히', '사이즈', '핏', '계절', '재질', '두께', '가격', '산 날', '어깨', '가슴 단면', '총장', '소매', '허리 단면', '엉덩이 단면', '허벅지 단면', '밑위', '밑단', '특이사항', '사진', '그림'];
const line = (v, head = HEAD) => head.map(h => v[h] ?? '');
const KNIT = {'코드': 'K-01', '카테고리': '상의', '브랜드': '가상상회', '제품명': '가상 회색 니트', '색': '회색', '사이즈': 'L', '핏': '적당', '계절': '가을, 겨울', '가격': '39,000원', '산 날': '2026.3.5', '어깨': '47.5', '총장': '66cm'};
const one = (v, head, pics) => m.readItems([head || HEAD, line(v, head || HEAD)], pics).items[0];
const PIC = 'picFileAAAAAAAAAAAAAAAAAAAAAA', PIC2 = 'picFileBBBBBBBBBBBBBBBBBBBBBB';

const ROOT = {id: 'r', parent_id: null, name: '옷장', props_def: propsDef(templateDef(null, 'wardrobe'), [{name: '색 자세히', type: 'text'}]), table_view: {wardrobe: {on: true}, life: 'wardrobe'}};
const kind = (id, name) => { const f = {id, parent_id: 'r', name, props_def: null}; return {...f, props_def: withMeasureProps(f, [ROOT, f])}; };
const TOP = kind('t', '상의'), BOTTOM = kind('b', '하의');
const place = f => ({id: f.id, name: f.name, defs: [...ROOT.props_def, ...(f.props_def || [])]});
const val = (place, props, name) => { const p = propNamed(place.defs, name), v = props?.[p.id]; return p.type === 'select' ? p.options.find(o => o.id === v)?.name : v; };

test('시트 줄 읽기: 제목 차례가 바뀌거나 열이 빠지거나 모르는 열이 있어도 이름으로 찾는다', () => {
  const full = one(KNIT); assert.deepEqual(full.values, {'종류': '상의', '브랜드': '가상상회', '이름': '가상 회색 니트', '색': '회색', '사이즈': 'L', '핏': '적당', '계절': '가을·겨울', '가격': 39000, '산 날': '2026-03-05', '어깨': 47.5, '총장': 66});
  assert.deepEqual(one(KNIT, [...HEAD].reverse()).values, full.values);
  assert.deepEqual(one({...KNIT, '모르는 열': '무엇'}, ['모르는 열', '제품명', '코드']).values, {'이름': '가상 회색 니트'});
  assert.equal(one({...KNIT, ' 색자세히 ': '차콜빛', '총 장(cm)': '70'}, ['코드', ' 색자세히 ', '총 장(cm)']).values['색 자세히'], '차콜빛');
  const none = m.readItems([['제품명'], ['가상 옷']]); assert.equal(none.ready, false); assert.deepEqual(none.items, []);
  assert.deepEqual(m.readItems([]).items, []);
});
test('그림 폴더의 입은 그림·기준 몸: 새 옷이나 옷 그림이 되지 않고 그 코드의 옷에만 이어지며, 파일이 빠지면 이음도 빠진다', () => {
  const id = c => `wornFile${c.repeat(20)}`, wear = {id: id('W'), name: 'K-01-w.png', time: '2026-12-02T00:00:00Z', w: 1000, h: 1500}, body = {id: id('B'), name: 'BODY-01.png', time: '2026-12-01T00:00:00Z'}, pics = [body, wear, {id: id('X'), name: 'Z-09-w.png'}, {id: id('O'), name: 'K-01_OLD.png'}, {id: PIC, name: 'K-01.png'}];
  const got = m.readItems([HEAD, line(KNIT), line({'코드': 'K-02', '제품명': '가상 셔츠'})], pics); assert.deepEqual(got.items.map(i => [i.code, i.pic, i.wear, i.body]), [['K-01', PIC, wear.id, body.id], ['K-02', null, null, null]]); assert.equal(m.planItems(got.items).fresh.length, 2);
  for (const ref of ['K-01-w.png', `https://drive.google.com/file/d/${wear.id}/view`, 'BODY-01.png', body.id]) for (const cell of ['그림', '사진']) { const i = one({...KNIT, [cell]: ref}, null, pics); assert.deepEqual([i.pic, i.photo], [PIC, null], cell + ref); }
  const first = m.mergeItem(null, got.items[0], null, place(TOP)); assert.deepEqual([first.sheet.pic, first.sheet.wear, first.sheet.body], [PIC, wear.id, body.id]);
  const note = {title: first.title, props: first.props, metadata: {wardrobe: {sheet: first.sheet}}}; assert.equal(m.sheetFile(note, 'wear'), wear.id); assert.equal(m.mergeItem(note, got.items[0], place(TOP), place(TOP)).same, true);
  const less = m.mergeItem(note, one(KNIT, null, [{...wear, name: 'K-01-w_OLD.png'}, body]), place(TOP), place(TOP)); assert.deepEqual([less.changed, less.sheet.pic, less.sheet.wear, less.sheet.body], [true, PIC, undefined, undefined]);
});
test('시트 줄 읽기: 빈칸·모르는 핏·숫자 아닌 실측·없는 날짜는 그 칸만 빠진다', () => {
  assert.deepEqual(one({'코드': 'K-02', '제품명': '가상 셔츠', '핏': '루즈', '어깨': '약 47', '총장': '1234', '가격': '모름', '산 날': '2026-02-30', '계절': '아무 때', '색': ''}).values, {'이름': '가상 셔츠'});
  assert.equal(one({...KNIT, '어깨': '55.50000000000001'}).values['어깨'], 55.5);
  assert.equal(one({...KNIT, '산 날': '46086'}).values['산 날'], '2026-03-05');
  assert.equal(one({...KNIT, '계절': '사계절'}).values['계절'], '봄·여름·가을·겨울');
  assert.equal([...one({...KNIT, '특이사항': '가'.repeat(900)}).values['특이사항']].length, 200);
});
test('코드: 없는 줄은 세기만, 같은 코드 두 줄이면 먼저 나온 줄, 500줄까지', () => {
  const got = m.readItems([HEAD, line(KNIT), line({...KNIT, '코드': 'k-01 ', '제품명': '둘째'}), line({...KNIT, '코드': ''}), line({}), line({...KNIT, '코드': '<b>'})]);
  assert.deepEqual([got.items.length, got.items[0].values['이름'], got.twice, got.noCode], [1, '가상 회색 니트', 1, 2]);
  assert.equal(m.readItems([HEAD, ...Array.from({length: 600}, (_, i) => line({...KNIT, '코드': 'A-' + i}))]).items.length, 500);
});
test('그림·사진: 파일 이름 = 코드, 칸에 적은 이름·드라이브 링크. 다른 주소는 버림', () => {
  const pics = [{id: PIC, name: 'k-01.PNG'}, {id: PIC2, name: '가상 사진.jpg'}, {id: '짧음', name: 'K-03.png'}];
  assert.deepEqual([one(KNIT, null, pics).pic, one({...KNIT, '사진': '가상 사진.jpg'}, null, pics).photo], [PIC, PIC2]);
  assert.equal(one({...KNIT, '그림': `https://drive.google.com/file/d/${PIC2}/view?usp=sharing`}, null, pics).pic, PIC2);
  assert.equal(one({...KNIT, '사진': `https://drive.google.com/open?id=${PIC2}`}).photo, PIC2);
  for (const bad of ['https://example.invalid/d/' + PIC, 'javascript:alert(1)', `https://drive.google.com.evil.invalid/d/${PIC}/`]) assert.equal(one({...KNIT, '사진': bad}).photo, null, bad);
  assert.equal(one({...KNIT, '코드': 'K-03'}, null, pics).pic, null);
});
test('종류·색 낱말: 같은 이름 → 같은 계열 → 모르면 건드리지 않음', () => {
  const kinds = [{id: 't', name: '상의'}, {id: 'b', name: '하의'}, {id: null, name: '겉옷'}];
  assert.equal(m.kindFor('니트', kinds).id, 't'); assert.equal(m.kindFor('코트', kinds).name, '겉옷'); assert.equal(m.kindFor('잠옷 세트', kinds), null); assert.equal(m.kindFor('', kinds), null);
  const color = propNamed(ROOT.props_def, '색'); assert.deepEqual(['회색', '네이비', '보라', '무지개'].map(c => m.colorName(color, c)), ['회색', '남색', undefined, undefined]);
});

const row = (title, folder, props = null, metadata = {}) => ({id: 'n1', title, props, metadata: {folder_id: folder, ...metadata}});
const again = (note, got) => ({...note, title: got.title, props: got.props, metadata: {...note.metadata, wardrobe: {...note.metadata.wardrobe, sheet: got.sheet}}});
test('새 옷: 모든 칸과 이음이 한 번에. 모르는 색은 비워 두고, 이름이 없으면 브랜드·종류로', () => {
  const got = m.mergeItem(null, one({...KNIT, '색': '무지개'}, null, [{id: PIC, name: 'K-01.png'}]), null, place(TOP)), at = place(TOP);
  assert.equal(got.title, '가상 회색 니트'); assert.equal(val(at, got.props, '핏'), '적당'); assert.equal(val(at, got.props, '어깨'), 47.5); assert.equal(val(at, got.props, '색'), undefined);
  assert.deepEqual(['봄', '여름', '가을', '겨울'].map(s => val(at, got.props, s)), [undefined, undefined, true, true]);
  assert.equal(got.sheet.code, 'K-01'); assert.equal(got.sheet.pic, PIC); assert.equal(got.sheet.last['가격'], 39000); assert.equal('색' in got.sheet.last, false);
  assert.equal(m.mergeItem(null, one({'코드': 'K-9', '브랜드': '가상상회', '카테고리': '상의'}), null, place(TOP)).title, '가상상회 상의');
  assert.equal(m.mergeItem(null, one({'코드': 'K-9'}), null, place(TOP)).title, 'K-9');
});
test('처음 잇기: 비어 있는 칸만 채우고 이미 적은 칸·이름은 그대로, 다음에 읽어도 그대로', () => {
  const at = place(TOP), price = propNamed(at.defs, '가격').id, note = row('내가 쓴 이름', 't', {[price]: 41000}, {wardrobe: {worn: ['2026-12-01']}});
  const a = m.mergeItem(note, one(KNIT), at, at); assert.equal(a.title, '내가 쓴 이름'); assert.equal(a.props[price], 41000); assert.equal(val(at, a.props, '브랜드'), '가상상회'); assert.equal(a.changed, true);
  const b = m.mergeItem(again(note, a), one({...KNIT, '가격': '50000', '제품명': '새 이름'}), at, at); assert.equal(b.props[price], 41000); assert.equal(b.title, '내가 쓴 이름');
});
test('다시 읽기: 같으면 쓸 것 없음, 시트에서 바뀐 칸만 바꾸고 사람이 수정하거나 지운 칸은 덮지 않음, 빈 시트 칸은 지우지 않음', () => {
  const at = place(TOP), first = m.mergeItem(null, one(KNIT), null, at), note = again(row('', 't'), first);
  assert.equal(m.mergeItem(note, one(KNIT), at, at).same, true);
  const shuffled = JSON.parse(JSON.stringify(note)); shuffled.metadata.wardrobe.sheet.last = Object.fromEntries(Object.entries(shuffled.metadata.wardrobe.sheet.last).reverse());
  assert.equal(m.mergeItem(shuffled, one(KNIT), at, at).same, true, '서버가 열쇠 차례를 바꿔도 같은 값');
  const id = name => propNamed(at.defs, name).id, mine = {...note, props: {...note.props, [id('사이즈')]: 'XL', [id('애착템')]: true}}; delete mine.props[id('어깨')];
  const got = m.mergeItem(mine, one({...KNIT, '사이즈': 'M', '어깨': '48', '가격': '30000', '총장': '', '계절': '봄'}), at, at);
  assert.equal(val(at, got.props, '사이즈'), 'XL'); assert.equal(val(at, got.props, '어깨'), undefined); assert.equal(val(at, got.props, '가격'), 30000); assert.equal(val(at, got.props, '총장'), 66);
  assert.equal(got.props[id('애착템')], true); assert.deepEqual(['봄', '가을'].map(s => val(at, got.props, s)), [true, undefined]);
});
test('종류: 시트가 바꾸면 옮기며 값이 따라가고, 사람이 옮겼으면 그대로 두되 새 종류의 실측은 채운다', () => {
  const t = place(TOP), b = place(BOTTOM), note = again(row('', 't'), m.mergeItem(null, one(KNIT), null, t));
  const moved = m.mergeItem(note, one({...KNIT, '카테고리': '하의', '총장': '101', '밑단': '20'}), t, b); assert.equal(moved.kind.id, 'b'); assert.equal(moved.sheet.at, 'b');
  assert.deepEqual([val(b, moved.props, '총장'), val(b, moved.props, '밑단'), val(b, moved.props, '핏')], [101, 20, '적당']);
  const hand = {...note, metadata: {...note.metadata, folder_id: 'b'}}, kept = m.mergeItem(hand, one(KNIT), b, t); assert.equal(kept.kind, null); assert.equal(val(b, kept.props, '총장'), 66);
});
test('그림: 사라져 보여도 이음은 남고, 새 파일이면 바뀐다', () => {
  const at = place(TOP), note = again(row('', 't'), m.mergeItem(null, one(KNIT, null, [{id: PIC, name: 'K-01.png'}]), null, at));
  assert.equal(m.sheetFile(note, 'pic'), PIC); assert.equal(m.mergeItem(note, one(KNIT), at, at).sheet.pic, PIC);
  const next = m.mergeItem(note, one(KNIT, null, [{id: PIC2, name: 'K-01.png'}]), at, at); assert.equal(next.sheet.pic, PIC2); assert.equal(next.changed, true);
  assert.equal(m.sheetFile({metadata: {wardrobe: {sheet: {code: 'a', pic: '../x'}}}}, 'pic'), null);
});

const cloth = (id, now, code = null) => ({id, code, now: {'이름': '', '종류': '상의', '브랜드': '', '색': '', '사이즈': '', ...now}});
const plan = (items, clothes, gone) => { const p = m.planItems(items, clothes, gone); return {linked: p.linked.map(x => [x.item.code, x.id]), fresh: p.fresh.map(x => x.code), ask: p.ask.map(x => [x.item.code, x.ids])}; };
test('잇기: 코드가 먼저, 처음에는 이름·브랜드·색·사이즈로 확실히 한 벌일 때만 저절로', () => {
  const it = one(KNIT), full = {'이름': '가상 회색 니트', '브랜드': '가상상회', '색': '회색', '사이즈': 'L'};
  assert.deepEqual(plan([it], [cloth('x', {'이름': '전혀 다름'}, 'k-01'), cloth('a', full)]), {linked: [['K-01', 'x']], fresh: [], ask: []});
  assert.deepEqual(plan([it], [cloth('a', full), cloth('b', {'이름': '다른 바지', '종류': '하의'})]).linked, [['K-01', 'a']]);
  assert.deepEqual(plan([it], [cloth('a', {...full, '이름': '가상상회 가상 회색니트'})]).linked, [['K-01', 'a']], '이름 앞 브랜드·띄어쓰기 차이');
  // 애매한 것은 새로 만들지도 저절로 잇지도 않는다
  assert.deepEqual(plan([it], [cloth('a', full), cloth('b', full)]).ask.map(a => a[0]), ['K-01'], '똑같은 옷이 두 벌');
  assert.deepEqual(plan([it, one({...KNIT, '코드': 'K-02'})], [cloth('a', full)]).ask.map(a => a[0]), ['K-01', 'K-02'], '시트에 똑같은 줄이 둘');
  assert.deepEqual(plan([it], [cloth('a', {'이름': '가상 회색 니트'})]).ask, [['K-01', ['a']]], '이름만 같음');
  assert.deepEqual(plan([it], [cloth('a', {...full, '사이즈': 'M'})]).ask, [['K-01', ['a']]], '사이즈가 다름');
  assert.deepEqual(plan([it], [cloth('a', {'이름': '울 스웨터', '색': '회색'})]).ask, [['K-01', ['a']]], '이름이 달라도 어긋나는 칸이 없음');
  // 닮은 옷이 없을 때만 새 옷
  assert.deepEqual(plan([it], [cloth('a', {...full, '이름': '청바지', '종류': '하의'}), cloth('b', {'이름': '흰 셔츠', '브랜드': 'B상점', '색': '흰색', '사이즈': 'M'})]).fresh, ['K-01']);
  assert.deepEqual(plan([it], [], ['k-01']), {linked: [], fresh: [], ask: []}, '앱에서 삭제한 코드는 다시 만들지 않음');
  assert.deepEqual(plan([it], [cloth('a', full, 'K-01')], ['K-01']).linked, [['K-01', 'a']], '되살린 옷은 그대로 이어짐');
});
test('잇기: 앱 이름에 색·사이즈·괄호 글이 붙고 사이즈 표기가 달라도 한 벌뿐이면 저절로, 똑같은 두 벌만 묻는다', () => {
  const HEAD2 = ['코드', '제품명', '브랜드', '색', '사이즈', '카테고리'], L = t => t.split('|');
  const items = m.readItems([HEAD2, L('A-01|와이드 치노 팬츠|가상유니|회색|82.0|하의'), L('A-02|와이드 치노 팬츠|가상유니|갈색|82.0|하의'), L('A-03|와이드 치노 팬츠 (#1)|가상유니|베이지|82.0|하의'), L('A-04|와이드 치노 팬츠 (#2)|가상유니|베이지|82.0|하의'),
    L('A-05|워크 팬츠 (치노)|가상칼|베이지|33.0|하의'), L('A-06|워크 팬츠 (치노)|가상칼|베이지|34.0|하의'), L('A-07|케이블 니트|가상폴로|검정|L|니트'), L('A-08|캐시미어 크루넥 니트|가상유니|검정|L|니트')]).items;
  assert.equal(items[0].values['사이즈'], '82', '숫자로 온 82.0은 82');
  const at = (id, n, b, c, s, k) => cloth(id, {'이름': n, '브랜드': b, '색': c, '사이즈': s, '종류': k});
  assert.deepEqual(plan(items, [at('gray', '와이드 치노 팬츠 차콜', '가상유니', '회색', '82', '하의'), at('brown', '와이드 치노 팬츠 갈색', '가상유니', '갈색', '82', '하의'), at('b1', '와이드 치노 팬츠 베이지 #1', '가상유니', '베이지', '82', '하의'), at('b2', '와이드 치노 팬츠 베이지 #2', '가상유니', '베이지', '82', '하의'),
    at('w33', '워크 팬츠(치노) 베이지 33', '가상칼', '베이지', '33인치', '하의'), at('w34', '워크 팬츠(치노) 베이지 34', '가상칼', '베이지', '34인치', '하의'), at('black', '케이블 니트 블랙', '가상폴로', '검정', 'L', '니트')]),
  {linked: [['A-01', 'gray'], ['A-02', 'brown'], ['A-05', 'w33'], ['A-06', 'w34'], ['A-07', 'black']], fresh: ['A-08'], ask: [['A-03', ['b1', 'b2']], ['A-04', ['b1', 'b2']]]});
});
test('연결 설정: 모양 검사, 다른 보기 설정은 남김 · 같은 코드는 늘 같은 노트 id', async () => {
  const s = {sheet: 'sheetFileAAAAAAAAAAAAAAAAAA', folder: 'bad', stamp: 'x', gone: ['a', 1]};
  assert.deepEqual(m.sourceOf({table_view: {wardrobe: {source: s}}}), {...s, folder: null, gone: ['a']}); assert.equal(m.sourceOf({table_view: {wardrobe: {source: {sheet: 'x'}}}}), null); assert.equal(m.sourceOf(null), null);
  assert.deepEqual(wardrobeSourceView({table_view: {cols: ['a'], life: 'wardrobe', wardrobe: {on: true, look: 'detail'}}}, m.sourceValue({sheet: s.sheet, gone: ['k-1', 'K-1']})), {cols: ['a'], life: 'wardrobe', wardrobe: {on: true, look: 'detail', source: {sheet: s.sheet, gone: ['K-1']}}});
  const id = await m.clothId('w', 'r', 'k-01'); assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); assert.equal(id, await m.clothId('w', 'r', 'K-01 ')); assert.notEqual(id, await m.clothId('w2', 'r', 'K-01'));
});

// ---------- 저장 길 ----------
test('saveWardrobeNote: 입은 날·그림·다른 칸은 그대로 두고 이음만 더하며, 그사이 바뀌었으면 다시 읽고 쓴다', async () => {
  globalThis.window ??= new EventTarget();
  const {saveWardrobeNote} = await import('../app/basket-data.js');
  const note = {id: 'n1', title: '가', props: {p_abcd1234: 1}, updated_at: '2026-12-01T00:00:00Z', attachments: [{drive_file_id: 'mine'}], metadata: {folder_id: 't', folder: '상의', pinned_at: null, wardrobe: {worn: ['2026-12-02', '2026-12-01'], svg: '<svg/>'}}};
  const calls = []; let miss = 1;
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, o = {}) => { if (o.method !== 'PATCH') return [note]; calls.push([decodeURIComponent(path), o.body]); return miss-- > 0 ? [] : [{...note, ...o.body}]; }};
  const saved = await saveWardrobeNote('n1', () => ({title: '나', props: {p_abcd1234: 2}, wardrobe: {sheet: {code: 'K'}}, folder: null}), rt);
  assert.equal(calls.length, 2); assert.deepEqual(saved.metadata, {...note.metadata, wardrobe: {...note.metadata.wardrobe, sheet: {code: 'K'}}}); assert.equal('attachments' in calls[1][1], false);
  assert.match(calls[0][0], /updated_at=eq\.2026-12-01T00:00:00Z/); assert.match(calls[0][0], /worn->>0=eq\.2026-12-02.*worn->>2=is\.null/);
  miss = 9; await assert.rejects(saveWardrobeNote('n1', () => ({title: '나', props: null, wardrobe: {sheet: {}}}), rt), {code: 'note_changed'});
  calls.length = 0; await saveWardrobeNote('n1', () => null, rt); assert.equal(calls.length, 0);
});
