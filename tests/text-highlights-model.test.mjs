import {readFileSync} from 'node:fs';
// S53-5 NEWS-밑줄모으기: 고른 글(밑줄) 순수 계산 — 자리 찾기·겹침·노트 글·DB 규칙과 같은 제한.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanQuote, tooLong, cleanMemo, edgesOf, cleanSource, highlightBody, locate, markRanges, lineUp, LINE_UP_MAX, noteOf, copyOf, hlHit, sourceLine, QUOTE_MAX, EDGE, HL_TYPES, sourceTag, quoteGone} from '../app/text-highlights-model.mjs';
import {markPart, partOf, partName, memoPart, partGoneLine, partGone, PART_BODY, HL_PARTS, draftOf} from '../app/text-highlights-model.mjs';
const WS = '21000000-0000-4000-8000-000000000001', ID = '31000000-0000-4000-8000-000000000001';

test('quote cleaning keeps paragraphs and refuses empty or too long', () => {
  assert.equal(cleanQuote('  첫 문단  글 \n\n\n\n 둘째  '), '첫 문단 글\n\n둘째');
  assert.equal(cleanQuote('   '), '');
  assert.equal(cleanQuote('가'.repeat(QUOTE_MAX + 1)), '');
  assert.equal(tooLong('가'.repeat(QUOTE_MAX + 1)), true);
  assert.equal(cleanMemo('  '), null);
  assert.equal(cleanMemo('메모'.repeat(2000)).length, 2000);
});

test('edges are at most 60 letters on each side', () => {
  const full = 'ㄱ'.repeat(100) + '고른' + 'ㄴ'.repeat(100);
  const e = edgesOf(full, 100, 102);
  assert.equal(e.prefix.length, EDGE); assert.equal(e.suffix.length, EDGE);
  assert.deepEqual(edgesOf('abc', 0, 3), {prefix: '', suffix: ''});
});

test('source and body follow the database checks', () => {
  assert.equal(cleanSource({type: 'mail', id: ID}), null);
  assert.equal(cleanSource({type: 'news', id: 'x'}), null);
  const s = cleanSource({type: 'news', id: ID, title: '제목\n줄', media: '매체', date: '2026-11-07T01:00:00Z', url: 'javascript:alert(1)'});
  assert.deepEqual(s, {type: 'news', id: ID, title: '제목 줄', media: '매체', date: '2026-11-07T01:00:00.000Z', url: null});
  const b = highlightBody(WS, {type: 'outside', id: ID, url: 'https://e.org/a'}, ' 고른 글 ', {prefix: 'p'.repeat(80), suffix: 's'.repeat(80)}, ' 메모 ');
  assert.equal(b.quote, '고른 글'); assert.equal(b.quote_prefix.length, EDGE); assert.equal(b.quote_suffix.length, EDGE); assert.equal(b.memo, '메모');
  assert.deepEqual(Object.keys(b).sort(), ['memo', 'quote', 'quote_prefix', 'quote_suffix', 'source_date', 'source_id', 'source_media', 'source_title', 'source_type', 'source_url', 'workspace_id']);
  assert.equal(highlightBody('', {type: 'news', id: ID}, 'x'), null);
  assert.equal(highlightBody(WS, {type: 'news', id: ID}, '  '), null);
});

test('locate ignores spacing and picks the copy whose edges match', () => {
  const full = '첫 문단 글.둘째 문단 권력의 냉소와 부정의.셋째 권력의 냉소와 부정의 끝';
  const r = locate(full, {quote: '권력의 냉소와\n부정의'});
  assert.equal(full.slice(r.start, r.end), '권력의 냉소와 부정의');
  assert.equal(r.start, full.indexOf('권력'));
  const r2 = locate(full, {quote: '권력의 냉소와 부정의', quote_prefix: '셋째 ', quote_suffix: ' 끝'});
  assert.equal(r2.start, full.lastIndexOf('권력'));
  assert.equal(locate(full, {quote: '없는 글'}), null, 'changed original: no mark, the saved quote stays');
});

test('overlapping marks: the first in list order wins', () => {
  const full = '하나 둘 셋 넷';
  const m = markRanges(full, [{id: 'a', quote: '둘 셋'}, {id: 'b', quote: '셋 넷'}, {id: 'c', quote: '하나'}]);
  assert.deepEqual(m.map(x => x.id), ['c', 'a']);
});

