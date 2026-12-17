import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from '../../../lib/zod.js';
import { Link } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bell, Bookmark, CalendarPlus, ChevronRight, ClipboardList, Info, LogOut, Plus, ShieldCheck, Star, Store } from 'lucide-react';
import { PageHeader } from '../../../components/ui/Header.jsx';
import { Card } from '../../../components/ui/Card.jsx';
import { Input } from '../../../components/ui/Input.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { Badge } from '../../../components/ui/Badge.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { TENALI_AREAS } from '../../../config/areas.js';
import { useAuth } from '../../auth/AuthContext.jsx';
import { authApi } from '../../auth/api.js';
import { useLocationContext } from '../../../app/providers/LocationProvider.jsx';
import { AvatarField } from '../components/AvatarField.jsx';
import { cldUrl } from '../../../lib/cloudinary.js';
import { isStaff } from '../../auth/access.js';
import { useMySubmissions } from '../../marketplace/api.js';
import { useUnreadNotifications } from '../../notifications/api.js';

const schema = z.object({
  name: z.string().trim().min(2, 'auth.v.name').max(80, 'auth.v.name'),
  preferredArea: z.string().max(80),
  language: z.enum(['en', 'te']),
});

export function Avatar({ user, size = 'h-16 w-16 text-xl' }) {
  if (user.avatarUrl) {
    return <img src={cldUrl(user.avatarUrl, { w: 128, h: 128 })} alt="" className={`${size} rounded-full object-cover ring-4 ring-white`} />;
  }
  const initials = user.name
    .split(/\s+/)
    .map((p) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <span className={`${size} flex items-center justify-center rounded-full bg-brand-700 font-bold text-white ring-4 ring-white`}>
      {initials}
    </span>
  );
}

/** One row of a grouped list: icon in a pale green square, title and hint, arrow. */
function MenuRow({ icon: Icon, title, subtitle, to }) {
  return (
    <li>
      <Link to={to} className="flex min-h-[64px] items-center gap-3 px-4 py-2.5 transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
          <Icon className="h-5 w-5" strokeWidth={1.9} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-ui-card text-heading">{title}</span>
          {subtitle && <span className="line-clamp-1 text-[13px] leading-snug text-meta">{subtitle}</span>}
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-meta" aria-hidden="true" />
      </Link>
    </li>
  );
}

/**
 * My Submissions on the profile: the counts come from the server (re-read every time the
 * profile opens), and the card opens the full list.
 */
function MySubmissionsCard() {
  const { t } = useTranslation();
  const q = useMySubmissions('all');
  const s = q.data?.pages[0]?.meta?.summary;
  const stats = [
    ['total', 'text-heading'],
    ['underReview', 'text-amber-700'],
    ['approved', 'text-primary'],
    ['rejected', 'text-red-700'],
  ];
  return (
    <Link
      to="/profile/submissions"
      className="flex flex-col gap-3 rounded-card bg-white p-4 shadow-card ring-1 ring-line transition-colors hover:bg-surface-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
    >
      <span className="flex items-center gap-3">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-light text-primary">
          <ClipboardList className="h-5 w-5" strokeWidth={1.9} />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-ui-card text-heading">{t('submissions.title')}</span>
          <span className="text-[13px] leading-snug text-meta">{t('submissions.subtitle')}</span>
        </span>
        <ChevronRight className="h-5 w-5 shrink-0 text-meta" aria-hidden="true" />
      </span>
      <span className="grid grid-cols-4 gap-2">
        {stats.map(([k, tone]) => (
          <span key={k} className="flex flex-col items-center rounded-xl bg-surface-soft px-1 py-2 text-center">
            <span className={`text-[19px] font-bold leading-none ${tone}`}>{s ? s[k] : '–'}</span>
            <span className="mt-1 text-[11px] font-semibold leading-tight text-meta">{t(`submissions.summary.${k}`)}</span>
          </span>
        ))}
      </span>
      {s?.changesRequested > 0 && (
        <span className="rounded-xl bg-orange-50 px-3 py-2 text-[13px] font-semibold text-orange-900">{t('submissions.needsChanges', { count: s.changesRequested })}</span>
      )}
    </Link>
  );
}

/** A small section heading above a group of cards or rows. */
function GroupTitle({ children }) {
  return <h2 className="px-1 text-[13px] font-semibold text-meta">{children}</h2>;
}

