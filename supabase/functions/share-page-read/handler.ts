// share-page-read: 로그인 없이 링크 값 하나로 공유 페이지 하나만 읽는다(SHARE-현장공유, verify_jwt=false).
// 링크 값 → sha256 → 링크 행(꺼짐 아님·기한 안 지남) → 게시된 페이지의 제목·블록만 반환.
// 그 밖의 모든 경우는 같은 모양의 404. owner·workspace·내부 id·링크 원문은 응답에 넣지 않는다.
// SHARE-보관함·HTML공유(docs/design/share-html-pages.md): 링크 값 대신 짧은 주소 {slug}(이름-무작위 8글자)도 받는다.
// 짧은 주소 → sha256 → 짧은 주소 행의 링크 지문 → 위와 같은 링크 확인(같은 링크라 끄기·기한이 같이 걸림).
// HTML 파일 판이 있는 페이지는 가장 최근 판 하나를 {kind:'html', title, html}로 돌려준다(블록 대신).
// NOTE-게시(docs/design/note-publish.md): 노트를 게시한 페이지(app_note_share_pages 짝)는 그 노트의 지금 제목·글을 글 블록 하나로 돌려준다.
// head:true면 제목만 돌려준다(Worker의 링크 미리보기 제목용, 5MB HTML을 보내지 않음).
// SHARE-미리보기풍부(S86-09): preview:true는 제목·글 첫머리(글자만, 약 120자)·첫 사진이 있는지만, image:true는 그 첫 사진의 줄인 그림 한 장만 돌려준다.
// 둘 다 링크 값을 아는 요청에만 열리고, 링크가 꺼짐·기한 지남·초안이면 다른 요청과 같은 404다. Drive 번호·원본 사진 주소·작성자 정보는 담지 않는다.
// BLOG ①(docs/design/blog.md 4절): {blog:…} 모양은 블로그 길(./blog.ts)로 간다. 링크 길 코드는 그대로다.
import { type BlogReader, type BlogRequest, parseBlogRequest, readBlog, signPhotos, SIGN_BATCH } from "./blog.ts";
import { cleanBoard } from "../_shared/board-share.mjs";
import { photoLook, publicLetters, publicText, publicValue, PUBLISH_PHOTO_MAX } from "../_shared/ed-schema.mjs";
import { markColor, publicSpot, styleOf, UNDERLINE } from "../_shared/text-highlights-model.mjs";

export type ShareLinkRow = {
  page_id: string;
  token_hash: string;
  expires_at: string | null;
  disabled_at: string | null;
};
export type SharePageRow = {
  id: string;
  title: string;
  blocks: unknown;
  status: string;
};
// 서버 키로 읽는 범위를 두 질의로 고정한다(링크는 지문으로, 페이지는 그 링크의 page_id로).
export type ShareReader = {
  linkByHash(hash: string): Promise<ShareLinkRow | null>;
  pageById(id: string): Promise<SharePageRow | null>;
  // ED-통합편집기 ②: 이 페이지 소속으로 기록된 사진만(page_id로 거른다). 주소는 짧게(SIGN_SECONDS) 발급한다.
  mediaForPage?(pageId: string, ids: string[]): Promise<{ id: string; storage_path: string }[]>;
  signMedia?(path: string, seconds: number): Promise<string | null>;
  // BLP2: 여러 사진 주소를 한 번에(저장소 createSignedUrls). 반환 = 경로 → 주소. 없으면 signMedia를 동시에 부른다.
  signMediaMany?(paths: string[], seconds: number): Promise<Map<string, string>>;
  // 링크 미리보기 그림: 이 페이지 사진 한 장(저장 경로)의 줄인 그림. 없거나 못 받으면 null. 주소는 밖으로 나가지 않고 그림 바이트만 나간다.
  imageForPath?(path: string): Promise<{ bytes: Uint8Array; type: string } | null>;
  // SHARE-보관함·HTML공유: 짧은 주소 지문 → 그 짧은 주소가 붙은 링크의 지문. 페이지의 가장 최근 HTML 판(없으면 null).
  slugByHash?(hash: string): Promise<{ token_hash: string; slug_hash: string } | null>;
  latestHtml?(pageId: string): Promise<string | null>;
  // NOTE-게시: 페이지 id → 짝 표(app_note_share_pages)의 note_id(짝 없음 = null 행 없음, 노트를 완전히 지웠으면 note_id null).
  // 노트 id → 그 노트의 보여 줄 칸만(제목·글·종류·휴지통·보관). 작업공간·첨부·메타는 읽지 않는다.
  noteForPage?(pageId: string): Promise<NotePairRow | null>;
  noteById?(id: string): Promise<NoteRow | null>;
  // 공유 표시(요청 5543번): 페이지 id → 주인이 그 링크에 켜 둔 형광펜·댓글(DB 함수 app_note_share_marks — 켜지 않은 것은 DB가 돌려주지 않는다).
  // 이 함수는 돌려받은 것을 공개 글 기준으로 한 번 더 거른다(아래 cleanMarks). 없으면(옛 DB·질의 실패) 표시 없이 글만 보인다.
  noteMarks?(pageId: string): Promise<unknown>;
  // 보드 링크 공유(docs/design/board-share-security.md): 페이지 id → 사본 짝(없으면 null). 사본은 돌려주기 전에 허용 목록으로 다시 거른다.
  boardForPage?(pageId: string): Promise<BoardPairRow | null>;
  boardSeen?(pageId: string): Promise<void>;
  // BLOG ①: 블로그 길 질의(없으면 블로그 요청은 모두 404).
  blog?: BlogReader;
};
type CleanBoard = { board: { title: string; boxes: Array<{ photo?: string; [key: string]: unknown }>; [key: string]: unknown }; media: Record<string, string> };
export type BoardPairRow = { board_id: string | null; snapshot: unknown; taken_at: string | null };
export type NotePairRow = { note_id: string | null };
export type NoteRow = {
  id: string;
  kind: string;
  title: string | null;
  raw_text: string | null;
  doc: unknown;
  deleted_at: string | null;
  archived_at: string | null;
};
const MAX_NOTE_DEPTH = 40;

