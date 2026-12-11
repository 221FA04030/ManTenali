import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { cn } from '../../../lib/cn.js';
import { Modal } from '../../../components/ui/Modal.jsx';
import { Button } from '../../../components/ui/Button.jsx';

/** A bordered white panel: the console's one surface. */
export function Panel({ title, action, children, className, bodyClassName, as: Tag = 'section' }) {
  const id = useId();
  return (
    <Tag aria-labelledby={title ? id : undefined} className={cn('min-w-0 rounded-lg border border-[#E4E7F0] bg-white', className)}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-[#EDEFF5] px-4 py-3">
          <h2 id={id} className="text-[14px] font-semibold text-heading">
            {title}
          </h2>
          {action}
        </div>
      )}
      <div className={cn('min-w-0 overflow-x-auto', bodyClassName ?? 'p-4')}>{children}</div>
    </Tag>
  );
}

const ROLE_TONE = {
  super_admin: 'bg-[#172554] text-white',
  admin: 'bg-primary text-white',
  moderator: 'bg-[#ECF0FB] text-secondary-text',
  content_manager: 'bg-[#FFF1E7] text-accent',
  support: 'bg-[#EEF0F6] text-[#4A5165]',
};
/** A role as a compact label; custom roles get a neutral outline. */
export function RoleBadge({ role, name }) {
  const tone = ROLE_TONE[role] ?? (role === 'user' || role === 'owner' ? 'bg-gray-100 text-gray-700' : 'bg-white text-heading ring-1 ring-inset ring-[#D6DAE6]');
  return <span className={cn('inline-flex h-[22px] items-center whitespace-nowrap rounded px-1.5 text-[12px] font-semibold', tone)}>{name ?? role}</span>;
}

export function StatusBadge({ status }) {
  const { t } = useTranslation();
  const blocked = status === 'blocked';
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap text-[12.5px] font-medium', blocked ? 'text-[rgb(var(--mt-error))]' : 'text-[rgb(var(--mt-success))]')}>
      <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', blocked ? 'bg-[rgb(var(--mt-error))]' : 'bg-[rgb(var(--mt-success))]')} />
      {t(`console.status.${blocked ? 'suspended' : 'active'}`)}
    </span>
  );
}

/** First letter of a name (or the photo). */
export function Avatar({ name, src, size = 32 }) {
  const style = { width: size, height: size };
  if (src) return <img src={src} alt="" style={style} className="shrink-0 rounded-full object-cover" />;
  return (
    <span aria-hidden="true" style={style} className="flex shrink-0 items-center justify-center rounded-full bg-primary-light text-[13px] font-semibold text-primary">
      {name?.trim()?.[0]?.toUpperCase() ?? '?'}
    </span>
  );
}

