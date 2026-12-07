import type { ReactNode } from 'react';

/**
 * Page transition (motion system v2).
 *
 * `template.tsx` re-mounts on every navigation, so this wrapper gives the
 * whole marketplace a subtle, consistent enter transition — the 180ms ink
 * fade keeps it restrained (DESIGN.md: motion is feedback, not decoration).
 *
 * Layouts (auth state, providers, header/footer) live in layout.tsx and do
 * NOT remount, so this adds no re-fetch or state loss — only the visual
 * wrapper replays. Honors prefers-reduced-motion via the globals.css
 * kill-switch (transition collapses to instant).
 */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="page-fade">{children}</div>;
}
