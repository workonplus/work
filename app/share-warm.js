// 공유 링크 미리보기 준비: 링크 미리보기 카드의 제목은 Worker가 share-page-read에 물어 넣는데, 그 함수가 쉬다 깨어날 때 첫 답이 늦다.
// 링크를 만들거나 복사할 때 여기서 함수를 한 번 미리 깨워, 붙여 넣은 뒤 수집기가 물을 때는 이미 깨어 있게 한다.
// - 내용 없는 OPTIONS 한 번뿐이다. 링크 값·로그인 정보·글 번호를 보내지 않고, 함수는 DB를 읽지 않고 204로 답한다.
// - 부른 쪽은 기다리지 않는다. 안 돼도 다시 하지 않고 알리지도 않는다(카드 제목은 Worker가 자기 한도 안에서 따로 묻는다).
export function warmShareRead({rt = globalThis.window?.KPTURuntime, fetcher = globalThis.fetch} = {}) {
  const base = rt?.config?.url;
  if (!base || typeof fetcher !== 'function') return;
  try {
    Promise.resolve(fetcher(`${base}/functions/v1/share-page-read`, {method: 'OPTIONS', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store'})).catch(() => {});
  } catch { /* 미리 깨우기만 못 함 */ }
}
