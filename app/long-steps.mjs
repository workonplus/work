// 오래 걸리는 셈을 끊어 돌리기(업무 자료 [정돈 제안]): 셈은 generator로 쓰고 한 걸음마다 yield한다. 셈의 차례와 결과는 어떻게 돌려도 같다.
// - drainSteps: 쉬지 않고 끝까지(시험·적은 자료).  - runSteps: 조금(STEP_MS) 돌리고 화면에 자리를 내준 뒤 이어 돌린다 — 그동안 누름·그리기가 막히지 않는다.
export const STEP_MS=16;
export function drainSteps(steps){let r;do r=steps.next();while(!r.done);return r.value}
// 화면에 자리 내주기: 밀린 누름·그리기를 먼저 하고 곧바로 이어진다(시간을 정해 기다리는 것이 아님).
// scheduler.yield는 쓰지 않는다 — 이어 돌리기가 그리기보다 앞서서 화면이 0.1초에 한 번쯤만 그려졌다(잰 값).
export function breathe(){
  return new Promise(done=>{const c=new MessageChannel();c.port1.onmessage=()=>{c.port1.close();done()};c.port2.postMessage(0)});
}
// alive()가 거짓이면(창을 닫음·다시 엶) 그만두고 undefined.
export async function runSteps(steps,{alive=()=>true,ms=STEP_MS,now=()=>performance.now()}={}){
  for(;;){
    const end=now()+ms;let r;
    do{r=steps.next();if(r.done)return r.value}while(now()<end);
    await breathe();
    if(!alive()){steps.return?.();return undefined}
  }
}
