// 돌아보기 보고서(요청 4182)의 사진 알아보기 한 곳(화면·네트워크 없음): 하루 기록 한 행 → 쓸 사진 목록(글 안 사진 + 첨부), 무엇을 찍은 사진인지, 사진 설명.
// - 글 안 사진(metadata.body_photos·글의 drive:<id>)은 첨부와 똑같이 다룬다. 같은 사진이 두 곳에 있으면 글 안의 것 하나만.
// - 무엇을 찍었는지는 새로 알아보지 않고 이미 있는 '찾는 말'(app_photo_words)로 먼저, 없으면 사진 바로 앞뒤 글로 짐작한다. 모르면 ''(빈 값).
// - 설명은 사진에 쓴 코멘트 → 글 안 사진이면 바로 앞뒤 문단 → 없음(화면은 날짜만). 그날의 짧은 말은 설명으로 쓰지 않는다.
import {diaryPhotos, diaryBodyPhotos, photoComments} from './diary-data.js';
import {photoOrigins} from './diary-list-model.mjs';
import {takenOtherDay} from './photo-taken-model.mjs';
import {privateLine} from './review-private.mjs';
import {seoulDateKey} from './meeting-time.js';

export const CAP_MAX = 28;
// 찾는 말 사전(app/photo-labels/ko-dict.tsv)의 분류 → 사진의 종류. 자동 말은 label 'clip:<판>:<분류>-<번호>'에 분류가 들어 있다.
const KIND = {person:'life', animal:'life', food:'food', text:'paper', nature:'view', plant:'view', weather:'view'};
const LIFE = /(사람|셀카|가족|친구|아이|아기|어린이|부부|단체 ?사진|얼굴|인물|강아지|고양이|반려|멍멍|산책하는 개|^개$)/;
const VIEW = /(바다|해변|하늘|노을|일몰|일출|풍경|강가|호수|숲|단풍|꽃|벚꽃|나무|공원|산길|산책길|정상|들판|눈길|야경|섬|계곡|폭포|마을|골목|한옥|기찻길|창밖)/;
const FOOD = /(맥주|생맥주|소주|와인|막걸리|칵테일|술잔|맥주잔|안주|커피|라떼|음료|케이크|디저트|파스타|피자|스테이크|샐러드|국수|라면|우동|칼국수|냉면|쌀국수|짜장면|짬뽕|떡볶이|김밥|초밥|회덮밥|비빔밥|덮밥|볶음밥|국밥|찌개|전골|삼겹살|갈비|고기|치킨|족발|보쌈|수육|만두|돈가스|카레|햄버거|샌드위치|전복|조개구이|생선구이|매운탕|반찬|김치|음식|상차림|요리|식사|도시락|과일|딸기|아이스크림|(?<![가-힣])(?:죽|떡|굴|빵|귤)(?![가-힣]{2}))/g;
const EATING = /(먹었|먹고|먹은|맛있|마셨|마시|점심|저녁은|아침은|한 잔|한잔|술자리)/;
const PAPER = /(포스터|영화 ?(표|티켓|전단)|화면|캡처|캡쳐|스크린샷|문서|영수증|안내문|전단|현수막|공지|메뉴판|표지|명함|명세서|안내장)/;
const SURE_PAPER = /(포스터|화면|캡처|캡쳐|스크린샷|영수증|전단지|문서 ?스캔)/; // 사람 얼굴이 함께 보여도 포스터·갈무리다
const words = v => (Array.isArray(v) ? v : []);
const kindOfWord = w => {
  const cat = /^clip:\d+:([a-z]+)-/.exec(w.label || '')?.[1];
  if (/^ocr:/.test(w.label || '')) return '';
  if (PAPER.test(w.word) || cat === 'text') return 'paper';
  return KIND[cat] || (LIFE.test(w.word) ? 'life' : foodName(w.word) ? 'food' : VIEW.test(w.word) ? 'view' : '');
};
export function foodName(text) { const hit = String(text || '').match(FOOD); return hit ? hit.sort((a, b) => b.length - a.length)[0] : ''; }
// 먹은 것 칸에 쓸 이름: 찾는 말 → 앞뒤 글 차례로, '음식'·'식사' 같은 두루뭉술한 말은 이름으로 쓰지 않는다(없으면 빈 값 = 날짜만).
export function foodLabel(list, ...texts) {
  for (const t of [...words(list).map(w => w.word), ...texts]) { const hit = (String(t || '').match(FOOD) || []).map(x => x.replace(/^(맥주|소주|와인|막걸리)잔$/, '$1')).filter(x => !/^(음식|상차림|요리|식사|반찬|안주|술잔|음료|고기|디저트)$/.test(x)).sort((a, b) => b.length - a.length)[0]; if (hit) return hit; }
  return '';
}
// 'life'(사람·반려동물) · 'view'(풍경) · 'food' · 'paper'(글자 많은 그림·화면·포스터) · ''(모름)
export function subjectOf(list, near = '') {
  const sum = {life:0, view:0, food:0, paper:0}, rows = words(list);
  if (rows.some(w => SURE_PAPER.test(w.word) && !/^ocr:/.test(w.label || ''))) return 'paper';
  for (const w of rows) { const k = kindOfWord(w); if (k) sum[k] += w.origin === 'me' ? 2 : 0.5 + Math.min(1, Math.max(0, w.score || 0)); }
  if (rows.filter(w => /^ocr:/.test(w.label || '')).length >= 8) sum.paper += 2; // 사진에서 읽은 글자 낱말이 많다
  const top = Object.entries(sum).sort((a, b) => b[1] - a[1])[0];
  if (top[1] > 0) return sum.life > 0 && top[0] !== 'paper' && sum.life >= top[1] * 0.6 ? 'life' : top[0];
  const s = String(near || '');
  return PAPER.test(s) ? 'paper' : foodName(s) && (EATING.test(s) || !LIFE.test(s)) ? 'food' : LIFE.test(s) ? 'life' : VIEW.test(s) ? 'view' : '';
}

