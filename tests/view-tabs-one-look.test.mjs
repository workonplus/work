import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {cssRules} from './button-six-kinds.mjs';
import {findViewTabs, scanViewTabs, isOneLook} from './view-tabs-one-look.mjs';
// UI-보기탭한모양(S52-17, 2026-11-07 명진 'ㅇ', 시안 docs/design/mockups/bottom-view-tabs.html): 보기 탭은 공용 ⑤ 보기 바꾸기 하나뿐. 재발 방지 시험(App smoke check).
const ui = readFileSync('app/ui-standard.css', 'utf8');
const six = ui.slice(ui.indexOf('/* ===== UI-버튼6가지'));

// 이름에 '보기'가 들었지만 보기 탭이 아니라 목록 거르기 칩(④ 칩)인 줄. 보기 탭이 아니므로 ⑤ 대상이 아니다.
// S52-20: 정리함 칩(inbox-chips·basket-filters)은 한 목록 [처리 전 ▾]로 바뀌어 없어짐 — 지금은 없다.
const FILTERS = {};
// 이름에 '보기'가 없거나 화면 코드가 그때그때 그리는 보기 탭 — 따로 확인한다.
const MORE = [
  ['app/diary.js', /<div class="diary-source ds-seg" role="group" aria-label="하루 기록 선택"><button type="button" class="ds-seg-btn" data-diary-lv-filter="all"[^>]*>전체<\/button><button type="button" class="ds-seg-btn" data-diary-lv-filter="star"/],
  ['app/project-system-v3.js', /class="ps3-archive-tabs ds-seg"[^>]*><button type="button" class="ds-seg-btn" data-ps3-archive-tab="archive">보관<\/button><button type="button" class="ds-seg-btn" data-ps3-archive-tab="trash">/],
  // UI-보기탭드롭다운(11/10): 사진 [사진 ▾]·사업 보고 [목록 ▾]는 보기 탭이 아니라 위 줄 고르기 상자(select)라 ⑤ 탭이 아니다 — 탭으로 다시 그리지 않는다.
  // LIB-위쪽한줄(11/09): 자료실 묶기는 보기 탭이 아니라 위 줄 고르기 상자 [폴더 ▾](select)라 ⑤ 탭이 아니다 — 탭으로 다시 그리지 않는다.
  // NAV-조직사업합침: [조직·사업] 큰 탭 줄은 자리(index.html [data-orgbiz-tabs])에 ⑤ 묶음 클래스를 붙이고 칸은 ds-seg-btn.
  ['app/org-biz-tabs.js', /slot\.classList\.toggle\('orgbiz-tabs', drawn\); slot\.classList\.toggle\('ds-seg', drawn\);/], // NAV-조직사업하위줄: 그릴 탭이 없으면(PC 주간 보고) 줄 모양도 없다
  ['app/org-biz-tabs.js', /<button type="button" class="ds-seg-btn" data-view=/],
];

