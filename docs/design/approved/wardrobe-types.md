# 옷장 유형 칩 — 확정 내용

- 결정일 2026-12-30(사용자가 가상 사이트를 눌러 본 뒤 **안 A 칩**을 고름). 설계 [`../wardrobe-types.md`](../wardrobe-types.md), 가상 사이트 [`../prototypes/wardrobe-types/index.html`](../prototypes/wardrobe-types/index.html)(맨 위 '안 A'). 앱 화면 [폰 412 전·후·어두운 화면](../screens/wardrobe-types-app/phone-412-before-after-dark.png) · [폰 344·폴드 690·880](../screens/wardrobe-types-app/phone-344-fold-690-880.png) · [PC 1280 전·후](../screens/wardrobe-types-app/pc-1280-before-after.png) · [옷 상세](../screens/wardrobe-types-app/detail-412.png). 가짜 옷만 쓴다.

| 자리 | 고른 모양 |
| --- | --- |
| 칩 | 코디 옷 줄의 머리 아래 작은 칩 한 줄: 전체 · 유형들 · (모르는 옷이 있을 때만) 그 밖. 앱 공용 칩 그대로, 넘치면 옆으로 민다 |
| 나오는 줄 | 겉옷·미드레이어·셔츠·하의 가운데 등록한 옷이 8벌부터이고 유형이 두 가지부터. 0벌 유형은 숨긴다 |
| 누르면 | 그 줄만 걸러진다. 같은 칩을 다시 누르면 전체. [없이]는 늘 맨 앞 |
| 남는 옷 | 입고 있는 옷, 칩을 누른 순간 입고 있던 옷, 그 줄로 끌어 놓은 옷 |
| 다른 벌로 넘기면 | 칩은 그대로, 남겨 둘 옷만 그 벌 것으로. 다른 화면·[옷]에 다녀오면 전체(저장하지 않음) |
| 옷 상세 | [코디 줄] 아래 **유형** 고르기 칸 하나. 유형이 없는 줄이면 칸도 없다 |

## 지킬 것

- 유형은 찾기일 뿐이다. 함께 입기·추천·저장한 코디·AI는 유형을 모른다.
- 사람이 고친 유형만 `metadata.wardrobe.type`에 적는다. 저절로 정해지는 유형과 같으면 칸을 지운다.
- 분류를 더하는 화면, 벌 수 글자, 안내문을 두지 않는다. 한 줄의 유형은 여섯까지.
- 시험: `tests/wardrobe-type-model.test.mjs`, `tests/app-e2e/life-wardrobe-types.spec.mjs`.
