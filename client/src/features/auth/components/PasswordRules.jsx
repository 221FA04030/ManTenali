import { useTranslation } from 'react-i18next';
import { Check, Circle } from 'lucide-react';
import { z } from '../../../lib/zod.js';

/** The same rules the server applies to a new password (common passwords are checked there). */
export const passwordChecks = (value = '') => ({
  length: value.length >= 8,
  letter: /\p{L}/u.test(value),
  number: /\p{N}/u.test(value),
});

export const newPasswordField = z
  .string()
  .min(8, 'auth.v.passwordRules')
  .max(72, 'auth.v.passwordLength')
  .refine((v) => passwordChecks(v).letter && passwordChecks(v).number, 'auth.v.passwordRules');

/** Live checklist under a new-password field: each rule turns green as it is met. */
export function PasswordRules({ value }) {
  const { t } = useTranslation();
  const checks = passwordChecks(value);
  return (
    <div className="-mt-2 text-[13px]" aria-live="polite">
      <p className="sr-only">{t('auth.rules.title')}</p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1">
        {Object.entries(checks).map(([rule, met]) => (
          <li key={rule} className={met ? 'flex items-center gap-1 text-green-700' : 'flex items-center gap-1 text-meta'}>
            {met ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Circle className="h-3 w-3" aria-hidden="true" />}
            <span>
              {t(`auth.rules.${rule}`)}
              <span className="sr-only">{met ? ' ✓' : ''}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
