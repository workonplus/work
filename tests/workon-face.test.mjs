// 이슈 5561: workonplus.com에서는 화면 전체가 WORK ON+ 이름·아이콘으로 보이고, bokdoong.com은 바이트까지 지금과 같다.
// - 불러오기를 쓸 수 없는 HTML·설치 정보: Worker(cloudflare/workon-face.mjs)가 저장소의 실제 파일을 바꿔 준 결과에 운영자 이름이 한 글자도 없다.
// - 자바스크립트 이름: faces.mjs onHost. 서버 이름: 작업공간 기능(전체 기능)으로 가른다. 주소로는 아무 권한도 바뀌지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {FACES, NAME, WORKON_HOST, WORKON_ICON, WORKON_NAME, onHost, wordIn, withJosa} from '../app/brand/faces.mjs';
import {workonHtml, workonKind, workonManifest, workonMayRewrite, workonShareCard, workonText} from '../cloudflare/workon-face.mjs';
import {belongsElsewhere, workonUrl} from '../app/other-address-model.mjs';
import * as B from '../supabase/functions/_shared/brand-folders.mjs';
import {renameIfOld} from '../supabase/functions/_shared/app-folders.mjs';

const root = new URL('../', import.meta.url), read = path => readFileSync(new URL(path, root), 'utf8');
const PAGES = ['app/index.html', 'app/login/index.html', 'app/save/index.html', 'app/oauth-consent/index.html', 'app/native-callback.html', 'app/onedrive-return.html',
  'about/index.html', 'about/privacy/index.html', 'about/terms/index.html', 'about/delete-account/index.html'];
const scripts = html => [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]);
const srcs = html => [...html.matchAll(/<script\b[^>]*\ssrc="([^"]+)"/g)].map(m => m[1]);

