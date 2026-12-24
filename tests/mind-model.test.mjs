// MIND-TAB: 생활 › 마음챙김 칸의 순수 계산(app/mind-model.mjs)과 고정 글감(app/mind-lines.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import * as M from '../app/mind-model.mjs';
import {LINES, LINE_CATS, lineOf, lineKind, linePool, nextLine} from '../app/mind-lines.mjs';
const NOW = new Date(2026, 11, 24, 14, 20, 0);
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('열쇠는 서버 검사(migration 20261226130000)와 같은 글자다', () => {
  const sql = read('supabase/migrations/20261226130000_mind_tab.sql');
  const inSql = keys => keys.every(k => sql.includes(`'${k}'`));
  assert.ok(inSql(M.WORDS.map(w => w[0])) && M.WORDS.length === 12);
  assert.ok(inSql(M.PLACES.map(w => w[0])) && inSql(M.HELPED.map(w => w[0])) && inSql(M.CATS.map(w => w[0])) && inSql(Object.keys(M.OUT)));
  assert.deepEqual(M.FIRST.map(p => p[0]), ['breath', 'leave', 'putdown']);
  assert.equal(M.MIND_FEATURE, 'full_app');
  // 화면 상한은 서버 상한보다 같거나 작다
  assert.ok(M.MAX.said <= 2000 && M.MAX.box <= 500 && M.MAX.line <= 200 && M.MAX.what <= 200 && M.MAX.outside <= 500 && M.MAX.phrase <= 200 && M.MAX.own <= 300 && M.MAX.source <= 200 && M.MAX.didCount <= 10 && M.MAX.did * M.MAX.didCount <= 2000);
});
test('다시 볼 때: 10분·1시간·내일(다음 날 9시), 남은 때 글', () => {
  assert.equal(M.reviewAt('10m', NOW).getTime() - NOW.getTime(), 600000);
  assert.equal(M.reviewAt('1h', NOW).getTime() - NOW.getTime(), 3600000);
  const t = M.reviewAt('tomorrow', NOW); assert.deepEqual([t.getDate(), t.getHours(), t.getMinutes()], [25, 9, 0]);
  assert.equal(M.remainText(M.reviewAt('10m', NOW), NOW), '10분 뒤');
  assert.equal(M.remainText(M.reviewAt('1h', NOW), NOW), '1시간 뒤');
  assert.equal(M.remainText(t, NOW), '내일');
  assert.equal(M.remainText(at(24, 14, 20), NOW), '지금 볼 때');
  assert.equal(M.remainText(at(22, 9), NOW), '지금 볼 때');
});
test('첫 화면의 다시 볼 글 줄에는 받은 말·답 글이 없다', () => {
  const p = {id: 'a', said: '비밀 받은 말', reply: '비밀 답', created_at: at(24, 14, 10), review_at: at(24, 14, 30), outcome: null};
  const line = M.waitLine(p, NOW);
  assert.equal(line, '오늘 14:10에 넣음 · 10분 뒤');
  assert.ok(!line.includes('비밀'));
  assert.deepEqual(M.waiting([p, {...p, id: 'b', outcome: 'keep'}]).map(x => x.id), ['a']);
  assert.equal(M.dueCount([p, {...p, id: 'c', review_at: at(24, 14, 0)}, {...p, id: 'd', review_at: at(24, 13), outcome: 'drop'}], NOW), 1);
});
test('날짜 글: 오늘·어제·월 일(연속 날짜·빈 날은 세지 않는다)', () => {
  assert.equal(M.dayText('2026-12-24', NOW), '오늘'); assert.equal(M.dayText('2026-12-23', NOW), '어제');
  assert.equal(M.dayText('2026-12-01', NOW), '12월 1일'); assert.equal(M.dayText('2025-12-31', NOW), '2025년 12월 31일');
  assert.ok(!Object.keys(M).some(k => /streak|score|goal/i.test(k)), '점수·연속 날짜·목표를 계산하는 것이 없다');
});
test('잠깐 멈춤 줄: 받은 말이나 답 하나는 있어야 하고, 모르는 값은 버리고, 길이를 자른다', () => {
  assert.equal(M.pauseRow(M.newPause(), NOW), null);
  const row = M.pauseRow({...M.newPause(), said: '  가짜 말  ', place: 'elsewhere', first: ['breath', 'x', 'breath'], fact: 'a'.repeat(600), when: '1h', unfair: 1}, NOW);
  assert.equal(row.said, '가짜 말'); assert.equal(row.place, null); assert.deepEqual(row.first, ['breath']); assert.equal(row.fact.length, 500); assert.equal(row.unfair, true);
  assert.equal(new Date(row.review_at).getTime() - NOW.getTime(), 3600000);
  assert.ok(M.pauseRow({...M.newPause(), reply: '답만'}, NOW));
});
test('두 칸·오늘 마음 줄', () => {
  assert.equal(M.controlRow({what: '', did: [], next: '', outside: ''}, NOW), null);
  const c = M.controlRow({what: '', did: [' 한 것 ', ''], next: '', outside: '밖'}, NOW);
  assert.deepEqual(c, {day: '2026-12-24', what: '—', did: ['한 것'], next: '', outside: '밖'});
  assert.equal(M.controlRow({what: '일', did: Array(14).fill('x'), next: '', outside: ''}, NOW).did.length, 10);
  assert.equal(M.moodRow([], '  ', NOW), null);
  assert.deepEqual(M.moodRow(['calm', 'nope', 'calm'], ' 한 줄 ', NOW), {day: '2026-12-24', words: ['calm'], line: '한 줄'});
});
test('이렇게 말해보기: 본보기 자리에 내 말, 그 뒤에 내 문장', () => {
  const texts = [{id: '1', kind: 'phrase', tag: 'pause', slot: 0, body: '내 말', created_at: '2026-12-01'}, {id: '2', kind: 'phrase', tag: 'pause', slot: null, body: '내 문장', created_at: '2026-12-02'}, {id: '3', kind: 'line', line_id: 7}, {id: '4', kind: 'own', body: '구절'}];
  const rows = M.phrasesOf('pause', texts);
  assert.deepEqual(rows.map(r => [r.text, r.mine]), [['내 말', true], [M.PHRASES0.pause[1], false], ['내 문장', true]]);
  assert.deepEqual(M.phrasesOf('refuse', texts).map(r => r.mine), [false, false]);
  assert.equal(M.mineCount(texts), 2); assert.deepEqual(M.keptIds(texts), [7]); assert.equal(M.ownLines(texts).length, 1);
  for (const [k] of M.CATS) assert.equal(M.PHRASES0[k].length, 2);
});
test("'오늘 기록에서' 후보는 개수·종류 숫자 문장뿐(제목·내용을 받지 않는다)", () => {
  assert.deepEqual(M.candidates(null), []);
  assert.deepEqual(M.candidates({meetings: 1, tasksDone: 3, calls: 0, steps: 5200, title: '비밀 제목', notes: 'x'}), ['회의 기록 1건 씀', '할 일 3개 끝냄', '5,200걸음 걸음']);
});
test('마음챙김 돌아보기: 이번 달 횟수만(풀이 문장·견주기 없음)', () => {
  const P = [
    {id: 'a', created_at: at(24, 9), outcome: null, helped: [], place: 'messenger'},
    {id: 'b', created_at: at(21, 15), outcome: 'edit', helped: ['time', 'write'], place: 'meeting'},
    {id: 'c', created_at: at(18, 23), outcome: 'drop', helped: ['time'], place: null},
    {id: 'old', created_at: new Date(2026, 10, 30, 10).toISOString(), outcome: 'keep', helped: ['breath'], place: 'phone'},
  ];
  const k = M.lookOf({pauses: P, controls: [{day: '2026-12-02'}, {day: '2026-11-30'}], moods: [{day: '2026-12-24'}, {day: '2026-12-20'}]}, NOW);
  assert.equal(k.count, 3); assert.equal(k.controls, 1); assert.equal(k.moodDays, 2);
  const bar = t => Object.fromEntries(k.bars.find(b => b.title === t).rows.map(r => [r.label, r.n]));
  assert.deepEqual(bar('다시 본 뒤'), {'그대로 둠': 0, '고쳐 씀': 1, '안 보냄': 1, '아직 안 봄': 1});
  assert.deepEqual(bar('도움이 됐다고 표시한 것'), {'숨 고르기': 0, '자리 뜨기': 0, '물건 내려놓기': 0, '시간 두기': 2, '적어 보기': 1});
  assert.deepEqual(bar('때'), {'오전': 1, '오후': 1, '저녁': 0, '밤': 1});
  assert.equal(Object.values(bar('요일')).reduce((a, b) => a + b, 0), 3);
  assert.equal(M.TITLES.look, '마음챙김 돌아보기', "결산 화면 '돌아보기'와 이름이 겹치지 않게");
});
test('곁에 둘 말: 32개, 번호는 겹치지 않고, 모든 줄에 사람·출처·종류·갈래가 있다', () => {
  assert.equal(LINES.length, 32);
  assert.deepEqual(LINES.map(l => l.id), Array.from({length: 32}, (_, i) => i + 1));
  for (const l of LINES) {
    assert.ok(l.text && l.who && l.src && ['q', 'p', 'f'].includes(l.k) && LINE_CATS.includes(l.cat), `글감 ${l.id}`);
    assert.ok(lineKind(l).length > 0);
  }
  assert.equal(LINES.filter(l => l.k === 'f').length, 8);
  // 영화·드라마는 대사 없이 장면 글만: 따옴표로 옮긴 말이 없고, '장면 — 가져갈 생각' 꼴이다.
  for (const l of LINES.filter(x => x.k === 'f')) { assert.doesNotMatch(l.text, /["“”「」]/, `글감 ${l.id}`); assert.match(l.text, / — /, `글감 ${l.id}`); assert.equal(lineKind(l), '영화·드라마 장면'); }
  assert.equal(lineKind(lineOf(1)), '옮긴 말'); assert.match(lineKind(lineOf(13)), /연구을 풀어 쓴 글$/); assert.match(lineKind(lineOf(10)), /생각을 풀어 쓴 글$/);
  // 한 책에서 3개까지(풀어 쓴 글)
  const per = new Map(); for (const l of LINES.filter(x => x.k === 'p')) per.set(l.who + l.src, (per.get(l.who + l.src) || 0) + 1);
  assert.ok(Math.max(...per.values()) <= 3);
});
test('곁에 둘 말: 갈래 안에서 다 볼 때까지 같은 것이 다시 나오지 않는다', () => {
  assert.equal(linePool('전체').length, 32); assert.equal(linePool('영화·드라마').length, 8);
  assert.equal(LINE_CATS.slice(1, 5).reduce((n, c) => n + linePool(c).length, 0), 24, '장면은 영화·드라마 갈래에만');
  let seen = [], cur = 0; const got = [];
  for (let i = 0; i < 8; i++) { const n = nextLine('영화·드라마', seen, cur, () => 0.5); seen = n.seen; cur = n.id; got.push(n.id); }
  assert.equal(new Set(got).size, 8);
  const again = nextLine('영화·드라마', seen, cur, () => 0);
  assert.ok(linePool('영화·드라마').includes(again.id) && again.id !== cur, '한 바퀴 뒤에는 방금 본 것 말고');
});
test('화면 글자: 판정·진단·예측 꼴과 보내기 단추가 없다, 기기 저장이 없다', () => {
  const files = readdirSync(new URL('../app/', import.meta.url)).filter(f => /^mind[-.]/.test(f) && /\.(js|mjs|css)$/.test(f));
  assert.ok(files.includes('mind.js') && files.includes('mind-data.js') && files.includes('mind-model.mjs') && files.includes('mind-lines.mjs'));
  for (const f of files) {
    const src = read('app/' + f), code = src.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(code, /하는 편이|일 것 같아요|할 것 같아요|성향|유형|점수|연속 \d|연속 날|목표|진단|우울증|장애/, f);
    assert.doesNotMatch(code, /(?:local|session)(?:Storage)|(?:indexed)(?:DB)|document\.cookie/, f);
    assert.doesNotMatch(code, />보내기<|>전송<|>공유<|navigator\.share|tg-send|\/functions\/v1\//, f);
    assert.doesNotMatch(code, /ai-assist|app_collab_|app_trash_|ledger|weekly|app_notes\b/, f);
  }
  // 표 이름은 서버 길 모듈 한 곳에서만 만든다
  for (const f of files.filter(x => x !== 'mind-data.js')) assert.doesNotMatch(read('app/' + f).replace(/^\s*\/\/.*$/gm, ''), /app_mind_/, f);
  assert.equal(M.NOTICE_TEXT, '다시 볼 글이 있어요');
});
test('머리 줄 ‖ 단추 모듈: 같은 기능 키·같은 고정 문장, 받은 말을 읽지 않고, 화면 프로그램을 미리 받지 않는다', async () => {
  const src = read('app/mind-anywhere.js'), code = src.replace(/^\s*\/\/.*$/gm, '');
  assert.match(code, /PAUSE_FEATURE = 'full_app'/); assert.match(code, /REMIND_TEXT = '다시 볼 글이 있어요'/);
  assert.equal(M.NOTICE_TEXT, '다시 볼 글이 있어요');
  assert.doesNotMatch(code, /^import .*mind\.js/m, 'mind.js는 누를 때만(import())');
  assert.deepEqual([...code.matchAll(/^import .* from '(.+)';$/gm)].map(m => m[1]), ['./menu-layout.js']);
  assert.doesNotMatch(code, /said|reply|final|\.body/);
  assert.match(code, /Array\.isArray\(f\) && f\.includes\(PAUSE_FEATURE\)/, '기능 답을 모르면 만들지 않는다');
  // 다시 볼 때 읽기는 id와 시각만
  assert.match(read('app/mind-data.js'), /outcome=is\.null&select=id,review_at&/);
  assert.match(read('app/topbar-actions.js'), /^import '\.\/mind-anywhere\.js';/m);
});
