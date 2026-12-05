/**
 * Mana Tenali design tokens: midnight plum and warm ivory, copper and champagne
 * accents (values in styles/index.css), Plus Jakarta Sans + Inter.
 * @type {import('tailwindcss').Config}
 */
export default {
  content: ['./index.html', './src/**/*.{js,jsx}'],
  theme: {
    extend: {
      colors: {
        // Tailwind's own scales, retuned so semantic colours (warnings, errors, info, neutrals)
        // sit in the plum-and-ivory palette instead of stock bright hues.
        gray: { 50: '#FAF8F6', 100: '#F1EDE9', 200: '#E6E1DB', 300: '#D3CCC5', 400: '#A8A1A8', 500: '#7F7884', 600: '#625C68', 700: '#4E4857', 800: '#36313D', 900: '#24212A' },
        slate: { 100: '#EEEBF0', 800: '#36313D' },
        amber: { 50: '#FBF6EC', 100: '#F5EAD3', 200: '#EAD7B0', 300: '#DCC08A', 400: '#C6A66B', 500: '#B08D4E', 600: '#8F703A', 700: '#745A2E', 800: '#5E4925', 900: '#4A3A1E', 950: '#2E2412' },
        red: { 50: '#FBF1F0', 100: '#F5DFDF', 200: '#EBC3C3', 300: '#DC9E9F', 400: '#CB7577', 500: '#B74E50', 600: '#A54446', 700: '#8C393B', 800: '#733033', 900: '#5C282A' },
        blue: { 50: '#F1F2F7', 100: '#E3E5EF', 200: '#C9CDE0', 300: '#A4AAC8', 400: '#7B83AC', 500: '#5C6593', 600: '#4A5279', 700: '#3D4463', 800: '#333950', 900: '#282C3E' },
        sky: { 100: '#E6ECF0', 800: '#3B5262' },
        orange: { 50: '#FBF1EC', 100: '#F7E1D7', 700: '#9E4C35', 800: '#833F2C' },
        brand: {
          // Plum scale around the palette in styles/index.css (primary #393047, midnight #282332).
          50: '#F7F5F9',
          100: '#EFEBF3',
          200: '#DDD6E5',
          300: '#BFB4CC',
          400: '#9184A4',
          500: '#766B88',
          600: 'rgb(var(--mt-green-2) / <alpha-value>)',
          700: 'rgb(var(--mt-green) / <alpha-value>)',
          800: '#30283C',
          900: 'rgb(var(--mt-green-dark) / <alpha-value>)',
        },
        ink: {
          DEFAULT: 'rgb(var(--mt-text) / <alpha-value>)',
          muted: '#4E4857',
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
        secondary: 'rgb(var(--mt-secondary) / <alpha-value>)',
        success: 'rgb(var(--mt-success) / <alpha-value>)',
        danger: 'rgb(var(--mt-error) / <alpha-value>)',
        leaf: '#8E80A3',
        offer: { DEFAULT: 'rgb(var(--mt-copper) / <alpha-value>)', text: 'rgb(var(--mt-accent) / <alpha-value>)' },
        news: '#5B5170',
        heading: 'rgb(var(--mt-text) / <alpha-value>)',
        label: 'rgb(var(--mt-text) / <alpha-value>)',
        meta: 'rgb(var(--mt-text-2) / <alpha-value>)',
        status: {
          traffic: '#B2583F',
          trafficBg: '#F7E6DF',
          weather: '#5C6593',
          weatherBg: '#E3E5EF',
          event: '#B74E50',
          eventBg: '#F5DFDF',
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
        post: '0 6px 16px rgba(40, 35, 50, 0.32)',
        lift: '0 8px 24px rgba(40, 35, 50, 0.12)',
        nav: '0 -4px 20px rgba(40, 35, 50, 0.08)',
      },
      backgroundImage: {
        'mint-page': 'linear-gradient(180deg, #FFFFFF 0%, #FFFFFF 100%)',
        'header-green': 'linear-gradient(180deg, #393047 0%, #282332 100%)',
        'banner-green': 'linear-gradient(100deg, #282332 0%, #393047 100%)',
        'appbar-green': 'linear-gradient(180deg, #393047 0%, #393047 100%)',
        'photo-placeholder': 'linear-gradient(135deg, #EFEBF3 0%, #F6F3EF 100%)',
        'explore-mint': 'linear-gradient(180deg, #F6F3EF 0%, #F6F3EF 100%)',
      },
      minHeight: { tap: '44px' },
      minWidth: { tap: '44px' },
      // app: the phone column; shell: the frame on tablets and laptops; readable: detail pages and forms.
      maxWidth: { app: '40rem', shell: '72rem', readable: '44rem' },
    },
  },
  plugins: [],
};
