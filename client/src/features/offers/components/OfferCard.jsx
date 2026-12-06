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
 * Offer row: the picture (or a coupon stub carrying the discount) on the left;
 * then what the deal is, who offers it and where, the coupon code as a dashed
 * "ticket" to read out at the counter, and how long it runs. The discount is
 * written once: on the stub when there is no photo, as a line when there is.
 */
export function OfferCard({ offer: o, showBusiness = true, compact = false }) {
  const { t } = useTranslation();
  const hasPhoto = Boolean(o.image?.url ?? o.business?.photo?.url);
  const who = showBusiness && o.business ? [o.business.name, o.business.area].filter(Boolean).join(', ') : null;
  return (
    <div className={`flex items-start gap-1 ${endsIn(o.validToDate).ended ? 'opacity-60 grayscale' : ''}`}>
      <Link
        to={`/offers/${o.id}`}
        className="group flex min-w-0 flex-1 gap-4 rounded-xl py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      >
        <OfferPhoto offer={o} />
        <span className="flex min-w-0 flex-1 flex-col gap-1 pt-0.5">
          {hasPhoto && o.discountLabel && <span className="font-display text-[15px] font-bold leading-tight text-offer-text">{o.discountLabel}</span>}
          <span
            className={`${compact ? 'line-clamp-1' : 'line-clamp-2'} font-display text-[16px] font-bold leading-snug text-heading group-hover:text-primary-dark`}
          >
            {o.title}
          </span>
          {who && <span className="line-clamp-1 text-[13px] text-meta">{who}</span>}
          <span className="mt-1 flex flex-wrap items-center gap-2">
            {o.couponCode && (
              <span className="rounded-md border border-dashed border-copper px-1.5 py-0.5 text-[12.5px] font-semibold text-offer-text">
                {t('offers.useCode', { code: o.couponCode })}
              </span>
            )}
            <EndsIn validToDate={o.validToDate} />
            {o.isSeed && <SampleBadge />}
          </span>
          <span className="sr-only">{t('offers.viewOffer')}</span>
        </span>
      </Link>
      <AdminModerationMenu type="offer" id={o.id} title={o.title} className="-mr-2 mt-2" />
    </div>
  );
}
