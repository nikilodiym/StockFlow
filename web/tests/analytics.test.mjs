import test from 'node:test';
import assert from 'node:assert/strict';
import { chartScale } from '../src/features/dashboard/model.js';
import { inWarehouse, inventoryDifferences } from '../src/features/documents/model.js';

test('incoming transfers are included on their destination warehouse', () => {
  assert.ok(inWarehouse({ warehouse: 1, destination: 2 }, '2'));
  assert.ok(!inWarehouse({ warehouse: 1 }, '2'));
});
test('inventory report uses posted facts, including zero expected stock', () => {
  const documents = [
    { id: 1, type: 'inventory', warehouse: 1, status: 'posted', lines: [{ quantity: '2', expected_quantity: '0' }, { quantity: 5, expected_quantity: 5 }] },
    { id: 2, type: 'inventory', warehouse: 1, status: 'draft', lines: [{ quantity: 9, expected_quantity: 0 }] },
  ];
  const rows = inventoryDifferences(documents, '1');
  assert.equal(rows.length, 1);
  assert.equal(rows[0].difference, 2);
});
test('scan scale fits real counts above the sample maximum', () => {
  for (const count of [0, 1, 85, 1234, 12000]) assert.ok(chartScale([count]) >= count);
});
