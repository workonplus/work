import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {visibleMarks, marksNewsOn, NEWS_HL, NEWS_SAVED, isNewsAt, SAVED_KINDS, keepSavedKind, filterSavedKind, savedEntries, savedKind, savedLine, newsSearch, searchHead, HL_GROUPS, hlGroup, hlGroupsPresent, keepHlGroup, hlRowsOf} from '../app/note-news-marks-model.mjs';
import {sourceTag} from '../app/text-highlights-model.mjs';
import {OUTSIDE, RECENT} from '../app/note-tree.mjs';
// S62-13 NOTE-News밑줄보관보기: 노트 'News에서' 두 줄의 순수 계산 + 구조 약속(복사본·기기 저장·새 읽기 길 없음). 글은 모두 가상.
const ID = n => `a7000000-0000-4000-8000-00000000000${n}`;
// SVN1(요청 이슈 3985): 저장한 글 칸의 줄 = 읽기 › 저장한 글과 같은 표(app_reading_items) 줄. 셋째 줄은 폰 공유하기로 넣은 줄(원래 글 연결 없음).
const rows = [
  {id: ID(5), url: 'https://example.org/p1', title: '가상 증언 모음', site: 'example.org', saved_at: '2026-10-05T03:00:00Z', outside_article_id: ID(1)},
  {id: ID(6), url: 'https://example.org/a', title: '가상 철도 기사', site: 'example.org', saved_at: '2026-10-04T02:00:00Z', news_article_id: ID(2)},
  {id: ID(7), url: 'https://news.example.com/x/1', title: '가상 공유 글', site: 'news.example.com', saved_at: '2026-12-10T00:30:00Z', news_article_id: null, outside_article_id: null},
];
const saved = savedEntries(rows);
const hl = [{id: ID(3), quote: '가상 점검 인력', memo: '국감', source_title: '가상 철도 기사', source_media: '가상일보'}, {id: ID(4), quote: '다른 글', memo: null, source_title: '예산', source_media: '가상뉴스'}];

