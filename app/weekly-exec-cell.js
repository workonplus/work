// 1. 요청사항 › 1) 임원 배정 요청 표에서 칸 하나를 고친 글을 그 줄에 얹어 차례로 저장한다. journal.js 에서 떼어 냄(docs/rules/big-files.md).
// journal.js 가 부르고, 이 파일은 journal.js 를 부르지 않는다(상태·그리기 주인은 journal.js, 필요한 것은 인자로 받음). 브라우저 저장소에 아무것도 두지 않는다.
import {cleanItem, splitWhat, readExecRequests, changeExecRequests} from './weekly-exec-requests.js';
import {CELL, serial, pendingEdits, offerCellUndo} from './weekly-cell-edit.js';
import {cellTime, TIME_HINT} from './time-input.js';

// 칸 → 바뀐 값만. '시간/내용/장소'는 한 칸 글을 나눈다. 저장을 기다리는 동안 화면에 얹어 보일 때도 이것을 쓴다(weekly-cell-edit.js pendingEdits).
export function execPatch(field, value) {
  if (field === 'what') { const f = splitWhat(value); return {time:f.time, what:f.what, place:f.place}; }
  return {[field]:value};
}
// 줄(저장된 줄 또는 새 줄 초안)에 칸 하나를 얹은 초안. 시작일이 끝 날짜와 같거나 뒤가 되면 하루 줄로 돌아간다.
export function execEdited(base, field, value) {
  const draft = {id:base.id, day:base.day || '', until:base.until || '', time:base.time ?? '', what:base.what ?? '', place:base.place ?? '', who:base.who ?? '', ...execPatch(field, value)};
  if (field === 'day' && draft.until && draft.until <= draft.day) draft.until = '';
  return draft;
}
// 새 줄은 날짜와 내용이 갖춰지면 저장한다.
export const execReady = draft => !!draft.day && !!String(draft.what ?? '').trim();
// 초안 → 저장할 줄. FORM-시간숫자: 시간 칸은 '' | HH:MM | 종일. 고치지 않은 옛 글(지난주에서 가져온 '10:00~12:00' 등)은 그대로 둔다.
// 고친 줄은 내 줄이 되므로 '지난주에서' 표시는 없어진다. 틀리면 cleanItem 과 같은 {code:'invalid', field} 오류.
export function execItem(draft, beforeTime = '') {
  const raw = String(draft.time ?? '').trim(), time = cellTime(raw, {allDay:true});
  if (time === null && raw !== beforeTime) throw Object.assign(new Error(TIME_HINT), {code:'invalid', field:'time'});
  return cleanItem({...draft, time:time ?? raw}, {id:draft.id});
}

// 서버의 지금 줄에 바뀐 칸만 얹은 줄(글은 저장 전에 이미 살폈다). 화면이 들고 있던 옛 줄 전체로 쓰면 그사이 저장된 다른 칸을 덮는다.
export function execOnto(row, field, value) { const draft = execEdited(row, field, value); return execItem(draft, String(draft.time ?? '').trim()); }
// 되돌리기: 그때 바꾼 칸만 앞 글로(날짜는 끝 날짜와 함께), 다른 칸은 지금 줄 그대로.
export function execBack(row, before, field) {
  const keys = field === 'what' ? ['time', 'what', 'place'] : field === 'day' ? ['day', 'until'] : [field];
  return cleanItem({...row, ...Object.fromEntries(keys.map(k => [k, before[k] ?? ''])), carried:before.carried}, {id:row.id});
}

