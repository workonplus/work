#!/usr/bin/env node
// CI-사용지도(2026-12-09 사용자 결정, 요청 #3852 2번 "실제로 그 파일을 쓰는 시험만 고르기").
//
// main 전체 화면 시험(push·밤 정기·수동) 때 시험 파일마다 실제로 불러온 app/ 파일을 모아(scripts/ci/e2e-usage-preload.cjs)
// '사용 지도'(app 파일 → 그 파일을 불러온 시험 파일들) 하나로 합쳐 artifact로 올린다. PR 때 scripts/ci/e2e-select.mjs가
// 가장 최근 성공한 main 전체 시험의 지도를 받아, 공용 부품·공용 부품의 속·관련 시험 못 찾음으로 '전체'가 되던 파일을
// 지도에서 그 파일을 실제로 불러온 시험만으로 줄인다. 지도가 없거나·덜 모였거나·오래됐거나·지도에 없는 새 파일이면 지금처럼 전체.
//
//   node scripts/ci/e2e-usage.mjs pack <일꾼 기록 폴더> <shard> <total> <out.json>
//       갈래 하나의 일꾼 기록(usage-<pid>.jsonl)을 한 파일로.
//   node scripts/ci/e2e-usage.mjs merge <갈래 파일 폴더> <total> <sha> <out.json>
//       갈래 파일들을 지도 하나로. 갈래가 하나라도 빠지면 complete:false(PR 고르기가 쓰지 않음).
//   node scripts/ci/e2e-usage.mjs state <지도.json> <base sha>
//       PR 기준 커밋에서 그 지도를 쓸 수 있는지 한 줄로 찍는다(확인용).
import {existsSync, readdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

export const USAGE_VERSION = 1;
export const USAGE_ARTIFACT = 'e2e-usage-map';
export const USAGE_FILE = 'e2e-usage-map.json';
// 지도가 '오래됨'의 기준: 지도를 만든 main 커밋과 PR 기준 커밋 사이(양쪽 어느 쪽이든)에 app/ 또는 tests/app-e2e/를 바꾼 커밋이
// 이보다 많으면 쓰지 않는다. main은 push마다 전체 시험을 돌려 새 지도를 올리므로 보통 0~몇 개다. main 시험이 깨져
// 새 성공 실행이 없으면 지도가 묵는데, 그때 이 기준으로 전체로 돌아간다.
export const USAGE_MAX_COMMITS = 20;

const SPEC = /^tests\/app-e2e\/[^/]+\.spec\.mjs$/;

// 일꾼 기록 줄들 → Map<spec, Set<app 파일>>.
export function readWorkerLines(texts) {
  const uses = new Map();
  for (const text of texts) {
    for (const line of String(text).split('\n')) {
      if (!line.trim()) continue;
      let row;
      try { row = JSON.parse(line); } catch { continue; } // 끊긴 마지막 줄 등은 건너뜀
      if (!row || typeof row.s !== 'string' || typeof row.f !== 'string') continue;
      if (!SPEC.test(row.s) || !row.f.startsWith('app/')) continue;
      if (!uses.has(row.s)) uses.set(row.s, new Set());
      uses.get(row.s).add(row.f);
    }
  }
  return uses;
}

export function packShard(dir, shard, total) {
  const texts = existsSync(dir) ? readdirSync(dir).filter(n => /^usage-\d+\.jsonl$/.test(n)).map(n => readFileSync(join(dir, n), 'utf8')) : [];
  const uses = readWorkerLines(texts);
  return {version: USAGE_VERSION, shard: Number(shard), total: Number(total), uses: Object.fromEntries([...uses].sort().map(([s, set]) => [s, [...set].sort()]))};
}

// 갈래 파일들 → 지도. knownApp·knownSpecs = 지도를 만든 커밋에 있던 app 파일·시험 파일(새 파일 판정에 쓴다).
export function mergeShards(shardFiles, {total, sha, knownApp, knownSpecs, createdAt = new Date().toISOString()}) {
  const got = new Set();
  const uses = new Map();
  for (const part of shardFiles) {
    if (!part || part.version !== USAGE_VERSION || part.total !== Number(total)) continue;
    got.add(part.shard);
    for (const [spec, files] of Object.entries(part.uses || {})) {
      if (!uses.has(spec)) uses.set(spec, new Set());
      for (const f of files) uses.get(spec).add(f);
    }
  }
  const complete = Array.from({length: Number(total)}, (_, i) => i + 1).every(i => got.has(i));
  const specs = [...uses.keys()].sort();
  const index = new Map(specs.map((s, i) => [s, i]));
  const files = {};
  for (const [spec, set] of uses) for (const f of set) (files[f] ||= []).push(index.get(spec));
  for (const f of Object.keys(files)) files[f].sort((a, b) => a - b);
  return {
    version: USAGE_VERSION, sha, createdAt, complete, shards: Number(total), shardsFound: got.size,
    knownApp: [...knownApp].sort(), knownSpecs: [...knownSpecs].sort(), specs,
    files: Object.fromEntries(Object.keys(files).sort().map(f => [f, files[f]])),
  };
}

// 지도와 '지도 커밋 ↔ PR 기준 커밋 사이 app·시험 커밋 수'로 쓸 수 있는지 판정. 쓸 수 없으면 {ok:false, note}.
export function usageState(map, changesSince) {
  if (!map) return {ok: false, note: '사용 지도 없음'};
  if (map.version !== USAGE_VERSION || !map.files || !Array.isArray(map.specs) || !Array.isArray(map.knownApp)) return {ok: false, note: '사용 지도 모양이 다름'};
  if (!map.complete) return {ok: false, note: `사용 지도가 덜 모임(갈래 ${map.shardsFound}/${map.shards})`};
  if (!Number.isInteger(changesSince)) return {ok: false, note: `사용 지도 커밋(${String(map.sha).slice(0, 7)})을 이력에서 못 찾음`};
  if (changesSince > USAGE_MAX_COMMITS) return {ok: false, note: `사용 지도가 오래됨(지도 뒤 app·시험 커밋 ${changesSince}개 > ${USAGE_MAX_COMMITS})`};
  const knownApp = new Set(map.knownApp);
  const knownSpecs = new Set(map.knownSpecs || []);
  const users = new Map(Object.entries(map.files).map(([f, idx]) => [f, idx.map(i => map.specs[i]).filter(Boolean)]));
  return {
    ok: true, sha: map.sha, changesSince, note: `사용 지도 ${String(map.sha).slice(0, 7)}(지도 뒤 app·시험 커밋 ${changesSince}개)`,
    knows: file => knownApp.has(file),
    knowsSpec: spec => knownSpecs.has(spec),
    specsOf: file => users.get(file) || [],
    // 지도에 기록을 남긴 시험 파일 수(고르기가 '거의 모든 시험이 받는 파일'을 가를 때 쓴다 — e2e-select.mjs USAGE_SATURATED).
    specTotal: map.specs.length,
  };
}

// 지도 커밋과 기준 커밋 사이(양쪽) app/·tests/app-e2e/ 커밋 수. 못 세면 null.
export function changesBetween(sha, base, git = args => spawnSync('git', args, {encoding: 'utf8'})) {
  if (!/^[0-9a-f]{7,40}$/i.test(String(sha || '')) || !/^[0-9a-f]{7,40}$/i.test(String(base || ''))) return null;
  const r = git(['rev-list', '--count', `${base}...${sha}`, '--', 'app', 'tests/app-e2e']);
  if (r.status !== 0) return null;
  const n = Number(String(r.stdout).trim());
  return Number.isInteger(n) ? n : null;
}

// 고르기가 부르는 곳: 지도 파일 경로와 기준 커밋으로 판정까지. 파일이 없거나 못 읽으면 '없음'.
export function loadUsage(file, base, git) {
  if (!file || !existsSync(file)) return usageState(null);
  let map;
  try { map = JSON.parse(readFileSync(file, 'utf8')); } catch { return {ok: false, note: '사용 지도를 읽지 못함'}; }
  return usageState(map, changesBetween(map?.sha, base, git));
}

function gitList(args) {
  const r = spawnSync('git', ['ls-files', '-z', ...args], {encoding: 'utf8'});
  if (r.status !== 0) throw new Error(`git ls-files 실패: ${r.stderr}`);
  return r.stdout.split('\0').filter(Boolean);
}

function main(argv) {
  const [cmd] = argv;
  if (cmd === 'pack') {
    const [, dir, shard, total, out] = argv;
    const part = packShard(dir, shard, total);
    writeFileSync(out, JSON.stringify(part));
    console.log(`사용 기록 갈래 ${shard}/${total}: 시험 파일 ${Object.keys(part.uses).length}개`);
    return;
  }
  if (cmd === 'merge') {
    const [, dir, total, sha, out] = argv;
    const parts = existsSync(dir) ? readdirSync(dir, {recursive: true}).filter(n => /e2e-usage-shard-\d+\.json$/.test(String(n))).map(n => {
      try { return JSON.parse(readFileSync(join(dir, String(n)), 'utf8')); } catch { return null; }
    }) : [];
    const map = mergeShards(parts, {total, sha, knownApp: gitList(['app']), knownSpecs: gitList(['tests/app-e2e']).filter(f => SPEC.test(f))});
    writeFileSync(out, JSON.stringify(map));
    console.log(`사용 지도 ${sha.slice(0, 7)}: 갈래 ${map.shardsFound}/${map.shards}${map.complete ? '' : '(덜 모임 — PR 고르기에 쓰지 않음)'}, 시험 파일 ${map.specs.length}개, app 파일 ${Object.keys(map.files).length}개`);
    return;
  }
  if (cmd === 'state') {
    const st = loadUsage(argv[1], argv[2]);
    console.log(`${st.ok ? '씀' : '안 씀'}: ${st.note}`);
    return;
  }
  throw new Error('usage: e2e-usage.mjs pack <dir> <shard> <total> <out> | merge <dir> <total> <sha> <out> | state <map> <base>');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main(process.argv.slice(2));
