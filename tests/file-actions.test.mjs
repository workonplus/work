import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clickKind, driveOpenUrl, driveDownloadUrl, canDownload, canOpenInDrive, menuItemsHtml, fileAttrs, pressFile, downloadFile, openInDrive} from '../app/file-actions.js';

// FILE-누르면동작: 파일 종류별 누르기 규칙과 두 내려받기 길.
function fakeDom() {
  const clicked = [];
  globalThis.document = {createElement: () => { const a = {click() { clicked.push({href: a.href, target: a.target, rel: a.rel}); }, remove() {}}; return a; }, body: {append() {}}};
  globalThis.location = {href: ''};
  return clicked;
}

test('clickKind: PDF·HWP·사진·그 밖', () => {
  for (const [name, mime, kind] of [['a.pdf', '', 'pdf'], ['a.PDF', 'application/octet-stream', 'pdf'], ['x', 'application/pdf', 'pdf'],
    ['a.hwp', '', 'hwp'], ['a.HWPX', 'application/zip', 'hwp'], ['a.jpg', '', 'photo'], ['b', 'image/png', 'photo'], ['c.webp', 'x', 'photo'], ['d.gif', '', 'photo'],
    ['e.heic', 'image/heic', 'download'], ['f.xlsx', '', 'download'], ['g.docx', '', 'download'], ['h.zip', '', 'download'], ['', '', 'download']])
    assert.equal(clickKind({name, mime}), kind, `${name}|${mime}`);
});

test('주소: Drive 보기·다운로드, 잘못된 번호·주소는 거절', () => {
  assert.equal(driveOpenUrl({driveUrl: 'https://drive.google.com/file/d/q/view?usp=drivesdk', driveId: 'z'}), 'https://drive.google.com/file/d/q/view?usp=drivesdk');
  assert.equal(driveOpenUrl({driveUrl: 'javascript:alert(1)', driveId: 'abc_-1'}), 'https://drive.google.com/file/d/abc_-1/view');
  assert.equal(driveOpenUrl({driveUrl: '', driveId: 'a/b'}), '');
  assert.equal(driveDownloadUrl('abc_-1'), 'https://drive.google.com/uc?export=download&id=abc_-1');
  assert.equal(driveDownloadUrl('a&b'), ''); assert.equal(driveDownloadUrl(''), '');
  assert.equal(canDownload({documentId: 'd'}), true); assert.equal(canDownload({driveId: 'x'}), true); assert.equal(canDownload({}), false);
  assert.equal(canOpenInDrive({driveId: 'x'}), true); assert.equal(canOpenInDrive({}), false);
});

test('pressFile: PDF·사진(보기 없음)은 Drive 보기 새 탭, HWP·그 밖은 다운로드, 사진은 크게 보기', async () => {
  const clicked = fakeDom(), calls = [];
  const api = async (path, o) => { calls.push({path, o}); return {url: 'https://x.test/dl?t=1'}; };
  assert.equal(await pressFile({name: 'a.pdf', driveId: 'p1'}, {api}), 'pdf');
  assert.deepEqual(clicked.pop(), {href: 'https://drive.google.com/file/d/p1/view', target: '_blank', rel: 'noopener noreferrer'});
  assert.equal(await pressFile({name: 'a.hwp', driveId: 'h1'}, {api}), 'download');
  assert.equal(clicked.pop().href, 'https://drive.google.com/uc?export=download&id=h1');
  assert.equal(await pressFile({name: 'a.xlsx', driveId: 'x1', documentId: 'doc-1'}, {api}), 'download');
  assert.deepEqual(calls, [{path: '/functions/v1/workspace-drive?action=download-token', o: {method: 'POST', body: {document_id: 'doc-1'}}}]);
  assert.equal(location.href, 'https://x.test/dl?t=1'); assert.equal(clicked.length, 0);
  let seen = null;
  assert.equal(await pressFile({name: 'p.jpg', driveId: 'ph'}, {viewPhoto: f => { seen = f.driveId; }, api}), 'photo');
  assert.equal(seen, 'ph'); assert.equal(clicked.length, 0);
  assert.equal(await pressFile({name: 'p.jpg', driveId: 'ph'}, {api}), 'photo-drive');
  assert.equal(clicked.pop().href, 'https://drive.google.com/file/d/ph/view');
  // 주소만 적은 자료(파일 없음)는 HWP여도 주소를 연다.
  assert.equal(await pressFile({name: 'a.hwp', driveUrl: 'https://example.org/a'}, {api}), 'link');
  assert.equal(clicked.pop().href, 'https://example.org/a');
});

