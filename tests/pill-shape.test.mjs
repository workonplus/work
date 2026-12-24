import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
// PILL-A(요청 #4390 묶음 A, 2026-12-14 사용자 결정 '칩모양 가'): 둥근 알약 칩은 앱에 다시 생기지 않는다.
// 칩(고르기 칩·작은 동작 단추)은 선·바탕 없는 글자, ▾ 거르기는 공용 ▾ 상자(.ds-pick). 결정: docs/design-decisions.md 'PILL-A', 시안 docs/design/approved/pill-redesign.md.
const APP = new URL('../app/', import.meta.url);
const read = f => readFileSync(new URL(f, APP), 'utf8');
const strip = css => css.replace(/\/\*[\s\S]*?\*\//g, '');
const PILL_VALUE = /\b9{3,}px\b|--kptu-radius-pill|--ds-mark-radius|--ds-grip-radius|--ds-scrollbar-radius/;

// 앱 CSS 규칙마다 (파일, 선택자, border-radius 값)
export function pillRules(files = readdirSync(APP).filter(f => f.endsWith('.css'))) {
  const out = [];
  for (const file of files) {
    const css = strip(read(file)), re = /([^{}]+)\{([^{}]*)\}/g;
    let m;
    while ((m = re.exec(css))) {
      const selector = m[1].trim().replace(/\s+/g, ' ');
      for (const d of m[2].matchAll(/border-radius\s*:\s*([^;}]*)/g)) if (PILL_VALUE.test(d[1])) out.push({file, selector, value: d[1].trim()});
    }
  }
  return out;
}

test('칩 모서리 토큰은 알약이 아니다(누를 때 연한 바탕에만 보이는 작은 모서리)', () => {
  const tokens = read('theme-tokens.css');
  const v = tokens.match(/--ds-chip-radius:\s*([^;]+);/)?.[1];
  assert.ok(v, '--ds-chip-radius 토큰이 있다');
  assert.doesNotMatch(v, PILL_VALUE, '칩 모서리에 알약 값(999px 등)을 쓰지 않는다');
  const px = Number(v.match(/^(\d+(?:\.\d+)?)px$/)?.[1]);
  assert.ok(px > 0 && px <= 6, `칩 모서리는 6px 이하(지금 ${v})`);
  for (const t of ['--ds-chip-mark-h', '--ds-chip-mark-gap']) assert.match(tokens, new RegExp(`${t}:\\s*\\d+px;`), `${t} 토큰`);
});

test('공용 칩(button.ds-chip)은 (가) 모양: 선·바탕 없음, 고른 것은 진한 굵은 글자 + 아래 짧은 줄, 누를 때 연한 바탕', () => {
  const ui = strip(read('ui-standard.css'));
  const base = ui.match(/(?:^|\n)button\.ds-chip\{([^}]*)\}/)?.[1] || '';
  assert.match(base, /border:0;/);
  assert.match(base, /border-radius:var\(--ds-chip-radius\);/);
  assert.match(base, /background:transparent;/);
  assert.match(base, /color:var\(--kptu-muted\);/, '안 고른 칩은 흐린 글자');
  assert.match(ui, /button\.ds-chip:is\(\[aria-pressed="true"\],\[aria-checked="true"\]\),button\.ds-chip\.ds-chip-toggle\[aria-expanded="true"\]\{[^}]*color:var\(--kptu-ink\);[^}]*font-weight:var\(--ds-weight-strong\);/);
  assert.match(ui, /button\.ds-chip:is\(\[aria-pressed="true"\],\[aria-checked="true"\]\)::before,button\.ds-chip\.ds-chip-toggle\[aria-expanded="true"\]::before\{[^}]*bottom:var\(--ds-chip-mark-gap\);[^}]*height:var\(--ds-chip-mark-h\);[^}]*background:var\(--ds-select-line\);/);
  assert.match(ui, /button\.ds-chip:active:not\(:disabled\)\{ background:var\(--kptu-primary-soft\); \}/);
  // 누르는 범위 44px는 그대로
  assert.match(ui, /:is\(button\.ds-chip,\.ds-seg button\.ds-seg-btn\)::after\{[^}]*height:var\(--kptu-touch-target,44px\)/);
  // 칩 줄(자료실·사업 보고·바구니·할 일 [오늘][내일])도 같은 모양
  assert.match(ui, /\.filter-chips button:not\(\.icon-btn\)\{[^}]*color:var\(--kptu-muted\); background:transparent; border:0; border-radius:var\(--ds-chip-radius\);/);
});

