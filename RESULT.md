# pre-1-slim 전체 화면 시험 결과 — 도우미 9/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 9번
- 맡은 시험 703개 · 돈 것 703개 · 통과 689 · 건너뜀(시험이 스스로) 1 · 실패 13 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 9/16 | 703/703 | 13 |

## 실패 13건

### tests/app-e2e/calendar-toolbar-one-row.spec.mjs:4 › toolbar one row, accessible icons and persistence at 686 (failed, 조각 9)

```
Error: calendarTodayBtn

expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 44
Received:    43.9219
```

### tests/app-e2e/journal.spec.mjs:1823 › [주간 정리] 한글(.hwp)로 못 바꾸면 .hwpx로 받고 알림 — 초안 받기 1280 (failed, 조각 9)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "주간보고_20261012_가상담당.hwpx"
Received: "download"
```

### tests/app-e2e/notice-lines.spec.mjs:92 › Google needs reconnect: link line first, '1/2' moves to the next line (390px) (failed, 조각 9)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 2
Received: 1
```

### tests/app-e2e/fold-org-biz-list-detail.spec.mjs:49 › 폴드 690: 조직 보고 — 왼쪽 목록 | 오른쪽 상세(창 아님), 다른 줄은 같은 칸·사람이 고른 줄은 뒤로 한 칸(NAV-PC뒤로직전), 뒤로 = 직전 줄 → 앞 화면, [전체 표]는 두 칸 폭 (failed, 조각 9)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "POST /rest/v1/rpc/app_list_stamp",
+ ]
```

### tests/app-e2e/report-save-close.spec.mjs:235 › 못 올린 사진은 아래 한 줄 하나로만 알리고(상세 줄에 실패 줄 없음), [다시 올리기]로 다시 올려도 알림·파일 줄이 겹치지 않는다 412px (failed, 조각 9)

```
Error: expect(locator).toBeVisible() failed

Locator: locator('#meetingList [data-mrd-meeting="11111111-1111-4111-8111-111111111111"]').or(locator('#meetingList :is([data-meeting-kind],[data-meeting-round])')).first()
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('#meetingList [data-mrd-meeting="11111111-1111-4111-8111-111111111111"]').or(locator('#meetingList :is([data-meeting-kind],[data-meeting-round])')).first() with timeout 5000ms
  - waiting for locator('#meetingList [data-mrd-meeting="11111111-1111-4111-8111-111111111111"]').or(locator('#meetingList :is([data-meeting-kind],[data-meeting-round])')).first()

```

### tests/app-e2e/habit-view-match.spec.mjs:62 › 412 dark: 습관 카드 목록·세부 6개·설정 6개가 확정 시안과 요소마다 같다(글자 크기·굵기·줄 높이·색·바탕·줄 수·폭·자리) (failed, 조각 9)

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8123/docs/design/approved/habit-view.html
Call log:
  - navigating to "http://127.0.0.1:8123/docs/design/approved/habit-view.html", waiting until "load"

```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 team (pc 1280px) (failed, 조각 9)

```
Error: expect(page).toHaveScreenshot(expected) failed

  3269 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: team-pc.png

Call log:
  - Expect "toHaveScreenshot(team-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 3269 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 calendar (phone 412px) (failed, 조각 9)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1646 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: calendar-phone.png

Call log:
  - Expect "toHaveScreenshot(calendar-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1646 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/save-other-active.spec.mjs:93 › Meeting confirmed rename saves retained original name on reopen after success (failed, 조각 9)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:153 › Meeting pending A cannot leave B with an old saving label (failed, 조각 9)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:119 › Affiliation confirmed defaults survive direct completion empty (failed, 조각 9)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:153 › Meeting pending A cannot leave B with an old saving label (failed, 조각 9)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:156 › Organization A cannot write profile B after switching (failed, 조각 9)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

