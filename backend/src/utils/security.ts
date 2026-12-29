import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export function normalizeEmail(value: string) { return value.trim().toLowerCase(); }
export function hashToken(value: string) { return createHash('sha256').update(value).digest('hex'); }
export function randomToken(bytes = 32) { return randomBytes(bytes).toString('hex'); }

const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 };

function derive(password: string, salt: string, options = SCRYPT): Promise<string> {
  return new Promise((resolve, reject) => scrypt(password, salt, 64, options, (error, key) => error ? reject(error) : resolve(key.toString('hex'))));
}

export async function verifyPassword(password: string, encoded: string) {
  const match = /^scrypt\$N=(\d+),r=(\d+),p=(\d+)\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(encoded || '');
  if (!match) return false;
  try {
    const [, n, r, p, salt, expectedHex] = match;
    const actual = Buffer.from(await derive(password, salt, { N: Number(n), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem }), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  } catch { return false; }
}
