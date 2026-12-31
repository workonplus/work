import {waitHtml, failHtml, emptyHtml} from './wait-state.js';
import {sendSignal, setMark} from './now-marks.js';
import {quickAct, freshRead} from './quick-act.js';
import {keyOf, deleteMine, dropSaved, DELETE_LABEL, DELETE_BOTH_LABEL, SAVE_LABEL, SAVED_LABEL, SAVED_ARIA, RELEASE_LABEL, RELEASE_ARIA} from './now-row-acts.js';
import {savedWall} from './bot-wall.mjs';
import {readMarkOf, readMemoNote, readBody, readArticleCols, readSentences, readSavedDetail} from './feed-shared.js';
import {isRoomKey} from './news-rooms.js';
import {createMemoThread} from './memo-thread.js';
import {plainText} from './news-clipping-model.mjs';
import {textSizeHtml, textSize} from './text-size.js';
import {bindReadHeadReveal} from './read-head-reveal.js'; // V91-RD1: 위로 밀면 글 머리 다시 보이기(저장한 글과 같은 부품)
import {docIconBtn} from './icons.js';
import {readWidthHtml, paintReadWidth} from './reading-width.js'; // READ-본문폭: 저장한 글과 같은 [↔]
import {textScale} from './text-size-model.mjs';
import {createAnchoredMenu, keepMenus} from './anchored-menu.js';
import {copyText} from './copy-text.js';
import {articleShare, SHARE_LABEL} from './link-share-model.mjs';
import {shareArticleLink} from './link-share.js';
import {notify, askText, askConfirm} from './small-notice.js';
import {openNote} from './source-open.js';
import {flashDone} from './press-feedback.js';
import {bindSelectZone} from './text-select-bar.js';
import {paintMarks, bindMarks, sourceMarks, loadHighlights, highlightsNow, highlightById, onHighlights, noteFromSelection, revealMark, markActions, unplaced} from './text-highlights.js';
import {spotOf, HL_PARTS, PART_BODY, markPart, partGoneLine, partGone} from './text-highlights-model.mjs';
import {detailBody, detailView, detailError, itemKey, RELATED_LABEL, interestHit, needsRead, titlePending, hasMaterial, unreadReason, bodyView, legacyBody, reopenBody, canTranslate, translatedBlocks, translateError, TRANSLATE_FUNCTION, blocksBody, copyArticleText, canHandFill, handInitial, handRequest, handError, HAND_LIMITS, handPhotoKind, handPhotoLine, insertPhotoLine, insertPhotoLines, ownPhotoOf, photoToken, tokensIn, photoFileError, HAND_PHOTOS_MAX, handPhotoCount, bodyFirstUrl, movedUrlValues, textWithUrls, handNoText, handShort, noMaterialLine, SHORT_SUMMARY_TEXT, NO_BODY_SUMMARY_TEXT, editFeedsSummary, canRefetch, canRefetchMenu, unreadLead, isNoMaterial, handBodyRequest, HAND_BODY_MAX, sameDetail, savedUsable, urlLinksHtml, MEDIA_REMOVE_LABEL} from './now-model.mjs';
import {clipboardFiles} from './paste-files.mjs';
import {editBlocks, editView, sameBlocks, lostMarks, lostNote, EDIT_LABEL} from './body-edit-model.mjs';
import {blocksToDoc, docToBlocks} from './body-edit-doc.mjs';
import {readEdit, saveEdit as saveEditRow, dropEdit, marksOf, dropMarks} from './body-edit-data.js';
// 글 상세 공용 부품(사회운동 글·뉴스 기사 두 쪽이 이 부품 하나를 쓴다). 상세 칸(box)의 유일한 그리기 주인이다.
// S51-14 NEWS-전면개편 P4c(설계 docs/design/news-overhaul.md 맨 앞 D2′ 메모·6.2절, 시안 docs/design/mockups/news-overhaul.html ②·③):
// - 위에서 아래(S52-12 NEWS-원문먼저번역, 시안 docs/design/mockups/news-detail-translate.html): 꼬리 줄(매체·분류·날짜·글쓴이) → 제목 → [원문 전체]
//   (머리 줄 [번역] — 외국어 뉴스 기사만 · 글자 크기 [−][+] 다섯 단계 — 공용 text-size.js, 서버 view_prefs.news_font, 읽을 거리 글 보기와 같은 값) → [요약] → [시사점](주요 문장·나와의 연관은 이 칸 안 접기)
//   → '함께 볼 것'(접기) → [☆ 별표][보관][메모][관심 없음] … [원래 사이트 ↗].
// - [번역]: 누르면 news-feed translate(뉴스 기사) 또는 outside-feed translate(사회운동 영어 소식, S52-36)(로그인·owner·하루 한도·저장은 서버,
//   한 번 번역한 글은 저장본을 바로) 뒤 그 글 줄의 body_ko(뉴스는 body도)를 읽어
//   글자 블록만 한국어로 바꿔 그린다(문단·소제목·인용·사진·캡션 자리는 그대로, now-model.mjs translatedBlocks). 다시 누르면 원문.
//   READ-번역기본(이슈 3806): 서버에 번역본(body_ko)이 저장된 글은 열 때 원문과 함께 읽어 처음부터 번역으로 한 번에 그린다(adoptStored — 원문을 먼저 그리지 않음, 서버 번역 요청 없음). 원문 = 지구본. 번역 중엔 원문 칸에 기다림 표시.
// - 누르면 원문 전체가 바로: 저장 원문(공용 본문 블록 — 문단·소제목·인용·사진·캡션)을 사용자 로그인으로 읽는다(작업공간 소유자 RLS).
//   A29(요청 4189번, 사용자 결정 2026-12-12 "글 열 때 원문 그대로, 요약과 시사점은 누르면 그제사"): 글을 열 때는 AI를 부르지 않는다.
//   원문 칸 아래 작은 칩 두 개 [요약]·[시사점](aria-expanded 접기 단추)만 그리고, 누른 쪽 칸만 펼친다. 처음 누를 때 한 번만
//   ai-assist kind now_detail을 부른다(서버는 한 요청에 요약·시사점을 함께 만들어 저장 — 누르지 않은 쪽은 접힌 채 받아 둠). 기다림 표시는 펼친 칸에만.
//   이미 저장된 정리(사람별 자세히 내 줄 — 열 때 REST로 읽음, AI 아님)나 이 탭에서 받은 답이 있으면 누를 때 바로 펼친다(다시 부르지 않음).
//   열 때는 접힌 채(결정 장부에 따로 정한 것이 없어 '접힘, 누르면 펼침'). '함께 볼 것'도 칩을 펼친 뒤에만. 화면은 글 id만 보낸다.
// - 원문이 없는 글(state failed·lead·image_only): 있는 만큼 + 까닭 한 줄 + [원래 사이트 ↗]. 뉴스 기사 중 저장 원문 줄이 아예 없는 옛 글과
//   잠깐의 오류로 못 읽은 줄(state failed + 늦은 답·사이트 오류·예전 robots, now-model.mjs reopenBody)만 '기사 먼저 읽기'(news-feed open, 하루 한도는 서버,
//   원문 칸에 '원문을 읽어 오는 중' 한 줄 — S68-25)
//   뒤 다시 읽고(S51-17 P5, 설계 7.1), 그래도 없으면 예전 저장 글자(사회운동 문장·뉴스 body)를 문단으로. 막힌 사이트·없는 글은 다시 읽지 않는다.
// - 사진: https 주소만, referrerpolicy="no-referrer"·loading="lazy", 글을 열었을 때만 그린다. 안 뜨면 '사진 ↗' 링크.
// - 아래 작은 단추 줄: 사회운동 글은 app_outside_article_marks, 뉴스는 app_news_marks(내 표시), 보관은 app_reading_items. 메모는 노트
//   (app_notes, metadata.outside_post_id|news_item_id). 누를 때마다 환류 기록 한 줄(지금은 app_news_now_signals·app_outside_now_signals). [원래 사이트 ↗] 열기도 기록한다.
// - NEWS-모두에게열기 ③: 위 표들은 공용 글(app_news_articles·app_outside_articles·…_article_bodies·문장) + 내 표시·읽음·반응 표로 바뀌었다(feed-shared.js 한 길).
// - 원문 칸 머리 줄 [복사] ⋯(S52-39 NEWS-원문복사선택, 시안 docs/design/mockups/news-copy-select.html): [복사](공용 칩)는 제목 / 매체·날짜 / 본문 전체(문단 그대로) /
//   원래 주소를 한 번에 클립보드로(번역해서 보는 중이면 한국어 본문, now-model.mjs copyArticleText). ⋯ 작은 메뉴(UI-⋯작은메뉴) = [모두 선택](원문 본문 전체를
//   선택된 상태로 → 폰 기본 메뉴 복사·공유·검색)·[복사]·[공유](폰 공유 창 navigator.share — 제목·주소만, 그 길이 없는 화면에는 [공유]를 두지 않는다).
//   PC 우클릭은 공용 context-menu.js가 이 ⋯를 누른다(글자를 고른 채면 브라우저 기본 메뉴). 복사·선택은 이 화면 안에서만(서버 저장·전송 없음).
// - 원문에서 글을 고르면(끌기·⋯ [모두 선택]) 하단바 위 공용 줄 [형광펜 여덟 색][메모][⋯ 복사·공유·노트로](S53-5 NEWS-밑줄모으기·V89-HL2, text-select-bar.js).
//   [모두 선택] 뒤에는 폰 기본 메뉴가 뜨지 않아 이 줄이 복사·공유를 맡는다. 저장한 밑줄·형광은 원문 칸을 그린 뒤 칠한다(text-highlights.js paintMarks —
//   V91-HL4: 원문 보기·번역 보기 모두. 고른 글자로 자리를 찾으므로 번역 보기에서 칠한 것은 번역 보기에, 원문 보기에서 칠한 것은 원문 보기에 보인다). 밑줄을 누르면 작은 메뉴(메모·노트로·복사·지우기). [밑줄] 탭에서 열면 그 자리로(open의 highlight).
// - 직접 넣기(S67-02 NEWS-직접넣기): 원문을 못 읽은 뉴스 기사는 원문 칸 까닭 줄 끝에 [직접 넣기], 읽은 기사는 원문 ⋯ [수정] — 같은 자리 같은 입력 칸
//   (제목·매체·기자·기사 시각(달력+시각, 비우면 넣은 시각)·본문). 저장은 서버 news-feed hand_fill(운영자 기능 키 작업공간만, 서버가 길이·모양 검사)뿐.
//   저장 뒤 기사 줄을 다시 읽어 줄 주인(onRead)이 목록·머리를 고치고, 원문·요약은 새 본문으로 다시 읽는다(요약 저장본은 서버가 지움). 넣은 값은 글자로만 그린다.
// - [원문 다시 가져오기](S68-43): 원문 칸이 다시 읽을 실패(reopenBody — 늦은 답·사이트 오류·예전 robots)면 까닭 줄 끝에 작은 단추. 누른 사람 요청으로
//   기존 서버 길(뉴스 news-feed open · 사회운동 outside-feed reread — 로그인·기능 키·하루 한도는 서버)을 한 번 부르고 원문 줄을 다시 읽는다.
//   본문이 생기면 요약·시사점을 다시 만든다(서버가 본문보다 오래된 저장본을 버림). 재료가 없는 글은 요약을 만들지 않고 요약 칸에 '원문을 가져오면 요약해요 · 까닭' 한 줄만.
// - S68-49(사용자 11/23 12:43 "업데이트 됐는데도 여전히 못 읽음"): 봇 확인(bot_check)도 단추(canRefetch — 열 때 저절로 다시 읽지는 않음), 두 갈래 모두.
//   서버가 실제로 다시 읽고도 못 읽었으면(또는 방금 다시 읽어 'recent') 이 탭에서 그 글 단추를 거두고(같은 글 잦은 재시도 막기),
//   '원래 사이트에서 열기 ↗' + 사람이 채울 길([직접 넣기] — 사회운동 글은 본문 칸만인 [본문 붙여 넣기], 서버 outside-feed hand_body)만 남긴다.
//   요약 422 no_material 판단은 isNoMaterial 하나(서버 error 칸 — 예전 오류 글 비교는 운영 답에서 늘 빗나가 빨간 'HTTP 422'가 보였다).
// - 원문 직접 수정(S71-68 ② READ-원문고치기, 사용자 결정 2026-11-26): 원문 칸 ⋯ [수정](뉴스·사회운동 모든 글, 원문이 그려진 때) → 같은 자리에 원문 전체 한 창
//   (READ-수정한창 2026-11-28 사용자 "문단별로 창을 구분하지 말고 걍 원문 전체를 노트처럼": 노트와 같은 공용 편집기 ed-editor.js를 서식 줄 없이 —
//   문단 지우기는 글을 지우면 되고, 엔터로 나누면 문단이 나뉜다. 블록 ↔ 편집기 문서는 body-edit-doc.mjs. 뉴스 기사는 위 줄 [제목·정보]로 예전 직접 넣기 칸).
//   [저장]은 내 작업공간 직접 수정본 한 줄(app_feed_body_edits — body-edit-data.js, owner RLS. 공용 원문은 그대로)이고 원문 칸 머리에 '직접 수정'.
//   밑줄은 문단 번호가 아니라 고른 글자로 다시 찾으므로 앞 문단을 지우거나 고쳐도 같은 문장에 남는다. 밑줄 친 글자를 지우거나 고치면 그 밑줄은
//   저장 전 'n개도 함께 삭제돼요' 확인 뒤 함께 삭제(저장 뒤 알림에 개수). ⋯ [원문 다시 가져오기]는 직접 수정본을 지우고 처음 가져온 원문으로(누를 때 한 줄 확인).
// - 저장은 모두 서버. 기기 저장 없음. 상세·원문은 이 탭 메모리에만 다시 쓰려고 둔다. 바깥 글자는 모두 esc로 그린다. 로그에 제목·본문을 남기지 않는다.

const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const rt = () => window.KPTURuntime;
const MEMO_COLS = 'id,title,raw_text,metadata,updated_at,doc_type:doc->>type';
const NEWS_ROW_COLS = 'state,body_kind,summary,title,title_ko,publisher,published_at,url,lang,author,manual_at,origin';
const HAND_ROW_COLS = 'title,publisher,author,published_at,url,state';
// 직접 넣기 입력 칸 상태. pics: '[사진 n]' 번호 → {file(올리기 전 사진, 메모리만), view(미리보기 주소), src(저장된 사진 주소)}.
const idleHand = () => ({open: false, busy: false, note: '', init: null, shown: null, pics: new Map(), next: 1, up: ''});
// 원문 직접 수정 칸 상태(S71-68 ②·READ-수정한창). field: 공용 편집기(고치는 중인 글은 이 탭 메모리만), host: 편집기가 붙은 칸(다시 그려도 같은 칸을 옮겨 붙인다),
// pics: 편집기 사진 자리 id → 원래 사진 블록, opening: 편집기를 불러오는 중(다 불러온 뒤 한 번에 그린다).
const idleEdit = () => ({open: false, opening: false, busy: false, note: '', field: null, host: null, pics: null});
let ndCount = 0;
function dropField(e) { try { e?.field?.destroy(); } catch { /* 칸과 함께 사라짐 */ } }
function dropPics(h) { for (const p of h?.pics?.values?.() || []) if (p.file && p.view) URL.revokeObjectURL(p.view); }
const LOAD_FAILED = Symbol('load-failed');
const DETAIL_TIMEOUT_MS = 75000;
const saveFailNote = e => (e?.status ? `저장하지 못함 · HTTP ${e.status}` : '저장하지 못함 · 잠시 뒤 다시');

