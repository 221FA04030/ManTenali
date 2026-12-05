import { ViewAllLink } from './Section.jsx';

/** Section title with an optional "View All ›" link (same look as Section). */
export function SectionHeader({ id, icon: Icon, title, to, actionLabel }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <h2 id={id} className="flex items-center gap-2 font-display text-[21px] font-semibold leading-tight tracking-[-0.01em] text-heading">
        {Icon && <Icon className="h-5 w-5 text-primary" aria-hidden="true" strokeWidth={2.25} />}
        {title}
      </h2>
      {to && <ViewAllLink to={to} label={actionLabel} />}
    </div>
  );
}
