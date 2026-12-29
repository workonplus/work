// UI-용어통일(2026-11-08 사용자 결정 '수정 삭제로 맞추자', 기준표 docs/design/ui-words.md).
// 화면 글자(코드 안 따옴표·템플릿 글자, HTML 글자, 폰 앱 strings.xml·Kotlin 글자)에서 기준표가 바꾸기로 한 말을 센다.
// 주석·코드 이름은 세지 않는다. 사람이 쓴 글을 알아보는 패턴처럼 화면 글자가 아닌 줄은 같은 줄에 'ui-words-ok'를 적어 뺀다.
// 기준표(tests/ui-words-baseline.json)보다 늘면 시험이 실패하고, 줄면 기준표를 줄이라고 알린다. 화면 묶음 PR마다 줄여 마지막에 0.
import {readFileSync, readdirSync, statSync} from 'node:fs';

// [찾는 말, 기준 말] — 예외(이름 바꾸기·HWP 편집·빼기·완료·새 폴더·되살리기·방금 맞춤·접기/펼치기·보관/숨기기)는 처음부터 패턴에 넣지 않는다.
const H = '(?<![가-힣])'; // '보고를'·'광고를'처럼 다른 낱말 속은 빼려고 낱말 머리에서만 찾는다
const NEXT = '[면고는려세지게며니던]';
export const RULES = [
  [new RegExp(`${H}(?:고치기|고쳐|고칠|고침|고친|고쳤|고치(?=${NEXT}))`, 'g'), '수정'],
  [/(?<!HWP\s?)편집(?!\s?백업)/g, '수정'], // 'HWP 편집'은 도구 이름, 'Web2 편집 백업'은 실제 Drive 폴더 이름이라 뺀다
  [new RegExp(`${H}(?:지우기|지워|지울|지웠|지운|지우(?=${NEXT}))`, 'g'), '삭제'],
  [new RegExp(`${H}(?:버리기|버려|버릴|버렸|버린|버리(?=${NEXT}))`, 'g'), '삭제(창이면 취소)'],
  [/원래대로/g, '되돌리기'],
  [/다시\s?불러오기|다시\s?찾기|새로고침/g, '최신화·다시'],
  [/더보기/g, '⋯'],
  // UI-PC손맛묶음 ⑩(S56-52): 실패·없음 글귀는 해요체 한 꼴 — '~하지 못했어요' · '~이 없어요' · '~할 수 없어요'.
  [/못했습니다|실패했습니다/g, '못했어요'],
  [/없습니다/g, '없어요'],
  [new RegExp(`${H}(?:고르기|골라(?=[\\s요주서야도']|$)|고른|고를|골랐|고릅|고르(?=[면고는려세지며니던거])|고름(?![가-힣]))`, 'g'), '선택'], // 고르게(고르게 맞춤)·골라져(이미 고른 상태 설명, 옛 기록)는 뺀다. S68-30: 고르거나·고릅니다·골라도도 센다
  // S68-34(11/23 사용자 'News → 읽을 거리 / 읽을 거리 → 저장한 글', 해제 단추는 어디서나 '삭제'): 글 저장 단추는 [저장], 빼기는 [삭제](저장한 글에서).
  // 옛 업데이트 기록(공개 배포물)은 그때 이름 그대로 두므로 화면 코드·폰 앱에만 센다(code: true). 기준 0.
  [/보관\s?풀기|저장\s?풀기|저장\s?취소|읽을\s?거리로|읽을\s?거리에서\s?빼기|보관에서\s?빼기/g, '저장·삭제(저장한 글에서)', {code: true}],
  // 요청 5413번(2026-12-29 사용자 결정 "메모라는 말 없애기", 그 전 11/25 '메모로 통일'을 바꿈): 글에 남기는 짧은 글은 '댓글', 빨리 적어 둔 글은 '잊지 말기'.
  // 옛 업데이트 기록은 그때 이름 그대로라 화면 코드·폰 앱만 센다. 다른 뜻의 '메모' 칸(할 일·일정·원장·습관·옷장·경조사 등)은 사용자가 이름을 고를 때까지 기준표 숫자만큼 남는다(docs/design/record-inlets.md).
  [/답글|덧글/g, '댓글', {code: true}],
  [/메모(?!리)/g, '댓글(글에 남기는 짧은 글)·잊지 말기', {code: true}],
  // S70-62 READ-밀기메뉴(11/26 사용자 "보관은 저장으로 통일 메뉴가 저장된 글이니까"): 글을 저장한 글로 모으는 일은 화면 어디서나 '저장'.
  // 다른 뜻의 '보관'(사업영역·공유 페이지·텔레그램 방 보관함, 자료 '계속 보관', 백업·휴지통 보관 기간)은 그대로라, 글 저장 화면 파일에서만 센다. 기준 0.
  // UI-반복단추줄이기(2026-11-28 14:03 사용자 "클로드 읽기 연결이 아니라 클로드 연결이라고 해야 맞지 않아? 쓰기 기능도 추가했는데"): 화면 이름은 'Claude 연결'.
  // 옛 업데이트 기록은 그때 이름 그대로라 화면 코드·폰 앱만 센다. 기준 0.
  [/Claude\s?읽기\s?연결/g, 'Claude 연결', {code: true}],
  // WORD-잊지말기로(2026-11-29 10:23~10:24 사용자 "업데이트는 없앴잖아. 챙길 것도 개념이 없어. 이제 잊지 말기 밖에 없어" →
  // "정리함도 사라졌어 잊지 말기잖아 메뉴 이름이. 사라진 메뉴 이름 개념 이름 다시 너도 말 안하게"): 쓸 말은 '잊지 말기'.
  // 옛 업데이트 기록은 그때 이름 그대로라 화면 코드·폰 앱만 센다. 기준 0.
  [/정리함/g, '잊지 말기', {code: true}],
  [/챙길\s?것/g, '잊지 말기', {code: true}],
  // 기록 종류 '업데이트'만 센다. 앱 새 판 받기(앱 업데이트·업데이트 확인·업데이트해)·업데이트 소식/기록(운영자 새 판 소식)·
  // 원장 가져오기 칸 이름(최종업데이트일·업데이트ID)·사업 보고 종류 '한 줄 업데이트'(다른 기능, PR 본문 '범위 밖')는 다른 뜻이라 뺀다.
  [/(?<!최종|한 줄 )업데이트(?!\s?(?:소식|기록|확인)|ID|해|할|를 확인|는 (?:앱이|저절로))/g, '잊지 말기(종류 이름)·글(문장)', {code: true, skip: /(AppUpdater|UpdateRules)\.kt$/}],
  // V91-MU1(2026-12-08 사용자 결정 "모두 ㅇ", 조사 docs/qa/menu-audit-20261208.md 라-1·라-2·라-3·라-4·라-8·라-9·라-15): 메뉴 항목 글자는 app/menu-words.mjs 한 곳.
  // 옛 업데이트 기록은 그때 이름 그대로라 화면 코드·폰 앱만 센다. 기준 0(노트 화면 파일은 NM1 뒤 — 기준표 숫자만큼 남음).
  [/이름\s?수정|이름\s?고치기/g, '이름 바꾸기', {code: true}],
  [/드라이브에서\s?열기/g, 'Drive에서 열기', {code: true}],
  [/^\s*바로\s?삭제\s*$/g, '영구 삭제', {code: true}],
  [/^\s*여러\s?개\s?받기\s*$/g, '여러 개 다운로드', {code: true}],
  // 2026-12-25 사용자 결정: 파일을 기기로 받는 일은 화면 어디서나 '다운로드'. 윈도우 프로그램 이름 'WORK ON+ 파일 올리기 내려받기'(12/09 결정)만 그대로.
  // 옛 업데이트 기록은 그때 이름 그대로라 화면 코드·폰 앱만 센다. 기준 0.
  [/(?<!파일 올리기 )내려받/g, '다운로드', {code: true}],
  [/하루\s?기록으로\s?보내기|하루\s?기록에\s?넣기/g, '일기로', {code: true}],
  [/^\s*(?:노트로\s?만들기|노트로도?\s?보내기|노트로\s?옮기기)\s*$/g, '노트로', {code: true}],
  // 빼기 갈래는 메뉴 항목 글자(문자열 전체)만 센다 — 읽기 프로그램 이름('보고에서 빼기: <줄>')은 어디서 빼는지 알려 주므로 그대로. '이 종류 늘 빼기'는 다른 일(앞으로 늘 뺌)이라 남김.
  [/^\s*(?:(?:이번\s?주\s?)?보고에서|이번\s?보고에서|조직에서|목록에서|보드에서|이\s?칸|줄|첨부|연결)\s?빼기\s*$/g, '빼기(떼기는 연결 해제)', {code: true}],
  // V91-MU1 ③ 폴더 줄 ⋯ 한 표(라-6·라-7): 새 폴더 갈래는 '새 폴더' 하나, 옮길 곳 창은 '폴더로 옮기기…', 폴더 지우기는 '삭제'(메뉴 항목 글자 전체만 센다).
  [/^\s*(?:새\s?하위\s?폴더|안에\s?새\s?폴더|맨\s?위에\s?새\s?폴더|이\s?폴더(?:\s?안)?에\s?새\s?폴더|안에\s?폴더\s?만들기)\s*$/g, '새 폴더', {code: true}],
  [/^\s*(?:옮기기…|폴더로\s?옮기기\s?›|폴더로)\s*$/g, '폴더로 옮기기…', {code: true}],
  [/^\s*(?:이\s?)?폴더\s?삭제\s*$/g, '삭제', {code: true}],
  [/보관/g, '저장', {code: true, files: /^app\/(reading[a-z-]*|outside-[a-z-]+|now-[a-z-]+|news-[a-z-]+|note-news-marks[a-z-]*|share-intake[a-z-]*|home-day-[a-z-]+|feed-[a-z-]+|save-bookmarklet[a-z-]*)\.m?js$/}],
];

