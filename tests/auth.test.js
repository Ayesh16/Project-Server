import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { registeredAgent, staffAgent, validBuyer } from './helpers.js';

describe('health', () => {
  it('reports the API and DB status', async () => {
    const res = await request(app).get('/api/v1/health').expect(200);
    expect(res.body.data).toEqual({ status: 'ok', db: 'connected' });
  });

  it('returns a JSON 404 for unknown routes', async () => {
    const res = await request(app).get('/api/v1/nope').expect(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});

describe('POST /auth/register', () => {
  it('creates a buyer, sets an httpOnly cookie and never returns the password hash', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validBuyer).expect(201);

    expect(res.body.data.user).toMatchObject({ name: 'Priya Raman', email: 'priya@example.com', role: 'buyer' });
    expect(res.body.data.user.passwordHash).toBeUndefined();
    expect(res.body.data.permissions).toContain('enquiry:create');

    const cookie = res.headers['set-cookie'][0];
    expect(cookie).toMatch(/^eh_token=/);
    expect(cookie).toMatch(/HttpOnly/);

    const saved = await User.findOne({ email: 'priya@example.com' }).select('+passwordHash');
    expect(saved.passwordHash).not.toBe('secret123'); // stored hashed
    expect(saved.consents.map((c) => c.type)).toEqual(['terms', 'privacy', 'marketing']);
  });

  it('normalises email and phone', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validBuyer, email: '  Priya@Example.COM ', phone: '+91 98765 43210' })
      .expect(201);
    expect(res.body.data.user.email).toBe('priya@example.com');
    expect(res.body.data.user.phone).toBe('9876543210');
  });

  it('lets owners and agents register', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validBuyer, role: 'agent' }).expect(201);
    expect(res.body.data.permissions).toContain('property:create');
  });

  it('refuses staff roles on self sign-up', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validBuyer, role: 'super_admin' }).expect(400);
    expect(res.body.error.details[0].field).toBe('role');
  });

  it('ignores fields the client should not control', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ ...validBuyer, status: 'suspended', passwordHash: 'x' })
      .expect(201);
    expect(res.body.data.user.status).toBe('active');
  });

  it('requires terms and privacy consent', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ ...validBuyer, acceptTerms: false }).expect(400);
    expect(res.body.error.details).toEqual([{ field: 'acceptTerms', message: 'You must accept the Terms of Use' }]);
  });

  it('lists every invalid field', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'P', email: 'not-an-email', password: 'short', acceptTerms: true, acceptPrivacy: true })
      .expect(400);
    const fields = res.body.error.details.map((d) => d.field);
    expect(fields).toEqual(expect.arrayContaining(['name', 'email', 'password']));
  });

  it('rejects a duplicate email with 409', async () => {
    await request(app).post('/api/v1/auth/register').send(validBuyer).expect(201);
    const res = await request(app).post('/api/v1/auth/register').send(validBuyer).expect(409);
    expect(res.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects malformed JSON with 400', async () => {
    const res = await request(app)
      .post('/api/v1/auth/register')
      .set('Content-Type', 'application/json')
      .send('{"name":')
      .expect(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('POST /auth/login and logout', () => {
  it('logs in with the right password', async () => {
    await registeredAgent();
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'PRIYA@example.com', password: 'secret123' })
      .expect(200);
    expect(res.body.data.user.email).toBe('priya@example.com');
    expect(res.headers['set-cookie'][0]).toMatch(/^eh_token=/);
  });

  it('gives the same error for a wrong password and an unknown email', async () => {
    await registeredAgent();
    const wrong = await request(app).post('/api/v1/auth/login').send({ email: validBuyer.email, password: 'wrong123' });
    const unknown = await request(app).post('/api/v1/auth/login').send({ email: 'nobody@example.com', password: 'x' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body).toEqual(unknown.body);
  });

  it('blocks suspended accounts', async () => {
    await registeredAgent();
    await User.updateOne({ email: validBuyer.email }, { status: 'suspended' });
    const res = await request(app).post('/api/v1/auth/login').send({ email: validBuyer.email, password: 'secret123' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_DISABLED');
  });

  it('logout clears the session', async () => {
    const agent = await registeredAgent();
    await agent.get('/api/v1/auth/me').expect(200);
    await agent.post('/api/v1/auth/logout').expect(200);
    await agent.get('/api/v1/auth/me').expect(401);
  });
});

describe('authentication middleware', () => {
  it('returns 401 without a token', async () => {
    const res = await request(app).get('/api/v1/auth/me').expect(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns 401 for a forged token', async () => {
    const res = await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi').expect(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });

  it('accepts a Bearer token as well as the cookie', async () => {
    const res = await request(app).post('/api/v1/auth/register').send(validBuyer);
    const token = res.headers['set-cookie'][0].split(';')[0].split('=')[1];
    await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`).expect(200);
  });

  it('rejects an existing session as soon as the account is suspended', async () => {
    const agent = await registeredAgent();
    await User.updateOne({ email: validBuyer.email }, { status: 'suspended' });
    await agent.get('/api/v1/auth/me').expect(401);
  });
});

describe('PATCH /users/me', () => {
  it('updates name and phone', async () => {
    const agent = await registeredAgent();
    const res = await agent.patch('/api/v1/users/me').send({ name: 'Priya R', phone: '9876543210' }).expect(200);
    expect(res.body.data.user).toMatchObject({ name: 'Priya R', phone: '9876543210' });
  });

  it('cannot change role or email', async () => {
    const agent = await registeredAgent();
    await agent.patch('/api/v1/users/me').send({ role: 'super_admin', email: 'x@y.z' }).expect(400);
    const res = await agent.get('/api/v1/users/me').expect(200);
    expect(res.body.data.user).toMatchObject({ role: 'buyer', email: 'priya@example.com' });
  });
});

describe('role-based access: GET /admin/users', () => {
  it('is forbidden for buyers (403)', async () => {
    const agent = await registeredAgent();
    const res = await agent.get('/api/v1/admin/users').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('is forbidden for moderators, who do not have user:view', async () => {
    const agent = await staffAgent('moderator');
    await agent.get('/api/v1/admin/users').expect(403);
  });

  it('works for support staff, with filters and pagination', async () => {
    await registeredAgent();
    await registeredAgent({ email: 'arun@example.com', name: 'Arun', role: 'owner' });
    const agent = await staffAgent('support');

    const all = await agent.get('/api/v1/admin/users?limit=2').expect(200);
    expect(all.body.meta).toMatchObject({ page: 1, limit: 2, total: 3, totalPages: 2 });

    const owners = await agent.get('/api/v1/admin/users?role=owner').expect(200);
    expect(owners.body.data.users.map((u) => u.email)).toEqual(['arun@example.com']);

    const search = await agent.get('/api/v1/admin/users?q=PRIYA').expect(200);
    expect(search.body.data.users).toHaveLength(1);
  });

  it('validates query parameters', async () => {
    const agent = await staffAgent('super_admin');
    await agent.get('/api/v1/admin/users?limit=500').expect(400);
  });
});
