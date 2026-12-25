import type { SellerAIPlannedMutation } from '@easyshop/shared';
import { PLANNED_KIND_LABEL } from './seller-ai-confirm-helpers';

/**
 * The planned-mutations list of the Seller AI confirm gate (register
 * AI-06, slices 2-3) — extracted from the SellerGrowthAndAiModules chat
 * panel so the Visual Website Editor's inline AI Assist trigger renders
 * the EXACT same badge/summary contract. Badge labels come from the
 * shared-shape PLANNED_KIND_LABEL map (compiler-enforced per kind), so
 * both surfaces stay token-identical with the mobile SellerAIConfirmSheet.
 */
export function SellerAiPlannedMutationList({ planned }: { planned: SellerAIPlannedMutation[] }) {
  return (
    <ul className="space-y-1.5">
      {planned.map((m, i) => (
        <li
          key={`${m.kind}-${i}`}
          className="flex items-start gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5"
        >
          <span className="mt-0.5 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-zinc-700">
            {PLANNED_KIND_LABEL[m.kind] ?? m.kind}
          </span>
          <span className="flex-1 text-[11px] leading-relaxed text-zinc-700">{m.summary}</span>
        </li>
      ))}
    </ul>
  );
}
