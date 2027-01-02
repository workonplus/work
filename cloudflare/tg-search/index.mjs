// 배포 입구. workerd는 입구 파일이 함수가 아닌 값을 내보내면 뜨지 않으므로 기본 내보내기 하나만 둔다(본체는 worker.mjs).
import {createWorker} from './worker.mjs';
export default createWorker();
