import { describe, expect, it } from 'vitest';
import request from 'supertest';
import app from '../src/app.js';
import Property from '../src/models/Property.js';
import AuditLog from '../src/models/AuditLog.js';
import { expireListings } from '../src/services/expiryJob.js';
import { ownerAgent, publishedListing, staffAgent } from './helpers.js';

// Listing expiry (90 days) and renewal. Tests move a listing's expiry date
// straight in the database instead of waiting 90 days.
const DAY = 24 * 60 * 60 * 1000;
const setExpiry = (id, daysFromNow) => Property.updateOne({ _id: id }, { expiresAt: new Date(Date.now() + daysFromNow * DAY) });
const statusOf = async (id) => (await Property.findById(id)).status;
const daysBetween = (a, b) => Math.round((new Date(b) - new Date(a)) / DAY);

async function setup() {
  const owner = await ownerAgent();
  const mod = await staffAgent('moderator');
  const listing = await publishedListing(owner, mod);
  return { owner, mod, id: listing.id };
}

describe('expiry job', () => {
  it('expires live listings past their date, records it, and does nothing on a second run', async () => {
    const { id } = await setup();
    await setExpiry(id, -1);

    expect(await expireListings()).toEqual({ expired: 1, skipped: 0 });
    expect(await statusOf(id)).toBe('expired');

    const entry = await AuditLog.findOne({ action: 'property.expire' });
    expect(entry.actorRole).toBe('system');
    expect(entry.actor).toBeUndefined();
    expect(entry.metadata).toMatchObject({ fromStatus: 'approved', toStatus: 'expired' });

    expect(await expireListings()).toEqual({ expired: 0, skipped: 0 }); // safe to run again
    expect(await AuditLog.countDocuments({ action: 'property.expire' })).toBe(1);
  });

  it('leaves listings that still have time', async () => {
    const { id } = await setup();
    await setExpiry(id, 1);
    expect(await expireListings()).toEqual({ expired: 0, skipped: 0 });
    expect(await statusOf(id)).toBe('approved');
  });

  it('expires listings the owner paused, but never ones a moderator paused', async () => {
    const owner = await ownerAgent();
    const mod = await staffAgent('moderator');
    const ownerPaused = await publishedListing(owner, mod);
    const modPaused = await publishedListing(owner, mod);
    await owner.post(`/api/v1/properties/${ownerPaused.id}/pause`).expect(200);
    await mod.post(`/api/v1/admin/properties/${modPaused.id}/decision`).send({ action: 'pause', reason: 'Reported as misleading' }).expect(200);
    await setExpiry(ownerPaused.id, -1);
    await setExpiry(modPaused.id, -1);

    expect(await expireListings()).toEqual({ expired: 1, skipped: 0 });
    expect(await statusOf(ownerPaused.id)).toBe('expired');
    expect(await statusOf(modPaused.id)).toBe('paused');
  });

  it('staff see automatic expiries in the audit log, with no person as the actor', async () => {
    const { id } = await setup();
    await setExpiry(id, -1);
    await expireListings();

    const ops = await staffAgent('ops_admin');
    const res = await ops.get('/api/v1/admin/audit?action=property.expire').expect(200);
    expect(res.body.data.entries).toHaveLength(1);
    expect(res.body.data.entries[0]).toMatchObject({ actor: null, actorRole: 'system', action: 'property.expire' });
  });
});

describe('renewing a listing', () => {
  it('puts an expired listing back on the site for another 90 days', async () => {
    const { owner, id } = await setup();
    await setExpiry(id, -3);
    await expireListings();
    await request(app).get(`/api/v1/properties/${id}`).expect(404);

    const res = await owner.post(`/api/v1/properties/${id}/renew`).expect(200);
    expect(res.body.data.property.status).toBe('approved');
    expect(daysBetween(Date.now(), res.body.data.property.expiresAt)).toBe(90);
    await request(app).get(`/api/v1/properties/${id}`).expect(200);
  });

  it('is refused until the last 7 days', async () => {
    const { owner, id } = await setup(); // just approved: 90 days left
    const res = await owner.post(`/api/v1/properties/${id}/renew`).expect(409);
    expect(res.body.error.code).toBe('RENEWAL_TOO_EARLY');
  });

  it('renewing early adds 90 days to the days left, so none are lost', async () => {
    const { owner, id } = await setup();
    await setExpiry(id, 5);
    const before = (await Property.findById(id)).expiresAt;

    const res = await owner.post(`/api/v1/properties/${id}/renew`).expect(200);
    expect(res.body.data.property.status).toBe('approved');
    expect(daysBetween(before, res.body.data.property.expiresAt)).toBe(90);
  });

  it('a paused listing past its date must be renewed before it can be resumed', async () => {
    const { owner, id } = await setup();
    await owner.post(`/api/v1/properties/${id}/pause`).expect(200);
    await setExpiry(id, -1); // the job has not run yet

    const resume = await owner.post(`/api/v1/properties/${id}/resume`).expect(409);
    expect(resume.body.error.code).toBe('LISTING_EXPIRED');

    const renewed = await owner.post(`/api/v1/properties/${id}/renew`).expect(200);
    expect(renewed.body.data.property.status).toBe('paused'); // renewing does not un-pause
    await owner.post(`/api/v1/properties/${id}/resume`).expect(200);
    await request(app).get(`/api/v1/properties/${id}`).expect(200);
  });

  it('cannot get round a moderator’s pause', async () => {
    const { owner, mod, id } = await setup();
    await mod.post(`/api/v1/admin/properties/${id}/decision`).send({ action: 'pause', reason: 'Reported as misleading' }).expect(200);
    await setExpiry(id, 2);
    const res = await owner.post(`/api/v1/properties/${id}/renew`).expect(403);
    expect(res.body.error.code).toBe('PAUSED_BY_ADMIN');
  });

  it('only the owner can renew, and only listings that were live', async () => {
    const { id } = await setup();
    await setExpiry(id, -1);
    await expireListings();

    const other = await ownerAgent(2);
    await other.post(`/api/v1/properties/${id}/renew`).expect(404); // not theirs: looks like it does not exist

    const owner = await ownerAgent(3);
    const draft = await owner.post('/api/v1/properties').send({ title: 'A draft that was never live', category: 'plot' }).expect(201);
    const res = await owner.post(`/api/v1/properties/${draft.body.data.property.id}/renew`).expect(409);
    expect(res.body.error.code).toBe('INVALID_STATUS');
  });

  it('an expired listing can still be marked sold', async () => {
    const { owner, id } = await setup();
    await setExpiry(id, -1);
    await expireListings();
    const res = await owner.post(`/api/v1/properties/${id}/mark-sold`).expect(200);
    expect(res.body.data.property.status).toBe('sold');
  });
});
