import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SELLER_LEAD_STATUSES,
  nextLeadStatus,
  type SellerCustomerRow,
  type SellerLeadRow,
} from './seller-lead-flow.js';

test('nextLeadStatus walks the pipeline in order', () => {
  assert.equal(nextLeadStatus('new'), 'contacted');
  assert.equal(nextLeadStatus('contacted'), 'converted');
  assert.equal(nextLeadStatus('converted'), 'archived');
  assert.equal(nextLeadStatus('archived'), 'new', 'archived wraps around (re-open)');
});

test('nextLeadStatus treats unknown or missing status as fresh pipeline entry', () => {
  assert.equal(nextLeadStatus(null), 'new');
  assert.equal(nextLeadStatus(undefined), 'new');
  assert.equal(nextLeadStatus(''), 'new');
  assert.equal(nextLeadStatus('weird-legacy-value'), 'new');
  assert.equal(nextLeadStatus('NEW'), 'new', 'case-sensitive like the API enum');
});

test('status list matches the server PATCH enum exactly', () => {
  // apps/api/src/routes/seller.ts PATCH /seller/stores/:storeId/leads/:leadId
  assert.deepEqual([...SELLER_LEAD_STATUSES], ['new', 'contacted', 'converted', 'archived']);
});

test('row types expose the fields the dashboard renders', () => {
  const customer: SellerCustomerRow = {
    customerId: 'c1',
    email: 'a@b.co',
    fullName: 'Ada',
    phone: null,
    ordersCount: 3,
    lifetimeSpendCents: 12345,
    lastOrderAt: '2026-12-09T00:00:00Z',
  };
  const lead: SellerLeadRow = {
    id: 'l1',
    name: 'Bob',
    email: 'b@c.co',
    subject: 'Wholesale',
    message: 'Bulk pricing?',
    status: 'new',
    created_at: '2026-12-09T01:00:00Z',
  };
  assert.equal(customer.ordersCount, 3);
  assert.equal(lead.status, 'new');
});
