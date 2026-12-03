import { useTranslation } from 'react-i18next';
import { Input } from '../../../components/ui/Input.jsx';
import { fieldApplies, isRequired } from '../marketUtils.js';

const select =
  'min-h-tap w-full rounded-xl border bg-white px-3 text-[15px] text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-brand-200';

/**
 * The details a category asks for (from GET /marketplace/categories), with the
 * same rules as the server: which fields apply to this subcategory and listing
 * type, which are required, and their limits.
 */
export function CategorySpecificFields({ category, subcategory, listingType, value = {}, onChange, errors = {} }) {
  const { t } = useTranslation();
  const fields = category.attributes.filter((f) => fieldApplies(f, subcategory, listingType));
  if (!fields.length) return null;
  const set = (key, v) => onChange({ ...value, [key]: v });

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const required = isRequired(category, f.key, subcategory);
        const label = `${t(`market.fields.${f.key}`)}${required ? ' *' : ''}`;
        const error = errors[`attributes.${f.key}`];
        if (f.type === 'enum') {
          return (
            <label key={f.key} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              {label}
              <select
                className={`${select} ${error ? 'border-red-500' : 'border-brand-200'}`}
                value={value[f.key] ?? ''}
                onChange={(e) => set(f.key, e.target.value || null)}
                aria-invalid={error ? true : undefined}
              >
                <option value="">{t('market.form.choose')}</option>
                {f.options.map((o) => (
                  <option key={o} value={o}>
                    {t(`market.options.${f.key}.${o}`)}
                  </option>
                ))}
              </select>
              {error && <span className="text-sm font-normal text-red-700">{error}</span>}
            </label>
          );
        }
        const numeric = f.type === 'int' || f.type === 'number';
        return (
          <Input
            key={f.key}
            label={label}
            type={numeric ? 'number' : 'text'}
            inputMode={numeric ? (f.type === 'int' ? 'numeric' : 'decimal') : undefined}
            min={numeric ? f.min : undefined}
            max={numeric ? f.max : undefined}
            step={f.type === 'number' ? 'any' : undefined}
            maxLength={f.type === 'text' ? f.max : undefined}
            hint={f.key === 'ageMonths' ? t('market.fieldHints.ageMonths') : f.unit ? t(`market.fieldHints.${f.unit}`) : undefined}
            value={value[f.key] ?? ''}
            onChange={(e) => set(f.key, numeric ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value)}
            error={error}
            as={f.key === 'health' || f.key === 'vaccination' ? 'textarea' : 'input'}
          />
        );
      })}
    </div>
  );
}
