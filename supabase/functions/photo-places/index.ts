import { createPhotoPlacesHandler } from "./handler.ts";
import { withWebCors } from "../_shared/web-cors.ts";

// verify_jwt=true(신규, docs/web2-env6b-edge-source.md 5절 표). 로그인한 사람만 부르고 예약 호출이 없다.
// 함수 코드도 Auth 확인 + 위임 열쇠 거절 + 서버 허용 표 full_app을 다시 확인한다(handler.ts 맨 위).
// 비밀값(이름만): MAPS_BROWSER_KEY(지도 그리기)·MAPS_GEOCODE_KEY(이름 찾기). MAPS_MAP_ID는 없어도 되는 설정값(비밀 아님). 없으면 '아직 켜지 않음'으로 답한다.
Deno.serve(withWebCors(createPhotoPlacesHandler({ env: (name) => Deno.env.get(name) })));
