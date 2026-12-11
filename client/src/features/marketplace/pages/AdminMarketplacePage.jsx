import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Flag, MessageSquareWarning, PauseCircle, Pencil, PlayCircle, Star, Trash2, XCircle } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { ChipRow, chip } from '../../../components/ui/Chips.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { Pagination } from '../../../components/ui/Pagination.jsx';
import { ListSkeleton } from '../../../components/ui/Skeleton.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { formatDateTime } from '../../../lib/format.js';
import { moderationApi, useModerationAction } from '../../moderation/api.js';
import { ConfirmDialog } from '../../admin/console/ui.jsx';
import { ListingStatusBadge } from '../components/ListingStatusBadge.jsx';
import { useAdminCounts, useAdminListings, useApproveListing, useFeatureListing, useMarketCategories, useRejectListing, useRequestChanges, marketKeys } from '../api.js';
import { attributeValue, findCategory, findSubcategory, nameOf, postableCategories, priceLabel } from '../marketUtils.js';

const TABS = ['pending', 'changes_requested', 'active', 'suspended', 'rejected', 'expired', 'sold', 'rented'];
/** Feature views over the same ads: Hostels & Rentals, Bike & Car Rentals (also linked from the console menu). */
export const MARKET_VIEWS = {
  housing: { category: 'hostels,rooms' },
  vehicleRentals: { category: 'vehicles', listingType: 'rent' },
};

