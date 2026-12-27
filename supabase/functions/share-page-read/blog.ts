// BLOG ①(docs/design/blog.md 4절): share-page-read의 블로그 길. 로그인 없이 사용자 블로그(bokdoong.com)의 게시판 목록·글 목록·글 본문만 읽는다.
// - 블로그 작업공간은 요청이 정하지 않는다. 매번 서버가 app_operator_feature_workspace('blog')(허용된 작업공간이 정확히 하나일 때만)로 정한다.
//   요청에는 작업공간·사람을 고르는 칸이 없어서, 다른 가입자가 어떤 값을 보내도 그 사람 표는 읽히지 않는다.
// - 글은 게시 순간의 사본(app_share_pages.blocks, 결정 C '[다시 게시]')만 보인다. 노트 표는 '휴지통·완전히 지움' 확인에만 읽는다(글은 읽지 않음).
// - 모든 '없음'(블로그 꺼짐·blog 허용 없음·틀린 key·내린 글·노트 휴지통·모양 틀림)은 같은 404 한 모양. 응답에 내부 id·작업공간·노트·사람 정보를 넣지 않는다.
// - 사진은 그 글 페이지 소속으로 기록된 사진(app_share_page_media)만 짧게 서명한다(링크 길과 같은 코드).
// - 넣은 기록 블록과 그 id는 사본에 남아 있어도 답에 싣지 않는다(옛 판 화면이 만든 사본까지, _shared/ed-schema.mjs publicValue).
import { publicValue } from "../_shared/ed-schema.mjs";

export type BlogRow = { id: string; workspace_id: string; title: string; intro: string | null; enabled: boolean; indexable: boolean };
export type BlogBoardRow = { id: string; blog_id: string; name: string; sort: number; public_key: string };
export type BlogPostRow = {
  board_id: string;
  page_id: string;
  note_id: string | null;
  public_key: string;
  published_at: string;
  republished_at: string | null;
};
export type BlogPageRow = { id: string; title: string; blocks: unknown; status: string };
export type BlogNoteRow = { id: string; deleted_at: string | null };
// 목록은 blocks 없이(제목·상태만) 읽으므로 blocks는 있을 수도 없을 수도 있다. 글 한 편은 늘 blocks까지 읽는다.
type PageLike = Omit<BlogPageRow, "blocks"> & { blocks?: unknown };
// 서버 키로 읽는 범위. 각 질의는 앞 질의가 돌려준 id로만 좁힌다(블로그 → 게시판 → 글 → 페이지·노트).
export type BlogReader = {
  workspace(): Promise<string | null>;
  blogByWorkspace(workspaceId: string): Promise<BlogRow | null>;
  boardsForBlog(blogId: string): Promise<BlogBoardRow[]>;
  postsForBoards(boardIds: string[]): Promise<BlogPostRow[]>;
  postByKey(key: string): Promise<BlogPostRow | null>;
  pagesByIds(ids: string[]): Promise<BlogPageRow[]>;
  // V91-BL1 ②: 목록용 — 제목·상태만(글 사본 blocks는 읽지 않음). 없으면 pagesByIds로 대신한다.
  // 게시된 페이지의 blocks가 배열인 것은 DB 검사(app_share_pages_blocks_check: jsonb_typeof = 'array')가 지킨다.
  pageHeadsByIds?(ids: string[]): Promise<Omit<BlogPageRow, "blocks">[]>;
  notesByIds(ids: string[]): Promise<BlogNoteRow[]>;
  mediaForPage?(pageId: string, ids: string[]): Promise<{ id: string; storage_path: string }[]>;
  signMedia?(path: string, seconds: number): Promise<string | null>;
  // V91-BL1 ②: 여러 사진 주소를 한 번에(저장소 createSignedUrls). 없으면 signMedia를 동시에 부른다. 반환 = 경로 → 주소.
  signMediaMany?(paths: string[], seconds: number): Promise<Map<string, string>>;
};

