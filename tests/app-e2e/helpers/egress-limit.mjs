// 받는 양 상한 견주기(이슈 #5560, docs/design/egress-budget.md 1-1절). 화면 시험(egress-budget.spec.mjs)과 단위 시험이 같이 쓴다.
/** 잰 값(got)이 상한(limit)을 넘은 줄. 숫자는 '넘으면', 이름 목록은 '상한에 없는 이름이 있으면'. 상한에 있는데 재지 않은 칸도 넘은 것으로 본다. */
export function overBudget(got, limit, at = '') {
  return Object.entries(limit).flatMap(([name, max]) => {
    const now = got?.[name], key = at + name;
    if (now === undefined) return [`${key}: 재지 못함`];
    if (Array.isArray(max)) return now.filter(one => !max.includes(one)).map(one => `${key}: 새로 묻는 곳 ${one}`);
    if (typeof max === 'object') return overBudget(now, max, `${key}.`);
    return now > max ? [`${key}: ${now} > ${max}`] : [];
  });
}
