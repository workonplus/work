// BLOG 주소 ①(docs/design/blog.md 6-4 ①, 요청 #3650): share-page-read가 받는 출처는 새 공유 화면·블로그 화면 둘뿐이다.
// 옛 공유 주소(work.bokdoong.com)는 사람을 301로 새 주소에 보내므로(oldShareMove) 6-4 ⑥에서 뺐다.
// 새 공유 주소(share.workonplus.com)는 앱(workonplus.com)과 다른 출처라야 한다 — 앱 출처는 이 함수 허용 목록에 넣지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {ALLOWED_ORIGINS} from '../supabase/functions/share-page-read/handler.ts';
import router, {SHARE_NEW_HOST, SHARE_OLD_HOST} from '../cloudflare/bokdoong-router.mjs';

test('share-page-read allows exactly the new share host and the blog, never the app origin', () => {
  assert.deepEqual([...ALLOWED_ORIGINS].sort(), ['https://bokdoong.com', 'https://share.workonplus.com']);
  for (const app of ['https://workonplus.com', 'https://www.workonplus.com', 'https://nojoplus.com', 'https://desk.bokdoong.com', `https://${SHARE_OLD_HOST}`]) {
    assert.equal(ALLOWED_ORIGINS.has(app), false, app);
  }
  assert.ok(ALLOWED_ORIGINS.has(`https://${SHARE_NEW_HOST}`));
  assert.equal(SHARE_NEW_HOST, 'share.workonplus.com');
  assert.notEqual(SHARE_NEW_HOST, 'workonplus.com');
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
