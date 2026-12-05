import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ChevronRight, LayoutGrid } from 'lucide-react';
import { CategoryTile } from '../../../components/ui/CategoryTile.jsx';
import { ComingSoonBadge } from '../../../components/ui/Badge.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { ENGAGEMENT, HOME_FEATURES } from '../../../config/features.js';
import { useBusinessCategoryLink } from '../../categories/api.js';
import { useFeatureOrder } from '../engagement/useFeatureEngagement.js';

const BY_KEY = new Map(HOME_FEATURES.map((f) => [f.key, f]));

/** Features in this person's order, each with where it opens (or `unavailable` when it cannot open). */
function useRankedFeatures() {
  const order = useFeatureOrder();
  const categoryLink = useBusinessCategoryLink();
  return useMemo(
    () =>
      order.map((key) => {
        const f = BY_KEY.get(key);
        const link = f.categorySlug ? categoryLink(f.categorySlug) : { to: f.to };
        return { ...f, href: link.to, unavailable: Boolean(f.comingSoon || link.missing) };
      }),
    [order, categoryLink],
  );
}

/**
 * Home shortcuts: ENGAGEMENT.visibleCount (7) features and a More tile, as
 * one even 4 x 2 grid, most used first (this device's own use; see
 * features/home/engagement). More opens a sheet with every other feature.
 * Features that cannot open yet go last, so the ones shown all work.
 */
export function FeatureGrid() {
  const { t } = useTranslation();
  const ranked = useRankedFeatures();
  const [moreOpen, setMoreOpen] = useState(false);
  const sorted = useMemo(() => [...ranked.filter((f) => !f.unavailable), ...ranked.filter((f) => f.unavailable)], [ranked]);
  const visible = sorted.slice(0, ENGAGEMENT.visibleCount);
  const rest = sorted.slice(ENGAGEMENT.visibleCount);

  return (
    // One white card holding every feature, as a grid of labelled icons: easy to scan, easy to tap.
    <section aria-label={t('home.categoriesLabel')} className="cat-grid mx-auto mt-4 w-[calc(100%-2rem)] max-w-[48rem] rounded-card bg-white py-4 shadow-card ring-1 ring-line">
      <ul>
        {visible.map((f) => (
          <li key={f.key}>
            <CategoryTile icon={f.icon} label={t(f.labelKey)} to={f.href} comingSoon={f.unavailable} />
          </li>
        ))}
        <li>
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-haspopup="dialog"
            aria-label={rest.length > 0 ? `${t('features.more')} (${t('features.moreCount', { count: rest.length })})` : t('features.more')}
            className="cat-item group w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            <span aria-hidden="true" className="cat-tile bg-gray-100 text-heading">
              <LayoutGrid className="cat-icon" strokeWidth={1.75} />
            </span>
            <span aria-hidden="true" className="cat-label">
              {t('features.moreShort')}
            </span>
          </button>
        </li>
      </ul>
      <MoreFeaturesSheet open={moreOpen} onClose={() => setMoreOpen(false)} features={rest} />
    </section>
  );
}

/** Every feature not on Home's grid, in the same personal order, with a short description. */
export function MoreFeaturesSheet({ open, onClose, features }) {
  const { t } = useTranslation();
  return (
    <Modal open={open} onClose={onClose} title={t('features.moreTitle')}>
      <p className="-mt-2 mb-3 text-sm text-meta">{t('features.moreSubtitle')}</p>
      {features.length === 0 ? (
        <p className="py-6 text-center text-sm text-meta">{t('features.allShown')}</p>
      ) : (
        <ul className="divide-y divide-line">
          {features.map((f) => {
            const Icon = f.icon;
            const body = (
              <>
                <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
                  <Icon className="h-5 w-5" strokeWidth={1.75} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold leading-snug text-heading">{t(f.labelKey)}</span>
                  <span className="text-[13px] leading-snug text-meta">{t(f.descKey)}</span>
                </span>
              </>
            );
            return (
              <li key={f.key}>
                {f.unavailable ? (
                  <div className="flex min-h-[60px] items-center gap-3 py-2 opacity-70" aria-disabled="true" data-coming-soon="true">
                    {body}
                    <ComingSoonBadge short />
                  </div>
                ) : (
                  <Link to={f.href} onClick={onClose} className="flex min-h-[60px] items-center gap-3 rounded-xl py-2 hover:bg-surface-soft">
                    {body}
                    <ChevronRight className="h-5 w-5 shrink-0 text-meta" aria-hidden="true" />
                  </Link>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
