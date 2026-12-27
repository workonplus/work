// DBSIZE130(요청 #3646): 텔레그램 자동 수집 조각(메시지 하나 = 파일 하나)은 파일 목록 사본(app_cloud_items)에 넣지 않는다.
// 조각 = 구글 드라이브의 '<수집 폴더>/원문/<방>/messages/<YYYY-MM>/<메시지 번호>.json'(docs/design/call-telegram-feed.md 1.1절,
//   scripts/tg-backfill/tg_backfill.py). 이름·크기만 보면 사람이 만든 '2026.json'도 걸리므로 바로 위 두 폴더 이름(달 폴더 ← messages)까지 함께 본다.
// 판정은 이 파일 한 곳. 이미 있는 줄을 지우는 migration 20261220010000의 조건이 같은 규칙이다(tests/auth-handoff/cloud-pieces-trim-db.test.mjs가 대조).
// 여기서 빠지는 것은 목록 사본의 줄뿐이다. 드라이브 파일은 만들지도 지우지도 않는다.
export const PIECE_NAME = /^[0-9]{1,20}\.json$/;
export const PIECE_MAX_BYTES = 65536;
export const PIECE_MONTH = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
export const PIECE_HOME = "messages";

// 이름·크기로 본 후보. 후보가 하나도 없으면 폴더를 더 묻지 않는다.
export const maybePiece = (r) => r?.source === "gd" && r.is_folder !== true && typeof r.parent_id === "string" && !!r.parent_id &&
  typeof r.name === "string" && PIECE_NAME.test(r.name) &&
  Number.isSafeInteger(r.size_bytes) && r.size_bytes >= 0 && r.size_bytes <= PIECE_MAX_BYTES;

// month = 바로 위 폴더 줄, home = 그 위 폴더 줄({name}). 폴더를 모르면 조각으로 보지 않는다(목록에 남김).
export const isPiece = (r, month, home) => maybePiece(r) &&
  typeof month?.name === "string" && PIECE_MONTH.test(month.name) && home?.name === PIECE_HOME;
