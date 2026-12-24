// 앱 점검 06(이슈 4488번): 옷 '입은 날' 목록 모양(순수 함수). note-wardrobe-model.mjs에서 옮겼다 —
// basket-data.js(모든 노트 화면·홈 사슬)가 이 함수 하나 때문에 옷장 계산 묶음(11개 파일)을 첫 화면 전에 받지 않게.
// 날짜(YYYY-MM-DD)만, 중복 없이 최근부터, WORN_MAX개까지.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const WORN_MAX = 365;
export const cleanWorn = list => [...new Set((Array.isArray(list) ? list : []).filter(d => typeof d === 'string' && DAY.test(d)))].sort().reverse().slice(0, WORN_MAX);
