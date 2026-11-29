import { beforeEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../app.js';
import * as userRepository from '../repositories/user.repository.js';
import * as verification from '../services/verification.service.js';

vi.mock('../services/verification.service.js', () => ({
  sendCode: vi.fn().mockResolvedValue(true),
  useCode: vi.fn(),
}));

vi.mock('../repositories/user.repository.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../repositories/user.repository.js')>();
  return { ...actual, createUser: vi.fn(), replaceUnverifiedUser: vi.fn() };
});

const app = createApp();
const validBody = { name: 'Ada', email: 'Ada@Example.com', password: 'correct-horse-battery' };

describe('POST /api/auth/register', () => {
  beforeEach(() => {
    vi.mocked(userRepository.createUser).mockReset();
    vi.mocked(userRepository.replaceUnverifiedUser).mockReset();
    vi.mocked(verification.sendCode).mockClear();
  });

  it('registers a user, stores a hash instead of the password, and never returns it', async () => {
    vi.mocked(userRepository.createUser).mockResolvedValue({
      id: '1',
      name: 'Ada',
      email: 'ada@example.com',
      createdAt: new Date(),
    } as never);

    const response = await request(app).post('/api/auth/register').send(validBody);

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe('ada@example.com');
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');

    const saved = vi.mocked(userRepository.createUser).mock.calls[0][0];
    expect(saved.email).toBe('ada@example.com');
    expect(saved.passwordHash).not.toBe(validBody.password);
    expect(saved.passwordHash).toMatch(/^\$2[aby]\$/);
    // The account starts unverified and gets a code by email
    expect(saved).not.toHaveProperty('emailVerifiedAt');
    expect(verification.sendCode).toHaveBeenCalledWith(expect.anything(), 'verify_email');
    expect(response.body.user.codeSent).toBe(true);
  });

  it('rejects a duplicate email and names the email field', async () => {
    vi.mocked(userRepository.createUser).mockRejectedValue(
      new userRepository.DuplicateEmailError('duplicate'),
    );
    vi.mocked(userRepository.replaceUnverifiedUser).mockResolvedValue(null);

    const response = await request(app).post('/api/auth/register').send(validBody);

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('EMAIL_TAKEN');
    expect(response.body.error.details[0].field).toBe('email');
  });

  it('lets someone register again while their earlier account is still unverified', async () => {
    vi.mocked(userRepository.createUser).mockRejectedValue(
      new userRepository.DuplicateEmailError('duplicate'),
    );
    vi.mocked(userRepository.replaceUnverifiedUser).mockResolvedValue({
      id: '1',
      name: 'Ada',
      email: 'ada@example.com',
      createdAt: new Date(),
    } as never);

    const response = await request(app).post('/api/auth/register').send(validBody);

    expect(response.status).toBe(201);
    expect(verification.sendCode).toHaveBeenCalled();
  });

  it('still creates the account when the email cannot be sent', async () => {
    vi.mocked(userRepository.createUser).mockResolvedValue({
      id: '1',
      name: 'Ada',
      email: 'ada@example.com',
      createdAt: new Date(),
    } as never);
    vi.mocked(verification.sendCode).mockRejectedValueOnce(new Error('mail service down'));
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const response = await request(app).post('/api/auth/register').send(validBody);

    expect(response.status).toBe(201);
    expect(response.body.user.codeSent).toBe(false);
  });

  it('rejects invalid input and names every field to fix', async () => {
    const response = await request(app)
      .post('/api/auth/register')
      .send({ name: '', email: 'not-an-email', password: 'short' });

    expect(response.status).toBe(400);
    const fields = response.body.error.details.map((detail: { field: string }) => detail.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
    expect(userRepository.createUser).not.toHaveBeenCalled();
  });

  it('answers 404 with NOT_FOUND for a route that does not exist', async () => {
    const response = await request(app).get('/api/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });
});
