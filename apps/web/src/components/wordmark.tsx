import Link from 'next/link';
import { cx } from '@/lib/utils';

/**
 * EasyShop wordmark: a serif "e" seal, the name in Fraunces, and a vermilion
 * full stop. Used in the header, footer and seller studio.
 */
export function Wordmark({
  className,
  tone = 'dark',
}: {
  className?: string;
  /** `dark` = ink wordmark for light surfaces; `light` = paper wordmark for dark surfaces. */
  tone?: 'dark' | 'light';
}) {
  const light = tone === 'light';
  return (
    <Link
      href="/"
      className={cx(
        'group inline-flex items-center gap-2 whitespace-nowrap leading-none',
        light ? 'text-paper' : 'text-ink',
        className,
      )}
      aria-label="EasyShop AI home"
    >
      <span
        className={cx(
          'flex h-9 w-9 items-center justify-center rounded-full font-display text-[21px] italic leading-none transition-transform duration-300 group-hover:-rotate-6',
          light ? 'bg-paper text-ink' : 'bg-ink text-paper',
        )}
        aria-hidden
      >
        e
      </span>
      <span className="flex items-baseline font-display text-[25px] font-semibold leading-none tracking-[-0.03em]">
        easyshop
        <span className="ml-0.5 h-[7px] w-[7px] rounded-full bg-ember" aria-hidden />
      </span>
    </Link>
  );
}
