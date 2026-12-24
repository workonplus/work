# pre-1-slim 전체 화면 시험 결과 — 도우미 14/16

- 가지 SHA: a5ca3d8b10010ba1ebf109a58aa97f7351a1035b
- 맡은 것: 전체 16조각 가운데 14번
- 맡은 시험 703개 · 돈 것 559개 · 통과 552 · 건너뜀(시험이 스스로) 2 · 실패 5 · 못 돈 것 144
- 방법: workers=2, 재시도 없음, chromium

| 조각 | 돈 것 | 실패 |
|---|---:|---:|
| 14/16 | 559/703 | 5 |

## 실패 5건

### tests/app-e2e/report-save-close.spec.mjs:88 › 사진 7장 + 자료 1개 [저장]: 창이 바로 닫히고 아래 한 줄이 끝까지, 다시 열면 모두 붙어 있다 1280px (failed, 조각 14)

```
Error: expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

### tests/app-e2e/habit-view-match.spec.mjs:62 › 1280 dark: 습관 카드 목록·세부 6개·설정 6개가 확정 시안과 요소마다 같다(글자 크기·굵기·줄 높이·색·바탕·줄 수·폭·자리) (failed, 조각 14)

```
Error: page.goto: net::ERR_CONNECTION_REFUSED at http://127.0.0.1:8123/docs/design/approved/habit-view.html
Call log:
  - navigating to "http://127.0.0.1:8123/docs/design/approved/habit-view.html", waiting until "load"

```

### tests/app-e2e/home-unwritten.spec.mjs:60 › 412: 운영자 작업공간이 아니면(full_app 없음) 어제 보고를 읽지 않고 못 한 것은 할 일만 (failed, 조각 14)

```
Error: expect(locator).toHaveText(expected) failed

Locator:  locator('#journalRoot [data-sheet-row="missed"]').locator('[data-sheet-count]')
Expected: "1"
Received: "3"
Timeout:  5000ms

Call log:
  - Expect "toHaveText" locator('#journalRoot [data-sheet-row="missed"]').locator('[data-sheet-count]') with timeout 5000ms
  - waiting for locator('#journalRoot [data-sheet-row="missed"]').locator('[data-sheet-count]')
    14 × locator resolved to <span data-sheet-count="" class="journal-sheet-count">3</span>
       - unexpected value "3"

```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 settings (pc 1280px) (failed, 조각 14)

```
Error: expect(page).toHaveScreenshot(expected) failed

  551 pixels (ratio 0.01 of all image pixels) are different.

  Snapshot: settings-pc.png

Call log:
  - Expect "toHaveScreenshot(settings-pc.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 551 pixels (ratio 0.01 of all image pixels) are different.
```

### tests/app-e2e/visual-baseline.spec.mjs:118 › 기준 사진 reports (phone 412px) (failed, 조각 14)

```
Error: expect(page).toHaveScreenshot(expected) failed

  5287 pixels (ratio 0.02 of all image pixels) are different.

  Snapshot: reports-phone.png

Call log:
  - Expect "toHaveScreenshot(reports-phone.png)" with timeout 15000ms
    - verifying given screenshot expectation
  - taking page screenshot
    - disabled all CSS animations
  - waiting for fonts to load...
  - fonts loaded
  - 5287 pixels (ratio 0.02 of all image pixels) are different.
```

