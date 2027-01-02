// PLANTFIND ①(요청 4187): 폰 앱을 켜 둔 동안 뒤에서, '식물·꽃·나무·화분' 낱말이 붙은 폰 사진과 같은 원드라이브 사진을 찾아 그 낱말을 자동 말로 넣는다.
// 화면에는 아무것도 띄우지 않는다. loader-v2.js가 폰 앱에서만 첫 화면 뒤 한가할 때 불러온다. 계산은 photo-twin-words-model.mjs.
// - 폰 사진: 있는 앱 다리의 번호로 읽기(phone-photos.js byIds — 이름·찍은 때·크기). 사진 바이트는 읽지 않고, 폰 사진 이름은 서버로 보내지 않는다.
// - 원드라이브: 사진 목록 쪽 읽기(onedrive-photos library)를 그 사진들의 찍은 시각 ±2초 근처만(photo-keep-model.mjs nearWindows·readNear, [지우기] 짝 찾기와 같은 길).
// - 저장: 있는 표 app_photo_words에 겹침 무시로 넣기만(주인만 RLS). 사람이 지운 자동 말은 숨긴 줄·서버 트리거가 되살리지 않는다.
// - 이어 하기: 따로 적어 두는 자리가 없다. 폰 낱말이 붙은 차례로 보므로, 이미 이은 줄(label 'ms:<번호>')의 마지막 자리가 곧 '여기까지 봤음'이다.
//   못 읽거나 못 넣으면 그 자리에서 멈춰 다음에 앱을 켰을 때 거기부터 다시 한다(건너뛰지 않음). 앱이 가려지면 쉬었다가 다시 보이면 잇는다.
import {phonePhotos} from './phone-photos.js';
import {odStatusCached, odLibrary} from './diary-onedrive.js';
import {toItem} from './photos-model.mjs';
import {nearWindows, readNear} from './photo-keep-model.mjs';
import {phoneIdOfKey} from './photo-sources-model.mjs';
import {withWordRule} from './photo-words.js'; // 폰에서 쓰지 않는 자동 말은 원드라이브 사진에도 옮기지 않는다(요청 5626번)
import {TWIN_WORDS, phoneGroups, resumeFrom, strictPairs, twinRows} from './photo-twin-words-model.mjs';

const TABLE = '/rest/v1/app_photo_words', enc = encodeURIComponent;
export const START_MS = 20000, STEP_MS = 1500, BATCH = 60, PAGE = 1000, GAP_MS = 60000;
const inList = list => enc(`(${list.map(v => `"${v}"`).join(',')})`);

