// LINK-서로연결 1-나(요청 #4325, docs/design/highlight-note-link.md 10절): 연결 종류 꼬리표(두 글자) 낱말·모양 한 곳.
// 연결 줄·모아 보기·고르기·지도·놓인 곳 칩이 모두 이 표를 쓴다(화면마다 따로 쓰지 않음). 모양은 ui-standard.css .link-kind.
// 조직 기록·사업 보고는 '조직'·'사업' 꼬리표(색도 같음)이고 sub(기록·보고)·name(묶음 머리 전체 이름)으로 나눈다.
import {word} from './brand/brand.mjs';

export const LINK_KINDS = Object.freeze({
  highlight: {tag: '밑줄', tone: 'highlight', sub: '', name: '밑줄'},
  memo: {tag: '메모', tone: 'memo', sub: '', name: '메모'},
  note: {tag: '노트', tone: 'note', sub: '', name: '노트'},
  organization: {tag: word('조직'), tone: 'organization', sub: '', name: word('조직')},
  org_record: {tag: word('조직'), tone: 'organization', sub: '기록', name: word('조직') + ' 기록'},
  project: {tag: '사업', tone: 'project', sub: '', name: '사업'},
  meeting: {tag: '사업', tone: 'project', sub: '보고', name: word('사업 보고')},
  document: {tag: '파일', tone: 'document', sub: '', name: '파일'},
  event: {tag: '일정', tone: 'event', sub: '', name: '일정'},
  // 저장한 글 한 줄(요청 #4325 12/23 더함, 설계 14절). 직접 쓴 글은 노트와 같은 기록이라 '노트'로 보인다(서버가 바꿔 저장).
  reading: {tag: '저장', tone: 'reading', sub: '', name: '저장한 글'},
});

export function kindTagHtml(kind) {
  const k = LINK_KINDS[kind];
  return k ? `<span class="link-kind" data-link-kind="${k.tone}">${k.tag}</span>` : '';
}

// 노트가 놓인 곳 = app_record_links의 확정 줄 중 조직·사업(그 자체) 도착. 조직 먼저, 같은 곳은 한 번.
// 이름을 못 읽는 줄(휴지통 등)은 놓인 곳으로 보이지 않는다. 보관한 사업은 열 화면이 없어 open=false.
export function notePlaces(noteId, links) {
  const seen = new Set(), out = [];
  for (const kind of ['organization', 'project']) {
    for (const link of links || []) {
      const id = link?.[kind + '_id'], name = link?.[kind]?.name;
      if (!id || !name || link.note_id !== noteId || link.status !== 'confirmed' || seen.has(kind + ':' + id)) continue;
      seen.add(kind + ':' + id);
      out.push({kind, id, name, open: link[kind].status !== 'archived'});
    }
  }
  return out;
}
