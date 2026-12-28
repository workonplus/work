import { createArsenalPhotoHandler } from "./handler.ts";
import { runtimeResolve } from "../_shared/address-guard.ts";
import { withWebCors } from "../_shared/web-cors.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절 50행). 로그인한 운영자 작업공간 owner만 부른다.
// 함수 코드도 Auth 확인 + owner 정확히 1 + 운영자 기능 키 'arsenal'(서버 허용 표)을 다시 확인한다(handler.ts 맨 위).
// 새 비밀값 없음(Supabase 기본값 SUPABASE_URL·SUPABASE_SERVICE_ROLE_KEY만 읽음).
// 이름 풀이는 런타임의 DNS 조회를 쓴다. 그 기능이 없으면 확인 없이 읽지 않고 503 lookup_unavailable(note-import와 같은 address-guard.ts).
Deno.serve(withWebCors(createArsenalPhotoHandler({ env: (name) => Deno.env.get(name), resolve: runtimeResolve() })));
