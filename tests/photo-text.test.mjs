// PHOTO-더하기 ⑤ 사진 속 글자 꺼내기(요청 4180번 ①-5): 앱 다리 말, 메뉴 자리, 글이 밖·기기에 남지 않는 것. 글은 모두 가짜.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {textDone, textWhy, TEXT_WORD} from '../app/photo-text-model.mjs';
import {PHOTO_ACT_TEXT, PHOTO_BAR_MENUS} from '../app/photo-menu-items.mjs';

const read = f => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const KEY = 'k'.repeat(32), PIC = {size: 3, arrayBuffer: async () => new Uint8Array([0, 1, 2]).buffer};
// 앱 다리 흉내. answer(글) → 답할 글(없으면 답하지 않음).
async function phone(answer, {text = true, ua = 'KPTUAndroid/0.5.67', state = null} = {}) {
  const {createPhonePhotos} = await import('../app/phone-photos.js');
  const fns = [], sent = [], tell = data => fns.forEach(f => f({data}));
  const win = {navigator: {userAgent: ua}, document: {baseURI: 'https://app.test/'}, KPTUAppShell: {addEventListener: (_, f) => fns.push(f), postMessage: m => {
    sent.push(m); queueMicrotask(() => { if (m === 'photos:hello') tell('photos:state:' + JSON.stringify(state || {access: 'full', key: KEY, ...(text ? {text: true} : {})})); else { const a = answer?.(m); if (a) tell(a); } });
  }}};
  const p = createPhonePhotos(win); await p.hello(); return {p, sent, tell};
}
const done = (m, o) => 'photos:textdone:' + JSON.stringify({n: Number(m.split(':')[2]), ok: true, text: '', error: '', ...o});

test('답 읽기: 모양이 다르면 버리고, 실패면 글을 넘기지 않는다', () => {
  assert.deepEqual(textDone('{"n":3,"ok":true,"text":"가짜 글\\n둘째","error":""}'), {n: 3, ok: true, text: '가짜 글\n둘째', error: ''});
  assert.deepEqual(textDone('{"n":3,"ok":false,"text":"새는 글","error":"none"}'), {n: 3, ok: false, text: '', error: 'none'});
  assert.equal(textDone('{"n":3,"ok":true,"text":5}').error, 'failed'); assert.equal(textDone('{"ok":true}'), null); assert.equal(textDone('x'), null);
  assert.ok(textWhy('none')); assert.equal(textWhy('failed'), ''); assert.equal(textWhy('stale'), '');
});
test('폰 사진은 번호만, 폰에 없는 사진은 받은 그림을 앱에 넘긴다', async () => {
  const {p, sent} = await phone(m => done(m, {text: '가짜 안내문'}));
  assert.equal(p.canText(), true);
  assert.deepEqual(await p.readText({phoneId: '12'}), {n: 1, ok: true, text: '가짜 안내문', error: ''});
  assert.equal((await p.readText({blob: PIC})).ok, true);
  assert.deepEqual(sent.slice(1), ['photos:text:1:id:12', 'photos:text:2:data:AAEC']);
  assert.equal((await p.readText({phoneId: 'x'})).error, 'none'); assert.equal((await p.readText({blob: {size: 9e6}})).error, 'big'); assert.equal(sent.length, 3);
});
test('옛 앱·플레이 판·브라우저는 모른다: 메뉴 줄도 부탁도 없다', async () => {
  for (const o of [{text: false}, {state: {access: 'none', off: true, text: true}}, {ua: 'Chrome'}]) { const {p, sent} = await phone(null, o); assert.equal(p.canText(), false); assert.equal((await p.readText({phoneId: '1'})).error, 'old'); assert.ok(sent.every(m => m === 'photos:hello')); }
});
test('앞 사진을 읽는 중이면 다시 부탁하고, 앞 부탁의 늦은 답은 새 사진 글이 되지 않는다', async () => {
  let n = 0; const {p, sent} = await phone(m => (++n === 1 ? done(m, {ok: false, error: 'busy'}) : done(m, {text: '둘째 부탁'})));
  assert.equal((await p.readText({phoneId: '1'})).text, '둘째 부탁'); assert.equal(sent.filter(m => m.startsWith('photos:text:')).length, 2);
  const q = await phone(m => (m.endsWith(':id:1') ? '' : done(m, {text: '새 사진'})));
  const first = q.p.readText({phoneId: '1'}); await Promise.resolve(); const second = q.p.readText({phoneId: '2'});
  q.tell(done('photos:text:1:id:1', {text: '옛 사진'}));
  assert.equal((await first).error, 'stale'); assert.equal((await second).text, '새 사진');
});
test("메뉴: 크게 보기 [메뉴] 맨 위 '정보' 앞 한 줄, 여덟 줄 안쪽. 고르기·우클릭 메뉴는 그대로", () => {
  assert.equal(PHOTO_ACT_TEXT.text, '글자 꺼내기'); assert.deepEqual(PHOTO_BAR_MENUS.viewBar.more.slice(0, 2), ['text', 'detail']); assert.ok(PHOTO_BAR_MENUS.viewBar.more.length <= 8);
  assert.ok(!PHOTO_BAR_MENUS.selectBar.more.includes('text'));
  assert.match(read('app/photos.js'), /case 'text': return \{hidden: !\(on && recordOn\(\) && phone\.canText\(\) && !inTrash && group\.length === 1 && !group\[0\]\.video\)\};/);
});
test('읽은 글은 화면에만: 서버·AI·기기 저장·로그로 가는 길이 없고, 노트는 [노트로]가 부르는 한 곳에서만', () => {
  const src = read('app/photo-text.js').replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(src + read('app/photo-text-model.mjs').replace(/^\s*\/\/.*$/gm, ''), /localStorage|sessionStorage|indexedDB|console\.|fetch\(|rt\.api|functions\/v1/);
  assert.doesNotMatch(src, /innerHTML = [^;]*(?:text\b(?!:)|got\.text)/); assert.match(src, /box\.textContent = text;/); // 읽은 글은 글자로만 그린다
  assert.equal((src.match(/createNoteDoc\(/g) || []).length, 1); assert.equal((src.match(/toNote\(/g) || []).length, 3); // 정의 · [노트로] · [다시]
  assert.ok(Object.values(TEXT_WORD).every(w => [...w].length <= 20));
});
