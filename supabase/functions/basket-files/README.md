# basket-files — 바구니 첨부 서버

배포 대기. `verify_jwt=false`이며 Supabase Auth `getUser(JWT)`로 로그인 검증 후
서버에서 조회한 `app_workspace_members.role=owner`의 workspace만 사용한다.
운영 DB/Edge 적용 전에는 화면에서 호출하지 않는다.

`POST multipart/form-data`:

| 필드 | 규칙 |
| --- | --- |
| `file` | 같은 키로 1~20개 파일(요청 한 번의 보호선 — 노트 한 개의 첨부 개수 상한은 없다, 2026-12-05). 빈 파일 거절, 파일당 104857600 bytes까지. |
| `raw_text` | 새 메모에만 선택 입력, 20,000자까지, 수신된 공백·개행 보존. 파일만 저장 가능. |
| `note_id` | 기존 메모에 추가할 때 UUID. 서버 owner workspace에 속한 메모만 조회·갱신. 기존 글·AI 설정은 보존. |
| `dest` | 새 행에만 선택(PC-끌어놓기세칸): `forget`(잊지 말기 — 칸 없음과 같음, `kind` 기본값 `basket`) · `note`(새 노트 `kind=note`, 파일은 '노트 첨부'). 그 밖의 값·`note_id`·`place`와 함께 오면 400 `dest_invalid`. |
| `title` | `dest=note`에만 선택. 한 줄 1~200자(아니면 400 `title_invalid`). 없으면 글 첫 줄(머리표 `#` 뺌) → 첫 파일 이름. |