test('note, copy and search text carry quote, memo and source', () => {
  const h = {quote: '한 줄\n둘째 줄', memo: '생각', source_media: '매체', source_date: '2026-11-06T16:00:00Z', source_title: '글 제목', source_url: 'https://e.org/a'};
  assert.equal(sourceLine(h), '매체 · 2026-11-07 · 글 제목', 'date is the Seoul day');
  const n = noteOf([h, {...h, memo: null, quote: '다른 것'}]);
  assert.match(n.title, /^밑줄 2개 · 글 제목/);
  assert.match(n.raw_text, /> 한 줄\n> 둘째 줄\n\n댓글: 생각\n\n출처: 매체 · 2026-11-07 · 글 제목\nhttps:\/\/e\.org\/a/);
  assert.equal(noteOf([]), null);
  assert.equal(copyOf(h), '한 줄\n둘째 줄\n\n매체 · 2026-11-07 · 글 제목\n\nhttps://e.org/a');
  assert.equal(hlHit(h, '생 각'), true); assert.equal(hlHit(h, '둘째줄'), true); assert.equal(hlHit(h, '없음'), false); assert.equal(hlHit(h, ''), true);
});

// S62-17 NOTE-노트에서도밑줄: 노트도 밑줄 출처(DB 20261115194000), 출처 꼬리표, 노트 글이 바뀌어 고른 글이 없는지.
test('note is a highlight source; source tag; quote gone when the note text changed', () => {
  // S68-09 READ-읽을거리함: 읽을 거리도 밑줄 출처(DB 20261122100000).
  assert.deepEqual(HL_TYPES, ['news', 'outside', 'telegram', 'note', 'reading', 'brief', 'study']);
  // STUDY-TAB: 공부 글도 밑줄 출처(DB 20270210000000). DB 검사와 같은 종류.
  assert.deepEqual(readFileSync(new URL('../supabase/migrations/20270210000000_study_marks.sql', import.meta.url), 'utf8').match(/check \(source_type in \(([^)]*)\)/)[1].match(/'([a-z_]+)'/g).map(v => v.slice(1, -1)), HL_TYPES);
  assert.equal(sourceTag({source_type: 'study'}), '공부');
  assert.equal(highlightBody('w', {type: 'reading', id: '32000000-0000-4000-8000-000000000003', url: 'https://ex.com/a'}, '고른 글').source_type, 'reading');
  assert.equal(sourceTag({source_type: 'reading'}), '저장한 글'); // S68-34: 옛 '읽을 거리' 화면 이름이 '저장한 글'
  const id = '32000000-0000-4000-8000-000000000002';
  assert.deepEqual(cleanSource({type: 'note', id, title: '회의 메모', media: '노트', date: '2026-11-15T00:00:00Z', url: ''}), {type: 'note', id, title: '회의 메모', media: '노트', date: '2026-11-15T00:00:00.000Z', url: null});
  assert.equal(highlightBody('w', {type: 'note', id}, '고른 글').source_type, 'note');
  assert.equal(cleanSource({type: 'note', id: 'n1'}), null, 'note id must be a uuid');
  assert.deepEqual(['note', 'telegram', 'news', 'outside'].map(t => sourceTag({source_type: t})), ['노트', '텔레그램', '읽을 거리', '읽을 거리']); // S68-34: 기사 화면 이름 News → 읽을 거리
  const raw = '# 회의\n\n- **철도** 현장 간담회\n- 다음 주 _재논의_';
  assert.equal(quoteGone(raw, '철도 현장 간담회'), false, 'markdown marks and spaces are ignored');
  assert.equal(quoteGone(raw, '다음 주 재논의'), false);
  assert.equal(quoteGone(raw, '고치기 전 문장'), true);
  assert.equal(quoteGone(null, '철도'), true, 'a deleted note counts as changed');
  assert.equal(quoteGone(raw, ''), true);
});

