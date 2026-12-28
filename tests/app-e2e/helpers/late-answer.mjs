// '늦게 온 옛 답' 시험 도우미: 서버가 먼저 만든 답을 화면에 늦게 넘긴다. 가짜 서버는 물은 때의 값으로 바로 답하고, 그 답을 앱 쪽 fetch에서 붙잡아 둔다
// (가짜 서버 안에서 기다리면 놓은 뒤의 새 값으로 답하게 되어 '옛 답'이 되지 않는다).
import { expect } from '@playwright/test';

// openHome 전에(또는 beforeLoad에서) 부른다.
export const lateAnswers = page => page.addInitScript(() => {
  const late = window.__late = { on: null, left: 0, got: 0, open: null, wait: null }, real = window.fetch;
  window.fetch = async function (input, init) {
    const url = String(input?.url || input), method = String(init?.method || input?.method || 'GET').toUpperCase();
    const mine = late.on && late.left > 0 && new RegExp(late.on).test(`${method} ${decodeURIComponent(url)}`) ? late.wait : null;
    if (mine) late.left--;
    const answer = await real.apply(this, arguments);
    if (mine) { late.got++; await mine; }
    return answer;
  };
});
// 주소가 on에 맞는 읽기(앞에서부터 times개)의 답을 붙잡는다. again = 화면이 다시 읽게 하는 일. 돌려준 함수를 부르면 답이 도착하고 화면이 그린 뒤까지 기다린다.
export async function holdAnswer(page, on, again, { times = 1 } = {}) {
  await page.evaluate(({ on, times }) => { const l = window.__late; l.on = on; l.left = times; l.got = 0; l.wait = new Promise(r => { l.open = r; }); }, { on: on.source, times });
  await again();
  await expect.poll(() => page.evaluate(() => window.__late.got), { message: '다시 읽기의 답을 붙잡음' }).toBeGreaterThan(0);
  return async () => { await page.evaluate(() => { window.__late.on = null; window.__late.open(); }); await settled(page); };
}
// 화면이 이어서 보낸 읽기까지 답을 받고 그릴 만큼: 같은 서버에 차례로 다섯 번 물은 뒤 두 번 그린 다음.
export const settled = page => page.evaluate(async () => {
  for (let i = 0; i < 5; i++) await window.KPTURuntime.api('/rest/v1/app_note_folders?select=id', { singleFlight: false });
  await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
});
