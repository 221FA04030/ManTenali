import { useCallback, useEffect, useRef, useState } from 'react';

/** The browser's own speech recognition (Chrome, Edge, Safari, Android), or null. */
function recognitionClass() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

/**
 * Voice search with the browser's built-in speech recognition: no library and
 * no server. `supported` is false where the browser has none (the mic is then
 * not shown). `start()` listens once and calls `onText` with what was heard.
 * Errors: 'denied' (microphone blocked) or 'failed'.
 */
export function useVoiceSearch({ lang, onText, onError }) {
  const [supported] = useState(() => Boolean(recognitionClass()));
  const [listening, setListening] = useState(false);
  const rec = useRef(null);
  const handlers = useRef({ onText, onError });
  handlers.current = { onText, onError };

  const stop = useCallback(() => {
    rec.current?.abort();
    rec.current = null;
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Recognition = recognitionClass();
    if (!Recognition) return;
    if (rec.current) {
      stop();
      return;
    }
    const r = new Recognition();
    r.lang = lang;
    r.interimResults = false;
    r.maxAlternatives = 1;
    r.onresult = (e) => {
      const text = e.results?.[0]?.[0]?.transcript?.trim();
      if (text) handlers.current.onText(text);
    };
    r.onerror = (e) => {
      if (e.error === 'aborted' || e.error === 'no-speech') return;
      handlers.current.onError?.(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'denied' : 'failed');
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
    };
    rec.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      rec.current = null;
      setListening(false);
    }
  }, [lang, stop]);

  useEffect(() => () => rec.current?.abort(), []);

  return { supported, listening, start, stop };
}
