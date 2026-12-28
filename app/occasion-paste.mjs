// OCCASIONS(설계 docs/design/occasions.md 2-5절, 결정 docs/design/approved/occasions.md): 청첩장·부고 글을 붙여 넣으면 칸을 채워 주는 읽기 규칙.
// - 정해진 규칙(정규식)만 쓴다. 서버·AI를 부르지 않고, 붙인 글 원문은 어디에도 보내거나 저장하지 않는다(화면 안에서 읽고 칸 값만 돌려준다).
// - 계좌·전화 모양 숫자 묶음은 읽기 전에 지우고 어느 칸에도 넣지 않는다. 서버(migration 20261226160000 private.app_occasion_clean)도 같은 규칙으로 한 번 더 지운다.
// - 못 읽은 칸은 비운다(지어내지 않는다). 순수 함수 — 화면·시계·기기 저장을 쓰지 않는다(오늘 날짜는 받는다).
// 서버 함수와 글자 하나까지 같은 규칙(tests/occasion-paste.test.mjs가 두 파일의 규칙 글자를 견준다. 본보기 표 tests/occasion-clean-cases.json).
//   ① 어디서나: 하이픈으로 이은 숫자 묶음의 숫자가 9개 이상이거나 붙어 있는 숫자가 10개 이상이면 지운다.
//   ② 같은 줄이나 바로 앞뒤 줄에 은행·계좌·예금주·입금·송금·'마음 전하실 곳' 같은 말이 있으면: 그 줄에서 빈칸·점·하이픈으로 끊은 숫자 묶음(합 9개 이상)과
//      붙은 숫자 9개 이상도 지운다. 날짜·시각·금액은 먼저 떼어 두고 남긴다.
// 남는 한계: 그런 말이 가까이 없는 줄의 빈칸·점으로 끊은 숫자는 남는다. 숫자 사이를 글자로 끊거나 한글로 적은 숫자도 남는다.
const NUMS = /\d{2,6}(?:[-–] ?\d{2,7}){1,3}|\d{10,}/g;
export const WORDS_SRC = '은행|뱅크|농협|수협|신협|축협|우체국|새마을|금고|증권|카카오|토스|계좌|예금주|입금|송금|이체|마음 ?전하실|보내실 ?곳';
export const KEEP_SRC = '(?:19|20)[0-9]{2} ?[-./년] ?[0-9]{1,2} ?[-./월] ?[0-9]{1,2}(?: ?일)?(?![-–.]?[0-9])|[0-9]{1,2} ?월 ?[0-9]{1,2} ?일|[0-9]{1,2}:[0-9]{2}|[0-9]{1,2} ?시(?: ?[0-9]{1,2} ?분)?|[0-9]{1,3}(?:,[0-9]{3})+(?: ?원)?|[0-9]+ ?(?:만 ?원|천 ?원|원|만)';
export const GROUP_SRC = '[0-9]{1,7}(?:[-–. ][0-9]{1,7}){1,5}|[0-9]{9,}';
const WORDS = new RegExp(WORDS_SRC), KEEP = new RegExp(KEEP_SRC), KEEP_ALL = new RegExp(KEEP_SRC, 'g'), GROUP = new RegExp(GROUP_SRC, 'g');
const isPhone = s => /^0\d{1,2}[-–. ]/.test(s) || /^01\d{8,9}$/.test(s);
const digits = s => s.replace(/\D/g, '').length;
const pad = n => String(n).padStart(2, '0');

/** 계좌·전화 모양 숫자 묶음을 지운다. 돌려줌 {text, acct(계좌 모양 수), phone(전화 모양 수)}. */
export function stripNumbers(raw) {
  let acct = 0, phone = 0;
  const cut = (m, min) => { if (digits(m) < min) return m; if (isPhone(m)) phone++; else acct++; return ''; };
  const lines = String(raw ?? '').replace(NUMS, m => cut(m, 9)).split('\n'), near = lines.map(l => WORDS.test(l));
  const text = lines.map((line, i) => {
    if (!(near[i] || near[i - 1] || near[i + 1])) return line;
    const kept = line.match(KEEP_ALL) || [];
    return line.split(KEEP).map((part, k) => part.replace(GROUP, m => cut(m, 9)) + (kept[k] || '')).join('');
  }).join('\n');
  return {text, acct, phone};
}
/** 저장할 글자 칸 하나를 다듬는다(숫자 묶음 지우기 + 겹친 빈칸 줄이기 + 앞뒤 빈칸). 서버 함수와 같은 결과. 돌려줌 {text, cut(지운 묶음 수)}. */
export function cleanField(raw) {
  const {text, acct, phone} = stripNumbers(raw);
  return {text: text.replace(/[ \t]*\n[ \t]*/g, '\n').replace(/[ \t]{2,}/g, ' ').replace(/^[ \t\n]+|[ \t\n]+$/g, ''), cut: acct + phone};
}

const NM = '([가-힣]{2,4})';
const KIND_RULES = [
  ['funeral', /부고|訃告|별세|소천|영면|빈소|발인|故/],
  ['first_birthday', /돌잔치|첫돌|첫 ?생일/],
  ['wedding', /결혼|혼례|예식|신랑|신부|웨딩/],
  ['opening', /개업|개소|개원|오픈/],
  ['birthday', /생일|생신|환갑|칠순|팔순/],
];
const RELATIVES = '부친|모친|조부|조모|빙부|빙모|장인|장모|시부|시모|배우자|남편|아내|형제|자녀';

