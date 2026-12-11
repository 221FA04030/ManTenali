import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock, HandCoins, MapPin, MessageCircle, Phone, Send, ShieldAlert, Tag, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ItemActions } from '../../engagement/ItemActions.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Modal } from '../../../components/ui/Modal.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { formatDate, formatINR, formatRelative } from '../../../lib/format.js';
import { smsUrl, telUrl, whatsappUrl } from '../../../lib/geo.js';
import { MarketplaceHeader } from '../components/MarketplaceHeader.jsx';
import { ListingImageGallery } from '../components/ListingImageGallery.jsx';
import { ListingStatusBadge } from '../components/ListingStatusBadge.jsx';
import { FavouriteButton, ListingRail } from '../components/ListingCard.jsx';
import { SellerActions } from '../components/SellerActions.jsx';
import { useListing, useMarketCategories, useRevealContact, useSellerListings } from '../api.js';
import { attributeValue, conditionGroup, findCategory, findSubcategory, nameOf, priceLabel } from '../marketUtils.js';
import { rememberEnquiry, rememberViewed } from '../marketMemory.js';
import { AVAILABILITY_TONE, roomType } from '../../housing/housing.js';
import { cn } from '../../../lib/cn.js';

/** The message a buyer sends with an offer (they can still edit it in WhatsApp or SMS). */
function offerText(t, listing, amount, lang) {
  return t('market.offer.message', { title: listing.title, amount: formatINR(Number(amount), lang), price: priceLabel(listing, t, lang) });
}

/** "Make an offer": an amount, then the seller's WhatsApp (or SMS) opens with the message filled in. */
function OfferDialog({ open, onClose, listing, contact }) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [amount, setAmount] = useState('');
  const valid = /^\d{1,9}$/.test(amount) && Number(amount) > 0;
  const text = valid ? offerText(t, listing, amount, lang) : '';
  const href = contact?.whatsapp ? whatsappUrl(contact.whatsapp, text) : contact ? smsUrl(contact.phone, text) : '#';
  return (
    <Modal open={open} onClose={onClose} title={t('market.offer.title')}>
      <div className="flex flex-col gap-4">
        <p className="text-sm text-meta">{t('market.offer.intro', { price: priceLabel(listing, t, lang) })}</p>
        <Input
          label={t('market.offer.amount')}
          type="number"
          inputMode="numeric"
          min="1"
          value={amount}
          onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 9))}
          hint={t('market.offer.hint')}
        />
        {valid && <p className="rounded-xl bg-gray-50 p-3 text-sm text-heading ring-1 ring-line">{text}</p>}
        <a
          href={valid ? href : undefined}
          target={contact?.whatsapp ? '_blank' : undefined}
          rel="noopener noreferrer"
          aria-disabled={!valid}
          onClick={(e) => {
            if (!valid) {
              e.preventDefault();
              return;
            }
            rememberEnquiry(listing, 'offer', Number(amount));
            onClose();
          }}
          className={`inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-5 font-semibold text-white ${valid ? 'bg-primary hover:bg-primary-dark' : 'pointer-events-none bg-primary/40'}`}
        >
          <Send className="h-5 w-5" aria-hidden="true" />
          {t(contact?.whatsapp ? 'market.offer.sendWhatsapp' : 'market.offer.sendSms')}
        </a>
      </div>
    </Modal>
  );
}

/**
 * Chat with the seller, make an offer, or call. The number is fetched only when a
 * signed-in person asks (POST /contact, counted and rate-limited); chat happens in
 * WhatsApp (or SMS), not inside ManaVignan.
 */
/** Hostel and rental ads (their own screens): the person is the owner, and there is nothing to bargain over. */
const HOUSING = new Set(['hostels', 'rooms']);

