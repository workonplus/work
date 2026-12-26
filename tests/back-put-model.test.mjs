// APP-뒤에서올리기 ②(요청 4226 ②): [파일] 이 폰 → 클라우드 올리기를 폰 앱 뒤에서 올리기에 맡기는 계산·다리.
// 화면은 '무엇을 어디로'만 넘기고(바이트·토큰·이어 올리기 주소 없음), 앱이 알려 준 묶음 상태로 전송 줄을 그린다. 시험 자료는 모두 지어낸 값이다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {putItems, putChunks, putMerge, putStrip, putDoneText, putReasonText, PUT_MAX, PUT_BIG, PUT_BIG_MAX} from '../app/back-put-model.mjs';
import {createPutGroups} from '../app/files-put-groups.mjs';
import {createAppUpload} from '../app/app-upload.js';

const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; wv) Chrome/141.0 Mobile Safari/537.36 KPTUAndroid/0.5.57';
const BATCH = 'abcdefghijklmnop_-012345';
const SID = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
const row = (i, over = {}) => ({source: 'ph', item_id: `DCIM/Camera/가짜${i}.jpg`, name: `가짜${i}.jpg`, size_bytes: 10 + i, ...over});
const job = (over = {}) => ({id: BATCH, mode: 'copy', total: 4, done: 1, failed: 0, left: 3, state: 'run', reason: '', first: '', sent: 50, size: 200,
  sids: [SID], moved: [], dirs: ['DCIM/Camera'], ...over});

test('putItems: 폰 파일 줄 → 앱에 넘길 칸(경로·크기·받을 클라우드 폴더). 모양이 틀린 줄이 하나라도 있으면 null(지금 길)', () => {
  assert.deepEqual(putItems([row(1), row(2)], {source: 'od', parent: 'OD!F'}), [
    {path: 'DCIM/Camera/가짜1.jpg', size: 11, source: 'od', to: 'OD!F'},
    {path: 'DCIM/Camera/가짜2.jpg', size: 12, source: 'od', to: 'OD!F'},
  ]);
  // 맨 위 폴더는 to 없음, 200MB 넘는 것은 big(사람이 이미 [그래도 업로드]를 고른 뒤에만 부른다).
  assert.deepEqual(putItems([row(0, {size_bytes: PUT_BIG + 1})], {source: 'gd', parent: null}), [{path: 'DCIM/Camera/가짜0.jpg', size: PUT_BIG + 1, source: 'gd', big: true}]);
  for (const bad of [row(1, {is_folder: true}), row(1, {size_bytes: null}), row(1, {size_bytes: 1.5}), row(1, {size_bytes: PUT_BIG_MAX + 1}), row(1, {item_id: ''})]) {
    assert.equal(putItems([row(0), bad], {source: 'od'}), null);
  }
  assert.equal(putItems([row(1)], {source: 'ph'}), null);
  // 폴더째: 파일마다 화면이 먼저 만든 클라우드 하위 폴더로. 받을 폴더를 모르면 null.
  const at = {'DCIM/Camera/가짜1.jpg': 'SUB!1', 'DCIM/Camera/가짜2.jpg': 'SUB!2'};
  assert.deepEqual(putItems([row(1), row(2)], {source: 'od', parent: 'TOP'}, r => at[r.item_id]).map(x => x.to), ['SUB!1', 'SUB!2']);
  assert.equal(putItems([row(1), row(3)], {source: 'od'}, r => at[r.item_id]), null);
  assert.equal(putItems([], {source: 'od'}), null);
  assert.equal(putItems(Array.from({length: PUT_MAX + 1}, (_, i) => row(i)), {source: 'od'}), null);
});

test('putStrip: 올리는 중인 묶음만 더해 한 줄 · 막대는 보낸 바이트', () => {
  assert.equal(putStrip([]), null);
  assert.equal(putStrip([job({state: 'done'}), job({state: 'stopped'})]), null);
  const s = putStrip([job(), job({id: 'x', total: 8, done: 2, failed: 1, sent: 150, size: 200})]);
  assert.equal(s.text, '파일 5/12 클라우드로 올리는 중');
  assert.equal(putStrip([job({mode: 'move'})]).text, '파일 2/4 클라우드로 옮기는 중');
  assert.equal(s.percent, 50);
  assert.match(s.note, /앱을 나가도/);
});

