// DAY-생활줄(2026-12-27 사용자 요청 "마음챙김·습관·옷장·식물에서 만든 기록까지 이 날 기록을 다"): 그날 생활 기록 줄을 모으는 한 곳. 읽기만 한다.
//   옷장·식물·운동 노트(그날 만든 것) · 입은 옷(그날로 적힌 옷·코디) · 식물 기록(물 주기 등) · 습관에 적은 값. 마음은 mind-day.js가 따로 읽는다.
// 모두 로그인한 사람의 권한(owner RLS)과 있는 읽기 길. 생활 기능이 없는 작업공간이면 빈 목록. 한 갈래를 못 읽으면 나머지를 보이고 failed에 이름을 남긴다.
import {seoulDateKey, addSeoulDays} from './meeting-time.js';
import {lifeFolderMap, splitLife} from './life-folders.mjs';
import {lifeLines} from './day-life-lines-model.mjs';

const enc = encodeURIComponent;
const get = async (rt, path) => { const rows = await rt.api(path); if (!Array.isArray(rows)) throw new Error('read'); return rows; };
export async function readLifeLines(day, rt = window.KPTURuntime, {today = seoulDateKey(new Date())} = {}) {
  const ws = rt.context.read()?.workspace?.id, failed = [];
  if (!ws || day > today || !await (await import('./my-features.js')).hasFeature(rt, 'life').catch(() => false)) return {lines:[], failed};
  const part = (name, work, empty) => work().catch(error => { console.warn('day life', name, error?.name || 'Error'); failed.push(name); return empty; });
  const base = `/rest/v1/app_notes?workspace_id=eq.${enc(ws)}&kind=eq.note`, from = new Date(`${day}T00:00:00+09:00`).toISOString(), to = new Date(`${seoulDateKey(addSeoulDays(day, 1))}T00:00:00+09:00`).toISOString();
  const lock = globalThis.window?.KPTUFeatureLock, open = list => list.filter(n => !lock?.noteHidden?.(n));
  const [made, worn, logs, habits] = await Promise.all([
    part('notes', async () => {
      const got = await (await import('./note-folders-data.js')).readNoteFolders(rt), folders = got.ready ? got.folders : [], ids = [...lifeFolderMap(folders).keys()];
      if (!got.ready && !got.missing) throw new Error('folders'); // 어느 폴더가 생활 것인지 모르면 섞지 않는다
      const [inFolders, habit] = await Promise.all([
        ids.length ? get(rt, `${base}&metadata->>folder_id=in.(${ids.map(enc).join(',')})&occurred_at=gte.${enc(from)}&occurred_at=lt.${enc(to)}&select=id,title,occurred_at,metadata&order=occurred_at.asc,id.asc&limit=60`) : [],
        get(rt, `${base}&metadata->habit->>day=eq.${day}&select=id,title,occurred_at,metadata&order=occurred_at.asc,id.asc&limit=20`)]);
      return splitLife(open([...new Map([...inFolders, ...habit].map(n => [n.id, n])).values()]), folders).life;
    }, []),
    part('worn', async () => open(await get(rt, `${base}&metadata->wardrobe->worn=cs.${enc(JSON.stringify([day]))}&select=id,title,metadata&order=title.asc&limit=60`)), []),
    part('plants', async () => {
      const rows = await get(rt, `/rest/v1/app_note_timeline?day=eq.${day}&deleted_at=is.null&select=id,note_id,marks,nums,memo,photo_files,created_at&order=created_at.asc&limit=100`);
      if (!rows.length) return [];
      const notes = new Map(open(await get(rt, `${base}&id=in.(${[...new Set(rows.map(r => r.note_id))].map(enc).join(',')})&select=id,title,metadata`)).map(n => [n.id, n]));
      return rows.filter(r => notes.has(r.note_id)).map(r => ({...r, title:notes.get(r.note_id).title}));
    }, []),
    part('habits', async () => {
      const [d, m] = await Promise.all([import('./repeat-data.js'), import('./repeat-day-model.mjs')]);
      const [rep, entries] = await Promise.all([d.readRepeat({from:day, to:day}, rt), d.readEntries({from:day, to:day, kinds:['sets', 'distance', 'meal', 'drink', 'steps'], look:true}, rt)]);
      if (!rep.ok) throw new Error('repeat');
      return m.steadyItems(rep.tracks, rep.checks, entries, day, today).filter(i => !i.missed);
    }, []),
  ]);
  return {lines:lifeLines(day, {made, worn, logs, habits}), failed};
}
