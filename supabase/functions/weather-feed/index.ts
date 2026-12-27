import { createClient } from "npm:@supabase/supabase-js@2";
import { withWebCors } from "../_shared/web-cors.ts";
import { callerOwnerWorkspace } from "../_shared/workspace-drive-token.ts";
import { createWeatherFeedHandler } from "./handler.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절 54행). 로그인한 화면만 부르고 예약 호출이 없다.
// 새 비밀값 없음(Supabase 기본값만). 서비스 역할로 닿는 곳: owner 작업공간 확인과 날씨 표(app_weather_days, 사람 정보 없음) 쓰기뿐.
const env = (name: string) => Deno.env.get(name);
const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(withWebCors(createWeatherFeedHandler({
  env,
  ownerWorkspace: (userId) => callerOwnerWorkspace(admin, userId),
  save: async (rows, today) => {
    const put = await admin.from("app_weather_days").upsert(rows, { onConflict: "grid,day" });
    if (put.error) throw new Error("save");
    await admin.from("app_weather_days").delete().lt("day", today); // 지난 날은 남기지 않는다(못 지워도 다음에 지운다)
  },
})));
