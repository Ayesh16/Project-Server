import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';

export const validBuyer = {
  name: 'Priya Raman',
  email: 'priya@example.com',
  password: 'secret123',
  acceptTerms: true,
  acceptPrivacy: true,
};

// supertest's agent keeps cookies between requests, like a browser.
export async function registeredAgent(overrides = {}) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/register').send({ ...validBuyer, ...overrides });
  if (res.status !== 201) throw new Error(`register failed: ${res.status} ${JSON.stringify(res.body)}`);
  return agent;
}

// Staff accounts cannot self-register, so tests create them directly in the DB.
export async function staffAgent(role) {
  const user = new User({ name: `Test ${role}`, email: `${role}@estatehub.test`, role });
  await user.setPassword('staff-password-1');
  await user.save();
  const agent = request.agent(app);
  await agent.post('/api/v1/auth/login').send({ email: user.email, password: 'staff-password-1' }).expect(200);
  return agent;
}
