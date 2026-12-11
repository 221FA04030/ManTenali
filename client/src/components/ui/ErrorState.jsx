import { useContext } from 'react';
import { CircleAlert, RotateCw, WifiOff } from 'lucide-react';
import { QueryClientContext } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button } from './Button.jsx';
import { errorMessageKey } from '../../lib/apiClient.js';
import { cn } from '../../lib/cn.js';

/**
 * Error state with retry, matching the card style. When the request failed
 * because the device is offline, it says so plainly (with a Wi-Fi icon) instead
 * of a generic error; Retry works once the connection is back.
 */
export function ErrorState({ error, onRetry, title, className }) {
  const { t } = useTranslation();
  const offline = error?.code === 'NETWORK_ERROR' && typeof navigator !== 'undefined' && navigator.onLine === false;
  const message = offline ? t('offline.errorBody') : error ? t(errorMessageKey(error)) : t('states.errorBody');
  const Icon = offline ? WifiOff : CircleAlert;
  // Retry also reloads every other section of the screen that failed (one tap brings the whole
  // screen back, not one box at a time). The context read does not require a query provider.
  const queryClient = useContext(QueryClientContext);
  const retry = () => {
    onRetry();
    queryClient?.refetchQueries({ type: 'active', predicate: (q) => q.state.status === 'error' });
  };
  return (
    <div
      role="alert"
      className={cn('flex flex-col items-center gap-3 rounded-card bg-white px-6 py-10 text-center shadow-card', className)}
    >
      <span className={cn('flex h-14 w-14 items-center justify-center rounded-2xl', offline ? 'bg-gray-100 text-ink-muted' : 'bg-red-50 text-red-600')}>
        <Icon className="h-7 w-7" aria-hidden="true" />
      </span>
      <h2 className="text-base font-bold text-ink">{offline ? t('offline.errorTitle') : (title ?? t('states.errorTitle'))}</h2>
      <p className="max-w-xs text-sm text-ink-muted">{message}</p>
      {onRetry && (
        <Button variant="secondary" onClick={retry}>
          <RotateCw className="h-4 w-4" aria-hidden="true" />
          {t('common.retry')}
        </Button>
      )}
    </div>
  );
}
