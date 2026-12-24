// MD-체크줄: "- [ ] 글"·"- [x] 글" in markdown letters become the editor's check list (a box), not letters after a bullet —
// the same form the read view of a note with a photo, the edit field and a markdown paste all start from.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const pin = JSON.parse(readFileSync('scripts/markdown/md-pin.json', 'utf8'));
const {default: MarkdownIt} = await import(`../${pin.folder}/markdown-it-${pin.packages['markdown-it'].version}/markdown-it.esm.min.mjs`);
const {markdownToDoc} = await import('../app/ed-markdown.mjs');
const {docToMarkdown} = await import('../app/ed-markdown-out.mjs');
const md = new MarkdownIt({html: false});
const lists = text => markdownToDoc(md, text).doc.content;
const letters = n => n.text ?? (n.content || []).map(letters).join('');

test('check lines become one check list with their ticks, and the box letters are gone', () => {
  const [list, ...more] = lists('- [ ] **1/5까지** 접수\n- [x] 전화\n- [X] 준비');
  assert.equal(more.length, 0);
  assert.equal(list.attrs.marker, 'check');
  assert.deepEqual(list.content.map(li => !!li.attrs?.checked), [false, true, true]);
  assert.deepEqual(list.content.map(letters), ['1/5까지 접수', '전화', '준비']);
  assert.equal(list.content[0].content[0].content[0].marks[0].type, 'strong');
});
test('spaced (loose) lists, inner lists and an empty box', () => {
  const [loose] = lists('- [ ] 하나\n\n- [x] 둘');
  assert.equal(loose.attrs.marker, 'check'); assert.equal(loose.content.length, 2);
  const [outer] = lists('- 묶음\n  - [x] 안쪽');
  assert.notEqual(outer.attrs?.marker, 'check');
  assert.equal(outer.content[0].content[1].attrs.marker, 'check');
  assert.equal(lists('- [ ] 글\n- [ ]')[0].content.length, 2);
});
test('a list mixing check lines and plain lines keeps the order: each run is its own list', () => {
  const out = lists('- 가\n- [ ] 나\n- [x] 다\n- 라');
  assert.deepEqual(out.map(l => l.attrs?.marker === 'check'), [false, true, false]);
  assert.deepEqual(out.map(letters), ['가', '나다', '라']);
});
test('letters that only look alike stay letters', () => {
  for (const text of ['- [가] 글', '- [ ]글', '- 글 [ ] 뒤', '- [xx] 글', '- `[ ]` 글', '1. [ ] 번호']) {
    const [list] = lists(text);
    assert.notEqual(list.attrs?.marker, 'check', text);
  }
  assert.equal(letters(lists('- [ ]글')[0]), '[ ]글');
});
test('written back out, the lines are the ones that were read', () => {
  const text = '- [ ] 접수\n- [x] 전화';
  const back = docToMarkdown(markdownToDoc(md, text));
  assert.equal(String(back?.text ?? back).trim(), text);
});
