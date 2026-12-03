import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Info } from 'lucide-react';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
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
import { useCreateListing, useListing, useMarketCategories, useUpdateListing } from '../api.js';
import { attributeValue, fieldApplies, findCategory, iconFor, isRequired, nameOf, priceLabel } from '../marketUtils.js';

const STEPS = ['category', 'subcategory', 'type', 'photos', 'details', 'preview'];
const select =
  'min-h-tap w-full rounded-xl border bg-white px-3 text-[15px] text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-200';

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
  pincode: '',
  phone: '',
  whatsapp: '',
  declaration: false,
};

/** Which step a server or form error belongs to. */
function stepOfField(field) {
  if (['category'].includes(field)) return 0;
  if (field === 'subcategory') return 1;
  if (field === 'listingType') return 2;
  if (field.startsWith('images')) return 3;
  return 4;
}

/**
 * /marketplace/create and /marketplace/listing/:id/edit - posting an ad in steps:
 * category, subcategory, sale/rent (or service), photos, details, preview, submit.
 * The same rules as the server are applied as people type, so mistakes show here;
 * the server checks everything again.
 */
export default function CreateListingPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const navigate = useNavigate();
  const toast = useToast();
  const { area } = useLocationContext();
  const categories = useMarketCategories();
  const existing = useListing(id);
  const create = useCreateListing();
  const update = useUpdateListing();
  const [s, setS] = useState(() => ({ ...EMPTY, area: area || '' }));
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
      pincode: l.location?.pincode ?? '',
      phone: l.contact?.phone ?? '',
      whatsapp: l.contact?.whatsapp ?? '',
      declaration: Boolean(l.declaration),
    });
    setStep(4);
    setLoaded(true);
  }, [editing, existing.data, loaded]);

  const data = categories.data;
  const cat = findCategory(data, s.category);
  const sub = cat?.subcategories.find((x) => x.key === s.subcategory);
  const types = sub?.listingType ? [sub.listingType] : (cat?.listingTypes ?? []);
  const units = useMemo(() => (s.listingType ? (data?.priceUnits?.[s.listingType] ?? []) : []), [s.listingType, data]);
  const fixedMonthly = s.category === 'properties' && s.listingType === 'rent';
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
      location: { area: s.area.trim(), pincode: s.pincode.trim() },
      attributes: Object.fromEntries(
        Object.entries(s.attributes).filter(([k]) => {
          const f = cat?.attributes.find((a) => a.key === k);
          return f && fieldApplies(f, s.subcategory, s.listingType);
        }),
      ),
      declaration: needsDeclaration ? s.declaration : false,
      contact: { phone: s.phone.trim(), whatsapp: s.whatsapp.trim() },
    }),
    [s, cat, fixedMonthly, units, usesCondition, needsDeclaration],
  );

  /** The same checks as the server, so people see problems at once. */
  function checkDetails() {
    const e = {};
    if (body.title.length < 5) e.title = t('market.form.errors.title');
    if (body.description.length < 20) e.description = t('market.form.errors.description');
    if (s.listingType !== 'service' && (s.price === '' || Number(s.price) < 0)) e.price = t('market.form.errors.price');
    if (usesCondition && !s.condition) e.condition = t('market.form.errors.condition');
    if (body.location.area.length < 2) e.area = t('market.form.errors.area');
    if (body.location.pincode && !/^\d{6}$/.test(body.location.pincode)) e.pincode = t('market.form.errors.pincode');
    if (body.contact.phone.replace(/\D/g, '').length < 10) e.phone = t('market.form.errors.phone');
    if (body.contact.whatsapp && body.contact.whatsapp.replace(/\D/g, '').length < 10) e.whatsapp = t('market.form.errors.phone');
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
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  const next = () => {
    if (step === 4 && !checkDetails()) {
      toast.warning(t('market.form.fixErrors'));
      return;
    }
    setStep((x) => Math.min(x + 1, STEPS.length - 1));
    window.scrollTo({ top: 0 });
  };
  const back = () => setStep((x) => Math.max(x - 1, 0));

  const send = (submit) => {
    const mutation = editing ? update : create;
    const payload = { ...body, submit };
    mutation.mutate(editing ? { id, body: payload } : payload, {
      onSuccess: (l) => {
        if (submit) toast.success(t('market.toasts.sentTitle'), { description: t('market.toasts.sentDesc') });
        else toast.success(t('market.toasts.draftTitle'));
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
      <MarketplaceHeader title={t(editing ? 'market.form.editTitle' : 'market.form.title')} area={area} />
      <div className="page-wide flex max-w-2xl flex-col gap-5 p-4 pb-10">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-primary">{t('market.form.stepOf', { n: step + 1, total: STEPS.length + 1 })}</p>
          <h2 className="text-[19px] font-bold text-heading">{t(`market.form.steps.${STEPS[step]}`)}</h2>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-primary-light" aria-hidden="true">
            <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${((step + 1) / (STEPS.length + 1)) * 100}%` }} />
          </div>
        </div>

        {step === 0 && (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {data.categories.map((c) => {
              const Icon = iconFor(c);
              return (
                <li key={c.key}>
                  <button
                    type="button"
                    className={tile}
                    onClick={() => {
                      set({ category: c.key, subcategory: '', listingType: c.listingTypes.length === 1 ? c.listingTypes[0] : '', attributes: {}, condition: '', declaration: false });
                      setStep(1);
                    }}
                    aria-pressed={s.category === c.key}
                  >
                    <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary-light text-primary">
                      <Icon className="h-6 w-6" aria-hidden="true" />
                    </span>
                    <span className="flex-1 font-semibold text-heading">{nameOf(c, lang)}</span>
                    <ChevronRight className="h-5 w-5 text-meta" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {step === 1 && cat && (
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {cat.subcategories.map((x) => (
              <li key={x.key}>
                <button
                  type="button"
                  className={tile}
                  aria-pressed={s.subcategory === x.key}
                  onClick={() => {
                    const fixed = x.listingType ?? (cat.listingTypes.length === 1 ? cat.listingTypes[0] : '');
                    set({ subcategory: x.key, listingType: fixed || (cat.listingTypes.includes(s.listingType) ? s.listingType : '') });
                    setStep(fixed ? 3 : 2);
                  }}
                >
                  <span className="flex-1 font-semibold text-heading">{nameOf(x, lang)}</span>
                  <ChevronRight className="h-5 w-5 text-meta" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}

        {step === 2 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="sr-only">{t('market.form.steps.type')}</legend>
            {types.map((ty) => (
              <button
                key={ty}
                type="button"
                className={tile}
                aria-pressed={s.listingType === ty}
                onClick={() => {
                  set({ listingType: ty, priceUnit: '' });
                  setStep(3);
                }}
              >
                <span className="flex flex-1 flex-col">
                  <span className="font-semibold text-heading">{t(`market.form.typeChoice.${ty}`)}</span>
                  <span className="text-sm text-meta">{t(`market.form.typeHint.${ty}`)}</span>
                </span>
                <ChevronRight className="h-5 w-5 text-meta" aria-hidden="true" />
              </button>
            ))}
          </fieldset>
        )}

        {step === 3 && (
          <PhotoManager value={s.images} onChange={(images) => set({ images })} max={data.maxPhotos} error={errors.images} />
        )}

        {step === 4 && cat && (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-meta">
              {nameOf(cat, lang)} › {nameOf(sub, lang)} · {t(`market.types.${s.listingType}`)}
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
                  <select className={`${select} border-brand-200`} value={s.priceUnit || units[0]} onChange={(e) => set({ priceUnit: e.target.value })}>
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
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
                {t('market.form.area')} *
                <input
                  list="mk-areas"
                  className={`${select} ${errors.area ? 'border-red-500' : 'border-brand-200'}`}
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
              <Input label={t('market.form.pincode')} inputMode="numeric" maxLength={6} value={s.pincode} onChange={(e) => set({ pincode: e.target.value })} error={errors.pincode} />
              <Input label={`${t('market.form.phone')} *`} type="tel" value={s.phone} onChange={(e) => set({ phone: e.target.value })} error={errors.phone ?? errors['contact.phone']} hint={t('market.form.phoneHint')} />
              <Input label={t('market.form.whatsapp')} type="tel" value={s.whatsapp} onChange={(e) => set({ whatsapp: e.target.value })} error={errors.whatsapp ?? errors['contact.whatsapp']} />
            </div>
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

        {step === 5 && (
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
            <p className="text-xs text-meta">{t('market.form.reviewNote')}</p>
            <div className="flex flex-col gap-2 sm:flex-row-reverse">
              <Button size="lg" fullWidth loading={busy} loadingText={t('loading.sending')} onClick={() => send(true)}>
                {t('market.form.submit')}
              </Button>
              <Button size="lg" variant="secondary" fullWidth disabled={busy} onClick={() => send(false)}>
                {t('market.form.saveDraft')}
              </Button>
            </div>
          </div>
        )}

        <div className="flex justify-between gap-3">
          {step > 0 ? (
            <Button variant="ghost" onClick={back}>
              {t('market.form.back')}
            </Button>
          ) : (
            <span />
          )}
          {(step === 3 || step === 4) && <Button onClick={next}>{t('market.form.next')}</Button>}
        </div>
      </div>
    </>
  );
}
