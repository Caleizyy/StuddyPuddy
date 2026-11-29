import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import { requestPasswordReset, resetPassword } from '@/api/auth';
import { AuthShell } from '@/components/auth/AuthShell';
import { CodeInput } from '@/components/auth/CodeInput';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCountdown } from '@/hooks/useCountdown';

const RESEND_WAIT_SECONDS = 60;

type FieldErrors = { code?: string; password?: string; form?: string };

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const state = useLocation().state as { email?: string; codeSent?: boolean } | null;
  const [email, setEmail] = useState(state?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    state?.email ? `If ${state.email} has an account, we sent a 6-digit code to it.` : null,
  );
  const { seconds, start } = useCountdown(state?.email ? RESEND_WAIT_SECONDS : 0);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!email.trim()) return setErrors({ form: 'Enter your email address.' });
    if (code.length !== 6) return setErrors({ code: 'Enter the 6 digits from the email.' });
    if (password.length < 8)
      return setErrors({ password: 'Password must be at least 8 characters' });
    setErrors({});
    setBusy(true);
    try {
      await resetPassword({ email: email.trim(), code, password });
      void navigate('/login', { replace: true, state: { reset: true } });
    } catch (failure) {
      const next: FieldErrors = {};
      if (failure instanceof ApiError && Array.isArray(failure.details)) {
        for (const detail of failure.details as { field: string; message: string }[]) {
          if (detail.field === 'code' || detail.field === 'password')
            next[detail.field] = detail.message;
        }
      }
      if (!next.code && !next.password) {
        next.form =
          failure instanceof ApiError ? failure.message : 'Something went wrong. Please try again.';
      }
      setErrors(next);
      setBusy(false);
    }
  }

  async function sendAgain() {
    if (!email.trim()) return setErrors({ form: 'Enter your email address first.' });
    setErrors({});
    try {
      await requestPasswordReset(email.trim());
      start(RESEND_WAIT_SECONDS);
      setNotice(`If ${email.trim()} has an account, a new code is on its way.`);
    } catch (failure) {
      setErrors({
        form:
          failure instanceof ApiError
            ? failure.message
            : 'We could not send a new code. Please try again.',
      });
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Enter the code from the email and your new password."
      pitch={{ heading: 'Back in a minute.', points: 'code' }}
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {notice && (
          <p role="status" className="rounded-lg bg-muted p-3 text-sm">
            {notice}
          </p>
        )}
        {!state?.email && (
          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
        )}
        <div className="space-y-2">
          <Label htmlFor="code">Code from the email</Label>
          <CodeInput
            id="code"
            value={code}
            onChange={setCode}
            aria-invalid={!!errors.code}
            autoFocus
          />
          {errors.code && (
            <p role="alert" className="text-sm text-destructive">
              {errors.code}
            </p>
          )}
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">New password</Label>
          <PasswordInput
            id="password"
            autoComplete="new-password"
            value={password}
            aria-invalid={!!errors.password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {errors.password ? (
            <p role="alert" className="text-sm text-destructive">
              {errors.password}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">At least 8 characters.</p>
          )}
        </div>
        {errors.form && (
          <p role="alert" className="text-sm text-destructive">
            {errors.form}
          </p>
        )}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Saving...' : 'Change password'}
        </Button>
      </form>
      <div className="mt-6 flex flex-wrap items-center justify-between gap-2 text-sm text-muted-foreground">
        <button
          type="button"
          onClick={() => void sendAgain()}
          disabled={seconds > 0}
          className="min-h-11 font-medium text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
        >
          {seconds > 0 ? `Send a new code in ${seconds} s` : 'Send a new code'}
        </button>
        <Link to="/login" className="font-medium text-primary hover:underline">
          Back to log in
        </Link>
      </div>
    </AuthShell>
  );
}
