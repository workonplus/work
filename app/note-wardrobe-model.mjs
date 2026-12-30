// 옷장(요청 4185·4634, 설계 docs/design/wardrobe.md 4판·docs/design/life-tab.md 3-1절, 확정 docs/design/approved/{wardrobe,life-tab}.md) — 화면 없는 계산 한 곳.
// 그리는 곳은 생활 › 옷장(life-wardrobe.js) 하나. 옷 1벌 = '옷장' 폴더(table_view.life = 'wardrobe') 나무 안 노트 1개. 종류 = 옷장 바로 아래 하위 폴더(상의·하의·겉옷·신발·소품 등, 사람이 만든 이름 그대로).
// 그림 = 노트 metadata.wardrobe.svg(Claude 연결이 서버 검사 뒤 저장, 앱은 data: 주소 그림 요소로만 그림) → 없으면 첫 사진 첨부 → 없으면 종류·색 아이콘(AI 아님).
// 칸(브랜드·사이즈·색…)은 노트 속성(NTP) 그대로 — 옷장 틀은 note-props-model.mjs PROP_TEMPLATES 'wardrobe'.
import {effectiveProps, optionOf, ownProps, patchTableView, propsDef, templateDef} from './note-props-model.mjs';
import {lifeFolder} from './life-folders.mjs';
import {DAY_PROP, MEMO_PROP, PAST_DAY, PAST_MEMO, PAST_PRICE, PRICE_PROP, REASON, readPast, reasonProp, shortDay} from './life-past-model.mjs'; // 지난 식물과 같이 쓰는 계산

// 생활 › 옷장이 쓰는 폴더: life 표시가 붙은 것, 없으면 예전에 노트에서 [옷장으로 보기]로 켜 둔 폴더(정렬 차례로 첫째 — 열 때 life를 붙인다).
export const isWardrobeFolder = folder => folder?.table_view?.wardrobe?.on === true;
export const wardrobeFolder = (folders = []) => lifeFolder(folders, 'wardrobe')
  || folders.filter(isWardrobeFolder).sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))[0] || null;
// 생활에서 관리하기 시작하는 보기 설정(다른 칸 설정은 그대로).
export const wardrobeOnView = folder => patchTableView(folder?.table_view, {wardrobe:{...(folder?.table_view?.wardrobe || {}), on:true}, life:'wardrobe'});

// 옷장 바로 아래 하위 폴더 = 종류 칩(폴더 정렬 차례). '코디' 폴더는 옷이 아니라 코디 보기(LIFE-L4) 자리라 뺀다.
export const OUTFIT_FOLDER = '코디';
export function kindFolders(rootId, folders = []) {
  return (folders || []).filter(f => f.parent_id === rootId && f.name !== OUTFIT_FOLDER)
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.created_at || '').localeCompare(String(b.created_at || '')));
}
// 폴더 id → 그 폴더가 속한 종류 폴더 id(옷장 바로 아래 폴더). 옷장 바로 안 노트면 null(종류 없음).
export function kindOf(folderId, rootId, folders = []) {
  const byId = new Map((folders || []).map(f => [f.id, f]));
  let id = folderId, prev = null;
  for (let guard = 0; id && byId.has(id) && guard < 200; guard++) { if (id === rootId) return prev; prev = id; id = byId.get(id).parent_id; }
  return null;
}
// 그날 입은 옷을 사진으로 남긴 기록(요청 5186번, wardrobe-shot-model.mjs)인가. 코디 폴더에 함께 있지만 '내 코디'가 아니다.
export const isShot = note => note?.metadata?.wardrobe?.shot === true;
// 옷 목록: 옷장 나무 안 노트(코디 폴더 나무는 뺌), 종류 칩으로 거름. outfit = true면 거꾸로 코디만('shot'이면 입은 옷 기록만). past = true면 지난 옷만, false면 지난 옷을 뺀 지금 옷만(null = 모두, 코디는 상관없음). 차례 = 종류 폴더 차례 → 같은 종류 안은 이름(가나다).
export function wardrobeItems({rootId, folders = [], notes = [], folderOf, kind = null, outfit = false, past = null, title = n => n.title || ''}) {
  const kinds = kindFolders(rootId, folders), order = new Map(kinds.map((f, i) => [f.id, i]));
  const outfits = new Set((folders || []).filter(f => f.parent_id === rootId && f.name === OUTFIT_FOLDER).map(f => f.id));
  const items = [], defs = past === null || outfit ? null : clothPastProps(rootId, folders);
  for (const note of notes || []) {
    const fid = folderOf(note); if (!fid) continue;
    const k = fid === rootId ? null : kindOf(fid, rootId, folders);
    if (fid !== rootId && !k) continue; // 옷장 나무 밖
    if (outfits.has(k) !== !!outfit || outfit && isShot(note) !== (outfit === 'shot')) continue;
    if (kind && k !== kind) continue;
    if (defs && !!readPast(note, defs) !== past) continue;
    items.push({note, kind:k});
  }
  const rank = k => (k && order.has(k) ? order.get(k) : order.size);
  return items.sort((a, b) => rank(a.kind) - rank(b.kind) || String(title(a.note)).localeCompare(String(title(b.note)), 'ko'));
}
// 종류 칩 줄: [전체 n] + 종류마다 [이름 n](0벌인 종류도 보임 — 자리 고정, 깜박임 없음).
export function kindChips({rootId, folders = [], notes = [], folderOf, past = null}) {
  const all = wardrobeItems({rootId, folders, notes, folderOf, past});
  const count = new Map(); for (const it of all) count.set(it.kind, (count.get(it.kind) || 0) + 1);
  return [{id:null, name:'전체', count:all.length}, ...kindFolders(rootId, folders).map(f => ({id:f.id, name:f.name, count:count.get(f.id) || 0}))];
}

