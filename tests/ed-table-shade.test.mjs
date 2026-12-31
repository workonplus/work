// 표 칸 음영(요청 5535번): 이름만 저장하고 이상한 값은 버린다 · 모든 테마·밝은·어두운 화면에서 그 위의 글자·글자색·링크가 읽힌다 · 붙여 넣은 표의 칸 색.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CELL_SHADES, TEXT_COLORS, cleanDoc} from '../app/ed-schema.mjs';
import {SHADE_HEX, shadeCss, toHangul} from '../app/ed-text.mjs';
import {shadeLabel} from '../app/ed-table-shade.js';
import {nearestShade, fromSheet} from '../app/ed-sheet-shade.mjs';

const tokens = readFileSync('app/theme-tokens.css', 'utf8'), at = tokens.indexOf('@media (prefers-color-scheme:dark)');
const css = {light: tokens.slice(0, at), dark: tokens.slice(at)};
const all = (mode, name) => [...css[mode].matchAll(new RegExp(`${name}:(#[0-9a-f]{6}|\\d+%)`, 'g'))].map(m => m[1]);
const one = (mode, name) => { const v = all(mode, name)[0] ?? all('light', name)[0]; assert.ok(v, `${mode} ${name}`); return v; };
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const lum = c => { const [r, g, b] = c.map(v => v / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)]; return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); };
const mix = (a, b, p) => a.map((v, i) => v * p + b[i] * (1 - p));
const keepOf = name => name === 'gray3' ? '--ds-shade-keep-mid' : name === 'gray4' || name === 'gray5' ? '--ds-shade-keep-deep' : '--ds-shade-keep';

test('every shade has a name to say, a light and a dark colour, and the light one is what other programs get', () => {
  assert.equal(CELL_SHADES.length, 13);
  assert.equal(new Set(CELL_SHADES.map(shadeLabel)).size, 13);
  assert.deepEqual(Object.keys(SHADE_HEX), CELL_SHADES);
  for (const name of CELL_SHADES) {
    assert.equal(one('light', `--ds-shade-${name}`), SHADE_HEX[name]);
    assert.equal(all('dark', `--ds-shade-${name}`).length, 1, name);
  }
});
test('letters, coloured letters and links on every shade read at 4.5:1 in every theme, light and dark', () => {
  for (const mode of ['light', 'dark']) for (const name of CELL_SHADES) {
    const bg = rgb(one(mode, `--ds-shade-${name}`)), keep = parseInt(one(mode, keepOf(name))) / 100;
    const inks = name === 'gray5' ? [one(mode, '--ds-shade-ink-strong')] : all(mode, '--kptu-ink');
    const colours = [...TEXT_COLORS.filter(([v]) => v !== 'gray').map(([v]) => one(mode, v === 'orange' ? '--ds-shade-orange' : `--ds-project-${v}`)), ...all(mode, '--kptu-muted'), ...all(mode, '--kptu-link')];
    for (const ink of inks) {
      assert.ok(ratio(rgb(ink), bg) >= 4.5, `${mode} ${name} 글자 ${ratio(rgb(ink), bg).toFixed(2)}`);
      for (const c of colours) { const r = ratio(mix(rgb(c), rgb(ink), keep), bg); assert.ok(r >= 4.5, `${mode} ${name} 글자색 ${c}: ${r.toFixed(2)}`); }
    }
  }
});
const cell = attrs => ({type: 'table_cell', attrs: {colspan: 1, rowspan: 1, ...attrs}, content: [{type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text: '값'}]}]});
const doc = (...cells) => ({v: 'ed1', doc: {type: 'doc', content: [{type: 'table', content: [{type: 'table_row', content: cells}]}]}});
test('only a known name is saved; colours, addresses and old tables', () => {
  const back = v => cleanDoc(doc(cell({shade: v}))).doc.content[0].content[0].content[0].attrs.shade;
  for (const name of CELL_SHADES) assert.equal(back(name), name);
  for (const bad of ['', '#ffff00', 'red', 'url(https://a.example/x)', 'yellow;color:red', 3, null, {}, 'constructor', '__proto__']) assert.equal(back(bad), undefined, String(bad));
  assert.deepEqual(cleanDoc(doc(cell({}))), doc(cell({})));
});
test('a copy for 한글 carries the colour (white letters on the darkest grey)', () => {
  assert.equal(shadeCss(undefined), ''); assert.equal(shadeCss('constructor'), '');
  const {html, text} = toHangul(doc(cell({shade: 'yellow'}), cell({shade: 'gray5'}), cell({})));
  assert.equal(html.match(/background-color/g).length, 2);
  assert.ok(html.includes(`background-color:${SHADE_HEX.yellow}`) && html.includes(`background-color:${SHADE_HEX.gray5};color:#ffffff`));
  assert.equal(text, '값\t값\t값');
});
test('pasted cell colours: the nearest name, white is none, only from a spreadsheet or 한글', () => {
  for (const [css, want] of [['#FFFF00', 'yellow'], ['yellow', 'yellow'], ['rgb(217, 234, 211)', 'green'], ['#F4CCCC', 'pink'], ['#FCE5CD', 'apricot'], ['#CFE2F3', 'blue'], ['#D9D9D9', 'gray2'], ['#000000', 'gray5'],
    ['#ffffff', null], ['white', null], ['transparent', null], ['rgba(0,0,0,0)', null], ['', null], [undefined, null], ['url(x)', null]]) assert.equal(nearestShade(css), want, String(css));
  assert.equal(fromSheet('<html xmlns:x="urn:schemas-microsoft-com:office:excel">'), true);
  assert.equal(fromSheet('<google-sheets-html-origin><table>'), true);
  assert.equal(fromSheet('<table><td style="background:#333">'), false);
});
