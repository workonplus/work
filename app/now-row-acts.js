import {bindRowSwipe, PICK, EDIT} from './row-swipe.js';
import {notify} from './small-notice.js';
import {quickAct} from './quick-act.js'; // UI-바로반영(이슈 3885): 누르면 화면부터, 서버는 뒤에서
import {setMark, setSaved, sendSignal, unstar, restoreStar, removeMine, restoreMine} from './now-marks.js';
import {openRowMenu, appMenuPoint, ROW_MENU_ICON, bindRowMenuInput} from './row-menu.js';
import {BOOKMARK_PATH, rowIconButtonHtml} from './row-marks.mjs';
import {articleShare, SHARE_LABEL} from './link-share-model.mjs';
import {shareArticleLink} from './link-share.js'; // 미리 불러 둔다 — 기기 공유 창은 누른 효력이 살아 있을 때만 열린다
import {loadRatings, ratingOf, rate as rateItem} from './read-ratings.js';
import {RATE_KEYS, ratePair, rateMenuItems, ratedText} from './read-ratings-model.mjs';
import {MEDIA_REMOVE_LABEL} from './now-model.mjs';
// NOW-줄밀기(S49-3, 명진 11/03 08:55): Now 글 줄(사회운동·뉴스·보관)의 밀기·마우스 단추를 한 곳에서. 공용 줄 밀기(row-swipe.js)를 그대로 쓴다.
// S68-26부터 왼쪽 밀기 = 칸 [보관]·[숨기기](사회운동 '관심 없음' 표시 + 목록에서 감춤, 뉴스 hidden_at — 끝까지 밀어도 칸만, 누를 때만 숨김 S70-60), 오른쪽 밀기 = [선택](여러 개).
// 보관(= 별표, 두 쪽 같음 — S67-09)된 줄은 [보관] 칸이 [보관 풀기]. [보관] 탭은 칸 [보관 풀기]. 저장은 모두 서버(상세와 같은 now-marks.js), 누른 일마다 환류 기록. 알림 '숨겼어요 [되돌리기]'.
// PC·중간 폭은 밀기 대신 줄 위에 마우스를 올리면(또는 키보드 초점) 작은 [보관][숨기기]([보관] 탭은 [보관 풀기]).
// S67-11 NEWS-보관빼기(명진 11/19): 줄 오른쪽 ★(news-row.mjs, data-now-act="unstar")·밀기·마우스 단추·⋯·우클릭의 '보관 풀기'는 모두 dropSaved 하나 —
//   '보관에서 뺐어요 [되돌리기]' 5초, 되돌리면 원래 별표 시각·폴더로(원래 자리). 내가 넣은 기사(canDelete)는 [숨기기] 자리에 [삭제](deleteMine, 5초 [되돌리기]).
// 쓰는 법: bindNowRows(목록 칸, {row:'줄 선택자', itemOf:줄→{type,id}|null, isSaved:item→bool, canDelete:item→bool, saved:bool, changed:(item,kind,on)=>void})
//   changed kind: 'hide' | 'save'(on = 별표 켜짐) | 'release'(보관 탭에서 뺌, on = true) | 'delete'(on = 삭제됨, false = 되돌림).

