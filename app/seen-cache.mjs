// CC149: 이번에 본 것을 이 탭 메모리에 두었다가 다시 누르면 바로 그리는 작은 바구니(기기에는 두지 않음). 부르는 화면은 꺼내 그린 뒤 뒤에서 다시 읽어 다를 때만 고친다.
// - 앱 어디서든 무엇이 저장되면(kptu:api-saved) 모두 버린다 — 저장 뒤 옛 내용이 되살아나지 않게. 보내기만 하고 읽는 것(아래 READ)은 저장이 아니다.
// - 사람·작업공간이 바뀌면 다른 열쇠라 꺼내지지 않고, 세션이 바뀌면 비운다.
// - turn(): 읽기 전에 받아 두었다가 keep에 넘긴다. 읽는 사이 저장이 있었으면 그 답은 옛 것일 수 있어 두지 않는다.
const READ_RPC = /^\/rest\/v1\/rpc\/app_(day_lines|ties_(read|map|similar)|list_stamp|search_|cloud_(list|find|names|trail)|feed_room_day_(lines|seen)|my_features|update_news_(seen|list|page)|photo_people_(list|with|find)|photo_find|(outside|news)_article_of|lock_(read|check)|weather_|trash_list|release_notes_read|embed_read|day_looks|input_draft_|feedback_open_count|library_folder_note_count|ledger_promise_history)/;
const READ_EDGE = /^\/functions\/v1\/((onedrive-photos|gdrive-photos|cloud-files|ai-assist|drive-summary|plant-info|phone-push)(\?|$)|[\w-]+\?action=(join_list|catalog|status)\b)/;
const PREFS = /^\/rest\/v1\/app_(profiles|outside_seen|update_news_seen)\b/; // 보기 설정·봤음 표시: 기록 내용이 아니다
export const isWrite = path => ![READ_RPC, READ_EDGE, PREFS].some(re => re.test(String(path || '')));
export function createSeen({max = 20, rt = () => globalThis.window?.KPTURuntime, on = globalThis.window} = {}) {
  const box = new Map(); let saves = 0;
  const keyOf = id => { const c = rt()?.context?.read?.(); return `${c?.user?.id || ''}|${c?.workspace?.id || ''}|${id}`; };
  const clear = () => { saves++; box.clear(); };
  on?.addEventListener?.('kptu:api-saved', e => { if (isWrite(e.detail?.path)) clear(); });
  on?.addEventListener?.('kptu:session-changed', clear);
  return {
    turn: () => saves, clear,
    get: id => box.get(keyOf(id)) || null,
    keep(id, value, turn = saves) {
      if (turn !== saves) return false;
      const key = keyOf(id); box.delete(key); box.set(key, value);
      while (box.size > max) box.delete(box.keys().next().value);
      return true;
    },
  };
}
