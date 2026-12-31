// 요청 5537번: 받은 사람 화면에서 제목과 같은 첫 줄·맨 앞 빈 줄을 뺀 사본(app/sr-render.mjs trimTop). 원본은 바꾸지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {trimTop} from '../app/sr-render.mjs';

const t = (text, marks) => marks ? {type:'text', text, marks} : {type:'text', text};
const p = (...content) => content.length ? {type:'paragraph', content} : {type:'paragraph'};
const doc = (...content) => ({type:'doc', doc:{v:'ed1', doc:{type:'doc', content}}});
const left = blocks => blocks[0].doc.doc.content;
const body = p(t('본문'));

test('제목과 같은 첫 줄과 둘레 빈 줄만 빼고, 원본은 그대로', () => {
  const blocks = [doc(p(), {type:'heading', attrs:{level:1}, content:[t(' 가짜 '), t('제목', [{type:'strong'}])]}, p(), p(t('  ')), body, p(), body)];
  const before = JSON.stringify(blocks);
  assert.deepEqual(left(trimTop('가짜  제목', blocks)), [body, p(), body]);
  assert.equal(JSON.stringify(blocks), before);
});
test('제목 줄은 한 번만 뺀다', () => {
  assert.deepEqual(left(trimTop('제목', [doc(p(t('제목')), p(t('제목')), body)])), [p(t('제목')), body]);
});
test('다르거나 글자 아닌 것이 있거나 링크면 그대로', () => {
  for (const first of [p(t('제목 2')), p(t('제목'), {type:'image', attrs:{}}), p(t('제목', [{type:'link', attrs:{href:'https://example.org'}}]))]) {
    const blocks = [doc(first, body)];
    assert.equal(trimTop('제목', blocks), blocks);
  }
});
test('글이 제목 한 줄뿐이면 빈 상자를 두지 않고, 빈 글·다른 블록·이상한 모양은 그대로', () => {
  assert.deepEqual(trimTop('제목', [doc(p(t('제목')), p())]), []);
  for (const blocks of [[doc(p(), p())], [{type:'summary', text:'제목'}, doc(p(t('제목')))], [], [{type:'doc'}], [null]]) assert.equal(trimTop('제목', blocks), blocks);
});