// BLP2: 한 글의 사진 주소 만들기(링크 길·블로그 길이 함께 씀). 사진 id를 SIGN_BATCH장씩 묶어 묶음마다 기록 한 번(이 페이지 소속만)·
// 서명 한 번(signMediaMany, 저장소 createSignedUrls)으로 받는다. 묶음들은 함께 돈다(사진 120장 = 묶음 2개, 기다림은 한 번).
// 묶는 까닭: 기록 질의는 id 목록이 주소에 들어가 길이가 커지고, 서명도 한 번에 너무 많이 보내지 않게. 반환 = 사진 id → 주소(못 받은 사진은 빠짐).
// 하나라도 실패하면 던진다(부르는 쪽이 사진만 비우고 글은 그대로 보여 줌).
export const SIGN_BATCH = 100;
type PhotoSigner = Pick<BlogReader, "mediaForPage" | "signMedia" | "signMediaMany">;
export async function signPhotos(reader: PhotoSigner, pageId: string, ids: string[], seconds: number): Promise<Record<string, string>> {
  const media: Record<string, string> = {};
  if (!ids.length || !reader.mediaForPage || !(reader.signMediaMany || reader.signMedia)) return media;
  const batches: string[][] = [];
  for (let i = 0; i < ids.length; i += SIGN_BATCH) batches.push(ids.slice(i, i + SIGN_BATCH));
  const parts = await Promise.all(batches.map(async (batch) => {
    const rows = (await reader.mediaForPage!(pageId, batch)).filter((row) => batch.includes(row.id) && typeof row.storage_path === "string");
    const signed = reader.signMediaMany
      ? await reader.signMediaMany(rows.map((r) => r.storage_path), seconds)
      : new Map((await Promise.all(rows.map(async (r) => [r.storage_path, await reader.signMedia!(r.storage_path, seconds)] as const)))
        .filter((e): e is readonly [string, string] => typeof e[1] === "string"));
    return rows.map((row) => [row.id, signed.get(row.storage_path)] as const);
  }));
  for (const part of parts) for (const [id, url] of part) if (typeof url === "string") media[id] = url;
  return media;
}

export const BLOG_KEY = /^[0-9a-f]{10}$/;
export const BLOG_PAGE_SIZE = 30;
export const BLOG_MAX_PAGE = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type BlogRequest =
  | { kind: "home" }
  | { kind: "board"; board: string; page: number }
  | { kind: "post"; post: string; mode?: "preview" | "image" };

// 받는 모양: {blog:"home"} · {blog:"board", board:"<key>", page?:정수} · {blog:"post", post:"<key>"}. 그 밖은 null(→ 같은 404).
export function parseBlogRequest(o: Record<string, unknown>): BlogRequest | null {
  const keys = Object.keys(o).sort().join(",");
  if (o.blog === "home" && keys === "blog") return { kind: "home" };
  if (o.blog === "board" && (keys === "blog,board" || keys === "blog,board,page")) {
    if (typeof o.board !== "string" || !BLOG_KEY.test(o.board)) return null;
    const page = Object.hasOwn(o, "page") ? o.page : 0;
    if (typeof page !== "number" || !Number.isInteger(page) || page < 0 || page > BLOG_MAX_PAGE) return null;
    return { kind: "board", board: o.board, page };
  }
  if (o.blog === "post" && keys === "blog,post") {
    if (typeof o.post !== "string" || !BLOG_KEY.test(o.post)) return null;
    return { kind: "post", post: o.post };
  }
  return null;
}

