import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, Check, Minus, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { can } from '../../../auth/access.js';
import { PageHeader } from '../../../../components/ui/Header.jsx';
import { PageLoader } from '../../../../components/ui/GreenAppleLoader.jsx';
import { ErrorState } from '../../../../components/ui/ErrorState.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { useToast } from '../../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../../lib/apiClient.js';
import { cn } from '../../../../lib/cn.js';
import { useConsoleUser, useRemoveUser, useRoles, useUpdateUser } from '../api.js';
import { Avatar, ConfirmDialog, Panel, RoleBadge, StatusBadge, fmtAgo, fmtDate, fmtDateTime, fmtNumber, selectCls } from '../ui.jsx';
import { AuditChange } from './AuditPage.jsx';

const within = (perms, mine) => perms.every((p) => mine.includes(p));

/**
 * Change someone's role: choose a role, see exactly which permissions they
 * gain and lose, then confirm. Only roles within your own permissions are
 * offered (the server enforces the same rule and logs every attempt).
 */
function RoleAssignment({ account, roles, onDone }) {
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const toast = useToast();
  const current = roles.find((r) => r.key === account.role);
  const [choice, setChoice] = useState(account.role);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  const self = me.id === account.id;
  const aboveMe = current && !within(current.permissions, me.permissions);
  const offered = roles.filter((r) => within(r.permissions, me.permissions));
  const next = roles.find((r) => r.key === choice);
  const gained = next ? next.permissions.filter((p) => !current?.permissions.includes(p)) : [];
  const lost = next && current ? current.permissions.filter((p) => !next.permissions.includes(p)) : [];
  const update = useUpdateUser({
    onSuccess: (u) => {
      toast.success(t('console.roles.assigned'), { description: t('console.roles.assignedDesc', { name: u.name, role: next?.name }) });
      setConfirming(false);
      onDone?.();
    },
    onError: (err) => setError(err.status === 403 && err.message ? err.message : t(errorMessageKey(err))),
  });

  if (self || aboveMe) {
    return <p className="text-[13.5px] text-meta">{self ? t('console.roles.notSelf') : t('console.roles.aboveYou')}</p>;
  }
  return (
    <div>
      <label htmlFor="role-choice" className="mb-1 block text-[13px] font-semibold text-heading">
        {t('console.roles.chooseRole')}
      </label>
      <div className="flex flex-wrap gap-2">
        <select id="role-choice" className={cn(selectCls, 'min-w-[200px] flex-1')} value={choice} onChange={(e) => setChoice(e.target.value)}>
          {offered.map((r) => (
            <option key={r.key} value={r.key}>
              {r.name}
              {r.key === account.role ? ` (${t('console.roles.current')})` : ''}
            </option>
          ))}
        </select>
        <Button
          disabled={choice === account.role}
          onClick={() => {
            setError(null);
            setConfirming(true);
          }}
        >
          {t('console.roles.review')}
        </Button>
      </div>
      {next && choice !== account.role && (
        <div className="mt-3 rounded-md border border-[#EDEFF5] bg-[#FAFBFD] p-3 text-[13px]">
          <p className="mb-2 text-meta">{next.description}</p>
          {gained.length === 0 && lost.length === 0 && <p className="text-meta">{t('console.roles.samePermissions')}</p>}
          <ul className="flex flex-col gap-1">
            {gained.map((p) => (
              <li key={p} className="flex items-center gap-1.5 text-[rgb(var(--mt-success))]">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">{t('console.roles.gains')}</span>
                {t(`console.perms.${p.replace('.', '_')}.label`)}
              </li>
            ))}
            {lost.map((p) => (
              <li key={p} className="flex items-center gap-1.5 text-[rgb(var(--mt-error))]">
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="sr-only">{t('console.roles.loses')}</span>
                {t(`console.perms.${p.replace('.', '_')}.label`)}
              </li>
            ))}
          </ul>
        </div>
      )}
      <ConfirmDialog
        open={confirming}
        title={t('console.roles.confirmTitle', { name: account.name })}
        confirmLabel={t('console.roles.confirm', { role: next?.name })}
        reason
        pending={update.isPending}
        error={error}
        onClose={() => setConfirming(false)}
        onConfirm={(reason) => update.mutate({ id: account.id, role: choice, reason: reason || undefined })}
      >
        <p>
          {t('console.roles.confirmBody', { from: current?.name ?? account.role, to: next?.name })}
        </p>
        {gained.length > 0 && <p className="mt-2 text-[13.5px] text-meta">{t('console.roles.confirmGains', { count: gained.length })}</p>}
        {lost.length > 0 && <p className="mt-1 text-[13.5px] text-meta">{t('console.roles.confirmLoses', { count: lost.length })}</p>}
      </ConfirmDialog>
    </div>
  );
}

