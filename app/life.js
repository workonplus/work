// LIFE-L1(요청 4634번, docs/design/life-tab.md 6절): 하단바 [생활] 칸의 화면 틀. #habitsView·#wardrobeView·#plantsView·#mindView·#occasionsView·#goalsView·#studyView의 유일한 만든 주인.
// - 습관: 홈 습관 시트와 같은 renderer(home-repeat.js)를 화면 안 자리에 그린다(openPage) — 카드·칠하기·세부·새 습관이 한 벌의 코드.
//   홈 줄은 그대로 홈에 있다(결정 4). 이 화면은 자기 상태 하나(홈 줄과 따로 읽음)이고, 떠날 때 'kptu:repeat-stale'로 홈 줄이 다시 읽게 한다.
// - 옷장(LIFE-L2): #wardrobeView 안의 주인은 life-wardrobe.js 하나 — 여기서는 자리만 만들고 들어올 때 알린다(옷장을 열 때만 불러옴).
// - 식물(LIFE-L3): #plantsView 안의 주인은 life-plants.js 하나 — 화면 불러오기(view-loader plants)가 그 첫 그림 약속을 기다린 뒤에야 이 화면을 보인다.
// 저장하는 것 없음(기기 저장 없음). 습관 자료는 서버(repeat-data.js)가 맡는다.
import {mountHomeRepeat} from './home-repeat.js';
import {todayKey, ownerScope} from './diary-data.js';
import {failEl} from './wait-state.js';
import {onNewDay} from './new-day.js';
import {takeLifeOpen} from './basket-note-tasks.js';
import {takeHabitDay} from './habit-day-request.mjs';

const rt = window.KPTURuntime;
const appView = document.getElementById('appView');
const panel = (id, label, inner) => { if (document.getElementById(id)) return; appView?.insertAdjacentHTML('beforeend', `<section id="${id}" class="view-panel hidden" aria-label="${label}">${inner}</section>`); };
panel('habitsView', '습관', '<div class="life-body" data-life-habits></div>');
panel('wardrobeView', '옷장', '<div class="life-body" data-life-wardrobe></div>');
panel('plantsView', '식물', '<div class="life-body" data-life-plants></div>');
// MIND-TAB: #mindView 안의 주인은 mind.js 하나 — 여기서는 자리만 만든다(전체 기능 작업공간만 연다: 메뉴·주소는 menu-model.mjs·view-loader.js, 자료는 서버가 막는다).
panel('mindView', '휴식', '<div class="life-body" data-life-mind></div>');
// OCCASIONS: #occasionsView 안의 주인은 occasion-view.js 하나 — 여기서는 자리만 만든다(전체 기능 작업공간만 연다: 메뉴·주소는 menu-model.mjs·view-loader.js, 자료는 서버가 막는다).
panel('occasionsView', '경조사', '<div class="life-body" data-life-occasions></div>');
panel('goalsView', '준비', '<div class="life-body" data-life-goals></div>');
// STUDY-TAB: #studyView 안의 주인은 study-view.js 하나 — 여기서는 자리만 만든다(전체 기능 작업공간만 연다).
panel('studyView', '공부', '<div class="life-body" data-life-study></div>');

