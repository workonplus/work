// MIND-TAB: 생활 › 마음챙김 칸의 순수 계산(app/mind-model.mjs)과 고정 글감(app/mind-lines.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import * as M from '../app/mind-model.mjs';
import {LINES, LINE_CATS, lineOf, lineKind, lineFrom, linePool, nextLine} from '../app/mind-lines.mjs';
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
test('다시 볼 글: 아직 고르지 않은 것과 때가 된 것', () => {
  const p = {id: 'a', created_at: at(24, 14, 10), review_at: at(24, 14, 30), outcome: null};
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
  // 내 낱말은 글 그대로 남는다(나중에 낱말을 고치거나 지워도 적은 날은 그대로)
  assert.deepEqual(M.moodRow(['calm', ' 든든함 ', 'calm', ''], ' 한 줄 ', NOW), {day: '2026-12-24', words: ['calm', '든든함'], line: '한 줄'});
  assert.equal(M.moodRow(Array.from({length: 40}, (_, i) => `낱말${i}`), '', NOW).words.length, 30);
  assert.equal(M.moodRow(['calm'], '', NOW, '2026-12-01').day, '2026-12-01');
  assert.equal(M.wordLabel('calm'), '차분함'); assert.equal(M.wordLabel('든든함'), '든든함'); assert.equal(M.wordValue(' 차분함 '), 'calm');
});
test('오늘 마음 낱말: 더하기·고치기·지우기, 지운 기본 낱말은 되살아나지 않고, 고른 낱말은 목록에 없어도 보인다', () => {
  assert.deepEqual(M.wordsOf([]).map(w => w.label), M.WORDS.map(w => w[1]));
  const T = (id, slot, body, created_at = id) => ({id, kind: 'word', slot, body, created_at});
  const texts = [T('b', null, '홀가분함'), T('a', null, '든든함'), T('c', 0, '편안함'), T('d', 1, null), {id: 'x', kind: 'phrase', tag: 'ask', slot: 1, body: '문장'}];
  const list = M.wordsOf(texts);
  assert.deepEqual(list.slice(0, 2).map(w => w.label), ['편안함', '고마움'], '첫 자리는 고친 글, 둘째(뿌듯함)는 지움');
  assert.deepEqual(list.slice(-2).map(w => w.label), ['든든함', '홀가분함'], '내 낱말은 적은 차례로 끝에');
  assert.equal(list.length, 13);
  // 지운 낱말을 오늘 골라 두었으면 그 낱말도 보인다(말없이 사라지지 않게)
  assert.deepEqual(M.wordsOf(texts, ['proud', '든든함']).slice(-1).map(w => [w.v, w.label, w.gone]), [['proud', '뿌듯함', true]]);
  // 지운 기본 낱말을 내가 다시 더하면 같은 값이라 지난 날과 이어진다
  assert.equal(M.wordsOf([T('d', 1, null), T('e', null, '뿌듯함')]).at(-1).v, 'proud');
  assert.equal(new Set(M.wordsOf([T('f', null, '차분함')]).map(w => w.v)).size, 12, '같은 낱말은 한 번만');
});
test('이렇게 말해보기: 내 문장 먼저, 예시는 받는 사람마다, 고치면 그 자리에 내 말, 지우면 되살아나지 않는다', () => {
  const at0 = M.PHRASES0.pause[0], at1 = M.PHRASES0.pause[1];
  const texts = [{id: '1', kind: 'phrase', tag: 'pause', slot: at0[0], body: '내 말', created_at: '2026-12-01'}, {id: '2', kind: 'phrase', tag: 'pause', slot: null, body: '내 문장', created_at: '2026-12-02'},
    {id: '5', kind: 'phrase', tag: 'pause', slot: at1[0], body: null, created_at: '2026-12-02'}, {id: '6', kind: 'phrase', tag: 'pause', slot: 0, body: '옛 예시를 고친 말', created_at: '2026-12-01'},
    {id: '3', kind: 'line', line_id: 7}, {id: '4', kind: 'own', body: '구절'}];
  const rows = M.phrasesOf('pause', texts);
  assert.deepEqual(rows.slice(0, 3).map(r => [r.text, r.mine, r.who]), [['옛 예시를 고친 말', true, ''], ['내 문장', true, ''], ['내 말', true, 'close']]);
  assert.ok(!rows.some(r => r.text === at1[2]), '지운 예시');
  assert.equal(rows.length, M.PHRASES0.pause.length - 1 + 2);
  assert.ok(M.phrasesOf('refuse', texts).every(r => !r.mine));
  assert.equal(M.mineCount(texts), 3); assert.deepEqual(M.keptIds(texts), [7]); assert.equal(M.ownLines(texts).length, 1);
  assert.equal(M.phraseCount([]), 80);
  assert.equal(M.replyPicks([]).length, 6); assert.deepEqual([...new Set(M.replyPicks([]).map(p => p.who))], ['close', 'peer', 'elder']);
  assert.equal(M.replyPicks([{id: '9', kind: 'phrase', tag: 'boundary', slot: null, body: '내 선 긋기', created_at: '1'}])[0].text, '내 선 긋기');
});
test('말해보기 예시 글: 상황마다 받는 사람 셋에 넷 이상, 자리 번호는 겹치지 않고, 말투 기준을 지킨다', () => {
  for (const [tag] of M.CATS) {
    const list = M.PHRASES0[tag];
    assert.equal(new Set(list.map(p => p[0])).size, list.length, tag); assert.ok(list.every(p => p[0] >= 10 && p[0] <= 999), `${tag}: 옛 0·1번은 다시 쓰지 않는다`);
    for (const [who] of M.AUDIENCES) assert.ok(list.filter(p => p[1] === who).length >= 4, `${tag} ${who}`);
  }
  const all = Object.values(M.PHRASES0).flat().map(p => p[2]);
  assert.equal(new Set(all).size, all.length);
  for (const t of all) {
    assert.ok(t.length <= 60, t); assert.ok(t.split(/[.?!] ?/).filter(Boolean).every(x => /(요|죠)(ㅜㅜ|ㅎㅎ)?$/.test(x) || /요(ㅜㅜ|ㅎㅎ) /.test(x)), `해요체로 끝난다: ${t}`);
    assert.doesNotMatch(t, /당신|습니다|십시오|하세요!|해야 (해요|합니다)|잘못하셨|왜 그|항상|맨날|때문에|최고|완벽|대단/, t);
  }
  assert.ok(all.filter(t => /ㅎㅎ|ㅜㅜ/.test(t)).length <= all.length / 8, 'ㅎㅎ·ㅜㅜ는 가끔만');
});
test('하루 기록의 그날 마음 줄: 오늘 마음 → 내가 한 것 → 잠깐 멈춤(시각순), 받은 말·답 글은 들어와도 싣지 않는다', () => {
  const secret = {said: '비밀 받은 말', reply: '비밀 답', final: '비밀 고친 답', took: '비밀 뜻'};
  const lines = M.dayMindLines({mood: {day: '2026-12-24', words: ['calm', '든든함'], line: '한 줄'},
    controls: [{id: 'c1', did: ['하나', '둘'], what: '비밀 일', outside: '비밀 밖'}, {id: 'c2', did: []}],
    pauses: [{id: 'p2', place: null, outcome: null, created_at: at(24, 15), ...secret}, {id: 'p1', place: 'meeting', outcome: 'drop', created_at: at(24, 9), ...secret}]});
  assert.deepEqual(lines.map(l => [l.kind, l.ref, l.at, l.label, l.title]), [
    ['mood', '2026-12-24', null, '오늘 마음', '차분함 · 든든함 — 한 줄'], ['control', 'c1', null, '내가 한 것', '하나 · 둘'],
    ['pause', 'p1', at(24, 9), '잠깐 멈춤', '회의 · 안 보냄'], ['pause', 'p2', at(24, 15), '잠깐 멈춤', '다시 볼 글']]);
  assert.ok(!JSON.stringify(lines).includes('비밀'));
  // 적은 것이 없으면(빈 줄·한 것 없는 일뿐이어도) 아무것도 없다
  for (const none of [null, {mood: null, controls: [], pauses: []}, {mood: {day: 'x', words: [], line: ''}, controls: [{id: 'c', did: ['']}], pauses: []}]) assert.deepEqual(M.dayMindLines(none), []);
  assert.deepEqual(M.dayMindLines({mood: {day: 'd', words: [], line: '글만'}}).map(l => l.title), ['글만']);
});
test('마음챙김 돌아보기 묶음은 없다: 묶음 다섯, 이번 달 횟수·막대를 세는 것이 화면·계산 어디에도 없다', () => {
  assert.deepEqual(Object.values(M.TITLES), ['잠깐 멈춤', '통제할 수 있는 것과 그렇지 않은 것', '오늘 마음', '이렇게 말해보기', '곁에 둘 말']);
  assert.deepEqual([...M.READING], ['practice', 'lines']);
  assert.ok(!('lookOf' in M));
  for (const f of ['app/mind.js', 'app/mind-model.mjs', 'app/mind.css']) assert.doesNotMatch(read(f), /돌아보기'|lookOf|lookHtml|mind-bar|barsHtml/, f);
});
test('곁에 둘 말: 196개, 번호는 이어지고, 인용에는 사람·출처, 앱에서 쓴 글에는 이름이 없다', () => {
  assert.equal(LINES.length, 196);
  assert.deepEqual(LINES.map(l => l.id), Array.from({length: 196}, (_, i) => i + 1), '번호를 다시 쓰거나 바꾸지 않는다(담은 말이 번호로 가리킨다)');
  for (const l of LINES) {
    assert.ok(l.text && ['q', 'o', 'p', 'f', 'w'].includes(l.k) && LINE_CATS.includes(l.cat), `글감 ${l.id}`);
    if (l.k === 'w') { assert.equal(l.who + l.src, ''); assert.equal(lineFrom(l), ''); assert.doesNotMatch(l.text, /["“”「」『』]|했다고|말했|에 따르면/, `글감 ${l.id}`); }
    else { assert.ok(l.who && l.src, `글감 ${l.id}`); assert.equal(lineFrom(l), `${l.who} · ${l.src}`); }
    assert.ok(lineKind(l).length > 0); assert.doesNotMatch(lineKind(l), /undefined|연구을/);
    assert.ok([...l.text].length <= 120, `글감 ${l.id}`);
    // 의학적 효과를 약속하지 않는다
    assert.doesNotMatch(l.text, /낫는다|치료|완치|병이|약을 끊|효과가 있다/, `글감 ${l.id}`);
  }
  assert.equal(new Set(LINES.map(l => l.text)).size, 196);
  assert.deepEqual(Object.fromEntries(['q', 'o', 'p', 'f', 'w'].map(k => [k, LINES.filter(l => l.k === k).length])), {q: 145, o: 4, p: 15, f: 8, w: 24});
  // 영화·드라마는 대사 없이 장면 글만: 따옴표로 옮긴 말이 없고, '장면 — 가져갈 생각' 꼴이다.
  for (const l of LINES.filter(x => x.k === 'f')) { assert.doesNotMatch(l.text, /["“”「」]/, `글감 ${l.id}`); assert.match(l.text, / — /, `글감 ${l.id}`); assert.equal(lineKind(l), '영화·드라마 장면'); }
  assert.equal(lineKind(lineOf(1)), '옮긴 말'); assert.match(lineKind(lineOf(13)), /연구를 풀어 쓴 글$/); assert.match(lineKind(lineOf(10)), /생각을 풀어 쓴 글$/);
  // 저작권이 살아 있는 책은 한 책에서 3개까지(풀어 쓴 글)
  const per = new Map(); for (const l of LINES.filter(x => x.k === 'p')) per.set(l.who + l.src, (per.get(l.who + l.src) || 0) + 1);
  assert.ok(Math.max(...per.values()) <= 3);
});
test('곁에 둘 말: 글감마다 근거가 자료 파일에 있다(확인한 주소·원문·저작권), 화면은 그 파일을 받지 않는다', () => {
  const src = JSON.parse(read('docs/design/mind-lines-sources.json')), by = new Map(src.map(x => [x.id, x]));
  assert.equal(src.length, LINES.length); assert.equal(by.size, LINES.length);
  for (const l of LINES) {
    const x = by.get(l.id);
    assert.equal(x.text, l.text, `글감 ${l.id}`); assert.equal(x.kind, l.k, `글감 ${l.id}`); assert.ok(x.rights, `글감 ${l.id} 저작권 근거`);
    if (l.k === 'w') { assert.match(x.rights, /직접 쓴 글/); assert.equal(x.url, undefined); continue; }
    assert.equal(x.who, l.who, `글감 ${l.id}`); assert.equal(x.src, l.src, `글감 ${l.id}`); assert.match(x.url, /^https:\/\//, `글감 ${l.id}`); assert.match(x.checked, /^2026-12-2\d$/);
    if (l.id > 32) {
      assert.ok(x.original.length >= 5, `글감 ${l.id} 원문`); assert.match(x.by, l.k === 'o' ? /표기/ : /새로 옮김/);
      // 사람이 숨진 해가 적힌 것은 모두 1963년 앞(우리 저작권법에서 끝남)
      for (const m of x.rights.matchAll(/(\d{4})(?:·(\d{4}))?년 사망/g)) for (const y of [m[1], m[2]].filter(Boolean)) assert.ok(Number(y) < 1963, `글감 ${l.id}`);
    }
  }
  for (const f of readdirSync(new URL('../app/', import.meta.url)).filter(f => /^mind[-.]/.test(f))) assert.doesNotMatch(read('app/' + f).replace(/^\s*\/\/.*$/gm, ''), /mind-lines-sources/, f);
});
test('곁에 둘 말: 갈래 안에서 다 볼 때까지 같은 것이 다시 나오지 않는다', () => {
  assert.equal(linePool('전체').length, 196); assert.equal(linePool('영화·드라마').length, 8);
  for (const c of LINE_CATS.slice(1, 5)) assert.ok(linePool(c).length >= 35, `${c} ${linePool(c).length}`);
  assert.equal(LINE_CATS.slice(1, 5).reduce((n, c) => n + linePool(c).length, 0), 188, '장면은 영화·드라마 갈래에만');
  for (const [cat, size] of [['영화·드라마', 8], ['쉼', linePool('쉼').length]]) {
    let seen = [], cur = 0; const got = [];
    for (let i = 0; i < size; i++) { const n = nextLine(cat, seen, cur, () => 0.5); seen = n.seen; cur = n.id; got.push(n.id); }
    assert.equal(new Set(got).size, size);
    const again = nextLine(cat, seen, cur, () => 0);
    assert.ok(linePool(cat).includes(again.id) && again.id !== cur, '한 바퀴 뒤에는 방금 본 것 말고');
  }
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
test('머리 줄에 잠깐 멈춤 단추가 없고(코드·모양·부르는 곳), 다시 볼 때 알림만 남는다', () => {
  assert.ok(!readdirSync(new URL('../app/', import.meta.url)).includes('mind-anywhere.js'));
  for (const f of readdirSync(new URL('../app/', import.meta.url)).filter(f => /\.(js|mjs|css|html)$/.test(f))) assert.doesNotMatch(read('app/' + f), /mind-pause|mindPause|mind-anywhere/, f);
  const src = read('app/mind-remind.js'), code = src.replace(/^\s*\/\/.*$/gm, '');
  assert.match(code, /REMIND_FEATURE = 'full_app'/); assert.match(code, /REMIND_TEXT = '다시 볼 글이 있어요'/);
  assert.deepEqual([...code.matchAll(/^import .* from '(.+)';$/gm)].map(m => m[1]), ['./menu-layout.js'], 'mind.js는 [보기]를 누를 때만(import())');
  assert.doesNotMatch(code, /said|reply|final|\.body|createElement|openPause/);
  assert.match(code, /Array\.isArray\(f\) && f\.includes\(REMIND_FEATURE\)/, '기능 답을 모르면 읽지 않는다');
  // 다시 볼 때 읽기는 id와 시각만
  assert.match(read('app/mind-data.js'), /outcome=is\.null&select=id,review_at&/);
  assert.match(read('app/topbar-actions.js'), /^import '\.\/mind-remind\.js';/m);
});
test('통째 지우기는 없다: 단추·서버 부름·글자가 없고 한 건 삭제는 남는다', () => {
  for (const f of ['mind.js', 'mind-data.js', 'mind-model.mjs']) assert.doesNotMatch(read('app/' + f), /delete_all|deleteAll|wipe|모두 삭제/, f);
  assert.match(read('app/mind-data.js'), /export async function dropRow/);
});