test('따로 그린 칩·작은 단추는 공용 칩으로 옮겼고, 화면 CSS가 모양(선·바탕·모서리)을 다시 쓰지 않는다', () => {
  const marks = [
    ['telegram-feed.js', /class="ds-chip feed-chip\$\{cls\}"/], ['call-feed.js', /class="ds-chip feed-chip" data-cf-box/],
    ['outside-search.js', /class="ds-chip os-chip"/], ['folder-dest-sheet.mjs', /class="ds-chip fx-dest-chip/],
    ['business-area-fields.js', /className:'ds-chip biz-area-chip'/], ['team.js', /class="ds-chip area-untagged-btn"/],
    ['note-boards.js', /class="ds-chip nbb-new"/], ['markdown-render.mjs', /class="ds-chip ds-chip-toggle md-image-chip"/],
    ['org-key-people.js', /class="ds-chip okp-chip"/], ['report-views.js', /class="ds-chip rv-nav"/],
    ['area-org-picker.js', /class="ds-chip home-choice-chip"/], ['update-places.js', /class="ds-chip home-choice-chip"/],
    ['filter-chips.js', /button\.className=seg\?'ds-seg-btn':'ds-chip'/],
  ];
  for (const [f, re] of marks) assert.match(read(f), re, `${f}: 공용 칩 클래스`);
  const css = readdirSync(APP).filter(f => f.endsWith('.css') && f !== 'ui-standard.css').map(f => [f, strip(read(f))]);
  const moved = ['feed-chip', 'os-chip', 'fx-dest-chip', 'biz-area-chip', 'area-untagged-btn', 'ntf-item', 'nbb-new', 'md-image-chip', 'okp-chip', 'rv-nav', 'home-choice-chip', 'quick-pill-button'];
  const SHAPE = /(?:^|;)\s*(border(?:-(?:color|style|width))?|border-radius|background(?:-color)?)\s*:/;
  const hits = [];
  for (const [f, text] of css) for (const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const sel = m[1];
    for (const c of moved) if (new RegExp(`\\.${c}(?![\\w-])`).test(sel) && SHAPE.test(m[2])) hits.push(`${f}: ${sel.trim()}`);
  }
  assert.deepEqual(hits, [], '옮긴 칩의 모양은 공용 규칙만 정한다(화면 CSS는 자리·폭만)');
});

test('▾ 거르기 칩은 공용 ▾ 상자(.ds-pick)로', () => {
  assert.match(read('basket-notes.js'), /class="ds-pick\$\{fid \? ' is-set' : ''\} nl-folder-chip"/);
  assert.match(read('basket-notes.js'), /class="ds-pick is-set nl-filter-chip"/);
  assert.match(read('files.js'), /class="ds-pick\$\{f\[d\] !== 'all' \? ' is-set' : ''\}" data-fx-fdim=/);
  assert.match(read('files.css'), /\.fx-sort \{[^}]*border:0; border-radius:var\(--ds-pick-radius\); [^}]*appearance:none; background:var\(--ds-pick-chev\)[^;}]*,var\(--ds-pick-bg\);/);
  assert.match(read('record-day-edit.js'), /class="ds-pick rde-chip"/);
  assert.match(strip(read('meeting-ui.css')), /\.due-chip\{[^}]*border:0;border-radius:var\(--kptu-radius-sm\);background:var\(--ds-pick-bg\);/);
});

test('재발 방지: 알약 모서리(999px·--kptu-radius-pill 등)는 정해 둔 곳(장식·다음 묶음 몫) 밖에서 다시 생기지 않는다', () => {
  const {allow} = JSON.parse(readFileSync(new URL('./pill-shape-allow.json', import.meta.url), 'utf8'));
  const key = r => `${r.file} | ${r.selector}`;
  const known = new Set(allow.map(key));
  const now = pillRules();
  const fresh = now.filter(r => !known.has(key(r))).map(r => `${key(r)} → ${r.value}`);
  const gone = allow.filter(a => !now.some(r => key(r) === key(a))).map(key);
  if (gone.length) console.info('PILL-A: 알약 모서리가 사라진 곳 — tests/pill-shape-allow.json에서 지워 주세요:\n' + gone.join('\n'));
  assert.deepEqual(fresh, [], '새 알약 모서리 — 칩은 공용 button.ds-chip, ▾ 거르기는 .ds-pick, 꼬리표·숫자 배지는 --ds-tag-radius(3px), 스위치·아래 탭은 다음 묶음 부품을 쓰세요(docs/design/pill-audit.md)');
  // 남은 몫은 장식·④⑤⑥⑦뿐이다(①②③ 칩·▾·작은 단추는 0)
  assert.deepEqual([...new Set(allow.map(a => a.role))].sort(), ['deco', 'switch']);
});

test('꼬리표·숫자 배지는 3px 모서리 토큰 하나, 폰 아래 탭 고른 칸은 위쪽 짧은 줄(둥근 바탕 없음)', () => {
  const tokens = read('theme-tokens.css');
  const px = Number(tokens.match(/--ds-tag-radius:\s*(\d+)px;/)?.[1]);
  assert.ok(px > 0 && px <= 4, '--ds-tag-radius는 4px 이하');
  assert.match(tokens, /--ds-mark-radius:var\(--ds-tag-radius\);/);
  assert.match(read('base-ui.css'), /--kptu-radius-tag:var\(--ds-tag-radius\);/, '앱 CSS는 --kptu-radius-tag로 부른다');
  const ui = strip(read('ui-standard.css'));
  assert.match(ui, /\.mobile-tabs button\[aria-current="page"\]::before\{[^}]*height:var\(--ds-chip-mark-h\);[^}]*background:var\(--ds-select-line\);/);
  assert.doesNotMatch(ui, /\.mobile-tabs button\[aria-current="page"\] svg\{[^}]*background/);
});

test('검사기: 알약 모서리를 찾는다', () => {
  assert.ok(PILL_VALUE.test('999px') && PILL_VALUE.test('var(--kptu-radius-pill,999px)') && !PILL_VALUE.test('var(--ds-chip-radius)') && !PILL_VALUE.test('4px'));
});
