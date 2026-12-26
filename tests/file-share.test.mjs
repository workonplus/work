import test from 'node:test';
import assert from 'node:assert/strict';
import {shareFile, shareFileByApp, FILE_SHARE_TEXT as T} from '../app/file-share.js';
// 요청 5274: 파일 [공유](드라이브·업무 자료 공용). 이름·내용은 가짜.
const said = () => { const out = []; return {out, say: t => out.push(t)}; };
const bytes = (n = 5) => new Blob([new Uint8Array(n)], {type: 'application/octet-stream'});
const app = (reply = 'shared', ready = true) => ({sent: [], ready: async () => ready, async share(list) { this.sent.push(...list.map(x => x.file)); return reply; }});

test('폰 앱: 한글 파일을 받아 앱 공유 창으로, 준비 글은 끝나면 지운다', async () => {
  const a = app(), s = said();
  assert.equal(await shareFile({key: 'd1', name: '가상 보고.hwp', size: 5}, async () => bytes(), s.say, {nav: {}, app: a}), 'shared');
  assert.equal(a.sent[0].name, '가상 보고.hwp');
  assert.deepEqual(s.out, [T.wait, '']);
});
test('폰 앱: 못 보내는 종류·너무 큰 파일은 받지 않고, 옛 앱·바쁨·실패는 까닭을 말한다', async () => {
  let got = 0; const get = async () => { got++; return bytes(); };
  for (const [file, want] of [[{name: '가상.zip', size: 5}, T.kind], [{name: '가상.pdf', size: 61 * 1024 * 1024}, T.big]]) {
    const s = said(); await shareFileByApp(file, get, s.say, {app: app()}); assert.deepEqual(s.out, [want]);
  }
  assert.equal(got, 0);
  const old = said(); assert.equal(await shareFile({name: '가상.pdf'}, get, old.say, {nav: {}, app: app('shared', false)}), 'failed'); assert.deepEqual(old.out, [T.fail]); assert.equal(got, 0);
  for (const [reply, want] of [['busy', T.busy], ['failed', T.fail]]) { const s = said(); await shareFile({name: '가상.pdf'}, get, s.say, {nav: {}, app: app(reply)}); assert.equal(s.out.at(-1), want); }
});
test('폰 브라우저: 기기 공유 창. 닫으면 조용히, 누른 효력이 끝났으면 다시 누를 때 받지 않고 연다(1분, 같은 파일만)', async () => {
  let got = 0, mode = 'NotAllowedError'; const files = [];
  const nav = {canShare: () => true, share: async d => { files.push(d.files[0]); if (mode) throw Object.assign(new Error(), {name: mode}); }};
  const get = async () => { got++; return bytes(); }, s = said(), file = {key: 'd1', name: '가상.pdf', size: 5};
  assert.equal(await shareFile(file, get, s.say, {nav, now: () => 0}), 'again');
  assert.equal(s.out.at(-1), T.again);
  mode = '';
  assert.equal(await shareFile(file, get, s.say, {nav, now: () => 1000}), 'shared');
  assert.equal(got, 1); assert.equal(files[1].type, 'application/pdf');
  mode = 'NotAllowedError'; await shareFile(file, get, s.say, {nav, now: () => 0}); mode = 'AbortError';
  assert.equal(await shareFile({...file, key: 'd2'}, get, s.say, {nav, now: () => 1000}), 'closed');
  assert.equal(got, 3); assert.equal(s.out.at(-1), '');
  assert.equal(await shareFile({key: 'd3', name: '가상.hwp'}, get, s.say, {nav: {...nav, canShare: () => false}}), 'kind');
});
