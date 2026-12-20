import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {jsStrings} from './ui-words.mjs';
// HOME-입력종류업데이트글자잊지말기(S62-15, 명진 11/15 17:09 "업데이트, 할일 입력창에 업데이트를 잊지말기로 하란 소리야 / 거기로 가는 거잖아"):
// 홈 빠른 입력칸 종류 글자만 '업데이트' → '잊지 말기'. 동작·저장 자리·오른쪽 [잊지 말기 n] 칩·잊지 말기 목록 안 출처 꼬리표·코드 이름은 그대로.
const strings = f => jsStrings(readFileSync(f, 'utf8')).map(s => s.text);

// QUICK-입력정리(2026-11-28 사용자 결정 '홈 막대 통째로 없앰', '잊지 말기는 입력한 자체를 없애'): 홈 빠른 입력칸(종류 버튼·펼친 목록·두 칸)째 지웠다.
test("남은 빠른 입력칸(할 일·노트)에는 '업데이트'·'잊지 말기' 종류 글자가 없다", () => {
  const list = strings('app/home-quick.js');
  assert.deepEqual(list.filter(t => t.includes('업데이트') || t.includes('잊지 말기')), []);
  const src = readFileSync('app/home-quick.js', 'utf8');
  assert.doesNotMatch(src, /data-quick-mode=|kind-update|toBasket|basketOnly/);
});

test("같은 곳으로 가는 글자: 큰 쓰기 창 안내는 '잊지 말기', [+ 추가] 목록에는 '잊지 말기' 없음, 폰 앱 공유 창은 '노트로 보내기'(SHARE-노트로)", () => {
  const win = readFileSync('app/update-window.js', 'utf8');
  assert.match(win, /placeholder:'남길 것을 입력하세요'/);
  assert.match(win, /placeholder:'잊지 말기에 남길 것'/);
  assert.doesNotMatch(readFileSync('app/topbar-actions.js', 'utf8'), /\['update','잊지 말기'\]/);
  const manifest = readFileSync('android-app/app/src/main/AndroidManifest.xml', 'utf8');
  assert.equal((manifest.match(/android:label="WORK ON\+ 노트로 보내기"/g) || []).length, 2);
  assert.doesNotMatch(manifest, /잊지 말기로 보내기/);
  assert.doesNotMatch(manifest, /android:label="노동조합\+ 업데이트로 보내기"/);
});

