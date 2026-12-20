import { createClient } from "npm:@supabase/supabase-js@2";
import { createDrivePhoto } from "../_shared/drive-photo.ts";
import { withWebCors } from "../_shared/web-cors.ts";
import { callerOwnerWorkspace, workspaceDriveToken } from "../_shared/workspace-drive-token.ts";
import { createWardrobeSheetHandler } from "./handler.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절 53행). 로그인한 화면만 부르고 예약 호출이 없다.
// 새 비밀값 없음(Supabase 기본값만). 서비스 역할로 닿는 곳: owner 작업공간 확인과 그 작업공간 드라이브 연결 읽기뿐.
// 옷 노트는 서비스 역할이 아니라 부른 사람의 로그인으로 읽는다(handler.ts picture).
const env = (name: string) => Deno.env.get(name);
const admin = createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const photo = createDrivePhoto(admin, { fetch });
Deno.serve(withWebCors(createWardrobeSheetHandler({
  env,
  ownerWorkspace: (userId) => callerOwnerWorkspace(admin, userId),
  driveToken: (workspaceId) => workspaceDriveToken(admin, workspaceId, { fetch }),
  photo,
  original: photo.original,
})));
