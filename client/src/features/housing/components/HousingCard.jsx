import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, MapPin, MessageCircle, Phone, UserRound } from 'lucide-react';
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

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';
const btn = cn('inline-flex min-h-[40px] min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-bold transition-colors', focusRing);

const availabilityTone = {
  available: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20',
  few_left: 'bg-amber-50 text-amber-800 ring-amber-600/20',
  full: 'bg-red-50 text-red-700 ring-red-600/20',
};

/**
 * Contact the owner: the number is shown only to signed-in people, on request (as on the ad's
 * page), so the first tap reveals it and the buttons become a real call / WhatsApp link.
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
  if (contact) {
    return (
      <div className="relative z-10 grid grid-cols-2 gap-2">
        <a href={telUrl(contact.phone)} className={cn(btn, 'bg-primary text-white hover:bg-primary-dark')} aria-label={`${t('housing.call')} ${contact.phone} - ${l.title}`}>
          <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">{contact.phone}</span>
        </a>
        {contact.whatsapp ? (
          <a
            href={whatsappUrl(contact.whatsapp, hello)}
            target="_blank"
            rel="noopener noreferrer"
            className={cn(btn, 'text-emerald-700 ring-1 ring-inset ring-emerald-600/60 hover:bg-emerald-50')}
            aria-label={`WhatsApp - ${l.title}`}
          >
            <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="truncate">WhatsApp</span>
          </a>
        ) : (
          <span />
        )}
      </div>
    );
  }
  return (
    <div className="relative z-10 grid grid-cols-2 gap-2">
      <button type="button" onClick={ask} disabled={reveal.isPending} className={cn(btn, 'bg-primary text-white hover:bg-primary-dark disabled:opacity-70')} aria-label={`${t('housing.contactOwner')} - ${l.title}`}>
        <Phone className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="truncate">{reveal.isPending ? t('market.revealing') : t('housing.contactOwner')}</span>
      </button>
      {l.hasWhatsapp ? (
        <button type="button" onClick={ask} disabled={reveal.isPending} className={cn(btn, 'text-emerald-700 ring-1 ring-inset ring-emerald-600/60 hover:bg-emerald-50 disabled:opacity-70')} aria-label={`WhatsApp - ${l.title}`}>
          <MessageCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">WhatsApp</span>
        </button>
      ) : (
        <span />
      )}
    </div>
  );
}

/** The detail line(s) a hostel or a rental shows on its card. */
function details(l, kind, t) {
  const a = l.attributes ?? {};
  const v = (k) => attributeValue(k, a[k], t);
  if (kind === 'hostels') {
    return [
      a.hostelFor && t(`housing.for.${a.hostelFor}`),
      a.sharing && v('sharing'),
      a.food && v('food'),
      a.ac && v('ac'),
    ].filter(Boolean);
  }
  return [
    a.bedrooms ? t('housing.bhk', { count: a.bedrooms }) : null,
    a.furnishing && v('furnishing'),
    a.deposit !== undefined ? t('housing.deposit', { amount: v('deposit') }) : null,
  ].filter(Boolean);
}

/**
 * A hostel or a rental: photo on the left; title, monthly fee or rent, place and distance,
 * the key details, facilities and room availability (hostels) or owner / broker (rents);
 * then Contact owner and WhatsApp. The card opens the ad's full page ("View details").
 */
export function HousingCard({ listing: l, kind, fallbackPhoto }) {
  const { t, i18n } = useTranslation();
  const a = l.attributes ?? {};
  const facilities = Array.isArray(a.facilities) ? a.facilities : [];
  const lines = details(l, kind, t);
  const place = [l.location?.area, a.distanceKm !== undefined ? attributeValue('distanceKm', a.distanceKm, t) : null].filter(Boolean).join(' · ');
  const fallback = <Photo name={fallbackPhoto} sizes="160px" className="h-full w-full bg-gray-100" />;
  return (
    <article className="relative grid min-w-0 grid-cols-[6.75rem_minmax(0,1fr)] gap-x-3 gap-y-2.5 rounded-card bg-white p-3 shadow-card ring-1 ring-line transition-shadow hover:ring-primary/40 min-[400px]:grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[9rem_minmax(0,1fr)] sm:grid-rows-[1fr_auto]">
      <div className="relative aspect-[4/5] w-full self-start overflow-hidden rounded-xl bg-gray-100 sm:row-span-2">
        {l.image?.url ? (
          <SmartImage src={cldUrl(l.image.url, { w: 320, h: 400 })} alt="" width={320} height={400} className="h-full w-full" imgClassName="h-full w-full object-cover" fallback={fallback} />
        ) : (
          fallback
        )}
        {a.availability && (
          <span className={cn('absolute bottom-1.5 left-1.5 rounded-md px-1.5 py-0.5 text-[10.5px] font-bold ring-1', availabilityTone[a.availability])}>
            {attributeValue('availability', a.availability, t)}
          </span>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-start gap-1">
          <h3 className="min-w-0 flex-1 text-[15px] font-bold leading-snug text-heading">
            <Link to={`/marketplace/listing/${l.id}`} className="line-clamp-2 after:absolute after:inset-0 after:rounded-card focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-primary">
              {l.title}
            </Link>
          </h3>
          <span className="relative z-10 -mr-1 -mt-1">
            <FavouriteButton listing={l} className="shadow-none ring-0" />
          </span>
        </div>
        <p className="font-display text-[17px] font-bold leading-tight text-primary-dark">{priceLabel(l, t, i18n.language)}</p>
        {place && (
          <p className="flex min-w-0 items-center gap-1 text-[12.5px] text-meta">
            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{place}</span>
          </p>
        )}
        {lines.length > 0 && <p className="line-clamp-2 text-[12.5px] font-medium text-heading">{lines.join(' · ')}</p>}
        {facilities.length > 0 && (
          <ul className="flex flex-wrap gap-1" aria-label={t('housing.facilitiesLabel')}>
            {facilities.slice(0, 3).map((f) => (
              <li key={f} className="rounded-md bg-surface-soft px-1.5 py-0.5 text-[11px] font-semibold text-meta ring-1 ring-line">
                {t(`market.options.facilities.${f}`)}
              </li>
            ))}
            {facilities.length > 3 && <li className="px-1 py-0.5 text-[11px] font-semibold text-meta">+{facilities.length - 3}</li>}
          </ul>
        )}
        {kind === 'rents' && a.postedBy && (
          <p className="inline-flex items-center gap-1 text-[12px] font-semibold text-meta">
            <BadgeCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
            {attributeValue('postedBy', a.postedBy, t)}
          </p>
        )}
        {l.owner?.name && (
          <p className="flex min-w-0 items-center gap-1 text-[12px] text-meta">
            <UserRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('housing.row.owner', { name: l.owner.name })}</span>
          </p>
        )}
        <span className="text-[12px] font-semibold text-primary" aria-hidden="true">
          {t('housing.viewDetails')} ›
        </span>
      </div>
      <div className="col-span-2 self-end sm:col-span-1 sm:col-start-2">
        <ContactOwner listing={l} />
      </div>
    </article>
  );
}
