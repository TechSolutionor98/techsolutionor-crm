import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { loadEnv } from '../config/env.js';

export function hashToken(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('hex');
}

export function hashResetToken(rawToken: string): string {
  return createHmac('sha256', loadEnv().PARTNERSHIP_ADMIN_SESSION_SECRET).update(`pwreset:${rawToken}`).digest('hex');
}

export function safeEqual(a: string, b: string): boolean {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}
