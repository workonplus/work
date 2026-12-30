import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// RULE-한번에그리기(AGENTS.md 4절, docs/design/screen-open-once-audit.md): 화면 불러오기 도구(view-loader.js)가 화면 모듈의
// '첫 그림 약속'을 기다린 뒤에야 라우터가 화면을 보인다. 이 시험은 그 길이 끊기지 않게 지킨다(브라우저 시험은 tests/app-e2e/screen-open-once.spec.mjs).
const read = f => readFileSync(new URL('../app/' + f, import.meta.url), 'utf8');
const loader = read('view-loader.js');

test('view-loader: screen()은 첫 그림 약속을 시간 상한과 함께 기다린다', () => {
  assert.match(loader, /const FIRST_PAINT_MS=\d+;/);
  assert.match(loader, /async function screen\(path,readyName\)\{[\s\S]*?await import\(path\);[\s\S]*?Promise\.race\(\[[\s\S]*?FIRST_PAINT_MS/);
});

for (const [view, file, ready] of [['files', './files.js', '__KPTU_FILES_READY__'], ['reading', './reading.js', '__KPTU_READING_READY__'], ['plants', './life-plants.js', '__KPTU_PLANTS_READY__']]) {
  test(`${view}: 화면 불러오기가 ${ready}를 기다리고, 모듈이 그 약속을 둔다`, () => {
    assert.ok(loader.includes(`await screen('${file}','${ready}')`), `${view} loader가 screen()을 쓰지 않음`);
    assert.ok(read(file.slice(2)).includes(`window.${ready} =`) || read(file.slice(2)).includes(`window.${ready}=`), `${file}가 ${ready}를 두지 않음`);
  });
}

test('files: 연결 상태를 받기 전에 기본 모양을 먼저 그리지 않는다', () => {
  const src = read('files.js'), enter = src.slice(src.indexOf('async function enter('), src.indexOf('window.addEventListener(\'kptu:view-changed\''));
  assert.doesNotMatch(enter, /if \(!state\.status \|\| force\) \{ paint\(\);/);
  assert.match(enter, /else if \(!state\.status\) await prime\(\);/);
});

test('reading: 처음 보일 때 첫 읽기를 다시 하지 않는다(같은 약속을 씀)', () => {
  assert.match(read('reading.js'), /if \(!firstShown\) \{ firstShown = true;[^}]*firstDraw\.then/);
});

test('사업 관리: 사업영역 나무·회의명 정리·보고 연결을 받은 뒤 첫 그림을 한 번 그린다', () => {
  const team = read('team.js'), flight = team.slice(team.indexOf("}else if(view==='meetings'){"), team.indexOf('teamViewLoaded.add(view);'));
  assert.match(flight, /fetchAreaTree\(\)/);
  // V93-PF1: 보고 연결·회의명 묶음 읽기는 목록과 함께 미리 보내고(linksRead·sortsRead), 첫 그림 전에 둘 다 기다린다.
  assert.match(flight, /const linksRead=readReportLinks\(meetingsRead\)/);
  assert.match(flight, /const sortsRead=import\('\.\/meeting-name-sorts\.js'\)\.then\(m=>m\.readSorts\(\)\)/);
  assert.match(flight, /await Promise\.all\(\[loadReportLinks\(linksRead\),sortsRead\]\)/);
  // 첫 그림 뒤 보고 연결이 와서 다시 그리던 길은 없다.
  assert.doesNotMatch(flight, /void loadReportLinks\(\)\.then/);
  const at = flight.indexOf('renderMeetings();'), wait = flight.lastIndexOf('await Promise.all(');
  assert.ok(wait >= 0 && at > wait, '첫 그림이 기다림보다 앞에 있음');
});

test('걸러보기 칩: 처음 보일 때 다음 프레임으로 미루지 않고 바로 잰다', () => {
  const chip = read('report-filter-chip.js');
  assert.match(chip, /new ResizeObserver\(\(\[entry\]\)=>\{[^}]*layout\(\)\}\)\.observe\(top\)/);
  assert.doesNotMatch(chip, /requestAnimationFrame\(\(\)=>\{frame=0;layout\(\)\}\)/);
});

// DEBT-RENDER ①(docs/qa/render-debt-20261217.md 6절): 화면 불러오기 계약 — 모든 화면은 첫 그림 약속(screen())을 기다린 뒤 보인다.
// 아직 screen()으로 옮기지 못한 화면은 아래 목록에만 있을 수 있고, 목록은 줄이기만 한다(새 화면을 더하면 실패, 옮긴 화면이 남아 있어도 실패).
// 묶음 ②~⑧이 옮기면 이 목록에서 뺀다.
// habits·wardrobe·plants(생활, 모두 life.js)는 이 규칙보다 먼저 main에 들어온 화면이라 합칠 때 목록에 넣었다 — 옮기면 뺀다.
const NOT_YET_SCREEN = ['home', 'weekly', 'basket', 'calendar', 'tasks', 'diary', 'projects', 'library', 'meetings', 'team', 'hwp', 'profile', 'search', 'photos', 'arsenal', 'habits', 'wardrobe', 'outside', 'updates', 'blog', 'lock'];
const loaderEntries = () => {
  const m = loader.match(/const loaders=\{([^}]*)\};/);
  assert.ok(m, 'loaders 표');
  return m[1].split(',').map(x => x.trim()).filter(Boolean).map(x => { const [view, fn] = x.split(':'); return [view, fn || view]; });
};
const loaderBody = fn => {
  const alias = loader.match(new RegExp(`\\nconst ${fn}=(\\w+);`));
  if (alias) return loaderBody(alias[1]);
  const at = loader.indexOf(`async function ${fn}(`);
  assert.ok(at >= 0, `${fn} 불러오기 함수`);
  const next = loader.slice(at + 1).search(/\n(async function |function |const |\/\/)/);
  return loader.slice(at, next < 0 ? undefined : at + 1 + next);
};
test('DEBT-RENDER ①: 화면 불러오기는 screen()(첫 그림 약속)을 쓰고, 아직 못 옮긴 화면 목록은 줄이기만 한다', () => {
  const notYet = loaderEntries().filter(([, fn]) => !/\bawait screen\('/.test(loaderBody(fn))).map(([view]) => view);
  assert.deepEqual(notYet, NOT_YET_SCREEN, '아직 screen()을 쓰지 않는 화면이 목록과 다름 — 새 화면은 screen()으로 만들고, 옮긴 화면은 목록에서 뺀다');
});

for (const [view, file, ready] of [
  ['calls', 'call-feed.js', '__KPTU_CALLS_READY__'],
  ['telegram', 'telegram-feed.js', '__KPTU_TELEGRAM_READY__'],
  ['recs', 'recs.js', '__KPTU_RECS_READY__'],
  ['feedback', 'feedback-inbox.js', '__KPTU_FEEDBACK_READY__'],
  ['signups', 'signups-view.js', '__KPTU_SIGNUPS_READY__'],
  ['whatsnew', 'update-news-ui.js', '__KPTU_WHATSNEW_READY__'],
  ['review', 'review-report.js', '__KPTU_REVIEW_READY__'],
  ['goals', 'goal-view.js', '__KPTU_GOALS_READY__'],
  ['study', 'study-view.js', '__KPTU_STUDY_READY__'],
]) {
  test(`DEBT-RENDER ① ${view}: 첫 읽기는 모듈을 불러올 때 시작해 약속(${ready})으로 두고, 불러오기가 그 약속을 기다린다`, () => {
    assert.ok(loader.includes(`await screen('./${file}','${ready}')`), `${view} loader가 screen()을 쓰지 않음`);
    assert.match(read(file), new RegExp(`window\\.${ready} ?= ?`));
    // 모듈을 불러올 때 따로 '그냥 읽기'를 하나 더 보내지 않는다(약속 하나가 첫 읽기).
    assert.doesNotMatch(read(file), /\nvoid draw\(\);\s*$/);
  });
}

test('DEBT-RENDER ① 운영자 화면 막기: 기능 키 표 한 곳(VIEW_FEATURES)을 load()·prepare()·warm()이 화면을 받기 전에 본다', () => {
  const m = loader.match(/const VIEW_FEATURES=\{([^}]*)\};/);
  assert.ok(m, 'VIEW_FEATURES 표');
  const table = Object.fromEntries(m[1].split(',').map(x => x.split(':').map(s => s.trim().replace(/'/g, ''))));
  // OPS-생활주간운영자만(요청 4882번): [생활] 세 화면은 life, [주간 보고]는 weekly_report.
  assert.deepEqual(table, { outside: 'outside', recs: 'outside', calls: 'calls', telegram: 'telegram', feedback: 'dev_inbox', signups: 'dev_inbox', habits: 'life', wardrobe: 'life', plants: 'life', mind: 'full_app', occasions: 'full_app', weekly: 'weekly_report',
    // 이용자 기능 줄이기(#5071): 드라이브·사진·돌아보기·한글 편집은 전체 기능만.
    files: 'full_app', photos: 'full_app', review: 'full_app', hwp: 'full_app', goals: 'full_app', study: 'full_app' });
  // 막는 판정은 load() 맨 앞(모양·프로그램 받기 prepare 앞)에 있다.
  assert.match(loader, /const flight=featureAllowed\(key\)\.then\(allowed=>\{\n\s*if\(allowed\)return prepare\(key\)\.then\(\(\)=>loaders\[key\]\(\)\);/);
  assert.match(loader, /async function prepare\(view\)\{\n\s*const key=normalize\(view\);\n(?:\s*\/\/[^\n]*\n)*\s*if\(!await featureAllowed\(key\)\)return key;/);
  // 화면별 따로 판정(옛 outsideAllowed)은 없다 — 표 한 곳.
  assert.doesNotMatch(loader, /outsideAllowed/);
  // 답을 못 읽으면(null) 막지 않는다(메뉴 myFeaturesOrNull 규칙과 같음).
  assert.match(loader, /return hasKey\(await myFeaturesOrNull\(\),need\)/); // 규칙은 full-app.mjs 한 곳(tests/ai-on.test.mjs가 null = 있음을 지킨다)
});
