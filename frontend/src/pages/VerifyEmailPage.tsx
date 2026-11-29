import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { resendVerification, verifyEmail } from '@/api/auth';
import { AuthShell } from '@/components/auth/AuthShell';
import { CodeInput } from '@/components/auth/CodeInput';
import { EmailField, FieldError, ResendFooter, StatusNote } from '@/components/auth/CodeFormParts';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { messageOf, useResendCode } from '@/hooks/useResendCode';

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const state = useLocation().state as { email?: string; codeSent?: boolean } | null;
  const [email, setEmail] = useState(state?.email ?? '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const codeSent = !!state?.email && state.codeSent !== false;
  const resend = useResendCode(
    resendVerification,
    email,
    codeSent,
    !state?.email
      ? null
      : codeSent
        ? `We sent a 6-digit code to ${state.email}.`
        : 'We could not send the email. Press "Send a new code" to try again.',
  );

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!email.trim()) return setError('Enter your email address.');
    if (code.length !== 6) return setError('Enter the 6 digits from the email.');
    setBusy(true);
    try {
      await verifyEmail({ email: email.trim(), code });
      void navigate('/login', { replace: true, state: { verified: true } });
    } catch (failure) {
      setError(messageOf(failure, 'Something went wrong. Please try again.'));
      setBusy(false);
    }
  }

  const shownError = error ?? resend.error;
  return (
    <AuthShell
      title="Check your email"
      subtitle="Enter the code we sent to confirm your address."
      pitch={{ heading: 'One quick step and you are in.', points: 'code' }}
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="space-y-4">
        {resend.notice && <StatusNote>{resend.notice}</StatusNote>}
        {!state?.email && <EmailField value={email} onChange={setEmail} />}
        <div className="space-y-2">
          <Label htmlFor="code">Verification code</Label>
          <CodeInput
            id="code"
            value={code}
            onChange={setCode}
            aria-invalid={!!shownError}
            aria-describedby={shownError ? 'code-error' : undefined}
            autoFocus
          />
          {shownError && <FieldError id="code-error">{shownError}</FieldError>}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Checking...' : 'Verify email'}
        </Button>
      </form>
      <ResendFooter seconds={resend.seconds} onResend={() => void resend.resend()} />
    </AuthShell>
  );
}
