import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from '../locales/en.json';
import { storage, STORAGE_KEYS } from '../lib/storage.js';

export const LANGUAGES = ['en', 'te'];

function initialLanguage() {
  const saved = storage.get(STORAGE_KEYS.LANGUAGE);
  return LANGUAGES.includes(saved) ? saved : 'en';
}

/**
 * English ships with the app; Telugu (about 110 KB of text) is its own chunk,
 * downloaded only when someone uses Telugu. changeLanguage('te') waits for it,
 * and main.jsx waits for it before the first render when Telugu was saved.
 */
const lazyLocales = {
  type: 'backend',
  init() {},
  read(language, _namespace, callback) {
    if (language === 'te') {
      import('../locales/te.json').then(
        (m) => callback(null, m.default),
        (err) => callback(err, null),
      );
    } else callback(null, language === 'en' ? en : {});
  },
};

/** Resolves when the starting language's text is ready. */
export const i18nReady = i18n
  .use(lazyLocales)
  .use(initReactI18next)
  .init({
    resources: { en: { translation: en } },
    partialBundledLanguages: true,
    initAsync: false, // English is bundled: ready synchronously, no first-render wait
    lng: initialLanguage(),
    fallbackLng: 'en',
    interpolation: { escapeValue: false }, // React already escapes output
    returnNull: false,
  });

function applyDocumentLanguage(lng) {
  if (typeof document !== 'undefined') document.documentElement.lang = lng;
}
applyDocumentLanguage(i18n.language);
i18n.on('languageChanged', (lng) => {
  storage.set(STORAGE_KEYS.LANGUAGE, lng);
  applyDocumentLanguage(lng);
});

export default i18n;