// 그림 — Claude 그림(SVG)은 노트 metadata.wardrobe.svg. 앱은 문서에 넣지 않고 data: 주소 그림 요소로만(스크립트가 섞여도 실행되지 않음).
// 서버 검사(private.app_drawing_svg_ok)와 두 겹이라 여기서는 모양만 본다(<svg 시작·48,000자 이하).
export function drawingOf(note) {
  const svg = note?.metadata?.wardrobe?.svg;
  return typeof svg === 'string' && svg.length <= 48000 && /^\s*<svg[\s>]/.test(svg) ? svg : null;
}
export const drawingSrc = svg => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
export const firstPhoto = note => (Array.isArray(note?.attachments) ? note.attachments : []).find(f => f && typeof f.mime_type === 'string' && /^image\//.test(f.mime_type) && f.drive_file_id) || null;

// 모자·소품 낱말과 몸의 자리(머리·얼굴·목·허리, 모르면 몸 옆 'side') — 판별은 여기 한 곳. 종류 폴더와 옷 이름에 같이 쓰고, 서버 사본(ai-assist/wardrobe-style.ts)은 시험이 견준다.
// 비슷하게 생긴 다른 말은 뺀다: 버킷백, 캡 슬리브, 반지퍼, 레그워머. 벨트 달린 코트처럼 옷 종류가 함께 있으면 옷이 먼저다(SHAPES 차례).
const HEADWEAR = /모자|캡(?![가-힣]| ?슬리브)|스냅백|비니|햇(?![가-힣])|벙거지|베레|페도라|바라클라바|(?<![a-z])(?:cap|beanie|hat)(?![a-z]| ?sleeve)/i;
const PROPS = /소품|가방|백팩|크로스백|토트백|에코백|버킷백|목도리|머플러|스카프|워머|넥타이|장갑|양말|벨트|허리띠|시계|워치|안경|선글라스|고글|목걸이|팔찌|반지(?!퍼)|귀걸이|악[세쎄][서사]리|액[세쎄][서사]리|scarf|muffler|glasses|\bbelt|\bwatch/i;
const SPOTS = [['face', /안경|선글라스|고글|glasses/i], ['neck', /목도리|머플러|스카프|넥타이|(?<!레그 ?|암 ?|핸드 ?)워머|scarf|muffler/i], ['waist', /벨트|허리띠|\bbelt/i], ['head', HEADWEAR]];
export const accSpot = name => (SPOTS.find(([, re]) => re.test(String(name || ''))) || ['side'])[0];
// 모자·소품 폴더에 섞어 둔 것은 이름을 따른다: 소품 폴더의 볼캡은 모자, 모자 폴더의 안경·목도리는 소품.
const smallRow = (shape, name) => { const spot = accSpot(name); return spot === 'head' ? 'hat' : shape === 'hat' && (spot !== 'side' || PROPS.test(name)) ? 'acc' : shape; };

// 아이콘 모양: 종류 폴더 이름으로 고른다(사람이 고친 이름이어도 낱말이 들어 있으면 맞춤). 모르면 옷걸이.
const SHAPES = [
  ['outer', /겉옷|아우터|코트|패딩|재킷|자켓/],
  ['bottom', /하의|바지|팬츠|치마|스커트/],
  ['shoes', /신발|구두|운동화|부츠|스니커즈|로퍼|샌들|슬리퍼/],
  ['hat', HEADWEAR],
  ['acc', PROPS],
  ['top', /상의|셔츠|니트|티|블라우스|폴로|스웨터|맨투맨|후[드디]|[가카]디건|플리스|집업|유니폼|미드 ?레이어/], // 반팔·긴팔 티셔츠, 카라티도 상의
];
export const shapeOf = kindName => (SHAPES.find(([, re]) => re.test(String(kindName || ''))) || ['hanger'])[0];
// 아이콘 선 모양(viewBox 0 0 24 24). 색은 CSS가 currentColor로 칠한다.
export const SHAPE_PATHS = Object.freeze({
  top:'M8 3l-5 3 2 4 2-1v12h10V9l2 1 2-4-5-3c-.5 1.5-2 2.5-4 2.5S8.5 4.5 8 3z',
  outer:'M8 3L3 6l1 15h5V8l3 4 3-4v13h5l1-15-5-3-4 5-4-5z',
  bottom:'M6 3h12l1 18h-5l-2-11-2 11H5L6 3z',
  shoes:'M3 15c0-3 1-6 3-6l2 3c2 1 5 1 8 2 3 1 5 2 5 4v1H3v-4z',
  acc:'M7 8a5 5 0 0110 0h2l1 12H4L5 8h2zm2 0h6a3 3 0 00-6 0z',
  hat:'M4 15c0-6 3-9 7-9s7 3 7 8c2 .3 4 1.3 4 2.5-3 1.5-7 1-10 .2-3 .8-6 .3-8-1.7z',
  hanger:'M12 4a2 2 0 012 2c0 1-1 1.5-2 2.5L3 15v2h18v-2l-9-6.5',
});

// 코디의 옷 이름 앞에 붙는 종류 아이콘(요청 4868번): 같은 상의라도 니트·셔츠·티셔츠를 가른다. 선만 그린다(채우지 않음).
export const KIND_ICONS = Object.freeze({
  outer:'M9 3L4 5.5 2.5 20H6V10M15 3l5 2.5L21.5 20H18V10M6 10v11h5V9L9 3M18 10v11h-5V9l2-6',
  shirt:'M8.5 3L3 6l2 4.5 2-1V21h10V9.5l2 1L21 6l-5.5-3M8.5 3L12 6.5 15.5 3M8.5 3L9.5 8.5 12 6.5l2.5 2L15.5 3M12 6.5V21',
  knit:'M8.5 3L4 5.5 2.5 17H6V10M15.5 3L20 5.5 21.5 17H18V10M6 10v11h12V10M8.5 3c.5 1.8 1.8 2.7 3.5 2.7s3-.9 3.5-2.7M6 18h12M9 18v3M12 18v3M15 18v3',
  tee:'M8.5 3L3 6l2 4.5 2-1V21h10V9.5l2 1L21 6l-5.5-3c-.5 1.8-1.8 2.7-3.5 2.7S9 4.8 8.5 3z',
  bottom:'M6 3h12l1 18h-5l-2-11-2 11H5L6 3zM5.8 6.5h12.4',
  shoes:'M3 15c0-3 1-6 3-6l2 3c2 1 5 1 8 2 3 1 5 2 5 4v1H3v-4zM3 17h18',
  hat:'M4 15c0-6 3-9 7-9s7 3 7 8c2 .3 4 1.3 4 2.5-3 1.5-7 1-10 .2-3 .8-6 .3-8-1.7z',
  acc:'M7 8a5 5 0 0110 0h2l1 12H4L5 8h2zm2 0h6a3 3 0 00-6 0z',
  glasses:'M10 13a4 4 0 11-8 0 4 4 0 018 0zM22 13a4 4 0 11-8 0 4 4 0 018 0zM10 12.5c1.2-1 2.8-1 4 0M2.4 11L4 7.5M21.6 11L20 7.5',
  scarf:'M5 7c0-2 14-2 14 0v3c0 2.5-14 2.5-14 0V7zM5 7.5c2 2 12 2 14 0M13 11.8V21h5V11M13 18.5h5',
});
// 윗옷·겉옷의 줄과 겹 — 판별은 여기 한 곳(설계 docs/design/wardrobe-layers.md 1절). 코디의 줄, 종류 아이콘, 추천, 시트 코디 탭이 같이 쓰고, 서버 사본(ai-assist/wardrobe-style.ts)은 시험이 견준다.
// 줄(row) = 입는 자리: outer 겉옷(마지막에 입는 옷) · knit 미드레이어 · shirt 셔츠 · tee 티셔츠·맨투맨. 열쇠 이름은 저장된 코디에 남은 옛것 그대로다.
// 겹(part) = 한 줄 안에서 함께 입을 수 있는 갈래: tee 줄은 tee(반팔·받쳐 입는 티)·long(긴팔)·sweat(맨투맨·후디), knit 줄은 knit(니트류)·mid(플리스 재킷·집업·경량 패딩·누빔·조끼와 안에 입는 겉옷).
// 차례: 사람이 옷 상세에서 고른 줄(set) → 종류 폴더 이름 → 옷 이름. 단 '니트' 폴더의 맨투맨·후디·유니폼과 '겉옷' 폴더의 플리스·가디건·조끼 등은 이름을 따른다. 아무 말도 없는 윗옷은 미드레이어 줄이다.
const SHIRT = /(?<!티|스웨트|스웨트\s|스웻|스웻\s|맨투맨\s)셔츠|남방|블라우스|버튼\s?다운|(?<!t-?|sweat)shirt|blouse/i, KNIT = /니트|스웨터|가디건|카디건|터틀|목폴라|knit|sweater|cardigan/i;
const FLEECE = /플리스|후리스|뽀글이|fleece/i, MID = /미드 ?레이어|플리스|후리스|뽀글이|집업|(?:풀|하프|반) ?집|경량 ?(?:패딩|다운|구스|푸퍼|점퍼)|누빔|퀼팅|깔깔이|조끼|질레|(?<!하|인)베스트(?! ?셀러)|mid ?layer|fleece|zip|quilt|light ?down|\bvest|gilet/i;
const LAST = /코트|파카|[쉘셸]|바람막이|레인|트렌치|야상|롱 ?패딩|shell|coat|parka|wind|\brain/i, THICK_ZIP = /패딩|다운|puffer|down/i, CARDIGAN = /[가카]디건|cardigan/i;
const SWEAT = /맨투맨|스웨트|스웻|후드|후디|hood|sweat(?!er)/i, UNIFORM = /유니폼|축구|풋볼|레플리카|어센틱|uniform|football|soccer/i;
const TEE_NOUN = /티셔츠|카라티|(?:^|\s)티(?:$|\s)|\btee\b|\bt-?shirt/i, TEE = /반팔|반소매|긴팔|긴소매|민소매|나시|슬리브리스|탱크|폴로|피케|이너|히트텍|런닝|헨리|래글런|래[시쉬]가드|저지|져지|운동복|러닝|트레이닝|농구|야구|배구|드라이 ?핏|롱 ?슬리브|(?:홈|어웨이|원정|서드) ?킷|jersey|training|running/i;
const LONG_SLEEVE = /긴팔|긴소매|롱 ?슬리브|long ?sleeve/i, UNDER_TEE = /이너|내의|히트텍|발열|런닝|언더/i;
export const TOPS = Object.freeze(['tee', 'shirt', 'knit']), WEAR_ROWS = Object.freeze(['outer', 'knit', 'shirt', 'tee']); // 안 → 밖 / 사람이 옷마다 고를 수 있는 줄
const wordRow = t => (UNIFORM.test(t) && !MID.test(t) ? 'tee' : SHIRT.test(t) ? 'shirt' : KNIT.test(t) ? 'knit' : TEE_NOUN.test(t) ? 'tee' : MID.test(t) ? 'knit' : SWEAT.test(t) || TEE.test(t) ? 'tee' : null);
export function topKindOf(kindName, name = '') {
  const kind = String(kindName || ''), own = wordRow(String(name || '')), folder = wordRow(kind); if (!folder) return own || 'knit';
  const said = [SHIRT.test(kind) && 'shirt', (KNIT.test(kind) || MID.test(kind)) && 'knit', (SWEAT.test(kind) || TEE_NOUN.test(kind) || UNIFORM.test(kind)) && 'tee'].filter(Boolean);
  if (said.length > 1 && said.includes(own)) return own; // '니트·맨투맨'처럼 여럿을 담은 폴더
  return folder === 'knit' && own === 'tee' && KNIT.test(kind) && !MID.test(kind) && (SWEAT.test(name) || UNIFORM.test(name)) ? 'tee' : folder;
}
function wornRow(kindName, name) {
  const shape = shapeOf(kindName); if (shape === 'top') return topKindOf(kindName, name); if (shape === 'hat' || shape === 'acc') return smallRow(shape, name); if (shape !== 'outer') return shape;
  const says = t => CARDIGAN.test(t) || MID.test(t) && !(THICK_ZIP.test(t) && !MID.test(t.replace(/집업|zip/gi, ''))); // 패딩 집업은 겉옷
  return !LAST.test(name) && (says(String(name || '')) || says(String(kindName || ''))) ? 'knit' : 'outer';
}
// 옷 한 벌의 줄과 겹. set = 사람이 고른 줄(rowSet). part는 tee·knit 줄에만 있고 그 밖은 줄 이름 그대로.
export function clothLayer(kindName, name = '', set = '') {
  const auto = wornRow(kindName, name), row = WEAR_ROWS.includes(set) && WEAR_ROWS.includes(auto) ? set : auto, n = String(name || ''), all = `${kindName || ''} ${n}`;
  if (row === 'knit') return {row, part: FLEECE.test(n) || shapeOf(kindName) === 'outer' || (!KNIT.test(n) && (MID.test(n) || (MID.test(kindName) && !KNIT.test(kindName)))) ? 'mid' : 'knit'};
  if (row === 'tee') return {row, part: auto !== 'tee' || SWEAT.test(n) || (SWEAT.test(kindName) && !TEE_NOUN.test(all)) ? 'sweat' : LONG_SLEEVE.test(all) && !UNDER_TEE.test(n) ? 'long' : 'tee'};
  return {row, part: row};
}
// 겹의 차례에 쓰는 갈래: part와 같되, 받쳐 입는 티(tee) 가운데 유니폼·운동 저지는 'kit' — 긴팔 티와 함께 고르면 유니폼이 위에 온다(이너·언더 제외). 겹쳐 고를 수 있는지는 'tee'와 같다(partOfPly).
const KIT = /저지|져지|농구|야구|배구|(?:홈|어웨이|원정|서드) ?킷|jersey/i;
export const plyPart = (part, name = '') => (part === 'tee' && (UNIFORM.test(name) || KIT.test(name)) && !UNDER_TEE.test(name) ? 'kit' : part), partOfPly = ply => (ply === 'kit' ? 'tee' : ply);
// 사람이 옷 상세에서 고른 줄: 노트 metadata.wardrobe.row(새 칸·DB 변경 없음). 없으면 ''.
export const rowSet = note => (WEAR_ROWS.includes(note?.metadata?.wardrobe?.row) ? note.metadata.wardrobe.row : '');
// 이름이 말하는 목 모양: 'wrap' 목을 감쌈(터틀넥·폴라·집업·스탠드카라) | 'collar' 깃이 있음 | 'bare' 깃이 없음(노카라·라운드·브이넥·카디건) | ''(말이 없음).
// 비슷하게 생긴 다른 말은 뺀다: 폴라플리스·폴라텍·폴라베어, 카라멜, 칼라블록·칼라풀·투칼라. 추천(받쳐 입기)과 입은 모습(깃 없는 겉옷)이 같이 쓴다.
const NO_COLLAR = /[노무] ?[카칼]라|[카칼]라 ?리스|collarless/i, WRAP_WORD = /터틀|폴라(?! ?(?:플리스|폴리스|텍|텍스|베어|로이드|리스))|모크 ?넥|하이 ?넥|롤 ?넥|집업|지퍼|(?:풀|하프|반) ?집|(?:스탠드|차이나) ?(?:[카칼]라|넥)|turtle|mock ?neck|high ?neck|roll ?neck|zip/i;
const COLLAR_WORD = /카라(?! ?(?:멜|반|비너))|(?<!투 ?|쓰리 ?|멀티 ?)칼라(?! ?(?:블[록럭]|풀|배색))|피케|폴로 ?(?:티|셔츠)|collar|pique/i, BARE_WORD = /[카가]디건|라운드|크루 ?넥|브이 ?넥|v-? ?neck|crew ?neck|cardigan/i;
export function neckWordOf(name) { const t = String(name || ''); return NO_COLLAR.test(t) ? 'bare' : WRAP_WORD.test(t) ? 'wrap' : COLLAR_WORD.test(t) ? 'collar' : BARE_WORD.test(t) ? 'bare' : ''; }
// 겉옷 이름으로 아는 깃: 'collar' | 'hood'(모자가 달림) | 'bare' | ''(모름). 조끼(민소매 겉옷)는 종류가 먼저라 '집업 조끼'도 깃 없음이고, '카라 조끼'처럼 깃이라고 말할 때만 깃 있음. 그림·소매까지 보는 마지막 판정은 wardrobe-worn-clip.mjs outerCollar.
const VEST = /조끼|(?<!하|인)베스트(?! ?셀러)|질레|민소매|슬리브리스|\bvest|gilet|sleeveless/i;
export function outerNeckOf(name) { const t = String(name || ''); return NO_COLLAR.test(t) ? 'bare' : COLLAR_WORD.test(t) ? 'collar' : /후드|후디|hood/i.test(t) ? 'hood' : VEST.test(t) || BARE_WORD.test(t) ? 'bare' : ''; }
// 옷 한 벌의 자리: outer·knit·shirt·tee·bottom·shoes·hat·acc 또는 hanger(종류 폴더가 없거나 모르는 이름).
export const clothKindOf = (kindName, name = '', set = '') => clothLayer(kindName, name, set).row;
// 옷 한 벌의 종류 이름: 옷이 든 폴더와 옷장 바로 아래 종류 폴더의 이름(같으면 하나). 옷장 바로 안이면 ''. 코디 줄·아이콘·시트 코디 탭이 같이 쓴다.
export function kindNameIn(folderId, rootId, folders = []) {
  const name = id => (folders || []).find(f => f.id === id)?.name, k = kindOf(folderId, rootId, folders);
  return [...new Set([folderId !== rootId && name(folderId), k && name(k)].filter(Boolean))].join(' ');
}
// 아이콘: 종류 폴더로 모르면 옷 이름으로. 미드레이어 줄의 재킷·조끼는 겉옷 모양이다.
export function kindIconOf(kindName, name = '', set = '') {
  const {row, part} = clothLayer(shapeOf(kindName) === 'hanger' ? name : kindName, name, set);
  return part === 'mid' ? 'outer' : row === 'acc' ? {face: 'glasses', neck: 'scarf'}[accSpot(name)] || 'acc' : KIND_ICONS[row] ? row : 'tee';
}

// '색' 칸 값 → 아이콘 색. 칸 이름이 '색'인 고르기 칸의 항목 이름을 보고 정한다(사람이 더한 색 이름은 기본 색).
const COLOR_WORDS = [
  [/흰|화이트|아이보리/, '#f4f2ec'], [/검|블랙/, '#2b2b2b'], [/회색|그레이|차콜/, '#8d8f93'], [/남색|네이비/, '#2d3c5c'],
  [/하늘/, '#9cc3e4'], [/파랑|파란|블루/, '#3f6fb5'], [/올리브/, '#6a7030'], [/카키/, '#948763'], [/초록|녹색|그린/, '#4f8a5b'],
  [/베이지|크림/, '#d9c8a6'], [/갈색|브라운|카멜/, '#7a5238'], [/분홍|핑크/, '#e2a5b5'], [/빨강|빨간|레드|와인/, '#a83a32'],
  [/노랑|노란|옐로/, '#e1c14a'], [/보라|퍼플/, '#6e5596'], [/주황|오렌지/, '#d9853b'],
];
export const colorCss = name => COLOR_WORDS.find(([re]) => re.test(String(name || '')))?.[1] || null;
export function colorOfItem(note, folderId, folders = []) {
  const prop = effectiveProps(folderId, folders).find(p => p.name === '색' && (p.type === 'select' || p.type === 'text'));
  if (!prop) return null;
  const raw = note?.props?.[prop.id];
  const name = prop.type === 'select' ? optionOf(prop, raw)?.name : (typeof raw === 'string' ? raw : '');
  if (!name) return null;
  return {name, css:colorCss(name)};
}

// ---------- 생활 › 옷장(LIFE-L2) ----------
export const SEASONS = Object.freeze(['봄', '여름', '가을', '겨울']);
export const HALF_TEE = '반팔 티셔츠', LONG_TEE = '긴팔 티셔츠';
export const DEFAULT_KINDS = Object.freeze(['상의', HALF_TEE, LONG_TEE, '하의', '겉옷', '신발', '모자', '소품']);
// 이미 있는 티셔츠 폴더가 그 소매를 맡는가: '티셔츠'처럼 소매를 말하지 않으면 둘 다, '반팔'·'긴팔 티'는 그 소매만.
const TEE_ANY = /^(티|티셔츠|t-?shirts?|tees?)$/i, SLEEVES = [[HALF_TEE, /반팔|반소매/], [LONG_TEE, /긴팔|긴소매/]];
const teeTaken = (kind, names) => { const own = SLEEVES.find(([k]) => k === kind)?.[1]; return !!own && names.some(n => TEE_ANY.test(n.trim()) || own.test(n)); };
// [＋ 새 옷]에서 고를 종류: 지금 있는 종류 폴더 + 아직 없는 기본 종류({id:null} — 고르고 저장할 때 폴더를 만든다).
export function kindChoices(rootId, folders = []) {
  const now = rootId ? kindFolders(rootId, folders) : [], names = new Set(now.map(f => f.name));
  return [...now.map(f => ({id:f.id, name:f.name})), ...DEFAULT_KINDS.filter(n => !names.has(n) && !teeTaken(n, [...names])).map(name => ({id:null, name}))];
}
export const propNamed = (props, name, type = null) => (props || []).find(p => p.name === name && (!type || p.type === type)) || null;
// 입은 날 목록(새 날 먼저, 같은 날 한 번, 365개까지). 노트 metadata.wardrobe.worn.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
import {WORN_MAX, cleanWorn} from './worn-days.mjs'; // 입은 날 목록 모양은 가벼운 파일 한 곳(첫 화면 사슬의 basket-data.js도 그 파일만 가져온다)
export {WORN_MAX, cleanWorn};
export const wornDays = note => cleanWorn(note?.metadata?.wardrobe?.worn);
// 'n일 전' — 오늘보다 뒤 날짜는 '오늘'로 본다.
export function agoText(day, today) {
  if (!DAY.test(String(day || '')) || !DAY.test(String(today || ''))) return '';
  const n = Math.round((Date.parse(today + 'T00:00:00Z') - Date.parse(day + 'T00:00:00Z')) / 864e5);
  return n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 전`;
}
// 가격 칸: 쉼표·공백·'원'을 떼고 숫자만. 빈 글 = null(지움), 숫자가 아니면 undefined(저장 안 함).
export function parsePrice(raw) {
  const t = String(raw ?? '').replace(/[,\s원]/g, '');
  if (!t) return null;
  return /^\d{1,12}$/.test(t) ? Number(t) : undefined;
}
export const priceText = v => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('ko-KR') : '');

// ---------- [자세히] 보기(요청 4749번) ----------
// 보기 모양은 옷장 폴더 보기 설정 table_view.wardrobe.look('detail', 없으면 그림 칸)에 서버 저장. 다른 설정은 그대로 둔다.
export const wardrobeLook = folder => (folder?.table_view?.wardrobe?.look === 'detail' ? 'detail' : 'grid');
export function wardrobeLookView(folder, look) {
  const {look:_, ...rest} = folder?.table_view?.wardrobe || {};
  return patchTableView(folder?.table_view, {wardrobe:{...rest, on:true, ...(look === 'detail' ? {look} : {})}});
}
// 날씨 지역(요청 4756, weather-regions.mjs '59,127 서울 마포구'): 보기 설정 한 칸만 바꾼다.
export const wardrobeRegionView = (folder, region) => patchTableView(folder?.table_view, {wardrobe:{...(folder?.table_view?.wardrobe || {}), on:true, region}});
// 코디 그림을 펼친 코디로 볼까(요청 4756, wardrobe-worn.md): worn = false만 적고, 없으면 입은 모습.
export const wardrobeWorn = folder => folder?.table_view?.wardrobe?.worn !== false;
export function wardrobeWornView(folder, worn) {
  const {worn:_, ...rest} = folder?.table_view?.wardrobe || {};
  return patchTableView(folder?.table_view, {wardrobe:{...rest, on:true, ...(worn ? {} : {worn:false})}});
}
// 시트 연결(요청 4756, wardrobe-sheet-model.mjs sourceValue): 보기 설정 한 칸만 바꾼다.
export const wardrobeSourceView = (folder, source) => patchTableView(folder?.table_view, {wardrobe:{...(folder?.table_view?.wardrobe || {}), on:true, source}});
export const CONDITION = '옷 상태', FAVORITE = '애착템', CONDITIONS = Object.freeze(['좋음', '보통', '수선 필요']);
export const DETAIL_PROPS = Object.freeze([CONDITION, FAVORITE, '특이사항', '실측']);
// 예전에 만든 옷장에 없는 [자세히] 칸을 더한 칸 세트. 사람이 지운 칸은 되살리지 않는다. 더할 것이 없으면 null.
export function withDetailProps(folder, folders, rand) {
  const def = Array.isArray(folder?.props_def) ? folder.props_def : [], have = new Set([...def, ...effectiveProps(folder?.id, folders)].map(p => p.name));
  const need = DETAIL_PROPS.filter(n => !have.has(n));
  return need.length ? templateDef(def, 'wardrobe', rand, need) : null;
}
// ---------- 핏·실측 숫자 칸(요청 4749번, 설계 docs/design/wardrobe.md 11-5 결정 15) ----------
// 종류 폴더(상의·하의·겉옷…)마다 맞는 칸만 그 폴더의 칸 세트에 둔다 — 종류를 바꾸면 그 종류의 칸이 나온다. 신발·소품 등은 없음.
export const FIT = '핏', FITS = Object.freeze(['끼임', '딱', '적당', '큼']), MEASURE_MEMO = '실측';
const TOP = ['어깨', '가슴 단면', '총장', '소매'], BOTTOM = ['허리 단면', '엉덩이 단면', '허벅지 단면', '밑위', '밑단', '총장'];
export const measureNames = kindName => ({top:TOP, outer:TOP, bottom:BOTTOM})[shapeOf(kindName)] || [];
// 종류 폴더에 아직 없는 핏·실측 칸을 더한 칸 세트. 사람이 지운 칸은 되살리지 않는다. 더할 것이 없거나 자리가 없으면 null.
export function withMeasureProps(folder, folders, rand) {
  const names = measureNames(folder?.name); if (!names.length) return null;
  const def = Array.isArray(folder.props_def) ? folder.props_def : [], have = new Set([...def, ...effectiveProps(folder.id, folders)].map(p => p.name));
  const need = [{name:FIT, type:'select', options:[['끼임', 4], ['딱', 2], ['적당', 3], ['큼', 1]]}, ...names.map(name => ({name, type:'number', unit:'cm'}))].filter(p => !have.has(p.name));
  if (!need.length) return null;
  try { return propsDef(def, need, rand); } catch { return null; }
}
// cm 칸: 'cm'·공백을 떼고 0~999.99. 빈 글 = null(지움), 숫자가 아니면 undefined(저장 안 함).
export function parseMeasure(raw) {
  const t = String(raw ?? '').replace(/cm|\s/gi, '');
  if (!t) return null;
  return /^\d{1,3}(\.\d{1,2})?$/.test(t) ? Number(t) : undefined;
}
// 목록 한 줄: '어깨 47.5 · 가슴 단면 55.5 · 총장 66cm'. 적은 칸이 없으면 ''.
export function measureText(note, props, kindName) {
  const got = measureNames(kindName).map(name => [name, note?.props?.[propNamed(props, name, 'number')?.id]]).filter(([, v]) => typeof v === 'number');
  return got.length ? got.map(([name, v]) => `${name} ${v}`).join(' · ') + 'cm' : '';
}
export const textIn = (note, props) => name => { const p = propNamed(props, name), v = p && note?.props?.[p.id]; return p && (p.type === 'select' ? optionOf(p, v)?.name : typeof v === 'string' ? v.trim() : '') || ''; };
// 사진 옆 한 줄: 브랜드 · 색 · 사이즈 · 핏 · 계절. 빈 칸은 건너뛴다.
export function detailLine(note, props) {
  const text = textIn(note, props), fit = text(FIT);
  const seasons = SEASONS.filter(s => { const p = propNamed(props, s, 'check'); return p && note?.props?.[p.id] === true; }).join('·');
  return [text('브랜드'), text('색'), text('사이즈'), fit && `핏 ${fit}`, seasons].filter(Boolean);
}
// 색이 비슷한 옷을 가르는 정보(코디의 옷 이름 뒤): 재질 · 핏 · 색. 긴 재질 글은 줄인다.
const CLOTH_TEXT = 20;
export function traitsOf(note, props) {
  const text = textIn(note, props), made = text('재질').replace(/\s+/g, ' '), fit = text(FIT);
  return [made.length > CLOTH_TEXT ? `${made.slice(0, CLOTH_TEXT).trim()}…` : made, fit && `핏 ${fit}`, text('색')].filter(Boolean);
}

// ---------- 지난 옷(요청 4851번, 설계 docs/design/wardrobe.md 12절) ----------
// 팔았거나 준 옷의 보관함. 새 표 없이 노트 칸 넷(보낸 사유·보낸 날·판 값·보낸 한마디)이고, '보낸 사유' 값이 있으면 지난 옷이다. 산 날·산 값은 있던 칸('산 날'·'가격') 그대로.
// 옷장 폴더는 칸 20개(서버 상한)가 이미 차 있어 네 칸은 종류 폴더마다 같은 id로 둔다 — 종류를 옮겨도 값이 그대로 이어진다. 그래서 읽을 때는 그 옷의 폴더가 아니라 옷장 전체에서 칸을 찾는다.
export const PAST_CLOTH = '지난 옷', BOUGHT_DAY = '산 날', BOUGHT_PRICE = '가격';
export const CLOTH_PAST_PROPS = Object.freeze([{name:REASON, type:'select', options:[['당근', 6], ['나눔', 3], ['버림', 8]]}, DAY_PROP, PRICE_PROP, MEMO_PROP]);
export const PAST_NAMES = Object.freeze([REASON, PAST_DAY, PAST_PRICE, PAST_MEMO]);
export function clothPastProps(rootId, folders = []) {
  const all = [...effectiveProps(rootId, folders), ...kindFolders(rootId, folders).flatMap(ownProps)];
  return CLOTH_PAST_PROPS.map(w => all.find(p => p.name === w.name && p.type === w.type)).filter(Boolean);
}
// 네 칸을 둘 폴더들: 종류 폴더 모두, 종류가 하나도 없으면 옷장 폴더.
export const clothPastPlaces = (rootId, folders = []) => { const kinds = kindFolders(rootId, folders).map(f => f.id); return kinds.length ? kinds : [rootId]; };
// 한 옷에서 읽고 쓰는 칸: 그 폴더의 칸 + 지난 옷 칸 넷.
export const clothProps = (folderId, rootId, folders = []) => [...effectiveProps(folderId, folders).filter(p => !CLOTH_PAST_PROPS.some(w => w.name === p.name && w.type === p.type)), ...clothPastProps(rootId, folders)];
// 지난 옷이면 {reason, day, memo, price, boughtDay, boughtPrice}, 아니면 null.
export function pastCloth(note, props) {
  const past = readPast(note, props); if (!past) return null;
  const val = (name, type) => { const p = propNamed(props, name, type); return p ? note.props?.[p.id] : null; }, day = val(BOUGHT_DAY, 'date'), price = val(BOUGHT_PRICE, 'number');
  return {...past, boughtDay:typeof day === 'string' ? day : '', boughtPrice:typeof price === 'number' ? price : null};
}
// 다시 옷장으로: 사유만 비운다(보낸 날·판 값·한마디는 남아, 다시 보낼 때 채워져 있다).
export const clothBackPatch = props => { const r = reasonProp(props); return r ? {[r.id]:null} : null; };
const won = v => (typeof v === 'number' ? `${priceText(v)}원` : '');
// '2025. 3. 5. · 39,000원 → 2026. 12. 1. · 20,000원'. 모르는 쪽은 빈다.
export function dealText(past) {
  const side = (day, price) => [shortDay(day), won(price)].filter(Boolean).join(' · '), bought = side(past.boughtDay, past.boughtPrice), sold = side(past.day, past.price);
  return sold ? [bought, sold].join(bought ? ' → ' : '→ ') : bought;
}
// 목록 위 한 줄: '산 값 78,000원 · 판 값 35,000원'. 적은 값이 하나도 없으면 ''.
export function dealSum(pasts) {
  const sum = key => { const got = pasts.map(p => p?.[key]).filter(v => typeof v === 'number'); return got.length ? won(got.reduce((a, b) => a + b, 0)) : ''; }, bought = sum('boughtPrice'), sold = sum('price');
  return [bought && `산 값 ${bought}`, sold && `판 값 ${sold}`].filter(Boolean).join(' · ');
}
// 찾기 표시: 옷장 폴더 나무 안 지난 옷인가(note.props만 있으면 된다).
export const isPastCloth = (note, folders) => { const r = wardrobeFolder(folders); return !!r && !!readPast(note, clothPastProps(r.id, folders)); };
