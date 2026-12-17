/**
 * The account emails: verify your address, reset your password, "your password was
 * changed", and a welcome for accounts created with Google (already verified). English or Telugu, following the person's
 * language setting. Plain HTML tables and inline styles so they render in
 * Gmail, Outlook and phone mail apps; each has a plain-text version too.
 */

const BRAND = 'ManaVignan';
const BLUE = '#3156A3';
const NAVY = '#172554';

const escapeHtml = (value) =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const COPY = {
  en: {
    hello: (name) => `Hello ${name},`,
    ignore: "If you didn't ask for this, you can ignore this email. Nothing will change.",
    linkFallback: 'If the button does not work, copy this link into your browser:',
    footer: `${BRAND} · Everything Vignan, in one app. This is an automatic message; replies are not read.`,
    verify: {
      subject: `Confirm your email for ${BRAND}`,
      lead: `Thanks for joining ${BRAND}. Please confirm that this is your email address.`,
      button: 'Confirm my email',
      expiry: (h) => `This link works once and expires in ${h} hours.`,
    },
    reset: {
      subject: `Reset Your ${BRAND} Password`,
      lead: 'We received a request to reset the password for your account.',
      button: 'Choose a new password',
      expiry: (m) => `This link works once and expires in ${m} minutes. After the reset you will be signed out on every device.`,
    },
    changed: {
      subject: `Your ${BRAND} password was changed`,
      lead: (when) => `The password for your account was changed on ${when}. You have been signed out on every device.`,
      notYou: "If you didn't do this, reset your password straight away using “Forgot password?” on the sign-in page, and contact us.",
      button: 'Go to sign in',
    },
    welcome: {
      subject: `Welcome to ${BRAND}`,
      lead: `Your ${BRAND} account is ready. You signed up with Google, so you can sign in any time with “Continue with Google”.`,
      next: 'Find hostels and rentals, buy and sell with other students, follow campus events and more.',
      notYou: "If you didn't create this account, please contact us.",
      button: `Open ${BRAND}`,
    },
  },
  te: {
    hello: (name) => `నమస్తే ${name},`,
    ignore: 'మీరు దీన్ని అడగకపోతే, ఈ ఈమెయిల్‌ను పట్టించుకోవద్దు. ఏదీ మారదు.',
    linkFallback: 'బటన్ పని చేయకపోతే, ఈ లింక్‌ను కాపీ చేసి బ్రౌజర్‌లో తెరవండి:',
    footer: `${BRAND} · క్యాంపస్ అంతా, ఒకే యాప్‌లో. ఇది ఆటోమేటిక్ సందేశం; జవాబులు చదవబడవు.`,
    verify: {
      subject: `${BRAND} కోసం మీ ఈమెయిల్‌ను నిర్ధారించండి`,
      lead: `${BRAND}లో చేరినందుకు ధన్యవాదాలు. ఇది మీ ఈమెయిల్ చిరునామా అని నిర్ధారించండి.`,
      button: 'నా ఈమెయిల్‌ను నిర్ధారించు',
      expiry: (h) => `ఈ లింక్ ఒక్కసారే పని చేస్తుంది, ${h} గంటల్లో గడువు ముగుస్తుంది.`,
    },
    reset: {
      subject: `మీ ${BRAND} పాస్‌వర్డ్‌ను రీసెట్ చేయండి`,
      lead: 'మీ ఖాతా పాస్‌వర్డ్‌ను రీసెట్ చేయమని మాకు అభ్యర్థన వచ్చింది.',
      button: 'కొత్త పాస్‌వర్డ్ ఎంచుకోండి',
      expiry: (m) => `ఈ లింక్ ఒక్కసారే పని చేస్తుంది, ${m} నిమిషాల్లో గడువు ముగుస్తుంది. రీసెట్ తర్వాత అన్ని పరికరాల్లో సైన్ అవుట్ అవుతారు.`,
    },
    changed: {
      subject: `మీ ${BRAND} పాస్‌వర్డ్ మార్చబడింది`,
      lead: (when) => `మీ ఖాతా పాస్‌వర్డ్ ${when}న మార్చబడింది. అన్ని పరికరాల్లో సైన్ అవుట్ చేశాం.`,
      notYou: 'ఇది మీరు చేయకపోతే, సైన్ ఇన్ పేజీలోని “పాస్‌వర్డ్ మర్చిపోయారా?” ద్వారా వెంటనే పాస్‌వర్డ్ రీసెట్ చేసి, మమ్మల్ని సంప్రదించండి.',
      button: 'సైన్ ఇన్‌కు వెళ్ళండి',
    },
    welcome: {
      subject: `${BRAND}కు స్వాగతం`,
      lead: `మీ ${BRAND} ఖాతా సిద్ధంగా ఉంది. మీరు Googleతో చేరారు, కాబట్టి “Googleతో కొనసాగించండి” ద్వారా ఎప్పుడైనా సైన్ ఇన్ చేయవచ్చు.`,
      next: 'హాస్టళ్లు, అద్దె గదులు వెతకండి, ఇతర విద్యార్థులతో కొనండి, అమ్మండి, క్యాంపస్ ఈవెంట్‌లను చూడండి.',
      notYou: 'ఈ ఖాతాను మీరు సృష్టించకపోతే, దయచేసి మమ్మల్ని సంప్రదించండి.',
      button: `${BRAND} తెరవండి`,
    },
  },
};

