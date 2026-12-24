import { test, expect } from '@playwright/test';
import { openHome } from './helpers/home-entry.mjs';
import { chooseBasketKind } from './helpers/basket-kind.mjs';
import { routeMemos } from './helpers/memo-server.mjs';
import { marksTab } from './helpers/note-view.mjs';
import { answerAsk } from './helpers/small-notice.mjs';

// MML1(요청 #3961, 2026-12-09 사용자 "밑줄은 화면이 예쁜데 메모는 칙칙. 메모를 밑줄처럼."):
// - 노트 › [메모] 보기 줄 = [밑줄] 보기 줄과 같은 공용 줄 부품(.nh-row · .nh-open · .nh-q 색 막대 · .nh-meta · ⋯), 같은 흰 카드(.nnm-card).
// - 형광 줄에 단 메모는 그 형광 색 막대, 글 전체에 단 메모는 기본 톤다운 막대(.memo-plain). 메모 글이 주인공(여러 줄), 인용은 작은 회색 한 줄,
//   맨 아래 '종류 · 날짜 · 글 제목'. 칩 개수는 그대로.
// - ⋯ 메뉴 = [원문에서 보기] [메모 수정] [복사] [삭제](MN 규칙). 수정은 같은 자리 여러 줄 입력창, 삭제는 바로 + 되돌리기.
// 폰 412·PC 1280. 이름·글은 지어낸 것.
test.use({ hasTouch: true });
const SB = 'https://xmlkxfjeagycwttklxjw.supabase.co';
const N1 = 'e7000000-0000-4000-8000-000000000001', N2 = 'e7000000-0000-4000-8000-000000000002';
const H1 = 'e8000000-0000-4000-8000-000000000001';
const M = n => `e9000000-0000-4000-8000-00000000000${n}`;
const LONG = '첫째 줄 가상 생각\n둘째 줄 가상 생각\n셋째 줄 가상 생각';
const memo = (n, id, body, at, extra = {}) => ({ id: M(n), workspace_id: 'w', target_type: 'note', target_id: id, target_title: null, body, quote: null, kind: null, created_at: at, updated_at: at, ...extra });

async function fixture(page, width) {
  await page.setViewportSize({ width, height: 900 });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await openHome(page);
  const row = (id, title, raw_text, at) => ({ id, workspace_id: 'w', kind: 'note', title, raw_text, occurred_at: at, created_at: at, updated_at: at, archived_at: null, ai_export_allowed: true, attachments: [], metadata: {} });
  const notes = [row(N1, '가상 강의 노트', '첫 문단은 가상 이야기다.\n\n둘째 문단에 가상 형광 문장이 있다.', '2026-10-16T01:00:00Z'), row(N2, '가상 회의 노트', '안건은 가상 예산이다.', '2026-10-12T01:00:00Z')];
  const hl = [{ id: H1, source_type: 'note', source_id: N1, quote: '가상 형광 문장', quote_prefix: '둘째 문단에 ', quote_suffix: '이 있다', memo: null, mark_kind: 'highlight', mark_color: 'green',
    source_title: '가상 강의 노트', source_media: '노트', source_date: '2026-10-16T01:00:00Z', source_url: null, created_at: '2026-10-20T01:00:00Z', updated_at: '2026-10-20T01:00:00Z' }];
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_notes', r => {
    const q = new URL(r.request().url()).searchParams;
    const pick = x => (!q.get('kind') || 'eq.' + x.kind === q.get('kind')) && (!q.get('id') || 'eq.' + x.id === q.get('id'));
    return r.request().method() === 'GET' ? r.fulfill({ json: notes.filter(pick).slice(Number(q.get('offset') || 0)) }) : r.fulfill({ status: 500, json: {} });
  });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_note_folders', r => r.fulfill({ json: [] }));
  await page.route(SB + '/rest/v1/app_record_links?**', r => { const q = new URL(r.request().url()).searchParams; return q.has('note_id') ? r.fulfill({ json: [] }) : r.fallback(); });
  await page.route(u => u.origin === SB && u.pathname === '/rest/v1/app_news_highlights', r => r.request().method() === 'GET' ? r.fulfill({ json: structuredClone(hl) }) : r.fulfill({ status: 500, json: {} }));
  const memos = await routeMemos(page, { memos: [
    memo(1, N1, LONG, '2026-10-21T01:00:00Z', { quote: '가상 형광 문장', target_title: '가상 강의 노트' }),
    memo(2, N2, '노트 전체에 단 가상 메모', '2026-10-20T01:00:00Z', { target_title: '가상 회의 노트' }),
  ] });
  await page.evaluate(() => window.KPTURouter.go('basket'));
  await chooseBasketKind(page, 'note');
  await expect(page.locator('[data-nx-count]')).toHaveText('노트 · 2');
  return { errors, memos };
}
const press = async (page, l, width) => { await expect(l).toBeVisible(); if (width < 761) await l.tap(); else await l.click(); };
const tab = (page, v) => page.locator(`.nv-switch [data-note-view="${v}"]`);
const line = (page, text) => page.locator('#noteRows [data-memo-line]').filter({ hasText: text });

