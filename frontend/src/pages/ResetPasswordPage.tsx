import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { requestPasswordReset, resetPassword } from '@/api/auth';
import { ApiError } from '@/api/client';
import { AuthShell } from '@/components/auth/AuthShell';
import { CodeInput } from '@/components/auth/CodeInput';
import { EmailField, FieldError, ResendFooter, StatusNote } from '@/components/auth/CodeFormParts';
import { PasswordInput } from '@/components/auth/PasswordInput';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { messageOf, useResendCode } from '@/hooks/useResendCode';

type FieldErrors = { code?: string; password?: string; form?: string };

// The server names the field that is wrong; anything else is shown above the button
function errorsFrom(failure: unknown): FieldErrors {
  const next: FieldErrors = {};
  if (failure instanceof ApiError && Array.isArray(failure.details)) {
    for (const detail of failure.details as { field: string; message: string }[]) {
      if (detail.field === 'code' || detail.field === 'password')
        next[detail.field] = detail.message;
    }
  }
  if (!next.code && !next.password) {
    next.form = messageOf(failure, 'Something went wrong. Please try again.');
  }
  return next;
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const state = useLocation().state as { email?: string } | null;
  const [email, setEmail] = useState(state?.email ?? '');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [busy, setBusy] = useState(false);

  const resend = useResendCode(
    requestPasswordReset,
    email,
    !!state?.email,
    state?.email ? `If ${state.email} has an account, we sent a 6-digit code to it.` : null,
  );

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
      setErrors(errorsFrom(failure));
      setBusy(false);
    }
  }

  const formError = errors.form ?? resend.error;
  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Enter the code from the email and your new password."
      pitch={{ heading: 'Back in a minute.', points: 'code' }}
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {resend.notice && <StatusNote>{resend.notice}</StatusNote>}
        {!state?.email && <EmailField value={email} onChange={setEmail} />}
        <div className="space-y-2">
          <Label htmlFor="code">Code from the email</Label>
          <CodeInput
            id="code"
            value={code}
            onChange={setCode}
            aria-invalid={!!errors.code}
            autoFocus
          />
          {errors.code && <FieldError>{errors.code}</FieldError>}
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
            <FieldError>{errors.password}</FieldError>
          ) : (
            <p className="text-sm text-muted-foreground">At least 8 characters.</p>
          )}
        </div>
        {formError && <FieldError>{formError}</FieldError>}
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Saving...' : 'Change password'}
        </Button>
      </form>
      <ResendFooter seconds={resend.seconds} onResend={() => void resend.resend()} />
    </AuthShell>
  );
}
