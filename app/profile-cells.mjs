// SPEED(12/28 속도 요청): 한 화면이 함께 쓰는 '내 프로필' 칸들을 한 번에 읽는다.
// 업무 자료는 들어올 때마다 내 프로필 한 줄(app_profiles)의 칸을 주인 모듈 넷이 저마다 따로 물었다(분류 목록·받는 폴더·보기 설정·주간 보고 폴더 = 요청 4개).
// cellsRuntime(rt, columns)이 주는 것은 rt와 똑같이 쓰는 껍데기다: 주인 모듈이 '내 줄의 칸 몇 개'를 묻는 읽기(GET …app_profiles?user_id=eq.나&select=칸&limit=1)만
// 가로채 함께 읽은 한 줄에서 주고, 나머지(저장·다른 표·다른 읽기)는 모두 rt로 그대로 간다. 그래서 칸 주인들의 읽는 법·판정은 바뀌지 않는다.
// - 껍데기 하나 = 읽기 한 번(들어오기 한 번에 하나를 만들어 쓰고 버린다 — 값을 간직하지 않는다. 메모리만).
// - 칸이 아직 없는 서버(400)면 함께 읽기를 버리고 주인마다 전처럼 자기 칸을 따로 읽는다(어느 칸이 없는지는 주인이 가린다). 다른 실패는 모두에게 그대로 전한다.
// - before: 읽기 전에 끝나야 할 일(아직 보내지 못한 저장 등). 그 뒤에 읽는다.
const one = (rt, user, cols) => `/rest/v1/app_profiles?user_id=eq.${encodeURIComponent(user)}&select=${cols}&limit=1`;
export function cellsRuntime(rt, columns, {before = null} = {}) {
  const user = rt?.context?.read?.()?.user?.id || '', have = new Set(columns);
  if (!user || typeof rt?.api !== 'function') return rt;
  let flight = null;
  const shell = Object.create(rt);
  shell.api = (path, options) => {
    const real = () => rt.api(path, options);
    if (options && Object.keys(options).length) return real();
    const at = String(path).indexOf('&select='), cols = at < 0 ? [] : String(path).slice(at + 8).replace(/&limit=1$/, '').split(',');
    if (!cols.length || path !== one(rt, user, cols.join(',')) || !cols.every(c => have.has(c))) return real();
    flight ||= Promise.resolve(before).then(() => rt.api(one(rt, user, columns.join(','))));
    return flight.catch(error => { if (Number(error?.status) === 400) return real(); throw error; });
  };
  return shell;
}
// 업무 자료가 들어올 때 읽는 칸: 보기 설정(library-view-pref.js)·분류 목록(document-categories.js)·받는 폴더(library-receive.js)·주간 보고 저장 폴더 둘(weekly-save-folder.js).
// flushed = 보기 설정의 아직 못 보낸 저장 줄(library-view-pref.js createViewSaver) — 방금 고른 값을 옛 서버 값으로 덮지 않게 그 뒤에 읽는다.
export const LIBRARY_CELLS = Object.freeze(['library_view', 'document_categories', 'library_receive_folder', 'weekly_folder', 'weekly_team_folder']);
export const libraryCells = (flushed, rt = globalThis.window?.KPTURuntime) => cellsRuntime(rt, LIBRARY_CELLS, {before: Promise.resolve(flushed).catch(() => {})});
