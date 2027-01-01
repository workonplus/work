// 노트 폴더 잠금을 흉내 내는 공용 부품(시험 전용): 잠금 함수 답, 그 자리 PIN 창으로 풀기, 다시 잠그기, 한 번이라도 그려진 글 모으기.
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
export const LOCK_FOLDER = '1e000000-0000-4000-8000-000000000001';
export const SECRET = '감춘'; // 잠긴 노트의 글·제목에는 모두 이 말을 넣는다
// locked false = 잠금을 쓰지 않는 사람.
export async function noteLock(page, { locked = true } = {}) {
  const s = { wait: null };
  await page.addInitScript(word => {
    window.__drawn = [];
    new MutationObserver(list => { for (const m of list) for (const n of m.type === 'characterData' ? [m.target] : m.addedNodes) if ((n.textContent || '').includes(word)) window.__drawn.push(n.textContent.slice(0, 200)); })
      .observe(document, { childList: true, subtree: true, characterData: true });
  }, SECRET);
  s.install = () => page.route(u => u.origin === SB && u.pathname.startsWith('/rest/v1/rpc/app_lock_'), async r => {
    const name = new URL(r.request().url()).pathname.split('/').pop();
    if (s.wait) await s.wait;
    if (name === 'app_lock_read') return r.fulfill({ json: { has_pin: locked, features: [], relock: '5m', left: 5, blocked_until: null } });
    if (name === 'app_lock_note_folders') return r.fulfill({ json: { folders: locked ? [LOCK_FOLDER] : [], covered: locked ? [LOCK_FOLDER] : [], top_names: [] } });
    if (name === 'app_lock_check') return r.fulfill({ json: { ok: r.request().postDataJSON().p_pin === '1234', left: 5, blocked_until: null } });
    return r.fulfill({ status: 404, json: {} });
  });
  return s;
}
export const drawnSecret = page => page.evaluate(() => window.__drawn);
// 잠긴 줄을 눌러 뜬 그 자리 PIN 창에 넣는다.
export async function unlockAt(page, row) {
  await row.click();
  for (const d of '1234') await page.locator(`dialog.lk-here [data-lk-key="${d}"]`).click();
  await page.locator('dialog.lk-here').waitFor({ state: 'detached' });
}
export const relock = page => page.evaluate(() => {
  const fl = window.KPTUFeatureLock, was = fl.settings().relock;
  fl.applySaved({ features: [], relock: 'close' });
  Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
  delete document.visibilityState; fl.settings().relock = was;
});
