import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import User from '../src/models/User.js';
import { ownerAgent, publishedListing, registeredAgent, sampleListing, staffAgent, uploadImages } from './helpers.js';

const userId = async (email) => (await User.findOne({ email })).id;

describe('admin portal access', () => {
  it('only staff roles may use admin endpoints', async () => {
    const buyer = await registeredAgent();
    const res = await buyer.get('/api/v1/admin/stats').expect(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    await request(app).get('/api/v1/admin/stats').expect(401);
  });

  it('stats include only the sections the role may see', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    await publishedListing(owner, mod);
    const draft = await owner.post('/api/v1/properties').send(sampleListing).expect(201);
    await uploadImages(owner, draft.body.data.property.id).expect(201);
    await owner.post(`/api/v1/properties/${draft.body.data.property.id}/submit`).expect(200);

    const modStats = (await mod.get('/api/v1/admin/stats').expect(200)).body.data;
    expect(modStats.listings.byStatus).toEqual({ approved: 1, submitted: 1 });
    expect(modStats.listings.oldestWaitingSince).toBeTruthy();
    expect(modStats.users).toBeUndefined();
    expect(modStats.recentActions).toBeUndefined();

    const support = await staffAgent('support');
    const supportStats = (await support.get('/api/v1/admin/stats').expect(200)).body.data;
    expect(supportStats.listings).toBeUndefined();
    expect(supportStats.users.byRole).toMatchObject({ owner: 1, moderator: 1, support: 1 });
    expect(supportStats.users.newThisWeek).toBe(3);

    const ops = await staffAgent('ops_admin');
    const opsStats = (await ops.get('/api/v1/admin/stats').expect(200)).body.data;
    expect(opsStats.recentActions[0]).toMatchObject({ action: 'property.approve', actor: { name: 'Test moderator', role: 'moderator' } });
  });
});

describe('GET /admin/properties', () => {
  it('lists listings in every status and finds them by reference, title or city', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const live = await publishedListing(owner, mod);
    await owner.post('/api/v1/properties').send({ ...sampleListing, title: 'Villa with a private garden', category: 'villa', location: { city: 'Madurai' } }).expect(201);

    const all = await mod.get('/api/v1/admin/properties').expect(200);
    expect(all.body.meta.total).toBe(2);
    expect(all.body.data.properties[0].listedBy).toMatchObject({ name: 'Owner 1', role: 'owner' });
    // Moderators get the full listing, including the private address line.
    expect(all.body.data.properties.find((p) => p.id === live.id).location.addressLine).toBe(sampleListing.location.addressLine);

    const byRef = await mod.get(`/api/v1/admin/properties?q=${live.reference.toLowerCase()}`).expect(200);
    expect(byRef.body.data.properties.map((p) => p.id)).toEqual([live.id]);
    const byTitle = await mod.get('/api/v1/admin/properties?q=private garden').expect(200);
    expect(byTitle.body.data.properties).toHaveLength(1);
    const byCity = await mod.get('/api/v1/admin/properties?city= madurai ').expect(200);
    expect(byCity.body.data.properties).toHaveLength(1);
    const drafts = await mod.get('/api/v1/admin/properties?status=draft').expect(200);
    expect(drafts.body.data.properties[0].status).toBe('draft');

    const support = await staffAgent('support');
    await support.get('/api/v1/admin/properties').expect(403);
  });

  it('a live listing can be paused by a moderator, and the history shows each decision', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const live = await publishedListing(owner, mod);
    await mod.post(`/api/v1/admin/properties/${live.id}/decision`).send({ action: 'pause', reason: 'Price looks wrong, checking with owner' }).expect(200);

    const history = await mod.get(`/api/v1/admin/properties/${live.id}/history`).expect(200);
    expect(history.body.data.entries.map((e) => e.action)).toEqual(['property.pause', 'property.approve']);
    expect(history.body.data.entries[0]).toMatchObject({
      reason: 'Price looks wrong, checking with owner',
      actor: { name: 'Test moderator', role: 'moderator' },
      metadata: { fromStatus: 'approved', toStatus: 'paused' },
    });
    await mod.get('/api/v1/admin/properties/000000000000000000000000/history').expect(404);
  });
});

