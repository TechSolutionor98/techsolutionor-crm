import type { Request, Response } from 'express';
import { processPartnershipApplication } from '../services/integration-service.js';

export async function postIntegrationApplication(req: Request, res: Response) {
  try {
    const result = await processPartnershipApplication({
      raw: req.body as Buffer,
      timestamp: req.header('x-partnership-timestamp') || '',
      nonce: req.header('x-partnership-nonce') || '',
      signature: req.header('x-partnership-signature') || '',
    });
    res.status(result.status).set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).json(result.body);
  } catch {
    res.status(503).set({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }).json({ error: 'Application intake is temporarily unavailable.' });
  }
}
