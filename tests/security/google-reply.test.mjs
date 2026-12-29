import test from 'node:test';
import assert from 'node:assert/strict';
import { forbiddenKind, refreshRefused } from '../../supabase/functions/_shared/google-reply.mjs';

// 구글 답 가르기 한 곳: 다시 연결해야 풀리는 것(갱신 거절·권한 모자람)과 기다리면 풀리는 것(사용량 제한·잠깐의 오류).
export const NO_SCOPE = { error: { code: 403, message: 'Request had insufficient authentication scopes.', errors: [{ message: 'Insufficient Permission', domain: 'global', reason: 'insufficientPermissions' }], status: 'PERMISSION_DENIED', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } };
export const RATE = { error: { code: 403, message: 'Rate Limit Exceeded', errors: [{ domain: 'usageLimits', reason: 'rateLimitExceeded' }] } };

test('갱신 거절은 invalid_grant뿐', () => {
  assert.equal(refreshRefused({ error: 'invalid_grant' }), true);
  for (const d of [{ error: 'invalid_client' }, { error: 'rate' }, {}, null, undefined, 'x']) assert.equal(refreshRefused(d), false);
});

test('403: 권한 칸 빠짐 / 사용량 제한 / 그 밖', () => {
  assert.equal(forbiddenKind(403, NO_SCOPE), 'scope');
  assert.equal(forbiddenKind(403, { error: { errors: [{ reason: 'insufficientPermissions' }] } }), 'scope');
  assert.equal(forbiddenKind(403, { error: { message: 'Insufficient Permission' } }), 'scope');
  assert.equal(forbiddenKind(403, RATE), 'rate');
  for (const reason of ['userRateLimitExceeded', 'quotaExceeded', 'dailyLimitExceeded']) assert.equal(forbiddenKind(403, { error: { errors: [{ reason }] } }), 'rate', reason);
  assert.equal(forbiddenKind(403, { error: { message: 'Calendar usage limits exceeded.' } }), 'rate');
  // 둘 다 적힌 답은 사용량 제한으로 본다(기다리면 풀리는 쪽 — 헛알림을 내지 않는다).
  assert.equal(forbiddenKind(403, { error: { message: "Quota exceeded for quota metric 'Read' with scope", status: 'RESOURCE_EXHAUSTED' } }), 'rate');
  // 그 달력·파일만 막힌 것, API가 꺼진 것, 본문이 없는 것은 다시 연결해도 풀리지 않는다.
  for (const body of [{ error: { message: 'The caller does not have permission' } }, { error: { errors: [{ reason: 'insufficientFilePermissions' }], message: 'The user does not have sufficient permissions for file x.' } }, { error: { errors: [{ reason: 'accessNotConfigured' }], details: [{ reason: 'SERVICE_DISABLED' }] } }, {}, null, { error: 'x' }]) assert.equal(forbiddenKind(403, body), '');
  for (const status of [200, 401, 429, 500]) assert.equal(forbiddenKind(status, NO_SCOPE), '', String(status));
});