test('다운로드 실패는 onError로 알리고, 길이 없으면 거절', async () => {
  fakeDom(); const errors = [];
  assert.equal(await downloadFile({documentId: 'd'}, {api: async () => { throw new Error('권한 없음'); }, onError: m => errors.push(m)}), false);
  assert.equal(await downloadFile({documentId: 'd'}, {api: async () => ({}), onError: m => errors.push(m)}), false);
  assert.equal(await downloadFile({}, {onError: m => errors.push(m)}), false);
  assert.equal(openInDrive({}, {onError: m => errors.push(m)}), false);
  assert.deepEqual(errors, ['권한 없음', '다운로드 주소를 받지 못했어요.', '다운로드할 수 있는 파일 링크가 없어요.', '열 수 있는 파일 링크가 없어요.']);
});

test('⋯ 메뉴 항목과 줄 속성: 어느 파일이든 두 항목, 이름은 escape', () => {
  const file = {name: '<a>"x".hwp', driveId: 'i1', documentId: 'doc'};
  assert.equal(menuItemsHtml(file), '<button type="button" data-file-menu="open">열기</button><button type="button" data-file-menu="download">다운로드</button>');
  assert.match(menuItemsHtml(file, {attr: 'data-fa-menu', attrs: fileAttrs(file)}), /data-fa-menu="open" data-fa-name="&lt;a&gt;&quot;x&quot;\.hwp"/);
  assert.equal(menuItemsHtml({}), '');
  assert.match(fileAttrs(file, {press: true}), / data-fa-press$/);
});

// PRESS-자료실편입 2단계: viewHtml을 준 화면(자료실)의 .html 자료는 칸막이 보기로, 그 밖은 지금 규칙 그대로.
test('pressFile: .html library document goes to viewHtml; without viewHtml or document id it downloads as before', async () => {
  let shown = null;
  const viewHtml = file => { shown = file; };
  assert.equal(await pressFile({name: '2025-01-22-a.html', documentId: 'd1', driveId: 'f1'}, {viewHtml}), 'html');
  assert.equal(shown.documentId, 'd1');
  assert.equal(await pressFile({name: 'PAGE.HTM', documentId: 'd2', driveId: 'f2'}, {viewHtml}), 'html');
  shown = null;
  const api = async () => ({url: 'https://example.invalid/x'});
  const hadLocation = 'location' in globalThis, saved = globalThis.location;
  globalThis.location = {href: ''};
  try {
    assert.equal(await pressFile({name: 'c.html', documentId: 'd3', driveId: 'f3'}, {api}), 'download', 'no viewHtml: same as before');
    assert.equal(await pressFile({name: 'c.html', driveId: 'f4'}, {viewHtml, api}), 'download', 'no document id: not a library document');
  } finally { if (hadLocation) globalThis.location = saved; else delete globalThis.location; }
  assert.equal(shown, null);
});

test('사진 판정은 자료실 그림 판정(fileKindOf) 하나를 따른다: 그림이어도 브라우저가 못 그리는 HEIC·BMP는 크게 보기가 아니다', async () => {
  const {fileKindOf, isViewableImage} = await import('../app/library-tree.js');
  for (const [name, mime] of [['a.jpg', ''], ['a.JPEG', ''], ['b.png', ''], ['c.webp', ''], ['d.gif', ''], ['x', 'image/png'], ['x', 'image/jpeg'], ['e.heic', 'image/heic'], ['f.bmp', ''], ['g', 'image/bmp'], ['h.pdf', 'image/png'], ['i.xlsx', ''], ['', '']]) {
    const viewable = isViewableImage(name, mime);
    assert.equal(clickKind({name, mime}) === 'photo', viewable, `${name}|${mime}`);
    if (viewable) assert.equal(fileKindOf(name, mime), '그림', `${name}|${mime}`);
  }
  assert.equal(fileKindOf('f.bmp', ''), '그림');
  assert.equal(clickKind({name: 'f.bmp'}), 'download');
  assert.equal(clickKind({name: 'e.HEIC'}), 'download');
});

