// BUG-공유링크멈춤: 공유 주소가 실제로 열리는 길을 Worker 쪽에서 지킨다(가짜 Pages만 씀, 비밀값·실제 글 없음).
// 1) 공유 화면(share/)이 부르는 모든 파일이 share.workonplus.com 안에서 직접(200) 나온다 — 다른 주소로 넘기는(302) 파일이 있으면
//    브라우저가 모듈 스크립트를 받지 못해 화면이 '불러오는 중…'에서 멈춘다.
// 2) 앱·블로그용 /work/app/ 나머지 주소는 지금처럼 Web2 쪽으로 넘어간다.
// 3) 옛 주소(?t=·#t=·끝 슬래시 없음·짧은 /s/ 주소)도 공유 화면으로 간다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, posix } from 'node:path';
import test from 'node:test';
import router, { SHARE_APP_FILES, shareAppFile } from '../../cloudflare/bokdoong-router.mjs';

const root = new URL('../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const TOKEN = 'ab12'.repeat(16);

async function fetchPath(url, upstream = () => new Response('가짜 파일', { headers: { 'Content-Type': 'text/javascript' } })) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async input => { calls.push(String(input.url || input)); return upstream(input); };
  try {
    const response = await router.fetch(new Request(url));
    return { response, calls };
  } finally {
    globalThis.fetch = original;
  }
}

// share/index.html·share.js가 상대 경로로 부르는 저장소 파일을 모은다(전이 import 포함).
function closureFrom(entries) {
  const seen = new Set();
  const queue = entries.slice();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    if (!/\.(?:mjs|js)$/.test(file)) continue;
    const source = read(file);
    for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"?]+)['"]/g)) queue.push(posix.normalize(posix.join(dirname(file), match[1])));
  }
  return [...seen];
}

test('every file the share page loads is answered on share.workonplus.com itself (no redirect to another host)', async () => {
  const html = read('share/index.html');
  const fromHtml = [...html.matchAll(/(?:href|src)="(\.{1,2}\/[^"?#]+)"/g)].map(m => posix.normalize(posix.join('share', m[1])));
  const files = closureFrom(fromHtml.filter(path => /\.(?:mjs|js)$/.test(path)));
  const all = new Set([...files, ...fromHtml]);
  assert.ok(all.has('app/sr-render.mjs') && all.has('share/share.js') && all.has('share/guard.js'), [...all].join(','));
  for (const file of all) {
    const { response, calls } = await fetchPath(`https://share.workonplus.com/work/${file}?v=0123456789`);
    assert.equal(response.status, 200, `${file} → ${response.status} ${response.headers.get('Location') || ''}`);
    assert.equal(response.headers.get('Location'), null, file);
    assert.match(calls[0], /^https:\/\/workonplus\.github\.io\/work\//, file);
  }
});

test('the list of app files kept on the share host is exactly what the share page needs', () => {
  const html = read('share/index.html');
  const fromHtml = [...html.matchAll(/(?:href|src)="(\.{1,2}\/[^"?#]+)"/g)].map(m => posix.normalize(posix.join('share', m[1])));
  const needed = new Set([...closureFrom(fromHtml.filter(path => /\.(?:mjs|js)$/.test(path))), ...fromHtml]
    .filter(path => path.startsWith('app/')).map(path => `/work/${path}`));
  assert.deepEqual([...needed].sort(), [...SHARE_APP_FILES].sort());
  // 이 목록에 없는 앱 파일, 다른 호스트는 해당 없음.
  assert.equal(shareAppFile('work.bokdoong.com', '/work/app/app.js'), false);
  assert.equal(shareAppFile('bokdoong.com', '/work/app/sr-render.mjs'), false);
});

test('other /work/app/ addresses on the share host still go to the Web2 host', async () => {
  for (const path of ['/work/app/', '/work/app/app.js', '/work/app/sr-render.mjs.map', '/work/app/index.html']) {
    const { response, calls } = await fetchPath(`https://work.bokdoong.com${path}`);
    assert.equal(response.status, 302, path);
    assert.match(response.headers.get('Location'), /^https:\/\/bokdoong\.com\/work\/app/, path);
    assert.equal(calls.length, 0, path);
  }
});

test('share addresses all reach the share page file (the link value never goes to Pages); old ones move there with 301', async () => {
  const page = 'https://share.workonplus.com/work/share/';
  // BLOG 주소 ②(요청 #3650): old work.bokdoong.com share links move to the same path and value on share.bokdoong.com (BRAND-복둥닷컴 ③).
  for (const url of [`https://work.bokdoong.com/work/share/?t=${TOKEN}`, 'https://work.bokdoong.com/work/share/']) {
    const { response, calls } = await fetchPath(url);
    assert.equal(response.status, 301, url);
    assert.equal(response.headers.get('Location'), url.replace('https://work.bokdoong.com', 'https://share.bokdoong.com'), url);
    assert.equal(calls.length, 0, url);
  }
  for (const url of [`${page}?t=${TOKEN}`, page, `${page}#t=${TOKEN}`]) {
    const { response, calls } = await fetchPath(url, () => new Response('<!doctype html>', { headers: { 'Content-Type': 'text/html' } }));
    assert.equal(response.status, 200, url);
    assert.equal(calls[0], 'https://workonplus.github.io/work/share/', url);
  }
  const noSlash = await fetchPath(`https://share.workonplus.com/work/share?t=${TOKEN}`);
  assert.equal(noSlash.response.status, 301);
  assert.equal(noSlash.response.headers.get('Location'), `${page}?t=${TOKEN}`);
  for (const host of ['bokdoong.com', 'nojoplus.com', 'workonplus.com']) {
    const short = await fetchPath(`https://${host}/s/meeting-notes-abcdefgh`);
    assert.equal(short.response.status, 302, host);
    assert.equal(short.response.headers.get('Location'), `https://${host === 'workonplus.com' ? 'share.workonplus.com' : 'share.bokdoong.com'}/work/share/?s=meeting-notes-abcdefgh`, host);
  }
});
