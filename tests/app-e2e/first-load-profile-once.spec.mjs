import { test, expect } from '@playwright/test';
import { installSpeedServer } from './helpers/speed-server.mjs';
import { signInWithSession } from './helpers/session-login.mjs';
import { homeTodayShown, trackRequests } from './helpers/speed-measure.mjs';
import { appOrigin } from './helpers/test-origin.mjs';
// 앱 점검 06 다(이슈 #4488): 앱을 켤 때 내 프로필 한 줄(고친 이름 custom_words + 보기 설정 view_prefs)을 한 번만 읽는다.
// 전에는 같은 줄을 두 번(칸마다 따로) 읽어 시작 물음이 한 단 더 줄을 섰다.
test('홈 첫 진입: 내 프로필의 고친 이름·보기 설정은 한 번에 읽는다', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  const log = trackRequests(page);
  await installSpeedServer(page, {delays: {calendarEvents: 60, calendarStatus: 40, tasks: 60, edge: 30, rest: 30, auth: 20}});
  await page.goto(`${appOrigin}/app/login/?return=${encodeURIComponent(`${appOrigin}/app/`)}`);
  await signInWithSession(page); await homeTodayShown(page, 60000);
  await page.waitForTimeout(500);
  const selects = log.all.filter(r => new URL(r.url).pathname === '/rest/v1/app_profiles' && !r.body).map(r => (new URL(r.url).searchParams.get('select') || '').split(','));
  const reads = col => selects.filter(cols => cols.includes(col)).length;
  expect({custom_words: reads('custom_words'), view_prefs: reads('view_prefs')}).toEqual({custom_words: 1, view_prefs: 1});
  expect(selects.filter(cols => cols.includes('custom_words') && cols.includes('view_prefs')).length, '두 칸을 한 물음으로').toBe(1);
  expect(errors).toEqual([]);
});
