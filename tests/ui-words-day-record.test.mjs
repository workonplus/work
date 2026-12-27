import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
// 이름 일기·휴식(2026-12-27 사용자 결정 "하루 기록을 다시 다 일기로 … 모든 곳에서", 마음 칸은 멘탈을 거쳐 '휴식'): 옛 이름은 앱·폰 앱·서버 코드의 글자와 주석 어디에도 쓰지 않는다.
// 이미 적용된 DB 파일과 지난 업데이트 기록(그때 보낸 글)만 그대로 둔다. '업무일지'는 다른 낱말이라 그대로.
// '마음챙김 명상'은 칸 이름이 아니라 연구에 나오는 명상 이름이라 둔다.
const OLD = /하루 ?기록|마음 ?챙김(?! 명상)|멘탈/;
const files = execFileSync('git', ['ls-files', 'app', 'android-app', 'supabase/functions', 'cloudflare', 'scripts'], {encoding:'utf8', maxBuffer:1 << 26}).split('\n')
  .filter(f => /\.(m?js|ts|html|css|kt|java|xml|json|md)$/.test(f) && !/^app\/(release-notes|pdf-lib|hwp-lab)\//.test(f) && f !== 'app/release-notes.json');

test("옛 이름 '하루 기록'·'마음챙김'은 코드 어디에도 없다", () => {
  assert.ok(files.length > 500, `찾은 파일 ${files.length}`);
  const found = files.flatMap(f => readFileSync(f, 'utf8').split('\n').flatMap((line, i) => (OLD.test(line) ? [`${f}:${i + 1}`] : [])));
  assert.deepEqual(found, [], "'하루 기록' → '일기', '마음챙김' → '휴식'(docs/design/ui-words.md)");
});

test("일정 탭·메뉴·더하기·잊지 말기 보내기·사진 메뉴가 '일기', 생활 칸이 '휴식', '업무일지'는 그대로", () => {
  const html = readFileSync('app/index.html', 'utf8'), menu = readFileSync('app/menu-model.mjs', 'utf8');
  assert.match(html, /data-view="diary" href="\.\/\?view=diary">일기<\/a>/);
  assert.match(menu, /sub\('diary', '일기'\)/, '메뉴 하위 줄 이름은 메뉴 표 한 곳');
  assert.match(menu, /sub\('mind', '휴식'/);
  const top = readFileSync('app/topbar-actions.js', 'utf8');
  assert.match(top, /\['diary','일기'\]/);
  assert.match(readFileSync('app/basket.js', 'utf8'), /data-basket-to-diary>일기로</);
  assert.match(readFileSync('app/photo-menu-items.mjs', 'utf8'), /diary: '일기로'/);
  assert.match(readFileSync('app/diary.js', 'utf8'), />\+ 일기<\/button>/);
  assert.ok(files.some(f => f.startsWith('app/') && readFileSync(f, 'utf8').includes('업무일지')), "'업무일지'는 바꾸지 않는다");
});
