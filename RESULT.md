# pre-1-slim 전체 화면 시험 결과 — 도우미 16/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 16번
- 맡은 시험 704개 · 돈 것 704개 · 통과 687 · 건너뜀(시험이 스스로) 5 · 실패 12 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 16/16 | 704/704 | 12 |

## 실패 12건

### tests/app-e2e/photos-sort-share.spec.mjs:103 › 사진 정렬: 기준 6가지마다 서버 순서·날짜 머리줄은 찍은 날만·서버 저장·새로고침 뒤 같은 기준·달력엔 없음 412 (failed, 조각 16)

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

### tests/app-e2e/fold-org-biz-list-detail.spec.mjs:49 › 폴드 750: 조직 보고 — 왼쪽 목록 | 오른쪽 상세(창 아님), 다른 줄은 같은 칸·사람이 고른 줄은 뒤로 한 칸(NAV-PC뒤로직전), 뒤로 = 직전 줄 → 앞 화면, [전체 표]는 두 칸 폭 (failed, 조각 16)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 1
+ Received  + 3

- Array []
+ Array [
+   "POST /rest/v1/rpc/app_list_stamp",
+ ]
```

### tests/app-e2e/habit-view-match.spec.mjs:62 › 884 dark: 습관 카드 목록·세부 6개·설정 6개가 확정 시안과 요소마다 같다(글자 크기·굵기·줄 높이·색·바탕·줄 수·폭·자리) (failed, 조각 16)

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8123/docs/design/approved/habit-view.html
Call log:
  - navigating to "http://127.0.0.1:8123/docs/design/approved/habit-view.html", waiting until "load"

```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 home (phone 412px) (failed, 조각 16)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1897 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: home-phone.png

Call log:
  - Expect "toHaveScreenshot(home-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1897 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 photos (phone 412px) (failed, 조각 16)

```
Error: expect(page).toHaveScreenshot(expected) failed

  609 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: photos-phone.png

Call log:
  - Expect "toHaveScreenshot(photos-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 609 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 settings (phone 412px) (failed, 조각 16)

```
Error: expect(page).toHaveScreenshot(expected) failed

  311 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: settings-phone.png

Call log:
  - Expect "toHaveScreenshot(settings-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 311 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/home-quick.spec.mjs:6 › organization detail retains the existing shared inbox save payload and failure draft (failed, 조각 16)

```
Error: expect(received).toEqual(expected) // deep equality

- Expected  - 0
+ Received  + 1

  Object {
    "created_by": "home-test",
+   "id": "f31e8f43-2e77-4344-94e6-034367164d5a",
    "organization_id": "o",
    "raw_text": "첫 줄
  둘째 줄",
  }
```

### tests/app-e2e/save-other-active.spec.mjs:84 › Library confirmed rename saves retained original title on reopen after success (failed, 조각 16)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:102 › Report first finalization timestamp survives reopen after success (failed, 조각 16)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:119 › Affiliation confirmed defaults survive check completion nonempty (failed, 조각 16)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:157 › Organization absent optional profile needs no mutation (failed, 조각 16)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:135 › Affiliation late timestamp for A cannot change B choices or later B defaults (failed, 조각 16)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