// S70-16 UI-형광펜: 같은 표의 모양(mark_kind)·색(mark_color) 칸 — DB 검사(20261125113000)와 같은 값.
import {MARK_COLORS, OLD_MARK_COLORS, MARK_COLOR_NAMES, markColor, markToken, isNewColor, memoQuote, memoSpots, memosUnderMark, isHighlight, isCollected, lastColor, highlightAt, DEFAULT_COLOR, rowColorClass, memosOfRow, markOfMemo} from '../app/text-highlights-model.mjs';
test('highlight body: kind and one of eight colors, no memo; plain underline sends no new columns', () => {
  const src = {type: 'brief', id: ID, title: '자료'};
  const pen = highlightBody(WS, src, '칠한 글', {prefix: '앞', suffix: '뒤'}, '메모는 빠짐', {kind: 'highlight', color: 'green'});
  assert.equal(pen.mark_kind, 'highlight');
  assert.equal(pen.mark_color, 'green');
  assert.equal(pen.memo, null);
  assert.equal(highlightBody(WS, src, '칠한 글', {}, null, {kind: 'highlight', color: 'red'}).mark_color, DEFAULT_COLOR);
  const plain = highlightBody(WS, src, '밑줄 글', {}, '메모');
  assert.equal('mark_kind' in plain || 'mark_color' in plain, false);
  assert.equal(plain.memo, '메모');
  // V89-HL2: 옅은 넷 + 진한 넷(앞 다섯은 기존 DB 값 그대로, 뒤 셋은 DB 20261208170000).
  assert.deepEqual([...MARK_COLORS], ['yellow', 'green', 'blue', 'pink', 'orange', 'deep_green', 'deep_blue', 'deep_pink']);
  assert.deepEqual([...OLD_MARK_COLORS], ['yellow', 'green', 'blue', 'pink', 'orange']);
  assert.equal(highlightBody(WS, src, '칠한 글', {}, null, {kind: 'highlight', color: 'deep_blue'}).mark_color, 'deep_blue');
  assert.equal(markColor('blue'), 'blue');
  assert.equal(markColor(undefined), 'yellow');
  assert.equal(markToken('deep_pink'), 'deep-pink');
  assert.equal(markToken('nope'), 'yellow');
  assert.deepEqual(MARK_COLORS.filter(isNewColor), ['deep_green', 'deep_blue', 'deep_pink']);
  for (const c of MARK_COLORS) assert.ok(MARK_COLOR_NAMES[c], c);
  // V90-HL3: 진한 노랑 자리는 서버 이름 orange 그대로, 화면 이름만 '진한 노랑'(시안 1-가). 이름 여덟 개는 서로 다르다.
  assert.equal(MARK_COLOR_NAMES.orange, '진한 노랑');
  assert.equal(new Set(MARK_COLORS.map(c => MARK_COLOR_NAMES[c])).size, 8);
});
test('V90-HL3: 칠한 곳을 지울 때 함께 지울 메모 = 그 칠과 겹치고 다른 칠이 덮지 않은 메모', () => {
  const full = '첫 문단의 글이에요. 둘째 문장이에요. 세 번째 문단이에요.';
  const pen = (id, quote) => ({id, quote, mark_kind: 'highlight', mark_color: 'yellow'});
  const memo = (id, quote) => ({id, quote, body: '메모 ' + id, created_at: '2026-12-08T02:00:00Z'});
  const a = pen('a', '둘째 문장이에요'), b = pen('b', '세 번째 문단이에요');
  const m1 = memo('m1', '둘째 문장이에요'), m2 = memo('m2', '세 번째 문단이에요'), m3 = memo('m3', '둘째');
  // 칠 a를 지우면 a 자리의 메모(m1, 그 안에 든 m3)만. b 자리 메모(m2)는 남는다.
  assert.deepEqual(memosUnderMark(full, [m1, m2, m3], a, [b]).map(m => m.id).sort(), ['m1', 'm3']);
  // 다른 칠이 같은 자리를 아직 덮고 있으면 메모는 그 칠에 달린 것으로 남긴다.
  const a2 = pen('a2', '둘째 문장이에요');
  assert.deepEqual(memosUnderMark(full, [m1], a, [a2]), []);
  // 칠한 자리를 글에서 못 찾으면(글이 바뀜) 아무것도 지우지 않는다. 메모 없는 칠은 빈 목록.
  assert.deepEqual(memosUnderMark(full, [m1], pen('x', '없는 글'), []), []);
  assert.deepEqual(memosUnderMark(full, [], a, []), []);
  assert.deepEqual(memosUnderMark(full, [m2], a, [b]), []);
});
test('V89-HL2 memo: quote copy is trimmed to 1000 chars; memo spots follow the text and skip memos whose text is gone', () => {
  assert.equal(memoQuote('  가나\n\n\n다  '), '가나\n\n다');
  assert.equal(memoQuote('   '), null);
  assert.equal(memoQuote('가'.repeat(1500)).length, 1000);
  const full = '첫 문단의 글이에요. 둘째 문장이에요.세 번째 문단이에요.';
  const memos = [
    {id: 'm2', quote: '세 번째 문단', body: '나중 메모', created_at: '2026-12-08T02:00:00Z'},
    {id: 'm1', quote: '둘째  문장', body: '먼저 메모', created_at: '2026-12-08T01:00:00Z'},
    {id: 'gone', quote: '없는 글', body: 'x'},
    {id: 'whole', quote: null, body: '글 전체 메모'},
  ];
  assert.deepEqual(memoSpots(full, memos).map(m => m.id), ['m1', 'm2']);
  const [m1] = memoSpots(full, memos);
  assert.equal(full.slice(m1.start, m1.end), '둘째 문장');
  assert.equal(m1.body, '먼저 메모');
});
test('V91-HL4: 칠하기 = 저장 — 모아 보기에 옛 밑줄과 형광 줄이 모두 나오고, last color = most recent painted or recolored highlight', () => {
  const rows = [
    {id: 'a', mark_kind: null, mark_color: null, created_at: '2026-11-25T03:00:00Z', updated_at: '2026-11-25T03:00:00Z'},
    {id: 'b', mark_kind: 'highlight', mark_color: 'green', created_at: '2026-11-25T01:00:00Z', updated_at: '2026-11-25T01:00:00Z'},
    {id: 'c', mark_kind: 'highlight', mark_color: 'pink', created_at: '2026-11-25T00:00:00Z', updated_at: '2026-11-25T02:00:00Z'},
  ];
  assert.deepEqual(rows.filter(isCollected).map(h => h.id), ['a', 'b', 'c']); // 옛 밑줄 1 + 형광 2 → 3
  assert.equal(isCollected(null), false);
  assert.equal(isHighlight(rows[1]), true);
  assert.equal(lastColor(rows), 'pink');
  assert.equal(lastColor([rows[0]]), 'yellow');
  assert.equal(lastColor(null), 'yellow');
});
test('highlightAt finds the painted highlight under a selection (underlines are not edited this way)', () => {
  const rows = [{id: 'p', mark_kind: 'highlight', mark_color: 'blue'}, {id: 'u', mark_kind: null}];
  const ranges = [{start: 0, end: 5, id: 'u'}, {start: 10, end: 20, id: 'p'}];
  assert.equal(highlightAt(ranges, rows, 12, 14)?.id, 'p');
  assert.equal(highlightAt(ranges, rows, 18, 30)?.id, 'p');
  assert.equal(highlightAt(ranges, rows, 1, 3), null);
  assert.equal(highlightAt(ranges, rows, 20, 25), null);
});

