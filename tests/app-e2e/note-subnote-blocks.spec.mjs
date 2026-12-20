// NTB2 하위 노트 블록(docs/design/note-child-blocks.md 6절 ②, standard-interactions.md NB1~NB3, 사용자 결정 2026-12-10 "노션처럼").
// 하위 노트는 노트 본문 속 한 줄 블록(노트 그림 + 제목). 블록 없는 하위 노트는 본문 끝에(사업 보고 묶음은 회차 날짜 최신이 위),
// 손잡이로 끌어 자리를 바꾸고 저장하면 그 자리에 굳고, 블록을 지우고 저장하면 그 하위 노트가 휴지통(+ 되돌리기), 회차 노트 블록은 지워지지 않는다.
// 가짜 서버는 운영과 같게 움직인다(삭제 = 휴지통 표시 + 하위도 함께, 되살리기). 합성 노트만. 폰 412·폴드 884·PC 1280.
import {test, expect} from '@playwright/test';
import {openHome} from './helpers/home-entry.mjs';
import {chooseBasketKind, openForget} from './helpers/basket-kind.mjs';
import {pickBasketView} from './helpers/forget-view.mjs';
import {noteMenuAction} from './helpers/note-menu.mjs';
import {noteField} from './helpers/note-editor.mjs';
import {answerAsk} from './helpers/small-notice.mjs';

