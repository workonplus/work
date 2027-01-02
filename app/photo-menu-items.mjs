// PHOTO-메뉴항목통일 · UI-업데이트로보내기 (요청함 11/03 17:04·17:06, S49-9): 사진을 부르는 메뉴의 항목 이름·순서를 이 한 곳에서 읽는다.
// 같은 일을 메뉴마다 다르게 부르던 것('정리함에 넣기'·'업데이트로'·'업데이트')을 '업데이트로 보내기' 하나로, '일기로'를 '일기에 넣기' 하나로 맞췄다.
// 일기에 넣기 = 찍은 날 일기(diary-send.js). SHARE-노트로(2026-11-28 사용자 결정): '업데이트로 보내기'(잊지 말기로 보냄)는 모든 사진 메뉴에서 없앴다.
// DOM 없이 읽히는 순수 모듈(시험이 그대로 읽는다). 화면 그리기는 share-menu.js·photos.js·photo-strip.js가 한다.
import {word, APP_NAME} from './brand/brand.mjs';
import {MENU_WORDS} from './menu-words.mjs';

export const PHOTO_ACT_TEXT = Object.freeze({
  select: '선택',
  star: '별표',
  share: '공유',
  more: '메뉴',
  copy: '사진 복사',
  diary: '일기로',
  plant: '식물에 넣기', // PLANTPICK(요청 4187): 고른 사진을 생활 › 식물 한 그루에(photo-plant.js)
  // original = 정보 칸의 원본 받는 단추·링크.
  download: MENU_WORDS.download,
  original: `원본 ${MENU_WORDS.download}`,
  native: '다른 앱으로 공유…',
  // PHOTO-정보수정버튼(S49-18): 사진 정보(찍은 시각·위치) 고치기 — 아래 줄·우클릭 메뉴·크게 보기 모두 이 이름 하나.
  info: '정보 수정',
  // PHOTO-크게보기메뉴통일(S49-23): 고르기 아래 줄과 크게 보기 아래 줄이 같은 버튼 목록(PHOTO_MENUS.selectBar·viewBar)을 이 이름으로 그린다.
  down: MENU_WORDS.download,
  move: '옮기기',
  tag: '앨범',
  untag: '앨범에서 빼기',
  restore: '폰으로 되돌리기',
  rename: '이름 바꾸기',
  // 이슈 5619번: 위치 없는 사진에 위치 넣기, 내가 넣은 위치 바꾸기·지우기. 고르기 막대·사진 메뉴·정보 칸이 같은 말을 쓴다.
  locPut: '위치 넣기',
  locSet: '위치 바꾸기',
  locDel: '위치 지우기', // ui-words-ok 사진을 삭제하는 것이 아니라 넣은 위치만 지운다(고른 시안의 말)
  edit: '수정',
  detail: '정보',
  delete: '삭제',
  // S71-62 PHOTO-설명(사용자 결정 2026-11-26: 설명 하나로 — 태그 칸 없음): 크게 보기 [수정 ▾] '설명', 고르기 [메뉴] '설명 붙이기'(있던 설명 뒤에 더하기).
  desc: '설명',
  descAdd: '설명 붙이기',
  // PHOTO-더하기 P7(요청 4180번 ①-7): 고른 사진·보고 있는 사진을 사업 보고·조직 기록에(photo-to-record.js). 창이 뜨는 항목이라 끝 '…'(MN4).
  record: '업무 기록에 넣기…',
  // PHOTO-더하기 ⑤(요청 4180번 ①-5): 사진 속 글자를 폰 안에서 읽는 판(photo-text.js). 이 기능을 아는 폰 앱에서만 보인다.
  text: '글자 꺼내기',
  // PHOTO-사람 ③-3: [사람] 한 사람 화면에서 고르면 별표·옮기기 자리에 서는 두 칸, 한 장만 골랐을 때 공유 자리에 서는 [대표 사진으로](photos-people-link.js bar).
  personMove: '다른 사람으로',
  personNot: '이 사람 아님',
  personCover: '대표 사진으로',
});

// 아이콘 줄처럼 칸이 좁은 곳에서 보이는 앞부분. PHOTO-아래줄정돈(S49-34)부터 아래 줄에 [일기]·[업데이트] 단추가 없어 비어 있다(메뉴 안에서는 온이름).
export const PHOTO_ACT_SHORT = Object.freeze({});

// 보내기 줄(어느 메뉴에서든 같은 자리). SHARE-노트로: 옛 '업데이트로 보내기' 줄은 없앴다.
export const SEND_ROWS = Object.freeze(['diary', 'plant']);

