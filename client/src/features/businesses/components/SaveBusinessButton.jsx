import { useTranslation } from 'react-i18next';
import { Heart } from 'lucide-react';
import { useToast } from '../../../components/ui/Toast.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { cn } from '../../../lib/cn.js';
import { useSaved } from '../../favorites/api.js';
import { useRequireLogin } from '../../engagement/ItemActions.jsx';

const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2';

/** Heart on a business card: save / unsave (visitors are sent to log in first). */
export function SaveBusinessButton({ business: b }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { saved, toggle, pending, ready } = useSaved('business', b.id);
  const requireLogin = useRequireLogin();
  const onClick = requireLogin(async () => {
    try {
      await toggle();
      toast.success(t(saved ? 'saved.removed' : 'saved.added'));
    } catch (err) {
      toast.error(t('toasts.saveFailed'), { description: t(errorMessageKey(err)) });
    }
  });
  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick();
      }}
      disabled={pending || !ready}
      aria-pressed={saved}
      aria-label={`${t(saved ? 'svc.unsave' : 'svc.save')} - ${b.name}`}
      className={cn(
        '-mr-1.5 -mt-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-meta transition-colors hover:text-red-600 disabled:opacity-60',
        focusRing,
      )}
    >
      <Heart className={cn('h-5 w-5', saved && 'fill-red-500 text-red-500')} aria-hidden="true" />
    </button>
  );
}
