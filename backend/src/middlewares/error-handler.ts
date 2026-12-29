import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { fail } from '../utils/http.js';

export function errorHandler(error: unknown, req: Request, res: Response, _next: NextFunction) {
  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message }));
    return fail(req, res, 400, 'VALIDATION_ERROR', 'Request validation failed.', details);
  }
  const status = typeof error === 'object' && error && 'status' in error && Number((error as { status: unknown }).status) >= 400 && Number((error as { status: unknown }).status) < 600 ? Number((error as { status: unknown }).status) : 500;
  const code = typeof error === 'object' && error && 'code' in error && typeof (error as { code: unknown }).code === 'string' ? (error as { code: string }).code : 'INTERNAL_ERROR';
  const message = status < 500 && error instanceof Error ? error.message : 'Request could not be completed.';
  if (status >= 500) req.log?.error({ err: error }, 'Unhandled request failure');
  else req.log?.warn({ err: error }, 'Request rejected');
  if (res.headersSent) return;
  fail(req, res, status, code, message);
}
