# 옷장 관리법 — 확정 내용 (요청 #4185)

- 결정일 2026-12-25(사용자가 가상 사이트를 눌러 본 뒤 고름). 설계 `docs/design/wardrobe-care.md`, 가상 사이트 `docs/design/prototypes/wardrobe-care/index.html`(다른 안도 그대로 남아 있음). 가짜 옷만 쓴다.

| 번호 | 고른 안 | 뜻 |
| --- | --- | --- |
| ① 관리법 모양 | **한 줄** | 옷 한 벌 [더 적기] 안의 지금 '관리법' 글 칸 그대로. 기호 여섯 칸·빨래 묶음은 만들지 않는다 |
| ② 채우는 길 | **Claude 대화** | 택 사진을 Claude 대화에 올리면 Claude가 읽어 관리법·재질·브랜드·사이즈 칸을 채운다. 앱에 택 사진 단추·카메라 아이콘을 만들지 않는다 |
| ③ 세탁한 날 | **안 남김** | 단추·칸·표 없음 |

## 지킬 것

- 긴 관리법(200자)도 폰 412·360·344와 PC 1280에서 잘리지 않고 다 보인다(칸이 글만큼 늘어남).
- 이미 적힌 칸은 사용자가 바꾸라고 한 것만 바꾼다. 비슷한 옷이 여럿이면 Claude가 어느 옷인지 묻는다.
- 시험: `tests/app-e2e/life-wardrobe-care.spec.mjs`, `tests/auth-handoff/cloth-care-mcp-db.test.mjs`, `tests/security/mcp-cloth-care.test.mjs`.
