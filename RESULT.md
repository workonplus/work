# pre-1-slim 전체 화면 시험 결과 — 도우미 12/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 12번
- 맡은 시험 704개 · 돈 것 704개 · 통과 688 · 건너뜀(시험이 스스로) 3 · 실패 13 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 12/16 | 704/704 | 13 |

## 실패 13건

### tests/app-e2e/files-manager-finish-2.spec.mjs:94 › PC 1440: 여러 개 선택한 뒤 ⋯(우클릭) [여러 개 받기] = 파일만 zip 하나(같은 이름은 번호) (failed, 조각 12)

```
Error: expect(received).toMatch(expected)

Expected pattern: /^가짜 문서함 \d\d-\d\d\.zip$/
Received string:  "download"
```

### tests/app-e2e/hwp-menu.spec.mjs:149 › leaving with unsaved edits asks first; a downloaded file leaves without asking (failed, 조각 12)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: "sample-수정.hwp"
Received: "download"
```

### tests/app-e2e/journal.spec.mjs:5351 › [업무일지] 연 화면 유지: 탭을 갔다 오면 기다림 표시 없이 그대로, 새 자료는 뒤에서 바뀐다 390 (failed, 조각 12)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: 0
Received: 1
```

### tests/app-e2e/report-library-pick.spec.mjs:64 › 새 사업 보고: 자료 + 는 두 갈래, 자료실에서 고른 자료는 칩으로 있다가 저장하면 붙고 다시 올리지 않는다 1280px (failed, 조각 12)

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "meeting_id": "meeting-1",
+   "meeting_id": "35ef900b-678c-4066-ba84-d63db8d452f9",
  }
```

### tests/app-e2e/report-save-close.spec.mjs:211 › 차례를 기다리는 파일의 ✕: 그 파일만 보내지 않고 나머지는 끝까지 412px (failed, 조각 12)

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

### tests/app-e2e/egress-budget.spec.mjs:16 › 바이트 예산: 네 화면 첫 바퀴와 둘째 바퀴에 받는 양이 상한을 넘지 않는다 (failed, 조각 12)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "첫 바퀴 app_meetings: 864967 > 490000",
+ ]
```

### tests/app-e2e/update-save-first.spec.mjs:105 › 조직 기록 입력칸 [저장]: 글이 기록으로 이어지면 입력칸이 바로 비고, 사진은 다른 화면으로 가도 끝까지 올라가 조직 자료로 들어간다 1280 (failed, 조각 12)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 1

@@ -1,8 +1,8 @@
  Array [
    Array [
-     "up-1",
+     "6efcf6b5-172b-4ae4-a808-8133c87af439",
      Array [
        Object {
          "kind": "organization",
          "origin": "record_input",
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 profile (pc 1280px) (failed, 조각 12)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1052 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: profile-pc.png

Call log:
  - Expect "toHaveScreenshot(profile-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1052 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 areas (phone 412px) (failed, 조각 12)

```
Error: expect(page).toHaveScreenshot(expected) failed

  522 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: areas-phone.png

Call log:
  - Expect "toHaveScreenshot(areas-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 522 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/save-other-active.spec.mjs:145 › Report same-ID pending reopen and Escape preserve the new editor lease (failed, 조각 12)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:156 › Organization A cannot write profile B after switching (failed, 조각 12)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:161 › Report committed unknown finalization preserves its confirmed timestamp and new summary after read (failed, 조각 12)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:148 › Library normal edit preserves P0 raw metadata and closes (failed, 조각 12)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

