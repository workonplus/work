// TGSEND2 PR4(요청 #4636, 설계 docs/design/tg-send-2.md 2.5절): WORK ON+에서만 확인되는 초안이 생기면 이 작업공간의 폰 앱으로 알림 하나.
// - 싣는 것: 정해진 제목과 받는 사람 수, 누르면 열 앱 안 자리뿐. 이름·글·파일 이름은 싣지 않는다(잠금 화면에는 앱이 '새 알림'만 보임).
// - 사용자가 방금 시킨 일의 확인이라 조용한 시간에도 보낸다. 10분이면 지나므로 '최근 알림' 기록(app_push_log)은 남기지 않는다.
// - 종류는 지금 설치된 폰 앱이 바로 알리는 것 중 'test'를 쓴다: 앱(PushRules.kt KINDS)은 모르는 종류를 그리지 않아, 새 종류는 앱을 새로 깔아야 보인다.
// - 주소에 notice 표시를 붙이지 않는다: 폰 앱은 view·pane만 있는 주소를 화면을 다시 열지 않고 그 자리로 옮긴다(app/phone-reopen.js) → 뒤로가기가 직전 화면.
import { makeFcmSender, readFcmConfig } from "../_shared/fcm-send.ts";

export const CONFIRM_OPEN = "/work/app/?view=settings&pane=tgsend";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// 한 대라도 보냈으면 true. 비밀값·기기가 없거나 실패하면 false(던지지 않음).
export async function notifyPhones(
  deps: { fetch: typeof fetch; url: string; key: string; fcm?: string; log: (code: string) => void },
  ws: string,
  people: number,
  group = false, // 단체방 초안이면 제목에 단체방임을 밝힌다(방 이름은 싣지 않음)
): Promise<boolean> {
  const cfg = readFcmConfig(deps.fcm);
  if (!cfg || !UUID.test(ws)) return false;
  const headers = { apikey: deps.key, Authorization: `Bearer ${deps.key}`, "Content-Type": "application/json" };
  try {
    const res = await deps.fetch(`${deps.url}/rest/v1/app_push_devices?workspace_id=eq.${ws}&revoked_at=is.null&select=id,fcm_token&order=last_seen_at.desc&limit=10`, { headers, redirect: "error" });
    const devices = res.ok ? await res.json() : [];
    const sender = makeFcmSender(cfg, deps.fetch, Date.now);
    const results = await Promise.all((Array.isArray(devices) ? devices : []).map(async (d: { id?: unknown; fcm_token?: unknown }) => {
      if (typeof d.fcm_token !== "string" || !UUID.test(String(d.id))) return "failed";
      const r = await sender.send(d.fcm_token, { kind: "test", title: group ? "텔레그램 보낼 글 확인 · 단체방" : `텔레그램 보낼 글 확인 · ${people}명`, open: CONFIRM_OPEN, urgent: true });
      if (r === "unregistered") {
        await deps.fetch(`${deps.url}/rest/v1/app_push_devices?id=eq.${d.id}`, {
          method: "PATCH", headers: { ...headers, Prefer: "return=minimal" }, body: JSON.stringify({ revoked_at: new Date().toISOString() }), redirect: "error",
        }).catch(() => null);
      }
      return r;
    }));
    return results.includes("sent");
  } catch {
    deps.log("tg_notify_failed");
    return false;
  }
}
