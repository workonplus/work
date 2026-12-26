// [파일] 올리기 덩어리(기기 → 클라우드) — files.js에서 떼어 낸 모듈(docs/design/big-files-plan.md 4절 5번, FOLDER147 2026-12-26).
//   ① 화면 안 올리기: PC(고르기·끌어 놓기·붙여넣기·폴더째)·내 PC 문·앱이 못 맡는 폰. 이 탭이 파일을 쥐고 클라우드 자리로 5MB씩 직접 보낸다.
//   ② 폰 앱 뒤에서 올리기에 맡기기(요청 4226 ②): 이 폰 파일·폴더. 200개씩 나눈 한 무리(files-put-groups.mjs).
// files.js가 이 모듈을 부르고, 이 모듈은 files.js를 부르지 않는다. 화면 상태(state)와 그리기는 files.js가 주인이고 cx로 넘겨받는다.
// 지키는 것(FILES-통합 2-④, S49-33, 사용자 결정 H-3·H-4·H-6):
//   같은 이름은 한 번 묻기([그래도 하기] = 서버가 '이름 (2)'로 둘 다 둠), 200MB 넘으면 한 번 묻기, 한 파일 2GB까지.
//   파일은 서버를 거치지 않는다. 자리 주소는 그 한 건 응답에만 오고 이 탭 메모리에만 둔다. 끝나면 서버가 클라우드에 물어 맞춘 뒤 색인에 넣는다.
//   올리는 중 화면을 숨기면 그 자리에서 멈추고(작업표 '일시 정지'), 다시 보이면 쥐고 있던 파일로 남은 조각부터. 기기 저장 없음.
// 많은 파일(FOLDER147): 줄 서 있는 파일은 이 탭 메모리에만 있고, upload_open은 보낼 차례에 맞춰 하나씩(다음 하나만 미리) 연다 —
//   첫 파일이 바로 올라가고, 파일이 수천 개여도 요청이 몰리지 않고, 탭을 닫아도 서버에 버려진 줄이 쌓이지 않는다.
import {sendUpload} from './upload-send.mjs';
import {trackUpload, mountUploadRows} from './upload-progress.js'; // UI-올리기진행표시 ②: 기기 → 클라우드 올리기의 막대·%
import {putChunks, putDoneText, putReasonText, PUT_MAX, PUT_BIG} from './back-put-model.mjs';
import {createPutGroups} from './files-put-groups.mjs';
import {checkFileBase} from './file-rename-name.mjs';
import {notify} from './small-notice.js';
import {rowKey, mergeJobs, jobReason, sameNameAsk, bigAsk, writeErrorText, uploadPlan, upBig, upSameName, upPiece, upResultId, upStartText, UPLOAD_BIG_HOW, folderKey, xferPercent,
  treeDevKeptText} from './files-model.mjs';

const TRIES = 2;                 // 조각·요청 다시 시도 횟수(조각 보내기의 있던 규칙 그대로)
const GIVE_UP = 3;               // 연달아 이만큼 '잠깐 안 됨'으로 끝나면 남은 것을 더 두드리지 않고 [다시]로 남긴다
const APPLY_MS = 700;            // 올린 줄을 목록에 모아 입히는 간격(파일마다 큰 목록을 다시 그리지 않게)
const wait = ms => new Promise(r => setTimeout(r, ms));
const statusOf = e => Number(e?.status) || 0;
// 잠깐 안 되는 것(다시 시도할 것): 답이 없음(끊김·시간 초과)·408·429·5xx.
const softError = e => { const s = statusOf(e); return !['session_required', 'session_changed', 'aborted'].includes(e?.code) && (!s || s === 408 || s === 429 || s >= 500); };
const offline = () => globalThis.navigator?.onLine === false;

