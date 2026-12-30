import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {phoneState, phoneDone, phoneTrashList, phoneTrashSub, phoneTrashFrom, phoneTrashIdOk, phoneAppTrashAsk, phoneAppTrashDoneText, phoneWriteText, PHONE_FOLDER_LEFT_NOTE} from '../app/phone-files-model.mjs';
import {createPhoneFiles} from '../app/phone-files.js';
// PHONE-폴더휴지통(사용자 결정 2026-11-30, 폰 앱 0.5.35+): 이 폰 폴더 [삭제] = 폴더째 앱 휴지통의 화면 쪽 계산·다리.
const KEY = 'abcdefghijklmnopqrstuvwxyzABCDEF';
const ID = '1764000000000-0a1b2c3d';

test('다리 상태 apptrash · 끝 답 ids(모양 맞는 id만)', () => {
  assert.equal(phoneState(`pfiles:state:{"v":2,"write":true,"apptrash":true,"can":true,"all":true,"key":"${KEY}"}`).apptrash, true);
  assert.equal(phoneState(`pfiles:state:{"v":2,"write":true,"can":true,"all":true,"key":"${KEY}"}`).apptrash, false, '옛 앱');
  assert.deepEqual(phoneDone(`pfiles:done:{"ok":true,"op":"apptrash","count":1,"ids":["${ID}","../x","Download/a"]}`).ids, [ID]);
  for (const bad of ['', '../a', '1764000000000-0A1B2C3D', '176400000000-0a1b2c3d', `${ID}/..`, null]) assert.equal(phoneTrashIdOk(bad), false, String(bad));
});

test('휴지통 목록 글 → 줄(모양 틀린 줄은 빼고), 둘째 줄 글', () => {
  const t = phoneTrashList(`pfiles:trash:${JSON.stringify({days: 30, items: [
    {id: ID, n: '가짜모음', from: 'Download/가짜', at: 1, c: 7, left: 3},
    {id: '1764000000001-11111111', n: '맨위', from: '', at: 2, c: 0, left: 0},
    {id: 'bad', n: 'x', from: '', c: 1, left: 1},
    {id: '1764000000002-22222222', n: 'a/b', from: '', c: 1, left: 1},
    {id: '1764000000003-33333333', n: '숨은곳', from: '.복둥닷컴 휴지통', c: 1, left: 99},
  ]})}`);
  assert.equal(t.days, 30);
  assert.deepEqual(t.items.map(x => x.name), ['가짜모음', '맨위', '숨은곳']);
  assert.equal(t.items[2].from, '', '다리 경로 규칙 밖 원래 자리는 맨 위로');
  assert.equal(t.items[2].left, 30, '남은 날은 30일까지');
  assert.equal(phoneTrashSub(t.items[0]), 'Download › 가짜 · 7개 · 3일 남음');
  assert.equal(phoneTrashSub(t.items[1]), '맨 위 · 0개 · 오늘 비움');
  assert.equal(phoneTrashFrom(''), '맨 위');
  assert.equal(phoneTrashList('pfiles:done:{}'), null);
  assert.equal(phoneTrashList('pfiles:trash:{깨짐'), null);
});

test('묻는 글·끝 알림(시안 ①): 폴더째 휴지통 · 30일 뒤 비움, 옛 안내 글은 쓰지 않음', () => {
  const one = phoneAppTrashAsk({folders: ['가짜모음']});
  assert.equal(one.text, "'가짜모음' 폴더를 삭제할까요?");
  assert.match(one.note, /휴지통에서 30일 안에 원래 자리로 복구/);
  assert.ok(!one.note.includes(PHONE_FOLDER_LEFT_NOTE));
  assert.equal(phoneAppTrashAsk({folders: ['가', '나'], files: 2}).text, '폴더 2개와 파일 2개를 삭제할까요?');
  assert.equal(phoneAppTrashDoneText({names: ['가짜모음']}), "'가짜모음' 폴더를 휴지통으로 · 30일 뒤 비움");
  assert.equal(phoneAppTrashDoneText({names: ['가', '나'], failed: 1}), '폴더 2개를 휴지통으로 · 30일 뒤 비움 · 1개 못 함');
  assert.equal(phoneWriteText('keep'), '폰 기본 폴더(DCIM·Download 등)는 삭제하지 않아요');
});

test('다리: pfiles:trash 답을 보낸 차례대로 받는다(앞 부름을 버리지 않음), 옛 앱은 null', async () => {
  const sent = [], listeners = [];
  const win = {navigator: {userAgent: 'KPTUAndroid/0.5.35'}, KPTUAppShell: {postMessage: m => sent.push(m), addEventListener: (t, fn) => listeners.push(fn)}};
  const ph = createPhoneFiles(win);
  const tell = data => listeners.forEach(fn => fn({data}));
  assert.equal(await ph.trashList(), null, '상태를 모르면 묻지 않음');
  tell(`pfiles:state:{"v":2,"write":true,"apptrash":true,"can":true,"all":true,"key":"${KEY}"}`);
  const a = ph.trashList(), b = ph.trashList();
  assert.deepEqual(sent.filter(m => m === 'pfiles:trash'), ['pfiles:trash', 'pfiles:trash']);
  tell(`pfiles:trash:{"days":30,"items":[]}`);
  tell(`pfiles:trash:{"days":30,"items":[{"id":"${ID}","n":"가","from":"","at":1,"c":1,"left":30}]}`);
  assert.equal((await a).items.length, 0);
  assert.equal((await b).items.length, 1);
});

test('화면: 옛 앱 안내 글(PHONE_FOLDER_LEFT_NOTE)은 apptrash가 없는 길에서만', () => {
  const src = readFileSync(new URL('../app/files.js', import.meta.url), 'utf8');
  const i = src.indexOf("phone.state.apptrash === true) { await phoneAppTrashRows");
  assert.ok(i > 0, '폴더가 있고 앱 휴지통을 알면 먼저 그 길로');
  const fn = src.slice(src.indexOf('async function phoneAppTrashRows'), src.indexOf('// 잘라 붙이기·복사해 붙이기'));
  assert.ok(!fn.includes('PHONE_FOLDER_LEFT_NOTE') && !fn.includes('treeWalk') && !fn.includes("op: 'rmdir'"), '폴더째 길은 안을 읽지 않고 옛 안내도 없다');
});