test('putDoneText: 끝·일부 실패·옮기기 원본 못 보냄·멈춤 — 실제 까닭', () => {
  assert.deepEqual(putDoneText(job({state: 'done', done: 4, left: 0})), {text: '클라우드로 파일 4개를 올렸어요', note: '', error: false});
  assert.equal(putDoneText(job({state: 'done', mode: 'move', done: 4, left: 0})).text, '클라우드로 파일 4개를 옮겼어요');
  const part = putDoneText(job({state: 'done', mode: 'move', done: 3, failed: 1, left: 0, first: 'changed'}), {kept: 2});
  assert.equal(part.text, '클라우드로 파일 4개 중 1개를 올리지 못했어요');
  assert.equal(part.note, '그사이 폰 파일이 바뀌었어요 · 폰 원본 2개는 그대로 두었어요');
  assert.equal(part.error, true);
  const stop = putDoneText(job({state: 'stopped', reason: 'network', left: 2}));
  assert.equal(stop.text, '클라우드로 업로드가 멈췄어요(2개 남음)');
  assert.match(stop.note, /^인터넷이 끊겨 있어요 · 앱을 다시 열면/);
  assert.doesNotMatch(putReasonText('server'), /인터넷/);
  // 폴더째 옮기기는 하나라도 못 올리면 원본 모두 그대로.
  const whole = putDoneText(job({state: 'done', mode: 'move', whole: true, done: 3, failed: 1, left: 0, first: 'missing'}));
  assert.equal(whole.text, '클라우드로 파일 4개 중 1개를 올리지 못했어요');
  assert.equal(whole.note, '폰에서 파일을 찾지 못했어요 · 폰 원본은 모두 그대로 두었어요');
});

// 지어낸 앱 다리: 'put'을 아는 앱(kinds), 위젯 로그인(on).
function fakeApp({on = true, kinds = ['meeting', 'down', 'put'], puts = [], fail = '', failAt = 0} = {}) {
  const sent = [], listeners = [];
  let n = 0;
  const say = data => setTimeout(() => listeners.forEach(fn => fn({data})), 0);
  const bridge = {
    postMessage(m) {
      m = String(m); sent.push(m);
      if (m === 'up:hello') return say(`up:state:${JSON.stringify({v: 2, on, login: true, kinds, jobs: [], downs: [], puts})}`);
      if (m.startsWith('up:put:')) {
        n++;
        const no = fail && (!failAt || n >= failAt);
        // 묶음 id는 맡길 때마다 다르게(앞 18자 + 번호 6자리 — 24자 묶음 이름 모양).
        const id = n === 1 ? BATCH : BATCH.slice(0, 18) + String(n).padStart(6, '0');
        return say(no ? `up:ack:{"ok":false,"step":"put","error":"${fail}"}` : `up:ack:{"ok":true,"step":"put","error":"","id":"${id}"}`);
      }
    },
    addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
  };
  return {sent, say, up: createAppUpload({navigator: {userAgent: ANDROID}, KPTUAppShell: bridge}, {helloMs: 50, stepMs: 200})};
}
const tick = (ms = 5) => new Promise(r => setTimeout(r, ms));

test('다리: 올리기는 사람이 누른 것(confirm)·경로·크기·폴더 id만 넘기고, 앱이 알려 준 묶음·서버 줄 id를 그대로 돌려준다', async () => {
  const app = fakeApp({puts: [job()]});
  assert.equal(await app.up.ready(), true);
  assert.equal(app.up.canPut(), true);
  assert.deepEqual(app.up.puts().map(j => j.id), [BATCH]);
  assert.deepEqual([...app.up.putJobIds()], [SID]);
  const items = putItems([row(1)], {source: 'od', parent: 'OD!F'});
  assert.deepEqual(await app.up.put({mode: 'move', items}), {ok: true, id: BATCH});
  const msg = app.sent.find(m => m.startsWith('up:put:'));
  assert.deepEqual(JSON.parse(msg.slice('up:put:'.length)), {mode: 'move', whole: false, confirm: true, items});
  await app.up.put({mode: 'move', whole: true, items});
  assert.equal(JSON.parse(app.sent.filter(m => m.startsWith('up:put:')).at(-1).slice('up:put:'.length)).whole, true);
  assert.doesNotMatch(msg, /token|Bearer|access|https?:/i);
  const seen = [];
  app.up.onPut(j => seen.push(j.state));
  app.say(`up:pjob:${JSON.stringify(job({state: 'done', left: 0, done: 4, mode: 'move', moved: ['DCIM/Camera/가짜1.jpg'], sids: []}))}`);
  await tick();
  assert.deepEqual(seen, ['done']);
  assert.deepEqual(app.up.puts()[0].moved, ['DCIM/Camera/가짜1.jpg']);
  assert.equal(app.up.putJobIds().size, 0);
  assert.equal(app.up.putSeen(BATCH), true);
  assert.ok(app.sent.includes(`up:pseen:${BATCH}`));
  assert.equal(app.up.puts().length, 0);
  // 모양이 틀린 알림은 버리고, 서버 줄 id는 uuid만.
  app.say('up:pjob:{"id":"../x","state":"run"}');
  app.say(`up:pjob:${JSON.stringify(job({sids: ['x', SID]}))}`);
  await tick();
  assert.deepEqual(app.up.puts()[0].sids, [SID]);
});

