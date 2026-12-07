import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { PhotoBand } from '../../../components/ui/Header.jsx';
import { FEATURE_PHOTO } from '../../../lib/photos.js';

/** Discover's rows, each with the photo of its feature (coming-soon rows keep their icon). */
const EXPLORE_PHOTO = {
  campusGuide: 'campus-main',
  opportunities: FEATURE_PHOTO.opportunities,
  offers: FEATURE_PHOTO.offers,
  news: FEATURE_PHOTO.news,
  events: FEATURE_PHOTO.events,
  community: FEATURE_PHOTO.community,
  marketplace: FEATURE_PHOTO.marketplace,
  health: FEATURE_PHOTO.healthMedical,
  education: FEATURE_PHOTO.educationCat,
};
import { ListRow } from '../../../components/ui/ListRow.jsx';
import { EXPLORE_ROWS } from '../../../config/navigation.js';
import { useBusinessCategoryLink } from '../../categories/api.js';

/** /discover - every section of ManaVignan: Phase 1 sections active, later phases dimmed "Coming soon". */
export default function ExplorePage() {
  const { t } = useTranslation();
  const categoryLink = useBusinessCategoryLink();
  const navigate = useNavigate();
  return (
    <div className="min-h-full bg-white">
      <PhotoBand
        photo="campus-academics"
        title={t('explore.title')}
        subtitle={t('explore.subtitle')}
        onBack={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}
      />
      <ul className="page-wide divide-y divide-line px-4 pb-8 pt-1">
        {EXPLORE_ROWS.map((row) => {
          const link = row.categorySlug ? categoryLink(row.categorySlug) : { to: row.to };
          return (
            <li key={row.key}>
              <ListRow
                flat
                icon={row.icon}
                photo={EXPLORE_PHOTO[row.key]}
                title={t(row.titleKey)}
                subtitle={t(row.subtitleKey)}
                to={link.to}
                comingSoon={row.comingSoon || link.missing}
              />
            </li>
          );
        })}
      </ul>
    </div>
  );
}
