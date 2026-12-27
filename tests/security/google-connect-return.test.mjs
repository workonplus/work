// 구글 연결 마무리의 화면 쪽(app/google-connect-return.js): 표를 주소에서 먼저 지우고, 로그인한 화면이 서버에 한 번 부른 뒤 주소를 결과 모양으로 바꾼다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { takeGoogleReturn, finishGoogleReturn, googleReturnText } from '../../app/google-connect-return.js';

const APP = 'https://workonplus.com/work/app/', T = 'Ab3_-'.repeat(60);
function page(path) {
  const loc = new URL(APP + path), seen = [];
  return { loc, seen, hist: { replaceState: (_, __, to) => { loc.href = new URL(to, loc).href; seen.push(loc.href); } }, rest: () => loc.href.slice(APP.length) };
}
function server(answer) {
  const calls = [];
  return { calls, api: async (path, o) => { calls.push([path, o]); if (answer instanceof Error || answer?.status) throw answer; return answer; } };
}
async function open(path, answer) {
  const p = page(path), taken = takeGoogleReturn(p.loc, p.hist);
  assert.ok(!p.loc.href.includes(T), '표는 서버를 부르기 전에 주소에서 지워진다');
  const pending = p.rest(), rt = server(answer);
  if (taken) await finishGoogleReturn(rt, taken, p.loc, p.hist);
  assert.ok(p.seen.every(u => !u.includes(T)));
  return { rest: p.rest(), pending, calls: rt.calls, taken };
}
const CAL = '?view=calendar&google=error&reason=not_finished#gfin=' + T, LIB = '?view=library&drive=error&reason=not_finished#gfin=' + T;

test('정상 길: 브라우저 # 뒤 표, 폰 앱이 넘긴 표 — 마무리 한 번, 주소는 지금 결과 모양', async () => {
  for (const [path, kind, extra, want] of [
    [CAL, 'calendar', {}, '?view=calendar&google=connected'], [CAL, 'tasks', {}, '?view=calendar&google=connected'],
    [LIB, 'drive', {}, '?view=library&drive=connected'], [LIB, 'drive', { photos: 'scope_missing' }, '?view=library&drive=connected&photos=scope_missing'],
    ['?google=finish&reason=' + T, 'tasks', {}, '?view=calendar&google=connected'], ['?google=finish&reason=drive.' + T, 'drive', {}, '?view=library&drive=connected'],
    ['?view=calendar&google=error&reason=not_finished&native=android#gfin=' + T, 'calendar', {}, '?view=calendar&google=connected'],
  ]) {
    const r = await open(path, { ok: true, kind, ...extra });
    assert.equal(r.rest, want);
    assert.equal(r.calls.length, 1);
    assert.equal(r.calls[0][0], '/functions/v1/public-policy-drive');
    assert.equal(r.calls[0][1].method, 'POST');
    assert.deepEqual(r.calls[0][1].body, { action: 'finish', ticket: T });
  }
});

test('부르기 전 주소는 "아직 끝나지 않음": 로그아웃·새로고침이면 표 없이 안내만 남는다', async () => {
  assert.equal((await open(CAL, { ok: true })).pending, '?view=calendar&google=error&reason=not_finished');
  assert.equal((await open('?google=finish&reason=drive.' + T, { ok: true })).pending, '?view=library&drive=error&reason=not_finished');
  const again = page('?view=calendar&google=error&reason=not_finished');
  assert.equal(takeGoogleReturn(again.loc, again.hist), null);
  assert.equal(again.seen.length, 0);
});

test('서버가 거절하면 그 이름, 답을 못 들으면 "아직 끝나지 않음"', async () => {
  const err = (status, serverCode) => Object.assign(new Error('x'), { status, serverCode });
  for (const [path, e, want] of [
    [CAL, err(403, 'owner_mismatch'), '?view=calendar&google=error&reason=owner_mismatch'], [LIB, err(409, 'state_used'), '?view=library&drive=error&reason=state_used'],
    [CAL, err(400, 'ticket_invalid'), '?view=calendar&google=error&reason=ticket_invalid'], [CAL, err(410, ''), '?view=calendar&google=error&reason=callback_failed'],
    [CAL, err(400, 'Odd9'), '?view=calendar&google=error&reason=callback_failed'],
    [CAL, err(503, 'auth_unavailable'), '?view=calendar&google=error&reason=not_finished'], [LIB, err(0, ''), '?view=library&drive=error&reason=not_finished'],
    [CAL, err(401, ''), '?view=calendar&google=error&reason=not_finished'], [CAL, { ok: false }, '?view=calendar&google=error&reason=not_finished'],
  ]) assert.equal((await open(path, e)).rest, want);
});

