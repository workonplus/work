import {fitChipRows,refitChipRows} from './chip-rows.js';
import {partStyles} from './part-styles.js';
// S67-41: 이 부품의 모양 파일(part-styles.js 표)을 부품이 열리기 전에 붙인다 — 화면 모양 목록에 없어도 꾸밈 없이 그려지지 않게.
await partStyles('filter-chips');
// One renderer for list filters. Keep nodes during selection so focus and touch survive refreshes.
// UI-칩줄두줄: 줄은 줄바꿈으로 두 줄 + [더보기 ▾](공용 chip-rows.js). 고른 칩은 접혀 있어도 보인다. 옆으로 밀기는 없앴다.
// UI-보기탭한모양(S52-17): 거르기가 아니라 보기를 바꾸는 줄(사업 보고 [목록|달력|사진]·자료실 묶기)은 seg:true — 공용 ⑤ 보기 바꾸기(.ds-seg) 한 모양,
// 두 줄 접기 없이 한 줄(넘치면 옆으로 밀기). 고르는 방식(라디오·화살표 키)은 거르기 칩과 같다.
// line:true — 거르기 칩 모양 그대로 한 줄(업데이트 화면 분류, 2026-12-30 사용자 요청). 두 줄 접기 없이 넘치면 옆으로 밀고, 고른 칩은 늘 보이는 자리로 온다.
export function renderFilterChips(host,{options,value='all',label,onChange,small=false,controls,seg=false,line=false}={}){
  if(!host)return;
  const selected=options.some(o=>o.value===value)?value:options[0]?.value;
  if(seg)host.classList.add('ds-seg');else{host.classList.add('filter-chips');host.classList.toggle('filter-chips-small',small);host.classList.toggle('filter-chips-line',line);}
  host.setAttribute('role','radiogroup');host.setAttribute('aria-label',label);
  if(controls)host.setAttribute('aria-controls',controls);
  host.value=selected;host._filterChange=onChange;
  const signature=JSON.stringify(options);
  if(host._filterSignature!==signature){
    const focused=host.contains(document.activeElement)?document.activeElement?.dataset.filterValue:null;
    host.replaceChildren(...options.map(o=>{
      const button=document.createElement('button');button.type='button';button.className=seg?'ds-seg-btn':'ds-chip';button.setAttribute('role','radio');button.dataset.filterValue=o.value;
      if(o.color){const dot=document.createElement('span');dot.className='filter-chip-dot ui-color-dot';dot.style.backgroundColor=o.color;dot.setAttribute('aria-hidden','true');button.append(dot)}
      button.append(document.createTextNode(o.label));return button;
    }));
    host._filterSignature=signature;
    if(focused)Array.from(host.children).find(b=>b.dataset.filterValue===focused)?.focus({preventScroll:true});
  }
  const buttons=()=>Array.from(host.children).filter(b=>b.dataset.filterValue!==undefined);
  function update(){for(const b of buttons()){const checked=b.dataset.filterValue===host.value;b.setAttribute('aria-checked',String(checked));b.tabIndex=checked?0:-1}if(line)slideTo(buttons().find(b=>b.dataset.filterValue===host.value));else if(!seg)refitChipRows(host)}
  // 줄 안에서만 옆으로 옮긴다(화면은 움직이지 않게). 이미 다 보이면 그대로.
  function slideTo(b){if(!b||host.scrollWidth<=host.clientWidth+1)return;const box=host.getBoundingClientRect(),at=b.getBoundingClientRect();if(at.left<box.left||at.right>box.right)host.scrollLeft+=at.left+at.width/2-box.left-box.width/2}
  function choose(button,focus=false){if(!button)return;if(focus)button.focus({preventScroll:true});host.value=button.dataset.filterValue;update();host._filterChange?.(host.value);host.dispatchEvent(new Event('change',{bubbles:true}))}
  if(!host._filterBound){
    host.addEventListener('click',e=>{const b=e.target.closest('[data-filter-value]');if(b?.parentElement===host)choose(b)});
    host.addEventListener('keydown',e=>{
      const b=e.target.closest('[data-filter-value]');if(b?.parentElement!==host)return;
      const list=buttons(),i=list.indexOf(b);let target;
      if(e.key==='ArrowRight')target=list[(i+1)%list.length];else if(e.key==='ArrowLeft')target=list[(i-1+list.length)%list.length];else if(e.key==='Home')target=list[0];else if(e.key==='End')target=list.at(-1);else return;
      e.preventDefault();choose(target,true);
    });
    host._filterBound=true;
  }
  update();
  if(!seg&&!line)fitChipRows(host);
}
