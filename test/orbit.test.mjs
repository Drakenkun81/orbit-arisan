import { test } from 'node:test';
import assert from 'node:assert';
import { planCircle, memoFor, reputation } from '../src/orbit.mjs';
test('plan rotates recipient each round', () => {
  const p = planCircle({ id: 'orbit1', members: ['A', 'B', 'C'], contributionXlm: 2 });
  assert.deepEqual(p.rounds.map(r => r.recipient), ['A', 'B', 'C']);
  assert.equal(p.rounds[0].potXlm, 6);
  assert.equal(memoFor('orbit1', 2), 'OA:orbit1:2');
});
test('plan rejects bad input', () => {
  assert.throws(() => planCircle({ id: 'x', members: ['A'], contributionXlm: 1 }));
  assert.throws(() => planCircle({ id: 'ok-id', members: ['A', 'B'], contributionXlm: 0 }));
});
test('reputation from audits', () => {
  const r = reputation([{ members: [{ member: 'A', ok: true }, { member: 'B', ok: false }] }]);
  assert.equal(r.find(x => x.member === 'A').score, 100);
  assert.equal(r.find(x => x.member === 'B').score, 0);
});
