// 옷장 시트 계산(app/wardrobe-sheet-model.mjs)과 저장 길(life-wardrobe-save.js saveWardrobeNote·life-wardrobe-data.js applySheet) — 화면 없는 시험. 자료는 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../app/wardrobe-sheet-model.mjs';
import {templateDef, propsDef} from '../app/note-props-model.mjs';
import {withMeasureProps, wardrobeSourceView, propNamed, clothPastProps, clothPastPlaces, clothProps, pastCloth, clothBackPatch, CLOTH_PAST_PROPS} from '../app/note-wardrobe-model.mjs';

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
test('바뀐 사진(요청 4857번): 내용 지문을 적고, 지문만 바뀌면 알림 없이 저장, 갈아 끼운 파일로 옮겨 잇고 시트 링크가 그대로인 동안 지킴', () => {
  const at = place(TOP), link = id => `https://drive.google.com/file/d/${id}/view`, NEW = PIC2.slice(0, -1) + 'Z', cell = {...KNIT, '사진': link(PIC2)}, news = (pics, links) => m.fileNews(pics, links), pics = v => [{id: PIC, name: 'K-01.png', ...(v ? {v} : {})}];
  const merge = (note, p, links, c = cell) => m.mergeItem(note, one(c, null, p), at, at, news(p, links)), note = row('가상 회색 니트', 't');
  const a = merge(note, pics('a1'), [{id: PIC2, v: 'p1'}]); assert.deepEqual(a.sheet.ver, {pic: 'a1', photo: 'p1'}); const n1 = again(note, a);
  assert.equal(merge(n1, pics('a1'), [{id: PIC2, v: 'p1'}]).same, true); const b = merge(n1, pics('a2'), [{id: PIC2, v: 'p1'}]); assert.deepEqual([b.changed, b.same, b.sheet.ver], [false, false, {pic: 'a2', photo: 'p1'}]);
  assert.equal(merge(n1, pics(''), undefined).same, true, '예전 서버 함수: 적어 둔 지문을 지우지 않음');
  const c = merge(n1, pics('a1'), [{id: PIC2, now: NEW, v: 'p9'}]); assert.deepEqual([c.sheet.photo, c.sheet.ver.photo, c.sheet.from, c.changed], [NEW, 'p9', {photo: PIC2}, true]); const n2 = again(n1, c);
  assert.equal(merge(n2, pics('a1'), [{id: NEW, v: 'p9'}]).same, true, '시트 칸은 아직 옛 링크'); assert.equal(merge(n2, pics('a1'), [{id: NEW, v: 'p9'}], {...KNIT, '사진': link(PIC)}).sheet.photo, PIC, '시트 링크를 바꾸면 그것으로');
  assert.equal(merge(n1, pics('a1'), [{id: PIC2, gone: true}]).sheet.photo, PIC2);
  const g = merge(note, pics('a1'), [{id: PIC2, gone: true}], {...KNIT, '그림': link(PIC2)}); assert.deepEqual([g.sheet.pic, g.sheet.from], [PIC, {pic: PIC2}], '영구 삭제된 그림 링크 → 코드 이름 그림');
});
test('같은 이름이 둘이면 가장 새 파일: 옛 파일을 안 지우고 또 올림·확장자만 다름·옛 파일 이름이 _OLD로 바뀜. 링크가 다른 파일로 바뀌면 그 링크', () => {
  const at = place(TOP), link = id => `https://drive.google.com/file/d/${id}/view`, f = (c, name, day, made = day) => ({id: 'dupFile' + c.repeat(18), name, v: c, time: `2026-12-0${day}T00:00:00Z`, at: `2026-12-0${made}T00:00:00Z`}), A = f('A', 'K-01.png', 1), B = f('B', 'K-01.jpg', 1, 5), C = f('C', '가상 다른 그림.png', 1);
  const merge = (cell, pics, note = null) => m.mergeItem(note, one({...KNIT, ...cell}, null, pics), note && at, at, m.fileNews(pics, [])), pic = (...a) => merge(...a).sheet.pic;
  for (const pics of [[A, B], [B, A]]) for (const cell of [{}, {'그림': 'K-01.png'}, {'그림': 'K-01'}, {'그림': link(A.id)}, {'그림': link(B.id)}]) assert.equal(pic(cell, pics), B.id, JSON.stringify(cell));
  assert.equal(merge({'사진': link(A.id)}, [A, B]).sheet.photo, B.id); assert.equal(pic({'그림': link(C.id)}, [A, B, C]), C.id, '이름이 다른 파일을 가리키는 링크가 이김');
  for (const name of ['K-01_OLD.png', 'k-01_old_v2.png']) { const old = {...A, name, at: '2026-12-09T00:00:00Z'}; for (const key of ['그림', '사진']) { const got = merge({[key]: link(A.id)}, [old, B]); assert.equal(got.sheet[key === '그림' ? 'pic' : 'photo'], B.id, name); } assert.equal(merge({'사진': link(A.id)}, [old]).sheet.photo, A.id, '새 파일이 없으면 그대로'); }
  // 시트 링크가 옛 파일인 채로 또 올려도 새것으로, 다시 읽어도 그대로, 링크를 새 파일로 바꿔도 그대로
  const first = merge({'그림': link(A.id)}, [A, B]), note = again(row('가상 회색 니트', 't'), first), D = f('D', 'K-01.png', 7); assert.deepEqual(first.sheet.from, {pic: A.id}); assert.equal(merge({'그림': link(A.id)}, [A, B], note).same, true); assert.equal(pic({'그림': link(A.id)}, [A, B, D], note), D.id); assert.equal(pic({'그림': link(B.id)}, [A, B], note), B.id);
  const wornOld = {...A, name: 'K-01-w_OLD_V2.png'}; assert.equal(one({...KNIT, '그림': link(A.id)}, null, [wornOld]).pic, null); assert.equal(one(KNIT, null, [wornOld]).wear, null);
});
test('서로 다른 옷의 사진 이름이 같아도 섞이지 않음: 살아 있는 링크가 이기고, 다른 옷이 쓰는 파일은 끼우지 않으며, 잘못 끼운 것도 링크로 되돌아옴', () => {
  const at = place(TOP), link = id => `https://drive.google.com/file/d/${id}/view`, id = c => 'samFile' + c.repeat(18), [A, B, C] = ['A', 'B', 'C'].map(id), f = (x, name, day) => ({id: x, name, v: x.at(-1), time: `2026-12-0${day}T00:00:00Z`, at: `2026-12-0${day}T00:00:00Z`});
  const run = (cells, {pics = [], links = [], had = {}} = {}) => { const items = m.readItems([HEAD, ...Object.entries(cells).map(([code, v]) => line({'코드': code, '제품명': code, '사진': link(v)}))], pics).items, notes = Object.entries(had).map(([code, s]) => row(code, 't', null, {wardrobe: {sheet: {code, last: {}, ...s}}})), news = m.fileNews(pics, links, {items, notes});
    return items.map(i => m.mergeItem(notes.find(n => n.title === i.code) || null, i, at, at, news).sheet).map(s => [s.photo.at(-1), s.from?.photo?.at(-1) || '']).join(' '); };
  for (const [a, b] of [['image.jpg', 'image.jpg'], ['1.jpg', '1.png']]) for (const pics of [[f(A, a, 1), f(B, b, 5)], [f(B, b, 5), f(A, a, 1)]]) assert.equal(run({'K-01': A, 'K-02': B}, {pics}), 'A, B,', a);
  assert.equal(run({'K-01': A}, {pics: [f(A, 'image.jpg', 1), f(B, 'image.jpg', 5)]}), 'A,');
  assert.equal(run({'K-01': A, 'K-02': B}, {pics: [f(A, 'image_OLD.jpg', 1), f(B, 'image.jpg', 5)]}), 'A, B,', '새 파일은 다른 옷의 것'); assert.equal(run({'K-01': A}, {pics: [f(A, 'image_OLD.jpg', 1), f(B, 'image.jpg', 5)], had: {'K-02': {photo: B}}}), 'A,', '다른 옷 노트에 이어짐');
  assert.equal(run({'K-01': A, 'K-02': C}, {pics: [f(A, 'image_OLD.jpg', 1), f(C, 'image_OLD_V2.jpg', 2), f(B, 'image.jpg', 5)]}), 'A, C,', '누구 것인지 모름'); assert.equal(run({'K-01': A}, {pics: [f(A, 'image_OLD.jpg', 1), f(B, 'image.jpg', 5)]}), 'B,A');
  // 서버가 시트를 보기 전에 끼우라고 했어도 시트가 다른 옷에 링크했으면 안 끼움
  assert.equal(run({'K-01': A, 'K-02': B}, {links: [{id: A, now: B, v: '2'}]}), 'A, B,'); assert.equal(run({'K-01': A}, {links: [{id: A, now: B, v: '2'}]}), 'B,A');
  // 잘못 끼운 것: 링크한 파일이 살아 있거나 다른 옷의 것이면 되돌아옴. 링크한 파일이 여전히 없으면 그대로
  const had = {'K-01': {photo: B, from: {photo: A}}}; assert.equal(run({'K-01': A}, {had, links: [{id: A, v: '1'}, {id: B, v: '2'}]}), 'A,'); assert.equal(run({'K-01': A, 'K-02': B}, {had, links: [{id: A, gone: true}, {id: B, v: '2'}]}), 'A, B,');
  assert.equal(run({'K-01': A}, {had, links: [{id: A, gone: true}, {id: B, v: '2'}]}), 'B,A'); assert.equal(run({'K-01': A}, {had, links: [{id: A, now: B, v: '2'}]}), 'B,A'); assert.equal(run({'K-01': A}, {had}), 'B,A', '이번에 못 물어본 파일');
});
test('작은 사본 다시 만들 파일: 적어 둔 지문과 다른 것(몰랐던 것도 한 번), 예전 서버 함수면 고친 시각으로', () => {
  const n = (sheet) => ({metadata: {wardrobe: {sheet: {code: 'K', ...sheet}}}}), id = c => 'picFile' + c.repeat(15), time = '2026-12-01T00:00:00Z';
  const news = m.fileNews([{id: id('A'), name: 'a.png', v: '1', time}, {id: id('B'), name: 'b.png', v: '2', time}, {id: id('C'), name: 'c.png', v: '3', time}, {id: id('P'), name: 'p.png', v: '9', time}], [{id: id('D'), now: id('E'), v: '5', time}]);
  assert.deepEqual(m.staleFiles([n({pic: id('A'), ver: {pic: '1'}}), n({pic: id('B'), ver: {pic: 'x'}}), n({pic: id('C')}), n({pic: id('D'), ver: {pic: '4'}}), n({photo: id('P'), ver: {photo: '8'}})], news), {changed: [id('B'), id('C'), id('D'), id('P')], ask: [], was: [{id: id('B'), ver: 'x', which: 'pic'}, {id: id('D'), ver: '4', which: 'pic'}, {id: id('P'), ver: '8', which: 'photo'}]});
  assert.deepEqual(m.staleFiles([n({pic: id('A'), ver: {pic: '1'}}), n({pic: id('C')})], m.fileNews([{id: id('A'), name: 'a.png', time}, {id: id('C'), name: 'c.png', time}])), {changed: [], ask: [{id: id('A'), time}, {id: id('C'), time}], was: []});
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
  const s = {sheet: 'sheetFileAAAAAAAAAAAAAAAAAA', folder: 'bad', stamp: m.READ_MARK + 'x', gone: ['a', 1]};
  assert.deepEqual(m.sourceOf({table_view: {wardrobe: {source: s}}}), {...s, folder: null, stamp: 'x', gone: ['a']}); assert.deepEqual(m.sourceValue({sheet: s.sheet, stamp: 'x'}), {sheet: s.sheet, stamp: 'a5:x'});
  assert.equal(m.sourceOf({table_view: {wardrobe: {source: {...s, stamp: '3|예전 앱이 적은 판'}}}}).stamp, '', '새 열을 모르던 앱이 적은 판이면 한 번 다시 읽는다'); assert.equal('stamp' in m.sourceValue({sheet: s.sheet, stamp: 'x'.repeat(98)}), false, '서버 상한 100자를 넘지 않는다'); assert.equal(m.sourceOf({table_view: {wardrobe: {source: {sheet: 'x'}}}}), null); assert.equal(m.sourceOf(null), null);
  assert.deepEqual(wardrobeSourceView({table_view: {cols: ['a'], life: 'wardrobe', wardrobe: {on: true, look: 'detail'}}}, m.sourceValue({sheet: s.sheet, gone: ['k-1', 'K-1']})), {cols: ['a'], life: 'wardrobe', wardrobe: {on: true, look: 'detail', source: {sheet: s.sheet, gone: ['K-1']}}});
  const id = await m.clothId('w', 'r', 'k-01'); assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/); assert.equal(id, await m.clothId('w', 'r', 'K-01 ')); assert.notEqual(id, await m.clothId('w2', 'r', 'K-01'));
});


