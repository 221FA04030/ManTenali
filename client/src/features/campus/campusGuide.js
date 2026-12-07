/**
 * Campus guide sources and contacts. The wording is in the locales (campus.*); every fact
 * there comes from the page linked here, read on 8 December 2026 (DOCS/MANAVIGNAN_WEB_RESEARCH.md).
 * When the official site changes, update the text and the date in campus.disclaimer together.
 */
export const OFFICIAL_SITE = 'https://vignan.ac.in/';

const ULIFE = 'https://vignan.ac.in/u-life.php';

export const CAMPUS_SECTIONS = Object.freeze([
  { key: 'hostels', source: OFFICIAL_SITE },
  { key: 'transport', source: ULIFE },
  { key: 'library', source: ULIFE },
  { key: 'health', source: OFFICIAL_SITE },
  { key: 'sports', source: ULIFE },
  { key: 'studentLife', source: ULIFE },
  { key: 'fests', source: ULIFE },
  { key: 'facilities', source: ULIFE },
  { key: 'support', source: 'https://vignan.ac.in/grievance.php' },
  { key: 'schools', source: 'https://vignan.ac.in/department.php' },
]);

/** Published numbers only: the university office (directory.php), its anti-ragging cell, and national helplines. */
export const CAMPUS_CONTACTS = Object.freeze([
  { key: 'office', value: '0863 234 4700', href: 'tel:+918632344700' },
  { key: 'antiRagging', value: 'arc@vignan.ac.in', href: 'mailto:arc@vignan.ac.in' },
  { key: 'antiRaggingNational', value: '1800 180 5522', href: 'tel:18001805522' },
  { key: 'emergency', value: '112', href: 'tel:112' },
]);
