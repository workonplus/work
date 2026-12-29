// SUMMARY-자료요약노트 ③: 옛 브리핑 룸 화면은 없다 — 부르는 모든 곳이 노트의 '자료 요약' 폴더·요약 노트로 간다. 코드 약속 검사(브라우저 시험은 summary-note-menu.spec.mjs).
// V93-FT1(2026-12-09 사용자 결정 "자료요약 탭은 파일 메뉴 안에서 삭제"): [파일] › [자료 요약] 줄은 없고, 옛 주소 ?view=brief는 [파일] 화면이다(노트 '자료 요약' 폴더 열기 길은 없앰).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
const read = f => readFile(new URL(`../app/${f}`, import.meta.url), 'utf8');
const gone = f => access(new URL(`../app/${f}`, import.meta.url)).then(() => false, () => true);

test('옛 브리핑 룸 화면 파일은 없다(표·DB 허용은 그대로)', async () => {
  for (const f of ['brief-room.js', 'brief-room.css', 'brief-folders-model.mjs', 'brief-edit-model.mjs']) assert.equal(await gone(f), true, f);
});

test('라우터·화면 불러오기: brief는 [파일](files)로 가는 별칭이고 화면 불러오기·모양 목록·사슬에 brief가 없다', async () => {
  const router = await read('app-router.js'), loader = await read('view-loader.js');
  assert.match(router, /pages:'basket',brief:'files'[,}]/);
  assert.match(router, /ALIAS_SUB=\{pages:'note'\}/);
  assert.match(loader, /pages:'basket',brief:'files'[,}]/);
  assert.doesNotMatch(router, /summaryAsk/, 'V93-FT1: 자료 요약 폴더 열기 요청 표시 없음');
  assert.doesNotMatch(loader, /brief-room/);
  assert.doesNotMatch(loader, /\n  brief:/);
  assert.doesNotMatch(loader, /signups,brief,/);
});

test('부른 이름 그대로 라우터로: 화면 불러오기 도우미가 brief를 노트 이름으로 먼저 바꿔 버리지 않는다', async () => {
  assert.match(await read('loader-v2.js'), /go\?\.\(control\.dataset\.view\|\|control\.dataset\.goto,\{source:'delegated'\}\)/);
});

test('V93-FT1: 노트 칸에 자료 요약 폴더 열기 요청 길이 없다(옛 [자료 요약] 줄·?view=brief 전용이었다) · 폴더 안 만드는 중 줄은 그대로', async () => {
  const notes = await read('basket-notes.js'), basket = await read('basket.js');
  assert.doesNotMatch(notes, /SUMMARY_PENDING/);
  assert.doesNotMatch(basket, /summaryAsked|detail\?\.summary/);
  assert.match(notes, /findSummaryFolder\(folders\)\?\.id === at/, '요약 만드는 중 줄은 자료 요약 폴더 안에서만');
});

test('밑줄 원문 열기·자료 ⋯ 메뉴: 옛 브리핑 화면을 부르는 길이 없다', async () => {
  for (const f of ['note-news-marks.js', 'reading.js', 'library-upload.js']) {
    const src = await read(f);
    assert.doesNotMatch(src, /KPTUBriefOpen/, f);
    assert.doesNotMatch(src, /openOnScreen\('brief'\)/, f);
  }
  const lib = await read('library-upload.js');
  assert.doesNotMatch(lib, /data-lu-brief|luOpenBrief|luLoadBriefs/);
  // 요약 입구는 한 줄: 요약 노트가 있으면 [요약 보기], 없으면 [요약 ›]. 옛 두 줄([요약 받기]·[요약 쓰기])은 없다.
  assert.match(lib, /luSummaryDocs\.has\(id\)\?`<button type="button" data-lu-summary="\$\{luEsc\(id\)\}">요약 보기<\/button>`/);
  assert.match(lib, /data-lu-sum-open="\$\{luEsc\(id\)\}" aria-haspopup="dialog" aria-expanded="false">요약…</);
  assert.doesNotMatch(lib, /<button[^>]*>요약 받기<\/button>|'요약 쓰기'/);
  assert.match(await read('note-news-marks.js'), /openSummaryOfDoc/);
  assert.doesNotMatch(await read('reading.js'), /openSummaryOfDoc/, 'MENU125b: 밑줄 열기는 노트 안 [밑줄·메모] 칸 한 곳(note-news-marks.js)');
});
