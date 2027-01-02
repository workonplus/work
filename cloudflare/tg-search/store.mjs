// 텔레그램 찾기 사본의 읽기·쓰기(D1). 설계: docs/design/tg-search-d1.md 3·4절. 부르는 쪽(worker.mjs)이 열쇠를 확인한 뒤에만 부른다.
import {parseFind, exactQuery, alsoQuery, typoQueries, hitOf, excerptOf, indexText, RANK} from './match.mjs';

export const LIMITS = Object.freeze({
  messages: 150, bodyChars: 4000, nameChars: 200, whoChars: 40, labelChars: 100,
  docChars: 12000, partChars: 1000, partLap: 30, docTries: 3,
  dayWritten: 90000, backWritten: 60000,   // 무료 하루 10만 줄. 지난 것 몰아넣기는 6만에서 멈춰 매시 새 글의 몫을 남긴다.
  daySearches: 3000,
  trimAt: 440 * 1000 * 1000,               // DB 하나 500MB 앞에서 오래된 것부터 지운다.
  candidates: 100, parts: 12, results: 60, around: 20, few: 5,
});
const DAY = 86400, SLOT = 131072, DAY0 = Math.floor(Date.UTC(2010, 0, 1) / 1000 / DAY), KST = 9 * 3600;
export const dayIdOf = at => (Math.floor((at + KST) / DAY) - DAY0) * SLOT;
/** 방 번호 → 같은 방인지 견주는 값(-100·- 를 뗀 숫자). 수집기마다 앞붙이가 달라도 막히게. */
export const bareRoom = key => String(key ?? '').trim().replace(/^-(100(?=\d{6,}))?/, '');
export function blockedRooms(text) {
  const items = String(text ?? '').split(/[\s,;]+/).filter(Boolean);
  if (!items.length || items.some(x => !/^-?\d{1,20}$/.test(x))) return null; // 비었거나 모양이 틀리면 '정하지 않음' = 아무것도 받지도 내보내지도 않는다
  return new Set(items.map(bareRoom));
}
const today = now => new Date(now).toISOString().slice(0, 10);
const written = list => list.reduce((n, r) => n + (r?.meta?.rows_written || 0), 0);
const sizeOf = list => Math.max(0, ...list.map(r => r?.meta?.size_after || 0));
const marks = n => Array(n).fill('?').join(',');
const chunk = (list, n) => { const out = []; for (let i = 0; i < list.length; i += n) out.push(list.slice(i, i + n)); return out; };