// 게시할 수 있는 노트: 짝이 가리킨 그 노트이고, kind 'note'이며 휴지통·보관이 아니다.
export function noteShowable(note: NoteRow | null, id: string): boolean {
  return !!note && note.id === id && note.kind === "note" && note.deleted_at === null && note.archived_at === null;
}
export function noteTitle(note: NoteRow, fallback: string): string {
  const t = typeof note.title === "string" ? note.title.trim() : "";
  return t ? [...t].slice(0, 200).join("") : fallback;
}
// 노트 글 → 공유 페이지 글 블록 하나({type:'doc', doc:{v:'ed1', doc}}). 서식이 없는 옛 노트는 줄마다 문단 하나.
// 사진 칸: 주소·번호(drive:<id> 등)는 지운다. NOTE-게시 ③: 주인이 게시하며 짝 페이지 사진으로 올려 둔 사진(photos: 노트 src → 짝 페이지 사진 id)만
// src "share:<id>"로 바꿔 넣는다(주소는 아래에서 그 페이지 소속 기록만 짧게 서명). 그 밖의 사진은 자리만 남는다.
// 파일 칸(노트 첨부): 이름·크기만 남기고 src(Drive 파일 번호)는 지운다 — 첨부 파일은 공개하지 않는다.
// 넣은 기록 블록과 그 id는 빼고 기록 링크는 글자만 남긴다(_shared/ed-schema.mjs publicValue — 원본은 비공개 기록이다).
// 달력 블록은 자리와 보기 종류만 남는다(같은 publicValue — 기준 날짜·고른 캘린더는 나가지 않는다).
export function noteBlocks(note: NoteRow, photos: Map<string, string> = new Map()): unknown[] {
  const strip = (node: unknown, depth: number): unknown => {
    if (!node || typeof node !== "object" || Array.isArray(node) || depth > MAX_NOTE_DEPTH) return null;
    const o = node as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(o)) {
      if (k === "content") {
        if (Array.isArray(v)) out.content = v.map((n) => strip(n, depth + 1)).filter((n) => n !== null);
      } else if (k === "attrs" && o.type === "image") {
        const a = v && typeof v === "object" ? v as Record<string, unknown> : {};
        const attrs: Record<string, unknown> = {};
        const shared = typeof a.src === "string" ? photos.get(a.src) : undefined;
        if (shared && UUID.test(shared)) attrs.src = `share:${shared}`;
        if (typeof a.alt === "string") attrs.alt = [...a.alt].slice(0, 200).join("");
        // 사진 놓는 모양(크기·정렬·글 옆·묶음 줄·글 폭 넘게·보이는 부분·전체 보이기): 노트 화면과 같은 크기·자리로 그리도록 값만 남긴다.
        // 편집기 문서 거르기와 같은 photoLook 하나(_shared/ed-schema.mjs = app/ed-schema.mjs 사본, 정수 범위·고정 낱말만)를 쓴다(#3785).
        Object.assign(attrs, photoLook(a));
        out.attrs = attrs;
      } else if (k === "attrs" && o.type === "file") {
        const a = v && typeof v === "object" ? v as Record<string, unknown> : {};
        const attrs: Record<string, unknown> = {};
        if (typeof a.name === "string") attrs.name = [...a.name].slice(0, 200).join("");
        if (typeof a.size === "number") attrs.size = a.size;
        out.attrs = attrs;
      } else out[k] = v;
    }
    return out;
  };
  const d = note.doc && typeof note.doc === "object" ? note.doc as Record<string, unknown> : null;
  const inner = d && d.v === "ed1" && d.doc && typeof d.doc === "object" ? d.doc as Record<string, unknown> : null;
  if (inner && Array.isArray(inner.content)) {
    const doc = strip(publicValue({ ...inner, type: "doc" }), 0);
    if (doc) return [{ type: "doc", doc: { v: "ed1", doc } }];
  }
  const lines: string[] = publicLetters(String(note.raw_text ?? "")).split(/\r?\n/);
  const content = lines.map((line) => line ? { type: "paragraph", content: [{ type: "text", text: line }] } : { type: "paragraph" });
  return [{ type: "doc", doc: { v: "ed1", doc: { type: "doc", content } } }];
}

