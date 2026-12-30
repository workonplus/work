// V88-G1 일 2·BRAND-이름WORKON+(요청 #3644): 사용자에게 보이는 서버 글자·로그인 돌아가기 화면·공개 페이지·폰 앱 글자에
// 옛 앱 이름(Web2·웹2·노동조합+·노조+·노조 플러스·기록+·'WORK ON'(+ 없이)·업무 현황 앱)이 남지 않는다.
// 앱 화면(app/) 글자는 scripts/check-girok-words.mjs(금지어 FORBIDDEN)가 같은 옛 이름까지 본다.
// 식별자·데이터 값(web2_* 도구 이름·source 값·이미 있는 폴더 이름·HTTP 머리글·AI 지시문)은 아래 허용 표에 까닭과 함께 둔다.
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join} from 'node:path';
import test from 'node:test';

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
const OLD_FOLDER = '이미 사용자 드라이브·원드라이브에 있는 옛 폴더 이름(찾기·이름 맞추기용 데이터 값). 새로 만드는 이름은 WORK ON+';
const AI_PROMPT = 'AI에 보내는 지시문(화면에 나오지 않음)';
const SERVER_ALLOW = [
  ['supabase/functions/_shared/brand-folders.mjs', '', OLD_FOLDER],
  ['supabase/functions/_shared/hwp-edit.ts', '편집 백업', OLD_FOLDER],
  ['supabase/functions/onedrive-photos/graph.ts', '휴지통', OLD_FOLDER],
  ['supabase/functions/_shared/drive-hidden-files.mjs', 'Web2 요청함', '이미 있는 옛 문서 이름을 목록에서 숨기는 비교 값'],
  ['supabase/functions/_shared/document-text.ts', 'Web2 글자 읽기 임시', '글자 읽기 뒤 바로 지우는 임시 파일 이름(text-temp-sweep.mjs가 같은 이름으로 찾아 지움)'],
  ['supabase/functions/_shared/text-temp-sweep.mjs', 'Web2 글자 읽기 임시', '임시 파일을 찾아 지우는 비교 값(document-text.ts와 같은 값)'],
  ['supabase/functions/_shared/now-detail-build.ts', 'Web2OutsideFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/outside-feed/handler.ts', 'Web2OutsideFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/news-feed/handler.ts', 'Web2NewsFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/collector-feed/handler.ts', 'Web2NewsFeed', '바깥 사이트에 보내는 수집기 이름(HTTP User-Agent·robots 이름)'],
  ['supabase/functions/document-actions/index.ts', 'X-Web2-Hwp', 'HTTP 응답 머리글 이름(app/hwp-drive.js가 같은 이름으로 읽음)'],
  ['supabase/functions/_shared/meeting-draft-prompt.mjs', '당신은 웹2에서', AI_PROMPT],
  ['supabase/functions/ai-assist/', '너는 Web2', AI_PROMPT],
  ['supabase/functions/ai-assist/ledger-auto.ts', '`Web2 ${', '원장 기록 제목 머리(원장은 사용자 화면에 없음, AGENTS.md 2절)'],
  ['supabase/functions/ai-assist/ledger-candidates.ts', '`Web2 ${', '원장 기록 제목 머리(원장은 사용자 화면에 없음, AGENTS.md 2절)'],
  ['supabase/functions/public-policy-drive/index.ts', 'Web2 자료실로 통합', '옛 Web1 자료실 올리기 거절 글(Web1 페이지 삭제, 부르는 화면 없음)'],
  ['supabase/functions/push-notifications/index.ts', 'Web2 notifications are retired', '은퇴한 함수의 개발자용 오류(부르는 화면 없음)'],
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