// S68-28(명진 11/23): News 화면에서 '보관' 단어를 없앴다 — 같은 동작(app_reading_keep)을 '읽을 거리로'/'읽을 거리에서 빼기'로 불렀다.
// S68-34(명진 11/23 02:32·02:41): 화면 이름이 'News → 읽을 거리', '읽을 거리 → 저장한 글'로 바뀌어 단추는 [저장]·[삭제](= 저장한 글에서 빼기, 기사는 그대로).
//   접근성 이름·되돌리기 기록은 RELEASE_ARIA '저장한 글에서 삭제'. 내가 넣은 기사(canDelete)를 저장까지 해 둔 줄은 [삭제]가 둘이 되므로
//   기사 자체 삭제 쪽을 '기사 삭제'(DELETE_BOTH_LABEL)로 부른다(docs/design/ui-words.md).
// 고르기 막대의 [삭제] = 숨기기(S70-64b). 줄 밀기·⋯의 [숨기기] 글자는 그대로.
export const PICK_HIDE_LABEL = '삭제';
// S71-69 SHARE-글공유(사용자 결정 2026-11-26 "기사는 링크로 공유"): shareOf(item)가 {title, url}을 주는 화면은 줄 ⋯·우클릭 메뉴의
//   숨기기·삭제 바로 앞에 [공유] — 누르면 link-share.js(폰 = 기기 공유 창 '제목 + 원래 주소', PC = 복사 + '복사했어요').
//   왼쪽 밀기 칸은 S70-65 세 칸 기준([주 동작][수정][숨기기·삭제]) 그대로라 넣지 않고, 마우스 단추 줄에도 두지 않는다.
export const HIDE_LABEL = '숨기기', SAVE_LABEL = '저장', EDIT_LABEL = '수정', MEMO_LABEL = '메모', RELEASE_LABEL = '삭제', RELEASE_ARIA = '저장한 글에서 삭제', DELETE_LABEL = '삭제', DELETE_BOTH_LABEL = '기사 삭제';
// S69-03(명진 11/24 06:48 "저장된 글에서 저장 버튼이 눌린 것 표현한 것이었다면 글자도 저장됨v 이런식으로 바뀌면 인정"): 글 상세 아래 줄의
//   저장 단추는 켜고 끄는 단추(aria-pressed)라 눌린 상태 글자는 '저장됨 ✓'([관심 없음 ✓]와 같은 꼴). 누르면 저장한 글에서 삭제(5초 [되돌리기]).
//   줄 밀기·마우스 단추·⋯·우클릭은 하는 일 이름이라 그대로 [삭제].
export const SAVED_LABEL = '저장됨 ✓', SAVED_ARIA = '저장됨 — 누르면 저장한 글에서 삭제';
export const SAVED_TEXT = '저장한 글에 넣었어요', RELEASED_TEXT = '저장한 글에서 삭제했어요';
export const UNDO_MS = 5000; // 여럿 저장·숨기기 되돌리기 알림은 5초(11/19 결정). 삭제 알림 5초는 공용(deleted, small-notice.js)

// UI-바로반영(요청 이슈 3885, 사용자 2026-12-09 "화면에서는 빠릿하게 보여주고 실제 처리는 백그라운드에서"): 저장·숨기기·저장 빼기·삭제는
//   누르는 즉시 changed(화면 최종 모양)와 '…했어요 [되돌리기]' 알림을 띄우고, 서버 쓰기(now-marks.js)는 quick-act.js 대기 줄로 뒤에서 보낸다.
//   한 글(type:id)의 쓰기는 한 줄로 차례대로 — 빠르게 저장→빼기→저장을 눌러도 마지막 뜻만 남는다. 서버가 거절하면 화면을 되돌리고
//   '저장하지 못했어요 [다시 시도]'. [되돌리기]도 같은 줄로(누르면 바로 되돌아 보이고, 서버는 앞 쓰기가 끝난 뒤에). 환류 기록은 쓰기가 들어간 뒤에.
export const keyOf = item => `now:${item?.type}:${item?.id}`;
// 한 글에 한 뜻: apply(화면) · undo(되돌린 화면) · send(서버, opt.keepalive). 알림 [되돌리기]는 거꾸로 한 뜻을 같은 줄에.
function act(item, {apply, revert, send}) { return quickAct({key: keyOf(item), apply, revert, send}); }

