import {test} from 'node:test';
import {PHOTO_BAR_MENUS} from '../app/photo-menu-items.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {keptItem, keptItems, keptFilter, keptInFolder, keptMerge, deletePlan, deleteChoices, keepLogRows, keptIdsFor, folderKey, twinPairs, backupSplit, gateText} from '../app/photo-keep-model.mjs';
import {createPhonePhotos, restoreType} from '../app/phone-photos.js';
import {sortCompare} from '../app/photos-model.mjs';

// S48-17 PHOTO-삭제두갈래(요청함 11/01 00:27): 비운 사진 목록 섞기·삭제 두 갈래 계획·되돌리기 다리 말. 모두 지어낸 자료.
const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const L = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const od = (id, taken, extra = {}) => ({id, name:id + '.jpg', day:taken.slice(0, 10), taken_at:taken, approx:false, kind:'photo', size_bytes:10, ...extra});
const ph = (n, taken, extra = {}) => ({kind:'phone', source:'phone', id:'ph:' + n, phoneId:String(n), name:`IMG_${n}.jpg`, taken_at:taken, day:taken.slice(0, 10), size_bytes:10, folder:'DCIM/Camera/', ...extra});
const cmp = sortCompare('taken_desc');

test('비운 사진 칸: 원드라이브 칸 + kept 표시, 찍은 시각은 폰에서 쓰던 것으로, 폴더는 끝 / 맞춤', () => {
  const k = keptItem({logId:L(1), phoneId:'9', relPath:'DCIM/Camera', takenAt:'2026-10-20T03:00:00.000Z', photo:od('K1', '2026-10-19T00:00:00.000Z', {kind:'video', duration_ms:3000})});
  assert.equal(k.kind, 'od'); assert.equal(k.source, 'onedrive'); assert.equal(k.id, 'K1');
  assert.equal(k.kept, true); assert.equal(k.keptId, L(1)); assert.equal(k.keptPath, 'DCIM/Camera/'); assert.equal(k.keptPhone, '9');
  assert.equal(k.taken_at, '2026-10-20T03:00:00.000Z'); assert.equal(k.video, true);
  // 찍은 시각이 없으면 원드라이브 것.
  assert.equal(keptItem({logId:L(2), photo:od('K2', '2026-10-19T00:00:00.000Z')}).taken_at, '2026-10-19T00:00:00.000Z');
  assert.equal(keptItem({logId:L(3)}), null);
  assert.equal(keptItems('x').length, 0);
  assert.equal(folderKey('DCIM/x'), 'DCIM/x/'); assert.equal(folderKey(''), ''); assert.equal(folderKey('a/'), 'a/');
});

test('거르기·폴더·섞기: 폰 목록을 다 받기 전에는 마지막 폰 칸보다 앞인 것만', () => {
  const k1 = keptItem({logId:L(1), relPath:'DCIM/Camera/', takenAt:'2026-10-30T00:00:00.000Z', photo:od('K1', '2026-10-30T00:00:00.000Z')});
  const k2 = keptItem({logId:L(2), relPath:'Pictures/Screenshots/', takenAt:'2026-10-10T00:00:00.000Z', photo:od('K2', '2026-10-10T00:00:00.000Z', {kind:'video', screenshot:true})});
  const kept = [k1, k2];
  assert.deepEqual(keptFilter(kept, {filter:'video'}).map(x => x.id), ['K2']);
  assert.deepEqual(keptFilter(kept, {filter:'shot'}).map(x => x.id), ['K2']);
  assert.deepEqual(keptFilter(kept, {filter:'star', isStarred:x => x.id === 'K1'}).map(x => x.id), ['K1']);
  assert.deepEqual(keptFilter(kept, {before:Date.parse('2026-10-20T00:00:00Z')}).map(x => x.id), ['K2']);
  assert.deepEqual(keptInFolder(kept, 'DCIM/Camera').map(x => x.id), ['K1']);
  assert.deepEqual(keptInFolder(kept, ''), []);
  const phones = [ph(1, '2026-10-31T00:00:00.000Z'), ph(2, '2026-10-20T00:00:00.000Z')];
  assert.deepEqual(keptMerge(phones, kept, false, cmp).map(x => x.id), ['ph:1', 'K1', 'ph:2']);
  assert.deepEqual(keptMerge(phones, kept, true, cmp).map(x => x.id), ['ph:1', 'K1', 'ph:2', 'K2']);
  assert.deepEqual(keptMerge([], kept, false, cmp), []);
  // 다시 섞어도 두 번 들어가지 않는다.
  assert.deepEqual(keptMerge(keptMerge(phones, kept, true, cmp), kept, true, cmp).map(x => x.id), ['ph:1', 'K1', 'ph:2', 'K2']);
});