export async function linkTwinWords(rt, {phone = phonePhotos(), status = odStatusCached, library = odLibrary, rest = async () => {}, alive = () => true, now = () => Date.now()} = {}) {
  const ws = rt?.context?.read?.()?.workspace?.id;
  if (!ws || !phone.usable) return {why: 'off'};
  const same = () => alive() && rt.context.read()?.workspace?.id === ws;
  if (!(await phone.hello())?.key) return {why: 'phone'};
  if (!(await status(rt))?.connected) return {why: 'onedrive'};
  const at = `${TABLE}?workspace_id=eq.${enc(ws)}`;
  const read = async q => { const rows = await rt.api(at + q); if (!Array.isArray(rows)) throw new Error('words'); return rows; };
  const linkedOf = async ids => new Set((await read(`&source=eq.onedrive&label=in.${inList(ids.map(id => `ms:${id}`))}&select=label&limit=${PAGE}`)).map(r => phoneIdOfKey(r.label)));
  // 마지막으로 이은 폰 사진들이 낱말 목록의 어디쯤인지.
  const last = [...new Set((await read('&source=eq.onedrive&label=like.ms:*&select=label&order=created_at.desc&limit=100')).map(r => phoneIdOfKey(r.label)).filter(Boolean))];
  const seat = last.length ? (await read(`&source=eq.phone&item_key=in.${inList(last.map(id => `ms:${id}`))}&select=created_at&order=created_at.desc&limit=1`))[0]?.created_at : null;
  const from = resumeFrom(seat, now()), rows = [];
  for (let offset = 0; same(); offset += PAGE) {
    const part = await withWordRule(only => read(`&source=eq.phone&word_key=in.${inList(TWIN_WORDS)}&hidden_at=is.null${only}${from ? `&created_at=gte.${enc(from)}` : ''}&select=item_key,word,score,created_at&order=created_at.asc,item_key.asc,word.asc&limit=${PAGE}&offset=${offset}`));
    rows.push(...part);
    if (part.length < PAGE) break;
  }
  const groups = phoneGroups(rows), out = {why: 'done', seen: 0, linked: 0};
  for (let i = 0; i < groups.length; i += BATCH) {
    await rest();
    if (!same()) return {...out, why: 'stopped'};
    let part = groups.slice(i, i + BATCH);
    const had = await linkedOf(part.map(g => g.id));
    part = part.filter(g => !had.has(g.id));
    if (!part.length) continue;
    const photos = await phone.byIds(part.map(g => g.id)); // 폰에서 지운 사진은 빠진다
    const near = await readNear(nearWindows(photos.filter(p => !p.approx), {gap: GAP_MS}), async (w, cursor) => {
      const page = await library(rt, {filter: 'all', cursor: cursor || {t: new Date(w.hi + 1).toISOString(), id: '!'}, limit: 60});
      return {items: page.items.map(toItem), next: page.next};
    }, {pages: 20, pool: 1, alive: same});
    if (!same()) return {...out, why: 'stopped'};
    if (!near) continue; // 1분 안에 사진이 1,200장 넘게 이어진 자리 — 다 못 봤으니 잇지 않는다(여기서 영영 멈추지도 않게 다음 묶음으로)
    const add = twinRows(ws, strictPairs(photos, near), part);
    if (add.length) await rt.api(`${TABLE}?on_conflict=workspace_id,source,item_key,word`, {method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: add, singleFlight: false});
    out.seen += photos.length; out.linked += new Set(add.map(r => r.label)).size;
  }
  return out;
}

// 앱을 켠 동안 한 번. 첫 화면 뒤 20초 기다렸다 시작하고, 한 묶음(60장)마다 쉰다. 사진이 잠겨 있으면 하지 않는다.
export function startTwinWords(win = window, {run = linkTwinWords, startMs = START_MS, stepMs = STEP_MS} = {}) {
  if (win.KPTUTwinWords || !win.KPTURuntime || !/KPTUAndroid/i.test(win.navigator?.userAgent || '')) return win.KPTUTwinWords || null;
  const doc = win.document, wait = ms => new Promise(ok => win.setTimeout(ok, ms));
  const shown = () => (doc.visibilityState !== 'hidden' ? Promise.resolve() : new Promise(ok => {
    const on = () => { if (doc.visibilityState !== 'hidden') { doc.removeEventListener('visibilitychange', on); ok(); } };
    doc.addEventListener('visibilitychange', on);
  }));
  const locked = () => { const fl = win.KPTUFeatureLock; return !!(fl?.settings?.() && fl.anyHidden?.('photos')); };
  const rest = async () => { await wait(stepMs); await shown(); };
  win.KPTUTwinWords = wait(startMs).then(shown).then(() => (locked() ? {why: 'locked'} : run(win.KPTURuntime, {rest, alive: () => !locked()})))
    .then(async out => { if (out.why !== 'locked' && !locked()) await import('./wardrobe-looks.js').then(m => m.linkRecentLooks(win.KPTURuntime, {alive: () => !locked()})).catch(() => 0); return out; }) // 옷장 코디 달력의 데일리룩 후보도 같은 원드라이브 사진에(요청 5215번)
    .catch(() => ({why: 'error'}));
  return win.KPTUTwinWords;
}
if (typeof window !== 'undefined') startTwinWords(window);
