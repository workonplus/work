// 이름표 붙은 봉인(_shared/sealed-box.mjs): 넣은 것만 그대로 나오고, 바뀌거나 이름표·비밀값이 다르면 열리지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sealBox, openBox } from '../../supabase/functions/_shared/sealed-box.mjs';
import { sealedFixture } from './helpers/auth-handoff.mjs';

const LABEL = 'synthetic-label-v1:', KEY = 'synthetic-test-only';

test('넣은 값이 그대로 나오고, 같은 값도 봉인할 때마다 다르다', async () => {
  const value = { v: 1, 글: '한글 값', n: 3 };
  const a = await sealBox(LABEL, KEY, value), b = await sealBox(LABEL, KEY, value);
  assert.match(a, /^[A-Za-z0-9_-]+$/);
  assert.notEqual(a, b);
  assert.deepEqual(await openBox(LABEL, KEY, a), value);
});

test('한 글자 바뀜·잘림·다른 이름표·다른 비밀값·글자 아닌 값은 열리지 않는다', async () => {
  const token = await sealBox(LABEL, KEY, { v: 1 });
  const flip = i => token.slice(0, i) + (token[i] === 'A' ? 'B' : 'A') + token.slice(i + 1);
  for (const bad of [flip(0), flip(20), flip(token.length - 4), token.slice(0, -4), token.slice(4), '', 'x', token + '.', null, 1, {}])
    await assert.rejects(openBox(LABEL, KEY, bad), /^Error: sealed_box_invalid$/);
  await assert.rejects(openBox('other-label-v1:', KEY, token), /sealed_box_invalid/);
  await assert.rejects(openBox(LABEL, 'other-secret', token), /sealed_box_invalid/);
  await assert.rejects(sealBox(LABEL, '', {}), /sealed_box_setup/);
});

test('로그인 넘김(auth-handoff)의 지금 봉인과 모양이 같다', async () => {
  const value = { v: 1, sub: 'synthetic' };
  assert.deepEqual(await openBox('kptu-auth-handoff-v1:', KEY, await sealedFixture(value)), value);
});
