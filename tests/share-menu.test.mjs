// PC공유메뉴(요청함 10/30): 넓은 화면 [공유] → Web2 작은 메뉴. 줄 고르기·사진 복사(image/png)·좁은 화면은 기기 공유 창 그대로.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as shareMenu from '../app/share-menu.js';
import {shareRows, copyImage, wideShare, WIDE_SHARE_QUERY, SHARE_ROW_TEXT, shareFrom} from '../app/share-menu.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const blob = (type = 'image/jpeg') => new Blob([new Uint8Array([1, 2, 3])], {type});

test('메뉴 줄: 사진 3줄, 동영상은 복사 없음, 여러 장은 복사 없음, 기기 공유 창이 없으면 그 줄 없음(SHARE-노트로: 업데이트로 보내기 없음)', () => {
  assert.deepEqual(shareRows({native: true}), ['copy', 'download', 'native']);
  assert.deepEqual(shareRows({native: true}).map(r => SHARE_ROW_TEXT[r]), ['사진 복사', '다운로드', '다른 앱으로 공유…']);
  assert.deepEqual(shareRows({video: true, native: true}), ['download', 'native']);
  assert.deepEqual(shareRows({count: 3, native: true}), ['download', 'native']);
  assert.deepEqual(shareRows({native: false}), ['copy', 'download']);
});

test('넓은 화면 기준은 761px(폰 ≤760px은 기기 공유 창 그대로)', () => {
  assert.equal(WIDE_SHARE_QUERY, '(min-width:761px)');
  assert.equal(wideShare(q => ({matches: q === '(min-width:761px)'})), true);
  assert.equal(wideShare(() => ({matches: false})), false);
  assert.equal(wideShare(undefined), false);
  let called = 0;
  assert.equal(shareFrom({}, {native: () => { called++; }}, {wide: false}), 'native');
  assert.equal(called, 1, '좁은 화면은 바로 native()');
});

test('사진 복사: clipboard.write에 image/png 한 장, PNG가 아니면 바꿔서, 바이트가 없으면 none', async () => {
  const writes = [];
  class Item { constructor(data) { this.data = data; this.types = Object.keys(data); } }
  const nav = {clipboard: {write: async list => { for (const it of list) writes.push({types: it.types, blob: await it.data['image/png']}); }}};
  const converted = [];
  const toPng = async b => { converted.push(b.type); return b.type === 'image/png' ? b : blob('image/png'); };
  assert.equal(await copyImage(async () => blob('image/jpeg'), {nav, Item, toPng}), 'copied');
  assert.deepEqual(writes[0].types, ['image/png']); assert.equal(writes[0].blob.type, 'image/png');
  assert.deepEqual(converted, ['image/jpeg']);
  assert.equal(await copyImage(async () => null, {nav, Item, toPng}), 'none');
  assert.equal(await copyImage(async () => blob(), {nav: {}, Item, toPng}), 'unsupported');
  assert.equal(await copyImage(async () => blob(), {nav: {clipboard: {write: async () => { throw new Error('denied'); }}}, Item, toPng}), 'failed');
});

test('SHARE-노트로: 사진 공유 메뉴에는 잊지 말기로 보내는 길이 없다', () => {
  assert.equal(shareMenu.putInBasket, undefined);
  assert.equal(SHARE_ROW_TEXT.basket, undefined);
  const menu = read('app/share-menu.js');
  assert.doesNotMatch(menu, /basket-upload|uploadBatch|kptu:basket-note-created|'basket'/);
});

