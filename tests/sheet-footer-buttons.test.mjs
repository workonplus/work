import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
// UI-창아래버튼통일(2026-11-07 사용자 요청 10:55, 시안 docs/design/mockups/sheet-footer-buttons.html 'A'): 창 아래 버튼 줄(삭제·완료·저장)은 한 가족.
// 높이·모서리·글자 크기·굵기·안쪽 여백이 같고 테두리 선이 없으며, 채움 정도만 다르다(저장 진하게 · 보조 연하게 · 삭제 빨간 글자, 왼쪽 끝).
// 모양은 app/ui-standard.css 끝 'UI-창아래버튼통일' 한 곳, 줄 부품은 .modal-action-footer(팝업)·.save-row(화면 안 창·칸). 재발 방지 시험(App smoke check).
const ui = readFileSync('app/ui-standard.css', 'utf8');
const head = '/* ===== UI-창아래버튼통일';
const block = ui.slice(ui.indexOf(head));
// V91-BR3: 창·칸 머리 줄의 글자 단추 줄(.head-btns — PC 사업 보고 오른쪽 칸 [취소][저장][녹음])도 같은 가족.
const FOOT = ':is(.modal-action-footer,.save-row,.home-choice-foot,.record-sheet-foot,.diary-od-foot,.sfm-foot,.head-btns)';
const FOOT_CLASS = 'modal-action-footer|save-row|home-choice-foot|record-sheet-foot|diary-od-foot|sfm-foot'; // 머리 줄(.head-btns)은 ⑥ 아이콘(⋯·×)과 함께 서므로 줄 안 버튼 세기에서는 뺀다
const FAMILY = ['primary', 'secondary', 'ghost', 'danger', 'tl-danger', 'wd-danger', 'ps3-danger', 'ps3-danger-btn', 'ps3-record-danger', 'ps-danger', 'ci-delete'];
const DANGER = FAMILY.slice(3);
const NOT_FAMILY = ['icon-btn', 'row-act', 'ds-chip', 'ds-seg-btn', 'mini'];

test('창 아래 버튼 줄 공용 규칙이 ui-standard.css 한 곳에 있고 값은 토큰만 쓴다', () => {
  assert.ok(ui.indexOf(head) > ui.indexOf('/* ===== UI-버튼6가지'), 'UI-버튼6가지 뒤에 둔다');
  const rule = sel => { const i = block.indexOf(sel + '{'); assert.ok(i > 0, sel); return block.slice(i, block.indexOf('}', i)); };
  const base = rule(`${FOOT} button:is(.${FAMILY.join(',.')}):not(.${NOT_FAMILY.join(',.')})`);
  // DESIGN-단추정리 ③(2026-11-28 15:37 사용자 선택 'B'): 28px(--ds-compact-height-sm), 누르는 범위는 ::after로 44px.
  for (const d of ['height:var(--ds-compact-height-sm) !important', 'min-height:var(--ds-compact-height-sm) !important', 'padding:0 var(--ds-compact-pad-x) !important',
    'border:0 !important', 'border-radius:var(--ds-radius-control) !important', 'font-size:var(--ds-text-button) !important', 'font-weight:var(--ds-weight-medium) !important'])
    assert.ok(base.includes(d), '같은 모양: ' + d);
  assert.match(rule(`${FOOT} button.primary:not(:disabled,.${NOT_FAMILY.join(',.')})`), /background:var\(--ds-primary-fill,var\(--kptu-primary\)\) !important; color:var\(--ds-primary-fill-ink,var\(--kptu-on-primary\)\) !important/, '저장 = 진한 채움(누를 수 있을 때만, 주 단추 색 토큰 — AL2 버튼·탭 색)');
  // PROFILE-바뀜것없음글자빼기: 누를 수 없는 저장은 진한 채움 규칙에서 빠져 공용 꺼짐 모양(옅은 주 색 바탕)으로 흐리게 보인다.
  assert.ok(!block.includes(`${FOOT} button.primary:not(.${NOT_FAMILY.join(',.')}){`), '꺼진 저장까지 진하게 칠하는 옛 규칙 없음');
  assert.match(ui, /:is\(button\.primary,[^)]*\):disabled:not\(\.icon-btn\)\{ opacity:1 !important; color:var\(--kptu-primary-ink\) !important; background:var\(--kptu-primary-soft\) !important;/, '꺼진 채운 버튼 = 옅은 주 색 바탕');
  assert.match(rule(`${FOOT} button:is(.${FAMILY.join(',.')}):not(.${NOT_FAMILY.join(',.')})::after`), /height:var\(--kptu-touch-target\)/, '누르는 범위 44px');
  assert.match(rule(`${FOOT} button:is(.secondary,.ghost):not(.primary,.${DANGER.join(',.')},.${NOT_FAMILY.join(',.')})`), /background:transparent !important; box-shadow:none !important; color:var\(--kptu-muted\) !important/, '보조([취소]·[완료]) = 테두리·바탕 없는 글자');
  const del = rule(`${FOOT} button:is(.${DANGER.join(',.')}):not(.primary,.${NOT_FAMILY.join(',.')})`);
  assert.match(del, /background:transparent !important; color:var\(--kptu-danger\) !important; margin-right:auto !important/, '삭제 = 바탕 없는 빨간 글자, 왼쪽 끝');
  const rules = block.slice(block.indexOf('*/') + 2);
  assert.doesNotMatch(rules.replace(/var\([^)]*\)/g, ''), /\b[1-9]\d*px\b|#[0-9a-f]{3,8}\b|rgb\(/i, '숫자 없이 토큰만');
});

