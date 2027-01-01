import express from 'express';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';
import type { Db } from 'mongodb';
import { loadEnv } from './config/env.js';
import { buildOpenApiDocument } from './config/openapi.js';
import { generalRateLimit } from './middlewares/rate-limit.js';
import { requestLogging } from './middlewares/request-logging.js';
import { errorHandler } from './middlewares/error-handler.js';
import { restrictedCors, securityHeaders } from './middlewares/security.js';
import { systemRouter } from './routes/system-routes.js';
import { authRouter } from './routes/auth-routes.js';
import { integrationRouter } from './routes/integration-routes.js';
import { adminRouter } from './routes/admin-routes.js';
import { rolesRouter } from './routes/roles-routes.js';
import { partnerRouter } from './routes/partner-routes.js';
import { crmRouter } from './routes/crm-routes.js';
import { publicRouter } from './routes/public-routes.js';
import { notFound, requestIdMiddleware } from './utils/http.js';

// Test hook: when set, auth/session services use this Db instead of a live MongoDB connection.
let testDb: Db | null = null;
export function setTestDb(db: Db | null) { testDb = db; }
export function getActiveDb(): Db | null { return testDb; }

export function createApp() {
  const env = loadEnv();
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(requestIdMiddleware as express.RequestHandler);
  app.use(requestLogging() as express.RequestHandler);
  app.use(securityHeaders());
  app.use(restrictedCors());
  app.use(cookieParser());
  // CSV lead import carries the file as a JSON string; it gets a larger cap
  // (the import schema itself caps the CSV at 400k characters / 500 rows).
  app.use('/api/crm/leads/import', express.json({ limit: '512kb' }));
  app.use(express.json({ limit: '64kb' }));
  app.use(express.urlencoded({ extended: false, limit: '64kb' }));
  app.use(generalRateLimit);

  // Raw-body integration route foundation: signature verification must use this exact byte stream.
  app.use('/api/integrations', express.raw({ type: 'application/octet-stream', limit: '512kb' }));
  app.use('/api/auth', authRouter);
  app.use('/api/integrations', integrationRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/admin/roles', rolesRouter);
  app.use('/api/partner', partnerRouter);
  app.use('/api/crm', crmRouter);
  app.use('/api/public', publicRouter);
  app.use('/api', systemRouter);

  // Swagger only when explicitly enabled AND not production (default off).
  if (env.SWAGGER_ENABLED === 'true' && env.NODE_ENV !== 'production') {
    const openApiDocument = buildOpenApiDocument(env);
    app.use('/api/docs', ...(swaggerUi.serve as unknown as express.RequestHandler[]), swaggerUi.setup(openApiDocument) as express.RequestHandler);
    app.get('/api/openapi.json', (_req, res) => res.json(openApiDocument));
  }

  app.use((_req, res) => { notFound(_req, res); });
  app.use(errorHandler);
  return app;
}


