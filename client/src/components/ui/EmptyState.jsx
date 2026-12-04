import { Inbox } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../lib/cn.js';

/**
 * Compact, contextual empty state: a small icon, a short heading, one line and
 * at most one action. No big card - it sits in the list's place. Only for an
 * empty result; loading and errors have their own states.
 */
export function EmptyState({ icon: Icon = Inbox, title, body, action, className }) {
  const { t } = useTranslation();
  const text = body === undefined ? t('states.emptyBody') : body; // null: no line
  return (
    <div role="status" className={cn('flex flex-col items-center gap-1.5 px-6 py-8 text-center', className)}>
      <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-primary-light text-primary">
        <Icon className="h-5 w-5" aria-hidden="true" />
      </span>
      <h2 className="text-[15px] font-bold text-heading">{title ?? t('states.emptyTitle')}</h2>
      {text && <p className="max-w-xs text-[13px] leading-snug text-meta">{text}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
