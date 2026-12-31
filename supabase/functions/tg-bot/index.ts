// TGBOT PR3 텔레그램 봇 입구(설계 docs/design/tg-bot-commands.md). 첫 배포 전: first_deploy=true, verify_jwt=false
// (텔레그램 웹훅은 로그인 열쇠가 없다 → 관문 검사를 끄고 코드에서 확인한다: 웹훅은 비밀 머리글, 예약은 공유 비밀값,
//  화면 길은 Auth /user + 위임 열쇠 401 + DB의 주인·봇 줄 확인 — handler.ts 맨 위).
// 비밀값: TG_BOT_TOKEN(BotFather), TG_BOT_WEBHOOK_SECRET(웹훅 등록 때 준 값), TG_BOT_SESSION_KEY(갱신 열쇠 잠금 열쇠 32바이트 —
// TG_SEND_SESSION_KEY와 다른 값), TG_BOT_TICK_SECRET(예약 공유 값 — 금고 web2_tgb_tick의 지문이 app_cron_keys에 있으면 달라도 된다), TG_BOT_OAUTH_CLIENT_ID(·_SECRET), TG_BOT_USERNAME, TG_BOT_APP_URL.
// 하나라도 없으면 웹훅은 아무 일도 하지 않고 200만 답하고, 화면 길은 NOT_READY로 닫힌다.
import { createTgBotHandler } from "./handler.ts";
import { FEATURES } from "../_shared/tg-bot/registry.mjs";
import * as commands from "../_shared/tg-bot/commands.mjs";
import { cronKeyMatches } from "../_shared/cron-key.ts";
import { withWebCors } from "../_shared/web-cors.ts";

const runtime = (globalThis as { EdgeRuntime?: { waitUntil?: (p: Promise<unknown>) => void } }).EdgeRuntime;
const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";

// 알림 엔진은 알림 갈래가 채운다. 아직 없으면 예약은 아무것도 보내지 않는다.
const engine = await import("../_shared/tg-bot/alert-engine.mjs").then((m) => (typeof m.runTick === "function" ? m : null)).catch(() => null);

// 단계 코드와 숫자만 남긴다.
const log = (code: string, detail?: Record<string, unknown>) => console.log(JSON.stringify({ fn: "tg-bot", code, ...detail }));

Deno.serve(withWebCors(createTgBotHandler({
  env: {
    supabaseUrl,
    anonKey: Deno.env.get("SUPABASE_ANON_KEY") || "",
    serviceKey,
    botToken: Deno.env.get("TG_BOT_TOKEN") || "",
    webhookSecret: Deno.env.get("TG_BOT_WEBHOOK_SECRET") || "",
    sessionKey: Deno.env.get("TG_BOT_SESSION_KEY") || "",
    tickSecret: Deno.env.get("TG_BOT_TICK_SECRET") || "",
    oauthClientId: Deno.env.get("TG_BOT_OAUTH_CLIENT_ID") || "",
    oauthClientSecret: Deno.env.get("TG_BOT_OAUTH_CLIENT_SECRET") || "",
    botUsername: Deno.env.get("TG_BOT_USERNAME") || "",
    appUrl: Deno.env.get("TG_BOT_APP_URL") || "https://bokdoong.com/work/app/",
    functionUrl: `${supabaseUrl}/functions/v1/tg-bot`,
    // 텔레그램 찾기 Worker(공개 주소, 비밀값 아님). 설계 docs/design/tg-search-d1.md
    tgSearchUrl: "https://find.bokdoong.com",
  },
  features: FEATURES,
  commands,
  engine,
  tickKeyOk: (given) => cronKeyMatches(given, {
    sb: supabaseUrl,
    serviceKey,
    doFetch: fetch,
    log,
  }, "web2_tgb_tick"),
  waitUntil: (work) => {
    if (runtime?.waitUntil) runtime.waitUntil(work);
  },
  log,
})));
