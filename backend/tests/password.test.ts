import { describe, expect, it } from 'vitest';
import { scrypt } from 'node:crypto';
import { promisify } from 'node:util';
import { verifyPassword } from '../src/utils/password.js';

const scryptAsync = promisify(scrypt) as (password: string, salt: string, keylen: number, options: Record<string, number>) => Promise<Buffer>;

async function makeHash(password: string): Promise<string> {
  const salt = 'abcdef0123456789abcdef0123456789';
  const buf = await scryptAsync(password, salt, 64, { N: 16384, r: 8, p: 1, maxmem: 32 * 1024 * 1024 });
  return `scrypt$N=16384,r=8,p=1$${salt}$${buf.toString('hex')}`;
}

describe('password hash compatibility', () => {
  it('verifies legacy Next.js scrypt password hashes', async () => {
    const encoded = await makeHash('SuperSecret123');
    expect(await verifyPassword('SuperSecret123', encoded)).toBe(true);
    expect(await verifyPassword('WrongPassword123', encoded)).toBe(false);
  });

  it('rejects malformed or unsupported hashes', async () => {
    expect(await verifyPassword('x', 'bcrypt$invalid')).toBe(false);
    expect(await verifyPassword('x', '')).toBe(false);
  });
});
