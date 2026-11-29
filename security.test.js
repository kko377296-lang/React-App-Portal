const request = require('supertest');
const createApp = require('../app');

describe('Security Middleware', () => {
  const app = createApp();

  it('sets core security headers on responses', async () => {
    const response = await request(app).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['permissions-policy']).toContain('camera=()');
  });

  it('blocks requests from disallowed origins', async () => {
    const response = await request(app)
      .get('/api/health')
      .set('Origin', 'https://malicious.example');

    expect(response.status).toBe(403);
    expect(response.body.message).toMatch(/origin/i);
  });
});
