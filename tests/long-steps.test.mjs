import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {drainSteps,runSteps} from '../app/long-steps.mjs';
import {tidyUnits,tidyGroups,tidyGroupsSteps} from '../app/library-sort-model.mjs';
import {bigLibrary} from './app-e2e/helpers/big-library.mjs';

// 업무 자료 [정돈 제안]의 셈을 끊어 돌리기(app/long-steps.mjs)와, 셈을 빠르게 고친 뒤에도 제안이 전과 같은지.
function* count(n){for(let i=0;i<n;i++)yield;return n}

test('끊어 돌려도 끝 값이 같고, 정한 시간마다 자리를 내준다',async()=>{
  let t=0,asked=0;
  assert.equal(await runSteps(count(100),{ms:10,now:()=>t++,alive:()=>{asked++;return true}}),drainSteps(count(100)));
  assert.ok(asked>=8&&asked<=12,`쉰 횟수 ${asked}`);
});
test('그 사이 창을 닫으면 그만둔다(값 없음)',async()=>{
  let t=0,left=0;function* steps(){try{for(;;)yield}finally{left++}}
  let n=0;assert.equal(await runSteps(steps(),{ms:5,now:()=>t++,alive:()=>++n<3}),undefined);
  assert.equal(n,3);assert.equal(left,1);
});

// 고치기 전 셈(2026-12-31, 줄마다 Map을 쓰던 꼴)이 같은 자료로 낸 제안 전체의 지문. 묶음·줄·차례·체크·까닭 글이 하나라도 달라지면 다르다.
const digest=g=>createHash('sha1').update(JSON.stringify(g)).digest('hex');
const cases=[ // [자료 수, 폴더 수, 씨, 폴더 안에서 열기], 지문, 묶음 수
  [[600,120,7,false],'ee02af2c5811c86310c1340ac99d6ce88bb17792',152],
  [[600,120,11,false],'97964393c1d664d35e4592cf7be91512be0ba198',161],
  [[900,60,3,false],'d0afdd2180b2a6d87a9c743f0347f80bbcf1d82c',190],
  [[600,45,5,true],'385e53881f754edd420c6b175bbeb4d5a4cd46f1',0],
  [[900,50,21,true],'a896586760656ff0b9995f52aa0e8c4603af3528',13],
  [[1200,48,9,true],'6b122b14d93b9ff31e0e4406345410d16d508c3d',16],
];
const input=([docs,folders,seed,scoped])=>{
  const b=bigLibrary({docs,folders,seed}),scopeId=scoped?b.items[0].folder_id:null,all=tidyUnits(b.docs,b.items,b.folders);
  return [scopeId?tidyUnits(b.docs,b.items,b.folders,{scopeId}):all,{folders:b.folders,receiveId:b.receiveId,scopeId,allUnits:all,auto:new Set(b.docs.slice(0,40).map(d=>d.id))}];
};
test('제안은 전과 똑같다(전체·폴더 안, 자료 여러 벌)',()=>{
  assert.equal(cases.length,6);
  for(const [args,want,n] of cases){const g=tidyGroups(...input(args));assert.equal(g.groups.length,n);assert.equal(digest(g),want,JSON.stringify(args))}
});
test('큰 자료실의 셈은 잘게 나뉜다: 자료 하나마다 적어도 한 번 자리를 내줄 수 있다',()=>{
  const args=input([600,120,7,false]),steps=tidyGroupsSteps(...args);let n=0,r;
  do{r=steps.next();n++}while(!r.done);
  assert.ok(n>args[0].length*3,`걸음 ${n}`);assert.equal(digest(r.value),digest(tidyGroups(...args)));
});