test('다리: 옛 앱(kinds에 put 없음)·위젯 로그인 없음·앱 거절이면 맡기지 않는다', async () => {
  const old = fakeApp({kinds: ['meeting', 'down']});
  await old.up.ready();
  assert.equal(old.up.canPut(), false);
  assert.deepEqual(await old.up.put({mode: 'copy', items: [{}]}), {ok: false, error: 'off'});
  const off = fakeApp({on: false});
  await off.up.ready();
  assert.deepEqual(await off.up.put({mode: 'copy', items: [{}]}), {ok: false, error: 'off'});
  const denied = fakeApp({fail: 'permission'});
  await denied.up.ready();
  assert.deepEqual(await denied.up.put({mode: 'copy', items: [{}]}), {ok: false, error: 'permission'});
  const ok = fakeApp();
  await ok.up.ready();
  assert.deepEqual(await ok.up.put({mode: 'delete', items: [{}]}), {ok: false, error: 'off'});
  assert.deepEqual(await ok.up.put({mode: 'copy', items: Array(PUT_MAX + 1).fill({})}), {ok: false, error: 'too_many'});
  const pc = createAppUpload({navigator: {userAgent: 'Mozilla/5.0 Chrome/141.0'}}, {helloMs: 20});
  assert.equal(pc.canPut(), false);
});

