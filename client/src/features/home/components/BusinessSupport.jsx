import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MessageCircle, Phone, Store } from 'lucide-react';
import { SUPPORT } from '../../../config/support.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';

const btn =
  'inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-input px-4 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/**
 * Business Support card at the end of Home: help with listing a business or
 * updating its details. With a configured support number (config/support.js)
 * it offers Call Us and WhatsApp; without one, the in-app contact page.
 */
export function BusinessSupport() {
  const { t } = useTranslation();
  const { phone, whatsapp } = SUPPORT;
  const hasContact = Boolean(phone || whatsapp);
  return (
    <section aria-labelledby="home-support-title" className="px-4 pb-2 pt-5">
      {/* Home's closing note: a soft indigo panel, set apart from the white cards above. */}
      <div className="rounded-card bg-primary-light p-5 text-heading ring-1 ring-inset ring-brand-200">
        <div className="flex items-start gap-3">
          <Store className="mt-1 h-5 w-5 shrink-0 text-primary" strokeWidth={1.9} aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <h2 id="home-support-title" className="font-display text-[20px] font-bold leading-tight">
              {t('home.support.title')}
            </h2>
            <p className="mt-1 text-[14px] leading-snug text-meta">{t('home.support.body')}</p>
          </div>
        </div>
        {hasContact ? (
          <div className="mt-4 flex gap-3">
            {phone && (
              <a href={telUrl(phone)} className={`${btn} bg-primary text-white hover:bg-primary-dark`}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                {t('home.support.call')}
              </a>
            )}
            {whatsapp && (
              <a
                href={whatsappUrl(whatsapp)}
                target="_blank"
                rel="noopener noreferrer"
                className={`${btn} bg-white text-primary-dark ring-1 ring-inset ring-brand-200 hover:bg-brand-50`}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {t('home.support.whatsapp')}
              </a>
            )}
          </div>
        ) : (
          <Link to="/suggest" className="group ml-8 mt-2 inline-flex min-h-tap items-center gap-0.5 text-[14px] font-semibold text-primary underline-offset-4 hover:underline">
            {t('home.support.contact')}
            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" strokeWidth={2.25} />
          </Link>
        )}
      </div>
    </section>
  );
}
