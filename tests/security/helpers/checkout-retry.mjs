// 내려받기를 끊고 한 번 다시 받는 정해진 모양(tests/security/checkout-retry.test.mjs)만 떼어 내, 다시 받기를 넣기 전과 같은 글을 돌려준다.
// 다른 지킴 시험이 'continue-on-error·if를 쓰지 않는다', '단계·설정이 몇 개다'를 예전 그대로 볼 수 있게 한다.
// 두 단계의 커밋 SHA와 with가 글자까지 같을 때만 뗀다. 조금이라도 다르면 그대로 남아 예전 검사에 걸린다.
const PAIR = /^(      - (?:name: [^\n]+\n        )?)(uses: actions\/checkout@[0-9a-f]{40}[^\n]*\n)        id: checkout\n        timeout-minutes: 3\n        continue-on-error: true\n((?:        [^\n]*\n)*)      - name: Checkout again \(first try hung or failed\)\n        if: steps\.checkout\.outcome == 'failure'\n        \2        timeout-minutes: 3\n\3/gm;

export const withoutCheckoutRetry = source => source.replace(PAIR, '$1$2$3');
