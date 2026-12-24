# pre-1-slim 전체 화면 시험 결과 — 도우미 13/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 13번
- 맡은 시험 703개 · 돈 것 408개 · 통과 407 · 건너뜀(시험이 스스로) 0 · 실패 1 · 못 돈 것 295
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 13/16 | 408/703 | 1 |

## 실패 1건

### tests/app-e2e/photos-sort-share.spec.mjs:103 › 사진 정렬: 기준 6가지마다 서버 순서·날짜 머리줄은 찍은 날만·서버 저장·새로고침 뒤 같은 기준·달력엔 없음 1440 (failed, 조각 13)

```
Error: expect(locator).toHaveAttribute(expected) failed

Locator:  locator('[data-sf-tools="photos"] [data-photos-sort]')
Expected: "순서: 크기 큰 것 먼저"
Received: "순서: 찍은 날 최근 먼저"
Timeout:  5000ms

Call log:
  - Expect "toHaveAttribute" locator('[data-sf-tools="photos"] [data-photos-sort]') with timeout 5000ms
  - waiting for locator('[data-sf-tools="photos"] [data-photos-sort]')
    14 × locator resolved to <button type="button" data-photos-sort="" aria-haspopup="true" aria-expanded="false" title="순서: 찍은 날 최근 먼저" data-sort="taken_desc" aria-label="순서: 찍은 날 최근 먼저" class="photos-head-ic photos-sort">…</button>
       - unexpected value "순서: 찍은 날 최근 먼저"

```

