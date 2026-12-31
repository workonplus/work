// V91-NM1 ② NOTE-공유하나로: [공유…] 창 계산 — 켜진 것 글자, 링크·블로그 칸(잠근 폴더는 새로 열지 않고 켜진 것만 끔), 블로그가 꺼졌거나 게시판이 없으면 고르기 창.
import test from 'node:test';
import assert from 'node:assert/strict';
import {sharePanelView, shareOnText, shareChipText, SHARE_MENU_LABEL, SHARE_SEND} from '../app/note-share-panel-model.mjs';
import {PUB_ON, PUB_OFF, PUB_NONE} from '../app/note-publish-model.mjs';

test('메뉴 한 줄 [공유…] · 켜진 것 글자 · 읽기 머리 칩', () => {
  assert.equal(SHARE_MENU_LABEL, '공유…');
  assert.equal(shareOnText({linkOn: true, blogOn: true}), '링크·블로그');
  assert.equal(shareOnText({linkOn: true}), '링크');
  assert.equal(shareOnText({blogOn: true}), '블로그');
  assert.equal(shareOnText({}), '');
  assert.equal(shareChipText({linkOn: true, blogOn: true}), '공유 중 · 링크 · 블로그');
  assert.equal(shareChipText({}), '');
  assert.deepEqual(SHARE_SEND.map(x => x[1]), ['글만', 'PDF', 'HTML']);
});

test('링크 칸: 꺼짐 = 열기만, 열림 = 복사·끄기, 잠근 폴더는 새로 열지 않음, 상태를 못 읽었으면 칸 없음', () => {
  const v = pub => sharePanelView({pub}).link;
  assert.equal(v({ready: false}), null);
  assert.deepEqual(v({ready: true, state: PUB_NONE}), {on: false, canOn: true, canOff: false, canCopy: false, note: '링크를 아는 사람은 로그인 없이 봐요 · 노트를 수정하면 같이 바뀜', share: ''});
  assert.equal(v({ready: true, state: PUB_OFF}).canOn, true, '멈춘 링크는 다시 켜면 같은 링크');
  assert.deepEqual(v({ready: true, state: PUB_ON}), {on: true, canOn: false, canOff: true, canCopy: true, note: '스위치를 끄면 링크가 닫혀요(받은 사람도 못 봄) · 다시 켜면 같은 링크', share: ''});
  assert.deepEqual(v({ready: true, state: PUB_NONE, locked: true}), {on: false, canOn: false, canOff: false, canCopy: false, note: '잠근 폴더의 노트는 링크를 새로 열지 않아요', share: ''});
  const lockedOn = v({ready: true, state: PUB_ON, locked: true});
  assert.equal(lockedOn.canOff, true); assert.equal(lockedOn.canCopy, false);
});

test('블로그 칸: 블로그를 켠 계정만, 올라간 글은 게시판·날짜·고친 뒤 안 바꿈, 꺼진 블로그·게시판 없음은 고르기 창', () => {
  assert.equal(sharePanelView({blog: {available: false}}).blog, null);
  const boards = [{id: 'b1', name: '일기'}];
  const off = sharePanelView({blog: {available: true, enabled: true, boards, post: null}}).blog;
  assert.equal(off.on, false); assert.equal(off.canOn, true); assert.equal(off.pickFirst, false);
  assert.equal(sharePanelView({blog: {available: true, enabled: false, boards, post: null}}).blog.pickFirst, true);
  assert.equal(sharePanelView({blog: {available: true, enabled: true, boards: [], post: null}}).blog.pickFirst, true);
  const post = {live: true, boardId: 'b1', publishedAt: '2026-12-05T10:00:00Z', republishedAt: ''};
  const on = sharePanelView({blog: {available: true, enabled: true, boards, post, note: {updated_at: '2026-12-06T10:00:00Z'}}}).blog;
  assert.equal(on.on, true); assert.equal(on.canAgain, true); assert.equal(on.canOff, true);
  assert.match(on.where, /^일기 게시판 · (2026\.)?12\.05 올림$/);
  assert.equal(on.stale, true, '노트를 올린 뒤에 고쳤으면');
  const locked = sharePanelView({blog: {available: true, enabled: true, boards, post: null, locked: true}}).blog;
  assert.equal(locked.canOn, false); assert.equal(locked.note, '잠근 폴더의 노트는 블로그에 새로 올리지 않아요');
  const lockedOn = sharePanelView({blog: {available: true, enabled: true, boards, post, locked: true}}).blog;
  assert.equal(lockedOn.canOff, true); assert.equal(lockedOn.canAgain, false);
  assert.equal(sharePanelView({pub: {ready: true, state: PUB_ON}, blog: {available: true, enabled: true, boards, post}}).on, '링크·블로그');
});

