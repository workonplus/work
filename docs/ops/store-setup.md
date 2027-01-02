# 큰 자료 저장 켜기 (이슈 #5560, 첫 자료 = 작은 사진)

설계는 [../design/big-data-off-supabase.md](../design/big-data-off-supabase.md). **[사용자]**라고 적은 것만 사용자가 하고 나머지는 CC가 한다. 값(번호·비밀값)은 채팅·저장소·PR·로그에 쓰지 않는다.

## 0. 먼저 되어 있어야 하는 것

텔레그램 찾기(이슈 #5557)가 main에 있고 그 workflow의 `check`가 통과해야 한다. 여기서 쓰는 셋을 그쪽이 이미 확인하기 때문이다: Cloudflare 토큰의 D1 권한, 로그인 공개키 방식(ES256), 주인 번호 `TG_SEARCH_OWNER_ID`. 통과하지 않으면 이 일도 멈춘다([tg-search-setup.md](tg-search-setup.md) 1·2단계).

## 1. 비밀값 하나 (두 곳에 같은 값)

**[사용자]** 비밀값은 사용자가 넣는다.

1. 무작위 64자를 하나 만든다. PC의 비밀번호 관리 프로그램에서 '비밀번호 만들기 → 길이 64 → 글자와 숫자만'.
2. https://github.com/workonplus/work/settings/environments → `production-edge` → **Add environment secret** → Name `STORE_INGEST_SECRET` → Value에 붙여 넣기 → **Add secret**.
3. Supabase 대시보드 → **Edge Functions** → **Secrets** → Name `STORE_INGEST_SECRET` → Value에 **같은 값** → **Save**.

## 2. CC가 하는 차례

| 차례 | 할 일 | 확인 |
| --- | --- | --- |
| ① | PR merge. 화면은 저절로 배포된다. 이때부터 새 사본이 생길 때 `store-copy`를 부르지만 아직 없어서 404이고 화면은 그대로다 | 옷장이 전처럼 열림 |
| ② | Actions → **Big data store worker (D1)** → `check` → `setup` → `deploy` | 마지막 줄 'OK 열쇠 없이는 모두 닫힘' |
| ③ | Edge `store-copy` 첫 배포: `first_deploy=true`, `verify_jwt=true`, `expect_unauth_401=true` | 401 확인까지 통과 |
| ④ | 채우기. 앱에 로그인한 탭의 콘솔에서 아래 `fill`. 하루에 10번(200장)씩 이틀로 나눈다 | `left: 0` |
| ⑤ | 대조. 같은 탭에서 `check`. 이틀 동안 하루 한 번 | `missing 0 · extra 0 · differ 0` |
| ⑥ | 읽기 켜기: `app/photo-thumbs.js`의 `STORE.read`를 `true`로 바꾸는 한 줄 PR | 새 브라우저에서 옷장을 열면 `store.bokdoong.com`에서 받음 |
| ⑦ | 7일 지켜본 뒤 옛것 지우기(따로 PR). 그 전에 설계 8절의 '답이 없을 때 원본을 받지 않기'를 먼저 넣는다 | DB 약 19MB 줄어듦 |

```js
// ④ 채우기(한 번에 20장). 숫자만 나온다.
for (let i = 0; i < 10; i++) { const r = await KPTURuntime.api('/functions/v1/store-copy', {method: 'POST', body: {action: 'fill'}}); console.log(r); if (r.off || !r.left) break; }
// ⑤ 대조
console.log(await KPTURuntime.api('/functions/v1/store-copy', {method: 'POST', body: {action: 'check'}}));
```

DB migration은 없다. 앱 앞 Worker(보안 정책에 주소 하나 더함, 지금은 보고만 하는 정책)는 merge하면 저절로 배포된다.

## 3. 되돌리기

| 무엇을 | 어떻게 |
| --- | --- |
| 읽기 | `STORE.read`를 `false`로(한 줄 PR). 급하면 workflow `off` — 화면은 5분에 한 번만 물어보고 Supabase에서 받는다 |
| 함께 쓰기 | `STORE.mirror`를 `false`로. 급하면 Supabase의 `STORE_INGEST_SECRET`을 지운다(함수가 '꺼짐'으로 답함) |
| Worker 내리기 | workflow `off`(사본은 남음) |
| 모두 지우기 | workflow `off` → `wipe`(confirm 칸에 `delete all`). Supabase의 표는 그대로다 |
| 비밀값이 샜을 때 | 새 값을 두 곳에 넣고 workflow `deploy`. 샌 값으로 그림을 볼 수는 없다. 할 수 있는 것은 사본 넣기·지우기와 이름 목록 보기까지다 |
