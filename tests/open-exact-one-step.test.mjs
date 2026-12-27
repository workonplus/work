import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
// NAV-정확히열고한번에뒤로(2026-12-27 사용자 요청): 기록 하나를 여는 부탁(request…)을 남기고 라우터 go()로 옮기면 화면 칸 + 상세 칸이 생겨
// 뒤로가기 한 번에 누르던 화면으로 돌아오지 못한다. 한 칸으로 여는 공용 길(source-open.js openNote·openTask·openLibraryDocument·openDiaryDay)을 쓴다.
// 예외: 편집기에서 제자리로 돌아가기(hwp-lab), 폰 [공유]로 들어온 뒤(basket-share, 확정 동작 B1-1), 쓰던 글 이어 쓰기(input-draft).
const ALLOW = new Set(['hwp-lab.js', 'basket-share.js', 'input-draft.js']);
const ASK = /\brequest(?:BasketNote|NoteDocOpen|NoteMarkOpen|TaskOpen|LibraryDocument|DiaryDay|LifeOpen|PhotoDay)\(/, GO = /\.go\??\.?\(\s*['"]/;
test('기록을 여는 줄은 go()가 아니라 한 칸으로 여는 공용 길을 쓴다', () => {
  const bad = [];
  for (const file of readdirSync('app').filter(f => /\.m?js$/.test(f) && !ALLOW.has(f))) {
    const lines = readFileSync(`app/${file}`, 'utf8').split('\n');
    lines.forEach((line, i) => { if (ASK.test(line) && !/export (async )?(const|function)/.test(line) && GO.test(lines.slice(i, i + 3).join('\n'))) bad.push(`${file}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
test('이 날 기록의 노트 줄은 노트 화면을 거치지 않는 공용 길로 연다', () => {
  const src = readFileSync('app/diary-day-lines.js', 'utf8');
  assert.match(src, /o\.kind === 'note'\) ok = await \(await import\('\.\/source-open\.js'\)\)\.openNote\(/);
});
