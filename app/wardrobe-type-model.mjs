// 옷장 유형(설계 docs/design/wardrobe-types.md, 고른 안 docs/design/approved/wardrobe-types.md): 코디 줄 안에서 옷을 빨리 찾는 이름. 판별은 여기 한 곳 — 코디의 유형 칩과 옷 상세 [유형]이 같이 쓴다.
// - 찾기일 뿐이다: 무엇과 함께 입는지(wardrobe-outfit-model.mjs)·추천(wardrobe-weather-pick.mjs)은 유형을 모르고, 이 파일을 부르지 않는다(시험이 지킨다).
// - 차례: 사람이 고친 유형(노트 metadata.wardrobe.type = '줄.유형') → 옷 이름 → 재질 칸 → 없으면 ''(그 밖). 하의만 '방한·기타'.
// - 저절로 정해지는 유형은 적어 두지 않는다. 낱말표를 고치면 고치지 않은 옷은 모두 따라온다.
const deep = o => { for (const v of Object.values(o)) if (v && typeof v === 'object' && !(v instanceof RegExp)) deep(v); return Object.freeze(o); };
// 화면에 보이는 차례.
export const TYPES = deep({
  outer: [['coat', '코트'], ['puffer', '패딩'], ['work', '워크·데님'], ['wax', '왁스·필드'], ['wind', '바람막이'], ['leather', '가죽·블레이저']],
  knit: [['knit', '니트'], ['half', '하프집업'], ['zip', '집업'], ['fleece', '플리스'], ['vest', '조끼·경량패딩']],
  shirt: [['oxford', '옥스퍼드·면'], ['check', '체크'], ['flannel', '플란넬'], ['denim', '데님'], ['dress', '드레스'], ['work', '워크']],
  bottom: [['denim', '데님'], ['chino', '치노·면바지'], ['work', '워크'], ['cord', '코듀로이'], ['warm', '방한·기타']],
});
// 보는 차례: 위에서부터 처음 맞는 것. 잘못 걸리는 말은 뺀다(겨울, 패치워크, 버튼다운, 베스트셀러). 한 글자 '면'·'진'은 앞뒤에 한글이 붙지 않을 때만.
const WORK = '(?<!패치)워크', DOWN = '(?<!버튼 ?|톤 ?)다운', COTTON = '(?<![가-힣])면(?![가-힣])';
const WORDS = {
  outer: [['puffer', `패딩|${DOWN}|푸퍼|구스|누빔|퀼팅`], ['leather', '가죽|레더|무스탕|스웨이드|블레이저|정장|수트'], ['wax', '왁스|필드|야상|사파리|헌팅|피시테일'], ['wind', '바람막이|윈드|[쉘셸]|레인|아노락'],
    ['work', `데님|청 ?자켓|청 ?재킷|트러커|${WORK}|초어|커버올|캔버스|코듀로이`], ['coat', '코트|파카|더플|트렌치|체스터']],
  knit: [['vest', `조끼|(?<!하|인)베스트(?! ?셀러)|질레|경량|패딩|${DOWN}|누빔|퀼팅|깔깔이`], ['fleece', '플리스|후리스|뽀글이'], ['half', '(?:하프|반|쿼터) ?집'], ['zip', '집업|풀 ?집|지퍼'],
    ['knit', '니트|스웨터|[가카]디건|터틀|폴라|(?<![겨서거방])울(?!트라)|캐시미어']],
  shirt: [['flannel', '플란넬|기모'], ['denim', '데님|샴브레이|청 ?셔츠|청 ?남방'], ['check', '체크|깅엄|타탄|마드라스'], ['work', `${WORK}|캔버스|코듀로이|유틸리티|밀리터리`], ['dress', '드레스|정장|와이드 ?[카칼]라'],
    ['oxford', `옥스퍼드|버튼 ?다운|포플린|스트라이프|린넨|코튼|${COTTON}`]],
  bottom: [['denim', '데님|청바지|셀비지|(?<![가-힣])진(?![가-힣])'], ['cord', '코듀로이|골덴'], ['work', `${WORK}|카펜터|카고|퍼티그|더블 ?니|페인터|캔버스`],
    ['warm', '기모|패딩|방한|본딩|플리스|조거|트레이닝|스웨트|반바지|쇼츠|슬랙스'], ['chino', `치노|면 ?바지|코튼|트윌|${COTTON}`]],
};
const RULES = Object.fromEntries(Object.entries(WORDS).map(([row, list]) => [row, list.map(([key, words]) => [key, new RegExp(words)])]));
const byWord = (row, text) => (Object.hasOwn(RULES, row) ? RULES[row] : []).find(([, re]) => re.test(String(text || '')))?.[0] || '';
const has = (row, key) => Object.hasOwn(TYPES, row) && TYPES[row].some(([k]) => k === key);
export const OTHER = '그 밖', CHIPS_FROM = 8; // 유형을 모르는 옷 / 이보다 적은 줄에는 칩이 없다
export const typeName = (row, key) => TYPES[row]?.find(([k]) => k === key)?.[1] || OTHER;
// 저절로 정해지는 유형. 유형이 없는 줄(티셔츠·맨투맨, 신발, 모자, 소품)은 늘 ''.
export const autoType = (row, name = '', made = '') => byWord(row, name) || byWord(row, made) || (row === 'bottom' ? 'warm' : '');
// 사람이 고친 유형 그대로('줄.유형'). 없거나 모르는 값이면 ''.
export function typeSet(note) { const v = note?.metadata?.wardrobe?.type, [row, key, more] = typeof v === 'string' ? v.split('.') : []; return more === undefined && has(row, key) ? v : ''; }
// 지금 줄의 유형. 다른 줄에서 고친 값은 쓰지 않는다(그 줄로 되돌아오면 다시 쓰인다).
export function typeOf(row, {set = '', name = '', made = ''} = {}) { const [r, key] = String(set || '').split('.'); return r === row && has(row, key) ? key : autoType(row, name, made); }
// 그 줄에 등록한 옷들의 유형 → 칩 [{key, name, n}]. 8벌보다 적거나 한 가지뿐이면 없다. 0벌 유형은 빠지고, 모르는 옷이 있을 때만 맨 뒤에 '그 밖'(key '').
export function typeChips(row, kinds) {
  if (!TYPES[row] || kinds.length < CHIPS_FROM) return [];
  const list = [...TYPES[row], ['', OTHER]].map(([key, name]) => ({key, name, n: kinds.filter(k => k === key).length})).filter(c => c.n);
  return list.length > 1 ? list : [];
}
