/**
 * Storefront motion-design system (owner 01:58 directive: "animations,
 * different unique innovative modern design" for seller storefronts).
 *
 * Layered on top of the per-section entrance animation already configured in
 * the AST (`section.animation.*`): this module adds grid-level STAGGER so
 * cards cascade in instead of one flat block, plus a hero ken-burns treatment
 * and CTA micro-interactions (see globals.css `.sb-*` utilities).
 *
 * Everything is gated on the store's theme `animationPreset` and the user's
 * `prefers-reduced-motion` setting — motion is an enhancement, never a
 * requirement (WCAG 2.3.3).
 */
import type { PageBuilderAST } from '@easyshop/shared';
import type { Variants } from 'motion/react';

type Preset = PageBuilderAST['theme']['animationPreset'];

/** Parent container variants: orchestrates a staggered cascade of children. */
export function gridParentVariants(preset: Preset, reduced: boolean | null): Variants {
  if (reduced || preset === 'none') {
    return {};
  }
  return {
    hidden: {},
    show: {
      transition: { staggerChildren: 0.07, delayChildren: 0.08 },
    },
  };
}

/** Child card variants: rise + fade + tiny scale settle (spring feel). */
export function gridChildVariants(preset: Preset, reduced: boolean | null): Variants {
  if (reduced || preset === 'none') {
    return {};
  }
  return {
    hidden: { opacity: 0, y: 18, scale: 0.985 },
    show: {
      opacity: 1,
      y: 0,
      scale: 1,
      transition: { type: 'spring', stiffness: 260, damping: 26 },
    },
  };
}

/** Viewport config shared by grid parents: animate once, early. */
export const gridViewport = { once: true, amount: 0.12 } as const;
