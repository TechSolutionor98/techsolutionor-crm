import { createLogger } from '../config/logger.js';

const logger = createLogger();

export type MockEmail = { to: string; subject: string; body: string; sentAt: string };
const mockOutbox: MockEmail[] = [];

export function sendMockEmail(to: string, subject: string, body: string): MockEmail {
  const email: MockEmail = { to, subject, body, sentAt: new Date().toISOString() };
  mockOutbox.push(email);
  logger.info({ to, subject, transport: 'mock' }, 'Mock email captured (not sent)');
  return email;
}

export function peekMockOutbox(limit = 20): MockEmail[] {
  return mockOutbox.slice(-limit);
}

export function clearMockOutbox(): void {
  mockOutbox.length = 0;
}
