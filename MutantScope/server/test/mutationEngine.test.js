import test from 'node:test';
import assert from 'node:assert/strict';
import { generateMutants, scoreMutants } from '../src/mutationEngine.js';

test('generates syntax-aware mutants without changing strings', () => {
  const source = "function f(value, limit) { if (value < limit) return value + 1; } const label = 'value < limit';";
  const mutants = generateMutants(source, 'fixture.js', 50);
  assert.ok(mutants.some((m) => m.operator === 'relational' && m.originalCode === '<'));
  assert.ok(mutants.some((m) => m.operator === 'arithmetic' && m.originalCode === '+'));
  assert.ok(mutants.some((m) => m.operator === 'conditional-boundary'));
  assert.ok(mutants.every((m) => !m.source.includes("'value <= limit'")));
  assert.equal(new Set(mutants.map((m) => m.stableKey)).size, mutants.length);
});

test('supports boolean negation and score calculation', () => {
  const mutants = generateMutants('module.exports = (a && b) || c;', 'logic.js', 50);
  assert.ok(mutants.some((m) => m.operator === 'boolean-negation'));
  assert.deepEqual(scoreMutants(['KILLED', 'KILLED', 'SURVIVED', 'INVALID']), {
    killed: 2, survived: 1, invalid: 1, timeout: 0, error: 0, score: 66.67,
  });
});
