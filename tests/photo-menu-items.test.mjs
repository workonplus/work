// S49-9 PHOTO-메뉴항목통일 · UI-업데이트로보내기 · PHOTO-보낸뒤선택풀기(요청함 11/03 17:04·17:06·17:07):
// 사진을 부르는 메뉴의 이름·순서는 공용 목록(app/photo-menu-items.mjs) 하나에서 읽고, 옛 이름('정리함에 넣기'·'업데이트로'·'일기로')은 남지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PHOTO_ACT_TEXT, PHOTO_ACT_SHORT, SEND_ROWS, SEND_NOTE, PHOTO_MENUS, PHOTO_BAR_MENUS, diaryDoneText, shortDay, releaseAfter} from '../app/photo-menu-items.mjs';
import {shareRows, SHARE_ROW_TEXT, SHARE_NOTE} from '../app/share-menu.js';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('이름은 하나: 일기에 넣기, 좁은 칸 앞부분은 같은 이름의 앞 — SHARE-노트로: 업데이트로 보내기는 없음', () => {
  assert.equal(PHOTO_ACT_TEXT.basket, undefined);
  assert.equal(Object.values(PHOTO_ACT_TEXT).includes('업데이트로 보내기'), false);
  assert.equal(PHOTO_ACT_TEXT.diary, '일기로');
  for (const id of Object.keys(PHOTO_ACT_SHORT)) assert.ok(PHOTO_ACT_TEXT[id].startsWith(PHOTO_ACT_SHORT[id]), id);
  assert.deepEqual(SEND_ROWS, ['diary', 'plant']);
  assert.equal(PHOTO_ACT_TEXT.plant, '식물에 넣기');
  for (const k of ['basketBusy', 'basketDone', 'basketFail', 'basketOpen']) assert.equal(SEND_NOTE[k], undefined, k);
  // 공유 메뉴 글자는 공용 목록 그대로.
  for (const id of Object.keys(SHARE_ROW_TEXT)) assert.equal(SHARE_ROW_TEXT[id], PHOTO_ACT_TEXT[id], id);
  assert.equal(SHARE_ROW_TEXT.basket, undefined);
  assert.equal(SHARE_NOTE.basketDone, undefined);
});

test('공유 메뉴 줄 순서 = 항목 표(viewerShare), 보내기 줄 순서는 어느 메뉴든 같다', () => {
  assert.deepEqual(shareRows({native:true, diary:true, plant:true}), PHOTO_MENUS.viewerShare);
  assert.deepEqual(shareRows({count:2, native:true, diary:true, plant:true}), PHOTO_MENUS.viewerShare.filter(id => id !== 'copy'));
  assert.deepEqual(shareRows({video:true, native:true, diary:true, plant:true}), ['download', 'native']);
  // 일기를 주지 않는 화면은 보내기 줄 없음(옛 '업데이트로 보내기'만 남던 자리).
  assert.deepEqual(shareRows({native:true}), ['copy', 'download', 'native']);
  for (const menu of Object.values(PHOTO_MENUS)) assert.equal(menu.includes('basket'), false);
  for (const menu of Object.values(PHOTO_BAR_MENUS)) for (const items of Object.values(menu)) assert.equal(items.includes('basket'), false);
  for (const menu of Object.values(PHOTO_MENUS)) if (menu.some(id => SEND_ROWS.includes(id))) assert.deepEqual(menu.filter(id => SEND_ROWS.includes(id)), SEND_ROWS);
  for (const menu of Object.values(PHOTO_BAR_MENUS)) for (const items of Object.values(menu)) if (items.some(id => SEND_ROWS.includes(id))) assert.deepEqual(items.filter(id => SEND_ROWS.includes(id)), SEND_ROWS);
});

