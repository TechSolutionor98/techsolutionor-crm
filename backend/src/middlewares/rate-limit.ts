import { rateLimit, MemoryStore } from 'express-rate-limit';

export const generalRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 600,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Try again later.' } },
});

const authStore = new MemoryStore();

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: authStore,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Try again later.' } },
});

// Reset the shared auth rate-limit store for test isolation (not used in production).
export function resetAuthRateLimit() {
  authStore.resetAll();
}
// Public referral intake is unauthenticated, so it gets a much tighter
// per-IP budget than the general limiter.
const publicStore = new MemoryStore();

export const publicRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  store: publicStore,
  message: { ok: false, error: { code: 'RATE_LIMITED', message: 'Too many submissions. Try again later.' } },
});

// Reset the shared public rate-limit store for test isolation (not used in production).
export function resetPublicRateLimit() {
  publicStore.resetAll();
}
