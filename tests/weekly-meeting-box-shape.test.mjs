// 요청 4949: 회의 결과 상자가 없는 바탕에서 만든 상자 견본은 다른 표(투쟁 사업장·산하조직) 칸을 빌리지 않고 기본 모양으로 만든다.
// 기본 모양 = 표 168.98mm 에 왼쪽 열 19.03mm(바탕 표 폭이 다르면 같은 비율), 네 변 실선, 칸 여백 0.5mm/1.8mm, 글자는 표내부 스타일.
// 바탕에 상자가 있어도(옛 앱 상자 포함) 모양은 기본 모양 — 바탕 상자는 칸 글을 읽는 데만(CC 결정 2026-12-22). 가짜 자료만 쓴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {zlib, SAMPLE} from '../scripts/weekly-hwpx/cli.mjs';
import {makeFakeReport} from '../scripts/weekly-hwpx/fixture.mjs';
import {openHwpx, packHwpx, readXml, setXml, headerStyles, validateHwpx} from '../app/weekly-hwpx/hwpx.mjs';
import {kid, kids, walk} from '../app/weekly-hwpx/xml.mjs';
import {extractBlankTemplate, readPrototypes, buildReport, readReport, isBoxTable, MEETING_BOX_SHAPE} from './fixtures/weekly-engine.mjs';
import {fileDetails} from '../app/weekly-detail-tables.mjs';

const fake = () => makeFakeReport(openHwpx(new Uint8Array(readFileSync(SAMPLE)), zlib));
// 상자 없는 주의 확정본: 가짜 보고서의 빈 서식으로 상자 없이 다시 만든 보고서.
const noBoxReport = () => buildReport(extractBlankTemplate(fake()), {title: '가짜팀', summary: [{area: ['가짜영역'], rows: [{task: ['가짜과제'], progress: ['- 가짜 줄'], owner: ['가짜 담당']}]}]}).pkg;
const boxOf = tpl => [...walk(readPrototypes(tpl).protos.boxTable)].find(n => n.name === 'hp:tbl');
const fillOf = (pkg, id) => [...walk(readXml(pkg, 'Contents/header.xml').root)].find(n => n.name === 'hh:borderFill' && n.attrs.id === id);
const sides = b => ['hh:leftBorder', 'hh:rightBorder', 'hh:topBorder', 'hh:bottomBorder'].map(k => kid(b, k)?.attrs.type);
const summaryWidth = pkg => {
  const sec = readXml(pkg, 'Contents/section0.xml');
  const t = [...walk(sec.root)].filter(n => n.name === 'hp:tbl').find(x => x.attrs.colCnt === '4');
  return Number(kid(t, 'hp:sz').attrs.width);
};

test('상자 없는 바탕: 상자 견본 = 기본 모양(왼쪽 열 비율·네 변 실선·여백 0.5/1.8mm·표내부 글자)', () => {
  const src = noBoxReport();
  const tpl = extractBlankTemplate(src);
  const tbl = boxOf(tpl);
  const [label, body] = kids(kids(tbl, 'hp:tr')[0], 'hp:tc');
  const W = summaryWidth(src);
  const [lw, bw] = [label, body].map(tc => Number(kid(tc, 'hp:cellSz').attrs.width));
  assert.equal(lw + bw, W);
  assert.equal(lw, Math.round(W * MEETING_BOX_SHAPE.label / MEETING_BOX_SHAPE.width));
  // 19.03mm / 168.98mm 비율(소수 셋째 자리까지)
  assert.ok(Math.abs(lw / W - 19.03 / 168.98) < 0.001, `${lw}/${W}`);
  for (const tc of [label, body]) {
    assert.deepEqual(sides(fillOf(tpl, tc.attrs.borderFillIDRef)), ['SOLID', 'SOLID', 'SOLID', 'SOLID']);
    assert.equal(tc.attrs.hasMargin, '1');
    assert.deepEqual({...kid(tc, 'hp:cellMargin').attrs}, {left: '510', right: '510', top: '141', bottom: '141'});
    const p = kids(kid(tc, 'hp:subList'), 'hp:p')[0];
    const cell = headerStyles(readXml(tpl, 'Contents/header.xml')).find(s => s.name === '표내부');
    assert.equal(p.attrs.styleIDRef, cell.id);
    assert.equal(p.attrs.paraPrIDRef, cell.paraPr);
    assert.equal(kids(p, 'hp:run')[0].attrs.charPrIDRef, cell.charPr);
  }
  // 이 바탕에는 네 변 실선 칸 모양이 이미 있어 머리는 그대로.
  assert.deepEqual(tpl.files.get('Contents/header.xml'), src.files.get('Contents/header.xml'));
  // 그 견본으로 만든 상자가 규격 검사를 통과하고 다시 읽힌다.
  const {pkg} = buildReport(tpl, {details: fileDetails([{id: 'a', title: '가짜 회의', when: '1.5.(월)', who: '가짜 참석', body: '- 가짜 줄'}])});
  const bytes = packHwpx(pkg, zlib);
  assert.deepEqual(validateHwpx(bytes, zlib).errors, []);
  assert.deepEqual(readReport(openHwpx(bytes, zlib)).details[0].box.map(b => b.label), ['제목', '일시/장소', '참석자', '회의 내용']);
});