const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const id = n => `b5000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;
const P = id(1), A = id(2), B = id(3), S = id(4), R1 = id(5), R2 = id(6), R3 = id(7), O = id(8);
const at = '2026-10-05T01:00:00Z';
const p = text => ({type: 'paragraph', attrs: {style: 'body2'}, content: [{type: 'text', text}]});
const ed1 = (...content) => ({v: 'ed1', doc: {type: 'doc', content}});
const mk = (nid, title, extra = {}) => ({id: nid, workspace_id: 'w', kind: 'note', title, raw_text: `${title} 본문`, occurred_at: at, created_at: at, updated_at: at, ai_export_allowed: true, attachments: [], metadata: {}, parent_note_id: null, deleted_at: null, tags: ['가상'], ...extra});
const report = (nid, title, day) => mk(nid, title, {parent_note_id: S, raw_text: '결과', occurred_at: `2026-${day}T01:00:00Z`, created_at: `2026-10-0${nid.slice(-1)}T01:00:00Z`,
  doc: ed1({type: 'record_body', attrs: {rid: nid}, content: [p('결과')]})});

async function fixture(page) {
  const errors = [], patches = [], deletes = [], rpc = [];
  page.on('pageerror', e => errors.push(e.message));
  const db = [
    mk(P, '가상 상위 노트', {raw_text: '머리 글', doc: ed1(p('머리 글')), metadata: {block_edit: true}}),
    mk(A, '첫째 하위 노트', {parent_note_id: P, created_at: '2026-10-05T02:00:00Z'}),
    mk(B, '둘째 하위 노트', {parent_note_id: P, created_at: '2026-10-05T03:00:00Z'}),
    mk(S, '가상 정기 회의', {raw_text: '', doc: null, metadata: {block_edit: true}}),
    report(R1, '1차 회의', '01-10'), report(R2, '3차 회의', '03-10'), report(R3, '2차 회의', '02-10'),
    mk(O, '다른 가상 노트'),
  ];
  const byId = nid => db.find(n => n.id === nid);
  const mark = (nid, stamp) => { for (const n of db) if (n.parent_note_id === nid && !n.deleted_at) { n.deleted_at = stamp; mark(n.id, stamp); } };
  const unmark = (nid, stamp) => { for (const n of db) if (n.parent_note_id === nid && n.deleted_at === stamp) { n.deleted_at = null; unmark(n.id, stamp); } };
  const live = () => db.filter(n => !n.deleted_at);
  let clock = 0;
  await openHome(page, {});
  await page.route(`${SB}/rest/v1/rpc/app_trash_*`, r => {
    const fn = new URL(r.request().url()).pathname.split('/').pop(), body = r.request().postDataJSON() || {};
    rpc.push({fn, kind: body.p_kind, id: body.p_id});
    if (fn === 'app_trash_list') return r.fulfill({json: body.p_kind === 'note' ? db.filter(n => n.deleted_at).map(n => ({kind: 'note', id: n.id, workspace_id: 'w', note_kind: 'note', title: n.title, preview: n.raw_text, deleted_at: n.deleted_at, file_count: 0, link_count: 0})) : []});
    const hit = byId(body.p_id);
    if (!hit?.deleted_at) return r.fulfill({status: 400, json: {code: 'P0002', message: 'TRASH_NOT_FOUND'}});
    if (fn === 'app_trash_restore') { const stamp = hit.deleted_at; hit.deleted_at = null; unmark(hit.id, stamp); return r.fulfill({json: {ok: true, kind: 'note', id: hit.id, restored: 1}}); }
    return r.fulfill({status: 400, json: {}});
  });
  await page.route(`${SB}/rest/v1/app_notes**`, r => {
    const req = r.request(), q = new URL(req.url()).searchParams, nid = q.get('id')?.slice(3);
    if (req.method() === 'GET') {
      if (q.get('kind') && q.get('kind') !== 'eq.note') return r.fulfill({json: []});
      return r.fulfill({json: live().filter(n => !nid || n.id === nid).map(n => structuredClone(n))});
    }
    if (req.method() === 'PATCH') {
      const body = req.postDataJSON(), hit = live().filter(n => n.id === nid);
      patches.push({id: nid, body});
      for (const n of hit) Object.assign(n, body, {updated_at: `2026-10-07T0${++clock}:00:00Z`});
      return r.fulfill({json: hit.map(n => structuredClone(n))});
    }
    if (req.method() === 'DELETE') {
      deletes.push(nid);
      const hit = byId(nid); if (hit && !hit.deleted_at) { const stamp = `2026-10-08T0${++clock}:00:00Z`; hit.deleted_at = stamp; mark(hit.id, stamp); }
      return r.fulfill({json: []});
    }
    return r.fulfill({status: 500, json: {}});
  });
  await page.route(`${SB}/rest/v1/app_record_links?**`, r => new URL(r.request().url()).searchParams.has('note_id') ? r.fulfill({json: []}) : r.fallback());
  await openForget(page); await expect(page.locator('#basketView')).toBeVisible();
  await pickBasketView(page, 'unclassified');
  await chooseBasketKind(page, 'note');
  return {db, patches, deletes, rpc, errors};
}
const read = page => page.locator('[data-note-detail] [data-note-read]');
const readBlocks = page => read(page).locator('.ed-subnote .ed-subnote-name');
const editBlocks = page => noteField(page).locator('.ed-subnote');
// NTB3: 편집 중 줄의 이름은 제목 칸(입력)이거나(고칠 수 있는 줄) 글자(고칠 수 없는 줄)다.
const editNames = page => editBlocks(page).locator('.ed-subnote-name').evaluateAll(els => els.map(e => ('value' in e ? e.value : e.textContent)));
// NTB3: 줄 가운데를 누르면 제목 칸에 커서가 가므로, 블록 자체를 고르는 누르기는 줄의 왼쪽 가장자리(그림 앞 여백)에서 한다.

const lastDoc = (f, nid) => f.patches.filter(x => x.id === nid && x.body.doc).at(-1)?.body.doc.doc.content;
const kinds = list => list.map(n => n.type === 'subnote' ? `sub:${n.attrs.id.slice(-2)}` : n.type === 'paragraph' ? `p:${n.content?.[0]?.text || ''}` : n.type);
const sub = n => `sub:${n.slice(-2)}`;
// 다른 곳에서 바뀐 노트를 다시 읽기: 목록으로 돌아가 노트 목록을 새로 읽는다(열린 노트가 없을 때의 새로 읽기 길).
async function freshList(page) {
  await page.evaluate(() => history.back());
  await expect(page.locator('[data-note-detail]')).toBeHidden();
  const got = page.waitForResponse(r => r.url().includes('/rest/v1/app_notes') && r.url().includes('kind=eq.note') && r.request().method() === 'GET');
  await page.evaluate(() => window.dispatchEvent(new Event('kptu:basket-notes-restored')));
  await got; // 업데이트 목록(kind가 다름) 읽기의 답이 아니라 노트 목록 읽기의 답
}
// 폰 손가락 끌기(note-block-hold.spec.mjs와 같은 합성 꾹 누르기): 0.65초 누른 뒤 toY까지 옮기고 놓는다.
async function holdDrag(page, {x, y}, toY) {
  await page.evaluate(async ([x, y, toY]) => {
    const target = document.elementFromPoint(x, y);
    const ev = (type, cx, cy, el = target) => el.dispatchEvent(new PointerEvent(type, {bubbles: true, cancelable: true, composed: true, pointerId: 9, pointerType: 'touch', isPrimary: true, clientX: cx, clientY: cy, button: 0, buttons: type === 'pointerup' ? 0 : 1}));
    ev('pointerdown', x, y);
    await new Promise(res => setTimeout(res, 650));
    let cy = y;
    for (let i = 1; i <= 6; i++) { cy = y + (toY - y) * i / 6; ev('pointermove', x, cy, document.elementFromPoint(x, cy) || target); await new Promise(res => setTimeout(res, 16)); }
    ev('pointerup', x, cy, document.elementFromPoint(x, cy) || target);
  }, [x, y, toY]);
}

for (const [name, size] of [['폰 412', {width: 412, height: 860}], ['폴드 884', {width: 884, height: 860}], ['PC 1280', {width: 1280, height: 860}]]) test.describe(`하위 노트 블록 (${name})`, () => {
  const touch = size.width < 761;
  test.use({viewport: size, hasTouch: touch, isMobile: touch});
  const press = l => (touch ? l.tap() : l.click());
  // NTB3: 줄 가운데는 제목 칸이라 누르기로는 블록이 골라지지 않는다 — 머리 글 끝에서 오른쪽 화살표로 그 뒤 첫 블록을 고른다(편집기 기본 동작).
  const pickFirstBlock = async page => {
    await noteField(page).focus(); await page.keyboard.press('Control+Home');
    for (let n = 0; n < 6 && !(await noteField(page).locator('.ProseMirror-selectednode').count()); n++) { await page.keyboard.press('End'); await page.keyboard.press('ArrowRight'); }
  };
  const openRow = async (page, nid) => press(page.locator(`[data-note-row="${nid}"]`).first());
  async function edit(page) {
    await noteMenuAction(page, 'data-note-edit', {width: size.width});
    await expect(noteField(page)).toBeVisible();
  }
  const save = page => press(page.locator('[data-note-detail] [data-note-save]'));

  test('NB1 열면 하위 노트가 본문 끝 블록으로(\'하위 노트 n\' 칸 없음, 관련 칸에 다시 안 나옴), 누르면 열림 · 묶음 노트는 회차 최신이 위', async ({page}) => {
    const f = await fixture(page);
    await openRow(page, P);
    await expect(read(page).locator('[data-basket-read-text]')).toContainText('머리 글');
    await expect(readBlocks(page)).toHaveText(['첫째 하위 노트', '둘째 하위 노트']);
    // 블록은 본문 안(글 아래), 옛 '하위 노트 n' 머리 줄 없음.
    await expect(read(page).locator('[data-basket-read-text] .ed-subnote')).toHaveCount(2);
    await expect(read(page).locator('.note-sub-head')).toHaveCount(0);
    await expect(read(page)).not.toContainText('하위 노트 2');
    await expect(page.locator('[data-note-detail] [data-note-related]')).not.toContainText('첫째 하위 노트');
    // 블록 한 줄 높이: 목록 줄처럼 촘촘(글 두 줄 높이 안쪽).
    const h = (await read(page).locator('.ed-subnote').first().boundingBox()).height;
    expect(h).toBeLessThan(44);
    await press(read(page).locator('.ed-subnote', {hasText: '둘째 하위 노트'}));
    await expect(read(page).locator('[data-basket-read-text]')).toContainText('둘째 하위 노트 본문');
    await expect(page.locator('[data-note-detail] [data-note-crumb] .note-crumb-up')).toHaveText(['가상 상위 노트']);
    // 사업 보고 묶음(본문 빈 노트, 하위가 모두 회차 노트): 회차 날짜 최신이 위.
    await page.evaluate(() => history.back()); await page.evaluate(() => history.back());
    await openRow(page, S);
    await expect(readBlocks(page)).toHaveText(['3차 회의', '2차 회의', '1차 회의']);
    await expect(read(page)).not.toContainText('본문이 없는 노트입니다.');
    expect(f.patches).toEqual([]); // 여는 것만으로는 아무것도 쓰지 않는다
    expect(f.errors).toEqual([]);
  });

  test('NB2 손잡이로 끌어 자리를 바꾸고 저장하면 그 자리에 굳고, 이름을 바꾸면 블록 제목이 따라간다', async ({page}) => {
    const f = await fixture(page);
    await openRow(page, P); await expect(readBlocks(page)).toHaveCount(2);
    await edit(page);
    await expect(editBlocks(page)).toHaveCount(2);
    await expect.poll(() => editNames(page)).toEqual(['첫째 하위 노트', '둘째 하위 노트']);
    // 둘째 블록을 맨 위(머리 글 앞)로 끌기 — PC·폴드는 손잡이(⋮⋮), 폰은 꾹 눌러 잡기(P6).
    const second = editBlocks(page).nth(1), top = (await noteField(page).locator('p').first().boundingBox()).y + 2;
    if (touch) {
      const r = await second.boundingBox();
      await holdDrag(page, {x: r.x + 3, y: r.y + r.height / 2}, top); // NTB3: 오른쪽 끝은 [열기] 단추라 왼쪽 가장자리를 꾹 누른다
    } else {
      await second.hover();
      const grip = page.locator('[data-note-body-field] .ed-grip');
      await expect(grip).toBeVisible();
      const g = await grip.boundingBox();
      await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2); await page.mouse.down();
      await page.mouse.move(g.x + g.width / 2, g.y - 8, {steps: 3});
      await page.mouse.move(g.x + g.width / 2, top, {steps: 8}); await page.mouse.up();
    }
    await expect.poll(async () => (await editNames(page))[0]).toBe('둘째 하위 노트');
    await save(page);
    await expect(readBlocks(page)).toHaveText(['둘째 하위 노트', '첫째 하위 노트']);
    expect(kinds(lastDoc(f, P)).filter(k => k !== 'p:')).toEqual([sub(B), 'p:머리 글', sub(A)]);
    expect(f.deletes).toEqual([]); // 자리만 바뀐 것은 휴지통이 아니다
    // 다른 곳에서 이름이 바뀐 뒤 다시 열면 블록 제목이 따라간다(블록은 id만 든다).
    f.db.find(n => n.id === A).title = '이름 바꾼 하위 노트';
    await freshList(page); await openRow(page, P);
    await expect(readBlocks(page)).toHaveText(['둘째 하위 노트', '이름 바꾼 하위 노트']);
    expect(f.errors).toEqual([]);
  });

  // STAB131: 목록을 새로 읽는 동안 노트를 열면 그 읽기가 통째로 버려져, 연 노트의 블록도 뒤로 간 목록도 옛 이름으로 남았다(merge 줄 실행 50557046695).
  test('NB2 목록을 새로 읽는 중에 노트를 열어도 읽은 새 이름이 열린 노트와 목록에 들어온다', async ({page}) => {
    const f = await fixture(page);
    await openRow(page, P); await expect(readBlocks(page)).toHaveCount(2);
    f.db.find(n => n.id === A).title = '이름 바꾼 하위 노트';
    await page.evaluate(() => history.back()); await expect(page.locator('[data-note-detail]')).toBeHidden();
    let open, asked = 0; const gate = new Promise(done => { open = done; });
    await page.route(`${SB}/rest/v1/app_notes**`, async r => { if (r.request().method() === 'GET') { asked++; await gate; } return r.fallback(); });
    await page.evaluate(() => window.dispatchEvent(new Event('kptu:basket-notes-restored')));
    await expect.poll(() => asked).toBeGreaterThan(0);
    await openRow(page, P); await expect(readBlocks(page)).toHaveText(['첫째 하위 노트', '둘째 하위 노트']); // 아직 읽는 중
    open();
    await expect(readBlocks(page)).toHaveText(['이름 바꾼 하위 노트', '둘째 하위 노트']);
    expect(f.patches).toEqual([]); expect(f.errors).toEqual([]);
  });

  test('NB3 블록을 지우고 저장하면 그 하위 노트가 휴지통 + 되돌리기, 2개는 한 번 묻고, 회차 블록은 지워지지 않는다', async ({page}) => {
    const f = await fixture(page);
    await openRow(page, P); await expect(readBlocks(page)).toHaveCount(2);
    await edit(page);
    await pickFirstBlock(page);
    await page.keyboard.press('Delete');
    await expect(editBlocks(page)).toHaveCount(1);
    await save(page);
    const notice = page.locator('[data-undo-notice]');
    await expect(notice).toContainText('하위 노트 1개를 휴지통으로 옮겼어요.');
    expect(f.deletes).toEqual([A]);
    await expect(readBlocks(page)).toHaveText(['둘째 하위 노트']);
    await press(notice.getByRole('button', {name: '되돌리기'}));
    await expect(notice).toContainText('되돌렸습니다.');
    expect(f.rpc.filter(r => r.fn === 'app_trash_restore').map(r => r.id)).toEqual([A]);
    expect(f.db.find(n => n.id === A).deleted_at).toBeNull();
    // 되살린 하위 노트는 (블록이 없으니) 본문 끝에 다시 보인다.
    await expect(readBlocks(page)).toHaveText(['둘째 하위 노트', '첫째 하위 노트']);
    // 둘 다 지우면 저장 전에 한 번 묻고, [취소]하면 아무것도 지우지 않는다.
    await edit(page);
    for (let i = 0; i < 2; i++) { await pickFirstBlock(page); await page.keyboard.press('Delete'); await expect(editBlocks(page)).toHaveCount(1 - i); }
    await expect(editBlocks(page)).toHaveCount(0);
    await save(page);
    expect(await answerAsk(page, false)).toContain('삭제한 하위 노트 2개도 휴지통으로 옮길까요?');
    expect(f.deletes).toEqual([A]);
    await save(page);
    expect(await answerAsk(page, true)).toContain('삭제한 하위 노트 2개도');
    await expect(notice).toContainText('하위 노트 2개를 휴지통으로 옮겼어요.');
    expect(f.deletes.slice(1).sort()).toEqual([A, B].sort());
    // 회차 노트 블록(서버가 만든 기록)은 지우기를 막는다.
    await page.evaluate(() => history.back()); await expect(page.locator('[data-note-detail]')).toBeHidden();
    await openRow(page, S); await expect(readBlocks(page)).toHaveCount(3);
    await edit(page);
    await press(editBlocks(page).first());
    await page.keyboard.press('Delete');
    await expect(editBlocks(page)).toHaveCount(3);
    await expect(page.locator('[data-note-detail]')).toContainText('서버가 만든 기록 블록은 삭제할 수 없어요.');
    expect(f.errors).toEqual([]);
  });
});
