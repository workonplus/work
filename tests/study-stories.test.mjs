// STUDY-TAB 한국사 긴 이야기·유물 사진(설계 docs/design/study-tab.md 2절).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, statSync} from 'node:fs';
import {LESSONS} from '../app/study/history-items.mjs';
import {STORIES, RELICS} from '../app/study/history-stories.mjs';

// 풀이가 필요 없는 일상말(이야기에는 말끝이 달라져 나온다).
const PLAIN = new Set(['설립', '왜를', '옮김', '이김', '정함', '파견', '세움', '개편', '맞섬', '왔다가', '뽑음', '쫓겨남',
  '얻음', '만듦', '꾀함', '이끎', '죽은', '삼은', '땅(태조)', '땅으로', '끝의', '은으로', '돈(숙종)', '없앰', '설계', '그린', '하나', '원인', '다툼', '이끈', '일어난', '때의', '유통', '줄임', '나름', '대는', '시작', '걷음', '찍은', '맺음', '섬을', '보낸', '사절', '맞서', '씀(1904.2)', '둠(1904.8)', '막음', '끊기', '이끔', '이끌고', '손잡음', '일어남', '함(1946)', '감(1948.4)', '뽑음(1948)', '계기가', '됨(1950.9)', '맞선']);
const tight = t => t.replace(/[\s『』「」]/g, '');
test('단서에 나오는 말은 그날 이야기 안에서 모두 풀어 준다', () => {
  assert.equal(STORIES.length, LESSONS.length);
  STORIES.forEach((parts, i) => {
    const text = tight(parts.flatMap(([h, ps]) => [h, ...ps]).join(' ')), miss = [];
    for (const [clue, answer] of LESSONS[i].k) for (const w of [...clue.split(/[,·]/), answer]) {
      // 토막 낱말이 모두 이야기에 있어야 한다(말끝·토씨가 달라도 되게 앞 두 글자로 본다).
      for (const one of w.trim().split(/\s+/)) { const key = tight(one).slice(0, 2); if (key.length === 2 && !PLAIN.has(one) && !text.includes(key)) miss.push(`${answer}: ${one}`); }
    }
    assert.deepEqual(miss, [], `${i + 1}일차 ${LESSONS[i].t}`);
  });
});

test('유물 사진: 파일·출처·보기가 갖춰져 있고, 모두 이야기에서 한 번씩 보이며, 물음이 답을 말하지 않는다', () => {
  const used = STORIES.flatMap(s => s.flatMap(x => x[2] || []));
  assert.deepEqual([...used].sort(), Object.keys(RELICS).sort());
  const doc = readFileSync(new URL('../docs/design/study-tab.md', import.meta.url), 'utf8');
  for (const [name, r] of Object.entries(RELICS)) {
    assert.ok(existsSync(new URL(r.src)), name); assert.ok(statSync(new URL(r.src)).size < 200_000, name);
    // 화면의 출처와 문서 표가 같다: 만든 이·원본 주소·조건문 주소·고친 것
    const b = r.by, row = doc.split('\n').find(l => l.startsWith(`| ${name} |`)) || ''; assert.ok(r.t && r.look && b.who && b.edit, name);
    assert.match(b.page, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:[^ ]+\.jpg$/, name); assert.ok(b.termsUrl.startsWith('https://') || b.terms === '저작권 끝남', name);
    if (b.terms.startsWith('공공누리')) assert.ok(b.site.startsWith('https://') && /(박물관|청)$/.test(b.who), name);
    assert.ok(b.role || b.terms === '저작권 끝남', name);
    for (const x of [b.site ? `${b.role} [${b.who}](${b.site})` : `| ${b.role ? `${b.role} ` : ''}${b.who}`, b.page, b.terms, b.termsUrl, b.edit]) assert.ok(row.includes(x), `${name} 문서: ${x}`);
    assert.equal(new Set([r.answer, ...r.others]).size, 4, name); assert.ok(!r.ask.includes(r.answer), name);
  }
});
