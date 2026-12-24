import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, readdirSync, statSync, existsSync} from 'node:fs';
import {join} from 'node:path';
// 요청 #4189 사용자 결정(2026-12-12): 앱 AI 단추 셋을 지운다 — 찾기 창 [Web2에 묻기](ai-assist ask_web2),
// HWP [노조 서식으로 만들기](ai-assist hwp_convert), 회의 [요약 초안](Edge meeting-ai-draft).
// 서버 쪽(ai-assist kind·Edge 함수)은 남기되 앱에서 부르는 곳이 없어야 한다. 옛 회의 AI 창(workflow-ai-v3.js)은
// 앱 점검 08에서 파일째 지웠다(되살아나지 않는지도 본다).
const APP = new URL('../app/', import.meta.url).pathname;
const VENDORED = /^hwp-lab\/rhwp-|^vendor\/|\.min\.js$/;
function files(dir, base = '') {
  return readdirSync(dir).flatMap(name => {
    const rel = base ? `${base}/${name}` : name, path = join(dir, name);
    if (VENDORED.test(rel)) return [];
    return statSync(path).isDirectory() ? files(path, rel) : /\.(m?js|html)$/.test(name) ? [rel] : [];
  });
}
const sources = files(APP).map(rel => [rel, readFileSync(join(APP, rel), 'utf8')]);
const callers = re => sources.filter(([, src]) => re.test(src)).map(([rel]) => rel);

test('앱에서 ask_web2·hwp_convert·meeting-ai-draft를 부르는 곳이 없다', () => {
  assert.deepEqual(callers(/kind\s*:\s*['"]ask_web2['"]|askWeb2\s*\(/), []);
  assert.deepEqual(callers(/kind\s*:\s*['"]hwp_convert['"]/), []);
  assert.deepEqual(callers(/functions\/v1\/meeting-ai-draft/), []);
  const loader = ['loader-v2.js', 'view-loader.js', 'app.js'].map(f => readFileSync(join(APP, f), 'utf8')).join('\n');
  assert.doesNotMatch(loader, /workflow-ai-v3\.js/, '옛 회의 AI 창(요약 초안)은 로더에 없다');
  assert.ok(!sources.some(([rel]) => rel === 'workflow-ai-v3.js'), '옛 회의 AI 창 파일은 지웠다');
});

test('지운 단추·창의 자리가 화면에 남지 않는다(숨김이 아니라 코드째)', () => {
  const html = readFileSync(join(APP, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /hwpLabConvert|서식으로 만들기|meetingAutoClassify/);
  const search = readFileSync(join(APP, 'global-search.js'), 'utf8');
  assert.doesNotMatch(search, /gs-ask|물어보기 ↵|최근 물어본 것|recentAsks|askWeb2/);
  assert.doesNotMatch(readFileSync(join(APP, 'global-search.css'), 'utf8'), /\.gs-ask|\.gs-recent/);
  assert.doesNotMatch(readFileSync(join(APP, 'hwp-lab.css'), 'utf8'), /hwp-convert|hwp-conv-|hwp-form-upload/);
  for (const gone of ['ask-web2-model.mjs', 'hwp-convert.js', 'hwp-convert-model.mjs', 'hwp-lab/studio-convert.js'])
    assert.equal(existsSync(join(APP, gone)), false, gone);
});

test('남기는 AI 단추의 부르는 곳은 그대로 — 주간보고 일정 제목 다듬기·주간 정리 다시 쓰기, 자료실 긴 자료 브리핑', () => {
  assert.deepEqual(callers(/kind:\s*'schedule_titles'/), ['weekly-hwpx/schedule.mjs']);
  assert.deepEqual(callers(/kind:'weekly_draft'/), ['weekly-draft-request.mjs']);
  assert.deepEqual(callers(/action: 'brief-start'/), ['summary-ai-start.js']);
});
