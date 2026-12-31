// 화면 시험 갈래 실행용 Playwright 설정(.github/workflows/app-e2e-check.yml의 갈래 실행·한 번 더 단계만 --config로 부른다. 로컬·시험 목록 만들기는 설정 없이 그대로).
// 왜: 갈래가 맡은 시험을 고르는 글(--grep)을 명령 인자로 넘기면 리눅스의 인자 한도(131072바이트)에 걸린다. 시험이 늘어 갈래 하나의 글이 그 한도를 넘자
// (2026-12-31, 131743바이트) 합치기 줄이 통째로 막혔다. 고르는 글은 그대로 두고 파일에서 읽게 해 크기 한도를 없앤다.
// 설정 없이 부를 때와 같은 값만 둔다: 시험 자리(저장소 맨 위 = 시험 이름·번호의 기준)와 결과 폴더.
import {readFileSync} from 'node:fs';

const path = process.env.E2E_GREP_FILE;
if (!path) throw new Error('E2E_GREP_FILE이 없음: 고를 시험을 모르는 채로 돌리지 않는다');
const text = readFileSync(path, 'utf8');
if (!/^\/.+\/$/s.test(text)) throw new Error('고르기 글이 /…/ 꼴이 아님');
export default {testDir: '../..', outputDir: '../../test-results', grep: new RegExp(text.slice(1, -1))};
