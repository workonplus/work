import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source=readFileSync(new URL('../../supabase/functions/public-policy-drive/index.ts', import.meta.url),'utf8');

test('Drive reconnect CORS explicitly allows every production Web2 origin',()=>{
  for(const origin of [
    'https://workonplus.github.io',
    'https://work.bokdoong.com',
    'https://desk.bokdoong.com',
    'https://bokdoong.com',
    'https://nojoplus.com',
    'https://workonplus.com'
  ]) assert.equal(source.includes(`'${origin}'`),true,origin);
  assert.equal(source.includes("ALLOWED_ORIGINS.has(origin) ? origin : 'https://workonplus.github.io'"),true);
  assert.match(source,/const ALLOWED_ORIGINS = new Set\(\[/);
});

test('Drive CORS allowlist is an exact set of six origins (ORGMOVE2: Pages is workonplus.github.io only) (no prefix or suffix match)',()=>{
  const block=source.match(/const ALLOWED_ORIGINS = new Set\(\[([\s\S]*?)\]\);/);
  assert.ok(block);
  const origins=[...block[1].matchAll(/'([^']+)'/g)].map(m=>m[1]).sort();
  assert.deepEqual(origins,[
    'https://bokdoong.com',
    'https://desk.bokdoong.com',
    'https://nojoplus.com',
    'https://workonplus.github.io',
    'https://work.bokdoong.com',
    'https://workonplus.com'
  ].sort());
  const uses=[...source.matchAll(/\borigin\b[^\n]*/g)].map(m=>m[0]);
  assert.equal(uses.some(line=>/origin\.(startsWith|endsWith|includes|indexOf|match)\(|\.(includes|indexOf)\(origin\)/.test(line)),false);
});


// 이슈 5561: workonplus.com에서 시작한 연결은 그 주소로 돌아간다. 고정한 두 주소 말고는 갈 수 없고, 화면이 보낸 값은 주소가 되지 않는다.
test('구글 연결은 고정한 두 주소로만 돌아온다: 출처·state 글자가 주소가 되지 못한다', () => {
  assert.equal(source.includes("const APP_URL = 'https://bokdoong.com/work/app/';"), true);
  assert.equal(source.includes("const WORKON_ORIGIN = 'https://workonplus.com';"), true);
  assert.equal(source.includes('const WORKON_APP_URL = `${WORKON_ORIGIN}/work/app/`;'), true);
  // 돌아갈 주소를 만드는 곳은 하나, 고를 수 있는 값은 위 두 상수뿐.
  assert.equal((source.match(/\bAPP_URL\b/g) || []).length, 2);
  assert.equal((source.match(/WORKON_APP_URL/g) || []).length, 2);
  assert.equal(source.includes("const u = new URL(state?.split('.').includes('won') ? WORKON_APP_URL : APP_URL);"), true);
  // 'won' 칸은 시작할 때 서버가 출처를 글자 그대로 견주어 적는다(별표·끝맞춤 없음).
  assert.equal((source.match(/WORKON_ORIGIN\b/g) || []).length, 3);
  assert.equal(source.includes("(req.headers.get('Origin') === WORKON_ORIGIN ? 'won.' : '')"), true);
  assert.doesNotMatch(source, /Response\.redirect\(|u\.host\s*=|returnOrigin|startedOn/);
  for (const name of ['google-calendar', 'google-tasks']) {
    const fn = readFileSync(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');
    assert.equal(fn.includes("const platform=url.searchParams.get('platform')==='android'?(req.headers.get('Origin')==='https://workonplus.com'?'android.won':'android'):req.headers.get('Origin')==='https://nojoplus.com'?'nojo':req.headers.get('Origin')==='https://workonplus.com'?'won':'web';"), true, name);
  }
});

test('마무리(finish)는 허용 출처의 POST·OPTIONS를 지금 CORS 그대로 받는다', () => {
  assert.match(source, /if \(req\.method === 'OPTIONS'\) return new Response\('ok', \{ headers: corsHeaders\(req\) \}\);/);
  assert.match(source, /'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'/);
  assert.match(source, /if \(requestedAction === 'finish'\)[^]*?return json\(req, await finishConnect\(req, body\?\.ticket\)\);/);
});
