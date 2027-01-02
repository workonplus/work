// store-copy: 작은 사진(app_photo_thumbs)을 Cloudflare 저장에도 두게 하는 서버 입구(이슈 #5560, 설계 docs/design/big-data-off-supabase.md 7~9절).
//
// 누가(verify_jwt=true + 함수 코드에서 다시 확인, photo-looks-drive와 같은 방식):
// - Authorization: Bearer <사용자 로그인>을 Auth 서버(/auth/v1/user)로 확인한다. AI 연결의 위임 열쇠는 거절한다.
// - 그 사람이 owner인 작업공간이 정확히 하나이고, 그 작업공간이 전체 기능(full_app)일 때만. 작업공간은 서버가 정한다(요청 값 안 읽음).
// 무엇을(POST, 몸통 JSON):
//   {action:'sync', keys:[이름 1~20]}  그 이름들을 Supabase와 같게: 있으면 보내고 없으면 지운다. 몇 번 불러도 결과가 같다(함께 쓰기).
//   {action:'check'}                   두 곳의 이름을 견주고 표본 몇 장의 내용 지문을 견준다. 숫자만 답한다(대조).
//   {action:'fill'}                    모자란 것을 FILL장까지 보내고 남는 것을 지운다. left가 0이 될 때까지 되풀이해 부른다(처음 채우기).
// 그림은 화면에서 받지 않는다. 부른 사람의 로그인으로 Supabase 표에서 읽어(RLS 그대로) 그대로 보낸다. Supabase에는 아무것도 쓰지 않는다.
// 로그·응답에 파일 번호·그림을 싣지 않는다(코드와 숫자만).
import { createSlimGate } from "../_shared/slim-gate.mjs";
import { isDelegatedToken } from "../_shared/delegated-token-guard.mjs";

export type Env = (name: string) => string | undefined;
export type CopyDeps = {
  env: Env;
  ownerWorkspace: (userId: string) => Promise<string | null>;
  fullApp?: (workspaceId: string) => Promise<unknown>;
  fetch?: typeof fetch;
  log?: (code: string) => void;
};
export const STORE_URL = "https://store.bokdoong.com";
export const SYNC_MAX = 20, FILL = 20, PUT = 10, DROP = 90, SAMPLE = 5;
const PAGE = 1000, MAX_NAMES = 20000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEY = /^[A-Za-z0-9_-]{10,128}$/;
const cors = {
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
});
class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}
type Who = { auth: string; user: string; ws: string };
type Row = { file_id: string; image: string };

const parts = <T>(list: T[], size: number) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));
async function sumOf(text: string): Promise<string> { // cloudflare/store/worker.mjs sumOf와 같다(시험이 맞춰 본다)
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(d.subarray(0, 8), (x) => x.toString(16).padStart(2, "0")).join("");
}