test('PLANTPICK: 식물에 넣기는 크게 보기·고르기·사진 메뉴가 같은 판(photo-plant.js)을 부르고, 부르는 쪽이 준 것만 보인다', () => {
  const photos = read('app/photos.js');
  assert.deepEqual(shareRows({plant:true}), ['copy', 'plant', 'download']);
  // OPS-생활주간운영자만(요청 4882번): 식물 줄은 생활(운영자 기능 키 life)이 있을 때만 — 세 자리 모두 같은 판정(lifeShown) 하나.
  assert.match(photos, /plant:lifeShown\(\) \? \(item, trigger\) => toPlant\(\[item\], trigger\) : null, plants:lifeShown\(\) \? plantsIn : null/);
  assert.match(photos, /plant:lifeShown\(\) \? \(\) => toPlant\(list, trigger, \{fromPick:true\}\) : undefined/);
  assert.match(photos, /lifeShown\(\) \? menuBtn\('data-pm-plant', PHOTO_ACT_TEXT\.plant\) : ''/);
  assert.match(photos, /const lifeShown = \(\) => featureShown\(LIFE_FEATURE, rt\);/);
  assert.equal((photos.match(/openPlantPick\(/g) || []).length, 1);
});

test('알림 한 줄: 11.3 일기에 넣었어요', () => {
  assert.equal(shortDay('2026-11-03'), '11.3');
  assert.equal(diaryDoneText(['2026-11-03']), '11.3 일기에 넣었어요');
  assert.equal(diaryDoneText(['2026-11-02', '2026-11-03']), '11.2 · 11.3 일기에 넣었어요');
});

test('보낸 뒤 고르기 풀기 규칙: 보내기·옮기기는 성공하면 풀고, 실패·별표·받기는 고른 채', () => {
  for (const act of ['diary', 'plant', 'move', 'album', 'delete']) { assert.equal(releaseAfter(act, true), true, act); assert.equal(releaseAfter(act, false), false, act); }
  for (const act of ['star', 'download', 'share', 'basket']) assert.equal(releaseAfter(act, true), false, act);
});

test('사진 메뉴들은 공용 목록을 읽고 옛 이름이 남지 않는다(같은 종류 전수)', () => {
  const photos = read('app/photos.js'), menu = read('app/share-menu.js'), strip = read('app/photo-strip.js'), share = read('app/basket-share.js');
  assert.match(photos, /from '\.\/photo-menu-items\.mjs'/);
  assert.match(menu, /from '\.\/photo-menu-items\.mjs'/);
  assert.doesNotMatch(share, /photo-menu-items/);
  // SHARE-노트로: 사진 화면의 '업데이트로 보내기' 부르는 곳·처리기는 모두 없다.
  for (const [name, src] of [['photos.js', photos], ['share-menu.js', menu], ['photo-strip.js', strip]]) {
    assert.doesNotMatch(src, /data-pm-basket|putInBasket|basketDoneText|SEND_NOTE\.basket|PHOTO_ACT_TEXT\.basket|'basket', item|where === 'basket'|basket:\(\) =>|basket:acts/, name);
  }
  for (const [name, src] of [['photos.js', photos], ['share-menu.js', menu], ['basket-share.js', share]]) {
    assert.doesNotMatch(src, /'정리함에 넣기'|'정리함에 넣었어요'|'업데이트로'\)|>일기로<|>업데이트</, name);
  }
  // 크게 보기 [공유]에도 [일기에 넣기]: photos.js가 diary를 주고 photo-strip.js가 공유 메뉴로 넘긴다.
  assert.match(photos, /diary:\(item, trigger\) => sendItemsTo\('diary', \[item\], trigger\)/);
  assert.match(strip, /diary:diary && !item\.video \? \(\) => diary\(item, trigger\) : undefined/);
  // 고른 사진에서 보냈으면 성공 뒤 풀기, 실패면 [다시].
  assert.match(photos, /releaseAfter\(where, true\) && select\.active\) \{ select\.stop\(\); paintSelect\(\); \}/);
  assert.match(photos, /label:SEND_NOTE\.retry/);
  // 폰 공유 창 이름(앱 새 판에 들어감).
  const manifest = read('android-app/app/src/main/AndroidManifest.xml');
  // SHARE-노트로: 기본 공유 칸은 새 노트로 바로 넣는다(SEND·SEND_MULTIPLE 두 칸).
  assert.equal((manifest.match(/android:label="WORK ON\+ 노트로 보내기"/g) || []).length, 2);
  assert.doesNotMatch(manifest, /잊지 말기로 보내기|업데이트로 보내기/);
  assert.doesNotMatch(manifest, /android:label="노동조합\+ 정리함"/);
});

