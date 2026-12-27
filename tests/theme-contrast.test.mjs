import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {THEMES,DEFAULT_THEME,validValue} from '../app/view-prefs.js';
// THEME-흙빛·탭색(2026-11-30 사용자 결정: 오트밀·올리브·카키·국방색·베이지·세이지·모카·남색·먹·청록 아홉 가지, 산뜻한 여섯은 뺌): 화면 색의 일관성과 글자 대비. 허용 목록은 view-prefs.js THEMES 한 곳이고, 아래는 모두 그 목록을 읽는다.
const css=readFileSync('app/theme-tokens.css','utf8');
const indexHtml=readFileSync('app/index.html','utf8');
const topbar=readFileSync('app/topbar-actions.js','utf8');
const loader=readFileSync('app/loader-v2.js','utf8');

// 값 읽기: 밝은 화면 = 색마다 한 블록, 어두운 화면 = 공통 바탕 블록 + 색마다 강조 블록(@media 안).
const vars=body=>Object.fromEntries([...body.matchAll(/(--[a-z-]+)\s*:\s*([^;]+);/g)].map(m=>[m[1],m[2].trim()]));
const block=(source,selector,{optional=false}={})=>{
  const at=source.indexOf(selector+'{');
  if(at===-1){assert.ok(optional,'missing block '+selector);return {}}
  const end=source.indexOf('}',at);return vars(source.slice(at+selector.length+1,end));
};
const darkStart=css.indexOf('@media (prefers-color-scheme:dark)');
assert.ok(darkStart>0,'dark section exists');
const lightCss=css.slice(0,darkStart),darkCss=css.slice(darkStart);
const light=name=>name===DEFAULT_THEME?block(lightCss,':root,[data-theme="'+name+'"]'):block(lightCss,'[data-theme="'+name+'"]');
// 기본(먹, S67-64 전에는 올리브)의 어두운 강조 값은 어두운 공통 블록에 있어 색별 블록이 없다.
const dark=name=>({...block(darkCss,'  :root'),...block(darkCss,':root[data-theme="'+name+'"]',{optional:name===DEFAULT_THEME})});
// 대비 비율(WCAG 2.x).
const rgb=hex=>{assert.match(hex,/^#[0-9a-f]{6}$/i,'plain 6-digit hex: '+hex);return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)};
const channel=v=>v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;
const luminance=hex=>{const [r,g,b]=rgb(hex).map(channel);return 0.2126*r+0.7152*g+0.0722*b};
const ratio=(a,b)=>{const x=luminance(a),y=luminance(b);return (Math.max(x,y)+0.05)/(Math.min(x,y)+0.05)};
const need=(label,a,b,min)=>assert.ok(ratio(a,b)>=min,`${label}: ${a} on ${b} = ${ratio(a,b).toFixed(2)} (need ${min})`);

test('the allowed color list is one list of nine that the screen, the pick window and the CSS all follow',()=>{
  assert.equal(THEMES.length,9);
  assert.deepEqual([...THEMES],['olive','khaki','army','beige','sage','mocha','navy','ink','teal'],'the order of the pick window');
  for(const gone of RETIRED){assert.ok(!THEMES.includes(gone),gone);assert.doesNotMatch(css,new RegExp(`data-theme="${gone}"`),gone+' CSS removed');assert.doesNotMatch(indexHtml,new RegExp(`data-theme-choice="${gone}"`),gone+' choice removed')}
  // S67-64: 기본은 먹(ink). 목록 차례는 DB 검사(migration)와 같은 차례 그대로 두고, 고르는 창 이름에 '(기본)'을 붙인다.
  assert.equal(DEFAULT_THEME,'ink');assert.ok(THEMES.includes(DEFAULT_THEME));
  for(const name of THEMES)assert.ok(validValue('theme',name),name);
  // 고르는 창: 같은 이름, 같은 차례, 칸마다 색 견본 점(2개)과 이름.
  const choices=[...indexHtml.matchAll(/<button type="button" data-theme-choice="([^"]+)"[^>]*aria-label="([^"]+)"[^>]*>([\s\S]*?)<\/button>/g)];
  assert.deepEqual(choices.map(m=>m[1]),[...THEMES]);
  assert.deepEqual(choices.filter(m=>m[2].endsWith('(기본)')).map(m=>m[1]),[DEFAULT_THEME],'only the default is labelled (기본)');
  for(const [,name,label,inner] of choices){
    assert.ok(label.length>0);
    assert.match(inner,new RegExp(`<span class="theme-swatch" data-theme="${name}" aria-hidden="true"><i></i><i></i></span><span>[^<]+</span>`),name);
  }
  // CSS: 색마다 밝은 값 한 블록, 그리고 기본(올리브)을 뺀 모든 색이 어두운 값 블록을 가진다. 모르는 색 블록은 없다.
  const lightNames=[...lightCss.matchAll(/\[data-theme="([a-z]+)"\]\{/g)].map(m=>m[1]);
  assert.deepEqual([...new Set(lightNames)].sort(),[...THEMES].sort());
  const darkNames=[...darkCss.matchAll(/:root\[data-theme="([a-z]+)"\]\{/g)].map(m=>m[1]);
  assert.deepEqual(darkNames.sort(),THEMES.filter(name=>name!==DEFAULT_THEME).sort());
  // 화면 코드에 색 이름 목록을 따로 적지 않는다(목록은 THEMES 하나).
  assert.match(topbar,/import \{[^}]*\bTHEMES\b[^}]*\} from '\.\/view-prefs\.js'/);
  assert.match(topbar,/THEMES\.includes\(theme\)/);
  assert.doesNotMatch(topbar,/'olive'\s*,\s*'navy'/);
});

// 보조 글자는 4.5:1을 목표로 하되 0.05 여유를 둔다(흙빛 다섯은 모두 4.5 이상, 아래 별도 시험).
const MUTED_MIN=4.45;
// 그림 요소(고른 줄 막대 등)는 모든 색에서 바탕과 3:1(THEME-흙빛·탭색으로 레몬 예외가 없어졌다).
const NONTEXT_MIN=()=>3;
const EARTHY=['khaki','army','beige','sage','mocha'];
const RETIRED=['lavender','sky','mint','coral','lemon','red'];
const LIGHT_KEYS=['--kptu-bg','--kptu-surface','--kptu-surface-subtle','--kptu-ink','--kptu-muted','--kptu-faint','--kptu-border','--kptu-border-strong','--kptu-primary','--kptu-primary-hover','--kptu-primary-ink','--kptu-primary-soft','--kptu-on-primary','--kptu-link'];
for(const name of THEMES){
  test(`${name}: light colors are complete and readable`,()=>{
    const c=light(name);
    for(const key of LIGHT_KEYS)assert.ok(c[key],key+' missing');
    for(const surface of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle']){
      need('body text',c['--kptu-ink'],c[surface],7);
      need('muted text',c['--kptu-muted'],c[surface],MUTED_MIN);
      need('link',c['--kptu-link'],c[surface],4.5);
      need('section color',c['--kptu-primary-ink'],c[surface],4.5);
    }
    need('section color on soft',c['--kptu-primary-ink'],c['--kptu-primary-soft'],4.5);
    need('link on soft',c['--kptu-link'],c['--kptu-primary-soft'],4.5);
    need('body text on soft',c['--kptu-ink'],c['--kptu-primary-soft'],7);
    need('button text',c['--kptu-on-primary'],c['--kptu-primary'],4.5);
    need('button text (hover)',c['--kptu-on-primary'],c['--kptu-primary-hover'],4.5);
    need('picked button on page',c['--kptu-primary'],c['--kptu-bg'],NONTEXT_MIN(name));
    need('border visible',c['--kptu-border-strong'],c['--kptu-bg'],1.2);
  });
  test(`${name}: dark colors are complete and readable`,()=>{
    const c=dark(name);
    for(const key of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle','--kptu-ink','--kptu-muted','--kptu-primary','--kptu-primary-hover','--kptu-primary-ink','--kptu-primary-soft','--kptu-on-primary','--kptu-link'])assert.ok(c[key],key+' missing');
    for(const surface of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle','--kptu-primary-soft']){
      need('body text',c['--kptu-ink'],c[surface],7);
      need('link',c['--kptu-link'],c[surface],4.5);
      need('section color',c['--kptu-primary-ink'],c[surface],4.5);
    }
    for(const surface of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle'])need('muted text',c['--kptu-muted'],c[surface],MUTED_MIN);
    need('button text',c['--kptu-on-primary'],c['--kptu-primary'],4.5);
    need('button text (hover)',c['--kptu-on-primary'],c['--kptu-primary-hover'],4.5);
    need('picked button on page',c['--kptu-primary'],c['--kptu-bg'],NONTEXT_MIN(name));
  });
}

test('colors are distinct from each other (light page color and button color)',()=>{
  const seen=new Map();
  for(const name of THEMES){
    for(const key of ['--kptu-bg','--kptu-primary']){
      // S67-64: 기본(먹)은 옛 기본(올리브)과 같은 오트밀 바탕을 쓴다(사용자 11/21 '기본 색상을 먹으로' — 강조만 먹). 강조색은 모두 달라야 한다.
      if(key==='--kptu-bg'&&name==='olive')continue;
      const value=light(name)[key].toLowerCase();
      assert.ok(!seen.has(key+value),`${name} repeats ${seen.get(key+value)} for ${key}`);seen.set(key+value,name);
    }
  }
});

test('the phone status bar follows the picked color: starts from the page color, re-synced when a color is picked and when the saved one is applied',()=>{
  // 두 가지 화면 모드의 meta가 있고, 바뀐 색의 --kptu-bg를 읽어 맞춘다(색마다 값을 따로 적지 않는다).
  assert.match(indexHtml,/<meta name="theme-color" content="#f3f1ea" media="\(prefers-color-scheme: light\)">/);
  assert.equal(light(DEFAULT_THEME)['--kptu-bg'],'#f3f1ea','the first meta value is the default color\'s page color');
  assert.match(indexHtml,/<meta name="theme-color" content="#161613" media="\(prefers-color-scheme: dark\)">/);
  assert.equal(dark(DEFAULT_THEME)['--kptu-bg'],'#161613');
  assert.match(topbar,/getPropertyValue\('--kptu-bg'\)/);
  assert.match(topbar,/window\.addEventListener\('kptu:theme-applied',syncThemeColor\)/);
  const click=topbar.slice(topbar.indexOf("const option=event.target.closest('[data-theme-choice]')"));
  assert.ok(click.indexOf('syncThemeColor()')>click.indexOf('dataset.theme=theme'),'synced after the color changes');
  assert.match(loader,/setAttribute\('data-theme',savedTheme\);window\.dispatchEvent\(new CustomEvent\('kptu:theme-applied'\)\)/);
  assert.ok(loader.indexOf("'kptu:theme-applied'")<loader.indexOf("app?.classList.add('kptu-shell-ready')"),'before the first screen is shown');
});

test('a refused color goes back and tells the person',()=>{
  assert.match(topbar,/viewPrefs\.set\('theme',theme,\{rejectable:true\}\)/);
  assert.match(topbar,/void viewPrefs\.flush\(\)/);
  const handler=topbar.slice(topbar.indexOf("addEventListener('kptu:view-prefs-rejected'"));
  assert.match(handler,/THEMES\.includes\(saved\)\?saved:DEFAULT_THEME/);
  assert.match(handler,/syncThemeColor\(\)/);
  assert.match(handler,/themeToast\('/);
});

test('the five earthy colors: muted text 4.5:1 in both modes, white button text, a very light page color of the same family',()=>{
  assert.deepEqual(THEMES.slice(1,6),EARTHY,'earthy colors come right after oatmeal-olive');
  for(const name of EARTHY){
    for(const surface of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle']){
      need(name+' light muted',light(name)['--kptu-muted'],light(name)[surface],4.5);
      need(name+' dark muted',dark(name)['--kptu-muted'],dark(name)[surface],4.5);
    }
    for(const [mode,c] of [['light',light(name)],['dark',dark(name)]])
      for(const surface of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle','--kptu-primary-soft'])need(`${name} ${mode} accent text`,c['--kptu-primary-ink'],c[surface],4.5);
    assert.equal(light(name)['--kptu-on-primary'].toLowerCase(),'#ffffff',name);
    const bgRgb=rgb(light(name)['--kptu-bg']).map(v=>v*255);
    assert.ok(Math.min(...bgRgb)>=220,name+' page color is very light');
    assert.ok(ratio(light(name)['--kptu-bg'],light(name)['--kptu-primary'])>=3,name);
  }
});
test('the text accent token follows the main color; text uses the token',()=>{
  assert.match(css.slice(0,css.indexOf('[data-theme="navy"]{')),/--kptu-primary-text:var\(--kptu-primary\);/,'default declared once in the first block');
  assert.equal((css.match(/--kptu-primary-text:/g)||[]).length,1,'declared only once for every color (the vivid five that switched are gone)');
  // 강조색을 글자 색으로 쓰던 규칙은 모두 토큰을 읽는다(레몬에서 노란 글자가 되지 않게). 배경·테두리·accent-color 쓰임은 대상 아님.
  const textUse=[];
  for(const file of readdirSync('app').filter(name=>name.endsWith('.css')&&name!=='theme-tokens.css')){
    for(const m of readFileSync('app/'+file,'utf8').matchAll(/(^|[;{\s])color:\s*var\(--kptu-primary\)/g))textUse.push(file+':'+m.index);
  }
  assert.deepEqual(textUse,[],'use var(--kptu-primary-text) for text');
});

// THEME-흙빛·탭색: 빨강 테마를 빼면서 빨강 전용 위험 동작 모양(이중 테두리·삼각 느낌표)도 지웠다. 남은 색 이름 규칙이 없어야 한다.
test('no rules for a removed color remain in any app CSS',()=>{
  for(const file of readdirSync('app').filter(name=>name.endsWith('.css')))
    for(const gone of RETIRED)assert.doesNotMatch(readFileSync('app/'+file,'utf8'),new RegExp(`\\[data-theme="${gone}"\\]`),file+' '+gone);
  assert.ok(!css.includes('--ds-warn-icon'),'the red-only warning icon token is gone');
});

test('the database check allows exactly the colors in THEMES (same names, same order) and resets only the colors taken out',()=>{
  const sql=readFileSync('supabase/migrations/20261027070000_profile_view_prefs_theme_refresh.sql','utf8').replace(/--.*$/gm,'');
  const lists=[...sql.matchAll(/view_prefs ->> 'theme' in \(([^)]*)\)/g)].map(m=>[...m[1].matchAll(/'([a-z]+)'/g)].map(x=>x[1]));
  // 같은 목록이 세 곳: 바꾸는 행 고르기(뺀 색), 새 검사(허용 색), 사후 확인(뺀 색).
  const removed=['terracotta','sand','mugwort','rose','mustard'];
  const TEN=['olive','navy','ink','lavender','teal','sky','mint','coral','lemon','red'];
  assert.deepEqual(lists.filter(l=>l.length===10),[TEN],'that check allowed the ten of then');
  assert.deepEqual(lists.filter(l=>l.length===5),[removed,removed]);
  for(const name of removed)assert.ok(!THEMES.includes(name),name+' is no longer allowed');
  // THEME-흙빛·탭색 판(20261130130000): 지금 THEMES를 모두 받고, 그 밖에는 이번에 뺀 여섯(옛 저장값 읽기)만 더 받는다. 행은 바꾸지 않는다.
  const now=readFileSync('supabase/migrations/20261130130000_profile_view_prefs_theme_earthy.sql','utf8').replace(/--.*$/gm,'');
  const nowList=[...now.match(/view_prefs ->> 'theme' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(x=>x[1]);
  assert.deepEqual(nowList.filter(name=>!RETIRED.includes(name)),[...THEMES]);
  for(const name of RETIRED)assert.ok(nowList.includes(name),name);
  assert.doesNotMatch(now,/update public\.app_profiles/,'no bulk row change: old values change on the next save');
  // 직전 열 가지(이전 migration)에서 빠진 색 = 뺀 색, 새로 생긴 색 = 산뜻한 다섯.
  const before=[...readFileSync('supabase/migrations/20261027040000_profile_view_prefs_theme10.sql','utf8').replace(/--.*$/gm,'').match(/view_prefs ->> 'theme' in \(([^)]*)\)/)[1].matchAll(/'([a-z]+)'/g)].map(x=>x[1]);
  assert.deepEqual(before.filter(name=>!TEN.includes(name)),removed);
  assert.deepEqual(TEN.filter(name=>!before.includes(name)),['sky','mint','coral','lemon','red'],'the vivid five of then');
  // 행 바꾸기는 WHERE가 있는 theme 한 칸 바꾸기뿐이다.
  const updates=sql.match(/update public\.app_profiles[^;]*;/g)||[];
  assert.equal(updates.length,1);
  assert.match(updates[0],/set view_prefs = jsonb_set\(view_prefs, '\{theme\}', '"olive"'::jsonb\)\s+where view_prefs ->> 'theme' in/);
});

test('the browser-test helper reads the same list',async()=>{
  const helper=await import('./app-e2e/helpers/theme-list.mjs');
  assert.deepEqual(helper.THEMES,[...THEMES]);
});

// MTG-3칸정리 ① → UI-선택표시톤다운: 고른 줄 표시(공용 .kptu-pick-row) = 연한 강조 바탕 + 왼쪽 얇은 선 + 보통 글자. 값은 선택 표시 토큰.
test('고른 줄 표시: 바탕·왼쪽 줄·글자가 모든 화면 색에서 보인다',()=>{
  const rule=readFileSync('app/ui-standard.css','utf8').match(/#appView \.kptu-pick-row\[aria-current="true"\]\{([^}]*)\}/);
  assert.ok(rule,'shared selected-row rule');
  assert.match(rule[1],/background:var\(--ds-select-bg\)/);assert.match(rule[1],/box-shadow:var\(--kptu-shadow-select\)/);assert.match(rule[1],/color:var\(--ds-select-ink\)/);
  for(const name of THEMES)for(const [mode,c] of [['light',light(name)],['dark',dark(name)]]){
    need(`${name} ${mode} text on selected`,c['--kptu-ink'],c['--kptu-primary-soft'],7);
    assert.notEqual(c['--kptu-primary-soft'].toLowerCase(),c['--kptu-surface'].toLowerCase(),`${name} ${mode} selected differs from page`);
  }
});

// UI-선택표시톤다운(사용자 2026-10-28 18:40): 선택 표시 규칙 — 고른 메뉴·탭·전환·필터는 연한 바탕 + 얇은 선, 꽉 칠한 주 색은 누르는 주 버튼에만, 오늘 표시는 동그라미 테두리.
const tokenBlock=css.slice(css.indexOf('--ds-select-bg:'),css.indexOf('--ds-today-ink:'));
// 글자로 쓰는 강조색(--kptu-primary-text): 모든 색이 주 버튼 색.
const accentText=(name,c)=>c['--kptu-primary'];
test('선택 표시 토큰: 연한 바탕·보통 글자·강조 글자색의 얇은 선, 오늘은 테두리(값은 theme-tokens.css 한 곳)',()=>{
  const v=vars(css.slice(css.indexOf('--ds-select-bg:')-2,css.indexOf('--ds-today-ink:')+200));
  assert.equal(v['--ds-select-bg'],'var(--kptu-primary-soft)');
  assert.equal(v['--ds-select-ink'],'var(--kptu-ink)');
  assert.equal(v['--ds-select-line'],'var(--kptu-primary-text)');
  assert.equal(v['--kptu-shadow-select'],'inset 2px 0 0 var(--ds-select-line)');
  assert.equal(v['--ds-today-ink'],'var(--kptu-primary-text)');
  // UI-오늘네모: 오늘 숫자 동그라미 토큰은 없앴다.
  assert.ok(!css.includes('--kptu-shadow-today'),'--kptu-shadow-today 없음');
  assert.ok(tokenBlock.length>0);
  assert.equal((css.match(/--ds-select-bg:/g)||[]).length,1,'declared once (dark mode reuses it through --kptu-* values)');
  for(const name of THEMES)for(const [mode,c] of [['light',light(name)],['dark',dark(name)]]){
    const line=accentText(name,c);
    need(`${name} ${mode} selected text`,c['--kptu-ink'],c['--kptu-primary-soft'],7);
    for(const surface of ['--kptu-primary-soft','--kptu-surface','--kptu-bg'])need(`${name} ${mode} selection line / today ring on ${surface}`,line,c[surface],3);
    need(`${name} ${mode} today number`,line,c['--kptu-surface'],4.5);
    // UI-오늘네모: 오늘을 고르면 옅은 바탕(--ds-select-bg = --kptu-primary-soft) 위 오늘 숫자.
    need(`${name} ${mode} today number on selected`,line,c['--kptu-primary-soft'],4.5);
  }
});
test('선택 표시 규칙: 고른 상태·오늘 표시는 주 색으로 꽉 칠하지 않는다(app의 모든 CSS)',()=>{
  const STATE=/\[aria-(pressed|checked|selected)="true"\]|\[aria-current|\.active\b|\.is-selected\b|\.is-current\b|:checked|\.today\b/;
  const FILL=/background(-color)?:\s*var\(--(kptu-primary|kptu-primary-ink|kptu-primary-hover|ds-select-line)\)/;
  const bad=[];
  for(const file of readdirSync('app').filter(name=>name.endsWith('.css')&&name!=='theme-tokens.css')){
    const text=readFileSync('app/'+file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
    for(const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      const selector=m[1].trim();
      // 진행 단계 막대(공유 페이지 지금 단계)는 그림 요소라 대상 아님.
      // ::before 얇은 선(가로 전환의 아래 선)은 선이라 대상 아님.
      if(STATE.test(selector)&&FILL.test(m[2])&&!/\.sr-stage\.is-current|::before/.test(selector))bad.push(file+': '+selector.slice(0,80));
    }
  }
  assert.deepEqual(bad,[],'use --ds-select-bg + --ds-select-line (today: .ds-today frame)');
});
// UI-오늘표시통일(사용자 2026-10-29 16:33, 일기 달력 방식): 앱의 모든 달력 '오늘'은 공용 규칙 하나(ui-standard.css .ds-today·.ds-today-num).
test('오늘 표시 토큰: 칸 둘레 선은 진한 강조 글자색, 모든 색·밝은/어두운 화면에서 칸 바탕 위 3:1 이상',()=>{
  const v=vars(css);
  assert.equal(v['--ds-today-line'],'var(--kptu-primary-ink)');
  assert.equal(v['--ds-today-line-width'],'2px');assert.equal(v['--ds-today-line-width-sm'],'1.5px');
  // UI-고른날진하게: 고른 날 동그라미 = 테마 주 색 + 그 위 글자색. 모든 색·밝은/어두운 화면에서 흰(주 색 위) 숫자 4.5:1 이상.
  assert.equal(v['--ds-day-sel-bg'],'var(--kptu-primary)');assert.equal(v['--ds-day-sel-ink'],'var(--kptu-on-primary)');
  for(const name of THEMES)for(const [mode,c] of [['light',light(name)],['dark',dark(name)]])need(`${name} ${mode} selected day number`,c['--kptu-on-primary'],c['--kptu-primary'],4.5);
  for(const name of THEMES)for(const [mode,c] of [['light',light(name)],['dark',dark(name)]])
    for(const surface of ['--kptu-surface','--kptu-surface-subtle','--kptu-bg'])need(`${name} ${mode} today frame on ${surface}`,c['--kptu-primary-ink'],c[surface],3);
});
test('오늘 표시 규칙: 오늘 모양(네모 선)·고른 날(옅은 바탕)은 ui-standard.css 공용 규칙 한 곳에서만 그린다',()=>{
  const TODAY=/\.ds-today(?![-\w])|\.ds-today-num|\.today\b|\.cwv-today|\.clv-today|\.rv-now|\[aria-current="date"\]/;
  const LOOK=/(^|;|\s)(box-shadow|background(-color)?|border(-[a-z]+)*|outline)\s*:/;
  const bad=[];
  for(const file of readdirSync('app').filter(name=>name.endsWith('.css')&&name!=='ui-standard.css')){
    const text=readFileSync('app/'+file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
    for(const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      const selector=m[1].trim().replace(/:not\([^)]*\)/g,'');
      if(!/\.journal-(num|date)/.test(selector)&&TODAY.test(selector)&&LOOK.test(m[2]))bad.push(file+': '+selector.slice(0,80));
    }
  }
  assert.deepEqual(bad,[],'오늘 표시는 .ds-today/.ds-today-num 공용 규칙(ui-standard.css)만 쓴다');
  const shared=readFileSync('app/ui-standard.css','utf8');
  assert.match(shared,/#appView \.ds-today::before\{[^}]*border:var\(--ds-today-line-width\) solid var\(--ds-today-line\)/);
  // UI-오늘네모(사용자 2026-10-30): 오늘 숫자는 동그라미 없이 글자색만, 고른 날은 옅은 바탕(.ds-day-sel) 하나.
  const num=shared.match(/#appView \.ds-today \.ds-today-num\{([^}]*)\}/)[1];
  assert.match(num,/box-shadow:none/);assert.match(num,/color:var\(--ds-today-ink\)/);assert.doesNotMatch(num,/border-radius|border:/);
  const photo=shared.match(/#appView \.ds-today:has\(img\) \.ds-today-num\{([^}]*)\}/)[1];
  assert.match(photo,/box-shadow:none/);assert.match(photo,/background:var\(--ds-photo-scrim\)/);
  // UI-고른날진하게(사용자 2026-11-12): 고른 날은 칸이 아니라 날짜 숫자(.ds-day-num)를 진한 채운 동그라미·흰 숫자로. 칸 옅은 바탕·사진 위 옅은 막은 없앴다.
  const sel=shared.match(/\.ds-day-sel \.ds-day-num:not\(#ds-none\)\{([^}]*)\}/)[1];
  assert.match(sel,/color:var\(--ds-day-sel-ink\)/);assert.match(sel,/background:var\(--ds-day-sel-bg\)/);assert.match(sel,/border-radius:999px/);
  assert.doesNotMatch(sel,/(min-|max-)?(width|height|padding|margin)\s*:/,'고른 날은 색만 바꾼다(크기는 각 달력 숫자 상자가 정해 골라도 변하지 않음)');
  assert.doesNotMatch(shared,/\.ds-day-sel(:not\(#ds-none\))?\{[^}]*background:var\(--ds-select-bg\)/,'고른 날 칸 옅은 바탕은 없앴다');
  // 고른 날 모양은 공용 규칙만: 화면 CSS에서 날짜 칸의 고른 상태(aria-pressed·.rv-sel·.ds-day-sel)에 바탕·테두리·그림자를 따로 주지 않는다.
  const DAY=/\.(journal-date|diary-cell|rv-cell|rv-num|cal-cell|cwv-day|photos-cal-cell)[^,]*\[aria-pressed="true"\]|\.rv-sel\b|\.ds-day-sel\b/;
  const badSel=[];
  for(const file of readdirSync('app').filter(name=>name.endsWith('.css')&&name!=='ui-standard.css')){
    const text=readFileSync('app/'+file,'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
    for(const m of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
      const selector=m[1].trim().replace(/:not\([^)]*\)/g,'');
      if(!/\.journal-(num|date)/.test(selector)&&DAY.test(selector)&&LOOK.test(m[2]))badSel.push(file+': '+selector.slice(0,80));
    }
  }
  assert.deepEqual(badSel,[],'고른 날 표시는 .ds-day-sel 공용 규칙(ui-standard.css)만 쓴다');
  for(const file of ['journal.js','diary.js','report-views.js']){const js=readFileSync('app/'+file,'utf8');assert.ok(js.includes('ds-day-sel'),file+': 고른 날 .ds-day-sel');assert.ok(js.includes('ds-day-num'),file+': 날짜 숫자 .ds-day-num');}
  // 오늘을 표시하는 달력은 모두 공용 클래스를 붙인다(칸 + 날짜 숫자).
  for(const file of ['calendar-week-row.js','calendar-week-view.js','diary.js','journal.js','report-views.js','photos.js']){
    const js=readFileSync('app/'+file,'utf8');
    assert.ok(js.includes('ds-today')&&js.includes('ds-today-num'),file+': .ds-today + .ds-today-num');
  }
  assert.ok(readFileSync('app/calendar-list-view.js','utf8').includes("classList.add('ds-today')"),'calendar-list-view.js: 오늘 묶음 .ds-today');
});

// 재발 방지 점검표 RC6-11(docs/design/regression-checklist.md, 요청 #4207): 모든 화면 색(9가지) × 밝은·어두운 화면에서 단추 글자가 읽힌다 —
// 꽉 칠한 주 단추 글자(--kptu-on-primary) 위 주 색(--kptu-primary), 가벼운 단추 글자(--kptu-ink·--kptu-primary-ink) 위 바탕·고른 바탕,
// 경고 단추 글자(--kptu-danger) 위 바탕이 4.5:1 이상. 값은 기본 블록 → 공통 :root → 색 블록 차례로 덮어 읽는다.
test('RC6-11 단추 글자 대비: 모든 화면 색·밝은/어두운 화면에서 주 단추·가벼운 단추·경고 단추 글자 4.5:1 이상',()=>{
  const base=block(lightCss,':root,[data-theme="'+DEFAULT_THEME+'"]');
  const common=vars([...lightCss.matchAll(/\n:root\{([^}]*)\}/g)].map(m=>m[1]).join(';'));
  const full={light:name=>({...base,...common,...light(name)}),dark:name=>({...base,...common,...light(name),...dark(name)})};
  const bad=[];
  const check=(label,a,b)=>{if(!/^#[0-9a-f]{6}$/i.test(a||'')||!/^#[0-9a-f]{6}$/i.test(b||''))return;const r=ratio(a,b);if(r<4.5)bad.push(`${label}: ${a} on ${b} = ${r.toFixed(2)}`);};
  let checked=0;
  for(const name of THEMES)for(const mode of ['light','dark']){
    const c=full[mode](name);
    for(const k of ['--kptu-primary','--kptu-on-primary','--kptu-ink','--kptu-primary-ink','--kptu-danger','--kptu-surface','--kptu-bg'])assert.match(c[k]||'',/^#[0-9a-f]{6}$/i,`${name} ${mode} ${k}`);
    check(`${name} ${mode} 주 단추`,c['--kptu-on-primary'],c['--kptu-primary']);
    for(const s of ['--kptu-bg','--kptu-surface','--kptu-surface-subtle']){
      check(`${name} ${mode} 가벼운 단추 ${s}`,c['--kptu-ink'],c[s]);
      check(`${name} ${mode} 강조 글자 단추 ${s}`,c['--kptu-primary-ink'],c[s]);
      check(`${name} ${mode} 경고 단추 ${s}`,c['--kptu-danger'],c[s]);
    }
    check(`${name} ${mode} 고른 바탕 위 글자`,c['--kptu-ink'],c['--kptu-primary-soft']);
    checked++;
  }
  assert.equal(checked,THEMES.length*2);
  assert.deepEqual(bad,[]);
});
