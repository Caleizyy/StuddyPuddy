import { useState } from 'react';
import { ApiError } from '@/api/client';
import { useCountdown } from '@/hooks/useCountdown';

export const RESEND_WAIT_SECONDS = 60;

export const messageOf = (failure: unknown, fallback: string) =>
  failure instanceof ApiError ? failure.message : fallback;

// "Send a new code": the wait before it can be pressed again, the note shown after it, and its error.
// `alreadySent` is true when a code was sent just before arriving on the page.
export function useResendCode(
  send: (email: string) => Promise<void>,
  email: string,
  alreadySent: boolean,
  initialNotice: string | null,
) {
  const { seconds, start } = useCountdown(alreadySent ? RESEND_WAIT_SECONDS : 0);
  const [notice, setNotice] = useState(initialNotice);
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    const address = email.trim();
    setError(null);
    if (!address) return setError('Enter your email address first.');
    try {
      await send(address);
      start(RESEND_WAIT_SECONDS);
      setNotice(`If ${address} has an account waiting for a code, a new one is on its way.`);
    } catch (failure) {
      setError(messageOf(failure, 'We could not send a new code. Please try again.'));
    }
  }

  return { seconds, notice, error, resend };
}
