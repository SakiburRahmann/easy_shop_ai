import test from 'node:test';
import assert from 'node:assert/strict';
import {
  restockPhysicalItems,
  selectPhysicalRestockArgs,
  type OrderRestockItemLike,
  type PhysicalRestockArg,
  type RestockRunContext,
} from './order-restock.js';

test('selectPhysicalRestockArgs skips digital and service lines and invalid quantities (SEC-10)', () => {
  const args = selectPhysicalRestockArgs([
    { product_id: 'prod-phys', variant_id: 'var-1', quantity: 2, fulfillment_type: 'physical' },
    { product_id: 'prod-dig', variant_id: null, quantity: 3, fulfillment_type: 'digital' },
    { product_id: 'prod-svc', variant_id: '', quantity: 1, fulfillment_type: 'service' },
    { product_id: 'prod-zero', variant_id: null, quantity: 0, fulfillment_type: 'physical' },
    { product_id: 'prod-neg', variant_id: null, quantity: -2, fulfillment_type: 'physical' },
    { product_id: 'prod-legacy', variant_id: null, quantity: 1 },
  ]);

  assert.deepEqual(args, [
    { p_product_id: 'prod-phys', p_variant_id: 'var-1', p_quantity: 2 },
    { p_product_id: 'prod-legacy', p_variant_id: null, p_quantity: 1 },
  ]);
});

// ---------------------------------------------------------------------------
// restockPhysicalItems (SEC-10 residual: restock-failure retry + compensation)
// ---------------------------------------------------------------------------

type RpcOutcome = { data?: unknown; error?: { message?: string } | null };

interface RecordedAuditRow {
  actor_id: string;
  action: string;
  entity_kind: string;
  entity_id: string;
  details: Record<string, unknown>;
}

interface RecordedNotificationRow {
  user_id: string;
  store_id: string;
  type: string;
  title: string;
  body: string;
  link: string;
  metadata: Record<string, unknown>;
}

const CTX: RestockRunContext = {
  source: 'customer_cancel',
  orderId: '44444444-4444-4444-8444-444444444444',
  storeId: '33333333-3333-4333-8333-333333333333',
  actorId: '11111111-1111-4111-8111-111111111111',
  storeOwnerUserId: '22222222-2222-4222-8222-222222222222',
};

interface FakeAdminPlan {
  rpc?: (args: PhysicalRestockArg, callIndex: number) => RpcOutcome;
  auditError?: { message: string } | null;
  notifError?: { message: string } | null;
}

function fakeAdmin(plan: FakeAdminPlan) {
  const calls = {
    rpc: [] as Array<{ name: string; args: PhysicalRestockArg }>,
    audit: [] as RecordedAuditRow[],
    notif: [] as RecordedNotificationRow[],
  };
  return {
    calls,
    async rpc(_name: string, args: PhysicalRestockArg): Promise<RpcOutcome> {
      calls.rpc.push({ name: 'restore_stock_atomic', args });
      const index = calls.rpc.length - 1;
      const out = plan.rpc ? plan.rpc(args, index) : {};
      return Promise.resolve({ ...out });
    },
    from(table: string) {
      return {
        async insert(row: Record<string, unknown>): Promise<RpcOutcome> {
          if (table === 'admin_action_log') {
            calls.audit.push(row as unknown as RecordedAuditRow);
            return plan.auditError ? { error: plan.auditError } : {};
          }
          if (table === 'notifications') {
            calls.notif.push(row as unknown as RecordedNotificationRow);
            return plan.notifError ? { error: plan.notifError } : {};
          }
          return {};
        },
      };
    },
  };
}