// head: {meta: [글자…], title, origTitle, titleLang, lang, url}. item: {type:'outside'|'news', id}.
export function createNowDetail({box, topics = () => [], onClose, onChanged, onSignal, onRelated, onRead, mediaOf = () => null, onRemoveMedia = null} = {}) {
  let cur = null; // {item, head, body, detail, failed, unread, making, reading, note, marks, memo(옛 노트 메모), busy, tr:{on, busy, note}, hand:{open, busy, note, init, shown}}
  const details = new Map(); // itemKey → 서버 답(이 탭 메모리만)
  const asking = new Map(); // itemKey → 진행 중인 요약 요청(같은 글 요청이 겹쳐 나가지 않게 — S69-01)
  const bodies = new Map(); // itemKey → bodyView 모양(이 탭 메모리만)
  const translations = new Map(); // itemKey → translatedBlocks 답(이 탭 메모리만 — 원본 저장은 서버 body_ko)
  const edited = new Map(); // itemKey → 내 직접 수정본 editView(없으면 지움 — 원본 저장은 서버 app_feed_body_edits, S71-68 ②)
  // 원문 칸에 그릴 모양: 내 직접 수정본이 있으면 그것, 없으면 공용 원문.
  const viewNow = key => edited.get(key) || bodies.get(key);
  async function loadEdit(item) {
    const row = await readEdit(item), v = row ? editView(row) : null;
    if (v) edited.set(itemKey(item), v); else edited.delete(itemKey(item));
  }
  let seq = 0;
  let headReveal = null; // V91-RD1
  const uid = `nd${++ndCount}`; // 칩 aria-controls 짝(한 화면에 상세 부품이 둘이어도 겹치지 않게)

  // ---------- 서버 ----------
  // S69-01: 화면 쪽 시간 한도 75초(서버 AI 한 요청 30초·잠깐 막힘 한 번 다시 시도 안쪽). 넘으면 기다림을 멈추고 [다시 만들기].
  const askDetail = item => rt().api('/functions/v1/ai-assist', {method: 'POST', body: detailBody(item), singleFlight: false, timeoutMs: DETAIL_TIMEOUT_MS});
  // NEWS-모두에게열기 ③: 글 내용·본문 블록·문장·번역은 공용 표, 별표·보관·숨김·메모는 내 것(feed-shared.js 한 길). item.id = 공용 글 id.
  const readMarks = item => freshRead(() => readMarkOf(item)); // UI-바로반영(이슈 3885): 글을 열며 읽는 사이 [저장]을 누르면 옛 표시가 단추를 덮지 않게 다시 읽는다
  const readMemo = item => readMemoNote(item, MEMO_COLS);
  // 저장 원문 한 줄(없으면 null).
  const readFeedBody = item => readBody(item);
  // 옛 글: 예전 저장 글자.
  async function readLegacyText(item) {
    const real = text => (savedWall({body: text}) ? '' : text); // 확인 안내 쪽(사람인지 확인 중 등)이 저장된 것은 본문이 아니다
    if (item.type === 'news') {
      const r = await readArticleCols(item, 'body,body_kind,manual_at');
      return legacyBody(r?.manual_at ? plainText(r?.body).trim() : real(plainText(r?.body).trim()), {lead: r?.body_kind === 'lead'});
    }
    const rows = await readSentences(item.id);
    const text = (Array.isArray(rows) ? rows : []).filter(r => r && typeof r.text === 'string').sort((a, b) => a.idx - b.idx).map(r => r.text.trim()).filter(Boolean).join(' ');
    return legacyBody(real(text));
  }
  // 번역 한 줄(저장본): 뉴스는 원문 줄 맞추기용 body도 함께. title_ko = [번역] 뒤 머리·목록 제목을 한국어로 바꾸는 값(서버가 저장한 것).
  const readTranslation = item => readArticleCols(item, item.type === 'news' ? 'body,body_ko,title_ko' : 'body_ko,title_ko');
  const readNewsRow = item => readArticleCols(item, NEWS_ROW_COLS);
  const freshened = new Set(); // freshenHead를 이미 부른 기사(화면 메모리)
  const gaveUp = new Set(); // [원문 다시 가져오기]를 서버가 해 보고도 못 읽은 글(이 탭 메모리 — 같은 글 잦은 재시도 막기, S68-49)
  const signal = (item, action) => sendSignal(item, action, onSignal);

  // ---------- 그리기(칸마다 따로 — 요약이 와도 원문 칸은 그대로) ----------
  // S70-40b READ-글보기머리: 이름은 저장한 글과 같은 '원래 페이지'(ui-words.md). 글 머리 첫 줄 오른쪽 ↗ 아이콘(공용 .ds-doc-icon)이 기본 자리,
  // 원문을 못 받은 까닭 줄 끝 글자 링크(…원래 사이트 ↗)는 그 줄 안내라 그대로 둔다.
  const siteLink = (label = '원래 사이트 ↗', cls = 'nd-link', name = '원래 사이트') => (cur.head.url ? `<a class="${cls}" data-nd-link href="${esc(cur.head.url)}" target="_blank" rel="noopener noreferrer" title="${esc(name)}" aria-label="${esc(name)} (새 창)">${esc(label)}</a>` : '');
  const langAttr = () => (cur.head.lang && cur.head.lang !== 'ko' ? ` lang="${esc(cur.head.lang)}"` : '');
  const boxHead = (title, note = '') => `<p class="nd-bh"><b>${title}</b>${note ? `<span class="nd-bh-note" role="status">${esc(note)}</span>` : ''}</p>`;
  function sumHtml() {
    // S69: 본문이 짧아 요약하지 않은 글은 그 한 줄만(본문은 원문 칸 [원문 다시 가져오기]로 채운다 — 채워지면 그때 요약).
    // READ-수정늘있음: 본문이 없는 글은 끝나지 않는 기다림 대신 이 한 줄 + [수정](원문 칸 ⋯ [수정]과 같은 칸 — 붙여 넣고 저장하면 그 본문으로 요약).
    if (cur.unread === NO_BODY_SUMMARY_TEXT) return boxHead('요약') + `<p class="nd-why" data-nd-unread data-nd-no-body-sum role="status">${esc(NO_BODY_SUMMARY_TEXT)} · <button type="button" class="ds-chip" data-nd-sum-edit>수정</button>으로 원문 넣기</p>`;
    if (cur.unread === SHORT_SUMMARY_TEXT) return boxHead('요약') + `<p class="nd-why" data-nd-unread data-nd-short-sum role="status">${esc(SHORT_SUMMARY_TEXT)}</p>`;
    if (cur.unread) return boxHead('요약') + `<p class="nd-why" data-nd-unread role="status">원문을 가져오면 요약해요 · ${esc(cur.unread)} <button type="button" class="nd-act" data-nd-retry>다시</button>${sumEditHtml()}</p>`;
    // A29: 접혀 있으면 칸 없음(칩 [요약]이 제목 노릇 — 칸 안에 같은 제목을 또 두지 않는다).
    if (!cur.show.summary) return '';
    if (!cur.detail && cur.failed) return failHtml({text: cur.failed, retry: 'data-nd-retry', label: '다시 만들기'});
    if (!cur.detail) return waitPart();
    const v = detailView(cur.detail);
    // HLS1: 요약 글은 형광펜 글 칸(data-nd-hl-part) 안 — 본문처럼 골라 칠하고 메모를 단다(칸 구분 source_part = summary).
    return v.summary ? `<div class="nd-hl-zone" data-nd-hl-part="summary"><p class="nd-sum">${esc(v.summary)}</p></div>` : emptyHtml('요약 없음');
  }
  // READ-수정늘있음: 원문 칸에 본문이 없는(못 읽은) 글은 요약 칸 까닭 줄 끝에도 [수정](원문 칸 ⋯ [수정]과 같은 칸 — 붙여 넣고 저장하면 그 본문으로 요약).
  const sumEditHtml = () => { const v = cur && viewNow(itemKey(cur.item)); return v && !v.failedLoad && v.state === 'failed' ? ' · <button type="button" class="ds-chip" data-nd-sum-edit>수정</button>으로 원문 넣기' : ''; };
  // 기다리는 동안 회색 칸(공용 wait-state). 펼친 칸마다.
  const waitPart = () => `<div class="nd-wait" data-nd-wait aria-busy="true">${waitHtml({rows: 2})}</div>`;
  function impHtml() {
    if (cur.unread || !cur.show.implications) return '';
    // 실패 줄은 한 번만: 요약 칸도 펼쳐져 있으면 그 칸에(시사점 칸은 비움), 시사점만 펼쳤으면 여기에.
    if (!cur.detail && cur.failed) return cur.show.summary ? '' : failHtml({text: cur.failed, retry: 'data-nd-retry', label: '다시 만들기'});
    if (!cur.detail) return waitPart();
    const v = detailView(cur.detail);
    if (v.level === 'basic') return '<p class="nd-faint">오늘 상세 한도를 넘어 요약까지만 · 내일 열면 채워요</p>' + moreHtml(v);
    // HLS1: 시사점 글(두 문단)도 형광펜 글 칸 하나(source_part = implications). 주요 문장·나와의 연관 접기는 칸 밖.
    const impText = v.implications ? `${v.implications.kptu ? `<p class="nd-imp"><b>공공운수노조 운동</b> ${esc(v.implications.kptu)}</p>` : ''}${v.implications.labor ? `<p class="nd-imp"><b>한국 노동운동</b> ${esc(v.implications.labor)}</p>` : ''}` : '';
    const imp = impText ? `<div class="nd-hl-zone" data-nd-hl-part="implications">${impText}</div>` : emptyHtml('시사점 없음');
    return imp + moreHtml(v);
  }
  // 시사점 칸 안 접기: 주요 문장·나와의 연관.
  function moreHtml(v) {
    const sents = v.sentences.length ? `<ul class="nd-sents" data-nd-sentences>${v.sentences.map(s => `<li><span class="nd-orig-line"${langAttr()}>${esc(s.orig)}</span>${s.ko ? `<span class="nd-ko">${esc(s.ko)}</span>` : ''}</li>`).join('')}</ul>` : '';
    let rel = '';
    if (v.relevance) rel = `${v.relevance.topics.length ? `<p class="nd-topics">${v.relevance.topics.map(t => `<span class="nd-topic">${esc(t)}</span>`).join('')}</p>` : ''}${v.relevance.reason ? `<p class="nd-reason">${esc(v.relevance.reason)}</p>` : ''}`;
    else if (v.level !== 'basic') rel = `<p class="nd-faint">${topics().length ? '연관 낮음' : '확정한 관심 주제가 없어요 · ⋯ → 관심 주제'}</p>`;
    if (!sents && !rel) return '';
    return `<details class="nd-fold" data-nd-more><summary>주요 문장 · 나와의 연관</summary>${sents ? `<p class="nd-sub">주요 문장</p>${sents}` : ''}${rel ? `<p class="nd-sub">나와의 연관</p><div data-nd-relevance>${rel}</div>` : ''}</details>`;
  }
  // A29: 칩 [요약]·[시사점] 줄(원문 칸 아래). 본문이 없어 요약하지 않는 글(cur.unread)은 칩 대신 요약 칸의 까닭 한 줄.
  const shown = c => !!(c && (c.show.summary || c.show.implications));
  function partsBarHtml() {
    if (cur.unread || isRoomKey(cur.head.sourceKey)) return ''; // 뉴스방 글(이슈 5430)은 AI 요약·시사점을 두지 않는다
    const chip = (p, label) => `<button type="button" class="ds-chip ds-chip-toggle nd-part" data-nd-part="${p}" aria-expanded="${cur.show[p] ? 'true' : 'false'}" aria-controls="${uid}-${p}">${label}</button>`;
    return `${chip('summary', '요약')}${chip('implications', '시사점')}`;
  }
  function relatedHtml() {
    if (!cur.detail || !shown(cur)) return '';
    const v = detailView(cur.detail);
    if (!v.related.length) return '';
    return `<details class="nd-fold nd-relfold" data-nd-relatedbox><summary>함께 볼 것 ${v.related.length}</summary><ul class="nd-related">${v.related.map((r, i) => `<li><button type="button" class="nd-rel" data-nd-related="${i}"><span class="nd-rel-kind">${esc(RELATED_LABEL[r.kind])}</span>${esc(r.title)}</button></li>`).join('')}</ul></details>`;
  }
  function blockHtml(b) {
    const own = b.t === 'img' ? ownPhotoOf(b.src) : null;
    if (own) {
      // 내가 올린 사진: 서버(hand_photo)에서 받아 그린다. 받기 전에는 자리만. S68-40: 못 받으면 칸을 감추지 않고 '사진을 불러오지 못함 [다시]'
      // (잠깐의 오류로 사진이 '없어진' 것처럼 보이지 않게 — 사진은 본문에 그대로 있다).
      const cap = b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : '';
      return `<figure class="nd-fig" data-nd-own-fig><img class="nd-img" data-nd-own="${esc(own.id)}" alt="${esc(b.alt || b.cap || '')}" hidden><p class="nd-faint" data-nd-own-fail role="status" hidden>사진을 불러오지 못함 <button type="button" class="row-act is-now" data-nd-own-retry>다시</button></p>${cap}</figure>`;
    }
    if (b.t === 'img') {
      const cap = b.cap ? `<figcaption>${esc(b.cap)}</figcaption>` : '';
      return `<figure class="nd-fig"><img class="nd-img" data-nd-img src="${esc(b.src)}" alt="${esc(b.alt || b.cap || '')}" loading="lazy" decoding="async" referrerpolicy="no-referrer"><a class="nd-img-link" data-nd-img-link href="${esc(b.src)}" target="_blank" rel="noopener noreferrer" hidden>사진 ↗</a>${cap}</figure>`;
    }
    if (b.t === 'h') return `<h4 class="nd-bhd">${esc(b.text)}</h4>`;
    if (b.t === 'quote') return `<blockquote>${proseText(b.text)}</blockquote>`;
    return `<p>${proseText(b.text)}</p>`;
  }
  // 문단 글자: 본문 안 http·https 주소는 작은 줄바꿈 링크(S68-39 — 긴 주소가 큰 글자 덩어리로 줄줄이 보이지 않게). 나머지는 글자 그대로(esc).
  function proseText(text) {
    return textWithUrls(text).map(x => (x.url ? `<a class="nd-url" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.text)}</a>` : esc(x.text))).join('');
  }
  // 원문 칸 머리 줄 [번역]: 외국어 뉴스 기사·사회운동 영어 소식에서 글자 블록이 있을 때만. 누른 상태는 aria-pressed.
  function trHtml(b) {
    if (cur.hand.open || cur.edit.open || b?.edited || !canTranslate(cur.item, cur.head) || !b || b.failedLoad || !b.blocks.some(x => x.t !== 'img')) return '';
    const t = cur.tr;
    return `${docIconBtn({icon: 'translate', label: t.on ? '원문으로 보기' : '한국어로 번역', cls: 'nd-tr', attrs: `data-nd-translate aria-pressed="${!!t.on}"${t.busy ? ' disabled aria-busy="true"' : ''}`})}`;
  }
  // [번역] 실패 안내 한 줄: 머리 줄 안(글자 크기·⋯ 단추 곁)이면 좁은 칸에서 잘리므로 원문 칸 맨 위 줄에 따로 둔다(줄바꿈으로 다 보임).
  const trNoteHtml = b => (cur.tr.note && trHtml(b) ? `<p class="nd-faint nd-tr-note" data-nd-tr-note role="status">${esc(cur.tr.note)}</p>` : '');
  // [복사]·⋯: 원문을 다 읽었을 때만(기다림·불러오기 실패·번역 중에는 없음).
  const canCopy = b => !!b && !b.failedLoad && !cur.tr.busy && !cur.hand.open && !cur.edit.open;
  const copyHtml = b => (canCopy(b) ? docIconBtn({icon: 'copy', label: '복사', cls: 'nd-copy', attrs: 'data-nd-copy'}) : '');
  const moreHtmlOb = b => (canCopy(b) ? docIconBtn({icon: 'more', label: '원문 메뉴', cls: 'nd-ob-more', attrs: 'data-nd-ob-more aria-haspopup="true" aria-expanded="false"'}) : '');
  // 지금 화면에 보이는 블록(번역해서 보는 중이면 한국어).
  function shownBlocks() {
    const key = itemKey(cur.item), b = viewNow(key), tv = cur.tr.on ? translations.get(key) : null;
    if (tv) return tv.blocks;
    return b && b.state !== 'failed' ? b.blocks : [];
  }
  function bodyHtml() {
    const key = itemKey(cur.item), b = viewNow(key);
    const tv = cur.tr.on ? translations.get(key) : null;
    const src = tv ? '한국어 번역' : cur.head.meta?.[0] || '';
    const tr = trHtml(b);
    const mark = b?.edited && !tv ? `<span class="nd-ob-edited" data-nd-edited>${EDIT_LABEL}</span>` : '';
    const head = `<div class="nd-ob" data-rh-bar><b>원문 전체</b>${src ? `<span class="nd-ob-src">${esc(src)}</span>` : ''}${mark}<span class="nd-ob-r ds-doc-icons">${copyHtml(b)}${tr}${textSizeHtml()}${readWidthHtml()}${moreHtmlOb(b)}</span></div>`; // READ-본문폭: [−][+] 곁 [↔]
    let inner;
    if (cur.hand.open) inner = handHtml();
    else if (cur.edit.open) inner = editHtml();
    else if (!b) inner = `<div aria-busy="true">${cur.reading ? '<p class="nd-faint" data-nd-fetching role="status">원문을 읽어 오는 중</p>' : ''}${waitHtml({rows: 4})}</div>`;
    else if (cur.tr.busy) inner = `<div class="nd-wait" data-nd-tr-wait aria-busy="true"><p class="nd-faint" role="status">번역하는 중</p>${waitHtml({rows: 4})}</div>`;
    else if (tv) {
      const why = b.reason ? `<p class="nd-why" data-nd-why role="status">${esc(b.reason)}${cur.head.url ? ` · ${siteLink(b.state === 'lead' ? '나머지는 원래 사이트 ↗' : '원래 사이트 ↗')}` : ''}</p>` : '';
      const note = !tv.aligned ? '<p class="nd-faint" data-nd-tr-loose>문단 나눔이 원문과 달라 사진은 아래에 모았어요</p>' : tv.partial ? '<p class="nd-faint" data-nd-tr-rest>번역은 앞부분까지 · 나머지는 원문 그대로</p>' : '';
      inner = `<div class="nd-prose" lang="ko" data-nd-prose data-nd-translated>${tv.blocks.map(blockHtml).join('')}</div>${note}${why}`;
    }
    else if (b.failedLoad) inner = failHtml({text: '원문을 불러오지 못함', retry: 'data-nd-body-retry'});
    else {
      const hand = canHandFill(cur.item, b) ? ` <button type="button" class="ds-chip nd-hand" data-nd-hand>${cur.item.type === 'outside' ? '본문 붙여 넣기' : '직접 넣기'}</button>` : '';
      // S69-02: 못 읽은 글은 단추가 늘 있다(서버가 다시 읽고도 못 읽었어도 — 그 까닭은 한 줄, 잦은 재시도는 서버 간격·하루 한도가 막는다).
      const note = cur.refetchNote && !cur.refetching ? ` <span class="nd-faint" data-nd-refetch-note>${esc(cur.refetchNote)}</span>` : '';
      const again = (cur.refetching ? ' <span class="nd-faint" data-nd-refetching>원문을 다시 가져오는 중</span>' : b.again ? ' <button type="button" class="ds-chip" data-nd-refetch>원문 다시 가져오기</button>' : '') + note;
      // S68-44: 손으로 넣은 기사인데 본문 글자가 없으면(비움·사진만) 까닭 대신 작은 '본문 없음' 한 줄(주소가 있을 때만 원래 사이트).
      const noText = handNoText(b);
      // S69 READ-첨부본문: 손으로 넣은 본문이 짧으면(마침표 하나·사진만) 한 줄 '본문을 못 가져왔어요 · [원문 다시 가져오기] · 원래 사이트'.
      // 단추는 서버 open again(짧은 손 본문만 원래 주소를 다시 읽어 전문이면 바꿈 — 첨부 PDF·HWP 포함, 손 사진은 앞에 둠).
      const short = !noText && cur.item.type === 'news' && handShort(b);
      const handAgain = cur.item.type === 'news' && cur.head.url && (noText || short)
        ? (cur.refetching ? ' <span class="nd-faint" data-nd-refetching>원문을 다시 가져오는 중</span>' : ' <button type="button" class="ds-chip" data-nd-refetch-hand>원문 다시 가져오기</button>') + note : '';
      const why = noText ? `<div class="nd-why nd-no-text" data-nd-why role="status">${emptyHtml('본문 없음', {attrs: 'data-nd-no-text'})}${handAgain}${cur.head.url ? ` · ${siteLink('원래 사이트 ↗')}` : ''}${hand}</div>`
        : short ? `<p class="nd-why" data-nd-why data-nd-short role="status">본문을 못 가져왔어요${handAgain}${cur.head.url ? ` · ${siteLink('원래 사이트 ↗')}` : ''}</p>`
        : b.reason ? `<p class="nd-why" data-nd-why role="status">${esc(b.reason)}${cur.head.url ? ` · ${siteLink(b.state === 'lead' ? '나머지는 원래 사이트 ↗' : b.state === 'failed' && gaveUp.has(itemKey(cur.item)) ? '원래 사이트에서 열기 ↗' : '원래 사이트 ↗')}` : ''}${again}${hand}</p>` : '';
      const prose = b.blocks.length ? `<div class="nd-prose"${langAttr()} data-nd-prose>${b.blocks.map(blockHtml).join('')}</div>` : '';
      // 다 읽은 글을 ⋯ [원문 다시 가져오기]로 다시 읽는 중·결과 한 줄(까닭 줄이 없는 글만 — 까닭 줄이 있으면 그 줄 끝에 이미 보인다).
      const line = !why && (cur.refetching || note) ? `<p class="nd-faint nd-refetch-line" data-nd-refetch-line role="status">${cur.refetching ? '<span data-nd-refetching>원문을 다시 가져오는 중</span>' : note.trim()}</p>` : '';
      inner = b.state === 'failed' ? why : moveUrlHtml(b) + prose + why + line;
    }
    return head + `<div class="nd-ob-body" data-nd-body-inner>${trNoteHtml(b)}${inner}</div>`;
  }
  // S71-68 ②·READ-수정한창: 원문 직접 수정 칸(원문 칸 안, 같은 자리). 위 줄 안내·[제목·정보], 가운데 원문 전체 한 창(공용 편집기 — 자리만 두고 placeField가 붙인다), 아래 [취소][저장].
  function editHtml() {
    const e = cur.edit, dis = e.busy ? ' disabled' : '';
    const info = cur.item.type === 'news' ? `<button type="button" class="ds-chip" data-nd-edit-info${dis}>제목·정보</button>` : '';
    const hint = e.empty ? '원래 사이트에서 본문을 복사해 붙여 넣고 저장하면 이 글의 원문이 돼요' : '노트처럼 바로 수정하고, 필요 없는 글은 삭제하면 돼요';
    return `<form class="nd-edit" data-nd-edit-form aria-label="원문 수정"${e.busy ? ' aria-busy="true"' : ''}><div class="nd-edit-bar" data-nd-edit-bar><span class="nd-faint">${hint}</span>${info}</div>
<div data-nd-edit-slot></div>
<div class="nd-memo-row">${e.note ? `<span class="nd-faint" data-nd-edit-note role="status">${esc(e.note)}</span>` : ''}<button type="button" class="secondary" data-nd-edit-cancel${dis}>취소</button><button type="submit" class="secondary"${e.busy ? ' disabled aria-busy="true"' : ''}>저장</button></div></form>`;
  }
  // S68-39: 옛 직접 넣기(주소 칸이 없어 본문 첫 줄에 주소를 붙여 넣은 것) — 내가 넣은 손 기사만 작은 한 줄 + [옮기기](같은 hand_fill 저장 길).
  function moveUrlHtml(b) {
    if (cur.item.type !== 'news' || !cur.head?.manual || !cur.head?.mine || !bodyFirstUrl(b.blocks)) return '';
    return `<p class="nd-faint nd-move-url" data-nd-move-url role="status">본문 첫 줄 주소를 원문 주소로 옮길까요? <button type="button" class="ds-chip" data-nd-move-url-go>옮기기</button></p>`;
  }
  // 본문 칸 아래 작은 미리보기 줄: 본문 칸에 '[사진 n]' 줄이 있는 사진만(차례대로). 올리기 전 사진은 이 기기 메모리의 그림, 저장된 사진은 서버 그림.
  function picsHtml(body) {
    const pics = cur.hand.pics;
    if (!pics.size) return '<div class="nd-hand-pics" data-nd-hand-pics hidden></div>';
    const on = new Set(tokensIn(body));
    const one = ([n, p]) => {
      const own = p.src ? ownPhotoOf(p.src) : null;
      const img = p.view ? `<img src="${esc(p.view)}" alt="">` : own ? `<img data-nd-own="${esc(own.id)}" alt="" hidden>` : '';
      return `<figure class="nd-hand-pic" data-nd-hand-pic="${n}"${p.file ? ' data-nd-hand-wait title="저장할 때 올려요"' : ''}${on.has(n) ? '' : ' hidden'}>${img}<figcaption>${esc(photoToken(n))}</figcaption></figure>`;
    };
    return `<div class="nd-hand-pics" data-nd-hand-pics aria-label="넣은 사진"${on.size ? '' : ' hidden'}>${[...pics].map(one).join('')}</div>`;
  }
  // 직접 넣기 입력 칸(원문 칸 안, 같은 자리). 처음 값을 읽는 동안은 기다림.
  function handHtml() {
    const h = cur.hand, v = h.shown || h.init;
    if (!v) return `<div aria-busy="true">${waitHtml({rows: 3})}</div>`;
    const dis = h.busy ? ' disabled' : '';
    // 사회운동 글(S68-49): 본문 칸만(제목·매체·사진은 수집한 그대로). 원래 사이트에서 복사한 글을 붙여 넣는다.
    if (cur.item.type === 'outside') return `<form class="nd-hand-form" data-nd-hand-form aria-label="본문 붙여 넣기"><div class="nd-hand-f nd-hand-body"><div class="nd-hand-bh"><label for="ndHandBody">본문</label>${cur.head.url ? `<span class="nd-hand-tools">${siteLink('원래 사이트에서 열기 ↗')}</span>` : ''}</div><textarea data-autogrow id="ndHandBody" data-nd-hand-in="body" rows="8" maxlength="${HAND_BODY_MAX}" placeholder="원래 사이트에서 본문을 복사해 붙여 넣어요"${dis}>${esc(v.body)}</textarea></div>
<div class="nd-memo-row">${h.note ? `<span class="nd-faint" data-nd-hand-note role="status">${esc(h.note)}</span>` : ''}<button type="button" class="secondary" data-nd-hand-cancel${dis}>취소</button><button type="submit" class="secondary"${h.busy ? ' disabled aria-busy="true"' : ''}>저장</button></div></form>`;
    const field = (key, label, attrs = '') => `<label class="nd-hand-f"><span>${label}</span><input type="text" data-nd-hand-in="${key}" value="${esc(v[key])}" maxlength="${HAND_LIMITS[key]}" autocomplete="off"${attrs}${dis}></label>`;
    return `<form class="nd-hand-form" data-nd-hand-form aria-label="기사 직접 넣기">${field('title', '제목')}${field('url', '원문 주소', ' inputmode="url" placeholder="https://…" spellcheck="false"')}<div class="nd-hand-row">${field('publisher', '매체')}${field('author', '기자')}</div>
<label class="nd-hand-f"><span>기사 시각</span><input type="datetime-local" data-nd-hand-in="at" value="${esc(v.at)}"${dis}></label>
<div class="nd-hand-f nd-hand-body"><div class="nd-hand-bh"><label for="ndHandBody">본문</label><span class="nd-hand-tools"><button type="button" class="ds-chip nd-hand-photo" data-nd-hand-pick title="폰·PC의 사진을 선택해 커서 자리에 넣어요(여러 장). 복사한 사진은 본문 칸에 붙여 넣어도 돼요."${dis}>사진</button><button type="button" class="ds-chip nd-hand-photo" data-nd-hand-photo title="사진 주소를 붙여 넣으면 커서 자리에 한 줄로 들어가요. 주소 바로 다음 줄을 '사진:'으로 시작하면 사진 설명이 돼요."${dis}>사진 주소 넣기</button></span><input type="file" data-nd-hand-file accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden></div><textarea data-autogrow id="ndHandBody" data-nd-hand-in="body" rows="8" maxlength="${HAND_LIMITS.body}"${dis}>${esc(v.body)}</textarea>${picsHtml(v.body)}</div>
<div class="nd-memo-row">${h.up ? `<span class="nd-faint" data-nd-hand-up role="status">${esc(h.up)}</span>` : h.note ? `<span class="nd-faint" data-nd-hand-note role="status">${esc(h.note)}</span>` : ''}<button type="button" class="secondary" data-nd-hand-cancel${dis}>취소</button><button type="submit" class="secondary"${h.busy ? ' disabled aria-busy="true"' : ''}>저장</button></div></form>`;
  }
  // S69-03(사용자 11/24 06:43·06:48): 아래 줄 단추는 모두 공용 ④ 칩(button.ds-chip) 한 모양 — 눌림은 공용 칩의 aria-pressed 색.
  // 저장 단추는 저장한 글이면 '저장됨 ✓'(눌림), 누르면 저장한 글에서 삭제(5초 [되돌리기], dropSaved). [관심 없음]은 읽을 거리 추천 흐름의 환류라
  // 저장한 글에서 연 글(open의 from 'saved')에는 그리지 않는다.
  function actsHtml() {
    const m = cur.marks || {};
    const busy = cur.busy ? ' disabled' : '';
    const one = (attrs, label) => `<button type="button" class="ds-chip" ${attrs}${busy}>${esc(label)}</button>`;
    const btn = (act, on, label, onLabel) => one(`data-nd-act="${act}" aria-pressed="${!!on}"`, on ? onLabel : label);
    // READ-메모칩삭제(사용자 요청 11/28): 메모는 글 아래 메모 칸(memo-thread.js)에서 바로 쓴다. 칸 머리에 '메모 n'이 있어 아래 줄에 [메모] 칩을 두지 않는다.
    // S67-11 NEWS-보관빼기: 내가 넣은 기사(공유·손으로 넣은 것, head.mine)는 [삭제] — 내 목록 어디에도 안 보이게(공용 기사 행은 그대로), 5초 [되돌리기].
    // S68-34: 저장해 둔 글이면 저장 해제와 겹치지 않게 기사 자체 삭제는 '기사 삭제'.
    const del = cur.item.type === 'news' && cur.head?.mine ? one('data-nd-delete', m.star ? DELETE_BOTH_LABEL : DELETE_LABEL) : '';
    const star = m.star ? one(`data-nd-act="star" aria-pressed="true" aria-label="${SAVED_ARIA}" title="${SAVED_ARIA}"`, SAVED_LABEL) : btn('star', false, SAVE_LABEL, SAVED_LABEL);
    const dismiss = cur.from === 'saved' ? '' : btn('dismiss', m.dismiss, '관심 없음', '관심 없음 ✓');
    // READ-단추오른쪽(사용자 요청 12/04): 단추 줄은 오른쪽 정렬, 순서는 [삭제][관심 없음][저장] — [저장]이 맨 오른쪽(우하단, 엄지 닿는 자리). 알림 글자는 왼쪽.
    return `${cur.note ? `<span class="nd-faint" role="status">${esc(cur.note)}</span>` : ''}${del}${dismiss}${star}`;
  }
  // S69-94: 예전에 [메모]로 남긴 메모(노트 한 장, metadata.news_item_id|outside_post_id)는 지우지 않고 메모 칸 위에 한 줄로 보인다(고치기는 그 노트에서).
  function oldMemoHtml() {
    if (!cur.memo) return '';
    // S69 보드잠금가림 전수: 메모 노트를 잠근 노트 폴더로 옮겼고 아직 안 풀었으면 메모 글 대신 '잠김'. 판정은 feature-lock.js 한 곳.
    if (window.KPTUFeatureLock?.noteHidden?.(cur.memo)) return `<p class="nd-memo-text" data-nd-memo-locked data-lock-here="notes"><span class="nd-memo-label">노트 메모</span>잠김 <button type="button" class="row-act lk-open">풀기</button></p>`;
    return cur.memo.raw_text ? `<p class="nd-memo-text" data-nd-memo-text><span class="nd-memo-label">노트 메모</span>${urlLinksHtml(cur.memo.raw_text, esc, 'memo-th-link')} <button type="button" class="row-act" data-nd-oldmemo-open>노트에서 보기</button></p>` : '';
  }
  // 글 아래 메모 칸(이 칸의 그리기 주인은 memo-thread.js, 메모 목록이 바뀌면 칸이 스스로 다시 그린다). 메모를 남기거나 지우면 [메모] 탭(껍데기)만 맞춘다 — 아래 줄은 메모와 무관해 다시 그리지 않는다.
  const memoThread = createMemoThread({onChange: () => { if (!cur) return; signal(cur.item, 'memo'); onChanged?.(cur.item, 'memo', true); }});
  const attachMemos = () => { if (cur) memoThread.attach(part('[data-nd-memos]'), {type: cur.item.type, id: cur.item.id, title: cur.head?.title || ''}); };
  const part = sel => box?.querySelector(`[data-nd="${CSS.escape(itemKey(cur.item))}"] ${sel}`);
  function paintAi() {
    if (!cur) return;
    const s = part('[data-nd-summary]'), i = part('[data-nd-implications]'), r = part('[data-nd-relslot]'), bar = part('[data-nd-parts]');
    if (bar) { const html = partsBarHtml(); bar.innerHTML = html; bar.hidden = !html; }
    if (s) { const html = sumHtml(); s.innerHTML = html; s.hidden = !html; }
    if (i) { const html = impHtml(); i.innerHTML = html; i.hidden = !html; }
    if (r) r.innerHTML = relatedHtml();
    partsNow(); // HLS1: 새로 그린 요약·시사점 칸에 그 칸 형광펜·메모를 다시 칠하고, 열려던 칸 형광펜이면 그 자리로
    revealNow();
  }
  // MENU-자리나머지: 원문 ⋯ 메뉴를 연 채 원문 칸·상세가 다시 그려져도(원문 읽기 끝·번역·글자 크기) 열린 메뉴는 새 ⋯에 붙고, ⋯가 없어지면 닫힌다(공용 keepMenus).
  var ndMenus = []; // 메뉴는 아래에서 만든다
  const keepOb = paintNow => keepMenus(ndMenus, {attrs: ['data-nd-ob-more'], root: box || document}, paintNow);
  function paintBody() { keepOb(() => { const el = cur && part('[data-nd-body]'); if (el) { el.innerHTML = bodyHtml(); marksNow(); fillOwn(el); if (cur.edit?.open) placeField(el); } }); }
  // READ-수정한창: 다시 그린 원문 칸의 빈 자리에 같은 편집기 칸을 옮겨 붙인다(쓰던 글·되돌리기 그대로).
  function placeField(el) { const slot = el.querySelector('[data-nd-edit-slot]'), host = cur.edit.host; if (slot && host) slot.replaceWith(host); }
  // 저장한 밑줄·형광 칠하기 — 지금 보이는 글 칸(원문 또는 번역, V91-HL4). 번역 보기에서 칠한 줄은 한국어 글자로 저장되어(앞뒤 글도 번역 글 기준)
  // 번역 보기에서만 자리가 찾아지고, 원문 보기에서 칠한 줄은 원문 보기에서만 찾아진다(서로 다른 글자 — 다른 보기에 억지로 옮겨 칠하지 않는다).
  // [밑줄] 탭에서 연 밑줄이 칠해지면 그 자리로 한 번 옮긴다.
  function marksNow() {
    const z = cur ? part('[data-nd-prose]') : null;
    if (z) paintMarks(z, sourceMarks(cur.item.type, cur.item.id)); // S70-80: 밑줄 + 형광펜(본문 칸 줄만 — HLS1)
    partsNow();
    revealNow();
  }
  // HLS1: 요약·시사점 칸(data-nd-hl-part)에 그 칸 줄만 칠한다. 칸 글이 다시 만들어져(AI 요약 갱신) 자리를 못 찾는 줄이 있으면
  // 그 칸 아래 한 줄 안내(형광펜·메모는 지우지 않는다 — 밑줄 목록에 그대로). 안내 줄은 칸 밖(칸 글자에 섞이지 않게), 이 함수가 유일한 주인.
  function partsNow() {
    if (!cur) return;
    for (const p of HL_PARTS) {
      const sec = part(p === 'summary' ? '[data-nd-summary]' : '[data-nd-implications]');
      if (!sec) continue;
      const zone = sec.querySelector(`[data-nd-hl-part="${p}"]`), list = sourceMarks(cur.item.type, cur.item.id, p);
      sec.querySelector('[data-nd-hl-lost]')?.remove();
      if (!zone) continue;
      paintMarks(zone, list);
      const lost = unplaced(zone, list).length;
      if (lost) zone.insertAdjacentHTML('afterend', `<p class="nd-faint" data-nd-hl-lost role="status">${esc(partGoneLine(p, lost))}</p>`);
    }
  }
  // AI 요약·시사점이 다 왔나(만드는 중이 아님 — 없거나 실패해도 끝). 칸 형광펜으로 옮길 때 '못 찾음' 안내를 띄워도 되는지.
  const aiSettled = () => !!(cur && (cur.detail || cur.failed || cur.unread));
  // [밑줄] 탭에서 연 밑줄이 칠해지면 그 자리로 한 번 옮긴다(본문이면 본문 칸, 요약·시사점 줄이면 그 칸 — HLS1).
  function revealNow() {
    if (!cur?.reveal || cur.revealing) return;
    const c = cur, id = c.reveal, row = highlightById(id), rp = markPart(row);
    if (rp !== PART_BODY) {
      const zone = part(`[data-nd-hl-part="${rp}"]`), final = !!highlightsNow() && aiSettled();
      // A29: 요약·시사점 칸은 접혀 있으면 그려지지 않는다 — [밑줄] 탭에서 그 칸 줄을 열었으면 그 칸을 펼친다(저장본이 있으면 AI를 부르지 않음).
      if (!zone && !c.unread && (rp === 'summary' || rp === 'implications') && !c.show[rp]) { c.show[rp] = true; paintAi(); void askParts(c); return; }
      if (!zone) { if (final) { c.reveal = null; notify(partGone(rp), {record: false}); } return; } // 칸이 아직 안 그려짐 — paintAi가 다시 부른다
      c.revealing = true;
      void revealMark(zone, id, {final, gone: partGone(rp)}).then(r => { c.revealing = false; if (c.reveal !== id) return; if (r || (final && r === false)) c.reveal = null; else if (r === null && cur === c) revealNow(); });
      return;
    }
    const z = part('[data-nd-prose]');
    if (!z) return;
    const final = !!highlightsNow(); // HL-밑줄위치로: 사진·밑줄 목록이 다 온 뒤 한 번(공용 revealMark). 끝나기 전 다시 그려져도 두 번 부르지 않는다.
    // V91-HL4: 연 줄이 지금(원문) 보기에 없고 번역 보기에서 칠한 줄(한국어 글)이면 번역 보기로 한 번 바꾼다 — 바뀐 칸을 그리면 여기로 다시 온다.
    // 번역을 못 하면(한도·오류) 원문 보기 그대로 아래 공용 길이 '자리를 못 찾음' 안내를 한다.
    if (!c.tr.on && !c.revealTr && madeInTranslation(z, row)) { c.revealTr = true; void toggleTranslate(); return; }
    c.revealing = true;
    void revealMark(z, id, {final}).then(r => { c.revealing = false; if (c.reveal !== id) return; if (r || (final && r === false)) c.reveal = null; else if (r === null && cur === c) marksNow(); });
  }
  const madeInTranslation = (z, row) => !!row && /[가-힣]/.test(row.quote || '') && !spotOf(z.textContent, row) && canTranslate(cur.item, cur.head) && !viewNow(itemKey(cur.item))?.edited;
  function paintActs() {
    if (!cur) return;
    const a = part('[data-nd-acts]'), m = part('[data-nd-memo]');
    if (a) a.innerHTML = actsHtml();
    if (m) m.innerHTML = oldMemoHtml();
    attachMemos();
  }
  function paint() { keepOb(paintNow); }
  window.addEventListener('kptu:feature-lock-changed', () => paintActs()); // 메모 노트 잠금이 풀리거나 다시 잠기면 메모 칸만 다시
  function paintNow() {
    if (!box) return;
    headReveal?.destroy(); headReveal = null; // 글 머리를 다시 그리면 새 머리에 다시 붙인다
    if (!cur) { box.innerHTML = '<p class="nd-empty" data-nd-empty>왼쪽 목록에서 글을 선택하세요</p>'; return; }
    const h = cur.head;
    const hit = interestHit([h.title, h.origTitle], topics());
    const imp = impHtml(), sum = sumHtml(), bar = partsBarHtml();
    box.innerHTML = `<article class="nd" data-ctx-read data-nd="${esc(itemKey(cur.item))}" data-text-size-target data-read-width-target data-text-size="${textSize()}" style="--txs:${textScale(textSize())}" aria-label="글 상세">
<div class="rh-head" data-rh-head><div class="ds-doc-top nd-top"><button type="button" class="nd-back" data-nd-close aria-label="목록으로"><span aria-hidden="true">‹</span></button><p class="ds-doc-meta nd-meta">${h.meta.filter(Boolean).map(m => `<span>${esc(m)}</span>`).join('')}${h.manual ? '<span class="nd-hand-mark" data-nd-manual>직접 넣음</span>' : ''}${hit ? `<span class="now-hit">${esc(hit)}</span>` : ''}</p>${h.url ? `<span class="ds-doc-icons">${siteLink('↗', 'ds-doc-icon nd-link nd-site', '원래 페이지')}</span>` : ''}</div>
<h3 class="ds-doc-title nd-title" tabindex="-1"${h.titleLang ? ` lang="${esc(h.titleLang)}"` : ''}>${esc(h.title)}</h3>${h.origTitle ? `<p class="nd-orig" data-rh-full lang="${esc(h.lang || 'en')}">${esc(h.origTitle)}</p>` : ''}</div>
<section class="nd-box nd-orig-box" data-nd-body aria-label="원문 전체">${bodyHtml()}</section>
<div class="nd-parts" data-nd-parts role="group" aria-label="요약·시사점"${bar ? '' : ' hidden'}>${bar}</div>
<section class="nd-box" id="${uid}-summary" data-nd-summary aria-label="요약"${sum ? '' : ' hidden'}>${sum}</section>
<section class="nd-box" id="${uid}-implications" data-nd-implications aria-label="시사점"${imp ? '' : ' hidden'}>${imp}</section>
<div data-nd-relslot>${relatedHtml()}</div>
<div class="nd-acts" data-nd-acts role="group" aria-label="이 글 표시">${actsHtml()}</div><div data-nd-memo>${oldMemoHtml()}</div><section class="memo-th nd-memos" data-nd-memos aria-label="댓글"></section></article>`;
    paintReadWidth(box); // READ-본문폭: 저장한 폭 단계(보통은 값 없음 — 원래 42em)
    marksNow();
    attachMemos();
    headReveal = bindReadHeadReveal(box.querySelector('.nd'));
    // S68-40: 상세 전체를 다시 그리면(같은 글 다시 열기·머리 고침 setHead·관심 주제 바뀜) 원문 칸도 새로 그려진다. 내가 올린 사진은
    // 그린 뒤 받아 넣어야 보이므로(받기 전 hidden) 원문 칸만 다시 그릴 때(paintBody)처럼 여기서도 채운다 — 빠지면 사진이 '없어진' 것처럼 보였다.
    const body = part('[data-nd-body]');
    if (body) fillOwn(body);
  }

  // ---------- 열기 ----------
  // 원문: 저장 원문 → (뉴스 기사에 저장 원문 줄이 없거나 잠깐의 오류로 못 읽은 줄이면 기사 먼저 읽기 뒤 다시) → 예전 저장 글자. 답: {hadRow, pre:{ok,why}}.
  async function loadBody(item, my) {
    const key = itemKey(item);
    // S68-40: 저장 원문 읽기가 실패(잠깐의 오류)하면 한 번 더 읽고, 그래도 못 읽으면 [다시]. '줄이 없음'과 같은 길(예전 저장 글자)로 가지 않는다 —
    // 예전 저장 글자는 글만 있어 손으로 넣은 사진 등이 빠진 본문이 '진짜 본문'처럼 보였다. 줄이 정말 없을 때(null)만 예전 저장 글자.
    // S71-68 ②: 내 직접 수정본도 함께 읽는다(있으면 그것을 그림 — 공용 원문을 먼저 보였다 바꾸지 않게).
    // READ-번역기본(이슈 3806): 서버에 번역본(body_ko)이 저장된 외국어 글은 원문과 함께 읽어 두었다가, 원문을 그리기 전에 번역본으로 한 번에 그린다.
    let [row, , stored] = await Promise.all([readBodyRow(item), loadEdit(item), canTranslate(item, cur?.head) ? readTranslation(item).catch(() => null) : null]);
    if (my !== seq) return {stale: true};
    if (row === LOAD_FAILED) { bodies.set(key, {failedLoad: true}); paintBody(); return {hadRow: false}; }
    // 저장 원문 줄이 있으면 그것을 그린다. 뉴스 기사에서 그 줄이 잠깐의 오류(state failed — 늦은 답·사이트 오류)면 아래 '기사 먼저 읽기'로 한 번 다시 읽는다.
    if (row && !(item.type === 'news' && reopenBody(row))) { const v = viewOf(row, item.type); bodies.set(key, v); adoptStored(item, v, stored); paintBody(); if (item.type === 'news') void freshenHead(item); return {hadRow: true}; }
    let pre = {ok: true};
    if (item.type === 'news') {
      pre = await readFirst(item, my, !!row, !row).catch(() => ({ok: true}));
      if (my !== seq || pre.stale) return {stale: true};
      row = await readBodyRow(item);
      if (my !== seq) return {stale: true};
      if (row === LOAD_FAILED) { bodies.set(key, {failedLoad: true}); paintBody(); return {hadRow: false, pre}; }
      if (row) { bodies.set(key, viewOf(row, item.type)); paintBody(); return {hadRow: true, pre}; }
    }
    let legacy;
    try { legacy = await readLegacyText(item); } catch { legacy = {failedLoad: true}; }
    if (my !== seq) return {stale: true};
    if (legacy.state === 'failed' && pre && !pre.ok && pre.why) legacy = {...legacy, reason: pre.why};
    bodies.set(key, legacyView(legacy)); paintBody();
    return {hadRow: false, pre};
  }
  // READ-번역기본: 저장된 번역본이 있으면 이 글을 번역 보기로 연다(원문 보기는 지구본). 직접 수정본·글자 블록 없음·번역 줄 어긋남은 원문 기본.
  // 번역본을 못 읽었어도(null) 이 탭에서 이미 번역해 본 글이면 그 번역을 쓴다. 서버 번역은 부르지 않는다(하루 한도 안 씀).
  function adoptStored(item, view, stored) {
    const key = itemKey(item), c = cur;
    if (!c || itemKey(c.item) !== key || edited.has(key) || !canTranslate(item, c.head) || !view || view.failedLoad || view.state === 'failed' || !view.blocks?.some(x => x.t !== 'img')) return;
    const tv = (stored && translatedBlocks(view.blocks, item.type === 'news' ? stored.body : blocksBody(view.blocks), stored.body_ko)) || translations.get(key);
    if (!tv) return;
    translations.set(key, tv);
    c.tr.on = true; c.tr.note = '';
    syncTitle(item, stored);
  }
  // 서버에 한국어 제목이 저장돼 있는데 머리·목록 줄은 아직 원래 제목이면 줄 주인(onRead)에게 알려 한국어로 바꾼다(그 줄만).
  function syncTitle(item, stored) {
    const ko = typeof stored?.title_ko === 'string' ? stored.title_ko.trim() : '';
    if (ko && cur && itemKey(cur.item) === itemKey(item) && cur.head.title !== ko && !cur.head.origTitle) onRead?.(item, {title_ko: ko});
  }
  // 저장 원문 줄 → 그릴 모양. 다시 읽을 실패(reopenBody)면 [원문 다시 가져오기]를 단다(again).
  // S68-49: 봇 확인도 단추(canRefetch). 열 때 저절로 다시 읽는 것은 여전히 reopenBody(뉴스 — 늦은 답·사이트 오류·예전 robots)뿐.
  // S69-02: 저장 원문 줄이 없는 옛 글(legacy)도 못 읽은 모양(lead·failed)이면 단추(뉴스·사회운동 서버 길 모두 줄이 없으면 읽는다).
  const viewOf = (row, type) => { const v = bodyView(row) || legacyBody(''); return canRefetch(row, type) ? {...v, again: true} : v; };
  const legacyView = v => (!v?.failedLoad && (v?.state === 'lead' || v?.state === 'failed') ? {...v, again: true} : v);
  // 저장 원문 한 줄: 줄 · null(정말 없음) · LOAD_FAILED(두 번 읽어도 오류).
  async function readBodyRow(item) {
    for (let i = 0; i < 2; i++) { try { return await readFeedBody(item); } catch { /* 한 번 더 */ } }
    return LOAD_FAILED;
  }
  // 저장 원문 줄이 없는 옛 뉴스 기사: 본문·요약이 아직 없으면 그 기사 하나를 먼저 읽는다(news-feed open). 읽지 못하면 AI를 부르지 않는다.
  // again: 저장 원문 줄이 다시 읽을 실패(reopenBody — 늦은 답·사이트 오류·S68-25 robots)라 요약이 있어도 그 한 쪽을 읽는다. 이 글 하나만(목록은 읽지 않음).
  // noRow(S69-02): 저장 원문 줄이 아예 없다 — 피드 소개(리드)만 있고 글 쪽을 한 번도 읽지 않은 기사(수집 때 본문을 읽지 않는 매체 — 조선일보 등)면 열 때 한 번 읽는다(unreadLead).
  async function readFirst(item, my, again = false, noRow = false) {
    const row0 = await readNewsRow(item);
    if (!row0 || !(again || needsRead(row0) || titlePending(row0) || (noRow && unreadLead(row0)))) return {ok: true};
    cur.reading = true; paintAi(); paintBody();
    let status = '';
    try { status = (await rt().api('/functions/v1/news-feed?action=open', {method: 'POST', body: {id: item.id}, singleFlight: false, timeoutMs: 90000}))?.status || ''; } catch (e) { status = e?.status === 429 ? 'daily_limit' : 'error'; }
    if (my !== seq) return {ok: true, stale: true};
    cur.reading = false;
    if (!bodies.has(itemKey(item))) paintBody();
    const row = (await readNewsRow(item)) || row0;
    if (my !== seq) return {ok: true, stale: true};
    onRead?.(item, row);
    return hasMaterial(row) ? {ok: true} : {ok: false, why: unreadReason(status, row.state)};
  }
  // [원문 다시 가져오기](S68-43): 이 글 하나만 서버가 다시 읽게 하고(뉴스 open · 사회운동 reread) 원문 줄을 다시 읽는다. 본문이 생기면 요약·시사점을 새로.
  // S69-02: again — ⋯ 메뉴에서 누름(다 읽은 글도 한 번 더 읽어, 더 긴 전문이면 서버가 바꿈). 까닭 줄 단추는 예전 몸통({id}) 그대로.
  const bodySig = v => (v ? `${v.state}:${(v.blocks || []).length}:${(v.blocks || []).reduce((n, x) => n + (x.text || x.src || '').length, 0)}` : '');
  async function refetchBody(again = false) {
    const c = cur;
    if (!c || c.refetching) return;
    const item = c.item, key = itemKey(item), my = seq, before = bodySig(bodies.get(key));
    // 사회운동 reread는 실패 본문만 다시 읽으므로 앞부분(lead) 글은 까닭 줄 단추도 again으로(서버가 더 긴 전문일 때만 바꿈).
    if (item.type === 'outside' && (bodies.get(key)?.state || 'failed') !== 'failed') again = true;
    c.refetching = true; c.refetchNote = ''; paintBody();
    const path = item.type === 'news' ? 'news-feed?action=open' : 'outside-feed?action=reread';
    let status = '';
    try { status = (await rt().api(`/functions/v1/${path}`, {method: 'POST', body: again ? {id: item.id, again: true} : {id: item.id}, singleFlight: false, timeoutMs: 90000}))?.status || ''; } catch (e) { status = e?.status === 429 ? 'daily_limit' : 'error'; }
    if (my !== seq || cur !== c) return;
    const row = await readBodyRow(item);
    if (my !== seq || cur !== c) return;
    c.refetching = false;
    if (row && row !== LOAD_FAILED) bodies.set(key, viewOf(row, item.type));
    else if (row === null && item.type === 'news') { try { const lg = await readLegacyText(item); if (my === seq && cur === c) bodies.set(key, legacyView(lg)); } catch { /* 그대로 */ } }
    if (my !== seq || cur !== c) return;
    const b = bodies.get(key);
    // 새 본문이 생겼을 때만(실패 → 본문, 앞부분 → 전문, 전문 → 더 긴 전문). 같은 본문이면 바뀐 것이 없다(요약을 다시 만들지 않음, S68-52).
    if (b && b.state !== 'failed' && bodySig(b) !== before) {
      details.delete(key); asking.delete(key); c.detail = null; c.failed = ''; c.unread = '';
      paintBody(); paintAi();
      if (item.type === 'news') { const nr = await readNewsRow(item).catch(() => null); if (nr && my === seq && cur === c) onRead?.(item, nr); }
      if (my === seq && cur === c && shown(c)) void askParts(c); // A29: 칸을 펼쳐 둔 때만 새 본문으로 다시 묻는다
      return;
    }
    // 바뀐 것이 없으면 까닭 한 줄만(단추는 그대로 — S69-02). 서버가 다시 읽고도 못 읽었거나 방금 다시 읽었으면(recent) 원래 사이트 링크를 '원래 사이트에서 열기'로(gaveUp).
    if (status === 'daily_limit' || status === 'error') c.refetchNote = unreadReason(status, '');
    else if (status === 'original_only') c.refetchNote = '원래 사이트에서 보는 글이에요';
    else if ((status === 'same' && b?.state !== 'failed') || (b && b.state === 'ok')) c.refetchNote = '다시 읽어도 더 긴 본문이 없어요';
    else { gaveUp.add(key); c.refetchNote = status === 'recent' ? '조금 전에 다시 읽어 봤어요 · 원래 사이트에서 볼 수 있어요' : '다시 읽어도 사이트가 본문을 주지 않아요'; }
    paintBody();
  }
  // S63-11: 본문은 이미 저장돼 있는데 기사 줄이 아직 '읽기 전'(제목 없음)이면 서버 열기(news-feed open)를 한 번 불러 제목을 채운다.
  // 다 되면 onRead로 줄 주인(목록·상세 머리)이 새 제목을 그린다. 원문 칸·AI 칸은 건드리지 않는다. 같은 기사는 이 화면에서 한 번만.
  async function freshenHead(item) {
    const key = itemKey(item);
    if (freshened.has(key)) return;
    freshened.add(key);
    let row0 = null;
    try { row0 = await readNewsRow(item); } catch { return; }
    if (!titlePending(row0)) return;
    try { await rt().api('/functions/v1/news-feed?action=open', {method: 'POST', body: {id: item.id}, singleFlight: false, timeoutMs: 90000}); } catch { return; }
    let row = null;
    try { row = await readNewsRow(item); } catch { return; }
    if (row) onRead?.(item, row);
  }
  // 요약·시사점 서버 요청: 같은 글에 이미 나간 요청이 있으면 그것을 같이 기다린다(다른 글을 열었다 돌아와도 새로 보내지 않음, S69-01).
  // 답은 화면이 그 글을 떠났어도 이 탭 메모리에 둔다(다시 열면 바로).
  function fetchDetail(item) {
    const key = itemKey(item);
    // 칩을 누르고 저장본 읽기(c.ready)를 기다리는 사이 먼저 나간 요청의 답이 왔으면 그 답을 쓴다 — 다시 묻지 않는다(전에는 요약 요청이 한 번 더 나갔다).
    if (details.has(key)) return Promise.resolve(details.get(key));
    let p = asking.get(key);
    if (!p) {
      p = askDetail(item).then(r => {
        if (!r?.detail) throw new Error('shape');
        if (asking.get(key) === p) details.set(key, r.detail); // 그사이 본문을 다시 가져와 새로 묻는 중이면 옛 답은 넣지 않는다
        return r.detail;
      }).finally(() => { if (asking.get(key) === p) asking.delete(key); });
      asking.set(key, p);
    }
    return p;
  }
  async function makeDetail(item, my) {
    const key = itemKey(item);
    try {
      const d = await fetchDetail(item);
      if (my !== seq) return;
      // 저장본을 이미 그렸고 서버 답도 같은 것이면 다시 그리지 않는다(깜빡임 없음).
      const same = sameDetail(cur.detail, d);
      cur.detail = d; cur.failed = ''; cur.reading = false;
      if (same) return;
    } catch (e) {
      if (my !== seq) return;
      cur.reading = false;
      // S68-44: 손으로 넣은 기사에 본문 글자가 없으면(비움·사진만) 요약을 만들지 않는다 — '만드는 중'에 머물지 않고 '본문 없음' 한 줄.
      // S69: 본문 글자가 짧으면(마침표 하나 등) '본문이 짧아 요약하지 않았어요'(noMaterialLine — 엉뚱한 요약을 보이지 않음).
      // READ-수정늘있음: 본문을 저장하지 않는 지난 기사(trim@1)는 '본문이 없어 요약하지 않아요 · [수정]으로 원문 넣기'(다른 못 읽은 글은 아래 sumHtml 줄 끝에 같은 [수정]).
      if (isNoMaterial(e)) { cur.detail = null; cur.unread = viewNow(key)?.trimmed ? NO_BODY_SUMMARY_TEXT : noMaterialLine(bodies.get(key), unreadReason('', 'pending')); }
      else if (cur.detail) return; // 저장본을 보이는 중: 잠깐의 오류는 저장본 그대로
      else cur.failed = detailError(e);
    }
    paintAi();
  }
  // 열자마자: 내 저장본(요약·시사점이 다 있는 것)을 읽어 둔다(REST — AI 아님). 칩을 누르면 이것을 바로 펼친다(S69-01·A29).
  async function showSaved(item, my) {
    let row = null;
    try { row = await readSavedDetail(item); } catch { return; }
    if (my !== seq || !cur || cur.detail || cur.failed || cur.unread || !savedUsable(row)) return;
    cur.detail = row;
    paintAi();
  }
  // A29: 열 때는 AI를 부르지 않는다 — 원문·저장본(REST)만 읽는다. 칸을 펼친 채 다시 읽는 때(다시 만들기·직접 넣기 저장 등)만 이어서 묻는다.
  function load(item) {
    const my = ++seq, key = itemKey(item), c = cur;
    const have = details.get(key);
    // S69-01: 이 탭에서 이미 받은 답은 바로(칸을 펼쳐 두었으면 그대로 그림 — 다시 묻지 않음).
    if (have) { c.detail = have; paintAi(); }
    Promise.allSettled([readMarks(item), readMemo(item)]).then(([marks, memo]) => {
      if (my !== seq) return;
      if (marks.status === 'fulfilled') cur.marks = marks.value;
      if (memo.status === 'fulfilled') cur.memo = memo.value;
      paintActs();
    });
    const saved = have ? null : showSaved(item, my);
    // 뉴스 기사: 저장 원문 줄이 없는 옛 글은 먼저 읽고(news-feed open — AI 아님), 그래도 재료가 없으면 요약 칸에 까닭 한 줄.
    const needBody = !bodies.has(key);
    const body = needBody ? loadBody(item, my).catch(() => ({})) : null; // 원문 칸 오류가 요약 칸을 '만드는 중'에 묶지 않게
    const pre = item.type === 'news' && !have ? body : null;
    c.ready = Promise.all([saved, pre]).then(([, got]) => {
      if (my !== seq || !got || got.stale) return;
      if (got.pre && !got.pre.ok) { c.unread = got.pre.why; paintAi(); }
    });
    if (shown(c)) void askParts(c);
  }
  // 칩을 펼쳤을 때: 원문·저장본 읽기가 끝난 뒤, 저장본도 이 탭 답도 없을 때만 한 번 묻는다(같은 글 요청은 fetchDetail이 하나로 묶음).
  async function askParts(c) {
    if (c.asking) return;
    c.asking = true;
    try {
      await c.ready;
      if (cur !== c || !shown(c) || c.detail || c.unread) return;
      c.failed = '';
      paintAi();
      await makeDetail(c.item, seq);
    } finally { c.asking = false; }
  }
  // from: 어디서 열었나 — 'saved'면 저장한 글에서 연 글(아래 줄에 [관심 없음] 없음). 같은 글을 다시 열면 새 값으로.
  // INPUT-묻지않고버림(앱 점검 02): [직접 넣기] 칸에 쓰던 것을 둔 채 옆 글을 열거나 뒤로 가면 묻지 않고 사라졌다 —
  // 그 글의 쓰던 칸(값·고른 사진)을 이 탭 메모리에 남겨 두고, 그 글을 다시 열면 칸을 그대로 다시 연다. 저장하거나 [취소]하면 버린다. 기기에 저장하지 않는다.
  const handKept = new Map(); // 글 열쇠 → 쓰던 직접 넣기 칸
  function leaveHand(c) {
    const h = c?.hand, form = h?.open && !h.busy && h.init ? part('[data-nd-hand-form]') : null;
    if (!form || !(h.touched || [...h.pics.values()].some(p => p.file))) { dropPics(h); return; }
    handKept.set(itemKey(c.item), {...h, shown: handValues(form), note: '', up: ''});
    notify('쓰던 글은 남겨 뒀어요. 그 글을 다시 열면 이어서 쓸 수 있어요.', {record: false});
  }
  globalThis.addEventListener?.('kptu:session-changed', () => { for (const h of handKept.values()) dropPics(h); handKept.clear(); });
  function open(item, head, {highlight = null, from = ''} = {}) {
    if (!item || !head) return;
    const same = cur && itemKey(cur.item) === itemKey(item);
    if (!same) { leaveHand(cur); dropField(cur?.edit); }
    // READ-번역기본: 이 탭에서 서버 저장 번역본을 이미 받은 글(translations — 서버 body_ko에서만 채워짐)은 닫았다 다시 열어도 처음부터 번역 보기.
    if (!same) cur = {item, head, detail: null, failed: '', unread: '', reading: false, show: {summary: false, implications: false}, ready: null, asking: false, note: '', marks: null, memo: null, busy: false, tr: {on: translations.has(itemKey(item)) && !edited.has(itemKey(item)) && canTranslate(item, head), busy: false, note: ''}, hand: idleHand(), edit: idleEdit()};
    else cur.head = head;
    if (!same && handKept.has(itemKey(item))) { cur.hand = handKept.get(itemKey(item)); handKept.delete(itemKey(item)); cur.tr.on = false; }
    cur.reveal = highlight;
    cur.revealTr = false;
    cur.from = from;
    paint();
    void loadHighlights().catch(() => {});
    box?.querySelector('.nd-title')?.focus({preventScroll: true});
    if (!same || cur.failed || cur.unread) { cur.failed = ''; cur.unread = ''; if (same) paintAi(); load(item); }
  }
  function close() { seq++; leaveHand(cur); dropField(cur?.edit); cur = null; paint(); }

  // ---------- 누르기 ----------
  // UI-바로반영(이슈 3885): 별표·관심 없음·저장 빼기·삭제는 누르는 즉시 단추(와 목록)를 바꾸고 서버는 뒤에서(quick-act.js — 같은 글은 목록 줄과 한 줄).
  //   서버가 거절하면 되돌리고 공용 알림 '저장하지 못했어요 [다시 시도]'. 목록을 다시 읽는 쪽(onChanged)은 쓰기가 들어간 뒤에 읽는다.
  function toggle(act) {
    if (!cur || cur.busy) return;
    if (act === 'star' && cur.marks?.star) { unsave(); return; }
    const c = cur, item = c.item, on = !(c.marks || {})[act];
    const set = v => { c.marks = {...(c.marks || {}), [act]: v}; c.note = ''; onChanged?.(item, act, v); if (cur === c) paintActs(); };
    quickAct({key: keyOf(item), apply: () => set(on), revert: () => set(!on),
      send: async opt => { await setMark(item, act, on, opt); signal(item, on ? act : 'un' + act); }});
    if (cur === c) box?.querySelector(`[data-nd-act="${act}"]`)?.focus({preventScroll: true});
  }
  // [저장됨 ✓] 누르기 = 저장한 글에서 삭제. 줄 ★·밀기와 같은 dropSaved(알림 5초 [되돌리기] — 원래 저장 시각·폴더로).
  function unsave() {
    const c = cur;
    c.note = '';
    dropSaved(c.item, {changed: (item, kind, on) => {
      if (kind !== 'save') return;
      c.marks = {...(c.marks || {}), star: on};
      onChanged?.(c.item, 'star', on);
      if (cur === c) paintActs();
    }});
    onSignal?.();
    if (cur === c) box?.querySelector('[data-nd-act="star"]')?.focus({preventScroll: true});
  }
  function removeCur() {
    if (!cur || cur.busy) return;
    const c = cur;
    deleteMine(c.item, {changed: (item, kind, on) => onChanged?.(item, 'delete', on)});
    if (cur === c) onClose?.();
  }
  // [번역]: 번역본이 있으면 켜고 끄기만. 없으면 서버 translate(저장본이면 바로 stored) → 줄 읽기 → 블록에 넣기.
  async function toggleTranslate() {
    const c = cur;
    if (!c || c.tr.busy || !canTranslate(c.item, c.head)) return;
    const key = itemKey(c.item);
    if (c.tr.on || translations.has(key)) { c.tr.on = !c.tr.on; c.tr.note = ''; paintBody(); focusTr(); return; }
    c.tr.busy = true; c.tr.note = ''; paintBody();
    let row = null;
    try {
      await rt().api(`/functions/v1/${TRANSLATE_FUNCTION[c.item.type]}?action=translate`, {method: 'POST', body: {id: c.item.id}, singleFlight: false, timeoutMs: 130000});
      row = await readTranslation(c.item);
      const b = bodies.get(key);
      const tv = translatedBlocks(b?.blocks, c.item.type === 'news' ? row?.body : blocksBody(b?.blocks), row?.body_ko);
      if (!tv) throw Object.assign(new Error('NOTHING_TO_TRANSLATE'), {status: 0});
      translations.set(key, tv);
      c.tr.on = true;
    } catch (e) { c.tr.note = translateError(e); }
    c.tr.busy = false;
    // [번역] 뒤 글 머리·목록 줄 제목도 서버가 저장한 한국어 제목으로(머리를 다시 그려도 번역 보기는 그대로).
    if (cur === c && c.tr.on) syncTitle(c.item, row);
    if (cur === c) { paintBody(); focusTr(); }
  }
  // [직접 넣기]·⋯ [수정]: 기사 줄(서버)의 지금 값 + 지금 원문 글자로 입력 칸을 채운다. 번역해서 보던 중이면 원문으로 돌린다.
  // move: [옮기기](S68-39) — 처음 값에서 본문 첫 줄 주소를 원문 주소 칸으로 옮긴 값을 칸에 넣고 바로 같은 저장 길(saveHand)로 보낸다.
  //   서버가 거절하면 칸은 열린 채 까닭 한 줄(옮긴 값 그대로), 첫 줄이 주소가 아니게 됐으면 칸만 연다.
  async function openHand(move = false) {
    const c = cur;
    if (!c || c.hand.open) return;
    if (c.item.type === 'outside') {
      if (move) return;
      c.tr.on = false; c.tr.note = '';
      dropPics(c.hand); c.hand = {...idleHand(), open: true, init: {body: ''}};
      paintBody();
      part('[data-nd-hand-in="body"]')?.focus({preventScroll: true});
      return;
    }
    if (c.item.type !== 'news') return;
    c.tr.on = false; c.tr.note = '';
    dropPics(c.hand); c.hand = {...idleHand(), open: true};
    paintBody();
    let row = null;
    try { row = await readArticleCols(c.item, HAND_ROW_COLS); } catch { row = null; }
    if (cur !== c || !c.hand.open) return;
    const b = bodies.get(itemKey(c.item));
    const blocks = b && b.state !== 'failed' && !b.failedLoad ? b.blocks : [];
    c.hand.init = handInitial(row || {url: c.head.url}, blocks);
    for (const p of c.hand.init.photos || []) c.hand.pics.set(p.n, {src: p.src});
    c.hand.next = (c.hand.init.photos?.length || 0) + 1;
    const moved = move ? movedUrlValues(c.hand.init) : null;
    if (moved) c.hand.shown = moved;
    paintBody();
    if (moved) { const form = part('[data-nd-hand-form]'); if (form) { await saveHand(form); return; } }
    part('[data-nd-hand-in="title"]')?.focus({preventScroll: true});
  }
  function closeHand() {
    if (!cur || !cur.hand.open || cur.hand.busy) return;
    dropPics(cur.hand); cur.hand = idleHand();
    paintBody();
    part('[data-nd-hand]')?.focus({preventScroll: true});
  }
  async function saveHand(form) {
    const c = cur;
    if (!c || !c.hand.open || c.hand.busy || !c.hand.init) return;
    if (c.item.type === 'outside') { await saveHandBody(c, form); return; }
    const values = handValues(form);
    const srcs = () => new Map([...c.hand.pics].filter(([n]) => tokensIn(values.body).includes(n)).map(([n, p]) => [n, p.src || '']));
    let req = handRequest(c.item.id, values, c.hand.init, srcs());
    c.hand.shown = values;
    if (req.error) { c.hand.note = req.error; paintHand(); return; }
    c.hand.busy = true; c.hand.note = ''; paintHand();
    // 본문 칸에 남아 있는 '[사진 n]' 중 아직 안 올린 사진을 한 장씩 서버로(실패하면 멈추고 입력한 글은 그대로).
    const waiting = tokensIn(values.body).filter(n => c.hand.pics.get(n)?.file && !c.hand.pics.get(n).src);
    for (let i = 0; i < waiting.length; i++) {
      const p = c.hand.pics.get(waiting[i]);
      c.hand.up = `사진 올리는 중 ${i + 1}/${waiting.length}`; if (cur === c) paintHand();
      try { p.src = await putPhoto(c.item.id, p.file); }
      catch (e) {
        c.hand.busy = false; c.hand.up = ''; c.hand.note = `${photoToken(waiting[i])} · ${handError(e)}`;
        if (cur === c) paintHand();
        return;
      }
      if (cur !== c || !c.hand.open) return;
    }
    c.hand.up = '';
    if (waiting.length) req = handRequest(c.item.id, values, c.hand.init, srcs());
    if (req.error) { c.hand.busy = false; c.hand.note = req.error; paintHand(); return; }
    try {
      await rt().api('/functions/v1/news-feed?action=hand_fill', {method: 'POST', body: req.body, singleFlight: false, timeoutMs: 30000});
    } catch (e) {
      c.hand.busy = false; c.hand.note = handError(e);
      if (cur === c) paintHand();
      return;
    }
    if (cur !== c) return;
    // 새 값으로 다시: 원문·번역·요약은 이 탭 메모리에서 버리고(서버 요약 저장본은 서버가 지움) 기사 줄을 다시 읽어 줄 주인이 목록·머리를 고친다.
    const key = itemKey(c.item);
    bodies.delete(key); translations.delete(key); details.delete(key);
    dropPics(c.hand); c.hand = idleHand();
    c.detail = null; c.failed = ''; c.unread = '';
    let row = null;
    try { row = await readNewsRow(c.item); } catch { row = null; }
    if (cur !== c) return;
    if (row) onRead?.(c.item, row);
    // S69 READ-제목하나: 이 기사에 이어진 저장한 글 줄의 제목 사본도 같은 제목으로(목록·검색·홈·밑줄 출처가 그 사본을 읽는다). 실패해도 목록을 열 때 다시 맞춘다.
    if (row?.title) void import('./reading-data.js').then(m => m.syncNewsTitle(c.item.id, row.title)).then(n => { if (n) window.KPTUReading?.refresh?.(); }).catch(() => {});
    paint();
    notify('저장했어요', {record: false});
    load(c.item);
  }
  // 사회운동 [본문 붙여 넣기](S68-49): 서버 outside-feed hand_body(글 id·본문 글자만). 저장되면 원문·요약을 새 본문으로 다시 읽는다.
  async function saveHandBody(c, form) {
    const values = handValues(form);
    c.hand.shown = values;
    const req = handBodyRequest(c.item.id, values.body);
    if (req.error) { c.hand.note = req.error; paintHand(); return; }
    c.hand.busy = true; c.hand.note = ''; paintHand();
    try {
      await rt().api('/functions/v1/outside-feed?action=hand_body', {method: 'POST', body: req.body, singleFlight: false, timeoutMs: 30000});
    } catch (e) {
      c.hand.busy = false; c.hand.note = e?.status === 409 ? '이미 원문을 읽은 글이에요' : handError(e);
      if (cur === c) paintHand();
      return;
    }
    if (cur !== c) return;
    const key = itemKey(c.item);
    bodies.delete(key); translations.delete(key); details.delete(key); gaveUp.delete(key);
    c.hand = idleHand(); c.detail = null; c.failed = ''; c.unread = ''; c.refetchNote = '';
    paint();
    notify('저장했어요', {record: false});
    load(c.item);
  }
  // [사진 주소 넣기](S67-05): 작은 글 입력창에 붙여 넣은 사진 주소를 본문 칸 커서 자리에 한 줄로. 그림 파일 끝이 아닌 주소는 이 기기에서 사진으로 열리는지 보고 '#사진'을 붙인다.
  // 사진으로 볼지는 서버가 다시 판정한다(https만·포트 없음·20장까지). 사진은 리퍼러 없이 띄운다(본문 사진과 같음).
  async function addHandPhoto(form) {
    const c = cur;
    const area = form?.querySelector('[data-nd-hand-in="body"]');
    if (!c || !c.hand.open || c.hand.busy || !c.hand.init || !area) return;
    const at = area.selectionStart ?? area.value.length;
    const button = form.querySelector('[data-nd-hand-photo]');
    const asked = await askText(button, {text: '사진 주소', placeholder: 'https://…', ok: '넣기', max: 2100});
    if (cur !== c || !c.hand.open || asked === null) return;
    const text = String(asked).trim();
    if (!text) return;
    const kind = handPhotoKind(text);
    const say = note => { c.hand.shown = handValues(form); c.hand.note = note; paintHand(); };
    if (!kind) { say('https 사진 주소만 넣을 수 있어요'); return; }
    if (kind === 'plain' && !(await opensAsPhoto(text))) { if (cur === c) say('사진으로 열리지 않는 주소예요'); return; }
    if (cur !== c || !c.hand.open) return;
    const next = insertPhotoLine(area.value, at, handPhotoLine(text));
    area.value = next.value;
    area.focus({preventScroll: true});
    area.setSelectionRange(next.caret, next.caret);
    if (c.hand.note) { c.hand.shown = handValues(form); c.hand.note = ''; paintHand(); }
  }
  function opensAsPhoto(src) {
    return new Promise(resolve => {
      const img = new Image();
      const done = ok => { clearTimeout(timer); img.onload = img.onerror = null; resolve(ok); };
      const timer = setTimeout(() => done(false), 8000);
      img.referrerPolicy = 'no-referrer';
      img.onload = () => done(img.naturalWidth > 0);
      img.onerror = () => done(false);
      img.src = src;
    });
  }
  // ---- 내가 올린 사진(S67-06): 붙여넣기·고르기·끌어다 놓기 → '[사진 n]' 줄, 저장 때 서버로 ----
  function addPics(form, files) {
    const c = cur, area = form?.querySelector('[data-nd-hand-in="body"]');
    if (!c || !c.hand.open || c.hand.busy || !c.hand.init || !area || !files.length) return;
    if (c.item.type !== 'news') return; // 사회운동 [본문 붙여 넣기]는 글자만(S68-49) — 사진은 받지 않는다
    const say = note => { c.hand.shown = handValues(form); c.hand.note = note; paintHand(); };
    const bad = files.map(photoFileError).find(Boolean);
    const good = files.filter(f => !photoFileError(f));
    const body = area.value;
    const have = handPhotoCount(body) + tokensIn(body).filter(n => c.hand.pics.has(n)).length;
    if (have + good.length > HAND_PHOTOS_MAX) { say(`사진은 ${HAND_PHOTOS_MAX}장까지`); return; }
    if (!good.length) { say(bad); return; }
    const lines = good.map(file => { const n = c.hand.next++; c.hand.pics.set(n, {file, view: URL.createObjectURL(file), src: ''}); return photoToken(n); });
    const at = area.selectionStart ?? area.value.length;
    const next = insertPhotoLines(area.value, at, lines);
    // 칸을 다시 그리지 않고 글자만 바꾼다(사진과 함께 붙여 넣은 글자는 브라우저가 이어서 커서 자리에 넣는다).
    area.value = next.value;
    area.focus({preventScroll: true});
    area.setSelectionRange(next.caret, next.caret);
    const strip = area.parentElement?.querySelector('[data-nd-hand-pics]');
    if (strip) { strip.outerHTML = picsHtml(area.value); fillOwn(area.parentElement); }
    if (bad || c.hand.note) say(bad || '');
  }
  async function putPhoto(id, file) {
    const r = rt();
    if (typeof r?.session?.ensure === 'function' && !(await r.session.ensure())) throw Object.assign(new Error('UNAUTHORIZED'), {status: 401});
    const token = r?.session?.read?.()?.access_token;
    if (!token || !r?.config?.url) throw Object.assign(new Error('UNAUTHORIZED'), {status: 401});
    const fd = new FormData();
    fd.append('id', id);
    fd.append('file', file, file.name || 'photo');
    let res;
    try { res = await fetch(`${r.config.url}/functions/v1/news-feed?action=hand_photo_put`, {method: 'POST', cache: 'no-store', headers: {apikey: r.config.key, Authorization: 'Bearer ' + token}, body: fd, signal: AbortSignal.timeout(90000)}); }
    catch { throw new Error('NETWORK'); }
    const d = await res.json().catch(() => null);
    if (!res.ok || !d?.ok || typeof d.src !== 'string' || !ownPhotoOf(d.src)) throw Object.assign(new Error(String(d?.error || 'UPLOAD_FAILED')), {status: res.ok ? 502 : res.status});
    return d.src;
  }
  // 내가 올린 사진 받기: 서버 hand_photo(로그인·그 기사 본문에 있는 사진만) → 이 탭 메모리의 그림 주소.
  const ownViews = new Map(); // `${기사 id}:${파일 id}` → Promise<그림 주소>
  function ownView(articleId, fileId) {
    const key = `${articleId}:${fileId}`;
    if (ownViews.has(key)) return ownViews.get(key);
    const flight = (async () => {
      const r = rt();
      if (typeof r?.session?.ensure === 'function' && !(await r.session.ensure())) throw new Error('session');
      const token = r?.session?.read?.()?.access_token;
      if (!token || !r?.config?.url) throw new Error('session');
      const res = await fetch(`${r.config.url}/functions/v1/news-feed?action=hand_photo`, {method: 'POST', cache: 'no-store', headers: {apikey: r.config.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body: JSON.stringify({id: articleId, file: fileId, size: 'large'}), signal: AbortSignal.timeout(45000)});
      if (!res.ok || !/^image\//.test(res.headers.get('content-type') || '')) throw new Error('photo');
      return URL.createObjectURL(await res.blob());
    })();
    ownViews.set(key, flight);
    flight.catch(() => { if (ownViews.get(key) === flight) ownViews.delete(key); });
    return flight;
  }
  // S68-40: 받기가 한 번 실패하면 잠깐 뒤 한 번 더. 그래도 못 받으면 본문 사진 칸은 '사진을 불러오지 못함 [다시]'(감추지 않음).
  // 입력 칸 미리보기 줄(실패 줄 없음)은 예전처럼 그 그림만 감춘다.
  const OWN_RETRY_MS = 1500;
  function fillOwn(root) {
    const c = cur;
    if (!c || c.item.type !== 'news') return;
    for (const img of root.querySelectorAll('img[data-nd-own]')) fillOwnImg(c, img, 1);
  }
  function fillOwnImg(c, img, again) {
    const fig = img.closest('figure'), fail = fig?.querySelector('[data-nd-own-fail]');
    if (fail) fail.hidden = true;
    const failed = () => {
      if (!img.isConnected || cur !== c) return;
      if (again > 0) { setTimeout(() => { if (img.isConnected && cur === c) fillOwnImg(c, img, again - 1); }, OWN_RETRY_MS); return; }
      img.hidden = true;
      if (fail) fail.hidden = false; else if (fig) fig.hidden = true;
    };
    ownView(c.item.id, img.dataset.ndOwn).then(url => {
      if (!img.isConnected) return;
      img.onerror = () => { forgetOwn(c.item.id, img.dataset.ndOwn, url); failed(); };
      img.src = url; img.hidden = false;
    }, failed);
  }
  // 받아 둔 그림 주소가 더는 안 열리면(이 탭에서 풀린 주소 등) 기억을 지워 다음 받기가 서버에서 새로 받게 한다.
  function forgetOwn(articleId, fileId, url) {
    const key = `${articleId}:${fileId}`, flight = ownViews.get(key);
    if (!flight) return;
    flight.then(u => { if (u === url && ownViews.get(key) === flight) { ownViews.delete(key); URL.revokeObjectURL(u); } }, () => {});
  }
  function handValues(form) {
    const val = k => form.querySelector(`[data-nd-hand-in="${k}"]`)?.value ?? '';
    return {title: val('title'), url: val('url'), publisher: val('publisher'), author: val('author'), at: val('at'), body: val('body')};
  }
  // 입력 칸 다시 그리기(사람이 넣은 값 shown 그대로, 알림 줄·누름 막기만 바뀜). 알림이 있으면 저장 단추에 초점을 둔다(화면 읽기 프로그램은 role=status로 읽음).
  function paintHand() {
    paintBody();
    if (cur?.hand.note) part('[data-nd-hand-form] button[type="submit"]')?.focus({preventScroll: true});
  }
  // [복사]: 제목 / 매체·날짜 / 본문 / 주소. 누른 칩이 잠깐 ✓, 위쪽 작은 알림 '복사했어요'.
  async function copyArticle(button = null) {
    if (!cur) return;
    const text = copyArticleText(cur.head, shownBlocks());
    const ok = text ? await copyText(text) : false;
    if (ok && button?.isConnected) flashDone(button);
    notify(ok ? '복사했어요 · 제목·본문·주소' : '복사하지 못했어요. 다시 눌러 주세요.', {error: !ok, record: false});
  }
  // [모두 선택]: 원문 본문 전체를 선택된 상태로(폰은 그 위에 기본 메뉴 복사·공유·검색).
  function selectAll() {
    const prose = cur && part('[data-nd-prose]');
    const sel = window.getSelection?.();
    if (!prose || !sel) return;
    sel.removeAllRanges();
    const range = document.createRange();
    range.selectNodeContents(prose);
    sel.addRange(range);
  }
  // S71-69 SHARE-글공유(2026-12-01 사용자 결정 '⋯ 안에'): 원문 ⋯ [공유] = 제목 + 원래 주소(link-share.js — 폰 공유 창 · PC 복사). 주소가 http·https인 글만.
  const canShare = () => !!(cur && articleShare(cur.head));
  // ---------- 원문 직접 수정(S71-68 ②·READ-수정한창) ----------
  // 편집기(공용 ed-editor.js)를 다 불러와 글을 채운 뒤 한 번에 수정 칸으로 바꾼다(불러오는 동안 원문은 그대로 — 깜박임 없음).
  async function openEdit() {
    const c = cur;
    if (!c || !canEdit()) return;
    c.tr.on = false; c.tr.note = '';
    // READ-수정늘있음: 본문이 없는 글(지난 기사·못 읽은 글)도 같은 칸 — 빈 칸으로 열려 붙여 넣고 [저장](empty).
    const now = viewNow(itemKey(c.item)), blocks = now && now.state !== 'failed' ? now.blocks || [] : [];
    const {value, pics} = blocksToDoc(blocks);
    const e = {...idleEdit(), opening: true, pics, empty: !blocks.some(b => b.t !== 'img')};
    c.edit = e;
    let field = null;
    const host = document.createElement('div');
    host.className = 'nd-edit-doc';
    try {
      const {createDocEditor} = await import('./ed-editor.js');
      if (cur !== c || c.edit !== e) return;
      field = await createDocEditor({host, value, label: '원문 전체', tools: false, pictures: {url: async src => pics.get(src)?.src || null}});
    } catch {
      if (cur === c && c.edit === e) { c.edit = idleEdit(); notify('수정 칸을 열지 못했어요 · 잠시 뒤 다시', {error: true, record: false}); }
      return;
    }
    if (cur !== c || c.edit !== e) { dropField({field}); return; }
    Object.assign(e, {opening: false, open: true, field, host});
    paintBody();
    field.focus();
  }
  function closeEdit() {
    if (!cur || !cur.edit.open || cur.edit.busy) return;
    dropField(cur.edit);
    cur.edit = idleEdit();
    paintBody();
    part('[data-nd-ob-more]')?.focus({preventScroll: true});
  }
  const lockField = (e, on) => { try { e.field?.view?.setProps({editable: () => !on}); } catch { /* 칸이 없으면 그대로 */ } };
  async function saveEdit(form) {
    const c = cur, e = c?.edit;
    if (!c || !e.open || e.busy) return;
    const key = itemKey(c.item), now = viewNow(key), before = now && now.state !== 'failed' ? now.blocks || [] : [];
    const res = editBlocks(docToBlocks(e.field.getValue(), e.pics));
    if (res.error) { e.note = e.empty && !before.length ? '본문을 붙여 넣어 주세요' : res.error; paintBody(); return; }
    if (sameBlocks(before, res.blocks)) { closeEdit(); return; }
    const lost = lostMarks(before, res.blocks, marksOf(c.item.type, c.item.id));
    if (lost.length && !(await askConfirm(form?.querySelector('button[type="submit"]') || form, {text: lostNote(lost.length), ok: '저장', danger: true}))) return;
    if (cur !== c || c.edit !== e) return;
    e.busy = true; e.note = ''; lockField(e, true); paintBody();
    try {
      const row = await saveEditRow(c.item, res.blocks);
      const v = editView(row);
      if (!v) throw Object.assign(new Error('shape'), {status: 0});
      edited.set(key, v);
    } catch (err) {
      e.busy = false; e.note = saveFailNote(err); lockField(e, false);
      if (cur === c && c.edit === e) paintBody();
      return;
    }
    const failed = lost.length ? await dropMarks(lost) : 0;
    dropField(e);
    if (c.edit === e) c.edit = idleEdit();
    if (cur !== c) return;
    paintBody();
    // READ-수정늘있음: 공용 원문이 요약 재료가 못 되던 글(본문 없음·못 읽음·짧음)은 저장한 본문으로 요약·시사점을 다시 묻는다(서버가 내 직접 수정본을 재료로).
    if (editFeedsSummary(bodies.get(key))) { details.delete(key); asking.delete(key); c.detail = null; c.failed = ''; c.unread = ''; paintAi(); if (shown(c)) void askParts(c); }
    notify(failed ? `저장했어요 · 밑줄 ${failed}개는 삭제하지 못했어요` : lost.length ? `저장했어요 · 밑줄 ${lost.length}개 함께 삭제` : '저장했어요', {error: !!failed, record: false});
    part('[data-nd-ob-more]')?.focus({preventScroll: true});
  }
  // ⋯ [원문 다시 가져오기]: 직접 수정한 글이면 한 줄 확인 뒤 직접 수정본을 지우고(처음 가져온 원문) 다시 가져오기.
  async function refetchMenu() {
    const c = cur;
    if (!c) return;
    const key = itemKey(c.item);
    if (edited.has(key)) {
      const ok = await askConfirm(part('[data-nd-ob-more]') || box, {text: '직접 수정한 내용이 처음 가져온 원문으로 바뀌어요', ok: '원문 다시 가져오기', danger: true});
      if (!ok || cur !== c) return;
      try { await dropEdit(c.item); } catch (e) { notify(saveFailNote(e), {error: true, record: false}); return; }
      edited.delete(key);
      if (cur !== c) return;
      paintBody();
    }
    await refetchBody(true);
  }
  // S69-02: ⋯ [원문 다시 가져오기] — 원문 칸이 그려진 글(불러오기 실패·손 본문·다시 읽는 중이 아닌 것). 뉴스·사회운동 모두.
  // S71-68 ②: 직접 수정한 글도 늘(누르면 직접 수정본을 지우고 처음 가져온 원문으로 — 한 줄 확인).
  const canMenuRefetch = () => { const k = cur && itemKey(cur.item), b = cur && bodies.get(k); return !isRoomKey(cur?.head?.sourceKey) && (cur?.item.type === 'news' || cur?.item.type === 'outside') && !cur.refetching && !cur.hand?.open && !cur.edit?.open && (edited.has(k) || (!!b && !b.failedLoad && !b.hand && canRefetchMenu(b))); };
  // ⋯ [수정](S71-68 ②·READ-수정늘있음 2026-11-28): 원문 칸이 있는 모든 글(뉴스·사회운동) — 본문이 있으면 고치기, 본문이 없거나 못 읽은 글(지난 기사 등)은
  // 빈 칸으로 열려 붙여 넣고 저장. 원문 칸을 아직 못 불러온 때(기다림·불러오기 실패)·번역 중·다른 칸을 연 중에는 없음.
  const canEdit = () => { const b = cur && viewNow(itemKey(cur.item)); return (cur?.item.type === 'news' || cur?.item.type === 'outside') && !!b && !b.failedLoad && !cur.tr.busy && !cur.hand.open && !cur.edit.open && !cur.edit.opening && !cur.refetching; };
  async function shareArticle() {
    if (!canShare()) return;
    await shareArticleLink(cur.head);
  }
  // S73-138(2026-12-01 사용자 결정 "저장도 저기 넣어줘 ... 안에"): 원문 ⋯ 안 [저장] — 아래 줄 저장 칩과 같은 일(같은 toggle·unsave, 서버 저장).
  // 이미 저장한 글이면 그 자리에 [삭제](ui-words.md '저장' 행: 해제 단추는 삭제, 이름표 '저장한 글에서 삭제'). 차례는 줄 ⋯와 같이 [저장] 다음 [공유].
  const saveMenuHtml = () => (cur?.marks?.star
    ? `<button type="button" class="row-act" data-nd-menu="save" aria-label="${RELEASE_ARIA}" title="${RELEASE_ARIA}">${RELEASE_LABEL}</button>`
    : `<button type="button" class="row-act" data-nd-menu="save">${SAVE_LABEL}</button>`);
  function saveFromMenu() { if (cur && !cur.busy) void toggle('star'); }
  // V93-MD6(2026-12-09 사용자 요청 "글을 읽다가 그 위에 메뉴에서 그 점점점 누르면은 매체 삭제가 나오고"): 원문 ⋯ 맨 끝 [매체 삭제](글자만 경고색).
  // 그 글의 매체가 켠 매체일 때만(mediaOf — 부른 화면이 매체 표로 판단, 손으로 넣은 글·이미 끈 매체는 없음). 메뉴를 열 때 한 번 그린다.
  // 누르면 부른 화면의 매체 삭제 한 곳(onRemoveMedia — [매체 ▾] 창 [매체 삭제]와 같은 확인·서버 끔·[되돌리기]). 보던 글은 닫지 않는다.
  const canRemoveMedia = () => !!(cur && typeof onRemoveMedia === 'function' && mediaOf(cur.item, cur.head));
  const mediaMenuHtml = () => (canRemoveMedia() ? `<button type="button" class="row-act is-danger" data-nd-menu="media-remove">${MEDIA_REMOVE_LABEL}</button>` : '');
  const obMenu = createAnchoredMenu({id: 'ndObMenu', className: 'topline-add-menu os-menu nd-ob-menu', label: '원문 메뉴', historyKey: 'kptuNowDetailMenu', key: () => (cur ? itemKey(cur.item) : ''),
    canOpen: () => !!cur,
    render: () => `${part('[data-nd-prose]') ? '<button type="button" class="row-act" data-nd-menu="select">모두 선택</button>' : ''}<button type="button" class="row-act" data-nd-menu="copy">복사</button>${saveMenuHtml()}${canShare() ? `<button type="button" class="row-act" data-nd-menu="share">${SHARE_LABEL}</button>` : ''}${canMenuRefetch() ? '<button type="button" class="row-act" data-nd-menu="refetch">원문 다시 가져오기</button>' : ''}${canEdit() ? '<button type="button" class="row-act" data-nd-menu="edit">수정</button>' : ''}${mediaMenuHtml()}`,
    onAction: (button, active) => {
      if (!cur || active.id !== itemKey(cur.item)) return;
      const a = button.dataset.ndMenu;
      if (a === 'select') selectAll(); else if (a === 'copy') void copyArticle(part('[data-nd-copy]')); else if (a === 'save') saveFromMenu(); else if (a === 'share') void shareArticle(); else if (a === 'edit') openEdit(); else if (a === 'refetch') void refetchMenu(); else if (a === 'media-remove' && canRemoveMedia()) onRemoveMedia(cur.item, cur.head, part('[data-nd-ob-more]') || box);
    }});
  ndMenus = [obMenu];
  // 고른 글 줄(text-select-bar.js): 이 상세의 원문 칸([data-nd-prose])에서 고른 글만. 출처 = 지금 연 글.
  // HLS1: 요약·시사점 칸([data-nd-hl-part])도 글 칸 — 출처에 칸(part)을 더한다(본문은 칸 없음).
  const sourceNow = zoneEl => (cur ? {type: cur.item.type, id: cur.item.id, title: cur.head.title, media: cur.head.meta?.[0] || '', date: cur.head.at || null, url: cur.head.url || '', ...(zoneEl?.dataset?.ndHlPart ? {part: zoneEl.dataset.ndHlPart} : {})} : null);
  bindSelectZone(box, {zone: '[data-nd-prose], [data-nd-hl-part]', source: sourceNow, onNote: noteFromSelection, marks: markActions}); // S70-80: 형광펜 켬, V89-HL2: [밑줄 저장] 없앰·[메모]
  bindMarks(box);
  onHighlights(() => marksNow());
  const focusTr = () => box?.querySelector('[data-nd-translate]')?.focus({preventScroll: true});
  box?.addEventListener('click', event => {
    const a = event.target.closest('a[data-nd-link]');
    if (a && cur) { signal(cur.item, 'open'); return; }
    const b = event.target.closest('button');
    if (!b || !box.contains(b) || !cur) return;
    if (b.matches('[data-nd-close]')) { onClose?.(); return; }
    if (b.matches('[data-nd-translate]')) { toggleTranslate(); return; }
    if (b.matches('[data-nd-copy]')) { void copyArticle(b); return; }
    if (b.matches('[data-nd-ob-more]')) { obMenu.open(b); return; }
    if (b.matches('[data-nd-hand]')) { void openHand(); return; }
    if (b.matches('[data-nd-move-url-go]')) { void openHand(true); return; }
    if (b.matches('[data-nd-hand-cancel]')) { closeHand(); return; }
    if (b.matches('[data-nd-edit-cancel]')) { closeEdit(); return; }
    if (b.matches('[data-nd-sum-edit]')) { void openEdit(); return; }
    if (b.matches('[data-nd-edit-info]')) { if (!cur.edit.busy) { dropField(cur.edit); cur.edit = idleEdit(); void openHand(); } return; }
    if (b.matches('[data-nd-hand-pick]')) { b.closest('[data-nd-hand-form]')?.querySelector('[data-nd-hand-file]')?.click(); return; }
    if (b.matches('[data-nd-hand-photo]')) { void addHandPhoto(b.closest('[data-nd-hand-form]')); return; }
    if (b.matches('[data-nd-own-retry]')) { const img = b.closest('figure')?.querySelector('img[data-nd-own]'); if (img) fillOwnImg(cur, img, 0); return; }
    if (b.matches('[data-nd-refetch]')) { void refetchBody(); return; }
    if (b.matches('[data-nd-refetch-hand]')) { void refetchBody(true); return; }
    if (b.matches('[data-nd-body-retry]')) { bodies.delete(itemKey(cur.item)); paintBody(); loadBody(cur.item, seq); return; }
    if (b.matches('[data-nd-retry]')) { cur.failed = ''; cur.unread = ''; if (!shown(cur)) cur.show.summary = true; paintAi(); load(cur.item); return; }
    // A29: [요약]·[시사점] — 누른 칸만 펼치고 접는다. 처음 펼칠 때 저장본·이 탭 답이 없으면 그때 한 번 묻는다.
    if (b.matches('[data-nd-part]')) { const p = b.dataset.ndPart; cur.show[p] = !cur.show[p]; paintAi(); part(`[data-nd-part="${p}"]`)?.focus({preventScroll: true}); if (cur.show[p]) void askParts(cur); return; }
    if (b.matches('[data-nd-oldmemo-open]')) { if (cur?.memo?.id) void openNote(cur.memo.id); return; }
    if (b.matches('[data-nd-delete]')) { removeCur(); return; }
    if (b.matches('[data-nd-act]')) { toggle(b.dataset.ndAct); return; }
    if (b.matches('[data-nd-related]')) { const r = detailView(cur.detail).related[Number(b.dataset.ndRelated)]; if (r) onRelated?.(r); }
  });
  // A29: 모아 보기에서 연 메모가 요약·시사점 칸 메모인데 그 칸이 접혀 있으면(공용 칠하기가 알림) 그 칸을 펼친다(저장본·이 탭 답이 있으면 AI를 부르지 않음).
  box?.addEventListener('kptu:hl-part-needed', event => {
    const p = event.detail?.part, c = cur;
    if (!c || c.unread || (p !== 'summary' && p !== 'implications') || c.show[p]) return;
    c.show[p] = true; paintAi(); void askParts(c);
  });
  // 사진이 안 뜨면(사이트가 막음·사라짐) 그 자리에 '사진 ↗' 링크만.
  box?.addEventListener('error', event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.matches('[data-nd-img]')) return;
    img.hidden = true;
    const link = img.parentElement?.querySelector('[data-nd-img-link]');
    if (link) link.hidden = false;
  }, true);
  // 본문 칸: 복사한 사진 붙여넣기(글자와 함께면 글자도 그대로), 끌어다 놓기, [사진]으로 고른 파일, 고칠 때마다 미리보기 줄 맞추기.
  box?.addEventListener('paste', event => {
    const area = event.target;
    if (!(area instanceof HTMLTextAreaElement) || !area.matches('[data-nd-hand-in="body"]') || !cur?.hand.open || cur.hand.busy) return;
    const files = clipboardFiles(event.clipboardData);
    if (!files.length) return;
    if (!(event.clipboardData?.getData?.('text/plain') || '')) event.preventDefault();
    addPics(area.closest('[data-nd-hand-form]'), files);
  });
  box?.addEventListener('dragover', event => {
    if (event.target instanceof HTMLTextAreaElement && event.target.matches('[data-nd-hand-in="body"]') && [...(event.dataTransfer?.types || [])].includes('Files')) event.preventDefault();
  });
  box?.addEventListener('drop', event => {
    const area = event.target;
    if (!(area instanceof HTMLTextAreaElement) || !area.matches('[data-nd-hand-in="body"]')) return;
    const files = [...(event.dataTransfer?.files || [])];
    if (!files.length) return;
    event.preventDefault();
    addPics(area.closest('[data-nd-hand-form]'), files);
  });
  box?.addEventListener('change', event => {
    const input = event.target;
    if (!(input instanceof HTMLInputElement) || !input.matches('[data-nd-hand-file]')) return;
    const files = [...(input.files || [])];
    input.value = '';
    addPics(input.closest('[data-nd-hand-form]'), files);
  });
  box?.addEventListener('input', event => {
    if (cur?.hand.open && event.target.closest?.('[data-nd-hand-form]')) cur.hand.touched = true; // 쓰기 시작함(떠날 때 남길지 가린다)
    const area = event.target;
    if (!(area instanceof HTMLTextAreaElement) || !area.matches('[data-nd-hand-in="body"]') || !cur?.hand.pics.size) return;
    const on = new Set(tokensIn(area.value)), strip = area.parentElement?.querySelector('[data-nd-hand-pics]');
    for (const fig of strip?.querySelectorAll('[data-nd-hand-pic]') || []) fig.hidden = !on.has(Number(fig.dataset.ndHandPic));
    if (strip) strip.hidden = !on.size;
  });
  box?.addEventListener('submit', event => {
    if (event.target.matches('[data-nd-hand-form]')) { event.preventDefault(); void saveHand(event.target); }
    if (event.target.matches('[data-nd-edit-form]')) { event.preventDefault(); void saveEdit(event.target); }
  });
  // 서버 기억 값이 늦게 오면(첫 로딩) 그 값으로.
  paint();
  // S69 저장한 글 ⋯ [수정](사용자 11/24 "목록에서 ... 안에 수정 버튼도"): 지금 연 뉴스 기사의 ⋯ [수정] 창을 바로 연다(같은 openHand — 새 창 없음).
  // 본문을 아직 못 읽었으면 저장 원문 줄을 먼저 읽어(사진·글 그대로 칸에 채우게) 연다. 뉴스 기사가 아니면 false.
  async function edit() {
    const c = cur;
    if (!c || c.item.type !== 'news') return false;
    const key = itemKey(c.item);
    if (!bodies.has(key)) {
      const row = await readBodyRow(c.item).catch(() => LOAD_FAILED);
      if (cur !== c) return false;
      if (row && row !== LOAD_FAILED && !bodies.has(key)) bodies.set(key, viewOf(row, c.item.type));
    }
    await openHand();
    return cur === c && !!c.hand.open;
  }
  // V91-HL5 줄 [메모](아이콘·줄 메뉴): 지금 연 글의 메모 쓰기 칸으로 간다(새 창 없음 — 글 보기 아래 기존 메모 칸 memo-thread.js). 칸은 글을 그린 뒤 붙으므로 잠깐(최대 3초) 기다린다.
  async function memo() {
    const c = cur;
    if (!c) return false;
    for (let i = 0; i < 60 && cur === c; i++) {
      const ta = box?.querySelector('[data-nd-memos] [data-cm-text]');
      if (ta) { ta.classList.add('memo-th-open'); ta.scrollIntoView({block: 'center'}); ta.focus({preventScroll: true}); return true; }
      await new Promise(r => setTimeout(r, 50));
    }
    return false;
  }
  return {open, close, paint, edit, memo, setHead: head => { if (cur && head) { cur.head = head; paint(); } }, head: () => (cur ? cur.head : null), current: () => (cur ? cur.item : null), reset: () => { details.clear(); bodies.clear(); translations.clear(); edited.clear(); freshened.clear(); for (const f of ownViews.values()) f.then(u => URL.revokeObjectURL(u), () => {}); ownViews.clear(); close(); }};
}