export function createStore(db, {blocked, now = () => Date.now(), limits = LIMITS}) {
  const used = async () => { const r = await db.prepare('select written, searches from days where day = ?').bind(today(now())).all(); return {written: 0, searches: 0, ...r.results[0], size: sizeOf([r])}; };
  const count = (n, s = 0) => db.prepare('insert into days (day, written, searches) values (?1, ?2, ?3) on conflict (day) do update set written = written + ?2, searches = searches + ?3').bind(today(now()), n, s);
  const openRooms = async () => {
    const {results} = await db.prepare('select id, key, label from rooms').all();
    return new Map(results.filter(r => !blocked.has(bareRoom(r.key))).map(r => [r.id, r]));
  };

  /** 줄 지우기: 글·조각·딸린 문서까지 한 묶음으로. */
  async function drop(ids) {
    const done = [];
    for (const part of chunk(ids, 50)) {
      const docs = (await db.prepare(`select id from docs where msg in (${marks(part.length)})`).bind(...part).all()).results.map(d => d.id);
      const jobs = [db.prepare(`delete from msgs_fts where rowid in (${marks(part.length)})`).bind(...part), db.prepare(`delete from msgs where id in (${marks(part.length)})`).bind(...part)];
      for (const id of docs) jobs.push(db.prepare('delete from parts_fts where rowid in (select id from parts where id between ?1 and ?2)').bind(id * 64, id * 64 + 63), db.prepare('delete from parts where id between ?1 and ?2').bind(id * 64, id * 64 + 63));
      if (docs.length) for (const d of chunk(docs, 50)) jobs.push(db.prepare(`delete from docs where id in (${marks(d.length)})`).bind(...d));
      done.push(...await db.batch(jobs));
    }
    return written(done);
  }

  const dropOldest = async n => drop((await db.prepare('select id from msgs order by id limit ?').bind(n).all()).results.map(x => x.id));

  /**
   * 메시지 넣기. 같은 방·같은 번호는 한 번만(다시 보내도 안전). back = 지난 것 몰아넣기.
   * 돌려주는 것은 수뿐이다.
   */
  async function add({room, label, back, messages}) {
    if (blocked.has(bareRoom(room))) return {error: 'ROOM_BLOCKED'};
    const before = await used(), spent = before.written;
    if (spent >= (back ? limits.backWritten : limits.dayWritten)) return {error: 'DAY_FULL'};
    if (back && before.size >= limits.trimAt) return {error: 'FULL'}; // 자리가 차면 지난 것은 더 넣지 않는다(새것을 지우고 옛것을 넣는 일이 없게)
    let cost = 0, size = before.size;
    const run = async jobs => { const r = await db.batch(jobs); cost += written(r); size = Math.max(size, sizeOf(r)); return r; };
    await run([db.prepare('insert into rooms (key, label) values (?1, ?2) on conflict (key) do update set label = ?2 where label <> ?2').bind(room, label)]);
    const roomId = (await db.prepare('select id from rooms where key = ?').bind(room).first()).id;
    const have = new Set();
    for (const part of chunk(messages, 90)) {
      const r = await db.prepare(`select mid from msgs where room = ? and mid in (${marks(part.length)})`).bind(roomId, ...part.map(m => m.id)).all();
      for (const x of r.results) have.add(x.mid);
    }
    const fresh = messages.filter(m => !have.has(m.id)).sort((a, b) => a.at - b.at || a.id - b.id);
    const next = new Map();
    for (const base of new Set(fresh.map(m => dayIdOf(m.at)))) {
      const top = await db.prepare('select max(id) as id from msgs where id between ?1 and ?2').bind(base, base + SLOT - 1).first();
      next.set(base, (top?.id ?? base - 1) + 1);
    }
    let added = 0;
    for (const part of chunk(fresh, 40)) {
      const jobs = [];
      for (const m of part) {
        const base = dayIdOf(m.at), id = next.get(base);
        if (id >= base + SLOT) continue;
        next.set(base, id + 1); added++;
        jobs.push(db.prepare('insert into msgs (id, room, mid, at, who, body, fname, fkind, fid) values (?,?,?,?,?,?,?,?,?)').bind(id, roomId, m.id, m.at, m.who, m.text, m.fname, m.fkind, m.fid));
        const g = indexText(m.text, m.fname);
        if (g) jobs.push(db.prepare('insert into msgs_fts (rowid, g) values (?, ?)').bind(id, g));
        if (m.fkind === 'doc' && m.fid) jobs.push(db.prepare('insert into docs (key, msg, fid, fname) values (?,?,?,?) on conflict (key) do nothing').bind(m.md5 || m.fid, id, m.fid, m.fname));
      }
      if (jobs.length) await run(jobs);
    }
    // 자리 지키기: 넣은 만큼(조금 더) 오래된 것부터 지운다. 막은 방의 줄이 남아 있으면 그것부터.
    const rows = (await db.prepare('select id, key from rooms').all()).results.filter(r => blocked.has(bareRoom(r.key)));
    let trimmed = 0;
    for (const r of rows) {
      const ids = (await db.prepare('select id from msgs where room = ? limit 200').bind(r.id).all()).results.map(x => x.id);
      if (ids.length) { cost += await drop(ids); trimmed += ids.length; } else cost += written([await db.prepare('delete from rooms where id = ?').bind(r.id).run()]);
    }
    const full = size >= limits.trimAt;
    if (full && added && !back) { const n = Math.ceil(added * 1.2) + 5; cost += await dropOldest(n); trimmed += n; }
    await count(cost).run();
    return {added, existing: messages.length - fresh.length, trimmed, full, written: spent + cost};
  }

  /** 글자를 아직 안 읽은 문서(최근 것부터). 파일 이름은 주지 않고 종류만. */
  async function docsTodo(limit) {
    const {results} = await db.prepare('select d.key, d.fid, d.fname, m.room from docs d join msgs m on m.id = d.msg where d.state = 0 order by d.id desc limit ?').bind(limit).all();
    const rooms = await openRooms();
    return results.filter(d => rooms.has(d.room)).map(d => ({key: d.key, file: d.fid, ext: (/\.([A-Za-z0-9]{1,5})$/.exec(d.fname)?.[1] || '').toLowerCase()}));
  }
  /** 문서 글자 넣기. text가 비면 못 읽은 것으로 세고, 세 번이면 그만둔다. */
  async function addDoc({key, text}) {
    const before = await used();
    if (before.written >= limits.backWritten) return {error: 'DAY_FULL'};
    const doc = await db.prepare('select id, state, tries from docs where key = ?').bind(key).first();
    if (!doc) return {error: 'NOT_FOUND'};
    if (doc.state === 1) return {parts: 0, existing: true};
    if (!text) {
      const stop = doc.tries + 1 >= limits.docTries;
      const r = await db.prepare('update docs set tries = tries + 1, state = ? where id = ?').bind(stop ? 2 : 0, doc.id).run();
      await count(written([r])).run();
      return {parts: 0};
    }
    const chars = [...text].slice(0, limits.docChars), jobs = [], step = limits.partChars - limits.partLap;
    let n = 0;
    for (let at = 0; at < chars.length && n < 64; at += step, n++) {
      const body = chars.slice(at, at + limits.partChars).join(''), g = indexText(body), id = doc.id * 64 + n;
      jobs.push(db.prepare('insert into parts (id, body) values (?, ?)').bind(id, body));
      if (g) jobs.push(db.prepare('insert into parts_fts (rowid, g) values (?, ?)').bind(id, g));
      if (at + limits.partChars >= chars.length) { n++; break; }
    }
    jobs.push(db.prepare('update docs set state = 1 where id = ?').bind(doc.id));
    const r = await db.batch(jobs);
    const cut = before.size >= limits.trimAt ? await dropOldest(n * 5) : 0; // 문서 한 조각 ≈ 짧은 글 다섯 줄 자리
    await count(written(r) + cut).run();
    return {parts: n};
  }

  const MSG = 'select m.id, m.room, m.mid, m.at, m.who, m.body, m.fname, m.fkind, m.fid';
  // 바깥 순서가 색인의 줄 번호(= 최근 것부터)라 필요한 만큼만 읽고 멈춘다.
  const msgSql = `${MSG} from (select rowid as r from msgs_fts where msgs_fts match ?1 order by rowid desc limit ?2) f join msgs m on m.id = f.r order by m.id desc`;
  const partSql = `${MSG.replace('m.body', "'' as body")}, d.id as doc, p.body as part from (select rowid as r from parts_fts where parts_fts match ?1 order by rowid desc limit ?2) f join parts p on p.id = f.r join docs d on d.id = p.id / 64 join msgs m on m.id = d.msg order by p.id desc`;

  const wire = (m, room) => ({id: String(m.id), room: room.label, room_key: room.key, message: m.mid, at: new Date(m.at * 1000).toISOString(), who: m.who});
  /** 찾기. 정확한 것 → 비슷한 말 → 오타 차례, 같은 차례 안에서는 최근 것부터. */
  async function find({query, also, limit}) {
    const want = parseFind(query, also);
    if (want.error) return want;
    if ((await used()).searches >= limits.daySearches) return {error: 'DAY_FULL'};
    const rooms = await openRooms(), found = new Map(), docs = new Set();
    let more = false;
    const take = (rows, typo) => {
      for (const m of rows) {
        const room = rooms.get(m.room);
        if (!room || found.has(m.id) || (m.doc && docs.has(m.doc))) continue;
        // 글 → 첨부 이름 → 문서 속 글자 가운데 가장 잘 맞은 것.
        const tries = m.part === undefined ? [['text', m.body], ['file', m.fname]] : [['doc', m.part]];
        let best = null;
        for (const [where, text] of tries) { const h = hitOf(text, want, {typo, rough: true}); if (h && (!best || h.rank > best.rank)) best = {...h, where, text}; }
        if (!best) continue;
        if (m.doc) docs.add(m.doc);
        found.set(m.id, {m, room, best});
      }
    };
    const ask = async (match, typo) => {
      if (!match) return;
      const [a, b] = await db.batch([db.prepare(msgSql).bind(match, limits.candidates), db.prepare(partSql).bind(match, limits.parts)]);
      more ||= a.results.length >= limits.candidates || b.results.length >= limits.parts;
      take(a.results, typo); take(b.results, typo);
    };
    await ask(exactQuery(want), false);
    await ask(alsoQuery(want), false);
    if (found.size < limits.few) for (const match of typoQueries(want)) await ask(match, true);
    await count(1, 1).run();
    const list = [...found.values()].sort((x, y) => Math.min(y.best.rank, 3) - Math.min(x.best.rank, 3) || y.m.at - x.m.at);
    const items = list.slice(0, limit).map(({m, room, best}) => {
      const cut = excerptOf(best.text, hitOf(best.text, want)?.spans || []);
      return {...wire(m, room), hit: best.where, how: best.rank >= RANK.words ? 'exact' : best.rank === RANK.also ? 'also' : 'typo', text: cut.text, marks: cut.marks,
        ...(m.fname ? {file: m.fname, file_kind: m.fkind} : {})};
    });
    return {items, total: list.length, more: more || list.length > limit};
  }

  /** 그 메시지 앞뒤 대화. dir: 'both' | 'older' | 'newer'(더 보기). */
  async function around({id, dir}) {
    const at = await db.prepare('select id, room, mid from msgs where id = ?').bind(id).first(), rooms = await openRooms(), room = at && rooms.get(at.room);
    if (!room) return {error: 'NOT_FOUND'};
    const n = dir === 'both' ? limits.around / 2 : limits.around;
    const older = dir === 'newer' ? [] : (await db.prepare(`${MSG} from msgs m where m.room = ? and m.mid < ? order by m.mid desc limit ?`).bind(at.room, at.mid, n + 1).all()).results;
    const newer = dir === 'older' ? [] : (await db.prepare(`${MSG} from msgs m where m.room = ? and m.mid > ? order by m.mid limit ?`).bind(at.room, at.mid, n + 1).all()).results;
    const self = dir === 'both' ? (await db.prepare(`${MSG} from msgs m where m.id = ?`).bind(id).all()).results : [];
    const row = m => ({...wire(m, room), text: m.body, ...(m.fkind ? {file: m.fname, file_kind: m.fkind, file_id: m.fid} : {})});
    return {room: room.label, older: older.length > n, newer: newer.length > n, items: [...older.slice(0, n).reverse(), ...self, ...newer.slice(0, n)].map(row)};
  }

  /** 넣는 쪽이 보는 상태: 수만. */
  async function state() {
    const u = await used(), n = await db.prepare('select (select count(*) from docs where state = 0) as todo, (select min(at) from (select at from msgs order by id limit 1)) as oldest').first();
    return {written: u.written, searches: u.searches, docs_todo: n?.todo || 0, oldest: n?.oldest ? new Date(n.oldest * 1000).toISOString().slice(0, 10) : ''};
  }
  return {add, addDoc, docsTodo, find, around, state};
}
