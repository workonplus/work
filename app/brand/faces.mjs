// APP-올인원다이어리 단계 2(docs/design/allinone-diary-plan.md): 같은 코드에 얼굴 둘. 얼굴마다 다른 것은 이 파일 한 곳에만 둔다.
// DOM·네트워크·기기 저장소 없음. 어떤 얼굴인지는 빌드가 정한다(app/brand/face.mjs 한 줄, scripts/brand-face.mjs가 고쳐 씀).
// 실행 중 사용자 조작·로컬 저장으로 바뀌지 않는다. 주소로 갈리는 것은 이름·아이콘 하나뿐이다(아래 onHost, 이슈 5561).
//
// 앱 이름은 복둥닷컴(2026-12-29 사용자 결정 BRAND-복둥닷컴). 보이는 이름은 아래 NAME 한 줄에서만 나온다: 화면 JS는 brand.mjs APP_NAME·appName('은')을 쓴다.
//   불러오기를 쓸 수 없는 HTML·설치 정보·다리 두 파일만 같은 글자를 적는다(tests/brand-app-name.test.mjs가 같은지 본다).
// 기본 아이콘은 app/app-icon.svg(scripts/app-icon/build-app-icons.py), 사람마다 고른 그림은 app/app-icon.js.
// nojo = 저장소 그대로(단어표 빈칸), girok = 단어를 바꾼 운영 배포(girok-words.mjs). id는 빌드·시험이 부르는 이름이다.
//
// menu: 켜진 메뉴 id(app/menu-model.mjs ITEMS의 id). views: 켜진 화면(라우터 이름).
//   단계 2에서는 목록만 둔다. 실제로 메뉴·경로를 빼고 서버가 거절하는 일은 단계 3(화면 숨김이 아니라 제거 + 서버 거절, AGENTS.md 5절).
// words: 노조 색 글자 → 이 얼굴의 글자. 화면 글자는 app/brand/brand.mjs의 word()를 거쳐 나온다.
//   girok 표는 app/brand/girok-words.mjs 한 곳(2026-11-20 사용자 결정 단어, S67-43). 바꿀 때는 그 표만 고친다.

import {GIROK_WORDS} from './girok-words.mjs';

const ALL_MENU = Object.freeze(['home', 'calendar', 'note', 'files', 'team', 'life']); // LIFE-L1: [생활]. NAV-잊지말기메뉴뺌: 'basket'은 메뉴가 아니다(홈 줄로만, views에는 그대로). NAV-파일안브리핑 → V93-FT1(2026-12-09): 'brief'(자료 요약)는 메뉴도 화면도 아니다(옛 주소 ?view=brief는 라우터가 [파일]로). S71-61: 'hwp'는 메뉴가 아니다(노트 안 화면, views에는 그대로). NAV-조직사업합침: 'meetings'는 메뉴가 아니다([조직·사업] 'team' 안 큰 탭). NAV-파일·읽기합침: 자료실·저장한 글·읽을 거리·아스날은 [파일]·[읽기] 안 하위 줄, 통화·텔레그램은 내 프로필 줄(views에는 그대로)
const ALL_VIEWS = Object.freeze(['home', 'basket', 'reading', 'calendar', 'tasks', 'diary', 'projects', 'library', 'files', 'meetings', 'team', 'weekly', 'hwp', 'profile', 'settings', 'updates', 'whatsnew', 'review', 'lock', 'feedback', 'signups', 'blog', 'search', 'photos', 'calls', 'telegram', 'arsenal', 'outside', 'recs', 'habits', 'wardrobe', 'plants', 'mind', 'occasions', 'goals', 'study']);
// 기록+에서 빠지는 것(계획 '남기는 것 / 빼는 것'): News·아스날, 통화·텔레그램(원래 운영자 전용). 브리핑 룸(brief)은 화면이 없어졌다(V93-FT1).
const GIROK_OFF = Object.freeze(['outside', 'recs', 'arsenal', 'calls', 'telegram']); // recs(READ-추천 ③): 읽을 거리(outside)와 같은 기능 키라 같이 빠진다

/** 화면에 보이는 앱 이름 */
export const NAME = '복둥닷컴';
const DESCRIPTION = `${NAME} — 일정·할 일·노트·자료를 한곳에`;

export const DEFAULT_FACE = 'nojo';

export const FACES = Object.freeze({
  nojo: Object.freeze({
    id: 'nojo',
    name: NAME,
    shortName: NAME,
    description: DESCRIPTION,
    icon: 'app/app-icon.svg',
    themeColor: '#f3f1ea',
    backgroundColor: '#f3f1ea',
    menu: ALL_MENU,
    views: ALL_VIEWS,
    words: Object.freeze({})
  }),
  girok: Object.freeze({
    id: 'girok',
    name: NAME,
    shortName: NAME,
    description: DESCRIPTION,
    icon: 'app/app-icon.svg',
    themeColor: '#eef0f1',
    backgroundColor: '#eef0f1',
    menu: Object.freeze(ALL_MENU.filter(id => !GIROK_OFF.includes(id))),
    views: Object.freeze(ALL_VIEWS.filter(id => !GIROK_OFF.includes(id))),
    words: Object.freeze({...GIROK_WORDS, '노조 플러스': NAME, '노조플러스': NAME, '노조+': NAME})
  })
});