export function createStoreCopyHandler(deps: CopyDeps) {
  const doFetch = deps.fetch ?? fetch;
  const log = deps.log ?? ((code: string) => console.error(JSON.stringify({ fn: "store-copy", code })));
  const SB = deps.env("SUPABASE_URL") || "", ANON = deps.env("SUPABASE_ANON_KEY") || "", SECRET = deps.env("STORE_INGEST_SECRET") || "";

  async function call(url: string, init: RequestInit, code: string): Promise<Response> {
    try { return await doFetch(url, { ...init, redirect: "error", signal: AbortSignal.timeout(20000) }); }
    catch { throw new Fail(502, code); }
  }
  async function who(req: Request, action: string): Promise<Who> {
    const auth = req.headers.get("Authorization") || "";
    if (!/^Bearer\s+\S+$/i.test(auth)) throw new Fail(401, "UNAUTHORIZED");
    if (!SB || !ANON) throw new Fail(500, "SERVER_CONFIG_MISSING");
    const res = await call(`${SB}/auth/v1/user`, { headers: { apikey: ANON, Authorization: auth } }, "AUTH_UNAVAILABLE");
    if (res.status >= 500) throw new Fail(502, "AUTH_UNAVAILABLE");
    if (!res.ok) throw new Fail(401, "UNAUTHORIZED");
    const user = (await res.json().catch(() => null))?.id;
    if (typeof user !== "string" || !UUID.test(user) || isDelegatedToken(auth)) throw new Fail(401, "UNAUTHORIZED");
    const ws = await deps.ownerWorkspace(user).catch(() => null);
    if (!ws || !UUID.test(ws)) throw new Fail(403, "FORBIDDEN");
    const gate = createSlimGate("store-copy", () => deps.fullApp ? deps.fullApp(ws) : Promise.reject(new Error("no_reader")));
    if (!(await gate.ok(action))) throw new Fail(403, "feature_off");
    return { auth, user: user.toLowerCase(), ws: ws.toLowerCase() };
  }
  // 부른 사람의 로그인으로 읽는다: 남의 줄은 RLS가 막고, 작업공간 조건도 함께 건다.
  async function rows(me: Who, query: string): Promise<any[]> {
    const res = await call(`${SB}/rest/v1/app_photo_thumbs?workspace_id=eq.${me.ws}&${query}`, { headers: { apikey: ANON, Authorization: me.auth, Accept: "application/json" } }, "DB_UNAVAILABLE");
    const body = res.ok ? await res.json().catch(() => null) : null;
    if (!Array.isArray(body)) throw new Fail(502, "DB_FAILED");
    return body;
  }
  const images = (me: Who, keys: string[]): Promise<Row[]> => rows(me, `file_id=in.(${keys.join(",")})&select=file_id,image`);
  async function store(path: string, me: Who, body: Record<string, unknown>): Promise<any> {
    const res = await call(`${STORE_URL}${path}`, { method: "POST", headers: { "Content-Type": "application/json", "x-store-secret": SECRET }, body: JSON.stringify({ user: me.user, ws: me.ws, ...body }) }, "STORE_UNAVAILABLE");
    const out = await res.json().catch(() => null);
    if (!res.ok || out?.ok !== true) throw new Fail(502, res.status === 401 || res.status === 403 ? "STORE_REFUSED" : "STORE_FAILED");
    return out;
  }
  async function same(me: Who, keys: string[]): Promise<{ saved: number; dropped: number }> {
    let saved = 0;
    const gone: string[] = [];
    for (const part of parts(keys, PUT)) {
      const found = await images(me, part), have = new Set(found.map((r) => r.file_id));
      if (found.length) await store("/thumbs/put", me, { rows: found.map((r) => ({ key: r.file_id, image: r.image })) });
      saved += found.length;
      gone.push(...part.filter((k) => !have.has(k)));
    }
    if (gone.length) await store("/thumbs/drop", me, { keys: gone });
    return { saved, dropped: gone.length };
  }
  // 두 곳의 이름 목록. 글자 차례가 DB마다 다를 수 있어 차례를 믿지 않고 모아서 견준다.
  async function names(me: Who): Promise<{ here: Set<string>; there: Set<string> }> {
    const here = new Set<string>(), there = new Set<string>();
    for (let at = 0; ; at += PAGE) {
      const got = await rows(me, `select=file_id&order=file_id.asc&limit=${PAGE}&offset=${at}`);
      for (const r of got) here.add(r.file_id);
      if (got.length < PAGE) break;
      if (here.size >= MAX_NAMES) throw new Fail(409, "TOO_MANY");
    }
    for (let after = ""; ;) {
      const got = await store("/thumbs/list", me, after ? { after } : {});
      for (const k of got.keys) there.add(k);
      if (!got.more) break;
      after = got.keys.at(-1);
      if (there.size >= MAX_NAMES) throw new Fail(409, "TOO_MANY");
    }
    return { here, there };
  }
  const diff = ({ here, there }: { here: Set<string>; there: Set<string> }) => ({ missing: [...here].filter((k) => !there.has(k)), extra: [...there].filter((k) => !here.has(k)) });

  async function run(me: Who, body: any) {
    if (body.action === "sync") {
      const keys = body.keys;
      if (!Array.isArray(keys) || !keys.length || keys.length > SYNC_MAX || new Set(keys).size !== keys.length || !keys.every((k) => typeof k === "string" && KEY.test(k))) throw new Fail(400, "BAD_INPUT");
      return await same(me, keys);
    }
    const both = await names(me), { missing, extra } = diff(both);
    if (body.action === "check") {
      const shared = [...both.here].filter((k) => both.there.has(k));
      const pick = shared.map((k) => [crypto.getRandomValues(new Uint32Array(1))[0], k] as const).sort((a, b) => a[0] - b[0]).slice(0, SAMPLE).map(([, k]) => k);
      let differ = 0;
      if (pick.length) {
        const [mine, theirs] = await Promise.all([images(me, pick), store("/thumbs/list", me, { sums: pick })]);
        for (const r of mine) if (theirs.sums?.[r.file_id] !== await sumOf(r.image)) differ++;
      }
      return { supabase: both.here.size, store: both.there.size, missing: missing.length, extra: extra.length, sampled: pick.length, differ };
    }
    const now = missing.slice(0, FILL), old = extra.slice(0, DROP);
    const done = now.length ? await same(me, now) : { saved: 0, dropped: 0 };
    if (old.length) await store("/thumbs/drop", me, { keys: old });
    return { saved: done.saved, dropped: done.dropped + old.length, left: missing.length - now.length + extra.length - old.length };
  }

  return async function handler(req: Request): Promise<Response> {
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (req.method !== "POST") return json({ error: "METHOD" }, 405);
    try {
      // 먼저 누구인지 본다: 로그인이 없으면 몸통을 읽지 않는다.
      if (!/^Bearer\s+\S+$/i.test(req.headers.get("Authorization") || "")) throw new Fail(401, "UNAUTHORIZED");
      const text = await req.text();
      let body: any = null;
      try { body = text.length <= 4096 ? JSON.parse(text) : null; } catch { body = null; }
      const action = typeof body?.action === "string" ? body.action : "";
      const me = await who(req, action);
      if (!["sync", "check", "fill"].includes(action)) throw new Fail(400, "BAD_INPUT");
      // 비밀값을 아직 넣지 않았으면 조용히 '꺼짐'. 화면이 먼저 배포돼도 된다.
      if (SECRET.length < 32) return json({ off: true });
      return json(await run(me, body));
    } catch (e) {
      const fail = e instanceof Fail ? e : new Fail(500, "INTERNAL");
      if (fail.status >= 500) log(fail.code);
      return json({ error: fail.code }, fail.status);
    }
  };
}
