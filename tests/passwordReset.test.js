import { afterEach, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { outbox } from '../src/services/email.service.js';
import { registeredAgent, validBuyer } from './helpers.js';

const FORGOT = '/api/v1/auth/forgot-password';
const RESET = '/api/v1/auth/reset-password';

afterEach(() => {
  outbox.length = 0;
});

// The email is sent in the background (after the response), so wait for it.
async function waitForEmail(count = 1) {
  await vi.waitFor(() => expect(outbox.length).toBeGreaterThanOrEqual(count));
  return outbox[count - 1];
}

// Asks for a reset link and returns the token from the emailed link.
async function requestResetToken(email = validBuyer.email) {
  const before = outbox.length;
  await request(app).post(FORGOT).send({ email }).expect(200);
  const mail = await waitForEmail(before + 1);
  return mail.text.match(/#token=([a-f0-9]+)/)[1];
}

describe('POST /auth/forgot-password', () => {
  it('emails a one-time link and stores only a hash of the token', async () => {
    await registeredAgent();
    const res = await request(app).post(FORGOT).send({ email: '  Priya@Example.com ' }).expect(200);
    expect(res.body.data.message).toMatch(/If an account exists/);

    const mail = await waitForEmail();
    expect(mail.to).toBe('priya@example.com');
    expect(mail.subject).toBe('Reset your EstateHub password');
    expect(mail.text).toMatch(/http:\/\/localhost:5173\/reset-password#token=[a-f0-9]{64}/);
    expect(mail.html).toContain('Choose a new password');

    const token = mail.text.match(/#token=([a-f0-9]+)/)[1];
    const user = await User.findOne({ email: 'priya@example.com' }).select('+passwordReset');
    expect(user.passwordReset.tokenHash).toMatch(/^[a-f0-9]{64}$/);
    expect(user.passwordReset.tokenHash).not.toBe(token);
    const minutes = (user.passwordReset.expiresAt - Date.now()) / 60000;
    expect(minutes).toBeGreaterThan(29);
    expect(minutes).toBeLessThanOrEqual(30);
  });

  it('answers the same for an unknown email, and sends nothing', async () => {
    await registeredAgent();
    const known = await request(app).post(FORGOT).send({ email: validBuyer.email }).expect(200);
    const unknown = await request(app).post(FORGOT).send({ email: 'nobody@example.com' }).expect(200);
    expect(unknown.body).toEqual(known.body);
    await waitForEmail();
    await new Promise((r) => setTimeout(r, 50));
    expect(outbox).toHaveLength(1);
  });

  it('sends nothing to suspended accounts', async () => {
    await registeredAgent();
    await User.updateOne({ email: validBuyer.email }, { status: 'suspended' });
    await request(app).post(FORGOT).send({ email: validBuyer.email }).expect(200);
    await new Promise((r) => setTimeout(r, 50));
    expect(outbox).toHaveLength(0);
  });

  it('sends at most one email a minute per account', async () => {
    await registeredAgent();
    await request(app).post(FORGOT).send({ email: validBuyer.email }).expect(200);
    await request(app).post(FORGOT).send({ email: validBuyer.email }).expect(200);
    await waitForEmail();
    await new Promise((r) => setTimeout(r, 50));
    expect(outbox).toHaveLength(1);
  });

  it('rejects a malformed email', async () => {
    const res = await request(app).post(FORGOT).send({ email: 'not-an-email' }).expect(400);
    expect(res.body.error.details[0].field).toBe('email');
  });

  it('never exposes reset fields in the user JSON', async () => {
    const agent = await registeredAgent();
    await requestResetToken();
    const res = await agent.get('/api/v1/auth/me').expect(200);
    expect(res.body.data.user.passwordReset).toBeUndefined();
    expect(res.body.data.user.sessionVersion).toBeUndefined();
  });
});

describe('POST /auth/reset-password', () => {
  it('sets the new password, uses up the link and emails a confirmation', async () => {
    await registeredAgent();
    const token = await requestResetToken();

    const res = await request(app).post(RESET).send({ token, password: 'brand-new-pass-9' }).expect(200);
    expect(res.body.data.message).toMatch(/password has been changed/);

    await request(app).post('/api/v1/auth/login').send({ email: validBuyer.email, password: validBuyer.password }).expect(401);
    await request(app).post('/api/v1/auth/login').send({ email: validBuyer.email, password: 'brand-new-pass-9' }).expect(200);

    const confirmation = await waitForEmail(2);
    expect(confirmation.subject).toBe('Your EstateHub password was changed');

    // The same link cannot be used twice.
    const again = await request(app).post(RESET).send({ token, password: 'another-pass-1' }).expect(400);
    expect(again.body.error.code).toBe('INVALID_RESET_LINK');
  });

  it('logs out every existing session', async () => {
    const oldSession = await registeredAgent();
    await oldSession.get('/api/v1/auth/me').expect(200);

    const token = await requestResetToken();
    await request(app).post(RESET).send({ token, password: 'brand-new-pass-9' }).expect(200);

    const res = await oldSession.get('/api/v1/auth/me').expect(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');

    // A fresh login after the reset works, even within the same second.
    const fresh = request.agent(app);
    await fresh.post('/api/v1/auth/login').send({ email: validBuyer.email, password: 'brand-new-pass-9' }).expect(200);
    await fresh.get('/api/v1/auth/me').expect(200);
  });

  it('only the newest link works', async () => {
    await registeredAgent();
    const first = await requestResetToken();
    // Skip past the one-a-minute limit.
    await User.updateOne({ email: validBuyer.email }, { 'passwordReset.requestedAt': new Date(Date.now() - 61_000) });
    const second = await requestResetToken();

    await request(app).post(RESET).send({ token: first, password: 'brand-new-pass-9' }).expect(400);
    await request(app).post(RESET).send({ token: second, password: 'brand-new-pass-9' }).expect(200);
  });

  it('refuses an expired link', async () => {
    await registeredAgent();
    const token = await requestResetToken();
    await User.updateOne({ email: validBuyer.email }, { 'passwordReset.expiresAt': new Date(Date.now() - 1000) });
    const res = await request(app).post(RESET).send({ token, password: 'brand-new-pass-9' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_RESET_LINK');
  });

  it('refuses a made-up token', async () => {
    await registeredAgent();
    await requestResetToken();
    const res = await request(app).post(RESET).send({ token: 'a'.repeat(64), password: 'brand-new-pass-9' }).expect(400);
    expect(res.body.error.code).toBe('INVALID_RESET_LINK');
  });

  it('refuses if the account was suspended after the email was sent', async () => {
    await registeredAgent();
    const token = await requestResetToken();
    await User.updateOne({ email: validBuyer.email }, { status: 'suspended' });
    await request(app).post(RESET).send({ token, password: 'brand-new-pass-9' }).expect(400);
  });

  it('applies the same password rules as sign-up', async () => {
    await registeredAgent();
    const token = await requestResetToken();
    const res = await request(app).post(RESET).send({ token, password: 'short' }).expect(400);
    expect(res.body.error.details[0].field).toBe('password');
    // A rejected attempt doesn't use up the link.
    await request(app).post(RESET).send({ token, password: 'brand-new-pass-9' }).expect(200);
  });

  it('lets only one of two simultaneous requests with the same link succeed', async () => {
    await registeredAgent();
    const token = await requestResetToken();
    const results = await Promise.all([
      request(app).post(RESET).send({ token, password: 'first-pass-123' }),
      request(app).post(RESET).send({ token, password: 'second-pass-456' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
});
