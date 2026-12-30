import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";
import { createDriveUpload, UploadError } from "../_shared/drive-upload.ts";
import type { UploadAdmin, UploadLog } from "../_shared/drive-upload.ts";
import {createOcrHandler, NOTE_FILES_FOLDER} from "./ocr.ts";
import { attachmentFolder, validateFiles } from "./attach-common.ts";
import { createMcpAttachHandler } from "./mcp-attach.ts";
import type { McpAttachEnv } from "./mcp-attach.ts";
import { createMcpPhotoHandler } from "./mcp-photo.ts";
import { createNoteDeleteHandler } from "./note-delete.ts";
import { createPhotoHandler } from "./photo.ts";
import { createPhotoPruneHandler } from "./photo-prune.ts";
import { readMultipartForm } from "../_shared/multipart.ts";
import type {OcrUser} from "./ocr.ts";

const ATTACHMENT_GUARD_MAX = 4000;
// 같은 노트 동시 올리기(요청 3669): 저장 직전 그사이 같은 노트의 첨부·판이 바뀌었으면(다른 올리기가 먼저 저장) 노트를 다시 읽어
// 이번 첨부를 그 뒤에 붙여 다시 저장한다. 그 횟수의 상한. 휴지통으로 갔거나 종류가 바뀐 노트는 다시 저장하지 않는다(그대로 note_changed).
const NOTE_SAVE_RETRIES = 3;
const cors = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8" },
  });
