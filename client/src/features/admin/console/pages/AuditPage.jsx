import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { can } from '../../../auth/access.js';
import { PageHeader } from '../../../../components/ui/Header.jsx';
import { ErrorState } from '../../../../components/ui/ErrorState.jsx';
import { Pagination } from '../../../../components/ui/Pagination.jsx';
import { cn } from '../../../../lib/cn.js';
import { useAdminAudit, useModerationAudit, useRoles } from '../api.js';
import { DataTable, Panel, RoleBadge, fmtDateTime, selectCls } from '../ui.jsx';

const ACTIONS = ['user.role_change', 'user.suspend', 'user.reactivate', 'user.delete', 'role.create', 'role.update', 'role.delete'];
const MOD_TYPES = ['business', 'offer', 'event', 'news', 'post', 'comment', 'review', 'listing', 'category'];

/** What changed, in words: "Role: User → Moderator", "Suspended", "Permissions: +2 −1". */
export function AuditChange({ entry: e, roles }) {
  const { t } = useTranslation();
  const name = (k) => roles?.find((r) => r.key === k)?.name ?? k;
  let detail = null;
  if (e.action === 'user.role_change' && (e.before?.role || e.after?.role)) {
    detail = (
      <span className="inline-flex flex-wrap items-center gap-1">
        <RoleBadge role={e.before?.role} name={name(e.before?.role)} />
        <ArrowRight className="h-3.5 w-3.5 text-meta" aria-label={t('console.audit.to')} />
        <RoleBadge role={e.after?.role} name={name(e.after?.role)} />
      </span>
    );
  } else if (e.action === 'role.update' && e.before && e.after) {
    const added = (e.after.permissions ?? []).filter((p) => !(e.before.permissions ?? []).includes(p));
    const removed = (e.before.permissions ?? []).filter((p) => !(e.after.permissions ?? []).includes(p));
    detail = (
      <span className="text-[12.5px] text-meta">
        {added.length > 0 && <span className="text-[rgb(var(--mt-success))]">+{added.join(', +')} </span>}
        {removed.length > 0 && <span className="text-[rgb(var(--mt-error))]">−{removed.join(', −')}</span>}
        {!added.length && !removed.length && t('console.audit.detailsOnly')}
      </span>
    );
  } else if ((e.action === 'role.create' || e.action === 'role.delete') && (e.after?.permissions || e.before?.permissions)) {
    detail = <span className="text-[12.5px] text-meta">{t('console.audit.permCount', { count: (e.after ?? e.before).permissions.length })}</span>;
  } else if (e.action === 'user.delete' && e.after?.removed) {
    detail = <span className="text-[12.5px] text-meta">{t('console.audit.removedWith', e.after.removed)}</span>;
  }
  return (
    <div className="text-[13.5px] text-heading">
      <span className="font-semibold">{t(`console.auditActions.${e.action}`)}</span>
      {detail && <div className="mt-1">{detail}</div>}
    </div>
  );
}

function AccessLog() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const action = ACTIONS.includes(params.get('action')) ? params.get('action') : undefined;
  const page = Number(params.get('page')) || 1;
  const q = useAdminAudit({ action, page, limit: 25 });
  const roles = useRoles();
  const items = q.data?.data ?? [];
  const meta = q.data?.meta;
  const set = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  return (
    <Panel bodyClassName="p-0">
      <div className="flex flex-wrap items-end gap-2 border-b border-[#EDEFF5] p-3">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
          {t('console.audit.action')}
          <select className={selectCls} value={action ?? ''} onChange={(e) => set('action', e.target.value)}>
            <option value="">{t('console.audit.allActions')}</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {t(`console.auditActions.${a}`)}
              </option>
            ))}
          </select>
        </label>
        <p className="ml-auto max-w-md text-[12.5px] text-meta">{t('console.audit.note')}</p>
      </div>
      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : items.length === 0 && !q.isPending ? (
        <p className="px-4 py-10 text-center text-[14px] text-meta">{t('console.audit.none')}</p>
      ) : (
        <DataTable
          caption={t('console.audit.accessTab')}
          head={[
            { label: t('console.audit.when') },
            { label: t('console.audit.who') },
            { label: t('console.audit.what') },
            { label: t('console.audit.target') },
            { label: t('console.audit.result') },
          ]}
        >
          {items.map((e) => (
            <tr key={e.id} className="align-top">
              <td className="whitespace-nowrap px-4 py-2.5 text-meta">{fmtDateTime(e.createdAt, i18n.language)}</td>
              <td className="px-4 py-2.5">
                <span className="block font-medium text-heading">{e.actor.name ?? '—'}</span>
                {e.actor.role && <span className="text-[12px] text-meta">{roles.data?.find((r) => r.key === e.actor.role)?.name ?? e.actor.role}</span>}
              </td>
              <td className="px-4 py-2.5">
                <AuditChange entry={e} roles={roles.data} />
                {e.note && <p className="mt-1 text-[12.5px] text-meta">“{e.note}”</p>}
              </td>
              <td className="px-4 py-2.5">
                {e.targetType === 'user' ? (
                  <Link to={`/admin/users/${e.targetId}`} className="text-primary hover:underline">
                    {e.targetLabel ?? e.targetId}
                  </Link>
                ) : (
                  <Link to="/admin/roles" className="text-primary hover:underline">
                    {e.targetLabel ?? e.targetId}
                  </Link>
                )}
              </td>
              <td className="px-4 py-2.5">
                <span
                  className={cn(
                    'inline-flex h-[22px] items-center rounded px-1.5 text-[12px] font-semibold',
                    e.result === 'success' ? 'bg-[rgb(var(--mt-success)/0.1)] text-[rgb(var(--mt-success))]' : 'bg-[rgb(var(--mt-error)/0.1)] text-[rgb(var(--mt-error))]',
                  )}
                >
                  {e.result === 'success' ? t('console.audit.done') : t('console.audit.denied')}
                </span>
              </td>
            </tr>
          ))}
        </DataTable>
      )}
      {meta && meta.totalPages > 1 && (
        <div className="border-t border-[#EDEFF5] p-3">
          <Pagination page={page} totalPages={meta.totalPages} onChange={(p) => set('page', String(p))} />
        </div>
      )}
    </Panel>
  );
}

