// BRAND-복둥닷컴 ③(2026-12-29 사용자 결정): 서버(Edge 함수)와 주소 Worker가 내보내는 앱 이름도 이름 원본(app/brand/faces.mjs NAME) 하나를 따른다.
// - Edge 배포 묶음과 Worker는 app/을 불러오지 않으므로 같은 글자를 각각 한 줄(APP_NAME)에만 적고, 여기서 원본과 같은지 본다. 다른 줄은 APP_NAME을 쓴다.
// - 앞 이름(WORK ON+)은 이미 있는 드라이브·원드라이브 폴더 이름과 '이름이 바뀌었다'는 안내에만 남는다.
// 앱 화면 글자는 tests/brand-app-name.test.mjs, 더 옛 이름(Web2·노조+ 등)은 tests/brand-old-name-visible.test.mjs가 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {NAME} from '../app/brand/faces.mjs';
import {APP_NAME as SERVER_NAME, APP_NAMES, appNameFor} from '../supabase/functions/_shared/brand-folders.mjs';
import {APP_NAME as WORKER_NAME, movedNoticeHtml} from '../cloudflare/bokdoong-router.mjs';
import {SERVER_INFO} from '../supabase/functions/mcp-read/core.mjs';

const root = new URL('../', import.meta.url);
const tree = dir => readdirSync(new URL(`${dir}/`, root), {recursive: true}).map(f => `${dir}/${String(f).replaceAll('\\', '/')}`)
  .filter(f => /\.(?:mjs|ts)$/.test(f) && !/(?:^|\/)(?:node_modules|vendor)\/|\.test\./.test(f));
const FILES = [...tree('supabase/functions'), ...tree('cloudflare')];
// 주석만 비운다(줄 맨 앞 // · * 와 줄 끝의 // 설명). 글자 안의 '//'(주소)는 앞이 ':'라 남는다.
const noComments = text => text.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map(line => /^\s*(\/\/|\*)/.test(line) ? '' : line.replace(/(^|[\s;,{}()])\/\/\s.*$/, '$1')).join('\n');
const hits = pattern => FILES.flatMap(file => noComments(readFileSync(new URL(file, root), 'utf8')).split('\n')
  .flatMap(line => (pattern.test(line) ? [{file, text: line.trim().slice(0, 160)}] : [])));

test('서버와 Worker의 앱 이름은 이름 원본과 같다', () => {
  assert.equal(SERVER_NAME, NAME);
  assert.equal(APP_NAMES.now, NAME);
  assert.equal(appNameFor(), NAME);
  assert.equal(WORKER_NAME, NAME);
  assert.equal(SERVER_INFO.title, NAME);
  assert.equal(SERVER_INFO.name, 'workonplus', 'Claude 연결이 서버를 알아보는 식별자는 바뀌지 않는다(바뀌면 다시 연결해야 함)');
  for (const host of ['workonplus.com', 'nojoplus.com']) assert.ok(movedNoticeHtml('https://bokdoong.com/work/app/', host).includes(NAME), host);
});

// 요청 #5424: 드라이브 폴더 이름(DRIVE_BRAND·KNOWN_BRANDS)도 brand-folders.mjs 안에만 적는다. 앱 이름과 폴더 이름은 되돌리는 때가 달라 줄을 나눠 둔다.
test('이름을 글자로 적은 줄은 서버 한 파일(앱 이름 한 줄·폴더 이름 두 줄), Worker 한 줄뿐이다', () => {
  assert.deepEqual(hits(new RegExp(NAME)), [
    {file: 'supabase/functions/_shared/brand-folders.mjs', text: `export const DRIVE_BRAND = '${NAME}';`},
    {file: 'supabase/functions/_shared/brand-folders.mjs', text: `export const KNOWN_BRANDS = Object.freeze(['WORK ON+', '${NAME}']);`},
    {file: 'supabase/functions/_shared/brand-folders.mjs', text: `export const APP_NAME = '${NAME}';`},
    {file: 'cloudflare/bokdoong-router.mjs', text: `export const APP_NAME = '${NAME}';`}
  ]);
});

test('앞 이름은 옛 폴더 이름 목록과 바뀌었다는 안내에만 남는다', () => {
  const left = hits(/WORK ?ON\b/);
  const kept = {
    'supabase/functions/_shared/brand-folders.mjs': /(?:PAST|KNOWN)_BRANDS = Object\.freeze\(\['WORK ON\+'/,
    'cloudflare/bokdoong-router.mjs': /WORK ON\+는 이름이 \$\{APP_NAME\}으로 바뀌어/
  };
  assert.deepEqual(left.filter(h => !kept[h.file]?.test(h.text)), []);
});
