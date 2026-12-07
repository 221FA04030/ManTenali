/**
 * ManaVignan design tokens: deep navy and royal blue on a light blue-grey page, soft violet as the one accent
 * (values in styles/index.css), Plus Jakarta Sans throughout.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tailwind's own scales, retuned so semantic colours (warnings, errors, info, neutrals)
        // sit in the plum-and-ivory palette instead of stock bright hues.
        gray: { 50: '#F8FAFC', 100: '#F1F5F9', 200: '#E2E8F0', 300: '#CBD5E1', 400: '#94A3B8', 500: '#64748B', 600: '#526073', 700: '#334155', 800: '#1E293B', 900: '#172033' },
        slate: { 100: '#F1F5F9', 800: '#1E293B' },
        amber: { 50: '#FFF8EB', 100: '#FDEFD2', 200: '#F9DDA6', 300: '#F4C671', 400: '#F2B248', 500: '#D9952B', 600: '#B4761D', 700: '#8F5B18', 800: '#734917', 900: '#5E3C16', 950: '#331F0A' },
        red: { 50: '#FDF2F3', 100: '#FBE2E4', 200: '#F5C3C7', 300: '#EC9AA0', 400: '#E26F77', 500: '#D94D57', 600: '#C23B45', 700: '#A2303A', 800: '#842A32', 900: '#6C252B' },
        blue: { 50: '#F4F6FD', 100: '#ECF0FB', 200: '#CDD8F2', 300: '#A7B9E6', 400: '#6F8DD2', 500: '#3156A3', 600: '#284A8F', 700: '#213E7A', 800: '#1C3366', 900: '#172554' },
        sky: { 100: '#ECF0FB', 800: '#1C3366' },
        orange: { 50: '#F5F3FE', 100: '#ECE8FC', 700: '#5B4BC4', 800: '#4A3BA6' },
        brand: {
          // Blue scale around the palette in styles/index.css (600, 700, 900 read the variables there).
          50: '#F4F6FD',
          100: '#ECF0FB',
          200: '#CDD8F2',
          300: '#A7B9E6',
          400: '#6F8DD2',
          500: '#4F6FBF',
          600: 'rgb(var(--mt-green-2) / <alpha-value>)',
          700: 'rgb(var(--mt-green) / <alpha-value>)',
          800: '#1C3366',
          900: 'rgb(var(--mt-green-dark) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--mt-text) / <alpha-value>)',
          muted: '#334155',
          soft: 'rgb(var(--mt-text-2) / <alpha-value>)',
        },
        // Royal blue for branding, icons and primary actions on near-white surfaces.
        // Values live in styles/index.css (:root, --mt-*), the one place the palette is set.
        primary: {
          DEFAULT: 'rgb(var(--mt-green) / <alpha-value>)',
          2: 'rgb(var(--mt-green-2) / <alpha-value>)',
          dark: 'rgb(var(--mt-green-dark) / <alpha-value>)',
          light: 'rgb(var(--mt-green-light) / <alpha-value>)',
        },
        surface: { soft: 'rgb(var(--mt-bg) / <alpha-value>)', card: 'rgb(var(--mt-card) / <alpha-value>)' },
        line: 'rgb(var(--mt-border) / <alpha-value>)', // subtle borders and dividers
        accent: 'rgb(var(--mt-accent) / <alpha-value>)', // copper (text-safe): offer prices, live marks
        copper: 'rgb(var(--mt-copper) / <alpha-value>)', // copper fill: dots, rules, big figures
        gold: 'rgb(var(--mt-gold) / <alpha-value>)', // champagne: featured
        secondary: { DEFAULT: 'rgb(var(--mt-secondary) / <alpha-value>)', text: 'rgb(var(--mt-secondary-text) / <alpha-value>)' },
        success: 'rgb(var(--mt-success) / <alpha-value>)',
        danger: 'rgb(var(--mt-error) / <alpha-value>)',
        leaf: '#4F6FBF',
        offer: { DEFAULT: 'rgb(var(--mt-copper) / <alpha-value>)', text: 'rgb(var(--mt-accent) / <alpha-value>)' },
        news: '#3156A3',
        heading: 'rgb(var(--mt-text) / <alpha-value>)',
        label: 'rgb(var(--mt-text) / <alpha-value>)',
        meta: 'rgb(var(--mt-text-2) / <alpha-value>)',
        status: {
          traffic: '#5B4BC4',
          trafficBg: '#F5F3FE',
          weather: '#3156A3',
          weatherBg: '#ECF0FB',
          event: '#C23B45',
          eventBg: '#FBE2E4',
        },
      },
      fontFamily: {
        // One family: Plus Jakarta Sans for everything; Telugu falls back to Noto Sans Telugu.
        sans: ['"Plus Jakarta Sans Variable"', '"Noto Sans Telugu"', 'system-ui', 'sans-serif'],
        // Plus Jakarta Sans for headings, titles, prices and figures.
        display: ['"Plus Jakarta Sans Variable"', '"Plus Jakarta Sans"', '"Noto Sans Telugu"', 'system-ui', 'sans-serif'],
      },
      borderRadius: {
        card: 'var(--mt-radius-card)',
        tile: 'var(--mt-radius-tile)',
        hero: 'var(--mt-radius-hero)',
        input: 'var(--mt-radius-input)',
        control: 'var(--mt-radius-control)',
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
        post: '0 6px 16px rgba(23, 37, 84, 0.30)',
        lift: '0 8px 24px rgba(23, 37, 84, 0.12)',
        nav: '0 -4px 20px rgba(23, 32, 51, 0.08)',
      },
      backgroundImage: {
        'mint-page': 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 100%)',
        'header-green': 'linear-gradient(180deg, #213E7A 0%, #172554 100%)',
        'banner-green': 'linear-gradient(100deg, #172554 0%, #3156A3 100%)',
        'appbar-green': 'linear-gradient(180deg, #172554 0%, #172554 100%)',
        'photo-placeholder': 'linear-gradient(135deg, #ECF0FB 0%, #F5F3FE 100%)',
        'explore-mint': 'linear-gradient(180deg, #F5F7FC 0%, #F5F7FC 100%)',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      // app: the phone column; shell: the frame on tablets and laptops; readable: detail pages and forms.
      maxWidth: { app: '40rem', shell: '72rem', readable: '44rem' },
    },
  },
  plugins: [],
};
