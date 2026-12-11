import { Fragment, useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Lock, Minus, Pencil, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../../auth/AuthContext.jsx';
import { can } from '../../../auth/access.js';
import { PageHeader } from '../../../../components/ui/Header.jsx';
import { PageLoader } from '../../../../components/ui/GreenAppleLoader.jsx';
import { ErrorState } from '../../../../components/ui/ErrorState.jsx';
import { Button } from '../../../../components/ui/Button.jsx';
import { Modal } from '../../../../components/ui/Modal.jsx';
import { useToast } from '../../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../../lib/apiClient.js';
import { cn } from '../../../../lib/cn.js';
import { useCreateRole, useDeleteRole, usePermissionCatalogue, useRoles, useUpdateRole } from '../api.js';
import { ConfirmDialog, Panel, RoleBadge, fmtNumber, inputCls } from '../ui.jsx';

/** Create or edit a custom role: name, description and permissions you hold yourself. */
function RoleEditor({ role, catalogue, onClose }) {
  const { t } = useTranslation();
  const { user: me } = useAuth();
  const toast = useToast();
  const nameId = useId();
  const descId = useId();
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [perms, setPerms] = useState(new Set(role?.permissions ?? []));
  const [error, setError] = useState(null);
  const done = (r) => {
    toast.success(t(role ? 'console.roles.saved' : 'console.roles.created'), { description: r.name });
    onClose();
  };
  const fail = (err) => setError(err.message && (err.status === 403 || err.status === 409) ? err.message : t(errorMessageKey(err)));
  const create = useCreateRole({ onSuccess: done, onError: fail });
  const update = useUpdateRole({ onSuccess: done, onError: fail });
  const pending = create.isPending || update.isPending;
  const toggle = (p) =>
    setPerms((s) => {
      const n = new Set(s);
      if (n.has(p)) n.delete(p);
      else n.add(p);
      return n;
    });
  const submit = (e) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError(t('console.roles.nameTooShort'));
    const body = { name: name.trim(), description: description.trim(), permissions: [...perms] };
    return role ? update.mutate({ key: role.key, ...body }) : create.mutate(body);
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={role ? t('console.roles.editTitle', { name: role.name }) : t('console.roles.newTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button type="submit" form="role-editor" loading={pending}>
            {role ? t('console.roles.save') : t('console.roles.create')}
          </Button>
        </>
      }
    >
      <form id="role-editor" onSubmit={submit} className="flex flex-col gap-4">
        <div>
          <label htmlFor={nameId} className="mb-1 block text-[13px] font-semibold text-heading">
            {t('console.roles.name')}
          </label>
          <input id={nameId} className={cn(inputCls, 'w-full')} maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor={descId} className="mb-1 block text-[13px] font-semibold text-heading">
            {t('console.roles.description')}
          </label>
          <input id={descId} className={cn(inputCls, 'w-full')} maxLength={200} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <fieldset>
          <legend className="mb-1 text-[13px] font-semibold text-heading">{t('console.roles.permissions')}</legend>
          <p className="mb-2 text-[12.5px] text-meta">{t('console.roles.onlyYours')}</p>
          <div className="flex flex-col gap-3">
            {catalogue.map((g) => (
              <div key={g.key}>
                <p className="mb-1 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-meta">{t(`console.permGroups.${g.key}`)}</p>
                <ul className="flex flex-col gap-0.5">
                  {g.permissions.map((p) => {
                    const mine = can(me, p.key);
                    return (
                      <li key={p.key}>
                        <label className={cn('flex cursor-pointer items-start gap-2.5 rounded-md px-2 py-1.5 hover:bg-gray-50', !mine && 'cursor-not-allowed opacity-50')}>
                          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[rgb(var(--mt-green))]" checked={perms.has(p.key)} disabled={!mine} onChange={() => toggle(p.key)} />
                          <span>
                            <span className="block text-[13.5px] font-medium text-heading">{t(`console.perms.${p.key.replace('.', '_')}.label`)}</span>
                            <span className="block text-[12.5px] text-meta">{t(`console.perms.${p.key.replace('.', '_')}.desc`)}</span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        </fieldset>
        {error && (
          <p role="alert" className="rounded-md bg-red-50 px-3 py-2 text-[13.5px] text-red-800 ring-1 ring-inset ring-red-100">
            {error}
          </p>
        )}
      </form>
    </Modal>
  );
}

/**
 * Roles and permissions: every role with how many people hold it, and one
 * matrix of what each role may do. Built-in roles are fixed (defined on the
 * server); people with roles.manage can add, edit and delete custom roles,
 * only ever within their own permissions. Every change is audited.
 */
export default function RolesPage() {
  const { t, i18n } = useTranslation();
  const { user: me } = useAuth();
  const toast = useToast();
  const roles = useRoles();
  const cat = usePermissionCatalogue();
  const [editing, setEditing] = useState(null); // role or 'new'
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const del = useDeleteRole({
    onSuccess: () => {
      toast.success(t('console.roles.deleted'), { description: deleting?.name });
      setDeleting(null);
    },
    onError: (err) => setDeleteError(err.message && (err.status === 403 || err.status === 409) ? err.message : t(errorMessageKey(err))),
  });
  const mayManage = can(me, 'roles.manage');

  if (roles.isPending || cat.isPending) return <PageLoader />;
  if (roles.isError || cat.isError) return <ErrorState onRetry={() => (roles.refetch(), cat.refetch())} />;
  const list = roles.data;
  const staffRoles = list.filter((r) => r.permissions.length > 0 || !r.builtIn);

  return (
    <>
      <PageHeader
        title={t('console.nav.roles')}
        subtitle={t('console.roles.subtitle')}
        actions={
          mayManage && (
            <Button onClick={() => setEditing('new')}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              {t('console.roles.newRole')}
            </Button>
          )
        }
      />

      {/* Roles at a glance. */}
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {list.map((r) => (
          <div key={r.key} className="flex flex-col rounded-lg border border-[#E4E7F0] bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <RoleBadge role={r.key} name={r.name} />
              {r.builtIn ? (
                <span className="inline-flex items-center gap-1 text-[11.5px] text-meta" title={t('console.roles.builtInHint')}>
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {t('console.roles.builtIn')}
                </span>
              ) : (
                mayManage && (
                  <span className="flex gap-0.5">
                    <button type="button" onClick={() => setEditing(r)} aria-label={t('console.roles.editTitle', { name: r.name })} className="flex h-7 w-7 items-center justify-center rounded-md text-meta hover:bg-gray-100 hover:text-heading">
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleting(r);
                      }}
                      aria-label={t('console.roles.deleteTitle', { name: r.name })}
                      className="flex h-7 w-7 items-center justify-center rounded-md text-meta hover:bg-red-50 hover:text-[rgb(var(--mt-error))]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </span>
                )
              )}
            </div>
            <p className="mt-2 flex-1 text-[13px] leading-snug text-meta">{r.description}</p>
            <div className="mt-3 flex items-center justify-between text-[12.5px]">
              <span className="text-meta">{t('console.roles.permCount', { count: r.permissions.length })}</span>
              <Link to={`/admin/users?role=${r.key}`} className="-my-2 inline-flex min-h-tap items-center font-semibold text-primary hover:underline">
                {t('console.roles.people', { count: r.userCount, n: fmtNumber(r.userCount, i18n.language) })}
              </Link>
            </div>
          </div>
        ))}
      </div>

      {/* The matrix: staff roles across, permissions down. */}
      <Panel title={t('console.roles.matrix')} bodyClassName="p-0">
        <div className="relative overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
            <caption className="sr-only">{t('console.roles.matrix')}</caption>
            <thead>
              <tr className="border-b border-[#EDEFF5]">
                <th scope="col" className="sticky left-0 z-10 bg-white px-4 py-3 text-[12px] font-semibold uppercase tracking-[0.05em] text-meta">
                  {t('console.roles.permission')}
                </th>
                {staffRoles.map((r) => (
                  <th key={r.key} scope="col" className="px-2 py-3 text-center">
                    <RoleBadge role={r.key} name={r.name} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cat.data.map((g) => (
                <Fragment key={g.key}>
                  <tr className="bg-[#FAFBFD]">
                    <th colSpan={staffRoles.length + 1} scope="colgroup" className="px-4 py-2 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-meta">
                      {t(`console.permGroups.${g.key}`)}
                    </th>
                  </tr>
                  {g.permissions.map((p) => (
                    <tr key={p.key} className="border-b border-[#F0F2F7] hover:bg-[#FAFBFD]">
                      <th scope="row" className="sticky left-0 z-10 max-w-[280px] bg-white px-4 py-2.5 font-normal">
                        <span className="block font-medium text-heading">{t(`console.perms.${p.key.replace('.', '_')}.label`)}</span>
                        <span className="block text-[12px] leading-snug text-meta">{t(`console.perms.${p.key.replace('.', '_')}.desc`)}</span>
                      </th>
                      {staffRoles.map((r) => {
                        const has = r.permissions.includes(p.key);
                        return (
                          <td key={r.key} className="px-2 py-2.5 text-center">
                            {has ? (
                              <Check className="mx-auto h-4 w-4 text-[rgb(var(--mt-success))]" aria-label={t('console.roles.yes')} />
                            ) : (
                              <Minus className="mx-auto h-4 w-4 text-[#C9CEDB]" aria-label={t('console.roles.no')} />
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
        <p className="border-t border-[#EDEFF5] px-4 py-3 text-[12.5px] text-meta">{t('console.roles.matrixNote')}</p>
      </Panel>

      {editing && <RoleEditor role={editing === 'new' ? null : editing} catalogue={cat.data} onClose={() => setEditing(null)} />}
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('console.roles.deleteTitle', { name: deleting?.name })}
        confirmLabel={t('console.roles.delete')}
        tone="danger"
        pending={del.isPending}
        error={deleteError}
        onClose={() => setDeleting(null)}
        onConfirm={() => del.mutate(deleting.key)}
      >
        {deleting?.userCount ? t('console.roles.deleteInUse', { count: deleting.userCount }) : t('console.roles.deleteBody')}
      </ConfirmDialog>
    </>
  );
}
