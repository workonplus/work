// 노트 사진 주소 붙여넣기(사용자 결정 2026-12-03 B안): 순수 부분(app/ed-image-link.mjs) — 어떤 글이 '사진 주소'인지,
// 서버가 준 사진 → 파일, 실패 까닭 → 일상어 안내. 편집기 동작은 tests/app-e2e/ed-image-link.spec.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import {imageLinkUrl, imageFileFrom, imageLinkFailText, imageLinkResult, IMAGE_LINK_MAX} from '../app/ed-image-link.mjs';

test('a pasted photo file address (https, jpg·jpeg·png·gif·webp) is a photo link; case and a query string do not matter', () => {
  for (const url of ['https://example.org/a.jpg', 'https://example.org/dir/a.JPEG', 'https://cdn.example.org/a.png?w=800&x=1', 'https://example.org/a.gif#top', 'https://example.org/a.webp'])
    assert.equal(imageLinkUrl(url), url, url);
  assert.equal(imageLinkUrl('  https://example.org/a.jpg \n'), 'https://example.org/a.jpg');
});

test('a page address, an address with other letters, plain http, svg, odd schemes stay letters', () => {
  for (const text of ['https://example.org/news/1', 'https://example.org/', 'https://example.org/a.html', 'https://example.org/a.svg', 'https://example.org/a.jpg.html',
    'http://example.org/a.jpg', 'ftp://example.org/a.jpg', 'javascript:alert(1)//a.jpg', 'data:image/png;base64,AAAA', '/a.jpg', 'a.jpg',
    'see https://example.org/a.jpg', 'https://example.org/a.jpg https://example.org/b.jpg', 'https://example.org/a.jpg\nhttps://example.org/b.jpg', '', '   ', null, undefined, 5])
    assert.equal(imageLinkUrl(text), null, String(text));
  assert.equal(imageLinkUrl('https://example.org/' + 'a'.repeat(2100) + '.jpg'), null);
  assert.equal(imageLinkUrl('https://user:pw@example.org/a.jpg'), null);
  assert.equal(imageLinkUrl('https://127.0.0.1/a.jpg'), null);
});

test('the server photo becomes a File with a safe name and its own type', () => {
  const data = btoa(String.fromCharCode(0xff, 0xd8, 0xff, 1, 2, 3));
  const file = imageFileFrom({ok: true, state: 'image', mime: 'image/jpeg', size: 6, data}, 'https://example.org/dir/My%20Pic.jpg?x=1');
  assert.equal(file.type, 'image/jpeg');
  assert.equal(file.size, 6);
  assert.match(file.name, /^[\w .-]+\.jpg$/);
  assert.ok(!/[\/\\?%]/.test(file.name));
  const odd = imageFileFrom({ok: true, state: 'image', mime: 'image/png', size: 6, data}, 'https://example.org/x/%00%2e%2e');
  assert.match(odd.name, /\.png$/);
});

test('a server answer that is not a photo is refused (wrong state, type, size, data)', () => {
  const data = btoa('abc');
  for (const bad of [null, {}, {ok: true, state: 'failed', reason: 'not_image'}, {ok: true, state: 'image', mime: 'image/svg+xml', size: 3, data},
    {ok: true, state: 'image', mime: 'image/png', size: 3, data: 5}, {ok: true, state: 'image', mime: 'image/png', size: 3, data: '***'},
    {ok: true, state: 'image', mime: 'image/png', size: 3, data: ''}])
    assert.equal(imageFileFrom(bad, 'https://example.org/a.png'), null, JSON.stringify(bad));
});

test('imageLinkResult: photo → file; failure → {fail: reason}', () => {
  const data = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47));
  assert.ok(imageLinkResult({ok: true, state: 'image', mime: 'image/png', size: 4, data}, 'https://example.org/a.png').file);
  assert.deepEqual(imageLinkResult({ok: true, state: 'failed', reason: 'too_big'}, 'https://example.org/a.png'), {fail: 'too_big'});
  assert.deepEqual(imageLinkResult({ok: true, state: 'failed', reason: 'weird'}, 'https://example.org/a.png'), {fail: 'busy'});
  assert.deepEqual(imageLinkResult(null, 'https://example.org/a.png'), {fail: 'busy'});
});

test('every failure reason has a plain Korean line that says the link stayed; no English or developer words', () => {
  for (const reason of ['blocked', 'not_image', 'too_big', 'timeout', 'not_found', 'http_error', 'unreachable', 'bot_check', 'redirect', 'daily_limit', 'login', 'forbidden', 'busy', 'nope']) {
    const text = imageLinkFailText(reason);
    assert.ok(text.length > 8 && /링크/.test(text), reason);
    assert.ok(!/[A-Za-z]{3,}/.test(text), text);
  }
  assert.match(imageLinkFailText('too_big'), /8MB/);
  assert.equal(IMAGE_LINK_MAX, 8 * 1024 * 1024);
});