test('[파일] 이 폰 → 클라우드는 먼저 폰 앱에 맡기고, 앱이 올리는 서버 줄은 목록에서 빼되 끝내지 않는다', () => {
  const src = read('app/files.js'), up = read('app/files-upload.js');
  assert.match(src, /async function phoneToCloud[\s\S]{0,200}if \(await uploads\.putHand\(files, dest, mode\)\) return;/);
  // 묻기(같은 이름·200MB)는 지금 길과 같은 한 곳(upChoose).
  assert.match(up, /async function putHand[\s\S]*?await upChoose\(/);
  assert.match(up, /async function uploadFiles[\s\S]*?await upChoose\(files, dest\)/);
  assert.match(src, /if \(appPut\.has\(j\?\.id\)\) return false;/);
  assert.match(src, /if \(how === 'drop' && appUnknown\) return false;/);
  assert.match(src, /putStrip\(uploads\.putViews\(\)\)/);
  // 옮기기 원본은 무리가 내어 준 것(take)만 지금 길(trashOriginals)로.
  assert.match(up, /gone = groups\.take\(g\);[\s\S]*?trashOriginals\(PH, gone/);
  // 폴더째(treeUp)도 이 폰 폴더면 폴더를 만든 뒤 한 무리로 맡긴다(200개가 넘어도).
  assert.match(src, /if \(f\.source === PH && rows\.length\) \{\s*const handed = await uploads\.putTree\(mode, rows, dest, at => map\.get\(at\)\);/);
  assert.match(up, /groups\.start\(\{mode, tree: true, chunks\}\)/);
  assert.doesNotMatch(src + up + read('app/files-put-groups.mjs'), new RegExp(['local', 'session'].map(w => w + 'Stor' + 'age').join('|')));
});

// FIX4561: 이 폰에서 200개를 넘게 고르면 200개씩 나눠 차례로 맡겨 빠짐없이 올리고, 전송 줄·끝 알림은 전체 수로.
const handIn = async (app, count, mode = 'copy') => {
  const chunks = putChunks(Array.from({length: count}, (_, i) => row(i)), {source: 'od', parent: 'OD!F'});
  const gs = createPutGroups({put: p => app.up.put(p), puts: () => app.up.puts(), seen: id => app.up.putSeen(id), wait: () => Promise.resolve()});
  const r = await gs.start({mode, chunks});
  const got = {error: r.error, ids: r.ok ? [...r.group.ids.keys()] : [], left: r.ok ? gs.rest(r.group) : count};
  got.handed = count - got.left;
  const sentItems = app.sent.filter(m => m.startsWith('up:put:')).map(m => JSON.parse(m.slice('up:put:'.length)).items);
  return {chunks, got, sentItems};
};

test('putChunks: 200개씩 나눔 · 200개는 한 묶음 그대로 · 모양이 틀리면 null', () => {
  const dest = {source: 'od', parent: 'OD!F'};
  const rows = n => Array.from({length: n}, (_, i) => row(i));
  assert.deepEqual(putChunks(rows(200), dest), [putItems(rows(200), dest)]);
  assert.deepEqual(putChunks(rows(201), dest).map(c => c.length), [200, 1]);
  assert.deepEqual(putChunks(rows(450), dest).map(c => c.length), [200, 200, 50]);
  assert.equal(putChunks(rows(2500), dest).length, 13); // FOLDER147: 전체 수 한도 없음
  assert.equal(putChunks([...rows(300), row(1, {is_folder: true})], dest), null);
  assert.equal(putChunks([], dest), null);
});

for (const count of [200, 201, 450]) {
  test(`가짜 폰 앱: ${count}개 고르기 → 모두 맡김(빠짐·겹침 없음)`, async () => {
    const app = fakeApp();
    assert.equal(await app.up.ready(), true);
    const {got, sentItems} = await handIn(app, count);
    assert.equal(got.error, '');
    assert.equal(got.handed, count);
    assert.equal(got.left, 0);
    assert.equal(got.ids.length, Math.ceil(count / PUT_MAX));
    assert.equal(new Set(got.ids).size, got.ids.length);
    assert.equal(sentItems.length, Math.ceil(count / PUT_MAX));
    assert.ok(sentItems.every(items => items.length <= PUT_MAX));
    const paths = sentItems.flat().map(x => x.path);
    assert.equal(paths.length, count);
    assert.equal(new Set(paths).size, count);
    assert.deepEqual(paths, Array.from({length: count}, (_, i) => `DCIM/Camera/가짜${i}.jpg`));
  });
}

test('가짜 폰 앱: 둘째 묶음이 거절되면 맡긴 수·남은 수·까닭을 그대로 돌려준다(한 줄 안내용)', async () => {
  const app = fakeApp({fail: 'busy', failAt: 2});
  await app.up.ready();
  const {got} = await handIn(app, 450);
  assert.deepEqual({handed: got.handed, left: got.left, error: got.error, ids: got.ids.length}, {handed: 200, left: 250, error: 'busy', ids: 1});
  const none = fakeApp({fail: 'permission'});
  await none.up.ready();
  assert.equal((await handIn(none, 201)).got.handed, 0);
});

test('putStrip·putMerge: 나눠 맡긴 무리는 전체 수 기준 · 끝 알림은 한 번에', () => {
  const a = job({id: 'A', total: 200, done: 200, left: 0, state: 'done', sent: 200, size: 200});
  const b = job({id: 'B', total: 200, done: 50, left: 150, sent: 50, size: 200});
  const c = job({id: 'C', total: 50, done: 0, left: 50, sent: 0, size: 50});
  // 먼저 끝난 A도 더해 '파일 251/450'(묶음 없이 보면 51/250).
  assert.equal(putStrip([putMerge([a, b, c])]).text, '파일 251/450 클라우드로 올리는 중');
  // 아직 맡기지 않은 것이 있으면 앱을 닫지 말라고 알린다.
  assert.match(putStrip([{...putMerge([a, b, c]), rest: 50}]).note, /뒤 50개는 앱을 열어 두세요/);
  assert.equal(putStrip([a, b, c]).text, '파일 51/250 클라우드로 올리는 중');
  const all = putMerge([a, {...b, done: 200, left: 0, state: 'done'}, {...c, done: 49, failed: 1, left: 0, state: 'done', first: 'missing'}]);
  assert.deepEqual({total: all.total, done: all.done, failed: all.failed, state: all.state}, {total: 450, done: 449, failed: 1, state: 'done'});
  assert.equal(putDoneText(all).text, '클라우드로 파일 450개 중 1개를 올리지 못했어요');
  assert.equal(putDoneText(putMerge([a, {...b, done: 200, left: 0, state: 'done'}, {...c, done: 50, left: 0, state: 'done'}])).text, '클라우드로 파일 450개를 올렸어요');
  const stop = putMerge([a, {...b, state: 'stopped', reason: 'network'}, c]);
  assert.equal(stop.state, 'stopped');
  assert.equal(putDoneText(stop).text, '클라우드로 업로드가 멈췄어요(200개 남음)');
  assert.equal(putMerge([a]), a);
});
