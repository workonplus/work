# AGREEMENT ④ L1: 요청 전 허용 목록에 합의서 모음 읽기 도구 3개 더하기 (SQL Editor 전용)

📱 폰 경로 C — 승인형 DB workflow로는 돌릴 수 없다(이유는 `mcp-claude-tg-guard.summary.md` "왜 승인형 DB workflow가 아닌가"와 같음: 요청 전 함수는 anon 실행권이 있어야 하고 workflow 확장 규칙은 그것을 거절한다).

## 일상어 3줄
- 무엇이 바뀌나: 본인의 AI 연결(위임 열쇠)이 부를 수 있는 서버 도구 목록에 '합의서 문서 목록'·'조항 찾기'·'조항 전문' 셋을 더합니다. 조항 표를 직접 읽거나 조항을 쓰는 길은 여전히 막혀 있고, 교섭 건 기능(서버 허용 표 'bargaining')을 켠 작업공간에서만 서버 함수가 답합니다.
- 잘못되면: 요청 전 함수가 오류를 내면 Web2·읽생기의 서버 요청 전체가 멈춥니다. 적용 직후 두 화면을 한 번씩 엽니다.
- 되돌리는 법: 짝 `mcp-claude-agreement-guard.rollback.sql`(목록을 앞 판 26개로)을 SQL Editor 새 창에서 실행합니다. 화면이 멈춘 급한 때는 `mcp-claude-read-guard.rollback.sql` 1단계(요청 전 설정 해제)를 먼저 실행합니다.

## 짝 파일 (모두 `docs/ops/`)
| 파일 | 하는 일 |
| --- | --- |
| `mcp-claude-agreement-guard.precheck.sql` | 사전 확인(SELECT만). 모든 `ok_*`가 true여야 진행 |
| `mcp-claude-agreement-guard.apply.sql` | 적용(`begin;`…`commit;`). 앞 판(26개 — 저장한 글 읽기까지) 모양이 아니면 스스로 멈춤 |
| `mcp-claude-agreement-guard.postcheck.sql` | 사후 확인(SELECT만). 모든 `ok_*`가 true면 끝 |
| `mcp-claude-agreement-guard.rollback.sql` | 되돌리기(앞 판 26개 목록) |

## 순서 (CC)
1. 문지기 차례 셋 `20261226000000_tg_bot_db` → `20261227050000_mcp_reading_read`(+ 그 L1 `mcp-claude-reading-guard`, 목록 26개) → `20261227070000_slim_users_write_gate`와 `20261226170000_agreement_clauses`가 모두 적용돼 있어야 한다. 하나라도 빠지면 2단계 사전 확인이 멈춘다.
2. `20261226180000_agreement_mcp_read`를 승인형 DB workflow로 dry-run → apply → 사후 확인.
3. SQL Editor 새 창(+)에서 precheck → 모든 `ok_*` true. `ok_old_list`가 false면 운영의 요청 전 함수가 26개 판이 아니다(저장한 글 L1이 아직이거나 다른 작업이 먼저 넓혔다) — 멈추고 그 판 기준으로 이 파일들을 다시 만든다.
4. apply 붙여 넣기 → 첫 줄 `begin;`·마지막 줄 `commit;`·대상 프로젝트 확인 → 실행 → Success.
5. postcheck → 모든 `ok_*` true. Web2·읽생기 첫 화면을 한 번씩 연다.
6. Edge `mcp-read`를 merge한 커밋으로 배포(verify_jwt keep, 되돌리기 ref = 배포 전 운영 SHA).
7. AI 연결에서 합의서 문서 목록 한 번 → 결과 또는 빈 목록이면 끝. `NOT_ALLOWED`면 4단계가 적용되지 않은 것.

`supabase_migrations.schema_migrations` 기록은 넣지 않는다(앞 판 `mcp-claude-*-guard`들과 같은 운영 설정 파일).

## 권한·보안
- 넓히는 것은 RPC 이름 3개뿐. 세 함수는 INVOKER이고 입력 검사 뒤 첫 줄에서 위임 열쇠 문지기(`private.app_mcp_gate`)를 부르며, 문지기가 `bargaining` 기능을 확인한다. 표 읽기에는 owner RLS + `bargaining` restrictive 정책이 그대로 걸린다.
- 조항 표·갈아 끼우기 함수·도우미 함수는 목록에 없다(시험으로 지킴). 허용 표 행은 더하지 않는다. 쓰기 도구는 없다.
