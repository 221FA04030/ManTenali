import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CheckCircle2, Eye, Heart, Pencil, Phone, RefreshCw, Send, Trash2 } from 'lucide-react';
import { Button } from '../../../components/ui/Button.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { formatDate } from '../../../lib/format.js';
import { useListingStatus, useRemoveListing } from '../api.js';

const RENEW_DAYS = 7;
const btn =
  'inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold ring-1 ring-line transition-colors hover:bg-primary-light/60 disabled:opacity-60';

/**
 * The seller's own controls for an ad: edit, mark sold / rented, renew,
 * send for review, delete (confirmed), plus its numbers and the review note.
 */
export function SellerActions({ listing: l, compact = false }) {
  const { t, i18n } = useTranslation();
  const toast = useToast();
  const navigate = useNavigate();
  const status = useListingStatus();
  const remove = useRemoveListing();
  const [confirm, setConfirm] = useState(false);
  const st = l.status;
  const live = st === 'active' || st === 'expired';
  const endsSoon = st === 'expired' || (st === 'active' && l.expiresAt && new Date(l.expiresAt) - Date.now() <= RENEW_DAYS * 86_400_000);

  const act = (next, okKey) =>
    status.mutate(
      { id: l.id, status: next },
      {
        onSuccess: () => toast.success(t(okKey)),
        onError: (err) => toast.error(t('market.toasts.actionFailed'), { description: err.status === 409 || err.status === 400 ? err.message : t(errorMessageKey(err)) }),
      },
    );

  return (
    <section className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]" aria-label={t('market.manageAd')}>
      {!compact && <h2 className="text-[15px] font-bold text-heading">{t('market.manageAd')}</h2>}
      {st === 'pending' && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{t('market.pendingNote')}</p>}
      {st === 'rejected' && l.rejectionReason && (
        <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          <strong>{t('market.rejectedBecause')}</strong> {l.rejectionReason}
        </p>
      )}
      {st === 'changes_requested' && (
        <p className="rounded-xl bg-orange-50 p-3 text-sm text-orange-950">
          <strong>{t('market.changesRequested')}</strong> {l.reviewNote}
        </p>
      )}
      {st === 'suspended' && <p className="rounded-xl bg-red-50 p-3 text-sm text-red-900">{t('market.suspendedNote')}</p>}
      {st === 'active' && l.expiresAt && <p className="text-xs text-meta">{t('market.liveUntil', { date: formatDate(l.expiresAt, i18n.language) })}</p>}
      {st === 'expired' && <p className="text-xs font-semibold text-meta">{t('market.expiredNote')}</p>}
      {l.stats && (
        <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-meta">
          <span className="inline-flex items-center gap-1">
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            {t('market.stats.views', { count: l.stats.views })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Heart className="h-3.5 w-3.5" aria-hidden="true" />
            {t('market.stats.favourites', { count: l.stats.favourites })}
          </span>
          <span className="inline-flex items-center gap-1">
            <Phone className="h-3.5 w-3.5" aria-hidden="true" />
            {t('market.stats.contacts', { count: l.stats.contacts })}
          </span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {['draft', 'pending', 'rejected', 'changes_requested', 'active', 'expired'].includes(st) && (
          <Link to={`/marketplace/listing/${l.id}/edit`} className={btn}>
            <Pencil className="h-4 w-4" aria-hidden="true" />
            {t('market.actions.edit')}
          </Link>
        )}
        {(st === 'draft' || st === 'rejected' || st === 'changes_requested') && (
          <button type="button" className={btn} disabled={status.isPending} onClick={() => act('submit', 'market.toasts.submitted')}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {t('market.actions.submit')}
          </button>
        )}
        {live && l.listingType !== 'rent' && (
          <button type="button" className={btn} disabled={status.isPending} onClick={() => act('sold', 'market.toasts.sold')}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t('market.actions.sold')}
          </button>
        )}
        {live && l.listingType === 'rent' && (
          <button type="button" className={btn} disabled={status.isPending} onClick={() => act('rented', 'market.toasts.rented')}>
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            {t('market.actions.rented')}
          </button>
        )}
        {endsSoon && (
          <button type="button" className={btn} disabled={status.isPending} onClick={() => act('renew', 'market.toasts.renewed')}>
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            {t('market.actions.renew')}
          </button>
        )}
        <button type="button" className={`${btn} text-red-700`} onClick={() => setConfirm(true)}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          {t('market.actions.delete')}
        </button>
      </div>
      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('market.deleteTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger"
              loading={remove.isPending}
              onClick={() =>
                remove.mutate(l.id, {
                  onSuccess: () => {
                    setConfirm(false);
                    toast.success(t('market.toasts.deleted'));
                    navigate('/marketplace/my-listings');
                  },
                  onError: (err) => toast.error(t('market.toasts.actionFailed'), { description: t(errorMessageKey(err)) }),
                })
              }
            >
              {t('market.actions.delete')}
            </Button>
          </>
        }
      >
        <p className="text-[15px] text-heading">{t('market.deleteBody', { title: l.title })}</p>
      </Modal>
    </section>
  );
}