// HL-밑줄위치로: 밑줄 줄에서 글을 열 때 갈 자리(정확한 자리 → 같은 문장 → 없음)와 눈에 보이는 띠 안 놓을 자리.
import {spotOf, jumpDelta} from '../app/text-highlights-model.mjs';
const FULL = '첫 문단은 배경이에요.\n\n둘째 문단: 가상 인력 충원 이야기를 짚어 봐요. 마지막 줄이에요.';
const hl = (quote, quote_prefix = '', quote_suffix = '') => ({quote, quote_prefix, quote_suffix});
test('spotOf: 저장한 자리 그대로면 exact, 글이 조금 바뀌면 같은 문장 앞머리로 near, 없으면 null', () => {
  const ex = spotOf(FULL, hl('가상 인력 충원'));
  assert.equal(ex.exact, true);
  assert.equal(FULL.slice(ex.start, ex.end), '가상 인력 충원');
  const near = spotOf(FULL, hl('가상 인력 충원 이야기를 크게 바꿔 봐요. 다른 문장'));
  assert.equal(near.exact, false);
  assert.equal(FULL.slice(near.start).startsWith('가상 인력 충원'), true);
  assert.equal(spotOf(FULL, hl('전혀 없는 글자들이 여기에 있어요')), null);
  assert.equal(spotOf(FULL, hl('짧음')), null); // 너무 짧은 글은 엉뚱한 곳으로 보내지 않는다
  assert.equal(spotOf(FULL, hl('')), null);
});
test('jumpDelta: 띠 위쪽 3분의 1에 놓고, 이미 거기면 0, 띠보다 큰 밑줄은 첫 줄을 띠 맨 위로', () => {
  const band = {bandTop: 100, bandBottom: 700};
  assert.equal(jumpDelta({top: 1000, height: 20, ...band}), 1000 - (100 + (600 - 20) * 0.3));
  assert.equal(jumpDelta({top: 100 + (600 - 20) * 0.3, height: 20, ...band}), 0);
  assert.equal(jumpDelta({top: -300, height: 20, ...band}) < 0, true); // 위로 지나쳐 있으면 거꾸로
  assert.equal(jumpDelta({top: 900, height: 2000, ...band}), 800);
});

