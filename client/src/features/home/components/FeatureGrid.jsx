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
 * Home shortcuts: exactly ENGAGEMENT.visibleCount (8) features in a 4-column
 * grid, most used first (this device's own use; see features/home/engagement),
 * then a slim "More features" link that lists every other feature. Features
 * that cannot open yet go last, so the eight shown all work.
 */
export function FeatureGrid() {
  const { t } = useTranslation();
  const ranked = useRankedFeatures();
  const [moreOpen, setMoreOpen] = useState(false);
  const sorted = useMemo(() => [...ranked.filter((f) => !f.unavailable), ...ranked.filter((f) => f.unavailable)], [ranked]);
  const visible = sorted.slice(0, ENGAGEMENT.visibleCount);
  const rest = sorted.slice(ENGAGEMENT.visibleCount);

  return (
    <section aria-label={t('home.categoriesLabel')} className="cat-grid mx-auto mt-4 w-full max-w-[40rem]">
      <ul>
        {visible.map((f) => (
          <li key={f.key}>
            <CategoryTile icon={f.icon} label={t(f.labelKey)} to={f.href} comingSoon={f.unavailable} />
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => setMoreOpen(true)}
        aria-haspopup="dialog"
        className="mx-auto mt-3 flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-[13px] font-semibold text-primary-dark ring-1 ring-line transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <LayoutGrid className="h-4 w-4" strokeWidth={1.9} aria-hidden="true" />
        {t('features.more')}
        {rest.length > 0 && <span className="text-meta">{t('features.moreCount', { count: rest.length })}</span>}
      </button>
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
