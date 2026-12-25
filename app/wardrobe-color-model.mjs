// 옷장의 '색' 목록(요청 5215번, 설계 docs/design/wardrobe-looks.md 4절) — 화면·네트워크 없는 계산 한 곳.
// 목록 = 옷장 폴더 '색' 칸(고르기)의 항목. 옷에는 항목 id가 적히므로 이름을 고치면 그 색인 옷이 모두 새 이름으로 보인다.
import {NAME_MAX, OPTION_LIMIT, addOption, cleanName, effectiveProps, newOptionId, removeOption, renameOption} from './note-props-model.mjs';
import {propNamed} from './note-wardrobe-model.mjs';

export const COLOR = '색', COLOR_MAX = NAME_MAX;
const plain = (message, code) => Object.assign(new Error(message), {code, plain: true});
export const cleanColor = raw => [...cleanName(raw)].slice(0, COLOR_MAX).join('').trim();
const key = name => cleanName(name).replace(/\s/g, '').toLowerCase();
export const colorProp = (folderId, folders) => propNamed(effectiveProps(folderId, folders), COLOR, 'select');
// 쓴 글과 같은 색(띄어쓰기·큰 글자 무시).
export const colorNamed = (prop, name) => { const k = key(name); return (k && (prop?.options || []).find(o => key(o.name) === k)) || null; };
export const colorUsers = (prop, optionId, notes) => (notes || []).filter(n => n?.props?.[prop.id] === optionId).map(n => n.id);

// 칸 세트 하나 고치기. change = {add: [이름들]} | {rename: {id, name}} | {remove: id} | {put: {option, at}}(지운 색 되돌리기). 바뀐 것이 없으면 같은 배열.
export function changeColors(def, prop, change) {
  const now = d => d.find(p => p.id === prop.id);
  if (change.add) return change.add.map(cleanColor).filter(Boolean).reduce((d, name) => {
    if (colorNamed(now(d), name)) return d;
    if ((now(d).options || []).length >= OPTION_LIMIT) throw plain(`색은 ${OPTION_LIMIT}개까지예요. 쓰지 않는 색을 삭제해 주세요.`, 'color_full');
    return addOption(d, prop.id, name);
  }, def);
  if (change.rename) {
    const {id, name: raw} = change.rename, name = cleanColor(raw), old = (now(def).options || []).find(o => o.id === id), same = colorNamed(now(def), name);
    if (!old) throw plain('이 색은 다른 곳에서 삭제됐어요.', 'color_gone');
    if (!name) throw plain('색 이름을 써 주세요.', 'color_empty');
    if (same && same.id !== id) throw plain('같은 이름의 색이 있어요.', 'color_same');
    return name === old.name ? def : renameOption(def, prop.id, id, name);
  }
  if (change.remove) return (now(def).options || []).some(o => o.id === change.remove) ? removeOption(def, prop.id, change.remove) : def;
  if (change.put) {
    const {option, at} = change.put, options = now(def).options || [];
    if (options.some(o => o.id === option.id)) return def;
    if (colorNamed(now(def), option.name)) throw plain('같은 이름의 색이 있어요.', 'color_same');
    if (options.length >= OPTION_LIMIT) throw plain(`색은 ${OPTION_LIMIT}개까지예요.`, 'color_full');
    return def.map(p => p.id === prop.id ? {...p, options: [...options.slice(0, at), option, ...options.slice(at)]} : p);
  }
  return def;
}
// 예전 옷장의 '카키'에서 '올리브'를 한 번 떼어 낸다: 카키의 색 번호가 옛 값(초록 2)일 때만 카키 앞에 올리브를 더하고 카키는 갈색(6)으로 바꿔 둔다.
// 그 뒤로는 번호가 달라 다시 하지 않는다(사람이 올리브를 지워도 되살아나지 않음). 옷의 값은 바꾸지 않는다. 할 일이 없으면 null.
const GREEN = 2, BROWN = 6;
export function splitOlive(def, prop) {
  const own = Array.isArray(def) && prop && def.find(p => p.id === prop.id), options = own?.options || [], at = options.findIndex(o => o.name === '카키' && o.color === GREEN);
  if (at < 0) return null;
  const has = options.some(o => /올리브/.test(o.name)) || options.length >= OPTION_LIMIT, khaki = {...options[at], color: BROWN};
  return def.map(p => p.id === prop.id ? {...p, options: [...options.slice(0, at), ...(has ? [] : [{id: newOptionId(options), name: '올리브', color: GREEN}]), khaki, ...options.slice(at + 1)]} : p);
}