// ---------- 지난 옷(요청 4851번): 처분·판 날·판 가격·처분 이유 ----------
const SOLD = {...KNIT, '처분': '당근', '판 날': '2026. 12. 1.', '판 가격': '20,000', '처분 이유': '안 입어서'}, SOLD_HEAD = [...HEAD, '처분', '판 날', '판 가격', '처분 이유'];
const PASTDEF = propsDef([], CLOTH_PAST_PROPS), WITH = f => ({...f, props_def: [...f.props_def, ...PASTDEF]}), TOP2 = WITH(TOP), BOTTOM2 = WITH(BOTTOM), CLOSET = [ROOT, TOP2, BOTTOM2];
const spot = f => ({id: f.id, name: f.name, defs: clothProps(f.id, 'r', CLOSET)});
test('지난 옷 열 읽기: 처분에 글이 있을 때만 네 칸, 열이 없는 시트·빈 처분은 예전과 같다', () => {
  const v = one(SOLD, SOLD_HEAD).values; assert.deepEqual([v['보낸 사유'], v['보낸 날'], v['판 값'], v['보낸 한마디']], ['당근', '2026-12-01', 20000, '안 입어서']);
  assert.deepEqual(one({...SOLD, '처분': ''}, SOLD_HEAD).values, one(KNIT).values); assert.deepEqual(one(SOLD).values, one(KNIT).values);
  const bare = one({...SOLD, '판 날': '작년', '판 가격': '몰라', '처분 이유': ''}, SOLD_HEAD).values; assert.deepEqual(['보낸 사유', '보낸 날', '판 값', '보낸 한마디'].map(k => bare[k]), ['당근', undefined, undefined, undefined]);
});
test('지난 옷: 시트의 0원은 값으로 들어가고 빈칸은 모름으로 남는다(판 가격이 비어도 처분이 있으면 지난 옷)', () => {
  const item = one({...SOLD, '가격': '0', '판 가격': ''}, SOLD_HEAD), got = m.mergeItem(null, item, null, spot(TOP2)), past = pastCloth({props: got.props}, spot(TOP2).defs); assert.deepEqual([past.reason, past.boughtPrice, past.price], ['당근', 0, null]);
  const free = m.mergeItem(null, one({...SOLD, '가격': '', '판 가격': '0원'}, SOLD_HEAD), null, spot(TOP2)), other = pastCloth({props: free.props}, spot(TOP2).defs); assert.deepEqual([other.boughtPrice, other.price], [null, 0]);
});
test('지난 옷 반영: 처음 한 번 옮기고, 앱에서 수정하거나 다시 옷장으로 되돌린 것은 시트가 다시 바꾸지 않는다', () => {
  const first = m.mergeItem(null, one(KNIT), null, spot(TOP2)), note = {title: first.title, props: first.props, metadata: {wardrobe: {sheet: first.sheet}}}; assert.equal(pastCloth(note, spot(TOP2).defs), null);
  const moved = m.mergeItem(note, one(SOLD, SOLD_HEAD), spot(TOP2), spot(TOP2)), sold = {...note, props: moved.props, metadata: {wardrobe: {sheet: moved.sheet}}};
  assert.equal(moved.changed, true); assert.deepEqual(pastCloth(sold, spot(TOP2).defs), {reason: '당근', day: '2026-12-01', memo: '안 입어서', price: 20000, boughtDay: '2026-03-05', boughtPrice: 39000});
  assert.equal(m.mergeItem(sold, one(SOLD, SOLD_HEAD), spot(TOP2), spot(TOP2)).same, true); assert.equal(m.mergeItem(sold, one(KNIT), spot(TOP2), spot(TOP2)).same, true, '시트 칸을 비워도 그대로');
  const price = PASTDEF.find(p => p.name === '판 값').id, mine = {...sold, props: {...sold.props, [price]: 25000}}; assert.equal(m.mergeItem(mine, one({...SOLD, '판 가격': '30000'}, SOLD_HEAD), spot(TOP2), spot(TOP2)).props[price], 25000);
  const props = {...sold.props}; for (const k of Object.keys(clothBackPatch(spot(TOP2).defs))) delete props[k];
  for (const v of [SOLD, {...SOLD, '처분': '나눔'}, {...SOLD, '판 가격': '1000'}]) { const again = m.mergeItem({...sold, props}, one(v, SOLD_HEAD), spot(TOP2), spot(TOP2)); assert.equal(pastCloth({props: again.props}, spot(TOP2).defs), null); }
  // 종류를 옮겨도 칸 id가 같아 지난 옷 그대로
  assert.equal(pastCloth(sold, spot(BOTTOM2).defs).reason, '당근');
});
test('이을 옷: 지난 옷은 코드·확실한 짝으로만 잇고, 묻는 목록에는 처분이 적힌 줄에만 나온다', () => {
  const now = {'이름': '니트', '종류': '상의', '브랜드': '', '색': '', '사이즈': ''}, rows = v => m.readItems([SOLD_HEAD, line({'코드': 'K-09', '제품명': '가상 니트', ...v}, SOLD_HEAD)]).items, plan = (v, past) => m.planItems(rows(v), [{id: 'a', code: null, past, now}]);
  assert.equal(plan({}, false).ask.length, 1); assert.equal(plan({}, true).fresh.length, 1); assert.equal(plan({'처분': '당근'}, true).ask.length, 1);
  assert.equal(m.planItems(rows({}), [{id: 'a', code: 'k-09', past: true, now}]).linked.length, 1);
});
test('칸 갖추기: 꽉 찬 옷장 폴더(20칸)는 두고 종류 폴더마다 같은 칸을, 사람이 만든 칸이 있으면 그것을 쓴다 · 새 사유는 모든 폴더에', async () => {
  globalThis.window ??= new EventTarget(); const {ensurePastCloth} = await import('../app/life-wardrobe-data.js');
  assert.equal(ROOT.props_def.length, 20); assert.deepEqual(clothPastPlaces('r', [ROOT, TOP, BOTTOM]), ['t', 'b']);
  const server = list => { let rows = structuredClone(list); const writes = [], rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, o = {}) => { if (path.includes('set_props_def')) { writes.push(o.body.p_id); rows = rows.map(f => f.id === o.body.p_id ? {...f, props_def: o.body.p_def} : f); return {ok: true, props_def: o.body.p_def}; } return rows; }}; return {rt, writes, rows: () => rows}; };
  const a = server([ROOT, TOP, BOTTOM].map((f, i) => ({workspace_id: 'w', sort_order: i, ...f}))), got = await ensurePastCloth('r', [ROOT, TOP, BOTTOM], {add: ['가상 교환']}, a.rt);
  assert.deepEqual(a.writes, ['t', 'b']); const of = id => got.find(f => f.id === id).props_def.filter(p => CLOTH_PAST_PROPS.some(w => w.name === p.name)); assert.equal(of('t').length, 4); assert.deepEqual(of('t'), of('b')); assert.deepEqual(of('t')[0].options.map(o => o.name), ['당근', '나눔', '버림', '가상 교환']);
  await ensurePastCloth('r', got, {add: ['당근']}, a.rt); assert.equal(a.writes.length, 2, '갖춘 뒤에는 쓰지 않는다');
  await assert.rejects(ensurePastCloth('r', got, {rename: [['당근', '나눔']]}, a.rt), /같은 이름/);
  const named = await ensurePastCloth('r', got, {rename: [['당근', '가상 장터']]}, a.rt); for (const id of ['t', 'b']) assert.equal(named.find(f => f.id === id).props_def.find(p => p.name === '보낸 사유').options[0].name, '가상 장터');
  const own = {...TOP, props_def: [...TOP.props_def, {id: 'p_mine0001', name: '판 값', type: 'number'}]}, b = server([ROOT, own, BOTTOM].map((f, i) => ({workspace_id: 'w', sort_order: i, ...f}))), kept = await ensurePastCloth('r', [ROOT, own, BOTTOM], {}, b.rt);
  assert.equal(clothPastProps('r', kept).find(p => p.name === '판 값').id, 'p_mine0001'); assert.equal(kept.find(f => f.id === 't').props_def.filter(p => p.name === '판 값').length, 1);
});

