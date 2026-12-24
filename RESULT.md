# pre-1-slim 전체 화면 시험 결과 — 도우미 10/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 10번
- 맡은 시험 703개 · 돈 것 560개 · 통과 552 · 건너뜀(시험이 스스로) 1 · 실패 7 · 못 돈 것 143
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 10/16 | 560/703 | 7 |

## 실패 7건

### tests/app-e2e/report-library-pick.spec.mjs:64 › 새 사업 보고: 자료 + 는 두 갈래, 자료실에서 고른 자료는 칩으로 있다가 저장하면 붙고 다시 올리지 않는다 412px (failed, 조각 10)

```
Error: expect(received).toMatchObject(expected)

- Expected  - 1
+ Received  + 1

  Object {
-   "meeting_id": "meeting-1",
+   "meeting_id": "dbaa5093-966c-4928-9815-5a1bf1c83721",
  }
```

### tests/app-e2e/habit-view-match.spec.mjs:62 › 1280 light: 습관 카드 목록·세부 6개·설정 6개가 확정 시안과 요소마다 같다(글자 크기·굵기·줄 높이·색·바탕·줄 수·폭·자리) (failed, 조각 10)

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8123/docs/design/approved/habit-view.html
Call log:
  - navigating to "http://127.0.0.1:8123/docs/design/approved/habit-view.html", waiting until "load"

```

### tests/app-e2e/standard-interactions.spec.mjs:2388 › Q3 조직 관리 1280: '조직 관리에서 찾기' 칸은 누르고 쳐도 같은 자리·같은 크기 (failed, 조각 10)

```
Error: 누른 뒤 x

expect(received).toBeLessThanOrEqual(expected)

Expected: <= 1
Received:    49
```

### tests/app-e2e/organization-pc-split.spec.mjs:55 › PC 1280: list 1/3 on the left, the first organization on the right without a dialog; another row switches the pane (failed, 조각 10)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "POST /rest/v1/rpc/app_list_stamp",
+ ]
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 calendar (pc 1280px) (failed, 조각 10)

```
Error: expect(page).toHaveScreenshot(expected) failed

  900 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: calendar-pc.png

Call log:
  - Expect "toHaveScreenshot(calendar-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 900 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 menu-edit (pc 1280px) (failed, 조각 10)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1996 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: menu-edit-pc.png

Call log:
  - Expect "toHaveScreenshot(menu-edit-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1996 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 menu-edit (phone 412px) (failed, 조각 10)

```
Error: expect(page).toHaveScreenshot(expected) failed

  2110 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: menu-edit-phone.png

Call log:
  - Expect "toHaveScreenshot(menu-edit-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 2110 pixels (ratio 0.01 of all image pixels) are different.
```

