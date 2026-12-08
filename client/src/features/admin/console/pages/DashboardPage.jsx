import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { can } from '../../../auth/access.js';
import { PageHeader } from '../../../../components/ui/Header.jsx';
import { PageLoader } from '../../../../components/ui/GreenAppleLoader.jsx';
import { ErrorState } from '../../../../components/ui/ErrorState.jsx';
import { cn } from '../../../../lib/cn.js';
import { useOverview } from '../api.js';
import { Avatar, Panel, RoleBadge, TrendChart, fmtAgo, fmtDateTime, fmtNumber } from '../ui.jsx';

const RANGES = [7, 30, 90];

/** One figure in the metrics strip: label, number, optional context line. */
function Metric({ label, value, note, to, tone }) {
  const { i18n } = useTranslation();
  const body = (
    <>
      <p className="text-[12.5px] text-meta">{label}</p>
      <p className={cn('mt-1 font-display text-[22px] font-bold tabular-nums leading-none', tone === 'alert' && value > 0 ? 'text-[rgb(var(--mt-error))]' : 'text-heading')}>
        {fmtNumber(value, i18n.language)}
      </p>
      {note && <p className="mt-1 text-[12px] text-meta">{note}</p>}
    </>
  );
  const cls = 'block px-4 py-3.5';
  return to ? (
    <Link to={to} className={cn(cls, 'hover:bg-[#FAFBFD] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary')}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/**
 * The operational dashboard: what needs attention first, then the state of
 * the app in real counts, then 7/30/90-day trends and recent activity.
 */
/** Where each kind of recently added content is managed in the console. */
const CONTENT_LINK = {
  listing: () => '/admin/marketplace',
  event: (c) => `/admin/events/${c.id}/edit`,
  business: () => '/admin/businesses',
  offer: () => '/admin/moderation?type=offer',
};

export default function DashboardPage() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const [days, setDays] = useState(30);
  const q = useOverview(days);
  const lang = i18n.language;

  if (q.isPending) return <PageLoader />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  const { counts: c, queues, trends, recent } = q.data;

  const waiting = [
    { key: 'reports', n: queues.reportsOpen, to: '/admin/reports', perm: 'reports.manage' },
    { key: 'listings', n: queues.listingsPending, to: '/admin/marketplace', perm: 'marketplace.manage' },
    { key: 'events', n: queues.eventsPending, to: '/admin/event-submissions', perm: 'events.manage' },
    { key: 'businesses', n: queues.businessesPending, to: '/admin/submissions', perm: 'businesses.manage' },
  ].filter((w) => w.n !== null && can(user, w.perm));
  const firstName = user?.name?.split(/\s+/)[0];

  return (
    <>
      <PageHeader
        title={t('console.dashboard.title', { name: firstName })}
        subtitle={t('console.dashboard.updated', { time: fmtDateTime(q.data.generatedAt, lang) })}
        actions={
          <div role="group" aria-label={t('console.dashboard.range')} className="flex rounded-md border border-line bg-white p-0.5">
            {RANGES.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={days === d}
                onClick={() => setDays(d)}
                className={cn('h-8 rounded px-3 text-[13px] font-semibold', days === d ? 'bg-primary text-white' : 'text-meta hover:text-heading')}
              >
                {t('console.dashboard.days', { count: d })}
              </button>
            ))}
          </div>
        }
      />

      {/* Needs attention: the queues this person can act on. */}
      {waiting.length > 0 && (
        <div className="mb-5 grid grid-cols-2 gap-2 xl:grid-cols-4">
          {waiting.map((w) => (
            <Link
              key={w.key}
              to={w.to}
              className="group flex items-center justify-between rounded-lg border border-[#E4E7F0] bg-white px-4 py-3 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span>
                <span className="block text-[13px] text-meta">{t(`console.notifications.${w.key}`)}</span>
                <span className={cn('font-display text-[20px] font-bold tabular-nums', w.n > 0 ? 'text-heading' : 'text-meta')}>{fmtNumber(w.n, lang)}</span>
              </span>
              <ArrowRight className="h-4 w-4 text-meta transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
            </Link>
          ))}
        </div>
      )}

      {/* The app in numbers: one strip, not a wall of cards. */}
      <Panel title={t('console.dashboard.numbers')} bodyClassName="p-0">
        <div
          className={cn(
            'grid grid-cols-2 divide-x divide-y divide-[#EDEFF5] [&>*]:border-[#EDEFF5]',
            // 10 figures fill 5 columns; without the report and suspension figures, 8 fill 4.
            c.reportsOpen !== null || c.usersSuspended !== null ? 'sm:grid-cols-3 lg:grid-cols-5' : 'sm:grid-cols-4',
          )}
        >
          <Metric label={t('console.metrics.usersTotal')} value={c.usersTotal} note={t('console.metrics.newWeek', { count: c.usersNew7 })} to={can(user, 'users.view') ? '/admin/users' : undefined} />
          <Metric label={t('console.metrics.usersActive')} value={c.usersActive} note={t('console.metrics.last30')} />
          <Metric label={t('console.metrics.usersNew')} value={c.usersNew30} note={t('console.metrics.last30')} />
          {c.usersSuspended !== null && <Metric label={t('console.metrics.suspended')} value={c.usersSuspended} to="/admin/users?status=blocked" />}
          {c.reportsOpen !== null && <Metric label={t('console.metrics.reportsOpen')} value={c.reportsOpen} tone="alert" to="/admin/reports" />}
          <Metric label={t('console.metrics.posts')} value={c.posts} />
          <Metric label={t('console.metrics.listings')} value={c.listings} />
          <Metric label={t('console.metrics.news')} value={c.newsPublished} />
          <Metric label={t('console.metrics.events')} value={c.eventsUpcoming} />
          <Metric label={t('console.metrics.offers')} value={c.offersActive} />
        </div>
      </Panel>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Panel title={t('console.dashboard.registrations')} className={trends.reports ? 'lg:col-span-2' : 'lg:col-span-3'}>
          <TrendChart data={trends.registrations} label={t('console.dashboard.perDay', { count: days })} height={150} />
        </Panel>
        {trends.reports && (
          <Panel title={t('console.dashboard.reports')}>
            <TrendChart data={trends.reports} label={t('console.dashboard.perDay', { count: days })} color="rgb(var(--mt-error))" height={150} />
          </Panel>
        )}
        <Panel title={t('console.dashboard.posts')}>
          <TrendChart data={trends.posts} label={t('console.dashboard.perDay', { count: days })} color="rgb(var(--mt-secondary))" />
        </Panel>
        <Panel title={t('console.dashboard.listings')}>
          <TrendChart data={trends.listings} label={t('console.dashboard.perDay', { count: days })} color="rgb(var(--mt-copper))" />
        </Panel>
        <Panel title={t('console.dashboard.latestPosts')} bodyClassName="p-0">
          {recent.posts.length === 0 ? (
            <p className="p-4 text-[13.5px] text-meta">{t('console.empty')}</p>
          ) : (
            <ul className="divide-y divide-[#F0F2F7]">
              {recent.posts.map((p) => (
                <li key={p.id}>
                  <Link to={`/community/${p.id}`} className="block px-4 py-2.5 hover:bg-[#FAFBFD]">
                    <p className="line-clamp-1 text-[13.5px] text-heading">{p.text}</p>
                    <p className="text-[12px] text-meta">{fmtAgo(p.createdAt, lang)}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        {can(user, 'users.view') && (
          <Panel
            title={t('console.dashboard.newPeople')}
            action={<Link to="/admin/users" className="-my-2 inline-flex min-h-tap items-center text-[13px] font-semibold text-primary hover:underline">{t('console.viewAll')}</Link>}
            bodyClassName="p-0"
          >
            <ul className="divide-y divide-[#F0F2F7]">
              {recent.registrations.map((u) => (
                <li key={u.id}>
                  <Link to={`/admin/users/${u.id}`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-[#FAFBFD]">
                    <Avatar name={u.name} src={u.avatarUrl} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13.5px] font-medium text-heading">{u.name}</span>
                      <span className="block truncate text-[12px] text-meta">{u.email}</span>
                    </span>
                    <span className="shrink-0 text-[12px] text-meta">{fmtAgo(u.createdAt, lang)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {recent.content?.length > 0 && (
          <Panel title={t('console.dashboard.recentContent')} bodyClassName="p-0">
            <ul className="divide-y divide-[#F0F2F7]">
              {recent.content.map((c) => (
                <li key={`${c.type}-${c.id}`}>
                  <Link to={CONTENT_LINK[c.type](c)} className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[#F7F8FC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
                    <span className="min-w-0">
                      <span className="block truncate text-[13.5px] font-semibold text-heading">{c.title}</span>
                      <span className="text-[12px] text-meta">
                        {t(`console.contentTypes.${c.type}`)} · {fmtAgo(c.createdAt, lang)}
                      </span>
                    </span>
                    <span className="shrink-0 rounded-md bg-[#F0F2F7] px-1.5 py-0.5 text-[11px] font-semibold text-meta">{c.status}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Panel>
        )}
        {can(user, 'moderation.manage') && (
          <Panel
            title={t('console.dashboard.moderation')}
            action={<Link to="/admin/audit?view=moderation" className="-my-2 inline-flex min-h-tap items-center text-[13px] font-semibold text-primary hover:underline">{t('console.viewAll')}</Link>}
            bodyClassName="p-0"
          >
            {recent.moderation.length === 0 ? (
              <p className="p-4 text-[13.5px] text-meta">{t('console.empty')}</p>
            ) : (
              <ul className="divide-y divide-[#F0F2F7]">
                {recent.moderation.map((m) => (
                  <li key={m.id} className="px-4 py-2.5">
                    <p className="text-[13.5px] text-heading">
                      <span className="font-semibold">{t(`console.modActions.${m.action}`)}</span> · {m.title ?? t(`console.contentTypes.${m.contentType}`)}
                    </p>
                    <p className="text-[12px] text-meta">
                      {m.by} · {fmtAgo(m.createdAt, lang)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
        {can(user, 'audit.view') && (
          <Panel
            title={t('console.dashboard.accessChanges')}
            action={<Link to="/admin/audit" className="-my-2 inline-flex min-h-tap items-center text-[13px] font-semibold text-primary hover:underline">{t('console.viewAll')}</Link>}
            bodyClassName="p-0"
          >
            {recent.adminChanges.length === 0 ? (
              <p className="p-4 text-[13.5px] text-meta">{t('console.empty')}</p>
            ) : (
              <ul className="divide-y divide-[#F0F2F7]">
                {recent.adminChanges.map((a) => (
                  <li key={a.id} className="px-4 py-2.5">
                    <p className="text-[13.5px] text-heading">
                      <span className="font-semibold">{t(`console.auditActions.${a.action}`)}</span> · {a.targetLabel?.replace(/ <.*>$/, '')}
                      {a.after?.role && (
                        <>
                          {' '}
                          → <RoleBadge role={a.after.role} />
                        </>
                      )}
                    </p>
                    <p className="text-[12px] text-meta">
                      {a.actorName} · {fmtAgo(a.createdAt, lang)}
                      {a.result === 'denied' && <span className="ml-1 font-semibold text-[rgb(var(--mt-error))]">· {t('console.audit.denied')}</span>}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        )}
      </div>
    </>
  );
}
