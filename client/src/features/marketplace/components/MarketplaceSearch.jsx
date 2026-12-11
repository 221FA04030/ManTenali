import { useId, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Search, Tag, X } from 'lucide-react';
import { useDebounced } from '../../search/api.js';
import { useMarketSuggest } from '../api.js';
import { nameOf } from '../marketUtils.js';
import { cn } from '../../../lib/cn.js';

/**
 * Marketplace search box: suggestions while typing (debounced; live ad titles
 * and matching categories), Enter shows the results on the OLX screen (a subcategory opens it filtered).
 */
export function MarketplaceSearch({ defaultValue = '', onSearch, className }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const listId = useId();
  const [text, setText] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const q = useDebounced(text.trim(), 250);
  const suggest = useMarketSuggest(q);
  const titles = suggest.data?.titles ?? [];
  const subs = suggest.data?.subcategories ?? [];
  const show = open && q.length >= 2 && (titles.length > 0 || subs.length > 0);

  const submit = (value) => {
    const v = value.trim();
    setOpen(false);
    if (onSearch) onSearch(v);
    else navigate(v ? `/marketplace?q=${encodeURIComponent(v)}` : '/marketplace');
  };

  return (
    <form
      role="search"
      className={cn('relative', className)}
      onSubmit={(e) => {
        e.preventDefault();
        submit(text);
      }}
    >
      <label htmlFor={`${listId}-input`} className="sr-only">
        {t('market.searchLabel')}
      </label>
      <div className="flex min-h-[48px] items-center gap-2 rounded-2xl bg-white px-3.5 shadow-soft ring-1 ring-line focus-within:ring-2 focus-within:ring-primary">
        <Search className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
        <input
          id={`${listId}-input`}
          type="search"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          placeholder={t('market.searchPlaceholder')}
          autoComplete="off"
          aria-autocomplete="list"
          aria-controls={show ? `${listId}-list` : undefined}
          aria-expanded={show}
          className="min-w-0 flex-1 bg-transparent py-2 text-[15px] text-heading placeholder:text-meta focus:outline-none"
        />
        {text && (
          <button type="button" onClick={() => setText('')} className="flex h-9 w-9 items-center justify-center rounded-full text-meta hover:bg-gray-100" aria-label={t('market.clearSearch')}>
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        )}
      </div>
      {show && (
        <ul id={`${listId}-list`} className="absolute inset-x-0 top-full z-30 mt-1 overflow-hidden rounded-2xl bg-white py-1 shadow-card ring-1 ring-line">
          {subs.map((s) => (
            <li key={`${s.category}-${s.subcategory}`}>
              <Link
                to={`/marketplace?category=${s.category}&subcategory=${s.subcategory}`}
                replace
                className="flex min-h-tap items-center gap-2 px-4 text-sm font-semibold text-primary-dark hover:bg-primary-light/60"
              >
                <Tag className="h-4 w-4" aria-hidden="true" />
                {nameOf(s, i18n.language)}
              </Link>
            </li>
          ))}
          {titles.map((title) => (
            <li key={title}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => submit(title)} className="flex min-h-tap w-full items-center gap-2 px-4 text-left text-sm text-heading hover:bg-primary-light/60">
                <Search className="h-4 w-4 text-meta" aria-hidden="true" />
                <span className="truncate">{title}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
