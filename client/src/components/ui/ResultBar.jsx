import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn.js';

/**
 * The row above every feature's results: the count on the left ("12 results",
 * or a heading), the list's own controls (sort, filters) on the right. Thin
 * dividers instead of a card. Shows nothing for the count while loading.
 */
export function ResultBar({ count, label, loading, children, className }) {
  const { t } = useTranslation();
  const text = label ?? (count !== undefined ? t('feature.common.results', { count }) : '');
  return (
    <div className={cn('-mx-4 flex min-h-[44px] items-center justify-between gap-3 border-y border-line px-4', className)}>
      <p className="min-w-0 truncate text-[12px] font-bold uppercase tracking-wide text-label" aria-live="polite">
        {loading ? '' : text}
      </p>
      {children && <div className="flex shrink-0 items-center gap-1">{children}</div>}
    </div>
  );
}
