import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { createClient } from "npm:@supabase/supabase-js@2";
import { createShareMediaHandler, type MediaRow } from "./handler.ts";
import { withWebCors } from "../_shared/web-cors.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절). 코드에서도 로그인을 다시 확인한다.
// 소유 확인·사진 기록 읽기·쓰기는 호출자의 로그인 토큰으로 DB(owner RLS)가 한다. 서버 키는 비공개 버킷 읽기·쓰기에만 쓴다.
// 예외 하나(보드 링크 공유, docs/design/board-share-security.md 4절): 사본 표(app_board_share_pages) 넣기·고치기만 서버 키로 한다 — 화면이 사본을 직접 쓸 수 없게 그 표에는 authenticated 쓰기 권한이 없다.
const URL = Deno.env.get("SUPABASE_URL")!;
const BUCKET = "share-page-media";
const admin = createClient(URL, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const asUser = (token: string) => createClient(URL, Deno.env.get("SUPABASE_ANON_KEY")!, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: { Authorization: `Bearer ${token}` } },
});

Deno.serve(withWebCors(createShareMediaHandler({
  async userId(token) {
    const { data, error } = await admin.auth.getUser(token);
    return error || !data.user || isDelegatedToken(token) ? null : data.user.id;
  },
  async pageWorkspace(token, pageId) {
    const { data, error } = await asUser(token).from("app_share_pages").select("workspace_id").eq("id", pageId).maybeSingle();
    if (error) throw new Error("page lookup failed");
    return data ? String(data.workspace_id) : null;
  },
  async insertRow(token, row) {
    const { error } = await asUser(token).from("app_share_page_media").insert(row);
    return !error;
  },
  async rowsFor(token, pageId, ids) {
    if (!ids.length) return [];
    const { data, error } = await asUser(token).from("app_share_page_media").select("id,page_id,storage_path").eq("page_id", pageId).in("id", ids);
    if (error) throw new Error("media lookup failed");
    return (data || []) as MediaRow[];
  },
  async rowById(token, id) {
    const { data, error } = await asUser(token).from("app_share_page_media").select("id,page_id,storage_path").eq("id", id).maybeSingle();
    if (error) throw new Error("media lookup failed");
    return (data as MediaRow | null) ?? null;
  },
  async deleteRow(token, id) {
    const { error } = await asUser(token).from("app_share_page_media").delete().eq("id", id);
    return !error;
  },
  async pageBlocks(token, pageId) {
    const { data, error } = await asUser(token).from("app_share_pages").select("blocks").eq("id", pageId).maybeSingle();
    if (error) throw new Error("page lookup failed");
    return data ? (Array.isArray(data.blocks) ? data.blocks : []) : null;
  },
  async rowsForPage(token, pageId, limit) {
    const { data, error } = await asUser(token).from("app_share_page_media").select("id,page_id,storage_path").eq("page_id", pageId).order("created_at").limit(limit);
    if (error) throw new Error("media lookup failed");
    return (data || []) as MediaRow[];
  },
  async putFile(path, bytes) {
    const { error } = await admin.storage.from(BUCKET).upload(path, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: "300" });
    return !error;
  },
  async removeFile(path) {
    // 이미 없는 파일은 오류 없이 빈 목록으로 끝난다(다시 지워도 같은 결과).
    const { error } = await admin.storage.from(BUCKET).remove([path]);
    return !error;
  },
  async listFiles(folder) {
    // 이 페이지 폴더만(folder는 handler가 확인한 page_id). 한 번 1000개까지, handler가 빌 때까지 다시 읽는다.
    const { data, error } = await admin.storage.from(BUCKET).list(folder, { limit: 1000 });
    return error || !data ? null : data.map((f) => String(f.name));
  },
  async trashedPage(token, pageId) {
    // 소유자의 휴지통 목록(DB 함수 app_trash_list, 소유자만 행을 받는다)에 이 페이지가 있을 때만 완전 삭제를 이어간다.
    const { data, error } = await asUser(token).rpc("app_trash_list", { p_kind: "share_page" });
    if (error) throw new Error("trash lookup failed");
    return Array.isArray(data) && data.some((row: { id?: unknown }) => row && row.id === pageId);
  },
  async deletePage(token, pageId) {
    // DB 함수 app_trash_purge(사용자 토큰): 소유자의 휴지통 페이지만 지운다. 사진 기록이 남아 있으면 DB가 거절한다. 링크·사진 기록은 FK on delete cascade.
    const { data, error } = await asUser(token).rpc("app_trash_purge", { p_kind: "share_page", p_id: pageId });
    if (error) {
      if (/TRASH_NOT_FOUND/.test(String(error.message))) return 0;
      throw new Error("page purge failed");
    }
    return data && data.ok === true ? 1 : 0;
  },
  // 보드 링크 공유(docs/design/board-share-security.md): 원본 읽기·공유 페이지·링크 쓰기는 호출자 토큰(owner RLS)으로만.
  // 서버 키는 사본 표(app_board_share_pages — 화면에는 쓰기 권한이 없다)의 넣기·고치기에만 쓴다.
  board: {
    // 운영자 작업공간 전용: 호출자 토큰으로 서버 허용 표의 내 기능 목록을 읽는다(화면이 보낸 값이 아님). 'full_app'이 없거나 못 읽으면 거절.
    async allowed(token) {
      const { data, error } = await asUser(token).rpc("app_my_features");
      return !error && Array.isArray(data) && data.includes("full_app");
    },
    async boardRow(token, boardId) {
      const { data, error } = await asUser(token).from("app_note_boards").select("workspace_id,name,bg").eq("id", boardId).maybeSingle();
      if (error) throw new Error("board lookup failed");
      return data ? { workspace_id: String(data.workspace_id), name: String(data.name), bg: data.bg ?? null } : null;
    },
    async source(token, workspaceId, boardId) {
      const db = asUser(token);
      // 노트는 머리 칸만 고른다. 본문 칸(raw_text·doc)은 읽지 않고, '본문이 빈 노트'는 DB에 빈 것만 물어 번호만 받는다.
      const onBoard = `metadata->boards->${boardId}`;
      // 끝까지 읽는다: PostgREST는 답 하나를 1,000줄에서 말없이 자른다(limit을 크게 줘도). 한도(LIMITS)를 넘은 것이 보이면 멈춘다(buildBoard가 too_big으로 알린다).
      const PAGE = 1000;
      const every = async (max: number, page: (from: number, to: number) => PromiseLike<{ data: any[] | null; error: unknown }>) => {
        const data: any[] = [];
        while (data.length <= max) {
          const got = await page(data.length, data.length + PAGE - 1);
          if (got.error) return { data: null, error: got.error };
          data.push(...(got.data || []));
          if ((got.data || []).length < PAGE) break;
        }
        return { data, error: null };
      };
      const [texts, links, notes, empty, locks] = await Promise.all([
        every(3000, (from, to) => db.from("app_note_board_texts").select("id,body,x,y,w,h,parent_id,parent_note,ord,side,kind,color,shape,font,collapsed,pinned,z,stroke,stroke_w,dash,alpha,bold,align,ink,created_at")
          .eq("workspace_id", workspaceId).eq("board_id", boardId).order("id").range(from, to)),
        every(5000, (from, to) => db.from("app_note_board_links").select("id,from_note,to_note,from_text,to_text,from_side,to_side,shape,dash,ends,label,bend_x,bend_y,from_x,from_y,to_x,to_y,color,width,created_at")
          .eq("workspace_id", workspaceId).eq("board_id", boardId).order("id").range(from, to)),
        every(3000, (from, to) => db.from("app_notes").select("id,kind,title,metadata,attachments,deleted_at,archived_at,created_at")
          .eq("workspace_id", workspaceId).not(onBoard, "is", null).order("id").range(from, to)),
        every(3000, (from, to) => db.from("app_notes").select("id").eq("workspace_id", workspaceId).not(onBoard, "is", null).eq("raw_text", "").order("id").range(from, to)),
        db.rpc("app_lock_note_folders"),
      ]);
      // 하나라도 못 읽으면 공유하지 않는다(잠금 목록을 못 읽은 채 제목을 내보내지 않게).
      if (texts.error || links.error || notes.error || empty.error || locks.error || !locks.data || typeof locks.data !== "object") throw new Error("board source failed");
      return { texts: texts.data || [], links: links.data || [], notes: notes.data || [], emptyBody: (empty.data || []).map((r: { id: string }) => String(r.id)), locks: locks.data };
    },
    async pair(token, boardId) {
      const { data, error } = await asUser(token).from("app_board_share_pages").select("page_id,taken_at,source_hash,views").eq("board_id", boardId).maybeSingle();
      if (error) throw new Error("board pair lookup failed");
      return data ? { page_id: String(data.page_id), taken_at: data.taken_at ?? null, source_hash: data.source_hash ?? null, views: Number(data.views) || 0 } : null;
    },
    async createPage(token, workspaceId, title) {
      const { data, error } = await asUser(token).from("app_share_pages").insert({ workspace_id: workspaceId, title, blocks: [], status: "draft" }).select("id").maybeSingle();
      return error || !data ? null : String(data.id);
    },
    async setPage(token, pageId, patch) {
      const { data, error } = await asUser(token).from("app_share_pages").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", pageId).select("id");
      return !error && Array.isArray(data) && data.length === 1;
    },
    async link(token, pageId) {
      const { data, error } = await asUser(token).from("app_share_page_links").select("id,token").eq("page_id", pageId).order("created_at").limit(1).maybeSingle();
      if (error) throw new Error("link lookup failed");
      return data ? { id: String(data.id), token: String(data.token) } : null;
    },
    async createLink(token, workspaceId, pageId) {
      const { data, error } = await asUser(token).from("app_share_page_links").insert({ workspace_id: workspaceId, page_id: pageId, label: "보드" }).select("id,token").maybeSingle();
      return error || !data ? null : { id: String(data.id), token: String(data.token) };
    },
    async setLink(token, linkId, expiresAt) {
      const { data, error } = await asUser(token).from("app_share_page_links").update({ expires_at: expiresAt, disabled_at: null }).eq("id", linkId).select("id");
      return !error && Array.isArray(data) && data.length === 1;
    },
    async pairInsert(row) {
      const { error } = await admin.from("app_board_share_pages").insert(row);
      return !error;
    },
    async pairUpdate(pageId, patch) {
      const { error } = await admin.from("app_board_share_pages").update(patch).eq("page_id", pageId);
      return !error;
    },
  },
  async signFile(path, seconds) {
    const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(path, seconds);
    return error || !data ? null : data.signedUrl;
  },
})));
