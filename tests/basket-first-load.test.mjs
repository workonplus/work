// STAB113c: 잊지 말기(정리함) 첫 열기 무게. basket.js가 노트 쪽(basket-notes.js — 노트 폴더·보드·읽기·밑줄·공유 등)을 정적 import하면
// 업데이트 바로 열기(?view=basket&note=)도 그 사슬(app 파일 약 140개)을 다 받고 실행한 뒤에야 그려져, 바쁜 CI에서 5초를 넘겼다.
// 노트 쪽은 basket.js의 loadNotes 한 곳에서 import()로 붙이고, 정적 사슬에는 들지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {posix} from 'node:path';

const read = file => readFileSync(new URL('../app/' + file, import.meta.url), 'utf8');
const staticImports = file => existsSync(new URL('../app/' + file, import.meta.url))
  ? [...read(file).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^\s*(?:import|export)\s+(?:[^'"()]*?\s+from\s+)?['"](\.\.?\/[^'"]+)['"]/gm)].map(m => posix.normalize(posix.join(posix.dirname(file), m[1].split(/[?#]/)[0])))
  : [];
function closure(file, seen = new Set()) {
  for (const dep of staticImports(file)) if (!seen.has(dep)) { seen.add(dep); closure(dep, seen); }
  return seen;
}
const basket = read('basket.js');
const chain = closure('basket.js');

test('잊지 말기 첫 사슬에 노트 쪽 묶음이 없다', () => {
  for (const heavy of ['basket-notes.js', 'note-board.js', 'note-boards.js', 'note-news-marks.js', 'note-trash.js'])
    assert.ok(!chain.has(heavy), heavy + '이 basket.js 정적 사슬에 들었다 — 노트 쪽은 loadNotes에서 import()로');
  // 노트 쪽을 빼면 약 160개(지금 202개). 무거운 묶음이 다시 붙으면(예전 약 300개) 여기서 막는다.
  // 205: 첫 읽기가 쓰는 작은 공용 부품 둘(quick-act.js·quick-act-core.mjs — 목록 읽기가 뒤에서 가는 저장을 기다리는 freshRead)이 들어 200 → 202가 됐다.
  // 노트 쪽을 빼면 약 200개(처음 약 160개, 2026-12-24 바탕 199개 + 기능·AI 판정 두 작은 파일 full-app.mjs·ai-on.mjs = 201개).
  // 무거운 묶음이 다시 붙으면(예전 약 300개) 여기서 막는다. 판정 두 파일은 첫 그림이 읽어야 해서 정적으로 둔다.
  assert.ok(chain.size <= 205, `basket.js 정적 사슬 ${chain.size}개 — 첫 그림에 꼭 필요한 것만 정적으로`);
});

test('노트 쪽은 loadNotes 한 곳에서만 불러와 붙인다', () => {
  assert.equal([...basket.matchAll(/import\('\.\/basket-notes\.js'\)/g)].length, 1);
  assert.equal([...basket.matchAll(/mountNotes\(/g)].length, 1);
  assert.match(basket, /function loadNotes\(\{read=false\}=\{\}\)\{[\s\S]{0,200}?\n  notesLoading\|\|=import\('\.\/basket-notes\.js'\)/);
  // 노트 쪽으로 들어오는 첫 열기는 모듈이 끝나기 전에 붙인다(처음부터 노트 쪽으로 한 번에 그림).
  assert.match(basket, /if\(notesFirst\)await loadNotes\(\{read:true\}\)/);
  // 붙이기 전에 노트 쪽으로 바꾸면 붙인 뒤 한 번에 바꾼다(목록이 먼저 보였다 바뀌지 않게).
  assert.match(basket, /if\(next==='note'&&!notesPart\)\{/);
});

test('맨 위 기억할 것 칸은 첫 읽기에 노트 쪽 사슬을 기다리지 않는다', () => {
  // 칸 줄을 읽으려고 family-note-send.js(노트 폴더·나무 사슬)를 import()하면, 노트 쪽을 첫 사슬에서 뺀 뒤로 줄이 목록보다 늦게 채워져 목록이 밀린다.
  const remind = read('family-remind.js');
  assert.ok(chain.has('family-remind.js'));
  assert.match(remind, /export async function readRemindNote\(rt, kind = 'family'\)/);
  assert.match(remind, /async function refresh\(\) \{[\s\S]*?try \{ row = await readRemindNote\(rt, spec\.kind\); \}/);
  assert.doesNotMatch(read('family-note-send.js'), /export async function readRemindNote/);
});
