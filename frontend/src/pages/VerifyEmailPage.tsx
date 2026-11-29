import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { ApiError } from '@/api/client';
import { resendVerification, verifyEmail } from '@/api/auth';
import { AuthShell } from '@/components/auth/AuthShell';
import { CodeInput } from '@/components/auth/CodeInput';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCountdown } from '@/hooks/useCountdown';

const RESEND_WAIT_SECONDS = 60;

export function VerifyEmailPage() {
  const navigate = useNavigate();
  const state = useLocation().state as { email?: string; codeSent?: boolean } | null;
  const [email, setEmail] = useState(state?.email ?? '');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(
    state?.email
      ? state.codeSent === false
        ? 'We could not send the email. Press "Send a new code" to try again.'
        : `We sent a 6-digit code to ${state.email}.`
      : null,
  );
  // A code was sent a moment ago when we arrive here, so the first wait has already begun
  const { seconds, start } = useCountdown(
    state?.email && state.codeSent !== false ? RESEND_WAIT_SECONDS : 0,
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
      setError(
        failure instanceof ApiError ? failure.message : 'Something went wrong. Please try again.',
      );
      setBusy(false);
    }
  }

  async function sendAgain() {
    setError(null);
    if (!email.trim()) return setError('Enter your email address first.');
    try {
      await resendVerification(email.trim());
      start(RESEND_WAIT_SECONDS);
      setNotice(
        `If ${email.trim()} has an account waiting to be verified, a new code is on its way.`,
      );
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.message
          : 'We could not send a new code. Please try again.',
      );
    }
  }

  return (
    <AuthShell
      title="Check your email"
      subtitle="Enter the code we sent to confirm your address."
      pitch={{ heading: 'One quick step and you are in.', points: 'code' }}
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
          <Label htmlFor="code">Verification code</Label>
          <CodeInput
            id="code"
            value={code}
            onChange={setCode}
            aria-invalid={!!error}
            aria-describedby={error ? 'code-error' : undefined}
            autoFocus
          />
          {error && (
            <p id="code-error" role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={busy}>
          {busy ? 'Checking...' : 'Verify email'}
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
