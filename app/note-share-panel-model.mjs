// V91-NM1 ② NOTE-공유하나로(이슈 3790, 사용자 2026-12-08 14:31 "이거 4개를 각각 따로 둘 필요가 있을까? … 다 공유에서 파생된 세부 옵션이잖아",
// 확정 시안 docs/design/approved/note-share-one.html): 노트 메뉴의 [공유]·[공유 링크 만들기·링크 복사·게시 멈춤]·[블로그에 게시·다시 게시·공개 끄기]를
// [공유…] 한 줄로 합치고, 누르면 창 하나에 세 칸(보내기·링크·블로그). 이 파일은 그 창이 무엇을 보일지의 계산 한 곳(화면 없음, 시험 가능).
// 켜고 끌 수 있는지는 기존 계산(링크 pubMenu · 블로그 blogMenu)을 그대로 따른다 — 잠근 폴더 노트는 새로 열지 않고, 켜진 것만 끈다.
import {pubMenu, PUB_ON} from './note-publish-model.mjs';
import {blogMenu, shortDate, noteChanged} from './blog-app-model.mjs';

export const SHARE_MENU_LABEL = '공유…';
export const SHARE_TITLE = '공유';
export const SHARE_SEND = Object.freeze([['text', '글만'], ['pdf', 'PDF'], ['html', 'HTML']]);
export const SHARE_WORDS = Object.freeze({
  send: '보내기', sendNote: '지금 한 번 보내요 · 보낸 뒤 노트를 수정해도 안 바뀜',
  link: '링크', linkOn: '열림', linkOff: '꺼짐',
  linkNoteOff: '링크를 아는 사람은 로그인 없이 봐요 · 노트를 수정하면 같이 바뀜',
  linkNoteOn: '스위치를 끄면 링크가 닫혀요(받은 사람도 못 봄) · 다시 켜면 같은 링크',
  linkLocked: '잠근 폴더의 노트는 링크를 새로 열지 않아요',
  linkMake: '링크 열고 복사', linkCopy: '링크 복사', linkShare: '다른 앱으로 공유',
  blog: '블로그', blogOn: '올라감', blogOff: '안 올림',
  blogNoteOff: '내 블로그 게시판에 올려요 · 누구나 볼 수 있음',
  blogLocked: '잠근 폴더의 노트는 블로그에 새로 올리지 않아요',
  blogNoteOnTail: '스위치를 끄면 블로그에서 내려요(글은 노트에 그대로)',
  blogStale: '노트를 수정한 뒤 아직 안 바꿈',
  // 요청 5543번: 보내기·링크에 형광펜·댓글을 함께 넣을지(따로 켜고 끔, 기본 꺼짐). 낱말은 용어 기준표(형광펜 · 댓글).
  withLabel: '함께 넣기', withHighlights: '형광펜', withComments: '댓글',
  withSendTail: '글만은 댓글만', withLinkTail: '나중 것도 보임',
  blogUp: '게시', blogAgain: '노트 반영', blogView: '글 보기', blogCopy: '링크 복사', board: '게시판',
});

// 메뉴 [공유…] 오른쪽 작은 글자 · 노트 읽기 머리 칩: 지금 켜진 것('링크·블로그' · '링크' · '블로그' · '').
export function shareOnParts({linkOn = false, blogOn = false} = {}) {
  return [linkOn ? '링크' : '', blogOn ? '블로그' : ''].filter(Boolean);
}
export const shareOnText = state => shareOnParts(state).join('·');
// 노트 읽기 머리 한 줄 칩 글자: 켜진 것이 있을 때만 '공유 중 · 링크 · 블로그'.
export const shareChipText = state => { const parts = shareOnParts(state); return parts.length ? ['공유 중', ...parts].join(' · ') : ''; };

