# MCP 저장한 글 읽기 L1: 요청 전 허용 목록에 저장한 글 읽기 도구 2개 더하기 (SQL Editor 전용)

📱 폰 경로 C — 승인형 DB workflow로는 돌릴 수 없다(이유는 `mcp-claude-tg-guard.summary.md` "왜 승인형 DB workflow가 아닌가"와 같음: 요청 전 함수는 anon 실행권이 있어야 하고 workflow 확장 규칙은 그것을 거절한다).

## 일상어 3줄
- 무엇이 바뀌나: Claude 연결(위임 열쇠)이 부를 수 있는 서버 도구 목록에 '저장한 글 목록'·'저장한 글 한 건' 둘을 더합니다. 저장한 글·밑줄·메모 표를 직접 읽는 길은 여전히 막혀 있고, 설정의 '저장한 글' 영역이 켜져 있을 때만 서버 함수가 답합니다.
- 잘못되면: 요청 전 함수가 오류를 내면 Web2·읽생기의 서버 요청 전체가 멈춥니다. 적용 직후 두 화면을 한 번씩 엽니다.
- 되돌리는 법: 짝 `mcp-claude-reading-guard.rollback.sql`(목록을 앞 판 24개로)을 SQL Editor 새 창에서 실행합니다. 화면이 멈춘 급한 때는 `mcp-claude-read-guard.rollback.sql` 1단계(요청 전 설정 해제)를 먼저 실행합니다.

## 지금 목록(앞 판)
- 앞 판은 교섭 건 판 `mcp-claude-bargain-guard`의 24개다. 2026-12-25 main 기준으로 그 뒤에 들어온 guard 파일은 없다(봇 DB는 요청 전 목록을 바꾸지 않았다). 정적 시험이 `docs/ops/`의 다른 guard 가운데 가장 긴 목록이 24개인지 본다.
- 운영 목록이 24개 판과 한 글자라도 다르면 precheck `ok_old_list`가 false이고 apply가 스스로 멈춘다 — 그때는 운영 원문을 기준으로 이 파일을 다시 맞춘다(사전 조건을 고쳐 넘기지 않는다).

## 짝 파일 (모두 `docs/ops/`)
| 파일 | 하는 일 |
| --- | --- |
| `mcp-claude-reading-guard.precheck.sql` | 사전 확인(SELECT만). 모든 `ok_*`가 true여야 진행 |
| `mcp-claude-reading-guard.apply.sql` | 적용(`begin;`…`commit;`). 앞 판 모양이 아니면 스스로 멈춤 |
| `mcp-claude-reading-guard.postcheck.sql` | 사후 확인(SELECT만). 모든 `ok_*`가 true면 끝 |
| `mcp-claude-reading-guard.rollback.sql` | 되돌리기(앞 판 24개 목록) |

## 순서 (CC)
1. `20261228100000_mcp_reading_read`를 승인형 DB workflow로 dry-run → apply → 사후 확인.
2. SQL Editor 새 창(+)에서 precheck → 모든 `ok_*` true.
3. apply 붙여 넣기 → 첫 줄 `begin;`·마지막 줄 `commit;`·대상 프로젝트 확인 → 실행 → Success.
4. postcheck → 모든 `ok_*` true. Web2·읽생기 첫 화면을 한 번씩 연다.
5. Edge `mcp-read`를 merge한 커밋으로 배포(verify_jwt keep, 되돌리기 ref = 배포 전 운영 SHA).
6. Claude 연결에서 저장한 글 목록 한 번 → 결과 또는 빈 목록이면 끝. `NOT_ALLOWED`면 3단계가 적용되지 않은 것.

`supabase_migrations.schema_migrations` 기록은 넣지 않는다(앞 판 `mcp-claude-*-guard`들과 같은 운영 설정 파일).

## 권한·보안
- 넓히는 것은 RPC 이름 2개(`app_mcp_reading_list`·`app_mcp_reading_get`)뿐. 두 함수는 INVOKER이고 첫 줄에서 위임 열쇠 문지기(`private.app_mcp_gate`)를 부르며, 문지기가 영역 스위치(`area_reading`)를 확인한다. 표 읽기에는 주인 RLS와 휴지통 숨김 정책이 그대로 걸린다.
- 저장한 글·밑줄·메모 표는 목록에 없다(시험으로 지킴). 허용 표 행은 더하지 않는다.
- 함수의 INVOKER·`search_path=''`·실행권(anon·authenticated·service_role)은 그대로(postcheck가 확인).