// V91-MU1 ②(2026-12-08 사용자 결정, 조사 docs/qa/menu-audit-20261208.md 가-3): 파일 줄 ⋯ 한 표 — 어느 화면이든 같은 순서·같은 글자, 화면은 있는 칸만 켠다.
test('파일 줄 ⋯ 한 표: [열기(사진은 크게 보기)] · [다운로드] · [이름 바꾸기] · (곁 항목) — [빼기] · [삭제]', async () => {
  const {fileRowItems, FILE_ROW_ORDER, FILE_ROW_LABEL} = await import('../app/file-actions.js');
  const {menuRuleIssues} = await import('../app/menu-words.mjs');
  assert.deepEqual(FILE_ROW_ORDER, ['open', 'download', 'rename', 'side', 'remove', 'delete']);
  const all = fileRowItems({open: true, download: true, rename: true, side: [{key: 'swap', label: '교체'}], remove: true, delete: true});
  assert.deepEqual(all.map(x => x.label), ['열기', '다운로드', '이름 바꾸기', '교체', '빼기', '삭제']);
  assert.equal(all.find(x => x.key === 'remove').sep, true, '빼기 묶음 앞 가는 선');
  assert.equal(all.find(x => x.key === 'delete').danger, true);
  assert.deepEqual(fileRowItems({view: true, open: true, download: true}).map(x => x.label), ['크게 보기', '다운로드'], '사진 줄은 열기 자리가 [크게 보기]');
  // 켜는 순서와 무관하게 같은 차례(화면이 넘기는 순서가 달라도)
  assert.deepEqual(fileRowItems({delete: true, rename: true, open: true}).map(x => x.key), ['open', 'rename', 'delete']);
  assert.deepEqual(fileRowItems({}), []);
  assert.equal(FILE_ROW_LABEL.rename, '이름 바꾸기');
  assert.deepEqual(menuRuleIssues(all), [], '파일 줄 ⋯는 8줄 안쪽(MN1)');
  // HTML: 화면의 [빼기]·[삭제]·곁 항목도 표 순서대로, 삭제는 그 칸의 빨강 class, 선은 그 칸이 준 모양만
  const file = {name: 'a.pdf', driveId: 'i1'};
  const html = menuItemsHtml(file, {attr: 'data-fa-menu', rename: 'data-fr-menu-edit', side: [['data-x-info="1"', '정보 수정…']], remove: 'data-x-out="1"', del: 'data-x-del="1"', removeAria: 'a.pdf 빼기', dangerCls: 'danger', sepHtml: '<hr>'});
  assert.deepEqual([...html.matchAll(/>([^<>]+)<\/button>/g)].map(m => m[1]), ['열기', '다운로드', '이름 바꾸기', '정보 수정…', '빼기', '삭제']);
  assert.match(html, /정보 수정…<\/button><hr><button type="button" data-x-out="1" aria-label="a\.pdf 빼기">빼기<\/button><button type="button" class="danger" data-x-del="1">삭제<\/button>$/);
});

test('파일 줄 ⋯ 전수: 화면 파일은 [빼기]·[삭제]·[이름 바꾸기]를 표 밖에서 덧붙이지 않는다', () => {
  const read = p => readFileSync(p, 'utf8');
  // 조직 자료·사업영역 자료·사업 보고 자료(결과 창)·일정 첨부·할 일 파일 창·할 일 수정 창 첨부: 모두 fileRowItems/menuItemsHtml로 그린다.
  assert.match(read('app/workplace-detail.js'), /menuItemsHtml\(fa,\{[^}]*remove:`data-wd-doc-remove=/);
  assert.doesNotMatch(read('app/workplace-detail.js'), /data-wd-doc-remove="[^"]*"[^>]*>빼기<\/button>/);
  assert.match(read('app/project-system-v3.js'), /side:\[\[`data-ps3-edit-doc="\$\{esc\(x\.id\)\}"`,'정보 수정…'\]\]/);
  const mrd = read('app/meeting-round-detail.js');
  assert.doesNotMatch(mrd, /mrdAppendOwnItems|sep\.after\(/);
  assert.match(mrd, /function mrdFileOwn\(d,name\)\{return d\?\.id\?\{remove:/);
  for (const f of ['app/event-files.js', 'app/task-files.js']) {
    const src = read(f);
    assert.match(src, /fileRowItems\(/, f);
    assert.doesNotMatch(src, /\{text: '(?:이름 바꾸기|Drive에서 열기|다운로드|빼기|삭제)'/, f);
  }
});