// 줄 하나의 모양: 공용 부품 클래스·색 막대 색·글 줄 수·메타 줄 순서.
async function shape(l) {
  return l.evaluate(r => {
    const q = r.querySelector('.nh-q'), cs = q && getComputedStyle(q), meta = r.querySelector('.nh-meta.memo-line-meta');
    const lh = cs ? parseFloat(cs.lineHeight) : 0;
    return {
      parts: ['nh-row', 'nh-open', 'nh-q', 'nh-meta', 'nh-more'].map(c => (r.classList.contains(c) ? 1 : 0) + r.querySelectorAll('.' + c).length > 0),
      card: !!r.closest('.nnm-card'),
      bar: cs ? { w: parseFloat(cs.borderLeftWidth), color: cs.borderLeftColor } : null,
      lines: q && lh ? Math.round(q.getBoundingClientRect().height / lh) : 0,
      textBeforeMeta: !!(q && meta && q.getBoundingClientRect().bottom <= meta.getBoundingClientRect().top + 1),
      meta: meta ? [...meta.children].map(c => c.className) : [],
    };
  });
}
const cssColor = (page, expr) => page.evaluate(expr => { const d = document.createElement('i'); d.style.color = expr; document.getElementById('basketView').append(d); const c = getComputedStyle(d).color; d.remove(); return c; }, expr);

