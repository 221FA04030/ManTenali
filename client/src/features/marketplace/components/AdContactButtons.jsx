import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext.jsx';
import { useToast } from '../../../components/ui/Toast.jsx';
import { ActionLabel, CallIcon, CardActions, WhatsAppIcon, callBtn, whatsappBtn } from '../../../components/ui/FeatureList.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { telUrl, whatsappUrl } from '../../../lib/geo.js';
import { useRevealContact } from '../api.js';
import { rememberEnquiry } from '../marketMemory.js';

/**
 * Call and WhatsApp on an ad's list card. The number is shown only to signed-in people, on
 * request (as on the ad's page): the first tap asks for it (visitors go to sign in first), and the
 * buttons then become a real call / WhatsApp link (WhatsApp only if the seller gave a number).
 * `askLabel` names the first button for screen readers before the number is shown ("Contact owner").
 */
export function AdContactButtons({ listing: l, callLabel, askLabel }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const reveal = useRevealContact();
  const [contact, setContact] = useState(null);
  const call = callLabel ?? t('business.call');
  const ask = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!user) {
      navigate(`/login?next=${encodeURIComponent(location.pathname + location.search)}`);
      return;
    }
    reveal.mutate(l.id, {
      onSuccess: (c) => {
        setContact(c);
        rememberEnquiry(l, 'contact');
      },
      onError: (err) => toast.error(t('market.toasts.contactFailed'), { description: t(errorMessageKey(err)) }),
    });
  };
  const hello = t('market.chatHello', { title: l.title });
  if (contact) {
    return (
      <CardActions>
        <a href={telUrl(contact.phone)} className={callBtn} aria-label={`${call} ${contact.phone} - ${l.title}`} title={contact.phone}>
          <ActionLabel icon={CallIcon}>{call}</ActionLabel>
        </a>
        {contact.whatsapp && (
          <a href={whatsappUrl(contact.whatsapp, hello)} target="_blank" rel="noopener noreferrer" className={whatsappBtn} aria-label={`WhatsApp - ${l.title}`}>
            <ActionLabel icon={WhatsAppIcon}>{t('business.whatsapp')}</ActionLabel>
          </a>
        )}
      </CardActions>
    );
  }
  return (
    <CardActions>
      <button type="button" onClick={ask} disabled={reveal.isPending} className={callBtn} aria-label={`${askLabel ?? call} - ${l.title}`}>
        <ActionLabel icon={CallIcon}>{call}</ActionLabel>
      </button>
      {/* Hostels and Rents say whether the owner has WhatsApp; for other ads it is known once the number is shown. */}
      {(l.hasWhatsapp ?? true) && (
        <button type="button" onClick={ask} disabled={reveal.isPending} className={whatsappBtn} aria-label={`WhatsApp - ${l.title}`}>
          <ActionLabel icon={WhatsAppIcon}>{t('business.whatsapp')}</ActionLabel>
        </button>
      )}
    </CardActions>
  );
}