test('⑤ 보기 바꾸기 한 모양(VIEW-탭거르기통일 1번 각진 묶음 칸): 붙은 네모 칸·얇은 선, 고른 칸만 사람별 바탕색·굵게, 밑줄 없음, 넘치면 옆으로 밀기', () => {
  assert.match(six, /\.ds-seg\{[^}]*gap:0;[^}]*border:0;[^}]*background:transparent;[^}]*overflow-x:auto;/);
  assert.match(six, /\.ds-seg\{[^}]*height:calc\(var\(--ds-compact-height\) \+ var\(--ds-seg-hit\) \* 2\)/, '보이는 높이 32px + 누르는 범위 여백');
  assert.match(six, /\.ds-seg button\.ds-seg-btn\{[^}]*height:var\(--ds-compact-height\);[^}]*border:0;[^}]*border-radius:0;[^}]*background:var\(--kptu-surface\); box-shadow:inset 0 0 0 var\(--ds-line-width\) var\(--ds-line\);[^}]*color:var\(--kptu-muted\);[^}]*font-size:var\(--ds-compact-text\)/);
  assert.match(six, /\.ds-seg > \* \+ \*,\.ds-seg-group > \* \+ \*\{ margin-left:calc\(var\(--ds-line-width\) \* -1\); \}/, '이웃 칸은 선 하나로 겹침');
  assert.match(six, /\.ds-seg > button\.ds-seg-btn:first-child,[^{]*\{ border-top-left-radius:var\(--ds-pick-radius\); border-bottom-left-radius:var\(--ds-pick-radius\); \}/, '묶음 바깥 모서리만');
  // 고른 칸: 누름 단추(aria-pressed)·탭(aria-selected)·라디오(aria-checked) 모두 같은 바탕색(▾ 상자와 같은 --ds-pick-bg).
  assert.match(six, /\.ds-seg button\.ds-seg-btn:is\(\[aria-pressed="true"\],\[aria-selected="true"\],\[aria-checked="true"\]\),\.ds-seg-group:has\(> button\.ds-seg-btn:is\(\[aria-pressed="true"\],\[aria-checked="true"\]\)\) > button\.ds-seg-btn\{ z-index:1; background:var\(--ds-pick-bg\); color:var\(--ds-pick-ink\); \}/);
  assert.match(six, /\.ds-seg button\.ds-seg-btn:is\(\[aria-pressed="true"\],\[aria-selected="true"\],\[aria-checked="true"\]\)\{ font-weight:var\(--ds-weight-strong\); \}/);
  assert.doesNotMatch(six, /\.ds-seg[^{]*::before\{/, '고른 칸 밑줄 없음');
  // ▾ 거르기 상자는 탭과 같은 높이·글자·바탕.
  assert.match(six, /:is\(button,select\)\.ds-pick\{[^}]*height:var\(--ds-compact-height\);[^}]*border:0;[^}]*border-radius:var\(--ds-pick-radius\);[^}]*var\(--ds-pick-bg\);[^}]*color:var\(--ds-pick-ink\);[^}]*font-size:var\(--ds-compact-text\)/);
  const tokens = readFileSync('app/theme-tokens.css', 'utf8');
  for (const t of ['--ds-pick-bg:', '--ds-pick-ink:', '--ds-pick-chev:', '--ds-pick-radius:', '--ds-seg-inset:', '--ds-weight-strong:']) assert.ok(tokens.includes(t), t);
  for (const t of ['--ds-seg-track:', '--ds-seg-on:']) assert.ok(!tokens.includes(t), `${t} 옛 알약 토큰은 지움`);
});

test('검사기: role=group·tablist + aria-label에 "보기"인 묶음과 role=tab 버튼을 찾는다', () => {
  const ok = findViewTabs('x.js', '<div class="a ds-seg" role="group" aria-label="노트 보기"><button class="ds-seg-btn">가</button><button class="ds-seg-btn">나</button></div>');
  assert.equal(ok.length, 1); assert.ok(isOneLook(ok[0]));
  const bad = findViewTabs('x.js', '<span class="b" role="group" aria-label="사진 보기"><button class="x">가</button></span><div role="group" aria-label="등록 종류"></div><button role="tab" class="t">다</button>');
  assert.deepEqual(bad.map(t => [t.key, isOneLook(t)]), [['b', false], ['role=tab t', false]]);
  const half = findViewTabs('x.js', '<div class="c ds-seg" role="tablist" aria-label="News 보기"><button class="ds-seg-btn">가</button><button>나</button></div>');
  assert.equal(isOneLook(half[0]), false, '칸 하나라도 공용 칸이 아니면 실패');
});

