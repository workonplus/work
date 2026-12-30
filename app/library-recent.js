// 업무 자료 맨 위 '최근 올린 파일' 칸의 HTML(library-upload.js에서 떼어 냄 — 큰 파일 나누기, docs/rules/big-files.md). 상태·누름·그리는 때는 library-upload.js가 갖고, 여기는 받은 것으로 글자만 만든다.
// 서버에 있는 올린 시각(created_at) 기준 최근 5개(더보기 15개)를 줄마다 종류·제목·들어간 묶음·올린 시각으로 보인다.
import {RECENT_UPLOAD_LIMIT, RECENT_UPLOAD_MORE, recentUploads, uploadTimeLabel} from './library-move.mjs';
import {isPictureDoc, recentSplit} from './photo-fold-model.mjs';
import {photoToggleHtml, photoTilesHtml} from './photo-fold.js';
import {isPhotoSet} from './library-photoset.mjs';
import {ftCaretHtml} from './folder-tree-ui.mjs';
import {MORE_LABEL} from './fold-chevron.mjs';

const listed = rows => recentUploads((rows || []).filter(d => !isPhotoSet(d)), {limit: Infinity});
/** rows(가장 최근 것부터 이어진 일부)만으로 이 칸이 다 정해지는가: 사진 아닌 줄이 보일 수보다 하나 더 있다. */
export const recentSettled = rows => recentSplit(listed(rows), isPictureDoc, RECENT_UPLOAD_LIMIT).more;
// kindOf(d) → {kind, key}, where(d) → 들어간 묶음 이름, more = 더보기 펼침, photosOpen = [사진 n] 펼침, shut = 칸 접힘. 보일 것이 없으면 ''.
export function recentHtml(rows, {esc, nameOf, kindOf, where, more: wide = false, photosOpen = false, shut = false}) {
  // LIB-사진숨김나머지: 사진은 줄 수에 들지 않으므로(맨 아래 [사진 n]) 올린 순서 전체에서 사진 아닌 줄 5·15개와 그 사이 사진을 고른다.
  const all = listed(rows);
  if (!all.length) return '';
  // LIB-사진숨김나머지(S61-1): 사진은 줄에서 빼고 목록 맨 아래 [사진 n] 하나(누르면 그 자리에 작은 그림). 펼침은 화면 메모리만.
  const {rest: shown, pictures: photos} = recentSplit(all, isPictureDoc, wide ? RECENT_UPLOAD_MORE : RECENT_UPLOAD_LIMIT), now = Date.now(), more = recentSplit(all, isPictureDoc, RECENT_UPLOAD_LIMIT).more;
  // S51-22: 머리 줄을 누르면 접기(서버 view_prefs.recent_folded — recent-fold.js). 접으면 머리 줄 한 줄만.
  // S51-33 UI-접기꺾쇠: 꺾쇠는 이름 바로 옆(공용 꺾쇠), '더보기 ›'는 오른쪽 글자 단추.
  const head = `<div class="lu-recent-head"><button type="button" class="lu-recent-title lu-recent-fold" id="libraryRecentTitle" data-lu-recent-fold aria-expanded="${!shut}" aria-controls="libraryRecentList">최근 올린 파일${ftCaretHtml(!shut)}</button>${more && !shut ? `<button type="button" class="lu-more-files lu-recent-more" data-lu-recent-more aria-expanded="${wide}" aria-controls="libraryRecentList">${wide ? '접기' : MORE_LABEL}</button>` : ''}</div>`;
  if (shut) return head + '<ul class="lu-recent-list" id="libraryRecentList" hidden></ul>';
  return `${head}<ul class="lu-recent-list" id="libraryRecentList" aria-labelledby="libraryRecentTitle">${shown.map(d => {
    const {kind, key} = kindOf(d);
    return `<li><div class="lu-recent-row" role="button" tabindex="0" data-lu-recent="${esc(d.id)}"><span class="lu-file-kind" data-lu-kind="${key}">${kind}</span><span class="lu-recent-name">${esc(nameOf(d))}</span><span class="lu-recent-where">${esc(where(d))}</span><span class="lu-recent-time">${esc(uploadTimeLabel(d, now))}</span></div></li>`;
  }).join('')}${photos.length ? `<li class="lu-photo-fold lu-recent-photos">${photoToggleHtml(photos.length, {open: photosOpen, attrs: ' data-lu-recent-photos'})}${photosOpen ? photoTilesHtml(photos.map(d => ({id: d.id, title: d.title || d.file_name || '사진'})), t => ({attrs: ` data-lu-recent-open="${esc(t.id)}"`, menu: `<button class="icon-btn lu-more-trigger" type="button" aria-label="자료 관리: ${esc(t.title)}" aria-expanded="false" aria-controls="luMorePanel" data-lu-menu="${esc(t.id)}"><span class="more-dots" aria-hidden="true">⋯</span></button>`}), {label: '최근 사진'}) : ''}</li>` : ''}</ul>`;
}