// 공유 표시(요청 5543번, docs/design/note-publish.md 6절): 주인이 링크에 켜 둔 형광펜·댓글을 받는 화면에 보낼 모양으로 거른다.
// - 나가는 칸: 형광펜 = 자리 실마리(q 고른 글·p 앞 글·s 뒤 글 — 모두 **공개 글자에서 다시 만든 것**)와 색 c, 댓글 = 글 body와 자리 실마리 q(있을 때만). 차례는 DB가 준 차례.
// - 행 번호·작업공간·사용자·시각·댓글 종류·연결은 DB 함수가 처음부터 주지 않는다. 여기서는 모르는 칸을 버리고 정해진 칸만 다시 만든다.
// - 공개 글(noteBlocks 결과 = 넣은 기록·기록 링크·달력 기준을 뺀 글)에 없는 고른 글은 내보내지 않는다: 그 형광펜은 빠지고, 그 댓글은 자리 없이 글만 나간다.
// - 댓글 글은 노트 글과 같은 규칙(publicLetters)으로 앱 안 기록 주소·달력 기준을 뺀다. 켜지 않은 쪽은 열쇠 자체가 없다(개수·있음도 알 수 없게).
export const MAX_MARKS = 500;
export const MAX_COMMENT = 4000;
export type ShareMarks = {
  highlights?: Array<{ q: string; p: string; s: string; c: string; k?: "u" }>; // k "u" = 밑줄(요청 5559번), 없으면 칠하기
  comments?: Array<{ body: string; q?: string }>;
};
// 공개 글 블록의 글자만 차례로(받는 화면이 그리는 글자와 같은 차례 — 자리 찾기는 빈칸을 보지 않는다).
export function blocksText(blocks: unknown[]): string {
  const parts: string[] = [];
  const walk = (n: unknown, depth: number) => {
    if (!n || typeof n !== "object" || depth > MAX_NOTE_DEPTH + 4) return;
    if (Array.isArray(n)) { for (const c of n) walk(c, depth + 1); return; }
    const o = n as Record<string, unknown>;
    if (o.type === "text") { if (typeof o.text === "string") parts.push(o.text); return; }
    if (Array.isArray(o.content)) walk(o.content, depth + 1);
    if (o.doc) walk(o.doc, depth + 1);
  };
  walk(blocks, 0);
  return parts.join("");
}
export function cleanMarks(raw: unknown, blocks: unknown[]): ShareMarks | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>, out: ShareMarks = {};
  let text: string | null = null;
  const spot = (quote: unknown, prefix: unknown = "", suffix: unknown = "") => {
    if (typeof quote !== "string" || !quote.trim()) return null;
    if (text === null) text = blocksText(blocks);
    return publicSpot(text, { quote, quote_prefix: typeof prefix === "string" ? prefix : "", quote_suffix: typeof suffix === "string" ? suffix : "" }) as
      { quote: string; quote_prefix: string; quote_suffix: string } | null;
  };
  if (Array.isArray(r.highlights)) {
    out.highlights = [];
    for (const h of r.highlights.slice(0, MAX_MARKS)) {
      const o = h && typeof h === "object" ? h as Record<string, unknown> : null;
      const at = o ? spot(o.quote, o.prefix, o.suffix) : null;
      if (at) out.highlights.push({ q: at.quote, p: at.quote_prefix, s: at.quote_suffix, c: markColor(o!.color), ...(styleOf(o!.style) === UNDERLINE ? { k: "u" as const } : {}) });
    }
  }
  if (Array.isArray(r.comments)) {
    out.comments = [];
    for (const m of r.comments.slice(0, MAX_MARKS)) {
      const o = m && typeof m === "object" ? m as Record<string, unknown> : null;
      const body = o && typeof o.body === "string" ? publicLetters(o.body).trim().slice(0, MAX_COMMENT) : "";
      if (!body) continue;
      const at = spot(o!.quote);
      out.comments.push(at ? { body, q: at.quote } : { body });
    }
  }
  return out.highlights || out.comments ? out : null;
}

