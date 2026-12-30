// BLOG ③(docs/design/blog.md 2·3절): 앱 안 [블로그]의 계산(그리기·보내기 없음). blog-store.js·blog-view.js·note-blog.js가 쓴다.
// 공개 글 = 게시 순간의 노트 사본(app_share_pages.blocks, 결정 C '[다시 게시]'). 서버 읽기 길(share-page-read 블로그 길)이 이 사본만 읽는다.
// 사본은 서버 링크 길의 noteBlocks(supabase/functions/share-page-read/handler.ts)와 같은 규칙으로 만든다: 사진은 이 글 페이지 사진(share:<id>)만,
// 파일 칸은 이름·크기만(Drive 번호·첨부는 공개하지 않음). 서식이 없는 옛 노트는 줄마다 문단 하나.
// 넣은 기록 블록과 그 id는 빼고 기록 링크는 글자만 남긴다(ed-schema.mjs publicValue, 서버 길과 같은 함수).
// 사진 놓는 모양(크기·정렬·글 옆·묶음 줄·글 폭 넘게·보이는 부분·전체 보이기)은 편집기 문서 거르기와 같은 photoLook(ed-schema.mjs)으로 남긴다(#3785).
import {pageTitleFor, notePhotoSrcs, notePhotoPlan} from './note-publish-model.mjs';
import {photoLook, publicValue, publicLetters} from './ed-schema.mjs';

export const BLOG_ORIGIN = 'https://blog.bokdoong.com';
export const BOARD_NAME_MAX = 40;
export const BLOG_TITLE_MAX = 60;
export const BLOCKS_MAX_BYTES = 262144; // app_share_pages_blocks_check와 같은 한도(글자 크기 기준)
const KEY = /^[0-9a-f]{10}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHARE_SRC = /^share:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const HEX64 = /^[0-9a-f]{64}$/;
const MAX_DEPTH = 40;

export const postUrl = key => KEY.test(String(key)) ? `${BLOG_ORIGIN}/post/${key}` : null;
export const boardUrl = key => KEY.test(String(key)) ? `${BLOG_ORIGIN}/board/${key}` : null;
export const blogUrl = () => `${BLOG_ORIGIN}/`;

// 게시판·블로그 이름: 앞뒤 공백 없이, 제어 글자 없이, 1~max자(DB 검사와 같음). 못 쓰면 null.
export function cleanName(text, max = BOARD_NAME_MAX) {
  const t = String(text ?? '').replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').replace(/\s+/g, ' ').trim();
  const chars = [...t];
  return chars.length >= 1 && chars.length <= max ? t : null;
}
export const nextSort = boards => Math.min(100000, 1 + Math.max(-1, ...(Array.isArray(boards) ? boards : []).map(b => Number.isInteger(b?.sort) ? b.sort : -1)));

// 서버 줄 → 화면 줄. posts: 블로그 글 짝 줄, pages: 보이는 페이지 줄(휴지통에 든 페이지는 서버가 숨김 → 그 글은 없는 것으로 본다).
export function joinPosts(posts, pages) {
  const page = new Map((Array.isArray(pages) ? pages : []).filter(p => p && typeof p.id === 'string').map(p => [p.id, p]));
  const out = [];
  for (const p of Array.isArray(posts) ? posts : []) {
    const pg = p && page.get(p.page_id);
    if (!pg || typeof p.board_id !== 'string' || typeof p.note_id !== 'string' || !KEY.test(String(p.public_key))) continue;
    out.push({id: p.id, boardId: p.board_id, pageId: p.page_id, noteId: p.note_id, key: p.public_key, title: String(pg.title || ''),
      live: pg.status === 'published', publishedAt: p.published_at || '', republishedAt: p.republished_at || ''});
  }
  return out.sort((a, b) => String(b.publishedAt).localeCompare(String(a.publishedAt)));
}
export const livePosts = (posts, boardId = null) => posts.filter(p => p.live && (boardId === null || p.boardId === boardId));
export const postOfNote = (posts, noteId) => posts.find(p => p.noteId === noteId) || null;
export function boardCounts(boards, posts) {
  const n = new Map();
  for (const p of livePosts(posts)) n.set(p.boardId, (n.get(p.boardId) || 0) + 1);
  return boards.map(b => ({...b, count: n.get(b.id) || 0}));
}
// 서울 날짜 '11.25'(올해) · '2025.11.25'(다른 해). 밖 화면(blog/blog-model.mjs shortDate)과 같은 모양.
export function shortDate(value, now = new Date()) {
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return '';
  const [y, m, d] = new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10).split('-');
  return Number(y) === now.getFullYear() ? `${m}.${d}` : `${y}.${m}.${d}`;
}
// 노트가 게시 뒤에 바뀌었는가(updated_at이 게시·다시 게시 시각보다 늦음) → '노트가 바뀜' 표시.
export function noteChanged(post, note) {
  const at = Date.parse(post?.republishedAt || post?.publishedAt || ''), upd = Date.parse(note?.updated_at || '');
  return Number.isFinite(at) && Number.isFinite(upd) && upd > at + 1000;
}

