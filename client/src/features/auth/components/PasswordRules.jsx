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

// Easy-to-guess shapes: a run like 1234 or abcd, one character repeated, keyboard rows, "password".
const WEAK_PATTERN = /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|asdf|zxcv|pass|word|(.)\2{3,})/i;

/**
 * 0 (empty) to 4. Only a hint to help people choose: the server's rules decide what is accepted.
 * weak: misses a rule, or is built on an easy pattern; fair: meets the rules; good: 12+ characters
 * or mixed case or a symbol; strong: both, or 16+ characters.
 */
export function passwordStrength(value = '') {
  if (!value) return 0;
  const { length, letter, number } = passwordChecks(value);
  if (!length || !letter || !number || WEAK_PATTERN.test(value)) return 1;
  const long = value.length >= 12;
  const varied = (/\p{Lu}/u.test(value) && /\p{Ll}/u.test(value)) || /[^\p{L}\p{N}]/u.test(value);
  if (value.length >= 16 || (long && varied)) return 4;
  return long || varied ? 3 : 2;
}

const LEVELS = [null, 'weak', 'fair', 'good', 'strong'];
const BAR = { weak: 'bg-red-500', fair: 'bg-amber-500', good: 'bg-lime-600', strong: 'bg-green-600' };
const TEXT = { weak: 'text-red-700', fair: 'text-amber-700', good: 'text-lime-700', strong: 'text-green-700' };

/** Four-segment strength meter, shown once something is typed. */
export function PasswordStrength({ value }) {
  const { t } = useTranslation();
  const score = passwordStrength(value);
  const level = LEVELS[score];
  if (!level) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center gap-3">
        <div
          role="meter"
          aria-label={t('auth.strength.label')}
          aria-valuemin={1}
          aria-valuemax={4}
          aria-valuenow={score}
          aria-valuetext={t(`auth.strength.${level}`)}
          className="grid flex-1 grid-cols-4 gap-1"
        >
          {[1, 2, 3, 4].map((i) => (
            <span key={i} className={`h-1.5 rounded-full transition-colors duration-300 ${i <= score ? BAR[level] : 'bg-gray-200'}`} />
          ))}
        </div>
        <span className={`min-w-[4.5rem] text-right text-[13px] font-semibold ${TEXT[level]}`} aria-live="polite">
          {t(`auth.strength.${level}`)}
        </span>
      </div>
      {score <= 2 && <p className="text-[12.5px] leading-snug text-meta">{t('auth.strength.tip')}</p>}
    </div>
  );
}

/** Under a new-password field: the strength meter, then a checklist whose rules turn green as they are met. */
export function PasswordRules({ value }) {
  const { t } = useTranslation();
  const checks = passwordChecks(value);
  return (
    <div className="-mt-2 flex flex-col gap-2.5 text-[13px]">
      <PasswordStrength value={value} />
      <div aria-live="polite">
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
    </div>
  );
}
