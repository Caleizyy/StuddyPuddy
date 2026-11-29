import request from 'supertest';
import bcrypt from 'bcryptjs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app.js';
import * as userRepository from '../repositories/user.repository.js';
import * as verification from '../services/verification.service.js';

vi.mock('../repositories/user.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/user.repository.js')>();
  return {
    ...actual,
    findUserByEmail: vi.fn(),
    markEmailVerified: vi.fn(),
    replacePasswordHash: vi.fn(),
  };
});
vi.mock('../services/verification.service.js', () => ({
  sendCode: vi.fn().mockResolvedValue(true),
  useCode: vi.fn(),
}));

const app = createApp();
const user = { id: 'u1', email: 'ada@example.com', emailVerifiedAt: new Date() };

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(verification.sendCode).mockResolvedValue(true);
});

describe('POST /api/auth/forgot-password', () => {
  const send = (email: string) => request(app).post('/api/auth/forgot-password').send({ email });

  it('emails a reset code to a known address', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(user as never);

    expect((await send('Ada@Example.com')).status).toBe(204);
    expect(verification.sendCode).toHaveBeenCalledWith(user, 'reset_password');
  });

  it('answers the same for an unknown address, and sends nothing', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(null);

    expect((await send('nobody@example.com')).status).toBe(204);
    expect(verification.sendCode).not.toHaveBeenCalled();
  });

  it('still answers 204 when the email cannot be sent', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(user as never);
    vi.mocked(verification.sendCode).mockRejectedValue(new Error('mail service down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    expect((await send(user.email)).status).toBe(204);
  });
});

describe('POST /api/auth/reset-password', () => {
  const send = (body: object) => request(app).post('/api/auth/reset-password').send(body);
  const valid = { email: user.email, code: '123456', password: 'a-brand-new-passphrase' };

  it('saves a hash of the new password, which signs out other sessions', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(user as never);

    expect((await send(valid)).status).toBe(204);

    expect(verification.useCode).toHaveBeenCalledWith('u1', 'reset_password', '123456');
    const [id, hash] = vi.mocked(userRepository.replacePasswordHash).mock.calls[0];
    expect(id).toBe('u1');
    expect(hash).not.toBe(valid.password);
    expect(await bcrypt.compare(valid.password, hash)).toBe(true);
  });

  it('leaves the password alone when the code is wrong', async () => {
    vi.mocked(userRepository.findUserByEmail).mockResolvedValue(user as never);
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
      ...user,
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
