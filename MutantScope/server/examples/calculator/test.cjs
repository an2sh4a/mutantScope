const assert = require('node:assert/strict');
const { clamp, calculateTotal, isAllowed } = require('./calculator.cjs');

assert.equal(clamp(5, 0, 10), 5);
assert.equal(clamp(-1, 0, 10), 0);
assert.equal(clamp(11, 0, 10), 10);
assert.equal(calculateTotal(10, 2, 3), 17);
assert.equal(isAllowed('admin'), true);
assert.equal(isAllowed('reviewer'), true);
assert.equal(isAllowed('guest'), false);
console.log('fixture tests passed');