export const SEND_NOTE = Object.freeze({
  diaryBusy: '일기에 넣는 중…',
  diaryDone: '일기에 넣었어요',
  diaryOpen: '일기 보기',
  retry: '다시',
});

// '11.3' 꼴 짧은 날짜(알림 한 줄용). YYYY-MM-DD가 아니면 그대로.
export const shortDay = day => { const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(day || '')); return m ? `${Number(m[1])}.${Number(m[2])}` : String(day || ''); };
// 일기에 넣은 뒤 알림 한 줄: 한 날이면 '11.3 일기에 넣었어요', 여러 날이면 '11.3 · 11.4 일기에 넣었어요'.
export const diaryDoneText = days => `${(days || []).map(shortDay).join(' · ')} 일기에 넣었어요`.trim();

// 고른 뒤 동작이 끝나면 고르기를 풀지(true) 그대로 둘지(false). 규칙(docs/design-decisions.md PHOTO-보낸뒤선택풀기):
// 보내기·옮기기·넣기는 성공하면 풀고, 실패하면 고른 것을 그대로 둔다. 별표·받기처럼 그 자리에서 표시만 바뀌거나 기기로 받는 일은 고른 채 둔다.
export const RELEASE_AFTER = Object.freeze({diary: true, plant: true, record: true, move: true, album: true, delete: true, star: false, download: false, share: false});
export const releaseAfter = (act, ok) => !!ok && RELEASE_AFTER[act] === true;

// 사진 메뉴별 항목 표(전수, PR 본문 표와 같다). 메뉴 그리는 쪽이 이 순서로 고른다(조건에 맞지 않는 줄은 빠짐).
//  - viewerShare: 크게 보기 [공유] 넓은 화면 작은 메뉴(share-menu.js). 좁은 화면(폰)은 바로 기기 공유 창.
//  - context: 사진 우클릭(PC)·⋯ 메뉴(photos.js photoMenu)의 보내기 묶음.
//  - 'native'(다른 앱으로 공유…)는 데스크톱 브라우저에서는 뺀다(share-menu.js shareFrom 한 곳, 2026-12-25 사용자 결정).
//  - selectBar: 여러 장 고르기 아래 줄(photos.js). 폰은 꾹 눌러 고르면 이 줄이 뜬다.
export const PHOTO_MENUS = Object.freeze({
  viewerShare: Object.freeze(['copy', ...SEND_ROWS, 'download', 'native']),
  context: Object.freeze(['star', 'share', 'download', ...SEND_ROWS, 'record', 'info']),
  // PHOTO-아래줄정돈(S49-34, 사용자 결정 11/04 12:06 'A안'): 아래 줄은 다섯 칸까지(PHOTO_BAR_MAX). 칸 목록은 아래 두 줄, 칸 안 펼침 항목은 PHOTO_BAR_MENUS.
  // 고르기 줄(selectBar)과 크게 보기 줄(viewBar)이 같은 원칙, 우클릭·꾹 누르기 메뉴(context)는 지금처럼 모두 펼친 목록.
  selectBar: Object.freeze(['star', 'share', 'move', 'delete', 'more']),
  viewBar: Object.freeze(['star', 'share', 'edit', 'delete', 'more']),
});
export const PHOTO_BAR_MAX = 5;
// 아래 줄 칸 안 펼침 항목(순서 그대로, 조건에 안 맞는 항목은 빠짐 — 보이는 조건은 photos.js actAvail 한 곳).
// 'detail' = 크게 보기 정보 판 펼치기, 'edit' = 사진 편집(폰 앱), 'copy'·'native'는 공유 메뉴(share-menu.js) 줄, 나머지는 같은 이름 동작(down·diary·move·tag·untag·restore·rename·info).
export const PHOTO_BAR_MENUS = Object.freeze({
  viewBar: Object.freeze({
    share: Object.freeze(['copy', ...SEND_ROWS, 'down', 'native']),
    edit: Object.freeze(['edit', 'info', 'desc']),
    more: Object.freeze(['text', 'detail', 'record', 'move', 'tag', 'untag', 'restore', 'rename']),
  }),
  selectBar: Object.freeze({
    share: Object.freeze([...SEND_ROWS, 'down', 'native']),
    more: Object.freeze(['record', 'tag', 'untag', 'restore', 'rename', 'info', 'locSet', 'locDel', 'descAdd']),
  }),
});
// 아래 줄 칸 안 펼침 항목의 글자(아이콘 없이 글자만). 칸 이름과 달리 '무엇을 하는지' 풀어 쓴 이름. 없으면 PHOTO_ACT_TEXT 이름.
export const PHOTO_BAR_TEXT = Object.freeze({edit: '사진 수정', move: '폴더로 옮기기…', tag: '앨범에 넣기', untag: '앨범에서 빼기', detail: '정보',
  // PHOTO-찾는말고치기: 정보 칸 찾는 말 칩 한 번 누르기 메뉴(글자는 ui-words 표: 수정·삭제).
  wordFind: '이 말로 찾기', wordEdit: '수정', wordDel: '삭제'});