// 노트 하나 → 공개 글 블록([{type:'doc', doc:{v:'ed1', doc}}]). photos: 노트 사진 src('drive:…') → {id, key}(이 글 페이지에 올린 사진).
export function blogBlocks(note, photos = new Map()) {
  const strip = (node, depth) => {
    if (!node || typeof node !== 'object' || Array.isArray(node) || depth > MAX_DEPTH) return null;
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      if (k === 'content') {
        if (Array.isArray(v)) out.content = v.map(n => strip(n, depth + 1)).filter(n => n !== null);
      } else if (k === 'attrs' && node.type === 'image') {
        const a = v && typeof v === 'object' ? v : {}, attrs = {}, shared = typeof a.src === 'string' ? photos.get(a.src) : null;
        if (shared && UUID.test(shared.id)) { attrs.src = `share:${shared.id}`; if (HEX64.test(shared.key || '')) attrs.key = shared.key; }
        if (typeof a.alt === 'string') attrs.alt = [...a.alt].slice(0, 200).join('');
        Object.assign(attrs, photoLook(a));
        // 공유 미리보기 사진(요청 3666): 노트에서 고른 한 장 표시를 사본에도 싣는다(서버 미리보기가 이 사진을 먼저 쓴다).
        if (attrs.src && a.cover === true) attrs.cover = true;
        out.attrs = attrs;
      } else if (k === 'attrs' && node.type === 'file') {
        const a = v && typeof v === 'object' ? v : {}, attrs = {};
        if (typeof a.name === 'string') attrs.name = [...a.name].slice(0, 200).join('');
        if (typeof a.size === 'number') attrs.size = a.size;
        out.attrs = attrs;
      } else out[k] = v;
    }
    return out;
  };
  const d = note?.doc && typeof note.doc === 'object' ? note.doc : null;
  const inner = d && d.v === 'ed1' && d.doc && typeof d.doc === 'object' ? d.doc : null;
  let blocks;
  if (inner && Array.isArray(inner.content)) {
    const doc = strip(publicValue({...inner, type: 'doc'}), 0);
    blocks = [{type: 'doc', doc: {v: 'ed1', doc}}];
  } else {
    const content = publicLetters(String(note?.raw_text ?? '')).split(/\r?\n/).map(line => line ? {type: 'paragraph', content: [{type: 'text', text: line}]} : {type: 'paragraph'});
    blocks = [{type: 'doc', doc: {v: 'ed1', doc: {type: 'doc', content}}}];
  }
  const bytes = new TextEncoder().encode(JSON.stringify(blocks)).length;
  if (bytes > BLOCKS_MAX_BYTES) throw Object.assign(new Error('글이 너무 길어서 블로그에 올릴 수 없어요.'), {code: 'too_big'});
  return blocks;
}
// 사본 안 사진 줄 → Map(key → 사진 id). 다시 올릴 때 같은 사진을 또 올리지 않는다.
export function keyedPhotos(blocks) {
  const out = new Map();
  const walk = (node, depth) => {
    if (!node || typeof node !== 'object' || depth > MAX_DEPTH) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
    const m = node.type === 'image' && typeof node.attrs?.src === 'string' ? SHARE_SRC.exec(node.attrs.src) : null;
    if (m && HEX64.test(node.attrs.key || '')) out.set(node.attrs.key, m[1]);
    if (Array.isArray(node.content)) walk(node.content, depth + 1);
    if (node.doc) walk(node.doc, depth + 1);
  };
  walk(blocks, 0);
  return out;
}
export {pageTitleFor, notePhotoSrcs, notePhotoPlan};

// 노트 ⋯ 칸: 게시 상태(post)와 잠근 폴더 여부로 정한다. 잠근 폴더의 노트는 새로 올리지 않는다(이미 올라간 글은 내리기만).
export function blogMenu(post, {locked = false, ready = true} = {}) {
  if (!ready) return [];
  if (post && post.live) return locked ? ['off'] : ['again', 'off'];
  return locked ? [] : ['make'];
}
