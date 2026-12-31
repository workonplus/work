// BRAND-복둥닷컴 ②(2026-12-29 사용자 결정): 앱 이름은 app/brand/faces.mjs NAME 한 줄에서만 나온다.
// - 화면 JS는 APP_NAME·appName('은')을 쓰고 이름을 글자로 적지 않는다. 불러오기를 쓸 수 없는 곳(HTML·설치 정보·옛 브라우저용 다리)만 같은 글자를 적고, 그 글자가 NAME과 같은지 본다.
// - 보이는 글자에 앞 이름(WORK ON+·WORK ON)이 남지 않는다. 남아도 되는 것은 이미 있는 드라이브 폴더 이름(찾기·이름 맞추기 값)뿐이다.
// 지난 업데이트 기록·설계 문서·주석의 이름은 역사라 보지 않는다. 서버(supabase)·주소(cloudflare)·폰 앱·PC 앱은 각자의 시험이 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {FACES, NAME, withJosa} from '../app/brand/faces.mjs';
import {APP_NAME, appName} from '../app/brand/brand.mjs';

const root = new URL('../', import.meta.url);
const read = file => readFileSync(new URL(file, root), 'utf8');
const VENDOR = /-\d+\.\d+(\.\d+)?\/|(^|\/)(hwp-lab|editor-lib|pdf-lib|markdown-lib|legacy|node_modules|release-notes)\//;
const tree = (dir, ext) => readdirSync(new URL(dir + '/', root), {recursive: true}).map(f => `${dir}/${String(f).replaceAll('\\', '/')}`).filter(f => ext.test(f) && !VENDOR.test(f));
// 줄을 지우지 않고 주석만 비운다(줄 번호가 맞게). 주소의 '//'(앞이 ':')와 따옴표 안은 건드리지 않는다.
export const noComments = (text, html) => html ? text.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' '))
  : text.replace(/^\s*\/\*[\s\S]*?\*\//gm, m => m.replace(/[^\n]/g, ' ')).split('\n').map(line => /^\s*(\/\/|\*)/.test(line) ? '' : line.replace(/(^|[\s;,{}()])\/\/\s.*$/, '$1').replace(/\/\*.*?\*\//g, '')).join('\n');
const hits = (files, pattern) => files.flatMap(file => noComments(read(file), /\.html$/.test(file)).split('\n')
  .flatMap((line, i) => (pattern.test(line) ? [{file, line: i + 1, text: line.trim().slice(0, 200)}] : [])));

// 앞 이름이 남아도 되는 자리: 이미 사용자 드라이브·원드라이브에 있는 폴더 이름. 바꾸면 폴더를 못 찾거나 새로 만든다.
const FOLDERS = new Map([
  ['app/files-auto-model.mjs', /WORK ON\+ (읽기용 사본|편집 백업|휴지통)/],
  ['app/files-trash.js', /'\.WORK ON\+ 휴지통'/],
  ['app/photos-model.mjs', /'\.WORK ON\+ 휴지통'/],
]);
// 이슈 5561: 기존 이용자가 workonplus.com에서 보는 이름. 원본은 faces.mjs 한 줄이고, 불러오기를 쓸 수 없는 다리 두 파일과 그 주소의 아이콘 이름표만 같은 글자를 적는다.
const WORKON = new Map([
  ['app/brand/faces.mjs', /WORKON_NAME = 'WORK ON\+';/],
  ['app/native-auth-bridge.js', /location\.hostname==='workonplus\.com'\?'WORK ON\+':'복둥닷컴'/],
  ['app/calendar-return-bridge.js', /location\.hostname==='workonplus\.com'\?'WORK ON\+':'복둥닷컴'/],
  ['app/icons/workon/app-icon.svg', /aria-label="WORK ON\+"/],
]);
// 요청 #5424: 폴더의 지금 이름('복둥닷컴 …')을 폴더 이름 값으로 적는 파일(위 셋 + 기본 이름만 적는 둘).
const FOLDER_FILES = new Set([...FOLDERS.keys(), 'app/hwp-drive.js', 'app/record-backup.js']);
// 이름을 글자로 적는 자리(불러오기를 쓸 수 없는 곳).
const STATIC_JS = ['app/brand/faces.mjs', 'app/native-auth-bridge.js', 'app/calendar-return-bridge.js'];
const STATIC_HTML = ['app/index.html', 'app/login/index.html', 'app/save/index.html', 'app/oauth-consent/index.html', 'app/native-callback.html'];

test('이름은 faces.mjs 한 줄: 두 얼굴·APP_NAME이 같고, 조사는 받침에 맞는다', () => {
  assert.equal(NAME, '복둥닷컴');
  for (const face of Object.values(FACES)) { assert.equal(face.name, NAME); assert.equal(face.shortName, NAME); assert.ok(face.description.startsWith(`${NAME} — `)); }
  assert.equal(APP_NAME, NAME);
  assert.deepEqual(['는', '가', '를', '와', '로', ''].map(appName), ['복둥닷컴은', '복둥닷컴이', '복둥닷컴을', '복둥닷컴과', '복둥닷컴으로', '복둥닷컴']);
  assert.deepEqual([withJosa('노트', '은'), withJosa('일정', '는'), withJosa('할 일', '으로'), withJosa('WORK ON+', '는')], ['노트는', '일정은', '할 일로', 'WORK ON+는']);
});

test('화면에 보이는 글자에 앞 이름이 남지 않는다(이미 있는 드라이브 폴더 이름만 예외)', () => {
  const files = [...tree('app', /\.(?:m?js|html|json|svg|css)$/), ...tree('blog', /\.(?:m?js|html)$/), ...tree('share', /\.(?:m?js|html)$/), 'favicon.svg', 'README.md'];
  const old = hits(files, /WORK ?ON\b|워크온/).filter(h => !FOLDERS.get(h.file)?.test(h.text) && !WORKON.get(h.file)?.test(h.text));
  assert.deepEqual(old, []);
  for (const [file, kept] of WORKON) assert.match(read(file), kept, file);
  for (const file of FOLDERS.keys()) assert.ok(hits([file], /WORK ON\+/).length, `${file}: 예외가 쓰이지 않으면 목록에서 뺀다`);
});

test('화면 JS는 이름을 글자로 적지 않는다', () => {
  // 요청 #5424: 드라이브·원드라이브 앱 폴더의 실제 이름(서버 _shared/brand-folders.mjs KNOWN_BRANDS와 같은 값, tests/brand-known-names.test.mjs가 견준다)은
  // 화면에 보일 앱 이름이 아니라 폴더를 알아보는 값이라 글자로 적는다 — 위 FOLDER_FILES의 파일에서 폴더 이름 모양일 때만.
  const folderName = new RegExp(`'\\.?${NAME} (읽기용 사본|편집 백업|휴지통|백업|바구니)'`);
  const bad = hits(tree('app', /\.m?js$/), new RegExp(NAME)).filter(h => !STATIC_JS.includes(h.file) && !(FOLDER_FILES.has(h.file) && folderName.test(h.text)));
  assert.deepEqual(bad, [], "APP_NAME 또는 appName('은')을 쓴다(app/brand/brand.mjs)");
});

test('HTML·설치 정보·아이콘 이름표가 NAME과 같고, 이름 뒤 조사가 받침에 맞는다', () => {
  for (const file of STATIC_HTML) assert.match(noComments(read(file), true), new RegExp(`<title>[^<]*${NAME}[^<]*</title>`), file);
  const manifest = JSON.parse(read('app/windows-manifest.json'));
  assert.deepEqual([manifest.name, manifest.short_name, manifest.description], [NAME, NAME, FACES.nojo.description]);
  for (const file of ['app/app-icon.svg', 'favicon.svg']) assert.ok(read(file).includes(`aria-label="${NAME}"`), file);
  const wrong = hits([...STATIC_HTML, ...STATIC_JS.slice(1), 'README.md'], new RegExp(`${NAME}(?:는|가|를|와|로)(?![가-힣])`));
  assert.deepEqual(wrong, []);
});