// 칸 저장 차례(한 번에 하나씩 — 앞 저장이 도는 동안 떠난 칸의 글도 버리지 않음). host = journal.js 가 주는 상태 읽기·쓰기·그리기.
export function createExecCells(host) {
  const run = serial(), pending = pendingEdits(); // pending: 기다리는 동안 다시 그려도 옛 글로 돌아가 보이지 않게 표가 얹어 그린다
  const {rt, ui, lineOf} = host;
  const mark = patch => Object.assign(ui(), patch);
  // 줄 선 앞 칸이 저장되지 않았으면 이 칸이 끝나도 그 안내를 남긴다.
  const said = status => (pending.missed() ? {status:CELL.missed, error:true} : {status, error:false});
  // 칸 하나가 바뀜: 그 줄(새 줄이면 초안)에 그 칸의 값을 얹어 저장한다. 새 줄은 날짜와 내용이 갖춰지면 저장, 그 전에는 초안에만 둔다.
  // 차례가 왔을 때의 줄을 다시 본다 — 앞 저장이 이 새 줄을 이미 저장했거나(그러면 그 줄을 고친다), 그사이 다른 주로 넘어갔을 수 있다(그러면 떠난 주에 쓴다).
  function commit(id, field, value, where) {
    const week = host.week(), scope = host.scope(), left = ui().draft?.id === id ? ui().draft : null;
    mark({pending});
    const settle = pending.add(id, execPatch(field, value));
    return run(async () => {
      if (scope !== host.scopeNow()) return settle();
      if (week !== host.week() || !host.readable()) { settle(); return saveLeft(week, id, left, field, value); }
      const before = host.rows().find(row => row.id === id) ?? null, isNew = !before;
      if (isNew && !left) return settle();
      const draft = execEdited(before ?? left, field, value);
      if (isNew) Object.assign(left, draft);
      if (isNew && !execReady(draft)) { settle(); mark({...said(field === 'day' || field === 'what' ? '날짜와 내용을 쓰면 저장돼요.' : '')}); host.render(); return; }
      let item;
      try { item = execItem(draft, before?.time ?? ''); }
      catch (error) { settle(); mark({status:error.message, error:true, invalid:error.field || ''}); host.render(); return; }
      mark({where:where || ui().where, saving:true, status:'저장하는 중…', error:false}); host.render();
      try {
        const result = await host.write(list => (list.some(row => row.id === id) ? list.map(row => (row.id === id ? execOnto(row, field, value) : row)) : [...list, item]));
        settle();
        if (result.stale) return;
        // 쓰다 둔 새 줄(이번에 저장된 줄이 아님)은 다른 줄 저장이 끝나도 닫지 않는다.
        const now = ui(), open = now.editing === 'new' && now.draft.id !== id ? {editing:'new', draft:now.draft} : {};
        host.setUi({...open, ...said(isNew ? '요청 줄을 더했어요.' : ''), where:now.where, pending}); host.renderSaved();
        // 지난주에서 가져온 줄을 고치면 그 제안을 '고쳐서 넣음'(kind carried edit), 내 줄이면 줄 고침(fix), 새 줄은 손으로 더함(add).
        host.record(before?.carried ? {kind:'carried', act:'edit', text:lineOf(item), before:lineOf(before)} : before ? {act:'fix', text:lineOf(item), before:lineOf(before)} : {act:'add', text:lineOf(item)});
        if (before) offerCellUndo('요청 줄 수정', async () => {
          const back = await host.write(list => list.map(row => (row.id === id ? execBack(row, before, field) : row)));
          if (!back.stale) host.renderSaved();
        });
      } catch (error) { settle(week === host.week()); mark({saving:false, status:host.errorText(error), error:true}); host.render(); }
    });
  }
  // 앞 저장을 기다리는 사이 다른 주로 넘어간 칸 글: 그 주 줄을 다시 읽어 그 칸만 얹어 쓴다(화면은 지금 보는 주 그대로). left = 아직 저장되지 않은 새 줄 초안.
  async function saveLeft(week, id, left, field, value) {
    try {
      const read = await readExecRequests(week, rt);
      if (read.missing) return;
      await changeExecRequests({start:week, row:read.row, change:list => {
        const was = list.find(row => row.id === id) ?? null;
        if (!was && !left) return null;
        const draft = execEdited(was ?? left, field, value);
        if (!was && !execReady(draft)) return null;
        const item = execItem(draft, was?.time ?? '');
        return was ? list.map(row => (row.id === id ? item : row)) : [...list, item];
      }}, rt);
      if (week === host.week()) host.reload();
    } catch (error) { host.notify(host.errorText(error), {error:true}); }
  }
  return {commit};
}
