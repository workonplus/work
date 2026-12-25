// V91-MU1(2026-12-08 사용자 결정 "모두 ㅇ", 조사 docs/qa/menu-audit-20261208.md): 메뉴 모양 규칙 MN1~MN4 + 메뉴 항목 말 한 곳(app/menu-words.mjs).
// 기준표: docs/design/standard-interactions.md 19절(MN) · docs/design/ui-words.md '메뉴 항목 말' 행. 옛 말이 다시 늘지 않는지는 tests/ui-words.test.mjs가 센다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {MENU_WORDS, MENU_RULES, subLabel, menuRuleIssues, ORG_MENU_WORDS, ORG_SETTINGS_ITEM, ORG_FILES_FOLDER_ITEM} from '../app/menu-words.mjs';
import {rowMenuHtml} from '../app/row-menu.js';
import {treeMenuItems, TREE_MENU_LABEL} from '../app/files-tree-menu.mjs';
import {PHOTO_ACT_TEXT, PHOTO_BAR_TEXT} from '../app/photo-menu-items.mjs';
import {eventMenuItems, DAY_MENU_ITEMS} from '../app/calendar-row-menu.mjs';

const read = p => readFileSync(p, 'utf8');

test('규칙 문서: standard-interactions 19절 MN1~MN4와 ui-words 메뉴 항목 말 행이 있다', () => {
  const std = read('docs/design/standard-interactions.md');
  for (const id of ['MN1', 'MN2', 'MN3', 'MN4']) assert.match(std, new RegExp(`\\| ${id} \\|`), id);
  assert.match(std, /app\/menu-words\.mjs/);
  const words = read('docs/design/ui-words.md');
  for (const w of ['**이름 바꾸기**', '**내려받기**', '**영구 삭제**', '**빼기**', '**폴더로 옮기기…**', '**노트로**', '**하루 기록으로**', '**연결하기**', '**연결 해제**', '**연결 끊기**', '**수정한 날**', '**Drive에서 열기**']) assert.ok(words.includes(w), w);
});

test('말 한 곳: 바꾸기로 한 말이 상수에 그대로', () => {
  assert.equal(MENU_WORDS.rename, '이름 바꾸기');
  assert.equal(MENU_WORDS.download, '내려받기');
  assert.equal(MENU_WORDS.delete, '삭제');
  assert.equal(MENU_WORDS.deleteForever, '영구 삭제');
  assert.equal(MENU_WORDS.remove, '빼기');
  assert.equal(MENU_WORDS.newFolder, '새 폴더');
  assert.equal(MENU_WORDS.moveToFolder, '폴더로 옮기기…');
  assert.equal(MENU_WORDS.toNote, '노트로');
  assert.equal(MENU_WORDS.noteContinue, '노트로 이어 쓰기');
  assert.equal(MENU_WORDS.toDay, '하루 기록으로');
  assert.deepEqual([MENU_WORDS.link, MENU_WORDS.unlink, MENU_WORDS.disconnect], ['연결하기', '연결 해제', '연결 끊기']);
  assert.equal(MENU_WORDS.sortModified, '수정한 날');
  assert.equal(MENU_WORDS.openDrive, 'Drive에서 열기');
  assert.deepEqual([MENU_WORDS.select, MENU_WORDS.selectAll, MENU_WORDS.barSelectAll], ['선택', '모두 선택', '전체 선택']);
});

