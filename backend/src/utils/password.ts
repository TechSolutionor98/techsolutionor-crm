import { scrypt, randomBytes, timingSafeEqual } from 'node:crypto';

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

function derive(password: string, salt: string, options = SCRYPT): Promise<string> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, options, (error, key) => error ? reject(error) : resolve(key.toString('hex'))));
}

export async function hashPassword(password: string): Promise<string> {
  if (password.length < 12 || !/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('Password policy: at least 12 chars with uppercase, lowercase, and a number.');
  }
  const salt = randomBytes(16).toString('hex');
  const derived = await derive(password, salt);
  return `scrypt$N=${SCRYPT.N},r=${SCRYPT.r},p=${SCRYPT.p}$${salt}$${derived}`;
}

export async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const match = /^scrypt\$N=(\d+),r=(\d+),p=(\d+)\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded || '');
  if (!match) return false;
  try {
    const [, n, r, p, salt, expectedHex] = match;
    const actual = Buffer.from(await derive(password, salt, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem }), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

export function normalizeEmail(value: string) { return value.trim().toLowerCase(); }
