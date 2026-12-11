import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { KeyRound, LinkIcon } from 'lucide-react';
import { z } from '../../../lib/zod.js';
import { PasswordInput } from '../../../components/ui/PasswordInput.jsx';
import { Button } from '../../../components/ui/Button.jsx';
import { PageLoader } from '../../../components/ui/GreenAppleLoader.jsx';
import { errorMessageKey } from '../../../lib/apiClient.js';
import { authApi } from '../api.js';
import { useAuth } from '../AuthContext.jsx';
import { useLinkToken } from '../linkToken.js';
import { AuthNote, AuthShell } from '../components/AuthShell.jsx';
import { PasswordRules, newPasswordField } from '../components/PasswordRules.jsx';

const schema = z
  .object({ password: newPasswordField, confirm: z.string() })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'auth.v.passwordMatch' });

function InvalidLink() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <AuthShell icon={LinkIcon} title={t('auth.reset.invalidTitle')} sub={t('auth.reset.invalid')}>
      <div className="flex flex-col gap-4">
        <Button size="lg" fullWidth onClick={() => navigate('/forgot-password')}>
          {t('auth.reset.newLink')}
        </Button>
        <Link to="/login" className="text-center text-[15px] font-semibold text-primary underline-offset-4 hover:underline">
          {t('auth.forgot.back')}
        </Link>
      </div>
    </AuthShell>
  );
}

/**
 * Opened from the reset email. Checks the link first (expired or used links say so straight
 * away), then asks for the new password twice. On success every session has ended, so this
 * device is signed out too and goes to the login screen with a note.
 */
export default function ResetPasswordPage() {
  const token = useLinkToken();
  // key: a newer link opened on this same page starts afresh (new check, empty form).
  return <ResetPassword key={token ?? 'none'} token={token} />;
}

function ResetPassword({ token }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { setSessionUser } = useAuth();
  const check = useQuery({
    queryKey: ['auth', 'reset-link', token],
    queryFn: () => authApi.checkResetLink(token),
    enabled: Boolean(token),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  const {
    register,
    handleSubmit,
    watch,
    setError,
    formState: { errors },
  } = useForm({ resolver: zodResolver(schema), mode: 'onTouched' });
  const mutation = useMutation({
    mutationFn: ({ password }) => authApi.resetPassword({ token, password }),
    onSuccess: () => {
      setSessionUser(null);
      navigate('/login', { replace: true, state: { notice: 'passwordReset' } });
    },
    onError: (err) => {
      if (err.fieldErrors?.password) setError('password', { message: err.fieldErrors.password });
    },
  });

  if (!token) return <InvalidLink />;
  if (check.isPending) return <PageLoader message={t('auth.reset.checking')} />;
  if (check.isError && !check.data) {
    return (
      <AuthShell icon={KeyRound} title={t('auth.reset.title')}>
        <AuthNote tone="error">{t(errorMessageKey(check.error))}</AuthNote>
        <Button className="mt-4" fullWidth variant="secondary" onClick={() => check.refetch()}>
          {t('common.retry')}
        </Button>
      </AuthShell>
    );
  }
  const used = mutation.error?.fieldErrors?.token === 'invalid_or_expired';
  if (!check.data?.valid || used) return <InvalidLink />;

  const message = (m) => (m ? (m.startsWith('auth.') ? t(m) : m) : undefined);
  return (
    <AuthShell icon={KeyRound} title={t('auth.reset.title')} sub={t('auth.reset.sub')}>
      <form onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate className="flex flex-col gap-4">
        <PasswordInput label={t('auth.newPassword')} autoComplete="new-password" autoFocus error={message(errors.password?.message)} {...register('password')} />
        <PasswordRules value={watch('password')} />
        <PasswordInput label={t('auth.confirmPassword')} autoComplete="new-password" error={message(errors.confirm?.message)} {...register('confirm')} />
        {mutation.isError && !mutation.error.fieldErrors?.password && <AuthNote tone="error">{t(errorMessageKey(mutation.error))}</AuthNote>}
        <Button type="submit" size="lg" fullWidth loading={mutation.isPending} loadingText={t('auth.reset.saving')}>
          {t('auth.reset.submit')}
        </Button>
      </form>
    </AuthShell>
  );
}
