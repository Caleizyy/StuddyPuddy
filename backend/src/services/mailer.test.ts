import { afterEach, describe, expect, it, vi } from 'vitest';
import { config } from '../config/index.js';
import { sendMail, sentMail } from './mailer.js';

const mail = { to: 'ada@example.com', subject: 'Hello', text: 'Code: 123456' };

afterEach(() => {
  config.mail.transport = 'memory';
  sentMail.length = 0;
  vi.unstubAllGlobals();
});

describe('sendMail', () => {
  it('keeps the mail in memory when running tests', async () => {
    await sendMail(mail);
    expect(sentMail).toEqual([mail]);
  });

  it('prints the mail to the log in development, so no mail service is needed', async () => {
    config.mail.transport = 'console';
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);

    await sendMail(mail);

    expect(log).toHaveBeenCalledWith(expect.stringContaining('Code: 123456'));
    expect(sentMail).toEqual([]);
    log.mockRestore();
  });

  it('sends through the Brevo API with the key in a header, not in the body', async () => {
    config.mail.transport = 'brevo';
    config.mail.brevoApiKey = 'key-for-test';
    config.mail.from = 'noreply@example.com';
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 201 });
    vi.stubGlobal('fetch', fetchMock);

    await sendMail(mail);

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect((options.headers as Record<string, string>)['api-key']).toBe('key-for-test');
    expect(String(options.body)).not.toContain('key-for-test');
    expect(JSON.parse(String(options.body))).toMatchObject({
      sender: { email: 'noreply@example.com' },
      to: [{ email: 'ada@example.com' }],
      subject: 'Hello',
      textContent: 'Code: 123456',
    });
  });

  it('fails with the status, and never with the key, when Brevo refuses', async () => {
    config.mail.transport = 'brevo';
    config.mail.brevoApiKey = 'key-for-test';
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 401 }));

    await expect(sendMail(mail)).rejects.toThrow('status 401');
    await expect(sendMail(mail)).rejects.not.toThrow(/key-for-test/);
  });
});
