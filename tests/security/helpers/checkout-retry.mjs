// 내려받기를 끊고 한 번 다시 받는 정해진 모양(tests/security/checkout-retry.test.mjs)만 떼어 낸 글을 돌려준다.
// 다른 지킴 시험이 '시험 단계에 continue-on-error·if를 쓰지 않는다'를 예전 그대로 볼 수 있게 한다. 글자가 조금이라도 다르면 떼지 않는다.
const FIRST = '        id: checkout\n        timeout-minutes: 3\n        continue-on-error: true\n';
const AGAIN = "      - name: Checkout again (first try hung or failed)\n        if: steps.checkout.outcome == 'failure'\n        uses: actions/checkout@";

export const withoutCheckoutRetry = source => source
  .replace(/(uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n)([\s\S]*?)(?=^      - )/gm, (step, uses, rest) => uses + (rest.startsWith(FIRST) ? rest.slice(FIRST.length) : rest))
  .replaceAll(AGAIN, '      - uses: actions/checkout@');
