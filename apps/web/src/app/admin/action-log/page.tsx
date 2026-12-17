'use client';

import { useState } from 'react';
import { ScrollText } from 'lucide-react';
import {
  ENTITY_KINDS,
  formatActionLabel,
  formatEntityKind,
  getAdminActionLog,
  shortId,
  summarizeDetails,
  type AdminActionEntry,
} from '@/features/commerce/admin-action-log';
import { formatDateTime } from '@/features/commerce/format';
import { useResource } from '@/features/commerce/hooks';
import { AdminShell } from '@/features/commerce/components/admin-shell';
import { CommercePage } from '@/features/commerce/components/commerce-page';
import { Button, EmptyState, ErrorState, Input, LoadingBlock, Select } from '@/features/commerce/components/primitives';

const PAGE_SIZE = 15;

/** One trail row: who / what / when plus the stored from→to capture. */
function ActionRow({ entry }: { entry: AdminActionEntry }) {
  const change = summarizeDetails(entry.details);
  return (
    <tr className="align-top text-zinc-800">
      <td className="px-3 py-2 text-xs whitespace-nowrap text-zinc-600 tabular-nums">{formatDateTime(entry.createdAt)}</td>
      <td className="px-3 py-2 text-xs text-zinc-600">
        <span title={entry.actorId}>{shortId(entry.actorId) || '—'}</span>
      </td>
      <td className="px-3 py-2 font-medium">{formatActionLabel(entry.action) || '—'}</td>
      <td className="px-3 py-2 text-sm">
        {formatEntityKind(entry.entityKind) || '—'}
        <span className="mt-0.5 block text-xs text-zinc-500">
          <span title={entry.entityId}>{shortId(entry.entityId) || '—'}</span>
        </span>
      </td>
      <td className="px-3 py-2 text-sm text-zinc-700">{change ?? '—'}</td>
    </tr>
  );
}

function ActionLogView() {
  const [actorInput, setActorInput] = useState('');
  const [actorId, setActorId] = useState('');
  const [entityKind, setEntityKind] = useState('');
  const [entityInput, setEntityInput] = useState('');
  const [entityId, setEntityId] = useState('');
  const [page, setPage] = useState(1);

  const { data, loading, error, reload } = useResource(
    () =>
      getAdminActionLog({
        page,
        limit: PAGE_SIZE,
        actorId: actorId || undefined,
        entityKind: entityKind || undefined,
        entityId: entityId || undefined,
      }),
    [page, actorId, entityKind, entityId],
  );

  const entries = data?.items ?? [];
  const meta = data?.meta;
  const filtersActive = Boolean(actorId || entityKind || entityId);

  return (
    <>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          setActorId(actorInput.trim());
          setEntityId(entityInput.trim());
          setPage(1);
        }}
        className="mb-6 flex flex-wrap items-end gap-3"
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="action-log-actor" className="mb-1 block text-xs font-medium text-zinc-600">
            Actor user ID
          </label>
          <Input
            id="action-log-actor"
            value={actorInput}
            onChange={(e) => setActorInput(e.target.value)}
            placeholder="UUID of the admin who acted"
            aria-label="Filter by actor user ID"
          />
        </div>
        <div className="w-44">
          <label htmlFor="action-log-kind" className="mb-1 block text-xs font-medium text-zinc-600">
            Entity kind
          </label>
          <Select
            id="action-log-kind"
            value={entityKind}
            onChange={(e) => {
              setEntityKind(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by entity kind"
          >
            <option value="">All kinds</option>
            {ENTITY_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {formatEntityKind(kind)}
              </option>
            ))}
          </Select>
        </div>
        <div className="min-w-56 flex-1">
          <label htmlFor="action-log-entity" className="mb-1 block text-xs font-medium text-zinc-600">
            Entity ID
          </label>
          <Input
            id="action-log-entity"
            value={entityInput}
            onChange={(e) => setEntityInput(e.target.value)}
            placeholder="UUID of the store / product / user …"
            aria-label="Filter by entity ID"
          />
        </div>
        <div className="flex gap-2">
          <Button type="submit" variant="secondary">
            Filter
          </Button>
          {filtersActive ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setActorInput('');
                setActorId('');
                setEntityKind('');
                setEntityInput('');
                setEntityId('');
                setPage(1);
              }}
            >
              Reset
            </Button>
          ) : null}
        </div>
      </form>

      <p className="mb-4 text-sm text-zinc-600">
        Every super-admin mutation is recorded here by the platform itself — who acted, on what, when, and
        what changed. Entries cannot be edited or deleted.
      </p>

      {error ? <ErrorState message={error} onRetry={() => void reload()} /> : null}
      {loading && !data ? <LoadingBlock rows={4} /> : null}

      {!loading && entries.length === 0 ? (
        <EmptyState
          icon={<ScrollText className="h-5 w-5" />}
          title="No audit entries found"
          description={
            filtersActive
              ? 'No trail rows match these filters. Reset them to see the latest admin activity.'
              : 'No super-admin mutations have been recorded yet.'
          }
        />
      ) : (
        <div className="max-h-[36rem] overflow-y-auto rounded-lg border border-zinc-200 bg-white">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-zinc-50">
              <tr className="text-left text-xs font-medium uppercase tracking-wider text-zinc-500">
                <th scope="col" className="px-3 py-2">When (UTC)</th>
                <th scope="col" className="px-3 py-2">Actor</th>
                <th scope="col" className="px-3 py-2">Action</th>
                <th scope="col" className="px-3 py-2">Entity</th>
                <th scope="col" className="px-3 py-2">Change</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {entries.map((entry) => (
                <ActionRow key={entry.id} entry={entry} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.totalPages > 1 ? (
        <div className="mt-4 flex items-center justify-between">
          <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>
            Previous
          </Button>
          <span className="text-sm tabular-nums text-zinc-600">
            Page {page} of {meta.totalPages} · {meta.total.toLocaleString()} entries
          </span>
          <Button variant="secondary" size="sm" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)}>
            Next
          </Button>
        </div>
      ) : null}
    </>
  );
}

export default function AdminActionLogPage() {
  return (
    <CommercePage>
      <AdminShell
        title="Audit log"
        description="Append-only trail of every super-admin mutation: store, product, user, moderation, and batch actions."
      >
        <ActionLogView />
      </AdminShell>
    </CommercePage>
  );
}
