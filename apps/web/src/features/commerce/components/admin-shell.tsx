'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { Gauge, LayoutDashboard, MessageSquareWarning, Package, ScrollText, Store, Users } from 'lucide-react';
import { useBrowserLocation } from '../hooks';
import { RequireSuperAdmin } from './commerce-page';
import { PageHeader } from './primitives';

const TABS = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard },
  { href: '/admin/stores', label: 'Stores', icon: Store },
  { href: '/admin/products', label: 'Products', icon: Package },
  { href: '/admin/moderation', label: 'Moderation', icon: MessageSquareWarning },
  { href: '/admin/users', label: 'Users', icon: Users },
  { href: '/admin/action-log', label: 'Audit log', icon: ScrollText },
  { href: '/admin/ai-usage', label: 'AI usage', icon: Gauge },
];

export function AdminShell({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { path } = useBrowserLocation();
  const current = path.replace(/\/$/, '') || '/admin';

  return (
    <RequireSuperAdmin>
      <PageHeader eyebrow="Super-admin console" title={title} description={description} actions={actions} />
      <nav
        className="mb-6 flex gap-5 overflow-x-auto border-b border-line"
        aria-label="Console sections"
      >
        {TABS.map((tab) => {
          const active = current === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative inline-flex shrink-0 items-center gap-2 pb-3 text-sm whitespace-nowrap transition-colors ${
                active ? 'font-semibold text-pine' : 'text-muted hover:text-ink'
              }`}
            >
              <tab.icon className="h-4 w-4" aria-hidden />
              {tab.label}
              {active ? (
                <span aria-hidden className="absolute right-0 -bottom-px left-0 h-[2px] bg-pine" />
              ) : null}
            </Link>
          );
        })}
      </nav>
      {children}
    </RequireSuperAdmin>
  );
}
