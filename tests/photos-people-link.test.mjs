// PHOTO-사람 ③-4·③-6: 사진 화면과 [사람] 화면을 잇는 한 곳(app/photos-people-link.js). 이름인지 모를 때 묻지 않고, 이름이면 번호만, 못 알아내면 화면 밖(드라이브·AI)으로 보내지 않는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPeopleLink} from '../app/photos-people-link.js';

const make = (o = {}) => { const s = {q: '', allowed: null, phone: true, again: 0, redraw: 0, ...o}; s.link = createPeopleLink({allowed: () => s.allowed, hasPhone: () => s.phone, create: () => s.screen, asked: p => p, body: {querySelector: () => null}, q: () => s.q, redraw: () => { s.redraw++; }, again: () => { s.again++; }}); return s; };

test('허용을 아직 모르면 기다리고, 허용이 없으면 지금처럼 찾는다', () => {
  const s = make({q: '가온'}); assert.equal(s.link.wait(), true); assert.equal(s.link.on(), false);
  s.allowed = ['calls']; s.link.learn(); assert.equal(s.link.wait(), false); assert.equal(s.link.inside(), false); assert.equal(s.link.split(), null);
});
test('폰 앱이 아니면 켜진 작업공간이어도 아무것도 하지 않는다', () => {
  const s = make({q: '가온', phone: false, allowed: ['photo_people']}); s.link.learn();
  assert.equal(s.link.on(), false); assert.equal(s.link.wait(), false); assert.equal(s.link.inside(), false);
});
test('찾는 글이 없으면 사람 화면을 불러오지 않는다', () => { const s = make({allowed: ['photo_people']}); s.link.learn(); assert.equal(s.link.wait(), false); assert.equal(s.link.now, null); });
test('사람 번호로 묻는 물음에는 친 글이 없다', () => {
  const q = make().link.query({groups: [['p1']], words: ['바다']}).queries;
  assert.deepEqual(q.map(({p_limit, ...x}) => x), [{p_people: [['p1']], p_words: ['바다'], p_from: null, p_to: null}]); assert.ok(q[0].p_limit > 0);
});
test('이름을 기기·주소·로그에 남기는 길이 없다', () => {
  for (const f of ['photos-people-link.js', 'photo-people.js', 'photo-people-data.js', 'photo-people-model.mjs']) assert.doesNotMatch(readFileSync(new URL(`../app/${f}`, import.meta.url), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, ''), /localStorage|sessionStorage|indexedDB|console\.|setPlace|pushState|replaceState/, f);
});
