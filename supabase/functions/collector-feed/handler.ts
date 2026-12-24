// collector-feed: 명진 계정 Google 앱 스크립트("Web2 수집 보내기")가 보낸 통화 분석·텔레그램 묶음을 받아 Web2 표에 저장한다.
// (CALL-통화메뉴·TG-소식메뉴 2단계, docs/design/call-telegram-feed.md 2·3·4.2~4.5·5·6절, 12절 결정)
//
// 입구(verify_jwt=false, 함수 안에서 막음):
// - `x-collector-feed-secret` 헤더를 비밀값 COLLECTOR_FEED_SECRET과 SHA-256 고정 길이 비교(drive-summary heartbeat와 같은 방식).
//   비밀값이 없거나 32자보다 짧으면 모두 거절. 사용자 로그인(Authorization), 예약 비밀값, heartbeat 비밀값이 붙은 요청도 401.
// - 브라우저용 CORS 허용 헤더를 주지 않는다(부르는 쪽은 앱 스크립트뿐).
// 권한:
// - 업무공간은 서버가 `kptu-work`로 정한다. 요청 몸통은 정해진 칸만 받고 workspace·owner 같은 칸이 있으면 400.
// - DB는 service role로 쓰되 migration 20261024140000_call_tg_feed의 칸별 grant 안만 쓴다:
//   app_feed_items = 넣기(고정·지우기·확정 프로젝트 칸 없음) + 중복 확인 세 칸 읽기, app_feed_days = 읽기·넣기·숫자 칸 고치기.
//   app_call_personal(migration 20261025200000_call_personal_box) = 칸별 넣기 + 중복 확인 두 칸(workspace_id, source_ref) 읽기만. 전문 읽기·고치기·지우기 없음.
//   소식 줄 고치기·지우기·원문 읽기는 하지 않는다. 담당조직·프로젝트 목록과 업무공간 id는 읽기만 한다(drive-summary와 같은 읽기).
// 동작:
// - POST ?action=call: 통화 분석 파일(이미 Gemini가 만든 것) 읽기만. AI 없음. 업무면 업무 통화함(app_feed_items)에 저장.
//   개인·애매(CALL-개인통화함 2단계)는 요약·전문까지 개인 통화함(app_call_personal, 소유자만 읽는 별도 표)에 저장한다. 업무 표에는 넣지 않는다.
//   요약이 없는 옛 개인 기록·구분 없음은 개수만, 모양 다름은 판정 실패. 중복 확인은 두 표를 모두 본다(DB 트리거도 막는다).
//   CALL-업무기본: 분석이 '애매'(status 애매)로 본 통화만 서버가 다시 가른다(새 AI 호출 없음). ① 명진이 한 번 고른 상대(app_call_contact_choice, 열쇠 = 작업공간별 SHA-256, 번호·이름 원문 저장 없음)
//   → 고른 대로 ② 전사 파일 이름의 연락처에 담당조직 이름·약칭이나 업무 꼬리표가 들어 있으면 업무. 둘 다 아니면 '확인할 통화'로 남는다. 개인 판정·개인 번호 목록 통화는 그대로 개인.
//   저장한 통화마다 열쇠만 별도 표(app_call_contact_ref)에 한 줄 남긴다(옮길 때 선택을 기억하는 재료, 통화 표는 그대로). 연락처 이름·번호는 저장·로그에 쓰지 않는다. DB(migration 20261104200000) 적용 뒤에 배포한다.
//   CALLNAME(요청 #4503, _shared/call-counterpart.mjs): 상대 이름은 ① 전사 파일 이름의 연락처 이름(사람 이름이 있으면 확정) → ② 몸통 선택 칸 calendar
//   (통화 ±1시간 일정, 앱 스크립트가 보낼 때)이 한 사람을 가리킬 때 → ③ 분석 이름이 최근 7일 텔레그램 보낸 이 이름 하나와 맞을 때(읽기 전용 DB 함수
//   app_call_tg_names_near) → ④ 분석 본문 순으로 정한다. 근거 낱말은 넣은 뒤 DB 함수 app_call_counterpart_set으로 남긴다(표 권한 추가 없음, 함수가 없으면 로그만).
// - POST ?action=call_recheck(CALLNAME): 앱 스크립트 1회용 callFeed_recheckNames가 이미 들어온 통화의 분석 파일만 보낸다. 확신 높은 근거(①~③)가 나올 때만
//   app_call_counterpart_set으로 근거가 빈 줄 하나를 고친다. 응답은 결과 낱말(updated·kept·absent·skipped)뿐, 하루 상한 RECHECK_DAILY(인스턴스 메모리).
// - POST ?action=call_skip: 옛 보내기 스크립트가 개인 번호·연락처 목록으로 거른 수(개수만). 새 스크립트는 목록 통화도 ?action=call로 보낸다. 옛 스크립트 호환용으로 남긴다.
// - POST ?action=telegram: 방 하나·하루치 묶음마다 AI 한 번(공용 모듈 _shared/openai-responses.ts). 실패·형식 틀림이면 아무것도 저장하지 않음.
//   메시지 선택 칸 `backfill`(TGBACK ①, 요청 #4524): true인 메시지(수집기가 과거 구간을 거슬러 채운 것)는 parseTelegramBody에서 빼고 개수만 로그에 남긴다.
//   소식·AI 요약·할 일·잊지 말기 후보·그날 기록 재료 어디로도 가지 않는다(가족 방 family_tg도 같은 함수). 과거 메시지는 ?action=archive로만.
//   선택 칸 `senders`(TG-발언자이름 2단계): 라벨별 [{label, key?, name?, self?}] 40명 이하. 형식 검사 뒤 DB 함수 app_tg_senders_upsert(service_role 전용)에 넘겨
//   이름표·방/날짜 연결을 남긴다. key는 앱 스크립트가 HMAC으로 바꾼 값(번호 원문은 오지 않음). 이름·키·self는 AI 재료·raw_text·응답·로그에 넣지 않는다.
//   칸이 없으면 지금과 똑같이 동작한다. 칸이 틀렸거나 DB 함수가 실패해도 소식 저장은 계속하고 로그에 단계 코드만 남긴다.
//   선택 칸 `chat_kind`(user|group|channel)·`chat_username`(@ 없는 아이디)·`open_ref`(그날 첫 메시지 열기 값)(TG-방날짜묶기 2단계, 설계 6·3절):
//   형식이 틀리면 그 칸만 null로 버린다(요청은 막지 않음). AI 답의 `day`(headline + lines 3~4줄)는 같은 AI 호출에서 함께 받는다(호출 수 그대로).
//   소식 저장 뒤 DB 함수 app_feed_room_touch → app_feed_room_day_add(service_role 전용)를 차례로 부른다. 소식이 한 줄도 저장되지 않았거나 day가 틀리면 부르지 않고,
//   실패해도 소식 저장은 이미 끝났으므로 계속한다. 로그에는 단계 코드(TGDG_*)만 남기고 방 이름·아이디·요약은 남기지 않는다.
//   TG-1시간수집(10/28): 앱 스크립트가 1시간마다 새 메시지만 보낸다. 선택 칸 `cont`(true = 이 방·날은 앞서 보낸 적이 있음)면 방 수를 다시 세지 않는다.
//   AI 부르기 전에 읽기 전용 DB 함수 app_feed_room_day_context(service_role 전용)로 그 방·그날 앞서 저장된 소식(시각·제목·요약)을 읽어 재료에 붙이고,
//   AI가 그날 요약(day)을 앞서 모인 소식까지 합쳐 다시 쓰게 한다. 이렇게 쓴 요약은 묶음 이름 앞에 `c-`를 붙여 저장하고, 화면은 가장 나중의 `c-` 요약 하나를 그날 요약으로 쓴다.
//   함수가 없거나 읽기에 실패하면 앞서 모인 소식 없이 지금처럼 묶음 몫 요약(이름 앞 `c-` 없음)으로 저장한다.
//   FEAT-1029 ⑤(10/29): 같은 AI 호출의 소식마다 ask_me(나한테 온 질문·부탁, 단체방 전체 부탁 포함, 이미 답한 것 제외)를 함께 받는다.
//   FORGETWORK(2026-12-14 사용자 결정, 요청 4411 "업무를 요청받은 즉시 거의 해 … 이 기능 자체를 내가 쓸 일이 거의 없더라"):
//   ask=true인 소식을 챙길 것 후보(업무 잊지 말기 제안)로 넣던 길은 없앴다. 요청은 알아보되 개수만 로그에 남기고 후보 표에는 넣지 않는다.
//   이미 쌓인 후보 줄·DB 함수(app_todo_candidate_from_telegram*)는 지우지 않는다(데이터 보존). 앞서 올린 처리 전 요청을 내가 답하면
//   '이미 함(저절로)'으로 옮기는 길(autoDoneEarlier·autoDoneOtherRooms)은 쌓인 줄 정리라 그대로 둔다.
//   TODO-내일만(10/29 결정): ask_me.to(me|all)를 함께 받는다. 단체방 전체 부탁(all)은 기본으로 빼고, 개인 대화방이거나 사람별 예외 방
//   (app_todo_ask_rooms, 서버 전용 읽기 함수 app_todo_ask_filter)일 때만 후보로 올린다. 같은 함수가 주는 [내 일 아님] 예시를 재료에 붙인다.
// - 하루 숫자는 app_feed_days에 더한다. 받은 요청 수(batch_count)·AI 사용량(ai_*)은 받은 날(한국 날짜) 줄, 나머지는 내용 날짜 줄.
//   통화 숫자의 뜻(2단계 정리): total_count = 받은 전사 수(업무·개인함 저장·개수만 모두), kept_count = 업무 통화함에 저장한 줄,
//   personal_count·unsure_count = 줄 없이 **개수만** 센 통화(요약 없는 옛 개인 기록 등. 개인 통화함에 저장한 통화는 세지 않는다: 그 수는 개인 표의 실제 줄 수),
//   failed_count = 판정 실패.
// - POST ?action=telegram_senders(TG-발언자이름 소급, 설계 telegram-sender-names.md 3.3절 방법 나): 앱 스크립트 1회용 tgFeed_backfillSenders가
//   Drive에 남은 지난 메시지로 다시 만든 방·하루치 이름표만 보낸다. 몸통은 {day, room_key, senders:[{label, key, name?, self?}]}만(key 필수, 1~40명).
//   형식 검사는 telegram의 senders와 같은 parseSenders를 쓰되, 어디가 틀리면 400(소식이 없으니 버리고 계속할 것이 없다).
//   DB 함수 app_tg_senders_upsert만 부른다. 메시지·소식(app_feed_items)·AI·방 표·하루 숫자(app_feed_days)는 건드리지 않는다.
//   이미 있는 방/날짜 연결은 DB 함수가 바꾸지 않는다(충돌 수만 셈). auto_name·is_self는 DB 함수 규칙대로(coalesce) 채운다.
//   하루 상한은 telegram 묶음 상한과 따로, 인스턴스 메모리로 SENDERS_BACKFILL_DAILY(500)회. 응답·로그에는 건수와 단계 코드만(이름·키 없음).
// - POST ?action=context(CALL-맥락문서·CALL-맥락사람): 읽기 전용. 몸통은 `{}`만. 담당조직(쓰지 않음 제외)·진행 중 프로젝트의 **이름 문자열**과
//   "조직 — 이름 직함" 목록을 돌려준다(context.ts). 사람 목록은 읽기 전용 DB 함수 app_call_context_people(service_role 실행)만 부르고(표는 직접 읽지 않음),
//   함수가 없으면(404) 지금처럼 이름만 돌려준다. DB에 쓰지 않는다. 하루 20회 상한은 인스턴스 메모리로만 센다. 번호·메모·통화 내용·ID는 응답에 없다.
// - POST ?action=scrap(NEWS-클리핑 B2, 설계 news-clipping.md 2.1): 앱 스크립트 tgScrap_run_이 명진이 구독하는 텔레그램 채널(Drive 수집 폴더)의
//   새 줄 'YYYY-MM-DD HH:MM:SS URL'에서 뽑은 기사 주소를 보낸다. 몸통은 {items:[{url, at?}]}만(1~SCRAP_MAX_ITEMS개, 칸 추가·작업공간 칸 400).
//   작업공간은 텔레그램과 같은 운영자 기능 확인(app_operator_feature_workspace 'telegram' — private.app_workspace_has_feature)으로 서버가 정한다.
//   주소는 news-feed와 같은 규칙(_shared/news-url.ts): https만·기본 포트·사용자 정보 없음·내부 이름·IP 숫자·Supabase 아님(openArticleUrl),
//   추적 값(utm_* 등)·조각(#) 떼기(cleanArticleUrl), 겹침 판정 url_key(urlKey). 규칙에 안 맞는 줄은 버리고 개수만 센다(rejected).
//   공용 기사 app_news_articles(origin 'tg_scrap', lane 'channel', state 'pending')에 한 줄씩 넣고, 같은 url_key가 이미 있으면 무시한다(duplicate).
//   AI·바깥 읽기 없음 — 제목·본문·요약은 news-feed가 나중에 채운다. 하루 상한 SCRAP_DAILY_REQUESTS회(인스턴스 메모리).
// - FAMILY-잊지말기 3단계(설계 docs/design/tg-personal.md 2·3·7·8절): 가족 1명 '잊지 말기' 한 줄 뽑기. 결과는 표 app_family_notes(원문 칸 없음)에만 넣는다.
//   POST ?action=family_tg: 앱 스크립트가 가족 방 하나(속성 TG_FEED_FAMILY_ROOM)의 1시간 새 메시지 묶음을 보낸다. 몸통은 telegram과 같은 모양에서
//   room_label·senders·chat_* 칸을 받지 않고(있으면 400) 선택 칸 `self`(내가 보낸 라벨 목록)만 더 받는다. 보내는 사람은 AI에 '나'/'상대'로만 보인다.
//   작업공간은 운영자 기능 family(app_operator_feature_workspace)로 서버가 정한다. 하루 묶음 상한·한 달 AI 상한은 telegram 줄(app_feed_days 'telegram')에 함께 센다.
//   POST ?action=call + `family: true`(속성 CALL_FEED_FAMILY_LIST의 통화): 분석 결과와 상관없이 개인으로 개인 통화함에만 저장하고(업무 통화함·상대 기억에 넣지 않음),
//   개인 통화함 저장이 새로 성공했을 때만 같은 요청 안에서 뽑기를 한 번 한다. 뽑기가 실패해도 통화 저장은 성공으로 둔다(로그에 단계 코드만).
//   뽑기 AI 호출은 인스턴스 메모리로 하루 FAMILY_DAILY_AI번까지. 대화·전사 원문은 AI에 보낸 뒤 버린다(저장·로그·응답에 없음).
//   서버 쪽 거름: 가족 방의 줄은 source_ref에 방 표(작업공간 + 방 번호의 해시 16자)를 담는다. 같은 방 번호로 ?action=telegram이 오면 400 FAMILY_ROOM으로
//   거절해 업무 소식 표에 들어가지 않게 한다(앱 스크립트가 먼저 빼는 것이 첫째 장치, 이것은 둘째 장치).
//   할 일·일정·원장·업무일지를 만들지 않는다. 화면에서 명진이 눌러야만 생긴다(4단계).
// - POST ?action=archive(TG-수집함찾기 ③, 설계 docs/design/telegram-archive-search.md 3-3절): 앱 스크립트 tgArchive_*가 텔레그램 메시지 글·첨부 이름을
//   '찾기용 사본'으로 보낸다(archive.ts). AI 없음. 몸통 {room_key, room_label, messages:[{id, at, sender_key?, text?, reply_to?, forwarded?, grouped_id?,
//   file_name?, file_kind?, drive_file_id?, md5?}]} 300개·200 KB 이하. app_tg_archive_messages(migration 20261201153000의 칸 단위 insert)에 넣고
//   같은 메시지는 건너뛴다. 문서 md5는 app_tg_archive_files에 한 줄. 작업공간은 telegram 기능, 가족 방은 400 FAMILY_ROOM. 하루 상한 ARCHIVE_DAILY_REQUESTS(인스턴스 메모리).
// 응답·로그에는 개수와 단계 코드만 넣는다. 원문·요약·이름·주소·오류 원문은 넣지 않는다.
import { askReplied, AUTO_DONE_REPLIED, messagedAfter, type ReplyMsg } from "./replied.ts";
import { ARCHIVE_DAILY_REQUESTS, ARCHIVE_MAX_BYTES, ArchiveFail, parseArchiveBody, runArchive } from "./archive.ts";
import { readBoundedJson } from "../_shared/bounded-json.mjs";
import { cleanArticleUrl, openArticleUrl, urlKey } from "../_shared/news-url.ts";
import { makeFeedReader } from "../_shared/feed-fetch.ts";
import { countWhy, peekTitleWhy, titleKey } from "../_shared/page-title.ts";
import { sameArticleTitle } from "../_shared/same-article.ts";
import { readerUserAgent } from "../_shared/reader-headers.ts";
import { aiConfigFrom, callOpenAi, estimateKrw, isIncomplete, outputText, tokenCount } from "../_shared/openai-responses.ts";
import { FUNCTION_FEATURES, recordAiUsageEvent } from "../_shared/ai-features.mjs";
import { organizationOptions, projectOptions } from "../ai-assist/library-fill.ts";
import {
  CALL_LIMITS, type CalendarClue, type CallClues, callAtMs, type CallPromise, callPromisesToMe, type CallResolve, cleanLine, cluesWanted, contactDigest, contactIsWork, contactNorm, contactRaw,
  type CounterpartBasis, kstDay, type OrgRow, parseCall, recheckCounterpart, sourceTxtNameOf,
} from "./call-analysis.ts";
import { buildContext, CONTEXT_LIMITS, CONTEXT_PEOPLE_FN, CONTEXT_PEOPLE_ROWS } from "./context.ts";
import {
  FAMILY_INSTRUCTIONS, FAMILY_LIMITS, FAMILY_NAME_ENV, FAMILY_SCHEMA, familyCallBox, familyCallMaterial, familyNameFrom, familyNamed, familySpouseNamed, familyTelegramMaterial, familyUnname, familyDropSelfOnly,
  familyCallSpeakers, familyFinish, familyTelegramWho, type FamilyMessage, type FamilyRecent, type FamilyWho, parseFamily,
} from "./family.ts";
import {
  parseBargainDates, parseTelegram, rawLines, TELEGRAM_BARGAIN_INSTRUCTIONS, TELEGRAM_INSTRUCTIONS, TELEGRAM_SCHEMA, TELEGRAM_SCHEMA_BARGAIN, telegramMaterial, type LinkOption, type TgBargainDate, tgOrgEvidenced, TG_LIMITS, type TgDay, type TgEarlier, type TgMessage, type TgOpenPromise, type TgPromise,
} from "./telegram.ts";

