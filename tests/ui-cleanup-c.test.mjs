import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';

// UI-화면정리 C(2026-10-28 사용자 요청 20:03, B단계 남은 일): 편집 도구줄 하나로·추가 버튼 자리·위쪽 빈 띠·사업 보고 중복의 재발 방지.
// 기록은 docs/design-decisions.md "UI-화면정리 C". ⋯ 점 모양(사업 보고 화면 포함)은 tests/ui-cleanup-b.test.mjs가 본다.
const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'app');
const SKIP = new Set(['hwp-lab', 'markdown-lib', 'pdf-lib', 'editor-lib', 'node_modules', 'legacy']);
function walk(dir, base = '', out = []) {
  for (const e of readdirSync(dir, {withFileTypes: true})) {
    if (e.isDirectory()) { if (!SKIP.has(e.name) && !/-\d+\.\d+/.test(e.name)) walk(join(dir, e.name), base + e.name + '/', out); }
    else out.push(base + e.name);
  }
  return out;
}
const files = walk(app);
const read = f => readFileSync(join(app, f), 'utf8');
const noComments = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const selectorsOf = css => [...noComments(css).matchAll(/([^{}]+)\{/g)].flatMap(m => m[1].split(',').map(s => s.trim())).filter(s => s && !s.startsWith('@'));

test('④ 화면 칸 전체의 버튼 기본 모양(#화면 button)이 글 편집 도구줄(.ed-editor)까지 덮지 않는다', () => {
  const bad = [];
  for (const f of files.filter(x => x.endsWith('.css') && x !== 'ed-doc.css')) {
    for (const s of selectorsOf(read(f))) {
      // 화면 id(들)만으로 그 아래 아무 버튼·아무 눌린 칸을 잡는 넓은 규칙은 ed-doc.css의 도구줄 규칙(.ed-bar button)보다 세서, 노트만 테두리 버튼이 되었다.
      if (/^(?:#appView\s+)?#[\w-]+View\s+(?:button|\[aria-pressed=["']?true["']?\])(?::(?:hover|focus|focus-visible|active))?$/.test(s) && !/:not\(\.ed-editor \*(?:, [.\w-]+)*\)/.test(s)) bad.push(`${f}: ${s}`);
    }
  }
  assert.deepEqual(bad, [], '넓은 버튼 규칙에는 :not(.ed-editor *)를 붙이세요(편집 도구줄 모양은 ed-doc.css 한 곳)');
  // FOLDER-나무새기준(S51-12): 공용 폴더 나무 단추(.ft-btn)도 이 넓은 규칙에서 뺀다(모양은 folder-tree.css 한 곳).
  // S52-09 UI-요청상자통일: 공용 알림 상자(.nbx) 안 버튼도 뺀다(모양은 UI-버튼6가지·UI-요청상자통일 한 곳).
  // UI-보기탭한모양(S52-17): 공용 ⑤ 칸(.ds-seg-btn)도 뺀다.
  // UI-올리기진행표시(S52-15): 공용 올리는 줄(.up-rows)의 ✕·[다시]도 이 넓은 규칙에서 뺀다(모양은 ui-standard.css 공용 버튼).
  // ORG-기록첨부이름반영(S60-14): 첨부 이름 끝 ✎(.fr-edit)도 뺀다(모양은 file-rename.css 한 곳).
  // NOTE-달력보기(S67-42): 노트 [달력]의 달 넘기기 줄(.rv-cal-head)·날짜 숫자(.rv-table)도 뺀다(모양은 공용 6가지·month-cal.css).
  // QUOTEJUMP PR2(요청 4474): 원래 글 뒤 작은 '↩ 인용' 글자 단추(.ed-qback)도 뺀다(모양은 ed-doc.css 한 곳).
  // NOTE-유튜브보기(S67-04): 글 속 영상 칸(.ed-video)의 ▶도 뺀다(모양은 ed-doc.css 한 곳).
  // NOTE-기록넣기(요청 4980): 글에 넣은 기록 칸(.ed-embed)의 제목 줄·꺾쇠도 뺀다(모양은 ed-doc.css 한 곳).
  // S69-82: 노트 보드 생각 지도 상자 안·선택한 상자 막대(.nb-node-bar·.nb-text)도 뺀다(모양은 공용 icon-btn·ds-chip·ui-swatch).
  // S71-59 UI-화면메뉴안으로: PC 틀 보기 탭 줄 끝 화면 단추 자리(.screen-line-slot)의 ⋯도 뺀다(맨 위 줄에 있을 때와 같은 공용 icon-btn).
  // MY-주간월간정리: 돌아보기 노트 위·아래 작은 칸(.mr-top·.mr-end)도 뺀다(모양은 공용 icon-btn·row-act·ds-chip).
  // RT1(UI-원문막대A안): 노트 읽기 머리 공용 아이콘 단추(.ds-doc-icon)도 뺀다(모양은 ui-standard.css .ds-doc-icon 한 곳).
  assert.match(read('basket.css'), /#basketView button:not\(\.ed-editor \*(?:, \.ft-btn)?(?:, \.nbx \*)?(?:, \.nb-node-bar \*, \.nb-text \*(?:, \.nbb-bg \*)?(?:, \.nb-vx \*)?)?(?:, \.up-rows \*)?(?:, \.ds-seg-btn)?(?:, \.ds-doc-icon)?(?:, \.screen-line-slot \*)?(?:, \.ed-video \*)?(?:, \.ed-cal \*)?(?:, \.ed-embed \*)?(?:, \.rv-cal-head \*, \.rv-table \*)?(?:, \.nxt-q)?(?:, \.ed-qback)?(?:, \.hs-btn)?(?:, \.fr-edit)?(?:, \.fr-acts \*)?(?:, \.row-swipe-acts \*)?(?:, \.ds-chip, \.ds-pick)?(?:, \.split-fold-btn)?(?:, \.nw-open)?(?:, \.mr-top \*)?(?:, \.note-rel-row, \.note-rel-x, \.note-linkedby-link)?\) \{/ /* PILL-A: 공용 칩·▾ 상자도 뺀다(모양은 UI-버튼6가지 한 곳). MAINFIX110: 공용 칸 접기 단추(split-resize.js 32px)도 */);
});

test('④ 편집 도구줄은 폰·PC 같은 [· ▾] 한 칸(따로 떨어진 [·][▾] 두 칸 없음)', () => {
  const ed = read('ed-editor.js');
  assert.match(ed, /const PHONE_ORDER = \['style', 'strong', 'symDot', \.\.\.GROUP_KEYS, 'blocks', 'undo', 'redo'\];/);
  assert.match(ed, /\['symDot', '· ▾', '점 기호 선택', 'sym'\]/);
  assert.doesNotMatch(ed, /dotNow|ed-pair|setLabel\(buttons\.symDot/);
  assert.doesNotMatch(read('ed-doc.css'), /ed-pair/);
});

// LOOK-다섯가지 ③④(2026-12-28 사용자 결정, docs/design/approved/look-five.md): 화면의 만드는 단추는 부품 하나(.ds-new) — PC는 작은 테두리 단추, 폰은 아래 오른쪽 떠 있는 네모 [+].
// 새 화면의 만드는 단추도 이 이름표를 달고 여기와 tests/app-e2e/look-five.spec.mjs 표에 더한다.
const NEW_BUTTONS = [
  ['index.html', /id="newEventBtn" class="secondary ds-new"/], ['index.html', /id="newProjectBtn" class="secondary ds-new"/], ['index.html', /id="newDocumentBtn" class="secondary ds-new"/], ['index.html', /id="newMeetingBtn" class="secondary ds-new"/],
  ['diary.js', /id="newDiaryBtn" class="secondary ds-new"/], ['basket-notes.js', /class="secondary nv-new ds-new" data-note-new aria-label="새 노트"/], ['reading.js', /btn\('secondary rd-add ds-new', '\+ 글 추가'/],
  ['life-wardrobe.js', /class="secondary lw-add ds-new" data-lw-new>\+ 새 옷/], ['life-plants.js', /class="secondary lw-add ds-new" data-lw-new>\+ 새 식물/], ['occasion-view.js', /class="secondary occ-add ds-new" data-occ="add">\+ 새 경조사/],
  ['goal-view.js', /class="secondary gl-add ds-new" data-gl-new>\+ 새 목표/], ['release-notes-ui.js', /class="secondary un-add ds-new" data-un-write/],
];
test('⑥ 만드는 단추는 공용 .ds-new 한 곳이 모양·자리를 정하고, 화면 CSS가 덮지 않는다', () => {
  for (const [f, mark] of NEW_BUTTONS) assert.match(read(f), mark, f);
  const own = /#new(?:Event|Diary|Project|Document|Meeting)Btn|\[data-note-new\]|\.(?:nv-new|rd-add|lw-add|occ-add|gl-add|un-add)\b/;
  const bad = files.filter(f => f.endsWith('.css')).flatMap(f => selectorsOf(read(f)).filter(s => own.test(s)).map(s => `${f}: ${s}`));
  assert.deepEqual(bad, []);
  const css = noComments(read('ui-standard.css'));
  assert.match(css, /@media\(max-width:760px\)\{\s*button\.ds-new:not\([^)]*\)\{ position:fixed;[^}]*bottom:calc\(var\(--kptu-mobile-tab-height,0px\) \+ var\(--kptu-switch-dock,0px\)/);
  // 떠 있는 동그란 [+](position:fixed + 원)는 없다. 목록 끝은 전환 줄 몫 + [+] 몫(--ds-new-room)을 비운다.
  assert.deepEqual([...css.matchAll(/([^{}]+)\{([^{}]*border-radius:50%[^{}]*)\}/g)].filter(m => /position:\s*fixed/.test(m[2])).map(m => m[1].trim()), []);
  assert.match(css, /#appView :is\(#projectsView,#meetingsView\)\.view-panel\{ padding-bottom:calc\(var\(--kptu-switch-dock,0px\) \+ var\(--ds-new-room,0px\) \+ 16px/);
});

test('① 위쪽 빈 띠: 노트 수정·통화·텔레그램 상세, 폰 노트 뒤로 가기, 폰 업무일지 날짜 한 번', () => {
  const basket = read('basket.css'), notes = read('basket-notes.js');
  assert.match(notes, /const NOTE_BACK = '<button type="button" class="basket-back note-back" data-note-back aria-label="노트 목록으로"><span aria-hidden="true">‹<\/span> 노트<\/button>';/);
  // 뒤로 단추는 머리 줄에 하나: 연결 줄로 온 노트면 LINKED_BACK(같은 단추, 읽어 주는 이름만 '누르던 곳으로'), 아니면 basketBackHtml.
  assert.match(notes, /const LINKED_BACK = NOTE_BACK\.replace\('노트 목록으로', '누르던 곳으로'\);/);
  assert.match(notes, /<div class="basket-detail-head">\$\{linkedNote\(\) \? LINKED_BACK : basketBackHtml\(selected\?\.id, NOTE_BACK, rt\)\}<div class="note-head-main(?: ds-doc-icons)?"/);
  // S48-28: 쓰던 글이 있으면 공용 작은 확인창으로 묻고 닫는다(askClose → close).
  // 요청 4325번: 연결 줄로 온 노트면 뒤로가기와 같은 한 칸(askUp).
  // 요청 4855번: 수정 중이면 목록이 아니라 읽던 노트로(finishEdit — 쓰던 글은 거기서 묻는다).
  assert.match(notes, /hasAttribute\('data-note-back'\)\) void \(editing \? finishEdit\(\{anchor:b\}\) : linkedNote\(\) \? askUp\(b\) : askClose\(b\)\);/);
  assert.match(basket, /@media\(min-width:761px\)\{\s*#appView #basketView button\.note-back\{ display:none; \}\s*#appView #basketView > \[data-note-host\] \[data-note-detail\] > \.basket-detail-head:not\(:has\(> \[data-basket-return\]\)\):has\(> \.note-head-main\[hidden\]\)\{ display:none; \}/);
  assert.match(read('feed.css'), /#appView \.feed-view \.feed-pane > \.feed-detail-head:first-child,\s*#appView \.feed-view \.feed-list > \.feed-head:first-child:has\(> \.back-text\)\{ margin:0 0 12px;/);
  // UI-머리줄겹침: 음수 여백으로 위 머리줄 자리에 끌어올리지 않고, 빈 위 머리줄을 접는다(위에 다른 칸이 있어도 포개지지 않음).
  for (const f of ['feed.css', 'basket.css', 'ui-standard.css']) assert.doesNotMatch(read(f), /margin:calc\(-1 \* \(var\(--kptu-touch-target/, f);
  assert.match(read('ui-standard.css'), /html(?::where\([^)]*\))?:has\(#basketView:not\(\.hidden\) > \[data-basket-detail\]:not\(\[hidden\]\)\) #appView > \.mobile-shell-header\{ display:none; \}/);
  assert.match(read('journal.js'), /function syncDayTitle\(\) \{\s*const box = \$\('\[data-journal-day\]'\); if \(!box\) return;\s*box\.querySelector\('\[data-journal-day-title\]'\)\?\.remove\(\);/);
});

test('③ 사업 보고 후속 할 일: 머리의 추가 단추는 [+] 하나, [할 일 후보 찾기]는 없음(RADAR-AI없앰)', () => {
  const t = read('meeting-round-detail.js');
  const head = /<div class="mtg-group-head"><h3 id="mrdTasksHead">후속 할 일<\/h3>([\s\S]*?)<\/div>/.exec(t);
  assert.ok(head);
  assert.equal((head[1].match(/<button/g) || []).length, 1);
  assert.match(head[1], /id="mrdAddTask"/);
  const form = /<div id="mrdTaskForm"[\s\S]*?<div id="mrdTaskStatus"/.exec(t);
  assert.ok(form);assert.doesNotMatch(t, /id="mrdMakeTodos"|>할 일 후보 찾기</);
  assert.doesNotMatch(t, /후속 할 일 만들기<\/button>/);
});

// UI-화면정리 C '구성 개선'(요청함 10/28 20:03 C-1~6, S48-46). 기록은 docs/design/ui-abc-c-status.md·docs/design-decisions.md "UI-화면정리 C 구성 개선".
test('C2 정리함은 PC에서 다른 화면처럼 본문 칸을 꽉 쓴다(예전 최대 폭 1100px 없음)', () => {
  const css = noComments(read('basket.css'));
  assert.doesNotMatch(css, /#basketView\s*\{[^}]*max-width:\s*1100px/);
  assert.match(css, /@media\(min-width:761px\)\{\s*#basketView\s*\{\s*max-width:none;/);
});

test('C4 업데이트 줄: 복사 아이콘 없이 ⋯ 하나, [복사]는 ⋯ 메뉴 안([할 일로][보낼 곳…] · 가는 줄 다음 첫 항목), 줄에 미분류를 또 쓰지 않음', async () => {
  const js = read('basket.js');
  assert.doesNotMatch(js, /data-basket-row-copy/);
  // MU2-2 FORGET-보낼곳(2026-12-08 사용자 결정): 업데이트 줄 ⋯도 잊지 말기 한 표(notice-box.mjs forgetMenu) — [할 일로][보낼 곳…] · 가는 줄 · [복사] ….
  assert.match(js, /update:\{copy:!!String\(note\.raw_text\|\|''\)\.trim\(\)/);
  const {forgetMenu} = await import('../app/notice-box.mjs');
  assert.deepEqual(forgetMenu({notes: [], update: {copy: true, link: false, journal: '', report: 'x'}}).items.slice(0, 2).map(it => it.label), ['보낼 곳…', '복사']);
  // S52-20 HOME-잊지말기한목록: 업데이트 줄도 한 목록의 공용 줄(notice-box rowHtml)이고 ⋯은 줄 끝 ⑥ 아이콘(늘 보임).
  // FORGET-처리전만(S71-58): 목록은 늘 처리 전(미분류)이라 '미분류'는 쓰지 않는다.
  assert.match(js, /label !== '미분류' \? label : ''/);
  assert.match(js, /tail: `<button type="button" class="icon-btn nbx-more" data-basket-row-more=/);
});

test('C3 일기 달력은 폰·PC 모두 둥근 상자 대신 격자선 한 겹(칸 사이 0)', () => {
  const css = noComments(read('diary.css'));
  assert.match(css, /^#appView #diaryView \.diary-days\{ gap:0;/m);
  assert.match(css, /^#appView #diaryView \.diary-cell\{ border:0; border-right:[^}]*border-radius:0; \}/m);
});

test('C5 폰 하단바: 하단바에 칸이 없는 화면에서는 아무 칸도 칠하지 않는다(메뉴 창이 열려 있을 때만 [메뉴])', async () => {
  const {selectedMobileTab} = await import('../app/mobile-tab-selection.mjs');
  // S68-37: 자료실은 처음 하단바 칸이 되어 [메뉴] 창 화면 예로 HWP 편집을 쓴다.
  assert.equal(selectedMobileTab({view: 'hwp'}), null);
  assert.equal(selectedMobileTab({view: 'ledger'}), null);
  assert.equal(selectedMobileTab({view: 'hwp', menuOpen: true}), 'menu');
});
