// 다른 화면의 습관 줄(그날 기록)을 누르면 생활 › 습관의 그 습관 그날을 열어 달라는 부탁. 화면 메모리에 한 번만(기기 저장 없음).
let asked = null;
export const requestHabitDay = (id, day, scope = '') => { asked = id && /^\d{4}-\d{2}-\d{2}$/.test(day || '') ? {id, day, scope} : null; };
export const takeHabitDay = (scope = '') => { const got = asked; asked = null; return got && got.scope === scope ? got : null; };