// 화면 코드의 창 아래 버튼 줄(.modal-action-footer·.save-row) 안 버튼을 모은다.
function footers() {
  const out = [], dir = new URL('../app/', import.meta.url);
  for (const f of readdirSync(dir).sort()) {
    if (!/\.(js|mjs|html)$/.test(f)) continue;
    const s = readFileSync(new URL(f, dir), 'utf8');
    const re = new RegExp(`<(div|footer)\\b[^>]*class=(["'\`])([^"'\`]*\\b(?:${FOOT_CLASS})\\b[^"'\`]*)\\2[^>]*>`, 'g');
    for (let m; (m = re.exec(s));) {
      const start = m.index + m[0].length, tag = /<\/?(div|footer)\b[^>]*>/g;
      let depth = 1, end = s.length;
      tag.lastIndex = start;
      for (let t; (t = tag.exec(s));) { depth += t[0][1] === '/' ? -1 : 1; if (!depth || t.index - start > 4000) { end = t.index; break; } }
      const buttons = [...s.slice(start, end).matchAll(/<button\b([^>]*)>/g)].map(b => ((b[1].match(/class=(["'`])([\s\S]*?)\1/) || [])[2] || '').split(/\s+/).filter(Boolean));
      if (buttons.length) out.push({file:f, foot:m[3], buttons});
    }
  }
  return out;
}
// 가족 클래스가 아닌 줄 안 버튼 예외표. 업무일지 표·줄 안 버튼은 콤팩트 결정대로 작은 버튼(.mini) 유지(journal.spec 1835) — 새 예외를 더하지 않는다.
const LEFTOVER = {'journal.js':3};

test('줄 안 삭제는 맨 앞(왼쪽 끝), 저장(주 동작)은 맨 뒤(오른쪽 끝)', () => {
  const list = footers();
  assert.ok(list.length >= 25, '창 아래 버튼 줄을 찾는다: ' + list.length);
  for (const {file, foot, buttons} of list) {
    const fam = buttons.filter(c => c.some(x => FAMILY.includes(x)) && !c.some(x => NOT_FAMILY.includes(x)));
    const di = fam.findIndex(c => c.some(x => DANGER.includes(x)) && !c.includes('primary'));
    if (di >= 0) assert.equal(di, 0, `${file} ${foot}: [삭제]는 줄 맨 앞`);
    const pi = fam.findIndex(c => c.includes('primary'));
    if (pi >= 0) assert.equal(pi, fam.length - 1, `${file} ${foot}: [저장]은 줄 맨 뒤`);
  }
});

test('재발 방지: 줄 안 버튼은 가족 클래스(.primary·.secondary·.ghost·지우기)를 쓴다 — 남은 것은 줄기만', () => {
  const count = {};
  for (const {file, buttons} of footers())
    for (const c of buttons) if (!c.some(x => FAMILY.includes(x)) || c.some(x => NOT_FAMILY.includes(x))) count[file] = (count[file] || 0) + 1;
  for (const [f, n] of Object.entries(count)) assert.ok(n <= (LEFTOVER[f] || 0), `${f}: 창 아래 버튼 줄의 버튼은 .primary(저장)·.secondary(보조)·.danger(삭제) 중 하나 (${n} > ${LEFTOVER[f] || 0})`);
  for (const [f, n] of Object.entries(LEFTOVER)) if ((count[f] || 0) < n) console.info(`UI-창아래버튼통일: ${f} 남은 수가 ${n} → ${count[f] || 0}. LEFTOVER도 줄여 주세요.`);
});

test('할 일 수정 창 줄: [삭제][완료][저장] 순서, 화면별 높이 규칙 없음', () => {
  const gt = readFileSync('app/google-tasks.js', 'utf8');
  assert.match(gt, /<button id="gtDeleteBtn" class="ghost tl-danger hidden"[^>]*>삭제<\/button><button id="gtToggleBtn" class="ghost hidden"[^>]*>완료<\/button><button id="gtSaveBtn" data-enter-save-submit class="primary"/);
  const html = readFileSync('app/index.html', 'utf8');
  assert.match(html, /<button id="taskModalDelete" class="ghost tl-danger hidden"[^>]*>삭제<\/button><button id="taskModalToggle" class="secondary"/);
  const css = ['ui-standard.css', 'google-tasks.css'].map(f => readFileSync('app/' + f, 'utf8')).join('\n');
  assert.doesNotMatch(css, /#gt(Delete|Toggle|Save)Btn[^{}]*\{[^}]*(height|border|background|padding)\s*:/, '[삭제][완료][저장] 모양은 공용 규칙 한 곳');
});

test('② 이름이 다른 창 아래 줄(고르기·노트 기록·원드라이브 설정)도 같은 부품, 화면 CSS에 그 버튼 모양 규칙 없음', () => {
  const css = ['choice-sheet.css', 'record-sheet.css', 'diary.css'].map(f => readFileSync('app/' + f, 'utf8')).join('\n');
  assert.doesNotMatch(css, /(home-choice-foot|record-sheet-foot|diary-od-foot)\s+(button(?![:\w])|\.home-choice-save)[^{]*\{[^}]*(height|border|background|padding|font-size)\s*:/, '모양은 UI-창아래버튼통일 한 곳');
  const cs = readFileSync('app/choice-sheet.js', 'utf8');
  assert.match(cs, /class="secondary home-choice-cancel" data-sheet-cancel/);
  assert.match(cs, /class="primary home-choice-save" data-sheet-save/);
});

test('V91-BR3 창 머리 줄 글자 단추(.head-btns): 사업 보고 오른쪽 칸 머리 끝이 이 가족이고, 화면별 높이·글자 규칙이 없다', () => {
  const mrd = readFileSync('app/meeting-round-detail.js', 'utf8');
  assert.match(mrd, /<div class="mrd-head-ends head-btns">/, '머리 끝 줄 = .head-btns');
  const meeting = readFileSync('app/meeting-ui.css', 'utf8');
  assert.doesNotMatch(meeting, /mrd-head-ends \.mrd-editor-actions button\{[^}]*height/, '[취소][저장] 화면별 높이 규칙 없음');
  // V93-RM1(2026-12-09 사용자 결정 '녹음 기능 전체 삭제'): 머리 줄 [녹음](#mrdRecordBtn)은 없앴다 — 고치는 중 머리 줄은 [취소][저장]만.
  assert.doesNotMatch(mrd, /mrdRecordBtn/, '[녹음] 단추 없음');
});