export type Env = (name: string) => string | undefined;
export type Log = (code: string, detail?: Record<string, unknown>) => void;
export type CollectorFeedDeps = {
  env: Env;
  fetch?: typeof fetch;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: Log;
};

// MULTI-노조사용자 단계 ①: 저장할 작업공간은 고정 이름이 아니라 서버 허용 표(public.app_operator_features)에서 정한다.
// 그 기능(통화 calls·텔레그램 telegram)이 허용된 작업공간이 정확히 하나일 때만 그 id를 돌려주는 DB 함수(service_role 전용).
export const FEATURE_WORKSPACE_FN = "app_operator_feature_workspace";
export const SECRET_HEADER = "x-collector-feed-secret";
export const SECRET_NAME = "COLLECTOR_FEED_SECRET";
export const SECRET_MIN_CHARS = 32;
// 다른 입구의 비밀 헤더는 여기서 열쇠가 아니다(붙어 있으면 401).
const FOREIGN_SECRET_HEADERS = ["x-drive-summary-cron-secret", "x-collector-heartbeat-secret"];

// 크기 상한(설계 4.4절: 합계 200 KB). 몸통은 JSON 글자 이스케이프 여유를 둔다.
export const MAX_BODY_BYTES = 240 * 1024;
export const TRANSCRIPT_BYTES = 200 * 1024;
export const RAW_TEXT_BYTES = 204800;
// 하루 상한(설계 4.4절): 받은 날 기준 통화 요청 200건, 텔레그램 묶음 150개(TG-방날짜묶기 결정 2: 80에서 올림, 밀린 방×날을 약 1주에 풀기 위함. 한 달 AI 상한 6,000원은 그대로). 넘으면 429.
// 통화는 업무·개인이 한 줄(app_feed_days 'call')에 합산된다. 개인 통화 내용까지 보내게 되어 50에서 올렸다
// (줄은 source 'call'·'telegram'만 허용하므로 업무·개인을 따로 세려면 DB 변경이 필요해 이번 단계에서는 올리기로 한다. 비밀값 인증 뒤의 남용 방지선이다).
// TG-1시간수집(10/28): 1시간마다 방별로 새 메시지만 보내므로 묶음 수가 늘어 텔레그램을 300으로 올림(07~23시 17번 × 활동 방 약 15곳 ≈ 255 + 밀린 날 여유).
// 한 달 AI 상한 6,000원은 그대로이므로 비용 상한은 바뀌지 않는다.
export const DAILY_LIMITS = Object.freeze({ call: 200, telegram: 300 });
// 이 기능 한 달 AI 상한(Q7): 6,000원. ai-assist의 15,000원 상한과 따로 센다(app_feed_days.ai_*).
export const MONTHLY_LIMIT_KRW = 6000;
// 내용 날짜는 오늘(한국 날짜)부터 92일 전까지만 받는다(미래 날짜·오래된 날짜 거절).
export const MAX_PAST_DAYS = 92;

// AI 설정은 ai-assist와 같은 열쇠·모델·가격 기본값(설계 4.4절). 모델·가격은 _shared/ai-model.ts 한 곳.
export const OPENAI_URL = "https://api.openai.com/v1/responses";
export const KEY_NAME = "WEB2_OPENAI_API_KEY";
// 모델·가격 기본값은 _shared/ai-model.ts 한 곳(운영 값은 WEB2_AI_MODEL·WEB2_AI_PRICE_*로 바꿀 수 있음).
import { AI_REASONING_TOKEN_HEADROOM, DEFAULT_AI_MODEL, DEFAULT_PRICE_IN_KRW_PER_MTOK, DEFAULT_PRICE_OUT_KRW_PER_MTOK } from "../_shared/ai-model.ts";
export { DEFAULT_PRICE_IN_KRW_PER_MTOK, DEFAULT_PRICE_OUT_KRW_PER_MTOK };
export const DEFAULT_MODEL = DEFAULT_AI_MODEL;
export const OPENAI_TIMEOUT_MS = 45000;
export const RETRY_DELAY_MS = 1000;
const OPENAI_RESPONSE_BYTES = 256 * 1024;
const DB_RESPONSE_BYTES = 1024 * 1024;

// NEWS-클리핑 B2: 채널 기사 입구(action=scrap) 상한. 한 번에 50줄, 하루 요청 100번(인스턴스 메모리, telegram_senders와 같은 방식).
export const SCRAP_MAX_ITEMS = 50;
export const SCRAP_DAILY_REQUESTS = 100;
// 스크랩 시각(at)은 지금보다 10분 넘게 앞서거나 MAX_PAST_DAYS보다 오래되면 그 줄을 버린다.
const SCRAP_FUTURE_MS = 10 * 60 * 1000;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DRIVE_ID = /^[A-Za-z0-9_-]{10,200}$/;
const ROOM_KEY = /^[A-Za-z0-9_.:-]{1,100}$/;
const MESSAGE_REF = /^[A-Za-z0-9_.:-]{1,40}$/;
const SENDER = /^[A-Z]{1,3}$/;
const SENDER_KEY = /^[0-9a-f]{16,32}$/;
const SENDER_NAME_CHARS = 40;
const SENDERS_MAX = 40;
// 이름 칸에 전화번호·@아이디가 들어오면 이름만 버린다(수집기 계약상 오면 안 되는 값, 설계 4절).
const SENDER_NAME_REJECT = /^@|^\+?[\d\s().-]{7,}$/;
export const SENDERS_FN = "app_tg_senders_upsert";
// 소급 보내기(action=telegram_senders) 하루 상한. telegram 묶음 상한(DAILY_LIMITS.telegram)과 따로 센다(인스턴스 메모리, context와 같은 방식).
export const SENDERS_BACKFILL_DAILY = 500;
// CALLNAME 다시 확정(action=call_recheck) 하루 상한(인스턴스 메모리, 통화 92일치를 한 번 훑을 만큼).
export const RECHECK_DAILY = 2000;
export const NAMES_FN = "app_tg_sender_names_for_day";
// TG-방날짜묶기: 방 정보·하루 요약 DB 함수(migration 20261027010000, service_role 전용).
export const ROOM_TOUCH_FN = "app_feed_room_touch";
export const ROOM_DAY_ADD_FN = "app_feed_room_day_add";
// TG-1시간수집: 그 방·그날 앞서 저장된 소식 읽기(migration 20261028030000, service_role 전용, 읽기만).
export const ROOM_DAY_CONTEXT_FN = "app_feed_room_day_context";
// FORGETWORK(2026-12-14): 나한테 온 요청을 챙길 것 후보로 넣던 DB 함수 셋(app_todo_candidate_from_telegram·_at·_ask)은 더 부르지 않는다(함수·쌓인 줄은 그대로).
// FORGET-이미한일빼기(migration 20261125120000, service_role 전용): 이 방의 처리 전 텔레그램 요청(id·요청 시각·번호만, 글 없음) 읽기와,
// 그 뒤 내가 답한 것을 '이미 함(저절로)'으로 옮기기 — 앞서 쌓인 처리 전 줄 정리라 그대로 둔다.
export const OPEN_ASKS_FN = "app_todo_tg_open_asks";
// ② 다른 방 답: 1:1 방 상대가 다른 방에서 한 처리 전 요청의 id·시각만 읽는다(상대는 DB 이름표 표로 정함, 같은 migration). 없으면(404) 조용히 건너뜀.
export const OPEN_ASKS_PEER_FN = "app_todo_tg_open_asks_peer";
export const AUTO_DONE_FN = "app_todo_tg_auto_done";
// TODO-내일만(migration 20261029210000, service_role 전용, 읽기만): 이 방이 '전체 부탁도 올릴' 예외 방인지 + [내 일 아님] 예시.
// 함수가 없거나 읽기에 실패하면 예외 방 없음·예시 없음으로 본다(단체방 전체 부탁은 기본으로 빼므로 닫힌 쪽).
export const ASK_FILTER_FN = "app_todo_ask_filter";
// FAMILY-잊지말기: 잊지 말기 표(migration 20261105100000, service_role은 칸별 넣기 + 여덟 칸 읽기만).
export const FAMILY_TABLE = "app_family_notes";
// 뽑기 AI 호출 하루 상한(인스턴스 메모리, 텔레그램 묶음 + 통화). 보통 하루 약 10번, 많은 날 약 20번(설계 8절)의 두 배.
export const FAMILY_DAILY_AI = 40;
// 내가 보낸 라벨 목록(family_tg의 self) 최대 수.
const FAMILY_SELF_MAX = 10;
// 표 검사와 같은 Drive 링크 모양(이것과 다르면 링크 없이 넣는다).
const FAMILY_DRIVE_URL = /^https:\/\/(drive|docs)\.google\.com\/[A-Za-z0-9_./?=&%-]+$/;
// 그날 요약을 앞서 모인 소식까지 합쳐 다시 쓴 묶음 표시(화면 app/tg-day-model.mjs CUMULATIVE_PREFIX와 같음).
export const CUMULATIVE_PREFIX = "c-";
const CHAT_KINDS = ["user", "group", "channel"];
const CHAT_USERNAME = /^[A-Za-z][A-Za-z0-9_]{4,31}$/;
const OPEN_REF = /^[A-Za-z0-9_.:@/-]{1,100}$/;
const DRIVE_URL = /^https:\/\/(drive|docs)\.google\.com\/[^\s\u0000-\u001f\u007f]*$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/;

class Fail extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" },
  });

// SHA-256으로 두 값을 같은 길이로 만든 뒤 끝까지 비교한다(일찍 멈추지 않음). drive-summary core.mjs secretMatches와 같다.
export async function secretMatches(given: string | null, expected: string | undefined) {
  if (!expected || expected.length < SECRET_MIN_CHARS || !given || given.length > 4096) return false;
  const digest = (value: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  const aa = new Uint8Array(a), bb = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < aa.length; i++) diff |= aa[i] ^ bb[i];
  return diff === 0;
}

