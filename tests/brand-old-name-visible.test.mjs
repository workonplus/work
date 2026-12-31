// V88-G1 일 2·BRAND-이름WORKON+(요청 #3644): 사용자에게 보이는 서버 글자·로그인 돌아가기 화면·공개 페이지·폰 앱 글자에
// 옛 앱 이름(Web2·웹2·노동조합+·노조+·노조 플러스·기록+·'WORK ON'(+ 없이)·업무 현황 앱)이 남지 않는다.
// 앱 화면(app/) 글자는 scripts/check-girok-words.mjs(금지어 FORBIDDEN)가 같은 옛 이름까지 본다.
// 식별자·데이터 값(web2_* 도구 이름·source 값·이미 있는 폴더 이름·HTTP 머리글·AI 지시문)은 아래 허용 표에 까닭과 함께 둔다.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';
import {NAME} from '../app/brand/faces.mjs';
import {hiddenReason} from '../supabase/functions/_shared/drive-hidden-files.mjs';
import {TEXT_TEMP_NAME} from '../supabase/functions/_shared/text-temp-sweep.mjs';

const root = new URL('../', import.meta.url).pathname;
const read = p => readFileSync(join(root, p), 'utf8');
export const OLD_NAME = /노동조합\s?\+|노조\s?플러스|노조\+|기록\+|WORK ON(?!\+)|Web\s?2|웹\s?2|업무 현황 앱/;

const files = (dir, ext) => readdirSync(join(root, dir), {withFileTypes: true}).flatMap(e =>
  e.isDirectory() ? files(`${dir}/${e.name}`, ext) : ext.test(e.name) ? [`${dir}/${e.name}`] : []);