// 게시일은 서울 날짜(YYYY-MM-DD).
export function seoulDate(value: string | null): string | null {
  if (typeof value !== "string") return null;
  const t = Date.parse(value);
  if (!Number.isFinite(t)) return null;
  return new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

const clip = (s: unknown, n: number) => typeof s === "string" ? [...s.trim()].slice(0, n).join("") : "";

// preview: 링크 미리보기 전용 결과(핸들러 안에서만 쓰고 밖으로 나가지 않는다): 제목·글 블록(첫머리 글자용)·첫 사진의 저장 경로.
export type BlogResult =
  | { status: 200; body: Record<string, unknown>; preview?: { title: string; blocks: unknown[]; path: string | null } }
  | { status: 404 };
const NONE: BlogResult = { status: 404 };

export async function readBlog(
  reader: BlogReader,
  req: BlogRequest,
  photos: { ids(blocks: unknown[]): string[]; seconds: number; log(code: string): void },
): Promise<BlogResult> {
  // V91-BL1 ②: 글 요청은 key 한 줄 찾기를 작업공간 확인과 함께 시작한다(차례로 기다리지 않음). 결과는 블로그·게시판 확인을 다 거친 뒤에만 쓴다.
  // 실패는 기다리는 곳에서 그대로 던진다(먼저 404로 끝나도 처리 안 된 실패가 남지 않게 잡아 둠).
  const pending = req.kind === "post" ? reader.postByKey(req.post).then((v) => ({ v }), (e) => ({ e })) : null;
  const foundPost = async () => {
    const r = await pending!;
    if ("e" in r) throw r.e;
    return r.v;
  };
  const ws = await reader.workspace();
  if (typeof ws !== "string" || !UUID.test(ws)) return NONE;
  const blog = await reader.blogByWorkspace(ws);
  if (!blog || blog.workspace_id !== ws || blog.enabled !== true || typeof blog.id !== "string") return NONE;
  const boards = (await reader.boardsForBlog(blog.id))
    .filter((b) => b && b.blog_id === blog.id && typeof b.public_key === "string" && BLOG_KEY.test(b.public_key))
    .sort((a, b) => (a.sort - b.sort) || String(a.name).localeCompare(String(b.name)));
  const boardById = new Map(boards.map((b) => [b.id, b]));
  const head = { title: clip(blog.title, 60), indexable: blog.indexable === true };

  // 보이는 글: 이 블로그 게시판 소속 + 페이지 게시됨(내림·휴지통이면 draft·archived) + 짝 노트가 있고 휴지통 아님.
  // V91-BL1 ②: 페이지 줄과 노트 줄은 서로 기다리지 않고 함께 묻는다. 목록(full=false)은 글 사본(blocks)을 읽지 않는다.
  type Shown = { post: BlogPostRow; page: PageLike };
  const visible = async (posts: BlogPostRow[], full: boolean): Promise<Shown[]> => {
    const own = posts.filter((p) => p && boardById.has(p.board_id) && typeof p.page_id === "string" && UUID.test(p.page_id)
      && typeof p.note_id === "string" && UUID.test(p.note_id) && typeof p.public_key === "string" && BLOG_KEY.test(p.public_key));
    if (!own.length) return [];
    const pageIds = [...new Set(own.map((p) => p.page_id))], noteIds = [...new Set(own.map((p) => p.note_id!))];
    const pageAsk: Promise<PageLike[]> = full || !reader.pageHeadsByIds ? reader.pagesByIds(pageIds) : reader.pageHeadsByIds(pageIds);
    const [pageRows, noteRows] = await Promise.all([pageAsk, reader.notesByIds(noteIds)]);
    const pages = new Map(pageRows.map((p) => [p.id, p]));
    const notes = new Map(noteRows.map((n) => [n.id, n]));
    const out: Shown[] = [];
    for (const post of own) {
      const page = pages.get(post.page_id), note = notes.get(post.note_id!);
      if (!page || page.id !== post.page_id || page.status !== "published" || typeof page.title !== "string") continue;
      if (full && !Array.isArray(page.blocks)) continue;
      if (!note || note.id !== post.note_id || note.deleted_at !== null) continue;
      out.push({ post, page });
    }
    return out.sort((a, b) => Date.parse(b.post.published_at) - Date.parse(a.post.published_at));
  };
  // 게시판 목록(글 수) + 보이는 글 전체. 화면 머리·게시판 칸은 어느 요청에서나 이것 하나로 그린다(글·게시판 화면도 첫 화면을 따로 묻지 않음).
  const lists = async () => {
    const shown = boards.length ? await visible(await reader.postsForBoards(boards.map((b) => b.id)), false) : [];
    const count = new Map<string, number>();
    for (const { post } of shown) count.set(post.board_id, (count.get(post.board_id) ?? 0) + 1);
    return { shown, boards: boards.map((b) => ({ key: b.public_key, name: clip(b.name, 40), count: count.get(b.id) ?? 0 })) };
  };
  const postsOf = (shown: Shown[], board: BlogBoardRow, page: number) => {
    const mine = shown.filter(({ post }) => post.board_id === board.id), start = page * BLOG_PAGE_SIZE;
    return { posts: mine.slice(start, start + BLOG_PAGE_SIZE).map(({ post, page }) => ({ key: post.public_key, title: clip(page.title, 200), date: seoulDate(post.published_at) })),
      more: mine.length > start + BLOG_PAGE_SIZE };
  };
  const headFull = { ...head, intro: blog.intro ? clip(blog.intro, 120) : null };

  if (req.kind === "home") {
    const { boards: list } = await lists();
    return { status: 200, body: { ok: true, blog: headFull, boards: list } };
  }
  if (req.kind === "board") {
    const board = boards.find((b) => b.public_key === req.board);
    if (!board) return NONE;
    const { shown, boards: list } = await lists();
    return { status: 200, body: { ok: true, blog: headFull, boards: list, board: { key: board.public_key, name: clip(board.name, 40) }, ...postsOf(shown, board, req.page) } };
  }
  // 글: 틀린·남의 key는 페이지·노트 표에 닿기 전에 같은 404(위에서 먼저 물어 둔 key 한 줄만 확인).
  const found = await foundPost();
  if (!found || found.public_key !== req.post || !boardById.has(found.board_id)) return NONE;
  if (req.mode) {
    const [one] = await visible([found], true);
    if (!one) return NONE;
    const blocks = one.page.blocks as unknown[];
    // BLOG 미리보기: 같은 '보이는 글' 검사를 거친 글만. 사진은 이 글 페이지 소속 기록의 첫 사진 한 장의 저장 경로만(주소 발급·글 사진 전체 서명 없음).
    let path: string | null = null;
    const ordered = reader.mediaForPage ? photos.ids(blocks) : [];
    if (ordered.length) {
      try {
        const rows = await reader.mediaForPage!(one.page.id, ordered.slice(0, SIGN_BATCH));
        for (const id of ordered) {
          const row = rows.find((r) => r.id === id && typeof r.storage_path === "string" && r.storage_path.length > 0);
          if (row) { path = row.storage_path; break; }
        }
      } catch { photos.log("blog_media_unavailable"); }
    }
    return { status: 200, body: { ok: true }, preview: { title: clip(one.page.title, 200), blocks, path } };
  }
  // 글 본문(이 글 하나의 사본 + 사진 서명)과 화면 칸(게시판 목록·이 게시판 글 목록)을 함께 준비한다.
  const media: Record<string, string> = {};
  const body = async () => {
    const [one] = await visible([found], true);
    if (!one) return null;
    const blocks = one.page.blocks as unknown[];
    const ids = reader.mediaForPage && (reader.signMediaMany || reader.signMedia) ? photos.ids(blocks) : [];
    if (ids.length) {
      try { Object.assign(media, await signPhotos(reader, one.page.id, ids, photos.seconds)); }
      catch { photos.log("blog_media_unavailable"); }
    }
    return { one, blocks, ids };
  };
  const [got, all] = await Promise.all([body(), lists()]);
  if (!got) return NONE;
  const { one, blocks, ids } = got;
  const board = boardById.get(one.post.board_id)!;
  return { status: 200, body: { ok: true, blog: headFull, boards: all.boards, board: { key: board.public_key, name: clip(board.name, 40) },
    post: { key: one.post.public_key, title: clip(one.page.title, 200), date: seoulDate(one.post.published_at),
      updated: seoulDate(one.post.republished_at), blocks: publicValue(blocks) },
    list: postsOf(all.shown, board, 0),
    ...(ids.length ? { media } : {}) } };
}
