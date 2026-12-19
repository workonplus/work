// 저장소 migration을 순서대로 읽어 public 표 정책의 '마지막 정의'를 계산한다(파일만 읽음, DB 없음).
// 저장소에 없는 운영 전용 정책(초기 baseline, app_project_progress_updates 4개 등)은 알 수 없다.
import {readFileSync, readdirSync} from 'node:fs';

/** SQL 한 파일을 맨 위 문장으로 나눈다. 주석은 빼고 글자·$태그$ 덩어리는 통째로 둔다. */
export function statements(sql) {
  const out = [];
  const part = /--[^\n]*|\/\*[\s\S]*?\*\/|'(?:[^']|'')*'|"[^"]*"|\$(\w*)\$[\s\S]*?\$\1\$|;|[^-/'"$;]+|[\s\S]/g;
  let now = '';
  for (const [text] of sql.matchAll(part)) {
    if (text === ';') { out.push(now.trim()); now = ''; } else if (!text.startsWith('--') && !text.startsWith('/*')) now += text;
  }
  if (now.trim()) out.push(now.trim());
  return out;
}
// 맨 위 괄호 하나의 안쪽과 끝 자리.
function group(text, open) {
  let depth = 0;
  for (const m of text.slice(open).matchAll(/'(?:[^']|'')*'|[()]/g)) {
    if (m[0] === '(') depth++;
    else if (m[0] === ')' && --depth === 0) return {inner: text.slice(open + 1, open + m.index).trim(), end: open + m.index + 1};
  }
  throw new Error('괄호가 안 맞음: ' + text.slice(0, 80));
}
function tail(text) {
  let rest = text.trim(), using = null, check = null, m;
  const head = rest.match(/^(?:as (permissive|restrictive) ?)?(?:for (all|select|insert|update|delete) ?)?(?:to ([\w, ]+?) ?(?=using|with check|$))?/i);
  rest = rest.slice(head[0].length).trim();
  if ((m = rest.match(/^using ?\(/i))) { const g = group(rest, m[0].length - 1); using = g.inner; rest = rest.slice(g.end).trim(); }
  if ((m = rest.match(/^with check ?\(/i))) { const g = group(rest, m[0].length - 1); check = g.inner; rest = rest.slice(g.end).trim(); }
  if (rest) throw new Error('정책 글을 다 못 읽음: ' + text.slice(0, 160));
  return {kind: head[1]?.toLowerCase(), cmd: head[2]?.toLowerCase(), roles: head[3]?.trim().toLowerCase(), using, check};
}
const NAMED = String.raw`("[^"]+"|\w+) on (?:only )?(?:"?(\w+)"?\.)?"?(\w+)"?(?= |$)`;
const RE = {create: new RegExp(`^create policy ${NAMED}`, 'i'), alter: new RegExp(`^alter policy ${NAMED}`, 'i'), drop: new RegExp(`^drop policy (?:if exists )?${NAMED}`, 'i')};

/** before: 이 version 앞까지만(생략하면 전부). Map('표.정책' → {table,name,version,kind,cmd,roles,using,check}) */
export function finalPolicies({before = '99999999999999', dir = 'supabase/migrations'} = {}) {
  const policies = new Map();
  const dropTable = t => { for (const [key, p] of policies) if (p.table === t) policies.delete(key); };
  for (const file of readdirSync(dir).filter(f => /^\d{14}_.*\.sql$/.test(f)).sort()) {
    const version = file.slice(0, 14);
    if (version >= before) break;
    for (const raw of statements(readFileSync(`${dir}/${file}`, 'utf8'))) {
      const s = raw.replace(/\s+/g, ' ');
      let m;
      // 2026-09-25 한 사람 주인 전환은 표 목록의 정책을 DO 안에서 모두 지우고 다시 만들었다.
      if (version === '20260925084844' && s.startsWith('do $policy_reset$')) { for (const [, t] of s.matchAll(/'(app_\w+)'/g)) dropTable(t); continue; }
      if ((m = s.match(/^drop table (?:if exists )?(.+?)(?: cascade| restrict)?$/i))) { for (const t of m[1].split(',')) dropTable(t.trim().replace(/^public\./, '').replaceAll('"', '')); continue; }
      const verb = ['create', 'alter', 'drop'].find(v => (m = s.match(RE[v])));
      if (!verb || (m[2] ?? 'public') !== 'public') continue;
      const table = m[3], name = m[1].replaceAll('"', ''), key = `${table}.${name}`, rest = s.slice(m[0].length);
      if (verb === 'drop') { policies.delete(key); continue; }
      const p = tail(rest);
      if (verb === 'create') policies.set(key, {table, name, version, kind: p.kind ?? 'permissive', cmd: p.cmd ?? 'all', roles: p.roles ?? 'public', using: p.using, check: p.check});
      else if (policies.has(key)) { const old = policies.get(key); policies.set(key, {...old, version, roles: p.roles ?? old.roles, using: p.using ?? old.using, check: p.check ?? old.check}); }
    }
  }
  return policies;
}
/** 저장소에 migration 파일은 있지만 운영에 적용하지 않았고 적용할 계획도 없는 표(docs/design/tg-personal.md 11절). */
export const NOT_IN_PRODUCTION = new Set(['app_tg_personal_days']);
/** 읽기 조건(USING)에서 주인·기능 확인을 줄마다 부르는가. */
export const asksEveryRow = using => /\bapp_(?:is_workspace_owner|workspace_has_feature)\s*\(/i.test(using ?? '');
