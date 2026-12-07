import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { CalendarDays, Megaphone } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext.jsx';
import { photo } from '../../../lib/photos.js';
import { greetingKey, istHour } from './Greeting.jsx';

/**
 * Home's hero: the campus banner (a genuine, licence-checked Vignan photograph, credited on
 * the banner, otherwise the abstract campus art), the time-of-day greeting, a welcome line,
 * the newest live announcement when there is one (real data only), and one call to action.
 */
export function CampusHero({ announcement }) {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const now = new Date();
  const first = user?.name?.trim().split(/\s+/)[0];
  const hello = t(`home.greeting.${greetingKey(istHour(now))}`);
  const today = new Intl.DateTimeFormat(i18n.language === 'te' ? 'te-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  const bg = photo('campus-main');

  return (
    <section aria-labelledby="home-hero-title" className="mx-auto mt-3 w-[calc(100%-2rem)]">
      <div className="relative isolate overflow-hidden rounded-hero bg-primary-dark text-white shadow-float">
        {bg && (
          <img
            src={bg.src}
            srcSet={bg.srcSet}
            sizes="(min-width: 58rem) 54rem, calc(100vw - 2rem)"
            alt=""
            {...{ fetchpriority: 'high' }}
            decoding="async"
            className="absolute inset-0 -z-10 h-full w-full object-cover object-right"
          />
        )}
        {/* Darkens the left, where the text sits, so it stays readable over any photograph. */}
        <div aria-hidden="true" className="absolute inset-0 -z-10 bg-gradient-to-r from-[#172554]/95 via-[#172554]/70 to-[#172554]/10" />
        <div className="flex min-h-[13.5rem] flex-col justify-between gap-5 p-5 md:min-h-[17rem] md:p-8">
          <div className="max-w-[26rem]">
            <p className="text-[13px] font-medium text-white/75">{today}</p>
            <h2 id="home-hero-title" className="mt-1 font-display text-[26px] font-bold leading-tight md:text-[34px]">
              {first ? t('home.greeting.named', { hello, name: first }) : hello}
            </h2>
            <p className="mt-1.5 text-[14.5px] leading-snug text-white/85 md:text-[16px]">{t('home.hero.welcome')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {announcement ? (
              <Link
                to={`/news/${announcement.slug}`}
                className="inline-flex min-h-[44px] max-w-full items-center gap-2 rounded-control bg-white/12 px-3.5 text-[14px] font-semibold text-white ring-1 ring-white/25 backdrop-blur-sm transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
              >
                <Megaphone className="h-4 w-4 shrink-0 text-[#C9C0F7]" aria-hidden="true" />
                <span className="truncate">{announcement.title}</span>
              </Link>
            ) : (
              <Link
                to="/events"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-control bg-white px-4 text-[14px] font-semibold text-primary-dark transition-colors hover:bg-primary-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-primary-dark"
              >
                <CalendarDays className="h-4 w-4" aria-hidden="true" />
                {t('home.hero.cta')}
              </Link>
            )}
          </div>
        </div>
        {bg && !bg.isArt && bg.credit && (
          <a
            href={bg.credit.source}
            target="_blank"
            rel="noreferrer"
            className="absolute bottom-1.5 right-2.5 text-[10.5px] text-white/70 underline-offset-2 hover:underline"
          >
            {t('home.photoBy', { name: `${bg.credit.author}, ${bg.credit.licence}` })}
          </a>
        )}
      </div>
    </section>
  );
}
