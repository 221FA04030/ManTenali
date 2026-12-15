import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '../../../components/ui/Card.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { ImageUpload } from '../../../components/ui/ImageUpload.jsx';
import { isIsoDate, istToday } from '../../../lib/dates.js';
import { AD_CATEGORIES } from '../api.js';

const MAX_DAYS = 365;
const PHONE_RX = /^\+?[0-9][0-9 -]{5,18}$/;
const dayMs = (d) => Date.parse(`${d}T00:00:00Z`);

export function adToState(a) {
  return {
    title: a?.title ?? '',
    businessName: a?.businessName ?? '',
    description: a?.description ?? '',
    adCategory: a?.adCategory ?? '',
    contactPerson: a?.contactPerson ?? '',
    contactPhone: a?.contactPhone ?? '',
    websiteUrl: a?.websiteUrl ?? '',
    validFrom: a?.validFrom ?? istToday(),
    validTo: a?.validTo ?? '',
    bannerImage: a?.bannerImage ?? null,
    status: 'draft',
  };
}

/** Client checks mirroring the server: required fields, phone, https link, validity (expiry on/after start, max a year, not past). */
export function validateAd(s, { today = istToday(), requireFuture = true } = {}) {
  const e = {};
  if (s.title.trim().length < 3) e.title = 'ads.v.title';
  if (s.businessName.trim().length < 2) e.businessName = 'ads.v.businessName';
  if (!s.adCategory) e.adCategory = 'ads.v.category';
  if (s.contactPerson.trim().length < 2) e.contactPerson = 'ads.v.contactPerson';
  const digits = s.contactPhone.replace(/\D/g, '');
  if (!PHONE_RX.test(s.contactPhone.trim()) || digits.length < 7 || digits.length > 15) e.contactPhone = 'ads.v.phone';
  if (s.websiteUrl.trim() && !/^https:\/\/\S+\.\S+/.test(s.websiteUrl.trim())) e.websiteUrl = 'ads.v.website';
  if (!isIsoDate(s.validFrom)) e.validFrom = 'ads.v.date';
  if (!isIsoDate(s.validTo)) e.validTo = 'ads.v.date';
  if (!e.validFrom && !e.validTo) {
    if (s.validTo < s.validFrom) e.validTo = 'ads.v.expiryBeforeStart';
    else if (dayMs(s.validTo) - dayMs(s.validFrom) > MAX_DAYS * 86_400_000) e.validTo = 'ads.v.tooLong';
    else if (requireFuture && s.validTo < today) e.validTo = 'ads.v.expired';
  }
  return e;
}

/** State -> API body. On edits, cleared optional fields are sent as null; `kind` only on create. */
export function adPayload(s, { editing = false, admin = false } = {}) {
  const clear = editing ? null : undefined;
  const p = {
    kind: editing ? undefined : 'ad',
    title: s.title.trim(),
    businessName: s.businessName.trim(),
    description: s.description.trim(),
    adCategory: s.adCategory,
    contactPerson: s.contactPerson.trim(),
    contactPhone: s.contactPhone.trim(),
    websiteUrl: s.websiteUrl.trim() || clear,
    validFrom: s.validFrom,
    validTo: s.validTo,
    bannerImage: s.bannerImage ?? clear,
  };
  if (admin && !editing) p.status = s.status;
  return Object.fromEntries(Object.entries(p).filter(([, v]) => v !== undefined));
}

/**
 * Advertisement form for submitters and admins (Events & Ads). Only ad fields:
 * no venue, no event times. `children` renders extra sections before the button.
 */
export function AdForm({ ad, mode = 'submission', onSubmit, submitting, submitLabel, serverErrors = {}, children, requireFuture = true }) {
  const { t } = useTranslation();
  const admin = mode === 'admin';
  const [s, setS] = useState(() => adToState(ad));
  const [errors, setErrors] = useState({});
  const set = (patch) => setS((p) => ({ ...p, ...patch }));
  const field = (name) => ({ value: s[name], onChange: (e) => set({ [name]: e.target.value }) });
  const err = (k) => (errors[k] ? t(errors[k]) : serverErrors[k]);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const found = validateAd(s, { requireFuture });
        setErrors(found);
        if (Object.keys(found).length) return;
        onSubmit(s);
      }}
    >
      {Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">
          {t('form.fixErrors')}
        </p>
      )}
      <Card className="flex flex-col gap-4">
        <Input label={`${t('ads.f.title')} *`} maxLength={120} error={err('title')} {...field('title')} />
        <Input label={`${t('ads.f.businessName')} *`} maxLength={120} error={err('businessName')} {...field('businessName')} />
        <Input as="select" label={`${t('ads.f.category')} *`} error={err('adCategory')} {...field('adCategory')}>
          <option value="">{t('form.choose')}</option>
          {AD_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`ads.categories.${c}`)}
            </option>
          ))}
        </Input>
        <Input as="textarea" label={t('ads.f.description')} maxLength={2000} error={err('description')} {...field('description')} />
        <ImageUpload
          purpose={admin ? 'event_banner' : 'submission_banner'}
          label={t('ads.f.image')}
          value={s.bannerImage}
          onChange={(bannerImage) => set({ bannerImage })}
          alt={s.title}
        />
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-base font-bold">{t('ads.f.contact')}</h2>
        <Input label={`${t('ads.f.contactPerson')} *`} maxLength={80} autoComplete="name" error={err('contactPerson')} {...field('contactPerson')} />
        <Input label={`${t('ads.f.contactPhone')} *`} type="tel" inputMode="tel" maxLength={20} autoComplete="tel" placeholder="+91 98480 12345" error={err('contactPhone')} {...field('contactPhone')} />
        <Input label={t('ads.f.website')} type="url" placeholder="https://" error={err('websiteUrl')} {...field('websiteUrl')} />
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="text-base font-bold">{t('ads.f.validity')}</h2>
        <p className="text-xs text-ink-soft">{t('ads.f.validityHint')}</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Input label={`${t('ads.f.validFrom')} *`} type="date" error={err('validFrom')} {...field('validFrom')} />
          <Input label={`${t('ads.f.validTo')} *`} type="date" min={s.validFrom || undefined} error={err('validTo')} {...field('validTo')} />
        </div>
        {admin && !ad && (
          <Input as="select" label={t('form.status')} {...field('status')}>
            <option value="draft">{t('events.status.draft')}</option>
            <option value="published">{t('events.status.published')}</option>
          </Input>
        )}
      </Card>

      {children}

      <Button type="submit" size="lg" fullWidth loading={submitting} loadingText={t('loading.submitting')}>
        {submitLabel ?? t('common.save')}
      </Button>
    </form>
  );
}