// V91-HL4: 목록 줄 띠 색 = 그 형광 색(옛 밑줄은 갈색 띠 그대로 — 빈 값), 형광 줄 메모 = 그 자리에 단 메모 표 줄.
test('V91-HL4: 목록 줄 띠 색과 형광 줄에 붙는 메모', () => {
  assert.equal(rowColorClass({mark_kind: 'highlight', mark_color: 'deep_pink'}), 'hl-c-deep-pink');
  assert.equal(rowColorClass({mark_kind: 'highlight', mark_color: 'green'}), 'hl-c-green');
  assert.equal(rowColorClass({mark_kind: 'highlight', mark_color: null}), 'hl-c-yellow');
  assert.equal(rowColorClass({mark_kind: null}), '');
  const S = 'f0000000-0000-4000-8000-000000000001', O = 'f0000000-0000-4000-8000-000000000002';
  const pen = (id, quote) => ({id, quote, source_type: 'outside', source_id: S, mark_kind: 'highlight', mark_color: 'yellow'});
  const memo = (id, quote, id2 = S) => ({id, quote, body: '메모 ' + id, target_type: 'outside', target_id: id2});
  const big = pen('big', '첫 문장이에요. 둘째 문장이에요.'), small = pen('small', '둘째 문장이에요.');
  const memos = [memo('m1', '첫 문장이에요.'), memo('m2', '둘째  문장이에요.'), memo('m3', '첫 문장이에요.', O), memo('m4', '없는 글'), {...memo('m5', '첫'), target_type: 'reading'}];
  // 큰 칠: 그 안에 드는 같은 글 메모 중 더 좁은 칠(small)이 덮는 m2는 small 몫. 다른 글(m3)·다른 종류(m5)·밖의 글(m4)은 아님.
  assert.deepEqual(memosOfRow(big, memos, [big, small]).map(m => m.id), ['m1']);
  assert.deepEqual(memosOfRow(small, memos, [big, small]).map(m => m.id), ['m2']);
  assert.deepEqual(memosOfRow({...big, mark_kind: null}, memos, []), []); // 옛 밑줄은 그 줄의 memo 칸
  assert.deepEqual(memosOfRow(big, null, null), []);
});
// V91-HL4 ②: 번역 보기에서 칠한 줄(한국어 글·앞뒤 글도 번역 글)은 번역 글에서 자리를 찾고, 원문(영어) 글에서는 찾지 않는다 — 서로 다른 보기에 억지로 칠하지 않음.
test('V91-HL4: 번역 보기에서 칠한 줄은 번역 글에서만 자리가 찾아진다', () => {
  const en = 'Workers gathered at the plaza. They demanded fair wages.';
  const ko = '노동자들이 광장에 모였다. 그들은 공정한 임금을 요구했다.';
  const h = {quote: '공정한 임금을 요구했다', quote_prefix: '모였다. 그들은 ', quote_suffix: '.'};
  const r = locate(ko, h);
  assert.equal(ko.slice(r.start, r.end), '공정한 임금을 요구했다');
  assert.equal(locate(en, h), null);
  assert.equal(locate(ko, {quote: 'fair wages'}), null);
});

// HLS1(요청 3946번): 읽을 거리 글 아래 AI 요약·시사점 칸 형광펜 — 칸 구분(source_part, DB 20261209230000)·메모의 칸·출처 한 줄·안내 글.
const partSrc = (part) => ({type: 'outside', id: ID, title: '가상 글', media: '가상매체', date: '2026-12-09T00:00:00Z', url: 'https://example.org/a', ...(part === undefined ? {} : {part})});

test('칸 이름은 요약·시사점 둘뿐, 나머지는 본문', () => {
  assert.deepEqual([...HL_PARTS], ['summary', 'implications']);
  for (const v of [null, undefined, '', 'body', 'SUMMARY', 'memo']) { assert.equal(markPart({source_part: v}), PART_BODY); assert.equal(partOf({part: v}), PART_BODY); }
  assert.equal(markPart({source_part: 'summary'}), 'summary');
  assert.equal(partOf({part: 'implications'}), 'implications');
  assert.equal(partName({source_part: 'summary'}), '요약');
  assert.equal(partName({source_part: 'implications'}), '시사점');
  assert.equal(partName({}), '');
});

test('요약·시사점 칸 줄만 서버에 칸을 보낸다 — 본문 줄은 지금 모양 그대로(DB 적용 전에도 본문 칠하기는 된다)', () => {
  const body = highlightBody(WS, partSrc(), '고른 글', {}, null, {kind: 'highlight', color: 'green'});
  assert.equal('source_part' in body, false);
  assert.equal('part' in cleanSource(partSrc()), false);
  assert.equal('part' in cleanSource(partSrc('body')), false);
  const sum = highlightBody(WS, partSrc('summary'), '고른 글', {}, null, {kind: 'highlight', color: 'green'});
  assert.equal(sum.source_part, 'summary');
  assert.equal(sum.mark_kind, 'highlight');
  assert.equal(highlightBody(WS, partSrc('implications'), '고른 글').source_part, 'implications');
  assert.equal('source_part' in highlightBody(WS, partSrc('other'), '고른 글'), false);
});

