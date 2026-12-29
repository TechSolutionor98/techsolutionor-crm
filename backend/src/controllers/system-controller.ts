import type { Request, Response } from 'express';
import { API_VERSION, type HealthResponse, type ReadyResponse, type VersionResponse } from '../../../shared/index.js';
import { pingDatabase } from '../config/database.js';
import { loadEnv } from '../config/env.js';

export function getHealth(_req: Request, res: Response) {
  const body: HealthResponse = { status: 'ok', uptimeSeconds: Math.round(process.uptime()), version: API_VERSION };
  res.status(200).json(body);
}

export async function getReady(req: Request, res: Response) {
  const connected = await pingDatabase();
  const body: ReadyResponse = { status: connected ? 'ready' : 'degraded', database: connected ? 'connected' : 'unavailable', version: API_VERSION };
  res.status(connected ? 200 : 503).json(body);
}

export function getVersion(_req: Request, res: Response) {
  const env = loadEnv();
  const body: VersionResponse = { version: API_VERSION, service: 'techsolutionor-partnership-crm-backend', environment: env.NODE_ENV };
  res.status(200).json(body);
}