export const NOTES_FROM = '20261108-1530-~'; // 이 이름보다 뒤에 오는 기록만 검사
const SKIP_FILE = /(^|\/)(vendor|rhwp-[\d.]+|node_modules|release-notes|arsenal\/matches\.js)(\/|$)|\.min\.js$/;

// JS·Kotlin 소스에서 문자열·템플릿 글자만 꺼낸다(주석·식별자·정규식 리터럴 제외). 줄 번호를 함께 준다.
export function jsStrings(src) {
  const out = []; let i = 0, line = 1, prev = '';
  const stack = []; // 템플릿 안 ${ } 깊이
  const push = (text, ln, start, end) => { if (/[가-힣]/.test(text)) out.push({text, line: ln, start, end}); };
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === '\n') { line++; i++; continue; }
    if (c === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') i++; continue; }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); const end = e < 0 ? n : e + 2; line += (src.slice(i, end).match(/\n/g) || []).length; i = end; continue; }
    if (c === '"' || c === "'") {
      let j = i + 1, buf = ''; const ln = line;
      while (j < n && src[j] !== c && src[j] !== '\n') { if (src[j] === '\\') { buf += src[j + 1] || ''; j += 2; } else buf += src[j++]; }
      push(buf, ln, i + 1, j); i = j + 1; prev = 'x'; continue;
    }
    if (c === '`' || (c === '}' && stack.length && stack[stack.length - 1] === 0)) {
      if (c === '}') stack.pop();
      let j = i + 1, buf = ''; const ln = line;
      while (j < n) {
        if (src[j] === '\\') { buf += src[j + 1] || ''; j += 2; continue; }
        if (src[j] === '`') { j++; break; }
        if (src[j] === '$' && src[j + 1] === '{') { j += 2; stack.push(0); break; }
        if (src[j] === '\n') line++;
        buf += src[j++];
      }
      push(buf, ln, i + 1, src[j - 1] === '{' ? j - 2 : src[j - 1] === '`' ? j - 1 : j); i = j; prev = src[j - 1] === '{' ? '{' : 'x'; continue;
    }
    if (c === '{' && stack.length) stack[stack.length - 1]++;
    if (c === '}' && stack.length) stack[stack.length - 1]--;
    if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]|^$|return$/.test(prev)) { // 정규식 리터럴 건너뛰기
      let j = i + 1, cls = false;
      while (j < n && src[j] !== '\n') { if (src[j] === '\\') { j += 2; continue; } if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break; j++; }
      i = j + 1; prev = 'x'; continue;
    }
    if (!/\s/.test(c)) prev = /[A-Za-z0-9_$)\]]/.test(c) ? (/[a-z]/.test(c) && src.slice(Math.max(0, i - 5), i + 1) === 'return' ? 'return' : 'x') : c;
    i++;
  }
  return out;
}
export function htmlStrings(src) {
  const out = []; const lines = src.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, '')).split('\n');
  lines.forEach((t, k) => { if (/[가-힣]/.test(t)) out.push({text: t, line: k + 1}); });
  return out;
}
export function countFile(name, src) {
  const lines = src.split('\n');
  const parts = /\.(html|xml)$/.test(name) ? htmlStrings(src) : jsStrings(src);
  const notes = /(^|\/)release-notes\//.test(name);
  const hits = [];
  for (const {text, line} of parts) {
    if (/ui-words-ok/.test(lines[line - 1] || '')) continue;
    for (const [re, to, opt] of RULES) { if (opt?.code && notes) continue; if (opt?.files && !opt.files.test(name)) continue; if (opt?.skip?.test(name)) continue; for (const m of text.matchAll(re)) hits.push({line, word: m[0], to}); }
  }
  return hits;
}
function walk(dir, base, files) {
  for (const f of readdirSync(dir).sort()) {
    const p = `${dir}/${f}`, rel = base ? `${base}/${f}` : f;
    if (SKIP_FILE.test(rel)) continue;
    if (statSync(p).isDirectory()) walk(p, rel, files);
    else files.push(rel);
  }
  return files;
}
const ROOT = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
export function targets(root = ROOT) {
  const app = walk(`${root}/app`, 'app', []).filter(f => /\.(js|mjs|html)$/.test(f));
  // 업데이트 기록(공개 배포물)은 기준표를 정한 뒤 새로 쓰는 것부터(옛 기록은 그대로).
  const notes = readdirSync(`${root}/app/release-notes`).filter(f => f.endsWith('.json') && f > NOTES_FROM).sort().map(f => `app/release-notes/${f}`);
  const phone = walk(`${root}/android-app/app/src/main`, 'android-app/app/src/main', []).filter(f => /\.kt$|values\/strings\.xml$/.test(f));
  return [...app, ...phone, ...notes];
}
export function scan(root = ROOT) {
  const out = {};
  for (const f of targets(root)) { const n = countFile(f, readFileSync(`${root}/${f}`, 'utf8')).length; if (n) out[f] = n; }
  return out;
}
export function compare(actual, baseline) {
  const grown = [], reduced = [];
  for (const [f, n] of Object.entries(actual)) { const lim = baseline[f] ?? 0; if (n > lim) grown.push(`${f}: ${lim} -> ${n}`); else if (n < lim) reduced.push(`${f}: ${lim} -> ${n}`); }
  for (const [f, n] of Object.entries(baseline)) if (!(f in actual) && n) reduced.push(`${f}: ${n} -> 0`);
  return {grown, reduced};
}
