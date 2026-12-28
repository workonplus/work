// 정해진 매체 밖의 주소(채널 기사·주소로 보관·뉴스방 제목 읽기)는 공용 주소 확인(_shared/address-guard.ts)을 지난 뒤에만 읽는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const G = await import('../../supabase/functions/_shared/address-guard.ts');
const F = await import('../../supabase/functions/_shared/feed-fetch.ts');
const read = p => readFileSync(new URL('../../supabase/functions/' + p, import.meta.url), 'utf8');
const PUBLIC_IP = '93.184.216.34';
const reader = (resolve, pages) => {
  const asked = [];
  const doFetch = async url => { asked.push(url); return pages[url] ?? new Response('', {status: 404}); };
  const r = F.makeFeedReader({doFetch: G.makeGuardedFetch(doFetch, resolve, G.newGuardState()), sleep: async () => {}, log: () => {}, userAgent: 'T', robotsAgent: 'T',
    gapMs: 0, allow: F.openArticleUrl, now: () => 0, skipRobots: true});
  return {r, asked};
};

test('공개 주소로 풀리는 이름만 읽고, 그 밖·못 푸는 이름·확인 기능 없음은 요청 0번', async () => {
  const url = 'https://news.example.org/a', ok = () => ({[url]: new Response('본문', {headers: {'content-type': 'text/html; charset=utf-8'}})});
  const good = reader(async () => [PUBLIC_IP], ok());
  assert.equal((await good.r.get(url, 'text/html')).ok, true); assert.deepEqual(good.asked, [url]);
  for (const resolve of [async () => ['10.0.0.5'], async () => [PUBLIC_IP, '127.0.0.1'], async () => { throw new Error('x'); }, G.makeResolve(null)]) {
    const w = reader(resolve, ok());
    assert.equal((await w.r.get(url, 'text/html')).ok, false); assert.deepEqual(w.asked, []);
  }
});

test('옮겨 간 주소도 다시 확인한다', async () => {
  const from = 'https://short.example.org/a', to = 'https://inside.example.org/b';
  const w = reader(async host => (host === 'inside.example.org' ? ['192.168.0.9'] : [PUBLIC_IP]), {[from]: new Response('', {status: 302, headers: {location: to}})});
  assert.equal((await w.r.get(from, 'text/html')).ok, false); assert.deepEqual(w.asked, [from]);
});

test('열린 주소 규칙으로 읽는 곳은 모두 공용 확인을 거친다', () => {
  for (const file of ['news-feed/handler.ts', 'collector-feed/handler.ts', 'note-import/handler.ts', 'arsenal-photo/handler.ts']) {
    const src = read(file);
    assert.match(src, /from "\.\.\/_shared\/address-guard\.ts"/, file);
    for (const [call] of src.matchAll(/makeFeedReader\(\{[\s\S]*?\}\)/g)) {
      if (/allow: \(raw\) => allowedUrl\(/.test(call)) continue; // 카탈로그 호스트만
      assert.match(call, /doFetch: makeGuardedFetch\(/, `${file}: ${call.slice(0, 80)}`);
    }
  }
});
