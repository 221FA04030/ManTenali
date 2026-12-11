import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Check, Info, UserRound } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { useAuth } from '../../auth/AuthContext.jsx';
import { Photo } from '../../../components/ui/Photo.jsx';
import { MARKET_PHOTO } from '../../../lib/photos.js';
import { Button } from '../../../components/ui/Button.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { ErrorState } from '../../../components/ui/ErrorState.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { chip } from '../../../components/ui/Chips.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { TENALI_AREAS } from '../../../config/areas.js';
import { MarketplaceHeader } from '../components/MarketplaceHeader.jsx';
import { PhotoManager } from '../components/PhotoManager.jsx';
import { CategorySpecificFields } from '../components/CategorySpecificFields.jsx';
import { ListingCard } from '../components/ListingCard.jsx';
import { useAdminUpdateListing, useCreateListing, useListing, useMarketCategories, useUpdateListing } from '../api.js';
import { attributeValue, fieldApplies, findCategory, iconFor, isRequired, nameOf, postableCategories, priceLabel } from '../marketUtils.js';
import { RENTALS } from '../../vehicles/vehicles.js';

const STEPS = ['category', 'photos', 'details', 'seller', 'preview'];
const select =
  'min-h-tap w-full rounded-xl border bg-white px-3 text-[15px] text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-line';

const EMPTY = {
  category: '',
  subcategory: '',
  listingType: '',
  images: [],
  title: '',
  description: '',
  price: '',
  priceUnit: '',
  negotiable: false,
  condition: '',
  attributes: {},
  area: '',
  line: '',
  pincode: '',
  phone: '',
  whatsapp: '',
  ownerName: '',
  declaration: false,
};

const SELLER_FIELDS = ['area', 'line', 'pincode', 'phone', 'whatsapp', 'ownerName'];

/** Which step a server or form error belongs to. */
function stepOfField(field) {
  if (['category', 'subcategory', 'listingType'].includes(field)) return 0;
  if (field.startsWith('images')) return 1;
  if (field.startsWith('location') || field.startsWith('contact') || SELLER_FIELDS.includes(field)) return 3;
  return 2;
}

/**
 * /marketplace/create and /marketplace/listing/:id/edit - posting an ad in five steps:
 * category (with subcategory and sell/rent), photos, details, seller info, preview.
 * Saved through the API: a draft, or sent for review (nothing is published from the browser).
 * The same rules as the server are applied as people type, so mistakes show here;
 * the server checks everything again.
 * `admin`: /admin/marketplace/:id/edit - an admin edits anyone's ad; it is saved as is (no review).
 */
const RENTAL_SUBCATEGORIES = ['motorcycles', 'scooters', 'cars'];
/** What a link may choose in advance: a hostel or rental home, or a bike or car for rent. */
function presetFrom(params) {
  const category = params.get('category');
  if (category === 'hostels' || category === 'rooms') return { category, listingType: 'rent' };
  if (category === 'vehicles' && params.get('type') === 'rent') {
    const subcategory = params.get('subcategory');
    return { category, listingType: 'rent', subcategory: RENTAL_SUBCATEGORIES.includes(subcategory) ? subcategory : '' };
  }
  return null;
}