function ModerationLog() {
  const { t, i18n } = useTranslation();
  const [params, setParams] = useSearchParams();
  const contentType = MOD_TYPES.includes(params.get('type')) ? params.get('type') : undefined;
  const page = Number(params.get('page')) || 1;
  const q = useModerationAudit({ contentType, page, limit: 25 });
  const items = q.data?.data ?? [];
  const meta = q.data?.meta;
  const set = (k, v) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v);
    else next.delete(k);
    if (k !== 'page') next.delete('page');
    setParams(next, { replace: true });
  };
  return (
    <Panel bodyClassName="p-0">
      <div className="flex flex-wrap items-end gap-2 border-b border-[#EDEFF5] p-3">
        <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
          {t('console.audit.contentType')}
          <select className={selectCls} value={contentType ?? ''} onChange={(e) => set('type', e.target.value)}>
            <option value="">{t('console.audit.allTypes')}</option>
            {MOD_TYPES.map((m) => (
              <option key={m} value={m}>
                {t(`console.contentTypes.${m}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {q.isError ? (
        <ErrorState onRetry={() => q.refetch()} />
      ) : items.length === 0 && !q.isPending ? (
        <p className="px-4 py-10 text-center text-[14px] text-meta">{t('console.audit.none')}</p>
      ) : (
        <DataTable
          caption={t('console.audit.moderationTab')}
          head={[{ label: t('console.audit.when') }, { label: t('console.audit.who') }, { label: t('console.audit.what') }, { label: t('console.audit.content') }, { label: t('console.audit.reason') }]}
        >
          {items.map((m) => (
            <tr key={m.id} className="align-top">
              <td className="whitespace-nowrap px-4 py-2.5 text-meta">{fmtDateTime(m.createdAt, i18n.language)}</td>
              <td className="px-4 py-2.5 font-medium text-heading">{m.admin ?? '—'}</td>
              <td className="px-4 py-2.5">
                <span className="font-semibold text-heading">{t(`console.modActions.${m.action}`)}</span>
                {m.source === 'report' && <span className="ml-1 text-[12px] text-meta">· {t('console.audit.fromReport')}</span>}
              </td>
              <td className="px-4 py-2.5">
                <span className="block text-heading">{m.title ?? '—'}</span>
                <span className="text-[12px] text-meta">{t(`console.contentTypes.${m.contentType}`)}</span>
              </td>
              <td className="px-4 py-2.5 text-meta">{m.reason ?? '—'}</td>
            </tr>
          ))}
        </DataTable>
      )}
      {meta && meta.totalPages > 1 && (
        <div className="border-t border-[#EDEFF5] p-3">
          <Pagination page={page} totalPages={meta.totalPages} onChange={(p) => set('page', String(p))} />
        </div>
      )}
    </Panel>
  );
}

/** The two logs side by side as tabs: access changes (audit.view) and content moderation (moderation.manage). */
export default function AuditPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const tabs = [can(user, 'audit.view') && 'access', can(user, 'moderation.manage') && 'moderation'].filter(Boolean);
  const view = tabs.includes(params.get('view')) ? params.get('view') : tabs[0];
  return (
    <>
      <PageHeader title={t('console.nav.activity')} subtitle={t('console.audit.subtitle')} />
      {tabs.length > 1 && (
        <div role="tablist" aria-label={t('console.nav.activity')} className="mb-4 flex gap-1 border-b border-[#E4E7F0]">
          {tabs.map((v) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={view === v}
              onClick={() => setParams(v === tabs[0] ? {} : { view: v }, { replace: true })}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-[13.5px] font-semibold',
                view === v ? 'border-primary text-primary' : 'border-transparent text-meta hover:text-heading',
              )}
            >
              {t(v === 'access' ? 'console.audit.accessTab' : 'console.audit.moderationTab')}
            </button>
          ))}
        </div>
      )}
      {view === 'access' ? <AccessLog /> : <ModerationLog />}
    </>
  );
}
