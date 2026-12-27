// 요청 #4954 07: 자료실↔드라이브 맞추기 시험을 옛 길(자료·연결 줄 전부 읽기)과 새 길(어긋난 자료만 — DB 함수 app_library_mirror_todo) 둘 다로 돌린다.
// 새 길에서는 전부 읽기(items·documents)를 부르면 실패한다. 두 길의 숫자 답이 같은지도 견준다. 진짜 DB 함수와의 대조는 tests/auth-handoff/library-mirror-todo-db.test.mjs.
import assert from 'node:assert/strict';

/** DB 함수와 같은 답을 내는 가짜(시험용). read: {items(), documents(), folders()} */
export function fakeTodo(read) {
  return async (where, pairs, libraryId, goneFiles) => {
    const spot = new Map(Object.entries(where).flatMap(([folder, files]) => files.map(f => [f, folder])));
    const link = new Map((await read.items()).map(i => [i.document_id, i])), readable = new Set((await read.folders()).map(f => f.id));
    const todo = [], live = new Set();
    for (const doc of await read.documents()) {
      const item = link.get(doc.id), folder = item?.folder_id ?? null, visible = folder === null || folder in pairs;
      if (goneFiles.includes(doc.file_id) && (visible || readable.has(folder))) live.add(doc.file_id);
      if (!spot.has(doc.file_id) || !visible) continue;
      if ((folder === null ? libraryId : pairs[folder]) !== spot.get(doc.file_id)) todo.push({ d: doc.id, f: doc.file_id, folder, moved_at: item?.moved_at ?? null });
    }
    return { todo, live: [...live], asked: spot.size, asked_gone: goneFiles.length };
  };
}

export function twoPaths(nodeTest, realMirror) {
  let results = null, less = false;
  const noFullRead = async () => { throw new Error('new path must not read every row'); };
  const mirrorLibrary = async args => {
    const db = less && args.db ? { ...args.db, todo: fakeTodo(args.db), items: noFullRead, documents: noFullRead } : args.db;
    const out = await realMirror({ ...args, db });
    results?.push(out);
    return out;
  };
  const test = (name, fn) => nodeTest(name, async t => {
    const seen = [];
    for (less of [false, true]) {
      results = [];
      await t.test(less ? '새 길(어긋난 자료만)' : '옛 길(전부 읽기)', fn);
      seen.push(results);
    }
    assert.deepEqual(seen[1], seen[0], '두 길의 숫자 답이 같다');
  });
  return { test, mirrorLibrary };
}