// 이슈 5561(2027-01-01 사용자 결정 '복둥닷컴은 운영자만, 기존 이용자는 workonplus.com에서 WORK ON+'): 앱 이름과 아이콘은 연 주소가 정한다.
// workonplus.com(글자 그대로 이 호스트 하나)에서는 WORK ON+, 그 밖은 위 NAME 그대로다. 단어표·메뉴·화면은 바꾸지 않는다. 보안 경계가 아니다(막는 것은 서버).
// 불러오기를 쓸 수 없는 HTML·설치 정보는 Worker(cloudflare/workon-face.mjs)가 그 주소에서만 같은 이름·아이콘으로 바꿔 준다(tests/workon-face.test.mjs가 같은지 본다).
export const WORKON_HOST = 'workonplus.com';
export const WORKON_NAME = 'WORK ON+';
export const WORKON_ICON = './icons/workon/app-icon.svg';
export function onHost(face, host) {
  if (host !== WORKON_HOST) return face;
  const swap = text => text.replaceAll(NAME, WORKON_NAME);
  return Object.freeze({...face, name: WORKON_NAME, shortName: WORKON_NAME, description: swap(face.description), icon: `app/${WORKON_ICON.slice(2)}`,
    workon: true, words: Object.freeze(Object.fromEntries(Object.entries(face.words).map(([key, value]) => [key, swap(value)])))});
}
export const faceOf = id => FACES[Object.hasOwn(FACES, id) ? id : DEFAULT_FACE];

// 받침: 없음 0, ㄹ 8. 한글 음절이 아니면 -1.
const finalOf = ch => { const code = (ch || '').charCodeAt(0) - 0xac00; return code >= 0 && code < 11172 ? code % 28 : -1; };
const isSyllable = ch => finalOf(ch) >= 0;
const PARTICLES = [['을', '를'], ['은', '는'], ['과', '와'], ['이', '가']];
/** 바꾼 말(to) 바로 뒤 조사를 새 말 받침에 맞춘다. [바뀐 조사, 원래 조사 길이]. 조사가 아니면 null. */
function particleAfter(to, rest) {
  const f = to.endsWith('+') ? 0 : finalOf(to.at(-1)); // 'WORK ON+'는 '플러스'로 읽어 받침이 없다
  if (f < 0) return null;
  const batchim = f > 0, rieul = f === 8;
  if (rest.startsWith('으로')) return [batchim && !rieul ? '으로' : '로', 2];
  if (rest[0] === '로' && !isSyllable(rest[1])) return [batchim && !rieul ? '으로' : '로', 1];
  for (const [withFinal, noFinal] of PARTICLES) {
    if ((rest[0] === withFinal || rest[0] === noFinal) && !isSyllable(rest[1])) return [batchim ? withFinal : noFinal, 1];
  }
  return null;
}
/** 말 + 받침에 맞춘 조사: withJosa('복둥닷컴', '는') → '복둥닷컴은' */
export function withJosa(text, josa = '') {
  return text + (particleAfter(text, josa)?.[0] ?? josa);
}
const escape = value => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const finders = new WeakMap();
function finderOf(words) {
  if (!finders.has(words)) {
    const keys = Object.keys(words).filter(key => key && !key.includes('#')).sort((a, b) => b.length - a.length);
    finders.set(words, keys.length ? new RegExp(keys.map(escape).join('|'), 'g') : null);
  }
  return finders.get(words);
}
/** 글자 안의 표 열쇠를 긴 것부터 바꾼다. 표가 비면 글자 그대로. */
function replaceIn(words, text) {
  const finder = finderOf(words);
  if (!finder || !text) return text;
  let out = '', at = 0;
  finder.lastIndex = 0;
  for (let match = finder.exec(text); match; match = finder.exec(text)) {
    const to = words[match[0]];
    out += text.slice(at, match.index) + to;
    at = match.index + match[0].length;
    const particle = particleAfter(to, text.slice(at));
    if (particle) { out += particle[0]; at += particle[1]; }
    finder.lastIndex = at;
  }
  return out + text.slice(at);
}

/** 이 얼굴에서 노조 색 글자가 어떻게 보이나. slot: 같은 글자를 자리마다 다르게('title' 등). 표가 빈 얼굴은 글자 그대로. */
export function wordIn(face, text, slot) {
  if (typeof text !== 'string' || !text) return text;
  const words = face.words;
  if (slot && Object.hasOwn(words, `${text}#${slot}`)) return words[`${text}#${slot}`];
  if (Object.hasOwn(words, text)) return words[text];
  return replaceIn(words, text);
}
