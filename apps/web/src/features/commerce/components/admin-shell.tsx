'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { motion, useReducedMotion } from 'motion/react';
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
  const prefersReducedMotion = useReducedMotion();
  const current = path.replace(/\/$/, '') || '/admin';

  return (
    <RequireSuperAdmin>
      <PageHeader eyebrow="Super-admin console" title={title} description={description} actions={actions} />
      <nav
        className="mb-6 flex gap-6 overflow-x-auto border-b border-zinc-200"
        aria-label="Console sections"
      >
        {TABS.map((tab) => {
          const active = current === tab.href;
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={`relative inline-flex shrink-0 items-center gap-2 pb-3 text-sm font-medium whitespace-nowrap transition-colors ${
                active ? 'text-zinc-950' : 'text-zinc-500 hover:text-zinc-900'
              }`}
            >
              <tab.icon className={`h-4 w-4 ${active ? 'text-accent' : ''}`} aria-hidden />
              {tab.label}
              {active ? (
                <motion.span
                  layoutId={prefersReducedMotion ? undefined : 'admin-shell-underline'}
                  className="absolute right-0 -bottom-px left-0 h-0.5 bg-accent"
                  transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                />
              ) : null}
            </Link>
          );
        })}
      </nav>
      {children}
    </RequireSuperAdmin>
  );
}
