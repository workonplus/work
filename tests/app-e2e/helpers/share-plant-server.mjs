// PLANTSHARE(요청 #4187): 폰 갤러리 [공유] → 받는 창 → 식물 시험의 가짜 앱 다리·파일. 식물·기록·사진 올리기는 plants-server.mjs 그대로.
// 앱 흉내(ShareIntake.kt와 같은 규칙): share:done 전까지 공유를 들고 있다가 화면이 다시 떠도 share:get에 다시 답하고, 파일은 순번마다 한 번만 준다.
import { openHome } from './home-entry.mjs';
import { plantsServer } from './plants-server.mjs';
import { garden2, plants2, logs2 } from './photo-plant-server.mjs';

export const SHARE = 'SharePlantId_0123456789abcd';
// folders: 약속 — 노트 폴더 목록 답을 이것이 풀릴 때까지 늦춘다.
// files: [{name, body: Buffer, type?, size?}], hold: 앱이 든 공유(다시 공유할 때 app.give로 바꾼다).
export async function sharePlant(page, files, { target = 'note', width = 412, height = 915, folders = null } = {}) {
  const errors = [], app = { files: [], opened: new Set(), reads: 0, sent: [], list: null, n: 0 }, shots = [];
  app.give = (next, to = target) => {
    app.files = next; app.opened = new Set(); const id = SHARE + (app.n++ || '');
    app.list = { id, subject: '', text: '', target: to, items: next.map((f, i) => ({ i, name: f.name, type: f.type || 'image/jpeg', size: f.size ?? f.body.length })) };
    return id;
  };
  app.give(files);
  page.on('pageerror', e => errors.push(e.message));
  await page.setViewportSize({ width, height });
  await page.exposeFunction('__appShare', message => {
    app.sent.push(message);
    if (message.startsWith('share:done:') && message.slice(11) === app.list?.id) app.list = null;
    if (!message.startsWith('share:get:')) return null;
    const id = message.slice(10); return app.list && (!id || id === app.list.id) ? JSON.stringify(app.list) : null;
  });
  await page.addInitScript(() => {
    const listeners = [];
    window.KPTUAppShell = {
      postMessage(m) { if (!String(m).startsWith('share:')) return; window.__appShare(String(m)).then(json => { if (json) listeners.forEach(fn => fn({ data: 'share:list:' + json })); }); },
      addEventListener(type, fn) { if (type === 'message') listeners.push(fn); },
    };
  });
  const srv = plantsServer(page, { folders: garden2(), notes: plants2(), rows: logs2() });
  await openHome(page, { beforeLoad: async () => {
    await srv.install();
    if (folders) await page.route(u => u.pathname === '/rest/v1/app_note_folders', async r => { await folders; await r.fallback(); });
    await page.route('**/app/__share/**', r => {
      const [id, index] = new URL(r.request().url()).pathname.split('/').slice(-2); app.reads++;
      if (id !== app.list?.id || app.opened.has(index) || !app.files[index] || app.files[index].gone) return r.fulfill({ status: 404, body: '' });
      app.opened.add(index); return r.fulfill({ status: 200, contentType: app.files[index].type || 'image/jpeg', body: app.files[index].body });
    });
  } });
  // 올린 그림의 가로·세로(JPEG SOF 칸).
  page.on('request', q => {
    if (q.method() !== 'POST' || !q.url().endsWith('/functions/v1/basket-files')) return;
    const b = q.postDataBuffer(), at = b?.indexOf(Buffer.from([0xFF, 0xC0])); if (at > 0) shots.push([b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)]);
  });
  return { ...srv, errors, app, shots };
}
export const box = page => page.locator('#shareTargetDialog');
