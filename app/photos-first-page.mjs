// 사진 첫 쪽(원드라이브 최신 한 쪽)을 화면보다 먼저 묻는 길 한 곳. photos.js에서 떼어 냈다(큰 파일 나누기, 2026-12-29).
// - ask(): 들어올 때(SPEEDNAV, 요청 4488) 또는 미리 열 때(CC151-I '1초 안') 한 번 묻고 들고 있는다. take(): 화면의 첫 읽기가 같은 물음일 때 그 답을 한 번 받아 쓴다(다른 거르기·정렬·사람이면 버림).
// - 미리 연 뒤 한참 있다 들어올 수 있으므로, 미리 받은 쪽으로 그렸으면 곧바로 뒤에서 첫 쪽을 새로 물어(recheck) 다르면 새 쪽으로 바꾼다. 못 물었으면 화면이 그렇다고 말한다.
// - 목록과 처음 보일 작은 그림의 주소까지만 미리 받는다(그림 바이트·원본은 받지 않는다). 이 탭 메모리만 쓰고, 사람이 바뀌거나 사진이 바뀌는 저장이 있으면 버린다.
import {OD_FN, keepOf, keepStore, KEEP_SIZE, odThumbLoader} from './diary-onedrive.js';
import {IDLE} from './od-thumb-loader.js';
// 처음 한 화면에 보이는 칸 수 어림(넓은 화면 · 폰). 주소 한 묶음이 20장이다(od-thumb-loader.js batchMax).
export const AHEAD_THUMBS = {wide: 60, phone: 40};
// 사진을 바꾸지 않는 동작(목록·상태·주소·색인 맞추기). 그 밖의 동작이 저장으로 알려지면 미리 받은 쪽을 버린다. 색인 맞추기(sync)로 바뀐 것은 recheck가 잡는다.
const READS = /^(status|library|months|days|photos|photo-months|photo-urls|sync|whole-drive|folders|folders-tree|trash-list|kept-list|copy-check|media-url|photos-meta-read)$/;
// 첫 화면에 보일 사진의 작은 그림 주소를 미리 물어 둔다(기다리지 않음). 이미 기기 보관본이 있는 사진은 묻지 않는다. 실패는 칸이 보일 때 전처럼 다시 묻는다.
export async function askThumbUrls(rt, items, count) {
  const loader = odThumbLoader(rt), store = keepStore(), jobs = [];
  for (const it of items.slice(0, count)) {
    const keep = keepOf(it, KEEP_SIZE, rt);
    jobs.push(Promise.resolve(keep && store.get(keep.owner, it.id, KEEP_SIZE, keep.month)).then(kept => kept ? null : loader.get(it.id, KEEP_SIZE, IDLE)));
  }
  await Promise.allSettled(jobs);
}
// 받아 둔 목록(list, 최신 먼저)의 앞을 새 첫 쪽(head)으로 바꾼다: 새 쪽 + 그보다 옛 칸. 새 쪽과 이어지지 않으면(그사이 한 쪽 넘게 생김) null — 처음부터 다시 받는다.
export function swapHead(list, head, compare) {
  const tail = head[head.length - 1], ids = new Set(head.map(x => x.id));
  if (!tail || !list.some(x => ids.has(x.id))) return null;
  return [...head, ...list.filter(x => !ids.has(x.id) && compare(x, tail) > 0)];
}
const sameItems = (a, b) => JSON.stringify(a.items) === JSON.stringify(b.items);

// key(): 지금 거르기·정렬. owner(): 지금 사람·작업공간. read(): 첫 쪽 읽기. ready(): 연결을 확인하고 쓸 수 있으면 true.
export function createFirstPage({key, owner, read, ready, keptBefore = () => keepStore()?.any(), on = globalThis.window} = {}) {
  let held = null, used = null, linked = true; // linked: 지난번 확인 때 연결을 쓸 수 있었는가(이 탭에서만)
  const drop = () => { held = null; };
  on?.addEventListener?.('kptu:api-saved', e => { if (held?.ahead && String(e.detail?.path || '').startsWith(OD_FN) && !READS.test(e.detail?.action || '')) drop(); });
  on?.addEventListener?.('kptu:session-changed', drop);
  return {
    held: () => !!held,
    drop,
    // 이미 물은 것이 있으면 그대로 둔다. 답(실패 포함)을 기다리는 약속을 돌려준다.
    ask({ahead = false} = {}) {
      if (held) return held.page;
      const mine = held = {key: key(), owner: owner(), ahead, page: null};
      // 이 기기에 작은 그림 사본이 있으면(연결해 쓰던 기기 — 연결을 끊으면 사본도 지운다) 연결 확인과 목록 읽기를 함께 보낸다(요청 5623번:
      // 전에는 늘 확인 답을 기다린 뒤 물어 첫 사진이 왕복 한 번만큼 늦었다). 쓰는 것은 전처럼 쓸 수 있다는 답까지 온 뒤다. 사본이 없으면 전처럼 확인한 뒤에 묻는다.
      const early = Promise.resolve(keptBefore()).then(yes => yes && linked && mine.key === key() ? {page: read()} : null, () => null);
      early.then(got => got?.page.catch(() => {}));
      mine.page = Promise.resolve(ready()).then(async ok => (linked = !!ok) && mine.key === key() ? (await early)?.page || read() : null).then(page => page || Promise.reject(new Error('not ready')));
      mine.page.catch(() => { if (ahead && held === mine) held = null; }); // 미리 받기가 실패했으면 들어올 때 전처럼 묻는다
      return mine.page;
    },
    // 첫 쪽을 받을 때 한 번: 같은 물음이면 그 답(실패했으면 다시 읽음), 아니면 null.
    take(first) {
      const mine = held; held = null; used = null;
      if (!mine || !first || mine.key !== key() || mine.owner !== owner()) return null;
      if (mine.ahead) { used = mine; mine.fresh = read(); mine.fresh.catch(() => {}); } // 새 물음은 옛 쪽을 그리는 것과 함께 보낸다
      return mine.page.catch(() => { used = null; return read(); });
    },
    // 미리 받은 쪽으로 그린 뒤: 함께 보낸 새 첫 쪽이 다르면 그 쪽을 준다. 같거나 미리 받은 것이 아니면 null. 못 읽었으면 던진다.
    async recheck() {
      const mine = used; used = null;
      if (!mine) return null;
      const now = await mine.fresh, old = await mine.page;
      if (mine.key !== key() || mine.owner !== owner() || sameItems(old, now)) return null;
      return now;
    },
  };
}
