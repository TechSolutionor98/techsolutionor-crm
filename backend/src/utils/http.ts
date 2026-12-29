import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import type { ApiFailure, ApiSuccess } from '../../../shared/index.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request { requestId: string; }
  }
}

export function requestIdMiddleware(req: Request, res: Response, next: NextFunction) {
  const incoming = req.header('x-request-id');
  const requestId = incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming) ? incoming : randomUUID();
  req.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}

export function ok<T>(req: Request, res: Response, data: T, status = 200) {
  const body: ApiSuccess<T> = { ok: true, data, requestId: req.requestId };
  res.status(status).json(body);
}

export function fail(req: Request, res: Response, status: number, code: string, message: string, details?: unknown) {
  const body: ApiFailure = { ok: false, error: { code, message, ...(details ? { details } : {}) }, requestId: req.requestId };
  res.status(status).json(body);
}

export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) { super(message); }
}

export function notFound(req: Request, res: Response) { fail(req, res, 404, 'NOT_FOUND', 'Endpoint not found.'); }
