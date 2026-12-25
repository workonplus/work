import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {scan, compare, countFile, borderedOnLine, cssBorderClasses} from './repeat-row-buttons.mjs';
// UI-반복단추줄이기(2026-11-28 14:05 사용자 결정 "이렇게 여러 번 반복될 때는 이런 방식의 버튼은 지양"): 반복 줄 안 테두리 단추는 늘지 않고 줄기만 한다.

test('검사기: 반복 줄(.map·.forEach·for) 안 테두리 단추만 센다', () => {
  assert.deepEqual(borderedOnLine(`<button type="button" class="secondary" data-x>열기</button>`), ['secondary']);
  assert.deepEqual(borderedOnLine(`<button class="row-act">수정</button><button class="icon-btn">⋯</button>`), []);
  assert.deepEqual(borderedOnLine(`const b=el('button','rn-send mini');`), ['rn-send mini']);
  assert.equal(countFile(`items.map(i=>\`<button class="danger">삭제</button>\`)`).length, 1);
  assert.equal(countFile(`const one='<button class="primary">저장</button>';`).length, 0, '반복 밖 한 번 그리는 단추는 세지 않는다');
  assert.equal(countFile(`items.map(i=>\`<button class="mini">x</button>\`) // repeat-row-ok`).length, 0);
});

test('업데이트 기록 줄의 [보냄]·[보내기]·[다시 보내기]·[수정]·[거두기]는 글자 단추(row-act)', () => {
  const src = readFileSync('app/release-notes-ui.js', 'utf8');
  assert.match(src, /el\('button','rn-send row-act'\)/);
  for (const word of ['다시 보내기', '수정', '거두기']) assert.match(src, new RegExp(`el\\('button','row-act(?: is-now)?','${word}'\\)`));
  assert.doesNotMatch(src, /el\('button','(?:rn-send )?mini'/);
});

test('공용 확인 상자 단추는 작은 크기(28px·글자 meta), [취소]는 글자, 위험 단추는 빨간 글자(채움 없음)', () => {
  const css = readFileSync('app/ui-standard.css', 'utf8');
  const block = css.slice(css.indexOf('/* ===== UI-반복단추줄이기 확인 상자'));
  assert.ok(block.length > 100);
  // DESIGN-단추정리 ②(2026-11-28 15:37 사용자 결정 시안 ②)
  assert.match(block, /\.kptu-ask-actions button:is\(\.primary,\.secondary,\.ghost,\.danger\)[^{]*\{[^}]*height:var\(--ds-compact-height-sm\) !important[^}]*font-size:var\(--ds-text-meta\) !important/);
  assert.match(block, /\.kptu-ask-actions button:is\(\.primary,\.secondary,\.ghost,\.danger\)[^{]*::after\{[^}]*height:var\(--kptu-touch-target\)/, '누르는 범위 44px');
  assert.match(block, /\.kptu-ask-actions button:is\(\.secondary,\.ghost\)[^{]*\{[^}]*background:transparent !important;[^}]*border:0 !important;/, '[취소] = 테두리 없는 글자');
  assert.match(block, /\.kptu-ask-actions button\.danger[^{]*\{[^}]*background:transparent !important;[^}]*border:0 !important;[^}]*color:var\(--kptu-danger\) !important/);
});

test('재발 방지: 반복 줄 안 테두리 단추가 기준표보다 늘지 않는다', () => {
  const baseline = JSON.parse(readFileSync(new URL('./repeat-row-buttons-baseline.json', import.meta.url), 'utf8'));
  const {grown, reduced} = compare(scan(), baseline);
  if (reduced.length) console.info('반복 줄 테두리 단추가 줄었어요. tests/repeat-row-buttons-baseline.json 숫자도 줄여 주세요:\n' + reduced.join('\n'));
  assert.deepEqual(grown, [], '줄·카드마다 되풀이되는 동작은 테두리 단추(secondary·ghost·danger·primary·mini) 대신 글자 단추(row-act) 또는 ⋮ 메뉴로 — '
    + 'docs/design-decisions.md UI-버튼기준 "반복 줄 단추"(2026-11-28 사용자 결정).');
});

// DESIGN-단추정리 ①(2026-11-28 15:37 사용자 결정 시안 ①, docs/design/button-audit.md 공통 원인 A·B): 줄 끝 동작은 공용 자리 .row-acts 하나.
test('공용 줄 끝 동작 자리(.row-acts): 오른쪽 끝·줄바꿈 없음·안은 글자 버튼, 값은 토큰만', () => {
  const css = readFileSync('app/ui-standard.css', 'utf8');
  const block = css.slice(css.indexOf('/* ===== DESIGN-단추정리 ① 줄 끝 동작 자리'));
  assert.ok(block.length > 100, '공용 규칙 한 곳');
  assert.match(block, /\.row-acts\{[^}]*flex:none;[^}]*margin-left:auto;[^}]*white-space:nowrap;/);
  assert.match(block, /\.row-acts button\.row-act[^{]*\{ font-size:var\(--ds-text-meta\); \}/);
  assert.match(block, /button\.row-act\.is-now\{[^}]*text-decoration:underline/, '바로 일이 생기는 것만 밑줄');
  assert.doesNotMatch(block.slice(block.indexOf('*/') + 2).replace(/var\([^)]*\)/g, ''), /\b\d+px\b|#[0-9a-f]{3,8}\b/i);
});

