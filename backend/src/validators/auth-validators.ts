import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().min(3).max(254).email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.').max(1024),
});

export const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1).max(1024),
  newPassword: z.string().min(12, 'Use at least 12 characters.').max(128)
    .regex(/[A-Z]/, 'Include an uppercase letter.')
    .regex(/[a-z]/, 'Include a lowercase letter.')
    .regex(/\d/, 'Include a number.'),
});

export const activationSchema = z.object({ token: z.string().trim().length(64).regex(/^[a-f0-9]{64}$/i) });

export const activateAccountSchema = z.object({
  token: z.string().trim().length(64).regex(/^[a-f0-9]{64}$/i),
  password: z.string().min(12, 'Use at least 12 characters.').max(128)
    .regex(/[A-Z]/, 'Include an uppercase letter.')
    .regex(/[a-z]/, 'Include a lowercase letter.')
    .regex(/\d/, 'Include a number.'),
});

export const forgotPasswordSchema = z.object({ email: z.string().trim().min(3).max(254).email() });

export const resetPasswordSchema = z.object({
  token: z.string().trim().length(64).regex(/^[a-f0-9]{64}$/i),
  password: z.string().min(12, 'Use at least 12 characters.').max(128)
    .regex(/[A-Z]/, 'Include an uppercase letter.')
    .regex(/[a-z]/, 'Include a lowercase letter.')
    .regex(/\d/, 'Include a number.'),
});
