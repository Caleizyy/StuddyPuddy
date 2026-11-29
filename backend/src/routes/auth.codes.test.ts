import bcrypt from 'bcryptjs';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import * as userRepository from '../repositories/user.repository.js';
import * as verification from '../services/verification.service.js';

vi.mock('../repositories/user.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/user.repository.js')>();
  return {
    ...actual,
    findUserByEmail: vi.fn(),
    findUserByEmailWithHash: vi.fn(),
    markEmailVerified: vi.fn(),
    replacePasswordHash: vi.fn(),
  };
});
vi.mock('../services/verification.service.js', () => ({
  sendCode: vi.fn().mockResolvedValue(true),
  useCode: vi.fn(),
}));

const app = createApp();
const password = 'correct-horse-battery';
const unverified = {
  id: 'u1',
  name: 'Ada',
  email: 'ada@example.com',
  passwordHash: bcrypt.hashSync(password, 4),
  tokenVersion: 0,
  emailVerifiedAt: null,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(verification.sendCode).mockResolvedValue(true);
});

describe('logging in before the email is verified', () => {
  it('is refused with a clear code, and sends a fresh verification code', async () => {
    vi.mocked(userRepository.findUserByEmailWithHash).mockResolvedValue(unverified as never);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: unverified.email, password });

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(response.body.token).toBeUndefined();
    expect(verification.sendCode).toHaveBeenCalledWith(unverified, 'verify_email');
  });

  it('says nothing about verification when the password is wrong', async () => {
    vi.mocked(userRepository.findUserByEmailWithHash).mockResolvedValue(unverified as never);

    const response = await request(app)
      .post('/api/auth/login')
      .send({ email: unverified.email, password: 'not-the-password' });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(verification.sendCode).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/verify-email', () => {
  const send = (body: object) => request(app).post('/api/auth/verify-email').send(body);

  it('marks the account verified when the code is right', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(unverified as never);

    const response = await send({ email: 'Ada@Example.com', code: '123456' });

    expect(response.status).toBe(204);
    expect(verification.useCode).toHaveBeenCalledWith('u1', 'verify_email', '123456');
    expect(userRepository.markEmailVerified).toHaveBeenCalledWith('u1');
  });

  it('does not verify when the code is wrong', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(unverified as never);
    vi.mocked(verification.useCode).mockRejectedValue(
      Object.assign(new Error('wrong'), { status: 400, code: 'CODE_INVALID' }),
    );

    const response = await send({ email: unverified.email, code: '000000' });

    expect(response.status).toBeGreaterThanOrEqual(400);
    expect(userRepository.markEmailVerified).not.toHaveBeenCalled();
  });

  it('gives the same answer for an unknown email as for a wrong code', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(null);

    const response = await send({ email: 'nobody@example.com', code: '123456' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('CODE_INVALID');
  });

  it('does nothing for an account that is already verified', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue({
      ...unverified,
      emailVerifiedAt: new Date(),
    } as never);

    expect((await send({ email: unverified.email, code: '123456' })).status).toBe(204);
    expect(verification.useCode).not.toHaveBeenCalled();
  });

  it.each(['', '12345', '1234567', 'abcdef', '12 456'])('refuses the code "%s"', async (code) => {
    const response = await send({ email: unverified.email, code });

    expect(response.status).toBe(400);
    expect(verification.useCode).not.toHaveBeenCalled();
  });
});

describe('POST /api/auth/resend-verification', () => {
  const send = (email: string) =>
    request(app).post('/api/auth/resend-verification').send({ email });

  it('sends a code to an unverified account', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(unverified as never);

    expect((await send(unverified.email)).status).toBe(204);
    expect(verification.sendCode).toHaveBeenCalledWith(unverified, 'verify_email');
  });

  it('answers the same, and sends nothing, for unknown and verified accounts', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValueOnce(null);
    expect((await send('nobody@example.com')).status).toBe(204);

    vi.mocked(userRepository.findUserByEmail).mockResolvedValueOnce({
      ...unverified,
      emailVerifiedAt: new Date(),
    } as never);
    expect((await send(unverified.email)).status).toBe(204);

    expect(verification.sendCode).not.toHaveBeenCalled();
  });
});

const resetUser = { id: 'u1', email: 'ada@example.com', emailVerifiedAt: new Date() };

describe('POST /api/auth/forgot-password', () => {
  const send = (email: string) => request(app).post('/api/auth/forgot-password').send({ email });

  it('emails a reset code to a known address', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(resetUser as never);

    expect((await send('Ada@Example.com')).status).toBe(204);
    expect(verification.sendCode).toHaveBeenCalledWith(resetUser, 'reset_password');
  });

  it('answers the same for an unknown address, and sends nothing', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(null);

    expect((await send('nobody@example.com')).status).toBe(204);
    expect(verification.sendCode).not.toHaveBeenCalled();
  });

  it('still answers 204 when the email cannot be sent', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(resetUser as never);
    vi.mocked(verification.sendCode).mockRejectedValue(new Error('mail service down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await send(resetUser.email)).status).toBe(204);
  });
});

describe('POST /api/auth/reset-password', () => {
  const send = (body: object) => request(app).post('/api/auth/reset-password').send(body);
  const valid = { email: resetUser.email, code: '123456', password: 'a-brand-new-passphrase' };

  it('saves a hash of the new password, which signs out other sessions', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(resetUser as never);

    expect((await send(valid)).status).toBe(204);

    expect(verification.useCode).toHaveBeenCalledWith('u1', 'reset_password', '123456');
    const [id, hash] = vi.mocked(userRepository.replacePasswordHash).mock.calls[0];
    expect(id).toBe('u1');
    expect(hash).not.toBe(valid.password);
    expect(await bcrypt.compare(valid.password, hash)).toBe(true);
  });

  it('leaves the password alone when the code is wrong', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(resetUser as never);
    vi.mocked(verification.useCode).mockRejectedValue(
      Object.assign(new Error('wrong'), { status: 400, code: 'CODE_INVALID' }),
    );

    expect((await send(valid)).status).toBeGreaterThanOrEqual(400);
    expect(userRepository.replacePasswordHash).not.toHaveBeenCalled();
  });

  it('gives the same answer for an unknown address as for a wrong code', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(null);

    const response = await send(valid);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('CODE_INVALID');
    expect(userRepository.replacePasswordHash).not.toHaveBeenCalled();
  });

  it('also verifies an address that was never verified, since the code reached its inbox', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue({
      ...resetUser,
      emailVerifiedAt: null,
    } as never);

    expect((await send(valid)).status).toBe(204);
    expect(userRepository.markEmailVerified).toHaveBeenCalledWith('u1');
  });

  it.each([
    ['a weak password', { password: 'password123' }],
    ['a short password', { password: 'short' }],
    ['the email as password', { password: 'ada@example.com' }],
    ['a code with letters', { code: 'abc123' }],
  ])('refuses %s before checking the code', async (_name, change) => {
    const response = await send({ ...valid, ...change });

    expect(response.status).toBe(400);
    expect(verification.useCode).not.toHaveBeenCalled();
  });
});
