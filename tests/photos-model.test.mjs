// PHOTO-사진메뉴 1차: '사진' 메뉴의 순수 규칙(최신순 목록·날짜 머리줄·달력 대표 사진·여러 장 별표·지우기 되돌리기)과 화면 연결.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {EMPTY_STOP, validTab, TABS, TAB_TEXT, monthKey, prevMonth, nextMonth, parseMonth, monthItems, groupByDay, dayHead, applyFilter, calendarMonth, starPlan, takePhoto, putPhoto, setFolderOrderLook} from '../app/photos-model.mjs';
import {ITEMS, defaultLayout, pcOrder as pcOrderOf} from '../app/menu-model.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const month = () => ({days: {
  '2026-10-03': [{id: 'a', name: 'a.jpg', taken_at: '2026-10-03T01:00:00Z'}, {id: 'b', name: 'b.jpg', taken_at: '2026-10-03T05:00:00Z', approx: true}],
  '2026-10-27': [{id: 'c', name: 'c.jpg', taken_at: '2026-10-27T02:00:00Z'}],
  'bad-day': [{id: 'x'}],
}});

test('달 목록은 최신순 한 줄 목록이 되고, 날짜 머리줄로 묶인다', () => {
  const items = monthItems(month());
  assert.deepEqual(items.map(i => i.id), ['c', 'b', 'a']);
  assert.deepEqual(items[1], {kind: 'od', source: 'onedrive', key: 'b', id: 'b', day: '2026-10-03', name: 'b.jpg', taken_at: '2026-10-03T05:00:00Z', approx: true});
  assert.deepEqual(groupByDay(items).map(g => [g.day, g.items.length]), [['2026-10-27', 1], ['2026-10-03', 2]]);
  assert.deepEqual(monthItems(null), []);
  assert.equal(dayHead('2026-10-27'), '10월 27일 (화)');
  assert.equal(dayHead('nope'), '');
});

test('달 계산과 칩 이름', () => {
  assert.deepEqual(prevMonth({year: 2026, month: 0}), {year: 2025, month: 11});
  assert.deepEqual(nextMonth({year: 2026, month: 11}), {year: 2027, month: 0});
  assert.equal(monthKey(2026, 9), '2026-10');
  assert.deepEqual(parseMonth('2026-10'), {year: 2026, month: 9});
  assert.equal(parseMonth('2026-13'), null);
  assert.equal(validTab('calendar'), 'calendar');
  for (const t of ['folders', 'albums']) assert.equal(validTab(t), t);
  for (const t of ['map', '', null]) assert.equal(validTab(t), 'all', String(t));
  assert.equal(EMPTY_STOP, 24);
});

test('★ 거르기·달력 대표 사진(별표 있는 첫 장, 없으면 첫 장)', () => {
  const items = monthItems(month());
  const star = new Set(['b']), isStarred = i => star.has(i.id);
  assert.deepEqual(applyFilter(items, 'star', isStarred).map(i => i.id), ['b']);
  assert.equal(applyFilter(items, 'all', isStarred).length, 3);
  const cal = calendarMonth({year: 2026, month: 9}, month(), isStarred);
  assert.equal(cal.lead, 4, '2026-10-01은 목요일');
  assert.equal(cal.cells.length, 31);
  const d3 = cal.cells[2], d27 = cal.cells[26];
  assert.equal(d3.count, 2); assert.equal(d3.rep.id, 'b');
  assert.equal(calendarMonth({year: 2026, month: 9}, month()).cells[2].rep.id, 'a', '별표가 없으면 찍은 차례 첫 장');
  assert.equal(d27.count, 1); assert.equal(cal.cells[0].count, 0); assert.equal(cal.cells[0].rep, null);
});

test('여러 장 별표: 모두 별표면 모두 풀고, 아니면 안 된 것만 별표', () => {
  const items = monthItems(month()), on = new Set(['a']), isStarred = i => on.has(i.id);
  assert.deepEqual(starPlan(items, isStarred), {on: true, items: items.filter(i => i.id !== 'a')});
  const all = new Set(['a', 'b', 'c']);
  assert.deepEqual(starPlan(items, i => all.has(i.id)).on, false);
  assert.deepEqual(starPlan([], isStarred).on, true);
});

