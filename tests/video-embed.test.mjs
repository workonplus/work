// NOTE-유튜브보기: 유튜브 링크에서 영상 ID·시작 초만 꺼내고, 재생·그림 주소는 그 값으로 새로 만드는지(video-embed.mjs).
import test from 'node:test';
import assert from 'node:assert/strict';
import {youtubeVideo, embedUrl, thumbUrl, startSeconds} from '../app/video-embed.mjs';

const ID = 'dQw4w9WgXcQ';

test('the usual YouTube addresses give the 11-letter id and the start time', () => {
  assert.deepEqual(youtubeVideo(`https://www.youtube.com/watch?v=${ID}`), {id: ID, start: 0});
  assert.deepEqual(youtubeVideo(`https://youtube.com/watch?v=${ID}&t=90`), {id: ID, start: 90});
  assert.deepEqual(youtubeVideo(`https://m.youtube.com/watch?feature=share&v=${ID}&t=1m30s`), {id: ID, start: 90});
  assert.deepEqual(youtubeVideo(`https://youtu.be/${ID}?t=42s`), {id: ID, start: 42});
  assert.deepEqual(youtubeVideo(`https://youtu.be/${ID}?si=abc`), {id: ID, start: 0});
  assert.deepEqual(youtubeVideo(`https://www.youtube.com/shorts/${ID}`), {id: ID, start: 0});
  assert.deepEqual(youtubeVideo(`http://www.youtube.com/embed/${ID}?start=5`), {id: ID, start: 5});
  assert.deepEqual(youtubeVideo(`https://www.youtube.com/live/${ID}`), {id: ID, start: 0});
});

test('anything else gives nothing (other sites, schemes, odd ids, look-alike hosts, ports, logins)', () => {
  for (const bad of [
    `javascript:alert(1)//youtu.be/${ID}`, `data:text/html,youtu.be/${ID}`, `ftp://youtu.be/${ID}`,
    `https://youtube.com.evil.example/watch?v=${ID}`, `https://evil.example/watch?v=${ID}`, `https://evil.example/youtu.be/${ID}`,
    `https://notyoutube.com/watch?v=${ID}`, `https://www.youtube-nocookie.com/embed/${ID}`, `https://music.youtube.com/watch?v=${ID}`,
    `https://user@youtu.be/${ID}`, `https://youtu.be:8443/${ID}`,
    'https://www.youtube.com/watch?v=short', `https://www.youtube.com/watch?v=${ID}x`, 'https://www.youtube.com/watch?v=abc"def<g>h',
    `https://www.youtube.com/watch?v=${ID.slice(0, 10)}%22`, `https://youtu.be/${ID}/extra`, 'https://www.youtube.com/', 'https://www.youtube.com/channel/UC123',
    '', null, undefined, 42,
  ]) assert.equal(youtubeVideo(bad), null, String(bad));
});

test('the player and picture addresses are built from the id only', () => {
  assert.equal(embedUrl({id: ID, start: 0}), `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&playsinline=1&rel=0`);
  assert.equal(embedUrl({id: ID, start: 75}), `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&playsinline=1&rel=0&start=75`);
  assert.equal(thumbUrl({id: ID}), `https://i.ytimg.com/vi/${ID}/mqdefault.jpg`);
  assert.equal(embedUrl({id: 'x"><script>'}), '');
  assert.equal(thumbUrl({id: '../../a'}), '');
  assert.equal(embedUrl(null), '');
});

test('start times: seconds, 1h2m3s forms, nonsense → 0', () => {
  assert.equal(startSeconds('90'), 90);
  assert.equal(startSeconds('1h2m3s'), 3723);
  assert.equal(startSeconds('2m'), 120);
  assert.equal(startSeconds(''), 0);
  assert.equal(startSeconds('abc'), 0);
  assert.equal(startSeconds('-5'), 0);
  assert.equal(startSeconds('999999999'), 0);
});

test('the reader file keeps to syntax older Samsung Internet parses (the Web1 reader imports it through ed-render.mjs)', async () => {
  const {readFile} = await import('node:fs/promises');
  const src = await readFile(new URL('../app/video-embed.mjs', import.meta.url), 'utf8');
  const code = src.replace(/^\s*\/\/.*$/gm, '');
  for (const bad of ['?.', '??', 'replaceChildren', 'structuredClone', '.at(']) assert.equal(code.includes(bad), false, bad);
});

// 요청 4956 ①: 주소 바로 뒤에 띄지 않고 쓴 한글(조사·맺음말)은 링크에 넣지 않는다. 한글 경로·검색어는 그대로.
test('auto link: Korean particles glued to the end of an address stay outside the link', async () => {
  const {recordLinkParts} = await import('../app/video-embed.mjs');
  const url = line => recordLinkParts(line).find(p => p.url)?.url;
  for (const [line, want] of [
    ['https://example.org/a/page에서 확인', 'https://example.org/a/page'],
    ['https://example.org/view?id=12를', 'https://example.org/view?id=12'],
    ['https://example.org/a/page/에서', 'https://example.org/a/page/'],
    ['https://example.org/n/77입니다.', 'https://example.org/n/77'],
    ['https://example.org/a/page으로부터는', 'https://example.org/a/page'],
    ['(https://example.org/doc)에', 'https://example.org/doc'],
    ['https://example.org/wiki/A_(b)는', 'https://example.org/wiki/A_(b)'],
    ['https://example.org/page에서…', 'https://example.org/page'],
    ['https://example.org에서', 'https://example.org'],
  ]) assert.equal(url(line), want, line);
  for (const keep of [
    'https://example.org/wiki/서울', 'https://example.org/wiki/의', 'https://example.org/search?q=노동', 'https://example.org/a/가상_문서를',
    'https://example.org/wiki/2026년', 'https://example.org/a?q=2024가을', 'https://example.org/w/A도로', 'https://example.org/a?q=3도', 'https://example.org/a?q=5만', 'https://example.org/post/first-글', 'https://example.org/wiki/K리그',
  ]) assert.equal(url(keep + ' 참고'), keep, keep);
});
