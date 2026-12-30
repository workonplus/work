// 요청 #5420(2026-12-29 사용자 결정): 조직 관리의 '○주째 연락 없음' 줄과 [설정…] 기준 칸은 숨긴 것이 아니라 코드째 없다. 저장된 기준 값은 버리지 않는다.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync, readdirSync} from 'node:fs';
import {KEYS, validValue} from '../app/view-prefs.js';

const app = new URL('../app/', import.meta.url);
test("'연락 없음' 줄: 그리던 파일이 없고 어느 화면도 그 줄·기준 칸·기준 값을 쓰지 않는다", () => {
  for (const f of ['org-quiet.js', 'org-quiet-model.mjs']) assert.equal(existsSync(new URL(f, app)), false, f);
  for (const f of readdirSync(app, {recursive: true}).filter(f => /\.(js|mjs|css|html)$/.test(f))) {
    const src = readFileSync(new URL(f, app), 'utf8').replace(/^\s*(\/\/|\/?\*).*$/gm, ''); // 설명 줄은 빼고 본다
    assert.doesNotMatch(src, /org-quiet|data-team-quiet|so-quiet|\.oq-|연락 없는 조직|주째 연락 없음/, f);
    if (f !== 'view-prefs.js') assert.doesNotMatch(src, /quiet_weeks/, f);
  }
});
test('저장된 기준 값(quiet_weeks)은 그대로 받는다: 이름이 남아 있고 모양은 DB 검사와 같다(정수 0~12)', () => {
  assert.ok(KEYS.includes('quiet_weeks'));
  for (const w of [0, 1, 3, 12]) assert.equal(validValue('quiet_weeks', w), true);
  for (const w of [-1, 13, 2.5, '3', null, true]) assert.equal(validValue('quiet_weeks', w), false);
});
