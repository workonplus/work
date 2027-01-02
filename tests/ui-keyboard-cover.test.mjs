import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
// UI-자판가림(2026-10-31): 폰 자판이 열리면 화면 아래에 붙은 줄은 모두 숨고(쓰는 칸이 든 줄만 남음), 칸은 자판 위로 올라온다.
// 규칙은 한 곳: 감지·칸 표시·올리기는 app/accessibility-dialog.js, 숨김 목록은 app/ui-standard.css 맨 아래 UI-자판가림 절.
// 이 시험은 app/*.css 전체에서 화면 아래에 붙는(position fixed/sticky + bottom) 규칙을 모두 찾아,
// 숨김 목록에 들었거나 아래 '숨기지 않는 까닭' 표에 있는지 본다. 새 붙박이 줄이 목록 밖으로 생기면 실패한다.
const read=f=>readFileSync(new URL('../app/'+f,import.meta.url),'utf8');
const css=read('ui-standard.css'),js=read('accessibility-dialog.js');
const section=css.slice(css.indexOf('UI-자판가림(2026-10-31'));
const hideRule=(section.match(/body\.kptu-mobile-keyboard :is\(([\s\S]*?)\):not\(:has\(\[data-keyboard-field\]\)\)\{ display:none !important; \}/)||[])[1]||'';
const staticRule=(section.match(/body\.kptu-mobile-keyboard :is\(([^)]*(?:\([^)]*\))*[^)]*)\)\{ position:static; \}/)||[])[1]||'';

