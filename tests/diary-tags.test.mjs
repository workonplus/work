// 하루 기록 해시태그 규칙(app/diary-tags.mjs). 시험 태그는 모두 가짜 낱말.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tagsInText, daysOfWords, tagGroupsOf, daysWithTags, splitTagQuery, tagTyping, suggestTags} from '../app/diary-tags.mjs';
const tags = text => tagsInText(text).map(t => t.tag);

test('태그: 한글·영문·숫자·_, 옛 글 아무 자리에서나', () => {
  assert.deepEqual(tags('#별빛 걷기\n오늘은 #달빛_산책 그리고 #Star2 (#구름) "#바람", 끝.#노을!'), ['별빛', '달빛_산책', 'Star2', '구름', '바람', '노을']);
  assert.deepEqual(tags('#가#나 #다,#라 태그:#마 🌸#바'), ['가', '나', '다', '라', '마', '바']);
  assert.deepEqual(tags('#2026년 #3번째'), ['2026년', '3번째']);
  assert.deepEqual(tags('#별빛-달빛 #별빛_'), ['별빛', '별빛']);
  const [t] = tagsInText('가 #별빛 나'); assert.deepEqual([t.from, t.to, t.key], [2, 5, '별빛']);
  assert.equal(tagsInText('#STAR')[0].key, tagsInText('#star')[0].key);
  assert.equal(tagsInText('#별빛'.normalize('NFD'))[0].key, '별빛', '맥에서 풀어 쓴 한글도 같은 태그');
});
test('태그 아님: 주소 속 #, 색 값, 번호, 제목 표시, 글자에 붙은 #', () => {
  for (const text of ['https://example.com/a#top', '(https://example.com/#별빛)', 'www.example.com#별빛', 'example.com/a#별빛', '보기:https://example.com/가#나',
    '#fff', '#1a2b3c', '#FFFFFFFF', 'color:#abc;', '#1', '#12,', '# 제목', '## 제목', '##제목', '#', '#_', 'C#', 'a#b', '오늘#별빛', '&#39;', '/a/#별빛', '#' + '가'.repeat(41)])
    assert.deepEqual(tags(text), [], text);
});
test('서버가 # 든 낱말만 보내도 글 전체로 볼 때와 같다, 잘린 낱말의 끝 태그는 버림', () => {
  const text = '#별빛 https://example.com/#x (#달빛)#구름\t#fff\n#1 가나 #노을,#별빛 오늘#아님';
  const words = [...new Set(text.split(/\s+/).filter(w => /#[^\s#]/.test(w)))];
  const days = daysOfWords([['2026-12-01', words]]);
  assert.deepEqual(days.get('2026-12-01').map(t => t.key).sort(), [...new Set(tagsInText(text).map(t => t.key))].sort());
  const cut = ('#별빛,' + '가'.repeat(192) + ',#달빛숲').slice(0, 200);
  assert.deepEqual(daysOfWords([['2026-12-01', [cut]]]).get('2026-12-01').map(t => t.key), ['별빛']);
  assert.equal(daysOfWords([['2026-12-01', ['#fff']]]).size, 0);
  assert.equal(daysOfWords(null).size, 0); assert.equal(daysOfWords([null, [1, 2]]).size, 0);
});
const DAYS = daysOfWords([['2026-12-05', ['#별빛', '#달빛']], ['2026-12-03', ['#별빛길']], ['2026-12-01', ['#별빛', '#Star']], ['2026-11-01', ['#달빛']]]);
test('날 고르기: 같은 태그만, 없으면 앞부분, 여럿이면 모두 든 날', () => {
  assert.deepEqual([...daysWithTags(DAYS, ['별빛'])], ['2026-12-05', '2026-12-01']);
  assert.deepEqual([...daysWithTags(DAYS, ['별'])], ['2026-12-05', '2026-12-03', '2026-12-01']);
  assert.deepEqual([...daysWithTags(DAYS, ['별빛', '달빛'])], ['2026-12-05']);
  assert.equal(daysWithTags(DAYS, ['없음']).size, 0);
  assert.deepEqual(tagGroupsOf(DAYS).map(g => [g.tag, g.count]), [['달빛', 2], ['별빛', 2], ['별빛길', 1], ['Star', 1]].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')));
});
test('찾기 칸: #낱말은 태그 조건, 나머지는 원래 찾기', () => {
  assert.deepEqual(splitTagQuery('#별빛'), {tags: [{tag: '별빛', key: '별빛'}], rest: ''});
  assert.deepEqual(splitTagQuery(' #별빛 걷기 #달빛 '), {tags: [{tag: '별빛', key: '별빛'}, {tag: '달빛', key: '달빛'}], rest: '걷기'});
  for (const q of ['별빛', '#1', '#', '#fff', '']) assert.deepEqual(splitTagQuery(q), {tags: [], rest: q.trim()});
});
test('쓰는 중: # 뒤 글자, 태그 자리에서만', () => {
  assert.deepEqual(tagTyping('오늘 #별'), {length: 2, query: '별'}); assert.deepEqual(tagTyping('#'), {length: 1, query: ''}); assert.deepEqual(tagTyping('#가#나'), {length: 2, query: '나'});
  for (const s of ['# ', '#별빛 ', '##', '오늘#', 'https://example.com/#', '별', '', 'C#']) assert.equal(tagTyping(s), null, s);
  const groups = tagGroupsOf(DAYS);
  assert.deepEqual(suggestTags(groups, '별빛').map(g => g.tag), ['별빛길'], '다 친 태그는 제안하지 않는다');
  assert.deepEqual(suggestTags(groups, '길').map(g => g.tag), ['별빛길']); assert.equal(suggestTags(groups, '').length, 4); assert.equal(suggestTags(groups, 'st')[0].tag, 'Star');
});
test('노트 규칙은 그대로: 노트 화면은 하루 기록 태그 규칙을 부르지 않는다', () => {
  assert.doesNotMatch(readFileSync(new URL('../app/basket-notes.js', import.meta.url), 'utf8'), /diary-tags/);
  assert.match(readFileSync(new URL('../app/diary-tags.mjs', import.meta.url), 'utf8'), /from '\.\/note-tags\.mjs'/);
});