// ---------- 저장 길 ----------
test('saveWardrobeNote: 입은 날·그림·다른 칸은 그대로 두고 이음만 더하며, 그사이 바뀌었으면 다시 읽고 쓴다', async () => {
  globalThis.window ??= new EventTarget();
  const {saveWardrobeNote} = await import('../app/life-wardrobe-save.js');
  const note = {id: 'n1', title: '가', props: {p_abcd1234: 1}, updated_at: '2026-12-01T00:00:00Z', attachments: [{drive_file_id: 'mine'}], metadata: {folder_id: 't', folder: '상의', pinned_at: null, wardrobe: {worn: ['2026-12-02', '2026-12-01'], svg: '<svg/>'}}};
  const calls = []; let miss = 1;
  const rt = {context: {read: () => ({workspace: {id: 'w'}})}, api: async (path, o = {}) => { if (o.method !== 'PATCH') return [note]; calls.push([decodeURIComponent(path), o.body]); return miss-- > 0 ? [] : [{...note, ...o.body}]; }};
  const saved = await saveWardrobeNote('n1', () => ({title: '나', props: {p_abcd1234: 2}, wardrobe: {sheet: {code: 'K'}}, folder: null}), rt);
  assert.equal(calls.length, 2); assert.deepEqual(saved.metadata, {...note.metadata, wardrobe: {...note.metadata.wardrobe, sheet: {code: 'K'}}}); assert.equal('attachments' in calls[1][1], false);
  assert.match(calls[0][0], /updated_at=eq\.2026-12-01T00:00:00Z/); assert.match(calls[0][0], /worn->>0=eq\.2026-12-02.*worn->>2=is\.null/);
  miss = 9; await assert.rejects(saveWardrobeNote('n1', () => ({title: '나', props: null, wardrobe: {sheet: {}}}), rt), {code: 'note_changed'});
  calls.length = 0; await saveWardrobeNote('n1', () => null, rt); assert.equal(calls.length, 0);
});