// NOTE-게시 ③ 사진 거울: 노트를 게시한 짝 페이지의 블록은 비어 있거나, 주인 화면이 올린 사진 줄 하나뿐인 글 블록이다
// ([{type:'doc', doc:{v:'ed1', doc:{type:'doc', content:[{type:'image', attrs:{src:'share:<id>', key:'<64자>'}}…]}}}]).
// key = sha256("<페이지 id>:<노트 사진 src>") — Drive 파일 번호는 짝 페이지에도 남기지 않는다(app/note-publish-model.mjs photoKey와 같은 셈).
const KEY = /^[0-9a-f]{64}$/;
const DRIVE_SRC = /^drive:[A-Za-z0-9_-]{1,200}$/;
export function noteMirror(blocks: unknown): Map<string, string> | null {
  if (!Array.isArray(blocks)) return null;
  if (!blocks.length) return new Map();
  if (blocks.length !== 1) return null;
  const b = blocks[0] as Record<string, unknown> | null;
  const d = b && b.type === "doc" && b.doc && typeof b.doc === "object" ? b.doc as Record<string, unknown> : null;
  const inner = d && d.v === "ed1" && d.doc && typeof d.doc === "object" ? d.doc as Record<string, unknown> : null;
  if (!inner || !Array.isArray(inner.content) || !inner.content.length || inner.content.length > MAX_MEDIA) return null;
  const out = new Map<string, string>();
  for (const n of inner.content) {
    const o = n && typeof n === "object" ? n as Record<string, unknown> : null;
    const a = o && o.type === "image" && o.attrs && typeof o.attrs === "object" ? o.attrs as Record<string, unknown> : null;
    if (!a || typeof a.key !== "string" || !KEY.test(a.key) || typeof a.src !== "string" || !a.src.startsWith("share:") || !UUID.test(a.src.slice(6))) return null;
    out.set(a.key, a.src.slice(6));
  }
  return out;
}
export async function photoKey(pageId: string, src: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${pageId}:${src}`)));
}
// 노트 글 안 사진 칸의 drive: src(중복 없이, MAX_MEDIA개까지). 공유 미리보기 사진(요청 3666, 사진 attrs.cover === true)으로
// 고른 사진이 있으면 그 사진을 맨 앞에 둔다 — 링크 미리보기는 이 차례의 첫 사진을 쓰고, 글 읽기(사진 서명)는 차례와 무관하다.
export function noteDriveSrcs(note: NoteRow): string[] {
  const found = new Set<string>();
  let cover: string | null = null;
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > MAX_NOTE_DEPTH || found.size >= MAX_MEDIA) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
    const o = node as Record<string, unknown>;
    if (o.type === "image" && o.attrs && typeof o.attrs === "object") {
      const a = o.attrs as Record<string, unknown>, src = a.src;
      if (typeof src === "string" && DRIVE_SRC.test(src)) { found.add(src); if (a.cover === true && !cover) cover = src; }
    }
    if (Array.isArray(o.content)) walk(o.content, depth + 1);
  };
  const d = note.doc && typeof note.doc === "object" ? note.doc as Record<string, unknown> : null;
  if (d && d.v === "ed1") walk(d.doc, 0);
  return coverFirst([...found], cover);
}
// 공유 미리보기 사진(요청 3666): 고른 한 장을 맨 앞으로(목록에 있을 때만). 없으면 글 차례 그대로(= 기본, 글 첫 사진).
export function coverFirst<T>(list: T[], cover: T | null): T[] {
  if (cover === null || !list.includes(cover)) return list;
  return [cover, ...list.filter((x) => x !== cover)];
}
export const SIGN_SECONDS = 300;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// 한 글에서 서명하는 사진 수의 한도 = 화면이 사본으로 올리는 한도(app/note-publish-model.mjs MIRROR_MAX). 같은 한 값(ed-schema PUBLISH_PHOTO_MAX)을 쓴다.
// 서명은 SIGN_BATCH장씩 묶어 한 번에(blog.ts signPhotos). 큰 값은 악용(한 요청에 끝없이 서명) 막기용이다.
export const MAX_MEDIA = PUBLISH_PHOTO_MAX;

// SHARE-미리보기풍부: 링크 미리보기 설명 = 글 첫머리(글자만). 사진·파일 칸은 건너뛰고, 줄바꿈·제어문자는 공백 하나로, 약 120자에서 …로 자른다.
export const PREVIEW_TEXT_MAX = 120;
export const MAX_IMAGE_BYTES = 1500000;
const IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const SKIP_TEXT_TYPES = new Set(["image", "file", "video", "embed", "record_embed", "calendar", "table"]);
export function cleanPreviewText(raw: string): string | null {
  const flat = String(raw).replace(/\s+/g, " ")
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "").trim();
  if (!flat) return null;
  const chars = Array.from(flat);
  return chars.length > PREVIEW_TEXT_MAX ? chars.slice(0, PREVIEW_TEXT_MAX - 1).join("").trimEnd() + "…" : flat;
}
// 편집기 문서(또는 그 조각)에서 글자만 차례로 모은다. 600자쯤 모이면 멈춘다.
export function docPreviewText(node: unknown): string | null {
  const parts: string[] = [];
  let size = 0;
  const walk = (n: unknown, depth: number) => {
    if (!n || typeof n !== "object" || depth > MAX_NOTE_DEPTH || size > 600) return;
    if (Array.isArray(n)) { for (const c of n) walk(c, depth + 1); return; }
    const o = n as Record<string, unknown>;
    if (typeof o.type === "string" && SKIP_TEXT_TYPES.has(o.type)) return;
    if (o.type === "text") { if (typeof o.text === "string") { const t = publicText(o.text); parts.push(t); size += t.length; } return; }
    if (Array.isArray(o.content)) walk(o.content, depth + 1);
    parts.push(" ");
  };
  walk(node, 0);
  return cleanPreviewText(parts.join(""));
}
function blocksPreviewText(blocks: unknown[]): string | null {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b && typeof b === "object" && (b as Record<string, unknown>).type === "doc") {
      const t = docPreviewText(((b as Record<string, unknown>).doc as Record<string, unknown> | undefined)?.doc);
      if (t) parts.push(t);
    }
  }
  return cleanPreviewText(parts.join(" "));
}

// 글 블록(doc) 안 사진 칸의 src "share:<id>"를 모은다(중복 없이, MAX_MEDIA개까지). 모양이 달라도 오류 없이 건너뛴다.
export function sharePhotoIds(blocks: unknown[]): string[] {
  const found = new Set<string>();
  let cover: string | null = null;
  const walk = (node: unknown, depth: number) => {
    if (!node || typeof node !== "object" || depth > 40 || found.size >= MAX_MEDIA) return;
    if (Array.isArray(node)) { for (const n of node) walk(n, depth + 1); return; }
    const o = node as Record<string, unknown>;
    if (o.type === "image" && o.attrs && typeof o.attrs === "object") {
      const a = o.attrs as Record<string, unknown>, src = a.src;
      if (typeof src === "string" && src.startsWith("share:") && UUID.test(src.slice(6))) { found.add(src.slice(6)); if (a.cover === true && !cover) cover = src.slice(6); }
    }
    if (Array.isArray(o.content)) walk(o.content, depth + 1);
    if (o.doc) walk(o.doc, depth + 1);
  };
  for (const b of blocks) if (b && typeof b === "object" && (b as Record<string, unknown>).type === "doc") walk((b as Record<string, unknown>).doc, 0);
  return coverFirst([...found], cover);
}

// BLOG ①: 사용자 블로그 화면(docs/design/blog.md 5절). 2026-12-29부터 blog.bokdoong.com.
// BLOG 주소 ①(요청 #3650): 새 공유 주소(앱과 다른 출처) 정확히 하나. 옛 공유 주소(work.bokdoong.com)는 사람을 301로 새 주소에
// 보내므로(cloudflare/bokdoong-router.mjs oldShareMove) 그 주소에서 오는 브라우저 요청이 없어 뺐다. 미리보기 카드는 Worker가 묻고 Origin이 없다.
// BRAND-복둥닷컴 ③(docs/design/domain-bokdoong.md): 블로그·공유 화면의 새 주소를 정확히 하나씩 더한다(별표·접미사 비교 없음). 이미 나간
// 공유 링크(share.workonplus.com)는 그대로 열리므로 그 줄은 남긴다.
export const ALLOWED_ORIGINS = new Set([
  "https://bokdoong.com", "https://blog.bokdoong.com",
  "https://share.workonplus.com", "https://share.bokdoong.com",
]);
export const MAX_BODY_BYTES = 1024;
const TOKEN = /^[0-9a-f]{64}$/;
const HASH = /^[0-9a-f]{64}$/;
// 이름(소문자·숫자·하이픈 2~40자) + "-" + DB가 만든 8글자(l·o·0·1 뺀 32글자). DB 검사(app_share_page_slugs)와 같은 모양.
const SLUG_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SLUG_CODE = /^-[a-km-np-z2-9]{8}$/;
export function slugOk(value: string): boolean {
  if (value.length < 11 || value.length > 49) return false;
  const name = value.slice(0, -9);
  return name.length >= 2 && SLUG_NAME.test(name) && SLUG_CODE.test(value.slice(-9));
}
export const MAX_HTML_BYTES = 5242880;

export async function slugHash(slug: string): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(slug)));
}

const baseHeaders: Record<string, string> = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store, max-age=0",
  "Pragma": "no-cache",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Vary": "Origin",
};

const hex = (bytes: ArrayBuffer) =>
  [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");

export async function tokenHash(token: string): Promise<string> {
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) bytes[i] = parseInt(token.slice(i * 2, i * 2 + 2), 16);
  return hex(await crypto.subtle.digest("SHA-256", bytes));
}

// 길이가 같은 두 16진수 문자열을 끝까지 비교한다(조기 종료 없음).
export function sameHash(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== 64 || b.length !== 64) return false;
  let diff = 0;
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function readBody(req: Request): Promise<string | null> {
  const declared = req.headers.get("Content-Length");
  if (declared !== null && !(/^\d{1,7}$/.test(declared) && Number(declared) <= MAX_BODY_BYTES)) return null;
  if (!req.body) return null;
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY_BYTES) {
        void reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }
  } catch {
    return null;
  }
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) { all.set(c, offset); offset += c.byteLength; }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(all);
  } catch {
    return null;
  }
}

export function createShareReadHandler(
  reader: ShareReader,
  options: { now?: () => number; log?: (code: string) => void } = {},
) {
  const now = options.now ?? (() => Date.now());
  const log = options.log ?? ((code: string) => console.error(code));
  return async (req: Request): Promise<Response> => {
    const origin = req.headers.get("Origin");
    const headers: Record<string, string> = { ...baseHeaders };
    if (origin && ALLOWED_ORIGINS.has(origin)) {
      headers["Access-Control-Allow-Origin"] = origin;
      headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
      headers["Access-Control-Allow-Headers"] = "content-type, apikey, x-client-info";
      headers["Access-Control-Max-Age"] = "600";
    }
    const reply = (body: unknown, status: number) =>
      new Response(JSON.stringify(body), { status, headers });
    const notFound = () => reply({ error: "not_found" }, 404);

    // 허용 밖 Origin의 preflight에는 허용 머리를 주지 않는다(브라우저가 막음). 배포 검사용으로 상태는 204.
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (origin && !ALLOWED_ORIGINS.has(origin)) return reply({ error: "origin" }, 403);
    if (req.method !== "POST") return reply({ error: "method" }, 405);
    const type = (req.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
    if (type !== "application/json") return reply({ error: "bad_request" }, 400);

    const text = await readBody(req);
    if (text === null) return reply({ error: "bad_request" }, 400);
    let body: unknown;
    try { body = JSON.parse(text); } catch { return reply({ error: "bad_request" }, 400); }
    // 받는 모양: {token} 또는 {slug}, 그리고 선택으로 head:true. 그 밖의 키·값은 모두 400.
    if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "bad_request" }, 400);
    const keys = Object.keys(body);
    const o = body as Record<string, unknown>;
    // BLOG ①: 블로그 모양은 링크 길과 섞이지 않는다. 모양이 틀린 블로그 요청도 같은 404.
    if (Object.hasOwn(o, "blog")) {
      // 링크 미리보기(preview·image)는 글 한 편(blog:"post")에만 열린다. 나머지 모양은 기존 그대로.
      const bm = ["preview", "image"].filter((k) => Object.hasOwn(o, k));
      if (bm.length > 1 || bm.some((k) => o[k] !== true)) return notFound();
      const rest: Record<string, unknown> = { ...o };
      delete rest.preview; delete rest.image;
      const want = parseBlogRequest(rest);
      if (!want || !reader.blog || (bm.length && want.kind !== "post")) return notFound();
      try {
        const mode = bm[0] === "preview" || bm[0] === "image" ? bm[0] : undefined;
        const result = await readBlog(reader.blog, mode ? { ...want, mode } as BlogRequest : want, { ids: sharePhotoIds, seconds: SIGN_SECONDS, log });
        if (result.status !== 200) return notFound();
        if (!mode) return reply(result.body, 200);
        const pv = result.preview;
        if (!pv) return notFound();
        if (mode === "image") {
          let img: { bytes: Uint8Array; type: string } | null = null;
          try { img = pv.path && reader.imageForPath ? await reader.imageForPath(pv.path) : null; } catch { log("blog_media_unavailable"); }
          if (!img || !IMAGE_TYPES.has(img.type) || img.bytes.byteLength < 1 || img.bytes.byteLength > MAX_IMAGE_BYTES) return notFound();
          return new Response(img.bytes as unknown as BodyInit, { status: 200, headers: { ...headers, "Content-Type": img.type } });
        }
        const description = blocksPreviewText(pv.blocks);
        return reply({ ok: true, page: { title: pv.title, ...(description ? { description } : {}), ...(pv.path ? { image: true } : {}) } }, 200);
      } catch {
        log("blog_read_unavailable");
        return reply({ error: "unavailable" }, 503);
      }
    }
    const modes = ["head", "preview", "image"].filter((k) => Object.hasOwn(o, k));
    if (modes.length > 1 || modes.some((k) => o[k] !== true)) return reply({ error: "bad_request" }, 400);
    const head = modes[0] === "head", preview = modes[0] === "preview", image = modes[0] === "image";
    const byToken = Object.hasOwn(o, "token"), bySlug = Object.hasOwn(o, "slug");
    if (byToken === bySlug || keys.length !== (modes.length ? 2 : 1)) return reply({ error: "bad_request" }, 400);
    if (bySlug && !reader.slugByHash) return reply({ error: "bad_request" }, 400);
    const value = byToken ? o.token : o.slug;
    if (typeof value !== "string" || !(byToken ? TOKEN.test(value) : slugOk(value))) return notFound();

    try {
      let hash: string;
      if (byToken) hash = await tokenHash(value);
      else {
        const wanted = await slugHash(value);
        const short = await reader.slugByHash!(wanted);
        if (!short || !HASH.test(String(short.slug_hash)) || !sameHash(short.slug_hash, wanted)
            || !HASH.test(String(short.token_hash))) return notFound();
        hash = short.token_hash;
      }
      const link = await reader.linkByHash(hash);
      if (!link || !HASH.test(String(link.token_hash)) || !sameHash(link.token_hash, hash)) return notFound();
      if (link.disabled_at !== null) return notFound();
      if (link.expires_at !== null) {
        const until = Date.parse(link.expires_at);
        if (!Number.isFinite(until) || until <= now()) return notFound();
      }
      const page = await reader.pageById(link.page_id);
      if (!page || page.id !== link.page_id || page.status !== "published") return notFound();
      if (typeof page.title !== "string" || !Array.isArray(page.blocks)) return notFound();
      // 링크 미리보기(preview·image): 글에 들어간 차례대로 첫 사진 중, 이 페이지 소속으로 기록된 것의 저장 경로. 문제가 나도 글 읽기와 무관하다.
      const previewReply = async (title: string, description: string | null, orderedIds: string[]): Promise<Response> => {
        let path: string | null = null;
        try {
          if (orderedIds.length && reader.mediaForPage && reader.imageForPath) {
            const rows = await reader.mediaForPage(link.page_id, orderedIds.slice(0, SIGN_BATCH));
            for (const id of orderedIds) {
              const row = rows.find((r) => r.id === id && typeof r.storage_path === "string" && r.storage_path.length > 0);
              if (row) { path = row.storage_path; break; }
            }
          }
        } catch { log("share_page_media_unavailable"); }
        if (image) {
          let img: { bytes: Uint8Array; type: string } | null = null;
          try { img = path ? await reader.imageForPath!(path) : null; } catch { log("share_page_media_unavailable"); }
          if (!img || !IMAGE_TYPES.has(img.type) || img.bytes.byteLength < 1 || img.bytes.byteLength > MAX_IMAGE_BYTES) return notFound();
          return new Response(img.bytes as unknown as BodyInit, { status: 200, headers: { ...headers, "Content-Type": img.type } });
        }
        return reply({ ok: true, page: { title, ...(description ? { description } : {}), ...(path ? { image: true } : {}) } }, 200);
      };
      // 보드 링크 공유: 사본 짝이 있는 페이지는 보드 길로만 간다(블록·HTML·노트 길로 내려가지 않는다).
      // 보드가 지워졌거나(board_id 빔) 사본이 비었거나(공유 멈춤) 모양이 깨졌으면 없는 링크와 같은 404.
      // 짝 질의가 실패하면(새 표 적용 전 배포·일시 오류) 옛 길로 내려가되, 맨 끝에서 빈 페이지를 보여 주지 않고 503.
      let boardUnknown = false;
      if (reader.boardForPage) {
        let bp: BoardPairRow | null = null;
        try { bp = await reader.boardForPage(link.page_id); }
        catch { log("share_page_board_unavailable"); boardUnknown = true; }
        if (bp) {
          const clean = typeof bp.board_id === "string" && bp.board_id ? cleanBoard(bp.snapshot) as CleanBoard | null : null;
          if (!clean) return notFound();
          const title = clean.board.title || page.title;
          // 링크 미리보기에는 보드 이름만(상자 글·사진 없음).
          if (image) return notFound();
          if (head || preview) return reply({ ok: true, page: { title } }, 200);
          const photos: Record<string, string> = {};
          const keys = Object.keys(clean.media);
          if (keys.length) {
            try {
              const signed: Record<string, string> = await signPhotos(reader, link.page_id, [...new Set(Object.values(clean.media))], SIGN_SECONDS);
              for (const k of keys) if (Object.hasOwn(signed, clean.media[k])) photos[k] = signed[clean.media[k]];
            } catch { log("share_page_media_unavailable"); for (const k of Object.keys(photos)) delete photos[k]; }
          }
          // 주소를 못 받은 사진은 자리만 남긴다.
          for (const b of clean.board.boxes) if (b.photo && !Object.hasOwn(photos, b.photo)) delete b.photo;
          if (reader.boardSeen) { try { await reader.boardSeen(link.page_id); } catch { log("share_page_board_seen_failed"); } }
          return reply({ ok: true, page: { kind: "board", title }, board: { ...clean.board, title, until: link.expires_at, photos } }, 200);
        }
      }
      // NOTE-게시: 노트를 게시한 페이지면(짝 표에 그 페이지 줄이 있으면) 그 노트의 지금 제목·글만 보여 준다(HTML·사진·첨부 없음).
      // 짝 질의가 실패하면(새 표 적용 전 배포·일시 오류) 블록이 있는 옛 페이지는 그대로 보여 주고, 블록이 없으면 503.
      if (reader.noteForPage && reader.noteById) {
        let pair: NotePairRow | null = null, unavailable = false;
        try { pair = await reader.noteForPage(link.page_id); }
        catch { log("share_page_note_unavailable"); unavailable = true; }
        // 노트 짝 페이지의 사진 거울(위 noteMirror)은 짝을 못 읽으면 그대로 보이지 않게 503(사진만 있는 글이 따로 보이지 않게).
        const mirror = noteMirror(page.blocks);
        if (unavailable && (!page.blocks.length || (mirror && mirror.size))) return reply({ error: "unavailable" }, 503);
        if (pair) {
          if (typeof pair.note_id !== "string" || !UUID.test(pair.note_id)) return notFound();
          const note = await reader.noteById(pair.note_id);
          if (!noteShowable(note, pair.note_id)) return notFound();
          const title = noteTitle(note!, page.title);
          if (head) return reply({ ok: true, page: { title } }, 200);
          if (preview || image) {
            const d = note!.doc && typeof note!.doc === "object" ? note!.doc as Record<string, unknown> : null;
            const description = (d && d.v === "ed1" ? docPreviewText(d.doc) : null) ?? cleanPreviewText(publicLetters(String(note!.raw_text ?? ""), "").replace(/^\[넣은 기록\]$/gm, ""));
            const ordered: string[] = [];
            if (mirror && mirror.size) {
              try {
                for (const src of noteDriveSrcs(note!)) {
                  const id = mirror.get(await photoKey(link.page_id, src));
                  if (id) ordered.push(id);
                }
              } catch { ordered.length = 0; }
            }
            return await previewReply(title, description, ordered);
          }
          // NOTE-게시 ③: 거울에 있는 사진만 이 페이지 소속 사진 기록으로 짧게 서명한다. 사진 쪽 문제는 글 읽기를 막지 않는다(자리만 남음).
          const photos = new Map<string, string>(), media: Record<string, string> = {};
          if (mirror && mirror.size && reader.mediaForPage && (reader.signMediaMany || reader.signMedia)) {
            try {
              const wanted = new Map<string, string>();
              for (const src of noteDriveSrcs(note!)) {
                const id = mirror.get(await photoKey(link.page_id, src));
                if (id) wanted.set(src, id);
              }
              const ids = [...new Set(wanted.values())];
              const signed = await signPhotos(reader, link.page_id, ids, SIGN_SECONDS);
              for (const [src, id] of wanted) if (Object.hasOwn(signed, id)) { photos.set(src, id); media[id] = signed[id]; }
            } catch { log("share_page_media_unavailable"); photos.clear(); for (const k of Object.keys(media)) delete media[k]; }
          }
          // 공유 표시(요청 5543번): 글 읽기에만 싣는다(제목·미리보기·그림 요청에는 없음). 켰는지는 DB에 저장된 그 링크 짝의 값만 본다 — 요청이 보낸 값은 위에서
          // 이미 400이다. 표시 쪽 문제(옛 DB·질의 실패)는 글 읽기를 막지 않는다. 로그에는 고정 글자만 남긴다.
          const blocks = noteBlocks(note!, photos);
          let marks: ShareMarks | null = null;
          if (reader.noteMarks) {
            try { marks = cleanMarks(await reader.noteMarks(link.page_id), blocks); }
            catch { log("share_page_marks_unavailable"); marks = null; }
          }
          return reply({ ok: true, page: { title, blocks }, ...(photos.size ? { media } : {}), ...(marks ? { marks } : {}) }, 200);
        }
        // 짝이 없어진 노트 짝 페이지(예: 휴지통에서 되살린 옛 짝 페이지)의 사진 거울은 보여 주지 않는다.
        if (mirror && mirror.size) return notFound();
      }
      if (head) return reply({ ok: true, page: { title: page.title } }, 200);
      if (preview || image) return await previewReply(page.title, blocksPreviewText(page.blocks), sharePhotoIds(page.blocks));
      // HTML 판: 있으면 그 판만(블록·사진 없음). 판 질의가 실패하면 블록이 있는 페이지는 블록을 그대로 보여 준다
      // (새 표 적용 전 배포·일시 오류에도 기존 링크가 열리게). 블록도 없으면 503.
      if (reader.latestHtml) {
        let html: string | null = null;
        try { html = await reader.latestHtml(link.page_id); }
        catch {
          log("share_page_html_unavailable");
          if (!page.blocks.length) return reply({ error: "unavailable" }, 503);
        }
        if (html !== null) {
          if (typeof html !== "string" || !html.length || html.length > MAX_HTML_BYTES) return notFound();
          return reply({ ok: true, page: { kind: "html", title: page.title, html } }, 200);
        }
      }
      // 사진 주소: 링크가 살아 있고 게시된 페이지일 때만, 그 페이지 소속으로 기록된 사진에만 만든다. 사진 쪽 문제는 글 읽기를 막지 않는다.
      // BLP2: 사진이 많아도 묶음 서명 한 번(blog.ts signPhotos). 실패하면 사진만 비운다(글은 그대로).
      if (boardUnknown && !page.blocks.length) return reply({ error: "unavailable" }, 503);
      let media: Record<string, string> = {};
      const ids = reader.mediaForPage && (reader.signMediaMany || reader.signMedia) ? sharePhotoIds(page.blocks) : [];
      if (ids.length) {
        try { media = await signPhotos(reader, link.page_id, ids, SIGN_SECONDS); }
        catch { log("share_page_media_unavailable"); }
      }
      return reply({ ok: true, page: { title: page.title, blocks: publicValue(page.blocks) }, ...(ids.length ? { media } : {}) }, 200);
    } catch {
      log("share_page_read_unavailable");
      return reply({ error: "unavailable" }, 503);
    }
  };
}
