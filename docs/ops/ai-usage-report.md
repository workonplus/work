# 통화 전사·분석 AI 사용량 보고 붙이기 (요청 #5421 ①)

통화 전사·분석 앱 스크립트가 쓴 Gemini 사용량을 앱 'AI 비용'에 보이게 한다. 보내는 것은 토큰 숫자·모델 이름·보고 번호뿐이다(전사 글·전화번호·파일 이름 없음). 서버·DB는 바꾸지 않는다.

붙일 코드: [ai-usage-report.gs](ai-usage-report.gs) **전체**.

## 붙이는 순서

1. script.google.com에서 통화 전사·분석 프로젝트를 연다(왼쪽 파일에 `Code.gs`와 `Analysis.gs`가 있는 것).
2. 왼쪽 **파일** 옆 **+** → **스크립트** → 이름 `Web2AiUsage`. 이미 `web2AiUsage_`로 시작하는 함수가 든 파일이 있으면 새로 만들지 말고 그 파일 내용을 지운다.
3. 그 파일에 `ai-usage-report.gs`를 처음부터 끝까지 붙인다.
4. 왼쪽 톱니바퀴 **프로젝트 설정** → **스크립트 속성**에 `COLLECTOR_HEARTBEAT_SECRET`이 있는지 본다. 없으면 **스크립트 속성 추가**로 이름을 넣고, 값은 수집 점검 신호 프로젝트에 있는 것과 같은 값을 넣는다. 값은 채팅·문서에 옮기지 않는다.
5. **전사**: `Code.gs`에서 `function requestTranscription_`을 찾는다. 그 함수 안의 아래 첫 줄 바로 다음에 둘째 줄을 더한다.

   ```javascript
   const json = JSON.parse(response.getContentText());
   web2AiUsage_report('transcript', json, MODEL);
   ```

6. **분석**: `Analysis.gs`에서 `generativelanguage.googleapis.com`을 찾는다. 그 주소를 부르는 함수 안에서 답을 읽는 `JSON.parse(` 줄 바로 다음에 한 줄을 더한다. `json`은 그 줄에서 답을 담은 변수 이름으로, `ANALYSIS_MODEL`은 그 요청에 쓴 모델 변수 이름으로 바꾼다.

   ```javascript
   web2AiUsage_report('analysis', json, ANALYSIS_MODEL);
   ```

   `JSON.parse`가 두 번 나오면 **Gemini 답 전체**를 읽는 첫 번째 것 뒤다(분석 결과 글을 다시 읽는 두 번째 것이 아님).
7. **저장**. 함수 칸에서 `web2AiUsage_test`를 골라 **실행**한다. 로그에 `비밀값 정상(400 INVALID_BODY)`이 나오면 된다. `401`이면 4번 값이 다른 것이다.
8. 새 통화가 전사·분석된 뒤(10~20분) 앱 내 프로필 › 사용 현황 › AI 비용 › 기능별에 '통화 전사'·'통화 분석'이 생겼는지 본다.

함수 **맨 끝**이 아니라 답을 읽은 **바로 다음**에 두는 까닭: 답이 비었거나 중간에 끊겨 그 함수가 오류로 끝나도 Gemini는 이미 토큰을 썼기 때문이다. 보고가 실패해도 전사·분석은 멈추지 않는다.

## 확인하지 못한 것

- 저장소에는 전사 함수의 2026-10-24 판만 남아 있다(`call-prompts-patch.md` ⑦). 지금 스크립트에서 함수·변수 이름이 바뀌었으면 `generativelanguage.googleapis.com`을 찾아 같은 자리에 넣는다.
- 붙이기 전에 쓴 사용량은 소급해 세지 않는다.

## 로그에 보이는 말

| 말 | 뜻 |
| --- | --- |
| `답에 사용량이나 모델 이름이 없어 보내지 않음` | 넘긴 변수가 Gemini 답 전체가 아니거나 모델 이름을 안 넘김 |
| `스크립트 속성에 … 가 없음` | 4번을 안 함 |
| `보내기 실패 HTTP 401` | 비밀값이 다름 |
| `보내기 실패 HTTP 5xx` | 서버가 잠깐 막힘(한 번 더 보낸 뒤에도 실패) |

되돌리기: 5·6번에서 더한 두 줄을 지운다.
