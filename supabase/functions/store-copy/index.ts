import { createClient } from "npm:@supabase/supabase-js@2";
import { withWebCors } from "../_shared/web-cors.ts";
import { callerOwnerWorkspace } from "../_shared/workspace-drive-token.ts";
import { createStoreCopyHandler } from "./handler.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절). 앱의 로그인한 사람만 부르고 예약 호출이 없다.
// 새 비밀값 하나: STORE_INGEST_SECRET(Worker bokdoong-store의 넣기 비밀값과 같은 값). 없으면 {off:true}로 끝난다.
// 서비스 역할로 닿는 곳: owner 작업공간 확인(app_workspace_members)과 전체 기능 판정(app_workspace_is_full)뿐. 작은 사진은 부른 사람의 로그인으로 읽는다. DB에 아무것도 쓰지 않는다.
const env = (name: string) => Deno.env.get(name);
const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

Deno.serve(withWebCors(createStoreCopyHandler({
  env,
  ownerWorkspace: (userId) => callerOwnerWorkspace(admin, userId),
  fullApp: async (workspaceId) => {
    const { data, error } = await admin.rpc("app_workspace_is_full", { p_workspace: workspaceId });
    if (error) throw error;
    return data;
  },
})));
