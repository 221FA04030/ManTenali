import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext.jsx';

/** Hour of the day in India time, whatever the device's clock zone. */
export function istHour(now = new Date()) {
  return new Date(now.getTime() + 330 * 60_000).getUTCHours();
}

export function greetingKey(hour) {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 17) return 'afternoon';
  return 'evening';
}

/** "Good evening, Anil" and today's date: a plain human hello at the top of Home. */
export function Greeting() {
  const { t, i18n } = useTranslation();
  const { user } = useAuth();
  const now = new Date();
  const first = user?.name?.trim().split(/\s+/)[0];
  const today = new Intl.DateTimeFormat(i18n.language === 'te' ? 'te-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  }).format(now);
  const hello = t(`home.greeting.${greetingKey(istHour(now))}`);
  return (
    <div className="mx-auto w-[calc(100%-2rem)] pt-3">
      <p className="text-[12.5px] font-semibold text-meta">{today}</p>
      <p className="font-display text-[22px] font-bold leading-tight text-heading md:text-[26px]">
        {first ? t('home.greeting.named', { hello, name: first }) : hello}
      </p>
    </div>
  );
}
