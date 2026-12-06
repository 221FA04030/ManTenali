import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowRight, MessageCircle, Phone } from 'lucide-react';
import { SUPPORT } from '../../../config/support.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';

const quiet =
  'inline-flex min-h-tap items-center gap-1.5 rounded-control px-2 text-[13px] font-semibold text-secondary-text transition-colors hover:bg-white/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary';

/** A small shopfront with a striped awning, drawn in the card's two greens. Decorative. */
function Shopfront() {
  return (
    <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0" aria-hidden="true" focusable="false">
      <rect x="0" y="0" width="56" height="56" rx="14" fill="#FFFFFF" />
      <rect x="12" y="24" width="32" height="20" rx="2" fill="#E1F4F2" />
      <path d="M10 17h36l-2.5 8a3 3 0 0 1-5.6 0 3 3 0 0 1-5.6 0 3 3 0 0 1-5.6 0 3 3 0 0 1-5.6 0 3 3 0 0 1-5.6 0Z" fill="#159D91" />
      <path d="M17.3 17l-1 8M24.6 17l-.4 8M31.4 17l.4 8M38.7 17l1 8" stroke="#FFFFFF" strokeWidth="2" />
      <rect x="24" y="31" width="8" height="13" rx="1.5" fill="#0F7F75" />
      <rect x="15" y="29" width="6" height="5" rx="1" fill="#FFFFFF" />
      <rect x="35" y="29" width="6" height="5" rx="1" fill="#FFFFFF" />
      <path d="M8 44h40" stroke="#0F7F75" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Business Support card at the end of Home: why local businesses matter, and
 * one way in - "Explore Support" opens the in-app contact page. When a support
 * number is configured (config/support.js), Call and WhatsApp sit beside it as
 * quiet secondary links; no number is ever made up.
 */
export function BusinessSupport() {
  const { t } = useTranslation();
  const { phone, whatsapp } = SUPPORT;
  return (
    <section aria-labelledby="home-support-title" className="px-4 pb-2 pt-5">
      <div className="rounded-card bg-sky-100/70 p-4 shadow-card ring-1 ring-inset ring-secondary/15 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-4">
            <Shopfront />
            <div className="min-w-0">
              <h2 id="home-support-title" className="font-display text-[17px] font-bold leading-snug text-heading">
                {t('home.support.title')}
              </h2>
              <p className="mt-0.5 text-[13.5px] leading-snug text-meta">{t('home.support.body')}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-x-1 gap-y-2 sm:shrink-0 sm:justify-end">
            <Link
              to="/suggest"
              className="group inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-control bg-secondary-text px-5 text-[14px] font-semibold text-white transition-colors hover:bg-sky-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary focus-visible:ring-offset-2 sm:flex-none"
            >
              {t('home.support.explore')}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" strokeWidth={2.25} aria-hidden="true" />
            </Link>
            {phone && (
              <a href={telUrl(phone)} className={quiet}>
                <Phone className="h-4 w-4" aria-hidden="true" />
                {t('home.support.call')}
              </a>
            )}
            {whatsapp && (
              <a href={whatsappUrl(whatsapp)} target="_blank" rel="noopener noreferrer" className={quiet}>
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                {t('home.support.whatsapp')}
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
