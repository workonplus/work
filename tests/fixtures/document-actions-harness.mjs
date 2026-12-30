import { existsSync, readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import {readBoundedJson} from '../../supabase/functions/_shared/bounded-json.mjs';
import {createHwpEdit,HwpEditError} from '../../supabase/functions/_shared/hwp-edit.ts';
import { withEdgeShared } from '../security/helpers/edge-shared.mjs';
const helperURL = new URL(
  "../../supabase/functions/_shared/basket-file-origin.ts",
  import.meta.url,
);
const inspectBasketOriginal = existsSync(helperURL)
  ? (await import(helperURL.href)).inspectBasketOriginal
  : undefined;
const source = withEdgeShared(stripTypeScriptTypes(
  readFileSync(
    new URL(
      "../../supabase/functions/document-actions/index.ts",
      import.meta.url,
    ),
    "utf8",
  ),
  { mode: "strip" },
).replace(/^import .*(?:pdf-text\.mjs|agreement-run\.mjs).*;\s*$/gm, '').replace(/^import .*basket-file-origin\.ts.*;\s*$/m, "").replace(/^import .*bounded-json\.mjs.*;\s*$/m, "").replace(/^import .*hwp-edit\.ts.*;\s*$/m, "").replace(/^import .*document-text\.ts.*;\s*$/m, "").replace(/^import .*file-rename\.ts.*;\s*$/m, "").replace(/^import .*file-trash\.ts.*;\s*$/m, "").replace(/^import .*dev-inbox\.ts.*;\s*$/m, "").replace(/^import .*\/brief\.ts.*;\s*$/m, "").replace(/^import .*brief-run\.mjs.*;\s*$/m, ""));
export const folder = (id = "basket-1") => ({
  id,
  name: "Web2 바구니",
  mimeType: "application/vnd.google-apps.folder",
  ownedByMe: true,
  trashed: false,
  parents: ["my-root"],
  permissions: [{ type: "user", role: "owner" }],
});
export const note = (id, attachments = []) => ({
  id,
  workspace_id: "ws-1",
  attachments,
});
// TRASH-자료실자료 ②: 영구 삭제(purge)는 uuid 자료·휴지통 자료만 받는다. 시험 글의 'doc-1'은 이 자료로 바꿔 읽고, 따로 적지 않으면 휴지통에 든 것으로 본다.
export const DOC = "00000000-0000-4000-8000-00000000d0c1";
const IN_TRASH = "2026-12-01T00:00:00.000Z";
const asDoc = (d) => ({ ...d, id: d.id === "doc-1" ? DOC : d.id, deleted_at: "deleted_at" in d ? d.deleted_at : IN_TRASH });
export function harness(options = {}) {
  const o = {
    trashed: false,
    patchStatus: 200,
    getStatus: 200,
    role: "owner",
    owned: ["ws-1"],
    notes: {},
    settings: {},
    folders: [],
    ...options,
  };
  const calls = [];
  let handler, docReads = 0, memberReads = 0, rootReads = 0;
  const fetchMock = async (url, init = {}) => {
    // 이슈 #5071: 이 시험의 작업공간은 전체 기능(full_app)이다 — 줄인 작업공간의 거절은 slim-gate-actions.test.mjs·slim-edge-functions.test.mjs가 본다.
    if (String(url).includes('/rest/v1/rpc/app_workspace_is_full')) return Response.json(o.full ?? true);
    const u = new URL(String(url)),
      path = u.href,
      method = init.method || "GET";
    calls.push({
      path,
      method,
      body: init.body,
      headers: new Headers(init.headers),
    });
    if (u.pathname === "/auth/v1/user") {
      return Response.json({ id: "owner-1" }, { status: o.authStatus || 200 });
    }
    if (u.pathname === "/token") {
      return Response.json({ access_token: "drive-token" });
    }
    if (u.pathname.startsWith("/rest/v1/")) {
      const table = u.pathname.split("/").at(-1);
      if (table === "public_policy_drive_config") {
        return Response.json([{
          google_client_id: "c",
          google_client_secret: "s",
        }]);
      }
      // MULTI ②-2: 작업공간별 Drive 연결(o.driveConnections로 바꿀 수 있음, 기본은 ws-1만).
      if (table === "app_drive_connections") {
        const ws = (u.searchParams.get("workspace_id") || "").replace(/^eq\./, "");
        const conns = o.driveConnections ?? { "ws-1": "r" };
        return Response.json(conns[ws] ? [{ workspace_id: ws, google_refresh_token: conns[ws] }] : []);
      }
      if (table === "app_documents") {
        const idParam = u.searchParams.get("id") || "";
        // 같은 파일을 쓰는 다른 자료 찾기(id=neq.…): docRefs(함수 또는 행 배열), 기본은 없음.
        if (idParam.startsWith("neq.")) {
          if (o.docRefStatus) return Response.json({ message: "x" }, { status: o.docRefStatus });
          return Response.json(typeof o.docRefs === "function" ? o.docRefs(u) : o.docRefs || []);
        }
        // 휴지통으로 보내기: 여럿을 한 번에 읽고(in) 한 번에 표시(PATCH)한다. store(id → 자료)가 실제로 바뀐다.
        if (idParam.startsWith("in.(")) {
          const ids = idParam.slice(4, -1).split(","), store = o.docsById || {};
          const rows = ids.map((id) => store[id]).filter(Boolean);
          if (method === "GET") return Response.json(rows);
          if (method !== "PATCH") throw Error(`Unexpected ${method} many`);
          if (o.docPatchStatus) return Response.json({ message: "x" }, { status: o.docPatchStatus });
          const ws = (u.searchParams.get("workspace_id") || "").replace(/^eq\./, "");
          const hit = rows.filter((d) => d.workspace_id === ws && !d.deleted_at);
          for (const d of hit) Object.assign(d, JSON.parse(init.body));
          return Response.json(hit.map(({ id }) => ({ id })));
        }
        // S70 묶음 시험: docsById를 주면 id로 찾아 돌려주고, 지우기도 그 id 줄을 돌려준다.
        const byId = o.docsById && idParam.replace(/^eq\./, "");
        if (byId) {
          if (method === "GET") return Response.json(o.docsById[byId] ? [o.docsById[byId]] : []);
          if (o.docDeleteStatus) return Response.json({ message: "delete unavailable" }, { status: o.docDeleteStatus });
          return Response.json(o.docsById[byId] ? [{ id: byId }] : []);
        }
        if (method === "GET") {
          const d =
            o.documents?.[Math.min(docReads++, o.documents.length - 1)] ??
              { id: "doc-1", workspace_id: "ws-1", file_id: "file-1" };
          return Response.json(d === "missing" ? [] : [asDoc(d)]);
        }
        if (o.docDeleteStatus) {
          return Response.json({ message: "delete unavailable" }, {
            status: o.docDeleteStatus,
          });
        }
        return init.headers?.Prefer === "return=representation"
          ? Response.json(o.docDeleteEmpty ? [] : [{ id: DOC }])
          : new Response(null, { status: 204 });
      }
      // 운영과 같이: 할 일 첨부 표는 서버 키에 권한이 없고(20261022003000), 좁은 함수(20270131003000)로만 답한다. taskRefsStatus로 함수 없음·거절을 흉내 낸다.
      if (table === "app_task_attachments") return Response.json({ code: "42501", message: "permission denied" }, { status: 403 });
      if (table === "app_task_attachment_refs") return o.taskRefsStatus ? Response.json({ code: "PGRST202" }, { status: o.taskRefsStatus }) : Response.json(o.taskRefs || []);
      if (table === "app_drive_download_tokens") {
        return o.tokenDeleteStatus
          ? Response.json({ message: "delete unavailable" }, {
            status: o.tokenDeleteStatus,
          })
          : new Response(null, { status: 204 });
      }
      let rows;
      const workspace = (u.searchParams.get("workspace_id") || "").replace(
        /^eq\./,
        "",
      );
      if (table === "app_workspace_members") {
        const role = o.roles
          ? o.roles[Math.min(memberReads++, o.roles.length - 1)]
          : o.role;
        rows = u.searchParams.has("workspace_id")
          ? (role ? [{ role }] : [])
          : o.owned.map((workspace_id) => ({ workspace_id, role: "owner" }));
      }
      if (table === "app_notes") rows = o.notes[workspace] || [];
      if (table === "app_drive_settings") {
        rows = o.settings[workspace]
          ? [{ basket_folder_id: o.settings[workspace] }]
          : [];
      }
      if (rows) {
        if (o.dbStatus?.[table]) {
          return Response.json({ message: "read unavailable" }, {
            status: o.dbStatus[table],
          });
        }
        const range = new Headers(init.headers).get("Range");
        // 부른 사람의 작업공간 찾기(Range 없음, callerOwnerWorkspace)는 운영 규칙대로 하나다. 여러 작업공간(owned)은 원본 판정의 넓은 노트 검사(Range 있음)만 본다.
        if (!range) return Response.json(table === "app_workspace_members" ? rows.slice(0, 1) : rows);
        const [start, end] = range.split("-").map(Number);
        const page = rows.slice(
          start,
          Math.min(end + 1, start + (o.pageCap || 100)),
        );
        const value = rows.length
          ? `${start}-${start + page.length - 1}/${rows.length}`
          : "*/0";
        if(table === "app_notes" && o.notesResponse) return o.notesResponse(page,value);
        return Response.json(o.malformedRows?.[table] ?? page, {
          headers: o.noRange
            ? {}
            : { "Content-Range": o.rangeOverride || value },
        });
      }
    }
    if (u.pathname === "/drive/v3/files") {
      if (o.rootStatus) return Response.json({}, { status: o.rootStatus });
      return Response.json(
        o.rootPages?.[Math.min(rootReads++, o.rootPages.length - 1)] ||
          o.rootBody || { files: o.folders },
      );
    }
    if (u.pathname.startsWith("/drive/v3/files/")) {
      const id = decodeURIComponent(u.pathname.split("/").at(-1));
      if (method === "PATCH") {
        return Response.json({ trashed: true }, { status: o.patchStatus });
      }
      if (id === "file-1" || o.fileIds?.includes(id)) {
        return Response.json(
          o.fileBody ||
            {
              id,
              trashed: o.trashed,
              parents: o.parents || ["library-1"],
              ownedByMe: true,
            },
          { status: o.getStatus },
        );
      }
      const f = o.folderBodies?.[id] || o.folders.find((f) => f.id === id);
      return Response.json(f || {}, { status: f ? 200 : 404 });
    }
    throw Error(`Unexpected ${method} ${u.pathname}`);
  };
  const Deno = {
    env: {
      get: (key) =>
        ({
          SUPABASE_URL: "https://sb.example",
          SUPABASE_SERVICE_ROLE_KEY: "service",
        })[key],
    },
    serve: (fn) => {
      handler = fn;
    },
  };
  new Function("Deno", "fetch", "console", "inspectBasketOriginal", "readBoundedJson", "createHwpEdit", "HwpEditError", "createDocumentText", "briefAction", "BriefError", source)(
    Deno,
    fetchMock,
    { error() {} },
    inspectBasketOriginal,
    readBoundedJson,
    createHwpEdit,
    HwpEditError,
    undefined,
    // BRIEF-브리핑룸 ②: 브리핑 길은 tests/brief-run.test.mjs가 따로 본다. 여기서는 부르면 실패로 드러나게 한다.
    () => { throw Error("briefAction is not part of this harness"); },
    class BriefError extends Error {},
  );
  const send = async (body = {}) => {
    const r = await handler(
      new Request("https://sb.example/functions/v1/document-actions", {
        method: "POST",
        headers: { Authorization: "Bearer user-token" },
        body: JSON.stringify(body),
      }),
    );
    return { status: r.status, body: await r.json() };
  };
  return {
    calls,
    send,
    // 자료 하나 영구 삭제. 그 자료의 결과를 꺼내 돌려준다(성공 200, 거절·실패 400 — 요청 자체가 거절되면 그 답 그대로).
    purge: async (extra = {}) => {
      const r = await send({ action: "purge", document_ids: [DOC], ...extra });
      const one = r.body?.results?.[0];
      return one ? { status: one.ok ? 200 : 400, body: one } : r;
    },
  };
}
export const driveWrites = (calls) =>
  calls.filter((c) => c.path.includes("/drive/v3/") && c.method !== "GET");
export const recordDeletes = (calls) =>
  calls.filter((c) => c.method === "DELETE" && c.path.includes("/rest/v1/"));