// 창 한 번 그릴 값. pub: {ready, state, locked} · blog: {available, post, locked, enabled, boards:[{id,name}], note}.
// canShare: 이 화면에 기기 공유 창 길이 있는가(note-share.js canShareLink — 폰 navigator.share 또는 폰 앱 다리, 넓은 화면은 없음).
// SHR2(요청 3960): 링크 칸 [링크 복사] | [다른 앱으로 공유] 두 단추. link.share = 'ready'(열린 링크를 공유 창으로) · 'wait'(링크가 닫혀 흐림 —
// 옆 [링크 열고 복사]나 스위치로 먼저 연다) · ''(그리지 않음: 공유 창 길이 없는 화면, 잠근 폴더에서 새로 열 수 없음·복사도 안 됨).
// 요청 5543번 '함께 넣기' 체크 칸 둘(형광펜·댓글). marks: {counts:{highlights, comments} 이 노트에 있는 수, pick:{highlights, comments} 이번 보내기에 고른 것,
// link:{ready, highlights, comments} 서버에 저장된 이 링크의 켬 값(ready = 서버에 칸이 있음)}.
// - 보내기: 그때 고르는 값(저장 없음). 노트에 하나도 없는 쪽은 흐림.
// - 링크: 서버에 저장된 값. 링크가 열려 있을 때만 바꾼다. 하나도 없는 쪽은 흐림(켜져 있으면 끌 수는 있다). 잠근 폴더 노트는 새로 켜지 않고 끄기만.
// 칸은 늘 둘 다 그린다(있고 없음에 따라 줄이 생겼다 사라지지 않게).
const WITH_KEYS = [['highlights', 'withHighlights'], ['comments', 'withComments']];
function withChips(marks, {link = null, locked = false} = {}) {
  const counts = marks?.counts || {}, state = link ? marks?.link || {} : marks?.pick || {};
  return WITH_KEYS.map(([key, word]) => {
    const on = !!state[key], has = (counts[key] || 0) > 0;
    const enabled = link ? !!link.on && !!state.ready && (on || (has && !locked)) : has;
    return {key, label: SHARE_WORDS[word], on: link ? on : on && has, enabled};
  });
}
export function sharePanelView({pub = {}, blog = {}, canShare = false, marks = null} = {}) {
  const linkKeys = pub.ready ? pubMenu(pub.state, {locked: !!pub.locked}) : [];
  const linkOn = !!pub.ready && pub.state === PUB_ON;
  const link = pub.ready ? {
    on: linkOn,
    canOn: linkKeys.includes('make'), canOff: linkKeys.includes('stop'), canCopy: linkKeys.includes('copy'),
    note: linkOn ? SHARE_WORDS.linkNoteOn : pub.locked ? SHARE_WORDS.linkLocked : SHARE_WORDS.linkNoteOff,
    share: !canShare ? '' : linkOn ? (linkKeys.includes('copy') ? 'ready' : '') : (linkKeys.includes('make') ? 'wait' : ''),
    ...(marks ? {with: withChips(marks, {link: {on: linkOn}, locked: !!pub.locked})} : {}),
  } : null;
  const blogKeys = blog.available ? blogMenu(blog.post, {locked: !!blog.locked}) : [];
  const blogOn = !!blog.available && !!blog.post?.live;
  let blogView = null;
  if (blog.available) {
    const boards = Array.isArray(blog.boards) ? blog.boards : [];
    const boardName = blogOn ? (boards.find(b => b.id === blog.post.boardId)?.name || '') : '';
    const day = blogOn ? shortDate(blog.post.republishedAt || blog.post.publishedAt) : '';
    blogView = {
      on: blogOn,
      canOn: blogKeys.includes('make'), canOff: blogKeys.includes('off'), canAgain: blogKeys.includes('again'),
      // 블로그가 꺼져 있거나 게시판이 없으면 블로그 게시 창(블로그 이름·새 게시판)을 거쳐 올린다 — 창 안 [게시판 ▾]는 게시판이 있을 때만.
      pickFirst: !blog.enabled || !boards.length,
      boards,
      where: blogOn ? [boardName ? `${boardName} 게시판` : '', day ? `${day} 올림` : ''].filter(Boolean).join(' · ') : '',
      stale: blogOn && noteChanged(blog.post, blog.note),
      note: blogOn ? '' : blog.locked ? SHARE_WORDS.blogLocked : SHARE_WORDS.blogNoteOff,
    };
  }
  return {send: SHARE_SEND, ...(marks ? {sendWith: withChips(marks)} : {}), link, blog: blogView, on: shareOnText({linkOn, blogOn})};
}
