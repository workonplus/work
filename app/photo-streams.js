// 세 출처(폰·원드라이브·구글 드라이브) 사진을 한 쪽씩 읽어 찍은 날 최근 먼저로 섞는 읽기 한 벌(사진 고르기 창이 쓴다, 이슈 5644번).
// 섞기·같은 사진 한 장은 photo-sources-model.mjs mergeSources 그대로. 그리지 않고 저장하지 않는다(창이 열린 동안 메모리만).
// - 한 번에 한 쪽. 처음에는 출처를 함께 묻고, 먼저 온 출처부터 보인다. 한 출처가 실패해도 나머지는 이어진다(errors, retry).
// - day를 주면 그날 것만 끝까지 읽는다(그날 끝 시각부터 묻고 앞날이 나오면 멈춤).
import {PAGE_SIZE, STAR_CHUNK, DEFAULT_SORT, toItem, appendItems, dayCursor, chunks, sortCompare} from './photos-model.mjs';
import {mergeSources, gdriveToItem, gdriveBefore, gdriveFrom, gdriveState, gdriveErrorText, phoneErrorText, phoneIdOfKey} from './photo-sources-model.mjs';
import {odLibrary, odStatusCached, odErrorText} from './diary-onedrive.js';
import {gdList, gdStatus} from './gdrive-photos.js';
import {phoneHideList} from './phone-folders-sync.js';
import {dayEndMs} from './time-photos-model.mjs';

const PAGES_MAX = 50;
// 출처를 쓸 수 있는가. 못 쓰면 까닭('off' = 연결 없음, 'denied' = 폰 사진 접근 허용 없음)을, 쓸 수 있으면 ''.
export async function sourceGate(name, {rt, phone}) {
  if (name === 'phone') { if (!phone.usable) return 'off'; const s = await phone.hello(); return s.off || !phone.available() ? 'off' : s.access === 'none' || !s.key ? 'denied' : ''; }
  if (name === 'onedrive') { const s = await odStatusCached(rt); return s?.connected && s?.folder ? '' : 'off'; }
  return gdriveState(await gdStatus(rt)).problem ? 'off' : '';
}

// use: 읽을 출처 이름들. stars: Promise<[{source, item_key}]>(★ 거르기일 때만 기다린다). onChange: 한 출처가 올 때마다.
export function createPhotoStreams({rt, phone, use, filter = 'all', day = '', stars = Promise.resolve([]), onChange = () => {}}) {
  const list = use.map(source => ({source, items: [], ended: false, late: true, cursor: null, offset: 0, gate: null, error: ''}));
  let floor = null, merged = {items: [], copies: new Map(), ended: !list.length}, busy = null, closed = false, hide = null;
  const merge = () => {
    merged = mergeSources(list, DEFAULT_SORT, {floor});
    floor = merged.items.at(-1) || floor;
    return merged;
  };
  const photos = () => merged.items.reduce((n, it) => n + (it.video ? 0 : 1), 0);
  // 그날 보기: 앞날이 나오면 끝, 그날 것만 남긴다.
  const keep = (s, got, more) => { s.items = appendItems(s.items, day ? got.filter(it => it.day === day) : got); s.ended = !more || (!!day && got.some(it => it.day < day)); };
  const starKeys = async source => (await stars).filter(x => x.source === source).map(x => x.item_key);
  const READ = {
    async onedrive(s) {
      if (filter !== 'star') {
        const page = await odLibrary(rt, {filter, cursor: s.cursor || (day ? dayCursor(day) : null), limit: PAGE_SIZE});
        s.cursor = page.next; keep(s, page.items.map(toItem), !!page.next); return;
      }
      const got = [];
      for (const ids of chunks(await starKeys('onedrive'), STAR_CHUNK)) for (let cursor = null, i = 0; i < PAGES_MAX; i++) {
        const page = await odLibrary(rt, {filter, starIds: ids, cursor, limit: 200});
        got.push(...page.items.map(toItem)); cursor = page.next; if (!cursor) break;
      }
      keep(s, got.sort(sortCompare(DEFAULT_SORT)), false);
    },
    async phone(s) {
      hide ||= phoneHideList(phone).catch(error => { hide = null; throw error; });
      if (filter === 'star') {
        keep(s, (await phone.byIds((await starKeys('phone')).map(phoneIdOfKey).filter(Boolean), {hide: await hide})).sort(sortCompare(DEFAULT_SORT)), false); return;
      }
      const page = await phone.page({sort: DEFAULT_SORT, filter, offset: s.offset, limit: PAGE_SIZE, before: day ? dayEndMs(day) : null, hide: await hide});
      s.offset = page.next ?? s.offset; keep(s, page.items, page.next !== null);
    },
    async gdrive(s) {
      if (filter !== 'all') { s.ended = true; return; } // 구글 드라이브 목록에는 별표·스크린샷 구분이 없다(사진 화면과 같음)
      const page = await gdList(rt, {before: s.cursor || (day ? gdriveFrom(new Date(dayEndMs(day)).toISOString()) : null), limit: PAGE_SIZE});
      const got = (Array.isArray(page?.items) ? page.items : []).map(gdriveToItem).filter(Boolean);
      if (got.length) s.cursor = gdriveBefore(got.at(-1));
      keep(s, got, page?.more === true && got.length > 0);
    },
  };
  const textOf = {onedrive: odErrorText, phone: phoneErrorText, gdrive: gdriveErrorText};
  async function step(s) {
    try {
      s.gate ??= await sourceGate(s.source, {rt, phone});
      if (s.gate) s.ended = true; else await READ[s.source](s);
    } catch (error) { s.error = textOf[s.source](error); s.ended = true; }
    s.late = false;
    if (closed) return;
    merge(); onChange();
  }
  async function run() {
    const before = photos();
    for (let i = 0; i < PAGES_MAX && !closed; i++) {
      const m = merge();
      if (m.ended) break;
      const waiting = m.waiting.map(n => list[n]), fresh = waiting.filter(s => s.late);
      await Promise.all((fresh.length ? fresh : day ? waiting : waiting.slice(0, 1)).map(step));
      if (!day && photos() > before) break;
    }
  }
  return {
    get items() { return merged.items; },
    get copies() { return merged.copies; },
    get ended() { return list.every(s => s.ended); },
    get loading() { return !!busy; },
    get errors() { return list.filter(s => s.error).map(s => s.error); },
    gate: name => list.find(s => s.source === name)?.gate ?? null,
    // 다음 쪽(그날 보기면 끝까지). 도는 중이면 그 약속.
    more() { return busy ||= run().finally(() => { busy = null; if (!closed) onChange(); }); },
    // 실패한 출처를 멈춘 자리부터 다시.
    retry() { for (const s of list) if (s.error) Object.assign(s, {error: '', ended: false, late: !s.items.length}); return this.more(); },
    close() { closed = true; },
  };
}
