// AI 연결로 업무 자료(자료실)에 바로 올리기(설계 docs/design/mcp-claude-write.md 15절, 사용자 요청 2026-12-29).
// mcp-attach.ts가 ① 위임 열쇠만 ② Auth userinfo 확인까지 끝낸 뒤에만 부른다(이 파일은 스스로 요청을 받지 않는다). 첨부와 같은 순서:
//   ③ 같은 열쇠로 DB 쓰기 입구 app_mcp_write(web2_library_add_*) — 문지기·폴더·두 번 올림·상한 확인 + 기록 1행. 거절이면 서버 키·Drive 요청 0건.
//   ④ 서버 키로 owner 확인 → 그 작업공간 Drive 연결 → 자료실 폴더(짝 드라이브 폴더 먼저, 못 쓰면 자료실 맨 위)에 올리기 / 내 소유 파일 복사.
//   ⑤ 서버 키로 app_mcp_library_commit(같은 기록 행으로만 자료 한 줄). 확실히 거절되면 올린 파일을 지운다.
// library-files(화면 올리기)는 위임 열쇠를 지금처럼 401로 거절한다. 자료실 폴더는 만들지 않는다(앱의 기존 길이 맡음 → DRIVE_NOT_READY).
import { UploadError } from "../_shared/drive-upload.ts";
import type { createDriveUpload, UploadLog } from "../_shared/drive-upload.ts";
import { fileNameTitle } from "../_shared/library-file-name.mjs";
import { validateFiles } from "./attach-common.ts";

