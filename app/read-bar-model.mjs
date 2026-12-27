// RTB2(2026-12-10 사용자 결정, 요청 이슈 3992 "D안 + 고르기는 C안처럼 제목에서") → MENU125b(2026-12-17 03:27 사용자 결정, 안 A): [노트] 칸 안 6칸 막대·머리 제목 고르기의 순수 계산.
// DOM·네트워크 없음(node --test로 시험). 그리기는 read-bar.js(아래 막대·고르기 창)와 read-title.js(머리 제목 단추)가 이 결과대로만 한다.
// - 아래 막대 한 줄(폰 틀): [노트 · 보드 · 달력 · 밑줄·메모 · 읽을 거리 · 저장한 글]. 앞 넷은 노트 화면(basket)의 보기, 뒤 둘은 읽기 화면. 칸 목록·눌린 칸은 메뉴 표 [노트] 줄(menu-model.mjs navRowsOf·navRowAt) 한 곳.
// - '노트' 칸 안에서 [폴더 · 목록 · 태그] 보기를 고른다(노트 화면 머리의 전환 — basket-notes.js). '밑줄·메모' 칸 안에서 [밑줄 | 메모]와 출처 칩(노트·읽을 거리·저장한 글)으로 거른다.
// - '읽을 거리' 안에서 [전체 · 추천 · 아스날 · 돌아보기]를 고른다: 머리 제목 '읽기' 옆 작은 '추천 ▾'를 누르면 바로 고르기 창(RLB1).
// - '읽을 거리'를 누르면 늘 추천이 먼저다(READ-추천기본, 2026-12-26 사용자 결정 — 메뉴 표 줄의 first 한 곳). 뒤로가기는 보던 칸, 주소는 그 칸.
// - 라우터 화면 이름·주소(?view=outside|recs|reading|arsenal|review, ?view=basket&pane=note&nv=board|calendar|highlight|comment|…)는 그대로라 옛 주소·뒤로가기가 새 자리로 열린다.
import {subsOf, navRowsOf, navRowAt} from './menu-model.mjs';

// 읽을 거리 안 고르기(라우터 화면 이름 → 보이는 이름). 전체 = 읽을 거리 화면(outside).
const PICK_LABEL = Object.freeze({outside: '전체', recs: '추천', arsenal: '아스날', review: '돌아보기'});
export const FEED_VIEWS = Object.freeze(Object.keys(PICK_LABEL));
export const READ_VIEWS = Object.freeze([...FEED_VIEWS, 'reading']);
export const isReadView = view => READ_VIEWS.includes(view);
export const isFeedView = view => FEED_VIEWS.includes(view);
/** 아래 막대가 서는 화면: 읽기 화면 셋 + 노트 화면(basket — 노트 쪽일 때만, 호출하는 쪽이 정한다). */
export const isBarView = view => view === 'basket' || isReadView(view);

// 노트 화면 보기(nv) → 막대 칸 안 묶음. 노트 칸 = 폴더·목록·태그(+주소에 없음), 그 밖은 자기 칸.
export const NOTE_PLAIN = Object.freeze(['folder', 'list', 'tag']);
export const NOTE_VIEWS = Object.freeze([...NOTE_PLAIN, 'board', 'calendar', 'highlight', 'comment']);
export const MARK_KINDS = Object.freeze(['highlight', 'comment']);
export const keepNoteView = v => (NOTE_VIEWS.includes(v) ? v : '');
/** 노트 보기 → 메뉴 표 줄의 보기 이름(tab): board·calendar·marks, 노트 칸은 ''. */
export const tabOfNoteView = v => (v === 'board' || v === 'calendar' ? v : MARK_KINDS.includes(v) ? 'marks' : '');
/** 이 사람이 고를 수 있는 읽을 거리 칸(서버 기능 목록으로 빼기 — 메뉴 표 subsOf 한 곳). features null = 모름(빼지 않음). */
export const feedPicks = (features = null) => subsOf('note', features).filter(s => isFeedView(s.view)).map(s => ({view: s.view, label: PICK_LABEL[s.view]}));

/** 아래 막대 칸 = 메뉴 표 [노트] 줄 목록. 읽을 거리 칸은 고를 칸이 하나라도 있을 때만(운영자 기능이 없는 사람은 읽을 거리 칸이 없다). */
export const barItems = (features = null) => navRowsOf('note', features).map(r => ({id: r.id, label: r.label}));

/** 지금 화면(view)·노트 보기(noteView, 노트 화면일 때) → 아래 막대에서 눌려 있는 칸. 막대 화면이 아니면 null. */
export const barOf = (view, noteView = '') => (isBarView(view) ? navRowAt('note', view, view === 'basket' ? tabOfNoteView(noteView) : '') : null);

/** 아래 막대 칸 → 갈 곳 {view, noteView}. feed = 메뉴 표 '읽을 거리' 줄이 여는 화면(추천, 이 사람에게 없으면 첫 칸).
 *  note = 마지막으로 본 노트 보기(폴더·목록·태그 — 없으면 ''), marks = 마지막으로 본 밑줄·메모 보기(없으면 밑줄). */
export function targetOf(id, {lastNote = '', lastMark = '', features = null} = {}) {
  if (id === 'feed') {
    const hit = navRowsOf('note', features).find(r => r.id === 'feed');
    return hit ? {view: hit.view, noteView: ''} : null;
  }
  if (id === 'saved') return {view: 'reading', noteView: ''};
  if (id === 'note') return {view: 'basket', noteView: NOTE_PLAIN.includes(lastNote) ? lastNote : ''};
  if (id === 'board' || id === 'calendar') return {view: 'basket', noteView: id};
  if (id === 'marks') return {view: 'basket', noteView: MARK_KINDS.includes(lastMark) ? lastMark : 'highlight'};
  return null;
}

/** 머리 제목. RLB1(2026-12-10 사용자 결정, 요청 4014 "머리 제목은 네 화면 모두 '읽기' 고정, 읽을 거리 화면만 옆에 작은 '전체 ▾'"):
 *  글자는 늘 '읽기'(text), 읽을 거리 칸(전체·추천·아스날·돌아보기)에서만 옆 작은 고르기 단추(pick = 고른 이름). 저장한 글은 pick 없음(막대가 그 칸을 보인다). */
export function titleOf(view) {
  if (isFeedView(view)) return {text: '읽기', pick: PICK_LABEL[view]};
  if (view !== 'reading') return null;
  return {text: '읽기', pick: ''};
}
