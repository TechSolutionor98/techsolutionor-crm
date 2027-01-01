import type { Request, Response } from 'express';
import { getDb } from '../config/database.js';
import { fail, HttpError, ok } from '../utils/http.js';
import { createPublicReferralLead, createPublicReferralSubAgent } from '../services/referral-service.js';
import { publicReferralLeadSchema, publicReferralSubAgentSchema } from '../validators/public-validators.js';

function guard(error: unknown, req: Request, res: Response, fallback: string) {
  if (error instanceof HttpError) return fail(req, res, error.status, error.code, error.message);
  return fail(req, res, 503, 'SERVICE_UNAVAILABLE', fallback);
}

export async function postPublicReferralLead(req: Request, res: Response) {
  try {
    const parsed = publicReferralLeadSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter your first and last name and a valid email.');
    }
    const lead = await createPublicReferralLead(await getDb(), String(req.params.code || ''), parsed.data);
    return ok(req, res, lead, 201);
  } catch (error) {
    return guard(error, req, res, 'Your enquiry could not be submitted. Try again later.');
  }
}

export async function postPublicReferralSubAgent(req: Request, res: Response) {
  try {
    const parsed = publicReferralSubAgentSchema.safeParse(req.body);
    if (!parsed.success) {
      return fail(req, res, 400, 'VALIDATION_ERROR', 'Enter your first and last name and a valid email.');
    }
    const account = await createPublicReferralSubAgent(await getDb(), String(req.params.code || ''), parsed.data);
    return ok(req, res, account, 201);
  } catch (error) {
    return guard(error, req, res, 'Your application could not be submitted. Try again later.');
  }
}
