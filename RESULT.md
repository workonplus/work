# pre-1-slim 전체 화면 시험 결과 — 도우미 13/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 13번
- 맡은 시험 703개 · 돈 것 703개 · 통과 693 · 건너뜀(시험이 스스로) 1 · 실패 9 · 못 돈 것 0
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 13/16 | 703/703 | 9 |

## 실패 9건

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

### tests/app-e2e/calendar-list-view.spec.mjs:62 › chosen view survives reload; PC defaults to week (failed, 조각 13)

```
Error: expect(locator).toBeVisible() failed

Locator:  locator('#calendarList')
Expected: visible
Received: hidden
Timeout:  5000ms

Call log:
  - Expect "toBeVisible" locator('#calendarList') with timeout 5000ms
  - waiting for locator('#calendarList')
    14 × locator resolved to <div class="hidden" id="calendarList" aria-label="목록 일정"></div>
       - unexpected value "hidden"

```

### tests/app-e2e/ui-polish-1.spec.mjs:164 › 빠른 추가 [업데이트] 쓰기 창(ED③ 새 편집기): 빈 창에서 저장 아이콘을 누르면 정리함 새 업데이트 하나(글자 + 서식, 기존 저장 경로) 1280 (failed, 조각 13)

```
Error: expect(locator).toBeVisible() failed

Locator: locator('[data-basket-row="10000000-0000-4000-8000-000000000099"]')
Expected: visible
Timeout: 5000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" locator('[data-basket-row="10000000-0000-4000-8000-000000000099"]') with timeout 5000ms
  - waiting for locator('[data-basket-row="10000000-0000-4000-8000-000000000099"]')

```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 reading (phone 412px) (failed, 조각 13)

```
Error: expect(page).toHaveScreenshot(expected) failed

  1710 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: reading-phone.png

Call log:
  - Expect "toHaveScreenshot(reading-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 1710 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 calls (phone 412px) (failed, 조각 13)

```
Error: expect(page).toHaveScreenshot(expected) failed

  207 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: calls-phone.png

Call log:
  - Expect "toHaveScreenshot(calls-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 207 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/save-other-active.spec.mjs:111 › Report confirmed GET after pending reopen preserves saved row on a later reopen (failed, 조각 13)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:119 › Affiliation confirmed defaults survive check completion empty (failed, 조각 13)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:143 › Library keyboard Tab and Enter save; touch close retains target (failed, 조각 13)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

### tests/app-e2e/save-other-active.spec.mjs:111 › Report confirmed GET after pending reopen preserves saved row on a later reopen (failed, 조각 13)

```
Error: page.evaluate: TypeError: Failed to fetch
    at window.fetch (<anonymous>:7:35)
    at eval (eval at evaluate (:311:30), <anonymous>:9:30)
    at UtilityScript.evaluate (<anonymous>:313:16)
    at UtilityScript.<anonymous> (<anonymous>:1:44)
```