test('MN4: 하위 창 표시는 늘 … 하나(옛 꺾쇠·세모는 떼고, 두 번 붙이지 않음)', () => {
  assert.equal(subLabel('색'), '색…');
  assert.equal(subLabel('폴더로 옮기기 ›'), '폴더로 옮기기…');
  assert.equal(subLabel('요약›'), '요약…');
  assert.equal(subLabel('모양 ▸'), '모양…');
  assert.equal(subLabel('폴더로 옮기기…'), '폴더로 옮기기…');
  assert.equal(subLabel(''), '');
  // 공용 줄 메뉴(row-menu.js)는 popup 항목을 그릴 때 이 규칙 하나로 그린다 — 화면이 글자에 '…'를 안 붙여도 같은 모양.
  const html = rowMenuHtml({items: [{id: 'color', label: '색', popup: true}, {id: 'move', label: '폴더로 옮기기…', popup: true}, {id: 'open', label: '열기'}]});
  assert.match(html, /aria-haspopup="true"><svg[^>]*>.*?<\/svg><span>색…<\/span>/);
  assert.match(html, /<span>폴더로 옮기기…<\/span>/);
  assert.doesNotMatch(html, /……/);
  assert.match(html, /<span>열기<\/span>/);
});

test('검사기 menuRuleIssues: MN1 8줄 · MN2 같은 갈래 3줄 · MN3 1개짜리 · MN4 표시', () => {
  const n = k => Array.from({length: k}, (_, i) => ({label: `항목 ${i}`}));
  assert.deepEqual(menuRuleIssues(n(8)), []);
  assert.deepEqual(menuRuleIssues([...n(8), {sep: true, label: ''}]), [], '구분선은 세지 않는다');
  assert.match(menuRuleIssues(n(9))[0], /^MN1/);
  assert.match(menuRuleIssues(n(1))[0], /^MN3/);
  assert.deepEqual(menuRuleIssues(n(1), {single: true}), [], '우클릭만 있는 줄(⋯ 그림 없음)은 1개도 된다');
  const send = [{label: '업무 노트에'}, {label: '가족 노트에'}, {label: '다른 노트에'}, {label: '수정'}];
  assert.match(menuRuleIssues(send, {group: it => (it.label.endsWith('노트에') ? '보낼 곳' : '')}).join(), /MN2: '보낼 곳' 갈래 3줄/);
  assert.match(menuRuleIssues([{label: '수정'}, {label: '폴더로 옮기기 ›'}]).join(), /MN4/);
  assert.match(menuRuleIssues([{label: '수정'}, {label: '색', popup: true}]).join(), /MN4/);
  assert.deepEqual(menuRuleIssues([{label: '수정'}, {label: '색 선택…', popup: true}]), []);
  assert.equal(MENU_RULES.maxItems, 8);
});