test('HTML: 운영자 이름·주소가 한 글자도 남지 않고, 스크립트와 짜임은 그대로다', () => {
  for (const file of PAGES) {
    const html = read(file), out = workonHtml(html);
    assert.doesNotMatch(out, /복둥닷컴|(?<!work\.)bokdoong/, file);
    assert.doesNotMatch(out, /WORK ON\+(?:은|이|을|과|으로)(?![가-힣])/, `${file}: 조사`);
    assert.deepEqual(scripts(out), scripts(html), `${file}: 안쪽 스크립트(CSP 지문)는 바뀌지 않는다`);
    assert.deepEqual(srcs(out), srcs(html), file);
    for (const [, path] of out.matchAll(/["'](?:\.\.?\/)*(icons\/workon\/[^"']+)["']/g)) assert.ok(existsSync(new URL(`app/${path}`, root)), path);
    assert.doesNotMatch(out, /["'](?:\.\.?\/)*(?:icons\/)?app-icon[-.]/, `${file}: 강아지 아이콘이 남지 않는다`);
  }
  assert.match(workonHtml(read('app/index.html')), /<title>WORK ON\+<\/title>/);
  assert.match(workonHtml(read('app/login/index.html')), /href="https:\/\/workonplus\.com\/work\/about\/privacy\/"/);
  assert.match(workonHtml(read('about/index.html')), /href="https:\/\/workonplus\.com\/work\/app\/">WORK ON\+ 열기/);
  assert.doesNotMatch(workonHtml(read('about/index.html')), /새 주소/);
});
test('소개·처리방침 쪽 머리 그림·탭 아이콘과 공유 주소의 탭 아이콘도 WORK ON+의 기존 그림', async () => {
  for (const file of PAGES.filter(f => f.startsWith('about/'))) {
    const out = workonHtml(read(file)), paths = [...out.matchAll(/(?:href|src)="([^"]*app-icon[^"]*)"/g)].map(m => m[1]);
    assert.doesNotMatch(out, /logo-120/, file);
    assert.equal(paths.length, 2, file);
    for (const path of paths) assert.ok(existsSync(new URL(path, new URL(file, root))), `${file} ${path}`);
  }
  const seen = [], real = globalThis.fetch;
  globalThis.fetch = async request => { seen.push(new URL(request.url).pathname); return new Response('<svg/>', {headers: {'Content-Type': 'image/svg+xml'}}); };
  try {
    const router = (await import('../cloudflare/bokdoong-router.mjs')).default;
    for (const host of ['share.workonplus.com', 'share.bokdoong.com']) await router.fetch(new Request(`https://${host}/work/favicon.svg`));
    for (const host of [WORKON_HOST, 'bokdoong.com']) await router.fetch(new Request(`https://${host}/favicon.ico`));
  } finally { globalThis.fetch = real; }
  assert.deepEqual(seen, ['/work/app/icons/workon/app-icon.svg', '/work/favicon.svg', '/work/app/icons/workon/app-icon-48.png', '/work/personal/portal/favicon.ico']);
  for (const path of seen) assert.ok(existsSync(new URL(path.slice('/work/'.length), root)), path);
});

test('배포 빌드(번호 붙은 파일)도 같다: 아이콘은 이 주소의 것, 그 밖의 번호는 그대로', () => {
  const input = Object.fromEntries(['app/index.html', 'app/windows-manifest.json', 'app/app-icon.svg'].map(f => [f, read(f)]));
  const built = input['app/index.html'].replace('./app-icon.svg"', './app-icon.svg?v=0123456789"').replace('./styles.css"', './styles.css?v=abcdef0123"');
  const out = workonHtml(built);
  assert.ok(!out.includes('app-icon.svg?v=') && out.includes('"./icons/workon/app-icon.svg"'));
  assert.equal(out.includes('./styles.css?v=abcdef0123'), built.includes('./styles.css?v=abcdef0123'));
});
test('앱 설치 정보: 이름·설명·그림이 WORK ON+, 나머지 칸은 같다', () => {
  const before = JSON.parse(read('app/windows-manifest.json')), after = JSON.parse(workonManifest(read('app/windows-manifest.json')));
  assert.deepEqual([after.name, after.short_name], [WORKON_NAME, WORKON_NAME]);
  assert.equal(after.description, onHost(FACES.nojo, WORKON_HOST).description);
  assert.doesNotMatch(JSON.stringify(after), /복둥|bokdoong/);
  assert.equal(after.icons.length, before.icons.length);
  for (const icon of after.icons) assert.ok(existsSync(new URL(`app/${icon.src}`, root)), icon.src);
  for (const key of ['id', 'start_url', 'scope', 'display', 'background_color', 'theme_color', 'lang']) assert.equal(after[key], before[key], key);
});
test('바꾸는 자리: workonplus.com의 화면과 설치 정보만. 다른 주소·스크립트·편집기 틀은 그대로', () => {
  for (const path of ['/work/app/', '/work/app/index.html', '/work/app/login/', '/work/about/privacy/']) { assert.equal(workonKind(WORKON_HOST, path, 'text/html; charset=utf-8'), 'html'); assert.ok(workonMayRewrite(WORKON_HOST, path)); }
  assert.equal(workonKind(WORKON_HOST, '/work/app/windows-manifest.json', 'application/json'), 'manifest');
  for (const [host, path, type] of [['bokdoong.com', '/work/app/', 'text/html'], ['www.workonplus.com', '/work/app/', 'text/html'], ['share.workonplus.com', '/work/share/', 'text/html'], ['workonplus.com.evil.example', '/work/app/', 'text/html'],
    [WORKON_HOST, '/work/app/app.js', 'text/javascript'], [WORKON_HOST, '/work/app/hwp-lab/rhwp-0.8.7/studio/index.html', 'text/html'], [WORKON_HOST, '/work/app/sw.js', 'text/javascript']]) assert.equal(workonKind(host, path, type), null, host + path);
  assert.equal(workonText('복둥닷컴은 복둥닷컴이 복둥닷컴을 복둥닷컴과 복둥닷컴으로 복둥닷컴에 복둥닷컴이에요'), 'WORK ON+는 WORK ON+가 WORK ON+를 WORK ON+와 WORK ON+로 WORK ON+에 WORK ON+이에요');
  const card = workonShareCard(read('share/index.html'));
  assert.doesNotMatch(card.replace(/<!--[\s\S]*?-->/g, ''), /(?<!work\.)bokdoong/);
});
test('화면 자바스크립트의 이름: 이 호스트 하나에서만 바뀌고 단어표·메뉴·화면은 같다', () => {
  for (const face of Object.values(FACES)) {
    for (const host of ['bokdoong.com', 'www.workonplus.com', 'WORKONPLUS.COM', 'workonplus.com.evil.example', 'xworkonplus.com', '127.0.0.1', undefined]) assert.equal(onHost(face, host), face, String(host));
    const mine = onHost(face, WORKON_HOST);
    assert.deepEqual([mine.name, mine.shortName, mine.workon, mine.icon], [WORKON_NAME, WORKON_NAME, true, 'app/icons/workon/app-icon.svg']);
    assert.equal(mine.menu, face.menu); assert.equal(mine.views, face.views); assert.equal(mine.id, face.id);
    assert.deepEqual(Object.keys(mine.words), Object.keys(face.words));
    assert.doesNotMatch(JSON.stringify(mine), /복둥/);
  }
  assert.equal(wordIn(onHost(FACES.girok, WORKON_HOST), '노조+는'), 'WORK ON+는');
  assert.equal(withJosa(WORKON_NAME, '은'), 'WORK ON+는');
  assert.ok(existsSync(new URL(`app/${WORKON_ICON}`, root)));
  assert.deepEqual(readdirSync(new URL('app/icons/workon/', root)).filter(f => f.endsWith('.png')).sort(), readdirSync(new URL('app/icons/', root)).filter(f => f.endsWith('.png')).sort(), '아이콘 크기 종류가 같다');
});
test('운영자 주소의 안내: 전체 기능이 없다고 확인된 사람에게만, 모르면 열어 둔다', () => {
  assert.equal(belongsElsewhere('bokdoong.com', []), true);
  for (const [host, features] of [['bokdoong.com', ['full_app']], ['bokdoong.com', ['calls']], ['bokdoong.com', null], ['bokdoong.com', undefined], ['workonplus.com', []], ['workonplus.com', ['full_app']], ['127.0.0.1', []], ['desk.bokdoong.com', []]]) assert.equal(belongsElsewhere(host, features), false, host + JSON.stringify(features));
  // 앱이 첫 화면 전에 보는 같은 조건(안내 파일을 받지 않고 판정).
  const boot = read('app/custom-words-boot.js');
  assert.match(boot, /location\.hostname === 'bokdoong\.com' \?/); assert.match(boot, /Array\.isArray\(known\) && !isFullApp\(known\) \? \(await import\('\.\/other-address\.js'\)\)/);
  assert.equal(workonUrl('https://bokdoong.com/work/app/?view=basket&pane=note&note=x&handoff=s&access_token=t#access_token=t'), 'https://workonplus.com/work/app/?view=basket&pane=note&note=x');
});

// ---- 서버: 작업공간 기능으로 가르는 이름 --------------------------------------------------------------------------
test('서버 이름: 전체 기능(운영자)은 지금 그대로, 없으면 WORK ON+, 확인 못 하면 이미 있는 폴더를 바꾸지 않는다', () => {
  for (const kind of Object.keys(B.FOLDER_NAMES)) {
    const names = B.FOLDER_NAMES[kind], slim = B.newFolderName(kind, false);
    assert.equal(B.newFolderName(kind), names.now); assert.equal(B.newFolderName(kind, true), names.now); assert.equal(B.newFolderName(kind, null), names.now);
    assert.equal(slim, names.now.replace('복둥닷컴', 'WORK ON+')); assert.ok(names.known.includes(slim) && names.known.includes(names.now), '두 이름을 다 같은 폴더로 알아본다');
    for (const old of names.olds) { assert.equal(B.renameTo(kind, old), names.now); assert.equal(B.renameTo(kind, old, false), old === slim ? null : slim); assert.equal(B.renameTo(kind, old, null), null); }
    for (const full of [true, false, null]) assert.equal(B.renameTo(kind, names.now, full), null, '이미 복둥닷컴이 된 폴더는 누구 것도 되돌리지 않는다');
  }
  assert.deepEqual([B.newFolderName('root', false), B.newFolderName('root'), B.rootRenameTo('웹2', false), B.rootRenameTo('웹2'), B.rootRenameTo('WORK ON+', false), B.rootRenameTo('WORK ON+'), B.rootRenameTo('웹2', null)],
    ['WORK ON+', '복둥닷컴', 'WORK ON+', '복둥닷컴', null, '복둥닷컴', null]);
  assert.equal(B.mayRename('basket', '복둥닷컴 바구니'), false); assert.equal(B.mayRename('basket', 'WORK ON+ 바구니'), true);
});
test('쓸 때 이름 맞추기: 전체 기능이 없는 사람의 WORK ON+ 폴더는 드라이브에 묻지도 않고 그대로 둔다', async () => {
  let asked = 0;
  const drive = async () => { asked++; return new Response('{}'); };
  for (const full of [false, null]) assert.equal(await renameIfOld({drive, kind: 'record_backup', file: {id: 'abc', name: 'WORK ON+ 백업', parents: ['root']}, full}), 'skip');
  assert.equal(await renameIfOld({drive, kind: 'record_backup', file: {id: 'abc', name: '복둥닷컴 백업', parents: ['root']}, full: false}), 'skip');
  assert.equal(asked, 0);
});
