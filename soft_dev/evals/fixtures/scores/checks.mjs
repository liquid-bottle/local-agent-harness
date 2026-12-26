import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rows } from './report.mjs';

test('报告保留原来的顺序和编号', () => {
  assert.deepEqual(rows([{ id: '07', score: 68 }, { id: '3', score: null },
    { id: '02', score: 90 }]), [['07', 68], ['02', 90]]);
});