// PHOTO-아래줄정돈(S49-34, 요청함 11/04 11:40·사용자 결정 12:06 'A안'): 아래 줄은 다섯 칸까지. 나머지 기능은 [공유 ▾]·[편집 ▾]·[더보기] 안 글자 항목.
test('아래 줄은 다섯 칸까지: 고르기 줄·크게 보기 줄 모두, 빠진 기능은 ▾·더보기 안에 다 있다', async () => {
  const {PHOTO_ACT_DEF, photoActButton, photoActButtons} = await import('../app/photo-act-bar.mjs');
  const {PHOTO_BAR_MAX, PHOTO_BAR_MENUS, barItemText} = await import('../app/photo-menu-items.mjs');
  assert.equal(PHOTO_BAR_MAX, 5);
  assert.deepEqual([...PHOTO_MENUS.viewBar], ['star', 'share', 'edit', 'delete', 'more']);
  assert.deepEqual([...PHOTO_MENUS.selectBar], ['star', 'share', 'move', 'delete', 'more']);
  for (const key of ['viewBar', 'selectBar']) {
    assert.ok(PHOTO_MENUS[key].length <= PHOTO_BAR_MAX, `${key} 칸 수`);
    for (const id of PHOTO_MENUS[key]) { assert.ok(PHOTO_ACT_DEF[id], id); assert.ok(PHOTO_ACT_TEXT[id], id); }
  }
  // 예전 아래 줄 기능(받기·일기·업데이트·옮기기·앨범·편집·정보수정·정보·되돌리기·이름)이 모두 메뉴 안에 있다.
  const inView = new Set([...Object.values(PHOTO_BAR_MENUS.viewBar).flat(), ...PHOTO_MENUS.viewBar]);
  const inSelect = new Set([...Object.values(PHOTO_BAR_MENUS.selectBar).flat(), ...PHOTO_MENUS.selectBar]);
  for (const id of ['star', 'delete', 'down', 'diary', 'move', 'tag', 'untag', 'restore', 'rename', 'edit', 'info', 'detail']) assert.ok(inView.has(id), `크게 보기에 ${id}`);
  for (const id of ['star', 'delete', 'down', 'diary', 'move', 'tag', 'untag', 'restore', 'rename', 'info']) assert.ok(inSelect.has(id), `고르기에 ${id}`);
  assert.equal(inView.has('basket') || inSelect.has('basket'), false);
  // 공유 ▾ 안: 크게 보기 = 사진 복사·일기·받기·다른 앱, 고르기 = 복사 빼고 같은 순서.
  assert.deepEqual([...PHOTO_BAR_MENUS.viewBar.share], ['copy', 'diary', 'plant', 'down', 'native']);
  assert.deepEqual([...PHOTO_BAR_MENUS.selectBar.share], ['diary', 'plant', 'down', 'native']);
  // S71-62 PHOTO-설명: [수정 ▾] 끝에 '설명', 고르기 [메뉴] 끝에 '설명 붙이기'(같은 칸 재사용).
  assert.deepEqual([...PHOTO_BAR_MENUS.viewBar.edit], ['edit', 'info', 'desc']);
  assert.equal(PHOTO_BAR_MENUS.selectBar.more.at(-1), 'descAdd');
  assert.equal(barItemText('desc'), '설명');
  assert.equal(barItemText('descAdd'), '설명 붙이기');
  assert.equal(barItemText('tag'), '앨범에 넣기');
  // 그리기 코드는 한 곳, 아이콘은 모두 같은 선 아이콘(글자 모양 ✚ ↥ # ↩ 없음), ▾ 칸은 공유·편집만.
  const html = photoActButtons(PHOTO_MENUS.viewBar, id => `data-x="${id}"`);
  for (const id of PHOTO_MENUS.viewBar) assert.equal((html.match(new RegExp(`data-x="${id}"`, 'g')) || []).length, 1, id);
  assert.doesNotMatch(html, /[✚↥↩#−]/);
  assert.equal((html.match(/<svg/g) || []).length, PHOTO_MENUS.viewBar.length);
  assert.equal((html.match(/kptu-act-caret/g) || []).length, 2);
  assert.match(photoActButton('delete', 'data-x'), /class="kptu-act kptu-act-danger"/);
  const photos = read('app/photos.js'), strip = read('app/photo-strip.js');
  assert.ok(read('app/photo-strip.js').includes("const STRIP_BASIC_BAR = Object.freeze(['star', 'share', 'edit', 'delete', 'detail'])") && PHOTO_ACT_DEF.detail, '일기 기본 줄도 다섯 칸'); // 사진 화면이 아닌 곳의 크게 보기
  assert.match(photos, /photoActButtons\(PHOTO_MENUS\.selectBar/);
  assert.match(strip, /photoActButtons\(barIds, barAttr\)/);
  assert.doesNotMatch(strip, /actInner\(/);
  assert.match(read('docs/design-decisions.md'), /PHOTO-아래줄정돈[^\n]*다섯 칸/);
});

// PHOTO-업데이트반응없음(S49-34): 작은 알림(#kptuNotice)이 크게 보기(z-index 1000) 뒤에 깔려 아래 줄 버튼을 눌러도 아무 반응이 없어 보였다.
test('크게 보기가 열려 있으면 작은 알림·되돌리기 알림·확인창이 크게 보기보다 위에 뜬다', () => {
  const css = read('app/diary.css');
  const viewer = Number(/\.diary-viewer\{[^}]*?z-index:(\d+)/.exec(css)?.[1]);
  const over = Number(/body:has\(\[data-diary-viewer\]\) > :is\(([^)]*)\)(?::where\(:not\([^)]*\)\))?\{\s*z-index:(\d+)/.exec(css)?.[2]);
  assert.ok(viewer > 0 && over > viewer, `viewer ${viewer} / over ${over}`);
  for (const sel of ['.kptu-ask', '.kptu-notice', '.kptu-undo-notice', '.toast']) assert.match(css, new RegExp(`body:has\\(\\[data-diary-viewer\\]\\) > :is\\([^)]*${sel.replace('.', '\\.')}`), sel);
});

test('S53-10 사진 [폴더] ⋯ [지우기]는 늘 맨 아래 — 못 지우면 흐리게, 누르면 이유 한 줄', async () => {
  const {folderDeleteOff, FOLDER_DELETE_OFF} = await import('../app/photo-menu-items.mjs');
  assert.equal(folderDeleteOff('od', {top: false, can: true}), '');
  assert.equal(folderDeleteOff('od', {top: true, can: true}), 'odTop');
  assert.equal(folderDeleteOff('od', {top: false, can: false}), 'odLink');
  assert.equal(folderDeleteOff('phone', {ops: true, trashable: true}), '');
  assert.equal(folderDeleteOff('phone', {ops: false}), 'phoneOld');
  assert.equal(folderDeleteOff('phone', {ops: true, trashable: false}), 'phoneTop');
  assert.equal(folderDeleteOff('gd', {can: false}), 'gdLink');
  for (const k of ['odTop', 'odLink', 'phoneOld', 'phoneTop', 'gdLink']) assert.ok(FOLDER_DELETE_OFF[k].length <= 100, k);
  const {readFileSync} = await import('node:fs');
  const s = readFileSync(new URL('../app/photos.js', import.meta.url), 'utf8');
  for (const [from, to, attr] of [['const folderMenu', 'const phoneFolderMenu', 'data-fm-delete'], ['const phoneFolderMenu', 'const gdFolderMenu', 'data-pfm-delete'], ['const gdFolderMenu', 'const gdMenu', 'data-gfm-delete']]) {
    const menu = s.slice(s.indexOf(from), s.indexOf(to));
    assert.match(menu, new RegExp(`delBtn\\('${attr}'`), attr);
    assert.match(menu, /if \(offPressed\(b\)\) return;/, from);
    assert.doesNotMatch(menu, new RegExp(`\\? menuBtn\\('${attr}'`), attr); // 조건으로 빼지 않는다
  }
  assert.match(s, /aria-disabled="true" data-off="\$\{off\}"/);
  assert.match(readFileSync(new URL('../app/od-link.css', import.meta.url), 'utf8'), /\.od-link-menu button\[aria-disabled="true"\]/);
});

test('S53-12 사진 한 장 ⋯·고르기 줄·크게 보기·파일 고르기 막대 — 못 하는 [지우기]·[옮기기]·[휴지통]은 숨기지 않고 흐리게, 누르면 이유 한 줄', async () => {
  const {photoOffWhy, PHOTO_OFF_TEXT} = await import('../app/photo-menu-items.mjs');
  for (const act of ['delete', 'move']) for (const kind of ['phone', 'gdrive', 'od', undefined]) {
    const t = photoOffWhy(act, kind);
    assert.ok(t && t.length <= 100, `${act}/${kind}`);
  }
  assert.equal(photoOffWhy('delete', 'gdrive'), PHOTO_OFF_TEXT.delete.gdrive);
  assert.equal(photoOffWhy('delete', 'od'), photoOffWhy('delete', undefined)); // 출처 표시 없는 사진 = 원드라이브
  assert.ok(photoOffWhy('rename', 'gdrive'));
  assert.equal(photoOffWhy('nope', 'od'), '');
  const photos = read('app/photos.js');
  // 사진 한 장 ⋯: [지우기]는 조건으로 빼지 않고 맨 아래(del), 못 지우면 흐리게(pm-<출처>) — 누르면 offPressed가 이유 한 줄.
  const menu = photos.slice(photos.indexOf('const photoMenu'), photos.indexOf('const canInfo'));
  assert.match(menu, /delBtn\('data-pm-delete', canDel \? '' : `pm-\$\{kind\}`\)/);
  assert.match(menu, /if \(offPressed\(b\)\) return;/);
  assert.match(menu, /, del\]\.join\(''\)/);
  assert.match(photos, /off\.startsWith\('pm-'\) \? photoOffWhy\('delete', off\.slice\(3\)\)/);
  // 고르기 줄·크게 보기: actAvail이 why를 주면 칸은 눌리고(aria-disabled) 누르면 그 한 줄. 예전 deleteWhy는 photoOffWhy 한 곳으로.
  assert.doesNotMatch(photos, /function deleteWhy/);
  assert.match(photos, /case 'move': \{ const blocked = !group\.some\(ownable\); return \{disabled: none \|\| busy \|\| blocked, \.\.\.off\('move', blocked\)\}; \}/);
  assert.match(photos, /if \(id === 'delete' \|\| id === 'move'\) \{ b\.setAttribute\('aria-disabled', String\(!!why\)\)/);
  assert.match(photos, /\[data-photos-act-move\]'\)\) \{ if \(b\.getAttribute\('aria-disabled'\) === 'true'\) \{ notify\(b\.dataset\.photosWhy/);
  assert.match(photos, /openBarMenu\(b, selectMoreRows\(pickedItems\(\)\), id => runBarItem\(id, b\), why => notify\(why\)\)/);
  const strip = read('app/photo-strip.js');
  assert.match(strip, /disabled:!!a\.disabled && !a\.why, \.\.\.\(a\.why \? \{why:a\.why\} : \{\}\)/);
  assert.match(strip, /why => note\(why, 3000\)\)/);
  const bar = read('app/photo-bar-menu.js');
  assert.match(bar, /r\.why \? ' aria-disabled="true"' : ''/);
  assert.match(bar, /if \(row\?\.why\) ctx\?\.off\?\.\(row\.why\); else ctx\?\.run\(id\);/);
  // [파일] 고르기 막대·미리보기 줄: 폰에 못 씀·바구니 PC 앱이 휴지통을 모름 → 흐린 [휴지통](data-fx-off), 누르면 ⋯ 메뉴와 같은 글(offText).
  const files = read('app/files.js');
  // UI-고르기막대(S69-85): 막대 단추는 아이콘·글자 칸이 있어 표시는 data-fx-trash 바로 뒤에 붙인다(같은 단추·같은 글).
  assert.match(files, /const trashOff = \(html, code\) => html\.replace\(\/data-fx-trash\(\?=\[\\s>\]\)\/, m => `\$\{m\} aria-disabled="true" data-fx-off="\$\{code\}"`\);/);
  for (const re of [/countHtml\(`\$\{n\}개 · \$\{SOURCE_NAME\[PC\]\} · 보기·열기만`, PC_READONLY_TEXT\) \+ trashOff\(PH_TRASH_HTML, 'pc'\)\);/, /: trashOff\(PH_TRASH_HTML, 'pc'\);/, /\+ PH_TRASH_HTML : trashOff\(PH_TRASH_HTML, 'ph'\)\)/]) assert.match(files, re);
  // S73-121 FILES-누르면열기: 덮는 상세 창 아래 동작 줄(PV_TRASH_HTML)은 지웠다.
  assert.ok(!files.includes('PV_TRASH_HTML'));
  const click = files.indexOf("b.matches('[data-fx-trash]') && b.dataset.fxOff");
  assert.ok(click > 0 && click < files.indexOf("if (b.matches('[data-fx-trash]')) { trashRows"));
});