const bytes = (s: string) => new TextEncoder().encode(s).length;
const isInt = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isSafeInteger(v) && v >= min && v <= max;
const exactKeys = (o: Record<string, unknown>, required: string[], optional: string[] = []) => {
  const keys = Object.keys(o);
  return required.every((k) => keys.includes(k)) && keys.every((k) => required.includes(k) || optional.includes(k));
};
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
function validDay(value: unknown, today: string): value is string {
  if (typeof value !== "string" || !DAY.test(value)) return false;
  const t = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === value && value <= today && value >= addDays(today, -MAX_PAST_DAYS);
}
// 원문 사본 상한(204800 bytes) 안으로 자른다(글자 경계에서).
function capBytes(s: string, max: number) {
  if (bytes(s) <= max) return s;
  let out = "", used = 0;
  for (const ch of s) {
    const n = bytes(ch);
    if (used + n > max) break;
    out += ch;
    used += n;
  }
  return out;
}
async function sha256Hex(value: string) {
  const d = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  return [...d].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---- 몸통 검사 ------------------------------------------------------------------------------------------------------

// CALLNAME 선택 칸 calendar: 앱 스크립트가 통화 시각 ±1시간 일정을 보낼 때 [{start, end, title, people:[이름]}] 20개까지.
// 상대 이름 맞추기에만 쓰고 저장·로그·응답에 남기지 않는다. 틀린 줄은 버리고(통화 저장 우선), 칸 모양 자체가 틀리면 칸을 통째로 버린다.
export const CALENDAR_CLUES = Object.freeze({ items: 20, title: 200, people: 30, person: 60 });
export function parseCalendarClues(value: unknown): CalendarClue[] {
  if (!Array.isArray(value)) return [];
  const out: CalendarClue[] = [];
  const iso = (v: unknown) => typeof v === "string" && v.length <= 40 && Number.isFinite(Date.parse(v));
  for (const e of value.slice(0, CALENDAR_CLUES.items)) {
    if (!e || typeof e !== "object" || Array.isArray(e)) continue;
    const r = e as Record<string, unknown>;
    if (!iso(r.start) || !(r.end === undefined || iso(r.end))) continue;
    const title = typeof r.title === "string" ? [...r.title].slice(0, CALENDAR_CLUES.title).join("") : "";
    const people = Array.isArray(r.people)
      ? r.people.filter((p): p is string => typeof p === "string" && p.length <= CALENDAR_CLUES.person).slice(0, CALENDAR_CLUES.people) : [];
    out.push({ start: r.start as string, end: (r.end ?? r.start) as string, title, people });
  }
  return out;
}

type CallInput = { ref: string; analysis_md: string; transcript: string; drive_url: string | null; family: boolean; calendar: CalendarClue[] };
export function parseCallBody(b: Record<string, unknown>): CallInput {
  if (!exactKeys(b, ["ref", "analysis_md", "transcript"], ["drive_url", "family", "calendar"])) throw new Fail(400, "INVALID_BODY");
  // FAMILY-잊지말기: family는 true만 받는다(없으면 지금과 같음).
  if (b.family !== undefined && b.family !== true) throw new Fail(400, "INVALID_BODY");
  if (typeof b.ref !== "string" || !DRIVE_ID.test(b.ref)) throw new Fail(400, "INVALID_BODY");
  if (typeof b.analysis_md !== "string" || !b.analysis_md.trim() || bytes(b.analysis_md) > CALL_LIMITS.analysisBytes) throw new Fail(400, "INVALID_BODY");
  if (typeof b.transcript !== "string" || bytes(b.transcript) > TRANSCRIPT_BYTES) throw new Fail(400, "INVALID_BODY");
  if (bytes(b.analysis_md) + bytes(b.transcript) > CALL_LIMITS.totalBytes) throw new Fail(413, "BODY_TOO_LARGE");
  const url = b.drive_url ?? null;
  if (url !== null && (typeof url !== "string" || url.length > 500 || !DRIVE_URL.test(url))) throw new Fail(400, "INVALID_BODY");
  return { ref: b.ref, analysis_md: b.analysis_md, transcript: b.transcript, drive_url: url as string | null, family: b.family === true, calendar: parseCalendarClues(b.calendar) };
}

// CALLNAME ?action=call_recheck: 이미 들어온 통화 한 건의 상대를 다시 확정. 몸통 {ref, analysis_md, calendar?} — 전사본은 받지 않는다.
type RecheckInput = { ref: string; analysis_md: string; calendar: CalendarClue[] };
export function parseRecheckBody(b: Record<string, unknown>): RecheckInput {
  if (!exactKeys(b, ["ref", "analysis_md"], ["calendar"])) throw new Fail(400, "INVALID_BODY");
  if (typeof b.ref !== "string" || !DRIVE_ID.test(b.ref)) throw new Fail(400, "INVALID_BODY");
  if (typeof b.analysis_md !== "string" || !b.analysis_md.trim() || bytes(b.analysis_md) > CALL_LIMITS.analysisBytes) throw new Fail(400, "INVALID_BODY");
  return { ref: b.ref, analysis_md: b.analysis_md, calendar: parseCalendarClues(b.calendar) };
}

type SkipInput = { day: string; personal: number; short: number };
export function parseSkipBody(b: Record<string, unknown>, today: string): SkipInput {
  if (!exactKeys(b, ["day", "personal", "short"])) throw new Fail(400, "INVALID_BODY");
  if (!validDay(b.day, today) || !isInt(b.personal, 0, 500) || !isInt(b.short, 0, 500)) throw new Fail(400, "INVALID_BODY");
  return { day: b.day, personal: b.personal, short: b.short };
}

export type TgSender = { label: string; key?: string; name?: string; self?: boolean };
type TelegramInput = {
  day: string; room_key: string; room_label: string; total: number; part: number; attempt: number; cont: boolean; messages: TgMessage[];
  senders: TgSender[]; sendersInvalid: boolean; sendersSkipped: number; oddDropped: number;
  chat_kind: string | null; chat_username: string | null; open_ref: string | null; roomInfoDropped: number;
  backfillDropped: number;   // TGBACK ①: backfill 표시라 뺀 메시지 수(숫자만 로그에)
};
// 방 번호(room_key, 수집기 방 폴더 이름 앞 번호) 모양 → 방 종류(TODO-내일만 3). 텔레그램 표시 번호 규칙:
// 양수 = 1:1 대화(user), -100으로 시작 = 채널 또는 슈퍼그룹(둘을 가를 수 없어 null), 그 밖의 음수 = 기본 단체방(group).
// 숫자가 아니면 null. 앱 스크립트가 chat_kind를 보내면 그 값이 이긴다(이 함수는 비었을 때만 쓴다).
export function roomKindFromKey(roomKey: string): "user" | "group" | null {
  if (/^[1-9][0-9]{0,19}$/.test(roomKey)) return "user";
  if (/^-100[0-9]+$/.test(roomKey)) return null;
  if (/^-[1-9][0-9]{0,19}$/.test(roomKey)) return "group";
  return null;
}
// 선택 칸 chat_kind·chat_username·open_ref 검사. 틀린 칸은 null로 버리고 버린 칸 수만 센다(소식 저장 우선). 값은 어디에도 남기지 않는다.
function parseRoomInfo(b: Record<string, unknown>) {
  let dropped = 0;
  const pick = (name: string, ok: (v: string) => boolean, norm: (v: string) => string = (v) => v) => {
    const v = b[name];
    if (v === undefined || v === null) return null;
    const n = typeof v === "string" ? norm(v) : "";
    if (!n || !ok(n)) { dropped++; return null; }
    return n;
  };
  const chat_kind = pick("chat_kind", (v) => CHAT_KINDS.includes(v));
  const chat_username = pick("chat_username", (v) => CHAT_USERNAME.test(v), (v) => v.replace(/^@/, ""));
  const open_ref = pick("open_ref", (v) => OPEN_REF.test(v));
  return { chat_kind, chat_username, open_ref, dropped };
}
// 선택 칸 senders 검사. 어디가 틀렸든 요청 전체를 막지 않고 senders만 버린다(소식 저장 우선). 이름·키 값은 어디에도 남기지 않는다.
// labelsInMessages가 null이면(소급 보내기) 메시지와 맞춰 보지 않고 모든 라벨을 받는다.
function parseSenders(raw: unknown, labelsInMessages: Set<string> | null) {
  const empty = { senders: [] as TgSender[], invalid: false, skipped: 0, oddDropped: 0 };
  if (raw === undefined) return empty;
  const bad = { ...empty, invalid: true };
  if (!Array.isArray(raw) || raw.length > SENDERS_MAX) return bad;
  const seen = new Set<string>();
  const out: TgSender[] = [];
  let skipped = 0, oddDropped = 0;
  for (const item of raw as unknown[]) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return bad;
    const e = item as Record<string, unknown>;
    if (!exactKeys(e, ["label"], ["key", "name", "self"])) return bad;
    if (typeof e.label !== "string" || !SENDER.test(e.label) || seen.has(e.label)) return bad;
    seen.add(e.label);
    const entry: TgSender = { label: e.label };
    if (e.key !== undefined && e.key !== null) {
      if (typeof e.key !== "string" || !SENDER_KEY.test(e.key)) return bad;
      entry.key = e.key;
    }
    if (e.name !== undefined && e.name !== null) {
      if (typeof e.name !== "string" || /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/.test(e.name)) return bad;
      const name = e.name.normalize("NFC").trim();
      if (!name || [...name].length > SENDER_NAME_CHARS) return bad;
      if (SENDER_NAME_REJECT.test(name)) oddDropped++;
      else entry.name = name;
    }
    if (e.self !== undefined && e.self !== null) {
      if (typeof e.self !== "boolean") return bad;
      // true만 넘긴다(TODO-내일만 3). false는 '모름'과 같게 버려서, 화면에서 손으로 붙인 '나' 표시(app_tg_sender_set_self)를
      // 수집기의 false가 다시 지우지 않게 한다(DB upsert는 self가 없으면 기존 값을 둔다).
      if (e.self) entry.self = true;
    }
    // 이 묶음의 메시지에 없는 라벨은 건너뛴다(묶음이 나뉘면 같은 목록이 모든 묶음에 오므로 오류가 아니다).
    if (labelsInMessages && !labelsInMessages.has(entry.label)) { skipped++; continue; }
    out.push(entry);
  }
  return { senders: out, invalid: false, skipped, oddDropped };
}
export function parseTelegramBody(b: Record<string, unknown>, today: string): TelegramInput {
  if (!exactKeys(b, ["day", "room_key", "room_label", "total", "messages"], ["part", "attempt", "cont", "senders", "chat_kind", "chat_username", "open_ref"])) throw new Fail(400, "INVALID_BODY");
  if (!validDay(b.day, today)) throw new Fail(400, "INVALID_BODY");
  if (typeof b.room_key !== "string" || !ROOM_KEY.test(b.room_key)) throw new Fail(400, "INVALID_BODY");
  const label = typeof b.room_label === "string" && !/[\u0000-\u001f\u007f]/.test(b.room_label) ? cleanLine(b.room_label, 100) : null;
  if (!label) throw new Fail(400, "INVALID_BODY");
  const part = b.part ?? 1, attempt = b.attempt ?? 1;
  if (!isInt(part, 1, 50) || !isInt(attempt, 1, 3)) throw new Fail(400, "INVALID_BODY");
  const cont = b.cont ?? false;
  if (typeof cont !== "boolean") throw new Fail(400, "INVALID_BODY");
  if (!Array.isArray(b.messages) || b.messages.length > TG_LIMITS.messages) throw new Fail(400, "INVALID_BODY");
  if (!isInt(b.total, b.messages.length, 5000)) throw new Fail(400, "INVALID_BODY");
  const seen = new Set<string>();
  const messages: TgMessage[] = [];
  let backfillDropped = 0;
  for (const raw of b.messages as unknown[]) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw new Fail(400, "INVALID_BODY");
    const m = raw as Record<string, unknown>;
    if (!exactKeys(m, ["ref", "at", "sender", "text"], ["reply_to", "forwarded", "backfill"])) throw new Fail(400, "INVALID_BODY");
    if (typeof m.ref !== "string" || !MESSAGE_REF.test(m.ref) || seen.has(m.ref)) throw new Fail(400, "INVALID_BODY");
    if (typeof m.sender !== "string" || !SENDER.test(m.sender)) throw new Fail(400, "INVALID_BODY");
    if (typeof m.text !== "string" || !m.text.trim() || [...m.text].length > TG_LIMITS.messageChars) throw new Fail(400, "INVALID_BODY");
    const at = typeof m.at === "string" && ISO.test(m.at) ? Date.parse(m.at) : NaN;
    if (!Number.isFinite(at) || kstDay(at) !== b.day) throw new Fail(400, "INVALID_BODY");
    const reply = m.reply_to ?? null;
    if (reply !== null && (typeof reply !== "string" || !MESSAGE_REF.test(reply))) throw new Fail(400, "INVALID_BODY");
    const fwd = m.forwarded ?? false;
    if (typeof fwd !== "boolean") throw new Fail(400, "INVALID_BODY");
    const back = m.backfill === undefined ? false : m.backfill;
    if (typeof back !== "boolean") throw new Fail(400, "INVALID_BODY");
    seen.add(m.ref);
    // TGBACK ①(요청 #4524): 수집기가 과거 구간을 거슬러 읽어 채운 메시지(backfill 표시)는 소식·AI 요약·할 일 후보·잊지 말기 후보·
    // 그날 기록 재료(app_feed_items 뒤 흐름 전부)로 보내지 않는다. 검사는 이 한 곳(가족 방 family_tg도 이 함수를 쓴다).
    // 개수에만 남긴다(backfillDropped). 과거 메시지는 수집함 보관(?action=archive, AI 없음)으로만 들어간다.
    if (back) { backfillDropped++; continue; }
    messages.push({ ref: m.ref, at, sender: m.sender, text: m.text.normalize("NFC"), reply_to: reply as string | null, forwarded: fwd });
  }
  messages.sort((x, y) => x.at - y.at || (x.ref < y.ref ? -1 : x.ref > y.ref ? 1 : 0));
  const sp = parseSenders(b.senders, new Set(messages.map((m) => m.sender)));
  const room = parseRoomInfo(b);
  // 방 종류를 앱 스크립트가 보내지 않으면(지금 판은 room.json을 읽지 않는다) 방 번호 모양으로 정한다(roomKindFromKey).
  const chatKind = room.chat_kind ?? roomKindFromKey(b.room_key);
  return {
    day: b.day, room_key: b.room_key, room_label: label, total: b.total, part, attempt, cont, messages,
    senders: sp.senders, sendersInvalid: sp.invalid, sendersSkipped: sp.skipped, oddDropped: sp.oddDropped,
    chat_kind: chatKind, chat_username: room.chat_username, open_ref: room.open_ref, roomInfoDropped: room.dropped, backfillDropped,
  };
}

// 소급 보내기 몸통(action=telegram_senders). 정해진 세 칸만, key 없는 사람은 받지 않는다(키 없이 새 사람을 만들지 않게).
type SendersInput = { day: string; room_key: string; senders: TgSender[]; oddDropped: number };
export function parseSendersBody(b: Record<string, unknown>, today: string): SendersInput {
  if (!exactKeys(b, ["day", "room_key", "senders"])) throw new Fail(400, "INVALID_BODY");
  if (!validDay(b.day, today)) throw new Fail(400, "INVALID_BODY");
  if (typeof b.room_key !== "string" || !ROOM_KEY.test(b.room_key)) throw new Fail(400, "INVALID_BODY");
  if (!Array.isArray(b.senders) || !b.senders.length) throw new Fail(400, "INVALID_BODY");
  const sp = parseSenders(b.senders, null);
  if (sp.invalid || !sp.senders.length || sp.senders.some((s) => !s.key)) throw new Fail(400, "INVALID_BODY");
  return { day: b.day, room_key: b.room_key, senders: sp.senders, oddDropped: sp.oddDropped };
}

// 가족 방 묶음(action=family_tg). telegram 몸통과 같은 검사를 쓰되 방 이름·이름표·방 정보 칸은 받지 않는다(있으면 400).
type FamilyTgInput = { day: string; room_key: string; total: number; part: number; attempt: number; messages: TgMessage[]; self: Set<string> };
export function parseFamilyTgBody(b: Record<string, unknown>, today: string): FamilyTgInput {
  if (!exactKeys(b, ["day", "room_key", "total", "messages"], ["part", "attempt", "cont", "self"])) throw new Fail(400, "INVALID_BODY");
  const self = new Set<string>();
  if (b.self !== undefined) {
    if (!Array.isArray(b.self) || b.self.length > FAMILY_SELF_MAX) throw new Fail(400, "INVALID_BODY");
    for (const l of b.self as unknown[]) {
      if (typeof l !== "string" || !SENDER.test(l)) throw new Fail(400, "INVALID_BODY");
      self.add(l);
    }
  }
  const { self: _s, ...rest } = b;
  const t = parseTelegramBody({ ...rest, room_label: "family" }, today);
  return { day: t.day, room_key: t.room_key, total: t.total, part: t.part, attempt: t.attempt, messages: t.messages, self };
}

// ---- DB(service role, 칸별 grant 안) ---------------------------------------------------------------------------------

