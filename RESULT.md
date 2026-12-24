# pre-1-slim 전체 화면 시험 결과 — 도우미 15/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 15번
- 맡은 시험 703개 · 돈 것 703개 · 통과 689 · 건너뜀(시험이 스스로) 0 · 실패 14 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 15/16 | 703/703 | 14 |

## 실패 14건

### tests/app-e2e/calendar-toolbar-one-row.spec.mjs:4 › toolbar one row, accessible icons and persistence at 760 (failed, 조각 15)

```
Error: calendarTodayBtn

expect(received).toBeGreaterThanOrEqual(expected)

Expected: >= 44
Received:    43.9219
```

### tests/app-e2e/journal.spec.mjs:1246 › [주간 정리] 한 흐름: 바탕 → 내 칸 줄·[+ 추가](제안 없음) → [주간보고 초안 받기] 받기·개인본 저장(묻지 않음) → 다시 받으면 새 판 1280 (failed, 조각 15)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "주간보고_20261012_가상담당.hwp"
Received: "download"
```

### tests/app-e2e/journal.spec.mjs:1823 › [주간 정리] 한글(.hwp)로 못 바꾸면 .hwpx로 받고 알림 — 초안 받기 390 (failed, 조각 15)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "주간보고_20261012_가상담당.hwpx"
Received: "download"
```

### tests/app-e2e/report-save-close.spec.mjs:88 › 사진 7장 + 자료 1개 [저장]: 창이 바로 닫히고 아래 한 줄이 끝까지, 다시 열면 모두 붙어 있다 412px (failed, 조각 15)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

### tests/app-e2e/note-board-export.spec.mjs:89 › 보드 칸 메뉴 [HTML로 내보내기]: 카드·상자·사진·선 수가 보드와 같고 손잡이·메뉴 단추는 없음, 서버에 새 요청 없음 (1280) (failed, 조각 15)

```
Error: expect(received).toMatch(expected)

Expected pattern: /^사진 보드 \d{4}-\d\d-\d\d\.html$/
Received string:  "download"
```

### tests/app-e2e/update-save-first.spec.mjs:135 › 조직 기록 입력칸: 못 올린 파일은 [다시 올리기]로 못 올린 것만, 같은 업데이트로 (412) (failed, 조각 15)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 3
+ Received  + 3

  Array [
    Array [
-     "up-1",
+     "778a09bd-58d8-4cd0-80ab-0bb858361ab2",
      "먼저 자료.pdf",
    ],
    Array [
-     "up-1",
+     "778a09bd-58d8-4cd0-80ab-0bb858361ab2",
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 calls (pc 1280px) (failed, 조각 15)

```
Error: expect(page).toHaveScreenshot(expected) failed

  498 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: calls-pc.png

Call log:
  - Expect "toHaveScreenshot(calls-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 498 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 tasks (phone 412px) (failed, 조각 15)

```
Error: expect(page).toHaveScreenshot(expected) failed

  912 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: tasks-phone.png

Call log:
  - Expect "toHaveScreenshot(tasks-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 912 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 diary (phone 412px) (failed, 조각 15)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1457 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: diary-phone.png

Call log:
  - Expect "toHaveScreenshot(diary-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1457 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/save-other-active.spec.mjs:119 › Affiliation confirmed defaults survive direct completion nonempty (failed, 조각 15)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:140 › Library runtime same-owner refresh preserves pending raw input (failed, 조각 15)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:159 › Affiliation empty set is valid without POST (failed, 조각 15)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:163 › Report zero-row finalization preserves draft (failed, 조각 15)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:151 › Library A late response cannot close B (failed, 조각 15)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

