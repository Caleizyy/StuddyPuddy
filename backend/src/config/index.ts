import 'dotenv/config';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}

const bcryptRounds = Number(process.env.BCRYPT_ROUNDS ?? 12);
const minBcryptRounds = process.env.NODE_ENV === 'test' ? 4 : 10;
if (!Number.isInteger(bcryptRounds) || bcryptRounds < minBcryptRounds) {
  throw new Error(`BCRYPT_ROUNDS must be an integer of at least ${minBcryptRounds}`);
}

const jwtSecret = required('JWT_SECRET');
if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters');
}

function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(raw.trim())) {
    throw new Error(`${name} must be a positive whole number, got "${raw}"`);
  }
  return Number(raw);
}

const MAIL_TRANSPORTS = ['console', 'brevo', 'memory'] as const;
type MailTransport = (typeof MAIL_TRANSPORTS)[number];
// Production sends real mail, tests keep it in memory, everything else prints it to the log
const defaultTransport: MailTransport =
  process.env.NODE_ENV === 'production'
    ? 'brevo'
    : process.env.NODE_ENV === 'test'
      ? 'memory'
      : 'console';
const mailTransport = (process.env.MAIL_TRANSPORT ?? defaultTransport) as MailTransport;
if (!MAIL_TRANSPORTS.includes(mailTransport)) {
  throw new Error(`MAIL_TRANSPORT must be one of: ${MAIL_TRANSPORTS.join(', ')}`);
}
if (mailTransport === 'brevo' && (!process.env.BREVO_API_KEY || !process.env.MAIL_FROM)) {
  throw new Error('Sending mail through Brevo needs BREVO_API_KEY and MAIL_FROM');
}

export const config = {
  env: process.env.NODE_ENV ?? 'development',
  port: positiveIntFromEnv('PORT', 3000),
  mongoUri: required('MONGODB_URI'),
  // How many reverse proxies (for example nginx) sit in front of the API. 0 means none.
  // With 1, the real client address comes from the proxy's X-Forwarded-For header.
  trustProxyHops: positiveIntFromEnv('TRUST_PROXY_HOPS', 0),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  bcryptRounds,
  seedPassword: process.env.SEED_PASSWORD, // only used by `npm run seed`
  jwtSecret,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  loginRateLimit: {
    windowMs: 15 * 60 * 1000,
    perIp: positiveIntFromEnv('LOGIN_LIMIT_PER_IP', 20),
    perEmail: positiveIntFromEnv('LOGIN_LIMIT_PER_EMAIL', 5),
  },
  // Every request to /api (except the health check), per client address
  apiRateLimit: {
    windowMs: 15 * 60 * 1000,
    perIp: positiveIntFromEnv('API_LIMIT_PER_IP', 600),
  },
  // New accounts per hour from one address, successful or not
  registerRateLimit: {
    windowMs: 60 * 60 * 1000,
    perIp: positiveIntFromEnv('REGISTER_LIMIT_PER_IP', 10),
  },
  mail: {
    transport: mailTransport,
    // A sender address that is verified in the mail service
    from: process.env.MAIL_FROM ?? 'noreply@studdypuddy.local',
    brevoApiKey: process.env.BREVO_API_KEY ?? '',
  },
  // The one-time codes sent by email (verifying an address, resetting a password)
  codes: {
    ttlMs: 15 * 60 * 1000,
    maxAttempts: 5,
    resendCooldownMs: 60 * 1000,
  },
  allowSeedWipe: process.env.ALLOW_SEED_WIPE === 'true',
};