function ContactSeller({ listing, housing }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const reveal = useRevealContact();
  const [contact, setContact] = useState(null);
  const [offerOpen, setOfferOpen] = useState(false);
  const ask = (then) => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/marketplace/listing/${listing.id}`)}`);
      return;
    }
    if (contact) {
      then?.();
      return;
    }
    reveal.mutate(listing.id, {
      onSuccess: (c) => {
        setContact(c);
        rememberEnquiry(listing, 'contact');
        then?.();
      },
      onError: (err) => toast.error(t('market.toasts.contactFailed'), { description: t(errorMessageKey(err)) }),
    });
  };
  const hello = t('market.chatHello', { title: listing.title });
  const pill = 'inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-[15px] font-semibold';
  return (
    <div className="flex flex-col gap-2">
      {contact ? (
        <div className="flex flex-col gap-2 min-[400px]:flex-row">
          <a
            href={contact.whatsapp ? whatsappUrl(contact.whatsapp, hello) : smsUrl(contact.phone, hello)}
            target={contact.whatsapp ? '_blank' : undefined}
            rel="noopener noreferrer"
            className={`${pill} bg-primary text-white hover:bg-primary-dark`}
          >
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
            {t(contact.whatsapp ? 'market.chatWhatsapp' : 'market.chatSms')}
          </a>
          <a href={telUrl(contact.phone)} className={`${pill} bg-white text-primary-dark ring-1 ring-primary/40 hover:bg-primary-light/60`}>
            <Phone className="h-5 w-5" aria-hidden="true" />
            {t('market.call', { phone: contact.phone })}
          </a>
        </div>
      ) : (
        <Button size="lg" fullWidth onClick={() => ask()} loading={reveal.isPending} loadingText={t('market.revealing')}>
          <MessageCircle className="h-5 w-5" aria-hidden="true" />
          {housing ? t(user ? 'housing.contactOwner' : 'housing.loginToContact') : user ? t('market.chatWithSeller') : t('market.loginToContact')}
        </Button>
      )}
      {listing.listingType !== 'service' && !housing && (
        <Button variant="secondary" size="lg" fullWidth disabled={reveal.isPending} onClick={() => ask(() => setOfferOpen(true))}>
          <HandCoins className="h-5 w-5" aria-hidden="true" />
          {t('market.makeOffer')}
        </Button>
      )}
      <OfferDialog key={offerOpen ? 'open' : 'closed'} open={offerOpen} onClose={() => setOfferOpen(false)} listing={listing} contact={contact} />
    </div>
  );
}

/** Hostels and rentals, under the title: who it is for, the room type and room availability. */
function HousingFacts({ listing: l }) {
  const { t } = useTranslation();
  const a = l.attributes ?? {};
  const type = roomType(l);
  const chip = 'rounded-md px-2 py-0.5 text-[12px] font-semibold';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {a.hostelFor && <span className={cn(chip, 'bg-primary-light text-primary-dark')}>{t(`housing.for.${a.hostelFor}`)}</span>}
      {type && <span className={cn(chip, 'bg-gray-100 text-heading')}>{t(`housing.row.types.${type}`)}</span>}
      {a.availability && <span className={cn(chip, 'ring-1', AVAILABILITY_TONE[a.availability])}>{attributeValue('availability', a.availability, t)}</span>}
    </div>
  );
}

