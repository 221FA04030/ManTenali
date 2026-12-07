import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Briefcase } from 'lucide-react';
import { useNewsList } from '../../news/api.js';
import { Section } from '../../../components/ui/Section.jsx';
import { formatRelative } from '../../../lib/format.js';

/**
 * Opportunities on Home: the newest internships, placements, hackathons, competitions and
 * workshops (news items of type "opportunity", published by the admin team through the existing
 * news tools). Real data only: the section is hidden when there are none or the request fails.
 */
export function OpportunitiesSection() {
  const { t, i18n } = useTranslation();
  const q = useNewsList({ type: 'opportunity' });
  const items = (q.data?.pages?.[0]?.data ?? []).slice(0, 3);
  if (!items.length) return null;
  return (
    <Section
      id="home-opportunities-title"
      title={t('home.opportunities.title')}
      subtitle={t('home.opportunities.subtitle')}
      to="/news?type=opportunity"
      seeAllLabel={t('common.viewAll')}
      band={false}
    >
      <ul className="mx-4 flex flex-col gap-2.5">
        {items.map((n) => (
          <li key={n.id}>
            <Link
              to={`/news/${n.slug}`}
              className="flex items-start gap-3 rounded-card bg-white p-3.5 ring-1 ring-line transition-colors hover:bg-primary-light/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-tile bg-orange-50 text-orange-800">
                <Briefcase className="h-5 w-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="line-clamp-2 font-display text-[15.5px] font-semibold leading-snug text-heading">{n.title}</span>
                {n.summary && <span className="mt-0.5 line-clamp-2 text-[13.5px] leading-snug text-ink-soft">{n.summary}</span>}
                <span className="mt-1 block text-[13px] text-meta">
                  {n.sourceName}, {formatRelative(n.updatedAt ?? n.publishedAt, i18n.language)}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
