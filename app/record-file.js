// 이슈 5561번 [파일로 받기]: 구글 연결 없이 내 기록 전부를 zip 파일 하나로. 내 기록 백업 칸(record-backup.js)이 누를 때만 이 파일을 받는다.
// - 무엇을 읽나: 서버 record-backup ?action=tables가 준 목록(드라이브 백업과 같은 종류·표·조건 한 곳). 읽기는 이 화면의 로그인으로만 한다(표마다 owner RLS 그대로).
// - 끝까지: 한 쪽 500줄씩 줄 수 제한 없이. 쪽이 실패하면 쪽을 줄여 다시 묻고, 그래도 안 되면 그 표만 '못 받음'으로 적고 나머지를 받는다(missing이 있으면 '모두 받았어요'라고 하지 않는다).
// - 로그인이 바뀌거나 끊기면 만들던 것을 버린다. 바이트는 이 화면 메모리에만 있고 서버·기기 저장소에 두지 않는다. 내용은 로그에 쓰지 않는다.
import {word, APP_NAME} from './brand/brand.mjs';
import {attachmentsOf, buildFiles, driveUrl, DRIVE_ID, hasRecords, planPathOk, totalOf, zipFileName} from './record-file-model.mjs';

const ENDPOINT = '/functions/v1/record-backup?action=tables';
export const PAGE_ROWS = 500, LANES = 3;
const RETRY = [{rows: 200, waitMs: 700}, {rows: 50, waitMs: 2000}, {rows: 10, waitMs: 5000}];
const sleepMs = ms => new Promise(done => setTimeout(done, ms));
const stopped = error => error?.status === 401 || ['session_required', 'session_changed', 'aborted'].includes(error?.code);

/** 표 하나를 끝까지 읽는다. 표가 아직 없으면(404) 빈 목록. 못 읽으면 던진다. */
export async function readAll(rt, table, {sleep = sleepMs, epoch} = {}) {
  if (!planPathOk(table.path)) throw new Error('BAD_PLAN');
  const rows = [];
  let size = PAGE_ROWS, tries = 0;
  for (;;) {
    let page;
    try {
      page = await rt.api(`/rest/v1/${table.path}&limit=${size}&offset=${rows.length}`, {singleFlight: false, timeoutMs: 60000, expectedSessionEpoch: epoch ?? null});
      if (!Array.isArray(page)) throw new Error('BAD_ANSWER');
    } catch (error) {
      if (stopped(error)) throw error;
      if (error?.status === 404 && !rows.length) return [];
      if (tries >= RETRY.length || (error?.status >= 400 && error.status < 500 && ![408, 429].includes(error.status))) throw error; // 거절(4xx)은 다시 물어도 같다
      const next = RETRY[tries++];
      size = Math.min(size, next.rows);
      await sleep(next.waitMs);
      continue;
    }
    tries = 0;
    for (const row of page) { if (table.drop && row && typeof row === 'object') delete row[table.drop]; rows.push(row); }
    if (page.length < size) return rows;
  }
}

/** 받을 것을 모두 읽는다: {date, kinds:[{key,label,tables:[{name,label,rows}]}], missing:[{kind,table}]}. onStep(끝난 표 수, 전체 표 수). */
export async function readRecords(rt, {onStep = () => {}, sleep} = {}) {
  const epoch = rt.session?.epoch?.();
  const plan = await rt.api(ENDPOINT, {singleFlight: false, timeoutMs: 60000});
  if (!plan?.ok || !Array.isArray(plan.kinds) || !plan.kinds.length) throw new Error('BAD_PLAN');
  const jobs = plan.kinds.flatMap(kind => kind.tables.map(table => ({kind, table})));
  let next = 0, done = 0, halt = null;
  onStep(0, jobs.length);
  await Promise.all(Array.from({length: Math.min(LANES, jobs.length)}, async () => {
    while (!halt && next < jobs.length) {
      const job = jobs[next++];
      try { job.rows = await readAll(rt, job.table, {sleep, epoch}); }
      catch (error) { if (stopped(error)) { halt = error; return; } job.failed = true; }
      onStep(++done, jobs.length);
    }
  }));
  if (halt) throw halt;
  return {
    date: plan.date,
    kinds: plan.kinds.map(kind => ({key: kind.key, label: word(kind.label), tables: jobs.filter(j => j.kind === kind && !j.failed).map(j => ({name: j.table.name, label: word(j.table.label), rows: j.rows}))})),
    missing: jobs.filter(j => j.failed).map(j => ({kind: word(j.kind.label), table: word(j.table.label)})),
  };
}

async function deflate(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
}
/** 읽기 → 묶기 → 내려받기. 답: {total, missing, files, empty}. 읽은 것이 하나도 없이 모두 실패하면 던진다. */
export async function saveRecordFile(rt, {onStep, sleep, save} = {}) {
  const got = await readRecords(rt, {onStep, sleep});
  const total = totalOf(got.kinds);
  if (got.missing.length && !total) throw new Error('READ_FAILED');
  if (!got.missing.length && !hasRecords(got.kinds)) return {total: 0, missing: [], files: 0, empty: true};
  const [{writeZipAsync}, {renderDoc}, {download}] = await Promise.all([
    import('./weekly-hwpx/zip.mjs'), import('./ed-render.mjs'), import('./note-board-export.js'),
  ]);
  // 본문 사진 자리에는 내 드라이브의 그 사진으로 가는 링크를 둔다(사진 자체는 담지 않는다).
  const docHtml = value => {
    try {
      const box = renderDoc(value);
      for (const spot of box.querySelectorAll('[data-ed-drive]')) if (DRIVE_ID.test(spot.dataset.edDrive)) { const link = document.createElement('a'); link.href = driveUrl(spot.dataset.edDrive); link.rel = 'noopener noreferrer'; link.textContent = '내 드라이브에서 보기'; spot.append(' ', link); }
      return box.outerHTML;
    } catch { return ''; }
  };
  const files = buildFiles({kinds: got.kinds, missing: got.missing, date: got.date, appName: APP_NAME, docHtml});
  const bytes = await writeZipAsync(files, {deflateRawAsync: deflate});
  (save || download)(bytes, zipFileName(APP_NAME, got.date, got.missing), 'application/zip');
  return {total, missing: got.missing, files: attachmentsOf(got.kinds).length, empty: false};
}
