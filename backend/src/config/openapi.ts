import type { Env } from './env.js';

export function buildOpenApiDocument(env: Env) {
  return {
    openapi: '3.0.3',
    info: {
      title: 'Tech Solutionor Partnership CRM API',
      version: '0.1.0',
      description: 'Independent Partnership CRM backend. Phase 04.D.2 foundation endpoints.',
    },
    servers: [{ url: `http://localhost:${env.PORT}`, description: env.NODE_ENV }],
    tags: [{ name: 'System', description: 'Health, readiness, and version' }],
    paths: {
      '/api/health': { get: { tags: ['System'], summary: 'Liveness probe (database-independent)', responses: { '200': { description: 'Service is alive', content: { 'application/json': { schema: { $ref: '#/components/schemas/HealthResponse' } } } } } } },
      '/api/ready': { get: { tags: ['System'], summary: 'Readiness probe including safe database state', responses: { '200': { description: 'Ready or degraded state', content: { 'application/json': { schema: { $ref: '#/components/schemas/ReadyResponse' } } } }, '503': { description: 'Database unavailable', content: { 'application/json': { schema: { $ref: '#/components/schemas/ReadyResponse' } } } } } } },
      '/api/version': { get: { tags: ['System'], summary: 'Build and service version', responses: { '200': { description: 'Version information', content: { 'application/json': { schema: { $ref: '#/components/schemas/VersionResponse' } } } } } } },
    },
    components: {
      schemas: {
        HealthResponse: { type: 'object', properties: { status: { type: 'string', enum: ['ok'] }, uptimeSeconds: { type: 'number' }, version: { type: 'string' } } },
        ReadyResponse: { type: 'object', properties: { status: { type: 'string', enum: ['ready', 'degraded'] }, database: { type: 'string', enum: ['connected', 'unavailable'] }, version: { type: 'string' } } },
        VersionResponse: { type: 'object', properties: { version: { type: 'string' }, service: { type: 'string' }, environment: { type: 'string' } } },
      },
    },
  };
}
