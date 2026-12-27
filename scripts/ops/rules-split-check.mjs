#!/usr/bin/env node
// 규칙 문서 나누기 대조(이슈 #4497): 옛 AGENTS.md의 모든 줄이 새 AGENTS.md나 docs/rules/*.md에 글자 그대로 있는지 본다.
// 쓰는 법: node scripts/ops/rules-split-check.mjs <옛 판 git ref>   (예: 나누기 전 커밋)
// 출력: 옛 줄 → 새 위치 수, 세션 시작 때 읽는 양(바이트) 전후. 사라진 줄이 있으면 그 줄을 보이고 실패(exit 1).
import {execFileSync} from 'node:child_process';
import {readFileSync, readdirSync} from 'node:fs';

const ref = process.argv[2];
if (!ref) { console.error('옛 판 ref를 준다: node scripts/ops/rules-split-check.mjs <ref>'); process.exit(2); }
const old = execFileSync('git', ['show', `${ref}:AGENTS.md`], {encoding: 'utf8', maxBuffer: 1 << 26});
const places = new Map([['AGENTS.md', readFileSync('AGENTS.md', 'utf8')]]);
for (const name of readdirSync('docs/rules').filter(n => n.endsWith('.md')).sort()) places.set(`docs/rules/${name}`, readFileSync(`docs/rules/${name}`, 'utf8'));
const lineSets = new Map([...places].map(([file, text]) => [file, new Set(text.split('\n').map(l => l.trimEnd()))]));
const where = new Map();
const lost = [];
for (const raw of old.split('\n')) {
  const line = raw.trimEnd();
  if (!line.trim()) continue;
  const hit = [...lineSets].find(([, set]) => set.has(line));
  if (!hit) lost.push(line); else where.set(hit[0], (where.get(hit[0]) || 0) + 1);
}
const bytes = s => Buffer.byteLength(s, 'utf8');
console.log('| 옛 AGENTS.md 줄이 간 곳 | 줄 수 |\n| --- | --- |');
for (const [file, n] of where) console.log(`| ${file} | ${n} |`);
console.log(`\n세션 시작 때 읽는 양(AGENTS.md): ${bytes(old)} → ${bytes(places.get('AGENTS.md'))} 바이트`);
console.log(`상세 합계: ${[...places].filter(([f]) => f !== 'AGENTS.md').reduce((n, [, t]) => n + bytes(t), 0)} 바이트`);
if (lost.length) { console.error(`\n사라진 줄 ${lost.length}개:`); for (const l of lost) console.error('  ' + l.slice(0, 160)); process.exit(1); }
console.log('\n사라진 줄 0 — 규칙 문장은 모두 글자 그대로 남아 있다.');
