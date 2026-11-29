import { Router } from 'express';
import {
  forgotPassword,
  login,
  logout,
  me,
  register,
  resendCode,
  resetPassword,
  verifyEmail,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validate } from '../middleware/validate.js';
import {
  loginSchema,
  registerSchema,
  resendCodeSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '../schemas/auth.schema.js';
import { createLimiter } from '../middleware/rateLimit.js';
import { config } from '../config/index.js';

const { windowMs, perIp, perEmail } = config.loginRateLimit;
const loginIpLimiter = createLimiter({ windowMs, max: perIp });
const loginEmailLimiter = createLimiter({ windowMs, max: perEmail, keyBy: 'ip-and-email' });

const registerLimiter = createLimiter({
  windowMs: config.registerRateLimit.windowMs,
  max: config.registerRateLimit.perIp,
  countSuccesses: true,
  message: 'Too many accounts created from this address. Please try again later.',
});

// Checking a code is limited per address and per address-and-email, like logging in, so a code
// cannot be guessed by trying many. Asking for a new code counts every request, because each
// one sends an email.
const verifyIpLimiter = createLimiter({ windowMs, max: perIp });
const verifyEmailLimiter = createLimiter({ windowMs, max: perEmail * 2, keyBy: 'ip-and-email' });
const resendLimiter = createLimiter({
  windowMs: 60 * 60 * 1000,
  max: 10,
  countSuccesses: true,
  keyBy: 'ip-and-email',
  message: 'Too many codes requested. Please try again later.',
});

const router = Router();
router.post('/auth/register', registerLimiter, validate(registerSchema), register);
router.post('/auth/login', loginIpLimiter, validate(loginSchema), loginEmailLimiter, login);
router.post(
  '/auth/verify-email',
  verifyIpLimiter,
  validate(verifyEmailSchema),
  verifyEmailLimiter,
  verifyEmail,
);
router.post('/auth/resend-verification', validate(resendCodeSchema), resendLimiter, resendCode);
router.post('/auth/forgot-password', validate(resendCodeSchema), resendLimiter, forgotPassword);
router.post(
  '/auth/reset-password',
  verifyIpLimiter,
  validate(resetPasswordSchema),
  verifyEmailLimiter,
  resetPassword,
);
router.get('/auth/me', requireAuth, me);
router.post('/auth/logout', requireAuth, logout);

export default router;
