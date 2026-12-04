'use client';

import Link from 'next/link';
import { useAuth } from '@/lib/auth-context';
import { lastPathSegment, useBrowserLocation } from '@/features/commerce/hooks';
import { OrderDetailView } from '@/features/commerce/components/order-detail';
import { CommercePage, RequireSignedIn } from '@/features/commerce/components/commerce-page';
import { EmptyState, LoadingBlock, PageHeader } from '@/features/commerce/components/primitives';

/**
 * Static-export shell for `/order/<uuid>`: Cloudflare rewrites the path to
 * this page and the id is read from the location in the browser.
 */
export default function OrderPage() {
  return (
    <CommercePage>
      <OrderRouter />
    </CommercePage>
  );
}

function OrderRouter() {
  const { path, query } = useBrowserLocation();
  const { loading } = useAuth();
  if (loading || path === '') return <LoadingBlock label="Loading order" rows={3} />;
  const orderId = lastPathSegment(path) !== 'order' ? lastPathSegment(path) : query?.get('id') ?? null;
  return (
    <RequireSignedIn title="Sign in to view your order">
      <PageHeader eyebrow="Account" title="Order details" description="Track progress, download digital purchases, or ask the store for a return." />
      {orderId ? (
        <OrderDetailView orderId={orderId} />
      ) : (
        <EmptyState
          title="Order not found"
          description="Open this page from your orders list."
          action={
            <Link href="/orders" className="rounded-full bg-stone-950 px-5 py-2.5 text-sm font-medium text-white">
              Go to orders
            </Link>
          }
        />
      )}
    </RequireSignedIn>
  );
}
