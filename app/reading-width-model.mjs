// READ-본문폭(사용자 12/04 "저장한 글 본문 폭 조절 가능하게 지금은 고정돼있음"): 글 보기 본문 폭 단계의 뜻(화면 없음, 시험 가능).
// 폭은 네 단계: 좁게 · 보통(기본, 지금 모양) · 넓게 · 가득. 본문은 '목록 | 글' 두 칸 중 글 칸 안에 놓이므로 글 칸 폭이 본문 폭의 진짜 상한이다
// (측정: 글 칸이 좁으면 em 상한은 닿지도 않아 단추가 안 먹음). 그래서 단계는 두 가지를 함께 정한다 —
//   ① 글 칸이 두 칸 가운데 차지하는 몫(공용 칸 나누기 split-resize.js의 값, 끌어서 바꾸는 것과 같은 서버 값) ② 본문 줄 상한(좁게만 min(32em, 칸의 80%), 넓게·가득은 없음).
// 넓게·가득의 몫은 화면 기본 몫(d)과 칸 최소 폭이 허락하는 끝(dmax) 사이의 비율로 정한다. 좁게는 칸은 그대로 두고 본문만 칸의 80%(또는 32em)로 좁혀 어느 화면 폭에서도 단계마다 폭이 달라진다.
// 저장은 서버 view_prefs.col_widths.reading.body(PC) · body_f(폴드 펼침)에 em의 10배 숫자(기존 칸 폭 저장 길·새 DB 칸 없음). 기본(보통)은 칸을 지운다.
// 폰(600px 미만)은 화면이 좁아 효과가 없어 조절도 없다(colDevice가 'p').
export const READ_WIDTH_SCREEN = 'reading';
export const READ_WIDTH_KEY = 'body';
export const READ_WIDTHS = Object.freeze(['narrow', 'normal', 'wide', 'full']);
export const DEFAULT_READ_WIDTH = 'normal';
export const READ_WIDTH_EM = Object.freeze({narrow: 32, normal: 44, wide: null, full: null});
export const NARROW_PANE_PERCENT = 80;
// 글 칸 몫: 넓게 = 기본 몫과 끝의 가운데 · 가득 = 끝(목록 칸은 최소 폭). 좁게·보통은 null(기본 몫으로 되돌림).
export const readWidthDetailShare = (v, d, dmax) => {
  const k = keepReadWidth(v);
  if (k === 'wide') return d + Math.max(0, dmax - d) / 2;
  if (k === 'full') return Math.max(d, dmax);
  return null;
};
export const READ_WIDTH_STORED = Object.freeze({narrow: 320, wide: 500, full: 800});
export const READ_WIDTH_LABEL = Object.freeze({narrow: '좁게', normal: '보통', wide: '넓게', full: '가득'});
export const keepReadWidth = v => (READ_WIDTHS.includes(v) ? v : DEFAULT_READ_WIDTH);
// 저장 숫자 → 단계(없거나 이상하면 보통).
export const readWidthFrom = stored => Object.keys(READ_WIDTH_STORED).find(k => READ_WIDTH_STORED[k] === stored) || DEFAULT_READ_WIDTH;
// 단계 → 저장 숫자(보통은 null = 칸을 지워 기본으로).
export const readWidthStored = v => (keepReadWidth(v) === DEFAULT_READ_WIDTH ? null : READ_WIDTH_STORED[keepReadWidth(v)]);
// 단추 하나로 돌려 가며 고른다: 좁게 → 보통 → 넓게 → 가득 → 좁게.
export const nextReadWidth = v => READ_WIDTHS[(READ_WIDTHS.indexOf(keepReadWidth(v)) + 1) % READ_WIDTHS.length];
// CSS max-width 값(가득은 제한 없음).
export const readWidthCss = v => { const k = keepReadWidth(v), em = READ_WIDTH_EM[k]; return em == null ? 'none' : k === 'narrow' ? `min(${em}em, ${NARROW_PANE_PERCENT}%)` : em + 'em'; };