test('지우기는 달 목록에서 빼고 되돌리면 같은 자리로', () => {
  const data = month(), item = monthItems(data).find(i => i.id === 'a');
  const t = takePhoto(data, item);
  assert.deepEqual(data.days['2026-10-03'].map(p => p.id), ['b']);
  putPhoto(t); putPhoto(t);
  assert.deepEqual(data.days['2026-10-03'].map(p => p.id), ['a', 'b']);
  const only = takePhoto(data, monthItems(data).find(i => i.id === 'c'));
  assert.equal(data.days['2026-10-27'], undefined, '빈 날은 지운다');
  putPhoto(only); assert.deepEqual(data.days['2026-10-27'].map(p => p.id), ['c']);
  assert.equal(takePhoto(data, {id: 'zz', day: '2026-10-03'}), null);
  assert.equal(takePhoto(undefined, item), null);
});

test('메뉴 한 줄·화면 연결: [사진]은 [파일] 안 하위 줄(MENU125), 크게 보기·선택 모드·아이콘·[－][＋]는 공용 부품, 기기 저장 없음', () => {
  // MENU125(2026-12-17 사용자 결정 "사진은 파일 안으로"): [사진]은 메뉴 칸이 아니라 [파일] 칸 하위 줄 — 화면·주소(?view=photos)는 그대로.
  assert.equal(ITEMS.some(i => i.id === 'photos'), false);
  const filesItem = ITEMS.find(i => i.id === 'files');
  assert.ok(filesItem.group.includes('photos') && filesItem.sub.some(s => s.view === 'photos' && s.label === '사진' && s.feature === 'full_app'));
  assert.deepEqual(pcOrderOf(defaultLayout()).slice(3, 6), ['life', 'files', 'team'], 'MENU125: 폰·PC 순서는 홈·노트·일정·생활·파일·조직·사업 6칸');
  const screen = read('app/photos.js'), diary = read('app/diary.js'), strip = read('app/photo-strip.js');
  for (const part of ["from './photo-strip.js'", "from './select-mode.js'", "from './od-link.js'", "from './photo-grid-size.js'", "from './small-notice.js'"]) assert.ok(screen.includes(part), part);
  assert.ok(diary.includes("from './photo-strip.js'"), '일기도 같은 크게 보기');
  assert.doesNotMatch(diary, /class="diary-viewer-actions"/, '크게 보기 그리기는 photo-strip.js 한 곳');
  assert.match(strip, /\[data-diary-star\][^`]*\[data-diary-share\][^`]*\[data-od-delete\][^`]*\[data-diary-info\]|data-diary-star[\s\S]*data-diary-share[\s\S]*data-od-delete[\s\S]*data-diary-info/);
  const deviceStores = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'caches' + '\\.'].join('|'));
  for (const f of ['app/photos.js', 'app/photos-model.mjs', 'app/photo-strip.js']) assert.doesNotMatch(read(f), deviceStores, f);
  assert.match(read('app/view-loader.js'), /photos:\['\.\/diary\.css','\.\/od-link\.css','\.\/source-chips\.css','\.\/photos\.css'/);
  assert.match(read('app/app-router.js'), /photos:\['tab','pf'\]/);
  assert.match(read('app/index.html'), /data-nav-key="photos:v:photos::사진" data-view="photos" href="\.\/\?view=photos">사진<\/a>/);
});

// ---- PHOTO-사진메뉴 2차: 서버 library·months·days·휴지통과 결정 4~7 ----
import {FILTERS, validFilter, colsFor, stepPhotoCols, parsePhotoView, toItem, appendItems, newestFirst, durationLabel, monthBar, monthAt, monthCursor, dayCursor,
  calendarFromDays, chunks, dragRange, takeItems, putItems, COLS_RANGE} from '../app/photos-model.mjs';
import {odAuthUrlBack} from '../app/diary-onedrive.js';
import {validValue} from '../app/view-prefs.js';
import vm from 'node:vm';

test('거르기 네 가지·칸 수(폰 3~6·PC 5~12)·photo_view 읽기(결정 6)', () => {
  assert.deepEqual([...FILTERS], ['all', 'star', 'video', 'shot', 'alike']); // alike = 비슷한 사진(PHOTO-더하기 P4b)
  assert.equal(validFilter('video'), 'video'); assert.equal(validFilter('x'), 'all');
  assert.deepEqual(COLS_RANGE, {narrow: [3, 6], wide: [5, 12]});
  assert.equal(colsFor(false, null), 4); assert.equal(colsFor(true, null), 8);
  assert.equal(colsFor(false, 10), 6, 'PC에서 고른 값도 폰 범위로'); assert.equal(colsFor(true, 3), 5);
  assert.equal(stepPhotoCols(false, 3, 1), 3, '끝이면 그대로'); assert.equal(stepPhotoCols(false, 4, -1), 5); assert.equal(stepPhotoCols(true, 12, -1), 12);
  assert.deepEqual(parsePhotoView({filter: 'shot', cols: 7}), {filter: 'shot', cols: 7, sort: 'taken_desc', burst: true, cal: 'day'});
  assert.deepEqual(parsePhotoView({filter: 'bad', cols: 2}), {filter: 'all', cols: null, sort: 'taken_desc', burst: true, cal: 'day'});
  assert.deepEqual(parsePhotoView(null), {filter: 'all', cols: null, sort: 'taken_desc', burst: true, cal: 'day'});
  assert.equal(validValue('photo_view', {filter: 'video', cols: 12}), true);
  for (const bad of [{cols: 13}, {cols: 2}, {filter: 'x'}, {other: 1}, [], 'all', {cols: 4.5}]) assert.equal(validValue('photo_view', bad), false, JSON.stringify(bad));
});

test('서버 쪽 잇기(같은 id 한 번)·최신순·동영상 길이', () => {
  const a = toItem({id: 'a', day: '2026-10-05', taken_at: '2026-10-05T01:00:00Z', kind: 'video', duration_ms: 42000});
  assert.equal(a.video, true); assert.equal(a.key, 'a'); assert.equal(a.source, 'onedrive');
  const b = toItem({id: 'b', day: '2026-10-04', taken_at: '2026-10-04T01:00:00Z'});
  assert.deepEqual(appendItems([a], [a, b]).map(x => x.id), ['a', 'b']);
  assert.deepEqual([b, a].sort(newestFirst).map(x => x.id), ['a', 'b']);
  assert.equal(durationLabel(42000), '0:42'); assert.equal(durationLabel(3723000), '1:02:03'); assert.equal(durationLabel(null), '');
});

test('빠른 이동 막대: 최신 달부터 장수만큼 길이, 놓은 자리의 달, 그 달 끝 cursor(서울)', () => {
  const bar = monthBar({'2026-08': 1, '2026-10': 3, 'bad': 9});
  assert.deepEqual(bar.map(m => [m.key, m.label, m.from, m.to]), [['2026-10', '2026.10', 0, 0.75], ['2026-08', '2026.08', 0.75, 1]]);
  assert.equal(monthAt(bar, 0.1).key, '2026-10'); assert.equal(monthAt(bar, 0.8).key, '2026-08'); assert.equal(monthAt(bar, 2).key, '2026-08'); assert.equal(monthAt([], 0.5), null);
  assert.deepEqual(monthCursor('2026-09'), {t: '2026-09-30T15:00:00.000Z', id: '!'}, '10월 1일 0시(서울) 앞부터');
  assert.deepEqual(monthCursor('2026-12'), {t: '2026-12-31T15:00:00.000Z', id: '!'});
  assert.deepEqual(dayCursor('2026-10-05'), {t: '2026-10-05T15:00:00.000Z', id: '!'});
  assert.equal(monthCursor('x'), null); assert.equal(dayCursor('x'), null);
});

test('달력(서버 days): 장수·대표 1장(동영상 표시)', () => {
  const cal = calendarFromDays({year: 2026, month: 9}, {'2026-10-05': {count: 3, cover: {id: 'v', kind: 'video'}}});
  assert.equal(cal.lead, 4); assert.equal(cal.cells.length, 31);
  assert.equal(cal.cells[4].count, 3); assert.equal(cal.cells[4].rep.id, 'v'); assert.equal(cal.cells[4].rep.video, true);
  assert.equal(cal.cells[0].rep, null);
});

test('여러 장: 50장씩 나누기·끌어 고르기 범위·빼고 같은 자리로 되돌리기', () => {
  assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  assert.deepEqual(dragRange(['a', 'b', 'c', 'd'], 'c', 'a'), ['a', 'b', 'c']);
  assert.deepEqual(dragRange(['a', 'b'], 'a', 'z'), []);
  const list = ['a', 'b', 'c', 'd'].map(id => ({id}));
  const t = takeItems(list, ['b', 'd']);
  assert.deepEqual(t.rest.map(x => x.id), ['a', 'c']);
  assert.deepEqual(putItems(t.rest, t.taken).map(x => x.id), ['a', 'b', 'c', 'd']);
  assert.deepEqual(putItems(putItems(t.rest, t.taken), t.taken).map(x => x.id), ['a', 'b', 'c', 'd'], '두 번 되돌려도 한 번');
});

test('연결 뒤 사진 메뉴로(결정 5): state 꼬리 ~photos를 붙이고, 돌아오는 페이지가 떼어 사진 메뉴로 보낸다', () => {
  const url = 'https://login.microsoftonline.com/x/oauth2/v2.0/authorize?client_id=c&state=abc.def&scope=s';
  assert.equal(new URL(odAuthUrlBack(url, 'photos')).searchParams.get('state'), 'abc.def~photos');
  assert.equal(odAuthUrlBack(url, 'diary'), url, '일기는 그대로');
  assert.equal(odAuthUrlBack('not a url', 'photos'), 'not a url');
  const go = search => { let to = ''; vm.runInNewContext(read('app/onedrive-return.js'), {location: {search, replace: u => { to = u; }}, URLSearchParams}); return to; };
  assert.equal(go('?code=abc12345&state=abc.def~photos'), './?view=photos#onedrive_code=abc12345&onedrive_state=abc.def');
  assert.equal(go('?code=abc12345&state=abc.def'), './?view=diary#onedrive_code=abc12345&onedrive_state=abc.def');
  assert.equal(go('?error=access_denied&state=abc.def~photos'), './?view=photos#onedrive_error=access_denied');
  assert.equal(go('?code=abc12345&state=abc.def~other'), './?view=diary#onedrive_code=abc12345&onedrive_state=abc.def');
});

test('설정 창은 공용 부품 하나(결정 4): 일기·사진 메뉴가 od-settings.js를 함께 쓰고, 일기 안에 창 그리기가 남지 않는다', () => {
  const diary = read('app/diary.js'), screen = read('app/photos.js'), settings = read('app/od-settings.js');
  for (const f of [diary, screen]) assert.ok(f.includes("from './od-settings.js'"));
  assert.doesNotMatch(diary, /class="diary-od-modal"/); assert.match(settings, /class="diary-od-modal" data-od-modal/);
  assert.match(screen, /back:'photos'/);
  assert.doesNotMatch(screen, /KPTURouter\?\.go\?\.\('diary'\)/, '폴더 바꾸기 때문에 일기로 넘어가지 않는다');
  for (const act of ['odLibrary', 'odMonths', 'odDays', 'odMediaUrl', 'odDeleteMany', 'odTrashList', 'odTrashRestore', 'odTrashPurge']) assert.ok(screen.includes(act), act);
  assert.match(screen, /viewPrefs\.set\('photo_view'/);
  const deviceStores = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'caches' + '\\.'].join('|'));
  for (const f of ['app/od-settings.js', 'app/onedrive-return.js']) assert.doesNotMatch(read(f), deviceStores, f);
});

import {photoFolderRows, photoFolderTrail, photoSubfolders, photoMoveTargets, cleanPhotoFolderName, moveUndoGroups, cleanTagName, albumCards, folderErrorText, albumForSources, ALBUM_VIEWS, validAlbumView, stepAlbumView, albumPeriod} from '../app/photos-model.mjs';
const TREE = {top: {id: 'T', name: '카메라', count: 2, total: 9}, folders: [
  {id: 'B', name: '여행', parent_id: 'T', enabled: true, count: 3, total: 5}, {id: 'A', name: '2026', parent_id: 'T', enabled: true, count: 1, total: 2},
  {id: 'B1', name: '제주', parent_id: 'B', enabled: true, count: 2, total: 2}, {id: 'A1', name: '10월', parent_id: 'A', enabled: false, count: 1, total: 1},
]};

test('사진 메뉴 ② 폴더 나무: 맨 위 폴더 늘 열림, 열린 폴더만 펼침(이름순), 위치 줄, 옮길 곳(자기·자기 아래 빠짐)', () => {
  assert.deepEqual(photoFolderRows(TREE).map(r => [r.id, r.depth, r.kids, r.open]), [['T', 0, true, true], ['A', 1, true, false], ['B', 1, true, false]]);
  assert.deepEqual(photoFolderRows(TREE, id => id === 'B').map(r => r.id), ['T', 'A', 'B', 'B1']);
  assert.deepEqual(photoFolderRows(TREE, () => true).map(r => [r.id, r.indent]), [['T', 0], ['A', 1], ['A1', 2], ['B', 1], ['B1', 2]]);
  assert.deepEqual(photoFolderTrail(TREE, 'B1').map(f => f.name), ['카메라', '여행', '제주']);
  assert.deepEqual(photoSubfolders(TREE, 'T').map(f => f.id), ['A', 'B']);
  assert.deepEqual(photoMoveTargets(TREE, {moving: 'B'}).map(r => [r.id, r.current]), [['T', true], ['A', false], ['A1', false]]);
  assert.deepEqual(photoMoveTargets(TREE, {here: 'A'}).filter(r => r.current).map(r => r.id), ['A']);
  assert.deepEqual(photoFolderRows(null), []);
});

test('폴더·앨범 이름 규칙(서버와 같음)과 옮기기 되돌리기 묶음', () => {
  assert.equal(cleanPhotoFolderName(' 여행 '), '여행');
  for (const bad of ['', '  ', 'a/b', 'a:b', 'a|b', '끝.', '.Web2 휴지통', '.노조+ 휴지통', 'x'.repeat(201), 'a\u0001', 5]) assert.equal(cleanPhotoFolderName(bad), null, String(bad));
  assert.equal(cleanTagName('#제주'), '제주');
  assert.equal(cleanTagName('  가족  '), '가족');
  for (const bad of ['', '#', '제주 여행', 'a#b', 'x'.repeat(41), null]) assert.equal(cleanTagName(bad), null, String(bad));
  const g = moveUndoGroups([{id: 'p1', from: 'A'}, {id: 'p2', from: 'B'}, {id: 'p3', from: 'A'}, {id: 'p4', from: 'T'}, {id: 'p5', from: null}], 'T');
  assert.deepEqual([...g], [['A', ['p1', 'p3']], ['B', ['p2']]]);
  assert.equal(folderErrorText('onedrive_name_taken'), '같은 이름의 폴더가 이미 있어요.');
  assert.equal(folderErrorText('other'), '');
});

test('앨범 카드: 이름순, 장수, 대표 = 정한 대표(앨범 안일 때) → 가장 최근 날', () => {
  const tags = [{id: 't2', name: '여행', cover_key: 'gone'}, {id: 't1', name: '가족', cover_key: 'k1'}];
  const links = [{tag_id: 't1', item_key: 'k1', taken_day: '2026-01-01'}, {tag_id: 't1', item_key: 'k2', taken_day: '2026-05-01'},
    {tag_id: 't2', item_key: 'k3', taken_day: '2026-03-01'}, {tag_id: 't2', item_key: 'k4', taken_day: '2026-09-01'}];
  assert.deepEqual(albumCards(tags, links).map(c => [c.name, c.count, c.cover]), [['가족', 2, 'k1'], ['여행', 2, 'k4']]);
  assert.deepEqual(albumCards([{id: 'e', name: '빈', cover_key: null}], []), [{id: 'e', name: '빈', color: null, sort_order: null, count: 0, cover: null, phoneCover: null, keys: [], phoneKeys: [], odDays: [], phoneDays: []}]);
});

test('FOLDER-순서·색 ③-2: 앨범 카드는 색·정한 순서를 싣고, 정한 앨범이 앞·나머지는 이름순', () => {
  const tags = [{id: 'a', name: '가', color: 3, sort_order: 0}, {id: 'b', name: '나', color: 9, sort_order: 2048}, {id: 'c', name: '다', sort_order: 1024}, {id: 'd', name: '라'}];
  const cards = albumCards(tags, []);
  assert.deepEqual(cards.map(c => [c.name, c.color, c.sort_order]), [['다', null, 1024], ['나', null, 2048], ['가', 3, null], ['라', null, null]]);
});
test('FOLDER-순서·색 ③-2: 폴더 나무는 정한 순서(출처별)가 앞, 나머지 이름순', () => {
  const tree = {top: {id: 'T', name: '맨위'}, folders: [{id: 'a', name: '가', parent_id: 'T'}, {id: 'b', name: '나', parent_id: 'T'}, {id: 'c', name: '다', parent_id: 'T'}]};
  const orders = {'od:c': 1, 'od:a': 2, 'gd:b': 1};
  setFolderOrderLook((src, key) => orders[src + ':' + key] ?? null);
  try {
    assert.deepEqual(photoSubfolders(tree, 'T').map(f => f.id), ['c', 'a', 'b']);
    assert.deepEqual(photoSubfolders({...tree, src: 'gd'}, 'T').map(f => f.id), ['b', 'a', 'c']);
  } finally { setFolderOrderLook(null); }
  assert.deepEqual(photoSubfolders(tree, 'T').map(f => f.id), ['a', 'b', 'c']);
});

test('PHOTO-위쪽두줄앨범보기: 앨범 보기 세 단계 [－][＋]·기간 글자·켜진 출처만 기간', () => {
  assert.deepEqual(ALBUM_VIEWS, ['card', 'thumb', 'line']);
  assert.equal(validAlbumView('x'), 'card'); assert.equal(validAlbumView(undefined), 'card'); assert.equal(validAlbumView('line'), 'line');
  assert.equal(stepAlbumView('card', -1), 'thumb'); assert.equal(stepAlbumView('thumb', -1), 'line'); assert.equal(stepAlbumView('line', -1), 'line');
  assert.equal(stepAlbumView('line', 1), 'thumb'); assert.equal(stepAlbumView('thumb', 1), 'card'); assert.equal(stepAlbumView('card', 1), 'card');
  assert.equal(stepAlbumView(null, -1), 'thumb');
  assert.equal(albumPeriod('2026-10-01', '2026-10-31', '2026-10-06'), '10.1~10.31');
  assert.equal(albumPeriod('2025-10-01', '2025-10-31', '2026-10-06'), '2025.10.1~10.31', '올해가 아니면 해를 붙인다');
  assert.equal(albumPeriod('2026-10-05', '2026-10-05', '2026-10-06'), '10.5');
  assert.equal(albumPeriod('2025-12-30', '2026-01-02'), '2025.12.30~2026.1.2');
  assert.equal(albumPeriod('', ''), ''); assert.equal(albumPeriod('2026-10-05', '', '2026-10-06'), '10.5');
  const [c] = albumCards([{id: 't', name: '여행'}], [{tag_id: 't', item_key: 'O1', taken_day: '2026-10-20'}, {tag_id: 't', item_key: 'O2', taken_day: '2026-10-02'}, {tag_id: 't', source: 'phone', item_key: 'ms:1', taken_day: '2026-11-01'}, {tag_id: 't', item_key: 'O3'}]);
  assert.deepEqual(['from', 'to'].map(k => albumForSources(c, {onedrive: true, phone: true})[k]), ['2026-10-02', '2026-11-01']);
  assert.deepEqual(['from', 'to'].map(k => albumForSources(c, {onedrive: true})[k]), ['2026-10-02', '2026-10-20']);
  assert.deepEqual(['from', 'to'].map(k => albumForSources(c, {})[k]), ['', '']);
});

test('화면 연결: [폴더]·[앨범] 칩, 폴더 나무는 공용 줄 모양(folder-tree.css)·위치 줄(folder-path.mjs)·공용 메뉴(anchored-menu.js), 기기 저장 없음', () => {
  const js = read('app/photos.js'), loader = read('app/view-loader.js');
  // UI-보기탭드롭다운(11/10): 보기는 [사진 ▾] 고르기 상자 하나(이름은 photos-model.mjs TAB_TEXT).
  assert.match(js, /<select class="photos-view-select" data-photos-view aria-label="사진 보기"[^>]*>\$\{viewOptions\}<\/select>/);
  assert.match(js, /const viewOptions = TABS\.map\(v => `<option value="\$\{v\}">\$\{TAB_TEXT\[v\]\}<\/option>`\)/);
  assert.deepEqual(TABS.map(t => TAB_TEXT[t]), ['사진', '달력', '폴더', '앨범', '휴지통']);
  assert.match(js, /from '\.\/folder-path\.mjs'/);
  assert.match(js, /from '\.\/anchored-menu\.js'/);
  assert.match(js, /className:`photos-fx-row\$\{/); // UI-폴더목록한모양(S69-90): 사진 폴더 줄도 공용 줄(ftFolderRowHtml)
  assert.match(loader, /photos:\[[^\]]*'\.\/folder-tree\.css'/);
  assert.match(loader, /basket:\[[^\]]*'\.\/folder-tree\.css'/);
  assert.doesNotMatch(read('app/basket.css'), /^\.nx-main \{/m);
  const stores = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB'].join('|'));
  for (const f of ['app/photos.js', 'app/photo-tags.js']) assert.doesNotMatch(read(f), stores, f);
});

// PHOTO-연월이동(S49-5, 사용자 결정 A+B 둘 다): 연도 눈금·말풍선 글·연/월 칸.
import {yearLabels, monthLabelKo, yearTicks, RAIL_YEAR_GAP, RAIL_YEAR_LABEL_H} from '../app/photos-model.mjs';
test('연월 이동: 말풍선 글, 연도 눈금(해마다 한 번, 가장 최근 달 자리)', () => {
  assert.equal(monthLabelKo('2025-03'), '2025년 3월');
  assert.equal(monthLabelKo('bad'), '');
  const bar = monthBar({'2026-10': 3, '2026-08': 1, '2025-12': 2, '2025-03': 4, '2024-01': 10});
  const ticks = yearTicks(bar);
  assert.deepEqual(ticks.map(t => t.year), [2026, 2025, 2024]);
  assert.equal(ticks[0].from, 0);
  assert.ok(ticks[1].from > ticks[0].from && ticks[2].from > ticks[1].from);
  assert.deepEqual(yearTicks([]), []);
});
// PHOTO-연도막대겹침(S49-45): 막대 높이에 맞춰 겹치는 연도 글자는 생략한다.
test('연도 막대: 글자끼리 최소 간격, 몰린 해는 생략, 막대 안에 들어옴', () => {
  const months = {};
  for (let y = 2026; y >= 2001; y--) months[`${y}-06`] = y > 2010 ? 1 : 40;   // 앞(최근) 해는 사진이 적어 몰림
  const bar = monthBar(months);
  const labels = yearLabels(bar, 400);
  assert.ok(labels.length >= 1 && labels.length < 26);
  assert.equal(labels[0].year, 2026);
  // S71-64: 글자 사이가 붙어 보이지 않게 글자 높이보다 8px 넘게 띄운다.
  assert.ok(RAIL_YEAR_GAP - RAIL_YEAR_LABEL_H >= 8);
  for (let i = 1; i < labels.length; i++) assert.ok(labels[i].pos - labels[i - 1].pos >= RAIL_YEAR_GAP);
  for (const l of labels) assert.ok(l.pos >= 6 && l.pos <= 394);
  assert.equal(yearLabels(monthBar({'2026-10': 3, '2026-08': 1}), 300).length, 1);
  assert.deepEqual(yearLabels([], 300), []);
  assert.deepEqual(yearLabels(bar, 0), []);
});


// PHOTO-연속묶기: 묶음 계산(한 곳)·photo_view.burst 읽기·쓰기·검사
import {burstGroups, burstCellIds, burstSpan, BURST_GAP_MS, BURST_MIN, photoViewValue} from '../app/photos-model.mjs';
const shot = (id, at, extra = {}) => ({id, day: at.slice(0, 10), taken_at: at, source: 'onedrive', video: false, screenshot: false, approx: false, ...extra});
test('연속 사진 묶음: 2분 이내로 이어진 3장 이상만 묶고 대표는 화면 순서 첫 장', () => {
  assert.equal(BURST_GAP_MS, 120000); assert.equal(BURST_MIN, 3);
  const list = [shot('d', '2026-11-26T05:03:30Z'), shot('c', '2026-11-26T05:02:00Z'), shot('b', '2026-11-26T05:01:10Z'), shot('a', '2026-11-26T05:00:00Z'), shot('z', '2026-11-26T01:00:00Z')];
  const g = burstGroups(list);
  assert.deepEqual([...g.keys()], ['d', 'c', 'b', 'a']); // 이어 달리기: 첫 장과 끝 장 사이 3분 30초여도 한 묶음
  for (const id of ['d', 'c', 'b', 'a']) assert.deepEqual(g.get(id), {leader: 'd', size: 4, ids: ['d', 'c', 'b', 'a']});
  assert.equal(g.has('z'), false);
});
test('연속 사진 묶음: 2장·간격 초과·동영상·화면 캡처·짐작한 시각·다른 날·다른 출처는 묶지 않고, 묶음이 끊긴다', () => {
  const t = (m, s = 0) => `2026-11-26T05:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}Z`;
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(1))]).size, 0); // 2장
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(3)), shot('c', t(6))]).size, 0); // 간격 3분
  const mid = shot('v', t(1), {video: true});
  assert.equal(burstGroups([shot('a', t(0)), mid, shot('b', t(2)), shot('c', t(2, 30))]).size, 0); // 동영상이 사이에 끼면 끊김(a 홀로 · b·c 2장)
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(1), {screenshot: true}), shot('c', t(1, 30))]).size, 0);
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(1), {approx: true}), shot('c', t(1, 30))]).size, 0);
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(1), {source: 'phone'}), shot('c', t(1, 30))]).size, 0);
  assert.equal(burstGroups([shot('a', '2026-11-26T14:59:30Z'), shot('b', '2026-11-26T15:00:10Z', {day: '2026-11-27'}), shot('c', '2026-11-26T15:00:40Z', {day: '2026-11-27'})]).size, 0);
  assert.equal(burstGroups([shot('a', t(0)), shot('b', t(1)), shot('c', t(2)), shot('d', t(10)), shot('e', t(11)), shot('f', t(12))]).get('f').leader, 'd');
  assert.equal(burstGroups(null).size, 0); assert.equal(burstGroups([{id: 'x'}]).size, 0);
});
test('요청 #4179: 묶어 보는 중 칸 고르기 — 대표 칸은 묶음 사진 모두, 범위 끝이 대표면 묶음까지', () => {
  const list = [shot('s', '2026-11-26T08:00:00Z'), shot('d', '2026-11-26T05:03:00Z'), shot('c', '2026-11-26T05:02:00Z'), shot('b', '2026-11-26T05:01:00Z'), shot('z', '2026-11-26T01:00:00Z')];
  const g = burstGroups(list), order = list.map(x => x.id);
  assert.deepEqual(burstCellIds(g, 'd'), ['d', 'c', 'b']);
  assert.deepEqual(burstCellIds(g, 'c'), ['c']); // 숨은 칸(대표 아님)은 그 한 장
  assert.deepEqual(burstCellIds(g, 's'), ['s']); assert.deepEqual(burstCellIds(null, 'd'), ['d']);
  assert.deepEqual(burstSpan(order, 's', 'd', g), ['s', 'd', 'c', 'b']);
  assert.deepEqual(burstSpan(order, 'z', 'd', g).sort(), ['b', 'c', 'd', 'z']);
  assert.deepEqual(burstSpan(order, 's', 'x', g), []);
});
test('photo_view.burst: 기본 켜짐 · 끈 것만 저장 · 검사', () => {
  assert.equal(parsePhotoView({}).burst, true); assert.equal(parsePhotoView({burst: false}).burst, false); assert.equal(parsePhotoView({burst: 'x'}).burst, true);
  assert.deepEqual(photoViewValue({burst: true}), {filter: 'all'}); assert.deepEqual(photoViewValue({burst: false, cols: 5}), {filter: 'all', cols: 5, burst: false});
  assert.equal(validValue('photo_view', {burst: false}), true); assert.equal(validValue('photo_view', {burst: true, sort: 'name_asc'}), true);
  for (const bad of [{burst: 'no'}, {burst: 0}, {burst: null}]) assert.equal(validValue('photo_view', bad), false, JSON.stringify(bad));
});
