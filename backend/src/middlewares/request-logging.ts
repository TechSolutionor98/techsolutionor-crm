import type { RequestHandler } from 'express';
import { pinoHttp } from 'pino-http';
import type { Options } from 'pino-http';
import { createLogger } from '../config/logger.js';

export function requestLogging(): RequestHandler {
  const logger = createLogger();
  const options: Options = {
    logger,
    genReqId: (req) => (req as { requestId?: string }).requestId || '',
    autoLogging: { ignore: (req) => req.url === '/api/health' || req.url === '/api/ready' },
    serializers: { req: (req) => ({ id: req.id, method: req.method, url: req.url }) },
  };
  return pinoHttp(options) as unknown as RequestHandler;
}