let repeat = null;
function enterHabits() {
  const box = document.querySelector('#habitsView [data-life-habits]');
  if (!box) return;
  if (repeat) repeat.refresh(todayKey()); // 다시 들어옴: 보던 카드를 둔 채 다시 읽는다(홈에서 누른 칩이 옛 모습으로 남지 않게)
  else { repeat = mountHomeRepeat({host: document.createElement('div'), rt, today: () => todayKey(), scope: () => ownerScope(rt), isOff: () => false, onHide: () => {}, page: true}); repeat.render(todayKey()); }
  repeat.openPage(box);
  const asked = takeLifeOpen(rt); if (asked) repeat.openText(asked); // 찾기에서 온 근력 운동 내용
  const day = takeHabitDay(ownerScope(rt)); if (day) repeat.openDay(day.id, day.day); // 그날 기록의 습관 줄에서 옴
}
// 화면을 연 채 자정을 넘겼으면(다시 보일 때·계속 보고 있을 때, 공용 onNewDay) 새 날로 읽고 그린다. 다른 화면이면 다시 들어올 때 enterHabits가 읽는다.
// 보고 있는 동안 적는 칸에 초점이 있으면 다 적고 나간 뒤에 옮긴다(다시 그리기가 자판을 닫지 않게). 적던 값은 언제나 그 칸의 날짜로 저장된다(home-repeat.js flushInputs).
onNewDay((today, was, {back}) => {
  if (!repeat || window.KPTURouter?.current !== 'habits' || repeat.day() === today) return true;
  if (!back && document.activeElement?.closest?.('#habitsView :is(input,textarea,[contenteditable="true"])')) return false;
  repeat.refresh(today);
  return true;
});
let wardrobe = null;
async function enterWardrobe() {
  const box = document.querySelector('#wardrobeView [data-life-wardrobe]');
  if (!box) return;
  wardrobe ||= import('./life-wardrobe.js').then(m => m.mountWardrobe(box, rt));
  try { (await wardrobe).enter(); } catch (error) { wardrobe = null; console.error('life wardrobe', error?.name || 'Error'); box.replaceChildren(failEl({onRetry: enterWardrobe})); }
}
// 이 화면을 떠나면 홈 줄이 다음에 열릴 때 서버 값을 다시 읽는다(여기서 칠한 칸이 홈 줄 칩에 바로 보이게).
window.addEventListener('kptu:view-changed', event => {
  if (['habits', 'wardrobe', 'plants', 'mind', 'occasions', 'goals', 'study'].includes(event.detail?.view)) return;
  if (repeat) window.dispatchEvent(new CustomEvent('kptu:repeat-stale'));
});
// 식물: 처음 여는 길은 view-loader(plants)가 life-plants.js를 불러 첫 그림까지 마친다. 다시 들어올 때는 그 모듈이 새로 읽는다.
async function enterPlants() {
  const box = document.querySelector('#plantsView [data-life-plants]');
  try { (await import('./life-plants.js')).enterPlants(); } catch (error) { console.error('life plants', error?.name || 'Error'); box?.replaceChildren(failEl({onRetry: enterPlants})); }
}
// 휴식: 처음 여는 길은 view-loader(mind)가 mind.js를 불러 첫 그림까지 마친다. 다시 들어올 때는 그 모듈이 새로 읽는다.
async function enterMind() {
  const box = document.querySelector('#mindView [data-life-mind]');
  try { await (await import('./mind.js')).enterMind(); } catch (error) { console.error('life mind', error?.name || 'Error'); box?.replaceChildren(failEl({onRetry: enterMind})); }
}
// 경조사: 처음 여는 길은 view-loader(occasions)가 occasion-view.js를 불러 첫 그림까지 마친다. 다시 들어올 때는 그 모듈이 새로 읽는다.
async function enterOccasions() {
  const box = document.querySelector('#occasionsView [data-life-occasions]');
  try { await (await import('./occasion-view.js')).enterOccasions(); } catch (error) { console.error('life occasions', error?.name || 'Error'); box?.replaceChildren(failEl({onRetry: enterOccasions})); }
}
// 준비(GOALS-TAB): #goalsView 안의 주인은 goal-view.js 하나 — 여기서는 자리만 만들고 들어올 때 알린다.
// 처음 여는 길은 view-loader(goals)가 goal-view.js를 불러 첫 그림까지 마친다. 다시 들어올 때는 그 모듈이 새로 읽는다.
async function enterGoals() {
  const box = document.querySelector('#goalsView [data-life-goals]');
  try { (await import('./goal-view.js')).enterGoals(); } catch (error) { console.error('life goals', error?.name || 'Error'); box?.replaceChildren(failEl({onRetry: enterGoals})); }
}
// 공부(STUDY-TAB): 처음 여는 길은 view-loader(study)가 study-view.js를 불러 첫 그림까지 마친다. 다시 들어올 때는 그 모듈이 새로 읽는다.
async function enterStudy() {
  const box = document.querySelector('#studyView [data-life-study]');
  try { (await import('./study-view.js')).enterStudy(); } catch (error) { console.error('life study', error?.name || 'Error'); box?.replaceChildren(failEl({onRetry: enterStudy})); }
}
window.KPTURouter?.on?.('habits', enterHabits);
window.KPTURouter?.on?.('goals', enterGoals);
window.KPTURouter?.on?.('study', enterStudy);
window.KPTURouter?.on?.('wardrobe', enterWardrobe);
window.KPTURouter?.on?.('plants', enterPlants);
window.KPTURouter?.on?.('mind', enterMind);
window.KPTURouter?.on?.('occasions', enterOccasions);
if (window.KPTURouter?.current === 'habits') enterHabits();
if (window.KPTURouter?.current === 'wardrobe') void enterWardrobe();
if (window.KPTURouter?.current === 'plants') void enterPlants();
if (window.KPTURouter?.current === 'mind') void enterMind();
if (window.KPTURouter?.current === 'occasions') void enterOccasions();
if (window.KPTURouter?.current === 'goals') void enterGoals();
if (window.KPTURouter?.current === 'study') void enterStudy();
