// DB 함수 app_cloud_list_page·app_cloud_names_in(20261223200000) 흉내. 진짜 함수와 같은 답 모양·같은 차례 규칙인지는 tests/auth-handoff/cloud-list-page-db.test.mjs가 진짜 PostgreSQL로 본다.
import { createHash } from 'node:crypto';
import { sortRows, kindOf, isLockedItem } from '../../../app/files-model.mjs';
const md5 = s => createHash('md5').update(s).digest('hex');
const grp = r => (r.is_folder ? 0 : isLockedItem(r) ? 3 : kindOf(r) === 'image' ? 2 : 1);
const markOf = r => md5(JSON.stringify([r.item_id, r.name, r.is_folder, r.mime, r.size_bytes, r.modified_at, r.hash, !!r.starred, r.library_doc_id ?? null])).slice(0, 10);
const inside = (items, b) => items.filter(i => !i.trashed && i.source === b.p_source && (i.parent_id ?? null) === (b.p_parent_id ?? null));
export function fakePage(items, b) {
  if (b.p_limit < 1 || (b.p_known === null && b.p_limit > 5000) || (b.p_known !== null && b.p_offset !== 0)) throw new Error('CLOUD_PAGE_BAD_WINDOW');
  const all = inside(items, b), marks = new Map(all.map(r => [r, markOf(r)]));
  const n = { folders: 0, files: 0, images: 0, locked: 0 };
  for (const r of all) { const g = grp(r); if (g === 0) n.folders++; else if (g === 3) n.locked++; else { n.files++; if (g === 2) n.images++; } }
  const stamp = all.length + '.' + md5([...marks.values()].sort().join()).slice(0, 16), out = { stamp, n };
  if (b.p_known !== null && stamp === b.p_stamp) return { ...out, same: true };
  if (b.p_known === null && b.p_offset > 0 && stamp !== b.p_stamp) return { ...out, changed: true };
  const order = sortRows(all, b.p_sort, b.p_desc ? 'desc' : 'asc').map((r, i) => [grp(r), i, r]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
  const lim = b.p_offset === 0 ? Math.max(b.p_limit, Math.min(n.folders, 2000)) : b.p_limit;
  const win = order.slice(b.p_offset, b.p_offset + lim), known = b.p_known === null ? null : new Set(b.p_known.split(',').filter(Boolean));
  const rows = win.map((r, at) => ({ item_id: r.item_id, name: r.name, ...(r.is_folder ? { is_folder: true } : {}), ...(r.mime ? { mime: r.mime } : {}),
    ...(r.size_bytes === null || r.size_bytes === undefined ? {} : { size_bytes: r.size_bytes }), ...(r.modified_at ? { modified_at: r.modified_at } : {}), ...(r.hash ? { hash: r.hash } : {}),
    ...(r.starred ? { starred: true } : {}), ...(r.library_doc_id ? { library_doc_id: r.library_doc_id } : {}), h: marks.get(r), ...(known ? { at } : {}) }));
  if (!known) return { ...out, size: win.length, rows };
  const have = new Set(rows.map(r => r.h));
  return { ...out, size: win.length, rows: rows.filter(r => !known.has(r.h)), gone: [...known].filter(h => !have.has(h)) };
}
const base = s => s.toLowerCase().replace(/ \([0-9]{1,4}\)(\.[^.]*)?$/, '$1');
export const fakeNames = (items, b) => { const ask = new Set(b.p_names.map(base)); return [...new Set(inside(items, b).map(r => r.name).filter(x => ask.has(base(x))))].sort(); };