for (const width of [412, 1280]) {
  test(`[메모] 줄 = [밑줄] 줄과 같은 공용 줄 부품·색 막대·여러 줄, 칩 개수 그대로, ⋯ 메뉴로 수정·삭제 (${width})`, async ({ page }) => {
    const { errors, memos } = await fixture(page, width);
    // 밑줄 보기 줄의 모양(기준).
    await press(page, await marksTab(page, 'highlight'), width);
    const hlRow = page.locator('#basketView [data-nnm] .nh-row').first();
    await expect(hlRow).toBeVisible();
    const hl = await shape(hlRow);

    await press(page, await marksTab(page, 'comment'), width);
    await expect(page.locator('[data-memo-group]')).toHaveText(['전체 2', '노트 2']);
    const pen = line(page, '첫째 줄 가상 생각'), plain = line(page, '노트 전체에 단 가상 메모');
    await expect(pen).toBeVisible();
    const a = await shape(pen), b = await shape(plain);
    // 같은 공용 줄 부품 클래스·같은 흰 카드.
    expect(a.parts, '메모 줄 = 밑줄 줄 부품(.nh-row·.nh-open·.nh-q·.nh-meta·⋯)').toEqual([true, true, true, true, true]);
    expect(b.parts).toEqual([true, true, true, true, true]);
    expect(hl.card).toBe(true);
    expect(a.card, '[밑줄] 보기와 같은 흰 카드 안').toBe(true);
    // 색 막대: 형광 줄에 단 메모 = 그 형광 색(밑줄 줄의 막대와 같은 색), 글 전체 메모 = 기본 톤다운 색.
    await expect(pen).toHaveClass(/hl-c-green/);
    expect(a.bar.w).toBeGreaterThan(0);
    expect(a.bar.color, '밑줄 줄 막대와 같은 형광 색').toBe(hl.bar.color);
    await expect(plain).toHaveClass(/memo-plain/);
    expect(b.bar.w).toBeGreaterThan(0);
    expect(b.bar.color).toBe(await cssColor(page, 'var(--kptu-muted)'));
    // 메모 글이 주인공: 여러 줄 그대로(줄바꿈 3줄), 그 아래 인용 한 줄, 맨 아래 '종류 · 날짜 · 제목'.
    expect(a.lines, '메모 글 여러 줄').toBeGreaterThanOrEqual(3);
    expect(a.textBeforeMeta).toBe(true);
    await expect(pen.locator('.memo-line-quote q')).toHaveText('가상 형광 문장');
    expect((await pen.locator('.memo-line-quote').evaluate(e => { const cs = getComputedStyle(e); return [cs.whiteSpace, cs.textOverflow]; }))).toEqual(['nowrap', 'ellipsis']);
    await expect(plain.locator('.memo-line-quote')).toHaveCount(0);
    await expect(pen.locator('.memo-line-meta .memo-src')).toHaveText('노트');
    await expect(pen.locator('.memo-line-meta .memo-title')).toContainText('가상 강의 노트');
    expect(a.meta.length).toBe(3); // 종류 · 날짜 · 제목

    // PC 우클릭 = 같은 줄 메뉴(공용 row-menu.js). 브라우저 기본 메뉴 대신 앱 메뉴 하나.
    if (width >= 761) {
      await pen.locator('.memo-line-meta').click({ button: 'right' });
      await expect(page.locator('#rowMenu [data-row-item]')).toHaveText(['원문에서 보기', '메모 수정', '복사', '연결하기', '삭제']);
      await page.keyboard.press('Escape');
      await expect(page.locator('#rowMenu')).toBeHidden();
    }
    // ⋯ 메뉴: [원문에서 보기] [메모 수정] [복사] [삭제].
    await press(page, plain.locator('[data-memo-more]'), width);
    const items = page.locator('#rowMenu [data-row-item]');
    await expect(items).toHaveText(['원문에서 보기', '메모 수정', '복사', '연결하기', '삭제']);
    await press(page, items.filter({ hasText: '메모 수정' }), width);
    const field = page.locator('.kptu-ask-input textarea.kptu-ask-field');
    await expect(field).toHaveValue('노트 전체에 단 가상 메모');
    // 여러 줄 칸: 엔터는 줄바꿈(창이 닫히지 않음), [저장]으로 저장.
    await field.fill('고친 가상 메모');
    await field.press('Enter');
    await expect(field).toBeVisible();
    await field.pressSequentially('둘째 줄');
    await press(page, page.locator('.kptu-ask-input .kptu-ask-actions .primary'), width);
    await expect(line(page, '고친 가상 메모')).toBeVisible();
    expect(memos.patches.map(p => [p.id, p.body.body])).toEqual([[M(2), '고친 가상 메모\n둘째 줄']]);
    // 삭제: 바로 지우고 칩 개수도 함께.
    await press(page, line(page, '고친 가상 메모').locator('[data-memo-more]'), width);
    await press(page, items.filter({ hasText: '삭제' }), width);
    await expect(line(page, '고친 가상 메모')).toHaveCount(0);
    expect(memos.deletes).toEqual([M(2)]);
    await expect(page.locator('[data-memo-group]')).toHaveText(['전체 1', '노트 1']);
    // 줄 누르기는 지금 길 그대로(원문 노트가 열림 — 그 안 어느 자리로 가는지는 HLJ1 memo-jump.spec이 본다).
    await press(page, pen.locator('[data-memo-open]'), width);
    await expect(page.locator('[data-note-detail]')).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// 앱 점검 03: 메모를 고치는 사이 다른 기기에서 그 메모가 바뀌었으면 묻고, 아니오면 쓴 글이 든 입력창이 다시 열린다.
test('[메모 수정] 사이 다른 곳에서 바뀐 메모: 묻고, 아니오면 쓴 글이 입력창에 남고, [내 글로 저장]이면 저장 (1280)', async ({ page }) => {
  const { errors, memos } = await fixture(page, 1280);
  await press(page, await marksTab(page, 'comment'), 1280);
  const field = page.locator('textarea.kptu-ask-field'), save = page.locator('.kptu-ask-input .primary');
  await line(page, '노트 전체에 단').locator('[data-memo-more]').click(); await page.locator('#rowMenu [data-row-item]').filter({ hasText: '메모 수정' }).click();
  await field.fill('내 메모'); const row = memos.memos.find(m => m.id === M(2)); Object.assign(row, { body: '다른 기기 메모', updated_at: '2026-10-25T01:00:00Z' }); await save.click();
  // 아니오면 물음이 닫히고 쓴 글이 든 입력창이 다시 열린다.
  const ask = page.locator('.kptu-ask', { hasText: '내 글로 저장할까요?' }); await expect(ask).toBeVisible(); await ask.locator('.secondary').click(); await expect(ask).toHaveCount(0);
  await expect(field).toHaveValue('내 메모'); expect(row.body).toBe('다른 기기 메모'); expect(memos.patches).toEqual([]);
  await save.click(); await answerAsk(page, true);
  await expect(line(page, '내 메모')).toBeVisible(); expect(row.body).toBe('내 메모'); expect(memos.patches).toHaveLength(1); expect(errors).toEqual([]);
});