// 보관에서 빼기(별표 끄기) 하나 — 줄 ★·밀기·단추·⋯·우클릭이 모두 부른다. saved: [보관] 목록 칸이면 true(changed 'release'), 아니면 changed('save', false).
// S68-29: 읽을 거리 화면은 같은 길을 '삭제'로 부른다(text·label로 알림 글만 바꿈 — 서버 일은 같다).
// 화면은 곧바로 바뀌고 알림도 곧바로 뜬다. 돌려주는 값({done}: 서버 결과 Promise)은 보통 기다리지 않는다.
export function dropSaved(item, {changed = () => {}, saved = false, text = RELEASED_TEXT, label = RELEASE_ARIA} = {}) {
  const ref = {prev: null};
  const done = act(item, {apply: () => (saved ? changed(item, 'release', true) : changed(item, 'save', false)), revert: () => changed(item, 'save', true),
    send: async opt => { ref.prev = await unstar(item, opt); sendSignal(item, 'unstar'); }});
  notify(text, {deleted: true, label, undo: () => { restoreSaved(item, ref, changed); }});
  return {done};
}
// 저장 빼기 되돌리기: 앞 쓰기에서 읽어 둔 원래 보관 시각·폴더로(같은 줄 — 앞 쓰기가 끝난 뒤에 보내므로 ref.prev가 채워져 있다).
function restoreSaved(item, ref, changed) {
  return act(item, {apply: () => changed(item, 'save', true), revert: () => changed(item, 'save', false),
    send: async opt => { await restoreStar(item, ref.prev, opt); sendSignal(item, 'star'); }});
}
// 여러 개를 한 번에(읽을 거리 고르기 [삭제]): 글마다 같은 줄, 알림은 하나 — 되돌리면 뺀 것 모두 원래대로. 뺀 개수를 돌려준다.
export function dropSavedMany(items, {changed = () => {}, text = n => `${n}개 ${RELEASED_TEXT}`, label = RELEASE_ARIA} = {}) {
  const done = (items || []).filter(Boolean).map(item => {
    const ref = {prev: null};
    act(item, {apply: () => changed(item, 'release', true), revert: () => changed(item, 'save', true),
      send: async opt => { ref.prev = await unstar(item, opt); sendSignal(item, 'unstar'); }});
    return {item, ref};
  });
  if (done.length) notify(text(done.length), {deleted: true, label, undo: () => { for (const {item, ref} of done) restoreSaved(item, ref, changed); }});
  return done.length;
}
// 내가 넣은 기사 [삭제] — 줄 단추·⋯·우클릭·밀기와 상세 [삭제]가 같이 부른다. 공용 기사 행은 지우지 않는다(now-marks.js removeMine).
export function deleteMine(item, {changed = () => {}} = {}) {
  const ref = {prev: null};
  const done = act(item, {apply: () => changed(item, 'delete', true), revert: () => changed(item, 'delete', false),
    send: async opt => { ref.prev = await removeMine(item, opt); if (ref.prev?.starred_at) sendSignal(item, 'unstar'); }});
  notify('삭제했어요', {deleted: true, label: '기사 삭제', undo: () => {
    act(item, {apply: () => changed(item, 'delete', false), revert: () => changed(item, 'delete', true),
      send: async opt => { await restoreMine(item, ref.prev, opt); if (ref.prev?.starred_at) sendSignal(item, 'star'); }});
  }});
  return {done};
}
// 숨기기·저장 켜고 끄기 한 뜻(on): 화면 changed(kind, on) → 서버 → 환류 기록. 되돌리기는 같은 함수에 !on.
function setHidden(item, on, changed) {
  return act(item, {apply: () => changed(item, 'hide', on), revert: () => changed(item, 'hide', !on),
    send: async opt => { await setMark(item, 'dismiss', on, opt); sendSignal(item, on ? 'dismiss' : 'undismiss'); }});
}
function setStar(item, on, changed) {
  return act(item, {apply: () => changed(item, 'save', on), revert: () => changed(item, 'save', !on),
    send: async opt => { await setSaved(item, on, opt); sendSignal(item, on ? 'star' : 'unstar'); }});
}

