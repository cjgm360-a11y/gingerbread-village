import test from 'node:test';
import assert from 'node:assert/strict';
import { christmasInfo, doorState, monthGrid, dailyEntry, ADVENT, dateKey, daysBetween } from '../src/js/calendar.js';

const D = (y, m, d, h = 12, mi = 0) => new Date(y, m - 1, d, h, mi);

test('countdown before Christmas', () => {
  const c = christmasInfo(D(2026, 12, 12));
  assert.equal(c.phase, 'advent');
  assert.equal(c.daysLeft, 13);
  assert.equal(c.headline, '距离圣诞还有 13 天');
  assert.equal(christmasInfo(D(2026, 3, 1)).daysLeft, daysBetween(D(2026, 3, 1), D(2026, 12, 25)));
});
test('Christmas Eve and Christmas Day', () => {
  const eve = christmasInfo(D(2026, 12, 24, 23, 30));
  assert.equal(eve.phase, 'eve');
  assert.equal(eve.daysLeft, 1);
  assert.equal(eve.hours, 0); assert.equal(eve.minutes, 30);
  const xmas = christmasInfo(D(2026, 12, 25, 0, 5));
  assert.equal(xmas.phase, 'christmas');
  assert.equal(xmas.daysLeft, 0);
  assert.equal(xmas.headline, '圣诞快乐！');
});
test('after Christmas counts toward next year', () => {
  const c = christmasInfo(D(2026, 12, 27));
  assert.equal(c.phase, 'after');
  assert.equal(c.daysSince, 2);
  assert.equal(c.targetYear, 2027);
  assert.equal(c.daysLeft, 363);
  const nye = christmasInfo(D(2026, 12, 31, 23, 59));
  assert.equal(nye.daysLeft, 359);
  const jan = christmasInfo(D(2027, 1, 1, 0, 1));
  assert.equal(jan.phase, 'before');
  assert.equal(jan.daysLeft, 358);
});
test('leap year and DST safe day counts', () => {
  assert.equal(christmasInfo(D(2028, 2, 29)).daysLeft, daysBetween(D(2028, 2, 29), D(2028, 12, 25)));
  assert.equal(daysBetween(D(2026, 3, 7, 23), D(2026, 3, 9, 1)), 2);
  assert.equal(daysBetween(D(2026, 10, 31, 23), D(2026, 11, 2, 1)), 2);
});
test('advent doors never lock you out', () => {
  // first visit on Christmas Eve: all 24 doors can be opened
  for (let d = 1; d <= 24; d++) assert.equal(doorState(d, D(2026, 12, 24), []), 'open');
  assert.equal(doorState(13, D(2026, 12, 12), []), 'locked');
  assert.equal(doorState(12, D(2026, 12, 12), []), 'open');
  assert.equal(doorState(12, D(2026, 12, 12), [12]), 'opened');
  assert.equal(doorState(24, D(2026, 12, 28), []), 'open');
});
test('month grid and daily entries', () => {
  const g = monthGrid(2026, 11);
  assert.equal(g.cells.length, 42);
  const first = g.cells.find(c => c.inMonth);
  assert.equal(first.key, '2026-12-01');
  assert.equal(g.cells.filter(c => c.inMonth).length, 31);
  assert.equal(new Date(2026, 11, 1).getDay(), g.cells.indexOf(first));
  for (let d = 1; d <= 25; d++) { const e = dailyEntry(D(2026, 12, d)); assert.ok(e.t && e.s && e.fx, 'day ' + d); }
  assert.equal(ADVENT.length, 26);
  assert.ok(dailyEntry(D(2026, 7, 4)).t);
  assert.equal(dateKey(D(2026, 1, 5)), '2026-01-05');
});
