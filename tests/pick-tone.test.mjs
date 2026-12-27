// VIEW-탭거르기통일(2026-11-28 사용자 결정): 탭의 고른 칸·거르기 ▾ 상자 바탕색 — 이름·색·글자 대비가 화면 표·CSS·DB 검사에서 같다.
// THEME-흙빛·탭색(2026-11-30 사용자 결정): 열네 가지(카키·모카·국방색 더함, 연보라·라벤더·하늘·민트 뺌). 고르는 곳은 화면 색 창 아래 '버튼·탭 색'.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PICK_TONES, PICK_TONE_IDS, PICK_TONE_DEFAULT, keepPickTone, toneAttr, inkFor, contrast, INK_DARK, INK_LIGHT} from '../app/pick-tone-model.mjs';

const css = readFileSync('app/theme-tokens.css', 'utf8');
const sql = readFileSync('supabase/migrations/20261128230000_profile_view_prefs_pick_tone.sql', 'utf8');
const RETIRED = ['lilac', 'lavender', 'sky', 'mint'];
const topbar = readFileSync('app/topbar-actions.js', 'utf8'), indexHtml = readFileSync('app/index.html', 'utf8'), profile = readFileSync('app/profile-settings.js', 'utf8');
const dark = css.slice(css.lastIndexOf('@media (prefers-color-scheme:dark){'));
const light = css.slice(css.indexOf('/* VIEW-탭거르기통일'), css.lastIndexOf('@media (prefers-color-scheme:dark){'));
const rule = (text, id) => new RegExp(`:root\\[data-pick-tone="${id}"\\]\\{([^}]*)\\}`).exec(text)?.[1] || '';
const val = (body, name) => new RegExp(`${name}:(#[0-9a-f]{6})`).exec(body)?.[1];

test('열네 가지(흙빛 카키·모카·국방색 포함), 기본은 차분한 회색, 모르는 이름·뺀 이름은 기본으로', () => {
  assert.equal(PICK_TONES.length, 14);
  assert.equal(PICK_TONE_DEFAULT, 'gray');
  assert.equal(PICK_TONES[0].id, 'gray');
  assert.equal(new Set(PICK_TONE_IDS).size, 14);
  for (const id of ['beige', 'khaki', 'mocha', 'army', 'sage', 'olive']) assert.ok(PICK_TONE_IDS.includes(id), id);
  for (const v of [undefined, null, '', 'red', 'Navy', ...RETIRED]) assert.equal(keepPickTone(v), 'gray', String(v));
  assert.equal(toneAttr('gray'), null, '기본은 html 속성 없음');
  assert.equal(toneAttr('navy'), 'navy');
});

