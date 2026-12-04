/**
 * Business Support contact (Home's support card). Set in the hosting settings
 * (Vercel: VITE_SUPPORT_PHONE, VITE_SUPPORT_WHATSAPP). When neither is set the
 * card offers the in-app contact form instead of Call / WhatsApp; no number is
 * ever made up.
 */
export const SUPPORT = {
  phone: (import.meta.env.VITE_SUPPORT_PHONE ?? '').trim() || null,
  whatsapp: (import.meta.env.VITE_SUPPORT_WHATSAPP ?? '').trim() || null,
};
