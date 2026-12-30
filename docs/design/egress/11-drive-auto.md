📱 폰 가능 (재기 → 짧은 설계 → 코드·SQL 파일·시험. DB 적용과 Edge 배포는 CC — 작업 세션은 하지 않는다)

# [나가는 데이터 11] 자료실 드라이브 자동 등록: 부를 때마다 전부 읽지 않기 (요청 #4954)

> 지시서 초안. CC가 채울 것: 요청 원문, 시작 가지, migration 번호.
> 설계: `egress-plan.md` 3절 A. 기준 커밋 `77a157618`. **앞 PR: 07**(같은 영역 '자료실 서버', 같은 방식 S3).
> 순위표에는 없던 길이다. 양을 모르므로 **1단계(재기)를 먼저 하고 CC에 보고한 뒤** 2단계로 간다.

## 요청(일상어 요약)

자료실을 열거나 창으로 돌아올 때마다, 드라이브에 새로 넣은 파일이 있는지 보려고 서버가 자료·폴더·노트 첨부를 전부 읽는다. 드라이브에서 본 파일 가운데 아직 모르는 것만 묻게 한다. 등록되는 결과는 그대로다.

## 원인 (코드로 확인)

- `supabase/functions/library-files/drive-auto.mjs:512-518` `register`가 부를 때마다 읽는 것
  - 자료 **전부**(`id,file_id,file_size,mime_type,previous_files`, 서비스 역할 — 휴지통 자료 포함)
  - 자료실 폴더 전부(본인 토큰)
  - 할 일 첨부 전부(`drive_file_id`)
  - **첨부가 있는 노트 전부**(`id,attachments`, 서비스 역할 — 휴지통 노트 포함)
  - 연결 줄 전부(`document_id,folder_id,moved_at`)
- 부르는 때(`app/library-upload.js:2386-2399`): 자료실을 열 때, 화면이 다시 보일 때, 창에 초점이 올 때, 폴더를 열 때. 같은 로그인에서 3분 간격(`app/library-drive-auto.mjs:13`), 남았으면 8번까지 이어 부름(`:16`).
- 쓰는 뜻: 드라이브 자료실 나무에서 본 파일이 ① 이미 자료인지(지금 파일 또는 옛 파일 기록) ② 할 일·노트 첨부로 쓰이는지 ③ 등록된 자료가 드라이브에서 다른 폴더로 옮겨졌는지.

## 1단계: 잰다 (코드 변경 없음, PR 없음 — 보고만)

- 가짜 DB(자료 1,000·노트 2,000 중 첨부 있는 것 500·연결 줄 1,000·폴더 40)에서 한 번 부름이 DB에서 받는 줄 수·바이트를 시험 도구로 잰다(`tests/security/library-files-drive-auto.test.mjs`의 가짜 DB에 세기를 더해).
- 화면 시험 도구로 자료실을 열고 → 다른 창에 다녀오고 → 폴더 셋을 여는 길에서 부르는 횟수를 센다.
- 보고: 한 번의 바이트 × 하루 어림 횟수. **하루 3MB 아래로 보이면 여기서 멈춘다.**

## 2단계: 고친다 (1단계 보고 뒤 CC가 정함)

방식은 07과 같다 — 드라이브에서 읽은 것을 DB 함수에 보내고, 필요한 줄만 돌려받는다. 따로 기억해 두는 상태는 없다.

1. DB 함수(이름은 제안, 함수만)
   - `app_library_auto_known(p_workspace uuid, p_file_ids text[]) returns text[]` — **service_role만 실행**. `p_file_ids` 가운데 이미 아는 것: 자료의 `file_id`이거나, 자료의 옛 파일 기록(`previous_files`)에 있거나, 노트 첨부(`attachments`의 `drive_file_id`, 휴지통 노트 포함)에 있는 것. 그 작업공간 줄만.
   - 등록된 자료의 자리 견주기(③)는 07의 `app_library_mirror_todo`와 같은 판정이면 그것을 쓰고(본인 토큰), 다르면 차이를 PR 본문에 적고 따로 만든다.
   - 할 일 첨부는 본인 토큰으로 `drive_file_id=in.(…)` 100개씩(표가 작으면 지금 읽기를 둔다 — 줄 수를 보고 정한다).
   - `stable`, `security invoker`, `set search_path = ''`, PUBLIC·anon 회수. 짝 파일 5개.
2. `drive-auto.mjs` `register`: 드라이브 나무를 먼저 읽고, 본 파일 id를 위 함수에 보낸다(2,000개씩). 함수가 없으면 지금 길.
3. 자료실 폴더 읽기·잠금(`withMirrorLock`)·등록 규칙(`classify`·제목 짓기·받는 폴더)은 그대로.

## 하지 않을 것

- 등록 규칙·부르는 때·간격 바꾸기(간격은 이미 3분).
- 서비스 역할에 표 권한 더하기(자료실 폴더·연결 줄은 지금처럼 본인 토큰).
- 드라이브의 '바뀐 것 주소'를 저장해 두기(새 상태가 생긴다 — 필요하면 따로 결정).

## 겹치는 파일·PR

- `supabase/functions/library-files/drive-auto.mjs`: 열린 PR 없음. `_shared/library-mirror.mjs`(07)의 함수는 고치지 않는다.

## 완료 기준(2단계)

- `tests/library-drive-auto.test.mjs`·`tests/security/library-files-drive-auto.test.mjs`: 기존 판 전부를 옛 길·새 길 둘 다로 돌려 등록·따라 옮기기 결과가 같다.
- DB 시험(진짜 PostgreSQL): 지금 파일·옛 파일 기록·노트 첨부·휴지통 자료·휴지통 노트가 '아는 것'으로 나온다. 남의 작업공간 것은 모른다. anon·authenticated 실행 거절.
- 바이트 시험: 새 파일 0개일 때 한 번 부름의 DB 읽기 — 폴더 줄 + 1KB 아래.

## 배포·되돌리기 (CC)

- DB 먼저 → Edge `library-files`(`verify_jwt` 그대로). 되돌리기: Edge 앞 SHA → rollback SQL.

## 크기

보통(2단계).

> 2026-12-30(이슈 #5477): '드라이브의 바뀐 것 주소를 저장해 두기'는 그 뒤 따로 결정해 넣었다 — `docs/design/library-drive-two-way.md` 4절. 이 문서의 새 길은 하루 한 번 훑기에 그대로 쓴다.
