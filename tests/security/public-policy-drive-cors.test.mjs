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


test('구글 연결은 한 주소로만 돌아온다: 출처·state가 돌아갈 곳을 고르지 못한다', () => {
  assert.equal(source.includes("const APP_URL = 'https://workonplus.com/work/app/';"), true);
  assert.equal((source.match(/new URL\(APP_URL\)/g) || []).length, 1);
  assert.doesNotMatch(source, /Response\.redirect\(|u\.host\s*=|returnOrigin|startedOn/);
  for (const name of ['google-calendar', 'google-tasks']) {
    const fn = readFileSync(new URL(`../../supabase/functions/${name}/index.ts`, import.meta.url), 'utf8');
    assert.equal(fn.includes("const platform=url.searchParams.get('platform')==='android'?'android':"), true, name);
  }
});

test('마무리(finish)는 허용 출처의 POST·OPTIONS를 지금 CORS 그대로 받는다', () => {
  assert.match(source, /if \(req\.method === 'OPTIONS'\) return new Response\('ok', \{ headers: corsHeaders\(req\) \}\);/);
  assert.match(source, /'Access-Control-Allow-Methods': 'GET, POST, OPTIONS'/);
  assert.match(source, /if \(requestedAction === 'finish'\)[^]*?return json\(req, await finishConnect\(req, body\?\.ticket\)\);/);
});