// 주석을 뺀 글자 상수(따옴표·템플릿) 목록. 간단한 읽기라 주석 안 따옴표는 주석째 빠진다.
const stripComments = s => s.replace(/\/\*[\s\S]*?\*\//g, m => m.replace(/[^\n]/g, ' '))
  .split('\n').map(l => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');
const literals = s => [...stripComments(s).matchAll(/'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g)].map(m => m[0]);

// 서버(Edge 함수) 글자 중 옛 이름이 남아도 되는 것: [파일, 글자 조각, 까닭].
const OLD_FOLDER = '이미 사용자 드라이브·원드라이브에 있는 옛 폴더 이름(찾기·이름 맞추기용 데이터 값). 새로 만드는 이름은 복둥닷컴';
const SERVER_ALLOW = [
  ['supabase/functions/_shared/brand-folders.mjs', '', OLD_FOLDER],
  ['supabase/functions/_shared/hwp-edit.ts', '편집 백업', OLD_FOLDER],
  ['supabase/functions/onedrive-photos/graph.ts', '휴지통', OLD_FOLDER],
  ['supabase/functions/_shared/drive-hidden-files.mjs', 'Web2 요청함', '이미 있는 옛 문서 이름을 목록에서 숨기는 비교 값'],
  ['supabase/functions/_shared/drive-hidden-files.mjs', '^(?:Web2|${APP_NAME}) ', '이미 드라이브에 있는 옛 이름 임시 문서를 알아보고 숨기는 비교 값'],
  ['supabase/functions/_shared/now-detail-build.ts', 'Web2OutsideFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/outside-feed/handler.ts', 'Web2OutsideFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/news-feed/handler.ts', 'Web2NewsFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/collector-feed/handler.ts', 'Web2NewsFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/document-actions/index.ts', 'X-Web2-Hwp', 'HTTP 응답 머리글 이름(app/hwp-drive.js가 같은 이름으로 읽음)'],
  // 요청 #5424 ③: AI 지시문·옛 자료실 거절 글도 `${APP_NAME}`을 쓴다(허용 줄을 뺐다). 원장 기록 제목 머리는 저장된 기록과 같은 모양이어야 하고
  // 화면(app/ledger-auto-model.mjs web2SourceLabel)이 그 머리를 떼고 읽는 약속 값이라 그대로 둔다.
  ['supabase/functions/ai-assist/ledger-auto.ts', '`Web2 ${', '원장 기록 제목 머리(원장은 사용자 화면에 없음, AGENTS.md 2절 — 화면이 이 머리를 떼고 읽는 약속 값)'],
  ['supabase/functions/ai-assist/ledger-candidates.ts', '`Web2 ${', '원장 기록 제목 머리(원장은 사용자 화면에 없음, AGENTS.md 2절 — 화면이 이 머리를 떼고 읽는 약속 값)'],
];

test('서버(Edge 함수) 글자에는 옛 앱 이름이 없다(허용 표의 식별자·데이터 값만 예외)', () => {
  const bad = [];
  for (const file of files('supabase/functions', /\.(?:ts|mjs|js)$/)) {
    for (const text of literals(read(file))) {
      if (!OLD_NAME.test(text)) continue;
      const ok = SERVER_ALLOW.some(([f, part]) => (f === file || (f.endsWith('/') && file.startsWith(f))) && text.includes(part));
      if (!ok) bad.push(`${file}: ${text.slice(0, 120)}`);
    }
  }
  assert.deepEqual(bad, []);
});

// 요청 #5424 ③(2026-12-29 사용자 결정 '옛 이름을 모두 복둥닷컴으로'): 직전 이름 'WORK ON+'·'WORK ON PLUS'·'워크온'도 옛 이름이다.
// 서버 글자·Worker 글자·공개 페이지에 다시 나오면 떨어진다. 남는 것은 아래 까닭이 있는 자리뿐이다.
// 식별자(WORKON_HOST 같은 변수 이름)는 글자가 아니라서 보지 않는다.
export const PREV_NAME = /WORK\s?ON\s?(?:\+|PLUS)|WORK ON(?![A-Za-z_])|WorkOn(?!Play)|워크온/;
const PREV_ALLOW = [
  ['supabase/functions/_shared/brand-folders.mjs', 'WORK ON+', '드라이브 폴더 이름 기준·옛 이름 목록(폴더 이름 바꾸기는 #5424 ②가 다룬다)'],
  ['cloudflare/workon-face.mjs', 'WORK ON+', '기존 이용자가 workonplus.com에서 보는 이름(이슈 5561)'],
  ['supabase/functions/note-import/handler.ts', 'WorkOnPlusReader', '바깥 사이트에 보내는 읽기 도구 이름(HTTP User-Agent·robots 이름 — 사이트가 이 이름으로 허용했을 수 있다)'],
  ['supabase/functions/arsenal-photo/handler.ts', 'WorkOnPlusReader', '바깥 사이트에 보내는 읽기 도구 이름(HTTP User-Agent·robots 이름)'],
];
test('서버·Worker 글자에는 직전 이름(WORK ON+ 등)도 없다(폴더 이름 기준·옛 주소 안내만 예외)', () => {
  const bad = [];
  for (const file of [...files('supabase/functions', /\.(?:ts|mjs|js)$/), ...files('cloudflare', /\.(?:mjs|js)$/)]) {
    for (const text of literals(read(file))) {
      if (!PREV_NAME.test(text)) continue;
      if (!PREV_ALLOW.some(([f, part]) => f === file && text.includes(part))) bad.push(`${file}: ${text.slice(0, 120)}`);
    }
  }
  assert.deepEqual(bad, []);
  for (const [f, part] of PREV_ALLOW) assert.ok(literals(read(f)).some(t => t.includes(part)), `${f}: 예외가 쓰이지 않으면 목록에서 뺀다`);
});

test('AI 지시문·옛 자료실 거절 글은 앱 이름을 글자로 적지 않고 APP_NAME 한 곳에서 받는다', () => {
  for (const f of ['ledger-auto.ts', 'ledger-candidates.ts', 'call-refill.ts', 'todo-radar.ts', 'todo-rules.ts', 'todo-recheck.ts', 'library-fill.ts', 'handler.ts']) {
    const s = read(`supabase/functions/ai-assist/${f}`);
    assert.match(s, /`너는 \$\{APP_NAME\} /, f);
    assert.match(s, /import \{ APP_NAME \} from "\.\.\/_shared\/brand-folders\.mjs";/, f);
    assert.doesNotMatch(s, /너는 (?:Web2|웹2|복둥닷컴) /, f);
  }
  assert.match(read('supabase/functions/_shared/meeting-draft-prompt.mjs'), /당신은 \$\{APP_NAME\}에서 \$\{role\}의 업무를/);
  assert.match(read('supabase/functions/public-policy-drive/index.ts'), /message: `이 자료실 올리기 기능은 \$\{APP_NAME\} 자료실로 합쳐졌습니다\.`/);
});

test('개인 공개 페이지(personal/)에도 옛 앱 이름이 없다', () => {
  const bad = [];
  for (const p of files('personal', /\.html$/)) {
    const shown = read(p).replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ');
    if (OLD_NAME.test(shown) || PREV_NAME.test(shown)) bad.push(p);
  }
  assert.deepEqual(bad, []);
});

// 요청 #5424(2026-12-30 사용자 결정 '모든 곳'): 위 두 시험은 따옴표 글자만 보아 템플릿 안에 든 템플릿(예: 드라이브 임시 문서 이름)을 놓쳤다.
// 여기서는 주석을 뺀 줄 전체를 본다. 코드 이름(runAskWeb2·isWeb2Route 등)과 소문자 식별자(web2_*)는 글자가 아니라서 걸리지 않는다.
const ANY_OLD = /(?<![A-Za-z_])Web\s?2(?![A-Za-z_])|웹\s?2|노조\+|노조\s?플러스|노동조합\s?\+|WORK\s?ON\s?(?:\+|PLUS)|WORK ON(?![A-Za-z_])|(?<![A-Za-z_])WO\+|워크\s?온/;
const codeLines = (p, s) => stripComments(s).split('\n').filter(l => !/^\s*(?:\*|#)/.test(l) || /\.md$/.test(p));
const LINE_ALLOW = [
  ['supabase/functions/_shared/brand-folders.mjs', /BRANDS = |SLIM_BRAND = |ROOT_OLD_NAMES = |driveKind\(|휴지통'|APP_NAMES = /, OLD_FOLDER],
  ['supabase/functions/_shared/hwp-edit.ts', /BACKUP_FOLDER = "/, OLD_FOLDER],
  ['supabase/functions/onedrive-photos/graph.ts', /TRASH_NAME = "/, OLD_FOLDER],
  ['supabase/functions/_shared/drive-hidden-files.mjs', /APP_TEMP_NAME_RE = |OPS_DOC_NAMES = /, '이미 드라이브에 있는 옛 이름 문서를 숨기는 비교 값'],
  ['supabase/functions/ai-assist/ledger-auto.ts', /`Web2 \$\{/, '저장된 원장 제목 머리와 같은 모양(화면이 떼고 읽는 약속 값)'],
  ['supabase/functions/ai-assist/ledger-candidates.ts', /`Web2 \$\{/, '저장된 원장 제목 머리와 같은 모양(화면이 떼고 읽는 약속 값)'],
  ['supabase/functions/document-actions/index.ts', /X-Web2-Hwp/, 'HTTP 응답 머리글 이름(app/hwp-drive.js와 약속한 값)'],
  ['cloudflare/bokdoong-router.mjs', /노동조합\+는 노조/, '옛 주소로 온 사람에게 이름이 바뀌었다고 알리는 안내'],
  ['cloudflare/workon-face.mjs', /WORKON_NAME = /, '기존 이용자가 workonplus.com에서 보는 이름(이슈 5561)'],
];
test('서버·Worker·수집 스크립트·스토어 글의 어느 줄에도 옛 이름이 없다(까닭을 적은 자리만 예외)', () => {
  const list = [...files('supabase/functions', /(?<!\.test)\.(?:ts|mjs|js)$/), ...files('cloudflare', /\.(?:mjs|js)$/), ...files('docs/ops', /\.gs$/), ...files('docs/store', /\.md$/)];
  const bad = [], used = new Set();
  for (const file of list) for (const line of codeLines(file, read(file))) {
    if (!ANY_OLD.test(line)) continue;
    const ok = LINE_ALLOW.find(([f, re]) => f === file && re.test(line));
    if (ok) used.add(ok); else bad.push(`${file}: ${line.trim().slice(0, 140)}`);
  }
  assert.deepEqual(bad, []);
  assert.deepEqual(LINE_ALLOW.filter(a => !used.has(a)).map(a => a[0]), [], '쓰이지 않는 예외는 목록에서 뺀다');
});

// DB 함수: 번호 순으로 읽어 함수마다 마지막 정의만 본다(적용이 끝난 옛 migration 파일은 고치지 않는다).
test('DB 함수의 마지막 정의가 돌려주는 글에도 옛 이름이 없다', () => {
  const last = new Map();
  for (const f of readdirSync(join(root, 'supabase/migrations')).filter(x => x.endsWith('.sql')).sort()) {
    const sql = read(`supabase/migrations/${f}`).replace(/--.*$/gm, '');
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+([\w.]+)\s*\([\s\S]*?\bas\s+(\$\w*\$)([\s\S]*?)\2/gi)) last.set(m[1].toLowerCase(), {f, body: m[3]});
  }
  assert.ok(last.size > 300, `읽은 함수 ${last.size}개`);
  // 글이 화면에 나오지 않는 개발자용 오류(영어, 권한 경계 함수라 이름만 바꾸려고 다시 만들지 않는다).
  const allow = new Set(['private.app_enforce_web2_private_visibility']);
  const bad = [...last].filter(([fn, {body}]) => ANY_OLD.test(body) && !allow.has(fn)).map(([fn, {f}]) => `${fn} (${f})`);
  assert.deepEqual(bad, []);
});

test('드라이브 임시 문서는 새 이름으로 만들고, 옛 이름도 알아보고 숨긴다', () => {
  assert.equal(TEXT_TEMP_NAME, `${NAME} 글자 읽기 임시`);
  assert.match(read('supabase/functions/_shared/document-text.ts'), /export const TEMP_NAME = TEXT_TEMP_NAME;/);
  assert.match(read('supabase/functions/_shared/drive-ocr.ts'), /name: `\$\{APP_NAME\} OCR \$\{markers\.attempt\}`/);
  for (const brand of ['Web2', NAME]) {
    for (const name of [`${brand} 글자 읽기 임시`, `${brand} OCR 1234`, `${brand} 요청함`]) assert.equal(hiddenReason({name}), 'app', name);
    for (const name of [`${brand} OCRX`, `${brand} 요청함 정리 메모`, `회의 ${brand} OCR 1`]) assert.equal(hiddenReason({name}), null, name);
  }
});

test('mcp-read 사용자 안내 글에는 옛 이름 Web2가 없다(DB 속 이름 dbName web2_*만 예외)', () => {
  const lines = read('supabase/functions/mcp-read/core.mjs').split('\n').filter(l => !l.trim().startsWith('//'));
  const bad = lines.filter(l => /Web2/.test(l));
  assert.deepEqual(bad, []);
  assert.match(read('supabase/functions/mcp-read/core.mjs'), /resource_name: APP_NAME,/); // MCPNAME: 쓰기도 하므로 '읽기'를 뺌
});

test('물어보기 준비 안 됨 안내는 지금 이름(복둥닷컴)을 쓴다', () => {
  const s = read('supabase/functions/ai-assist/handler.ts');
  assert.match(s, /ask_not_ready: `\$\{APP_NAME\}에 물어보기/);
  assert.doesNotMatch(s, /노동조합\+에 물어보기/);
  assert.match(read('supabase/functions/ai-assist/web2-ask.ts'), /개인 업무 시스템\(\$\{APP_NAME\}\)/);
});

test('드라이브에 만드는 읽기용 사본 안내 문장은 지금 이름(복둥닷컴)을 쓴다', () => {
  assert.match(read('supabase/functions/drive-summary/core.mjs'), /이 문서는 \$\{APP_NAME\}이 자동으로 만드는 읽기용 사본입니다\..*원본은 \$\{APP_NAME\}입니다\./);
  assert.match(read('supabase/functions/drive-summary/ledger-export.mjs'), /이 문서는 \$\{APP_NAME\}이 자동으로 만드는 원장 읽기용 사본입니다\./);
  assert.match(read('supabase/functions/drive-summary/basket.mjs'), /\(내용은 \$\{APP_NAME\}에서 확인\)/);
});

// 요청 #3644 ③: 누구나 보는 서버 안내·오류 글에 노조 색 낱말을 쓰지 않는다(사람마다 고친 이름은 서버 글에 닿지 않으므로 중립 낱말).
test('누구나 보는 서버 안내·오류 글에 노조 색 낱말(사업 보고·담당조직·조직)이 없다', () => {
  const doc = read('supabase/functions/document-actions/index.ts');
  for (const s of ['사진만 사업 보고로', '사업 보고를 찾을 수 없습니다', '일정 창에서 붙인 사진만 사업 보고로', '일정에 붙인 사진에서 사업 보고로']) assert.ok(!doc.includes(s), s);
  assert.ok(!read('supabase/functions/google-tasks/index.ts').includes('프로젝트·조직·회의'));
  assert.ok(!read('supabase/functions/google-calendar/index.ts').includes("'담당조직 연결'"));
  assert.match(read('supabase/functions/ai-assist/handler.ts'), /org_status_unavailable: "기록을 읽지 못했어요\./);
});

test('로그인 돌아가기 화면·공개 페이지·폰 앱 글자에는 옛 앱 이름이 없다', () => {
  const pages = ['app/native-callback.html', 'app/login/index.html', '404.html', ...files('about', /\.html$/), ...files('share', /\.(?:html|js)$/), ...files('blog', /\.(?:html|js|mjs)$/)];
  const bad = [];
  for (const p of pages) {
    const shown = read(p).replace(/<!--[\s\S]*?-->/g, '');
    const text = /\.html$/.test(p) ? shown : literals(shown).join('\n');
    if (OLD_NAME.test(text) || /업무 현황/.test(text)) bad.push(p);
  }
  for (const p of ['app/native-auth-bridge.js', 'app/calendar-return-bridge.js']) if (literals(read(p)).some(t => OLD_NAME.test(t) || /업무 현황/.test(t))) bad.push(p);
  // 폰 앱(Kotlin) 글자: 사진첩 폴더 실제 경로(Pictures/노조+/·옛 폴더 이름 OLD)만 예외 — 폴더 옮기기는 따로 결정할 일.
  for (const p of files('android-app/app/src/main/java', /\.kt$/)) {
    for (const t of literals(read(p))) if (OLD_NAME.test(t) && !/^"(?:Pictures|Movies)\/노조\+\/"$|^"노조\+"$/.test(t)) bad.push(`${p}: ${t}`);
  }
  assert.deepEqual(bad, []);
  assert.match(read('app/native-callback.html'), /<title>복둥닷컴 로그인<\/title>/);
});

test('폰 앱의 보이는 이름(라벨·위젯·공유 창·릴리스 제목)은 복둥닷컴이고 옛 이름이 없다', () => {
  const old = /웹\s?2|(?<![A-Za-z_])Web\s?2|노조\+|노동조합\+|WORK\s?ON/;
  const shown = read('android-app/app/src/main/AndroidManifest.xml').replace(/<!--[\s\S]*?-->/g, '').match(/android:label="[^"]*"/g);
  assert.ok(shown.length >= 9 && shown.some(t => t.includes('복둥닷컴')));
  assert.deepEqual(shown.filter(t => old.test(t)), []);
  const res = files('android-app/app/src/main/res', /\.xml$/).filter(p => old.test(read(p).replace(/<!--[\s\S]*?-->/g, '')));
  assert.deepEqual(res, []);
  // 코드 글자는 이미 폰에 있는 옛 폴더를 알아보는 값만 남는다(웹과 약속한 기본 경로 포함).
  const kept = {'AppFolderRules.kt': /^"(?:노조\+|WORK ON\+)"$/, 'PhoneAppTrash.kt': /^"\.WORK ON\+ 휴지통"$/, 'PhotoEditRules.kt': /^"(?:Pictures|Movies)\/노조\+\/"$/};
  const bad = files('android-app/app/src/main/java', /\.kt$/).flatMap(p => literals(read(p)).filter(t => old.test(t) && !kept[p.split('/').at(-1)]?.test(t)).map(t => `${p}: ${t}`));
  assert.deepEqual(bad, []);
  assert.match(read('.github/workflows/phone-app-release.yml'), /TITLE="복둥닷컴 폰 앱 \$VERSION"/);
});

test('폰 앱 뒤에서 올리기 알림은 노조 색 낱말(사업 보고) 없이 쓴다', () => {
  const kt = literals(read('android-app/app/src/main/java/kr/or/kptu/work/BackUploadRules.kt'));
  assert.deepEqual(kt.filter(t => /사업 보고/.test(t)), []);
});