export default function ProfilePage() {
  const { t } = useTranslation();
  const toast = useToast();
  const { user, setSessionUser, logout, logoutEverywhere } = useAuth();
  const { setArea } = useLocationContext();

  const {
    register,
    handleSubmit,
    formState: { errors, isDirty },
    reset,
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: user.name, preferredArea: user.preferredArea ?? '', language: user.language },
  });

  const mutation = useMutation({
    mutationFn: (values) => authApi.updateMe({ ...values, preferredArea: values.preferredArea || null }),
    onSuccess: (updated) => {
      setSessionUser(updated);
      if (updated.preferredArea) setArea(updated.preferredArea);
      reset({ name: updated.name, preferredArea: updated.preferredArea ?? '', language: updated.language });
      toast.success(t('toasts.profileUpdated.title'), { description: t('toasts.profileUpdated.desc') });
    },
    onError: (err) => toast.error(t('toasts.profileFailed'), { description: t(errorMessageKey(err)) }),
  });

  const avatarMutation = useMutation({
    mutationFn: (avatarUrl) => authApi.updateMe({ avatarUrl }),
    onSuccess: (updated) => {
      setSessionUser(updated);
      toast.success(t('toasts.profileUpdated.title'), { description: t('toasts.profileUpdated.desc') });
    },
    onError: (err) => toast.error(t('toasts.profileFailed'), { description: t(errorMessageKey(err)) }),
  });

  const unread = useUnreadNotifications();
  const err = (name) => (errors[name]?.message ? t(errors[name].message) : undefined);

  return (
    <>
      <PageHeader title={t('pages.profile')} back={false} />
      <div className="flex flex-col gap-4 p-4">
        <Card className="flex items-center gap-4">
          <Avatar user={user} />
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-[22px] font-bold leading-tight text-heading">{user.name}</p>
            {user.email && <p className="truncate text-ui-body text-meta">{user.email}</p>}
            {user.role !== 'user' && (
              <Badge tone="solid" className="mt-1">
                {t(`roles.${user.role}`)}
              </Badge>
            )}
          </div>
        </Card>

        <section aria-labelledby="profile-activity" className="flex flex-col gap-2">
          <GroupTitle>
            <span id="profile-activity">{t('profile.activityTitle')}</span>
          </GroupTitle>
          <MySubmissionsCard />
          <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card ring-1 ring-line">
            <MenuRow
              icon={Bell}
              title={t('notifications.title')}
              subtitle={unread.data ? t('notifications.unreadCount', { count: unread.data }) : t('notifications.hint')}
              to="/notifications"
            />
            <MenuRow icon={Bookmark} title={t('profile.saved')} subtitle={t('profile.savedHint')} to="/saved" />
            <MenuRow icon={Star} title={t('profile.myReviews')} subtitle={t('profile.myReviewsHint')} to="/profile/reviews" />
            <MenuRow icon={CalendarPlus} title={t('events.mySubmissions')} subtitle={t('events.mySubmissionsHint')} to="/events/submissions" />
          </ul>
        </section>

        <section aria-labelledby="profile-business" className="flex flex-col gap-2">
          <GroupTitle>
            <span id="profile-business">{t('profile.businessTitle')}</span>
          </GroupTitle>
          <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card ring-1 ring-line">
            <MenuRow icon={Plus} title={t('submit.addYourBusiness')} subtitle={t('submit.addHint')} to="/manage/new" />
            <MenuRow icon={Store} title={t('profile.myBusinesses')} subtitle={t('submit.myBusinessesHint')} to="/manage" />
            {isStaff(user) && <MenuRow icon={ShieldCheck} title={t('menu.admin')} subtitle={t('profile.adminHint')} to="/admin" />}
          </ul>
        </section>

        <section aria-labelledby="profile-settings" className="flex flex-col gap-2">
          <GroupTitle>
            <span id="profile-settings">{t('profile.settingsTitle')}</span>
          </GroupTitle>
          <Card>
            <h3 className="mb-3 text-ui-card text-heading">{t('profile.photo')}</h3>
            <AvatarField value={user.avatarUrl} onChange={(url) => avatarMutation.mutate(url)} busy={avatarMutation.isPending} />
          </Card>
          <Card>
            <h3 className="mb-3 text-ui-card text-heading">{t('profile.details')}</h3>
            <form onSubmit={handleSubmit((v) => mutation.mutate(v))} className="flex flex-col gap-4" noValidate>
              <Input label={t('auth.name')} autoComplete="name" error={err('name')} {...register('name')} />
              <Input as="select" label={t('profile.area')} hint={t('profile.areaHint')} {...register('preferredArea')}>
                <option value="">{t('profile.noArea')}</option>
                {TENALI_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </Input>
              <Input as="select" label={t('menu.language')} {...register('language')}>
                <option value="en">English</option>
                <option value="te">తెలుగు</option>
              </Input>
              <Button type="submit" loading={mutation.isPending} loadingText={t('loading.saving')} disabled={!isDirty}>
                {t('common.save')}
              </Button>
            </form>
          </Card>
        </section>

        <ul className="divide-y divide-line overflow-hidden rounded-card bg-white shadow-card ring-1 ring-line">
          <MenuRow icon={Info} title={t('menu.about')} to="/about" />
        </ul>

        <Button variant="secondary" onClick={logout} fullWidth>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          {t('menu.logout')}
        </Button>
        <div className="flex flex-col items-center gap-1 text-center">
          <Button variant="ghost" onClick={logoutEverywhere}>
            {t('auth.logoutAll')}
          </Button>
          <p className="text-xs text-meta">{t('auth.logoutAllHint')}</p>
        </div>
        <p className="text-center text-xs text-meta">{t('profile.deleteNote')}</p>
      </div>
    </>
  );
}
