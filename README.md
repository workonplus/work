# WORK ON+ (저장소 `work`)

WORK ON+는 **개인 업무 관리 앱**이다. 구글 계정이 있으면 누구나 가입하고, 한 사람에게 작업공간 하나가 주어진다. 작업공간은 본인만 볼 수 있고(서버 권한으로 강제), 다른 사람과는 본인이 켠 공유만 묶인 무리 안에서 보인다. 이 저장소는 **공개 저장소**이고 `main` 루트가 GitHub Pages로 배포된다. 그래서 키·토큰·실제 사람 이름·업무 내용은 어디에도 쓰지 않는다.

> 규칙은 한 곳에만 있다: **[`AGENTS.md`](AGENTS.md)**. 이 README는 길 안내일 뿐이고 규칙을 복사하지 않는다.

## 어디서 시작하나

| 알고 싶은 것 | 볼 곳 |
| --- | --- |
| 이 저장소의 규칙 원문(보안·작업 흐름·DB·Edge 배포·검증·보고 양식) | [`AGENTS.md`](AGENTS.md) (Claude Code는 [`CLAUDE.md`](CLAUDE.md)가 이 파일을 불러옴) |
| 앱 구조(진입 경로·모듈 로딩·화면 전환 소유권) | [`app/ARCHITECTURE.md`](app/ARCHITECTURE.md) |
| 커맨드센터(CC) 운영 규칙(세션 운영·merge·요청 받기·보고·인계) | [`docs/command-center-ops.md`](docs/command-center-ops.md) |
| 지금 진행·대기 상태 | 현황판 이슈 [#3460](https://github.com/workonplus/work/issues/3460) |
| 개발 작업 원장(작업 순서·상태·PR 번호) | [`docs/roadmap.md`](docs/roadmap.md) |
| 디자인 결정 기록 | [`docs/design-decisions.md`](docs/design-decisions.md) |
| 동작·글자 기준표, 재발 방지 점검표 | [`docs/design/standard-interactions.md`](docs/design/standard-interactions.md), [`docs/design/ui-words.md`](docs/design/ui-words.md), [`docs/design/regression-checklist.md`](docs/design/regression-checklist.md) |
| 사용자가 고른 시안 | [`docs/design/approved/`](docs/design/approved/) |
| DB 적용 절차·migration 기록 | [`docs/ops-db-workflow.md`](docs/ops-db-workflow.md), [`docs/migration-history.md`](docs/migration-history.md) |
| Edge Function별 인증 설정 표 | [`docs/web2-env6b-edge-source.md`](docs/web2-env6b-edge-source.md) 5절 |
| 도메인·주소 운영 | [`docs/bokdoong-domain.md`](docs/bokdoong-domain.md) |

## 폴더 지도

| 폴더 | 내용 |
| --- | --- |
| [`app/`](app/) | WORK ON+ 웹 앱 본체(화면·모듈·스타일). 구조는 `app/ARCHITECTURE.md` |
| [`supabase/functions/`](supabase/functions/) | Edge Function(서버 쪽 기능, 폴더 하나가 함수 하나, 공용은 `_shared`) |
| [`supabase/migrations/`](supabase/migrations/) | DB migration 파일(운영 적용은 승인형 workflow로만) |
| [`supabase/tests/`](supabase/tests/), [`supabase/local-verify/`](supabase/local-verify/), [`supabase/ref-data/`](supabase/ref-data/) | DB 시험·로컬 검증·참고 자료 |
| [`android-app/`](android-app/) | 갤럭시·안드로이드 폰 앱(웹 화면을 감싸는 앱) |
| [`basket-pc/`](basket-pc/) | 윈도우 PC용 파일 올리기 도우미 |
| [`cloudflare/`](cloudflare/) | 주소를 나눠 주는 Cloudflare Worker와 설정 |
| [`docs/`](docs/) | 규칙·설계·결정·원장·운영 문서. migration마다 붙는 확인·되돌리기 SQL도 여기 있음 |
| [`tests/`](tests/) | 단위·보안 시험과 브라우저 E2E(`tests/app-e2e/`) |
| [`scripts/`](scripts/) | 빌드(Pages 배포 빌드)·검사·CI 도구 |
| [`.github/workflows/`](.github/workflows/) | CI 검사, 배포(Pages·Edge·Worker), 승인형 DB 적용, 앱 릴리스, 정기 작업 |
| [`share/`](share/), [`about/`](about/), [`blog/`](blog/), [`personal/`](personal/) | 공유 페이지, 소개·약관·개인정보 페이지, 그 밖의 정적 페이지 |

## 일하는 흐름

```
요청(사용자, CC 방 채팅)
   │
   ▼
커맨드센터(CC) ── 현황판·원장에 올리고 작업지시서를 만든다
   │
   ▼
작업 세션 ── 최신 main에서 브랜치 → 고침 → 시험 → PR
   │
   ▼
검증 세션 ── 화면을 직접 눌러 보고 PR 맨 위 '검증 판정' 칸을 채운다
   │
   ▼
CC ── CI·판정 확인 → merge → 배포(Pages·Edge·DB 승인형 workflow) → 반영 확인 → 사용자에게 보고
```

- 사용자는 요구와 문제를 말하고, 로그인·실기기 확인·화면 결정·되돌릴 수 없는 결정만 맡는다.
- CC는 작업 세션을 띄우고, PR을 검토해 merge하고, 배포·DB 적용·릴리스까지 끝낸다. 작업 세션은 merge하지 않는다.
- 자세한 역할·순서는 [`docs/command-center-ops.md`](docs/command-center-ops.md)가 기준이다. 보안 경계(인증·RLS·서버 검사)는 편의를 이유로 낮추지 않는다.

## 운영 주소

공개된 주소만 적는다. 호스트별 응답은 [`docs/bokdoong-domain.md`](docs/bokdoong-domain.md)가 기준이다.

- 앱(복둥닷컴): `https://bokdoong.com/work/app/` (`desk.bokdoong.com`도 같은 앱으로 연결. 옛 주소 `workonplus.com`은 새 주소 안내)
- 블로그: `https://blog.bokdoong.com/`
- 공유 페이지: `https://share.bokdoong.com/work/share/` (이미 보낸 `share.workonplus.com` 링크도 그대로 열림)
- 소개·약관·개인정보: `/work/about/` (구글 로그인 동의 화면에서 연결)

## 처음 작업할 때

1. `AGENTS.md`를 읽는다(특히 3절 보안, 4절 조사와 수정, 9절 검증).
2. 원격 최신 `main`에서 브랜치를 만든다. `main`에 직접 push하지 않는다.
3. 화면을 고치면 `app/ARCHITECTURE.md`와 `docs/design/`의 기준표를 먼저 본다.
4. PR을 올리고 CI가 녹색인지 확인한 뒤 `AGENTS.md` 10절 양식으로 보고한다.