test('SHR2 링크 칸 [다른 앱으로 공유]: 공유 창 길이 있을 때만, 열림 = 누름, 닫힘 = 흐림, 잠근 폴더(새로 열 수 없음·복사 없음) = 없음', () => {
  const v = (pub, canShare) => sharePanelView({pub, canShare}).link.share;
  assert.equal(v({ready: true, state: PUB_ON}, false), '', '공유 창 길이 없는 화면(PC·펼친 폴드)은 그리지 않음');
  assert.equal(v({ready: true, state: PUB_NONE}, false), '');
  assert.equal(v({ready: true, state: PUB_ON}, true), 'ready');
  assert.equal(v({ready: true, state: PUB_NONE}, true), 'wait');
  assert.equal(v({ready: true, state: PUB_OFF}, true), 'wait');
  assert.equal(v({ready: true, state: PUB_NONE, locked: true}, true), '');
  assert.equal(v({ready: true, state: PUB_ON, locked: true}, true), '');
});

test('SHR2 단추 글자: 링크 [다른 앱으로 공유] · 블로그 [노트 반영](옛 지금 노트로 바꾸기)', async () => {
  const {SHARE_WORDS} = await import('../app/note-share-panel-model.mjs');
  assert.equal(SHARE_WORDS.linkShare, '다른 앱으로 공유');
  assert.equal(SHARE_WORDS.blogAgain, '노트 반영');
});

test("요청 5543번 '함께 넣기': 보내기는 그때 고른 값, 링크는 서버에 저장된 값 — 없는 쪽은 흐리고 칸은 늘 둘", () => {
  const view = marks => sharePanelView({pub: {ready: true, state: 'on'}, marks});
  const none = sharePanelView({pub: {ready: true, state: 'on'}});
  assert.equal(none.sendWith, undefined, '넘기지 않으면 줄이 없다(다른 화면 그대로)');
  assert.equal(none.link.with, undefined);
  const v = view({counts: {highlights: 2, comments: 0}, pick: {highlights: true, comments: true}, link: {ready: true, highlights: false, comments: true}});
  assert.deepEqual(v.sendWith, [{key: 'highlights', label: '형광펜', on: true, enabled: true}, {key: 'comments', label: '댓글', on: false, enabled: false}]);
  // 링크: 하나도 없는 쪽은 새로 켜지 못하지만, 켜져 있으면 끌 수 있다.
  assert.deepEqual(v.link.with, [{key: 'highlights', label: '형광펜', on: false, enabled: true}, {key: 'comments', label: '댓글', on: true, enabled: true}]);
  // 링크가 닫혀 있으면 링크 쪽은 모두 흐림(보내기 쪽은 그대로).
  const off = sharePanelView({pub: {ready: true, state: 'off'}, marks: {counts: {highlights: 1, comments: 1}, pick: {}, link: {ready: true, highlights: true}}});
  assert.deepEqual(off.link.with.map(c => [c.on, c.enabled]), [[true, false], [false, false]]);
  assert.deepEqual(off.sendWith.map(c => [c.on, c.enabled]), [[false, true], [false, true]]);
  // 서버에 칸이 아직 없으면(ready 아님) 링크 쪽은 흐림.
  const old = view({counts: {highlights: 1, comments: 1}, pick: {}, link: {ready: false}});
  assert.deepEqual(old.link.with.map(c => c.enabled), [false, false]);
  // 잠근 폴더 노트: 새로 켜지 않고, 켜진 것만 끈다.
  const locked = sharePanelView({pub: {ready: true, state: 'on', locked: true}, marks: {counts: {highlights: 1, comments: 1}, pick: {}, link: {ready: true, highlights: true, comments: false}}});
  assert.deepEqual(locked.link.with.map(c => [c.on, c.enabled]), [[true, true], [false, false]]);
});
