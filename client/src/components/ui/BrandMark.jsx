/**
 * The ManaVignan app mark: an "MV" monogram drawn in the current text colour (the same
 * strokes as public/favicon.svg). It is the app's own mark, not a Vignan institutional logo.
 */
export function BrandMark({ className, strokeWidth = 5 }) {
  return (
    <svg viewBox="10 16 44 32" className={className} fill="none" aria-hidden="true" focusable="false">
      <path d="M14 22l9 22 9-22M34 44V22l8 12 8-12v22" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
