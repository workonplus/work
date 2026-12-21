import { createPlantInfoHandler } from "./handler.ts";
import { withWebCors } from "../_shared/web-cors.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절 표). 로그인한 사람만 부르고 예약 호출이 없다.
// 함수 코드도 Auth 확인 + 위임 열쇠 거절 + owner 행 정확히 하나를 다시 확인하고, 작업공간은 서버가 정한다(handler.ts 맨 위).
// 새 비밀값 없음: ai-assist와 같은 WEB2_OPENAI_API_KEY·WEB2_AI_MODEL·WEB2_AI_PRICE_*와 Supabase 기본값 SUPABASE_URL·SUPABASE_ANON_KEY만 읽는다.
Deno.serve(withWebCors(createPlantInfoHandler({ env: (name) => Deno.env.get(name) })));
