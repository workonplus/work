// NRC1 노트 읽기 화면 체크: 읽는 화면에서 네모를 누르면 그 줄만 바뀐다 — 서식 노트는 n번째 체크 줄의 checked, 마크다운 노트는 그 줄의
// `[ ]`↔`[x]` 한 글자(나머지 글자는 그대로). 안쪽 목록·같은 글이 여러 줄·코드 칸 속 `- [ ]`·인용·CRLF, 누른 자리 고르기, 저장 줄 세우기.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const pin = JSON.parse(readFileSync('scripts/markdown/md-pin.json', 'utf8'));
const {default: MarkdownIt} = await import(`../${pin.folder}/markdown-it-${pin.packages['markdown-it'].version}/markdown-it.esm.min.mjs`);
const {createMarkdown, guardDateLines} = await import('../app/markdown-render.mjs');
const {markdownToDoc} = await import('../app/ed-markdown.mjs');
const {docChecks, setDocChecks, mdCheckLines, setMdChecks, pickBox, createCheckQueue} = await import('../app/note-check-model.mjs');

const view = createMarkdown(MarkdownIt), ed = new MarkdownIt({html: false, linkify: true, breaks: true});
const readView = text => mdCheckLines(view, guardDateLines(text), 'view');
const readEd = text => mdCheckLines(ed, guardDateLines(String(text)).replace(/\r\n?/g, '\n'), 'ed');
const flip = (text, n, read = readView) => { const lines = read(text); return setMdChecks(text, lines, new Map([[n, !lines[n].checked]]), read); };
// 한 글자만 다르다
function oneChar(a, b) { assert.equal(a.length, b.length); const d = [...a].map((c, i) => (c === b[i] ? null : i)).filter(i => i !== null); assert.equal(d.length, 1); return d[0]; }

const MD = ['# 챙길 것', '', '- [ ] 접수', '  - [ ] 접수', '  - [x] 사진', '- [ ] 접수', '', '```', '- [ ] 접수', '```', '', '글 중간의 [ ] 는 체크가 아니다', '', '1. [ ] 번호 줄', '> - [x] 인용 속', '', '* [X] 큰 엑스', '- `[ ]` 코드 글자'].join('\n');

test('markdown: the check lines are the ones markdown-it draws as boxes, in order, with their line numbers', () => {
  assert.deepEqual(readView(MD), [{line: 2, checked: false}, {line: 3, checked: false}, {line: 4, checked: true}, {line: 5, checked: false}, {line: 13, checked: false}, {line: 14, checked: true}, {line: 16, checked: true}]);
  // 편집기 변환(그림이 있는 마크다운 노트)은 글머리 목록만 체크 줄 — 번호 줄은 아니다
  assert.deepEqual(readEd(MD).map(x => x.line), [2, 3, 4, 5, 14, 16]);
});
test('markdown: pressing one box changes one letter of that line only — same letters on other lines, nested lines, code block untouched', () => {
  const lines = MD.split('\n');
  for (const [n, line, to] of [[0, 2, 'x'], [1, 3, 'x'], [2, 4, ' '], [3, 5, 'x'], [4, 13, 'x'], [5, 14, ' '], [6, 16, ' ']]) {
    const next = flip(MD, n), at = oneChar(MD, next), out = next.split('\n');
    assert.equal(next[at], to);
    assert.deepEqual(out.map((l, i) => (l === lines[i] ? null : i)).filter(i => i !== null), [line]);
    assert.equal(out[8], '- [ ] 접수'); // 코드 칸 속 줄은 그대로
  }
  assert.equal(flip(MD, 1).split('\n')[3], '  - [x] 접수');
  assert.equal(flip(flip(MD, 1), 1), MD); // 다시 누르면 처음 글자 그대로
});
test('markdown: CRLF letters, a tab after the marker and trailing spaces stay exactly as written', () => {
  const text = '- [ ] 하나  \r\n-\t[x] 둘\r\n\r\n   3) [ ] 셋\r\n';
  assert.equal(flip(text, 1), '- [ ] 하나  \r\n-\t[ ] 둘\r\n\r\n   3) [ ] 셋\r\n');
  assert.equal(flip(text, 2), '- [ ] 하나  \r\n-\t[x] 둘\r\n\r\n   3) [x] 셋\r\n');
});
test('markdown: several presses at once, and a refusal when the letters are not the ones read', () => {
  const lines = readView(MD);
  const next = setMdChecks(MD, lines, new Map([[0, true], [2, false], [3, false]]), readView); // 3번은 이미 그 값
  assert.equal(next.split('\n')[2], '- [x] 접수'); assert.equal(next.split('\n')[4], '  - [ ] 사진'); assert.equal(next.split('\n')[5], '- [ ] 접수');
  assert.equal(setMdChecks(MD.replace('- [ ] 접수', '- [x] 접수'), lines, new Map([[0, true]]), readView), null); // 읽은 것과 다른 글
  assert.equal(setMdChecks(MD, lines, new Map([[9, true]]), readView), null); // 없는 차례
  assert.equal(setMdChecks(MD, lines, new Map([[0, true]]), () => []), null); // 다시 읽었을 때 다른 것이 달라졌으면 버린다
});
test('markdown with a photo: the boxes drawn by the editor conversion match the lines counted', () => {
  const text = '![현장](drive:abc123)\n\n- [ ] 하나\n- 그냥 줄\n- [x] 둘\n  - [ ] 안쪽\n\n```\n- [ ] 코드\n```\n';
  const doc = markdownToDoc(ed, guardDateLines(text));
  assert.equal(docChecks(doc).length, readEd(text).length);
  assert.deepEqual(docChecks(doc).map(x => x.checked), readEd(text).map(x => x.checked));
  assert.equal(flip(text, 2, readEd), text.replace('  - [ ] 안쪽', '  - [x] 안쪽'));
});