function AdminListing({ l, categories, onReject, onRequestChanges, onSuspend, onDelete }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const toast = useToast();
  const qc = useQueryClient();
  const approve = useApproveListing();
  const feature = useFeatureListing();
  const restore = useMutation({
    mutationFn: () => moderationApi.restore('listing', l.id),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const cat = findCategory(categories, l.category);
  const fail = (err) => toast.error(t('market.toasts.actionFailed'), { description: err.status === 409 ? err.message : t(errorMessageKey(err)) });

  return (
    <li className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {l.submissionCategory && (
            <span className="mb-1 inline-flex rounded-full bg-primary-light px-2 py-0.5 text-[11px] font-bold text-primary-dark">
              {t(`submissions.adminCategory.${l.submissionCategory}`)}
            </span>
          )}
          <Link to={`/marketplace/listing/${l.id}`} className="text-[16px] font-bold text-heading hover:underline">
            {l.title}
          </Link>
          <p className="text-sm text-meta">
            {nameOf(cat, lang)} › {nameOf(findSubcategory(categories, l.category, l.subcategory), lang)} · {priceLabel(l, t, lang)} · {l.location?.area}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {l.featured && <Star className="h-4 w-4 fill-amber-400 text-amber-500" aria-label={t('market.featured')} />}
          <ListingStatusBadge status={l.status} />
        </div>
      </div>
      {l.images?.length > 0 && (
        <ul className="no-scrollbar flex gap-2 overflow-x-auto">
          {l.images.map((img) => (
            <li key={img.publicId} className="shrink-0">
              <a href={img.url} target="_blank" rel="noopener noreferrer">
                <img src={cldUrl(img.url, { w: 192, h: 192 })} alt="" width={96} height={96} loading="lazy" className="h-24 w-24 rounded-xl object-cover" />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="whitespace-pre-line text-sm text-heading">{l.description}</p>
      <dl className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
        {Object.entries(l.attributes ?? {}).map(([k, v]) => (
          <div key={k}>
            <dt className="text-meta">{t(`market.fields.${k}`)}</dt>
            <dd className="font-semibold">{attributeValue(k, v, t)}</dd>
          </div>
        ))}
        {l.condition && (
          <div>
            <dt className="text-meta">{t('market.fields.condition')}</dt>
            <dd className="font-semibold">{t(`market.conditions.${l.condition}`)}</dd>
          </div>
        )}
      </dl>
      <div className="rounded-xl bg-surface-soft p-3 text-xs text-heading">
        <p>
          <strong>{t('market.admin.seller')}:</strong> {l.seller?.name ?? '-'} {l.seller?.email ? `(${l.seller.email})` : ''}
        </p>
        <p>
          <strong>{t('market.form.phone')}:</strong> {l.contact?.phone} {l.contact?.whatsapp ? `· WhatsApp ${l.contact.whatsapp}` : ''}
        </p>
        {cat?.declaration && (
          <p>
            <strong>{t('market.admin.declaration')}:</strong> {l.declaration ? t('market.admin.confirmed') : t('market.admin.notRequired')}
          </p>
        )}
        {l.submittedAt && (
          <p>
            <strong>{t('market.admin.submitted')}:</strong> {formatDateTime(l.submittedAt, lang)}
          </p>
        )}
        {l.rejectionReason && l.status === 'rejected' && (
          <p>
            <strong>{t('market.rejectedBecause')}</strong> {l.rejectionReason}
          </p>
        )}
        {l.reviewNote && l.status === 'changes_requested' && (
          <p>
            <strong>{t('market.changesRequested')}</strong> {l.reviewNote}
          </p>
        )}
        {l.moderationReason && (
          <p>
            <strong>{t('market.admin.suspendReason')}:</strong> {l.moderationReason}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {l.status === 'pending' && (
          <>
            <Button size="sm" loading={approve.isPending} onClick={() => approve.mutate(l.id, { onSuccess: () => toast.success(t('market.toasts.approved')), onError: fail })}>
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {t('market.admin.approve')}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => onRequestChanges(l)}>
              <MessageSquareWarning className="h-4 w-4" aria-hidden="true" />
              {t('market.admin.requestChanges')}
            </Button>
            <Button size="sm" variant="danger" onClick={() => onReject(l)}>
              <XCircle className="h-4 w-4" aria-hidden="true" />
              {t('market.admin.reject')}
            </Button>
          </>
        )}
        {l.status === 'active' && (
          <Button
            size="sm"
            variant="secondary"
            loading={feature.isPending}
            onClick={() => feature.mutate({ id: l.id, featured: !l.featured }, { onSuccess: () => toast.success(t(l.featured ? 'market.toasts.unfeatured' : 'market.toasts.featured')), onError: fail })}
          >
            <Star className="h-4 w-4" aria-hidden="true" />
            {t(l.featured ? 'market.admin.unfeature' : 'market.admin.feature')}
          </Button>
        )}
        {['active', 'pending', 'expired', 'sold', 'rented', 'rejected'].includes(l.status) && (
          <Button size="sm" variant="secondary" onClick={() => onSuspend(l)}>
            <PauseCircle className="h-4 w-4" aria-hidden="true" />
            {t('market.admin.suspend')}
          </Button>
        )}
        {l.status === 'suspended' && (
          <Button size="sm" variant="secondary" loading={restore.isPending} onClick={() => restore.mutate(undefined, { onSuccess: () => toast.success(t('market.toasts.restored')), onError: fail })}>
            <PlayCircle className="h-4 w-4" aria-hidden="true" />
            {t('market.admin.restore')}
          </Button>
        )}
        <Link
          to={`/admin/marketplace/${l.id}/edit`}
          aria-label={`${t('market.admin.edit')}: ${l.title}`}
          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold text-heading ring-1 ring-line hover:bg-primary-light"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
          {t('market.admin.edit')}
        </Link>
        <Button size="sm" variant="danger" onClick={() => onDelete(l)} aria-label={`${t('market.admin.delete')}: ${l.title}`}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('market.admin.delete')}
        </Button>
      </div>
    </li>
  );
}

/** /admin/marketplace - review queue and management of Marketplace ads. */
export default function AdminMarketplacePage() {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = MARKET_VIEWS[searchParams.get('view')] ? searchParams.get('view') : '';
  const category = !view && searchParams.get('category') ? searchParams.get('category') : '';
  const [tab, setTab] = useState(view ? 'active' : 'pending');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const params = { status: tab, page, limit: 20, ...(q.trim() ? { q: q.trim() } : {}), ...(view ? MARKET_VIEWS[view] : category ? { category } : {}) };
  const [deleting, setDeleting] = useState(null);
  const [deleteError, setDeleteError] = useState(null);
  const purge = useModerationAction({
    onSuccess: () => {
      toast.success(t('market.admin.deleted'), { description: deleting?.title });
      setDeleting(null);
    },
    onError: (err) => setDeleteError(err.status === 400 || err.status === 409 ? err.message : t(errorMessageKey(err))),
  });
  const showValue = view ? `view:${view}` : category ? `cat:${category}` : '';
  const choose = (value) => {
    const next = new URLSearchParams();
    if (value.startsWith('view:')) next.set('view', value.slice(5));
    else if (value.startsWith('cat:')) next.set('category', value.slice(4));
    setSearchParams(next, { replace: true });
    setPage(1);
  };
  const list = useAdminListings(params);
  const counts = useAdminCounts();
  const categories = useMarketCategories();
  const reject = useRejectListing();
  const requestChanges = useRequestChanges();
  const suspend = useMutation({
    mutationFn: ({ id, reason }) => moderationApi.archive('listing', id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const [dialog, setDialog] = useState(null); // { kind: 'reject'|'changes'|'suspend', listing }
  const needsText = dialog?.kind === 'reject' || dialog?.kind === 'changes';
  const [reason, setReason] = useState('');
  const items = list.data?.data ?? [];
  const meta = list.data?.meta;

  const confirm = () => {
    const { kind, listing } = dialog;
    const done = (key) => () => {
      toast.success(t(key));
      setDialog(null);
      setReason('');
    };
    const fail = (err) => toast.error(t('market.toasts.actionFailed'), { description: err.status === 400 || err.status === 409 ? err.message : t(errorMessageKey(err)) });
    if (kind === 'reject') reject.mutate({ id: listing.id, reason: reason.trim() }, { onSuccess: done('market.toasts.rejected'), onError: fail });
    else if (kind === 'changes') requestChanges.mutate({ id: listing.id, note: reason.trim() }, { onSuccess: done('market.toasts.changesRequested'), onError: fail });
    else suspend.mutate({ id: listing.id, reason: reason.trim() || undefined }, { onSuccess: done('market.toasts.suspended'), onError: fail });
  };

  return (
    <>
      <PageHeader title={t('market.admin.title')} subtitle={t('market.admin.subtitle')} />
      <div className="page-wide flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input label={t('market.admin.search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="min-w-[14rem] flex-1" />
          <Input as="select" label={t('market.admin.show')} value={showValue} onChange={(e) => choose(e.target.value)} className="min-w-[12rem]">
            <option value="">{t('market.admin.allAds')}</option>
            {Object.keys(MARKET_VIEWS).map((k) => (
              <option key={k} value={`view:${k}`}>
                {t(`market.admin.views.${k}`)}
              </option>
            ))}
            {postableCategories(categories.data).map((c) => (
              <option key={c.key} value={`cat:${c.key}`}>
                {nameOf(c, i18n.language)}
              </option>
            ))}
          </Input>
          <Link to="/admin/reports" className="inline-flex min-h-tap items-center gap-1.5 self-end text-sm font-semibold text-primary hover:underline">
            <Flag className="h-4 w-4" aria-hidden="true" />
            {t('market.admin.reports')}
          </Link>
        </div>
        <ChipRow label={t('market.admin.title')}>
          {TABS.map((k) => (
            <button key={k} type="button" aria-pressed={tab === k} className={chip(tab === k)} onClick={() => { setTab(k); setPage(1); }}>
              {t(`market.status.${k}`)}
              {counts.data?.[k] !== undefined && <span className="text-xs opacity-80">{counts.data[k]}</span>}
            </button>
          ))}
        </ChipRow>
        {list.isPending ? (
          <ListSkeleton rows={3} />
        ) : list.isError ? (
          <ErrorState error={list.error} onRetry={() => list.refetch()} />
        ) : items.length === 0 ? (
          <EmptyState icon={CheckCircle2} title={t('market.admin.emptyTitle')} body={t('market.admin.emptyBody')} />
        ) : (
          <>
            <ul className="flex flex-col gap-4">
              {items.map((l) => (
                <AdminListing key={l.id} l={l} categories={categories.data} onReject={(x) => setDialog({ kind: 'reject', listing: x })} onRequestChanges={(x) => setDialog({ kind: 'changes', listing: x })} onSuspend={(x) => setDialog({ kind: 'suspend', listing: x })} onDelete={(x) => { setDeleteError(null); setDeleting(x); }} />
              ))}
            </ul>
            {meta && meta.totalPages > 1 && <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />}
          </>
        )}
      </div>
      <Modal
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={t(dialog?.kind === 'reject' ? 'market.admin.rejectTitle' : dialog?.kind === 'changes' ? 'market.admin.requestChangesTitle' : 'market.admin.suspendTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant={dialog?.kind === 'changes' ? 'primary' : 'danger'}
              loading={reject.isPending || requestChanges.isPending || suspend.isPending}
              disabled={needsText && reason.trim().length < 5}
              onClick={confirm}
            >
              {t(dialog?.kind === 'reject' ? 'market.admin.reject' : dialog?.kind === 'changes' ? 'market.admin.requestChangesSend' : 'market.admin.suspend')}
            </Button>
          </>
        }
      >
        <Input
          as="textarea"
          rows={3}
          label={t(dialog?.kind === 'reject' ? 'market.admin.rejectReason' : dialog?.kind === 'changes' ? 'market.admin.requestChangesLabel' : 'market.admin.suspendReasonLabel')}
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          hint={needsText ? t('market.admin.rejectHint') : undefined}
        />
      </Modal>
      <ConfirmDialog
        open={Boolean(deleting)}
        title={t('market.admin.deleteTitle', { title: deleting?.title ?? '' })}
        confirmLabel={t('market.admin.deleteConfirm')}
        tone="danger"
        reason
        pending={purge.isPending}
        error={deleteError}
        onClose={() => setDeleting(null)}
        onConfirm={(reason) => purge.mutate({ action: 'delete', type: 'listing', id: deleting.id, reason: reason || undefined })}
      >
        {t('market.admin.deleteBody')}
      </ConfirmDialog>
    </>
  );
}