test('화면 연결: [공유]가 있는 곳 모두(사진 크게 보기·문서 사진 보기·사진 여러 장) 같은 메뉴, 공용 anchored-menu, 기기 저장 없음', () => {
  const menu = read('app/share-menu.js');
  assert.match(menu, /createAnchoredMenu\(\{id:'shareMenu'/);
  const deviceStores = new RegExp(['local' + 'Storage', 'session' + 'Storage', 'indexed' + 'DB', 'caches' + '\\.'].join('|'));
  assert.ok(!deviceStores.test(menu), '기기 저장 없음');
  assert.match(read('app/photo-strip.js'), /shareFrom\(trigger, \{video:!!item\.video/);
  assert.match(read('app/photo-view.js'), /shareFrom\(trigger, \{count:1/);
  assert.match(read('app/photos.js'), /shareFrom\(trigger, \{count:list\.length/);
  // navigator.share를 직접 부르는 곳은 기존 두 곳뿐(넓은 화면에서는 메뉴의 '다른 앱으로 공유…'로만 닿는다)
  const direct = ['app/photo-share.js', 'app/photos.js'].filter(p => /navigator\.share\(|nav\.share\(/.test(read(p)));
  assert.deepEqual(direct, ['app/photo-share.js', 'app/photos.js']);
});

test('S48-56: [일기에 넣기]는 부르는 쪽이 diary()를 줄 때만, 동영상은 없음', async () => {
  const {shareRows, SHARE_ROW_TEXT} = await import('../app/share-menu.js');
  assert.deepEqual(shareRows({count:2, diary:true}).map(r => SHARE_ROW_TEXT[r]), ['하루 기록으로', '다운로드']);
  assert.deepEqual(shareRows({count:2, diary:true, plant:true}).map(r => SHARE_ROW_TEXT[r]), ['하루 기록으로', '식물에 넣기', '다운로드']);
  assert.deepEqual(shareRows({plant:true}).map(r => SHARE_ROW_TEXT[r]), ['사진 복사', '식물에 넣기', '다운로드']);
  assert.deepEqual(shareRows({video:true, diary:true, plant:true}), ['download']);
});

// 2026-12-25 사용자 결정: 데스크톱 브라우저의 사진 메뉴에는 [다른 앱으로 공유…]가 없다(윈도우 공유 창이 빈 채 멈춤). 화면 폭이 아니라 기기로 가린다.
test('데스크톱 판단: 마우스가 주 입력이고 폰 앱·안드로이드·아이폰이 아닐 때만', async () => {
  const {desktopBrowser} = await import('../app/link-share-model.mjs');
  const fine = q => ({matches: q === '(pointer: fine)'}), coarse = () => ({matches: false});
  const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/141.0';
  assert.equal(desktopBrowser(fine, win), true);
  assert.equal(desktopBrowser(coarse, win), false, '터치 기기');
  assert.equal(desktopBrowser(fine, 'Mozilla/5.0 (Linux; Android 14) SamsungBrowser/27.0'), false, '펼친 폴드');
  assert.equal(desktopBrowser(fine, 'Mozilla/5.0 (Linux; Android 14; wv) KPTUAndroid/0.5.0'), false, '폰 앱');
  assert.equal(desktopBrowser(undefined, win), false);
});

test('데스크톱은 폭이 좁아도 작은 메뉴를 열고 기기 공유 창을 바로 부르지 않는다', () => {
  let called = 0;
  assert.equal(shareFrom(null, {native: () => { called++; }}, {wide: false, desktop: false}), 'native');
  assert.equal(called, 1);
  assert.match(read('app/share-menu.js'), /if \(\(!wide && !desktop\) \|\| !trigger\)/);
  assert.match(read('app/share-menu.js'), /const canNative = !desktop && /);
});

test('[다운로드] 줄: 폰 앱 화면에서는 파일로 저장하지 못하니 받지 않고 안 된다고 말한다(조용히 끝나거나 저장했다고 하지 않음)', async () => {
  const {downloadRow, SHARE_NOTE} = shareMenu, said = [], saved = [], say = text => said.push(text), file = {name: 'a.jpg'};
  let asked = 0; const c = {getFiles: async () => { asked++; return [file]; }};
  assert.equal(await downloadRow(c, say, {inApp: true, save: f => saved.push(f)}), 'app');
  assert.deepEqual([said, saved, asked], [[SHARE_NOTE.appDownload], [], 0]);
  assert.ok(SHARE_NOTE.appDownload.includes(`[${SHARE_ROW_TEXT.native}]`) && !SHARE_NOTE.appDownload.includes('저장했어요'));
  said.length = 0;
  assert.equal(await downloadRow(c, say, {inApp: false, save: f => saved.push(f)}), 'saved');
  assert.deepEqual([said, saved], [[], [file]]);
  // 부르는 쪽이 준 길(사진 화면의 앱 받기)과 동영상 안내는 앱에서도 그대로
  let own = 0; await downloadRow({download: () => { own++; }}, say, {inApp: true}); assert.equal(own, 1);
  assert.equal(await downloadRow({video: true}, say, {inApp: true}), 'video'); assert.deepEqual(said, [SHARE_NOTE.videoDownload]);
});
