/**
 * Mana Tenali design tokens: indigo and fresh teal on cool ivory, a warm orange used
 * sparingly (values in styles/index.css), Plus Jakarta Sans + Inter.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tailwind's own scales, retuned so semantic colours (warnings, errors, info, neutrals)
        // sit in the plum-and-ivory palette instead of stock bright hues.
        gray: { 50: '#F9FAFC', 100: '#F1F3F8', 200: '#E7EAF1', 300: '#D3D8E3', 400: '#A3AABB', 500: '#7C8497', 600: '#5F677B', 700: '#4A5165', 800: '#33394D', 900: '#20263A' },
        slate: { 100: '#EEF0F6', 800: '#33394D' },
        amber: { 50: '#FFF8EB', 100: '#FDEFD2', 200: '#F9DDA6', 300: '#F4C671', 400: '#F2B248', 500: '#D9952B', 600: '#B4761D', 700: '#8F5B18', 800: '#734917', 900: '#5E3C16', 950: '#331F0A' },
        red: { 50: '#FDF2F3', 100: '#FBE2E4', 200: '#F5C3C7', 300: '#EC9AA0', 400: '#E26F77', 500: '#D94D57', 600: '#C23B45', 700: '#A2303A', 800: '#842A32', 900: '#6C252B' },
        blue: { 50: '#F1F4FD', 100: '#E3E9FA', 200: '#C8D2F4', 300: '#A2B2EA', 400: '#7487D6', 500: '#4055B5', 600: '#3548A0', 700: '#2F3F8E', 800: '#293B8C', 900: '#1F2C66' },
        sky: { 100: '#E1F4F2', 800: '#0E6B63' },
        orange: { 50: '#FFF4ED', 100: '#FFE6D6', 700: '#B5561C', 800: '#954616' },
        brand: {
          // Plum scale around the palette in styles/index.css (primary #393047, midnight #282332).
          50: '#F4F6FD',
          100: '#ECEFFB',
          200: '#D6DCF5',
          300: '#B1BCEA',
          400: '#7D8DD6',
          500: '#5A6DC6',
          600: 'rgb(var(--mt-green-2) / <alpha-value>)',
          700: 'rgb(var(--mt-green) / <alpha-value>)',
          800: '#2F4196',
          900: 'rgb(var(--mt-green-dark) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--mt-text) / <alpha-value>)',
          muted: '#4A5165',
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
        accent: 'rgb(var(--mt-accent) / <alpha-value>)', // copper (text-safe): offer prices, live marks
        copper: 'rgb(var(--mt-copper) / <alpha-value>)', // copper fill: dots, rules, big figures
        gold: 'rgb(var(--mt-gold) / <alpha-value>)', // champagne: featured
        secondary: { DEFAULT: 'rgb(var(--mt-secondary) / <alpha-value>)', text: 'rgb(var(--mt-secondary-text) / <alpha-value>)' },
        success: 'rgb(var(--mt-success) / <alpha-value>)',
        danger: 'rgb(var(--mt-error) / <alpha-value>)',
        leaf: '#159D91',
        offer: { DEFAULT: 'rgb(var(--mt-copper) / <alpha-value>)', text: 'rgb(var(--mt-accent) / <alpha-value>)' },
        news: '#4055B5',
        heading: 'rgb(var(--mt-text) / <alpha-value>)',
        label: 'rgb(var(--mt-text) / <alpha-value>)',
        meta: 'rgb(var(--mt-text-2) / <alpha-value>)',
        status: {
          traffic: '#B5561C',
          trafficBg: '#FFEDE1',
          weather: '#4055B5',
          weatherBg: '#E3E9FA',
          event: '#C23B45',
          eventBg: '#FBE2E4',
        },
      },
      fontFamily: {
        // Inter for reading and controls; Telugu falls back to Noto Sans Telugu.
        sans: ['"Inter Variable"', 'Inter', '"Noto Sans Telugu"', 'system-ui', 'sans-serif'],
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
        post: '0 6px 16px rgba(41, 59, 140, 0.32)',
        lift: '0 8px 24px rgba(41, 59, 140, 0.12)',
        nav: '0 -4px 20px rgba(32, 38, 58, 0.08)',
      },
      backgroundImage: {
        'mint-page': 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 100%)',
        'header-green': 'linear-gradient(180deg, #4055B5 0%, #293B8C 100%)',
        'banner-green': 'linear-gradient(100deg, #293B8C 0%, #4055B5 100%)',
        'appbar-green': 'linear-gradient(180deg, #4055B5 0%, #4055B5 100%)',
        'photo-placeholder': 'linear-gradient(135deg, #ECEFFB 0%, #F7F8FC 100%)',
        'explore-mint': 'linear-gradient(180deg, #F7F8FC 0%, #F7F8FC 100%)',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      // app: the phone column; shell: the frame on tablets and laptops; readable: detail pages and forms.
      maxWidth: { app: '40rem', shell: '72rem', readable: '44rem' },
    },
  },
  plugins: [],
};
