'use client';

import { useState } from 'react';
import { Search, Users } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { errorMessage, getAdminUsers, updateAdminUserRole } from '@/features/commerce/api';
import { formatDate, pluralize } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import type { AdminUserDTO, AdminUserRole } from '@/features/commerce/normalize';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@/features/commerce/components/primitives';

const PAGE_SIZE = 15;

function UsersView() {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload, setData } = useResource(
    () => getAdminUsers({ page, limit: PAGE_SIZE, q: query || undefined, role: roleFilter || undefined }),
    [page, query, roleFilter],
  );
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'info' | 'error' } | null>(null);

  async function changeRole(target: AdminUserDTO, nextRole: AdminUserRole) {
    if (nextRole === target.role) return;
    setBusyId(target.id);
    setNotice(null);
    try {
      await updateAdminUserRole(target.id, nextRole);
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((u) => (u.id === target.id ? { ...u, role: nextRole } : u)),
            }
          : current,
      );
      setNotice({ text: `Updated ${target.email || target.fullName} to ${nextRole}.`, tone: 'info' });
    } catch (err) {
      setNotice({ text: errorMessage(err, 'Could not update user role.'), tone: 'error' });
    } finally {
      setBusyId(null);
    }
  }

  const users = data?.items ?? [];
  const meta = data?.meta;

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setQuery(search.trim());
          setPage(1);
        }}
        className="mb-6 flex flex-wrap items-center gap-3"
      >
        <div className="relative min-w-56 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-500" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email or full name"
            className="pl-9"
            aria-label="Search users"
          />
        </div>
        <Select
          value={roleFilter}
          onChange={(e) => {
            setRoleFilter(e.target.value);
            setPage(1);
          }}
          className="w-44"
          aria-label="Filter by role"
        >
          <option value="">All roles</option>
          <option value="customer">Customer</option>
          <option value="seller">Seller</option>
          <option value="super_admin">Super-admin</option>
        </Select>
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </form>

      {notice ? (
        <p
          className={`mb-4 rounded-xl px-4 py-2 text-sm ${
            notice.tone === 'error' ? 'bg-red-50 text-red-700' : 'bg-stone-100 text-stone-700'
          }`}
          role={notice.tone === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </p>
      ) : null}

      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={4} /> : null}

      {!loading && users.length === 0 ? (
        <EmptyState icon={<Users className="h-5 w-5" />} title="No users found" description="Try another search or role filter." />
      ) : (
        <div className="overflow-hidden rounded-lg border border-zinc-200 bg-white">
          <ul className="divide-y divide-stone-100">
            {users.map((entry) => {
              const isSelf = currentUser?.id === entry.id;
              const busy = busyId === entry.id;
              return (
                <li key={entry.id} className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-stone-950">{entry.fullName || entry.email || 'Unnamed user'}</p>
                      <Badge tone={entry.role === 'super_admin' ? 'danger' : entry.role === 'seller' ? 'brand' : 'neutral'}>
                        {entry.role}
                      </Badge>
                      {isSelf ? <Badge tone="success">You</Badge> : null}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-stone-500">
                      {entry.email || 'no email'} · {pluralize(entry.storeCount, 'store')} · {pluralize(entry.orderCount, 'order')}
                      {entry.createdAt ? ` · joined ${formatDate(entry.createdAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Select
                      aria-label={`Role for ${entry.email || entry.id}`}
                      value={entry.role}
                      disabled={busy || isSelf}
                      onChange={(e) => void changeRole(entry, e.target.value as AdminUserRole)}
                      className="w-36"
                    >
                      <option value="customer">Customer</option>
                      <option value="seller">Seller</option>
                      <option value="super_admin">Super-admin</option>
                    </Select>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {meta && meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm tabular-nums text-stone-600">
            Page {page} of {meta.totalPages}
          </span>
          <Button variant="secondary" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </>
  );
}

export default function AdminUsersPage() {
  return (
    <CommercePage>
      <AdminShell title="Users" description="Inspect registered marketplace accounts and manage customer, seller, and super-admin roles.">
        <UsersView />
      </AdminShell>
    </CommercePage>
  );
}