describe('PATCH /admin/users/:id/status', () => {
  it('an ops admin suspends a user, who is logged out at once, then reactivates them', async () => {
    const buyer = await registeredAgent();
    const ops = await staffAgent('ops_admin');
    const id = await userId('priya@example.com');

    await ops.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'suspended' }).expect(400); // reason required
    const res = await ops.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'suspended', reason: 'Spam enquiries' }).expect(200);
    expect(res.body.data.user.status).toBe('suspended');

    // The buyer's existing session stops working immediately, and login is refused.
    await buyer.get('/api/v1/auth/me').expect(401);
    const login = await request(app).post('/api/v1/auth/login').send({ email: 'priya@example.com', password: 'secret123' }).expect(403);
    expect(login.body.error.code).toBe('ACCOUNT_DISABLED');

    await ops.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'active', reason: 'Appeal accepted' }).expect(200);
    await request(app).post('/api/v1/auth/login').send({ email: 'priya@example.com', password: 'secret123' }).expect(200);

    const audit = await ops.get('/api/v1/admin/audit?action=user.').expect(200);
    expect(audit.body.data.entries.map((e) => e.action)).toEqual(['user.reactivate', 'user.suspend']);
    expect(audit.body.data.entries[1]).toMatchObject({ targetType: 'User', targetId: id, reason: 'Spam enquiries' });
  });

  it('repeating the current status changes nothing and logs nothing', async () => {
    await registeredAgent();
    const ops = await staffAgent('ops_admin');
    const id = await userId('priya@example.com');
    await ops.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'active', reason: 'Just checking' }).expect(200);
    const audit = await ops.get('/api/v1/admin/audit').expect(200);
    expect(audit.body.meta.total).toBe(0);
  });

  it('protects staff accounts and the admin’s own account', async () => {
    const ops = await staffAgent('ops_admin');
    await staffAgent('moderator');
    const modId = await userId('moderator@estatehub.test');
    const res = await ops.patch(`/api/v1/admin/users/${modId}/status`).send({ status: 'suspended', reason: 'Testing staff' }).expect(403);
    expect(res.body.error.message).toMatch(/super admin/);

    const own = await ops.patch(`/api/v1/admin/users/${await userId('ops_admin@estatehub.test')}/status`)
      .send({ status: 'suspended', reason: 'Oops, myself' }).expect(400);
    expect(own.body.error.code).toBe('OWN_ACCOUNT');

    const superAdmin = await staffAgent('super_admin');
    await superAdmin.patch(`/api/v1/admin/users/${modId}/status`).send({ status: 'suspended', reason: 'Left the company' }).expect(200);
  });

  it('support can view users but not suspend them; closed accounts cannot be changed', async () => {
    await registeredAgent();
    const id = await userId('priya@example.com');
    const support = await staffAgent('support');
    await support.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'suspended', reason: 'Not allowed' }).expect(403);

    await User.updateOne({ _id: id }, { status: 'closed' });
    const ops = await staffAgent('ops_admin');
    const res = await ops.patch(`/api/v1/admin/users/${id}/status`).send({ status: 'active', reason: 'Reopen' }).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATUS');
    await ops.patch('/api/v1/admin/users/000000000000000000000000/status').send({ status: 'active', reason: 'Nobody' }).expect(404);
  });
});

describe('GET /admin/audit', () => {
  it('needs audit:view and filters by target', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const a = await publishedListing(owner, mod);
    await publishedListing(owner, mod, { title: 'Second listing for the audit test' });

    await mod.get('/api/v1/admin/audit').expect(403);
    const ops = await staffAgent('ops_admin');
    const all = await ops.get('/api/v1/admin/audit').expect(200);
    expect(all.body.meta.total).toBe(2);
    const one = await ops.get(`/api/v1/admin/audit?targetType=Property&targetId=${a.id}`).expect(200);
    expect(one.body.data.entries).toHaveLength(1);
    expect(one.body.data.entries[0].metadata.reference).toBe(a.reference);
    await ops.get('/api/v1/admin/audit?targetId=nope').expect(400);
  });
});
