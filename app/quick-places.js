// UI-바로반영(요청 이슈 3885): '여럿의 자리를 한 번에 바꾸는 일'(폴더로 옮기기·순서 끌기)을 화면에 바로 반영하고 서버 쓰기는 뒤에서 차례로 하는 공용 바탕.
// 공용 바로 반영 부품(quick-act.js)은 같은 열쇠의 '마지막 뜻만' 보낸다(켜고 끄기에 맞음). 옮기기·순서는 일마다 바뀌는 줄이 달라 앞 일을 버리면 안 되므로,
// 일마다 열쇠를 다르게 하고 여기서 한 줄로 차례대로 보낸다 — 같은 줄을 두 번 옮겨도 서버에는 누른 순서대로 들어간다.
//  - 거절된 줄만 '서버에 실제로 있는 자리'(places)로 돌린다. 그 뒤에 또 옮긴 줄은 건드리지 않는다(last = 그 줄을 마지막에 옮긴 일).
//  - 다 보낸 뒤 목록을 한 번 다시 읽어 맞춘다(freshRead — 읽는 사이 또 옮겼으면 다시 읽음).
//  - 화면 자료는 부르는 쪽이 가진 것 하나 그대로 고친다(read·put). 새 저장소·기기 저장 없음.
import {quickAct, freshRead} from './quick-act.js';

// name: 열쇠 앞말. render(): 다시 그리기. reload(): 서버에서 다시 읽고 그리기(없으면 읽지 않음).
export function createPlaces({name, render = () => {}, reload = async () => {}}) {
  const lanes = [], open = new Set();
  let tail = Promise.resolve(), seq = 0, settling = '';
  const inTurn = work => { const mine = tail.then(work); tail = mine.catch(() => {}); return mine; };
  async function settle() {
    if (settling) { settling = 'again'; return; }
    do {
      settling = 'on';
      try { await freshRead(reload); } catch { /* 다음 읽기 때 맞춰진다 */ }
      if (!open.size) for (const line of lanes) { line.places.clear(); line.last.clear(); }
    } while (settling === 'again');
    settling = '';
  }
  return {
    // 한 종류의 줄들. read(id) = 지금 화면의 자리, put(id, 자리) = 화면 자료 고치기.
    lane(read, put) { const line = {places: new Map(), last: new Map(), read, put}; lanes.push(line); return line; },
    // to: Map(id → 새 자리). send(ids) → 서버에 쓰기: 들어간 줄은 line.places에 적고 {failed:[못 들어간 id]}를 돌려준다. 모두(또는 도중에) 거절이면 던진다.
    // 돌려줌: quickAct와 같은 약속 {ok, value}. 화면은 이미 바뀌었으니 보통 기다리지 않는다.
    act(line, to, send, {fail = ''} = {}) {
      const job = `${++seq}`, ids = [...to.keys()];
      const back = list => { for (const id of list) if (line.last.get(id) === job && line.places.has(id)) line.put(id, line.places.get(id)); };
      return quickAct({
        key: `${name}:${job}`, fail,
        apply: () => { open.add(job); for (const id of ids) { if (!line.places.has(id)) line.places.set(id, line.read(id)); line.last.set(id, job); line.put(id, to.get(id)); } render(); },
        revert: () => { back(ids); render(); },
        send: () => inTurn(async () => {
          try {
            const out = await send(ids);
            if (out?.failed?.length) { back(out.failed); render(); }
            return out;
          } finally { open.delete(job); void settle(); }
        }),
      });
    },
    fresh: freshRead, // 목록을 서버에서 읽는 함수를 감싼다: 앞서 누른 것이 들어간 뒤의 답만
    idle: () => tail, // 앞서 누른 것이 모두 서버에 들어갈(또는 거절될) 때까지
  };
}
