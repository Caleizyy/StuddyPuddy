import type { Request, Response } from 'express';
import {
  registerUser,
  loginUser,
  getCurrentUser,
  logoutUser,
  requestPasswordReset,
  resendVerification,
  resetPassword as resetUserPassword,
  verifyEmail as verifyEmailAddress,
} from '../services/auth.service.js';

export async function register(req: Request, res: Response) {
  const user = await registerUser(req.body);
  res.status(201).json({ user });
}

export async function login(req: Request, res: Response) {
  const result = await loginUser(req.body);
  res.json(result);
}

// A route that does something and answers "done" with no body
const noContent =
  <T>(action: (input: T) => Promise<void>) =>
  async (req: Request, res: Response) => {
    await action(req.body as T);
    res.status(204).end();
  };

export const verifyEmail = noContent(verifyEmailAddress);
export const resendCode = noContent(resendVerification);
export const forgotPassword = noContent(requestPasswordReset);
export const resetPassword = noContent(resetUserPassword);

export async function me(req: Request, res: Response) {
  res.json({ user: await getCurrentUser(req.userId!) });
}

export async function logout(req: Request, res: Response) {
  await logoutUser(req.userId!);
  res.status(204).end();
}
