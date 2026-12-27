// S62-02 MTG-원문칸넘침: 사업 보고 내용 안 주소(http·https만)를 링크·북마크 줄로 나누는 순수 함수. 네트워크 없음.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {recordLinkParts,bookmarkLine,linkHost} from '../app/record-links.mjs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');

test('줄 안 주소는 조각으로, 끝 문장부호·닫는 괄호는 주소에서 뺀다',()=>{
  assert.deepEqual(recordLinkParts('기사: https://news.example.org/a/b?id=1. 끝'),[{text:'기사: '},{url:'https://news.example.org/a/b?id=1'},{text:'. 끝'}]);
  assert.deepEqual(recordLinkParts('(https://example.com/x)'),[{text:'('},{url:'https://example.com/x'},{text:')'}]);
  assert.deepEqual(recordLinkParts('https://en.example.org/wiki/A_(b)'),[{url:'https://en.example.org/wiki/A_(b)'}]);
  assert.deepEqual(recordLinkParts('두 개 http://a.example.com 와 https://b.example.com/긴주소'),[{text:'두 개 '},{url:'http://a.example.com'},{text:' 와 '},{url:'https://b.example.com/긴주소'}]);
  assert.deepEqual(recordLinkParts('주소 없음'),[{text:'주소 없음'}]);
});
test('끝의 말줄임·가운뎃점·전각 문장부호는 주소에서 뺀다(주소 가운데 것은 그대로)',()=>{
  const url='https://example.org/a';
  for(const tail of ['…','‥','·','。','、','，','．','！','？','：','；','）','」','』','】','〉','》','〕','］','｝','…。）'])
    assert.deepEqual(recordLinkParts(url+tail),[{url},{text:tail}],tail);
  for(const kept of ['https://example.org/a…b','https://example.org/가·나','https://example.org/a。b','https://example.org/wiki/가（나）'])
    assert.deepEqual(recordLinkParts(kept),[{url:kept}],kept);
  assert.deepEqual(recordLinkParts('（https://example.org/a）'),[{text:'（'},{url},{text:'）'}]);
});
test('도메인만 쓴 주소 뒤에 붙은 한글은 뺀다. 한글 경로·숫자 단위와 한글 도메인의 한글은 그대로(경로 뒤 조사는 video-embed.test)',()=>{
  assert.deepEqual(recordLinkParts('https://example.org를 보세요'),[{url:'https://example.org'},{text:'를 보세요'}]);
  assert.deepEqual(recordLinkParts('http://news.example.co.kr:8080에서'),[{url:'http://news.example.co.kr:8080'},{text:'에서'}]);
  for(const kept of ['https://example.org/서울','https://example.org/a?q=3도','https://example.org/#가','https://한글.한국','https://www.example.한국'])
    assert.deepEqual(recordLinkParts(kept),[{url:kept}],kept);
});
test('http·https만 링크(javascript:·ftp:·data: 아님)',()=>{
  for(const bad of ['javascript:alert(1)','ftp://example.com/a','data:text/html,x','mailto:a@example.com'])assert.deepEqual(recordLinkParts(bad),[{text:bad}],bad);
  assert.equal(linkHost('javascript:alert(1)'),'');assert.equal(linkHost('https://www.example.co.kr/a'),'example.co.kr');
});
test('줄 전체가 주소 하나면 북마크 줄',()=>{
  assert.equal(bookmarkLine('  https://news.example.org/article/20261114000123  '),'https://news.example.org/article/20261114000123');
  assert.equal(bookmarkLine('기사 https://news.example.org/a'),'');
  assert.equal(bookmarkLine('https://a.example.com https://b.example.com'),'');
  assert.equal(bookmarkLine(''),'');
});
test('보기: 링크는 새 창(noopener), 바깥 주소를 읽어 오지 않는다, 긴 말은 칸 안에서 줄바꿈',()=>{
  const v=read('app/record-text-view.js'),css=read('app/meeting-ui.css');
  assert.match(v,/a\.target = '_blank'; a\.rel = 'noopener noreferrer';/);
  assert.doesNotMatch(v,/fetch\(|XMLHttpRequest|innerHTML/);
  assert.match(css,/\.mrd-text\{white-space:pre-wrap;overflow-wrap:anywhere;/);
});