/**
 * 붙여 넣은 글을 읽는다. today = 'YYYY-MM-DD'(해가 없는 날짜를 다가오는 날로 잡는 기준).
 * 돌려줌 {kind, names[], date, time, place, memo, acct, phone, miss[]} — 못 읽은 칸은 ''이고 miss에 이름(name·date·place)이 든다.
 */
export function readPaste(raw, today) {
  const {text, acct, phone} = stripNumbers(raw);
  const lines = text.split(/\n/).map(s => s.trim()).filter(Boolean), all = lines.join('\n');
  const r = {kind: '', names: [], date: '', time: '', place: '', memo: '', acct, phone, miss: []};
  r.kind = KIND_RULES.find(([, re]) => re.test(all))?.[0] || '';
  const push = n => { if (n && !r.names.includes(n)) r.names.push(n); };
  if (r.kind === 'funeral') {
    const rel = all.match(new RegExp(NM + '\\s*(?:님|씨|[가-힣]{0,6})?의\\s*(' + RELATIVES + ')'));
    if (rel) { push(rel[1]); r.memo = rel[2] + '상'; }
    push(all.match(new RegExp('상주\\s*[:：]?\\s*' + NM))?.[1]);
  } else if (r.kind === 'wedding') {
    for (const k of ['신랑', '신부']) push(all.match(new RegExp(k + '\\s*[:：]?\\s*' + NM))?.[1]);
    if (!r.names.length) { const m = all.match(new RegExp(NM + '\\s*[♥♡·&]\\s*' + NM)); if (m) { push(m[1]); push(m[2]); } }
  } else push(all.match(new RegExp(NM + '\\s*(?:님|씨)?의?\\s*(?:돌잔치|첫돌|개업|생일|생신)'))?.[1]);

  const DATE = /\d{1,2}\s*월\s*\d{1,2}\s*일|20\d{2}\s*[.\-/]\s*\d{1,2}\s*[.\-/]\s*\d{1,2}/;
  const dateLine = (r.kind === 'funeral' && lines.find(l => /발인/.test(l) && DATE.test(l))) || lines.find(l => DATE.test(l)) || '';
  const valid = (y, mo, d) => { const t = new Date(Date.UTC(+y, +mo - 1, +d)); return t.getUTCMonth() === +mo - 1 && t.getUTCDate() === +d ? `${y}-${pad(mo)}-${pad(d)}` : ''; };
  let m = dateLine.match(/(20\d{2})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/);
  if (m) r.date = valid(m[1], m[2], m[3]);
  else if ((m = dateLine.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)) && /^\d{4}-\d{2}-\d{2}$/.test(today || '')) {
    const y = +today.slice(0, 4);                       // 해가 없으면 다가오는 날
    let s = valid(y, m[1], m[2]);
    // 방금 지난 날(60일 안)은 지난 그날로 둔다: 1월 초에 붙인 '12월 30일'을 1년 뒤로 잡지 않게(텔레그램 봇·글 속 날짜와 같은 수).
    const ago = d => d ? Math.round((Date.parse(today) - Date.parse(d)) / 864e5) : -1, last = valid(y - 1, m[1], m[2]);
    if (s && s > today && ago(last) >= 0 && ago(last) <= 60) s = last;
    else if (s && s < today && ago(s) > 60) s = valid(y + 1, m[1], m[2]);
    r.date = s;
  }
  const after = m ? dateLine.slice(dateLine.indexOf(m[0]) + m[0].length) : dateLine;
  if ((m = after.match(/(오전|오후|낮|저녁|밤)?\s*(\d{1,2})\s*시\s*(?:(\d{1,2})\s*분|(반))?/))) {
    let h = +m[2];
    if (/오후|저녁|밤/.test(m[1] || '') && h < 12) h += 12;
    const min = m[4] ? 30 : +(m[3] || 0);
    if (h < 24 && min < 60) r.time = pad(h) + ':' + pad(min);
  } else if ((m = after.match(/(\d{1,2}):(\d{2})/)) && +m[1] < 24 && +m[2] < 60) r.time = pad(m[1]) + ':' + m[2];
  if (!r.date) r.time = '';

  const pl = lines.map(l => l.match(/^(?:장소|예식장|빈소|식장|오시는 ?길)\s*[:：]?\s*(.+)$/)).find(Boolean);
  if (pl) r.place = pl[1].trim();
  else r.place = lines.find(l => /웨딩홀|컨벤션|예식장|호텔|장례식장|회관|성당|교회/.test(l) && l.length < 40) || '';
  r.place = r.place.slice(0, 120);
  if (r.kind === 'funeral' && r.date) r.memo = [r.memo, `발인 ${+r.date.slice(5, 7)}/${+r.date.slice(8)}`].filter(Boolean).join(' · ');
  r.miss = [['name', r.names[0]], ['date', r.date], ['place', r.place]].filter(([, v]) => !v).map(([k]) => k);
  return r;
}
/** 채운 뒤 한 줄 안내. */
export function pasteNote(r) {
  return [r.miss.length ? `${r.miss.length}칸은 못 읽었어요` : '읽은 칸을 확인해 주세요', r.acct ? `계좌번호 ${r.acct}곳은 넣지 않았어요` : ''].filter(Boolean).join(' · ');
}
