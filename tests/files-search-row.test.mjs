import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// S62-40 UI-파일검색줄(시안 #2691 B안) → S69-38 FILES-보기두칸 → FILES-머리한줄(2026-11-29 사용자 결정 "한줄화 제안" → "ㄱ"):
// [파일] 맨 위 줄의 보기 바꾸기는 단추 하나 — 지금 보기의 그림 하나만 보이고 누르면 다른 보기(읽기 이름 '보기: 한 칸'/'보기: 두 칸'). 그리는 곳 하나.
// 배치(폰에서 [파일] 탭 줄과 같은 줄)는 화면 시험 tests/app-e2e/files-head-one-line.spec.mjs·files-search-row.spec.mjs가 본다.
const js = readFileSync(new URL('../app/files.js', import.meta.url), 'utf8');
const css = readFileSync(new URL('../app/files.css', import.meta.url), 'utf8');

test('보기 단추는 하나 · 지금 보기 그림만 · 누르면 다른 보기 · 옛 붙은 [한 칸 | 두 칸] 없음', () => {
  const tmpl = js.match(/const viewButtonHtml = on => `[^`]*`/)?.[0] || '';
  assert.match(tmpl, /class="icon-btn fx-view-tog" data-fx-view="\$\{on \? 'two' : 'one'\}"/);
  assert.match(tmpl, /aria-label="보기: \$\{on \? '두 칸' : '한 칸'\}"/);
  assert.match(tmpl, /\$\{ONE_SVG\}\$\{TWO_SVG\}/);
  // V93-FT1: 폰·폴드에서 앱 머리 줄로 옮겨져도 같은 처리 — 누름은 단추 자신이 받는다(칸 click 처리에는 없음, 두 번 처리 안 함).
  assert.match(js, /if \(b === viewBtn\) \{ setTwo\(!two\(\)\);/);
  assert.match(js, /viewBtn\?\.addEventListener\('click', headPress\);/);
  assert.doesNotMatch(js, /b\.matches\('\[data-fx-view\]'\)/);
  assert.match(css, /\.fx-view-tog\[data-fx-view="one"\] \.fx-two-ic, \.fx-view-tog\[data-fx-view="two"\] \.fx-one-ic \{ display:none; \}/);
  assert.doesNotMatch(js, /data-fx-view-seg|data-fx-one|fx-seg-t/);
  assert.doesNotMatch(css, /\.fx-view-seg|\.fx-seg-t/);
});

// S70-57(사용자 11/26 "검색창은 하나로만"): 화면 안 찾기 칸(.fx-search)은 없앴다 — 찾기는 맨 위 칸 '드라이브에서 찾기'(V93-FT1 보강 전 '파일에서 찾기', screen-find.js에 지금 칸의 setQuery를 넘긴다).
test('화면 안 찾기 칸 없음 · 맨 위 칸 \'드라이브에서 찾기\' = 지금 칸 setQuery', () => {
  assert.doesNotMatch(js, /data-fx-search|class="fx-search"/);
  assert.doesNotMatch(css, /\.fx-search\b/);
  assert.match(js, /registerScreenFind\('files', \{label: '드라이브에서 찾기'/);
  assert.match(js, /apply: raw => setQuery\(P\(\), raw\)/);
});

test('폰 맨 위 줄: 탭 줄 자리(data-sub-tabs-slot) · 출처·보기 단추는 같은 줄 오른쪽', () => {
  assert.match(js, /<div class="fx-top" data-sub-tabs-slot>/); // V93-FT1: 탭은 하단바 위라 이 줄을 두 줄로 나눌 일이 없다(옛 data-sub-tabs-can-wrap 없음)
  assert.match(js, /data-fx-srcs data-sub-tabs-line/);
  assert.match(css, /\.fx-srcs \{ order:2; margin-left:auto; \}/);
  assert.match(css, /\.fx-view-tog \{ order:2; \}/);
});