export default function CreateListingPage({ admin = false }) {
  const { id } = useParams();
  const editing = Boolean(id);
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const toast = useToast();
  const { area } = useLocationContext();
  const { user } = useAuth();
  const categories = useMarketCategories();
  const existing = useListing(id);
  const create = useCreateListing();
  const ownerUpdate = useUpdateListing();
  const adminUpdate = useAdminUpdateListing();
  const update = admin ? adminUpdate : ownerUpdate;
  // "List your hostel" / "Post a property" open the form with their category chosen (always a rent).
  const [searchParams] = useSearchParams();
  // "Post a bike / car for rent" (Bike & Car Rentals) opens it on Bikes & Cars, For rent, with the vehicle type chosen.
  const preset = editing ? null : presetFrom(searchParams);
  const [s, setS] = useState(() => ({ ...EMPTY, area: area || '', ...(preset ?? {}) }));
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState({});
  const [loaded, setLoaded] = useState(!editing);

  // Editing: start from the saved ad (owners receive its contact and details).
  useEffect(() => {
    const l = existing.data;
    if (!editing || !l || loaded) return;
    setS({
      category: l.category,
      subcategory: l.subcategory,
      listingType: l.listingType,
      images: l.images ?? [],
      title: l.title,
      description: l.description,
      price: l.price ?? '',
      priceUnit: l.priceUnit,
      negotiable: Boolean(l.negotiable),
      condition: l.condition ?? '',
      attributes: l.attributes ?? {},
      area: l.location?.area ?? '',
      line: l.location?.line ?? '',
      pincode: l.location?.pincode ?? '',
      phone: l.contact?.phone ?? '',
      whatsapp: l.contact?.whatsapp ?? '',
      ownerName: l.ownerName ?? '',
      declaration: Boolean(l.declaration),
    });
    setStep(2);
    setLoaded(true);
  }, [editing, existing.data, loaded]);

  const data = categories.data;
  const cat = findCategory(data, s.category);
  // Hostels and rentals also take a street / landmark and the owner's name.
  const housing = Boolean(cat?.separate);
  const sub = cat?.subcategories.find((x) => x.key === s.subcategory);
  // Rentals (Bikes, Cars) post through their own form: "Post a Bike" / "Post a Car" (and editing one).
  // The Marketplace form sells vehicles but never rents them out, so a rental never lands in the Marketplace.
  const rentalKind = s.category === 'vehicles' && s.listingType === 'rent' && (preset || editing) ? (s.subcategory === 'cars' ? 'cars' : 'bikes') : null;
  const typesFor = (c, x) => (rentalKind ? ['rent'] : x?.listingType ? [x.listingType] : (c?.listingTypes ?? []).filter((ty) => !(c.key === 'vehicles' && ty === 'rent')));
  const types = typesFor(cat, sub);
  // A category may price differently (vehicle rent: per day or per hour).
  const units = useMemo(() => (s.listingType ? (cat?.priceUnits?.[s.listingType] ?? data?.priceUnits?.[s.listingType] ?? []) : []), [s.listingType, data, cat]);
  const fixedMonthly = (s.category === 'properties' || s.category === 'rooms') && s.listingType === 'rent';
  // Older categories are kept only for an ad that already uses them.
  const subChoices = cat
    ? cat.subcategories.filter((x) => (editing && x.key === s.subcategory) || (!x.legacy && (!rentalKind || RENTALS[rentalKind].subcategories.includes(x.key))))
    : [];
  const categoryDone = Boolean(cat && sub && s.listingType);
  const usesCondition = Boolean(cat?.condition && !(cat.noConditionFor ?? []).includes(s.subcategory));
  const needsDeclaration = Boolean(cat?.declaration && (!cat.declarationFor || cat.declarationFor.includes(s.subcategory)));
  const set = (patch) => setS((x) => ({ ...x, ...patch }));

  const body = useMemo(
    () => ({
      title: s.title.trim(),
      description: s.description.trim(),
      category: s.category,
      subcategory: s.subcategory,
      listingType: s.listingType,
      price: s.price === '' ? null : Number(s.price),
      priceUnit: fixedMonthly ? 'month' : s.priceUnit || units[0] || 'total',
      negotiable: s.negotiable,
      condition: usesCondition ? s.condition || null : null,
      images: s.images,
      location: { area: s.area.trim(), pincode: s.pincode.trim(), ...(housing ? { line: s.line.trim() } : {}) },
      attributes: Object.fromEntries(
        Object.entries(s.attributes).filter(([k]) => {
          const f = cat?.attributes.find((a) => a.key === k);
          return f && fieldApplies(f, s.subcategory, s.listingType);
        }),
      ),
      declaration: needsDeclaration ? s.declaration : false,
      contact: { phone: s.phone.trim(), whatsapp: s.whatsapp.trim(), ...(housing ? { name: s.ownerName.trim() } : {}) },
    }),
    [s, cat, fixedMonthly, units, usesCondition, needsDeclaration, housing],
  );

  /** The same checks as the server, so people see problems at once. */
  function checkStep(n) {
    const e = n === 2 ? detailErrors() : n === 3 ? sellerErrors() : {};
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  function sellerErrors() {
    const e = {};
    if (body.location.area.length < 2) e.area = t('market.form.errors.area');
    if (body.location.pincode && !/^\d{6}$/.test(body.location.pincode)) e.pincode = t('market.form.errors.pincode');
    if (body.contact.phone.replace(/\D/g, '').length < 10) e.phone = t('market.form.errors.phone');
    if (body.contact.whatsapp && body.contact.whatsapp.replace(/\D/g, '').length < 10) e.whatsapp = t('market.form.errors.phone');
    return e;
  }

  function detailErrors() {
    const e = {};
    if (body.title.length < 5) e.title = t('market.form.errors.title');
    if (body.description.length < 20) e.description = t('market.form.errors.description');
    if (s.listingType !== 'service' && (s.price === '' || Number(s.price) < 0)) e.price = t('market.form.errors.price');
    if (usesCondition && !s.condition) e.condition = t('market.form.errors.condition');
    for (const f of cat?.attributes ?? []) {
      if (fieldApplies(f, s.subcategory, s.listingType) && isRequired(cat, f.key, s.subcategory)) {
        const v = s.attributes[f.key];
        if (v === undefined || v === null || v === '') e[`attributes.${f.key}`] = t('market.form.errors.required');
      }
    }
    const minAge = cat?.minAgeMonths?.[s.subcategory];
    if (minAge !== undefined && s.attributes.ageMonths !== undefined && s.attributes.ageMonths !== null && s.attributes.ageMonths < minAge) {
      e['attributes.ageMonths'] = t('market.form.errors.tooYoung');
    }
    if (needsDeclaration && !s.declaration) e.declaration = t('market.form.errors.declaration');
    return e;
  }

  const next = () => {
    if (!checkStep(step)) {
      toast.warning(t('market.form.fixErrors'));
      return;
    }
    setStep((x) => Math.min(x + 1, STEPS.length - 1));
    window.scrollTo({ top: 0 });
  };
  const back = () => {
    if (step === 0 && rentalKind && !editing) {
      navigate(RENTALS[rentalKind].to); // a rental form never turns into a Marketplace ad
      return;
    }
    if (step === 0 && cat && !editing) {
      set({ category: '', subcategory: '', listingType: '' });
      return;
    }
    setErrors({});
    setStep((x) => Math.max(x - 1, 0));
  };

  const send = (submit) => {
    const mutation = editing ? update : create;
    if (mutation.isPending) return; // one request at a time: a double tap can't post twice
    const payload = admin ? body : { ...body, submit };
    mutation.mutate(editing ? { id, body: payload } : payload, {
      onSuccess: (l) => {
        if (admin) {
          toast.success(t('market.admin.saved'), { description: l.title });
          navigate(-1);
          return;
        }
        // Sent for review and saved by the server: the confirmation screen (it reads the status back).
        // `replace`, so Back from there doesn't reopen a form that was already sent.
        if (submit && l.status !== 'draft') {
          navigate(`/marketplace/submitted/${l.id}`, { replace: true });
          return;
        }
        toast.success(t('market.toasts.draftTitle'));
        navigate(`/marketplace/my-listings?tab=${l.status === 'draft' ? 'draft' : 'pending'}`);
      },
      onError: (err) => {
        const fe = err.fieldErrors ?? {};
        setErrors(fe);
        const first = Object.keys(fe)[0];
        if (first) setStep(stepOfField(first));
        toast.error(t('market.toasts.postFailed'), { description: err.status === 400 || err.status === 409 || err.status === 429 ? err.message : t(errorMessageKey(err)) });
      },
    });
  };

  if (categories.isPending || (editing && !loaded && existing.isPending)) return <PageLoader message={t('market.form.loading')} />;
  if (categories.isError) return <ErrorState error={categories.error} onRetry={() => categories.refetch()} />;
  if (editing && existing.isError) return <ErrorState error={existing.error} onRetry={() => existing.refetch()} />;

  const preview = {
    id: id ?? 'preview',
    title: body.title,
    price: body.price,
    priceUnit: body.priceUnit,
    negotiable: body.negotiable,
    listingType: body.listingType,
    category: body.category,
    subcategory: body.subcategory,
    condition: body.condition,
    image: body.images[0] ?? null,
    location: { area: body.location.area },
    postedAt: new Date().toISOString(),
    status: 'active',
  };
  const busy = create.isPending || update.isPending;
  const tile =
    'flex min-h-[64px] w-full items-center gap-3 rounded-2xl bg-white p-3 text-left shadow-soft ring-1 ring-black/[0.05] transition-colors hover:bg-primary-light/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

  return (
    <>
      <MarketplaceHeader title={t(editing ? 'market.form.editTitle' : rentalKind ? `vehicles.post.title_${rentalKind}` : 'market.form.title')} area={area} />
      <div className="page-wide flex max-w-2xl flex-col gap-5 p-4 pb-10">
        <div>
          <p className="text-[13px] font-semibold text-primary">{t('market.form.stepOf', { n: step + 1, total: STEPS.length })}</p>
          <h2 className="text-[19px] font-bold text-heading">{t(`market.form.steps.${STEPS[step]}`)}</h2>
          <ol className="mt-2 grid grid-cols-5 gap-1" aria-label={t('market.form.progress')}>
            {STEPS.map((k, i) => (
              <li key={k} className={`h-1.5 rounded-full ${i <= step ? 'bg-primary' : 'bg-primary-light'}`}>
                <span className="sr-only">
                  {t(`market.form.steps.${k}`)}
                  {i === step ? ` (${t('market.form.current')})` : ''}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {step === 0 && !cat && (
          <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            {postableCategories(data).map((c) => {
              const Icon = iconFor(c);
              return (
                <li key={c.key}>
                  <button
                    type="button"
                    className="flex h-full w-full flex-col overflow-hidden rounded-2xl bg-white text-left shadow-soft ring-1 ring-black/[0.05] transition-colors hover:ring-primary/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    onClick={() => set({ category: c.key, subcategory: '', listingType: c.listingTypes.length === 1 ? c.listingTypes[0] : '', attributes: {}, condition: '', declaration: false })}
                  >
                    {MARKET_PHOTO[c.key] ? (
                      <Photo name={MARKET_PHOTO[c.key]} sizes="(min-width: 640px) 200px, 45vw" className="aspect-[4/3] w-full" />
                    ) : (
                      <span className="flex aspect-[4/3] w-full items-center justify-center bg-primary-light text-primary">
                        <Icon className="h-8 w-8" aria-hidden="true" />
                      </span>
                    )}
                    <span className="p-2.5 text-[14px] font-semibold leading-tight text-heading">{nameOf(c, lang)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {step === 0 && cat && (
          <div className="flex flex-col gap-5">
            <div className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.05]">
              {MARKET_PHOTO[cat.key] && <Photo name={MARKET_PHOTO[cat.key]} sizes="64px" className="h-12 w-16 shrink-0 rounded-lg" />}
              {rentalKind ? (
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold text-heading">{t(`vehicles.form.where_${rentalKind}`)}</span>
                  <span className="text-[13px] leading-snug text-meta">{t(`vehicles.form.hint_${rentalKind}`)}</span>
                </span>
              ) : (
                <span className="min-w-0 flex-1 font-semibold text-heading">{nameOf(cat, lang)}</span>
              )}
              {!editing && !rentalKind && (
                <Button variant="ghost" size="sm" onClick={() => set({ category: '', subcategory: '', listingType: '' })}>
                  {t('market.form.change')}
                </Button>
              )}
            </div>
            {subChoices.length > 1 || !s.subcategory ? (
            <fieldset>
              <legend className="mb-2 text-sm font-semibold text-ink">{t(rentalKind === 'bikes' ? 'vehicles.form.bikeType' : 'market.form.steps.subcategory')}</legend>
              <div className="flex flex-wrap gap-2">
                {subChoices.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    aria-pressed={s.subcategory === x.key}
                    className={chip(s.subcategory === x.key)}
                    onClick={() => {
                      const allowed = typesFor(cat, x);
                      set({ subcategory: x.key, listingType: allowed.length === 1 ? allowed[0] : allowed.includes(s.listingType) ? s.listingType : '' });
                    }}
                  >
                    {nameOf(x, lang)}
                  </button>
                ))}
              </div>
            </fieldset>
            ) : null}
            {sub && types.length > 1 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-sm font-semibold text-ink">{t('market.form.steps.type')}</legend>
                {types.map((ty) => (
                  <button
                    key={ty}
                    type="button"
                    className={`${tile} ${s.listingType === ty ? 'ring-2 ring-primary' : ''}`}
                    aria-pressed={s.listingType === ty}
                    onClick={() => set({ listingType: ty, priceUnit: '' })}
                  >
                    <span className="flex flex-1 flex-col">
                      <span className="font-semibold text-heading">{t(`market.form.typeChoice.${ty}`)}</span>
                      <span className="text-sm text-meta">{t(`market.form.typeHint.${ty}`)}</span>
                    </span>
                    {s.listingType === ty && <Check className="h-5 w-5 text-primary" aria-hidden="true" />}
                  </button>
                ))}
              </fieldset>
            )}
          </div>
        )}

        {step === 1 && (
          <PhotoManager value={s.images} onChange={(images) => set({ images })} max={data.maxPhotos} error={errors.images} />
        )}

        {step === 2 && cat && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-meta">
              {rentalKind ? t(`vehicles.form.where_${rentalKind}`) : nameOf(cat, lang)} › {nameOf(sub, lang)} · {t(`market.types.${s.listingType}`)}
            </p>
            <Input label={`${t('market.form.adTitle')} *`} value={s.title} maxLength={90} onChange={(e) => set({ title: e.target.value })} error={errors.title} hint={t('market.form.adTitleHint')} />
            <Input
              as="textarea"
              rows={5}
              label={`${t('market.description')} *`}
              value={s.description}
              maxLength={3000}
              onChange={(e) => set({ description: e.target.value })}
              error={errors.description}
              hint={t('market.form.descriptionHint')}
            />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Input
                label={`${t(s.listingType === 'rent' ? 'market.form.rent' : s.listingType === 'service' ? 'market.form.serviceCharge' : 'market.form.price')}${s.listingType === 'service' ? '' : ' *'}`}
                type="number"
                inputMode="numeric"
                min="0"
                value={s.price}
                onChange={(e) => set({ price: e.target.value })}
                error={errors.price}
                hint={s.listingType === 'service' ? t('market.form.serviceChargeHint') : fixedMonthly ? t('market.form.perMonth') : undefined}
              />
              {s.listingType !== 'sale' && !fixedMonthly && (
                <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                  {t('market.form.per')}
                  <select className={`${select} border-line`} value={s.priceUnit || units[0]} onChange={(e) => set({ priceUnit: e.target.value })}>
                    {units.map((u) => (
                      <option key={u} value={u}>
                        {t(`market.units.${u}`)}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <label className="flex min-h-tap items-center gap-3 text-[15px]">
              <input type="checkbox" checked={s.negotiable} onChange={(e) => set({ negotiable: e.target.checked })} className="h-5 w-5 accent-brand-700" />
              {t('market.form.negotiable')}
            </label>
            {usesCondition && (
              <fieldset>
                <legend className="mb-2 text-sm font-semibold text-ink">{t('market.fields.condition')} *</legend>
                <div className="flex flex-wrap gap-2">
                  {data.conditions.map((c) => (
                    <button key={c} type="button" aria-pressed={s.condition === c} className={chip(s.condition === c)} onClick={() => set({ condition: c })}>
                      {t(`market.conditions.${c}`)}
                    </button>
                  ))}
                </div>
                {errors.condition && <p className="mt-1 text-sm text-red-700">{errors.condition}</p>}
              </fieldset>
            )}
            <CategorySpecificFields category={cat} subcategory={s.subcategory} listingType={s.listingType} value={s.attributes} onChange={(attributes) => set({ attributes })} errors={errors} />
            {needsDeclaration && (
              <label className={`flex items-start gap-3 rounded-2xl p-3 text-sm ${errors.declaration ? 'bg-red-50 ring-1 ring-red-300' : 'bg-amber-50 ring-1 ring-amber-200'}`}>
                <input type="checkbox" checked={s.declaration} onChange={(e) => set({ declaration: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-brand-700" />
                <span>
                  {(data.declarations[cat.declaration] ?? {})[lang] ?? data.declarations[cat.declaration]?.en}
                  {errors.declaration && <span className="mt-1 block font-semibold text-red-700">{errors.declaration}</span>}
                </span>
              </label>
            )}
            <p className="flex items-start gap-2 rounded-xl bg-primary-light/60 p-3 text-xs text-primary-dark">
              <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t('market.form.rules')}
            </p>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3 rounded-2xl bg-white p-3 shadow-soft ring-1 ring-black/[0.05]">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt="" width={44} height={44} className="h-11 w-11 rounded-full object-cover" />
              ) : (
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary-light text-primary">
                  <UserRound className="h-5 w-5" aria-hidden="true" />
                </span>
              )}
              <span className="min-w-0">
                <span className="block text-xs text-meta">{t('market.form.postingAs')}</span>
                <span className="block truncate font-semibold text-heading">{user?.name}</span>
              </span>
            </div>
            <p className="text-xs text-meta">{t('market.form.sellerHint')}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {t('market.form.area')} *
                <input
                  list="mk-areas"
                  className={`${select} ${errors.area ? 'border-red-500' : 'border-line'}`}
                  value={s.area}
                  maxLength={80}
                  onChange={(e) => set({ area: e.target.value })}
                  placeholder={t('market.form.areaPlaceholder')}
                  aria-invalid={errors.area ? true : undefined}
                />
                <datalist id="mk-areas">
                  {TENALI_AREAS.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
                {errors.area && <span className="text-sm font-normal text-red-700">{errors.area}</span>}
              </label>
              {housing && (
                <Input label={t('market.form.addressLine')} maxLength={160} value={s.line} onChange={(e) => set({ line: e.target.value })} error={errors.line ?? errors['location.line']} hint={t('market.form.addressLineHint')} />
              )}
              <Input label={t('market.form.pincode')} inputMode="numeric" maxLength={6} value={s.pincode} onChange={(e) => set({ pincode: e.target.value })} error={errors.pincode} />
              {housing && (
                <Input label={t('market.form.ownerName')} maxLength={60} autoComplete="name" value={s.ownerName} onChange={(e) => set({ ownerName: e.target.value })} error={errors.ownerName ?? errors['contact.name']} hint={t('market.form.ownerNameHint')} />
              )}
              <Input label={`${t('market.form.phone')} *`} type="tel" value={s.phone} onChange={(e) => set({ phone: e.target.value })} error={errors.phone ?? errors['contact.phone']} hint={t('market.form.phoneHint')} />
              <Input label={t('market.form.whatsapp')} type="tel" value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} error={errors.whatsapp ?? errors['contact.whatsapp']} />
            </div>
          </div>
        )}

        {step === 4 && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-meta">{t('market.form.previewIntro')}</p>
            <div className="max-w-[16rem]">
              <ListingCard listing={preview} categories={data} to="#" showFavourite={false} />
            </div>
            <dl className="grid grid-cols-1 gap-2 rounded-2xl bg-white p-4 text-sm shadow-soft ring-1 ring-black/[0.05]">
              <div>
                <dt className="text-xs text-meta">{t('market.form.price')}</dt>
                <dd className="font-semibold">{priceLabel(preview, t, lang)}</dd>
              </div>
              <div>
                <dt className="text-xs text-meta">{t('market.description')}</dt>
                <dd className="whitespace-pre-line">{body.description}</dd>
              </div>
              {Object.entries(body.attributes).map(([k, v]) => {
                const shown = attributeValue(k, v, t);
                return shown ? (
                  <div key={k}>
                    <dt className="text-xs text-meta">{t(`market.fields.${k}`)}</dt>
                    <dd className="font-semibold">{shown}</dd>
                  </div>
                ) : null;
              })}
              <div>
                <dt className="text-xs text-meta">{t('market.form.photosCount')}</dt>
                <dd className="font-semibold">{body.images.length}</dd>
              </div>
            </dl>
            <p className="text-xs text-meta">{t(admin ? 'market.admin.editNote' : 'market.form.reviewNote')}</p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              {admin ? (
                <Button size="lg" fullWidth loading={busy} loadingText={t('loading.sending')} onClick={() => send(false)}>
                  {t('market.admin.saveChanges')}
                </Button>
              ) : (
                <>
                  <Button size="lg" fullWidth loading={busy} loadingText={t('loading.sending')} onClick={() => send(true)}>
                    {t('market.form.submit')}
                  </Button>
                  <Button size="lg" variant="secondary" fullWidth disabled={busy} onClick={() => send(false)}>
                    {t('market.form.saveDraft')}
                  </Button>
                </>
              )}
            </div>
          </div>
        )}

        <div className="flex justify-between gap-3">
          {step > 0 || (cat && !editing) ? (
            <Button variant="ghost" onClick={back}>
              {t('market.form.back')}
            </Button>
          ) : (
            <span />
          )}
          {step >= 1 && step <= 3 && <Button onClick={next}>{t('market.form.next')}</Button>}
          {step === 0 && categoryDone && <Button onClick={next}>{t('market.form.next')}</Button>}
        </div>
      </div>
    </>
  );
}
