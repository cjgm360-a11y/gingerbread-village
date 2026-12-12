import test from 'node:test';
import assert from 'node:assert/strict';
import { campaignLevel, dailyLevel, solve, slide, hint, DIRS, LEVEL_SPECS, solved } from '../src/js/games/icelogic.js';

test('all eight campaign lakes are solvable within their par range', () => {
  for (let i = 0; i < 8; i++) {
    const t0 = Date.now();
    const lv = campaignLevel(i);
    assert.ok(lv, 'level ' + i);
    const p = solve(lv);
    assert.equal(p, lv.par);
    assert.ok(p >= LEVEL_SPECS[i].par[0] && p <= LEVEL_SPECS[i].par[1]);
    assert.ok(Date.now() - t0 < 1500, 'level generation is fast');
  }
});
test('daily lakes are deterministic and solvable', () => {
  for (const k of ['2026-12-12', '2026-12-24', '2026-12-25', '2027-01-01', '2026-06-30']) {
    const a = dailyLevel(k), b = dailyLevel(k);
    assert.ok(a, k);
    assert.deepEqual(a.start, b.start);
    assert.ok(solve(a) > 0);
  }
});
test('hint walks to a solution', () => {
  const lv = campaignLevel(4);
  let s = lv.start.slice();
  for (let k = 0; k < 20 && !solved(lv, s); k++) {
    const h = hint(lv, s);
    assert.ok(h);
    const i = s.indexOf(h.from);
    const r = slide(lv, s, i, DIRS[h.dir]);
    s[i] = r.to;
  }
  assert.ok(solved(lv, s));
});