test('재발 방지: 화면의 보기 탭은 공용 ⑤ 부품만(일정·노트·홈·사진·자료실·담당조직·사업 보고·News·일기·텔레그램·사업영역 보관)', () => {
  const tabs = scanViewTabs(), keyOf = t => `${t.file} ${t.key}`;
  const odd = tabs.filter(t => !isOneLook(t) && !FILTERS[keyOf(t)]).map(keyOf);
  assert.deepEqual(odd, [], '보기 탭은 class="… ds-seg" 묶음 + class="ds-seg-btn" 칸으로 만드세요(docs/design-decisions.md UI-버튼기준 · UI-보기탭한모양).');
  for (const k of Object.keys(FILTERS)) assert.ok(tabs.some(t => keyOf(t) === k), `${k}가 없어졌으면 FILTERS에서 지우세요`);
  for (const k of ['app/index.html schedule-switch', 'app/index.html calendar-view-switch', 'app/basket-notes.js nv-switch', // NAV-조직사업합침: 홈 journal-mode-switch는 없앴다 → [조직·사업] 큰 탭(org-biz-tabs.js, 아래 MORE)
    'app/diary.js diary-source', 'app/org-team-seg.mjs so-team-tabs', 'app/telegram-feed.js feed-vsw'])  // RTB2: 읽을 거리 os-tabs는 없앴다(아래 막대 read-bar.js)
    assert.ok(tabs.some(t => keyOf(t) === k && isOneLook(t)), `${k}는 공용 ⑤`);
  for (const [f, re] of MORE) assert.match(readFileSync(f, 'utf8'), re, f);
  assert.doesNotMatch(readFileSync('app/library-upload.js', 'utf8'), /renderFilterChips\(host,\{label:'묶기'/);
  assert.match(readFileSync('app/index.html', 'utf8'), /<select id="libraryGroupBy" class="lu-top-select" aria-label="묶기"/);
  // UI-보기탭드롭다운(11/10): 사진·사업 보고 보기는 고르기 상자 하나. 탭 칸 줄은 지웠다(숨김 아님).
  const photos = readFileSync('app/photos.js', 'utf8'), team = readFileSync('app/team.js', 'utf8'), html = readFileSync('app/index.html', 'utf8');
  assert.match(photos, /<select class="photos-view-select" data-photos-view aria-label="사진 보기"/);
  assert.doesNotMatch(photos, /photos-chips|class="ds-seg-btn" data-photos-tab/);
  // FILTER-전체글자(2026-11-29): 보기 상자 앞에는 이름 칸 '보기'(창 안 줄 = 이름 + 값).
  assert.match(html, /<span id="reportPeriodPick" class="report-period-host"><\/span><span class="report-filter-name" data-filter-name="view" aria-hidden="true">보기<\/span><select id="reportViewSelect" class="report-top-select" aria-label="보기"/);
  assert.doesNotMatch(html, /reportViewFilter/);
  assert.doesNotMatch(team, /renderFilterChips\(host,\{label:'보기'/);
  // 그때그때 그리는 보기 줄(seg:true)은 공용 renderFilterChips가 ⑤ 클래스를 붙인다.
  const chips = readFileSync('app/filter-chips.js', 'utf8');
  assert.match(chips, /if\(seg\)host\.classList\.add\('ds-seg'\)/);
  assert.match(chips, /button\.className=seg\?'ds-seg-btn':'ds-chip'/);
});

test('재발 방지: 화면 CSS는 보기 탭 모양(테두리·바탕·글자·높이)을 따로 정하지 않는다 — 자리만', () => {
  const names = ['ds-seg', 'ds-seg-btn', 'ds-seg-group', 'ps3-archive-tabs', 'libraryGroupBy', ...new Set(scanViewTabs().filter(isOneLook).flatMap(t => [t.key, ...t.classes]))];
  const hit = new RegExp(`[.#](${names.map(n => n.replace(/[-]/g, '\\-')).join('|')})(?![\\w-])`);
  const LOOK = /^(border(-[a-z-]+)?|outline|background(-color|-image)?|box-shadow|color|font-weight|font-size|height|min-height|line-height|padding(-[a-z-]+)?)$/;
  // 바탕 위아래 투명 여백(누르는 범위)만큼 바깥 여백을 빼 두었으므로, 위·아래 바깥 여백을 바꾸려면 --ds-seg-hit를 빼고 쓴다(줄 높이가 늘지 않게).
  const MARGIN = /^(margin|margin-top|margin-bottom|margin-block)$/;
  // 폰 아래 전환 줄(일정·노트·조직 보고 UI-보기줄자리)은 자리 규칙이 알약 밖 줄 바탕(아래 탭과 같은 색)만 칠한다.
  const DOCK = '#appView :is(.schedule-switch,.orgbiz-tabs,.rd-bar,.menu-sub-tabs-dock):not([hidden])'; // V93-FT1: [파일] 하위 탭 줄 · RTB2: [읽기] 아래 막대(read-bar.js)
  // :not(…) 안에 이름이 있으면(공용 칸을 빼는 넓은 규칙) 그 규칙은 보기 탭을 잡지 않는다.
  const dropNot = sel => { let out = '', i = 0; while (i < sel.length) { if (sel.startsWith(':not(', i)) { let d = 0; for (; i < sel.length; i++) { if (sel[i] === '(') d++; else if (sel[i] === ')' && --d === 0) { i++; break; } } } else out += sel[i++]; } return out; };
  // 위·아래가 0인 margin(떠 있는 자리 규칙의 margin:0 / margin:0 auto / margin:0 X 0 Y)은 여백 계산과 상관없다.
  const zeroBlock = (prop, v) => { if (prop !== 'margin') return false; const t = v.replace(/calc\([^;]*?\)\)?/g, 'C').trim().split(/\s+/); return t[0] === '0' && (t.length < 3 || t[2] === '0'); };
  const bad = [];
  for (const f of readdirSync('app').filter(n => n.endsWith('.css'))) {
    let css = readFileSync(`app/${f}`, 'utf8');
    if (f === 'ui-standard.css') css = css.slice(0, css.indexOf('/* ===== UI-버튼6가지'));
    for (const [sel, body] of cssRules(css)) {
      // 끌어 옮기기 자리 표시(.re-drop-*)·안쪽 그림(svg)·탭 안 숫자(.wd-tab-n 등)는 탭 모양이 아니다.
      if (!hit.test(dropNot(sel)) || /\ssvg$|\.re-(drop|dragging)/.test(sel)) continue;
      for (const d of body.split(';')) {
        const m = d.match(/^\s*([a-z-]+)\s*:\s*([\s\S]*)$/);
        if (!m) continue;
        if (MARGIN.test(m[1]) && !/--ds-seg-hit/.test(m[2]) && !zeroBlock(m[1], m[2])) { bad.push(`${f}: ${sel.slice(0, 90)} { ${m[1]} }`); continue; }
        if (!LOOK.test(m[1])) continue;
        if (sel === DOCK && /^(background|box-shadow)$/.test(m[1])) continue;
        bad.push(`${f}: ${sel.slice(0, 90)} { ${m[1]} }`);
      }
    }
  }
  assert.deepEqual(bad, [], '보기 탭 모양은 app/ui-standard.css "UI-버튼6가지" ⑤ 한 곳. 화면 CSS는 자리(여백·순서·위치)만.');
});

// SEG-칸채움(2026-12-25 사용자 지적, 이슈 #5215): 이름에 '보기'가 없는 칸 묶음(준비 › 점검 [안 함|하는 중|됨])은 위 검사에 잡히지 않아,
// 화면 CSS가 높이·테두리를 따로 정해 고른 바탕이 테두리 상자를 못 채웠다. 그래서 ⑤ 부품을 쓰는 모든 묶음·칸의 다른 클래스를 함께 본다.
test('재발 방지: ⑤ 부품(.ds-seg)을 쓰는 모든 묶음은 화면 CSS가 높이·테두리·바탕·안쪽 여백을 다시 정하지 않는다', () => {
  const names = new Set();
  for (const f of readdirSync('app').filter(n => /\.(m?js|html)$/.test(n)))
    for (const m of readFileSync(`app/${f}`, 'utf8').matchAll(/\bclass(?:Name)?\s*=\s*(["'`])((?:(?!\1)[^<>])*?\bds-seg(?:-btn)?\b(?:(?!\1)[^<>])*)\1/g))
      for (const c of m[2].replace(/\$\{[^}]*\}\S*/g, ' ').split(/\s+/)) if (/^[a-z][\w-]+$/i.test(c) && !/^(ds-seg|hidden$|is-)/.test(c)) names.add(c);
  assert.ok(names.has('orgbiz-tabs') || names.has('schedule-switch'), '묶음 이름을 찾는다');
  // :not(…) 안의 이름은 공용 칸을 빼는 규칙이라 보지 않는다. 자리 규칙(폰 아래 줄 바탕)과 탭 안 숫자·그림은 위 시험과 같은 예외.
  const strip = sel => sel.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '');
  const LOOK = /^(border(-(width|style|top|bottom|left|right))?|background(-color)?|height|min-height|padding(-(top|bottom|block))?|box-shadow)$/;
  const DOCK = /:is\(\.schedule-switch,\.orgbiz-tabs,\.rd-bar,\.menu-sub-tabs-dock\)/;
  const one = [...names].map(n => n.replace(/-/g, '\\-')).join('|'), hit = new RegExp(`\\.(${one})(?![\\w-])(?:\\[[^\\]]*\\])*(\\s*>\\s*(\\*|button[^\\s]*)|\\s+button[^\\s]*)?$`);
  const bad = [];
  for (const f of readdirSync('app').filter(n => n.endsWith('.css'))) {
    let css = readFileSync(`app/${f}`, 'utf8');
    if (f === 'ui-standard.css') css = css.slice(0, css.indexOf('/* ===== UI-버튼6가지'));
    for (const [sel, body] of cssRules(css)) {
      if (DOCK.test(sel) || !strip(sel).split(',').some(s => hit.test(s.trim()))) continue;
      for (const d of body.split(';')) { const p = d.split(':')[0].trim(); if (LOOK.test(p)) bad.push(`${f}: ${sel.slice(0, 90)} { ${p} }`); }
    }
  }
  assert.deepEqual(bad, [], '칸 묶음 모양은 app/ui-standard.css ⑤ 한 곳(작은 판 .ds-seg-sm · 작은 글자 .ds-seg-meta · 뜻 색 data-seg-tone). 화면 CSS는 자리만.');
});
