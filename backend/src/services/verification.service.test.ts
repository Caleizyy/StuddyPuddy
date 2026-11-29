import { beforeEach, describe, expect, it, vi } from 'vitest';
import { config } from '../config/index.js';
import * as codes from '../repositories/oneTimeCode.repository.js';
import { generateCode, hashCode, sendCode, useCode } from './verification.service.js';
import { sentMail } from './mailer.js';

vi.mock('../repositories/oneTimeCode.repository.js', () => ({
  findCode: vi.fn(),
  saveCode: vi.fn(),
  countAttempt: vi.fn(),
  deleteCode: vi.fn(),
  deleteCodesForUser: vi.fn(),
}));

const user = { id: '507f1f77bcf86cd799439011', email: 'ada@example.com' };
const NOW = new Date('2026-12-01T10:00:00Z');

beforeEach(() => {
  vi.resetAllMocks();
  sentMail.length = 0;
});

describe('generateCode', () => {
  it('always gives six digits, keeping leading zeros', () => {
    for (let i = 0; i < 200; i++) expect(generateCode()).toMatch(/^\d{6}$/);
  });
});

describe('hashCode', () => {
  it('is the same for the same input and differs by user, purpose and code', () => {
    const base = hashCode('u1', 'verify_email', '123456');
    expect(hashCode('u1', 'verify_email', '123456')).toBe(base);
    expect(hashCode('u2', 'verify_email', '123456')).not.toBe(base);
    expect(hashCode('u1', 'reset_password', '123456')).not.toBe(base);
    expect(hashCode('u1', 'verify_email', '123457')).not.toBe(base);
    expect(base).not.toContain('123456');
  });
});

describe('sendCode', () => {
  it('stores only a hash, expires the code, and emails the code itself', async () => {
    vi.mocked(codes.findCode).mockResolvedValue(null);

    expect(await sendCode(user, 'verify_email', NOW)).toBe(true);

    const [userId, purpose, hash, expiresAt, sentAt] = vi.mocked(codes.saveCode).mock.calls[0];
    expect([userId, purpose]).toEqual([user.id, 'verify_email']);
    expect(expiresAt.getTime() - NOW.getTime()).toBe(config.codes.ttlMs);
    expect(sentAt).toEqual(NOW);
    expect(sentMail).toHaveLength(1);
    expect(sentMail[0].to).toBe('ada@example.com');
    const sentCode = /Code: (\d{6})/.exec(sentMail[0].text)?.[1] ?? '';
    expect(hash).toBe(hashCode(user.id, 'verify_email', sentCode));
    expect(hash).not.toContain(sentCode);
  });

  it('sends nothing when a code went out a moment ago', async () => {
    vi.mocked(codes.findCode).mockResolvedValue({
      sentAt: new Date(NOW.getTime() - 10_000),
    } as never);

    expect(await sendCode(user, 'verify_email', NOW)).toBe(false);
    expect(codes.saveCode).not.toHaveBeenCalled();
    expect(sentMail).toHaveLength(0);
  });

  it('sends a new code once the wait is over', async () => {
    vi.mocked(codes.findCode).mockResolvedValue({
      sentAt: new Date(NOW.getTime() - config.codes.resendCooldownMs - 1),
    } as never);

    expect(await sendCode(user, 'verify_email', NOW)).toBe(true);
  });
});

describe('useCode', () => {
  const stored = (code: string, overrides = {}) => ({
    codeHash: hashCode(user.id, 'verify_email', code),
    expiresAt: new Date(NOW.getTime() + 60_000),
    attempts: 1,
    ...overrides,
  });

  it('accepts the right code once and uses it up', async () => {
    vi.mocked(codes.countAttempt).mockResolvedValue(stored('123456') as never);

    await expect(useCode(user.id, 'verify_email', '123456', NOW)).resolves.toBeUndefined();
    expect(codes.deleteCode).toHaveBeenCalledWith(user.id, 'verify_email');
  });

  it('refuses a wrong code without using the right one up', async () => {
    vi.mocked(codes.countAttempt).mockResolvedValue(stored('123456') as never);

    await expect(useCode(user.id, 'verify_email', '654321', NOW)).rejects.toMatchObject({
      status: 400,
      code: 'CODE_INVALID',
    });
    expect(codes.deleteCode).not.toHaveBeenCalled();
  });

  it('refuses when there is no code, and when it has expired', async () => {
    vi.mocked(codes.countAttempt).mockResolvedValue(null);
    await expect(useCode(user.id, 'verify_email', '123456', NOW)).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });

    vi.mocked(codes.countAttempt).mockResolvedValue(
      stored('123456', { expiresAt: new Date(NOW.getTime() - 1) }) as never,
    );
    await expect(useCode(user.id, 'verify_email', '123456', NOW)).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });
  });

  it('throws the code away after too many tries, even if the next try is right', async () => {
    vi.mocked(codes.countAttempt).mockResolvedValue(
      stored('123456', { attempts: config.codes.maxAttempts + 1 }) as never,
    );

    await expect(useCode(user.id, 'verify_email', '123456', NOW)).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });
    expect(codes.deleteCode).toHaveBeenCalledWith(user.id, 'verify_email');
  });

  it('does not accept a code made for another purpose', async () => {
    vi.mocked(codes.countAttempt).mockResolvedValue({
      ...stored('123456'),
      codeHash: hashCode(user.id, 'reset_password', '123456'),
    } as never);

    await expect(useCode(user.id, 'verify_email', '123456', NOW)).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });
  });
});