test('조사표 반복 줄(#3·#4·#7–#13)은 테두리 단추 없이 글자 단추·⋯·줄 누르기', () => {
  const src = f => readFileSync(`app/${f}`, 'utf8');
  // 홈 '오늘 한 일'은 HOMEFOLD2로 줄 목록이 없다(링크 하나) — 줄마다 수정·삭제 글자 단추도 ⋯도 홈에 없다.
  assert.doesNotMatch(src('journal.js'), /journal-line-actions|번째 줄 수정·삭제/);
  const ps = src('project-system-v3.js');
  assert.match(ps, /<span class="row-acts"><button type="button" class="row-act" data-ps3-edit-milestone=/);
  assert.match(ps, /class="row-act is-now ps3-prow-restore" data-ps3-restore=/);
  assert.match(ps, /class="row-act is-now ps3-prow-restore" data-ps3-trash-restore=/);
  assert.match(src('suborganizations.js'), /<span class="row-acts"><button type="button" class="row-act is-now so-unarchive"/);
  assert.match(src('files.js'), /<span class="row-acts">\$\{act \? `<button type="button" class="row-act is-now" data-fx-job-act=/);
  assert.match(src('files.js'), /<button type="button" class="row-act is-danger" data-fx-job-cancel=/, 'FILES-전송취소: 줄 [취소]도 같은 자리 빨간 글자 단추');
  assert.match(src('workplace-report.js'), /<button type="button" class="war-report" data-war-detail=/, '보고 줄 전체를 누르면 열기');
  assert.doesNotMatch(src('workplace-report.js'), />열기<\/button>/);
  const tf = src('task-files.js');
  assert.match(tf, /class="gt-att-name gt-att-open" [^`]*data-fa-menu="open"/, '첨부 이름 누르기 = 열기');
  assert.match(tf, /<details class="journal-kind-more row-more gt-att-more-menu">/, '다운로드·교체·빼기는 줄 끝 ⋯');
  assert.doesNotMatch(tf, /class="ghost gt-att-btn"/);
  const it = src('inbox-todos.js');
  assert.doesNotMatch(it, /class="inbox-todo-btn/, '화면 전용 테두리 단추 클래스 없음');
  assert.doesNotMatch(readFileSync('app/meeting-ui.css', 'utf8'), /button\.inbox-todo-btn\{/);
});

// DESIGN-반복단추 나머지(2026-11-29 사용자 신고 "홈 읽을만한 글 관심주제 버튼 클릭시 화면. 단추문제 여기도"): 검사가 관심 주제 창을 못 센 두 구멍.
// 아래 옛 모양(now-interests.js·journal.css 고치기 전 그대로 줄인 것)은 옛 검사로 0개였다 — 화면 전용 클래스(.ni-btn)에 테두리를 화면 CSS가 그리고,
// 줄 하나를 그리는 함수(rowHtml)가 반복 줄(.map)과 다른 줄에 있었기 때문.
const OLD_NI_JS = [
  'function rowHtml(r, kind) {',
  "  const yes = kind === 'candidate' ? `<button type=\"button\" class=\"ni-btn\" data-ni-confirm>ㅇ 확정</button>` : '';",
  '  return `<div class="ni-row"><span class="ni-topic">${r.topic}</span><span class="ni-acts">${yes}<button type="button" class="ni-btn" data-ni-edit>수정</button><button type="button" class="ni-btn" data-ni-drop>빼기</button></span></div>`;',
  '}',
  "const html = cand.map(r => rowHtml(r, 'candidate')).join('');",
].join('\n');
const OLD_NI_CSS = `.hrt-modal .ni-btn{ min-height:0; height:var(--ds-compact-height-sm); background:transparent;
  border:var(--ds-line-width,.5px) solid var(--ds-line); border-radius:var(--ds-radius-control,6px); }
.hrt-modal .ni-acts{ display:flex; }`;

test('검사 구멍 ①: 화면 CSS가 테두리를 그리는 화면 전용 클래스도 테두리 단추로 센다(뒤 규칙의 border:0·all:unset은 지움)', () => {
  const {bordered, bare} = cssBorderClasses(OLD_NI_CSS);
  assert.ok(bordered.has('ni-btn'));
  assert.ok(!bordered.has('ni-acts'));
  const later = cssBorderClasses('.x-link{border:1px solid red}\n.x-link{border:0}\n.y-row{all:unset}\n.z:hover{border:1px solid red}');
  assert.ok(later.bare.has('x-link') && later.bare.has('y-row') && !later.bordered.has('x-link'), '같은 파일 뒤 규칙이 이긴다');
  assert.ok(!later.bordered.has('z'), ':hover에서만 생기는 선은 세지 않는다');
  assert.deepEqual(borderedOnLine('<button class="ni-btn">수정</button>', {bordered, bare}), ['ni-btn']);
  assert.deepEqual(borderedOnLine('<button class="row-act ni-btn">수정</button><button class="ds-chip ni-btn">칩</button>', {bordered, bare}), [], '글자 단추·칩은 빼기');
  assert.deepEqual(borderedOnLine('<button class="ghost x-link">열기</button>', later), [], '화면 CSS가 선을 지운 줄 단추(줄 전체 누르기)는 세지 않는다');
});

test('검사 구멍 ②: 반복 줄에서 부르는 줄 그리기 함수(rowHtml 등)의 몸통 안 단추도 센다 — 옛 관심 주제 창 모양은 3개', () => {
  const extra = cssBorderClasses(OLD_NI_CSS);
  assert.equal(countFile(OLD_NI_JS, extra).length, 3, '[ㅇ 확정][수정][빼기]');
  assert.equal(countFile(`function one(x){ return '<button class="secondary">열기</button>'; }\nconst a = one(1);`).length, 0, '반복 줄에서 부르지 않는 함수는 세지 않는다');
  assert.equal(countFile(`const cell = r => \`<button class="danger">삭제</button>\`;\nlist.map(cell).join('');`).length, 1, '.map(함수이름)도');
});

test('관심 주제 창(홈 읽을 만한 글 ⋯ [관심 주제]·News 관심 주제): 줄 끝 공용 자리 .row-acts 안 글자 단추, 까닭은 한 줄 접기, 테두리 단추 0', () => {
  const src = readFileSync('app/now-interests.js', 'utf8');
  assert.equal(countFile(src, scanClasses()).length, 0);
  assert.match(src, /<span class="row-acts">\$\{yes\}<button type="button" class="row-act" data-ni-edit=/);
  assert.match(src, /class="row-act is-now" data-ni-confirm=/);
  assert.match(src, /class="row-act" data-ni-drop=/);
  assert.match(src, /<details class="ni-reason"><summary>/, '까닭: 한 줄(말줄임) — 눌러 펼침');
  assert.doesNotMatch(src, /ni-btn/);
  for (const f of ['journal.css', 'now.css']) {
    const css = readFileSync(`app/${f}`, 'utf8');
    assert.doesNotMatch(css, /\.ni-btn\b/, f + ': 화면 전용 테두리 단추 모양 없음');
    assert.match(css, /\.ni-reason > summary\{[^}]*text-overflow:ellipsis; white-space:nowrap;/);
  }
});

test('공용 작은 창(small-form-modal): 아래 줄 .sfm-foot은 창 아래 버튼 줄 가족, 닫기만 하는 창은 아래 [닫기] 없이 머리 줄 × 하나', () => {
  const css = readFileSync('app/ui-standard.css', 'utf8');
  assert.match(css, /:is\(\.modal-action-footer,\.save-row,\.home-choice-foot,\.record-sheet-foot,\.diary-od-foot,\.sfm-foot,\.head-btns\) button:is\(\.primary/);
  const m = readFileSync('app/small-form-modal.js', 'utf8');
  assert.match(m, /\$\{withOk\?`<div class="sfm-foot">/);
  for (const [f, title] of [['journal.js', "title:'관심 주제', ok:false,"], ['app-download-guide.js', "title: '앱 다운로드', ok: false,"], ['app-info.js', "title: '앱 정보', ok: false,"]])
    assert.ok(readFileSync(`app/${f}`, 'utf8').includes(title), f);
  assert.doesNotMatch(readFileSync('app/journal.js', 'utf8'), /okLabel:'닫기'/);
});
function scanClasses() {
  const all = {bordered: new Set(), bare: new Set()};
  for (const f of ['journal.css', 'now.css', 'ui-standard.css', 'base-ui.css']) { const r = cssBorderClasses(readFileSync(`app/${f}`, 'utf8')); r.bordered.forEach(c => all.bordered.add(c)); r.bare.forEach(c => all.bare.add(c)); }
  return all;
}