// ---- 글 안 사진의 앞뒤 문단 ----
const DRIVE = /^drive:([A-Za-z0-9_-]{1,200})$/;
const textOf = n => (n?.type === 'text' ? String(n.text || '') : Array.isArray(n?.content) ? n.content.map(textOf).join('') : '');
const idsOf = (n, out = []) => { if (n?.type === 'image') { const m = DRIVE.exec(String(n.attrs?.src || '')); if (m) out.push(m[1]); } if (Array.isArray(n?.content)) for (const c of n.content) idsOf(c, out); return out; };
// {파일 id: {before, after}} — 사진(여러 장이면 묶음째) 바로 앞 문단과 바로 뒤 문단.
export function nearTexts(doc) {
  const blocks = (doc?.doc?.content || doc?.content || []).map(n => ({ids:idsOf(n), text:textOf(n).replace(/\s+/g, ' ').trim()})).filter(b => b.ids.length || b.text), out = {};
  for (let i = 0; i < blocks.length; i++) {
    if (!blocks[i].ids.length) continue;
    let a = i, b = i;
    while (a > 0 && blocks[a].ids.length && !blocks[a].text) a--;
    while (b < blocks.length - 1 && blocks[b].ids.length && !blocks[b].text) b++;
    const own = blocks[i].text; // 한 문단 안에 글과 사진이 함께 있으면 그 글
    for (const id of blocks[i].ids) out[id] = {before:own || (a < i ? blocks[a].text : ''), after:b > i ? blocks[b].text : ''};
  }
  return out;
}
const clip = s => { const t = [...s]; if (t.length <= CAP_MAX) return s; const cut = t.slice(0, CAP_MAX).join(''), at = cut.lastIndexOf(' '); return `${at > 8 ? cut.slice(0, at) : cut}…`; };
const pieces = s => s.split(/(?<=[.!?…])\s+/).map(x => x.trim()).filter(Boolean);
// 앞 문단의 마지막 문장, 뒤 문단의 첫 문장 가운데 하나. 사진에 붙은 말·종류와 맞는 쪽을 먼저, 같으면 앞 문단. 옮기지 않는 이야기(가족 건강·약 등)는 쓰지 않는다.
export function captionOf(near, list = [], kind = '') {
  const before = pieces(near?.before || '').at(-1) || '', after = pieces(near?.after || '')[0] || '';
  const fit = s => (!s || privateLine(s) ? -1 : (words(list).some(w => w.word.length >= 2 && s.includes(w.word)) ? 2 : 0) + (kind && kind === subjectOf([], s) ? 1 : 0));
  const best = [[before, fit(before)], [after, fit(after)]].filter(x => x[1] >= 0).sort((a, b) => b[1] - a[1])[0]?.[0] || '';
  return clip(best.replace(/[.。]$/, ''));
}

