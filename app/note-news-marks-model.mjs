// NOTE-News밑줄보관보기(사용자 11/15 '가'·'추천대로', 시안 docs/design/mockups/note-news-marks.html): 노트 'News에서' 두 줄의 순수 계산.
// 화면·저장소·네트워크 없음(node --test로 시험). 자료는 News와 같은 서버 자료 그대로(밑줄 = app_news_highlights, 보관 = now-saved.js readSavedRows) —
// 여기서는 거르기·세기·줄 값만 만든다. 복사본·기기 저장 없음.
import {hlHit, shortDay} from './text-highlights-model.mjs';
import {titleHit} from './now-model.mjs';
import {entriesOf, lineOf, isNoteRow} from './reading-model.mjs';

// S69-04 MARK-밑줄한목록(사용자 11/24): 내가 그은 밑줄을 보이는 한 규칙.
// 노트 › 밑줄(note-news-marks.js)과 저장한 글 [밑줄] 탭(reading.js)이 같은 원본(text-highlights.js가 들고 있는 app_news_highlights 목록)을
// 이 함수 하나로 걸러 같은 목록·같은 개수를 보인다(복사본 없음). raw가 아직 없으면 null.
// - 잠근 노트 폴더에 든 노트의 밑줄은 뺀다(noteHidden(노트 id)).
// - News 기능 키가 없다는 답이면(newsOn false) 노트·저장한 글·브리핑 밑줄만(News·텔레그램 밑줄은 누르면 News로 가므로). 모르면 다 보인다.
export const marksNewsOn = features => !Array.isArray(features) || features.includes('outside');
export function visibleMarks(raw, {newsOn = true, noteHidden = () => false} = {}) {
  if (!Array.isArray(raw)) return null;
  const all = raw.filter(h => !(h?.source_type === 'note' && noteHidden(h.source_id)));
  return newsOn ? all : all.filter(h => h?.source_type === 'note' || h?.source_type === 'reading' || h?.source_type === 'brief');
}

// 노트 목록 자리 값(at): 폴더 id·'out'(폴더 없음)·'recent'와 겹치지 않는 이름.
export const NEWS_HL = 'news-hl';
export const NEWS_SAVED = 'news-saved';
export const isNewsAt = v => v === NEWS_HL || v === NEWS_SAVED;
// NOTE-News에서글자빼기(11/15 20:42 사용자): 폴더 목록과 두 줄 사이는 글자 없는 얇은 줄만(밑줄이 노트·텔레그램에서도 오므로 'News에서' 이름표를 뺐다).
export const NEWS_NAMES = Object.freeze({[NEWS_HL]: '밑줄', [NEWS_SAVED]: '저장한 글'});

// SVN1(요청 이슈 3985, 2026-12-10 사용자 "인터넷에서 공유하기 해서 앱으로 저장한 글… 노트 저장한글 폴더에서 안보이는 문제. 보이길 원함"):
// 노트 '저장한 글' 칸은 읽기 › [저장한 글] 목록과 같은 표(app_reading_items) 같은 읽기(reading-data.js listItems)의 같은 줄을 보인다.
// 옛 칸은 그 표에서 News 글(언론 기사·사회운동 글)을 가리키는 줄만 따로 읽어(now-saved.js readSavedRows) 폰 공유하기·주소 직접 넣기로
// 저장한 줄(원래 글 연결 칸이 빈 줄)이 빠졌고, 날짜는 글 날짜·출처는 매체 이름이라 저장한 글 목록(저장한 날·사이트)과 달랐다.
// 이제 줄 = reading-model.mjs entriesOf(저장한 날 새 것이 위), 줄 값 = lineOf(제목·사이트·저장한 날) — 두 목록이 한 규칙이라 개수·차례·날짜·출처가 같다.
// 거르기: 전체 | 뉴스 | 사회운동 글 | 직접 넣은 글(원래 글 연결이 없는 줄 — 공유하기·주소 넣기).
export const SAVED_KINDS = Object.freeze([
  {id: 'all', label: '전체'},
  {id: 'news', label: '뉴스'},
  {id: 'outside', label: '사회운동 글'},
  {id: 'direct', label: '직접 넣은 글'},
]);
export const keepSavedKind = v => (SAVED_KINDS.some(k => k.id === v) ? v : 'all');
export const savedEntries = rows => entriesOf(rows);
export const savedKind = e => e?.link?.type || 'direct';
export const filterSavedKind = (entries, kind) => {
  const k = keepSavedKind(kind);
  return (entries || []).filter(e => k === 'all' || savedKind(e) === k);
};

