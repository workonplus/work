# production DB 적용 (AGENTS.md 7절 상세)

`AGENTS.md` 7절의 상세다. 문장은 `AGENTS.md`에서 그대로 옮겼고 효력은 같다(규칙 원문의 일부). 해당 일을 할 때 읽는다.

- 순서: 로컬 세션 read-only 사전 확인(snapshot 대조) → 사용자가 SQL Editor에서 직접 실행 → 로컬 세션 read-only 사후 검증.
- 사용자 승인형 DB workflow: 커맨드센터가 main에서 apply를 시작 → (environment 승인이 걸려 있으면 승인 한 번) → 사전 확인·snapshot·시험 적용(취소)·백업·적용·사후 확인, 하나라도 실패하면 멈춤(rollback 자동 실행 없음, 사용자 결정). AI는 승인 안 함. SQL Editor 경로·폰 경로 C·영구 금지 유지. 엄격 규칙 밖의 정책·권한·트리거·함수는 확장 규칙(짝 파일 5개 필수, anon·PUBLIC 권한·RLS 끄기·DEFINER+anon/PUBLIC 실행·권한을 넓히는 정책 교체 등 거절. 같은 이름·같은 표로 다시 만들며 권한을 높이지 않는 정책 교체는 운영 정의와 비교해 받음)으로만 받는다(`docs/ops-db-workflow.md` "승인 한 번 흐름"). cron 예약 등록은 위 조건으로 받음(2026-11-25 사용자 결정: 고정 글자 이름, 같은 이름은 unschedule 뒤 다시 등록만, 예약 명령 안에도 권한·역할·RLS·정책·외부 주소 호출 금지 그대로, `docs/ops-db-workflow.md` "cron 예약 등록"). rollback 모드 규칙은 그대로다.
- SQL Editor 적용은 항상 새 쿼리 창(+)에서 시작한다. 붙여 넣은 뒤 첫 줄·마지막 줄(`commit;`)·대상 프로젝트 ID를 확인하고 실행한다.
- AI가 apply_migration 등 쓰기 도구로 production DB를 직접 변경하지 않는다.
- **`supabase db push`·`migration repair`는 영구 금지.** production DB를 읽생기 저장소와 공유한다(`docs/migration-history.md`).
- migration마다 rollback SQL과 snapshot을 함께 두고, 적용 SQL은 main 파일 원문으로 제시한다(화면 출력 잘림 주의).
- 적용 SQL은 `commit;` 직전에 `supabase_migrations.schema_migrations` 기록 1행 insert를 포함한다. version·name은 저장소 파일 이름과 같게 한다.
- DB 변경을 요청할 때 사용자에게 일상어 3줄을 먼저 제시한다: 무엇이 바뀌나 / 잘못되면 어떤 일이 생기나 / 되돌리는 방법.
- 사용자에게 확인받을 3가지: 커맨드센터 실행 승인, SQL 끝이 `commit;`인지, 실행 결과 Success.