export function createUploads(cx) {
  const {PH, PC, FN, SOURCES, rt, appUp, codeOf} = cx;
  const up = {queue: [], cur: null, pumping: false, hiddenStop: false, tree: false, soft: 0, unsent: 0, waiting: false};
  const here = new Set();        // 이 탭이 연 기기 줄 id(메모리에만)
  const tried = new Set();       // 이 탭이 열려던 파일(이름·크기·받을 폴더) — 여는 도중 실패한 서버 줄을 '다른 때 올리다 멈춘 것'으로 알리지 않게
  let run = {total: 0, done: 0, failed: 0, bytes: 0, sent: 0, files: []};
  let fails = [], seq = 0;
  const triedKey = j => `${j.dest_source}:${j.dest_parent || ''}:${j.size_bytes}:${j.name}`;
  const busy = () => up.queue.length > 0;
  const api = (body, timeoutMs = 60000) => rt().api(FN, {method: 'POST', body, singleFlight: false, timeoutMs});

  // ── 올리는 줄 표시(공용 부품) ──
  // UI-올리기진행표시 ②: 이 탭이 보내는 기기 파일마다 공용 올리는 줄 하나(trackUpload). 맨 위 줄('올리는 중 n개 · 보낸 양/전체 · %')은
  // 이 화면 위쪽(data-fx-uprows), 다른 화면으로 가면 하단바 위 한 줄. %는 조각(5MB) 안에서도 브라우저가 실제로 보낸 양(upload-send.mjs).
  // ✕ = 그 줄 멈춤(전송 목록의 [멈춤]과 같은 서버 요청 — 멈춘 기기 줄은 이어 갈 수 없어 서버에서 끝내고 목록에서 뺀다, devDrop).
  mountUploadRows(cx.root?.querySelector('[data-fx-uprows]'), {compact: true, has: job => job.fxUp === true});
  function upJob(item) {
    if (item.job && !item.job.cancelled()) return item.job;
    const job = trackUpload({file: item.src, name: item.src.name, size: item.src.size});
    job.fxUp = true; item.job = job;
    job.signal.addEventListener('abort', () => { if (item.job === job && !item.letGo) { item.job = null; cx.jobsDo('job_pause', [item.id]); } }, {once: true});
    return job;
  }
  // 표시만 내린다(서버 줄은 그대로). 숨김·사람이 멈춤·실패 뒤.
  function upLetGo(item, how, why = '') {
    const job = item.job; if (!job) return;
    item.job = null;
    if (how === 'done') job.done();
    else if (how === 'failed') job.fail(why);
    else { item.letGo = true; job.cancel(); item.letGo = false; }
  }

  // ── 줄 서기·끝 ──
  // files를 줄에 세우고 바로 보내기 시작한다. 답 = 세운 수. group(폴더째 옮기기 묶음)·rows(files[i]의 원본 줄), devMove(낱개 옮기기: 파일 → {source, path}).
  function enqueue(files, dest, {devMove = null, group = null, rows = null} = {}) {
    if (!busy() && !up.pumping) run = {total: 0, done: 0, failed: 0, bytes: 0, sent: 0, files: []};
    files.forEach((f, i) => {
      const item = {key: ++seq, id: '', src: f, file: f, dest: {source: dest.source, parent: dest.parent || null}, group, move: devMove?.get(f) || null, job: null, sent: 0, code: '', why: ''};
      if (group) { group.left.add(item); group.rows.push(rows[i]); }
      up.queue.push(item);
      run.total++; run.bytes += Number(f.size) || 0;
    });
    cx.paintXfer();
    void pump();
    return files.length;
  }
  // 줄 하나의 끝. how: done · failed · cancelled(사람이 멈춤·다른 곳에서 끝냄).
  function settle(item, how) {
    const i = up.queue.indexOf(item);
    if (i < 0) return;
    up.queue.splice(i, 1);
    const size = Number(item.src.size) || 0;
    if (how === 'done') { run.done++; run.sent += size; up.soft = 0; run.files.push(item.src); void moved(item); }
    else if (how === 'failed') { run.failed++; run.files.push(item.src); fails.push(item); }
    else { run.total--; run.bytes -= size; }
    if (how !== 'done' && item.group) { item.group.failed = true; item.group.left.delete(item); void groupGone(item.group); }
    item.file = item.src;        // 읽어 둔 바이트는 놓는다([다시]는 처음 손잡이로 다시 읽는다)
    if (how === 'failed') { item.group = null; item.id = ''; item.opening = null; item.sent = 0; }
  }
  function failItem(item, code, why = '') { item.code = code; item.why = why; settle(item, 'failed'); }
  // 남은 것을 더 두드리지 않는다: 그대로 '못 올림'에 모아 [다시]로 한 번에 이어 갈 수 있게.
  function giveUp(code) { for (const item of [...up.queue]) failItem(item, code); }

  // ── 옮기기 원본 ──
  // 서버가 올린 파일을 맞춘 뒤(upload_done)에만 원본을 그 기기 휴지통으로(내 PC = 윈도우 휴지통, 이 폰 = 안드로이드 휴지통 — 폰 앱이 파일만 받음).
  async function moved(item) {
    if (item.group) { item.group.left.delete(item); await groupGone(item.group); return; }
    const it = item.move;
    if (!it) return;
    item.move = null;
    const {pc, phone} = cx, where = it.source === PC ? '내 PC' : '폰';
    try {
      if (it.source === PC) await pc.trash(it.path);
      else { const d = await phone.op({op: 'trash', paths: [it.path]}); if (!d?.ok || !d.count) throw new Error(d?.error || 'phone_write'); }
      const dir = it.source === PC ? cx.pcParent(it.path) : cx.phoneParent(it.path);
      await cx.phoneRefresh([dir], {source: it.source, gone: [rowKey({source: it.source, item_id: it.path})]});
    } catch (e) {
      notify(`올렸지만 ${where} 원본은 휴지통으로 보내지 못했어요`, {error: true, note: it.source === PC ? cx.errorText(codeOf(e)) : cx.phoneWriteText(e?.message, {del: phone.state.del === true}), record: false});
    }
  }
  // 폴더째 옮기기 묶음: 이 폴더 안 줄이 모두 서버에서 맞춰진 뒤에만 원본을 휴지통으로. 하나라도 못 했으면 원본 그대로(한 번 알림).
  const newGroup = source => ({source, left: new Set(), rows: [], failed: false, sealed: false, warned: false, trashed: false});
  async function groupGone(g) {
    if (!g.sealed || g.left.size || g.trashed) return;
    if (g.failed) {
      if (!g.warned) { g.warned = true; notify(treeDevKeptText(cx.devWhere(g.source)), {error: true, record: false}); }
      return;
    }
    g.trashed = true;
    if (!g.rows.length) return;
    let bad = g.rows.length;
    try { bad = await cx.trashOriginals(g.source, g.rows); } catch { /* 아래 한 줄 */ }
    await cx.phoneRefresh([...new Set(g.rows.map(r => r._at))], {source: g.source, gone: g.rows.map(rowKey)});
    if (bad) notify(`올렸지만 ${cx.devWhere(g.source)} 원본 ${bad}개는 휴지통으로 보내지 못했어요`, {error: true, record: false});
  }
  function seal(g) { g.sealed = true; void groupGone(g); }

  // ── 서버 부르기(다시 시도) ──
  // 인터넷이 끊겨 있으면 돌아올 때까지 기다린다(그동안 요청을 보내지 않음). 줄에서 빠지거나 화면이 숨으면 그만.
  async function online(item, scope) {
    if (!offline()) return;
    up.waiting = true; cx.paintXfer();
    while (offline() && alive(item, scope) && !up.hiddenStop) await wait(500);
    up.waiting = false; cx.paintXfer();
  }
  const alive = (item, scope) => cx.state.scope === scope && up.queue.includes(item);
  async function call(item, scope, body, {lost = null} = {}) {
    for (let tries = 0; ;) {
      try { return await api(body); } catch (e) {
        if (!softError(e) || !alive(item, scope) || up.hiddenStop) throw e;
        const was = offline();
        await online(item, scope);
        if (!alive(item, scope) || up.hiddenStop) throw e;
        // 답을 못 받았으면 서버는 했을 수 있다: 다시 보내기 전에 먼저 확인한다.
        if (lost && !statusOf(e)) { const d = await lost(); if (d) return d; }
        if (!was && ++tries > TRIES) throw e;
        await wait(1500 * Math.max(1, tries));
        if (!alive(item, scope) || up.hiddenStop) throw e;
      }
    }
  }
  // 여는 요청의 답을 못 받음: 0바이트 파일만 서버 작업표에서 방금 만들어졌는지 찾는다(서버가 여는 때 바로 만들므로 다시 열면 두 벌이 된다).
  //   그 밖의 파일은 찾아 잇지 않고 새로 연다 — 같은 이름·크기의 남의 줄(다른 탭·앞서 올린 것)을 이번 것으로 잘못 세면 올리지 않은 파일이 '보냄'이 되고
  //   옮기기는 원본까지 치운다. 여는 데 그친 줄에는 바이트가 없어 파일이 두 벌 되지 않고, 서버가 소식 없는 줄로 끝낸다.
  async function foundOpen(item) {
    if (Number(item.src.size) !== 0) return null;
    let d;
    try { d = await cx.edge('job_list'); } catch { return null; }
    const j = (Array.isArray(d?.jobs) ? d.jobs : []).find(x => x?.origin === 'device' && !here.has(x.id) && x.name === item.src.name && Number(x.size_bytes) === Number(item.src.size)
      && x.dest_source === item.dest.source && (x.dest_parent || null) === item.dest.parent && x.status === 'done'
      && Math.abs(Date.now() - Date.parse(x.created_at || '')) < 2 * 60 * 1000);
    return j ? {job: j} : null;
  }
  // 줄 하나 열기: 서버가 작업표 줄(기기 줄)과 이어 올리기 자리를 연다. 답: 'open'(id 있음, 0바이트면 made) · 'gone'(줄에서 빠짐) · 던짐.
  function open(item, scope) {
    return item.opening ||= (async () => {
      const f = item.src, dest = item.dest;
      tried.add(triedKey({dest_source: dest.source, dest_parent: dest.parent, size_bytes: Number(f.size), name: f.name}));
      // 앞서 답을 못 받은 적이 있으면(다음 것 미리 열기·숨김) 새로 열기 전에 먼저 찾는다.
      const d = (item.maybe && await foundOpen(item)) || await call(item, scope, {action: 'upload_open', confirm: true, to_source: dest.source, to: dest.parent, name: f.name, size: f.size,
        ...(f.type ? {mime: f.type} : {}), ...(upBig(f) ? {big: true} : {})}, {lost: () => foundOpen(item)});
      if (cx.state.scope !== scope) return 'gone';
      if (!d?.job?.id) throw new Error('upload_failed');
      item.id = d.job.id;
      here.add(item.id);
      // 이미 줄에서 빠졌으면(여는 사이 사람이 모두 멈춤) 방금 연 서버 줄도 멈춘다.
      if (!up.queue.includes(item)) { cx.jobsDo('job_pause', [item.id]); return 'gone'; }
      cx.setJobs(mergeJobs(cx.state.jobs, [d.job]));
      // 0바이트는 서버가 바로 만든다(보낼 조각 없음). 미리 연 것이면 제 차례에 '끝'으로 센다.
      if (d.job.status === 'done') { land(d); item.made = true; }
      return 'open';
    })().catch(e => { item.opening = null; if (!statusOf(e)) item.maybe = true; throw e; });
  }
  // 올린 줄을 목록에 입히기: 첫 줄은 바로, 이어지는 것은 APPLY_MS마다 모아서 한 번.
  const landing = {rows: [], at: 0, timer: null};
  function land(d) {
    if (Array.isArray(d?.changed)) landing.rows.push(...d.changed);
    if (landing.timer || !landing.rows.length) return;
    landing.timer = setTimeout(flush, Math.max(0, landing.at + APPLY_MS - Date.now()));
  }
  function flush() {
    clearTimeout(landing.timer); landing.timer = null; landing.at = Date.now();
    const changed = landing.rows.splice(0);
    if (changed.length) Promise.resolve(cx.applyWrite({changed, removed: []})).catch(() => { /* 다음 갱신이 맞춘다 */ });
  }

  // ── 차례로 하나씩 ──
  // 줄 맨 앞을 열고(아직이면) → 서버에 '보내는 중'으로 바꾸며 자리·이어 갈 곳을 받고(upload_resume — 처음이면 0) → 남은 조각을 보낸다. 그동안 다음 하나만 미리 연다.
  async function pump() {
    if (up.pumping) return;
    up.pumping = true;
    const scope = cx.state.scope;
    try {
      while (up.queue.length && cx.state.scope === scope && !up.hiddenStop) {
        const item = up.queue[0], file = item.src;
        let d;
        try {
          if (!item.id) {
            const how = await open(item, scope);
            if (cx.state.scope !== scope) return;
            if (how === 'gone' || up.queue[0] !== item || up.hiddenStop) continue;
          }
          if (item.made) { settle(item, 'done'); continue; }
          d = await call(item, scope, {action: 'upload_resume', confirm: true, id: item.id, name: file.name, size: file.size});
        } catch (e) {
          if (cx.state.scope !== scope) return;
          if (up.queue[0] !== item || up.hiddenStop) continue;
          upLetGo(item, 'stop');
          const soft = softError(e);
          failItem(item, statusOf(e) === 429 ? 'cloud_throttled' : soft ? 'cloud_unavailable' : 'upload_failed', soft ? '' : writeErrorText(codeOf(e)));
          if (soft && ++up.soft >= GIVE_UP) giveUp('cloud_unavailable');
          continue;
        }
        if (cx.state.scope !== scope) return;
        if (d?.job) cx.setJobs(mergeJobs(cx.state.jobs, [d.job]));
        if (!d?.upload) { land(d); settle(item, 'done'); continue; }
        const sending = upSend(item, d.upload, scope);
        const next = up.queue[1];
        if (next && !next.id) open(next, scope).catch(() => { /* 제 차례에 다시 연다 */ });
        const out = await sending;
        if (cx.state.scope !== scope) return;
        // 'stop' = 숨김(줄에 남겨 다시 보일 때 잇는다)·사람이 멈춤(이미 줄에서 빠짐). 'again' = 끊겼다 돌아옴: 서버에 어디까지 받았나 다시 묻고 잇는다.
        if (out === 'done') settle(item, 'done');
        else if (out === 'paused') settle(item, 'cancelled');
        else if (out === 'failed') {
          const {failCode: code, soft} = item; item.soft = false;
          failItem(item, code);
          if (code === 'no_space') giveUp('no_space');
          else if (!soft) up.soft = 0;
          else if (++up.soft >= GIVE_UP) giveUp(code);
        }
      }
    } finally {
      up.pumping = false; up.cur = null;
      // 도는 사이 로그인이 바뀌었으면(reset) 앞 사람 줄은 이미 비었다. 남은 것은 새로 세운 줄이라 이어서 돈다.
      if (up.queue.length) { if (!up.hiddenStop) void pump(); } else if (cx.state.scope === scope) { flush(); cx.queueEnded(); }
    }
  }
  async function upSend(item, slot, scope) {
    const out = await upSendPieces(item, slot, scope);
    upLetGo(item, out === 'done' ? 'done' : out === 'failed' ? 'failed' : 'stop', out === 'failed' ? jobReason(item.failCode || 'upload_failed') : '');
    return out;
  }
  // 조각 보내기. 'done'·'failed' = 이 줄 끝, 'stop' = 멈춤(숨김·사람이 멈춤), 'paused' = 다른 곳에서 멈춤, 'again' = 자리를 다시 물어 이어 감.
  async function upSendPieces(item, slot, scope) {
    const fail = async (code, soft = false) => {
      item.failCode = code; item.soft = soft;
      try { const v = await rt().api(FN, {method: 'POST', body: {action: 'upload_progress', confirm: true, id: item.id, error: code}, singleFlight: false, timeoutMs: 30000}); if (v?.job) cx.setJobs(mergeJobs(cx.state.jobs, [v.job])); } catch { cx.loadJobs(); }
      return 'failed';
    };
    const ctrl = new AbortController();
    up.cur = {item, ctrl};
    // S53-8: 폴더째 올리기의 내 PC·이 폰 파일은 보낼 차례가 되어서야 바이트를 읽는다(upStub). 그사이 바뀌었으면(크기 다름) 이 줄은 못 함.
    if (item.file?.load) {
      try {
        const f = await item.file.load();
        if (f.size !== item.file.size) throw new Error('changed');
        item.file = f;
      } catch { return ctrl.signal.aborted ? 'stop' : fail('upload_failed'); }
      if (ctrl.signal.aborted) return 'stop';
    }
    const file = item.file, size = file.size;
    // 끝 맞추기: 서버가 클라우드에 직접 물어(받을 폴더·크기·이 줄을 연 뒤 만들어짐) 맞으면 '끝'으로 하고 그 줄을 목록에 넣는다. r = 마지막 조각의 답(없으면 서버가 이름·자리로 찾는다).
    //   맞지 않으면(409 upload_mismatch) 던진다. 목록 고치기는 덧붙임이라 그 실패로 '올리지 못함'이 되지 않는다(파일은 이미 들어갔다).
    const finish = async r => {
      const d = await rt().api(FN, {method: 'POST', body: {action: 'upload_done', confirm: true, id: item.id, ...(upResultId(r) ? {item_id: upResultId(r)} : {})}, singleFlight: false, timeoutMs: 60000});
      if (d?.job) cx.setJobs(mergeJobs(cx.state.jobs, [d.job]));
      land(d);
      return 'done';
    };
    // FILES-천개넘는폴더 ②: 마지막 조각을 보낸 뒤의 실패(답이 끊김·자리가 이미 끝남·다시 보낸 조각을 거절)는 '못 올림'이 아닐 수 있다 — 파일은 들어갔는데 답만 못 받은 것.
    //   그때는 실패로 알리기 전에 서버에 한 번 묻고(끝 맞추기), 들어가 있으면 '끝'. 아니면(진짜 실패) 지금처럼 실패. 다시 올려도 같은 파일이 둘이 되지 않는다.
    let lastTried = false;
    const landedOr = async (code, soft) => {
      if (lastTried) { try { return await finish(null); } catch { /* 들어가지 않았다 */ } }
      return fail(code, soft);
    };
    let off = Math.max(0, Number(slot.offset) || 0), tries = 0;
    const job = upJob(item);
    job.signal.addEventListener('abort', () => ctrl.abort(), {once: true});
    item.sent = off;
    job.progress({loaded: off, total: size, phase: 'sending'});
    for (;;) {
      const piece = upPiece(off, size, Number(slot.chunk) || 5 * 1024 * 1024);
      if (!piece) return fail('upload_failed');
      let res;
      try {
        // 조각 하나를 실제 보낸 양을 알리며 보낸다(XMLHttpRequest — 기본으로 로그인 정보·쿠키를 싣지 않는다). 마지막 조각을 다 보낸 뒤만 '마무리 중…'.
        const last = piece.end >= size, base = piece.start;
        if (last) lastTried = true;
        const r = await sendUpload(slot.url, {method: 'PUT', headers: {'Content-Range': `bytes ${piece.start}-${piece.end - 1}/${size}`},
          body: file.slice(piece.start, piece.end), size: piece.end - piece.start, timeoutMs: 0, signal: ctrl.signal,
          onProgress: p => { item.sent = base + (Number(p.loaded) || 0); job.progress({loaded: item.sent, total: size, phase: last && p.phase === 'finishing' ? 'finishing' : 'sending'}); }});
        res = {status: r.status, json: async () => JSON.parse(r.text)};
      } catch {
        if (ctrl.signal.aborted) return 'stop';
        // 인터넷이 끊긴 것이면 돌아올 때까지 기다렸다가 어디까지 받았나부터 다시 묻는다(횟수를 세지 않음).
        if (offline()) { await online(item, scope); return ctrl.signal.aborted ? 'stop' : 'again'; }
        // 마지막 조각의 답이 끊겼으면 같은 조각을 다시 보내기 전에 먼저 묻는다(이미 들어갔으면 다시 보낸 조각은 거절된다).
        if (lastTried) { try { return await finish(null); } catch { if (ctrl.signal.aborted) return 'stop'; } }
        if (++tries <= TRIES) { await wait(1500 * tries); if (ctrl.signal.aborted) return 'stop'; continue; }
        return fail('upload_failed', true);
      }
      if (ctrl.signal.aborted) return 'stop';
      if (res.status === 308 || res.status === 202) {
        off = piece.end; tries = 0;
        let v = null;
        try { v = await rt().api(FN, {method: 'POST', body: {action: 'upload_progress', confirm: true, id: item.id, sent: off}, singleFlight: false, timeoutMs: 30000}); } catch { /* 진행 알림은 덧붙임: 다음 조각 때 다시 */ }
        if (ctrl.signal.aborted) return 'stop';
        if (v?.job && v.job.status !== 'running') { cx.setJobs(mergeJobs(cx.state.jobs, [v.job])); return 'paused'; }
        if (v?.job) cx.setJobs(mergeJobs(cx.state.jobs, [v.job]));
        continue;
      }
      if (res.status === 200 || res.status === 201) {
        let r = null; try { r = await res.json(); } catch { /* 몸통을 못 읽으면 서버가 이름·자리로 찾는다 */ }
        // 끝 맞추기 요청이 끊기면(서버가 '맞지 않음'이라고 답한 것이 아니면) 한 번 더 묻는다 — 파일은 이미 들어가 있다.
        try { return await finish(r); } catch (e) {
          if (e?.status !== 409) { await wait(1500); try { return await finish(r); } catch { /* 아래에서 실패로 */ } }
          return fail('upload_failed');
        }
      }
      if ((res.status === 429 || res.status >= 500) && res.status !== 507 && ++tries <= TRIES) { await wait(2000 * tries); if (ctrl.signal.aborted) return 'stop'; continue; }
      return landedOr(res.status === 404 || res.status === 410 ? 'session_expired' : res.status === 507 ? 'no_space' : res.status === 429 || res.status === 503 ? 'cloud_throttled' : 'upload_failed',
        res.status === 429 || (res.status >= 500 && res.status !== 507));
    }
  }

  // ── 멈춤·숨김·닫기 ──
  // 사람이 멈춤(ids 없으면 모두). 답 = 아직 서버에 열지 않은 채 줄에서 뺀 수.
  function cancel(ids) {
    const hit = up.queue.filter(q => !ids || (q.id && ids.includes(q.id)));
    if (up.cur && hit.includes(up.cur.item)) up.cur.ctrl.abort();
    for (const item of hit) settle(item, 'cancelled');
    return hit.filter(q => !q.id).length;
  }
  // 화면을 숨기거나 닫을 때: 지금 조각을 멈추고 서버 줄을 '일시 정지'로(닫히는 화면에서도 가도록 keepalive). 줄은 메모리에 남는다.
  function stop() {
    if (!busy()) return;
    up.hiddenStop = true;
    up.cur?.ctrl.abort();
    const ids = up.queue.map(q => q.id).filter(Boolean);
    const r = rt(), token = r?.session?.read?.()?.access_token;
    if (!token || !ids.length) return;
    try {
      fetch(r.config.url + FN, {method: 'POST', keepalive: true, cache: 'no-store', headers: {apikey: r.config.key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'},
        body: JSON.stringify({action: 'job_pause', confirm: true, ids: [...new Set(ids)].slice(0, 200)})}).catch(() => {});
    } catch { /* 닫히는 중: 서버가 3분 뒤 멈춤으로 바꾼다 */ }
  }
  // 다시 보일 때: 쥐고 있던 파일로 남은 조각부터.
  function show() {
    if (!up.hiddenStop) return;
    up.hiddenStop = false;
    if (busy()) void pump();
  }
  // PC는 탭을 닫으면 이 탭이 쥔 파일을 잃는다: 올리는 중(폴더를 펼치는 중 포함)에만 브라우저가 한 번 묻는다.
  globalThis.window?.addEventListener?.('beforeunload', e => { if (busy() || up.tree) { e.preventDefault(); e.returnValue = ''; } });
  function reset() {
    up.cur?.ctrl.abort();
    for (const item of up.queue) upLetGo(item, 'stop');
    up.queue = []; up.hiddenStop = false; up.tree = false; up.soft = 0; up.unsent = 0; up.waiting = false;
    fails = []; run = {total: 0, done: 0, failed: 0, bytes: 0, sent: 0, files: []};
    landing.rows = []; clearTimeout(landing.timer); landing.timer = null;
    groups.clear();
  }

  // ── 진행·못 올린 것(전송 줄·전송 목록) ──
  // 지금 한 번에 올리는 것 전체: 아직 열지 않은 파일까지 센 'n/전체'.
  function strip() {
    if (!busy()) return null;
    const cur = up.queue[0], sent = run.sent + Math.min(cur.sent || 0, Number(cur.src.size) || 0);
    return {total: run.total, ended: run.done + run.failed, percent: run.bytes > 0 ? Math.min(100, Math.floor(sent / run.bytes * 100)) : xferPercent(run.done + run.failed, run.total),
      name: up.waiting ? '인터넷 연결을 기다리고 있어요' : cur.src.name, waiting: up.queue.filter(q => !q.id).length};
  }
  // 못 올린 것 = 전송 목록의 '실패' 줄(이 탭 메모리). 파일을 이 탭이 쥐고 있어 다시 고르지 않고 [다시]로 그것만 보낸다.
  //   앱이 받지 않은 남은 묶음(blocked)도 한 줄로 — [다시]는 이어 맡기기, [취소]는 남은 것을 그만두기(옮기기면 폰 원본은 그대로).
  const blockedRows = () => groups.list().filter(g => g.blocked).map(g => ({id: 'up:' + groupKey(g), local: true, origin: 'phone', kind: g.mode, name: `파일 ${groups.rest(g)}개`, size_bytes: 0, is_folder: false,
    status: 'failed', error_code: '', why: '폰 앱에 맡기지 못했어요', dest_source: g.items[0].source, dest_parent: null, created_at: ''}));
  const groupKey = g => g.key ||= 'g' + (++seq);
  const failRows = () => [...blockedRows(), ...fails.map(q => ({id: 'up:' + q.key, local: true, origin: q.ph ? 'phone' : 'device', kind: q.move ? 'move' : 'copy', name: q.src.name, size_bytes: Number(q.src.size) || 0, is_folder: false,
    status: 'failed', error_code: q.code, why: q.why, dest_source: q.dest.source, dest_parent: q.dest.parent, created_at: ''}))];
  const isLocal = id => String(id).startsWith('up:');
  function takeFails(ids) {
    const want = ids ? new Set(ids) : null, out = fails.filter(q => !want || want.has('up:' + q.key));
    fails = fails.filter(q => !out.includes(q));
    return out;
  }
  const blockedOf = ids => groups.list().filter(g => g.blocked && (!ids || ids.includes('up:' + groupKey(g))));
  function retry(ids) {
    const list = takeFails(ids);
    for (const g of blockedOf(ids)) void groups.retry(g).then(() => { cx.paintXfer(); cx.paintJobs(); return settleGroup(g); });
    // 폴더째 옮기기였던 것은 원본을 그대로 둔다고 이미 알렸으므로 복사로만 다시 보낸다(item.group은 끝날 때 뗐다).
    const web = list.filter(q => !q.ph), ph = list.filter(q => q.ph);
    if (web.length) {
      if (!busy() && !up.pumping) run = {total: 0, done: 0, failed: 0, bytes: 0, sent: 0, files: []};
      up.soft = 0;
      for (const q of web) {
        up.queue.push({...q, key: ++seq, file: q.src, id: '', opening: null, job: null, sent: 0, code: '', why: '', failCode: '', soft: false, maybe: false, made: false});
        run.total++; run.bytes += Number(q.src.size) || 0;
      }
      void pump();
    }
    for (const mode of ['copy', 'move']) {
      const items = ph.filter(q => (q.move ? 'move' : 'copy') === mode).map(q => q.ph);
      if (items.length) void handAgain(items, mode);
    }
    cx.paintXfer(); cx.paintJobs();
  }
  const dropFails = ids => { const n = takeFails(ids).length; for (const g of blockedOf(ids)) { groups.drop(g); void settleGroup(g); } cx.paintXfer(); cx.paintJobs(); return n; };

  // ── 고르기·묻기 ──
  // 올릴 파일 고르기(고르기·끌어 놓기·이 폰에서 올리기 공용): 못 올리는 것은 알리고, 받을 폴더에 같은 이름·200MB 넘는 것은 묻는다.
  //   files = File 또는 {name, size, type} 칸(APP-뒤에서올리기 ② — 바이트 없이 묻기만). 답 = {go, skipped} 또는 null(고를 것 없음·창을 닫음·화면이 바뀜).
  //   수 한도는 없다(FOLDER147). skipped = 못 올리는 것(이름·2GB) + 사람이 건너뛴 것 — 시작 알림이 덮어도 빠진 수가 남게(FIX4561b).
  async function upChoose(files, dest) {
    const plan = uploadPlan(files, n => checkFileBase(n).ok);
    if (!plan.ok.length) { if (plan.blocked.length) notify(plan.reason, {error: true, record: false}); return null; }
    if (plan.blocked.length) notify(plan.blocked[0].reason, {error: true, record: false});
    const scope = cx.state.scope;
    let destRows = [];
    try { const v = await cx.folderRowsNow(dest.source, dest.parent, plan.ok); destRows = Array.isArray(v) ? v : []; } catch { /* 모르면 묻지 않고 서버가 번호를 붙인다 */ }
    const same = new Set(upSameName(plan.ok, destRows)), bigs = plan.ok.filter(upBig).length;
    const go = [];
    let sameAll = null, bigAll = null, skipped = plan.blocked.length;
    for (const f of plan.ok) {
      if (same.has(f)) {
        let c = sameAll;
        if (!c) {
          const res = await cx.ask({name: f.name, text: sameNameAsk('up'), go: '그래도 하기', many: same.size > 1});
          if (res.closed) return null;
          c = res.choice; if (res.all) sameAll = c;
        }
        if (c === 'skip') { skipped++; continue; }
      }
      if (upBig(f)) {
        let c = bigAll;
        if (!c) {
          const res = await cx.ask({name: f.name, text: bigAsk({size_bytes: f.size}, 'up'), note: UPLOAD_BIG_HOW, go: '그래도 업로드', many: bigs > 1});
          if (res.closed) return null;
          c = res.choice; if (res.all) bigAll = c;
        }
        if (c !== 'go') { skipped++; continue; }
      }
      go.push(f);
    }
    if (cx.state.scope !== scope) return null;
    return {go, skipped};
  }
  let choosing = false;
  async function uploadFiles(files, dest, {devMove = null} = {}) {
    if (!dest?.source || !SOURCES.includes(dest.source)) return;
    if (choosing || cx.state.ask || cx.state.busy) { notify('다른 일을 묻는 중이에요. 끝난 뒤 다시 해 주세요.', {record: false}); return; }
    const scope = cx.state.scope;
    choosing = true;
    let pick;
    try { pick = await upChoose(files, dest); } finally { choosing = false; }
    if (!pick || cx.state.scope !== scope) return;
    const {go, skipped} = pick;
    if (!go.length) { if (skipped) notify(`${skipped}개 건너뜀`, {record: false}); return; }
    notify(upStartText(enqueue(go, dest, {devMove})), {note: skipped ? `${skipped}개 건너뜀` : '', record: false});
  }

  // ── 이 폰 → 클라우드: 폰 앱 뒤에서 올리기(APP-뒤에서올리기 ②) ──
  const groups = createPutGroups({put: p => appUp.put(p), puts: () => appUp.puts(), seen: id => appUp.putSeen(id), ready: () => appUp.ready()});
  async function putReady() {
    if (!appUp.usable) return false;
    let on = await appUp.ready();
    if (!on && appUp.canLogin()) on = await appUp.login();
    return !!on && appUp.canPut();
  }
  // 앱이 남은 것을 받지 않음: 버리지 않고 이 화면이 쥐고 있다가 [다시]로 이어 맡긴다.
  function blockedNotice(g, head) {
    const rest = groups.rest(g);
    notify(`${head} · 남은 ${rest}개는 폰 앱에 맡기지 못했어요`, {error: true, record: false,
      note: `${putReasonText(g.blocked === 'permission' ? 'permission' : 'internal')}${g.mode === 'move' ? ' · 폰 원본은 그대로예요' : ''}`,
      actions: [{label: '다시', run: ({close}) => { close(); void groups.retry(g).then(() => { cx.paintXfer(); return settleGroup(g); }); }}]});
  }
  const startNote = (g, skipped) => [groups.rest(g) ? putStartRest(groups.rest(g)) : '', skipped ? `${skipped}개 건너뜀` : ''].filter(Boolean).join(' · ');
  const putStartRest = rest => `한꺼번에 다 맡기지 못해 뒤 ${rest}개는 앞의 것이 끝나는 대로 이어 맡겨요. 그때까지 앱을 닫지 마세요`;
  // 이 폰 파일을 폰 앱 뒤에서 올리기에 맡긴다. 답 = 맡겼거나 사람이 그만둠(true) / 앱이 못 맡음(false → 부른 곳이 지금 길로).
  //   물을 것(같은 이름·200MB 넘음)은 지금 길과 같은 창(upChoose)으로, 파일 대신 이름·크기만 든 칸으로 묻는다.
  //   옮기기: 앱이 올렸다고 알려 준 파일만 이 화면이 보일 때 원본을 폰 휴지통으로(settleGroup — 지금 길과 같은 trashOriginals).
  async function putHand(files, dest, mode) {
    if (!dest?.source || !SOURCES.includes(dest.source) || choosing || cx.state.ask || cx.state.busy) return false;
    if (!await putReady() || !putChunks(files, dest)) return false;
    const scope = cx.state.scope;
    choosing = true;
    let pick;
    try { pick = await upChoose(files.map(r => ({name: r.name, size: Number(r.size_bytes), type: r.mime || '', row: r})), dest); } finally { choosing = false; }
    if (cx.state.scope !== scope || !pick) return true;
    if (!pick.go.length) { if (pick.skipped) notify(`${pick.skipped}개 건너뜀`, {record: false}); return true; }
    const chunks = putChunks(pick.go.map(f => f.row), dest);
    const r = chunks ? await groups.start({mode, chunks}) : {ok: false, error: 'bad'};
    if (cx.state.scope !== scope) return true;
    if (!r.ok) {
      notify(`폰 앱에 맡기지 못했어요(${putReasonText(r.error === 'permission' ? 'permission' : 'internal')})`, {error: true, note: '다시 해 주세요', record: false});
      return true;
    }
    handed(r.group, pick.skipped);
    return true;
  }
  function handed(g, skipped = 0) {
    cx.paintXfer();
    const verb = g.mode === 'move' ? '옮기기' : '업로드', n = g.total - groups.rest(g);
    if (g.blocked) blockedNotice(g, `클라우드로 ${n}개 ${verb} 시작`);
    else notify(`클라우드로 ${g.total}개 ${verb} 시작 · 앱을 나가도 이어 올려요`, {note: startNote(g, skipped), record: false});
    void settleGroup(g);         // 맡기는 사이 이미 끝났으면 바로 끝 처리
  }
  async function handAgain(items, mode) {
    const chunks = [];
    for (let i = 0; i < items.length; i += PUT_MAX) chunks.push(items.slice(i, i + PUT_MAX));
    const r = await putReady() ? await groups.start({mode, chunks}) : {ok: false};
    if (r.ok) { handed(r.group); return; }
    addPhoneFails(items, mode, 'internal');
    notify('폰 앱에 맡기지 못했어요', {error: true, note: '전송 목록에서 [다시]를 눌러 주세요', record: false});
  }
  // 폴더째(treeUp): 만든 클라우드 하위 폴더(parentOf(r._at))로 안의 폰 파일을 한 무리로 맡긴다(200개가 넘으면 나눠서 — 옮기기 원본은 모두 올라간 뒤에만, files-put-groups.mjs).
  //   답 = {ok, note, blocked}. ok가 아니면 부른 곳이 지금 길로.
  async function putTree(mode, rows, dest, parentOf) {
    if (!await putReady()) return {ok: false};
    const chunks = putChunks(rows, dest, r => parentOf(r._at));
    if (!chunks) return {ok: false};
    const r = await groups.start({mode, tree: true, chunks});
    if (!r.ok) return {ok: false};
    r.group.hold = true; // 부른 곳이 시작 알림을 낸 뒤(after)에만 끝을 반영한다 — 그사이 끝난 무리의 '못 올렸어요'가 늦게 뜬 시작 알림에 덮이지 않게
    cx.paintXfer();
    return {ok: true, note: startNote(r.group, 0), after: () => { r.group.hold = false; if (r.group.blocked) blockedNotice(r.group, `파일 ${r.group.total - groups.rest(r.group)}개 업로드 시작`); void settleGroup(r.group); }};
  }
  // 앱이 올리기 묶음 상태를 알릴 때마다(올리는 중·끝남·멈춤) 전송 줄을 다시 그리고, 무리가 끝나면 한 번만 알린 뒤 클라우드 목록을 맞춘다.
  //   이 화면이 보일 때만 끝을 반영한다(다른 화면이면 돌아왔을 때 — shown()). 다음 묶음 맡기기(note)는 다른 화면에서도 이어진다.
  async function putChanged(job) {
    if (!cx.root) return;
    const g = await groups.note(job);
    cx.paintXfer();
    if (g) await settleGroup(g); else orphanSoon();
  }
  async function settleGroup(g) {
    if (!cx.visible() || g.closed || g.hold) return;
    if (g.settling) { g.again = true; return; }
    g.settling = true;
    try {
      const st = groups.state(g);
      if (st === 'run') return;
      const v = groups.view(g), key = `${st}:${v.left}:${v.failed}`;
      if (g.told === key) return;
      g.told = key;
      const scope = cx.state.scope, gone = groups.take(g);
      let kept = 0;
      if (gone.length) {
        try { kept = await cx.trashOriginals(PH, gone.map(path => ({item_id: path}))); } catch { kept = gone.length; }
        await cx.phoneRefresh([...new Set(gone.map(cx.phoneParent))].slice(0, 20), {gone: gone.map(path => rowKey({source: PH, item_id: path}))});
      }
      if (cx.state.scope !== scope) return;
      if (st === 'blocked') { blockedNotice(g, `클라우드로 ${v.done}개 올렸어요`); return; }
      const t = putDoneText(v, {kept});
      if (st === 'stopped') { notify(t.text, {error: t.error, note: t.note, record: false}); return; }
      g.closed = true;
      if (v.failed > 0) await findFailed(g, v);
      groups.finish(g);
      notify(t.text, {error: t.error, note: t.note, record: false, ...(v.failed > 0 ? {actions: [{label: '전송 목록', run: ({close}) => { close(); cx.openJobs(); }}]} : {})});
      if (v.done > 0) cx.sync({reason: 'put'});
      cx.paintXfer(); cx.paintJobs();
    } finally {
      g.settling = false;
      if (g.again) { g.again = false; void settleGroup(g); }
    }
  }
  // 못 올린 폰 파일 찾기: 앱은 개수와 첫 까닭만 알려 준다. 낱개 옮기기는 앱이 준 '올린 목록'을 빼고, 그 밖은 받을 폴더에 없는 이름으로 가려낸다(폴더마다 한 번씩 차례로).
  async function findFailed(g, v) {
    let miss = [];
    if (g.mode === 'move' && !g.tree) miss = g.items.filter(x => !g.taken.has(x.path));
    else {
      const by = new Map();
      for (const x of g.items) { const k = folderKey(x.source, x.to || null); if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
      for (const list of by.values()) {
        try {
          const rows = list.map(x => ({name: x.path.slice(x.path.lastIndexOf('/') + 1), x}));
          const have = new Set(upSameName(rows, await cx.folderRowsNow(list[0].source, list[0].to || null, rows)));
          miss.push(...rows.filter(r => !have.has(r)).map(r => r.x));
        } catch { /* 못 읽은 폴더는 이름을 모른다(알림의 개수에는 들어 있다) */ }
      }
    }
    addPhoneFails(miss, g.mode === 'move' && !g.tree ? 'move' : 'copy', miss.length === 1 ? v.first : v.first && `first:${v.first}`);
  }
  function addPhoneFails(items, mode, code) {
    const why = String(code || '').startsWith('first:') ? `올리지 못했어요 · 첫 까닭: ${putReasonText(code.slice(6))}` : putReasonText(code);
    for (const x of items) fails.push({key: ++seq, ph: {path: x.path, size: x.size, source: x.source, ...(x.to ? {to: x.to} : {}), ...(x.size > PUT_BIG ? {big: true} : {})}, move: mode === 'move', group: null, code: '', why,
      src: {name: x.path.slice(x.path.lastIndexOf('/') + 1), size: x.size}, dest: {source: x.source, parent: x.to || null}});
    cx.paintXfer(); cx.paintJobs();
  }
  // 이 화면이 모르는 묶음(앱을 닫았다 열었거나 새로 고침): 도는 것이 다 끝난 뒤 한 번에 합쳐 알린다(묶음마다 알리지 않음).
  //   옮기기 원본은 앱이 moved를 실은 묶음(한 묶음에 다 들어간 것·낱개 옮기기)만. 나눠 맡긴 폴더째 옮기기는 복사+whole이라 원본을 치우지 않는다.
  let orphanTimer = null, orphanBusy = false;
  const orphanTold = new Set();
  const orphans = () => appUp.puts().filter(j => !groups.of(j.id));
  function orphanSoon() { clearTimeout(orphanTimer); orphanTimer = setTimeout(() => { void orphanEnd(); }, 80); }
  async function orphanEnd() {
    if (!cx.root || !cx.visible()) return;
    if (orphanBusy) { orphanSoon(); return; }
    const all = orphans();
    if (!all.length || all.some(j => j.state === 'run')) return;
    orphanBusy = true;
    try {
      // 나눠 맡긴 폴더째 옮기기의 남은 묶음(복사+whole)과 그 밖은 말이 달라 따로 합친다.
      for (const list of [all.filter(j => j.mode === 'copy' && j.whole), all.filter(j => j.mode === 'copy' && !j.whole), ...all.filter(j => j.mode === 'move').map(j => [j])]) {
        if (!list.length) continue;
        const m = cx.putMerge(list), key = `${list.map(j => j.id).join(',')}:${m.state}:${m.left}`;
        if (orphanTold.has(key)) continue;
        orphanTold.add(key);
        const gone = list.filter(j => j.state === 'done' && j.mode === 'move').flatMap(j => j.moved);
        let kept = 0;
        if (gone.length) {
          try { kept = await cx.trashOriginals(PH, gone.map(path => ({item_id: path}))); } catch { kept = gone.length; }
          await cx.phoneRefresh(m.dirs, {gone: gone.map(path => rowKey({source: PH, item_id: path}))});
        }
        const t = putDoneText(m, {kept});
        notify(t.text, {error: t.error, note: t.note, record: false});
        for (const j of list) if (j.state === 'done') appUp.putSeen(j.id);
        if (m.done > 0) cx.sync({reason: 'put'});
      }
      cx.paintXfer();
    } finally { orphanBusy = false; }
  }
  appUp.onPut(putChanged);
  // [파일]로 돌아왔을 때: 다른 화면에 있는 동안 끝난 무리를 반영한다.
  async function shown() {
    if (!appUp.usable) return;
    if (await appUp.ready()) groups.lost();
    for (const g of groups.list()) { g.hold = false; await settleGroup(g); }
    orphanSoon();
  }

  return {
    enqueue, uploadFiles, upChoose, putHand, putTree, putReady, newGroup, seal, cancel, stop, show, reset, strip, busy, failRows, retry, dropFails, isLocal, shown,
    ours: id => up.queue.some(q => q.id === id),
    here: id => here.has(id),
    tried: j => tried.has(triedKey(j)),
    tally: () => { const t = {done: run.done, failed: run.failed, files: run.files}; run = {total: 0, done: 0, failed: 0, bytes: 0, sent: 0, files: []}; return t; },
    // 폴더를 읽고 받을 곳에 폴더를 만드는 동안(treeUp) — 한 번에 하나만(두 번 눌러도 같은 폴더가 두 벌 생기지 않게), 탭을 닫으려 하면 묻는다.
    treeStart() { if (up.tree) return false; up.tree = true; return true; },
    treeEnd() { up.tree = false; },
    putViews: () => [...groups.list().map(g => groups.view(g)), ...orphans()]
  };
}

// ── PC 폴더째 고르기([업로드] ▸ 폴더째 업로드) ──
// 자료실 [폴더째 업로드]와 같은 고르기(input webkitdirectory). 못 하는 기기(폰 크기·웹뷰·옛 브라우저)에는 줄이 없다.
const DIR_PICK = typeof document !== 'undefined' && 'webkitdirectory' in document.createElement('input');
export const canPickFolder = () => DIR_PICK && !/Android|iPhone|iPad|KPTUAndroid/i.test(navigator.userAgent) && !matchMedia('(max-width: 760px)').matches;
// 고른 파일들(webkitRelativePath '회의/2026/안.hwp') → 끌어 놓은 폴더와 같은 모양의 폴더 줄. 빈 하위 폴더는 브라우저가 알려 주지 않는다.
//   답: [{name, item_id, tree:{folders, files}}] — treeUp이 끌어 놓은 폴더(dropWalk)와 같은 길로 보낸다.
export function pickedTrees(files, source) {
  const roots = new Map();
  for (const file of files || []) {
    const parts = String(file.webkitRelativePath || '').split('/').filter(Boolean);
    if (parts.length < 2) continue;
    const top = '/' + parts[0];
    if (!roots.has(top)) roots.set(top, {source, item_id: top, name: parts[0], is_folder: true, tree: {folders: [], files: []}, seen: new Set([top])});
    const r = roots.get(top);
    let at = top;
    for (const name of parts.slice(1, -1)) {
      const id = `${at}/${name}`;
      if (!r.seen.has(id)) { r.seen.add(id); r.tree.folders.push({source, item_id: id, name, is_folder: true, _at: at}); }
      at = id;
    }
    r.tree.files.push({source, item_id: `${at}/${file.name}`, name: file.name, is_folder: false, size_bytes: file.size, mime: file.type || '', file, _at: at});
  }
  // 위 폴더부터 만들도록 깊이 차례로.
  return [...roots.values()].map(({seen, ...r}) => ({...r, tree: {files: r.tree.files, folders: r.tree.folders.map((f, i) => [f, i]).sort((a, b) => a[0].item_id.split('/').length - b[0].item_id.split('/').length || a[1] - b[1]).map(x => x[0])}}));
}
export const PICK_EMPTY = '폴더에 올릴 파일이 없어요';
