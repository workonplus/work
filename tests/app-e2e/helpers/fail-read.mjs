// 가짜 서버의 '한 번 실패' 묶음(Set)에서 읽기 하나를 화면에 실패로 보이게 한다. 표 읽기(GET)는 실패하면 여벌을 한 번 더 보내므로
// (runtime-client.js withSpare) 두 번 잇달아 실패해야 화면의 실패다. 그 다음 읽기부터는 답한다.
export function failRead(set, key) {
  set.add(key);
  const drop = Set.prototype.delete.bind(set);
  let left = 2;
  set.delete = k => (k === key && left && set.has(k) ? (--left || drop(k), true) : drop(k));
}