/** Hostels and rentals: the details as a compact list, then facilities and amenities as chips. */
function HousingDetails({ listing: l, details }) {
  const { t } = useTranslation();
  const facts = details.filter((d) => !['facilities', 'availability', 'hostelFor', 'deposit'].includes(d.key));
  const facilities = Array.isArray(l.attributes?.facilities) ? l.attributes.facilities : [];
  if (!facts.length && !facilities.length) return null;
  return (
    <section aria-labelledby="mk-details" className="order-3 flex flex-col gap-3 rounded-2xl bg-white p-3.5 shadow-soft ring-1 ring-black/[0.05]">
      <h2 id="mk-details" className="text-[15px] font-bold text-heading">
        {t('market.details')}
      </h2>
      {facts.length > 0 && (
        <dl className="grid grid-cols-2 gap-x-3 gap-y-2 sm:grid-cols-3">
          {facts.map((d) => (
            <div key={d.key} className="min-w-0">
              <dt className="text-[11.5px] text-meta">{t(`market.fields.${d.key}`)}</dt>
              <dd className="text-[13.5px] font-semibold text-heading">{d.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {facilities.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t border-line pt-2.5">
          <h3 className="text-[13px] font-bold text-heading">{t('housing.facilitiesTitle')}</h3>
          <ul className="flex flex-wrap gap-1.5" aria-label={t('housing.facilitiesTitle')}>
            {facilities.map((f) => (
              <li key={f} className="rounded-md bg-surface-soft px-2 py-0.5 text-[12px] font-semibold text-heading ring-1 ring-line">
                {t(`market.options.facilities.${f}`)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** The seller: photo, name, member since, and their other live ads. */
function SellerCard({ listing: l, categories, housing }) {
  const { t, i18n } = useTranslation();
  const others = useSellerListings(housing ? undefined : l.seller?.id, l.id);
  return (
    <section aria-labelledby="mk-seller" className={cn('order-5 flex flex-col rounded-2xl bg-white shadow-soft ring-1 ring-black/[0.05]', housing ? 'gap-2 p-3.5' : 'gap-3 p-4')}>
      <div className="flex items-center gap-3">
        {l.seller?.avatarUrl ? (
          <img src={l.seller.avatarUrl} alt="" width={52} height={52} className={cn('rounded-full object-cover', housing ? 'h-11 w-11' : 'h-[52px] w-[52px]')} />
        ) : (
          <span className={cn('flex items-center justify-center rounded-full bg-primary-light text-primary', housing ? 'h-11 w-11' : 'h-[52px] w-[52px]')}>
            <UserRound className="h-6 w-6" aria-hidden="true" />
          </span>
        )}
        <div className="min-w-0">
          <h2 id="mk-seller" className="text-xs text-meta">
            {housing ? t('housing.postedByLabel') : t(l.listingType === 'service' ? 'market.provider' : 'market.seller')}
          </h2>
          <p className="truncate text-[16px] font-bold text-heading">{l.seller?.name ?? t('market.sellerUnknown')}</p>
          {housing && l.ownerName && l.ownerName !== l.seller?.name && <p className="truncate text-[13px] font-semibold text-heading">{t('housing.row.owner', { name: l.ownerName })}</p>}
          {l.seller?.memberSince && <p className="text-[12.5px] text-meta">{t('market.memberSince', { date: formatDate(l.seller.memberSince, i18n.language, { day: undefined }) })}</p>}
        </div>
      </div>
      <p className="text-[12px] text-meta">{t('market.notVerified')}</p>
      {/* Hostels and rentals: the owner, without a row of their other ads (keeps the page short). */}
      {!housing && others.data?.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-line pt-3">
          <h3 className="text-[14px] font-bold text-heading">{t('market.moreFromSeller')}</h3>
          <ListingRail items={others.data} categories={categories} label={t('market.moreFromSeller')} />
        </div>
      )}
    </section>
  );
}

/** /marketplace/listing/:id - one ad with photos, price, details, seller and contact. */
export default function MarketplaceListingDetailsPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const categories = useMarketCategories();
  const query = useListing(id);
  const l = query.data;
  const cat = l ? findCategory(categories.data, l.category) : null;
  const sub = l ? findSubcategory(categories.data, l.category, l.subcategory) : null;
  const shown = l ? findCategory(categories.data, l.displayCategory ?? l.category) : null;
  const housing = Boolean(l) && HOUSING.has(l.displayCategory ?? l.category);

  // Recently viewed (this device only); not your own ads.
  useEffect(() => {
    if (l && !l.isMine && l.status === 'active') rememberViewed(l);
  }, [l]);

  if (query.isPending) return <PageLoader message={t('market.loadingAd')} />;
  if (query.isError) {
    return (
      <>
        <MarketplaceHeader title={t('market.title')} />
        <div className="page-wide p-4">
          {query.error?.status === 404 ? (
            <EmptyState icon={Tag} title={t('market.notFoundTitle')} body={t('market.notFoundBody')} action={<Link to="/marketplace" className="font-semibold text-primary">{t('market.backToMarket')}</Link>} />
          ) : (
            <ErrorState error={query.error} onRetry={() => query.refetch()} />
          )}
        </div>
      </>
    );
  }

  const details = (cat?.attributes ?? [])
    .map((f) => ({ key: f.key, value: attributeValue(f.key, l.attributes?.[f.key], t) }))
    .filter((d) => d.value !== null);
  const closed = l.status === 'sold' || l.status === 'rented';

  return (
    <>
      <MarketplaceHeader title={nameOf(sub, lang) || t('market.title')} area={l.location?.area} />
      {/* grid-cols-[minmax(0,1fr)]: on phones the single column may shrink below its content (a wide row inside scrolls instead of widening the page). */}
      <div className={cn('page-wide grid grid-cols-[minmax(0,1fr)] px-4 pb-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start', housing ? 'gap-3 pt-3' : 'gap-5 pt-4')}>
        {/* Phones: photos, then price and contact, then the description (the column
            dissolves into the grid so its parts can be ordered); wide screens: two columns. */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="order-1 min-w-0">
            <ListingImageGallery images={l.images} title={l.title} category={shown ?? cat} compact={housing} />
          </div>
          <section aria-labelledby="mk-desc" className={cn('rounded-2xl bg-white shadow-soft ring-1 ring-black/[0.05]', housing ? 'order-4 p-3.5' : 'order-3 p-4')}>
            <h2 id="mk-desc" className={cn('font-bold text-heading', housing ? 'mb-1 text-[15px]' : 'mb-2 text-[16px]')}>
              {t('market.description')}
            </h2>
            <p className={cn('whitespace-pre-line leading-relaxed text-heading', housing ? 'text-[14px]' : 'text-[15px]')}>{l.description}</p>
          </section>
          {housing ? (
            <HousingDetails listing={l} details={details} />
          ) : details.length > 0 && (
            <section aria-labelledby="mk-details" className="order-4 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]">
              <h2 id="mk-details" className="mb-2 text-[16px] font-bold text-heading">
                {t('market.details')}
              </h2>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">
                {l.condition && (
                  <div>
                    <dt className="text-xs text-meta">{t('market.fields.condition')}</dt>
                    <dd className="text-[14px] font-semibold text-heading">{t(`market.conditions.${l.condition}`)}</dd>
                  </div>
                )}
                {details.map((d) => (
                  <div key={d.key}>
                    <dt className="text-xs text-meta">{t(`market.fields.${d.key}`)}</dt>
                    <dd className="text-[14px] font-semibold text-heading">{d.value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>

        <aside className="contents lg:sticky lg:top-4 lg:flex lg:flex-col lg:gap-4">
          <section className={cn('order-2 flex flex-col rounded-2xl bg-white shadow-soft ring-1 ring-black/[0.05]', housing ? 'gap-2 p-3.5' : 'gap-3 p-4')}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className={cn('font-extrabold leading-tight text-heading', housing ? 'text-[21px]' : 'text-[24px]')}>{priceLabel(l, t, lang)}</p>
                {l.listingType === 'rent' && !housing && <p className="text-xs font-semibold text-primary-dark">{t('market.rentNote')}</p>}
                {l.attributes?.deposit !== undefined && (
                  <p className="text-sm text-meta">{t('market.depositLine', { amount: attributeValue('deposit', l.attributes.deposit, t) })}</p>
                )}
              </div>
              {!l.isMine && !closed && <FavouriteButton listing={l} large />}
            </div>
            <h1 className={cn('font-display font-bold leading-tight text-heading', housing ? 'text-[19px]' : 'text-[23px]')}>{l.title}</h1>
            {housing && <HousingFacts listing={l} />}
            <div className={cn('flex flex-wrap items-center gap-1.5', housing && l.status === 'active' && 'hidden')}>
              {l.status !== 'active' && <ListingStatusBadge status={l.status} />}
              {l.condition && (
                <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${conditionGroup(l.condition) === 'used' ? 'bg-gray-100 text-gray-800' : 'bg-emerald-50 text-emerald-800'}`}>
                  {t(`market.conditions.${l.condition}`)}
                </span>
              )}
              {l.negotiable && <span className="rounded-md bg-primary-light px-2 py-0.5 text-xs font-semibold text-primary-dark">{t('market.negotiable')}</span>}
              {l.listingType !== 'sale' && !housing && <span className="rounded-md bg-primary-light px-2 py-0.5 text-xs font-semibold text-primary-dark">{t(`market.types.${l.listingType}`)}</span>}
            </div>
            <p className="text-xs text-meta">
              <Link to={`/marketplace?category=${shown?.key ?? l.category}`} className="font-semibold text-primary hover:underline">
                {nameOf(shown ?? cat, lang)}
              </Link>
              {sub && <> · {nameOf(sub, lang)}</>}
            </p>
            <ul className="flex flex-col gap-1.5 text-sm text-meta">
              <li className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {[l.location?.line, l.location?.area, l.location?.city, l.location?.pincode].filter(Boolean).join(', ')}
              </li>
              <li className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {t('market.postedOn', { date: formatDate(l.postedAt, lang), ago: formatRelative(l.postedAt, lang) })}
              </li>
            </ul>
            {closed ? (
              <p className="rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-800">{t(`market.closedNote.${l.status}`)}</p>
            ) : l.isMine ? null : (
              <ContactSeller listing={l} housing={housing} />
            )}
            {!l.isMine && (
              <ItemActions targetType="listing" targetId={l.id} title={l.title} canSave={false} />
            )}
          </section>

          {l.isMine && <SellerActions listing={l} />}

          <SellerCard listing={l} categories={categories.data} housing={housing} />

          <section aria-labelledby="mk-safety" className={cn('order-6 rounded-2xl bg-amber-50 ring-1 ring-amber-200', housing ? 'p-3.5' : 'p-4')}>
            <h2 id="mk-safety" className="mb-2 flex items-center gap-2 text-sm font-bold text-amber-900">
              <ShieldAlert className="h-4 w-4" aria-hidden="true" />
              {t('market.safety.title')}
            </h2>
            <ul className="list-disc space-y-1 pl-5 text-[13px] text-amber-950">
              {['meet', 'inspect', 'noAdvance', 'documents'].map((k) => (
                <li key={k}>{t(`market.safety.${k}`)}</li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