test('자리 값은 폴더 없음·최근과 겹치지 않는다', () => {
  assert.ok(isNewsAt(NEWS_HL) && isNewsAt(NEWS_SAVED));
  assert.ok(!isNewsAt(OUTSIDE) && !isNewsAt(RECENT) && !isNewsAt(null) && !isNewsAt(ID(1)));
});
test('저장한 글 거르기 [전체|뉴스|사회운동 글|직접 넣은 글] — 저장한 글 목록과 같은 줄·같은 차례(저장한 날 새 것이 위)', () => {
  assert.deepEqual(SAVED_KINDS.map(k => k.label), ['전체', '뉴스', '사회운동 글', '직접 넣은 글']);
  assert.equal(keepSavedKind('zzz'), 'all');
  assert.deepEqual(saved.map(e => e.key), [ID(7), ID(5), ID(6)]);
  assert.deepEqual(saved.map(savedKind), ['direct', 'outside', 'news']);
  assert.equal(filterSavedKind(saved, 'news').length, 1);
  assert.equal(filterSavedKind(saved, 'outside')[0].key, ID(5));
  assert.equal(filterSavedKind(saved, 'direct')[0].key, ID(7));
  assert.equal(filterSavedKind(saved, 'all').length, 3);
});
test('저장한 글 줄 값 = 저장한 글 목록 줄(lineOf): 제목 · 사이트 · 저장한 날, News 글은 그 글 키·그 밖은 줄 키', () => {
  const [d, o, n] = saved.map(e => savedLine(e));
  assert.deepEqual([n.title, n.media, n.day, n.star, n.key], ['가상 철도 기사', 'example.org', '10/04', true, `news:${ID(2)}`]);
  assert.deepEqual([o.key, o.day], [`outside:${ID(1)}`, '10/05']);
  assert.deepEqual([d.title, d.media, d.day, d.key, d.link], ['가상 공유 글', 'news.example.com', '12/10', `reading:${ID(7)}`, null]);
});
test('노트 검색: 밑줄은 글·메모·제목·매체, 보관은 제목(띄어쓰기·대소문자 무시)', () => {
  assert.deepEqual(newsSearch({highlights: hl, saved, query: '철도'}).highlights.map(h => h.id), [ID(3)]);
  assert.deepEqual(newsSearch({highlights: hl, saved, query: '국감'}).highlights.map(h => h.id), [ID(3)]);
  assert.deepEqual(newsSearch({highlights: hl, saved, query: '가상 철도'}).saved.map(e => e.key), [ID(6)]);
  assert.deepEqual(newsSearch({highlights: hl, saved, query: '공유 글'}).saved.map(e => e.key), [ID(7)]);
  assert.deepEqual(newsSearch({highlights: hl, saved, query: ''}), {highlights: [], saved: []});
  assert.equal(searchHead(2, 1, 0), '노트 2 · 밑줄 1 · 저장한 글 0');
});
test('구조: News와 같은 읽기 길·같은 밑줄 목록을 쓰고 따로 서버 주소를 부르지 않는다(기기 저장 금지는 CI audit가 본다)', () => {
  const src = readFileSync(new URL('../app/note-news-marks.js', import.meta.url), 'utf8');
  assert.match(src, /listItems\(\)/, '저장한 글 칸은 저장한 글 화면과 같은 읽기(reading-data.js listItems)');
  assert.match(src, /highlightsNow\(\)/);
  assert.doesNotMatch(src, /\/rest\/v1\//, '노트 쪽은 따로 서버 주소를 부르지 않는다(now-saved.js·text-highlights.js 길 재사용)');
  const saver = readFileSync(new URL('../app/now-saved.js', import.meta.url), 'utf8');
  assert.match(saver, /export async function readSavedRows/);
  // S68-24: News [보관] 탭은 없앴다. S68-27: 보관의 원본은 읽을 거리 표 하나 — 읽을 거리 목록은 그 표를 직접 읽고(합치기 없음), 이 읽기는 노트만 쓴다.
  assert.doesNotMatch(saver, /createNowSaved/);
  assert.doesNotMatch(saver, /starred_at\.not\.is\.null/, '표시 표의 옛 별표 칸을 읽지 않는다');
  const reading = readFileSync(new URL('../app/reading.js', import.meta.url), 'utf8');
  assert.doesNotMatch(reading, /now-saved\.js|readSavedRows/);
});

// S69-04 MARK-밑줄한목록: 노트 › 밑줄과 저장한 글 [밑줄] 탭이 같은 한 규칙으로 같은 목록·같은 개수.
test('밑줄 한 규칙: 출처(저장한 글·News·사회운동·텔레그램·노트)와 상관없이 다 — 잠근 노트 밑줄과 News 키 없음만 뺀다', () => {
  const raw = [
    {id: ID(5), source_type: 'reading', source_id: ID(1)}, {id: ID(6), source_type: 'news', source_id: ID(2)},
    {id: ID(7), source_type: 'outside', source_id: ID(3)}, {id: ID(8), source_type: 'telegram', source_id: ID(4)},
    {id: ID(9), source_type: 'note', source_id: ID(1)},
  ];
  assert.equal(visibleMarks(null), null, '아직 못 읽었으면 null');
  assert.deepEqual(visibleMarks(raw).map(h => h.id), raw.map(h => h.id));
  assert.deepEqual(visibleMarks(raw, {noteHidden: id => id === ID(1)}).map(h => h.source_type), ['reading', 'news', 'outside', 'telegram']);
  assert.deepEqual(visibleMarks(raw, {newsOn: false}).map(h => h.source_type), ['reading', 'note']);
  assert.equal(marksNewsOn(null), true, '모르면 다 보인다');
  assert.equal(marksNewsOn([]), false);
  assert.equal(marksNewsOn(['outside']), true);
});
test('두 화면이 같은 함수·같은 원본을 쓴다(복사본·따로 거르기 없음)', () => {
  const nnm = readFileSync(new URL('../app/note-news-marks.js', import.meta.url), 'utf8');
  const rd = readFileSync(new URL('../app/reading.js', import.meta.url), 'utf8');
  // MENU125b(2026-12-17 사용자 결정): 밑줄 모아 보기는 노트 안 [밑줄·메모] 칸 한 곳(note-news-marks.js) — 저장한 글 화면에는 따로 그리는 코드가 없다.
  assert.match(nnm, /visibleMarks\(highlightsNow\(\)/);
  assert.match(nnm, /marksNewsOn\(/);
  assert.doesNotMatch(rd, /visibleMarks|marksNewsOn|highlightRowHtml|markKeysOf|entryMarked/, '저장한 글 화면에는 옛 [밑줄] 보기 코드가 없다');
});

// NOTE-밑줄탭(2026-11-30): 노트 [밑줄] 보기 출처 칩 — 전체 + 있는 출처만, 칩마다 개수, 칩 이름 = 줄 앞 출처 꼬리표.
test('[밑줄] 보기 출처 칩: 있는 출처만·개수·꼬리표와 같은 이름, 거르기·찾기', () => {
  const hl = [
    {id: '1', source_type: 'note', quote: '가상 노트 문장', source_title: '가상 노트'},
    {id: '2', source_type: 'news', quote: '가상 기사 문장', source_title: '가상 기사', source_media: '가상일보'},
    {id: '3', source_type: 'note', quote: '다른 가상 문장', memo: '가상 메모', source_title: '가상 노트 둘'},
    {id: '4', source_type: 'telegram', quote: '가상 방 문장', source_title: '가상 방'},
  ];
  assert.deepEqual(hlGroupsPresent(hl).map(g => [g.label, g.count]), [['전체', 4], ['노트', 2], ['읽을 거리', 1], ['텔레그램', 1]]);
  assert.deepEqual(hlGroupsPresent([]).map(g => [g.label, g.count]), [['전체', 0]]);
  for (const h of [...hl, {source_type: 'reading'}, {source_type: 'brief'}, {source_type: 'outside'}]) assert.equal(HL_GROUPS.find(g => g.key === hlGroup(h)).label, sourceTag(h));
  assert.equal(keepHlGroup('note', hl), 'note');
  assert.equal(keepHlGroup('brief', hl), '');
  assert.deepEqual(hlRowsOf(hl, {group: 'note'}).map(h => h.id), ['1', '3']);
  assert.deepEqual(hlRowsOf(hl, {query: '가상 메모'}).map(h => h.id), ['3']);
  assert.deepEqual(hlRowsOf(hl).map(h => h.id), ['1', '2', '3', '4'], '차례는 원본 그대로');
});

// WP1(2026-12-28): 저장한 글에 직접 쓴 글 — 노트 화면이 아는 새 제목으로 보이고, 잠근 폴더에 든 노트는 제목 없이 '잠김'·찾기에서 빠진다.
test('직접 쓴 글 줄: 노트 번호·지금 제목·잠긴 노트 가리기', async () => {
  const {writtenNoteOf, liveSaved, HIDDEN_TITLE} = await import('../app/note-written-model.mjs');
  const N1 = 'c7800000-0000-4000-8000-000000000001', N2 = 'c7800000-0000-4000-8000-000000000002';
  const rows = savedEntries([{id: 'a', origin: 'note', note_id: N1, saved_at: '2026-12-20T00:00:00Z', note: {title: '옛 제목', raw_text: '본문'}},
    {id: 'b', origin: 'note', note_id: N2, saved_at: '2026-12-19T00:00:00Z', note: {title: '가려야 할 제목', raw_text: '본문'}},
    {id: 'c', origin: 'direct', url: 'https://example.com/a', title: '주소 글', site: 'example.com', saved_at: '2026-12-18T00:00:00Z'}]);
  assert.deepEqual(rows.map(writtenNoteOf), [N1, N2, '']);
  const live = liveSaved(rows, {noteOf: id => (id === N1 ? {title: '새 제목'} : undefined), hidden: id => id === N2});
  assert.deepEqual(live.map(e => savedLine(e).title), ['새 제목', HIDDEN_TITLE, '주소 글']);
  assert.deepEqual(live.map(e => savedLine(e).media), ['직접 씀', '직접 씀', 'example.com']);
  assert.deepEqual(filterSavedKind(live, 'direct').map(e => e.key), ['a', 'b', 'c']);
  assert.deepEqual(newsSearch({highlights: [], saved: live.filter(e => !e.hidden), query: '제목'}).saved.map(e => e.key), ['a']);
  assert.deepEqual(live.map(e => !!e.hidden), [false, true, false]);
});

test('공부 글 밑줄(STUDY-TAB): 묶음·칩은 공부, 읽을 거리 기능이 없어도 보인다', () => {
  const h = {id: ID(7), source_type: 'study', source_id: '57d00001-3799-490c-8e04-a35e39835284', quote: '가상 글'};
  assert.equal(hlGroup(h), 'study'); assert.equal(sourceTag(h), '공부');
  assert.deepEqual(hlGroupsPresent([h]).map(g => [g.key, g.label, g.count]), [['', '전체', 1], ['study', '공부', 1]]);
  assert.deepEqual(visibleMarks([h], {newsOn: false}), [h]);
});
