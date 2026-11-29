import { config } from '../config/index.js';

export type Mail = { to: string; subject: string; text: string };

// Mail kept in memory. Only used when MAIL_TRANSPORT is "memory" (the tests).
export const sentMail: Mail[] = [];

async function sendWithBrevo(mail: Mail) {
  // Brevo's HTTPS API, because free cloud hosts block the normal mail ports
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'api-key': config.mail.brevoApiKey,
      'content-type': 'application/json',
      accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { name: 'StuddyPuddy', email: config.mail.from },
      to: [{ email: mail.to }],
      subject: mail.subject,
      textContent: mail.text,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`The mail service answered with status ${response.status}`);
}

export async function sendMail(mail: Mail) {
  switch (config.mail.transport) {
    case 'brevo':
      return sendWithBrevo(mail);
    case 'memory':
      sentMail.push(mail);
      return;
    case 'console':
      console.log(`\n--- Mail to ${mail.to} ---\nSubject: ${mail.subject}\n${mail.text}\n---\n`);
  }
}
