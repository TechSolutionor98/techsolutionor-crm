import { createHmac, timingSafeEqual } from 'node:crypto';

export function verifyIntegrationSignature(rawBody: Buffer, timestamp: string, nonce: string, signature: string, secretHex: string) {
  if (!/^\d{13}$/.test(timestamp) || !/^[a-f\d]{48}$/i.test(nonce) || Math.abs(Date.now() - Number(timestamp)) > 300_000) return false;
  if (!/^[a-f\d]{64}$/i.test(secretHex)) return false;
  const key = Buffer.from(secretHex, 'hex');
  const expected = createHmac('sha256', key).update(timestamp + '.' + nonce + '.').update(rawBody).digest('hex');
  if (!/^[a-f\d]{64}$/i.test(signature)) return false;
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(signature, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
