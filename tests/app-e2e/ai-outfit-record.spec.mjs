import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { wardrobeServer, closet, note, U, artPng } from './helpers/wardrobe-server.mjs';
import { reload } from './helpers/wardrobe-lay.mjs';
// AI 연결로 올린 입은 옷 사진(설계 docs/design/mcp-claude-write.md 19절) = 앱 [+ 입은 옷]으로 올린 것.
// ① 손으로 올리면 서버에 남는 노트가 HAND와 같다. ② 같은 화면에 손으로 올린 것과 AI가 올린 것을 그리면 모양이 같고, AI 것도 앱에서 옷을 고르고 날짜를 바꾸고 지운다.
// 저장 함수(app_mcp_life_commit)가 정말 HAND 모양으로 넣는지는 tests/auth-handoff/mcp-outfit-add-db.test.mjs가 지킨다. 가짜 서버·가짜 옷·지어낸 그림만. 시계 2026-10-06 10:00 KST.
const TODAY = '2026-10-06', YESTERDAY = '2026-10-05', KNIT = U(101), PANTS = U(102);
const PHOTO = artPng([[0, 0, 60, 90, [225, 222, 214]], [22, 6, 16, 14, [222, 190, 165]], [14, 20, 32, 28, [140, 140, 146]], [18, 48, 24, 32, [45, 60, 92]]], 60, 90);
const HAND = day => ({ kind: 'note', title: `10월 ${+day.slice(8)}일 입은 옷`, raw_text: '', metadata: { folder_id: U(4), folder: '코디', wardrobe: { shot: true, worn: [day], outfit: [] } } });
const file = id => ({ drive_file_id: id, file_name: '입은옷_1.jpg', mime_type: 'image/jpeg', size_bytes: 70 });
const record = (n, day, files = ['up1']) => note(U(n), HAND(day).title, U(4), { ...HAND(day), created_at: '2026-10-06T00:30:00Z', attachments: files.map(file) });
const clothes = () => [note(KNIT, '가상 회색 니트', U(2)), note(PANTS, '가상 바지', U(3))];
const view = page => page.locator('#wardrobeView'), sheet = page => page.locator('#lifeWornSheet'), day = (page, d) => view(page).locator(`[data-lc-day="${d}"]`), pic = (page, d) => day(page, d).locator('[data-lc-day-shot] .lw-photo img:not(.img-slot-preview)');
const shots = s => s.notes.filter(n => n.metadata?.wardrobe?.shot);
async function open(page, notes = []) {
  const errors = []; page.on('pageerror', e => errors.push(e.message)); const srv = wardrobeServer(page, { folders: closet(), notes: [...clothes(), ...notes] }); srv.s.photo = PHOTO; srv.s.wear = () => [];
  await openHome(page, { menuLayout: null, query: '?view=wardrobe', beforeLoad: srv.install }); await expect(day(page, TODAY)).toBeAttached(); return { s: srv.s, errors };
}
// 날짜·오늘 표시·번호·그림 주소만 가리고 보이는 것 그대로.
const look = async (page, d) => { await expect(pic(page, d)).toHaveCount(1); return day(page, d).evaluate(el => { const c = el.cloneNode(true); c.querySelectorAll('.ds-today-num').forEach(x => x.classList.remove('ds-today-num')); return c.innerHTML.replace(/blob:[^"]+/g, 'blob').replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, 'id').replace(/\d+월 \d+일|10\.\d+ \(.\)|오늘/g, '날').replace(/>\d{1,2}</g, '>n<'); }); };

for (const [width, height] of [[412, 915], [1280, 900]]) test.describe(`${width}`, () => {
  test.beforeEach(({ page }) => page.setViewportSize({ width, height }));

  test('① 손으로 올리면 서버에 남는 노트', async ({ page }) => {
    const { s, errors } = await open(page); await view(page).locator('[data-lc-new]').click(); await sheet(page).locator('[data-lc-file="file"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PHOTO });
    await expect.poll(() => shots(s)[0]?.attachments.length).toBe(1); const [made] = shots(s), want = HAND(TODAY);
    expect({ kind: made.kind, title: made.title, raw_text: made.raw_text, metadata: made.metadata }).toEqual(want); expect(errors).toEqual([]);
  });

  test('② AI로 올린 것: 달력에 같은 모양, 열어도 AI가 읽지 않음, 옷 고르기·날짜 바꾸기·지우기', async ({ page }) => {
    const { s, errors } = await open(page, [record(301, TODAY, ['up1', 'up2']), record(302, YESTERDAY)]); await expect(pic(page, TODAY)).toHaveCount(1); await expect(view(page).locator('[data-lw-card]')).toHaveCount(0); // '내 코디'에는 섞이지 않는다
    await day(page, TODAY).click(); await expect(sheet(page).locator('[data-lc-photos] img:not(.img-slot-preview)')).toHaveCount(2); await expect(sheet(page).locator('[data-lc-say]')).toContainText('아직 옷을 선택하지 않았어요'); expect((s.wearCalls || []).length).toBe(0);
    expect(await sheet(page).evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    await sheet(page).locator(`[data-lo-slot="bottom"] [data-lo-pick="${PANTS}"]`).click(); await sheet(page).locator('[data-lc-save]').click(); await expect(sheet(page)).toHaveCount(0);
    const mine = () => s.notes.find(n => n.id === U(301)), pants = () => s.notes.find(n => n.id === PANTS).metadata.wardrobe || {};
    await expect.poll(() => mine().metadata.wardrobe.outfit.map(r => r.note_id)).toEqual([PANTS]); await expect.poll(() => pants().worn).toEqual([TODAY]); expect(mine().attachments).toEqual([file('up1'), file('up2')]);
    // 어제 것은 날짜를 바꾸고 지운다.
    await day(page, YESTERDAY).click(); await sheet(page).locator('[data-lc-date]').fill('2026-10-04'); await expect(pic(page, '2026-10-04')).toHaveCount(1); await expect(pic(page, YESTERDAY)).toHaveCount(0);
    const other = () => [...s.notes, ...s.trash].find(n => n.id === U(302)); await sheet(page).locator('[data-lc-delete]').click(); await expect.poll(() => s.trash.map(n => n.id)).toEqual([U(302)]); await expect(pic(page, '2026-10-04')).toHaveCount(0); expect([other().title, other().metadata.wardrobe.worn]).toEqual(['10월 4일 입은 옷', ['2026-10-04']]);
    await reload(page); await expect(pic(page, TODAY)).toHaveCount(1); await expect(pic(page, YESTERDAY)).toHaveCount(0); expect(errors).toEqual([]);
  });

  test('③ 손으로 올린 것과 AI가 올린 것은 달력 칸이 같다', async ({ page }) => {
    const { s, errors } = await open(page, [record(302, YESTERDAY)]); await view(page).locator('[data-lc-new]').click(); await sheet(page).locator('[data-lc-file="file"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PHOTO });
    await expect.poll(() => shots(s).filter(n => n.attachments.length === 1).length).toBe(2); await reload(page);
    await expect.poll(async () => await look(page, TODAY) === await look(page, YESTERDAY)).toBe(true); expect(errors).toEqual([]);
  });
});
