import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Flag, PauseCircle, PlayCircle, Star, XCircle } from 'lucide-react';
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
import { moderationApi } from '../../moderation/api.js';
import { ListingStatusBadge } from '../components/ListingStatusBadge.jsx';
import { useAdminCounts, useAdminListings, useApproveListing, useFeatureListing, useMarketCategories, useRejectListing, marketKeys } from '../api.js';
import { attributeValue, findCategory, findSubcategory, nameOf, priceLabel } from '../marketUtils.js';

const TABS = ['pending', 'active', 'suspended', 'rejected', 'expired', 'sold', 'rented'];

function AdminListing({ l, categories, onReject, onSuspend }) {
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
      </div>
    </li>
  );
}

/** /admin/marketplace - review queue and management of Marketplace ads. */
export default function AdminMarketplacePage() {
  const { t } = useTranslation();
  const toast = useToast();
  const qc = useQueryClient();
  const [tab, setTab] = useState('pending');
  const [page, setPage] = useState(1);
  const [q, setQ] = useState('');
  const params = { status: tab, page, limit: 20, ...(q.trim() ? { q: q.trim() } : {}) };
  const list = useAdminListings(params);
  const counts = useAdminCounts();
  const categories = useMarketCategories();
  const reject = useRejectListing();
  const suspend = useMutation({
    mutationFn: ({ id, reason }) => moderationApi.archive('listing', id, reason),
    onSuccess: () => qc.invalidateQueries({ queryKey: marketKeys.all }),
  });
  const [dialog, setDialog] = useState(null); // { kind: 'reject'|'suspend', listing }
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
    else suspend.mutate({ id: listing.id, reason: reason.trim() || undefined }, { onSuccess: done('market.toasts.suspended'), onError: fail });
  };

  return (
    <>
      <PageHeader title={t('market.admin.title')} subtitle={t('market.admin.subtitle')} />
      <div className="page-wide flex flex-col gap-4 p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Input label={t('market.admin.search')} value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="min-w-[14rem] flex-1" />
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
                <AdminListing key={l.id} l={l} categories={categories.data} onReject={(x) => setDialog({ kind: 'reject', listing: x })} onSuspend={(x) => setDialog({ kind: 'suspend', listing: x })} />
              ))}
            </ul>
            {meta && meta.totalPages > 1 && <Pagination page={meta.page} totalPages={meta.totalPages} onChange={setPage} />}
          </>
        )}
      </div>
      <Modal
        open={Boolean(dialog)}
        onClose={() => setDialog(null)}
        title={dialog?.kind === 'reject' ? t('market.admin.rejectTitle') : t('market.admin.suspendTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialog(null)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={reject.isPending || suspend.isPending} disabled={dialog?.kind === 'reject' && reason.trim().length < 5} onClick={confirm}>
              {dialog?.kind === 'reject' ? t('market.admin.reject') : t('market.admin.suspend')}
            </Button>
          </>
        }
      >
        <Input
          as="textarea"
          rows={3}
          label={dialog?.kind === 'reject' ? t('market.admin.rejectReason') : t('market.admin.suspendReasonLabel')}
          value={reason}
          maxLength={500}
          onChange={(e) => setReason(e.target.value)}
          hint={dialog?.kind === 'reject' ? t('market.admin.rejectHint') : undefined}
        />
      </Modal>
    </>
  );
}