// 저장한 글 줄 값(읽기 › 저장한 글 줄과 같은 lineOf): 제목 · 사이트 · 저장한 날(MM/DD) · 책갈피(저장 표시).
// key: News 글을 가리키는 줄은 'news:<기사 id>'·'outside:<글 id>'(줄 메뉴·밀기 = News와 같은 저장 빼기), 그 밖은 'reading:<줄 id>'.
export function savedLine(e) {
  const l = lineOf(e?.row), link = e?.link || null;
  return {key: link ? `${link.type}:${link.id}` : `reading:${e?.key}`, id: e?.key, link, title: l.title, media: l.site || '', day: l.day, star: true};
}

// 직접 쓴 글 줄(노트 한 장을 가리키는 줄)이면 그 노트 번호, 아니면 ''.
export const writtenNoteOf = e => (isNoteRow(e?.row) ? e.row.note_id : '');
// 노트 화면이 이미 아는 노트 글자로 줄을 맞춘다(방금 고친 제목이 바로 보이게). noteOf(id): {title, raw_text?} | undefined(모름). hidden(id): 잠근 폴더에 든 노트 — 제목 대신 '잠김', 찾기에서 뺀다.
export const HIDDEN_TITLE = '잠김';
export function liveSaved(entries, {noteOf = () => undefined, hidden = () => false} = {}) {
  return (entries || []).map(e => {
    const id = writtenNoteOf(e); if (!id) return e;
    if (hidden(id)) return {...e, hidden: true, row: {...e.row, note: {title: HIDDEN_TITLE, raw_text: ''}}};
    const now = noteOf(id); if (!now) return e;
    return {...e, row: {...e.row, note: {title: now.title, raw_text: now.raw_text ?? e.row.note?.raw_text ?? ''}}};
  });
}

// 노트 검색 칸 글자로 찾기: 밑줄은 고른 글·메모·기사 제목·매체(News [밑줄] 탭과 같은 hlHit), 저장한 글은 제목·사이트(저장한 글 찾기와 같은 두 칸).
// query는 노트 검색과 같은 글자(소문자로 바꾼 값이어도 그대로 맞는다).
export function newsSearch({highlights, saved, query} = {}) {
  const q = String(query ?? '').trim();
  if (!q) return {highlights: [], saved: []};
  return {
    highlights: (highlights || []).filter(h => hlHit(h, q)),
    saved: (saved || []).filter(e => { if (e?.hidden) return false; const l = savedLine(e); return titleHit([l.title, l.media], q); }),
  };
}

// 찾은 것 머리 글: '노트 2 · 밑줄 2 · 보관 1'.
export const searchHead = (notes, hl, sv) => `노트 ${notes} · 밑줄 ${hl} · 저장한 글 ${sv}`;

// NOTE-밑줄탭(2026-11-30 사용자 "밑줄도 메모처럼 따로 탭을 만들어 주는 게 어때요?"): 노트 [밑줄] 보기 위 출처 칩 — [메모] 보기와 같은 꼴.
// 묶음 = 줄 앞 출처 꼬리표(sourceTag)와 같은 이름. 전체 + 밑줄이 있는 묶음만(정한 차례), 칩마다 개수(전체 = 모두).
export const HL_GROUPS = Object.freeze([
  Object.freeze({key: '', label: '전체'}),
  Object.freeze({key: 'note', label: '노트'}),
  Object.freeze({key: 'feed', label: '읽을 거리'}),
  Object.freeze({key: 'reading', label: '저장한 글'}),
  Object.freeze({key: 'brief', label: '자료 요약'}),
  Object.freeze({key: 'telegram', label: '텔레그램'}),
]);
// 밑줄 하나의 묶음: 노트·저장한 글·브리핑·텔레그램은 그 종류, 그 밖(News 기사·성명)은 '읽을 거리'(꼬리표 sourceTag와 같은 나눔).
export const hlGroup = h => (['note', 'reading', 'brief', 'telegram'].includes(h?.source_type) ? h.source_type : 'feed');
export function hlGroupsPresent(list) {
  const all = list || [], n = new Map();
  for (const g of all.map(hlGroup)) n.set(g, (n.get(g) || 0) + 1);
  return HL_GROUPS.filter(g => !g.key || n.has(g.key)).map(g => ({...g, count: g.key ? n.get(g.key) : all.length}));
}
export const keepHlGroup = (key, list) => (hlGroupsPresent(list).some(g => g.key === key) ? key : '');
// [밑줄] 보기 줄: 묶음(''=전체)·찾는 말(밑줄 글·메모·제목·매체 — News [밑줄]과 같은 hlHit)로 거른다. 차례는 원본 그대로(새 것이 위).
export const hlRowsOf = (list, {group = '', query = ''} = {}) => (list || []).filter(h => (!group || hlGroup(h) === group) && hlHit(h, query));