const loc = (lang) => (lang === 'te' ? 'te-IN' : 'en-IN');
export const fmtDate = (d, lang) => (d ? new Intl.DateTimeFormat(loc(lang), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(new Date(d)) : '—');
export const fmtDateTime = (d, lang) =>
  d ? new Intl.DateTimeFormat(loc(lang), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' }).format(new Date(d)) : '—';
export const fmtNumber = (n, lang) => new Intl.NumberFormat(loc(lang)).format(n ?? 0);

/** "3 hours ago" style, from now. */
export function fmtAgo(d, lang) {
  if (!d) return null;
  const diff = (new Date(d).getTime() - Date.now()) / 1000;
  const rtf = new Intl.RelativeTimeFormat(loc(lang), { numeric: 'auto' });
  const steps = [
    [60, 'second'],
    [3600, 'minute', 60],
    [86400, 'hour', 3600],
    [86400 * 30, 'day', 86400],
    [86400 * 365, 'month', 86400 * 30],
  ];
  const abs = Math.abs(diff);
  if (abs < 60) return rtf.format(0, 'minute');
  for (const [limit, unit, div] of steps.slice(1)) if (abs < limit) return rtf.format(Math.round(diff / div), unit);
  return rtf.format(Math.round(diff / (86400 * 365)), 'year');
}

/**
 * Confirmation for sensitive actions: says exactly what will happen, can ask
 * for a reason (kept in the audit log), and shows the server's answer inline,
 * not only as a toast.
 */
export function ConfirmDialog({ open, title, children, confirmLabel, tone = 'primary', reason, onConfirm, onClose, pending, error }) {
  const { t } = useTranslation();
  const [text, setText] = useState('');
  const id = useId();
  return (
    <Modal
      open={open}
      onClose={() => {
        setText('');
        onClose();
      }}
      title={title}
      footer={
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t('common.cancel')}
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} loading={pending} onClick={() => onConfirm(text.trim())}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="text-[14.5px] leading-relaxed text-heading">{children}</div>
      {reason && (
        <div className="mt-4">
          <label htmlFor={id} className="mb-1 block text-[13px] font-semibold text-heading">
            {t('console.reasonLabel')}
          </label>
          <textarea
            id={id}
            rows={2}
            maxLength={200}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="w-full rounded-md border border-line px-3 py-2 text-[14px] focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          />
          <p className="mt-1 text-[12px] text-meta">{t('console.reasonHint')}</p>
        </div>
      )}
      {error && (
        <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-[13.5px] text-red-800 ring-1 ring-inset ring-red-100">
          {error}
        </p>
      )}
    </Modal>
  );
}

/**
 * Daily counts as slim bars with a labelled axis, the total and the busiest
 * day; hover or focus a bar for its exact value. Real data only.
 */
export function TrendChart({ data, label, color = 'rgb(var(--mt-green))', height = 120 }) {
  const { i18n } = useTranslation();
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...data.map((d) => d.count));
  const total = data.reduce((s, d) => s + d.count, 0);
  const day = (iso) => new Intl.DateTimeFormat(loc(i18n.language), { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
  const shown = hover !== null ? data[hover] : null;
  return (
    <figure className="m-0">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <figcaption className="text-[12.5px] text-meta">{label}</figcaption>
        <p className="text-[12.5px] tabular-nums text-meta" aria-live="polite">
          {shown ? (
            <>
              <span className="font-semibold text-heading">{fmtNumber(shown.count, i18n.language)}</span> · {day(shown.day)}
            </>
          ) : (
            <span className="font-semibold text-heading">{fmtNumber(total, i18n.language)}</span>
          )}
        </p>
      </div>
      <div className="relative flex items-end gap-[2px]" style={{ height }} role="img" aria-label={`${label}: ${total}`}>
        <span aria-hidden="true" className="absolute inset-x-0 top-0 border-t border-dashed border-[#E4E7F0]" />
        <span aria-hidden="true" className="absolute left-0 top-0 pl-0.5 pt-0.5 text-[11px] tabular-nums text-meta">{max}</span>
        {data.map((d, i) => (
          <span
            key={d.day}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            className="relative flex h-full flex-1 items-end"
          >
            <span
              className="w-full rounded-t-[2px] transition-opacity"
              style={{ height: `${Math.max(d.count ? 4 : 1.5, (d.count / max) * 100)}%`, background: d.count ? color : '#E4E7F0', opacity: hover === null || hover === i ? 1 : 0.45 }}
            />
          </span>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] text-meta" aria-hidden="true">
        <span>{day(data[0].day)}</span>
        <span>{day(data[data.length - 1].day)}</span>
      </div>
    </figure>
  );
}

/** Table shell: horizontal scroll on small screens, quiet header, row hover. */
export function DataTable({ head, children, caption }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse text-left text-[13.5px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-[#EDEFF5] text-[12px] font-semibold uppercase tracking-[0.05em] text-meta">
            {head.map((h, i) => (
              <th key={i} scope="col" className={cn('whitespace-nowrap px-4 py-2.5 font-semibold', h.className)}>
                {h.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="[&>tr]:border-b [&>tr]:border-[#F0F2F7] [&>tr:last-child]:border-0 [&>tr:hover]:bg-[#FAFBFD]">{children}</tbody>
      </table>
    </div>
  );
}

export const selectCls =
  'h-9 rounded-md border border-line bg-white px-2.5 text-[13.5px] text-heading focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
export const inputCls =
  'h-9 rounded-md border border-line bg-white px-3 text-[13.5px] text-heading placeholder:text-meta focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';
