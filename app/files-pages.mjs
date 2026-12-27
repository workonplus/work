// [파일 › 드라이브] 폴더 목록(색인 읽기 함수 app_cloud_list)을 쪽으로 나눠 끝까지 읽는다.
// 까닭: 서버(PostgREST)는 답 하나를 정해 둔 줄 수(운영 1,000줄)에서 말없이 자른다. 한 번만 부르면 그 뒤 줄은 없는 것처럼 보였다
//   (사진 2,300장 폴더가 '사진 1000', 그 뒤 이름으로 올린 파일은 목록에 없음, 같은 이름 검사·폴더째 옮기기도 앞 1,000줄만).
// 나누는 법(순서가 흔들리지 않는 쪽 나누기 — 건너뛰기(offset)를 쓰지 않는다):
//   차례는 '폴더 먼저 → 이름 → id' 하나. 다음 쪽은 '마지막으로 받은 줄의 이름부터'를 조건으로 다시 묻고, 이미 받은 줄(id)은 버린다.
//   읽는 사이에 줄이 생기거나 없어져도 처음부터 끝까지 있던 줄은 빠지지도 두 번 들어오지도 않는다.
// 끝 판정: 받은 줄이 쪽 크기보다 적으면 끝. 쪽 크기(500)는 서버가 자르는 줄 수(1,000)의 절반이라 서버가 잘라서 적게 온 것과 헷갈리지 않는다.
// DB 함수는 한 폴더에서 5,000줄까지만 준다(LIST_CAP). 다 받은 줄이 그 수에 닿으면 capped — 화면은 개수를 '5000+'로 보이고 더 있다고 알린다.
export const LIST_PAGE = 500;
export const LIST_CAP = 5000;
const ORDER = 'name.asc,item_id.asc';
const pageQuery = (cur, page) => (cur
  ? `is_folder=is.${cur.folders}${cur.name === null ? '' : `&name=gte.${encodeURIComponent(cur.name)}`}&order=${ORDER}&limit=${page}`
  : `order=is_folder.desc,${ORDER}&limit=${page}`);
// fetchPage(query) → 줄 배열(그 쪽). onPart(지금까지 받은 줄) = 뒤에 더 올 때만, 쪽마다 한 번.
// 답 = {rows, capped}. 못 읽으면 그 오류를 그대로 던진다(받다 만 줄을 '전부'로 돌려주지 않는다).
export async function readPages(fetchPage, {page = LIST_PAGE, cap = LIST_CAP, onPart = null} = {}) {
  const rows = [], seen = new Set();
  let cur = null;
  // 쪽 수 상한: 상한 줄 수 ÷ 쪽 크기 + 넉넉히(끝나지 않는 되풀이를 막는다).
  for (let turn = 0, max = Math.ceil(cap / page) + 8; ; turn++) {
    if (turn >= max) throw Object.assign(new Error('list_pages_stuck'), {code: 'list_pages_stuck'});
    const got = await fetchPage(pageQuery(cur, page));
    if (!Array.isArray(got)) throw Object.assign(new Error('list_pages_invalid'), {code: 'list_pages_invalid'});
    let fresh = 0;
    for (const r of got) {
      if (!r || typeof r.item_id !== 'string' || seen.has(r.item_id)) continue;
      seen.add(r.item_id); rows.push(r); fresh++;
    }
    const full = got.length >= page, last = got[got.length - 1];
    if (!full) {
      // 폴더 쪽이 끝났으면 파일을 처음부터. 파일 쪽(또는 나누지 않은 첫 쪽)이 끝났으면 다 받은 것.
      if (cur?.folders === true) { cur = {folders: false, name: null}; continue; }
      break;
    }
    // 꽉 찬 쪽인데 새 줄이 없다 = 같은 이름이 쪽 크기만큼 이어진다(있을 수 없는 모양). 조용히 자르지 않고 실패로 알린다.
    if (!fresh) throw Object.assign(new Error('list_pages_stuck'), {code: 'list_pages_stuck'});
    cur = {folders: last.is_folder === true, name: String(last.name ?? '')};
    if (onPart) onPart(rows.slice());
  }
  return {rows, capped: rows.length >= cap};
}
