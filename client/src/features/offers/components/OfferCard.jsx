import { useState } from 'react';
import { endsIn } from '../../../lib/dates.js';
import { Link } from 'react-router-dom';
import { TicketPercent } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { SampleBadge } from '../../../components/ui/Badge.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { EndsIn } from './OfferBits.jsx';
import { AdminModerationMenu } from '../../moderation/components/AdminModerationMenu.jsx';

/** The offer's own image, else its business's photo, else a coupon stub with the real discount. */
function OfferPhoto({ offer: o }) {
  const [failed, setFailed] = useState(false);
  const url = o.image?.url ?? o.business?.photo?.url;
  if (url && !failed) {
    return (
      <img
        src={cldUrl(url, { w: 184, h: 184 })}
        alt=""
        width={92}
        height={92}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
        className="h-[92px] w-[92px] shrink-0 rounded-xl bg-surface-soft object-cover"
      />
    );
  }
  return (
    // A torn-off coupon: the discount itself, set large, with notches on its sides.
    <span aria-hidden="true" className="coupon-stub relative flex h-[92px] w-[92px] shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl bg-orange-50 px-2 text-center text-accent ring-1 ring-inset ring-orange-100">
      {o.discountLabel ? (
        <span className="line-clamp-3 break-words font-display text-[19px] font-bold leading-[1.05]">{o.discountLabel}</span>
      ) : (
        <TicketPercent className="h-8 w-8" strokeWidth={1.7} />
      )}
    </span>
  );
}

/**
 * Offer row in the reference's offers layout: photo on the left, the business
 * name, the offer, the deal line in the offer colour (with the coupon code if
 * there is one) and how long it runs.
 */
export function OfferCard({ offer: o, showBusiness = true, compact = false }) {
  const { t } = useTranslation();
  return (
    <div className={`flex items-start gap-1 ${endsIn(o.validToDate).ended ? 'opacity-60 grayscale' : ''}`}>
    <Link
      to={`/offers/${o.id}`}
      className="group flex min-w-0 flex-1 gap-4 rounded-xl py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
    >
      <OfferPhoto offer={o} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 pt-0.5">
        {showBusiness && o.business && (
          <span className="truncate text-[16px] font-bold leading-snug text-heading group-hover:text-primary-dark">{o.business.name}</span>
        )}
        <span className={`${compact || showBusiness ? 'line-clamp-1' : 'line-clamp-2 font-semibold text-heading'} text-[13px] text-meta`}>{o.title}</span>
        <span className="truncate text-[13px] font-semibold text-offer-text">
          {o.discountLabel}
          {o.couponCode && ` | ${t('offers.useCode', { code: o.couponCode })}`}
        </span>
        <span className="mt-1 flex flex-wrap items-center gap-2">
          <EndsIn validToDate={o.validToDate} />
          {o.isSeed && <SampleBadge />}
        </span>
        {showBusiness && o.business?.area && <span className="text-[12px] text-meta">{o.business.area}</span>}
        <span className="sr-only">{t('offers.viewOffer')}</span>
      </span>
    </Link>
    <AdminModerationMenu type="offer" id={o.id} title={o.title} className="-mr-2 mt-2" />
    </div>
  );
}