test('DB 검사(20261130130000)가 화면 표의 이름을 모두 받고, 그 밖에는 옛 저장값용 뺀 이름만 더 받는다', () => {
  const names = [...sql.match(/view_prefs ->> 'pick_tone' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  for (const id of RETIRED) assert.ok(names.includes(id), '앞 판이 받던 이름 ' + id);
  const next = readFileSync('supabase/migrations/20261130130000_profile_view_prefs_theme_earthy.sql', 'utf8');
  const now = [...next.match(/view_prefs ->> 'pick_tone' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(m => m[1]);
  assert.deepEqual(now.filter(id => !RETIRED.includes(id)).sort(), [...PICK_TONE_IDS].sort());
  for (const id of names) assert.ok(now.includes(id), '옛 이름도 계속 받음 ' + id);
});
test('뺀 이름의 CSS 블록은 없다(숨김 아님)', () => {
  for (const id of RETIRED) assert.doesNotMatch(css, new RegExp(`data-pick-tone="${id}"`), id);
});
test('고르는 곳은 화면 색 창 아래 한 곳, 내 프로필에는 그 장이 없다', () => {
  assert.match(indexHtml, /id="themeModal"[\s\S]*<section class="theme-tone" aria-labelledby="themeToneTitle"><h3 id="themeToneTitle">버튼·탭 색<\/h3><div data-pick-tone-host><\/div><\/section>/);
  assert.match(topbar, /import \{mountPickToneSettings\} from '\.\/pick-tone\.js'/);
  assert.match(topbar, /querySelector\('\[data-pick-tone-host\]'\)/);
  assert.doesNotMatch(profile, /psPickTonePanel|loadPickTone|탭·거르기 바탕색'/);
  assert.doesNotMatch(readFileSync('app/app-router.js', 'utf8'), /'tone'/);
});

test('밝은 화면: CSS 색 = 표 색, 글자 색은 바탕 밝기로 정한 쪽이고 대비 4.5:1 이상', () => {
  for (const t of PICK_TONES) {
    const body = rule(light, t.id);
    assert.equal(val(body, '--ds-pick-bg'), t.hex, t.id);
    const ink = val(body, '--ds-pick-ink');
    assert.equal(ink, inkFor(t.hex), t.id);
    assert.ok(contrast(t.hex, ink) >= 4.5, `${t.id} ${contrast(t.hex, ink)}`);
    assert.match(body, ink === INK_DARK ? /--ds-pick-chev:var\(--ds-pick-chev-dark\)/ : /--ds-pick-chev:var\(--ds-pick-chev-light\)/, t.id);
  }
  assert.ok(PICK_TONES.some(t => inkFor(t.hex) === INK_LIGHT), '진한 바탕은 밝은 글자');
  assert.match(light, /:root\{\s*--ds-pick-bg:#e6e4df;--ds-pick-ink:#2a2a23;/, '속성 없을 때 기본 회색');
});

test('어두운 화면: 같은 계열 어두운 바탕 + 밝은 글자, 대비 4.5:1 이상, 화면 색과 상관없이 같은 토큰', () => {
  const ink = /:root\{--ds-pick-bg:(#[0-9a-f]{6});--ds-pick-ink:(#[0-9a-f]{6})/.exec(dark);
  assert.ok(ink && contrast(ink[1], ink[2]) >= 4.5);
  for (const t of PICK_TONES) {
    const body = rule(dark, t.id), bg = val(body, '--ds-pick-bg'), fg = val(body, '--ds-pick-ink');
    assert.ok(bg && fg, t.id);
    assert.ok(contrast(bg, fg) >= 4.5, `${t.id} ${contrast(bg, fg)}`);
  }
  // 테마(data-theme) 규칙은 --ds-pick-*를 건드리지 않는다(바탕색은 사람별 설정 하나만 정함).
  for (const m of css.matchAll(/\[data-theme="[a-z]+"\]\{([^}]*)\}/g)) assert.doesNotMatch(m[1], /--ds-pick-/);
});

test('화면 CSS는 바탕색을 정하지 않는다: --ds-pick-bg·--ds-pick-ink 값은 theme-tokens.css 한 곳', () => {
  for (const f of ['app/ui-standard.css', 'app/outside-statements.css', 'app/profile-settings.css', 'app/basket.css']) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /--ds-pick-(bg|ink):/, f);
  }
});

test('고른 칸 바탕(--ds-pick-bg)을 쓰는 규칙은 글자도 짝 색(--ds-pick-ink)을 쓴다 — 짙은 색을 골라도 글자가 보이게', async () => {
  const {readdirSync, readFileSync} = await import('node:fs');
  const dir = new URL('../app/', import.meta.url), bad = []; let seen = 0;
  for (const name of readdirSync(dir).filter(n => n.endsWith('.css') && n !== 'theme-tokens.css')) {
    const css = readFileSync(new URL(name, dir), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/background(?:-color)?:[^;]*var\(--ds-pick-bg\)/.test(body)) continue;
      seen++; if (!/(?:^|;)\s*color:\s*var\(--ds-pick-ink\)/.test(body)) bad.push(`${name} ${selector.trim()}`);
    }
  }
  assert.ok(seen >= 5, `규칙을 찾지 못함(${seen})`);
  assert.deepEqual(bad, []);
});