type Db = {
  get: (path: string) => Promise<Record<string, unknown>[]>;
  insert: (table: string, row: Record<string, unknown>) => Promise<"ok" | "conflict">;
  patch: (path: string, body: Record<string, unknown>) => Promise<number>;
  // 읽기 전용 DB 함수 호출. 함수가 없으면(404) "missing", 그 밖의 실패는 503.
  rpc: (fn: string, args: Record<string, unknown>) => Promise<{ rows: Record<string, unknown>[] } | "missing">;
  // 쓰기 DB 함수 호출(결과가 jsonb 한 개). 던지지 않고 단계 코드만 돌려준다: 이름·키가 든 오류 본문은 코드 글자(TG_SENDER_*·TGDG_*)만 뽑고 버린다.
  rpcObject: (fn: string, args: Record<string, unknown>) => Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; code: string }>;
  // 값 하나를 돌려주는 읽기 DB 함수. 함수가 없으면(404) "missing", 그 밖의 실패는 503.
  rpcScalar: (fn: string, args: Record<string, unknown>, maxBytes?: number) => Promise<unknown>;
  // TG-수집함찾기 ③: 여러 줄 넣기(겹침 건너뜀). returning이 있으면 새로 들어간 줄 수(그 칸만 돌려받음), 없으면 0. 실패는 503.
  insertIgnore: (table: string, conflict: string, rows: Record<string, unknown>[], returning: string | null) => Promise<number>;
};
function makeDb(sb: string, key: string, doFetch: typeof fetch): Db {
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  async function send(path: string, init: RequestInit) {
    let r: Response;
    try { r = await doFetch(`${sb}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(20000) }); }
    catch { throw new Fail(503, "DB_UNAVAILABLE"); }
    return r;
  }
  return {
    async get(path) {
      const r = await send(path, { headers: { ...headers, Accept: "application/json" } });
      if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "DB_READ_FAILED"); }
      let rows: unknown;
      try { rows = await readBoundedJson(r, { maxBytes: DB_RESPONSE_BYTES }); } catch { throw new Fail(503, "DB_READ_FAILED"); }
      if (!Array.isArray(rows)) throw new Fail(503, "DB_READ_FAILED");
      return rows as Record<string, unknown>[];
    },
    async insert(table, row) {
      const r = await send(table, {
        method: "POST", headers: { ...headers, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify(row),
      });
      try { await r.body?.cancel(); } catch { /* ignore */ }
      if (r.status === 409) return "conflict";
      if (!r.ok) throw new Fail(503, "DB_WRITE_FAILED");
      return "ok";
    },
    async patch(path, body) {
      const r = await send(path, {
        method: "PATCH", headers: { ...headers, "Content-Type": "application/json", Accept: "application/json", Prefer: "return=representation" },
        body: JSON.stringify(body),
      });
      if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "DB_WRITE_FAILED"); }
      let rows: unknown;
      try { rows = await readBoundedJson(r, { maxBytes: DB_RESPONSE_BYTES }); } catch { throw new Fail(503, "DB_WRITE_FAILED"); }
      return Array.isArray(rows) ? rows.length : 0;
    },
    async rpc(fn, args) {
      const r = await send(`rpc/${fn}`, { method: "POST", headers: { ...headers, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(args) });
      if (r.status === 404) { try { await r.body?.cancel(); } catch { /* ignore */ } return "missing"; }
      if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "DB_READ_FAILED"); }
      let rows: unknown;
      try { rows = await readBoundedJson(r, { maxBytes: DB_RESPONSE_BYTES }); } catch { throw new Fail(503, "DB_READ_FAILED"); }
      if (!Array.isArray(rows)) throw new Fail(503, "DB_READ_FAILED");
      return { rows: rows as Record<string, unknown>[] };
    },
    async rpcScalar(fn, args, maxBytes = 4096) {
      const r = await send(`rpc/${fn}`, { method: "POST", headers: { ...headers, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(args) });
      if (r.status === 404) { try { await r.body?.cancel(); } catch { /* ignore */ } return "missing"; }
      if (!r.ok) { try { await r.body?.cancel(); } catch { /* ignore */ } throw new Fail(503, "DB_READ_FAILED"); }
      try { return await readBoundedJson(r, { maxBytes }); } catch { throw new Fail(503, "DB_READ_FAILED"); }
    },
    async insertIgnore(table, conflict, rows, returning) {
      const qs = `on_conflict=${encodeURIComponent(conflict)}${returning ? `&select=${encodeURIComponent(returning)}` : ""}`;
      const r = await send(`${table}?${qs}`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json", Accept: "application/json",
          Prefer: `resolution=ignore-duplicates,${returning ? "return=representation" : "return=minimal"}` },
        body: JSON.stringify(rows),
      });
      if (!r.ok || !returning) { try { await r.body?.cancel(); } catch { /* ignore */ } }
      if (!r.ok) throw new Fail(503, "DB_WRITE_FAILED");
      if (!returning) return 0;
      let out: unknown;
      try { out = await readBoundedJson(r, { maxBytes: DB_RESPONSE_BYTES }); } catch { throw new Fail(503, "DB_WRITE_FAILED"); }
      return Array.isArray(out) ? out.length : 0;
    },
    async rpcObject(fn, args) {
      let r: Response;
      try { r = await send(`rpc/${fn}`, { method: "POST", headers: { ...headers, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(args) }); }
      catch { return { ok: false, code: "DB_UNAVAILABLE" }; }
      let value: unknown;
      try { value = await readBoundedJson(r, { maxBytes: DB_RESPONSE_BYTES }); } catch { value = null; }
      if (!r.ok) {
        if (r.status === 404) return { ok: false, code: "FN_MISSING" };
        const code = /TG_SENDER_[A-Z_]+|TGDG_[A-Z_]+|TODO_TG_[A-Z_]+|TODO_MINE_[A-Z_]+|NEWSROOM_[A-Z_]+/.exec(JSON.stringify(value ?? ""))?.[0];
        return { ok: false, code: code ?? `DB_STATUS_${r.status}` };
      }
      if (!value || typeof value !== "object" || Array.isArray(value)) return { ok: false, code: "DB_BAD_RESPONSE" };
      return { ok: true, value: value as Record<string, unknown> };
    },
  };
}

const COUNTERS = ["total_count", "kept_count", "room_count", "personal_count", "unsure_count", "failed_count", "batch_count",
  "ai_requests", "ai_input_tokens", "ai_output_tokens"] as const;
type Counter = typeof COUNTERS[number];
type Delta = Partial<Record<Counter, number>>;
const DAY_SELECT = `workspace_id,day,source,${COUNTERS.join(",")}`;
const num = (v: unknown) => (typeof v === "number" && Number.isSafeInteger(v) && v >= 0 ? v : 0);

async function readDayRow(db: Db, ws: string, day: string, source: string) {
  const rows = await db.get(`app_feed_days?workspace_id=eq.${ws}&day=eq.${day}&source=eq.${source}&select=${DAY_SELECT}&limit=2`);
  if (rows.length > 1) throw new Fail(503, "DB_READ_FAILED");
  return rows[0] ?? null;
}
// 하루 숫자 더하기: 줄이 없으면 넣고(insert 칸 grant), 있으면 숫자 칸만 고친다(update 칸 grant). upsert는 키 칸까지 고치려 해서 쓰지 않는다.
async function addDay(db: Db, ws: string, day: string, source: string, delta: Delta, nowMs: number) {
  if (!Object.values(delta).some((v) => v)) return;
  for (let attempt = 0; attempt < 2; attempt++) {
    const row = await readDayRow(db, ws, day, source);
    const updated_at = new Date(nowMs).toISOString();
    if (!row) {
      const fresh: Record<string, unknown> = { workspace_id: ws, day, source, updated_at };
      for (const k of COUNTERS) fresh[k] = delta[k] ?? 0;
      if (await db.insert("app_feed_days", fresh) === "ok") return;
      continue; // 같은 순간 다른 요청이 줄을 만들었으면 다시 읽어 더한다.
    }
    const patch: Record<string, unknown> = { updated_at };
    for (const k of COUNTERS) if (delta[k]) patch[k] = num(row[k]) + delta[k]!;
    // 읽은 값 그대로일 때만 고친다(사이에 다른 요청이 더했으면 다시 읽음).
    const guard = COUNTERS.filter((k) => delta[k]).map((k) => `&${k}=eq.${num(row[k])}`).join("");
    if (await db.patch(`app_feed_days?workspace_id=eq.${ws}&day=eq.${day}&source=eq.${source}${guard}&select=day`, patch) === 1) return;
  }
  throw new Fail(503, "DB_WRITE_FAILED");
}

// S70-55 I-3: AI 한 번(텔레그램 판정·가족 기록 뽑기)을 기능별 표(app_ai_usage_events, 'telegram')에도 1행.
// 하루 숫자(app_feed_days)·한 달 상한은 그대로. 숫자·모델 이름만, 실패는 로그만(본 작업을 막지 않음).
const AI_FEATURE = FUNCTION_FEATURES["collector-feed"];
async function recordAiEvent(db: Db, ws: string, day: string, model: string, usage: { input: number; output: number }, log: (code: string, detail?: Record<string, unknown>) => void) {
  await recordAiUsageEvent(async (row) => { await db.insert("app_ai_usage_events", row); },
    { workspaceId: ws, day, feature: AI_FEATURE, model, calls: 1, input: tokenCount(usage.input), output: tokenCount(usage.output) },
    (code, detail) => log(code, detail));
}

// 허용된 작업공간이 없거나 둘 이상이면(함수가 null), 함수가 없으면(DB 적용 전) 저장하지 않고 503. 몸통의 작업공간 값은 받지 않는다(400).
async function workspaceId(db: Db, feature: "calls" | "telegram" | "family") {
  const value = await db.rpcScalar(FEATURE_WORKSPACE_FN, { p_feature: feature });
  const id = typeof value === "string" ? value.toLowerCase() : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw new Fail(503, "WORKSPACE_UNAVAILABLE");
  return id;
}

async function readOrgs(db: Db, ws: string): Promise<OrgRow[]> {
  const rows = await db.get(`app_suborganizations?workspace_id=eq.${ws}&deleted_at=is.null&select=id,workspace_id,name,aliases,active&order=name.asc&limit=500`); // TRASH-Edge거르기2: 휴지통 조직에는 소식을 붙이지 않는다
  return rows
    .filter((r) => typeof r.id === "string" && String(r.workspace_id).toLowerCase() === ws && typeof r.name === "string")
    .map((r) => ({
      id: String(r.id).toLowerCase(), name: String(r.name), active: r.active === false ? false : true,
      aliases: Array.isArray(r.aliases) ? r.aliases.filter((a): a is string => typeof a === "string").slice(0, 20) : [],
    }));
}

// 받은 날 기준 하루 상한. 넘지 않았으면 이번 요청을 먼저 센다.
async function claimBatch(db: Db, ws: string, today: string, source: "call" | "telegram", nowMs: number) {
  const row = await readDayRow(db, ws, today, source);
  if (num(row?.batch_count) >= DAILY_LIMITS[source]) throw new Fail(429, "DAILY_LIMIT");
  await addDay(db, ws, today, source, { batch_count: 1 }, nowMs);
}

// ---- 통화 ----------------------------------------------------------------------------------------------------------

const callResult = (o: Partial<{ kept: number; personal: number; unsure: number; failed: number; duplicate: boolean; boxed: number }> = {}) =>
  ({ ok: true, kept: 0, personal: 0, unsure: 0, failed: 0, duplicate: false, boxed: 0, ...o });

// CALL-업무기본: 통화를 저장한 직후 '이 통화(원본 고유키)는 이 상대 열쇠'를 한 줄 남긴다(옮길 때 선택을 기억하는 재료).
// 통화는 이미 저장됐으므로 실패해도 요청은 성공으로 두고(그 통화만 기억에서 빠진다) 단계 코드만 남기지 않는다: 이름·번호가 아닌 열쇠뿐이라 로그가 필요 없다.
async function rememberContact(db: Db, ws: string, ref: string, key: string | null) {
  if (!key) return;
  try {
    await db.insert("app_call_contact_ref", { workspace_id: ws, source_ref: ref, contact_key: key });
  } catch { /* 기억만 빠진다 */ }
}

// CALLNAME: 일정·텔레그램 재료 모으기. 연락처 이름에 사람 이름이 있으면 읽지 않는다. 텔레그램 이름은 읽기 전용 DB 함수에서만(대화 글 없음).
// 함수가 아직 없거나(DB 적용 전) 실패하면 빈 목록으로 계속한다(통화 저장 우선). 이름은 로그에 남기지 않는다.
export const TG_NAMES_FN = "app_call_tg_names_near";
export const COUNTERPART_SET_FN = "app_call_counterpart_set";
async function callClues(db: Db, ws: string, analysisMd: string, calendar: CalendarClue[], log: Log): Promise<CallClues> {
  const want = cluesWanted(analysisMd);
  const clues: CallClues = { calendar: want.calendar ? calendar : [], telegram: [] };
  const at = callAtMs(analysisMd);
  if (!want.telegram || at === null) return clues;
  try {
    const res = await db.rpcScalar(TG_NAMES_FN, { p_workspace: ws, p_day: kstDay(at) }, 32 * 1024);
    if (res === "missing") log("call_tg_people_failed", { stage: "FN_MISSING" });
    else if (Array.isArray(res)) clues.telegram = res.filter((v): v is string => typeof v === "string" && v.length <= 80).slice(0, 300);
  } catch { log("call_tg_people_failed", { stage: "READ" }); }
  return clues;
}
// 넣은 줄의 상대 글·근거를 DB 함수로 한 번 채운다(근거 칸은 표 권한이 아니라 이 함수로만 쓴다). 실패해도 줄은 이미 저장됐다.
async function setCounterpart(db: Db, ws: string, ref: string, counterpart: string | null, basis: CounterpartBasis | null, log: Log) {
  if (!counterpart || !basis) return null;
  try {
    const res = await db.rpcScalar(COUNTERPART_SET_FN, { p_workspace: ws, p_ref: ref, p_counterpart: counterpart, p_basis: basis });
    if (res === "missing") { log("call_counterpart_set_failed", { stage: "FN_MISSING" }); return null; }
    return typeof res === "string" ? res : null;
  } catch { log("call_counterpart_set_failed", { stage: "WRITE" }); return null; }
}

async function runCall(db: Db, ws: string, input: CallInput & { clues?: CallClues }, nowMs: number, family: FamilyDeps) {
  const log = family.log;
  const today = kstDay(nowMs);
  await claimBatch(db, ws, today, "call", nowMs);
  // 같은 원본은 업무·개인 두 통화함을 통틀어 한 번만(DB 트리거도 막는다).
  // 중복 확인 두 곳과 조직 읽기는 서로 상관없어 함께 보낸다(S54-16). 판정 순서는 그대로(중복이면 조직 읽기 결과는 버림).
  const settled = await Promise.allSettled([
    db.get(`app_feed_items?workspace_id=eq.${ws}&source=eq.call&source_ref=eq.${input.ref}&select=source_ref&limit=1`),
    db.get(`app_call_personal?workspace_id=eq.${ws}&source_ref=eq.${input.ref}&select=source_ref&limit=1`),
    readOrgs(db, ws),
  ] as const);
  if (settledValue(settled[0]).length) return callResult({ duplicate: true });
  if (settledValue(settled[1]).length) return callResult({ duplicate: true });
  const orgs = settledValue(settled[2]);
  if (input.family) return await runFamilyCall(db, ws, input, orgs, nowMs, family);
  // CALL-업무기본: 분석이 '애매'로 본 통화만 서버 규칙으로 다시 가른다(새 AI 호출 없음, 순서는 ① 명진이 고른 상대 기억 → ② 연락처 이름 규칙).
  // 개인(분석이 개인으로 본 것·개인 번호 목록 통화)은 그대로 개인이고, 규칙에 안 걸린 애매만 '확인할 통화'로 남는다.
  const contact = contactRaw(sourceTxtNameOf(input.analysis_md));
  const contactKey = await contactDigest(ws, contactNorm(contact));
  let resolve: CallResolve | undefined;
  if (contactKey) {
    const saved = await db.get(`app_call_contact_choice?workspace_id=eq.${ws}&contact_key=eq.${contactKey}&select=choice&limit=1`);
    if (saved[0]?.choice === "work") resolve = "business";
    else if (saved[0]?.choice === "personal") resolve = "personal";
  }
  if (!resolve && contactIsWork(contact, orgs)) resolve = "business";
  // CALLNAME: 상대 이름 확정 재료(연락처 이름에 사람 이름이 없을 때만): 앱 스크립트가 보낸 일정 + 최근 7일 텔레그램 보낸 이 이름.
  input = { ...input, clues: await callClues(db, ws, input.analysis_md, input.calendar, log) };
  let parsed = parseCall(input, orgs, nowMs, resolve);
  const inRange = !!parsed.day && parsed.day <= today && parsed.day >= addDays(today, -MAX_PAST_DAYS);
  // 규칙으로 업무가 된 통화의 녹음 날짜가 받는 범위 밖이면 판정 실패로 세지 않고 원래대로 애매로 둔다.
  if (resolve === "business" && parsed.kind === "business" && !inRange) parsed = parseCall(input, orgs, nowMs);
  const day = inRange ? parsed.day! : today;
  // 녹음 날짜가 받는 범위(오늘부터 92일 전까지) 밖이면 업무여도 저장하지 않고 판정 실패로 센다.
  if (parsed.kind === "business" && !inRange) {
    await addDay(db, ws, day, "call", { total_count: 1, failed_count: 1 }, nowMs);
    return callResult({ failed: 1 });
  }
  if (parsed.kind === "personal" || parsed.kind === "unsure") {
    const flag = { personal: parsed.kind === "personal" ? 1 : 0, unsure: parsed.kind === "unsure" ? 1 : 0 };
    const box = parsed.box;
    if (box && inRange) {
      const result = await db.insert("app_call_personal", {
        workspace_id: ws, kind: parsed.kind, day: box.day, occurred_at: box.occurred_at, title: box.title, points: box.points,
        counterpart: box.counterpart, speaker_split: box.speaker_split,
        raw_text: box.raw_text === null ? null : capBytes(box.raw_text, RAW_TEXT_BYTES),
        source_ref: input.ref, drive_url: input.drive_url, model: box.model, judged_at: box.judged_at,
      });
      if (result === "conflict") return callResult({ duplicate: true });
      await setCounterpart(db, ws, input.ref, box.counterpart, box.counterpart_basis, log);
      await rememberContact(db, ws, input.ref, contactKey);
      await addDay(db, ws, box.day, "call", { total_count: 1 }, nowMs);
      return callResult({ ...flag, boxed: 1 });
    }
    // 줄을 만들 재료가 없는 통화(요약 없는 옛 개인 기록 등)는 개수만 센다.
    await addDay(db, ws, day, "call", { total_count: 1, personal_count: flag.personal, unsure_count: flag.unsure }, nowMs);
    return callResult(flag);
  }
  if (parsed.kind === "failed") {
    await addDay(db, ws, day, "call", { total_count: 1, failed_count: 1 }, nowMs);
    return callResult({ failed: 1 });
  }
  const result = await db.insert("app_feed_items", {
    workspace_id: ws, source: "call", day, occurred_at: parsed.occurred_at, title: parsed.title, points: parsed.points,
    counterpart: parsed.counterpart, speaker_split: parsed.speaker_split,
    raw_text: parsed.raw_text === null ? null : capBytes(parsed.raw_text, RAW_TEXT_BYTES),
    raw_count: 0, organization_id: parsed.organization_id, source_ref: input.ref, drive_url: input.drive_url,
    model: parsed.model, judged_at: parsed.judged_at,
  });
  if (result === "conflict") return callResult({ duplicate: true });
  await setCounterpart(db, ws, input.ref, parsed.counterpart, parsed.counterpart_basis, log);
  await rememberContact(db, ws, input.ref, contactKey);
  await addDay(db, ws, day, "call", { total_count: 1, kept_count: 1 }, nowMs);
  // FORGETWORK ①-b3: 상대가 하기로 한 약속을 '기다리는 것'으로(통화 줄은 이미 저장됐다 — 실패해도 통화 응답은 그대로, 개수만 로그).
  try {
    await saveWaiting(db, ws, callWaitingRows(input.ref, callPromisesToMe(input.analysis_md, day), parsed.counterpart, contactKey, day, parsed.occurred_at), log, "call");
  } catch { log("call_waiting_failed", { stage: "INTERNAL" }); }
  return callResult({ kept: 1 });
}

// CALLNAME ?action=call_recheck: 이미 들어온 통화 한 건. 확신 높은 근거가 있을 때만 DB 함수로 근거가 빈 줄을 한 번 채운다.
// 응답은 결과 낱말 하나(updated·kept·absent·skipped)뿐, 이름·글은 응답·로그에 없다.
async function runCallRecheck(db: Db, ws: string, input: RecheckInput, log: Log) {
  const orgs = await readOrgs(db, ws);
  const clues = await callClues(db, ws, input.analysis_md, input.calendar, log);
  const fixed = recheckCounterpart(input.analysis_md, clues, orgs);
  if (!fixed) return { ok: true, result: "skipped" };
  const res = await setCounterpart(db, ws, input.ref, fixed.text, fixed.basis, log);
  if (res === null) throw new Fail(503, "DB_WRITE_FAILED");
  return { ok: true, result: res === "updated" || res === "kept" || res === "absent" ? res : "kept" };
}

async function runCallSkip(db: Db, ws: string, input: SkipInput, nowMs: number) {
  await claimBatch(db, ws, kstDay(nowMs), "call", nowMs);
  await addDay(db, ws, input.day, "call", {
    total_count: input.personal + input.short, personal_count: input.personal, unsure_count: input.short,
  }, nowMs);
  return callResult({ personal: input.personal, unsure: input.short });
}

// ---- 텔레그램 ------------------------------------------------------------------------------------------------------

type AiDeps = { doFetch: typeof fetch; sleep: (ms: number) => Promise<void>; log: Log; env: Env; peek?: Peeker };

// Promise.allSettled 결과에서 값을 꺼낸다. 실패면 그 오류를 그대로 던진다(순서대로 꺼내면 원래 순서의 첫 실패가 나간다).
function settledValue<T>(r: PromiseSettledResult<T>): T {
  if (r.status === "rejected") throw r.reason;
  return r.value;
}

async function monthUsage(db: Db, ws: string, nowMs: number) {
  const today = kstDay(nowMs), monthStart = `${today.slice(0, 7)}-01`;
  const [y, m] = [Number(today.slice(0, 4)), Number(today.slice(5, 7))];
  const next = new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
  const rows = await db.get(`app_feed_days?workspace_id=eq.${ws}&source=eq.telegram&day=gte.${monthStart}&day=lt.${next}&select=day,ai_input_tokens,ai_output_tokens&limit=62`);
  let input = 0, output = 0;
  for (const r of rows) { input += num(r.ai_input_tokens); output += num(r.ai_output_tokens); }
  return { input, output };
}

// 생각 토큰이 max_output_tokens에 포함되므로 답 몫(TG_LIMITS.maxOutputTokens)에 생각 여유를 더해 보낸다(다른 Edge 함수와 같음).
const TG_MAX_OUTPUT_TOKENS = TG_LIMITS.maxOutputTokens + AI_REASONING_TOKEN_HEADROOM;

// 이름표 저장(TG-발언자이름 2단계). 실패해도 던지지 않는다: 소식 저장이 우선이고, 로그에는 개수와 단계 코드만 남긴다.
async function saveSenders(db: Db, ws: string, input: TelegramInput, log: Log) {
  if (input.sendersInvalid) { log("telegram_senders_dropped", { stage: "INVALID" }); return; }
  if (input.oddDropped) log("telegram_senders_name_dropped", { count: input.oddDropped });
  if (!input.senders.length) return;
  try {
    const r = await db.rpcObject(SENDERS_FN, { p_workspace: ws, p_room_key: input.room_key, p_day: input.day, p_senders: input.senders });
    if (!r.ok) { log("telegram_senders_failed", { stage: r.code }); return; }
    log("telegram_senders_saved", { people: num(r.value.people), linked: num(r.value.linked), conflicts: num(r.value.conflicts), skipped: input.sendersSkipped });
  } catch { log("telegram_senders_failed", { stage: "INTERNAL" }); }
}

// 소급 보내기: 이름표 함수 하나만 부른다. 실패하면 503으로 알려 앱 스크립트가 그 자리에서 멈추고 다음 실행에서 이어 하게 한다.
async function runTelegramSenders(db: Db, ws: string, input: SendersInput, log: Log) {
  if (input.oddDropped) log("telegram_senders_name_dropped", { count: input.oddDropped });
  const r = await db.rpcObject(SENDERS_FN, { p_workspace: ws, p_room_key: input.room_key, p_day: input.day, p_senders: input.senders });
  if (!r.ok) {
    log("telegram_senders_backfill_failed", { stage: r.code });
    throw new Fail(503, r.code === "FN_MISSING" || r.code === "DB_UNAVAILABLE" ? "DB_UNAVAILABLE" : "SENDERS_FAILED");
  }
  const out = { people: num(r.value.people), linked: num(r.value.linked), conflicts: num(r.value.conflicts) };
  log("telegram_senders_backfill_saved", { sent: input.senders.length, ...out });
  return { ok: true, ...out, name_dropped: input.oddDropped };
}

// 방 정보·하루 요약 저장(TG-방날짜묶기 2단계). 소식 저장 뒤에 부른다. 실패해도 던지지 않는다: 소식은 이미 저장됐고, 로그에는 단계 코드만 남긴다.
// touch가 실패해도 day_add는 따로 시도한다(서로 다른 표). 방 이름·아이디·요약·열기 값은 로그에 넣지 않는다.
async function saveRoomDay(db: Db, ws: string, input: TelegramInput, batch: string, day: TgDay | null, log: Log, cumulative = false) {
  if (input.roomInfoDropped) log("telegram_room_info_dropped", { count: input.roomInfoDropped });
  try {
    const r = await db.rpcObject(ROOM_TOUCH_FN, {
      p_workspace: ws, p_room_key: input.room_key, p_room_label: input.room_label, p_chat_kind: input.chat_kind, p_chat_username: input.chat_username,
    });
    if (!r.ok) log("telegram_room_touch_failed", { stage: r.code });
  } catch { log("telegram_room_touch_failed", { stage: "INTERNAL" }); }
  if (!day) return;
  try {
    const part: Record<string, unknown> = { batch: cumulative ? `${CUMULATIVE_PREFIX}${batch}` : batch, first_at: new Date(input.messages[0].at).toISOString(), lines: day.lines };
    if (day.headline) part.headline = day.headline;
    if (input.open_ref) part.open_ref = input.open_ref;
    const r = await db.rpcObject(ROOM_DAY_ADD_FN, { p_workspace: ws, p_room_key: input.room_key, p_day: input.day, p_part: part });
    if (!r.ok) log("telegram_room_day_failed", { stage: r.code });
  } catch { log("telegram_room_day_failed", { stage: "INTERNAL" }); }
}

// AI 재료용 표시 이름(읽기 전용 DB 함수 app_tg_sender_names_for_day로 조회): 손 이름(name) → "나"(is_self) → 이번 요청 senders의 name → 라벨 그대로(TG-발언자이름 결정 3, 10/27 변경).
// 이름표 조회(그 방·그날 라벨만)가 실패하면 요청의 name으로 물러나고 소식 저장은 계속한다. 이름은 로그에 남기지 않는다(AI 입력에만).
const cleanName = (v: unknown) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, " ").trim().normalize("NFC") : "");
// self: 기록 주인('나')의 라벨(이름표의 is_self 또는 이번 요청 senders의 self). 나한테 온 요청을 가릴 때 쓴다(FEAT-1029 ⑤).
async function senderNames(db: Db, ws: string, input: TelegramInput, log: Log) {
  const out = new Map<string, string>(), self = new Set<string>(), selfNames = new Set<string>();
  const labels = new Set(input.messages.map((m) => m.sender));
  const stored = new Map<string, { name: string; self: boolean }>();
  try {
    // 읽기 전용 DB 함수(service_role 전용). 표는 직접 읽지 않는다. 함수가 아직 없으면(404) 요청 이름·라벨로 물러난다.
    const res = await db.rpc(NAMES_FN, { p_workspace: ws, p_room_key: input.room_key, p_day: input.day });
    if (res === "missing") log("telegram_sender_names_failed", { stage: "FN_MISSING" });
    else for (const r of res.rows) {
      const label = typeof r.label === "string" ? r.label : "";
      // FORGET-기본이미함 ③: 내 이름(손으로 붙인 이름)은 이번 묶음에 내 메시지가 없어도 '직접 부름' 판정에 쓴다(비교만, 남기지 않음).
      if (r.is_self === true && cleanName(r.name)) selfNames.add([...cleanName(r.name)].slice(0, 40).join(""));
      if (!labels.has(label)) continue;
      stored.set(label, { name: cleanName(r.name), self: r.is_self === true });
    }
  } catch { log("telegram_sender_names_failed", { stage: "READ" }); }
  const fromRequest = new Map(input.senders.map((s) => [s.label, s]));
  for (const label of labels) {
    const st = stored.get(label), rq = fromRequest.get(label);
    const name = (st?.name ? [...st.name].slice(0, 40).join("") : "") || (st?.self || rq?.self ? "나" : "") || rq?.name || "";
    if (name) out.set(label, name);
    if (st?.self || rq?.self) self.add(label);
  }
  return { names: out, self, selfNames: [...selfNames] };
}
// FORGET-이미한일빼기: 이번 묶음에 내 메시지가 있을 때만 이 방의 처리 전 요청(최근 3일, 글 없음)을 읽어, 그 뒤 내가 답한 것을 '이미 함(저절로)'으로 옮긴다.
// 실패해도 던지지 않는다(소식 저장 우선, 그 줄은 처리 전 그대로). 수만 로그에 남긴다.
export async function autoDoneEarlier(db: Db, ws: string, roomKey: string, msgs: ReplyMsg[], personal: boolean, log: Log) {
  if (!msgs.some((m) => m.self && !m.forwarded)) return;
  try {
    const r = await db.rpcObject(OPEN_ASKS_FN, { p_workspace: ws, p_room_key: roomKey });
    if (!r.ok) { if (r.code !== "FN_MISSING") log("telegram_auto_done_failed", { stage: r.code }); return; }
    const rows = Array.isArray(r.value.rows) ? r.value.rows : [];
    const ids: string[] = [];
    for (const row of rows as Record<string, unknown>[]) {
      const at = typeof row?.ask_at === "string" ? Date.parse(row.ask_at) : NaN;
      if (typeof row?.id !== "string" || typeof row?.ask_ref !== "string" || !Number.isFinite(at)) continue;
      if (askReplied({ ref: row.ask_ref, at }, msgs, personal) === AUTO_DONE_REPLIED) ids.push(row.id);
    }
    if (!ids.length) return;
    const d = await db.rpcObject(AUTO_DONE_FN, { p_workspace: ws, p_ids: ids.slice(0, 50) });
    if (!d.ok) { log("telegram_auto_done_failed", { stage: d.code }); return; }
    log("telegram_auto_done", { count: typeof d.value.done === "number" ? d.value.done : 0 });
  } catch { log("telegram_auto_done_failed", { stage: "INTERNAL" }); }
}
// FORGET-기본이미함 ② 다른 방 답: 1:1 방 묶음에 내 메시지가 있으면, 그 방 상대가 다른 방에서 한 처리 전 요청 중
// 내 메시지보다 앞선 것(3일 안)을 '이미 함(답장함)'으로 옮긴다. 상대는 DB가 이름표 표로 정한다(한 사람일 때만). 실패해도 던지지 않는다.
export async function autoDoneOtherRooms(db: Db, ws: string, roomKey: string, msgs: ReplyMsg[], log: Log) {
  if (!msgs.some((m) => m.self && !m.forwarded)) return;
  try {
    const r = await db.rpcObject(OPEN_ASKS_PEER_FN, { p_workspace: ws, p_room_key: roomKey });
    if (!r.ok) { if (r.code !== "FN_MISSING") log("telegram_auto_done_failed", { stage: r.code }); return; }
    const rows = Array.isArray(r.value.rows) ? r.value.rows : [];
    const ids: string[] = [];
    for (const row of rows as Record<string, unknown>[]) {
      const at = typeof row?.ask_at === "string" ? Date.parse(row.ask_at) : NaN;
      if (typeof row?.id === "string" && messagedAfter(at, msgs)) ids.push(row.id);
    }
    if (!ids.length) return;
    const d = await db.rpcObject(AUTO_DONE_FN, { p_workspace: ws, p_ids: ids.slice(0, 50) });
    if (!d.ok) { log("telegram_auto_done_failed", { stage: d.code }); return; }
    log("telegram_auto_done_other_room", { count: typeof d.value.done === "number" ? d.value.done : 0 });
  } catch { log("telegram_auto_done_failed", { stage: "INTERNAL" }); }
}
// 예외 방 여부·[내 일 아님] 예시 읽기(TODO-내일만). 실패해도 던지지 않는다. 예시 글은 로그에 넣지 않는다.
async function askFilter(db: Db, ws: string, input: TelegramInput, log: Log): Promise<{ groupRoom: boolean; notMine: string[] }> {
  try {
    const r = await db.rpcObject(ASK_FILTER_FN, { p_workspace: ws, p_room_key: input.room_key });
    if (!r.ok) { log("telegram_ask_filter_failed", { stage: r.code }); return { groupRoom: false, notMine: [] }; }
    const list = Array.isArray(r.value.not_mine) ? r.value.not_mine.filter((v: unknown): v is string => typeof v === "string" && v.trim() !== "") : [];
    return { groupRoom: r.value.group_room === true, notMine: list.slice(0, TG_LIMITS.notMine) };
  } catch {
    log("telegram_ask_filter_failed", { stage: "INTERNAL" });
    return { groupRoom: false, notMine: [] };
  }
}
// 그 방·그날 앞서 저장된 소식(TG-1시간수집). ok=false면 읽지 못한 것(함수 없음·실패): 그날 요약을 합쳐 쓰지 않는다. 제목·요약은 로그에 넣지 않는다.
async function earlierItems(db: Db, ws: string, input: TelegramInput, log: Log): Promise<{ ok: boolean; items: TgEarlier[] }> {
  try {
    const res = await db.rpc(ROOM_DAY_CONTEXT_FN, { p_workspace: ws, p_room_key: input.room_key, p_day: input.day });
    if (res === "missing") { log("telegram_context_failed", { stage: "FN_MISSING" }); return { ok: false, items: [] }; }
    const items: TgEarlier[] = [];
    for (const r of res.rows) {
      const at = typeof r.at === "string" ? Date.parse(r.at) : NaN;
      const summary = typeof r.summary === "string" ? r.summary.trim() : "";
      if (!Number.isFinite(at) || !summary) continue;
      items.push({ at, title: typeof r.title === "string" && r.title.trim() ? r.title : null, summary });
    }
    return { ok: true, items: items.slice(0, TG_LIMITS.earlierItems) };
  } catch {
    log("telegram_context_failed", { stage: "READ" });
    return { ok: false, items: [] };
  }
}
// ---- 기다리는 것(FORGETWORK ①-b, 요청 4411) --------------------------------------------------------------------------
// 표 app_waiting_items(migration 20261216200000)에 넣는 길은 서버 함수 app_waiting_save(20261222180000) 하나다(요청 #4960): 같은 사람의 같은 약속이
// 기다리는 중이면 새 줄 대신 그 줄의 기한·말한 날을 새로 하고, 옛 메시지·이미 닫은 약속은 다시 넣지 않는다. 판정·잠금은 모두 DB가 한다. 누가 = 약속 메시지를 보낸 사람의 이름표 열쇠(앱 스크립트 HMAC, 번호 원문 아님)와
// 표시 이름(손 이름 → 요청 이름 → 라벨). 무엇·기한은 AI가 고른 한 줄. 원문은 넣지 않는다(출처 소식은 source_ref로 이어짐).
// 표가 아직 없거나(DB 적용 전) 쓰기에 실패해도 소식 저장은 그대로 두고 개수만 로그에 남긴다.
export const WAITING_TABLE = "app_waiting_items";
export const WAITING_SAVE_FN = "app_waiting_save";
export type WaitingRow = { origin: "telegram" | "call"; who_key: string | null; who_name: string; what: string; due_day: string | null; said_day: string; said_at: string; source_ref: string };
const WHO_KEY = /^[A-Za-z0-9_.:-]{1,80}$/;
export function waitingRow(input: TelegramInput, p: TgPromise, feedRef: string, names: ReadonlyMap<string, string>, keyOf: ReadonlyMap<string, string>): WaitingRow | null {
  const m = input.messages[p.quote];
  if (!m) return null;
  const key = keyOf.get(m.sender) ?? null;
  const who = [...(cleanName(names.get(m.sender) ?? "") || m.sender)].slice(0, 40).join("");
  const ref = `wait:${feedRef}`;
  if (!who || !/^wait:(tg|call):[A-Za-z0-9_.:-]{1,190}$/.test(ref)) return null;
  return { origin: "telegram", who_key: key && WHO_KEY.test(key) ? key : null, who_name: who, what: p.what, due_day: p.due, said_day: input.day, said_at: new Date(m.at).toISOString(), source_ref: ref };
}
export async function saveWaiting(db: Db, ws: string, rows: WaitingRow[], log: Log, from: "telegram" | "call" = "telegram") {
  if (!rows.length) return 0;
  const r = await db.rpcObject(WAITING_SAVE_FN, { p_workspace: ws, p_rows: rows });
  if (!r.ok) { log(`${from}_waiting_failed`, { count: rows.length, stage: r.code }); return 0; }
  const added = num(r.value.added);
  log(`${from}_waiting_saved`, { count: added, renewed: num(r.value.renewed), skipped: num(r.value.skipped) });
  return added;
}
// FORGETWORK ①-b3(요청 4411, 통화 쪽): 업무 통화 분석의 '약속 후보' 중 상대가 하기로 한 것(call-analysis.ts callPromisesToMe, AI 호출 없음)을 같은 서버 함수로 넣는다.
// 누가 = 통화함 줄과 같은 상대 글(모르면 넣지 않는다 — 누구를 기다리는지 모르는 줄은 쓸모가 없다), 열쇠 = 상대별 기억과 같은 연락처 열쇠(번호 원문 아님).
// 출처 = wait:call:<통화 원본 id>:<차례>(같은 통화가 다시 와도 한 번만). 개인·가족·애매 통화는 넣지 않는다(업무 통화함에 들어간 것만).
// 통화 쪽 '저절로 닫힘'은 없다(통화는 수집 때 AI를 부르지 않는다) — 화면의 [받음]·[됐어]로 닫는다.
export function callWaitingRows(ref: string, promises: CallPromise[], who: string | null, key: string | null, day: string, occurredAt: string): WaitingRow[] {
  const name = [...(cleanName(who ?? "") || "")].slice(0, 40).join("").trim();
  if (!name) return [];
  const out: WaitingRow[] = [];
  promises.forEach((p, i) => {
    const source = `wait:call:${ref}:${i + 1}`;
    if (!/^wait:(tg|call):[A-Za-z0-9_.:-]{1,190}$/.test(source) || !p.what) return;
    out.push({ origin: "call", who_key: key && WHO_KEY.test(key) ? key : null, who_name: name, what: p.what, due_day: p.due, said_day: day, said_at: occurredAt, source_ref: source });
  });
  return out;
}

// FORGETWORK ①-b2 저절로 닫힘(요청 4411, 설계 2-2절): 이 묶음에 '나'가 아닌 보낸 사람의 이름표 열쇠가 있으면, 그 사람이 전에 한 약속 중 아직 기다리는 것(최근 20줄)을
// 재료(w1…)로 붙여 AI가 '이번 메시지에서 해 줬다'를 함께 답하게 한다(추가 호출 0). 읽기 실패·표 없음은 빈 목록(소식 처리는 그대로).
export type OpenWaiting = TgOpenPromise & { id: string };
const UUID_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function openWaiting(db: Db, ws: string, input: TelegramInput, self: ReadonlySet<string>, log: Log): Promise<OpenWaiting[]> {
  const labelOf = new Map<string, string>();
  const present = new Set(input.messages.map((m) => m.sender));
  for (const s of input.senders) {
    if (typeof s.key !== "string" || !WHO_KEY.test(s.key) || !present.has(s.label) || self.has(s.label)) continue;
    if (!labelOf.has(s.key)) labelOf.set(s.key, s.label);
  }
  if (!labelOf.size) return [];
  try {
    const keys = [...labelOf.keys()].slice(0, 30).map((k) => encodeURIComponent(k)).join(",");
    const rows = await db.get(`${WAITING_TABLE}?workspace_id=eq.${ws}&status=eq.waiting&who_key=in.(${keys})&select=id,who_key,what,due_day&order=said_day.desc&limit=${TG_LIMITS.openPromises}`);
    const out: OpenWaiting[] = [];
    for (const r of rows) {
      const label = typeof r.who_key === "string" ? labelOf.get(r.who_key) : undefined;
      if (!label || typeof r.id !== "string" || !UUID_ID.test(r.id) || typeof r.what !== "string" || !r.what) continue;
      out.push({ id: r.id, ref: `w${out.length + 1}`, sender: label, what: r.what, due: typeof r.due_day === "string" ? r.due_day : null });
    }
    return out;
  } catch {
    log("telegram_waiting_open_failed", { stage: "READ" });
    return [];
  }
}
// AI가 '왔다'고 한 줄만 '받음(저절로)'으로 옮긴다(되돌리기는 화면 몫). 아직 기다리는 줄만 고치고, 실패해도 던지지 않는다.
export async function closeKeptWaiting(db: Db, ws: string, open: OpenWaiting[], kept: number[] | undefined, nowMs: number, log: Log) {
  const ids = (kept ?? []).map((i) => open[i]?.id).filter((id): id is string => typeof id === "string");
  if (!ids.length) return 0;
  try {
    const at = new Date(nowMs).toISOString();
    const n = await db.patch(`${WAITING_TABLE}?workspace_id=eq.${ws}&status=eq.waiting&id=in.(${ids.join(",")})&select=id`, { status: "received", auto_closed: true, decided_at: at, updated_at: at });
    log("telegram_waiting_auto_closed", { count: n });
    return n;
  } catch {
    log("telegram_waiting_auto_close_failed", { count: ids.length });
    return 0;
  }
}

// ---- 교섭 건 칸 채우기 후보(FORGETWORK ③-b, 요청 4411, 설계 3절) ---------------------------------------------------------------------
// 표 app_bargaining_hints(migration 20261227141000)에 넣는 길은 서버 함수 app_bargaining_hints_save 하나다: 그 조직의 진행 중인 교섭 건·빈 칸인지·같은 후보인지는 DB가 정한다.
// 여기서는 ① 후보를 찾아 볼 조직(app_bargaining_hints_ready — 기능이 꺼졌거나 함수가 없으면 빈 목록 → 지시문·답 칸을 더하지 않음, 토큰 0)
// ② AI가 고른 줄 가운데 근거 메시지에 그 조직 이름·약칭이 실제로 적힌 것만 ③ 근거 한 줄(그 메시지 글 200자, 전화번호·메일 가림)과 함께 넘긴다.
// 교섭 건을 쓰지 않는다 — 사람이 잊지 말기 '교섭 건에 넣을까요?'에서 [넣기]를 눌러야 들어간다. 실패해도 소식 저장은 그대로 두고 개수만 로그에 남긴다.
export const BARGAIN_READY_FN = "app_bargaining_hints_ready";
export const BARGAIN_SAVE_FN = "app_bargaining_hints_save";
export async function bargainOrgs(db: Db, ws: string, orgs: LinkOption[]): Promise<LinkOption[]> {
  if (!orgs.length) return [];
  try {
    const r = await db.rpcObject(BARGAIN_READY_FN, { p_workspace: ws });
    if (!r.ok || r.value.on !== true || !Array.isArray(r.value.organization_ids)) return [];
    const ids = new Set(r.value.organization_ids.filter((v: unknown) => typeof v === "string"));
    return orgs.filter((o) => ids.has(o.id));
  } catch { return []; }
}
const hideContacts = (v: string) => v.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "(메일)").replace(/(?:\+?\d[\d -]{7,}\d)/g, "(번호)");
export function bargainHintRows(input: TelegramInput, found: TgBargainDate[], orgRows: Parameters<typeof tgOrgEvidenced>[1], names: ReadonlyMap<string, string>, batch: string) {
  const rows: Record<string, string>[] = [];
  for (const [n, f] of found.entries()) {
    const m = input.messages[f.quote];
    if (!m) continue;
    // 조직 연결과 같은 규칙(ORG-근거만): 방 이름·그 메시지·보낸 이 이름에 조직 이름·약칭이 적혀 있어야 한다.
    if (!tgOrgEvidenced(f.organization_id, orgRows, [input.room_label, `${names.get(m.sender) ?? ""} ${m.text}`].join("\n"))) continue;
    const basis = [...hideContacts(m.text.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim())].slice(0, 200).join("");
    if (!basis) continue;
    rows.push({ organization_id: f.organization_id, field: f.field, day: f.day, basis, origin: "telegram", source_ref: `hint:tg:${batch}:${n + 1}` });
  }
  return rows;
}
export async function saveBargainHints(db: Db, ws: string, rows: Record<string, string>[], log: Log) {
  if (!rows.length) return 0;
  try {
    const r = await db.rpcObject(BARGAIN_SAVE_FN, { p_workspace: ws, p_rows: rows });
    if (!r.ok) { log("telegram_bargain_hint_failed", { count: rows.length, stage: r.code }); return 0; }
    log("telegram_bargain_hint_saved", { count: num(r.value.added), skipped: num(r.value.skipped) });
    return num(r.value.added);
  } catch { log("telegram_bargain_hint_failed", { count: rows.length, stage: "INTERNAL" }); return 0; }
}

async function runTelegram(db: Db, ws: string, input: TelegramInput, nowMs: number, deps: AiDeps) {
  const today = kstDay(nowMs);
  if (await isFamilyRoom(db, ws, input.room_key, deps.log)) throw new Fail(400, "FAMILY_ROOM");
  if (input.backfillDropped) deps.log("telegram_backfill_dropped", { count: input.backfillDropped });
  const msgRefs = input.messages.map((m) => m.ref).sort().join(",");
  const batch = (await sha256Hex(`${input.room_key}|${input.day}|${msgRefs}`)).slice(0, 32);
  const prefix = `tg:${batch}:`;
  const counts = (kept: number, failed = 0) => ({
    // 한 방이 여러 묶음(part)으로 나뉘면 그 방의 하루 메시지 수(total)·방 수는 첫 묶음에서만 센다.
    // 1시간마다 이어 보내는 묶음(cont)은 메시지 수(새로 온 것만)는 더하고 방 수는 다시 세지 않는다.
    total_count: input.part === 1 ? input.total : 0, kept_count: kept, room_count: input.part === 1 && !input.cont ? 1 : 0, failed_count: failed,
  });
  await claimBatch(db, ws, today, "telegram", nowMs);
  // 이름표는 소식 저장·AI와 별개로 먼저 시도한다(다시 온 묶음·글 없는 묶음에서도 같은 값이라 다시 해도 안전).
  await saveSenders(db, ws, input, deps.log);
  // 같은 묶음이 다시 오면 AI를 다시 부르지 않는다(저장 전에 먼저 확인).
  const dup = await db.get(`app_feed_items?workspace_id=eq.${ws}&source=eq.telegram&source_ref=like.${encodeURIComponent(prefix)}*&select=source_ref&limit=1`);
  if (dup.length) return callResult({ duplicate: true });
  // 뉴스방(명진이 정한 방)이면 글 속 기사 주소만 공용 기사로. 실패해도 소식 처리는 그대로(던지지 않음).
  try { await takeNewsRoom(db, ws, input, deps.log, deps.peek); } catch { deps.log("news_room_failed", { stage: "INTERNAL" }); }
  // 글 있는 메시지가 없으면 AI에 보내지 않고 개수만 더한다(설계 3.2절).
  if (!input.messages.length) {
    await addDay(db, ws, input.day, "telegram", counts(0), nowMs);
    return callResult();
  }
  const config = aiConfigFrom(deps.env, { keyName: KEY_NAME, model: DEFAULT_MODEL, priceIn: DEFAULT_PRICE_IN_KRW_PER_MTOK, priceOut: DEFAULT_PRICE_OUT_KRW_PER_MTOK });
  if (!config) throw new Fail(503, "AI_NOT_CONFIGURED");
  // 서로 상관없는 읽기 6개는 함께 보낸다(S54-16). 판정 순서는 그대로: 한 달 한도를 먼저 보고, 그다음 실패를 원래 순서대로 낸다.
  const settled = await Promise.allSettled([
    monthUsage(db, ws, nowMs),
    readOrgs(db, ws),
    db.get(`app_spaces?workspace_id=eq.${ws}&deleted_at=is.null&select=id,name,parent_id,status,metadata&order=sort_order.asc,created_at.asc&limit=500`),
    senderNames(db, ws, input, deps.log),
    earlierItems(db, ws, input, deps.log),
    askFilter(db, ws, input, deps.log),
  ] as const);
  const used = settledValue(settled[0]);
  if (estimateKrw(used.input, used.output, config.price) >= MONTHLY_LIMIT_KRW) throw new Fail(429, "AI_MONTHLY_LIMIT");
  const orgRows = settledValue(settled[1]);
  const orgs = organizationOptions(orgRows);
  const projects = projectOptions(settledValue(settled[2]));
  // 한 방·하루가 여러 묶음이면(둘째 묶음부터, 또는 보낸 메시지가 하루 전체보다 적을 때) 요약을 그 묶음 몫으로 쓰게 한다(설계 3.2절).
  const { names, self } = settledValue(settled[3]);
  const earlier = settledValue(settled[4]);
  const filter = settledValue(settled[5]);
  const open = await openWaiting(db, ws, input, self, deps.log);
  const partial = input.part > 1 || input.cont || input.total > input.messages.length;
  const baseMaterial = telegramMaterial(input.day, input.room_label, input.messages, orgs, projects, partial, names, earlier.items, self, input.chat_kind, filter.notMine, open);
  // FORGETWORK ③-b: 진행 중인 교섭 건이 있는 조직이 이 묶음 목록에 있을 때만 '교섭 날짜' 답 칸을 더한다(같은 호출, 없으면 지시문·재료 그대로).
  const bargainAt = await bargainOrgs(db, ws, orgs);
  const material = bargainAt.length ? `${baseMaterial}\n교섭 날짜를 볼 조직: ${bargainAt.map((o) => o.ref).join(", ")}` : baseMaterial;
  // 부르기 전에 횟수를 먼저 센다(ai-assist와 같음).
  await addDay(db, ws, today, "telegram", { ai_requests: 1 }, nowMs);
  const result = await callOpenAi({ doFetch: deps.doFetch, sleep: deps.sleep, log: deps.log }, config.key, {
    model: config.model,
    store: false,
    max_output_tokens: TG_MAX_OUTPUT_TOKENS,
    input: [
      { role: "developer", content: bargainAt.length ? `${TELEGRAM_INSTRUCTIONS}\n${TELEGRAM_BARGAIN_INSTRUCTIONS}` : TELEGRAM_INSTRUCTIONS },
      { role: "user", content: material },
    ],
    text: { format: { type: "json_schema", name: "telegram_feed", strict: true, schema: bargainAt.length ? TELEGRAM_SCHEMA_BARGAIN : TELEGRAM_SCHEMA } },
  }, { url: OPENAI_URL, timeoutMs: OPENAI_TIMEOUT_MS, retryDelayMs: RETRY_DELAY_MS, maxResponseBytes: OPENAI_RESPONSE_BYTES });
  const usage = result.ok ? result.usage : result.charged ? { input: [...material].length * 2, output: TG_MAX_OUTPUT_TOKENS } : { input: 0, output: 0 };
  if (usage.input || usage.output) {
    try { await addDay(db, ws, today, "telegram", { ai_input_tokens: tokenCount(usage.input), ai_output_tokens: tokenCount(usage.output) }, nowMs); }
    catch { deps.log("usage_record_failed"); }
    await recordAiEvent(db, ws, today, config.model, usage, deps.log);
  }
  const text = result.ok ? outputText(result.raw) : null;
  const parsedAi = result.ok ? parseTelegram(text, input.messages.length, orgs, projects, (i) => self.has(input.messages[i].sender), open.length) : null;
  if (!parsedAi) {
    // 실패하면 아무것도 저장하지 않는다(설계 3.2절). 앱 스크립트가 다시 보낸다. 3번째 실패면 판정 실패로 센다.
    const code = result.ok ? "AI_INVALID_RESPONSE" : result.code.toUpperCase();
    // 로그에는 단계 코드만 남긴다. 생각 토큰 소진(incomplete)이면 따로 알아볼 수 있게 한다.
    const stage = result.ok && isIncomplete(result.raw) ? "AI_INCOMPLETE" : code;
    deps.log("telegram_ai_failed", { stage });
    if (input.attempt >= 3) await addDay(db, ws, input.day, "telegram", counts(0, 1), nowMs);
    throw new Fail(result.ok ? 502 : result.code === "ai_timeout" ? 504 : 503, code);
  }
  const items = parsedAi.items;
  if (parsedAi.dropped || parsedAi.unlinked) deps.log("telegram_items_adjusted", { dropped: parsedAi.dropped, unlinked: parsedAi.unlinked });
  if (parsedAi.askDropped) deps.log("telegram_ask_dropped", { count: parsedAi.askDropped });
  // S67-47 ORG-근거만: 근거 글에 이름·약칭이 없는 AI 조직 추천은 비운다(개수만 기록).
  let orgDropped = 0;
  for (const item of items) {
    if (!item.organization_id) continue;
    const evidence = [input.room_label, ...item.refs.map((i) => `${names.get(input.messages[i].sender) ?? ""} ${input.messages[i].text}`)].join("\n");
    if (!tgOrgEvidenced(item.organization_id, orgRows, evidence)) { item.organization_id = null; orgDropped++; }
  }
  if (orgDropped) deps.log("telegram_org_unevidenced", { count: orgDropped });
  let kept = 0, groupAsksSkipped = 0, asksFound = 0;
  const waiting: WaitingRow[] = [];
  const keyOf = new Map(input.senders.filter((x) => typeof x.key === "string").map((x) => [x.label, x.key as string]));
  // FORGET-이미한일빼기: 내가 보낸 메시지인지는 이름표의 '나'(self)로만 본다. 1:1 방이면 요청 뒤 6시간 안 내 메시지도 답으로 본다(replied.ts).
  const replyMsgs: ReplyMsg[] = input.messages.map((m) => ({ ref: m.ref, at: m.at, self: self.has(m.sender), reply_to: m.reply_to, forwarded: m.forwarded }));
  const personal = input.chat_kind === "user";
  // 단체방 전체에게 한 부탁(to=all)은 기본으로 뺀다. 개인 대화방이거나 사용자가 설정한 예외 방이면 남긴다(TODO-내일만 결정 4).
  const allowAll = input.chat_kind === "user" || filter.groupRoom;
  const judged = new Date(nowMs).toISOString();
  for (const [n, item] of items.entries()) {
    const first = input.messages[item.refs[0]];
    const raw = capBytes(rawLines(input.messages, item.refs), RAW_TEXT_BYTES);
    const r = await db.insert("app_feed_items", {
      workspace_id: ws, source: "telegram", day: input.day, occurred_at: new Date(first.at).toISOString(),
      room_key: input.room_key, room_label: input.room_label, title: item.title, summary: item.summary, points: [],
      speaker_split: false, raw_text: raw || null, raw_count: item.refs.length,
      organization_id: item.organization_id, suggested_project_id: item.suggested_project_id,
      source_ref: `${prefix}${n + 1}`, drive_url: null, model: config.model, judged_at: judged,
    });
    if (r === "ok") {
      kept++;
      if (item.ask && item.ask.to === "all" && !allowAll) groupAsksSkipped++;
      else if (item.ask) asksFound++; // FORGETWORK: 후보로 넣지 않고 개수만(글·이름·번호 없음)
      // FORGETWORK ①-b: 상대가 나에게 한 약속은 '기다리는 것' 한 줄로(저장된 소식마다 하나, 같은 소식이면 다시 넣지 않음).
      const w = item.promise ? waitingRow(input, item.promise, `${prefix}${n + 1}`, names, keyOf) : null;
      if (w) waiting.push(w);
    }
  }
  await addDay(db, ws, input.day, "telegram", counts(kept), nowMs);
  // 소식이 실제로 저장된 방·날만 방 정보와 요약을 남긴다(DB 함수도 소식이 있어야 받는다).
  // 앞서 모인 소식을 읽었으면(없어서 빈 목록이어도) 그날 요약은 그때까지 모인 소식 전체로 쓴 것이다(c- 묶음).
  if (kept > 0) await saveRoomDay(db, ws, input, batch, parsedAi.day, deps.log, earlier.ok);
  if (groupAsksSkipped) deps.log("telegram_ask_group_skipped", { count: groupAsksSkipped });
  // 앞 묶음에서 올린 이 방의 처리 전 요청 중 이번 묶음에서 내가 답한 것(새로 넣기 전에 — 새 줄은 위에서 이미 판정함).
  await autoDoneEarlier(db, ws, input.room_key, replyMsgs, personal, deps.log);
  if (personal) await autoDoneOtherRooms(db, ws, input.room_key, replyMsgs, deps.log);
  if (asksFound) deps.log("telegram_ask_not_saved", { count: asksFound });
  if (parsedAi.promiseDropped) deps.log("telegram_promise_dropped", { count: parsedAi.promiseDropped });
  // 먼저 '왔다'고 한 옛 약속을 닫고, 그다음 새 약속을 넣는다(거꾸로면 받은 뒤 새로 한 같은 약속이 옛 줄에 합쳐진 채 함께 닫힌다).
  await closeKeptWaiting(db, ws, open, parsedAi.kept, nowMs, deps.log);
  await saveWaiting(db, ws, waiting, deps.log);
  if (bargainAt.length) {
    const found = parseBargainDates(text, input.messages.length, orgs, new Set(bargainAt.map((o) => o.id)), input.day);
    await saveBargainHints(db, ws, bargainHintRows(input, found, orgRows, names, batch), deps.log);
  }
  return callResult({ kept });
}

// ---- 가족 1명 잊지 말기(FAMILY-잊지말기 3단계) ----------------------------------------------------------------------

type FamilyDeps = AiDeps & { use: { day: string; n: number } };
// 생각 토큰이 max_output_tokens에 포함되므로 답 몫에 생각 여유를 더해 보낸다(텔레그램과 같음).
const FAMILY_MAX_OUTPUT_TOKENS = FAMILY_LIMITS.maxOutputTokens + AI_REASONING_TOKEN_HEADROOM;

// 방 표: 작업공간 + 방 번호의 해시 앞 16자. 방 번호 원문은 저장하지 않는다.
export async function familyRoomTag(ws: string, roomKey: string) {
  return (await sha256Hex(`family-room|${ws}|${roomKey}`)).slice(0, 16);
}

// S51-26: 가족 이름(서버 설정 FAMILY_NAME). 로그·응답에 쓰지 않는다. 없거나 모양이 틀리면 null('상대' 그대로).
const familyName = (env: Env) => familyNameFrom(env(FAMILY_NAME_ENV));

// 최근 30일 같은 사람 줄(kind·body만). 다시 뽑지 않게 AI 재료에 붙이고, 같은 글자 줄은 서버가 한 번 더 거른다. 읽기 실패면 빈 목록(뽑기는 계속).
// 저장된 줄의 가족 이름은 '상대'로 되돌려 붙인다(AI에는 이름이 가지 않음, 같은 줄 거르기는 AI 답과 같은 글자로).
async function familyRecent(db: Db, ws: string, nowMs: number, deps: { log: Log; env: Env }): Promise<FamilyRecent[]> {
  try {
    const since = new Date(nowMs - FAMILY_LIMITS.recentDays * 86400000).toISOString();
    const rows = await db.get(`${FAMILY_TABLE}?workspace_id=eq.${ws}&created_at=gte.${encodeURIComponent(since)}&select=kind,body&order=created_at.desc&limit=${FAMILY_LIMITS.recent}`);
    const name = familyName(deps.env);
    return rows.filter((r) => typeof r.kind === "string" && typeof r.body === "string").map((r) => ({ kind: String(r.kind), body: familyUnname(String(r.body), name) }));
  } catch {
    deps.log("family_recent_failed");
    return [];
  }
}

// 뽑기 AI 한 번. 하루 상한·한 달 상한을 넘으면 부르지 않는다. 사용량은 telegram 줄(app_feed_days)에 더한다(기존 한 달 6,000원 안에서 함께 셈).
// 결과 코드만 돌려준다(원문·답 글은 로그에 없음).
async function familyExtract(db: Db, ws: string, material: string, recent: FamilyRecent[], who: FamilyWho, nowMs: number, deps: FamilyDeps):
  Promise<{ ok: true; notes: ReturnType<typeof parseFamily> & object; model: string } | { ok: false; code: string; status: number }> {
  const today = kstDay(nowMs);
  if (deps.use.day !== today) { deps.use.day = today; deps.use.n = 0; }
  if (deps.use.n >= FAMILY_DAILY_AI) return { ok: false, code: "FAMILY_DAILY_LIMIT", status: 429 };
  const config = aiConfigFrom(deps.env, { keyName: KEY_NAME, model: DEFAULT_MODEL, priceIn: DEFAULT_PRICE_IN_KRW_PER_MTOK, priceOut: DEFAULT_PRICE_OUT_KRW_PER_MTOK });
  if (!config) return { ok: false, code: "AI_NOT_CONFIGURED", status: 503 };
  const used = await monthUsage(db, ws, nowMs);
  if (estimateKrw(used.input, used.output, config.price) >= MONTHLY_LIMIT_KRW) return { ok: false, code: "AI_MONTHLY_LIMIT", status: 429 };
  deps.use.n++;
  await addDay(db, ws, today, "telegram", { ai_requests: 1 }, nowMs);
  const result = await callOpenAi({ doFetch: deps.doFetch, sleep: deps.sleep, log: deps.log }, config.key, {
    model: config.model,
    store: false,
    max_output_tokens: FAMILY_MAX_OUTPUT_TOKENS,
    input: [
      { role: "developer", content: FAMILY_INSTRUCTIONS },
      { role: "user", content: material },
    ],
    text: { format: { type: "json_schema", name: "family_notes", strict: true, schema: FAMILY_SCHEMA } },
  }, { url: OPENAI_URL, timeoutMs: OPENAI_TIMEOUT_MS, retryDelayMs: RETRY_DELAY_MS, maxResponseBytes: OPENAI_RESPONSE_BYTES });
  const usage = result.ok ? result.usage : result.charged ? { input: [...material].length * 2, output: FAMILY_MAX_OUTPUT_TOKENS } : { input: 0, output: 0 };
  if (usage.input || usage.output) {
    try { await addDay(db, ws, today, "telegram", { ai_input_tokens: tokenCount(usage.input), ai_output_tokens: tokenCount(usage.output) }, nowMs); }
    catch { deps.log("usage_record_failed"); }
    await recordAiEvent(db, ws, today, config.model, usage, deps.log);
  }
  const parsed = result.ok ? parseFamily(outputText(result.raw), recent) : null;
  if (!parsed) {
    const code = result.ok ? (isIncomplete(result.raw) ? "AI_INCOMPLETE" : "AI_INVALID_RESPONSE") : result.code.toUpperCase();
    return { ok: false, code, status: result.ok ? 502 : result.code === "ai_timeout" ? 504 : 503 };
  }
  // 요청 4917번: 말한 사람은 자료가 가를 수 있을 때만 믿고, 주어는 서버가 붙인다(내가 혼자 한 말은 빼고, 사람 표시를 뺀 같은 줄도 뺀다).
  const fin = familyFinish(parsed.notes, who, recent);
  if (fin.self || fin.repeated) deps.log("family_speaker_adjusted", { self: fin.self, repeated: fin.repeated });
  parsed.notes = fin.notes;
  // 주어 '상대' → 가족 이름(설정이 있을 때만, 150자를 넘으면 그 줄은 '상대' 그대로).
  const name = familyName(deps.env);
  // CALL-배우자이름통일: 주어 '상대'에 더해 '배우자'(아내·와이프·집사람) 꼴도 이름으로(150자 넘으면 그 단계는 건너뜀).
  if (name) parsed.notes = parsed.notes.map((n) => ({ ...n, body: familySpouseNamed(familyNamed(n.body, name), name, FAMILY_LIMITS.body) }));
  return { ok: true, notes: parsed, model: config.model };
}

// 뽑은 줄 넣기(칸별 grant 안: 상태·결정 시각은 넣지 않음 → 'new'). 같은 열쇠면 409로 건너뛴다. 넣은 수만 돌려준다.
async function saveFamilyNotes(db: Db, ws: string, notes: { kind: string; body: string; said_when: string | null; firmness: string }[],
  origin: "telegram" | "call", day: string, driveUrl: string | null, refPrefix: string, model: string, log: Log) {
  let saved = 0, failed = 0;
  const url = driveUrl && driveUrl.length <= 500 && FAMILY_DRIVE_URL.test(driveUrl) ? driveUrl : null;
  for (const [i, n] of notes.entries()) {
    try {
      const r = await db.insert(FAMILY_TABLE, {
        workspace_id: ws, kind: n.kind, body: n.body, said_when: n.said_when, firmness: n.firmness,
        origin, origin_day: day, drive_url: url, source_ref: `${refPrefix}${i + 1}`, model: model.slice(0, 80),
      });
      if (r === "ok") saved++;
    } catch { failed++; }
  }
  if (failed) log("family_save_failed", { count: failed });
  return saved;
}

async function runFamilyTg(db: Db, ws: string, input: FamilyTgInput, nowMs: number, deps: FamilyDeps) {
  const today = kstDay(nowMs);
  await claimBatch(db, ws, today, "telegram", nowMs);
  const tag = await familyRoomTag(ws, input.room_key);
  const refs = input.messages.map((m) => m.ref).sort().join(",");
  const batch = (await sha256Hex(`family|${input.room_key}|${input.day}|${refs}`)).slice(0, 24);
  const prefix = `fam:tg:${tag}:${batch}:`;
  const dup = await db.get(`${FAMILY_TABLE}?workspace_id=eq.${ws}&source_ref=like.${encodeURIComponent(prefix)}*&select=source_ref&limit=1`);
  if (dup.length) return callResult({ duplicate: true });
  if (!input.messages.length) return callResult();
  const recent = await familyRecent(db, ws, nowMs, deps);
  const messages: FamilyMessage[] = input.messages.map((m) => ({ at: m.at, self: input.self.has(m.sender), text: m.text, sender: m.sender }));
  const out = await familyExtract(db, ws, familyTelegramMaterial(input.day, messages, recent), recent, familyTelegramWho(messages), nowMs, deps);
  if (!out.ok) {
    deps.log("family_ai_failed", { stage: out.code, origin: "telegram" });
    throw new Fail(out.status, out.code);
  }
  if (out.notes.dropped || out.notes.repeated) deps.log("family_notes_adjusted", { dropped: out.notes.dropped, repeated: out.notes.repeated });
  // S73-145: 내 메시지뿐인 묶음에서 나온 '상대 부탁'·'잊지 마'는 저장하지 않는다(보낸 사람 표시로 정함). 수만 로그에.
  const own = familyDropSelfOnly(out.notes.notes, messages);
  if (own.dropped) deps.log("family_self_only_dropped", { count: own.dropped });
  const saved = await saveFamilyNotes(db, ws, own.notes, "telegram", input.day, null, prefix, out.model, deps.log);
  deps.log("family_saved", { origin: "telegram", saved });
  return callResult({ kept: saved });
}

// 가족 번호 통화: 개인으로만 저장(업무 통화함·상대 기억 없음) → 새로 저장됐을 때만 뽑기 한 번. 뽑기 실패는 통화 저장을 되돌리지 않는다.
async function runFamilyCall(db: Db, ws: string, input: CallInput, orgs: OrgRow[], nowMs: number, deps: FamilyDeps) {
  const today = kstDay(nowMs);
  const parsed = parseCall(input, orgs, nowMs, undefined, true);
  const inRange = !!parsed.day && parsed.day <= today && parsed.day >= addDays(today, -MAX_PAST_DAYS);
  const day = inRange ? parsed.day! : today;
  if (parsed.kind !== "personal") {
    // forcePersonal이면 개인 또는 실패뿐이다. 업무 통화함에는 어떤 경우에도 넣지 않는다.
    await addDay(db, ws, day, "call", { total_count: 1, failed_count: 1 }, nowMs);
    return callResult({ failed: 1 });
  }
  // CALL-배우자이름통일: 제목·핵심내용·전문 화자 이름표의 '배우자' 꼴을 가족 이름(FAMILY_NAME)으로, 상대 칸은 늘 그 이름. 이름은 로그·응답에 쓰지 않는다.
  const box = parsed.box ? familyCallBox(parsed.box, familyName(deps.env)) : null;
  if (!box || !inRange) {
    await addDay(db, ws, day, "call", { total_count: 1, personal_count: 1 }, nowMs);
    return callResult({ personal: 1 });
  }
  const result = await db.insert("app_call_personal", {
    workspace_id: ws, kind: "personal", day: box.day, occurred_at: box.occurred_at, title: box.title, points: box.points,
    counterpart: box.counterpart, speaker_split: box.speaker_split,
    raw_text: box.raw_text === null ? null : capBytes(box.raw_text, RAW_TEXT_BYTES),
    source_ref: input.ref, drive_url: input.drive_url, model: box.model, judged_at: box.judged_at,
  });
  if (result === "conflict") return callResult({ duplicate: true });
  await addDay(db, ws, box.day, "call", { total_count: 1 }, nowMs);
  let noted = 0;
  try {
    const fws = await workspaceId(db, "family");
    if (fws !== ws) deps.log("family_skipped", { stage: "WORKSPACE_MISMATCH" });
    else if (!input.transcript.trim()) deps.log("family_skipped", { stage: "NO_TRANSCRIPT" });
    else {
      const recent = await familyRecent(db, fws, nowMs, deps);
      // 요청 4917번: 전사 줄 머리를 분석의 화자 이름표로 '나'·'상대'로 바꿔 보낸다. '나'를 못 찾으면 말한 사람 모름(주어 없이 저장).
      const sp = familyCallSpeakers(input.transcript, input.analysis_md);
      const out = await familyExtract(db, fws, familyCallMaterial(box.day, sp.text, recent, sp.who), recent, sp.who, nowMs, deps);
      if (!out.ok) deps.log("family_ai_failed", { stage: out.code, origin: "call" });
      else {
        if (out.notes.dropped || out.notes.repeated) deps.log("family_notes_adjusted", { dropped: out.notes.dropped, repeated: out.notes.repeated });
        noted = await saveFamilyNotes(db, fws, out.notes.notes, "call", box.day, input.drive_url, `fam:call:${input.ref}:`, out.model, deps.log);
        deps.log("family_saved", { origin: "call", saved: noted });
      }
    }
  } catch (e) {
    deps.log("family_ai_failed", { stage: e instanceof Fail ? e.code : "INTERNAL", origin: "call" });
  }
  return { ...callResult({ personal: 1, boxed: 1 }), noted };
}

// 업무 소식 입구의 둘째 장치: 이 방 번호로 잊지 말기 줄이 이미 있으면 가족 방이다 → 업무 소식으로 받지 않는다(400 FAMILY_ROOM).
// 표를 읽지 못하면(DB 적용 전 등) 막지 않고 로그만 남긴다(첫째 장치는 앱 스크립트의 빼기).
async function isFamilyRoom(db: Db, ws: string, roomKey: string, log: Log) {
  try {
    const tag = await familyRoomTag(ws, roomKey);
    const rows = await db.get(`${FAMILY_TABLE}?workspace_id=eq.${ws}&source_ref=like.${encodeURIComponent(`fam:tg:${tag}:`)}*&select=source_ref&limit=1`);
    return rows.length > 0;
  } catch {
    log("family_guard_failed");
    return false;
  }
}

// ---- 채널 기사(NEWS-클리핑 B2) ------------------------------------------------------------------------------------

type ScrapItem = { url: string; at: unknown };
// 몸통 모양만 검사한다(칸·개수·글자 종류). 주소·시각 규칙에 안 맞는 줄은 runScrap이 버리고 센다(앱 스크립트가 위치를 넘길 수 있게).
export function parseScrapBody(b: Record<string, unknown>): ScrapItem[] {
  if (!exactKeys(b, ["items"]) || !Array.isArray(b.items) || b.items.length < 1 || b.items.length > SCRAP_MAX_ITEMS) throw new Fail(400, "INVALID_BODY");
  return b.items.map((it) => {
    if (!it || typeof it !== "object" || Array.isArray(it)) throw new Fail(400, "INVALID_BODY");
    const o = it as Record<string, unknown>;
    if (!exactKeys(o, ["url"], ["at"]) || typeof o.url !== "string" || o.url.length > 4000) throw new Fail(400, "INVALID_BODY");
    if (o.at !== undefined && (typeof o.at !== "string" || o.at.length > 40)) throw new Fail(400, "INVALID_BODY");
    return { url: o.url, at: o.at };
  });
}

// 정리한 주소(https 원문) 또는 null. 읽을 수 있는 주소 규칙(openArticleUrl)을 지나야 news-feed가 나중에 원문을 읽을 수 있다.
export function scrapUrl(raw: string): { url: string; url_key: string } | null {
  const open = openArticleUrl(raw);
  if (!open) return null;
  const clean = cleanArticleUrl(open.href);
  if (!clean || !openArticleUrl(clean)) return null;
  return { url: clean, url_key: urlKey(clean) };
}

// 스크랩 시각: 시간대가 붙은 ISO만. 없으면 받은 시각. 너무 앞서거나 오래되면 null(그 줄을 버림).
export function scrapAt(value: unknown, nowMs: number): string | null {
  if (value === undefined) return new Date(nowMs).toISOString();
  if (typeof value !== "string" || !ISO.test(value)) return null;
  const t = Date.parse(value);
  if (!Number.isFinite(t) || t > nowMs + SCRAP_FUTURE_MS || t < nowMs - (MAX_PAST_DAYS + 1) * 86400000) return null;
  return new Date(t).toISOString();
}

// ---- 들어올 때 제목 읽기(S69 NEWS-제목늘읽기, 명진 11/24 "제목은 읽어놔야 누르든 말든하지") ------------------------------------
// 채널 스크랩·뉴스방으로 새로 들어온 기사 줄은 제목 없이 '대기'로 들어가고, 원문 읽기(news-feed 대기 기사 단계)는 한 시간마다라
// 그사이 화면에 제목이 비어 있었다. 메신저 링크 미리보기처럼 새로 들어온 그 주소 한 장만 읽어 제목(og:title → <title>)만 적는다.
// - 읽는 곳: 이번에 받은 주소뿐(열린 주소 규칙 openArticleUrl·리다이렉트·크기·시간 상한 — _shared/feed-fetch.ts). 다른 쪽은 읽지 않는다.
//   기사 한 쪽 읽기라 robots.txt는 보지 않는다(news-feed 원문 읽기와 같은 규칙, S68-25 명진 결정). 쿠키·로그인 없음, 봇 확인은 넘지 않는다.
// - 적는 칸: 제목이 빈 줄(title is null)의 제목·제목 열쇠·매체 이름뿐. 상태(대기)·본문은 그대로 — 원문 읽기는 news-feed가 하던 대로 한다.
// - 한 번 요청에 TITLE_PEEK_MAX건, TITLE_PEEK_BUDGET_MS 안에서만(텔레그램 처리를 오래 붙잡지 않게). 못 읽은 줄은 그대로 두어 다음 원문 읽기가 다시 읽는다.
// - 로그에는 건수만(주소·제목 없음).
export const TITLE_PEEK_MAX = 5;
export const TITLE_PEEK_BUDGET_MS = 15000;
const PEEK_GAP_MS = 2000;
const PEEK_UA = readerUserAgent("Web2NewsFeed", "1.0", "https://github.com/workonplus/work/blob/main/docs/design/news-clipping.md");
type PeekRow = { article_id: string; url: string };
type Peeker = (db: Db, rows: PeekRow[]) => Promise<void>;
function makePeeker(doFetch: typeof fetch, sleep: (ms: number) => Promise<void>, log: Log, now: () => number): Peeker {
  return async (db, rows) => {
    const list = rows.filter((r) => openArticleUrl(r.url)).slice(0, TITLE_PEEK_MAX);
    if (!list.length) return;
    const reader = makeFeedReader({ doFetch, sleep, log: () => {}, userAgent: PEEK_UA, robotsAgent: "Web2NewsFeed", gapMs: PEEK_GAP_MS,
      allow: openArticleUrl, now, skipRobots: true });
    const start = now();
    let read = 0, missed = 0, late = 0, same = 0;
    const why: Record<string, number> = {}; // 못 읽은 까닭 코드별 건수(S70-17, 주소·제목 없음)
    for (const r of list) {
      // S70-17b: 같은 기사의 매체 RSS 줄이 이미 있으면 그 제목(우리 DB만 읽음 — 사이트를 부르지 않는다. 동아일보처럼 서버 접속이 늦거나 막힌 매체도 제목이 생긴다).
      let got: { title: string; publisher: string | null } | null = null;
      try { got = await sameArticleTitle(db.get, r.url); } catch { got = null; }
      if (got) same++;
      else {
        if (now() - start > TITLE_PEEK_BUDGET_MS) { late++; continue; }
        try { const p = await peekTitleWhy(reader, r.url); got = p.peek; if (!got) countWhy(why, p.why); } catch { got = null; countWhy(why, "error"); }
      }
      if (!got) { missed++; continue; }
      const patch: Record<string, unknown> = { title: got.title, title_key: titleKey(got.title), updated_at: new Date(now()).toISOString() };
      if (got.publisher) patch.publisher = got.publisher;
      try {
        await db.patch(`app_news_articles?id=eq.${r.article_id}&title=is.null`, patch);
        read++;
      } catch { missed++; }
    }
    log("title_peek", { read, missed, late, same, why }); // same = 그 가운데 같은 기사 RSS 줄에서 얻은 건수(내부 표시, 화면에는 출처 꼬리표 없음)
  };
}

// 채널 스크랩은 공용 기사(app_news_articles, origin 'tg_scrap' — 공용 읽기 정책에서 빠져 운영자만 봄) 한 줄로 넣는다(service_role, 대기 줄 칸만).
// 같은 주소가 이미 있으면(사이트·뉴스방 수집분 포함) 그대로 둔다. 표를 못 쓰면 503 — 앱 스크립트가 같은 묶음을 다시 보낸다.
async function runScrap(db: Db, items: ScrapItem[], nowMs: number, log: Log, peek?: Peeker) {
  const fresh: PeekRow[] = [];
  let inserted = 0, duplicate = 0, rejected = 0;
  const seen = new Set<string>();
  for (const it of items) {
    const u = scrapUrl(it.url), at = scrapAt(it.at, nowMs);
    if (!u || !at) { rejected++; continue; }
    if (seen.has(u.url_key)) { duplicate++; continue; }
    seen.add(u.url_key);
    // 넣는 칸은 대기 줄 칸뿐(제목·본문·요약·번역·별표 없음).
    const id = crypto.randomUUID();
    const r = await db.insert("app_news_articles", { id, origin: "tg_scrap", lane: "channel", url: u.url, url_key: u.url_key, scrapped_at: at, state: "pending" });
    if (r !== "ok") { duplicate++; continue; } // 같은 url_key는 유일 제약이 409로 막는다
    inserted++;
    fresh.push({ article_id: id, url: u.url }); // 처음 들어온 주소만 제목을 읽는다
  }
  log("scrap_saved", { received: items.length, inserted, duplicate, rejected });
  if (peek && fresh.length) { try { await peek(db, fresh); } catch { log("title_peek_failed"); } }
  return { ok: true, received: items.length, inserted, duplicate, rejected };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

// ---- 뉴스방(NEWS-모두에게열기 ②, 설계 news-for-all.md 2-3·2-4절) ------------------------------------------------------
// 명진이 [뉴스방으로] 정한 그룹·채널 방의 메시지 글에서 기사 주소만 뽑아 서버 전용 DB 함수 app_news_room_take로 보낸다.
// 그 방이 지금 뉴스방인지·1:1·가족 방이 아닌지는 DB 함수가 서버 표(app_feed_rooms.news_at·chat_kind, 잊지 말기 방 표)로 다시 판정한다
// (몸통의 chat_kind는 '그룹·채널이 아니면 부르지도 않음'으로 좁히는 데만 쓴다). 공용 표에는 주소(url·url_key)만 간다 —
// 메시지 글·방 이름·방 키·보낸 사람·시각은 함수 인자에도 넣지 않는다(방 키는 판정용 인자일 뿐 저장 칸이 없다).
// 업무 문서·대화방 초대·단축 주소·내부 주소는 함수가 버린다(여기서도 열린 주소 규칙 openArticleUrl을 먼저 지난 것만 보낸다).
// 실패해도 텔레그램 소식 처리는 그대로 이어 간다(로그에는 단계 코드·개수만).
export const NEWS_ROOM_FN = "app_news_room_take";
export const NEWS_ROOM_CHUNK = 50;
export const NEWS_ROOM_MAX = 200;
const URL_IN_TEXT = /https?:\/\/[^\s<>"'`()[\]{}]+/gi;
// 글 속 주소 → 기사 주소 목록(정리·겹침 제거). 끝에 붙은 문장 부호는 뗀다. http 주소는 https로 바꿔 보지 않는다(열린 주소 규칙이 https만).
export function newsRoomItems(messages: { text: string }[]): { url: string; url_key: string }[] {
  const out: { url: string; url_key: string }[] = [];
  const seen = new Set<string>();
  for (const m of messages) {
    for (const hit of m.text.matchAll(URL_IN_TEXT)) {
      if (out.length >= NEWS_ROOM_MAX) return out;
      const raw = hit[0].replace(/[.,;:!?…。、]+$/u, "");
      const u = scrapUrl(raw);
      if (!u || seen.has(u.url_key)) continue;
      seen.add(u.url_key);
      out.push(u);
    }
  }
  return out;
}
async function takeNewsRoom(db: Db, ws: string, input: TelegramInput, log: Log, peek?: Peeker) {
  const fresh: PeekRow[] = [];
  if (input.chat_kind !== "group" && input.chat_kind !== "channel") return;
  const items = newsRoomItems(input.messages);
  if (!items.length) return;
  let taken = 0, dup = 0, widened = 0, refused = 0;
  for (let i = 0; i < items.length; i += NEWS_ROOM_CHUNK) {
    const part = items.slice(i, i + NEWS_ROOM_CHUNK);
    const r = await db.rpcObject(NEWS_ROOM_FN, { p_workspace: ws, p_room_key: input.room_key, p_items: part });
    if (!r.ok) { log("news_room_failed", { stage: r.code }); return; }
    if (r.value.news !== true) return; // 뉴스방이 아님 — 아무것도 넣지 않았다(로그도 남기지 않음: 대부분의 방)
    taken += num(r.value.taken); dup += num(r.value.dup); widened += num(r.value.widened); refused += num(r.value.refused);
    // 이번 주소 가운데 뉴스방 길로 들어온 줄(origin tg_room)에 제목이 없으면 제목만 먼저 읽는다.
    if (num(r.value.taken) + num(r.value.widened) > 0) {
      try {
        const keys = part.map((p) => `"${p.url_key.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",");
        const rows = await db.get(`app_news_articles?origin=eq.tg_room&url_key=in.(${encodeURIComponent(keys)})&select=id,url,title&limit=${NEWS_ROOM_CHUNK}`);
        for (const a of rows) {
          if (typeof a.id !== "string" || !UUID_RE.test(a.id) || typeof a.url !== "string") continue;
          if (a.title == null) fresh.push({ article_id: a.id, url: a.url });
        }
      } catch { log("news_room_title_failed"); }
    }
  }
  log("news_room_taken", { found: items.length, taken, dup, widened, refused });
  if (peek && fresh.length) { try { await peek(db, fresh); } catch { log("title_peek_failed"); } }
}

// ---- 입구 ----------------------------------------------------------------------------------------------------------

export function createCollectorFeedHandler(deps: CollectorFeedDeps) {
  const doFetch = deps.fetch ?? fetch;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const log: Log = deps.log ?? ((code, detail) => console.error(JSON.stringify({ fn: "collector-feed", code, ...(detail ?? {}) })));
  const peek = makePeeker(doFetch, sleep, log, now);
  const contextUse = { day: "", n: 0 };
  const sendersUse = { day: "", n: 0 };
  const scrapUse = { day: "", n: 0 };
  const familyUse = { day: "", n: 0 };
  const archiveUse = { day: "", n: 0 };
  const recheckUse = { day: "", n: 0 };
  return async (req: Request): Promise<Response> => {
    if (req.method === "OPTIONS") return new Response(null, { status: 204 });
    if (req.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
    try {
      // 열쇠 확인이 맨 앞이다. 비밀값이 없거나 틀리면 몸통도 읽지 않는다.
      if (req.headers.get("authorization") !== null || FOREIGN_SECRET_HEADERS.some((h) => req.headers.get(h) !== null)) throw new Fail(401, "UNAUTHORIZED");
      if (!await secretMatches(req.headers.get(SECRET_HEADER), deps.env(SECRET_NAME))) throw new Fail(401, "UNAUTHORIZED");
      const sb = deps.env("SUPABASE_URL") ?? "", key = deps.env("SUPABASE_SERVICE_ROLE_KEY") ?? "";
      if (!/^https:\/\/[A-Za-z0-9.-]+(:\d+)?$/.test(sb) || !key) throw new Fail(500, "SERVER_CONFIG_MISSING");
      let action: string | null = null;
      try { action = new URL(req.url).searchParams.get("action"); } catch { /* ignore */ }
      if (action !== "call" && action !== "call_skip" && action !== "telegram" && action !== "telegram_senders" && action !== "context" && action !== "scrap" && action !== "family_tg" && action !== "archive" && action !== "call_recheck") throw new Fail(400, "UNKNOWN_ACTION");
      const length = Number(req.headers.get("content-length") || 0);
      if (length > MAX_BODY_BYTES) throw new Fail(413, "BODY_TOO_LARGE");
      let body: unknown;
      try { body = await readBoundedJson(req, { maxBytes: MAX_BODY_BYTES }); } catch { throw new Fail(400, "INVALID_BODY"); }
      if (!body || typeof body !== "object" || Array.isArray(body)) throw new Fail(400, "INVALID_BODY");
      const b = body as Record<string, unknown>;
      const nowMs = now(), today = kstDay(nowMs);
      if (action === "context") {
        if (!exactKeys(b, [])) throw new Fail(400, "INVALID_BODY");
        if (contextUse.day !== today) { contextUse.day = today; contextUse.n = 0; }
        if (contextUse.n >= CONTEXT_LIMITS.dailyCalls) throw new Fail(429, "DAILY_LIMIT");
        contextUse.n++;
        const cdb = makeDb(sb, key, doFetch);
        const cws = await workspaceId(cdb, "calls"); // 맥락(조직·프로젝트·사람)은 통화 분석용
        // CALL-맥락사람: 사람 목록은 읽기 전용 DB 함수에서만 받는다. 함수가 아직 없으면(DB 적용 전) 이름만 돌려준다.
        // 세 읽기는 서로 상관없어 함께 보낸다(S54-16). 실패는 원래 순서대로 낸다.
        const got = await Promise.allSettled([
          readOrgs(cdb, cws),
          cdb.get(`app_spaces?workspace_id=eq.${cws}&deleted_at=is.null&select=id,name,parent_id,status,metadata&order=sort_order.asc,created_at.asc&limit=500`),
          cdb.rpc(CONTEXT_PEOPLE_FN, { p_workspace: cws, p_limit: CONTEXT_PEOPLE_ROWS }),
        ] as const);
        const orgs = settledValue(got[0]), spaces = settledValue(got[1]), found = settledValue(got[2]);
        const ctx = buildContext(orgs, spaces, found === "missing" ? [] : found.rows);
        log("context_served", { organizations: ctx.organizations.length, projects: ctx.projects.length, people: ctx.people.length, people_fn: found === "missing" ? "missing" : "ok" });
        return json({ ok: true, ...ctx });
      }
      if (action === "telegram_senders") {
        const sin = parseSendersBody(b, today);   // 몸통을 먼저 다 검사한 뒤에 센다·DB에 간다
        if (sendersUse.day !== today) { sendersUse.day = today; sendersUse.n = 0; }
        if (sendersUse.n >= SENDERS_BACKFILL_DAILY) throw new Fail(429, "DAILY_LIMIT");
        sendersUse.n++;
        const sdb = makeDb(sb, key, doFetch);
        return json(await runTelegramSenders(sdb, await workspaceId(sdb, "telegram"), sin, log));
      }
      if (action === "scrap") {
        const items = parseScrapBody(b);   // 몸통을 먼저 다 검사한 뒤에 센다·DB에 간다
        if (scrapUse.day !== today) { scrapUse.day = today; scrapUse.n = 0; }
        if (scrapUse.n >= SCRAP_DAILY_REQUESTS) throw new Fail(429, "DAILY_LIMIT");
        scrapUse.n++;
        const ndb = makeDb(sb, key, doFetch);
        await workspaceId(ndb, "telegram"); // 운영자 기능이 켜진 작업공간이 하나일 때만(아니면 503)
        return json(await runScrap(ndb, items, nowMs, log, peek));
      }
      if (action === "archive") {
        if (length > ARCHIVE_MAX_BYTES || bytes(JSON.stringify(b)) > ARCHIVE_MAX_BYTES) throw new Fail(413, "BODY_TOO_LARGE");
        let ain;
        try { ain = parseArchiveBody(b, nowMs); } catch (e) { if (e instanceof ArchiveFail) throw new Fail(e.status, e.code); throw e; }   // 몸통을 먼저 다 검사한 뒤에 센다·DB에 간다
        if (archiveUse.day !== today) { archiveUse.day = today; archiveUse.n = 0; }
        if (archiveUse.n >= ARCHIVE_DAILY_REQUESTS) throw new Fail(429, "DAILY_LIMIT");
        archiveUse.n++;
        const adb = makeDb(sb, key, doFetch);
        const aws = await workspaceId(adb, "telegram");
        if (await isFamilyRoom(adb, aws, ain.room_key, log)) throw new Fail(400, "FAMILY_ROOM");
        const out = await runArchive(adb, aws, ain);
        log("archive_saved", { received: out.received, added: out.added, existing: out.existing, dropped: out.dropped, docs: out.docs });
        return json(out);
      }
      if (action === "call_recheck") {
        const rin = parseRecheckBody(b);   // 몸통을 먼저 다 검사한 뒤에 센다·DB에 간다
        if (recheckUse.day !== today) { recheckUse.day = today; recheckUse.n = 0; }
        if (recheckUse.n >= RECHECK_DAILY) throw new Fail(429, "DAILY_LIMIT");
        recheckUse.n++;
        const rdb = makeDb(sb, key, doFetch);
        const out = await runCallRecheck(rdb, await workspaceId(rdb, "calls"), rin, log);
        log("call_recheck", { result: out.result });
        return json(out);
      }
      const familyDeps: FamilyDeps = { doFetch, sleep, log, env: deps.env, use: familyUse };
      if (action === "family_tg") {
        const fin = parseFamilyTgBody(b, today);   // 몸통을 먼저 다 검사한 뒤에 DB에 간다
        const fdb = makeDb(sb, key, doFetch);
        return json(await runFamilyTg(fdb, await workspaceId(fdb, "family"), fin, nowMs, familyDeps));
      }
      // 몸통을 먼저 다 검사한 뒤에 DB에 간다.
      const input = action === "call" ? parseCallBody(b) : action === "call_skip" ? parseSkipBody(b, today) : parseTelegramBody(b, today);
      const db = makeDb(sb, key, doFetch);
      const ws = await workspaceId(db, action === "telegram" ? "telegram" : "calls");
      const out = action === "call" ? await runCall(db, ws, input as CallInput, nowMs, familyDeps)
        : action === "call_skip" ? await runCallSkip(db, ws, input as SkipInput, nowMs)
        : await runTelegram(db, ws, input as TelegramInput, nowMs, { doFetch, sleep, log, env: deps.env, peek });
      return json(out);
    } catch (e) {
      if (e instanceof Fail) {
        if (e.status >= 500) log("failed", { stage: e.code, status: e.status });
        return json({ ok: false, error: e.code }, e.status);
      }
      log("internal_error");
      return json({ ok: false, error: "INTERNAL_ERROR" }, 500);
    }
  };
}