export const LIBRARY_TOOLS = new Set(["web2_library_add_file", "web2_library_add_drive_file"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const FOLDER_MIME = "application/vnd.google-apps.folder";
// 긴 이름이 먼저(FOLDER_NOT_FOUND 안에 NOT_FOUND가 들어 있다).
const DB_CODES = ["RATE_LIMITED", "DISCONNECTED", "WRITE_OFF", "FOLDER_NOT_FOUND", "AMBIGUOUS", "NOT_FOUND", "CHANGED", "TOO_LARGE", "BAD_INPUT", "NOT_ALLOWED"];

export type LibraryContext = {
  // deno-lint-ignore no-explicit-any
  admin: any;
  drive: ReturnType<typeof createDriveUpload>;
  request: typeof fetch;
  log: UploadLog;
  env: { supabaseUrl: string; anonKey: string };
  token: string;
  userId: string;
  limits: { direct: number; drive: number };
  json: (body: unknown, status?: number) => Response;
  refuse: (status: number, code: string) => Response;
  str: (v: unknown, max: number) => string | null;
  decodeBase64: (text: string) => Uint8Array<ArrayBuffer> | null;
};

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// 내 소유이고 휴지통이 아닌 드라이브 폴더인가(DB에 적힌 짝 폴더·자료실 폴더가 그사이 지워졌을 수 있다).
async function usableFolder(ctx: LibraryContext, id: unknown, driveToken: string): Promise<boolean> {
  if (typeof id !== "string" || !DRIVE_ID.test(id)) return false;
  try {
    const r = await ctx.request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?fields=id,mimeType,ownedByMe,trashed`, {
      headers: auth(driveToken),
      redirect: "error",
    });
    if (r.status === 404) return false;
    if (!r.ok) throw new Error();
    const f = await r.json();
    return f?.id === id && f.mimeType === FOLDER_MIME && f.ownedByMe === true && f.trashed === false;
  } catch {
    throw new UploadError(503, "drive_folder_failed", "drive_folder");
  }
}

// deno-lint-ignore no-explicit-any
export async function addToLibrary(ctx: LibraryContext, tool: string, args: any): Promise<Response> {
  const { refuse, str, admin, drive } = ctx;
  const direct = tool === "web2_library_add_file";
  const need = direct ? ["file_name", "mime_type", "content_base64"] : ["drive_file_id"];
  if (Object.keys(args).some((k) => ![...need, "folder", "title"].includes(k)) || need.some((k) => !(k in args))) return refuse(400, "BAD_INPUT");
  const folder = args.folder === undefined ? null : str(args.folder, 500);
  const title = args.title === undefined ? null : str(args.title, 200);
  if ((args.folder !== undefined && !folder) || (args.title !== undefined && !title)) return refuse(400, "BAD_INPUT");
  let file: File | null = null, driveFileId = "", source = "";
  if (direct) {
    const name = str(args.file_name, 255)?.normalize("NFC"), mime = str(args.mime_type, 255);
    if (!name || /[/\\]/.test(name) || !mime || typeof args.content_base64 !== "string") return refuse(400, "BAD_INPUT");
    if (args.content_base64.length > Math.ceil(ctx.limits.direct / 3) * 4) return refuse(413, "TOO_LARGE");
    const bytes = ctx.decodeBase64(args.content_base64);
    if (!bytes || !bytes.length) return refuse(400, "BAD_INPUT");
    if (bytes.length > ctx.limits.direct) return refuse(413, "TOO_LARGE");
    file = new File([bytes], name, { type: mime });
    try { validateFiles([file]); } catch { return refuse(400, "BAD_INPUT"); }
    const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    source = "sha256:" + Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join("");
  } else {
    if (typeof args.drive_file_id !== "string" || !/^[A-Za-z0-9_-]{10,255}$/.test(args.drive_file_id)) return refuse(400, "BAD_INPUT");
    driveFileId = args.drive_file_id;
    source = "drive:" + driveFileId;
  }

  // ③ 같은 열쇠로 DB 확인. 파일 내용은 보내지 않는다.
  // deno-lint-ignore no-explicit-any
  let check: any;
  try {
    const res = await ctx.request(`${ctx.env.supabaseUrl}/rest/v1/rpc/app_mcp_write`, {
      method: "POST",
      headers: { apikey: ctx.env.anonKey, ...auth(ctx.token), "Content-Type": "application/json" },
      body: JSON.stringify({
        p_tool: tool,
        p_args: {
          source,
          ...(folder ? { folder: folder.normalize("NFC") } : {}),
          ...(title ? { title } : {}),
          ...(file ? { file_name: file.name, mime_type: file.type, size_bytes: file.size } : {}),
        },
      }),
      redirect: "error",
    });
    check = await res.json().catch(() => null);
    if (!res.ok) {
      const message = String(check?.message || "");
      const code = DB_CODES.find((c) => message.includes(c)) || (res.status === 401 || res.status === 403 ? "NOT_ALLOWED" : "UPSTREAM_UNAVAILABLE");
      return refuse(code === "UPSTREAM_UNAVAILABLE" ? 503 : code === "RATE_LIMITED" ? 429 : 403, code);
    }
  } catch {
    return refuse(503, "UPSTREAM_UNAVAILABLE");
  }
  // deno-lint-ignore no-explicit-any
  const done = (doc: any, again: boolean) =>
    ctx.json({
      ok: true,
      result: {
        ok: true, kind: "document", id: doc.id, version: doc.version, action: again ? "none" : "create", again,
        title: doc.title, file_name: doc.file_name, folder: doc.folder ?? null,
      },
    });
  if (check?.again === true && UUID.test(String(check.document?.id || ""))) return done(check.document, true);
  const folderId = check?.folder ? String(check.folder.id || "") : null;
  if (!check || !UUID.test(String(check.log_id || "")) || (folder ? !folderId || !UUID.test(folderId) : folderId !== null)) {
    return refuse(503, "UPSTREAM_UNAVAILABLE");
  }

  // ④ 여기서부터 서버 키·Drive.
  let driveToken = "", made = "", stage = "authorize";
  try {
    const { data: member, error: memberError } = await admin.from("app_workspace_members")
      .select("workspace_id,role").eq("user_id", ctx.userId).maybeSingle();
    if (memberError) throw new UploadError(503, "authorize_unavailable", stage);
    if (member?.role !== "owner") return refuse(403, "NOT_ALLOWED");
    stage = "drive_token";
    driveToken = await drive.driveToken(member.workspace_id);
    stage = "drive_folder";
    const { data: setting, error: settingError } = await admin.from("app_drive_settings")
      .select("library_folder_id").eq("workspace_id", member.workspace_id).maybeSingle();
    if (settingError) throw new UploadError(503, "drive_settings_failed", stage);
    let parent = "";
    for (const id of [check.folder?.drive_folder_id, setting?.library_folder_id]) {
      if (await usableFolder(ctx, id, driveToken)) { parent = id; break; }
    }
    if (!parent) return refuse(409, "DRIVE_NOT_READY");
    let saved: { drive_file_id: string; file_name: string; mime_type: string; size_bytes: number; source: string };
    if (file) {
      stage = "drive_upload";
      made = await drive.upload(file, parent, driveToken);
      saved = { drive_file_id: made, file_name: file.name, mime_type: file.type, size_bytes: file.size, source };
    } else {
      stage = "drive_file";
      const info = await drive.ownedFileInfo(driveFileId, driveToken, ctx.limits.drive);
      // 드라이브 이름에는 '/'와 제어 문자가 들어갈 수 있다(자료 이름에는 안 됨).
      const name = info.name.normalize("NFC").replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim() || "파일";
      stage = "drive_copy";
      made = await drive.copyInto(info.id, name, parent, driveToken);
      saved = { drive_file_id: made, file_name: name, mime_type: info.mimeType, size_bytes: info.size, source };
    }
    // ⑤ 같은 기록 행으로만 자료 한 줄(서버 키 전용 함수).
    stage = "document_save";
    const named = title || [...String(fileNameTitle(saved.file_name) || "")].slice(0, 200).join("").trim();
    const { data: doc, error } = await admin.rpc("app_mcp_library_commit", {
      p_log_id: check.log_id, p_user_id: ctx.userId, p_file: saved, p_folder_id: folderId, p_title: named || null,
    });
    if (error) {
      const message = String(error.message || "");
      const code = DB_CODES.find((c) => message.includes(c));
      if (code || /^[0-9A-Z]{5}$/.test(String(error.code || ""))) {
        await drive.discardUploadedFile(made, driveToken);
        return refuse(code === "RATE_LIMITED" ? 429 : 409, code || "UPSTREAM_UNAVAILABLE");
      }
      // 결과를 모름(전송 오류 뒤 저장됐을 수 있음): 다시 읽어 있으면 성공, 아니면 파일을 남기고 알린다.
      const { data: row } = await admin.from("app_documents").select("id,title,file_name,updated_at")
        .eq("workspace_id", member.workspace_id).eq("file_id", made).is("deleted_at", null).maybeSingle();
      if (row?.id) return done({ ...row, version: row.updated_at, folder: check.folder?.path }, false);
      ctx.log("mcp_library_result_unknown");
      return refuse(503, "UPSTREAM_UNAVAILABLE");
    }
    // 같은 이름이라 DB가 번호를 붙였으면 방금 만든 드라이브 파일 이름도 맞춘다(못 맞춰도 올리기는 된 것).
    if (doc?.file_name && doc.file_name !== saved.file_name) {
      await ctx.request(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(made)}?fields=id`, {
        method: "PATCH", headers: { ...auth(driveToken), "Content-Type": "application/json" }, body: JSON.stringify({ name: doc.file_name }), redirect: "error",
      }).catch(() => ctx.log("mcp_library_rename_failed"));
    }
    return done(doc, false);
  } catch (error) {
    if (made && driveToken && stage !== "document_save") await drive.discardUploadedFile(made, driveToken);
    const e = error instanceof UploadError ? error : new UploadError(500, "internal_error", stage);
    ctx.log(e.code);
    const code = e.code === "drive_file_not_found" ? "NOT_FOUND"
      : e.code === "drive_file_not_owned" ? "NOT_OWNED"
      : e.code === "drive_file_type" || e.code === "file_metadata_invalid" ? "BAD_FILE"
      : e.code === "file_too_large" ? "TOO_LARGE"
      : e.status === 424 ? "DRIVE_NOT_CONNECTED"
      : "UPSTREAM_UNAVAILABLE";
    return refuse(code === "UPSTREAM_UNAVAILABLE" ? 503 : e.status, code);
  }
}
