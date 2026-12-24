// 돌아보기 크게 보기 별표: 사진 가리키기 → 별표를 두는 자리(source·key·day).
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {starTargets} from '../app/review-photo-model.mjs';

const note = 'a1000000-0000-4000-8000-000000000001';
test('원드라이브·폰 사진', () => {
  assert.deepEqual(starTargets('od:ABC!1', '2026-12-13'), [{source:'onedrive', key:'ABC!1', day:'2026-12-13'}]);
  assert.deepEqual(starTargets('ph:42', '2026-12-13'), [{source:'phone', key:'ms:42', day:'2026-12-13'}]);
  assert.deepEqual(starTargets('od:ABC', ''), []);
});
test('하루 기록 첨부: 올린 사진 + 가져온 원본', () => {
  const row = {id:note, journal_day:'2026-12-13', attachments:[{drive_file_id:'f1', mime_type:'image/jpeg'}, {drive_file_id:'f2', mime_type:'image/jpeg', taken_at:'2026-12-11T20:00:00Z'}], metadata:{photo_origins:{f2:'onedrive:X'}}};
  assert.deepEqual(starTargets(`att:${note}:f1`, '2026-12-20', row), [{source:'upload', key:'f1', day:'2026-12-13'}]);
  assert.deepEqual(starTargets(`att:${note}:f2`, '2026-12-13', row), [{source:'upload', key:'f2', day:'2026-12-13'}, {source:'onedrive', key:'X', day:'2026-12-12'}]);
  assert.deepEqual(starTargets(`att:${note}:gone`, '2026-12-13', row), []);
  assert.deepEqual(starTargets(`att:${note}:f1`, '2026-12-13', null), []);
});