test('출처 한 줄·고른 글 사본에 칸 이름', () => {
  assert.equal(sourceLine({source_media: '가상매체', source_date: '2026-12-09T00:00:00Z', source_title: '가상 글', source_part: 'summary'}), '가상매체 · 2026-12-09 · 가상 글 · 요약');
  assert.equal(sourceLine({source_media: '가상매체', source_title: '가상 글'}), '가상매체 · 가상 글');
  assert.equal(draftOf(partSrc('implications'), '고른 글').source_part, 'implications');
  assert.equal('source_part' in draftOf(partSrc(), '고른 글'), false);
});

test('메모의 칸 = 그 메모를 덮는 형광 줄의 칸(본문이 덮으면 본문, 덮는 줄이 없으면 본문)', () => {
  const pen = (id, quote, part) => ({id, source_type: 'outside', source_id: ID, quote, mark_kind: 'highlight', mark_color: 'yellow', ...(part ? {source_part: part} : {})});
  const memo = quote => ({id: 'm', target_type: 'outside', target_id: ID, quote, body: '메모'});
  const marks = [pen('a', '요약 첫 줄이에요', 'summary'), pen('b', '현장 모임 방식을 다시', 'implications'), pen('c', '본문 문장')];
  assert.equal(memoPart(memo('요약 첫 줄'), marks), 'summary');
  assert.equal(memoPart(memo('현장 모임'), marks), 'implications');
  assert.equal(memoPart(memo('본문 문장'), marks), PART_BODY);
  assert.equal(memoPart(memo('어디에도 없는 글'), marks), PART_BODY);
  assert.equal(memoPart(memo(''), marks), PART_BODY);
  // 같은 글자를 본문과 요약에 모두 칠했으면 본문(지금까지의 메모 그대로).
  assert.equal(memoPart(memo('같은 글'), [pen('s', '같은 글자', 'summary'), pen('t', '같은 글자')]), PART_BODY);
  // 다른 글·옛 밑줄 줄(형광 아님)은 보지 않는다.
  assert.equal(memoPart(memo('요약 첫 줄'), [{...pen('x', '요약 첫 줄', 'summary'), source_id: '31000000-0000-4000-8000-000000000009'}]), PART_BODY);
  assert.equal(memoPart(memo('요약 첫 줄'), [{...pen('y', '요약 첫 줄', 'summary'), mark_kind: null}]), PART_BODY);
  // 두 칸이 모두 덮으면 더 좁게 덮는 줄의 칸.
  assert.equal(memoPart(memo('모임'), [pen('w', '현장 모임 방식을 다시 살펴볼 만해요', 'summary'), pen('v', '모임 방식', 'implications')]), 'implications');
});

test('자리를 못 찾을 때 안내 글', () => {
  assert.equal(partGoneLine('summary', 2), '요약이 새로 만들어져 형광펜 2개 자리를 못 찾았어요 · 형광펜·댓글은 밑줄 목록에 그대로 있어요');
  assert.equal(partGoneLine('implications', 1), '시사점이 새로 만들어져 형광펜 1개 자리를 못 찾았어요 · 형광펜·댓글은 밑줄 목록에 그대로 있어요');
  assert.equal(partGone('summary'), '요약이 새로 만들어져 형광펜 자리를 못 찾았어요 · 형광펜은 그대로 있어요');
});

// MML1(요청 #3961 '메모를 밑줄처럼'): 메모 모아 보기 줄의 색 막대 = 그 메모가 달린 형광 줄(memosOfRow의 거꾸로 — 가장 좁게 덮는 줄).
test('MML1: 메모가 달린 형광 줄 찾기(색 막대)', () => {
  const S = 'f0000000-0000-4000-8000-000000000001', O = 'f0000000-0000-4000-8000-000000000002';
  const pen = (id, quote, color = 'yellow') => ({id, quote, source_type: 'outside', source_id: S, mark_kind: 'highlight', mark_color: color});
  const memo = (quote, id2 = S, type = 'outside') => ({id: 'm', quote, body: '메모', target_type: type, target_id: id2});
  const big = pen('big', '첫 문장이에요. 둘째 문장이에요.', 'green'), small = pen('small', '둘째 문장이에요.', 'deep_pink');
  const marks = [big, small, {...pen('old', '첫 문장이에요.'), mark_kind: null}];
  assert.equal(markOfMemo(memo('첫 문장이에요.'), marks)?.id, 'big'); // 옛 밑줄 줄은 색 막대 대상 아님
  assert.equal(markOfMemo(memo('둘째  문장이에요.'), marks)?.id, 'small'); // 빈칸 무시 · 가장 좁게 덮는 줄
  assert.equal(rowColorClass(markOfMemo(memo('둘째 문장이에요.'), marks)), 'hl-c-deep-pink');
  // memosOfRow와 같은 판정(같은 줄에 붙는다).
  for (const q of ['첫 문장이에요.', '둘째 문장이에요.']) { const h = markOfMemo(memo(q), marks); assert.deepEqual(memosOfRow(h, [memo(q)], marks).length, 1); }
  assert.equal(markOfMemo(memo('없는 글'), marks), null);
  assert.equal(markOfMemo(memo('첫 문장이에요.', O), marks), null); // 다른 글
  assert.equal(markOfMemo(memo('첫 문장이에요.', S, 'reading'), marks), null); // 다른 종류
  assert.equal(markOfMemo(memo(null), marks), null); // 글 전체에 단 메모 = 기본 톤다운 막대
  assert.equal(markOfMemo(memo('  '), marks), null);
  assert.equal(markOfMemo(null, marks), null);
  assert.equal(markOfMemo(memo('첫 문장이에요.'), null), null);
});