function layout({ lang, preheader, paragraphs, button, url, fallback, footer }) {
  const p = (text, extra = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#1f2937;${extra}">${text}</p>`;
  return `<!DOCTYPE html>
<html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(BRAND)}</title></head>
<body style="margin:0;padding:0;background:#f3f5fa;font-family:Arial,'Noto Sans Telugu',sans-serif;">
<span style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5fa;padding:24px 12px;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;overflow:hidden;">
<tr><td style="background:${NAVY};padding:20px 28px;color:#ffffff;font-size:22px;font-weight:bold;letter-spacing:-0.3px;">${BRAND}</td></tr>
<tr><td style="padding:28px;">
${paragraphs.map((t) => p(t)).join('\n')}
${
  button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px;"><tr><td style="border-radius:999px;background:${BLUE};">
<a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 28px;font-size:16px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:999px;">${escapeHtml(button)}</a>
</td></tr></table>`
    : ''
}
${fallback ? p(`${escapeHtml(fallback)}<br><a href="${escapeHtml(url)}" style="color:${BLUE};word-break:break-all;">${escapeHtml(url)}</a>`, 'font-size:13px;color:#6b7280;') : ''}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e5e7eb;font-size:12px;line-height:1.5;color:#6b7280;">${escapeHtml(footer)}</td></tr>
</table></td></tr></table></body></html>`;
}

const copyFor = (lang) => COPY[lang] ?? COPY.en;

export function verificationEmail({ name, language, url, hours }) {
  const c = copyFor(language);
  const lines = [c.hello(name), c.verify.lead, c.verify.expiry(hours), c.ignore];
  return {
    subject: c.verify.subject,
    html: layout({
      lang: language,
      preheader: c.verify.lead,
      paragraphs: [escapeHtml(lines[0]), escapeHtml(lines[1])],
      button: c.verify.button,
      url,
      fallback: c.linkFallback,
      footer: `${c.verify.expiry(hours)} ${c.ignore} ${c.footer}`,
    }),
    text: [lines[0], '', lines[1], '', `${c.verify.button}: ${url}`, '', lines[2], lines[3], '', c.footer].join('\n'),
  };
}

export function passwordResetEmail({ name, language, url, minutes }) {
  const c = copyFor(language);
  return {
    subject: c.reset.subject,
    html: layout({
      lang: language,
      preheader: c.reset.lead,
      paragraphs: [escapeHtml(c.hello(name)), escapeHtml(c.reset.lead), `<strong>${escapeHtml(c.reset.expiry(minutes))}</strong>`, escapeHtml(c.ignore)],
      button: c.reset.button,
      url,
      fallback: c.linkFallback,
      footer: c.footer,
    }),
    text: [c.hello(name), '', c.reset.lead, '', `${c.reset.button}: ${url}`, '', c.reset.expiry(minutes), c.ignore, '', c.footer].join('\n'),
  };
}

export function passwordChangedEmail({ name, language, url, when }) {
  const c = copyFor(language);
  const lead = c.changed.lead(when);
  return {
    subject: c.changed.subject,
    html: layout({
      lang: language,
      preheader: lead,
      paragraphs: [escapeHtml(c.hello(name)), escapeHtml(lead), `<strong>${escapeHtml(c.changed.notYou)}</strong>`],
      button: c.changed.button,
      url,
      fallback: null,
      footer: c.footer,
    }),
    text: [c.hello(name), '', lead, '', c.changed.notYou, '', `${c.changed.button}: ${url}`, '', c.footer].join('\n'),
  };
}

export function welcomeEmail({ name, language, url }) {
  const c = copyFor(language);
  const w = c.welcome;
  return {
    subject: w.subject,
    html: layout({
      lang: language,
      preheader: w.lead,
      paragraphs: [escapeHtml(c.hello(name)), escapeHtml(w.lead), escapeHtml(w.next)],
      button: w.button,
      url,
      fallback: null,
      footer: `${w.notYou} ${c.footer}`,
    }),
    text: [c.hello(name), '', w.lead, '', w.next, '', `${w.button}: ${url}`, '', w.notYou, '', c.footer].join('\n'),
  };
}