test('restockPhysicalItems restores every physical item and writes nothing on full success (SEC-10)', async () => {
  const warns: string[] = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = (...args: unknown[]) => {
    warns.push(String(args[0]));
  };
  console.error = () => {};
  try {
    const admin = fakeAdmin({});

    const outcome = await restockPhysicalItems(
      admin,
      [
        { product_id: 'prod-phys', variant_id: 'var-1', quantity: 2, fulfillment_type: 'physical' },
        { product_id: 'prod-dig', variant_id: null, quantity: 3, fulfillment_type: 'digital' },
      ],
      CTX
    );

    assert.deepEqual(outcome, { attempted: 1, restored: 1, failures: [] });
    assert.equal(admin.calls.rpc.length, 1);
    assert.equal(admin.calls.audit.length, 0);
    assert.equal(admin.calls.notif.length, 0);
    assert.equal(warns.length, 0);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('restockPhysicalItems recovers from a transient failure with one immediate retry (SEC-10)', async () => {
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = () => {};
  console.error = () => {};
  try {
    const admin = fakeAdmin({
      rpc: (_args, callIndex) => (callIndex === 0 ? { error: { message: 'deadlock detected' } } : {}),
    });

    const outcome = await restockPhysicalItems(
      admin,
      [{ product_id: 'prod-phys', variant_id: null, quantity: 1, fulfillment_type: 'physical' }],
      CTX
    );

    assert.deepEqual(outcome, { attempted: 1, restored: 1, failures: [] });
    assert.equal(admin.calls.rpc.length, 2, 'failed RPC is retried exactly once');
    assert.equal(admin.calls.audit.length, 0, 'a recovered retry is not a compensation event');
    assert.equal(admin.calls.notif.length, 0);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('restockPhysicalItems records audit row + owner notification when restoration keeps failing (SEC-10)', async () => {
  const warns: string[] = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = (...args: unknown[]) => {
    warns.push(String(args[0]));
  };
  console.error = () => {};
  try {
    const admin = fakeAdmin({ rpc: () => ({ error: { message: 'row-level lock contention' } }) });

    const outcome = await restockPhysicalItems(
      admin,
      [{ product_id: 'prod-phys', variant_id: 'var-9', quantity: 4, fulfillment_type: 'physical' }],
      CTX
    );

    assert.equal(outcome.attempted, 1);
    assert.equal(outcome.restored, 0);
    const failure = outcome.failures[0];
    assert.ok(failure, 'one persistent failure is recorded');
    assert.equal(failure.retried, true);
    assert.equal(failure.error, 'row-level lock contention');
    assert.equal(admin.calls.rpc.length, 2, 'exactly one retry before giving up');

    assert.equal(admin.calls.audit.length, 1, 'durable admin_action_log row is written');
    const audit = admin.calls.audit[0];
    assert.ok(audit, 'audit row captured');
    assert.equal(audit.action, 'order.restock_failure');
    assert.equal(audit.entity_kind, 'order');
    assert.equal(audit.entity_id, CTX.orderId);
    assert.equal(audit.actor_id, CTX.actorId);
    const details = audit.details as { source: string; failures: Array<{ product_id: string; error: string }> };
    assert.equal(details.source, 'customer_cancel');
    const detailRow = details.failures[0];
    assert.ok(detailRow, 'failure detail captured');
    assert.equal(detailRow.product_id, 'prod-phys');
    assert.equal(detailRow.error, 'row-level lock contention');

    assert.equal(admin.calls.notif.length, 1, 'store owner is notified');
    const notif = admin.calls.notif[0];
    assert.ok(notif, 'notification captured');
    assert.equal(notif.user_id, CTX.storeOwnerUserId);
    assert.equal(notif.store_id, CTX.storeId);
    assert.equal(notif.type, 'inventory_restock_failed');
    assert.equal(notif.metadata.source, 'customer_cancel');

    assert.equal(warns.length, 1);
    const loggedLine = warns[0];
    assert.ok(loggedLine, 'structured restock_failure warning is emitted');
    const logged = JSON.parse(loggedLine) as { event: string; orderId: string };
    assert.equal(logged.event, 'restock_failure');
    assert.equal(logged.orderId, CTX.orderId);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('restockPhysicalItems never throws when the compensation writes themselves fail (SEC-10)', async () => {
  const errors: string[] = [];
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = () => {};
  console.error = (...args: unknown[]) => {
    errors.push(String(args[0]));
  };
  try {
    const admin = fakeAdmin({
      rpc: () => ({ error: { message: 'deadlock detected' } }),
      auditError: { message: 'auditing is down' },
      notifError: { message: 'notifications are down' },
    });

    const outcome = await restockPhysicalItems(
      admin,
      [{ product_id: 'prod-phys', variant_id: null, quantity: 1, fulfillment_type: 'physical' }],
      CTX
    );

    const failure = outcome.failures[0];
    assert.ok(failure, 'the restock failure is still reported to the caller');
    assert.equal(admin.calls.audit.length, 1);
    assert.equal(admin.calls.notif.length, 1);
    assert.equal(errors.length, 2, 'audit + notification write failures are logged loudly');
    const auditFailLog = errors[0];
    const notifFailLog = errors[1];
    assert.ok(auditFailLog && notifFailLog, 'both compensation write failures are logged');
    assert.match(auditFailLog, /restock_failure_audit_write_failed/);
    assert.match(notifFailLog, /restock_failure_notification_write_failed/);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('restockPhysicalItems attempts nothing for digital/service-only orders (SEC-10)', async () => {
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = () => {};
  console.error = () => {};
  try {
    const admin = fakeAdmin({});

    const itemsWithGarbage = [
      { product_id: 'prod-dig', variant_id: null, quantity: 2, fulfillment_type: 'digital' },
      { product_id: 'prod-svc', variant_id: null, quantity: 1, fulfillment_type: 'service' },
      null,
    ] as unknown as readonly OrderRestockItemLike[];

    const outcome = await restockPhysicalItems(admin, itemsWithGarbage, CTX);

    assert.deepEqual(outcome, { attempted: 0, restored: 0, failures: [] });
    assert.equal(admin.calls.rpc.length, 0);
    assert.equal(admin.calls.audit.length, 0);
    assert.equal(admin.calls.notif.length, 0);
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});

test('restockPhysicalItems normalizes thrown transport exceptions into recorded failures (SEC-10)', async () => {
  const originalWarn = console.warn;
  const originalError = console.error;
  console.warn = () => {};
  console.error = () => {};
  try {
    const calls = {
      rpc: [] as Array<{ name: string; args: PhysicalRestockArg }>,
      audit: [] as RecordedAuditRow[],
      notif: [] as RecordedNotificationRow[],
    };
    const admin = {
      async rpc(_name: string, args: PhysicalRestockArg): Promise<RpcOutcome> {
        calls.rpc.push({ name: 'restore_stock_atomic', args });
        throw new Error('fetch failed: connection reset');
      },
      from(table: string) {
        return {
          async insert(row: Record<string, unknown>): Promise<RpcOutcome> {
            if (table === 'admin_action_log') {
              calls.audit.push(row as unknown as RecordedAuditRow);
              return {};
            }
            if (table === 'notifications') {
              calls.notif.push(row as unknown as RecordedNotificationRow);
              return {};
            }
            return {};
          },
        };
      },
    };

    const outcome = await restockPhysicalItems(
      admin,
      [{ product_id: 'prod-phys', variant_id: null, quantity: 2, fulfillment_type: 'physical' }],
      { ...CTX, storeOwnerUserId: null }
    );

    const failure = outcome.failures[0];
    assert.ok(failure, 'transport failure is recorded');
    assert.equal(failure.error, 'fetch failed: connection reset');
    assert.equal(calls.rpc.length, 2, 'transport failure is also retried once');
    assert.equal(calls.audit.length, 1);
    assert.equal(calls.notif.length, 0, 'notification is skipped when no owner is known');
  } finally {
    console.warn = originalWarn;
    console.error = originalError;
  }
});