// 줄에 올리면 나오는 마우스 아이콘(밀기를 못 하는 기기용, V91-HL5 시안 2-가): 책갈피(저장 · 저장 풀기)·메모·눈 가림(숨기기). 폰 폭에서는 CSS가 감춘다.
// 테두리 없는 아이콘 단추이고 글자는 aria-label·title로만(저장·저장한 글에서 삭제·메모·숨기기·삭제). [수정]은 줄 ⋯·우클릭·밀기 칸에만 있다(사용자 2026-12-08 "[수정]은 ⋯·우클릭으로").
// canDelete: 내가 넣은 기사면 [숨기기] 자리에 [삭제]. canMemo: 메모를 받는 화면(읽을 거리 줄)만. [저장한 글] 탭(saved)은 책갈피 하나가 저장 풀기.
export function hoverActsHtml({saved = false, isSaved = false, canDelete = false, canMemo = false} = {}) {
  const mark = {id: saved ? 'release' : 'save', d: BOOKMARK_PATH, pressed: saved || isSaved, label: saved || isSaved ? RELEASE_ARIA : SAVE_LABEL};
  const memo = !saved && canMemo ? [{id: 'memo', label: MEMO_LABEL, d: ROW_MENU_ICON.edit}] : [];
  const last = canDelete ? {id: 'delete', label: saved || isSaved ? DELETE_BOTH_LABEL : DELETE_LABEL, d: ROW_MENU_ICON.delete}
    : saved ? null : {id: 'hide', label: HIDE_LABEL, d: ROW_MENU_ICON.hide};
  return hoverButtonsHtml([mark, ...memo, ...(last ? [last] : [])]);
}
// 마우스 단추 묶음 하나(같은 모양). attr: 누른 단추를 알아볼 칸 이름(숨긴 글 칸은 'data-nhd-act' — now-hidden.js). 글자는 이 파일·부르는 쪽이 정한 고정 글자.
export function hoverButtonsHtml(items, {attr = 'data-now-act'} = {}) {
  // d(그림 경로)가 있으면 테두리 없는 아이콘 단추(row-marks.mjs), 없으면 글자 단추(숨긴 글 칸 [다시 보이기]).
  const btn = ({id, label, aria, d, pressed}) => (d ? rowIconButtonHtml({id, label: aria || label, d, pressed: pressed ?? null, attr})
    : `<button type="button" class="now-hov-btn" ${attr}="${id}"${aria ? ` aria-label="${aria}" title="${aria}"` : ''}>${label}</button>`);
  return `<span class="now-hov" role="group" aria-label="이 글 처리">${items.map(btn).join('')}</span>`;
}
// 줄 ⋯·우클릭 메뉴 항목(밀기·단추와 같은 이름). canEdit: 맨 앞 [수정](S70-62 — 읽을 거리 줄 = [수정][저장][숨기기]).
export function rowMenuItems({saved = false, isSaved = false, canDelete = false, canEdit = false, canShare = false, canMemo = false} = {}) {
  const del = canDelete ? [{id: 'delete', label: saved || isSaved ? DELETE_BOTH_LABEL : DELETE_LABEL}] : [];
  const edit = canEdit ? [{id: 'edit', label: EDIT_LABEL}] : [];
  const share = canShare ? [{id: 'share', label: SHARE_LABEL}] : [];
  const memo = canMemo ? [{id: 'memo', label: MEMO_LABEL}] : []; // V91-HL5: 줄 메모 = 그 글 보기를 열고 메모 쓰기 칸으로
  if (saved) return [...edit, ...share, {id: 'release', label: RELEASE_LABEL, aria: RELEASE_ARIA}, ...del];
  return [...edit, isSaved ? {id: 'save', label: RELEASE_LABEL, aria: RELEASE_ARIA} : {id: 'save', label: SAVE_LABEL}, ...memo, ...share, ...(del.length ? del : [{id: 'hide', label: HIDE_LABEL}])];
}

