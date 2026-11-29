import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { config } from '../config/index.js';
import type { CodePurpose } from '../models/oneTimeCode.js';
import {
  countAttempt,
  deleteCode,
  findCode,
  saveCode,
} from '../repositories/oneTimeCode.repository.js';
import { AppError } from '../utils/AppError.js';
import { sendMail } from './mailer.js';

const MESSAGES: Record<CodePurpose, { subject: string; intro: string }> = {
  verify_email: {
    subject: 'Your StuddyPuddy verification code',
    intro: 'Use this code to confirm your email address.',
  },
  reset_password: {
    subject: 'Your StuddyPuddy password reset code',
    intro: 'Use this code to choose a new password.',
  },
};

export const generateCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

// A keyed hash, so a copy of the database alone does not reveal a code that is still valid
export function hashCode(userId: string, purpose: CodePurpose, code: string) {
  return createHmac('sha256', config.jwtSecret)
    .update(`${purpose}:${userId}:${code}`)
    .digest('hex');
}

function sameHash(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// Makes a new code and emails it. Returns false (and sends nothing) when a code was sent so
// recently that asking again is most likely a double click or someone flooding an inbox.
export async function sendCode(
  user: { id: string; email: string },
  purpose: CodePurpose,
  now = new Date(),
): Promise<boolean> {
  const existing = await findCode(user.id, purpose);
  if (existing && now.getTime() - existing.sentAt.getTime() < config.codes.resendCooldownMs) {
    return false;
  }

  const code = generateCode();
  const minutes = Math.round(config.codes.ttlMs / 60_000);
  await saveCode(
    user.id,
    purpose,
    hashCode(user.id, purpose, code),
    new Date(now.getTime() + config.codes.ttlMs),
    now,
  );
  const { subject, intro } = MESSAGES[purpose];
  await sendMail({
    to: user.email,
    subject,
    text: `${intro}\n\nCode: ${code}\n\nIt works for ${minutes} minutes. If you did not ask for it, you can ignore this email.`,
  });
  return true;
}

const WRONG_CODE = 'That code is wrong or has expired. Check it, or ask for a new one.';

// Checks a code. A right code is used up. A wrong one counts as a try, and after too many tries
// the code is thrown away so it cannot be guessed.
export async function useCode(
  userId: string,
  purpose: CodePurpose,
  code: string,
  now = new Date(),
) {
  const counted = await countAttempt(userId, purpose);
  const fail = () =>
    new AppError(400, 'CODE_INVALID', WRONG_CODE, [{ field: 'code', message: WRONG_CODE }]);

  if (!counted || counted.expiresAt.getTime() <= now.getTime()) throw fail();
  if (counted.attempts > config.codes.maxAttempts) {
    await deleteCode(userId, purpose);
    throw fail();
  }
  if (!sameHash(counted.codeHash, hashCode(userId, purpose, code))) throw fail();

  await deleteCode(userId, purpose);
}
