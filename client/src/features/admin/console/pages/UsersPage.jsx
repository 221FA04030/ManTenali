import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Search, X } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { can } from '../../../auth/access.js';
import { PageHeader } from '../../../../components/ui/Header.jsx';
import { ErrorState } from '../../../../components/ui/ErrorState.jsx';
import { Pagination } from '../../../../components/ui/Pagination.jsx';
import { useToast } from '../../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../../lib/apiClient.js';
import { useConsoleUsers, useRoles, useUpdateUser } from '../api.js';
import { Avatar, ConfirmDialog, DataTable, Panel, RoleBadge, StatusBadge, fmtAgo, fmtDate, fmtNumber, inputCls, selectCls } from '../ui.jsx';

const SORTS = ['newest', 'oldest', 'name', 'active'];
const FILTERS = ['q', 'role', 'status', 'joinedFrom', 'joinedTo', 'sort'];

/**
 * All users: search, filter by role / status / joining date, sort, page, and
 * suspend or reactivate (with a confirmation and an optional reason). The
 * server decides who may change whom; refusals are shown in the dialog.
 */
export default function UsersPage() {
  const { t, i18n } = useTranslation();
  const { user: me } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const lang = i18n.language;
  const query = Object.fromEntries(FILTERS.map((k) => [k, params.get(k) || undefined]));
  const page = Number(params.get('page')) || 1;
  const usersQ = useConsoleUsers({ ...query, page, limit: 20 });
  const roles = useRoles();
  const roleName = (key) => roles.data?.find((r) => r.key === key)?.name ?? key;
  const [text, setText] = useState(query.q ?? '');
  const [pending, setPending] = useState(null); // { user, status }
  const [dialogError, setDialogError] = useState(null);
  const mayManage = can(me, 'users.manage');

  useEffect(() => setText(params.get('q') ?? ''), [params]);

  const set = (changes) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) (v ? next.set(k, v) : next.delete(k));
    if (!('page' in changes)) next.delete('page');
    setParams(next, { replace: true });
  };

  const update = useUpdateUser({
    onSuccess: (u) => {
      toast.success(t(u.status === 'blocked' ? 'console.users.suspended' : 'console.users.reactivated'), { description: u.name });
      setPending(null);
    },
    onError: (err) => setDialogError(err.message && err.status === 403 ? err.message : t(errorMessageKey(err))),
  });

  const items = usersQ.data?.data ?? [];
  const meta = usersQ.data?.meta;
  const filtered = FILTERS.some((k) => k !== 'sort' && query[k]);
  const suspendedView = query.status === 'blocked';

  return (
    <>
      <PageHeader
        title={suspendedView ? t('console.nav.suspended') : t('console.nav.users')}
        subtitle={meta ? t('console.users.count', { count: meta.total, n: fmtNumber(meta.total, lang) }) : undefined}
      />
      <Panel bodyClassName="p-0">
        {/* Filters */}
        <div className="flex flex-wrap items-end gap-2 border-b border-[#EDEFF5] p-3">
          <form
            role="search"
            className="relative min-w-[200px] flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              set({ q: text.trim() || undefined });
            }}
          >
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-meta" aria-hidden="true" />
            <input
              type="search"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={t('console.users.search')}
              aria-label={t('console.users.search')}
              className={`${inputCls} w-full pl-8`}
            />
          </form>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
            {t('console.users.role')}
            <select className={selectCls} value={query.role ?? ''} onChange={(e) => set({ role: e.target.value })}>
              <option value="">{t('console.users.allRoles')}</option>
              {(roles.data ?? []).map((r) => (
                <option key={r.key} value={r.key}>
                  {r.name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
            {t('console.users.status')}
            <select className={selectCls} value={query.status ?? ''} onChange={(e) => set({ status: e.target.value })}>
              <option value="">{t('console.users.allStatuses')}</option>
              <option value="active">{t('console.status.active')}</option>
              <option value="blocked">{t('console.status.suspended')}</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
            {t('console.users.joinedFrom')}
            <input type="date" className={selectCls} value={query.joinedFrom ?? ''} max={query.joinedTo} onChange={(e) => set({ joinedFrom: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
            {t('console.users.joinedTo')}
            <input type="date" className={selectCls} value={query.joinedTo ?? ''} min={query.joinedFrom} onChange={(e) => set({ joinedTo: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-[12px] font-medium text-meta">
            {t('console.users.sort')}
            <select className={selectCls} value={query.sort ?? 'newest'} onChange={(e) => set({ sort: e.target.value === 'newest' ? undefined : e.target.value })}>
              {SORTS.map((s) => (
                <option key={s} value={s}>
                  {t(`console.users.sorts.${s}`)}
                </option>
              ))}
            </select>
          </label>
          {filtered && (
            <button type="button" onClick={() => setParams({}, { replace: true })} className="flex h-9 items-center gap-1 rounded-md px-2.5 text-[13px] font-semibold text-primary hover:bg-primary-light">
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              {t('console.clearFilters')}
            </button>
          )}
        </div>

        {usersQ.isError ? (
          <ErrorState onRetry={() => usersQ.refetch()} />
        ) : items.length === 0 && !usersQ.isPending ? (
          <p className="px-4 py-10 text-center text-[14px] text-meta">{t('console.users.none')}</p>
        ) : (
          <>
            {/* Wide screens: a table. */}
            <div className="hidden md:block" aria-busy={usersQ.isFetching}>
              <DataTable
                caption={t('console.nav.users')}
                head={[
                  { label: t('console.users.person') },
                  { label: t('console.users.role') },
                  { label: t('console.users.status') },
                  { label: t('console.users.joined') },
                  { label: t('console.users.lastActive') },
                  { label: <span className="sr-only">{t('console.users.actions')}</span>, className: 'text-right' },
                ]}
              >
                {items.map((u) => (
                  <tr key={u.id} className="cursor-pointer" onClick={(e) => !e.target.closest('a,button') && navigate(`/admin/users/${u.id}`)}>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-3">
                        <Avatar name={u.name} src={u.avatarUrl} />
                        <div className="min-w-0">
                          <Link to={`/admin/users/${u.id}`} className="block truncate font-medium text-heading hover:underline">
                            {u.name}
                          </Link>
                          <span className="block truncate text-[12.5px] text-meta">{u.email ?? '—'}</span>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <RoleBadge role={u.role} name={roleName(u.role)} />
                    </td>
                    <td className="px-4 py-2.5">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-meta">{fmtDate(u.createdAt, lang)}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-meta">{u.lastActiveAt ? fmtAgo(u.lastActiveAt, lang) : t('console.users.never')}</td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right">
                      <Link to={`/admin/users/${u.id}`} className="rounded-md px-2 py-1 text-[13px] font-semibold text-primary hover:bg-primary-light">
                        {t('console.users.view')}
                      </Link>
                      {mayManage && u.id !== me.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setDialogError(null);
                            setPending({ user: u, status: u.status === 'blocked' ? 'active' : 'blocked' });
                          }}
                          className={`ml-1 rounded-md px-2 py-1 text-[13px] font-semibold ${u.status === 'blocked' ? 'text-secondary-text hover:bg-secondary/10' : 'text-[rgb(var(--mt-error))] hover:bg-red-50'}`}
                        >
                          {u.status === 'blocked' ? t('console.users.reactivate') : t('console.users.suspend')}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </DataTable>
            </div>
            {/* Phones: a list. */}
            <ul className="divide-y divide-[#F0F2F7] md:hidden">
              {items.map((u) => (
                <li key={u.id}>
                  <Link to={`/admin/users/${u.id}`} className="flex items-center gap-3 px-3 py-3 active:bg-gray-50">
                    <Avatar name={u.name} src={u.avatarUrl} size={36} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[14px] font-medium text-heading">{u.name}</span>
                      <span className="block truncate text-[12.5px] text-meta">{u.email ?? '—'}</span>
                      <span className="mt-1 flex items-center gap-2">
                        <RoleBadge role={u.role} name={roleName(u.role)} />
                        <StatusBadge status={u.status} />
                      </span>
                    </span>
                    <span className="shrink-0 text-right text-[12px] text-meta">{fmtDate(u.createdAt, lang)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        {meta && meta.totalPages > 1 && (
          <div className="border-t border-[#EDEFF5] p-3">
            <Pagination page={page} totalPages={meta.totalPages} onChange={(p) => set({ page: String(p) })} />
          </div>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.status === 'blocked' ? t('console.users.suspendTitle', { name: pending?.user.name }) : t('console.users.reactivateTitle', { name: pending?.user.name })}
        confirmLabel={pending?.status === 'blocked' ? t('console.users.suspend') : t('console.users.reactivate')}
        tone={pending?.status === 'blocked' ? 'danger' : 'primary'}
        reason
        pending={update.isPending}
        error={dialogError}
        onClose={() => setPending(null)}
        onConfirm={(reason) => update.mutate({ id: pending.user.id, status: pending.status, reason: reason || undefined })}
      >
        {pending?.status === 'blocked' ? t('console.users.suspendBody') : t('console.users.reactivateBody')}
      </ConfirmDialog>
    </>
  );
}
