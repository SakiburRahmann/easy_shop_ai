import test from 'node:test';
import assert from 'node:assert/strict';
import { activateStuckUnconfirmedAccount, type AdminAuthApi } from './auth-recovery.js';

interface FakeUser {
  id: string;
  email?: string | null;
  email_confirmed_at?: string | null;
  confirmed_at?: string | null;
}

interface ListCall {
  page: number;
  perPage: number;
}

function fakeAdmin(
  pages: FakeUser[][],
  opts: { updateError?: Error | null; listError?: Error | null } = {}
): { auth: AdminAuthApi['auth']; updates: string[]; lists: ListCall[] } {
  const updates: string[] = [];
  const lists: ListCall[] = [];
  return {
    updates,
    lists,
    auth: {
      admin: {
      async listUsers(options: { page: number; perPage: number }) {
        lists.push({ page: options.page, perPage: options.perPage });
        if (opts.listError) return { data: null, error: opts.listError };
        const users = pages[options.page - 1] ?? [];
        return { data: { users }, error: null };
      },
      async updateUserById(userId: string, attributes: { email_confirm: boolean }) {
        updates.push(`${userId}:${attributes.email_confirm}`);
        if (opts.updateError) return { data: null, error: opts.updateError };
        return { data: { user: { id: userId } }, error: null };
      },
      },
    },
  };
}

const UNCONFIRMED: FakeUser = { id: 'u1', email: 'stuck@example.com', email_confirmed_at: null };
const CONFIRMED: FakeUser = {
  id: 'u2',
  email: 'active@example.com',
  email_confirmed_at: '2026-12-05T10:00:00Z',
};

test('activates a stuck unconfirmed account (duplicate sign-up recovery)', async () => {
  const fake = fakeAdmin([[CONFIRMED, UNCONFIRMED]]);
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'stuck@example.com');
  assert.deepEqual(result, { activated: true, alreadyConfirmed: false });
  assert.deepEqual(fake.updates, ['u1:true']);
});

test('reports alreadyConfirmed for a confirmed account and does not touch it', async () => {
  const fake = fakeAdmin([[CONFIRMED]]);
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'active@example.com');
  assert.deepEqual(result, { activated: false, alreadyConfirmed: true });
  assert.deepEqual(fake.updates, []);
});

test('email matching is case-insensitive', async () => {
  const fake = fakeAdmin([[{ id: 'u3', email: 'MiXeD@Example.com', email_confirmed_at: null }]]);
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'mixed@example.com');
  assert.deepEqual(result, { activated: true, alreadyConfirmed: false });
  assert.deepEqual(fake.updates, ['u3:true']);
});

test('paginates until the email is found on a later page', async () => {
  // Page 1 must be FULL (200 users) so the helper continues to page 2;
  // a short page means "no more users" and the loop exits early by design.
  const filler = Array.from({ length: 200 }, (_, i) => ({
    id: `filler-${i}`,
    email: `filler${i}@example.com`,
    email_confirmed_at: '2026-12-05T10:00:00Z',
  }));
  const fake = fakeAdmin([
    filler,
    [UNCONFIRMED],
  ]);
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'stuck@example.com');
  assert.deepEqual(result, { activated: true, alreadyConfirmed: false });
  assert.equal(fake.lists.length, 2);
  assert.deepEqual(fake.lists[1], { page: 2, perPage: 200 });
});

test('returns not-found shape when the email is unknown', async () => {
  const fake = fakeAdmin([[CONFIRMED]]);
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'ghost@example.com');
  assert.deepEqual(result, { activated: false, alreadyConfirmed: false });
  assert.deepEqual(fake.updates, []);
});

test('fails safe when the admin API errors', async () => {
  const fake = fakeAdmin([[]], { listError: new Error('boom') });
  const result = await activateStuckUnconfirmedAccount(fake as unknown as AdminAuthApi, 'stuck@example.com');
  assert.deepEqual(result, { activated: false, alreadyConfirmed: false });

  const fake2 = fakeAdmin([[UNCONFIRMED]], { updateError: new Error('update boom') });
  const result2 = await activateStuckUnconfirmedAccount(fake2 as unknown as AdminAuthApi, 'stuck@example.com');
  assert.deepEqual(result2, { activated: false, alreadyConfirmed: false });
});
