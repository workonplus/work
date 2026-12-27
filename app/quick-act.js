// UI-바로반영(요청 이슈 3885, 2026-12-09 사용자 "내 선택에 따른 반응은 일단 화면에서는 빠릿하게 보여주고 실제 처리는 백그라운드에서"):
// 누른 동작(저장·숨기기·지우기·켜고 끄기 …)을 화면에 바로 최종 모양으로 그리고, 서버 요청은 뒤에서 보내는 공용 부품 하나.
// 화면마다 따로 만들지 않는다. 앞선 사례(할 일 완료 체크 google-tasks.js saveToggle의 '마지막 뜻만 보내기', 사진 별표 photos.js setStar의
// '먼저 바꾸고 실패하면 되돌리기')를 한 곳으로 모은 것이다.
//
// quickAct({key, apply, revert, send, fail})
//   apply()   : 화면을 그 동작의 최종 모양으로 바꾼다(곧바로, 서버를 기다리지 않음). 여러 번 불려도 같은 모양이어야 한다.
//   revert()  : apply 전 모양으로 되돌린다(서버가 거절했을 때).
//   send(opt) : 서버에 보낸다(Promise). opt.keepalive = true — 화면을 떠나거나 앱을 닫아도 브라우저가 요청을 끝까지 보낸다.
//               opt.latest() = 지금도 이 뜻이 그 대상의 마지막 뜻인지 — 서버 답(새 시각·새 값)을 화면 자료에 합칠 때, 더 새 뜻이 있으면 합치지 않는다.
//   fail      : 실패 알림 글(또는 오류 → 글).
//   key       : 같은 대상(예: 'news:<id>:hide')을 묶는 이름. 같은 key는 한 번에 하나씩 차례로 보낸다(서버 저장 순서가 꼬이지 않게).
//               앞 요청이 도는 사이 또 누르면 기다리던 것은 버리고 마지막 뜻만 남긴다(켜기→끄기→켜기를 빠르게 = 켜기 하나).
//   돌려줌    : Promise<{ok, value?, error?, superseded?}> — 화면은 이미 바뀌었으니 부르는 쪽은 보통 기다리지 않는다.
//               되돌리기처럼 앞 요청의 서버 답(value)이 필요한 일만 기다린다.
// 실패하면: 그 key의 마지막 뜻이 실패했을 때만 화면을 '서버에 실제로 들어간 모양'으로 되돌리고(이 줄에서 앞서 성공한 뜻이 있으면 그 모양,
//   없으면 처음 모양), 공용 작은 알림 '저장하지 못했어요 [다시 시도]'(오류 5초)로 알린다. 인터넷이 끊겼으면 그 사실대로 알린다.
//   서버 권한·검사는 그대로다 — 화면 반영은 보여 주기일 뿐, 서버가 거절하면 되돌린다.
// 글·숫자를 쓰는 칸은 stay: true — 실패해도 쓴 값을 되돌리지 않고, 화면이 그릴 때 paintStay(칸, key)로 그 칸 바로 뒤에 '저장 안 됨 [다시 시도]'를 남긴다(알림이 사라진 뒤에도).
//   목록을 새로 읽은 뒤에는 reapplyStays로 쓴 값을 다시 얹는다. 켜고 끄기·고르기 단추는 지금처럼 되돌린다.
// 늦게 온 옛 답: 서버 답으로 화면을 다시 그리지 않는다(화면은 누른 뜻이 주인). 목록을 서버에서 다시 읽는 화면은 읽기 전에
//   freshRead(읽기)로 감싼다 — 누른 뜻이 들어간 뒤에 읽고, 읽는 사이 또 누름이 있었으면 다시 읽는다(옛 목록이 방금 누른 화면을 덮지 않게).
// 기기에 아무것도 저장하지 않는다(대기 줄은 이 탭 메모리에만, 서버가 원본). 글 내용은 로그에 쓰지 않는다.
import {notify} from './small-notice.js';
import {setFailReport, quickAct, isPending, writesSettled, freshRead, touched, pendingCount, FAIL_TEXT, OFFLINE_TEXT, RETRY_LABEL, onStays, stayed, retryStay, dropStays, reapplyStays} from './quick-act-core.mjs';
export {quickAct, isPending, writesSettled, freshRead, touched, pendingCount, FAIL_TEXT, OFFLINE_TEXT, RETRY_LABEL, onStays, stayed, dropStays, reapplyStays};

// 실패 알림 한 줄: 공용 작은 알림(오류 5초) '저장하지 못했어요 [다시 시도]'. 되돌리기 기록에는 올리지 않는다.
setFailReport(({text, retry}) => notify(text, {error: true, record: false, actions: [{label: RETRY_LABEL, run: ({close}) => { close(); retry(); }}]}));
// 칸 바로 아래 표시 하나(있으면 그대로 둔다 — 다시 그려도 깜박이지 않게).
export function paintStay(field, key) {
  if (!field) return;
  const unit = field.nextElementSibling?.tagName === 'EM' ? field.nextElementSibling : field; // 값 옆 단위(원·cm) 뒤에
  const next = unit.nextElementSibling, mark = next?.classList.contains('kptu-unsaved') ? next : null;
  if (!stayed(key)) { mark?.remove(); return; }
  if (mark?.dataset.stay === key) return;
  mark?.remove();
  const box = document.createElement('span'), button = document.createElement('button');
  box.className = 'kptu-unsaved'; box.dataset.stay = key; box.setAttribute('role', 'status');
  button.type = 'button'; button.className = 'row-act'; button.textContent = RETRY_LABEL;
  button.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); void retryStay(key); });
  box.append('저장 안 됨 ', button); unit.after(box);
}
