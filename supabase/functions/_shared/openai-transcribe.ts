// 짧은 답 소리 하나 → 글(OpenAI 전사). 생활 › 공부의 말하기 연습만 쓴다(ai-assist handler.ts가 kit.hear로 넘김, STUDY-TAB).
// 주소는 handler.ts가 넘긴다(한도 판정 뒤에만 부르는 길 하나). 소리는 이 호출에만 쓰고 저장·로그하지 않는다(실패하면 상태 숫자만). 실패는 null — 부르는 쪽이 받아쓴 나머지를 살린다.
import { TRANSCRIBE_AI_MODEL } from "./ai-model.ts";
import { readBoundedJson } from "./bounded-json.mjs";

const TIMEOUT_MS = 60000;

export async function transcribeClip(
  deps: { url: string; doFetch: typeof fetch; log: (code: string, detail?: Record<string, unknown>) => void },
  key: string,
  clip: { type: string; bytes: Uint8Array },
  prompt: string,
): Promise<string | null> {
  const form = new FormData();
  form.append("file", new Blob([clip.bytes as BlobPart], { type: `audio/${clip.type}` }), `answer.${clip.type}`);
  form.append("model", TRANSCRIBE_AI_MODEL);
  form.append("prompt", prompt);
  const stop = new AbortController(), timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const r = await deps.doFetch(deps.url, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: form, signal: stop.signal });
    if (!r.ok) {
      deps.log("transcribe_failed", { status: r.status });
      try { await r.body?.cancel(); } catch { /* 이미 닫힘 */ }
      return null;
    }
    const got = (await readBoundedJson(r, { maxBytes: 64 * 1024 }) as { text?: unknown } | null)?.text;
    return typeof got === "string" ? got : null;
  } catch {
    deps.log("transcribe_failed", { status: 0 });
    return null;
  } finally { clearTimeout(timer); }
}
