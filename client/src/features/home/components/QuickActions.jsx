import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarPlus, MessageSquarePlus, Stethoscope, Tag } from 'lucide-react';
import { useBusinessCategoryLink } from '../../categories/api.js';

/**
 * The things people come to do, said plainly and one tap away (the "quick
 * actions" pattern of GPay and PhonePe): sell something, ask the community,
 * share an event, find a hospital. Each opens an existing page; nothing new.
 */
export function QuickActions() {
  const { t } = useTranslation();
  const categoryLink = useBusinessCategoryLink();
  const health = categoryLink('health-medical');
  const actions = [
    { key: 'sell', icon: Tag, to: '/marketplace/create' },
    { key: 'ask', icon: MessageSquarePlus, to: '/community/new' },
    { key: 'event', icon: CalendarPlus, to: '/events/submit' },
    { key: 'doctor', icon: Stethoscope, to: health.to },
  ];
  return (
    <nav aria-label={t('home.quick.label')} className="mx-auto mt-3 w-full max-w-[48rem]">
      <ul className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-1">
        {actions.map(({ key, icon: Icon, to }) => (
          <li key={key} className="shrink-0">
            <Link
              to={to}
              className="inline-flex h-11 items-center gap-2 rounded-input bg-white pl-2.5 pr-3.5 text-[14px] font-semibold text-heading shadow-card ring-1 ring-line transition-colors hover:bg-primary-light/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center rounded-lg bg-secondary/10 text-secondary-text">
                <Icon className="h-4 w-4" strokeWidth={2} />
              </span>
              {t(`home.quick.${key}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
