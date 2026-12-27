// DIARY-대표사진 저장(첫 화면에 딸려 오지 않게 diary-data.js와 따로 둔다).
import {base, checkDay, coverPick, createDiary, markGuard, FIELDS, HOLD_TEXT} from './diary-data.js';

const encode = encodeURIComponent;
// metadata.cover_photo = 'od:<원드라이브 id>' | 'file:<drive_file_id>'.
export const coverValue = item => (!item?.key ? '' : item.source === 'onedrive' ? 'od:' + item.key : item.source === 'upload' ? 'file:' + item.key : ''); // 폰에만 있는 사진은 다른 기기에서 안 보여 정하지 못한다
// DIARY-대표사진: value = 'od:…'·'file:…', ''이면 뺀다. 📌·★처럼 고침으로 세지 않아 updated_at은 그대로다. 다시 읽은 그대로일 때만 쓴다(그사이 바뀌었으면 한 번 더 읽어 다시).
// 그날 기록이 없으면 그 값을 든 기록을 만든다(글 자리는 HOLD_TEXT). 뺄 때 대표 사진만 든 기록이면 지우고 null을 돌려준다.
export async function setDiaryCover(row, day, value, rt = window.KPTURuntime) {
  if (value && !coverPick({metadata:{cover_photo:value}})) throw new Error('대표 사진을 확인해 주세요.');
  for (let turn = 0; ; turn++) {
    const where = row?.id ? `id=eq.${encode(row.id)}` : `journal_day=eq.${checkDay(day)}`;
    const found = await rt.api(`${base(rt)}&${where}&select=${FIELDS}&limit=1`, {singleFlight:false});
    const fresh = Array.isArray(found) ? found[0] : null;
    if (!fresh) {
      if (row?.id) throw new Error('하루 기록을 찾지 못했어요.');
      if (!value) return null;
      try { return await createDiary({day, metadata:{cover_photo:value}}, rt); }
      catch (error) { if (error?.code !== 'diary_exists' || turn) throw error; continue; }
    }
    const old = fresh.metadata && typeof fresh.metadata === 'object' && !Array.isArray(fresh.metadata) ? fresh.metadata : {};
    const metadata = {...old}; if (value) metadata.cover_photo = value; else delete metadata.cover_photo;
    const guard = `${base(rt)}&id=eq.${encode(fresh.id)}&updated_at=eq.${encode(fresh.updated_at)}${markGuard('pinned_at', old.pinned_at)}${markGuard('starred_at', old.starred_at)}${markGuard('cover_photo', old.cover_photo)}`;
    const only = !value && !!old.cover_photo && !Object.keys(metadata).length && fresh.raw_text === HOLD_TEXT && !fresh.doc && !fresh.attachments?.length;
    const saved = only ? await rt.api(`${guard}&attachments=eq.%5B%5D`, {method:'DELETE', prefer:'return=representation'})
      : await rt.api(`${guard}&select=${FIELDS}`, {method:'PATCH', prefer:'return=representation', body:{metadata}});
    if (Array.isArray(saved) && saved.length === 1) return only ? null : saved[0];
    if (turn) throw Object.assign(new Error('하루 기록이 그사이 바뀌었어요. 다시 눌러 주세요.'), {code:'note_changed'});
  }
}
