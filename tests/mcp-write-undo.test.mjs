// AI 연결이 쓴 것 되돌리기 한 곳(app/mcp-write-undo.js)의 확인 글·되돌릴 수 있는 줄 판정. 화면 둘(Claude 칸·다른 AI 묶음)이 같이 쓴다.
// 이 파일은 화면 부품(small-notice.js)을 불러오므로 원문만 읽어 확인하고, 판정은 모델 함수로 다시 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {isAttachRow, attachDone, isLifeRow, isExtRow} from '../app/mcp-read-model.mjs';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const undo = read('app/mcp-write-undo.js'), claude = read('app/mcp-read-settings.js'), others = read('app/ai-clients-settings.js');

test('되돌리기 길은 한 곳: 서버 함수 주소는 mcp-write-undo.js에만 있고 두 화면이 그것을 부른다', () => {
  for (const path of ['app_mcp_write_undo', 'app_mcp_write_undo_ext', 'app_mcp_attach_undone', 'document-actions']) {
    assert.ok(undo.includes(path), path);
    assert.ok(!claude.includes(`rpc/${path}'`) && !others.includes(`rpc/${path}'`), path);
  }
  for (const src of [claude, others]) {
    assert.match(src, /import \{canUndo, confirmUndo, runUndo\} from '\.\/mcp-write-undo\.js';/);
    assert.match(src, /await runUndo\(rt, row\)/);
  }
  // 확인 글의 AI 이름은 받은 이름 그대로(Claude 칸은 'Claude', 다른 AI 묶음은 연결 표의 이름).
  assert.match(claude, /confirmUndo\(undoBtn, row, 'Claude'\)/);
  assert.match(others, /confirmUndo\(undoBtn, row, c\.name\)/);
  assert.doesNotMatch(others, /Claude가|claude\.ai/);
  // 되돌리기는 일반 로그인 화면에서만 부른다 — 기기에 남기는 저장 없음.
  for (const src of [undo, others]) assert.doesNotMatch(src, /local[S]torage|session[S]torage|indexed[D]B/);
});

test('되돌릴 수 있는 줄: 이미 되돌린 줄·붙이지 못한 첨부 시도는 아니다(모델 판정 그대로)', () => {
  const note = {id: '1', kind: 'note', action: 'edit'};
  const tried = {id: '2', kind: 'note', action: 'attach', files: null};
  const attached = {id: '3', kind: 'note', action: 'attach', files: [{drive_file_id: 'f', size_bytes: 3}]};
  const meal = {id: '4', kind: 'habit', action: 'attach', files: []};
  assert.equal(isAttachRow(note), false);
  assert.equal(isAttachRow(tried) && !attachDone(tried), true);
  assert.equal(attachDone(attached), true);
  assert.equal(isLifeRow(meal) && attachDone(meal) && isExtRow(meal), true);
  assert.match(undo, /export const canUndo = row => !!row && !row\.undone_at && !\(isAttachRow\(row\) && !attachDone\(row\)\);/);
});
