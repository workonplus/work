import type { UploadAdmin, UploadLog } from "./drive-upload.ts";
import { createDriveUpload } from "./drive-upload.ts";

// Shared reduced-image view (basket-files note photos, library-files document images).
// The caller decides WHICH Drive file may be shown (owner-RLS lookup of the note or
// document row). This module only fetches that one file's thumbnail from Drive after
// checking it is a live, owned image. Drive is read only; nothing is written.
const DRIVE = "https://www.googleapis.com/drive/v3/files";
export const PHOTO_SIZES = { small: 480, large: 1600 } as const;
const MAX_IMAGE = 8 * 1024 * 1024;
// Fresh uploads may not have a Drive thumbnail yet; a small original is sent as is.
const MAX_ORIGINAL = 5 * 1024 * 1024;
// 원본을 그대로 흘려보내는 길(original)의 한도.
const MAX_EXACT = 20 * 1024 * 1024;
// 구글 열쇠 수명(약 1시간)보다 훨씬 짧게.
const TOKEN_KEEP_MS = 5 * 60 * 1000;
// 영상 원본은 통째로 흘려보낸다(올리기 한도 100MB). 시간 한도는 몸통까지 덮으므로 길게 둔다.
const MEDIA_MS = 5 * 60 * 1000;
export const PHOTO_VIDEO = /^video\/[a-z0-9.+-]+$/;
export const PHOTO_IMAGE = /^image\/(jpeg|png|webp|gif)$/;
export const isUuid = (v: unknown): v is string =>
  typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