test('표 모양이 아니면 버리고 묻지 않는다. 다른 칸·다른 # 값은 그대로', async () => {
  for (const path of ['?view=calendar#gfin=short', '?view=calendar#gfin=' + '%3Cb%3E'.repeat(20), '?google=finish&reason=x', '?google=finish', '?view=calendar#gfin=' + 'a'.repeat(2001)]) {
    const r = await open(path, { ok: true });
    assert.equal(r.calls.length, 0);
    assert.equal(r.rest, '?view=calendar&google=error&reason=not_finished');
  }
  const p = page('?day=2026-12-23&view=calendar#gfin=' + T + '&keep=1');
  takeGoogleReturn(p.loc, p.hist);
  assert.equal(p.rest(), '?day=2026-12-23&view=calendar&google=error&reason=not_finished#keep=1');
});

test('옛 결과 모양은 건드리지 않고, 폰 앱이 넘긴 드라이브 실패만 자료실 모양으로', () => {
  for (const path of ['?google=connected', '?view=calendar&google=error', '?google=denied&reason=access_denied', '?view=library&drive=connected', '?view=library&drive=error&reason=invalid_state', '#access_token=x', '']) {
    const p = page(path);
    assert.equal(takeGoogleReturn(p.loc, p.hist), null);
    assert.equal(p.seen.length, 0);
  }
  const p = page('?google=error&reason=drive.invalid_state');
  assert.equal(takeGoogleReturn(p.loc, p.hist), null);
  assert.equal(p.rest(), '?view=library&drive=error&reason=invalid_state');
});

test('실패 글: 계정 다름·시간 지남·확인 못 함, 모르는 이유는 지금 글에 맡긴다', () => {
  assert.match(googleReturnText('owner_mismatch'), /계정이 달라서 연결하지 않았어요\. 이 화면에서 다시 연결/);
  assert.equal(googleReturnText('state_used'), '연결 시간이 지났어요. 처음부터 다시 눌러 주세요.');
  assert.equal(googleReturnText('ticket_invalid'), googleReturnText('state_used'));
  assert.match(googleReturnText('not_finished'), /다시 연결/);
  for (const other of ['', 'callback_failed', 'constructor', null]) assert.equal(googleReturnText(other), '');
});

test('순서: 다리 → 표 꺼내기 → 로그인 확인 → 마무리 → 앱 시작. 구글에서 돌아왔을 때만 받는다', () => {
  const loader = readFileSync(new URL('../../app/loader-v2.js', import.meta.url), 'utf8');
  const at = ["import('./calendar-return-bridge.js')", 'takeGoogleReturn()', 'await runtimeReady', 'session.ensure()', 'redirectToLogin();\n    return;', 'finishGoogleReturn(', 'const bootSession='].map(s => loader.indexOf(s));
  assert.ok(at.every((n, i) => n > 0 && (!i || n > at[i - 1])), at.join());
  const when = new RegExp(loader.match(/const googleReturn=\/(.*?)\/\.test/)[1]);
  for (const s of ['#gfin=x', '?google=finish&reason=x', '?view=calendar&google=error']) assert.match(s, when);
  for (const s of ['', '?view=calendar', '?view=calendar&google=connected', '?drive=connected', '#access_token=x']) assert.doesNotMatch(s, when);
});

test('시작하는 다섯 곳이 모두 같은 판정(googlePlatform)으로 폰 앱인지 알린다', async () => {
  const { startGoogleLink, googlePlatform } = await import('../../app/google-link.js');
  const keep = { nav: Object.getOwnPropertyDescriptor(globalThis, 'navigator'), loc: globalThis.location };
  try {
    for (const [userAgent, search, want] of [['Chrome', '', 'web'], ['KPTUAndroid/0.5.62', '', 'android'], ['Chrome', '?native=android', 'android']]) {
      Object.defineProperty(globalThis, 'navigator', { value: { userAgent }, configurable: true });
      for (const kind of ['events', 'tasks']) {
        globalThis.location = { search, href: '' };
        const asked = [];
        await startGoogleLink(kind, { api: async p => { asked.push(p); return { url: 'https://accounts.example.test/' }; } });
        assert.equal(googlePlatform(), want);
        assert.deepEqual(asked, [`/functions/v1/${kind === 'events' ? 'google-calendar' : 'google-tasks'}?action=start&platform=${want}`]);
      }
    }
  } finally { Object.defineProperty(globalThis, 'navigator', keep.nav); if (keep.loc === undefined) delete globalThis.location; else globalThis.location = keep.loc; }
  const read = f => readFileSync(new URL('../../app/' + f, import.meta.url), 'utf8');
  assert.match(read('team.js'), /googleCall\('start',\{params:\{platform:googlePlatform\(\)\}\}\)/);
  for (const f of ['gdrive-photos.js', 'library-upload.js']) assert.match(read(f), /body:\{action:'drive-start', ?platform:googlePlatform\(\)\}/, f);
  assert.match(read('google-tasks.js'), /endpoint\('start'\)\+'&platform='\+platform/);
});
