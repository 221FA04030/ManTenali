import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { MapPin, MessageCircle, Phone } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { SmartImage } from '../../../components/ui/SmartImage.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cldUrl } from '../../../lib/cloudinary.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { cn } from '../../../lib/cn.js';
import { FavouriteButton } from '../../marketplace/components/ListingCard.jsx';
import { useRevealContact } from '../../marketplace/api.js';
import { attributeValue, priceLabel } from '../../marketplace/marketUtils.js';
import { rememberEnquiry } from '../../marketplace/marketMemory.js';
import { AVAILABILITY_TONE } from '../housing.js';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const iconBtn = cn('inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors', focusRing);

/**
 * Contact the owner: the number is shown only to signed-in people, on request (as on the ad's
 * page), so the first tap reveals it and the round buttons become a real call / WhatsApp link.
 */
function ContactOwner({ listing: l }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const reveal = useRevealContact();
  const [contact, setContact] = useState(null);
  const ask = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    reveal.mutate(l.id, {
      onSuccess: (c) => {
        setContact(c);
        rememberEnquiry(l, 'contact');
      },
      onError: (err) => toast.error(t('market.toasts.contactFailed'), { description: t(errorMessageKey(err)) }),
    });
  };
  const hello = t('market.chatHello', { title: l.title });
  const call = cn(iconBtn, 'bg-primary text-white hover:bg-primary-dark disabled:opacity-70');
  const wa = cn(iconBtn, 'text-emerald-700 ring-1 ring-inset ring-emerald-600/60 hover:bg-emerald-50 disabled:opacity-70');
  if (contact) {
    return (
      <div className="relative z-10 flex items-center gap-1.5">
        {contact.whatsapp && (
          <a href={whatsappUrl(contact.whatsapp, hello)} target="_blank" rel="noopener noreferrer" className={wa} aria-label={`WhatsApp - ${l.title}`}>
            <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
          </a>
        )}
        <a href={telUrl(contact.phone)} className={call} aria-label={`${t('housing.call')} ${contact.phone} - ${l.title}`} title={contact.phone}>
          <Phone className="h-[18px] w-[18px]" aria-hidden="true" />
        </a>
      </div>
    );
  }
  return (
    <div className="relative z-10 flex items-center gap-1.5">
      {l.hasWhatsapp && (
        <button type="button" onClick={ask} disabled={reveal.isPending} className={wa} aria-label={`WhatsApp - ${l.title}`}>
          <MessageCircle className="h-[18px] w-[18px]" aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={ask} disabled={reveal.isPending} className={call} aria-label={`${t('housing.contactOwner')} - ${l.title}`} title={t('housing.contactOwner')}>
        <Phone className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    </div>
  );
}

/** The one-line summary a hostel or a rental shows on its card. */
function details(l, kind, t) {
  const a = l.attributes ?? {};
  const v = (k) => attributeValue(k, a[k], t);
  if (kind === 'hostels') {
    return [a.hostelFor && t(`housing.for.${a.hostelFor}`), a.sharing && v('sharing'), a.food && v('food'), a.ac && v('ac')].filter(Boolean);
  }
  return [a.bedrooms ? t('housing.bhk', { count: a.bedrooms }) : null, a.furnishing && v('furnishing')].filter(Boolean);
}

/**
 * A hostel or a rental, compact: photo (with room availability) on the left; name, monthly fee
 * or rent, place and distance, and a one-line summary (boys / girls, sharing, food; or BHK and
 * furnishing); then View details and the owner's call / WhatsApp buttons. Facilities, deposit
 * and the owner are on the ad's page. The whole card opens the ad.
 */
export function HousingCard({ listing: l, kind, fallbackPhoto }) {
  const { t, i18n } = useTranslation();
  const a = l.attributes ?? {};
  const lines = details(l, kind, t);
  const place = [l.location?.area, a.distanceKm !== undefined ? attributeValue('distanceKm', a.distanceKm, t) : null].filter(Boolean).join(' · ');
  const fallback = <Photo name={fallbackPhoto} sizes="112px" className="h-full w-full bg-gray-100" />;
  return (
    <article className="relative flex min-w-0 gap-3 rounded-2xl bg-white p-2.5 shadow-card ring-1 ring-line transition-shadow hover:ring-primary/40">
      <div className="relative h-[108px] w-[92px] shrink-0 self-start overflow-hidden rounded-xl bg-gray-100 min-[400px]:w-[104px] sm:h-[120px] sm:w-[120px]">
        {l.image?.url ? (
          <SmartImage src={cldUrl(l.image.url, { w: 240, h: 240 })} alt="" width={240} height={240} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
        {a.availability && AVAILABILITY_TONE[a.availability] && (
          <span className={cn('absolute inset-x-1 bottom-1 rounded-md px-1 py-0.5 text-center text-[10px] font-bold leading-tight ring-1', AVAILABILITY_TONE[a.availability])}>
            {attributeValue('availability', a.availability, t)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-1">
          <h3 className="min-w-0 flex-1 text-[14.5px] font-bold leading-snug text-heading">
            <Link to={`/marketplace/listing/${l.id}`} className="line-clamp-2 after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary">
              {l.title}
            </Link>
          </h3>
          <span className="relative z-10 -mr-1 -mt-1">
            <FavouriteButton listing={l} className="h-9 w-9 shadow-none ring-0" />
          </span>
        </div>
        <p className="font-display text-[15.5px] font-bold leading-tight text-primary-dark">{priceLabel(l, t, i18n.language)}</p>
        {place && (
          <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[12px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        {lines.length > 0 && <p className="mt-0.5 truncate text-[12px] font-medium text-heading">{lines.join(' · ')}</p>}
        <div className="mt-auto flex items-center justify-between gap-2 pt-1.5">
          <span className="inline-flex min-h-[36px] items-center rounded-full bg-primary-light px-3 text-[12.5px] font-bold text-primary-dark" aria-hidden="true">
            {t('housing.viewDetails')}
          </span>
          <ContactOwner listing={l} />
        </div>
      </div>
    </article>
  );
}
