'use client';

import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { MapPin, Plus } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { errorMessage, updateProfile } from '@/features/commerce/api';
import { sortAddressesDefaultFirst } from '@/features/commerce/checkout-presentation';
import { formatAddressLines, parseAddress, type Address } from '@/features/commerce/checkout-rules';
import { AddressForm } from '@/features/commerce/components/address-form';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { Badge, Button, EmptyState, PageHeader } from '@/features/commerce/components/primitives';

/** The profile route accepts at most ten saved addresses per shopper. */
const MAX_ADDRESSES = 10;

function AddressesView() {
  const prefersReducedMotion = useReducedMotion();
  const { profile, refreshProfile } = useAuth();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const addresses = sortAddressesDefaultFirst(
    (profile?.savedAddresses ?? [])
      .map((entry) => parseAddress(entry as Partial<Address>))
      .filter((entry): entry is Address => entry !== null),
  );

  async function save(next: Address[]) {
    setBusy(true);
    setError(null);
    try {
      await updateProfile({ savedAddresses: next });
      await refreshProfile();
      setAdding(false);
      setEditingId(null);
    } catch (err) {
      setError(errorMessage(err, 'The address could not be saved.'));
    } finally {
      setBusy(false);
    }
  }

  function upsert(address: Address) {
    const id = address.id || `addr_${Math.random().toString(36).slice(2, 10)}`;
    const entry: Address = { ...address, id, isDefault: address.isDefault || addresses.length === 0 };
    const others = addresses.filter((candidate) => candidate.id !== id).map((candidate) => (entry.isDefault ? { ...candidate, isDefault: false } : candidate));
    return save([...others, entry]);
  }

  function removeAddress(id: string) {
    const remaining = addresses.filter((candidate) => candidate.id !== id);
    if (remaining.length > 0 && !remaining.some((candidate) => candidate.isDefault)) {
      remaining[0] = { ...remaining[0]!, isDefault: true };
    }
    return save(remaining);
  }

  function makeDefault(id: string) {
    return save(addresses.map((candidate) => ({ ...candidate, isDefault: candidate.id === id })));
  }

  return (
    <>
      <PageHeader
        eyebrow="Account"
        title="Saved addresses"
        description="Addresses used at checkout. Keep your most used one as the default."
        actions={
          <Button onClick={() => setAdding((open) => !open)} disabled={adding || addresses.length >= MAX_ADDRESSES}>
            <Plus className="h-4 w-4" aria-hidden /> Add address
          </Button>
        }
      />

      {addresses.length >= MAX_ADDRESSES ? (
        <p className="mb-4 text-sm text-stone-600">You can save up to {MAX_ADDRESSES} addresses. Remove one to add another.</p>
      ) : null}

      <AnimatePresence initial={false}>
        {adding ? (
          <motion.section
            key="new-address-panel"
            initial={prefersReducedMotion ? false : { opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            className="mb-6 rounded-lg border border-stone-200 bg-white p-6"
          >
            <h2 className="mb-4 font-serif text-lg text-stone-950">New address</h2>
            <AddressForm onSubmit={(address) => upsert(address)} onCancel={() => setAdding(false)} />
          </motion.section>
        ) : null}
      </AnimatePresence>

      {error ? (
        <p className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      ) : null}

      {addresses.length === 0 && !adding ? (
        <EmptyState
          icon={<MapPin className="h-5 w-5" />}
          title="No saved addresses yet"
          description="Add an address to check out faster next time."
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2">
          {addresses.map((address, idx) => (
            <motion.li
              key={address.id}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.24, delay: 0.04 * Math.min(idx, 6), ease: [0.16, 1, 0.3, 1] }}
              className="card-lift rounded-lg border border-stone-200 bg-white p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-medium text-stone-950">{address.label}</h3>
                {address.isDefault ? <Badge tone="success">Default</Badge> : null}
              </div>
              <p className="mt-2 text-sm leading-6 text-stone-600">{formatAddressLines(address).join(', ')}</p>
              {editingId === address.id ? (
                <div className="mt-4 border-t border-stone-100 pt-4">
                  <AddressForm initial={address} onSubmit={(next) => upsert(next)} onCancel={() => setEditingId(null)} />
                </div>
              ) : (
                <div className="mt-4 flex flex-wrap gap-2">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => setEditingId(address.id ?? null)}>
                    Edit
                  </Button>
                  {!address.isDefault ? (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void makeDefault(address.id ?? '')}>
                      Make default
                    </Button>
                  ) : null}
                  <Button size="sm" variant="danger" disabled={busy} onClick={() => void removeAddress(address.id ?? '')}>
                    Remove
                  </Button>
                </div>
              )}
            </motion.li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function AddressesPage() {
  return (
    <CommercePage>
      <RequireSignedIn title="Sign in to manage your addresses">
        <AddressesView />
      </RequireSignedIn>
    </CommercePage>
  );
}