export const barItemText = id => PHOTO_BAR_TEXT[id] || PHOTO_ACT_TEXT[id] || id;

// S53-10 FILES-이폰지우기 덧붙임(메뉴 모양 통일): 사진 [폴더] ⋯(원드라이브·폰·구글 드라이브)의 [지우기]는 늘 맨 아래 같은 자리.
// 지금 지울 수 없는 폴더는 빼지 않고 흐리게(aria-disabled) 두고, 누르면 아래 이유·할 일 한 줄(지우지 않음).
export const FOLDER_DELETE_OFF = Object.freeze({
  odTop: '맨 위 폴더는 삭제할 수 없어요. 안의 폴더를 삭제해 주세요',
  odLink: '삭제하려면 원드라이브를 다시 연결해 주세요',
  phoneOld: word`폰 폴더를 삭제하려면 ${APP_NAME} 앱을 새 판으로 올려 주세요`,
  phoneTop: 'DCIM·Pictures 같은 맨 위 폴더는 삭제할 수 없어요. 안의 폴더를 삭제해 주세요',
  gdLink: '삭제하려면 구글 드라이브를 다시 연결해 주세요(위 구글 드라이브 아이콘)'
});
// 원드라이브 폴더: top = 사진 맨 위 폴더, can = 원드라이브에 쓸 수 있음. 폰 폴더: ops = 앱이 폴더 일을 앎, trashable = 지울 수 있는 경로(만들기 전 폴더 포함).
export function folderDeleteOff(kind, {top = false, can = true, ops = true, trashable = true} = {}) {
  if (kind === 'od') return top ? 'odTop' : can ? '' : 'odLink';
  if (kind === 'phone') return !ops ? 'phoneOld' : trashable ? '' : 'phoneTop';
  if (kind === 'gd') return can ? '' : 'gdLink';
  return '';
}

// S53-12 FILES-이폰지우기 덧붙임 남은 것(메뉴 모양 통일): 사진 한 장 ⋯·고르기 아래 줄·크게 보기 줄에서 지금 할 수 없는 [지우기]·[옮기기]·[이름]은
// 빼거나 무반응으로 두지 않고 흐리게(aria-disabled) 두고, 누르면 아래 이유·할 일 한 줄(하지 않음). kind = 사진 출처(phone·gdrive·그 밖 = 원드라이브).
// 실제로 막는 것은 지금처럼 폰 앱·서버다(화면에서 권한을 넓히지 않음).
export const PHOTO_OFF_TEXT = Object.freeze({
  delete: Object.freeze({phone: '이 폰은 여기서 삭제하지 못해요. 갤러리 앱에서 삭제해 주세요.', gdrive: '구글 드라이브 권한이 없어 삭제하지 못해요. 사진 › 출처에서 다시 연결해 주세요.', od: '삭제하려면 원드라이브를 다시 연결해 주세요.'}),
  move: Object.freeze({phone: word`폰 사진을 옮기려면 ${APP_NAME} 앱을 새 판으로 올려 주세요.`, gdrive: '구글 드라이브 권한이 없어 옮기지 못해요. 사진 › 출처에서 다시 연결해 주세요.', od: '옮기려면 원드라이브를 다시 연결해 주세요.'}),
  rename: Object.freeze({gdrive: '구글 드라이브 권한이 없어 이름을 바꾸지 못해요. 사진 › 출처에서 다시 연결해 주세요.'}),
  // S71-62: 설명은 구글 드라이브 사진 파일의 '설명' 칸에 저장한다(폰·원드라이브 사진은 저장할 곳이 없어 항목 자체가 없음).
  desc: Object.freeze({gdrive: '구글 드라이브 권한이 없어 설명을 저장하지 못해요. 사진 › 출처에서 다시 연결해 주세요.'}),
});
export function photoOffWhy(act, kind) {
  const t = PHOTO_OFF_TEXT[act]; if (!t) return '';
  return t[kind === 'phone' || kind === 'gdrive' ? kind : 'od'] || '';
}
