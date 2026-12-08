import { useTranslation } from 'react-i18next';
import { Input } from '../../../components/ui/Input.jsx';
import { fieldApplies, isRequired } from '../marketUtils.js';

const select =
  'min-h-tap w-full rounded-xl border bg-white px-3 text-[15px] text-ink focus:border-brand-700 focus:outline-none focus:ring-2 focus:ring-line';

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
        if (f.type === 'multi') {
          const chosen = Array.isArray(value[f.key]) ? value[f.key] : [];
          const toggle = (o) => set(f.key, chosen.includes(o) ? chosen.filter((x) => x !== o) : [...chosen, o]);
          return (
            <fieldset key={f.key} className="flex flex-col gap-1.5 sm:col-span-2">
              <legend className="mb-1.5 text-sm font-semibold text-ink">{label}</legend>
              <div className="flex flex-wrap gap-2">
                {f.options.map((o) => (
                  <label
                    key={o}
                    className={`inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full px-3 text-[13px] font-semibold ring-1 ring-inset transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${chosen.includes(o) ? 'bg-primary text-white ring-primary' : 'bg-white text-heading ring-line hover:ring-primary/50'}`}
                  >
                    <input type="checkbox" className="sr-only" checked={chosen.includes(o)} onChange={() => toggle(o)} />
                    {t(`market.options.${f.key}.${o}`)}
                  </label>
                ))}
              </div>
              {error && <span className="text-sm font-normal text-red-700">{error}</span>}
            </fieldset>
          );
        }
        if (f.type === 'enum') {
          return (
            <label key={f.key} className="flex flex-col gap-1.5 text-sm font-semibold text-ink">
              {label}
              <select
                className={`${select} ${error ? 'border-red-500' : 'border-line'}`}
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
