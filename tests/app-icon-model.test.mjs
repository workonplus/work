// BRAND-복둥닷컴 ②: 고른 앱 아이콘(app/app-icon-model.mjs) — 값·색·저장 모양·폰 앱에 보내는 글. 저장은 view-prefs.js 한 길.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {APP_BGS, APP_FACES, DEFAULT_ICON, bgLocked, colorOf, iconOf, iconText, isDefaultIcon, phoneCanIcon, phoneIconMessage, storedIcon} from '../app/app-icon-model.mjs';
import {APP_ICON_BGS, APP_ICON_FACES, createViewPrefs, parsePrefs, validValue} from '../app/view-prefs.js';

test('그림 일곱·바탕 여섯과 색은 사용자 결정 그대로, 저장 허용 값과 같다', () => {
  assert.deepEqual(APP_FACES.map(f => f.id), APP_ICON_FACES);
  assert.deepEqual(APP_BGS.map(b => b.id), APP_ICON_BGS);
  assert.deepEqual(Object.fromEntries(APP_FACES.map(f => [f.id, f.own])), {'00': '#6d8d66', '01': '#1e3b2a', '02': '#fef2e0', '03': '#101d37', '04': '#4f6f96', '05': '#2a2b31', '06': '#af5f50'});
  assert.deepEqual(APP_BGS.map(b => b.hex), [undefined, '#2b2f36', '#6d8d66', '#5e6240', '#a07c45', '#5b4030']);
  for (const f of APP_FACES) assert.ok(existsSync(new URL('../app/' + f.src, import.meta.url)), f.src);
});
test('기본은 그림 00 + 먹색이고 저장하지 않는다. 모르는 값은 기본', () => {
  assert.deepEqual(DEFAULT_ICON, {face: '00', bg: 'ink'});
  for (const v of [undefined, null, {}, {face: '09', bg: 'ink'}, {face: '01'}, 'x']) assert.deepEqual(iconOf(v), DEFAULT_ICON);
  assert.equal(storedIcon(DEFAULT_ICON), null);
  assert.ok(isDefaultIcon(null));
  assert.deepEqual(storedIcon({face: '04', bg: 'own', x: 1}), {face: '04', bg: 'own'});
});
test('그림 02는 크림 바탕 하나뿐, 나머지는 고른 바탕색', () => {
  for (const b of APP_BGS) assert.equal(colorOf('02', b.id), '#fef2e0');
  assert.equal(colorOf('04', 'own'), '#4f6f96'); assert.equal(colorOf('04', 'khaki'), '#5e6240');
  assert.deepEqual(APP_FACES.map(f => bgLocked({face: f.id, bg: 'ink'})), [false, false, true, false, false, false, false]);
  assert.equal(iconText(null), '강아지 1 · 먹색'); assert.equal(iconText({face: '02', bg: 'green'}), '강아지 3');
});
test('폰 앱: 할 수 있다는 답을 받은 때만, 보내는 글은 이름 app-icon과 face·bg', () => {
  assert.equal(phoneIconMessage({face: '04', bg: 'own'}), 'app-icon:set:{"face":"04","bg":"own"}');
  assert.equal(phoneIconMessage({face: '02', bg: 'green'}), 'app-icon:set:{"face":"02","bg":"own"}');
  for (const v of ['app-icon:state:{"face":"00","bg":"ink"}', 'app-icon:state:ok']) assert.ok(phoneCanIcon(v), v);
  for (const v of ['app-icon:state:none', 'app-icon:state', 'words:state:none', '', null, {}]) assert.ok(!phoneCanIcon(v), String(v));
});
test('저장 모양: 두 칸이 다 맞는 값만, 틀린 저장값은 그 칸만 버린다', () => {
  for (const face of APP_ICON_FACES) for (const bg of APP_ICON_BGS) assert.ok(validValue('app_icon', {face, bg}));
  for (const v of [null, {}, {face: '04'}, {bg: 'own'}, {face: '07', bg: 'own'}, {face: 4, bg: 'own'}, {face: '04', bg: '#2b2f36'}, {face: '04', bg: 'own', x: 1}, ['04', 'own'], '04']) assert.equal(validValue('app_icon', v), false, JSON.stringify(v));
  assert.deepEqual(parsePrefs({app_icon: {face: '99', bg: 'own'}, theme: 'navy'}), {theme: 'navy'});
});

// 저장 실패: 거절(400)이든 끊김이든 앞서 고른 값으로 되돌리고 알린다. 다른 칸은 전처럼 잃지 않고 다시 보낸다.
function rig({row = {}, patch}) {
  const events = [], timers = [], sent = [];
  globalThis.window = {dispatchEvent: e => events.push(e)};
  const api = async (path, o = {}) => { if (o.method !== 'PATCH') return [{view_prefs: structuredClone(row)}]; sent.push(o.body.view_prefs); return patch(o.body.view_prefs); };
  const prefs = createViewPrefs({runtime: () => ({api, context: {read: () => ({user: {id: 'u1'}})}}), storage: () => null, setTimer: fn => (timers.push(fn), timers.length), clearTimer: () => {}, onRefused: () => {}});
  return {prefs, events, sent, rejected: () => events.filter(e => e.type === 'kptu:view-prefs-rejected').map(e => e.detail.paths)};
}
const fail = status => () => { throw Object.assign(new Error('x'), {status}); };
test('끊김: 아이콘만 앞서 고른 것으로 되돌리고, 같이 바꾼 다른 칸은 남아 다시 보낸다', async () => {
  let up = false;
  const r = rig({row: {app_icon: {face: '03', bg: 'own'}}, patch: v => { if (!up) fail(503)(); return [{view_prefs: v}]; }});
  await r.prefs.load();
  r.prefs.set('theme', 'navy');
  r.prefs.set('app_icon', {face: '05', bg: 'green'}, {rejectable: true, undoOnFail: true});
  await r.prefs.flush();
  assert.deepEqual(r.prefs.get('app_icon'), {face: '03', bg: 'own'});
  assert.equal(r.prefs.get('theme'), 'navy');
  assert.deepEqual(r.rejected(), [['app_icon']]);
  up = true;
  await r.prefs.flush();
  assert.deepEqual(r.sent.at(-1), {app_icon: {face: '03', bg: 'own'}, theme: 'navy'}, '되돌린 아이콘은 나중에 몰래 저장되지 않는다');
});
test('거절(DB 적용 전 400): 앞서 고른 것으로 되돌리고 알린다', async () => {
  const r = rig({patch: v => ('app_icon' in (v || {}) ? fail(400)() : [{view_prefs: v}])});
  await r.prefs.load();
  r.prefs.set('app_icon', {face: '05', bg: 'green'}, {rejectable: true, undoOnFail: true});
  await r.prefs.flush();
  assert.equal(r.prefs.get('app_icon'), undefined);
  assert.deepEqual(r.rejected(), [['app_icon']]);
});
test('켤 때: 화면 공개 전에 입히고, 고른 적 없으면 아이콘 파일을 받지 않는다', () => {
  const loader = readFileSync(new URL('../app/loader-v2.js', import.meta.url), 'utf8'), vp = readFileSync(new URL('../app/view-prefs.js', import.meta.url), 'utf8');
  assert.match(loader, /await m\.viewPrefs\.load\(\);await Promise\.all\(\[m\.showSavedIcon\(\),m\.showBackupAsk\(\)\]\);return m\.viewPrefs/);
  assert.match(vp, /export function showSavedIcon\(\) \{\n  if \(!viewPrefs\.get\('app_icon'\)\) return null;/);
});
