import test from 'node:test';
import assert from 'node:assert/strict';
import { documentStatus } from '../src/features/documents/model.js';

test('a posted document received from a device has one synchronized display status', () => {
  const document = { status: 'posted', device: 'phone-1' };
  assert.equal(documentStatus(document), 'synced');
  assert.equal(document.status, 'posted');
  assert.equal(documentStatus({ status: 'posted', sync_status: 'synced' }), 'synced');
});
test('unsynchronized posting keeps its yellow posted state', () => {
  assert.equal(documentStatus({ status: 'posted', device: null }), 'posted');
});
test('drafts, conflicts and cancellation keep their own status even when stored on a device', () => {
  for (const status of ['draft', 'conflict', 'cancelled', 'synced'])
    assert.equal(documentStatus({ status, device: 'phone-1', is_synced: true }), status);
});