// ---- 하루 기록 한 행의 사진 ----
// 첨부 사진은 그날 찍은 것만(다른 날 찍은 사진은 하루 기록 화면처럼 뺀다), 글 안 사진은 사용자가 그날 글에 넣은 것이라 찍은 날을 보지 않는다.
export function diaryPhotoItems(row) {
  const day = row?.journal_day, near = nearTexts(row?.doc), notes = photoComments(row), origins = photoOrigins(row), out = [], seen = new Map();
  const same = f => [origins[f.drive_file_id], f.taken_at && f.file_name ? `${f.file_name}|${f.taken_at}` : '', f.file_name && f.size_bytes ? `${f.file_name}|${f.size_bytes}` : '', f.drive_file_id].filter(Boolean);
  for (const [body, files] of [[true, diaryBodyPhotos(row)], [false, diaryPhotos(row).filter(f => !takenOtherDay(f, day))]]) {
    for (const file of files) {
      const id = file.drive_file_id, had = same(file).map(k => seen.get(k)).find(Boolean);
      if (had) { if (notes[id] && !had.note) had.note = notes[id]; continue; }
      const origin = /^(onedrive|phone):(.+)$/.exec(origins[id] || ''), p = {id, file, body, note:notes[id] || '', near:near[id] || null, targets:[{source:'gdrive', key:id}, ...(origin ? [{source:origin[1], key:origin[2]}] : [])]};
      out.push(p); for (const k of same(file)) seen.set(k, p);
    }
  }
  return out;
}

// ---- 별표 ----
// 돌아보기 사진 가리키기(ref)와 그 사진의 날 → 별표(app_diary_stars)를 두는 자리 [{source, key, day}]. 사진 화면·하루 기록과 같은 열쇠다.
//   'od:<id>' = 원드라이브, 'ph:<번호>' = 폰('ms:<번호>'),
//   'att:<노트>:<파일>' = 하루 기록에 넣은 사진('upload') + 원드라이브·폰에서 가져온 것이면 그 원본(사진 화면은 원본만 본다).
// row = att의 하루 기록 행. 없거나 그 파일이 없으면 빈 목록(별표를 둘 곳이 없다).
export function starTargets(ref, day, row = null) {
  const m = /^(od|ph):(.+)$/.exec(String(ref || ''));
  if (m) return day ? [{source:m[1] === 'od' ? 'onedrive' : 'phone', key:m[1] === 'od' ? m[2] : `ms:${m[2]}`, day}] : [];
  const id = /^att:[0-9a-f-]{36}:(.+)$/i.exec(String(ref || ''))?.[1];
  const file = id && row?.journal_day ? (Array.isArray(row.attachments) ? row.attachments : []).find(f => f?.drive_file_id === id) : null;
  if (!file) return [];
  const origin = /^(onedrive|phone):(.+)$/.exec(photoOrigins(row)[id] || ''), taken = Date.parse(file.taken_at || '');
  return [{source:'upload', key:id, day:row.journal_day}, ...(origin ? [{source:origin[1], key:origin[2], day:Number.isFinite(taken) ? seoulDateKey(new Date(taken)) : row.journal_day}] : [])];
}
