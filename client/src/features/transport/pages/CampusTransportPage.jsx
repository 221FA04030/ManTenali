import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BusFront, ChevronRight, MapPinned, Route as RouteIcon, Timer } from 'lucide-react';
import { FeatureListHeader, FeaturePage, focusRing } from '../../../components/ui/FeatureList.jsx';
import { cn } from '../../../lib/cn.js';

const card = 'rounded-[20px] bg-white shadow-[0_2px_14px_rgba(23,32,51,0.08)] ring-1 ring-black/[0.03]';

/**
 * /transport - Campus Transport. One option today: Where Is My Bus, the college's live bus
 * tracking, a native screen of this app (/transport/where-is-my-bus).
 */
export default function CampusTransportPage() {
  const { t } = useTranslation();
  const points = [
    { icon: BusFront, text: t('transport.points.buses') },
    { icon: RouteIcon, text: t('transport.points.route') },
    { icon: MapPinned, text: t('transport.points.map') },
    { icon: Timer, text: t('transport.points.eta') },
  ];
  return (
    <FeaturePage>
      <FeatureListHeader title={t('transport.title')} backTo="/" />
      <div className="page-wide flex flex-col gap-3 px-4 pb-10 pt-1">
        <Link
          to="/transport/where-is-my-bus"
          className={cn(card, 'flex flex-col gap-4 p-4 transition-shadow hover:shadow-[0_6px_20px_rgba(23,32,51,0.12)]', focusRing)}
        >
          <span className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary-light text-primary" aria-hidden="true">
              <BusFront className="h-6 w-6" />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-display text-[17px] font-bold text-heading">{t('transport.wimb.title')}</span>
              <span className="text-[13px] text-meta">{t('transport.wimb.subtitle')}</span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-meta" aria-hidden="true" />
          </span>
          <ul className="grid grid-cols-2 gap-2">
            {points.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-2 rounded-xl bg-surface-soft px-3 py-2.5 text-[12.5px] font-medium text-heading">
                <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
          <span className="flex h-11 items-center justify-center rounded-full bg-primary text-[14.5px] font-semibold text-white">{t('transport.wimb.open')}</span>
        </Link>
      </div>
    </FeaturePage>
  );
}
