import bcrypt from 'bcryptjs';
import { config } from '../config/index.js';
import {
  createUser,
  DuplicateEmailError,
  findUserByEmail,
  findUserByEmailWithHash,
  bumpTokenVersion,
  findUserWithAvatar,
  markEmailVerified,
  replacePasswordHash,
  replaceUnverifiedUser,
} from '../repositories/user.repository.js';
import type {
  RegisterInput,
  LoginInput,
  ResendCodeInput,
  ResetPasswordInput,
  VerifyEmailInput,
} from '../schemas/auth.schema.js';
import { AppError } from '../utils/AppError.js';
import { toDataUrl } from '../utils/image.js';
import { toPreferences, type Preferences } from '../utils/preferences.js';
import { signToken } from '../utils/token.js';
import { sendCode, useCode } from './verification.service.js';

// What the app needs to know about the signed-in person
function toAuthUser(user: {
  id: string;
  name: string;
  email: string;
  role?: string | null;
  username?: string | null;
  avatar?: { data: Buffer; contentType: string } | null;
  preferences?: Partial<Preferences> | null;
}) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    username: user.username ?? null,
    avatar: toDataUrl(user.avatar),
    preferences: toPreferences(user.preferences),
  };
}

export async function registerUser(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);

  let user;
  try {
    user = await createUser({ name: input.name, email: input.email, passwordHash });
  } catch (error) {
    if (!(error instanceof DuplicateEmailError)) throw error;
    // An account nobody has verified does not own the address yet, so it can be registered again
    user = await replaceUnverifiedUser(input.email, input.name, passwordHash);
    if (!user) {
      const message = 'This email is already registered';
      throw new AppError(409, 'EMAIL_TAKEN', message, [{ field: 'email', message }]);
    }
  }

  // The account exists even if the email fails to send. The person can ask for the code again.
  let codeSent = true;
  try {
    await sendCode(user, 'verify_email');
  } catch (error) {
    console.error('Could not send the verification email', error);
    codeSent = false;
  }
  return { id: user.id, name: user.name, email: user.email, createdAt: user.createdAt, codeSent };
}

// Compared against when the email is unknown, so the response time doesn't reveal which emails exist
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

export async function loginUser(input: LoginInput) {
  const user = await findUserByEmailWithHash(input.email);
  const passwordMatches = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !passwordMatches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password');
  }

  // Only said after the password was right, so this does not reveal which emails have accounts
  if (!user.emailVerifiedAt) {
    await sendCode(user, 'verify_email').catch((error: unknown) =>
      console.error('Could not send the verification email', error),
    );
    throw new AppError(
      403,
      'EMAIL_NOT_VERIFIED',
      'Verify your email address to log in. We sent you a code.',
    );
  }

  const token = await signToken(user.id, user.tokenVersion);
  return { token, user: toAuthUser(user) };
}

export async function verifyEmail(input: VerifyEmailInput) {
  const user = await findUserByEmail(input.email);
  // The same answer whether the address is unknown or the code is wrong
  if (!user) {
    throw new AppError(
      400,
      'CODE_INVALID',
      'That code is wrong or has expired. Check it, or ask for a new one.',
      [
        {
          field: 'code',
          message: 'That code is wrong or has expired. Check it, or ask for a new one.',
        },
      ],
    );
  }
  if (user.emailVerifiedAt) return;
  await useCode(user.id, 'verify_email', input.code);
  await markEmailVerified(user.id);
}

// Always succeeds from the outside, so it cannot be used to find out which emails are registered
export async function resendVerification(input: ResendCodeInput) {
  const user = await findUserByEmail(input.email);
  if (!user || user.emailVerifiedAt) return;
  await sendCode(user, 'verify_email').catch((error: unknown) =>
    console.error('Could not send the verification email', error),
  );
}

// Always succeeds from the outside, so it cannot be used to find out which emails are registered
export async function requestPasswordReset(input: ResendCodeInput) {
  const user = await findUserByEmail(input.email);
  if (!user) return;
  await sendCode(user, 'reset_password').catch((error: unknown) =>
    console.error('Could not send the password reset email', error),
  );
}

export async function resetPassword(input: ResetPasswordInput) {
  const user = await findUserByEmail(input.email);
  const message = 'That code is wrong or has expired. Check it, or ask for a new one.';
  if (!user) throw new AppError(400, 'CODE_INVALID', message, [{ field: 'code', message }]);

  await useCode(user.id, 'reset_password', input.code);
  const passwordHash = await bcrypt.hash(input.password, config.bcryptRounds);
  // Raises the token version too, so every session that was signed in is signed out
  await replacePasswordHash(user.id, passwordHash);
  // The code came to this inbox, which also proves the address is theirs
  if (!user.emailVerifiedAt) await markEmailVerified(user.id);
}

export async function getCurrentUser(userId: string) {
  const user = await findUserWithAvatar(userId);
  if (!user) throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  return toAuthUser(user);
}

export async function logoutUser(userId: string) {
  await bumpTokenVersion(userId);
}
