'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { LayoutDashboard, MessageSquareWarning, Package, Store, Users } from 'lucide-react';
import { useBrowserLocation } from '../hooks';
import { RequireSuperAdmin } from './commerce-page';
import { PageHeader } from './primitives';

const TABS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/stores', label: 'Stores', icon: Store },
  { href: '/admin/products', label: 'Products', icon: Package },
  { href: '/admin/moderation', label: 'Moderation', icon: MessageSquareWarning },
  { href: '/admin/users', label: 'Users', icon: Users },
];

export function AdminShell({ title, description, actions, children }: { title: string; description?: string; actions?: ReactNode; children: ReactNode }) {
  const { path } = useBrowserLocation();
  const current = path.replace(/\/$/, '') || '/admin';
  return (
    <RequireSuperAdmin>
      <PageHeader eyebrow="Super-admin console" title={title} description={description} actions={actions} />
      <nav className="mb-6 flex flex-wrap gap-2" aria-label="Console sections">
        {TABS.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium whitespace-nowrap shrink-0 transition ${
              current === tab.href ? 'bg-ink text-white' : 'border border-zinc-200 bg-white text-zinc-700 hover:border-zinc-400 hover:text-zinc-900'
            }`}
          >
            <tab.icon className="h-4 w-4" />
            {tab.label}
          </Link>
        ))}
      </nav>
      {children}
    </RequireSuperAdmin>
  );
}
