# pre-1-slim 전체 화면 시험 결과 — 도우미 11/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 11번
- 맡은 시험 703개 · 돈 것 703개 · 통과 686 · 건너뜀(시험이 스스로) 2 · 실패 15 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 11/16 | 703/703 | 15 |

## 실패 15건

### tests/app-e2e/hwp-lab.spec.mjs:102 › HWPX opens and is saved as HWP (the only save format); other files are refused before the editor sees them; the old lab address leads here (failed, 조각 11)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "sample-수정.hwp"
Received: "download"
```

### tests/app-e2e/journal.spec.mjs:2215 › [주간 정리] 아래 칸: 초안 받기·수정본 업로드 → 수정본 받기·교체만, 묻지 않고 개인본 새 판 1280 (failed, 조각 11)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "주간보고_고친본.hwpx"
Received: "download"
```

### tests/app-e2e/report-save-close.spec.mjs:140 › 못 올린 파일은 아래 한 줄에 [다시 올리기] — 못 올린 파일만 다시 412px (failed, 조각 11)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "11111111-1111-4111-8111-111111111111"
Received: "e65752fa-6c7d-4a25-ae20-f526124cd42d"
```

### tests/app-e2e/screen-open-once.spec.mjs:196 › U1 홈(기억할 것이 늦게 옴) 1280: 화면을 열면 머리 줄 메뉴·고르기 상자 구성이 처음 그린 그대로다(개수·순서·폭) (failed, 조각 11)

```
Error: 처음 보인 모양 뒤 바뀐 모양:
journal-head-name:71 | 이 날 달력 보기:42
journal-head-name:71 | 이 날 달력 보기:42 | data-sheet-row:499 | data-sheet-row:499 | data-journal-forget-end:499

expect(received).toBe(expected) // Object.is equality

Expected: 1
Received: 2
```

### tests/app-e2e/bargaining-cases.spec.mjs:362 › 교섭 현황 표: ⋯ 메뉴 → 이번 반기 표·앞 해 넘기기·표 복사·엑셀 받기 412px (failed, 조각 11)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "교섭 현황 2026 상반기.xlsx"
Received: "download"
```

### tests/app-e2e/fold-org-biz-list-detail.spec.mjs:49 › 폴드 884: 조직 보고 — 왼쪽 목록 | 오른쪽 상세(창 아님), 다른 줄은 같은 칸·사람이 고른 줄은 뒤로 한 칸(NAV-PC뒤로직전), 뒤로 = 직전 줄 → 앞 화면, [전체 표]는 두 칸 폭 (failed, 조각 11)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "POST /rest/v1/rpc/app_list_stamp",
+ ]
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 tasks (pc 1280px) (failed, 조각 11)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1457 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: tasks-pc.png

Call log:
  - Expect "toHaveScreenshot(tasks-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1457 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 telegram (pc 1280px) (failed, 조각 11)

```
Error: expect(page).toHaveScreenshot(expected) failed

  980 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: telegram-pc.png

Call log:
  - Expect "toHaveScreenshot(telegram-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 980 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 forget (phone 412px) (failed, 조각 11)

```
Error: expect(page).toHaveScreenshot(expected) failed

  558 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: forget-phone.png

Call log:
  - Expect "toHaveScreenshot(forget-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 558 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 telegram (phone 412px) (failed, 조각 11)

```
Error: expect(page).toHaveScreenshot(expected) failed

  538 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: telegram-phone.png

Call log:
  - Expect "toHaveScreenshot(telegram-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 538 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/weekly-summary-include.spec.mjs:43 › 1280px: 사업영역 ⋯ [요약표에서 빼기] → 서버 저장·목록 '요약표 뺌' → 사업요약표에서 빠짐(사업 보고 목록은 그대로) → [요약표에 넣기]로 돌아옴 (failed, 조각 11)

```
Error: expect(locator).toHaveCount(expected) failed

Locator:  locator('#meetingsView #bizWeekBox').locator('.biz-sum-table tbody').getByRole('cell').filter({ hasText: /^민자철도 정책 대응$/ })
Expected: 1
Received: 0
Timeout:  5000ms

Call log:
  - Expect "toHaveCount" locator('#meetingsView #bizWeekBox').locator('.biz-sum-table tbody').getByRole('cell').filter({ hasText: /^민자철도 정책 대응$/ }) with timeout 5000ms
  - waiting for locator('#meetingsView #bizWeekBox').locator('.biz-sum-table tbody').getByRole('cell').filter({ hasText: /^민자철도 정책 대응$/ })
    14 × locator resolved to 0 elements
       - unexpected value "0"

```

### tests/app-e2e/save-other-active.spec.mjs:146 › Library committed unknown response followed by positive read adopts metadata and restores the old title (failed, 조각 11)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:148 › Library normal edit preserves P0 raw metadata and closes (failed, 조각 11)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:154 › Meeting new input while saving survives (failed, 조각 11)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:161 › Report committed unknown finalization preserves its confirmed timestamp and new summary after read (failed, 조각 11)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