test('삭제 두 갈래 계획: 공간만 비우기 = 원본 짝 있는 폰 사진만, 완전히 삭제 = 선택한 것 모두 + 짝 사본', () => {
  const p1 = ph(1, '2026-10-31T00:00:00.000Z'), p2 = ph(2, '2026-10-30T00:00:00.000Z');
  const k = keptItem({logId:L(1), photo:od('K1', '2026-10-01T00:00:00.000Z')}), o = {kind:'od', id:'O9'}, g = {kind:'gdrive', id:'gd:1'};
  const plan = deletePlan([p1, p2, k, o, g], {pairs:[{item:p1, copy:{id:'C1'}}], noCopy:[p2]});
  assert.deepEqual(plan.space.map(x => [x.item.id, x.copyId]), [['ph:1', 'C1']]);
  assert.equal(plan.noCopy, 1); assert.equal(plan.full, 5); assert.deepEqual(plan.copies, ['C1']);
  assert.deepEqual(plan.phone.map(x => x.id), ['ph:1', 'ph:2']); assert.deepEqual(plan.od.map(x => x.id), ['K1', 'O9']); assert.deepEqual(plan.gd.map(x => x.id), ['gd:1']);
  assert.equal(plan.twoWay, true);
  // 원드라이브를 못 읽었으면 공간만 비우기 0장.
  assert.equal(deletePlan([p1], null).space.length, 0);
  // 원드라이브 사진만(비운 사진 아님)이면 두 갈래 창이 아니다(예전 삭제).
  assert.equal(deletePlan([o, g], null).twoWay, false);
  assert.equal(deletePlan([k], null).twoWay, true);
  // S52-06: 백업 없음(p2)은 완전히 삭제에서도 기본으로 빠지고, 체크하면 함께. 장수 옆에 용량.
  const t = deleteChoices(plan);
  assert.equal(t.space.label, '폰 공간만 비우기 · 1장 · 1KB'); assert.equal(t.full.label, '완전히 삭제 · 4장 · 1KB');
  assert.equal(t.full.labelChecked, '완전히 삭제 · 5장 · 1KB'); assert.equal(t.full.needCheck, false);
  assert.equal(t.foot, '백업 없음 1장(원드라이브에서 같은 사진을 못 찾음)은 기본으로 삭제하지 않아요');
  assert.equal(t.check, '백업 없음 1장 · 1KB도 완전히 삭제에 넣기'); assert.equal(t.bare, 1); assert.equal(t.spaceCount, 1);
  assert.equal(deleteChoices(deletePlan([p1], {pairs:[{item:p1, copy:{id:'C1'}}]})).foot, '');
  // 서버가 사본을 못 찾으면(backed 빈 것) 공간만 비우기 0장, 폰 사진만 선택한 완전히 삭제는 체크해야만.
  const none = deleteChoices(deletePlan([p1, p2], {pairs:[{item:p1, copy:{id:'C1'}}], noCopy:[p2]}), new Set());
  assert.equal(none.spaceCount, 0); assert.equal(none.full.label, '완전히 삭제 · 0장'); assert.equal(none.full.needCheck, true); assert.equal(none.bare, 2);
});

test('S48-32 선택한 원드라이브 칸의 폰 원본 짝: 같은 크기 + 같은 사진만, 칸 하나에 짝 하나, 두 갈래·완전히 삭제에 폰 짝 포함', () => {
  const o1 = od('O1', '2026-10-31T03:00:00.000Z', {name:'IMG_1.jpg', size_bytes:10}), o2 = od('O2', '2026-10-30T03:00:00.000Z', {name:'IMG_2.jpg', size_bytes:20});
  const k = keptItem({logId:L(1), phoneId:'9', photo:od('K1', '2026-10-01T00:00:00.000Z')});
  const p1 = ph(1, '2026-10-31T03:00:00.000Z'), p1b = ph(11, '2026-10-31T03:00:00.000Z', {name:'IMG_1.jpg'}), p3 = ph(3, '2026-10-29T00:00:00.000Z', {size_bytes:30});
  // 크기가 다르면(p3) 짝이 아니다. 비운 사진(K1)은 찾지 않는다.
  // S53-2: 원드라이브 칸 하나를 폰 사진 두 장이 가리키면(내용 확인 없음) 어느 것이 원본인지 몰라 짝이 없다(예전엔 먼저 찾은 것).
  assert.deepEqual(twinPairs([p1, p1b, p3], [o1, o2, k]), []);
  const tw = twinPairs([p1, p3], [o1, o2, k]);
  assert.deepEqual(tw.map(x => [x.item.id, x.copy.id]), [['ph:1', 'O1']]);
  assert.equal(twinPairs(null, [o1]), null);
  assert.deepEqual(twinPairs([p1], []), []);
  // 짝 있는 원드라이브 칸만 선택됨 → 두 갈래(예전엔 원드라이브만 삭제하는 길이었음).
  const plan = deletePlan([o1, o2], null, tw);
  assert.equal(plan.twoWay, true);
  assert.deepEqual(plan.space.map(x => [x.item.id, x.copyId]), [['ph:1', 'O1']]);
  assert.deepEqual(plan.phone.map(x => x.id), ['ph:1']); assert.deepEqual(plan.od.map(x => x.id), ['O1', 'O2']);
  assert.equal(plan.full, 2); assert.equal(plan.noCopy, 0); assert.deepEqual(plan.copies, []); assert.equal(plan.twins, 1);
  assert.equal(plan.twinOf.get('O1'), 'ph:1');
  assert.equal(deleteChoices(plan).space.label, '폰 공간만 비우기 · 1장 · 1KB'); assert.equal(deleteChoices(plan).foot, '');
  // 짝 없는 원드라이브 칸만 → 두 갈래 아님(예전 삭제).
  assert.equal(deletePlan([o2], null, twinPairs([p1], [o2])).twoWay, false);
  // 폰 칸을 직접 선택한 사진과 겹치는 짝은 두 번 넣지 않는다.
  const both = deletePlan([p1, o1], {pairs:[{item:p1, copy:o1}], noCopy:[]}, tw);
  assert.deepEqual(both.phone.map(x => x.id), ['ph:1']); assert.equal(both.space.length, 1); assert.equal(both.twins, 0);
});

