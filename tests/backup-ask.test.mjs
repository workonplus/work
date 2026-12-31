// 이슈 #5561 '기록 받기' 안내의 판정: 전체 기능 있음/없음/모름, 미루기 이레, 끝까지 받은 뒤.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {askDue, slimKnown} from '../app/backup-ask-model.mjs';
globalThis.window ??= Object.assign(new EventTarget(), {navigator: {userAgent: ''}, location: new URL('https://example.test/work/app/')});
const {backupPrefs} = await import('../app/record-backup.js');
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');

test('전체 기능이 없다고 확인된 작업공간에만: 있음·모름이면 안내 없음', () => {
  assert.equal(slimKnown([]), true); assert.equal(slimKnown(['nojo_words']), true);
  for (const features of [['full_app'], ['calls'], null, undefined, 'full_app', {}]) assert.equal(slimKnown(features), false, JSON.stringify(features));
});
test('[나중에]는 이레 뒤 다시, 끝까지 받으면 다시 보이지 않는다', () => {
  assert.equal(askDue(null, '2027-01-01'), true); assert.equal(askDue({auto: true, intro: true}, '2027-01-01'), true);
  assert.equal(askDue({later: '2027-01-01'}, '2027-01-01'), false); assert.equal(askDue({later: '2027-01-01'}, '2027-01-07'), false);
  assert.equal(askDue({later: '2027-01-01'}, '2027-01-08'), true);
  assert.equal(askDue({got: '2027-01-01'}, '2028-01-01'), false); assert.equal(askDue({later: '2020-01-01', got: '2027-01-01'}, '2027-06-01'), false);
  assert.equal(askDue({got: '가짜'}, '2027-01-01'), true);
});
test('자동 백업을 켜고 꺼도 두 날짜가 남고, 모양이 틀린 값은 버린다', () => {
  assert.deepEqual(backupPrefs({auto: true, later: '2027-01-01', got: '2027-01-02'}), {auto: true, intro: false, later: '2027-01-01', got: '2027-01-02'});
  assert.deepEqual(backupPrefs({got: 'x', later: 3}), {auto: false, intro: false});
});
test('운영자는 안내 파일을 받지도 않고, 기능 목록을 모르면 아무것도 하지 않는다. 기기 저장·서비스 끝 날짜 없음', () => {
  const hook = read('app/view-prefs.js').split('export async function showBackupAsk')[1].split('\n}')[0];
  assert.match(hook, /if \(!Array\.isArray\(got\?\.features\) \|\| isFullApp\(got\.features\)\) return;\n[^\n]*import\('\.\/backup-ask\.js'\)/);
  const source = ['app/backup-ask.js', 'app/record-file.js', 'app/record-file-panel.js', 'app/record-file-model.mjs'].map(read).join('\n');
  assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB/);
  assert.doesNotMatch(source, /종료 예정|서비스가 끝|곧 (?:닫|끝)/);
});
