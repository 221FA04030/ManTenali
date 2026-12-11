import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Bell, CheckCheck, CheckCircle2, Clock3, MessageSquareWarning, RotateCcw, XCircle } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { formatRelative } from '../../../lib/format.js';
import { cn } from '../../../lib/cn.js';
import { useMarkAllNotificationsRead, useMarkNotificationRead, useNotifications } from '../api.js';
import { submissionPath } from '../../submissions/status.js';

const ICONS = {
  submission_received: { icon: Clock3, tone: 'bg-amber-100 text-amber-800' },
  submission_approved: { icon: CheckCircle2, tone: 'bg-primary-light text-primary' },
  submission_rejected: { icon: XCircle, tone: 'bg-red-100 text-red-700' },
  submission_changes_requested: { icon: MessageSquareWarning, tone: 'bg-orange-100 text-orange-800' },
  submission_suspended: { icon: XCircle, tone: 'bg-red-100 text-red-700' },
  submission_restored: { icon: RotateCcw, tone: 'bg-primary-light text-primary' },
};

/** /notifications - what happened to my submissions; each opens that submission's details. */
export default function NotificationsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const q = useNotifications();
  const read = useMarkNotificationRead();
  const readAll = useMarkAllNotificationsRead();
  const items = q.data?.pages.flatMap((p) => p.data) ?? [];
  const unread = q.data?.pages[0]?.meta?.unread ?? 0;

  const open = (n) => {
    if (!n.read) read.mutate(n.id);
    navigate(submissionPath(n.listingId));
  };

  return (
    <>
      <PageHeader
        title={t('notifications.title')}
        actions={
          unread > 0 ? (
            <Button size="sm" variant="ghost" loading={readAll.isPending} onClick={() => readAll.mutate()}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" />
              {t('notifications.readAll')}
            </Button>
          ) : null
        }
      />
      <div className="page-wide flex max-w-2xl flex-col gap-3 p-4 pb-10">
        {q.isPending ? (
          <ListSkeleton rows={4} />
        ) : q.isError ? (
          <ErrorState error={q.error} onRetry={() => q.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={Bell} title={t('notifications.empty')} body={t('notifications.emptyBody')} />
        ) : (
          <>
            <ul className="flex flex-col gap-2">
              {items.map((n) => {
                const meta = ICONS[n.type] ?? ICONS.submission_received;
                const Icon = meta.icon;
                return (
                  <li key={n.id}>
                    <button
                      type="button"
                      onClick={() => open(n)}
                      className={cn(
                        'flex w-full gap-3 rounded-2xl p-3 text-left shadow-soft ring-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                        n.read ? 'bg-white ring-black/[0.05]' : 'bg-primary-light/40 ring-primary/30',
                      )}
                    >
                      <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-full', meta.tone)}>
                        <Icon className="h-5 w-5" aria-hidden="true" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="text-[14.5px] font-bold leading-snug text-heading">
                          {t(`notifications.types.${n.type}.title`)}
                          {!n.read && <span className="sr-only"> ({t('notifications.unread')})</span>}
                        </span>
                        <span className="text-[13.5px] leading-snug text-ink">
                          {t(`notifications.types.${n.type}.body`, { category: t(`submissions.categoryLower.${n.category ?? 'product'}`) })}
                        </span>
                        {n.title && <span className="line-clamp-1 text-[12.5px] font-semibold text-meta">“{n.title}”</span>}
                        <span className="text-[12px] text-meta">{formatRelative(n.createdAt, i18n.language)}</span>
                      </span>
                      {!n.read && <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-primary" aria-hidden="true" />}
                    </button>
                  </li>
                );
              })}
            </ul>
            {q.hasNextPage && (
              <Button variant="secondary" fullWidth loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>
                {t('notifications.loadMore')}
              </Button>
            )}
          </>
        )}
      </div>
    </>
  );
}
