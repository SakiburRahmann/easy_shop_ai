'use client';

import React, { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { SellerStudioShell, type SellerTab } from '@/components/seller/SellerStudioShell';

function SellerPageInner() {
  const searchParams = useSearchParams();
  const storeId = searchParams.get('storeId') ?? undefined;
  const tab = (searchParams.get('tab') as SellerTab | null) ?? 'home';
  const demoMode = searchParams.get('demo') === '1';

  return <SellerStudioShell initialStoreId={storeId} initialTab={tab} demoMode={demoMode} />;
}

export default function SellerDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
          Loading Seller Studio...
        </div>
      }
    >
      <SellerPageInner />
    </Suspense>
  );
}