// WORD-업데이트정리(요청 #4125, 2026-12-11 사용자 "모아서 정리" → 사진 메뉴 [업데이트로 보내기]·위젯 [업데이트] "둘다 없애" →
// "출처 꼬리표 업데이트도 없애 왜냐면 업데이트가 없어져서 그꼬리표도 이제 필요없어"): 없앤 개념 '업데이트'(11/15 '잊지 말기'로 바뀜)의
// 글자는 화면 코드(app/)·폰 앱(Kotlin·strings.xml·AndroidManifest.xml의 android:label)에 한 곳도 없다.
// 남기는 다른 뜻만 아래 KEEP으로 지운 뒤 센다: 앱 새 판 받기, 메뉴 '업데이트 소식'(?view=whatsnew)·운영자 '업데이트 기록'(?view=updates)·
// 공유 페이지 칸 '업데이트 기록', 사업 보고 종류 '한 줄 업데이트', 원장 가져오기 칸 이름(최종업데이트일·업데이트ID), 동사 '업데이트할 수 있어요'.
import {readdirSync, statSync} from 'node:fs';
import {htmlStrings} from './ui-words.mjs';
const KEEP = /업데이트\s?(?:소식|기록|확인)|최종업데이트일|업데이트ID|한 줄 업데이트|업데이트(?:해|할|를 확인|를 이어서|는 (?:앱이|저절로))|앱 업데이트|업데이트 준비됨|지금 업데이트|앱을 닫아 두면 업데이트|앱 안에서 업데이트 허용/g;
// 앱 새 판 받기만 다루는 파일(알림 단추 '업데이트' = 새 판 설치)은 통째로 뺀다. 옛 업데이트 기록(release-notes)은 그때 글 그대로.
const SKIP = /(^|\/)(vendor|rhwp-[\d.]+|node_modules|release-notes)(\/|$)|\.min\.js$|(AppUpdater|UpdateRules)\.kt$/;
function walk(dir, out = []) {
  for (const f of readdirSync(dir).sort()) {
    const p = `${dir}/${f}`;
    if (SKIP.test(p)) continue;
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}
function screenTexts() {
  const files = [...walk('app').filter(f => /\.(js|mjs|html)$/.test(f)),
    ...walk('android-app/app/src').filter(f => /\/main\/.*\.kt$|values\/strings\.xml$|AndroidManifest\.xml$/.test(f))];
  const out = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    if (!src.includes('업데이트')) continue;
    const lines = src.split('\n');
    const parts = /AndroidManifest\.xml$/.test(f)
      ? [...src.replace(/<!--[\s\S]*?-->/g, m => m.replace(/[^\n]/g, ' ')).matchAll(/android:label="([^"]*)"/g)].map(m => ({text: m[1], line: src.slice(0, m.index).split('\n').length}))
      : /\.(html|xml)$/.test(f) ? htmlStrings(src) : jsStrings(src);
    for (const {text, line} of parts) {
      if (/ui-words-ok/.test(lines[line - 1] || '')) continue;
      if (text.replace(KEEP, '').includes('업데이트')) out.push(`${f}:${line}: ${text.replace(/\s+/g, ' ').slice(0, 80)}`);
    }
  }
  return out;
}

test("화면 코드·폰 앱에 옛 뜻 '업데이트' 글자가 없다(남기는 다른 뜻 제외)", () => {
  assert.deepEqual(screenTexts(), []);
});

test("사진 메뉴에 [업데이트로 보내기]가 없다 — 보내기 줄은 하루 기록·식물 둘", async () => {
  const {SEND_ROWS, PHOTO_ACT_TEXT} = await import('../app/photo-menu-items.mjs');
  assert.deepEqual([...SEND_ROWS], ['diary', 'plant']); // PLANTPICK(요청 4187)
  assert.ok(!Object.values(PHOTO_ACT_TEXT).some(v => String(v).includes('업데이트')));
});

test("폰 앱 위젯에 [업데이트] 칸이 없다 — 칸은 할 일·노트·사진·말(REC-말로남기기)", () => {
  const src = readFileSync('android-app/app/src/main/java/kr/or/kptu/work/WidgetActions.kt', 'utf8');
  const labels = [...src.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/^\s*[A-Z]+\("[a-z]+",\s*"([^"]+)"\)/gm)].map(m => m[1]);
  assert.deepEqual(labels, ['할 일', '노트', '사진', '말']);
});

test("잊지 말기 목록: 업데이트 줄은 출처 꼬리표가 없고(빈 글자), 다른 꼬리표는 그대로", () => {
  const src = readFileSync('app/forget-list.js', 'utf8');
  const m = src.match(/export const SOURCE_TAG = Object\.freeze\((\{[^}]*\})\)/);
  assert.ok(m, 'SOURCE_TAG를 찾지 못함');
  const tag = Function(`return ${m[1]}`)();
  assert.equal(tag.update, '');
  // FORGETWORK(2026-12-14): 업무 제안 출처(텔레그램·소식·AI 제안·상대 약속)는 목록에서 뺐다 — 남는 꼬리표는 가족뿐.
  assert.deepEqual(tag, {family: '가족', update: ''});
  // 출처 거르기 목록은 없앴다(S71-58 FORGET-처리전만) — '업데이트' 거르기 글자도 없다.
  assert.ok(!jsStrings(src).some(s => s.text.includes('업데이트')));
});
