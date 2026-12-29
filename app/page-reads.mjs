// SPEEDNAV(요청 4488, 12/20): 여러 쪽으로 나눠 받는 목록 읽기 한 곳(노트·자료·폴더 연결·조직 기록 등).
// 전에는 화면마다 한 쪽을 받은 뒤에야 다음 쪽을 물어, 글이 많은 사람일수록 쪽 수만큼 기다림이 이어졌다(노트 13쪽 = 앞뒤로 5번 + 연결 4번).
// 첫 쪽이 꽉 찼을 때만 다음 쪽들을 함께 묻는다(4개 → 그 뒤 LANES개씩 — 작은 목록에 빈 쪽을 많이 묻지 않게). 이 앱을 켠 동안 한 번 센 쪽 수는 메모리에 두고(key), 다음 읽기는 그만큼을 처음부터 함께 묻는다.
// 쪽 차례 그대로 붙이고 덜 찬 쪽이 끝이다. 하나라도 실패하면 전체가 실패다(일부만 보이지 않게). 기기에 남기지 않는다.
export const LANES = 8;
const known = new Map();
// 줄 목록이 아닌 답(빈 답 등)을 빈 쪽으로 보는 읽기(자료실)용.
export const listOf = rows => Array.isArray(rows) ? rows : [];
// lanes: 첫 물음에 함께 물을 쪽 수(여러 쪽일 것을 아는 목록 — 기본 1). 한 번 센 뒤에는 센 만큼만 묻는다.
// read(offset) → 그 쪽의 줄들. onPage(rows, 쪽 번호): 쪽이 오는 대로(차례는 보장하지 않음) — 그 쪽 줄에 딸린 것을 곧바로 이어 묻는 데 쓴다.
export async function readPages(read, {size, key = '', max = Infinity, onPage = null, lanes: first = 1} = {}) {
  const out = [];
  let lanes = Math.max(1, Math.min(LANES, (key && known.get(key)) || first));
  for (let page = 0;;) {
    const got = await Promise.all(Array.from({length: lanes}, async (_, i) => {
      const rows = await read((page + i) * size);
      if (!Array.isArray(rows)) throw new Error('목록을 읽지 못했어요.');
      if (rows.length) onPage?.(rows, page + i);
      return rows;
    }));
    for (let i = 0; i < got.length; i++) {
      out.push(...got[i]);
      if (got[i].length < size || out.length >= max) { if (key) known.set(key, page + i + 1); return out; }
    }
    page += lanes; lanes = page === 1 ? 4 : LANES;
  }
}
// 서버는 limit를 더 크게 적어도 한 번에 이만큼만 준다(넘는 줄은 말없이 빠진다). 그래서 1,000줄이 넘을 수 있는 읽기는 이 함수로 잇는다(tests/long-reads.test.mjs가 지킴).
// path: order가 겹치지 않는 칸(id 등)으로 끝나는 주소(limit·offset은 여기서 붙인다). max: 일부러 둔 상한. soft: 줄 목록이 아닌 답을 빈 목록으로 본다(기본은 실패).
export const SERVER_ROWS = 1000;
export async function readRows(rt, path, {options, max = Infinity, soft = false} = {}) {
  const rows = await readPages(async offset => {
    const got = await rt.api(`${path}&limit=${SERVER_ROWS}&offset=${offset}`, options);
    return soft ? listOf(got) : got;
  }, {size: SERVER_ROWS, max});
  return rows.length > max ? rows.slice(0, max) : rows;
}
// 묶음 여럿을 LANES개씩 함께(차례는 묶음 차례 그대로).
export async function eachLane(list, run) {
  const out = [];
  for (let at = 0; at < list.length; at += LANES) out.push(...await Promise.all(list.slice(at, at + LANES).map(run)));
  return out;
}
