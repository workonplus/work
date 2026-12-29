// MENU125b(2026-12-17 03:27 사용자 결정, 안 A): 노트 화면 보기를 고르는 시험 도우미.
// - 폴더·목록·태그 = 노트 화면 머리 전환 [폴더|목록|태그] (.nv-switch 노트 묶음).
// - 보드·달력 = [노트] 안 6칸의 한 칸 — 폰 412·폴드는 아래 막대, PC는 왼쪽 메뉴 [노트] 아래 줄(보이는 쪽 하나만 잡는다).
// - 밑줄·메모 = 한 칸 [밑줄·메모] 안 [밑줄|메모] 전환. 칸을 먼저 열어야 그 전환이 보인다.
const CELL = {board: 'board', calendar: 'calendar', highlight: 'marks', comment: 'marks'};

/** 6칸 중 한 칸 단추(보이는 것 하나): 폰은 아래 막대, PC는 왼쪽 메뉴 줄. */
export const noteCell = (page, id) => page.locator(`[data-read-bar-item="${id}"]:visible`);

/** 보기 이름 → 누를 단추. 밑줄·메모는 칸이 열려 있어야 보인다(noteViewOpen이 먼저 연다). */
export const noteViewBtn = (page, name) => (name === 'board' || name === 'calendar'
  ? noteCell(page, name)
  : page.locator(`.nv-switch [data-note-view="${name}"]`));

/** 보기를 연다: 칸(보드·달력·밑줄·메모)을 먼저 누르고, 밑줄·메모 안 [메모]는 전환을 더 누른다. 이미 그 보기면 아무것도 안 한다. */
export async function noteViewOpen(page, name) {
  const cell = CELL[name];
  if (cell) {
    const shown = await page.locator(`.nv-switch[data-nv-group="marks"]:visible`).count();
    if (cell !== 'marks' || !shown) await noteCell(page, cell).click();
    if (cell === 'marks' && name === 'comment') await page.locator('.nv-switch [data-note-view="comment"]').click();
    if (cell === 'marks' && name === 'highlight') await page.locator('.nv-switch [data-note-view="highlight"]').click();
    return;
  }
  if (!(await page.locator('.nv-switch[data-nv-group="note"]:visible').count())) { // 다른 칸(보드·달력·밑줄·댓글)에 있으면 [노트] 칸부터. 펼친 폴드 좁은 메뉴는 칸 머리가 그 줄이다(CC149-K).
    const cell = noteCell(page, 'note');
    await ((await cell.count()) ? cell : page.locator('#appView > .app-nav .nav-btn[data-menu-id="note"]')).click();
  }
  await page.locator(`.nv-switch [data-note-view="${name}"]`).click();
}

/** 밑줄·메모 칸을 열고 그 안 전환 단추(밑줄 또는 메모)를 돌려 준다 — 눌러 보는 줄은 시험이 정한다. */
export async function marksTab(page, kind = 'highlight') {
  if (!(await page.locator('.nv-switch[data-nv-group="marks"]:visible').count())) await noteCell(page, 'marks').click();
  return page.locator(`.nv-switch [data-note-view="${kind}"]`);
}

// 노트 안 6칸의 보이는 이름(폰 아래 막대 = PC 왼쪽 [노트] 아래 줄). 읽을 거리 기능이 없는 사람은 그 칸만 빠진다.
export const NOTE_CELLS = ['노트', '보드', '달력', '밑줄·댓글', '읽을 거리', '저장한 글'];
export const NOTE_CELLS_NO_FEED = NOTE_CELLS.filter(x => x !== '읽을 거리');

/** 밑줄·메모 모아 보기는 노트 화면 한 곳이다(옛 저장한 글 [밑줄]·[메모] 보기 없음). 밑줄 줄들이 든 상자·메모 줄들이 든 상자. */
export const MARKS_BOX = '#basketView [data-nnm]';
export const MEMOS_BOX = '#basketView #noteRows';