export const isDriveId = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_-]{1,255}$/.test(v);
export const photoCors = {
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
export class PhotoError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function photoErrorResponse(error: unknown, log: UploadLog) {
  const e = error instanceof PhotoError
    ? error
    : new PhotoError(500, "photo_failed");
  log(e.code);
  return Response.json({ action: "photo", ok: false, code: e.code }, {
    status: e.status,
    headers: { ...photoCors, "Cache-Control": "no-store" },
  });
}

export function parsePhotoSize(value: string | null): keyof typeof PHOTO_SIZES {
  const size = value || "small";
  if (!Object.hasOwn(PHOTO_SIZES, size)) {
    throw new PhotoError(400, "photo_request_invalid");
  }
  return size as keyof typeof PHOTO_SIZES;
}

// 투명한 자리가 있는 PNG인가(IHDR 색 종류 4·6 또는 tRNS 조각). 구글이 줄인 그림이 투명을 검게 메웠는지 가리는 데 쓴다.
export function pngHasAlpha(b: Uint8Array) {
  if (b.length < 33 || b[0] !== 0x89 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return false;
  if (b[25] === 4 || b[25] === 6) return true;
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let at = 8; at + 12 <= b.length; at += 12 + view.getUint32(at)) {
    const name = String.fromCharCode(b[at + 4], b[at + 5], b[at + 6], b[at + 7]);
    if (name === "tRNS") return true;
    if (name === "IDAT") return false;
  }
  return false;
}

export function createDrivePhoto(
  admin: UploadAdmin,
  options: { fetch?: typeof fetch; log?: UploadLog; now?: () => number } = {},
) {
  const upload = createDriveUpload(admin, options),
    request = options.fetch ?? globalThis.fetch;
  // 드라이브 열쇠는 작업공간마다 잠깐만 메모리에 들고 같이 쓴다(그림 한 장마다 DB 읽기·구글 열쇠 받기를 되풀이하던 것이 밀림의 원인).
  // 누가 어떤 그림을 볼 수 있는지는 부르는 쪽이 요청마다 그대로 확인한다. 구글이 열쇠를 거절(401)하면 버리고 한 번만 새로 받는다.
  const now = options.now ?? Date.now;
  const tokens = new Map<string, { at: number; token: Promise<string> }>();
  function driveToken(workspaceId: string) {
    const had = tokens.get(workspaceId);
    if (had && now() - had.at < TOKEN_KEEP_MS) return had.token;
    const entry = { at: now(), token: upload.driveToken(workspaceId) };
    tokens.set(workspaceId, entry);
    entry.token.catch(() => { if (tokens.get(workspaceId) === entry) tokens.delete(workspaceId); });
    return entry.token;
  }
  async function get(url: string, token: string, ms = 30000) {
    return await request(url, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(ms),
    });
  }
  async function image(response: Response) {
    const type = (response.headers.get("content-type") || "").split(";")[0]
      .trim().toLowerCase();
    if (!response.ok || !PHOTO_IMAGE.test(type)) {
      throw new PhotoError(502, "photo_unavailable");
    }
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.length || bytes.length > MAX_IMAGE) {
      throw new PhotoError(502, "photo_unavailable");
    }
    return { type, bytes };
  }
  // 그 작업공간의 드라이브에서 파일 하나를 확인한다: 있고, 내 것이고, 휴지통이 아니고, 받을 종류여야 한다.
  async function ownedFile(fileId: string, workspaceId: string, kind: (mime: unknown) => boolean, more = "") {
    let token = "";
    try {
      token = await driveToken(workspaceId);
    } catch {
      throw new PhotoError(503, "photo_unavailable");
    }
    let meta;
    try {
      const url = `${DRIVE}/${
        encodeURIComponent(fileId)
      }?fields=id,mimeType,ownedByMe,trashed,size,thumbnailLink${more}`;
      let r = await get(url, token);
      if (r.status === 401) {
        tokens.delete(workspaceId);
        token = await driveToken(workspaceId);
        r = await get(url, token);
      }
      if (r.status === 404) throw new PhotoError(404, "photo_not_found");
      if (!r.ok) throw new PhotoError(502, "photo_unavailable");
      meta = await r.json();
    } catch (e) {
      throw e instanceof PhotoError ? e : new PhotoError(502, "photo_unavailable");
    }
    if (
      !meta || meta.id !== fileId || meta.ownedByMe !== true ||
      meta.trashed !== false || !kind(meta.mimeType)
    ) throw new PhotoError(404, "photo_not_found");
    return { token, meta };
  }
  // fileId and the recorded mime type must already come from a row the caller's
  // JWT may read; a non-image row is refused before any Drive call.
  const photo = async (
    fileId: string,
    recordedMime: unknown,
    size: keyof typeof PHOTO_SIZES,
    workspaceId: string,
    // true: 배경이 투명한 그림(옷장 시트 그림). 줄인 그림을 PNG로 달라고 하고, 그래도 투명이 사라졌으면 원본을 그대로 준다.
    keepAlpha = false,
    // true: 영상도 첫 장면 그림(Drive가 만든 썸네일)을 준다. 아직 못 만들었으면 502 — 원본을 그림 대신 주지 않는다.
    video = false,
  ) => {
    const kind = (mime: unknown) => {
      const type = String(mime || "").toLowerCase();
      return PHOTO_IMAGE.test(type) || (video && PHOTO_VIDEO.test(type));
    };
    if (!kind(recordedMime)) throw new PhotoError(415, "photo_not_image");
    const { token, meta } = await ownedFile(fileId, workspaceId, kind);
    let out;
    try {
      const link = typeof meta.thumbnailLink === "string"
        ? new URL(meta.thumbnailLink)
        : null;
      const original = () => get(`${DRIVE}/${encodeURIComponent(fileId)}?alt=media`, token);
      const small = !PHOTO_VIDEO.test(String(meta.mimeType)) && Number(meta.size) > 0 && Number(meta.size) <= MAX_ORIGINAL;
      if (
        link && link.protocol === "https:" &&
        link.hostname.endsWith(".googleusercontent.com")
      ) {
        // Drive thumbnail links end in "=s<px>"; ask for the requested long edge.
        const sized = link.href.replace(/=s\d+$/, "") + `=s${PHOTO_SIZES[size]}`;
        const alpha = keepAlpha && meta.mimeType === "image/png";
        out = alpha
          ? await get(sized + "-rp", token).then(image).catch(() => null)
          : await image(await get(sized, token));
        if (alpha && !(out && pngHasAlpha(out.bytes))) {
          out = await image(small ? await original() : await get(sized, token));
        }
      } else if (small) {
        out = await image(await original());
      } else throw new PhotoError(502, "photo_unavailable");
    } catch (e) {
      throw e instanceof PhotoError ? e : new PhotoError(502, "photo_unavailable");
    }
    if (!out) throw new PhotoError(502, "photo_unavailable");
    return new Response(out.bytes, {
      status: 200,
      headers: {
        ...photoCors,
        "Content-Type": out.type,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
  // 영상 원본(재생용). 기록된 종류와 드라이브의 종류가 모두 영상일 때만, 바이트를 쌓지 않고 그대로 흘려보낸다.
  const media = async (fileId: string, recordedMime: unknown, workspaceId: string) => {
    const kind = (mime: unknown) => PHOTO_VIDEO.test(String(mime || "").toLowerCase());
    if (!kind(recordedMime)) throw new PhotoError(415, "media_not_video");
    const { token, meta } = await ownedFile(fileId, workspaceId, kind);
    let r;
    try {
      r = await get(`${DRIVE}/${encodeURIComponent(fileId)}?alt=media`, token, MEDIA_MS);
    } catch {
      throw new PhotoError(502, "media_unavailable");
    }
    if (!r.ok || !r.body) throw new PhotoError(502, "media_unavailable");
    const length = r.headers.get("content-length");
    return new Response(r.body, {
      status: 200,
      headers: {
        ...photoCors,
        "Content-Type": String(meta.mimeType).toLowerCase(),
        ...(length ? { "Content-Length": length } : {}),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  };
  // 원본 그림 그대로(줄인 그림은 구글이 나중에 새로 만들어 방금 바뀐 파일이면 옛 그림일 수 있다 — 내용이 확실해야 하는 곳만 쓴다).
  // 쌓지 않고 흘려보낸다. md5 = 이 요청에서 읽은 파일 내용의 지문. 너무 크면 null(부르는 쪽이 줄인 그림으로).
  const original = async (fileId: string, workspaceId: string, max = MAX_EXACT) => {
    const { token, meta } = await ownedFile(fileId, workspaceId, (mime) => PHOTO_IMAGE.test(String(mime || "").toLowerCase()), ",md5Checksum");
    if (!(Number(meta.size) > 0 && Number(meta.size) <= max)) return null;
    let r;
    try {
      r = await get(`${DRIVE}/${encodeURIComponent(fileId)}?alt=media`, token, 60000);
    } catch {
      throw new PhotoError(502, "photo_unavailable");
    }
    if (!r.ok || !r.body) throw new PhotoError(502, "photo_unavailable");
    return { body: r.body, type: String(meta.mimeType).toLowerCase(), md5: String(meta.md5Checksum || "").toLowerCase() };
  };
  return Object.assign(photo, { media, original });
}
