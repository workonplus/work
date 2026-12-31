// BLOG 주소 ①(docs/design/blog.md 6-4 ①, 요청 #3650): share-page-read가 받는 출처는 새 공유 화면·블로그 화면 둘뿐이다.
// 옛 공유 주소(work.bokdoong.com)는 사람을 301로 새 주소에 보내므로(oldShareMove) 6-4 ⑥에서 뺐다.
// 새 공유 주소(share.bokdoong.com)는 앱(bokdoong.com)과 다른 출처라야 한다. 목록의 bokdoong.com은 옛 블로그 자리라 남은 줄이다(되돌리기 여유분,
// 뺄 때는 docs/design/domain-bokdoong.md 6절).
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WEB2_ORIGINS} from '../supabase/functions/_shared/web-cors.ts';
import {ALLOWED_ORIGINS} from '../supabase/functions/share-page-read/handler.ts';
import {SHARE_ORIGIN} from '../app/share-pages-model.mjs';
import {BLOG_ORIGIN} from '../app/blog-app-model.mjs';
import router, {BLOG_HOST, SHARE_KEPT_HOST, SHARE_NEW_HOST, SHARE_OLD_HOST} from '../cloudflare/bokdoong-router.mjs';

test('share-page-read allows exactly the share hosts and the blog hosts', () => {
  assert.deepEqual([...ALLOWED_ORIGINS].sort(), ['https://blog.bokdoong.com', 'https://bokdoong.com', 'https://share.bokdoong.com', 'https://share.workonplus.com']);
  for (const app of ['https://workonplus.com', 'https://www.workonplus.com', 'https://nojoplus.com', 'https://desk.bokdoong.com', `https://${SHARE_OLD_HOST}`]) {
    assert.equal(ALLOWED_ORIGINS.has(app), false, app);
  }
  assert.ok(ALLOWED_ORIGINS.has(`https://${SHARE_NEW_HOST}`));
  assert.ok(ALLOWED_ORIGINS.has(`https://${SHARE_KEPT_HOST}`), 'links already sent keep opening');
  assert.equal(SHARE_NEW_HOST, 'share.bokdoong.com');
  assert.equal(SHARE_KEPT_HOST, 'share.workonplus.com');
  assert.equal(SHARE_ORIGIN, `https://${SHARE_NEW_HOST}`);
  assert.equal(BLOG_ORIGIN, `https://${BLOG_HOST}`);
});

// BRAND-복둥닷컴 ③(docs/design/domain-bokdoong.md): 로그인 자료를 다루는 서버 함수는 앱의 새 주소(bokdoong.com)를 받고, 블로그·공유 주소는
// 받지 않는다(남이 쓴 글을 그리는 화면이 앱의 로그인 자리에 닿지 않게). 옛 폰 앱이 쓰는 workonplus.com도 그대로 받는다. 늘 정확한 글자 하나씩이다.
test('app functions accept bokdoong.com and workonplus.com exactly, never the blog or share hosts', () => {
  const read = file => readFileSync(new URL(`../supabase/functions/${file}`, import.meta.url), 'utf8');
  for (const file of ['auth-handoff/index.ts', 'public-policy-drive/index.ts', '_shared/web-cors.ts']) {
    const code = read(file).replace(/\/\/ .*$/gm, '');
    const origins = [...code.matchAll(/['"](https?:\/\/(?:[a-z0-9-]+\.)*(?:bokdoong|workonplus|nojoplus)\.com)['"]/g)].map(m => m[1]);
    // 이슈 5561: 드라이브 연결은 workonplus.com에서 시작했는지도 이 글자 하나(WORKON_ORIGIN)로 가른다.
    const twice = file.startsWith('public-policy-drive') ? 2 : 1;
    for (const [app, times] of [['https://bokdoong.com', 1], ['https://workonplus.com', twice]]) assert.equal(origins.filter(o => o === app).length, times, `${file} ${app}`);
    assert.deepEqual(origins.filter(o => /^http:|\/\/(?:blog|share|www)\./.test(o)), [], file);
    assert.doesNotMatch(code, /(?:endsWith|includes)\(['"]\.?(?:bokdoong|workonplus)|\*\.(?:bokdoong|workonplus)/, file);
  }
  for (const origin of ['https://bokdoong.com', 'https://workonplus.com']) assert.ok(WEB2_ORIGINS.has(origin), origin);
  for (const origin of ['https://blog.bokdoong.com', 'https://share.bokdoong.com', 'https://www.bokdoong.com', 'http://bokdoong.com', 'https://bokdoong.com.evil.example']) {
    assert.equal(WEB2_ORIGINS.has(origin), false, origin);
  }
});

// 빼도 되는 근거: 옛 주소의 공유 화면은 사람 브라우저에 화면(share.js)을 내주지 않고 301만 준다. 이 301을 없애려면 위 출처부터 다시 넣어야 한다.
test('people never get the share page on the old host, only a 301 to the new one', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error('nothing may be fetched for the old address'); };
  try {
    const ua = {'User-Agent': 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36 KAKAOTALK 10.8.0'};
    for (const path of ['/work/share', '/work/share/', `/work/share/?t=${'a1'.repeat(32)}`, '/work/share/?s=probe-check-abcdefgh', '/work/share/index.html', '/work/share/share.js']) {
      const response = await router.fetch(new Request(`https://${SHARE_OLD_HOST}${path}`, {headers: ua}));
      assert.equal(response.status, 301, path);
      assert.equal(new URL(response.headers.get('Location')).host, SHARE_NEW_HOST, path);
    }
  } finally { globalThis.fetch = original; }
});
