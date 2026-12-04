import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MessageCircle, Phone, Store } from 'lucide-react';
import { SUPPORT } from '../../../config/support.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';

const btn =
  'inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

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
      <div className="rounded-card bg-white p-4 shadow-card ring-1 ring-line">
        <div className="flex items-start gap-3">
          <span aria-hidden="true" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
            <Store className="h-5 w-5" strokeWidth={1.9} />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="home-support-title" className="text-ui-card text-heading">
              {t('home.support.title')}
            </h2>
            <p className="mt-0.5 text-ui-body text-meta">{t('home.support.body')}</p>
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
                className={`${btn} bg-white text-primary ring-1 ring-inset ring-primary hover:bg-primary-light`}
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {t('home.support.whatsapp')}
              </a>
            )}
          </div>
        ) : (
          <Link to="/suggest" className="group mt-3 inline-flex min-h-tap items-center gap-0.5 text-[14px] font-semibold text-primary hover:text-primary-dark">
            {t('home.support.contact')}
            <ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" strokeWidth={2.25} />
          </Link>
        )}
      </div>
    </section>
  );
}
