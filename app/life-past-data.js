// 생활의 '지난 것' 칸을 갖추는 서버 길(지난 식물 · 지난 옷 같이 씀, 계산은 life-past-model.mjs). 새 저장소·새 DB 함수 없음: 폴더 칸 세트 저장(setNoteFolderProps) 하나.
import {readNoteFolders, setNoteFolderProps} from './note-folders-data.js';
import {OPTION_LIMIT, PROP_ALL_LIMIT, PROP_LIMIT, addOption, ownProps, propsDef, renameOption} from './note-props-model.mjs';
import {REASON_MAX, reasonProp} from './life-past-model.mjs';

const replace = (folders, id, patch) => folders.map(f => f.id === id ? {...f, ...patch} : f);
const plain = (message, code = 'past_plain') => Object.assign(new Error(message), {code, plain: true});
// 없는 칸만 더하고(want), 새 사유를 더하거나(add: 이름들) 사유 이름을 고친다(rename: [[옛 이름, 새 이름]]).
// propsOf(folders) = 지금 읽히는 '지난 것' 칸들, placesOf(folders) = 칸을 둘 폴더 id들(여럿이면 같은 칸을 같은 id로 둔다).
// 칸 목록은 통째로 저장되므로 쓸 일이 있을 때만 서버에서 폴더를 새로 읽고 그 위에 고친다(다른 기기가 방금 더한 칸·사유를 덮지 않게). 돌려줌 folders.
export async function savePastProps({folders, rootId, want, propsOf, placesOf, add = [], rename = []}, rt = window.KPTURuntime) {
  const has = (list, w) => list.find(p => p.name === w.name && p.type === w.type);
  const holders = (list, id) => list.filter(f => ownProps(f).some(p => p.id === id));
  const plan = list => {
    const props = propsOf(list), lack = want.filter(w => !has(props, w)), reason = reasonProp(props);
    const old = reason ? holders(list, reason.id).some(f => { const names = ownProps(f).find(p => p.id === reason.id).options?.map(o => o.name) || []; return add.some(n => !names.includes(n)); }) : add.length > 0;
    return {props, lack, need: lack.length > 0 || rename.length > 0 || old};
  };
  if (!plan(folders).need) return folders;
  const got = await readNoteFolders(rt); if (!got.ready || !got.folders.some(f => f.id === rootId)) throw new Error('폴더를 불러오지 못했어요.');
  let next = got.folders;
  const now = plan(next), defs = new Map(next.map(f => [f.id, f.props_def])), put = (id, def) => defs.set(id, def), room = (def, n) => (def || []).filter(p => !p.removed).length + n <= PROP_LIMIT && (def || []).length + n <= PROP_ALL_LIMIT;
  if (now.lack.length) {
    const made = propsDef([], now.lack), places = placesOf(next), all = places.length < 2 ? made : want.map(w => has(now.props, w) || has(made, w)).map(({from, inherited, ...p}) => p);
    let stored = false;
    for (const id of places) {
      const def = defs.get(id) || [], more = all.filter(p => !def.some(x => x.id === p.id)); if (!room(def, more.length)) continue;
      put(id, [...def, ...more]); stored = true;
    }
    if (!stored) throw plain('칸이 가득 차서 더 넣을 수 없어요.', 'past_full');
  }
  const fresh = next.map(f => ({...f, props_def: defs.get(f.id)})), reason = reasonProp(propsOf(fresh));
  if (reason && (add.length || rename.length)) {
    const first = reason.options || []; let def = [reason];
    for (const [old, name] of rename) { const o = first.find(x => x.name === old); if (o) def = renameOption(def, reason.id, o.id, name); }
    const names = () => def[0].options.map(o => o.name);
    if (new Set(names()).size !== names().length) throw plain('같은 이름의 사유가 있어요.', 'reason_same');
    for (const name of add) if (!names().includes(name)) { if (names().length >= OPTION_LIMIT) throw plain(`사유는 ${OPTION_LIMIT}개까지예요.`, 'past_full'); def = addOption(def, reason.id, [...name].slice(0, REASON_MAX).join('')); }
    for (const f of holders(fresh, reason.id)) put(f.id, f.props_def.map(p => p.id === reason.id ? {...p, options: def[0].options} : p));
  }
  for (const f of next) if (JSON.stringify(defs.get(f.id)) !== JSON.stringify(f.props_def)) next = replace(next, f.id, {props_def: await setNoteFolderProps(f.id, defs.get(f.id), rt)});
  return next;
}
