import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {WRITE_KIND_LABELS, READ_AREAS} from '../app/mcp-read-model.mjs';
import {ORIGIN_SOURCE_LABEL} from '../app/ledger-candidate-model.mjs';
import {WEB2_SOURCE_NAME, WEB2_SOURCE_KINDS, web2OpenTarget} from '../app/ledger-browse-model.mjs';
import {GROUPS, SEARCH_KINDS, openTarget, serverKindOf, cleanServer} from '../app/global-search-model.mjs';
import * as mcp from '../supabase/functions/mcp-read/core.mjs';

// 옛 '업무일지' 개념 없애기(2026-12-29 사용자 결정, docs/design/ui-words.md '오늘 한 일' 줄): 화면·AI·봇이 쓰는 글자에 '업무일지'가 없다.
// 주석(결정 이름 HOME-업무일지홈 등)은 보지 않는다.
const WORD = /업무 ?일지/g;
// 예외: 그대로 두는 파일(이유). 지난 업데이트 기록은 그때 보낸 글, app/hwp-lab 등은 바깥 부품.
const EXCEPT = [/^app\/release-notes(\/|\.json$)/, /^app\/(hwp-lab|pdf-lib|editor-lib|markdown-lib|legacy)\//];
const files = execFileSync('git', ['ls-files', 'app', 'android-app', 'basket-pc', 'supabase/functions', 'cloudflare', 'about', 'share', 'blog'], {encoding: 'utf8', maxBuffer: 1 << 26}).split('\n')
  .filter(f => /\.(m?js|ts|html|css|kt|java|xml|json|py)$/.test(f) && !EXCEPT.some(re => re.test(f)));

// 그 자리가 주석인가: 앞쪽에 닫히지 않은 /* 또는 <!--, 아니면 같은 줄에서 따옴표 밖의 //(또는 파이썬 #).
export function inComment(text, at) {
  const before = text.slice(0, at), line = before.slice(before.lastIndexOf('\n') + 1);
  if (/^\s*(\/\/|\*|\/\*|#|<!--)/.test(line)) return true;
  if (before.lastIndexOf('/*') > before.lastIndexOf('*/') && /\/\*[^'"`]*$/.test(line)) return true;
  if (before.lastIndexOf('<!--') > before.lastIndexOf('-->')) return true;
  for (const m of line.matchAll(/(^|[^:])\/\//g)) {
    const head = line.slice(0, m.index + m[1].length);
    if (['\'', '"', '`'].every(q => head.split(q).length % 2 === 1)) return true;
  }
  return false;
}

test('주석 가르기: 글자는 잡고 주석은 넘긴다', () => {
  const at = s => inComment(s, s.indexOf('업무일지'));
  for (const s of ["const a='업무일지';", 'x = {work: "업무일지 한 줄"}', '<b>업무일지</b>', 'const u = "https://x.y"; const b = `업무일지`;', "let a = 1; /* 끝 */ say('업무일지')"]) assert.equal(at(s), false, s);
  for (const s of ['// 업무일지', "a('x'); // 업무일지 한 줄", '/* 업무일지 */', ' * 업무일지', '<!-- 업무일지 -->']) assert.equal(at(s), true, s);
});

test("화면·AI·봇 글자에 '업무일지'가 없다", () => {
  assert.ok(files.length > 500, `찾은 파일 ${files.length}`);
  const found = files.flatMap(f => {
    const text = readFileSync(f, 'utf8');
    if (!text.includes('일지')) return [];
    const css = f.endsWith('.css');
    return [...text.matchAll(WORD)].filter(m => !(css ? text.lastIndexOf('/*', m.index) > text.lastIndexOf('*/', m.index) : inComment(text, m.index)))
      .map(m => `${f}:${text.slice(0, m.index).split('\n').length}`);
  });
  assert.deepEqual(found, [], "'업무일지' → '오늘 한 일'(그날 일기의 줄) 또는 '일기'(docs/design/ui-words.md)");
  assert.doesNotMatch(JSON.stringify([mcp.TOOLS, mcp.WRITE_TOOLS, mcp.ATTACH_TOOLS, mcp.TG_SEND_TOOLS]), WORD, 'AI 연결 도구 설명');
});

test("출처 이름은 '오늘 한 일', 저장된 옛 출처 종류 'work'는 계속 읽힌다", () => {
  for (const name of [WRITE_KIND_LABELS.work, ORIGIN_SOURCE_LABEL.work, WEB2_SOURCE_NAME.work]) assert.equal(name, '오늘 한 일');
  assert.equal(READ_AREAS.find(a => a.key === 'diary').desc, '그날 쓴 글(오늘 한 일 포함)·사진 이름');
  assert.ok(WEB2_SOURCE_KINDS.includes('work'));
  assert.deepEqual(web2OpenTarget({kind: 'work', id: 'x'}, {journal_day: '2026-10-06'}), {view: 'journal', day: '2026-10-06'});
});

test("전체 검색: 옛 kind='work' 행만 보던 종류를 묻지도 그리지도 않는다", () => {
  assert.ok(!SEARCH_KINDS.includes('work')); assert.equal(serverKindOf('work'), null);
  assert.ok(!GROUPS.some(g => g.key === 'work'));
  // 서버가 이름 없이 답할 때(옛 서버) 섞여 와도 버린다.
  const mixed = cleanServer({groups: [{kind: 'work', total: 1, items: [{id: 'a', kind: 'work', source: 'note', title: '가상 줄'}]}, {kind: 'note', total: 1, items: [{id: 'b', kind: 'note', source: 'note', title: '가상 노트'}]}]});
  assert.deepEqual([...mixed.keys()], ['note']);
  assert.deepEqual(openTarget({source: 'note', kind: 'note', id: 'b'}), {view: 'basket', note: 'doc', id: 'b'});
});