test('요청 5504번: 글자로만 그리던 칸의 옛 밑줄·댓글은 서식 칸의 같은 글로 옮겨 간다', () => {
  const was = '앞 문단.- 같은 말\n- 둘째\n- 셋째\n- 같은 말[사진]끝 문단 **굵게**.', text = '앞 문단.같은 말둘째셋째같은 말끝 문단 굵게.';
  const full = () => ({text, was: {text: was}}), cut = (h, f = full()) => { const r = locate(f, h); return r && text.slice(r.start, r.end); };
  assert.equal(cut({quote: '둘째\n- 셋째'}), '둘째셋째');
  assert.equal(cut({quote: '같은 말\n\n[사진]\n\n끝 문단'}), '같은 말끝 문단');
  assert.equal(cut({quote: '문단 **굵게**.'}), '문단 굵게.');
  // 같은 말이 여럿이면 옛 칸에서 그은 그 자리.
  assert.equal(locate(full(), {quote: '같은 말', quote_prefix: '- 둘째\n- 셋째\n- ', quote_suffix: '[사진]끝 문단'}).start, text.lastIndexOf('같은 말'));
  // 지금 칸에서 그은 밑줄(앞뒤 글이 다 맞음)은 지금 칸 그대로.
  assert.equal(locate(full(), {quote: '같은 말', quote_prefix: '셋째', quote_suffix: '끝 문단'}).start, text.lastIndexOf('같은 말'));
  // 글자가 남지 않은 것·어디에도 없는 것은 그리지 않는다.
  assert.equal(locate(full(), {quote: '[사진]'}), null);
  assert.equal(locate(full(), {quote: '없는 글'}), null);
  assert.equal(spotOf(full(), {quote: '둘째\n- 셋째'}).exact, true);
  assert.deepEqual(memoSpots(full(), [{id: 'm', quote: '- 둘째', body: '댓글'}]).map(m => text.slice(m.start, m.end)), ['둘째']);
  // 옛 글자를 모르면 전과 같다.
  assert.equal(locate(text, {quote: '둘째\n- 셋째'}), null);
});

test('요청 5504번: 두 글 견주기는 빠진 글자만 빼고 차례를 지키며, 너무 다르면 그만둔다', () => {
  assert.deepEqual([...lineUp('-가-나[사진]다', '가나다')], [-1, 0, -1, 1, -1, -1, -1, -1, 2]);
  assert.deepEqual([...lineUp('', '가')], []);
  assert.equal(lineUp('가'.repeat(LINE_UP_MAX), '나'.repeat(LINE_UP_MAX)), null);
});

test('요청 5543번: 공유 표시는 공개 글자에서 다시 만든 자리 실마리만 — 공개 글에 없는 글은 null', async () => {
  const {publicSpot, locate} = await import('../app/text-highlights-model.mjs');
  const pub = '첫 문단 가상 글.둘째 문단 가상 글.';
  // 저장된 앞뒤 글에는 공개에서 뺀 글자('숨은 제목')가 들어 있을 수 있다 — 나가는 값은 공개 글자뿐이다.
  const h = {quote: '둘째 문단', quote_prefix: '숨은 제목 가상 글.', quote_suffix: ' 가상 글. 숨은 꼬리'};
  const spot = publicSpot(pub, h);
  assert.deepEqual(spot, {quote: '둘째문단', quote_prefix: '첫문단가상글.', quote_suffix: '가상글.'});
  assert.ok(!JSON.stringify(spot).includes('숨은'));
  // 받는 화면은 이 값으로 같은 자리를 찾는다(빈칸은 보지 않는다).
  assert.deepEqual(locate(pub, spot), locate(pub, h));
  assert.equal(pub.slice(locate(pub, spot).start, locate(pub, spot).end), '둘째 문단');
  assert.equal(publicSpot(pub, {quote: '숨은 제목'}), null);
  assert.equal(publicSpot(pub, {quote: '  '}), null);
  // 같은 글이 두 번 나오면 앞뒤 글이 더 맞는 곳.
  const twice = '가상 글 하나. 가상 글 둘.';
  assert.equal(publicSpot(twice, {quote: '가상 글', quote_prefix: '하나. ', quote_suffix: ' 둘.'}).quote_suffix, '둘.');
});

