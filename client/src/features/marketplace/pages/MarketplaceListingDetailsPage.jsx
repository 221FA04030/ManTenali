import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarClock, MapPin, MessageCircle, Phone, ShieldAlert, Tag, UserRound } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { ItemActions } from '../../engagement/ItemActions.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { EmptyState } from '../../../components/ui/EmptyState.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { formatDate, formatRelative } from '../../../lib/format.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { MarketplaceHeader } from '../components/MarketplaceHeader.jsx';
import { ListingImageGallery } from '../components/ListingImageGallery.jsx';
import { ListingStatusBadge } from '../components/ListingStatusBadge.jsx';
import { FavouriteButton } from '../components/ListingCard.jsx';
import { SellerActions } from '../components/SellerActions.jsx';
import { useListing, useMarketCategories, useRevealContact } from '../api.js';
import { attributeValue, findCategory, findSubcategory, nameOf, priceLabel } from '../marketUtils.js';

/** Call / WhatsApp: the number is fetched only when a signed-in person asks for it. */
function ContactSeller({ listing }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const reveal = useRevealContact();
  const [contact, setContact] = useState(null);
  const ask = () => {
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(`/marketplace/listing/${listing.id}`)}`);
      return;
    }
    reveal.mutate(listing.id, {
      onSuccess: setContact,
      onError: (err) => toast.error(t('market.toasts.contactFailed'), { description: t(errorMessageKey(err)) }),
    });
  };
  if (contact) {
    return (
      <div className="flex flex-col gap-2 sm:flex-row">
        <a href={telUrl(contact.phone)} className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-primary px-5 font-semibold text-white hover:bg-primary-dark">
          <Phone className="h-5 w-5" aria-hidden="true" />
          {t('market.call', { phone: contact.phone })}
        </a>
        {contact.whatsapp && (
          <a href={whatsappUrl(contact.whatsapp)} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-full bg-[#1fa855] px-5 font-semibold text-white hover:bg-[#178a45]">
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
            {t('market.whatsapp')}
          </a>
        )}
      </div>
    );
  }
  return (
    <Button size="lg" fullWidth onClick={ask} loading={reveal.isPending} loadingText={t('market.revealing')}>
      <Phone className="h-5 w-5" aria-hidden="true" />
      {user ? t('market.showContact') : t('market.loginToContact')}
    </Button>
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
      <div className="page-wide grid gap-5 p-4 pb-10 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:items-start">
        {/* Phones: photos, then price and contact, then the description (the column
            dissolves into the grid so its parts can be ordered); wide screens: two columns. */}
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <div className="order-1 min-w-0">
            <ListingImageGallery images={l.images} title={l.title} category={cat} />
          </div>
          <section aria-labelledby="mk-desc" className="order-3 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]">
            <h2 id="mk-desc" className="mb-2 text-[16px] font-bold text-heading">
              {t('market.description')}
            </h2>
            <p className="whitespace-pre-line text-[15px] leading-relaxed text-heading">{l.description}</p>
          </section>
          {details.length > 0 && (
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
          <section className="order-2 flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[24px] font-extrabold leading-tight text-heading">{priceLabel(l, t, lang)}</p>
                {l.listingType === 'rent' && <p className="text-xs font-semibold text-primary-dark">{t('market.rentNote')}</p>}
                {l.negotiable && <p className="text-xs text-meta">{t('market.negotiable')}</p>}
                {l.attributes?.deposit !== undefined && (
                  <p className="text-sm text-meta">{t('market.depositLine', { amount: attributeValue('deposit', l.attributes.deposit, t) })}</p>
                )}
              </div>
              {!l.isMine && !closed && <FavouriteButton listing={l} large />}
            </div>
            <h1 className="font-display text-[23px] font-bold leading-tight text-heading">{l.title}</h1>
            <div className="flex flex-wrap items-center gap-2">
              {l.status !== 'active' && <ListingStatusBadge status={l.status} />}
              <span className="rounded-full bg-primary-light px-2.5 py-0.5 text-xs font-semibold text-primary-dark">{t(`market.types.${l.listingType}`)}</span>
              <span className="text-xs text-meta">
                {nameOf(cat, lang)} · {nameOf(sub, lang)}
              </span>
            </div>
            <ul className="flex flex-col gap-1.5 text-sm text-meta">
              <li className="flex items-center gap-2">
                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {[l.location?.area, l.location?.city, l.location?.pincode].filter(Boolean).join(', ')}
              </li>
              <li className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                {t('market.postedOn', { date: formatDate(l.postedAt, lang), ago: formatRelative(l.postedAt, lang) })}
              </li>
            </ul>
            {closed ? (
              <p className="rounded-xl bg-slate-100 p-3 text-sm font-semibold text-slate-800">{t(`market.closedNote.${l.status}`)}</p>
            ) : l.isMine ? null : (
              <ContactSeller listing={l} />
            )}
            {!l.isMine && (
              <ItemActions targetType="listing" targetId={l.id} title={l.title} canSave={false} />
            )}
          </section>

          {l.isMine && <SellerActions listing={l} />}

          <section aria-labelledby="mk-seller" className="order-5 flex items-center gap-3 rounded-2xl bg-white p-4 shadow-soft ring-1 ring-black/[0.05]">
            {l.seller?.avatarUrl ? (
              <img src={l.seller.avatarUrl} alt="" width={48} height={48} className="h-12 w-12 rounded-full object-cover" />
            ) : (
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary-light text-primary">
                <UserRound className="h-6 w-6" aria-hidden="true" />
              </span>
            )}
            <div className="min-w-0">
              <h2 id="mk-seller" className="text-xs text-meta">
                {t(l.listingType === 'service' ? 'market.provider' : 'market.seller')}
              </h2>
              <p className="truncate text-[15px] font-bold text-heading">{l.seller?.name ?? t('market.sellerUnknown')}</p>
            </div>
          </section>

          <section aria-labelledby="mk-safety" className="order-6 rounded-2xl bg-amber-50 p-4 ring-1 ring-amber-200">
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