type Attachment = {
  drive_file_id: string;
  file_name: string;
  mime_type: string;
  size_bytes: number;
  taken_at?: string;
};
// TODAYPHOTO(요청 #4377): 사진을 찍은 때(앱이 원본 EXIF·파일 시각에서 꺼낸 ISO 시각). 파일마다 한 값(같은 순서, 개수가 다르면 모두 버림).
// 틀린 값·1990년 전·내일 뒤 시각은 저장하지 않고 올리기는 그대로 한다(찍은 때는 '오늘 사진' 고르기에만 쓰는 보조 값).
const TAKEN_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;
export function takenTimes(values: unknown[], count: number, now = Date.now()): (string | null)[] {
  const out: (string | null)[] = Array.from({ length: count }, () => null);
  if (values.length !== count) return out;
  values.forEach((v, i) => {
    if (typeof v !== "string" || v.length > 40 || !TAKEN_ISO.test(v)) return;
    const ms = Date.parse(v);
    if (Number.isFinite(ms) && ms >= Date.UTC(1990, 0, 1) && ms <= now + 86400000) out[i] = new Date(ms).toISOString();
  });
  return out;
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// NOTE-파일붙이기: files attached to a note (kind=note) go into this folder inside the private "Web2 바구니" root, not into
// 자료실 (the library list reads app_documents only, so these files never show there). The folder is chosen here from the
// stored row's kind, never from the request. A shared folder is refused before any upload (ensurePrivateChildFolder).
// The size/name checks and the folder choice live in attach-common.ts so the Claude attach path (mcp-attach.ts) uses the same ones.
export {NOTE_FILES_FOLDER};
const characters = (text: string) => [...text].length;
// PC-끌어놓기세칸 ①(사용자 결정 2026-11-30, docs/design/approved/pc-drop-three-slots.md): 새 행(note_id 없음)을 만들 때만 "dest"로 보낼 곳을 고른다.
// 허용 목록: forget(잊지 말기 — kind 기본값 basket, 칸이 없을 때와 같음) · note(새 노트 kind=note, 파일은 '노트 첨부').
// '잡동사니'(자료실 받는 폴더)는 이 함수가 아니라 자료실 길(library-files receive=required)이 받는다. 그 밖의 값·note_id·place와 함께 오면 거절.
const DESTS = new Set(["forget", "note"]);
const NOTE_TITLE_MAX = 200;
// 노트 제목: 보낸 제목(한 줄 1~200자)이 있으면 그대로, 없으면 글 첫 줄(머리표 '#' 뺌) → 첫 파일 이름(app/basket-data.js noteTitleFromText와 같은 규칙).
export function dropNoteTitle(title: FormDataEntryValue | null, rawText: string, files: File[]): string | null {
  if (title !== null) {
    if (typeof title !== "string" || /[\r\n]/.test(title) || !title.trim() || characters(title) > NOTE_TITLE_MAX) return null;
    return title;
  }
  const line = rawText.split(/\r?\n/).map((v) => v.trim()).find(Boolean)?.replace(/^#{1,6}\s+/, "") ||
    files[0]?.name || "";
  const cut = [...line].slice(0, NOTE_TITLE_MAX).join("").trim();
  return cut || null;
}

export function createBasketHandler(
  admin: UploadAdmin,
  options: { fetch?: typeof fetch; log?: UploadLog; userClient?:(authorization:string)=>OcrUser; env?: McpAttachEnv } = {},
) {
  const log = options.log ?? ((code: string) => console.error(code));
  const drive = createDriveUpload(admin, { ...options, log });
  const ocr=createOcrHandler(admin,{...options,log});
  const noteDelete = createNoteDeleteHandler(admin, { ...options, log });
  const photo = createPhotoHandler(admin, { ...options, log });
  const photoPrune = createPhotoPruneHandler(admin, { ...options, log });
  const mcpAttach = createMcpAttachHandler(admin, { fetch: options.fetch, log, env: options.env });
  const mcpPhoto = createMcpPhotoHandler(admin, { log });
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
    let token = "";
    const uploaded: string[] = [];
    let saved = false;
    let stage = "auth";
    let savingNoteId = "";
    let workspaceId = "";
    let saveFailureConfirmed = false;
    try {
      // MCP-Claude쓰기 ③: the only path that takes a delegated (Claude) key. It does its own checks (delegated key only →
      // Auth userinfo → DB gate with the same key) before any service-key or Drive request; every other action below still refuses it.
      if (new URL(req.url).searchParams.get("action") === "mcp-attach") return await mcpAttach(req);
      // Photo file from the owner's own PC bot: no login key here, only a single-use upload ticket the DB gate issued (mcp-photo.ts).
      if (new URL(req.url).searchParams.get("action") === "mcp-photo") return await mcpPhoto(req);
      // Same Web2 authentication path as library-files: JWT verified by Supabase Auth, not decoded locally.
      const match = (req.headers.get("Authorization") || "").match(
        /^Bearer\s+(\S+)$/i,
      );
      if (!match) throw new UploadError(401, "session_required", "auth");
      const { data, error } = await admin.auth.getUser(match[1]);
      if (error && ![400, 401, 403, 404].includes(Number(error.status))) {
        throw new UploadError(503, "auth_unavailable", "auth");
      }
      if (error || !data.user) {
        throw new UploadError(401, "session_required", "auth");
      }
      if (isDelegatedToken(match[1])) throw new UploadError(401, "session_required", "auth");
      if (!["GET","POST"].includes(req.method)) return json({ error: "GET/POST only" }, 405);
      stage = "authorize";
      const { data: member, error: memberError } = await admin.from(
        "app_workspace_members",
      ).select("workspace_id,role")
        .eq("user_id", data.user.id).maybeSingle();
      if (memberError) {
        throw new UploadError(503, "authorize_unavailable", stage);
      }
      if (member?.role !== "owner") {
        throw new UploadError(403, "forbidden", stage);
      }
      workspaceId = member.workspace_id;
      if (
        req.method === "POST" &&
        new URL(req.url).searchParams.get("action") === "note-delete"
      ) return await noteDelete(req, workspaceId, `Bearer ${match[1]}`);
      if (
        req.method === "POST" &&
        ["photo-prune", "photo-orphans"].includes(
          new URL(req.url).searchParams.get("action") || "",
        )
      ) return await photoPrune(req, workspaceId);
      if (
        req.method === "GET" &&
        ["photo", "media"].includes(
          new URL(req.url).searchParams.get("action") || "",
        )
      ) return await photo(req, workspaceId, `Bearer ${match[1]}`);
      if(req.method==="GET" || req.headers.get("content-type")?.split(";")[0].trim().toLowerCase()==="application/json"){
        return await ocr(req,workspaceId,`Bearer ${match[1]}`);
      }
      stage = "request";
      let form: FormData;
      try {
        // Not req.formData(): Deno cuts quoted file names at ';' and '=' (see _shared/multipart.ts).
        form = await readMultipartForm(req);
      } catch {
        throw new UploadError(400, "invalid_request", stage);
      }
      const files = validateFiles(form.getAll("file"));
      const taken = takenTimes(form.getAll("taken_at"), files.length);
      const noteId = form.get("note_id");
      if (
        noteId !== null && (typeof noteId !== "string" || !uuid.test(noteId))
      ) {
        throw new UploadError(400, "note_id_invalid", "validate");
      }
      // S71-49 NOTE-보드사진: "place=board" asks for the board photo folder. It is only a wish about which of this caller's own
      // app folders to use; the folder itself is found by the server (boardPhotoFolder), and any folder id in the request is never read.
      const place = form.get("place");
      // BOARD-파일바로: "place=board_file" is the same wish for a board file that is not a photo ("보드에서 올린 파일").
      if (place !== null && place !== "board" && place !== "board_file") {
        throw new UploadError(400, "place_invalid", "validate");
      }
      const destRaw = form.get("dest");
      if (
        destRaw !== null &&
        (typeof destRaw !== "string" || !DESTS.has(destRaw) || noteId !== null || place !== null)
      ) throw new UploadError(400, "dest_invalid", "validate");
      const dest = destRaw === "note" ? "note" : "forget";
      let newTitle: string | null = null;
      let rawText = "";
      let previous: Attachment[] = [];
      let updatedAt = "";
      let noteKind = "";
      // TRASH-다른삭제 5단계: 서버 키는 RLS(휴지통 숨김 정책)를 건너뛰므로 휴지통 노트(deleted_at 있음)에는 첨부를 올리지 않는다.
      // DB 적용 전에는 deleted_at 칸이 없어 42703으로 거절되므로, 그때만 거르기 없이 한 번 더 읽는다. 첫 읽기와 저장 직전 다시 읽기(요청 3669)가 이 한 길을 쓴다.
      const readNote = async () => {
        const lookup = (live: boolean) => {
          const query = admin.from("app_notes").select(
            "id,kind,attachments,updated_at",
          ).eq("id", noteId!).eq("workspace_id", member.workspace_id);
          return (live ? query.is("deleted_at", null) : query).maybeSingle();
        };
        const found = await lookup(true);
        return found.error?.code === "42703" ? await lookup(false) : found;
      };
      if (noteId) {
        stage = "note_lookup";
        const found = await readNote();
        const { data: note, error } = found;
        if (error) throw new UploadError(503, "note_lookup_failed", stage);
        if (!note) throw new UploadError(404, "note_not_found", stage);
        if (
          !Array.isArray(note.attachments) ||
          typeof note.updated_at !== "string"
        ) throw new UploadError(409, "note_state_invalid", stage);
        previous = note.attachments;
        updatedAt = note.updated_at;
        noteKind = typeof note.kind === "string" ? note.kind : "";
      } else {
        const raw = form.get("raw_text");
        if (raw !== null && typeof raw !== "string") {
          throw new UploadError(400, "raw_text_invalid", "validate");
        }
        rawText = raw || "";
        if (characters(rawText) > 20000) {
          throw new UploadError(400, "raw_text_too_long", "validate");
        }
        if (dest === "note") {
          newTitle = dropNoteTitle(form.get("title"), rawText, files);
          if (!newTitle) throw new UploadError(400, "title_invalid", "validate");
          noteKind = "note";
        }
      }
      const seen = new Set(previous.map((a) => a.drive_file_id));
      if (seen.size !== previous.length) {
        throw new UploadError(409, "duplicate_attachment", "validate");
      }
      stage = "drive_token";
      token = await drive.driveToken(member.workspace_id);
      stage = "drive_folder";
      // The update CAS below (updated_at + attachments) refuses the save if the row changed kind after this read.
      // A board photo (place=board on a note) goes to "보드 사진" inside the top app folder; when that folder cannot be used
      // (top app folder not known yet, gone, or not private) it stays in "노트 첨부" as before.
      const folder = await attachmentFolder(drive, member.workspace_id, token, noteKind, place as string | null);
      let attachments = [...previous];
      for (const [index, file] of files.entries()) {
        stage = "drive_upload";
        const fileId = await drive.upload(file, folder, token);
        // Never delete a pre-existing ID, even if an unexpected Drive response repeats it.
        if (seen.has(fileId)) {
          throw new UploadError(409, "duplicate_attachment", "drive_upload");
        }
        uploaded.push(fileId);
        seen.add(fileId);
        attachments.push({
          drive_file_id: fileId,
          file_name: file.name,
          mime_type: file.type || "application/octet-stream",
          size_bytes: file.size,
          ...(taken[index] ? { taken_at: taken[index]! } : {}),
        });
      }
      stage = "note_save";
      savingNoteId = noteId || crypto.randomUUID();
      // 올리는 사이 노트가 휴지통으로 갔다면(deleted_at) 저장하지 않는다(note_changed). 칸이 없을 때(42703)만 거르기 없이 다시 시도한다.
      let base = previous, baseAt = updatedAt;
      const saveOnce = async () => {
        const run = (live: boolean) => {
          let query = admin.from("app_notes").update({
            attachments,
            updated_at: new Date().toISOString(),
          })
            .eq("id", noteId!).eq("workspace_id", member.workspace_id).eq(
              "updated_at",
              baseAt,
            );
          // 첨부 목록이 그대로일 때만 저장하는 두 번째 보호선. 목록 전체가 요청 주소에 실리므로 첨부가 아주 많은 노트(상한이 없어짐)에서는
          // 주소가 너무 길어져 저장이 막힌다 — 그 경우만 위 updated_at 비교(노트가 바뀌면 달라짐)와 휴지통 확인으로 지킨다.
          const guard = JSON.stringify(base);
          if (guard.length <= ATTACHMENT_GUARD_MAX) query = query.eq("attachments", guard);
          return (live ? query.is("deleted_at", null) : query).select("id")
            .maybeSingle();
        };
        const first = await run(true);
        return first.error?.code === "42703" ? await run(false) : first;
      };
      // 요청 3669: 저장이 '그사이 바뀜'(행 없음)이면 노트를 다시 읽는다. 아직 휴지통 밖이고 종류가 같으면, 그때의 첨부 목록 뒤에 이번 첨부를 붙여
      // 그 판(updated_at·첨부 목록)으로 다시 저장한다 — 다른 올리기가 먼저 넣은 첨부도, 그사이 뺀 첨부도 그대로 둔다(되살리지 않음).
      // 글(제목·본문)은 이 저장이 건드리지 않으므로 글의 판 충돌 보호(화면 저장의 updated_at 비교)는 그대로다.
      const mine = () => attachments.slice(base.length);
      const saveExisting = async () => {
        for (let turn = 0; ; turn++) {
          const result = await saveOnce();
          if (result.error || result.data || turn >= NOTE_SAVE_RETRIES) return result;
          const again = await readNote();
          const now = again.data;
          if (
            again.error || !now || !Array.isArray(now.attachments) ||
            typeof now.updated_at !== "string" ||
            (typeof now.kind === "string" ? now.kind : "") !== noteKind
          ) return result;
          const added = mine();
          const ids = new Set(now.attachments.map((a: Attachment) => a?.drive_file_id));
          if (added.some((a) => ids.has(a.drive_file_id))) return result;
          base = now.attachments; baseAt = now.updated_at;
          attachments = [...base, ...added];
        }
      };
      const result = noteId
        ? await saveExisting()
        : await admin.from("app_notes").insert({
          id: savingNoteId,
          workspace_id: member.workspace_id,
          raw_text: rawText,
          attachments,
          ...(newTitle ? { kind: "note", title: newTitle } : {}),
        })
          .select("id").single();
      if (result.error) {
        // SQLSTATE is a completed DB rejection. Transport/5xx gateway errors may still commit later.
        saveFailureConfirmed = /^[0-9A-Z]{5}$/.test(result.error.code || "") ||
          (/^PGRST[0-9]+$/.test(result.error.code || "") &&
            result.status >= 400 && result.status < 500);
        throw new UploadError(500, "note_save_failed", stage);
      }
      if (!result.data) {
        saveFailureConfirmed = result.status >= 200 && result.status < 300;
        throw new UploadError(409, "note_changed", stage);
      }
      saved = true;
      // 요청 3669 2단계: 이번 요청이 붙인 첨부의 id(added) — 같은 노트에 여러 장을 동시에 올리면 화면이 목록 비교로는 제 사진을 가려내지 못한다.
      return json({
        ok: true,
        note_id: result.data.id,
        attachments,
        added: mine().map((a) => a.drive_file_id),
      });
    } catch (error) {
      // A transport error may occur after DB commit. Read back before deleting any uploaded file.
      if (!saved && stage === "note_save" && savingNoteId && uploaded.length) {
        try {
          const { data: current, error: lookupError } = await admin.from(
            "app_notes",
          ).select("id,attachments")
            .eq("id", savingNoteId).eq("workspace_id", workspaceId)
            .maybeSingle();
          if (lookupError) throw lookupError;
          const ids = new Set(
            (current?.attachments || []).map((a: Attachment) =>
              a.drive_file_id
            ),
          );
          if (uploaded.every((id) => ids.has(id))) {
            return json({
              ok: true,
              note_id: current!.id,
              attachments: current!.attachments,
              added: [...uploaded],
            });
          }
          // A partial external mutation is also ambiguous; retain all files for reconciliation.
          if (uploaded.some((id) => ids.has(id)) || !saveFailureConfirmed) {
            throw new Error();
          }
        } catch {
          log("note_save_result_unknown");
          return json({
            error: "저장 결과를 확인하지 못했습니다. 메모를 확인해 주세요.",
            code: "note_save_result_unknown",
            stage: "note_save",
            retryable: false,
            note_id: savingNoteId,
          }, 503);
        }
      }
      if (!saved && token) {
        for (const id of uploaded) await drive.discardUploadedFile(id, token);
      }
      const e = error instanceof UploadError
        ? error
        : new UploadError(500, "internal_error", stage);
      log(e.code);
      return json({
        error: "첨부를 저장하지 못했습니다.",
        code: e.code,
        stage: e.stage,
        retryable: false,
      }, e.status);
    }
  };
}