// 요청 5559번 진짜 밑줄: 형광 줄(mark_kind 'highlight')의 모양 칸 mark_style(DB 20270206000000) — 비움 = 칠하기, 'underline' = 글자 아래 선.
import {FILL, UNDERLINE, STYLE_NAMES, styleOf, markStyle, isUnderline, otherStyle, lastStyle, markLayers} from '../app/text-highlights-model.mjs';
test('밑줄 모양: 모르는 값·옛 밑줄 줄은 칠하기로 보고, 밑줄만 새 칸을 서버에 보낸다', () => {
  assert.deepEqual([undefined, null, '', 'wavy', 'UNDERLINE', UNDERLINE].map(styleOf), [FILL, FILL, FILL, FILL, FILL, UNDERLINE]);
  assert.equal(markStyle({mark_kind: 'highlight', mark_style: UNDERLINE}), UNDERLINE);
  assert.equal(isUnderline({mark_kind: null, mark_style: UNDERLINE}), false); // 옛 '밑줄 저장' 줄의 모양은 바뀌지 않는다
  assert.equal(isUnderline(null), false);
  assert.deepEqual([otherStyle(FILL), otherStyle(UNDERLINE)], [UNDERLINE, FILL]);
  assert.deepEqual({...STYLE_NAMES}, {fill: '형광펜', underline: '밑줄'});
  const src = {type: 'note', id: ID, title: '가상 노트'}, body = mark => highlightBody(WS, src, '가상 문장', {}, '댓글은 빠짐', mark);
  assert.deepEqual((({mark_kind, mark_color, mark_style, memo}) => ({mark_kind, mark_color, mark_style, memo}))(body({kind: 'highlight', color: 'pink', style: UNDERLINE})), {mark_kind: 'highlight', mark_color: 'pink', mark_style: UNDERLINE, memo: null});
  for (const style of [undefined, '', FILL, 'wavy']) assert.equal('mark_style' in body({kind: 'highlight', color: 'pink', style}), false, String(style)); // DB 적용 전에도 칠하기는 그대로
  assert.equal('mark_style' in body(null), false);
});
test('밑줄: 마지막에 쓴 모양 = 가장 최근에 긋거나 바꾼 형광 줄의 모양', () => {
  const rows = [{mark_kind: null, updated_at: '2027-01-03T00:00:00Z'}, {mark_kind: 'highlight', mark_color: 'blue', mark_style: UNDERLINE, created_at: '2027-01-01T00:00:00Z', updated_at: '2027-01-02T00:00:00Z'}, {mark_kind: 'highlight', mark_color: 'green', created_at: '2027-01-01T12:00:00Z'}];
  assert.deepEqual([lastStyle(rows), lastColor(rows)], [UNDERLINE, 'blue']);
  assert.equal(lastStyle(rows.slice(2)), FILL);
  assert.equal(lastStyle([]), FILL);
  assert.equal(lastStyle(null), FILL);
});
test('밑줄: 같은 글자에 칠하기와 밑줄은 함께 그리고, 같은 모양끼리는 먼저 것만. 하나를 지워도 다른 하나가 덮는 댓글은 남는다', () => {
  const full = '가상 첫 문장이다. 가상 둘째 문장이다.', mark = (id, quote, mark_style = null, kind = 'highlight') => ({id, quote, mark_kind: kind, mark_color: 'yellow', mark_style});
  const pen = mark('p', '가상 첫 문장'), line = mark('u', '첫 문장이다. 가상', UNDERLINE), line2 = mark('u2', '문장이다', UNDERLINE), old = mark('o', '가상 둘째', null, null);
  const ids = markLayers(full, [line, pen, line2, old]).map(l => l.map(r => r.id));
  assert.deepEqual(ids, [['p', 'o'], ['u']]);
  assert.deepEqual(markLayers(full, null), [[], []]);
  const memo = {id: 'm', quote: '첫 문장', body: '댓글'};
  assert.deepEqual(memosUnderMark(full, [memo], pen, [line]), []);
  assert.deepEqual(memosUnderMark(full, [memo], line, [pen]), []);
  assert.deepEqual(memosUnderMark(full, [memo], line, []).map(m => m.id), ['m']);
});
