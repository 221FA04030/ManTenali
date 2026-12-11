import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useLocation } from 'react-router-dom';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { KeyRound, MailCheck } from 'lucide-react';
import { z } from '../../../lib/zod.js';
import { Input } from '../../../components/ui/Input.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { authApi } from '../api.js';
import { AuthNote, AuthShell } from '../components/AuthShell.jsx';

const schema = z.object({ email: z.string().trim().email('auth.v.email') });

/**
 * "Forgot password?": asks for the email and always answers the same way, whether or not
 * an account exists (the server never says), so nobody can test which addresses are registered.
 */
export default function ForgotPasswordPage() {
  const { t } = useTranslation();
  const location = useLocation();
  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), mode: 'onTouched', defaultValues: { email: location.state?.email ?? '' } });
  const mutation = useMutation({ mutationFn: ({ email }) => authApi.forgotPassword(email.trim()) });

  if (mutation.isSuccess) {
    return (
      <AuthShell icon={MailCheck} title={t('auth.forgot.sentTitle')}>
        <div className="flex flex-col gap-4">
          <AuthNote tone="success">{t('auth.forgot.sent')}</AuthNote>
          <p className="text-[14px] leading-snug text-meta">{t('auth.forgot.spam')}</p>
          <Button variant="secondary" fullWidth onClick={() => mutation.reset()}>
            {t('auth.forgot.again')}
          </Button>
          <Link to="/login" state={{ email: getValues('email') }} className="text-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline">
            {t('auth.forgot.back')}
          </Link>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell icon={KeyRound} title={t('auth.forgot.title')} sub={t('auth.forgot.sub')}>
      <form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate className="flex flex-col gap-4">
        <Input
          label={t('auth.email')}
          type="email"
          inputMode="email"
          autoComplete="email"
          autoFocus
          error={errors.email?.message ? t(errors.email.message) : undefined}
          {...register('email')}
        />
        {mutation.isError && <AuthNote tone="error">{t(errorMessageKey(mutation.error))}</AuthNote>}
        <Button type="submit" size="lg" fullWidth loading={mutation.isPending} loadingText={t('auth.forgot.sending')}>
          {t('auth.forgot.submit')}
        </Button>
        <Link to="/login" className="text-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline">
          {t('auth.forgot.back')}
        </Link>
      </form>
    </AuthShell>
  );
}