test('상자 없는 바탕에 네 변 실선 칸 모양이 없으면 하나만 더한다(같은 바탕은 두 번 뽑아도 같음)', () => {
  const src = noBoxReport();
  const header = readXml(src, 'Contents/header.xml');
  for (const b of [...walk(header.root)].filter(n => n.name === 'hh:borderFill')) {
    const left = kid(b, 'hh:leftBorder');
    if (left && left.attrs.type === 'SOLID') left.attrs.type = 'NONE';
  }
  setXml(src, 'Contents/header.xml', header);
  const count = pkg => [...walk(readXml(pkg, 'Contents/header.xml').root)].filter(n => n.name === 'hh:borderFill').length;
  const tpl = extractBlankTemplate(src);
  assert.equal(count(tpl), count(src) + 1);
  const [label] = kids(kids(boxOf(tpl), 'hp:tr')[0], 'hp:tc');
  assert.deepEqual(sides(fillOf(tpl, label.attrs.borderFillIDRef)), ['SOLID', 'SOLID', 'SOLID', 'SOLID']);
  const again = extractBlankTemplate(src);
  assert.deepEqual(again.files.get('Contents/header.xml'), tpl.files.get('Contents/header.xml'));
  assert.deepEqual(again.files.get('Contents/section0.xml'), tpl.files.get('Contents/section0.xml'));
});

// CC 결정(2026-12-22): 상자 모양의 원본은 바탕(지난주 개인본·확정본)이 아니다. 앱이 옛 규칙으로 만든 상자(왼쪽 열 47mm 쯤·여백 0·바깥 좌우 선 없음)가
// 바탕에 있어도 새 파일 상자는 기본 모양이고, 그 파일을 다음 주 바탕으로 써도 기본 모양 그대로다. 바탕 상자의 칸 글은 그대로 읽힌다.
const shapeOf = tpl => {
  const [label, body] = kids(kids(boxOf(tpl), 'hp:tr')[0], 'hp:tc');
  return {widths: [label, body].map(tc => Number(kid(tc, 'hp:cellSz').attrs.width)), margin: {...kid(label, 'hp:cellMargin').attrs},
    sides: sides(fillOf(tpl, label.attrs.borderFillIDRef)), bodySides: sides(fillOf(tpl, body.attrs.borderFillIDRef))};
};
const defaultShape = tpl => {
  const W = Number(kid([...walk(readPrototypes(tpl).protos.summaryTable)].find(n => n.name === 'hp:tbl'), 'hp:sz').attrs.width), left = Math.round(W * MEETING_BOX_SHAPE.label / MEETING_BOX_SHAPE.width);
  return {widths: [left, W - left], margin: {...MEETING_BOX_SHAPE.margin}, sides: ['SOLID', 'SOLID', 'SOLID', 'SOLID'], bodySides: ['SOLID', 'SOLID', 'SOLID', 'SOLID']};
};
// 옛 앱 상자 흉내: 바탕 안 상자 칸을 넓은 왼쪽 열(13383/34517)·여백 0·왼쪽 칸 왼변 없음 칸 모양으로 바꾼다.
function withOldAppBox(src) {
  const header = readXml(src, 'Contents/header.xml');
  const list = [...walk(header.root)].find(n => n.name === 'hh:borderFills');
  const fills = kids(list, 'hh:borderFill');
  const base = fills.find(b => sides(b).every(t => t === 'SOLID'));
  const noLeft = JSON.parse(JSON.stringify(base));
  noLeft.attrs.id = String(Math.max(...fills.map(b => Number(b.attrs.id))) + 1);
  kid(noLeft, 'hh:leftBorder').attrs.type = 'NONE';
  list.children.push(noLeft);
  list.attrs.itemCnt = String(fills.length + 1);
  setXml(src, 'Contents/header.xml', header);
  const sec = readXml(src, 'Contents/section0.xml');
  let boxes = 0;
  for (const t of [...walk(sec.root)].filter(n => n.name === 'hp:tbl' && isBoxTable(n))) {
    boxes++;
    for (const tr of kids(t, 'hp:tr')) {
      const [label, body] = kids(tr, 'hp:tc');
      kid(label, 'hp:cellSz').attrs.width = '13383'; kid(body, 'hp:cellSz').attrs.width = '34517';
      for (const tc of [label, body]) Object.assign(kid(tc, 'hp:cellMargin').attrs, {left: '0', right: '0', top: '0', bottom: '0'});
      label.attrs.borderFillIDRef = noLeft.attrs.id;
    }
  }
  assert.ok(boxes > 0);
  setXml(src, 'Contents/section0.xml', sec);
  return src;
}

test('바탕에 옛 앱 상자(넓은 왼쪽 열·여백 0)가 있어도 새 상자는 기본 모양, 다음 주에도 그대로', () => {
  const src = withOldAppBox(fake());
  assert.deepEqual(readReport(src).details.length > 0, true); // 바탕 상자의 칸 글은 그대로 읽는다
  const tpl = extractBlankTemplate(src);
  assert.deepEqual(shapeOf(tpl), defaultShape(tpl));
  // 다음 주: 이 서식으로 만든 파일(상자 있음)을 바탕으로
  const {pkg} = buildReport(tpl, {details: fileDetails([{id: 'a', title: '가짜 회의', when: '1.5.(월)', who: '가짜 참석', body: '- 가짜 줄'}])});
  const next = openHwpx(packHwpx(pkg, zlib), zlib);
  const nextTpl = extractBlankTemplate(next);
  assert.deepEqual(readReport(next).details[0].box.map(b => b.label), ['제목', '일시/장소', '참석자', '회의 내용']);
  assert.deepEqual(shapeOf(nextTpl), defaultShape(nextTpl));
  assert.deepEqual(shapeOf(nextTpl).widths, shapeOf(tpl).widths);
});
