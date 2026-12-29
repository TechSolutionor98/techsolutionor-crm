import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import './setup.js';

describe('system endpoints', () => {
  let app: ReturnType<typeof createApp>;
  beforeAll(() => { app = createApp(); });

  it('returns health without database', async () => {
    const response = await request(app).get('/api/health');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(response.body.version).toBe('0.1.0');
    expect(response.headers['x-request-id']).toBeTruthy();
  });

  it('returns version', async () => {
    const response = await request(app).get('/api/version');
    expect(response.status).toBe(200);
    expect(response.body.service).toBe('techsolutionor-partnership-crm-backend');
    expect(response.body.version).toBe('0.1.0');
  });

  it('standardizes unknown endpoints', async () => {
    const response = await request(app).get('/api/not-exists');
    expect(response.status).toBe(404);
    expect(response.body.ok).toBe(false);
    expect(response.body.error.code).toBe('NOT_FOUND');
    expect(response.body.requestId).toBeTruthy();
  });

  it('rejects invalid integration payload size', async () => {
    const response = await request(app).post('/api/integrations/partnership/applications').set('content-type', 'application/octet-stream').send(Buffer.alloc(600_000, 1));
    expect([413, 400]).toContain(response.status);
  });

  it('reports readiness without exposing connection details when database is unavailable', async () => {
    const response = await request(app).get('/api/ready');
    expect([200, 503]).toContain(response.status);
    expect(['ready', 'degraded']).toContain(response.body.status);
    expect(['connected', 'unavailable']).toContain(response.body.database);
    expect(response.body).not.toHaveProperty('connectionString');
  });
});
