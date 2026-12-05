/**
 * Mana Tenali design tokens (spec section 11, sampled from the green UI reference).
 * Primary green ~#15803D, pressed ~#166534, mint surfaces ~#ECF8EC.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        brand: {
          // Tuned to the palette in styles/index.css (paddy green #07843E, forest #094A29).
          50: '#F3F8F3',
          100: '#E9F4EB',
          200: '#D2E7D7',
          300: '#A7D0B2',
          400: '#5FAF7A',
          500: '#2A9556',
          600: 'rgb(var(--mt-green-2) / <alpha-value>)',
          700: 'rgb(var(--mt-green) / <alpha-value>)',
          800: '#086C35',
          900: 'rgb(var(--mt-green-dark) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--mt-text) / <alpha-value>)',
          muted: '#4B5B50',
          soft: 'rgb(var(--mt-text-2) / <alpha-value>)',
        },
        // Light theme: green for branding, icons and primary actions; white and pale mint surfaces.
        // Palette (2026-11 redesign): primary #168344, dark #14532D, light #EAF5EC,
        // soft sections #F6FAF7, text #1F2933 / #6B786F, borders #E4EBE6, page white.
        // Values live in styles/index.css (:root, --mt-*), the one place the palette is set.
        primary: {
          DEFAULT: 'rgb(var(--mt-green) / <alpha-value>)',
          2: 'rgb(var(--mt-green-2) / <alpha-value>)',
          dark: 'rgb(var(--mt-green-dark) / <alpha-value>)',
          light: 'rgb(var(--mt-green-light) / <alpha-value>)',
        },
        surface: { soft: 'rgb(var(--mt-bg) / <alpha-value>)', card: 'rgb(var(--mt-card) / <alpha-value>)' },
        line: 'rgb(var(--mt-border) / <alpha-value>)', // subtle borders and dividers
        accent: 'rgb(var(--mt-accent) / <alpha-value>)', // terracotta: offer prices, live marks
        leaf: '#7BC043',
        offer: { DEFAULT: '#E8590C', text: '#C2410C' }, // text: AA contrast (4.5:1) for small text on white
        news: '#1565C0',
        heading: 'rgb(var(--mt-text) / <alpha-value>)',
        label: 'rgb(var(--mt-text) / <alpha-value>)',
        meta: 'rgb(var(--mt-text-2) / <alpha-value>)',
        status: {
          traffic: '#EA580C',
          trafficBg: '#FFEDD5',
          weather: '#2563EB',
          weatherBg: '#DBEAFE',
          event: '#E11D48',
          eventBg: '#FFE4E6',
        },
      },
      fontFamily: {
        // Figtree for the interface; Telugu falls back to Noto Sans Telugu.
        sans: ['Figtree', '"Noto Sans Telugu"', 'system-ui', 'sans-serif'],
        // Headlines and editorial text (News, page titles, Home sections).
        display: ['Newsreader', '"Noto Serif Telugu"', 'Georgia', 'serif'],
      },
      borderRadius: {
        card: 'var(--mt-radius-card)',
        tile: 'var(--mt-radius-tile)',
        hero: 'var(--mt-radius-hero)',
        input: 'var(--mt-radius-input)',
      },
      // Type scale (ui-*): page heading, section heading, card heading, body, secondary.
      fontSize: {
        'ui-page': ['1.375rem', { lineHeight: '1.75rem', fontWeight: '700' }],
        'ui-section': ['1.1875rem', { lineHeight: '1.5rem', fontWeight: '600' }],
        'ui-card': ['0.9375rem', { lineHeight: '1.3rem', fontWeight: '600' }],
        'ui-body': ['0.875rem', { lineHeight: '1.3rem' }],
        'ui-small': ['0.75rem', { lineHeight: '1rem' }],
      },
      boxShadow: {
        card: 'var(--mt-shadow-card)',
        float: 'var(--mt-shadow-float)',
        soft: '0 2px 10px rgba(0, 0, 0, 0.08)',
        bar: '0 -4px 16px rgba(0, 0, 0, 0.08)',
        post: '0 6px 16px rgba(30, 123, 58, 0.4)',
        lift: '0 8px 24px rgba(21, 128, 61, 0.18)',
        nav: '0 -4px 20px rgba(15, 31, 20, 0.08)',
      },
      backgroundImage: {
        'mint-page': 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 100%)', // the page is plain white
        'header-green':
          'linear-gradient(180deg, #15803D 0%, #1E8E3E 45%, #4DB463 78%, #CDEFD2 100%)',
        'banner-green': 'linear-gradient(100deg, #166534 0%, #15803D 45%, #2FA24A 100%)',
        'appbar-green': 'linear-gradient(180deg, #1E7B3A 0%, #23924A 100%)',
        'photo-placeholder': 'linear-gradient(135deg, #CFEBD6 0%, #E6F4EA 55%, #F3FAF5 100%)',
        'explore-mint': 'linear-gradient(180deg, #DDF3DF 0%, #ECF8EC 40%, #E3F5E5 100%)',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      // app: the phone column; shell: the frame on tablets and laptops; readable: detail pages and forms.
      maxWidth: { app: '40rem', shell: '72rem', readable: '44rem' },
    },
  },
  plugins: [],
};