test('비운 기록 줄: 폰 번호·사본 id·원래 폴더·찍은 시각만(이름·크기 없음), keep=false면 폴더·시각도 없음', () => {
  const p1 = ph(1, '2026-10-31T00:00:00.000Z'), p2 = ph(2, '2026-10-30T00:00:00.000Z', {folder:null}), p3 = ph(3, '2026-10-29T00:00:00.000Z');
  const copyOf = new Map([['ph:1', 'C1'], ['ph:2', 'C2']]);
  assert.deepEqual(keepLogRows([p1, p2, p3], copyOf), [
    {phone_id:'1', copy_id:'C1', keep:true, rel_path:'DCIM/Camera/', taken_at:'2026-10-31T00:00:00.000Z'},
    {phone_id:'2', copy_id:'C2', keep:true, taken_at:'2026-10-30T00:00:00.000Z'}]);
  assert.deepEqual(keepLogRows([p1], copyOf, {keep:false}), [{phone_id:'1', copy_id:'C1', keep:false}]);
  const kept = [keptItem({logId:L(1), photo:od('C1', '2026-10-01T00:00:00.000Z')}), keptItem({logId:L(2), photo:od('C2', '2026-10-01T00:00:00.000Z')})];
  assert.deepEqual(keptIdsFor(kept, ['C2', 'X']), [L(2)]);
  assert.deepEqual(keptIdsFor(null, ['C2']), []);
});

function fakeApp({restore = true, answer} = {}) {
  const listeners = [], sent = [];
  const say = data => setTimeout(() => listeners.forEach(fn => fn({data})), 0);
  let got = 0;
  const win = {
    navigator: {userAgent: 'KPTUAndroid/0.4.11'},
    KPTUAppShell: {
      postMessage(m) {
        sent.push(m.startsWith('photos:save:part:') ? 'photos:save:part' : m);
        if (m === 'photos:hello') say(`photos:state:{"access":"full","key":"PhoneKeyForTest_0123456789","trash":true,"hide":true,"ops":true,"manage":false,"edit":true${restore ? ',"restore":true' : ''}}`);
        else if (answer) answer(m, say);
        else if (m.startsWith('photos:save:begin:')) { got = 0; say('photos:save:{"ok":true,"step":"begin","got":0,"error":""}'); }
        else if (m.startsWith('photos:save:part:')) { got += 1; say(`photos:save:{"ok":true,"step":"part","got":${got},"error":""}`); }
        else if (m === 'photos:save:end') say('photos:save:{"ok":true,"step":"end","got":1,"id":"88","error":""}');
      },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    },
  };
  return {win, sent};
}
test('[폰으로 되돌리기] 다리 말: 0.4.11(restore)만, 원래 폴더·찍은 시각, 동영상 받음, 크기 한도', async () => {
  const a = fakeApp(); const p = createPhonePhotos(a.win); await p.hello();
  assert.equal(p.canRestore(), true);
  const blob = new Blob([new Uint8Array(5)], {type:'video/mp4'});
  assert.deepEqual(await p.restore(blob, {name:'VID_1.mp4', dir:'DCIM/Camera/', taken:'2026-10-20T03:00:00.000Z'}), {ok:true, id:'88', error:''});
  assert.deepEqual(a.sent.filter(m => m.startsWith('photos:save')), [
    `photos:save:begin:{"name":"VID_1.mp4","mime":"video/mp4","size":5,"dir":"DCIM/Camera/","taken":${Date.parse('2026-10-20T03:00:00Z')}}`, 'photos:save:part', 'photos:save:end']);
  // 시각을 모르면 taken 없이.
  await p.restore(new Blob([new Uint8Array(3)], {type:'image/jpeg'}), {name:'a.jpg', dir:'DCIM/'});
  assert.ok(a.sent.includes('photos:save:begin:{"name":"a.jpg","mime":"image/jpeg","size":3,"dir":"DCIM/"}'));
  assert.deepEqual(await p.restore(new Blob([new Uint8Array(3)], {type:'application/pdf'}), {name:'a.pdf'}), {ok:false, id:'', error:'type'});
  // 옛 앱(restore 없음)·브라우저는 못 한다.
  const old = fakeApp({restore:false}); const q = createPhonePhotos(old.win); await q.hello();
  assert.equal(q.canRestore(), false);
  assert.deepEqual(await q.restore(blob, {dir:'DCIM/'}), {ok:false, id:'', error:'type'});
  assert.equal(createPhonePhotos({navigator:{userAgent:'Mozilla/5.0'}}).canRestore(), false);
  assert.equal(restoreType('application/octet-stream', 'clip.MOV'), 'video/quicktime');
  assert.equal(restoreType('image/png', 'x.mp4'), 'image/png');
});