// 숨김 목록 밖에 두는 것과 그 까닭(셀렉터 앞부분으로 찾음).
const exempt=[
 ['.ppk','사진 고르기 창(photo-pick.js) — 창 안에 글 쓰는 칸이 없어 자판이 열리지 않는다(찾기 칸을 더할 때 다시 본다)'],
 ['.ptx-sheet .ptr-foot','사진 속 글자 판(photo-text.js)의 [복사]·[노트로] 줄 — 판 안에 쓰는 칸이 없어 자판이 열리지 않는다'],
 ['.modal','팝업 창 바탕(칸이 그 안에 있음). 자판 위에서 끝나게 bottom만 맞춘다'],
 ['.modal-action-footer','팝업 아래 버튼 줄: 자판이 열리면 data-keyboard-open으로 제자리 흐름(base-ui.css)'],
 ['#settingsView .tgc-actions','보낼 글 확인 단추 줄: 자기 칸(.tgc) 안에서만 붙고, 글을 고칠 때는 [취소]·[저장]이 자판 바로 위에 보여야 한다. 쓰는 칸 끝은 tg-confirm.js keepClear가 단추 줄 위로 올린다(tg-send-confirm.spec.mjs)'],
 ['.kptu-select-inset','보이지 않는 높이 재기 막대'],
 ['.kptu-select-menu','고르기 메뉴(누를 때만 열림)'],
 ['.home-choice-sheet','고르기 시트(칸이 그 안에 있음)'],
 ['.topline-add-menu','메뉴'],['.ql-menu','메뉴'],['.quick-links-panel','PC 바로가기 창'],
 ['.diary-viewer','전체 화면 보기'],['#appView :is(#diaryView,#photosView,#reviewView) .diary-viewer','전체 화면 보기'],
 ['#appView :is(#diaryView,#photosView) .diary-od-modal','팝업 창'],['.diary-lv-menu','메뉴'],
 ['.modal.ed-window','쓰기 창: 자판 위에서 끝남(--kptu-keyboard-inset), 아래 버튼 줄은 ed-window.css가 숨김'],
 ['.ed-window-edge','넓은 화면(761px~)에서만 보이는 쓰기 창 뒤 바탕색 덮개(창과 따로인 요소, 입력 칸 없음, 누름 안 받음, 창과 함께 닫힘). 폰은 창에 data-ed-nav가 없어 hidden(V90-EW1·V91-EW2)'],
 ['.note-memo-sheet .memo-th-write','노트 [메모] 판 안의 쓰는 칸 자신(판이 자판 위에서 끝남, NMR1)'],
 ['.ed-cal-pop','노트 달력 블록의 날짜·캘린더 선택 칸(누를 때만 열림, 글자 쓰는 칸 없음)'],
 ['.feed-menu','메뉴'],['.orgbiz-view-menu','메뉴(PC 큰 탭 안 보기 메뉴, ORG-탭안보기메뉴 — 누를 때만 열림)'],['.gs-row-menu','메뉴'],['.gt-task-menu','메뉴'],['.report-add-menu','메뉴(자료 + 두 갈래, S67-39)'],
 ['#appView #hwpView .hwp-lab[data-focus]','전체 화면 편집'],['.hwp-bar-panel','메뉴'],
 [':is(.lu-more-panel,.lu-folder-menu)','메뉴'],['.le-menu','메뉴(목록 고치기 줄 ⋯, S51-28)'],['.lu-drop-overlay','끌어 놓기 표시'],['.lu-move-picker','고르기 시트'],
 ['.lo-full','옷장 코디 그림 전체 화면 보기(쓰는 칸 없음, 뒤로가기 = 닫힘)'],
 ['.html-frame-full','전체 화면 보기'],['.od-link-menu','메뉴'],['.ps3-record-menu','메뉴'],['.rb-menu','메뉴'],
 ['.radar-row-menu','메뉴'],['.fp-more-menu','위치 줄 … 메뉴(공용 anchored-menu가 자리를 정함)'],['.account-panel','계정 창'],['.mobile-menu','전체 메뉴'],
 ['.basket-photo-view','전체 화면 보기'],['.fx-prev','파일 미리보기 칸(폰·폴드 전체 화면 보기, 뒤로가기 = 닫힘)'],['.fx-dim','파일 받을 곳 창 바탕'],['.fx-dest','파일 받을 곳 고르기 창(쓰는 칸 없음, 뒤로가기 = 닫힘)'],['.fx-askbox','파일 같은 이름·큰 파일 묻는 칸(쓰는 칸 없음)'],['.task-inline-menu','메뉴'],['.bottom-sheet','아래 판(쓰는 칸 없음, 뒤로가기 = 닫힘 — 할 일 기한 바꾸기)'],['.basket-link-menu','메뉴'],
 ['#lockView[data-lk-full]','잠금 숫자 판 전체 화면(쓰는 칸 없음, 자판 안 열림 — S67-76)'],
 ['.opening-view','처음 여는 화면을 받는 동안 본문을 덮는 회색 빈 줄(쓰는 칸 없음, 쓰던 칸에 커서가 있으면 덮지 않음 — SPEEDNAV, opening-view.mjs)'],
 ['#appView #basketView .nbw.nbw-full','노트 보드 전체 화면 보기(S69-33, Esc·뒤로가기 = 끝냄)'],
 ['.occ-layer','생활 › 경조사 겹(화면 한 겹: 폰은 하단바 위까지, 자판이 열리면 occasions.css가 아래를 0으로 내려 화면을 채우고 안쪽 칸이 스크롤된다 — 쓰는 칸을 덮는 붙박이 줄이 아님)'],
];
function bottomRules(){
 const out=[];
 for(const f of readdirSync(new URL('../app/',import.meta.url)).filter(f=>f.endsWith('.css'))){
  const src=read(f).replace(/\/\*[\s\S]*?\*\//g,'');
  for(const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   const body=m[2];if(!/position:\s*(fixed|sticky)/.test(body))continue;
   const b=body.match(/(?:^|;)\s*bottom:\s*([^;]+)/),inset=body.match(/(?:^|;)\s*inset:\s*([^;]+)/);
   if(!(b&&!/auto/.test(b[1]))&&!inset)continue;
   out.push({file:f,selector:m[1].trim().replace(/\s+/g,' ')});
  }
 }
 return out;
}
const norm=s=>s.replace(/:not\((?:#_[ ,]*)+\)/g,'').replace(/^button(?=\.ds-new)/,'').replace(/\s+/g,'');
// '#appView :is(a,b)' 모양의 규칙은 칸(a, b)마다 숨김 목록에 들어 있어야 한다(UI-동그란더하기삭제: 달력·일기·자료실이 한 규칙으로 묶이지 않게 되어 칸별로 본다).
const parts=sel=>{const m=/^#appView\s*:is\((.*)\)$/.exec(sel.trim());return (m?m[1].split(','):[sel.replace(/^#appView\s+/,'')]).map(x=>x.trim().replace(/^#appView\s+/,''));};
const listed=sel=>[hideRule,staticRule].some(rule=>parts(sel.replace(/:not\(\[hidden\]\)$/,'')).every(p=>norm(rule).includes(norm(p))));

test('감지 한 곳: 쓰는 칸 표시, 자판 위로 올리기, 손으로 스크롤은 그대로',()=>{
 assert.match(js,/data-keyboard-field/);
 assert.match(js,/function revealField\(/);
 // 올릴 만큼은 앱이 재서 칸의 스크롤 상자에 준다(브라우저의 scrollIntoView+scroll-margin에 맡기면 판마다 달라 몇 px는 안 움직였다, HOME-기한지남펼침).
 assert.match(js,/const delta=tall\|\|r\.top<top\?Math\.floor\(r\.top-top\):Math\.ceil\(r\.bottom-bottom\);/);
 assert.match(js,/if\(delta\)port\.el\.scrollBy\(0,delta\);/);
 // 여유는 그때그때 잰다: 위쪽 붙박이 머리줄(팝업 제목 줄 등) 아래, 자판 위 1~2줄. 쓴 뒤 칸에 남기지 않는다.
 assert.match(js,/function barAt\(field,x,y\)/);
 assert.match(js,/top\+=8;bottom-=40;/);
 assert.doesNotMatch(js,/scrollMargin/);
 // 올리기는 칸에 초점이 갈 때·자판이 열리거나 커질 때만(화면 스크롤 이벤트로는 다시 끌어오지 않음).
 // 보이는 화면이 먼저 줄고 레이아웃(innerHeight)이 뒤따라 줄면 그때 한 번 더 올린다(HOME-기한지남펼침 CI 실패 원인).
 assert.match(js,/if\(keyboardOpen&&editing&&\(opened\|\|\(moved&&field\)\|\|height<shownHeight-1\|\|\(shownInner&&innerHeight<shownInner-1\)\)\)revealField\(field\)/);
 // 한글 상자(iframe) 안에서 쓸 때도 자판으로 본다.
 assert.match(js,/\[contenteditable="true"\],iframe'/);
});

test('숨김 목록 한 곳: 쓰는 칸이 든 줄만 남기고, 화면마다 따로 숨기는 옛 규칙은 없음',()=>{
 assert.ok(hideRule,'UI-자판가림 숨김 규칙이 있어야 함');
 for(const dock of ['.mobile-tabs','.ds-new','.home-quick[data-home-quick]','.menu-sub-tabs-dock','.save-row-sticky','.photos-act','.photos-rail','.feed-undo'])assert.ok(hideRule.includes(dock),dock);
 assert.doesNotMatch(css,/body\.kptu-mobile-keyboard #appView \.menu-sub-tabs-dock\{ display:none; \}/);
 assert.doesNotMatch(css,/body\.kptu-mobile-keyboard #appView :is\(#calendarView[^{]*\{ display:none; \}/);
 assert.match(section,/body\.kptu-mobile-keyboard \.modal:not\(\.ed-window\)\{ bottom:var\(--kptu-keyboard-inset,0px\); \}/);
});

test('전수: 화면 아래에 붙는 규칙은 모두 숨김·제자리 목록이나 까닭 표에 있음',()=>{
 const rules=bottomRules();assert.ok(rules.length>20);
 const missing=[];
 for(const {file,selector} of rules){
  if(listed(selector))continue;
  if(exempt.some(([sel])=>norm(selector).startsWith(norm(sel))))continue;
  missing.push(file+' | '+selector);
 }
 assert.deepEqual(missing,[],'자판이 열릴 때 칸을 덮을 수 있는 아래 붙박이: ui-standard.css UI-자판가림 목록에 더하거나 까닭을 적는다');
});