// titleOf: 우클릭 메뉴 머리에 보일 줄 제목(기본은 News 줄의 .nw-title — 다른 화면이 같은 줄 밀기를 쓸 때 줄 제목 위치를 알려 준다: 홈 읽을 만한 글).
const nwTitle = el => el.querySelector('.nw-title')?.textContent || '';
// S70-62 READ-밀기메뉴(명진 11/26 07:41 "읽을 거리에서는 수정 저장 숨기기"): canEdit(item)이 참인 줄은 밀기 칸·⋯·우클릭 맨 앞에 [수정] — onEdit(item)
//   (부르는 화면이 그 글 보기를 열고 기존 ⋯ [수정] 창을 연다. 새 수정 창 없음). 넘기지 않은 화면(홈·노트)은 전처럼.
// HOME-읽을거리평가(사용자 2026-11-28 07:04 "읽을 거리 왼쪽 스와이프 할 땐 엄지척 엄지다운 버튼 추가 학습해서 추후 추천에 반영"):
//   rate가 참인 목록(홈 '읽을 만한 글'·읽을 거리 줄 — [저장한 글] 탭 빼고)은 밀기 칸 맨 왼쪽에 평가 칸 하나(위 [좋아요]·아래 [별로예요], 누른 것은 aria-pressed),
//   ⋯·우클릭 메뉴 맨 앞에 [좋아요]·[별로예요](누른 것은 끝에 ✓). 다시 누르면 취소. 값은 서버(read-ratings.js → feed-shared.js), 다음 추천(ai-assist home_day_picks)에 쓴다.
//   PC 마우스 올림 단추에는 넣지 않는다(줄 모양이 평가 값에 따라 다시 그려지지 않게 — 평가 칸·메뉴는 열 때 그 자리에서 만든다).
// V93-MD7 줄 메뉴 [매체 삭제](2026-12-09 사용자 결정 "ㅇㅇ" — 글 보기 ⋯ [매체 삭제](요청 3895)를 읽을 거리 목록 줄 ⋯·우클릭에도):
//   mediaOf(item)이 {id, name}을 주는 줄(켠 매체의 글)만, 마우스 우클릭·Shift+F10 메뉴(V93-MD8 — 손가락 꾹 누르기·⋯ 메뉴에는 없음) 맨 끝 경고색 한 줄 [매체 삭제]. 누르면 onRemoveMedia(item, 누른 줄) —
//   부르는 화면의 매체 삭제 한 곳(outside-statements.js removeMedia: 확인 → 서버 끔 → 알림 [되돌리기]). 넘기지 않은 화면(홈·노트)은 전처럼 항목 없음.
//   항목은 메뉴를 열 때 한 번에 정한다(늦게 붙거나 빠지지 않음). 밀기 칸·마우스 단추에는 넣지 않는다(세 칸 기준 S70-65).
export function bindNowRows(host, {row, itemOf, isSaved = () => false, canDelete = () => false, canEdit = () => false, onEdit = null, onMemo = null, shareOf = null, saved = false, changed = () => {}, enabled = () => true, titleOf = nwTitle, rate = false, mediaOf = null, onRemoveMedia = null} = {}) {
  if (!host) return {close() {}};
  const rates = !!rate && !saved;
  if (rates) { loadRatings(); globalThis.window?.addEventListener?.('kptu:view-changed', () => { if (host.isConnected) loadRatings(); }); }
  // 하나를 하고 되돌리기 길을 알림에 건다. 저장·숨기기·빼기·삭제는 화면을 곧바로 바꾸고 서버는 뒤에서(UI-바로반영 이슈 3885).
  async function run(key, item, anchor = null) {
    if (key === 'media-remove') { if (mediaData(item)) onRemoveMedia(item, anchor || host); return; }
    if (key === 'edit') { if (onEdit && editable(item)) onEdit(item); return; }
    if (key === 'memo') { if (onMemo) onMemo(item); return; }
    if (key === 'share') { const d = shareData(item); if (d) await shareArticleLink(d); return; }
    if (rates && RATE_KEYS[key]) {
      // 평가는 목록 줄을 바꾸지 않는다(changed를 부르지 않음 — 칸·메뉴는 열 때 read-ratings.js 값으로 만든다). 값·알림은 곧바로, 서버는 뒤에서.
      const pressed = RATE_KEYS[key];
      notify(ratedText(rateItem(item, pressed), pressed));
      return;
    }
    if (key === 'hide') {
      setHidden(item, true, changed);
      notify('숨겼어요', {label: '글 숨기기', undo: () => { setHidden(item, false, changed); }});
    } else if (key === 'release' || key === 'unstar' || (key === 'save' && isSaved(item))) {
      dropSaved(item, {changed, saved});
    } else if (key === 'save') {
      setStar(item, true, changed);
      notify(SAVED_TEXT, {label: SAVE_LABEL, undo: () => { setStar(item, false, changed); }});
    } else if (key === 'delete' && canDelete(item)) {
      deleteMine(item, {changed});
    }
  }
  const editable = item => !!onEdit && !!canEdit(item);
  const shareData = item => { if (typeof shareOf !== 'function') return null; try { const d = shareOf(item); return d && articleShare(d) ? d : null; } catch { return null; } };
  const mediaData = item => { if (typeof mediaOf !== 'function' || typeof onRemoveMedia !== 'function') return null; try { return mediaOf(item) || null; } catch { return null; } };
  // V93-MD8(2026-12-09 사용자 결정 "폰 목록 줄에는 넣지 않는다 — PC는 우클릭 메뉴, 폰은 글을 열고 ⋯"): 메뉴 항목은 여는 길(via)을 받아 이 한 곳에서 고른다.
  //   'mouse' = 마우스 우클릭·Shift+F10(넓은 화면 — appMenuPoint가 손가락·좁은 폭을 이미 거름), 'touch' = 손가락 꾹 누르기·줄 ⋯·좁은 폭 고르기 막대 [메뉴].
  //   [매체 삭제]는 'mouse'에만. 나머지 항목은 두 길이 같다.
  const mediaItems = (item, via) => (via === 'mouse' && mediaData(item) ? [{id: 'media-remove', label: MEDIA_REMOVE_LABEL, icon: ROW_MENU_ICON.delete, last: true}] : []);
  const menuItems = (item, via = 'touch') => [...(rates ? rateMenuItems(ratingOf(item)) : []), ...rowMenuItems({saved, isSaved: isSaved(item), canDelete: canDelete(item), canEdit: editable(item), canShare: !!shareData(item), canMemo: !!onMemo && !saved}), ...mediaItems(item, via)];
  // 우클릭 사건의 여는 길: 손가락이 보낸 것·좁은 폭에서 고르기 막대 [메뉴](PCM3 e.kptuBarMenu)가 보낸 것은 'touch'.
  const viaOf = e => (e?.pointerType === 'touch' || (e?.kptuBarMenu && !globalThis.matchMedia?.('(min-width:761px)').matches) ? 'touch' : 'mouse');
  // UI-줄밀기 Raindrop식(S68-26, 명진 11/22): 왼쪽으로 밀기 = 오른쪽 끝 칸 [보관]/[보관 풀기]·[숨기기](내가 넣은 기사는 [삭제]).
  // 끝까지 밀어도 칸만 열린다(S70-60) — 일은 칸을 누를 때만. 오른쪽으로 밀기 = 여러 개 선택.
  // S70-64b(명진 11/26 07:46 "전체선택 저장 삭제 만 있음 될 듯? 읽을 거리 선택 메뉴에서는"): 막대 = [전체 선택][저장][삭제].
  //   막대 [삭제]는 숨기기와 같다(숨긴 글은 ⋯ [숨긴 글]에서 다시 보이기). [저장한 글] 탭은 [전체 선택][삭제](저장 빼기).
  const attr = (/^\[([a-z0-9-]+)\]$/.exec(row) || [])[1];
  const swipe = bindRowSwipe(host, {row, enabled,
    actions: el => {
      const item = itemOf(el); if (!item) return null;
      const del = canDelete(item) ? {key: 'delete', label: saved || isSaved(item) ? DELETE_BOTH_LABEL : DELETE_LABEL, tone: 'danger'} : null;
      const start = attr ? PICK : null;
      const edit = editable(item) ? [EDIT] : [];
      if (!saved && rates) edit.unshift(ratePair(ratingOf(item)));
      if (saved) return {start, end: [...edit, {key: 'release', label: RELEASE_LABEL, tone: 'info'}, del].filter(Boolean)};
      return {start, end: [...edit, {key: 'save', label: isSaved(item) ? RELEASE_LABEL : SAVE_LABEL, tone: 'info'}, del || {key: 'hide', label: HIDE_LABEL, tone: 'muted'}]};
    },
    run: (key, el) => { const item = itemOf(el); if (item) run(key, item); },
    select: attr ? {attr, label: '선택한 글', acts: () => saved ? [{key: 'release', label: RELEASE_LABEL, danger: true}] : [{key: 'save', label: SAVE_LABEL}, {key: 'hide', label: PICK_HIDE_LABEL, danger: true}],
      run: (key, ids) => runMany(key, ids.map(id => host.querySelector(`${row.slice(0, -1)}="${CSS.escape(id)}"]`)).map(el => el && itemOf(el)).filter(Boolean))} : null});
  // 고른 글 여러 개를 한 번에: 글마다 같은 서버 길(now-marks.js)·같은 줄(quick-act)로 화면부터 바꾸고, 알림은 하나 'n개 …했어요 [되돌리기]'(되돌리면 고른 것 모두 원래대로).
  function runMany(key, items) {
    if (key === 'release') { dropSavedMany(items, {changed: (item, k, on) => (saved || k !== 'release' ? changed(item, k, on) : changed(item, 'save', false))}); return; }
    const done = items.filter(item => key === 'hide' || (key === 'save' && !isSaved(item)));
    if (!done.length) return;
    const one = key === 'hide' ? setHidden : setStar;
    for (const item of done) one(item, true, changed);
    const n = done.length, text = key === 'hide' ? `${n}개 숨겼어요` : `${n}개 ${SAVED_TEXT}`;
    notify(text, {label: key === 'hide' ? '글 숨기기' : SAVE_LABEL, ms: UNDO_MS, undo: () => { for (const item of done) one(item, false, changed); }});
  }
  host.addEventListener('click', event => {
    const b = event.target.closest?.('[data-now-act]'); if (!b || !host.contains(b)) return;
    const el = b.closest(row), item = el && itemOf(el); if (!item) return;
    event.preventDefault(); event.stopPropagation();
    run(b.dataset.nowAct, item);
  }, true);
  // 줄 ⋯(data-now-more, 노트 'News에서 › 보관한 글' 줄 — note-news-marks.js): 우클릭과 같은 줄 메뉴를 그 ⋯ 옆에 연다.
  host.addEventListener('click', event => {
    const b = event.target.closest?.('[data-now-more]'); if (!b || !host.contains(b) || !enabled()) return;
    const el = b.closest(row), item = el && itemOf(el); if (!item) return;
    event.preventDefault(); event.stopPropagation();
    openRowMenu(b, {key: 'now:' + item.type + ':' + item.id, title: (titleOf(el) || '').replace(/\s+/g, ' ').trim(), items: menuItems(item, 'touch'), run: key => run(key, item, el)});
  }, true);
  // S51-27 UI-PC우클릭: PC에서 줄을 우클릭(또는 Shift+F10)하면 크롬 기본 메뉴 대신 누른 자리에 같은 [보관][숨기기]([보관] 탭은 [보관 풀기]) — 공용 줄 메뉴(row-menu.js).
  host.addEventListener('contextmenu', event => {
    const el = event.target.closest?.(row); if (!el || !host.contains(el) || !enabled()) return;
    const item = itemOf(el); if (!item) return;
    const at = appMenuPoint(event, el); if (!at) return;
    const title = (titleOf(el) || '').replace(/\s+/g, ' ').trim();
    if (openRowMenu(el, {key: 'now:' + item.type + ':' + item.id, title, items: menuItems(item, viaOf(event)), at, run: key => run(key, item, el)})) event.preventDefault();
  });
  // PCM2(사용자 결정 2026-12-09 "꾹누르면 우클릭으로 작동"): 손가락 꾹 누르기 = 위 우클릭과 같은 줄 메뉴(누른 자리에). 이 줄은 꾹 누르기가
  // 다른 일에 쓰이지 않는다(고르기는 오른쪽 밀기) — 우클릭은 위 처리 그대로 두고 꾹 누르기만 더한다.
  bindRowMenuInput(host, {item: row, rightClick: false, enabled: () => enabled(), open: (el, at) => {
    const item = itemOf(el); if (!item) return;
    openRowMenu(el, {key: 'now:' + item.type + ':' + item.id, title: (titleOf(el) || '').replace(/\s+/g, ' ').trim(), items: menuItems(item, 'touch'), at, run: key => run(key, item, el)});
  }});
  return swipe;
}