test('화면 연결: [삭제] 두 갈래 창·[폰으로 되돌리기] 단추·비운 사진 섞기·비운 기록 삭제', () => {
  const src = read('app/photos.js'), notice = read('app/small-notice.js'), css = read('app/base-ui.css');
  assert.match(src, /if \(needTwoWay\(all\)\) \{ chooseDelete\(anchor, all\); return; \}/);
  // 요청 4249: 원드라이브 칸은 폰 짝을 알거나(copyMap) 아직 모를 때만 두 갈래 창(짝이 없다고 아는 칸은 바로 5초 되돌리기).
  assert.match(src, /return k\.twins\.length > 0 \|\| k\.unsureOd\.length > 0;/);
  // 요청 4249: 폴더 안 처음 몇 장(own) 크게 보기도 같은 판단 한 곳.
  assert.match(src, /choose:own\?\.choose \|\| \(\(item, anchor, plain\) => \{/);
  assert.match(src, /if \(!needTwoWay\(\[item\]\)\) return false; void chooseDelete\(anchor, \[item\], \(\) => plain\(\)\); return true;/);
  assert.ok(PHOTO_BAR_MENUS.selectBar.more.includes('restore') && PHOTO_BAR_MENUS.viewBar.more.includes('restore')); // 아래 줄 [더보기] 안 항목
  assert.match(src, /if \(u\.phone && !u\.onedrive && kept\?\.length\)/);
  assert.match(src, /void dropKept\(keptIdsFor\(kept, b\.taken/);
  assert.match(src, /if \(marks\(\) \|\| item\.kept\)/);
  assert.match(notice, /export function askChoice\(/);
  assert.match(css, /\.kptu-ask-pick\.is-danger/);
});

// S48-52 PHOTO-삭제멈춤(요청함 11/03 07:41 ★급★): 선택한 사진의 찍은 시각 근처만 읽는다(전체 다시 읽기 없음), 15초 제한.
test('삭제 짝 확인: 찍은 시각 ±2초 창, 가까운 창은 합치고 시각 없는 칸은 뺀다', async () => {
  const {nearWindows, readNear, DEL_CHECK_MS} = await import('../app/photo-keep-model.mjs');
  assert.equal(DEL_CHECK_MS, 15000);
  const at = s => ({taken_at:s});
  const w = nearWindows([at('2026-10-31T03:00:00Z'), at('2026-10-31T03:05:00Z'), at('2026-10-01T00:00:00Z'), at('')]);
  assert.deepEqual(w, [
    {lo:Date.parse('2026-10-01T00:00:00Z') - 2000, hi:Date.parse('2026-10-01T00:00:00Z') + 2000},
    {lo:Date.parse('2026-10-31T03:00:00Z') - 2000, hi:Date.parse('2026-10-31T03:05:00Z') + 2000}]);
  assert.deepEqual(nearWindows([]), []);
});

test('삭제 짝 확인: 창 안 칸만 모으고, 창 아래로 내려가면 그 창은 끝, 다 못 읽거나 멈추면 null', async () => {
  const {nearWindows, readNear} = await import('../app/photo-keep-model.mjs');
  const t0 = Date.parse('2026-10-31T03:00:00Z');
  const it = (id, ms) => ({id, taken_at:new Date(ms).toISOString()});
  // 폰 사진 5000장(1분 간격, 최근 먼저). 읽기 함수는 before 자리부터 200장씩.
  const all = Array.from({length:5000}, (_, i) => it('p' + i, t0 - i * 60000));
  const calls = [];
  const read = async (w, offset) => {
    calls.push(offset || 0);
    const from = all.findIndex(x => Date.parse(x.taken_at) < w.hi + 1), start = from + (offset || 0);
    const items = all.slice(start, start + 200);
    return {items, next:start + 200 < all.length ? (offset || 0) + 200 : null};
  };
  const near = await readNear(nearWindows([it('o', t0 - 100 * 60000)]), read);
  assert.deepEqual(near.map(x => x.id), ['p100']);
  assert.equal(calls.length, 1); // 5000장 전부가 아니라 한 쪽만
  // 쪽 수 한도를 넘으면 null(확인 못 함).
  const dense = async () => ({items:[it('x', t0)], next:1});
  assert.equal(await readNear([{lo:t0 - 2000, hi:t0 + 2000}], dense, {pages:3}), null);
  // 멈춤(시간 넘김·취소)이면 null.
  assert.equal(await readNear([{lo:t0 - 2000, hi:t0 + 2000}], read, {alive:() => false}), null);
  // 창이 없으면 빈 목록(읽지 않음).
  assert.deepEqual(await readNear([], () => { throw new Error('no'); }), []);
});

// 요청 4249(사용자 결정 "일단 반응 빠릿 후 백그라운드 처리"): 창을 띄우기 전에 서버·폰을 기다리지 않는다. 짝 찾기·사본 확인은 고른 뒤 뒤에서.
test('화면 연결: [삭제] 고르기 창은 기다림 없이 바로, 짝 찾기·사본 확인·지우기는 고른 뒤 뒤에서', () => {
  const src = read('app/photos.js');
  const body = src.slice(src.indexOf('async function chooseDelete('), src.indexOf('async function spaceFree('));
  const before = body.slice(0, body.indexOf('await askChoice('));
  assert.ok(before.length > 0);
  assert.doesNotMatch(before, /await |pairCheck\(|checkedWithin\(|odLibrary\(|phone\.page\(/); // 창 전에는 묻지 않는다
  assert.match(before, /const k = look \? knownNow\(all\)/);
  // 이미 가진 자료 = 섞은 목록의 같은 사진 짝(copyMap) + 고르는 동안 미리 확인해 둔 답(delKnown).
  assert.match(src, /const knownNow = all => knownPairs\(all, delCopies, delKnownHere\(\)\);/);
  assert.match(src, /prepDelete\(on && !inTrash \? group : null\);/);
  assert.doesNotMatch(body, /tidy\.rescan\(/);
  // 고른 뒤: 아직 모르는 칸만 찍은 시각 근처를 읽고(15초 제한), 서버 사본 확인은 그대로.
  const later = src.slice(src.indexOf('async function findLater('), src.indexOf('let delQueue'));
  assert.match(later, /delWithin\(pairCheck\(k\.unsurePhone, k\.unsureOd/);
  const full = src.slice(src.indexOf('async function fullDelete('), src.indexOf('// [폰으로 되돌리기]'));
  assert.ok(full.indexOf('takeLater(') < full.indexOf('delLater('), '칸은 뒤 처리 전에 바로 뺀다');
  assert.match(full, /checkedWithin\(plan\.space, plan\.noCopy\)/);
  // 보호 장치 그대로: 폰을 못 읽은 원드라이브 칸은 남긴다(폰 원본만 남고 백업이 사라지지 않게).
  assert.match(full, /const odPick = plan\.od\.filter\(x => !unread\.has\(x\.id\)/);
  // 원드라이브 휴지통 요청은 keepalive(앱을 나가도 서버까지).
  assert.match(full, /odDeleteMany\(rt, part, \{keepalive:true\}\)/);
  const pc = src.slice(src.indexOf('async function pairCheck('), src.indexOf('async function chooseDelete('));
  assert.match(pc, /readNear\(nearWindows\(phonePart\)/);
  assert.match(pc, /readNear\(nearWindows\(odPart\)/);
  // 폰 사진만 지우는 확인 창(phoneGate)도 창 전에 기다리지 않는다.
  const gate = src.slice(src.indexOf('async function phoneGate('), src.indexOf('// ---- S48-17 PHOTO-지우기두갈래: 비운 사진 목록'));
  assert.doesNotMatch(gate.slice(0, gate.indexOf('await askConfirm(')), /await /);
});

test('S52-06 PHOTO-폰지우기안전장치: 백업 있음/없음 나누기와 요약 확인 글', () => {
  const p1 = ph(1, '2026-10-31T00:00:00.000Z', {size_bytes:2e6}), p2 = ph(2, '2026-10-30T00:00:00.000Z', {size_bytes:3e6}), p3 = ph(3, '2026-10-29T00:00:00.000Z', {size_bytes:0});
  const sp = backupSplit([p1, p2, p3], new Map([['ph:1', 'C1']]));
  assert.deepEqual(sp.ok.map(x => x.id), ['ph:1']); assert.deepEqual(sp.bare.map(x => x.id), ['ph:2', 'ph:3']);
  assert.equal(sp.okBytes, 2e6); assert.equal(sp.bareBytes, 3e6);
  const t = gateText(sp, {what:'카톡 받은 사진'});
  assert.equal(t.text, '카톡 받은 사진 1장(2MB)을 폰 휴지통으로 옮길까요?');
  assert.equal(t.note, '원드라이브에 같은 사진이 있는 것만 삭제해요 · 폰 갤러리 휴지통에서 30일 안에 되살릴 수 있어요');
  assert.equal(t.check, '백업 없음 2장(3MB)도 함께 삭제');
  // 모두 백업 없음(원드라이브 연결 없음 등): 체크해야만 삭제한다는 글 + 까닭.
  const all = gateText(backupSplit([p2], null), {why:'원드라이브가 연결되지 않아 백업을 확인하지 못했어요'});
  assert.equal(all.text, '사진 1장 모두 백업 없음이에요');
  assert.match(all.note, /그래도 삭제하려면 아래를 체크하세요 · 폰 갤러리 휴지통에서 30일 안에 되살릴 수 있어요 · 원드라이브가 연결되지 않아/);
  assert.equal(gateText(backupSplit([p1], new Map([['ph:1', 'C1']]))).check, '');
});

test('S52-06 폰 원본을 삭제하는 길은 모두 안전장치를 지난다(phone.trash 직접 부름은 trashLogged·전체 삭제 안쪽뿐)', () => {
  const src = read('app/photos.js');
  const calls = [...src.matchAll(/phone\.trash\(/g)].map(m => src.lastIndexOf('\nasync function ', m.index)).map(i => src.slice(i + 16, src.indexOf('(', i + 16)));
  assert.deepEqual(calls.sort(), ['fullDelete', 'trashLogged']);
  // fullDelete는 서버가 사본을 확인한 것(copyOf)이나 체크한 백업 없음만 폰 휴지통으로.
  assert.match(src, /const phoneList = plan\.phone\.filter\(x => withBare \|\| copyOf\.has\(x\.id\)\);/);
  // trashLogged를 부르는 곳은 서버 확인(copyChecked) 또는 안전장치(phoneGate의 settle) 결과만 넘긴다.
  for (const m of src.matchAll(/await trashLogged\((s\.list|c\.list|list)\b/g)) assert.ok(m[1]); assert.equal([...src.matchAll(/await trashLogged\(/g)].length, [...src.matchAll(/await trashLogged\((s\.list|c\.list|list)\b/g)].length);
});

// ---- S71-25 PHOTO-정리삭제: 예전 [정리] 규칙 파일(photo-tidy-model.mjs)에서 지우기 안전장치가 쓰던 짝 찾기만 photo-keep-model.mjs로 옮겼다.
// 예전 tests/photo-tidy.test.mjs의 짝 시험(S47-16·S53-2·S56-46)을 그대로 여기로(지어낸 자료). ----
import {copyPairs, backupMap, sameContent, copyCheckPair, keptText, sizeText, totalBytes, COPY_DIST} from '../app/photo-keep-model.mjs';
import {sameMedia, dimsClash} from '../app/photo-sources-model.mjs';
const tOd = (id, name, size, t) => ({kind:'od', source:'onedrive', id, key:id, name, size_bytes:size, taken_at:t, day:t.slice(0, 10), video:false, screenshot:false});
const tPh = (n, name, size, t, folder, extra = {}) => ({kind:'phone', source:'phone', id:`ph:${n}`, phoneId:String(n), key:`ms:${n}`, name, size_bytes:size, taken_at:t, day:t.slice(0, 10), video:false, screenshot:false, folder, ...extra});
test('삭제 전 사본 짝: 같은 크기 + (같은 이름 또는 찍은 시각)만, 크기를 모르면 짝 없음 · 남긴 사진 안내 · 크기 글', () => {
  const ODS = [tOd('A', 'IMG_1.jpg', 100, '2026-10-01T01:00:00.000Z'), tOd('B', 'IMG_2.jpg', 200, '2026-10-02T01:00:00.000Z')];
  const p1 = tPh(1, 'IMG_1.jpg', 100, '2026-10-01T01:00:00.000Z', 'DCIM/Camera/'), p2 = tPh(2, 'IMG_2.jpg', 200, '2026-10-02T01:00:01.000Z', 'DCIM/Camera/');
  const p3 = tPh(3, 'IMG_3.jpg', 150, '2026-10-03T01:00:00.000Z', 'DCIM/Camera/');
  const noSize = tPh(40, 'IMG_1.jpg', null, '2026-10-01T01:00:00.000Z', 'DCIM/Camera/'), otherSize = tPh(41, 'IMG_2.jpg', 201, '2026-10-02T01:00:00.000Z', 'DCIM/Camera/');
  const {pairs, noCopy} = copyPairs([p1, p2, p3, noSize, otherSize], ODS);
  assert.deepEqual(pairs.map(x => [x.item.id, x.copy.id]), [['ph:1', 'A'], ['ph:2', 'B']]);
  assert.deepEqual(noCopy.map(x => x.id), ['ph:3', 'ph:40', 'ph:41']);
  assert.deepEqual(copyPairs([p1], []).pairs, []);
  assert.equal(keptText(2, 0), '원드라이브에 없음 2장은 남겼어요');
  assert.equal(keptText(0, 3), '원드라이브 확인 못 한 3장은 남겼어요');
  assert.equal(keptText(0, 0), '');
  assert.deepEqual([sizeText(0), sizeText(12_000), sizeText(3_400_000), sizeText(1.2e9)], ['', '12KB', '3.4MB', '1.2GB']);
  assert.equal(totalBytes([{size_bytes:2e6}, {size_bytes:null}, {size_bytes:3e6}]), 5e6);
});
test('S53-2 백업 짝: 가로세로가 다르면 같은 사진 아님, 원드라이브 한 장을 다른 폰 사진 여러 장이 가리키면 짝 없음(삭제하지 않음)', () => {
  const o = {...tOd('O', 'x.jpg', 25_000_000, '2026-11-01T01:00:00.000Z'), width:4000, height:3000};
  const p = tPh(1, 'a.jpg', 25_000_000, '2026-11-01T01:00:00.500Z', 'DCIM/Camera/', {width:4000, height:3000});
  assert.ok(sameMedia(p, o), '크기 + 2초 안');
  assert.equal(sameMedia({...p, width:4000, height:2000}, o), false, '가로세로가 다르면 아님');
  assert.equal(dimsClash({width:0, height:0}, o), false, '모르면 따지지 않음');
  const q = tPh(2, 'b.jpg', 25_000_000, '2026-11-01T01:00:01.500Z', 'DCIM/Camera/', {width:4000, height:3000});
  assert.deepEqual([...backupMap([p, q], [o]).keys()], []);
  const r = copyPairs([q], [o], {phItems:[p, q]});
  assert.deepEqual([r.pairs.length, r.noCopy.map(x => x.id)], [0, ['ph:2']], '삭제할 목록에 q만 있어도 다른 폰 사진 p를 함께 본다');
  // 두 장이 내용까지 같다고 확인되면(같은 사진 두 번 저장) 둘 다 짝.
  const h = new Map([['ph:1', 'ff00ff00ff00ff00'], ['ph:2', 'ff00ff00ff00ff00']]);
  assert.deepEqual([...backupMap([p, q], [o], h).keys()].sort(), ['ph:1', 'ph:2']);
  assert.deepEqual(copyPairs([p], [o]).pairs.map(x => x.item.id), ['ph:1'], '한 장만 가리키면 그대로 짝');
  assert.ok(COPY_DIST < 4);
  assert.equal(sameContent(p, {...p, id:'ph:9'}, new Map([['ph:1', 'ff00ff00ff00ff00'], ['ph:9', 'ff00ff00ff00ff0f']])), false, '4비트 다르면 다른 사진');
  assert.equal(sameContent(p, {...p, id:'ph:9'}, new Map([['ph:1', 'ff00ff00ff00ff00'], ['ph:9', '']])), false, '해시를 못 만들면 다른 사진으로 본다');
  // 지우기 짝은 폰 사진 전체를 미리 읽지 않는다(예전 [정리]가 읽어 둔 목록을 쓰던 길은 없다).
  const src = read('app/photos.js');
  assert.match(src, /return near \? copyPairs\(phonePart, near\) : null;/);
  assert.doesNotMatch(src, /tidy\.|photo-tidy|createThumbHasher/);
});
test('copyCheckPair: size plus kind, dims and exact taken time; unknown values left out (server answers unsure)', () => {
  const t = '2026-11-08T01:00:00.000Z';
  assert.deepEqual(copyCheckPair(tPh(1, 'a.jpg', 1000, t, 'DCIM/Camera/', {width:4000, height:3000, approx:false}), 'O1'), {id:'O1', size:1000, video:false, w:4000, h:3000, taken_at:t});
  assert.deepEqual(copyCheckPair(tPh(2, 'b.mp4', 9, t, 'DCIM/Camera/', {video:true, width:null, height:null, approx:true}), 'O2'), {id:'O2', size:9, video:true});
  assert.deepEqual(Object.keys(copyCheckPair(tPh(3, 'c.jpg', 5, t, 'DCIM/Camera/', {width:1, height:1}), 'O3')).sort(), ['h', 'id', 'size', 'taken_at', 'video', 'w']);
});

// ---- 요청 4249 PHOTO-지우기바로: 창은 화면이 이미 가진 짝(copyMap)으로 바로, 모르는 칸은 고른 뒤 뒤에서 ----
test('요청 4249 knownPairs: 섞은 목록 칸은 copyMap이 답(같은 크기 짝만), 그 밖은 아직 모름', async () => {
  const {knownPairs} = await import('../app/photo-keep-model.mjs');
  const o1 = {kind:'od', source:'onedrive', id:'O1', size_bytes:10}, o2 = {kind:'od', source:'onedrive', id:'O2', size_bytes:20};
  const p1 = ph(1, '2026-10-31T00:00:00.000Z'), p2 = ph(2, '2026-10-30T00:00:00.000Z'), pBig = ph(3, '2026-10-29T00:00:00.000Z', {size_bytes:99});
  const gdCopy = {kind:'gdrive', source:'gdrive', id:'gd:1', size_bytes:10};
  // o1(보이는 원드라이브 칸)의 숨은 폰 짝 p1, o2의 숨은 폰 칸은 크기가 달라 짝 아님, p2(보이는 폰 칸)는 구글 사본만.
  const copies = new Map([['O1', [p1]], ['O2', [pBig]], ['ph:2', [gdCopy]]]);
  const known = new Set(['O1', 'O2', 'ph:2']);
  const k = knownPairs([o1, o2, p2, ph(4, '2026-10-28T00:00:00.000Z'), {kind:'od', id:'O9', size_bytes:5}, {kind:'od', id:'K1', kept:true}, gdCopy], copies, x => known.has(x.id));
  assert.deepEqual(k.twins.map(t => [t.item.id, t.copy.id]), [['ph:1', 'O1']]);
  assert.deepEqual(k.pairs.pairs, []);
  assert.deepEqual(k.pairs.noCopy.map(x => x.id), ['ph:2']); // 섞은 목록에 폰 칸으로 보임 = 원드라이브 짝 없음(백업 없음)
  assert.deepEqual(k.unsurePhone.map(x => x.id), ['ph:4']);
  assert.deepEqual(k.unsureOd.map(x => x.id), ['O9']); // 비운 사진(kept)·구글 칸은 짝 찾기 대상 아님
  // 폰 칸에 원드라이브 사본이 숨어 있으면(폰 출처가 위인 섞기) 그 사본이 짝.
  const k2 = knownPairs([p1], new Map([['ph:1', [o1]]]), () => true);
  assert.deepEqual(k2.pairs.pairs.map(x => [x.item.id, x.copy.id]), [['ph:1', 'O1']]);
  // 크기를 모르면 짝 없음.
  assert.deepEqual(knownPairs([ph(5, '2026-10-01T00:00:00.000Z', {size_bytes:0})], new Map([['ph:5', [{...o1, size_bytes:0}]]]), () => true).pairs.noCopy.map(x => x.id), ['ph:5']);
});

test('요청 4249 settlePairs: 뒤에서 찾은 짝을 더하고, 못 읽은 쪽은 지우지 않는 쪽(폰 = 백업 없음, 원드라이브 = odUnread)', async () => {
  const {knownPairs, settlePairs} = await import('../app/photo-keep-model.mjs');
  const p1 = ph(1, '2026-10-31T00:00:00.000Z'), p2 = ph(2, '2026-10-30T00:00:00.000Z'), o9 = {kind:'od', id:'O9', size_bytes:10};
  const k = knownPairs([p1, p2, o9], new Map(), () => false);
  const found = {pairs:{pairs:[{item:p1, copy:{id:'C1'}}], noCopy:[p2]}, twins:[{item:ph(7, '2026-10-01T00:00:00.000Z'), copy:o9}]};
  const s = settlePairs(k, found);
  assert.deepEqual(s.pairs.pairs.map(x => x.item.id), ['ph:1']); assert.deepEqual(s.pairs.noCopy.map(x => x.id), ['ph:2']);
  assert.deepEqual(s.twins.map(x => x.item.id), ['ph:7']); assert.deepEqual(s.odUnread, []);
  // 못 읽음(시간 넘김): 모르는 폰 칸은 모두 백업 없음, 모르는 원드라이브 칸은 남김.
  const none = settlePairs(k, null);
  assert.deepEqual(none.pairs.pairs, []); assert.deepEqual(none.pairs.noCopy.map(x => x.id), ['ph:1', 'ph:2']);
  assert.deepEqual(none.odUnread.map(x => x.id), ['O9']);
  // 원드라이브만 못 읽음(pairs null)·폰만 못 읽음(twins null).
  assert.deepEqual(settlePairs(k, {pairs:null, twins:[]}).pairs.noCopy.map(x => x.id), ['ph:1', 'ph:2']);
  assert.deepEqual(settlePairs(k, {pairs:found.pairs, twins:null}).odUnread.map(x => x.id), ['O9']);
});

test('요청 4249 deleteChoices: 모르는 칸은 폰 공간만 비우기 후보로 세고, 백업 없음으로 세지 않는다', async () => {
  const {knownPairs} = await import('../app/photo-keep-model.mjs');
  const p1 = ph(1, '2026-10-31T00:00:00.000Z', {size_bytes:1000}), p2 = ph(2, '2026-10-30T00:00:00.000Z', {size_bytes:1000});
  const k = knownPairs([p1, p2], new Map(), () => false);
  const plan = deletePlan([p1, p2], k.pairs, k.twins);
  const t = deleteChoices(plan, null, {phone:k.unsurePhone, od:k.unsureOd});
  assert.equal(t.space.label, '폰 공간만 비우기 · 2장 · 2KB');
  assert.equal(t.full.label, '완전히 삭제 · 2장 · 2KB'); assert.equal(t.full.needCheck, false);
  assert.equal(t.foot, '원드라이브에 같은 사진이 없으면 기본으로 삭제하지 않아요');
  assert.equal(t.check, '백업이 없는 사진도 완전히 삭제에 넣기');
  assert.equal(t.bare, 0); assert.equal(t.spaceCount, 2);
  // 모르는 칸이 없으면 예전 글 그대로.
  assert.equal(deleteChoices(deletePlan([p1], {pairs:[{item:p1, copy:{id:'C1'}}], noCopy:[]})).foot, '');
});

test('요청 4180 heldOut: 고른 칸이나 뒤에서 찾은 짝이 ★·앨범이면 그 사진은 짝째 뺀다(held가 없으면 그대로)', async () => {
  const {heldOut, settlePairs, knownPairs, deletePlan} = await import('../app/photo-keep-model.mjs');
  const p1 = ph(1, '2026-10-31T00:00:00.000Z'), p2 = ph(2, '2026-10-30T00:00:00.000Z'), o9 = {kind:'od', id:'O9', size_bytes:10}, o8 = {kind:'od', id:'O8', size_bytes:11}, all = [p1, p2, o9, o8];
  const s = settlePairs(knownPairs(all, new Map(), () => false), {pairs:{pairs:[{item:p1, copy:{id:'C1'}}], noCopy:[p2]}, twins:[{item:ph(7, '2026-10-01T00:00:00.000Z'), copy:o9}]});
  const only = ids => x => (ids.includes(x.id) ? 'star' : '');
  const out = heldOut(all, s, only(['C1', 'ph:7'])); // 사본 C1과 폰 짝 7에 별표
  assert.deepEqual(out.list.map(x => x.id), ['ph:2', 'O8']); assert.deepEqual(out.kept.map(x => x.id), ['ph:1', 'O9']);
  const plan = deletePlan(out.list, s.pairs, s.twins);
  assert.deepEqual([plan.phone.map(x => x.id), plan.od.map(x => x.id), plan.copies], [['ph:2'], ['O8'], []]);
  assert.deepEqual(heldOut(all, s, only(['O8'])).kept.map(x => x.id), ['O8']);
  assert.equal(heldOut(all, s).list, all);
});

test('요청 4180 앨범 연결은 1,000줄씩 끝까지 읽는다(서버가 1,000줄에서 자름) · 한 쪽이라도 못 읽으면 실패', async () => {
  const {readPhotoTags} = await import('../app/photo-tags.js');
  const all = Array.from({length:2300}, (_, i) => ({tag_id:'T', source:'onedrive', item_key:`K${i}`, taken_day:null})), asked = [];
  const rt = fail => ({context:{read:() => ({workspace:{id:'w'}})}, api:async path => {
    if (!path.includes('app_photo_tag_items')) return [];
    const q = new URL(path, 'https://x').searchParams, from = Number(q.get('offset')); asked.push(q.get('order'));
    if (fail && from >= 2000) throw new Error('x');
    return all.slice(from, from + Math.min(1000, Number(q.get('limit'))));
  }});
  const got = await readPhotoTags(rt(false));
  assert.equal(new Set(got.links.map(l => l.item_key)).size, 2300); assert.equal(got.links.length, 2300);
  assert.ok(asked.every(o => o === 'tag_id.asc,source.asc,item_key.asc'));
  await assert.rejects(readPhotoTags(rt(true)));
});
