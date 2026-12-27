// 돌아보기 보고서에 옮기지 않는 이야기의 유일한 정의(기준 docs/design/approved/review-report.md '지킬 것', 요청 #4182).
// 가족의 몸·건강, 다른 사람의 돈·건강, 약 이름·용량, 몸 주기. 낱말로 잡히는 것은 여기서 빼고 나머지는 AI 지시문이 막는다.
// 서버(ai-assist 재료·답 검사)와 화면(글 안 사진 설명)이 같이 쓴다. app/과 supabase/functions/_shared/ 두 벌의 글자가 같아야 한다(tests/review-report-model.test.mjs).
const FAMILY = /(아내|남편|배우자|아들|딸|아이|아기|첫째|둘째|막내|엄마|아빠|어머니|아버지|부모님|장모|장인|시어머니|시아버지|할머니|할아버지|외할|형수|누나|언니|오빠|동생|조카|가족)/;
const OTHERS = /(친구|동료|선배|후배|지인|이웃|동기)/;
const HEALTH = /(병원|의원|한의원|치과|검진|검사|수술|입원|퇴원|진료|진단|처방|치료|임신|출산|생리|아프|아파|앓|몸살|감기|독감|열이|암\b|질환|우울|상담\s*치료)/;
const MONEY = /(빚|대출|연봉|월급|파산|채무|돈을?\s*(빌|꿔|갚)|이혼|보증금|주식\s*손실)/;
const DOSE = /\d+(?:\.\d+)?\s*(?:mg|㎎|밀리그램|mcg|㎍|㎖|ml\b|캡슐|알씩|정씩)/i;
const DRUG = /(타이레놀|이부프로펜|아세트아미노펜|항생제|항우울제|수면제|진통제|해열제|졸피뎀|로라타딘|세티리진|오메프라졸|메트포르민|스테로이드|처방약)/;
// 몸 주기는 주어 없이 낱말만 적히는 일이 많아(여러 날 종일 일정 등) 가족 낱말이 없어도 늘 뺀다.
const CYCLE = /(가임|배란|달거리|월경|생리(?!식염|학|적|작용)|임테기|임신\s*테스트)/;
export function privateLine(s) {
  return CYCLE.test(s) || DOSE.test(s) || DRUG.test(s) || (FAMILY.test(s) && HEALTH.test(s)) || (OTHERS.test(s) && (HEALTH.test(s) || MONEY.test(s)));
}
