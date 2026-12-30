// ORGMOVE2 (저장소 단체 이전 마무리): Cloudflare 대문은 새 Pages 주소 하나에만 묻는다. 404여도 옛 주소로
// 다시 묻지 않고, 넘김(Location)은 새 Pages 주소만 이 주소로 바꾼다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import router, { resetManifestMemo } from '../../cloudflare/bokdoong-router.mjs';

const NEW = 'https://workonplus.github.io';

// answer(url) → Response | Error (thrown)
async function run(url, answer, { method = 'GET' } = {}) {
  const calls = [];
  const originalFetch = globalThis.fetch, originalCaches = globalThis.caches;
  globalThis.caches = undefined;
  globalThis.fetch = async input => {
    calls.push(input.url);
    const result = answer(input.url);
    if (result instanceof Error) throw result;
    return result;
  };
  try {
    const response = await router.fetch(new Request(url, { method }));
    return { response, calls };
  } finally {
    globalThis.fetch = originalFetch;
    globalThis.caches = originalCaches;
  }
}

const notFound = () => new Response('site not found', { status: 404 });

test('새 주소가 답하면 새 주소 한 번만 묻는다', async () => {
  for (const method of ['GET', 'HEAD']) {
    const { response, calls } = await run('https://bokdoong.com/work/app/auth-service.js', () => new Response('new bytes'), { method });
    assert.equal(response.status, 200, method);
    assert.deepEqual(calls, [`${NEW}/work/app/auth-service.js`], method);
  }
});

test('새 주소가 404이면 404를 돌려주고 다른 주소로 다시 묻지 않는다(옛 주소 재시도 없음)', async () => {
  for (const url of ['https://share.workonplus.com/work/share/share.css?v=1', 'https://bokdoong.com/work/app/?view=calendar', 'https://bokdoong.com/work/app/missing.js']) {
    const { response, calls } = await run(url, notFound);
    assert.equal(response.status, 404, url);
    assert.equal(calls.length, 1, url);
    assert.ok(calls[0].startsWith(`${NEW}/`), url);
  }
});

test('새 주소가 404가 아닌 실패(500)여도 다시 묻지 않는다', async () => {
  const { response, calls } = await run('https://bokdoong.com/work/app/app.js', () => new Response('err', { status: 500 }));
  assert.equal(response.status, 500);
  assert.deepEqual(calls, [`${NEW}/work/app/app.js`]);
});

test('허용되지 않은 경로는 Pages에 묻지 않는다(경로 검사 그대로)', async () => {
  const { response, calls } = await run('https://bokdoong.com/work/press/', notFound);
  assert.notEqual(response.status, 200);
  assert.equal(calls.some(url => url.startsWith(NEW)), false);
});

test('넘김: 새 Pages 주소만 이 주소로 바꾸고, 옛 주소·다른 출처는 그대로 둔다', async () => {
  for (const [origin, rewritten] of [[NEW, true], ['https://mj' + '880616.github.io', false], ['https://evil.github.io', false],
    ['https://workonplus.github.io.evil.example', false], ['http://workonplus.github.io', false]]) {
    const location = `${origin}/work/about/`;
    const { response } = await run('https://work.bokdoong.com/work/about',
      () => new Response(null, { status: 301, headers: { Location: location } }));
    assert.equal(response.headers.get('Location'), rewritten ? 'https://work.bokdoong.com/work/about/' : location, origin);
  }
});

test('넘김: 상대 주소 넘김은 새 주소 기준으로 읽어 이 주소로 바꾼다', async () => {
  const { response, calls } = await run('https://work.bokdoong.com/work/about',
    () => new Response(null, { status: 301, headers: { Location: '/work/about/' } }));
  assert.equal(calls.length, 1);
  assert.equal(response.headers.get('Location'), 'https://work.bokdoong.com/work/about/');
});

test('파일 확인표(asset-manifest)는 새 주소에서만 읽는다', async () => {
  resetManifestMemo();
  const sha = createHash('sha256').update('current bytes').digest('hex');
  const { response, calls } = await run('https://bokdoong.com/work/app/app.js?v=58', url => {
    if (url.startsWith(`${NEW}/work/app/asset-manifest.json?`)) return new Response(JSON.stringify({ assets: { 'app/app.js': { v: ['58'], sha256: sha } } }));
    return new Response('current bytes');
  });
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.ok(calls.every(url => url.startsWith(`${NEW}/`)));
  resetManifestMemo();
});