파일 이름은 `req.formData()` 대신 `../_shared/multipart.ts`가 읽는다(library-files·meeting-files·workspace-drive 업로드도 같은 모듈 사용)(Deno 기본 해석기는 따옴표 안의 `;`·`=`에서 이름을 자름).
따옴표 문자열·`\"` 이스케이프·UTF-8 원문을 그대로 읽고, `filename*=UTF-8''…`가 올바르면 그것을 우선한다.
제어 문자를 지우고 `/`·`\` 앞 경로는 버린 뒤 앞뒤 공백을 자르며, 결과가 1~255자가 아니면 거절한다.

클라이언트의 workspace·폴더 ID·Drive 파일 ID·AI 설정은 저장에 사용하지 않는다.
메모당 첨부 개수 상한 없음(요청 한 번은 20개까지), 같은 Drive ID 중복 거절. 서버가 원래 파일명·MIME·크기와 Drive가
반환한 ID로 `{drive_file_id,file_name,mime_type,size_bytes}`를 만든다.
`app_documents`, AI 제목 추정·분류·프로젝트 연결은 수행하지 않는다.
응답은 `{ok:true,note_id,attachments}`이며 폴더 ID·토큰은 포함하지 않는다.
새 메모의 `ai_export_allowed`는 DB 기본 `true`, 기존 메모의 값은 보존한다.

Drive 폴더는 내 Drive 최상위 이름이 정확히 **Web2 바구니**인 소유 폴더를
찾거나 생성한다. `drive.file` 범위에서 root 메타데이터 조회는 404가 될 수 있으므로
`GET /drive/v3/files/root`를 호출하지 않는다. 최상위 위치는 아래 검색으로 확인한다.

```text
name = 'Web2 바구니' and mimeType = 'application/vnd.google-apps.folder'
and 'root' in parents and 'me' in owners and trashed = false
```

저장된 `basket_folder_id`가 없으면 검색 결과의 첫 폴더를 검증해 사용한다.
결과가 없으면 `parents:['root']`로 생성하고, 생성 응답에 포함된 ID의 메타데이터를
조회해 검증한다. 검색 결과에 포함되거나 root 부모로 생성한 응답에 포함된 ID라는
근거로 최상위를 판정하며, `parents` 값을 root ID와 비교하지 않는다.
저장된 ID가 있으면 그 ID를 직접 조회해 검증하고, 위 검색 결과에 같은 ID가 있어야
한다. 검색은 `nextPageToken`을 따라 끝까지 확인하므로 뒤 페이지의 폴더도 인정한다.

이름·폴더 종류·내 소유(`ownedByMe=true`)·휴지통 아님·부모 정확히 1개·권한
정확히 1개(`type=user`, `role=owner`)를 매번 검증한다. 검색과 메타데이터 조회의
`fields`에 `permissions(type,role)`을 명시 요청하며, 실제 응답에서 빠지면 통과시키지
않는다. 공유 권한을 생성하거나 기존 공유를 해제하지 않는다. 실제 폴더 ID는 DB
설정에만 저장한다.

| 상황 | HTTP / 오류 코드 |
| --- | --- |
| 공유·이동·이름/종류/소유/휴지통/부모 수/권한 검증 실패 또는 저장 ID가 최상위 검색에 없음 | 409 `drive_folder_not_private_root` |
| 명시 요청한 권한 필드가 실제 응답에 없음 | 409 `drive_folder_permissions_unavailable` |
| 저장 ID의 메타데이터 GET이 404 | 409 `drive_folder_missing` |
| ID 형식이 잘못됨 | 409 `drive_folder_invalid` |
| 검색 실패(404 포함)·불완전 검색·그 밖의 Drive 폴더 조회/생성 장애 | 503 `drive_folder_failed` (기존 unavailable) |

실패 로그에는 해당 코드만 남기며 검증 실패 후 파일 업로드는 시작하지 않는다.
`tests/security/basket-files.test.mjs`의 `driveFile` 모드는 root GET 404, 검색·생성,
앱이 만든 파일만 GET 허용을 재현한다. 첫 JPG 업로드(163KiB) 생성·저장, 두 번째 업로드
재사용, 이동·공유·휴지통·저장 ID 404·권한 생략·검색 장애를 실제 handler로 검증한다.

설정 행 생성은 `ignoreDuplicates`, 칸 저장은 NULL 조건 갱신으로 기존 root/library
칸을 보존한다. 동시 생성 시 최종 설정의 폴더도 직접 조회와 최상위 검색으로 검증해
사용한다. Drive 폴더 생성과
DB 저장은 별개이므로 장애·동시 생성 때 빈 폴더가 남을 수 있다. 자동 폴더 삭제는 하지 않는다.

기존 메모 갱신은 workspace·ID·기존 `updated_at`·기존 JSON 첨부가 모두 같은 행만
갱신한다. 다른 요청이 먼저 바꾸면 409 `note_changed`, 이번 요청의 새 파일만 정리한다.
글 수정 경로가 `updated_at`을 갱신하는 기존 계약을 유지해야 한다.

실패는 고정 오류 코드·단계·`retryable:false`로 반환하며 로그에는 코드만 남긴다.
DB 저장 오류는 먼저 메모를 다시 읽는다. 저장 확인 시 성공 응답, 명확한 DB 거절(SQLSTATE,
4xx PGRST 오류) 또는 정상 응답의 0행 충돌이고 참조가 없으면 새 Drive 파일 DELETE.
응답 유실은 부정적인 재조회 뒤에도 늦게 commit될 수 있으므로 파일을 유지한다.
확인 실패/부분 반영/저장 결과 불명은 503 `note_save_result_unknown`과
`note_id`로 결과 불명을 알리며 파일을 유지한다. 결과 불명은 자동 재업로드하지 않는다.
Drive PUT 성공 응답 자체 유실·정리 실패·강제 종료는 파일이 남을 수 있으므로 수동 확인한다.
클라이언트는 후속 화면 PR에서 공통 `copyUploadFile`을 사용한다(#467).
`req.formData()`는 요청 전체를 메모리에 읽는다. 20개 대용량 파일을 한 요청에
담으면 Edge 메모리 한도를 넘을 수 있으며 이 PR은 큰 묶음의 운영 성공을 보장하지 않는다.
확정 설계의 순차 업로드대로 화면은 파일 하나씩 보내고, 첫 성공의 `note_id`에 이어 붙인다.
여러 작은 파일 요청은 지원하며 서버의 파일별 100MiB·요청당 20개 제약은 그대로다(메모당 개수 상한은 없다).

공통 모듈 `_shared/drive-upload.ts`는 library-files의 토큰·폴더 POST·resumable
업로드·orphan 정리 흐름을 추출했다. 이번 PR은 library-files 소스를 변경하지 않는다.
기존 업로드 경로 재배포를 피하기 위한 사용자 지정 예외이며 `_shared` 전환은 후속 원장 행으로 추적한다.

## 노트 첨부 폴더(NOTE-파일붙이기) — 배포 대기

`note_id`로 받은 행의 `kind`가 `note`(노트)이면 파일을 **Web2 바구니** 안의 하위 폴더 **노트 첨부**에 올린다.
폴더는 요청 값이 아니라 서버가 읽은 행의 `kind`로 정하며, 업데이트(`basket`)·일기(`diary`)·새 행(`note_id` 없음)은 지금처럼 최상위 폴더를 쓴다.
하위 폴더는 `_shared/drive-upload.ts`의 `ensurePrivateChildFolder`로 찾거나 만든다(할 일 첨부와 같은 규칙):
소유·휴지통 아님·부모 하나(Web2 바구니)·권한 1개(소유자)인 폴더만 쓰고, 공유된 폴더(`drive_folder_not_private`)나
공유 상태를 읽지 못한 폴더(`drive_folder_permissions_unavailable`)는 업로드 전에 409로 거절한다. 권한은 만들거나 지우지 않는다.
첨부 기록은 기존 `app_notes.attachments`(새 테이블·DB 변경 없음)이고, 저장은 기존처럼 `updated_at`·`attachments` 조건부 갱신이라
읽은 뒤 행이 바뀌면(예: 바구니로 돌리기) 저장하지 않고 올린 파일을 지운다. 자료실 목록은 `app_documents`만 읽으므로 이 파일은 자료실에 보이지 않는다.
노트에서 [빼기]는 화면이 owner RLS PATCH로 `attachments`에서 그 항목만 지우고(Drive 무변경), 노트 삭제는 REST 삭제만 해 파일을 Drive에 남긴다(`note-delete`를 부르지 않음).
업데이트에서 노트로 옮긴 노트의 기존 파일은 최상위 폴더에 그대로 둔다(옮기지 않음).

S69-98 NOTE-에버노트 ④(노트 사진 글자 읽기): OCR(`ocr-read`·`ocr-reconcile`·`ocr-cleanup`)도 행의 `kind`를 읽어, 노트(`note`)의 사진은
**노트 첨부** 폴더 안에서 읽고 임시 문서도 그 폴더에 만들었다 지운다. 폴더는 찾기만 한다(`ensurePrivateChildFolder(..., {existingOnly:true})`,
없으면 `drive_folder_missing` — OCR은 폴더를 만들지 않는다). 공유된 폴더면 `OCR_FOLDER_UNAVAILABLE`(409)로 쓰기 전에 거절한다.
사진의 부모가 최상위 폴더이면(업데이트에서 옮겨 온 노트) 예전처럼 최상위에서 읽는다. 그 밖의 곳에 있는 사진은 기존 비공개 부모 검사가 거절한다.
DB·JWT 정책(verify_jwt=false 유지, 코드 인증) 변경 없음.

## 노트 첨부 새 자리(NOTE-첨부폴더) — 배포 대기

사용자 결정(2026-11-28): 노트(`kind=note`)에 붙이는 새 파일은 **맨 위 앱 폴더**(`app_drive_settings.root_folder_id`, 새 사용자 이름 'WORK ON+',
서버가 그 작업공간 것만 읽음) 바로 아래 **노트 첨부** 폴더에 올린다. 찾기·만들기는 `_shared/drive-upload.ts`의 `noteFilesFolder`
(보드 사진 `boardPhotoFolder`와 같은 도우미 `appRootChildFolder` — 새 상태 저장소·새 DB 칸 없음)이고, 비공개 검사는 `ensurePrivateChildFolder` 그대로다.
새 자리를 쓸 수 없으면(맨 위 앱 폴더를 모름·없음·휴지통·내 것 아님, 새 '노트 첨부'가 공유됨·공유 상태를 못 읽음) 예전 자리(바구니 안 **노트 첨부**)에 올리고,
예전 자리도 공유돼 있으면 올리기 전에 409로 거절한다. 맨 위 앱 폴더는 여기서 만들지 않는다. 폴더는 저장된 행의 `kind`로만 정하고 요청 값은 읽지 않는다.
Claude 첨부(`mcp-attach`)도 같은 `attachmentFolder`를 쓴다. 자료실 목록(`app_documents`)에는 넣지 않는다.

같은 `action=mcp-attach`로 업무 자료에 바로 올리기(`mcp-library.ts`, 도구 `web2_library_add_file`·`web2_library_add_drive_file`)도 받는다. 열쇠 확인은 첨부와 같고(위임 열쇠만), 이 둘만 자료실 폴더로 올리고 `app_documents`에 한 줄을 넣는다(`app_mcp_library_commit`, 서버 키 전용). 설계 `docs/design/mcp-claude-write.md` 15절.
식사·식물 사진 기록(`mcp-life.ts`, 도구 `web2_meal_add`·`web2_plant_record_add`)도 같은 길이다: 비었거나 틀린 칸은 저장하지 않고 답으로 알리고, 사진은 식사 = 일기 사진 자리(바구니), 식물 = 위 '노트 첨부'에 올린 뒤 `app_mcp_life_commit`(서버 키 전용)이 기록 한 줄까지 넣는다. 설계 16절.
식사는 같은 날·끼니에 거의 같은 기록이 이미 있으면 저장한 뒤 답의 `already`로 알린다(막지 않음, 18절). 고치기·휴지통은 이 함수를 거치지 않는다(`mcp-read` → DB).
입은 옷 사진(도구 `web2_outfit_add`)도 같은 길이다: 사진을 '노트 첨부'에 올린 뒤 옷장 › 코디 폴더의 노트 하나로 저장한다. 이미 올린 사진(내용 해시가 같음)이면 Drive에 가기 전에 그 기록을 답한다. AI로 사진을 읽지 않는다. 설계 19절.
`action=mcp-photo`(`mcp-photo.ts`)는 PC에서 도는 봇이 그 사진 파일을 그대로 보내는 길이다. 로그인 열쇠가 아니라 AI 연결의 `photo_upload` 도구가 준 올리기 표(머리글 `X-Upload-Ticket`, 5분·한 번)만 받고, 확인한 JPEG를 DB의 닫힌 표에 1시간까지 둔다(Drive에는 가지 않음). 저장은 위 세 도구에 `photo_ids`로 한다. 설계 17절.
이미 예전 자리에 있는 파일은 옮기지 않는다(옮기기는 화면 단추 없이 CC가 따로 — PR 댓글). 파일 id가 그대로라 어느 자리에 있든
열기·사진 보기(`photo`, 폴더를 보지 않음)는 같고, OCR은 새 자리 → 예전 자리 → 보드 사진 → 바구니 맨 위 순서로 찾기만 한다.
`note-delete`·사진 정리(`photo-prune`)는 예전처럼 바구니 맨 위 바로 아래 파일만 다루므로 두 자리의 노트 첨부를 지우지 않는다.
검사: `tests/security/basket-files-note-top-folder.test.mjs`, `basket-ocr.test.mjs` 'note photo in the top app folder …',
`basket-photo.test.mjs`·`basket-note-delete.test.mjs`·`basket-photo-prune.test.mjs`의 '노트 첨부' 두 자리 시험. DB·JWT 정책 변경 없음.

## 메모 삭제(note-delete) — 배포 대기

`POST ?action=note-delete`, JSON `{action:"note-delete",note_id,note_updated_at}`(정확히 이 3개 키, 4096 bytes까지).
위와 같은 JWT `getUser`·owner workspace 확인 뒤 기존 `SUPABASE_ANON_KEY`와 caller JWT client로만 메모를
조회·삭제한다(owner RLS 그대로, service_role은 `app_notes`를 읽거나 지우지 않음). ANON 설정이 없으면 503
`note_delete_unavailable`로 아무것도 바꾸지 않는다.

1. 메모 조회: 없음 404 `note_not_found`, 첨부 형식 이상·중복 409 `note_state_invalid`,
   `updated_at` 불일치 409 `note_changed`. 이때 Drive·DB 쓰기 없음.
2. 첨부마다 Drive 휴지통 이동: 저장·검증된 바구니 폴더만 사용(`existingOnly`, 폴더 생성 없음).
   다른 메모나 `app_documents.file_id`가 같은 파일을 쓰면 건너뜀. 메타데이터 GET이 앱 접근 가능·내 소유·
   폴더 아님·부모가 정확히 바구니 폴더 1개일 때만 `PATCH {trashed:true}`. 영구 `DELETE`는 하지 않는다.
   건너뜀·4xx는 `failed`, 응답 유실·5xx·확인 불가는 `unknown`(재시도 없음), 이미 휴지통이면 `trashed`.
   토큰·폴더 확인 실패면 전부 `failed`. 사진 글자 읽기 임시 문서는 기존 정리 규칙을 따르며 여기서 지우지 않는다.
3. 휴지통 결과와 무관하게(사용자 결정) caller JWT로 `id`·`workspace_id`·`updated_at` 조건 삭제.
   0행이면 다시 읽어 남아 있으면 409 `note_changed`, 없으면 404 `note_not_found`(동시 요청).
   오류면 다시 읽어 없으면 성공, 있으면 500 `note_delete_failed`, 읽기 실패면 503 `note_delete_result_unknown`.

응답은 항상 `{action:"note-delete",note_id,attachments_total,trashed,failed,unknown,ok,note_deleted,code?}`이며
폴더 ID·토큰·Google 오류 본문은 넣지 않는다. 이 동작을 모르는 이전 배포는 JSON POST를 OCR로 보내
`400 OCR_REQUEST_INVALID`(`action` 필드 없음)로 DB·Drive 접근 전에 거절한다. 화면은 이 응답만 구버전으로 보고
기존 REST 삭제로 메모만 지운다. 검사: `tests/security/basket-note-delete.test.mjs`.

## 사진글자 준비 — 아직 운영 미적용

기존 multipart 업로드와 별개인 OCR 경로를 준비한다. Google Drive의 기존
`drive.file` 인증을 재사용하며 JPEG/PNG 원본을 GET으로 읽어 임시 Google 문서로
import한다. 원본의 이동·수정·삭제, 공개 이미지 URL, 새 저장소·인증은 추가하지 않는다.
원본 업로드가 성공한 뒤 OCR가 실패해도 업로드 성공을 취소하지 않는다.

| 요청 | 의미 |
| --- | --- |
| owner GET `?action=ocr-capabilities` | protocol1, caller RPC 지원, 실제 Drive import/export map, 두 글자 상한. DB 행·Drive 파일 쓰기 없음 |
| owner GET `?action=ocr-status&note_id=UUID` | 현재 owner 업무공간의 첨부·정확한 원문 버전 조회. 쓰기 없음 |
| POST JSON `ocr-read` | 정확한 note 버전·전체 예상 첨부로 신규 시도 확정 후 한 번만 import |
| POST JSON `ocr-reconcile` | 같은 attempt만 검증·회수. 검색 결과 없음/복수/불명은 새 import하지 않음 |
| POST JSON `ocr-cleanup` | 같은 attempt의 검증된 임시 문서만 정리. 임의 file ID 삭제 없음 |

모든 JSON 요청은 `action`, `note_id`, `note_updated_at`, `expected_attachment`를
사용한다. reconcile/cleanup은 `attempt_id`도 필요하다. reconcile에서 초기 원문과
현재 원문이 달라졌으면 평소 재확인으로 저장하지 않는다. 같은 임시 문서의 인식 글을
현재 원문에 명시적으로 확인할 때만 `confirm_current_note_version`에 현재 버전
문자열을 그대로 넣는다. source Drive version이 바뀌었으면 이 확인으로도 저장하지 않는다.

기존 admin은 JWT 검증·owner 조회·OAuth 설정·기존 업로드에만 사용한다. OCR 행
조회와 `app_basket_update_attachment_ocr(uuid,timestamptz,jsonb,jsonb)`는 기존
`SUPABASE_ANON_KEY`와 검증된 caller JWT client로 실행한다. service_role RPC
fallback은 없다. RPC/ANON/provider 지원이 없거나 불명이면 새 OCR 실행이 거절된다.
기능 가능 probe는 null input의 정확한 INVALID_INPUT/no-row-write 응답을 확인하며,
실제 DB source/ACL/role 상속을 증명하는 검사는 아니다.

OCR는 이미 등록·검증된 비공개 최상위 바구니 폴더만 사용한다. 폴더 설정이 조회 중
사라져도 폴더를 생성하거나 설정을 쓰지 않는다. 임시 문서는 원본과 다른 ID, 실제
GoogleDocs MIME, owner-only 권한, 해당 폴더, app-private note/workspace/attempt/
source hash/Drive version/초기 note timestamp 표식을 모두 검증한다. 임시 문서의
생성 결과 불명은 기존 attempt를 보존하며 자동 생성·새 UUID로 재전송하지 않는다.

인식 글은 16,384 Unicode code points와 65,536 UTF-8 bytes를 모두 만족해야 한다.
상한 초과·malformed UTF8·NUL은 prefix를 저장하지 않는다. 원문·승인 요약과 분리된
`attachments[].ocr.text`만 좁은 INVOKER RPC의 버전/전체 첨부/시도 CAS로 갱신한다.
저장된 text는 reading/failed에서도 보존하며 상태·정리 변경만으로 원문 버전을
늘리지 않는다. 보관·AI 제외 메모의 명시 수동 읽기도 그 설정을 바꾸지 않는다.

응답의 `ocr_saved`, `text_changed`, `cleanup_state`, `result_unknown`을 각각 판정해야
한다. OCR 저장 성공과 임시 문서 삭제 성공은 별개다. 삭제 실패·불명은 인식 글과
known temp ID를 보존한다. DELETE204 뒤 DB 갱신 충돌은 같은 attempt에 대해서만
현재 버전으로 정리 상태를 기록하며, 인식 글을 새 원문에 자동 확정하지 않는다.
API/로그는 고정 코드만 사용하고 Google 오류본문·원문·인식 글·토큰은 로그에 쓰지 않는다.

서버/사본/UI 준비 PR → 실제 DB dry-run/apply → basket-files와 drive-summary 배포
→ 정상 owner 세션 실사용 확인 → 별도 활성화 PR 순서다. 준비 화면은 기본 비활성이다.
폰 실사용 확인의 정상 인증 경로는 마지막 운영 묶음에서 확정해야 하며 읽기 전용
진단 북마크에 쓰기·삭제를 숨기지 않는다. 운영 직전 실제 Edge source/version/JWT를
다시 확인한다. 알려진 되돌리기 기준은 basket-files v2
`4bd2f719e55aebd813c95b014ee5c0725ccb3753`, drive-summary v7
`39f1dfec9cd978f9ea5e7c94bca120fb16a0a84e`이다.
인식 글을 사용한 뒤에는 DB rollback으로 자료를 삭제하지 않고 새 실행 비활성·자료
보존·forward fix로 복구한다. 서버 준비와 실제 운영 확인을 동일시하지 않는다.
이 Drive 검증은 지원 Edge 경로의 검증이다. 직접 호출 가능한 INVOKER RPC가 원격
Drive 검증이나 정확히 한 번의 외부 문서 생성을 증명하는 것은 아니다.

정상 owner가 실제 인식·임시삭제를 확인할 구체 경로/필요한 규칙 예외 또는 순서결정은 마지막 묶음에서 CC 확인한다. 운영·인증 우회 경로를 임의로 만들지 않는다.

별도 검토 보완: 재시작한 persisted create_pending/create_unknown 시도는 정리·검색·소유/출처 검증의 거절 응답으로 failed/none으로 풀지 않는다. 이번 요청에서 새 시도 CAS가 확인되고 provider의 외부 CREATE가 아직 발송되지 않았다는 요청별 근거가 함께 있을 때만 known pre-POST 실패를 failed/none으로 기록한다. 기존 pending/unknown은 결과 불명과 같은 attempt를 보존하며 새 UUID/import로 우회하지 않는다.

## 사진 보기(photo) — 배포 대기

`GET ?action=photo&note_id=UUID&file_id=DRIVE_ID&size=small|large`(기본 `small`). 일기·바구니 메모 화면이
사진을 작게(긴 변 480px)·크게(1600px) 보여 줄 때 쓴다. 쓰기는 하나도 하지 않는다.

1. 위와 같은 JWT `getUser`·owner workspace 확인. 비로그인 401, owner 아님 403. 이때 메모·Drive 조회 없음.
2. 입력 검사: `note_id` UUID, `file_id` Drive ID 형식, `size`는 `small|large`만. 아니면 400 `photo_request_invalid`.
3. 메모 조회는 caller JWT client(owner RLS)와 서버의 workspace로만 한다(service_role은 `app_notes`를 읽지 않음).
   ANON 설정이 없으면 503 `photo_unavailable`. 메모가 없거나 다른 workspace면 404 `note_not_found`,
   그 파일이 그 메모의 `attachments`에 없으면 404 `photo_not_found`, 첨부가 사진(JPEG·PNG·WebP·GIF)이 아니면 415
   `photo_not_image`. 여기까지 Drive 호출 없음.
4. Drive 메타데이터 GET(`id,mimeType,ownedByMe,trashed,size,thumbnailLink`): id 일치·내 소유·휴지통 아님·사진 형식이
   아니면 404 `photo_not_found`. Drive 썸네일 링크(`*.googleusercontent.com`만)의 크기를 바꿔 받아 그대로 돌려준다.
   썸네일이 아직 없으면 5 MiB 이하 원본만 `alt=media`로 보낸다. 그 밖에·응답이 사진이 아니면 502 `photo_unavailable`.
5. 성공 응답: 사진 바이트, `Content-Type` 사진 형식, `Cache-Control: private, max-age=3600`, `nosniff`.
   실패 응답: `{action:"photo",ok:false,code}`, `Cache-Control: no-store`. 토큰·Drive 오류 본문·폴더 ID는 넣지 않는다.

영상 첨부(요청 #4187, 배포 대기): `action=photo`는 영상이면 Drive가 만든 첫 장면 썸네일을 준다(아직 없으면 502, 원본을 대신 보내지 않음).
`GET ?action=media&note_id=UUID&file_id=DRIVE_ID`는 같은 확인을 모두 지난 **영상** 첨부의 원본을 흘려보낸다(`private, no-store`). 사진·문서는 415 `media_not_video`.

CORS는 기존과 같고 공개 주소·새 권한은 없다. 이 동작을 모르는 이전 배포(v4)는 GET을 OCR로 보내
400 `OCR_REQUEST_INVALID`로 거절하므로 화면은 "Drive에서 열기" 링크로 대신 보여 준다. 검사: `tests/security/basket-photo.test.mjs`.

## 일기 사진 정리 (JOURNAL-일기사진정리)

`POST ?action=photo-prune` `{action, file_ids:[1~20]}`: 일기에서 뺀 사진의 Drive 원본을 **Drive 휴지통**(30일, `trashed=true`, 영구 삭제 없음)으로 보낸다.
파일마다 (1) 검증된 비공개 "Web2 바구니" 폴더 바로 아래, (2) 내 소유 이미지, (3) 어떤 노트(앱 휴지통 노트 포함)·자료실 문서도 목록에 두지 않음을 모두 만족할 때만 보낸다.
다른 기록이 쓰면 `kept`로 세고 건드리지 않는다. 참조 표를 못 읽으면 503으로 멈추고 아무것도 보내지 않는다. 응답 `{ok, requested, trashed, kept, failed, unknown, results}`.
`POST ?action=photo-orphans` `{action, dry_run:true}`: 읽기 전용. 바구니 폴더의 이미지 중 어떤 기록도 두지 않는 **정리 후보** 목록(1시간 안에 올린 파일 제외, 500개까지)을 돌려준다. 아무것도 쓰지 않는다.
후보를 실제로 휴지통에 보내는 일은 사람이 목록을 확인한 뒤 같은 `photo-prune`에 id를 넘겨 한다(서버가 다시 한 번 참조를 확인).
휴지통 이동 코드는 `_shared/drive-trash.ts` 한 곳을 `note-delete.ts`와 함께 쓴다. 원드라이브 사진은 이 동작과 무관하다.

## 보드 사진 폴더(S71-49 NOTE-보드사진) — 배포 대기

노트 보드에 넣는 사진은 화면이 업로드 양식에 `place=board`를 더해 보낸다(폴더 id는 보내지 않는다). 서버는 `note_id` 행의 `kind`가
`note`이고 `place=board`일 때만, 이 작업공간의 `app_drive_settings.root_folder_id`(맨 위 앱 폴더, 서버 키로 이 작업공간 행만 읽음)를
Drive에서 확인하고(내 것·휴지통 아님·폴더) 그 바로 아래 **보드 사진** 폴더를 `ensurePrivateChildFolder`로 찾거나 만든다(이름 상수
`_shared/brand-folders.mjs` `BOARD_PHOTO_FOLDER_NAME`, 같은 이름 폴더가 있으면 그것). 요청에 든 `folder_id`·`parent` 같은 값은 읽지 않는다.
맨 위 앱 폴더 id가 없거나(아직 자료실을 안 쓴 사람), 없어졌거나, 휴지통·남의 것이거나, '보드 사진'이 공유돼 있거나 공유 상태를 못 읽으면
예전처럼 **노트 첨부**에 올린다(맨 위 앱 폴더를 여기서 만들지 않는다 — `app-folders.mjs` 규칙). `place`가 `board`가 아닌 값이면 400 `place_invalid`.
업데이트·일기 행은 `place=board`여도 지금처럼 바구니 맨 위. 권한은 만들거나 지우지 않는다. 사진 글자 읽기(OCR)는 사진이 '노트 첨부'에 없을 때만
'보드 사진'을 찾기만 해서(만들지 않음) 거기서 읽는다. 이미 올린 보드 사진은 옮기지 않는다. DB·JWT 정책(verify_jwt=false 유지, 코드 인증) 변경 없음.
검사: `tests/security/basket-files-board-photo.test.mjs`, `tests/security/basket-ocr.test.mjs` 'board photo …'.

## 보드에서 올린 파일 폴더(BOARD-파일바로) — 배포 대기

노트 보드에 끌어 놓거나 [파일] › [기기에서 올리기]로 넣는 사진 아닌 파일은 화면이 `place=board_file`을 더해 보낸다(폴더 id는 보내지 않는다).
규칙은 위 보드 사진과 같고 폴더 이름만 **보드에서 올린 파일**(`BOARD_FILES_FOLDER_NAME`)이다: `kind=note` 행일 때만, 맨 위 앱 폴더 바로 아래를
같은 도우미(`appRootChildFolder` → `boardFilesFolder`)로 찾거나 만들고, 못 쓰면(앱 폴더를 모름·없음·휴지통·남의 것, 그 폴더가 공유됨·공유 상태를 못 읽음)
노트 첨부 자리에 올린다. 요청의 폴더 id는 읽지 않는다. 업데이트·일기 행은 바구니 맨 위 그대로. 권한을 만들거나 지우지 않는다. DB·JWT 정책 변경 없음.
검사: `tests/security/basket-files-board-file.test.mjs`.
