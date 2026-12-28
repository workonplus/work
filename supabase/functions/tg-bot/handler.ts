// TGBOT PR3 텔레그램 봇 처리기(설계 docs/design/tg-bot-commands.md 4·5·10절). 일은 _shared/tg-bot/core.mjs가 하고,
// 이 파일은 실행 환경에서 받은 것(비밀값·fetch·뒤 처리 길)을 모양을 맞춰 넘기기만 한다.
//
// 길(모두 POST, 되돌아오기 하나만 GET):
//   POST tg-bot                      텔레그램 웹훅 — 비밀 머리글(X-Telegram-Bot-Api-Secret-Token) 같은 시간 비교, 틀리면 401. 그 뒤로는 늘 200.
//   POST tg-bot?action=tick          예약(5분마다) — 공유 비밀값(X-Tg-Bot-Tick), 틀리면 401.
//   POST tg-bot?action=setup         처음 한 번 — 같은 공유 비밀값. 텔레그램에 웹훅(받는 종류 셋·밀린 것 버리기·비밀 머리글)과 명령 목록 등록. 틀리거나 실패하면 같은 401.
//   POST tg-bot?action=status|oauth-start|pair-code|disconnect   화면 길 — 일반 로그인만(위임 열쇠 401). 주인·봇 줄 확인은 DB.
//   GET  tg-bot?action=oauth-callback  동의 뒤 브라우저가 돌아오는 길 — state 한 번 쓰기 + PKCE + 사람 확인.
// 서버 키는 봇 상태를 다루는 서버 전용 DB 함수와(문지기 통과 뒤) 구글 연결 읽기에만 쓴다. 기록은 위임 열쇠로만.
import { createTgBot } from "../_shared/tg-bot/core.mjs";

export type TgBotEnv = {
  supabaseUrl: string;
  anonKey: string;
  serviceKey: string;
  botToken: string;
  webhookSecret: string;
  sessionKey: string;
  tickSecret: string;
  oauthClientId: string;
  oauthClientSecret: string;
  botUsername: string;
  appUrl: string;
  functionUrl: string;
};

export type TgBotDeps = {
  env: TgBotEnv;
  features: readonly unknown[];
  commands: {
    parseMessage: (text: string, opts?: Record<string, unknown>) => unknown;
    splitText?: (text: string, limit?: number) => string[];
    parseTaskWord?: (text: string, now?: Date | number) => unknown;
    botCommandList?: () => { command: string; description: string }[];
  };
  engine?: { runTick: (ctx: unknown) => Promise<unknown>; tickFailed?: (ctx: unknown, keys: string[]) => Promise<unknown> } | null;
  // 예약·등록 머리글 값의 지문 확인(cron-key.ts). 없으면 Edge 비밀값과만 견준다.
  tickKeyOk?: ((given: string) => Promise<boolean>) | null;
  fetchImpl?: typeof fetch;
  now?: () => Date;
  waitUntil?: ((work: Promise<unknown>) => void) | null;
  // 로그는 단계 코드와 숫자·짧은 고정 낱말만 받는다(core가 거른 뒤 넘긴다). 주소·몸통·본문·이름은 오지 않는다.
  log?: (code: string, detail: Record<string, string | number>) => void;
};

export function createTgBotHandler(deps: TgBotDeps): (req: Request) => Promise<Response> {
  const bot = createTgBot({
    env: deps.env,
    features: deps.features,
    commands: deps.commands,
    engine: deps.engine ?? null,
    tickKeyOk: deps.tickKeyOk ?? null,
    fetchImpl: deps.fetchImpl ?? fetch,
    now: deps.now ?? (() => new Date()),
    waitUntil: deps.waitUntil ?? null,
    log: deps.log ?? (() => {}),
  });
  return (req: Request) => bot.handle(req);
}