test('항목 표가 한 곳의 말을 쓴다: [파일] 줄 메뉴 · 사진 메뉴 · 달력 메뉴', () => {
  assert.equal(TREE_MENU_LABEL.rename, MENU_WORDS.rename);
  assert.equal(TREE_MENU_LABEL.save, MENU_WORDS.download);
  assert.equal(TREE_MENU_LABEL.zip, MENU_WORDS.downloadMany);
  assert.equal(TREE_MENU_LABEL.trash, MENU_WORDS.delete, "휴지통으로 가는 것도 [삭제](라-3)");
  assert.equal(TREE_MENU_LABEL.move, MENU_WORDS.moveToFolder);
  assert.equal(PHOTO_ACT_TEXT.rename, MENU_WORDS.rename);
  // 2026-12-25 사용자 결정: 사진 메뉴만 '다운로드'(업무 자료·문서는 '내려받기' 그대로).
  assert.deepEqual([PHOTO_ACT_TEXT.download, PHOTO_ACT_TEXT.down, PHOTO_ACT_TEXT.original], ['다운로드', '다운로드', '원본 다운로드']);
  assert.ok(read('docs/design/ui-words.md').includes('사진 메뉴는 **다운로드**(2026-12-25 사용자 결정)'));
  for (const f of ['photo-menu-items.mjs', 'share-menu.js', 'photo-strip.js', 'photos.js']) {
    const screen = read(`app/${f}`).split('\n').map(l => l.replace(/\/\/.*$/, '')).join('\n');
    assert.ok(!/['`][^'`\n]*(내려받|원본 받기)[^'`\n]*['`]/.test(screen), `${f}에 옛 다운로드 글자`);
  }
  assert.equal(PHOTO_ACT_TEXT.diary, MENU_WORDS.toDay);
  assert.equal(PHOTO_BAR_TEXT.move, MENU_WORDS.moveToFolder);
  assert.ok(eventMenuItems(true).some(it => it.label.endsWith('연결하기')), '담당조직 연결하기');
  // MN1·MN4를 지키는 짧은 메뉴(달력)
  assert.deepEqual(menuRuleIssues(eventMenuItems(true, {on: false})), []);
  assert.deepEqual(menuRuleIssues(DAY_MENU_ITEMS), []);
  assert.deepEqual(menuRuleIssues(eventMenuItems(false), {single: true}), []);
});

// MN1 남은 곳(줄여 가는 기준표): 아래 메뉴는 아직 8줄을 넘는다. 파일 줄 ⋯ 한 표(가-3)·폴더 줄 ⋯ 한 표(가-4) PR이 줄이며 숫자를 낮춘다. 늘면 실패.
const MN1_LEFT = Object.freeze({'[파일] 클라우드 폴더 줄': 15, '[파일] 클라우드 파일 줄': 14});
test('MN1 남은 곳은 늘지 않는다([파일] 줄 메뉴 — 가-3·가-4에서 줄임)', () => {
  const cloudFolder = treeMenuItems({source: 'od', is_folder: true, parent_id: 'p'}, {sibIndex: 1, sibCount: 3, pinned: false, copyPath: true, select: true});
  const cloudFile = treeMenuItems({source: 'gd', is_folder: false}, {goto: true, select: true, detail: true, share: true, copyPath: true, zip: true});
  assert.ok(cloudFolder.length <= MN1_LEFT['[파일] 클라우드 폴더 줄'], `폴더 ${cloudFolder.length}`);
  assert.ok(cloudFile.length <= MN1_LEFT['[파일] 클라우드 파일 줄'], `파일 ${cloudFile.length}`);
  for (const it of [...cloudFolder, ...cloudFile]) assert.ok(!/[›▸]\s*$/.test(it.label), it.label);
});

// MN4 전수: 화면 코드에서 하위 창을 여는 메뉴 단추 글자 끝에 꺾쇠(›)를 붙이지 않는다(옛 자료실 'lu-menu-key ›'·전체 검색 '폴더로 옮기기 ›').
// 다른 화면으로 가는 링크 단추([전체 보기 ›]·[달력 ›] 등)는 메뉴 항목이 아니라 세지 않는다.
test('MN4 전수: 메뉴 단추 글자 끝 꺾쇠가 화면 코드에 없다', () => {
  const hits = [];
  for (const f of readdirSync('app').filter(f => /\.m?js$/.test(f)).sort()) {
    const src = read(`app/${f}`);
    if (/class="lu-menu-key" aria-hidden="true">›</.test(src)) hits.push(`${f}: lu-menu-key ›`);
    for (const m of src.matchAll(/(?:옮기기|바꾸기|요약|넣기|색|선택|정렬|내보내기|공유)\s?\u203A<\/button>/g)) hits.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(hits, []);
});

// MU2-5(가-5, 2026-12-08 사용자 결정 5번): 설정성 항목 → 하위 창 하나. 읽을 거리 머리 ⋯ = [지금 채우기][수집 설정…][숨긴 글],
// 수집 설정 줄은 창 안(관심 주제 후보가 있으면 한 줄 더). 자료실 폴더 ⋯ 설정 줄 3 → [폴더 설정…] 1(창 안 켜고 끄는 줄).
test('MU2-5 읽을 거리 머리 ⋯ 3줄 · [수집 설정…] 하위 창 — MN1~MN4', async () => {
  const {OS_HEAD_MENU, OS_SET_ACT, osSetItems} = await import('../app/outside-statements-model.mjs');
  assert.deepEqual(OS_HEAD_MENU.map(it => it.label), ['지금 채우기', '수집 설정…', '숨긴 글']);
  assert.deepEqual(menuRuleIssues(OS_HEAD_MENU), []);
  assert.equal(OS_HEAD_MENU.find(it => it.popup)?.act, OS_SET_ACT);
  assert.deepEqual(osSetItems(0).map(it => it.label), ['단체 켜고 끄기', '언론 매체 켜고 끄기', '키워드 수정', '별표 폴더', '관심 주제']);
  assert.deepEqual(osSetItems(2).map(it => it.label).at(-1), '관심 주제 후보 2');
  assert.equal(osSetItems(2).at(-1).act, 'interests');
  for (const n of [0, 3]) assert.deepEqual(menuRuleIssues(osSetItems(n)), []);
});
test('MU2-5 자료실 폴더 ⋯ 설정 줄 → [폴더 설정…] 하위 창', async () => {
  const {FOLDER_SET_MENU, folderSetItems, RECEIVE_MENU} = await import('../app/library-receive.js');
  assert.equal(FOLDER_SET_MENU, '폴더 설정…');
  assert.deepEqual(menuRuleIssues([{label: FOLDER_SET_MENU, popup: true}, {label: '삭제'}]), []);
  assert.deepEqual(folderSetItems({}), []);
  const all = folderSetItems({receive: {on: true}, weekly: [{kind: 'personal', on: false, label: '내 주간 보고 저장 폴더'}, {kind: 'confirmed', on: true, label: '팀 보고 취합 저장 폴더'}]});
  assert.deepEqual(all.map(it => [it.act, it.label, it.on]), [['receive', RECEIVE_MENU, true], ['weekly-personal', '내 주간 보고 저장 폴더', false], ['weekly-confirmed', '팀 보고 취합 저장 폴더', true]]);
  // 폴더 메뉴 코드에는 설정 줄을 직접 그리지 않는다(창 하나).
  const src = read('app/library-folders.js');
  assert.ok(!/data-lu-folder-action="\$\{action\}"|data-lu-folder-action="receive"|toggleLine\(/.test(src));
  assert.ok(src.includes('data-lu-folder-action="settings"'));
});

// 재발 방지 점검표 RC1-08(docs/design/regression-checklist.md, 요청 #4207): 도움말 메뉴([쓰는 법]·사용법·도움말)는 숨기지 않고
// 경로·본문까지 지웠다(HELP-쓰는법삭제 2026-12-08). 화면 코드(주석 뺀 글자)에 그 메뉴 글자가 다시 생기면 실패.
test('RC1-08 [쓰는 법]·도움말 메뉴 글자가 화면 코드에 없다', () => {
  const stripComments = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(d => {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) return /^(hwp-lab|release-notes|vendor)$/.test(d.name) || /-\d+\.\d+/.test(d.name) ? [] : walk(p);
    return /\.(m?js|html)$/.test(d.name) ? [p] : [];
  });
  const hits = [];
  for (const f of walk('app')) {
    const src = stripComments(read(f));
    for (const m of src.matchAll(/쓰는\s?법|도움말|사용법/g)) hits.push(`${f}: ${src.slice(Math.max(0, m.index - 20), m.index + 10).replace(/\s+/g, ' ')}`);
  }
  assert.deepEqual(hits, []);
});

// MNU2(요청 #3791 ⑤): 조직 관리 화면 ⋯의 설정성 세 줄은 [설정…] 하위 창 한 줄로 묶었다(MN2·MN4). 창 안 줄은 공용 고르기 창이 그린다.
test('MNU2 조직 관리 ⋯: [설정…] 한 줄(MN4 \'…\')이고 설정성 줄이 메뉴에 따로 없다', () => {
  assert.equal(ORG_SETTINGS_ITEM, '설정…');
  assert.equal(ORG_MENU_WORDS.settings, '설정');
  assert.equal(ORG_FILES_FOLDER_ITEM, '첨부 파일 저장 폴더…');
  const src = read('app/suborganizations.js');
  const screenMenu = src.slice(src.indexOf('function screenMenuHtml()'), src.indexOf('// S71-35: \'담당 조직에서 제외\''));
  assert.match(screenMenu, /data-so-settings/);
  for (const gone of ['data-so-stage-manage', 'data-so-files-parent', 'quietItems', 'data-so-quiet']) assert.ok(!screenMenu.includes(gone), `${gone}는 화면 ⋯에 없다`);
  const items = [{label: '새 담당조직'}, {label: '목록 구분 만들기'}, {label: ORG_SETTINGS_ITEM, popup: true}, {label: ORG_MENU_WORDS.pick}, {label: ORG_MENU_WORDS.trash}];
  assert.deepEqual(menuRuleIssues(items), []);
  // 설정 창 안 줄은 공용 고르기 창(choice-sheet.js)으로 — 읽을 거리 [수집 설정…]·자료실 [폴더 설정…]과 같은 부품.
  assert.match(src, /import\('\.\/choice-sheet\.js'\)/);
});

// MNU2(요청 #3791, RC1-08·MN3): 항목 1개짜리 ⋯는 두지 않는다 — 공용 rowMore가 한 곳에서 글자 단추로 바꾼다. 홈 조직 소식 줄 ⋯ [원래 글 보기]는 없앴다.
test('MNU2 항목 1개짜리 ⋯: rowMore 한 곳이 solo 줄을 글자 단추로 그리고, 홈 조직 소식 줄에 ⋯가 없다', () => {
  const rm = read('app/row-more.js');
  assert.match(rm, /if \(solo && items\.length === 1\) return soloAct\(/);
  for (const [file, text] of [['app/journal-weekly.js', '기억 메뉴'], ['app/journal-weekly.js', '${b.label} 메뉴'], ['app/journal.js', '내 양식 다른 모양 선택']]) assert.match(read(file).split('\n').filter(l => l.includes(text)).join('\n'), /solo:true/, `${text}는 solo`);
  assert.match(rm, /row-act row-more-solo/);
  assert.match(read('app/ui-standard.css'), /button\.row-act\.row-more-solo\.row-more-danger\{ color:var\(--kptu-danger\); \}/);
  const journal = read('app/journal.js');
  assert.ok(!journal.includes('원래 글 보기') || /\/\/[^\n]*원래 글 보기/.test(journal.split('\n').filter(l => l.includes('원래 글 보기')).join('\n')), '코드에 [원래 글 보기] 메뉴 글자가 없다');
  assert.ok(!journal.includes('journalOriginal') && !journal.includes('data-journal-original'));
});

// MNU3(요청 #3791): 노트 첨부 줄 [이름 수정]·보드 여러 개 선택 [선택 해제]가 공용 글자(이름 바꾸기·선택 끝내기)를 따른다. 옛 말이 메뉴 글자로 다시 쓰이지 않게 센다.
test('MNU3 옛 메뉴 말(이름 수정·선택 해제)이 메뉴 항목 글자로 남지 않고 한 곳의 말을 쓴다', () => {
  assert.equal(MENU_WORDS.rename, '이름 바꾸기');
  assert.equal(MENU_WORDS.selectEnd, '선택 끝내기');
  const notes = read('app/basket-notes.js');
  assert.match(notes, /\['data-note-file-rename', MENU_WORDS\.rename\]/);
  assert.match(read('app/note-board.js'), /\{id:'clear', label:MENU_WORDS\.selectEnd\}/);
  const walk = dir => readdirSync(dir, {withFileTypes: true}).flatMap(d => {
    const p = `${dir}/${d.name}`;
    if (d.isDirectory()) return /^(hwp-lab|release-notes|vendor)$/.test(d.name) || /-\d+\.\d+/.test(d.name) ? [] : walk(p);
    return /\.(m?js)$/.test(d.name) && d.name !== 'menu-words.mjs' ? [p] : [];
  });
  const hits = [];
  for (const f of walk('app')) {
    const src = read(f).split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of src.matchAll(/(?:label|text)\s*:\s*['"`](이름 수정|이름 고치기|선택 해제|선택 풀기)['"`]|,\s*['"`](이름 수정|이름 고치기)['"`]\]/g)) hits.push(`${f}: ${m[0]}`);
  }
  assert.deepEqual(hits, []);
});
