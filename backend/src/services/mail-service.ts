import { createLogger } from '../config/logger.js';
import { createTransport, type Transporter } from 'nodemailer';
import { loadEnv } from '../config/env.js';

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

export type EmailDeliveryStatus = 'sent' | 'failed';

let transporter: Transporter | null = null;
function getTransporter(): Transporter {
  if (!transporter) {
    const env = loadEnv();
    transporter = createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE === 'true',
      requireTLS: false,
      auth: env.SMTP_USER && env.SMTP_PASS ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });
  }
  return transporter;
}

export function resetSmtpTransportForTests(): void { transporter = null; }

export async function sendActivationEmail(to: string, activationUrl: string, expiresAt: Date): Promise<EmailDeliveryStatus> {
  const env = loadEnv();
  try {
    const info = await getTransporter().sendMail({
      from: env.SMTP_FROM,
      to,
      subject: 'Activate your Tech Solutionor Partnership CRM account',
      text: [
        'Welcome to Tech Solutionor Partnership CRM.',
        '',
        `Use the secure activation link below to set your password: ${activationUrl}`,
        '',
        `This single-use link expires at ${expiresAt.toISOString()}.`,
        'If you did not expect this invitation, do not share the link and contact your administrator.',
      ].join('\n'),
      html: [
        '<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#0f172a">',
        '<div style="background:#1B4E2C;color:white;padding:24px;border-radius:12px 12px 0 0"><h1 style="margin:0;font-size:20px">Activate your Partnership CRM account</h1></div>',
        '<div style="border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px;padding:24px">',
        '<p style="margin:0 0 16px;line-height:1.6">Use the secure link below to set your password. The link is single use.</p>',
        `<p style="margin:0 0 24px"><a href="${activationUrl}" style="display:inline-block;background:#41B349;color:white;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Set password and activate</a></p>`,
        `<p style="margin:0 0 8px;font-size:13px;line-height:1.6">Or copy this link into your browser:<br><span style="word-break:break-all">${activationUrl}</span></p>`,
        `<p style="margin:0;font-size:13px;color:#475569">Expires at ${expiresAt.toISOString()}.</p>`,
        '</div></div>',
      ].join(''),
    });
    if (!info.messageId) throw new Error('SMTP server did not accept the message');
    logger.info({ to, transport: 'smtp', messageId: info.messageId }, 'Activation invitation accepted by SMTP');
    return 'sent';
  } catch (error) {
    logger.warn({ to, transport: 'smtp', reason: error instanceof Error ? error.message : 'unknown SMTP error' }, 'Activation invitation delivery failed');
    return 'failed';
  }
}
// SMTP counts as configured only with real credentials: the placeholder
// defaults (local@example.test / example.test sender) mean "not configured",
// so callers can honestly report emailSent:false / EMAIL_NOT_CONFIGURED
// instead of attempting a doomed send to the dev catcher.
export function isEmailConfigured(): boolean {
  const env = loadEnv();
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASS) return false;
  if (/example\.test/i.test(env.SMTP_USER) || /example\.test/i.test(env.SMTP_FROM)) return false;
  return true;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<EmailDeliveryStatus> {
  const env = loadEnv();
  try {
    const info = await getTransporter().sendMail({ from: env.SMTP_FROM, to, subject, text });
    if (!info.messageId) throw new Error('SMTP server did not accept the message');
    logger.info({ to, transport: 'smtp', messageId: info.messageId }, 'Email accepted by SMTP');
    return 'sent';
  } catch (error) {
    logger.warn({ to, transport: 'smtp', reason: error instanceof Error ? error.message : 'unknown SMTP error' }, 'Email delivery failed');
    return 'failed';
  }
}
