import {test} from 'node:test';
import assert from 'node:assert/strict';
import {KINDS, ADVICE, countPatterns, comparePatterns, checkBaseline, readSource} from './flaky-patterns.mjs';
// 이슈 #3383 흔들림 꼴 검사기: 흔들리던 시험의 모양은 기준표보다 늘 수 없다.
test('화면 시험 전체: 흔들림 꼴이 기준표보다 늘지 않음', () => assert.deepEqual(checkBaseline().errors, []));

// 꼴마다 [잡아야 할 글], [잡지 말아야 할 글]
const CASES = {
  actInRetry: [[
    "await expect(async()=>{ await row.click(); await expect(menu).toBeVisible(); }).toPass();",
    "await expect(async () => {\n await expect(a).toHaveText(')');\n await swipe(page, -80);\n}).toPass({timeout: 5000});",
    "await expect(async()=>{ await page.keyboard.press('Escape'); expect(await n()).toBe(0) }).toPass()",
  ], [
    "await expect(async()=>{ expect(await row.count()).toBe(2); }).toPass();",
    "await row.click(); await expect(async()=>{ expect(await n()).toBe(2); }).toPass();",
    "// await expect(async()=>{ await row.click(); }).toPass();",
  ]],
  serverPollThenAct: [[
    "await expect.poll(()=>s.patches.length).toBe(1);\nawait page.locator('#undo').click();",
    "await expect.poll(() => calls.length).toBe(2); // 저장\n await box.press('Enter');",
  ], [
    "await expect.poll(()=>s.patches.length).toBe(1);\nawait expect(row).toHaveCount(0);\nawait page.locator('#undo').click();",
    "await expect.poll(()=>row.count()).toBe(1);\nawait row.click();",
    "/* await expect.poll(()=>s.patches.length).toBe(1); await undo.click(); */",
  ]],
  serverAfterAct: [[
    "await save.click();\nexpect(s.writes).toHaveLength(1);",
    "await page.keyboard.press('Enter'); expect(f.calls.length).toBe(2);",
  ], [
    "await save.click();\nawait expect.poll(()=>s.writes.length).toBe(1);",
    "await save.click();\nawait expect(row).toHaveText('끝');\nexpect(s.writes).toHaveLength(1);",
    "// await save.click();\nexpect(s.writes).toHaveLength(1);",
  ]],
  realTime: [[
    "expect(Date.now() - start).toBeLessThan(500);",
    "expect(elapsed).toBeGreaterThan(100);",
  ], [
    "expect(box.width).toBeLessThan(500);",
    "// expect(elapsed).toBeLessThan(100);",
  ]],
  toastOnce: [[
    "await expect(page.locator('#toast')).toContainText('저장');",
    "await expect(page.locator(\"#toast\")).toHaveText('옮겼어요');",
  ], [
    "await expect(page.locator('#toast')).toBeHidden();",
    "await expect.poll(() => notices(page)).toContain('저장');",
    "// await expect(page.locator('#toast')).toContainText('저장');",
  ]],
  nowBranch: [[
    "if (await page.locator('.x').count()) await a();",
    "if(!(await menu.isVisible())) await open();",
  ], [
    "await expect(menu).toBeVisible();\nif (phone) await open();",
    "const n = await page.locator('.x').count();",
    "/* if (await menu.isVisible()) x(); */",
  ]],
  boxDeref: [[
    "const y = (await row.boundingBox()).y;",
    "expect((await page.locator('.x').boundingBox()).height).toBe(3);",
  ], [
    "const y = (await laidOutBox(row)).y;",
    "const b = await row.boundingBox();",
    "// (await row.boundingBox()).y",
  ]],
  pollDeref: [[
    "await expect.poll(async()=>(await row.boundingBox()).y).toBe(3);",
    "await expect.poll(async () => Math.round((await row.boundingBox()).height)).toBe(3);",
  ], [
    "await expect.poll(async()=>(await row.boundingBox())?.y).toBe(3);",
    "await expect.poll(async()=>await row.boundingBox()).not.toBeNull();",
  ]],
  fixedWait: [["await page.waitForTimeout(400);", "await p.waitForTimeout(WAIT);"], ["await expect(row).toBeVisible();", "// await page.waitForTimeout(400);", "const why = 'page.waitForTimeout(400)';"]],
  networkIdle: [["await page.goto(url,{waitUntil:'networkidle'});", 'await page.waitForLoadState("networkidle");'], ["await page.goto(url,{waitUntil:'load'});", "// networkidle 'networkidle'"]],
  longTimeout: [["test.setTimeout(90000);", "test.slow();", "await expect(x).toBeVisible({timeout: 30_000});", "await x.click({timeout:15000});"], ["await expect(x).toBeVisible({timeout:10000});", "setTimeout(done, 20000);", "// test.setTimeout(90000);"]],
};
test('꼴마다 잡을 글·잡지 않을 글이 있고, 실패 때 알려 줄 말이 있다', () => {
  assert.deepEqual(Object.keys(CASES).sort(), [...KINDS].sort());
  for (const k of KINDS) assert.ok(ADVICE[k].length > 10, k);
});
for (const [kind, [hit, miss]] of Object.entries(CASES)) test(`${kind}: 잡을 것은 잡고 아닌 것은 세지 않는다`, () => {
  for (const text of hit) assert.equal(countPatterns('new.spec.mjs', text)[kind], 1, text);
  for (const text of miss) assert.equal(countPatterns('new.spec.mjs', text)[kind], 0, text);
});
test('재기 도움 함수(helpers/laid-out.mjs) 안은 재기 규칙에서 뺀다', () => {
  const text = "await expect.poll(async()=>(await locator.boundingBox()).y).toBe(1);";
  assert.equal(countPatterns('helpers/laid-out.mjs', text).boxDeref, 0);
  assert.equal(countPatterns('helpers/laid-out.mjs', text).pollDeref, 0);
  assert.equal(countPatterns('helpers/other.mjs', text).boxDeref, 1);
});
test("주소 글자열의 '/**'·'*/'는 주석이 아니다 · 글자열·정규식 속 괄호는 짝에 넣지 않는다", () => {
  const text = "await page.route('**/rest/**', go);\nawait page.waitForTimeout(300);\nawait page.route('**/*.js', go);";
  assert.equal(countPatterns('a.spec.mjs', text).fixedWait, 1);
  assert.equal(readSource("a('http://x') // 끝\nb").src, "a('http://x')     \nb");
  assert.equal(countPatterns('a.spec.mjs', "await expect(async()=>{ expect(t).toMatch(/[)}/]\\)/); say(`${n(')')} )`); await x.click(); }).toPass();").actInRetry, 1);
});
test('새 시험 파일에 되풀이 누르기를 넣으면 실패하고 파일·줄·고칠 방법을 알려 준다', () => {
  const text = "test('x', async({page})=>{\n await expect(async()=>{ await row.click(); await expect(menu).toBeVisible(); }).toPass();\n});";
  const {errors} = comparePatterns({'new.spec.mjs': countPatterns('new.spec.mjs', text)}, {}, {'new.spec.mjs': {actInRetry: [2]}});
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^new\.spec\.mjs: actInRetry 1곳\(허용 0, 줄 2\)/);
});
test('기준표: 늘면 실패(새 파일 포함) · 줄면 통과하고 기준표 줄이기 알림', () => {
  const base = {'a.spec.mjs': {fixedWait: 2}};
  assert.deepEqual(comparePatterns({'a.spec.mjs': {fixedWait: 2}}, base), {errors: [], reduced: []});
  assert.equal(comparePatterns({'a.spec.mjs': {fixedWait: 3}}, base).errors.length, 1);
  assert.equal(comparePatterns({'a.spec.mjs': {fixedWait: 2}, 'b.spec.mjs': {nowBranch: 1}}, base).errors.length, 1);
  const r = comparePatterns({'a.spec.mjs': {fixedWait: 1}}, base);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.reduced, ['a.spec.mjs: fixedWait 2 → 1']);
});