const P = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const LI = (text, attrs, ...more) => ({type: 'list_item', ...(attrs ? {attrs} : {}), content: [P(text), ...more]});
const CHECK = (...items) => ({type: 'bullet_list', attrs: {marker: 'check'}, content: items});
const DOC = {v: 'ed1', doc: {type: 'doc', content: [
  P('머리'),
  CHECK(LI('접수', {checked: false}, CHECK(LI('접수', {checked: true}), LI('사진', {checked: false, gtask: 'gt_1'}))), LI('접수', {checked: false})),
  {type: 'bullet_list', content: [LI('체크 아닌 줄')]},
  {type: 'code_block', content: [{type: 'text', text: '- [ ] 접수'}]},
  {type: 'toggle', attrs: {open: false}, content: [P('접기'), CHECK(LI('접기 속', {checked: false}))]},
]}};
test('doc: check lines are counted in reading order (nested, folded), plain bullets and code are not', () => {
  assert.deepEqual(docChecks(DOC), [{checked: false, gtask: null}, {checked: true, gtask: null}, {checked: false, gtask: 'gt_1'}, {checked: false, gtask: null}, {checked: false, gtask: null}]);
});
test('doc: only the pressed line changes, the given value is not touched', () => {
  const before = JSON.stringify(DOC), next = setDocChecks(DOC, new Map([[1, false], [3, true]]));
  assert.equal(JSON.stringify(DOC), before);
  assert.deepEqual(docChecks(next).map(x => x.checked), [false, false, false, true, false]);
  const undo = setDocChecks(next, new Map([[1, true], [3, false]]));
  assert.equal(JSON.stringify(undo), before);
  assert.equal(setDocChecks(DOC, new Map([[7, true]])), null);
  assert.equal(setDocChecks(null, new Map([[0, true]])), null);
});

test('press place: the 44px place ends where the letters start, and of two places the nearer box wins', () => {
  const rows = [0, 1, 2].map(i => ({left: 20, right: 44, top: 100 + i * 24, bottom: 124 + i * 24}));
  assert.equal(pickBox({x: 30, y: 112}, rows, 44), 0);
  assert.equal(pickBox({x: 2, y: 136}, rows, 44), 1);       // 네모 왼쪽 빈 곳(44px 안)
  assert.equal(pickBox({x: 30, y: 127}, rows, 44), 1);      // 두 줄 사이: 가까운 줄
  assert.equal(pickBox({x: 30, y: 92}, rows, 44), 0);       // 첫 줄 위 22px 안
  assert.equal(pickBox({x: 30, y: 70}, rows, 44), -1);
  assert.equal(pickBox({x: 45, y: 112}, rows, 44), -1);     // 글이 시작하는 곳부터는 아니다
  assert.equal(pickBox({x: 46, y: 112}, rows, 0), 0);       // PC: 네모 + 3px
  assert.equal(pickBox({x: 10, y: 112}, rows, 0), -1);
  assert.equal(pickBox({x: 30, y: 112}, [null, rows[0]], 44), 1);
});

test('save line: quick presses are saved one at a time and the last value of a line wins', async () => {
  const saves = []; let release;
  const q = createCheckQueue({save: wants => { saves.push([...wants]); return new Promise(r => { release = r; }); }});
  q.push(0, true); q.push(0, false); q.push(0, true); q.push(2, true);
  assert.equal(q.going(), true);
  await Promise.resolve(); await Promise.resolve();
  assert.deepEqual(saves, [[[0, true], [2, true]]]); // 첫 저장이 떠나기 전에 눌린 것은 한 번에
  q.push(0, false); q.push(1, true); q.push(0, true);
  release(); await new Promise(r => setTimeout(r)); 
  assert.deepEqual(saves[1], [[0, true], [1, true]]);
  release(); await q.settled();
  assert.equal(q.going(), false); assert.equal(saves.length, 2);
});
test('save line: a failure drops what was waiting and reports every line lost', async () => {
  const lost = []; let n = 0;
  const q = createCheckQueue({save: async () => { if (++n === 1) { q.push(5, true); throw new Error('x'); } }, onFail: (e, lines) => lost.push(lines.sort())});
  await q.push(1, true);
  assert.deepEqual(lost, [[1, 5]]); assert.equal(n, 1); assert.equal(q.going(), false);
  await q.push(1, true); assert.equal(n, 2);
});