function Fact({ label, children }) {
  return (
    <div className="py-2">
      <dt className="text-[12px] text-meta">{label}</dt>
      <dd className="text-[13.5px] text-heading">{children}</dd>
    </div>
  );
}

export default function UserDetailPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const { user: me } = useAuth();
  const toast = useToast();
  const q = useConsoleUser(id);
  const roles = useRoles();
  const [statusDialog, setStatusDialog] = useState(false);
  const [statusError, setStatusError] = useState(null);
  const [removeDialog, setRemoveDialog] = useState(false);
  const [removeError, setRemoveError] = useState(null);
  const navigate = useNavigate();
  const lang = i18n.language;
  const update = useUpdateUser({
    onSuccess: (u) => {
      toast.success(t(u.status === 'blocked' ? 'console.users.suspended' : 'console.users.reactivated'), { description: u.name });
      setStatusDialog(false);
    },
    onError: (err) => setStatusError(err.status === 403 && err.message ? err.message : t(errorMessageKey(err))),
  });
  const remove = useRemoveUser({
    onSuccess: () => {
      toast.success(t('console.users.removed'), { description: q.data?.account?.name });
      setRemoveDialog(false);
      navigate('/admin/users', { replace: true });
    },
    onError: (err) => setRemoveError(err.status === 403 && err.message ? err.message : t(errorMessageKey(err))),
  });

  if (q.isPending || roles.isPending) return <PageLoader />;
  if (q.isError) return <ErrorState onRetry={() => q.refetch()} />;
  const { account: a, counts, content, history } = q.data;
  const role = roles.data?.find((r) => r.key === a.role);
  const blocked = a.status === 'blocked';
  const targetAbove = role && !within(role.permissions, me.permissions);

  return (
    <>
      <Link to="/admin/users" className="mb-3 inline-flex items-center gap-1 text-[13px] font-semibold text-primary hover:underline">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {t('console.nav.users')}
      </Link>
      <PageHeader title={a.name} subtitle={a.email ?? undefined} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="flex flex-col gap-5">
          <Panel>
            <div className="flex items-center gap-3">
              <Avatar name={a.name} src={a.avatarUrl} size={52} />
              <div className="min-w-0">
                <p className="truncate text-[15px] font-semibold text-heading">{a.name}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <RoleBadge role={a.role} name={role?.name} />
                  <StatusBadge status={a.status} />
                </div>
              </div>
            </div>
            <dl className="mt-3 divide-y divide-[#F0F2F7] border-t border-[#F0F2F7]">
              <Fact label={t('console.users.email')}>{a.email ?? '—'}</Fact>
              <Fact label={t('console.users.signIn')}>{a.signIn.map((s) => t(`console.users.signInWith.${s}`)).join(', ') || '—'}</Fact>
              <Fact label={t('console.users.joined')}>{fmtDate(a.createdAt, lang)}</Fact>
              <Fact label={t('console.users.lastActive')}>{a.lastActiveAt ? `${fmtAgo(a.lastActiveAt, lang)} · ${fmtDateTime(a.lastActiveAt, lang)}` : t('console.users.never')}</Fact>
              <Fact label={t('console.users.area')}>{a.preferredArea ?? '—'}</Fact>
              <Fact label={t('console.users.language')}>{a.language === 'te' ? t('common.telugu') : t('common.english')}</Fact>
            </dl>
          </Panel>

          {can(me, 'users.assign_roles') && (
            <Panel title={t('console.roles.assignTitle')}>
              <RoleAssignment account={a} roles={roles.data ?? []} onDone={() => q.refetch()} />
            </Panel>
          )}

          {can(me, 'users.manage') && me.id !== a.id && !targetAbove && (
            <Panel title={t('console.users.accountStatus')}>
              <p className="mb-3 text-[13.5px] text-meta">{blocked ? t('console.users.reactivateBody') : t('console.users.suspendBody')}</p>
              <Button
                variant={blocked ? 'primary' : 'danger'}
                onClick={() => {
                  setStatusError(null);
                  setStatusDialog(true);
                }}
              >
                {blocked ? t('console.users.reactivate') : t('console.users.suspend')}
              </Button>
              <div className="mt-4 border-t border-[#F0F2F7] pt-4">
                <p className="mb-3 text-[13.5px] text-meta">{t('console.users.removeHint')}</p>
                <Button
                  variant="danger"
                  onClick={() => {
                    setRemoveError(null);
                    setRemoveDialog(true);
                  }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  {t('console.users.remove')}
                </Button>
              </div>
            </Panel>
          )}
        </div>

        <div className="flex flex-col gap-5 lg:col-span-2">
          <Panel title={t('console.users.contribution')} bodyClassName="p-0">
            <dl className="grid grid-cols-3 divide-x divide-[#EDEFF5] sm:grid-cols-6">
              {['posts', 'comments', 'listings', 'reviews', 'businesses', 'reportsFiled'].map((k) => (
                <div key={k} className="px-3 py-3">
                  <dt className="text-[12px] text-meta">{t(`console.users.counts.${k}`)}</dt>
                  <dd className="font-display text-[19px] font-bold tabular-nums text-heading">{fmtNumber(counts[k], lang)}</dd>
                </div>
              ))}
            </dl>
          </Panel>

          <div className="grid gap-5 md:grid-cols-2">
            <Panel title={t('console.users.recentPosts')} bodyClassName="p-0">
              {content.posts.length === 0 ? (
                <p className="p-4 text-[13.5px] text-meta">{t('console.empty')}</p>
              ) : (
                <ul className="divide-y divide-[#F0F2F7]">
                  {content.posts.map((p) => (
                    <li key={p.id}>
                      <Link to={`/community/${p.id}`} className="block px-4 py-2.5 hover:bg-[#FAFBFD]">
                        <p className="line-clamp-2 text-[13.5px] text-heading">{p.text}</p>
                        <p className="text-[12px] text-meta">
                          {t(`console.contentStatus.${p.status}`, { defaultValue: p.status })} · {fmtDate(p.createdAt, lang)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
            <Panel title={t('console.users.recentListings')} bodyClassName="p-0">
              {content.listings.length === 0 && content.businesses.length === 0 ? (
                <p className="p-4 text-[13.5px] text-meta">{t('console.empty')}</p>
              ) : (
                <ul className="divide-y divide-[#F0F2F7]">
                  {content.businesses.map((b) => (
                    <li key={b.id}>
                      <Link to={`/businesses/${b.slug}`} className="block px-4 py-2.5 hover:bg-[#FAFBFD]">
                        <p className="truncate text-[13.5px] font-medium text-heading">{b.name}</p>
                        <p className="text-[12px] text-meta">
                          {t('console.users.business')} · {t(`console.contentStatus.${b.status}`, { defaultValue: b.status })}
                        </p>
                      </Link>
                    </li>
                  ))}
                  {content.listings.map((l) => (
                    <li key={l.id}>
                      <Link to={`/marketplace/listing/${l.id}`} className="block px-4 py-2.5 hover:bg-[#FAFBFD]">
                        <p className="truncate text-[13.5px] text-heading">{l.title}</p>
                        <p className="text-[12px] text-meta">
                          {t(`console.contentStatus.${l.status}`, { defaultValue: l.status })} · {fmtDate(l.createdAt, lang)}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </div>

          {role && (
            <Panel title={t('console.users.whatTheyCanDo', { role: role.name })}>
              {role.permissions.length === 0 ? (
                <p className="text-[13.5px] text-meta">{t('console.users.noAdminAccess')}</p>
              ) : (
                <ul className="grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                  {role.permissions.map((p) => (
                    <li key={p} className="flex items-start gap-1.5 text-[13.5px] text-heading">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[rgb(var(--mt-success))]" aria-hidden="true" />
                      {t(`console.perms.${p.replace('.', '_')}.label`)}
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          )}

          {history && (
            <Panel title={t('console.users.history')} bodyClassName="p-0">
              {history.length === 0 ? (
                <p className="p-4 text-[13.5px] text-meta">{t('console.users.noHistory')}</p>
              ) : (
                <ol className="divide-y divide-[#F0F2F7]">
                  {history.map((h) => (
                    <li key={h.id} className="px-4 py-2.5">
                      <AuditChange entry={h} roles={roles.data} />
                      <p className="mt-0.5 text-[12px] text-meta">
                        {h.actor.name} · {fmtDateTime(h.createdAt, lang)}
                        {h.note && <> · “{h.note}”</>}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </Panel>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={statusDialog}
        title={blocked ? t('console.users.reactivateTitle', { name: a.name }) : t('console.users.suspendTitle', { name: a.name })}
        confirmLabel={blocked ? t('console.users.reactivate') : t('console.users.suspend')}
        tone={blocked ? 'primary' : 'danger'}
        reason
        pending={update.isPending}
        error={statusError}
        onClose={() => setStatusDialog(false)}
        onConfirm={(reason) => update.mutate({ id: a.id, status: blocked ? 'active' : 'blocked', reason: reason || undefined })}
      >
        {blocked ? t('console.users.reactivateBody') : t('console.users.suspendBody')}
      </ConfirmDialog>

      <ConfirmDialog
        open={removeDialog}
        title={t('console.users.removeTitle', { name: a.name })}
        confirmLabel={t('console.users.removeConfirm')}
        tone="danger"
        reason
        pending={remove.isPending}
        error={removeError}
        onClose={() => setRemoveDialog(false)}
        onConfirm={(reason) => remove.mutate({ id: a.id, reason: reason || undefined })}
      >
        {t('console.users.removeBody', { posts: counts.posts, comments: counts.comments, listings: counts.listings, reviews: counts.reviews })}
      </ConfirmDialog>
    </>
  );
}
