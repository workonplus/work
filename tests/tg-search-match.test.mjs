import test from 'node:test';
import assert from 'node:assert/strict';
import {gramsOf, indexText, parseFind, exactQuery, alsoQuery, nearSyllables, typoAt, hitOf, excerptOf, RANK} from '../cloudflare/tg-search/match.mjs';
import {alsoOf} from '../cloudflare/tg-search/synonyms.mjs';
// 텔레그램 찾기의 순수 규칙(요청 #5557, docs/design/tg-search-d1.md 5절). DB까지 이은 품질 시험표는 tests/security/tg-search-worker.test.mjs.
const find = (q, also) => parseFind(q, also), hit = (text, q, o) => hitOf(text, find(q), o);

test('조각: 띄어쓰기·기호를 건너 두 글자씩, 같은 조각은 한 번, 조합형 글자도 같다', () => {
  assert.deepEqual(gramsOf('국토 부, 면담'), ['국토', '토부', '부면', '면담']);
  assert.deepEqual(gramsOf('국토부'.normalize('NFD')), ['국토', '토부']); assert.deepEqual(gramsOf('GTX'), ['gt', 'tx']); assert.deepEqual(gramsOf('가'), []);
  assert.equal(indexText('회의 회의', '회의.hwp'), '회의 의회 의h hw wp');
});
test('물음: 두 글자 낱말도 조각 하나로, 사전에 없는 말은 비슷한 말 물음이 없다', () => {
  assert.equal(exactQuery(find('회의')), '("회의")'); assert.equal(exactQuery(find('임금 협상안')), '("임금") AND ("협상" AND "상안")');
  assert.equal(alsoQuery(find('가나다라')), ''); assert.equal(alsoQuery(find('가나다라', ['마바사'])), '("마바" AND "바사")');
  for (const w of ['면담', '회의', '만남']) assert.ok(alsoOf('간담회').includes(w), w);
});
test('맞은 정도: 그대로 > 낱말마다 > 비슷한 말 > 오타, 대충 보기도 같은 차례', () => {
  for (const [text, q, rank] of [['임금협상 결과', '임금 협상', RANK.whole], ['협상한 임금', '임금 협상', RANK.words], ['오늘 면담', '간담회', RANK.also], ['간당회 자료', '간담회', RANK.typo], ['우주선', '간담회', undefined], ['국회 의원', '회의', undefined], ['', '회의', undefined]]) {
    assert.equal(hit(text, q)?.rank, rank, text); assert.equal(hit(text, q, {rough: true})?.rank, rank, `${text} 대충`);
  }
  assert.equal(hit('간당회', '간담회', {typo: false}), null);
});
test('오타: 한 낱자, 자리 바뀜, 빠짐·더 들어감. 두 글자 다르면 아니다', () => {
  assert.equal(nearSyllables('담').length, 65); assert.deepEqual(nearSyllables('a'), []);
  for (const [text, w] of [['간담회', '간당회'], ['간담회', '담간회'], ['대의원대회', '대의원회'], ['대의원대회', '대의원원대회'], ['됐어요', '됬어요']]) assert.ok(typoAt(text, w), `${text} ${w}`);
  for (const [text, w] of [['간담회', '긴당회'], ['회의', '우주'], ['간담', '간담회의실']]) assert.equal(typoAt(text, w), null, `${text} ${w}`);
});
test('자르기: 그림 글자가 섞여도 칠할 자리가 맞는다', () => {
  const text = '👍👍 공지 국토 부 앞 🎉', h = hit(text, '국토부'), cut = excerptOf(text, h.spans); assert.deepEqual(cut.marks.map(([a, b]) => cut.text.slice(a, b)), ['국토 부']);
});
